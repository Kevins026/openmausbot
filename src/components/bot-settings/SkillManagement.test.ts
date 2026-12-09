// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { SkillManagement, SkillLabel } from "./SkillManagement";
import type { ManagedSkill } from "./SkillsSection";

const state = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("./BotEditorContext", () => ({ useBotEditor: () => ({ request: state.request }) }));
const skill: ManagedSkill = { name: "frontend-design", note: "界面设计", description: "Layout", enabled: false, source: "fixture", warnings: [] };
let host: HTMLDivElement, root: Root;
const refresh = vi.fn(async () => {});
const render = (botId = "one", skills = [skill]) => flushSync(() => root.render(createElement(SkillManagement, { botId, skills, onRefresh: refresh })));
const settle = async () => { for (let n = 0; n < 4; n++) await new Promise(done => setTimeout(done, 0)); };
const click = (element: Element) => flushSync(() => (element as HTMLElement).click());
beforeEach(() => {
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  state.request.mockReset(); refresh.mockClear(); render();
});
afterEach(() => { flushSync(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("saves a display note without changing the skill switch or its invocation name", async () => {
  const input = host.querySelector<HTMLInputElement>('input[type="text"], input:not([type])')!;
  flushSync(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "网页与内容排版");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  state.request.mockResolvedValue({ note: "网页与内容排版" });
  click([...host.querySelectorAll("button")].find(button => button.textContent === "Save")!);
  await settle();
  expect(state.request).toHaveBeenCalledWith("/api/bots/one/skills/frontend-design", { method: "PATCH", body: JSON.stringify({ note: "网页与内容排版" }) });
  expect(refresh).toHaveBeenCalledOnce();
});
it("exports only the selected skill and clears selections when changing bots", async () => {
  const create = vi.fn(() => "blob:skills");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  state.request.mockResolvedValue({ format: "openmausbot-skills", version: 1, skills: [] });
  click(host.querySelectorAll('input[type="checkbox"]')[1]!);
  click([...host.querySelectorAll("button")].find(button => button.textContent?.startsWith("Export selected"))!);
  await settle();
  expect(state.request).toHaveBeenCalledWith("/api/bots/one/skills?export=1&names=frontend-design");
  expect(create).toHaveBeenCalledOnce();
  render("two");
  await settle();
  expect(host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1]!.checked).toBe(false);
});
it("displays both the note and original name", () => {
  flushSync(() => root.render(createElement(SkillLabel, { skill })));
  expect(host.textContent).toContain("界面设计");
  expect(host.textContent).toContain("frontend-design");
});
it("confirms removal and preserves tool-managed source folders", async () => {
  const confirm = vi.fn(() => false);
  window.confirm = confirm;
  click(host.querySelector('[aria-label="Remove frontend-design"]')!);
  expect(state.request).not.toHaveBeenCalled();
  confirm.mockReturnValue(true); state.request.mockResolvedValue({ ok: true });
  click(host.querySelector('[aria-label="Remove frontend-design"]')!);
  await settle();
  expect(state.request).toHaveBeenCalledWith("/api/bots/one/skills/frontend-design", { method: "DELETE" });
  expect(refresh).toHaveBeenCalledOnce();
  render("one", [{ ...skill, origin: "native" }]);
  expect(host.querySelector('[aria-label="Remove frontend-design"]')).toBeNull();
});
