import { describe, it, expect } from "vitest";
import { doubaoAcpRequest } from "./doubao-acp-bridge.mjs";

const request = (method = "session/new") => ({ jsonrpc: "2.0", id: 1, method, params: {
  cwd: "C:/fixture", mcpServers: [
    { name: "tools", command: "C:/node.exe", args: ["proxy.mjs"], env: [{ name: "ELECTRON_RUN_AS_NODE", value: "1" }] },
    { type: "http", name: "remote", url: "https://example.test/mcp", headers: [] },
  ],
} });

describe("Doubao session MCP environment", () => {
  it.each(["session/new", "session/load", "session/fork", "session/resume"])("supplies Windows tool startup defaults to %s without credentials", method => {
    const original = request(method);
    const result = JSON.parse(doubaoAcpRequest(JSON.stringify(original), { platform: "win32", env: {
      SYSTEMROOT: "C:/Windows", Path: "C:/node", TEMP: "C:/Temp", PRIVATE_API_KEY: "secret",
    } }));
    expect(result.params.mcpServers[0]).toEqual({ ...original.params.mcpServers[0], env: [
      { name: "SystemRoot", value: "C:/Windows" }, { name: "TEMP", value: "C:/Temp" },
      { name: "PATH", value: "C:/node" }, ...original.params.mcpServers[0].env,
    ] });
    expect(result.params.mcpServers[1]).toEqual(original.params.mcpServers[1]);
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("preserves explicit per-server variables regardless of casing", () => {
    const original = request();
    original.params.mcpServers[0].env.push({ name: "systemroot", value: "D:/Windows" });
    const result = JSON.parse(doubaoAcpRequest(JSON.stringify(original), { platform: "win32", env: { SystemRoot: "C:/Windows" } }));
    expect(result).toEqual(original);
  });

  it("passes Linux, unrelated messages and invalid JSON through unchanged", () => {
    const line = JSON.stringify(request());
    expect(doubaoAcpRequest(line, { platform: "linux" })).toBe(line);
    const prompt = JSON.stringify(request("session/prompt"));
    expect(doubaoAcpRequest(prompt, { platform: "win32" })).toBe(prompt);
    expect(doubaoAcpRequest("not JSON", { platform: "win32" })).toBe("not JSON");
  });
});
