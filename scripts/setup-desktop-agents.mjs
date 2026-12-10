import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { DEFAULT_FLEET } from "../server/instance-fleets.ts";
import { workbuddyCli } from "./workbuddy-install.mjs";

export function agentInstances({ workbuddyDir, doubaoCli, node = process.execPath }) {
  const quote = (value) => `"${value.replaceAll("\\", "/")}"`;
  const wrapper = fileURLToPath(new URL("./workbuddy-acp.mjs", import.meta.url));
  const doubaoWrapper = fileURLToPath(new URL("./doubao-acp.mjs", import.meta.url));
  return {
    workbuddy: {
      driver: "customAcp", displayName: "WorkBuddy", enabled: true,
      config: { cli: `${quote(node)} ${quote(wrapper)} ${quote(resolve(workbuddyDir))}` },
    },
    doubao: {
      driver: "customAcp", displayName: "豆包 (Doubao CLI)", enabled: true,
      config: { cli: `${quote(node)} ${quote(doubaoWrapper)} ${quote(resolve(doubaoCli))}` },
    },
  };
}

export function mergeAgents(config, instances) {
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Expected a settings object.");
  if (config.instances !== undefined && (!config.instances || typeof config.instances !== "object" || Array.isArray(config.instances))) {
    throw new Error("Expected instances to be an object.");
  }
  const configured = config.instances && Object.keys(config.instances).length ? config.instances : DEFAULT_FLEET;
  const merged = structuredClone(configured);
  for (const [id, entry] of Object.entries(instances)) {
    if (merged[id] && merged[id].driver !== entry.driver) throw new Error(`Existing ${id} uses a different driver; no changes written.`);
    merged[id] = { ...merged[id], ...entry, config: { ...merged[id]?.config, ...entry.config } };
  }
  return { ...config, instances: merged };
}

function main() {
  const argv = process.argv.slice(2);
  const option = (name) => {
    const index = argv.indexOf(name);
    if (index < 0 || !argv[index + 1] || argv[index + 1].startsWith("--")) throw new Error(`${name} requires a value.`);
    return argv[index + 1];
  };
  if (argv.includes("--help")) {
    console.log("node scripts/setup-desktop-agents.mjs --workbuddy-dir DIR --doubao-cli FILE [--data-dir DIR] [--apply]\nClose OpenMausBot before --apply. Without --apply, only reports the planned configuration.");
    return;
  }
  const workbuddyDir = resolve(option("--workbuddy-dir"));
  const doubaoCli = resolve(option("--doubao-cli"));
  if (!workbuddyCli(workbuddyDir)) throw new Error("WorkBuddy CLI entry is missing.");
  if (!existsSync(doubaoCli)) throw new Error("Doubao CLI entry is missing.");
  const dataDir = resolve(argv.includes("--data-dir") ? option("--data-dir") : process.env.OMB_DATA_DIR || join(homedir(), ".openmausbot"));
  const file = join(dataDir, "config.json");
  const original = existsSync(file) ? readFileSync(file, "utf8") : null;
  if (original === null) throw new Error("Initialize OpenMausBot first so its existing provider list can be preserved.");
  const next = mergeAgents(JSON.parse(original), agentInstances({ workbuddyDir, doubaoCli }));
  if (!argv.includes("--apply")) {
    console.log(JSON.stringify({ file, instances: agentInstances({ workbuddyDir, doubaoCli }), apply: false }, null, 2));
    return;
  }
  if (readFileSync(file, "utf8") !== original) throw new Error("Settings changed during setup; close OpenMausBot and retry.");
  const backup = `${file}.bak.desktop-agents.${Date.now()}`;
  copyFileSync(file, backup);
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  renameSync(temporary, file);
  console.log(JSON.stringify({ ok: true, file, backup, added: Object.keys(agentInstances({ workbuddyDir, doubaoCli })) }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
