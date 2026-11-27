import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const cli = resolve(process.argv[2] ?? "");
const candidates = /\.cmd$/i.test(cli) ? [
  join(dirname(cli), "../@bytedance/doubao-cli/scripts/run.cjs"),
  join(dirname(cli), "node_modules/@bytedance/doubao-cli/scripts/run.cjs"),
] : [cli];
const entry = candidates.find(existsSync);
if (!entry) {
  console.error("Official Doubao CLI entry not found. Install @bytedance/doubao-cli first.");
  process.exit(1);
}
// Doubao CLI 2.38.4 accepts --version at the top level, not after acp serve.
const args = process.argv.includes("--version") ? ["--version"] : process.argv.includes("--help") ? ["--help"] : ["acp", "serve"];
const javascript = /\.[cm]?js$/i.test(entry);
const child = spawn(javascript ? process.execPath : entry, javascript ? [entry, ...args] : args, {
  windowsHide: true, stdio: "inherit",
});
process.on("SIGINT", () => child.kill());
process.on("SIGTERM", () => child.kill());
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
child.on("close", (code) => { process.exitCode = code ?? 1; });
