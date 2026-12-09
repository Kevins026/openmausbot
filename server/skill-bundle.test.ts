import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { exportSkillBundle, importSkillBundle } from "./skill-bundle.ts";
import { saveSkillNote, skillNote } from "./skill-notes.ts";
import { installSkill, listSkills, readManifest, skillDirectory } from "./skills.ts";

const id = () => `skill-backup-${randomUUID()}`;
const text = (name: string) => `---\nname: ${name}\ndescription: Layout helper.\n---\n\nRead references/layout.md.\n`;
const add = (bot: string, name: string) => {
  const result = installSkill(bot, "fixture", [
    { path: "SKILL.md", content: text(name) },
    { path: "references/layout.md", content: "# Layout\nKeep clear hierarchy." },
    { path: "assets/sample.pdf", content: Buffer.from([0x25, 0x50, 0x44, 0x46, 0, 255]) },
  ]);
  if ("error" in result) throw Error(result.error);
};

describe("portable skill backups and display notes", () => {
  it("round-trips multiple complete skill folders and notes, with imports disabled", () => {
    const from = id(), to = id();
    add(from, "layout-one"); add(from, "layout-two");
    saveSkillNote(from, "layout-one", "中文排版 🌟");
    const bundle = exportSkillBundle(from, listSkills(from), ["layout-one", "layout-two"]);
    expect(bundle.skills[0].files).toHaveLength(3);
    expect(importSkillBundle(to, JSON.parse(JSON.stringify(bundle)), [])).toEqual({ imported: ["layout-one", "layout-two"], skipped: [], errors: [] });
    expect(listSkills(to).every(skill => !skill.enabled)).toBe(true);
    expect(skillNote(to, "layout-one")).toBe("中文排版 🌟");
    const dir = skillDirectory(to, "layout-one", readManifest(to)["layout-one"]!)!;
    expect(readFileSync(join(dir, "assets/sample.pdf"))).toEqual(Buffer.from([0x25, 0x50, 0x44, 0x46, 0, 255]));
    expect(exportSkillBundle(to, listSkills(to), ["layout-one"]).skills[0].files).toEqual(bundle.skills[0].files);
  });
  it("skips existing skills and preserves their contents and notes", () => {
    const bot = id(); add(bot, "layout-one"); saveSkillNote(bot, "layout-one", "Keep this");
    const bundle = exportSkillBundle(bot, listSkills(bot), ["layout-one"]);
    bundle.skills[0]!.note = "Replace this";
    expect(importSkillBundle(bot, bundle, ["layout-one"]).skipped).toEqual(["layout-one"]);
    expect(skillNote(bot, "layout-one")).toBe("Keep this");
  });
  it.each(["traversal", "checksum", "duplicate", "mismatch"])("rejects %s before installing any skill", problem => {
    const from = id(), to = id(); add(from, "layout-one"); add(from, "layout-two");
    const bundle = exportSkillBundle(from, listSkills(from), ["layout-one", "layout-two"]);
    if (problem === "traversal") bundle.skills[1]!.files[1]!.path = "../outside.md";
    if (problem === "checksum") bundle.skills[1]!.files[1]!.data = Buffer.from("tampered").toString("base64");
    if (problem === "duplicate") bundle.skills[1]!.files.push({ ...bundle.skills[1]!.files[0]! });
    if (problem === "mismatch") bundle.skills[1]!.name = "other-name";
    expect(() => importSkillBundle(to, bundle, [])).toThrow();
    expect(listSkills(to)).toEqual([]);
  });
  it("keeps notes per bot, permits clearing defaults, and never changes the skill name", () => {
    const bot = id(), other = id();
    expect(skillNote(bot, "frontend-design")).toContain("界面设计");
    saveSkillNote(bot, "frontend-design", "");
    expect(skillNote(bot, "frontend-design")).toBe("");
    expect(skillNote(other, "frontend-design")).toContain("界面设计");
    expect(() => saveSkillNote(bot, "../other", "bad")).toThrow();
    expect(() => saveSkillNote(bot, "safe-name", "x".repeat(161))).toThrow();
  });
  it("rejects an unexpected executable bootstrap outside the supported schema", () => {
    const bot = id();
    const data = Buffer.from(text("layout-one"));
    const bundle = { format: "openmausbot-skills", version: 1, skills: [{ name: "layout-one", note: "", source: "fixture", files: [{ path: "SKILL.md", data: data.toString("base64"), sha256: createHash("sha256").update(data).digest("hex") }], enabled: true }] };
    expect(() => importSkillBundle(bot, bundle, [])).toThrow();
    expect(listSkills(bot)).toEqual([]);
  });
});
