import { createHash } from "node:crypto";
import { constants, closeSync, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { z } from "zod";
import { readManifest, skillDirectory, installSkill, type SkillListing } from "./skills.ts";
import { IMPORTED_SKILLS_DIR } from "./imported-skills.ts";
import { librarySkillFilePath } from "./skill-library.ts";
import { planSkillFolder, prepareSkillFolder, skillFilePathProblem, SKILL_FOLDER_LIMITS, type FolderEntry, type SkillFolderFile } from "./skill-folder.ts";
import { saveSkillNote, skillNote, SKILL_NOTE_MAX } from "./skill-notes.ts";

export const SKILL_BUNDLE_BODY_LIMIT = 24 * 1024 * 1024;
const MAX_BYTES = 16 * 1024 * 1024;
const nameSchema = z.string().regex(/^[a-z0-9-]+$/).max(64);
const fileSchema = z.object({ path: z.string().max(2048), data: z.string().max(3 * 1024 * 1024), sha256: z.string().regex(/^[a-f0-9]{64}$/), executable: z.boolean().optional() }).strict();
const bundleSchema = z.object({
  format: z.literal("openmausbot-skills"), version: z.literal(1),
  skills: z.array(z.object({ name: nameSchema, note: z.string().max(SKILL_NOTE_MAX), source: z.string().max(2000), files: z.array(fileSchema).min(1).max(SKILL_FOLDER_LIMITS.files) }).strict()).min(1).max(50),
}).strict();
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
type Listed = SkillListing & { origin?: string };

function folder(botId: string, skill: Listed): string {
  const own = readManifest(botId)[skill.name];
  if (own) {
    const dir = skillDirectory(botId, skill.name, own);
    if (dir) return dir;
  }
  if (skill.origin === "imported") return join(IMPORTED_SKILLS_DIR, skill.name);
  if (skill.origin === "library") return dirname(librarySkillFilePath(skill.name));
  if ((skill.origin === "native" || skill.origin === "project") && isAbsolute(skill.source)) return join(skill.source, skill.name);
  throw new Error(`Cannot locate the complete folder for ${skill.name}`);
}

function folderFiles(dir: string): SkillFolderFile[] {
  const root = realpathSync(dir), entries: FolderEntry[] = [];
  const walk = (prefix = "") => {
    for (const item of readdirSync(join(root, prefix), { withFileTypes: true })) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (skillFilePathProblem(path, item.isDirectory())) continue;
      const info = lstatSync(join(root, path));
      const kind = info.isSymbolicLink() ? "link" : info.isDirectory() ? "folder" : info.isFile() ? "file" : "link";
      entries.push({ path, kind, size: info.size, executable: Boolean(info.mode & 0o111) });
      if (entries.length > 500) throw new Error("Too many files in a skill folder");
      if (kind === "folder") walk(path);
    }
  };
  walk();
  const planned = planSkillFolder(entries);
  if (planned.skipped.length) throw new Error("Skill folder contains links, duplicate paths or files exceeding export limits");
  return planned.take.map(entry => {
    const segments = entry.path.split("/");
    for (let i = 1; i <= segments.length; i++) if (lstatSync(join(root, ...segments.slice(0, i))).isSymbolicLink()) throw new Error("Skill folder changed while exporting");
    const path = join(root, entry.path), before = lstatSync(path);
    const fd = openSync(path, constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NOFOLLOW ?? 0));
    try {
      const info = fstatSync(fd);
      if (!info.isFile() || !before.isFile() || info.ino !== before.ino || info.dev !== before.dev || info.size > SKILL_FOLDER_LIMITS.fileBytes) throw new Error("Invalid skill file");
      return { path: entry.path, content: readFileSync(fd), executable: entry.executable };
    } finally { closeSync(fd); }
  });
}

export function exportSkillBundle(botId: string, skills: Listed[], names: string[]) {
  if (!names.length || names.length > 50 || new Set(names).size !== names.length) throw new Error("Select between 1 and 50 skills");
  let total = 0;
  const selected = names.map(name => {
    const skill = skills.find(item => item.name === name);
    if (!skill) throw new Error(`No such skill: ${name}`);
    const files = folderFiles(folder(botId, skill));
    const prepared = prepareSkillFolder(files);
    if ("error" in prepared || prepared.parsed.name !== name) throw new Error(`Cannot export ${name}: invalid skill contents`);
    return { name, note: skillNote(botId, name), source: skill.source, files: files.map(file => {
      const bytes = Buffer.from(file.content); total += bytes.length;
      if (total > MAX_BYTES) throw new Error("Selected skills exceed the 16 MB export limit");
      return { path: file.path, data: bytes.toString("base64"), sha256: sha(bytes), executable: Boolean(file.executable) };
    }) };
  });
  return { format: "openmausbot-skills", version: 1, skills: selected };
}

export function importSkillBundle(botId: string, value: unknown, existing: string[]) {
  const bundle = bundleSchema.parse(value), seen = new Set<string>();
  let total = 0;
  const checked = bundle.skills.map(skill => {
    if (seen.has(skill.name)) throw new Error("Duplicate skill names in backup");
    seen.add(skill.name);
    const files = skill.files.map(file => {
      if (skillFilePathProblem(file.path)) throw new Error("Unsafe path in skill backup");
      const content = Buffer.from(file.data, "base64"); total += content.length;
      if (content.toString("base64") !== file.data || sha(content) !== file.sha256) throw new Error("Invalid file encoding or checksum");
      if (total > MAX_BYTES) throw new Error("Skill backup exceeds 16 MB");
      return { path: file.path, content, executable: file.executable };
    });
    const prepared = prepareSkillFolder(files);
    if ("error" in prepared) throw new Error(prepared.error);
    if (prepared.skipped.length || prepared.parsed.name !== skill.name) throw new Error("Skill backup is incomplete or has a mismatched name");
    return { ...skill, files };
  });
  const imported: string[] = [], skipped: string[] = [], errors: string[] = [];
  for (const skill of checked) {
    if (existing.includes(skill.name) || readManifest(botId)[skill.name]) { skipped.push(skill.name); continue; }
    try {
      const result = installSkill(botId, `backup:${skill.source}`.slice(0, 2000), skill.files);
      if ("error" in result) { errors.push(`${skill.name}: ${result.error}`); continue; }
      imported.push(skill.name);
      saveSkillNote(botId, skill.name, skill.note);
    } catch (error) { errors.push(`${skill.name}: ${error instanceof Error ? error.message : "Import failed"}`); }
  }
  return { imported, skipped, errors };
}
