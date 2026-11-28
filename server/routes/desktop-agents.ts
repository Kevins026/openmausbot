import { persistableInstanceConfigs } from "../config.ts";
import { fromPairedDevice, isProxied, ownerOrAdmin } from "../request-auth.ts";
import { cancelDesktopAgentLogin, checkDesktopAgentAuth, configureDesktopAgent, desktopAgentCachedAuth, desktopAgentCommand,
  desktopAgentFlow, desktopAgentIds, desktopAgentInstalled, desktopAgentName, desktopAgentQr, discoverDesktopAgent, isDesktopAgent,
  startDesktopAgentLogin } from "../desktop-agents.ts";
import type { InstanceRouteDeps } from "./instances.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createDesktopAgentRoutes(deps: InstanceRouteDeps): RouteHandler {
  const cliOf = (id: string) => {
    const entry = deps.cfg.instances?.[id];
    const cli = (entry?.config as { cli?: unknown } | undefined)?.cli;
    return entry?.driver === "customAcp" && typeof cli === "string" && desktopAgentCommand(cli)?.id === id ? cli : null;
  };
  return async ({ req, res, path, method, url, auth, json, readBody }) => {
    if (!path.startsWith("/api/desktop-agents")) return PASS;
    if (deps.hostedModels || auth.kind !== "loopback" || !ownerOrAdmin(auth) || fromPairedDevice(req, auth) || isProxied(req)) {
      return json(res, 403, { error: "Configure these accounts on the computer running OpenMausBot." });
    }
    res.setHeader("Cache-Control", "no-store");
    if (path === "/api/desktop-agents" && method === "GET") {
      const instances = persistableInstanceConfigs(deps.cfg);
      return json(res, 200, { agents: desktopAgentIds.map(id => {
        const cli = cliOf(id), path = discoverDesktopAgent(id, instances);
        return { id, name: desktopAgentName(id), path, configured: !!cli, installed: desktopAgentInstalled(id, path),
          ...(cli ? desktopAgentCachedAuth(cli) : { authenticated: null, checkedAt: 0 }), flow: desktopAgentFlow(id) };
      }) });
    }
    const match = /^\/api\/desktop-agents\/(workbuddy|doubao)\/(configure|check|login|cancel|qr)$/.exec(path);
    if (!match || !isDesktopAgent(match[1]!)) return json(res, 404, { error: "No such account action." });
    const id = match[1], action = match[2];
    if (action === "qr" && method === "GET") {
      const bytes = desktopAgentQr(id, url.searchParams.get("flow") ?? "");
      if (!bytes) return json(res, 404, { error: "The login code has expired. Start again." });
      res.setHeader("Content-Type", "image/png"); res.setHeader("X-Content-Type-Options", "nosniff"); res.end(bytes); return;
    }
    if (method !== "POST") return json(res, 405, { error: "Use POST." });
    if (!String(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) return json(res, 415, { error: "Use application/json." });
    const body = await readBody(req, 4096);
    if (action === "configure") {
      if (typeof body?.path !== "string") return json(res, 400, { error: "Choose an installation path." });
      const inUse = deps.store.bots.some(bot => (bot.busy || deps.store.tasks(bot.id).some(task => deps.threadBusy(bot.id, task.threadId))) &&
        (bot.modelSelection.instanceId === id || deps.store.tasks(bot.id).some(task => task.modelSelection?.instanceId === id)));
      if (deps.providerConfigBusy.get() || inUse) return json(res, 409, { error: "Wait for running tasks to finish before changing this connection." });
      deps.providerConfigBusy.set(true); deps.providerInstancesChanging.add(id);
      try {
        const instances = configureDesktopAgent(id, body.path, persistableInstanceConfigs(deps.cfg));
        await cancelDesktopAgentLogin(id);
        await deps.persistProviderInstance(id, instances);
        deps.registry.forgetSnapshots();
        return json(res, 200, { ok: true });
      } catch (error) { return json(res, 400, { error: error instanceof Error ? error.message : "Could not save this connection." }); }
      finally { deps.providerInstancesChanging.delete(id); deps.providerConfigBusy.set(false); }
    }
    const cli = cliOf(id);
    if (!cli) return json(res, 409, { error: "Save the installation path first." });
    if (action === "check") {
      const result = await checkDesktopAgentAuth(cli, true);
      deps.registry.forgetSnapshots();
      return json(res, 200, result);
    }
    if (action === "login") {
      const flow = await startDesktopAgentLogin(id, cli);
      deps.registry.forgetSnapshots();
      return json(res, 200, { flow });
    }
    if (action === "cancel") { await cancelDesktopAgentLogin(id); return json(res, 200, { ok: true }); }
    return json(res, 405, { error: "Unsupported account action." });
  };
}
