import { useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { useBotEditor } from "./BotEditorContext";
import type { ManagedSkill } from "./SkillsSection";

export function SkillLabel({ skill }: { skill: Pick<ManagedSkill, "name" | "note"> }) {
  return skill.note ? <span className="min-w-0"><span className="block font-sans">{skill.note}</span><span className="block font-mono text-[12px] font-normal text-ink-secondary">{skill.name}</span></span> : <>{skill.name}</>;
}

export function SkillManagement({ botId, skills, onRefresh }: { botId: string; skills: ManagedSkill[]; onRefresh: () => Promise<void> }) {
  const { request: api } = useBotEditor();
  const [selected, setSelected] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { setSelected([]); setDrafts({}); setMessage(""); setError(""); }, [botId]);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : t("skills.management.failed")); }
    finally { setBusy(false); }
  };
  const save = (skill: ManagedSkill) => void run(async () => {
    await api(`/api/bots/${botId}/skills/${encodeURIComponent(skill.name)}`, { method: "PATCH", body: JSON.stringify({ note: drafts[skill.name] ?? skill.note ?? "" }) });
    await onRefresh();
    setDrafts(current => { const next = { ...current }; delete next[skill.name]; return next; });
    setMessage(t("skills.management.saved"));
  });
  const remove = (skill: ManagedSkill) => {
    if (busy) return;
    const confirmKey = skill.origin === "library" ? "skills.unassignConfirm" : skill.allBots ? "skills.allBots.removeConfirm" : skill.origin === "imported" ? "skills.imported.removeConfirm" : "botPanel.skills.removeConfirm";
    if (!window.confirm(t(confirmKey, { name: skill.note ? `${skill.note} (${skill.name})` : skill.name }))) return;
    void run(async () => {
      await api(`/api/bots/${botId}/skills/${encodeURIComponent(skill.name)}${skill.allBots ? "/all-bots" : ""}`, { method: "DELETE" });
      setSelected(current => current.filter(name => name !== skill.name));
      await onRefresh();
      setMessage(t("skills.management.removed"));
    });
  };
  const exportSelected = () => void run(async () => {
    const names = selected.filter(name => skills.some(skill => skill.name === name));
    const bundle = await api(`/api/bots/${botId}/skills?export=1&names=${encodeURIComponent(names.join(","))}`);
    const href = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = href; anchor.download = `maus-skills-${new Date().toISOString().slice(0, 10)}.maus-skills.json`;
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    setMessage(t("skills.management.exported", { count: names.length }));
  });
  const importFile = (input: File) => void run(async () => {
    if (input.size > 24 * 1024 * 1024) throw new Error(t("skills.management.tooLarge"));
    let bundle: unknown;
    try { bundle = JSON.parse(await input.text()); } catch { throw new Error(t("skills.management.invalid")); }
    const result = await api<{ imported: string[]; skipped: string[]; errors: string[] }>(`/api/bots/${botId}/skills`, { method: "POST", body: JSON.stringify({ bundle }) });
    await onRefresh();
    setMessage(t("skills.management.imported", { count: result.imported.length, skipped: result.skipped.length }) + (result.skipped.length ? ` (${result.skipped.join(", ")})` : ""));
    if (result.errors.length) setError(result.errors.join("; "));
  });
  const allSelected = skills.length > 0 && skills.every(skill => selected.includes(skill.name));
  const actionClass = "rounded-lg bg-control px-3 py-1.5 text-[13px] text-ink hover:bg-raised-hover disabled:opacity-50";
  return <details className="rounded-xl border border-hairline bg-card p-3" data-skill-management>
    <summary className="cursor-pointer text-[14px] font-medium text-ink">{t("skills.management.title")}</summary>
    <p className="my-2 text-[12px] leading-relaxed text-ink-secondary">{t("skills.management.help")}</p>
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1.5 text-[13px] text-ink-secondary"><input type="checkbox" checked={allSelected} disabled={busy || !skills.length} onChange={() => setSelected(allSelected ? [] : skills.map(skill => skill.name))} />{t("skills.management.selectAll")}</label>
      <button type="button" className={actionClass} disabled={busy || !selected.length} onClick={exportSelected}>{t("skills.management.export", { count: selected.length })}</button>
      <button type="button" className={actionClass} disabled={busy} onClick={() => file.current?.click()}>{t("skills.management.import")}</button>
      <input ref={file} type="file" accept="application/json,.json" className="hidden" aria-label={t("skills.management.import")} onChange={event => {
        const chosen = event.target.files?.[0]; event.target.value = ""; if (chosen) importFile(chosen);
      }} />
    </div>
    <div className="flex flex-col gap-3">{skills.map(skill => {
      const value = drafts[skill.name] ?? skill.note ?? "";
      return <div key={skill.name} className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2">
        <label className="flex min-w-0 basis-full items-center gap-2 text-[13px] text-ink"><input type="checkbox" checked={selected.includes(skill.name)} disabled={busy} onChange={() => setSelected(current => current.includes(skill.name) ? current.filter(name => name !== skill.name) : [...current, skill.name])} /><span className="break-all font-mono">{skill.name}</span></label>
        <input value={value} maxLength={160} disabled={busy} aria-label={t("skills.management.note", { name: skill.name })} placeholder={t("skills.management.placeholder")} onChange={event => setDrafts(current => ({ ...current, [skill.name]: event.target.value }))}
          className="min-w-0 flex-1 rounded-lg bg-inset px-2.5 py-2 text-[13px] text-ink placeholder:text-ink-tertiary" />
        <button type="button" className={actionClass} disabled={busy || value === (skill.note ?? "")} onClick={() => save(skill)}>{t("common.save")}</button>
        {skill.origin === "native" || skill.origin === "project" ? <span className="basis-full text-[12px] text-ink-secondary">{t("skills.management.external")}</span> :
          <button type="button" className={`${actionClass} hover:text-danger`} disabled={busy} aria-label={t("skills.removeName", { name: skill.name })} onClick={() => remove(skill)}>{t("skills.remove")}</button>}
      </div>;
    })}</div>
    {message && <p role="status" className="mt-3 text-[12px] text-ink-secondary">{message}</p>}
    {error && <p role="alert" className="mt-3 break-words text-[12px] text-danger">{error}</p>}
  </details>;
}
