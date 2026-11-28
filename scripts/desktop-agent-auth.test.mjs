import { describe, expect, it } from "vitest";
import { doubaoAuthentication } from "./desktop-agent-auth.mjs";

describe("Doubao account status", () => {
  it("recognizes a signed-out response even when the CLI exits unsuccessfully", () => {
    expect(doubaoAuthentication("login_required: 当前未登录，请运行 doubao login 登录", 1)).toBe(false);
    expect(doubaoAuthentication("login_required", 0)).toBe(false);
  });
  it("requires a successful response with an explicit signed-in state", () => {
    expect(doubaoAuthentication("已登录", 0)).toBe(true);
    expect(doubaoAuthentication("登录成功", 0)).toBe(true);
    expect(doubaoAuthentication("authenticated", 1)).toBeNull();
    expect(doubaoAuthentication("network error", 0)).toBeNull();
    expect(doubaoAuthentication("", 0)).toBeNull();
    expect(doubaoAuthentication("not authenticated", 0)).toBe(false);
    expect(doubaoAuthentication("authenticated=false", 0)).toBe(false);
    expect(doubaoAuthentication("authenticated=true", 0)).toBe(true);
  });
});
