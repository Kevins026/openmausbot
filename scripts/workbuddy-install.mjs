import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export function workbuddyCli(path) {
  const chosen = resolve(path);
  const root = basename(dirname(chosen)).toLowerCase() === "versions" ? dirname(dirname(chosen)) : chosen;
  const entry = directory => join(directory, "resources", "app.asar.unpacked", "cli", "bin", "codebuddy");
  const record = join(root, "activation.record");
  if (existsSync(record)) {
    try {
      const lines = readFileSync(record, "utf8").trim().split(/\r?\n/);
      if (lines[0] !== "WB-ACTIVATION-1" || lines[2] !== "healthy" || !/^\d+(?:\.\d+){2}(?:-[A-Za-z0-9.-]+)?$/.test(lines[3] ?? "")) return null;
      const active = entry(join(root, "versions", lines[3]));
      return existsSync(active) ? active : null;
    } catch { return null; }
  }
  return existsSync(entry(chosen)) ? entry(chosen) : null;
}
