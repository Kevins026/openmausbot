import { fromPairedDevice, isProxied, ownerOrAdmin } from "../request-auth.ts";
import { ProjectError, ProjectRegistry } from "../projects.ts";
import type { Store } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createProjectRoutes(deps: { registry: ProjectRegistry; store: Pick<Store, "createBot" | "bots">; hosted: boolean }): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== "/api/projects" && !path.startsWith("/api/projects/")) return PASS;
    if (deps.hosted || auth.kind !== "loopback" || !ownerOrAdmin(auth) || fromPairedDevice(req, auth) || isProxied(req)) {
      return json(res, 403, { error: "projects.localOnly", code: "localOnly" });
    }
    res.setHeader("Cache-Control", "no-store");
    try {
      if (path === "/api/projects" && method === "GET") return json(res, 200, {
        projects: deps.registry.list().map(project => ({ ...project, botIds: deps.store.bots.filter(bot => bot.cwd === project.path).map(bot => bot.id) })),
        defaultParent: deps.registry.defaultParent, codexPath: await deps.registry.executable(),
      });
      if (method !== "POST") return json(res, 405, { error: "projects.method", code: "method" });
      if (!String(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) return json(res, 415, { error: "projects.method", code: "method" });
      const body = await readBody(req, 4096);
      if (path === "/api/projects") {
        const project = deps.registry.create(body?.name, body?.parent);
        let botId: string | undefined;
        let botFailed = false;
        if (body?.createBot !== false) {
          try { botId = deps.store.createBot({ name: project.name, section: project.name, cwd: project.path }, { seedMessages: false }).id; }
          catch { botFailed = true; }
        }
        let codexCode: string | undefined;
        if (body?.openCodex === true) {
          try { await deps.registry.open(project.id); }
          catch (error) { codexCode = error instanceof ProjectError ? error.code : "codexFailed"; }
        }
        return json(res, 201, { project, botId, botFailed, codexCode, codexRequested: body?.openCodex === true && !codexCode });
      }
      if (path === "/api/projects/parent") { deps.registry.configureParent(body?.path); return json(res, 200, { defaultParent: deps.registry.defaultParent }); }
      if (path === "/api/projects/codex") { deps.registry.configure(body?.path); return json(res, 200, { ok: true }); }
      const match = /^\/api\/projects\/([a-f0-9-]+)\/codex$/.exec(path);
      if (match) { await deps.registry.open(match[1]!); return json(res, 200, { requested: true }); }
      return json(res, 404, { error: "projects.missing", code: "missing" });
    } catch (error) {
      const code = error instanceof ProjectError ? error.code : "failed";
      return json(res, error instanceof ProjectError ? error.status : 500, { error: `projects.${code}`, code });
    }
  };
}
