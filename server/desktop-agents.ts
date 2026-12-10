import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { findCliCandidates, splitCliString } from "./env-path.ts";
import { killCliTree, spawnCli } from "./procs.ts";
import { workbuddyCli } from "../scripts/workbuddy-install.mjs";
import type { InstanceConfigMap } from "./contracts.ts";

export type DesktopAgent = "workbuddy" | "doubao";
export const desktopAgentIds: readonly DesktopAgent[] = ["workbuddy", "doubao"];
export const desktopAgentName = (id: DesktopAgent) => id === "workbuddy" ? "WorkBuddy" : "豆包";
export const isDesktopAgent = (id: string): id is DesktopAgent => desktopAgentIds.includes(id as DesktopAgent);

export function desktopAgentCommand(cli: string): { id: DesktopAgent; path: string } | null {
  const parts = splitCliString(cli);
  if (parts.length !== 3) return null;
  const id = desktopAgentIds.find(id => basename(parts[1]!.replaceAll("\\", "/")) === `${id}-acp.mjs`);
  return id ? { id, path: parts[2]! } : null;
}

export function desktopAgentWrapper(id: DesktopAgent): string {
  const candidates = [new URL(`../scripts/${id}-acp.mjs`, import.meta.url), new URL(`./desktop-agents/${id}-acp.mjs`, import.meta.url), new URL(`../desktop-agents/${id}-acp.mjs`, import.meta.url)];
  const found = candidates.map(url => fileURLToPath(url)).find(existsSync);
  if (!found) throw new Error("Account setup files are missing. Reinstall this OpenMausBot build.");
  return found;
}

function validatePath(path: string): string {
  if (!isAbsolute(path) || [...path].some(char => char.charCodeAt(0) < 32 || char === '"')) throw new Error("Choose an absolute installation path without quotes or line breaks.");
  return resolve(path);
}

export function desktopAgentInstalled(id: DesktopAgent, path: string): boolean {
  if (!path || !isAbsolute(path)) return false;
  return id === "workbuddy"
    ? !!workbuddyCli(path)
    : /\.(?:cmd|[cm]?js)$/i.test(path) && existsSync(path) && !statSync(path).isDirectory();
}

export function discoverDesktopAgent(id: DesktopAgent, instances: InstanceConfigMap): string {
  const entry = instances[id];
  const cli = (entry?.config as { cli?: unknown } | undefined)?.cli;
  const previous = typeof cli === "string" ? desktopAgentCommand(cli) : null;
  if (previous?.id === id && desktopAgentInstalled(id, previous.path)) return previous.path;
  const local = process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
  const candidates = id === "workbuddy"
    ? [process.env.OMB_WORKBUDDY_DIR, join(local, "Programs", "WorkBuddy"), join(process.env.ProgramFiles ?? "C:/Program Files", "WorkBuddy"),
      ..."CDEFG".split("").flatMap(drive => [`${drive}:/workbuddycn`, `${drive}:/WorkBuddy`])]
    : [...findCliCandidates("doubao"), join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "npm", "doubao.cmd")];
  return candidates.find((path): path is string => !!path && desktopAgentInstalled(id, path)) ?? previous?.path ?? "";
}

export function configureDesktopAgent(id: DesktopAgent, path: string, instances: InstanceConfigMap): InstanceConfigMap {
  const chosen = validatePath(path);
  if (!desktopAgentInstalled(id, chosen)) throw new Error(`No ${desktopAgentName(id)} CLI found at this path.`);
  if (instances[id] && (instances[id]!.driver !== "customAcp" || !desktopAgentCommand(String((instances[id]!.config as { cli?: unknown })?.cli ?? "")))) {
    throw new Error("This provider name is already used by another connection. No settings were changed.");
  }
  const node = findCliCandidates("node")[0] ?? process.execPath;
  if (/electron|openmausbot\.exe$/i.test(node)) throw new Error("Install Node.js 24 or later, then detect the installation again.");
  const quote = (value: string) => `"${validatePath(value).replaceAll("\\", "/")}"`;
  return { ...instances, [id]: { ...instances[id], driver: "customAcp", displayName: desktopAgentName(id), enabled: true,
    config: { ...(instances[id]?.config as Record<string, unknown> | undefined), cli: `${quote(node)} ${quote(desktopAgentWrapper(id))} ${quote(chosen)}` } } };
}

type AuthResult = { authenticated: boolean | null; checkedAt: number; error?: string };
type Flow = { id: string; cli: string; phase: "waiting" | "succeeded" | "failed" | "cancelled"; url?: string; qr?: Buffer; error?: string; stop(): Promise<void> };
const cache = new Map<string, AuthResult>();
const checking = new Map<string, Promise<AuthResult>>();
const flows = new Map<DesktopAgent, Flow>();

export function desktopAgentCachedAuth(cli: string): AuthResult {
  return cache.get(cli) ?? { authenticated: null, checkedAt: 0 };
}

export function checkDesktopAgentAuth(cli: string, fresh = false): Promise<AuthResult> {
  const cached = cache.get(cli);
  if (!fresh && cached && Date.now() - cached.checkedAt < 60_000) return Promise.resolve(cached);
  const pending = checking.get(cli);
  if (pending) return pending;
  const work = new Promise<AuthResult>(resolveResult => {
    let result: AuthResult = { authenticated: null, checkedAt: Date.now(), error: "Account status could not be checked. Try again." };
    let child: ReturnType<typeof spawnCli>;
    try { child = spawnCli(cli, ["--omb-auth-status"], { env: process.env, cwd: homedir(), stdio: ["pipe", "pipe", "pipe"] }); }
    catch { resolveResult(result); return; }
    child.stderr.resume();
    const lines = createInterface({ input: child.stdout });
    lines.on("line", line => {
      if (line.length > 4096) return;
      try { const value = JSON.parse(line); if (value.event === "status" && typeof value.authenticated === "boolean") result = { authenticated: value.authenticated, checkedAt: Date.now() }; } catch {}
    });
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true; clearTimeout(timer); lines.close();
      cache.set(cli, result); resolveResult(result);
      void killCliTree(child);
    };
    const timer = setTimeout(finish, 45_000);
    child.on("error", finish); child.on("close", finish); child.stdin.end();
  }).finally(() => checking.delete(cli));
  checking.set(cli, work);
  return work;
}

export function desktopAgentFlow(id: DesktopAgent) {
  const flow = flows.get(id);
  return flow ? { id: flow.id, phase: flow.phase, ...(flow.url ? { url: flow.url } : {}),
    ...(flow.qr ? { qrUrl: `/api/desktop-agents/${id}/qr?flow=${flow.id}` } : {}), ...(flow.error ? { error: flow.error } : {}) } : null;
}

export function desktopAgentQr(id: DesktopAgent, token: string): Buffer | null {
  const flow = flows.get(id);
  return flow?.id === token && flow.phase === "waiting" ? flow.qr ?? null : null;
}

export async function cancelDesktopAgentLogin(id: DesktopAgent) {
  const flow = flows.get(id);
  if (flow) { flow.phase = "cancelled"; delete flow.url; delete flow.qr; await flow.stop(); }
}

export async function stopDesktopAgentLogins() {
  await Promise.all(desktopAgentIds.map(cancelDesktopAgentLogin));
}

export async function startDesktopAgentLogin(id: DesktopAgent, cli: string) {
  await cancelDesktopAgentLogin(id);
  const child = spawnCli(cli, ["--omb-login"], { env: process.env, cwd: homedir(), stdio: ["pipe", "pipe", "pipe"] });
  const flow: Flow = { id: randomUUID(), cli, phase: "waiting", stop: async () => { await killCliTree(child); } };
  flows.set(id, flow);
  child.stderr.resume();
  const lines = createInterface({ input: child.stdout });
  const fail = () => { if (flow.phase === "waiting") { flow.phase = "failed"; flow.error = "Login did not finish. Start again."; } delete flow.url; delete flow.qr; };
  const timer = setTimeout(() => { fail(); void flow.stop(); }, 10 * 60_000);
  child.on("error", fail);
  child.on("close", () => { clearTimeout(timer); lines.close(); fail(); });
  lines.on("line", line => {
    if (line.length > 8192 || flow.phase !== "waiting") return;
    try {
      const value = JSON.parse(line);
      if (value.event === "login" && id === "workbuddy") {
        const url = new URL(value.url);
        if (url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port && !url.username && !url.password) flow.url = url.href;
      }
      if (value.event === "qr" && id === "doubao" && typeof value.path === "string") {
        const path = resolve(value.path), inside = relative(resolve(tmpdir()), path);
        if (inside && !inside.startsWith("..") && !isAbsolute(inside) && /\.png$/i.test(path) && statSync(path).size < 2 * 1024 * 1024) {
          const bytes = readFileSync(path);
          if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) flow.qr = bytes;
        }
      }
      if (value.event === "status") {
        cache.set(cli, { authenticated: value.authenticated === true, checkedAt: Date.now() });
        if (value.authenticated === true) { flow.phase = "succeeded"; clearTimeout(timer); delete flow.url; delete flow.qr; void flow.stop(); }
        else fail();
      }
      if (value.event === "error") fail();
    } catch {}
  });
  child.stdin.end();
  return desktopAgentFlow(id);
}
