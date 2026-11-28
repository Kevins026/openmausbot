import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AppConfig, persistableInstanceConfigs } from "../config.ts";
import { configureDesktopAgent, desktopAgentCommand, stopDesktopAgentLogins } from "../desktop-agents.ts";
import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { InstanceRouteDeps } from "./instances.ts";
import { createDesktopAgentRoutes } from "./desktop-agents.ts";
import { dispatchRoutes } from "./table.ts";

const servers: Server[] = [];
const directories: string[] = [];
afterEach(async () => {
  await stopDesktopAgentLogins();
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve()))));
  for (const path of directories.splice(0)) rmSync(path, { recursive: true, force: true });
});
function install() {
  const path = mkdtempSync(join(tmpdir(), "omb-desktop-agents-")); directories.push(path);
  mkdirSync(join(path, "resources/app.asar.unpacked/cli/bin"), { recursive: true });
  writeFileSync(join(path, "resources/app.asar.unpacked/cli/bin/codebuddy"), "fixture");
  return path;
}
async function serve(options: { auth?: RequestAuth; cfg?: AppConfig; busy?: boolean; hosted?: boolean } = {}) {
  const cfg = options.cfg ?? { instances: { codex: { driver: "codex" }, custom: { driver: "customAcp", config: { cli: "existing" } } } } as AppConfig;
  const persist = vi.fn(async (_id, instances) => { cfg.instances = instances; });
  const deps = { cfg, store: { bots: [], tasks: () => [] }, hostedModels: options.hosted ?? false,
    providerConfigBusy: { get: () => options.busy ?? false, set: vi.fn() }, providerInstancesChanging: new Set(),
    persistProviderInstance: persist, registry: { forgetSnapshots: vi.fn() }, threadBusy: () => false } as unknown as InstanceRouteDeps;
  const route = createDesktopAgentRoutes(deps);
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    try {
      if (!await dispatchRoutes([route], { req, res, url, path: url.pathname, method: req.method ?? "GET", json, readBody,
        auth: options.auth ?? { kind: "loopback", scopes: ["admin"] } })) json(res, 404, {});
    } catch { json(res, 500, { error: "fixture error" }); }
  });
  servers.push(server); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { cfg, persist, call: (path = "", method = "GET", body?: unknown, headers = {}) => fetch(`${base}/api/desktop-agents${path}`, {
    method, headers: { "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }) };
}

describe("desktop account setup", () => {
  it("adds a connection while preserving the implicit fleet and all existing settings", () => {
    const before = persistableInstanceConfigs({} as AppConfig);
    const after = configureDesktopAgent("workbuddy", install(), before);
    for (const [id, entry] of Object.entries(before)) expect(after[id]).toEqual(entry);
    expect(desktopAgentCommand(String((after.workbuddy!.config as { cli: string }).cli))?.id).toBe("workbuddy");
    expect(() => configureDesktopAgent("workbuddy", install(), { workbuddy: { driver: "codex" } })).toThrow("already used");
  });
  it("rejects a missing install, relative paths and command injection", () => {
    for (const path of ["relative", 'C:/path" --extra', "C:/missing\ncommand", join(install(), "missing")]) {
      expect(() => configureDesktopAgent("workbuddy", path, {})).toThrow();
    }
    expect(desktopAgentCommand('node "some-other-script.mjs" root')).toBeNull();
  });
  it("lists both setup entries without claiming an unconfigured account is signed in", async () => {
    const fixture = await serve(); const result = await (await fixture.call()).json() as { agents: Array<{ id: string; authenticated: boolean | null }> };
    expect(result.agents.map((row: { id: string }) => row.id)).toEqual(["workbuddy", "doubao"]);
    expect(result.agents.every((row: { authenticated: unknown }) => row.authenticated === null)).toBe(true);
    expect(fixture.persist).not.toHaveBeenCalled();
  });
  it("saves only the chosen provider and requires saving before login", async () => {
    const fixture = await serve();
    expect((await fixture.call("/doubao/login", "POST", {})).status).toBe(409);
    const before = structuredClone(fixture.cfg.instances);
    expect((await fixture.call("/workbuddy/configure", "POST", { path: install() })).status).toBe(200);
    expect(fixture.cfg.instances!.codex).toEqual(before!.codex);
    expect(fixture.cfg.instances!.custom).toEqual(before!.custom);
    expect(fixture.persist).toHaveBeenCalledTimes(1);
  });
  it("refuses hosted, phone, proxied, service and non-JSON configuration requests", async () => {
    for (const options of [{ hosted: true }, { auth: { kind: "loopback", scopes: [], trust: "service" } as RequestAuth }]) {
      expect((await (await serve(options)).call()).status).toBe(403);
    }
    const fixture = await serve();
    for (const headers of [{ "x-openmausbot-companion": "1" }, { "x-forwarded-for": "127.0.0.1" }]) expect((await fixture.call("", "GET", undefined, headers)).status).toBe(403);
    expect((await fixture.call("/workbuddy/configure", "POST", {}, { "content-type": "text/plain" })).status).toBe(415);
    expect((await fixture.call("/workbuddy/qr?flow=wrong")).status).toBe(404);
  });
  it("refuses a settings update while another provider update is running", async () => {
    const fixture = await serve({ busy: true });
    expect((await fixture.call("/workbuddy/configure", "POST", { path: install() })).status).toBe(409);
    expect(fixture.persist).not.toHaveBeenCalled();
  });
  it("tracks a login to completion and rechecks the saved account in a fresh process", async () => {
    const path = install(), entry = join(path, "workbuddy-acp.mjs"), saved = join(path, "signed-in");
    writeFileSync(entry, `import {existsSync,writeFileSync} from 'node:fs';
      if(process.argv.includes('--omb-login')) { writeFileSync(${JSON.stringify(saved)}, 'yes'); console.log(JSON.stringify({event:'status',authenticated:true})); }
      else console.log(JSON.stringify({event:'status',authenticated:existsSync(${JSON.stringify(saved)})}));`);
    const cli = [process.execPath, entry, path].map(value => JSON.stringify(value.replaceAll("\\", "/"))).join(" ");
    const fixture = await serve({ cfg: { instances: { workbuddy: { driver: "customAcp", config: { cli } } } } as AppConfig });
    expect(await (await fixture.call("/workbuddy/check", "POST", {})).json()).toMatchObject({ authenticated: false });
    expect((await fixture.call("/workbuddy/login", "POST", {})).status).toBe(200);
    await vi.waitFor(async () => {
      const result = await (await fixture.call()).json() as { agents: Array<{ id: string; flow: { phase: string } }> };
      expect(result.agents.find(row => row.id === "workbuddy")?.flow.phase).toBe("succeeded");
    });
    expect(await (await fixture.call("/workbuddy/check", "POST", {})).json()).toMatchObject({ authenticated: true });
  });
});
