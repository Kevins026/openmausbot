import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { workbuddyAuth } from "./desktop-agent-auth.mjs";

const root = resolve(process.argv[2] ?? process.env.OMB_WORKBUDDY_DIR ?? "");
const entry = join(root, "resources", "app.asar.unpacked", "cli", "bin", "codebuddy");
if (!existsSync(entry)) {
  console.error("WorkBuddy CLI not found. Pass the WorkBuddy installation directory.");
  process.exit(1);
}
const login = process.argv.includes("--login");
const info = process.argv.includes("--version") ? "--version" : process.argv.includes("--help") ? "--help" : null;
const configDir = process.env.WORKBUDDY_CONFIG_DIR || join(homedir(), ".workbuddy");
const authEnv = {
  ...process.env, CODEBUDDY_FORCE_LITE_WB_BUNDLE: "1", CODEBUDDY_HOST: "workbuddy-desktop",
  CODEBUDDY_CONFIG_DIR: configDir, WORKBUDDY_CONFIG_DIR: configDir,
};
if (process.argv.includes("--omb-login") || process.argv.includes("--omb-auth-status")) {
  await workbuddyAuth(process.execPath, entry, authEnv, process.argv.includes("--omb-login"));
  process.exit(process.exitCode ?? 0);
}
// WorkBuddy 5.11.3 ships only the lite bundle; its stdio ACP starts with --serve --acp.
const child = spawn(process.execPath, [entry, ...(info ? [info] : ["--serve", ...(login ? ["--open"] : ["--acp"])])], {
  windowsHide: true,
  env: {
    ...process.env,
    CODEBUDDY_FORCE_LITE_WB_BUNDLE: "1",
    CODEBUDDY_HOST: "workbuddy-desktop",
    CODEBUDDY_CONFIG_DIR: configDir,
    WORKBUDDY_CONFIG_DIR: configDir,
  },
  stdio: ["pipe", "pipe", "pipe"],
});
process.stdin.pipe(child.stdin);
child.stdin.on("error", () => {});
child.stderr.pipe(process.stderr);
if (login || info) child.stdout.pipe(process.stdout);
else {
  // The lite CLI prints a local web login URL before ACP. Keep it off the protocol stream and logs.
  createInterface({ input: child.stdout }).on("line", (line) => {
    try {
      const message = JSON.parse(line);
      if (message?.jsonrpc === "2.0") process.stdout.write(`${line}\n`);
    } catch {}
  });
}
function stop() {
  child.stdin.end();
  child.kill();
}
if (!login && !info) process.stdin.on("end", stop);
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
child.on("close", (code) => {
  process.stdin.unpipe(child.stdin);
  process.stdin.destroy();
  process.exitCode = code ?? 1;
});
