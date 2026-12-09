import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { DATA_DIR } from "./config.ts";
import { writeFileAtomic } from "./atomic.ts";

export const SKILL_NOTE_MAX = 160;
const defaults: Record<string, string> = {
  "frontend-design": "界面设计：网页布局、字体与视觉风格",
  "web-design-guidelines": "界面检查：交互、可访问性与设计规范",
  "theme-factory": "主题排版：统一配色与字体",
};
const schema = z.record(z.string().regex(/^[a-z0-9-]+$/), z.string().max(SKILL_NOTE_MAX));
const file = (botId: string) => join(DATA_DIR, "skill-state", botId, "notes.json");
function read(botId: string): Record<string, string> {
  try { return schema.parse(JSON.parse(readFileSync(file(botId), "utf8"))); } catch { return {}; }
}
export function skillNote(botId: string, name: string): string {
  return read(botId)[name] ?? defaults[name] ?? "";
}
export function saveSkillNote(botId: string, name: string, note: string): void {
  if (!/^[\w-]+$/.test(botId) || !/^[a-z0-9-]+$/.test(name) || note.length > SKILL_NOTE_MAX) throw new Error("Invalid skill note");
  const notes = read(botId);
  notes[name] = note.trim();
  mkdirSync(join(DATA_DIR, "skill-state", botId), { recursive: true, mode: 0o700 });
  writeFileAtomic(file(botId), JSON.stringify(notes, null, 2) + "\n", { mode: 0o600 });
}
