// Hard quality gates for a Card2Game GamePackage.
import fs from "node:fs";
import path from "node:path";

const PLACEHOLDER_NAMES = new Set([
  "主角", "玩家", "你", "我", "用户", "未命名", "未命名角色", "未命名主角", "未命名文游",
  "神秘来客", "角色扮演", "user", "char", "player", "<user>", "{{user}}", "{{char}}",
  "character", "npc", "todo", "tbd",
]);

const PLACEHOLDER_LOCATION = /^(主场景|场景\s*\d*|默认场景|地点\s*\d*|location\s*\d*|scene\s*\d*|main scene|placeholder)$/i;

const TEMPLATE_PHRASES = [
  "命运的齿轮开始转动", "命运的齿轮", "转折·相遇", "转折・相遇",
  "StatusPlaceHolderImpl",
  "lorem ipsum", "Lorem ipsum", "TODO:", "[占位]", "占位符",
];

const SHELLS = new Set(["theater", "adventure", "raising"]);

function isHttp(u) { return typeof u === "string" && /^https?:\/\//i.test(u); }
function isData(u) { return typeof u === "string" && /^data:/i.test(u); }

function assetExists(u, baseDir) {
  if (!u || typeof u !== "string") return false;
  if (isHttp(u) || isData(u)) return true;
  if (!baseDir) return true; // cannot resolve; treat as present reference
  const p = path.isAbsolute(u) ? u : path.resolve(baseDir, u);
  return fs.existsSync(p);
}

function walkStrings(node, cb, keyPath = "") {
  if (typeof node === "string") cb(node, keyPath);
  else if (Array.isArray(node)) node.forEach((v, i) => walkStrings(v, cb, `${keyPath}[${i}]`));
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) walkStrings(v, cb, keyPath ? `${keyPath}.${k}` : k);
}

/**
 * @param {object} game
 * @param {{ baseDir?: string, sourceText?: string, strictAssets?: boolean }} opts
 *   strictAssets=false downgrades missing visuals to warnings (use only for --allow-incomplete drafts)
 */
export function validateGame(game, opts = {}) {
  const errors = [];
  const warnings = [];
  const info = {};
  const assetIssue = (msg) => (opts.strictAssets === false ? warnings : errors).push(msg);

  if (!game || typeof game !== "object" || Array.isArray(game)) {
    return { ok: false, errors: ["根节点必须是 GamePackage JSON 对象"], warnings, info };
  }
  const str = (k) => typeof game[k] === "string" && game[k].trim().length > 0;

  // --- identity ---
  if (!str("title")) errors.push("缺少 title（游戏名）");
  else if (PLACEHOLDER_NAMES.has(game.title.trim()) || /^未命名/.test(game.title.trim())) errors.push(`title 是占位名：「${game.title}」`);
  if (!str("characterName")) errors.push("缺少 characterName");
  else if (PLACEHOLDER_NAMES.has(game.characterName.trim())) errors.push(`characterName 是占位名：「${game.characterName}」（纯文本模拟器没有固定主角时用「旁白」）`);
  if (game.shellMode && !SHELLS.has(game.shellMode)) warnings.push(`未知 shellMode「${game.shellMode}」（theater | adventure | raising）`);

  for (const [i, c] of (Array.isArray(game.cast) ? game.cast : []).entries()) {
    const n = String(c?.name || "").trim();
    if (!n) errors.push(`cast[${i}] 缺少名字`);
    else if (PLACEHOLDER_NAMES.has(n) && n !== "旁白") warnings.push(`cast[${i}] 名字像占位名：「${n}」`);
  }

  // --- locations & per-location visuals ---
  const locs = Array.isArray(game.locations) ? game.locations : [];
  info.locations = locs.length;
  if (locs.length === 0) errors.push("locations 为空：游戏至少要有 1 个地点");
  const bgSeen = new Map();
  const loopSeen = new Map();
  const ids = new Set();
  locs.forEach((l, i) => {
    const label = l?.name ? `「${l.name}」` : `locations[${i}]`;
    if (!l || typeof l !== "object") { errors.push(`locations[${i}] 不是对象`); return; }
    if (!l.id) errors.push(`locations[${i}] 缺少 id`);
    else if (ids.has(l.id)) errors.push(`地点 id 重复：${l.id}`);
    ids.add(l.id);
    if (!l.name || !String(l.name).trim()) errors.push(`locations[${i}] 缺少 name`);
    else if (PLACEHOLDER_LOCATION.test(String(l.name).trim())) errors.push(`地点名是模板占位：${label}`);

    const bg = l.backdropUrl;
    if (!bg) assetIssue(`地点 ${label} 缺少专属场景图 backdropUrl`);
    else if (!assetExists(bg, opts.baseDir)) assetIssue(`地点 ${label} 的场景图文件不存在：${bg}`);
    else if (bgSeen.has(bg)) assetIssue(`地点 ${label} 复用了地点「${bgSeen.get(bg)}」的场景图（每个明确地点必须有自己的画面）`);
    else bgSeen.set(bg, l.name || `#${i}`);

    const loop = l.idleLoopUrl;
    if (!loop) assetIssue(`地点 ${label} 缺少专属动态循环 idleLoopUrl`);
    else if (!assetExists(loop, opts.baseDir)) assetIssue(`地点 ${label} 的动态循环文件不存在：${loop}`);
    else if (loopSeen.has(loop)) assetIssue(`地点 ${label} 复用了地点「${loopSeen.get(loop)}」的动态循环`);
    else loopSeen.set(loop, l.name || `#${i}`);

    for (const key of ["backdropUrl", "idleLoopUrl"]) {
      const u = l[key];
      if (isHttp(u) && /pixverse|cdn\.pixverse|media\.pixverse/i.test(u) && !/card2game\.pages\.dev/.test(u)) {
        warnings.push(`地点 ${label} 的 ${key} 仍是 PixVerse 临时链接，可能过期；应转存到 R2（/api/assets）`);
      }
    }
  });
  info.uniqueBackdrops = bgSeen.size;
  info.uniqueLoops = loopSeen.size;
  if (game.currentLocationId && locs.length && !ids.has(game.currentLocationId)) {
    warnings.push(`currentLocationId「${game.currentLocationId}」不在 locations 中，玩家会从第一个地点开始`);
  }

  // --- stats / time / endings ---
  const stats = Array.isArray(game.stats) ? game.stats : [];
  info.stats = stats.length;
  if (stats.length === 0) errors.push("stats 为空：至少要有 1 项数值");
  stats.forEach((s, i) => {
    if (!s || !String(s.label || "").trim()) errors.push(`stats[${i}] 缺少 label`);
    if (s && typeof s.value !== "number") errors.push(`stats[${i}]「${s.label || ""}」的 value 不是数字`);
    if (s && typeof s.min === "number" && typeof s.max === "number" && s.min >= s.max) errors.push(`stats[${i}]「${s.label}」min >= max`);
  });
  const labels = stats.map((s) => String(s?.label || "").trim());
  if (new Set(labels).size !== labels.length) warnings.push("stats 中有重复的属性名");

  const tl = String(game.timeLabel || "").trim();
  if (!tl) errors.push("缺少 timeLabel（当前时间）");
  else if (/^第\s*0\s*(回合|天|周|月|年)/.test(tl)) errors.push(`时间停在「${tl}」，时间系统没有启动`);
  if (game.timeSystem) {
    if (!game.timeSystem.unit) warnings.push("timeSystem 缺少 unit");
    if (!Array.isArray(game.timeSystem.milestones) || game.timeSystem.milestones.length === 0) warnings.push("timeSystem 没有里程碑 milestones");
  } else if (game.sourceKind === "prompt") {
    warnings.push("文游没有 timeSystem（时间推进规则）");
  }

  const endings = Array.isArray(game.endings) ? game.endings : [];
  info.endings = endings.length;
  if (endings.length === 0) {
    if (game.sourceKind === "prompt") errors.push("没有结局 endings：文游模拟器需要明确的多结局");
    else warnings.push("没有结局 endings");
  }
  endings.forEach((e, i) => {
    if (!e || !String(e.title || "").trim()) errors.push(`endings[${i}] 缺少 title`);
  });

  // --- opening ---
  const choices = Array.isArray(game.choices) ? game.choices : [];
  info.choices = choices.length;
  if (choices.length < 2) errors.push(`开场选项少于 2 个（当前 ${choices.length}）`);
  if (choices.length > 8) warnings.push(`开场选项超过 8 个（当前 ${choices.length}）`);
  choices.forEach((c, i) => { if (!c || !String(c.label || "").trim()) errors.push(`choices[${i}] 缺少 label`); });
  if (!str("currentNarration") && !str("currentSpeech")) errors.push("开场旁白和开场台词都为空");
  if (!str("systemPrompt")) warnings.push("systemPrompt 为空，AI 导演缺少规则");

  const comic = Array.isArray(game.comicIntro) ? game.comicIntro : [];
  info.comicPanels = comic.length;
  info.comicImages = comic.filter((p) => p && p.image).length;
  if (comic.length > 0 && info.comicImages < comic.length) assetIssue(`三幕开场漫画有 ${comic.length - info.comicImages} 幕缺少画面`);
  if (comic.length === 0) warnings.push("没有三幕开场漫画 comicIntro");

  // --- template / placeholder text ---
  const hits = [];
  walkStrings(game, (s, kp) => {
    if (/Url$|^image$|portraitDataUrl/.test(kp.split(".").pop() || "")) return;
    if (kp.startsWith("cardSource")) return; // verbatim source text is kept on purpose
    // SillyTavern macros and MVU tags inside director instructions are source rules, not template leftovers;
    // they only count as leftovers when they leak into player-visible text.
    if (!kp.startsWith("systemPrompt") && !kp.startsWith("cardSource")) {
      for (const macro of ["UpdateVariable", "{{char}}", "{{user}}", "<user>"]) if (s.includes(macro)) hits.push(kp + ": 「" + macro + "」");
    }
    for (const phrase of TEMPLATE_PHRASES) if (s.includes(phrase)) hits.push(`${kp}: 「${phrase}」`);
  });
  for (const h of hits.slice(0, 10)) errors.push(`残留模板/占位文本 ${h}`);

  // --- source fidelity: declared locations in source text ---
  if (opts.sourceText) {
    const declared = extractDeclaredLocations(opts.sourceText);
    info.sourceDeclaredLocations = declared;
    if (declared.length > locs.length) {
      warnings.push(`原文似乎列出了 ${declared.length} 个地点，但游戏只有 ${locs.length} 个：${declared.join("、")}`);
    }
  }

  return { ok: errors.length === 0, errors, warnings, info };
}

/** Heuristic: find a "地点/场景/地图" section listing place names in the source text. */
export function extractDeclaredLocations(text) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim());
  const out = [];
  let inSection = false;
  for (const line of lines) {
    if (!line) { if (inSection && out.length) break; continue; }
    if (/^(?:[#*\d.、\s]*)(?:主要|核心|关键)?(?:地点|场景|地图|场所)(?:列表|一览|设定)?\s*[:：]?\s*$/.test(line) ||
        /^(?:[#*\d.、\s]*)(?:主要|核心|关键)?(?:地点|场景|地图)(?:列表|一览)?\s*[:：]/.test(line)) {
      inSection = true;
      const after = line.split(/[:：]/).slice(1).join("：").trim();
      if (after) out.push(...after.split(/[、,，;；/|]/).map((s) => s.trim()).filter(Boolean));
      continue;
    }
    if (inSection) {
      if (/^[#【\[]|^[一二三四五六七八九十]+[、.]/.test(line) && !/^[-*•\d]/.test(line)) break;
      const m = line.match(/^(?:[-*•]|\d+[.、)]|[（(]\d+[)）])\s*(.+)$/);
      if (m) out.push(m[1].split(/[:：\-—]/)[0].trim());
      else if (out.length) break;
    }
  }
  return [...new Set(out.filter((s) => s && s.length <= 24))];
}

export function loadGameFile(target) {
  let file = path.resolve(target);
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    const cand = ["game.json", "game.c2g.json"].map((f) => path.join(file, f)).find((f) => fs.existsSync(f));
    if (!cand) throw new Error(`目录里没有 game.json：${target}`);
    file = cand;
  }
  if (!fs.existsSync(file)) throw new Error(`找不到文件：${target}`);
  let data;
  try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw new Error(`JSON 解析失败：${e.message}`); }
  const game = data && data.format === "card2game-save-v1" && data.game ? data.game : data;
  return { game, file, baseDir: path.dirname(file) };
}
