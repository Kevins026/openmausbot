import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectRegistry } from "../projects.ts";
import type { Store } from "../store.ts";
import type { RequestAuth } from "../request-auth.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { json, readBody } from "../harness/http.ts";
import { dispatchRoutes } from "./table.ts";
import { createProjectRoutes } from "./projects.ts";

const servers: Server[] = [], folders: string[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(done => server.close(() => done()))));
  for (const path of folders.splice(0)) await removeTempDir(path);
});

async function fixture(auth: RequestAuth = { kind: "loopback", scopes: ["admin"] }, botFails = false) {
  const home = mkdtempSync(join(tmpdir(), "omb-project-routes-")); folders.push(home);
  const executable = join(home, "desktop.exe"); writeFileSync(executable, "never executed");
  const launch = vi.fn(async () => {});
  const registry = new ProjectRegistry(join(home, "data"), { defaultParent: join(home, "projects"), detect: async () => executable, launch });
  const bots: Array<{ id: string; cwd: string }> = [];
  const createBot = vi.fn((profile: { cwd: string }) => { if (botFails) throw new Error("disk failure"); const bot = { id: "new-bot", ...profile }; bots.push(bot); return bot; });
  const route = createProjectRoutes({ registry, store: { bots, createBot } as unknown as Pick<Store, "bots" | "createBot">, hosted: false });
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!await dispatchRoutes([route], { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody })) json(res, 404, {});
  });
  servers.push(server); await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/projects`;
  return { registry, launch, createBot, call: (path = "", body?: unknown) => fetch(base + path, body === undefined ? {} : {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }) };
}

it("creates the project, assigns its assistant's working folder and requests Codex's same folder", async () => {
  const f = await fixture();
  const response = await f.call("", { name: "业务项目", openCodex: true });
  expect(response.status).toBe(201);
  const made = await response.json();
  expect(made).toMatchObject({ botId: "new-bot", botFailed: false, codexRequested: true });
  expect(f.createBot).toHaveBeenCalledWith({ name: "业务项目", section: "业务项目", cwd: made.project.path }, { seedMessages: false });
  expect(f.launch).toHaveBeenCalledWith(expect.any(String), made.project.path);
  expect((await (await f.call()).json()).projects).toMatchObject([{ id: made.project.id, botIds: ["new-bot"] }]);
});

it("keeps the project and reports partial success when its assistant fails", async () => {
  const f = await fixture(undefined, true);
  const response = await f.call("", { name: "kept", openCodex: false });
  const made = await response.json();
  expect(response.status).toBe(201);
  expect(made).toMatchObject({ botFailed: true, codexRequested: false });
  expect(existsSync(made.project.path)).toBe(true);
  expect(f.launch).not.toHaveBeenCalled();
});

it("saves the default parent without creating a project or launching Codex", async () => {
  const f = await fixture();
  const parent = mkdtempSync(join(tmpdir(), "omb-parent-choice-")); folders.push(parent);
  expect((await f.call("/parent", { path: parent })).status).toBe(200);
  expect((await (await f.call()).json()).defaultParent).toBe(parent);
  expect(f.registry.list()).toEqual([]);
  expect(f.launch).not.toHaveBeenCalled();
  expect((await f.call("/parent", { path: "relative" })).status).toBe(400);
  expect(f.registry.defaultParent).toBe(parent);
});

it.each<RequestAuth>([
  { kind: "loopback", scopes: ["client"], trust: "service" },
  { kind: "loopback", scopes: ["admin"], companionDevice: "phone" },
])("refuses a service or phone caller without creating folders or launching an application", async auth => {
  const f = await fixture(auth);
  expect((await f.call("", { name: "forbidden", openCodex: true })).status).toBe(403);
  expect(f.registry.list()).toEqual([]);
  expect(f.launch).not.toHaveBeenCalled();
});
