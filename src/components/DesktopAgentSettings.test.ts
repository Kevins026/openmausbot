// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ api: vi.fn(), refreshInstances: vi.fn(async () => {}), refreshModels: vi.fn(async () => {}), openLink: vi.fn(async () => {}) }));
vi.mock("@/state/store", () => ({ api: fixture.api }));
vi.mock("@/state/store-select", () => ({ useStoreActions: () => fixture }));
vi.mock("@/lib/app-links", () => ({ openExternalLink: fixture.openLink }));
const { DesktopAgentSettings } = await import("./DesktopAgentSettings");
let host: HTMLDivElement, root: Root;
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 0)); };
let agent: Record<string, unknown>;
const button = (text: string) => [...host.querySelectorAll("button")].find(button => button.textContent === text)!;
beforeEach(() => {
  vi.clearAllMocks();
  agent = { id: "doubao", name: "Doubao", path: "C:/tools/doubao.cmd", installed: true, configured: false, authenticated: null, checkedAt: 0, flow: null };
  fixture.api.mockImplementation(async (path: string) => {
    if (path === "/api/desktop-agents") return { agents: [{ ...agent }] };
    if (path.endsWith("/configure")) { agent.configured = true; return { ok: true }; }
    if (path.endsWith("/check")) { agent.authenticated = false; return { authenticated: false }; }
    if (path.endsWith("/login")) { agent.flow = { id: "flow", phase: "waiting", qrUrl: "/api/desktop-agents/doubao/qr?flow=flow" }; return {}; }
    if (path.endsWith("/cancel")) { agent.flow = { id: "flow", phase: "cancelled" }; return {}; }
    throw new Error("unexpected request");
  });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(() => { flushSync(() => root.unmount()); host.remove(); });
async function render() { flushSync(() => root.render(createElement(DesktopAgentSettings))); await settle(); }

describe("desktop account settings", () => {
  it("saves the detected path and checks the account before offering login", async () => {
    await render(); expect(host.textContent).toContain("Not configured");
    button("Configure").click(); await settle();
    expect(button("Sign in")).toBeUndefined();
    button("Save and check").click(); await settle();
    expect(fixture.api).toHaveBeenCalledWith("/api/desktop-agents/doubao/configure", { method: "POST", body: JSON.stringify({ path: "C:/tools/doubao.cmd" }) });
    expect(host.textContent).toContain("Not signed in"); expect(button("Sign in")).toBeTruthy();
    expect(fixture.refreshModels).not.toHaveBeenCalled();
  });
  it("shows the QR inside settings and lets the person cancel without a terminal", async () => {
    agent.configured = true; agent.authenticated = false;
    await render(); button("Configure").click(); await settle(); button("Sign in").click(); await settle();
    expect(host.querySelector("img")?.getAttribute("src")).toBe("/api/desktop-agents/doubao/qr?flow=flow");
    button("Cancel").click(); await settle();
    expect(host.querySelector("img")).toBeNull(); expect(button("Sign in")).toBeTruthy();
  });
  it("offers Doubao account switching without automatically logging the account out", async () => {
    agent.configured = true; agent.authenticated = true;
    await render(); button("Configure").click(); await settle();
    expect(host.textContent).toContain("Signed in"); expect(button("Sign in")).toBeUndefined();
    expect(button("Sign in again")).toBeTruthy();
    expect(fixture.api.mock.calls.filter(([path]) => path !== "/api/desktop-agents")).toHaveLength(0);
    button("Sign in again").click(); await settle();
    expect(fixture.api).toHaveBeenCalledWith("/api/desktop-agents/doubao/login", { method: "POST", body: "{}" });
  });
  it("lets a WorkBuddy account authorize again even when its stored profile is present", async () => {
    agent.id = "workbuddy"; agent.name = "WorkBuddy"; agent.configured = true; agent.authenticated = true;
    await render(); button("Configure").click(); await settle();
    expect(button("Sign in again")).toBeTruthy();
  });
});
