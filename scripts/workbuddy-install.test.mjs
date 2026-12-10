import { it, expect } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workbuddyCli } from "./workbuddy-install.mjs";
import { desktopAgentInstalled } from "../server/desktop-agents.ts";

it("follows the activated release after upgrades, including saved version paths", () => {
  const root = mkdtempSync(join(tmpdir(), "omb-wb-layout-"));
  const install = version => {
    const bin = join(root, "versions", version, "resources/app.asar.unpacked/cli/bin");
    mkdirSync(bin, { recursive: true }); writeFileSync(join(bin, "codebuddy"), "");
    return join(bin, "codebuddy");
  };
  try {
    const older = install("5.12.3"), active = install("5.12.4");
    install("5.13.0");
    const record = value => writeFileSync(join(root, "activation.record"), `WB-ACTIVATION-1\n1\nhealthy\n${value}\n-\n0\n`);
    expect(workbuddyCli(join(root, "versions", "5.12.3"))).toBe(older);
    record("5.12.4");
    expect(workbuddyCli(root)).toBe(active);
    expect(workbuddyCli(join(root, "versions", "5.12.3"))).toBe(active);
    expect(desktopAgentInstalled("workbuddy", root)).toBe(true);
    record("../../outside"); expect(workbuddyCli(root)).toBeNull();
    record("9.0.0"); expect(workbuddyCli(root)).toBeNull();
  } finally { rmSync(root, { recursive: true, force: true }); }
});
