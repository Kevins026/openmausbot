import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { stripVTControlCharacters } from "node:util";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

export function runCaptured(command, args, env, onLine) {
  const child = spawn(command, args, { env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  child.stdin.on("error", () => {});
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on("line", line => onLine(stripVTControlCharacters(line)));
  }
  return child;
}

const emit = value => process.stdout.write(`${JSON.stringify(value)}\n`);

export function doubaoAuthentication(output, exitCode) {
  if (/login_required|当前未登录|未登录|not logged in|not authenticated|authenticated\s*[:=]\s*false/i.test(output)) return false;
  return exitCode === 0 && /已登录|登录成功|logged[_ ]in|login_success|authenticated\s*[:=]\s*true/i.test(output) ? true : null;
}

export async function workbuddyAuth(command, entry, env, login, emitResult = emit) {
  let web;
  let child;
  let exited = false;
  let announced = false;
  let loginStarted = false;
  let startingAuthorization = false;
  let redirect;
  const deadline = Date.now() + (login ? 10 * 60_000 : 35_000);
  const stop = () => { child?.stdin.end(); child?.kill(); };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  try {
    child = runCaptured(command, [entry, "--serve", "--host", "127.0.0.1", "--port", "0"], env, line => {
      const found = line.match(/http:\/\/127\.0\.0\.1:\d+[^\s]*/);
      if (found) {
        try { const url = new URL(found[0]); if (url.searchParams.has("password")) web = url; } catch {}
      }
    });
    child.on("error", () => { exited = true; });
    child.on("close", () => { exited = true; });
    while (Date.now() < deadline && !exited) {
      if (web) {
        try {
          const response = await fetch(new URL("/api/v1/auth/account/status", web), {
            headers: { Authorization: `Bearer ${web.searchParams.get("password")}`, "x-codebuddy-request": "1" },
            signal: AbortSignal.timeout(5000),
          });
          if (response.ok) {
            const body = await response.json();
            const status = body.data ?? body;
            if (typeof status.authenticated === "boolean") {
              if (loginStarted && status.loginError) { emitResult({ event: "error", code: "authorization_failed" }); process.exitCode = 1; return; }
              if (!login || (loginStarted && status.authenticated)) { emitResult({ event: "status", authenticated: status.authenticated }); return; }
              if (!loginStarted) {
                startingAuthorization = true;
                const headers = { Authorization: `Bearer ${web.searchParams.get("password")}`, "x-codebuddy-request": "1", "content-type": "application/json" };
                if (status.authenticated) {
                  const logout = await fetch(new URL("/api/v1/auth/account/logout", web), { method: "POST", headers, body: "{}", signal: AbortSignal.timeout(10000) });
                  if (!logout.ok) throw new Error("Could not restart account authorization.");
                }
                const authorization = await fetch(new URL("/api/v1/auth/account/login", web), { method: "POST", headers, body: JSON.stringify({ method: "internal" }), signal: AbortSignal.timeout(45000) });
                if (!authorization.ok) throw new Error("Could not start account authorization.");
                const payload = await authorization.json(), details = payload.data ?? payload;
                if (details.loginError) throw new Error("Account authorization failed.");
                if (details.authUrl && !announced) {
                  const target = new URL(details.authUrl);
                  if (target.protocol !== "https:" || !(target.hostname === "workbuddy.cn" || target.hostname.endsWith(".workbuddy.cn")) || target.username || target.password) throw new Error("Unexpected authorization address.");
                  const path = `/${randomUUID()}`;
                  redirect = createServer((request, response) => {
                    response.setHeader("Cache-Control", "no-store");
                    if (request.method !== "GET" || request.url !== path) { response.writeHead(404); response.end(); return; }
                    response.writeHead(302, { Location: target.href }); response.end();
                  });
                  await new Promise((resolveReady, reject) => { redirect.once("error", reject); redirect.listen(0, "127.0.0.1", resolveReady); });
                  emitResult({ event: "login", url: `http://127.0.0.1:${redirect.address().port}${path}` }); announced = true;
                }
                loginStarted = true;
                startingAuthorization = false;
              }
            }
          }
        } catch {
          if (startingAuthorization) { emitResult({ event: "error", code: "authorization_failed" }); process.exitCode = 1; return; }
        }
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    emitResult({ event: "error", code: "auth_check_failed" });
    process.exitCode = 1;
  } finally { redirect?.close(); stop(); }
}

export async function doubaoAuth(command, entry, login, emitResult = emit) {
  let announced = false;
  let child, cancelled = false;
  const stop = () => { child?.stdin.end(); child?.kill(); };
  const cancel = () => { cancelled = true; stop(); };
  process.on("SIGTERM", cancel);
  process.on("SIGINT", cancel);
  const run = async (args, qr = false) => {
    let output = "";
    child = runCaptured(command, [entry, ...args], process.env, line => {
      if (output.length < 32000) output += `${line}\n`;
      if (qr && !announced) {
        const found = line.match(/([A-Za-z]:[\\/][^\r\n]*?\.png|\/(?:tmp|var|Users|home)[^\r\n]*?\.png)/);
        if (found) { emitResult({ event: "qr", path: found[1].trim() }); announced = true; }
      }
    });
    const timer = setTimeout(cancel, qr ? 10 * 60_000 : 25_000);
    try {
      const code = await new Promise(resolve => { child.on("error", () => resolve(-1)); child.on("close", resolve); });
      return { code, output };
    } finally { clearTimeout(timer); }
  };
  try {
    if (login) {
      const previous = await run(["logout"]);
      if (cancelled) return;
      if (previous.code !== 0 && doubaoAuthentication(previous.output, previous.code) !== false) {
        emitResult({ event: "error", code: "sign_out_failed" }); process.exitCode = 1; return;
      }
    }
    if (cancelled) return;
    const { code, output } = await run(login ? ["login", "--qr=png"] : ["auth", "status"], login);
    if (cancelled) return;
    // Doubao CLI 2.38.4 reports login_required on stdout with a successful exit code.
    const authenticated = doubaoAuthentication(output, code);
    if (authenticated !== null) emitResult({ event: "status", authenticated });
    else { emitResult({ event: "error", code: "auth_check_failed" }); process.exitCode = 1; }
  } finally { stop(); process.off("SIGTERM", cancel); process.off("SIGINT", cancel); }
}
