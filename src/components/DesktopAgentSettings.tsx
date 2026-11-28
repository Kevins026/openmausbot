import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/state/store";
import { useStoreActions } from "@/state/store-select";
import { t } from "@/lib/i18n";
import { openExternalLink } from "@/lib/app-links";
import { SettingsGroup, SettingsRows, StatusDot } from "./SettingsPrimitives";

type AgentId = "workbuddy" | "doubao";
interface AgentFlow { id: string; phase: "waiting" | "succeeded" | "failed" | "cancelled"; url?: string; qrUrl?: string; error?: string }
interface Agent { id: AgentId; name: string; path: string; installed: boolean; configured: boolean; authenticated: boolean | null; checkedAt: number; error?: string; flow: AgentFlow | null }

export function DesktopAgentSettings() {
  const { refreshInstances, refreshModels } = useStoreActions();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [open, setOpen] = useState<AgentId | null>(null);
  const [paths, setPaths] = useState<Partial<Record<AgentId, string>>>({});
  const [busy, setBusy] = useState<AgentId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const completed = useRef(new Set<string>());
  const load = useCallback(async () => {
    const result = await api("/api/desktop-agents") as { agents: Agent[] };
    setAgents(result.agents);
    return result.agents;
  }, []);
  useEffect(() => { void load().catch(() => setUnavailable(true)); }, [load]);
  const waiting = agents.some(agent => agent.flow?.phase === "waiting");
  useEffect(() => {
    if (!waiting) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await load();
        if (disposed) return;
        for (const agent of result) {
          if (agent.flow?.phase === "succeeded" && !completed.current.has(agent.flow.id)) {
            completed.current.add(agent.flow.id);
            await refreshInstances(); await refreshModels(agent.id);
          }
        }
      } catch { if (!disposed) setError(t("desktopAgents.refreshFailed")); }
      if (!disposed) timer = setTimeout(() => void poll(), 2000);
    };
    timer = setTimeout(() => void poll(), 1000);
    return () => { disposed = true; clearTimeout(timer); };
  }, [waiting, load, refreshInstances, refreshModels]);

  const run = async (agent: Agent, action: "configure" | "check" | "login" | "cancel") => {
    if (busy) return;
    setBusy(agent.id); setError(null);
    try {
      await api(`/api/desktop-agents/${agent.id}/${action}`, { method: "POST", body: JSON.stringify(action === "configure" ? { path: paths[agent.id] ?? agent.path } : {}) });
      if (action === "configure") {
        setPaths(previous => { const next = { ...previous }; delete next[agent.id]; return next; });
        await api(`/api/desktop-agents/${agent.id}/check`, { method: "POST", body: "{}" });
      }
      const updated = await load();
      if (action === "configure" || action === "check") {
        await refreshInstances();
        if (updated.find(row => row.id === agent.id)?.authenticated) await refreshModels(agent.id);
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : t("desktopAgents.actionFailed")); }
    finally { setBusy(null); }
  };
  if (unavailable) return null;
  return <SettingsGroup label={t("desktopAgents.title")} block="desktop-accounts" footnote={t("desktopAgents.persistHint")}>
    {agents.length === 0 ? <p role="status" className="px-4 text-[13px] text-ink-secondary">{t("desktopAgents.preparing")}</p> : <SettingsRows>
      {agents.map(agent => {
        const expanded = open === agent.id, pending = busy === agent.id, signingIn = agent.flow?.phase === "waiting";
        const status = !agent.configured ? "desktopAgents.notConfigured" : agent.authenticated === true ? "desktopAgents.signedIn"
          : agent.authenticated === false ? "desktopAgents.signedOut" : "desktopAgents.unchecked";
        return <div key={agent.id} data-desktop-agent={agent.id}>
          <div className="flex min-h-16 items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1"><span className="block text-[14px] text-ink">{agent.name}</span>
              <span className="block text-[13px] text-ink-secondary"><StatusDot tone={agent.authenticated === true ? "success" : agent.authenticated === false ? "warning" : null} />{t(status)}</span></span>
            <button type="button" className="ui-button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : agent.id)}>{t(expanded ? "common.close" : "desktopAgents.configure")}</button>
          </div>
          {expanded && <div className="space-y-3 px-4 pb-4">
            <label className="block space-y-1 text-[13px] text-ink-secondary">
              <span>{t(agent.id === "workbuddy" ? "desktopAgents.workbuddyPath" : "desktopAgents.doubaoPath")}</span>
              <input className="ui-input w-full" value={paths[agent.id] ?? agent.path} disabled={pending || signingIn} autoComplete="off" spellCheck={false}
                onChange={event => setPaths(previous => ({ ...previous, [agent.id]: event.target.value }))} />
            </label>
            {!agent.installed && <p className="text-[13px] text-ink-secondary">{t("desktopAgents.installHint")}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="ui-button" disabled={!!busy || signingIn} onClick={() => void load().then(found => { const row = found.find(row => row.id === agent.id); if (row) setPaths(previous => ({ ...previous, [agent.id]: row.path })); }).catch(() => setError(t("desktopAgents.refreshFailed")))}>{t("desktopAgents.detect")}</button>
              <button type="button" className="ui-button" disabled={!!busy || signingIn || !(paths[agent.id] ?? agent.path).trim()} onClick={() => void run(agent, "configure")}>{t("desktopAgents.saveCheck")}</button>
              {agent.configured && <button type="button" className="ui-button" disabled={!!busy || signingIn} onClick={() => void run(agent, "check")}>{t("desktopAgents.check")}</button>}
              {agent.configured && (agent.authenticated !== true || agent.id === "workbuddy") && !signingIn && <button type="button" className="ui-button" disabled={!!busy} onClick={() => void run(agent, "login")}>{t(agent.authenticated === true ? "accounts.signInAgain" : "desktopAgents.login")}</button>}
              {signingIn && <button type="button" className="ui-button" disabled={!!busy} onClick={() => void run(agent, "cancel")}>{t("common.cancel")}</button>}
            </div>
            {pending && <p role="status" className="flex items-center gap-2 text-[13px] text-ink-secondary"><Loader2 className="animate-spin motion-reduce:animate-none" size={14} />{t("desktopAgents.working")}</p>}
            {agent.error && <p role="alert" className="text-[13px] text-ink-secondary">{t("desktopAgents.checkFailed")}</p>}
            {signingIn && <div aria-live="polite" className="space-y-2">
              <p className="text-[13px] text-ink-secondary">{t(agent.id === "doubao" ? "desktopAgents.scan" : "desktopAgents.browser")}</p>
              {agent.flow?.qrUrl && <img src={agent.flow.qrUrl} alt={t("desktopAgents.qrAlt")} className="h-auto w-56 max-w-full rounded-lg" />}
              {agent.flow?.url && <button type="button" className="ui-button" onClick={() => void openExternalLink(agent.flow!.url!).catch(() => setError(t("desktopAgents.openFailed")))}>{t("desktopAgents.openLogin")}</button>}
              {!agent.flow?.qrUrl && !agent.flow?.url && <p role="status" className="text-[13px] text-ink-secondary">{t("desktopAgents.preparing")}</p>}
            </div>}
            {agent.flow?.phase === "failed" && <p role="alert" className="text-[13px] text-ink-secondary">{t("desktopAgents.loginFailed")}</p>}
          </div>}
        </div>;
      })}
    </SettingsRows>}
    {error && <p role="alert" className="px-4 text-[13px] text-ink-secondary">{error}</p>}
  </SettingsGroup>;
}
