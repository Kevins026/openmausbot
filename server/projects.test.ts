import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectRegistry, codexLaunchEnvironment, projectName } from "./projects.ts";
import { removeTempDir } from "./testing/cleanup.ts";

const folders: string[] = [];
const fixture = () => { const path = mkdtempSync(join(tmpdir(), "omb-projects-")); folders.push(path); return path; };
afterEach(async () => { for (const path of folders.splice(0)) await removeTempDir(path); });

it("remembers a chosen parent across restarts without moving existing projects", () => {
  const home = fixture(), selected = fixture();
  const registry = new ProjectRegistry(join(home, "data"), { defaultParent: home });
  const original = registry.create("original");
  registry.configureParent(selected);
  const restarted = new ProjectRegistry(join(home, "data"));
  expect(restarted.defaultParent).toBe(selected);
  expect(restarted.create("new").path).toBe(join(selected, "new"));
  expect(existsSync(original.path)).toBe(true);
  expect(() => restarted.configureParent("relative")).toThrow("folder");
  expect(() => restarted.configureParent(join(home, "missing"))).toThrow("folder");
  expect(new ProjectRegistry(join(home, "data")).defaultParent).toBe(selected);
});

it.each(["", "..", "../outside", "folder\\escape", "CON", "aux.txt", "name.", "a:b", "x".repeat(61)])("rejects unsafe project name %j", name => {
  expect(() => projectName(name)).toThrow("name");
});

it("persists a Unicode project folder and hands its exact path to Codex", async () => {
  const home = fixture();
  const executable = join(home, "Codex desktop.exe"); writeFileSync(executable, "fixture, never executed");
  const launch = vi.fn(async () => {});
  const registry = new ProjectRegistry(join(home, "data"), { defaultParent: join(home, "projects"), detect: async () => executable, launch });
  const project = registry.create("电商运营 project");
  expect(existsSync(project.path)).toBe(true);
  writeFileSync(join(project.path, "keep.txt"), "keep my work");
  await registry.open(project.id);
  expect(launch).toHaveBeenCalledWith(executable, project.path);
  expect(new ProjectRegistry(join(home, "data")).list()).toEqual([project]);
  expect(readFileSync(join(project.path, "keep.txt"), "utf8")).toBe("keep my work");
  expect(() => registry.create("电商运营 project")).toThrow("exists");
});

it("does not overwrite a corrupt registry or an existing directory", () => {
  const home = fixture();
  const registry = new ProjectRegistry(home, { defaultParent: home });
  writeFileSync(join(home, "projects.json"), "not json");
  expect(() => registry.create("new")).toThrow();
  expect(existsSync(join(home, "new"))).toBe(false);
  expect(readFileSync(join(home, "projects.json"), "utf8")).toBe("not json");
});

it("keeps a created project when Codex is missing or cannot launch", async () => {
  const home = fixture();
  const registry = new ProjectRegistry(join(home, "data"), { defaultParent: home, detect: async () => null });
  const project = registry.create("kept");
  await expect(registry.open(project.id)).rejects.toThrow("codexMissing");
  expect(registry.list()).toEqual([project]);
  expect(existsSync(project.path)).toBe(true);
  await expect(registry.open("missing")).rejects.toThrow("missing");
});

it("saves an explicit desktop path and strips Node mode and unrelated secrets from its environment", async () => {
  const home = fixture();
  const executable = join(home, "desktop.exe"); writeFileSync(executable, "fixture");
  const registry = new ProjectRegistry(join(home, "data"));
  registry.configure(executable);
  expect(await new ProjectRegistry(join(home, "data")).executable()).toBe(executable);
  expect(codexLaunchEnvironment({ SystemRoot: "C:/Windows", USERPROFILE: "C:/User", ELECTRON_RUN_AS_NODE: "1", NODE_OPTIONS: "--inspect", API_KEY: "private" }))
    .toEqual({ SystemRoot: "C:/Windows", USERPROFILE: "C:/User" });
});
