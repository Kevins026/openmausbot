const WINDOWS_TOOL_ENV = ["SystemRoot", "WINDIR", "COMSPEC", "TEMP", "TMP", "PATH", "PATHEXT"];
const SESSION_METHODS = new Set(["session/new", "session/load", "session/fork", "session/resume"]);

export function doubaoAcpRequest(line, { platform = process.platform, env = process.env } = {}) {
  if (platform !== "win32") return line;
  let request;
  try { request = JSON.parse(line); } catch { return line; }
  if (!SESSION_METHODS.has(request?.method) || !Array.isArray(request.params?.mcpServers)) return line;
  // Doubao CLI 2.38.4 starts session MCP processes without Windows' inherited environment.
  // Node's CSPRNG initialization aborts without SystemRoot; do not forward unrelated app secrets.
  request.params.mcpServers = request.params.mcpServers.map(server => {
    if (typeof server?.command !== "string" || !Array.isArray(server.env)) return server;
    const present = new Set(server.env.map(pair => pair.name.toUpperCase()));
    const defaults = WINDOWS_TOOL_ENV.flatMap(name => {
      const key = Object.keys(env).find(key => key.toUpperCase() === name.toUpperCase());
      return !present.has(name.toUpperCase()) && key && env[key] !== undefined ? [{ name, value: env[key] }] : [];
    });
    return { ...server, env: [...defaults, ...server.env] };
  });
  return JSON.stringify(request);
}
