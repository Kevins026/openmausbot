import { randomUUID } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { writeFileAtomic } from "./atomic.ts";
import { dataHome } from "./data-dir.ts";

export interface LocalProject {
  id: string;
  name: string;
  path: string;
  createdAt: number;
}

interface ProjectState {
  projects: LocalProject[];
  codexPath?: string;
  defaultParent?: string;
}

export class ProjectError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 400) { super(code); this.code = code; this.status = status; }
}

export function projectName(value: unknown): string {
  if (typeof value !== "string") throw new ProjectError("name");
  const name = value.trim();
  if (!name || name.length > 60 || /[<>:"/\\|?*]/.test(name) || [...name].some(character => character.charCodeAt(0) < 32) || /[. ]$/.test(name) ||
    /^(?:\.{1,2}|con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i.test(name)) throw new ProjectError("name");
  return name;
}

export function codexLaunchEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const allowed = new Set(["systemroot", "windir", "comspec", "temp", "tmp", "path", "pathext", "userprofile",
    "appdata", "localappdata", "homedrive", "homepath", "systemdrive", "username", "home", "lang", "lc_all", "tz", "codex_home"]);
  return Object.fromEntries(Object.entries(env).filter(([key]) => allowed.has(key.toLowerCase())));
}

export async function detectCodexDesktop(env: NodeJS.ProcessEnv = process.env, platform = process.platform): Promise<string | null> {
  if (platform === "win32") {
    const alias = env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Microsoft", "WindowsApps", "chatgpt-desktop.exe");
    if (alias && existsSync(alias)) return alias;
    const directory = await new Promise<string>(done => execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "(Get-AppxPackage -Name 'OpenAI.Codex' | Select-Object -First 1).InstallLocation"],
    { windowsHide: true, timeout: 5000, maxBuffer: 4096 }, (error, stdout) => done(error ? "" : stdout.trim())));
    const executable = directory && join(directory, "app", "ChatGPT.exe");
    return executable && existsSync(executable) ? executable : null;
  }
  if (platform === "darwin") {
    return ["/Applications/ChatGPT.app/Contents/MacOS/ChatGPT", "/Applications/Codex.app/Contents/MacOS/Codex"].find(existsSync) ?? null;
  }
  return null;
}

export async function launchCodexProject(executable: string, folder: string): Promise<void> {
  // Codex desktop 26.1120.6357 parses --open-project as a new-thread route with its workspace path.
  await new Promise<void>((done, reject) => {
    const child = spawn(executable, ["--open-project", folder], {
      windowsHide: true, detached: true, stdio: "ignore", env: codexLaunchEnvironment(process.env),
    });
    child.once("error", reject);
    child.once("spawn", () => { child.unref(); done(); });
  });
}

export class ProjectRegistry {
  private readonly fallbackParent: string;
  readonly dataDir: string;
  private readonly file: string;
  private detected: Promise<string | null> | undefined;
  constructor(dataDir: string, options: { defaultParent?: string; detect?: () => Promise<string | null>; launch?: typeof launchCodexProject } = {}) {
    this.dataDir = dataDir;
    this.file = join(dataDir, "projects.json");
    this.fallbackParent = options.defaultParent ?? join(dataHome(), "OpenMausProjects");
    this.detect = options.detect ?? (() => detectCodexDesktop());
    this.launch = options.launch ?? launchCodexProject;
  }
  private readonly detect: () => Promise<string | null>;
  private readonly launch: typeof launchCodexProject;
  private read(): ProjectState {
    if (!existsSync(this.file)) return { projects: [] };
    const data = JSON.parse(readFileSync(this.file, "utf8")) as ProjectState;
    if (!Array.isArray(data.projects) || data.projects.some(project => !project.id || typeof project.name !== "string" ||
      typeof project.path !== "string" || !isAbsolute(project.path) || typeof project.createdAt !== "number")) throw new ProjectError("registry", 500);
    return data;
  }
  private save(state: ProjectState): void {
    mkdirSync(this.dataDir, { recursive: true });
    writeFileAtomic(this.file, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
  }
  list(): LocalProject[] { return this.read().projects; }
  get defaultParent(): string { return this.read().defaultParent ?? this.fallbackParent; }
  configureParent(value: unknown): void {
    if (typeof value !== "string" || !isAbsolute(value) || !existsSync(value) || !statSync(value).isDirectory()) throw new ProjectError("folder");
    this.save({ ...this.read(), defaultParent: realpathSync(value) });
  }
  create(value: unknown, parent?: unknown): LocalProject {
    const name = projectName(value);
    if (parent !== undefined && (typeof parent !== "string" || !isAbsolute(parent))) throw new ProjectError("folder");
    const chosen = typeof parent === "string" ? parent : this.defaultParent;
    if (chosen === this.fallbackParent) mkdirSync(chosen, { recursive: true });
    if (!existsSync(chosen) || !statSync(chosen).isDirectory()) throw new ProjectError("folder");
    const folder = join(realpathSync(chosen), name);
    const state = this.read();
    if (existsSync(folder) || state.projects.some(project => resolve(project.path).toLowerCase() === resolve(folder).toLowerCase())) throw new ProjectError("exists", 409);
    try { mkdirSync(folder); } catch { throw new ProjectError("folder"); }
    const project = { id: randomUUID(), name, path: realpathSync(folder), createdAt: Date.now() };
    this.save({ ...state, projects: [...state.projects, project] });
    return project;
  }
  async executable(): Promise<string | null> {
    const saved = this.read().codexPath;
    if (saved) return existsSync(saved) ? saved : null;
    return this.detected ??= this.detect();
  }
  configure(value: unknown): void {
    if (typeof value !== "string" || !isAbsolute(value) || !existsSync(value) || !statSync(value).isFile()) throw new ProjectError("executable");
    if (process.platform === "win32" && !/\.exe$/i.test(value)) throw new ProjectError("executable");
    this.save({ ...this.read(), codexPath: realpathSync(value) });
  }
  async open(id: string): Promise<void> {
    const project = this.list().find(project => project.id === id);
    if (!project) throw new ProjectError("missing", 404);
    if (!existsSync(project.path) || !statSync(project.path).isDirectory()) throw new ProjectError("folder");
    const executable = await this.executable();
    if (!executable) throw new ProjectError("codexMissing", 409);
    try { await this.launch(executable, project.path); } catch { throw new ProjectError("codexFailed", 502); }
  }
}
