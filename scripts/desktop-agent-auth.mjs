import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { stripVTControlCharacters } from "node:util";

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

export async function workbuddyAuth(command, entry, env, login) {
  let web;
  let child;
  let exited = false;
  let announced = false;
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
              if (!login || status.authenticated) { emit({ event: "status", authenticated: status.authenticated }); return; }
              if (!announced) { emit({ event: "login", url: web.href }); announced = true; }
            }
          }
        } catch {}
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    emit({ event: "error", code: "auth_check_failed" });
    process.exitCode = 1;
  } finally { stop(); }
}

export async function doubaoAuth(command, entry, login) {
  let output = "";
  let announced = false;
  const child = runCaptured(command, [entry, ...(login ? ["login", "--qr=png"] : ["auth", "status"])], process.env, line => {
    if (output.length < 32000) output += `${line}\n`;
    if (login && !announced) {
      const found = line.match(/([A-Za-z]:[\\/][^\r\n]*?\.png|\/(?:tmp|var|Users|home)[^\r\n]*?\.png)/);
      if (found) { emit({ event: "qr", path: found[1].trim() }); announced = true; }
    }
  });
  const stop = () => { child.stdin.end(); child.kill(); };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  const timer = setTimeout(stop, login ? 10 * 60_000 : 25_000);
  try {
    const code = await new Promise(resolve => { child.on("error", () => resolve(-1)); child.on("close", resolve); });
    // Doubao CLI 2.38.4 reports login_required on stdout with a successful exit code.
    const authenticated = doubaoAuthentication(output, code);
    if (authenticated !== null) emit({ event: "status", authenticated });
    else { emit({ event: "error", code: "auth_check_failed" }); process.exitCode = 1; }
  } finally { clearTimeout(timer); stop(); }
}
