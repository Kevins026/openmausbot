import { describe, expect, it } from "vitest";
import { doubaoAuthentication, workbuddyAuth } from "./desktop-agent-auth.mjs";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

describe("WorkBuddy authorization", () => {
  it("starts a fresh authorization instead of treating an old profile as a completed login", async () => {
    const home = mkdtempSync(join(tmpdir(), "omb-workbuddy-auth-test-"));
    const entry = join(home, "fake-cli.cjs"), actions = join(home, "actions.json");
    writeFileSync(entry, `const http=require('http'),fs=require('fs');let authenticated=true,actions=[];
      const server=http.createServer((req,res)=>{res.setHeader('content-type','application/json');
        if(req.url.endsWith('/logout')){authenticated=false;actions.push('logout');}
        if(req.url.endsWith('/login')){actions.push('login');setTimeout(()=>{authenticated=true},20);}
        fs.writeFileSync(${JSON.stringify(actions)},JSON.stringify(actions));res.end(JSON.stringify({data:{authenticated,...(req.url.endsWith('/login')?{authUrl:'https://www.workbuddy.cn/auth/fixture'}:{})}}));
      });server.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port+'/?password=fixture-password'));`);
    const results = [], redirects = [];
    try {
      await workbuddyAuth(process.execPath, entry, process.env, true, result => {
        results.push(result);
        if (result.event === "login") redirects.push(fetch(result.url, { redirect: "manual" }).then(response => ({ status: response.status, location: response.headers.get("location") })));
      });
      expect(JSON.parse(readFileSync(actions, "utf8"))).toEqual(["logout", "login"]);
      expect(results.map(result => result.event)).toEqual(["login", "status"]);
      expect(results.at(-1)).toEqual({ event: "status", authenticated: true });
      expect(await Promise.all(redirects)).toEqual([{ status: 302, location: "https://www.workbuddy.cn/auth/fixture" }]);
    } finally { rmSync(home, { recursive: true, force: true }); }
  });
});
