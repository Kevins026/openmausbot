import { randomUUID } from "node:crypto";

export function workbuddyAcpBridge({ writeChild, writeClient, timeoutMs = 8000 }) {
  const sessions = new Set(), refreshes = new Map(), internalIds = new Set();
  const sendClient = value => writeClient(`${JSON.stringify(value)}\n`);
  return {
    fromClient(line) {
      try { const value = JSON.parse(line); if (value.method === "session/new" && value.id !== undefined) sessions.add(value.id); } catch {}
      writeChild(`${line}\n`);
    },
    fromAgent(line) {
      let value; try { value = JSON.parse(line); } catch { return; }
      if (value?.jsonrpc !== "2.0") return;
      const held = refreshes.get(value.id);
      if (held) {
        clearTimeout(held.timer); refreshes.delete(value.id);
        const options = value.result?.configOptions;
        const model = options?.find(option => option.id === "model" && Array.isArray(option.options));
        if (model) {
          const previous = held.value.result.models?.availableModels ?? [];
          held.value.result.configOptions = options;
          held.value.result.models = {
            currentModelId: model.currentValue,
            availableModels: model.options.map(option => ({
              ...previous.find(previous => previous.modelId === option.value),
              modelId: option.value, name: option.name, description: option.description ?? null,
            })),
          };
        }
        sendClient(held.value); return;
      }
      if (internalIds.has(value.id)) return;
      if (sessions.delete(value.id) && value.result?.sessionId) {
        // WorkBuddy 5.11.3 can return its bundled catalog before the signed-in account's cloud catalog; reselecting the
        // same model returns the account's current config options without changing its model.
        const id = `omb-catalog-${randomUUID()}`;
        internalIds.add(id);
        const timer = setTimeout(() => { refreshes.delete(id); sendClient(value); }, timeoutMs);
        refreshes.set(id, { value, timer });
        writeChild(`${JSON.stringify({ jsonrpc: "2.0", id, method: "session/set_config_option", params: {
          sessionId: value.result.sessionId, configId: "model", value: value.result.models?.currentModelId ?? "auto",
        } })}\n`);
        return;
      }
      sendClient(value);
    },
    close() { for (const held of refreshes.values()) clearTimeout(held.timer); refreshes.clear(); sessions.clear(); internalIds.clear(); },
  };
}
