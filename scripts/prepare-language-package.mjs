import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(realpathSync(join(root, "node_modules", "electron-builder", "package.json")));
const asar = createRequire(require.resolve("app-builder-lib/package.json"))("@electron/asar");
const source = resolve(process.argv[2] ?? "");
const output = resolve(process.argv[3] ?? "");
if (!process.argv[2] || !process.argv[3] || !existsSync(source) || existsSync(output)) throw new Error("Pass the installed app.asar and a fresh output directory.");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const read = path => asar.extractFile(source, normalize(path));
const version = JSON.parse(read("package.json").toString()).version;
if (version !== JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version || !["0.1.186", "0.1.187"].includes(version)) throw new Error("The installed package must match the reviewed source version.");
const files = asar.listPackage(source).map(path => path.replaceAll("\\", "/").replace(/^\/+/, ""));
for (const file of files) {
  const info = asar.statFile(source, normalize(file));
  if (info.unpacked || info.link) throw new Error("This updater requires an archive without unpacked files or links.");
}
mkdirSync(output, { recursive: true });
const extracted = join(output, "extracted");
asar.extractAll(source, extracted);
const english = JSON.parse(read("src/locales/en.json").toString());
const chinese = JSON.parse(read("src/locales/zh.json").toString());
const sourceEnglish = JSON.parse(readFileSync(join(root, "src/locales/en.json"), "utf8"));
const sourceChinese = JSON.parse(readFileSync(join(root, "src/locales/zh.json"), "utf8"));
const shared = new Set(["place.local", "rail.thisComputer", "rail.thisMac", "rail.thisPc", "rail.remove", "cloudHome.tryAgain", "computer.windows.start", "mcp.turnOn", "cloudSetup.myCloud", "computer.badge.local", "room.aBot"]);
const native = key => key.startsWith("native.") || key.startsWith("teamMove.") || shared.has(key);
let translated = 0;
for (const key of Object.keys(sourceChinese).filter(native)) {
  if (english[key] !== undefined && english[key] !== sourceEnglish[key]) throw new Error(`Installed native text differs: ${key}`);
  english[key] ??= sourceEnglish[key];
  if (chinese[key] !== sourceChinese[key]) translated += 1;
  chinese[key] = sourceChinese[key];
}
const missing = Object.keys(english).filter(key => native(key) && !chinese[key]);
if (missing.length) throw new Error(`Missing installed native translations: ${missing.join(", ")}`);
writeFileSync(join(extracted, "src/locales/en.json"), JSON.stringify(english, null, 2) + "\n");
writeFileSync(join(extracted, "src/locales/zh.json"), JSON.stringify(chinese, null, 2) + "\n");
const preloadFile = join(extracted, "electron/preload.cjs");
const before = readFileSync(preloadFile, "utf8");
const after = before.replace(/(const FIXED_SETTINGS_ACTIONS = new Set\(\[)([\s\S]*?)(\]\);)/, (_all, start, inner, end) => {
  const actions = JSON.parse(`[${inner}]`);
  for (const action of ["language", "projects"]) if (!actions.includes(action)) actions.push(action);
  return start + actions.map(action => JSON.stringify(action)).join(", ") + end;
});
if (after === before && !before.includes('"language"')) throw new Error("Installed settings allowlist was not found.");
writeFileSync(preloadFile, after);
const mainFile = join(extracted, "electron/main.mjs");
const mainBefore = readFileSync(mainFile, "utf8");
const automaticDownload = 'item.setSavePath(collisionFreeDownloadPath(app.getPath("downloads"), item.getFilename()));';
const chosenDownload = 'item.setSaveDialogOptions({ defaultPath: collisionFreeDownloadPath(app.getPath("downloads"), item.getFilename()) });';
if (mainBefore.split(automaticDownload).length !== 2 && !mainBefore.includes(chosenDownload) && !mainBefore.includes('item.setSaveDialogOptions({ defaultPath: collisionFreeDownloadPath(downloadLocation.directory(), item.getFilename()) });')) throw new Error("Installed download handler differs from the reviewed source.");
let mainAfter = mainBefore.replace(automaticDownload, chosenDownload).replaceAll("\r\n", "\n");
const replaceReviewed = (text, from, to) => {
  if (text.includes(to)) return text;
  if (text.split(from).length !== 2) throw new Error("Installed download code differs from the reviewed source.");
  return text.replace(from, to);
};
for (const [from, to] of [
  ['import { collisionFreeDownloadPath, defaultSaveName,', 'import { collisionFreeDownloadPath, createDownloadLocation, defaultSaveName,'],
  ['const mediaDownloads = createMediaDownloads({', 'const downloadLocation = createDownloadLocation({ store: jsonFile(path.join(app.getPath("userData"), "download-location.json")), fallback: () => app.getPath("downloads"), log: slog });\nconst mediaDownloads = createMediaDownloads({'],
  ['downloadsDir: () => app.getPath("downloads") });', 'downloadsDir: () => downloadLocation.directory(), saved: file => downloadLocation.remember(file) });'],
  ['defaultSaveName(app.getPath("downloads"), defaultName)', 'defaultSaveName(downloadLocation.directory(), defaultName)'],
  ['await copyTo(choice.filePath);\n    shell.showItemInFolder(choice.filePath);', 'await copyTo(choice.filePath);\n    downloadLocation.remember(choice.filePath);\n    shell.showItemInFolder(choice.filePath);'],
  [chosenDownload, 'item.setSaveDialogOptions({ defaultPath: collisionFreeDownloadPath(downloadLocation.directory(), item.getFilename()) });'],
  ['revealDownloadWhenDone(item, (filePath) => shell.showItemInFolder(filePath));', 'revealDownloadWhenDone(item, (filePath) => { downloadLocation.remember(filePath); shell.showItemInFolder(filePath); });'],
]) mainAfter = replaceReviewed(mainAfter, from, to);
writeFileSync(mainFile, mainAfter);
const saveFile = join(extracted, "electron/save-file.mjs");
const saveSource = readFileSync(join(root, "electron/save-file.mjs"), "utf8").replaceAll("\r\n", "\n");
const helper = saveSource.slice(saveSource.indexOf("export function createDownloadLocation("), saveSource.indexOf("\nfunction normalizeSourcePath"));
if (!helper.startsWith("export function createDownloadLocation(")) throw new Error("Missing reviewed download location helper.");
const saveBefore = readFileSync(saveFile, "utf8").replaceAll("\r\n", "\n");
if (saveBefore.includes("export function createDownloadLocation(") && !saveBefore.includes(helper)) throw new Error("Installed download helper differs from the reviewed source.");
writeFileSync(saveFile, saveBefore.includes(helper) ? saveBefore : saveBefore + "\n" + helper + "\n");
const contextFile = join(extracted, "electron/context-menu.mjs");
let contextAfter = readFileSync(contextFile, "utf8").replaceAll("\r\n", "\n");
contextAfter = replaceReviewed(contextAfter, 'openDir, downloadsDir, t =', 'openDir, downloadsDir, saved = () => {}, t =');
contextAfter = replaceReviewed(contextAfter, 'else item.setSaveDialogOptions({ defaultPath: path.join(downloadsDir(), savedName(item)) });', 'else {\n          item.setSaveDialogOptions({ defaultPath: path.join(downloadsDir(), savedName(item)) });\n          item.once("done", (_event, state) => { if (state === "completed") saved(item.getSavePath()); });\n        }');
writeFileSync(contextFile, contextAfter);
const updaterFile = join(extracted, "electron/updater.mjs");
const updaterBefore = readFileSync(updaterFile, "utf8").replaceAll("\r\n", "\n");
const updaterAfter = updaterBefore.replace('export function startUpdater(signals = null) {\n  if (!app.isPackaged) {', 'export function startUpdater(signals = null) {\n  if (!app.isPackaged || existsSync(new URL("./custom-build.json", import.meta.url))) {');
if (updaterAfter !== readFileSync(join(root, "electron/updater.mjs"), "utf8").replaceAll("\r\n", "\n")) throw new Error("Installed updater differs from the reviewed source.");
writeFileSync(updaterFile, updaterAfter);
const marker = readFileSync(join(root, "electron/custom-build.json"));
writeFileSync(join(extracted, "electron/custom-build.json"), marker);
const destination = join(output, "app.asar");
await asar.createPackage(extracted, destination);
asar.uncache(destination);
const allowed = new Set(["src/locales/en.json", "src/locales/zh.json", "electron/main.mjs", "electron/save-file.mjs", "electron/context-menu.mjs", "electron/preload.cjs", "electron/updater.mjs", "electron/custom-build.json"]);
const changed = [];
for (const file of files) {
  if (asar.statFile(source, normalize(file)).files) continue;
  if (sha(read(file)) !== sha(asar.extractFile(destination, normalize(file)))) {
    if (!allowed.has(file)) throw new Error(`Unexpected package change: ${file}`);
    changed.push(file);
  }
}
if (sha(asar.extractFile(destination, normalize("electron/custom-build.json"))) !== sha(marker)) throw new Error("Custom update protection marker missing.");
if (!changed.includes("electron/custom-build.json")) changed.push("electron/custom-build.json");
const report = { version, sourceSha256: sha(readFileSync(source)), resultSha256: sha(readFileSync(destination)), changed, translated, nativeChineseComplete: true, customUpdatesProtected: true };
writeFileSync(`${destination}.manifest.json`, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ ...report, destination }));
