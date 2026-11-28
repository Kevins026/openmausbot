import { describe, expect, it, vi } from "vitest";
import { workbuddyAcpBridge } from "./workbuddy-acp-bridge.mjs";

describe("WorkBuddy account catalog", () => {
  it("replaces the startup catalog with the account's catalog before returning session/new", () => {
    const child = [], client = [];
    const bridge = workbuddyAcpBridge({ writeChild: line => child.push(JSON.parse(line)), writeClient: line => client.push(JSON.parse(line)) });
    bridge.fromClient(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "session/new", params: { cwd: "/fixture" } }));
    bridge.fromAgent("local web login URL (not protocol)");
    bridge.fromAgent(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { sessionId: "session", models: { currentModelId: "auto", availableModels: [{ modelId: "old", name: "Old" }] } } }));
    expect(client).toEqual([]);
    expect(child[1].params).toEqual({ sessionId: "session", configId: "model", value: "auto" });
    bridge.fromAgent(JSON.stringify({ jsonrpc: "2.0", id: child[1].id, result: { configOptions: [{ id: "model", currentValue: "auto", options: [{ value: "auto", name: "Auto" }, { value: "hy4flash-free", name: "Hy4 flash" }] }] } }));
    expect(client[0].id).toBe(1);
    expect(client[0].result.models.availableModels.map(model => model.modelId)).toEqual(["auto", "hy4flash-free"]);
    bridge.close();
  });
  it("preserves unrelated messages and falls back to the native catalog on a failed refresh", () => {
    const child = [], client = [];
    const bridge = workbuddyAcpBridge({ writeChild: line => child.push(JSON.parse(line)), writeClient: line => client.push(JSON.parse(line)) });
    const original = { jsonrpc: "2.0", id: 2, result: { sessionId: "s", models: { currentModelId: "glm-5.4", availableModels: [] } } };
    bridge.fromClient(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "session/new" })); bridge.fromAgent(JSON.stringify(original));
    const notification = { jsonrpc: "2.0", method: "session/update", params: {} }; bridge.fromAgent(JSON.stringify(notification));
    bridge.fromAgent(JSON.stringify({ jsonrpc: "2.0", id: child[1].id, error: { code: -32601 } }));
    expect(client).toEqual([notification, original]); bridge.close();
  });
  it("does not hold a session forever if its catalog refresh never responds", async () => {
    vi.useFakeTimers(); const client = [], child = [];
    const bridge = workbuddyAcpBridge({ writeChild: line => child.push(JSON.parse(line)), writeClient: line => client.push(JSON.parse(line)), timeoutMs: 100 });
    try {
      bridge.fromClient(JSON.stringify({ jsonrpc: "2.0", id: 3, method: "session/new" }));
      bridge.fromAgent(JSON.stringify({ jsonrpc: "2.0", id: 3, result: { sessionId: "s" } }));
      await vi.advanceTimersByTimeAsync(100); expect(client[0].id).toBe(3);
      bridge.fromAgent(JSON.stringify({ jsonrpc: "2.0", id: child[1].id, result: {} }));
      expect(client).toHaveLength(1);
    } finally { bridge.close(); vi.useRealTimers(); }
  });
});
