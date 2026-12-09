import { useCallback, useEffect, useState } from "react";
import { t, tFromServer } from "@/lib/i18n";
import { useActiveLocale } from "@/lib/use-active-locale";
import { api } from "@/state/store";
import { useStoreDispatch } from "@/state/store-select";
import { SETTINGS_INPUT, SettingRow, SettingsGroup, SettingsRows, Switch } from "../../SettingsPrimitives";

interface Project { id: string; name: string; path: string; botIds: string[] }
interface ProjectsStatus { projects: Project[]; defaultParent: string; codexPath: string | null }
interface CreatedProject { project: Project; botId?: string; botFailed: boolean; codexCode?: string; codexRequested: boolean }

const failure = (cause: unknown) => cause instanceof Error && cause.message.startsWith("projects.") ? cause.message : "projects.failed";

export function ProjectsPage() {
  useActiveLocale();
  const dispatch = useStoreDispatch();
  const [status, setStatus] = useState<ProjectsStatus | null>(null);
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [codexPath, setCodexPath] = useState("");
  const [editingCodex, setEditingCodex] = useState(false);
  const [createBot, setCreateBot] = useState(true);
  const [openCodex, setOpenCodex] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<"created" | "requested" | null>(null);
  const load = useCallback(async () => {
    const next = await api<ProjectsStatus>("/api/projects");
    setStatus(next);
    setParent(next.defaultParent);
    return next;
  }, []);
  useEffect(() => { void load().catch(cause => setErrors([failure(cause)])); }, [load]);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setErrors([]); setNotice(null);
    try { await work(); } catch (cause) { setErrors([failure(cause)]); }
    finally { setBusy(false); }
  };
  const create = () => run(async () => {
    const result = await api<CreatedProject>("/api/projects", { method: "POST", body: JSON.stringify({ name,
      ...(parent.trim() ? { parent: parent.trim() } : {}), createBot, openCodex }) });
    setName("");
    await load();
    setNotice(result.codexRequested ? "requested" : "created");
    setErrors([...(result.codexCode ? [`projects.${result.codexCode}`] : []), ...(result.botFailed ? ["projects.botFailed"] : [])]);
  });
  const saveParent = (value: string) => run(async () => {
    const next = await api<{ defaultParent: string }>("/api/projects/parent", { method: "POST", body: JSON.stringify({ path: value.trim() }) });
    setParent(next.defaultParent);
    setStatus(current => current ? { ...current, defaultParent: next.defaultParent } : current);
  });
  const showBot = (id: string) => {
    dispatch({ type: "select", id });
    dispatch({ type: "toggleAppSettings", open: false });
  };
  return <>
    <SettingsGroup label={t("projects.new")} block="projects" description={t("projects.intro")}>
      <form onSubmit={event => { event.preventDefault(); if (status && name.trim() && !busy) void create(); }}><SettingsRows>
        <SettingRow title={t("projects.nameLabel")}><input className={`${SETTINGS_INPUT} max-w-[240px]`} aria-label={t("projects.nameLabel")}
          value={name} maxLength={60} disabled={busy} onChange={event => setName(event.target.value)} /></SettingRow>
        <SettingRow title={t("projects.parent")} subtitle={t("projects.parentHint")}>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2"><input className={`${SETTINGS_INPUT} min-w-0 max-w-[240px]`} aria-label={t("projects.parent")}
            value={parent} placeholder={status?.defaultParent} title={parent || status?.defaultParent} spellCheck={false} autoCapitalize="none" disabled={busy} onChange={event => setParent(event.target.value)} />
          {window.ogb?.pickFolder && <button type="button" className="ui-button shrink-0 whitespace-nowrap" disabled={busy || !status} onClick={() => void window.ogb?.pickFolder?.(parent || status?.defaultParent).then(chosen => { if (chosen) void saveParent(chosen); }).catch(cause => setErrors([failure(cause)]))}>{t("projects.choose")}</button>}
          <button type="button" className="ui-button shrink-0 whitespace-nowrap" disabled={busy || !status || !parent.trim() || parent.trim() === status.defaultParent} onClick={() => void saveParent(parent)}>{t("common.save")}</button></div>
        </SettingRow>
        <SettingRow title={t("projects.createBot")} subtitle={t("projects.botHint")}>
          <Switch aria-label={t("projects.createBot")} checked={createBot} disabled={busy} onClick={() => setCreateBot(!createBot)} />
        </SettingRow>
        <SettingRow title={t("projects.openAfter")}>
          <Switch aria-label={t("projects.openAfter")} checked={openCodex} disabled={busy} onClick={() => setOpenCodex(!openCodex)} />
        </SettingRow>
        <SettingRow title={t("projects.createHint")}>
          <button type="submit" className="ui-button" disabled={busy || !status || !name.trim()}>{t(busy ? "projects.working" : "projects.create")}</button>
        </SettingRow>
      </SettingsRows></form>
    </SettingsGroup>
    {errors.length > 0 && <p role="alert" className="text-[13px] text-danger">{errors.map(code => tFromServer(code, t("projects.failed"))).join(" ")}</p>}
    {!status && errors.length > 0 && <button type="button" className="ui-button" disabled={busy} onClick={() => void run(async () => { await load(); })}>{t("projects.retry")}</button>}
    {notice && <p role="status" className="text-[13px] text-ink-secondary">{t(notice === "requested" ? "projects.requested" : "projects.created")}</p>}
    {status && <SettingsGroup label={t("projects.title")} block="project-list" footnote={t("projects.historyHint")}>
      {status.projects.length ? <SettingsRows>{status.projects.map(project => <SettingRow key={project.id} title={project.name} subtitle={<span className="break-all">{project.path}</span>}>
        <div className="flex flex-wrap gap-2">
          {project.botIds[0] && <button type="button" className="ui-button" onClick={() => showBot(project.botIds[0]!)}>{t("projects.chat")}</button>}
          <button type="button" className="ui-button" disabled={busy} onClick={() => void run(async () => {
            await api(`/api/projects/${project.id}/codex`, { method: "POST", body: "{}" }); setNotice("requested");
          })}>{t("projects.openCodex")}</button>
        </div>
      </SettingRow>)}</SettingsRows> : <p className="text-[13px] text-ink-secondary">{t("projects.empty")}</p>}
    </SettingsGroup>}
    <SettingsGroup label={t("projects.codexConnection")} block="project-codex" footnote={t("projects.codexHint")}>
      <SettingsRows><SettingRow title={t(!status ? "projects.detecting" : status.codexPath ? "projects.codexFound" : "projects.codexNotFound")} subtitle={status?.codexPath ? <span className="break-all">{status.codexPath}</span> : undefined}>
        {status?.codexPath && !editingCodex ? <button type="button" className="ui-button" onClick={() => { setEditingCodex(true); setCodexPath(status.codexPath!); }}>{t("projects.changePath")}</button> : <div className="flex w-[280px] max-w-full items-center gap-2"><input className={`${SETTINGS_INPUT} min-w-0 flex-1`} aria-label={t("projects.executableLabel")} value={codexPath}
          placeholder={t("projects.executableLabel")} disabled={busy} onChange={event => setCodexPath(event.target.value)} />
          <button type="button" className="ui-button shrink-0 whitespace-nowrap" disabled={busy || !codexPath.trim()} onClick={() => void run(async () => {
            await api("/api/projects/codex", { method: "POST", body: JSON.stringify({ path: codexPath.trim() }) }); await load(); setCodexPath(""); setEditingCodex(false);
          })}>{t("common.save")}</button></div>}
      </SettingRow></SettingsRows>
    </SettingsGroup>
  </>;
}
