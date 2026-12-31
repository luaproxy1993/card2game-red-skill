#!/usr/bin/env node
// Rebuild vendor/card2game-engine.mjs from a local card2game checkout.
// Usage: CARD2GAME_SRC=/path/to/card2game node scripts/sync-engine.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.resolve(process.env.CARD2GAME_SRC || path.join(ROOT, "..", "card2game"));
const lib = path.join(SRC, "src", "lib");
if (!fs.existsSync(lib)) { console.error(`找不到 card2game 源码：${SRC}（设置 CARD2GAME_SRC）`); process.exit(1); }
const entry = path.join(ROOT, "vendor", ".entry.ts");
fs.writeFileSync(entry, [
  `export { compileCardToGame, extractRawFromPromptText, validatePromptTextSize, compileCardLocally, MAX_PROMPT_CHARS, MIN_PROMPT_CHARS } from ${JSON.stringify(path.join(lib, "compiler"))};`,
  `export { extractCharaJsonFromPngBuffer, normalizeCardObject } from ${JSON.stringify(path.join(lib, "pngCardParser"))};`,
  `export { generateAllLocationBackdrops, generateAllLocationLoops, generateComicPanelImage, applyComicPanelImageToGame, findIncompleteLocations, fuseCharacterIntoAllLocations } from ${JSON.stringify(path.join(lib, "pixverseIdle"))};`,
  `export { publishGameToCloud, ensurePortraitHostedOnR2 } from ${JSON.stringify(path.join(lib, "cloudSync"))};`,
  `export { buildStandaloneHtml } from ${JSON.stringify(path.join(lib, "htmlExporter"))};`,
  "",
].join("\n"));
const esbuild = [path.join(SRC, "node_modules", ".bin", "esbuild"), "esbuild"].find((p) => { try { execFileSync(p, ["--version"], { stdio: "ignore" }); return true; } catch { return false; } });
if (!esbuild) { console.error("需要 esbuild（在 card2game 目录 npm install）"); process.exit(1); }
execFileSync(esbuild, [entry, "--bundle", "--platform=node", "--format=esm", "--target=node18", `--outfile=${path.join(ROOT, "vendor", "card2game-engine.mjs")}`, "--log-level=warning"], { stdio: "inherit" });
fs.unlinkSync(entry);
let commit = "unknown";
try { commit = execFileSync("git", ["-C", SRC, "rev-parse", "--short", "HEAD"]).toString().trim(); } catch {}
fs.writeFileSync(path.join(ROOT, "vendor", "ENGINE_SOURCE.json"), JSON.stringify({ repo: "https://github.com/luaproxy1993/card2game", commit, syncedAt: new Date().toISOString() }, null, 2) + "\n");
execFileSync(process.execPath, [path.join(ROOT, "scripts", "patch-engine-node.mjs")], { stdio: "inherit" });
for (const f of ["gen-pixverse.mjs", "push-game.mjs"]) fs.copyFileSync(path.join(SRC, "scripts", f), path.join(ROOT, "scripts", f));
console.log(`✓ 引擎已同步自 card2game ${commit}`);
