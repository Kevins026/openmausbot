// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocale, t } from "@/lib/i18n";
import { ProjectsPage } from "./ProjectsPage";

const fixture = vi.hoisted(() => ({ api: vi.fn(), dispatch: vi.fn() }));
vi.mock("@/state/store", async original => ({ ...await original<object>(), api: fixture.api }));
vi.mock("@/state/store-select", () => ({ useStoreDispatch: () => fixture.dispatch }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
const project = { id: "test-project", name: "业务 project", path: "C:/fixture/业务 project", botIds: ["project-bot"] };
beforeEach(() => {
  setLocale("en"); vi.clearAllMocks();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const mount = async () => { await act(async () => root.render(createElement(ProjectsPage))); };
const button = (label: string) => [...host.querySelectorAll("button")].find(button => button.textContent === label)!;
const name = async (value: string) => { await act(async () => {
  const input = host.querySelector<HTMLInputElement>('input[aria-label="Project name"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}); };

it("creates a project with explicit assistant and Codex choices, then opens its own bot", async () => {
  let created = false;
  fixture.api.mockImplementation(async (_path, options) => {
    if (options?.method === "POST") { created = true; return { project, botId: "project-bot", botFailed: false, codexRequested: false }; }
    return { projects: created ? [project] : [], defaultParent: "C:/fixture", codexPath: "C:/fixture/ChatGPT.exe" };
  });
  await mount(); await name(project.name);
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Open in Codex after creating"]')!.click());
  await act(async () => button("Create project").click());
  const post = fixture.api.mock.calls.find(([, options]) => options?.method === "POST");
  expect(JSON.parse(post![1].body)).toEqual({ name: project.name, parent: "C:/fixture", createBot: true, openCodex: false });
  expect(host.textContent).toContain(project.path);
  expect(host.textContent).toContain("Project created.");
  await act(async () => button("Open conversation").click());
  expect(fixture.dispatch.mock.calls.map(([action]) => action)).toEqual([{ type: "select", id: "project-bot" }, { type: "toggleAppSettings", open: false }]);
});

it("restores the saved parent after closing and reopening settings", async () => {
  let saved = "C:/fixture";
  fixture.api.mockImplementation(async (path, options) => {
    if (path === "/api/projects/parent") { saved = JSON.parse(options.body).path; return { defaultParent: saved }; }
    return { projects: [], defaultParent: saved, codexPath: null };
  });
  await mount();
  await act(async () => {
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Project parent folder"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "D:/业务项目");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("Save").click());
  expect(saved).toBe("D:/业务项目");
  await act(async () => root.render(null));
  await mount();
  expect(host.querySelector<HTMLInputElement>('input[aria-label="Project parent folder"]')!.value).toBe(saved);
});

it("keeps the project name and refreshes an error message when the language changes", async () => {
  fixture.api.mockImplementation(async (_path, options) => {
    if (options?.method === "POST") throw new Error("projects.exists");
    return { projects: [], defaultParent: "C:/fixture", codexPath: null };
  });
  await mount(); await name("kept name");
  await act(async () => button("Create project").click());
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(t("projects.exists"));
  await act(async () => setLocale("zh"));
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(t("projects.exists"));
  expect(host.querySelector<HTMLInputElement>('input[aria-label="项目名称"]')!.value).toBe("kept name");
});
