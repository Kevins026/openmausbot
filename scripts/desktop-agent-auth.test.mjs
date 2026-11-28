import { describe, expect, it } from "vitest";
import { doubaoAuthentication, doubaoAuth, workbuddyAuth } from "./desktop-agent-auth.mjs";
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

describe("Doubao account switching", () => {
  async function fixture(logoutFails, login) {
    const home = mkdtempSync(join(tmpdir(), "omb-doubao-switch-test-"));
    const entry = join(home, "fake-cli.cjs"), actions = join(home, "actions.jsonl"), results = [];
    const exitCode = process.exitCode;
    writeFileSync(entry, `const fs=require('fs');const args=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(actions)},JSON.stringify(args)+'\\n');
      if(args[0]==='logout'){console.log(${JSON.stringify(logoutFails ? "sign out failed" : "已退出登录")});process.exit(${logoutFails ? 1 : 0});}
      if(args[0]==='login'){console.log(${JSON.stringify(join(home, "qr.png"))});console.log('登录成功');}
      else console.log('已登录');`);
    try {
      await doubaoAuth(process.execPath, entry, login, value => results.push(value));
      return { results, commands: readFileSync(actions, "utf8").trim().split("\n").map(line => JSON.parse(line)), code: process.exitCode };
    } finally { process.exitCode = exitCode; rmSync(home, { recursive: true, force: true }); }
  }
  it("signs out before generating a fresh QR login, even when an account is already saved", async () => {
    const result = await fixture(false, true);
    expect(result.commands).toEqual([["logout"], ["login", "--qr=png"]]);
    expect(result.results.map(value => value.event)).toEqual(["qr", "status"]);
    expect(result.results.at(-1)).toEqual({ event: "status", authenticated: true });
  });
  it("does not start login if the current account could not be signed out", async () => {
    const result = await fixture(true, true);
    expect(result.commands).toEqual([["logout"]]);
    expect(result.results).toEqual([{ event: "error", code: "sign_out_failed" }]);
  });
  it("checks an account without changing its sign-in", async () => {
    const result = await fixture(false, false);
    expect(result.commands).toEqual([["auth", "status"]]);
    expect(result.results).toEqual([{ event: "status", authenticated: true }]);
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
