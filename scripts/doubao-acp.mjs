import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { doubaoAuth } from "./desktop-agent-auth.mjs";
import { doubaoAcpRequest } from "./doubao-acp-bridge.mjs";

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
if (process.argv.includes("--omb-login") || process.argv.includes("--omb-auth-status")) {
  if (!javascript) { console.error("Use the Doubao npm launcher for account setup."); process.exit(1); }
  await doubaoAuth(process.execPath, entry, process.argv.includes("--omb-login"));
  process.exit(process.exitCode ?? 0);
}
const child = spawn(javascript ? process.execPath : entry, javascript ? [entry, ...args] : args, {
  windowsHide: true, stdio: ["pipe", "inherit", "inherit"],
});
child.stdin.on("error", () => {});
const input = createInterface({ input: process.stdin });
input.on("line", line => child.stdin.write(`${doubaoAcpRequest(line)}\n`));
input.on("close", () => child.stdin.end());
const stop = () => { child.stdin.end(); child.kill(); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
child.on("close", (code) => { input.close(); process.stdin.destroy(); process.exitCode = code ?? 1; });
