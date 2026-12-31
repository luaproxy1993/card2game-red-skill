#!/usr/bin/env node
// Card2Game CLI · DokiDeck 心动卡组 — zero native dependencies, Node 18+.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { loadInput } from "../src/inputs.mjs";
import { validateGame, loadGameFile } from "../src/validate.mjs";
import { validateDeck, scaffoldDeck, loadDeckFile } from "../src/deck.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const VERSION = PKG.version;
const DEFAULT_BASE = (process.env.C2G_BASE_URL || "https://card2game.pages.dev").replace(/\/+$/, "");

// ---- browser shims for the bundled web engine ----
if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  const idFile = path.join(os.homedir(), ".card2game", "client-id");
  globalThis.localStorage = {
    getItem: (k) => {
      if (store.has(k)) return store.get(k);
      if (k === "card2game_client_id_v1") { try { return fs.readFileSync(idFile, "utf8").trim() || null; } catch { return null; } }
      return null;
    },
    setItem: (k, v) => {
      store.set(k, String(v));
      if (k === "card2game_client_id_v1") { try { fs.mkdirSync(path.dirname(idFile), { recursive: true }); fs.writeFileSync(idFile, String(v)); } catch {} }
    },
    removeItem: (k) => store.delete(k),
  };
}
if (typeof globalThis.window === "undefined") {
  globalThis.window = { location: { origin: DEFAULT_BASE, hostname: new URL(DEFAULT_BASE).hostname, href: DEFAULT_BASE + "/" }, dispatchEvent: () => true };
}

let enginePromise;
const engine = () => (enginePromise ||= import("../vendor/card2game-engine.mjs"));

// ---------------- args ----------------
function parseArgs(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      let key = eq > 0 ? a.slice(2, eq) : a.slice(2);
      let val = eq > 0 ? a.slice(eq + 1) : undefined;
      if (val === undefined) {
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) { val = next; i++; } else val = true;
      }
      opts[key] = val;
    } else opts._.push(a);
  }
  return opts;
}

const HELP = `Card2Game CLI · DokiDeck 心动卡组  v${VERSION}
把文游指令 / .docx / SillyTavern 角色卡 / 设定集变成可玩的游戏卡牌，再把卡牌串联成卡组。

用法 Usage:
  card2game help | version
  card2game online                                   线上版入口、试用额度与自带 Key 说明
  card2game build <input.docx|.txt|.md|.json|.png> [options]
  card2game validate <game.json|dir> [options]
  card2game export <game.json|dir> [--format html|xhs|c2g] [--out path]
  card2game publish <game.json|dir> [--base URL]
  card2game templates [list] | templates show <id> | templates scaffold <id> [dir] [--out dir] [--force]
  card2game deck init [dir] [--example nomad-rainy-camp] [--cards a,b] [--title 名称] [--force]
  card2game deck validate <deck.json|dir> [--strict]
  card2game pixverse [...gen-pixverse 参数]           单独生成动态素材（见 scripts/gen-pixverse.mjs --help）
  card2game update                                   查看当前版本与更新方法

build 选项:
  --out <dir>            输出目录（默认 ./card2game-out/<名字>）
  --byok                 用自己的 DEEPSEEK_API_KEY 编译（默认走 card2game.pages.dev 赞助额度）
  --shell <mode>         theater | adventure | raising（默认 theater）
  --theme <id>           HUD 主题，如 obsidian_gold / parchment_ink / crimson_court
  --no-visuals           只编译结构，不生成画面（产物会被标记为未完成，validate 不通过）
  --no-comic             不生成三幕开场漫画
  --no-publish           不发布短链，只输出本地文件
  --export xhs           构建完成后顺便打小红书小工具 zip
  --base <url>           覆盖服务地址（默认 https://card2game.pages.dev）
  --resume [dir]         接着上次未完成的输出目录继续，只补缺失的画面（默认 --out 目录）
  --json                 以 JSON 输出结果

validate 选项:
  --source <file>        原文（.docx/.txt/.md），用于提示原文地点是否被漏掉
  --allow-incomplete     把缺失画面降为警告（仅用于草稿检查）
  --json                 以 JSON 输出结果
`;

function fail(msg, code = 1) {
  console.error(`✗ ${msg}`);
  process.exit(code);
}

function printReport(title, r, json) {
  if (json) { console.log(JSON.stringify({ title, ...r }, null, 2)); return; }
  console.log(`${r.ok ? "✓ 通过" : "✗ 未通过"} · ${title}`);
  if (r.info && Object.keys(r.info).length) {
    const bits = Object.entries(r.info).filter(([, v]) => !Array.isArray(v) || v.length).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join("/") : v}`);
    if (bits.length) console.log("  " + bits.join("  "));
  }
  for (const e of r.errors) console.log(`  ✗ ${e}`);
  for (const w of r.warnings) console.log(`  ! ${w}`);
}

function slugify(s) {
  return String(s || "game").replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "game";
}

// ---------------- commands ----------------
async function cmdOnline() {
  let health = "";
  try {
    const r = await fetch(DEFAULT_BASE + "/api/health", { signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    health = j.ok ? "在线" : "异常";
  } catch { health = "暂时连不上"; }
  console.log(`Card2Game 线上版：${DEFAULT_BASE}  （服务状态：${health}）

怎么用：
  1. 打开 ${DEFAULT_BASE} ，把文游指令、.docx、SillyTavern 角色卡 PNG/JSON 或设定集拖进去。
  2. 等待编译和全部画面（三幕开场漫画、每个地点的场景图与动态循环）生成完毕，到 100% 后点「立即游玩」。
  3. 生成的游戏有短链 ${DEFAULT_BASE}/?g=<id>，可以分享，也可以导出存档。

额度：
  · 线上版和 CLI 默认使用平台赞助额度：每位创作者约 5 美元 PixVerse 画面/动态额度 + 5 元人民币 DeepSeek 文本额度。
  · 额度用完后，可以在网页「API 设置」里填自己的 DeepSeek Key 继续；CLI 里设置环境变量 DEEPSEEK_API_KEY 即切换为自带 Key（card2game build --byok）。
  · 自带 PixVerse Key：设置 PIXVERSE_API_KEY 后用 card2game pixverse --byok ... 单独生成素材。
  · Key 只放在你自己的环境变量或浏览器本地，不要写进文件、仓库或截图。

示范：
  · 卡牌创建机 ${DEFAULT_BASE}
  · 露营模拟器卡牌 https://doki-rainy-camp.pages.dev
  · 房车模拟器卡牌 https://nomad-warm-rv.pages.dev/
  · 双卡串联卡组（房车露营模拟器） https://doki-deck-nomad-camp.pages.dev

在自己的 Code Agent 里用：把本 Red Skill 目录交给 Cursor / Claude Code / Codex，或
  npx github:luaproxy1993/card2game-red-skill help
  git clone https://github.com/luaproxy1993/card2game-red-skill && node card2game-red-skill/bin/card2game.mjs help`);
}

function apiConfigFor(opts) {
  const base = String(opts.base || DEFAULT_BASE).replace(/\/+$/, "");
  const key = (process.env.DEEPSEEK_API_KEY || "").trim();
  // Sponsored quota is the default; a local DEEPSEEK_API_KEY is only used when --byok is passed.
  const byok = opts.byok === true || opts.byok === "true";
  if (opts.byok && !key) fail("--byok 需要环境变量 DEEPSEEK_API_KEY");
  return {
    mode: byok && key ? "byok" : "sponsor",
    sponsorProxyUrl: base,
    baseUrl: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1",
    apiKey: byok ? key : "",
    model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
  };
}

async function cmdBuild(opts) {
  const input = opts._[1];
  if (!input) fail("用法：card2game build <input.docx|.txt|.md|.json|.png>");
  const E = await engine();
  const log = (...a) => { if (!opts.json) console.log(...a); };
  const t0 = Date.now();

  let loaded;
  try { loaded = await loadInput(input, E); } catch (e) { fail(e.message, 2); }
  log(`▸ 读取 ${loaded.kind}：${loaded.title}（${loaded.sourceChars} 字）`);

  const apiConfig = apiConfigFor(opts);
  log(`▸ 文本引擎：${apiConfig.mode === "byok" ? "自带 DEEPSEEK_API_KEY" : apiConfig.sponsorProxyUrl + " 赞助额度"}`);
  const shellMode = ["theater", "adventure", "raising"].includes(opts.shell) ? opts.shell : "theater";
  const theme = typeof opts.theme === "string" ? opts.theme : "obsidian_gold";

  let game;
  const resumeFile = typeof opts.resume === "string" ? path.resolve(opts.resume, "game.json") : (opts.resume ? path.resolve(typeof opts.out === "string" ? opts.out : ".", "game.json") : null);
  if (resumeFile) {
    if (!fs.existsSync(resumeFile)) fail("--resume 找不到上次的进度：" + resumeFile);
    game = JSON.parse(fs.readFileSync(resumeFile, "utf8"));
    log("▸ 继续上次进度：" + resumeFile);
  } else if (loaded.kind === "game") {
    game = loaded.game;
    log("▸ 输入已经是 GamePackage，跳过编译");
  } else {
    let compiled = null;
    for (let a = 0; a < 3; a++) {
      try { compiled = await E.compileCardToGame(loaded.raw, shellMode, theme, apiConfig); break; }
      catch (e) {
        log(`  编译第 ${a + 1} 次失败：${String(e?.message || e).slice(0, 160)}`);
        if (a === 2) fail(`编译失败：${e?.message || e}`, 3);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
    if (!compiled.usedAi && !loaded.raw?.rawGamePackage) {
      fail(`编译没有经过 AI 完整解析（${compiled.notice || "本地模板"}）。为避免降级成简陋模板已中止，请稍后重试。`, 3);
    }
    game = compiled.game;
  }
  log(`${resumeFile ? "▸ 已载入" : "▸ 编译完成"}：「${game.title}」 地点 ${game.locations?.length} · 数值 ${game.stats?.length} · 选项 ${game.choices?.length} · 结局 ${game.endings?.length || 0} · 时间「${game.timeLabel}」`);

  const outDir = typeof opts.resume === "string" ? path.resolve(opts.resume) : path.resolve(typeof opts.out === "string" ? opts.out : path.join("card2game-out", slugify(game.title || loaded.title)));
  fs.mkdirSync(outDir, { recursive: true });

  if (!opts["no-visuals"]) {
    if (!opts["no-comic"] && Array.isArray(game.comicIntro) && game.comicIntro.length) {
      log(`▸ 生成三幕开场漫画（${game.comicIntro.length} 幕）…`);
      const results = [];
      await Promise.allSettled(game.comicIntro.map((_, idx) =>
        E.generateComicPanelImage(game, idx, apiConfig).then(({ imageUrl, visualPrompt }) => results.push({ idx, imageUrl, visualPrompt }))
          .catch((e) => log(`  第 ${idx + 1} 幕失败：${String(e?.message || e).slice(0, 120)}`))));
      for (const c of results) game = E.applyComicPanelImageToGame(game, c.idx, c.imageUrl, c.visualPrompt);
    }
    log(`▸ 生成 ${game.locations.length} 个地点的场景图…`);
    for (let a = 0; a < 2; a++) {
      try { game = await E.generateAllLocationBackdrops(game, apiConfig); break; }
      catch (e) { if (e?.partialGame) game = e.partialGame; if (a === 1) log(`  场景图仍有缺失：${String(e?.message || e).slice(0, 160)}`); else log("  重试缺失的场景图…"); }
    }
    log(`▸ 生成 ${game.locations.length} 个地点的动态循环（固定机位无缝循环，较慢属正常）…`);
    let loopErr = null;
    for (let a = 0; a < 2; a++) {
      try { game = await E.generateAllLocationLoops(game, apiConfig); loopErr = null; break; }
      catch (e) { loopErr = e; if (e?.partialGame) game = e.partialGame; if (a === 0) log("  重试缺失的动态循环…"); }
    }
    if (loopErr && /moderation/i.test(String(loopErr?.message || loopErr))) {
      const missing = game.locations.map((l, i) => (!l.idleLoopUrl ? i : -1)).filter((i) => i >= 0);
      log("  " + missing.map((i) => "「" + game.locations[i].name + "」").join("") + "的动态循环被内容审核拒绝，重新生成该地点的场景图后再试…");
      game = { ...game, locations: game.locations.map((l, i) => (missing.includes(i) ? { ...l, backdropUrl: "", backdropGenerated: false, idleLoopUrl: undefined, idleLoopGenerated: false } : l)) };
      try { game = await E.generateAllLocationBackdrops(game, apiConfig); } catch (e) { if (e?.partialGame) game = e.partialGame; }
      try { game = await E.generateAllLocationLoops(game, apiConfig); loopErr = null; }
      catch (e) { loopErr = e; if (e?.partialGame) game = e.partialGame; }
    }
    if (loopErr) log("  动态循环仍有缺失：" + String(loopErr?.message || loopErr).slice(0, 200));
  }

  const gameFile = path.join(outDir, "game.json");
  fs.writeFileSync(gameFile, JSON.stringify(game, null, 2));
  const report = validateGame(game, { baseDir: outDir, sourceText: loaded.text });
  fs.writeFileSync(path.join(outDir, "validation.json"), JSON.stringify(report, null, 2));
  if (!report.ok) {
    printReport(`质量门禁 · ${gameFile}`, report, false);
    fail(`质量门禁未通过，已保存当前进度到 ${gameFile}，没有发布。修复后可重新运行，或用 card2game validate 复查。`, 4);
  }
  log(`✓ 质量门禁通过（地点 ${report.info.locations}，专属场景图 ${report.info.uniqueBackdrops}，专属循环 ${report.info.uniqueLoops}）`);

  // local exports
  fs.writeFileSync(path.join(outDir, "index.html"), E.buildStandaloneHtml(game));
  fs.writeFileSync(path.join(outDir, "game.c2g.json"), JSON.stringify({ format: "card2game-save-v1", version: 1, exportedAt: new Date().toISOString(), game }, null, 2));

  let pub = null;
  if (!opts["no-publish"]) {
    pub = await E.publishGameToCloud(game, { ...apiConfig, sponsorProxyUrl: String(opts.base || DEFAULT_BASE) });
    if (!pub?.id) fail(`发布失败：服务没有返回短链。本地产物已保存在 ${outDir}`, 5);
    const base = String(opts.base || DEFAULT_BASE).replace(/\/+$/, "");
    pub.playUrl = `${base}/?g=${encodeURIComponent(pub.id)}`;
    fs.writeFileSync(path.join(outDir, "publish.json"), JSON.stringify({ id: pub.id, editToken: pub.editToken, playUrl: pub.playUrl }, null, 2));
  }

  let xhs = null;
  if (opts.export === "xhs") xhs = await exportXhs(game, path.join(outDir, "xhs-minitool.zip"), log);

  const result = {
    title: game.title, outDir, gameFile, html: path.join(outDir, "index.html"),
    playUrl: pub?.playUrl || null, id: pub?.id || null,
    locations: game.locations.map((l) => l.name), validation: report, xhs,
    elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(1)),
  };
  if (opts.json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`\n完成：${game.title}（${result.elapsedSec}s）`);
    if (pub) console.log(`  游玩链接：${pub.playUrl}\n  编辑凭证 editToken 已存到 ${path.join(outDir, "publish.json")}（请勿公开）`);
    console.log(`  本地文件：${gameFile}\n  单文件网页：${result.html}`);
    if (xhs) console.log(`  小红书小工具：${xhs.zip}（${(xhs.bytes / 1048576).toFixed(2)} MiB）`);
    for (const w of report.warnings) console.log(`  ! ${w}`);
  }
}

async function cmdValidate(opts) {
  const target = opts._[1];
  if (!target) fail("用法：card2game validate <game.json|dir>");
  let loaded;
  try { loaded = loadGameFile(target); } catch (e) { fail(e.message, 2); }
  let sourceText;
  if (typeof opts.source === "string") {
    try {
      const E = await engine();
      const src = await loadInput(opts.source, E);
      sourceText = src.text;
    } catch (e) { fail(`读取原文失败：${e.message}`, 2); }
  }
  const r = validateGame(loaded.game, { baseDir: loaded.baseDir, sourceText, strictAssets: !opts["allow-incomplete"] });
  printReport(loaded.file, r, opts.json);
  process.exit(r.ok ? 0 : 1);
}

// ---- minimal zip writer (store + deflate) ----
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function makeZip(entries) {
  const parts = [], central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const deflated = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const body = useDeflate ? deflated : raw;
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(useDeflate ? 8 : 0, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, nameBuf, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(useDeflate ? 8 : 0, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    central.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

const ASSET_KEY = /Url$|^image$|^cover$|^background$|^idleLoop$|^bust$/;
async function exportXhs(game, zipPath, log = console.log) {
  const E = await engine();
  const copy = JSON.parse(JSON.stringify(game));
  const entries = [];
  const mapped = new Map();
  const failures = [];
  let n = 0;
  const urls = new Set();
  const collect = (node, key = "") => {
    if (typeof node === "string") { if (ASSET_KEY.test(key) && /^https?:\/\//.test(node)) urls.add(node); }
    else if (Array.isArray(node)) node.forEach((v) => collect(v, key));
    else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) collect(v, k);
  };
  collect(copy);
  for (const url of urls) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      const ext = (path.extname(new URL(url).pathname) || (/(mp4|video)/.test(r.headers.get("content-type") || "") ? ".mp4" : ".webp")).toLowerCase();
      const name = `assets/${String(++n).padStart(2, "0")}${ext}`;
      mapped.set(url, "./" + name);
      entries.push({ name, data: buf });
    } catch (e) { failures.push(`${url} (${e.message})`); }
  }
  if (failures.length) throw new Error(`有 ${failures.length} 个素材下载失败，小红书包必须完全离线，已中止：\n  ` + failures.join("\n  "));
  const rewrite = (node, key = "") => {
    if (typeof node === "string") return ASSET_KEY.test(key) && mapped.has(node) ? mapped.get(node) : node;
    if (Array.isArray(node)) return node.map((v) => rewrite(v, key));
    if (node && typeof node === "object") { const o = {}; for (const [k, v] of Object.entries(node)) o[k] = rewrite(v, k); return o; }
    return node;
  };
  const local = rewrite(copy);
  let html = E.buildStandaloneHtml(local);
  // buildStandaloneHtml absolutizes relative URLs against the site origin; the offline package needs them relative again.
  html = html.split(DEFAULT_BASE + "/assets/").join("./assets/");
  html = html.replace(/<head>/i, '<head>\n<meta http-equiv="Content-Security-Policy" content="default-src \'self\' data: blob:; script-src \'self\' \'unsafe-inline\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data: blob:; media-src \'self\' data: blob:; connect-src \'self\' https:;">');
  entries.unshift({ name: "index.html", data: html });
  const zip = makeZip(entries);
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  fs.writeFileSync(zipPath, zip);
  log(`▸ 小红书包：${entries.length - 1} 个本地素材`);
  return { zip: zipPath, bytes: zip.length, assets: entries.length - 1, overLimit: zip.length > 10 * 1048576 };
}

async function cmdExport(opts) {
  const target = opts._[1];
  if (!target) fail("用法：card2game export <game.json|dir> [--format html|xhs|c2g] [--out path]");
  let loaded;
  try { loaded = loadGameFile(target); } catch (e) { fail(e.message, 2); }
  const format = typeof opts.format === "string" ? opts.format : "html";
  const E = await engine();
  if (format === "html") {
    const out = path.resolve(typeof opts.out === "string" ? opts.out : path.join(loaded.baseDir, "index.html"));
    fs.writeFileSync(out, E.buildStandaloneHtml(loaded.game));
    console.log(`✓ 单文件网页：${out}`);
  } else if (format === "c2g") {
    const out = path.resolve(typeof opts.out === "string" ? opts.out : path.join(loaded.baseDir, "game.c2g.json"));
    fs.writeFileSync(out, JSON.stringify({ format: "card2game-save-v1", version: 1, exportedAt: new Date().toISOString(), game: loaded.game }, null, 2));
    console.log(`✓ 存档：${out}（网站「我的作品 → 导入存档」打开）`);
  } else if (format === "xhs") {
    const out = path.resolve(typeof opts.out === "string" ? opts.out : path.join(loaded.baseDir, "xhs-minitool.zip"));
    let r;
    try { r = await exportXhs(loaded.game, out); } catch (e) { fail(e.message, 3); }
    console.log(`✓ 小红书小工具包：${r.zip}（${(r.bytes / 1048576).toFixed(2)} MiB，${r.assets} 个素材）`);
    if (r.overLimit) console.log("  ! 超过小红书 10 MiB 上限，需要压缩素材后再上传");
    console.log("  上传前请用 minitool-zip-builder 审计脚本检查，并在创作者模拟器与真机上试玩；名称/简介不超过 14 字。");
  } else fail(`--format 只能是 html | xhs | c2g`);
}

async function cmdPublish(opts) {
  const target = opts._[1];
  if (!target) fail("用法：card2game publish <game.json|dir>");
  let loaded;
  try { loaded = loadGameFile(target); } catch (e) { fail(e.message, 2); }
  const r = validateGame(loaded.game, { baseDir: loaded.baseDir });
  if (!r.ok) { printReport(loaded.file, r, false); fail("质量门禁未通过，没有发布。", 4); }
  const E = await engine();
  const base = String(opts.base || DEFAULT_BASE).replace(/\/+$/, "");
  const pub = await E.publishGameToCloud(loaded.game, { mode: "sponsor", sponsorProxyUrl: base, baseUrl: "", apiKey: "", model: "deepseek-chat" });
  if (!pub?.id) fail("发布失败", 5);
  console.log(`✓ 已发布：${base}/?g=${encodeURIComponent(pub.id)}`);
  const tokFile = path.join(loaded.baseDir, "publish.json");
  fs.writeFileSync(tokFile, JSON.stringify({ id: pub.id, editToken: pub.editToken, playUrl: `${base}/?g=${encodeURIComponent(pub.id)}` }, null, 2));
  console.log(`  editToken 已存到 ${tokFile}（请勿公开）`);
}

function listTemplates() {
  const dir = path.join(ROOT, "templates", "cards");
  return fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, "template.json"))).map((d) => ({
    dir: path.join(dir, d), ...JSON.parse(fs.readFileSync(path.join(dir, d, "template.json"), "utf8")),
  }));
}

function cmdTemplates(opts) {
  const sub = opts._[1] || "list";
  const all = listTemplates();
  if (sub === "list") {
    if (opts.json) { console.log(JSON.stringify(all.map(({ dir, ...t }) => t), null, 2)); return; }
    console.log(`卡牌机制范例（${all.length}）· templates/cards/\n`);
    for (const t of all) {
      console.log(`● ${t.id}  ${t.name}`);
      console.log(`  ${t.summary}`);
      console.log(`  类型：${t.genre}  状态：${t.status}${t.demo ? "  示范：" + t.demo : ""}`);
    }
    console.log(`\n查看：card2game templates show <id>    生成脚手架：card2game templates scaffold <id> [dir] [--out dir] [--force]`);
    return;
  }
  const id = opts._[2];
  const t = all.find((x) => x.id === id);
  if (!t) fail(`没有这个范例：${id || "(未指定)"}。可用：${all.map((x) => x.id).join(", ")}`);
  if (sub === "show") {
    const guide = path.join(t.dir, "GUIDE.md");
    console.log(fs.readFileSync(fs.existsSync(guide) ? guide : path.join(t.dir, "README.md"), "utf8"));
    return;
  }
  if (sub === "scaffold") {
    // 支持 templates scaffold <id> <dir> 与 templates scaffold <id> --out <dir>
    const positional = typeof opts._[3] === "string" ? opts._[3] : null;
    const out = path.resolve(typeof opts.out === "string" ? opts.out : positional || path.join("cards", t.id));
    if (fs.existsSync(out) && fs.readdirSync(out).length && !opts.force) fail(` + out + ` + " 已存在且不为空，加 --force 覆盖或换一个目录");
    fs.mkdirSync(out, { recursive: true });
    const scaffoldDir = path.join(t.dir, "scaffold");
    const copied = [];
    if (fs.existsSync(scaffoldDir)) {
      // 可运行脚手架：scaffold/ 内容放在输出根目录，说明文档一并带上
      const scaffoldFiles = fs.readdirSync(scaffoldDir);
      for (const f of scaffoldFiles) { fs.cpSync(path.join(scaffoldDir, f), path.join(out, f), { recursive: true }); copied.push(f); }
      for (const f of ["template.json", "GUIDE.md", "README.md"]) {
        if (fs.existsSync(path.join(t.dir, f)) && !fs.existsSync(path.join(out, f))) { fs.cpSync(path.join(t.dir, f), path.join(out, f)); copied.push(f); }
      }
      const textFiles = scaffoldFiles.filter((f) => /\.(js|html)$/.test(f)).map((f) => fs.readFileSync(path.join(scaffoldDir, f), "utf8"));
      const shared = path.join(ROOT, "templates", "shared");
      if (textFiles.some((c) => c.includes("card-adapter.js")) && fs.existsSync(shared)) for (const f of fs.readdirSync(shared)) { fs.cpSync(path.join(shared, f), path.join(out, f)); copied.push(f); }
      const vendor = path.join(ROOT, "templates", "vendor");
      if (textFiles.some((c) => c.includes("./vendor/three")) && fs.existsSync(vendor)) { fs.cpSync(vendor, path.join(out, "vendor"), { recursive: true }); copied.push("vendor/"); }
    } else {
      for (const f of fs.readdirSync(t.dir)) { fs.cpSync(path.join(t.dir, f), path.join(out, f), { recursive: true }); copied.push(f); }
    }
    console.log("✓ 已生成卡牌脚手架：" + out);
    console.log("  范例：" + t.name + "（" + t.id + "）" + (t.demo ? "  示范：" + t.demo : ""));
    console.log("  文件：" + copied.sort().join(", "));
    if (fs.existsSync(path.join(out, "index.html"))) {
      console.log("\n本地试玩：");
      console.log("  cd " + (path.relative(process.cwd(), out) || "."));
      console.log("  python3 -m http.server 8000   # 然后打开 http://localhost:8000");
      if (fs.existsSync(path.join(out, "card.manifest.json"))) console.log("  卡组清单：card.manifest.json（其中 deckCard 可直接放进 deck.json 的 cards[]）");
    }
    if (t.id === "text-rpg-character-card") console.log("\n还原自己的文游 / 角色卡：card2game build 我的文游.docx --out cards/my-text-rpg");
    return;
  }
  fail(`未知 templates 子命令：${sub}`);
}

function cmdDeck(opts) {
  const sub = opts._[1];
  if (sub === "init") {
    const dir = path.resolve(opts._[2] || "my-deck");
    const file = path.join(dir, "deck.json");
    if (fs.existsSync(file) && !opts.force) fail(`${file} 已存在，加 --force 覆盖`);
    fs.mkdirSync(dir, { recursive: true });
    let deck;
    if (opts.example === "nomad-rainy-camp" || opts.example === true) {
      deck = JSON.parse(fs.readFileSync(path.join(ROOT, "examples", "decks", "nomad-rainy-camp.deck.json"), "utf8"));
    } else if (opts.example) {
      fail(`未知示例：${opts.example}（可用 nomad-rainy-camp）`);
    } else {
      const ids = typeof opts.cards === "string" ? opts.cards.split(",").map((s) => s.trim()).filter(Boolean) : [];
      const templates = listTemplates();
      const cards = ids.map((id) => {
        const t = templates.find((x) => x.id === id);
        return t ? { id: t.cardId || t.id, title: t.name, template: t.id, genre: t.genre } : { id, title: id };
      });
      deck = scaffoldDeck({ id: path.basename(dir).toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^-+|-+$/g, "") || "my-deck", title: typeof opts.title === "string" ? opts.title : "我的卡组", cards });
    }
    fs.writeFileSync(file, JSON.stringify(deck, null, 2));
    fs.copyFileSync(path.join(ROOT, "specs", "deck-composition.md"), path.join(dir, "DECK_COMPOSITION.md"));
    console.log(`✓ 已创建卡组清单：${file}\n  组合规范：${path.join(dir, "DECK_COMPOSITION.md")}\n  下一步：编辑 deck.json 后运行 card2game deck validate ${file}`);
    return;
  }
  if (sub === "validate") {
    const target = opts._[2];
    if (!target) fail("用法：card2game deck validate <deck.json|dir>");
    let loaded;
    try { loaded = loadDeckFile(target); } catch (e) { fail(e.message, 2); }
    const r = validateDeck(loaded.deck, { strictWarnings: !!opts.strict });
    printReport(loaded.file, r, opts.json);
    process.exit(r.ok ? 0 : 1);
  }
  fail("用法：card2game deck init [dir] | card2game deck validate <deck.json|dir>");
}

async function cmdPixverse(argv) {
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "gen-pixverse.mjs"), ...argv], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}

function cmdUpdate() {
  console.log(`当前版本：card2game-red-skill v${VERSION}

更新方法：
  · git：   cd card2game-red-skill && git pull
  · npx：   npx github:luaproxy1993/card2game-red-skill@main help（每次取 main 最新版）
  · Red Skill 压缩包：到 https://github.com/luaproxy1993/card2game-red-skill/releases 下载最新 .skill / .zip 覆盖旧目录
  · 更新记录：CHANGELOG.md`);
}

async function main() {
  const argv = process.argv.slice(2);
  const opts = parseArgs(argv);
  const cmd = opts._[0] || "help";
  if (opts.version || cmd === "version" || cmd === "-v") { console.log(VERSION); return; }
  if (cmd === "help" || cmd === "--help" || cmd === "-h" || (opts.help && cmd !== "pixverse")) { console.log(HELP); return; }
  switch (cmd) {
    case "online": return cmdOnline();
    case "build": return cmdBuild(opts);
    case "validate": return cmdValidate(opts);
    case "export": return cmdExport(opts);
    case "publish": return cmdPublish(opts);
    case "templates": return cmdTemplates(opts);
    case "deck": return cmdDeck(opts);
    case "pixverse": return cmdPixverse(argv.slice(1));
    case "update": return cmdUpdate();
    default: console.error(`未知命令：${cmd}\n`); console.log(HELP); process.exit(1);
  }
}

main().catch((e) => fail(e?.stack || e?.message || String(e)));
