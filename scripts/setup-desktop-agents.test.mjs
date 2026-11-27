import { describe, it, expect } from "vitest";
import { agentInstances, mergeAgents } from "./setup-desktop-agents.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_FLEET } from "../server/instance-fleets.ts";

describe("desktop account agents", () => {
  const instances = agentInstances({ workbuddyDir: "E:/Work Buddy", doubaoCli: "E:/豆包/doubao.cmd" });
  it.each([{}, { instances: {} }])("keeps every implicit built-in provider when adding desktop agents to %j", (original) => {
    const result = mergeAgents(original, instances);
    expect(Object.keys(result.instances)).toHaveLength(Object.keys(DEFAULT_FLEET).length + 2);
    for (const [id, entry] of Object.entries(DEFAULT_FLEET)) expect(result.instances[id]).toEqual(entry);
    expect(result.instances.workbuddy).toEqual(instances.workbuddy);
    expect(result.instances.doubao).toEqual(instances.doubao);
    expect(mergeAgents(result, instances)).toEqual(result);
    expect(original).not.toHaveProperty("instances.codex");
  });
  it("preserves other providers, account configuration and settings", () => {
    const original = { theme: "dark", instances: { codex: { driver: "codex" }, workbuddy: { driver: "customAcp", environment: { OWN_SETTING: "keep" }, config: { workspace: "keep" } } } };
    const result = mergeAgents(original, instances);
    expect(result.instances.codex).toEqual(original.instances.codex);
    expect(result.instances.workbuddy.environment).toEqual({ OWN_SETTING: "keep" });
    expect(result.instances.workbuddy.config.workspace).toBe("keep");
    expect(original.instances.workbuddy.config).toEqual({ workspace: "keep" });
    expect(result.theme).toBe("dark");
    expect(mergeAgents(result, instances)).toEqual(result);
  });
  it("rejects malformed settings and conflicting providers", () => {
    for (const settings of [null, [], { instances: [] }, { instances: { doubao: { driver: "other" } } }]) {
      expect(() => mergeAgents(settings, instances)).toThrow();
    }
  });
  it("uses ACP without granting unrestricted tool permissions", () => {
    expect(instances.workbuddy.driver).toBe("customAcp");
    expect(instances.workbuddy.config.cli).toContain('"E:/Work Buddy"');
    expect(instances.doubao.config.cli).toContain("doubao-acp.mjs");
    expect(instances.doubao.config.cli).toContain('"E:/豆包/doubao.cmd"');
    expect(instances.doubao.config.fullAuto).toBeUndefined();
  });
});

function runWrapper(name, args, input = "") {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL(`./${name}`, import.meta.url)), ...args], { windowsHide: true });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("wrapper timed out")); }, 5000);
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    if (input) child.stdin.write(input);
    else child.stdin.end();
  });
}

it("forwards WorkBuddy version probes and filters banners from its ACP stream", async () => {
  const root = mkdtempSync(join(tmpdir(), "omb-workbuddy-launcher-"));
  try {
    const bin = join(root, "resources/app.asar.unpacked/cli/bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "codebuddy"), `
      if (process.argv.includes('--version')) { console.log('2.176.0'); }
      else {
        if (!process.argv.includes('--serve') || !process.argv.includes('--acp') || process.env.CODEBUDDY_FORCE_LITE_WB_BUNDLE !== '1') process.exit(2);
        console.log('Web UI password=do-not-leak');
        require('node:readline').createInterface({input:process.stdin}).once('line', line => {
          console.log(JSON.stringify({jsonrpc:'2.0',id:JSON.parse(line).id,result:{protocolVersion:1}}));
          process.exit(0);
        });
      }
    `);
    expect(await runWrapper("workbuddy-acp.mjs", [root, "--version"])).toMatchObject({ code: 0, stdout: "2.176.0\n" });
    const result = await runWrapper("workbuddy-acp.mjs", [root], '{"jsonrpc":"2.0","id":1,"method":"initialize"}\n');
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ jsonrpc: "2.0", id: 1, result: { protocolVersion: 1 } });
    expect(result.stdout + result.stderr).not.toContain("do-not-leak");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

it("routes Doubao version probes separately from ACP on Windows npm layouts", async () => {
  const root = mkdtempSync(join(tmpdir(), "omb-doubao-launcher-"));
  try {
    const bin = join(root, "node_modules/.bin");
    const scripts = join(root, "node_modules/@bytedance/doubao-cli/scripts");
    mkdirSync(bin, { recursive: true }); mkdirSync(scripts, { recursive: true });
    writeFileSync(join(scripts, "run.cjs"), "console.log(JSON.stringify(process.argv.slice(2)));");
    const cli = join(bin, "doubao.cmd");
    expect(JSON.parse((await runWrapper("doubao-acp.mjs", [cli, "--version"])).stdout)).toEqual(["--version"]);
    expect(JSON.parse((await runWrapper("doubao-acp.mjs", [cli])).stdout)).toEqual(["acp", "serve"]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
