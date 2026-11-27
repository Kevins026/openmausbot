import { copyFileSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { dismissPromotionalNotices } from "../shared/promotional-notices.ts";

const argv = process.argv.slice(2);
const at = argv.indexOf("--data-dir");
if (at >= 0 && (!argv[at + 1] || argv[at + 1].startsWith("--"))) throw new Error("--data-dir needs a directory.");
const file = join(resolve(at >= 0 ? argv[at + 1] : process.env.OMB_DATA_DIR || join(homedir(), ".openmausbot")), "config.json");
const original = readFileSync(file, "utf8");
const config = JSON.parse(original);
const next = dismissPromotionalNotices(config);
if (!argv.includes("--apply")) {
  console.log(JSON.stringify({ file, apply: false, providerCount: Object.keys(config.instances ?? {}).length, hintsAdded: next.onboarding.hintsSeen.length - (config.onboarding?.hintsSeen?.length ?? 0) }));
} else {
  if (readFileSync(file, "utf8") !== original) throw new Error("Settings changed. Close OpenMausBot and retry.");
  const backup = `${file}.bak.quiet-prompts.${Date.now()}`;
  copyFileSync(file, backup);
  const temporary = `${file}.${randomUUID()}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  renameSync(temporary, file);
  const saved = JSON.parse(readFileSync(file, "utf8"));
  if (JSON.stringify(saved.instances) !== JSON.stringify(config.instances)) throw new Error("Provider verification failed.");
  console.log(JSON.stringify({ ok: true, file, backup, providerCount: Object.keys(saved.instances ?? {}).length }));
}
