import { extractFrameWithFfmpeg as __c2gNodeFrame } from "./node-frame-shim.mjs";
// ../card2game/src/lib/cardSanitizer.ts
var PLACEHOLDER_NAMES = /* @__PURE__ */ new Set([
  "\u4E3B\u89D2",
  "\u73A9\u5BB6",
  "\u4F60",
  "\u6211",
  "\u7528\u6237",
  "\u672A\u547D\u540D",
  "\u672A\u547D\u540D\u89D2\u8272",
  "\u795E\u79D8\u6765\u5BA2",
  "\u65C1\u767D",
  "\u7CFB\u7EDF",
  "\u53D9\u4E8B\u7CFB\u7EDF",
  "\u89D2\u8272\u626E\u6F14",
  "user",
  "char",
  "player",
  "<user>",
  "{{user}}",
  "{{char}}"
]);
function sanitizeCardText(text, charName, userLabel = "\u4F60") {
  if (!text) return "";
  let out = String(text).replace(/\r\n?/g, "\n");
  out = out.replace(/<!--[\s\S]*?-->/g, "");
  out = out.replace(
    /<(StatusPlaceHolderImpl|UpdateVariable|StatusBar|status|mvu_update|initvar|details|script|style|thinking|thought)\b[^>]*>[\s\S]*?<\/\1>/gi,
    ""
  );
  out = out.replace(
    /<\/?(StatusPlaceHolderImpl|UpdateVariable|StatusBar|status|mvu_update|initvar|details|Main_Character|Maps)\b[^>]*\/?>/gi,
    ""
  );
  const safeChar = (charName || "").trim() || "\u4E3B\u89D2";
  out = out.replace(/\{\{\s*char(?:\s*\d+)?\s*\}\}/gi, safeChar);
  out = out.replace(/<\s*char(?:\s*\d+)?\s*>/gi, safeChar);
  out = out.replace(/\{\{\s*user\s*\}\}/gi, userLabel);
  out = out.replace(/<\s*user\s*>/gi, userLabel);
  out = out.replace(/<[A-Z][A-Za-z0-9_:-]*(?:\s+[^>]*)?\/>/g, "");
  out = out.replace(/<br\s*\/?>/gi, "\n");
  out = out.replace(/<\/?(?:div|span|p|b|i|u|em|strong|font|center|small|big|hr|table|tr|td|th|ul|ol|li|h[1-6])\b[^>]*>/gi, "");
  out = out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return out;
}
function cleanCandidateName(raw) {
  return String(raw || "").replace(/[【】\[\]《》<>「」『』"'（）()]/g, "").replace(/[_-]?(?:Stage|阶段|形态|设定|档案).*$/i, "").trim();
}
function extractUserAliases(loreEntries) {
  const aliases = /* @__PURE__ */ new Set();
  for (const entry of loreEntries) {
    const trimmed = entry.trim();
    const isUserBlock = /^\[?<user>\]?/i.test(trimmed) || /Character\s+Profile\s+of\s+(?:<user>|\{\{user\}\})/i.test(trimmed) || /^\s*Name\s*[:：]\s*(?:<user>|\{\{user\}\})/im.test(trimmed);
    if (!isUserBlock) continue;
    const patterns = [
      /(?:商业家族)?([\u4e00-\u9fff]{1,4}家)的?(独子|少爷|长子|继承人|独女|千金)/g,
      /姓名\s*[:：]\s*([\u4e00-\u9fffA-Za-z0-9·]{2,12})/g
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(trimmed)) !== null) {
        if (m[2]) {
          aliases.add(m[1] + m[2]);
          aliases.add(m[1] + "\u7684" + m[2]);
        } else if (m[1]) {
          aliases.add(m[1]);
        }
      }
    }
  }
  return Array.from(aliases);
}
function inferFeaturedCharacter(raw) {
  const lore = raw.loreEntries || [];
  const userAliases = extractUserAliases(lore);
  const desc = raw.description || "";
  const isNarratorSystem = /不是一名单独的角色|叙事系统|roleplay\s*system|narrator\s*system|<Main_Character>|\{\{char\s*1\}\}/i.test(
    desc
  );
  let mainCharName = "";
  for (const entry of lore) {
    const trimmed = entry.trim();
    const isUserBlock = /^\[?<user>\]?/i.test(trimmed) || /Character\s+Profile\s+of\s+(?:<user>|\{\{user\}\})/i.test(trimmed);
    if (isUserBlock) continue;
    const isChar1 = /Character\s+Profile\s+of\s+\{\{char\s*1\}\}/i.test(trimmed) || /<Main_Character>/i.test(trimmed) || /Stage-?1/i.test(trimmed);
    const nameMatch = trimmed.match(/(?:^|\n)\s*(?:姓名|名字|Name)\s*[:：]\s*([\u4e00-\u9fffA-Za-z0-9·]{2,14})/i);
    if (nameMatch) {
      const cand = cleanCandidateName(nameMatch[1]);
      if (cand && !isBadCharacterName(cand, userAliases)) {
        if (isChar1) {
          mainCharName = cand;
          break;
        }
        if (!mainCharName) mainCharName = cand;
      }
    }
    if (!mainCharName && isChar1) {
      const titleMatch = trimmed.match(/^\[?([\u4e00-\u9fff]{2,6})[_-](?:Stage|阶段)/i);
      if (titleMatch) {
        const cand = cleanCandidateName(titleMatch[1]);
        if (cand && !isBadCharacterName(cand, userAliases)) {
          mainCharName = cand;
          break;
        }
      }
    }
  }
  if (!mainCharName && isNarratorSystem && raw.firstMes) {
    const selfIntro = raw.firstMes.match(/[“"「]?(?:大家好，)?我是([\u4e00-\u9fff]{2,4})(?:[。，！,”"」])/);
    if (selfIntro && !isBadCharacterName(selfIntro[1], userAliases)) {
      mainCharName = selfIntro[1];
    }
  }
  const rawName = cleanCandidateName(raw.name || "");
  if (isNarratorSystem && mainCharName) {
    return { name: mainCharName, isNarratorSystem: true, userAliases };
  }
  if (rawName && !isBadCharacterName(rawName, userAliases)) {
    return { name: rawName, isNarratorSystem, userAliases };
  }
  return {
    name: mainCharName || rawName || "\u4E3B\u89D2",
    isNarratorSystem,
    userAliases
  };
}
function isBadCharacterName(candidate, userAliases = []) {
  const cleaned = cleanCandidateName(candidate);
  if (!cleaned || cleaned.length < 1) return true;
  if (PLACEHOLDER_NAMES.has(cleaned) || PLACEHOLDER_NAMES.has(cleaned.toLowerCase())) return true;
  if (/^(?:<.*>|\{\{.*\}\}|placeholder|unknown|unnamed|npc|角色\d*)$/i.test(cleaned)) return true;
  if (/(?:GM|候选|自填|随机|自定义|自由分配|可多选|请输入|填写|由玩家|男\s*[/／]\s*女)/i.test(cleaned)) return true;
  if (/^(?:商业家族)?[\u4e00-\u9fff]{1,3}家(?:的)?(?:独子|少爷|长子|继承人)$/.test(cleaned)) {
    if (userAliases.length === 0 || userAliases.some((a) => cleaned.includes(a) || a.includes(cleaned))) {
      return true;
    }
  }
  for (const alias of userAliases) {
    if (alias && (cleaned === alias || cleaned.includes(alias) || alias.includes(cleaned))) {
      return true;
    }
  }
  return false;
}
function clipText(text, maxLen) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= maxLen) return t;
  const cut = t.slice(0, maxLen);
  const lastPunc = Math.max(cut.lastIndexOf("\u3002"), cut.lastIndexOf("\uFF01"), cut.lastIndexOf("\uFF1F"), cut.lastIndexOf("\uFF0C"));
  return (lastPunc >= Math.floor(maxLen * 0.55) ? cut.slice(0, lastPunc + 1) : cut) + "\u2026";
}
function buildThreeActsFromOpening(sanitizedOpening, title, charName, image) {
  const clean = (sanitizedOpening || "").trim();
  const paras = clean.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p.length >= 4);
  let beats = [];
  if (paras.length >= 6) {
    const midIdx = Math.floor(paras.length * 0.45);
    beats = [
      paras.slice(0, 2).join(" "),
      paras.slice(midIdx, midIdx + 2).join(" "),
      paras.slice(-2).join(" ")
    ];
  } else if (paras.length >= 3) {
    beats = [paras[0], paras[Math.floor(paras.length / 2)], paras[paras.length - 1]];
  } else {
    const sentences = clean.split(/(?<=[。！？!?])/).map((s) => s.trim()).filter(Boolean);
    if (sentences.length >= 3) {
      const n = sentences.length;
      beats = [
        sentences.slice(0, Math.ceil(n / 3)).join(""),
        sentences.slice(Math.ceil(n / 3), Math.ceil(2 * n / 3)).join(""),
        sentences.slice(Math.ceil(2 * n / 3)).join("")
      ];
    } else {
      const cleanDisplayTitle = (title || charName || "\u6545\u4E8B").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").trim() || "\u6545\u4E8B";
      beats = [
        clean || `${cleanDisplayTitle}\u7684\u5E8F\u5E55\u5C31\u6B64\u62C9\u5F00\uFF0C\u773C\u524D\u7684\u666F\u8C61\u6B63\u6162\u6162\u6E05\u6670\u3002`,
        charName === "\u65C1\u767D" ? "\u5468\u56F4\u7684\u4EBA\u5404\u6709\u76D8\u7B97\uFF0C\u51E0\u6761\u6697\u7EBF\u6B63\u5728\u4F60\u9762\u524D\u6084\u7136\u4EA4\u6C47\u3002" : `${charName}\u5C31\u5728\u773C\u524D\uFF0C\u7A7A\u6C14\u91CC\u7559\u7740\u8FD8\u6CA1\u8BF4\u51FA\u53E3\u7684\u8BDD\u3002`,
        charName === "\u65C1\u767D" ? "\u5C40\u52BF\u5DF2\u7ECF\u6446\u5728\u53F0\u9762\u4E0A\uFF0C\u4E0B\u4E00\u6B65\u600E\u4E48\u843D\u5B50\u7531\u4F60\u51B3\u5B9A\u3002" : `\u63A5\u4E0B\u6765\u5982\u4F55\u56DE\u5E94${charName}\uFF0C\u5C06\u76F4\u63A5\u6539\u53D8\u6545\u4E8B\u7684\u8D70\u5411\u3002`
      ];
    }
  }
  const labels = ["\u7B2C\u4E00\u5E55 \xB7 \u5E8F\u66F2", "\u7B2C\u4E8C\u5E55 \xB7 \u8D77\u52BF", "\u7B2C\u4E09\u5E55 \xB7 \u5F00\u5C40"];
  const framings = ["wide", "mid", "close"];
  const safeTitle = ((title || charName || "\u5F00\u573A").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").trim() || "\u5F00\u573A").slice(0, 14);
  return [0, 1, 2].map((i) => {
    const actTitle = `${safeTitle} \xB7 ${labels[i]}`;
    const actCaption = clipText(beats[i] || beats[0] || safeTitle, 110);
    return {
      act: i + 1,
      title: actTitle,
      caption: actCaption,
      image: image || "",
      framing: framings[i],
      visualPrompt: buildFallbackComicVisualPrompt(safeTitle, actTitle, actCaption, i),
      imageGenerated: false
    };
  });
}
function buildFallbackComicVisualPrompt(storyTitle, actTitle, caption, actIndex) {
  const shot = actIndex === 0 ? "cinematic wide establishing shot" : actIndex === 1 ? "atmospheric medium narrative scene shot" : "dramatic story turning-point scene shot";
  const cleanCaption = (caption || "").replace(/\s+/g, " ").trim().slice(0, 110);
  return [
    `4:3 2D anime semi-realistic story scene illustration for "${storyTitle || "\u6545\u4E8B"}", ${shot}.`,
    `Act beat: ${actTitle}. Scene depiction: ${cleanCaption}.`,
    "Faithfully illustrate the actual physical setting, characters, age, lighting, props, and mood described in this beat; NOT a plain repeated character portrait mugshot. Rich environmental storytelling, cinematic lighting, no text, no watermark."
  ].join(" ");
}

// ../card2game/src/lib/turnParser.ts
function parseObject(text) {
  const value = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected a JSON object");
  }
  return value;
}
function candidates(text) {
  const cleaned = text.replace(/^\uFEFF/, "").trim();
  const sources = [];
  for (const match of cleaned.matchAll(/\x60\x60\x60(?:json)?\s*([\s\S]*?)\x60\x60\x60/gi)) {
    sources.push(match[1].trim());
  }
  sources.push(cleaned.replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60\s*$/i, "").trim());
  const result = /* @__PURE__ */ new Set();
  for (const source of sources) {
    const first = Math.min(...["{", "\uFF5B"].map((c) => source.indexOf(c)).filter((i) => i >= 0));
    const last = Math.max(source.lastIndexOf("}"), source.lastIndexOf("\uFF5D"));
    if (Number.isFinite(first) && last > first) result.add(source.slice(first, last + 1));
    result.add(source);
    for (let i = 0; i < source.length; i++) {
      if (source[i] !== "{") continue;
      let depth = 0;
      let inString = false;
      for (let j = i; j < source.length; j++) {
        const c = source[j];
        if (inString) {
          if (c === "\\") j++;
          else if (c === '"') inString = false;
          continue;
        }
        if (c === '"') inString = true;
        else if (c === "{") depth++;
        else if (c === "}") {
          depth--;
          if (depth === 0) {
            result.add(source.slice(i, j + 1));
            i = j;
            break;
          }
        }
      }
    }
  }
  return [...result];
}
function repairJson(text) {
  let out = "";
  let quote = "";
  const smart = (c) => c === "\u201C" || c === "\u201D" || c === "\u201E";
  const nextNonSpace = (from) => {
    for (let i = from; i < text.length; i++) {
      if (!/\s/.test(text[i])) return text[i];
    }
    return "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") {
        const next2 = text[i + 1];
        if (next2 === void 0) {
          out += "\\\\";
        } else if (smart(quote) && smart(next2)) {
          out += next2;
          i++;
        } else if ('"\\/bfnrt'.includes(next2)) {
          out += c + next2;
          i++;
        } else if (next2 === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
          out += text.slice(i, i + 6);
          i += 5;
        } else {
          out += "\\\\";
        }
        continue;
      }
      if (c === "\n") {
        out += "\\n";
        continue;
      }
      if (c === "\r") {
        out += "\\r";
        continue;
      }
      if (c === "	") {
        out += "\\t";
        continue;
      }
      if (c.charCodeAt(0) < 32) {
        out += "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0");
        continue;
      }
      const next = nextNonSpace(i + 1);
      const structuralEnd = !next || ":,}]\uFF3D\uFF5D\uFF1A\uFF0C".includes(next);
      if (quote === '"' && c === '"') {
        if (structuralEnd) {
          out += '"';
          quote = "";
        } else {
          out += '\\"';
        }
        continue;
      }
      if (smart(quote) && smart(c) && structuralEnd) {
        out += '"';
        quote = "";
        continue;
      }
      out += c === '"' ? '\\"' : c;
      continue;
    }
    if (c === '"' || smart(c)) {
      quote = c;
      out += '"';
      continue;
    }
    if (c === "," || c === "\uFF0C") {
      const next = nextNonSpace(i + 1);
      if (next === "}" || next === "]" || next === "\uFF5D") continue;
      out += ",";
      continue;
    }
    if (c === "\uFF1A") out += ":";
    else if (c === "\uFF5B") out += "{";
    else if (c === "\uFF5D") out += "}";
    else out += c;
  }
  return out;
}
function extractJson(text, accept = () => true) {
  const list = candidates(text);
  for (const candidate of list) {
    try {
      const value = parseObject(candidate);
      if (accept(value)) return value;
    } catch {
    }
  }
  for (const candidate of list) {
    if (!/^[{｛]/.test(candidate)) continue;
    try {
      const value = parseObject(repairJson(candidate));
      if (accept(value)) return value;
    } catch {
    }
  }
  return null;
}

// ../card2game/src/lib/localDb.ts
var CLIENT_ID_KEY = "card2game_client_id_v1";
function getClientId() {
  try {
    const existing = localStorage.getItem(CLIENT_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
  } catch {
  }
  let id = "";
  try {
    id = "c2g-" + crypto.randomUUID().replace(/-/g, "");
  } catch {
    id = "c2g-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  try {
    localStorage.setItem(CLIENT_ID_KEY, id);
  } catch {
  }
  return id;
}

// ../card2game/src/lib/usageLedger.ts
var QUOTA_EVENT = "c2g:quota-exhausted";
var USAGE_EVENT = "c2g:usage-updated";
var GLOBAL_CAP_EVENT = "c2g:global-cap";
function sponsorHeaders(extra = {}) {
  return { ...extra, "X-Client-Id": getClientId() };
}
function emit(name, detail) {
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch {
  }
}
async function inspectSponsorResponse(resp) {
  const ds = resp.headers.get("X-C2G-DeepSeek-Remaining");
  const px = resp.headers.get("X-C2G-PixVerse-Remaining");
  if (ds !== null || px !== null) emit(USAGE_EVENT);
  if (resp.status === 402) {
    let body = {};
    try {
      body = await resp.clone().json();
    } catch {
    }
    if (!body.error || body.error === "FREE_QUOTA_EXHAUSTED") {
      emit(QUOTA_EVENT, { service: body.service || "deepseek", ledger: body.ledger });
    }
  } else if (resp.status === 503) {
    try {
      const body = await resp.clone().json();
      if (body.error === "GLOBAL_DAILY_CAP_REACHED") emit(GLOBAL_CAP_EVENT, body.message);
    } catch {
    }
  }
}

// ../card2game/src/lib/compiler.ts
var NATURAL_SPOKEN_CHINESE_RULE = `\u3010\u4E2D\u6587\u5BF9\u767D\u786C\u6027\u89C4\u8303\u3011
1. \u89D2\u8272\u8BF4\u51FA\u53E3\u7684\u53F0\u8BCD\uFF08speech\uFF09\u5FC5\u987B\u50CF\u771F\u4EBA\u5728\u751F\u6D3B\u91CC\u81EA\u7136\u5F00\u53E3\u8BF4\u8BDD\uFF0C\u7B80\u77ED\u3001\u53E3\u8BED\u3001\u5E26\u60C5\u7EEA\u548C\u4EBA\u8BBE\u5206\u5BF8\uFF08\u4F8B\u5982\uFF1A\u300C\u4F60\u522B\u7AD9\u6C34\u91CC\uFF0C\u8FC7\u6765\u3002\u300D\u300C\u5916\u9762\u96E8\u5927\uFF0C\u5148\u8FDB\u6765\u64E6\u64E6\u5427\u3002\u300D\uFF09\u3002
2. \u4E25\u7981\u5728\u53F0\u8BCD\u91CC\u590D\u8FF0\u73AF\u5883\u3001\u64AD\u62A5\u573A\u666F\u6216\u5199\u821E\u53F0\u8BF4\u660E\uFF08\u53CD\u4F8B\uFF1A\u300C\u96E8\u4ECE\u5706\u7A97\u6253\u8FDB\u6765\u4E86\u3002\u4F60\u5148\u7AD9\u5230\u4E66\u67B6\u90A3\u8FB9\uFF0C\u79BB\u5F00\u5730\u4E0A\u7684\u6C34\u3002\u300D\u2014\u2014\u7EDD\u5BF9\u7981\u6B62\uFF01\uFF09\u3002
3. \u753B\u9762\u3001\u52A8\u4F5C\u3001\u795E\u6001\u4E0E\u73AF\u5883\u53D8\u5316\u5168\u90E8\u653E\u8FDB narration \u5B57\u6BB5\uFF081-2 \u53E5\uFF09\uFF0Cspeech \u5B57\u6BB5\u53EA\u653E\u89D2\u8272\u771F\u6B63\u8BF4\u51FA\u53E3\u7684\u8BDD\uFF081-3 \u53E5\uFF09\u3002`;
function assetPath(rel) {
  const base = ("/" || "/").replace(/\/+$/, "") + "/";
  return base + rel.replace(/^\/+/, "");
}
var THEME_FALLBACK_BG = {
  obsidian_gold: "showcase/one-flight-up/bg_safe_apartment.webp",
  parchment_ink: "showcase/game-0d2c41dc/bg_scene_1.webp",
  daylight_glass: "showcase/lin-zhixia-1204/bg_living.webp",
  slate_dossier: "showcase/chi-gui-ren/bg_classroom.webp"
};
function defaultStatsForMode(mode) {
  if (mode === "adventure") {
    return [
      { id: "\u7EBF\u7D22", label: "\u7EBF\u7D22", value: 10, min: 0, max: 100 },
      { id: "\u9547\u5B9A", label: "\u9547\u5B9A", value: 85, min: 0, max: 100 },
      { id: "\u4FE1\u4EFB", label: "\u4FE1\u4EFB", value: 25, min: 0, max: 100 }
    ];
  }
  if (mode === "raising") {
    return [
      { id: "\u58F0\u671B", label: "\u58F0\u671B", value: 25, min: 0, max: 100 },
      { id: "\u7B79\u7801", label: "\u7B79\u7801", value: 30, min: 0, max: 100 },
      { id: "\u597D\u611F", label: "\u597D\u611F", value: 30, min: 0, max: 100 }
    ];
  }
  return [
    { id: "\u4FE1\u4EFB", label: "\u4FE1\u4EFB", value: 20, min: 0, max: 100 },
    { id: "\u597D\u611F", label: "\u597D\u611F", value: 30, min: 0, max: 100 },
    { id: "\u9ED8\u5951", label: "\u9ED8\u5951", value: 25, min: 0, max: 100 }
  ];
}
function defaultLocationsForMode(mode, scenario, backdropUrl) {
  const snippet = scenario.replace(/\s+/g, " ").trim().slice(0, 60);
  if (mode === "adventure") {
    return [
      { id: "loc-main", name: "\u521D\u9047\u73B0\u573A", description: snippet || "\u706F\u5149\u5FAE\u6697\u7684\u5165\u53E3\uFF0C\u7A7A\u6C14\u91CC\u7559\u7740\u521A\u53D1\u751F\u8FC7\u4EC0\u4E48\u4E8B\u7684\u75D5\u8FF9\u3002", atmosphere: "\u811A\u6B65\u58F0\u56DE\u8361", backdropUrl },
      { id: "loc-inner", name: "\u5185\u5BA4\u6863\u6848\u5904", description: "\u684C\u4E0A\u6563\u7740\u51E0\u4EFD\u6CA1\u6765\u5F97\u53CA\u6536\u8D77\u7684\u7EB8\u9875\u548C\u65E7\u7269\u4EF6\u3002", atmosphere: "\u5B89\u9759\u504F\u51B7", backdropUrl },
      { id: "loc-corridor", name: "\u957F\u5ECA\u5C3D\u5934", description: "\u901A\u5F80\u5916\u754C\u6216\u66F4\u6DF1\u5904\u7684\u901A\u9053\uFF0C\u706F\u5F71\u62C9\u5F97\u5F88\u957F\u3002", atmosphere: "\u5FAE\u98CE\u6F6E\u6C14", backdropUrl }
    ];
  }
  if (mode === "raising") {
    return [
      { id: "loc-main", name: "\u8BAE\u4E8B\u4E3B\u5385", description: snippet || "\u5404\u65B9\u4EBA\u7269\u6765\u5F80\u4EA4\u950B\u7684\u6838\u5FC3\u573A\u6240\uFF0C\u6BCF\u53E5\u8BDD\u90FD\u7B97\u6570\u3002", atmosphere: "\u6697\u6F6E\u6D8C\u52A8", backdropUrl },
      { id: "loc-study", name: "\u79C1\u5BC6\u4E66\u623F", description: "\u53EF\u4EE5\u644A\u5F00\u8D26\u76EE\u3001\u4EA4\u6362\u5E95\u724C\u6216\u5355\u72EC\u6DF1\u804A\u7684\u5730\u65B9\u3002", atmosphere: "\u8336\u9999\u5FAE\u6C89", backdropUrl },
      { id: "loc-garden", name: "\u56DE\u5ECA\u5EAD\u9662", description: "\u8FDC\u79BB\u89C6\u7EBF\u7684\u5C0F\u5F84\uFF0C\u9002\u5408\u63A2\u542C\u98CE\u58F0\u6216\u7F13\u4E00\u53E3\u6C14\u3002", atmosphere: "\u665A\u98CE\u5FAE\u51C9", backdropUrl }
    ];
  }
  return [
    { id: "loc-main", name: "\u521D\u9047\u4E4B\u5730", description: snippet || "\u5149\u7EBF\u67D4\u548C\u7684\u79C1\u5BC6\u7A7A\u95F4\uFF0C\u6545\u4E8B\u6B63\u4ECE\u8FD9\u91CC\u5C55\u5F00\u3002", atmosphere: "\u9759\u8C27\u6E29\u6696", backdropUrl },
    { id: "loc-window", name: "\u7A97\u8FB9\u89D2\u843D", description: "\u9760\u8FD1\u7A97\u53F0\u7684\u5EA7\u4F4D\uFF0C\u80FD\u770B\u6E05\u5916\u9762\u7684\u5929\u8272\u53D8\u5316\u3002", atmosphere: "\u8F7B\u677E\u81EA\u5728", backdropUrl },
    { id: "loc-walk", name: "\u6237\u5916\u5C0F\u5F84", description: "\u51FA\u95E8\u900F\u900F\u6C14\u3001\u5E76\u80A9\u6563\u6B65\u7684\u5730\u65B9\u3002", atmosphere: "\u5FAE\u98CE\u62C2\u9762", backdropUrl }
  ];
}
function splitFirstMes(firstMes, charName) {
  const cleaned = sanitizeCardText(firstMes, charName);
  if (!cleaned) {
    return { narration: "", speech: "", paragraphs: ["\u6545\u4E8B\u4ECE\u8FD9\u91CC\u6B63\u5F0F\u5F00\u59CB\u3002"] };
  }
  const paragraphs = cleaned.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  return { narration: cleaned, speech: "", paragraphs: paragraphs.length ? paragraphs : [cleaned] };
}
function originalCardFields(raw) {
  return {
    name: raw.name || "",
    description: raw.description || "",
    personality: raw.personality || "",
    scenario: raw.scenario || "",
    firstMes: raw.firstMes || "",
    mesExample: raw.mesExample || "",
    systemPrompt: raw.systemPrompt || "",
    postHistoryInstructions: raw.postHistoryInstructions || "",
    creatorNotes: raw.creatorNotes || "",
    alternateGreetings: raw.alternateGreetings || [],
    loreEntries: raw.loreEntries || []
  };
}
function buildOriginalSystemPrompt(raw, charName) {
  const parts = [`\u4F60\u6B63\u5728\u8FD0\u884C\u4E00\u4E2A\u4E92\u52A8\u6587\u5B57\u6E38\u620F\uFF0C\u626E\u6F14\u89D2\u8272\u300C${charName}\u300D\u3002`];
  if (raw.systemPrompt?.trim()) parts.push(`\u3010\u539F\u5361\u7CFB\u7EDF\u6307\u4EE4 system_prompt\u3011
${raw.systemPrompt.trim()}`);
  if (raw.description.trim()) parts.push(`\u3010\u89D2\u8272\u8BBE\u5B9A description\u3011
${raw.description.trim()}`);
  if (raw.personality.trim()) parts.push(`\u3010\u6027\u683C personality\u3011
${raw.personality.trim()}`);
  if (raw.scenario.trim()) parts.push(`\u3010\u573A\u666F scenario\u3011
${raw.scenario.trim()}`);
  if (raw.mesExample.trim()) parts.push(`\u3010\u5BF9\u8BDD\u793A\u4F8B mes_example\u3011
${raw.mesExample.trim()}`);
  if (raw.loreEntries.length) parts.push(`\u3010\u4E16\u754C\u4E66 character_book / lorebook\uFF08\u5168\u90E8 ${raw.loreEntries.length} \u6761\uFF09\u3011
${raw.loreEntries.join("\n\n")}`);
  if (raw.postHistoryInstructions?.trim()) parts.push(`\u3010\u5386\u53F2\u540E\u6307\u4EE4 post_history_instructions\u3011
${raw.postHistoryInstructions.trim()}`);
  if (!raw.systemPrompt?.trim() && !raw.description.trim() && !raw.personality.trim()) parts.push("\u3010\u89D2\u8272\u4E0E\u4E16\u754C\u89C2\u3011\n\u539F\u521B\u4E92\u52A8\u5267\u573A");
  parts.push(NATURAL_SPOKEN_CHINESE_RULE);
  return parts.join("\n\n");
}
function cleanPromptTitle(value) {
  const source = String(value || "").trim();
  let out = source.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const pairs = [["\uFF08", "\uFF09"], ["(", ")"]];
  for (const [open, close] of pairs) {
    if (out.split(open).length > out.split(close).length) out += close;
  }
  return out.trim();
}
function isGameTitle(value) {
  const clean = cleanPromptTitle(value);
  return /(?:模拟器|模拟游戏|游戏|文游|物语|传|录|记|人生|养成|生存|逃生|攻略|纪)(?:[（(][^）)]*[）)])?$/u.test(clean);
}
function isSimulatorTitle(value) {
  return isGameTitle(value) || /档案$/.test(cleanPromptTitle(value));
}
function fallbackPromptOpening(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sentences = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (/^#{1,6}\s/.test(line) || /^[【\[].*[】\]]$/.test(line)) continue;
    if (i === 0 && !/[。！？!?]/.test(line)) continue;
    line = cleanPromptTitlePart(line);
    const label = line.match(/^([^：:]{1,16})[：:]\s*(.*)$/);
    if (label) {
      if (/背景|简介|介绍|世界观|故事|剧情|设定|场景/.test(label[1])) line = label[2];
      else continue;
    }
    if (/^(?:请你扮演|你现在是|你将扮演|你是一名?.*(?:GM|主持人)|从现在开始你.*(?:GM|扮演))/i.test(line)) {
      if (!/(?:你将|玩家将|玩家扮演|故事发生|位于|生活在)/.test(line.replace(/^(?:请你扮演)/, ""))) continue;
    }
    if (/(?:GM|每回合|输出格式|必须输出|不许|不得|禁止|选项格式|JSON)/i.test(line)) continue;
    const parts = line.match(/[^。！？!?]+[。！？!?]+|[^.!?\n]+[。！？!?]*$/g) || [];
    for (const part of parts) {
      const s = sanitizeCardText(part.trim(), "");
      if (s.length < 8 || !/[。！？!?]/.test(s)) continue;
      if (isGameTitle(s) && s.length < 28) continue;
      if (s.length > 180) continue;
      sentences.push(s);
      if (sentences.length >= 3) return sentences.join("");
    }
  }
  if (sentences.length) return sentences.join("");
  if (/宫廷|皇宫|京圈|名媛|宴|豪门|家族/.test(text)) {
    return "\u5BB4\u4F1A\u5385\u91CC\u5DF2\u6765\u4E86\u4E0D\u5C11\u4EBA\u3002\u95E8\u5728\u4F60\u9762\u524D\u6253\u5F00\uFF0C\u4ECA\u665A\u7684\u6545\u4E8B\u4ECE\u8FD9\u91CC\u5F00\u59CB\u3002";
  }
  if (/校园|学校|教室|班主任|课堂/.test(text)) {
    return "\u4E0A\u8BFE\u94C3\u521A\u54CD\uFF0C\u4F60\u8D70\u8FDB\u6559\u5BA4\uFF0C\u5F00\u59CB\u4E86\u65B0\u4E00\u5929\u7684\u6821\u56ED\u751F\u6D3B\u3002";
  }
  if (/星际|太空|飞船|未来|赛博/.test(text)) {
    return "\u8231\u95E8\u7F13\u7F13\u6253\u5F00\uFF0C\u773C\u524D\u662F\u4E00\u7247\u964C\u751F\u7684\u666F\u8C61\u3002\u4F60\u7684\u65B0\u65C5\u7A0B\u5F00\u59CB\u4E86\u3002";
  }
  if (/古代|宫廷|清朝|晚清|江湖|仙侠/.test(text)) {
    return "\u6668\u5149\u8D8A\u8FC7\u5C4B\u6A90\uFF0C\u8857\u5DF7\u6E10\u6E10\u70ED\u95F9\u8D77\u6765\u3002\u4F60\u63A8\u5F00\u95E8\uFF0C\u65B0\u7684\u4E00\u5929\u5F00\u59CB\u4E86\u3002";
  }
  if (/悬疑|侦探|案件|恐怖/.test(text)) {
    return "\u96E8\u521A\u505C\uFF0C\u4F60\u6765\u5230\u6545\u4E8B\u5F00\u59CB\u7684\u5730\u65B9\u3002\u773C\u524D\u8FD8\u6709\u8BB8\u591A\u7EBF\u7D22\uFF0C\u7B49\u4F60\u53BB\u67E5\u6E05\u3002";
  }
  return "\u65B0\u7684\u4E00\u5929\u5F00\u59CB\u4E86\u3002\u5468\u56F4\u7684\u4E00\u5207\u6E10\u6E10\u6E05\u6670\u8D77\u6765\uFF0C\u4F60\u51B3\u5B9A\u5148\u770B\u770B\u773C\u524D\u7684\u60C5\u51B5\u3002";
}
function cleanPromptTitlePart(line) {
  return line.replace(/^[^\p{L}\p{N}“「]+/u, "").replace(/\*\*/g, "").trim();
}
function fallbackPromptLocation(text) {
  const match = text.match(/(?:初始地点|起始地点|开场地点|当前地点|故事地点|主要场景)\s*[：:]\s*([^\n，,。；;]{2,16})/);
  if (match) return cleanPromptTitle(match[1]);
  const places = ["\u529E\u516C\u5BA4", "\u6559\u5BA4", "\u4F1A\u8BAE\u5BA4", "\u5BB4\u4F1A\u5385", "\u5BA2\u5385", "\u5367\u5BA4", "\u4E66\u623F", "\u821E\u623F", "\u6392\u7EC3\u5385", "\u6F14\u64AD\u5385", "\u5BBF\u820D", "\u56FE\u4E66\u9986", "\u7687\u5BAB", "\u540E\u9662", "\u5EAD\u9662", "\u8F66\u7AD9", "\u673A\u573A", "\u6E2F\u53E3", "\u5BA2\u6808", "\u65C5\u9986", "\u533B\u9662", "\u9152\u5427", "\u5496\u5561\u5385", "\u8336\u9986"];
  const found = places.map((p) => ({ p, index: text.indexOf(p) })).filter((x) => x.index >= 0).sort((a, b) => a.index - b.index);
  if (found.length) return found[0].p;
  if (/校园|学校|班主任/.test(text)) return "\u6821\u56ED";
  if (/宫廷|皇宫|京圈|名媛/.test(text)) return "\u5BB4\u4F1A\u5385";
  return "\u6545\u4E8B\u8D77\u70B9";
}
function extractOpeningFromPromptText(text) {
  const lines = text.split(/\r?\n/);
  const openingHeaderRe = /^(?:#{1,6}\s*)?(?:[〇0零一二三四五六七八九十]+[、.．\s]+)?(?:【)?(?:沉浸式导入语?|导入语|必读开场|开场白|开场剧情|游戏开场|导入剧情|序幕|开场导入)(?:】)?(?:[（(][^）)]*[）)])?(?:】)?\s*[:：]?\s*$/;
  const separatorRe = /^[\s═━─—＝=_*\-—~～]{3,}$/;
  const isNextSection = (line) => /^(?:#{1,6}\s+|[一二三四五六七八九十]+[、.．]\s*\S|【[^】]{2,60}】\s*$|---+$|===+$)/.test(line) || separatorRe.test(line) || /^(?:目录|目录索引|目录导航)$/.test(cleanPromptTitle(line));
  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim().replace(/^[^\p{L}\p{N}#【]+/u, "");
    if (openingHeaderRe.test(line)) {
      startIdx = i + 1;
      break;
    }
  }
  if (startIdx < 0) return "";
  const collected = [];
  for (let i = startIdx; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const hasContent = collected.some((line) => line.trim());
    if (!hasContent && (!trimmed || separatorRe.test(trimmed))) continue;
    if (!hasContent && /^[（(].*(?:GM|字数|约\s*\d+\s*字).*(?:[）)])$/.test(trimmed)) continue;
    if (hasContent && isNextSection(trimmed)) {
      break;
    }
    collected.push(lines[i]);
  }
  const block = collected.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return block.length >= 20 ? block : "";
}
var MAX_PROMPT_CHARS = 5e4;
var MIN_PROMPT_CHARS = 30;
function validatePromptTextSize(promptText) {
  const text = promptText.trim();
  if (text.length < MIN_PROMPT_CHARS) {
    throw new Error(
      `\u8F93\u5165\u5185\u5BB9\u8FC7\u77ED\uFF08\u5F53\u524D\u4EC5 ${text.length} \u5B57\uFF0C\u81F3\u5C11\u9700\u8981 ${MIN_PROMPT_CHARS} \u5B57\uFF09\uFF0C\u8BF7\u63D0\u4F9B\u5B8C\u6574\u7684\u89D2\u8272\u8BBE\u5B9A\u6216\u6587\u6E38\u6307\u4EE4\u540E\u518D\u8BD5\u3002`
    );
  }
  if (text.length > MAX_PROMPT_CHARS) {
    throw new Error(
      `\u6587\u6863\u5185\u5BB9\u8FC7\u957F\uFF08\u5F53\u524D ${text.length.toLocaleString()} \u5B57\uFF0C\u4E0A\u9650 ${MAX_PROMPT_CHARS.toLocaleString()} \u5B57\uFF09\uFF0C\u6682\u4E0D\u652F\u6301\u6574\u672C\u5C0F\u8BF4\u6216\u8D85\u957F\u539F\u6587\u76F4\u63A5\u5BFC\u5165\u3002\u8BF7\u622A\u53D6\u6838\u5FC3\u4E16\u754C\u89C2\u3001\u89C4\u5219\u4E0E\u5F00\u573A\u767D\u540E\u518D\u4E0A\u4F20\uFF0C\u4EE5\u4FDD\u8BC1\u6210\u54C1\u8FD8\u539F\u5EA6\u3002`
    );
  }
  return text;
}
function extractRawFromPromptText(promptText) {
  const text = validatePromptTextSize(promptText);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const cleanedFirstLine = lines[0] ? cleanPromptTitle(lines[0]) : "";
  const titleField = text.match(/(?:游戏名称|游戏名|文游名称|文游标题|标题)\s*[：:]\s*([^\n]{1,40})/);
  const firstLineTitle = cleanedFirstLine && cleanedFirstLine.length <= 28 ? cleanedFirstLine : "";
  let name = firstLineTitle || (titleField ? cleanPromptTitle(titleField[1]) : "") || "\u672A\u547D\u540D\u6587\u6E38";
  if (!isSimulatorTitle(firstLineTitle)) {
    const nameMatch = text.match(/(?:角色名?|主角|NPC|名字|姓名)[：:\s]+([^\n，,。；;]{1,18})/);
    const cand = nameMatch ? cleanPromptTitle(nameMatch[1]) : "";
    if (cand && !isBadCharacterName(cand) && !/[\/／|｜]/.test(cand)) {
      name = cand;
    }
  }
  const firstMes = extractOpeningFromPromptText(text);
  return {
    name,
    description: text,
    personality: "\u9C9C\u660E\u3001\u6709\u4E3B\u89C1\u3001\u81EA\u7136\u53E3\u8BED\u8868\u8FBE",
    scenario: "",
    firstMes,
    mesExample: "",
    loreEntries: [],
    tags: ["\u6587\u6E38\u6307\u4EE4"],
    sourceKind: "prompt"
  };
}
function compileCardLocally(raw, shellMode, hudTheme) {
  if (raw.rawGamePackage) {
    return {
      ...raw.rawGamePackage,
      hudTheme,
      shellMode,
      portraitUrl: raw.portraitDataUrl || raw.rawGamePackage.portraitUrl,
      coverUrl: raw.portraitDataUrl || raw.rawGamePackage.coverUrl
    };
  }
  const isPrompt = raw.sourceKind === "prompt";
  const promptTitle = isPrompt ? cleanPromptTitle(raw.name || "") || "\u672A\u547D\u540D\u6587\u6E38" : "";
  const charName = isPrompt ? isSimulatorTitle(promptTitle) ? "\u65C1\u767D" : promptTitle || "\u65C1\u767D" : raw.name.trim() || "\u795E\u79D8\u89D2\u8272";
  const isTextOnlyPrompt = raw.sourceKind === "prompt" && !raw.portraitDataUrl;
  const backdropUrl = isTextOnlyPrompt ? "" : assetPath(THEME_FALLBACK_BG[hudTheme] || THEME_FALLBACK_BG.obsidian_gold);
  const portraitUrl = raw.portraitDataUrl || "";
  const coverUrl = portraitUrl || backdropUrl;
  const originalOpening = splitFirstMes(raw.firstMes, charName);
  const { narration, speech, paragraphs: openingParagraphsFull } = isPrompt && !originalOpening.narration ? (() => {
    const intro = fallbackPromptOpening([raw.scenario, raw.description].filter(Boolean).join("\n"));
    return { narration: intro, speech: "", paragraphs: [intro] };
  })() : originalOpening;
  const locations = defaultLocationsForMode(shellMode, raw.scenario || raw.description, backdropUrl);
  if (isPrompt) {
    const openingLocation = fallbackPromptLocation(
      [originalOpening.narration, raw.scenario, raw.description].filter(Boolean).join("\n")
    );
    if (openingLocation === "\u6545\u4E8B\u8D77\u70B9" && /北京/.test(raw.description) && /国贸/.test(narration)) {
      locations[0] = { ...locations[0], name: "\u5317\u4EAC\u56FD\u8D38\u529E\u516C\u5BA4" };
    } else {
      locations[0] = { ...locations[0], name: openingLocation };
    }
  }
  if (isPrompt && /国贸/.test(narration)) {
    locations[0] = { ...locations[0], name: "\u5317\u4EAC\u56FD\u8D38\u529E\u516C\u5BA4" };
  }
  const stats = defaultStatsForMode(shellMode);
  const modeLabel = shellMode === "adventure" ? "\u63A2\u7D22\u5192\u9669" : shellMode === "raising" ? "\u6570\u503C\u517B\u6210" : "\u5267\u573A\u966A\u4F34";
  const summary = [raw.description, raw.scenario, raw.personality, ...raw.loreEntries].filter(Boolean).join("\n");
  let systemPrompt = buildOriginalSystemPrompt(raw, charName);
  if (isPrompt && charName === "\u65C1\u767D") {
    systemPrompt = systemPrompt.replace("\u4F60\u6B63\u5728\u8FD0\u884C\u4E00\u4E2A\u4E92\u52A8\u6587\u5B57\u6E38\u620F\uFF0C\u626E\u6F14\u89D2\u8272\u300C\u65C1\u767D\u300D\u3002", "\u4F60\u6B63\u5728\u8FD0\u884C\u4E00\u4E2A\u4E92\u52A8\u6587\u5B57\u6E38\u620F\uFF0C\u4EE5\u65C1\u767D\u4E3B\u6301\u5267\u60C5\uFF0C\u5E76\u626E\u6F14\u5267\u60C5\u4E2D\u51FA\u73B0\u7684\u89D2\u8272\u3002");
  }
  const openingParagraphs = openingParagraphsFull;
  return {
    id: `c2g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: isPrompt ? promptTitle : raw.name && raw.name.trim() && raw.name.trim() !== charName ? raw.name.trim() : `${charName} \xB7 ${modeLabel}`,
    subtitle: `${locations.length} \u573A\u666F \xB7 1 \u89D2\u8272`,
    sourceLabel: raw.sourceKind === "png" ? "ST PNG \u5361" : raw.sourceKind === "json" ? "JSON \u5361" : "\u6587\u6E38\u6307\u4EE4",
    shellMode,
    hudTheme,
    coverUrl,
    characterName: charName,
    characterRole: raw.tags[0] || modeLabel + "\u4E3B\u89D2",
    activeCastId: "npc_main",
    cast: [
      {
        id: "npc_main",
        name: charName,
        role: raw.tags[0] || modeLabel + "\u4E3B\u89D2",
        personality: raw.personality || "\u514B\u5236\u6709\u4E3B\u89C1",
        speechStyle: "\u81EA\u7136\u53E3\u8BED",
        bustUrl: portraitUrl,
        homeScene: locations[0].id
      }
    ],
    portraitUrl,
    backdropUrl,
    worldSummary: summary || `\u4E0E${charName}\u5C55\u5F00\u7684\u4E00\u6BB5\u4E92\u52A8\u6545\u4E8B\u3002`,
    speechStyle: raw.personality || "\u81EA\u7136\u53E3\u8BED\u3001\u7B80\u77ED\u5229\u843D\u3001\u7B26\u5408\u89D2\u8272\u6027\u683C",
    systemPrompt,
    turn: 0,
    timeLabel: "\u7B2C 0 \u56DE\u5408",
    objective: isPrompt && charName === "\u65C1\u767D" ? "\u4E86\u89E3\u5F53\u524D\u5904\u5883\uFF0C\u505A\u51FA\u9009\u62E9\u5E76\u63A8\u8FDB\u5267\u60C5\u3002" : `\u4E0E${charName}\u4E92\u52A8\uFF0C\u63A8\u8FDB\u5F53\u524D\u5267\u60C5\u3002`,
    currentLocationId: locations[0].id,
    locations,
    stats,
    statusTags: [],
    inventory: isPrompt ? [] : [{ id: "item-note", name: "\u968F\u8EAB\u4FBF\u7B7E", description: "\u8BB0\u7740\u4F60\u521A\u6574\u7406\u597D\u7684\u5173\u952E\u4FE1\u606F\u3002", qty: 1 }],
    currentNarration: narration,
    currentSpeaker: charName,
    currentSpeech: speech,
    choices: [
      { id: "init-1", label: isPrompt && charName === "\u65C1\u767D" ? "\u548C\u8EAB\u8FB9\u7684\u4EBA\u4EA4\u8C08" : `\u548C${charName}\u8BF4\u8BDD` },
      { id: "init-2", label: `\u89C2\u5BDF${locations[0].name}` },
      { id: "init-3", label: `\u524D\u5F80${locations[1]?.name || "\u4E0B\u4E00\u573A\u666F"}` },
      { id: "init-4", label: "\u5148\u505C\u4E00\u4E0B" }
    ],
    comicIntro: buildThreeActsFromOpening(
      narration,
      isPrompt ? promptTitle : cleanPromptTitle(raw.name || "") || charName,
      charName,
      portraitUrl || backdropUrl
    ),
    log: [
      {
        id: `open-${Date.now().toString(36)}`,
        role: "narrator",
        speaker: charName,
        paragraphs: openingParagraphs,
        turn: 0,
        locationName: locations[0].name,
        timestamp: Date.now()
      }
    ],
    createdAt: Date.now(),
    visualPrompt: buildFallbackVisualPrompt(
      isPrompt ? promptTitle : cleanPromptTitle(raw.name || "") || charName,
      locations[0]?.name || "",
      charName,
      raw.tags[0] || modeLabel + "\u4E3B\u89D2",
      [raw.scenario, raw.description, narration].filter(Boolean).join(" ")
    ),
    sourceKind: raw.sourceKind,
    cardSource: originalCardFields(raw),
    ...raw.metadataMissing ? { metadataMissing: true } : {}
  };
}
function buildFallbackVisualPrompt(title, locName, charName, charRole, snippet) {
  const cleanTitle = (title || "\u6545\u4E8B\u573A\u666F").trim();
  const cleanLoc = (locName || "\u6838\u5FC3\u573A\u666F").trim();
  const cleanChar = (charName || "").trim();
  const cleanRole = (charRole || "").trim();
  const hint = (snippet || "").replace(/\s+/g, " ").slice(0, 120);
  const parts = [
    `Vertical 9:16 2D anime / semi-realistic painterly key art faithful to "${cleanTitle}"`,
    `Setting: ${cleanLoc}`,
    cleanChar && cleanChar !== "\u65C1\u767D" ? `Featured atmosphere/character: ${cleanChar}${cleanRole ? " (" + cleanRole + ")" : ""}` : "",
    hint ? `Original mood & cultural cues: ${hint}` : "",
    "Warm cinematic lighting, rich authentic era and regional details, static composition, zero text or watermark."
  ].filter(Boolean);
  return parts.join(". ");
}
function parseJsonLoose(text) {
  return extractJson(
    text,
    (value) => typeof value.title === "string" && Array.isArray(value.locations) && value.locations.length > 0
  );
}
async function callChatCompletion(apiConfig, messages, maxTokens = 1e3, jsonMode = false) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("DeepSeek \u54CD\u5E94\u8D85\u65F6\uFF0865 \u79D2\uFF09\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5"));
      controller.abort();
    }, 65e3);
  });
  try {
    return await Promise.race([
      callChatCompletionInner(apiConfig, jsonMode ? ensureJsonPrompt(messages) : messages, maxTokens, controller.signal, jsonMode),
      timeout
    ]);
  } finally {
    if (timer !== void 0) clearTimeout(timer);
  }
}
function ensureJsonPrompt(messages) {
  if (messages.some((m) => /JSON/i.test(m.content))) return messages;
  return [
    { role: "system", content: "\u53EA\u8F93\u51FA\u4E00\u4E2A\u5408\u6CD5\u7684 JSON \u5BF9\u8C61\u3002 / Return only one valid JSON object." },
    ...messages
  ];
}
async function callChatCompletionInner(apiConfig, messages, maxTokens, signal, jsonMode) {
  if (apiConfig.mode === "sponsor") {
    if (!apiConfig.sponsorProxyUrl.trim()) {
      throw new Error("\u5C1A\u672A\u586B\u5199\u4F5C\u8005\u8BF7\u5BA2\u4EE3\u7406\u5730\u5740");
    }
    const endpoint = apiConfig.sponsorProxyUrl.replace(/\/+$/, "") + "/api/chat";
    const send = (useJson) => fetch(endpoint, {
      method: "POST",
      signal,
      headers: sponsorHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        model: apiConfig.model || "deepseek-chat",
        messages,
        max_tokens: Math.min(maxTokens, 6e3),
        temperature: 0.8,
        ...useJson ? { response_format: { type: "json_object" } } : {}
      })
    });
    const readContent = async (useJson) => {
      const resp = await send(useJson);
      await inspectSponsorResponse(resp);
      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        throw new Error(`\u4EE3\u7406\u63A5\u53E3\u8FD4\u56DE ${resp.status}${errText ? "\uFF1A" + errText.slice(0, 120) : ""}`);
      }
      const data = await resp.json();
      return data.choices?.[0]?.message?.content || "";
    };
    let content = await readContent(jsonMode);
    if (!content.trim() && jsonMode) content = await readContent(false);
    if (!content.trim()) throw new Error("\u4EE3\u7406\u8FD4\u56DE\u5185\u5BB9\u4E3A\u7A7A");
    return content;
  }
  if (apiConfig.mode === "byok") {
    if (!apiConfig.apiKey.trim()) {
      throw new Error("\u8BF7\u5148\u5728 API \u8BBE\u7F6E\u4E2D\u586B\u5165\u4F60\u7684 API Key");
    }
    const base = (apiConfig.baseUrl || "https://api.deepseek.com").replace(/\/+$/, "");
    const url = base.endsWith("/v1") ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
    const send = (useJson) => fetch(url, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiConfig.apiKey.trim()}`
      },
      body: JSON.stringify({
        model: apiConfig.model || "deepseek-chat",
        messages,
        max_tokens: Math.min(maxTokens, 6e3),
        temperature: 0.8,
        ...useJson ? { response_format: { type: "json_object" } } : {}
      })
    });
    let resp = await send(jsonMode);
    let errText = resp.ok ? "" : await resp.text().catch(() => "");
    if (!resp.ok && jsonMode) {
      const mentionsFormat = /response[_ -]?format|json[_ -]?(?:object|mode|schema)|structured[_ -]?output/i.test(errText);
      const canRetry = resp.status === 400 || resp.status === 422 || [404, 405, 415, 500, 501].includes(resp.status) && mentionsFormat;
      if (canRetry) {
        resp = await send(false);
        errText = resp.ok ? "" : await resp.text().catch(() => "");
      }
    }
    if (!resp.ok) {
      throw new Error(`API \u8FD4\u56DE ${resp.status}${errText ? "\uFF1A" + errText.slice(0, 120) : ""}`);
    }
    const data = await resp.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("\u6A21\u578B\u8FD4\u56DE\u5185\u5BB9\u4E3A\u7A7A");
    return content;
  }
  throw new Error("\u5F53\u524D\u4E3A\u79BB\u7EBF\u4F53\u9A8C\u6A21\u5F0F");
}
function selectLoreForCompiler(entries) {
  const source = (entries || []).filter((entry) => typeof entry === "string" && entry.trim());
  const total = source.reduce((n, e) => n + e.length, 0);
  if (total <= 6e4) return source;
  const budget = Math.floor(6e4 / source.length);
  return source.map((entry) => entry.slice(0, Math.max(400, budget)));
}
async function compileCardToGame(raw, shellMode, hudTheme, apiConfig) {
  const localBase = compileCardLocally(raw, shellMode, hudTheme);
  if (raw.rawGamePackage || apiConfig.mode === "offline") {
    return { game: localBase, usedAi: false };
  }
  if (apiConfig.mode === "sponsor" && !apiConfig.sponsorProxyUrl.trim() || apiConfig.mode === "byok" && !apiConfig.apiKey.trim()) {
    return {
      game: localBase,
      usedAi: false,
      notice: "\u5DF2\u7528\u672C\u5730\u5F15\u64CE\u5373\u65F6\u7F16\u8BD1\u5F00\u73A9\uFF1B\u914D\u7F6E\u4EE3\u7406\u6216 API Key \u540E\u53EF\u542F\u7528\u5B9E\u65F6 AI \u5BFC\u6F14\u3002"
    };
  }
  const featured = inferFeaturedCharacter(raw);
  const compilerPrompt = `\u4F60\u662F Card2Game \u9AD8\u7CBE\u5EA6\u6E38\u620F\u7F16\u8BD1\u5668\u3002\u8BF7\u628A\u4E0B\u9762\u5BFC\u5165\u7684\u89D2\u8272\u5361/\u6587\u6E38\u8BBE\u5B9A\u5B8C\u6574\u62C6\u89E3\u5E76\u7F16\u8BD1\u6210\u7B80\u4F53\u4E2D\u6587\u4E92\u52A8\u6E38\u620F JSON\uFF0C\u7EDD\u4E0D\u6390\u5934\u53BB\u5C3E\u3001\u7EDD\u4E0D\u4E22\u5931\u539F\u4F5C\u6838\u5FC3\u7CFB\u7EDF\u3002
${NATURAL_SPOKEN_CHINESE_RULE}
\u53EA\u8D1F\u8D23\u642D\u5EFA\u5B8C\u6574\u7684\u7ED3\u6784\u5316\u89C4\u5219\u4E0E\u754C\u9762\u9AA8\u67B6\uFF08\u5730\u70B9\u3001\u5168\u91CF\u5C5E\u6027\u3001\u65F6\u95F4\u5386\u6CD5\u3001\u7279\u8272\u7CFB\u7EDF\u3001\u5F00\u5C40\u5B8C\u6574\u9009\u9879\u3001\u6587\u98CE\u7BC7\u5E45\u3001\u7269\u54C1\u89C4\u5219\u3001\u591A\u7ED3\u5C40\u6E05\u5355\u3001\u521D\u59CB\u72B6\u6001\u3001\u4E09\u5E55\u5F0F\u5F00\u573A\u6F2B\u753B\uFF09\uFF0C\u4E0D\u8981\u6539\u5199\u6216\u7F29\u5199\u539F\u5361\u7684\u5F00\u573A\u767D\u4E0E\u539F\u5361\u6307\u4EE4\u3002
\u3010\u5173\u952E\u786C\u6027\u7EA6\u675F\u3011
1. characterName \u5FC5\u987B\u662F\u7ACB\u7ED8\u5BF9\u5E94\u7684\u4E3B\u8981\u4E92\u52A8\u89D2\u8272\uFF08NPC / \u5973\u4E3B\u6216\u7537\u4E3B\uFF0C\u4F8B\u5982 {{char 1}} \u6216 <Main_Character> \u4E2D\u7684\u59D3\u540D\uFF09\u3002\u7EDD\u5BF9\u4E0D\u80FD\u586B\u73A9\u5BB6 {{user}}/<user> \u7684\u8EAB\u4EFD\u3001\u5934\u8854\u6216\u5360\u4F4D\u8BCD\uFF08\u5982\u300C\u5218\u5BB6\u72EC\u5B50\u300D\u300C\u4E3B\u89D2\u300D\u300C\u73A9\u5BB6\u300D\u300C\u4F60\u300D\uFF09\u3002
2. title \u4F18\u5148\u4FDD\u7559\u539F\u5361\u6545\u4E8B\u540D\uFF0C\u53BB\u6389\u9996\u5C3E emoji \u548C\u88C5\u9970\u7B26\u53F7\u3002\u7EAF\u6587\u672C\u6A21\u62DF\u5668\u4E2D\u82E5\u6CA1\u6709\u5355\u4E00\u56FA\u5B9A\u4E3B\u89D2 NPC\uFF0CcharacterName \u586B\u300C\u65C1\u767D\u300D\uFF0C\u7EDD\u4E0D\u80FD\u628A\u6E38\u620F\u6807\u9898\u5F53\u4F5C\u89D2\u8272\u540D\u3002
3. locations \u5FC5\u987B\u4FDD\u7559\u539F\u4F5C\u660E\u786E\u51FA\u73B0\u6216\u8BBE\u5B9A\u7684\u5168\u90E8\u6838\u5FC3\u5730\u70B9\uFF08\u901A\u5E38 4-6 \u4E2A\uFF09\uFF0C\u6BCF\u4E2A\u5730\u70B9\u7ED9\u51FA\u5177\u4F53\u573A\u6240\u540D\u4E0E\u4E92\u4E0D\u91CD\u590D\u7684\u82F1\u6587\u7A7A\u955C backdropPrompt\uFF0C\u4E0D\u5F97\u7701\u7565\u6216\u6577\u884D\u3002
4. stats \u5FC5\u987B\u4FDD\u7559\u539F\u4F5C\u5B9A\u4E49\u7684\u3010\u5168\u90E8\u3011\u6838\u5FC3\u6570\u503C\uFF08\u6700\u591A 8 \u9879\uFF0C\u7EDD\u4E0D\u622A\u65AD\u6210 4 \u9879\uFF01\uFF09\uFF1B\u91D1\u989D/\u8D44\u91D1/\u7C89\u4E1D\u91CF\u7B49\u53EF\u7A81\u7834 100 \u7684\u6570\u503C\u8BF7\u6309\u539F\u4F5C\u8BBE\u5408\u7406 max \u4E0E unit\uFF08\u5982 "\u4E07"\u3001"\u4E24"\u3001"%"\uFF09\u3002
5. choices\uFF1A\u82E5\u539F\u4F5C\u5F00\u5C40\u662F\u8EAB\u4EFD/\u51FA\u8EAB/\u56FD\u5BB6/\u5B66\u6BB5\u7B49\u634F\u4EBA\u6B65\u9AA4\uFF0C\u5FC5\u987B\u628A\u8BE5\u6B65\u9AA4\u7684\u5168\u90E8\u9009\u9879\u5B8C\u6574\u5217\u51FA\uFF08\u6700\u591A 8 \u4E2A\uFF0C\u5982\u4EAC\u5708\u540D\u5A9B\u7684 8 \u4E2A\u51FA\u8EAB\u3001\u5A31\u4E50\u5708\u7684 6 \u79CD\u7687\u65CF\u8EAB\u4EFD\uFF09\uFF0C\u4E0D\u5F97\u538B\u6210 3-4 \u4E2A\uFF01\u82E5\u539F\u4F5C\u8981\u6C42\u56FA\u5B9A 5 \u9009\u9879\uFF0C\u8BF7\u7ED9\u9F50 4-5 \u4E2A\u6709\u771F\u5B9E\u98CE\u9669/\u6536\u76CA\u6743\u8861\u7684\u9009\u9879\uFF08\u6BCF\u9879\u53EF\u5E26 4-10 \u5B57\u77ED hint \u6807\u6CE8\u98CE\u683C\u6216\u4EE3\u4EF7\uFF09\u3002
6. timeSystem\uFF1A\u51C6\u786E\u62BD\u53D6\u539F\u4F5C\u65F6\u95F4\u5355\u4F4D\uFF08\u5982\u300C\u6708\u300D\u300C\u5468\u300D\u300C\u5929\u300D\u300C\u5386\u53F2\u5E74\u6708\u300D\u300C\u56DE\u5408\u300D\uFF09\u3001\u8D77\u59CB\u65F6\u95F4\u6807\u7B7E\uFF08\u5982\u300C\u7B2C1\u6708\u300D\u300C\u7B2C1\u5468\xB7\u5468\u4E00\u300D\u300C1898\u5E74\u79CB\u300D\uFF09\u3001\u6BCF\u56DE\u5408\u63A8\u8FDB\u8BF4\u660E\uFF0C\u4EE5\u53CA 3-6 \u4E2A\u5173\u952E\u65F6\u95F4\u8282\u70B9/\u8003\u6838\u91CC\u7A0B\u7891\uFF08milestones\uFF09\u3002
7. styleGuide\uFF1A\u51C6\u786E\u62BD\u53D6\u539F\u4F5C\u7684\u6587\u98CE\u57FA\u8C03\uFF08\u5982\u300C\u534A\u6587\u8A00\u4E0E\u767D\u8BDD\u4EA4\u7EC7\u3001\u62A5\u520A\u4E66\u4FE1\u8D28\u611F\u300D\u300C\u5185\u5A31\u723D\u6587+data\u62A5\u544A\u300D\u300C\u5199\u5B9E\u6821\u56ED\u9AD8\u538B\u8282\u594F\u300D\uFF09\u3001\u76EE\u6807\u6B63\u6587\u7BC7\u5E45\uFF08minChars/maxChars\uFF09\u3001\u6BCF\u56DE\u5408\u9009\u9879\u6570\uFF08choiceCount\uFF0C4-8\uFF09\u3001\u662F\u5426\u5141\u8BB8\u81EA\u7531\u8F93\u5165\uFF08allowCustomChoice\uFF09\u3001\u662F\u5426\u7981\u7528\u7269\u54C1\u680F\uFF08disableInventory\uFF0C\u82E5\u539F\u4F5C\u660E\u786E\u7981\u6B62\u7269\u54C1\u680F\u5FC5\u987B\u586B true\uFF09\u3001\u7981\u5FCC\u8981\u7D20\uFF08bannedElements\uFF09\u3001\u4EE5\u53CA 4-8 \u4E2A\u539F\u4F5C\u6700\u6838\u5FC3\u7684\u7279\u8272\u73A9\u6CD5\u7CFB\u7EDF\uFF08specialSystems\uFF0C\u5982\u300CD20\u5224\u5B9A\u9AB0\u300D\u300C\u7C89\u4E1D\u8D85\u8BDD\u4E0E\u6253\u6295\u300D\u300C\u5E76\u53D1\u5F85\u529E\u6C60\u300D\u300C\u94B1\u5E84\u8D26\u7C3F\u300D\u300C\u5148\u8F88\u6709\u8A00\u5C0F\u5361\u300D\u300C\u4F24\u75C5\u5EB7\u590D\u94FE\u300D\uFF09\u3002
8. endings\uFF1A\u62BD\u53D6\u539F\u4F5C\u7684 3-8 \u4E2A\u660E\u786E\u7ED3\u5C40\uFF08\u542B id\u3001title\u3001\u89E6\u53D1\u6761\u4EF6 trigger\u3001\u57FA\u8C03 tone\uFF09\u3002
9. initialState\uFF1A\u82E5\u539F\u4F5C\u5B9A\u4E49\u4E86\u521D\u59CB\u8D44\u91D1/\u94F6\u94B1\uFF08currencies\uFF09\u3001\u521D\u59CB\u9690\u85CF\u503C\uFF08hiddenStats\uFF0C\u5982\u8D64\u8BDA/\u98CE\u9669/\u4F53\u91CD\uFF09\u3001\u521D\u59CB\u5173\u952E NPC \u53CA\u5173\u7CFB\uFF08npcs\uFF09\u3001\u521D\u59CB\u5F85\u529E\uFF08todos\uFF09\u6216\u521D\u59CB\u884C\u56CA\u4FE1\u7269\uFF08initialInventory\uFF09\uFF0C\u4E00\u5E76\u5B8C\u6574\u62BD\u51FA\u3002
10. comicIntro\uFF1A\u4E25\u683C\u4F9D\u636E\u539F\u5361 firstMes\uFF08\u6216\u539F\u4F5C\u6838\u5FC3\u5F00\u5C40\uFF09\u63D0\u70BC 3 \u5E55\u524D\u671F\u4EA4\u4EE3\u6F2B\u753B\uFF08\u6BCF\u5E55\u4E2D\u6587 title\u300140-90 \u5B57 caption\u300135-65 \u8BCD\u82F1\u6587 4:3 visualPrompt\uFF09\uFF0C\u4E09\u5E55\u753B\u9762\u5FC5\u987B\u622A\u7136\u4E0D\u540C\u4E14\u5FE0\u5B9E\u539F\u4F5C\u65F6\u4EE3\u4E0E\u573A\u666F\uFF0C\u7981\u6B62\u6587\u5B57\u6C34\u5370\u4E0E\u4EFB\u4F55 XML/HTML \u6807\u7B7E\u3002
\u53EA\u8F93\u51FA\u4E25\u683C JSON\uFF1A
{
  "title": "6-16\u5B57\u4E2D\u6587\u6E38\u620F\u540D",
  "characterName": "\u4E3B\u8981\u4E92\u52A8\u89D2\u8272\u771F\u5B9E\u59D3\u540D\u6216\u65C1\u767D",
  "characterRole": "4-12\u5B57\u89D2\u8272\u8EAB\u4EFD",
  "worldSummary": "60-140\u5B57\u4E16\u754C\u89C2",
  "speechStyle": "20-60\u5B57\u53E3\u543B\u4E0E\u6587\u98CE\u6307\u5357\uFF08\u5C0A\u91CD\u539F\u4F5C\u8BED\u611F\uFF09",
  "objective": "15-40\u5B57\u5F53\u524D\u9636\u6BB5\u76EE\u6807",
  "visualPrompt": "45-85\u8BCD\u82F1\u65879:16\u4E3B\u89C6\u89C9\u63D0\u793A\u8BCD\uFF082D anime semi-realistic illustration\uFF0C\u5FE0\u5B9E\u539F\u4F5C\u65F6\u4EE3/\u5730\u57DF/\u6C1B\u56F4\uFF0C\u65E0\u6587\u5B57\u6C34\u5370\uFF09",
  "locations": [{"id":"loc-1","name":"\u5730\u70B9\u540D","description":"\u4E00\u53E5\u63CF\u5199","atmosphere":"\u6C1B\u56F4","backdropPrompt":"30-55\u8BCD\u82F1\u65879:16\u7A7A\u955C\u573A\u666F\u80CC\u666F\u63D0\u793A\u8BCD\uFF08NO people, NO characters, no text\uFF09"}],
  "stats": [{"id":"stat-1","label":"2-5\u5B57\u5C5E\u6027\u540D","value":50,"min":0,"max":100,"unit":""}],
  "timeSystem": {
    "unit": "\u6708|\u5468|\u5929|\u5E74|\u56DE\u5408",
    "initialLabel": "\u5982 \u7B2C1\u6708 / \u7B2C1\u5468\xB7\u5468\u4E00 / 1898\u5E74\u79CB",
    "stepLabel": "\u6BCF\u56DE\u5408\u63A8\u8FDB\u65B9\u5F0F",
    "milestones": [{"at":"\u5982 \u7B2C12\u5468 / 1900\u5E74\u590F","title":"\u8282\u70B9\u540D","effect":"\u89E6\u53D1\u7684\u4E8B\u4EF6\u6216\u8003\u6838"}]
  },
  "styleGuide": {
    "tone": "\u539F\u4F5C\u6838\u5FC3\u6587\u98CE\u4E0E\u8BED\u611F\u8981\u6C42",
    "minChars": 240,
    "maxChars": 650,
    "choiceCount": 5,
    "allowCustomChoice": true,
    "disableInventory": false,
    "bannedElements": ["\u539F\u4F5C\u660E\u786E\u7981\u6B62\u7684\u6865\u6BB5\u6216\u8BCD"],
    "specialSystems": ["\u7279\u8272\u7CFB\u7EDF1","\u7279\u8272\u7CFB\u7EDF2","\u7279\u8272\u7CFB\u7EDF3","\u7279\u8272\u7CFB\u7EDF4"]
  },
  "endings": [{"id":"end-1","title":"\u7ED3\u5C40\u540D","trigger":"\u89E6\u53D1\u6761\u4EF6","tone":"good|neutral|bad|legendary"}],
  "initialInventory": [{"id":"inv-1","name":"\u521D\u59CB\u4FE1\u7269/\u7269\u54C1","description":"\u7B80\u8FF0","qty":1}],
  "initialState": {
    "npcs": {"NPC\u540D":"\u521D\u59CB\u5173\u7CFB\u4E0E\u597D\u611F"},
    "currencies": {"\u8D44\u91D1/\u94F6\u94B1":"\u521D\u59CB\u989D\u5EA6"},
    "hiddenStats": {"\u9690\u85CF\u503C\u540D":0},
    "todos": ["\u521D\u59CB\u5F85\u529E\u6216\u60AC\u5FF5"],
    "flags": {"\u9636\u6BB5":"\u5F00\u5C40"}
  },
  "choices": [{"id":"c1","label":"\u5177\u4F53\u9009\u98791","hint":"\u98CE\u683C/\u6536\u76CA\u6216\u98CE\u9669\u77ED\u7B7E"}],
${!raw.firstMes.trim() ? '  "openingNarration": "150-320\u5B57\u5FE0\u5B9E\u4E8E\u539F\u8BBE\u5B9A\u7684\u5F00\u573A\u767D\uFF08\u539F\u8BBE\u5B9A\u65E0\u663E\u5F0F\u5F00\u573A\u767D\u65F6\u5FC5\u586B\uFF09",\n' : ""}  "comicIntro": [
    {"title":"\u7B2C\u4E00\u5E55\u6807\u9898","caption":"40-90\u5B57\u5267\u60C5\u4EA4\u4EE3","visualPrompt":"35-65\u8BCD\u82F1\u65874:3\u573A\u666F\u5206\u955C\u63D0\u793A\u8BCD\uFF08no text, no watermark\uFF09"},
    {"title":"\u7B2C\u4E8C\u5E55\u6807\u9898","caption":"40-90\u5B57\u5267\u60C5\u4EA4\u4EE3","visualPrompt":"35-65\u8BCD\u82F1\u65874:3\u573A\u666F\u5206\u955C\u63D0\u793A\u8BCD\uFF08no text, no watermark\uFF09"},
    {"title":"\u7B2C\u4E09\u5E55\u6807\u9898","caption":"40-90\u5B57\u5267\u60C5\u4EA4\u4EE3","visualPrompt":"35-65\u8BCD\u82F1\u65874:3\u573A\u666F\u5206\u955C\u63D0\u793A\u8BCD\uFF08no text, no watermark\uFF09"}
  ]
}`;
  try {
    const compilerMessages = [
      { role: "system", content: compilerPrompt },
      {
        role: "user",
        content: JSON.stringify({
          name: raw.sourceKind === "prompt" ? cleanPromptTitle(raw.name) : raw.name,
          suggestedCharacterName: raw.sourceKind === "prompt" && isSimulatorTitle(featured.name) ? "\u65C1\u767D" : featured.name,
          forbiddenPlayerAliases: featured.userAliases,
          description: raw.description,
          personality: raw.personality,
          scenario: raw.scenario,
          firstMes: raw.firstMes,
          systemPrompt: raw.systemPrompt || "",
          loreEntries: selectLoreForCompiler(raw.loreEntries)
        })
      }
    ];
    let parsed = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const messages = attempt === 0 ? compilerMessages : [
        ...compilerMessages,
        {
          role: "user",
          content: "\u4E0A\u4E00\u6B21\u8FD4\u56DE\u7684\u5185\u5BB9\u65E0\u6CD5\u89E3\u6790\u3002\u8BF7\u91CD\u65B0\u8F93\u51FA\u4E00\u4E2A\u5B8C\u6574\u3001\u5408\u6CD5\u7684 JSON \u5BF9\u8C61\uFF0C\u5305\u542B\u4E0A\u8FF0\u5168\u90E8\u5B57\u6BB5\u3002\u9002\u5F53\u7CBE\u7B80\u6BCF\u6761\u63CF\u8FF0\u5B57\u6570\uFF0C\u786E\u4FDD JSON \u5B8C\u6574\u95ED\u5408\u3002"
        }
      ];
      const content = await callChatCompletion(apiConfig, messages, 5500, true);
      parsed = parseJsonLoose(content);
      if (parsed) break;
    }
    if (!parsed) throw new Error("AI \u8FDE\u7EED\u4E24\u6B21\u672A\u8FD4\u56DE\u6709\u6548\u7684 JSON");
    const locations = Array.isArray(parsed.locations) && parsed.locations.length >= 2 ? parsed.locations.map((l, idx) => ({
      id: String(l.id || `loc-${idx + 1}`),
      name: String(l.name || `\u573A\u666F ${idx + 1}`),
      description: String(l.description || ""),
      atmosphere: String(l.atmosphere || ""),
      backdropUrl: idx === 0 ? localBase.backdropUrl : "",
      backdropPrompt: typeof l.backdropPrompt === "string" && l.backdropPrompt.trim().length >= 16 ? l.backdropPrompt.trim() : void 0,
      backdropGenerated: false
    })) : localBase.locations;
    const stats = Array.isArray(parsed.stats) && parsed.stats.length >= 2 ? parsed.stats.slice(0, 8).map((s, idx) => {
      const min = Number.isFinite(Number(s.min)) ? Number(s.min) : 0;
      const rawMax = Number.isFinite(Number(s.max)) ? Number(s.max) : 100;
      const rawVal = Number.isFinite(Number(s.value)) ? Number(s.value) : 50;
      const max = Math.max(min + 1, rawMax, rawVal);
      return {
        id: String(s.id || `stat-${idx + 1}`),
        label: String(s.label || `\u5C5E\u6027${idx + 1}`).trim(),
        value: Math.max(min, Math.min(max, rawVal)),
        min,
        max,
        ...typeof s.unit === "string" && s.unit.trim() ? { unit: s.unit.trim() } : {}
      };
    }) : localBase.stats;
    const choices = Array.isArray(parsed.choices) && parsed.choices.length >= 2 ? parsed.choices.slice(0, 8).map((c, idx) => ({
      id: String(c.id || `ch-${idx + 1}`),
      label: String(c.label || `\u884C\u52A8 ${idx + 1}`).trim(),
      ...typeof c.hint === "string" && c.hint.trim() ? { hint: c.hint.trim() } : {}
    })).filter((c) => c.label.length > 0) : localBase.choices;
    const rawTime = parsed.timeSystem && typeof parsed.timeSystem === "object" ? parsed.timeSystem : null;
    const timeSystem = rawTime && typeof rawTime.initialLabel === "string" && rawTime.initialLabel.trim() ? {
      unit: String(rawTime.unit || "\u56DE\u5408").trim(),
      initialLabel: rawTime.initialLabel.trim(),
      ...typeof rawTime.stepLabel === "string" && rawTime.stepLabel.trim() ? { stepLabel: rawTime.stepLabel.trim() } : {},
      milestones: Array.isArray(rawTime.milestones) ? rawTime.milestones.slice(0, 8).map((m) => ({
        at: String(m.at || "").trim(),
        title: String(m.title || "").trim(),
        ...typeof m.effect === "string" && m.effect.trim() ? { effect: m.effect.trim() } : {}
      })).filter((m) => m.at && m.title) : []
    } : void 0;
    const rawStyle = parsed.styleGuide && typeof parsed.styleGuide === "object" ? parsed.styleGuide : null;
    const styleGuide = rawStyle ? {
      tone: String(rawStyle.tone || parsed.speechStyle || localBase.speechStyle).trim(),
      ...Number.isFinite(Number(rawStyle.minChars)) && Number(rawStyle.minChars) >= 80 ? { minChars: Math.min(1200, Math.round(Number(rawStyle.minChars))) } : {},
      ...Number.isFinite(Number(rawStyle.maxChars)) && Number(rawStyle.maxChars) >= 160 ? { maxChars: Math.min(1800, Math.round(Number(rawStyle.maxChars))) } : {},
      ...Number.isFinite(Number(rawStyle.choiceCount)) ? { choiceCount: Math.max(3, Math.min(8, Math.round(Number(rawStyle.choiceCount)))) } : {},
      allowCustomChoice: rawStyle.allowCustomChoice !== false,
      disableInventory: rawStyle.disableInventory === true,
      bannedElements: Array.isArray(rawStyle.bannedElements) ? rawStyle.bannedElements.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 10) : [],
      specialSystems: Array.isArray(rawStyle.specialSystems) ? rawStyle.specialSystems.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 10) : []
    } : void 0;
    const endings = Array.isArray(parsed.endings) ? parsed.endings.slice(0, 10).map((e, idx) => ({
      id: String(e.id || `end-${idx + 1}`),
      title: String(e.title || `\u7ED3\u5C40 ${idx + 1}`).trim(),
      trigger: String(e.trigger || "").trim(),
      tone: ["good", "neutral", "bad", "legendary"].includes(String(e.tone || "")) ? String(e.tone) : "good"
    })).filter((e) => e.title && e.trigger) : [];
    const parsedInitialInv = Array.isArray(parsed.initialInventory) ? parsed.initialInventory.slice(0, 10).map((it, idx) => ({
      id: String(it.id || `inv-${idx + 1}`),
      name: String(it.name || "").trim(),
      description: String(it.description || "").trim(),
      qty: Number.isFinite(Number(it.qty)) && Number(it.qty) > 0 ? Math.round(Number(it.qty)) : 1
    })).filter((it) => it.name) : [];
    const inventory = styleGuide?.disableInventory ? [] : parsedInitialInv.length > 0 ? parsedInitialInv : localBase.inventory;
    const rawInitState = parsed.initialState && typeof parsed.initialState === "object" ? parsed.initialState : null;
    const toStrRecord = (v) => {
      if (!v || typeof v !== "object" || Array.isArray(v)) return {};
      const out = {};
      for (const [k, val] of Object.entries(v)) {
        const ks = k.trim();
        const vs = String(val ?? "").trim();
        if (ks && vs) out[ks] = vs;
      }
      return out;
    };
    const toNumRecord = (v) => {
      if (!v || typeof v !== "object" || Array.isArray(v)) return {};
      const out = {};
      for (const [k, val] of Object.entries(v)) {
        const ks = k.trim();
        const n = Number(val);
        if (ks && Number.isFinite(n)) out[ks] = n;
      }
      return out;
    };
    const persistentState = rawInitState ? {
      memorySummary: "",
      npcs: toStrRecord(rawInitState.npcs),
      currencies: toStrRecord(rawInitState.currencies),
      hiddenStats: toNumRecord(rawInitState.hiddenStats),
      todos: Array.isArray(rawInitState.todos) ? rawInitState.todos.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 12) : [],
      usedEvents: [],
      flags: toStrRecord(rawInitState.flags)
    } : { memorySummary: "", npcs: {}, currencies: {}, hiddenStats: {}, todos: [], usedEvents: [], flags: {} };
    const rawAiName = typeof parsed.characterName === "string" ? raw.sourceKind === "prompt" ? cleanPromptTitle(parsed.characterName) : parsed.characterName.trim() : "";
    const validPromptName = (name) => raw.sourceKind !== "prompt" || Boolean(name) && !isSimulatorTitle(name) && name !== cleanPromptTitle(raw.name);
    const characterName = rawAiName && validPromptName(rawAiName) && !isBadCharacterName(rawAiName, featured.userAliases) ? rawAiName : featured.name && validPromptName(featured.name) ? featured.name : raw.sourceKind === "prompt" ? "\u65C1\u767D" : localBase.characterName;
    const hasOriginalOpening = Boolean(raw.firstMes && raw.firstMes.trim());
    let aiNarration = typeof parsed.openingNarration === "string" ? parsed.openingNarration.trim() : "";
    if (raw.sourceKind === "prompt" && aiNarration.length < 24) {
      aiNarration = "";
    }
    const aiSpeech = typeof parsed.openingSpeech === "string" ? parsed.openingSpeech.trim() : "";
    const useAiOpening = !hasOriginalOpening && Boolean(aiNarration || aiSpeech);
    const openingNarration = useAiOpening ? aiNarration || (raw.sourceKind === "prompt" ? localBase.currentNarration : "") : localBase.currentNarration;
    const openingSpeech = useAiOpening ? aiSpeech : localBase.currentSpeech;
    const compiledTitle = raw.sourceKind === "prompt" ? cleanPromptTitle(String(parsed.title || localBase.title)) || localBase.title : String(parsed.title || localBase.title);
    const comicPanels = Array.isArray(parsed.comicIntro) && parsed.comicIntro.length >= 2 ? parsed.comicIntro.slice(0, 3).map((p, idx) => {
      const actTitle = cleanPromptTitle(sanitizeCardText(String(p.title || `\u7B2C ${idx + 1} \u5E55`), characterName)) || `\u7B2C ${idx + 1} \u5E55`;
      const actCaption = sanitizeCardText(String(p.caption || ""), characterName);
      const rawVp = typeof p.visualPrompt === "string" ? p.visualPrompt.trim() : "";
      return {
        act: idx + 1,
        title: actTitle,
        caption: actCaption,
        image: localBase.portraitUrl || localBase.backdropUrl,
        framing: ["wide", "mid", "close"][idx] || "mid",
        visualPrompt: rawVp.length >= 16 ? rawVp : buildFallbackComicVisualPrompt(compiledTitle, actTitle, actCaption, idx),
        imageGenerated: false
      };
    }).filter((p) => p.caption.length >= 6) : [];
    const comicIntro = comicPanels.length >= 2 ? comicPanels : buildThreeActsFromOpening(
      openingNarration || localBase.currentNarration,
      compiledTitle,
      characterName,
      localBase.portraitUrl || localBase.backdropUrl
    );
    const openingParagraphs = useAiOpening ? [openingNarration, aiSpeech ? `\u201C${aiSpeech}\u201D` : ""].filter(Boolean) : localBase.log[0]?.paragraphs || [openingNarration].filter(Boolean);
    const compiled = {
      ...localBase,
      title: compiledTitle,
      characterName,
      characterRole: String(parsed.characterRole || localBase.characterRole),
      cast: localBase.cast.map(
        (m, i) => i === 0 ? { ...m, name: characterName, role: String(parsed.characterRole || m.role) } : m
      ),
      worldSummary: String(parsed.worldSummary || localBase.worldSummary),
      speechStyle: String(parsed.speechStyle || localBase.speechStyle),
      objective: String(parsed.objective || localBase.objective),
      timeLabel: timeSystem?.initialLabel || localBase.timeLabel,
      ...timeSystem ? { timeSystem } : {},
      ...styleGuide ? { styleGuide } : {},
      ...endings.length > 0 ? { endings } : {},
      persistentState,
      activeEnding: null,
      currentLocationId: locations[0].id,
      locations,
      stats,
      inventory,
      currentNarration: openingNarration,
      currentSpeaker: characterName,
      currentSpeech: openingSpeech,
      choices,
      comicIntro,
      visualPrompt: typeof parsed.visualPrompt === "string" && parsed.visualPrompt.trim().length >= 16 ? parsed.visualPrompt.trim() : localBase.visualPrompt,
      log: [
        {
          id: `open-${Date.now().toString(36)}`,
          role: "narrator",
          speaker: characterName,
          paragraphs: openingParagraphs,
          turn: 0,
          locationName: locations[0].name,
          timestamp: Date.now()
        }
      ]
    };
    return { game: compiled, usedAi: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "AI \u7F16\u8BD1\u8D85\u65F6";
    throw new Error(
      `AI \u7F16\u8BD1\u672A\u80FD\u5B8C\u6574\u89E3\u6790\u5F53\u524D\u8BBE\u5B9A\uFF08${msg}\uFF09\u3002\u4E3A\u907F\u514D\u964D\u7EA7\u6210\u7B80\u964B\u6A21\u677F\u5DF2\u4E2D\u6B62\u751F\u6210\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002`
    );
  }
}

// ../card2game/src/lib/docxParser.ts
var EOCD_SIG = 101010256;
var CD_SIG = 33639248;
var LFH_SIG = 67324752;
function readUint16LE(view, offset) {
  return view.getUint16(offset, true);
}
function readUint32LE(view, offset) {
  return view.getUint32(offset, true);
}
async function inflateRaw(compressed) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("\u5F53\u524D\u6D4F\u89C8\u5668\u4E0D\u652F\u6301 .docx \u538B\u7F29\u6D41\u89E3\u538B\uFF0C\u8BF7\u5347\u7EA7\u6D4F\u89C8\u5668\u6216\u6539\u7528\u7C98\u8D34\u6587\u672C\u5BFC\u5165\u3002");
  }
  const safeCopy = new Uint8Array(compressed.byteLength);
  safeCopy.set(compressed);
  const stream = new Blob([safeCopy]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}
function findEocd(bytes, view) {
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (readUint32LE(view, i) === EOCD_SIG) {
      return i;
    }
  }
  return -1;
}
async function extractZipEntryBytes(bytes, targetPathLower) {
  if (bytes.length < 22) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(bytes, view);
  if (eocd < 0) return null;
  const entryCount = readUint16LE(view, eocd + 10);
  const cdOffset = readUint32LE(view, eocd + 16);
  const decoder = new TextDecoder("utf-8");
  let pos = cdOffset;
  for (let idx = 0; idx < entryCount && pos + 46 <= bytes.length; idx++) {
    if (readUint32LE(view, pos) !== CD_SIG) break;
    const method = readUint16LE(view, pos + 10);
    const compSize = readUint32LE(view, pos + 20);
    const nameLen = readUint16LE(view, pos + 28);
    const extraLen = readUint16LE(view, pos + 30);
    const commentLen = readUint16LE(view, pos + 32);
    const lfhOffset = readUint32LE(view, pos + 42);
    const nameStart = pos + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > bytes.length) break;
    const entryName = decoder.decode(bytes.subarray(nameStart, nameEnd)).replace(/\\/g, "/");
    pos = nameEnd + extraLen + commentLen;
    if (entryName.toLowerCase() !== targetPathLower) continue;
    if (lfhOffset + 30 > bytes.length || readUint32LE(view, lfhOffset) !== LFH_SIG) {
      throw new Error(".docx \u6587\u4EF6\u5934\u635F\u574F\uFF0C\u65E0\u6CD5\u5B9A\u4F4D\u6B63\u6587\u5185\u5BB9\u3002");
    }
    const lfhNameLen = readUint16LE(view, lfhOffset + 26);
    const lfhExtraLen = readUint16LE(view, lfhOffset + 28);
    const dataStart = lfhOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.length) {
      throw new Error(".docx \u6B63\u6587\u6570\u636E\u4E0D\u5B8C\u6574\uFF0C\u6587\u4EF6\u53EF\u80FD\u672A\u4E0B\u8F7D\u5B8C\u6210\u3002");
    }
    const rawData = bytes.subarray(dataStart, dataEnd);
    if (method === 0) return rawData;
    if (method === 8) return await inflateRaw(rawData);
    throw new Error(`.docx \u4F7F\u7528\u4E86\u4E0D\u652F\u6301\u7684 ZIP \u538B\u7F29\u65B9\u5F0F\uFF08method=${method}\uFF09\u3002`);
  }
  return null;
}
function localName(node) {
  return (node.localName || node.nodeName.split(":").pop() || "").toLowerCase();
}
function extractParagraphText(pEl) {
  const parts = [];
  const walk = (node) => {
    if (node.nodeType !== 1) return;
    const el = node;
    const tag = localName(el);
    if (tag === "t" || tag === "instrtext") {
      if (el.textContent) parts.push(el.textContent);
      return;
    }
    if (tag === "tab") {
      parts.push("	");
      return;
    }
    if (tag === "br" || tag === "cr") {
      parts.push("\n");
      return;
    }
    if (tag === "del" || tag === "ppr" || tag === "rpr") return;
    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i]);
    }
  };
  walk(pEl);
  return parts.join("").replace(/[ \t]+\n/g, "\n").trimEnd();
}
function extractTableLines(tblEl) {
  const lines = [];
  for (let i = 0; i < tblEl.childNodes.length; i++) {
    const rowNode = tblEl.childNodes[i];
    if (rowNode.nodeType !== 1 || localName(rowNode) !== "tr") continue;
    const rowEl = rowNode;
    const cells = [];
    for (let j = 0; j < rowEl.childNodes.length; j++) {
      const cellNode = rowEl.childNodes[j];
      if (cellNode.nodeType !== 1 || localName(cellNode) !== "tc") continue;
      const cellEl = cellNode;
      const cellParas = [];
      for (let k = 0; k < cellEl.childNodes.length; k++) {
        const child = cellEl.childNodes[k];
        if (child.nodeType !== 1) continue;
        const childTag = localName(child);
        if (childTag === "p") {
          const txt = extractParagraphText(child).trim();
          if (txt) cellParas.push(txt);
        } else if (childTag === "tbl") {
          cellParas.push(...extractTableLines(child));
        }
      }
      const joined = cellParas.join(" / ").trim();
      if (joined) cells.push(joined);
    }
    if (cells.length > 0) {
      lines.push(cells.join(" | "));
    }
  }
  return lines;
}
function extractTextFromDocumentXml(xmlText) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) {
    throw new Error(".docx \u6B63\u6587 XML \u89E3\u6790\u5931\u8D25\uFF0C\u8BF7\u786E\u8BA4\u6587\u4EF6\u662F\u6807\u51C6 Word (.docx) \u6587\u6863\u3002");
  }
  let bodyEl = null;
  const all = doc.getElementsByTagName("*");
  for (let i = 0; i < all.length; i++) {
    if (localName(all[i]) === "body") {
      bodyEl = all[i];
      break;
    }
  }
  const root = bodyEl || doc.documentElement;
  if (!root) return "";
  const lines = [];
  for (let i = 0; i < root.childNodes.length; i++) {
    const child = root.childNodes[i];
    if (child.nodeType !== 1) continue;
    const el = child;
    const tag = localName(el);
    if (tag === "p") {
      lines.push(extractParagraphText(el));
    } else if (tag === "tbl") {
      lines.push(...extractTableLines(el));
    } else if (tag === "sdt") {
      const nested = el.getElementsByTagName("*");
      for (let j = 0; j < nested.length; j++) {
        if (localName(nested[j]) === "p") {
          lines.push(extractParagraphText(nested[j]));
        }
      }
    }
  }
  return lines.join("\n").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function cleanDocxTitle(fileName) {
  let base = fileName.replace(/\.[^.]+$/, "").trim();
  base = base.replace(/^chat_file_[a-z0-9]+_/i, "").trim();
  return base.slice(0, 32) || "\u672A\u547D\u540D\u6587\u6E38";
}
async function extractTextFromDocxFile(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length < 4 || bytes[0] !== 80 || bytes[1] !== 75) {
    throw new Error("\u8FD9\u4E0D\u662F\u6709\u6548\u7684 .docx Word \u6587\u6863\uFF08\u5982\u679C\u662F\u65E7\u7248 .doc\uFF0C\u8BF7\u53E6\u5B58\u4E3A .docx \u6216\u590D\u5236\u6587\u672C\u7C98\u8D34\uFF09\u3002");
  }
  const xmlBytes = await extractZipEntryBytes(bytes, "word/document.xml");
  if (!xmlBytes || xmlBytes.length === 0) {
    throw new Error("\u672A\u5728 .docx \u4E2D\u627E\u5230\u6B63\u6587 word/document.xml\uFF0C\u8BF7\u786E\u8BA4\u6587\u4EF6\u5B8C\u6574\u540E\u91CD\u8BD5\u3002");
  }
  const xmlText = new TextDecoder("utf-8").decode(xmlBytes);
  const extracted = extractTextFromDocumentXml(xmlText);
  if (!extracted) {
    throw new Error(".docx \u6587\u6863\u6B63\u6587\u4E3A\u7A7A\uFF0C\u8BF7\u786E\u8BA4\u6587\u6863\u4E2D\u5305\u542B\u6587\u5B57\u6E38\u620F\u8BBE\u5B9A\u6216\u6307\u4EE4\u3002");
  }
  return extracted;
}

// ../card2game/src/lib/pngCardParser.ts
var PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
function readUint32BE(bytes, offset) {
  return (bytes[offset] << 24 | bytes[offset + 1] << 16 | bytes[offset + 2] << 8 | bytes[offset + 3]) >>> 0;
}
var latin1Decoder = new TextDecoder("latin1");
function decodeLatin1(bytes) {
  return latin1Decoder.decode(bytes);
}
function decodeBase64ToUtf8(b64) {
  let cleaned = /\s/.test(b64) ? b64.replace(/\s+/g, "") : b64;
  if (cleaned.includes("-") || cleaned.includes("_")) {
    cleaned = cleaned.replace(/[-_]/g, (ch) => ch === "-" ? "+" : "/");
  }
  let end = cleaned.length;
  while (end > 0 && cleaned.charCodeAt(end - 1) === 61) end--;
  if (end !== cleaned.length) cleaned = cleaned.slice(0, end);
  const remainder = cleaned.length % 4;
  if (remainder === 1) throw new Error("\u89D2\u8272\u5361 Base64 \u6570\u636E\u65E0\u6548\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20");
  if (remainder === 2) cleaned += "==";
  else if (remainder === 3) cleaned += "=";
  const native = Uint8Array;
  if (typeof native.fromBase64 === "function") {
    return new TextDecoder("utf-8").decode(native.fromBase64(cleaned));
  }
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8").decode(bytes);
}
async function inflateZlib(compressed) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("\u5F53\u524D\u6D4F\u89C8\u5668\u4E0D\u652F\u6301\u538B\u7F29\u7684 iTXt / zTXt PNG \u5757\u89E3\u538B");
  }
  const safeCopy = new Uint8Array(compressed.byteLength);
  safeCopy.set(compressed);
  const deadline = Date.now() + 5e3;
  let lastError;
  for (const format of ["deflate", "deflate-raw"]) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const limit = format === "deflate" ? Math.min(remaining, 3e3) : remaining;
    let reader;
    let timer;
    try {
      const stream = new Blob([safeCopy]).stream().pipeThrough(new DecompressionStream(format));
      reader = stream.getReader();
      const current = reader;
      const readAll = async () => {
        const chunks = [];
        let total = 0;
        while (true) {
          const { done, value } = await current.read();
          if (done) break;
          if (value) {
            total += value.byteLength;
            if (total > 64 * 1024 * 1024) throw new Error("PNG \u89D2\u8272\u5361\u89E3\u538B\u540E\u7684\u5185\u5BB9\u8FC7\u5927");
            chunks.push(value);
          }
        }
        const out = new Uint8Array(total);
        let pos = 0;
        for (const chunk of chunks) {
          out.set(chunk, pos);
          pos += chunk.byteLength;
        }
        return out;
      };
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("PNG \u89D2\u8272\u5361\u89E3\u538B\u8D85\u65F6\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20")), limit);
      });
      return await Promise.race([readAll(), timeout]);
    } catch (err) {
      lastError = err;
      if (reader) void reader.cancel().catch(() => {
      });
    } finally {
      if (timer !== void 0) clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("PNG \u89D2\u8272\u5361\u89E3\u538B\u5931\u8D25");
}
function stripBom(text) {
  return text.replace(/^[\s\uFEFF]+/, "");
}
function parseCardJson(text) {
  return JSON.parse(stripBom(text));
}
function decodeUtf8OrLatin1(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return decodeLatin1(bytes);
  }
}
function decodeCardPayload(payload, keyword) {
  const trimmed = stripBom(payload).replace(/[\s\u0000]+$/, "").trim();
  if (!trimmed) {
    throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E\u4E3A\u7A7A\uFF0C\u8BF7\u4ECE SillyTavern \u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
  }
  let decoded = trimmed;
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    try {
      decoded = decodeBase64ToUtf8(trimmed);
    } catch {
      throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E Base64 \u89E3\u7801\u5931\u8D25\uFF0C\u6587\u4EF6\u53EF\u80FD\u5DF2\u635F\u574F\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
    }
  }
  let parsed;
  try {
    parsed = parseCardJson(decoded);
  } catch {
    throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E\u4E0D\u662F\u6709\u6548\u7684 JSON\uFF0C\u5185\u5BB9\u53EF\u80FD\u5DF2\u635F\u574F\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E\u4E0D\u662F\u6709\u6548\u7684 JSON \u5BF9\u8C61\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
  }
  return parsed;
}
async function extractCharaJsonFromPngBuffer(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 8) return null;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  }
  let offset = 8;
  const candidates2 = [];
  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = decodeLatin1(bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) {
      if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
        const partial = bytes.subarray(dataStart, Math.min(bytes.length, dataStart + 80));
        const nul = partial.indexOf(0);
        const keyword = nul > 0 ? decodeLatin1(partial.subarray(0, nul)).trim().toLowerCase() : "";
        if (keyword === "chara" || keyword === "ccv3") {
          candidates2.push({
            keyword,
            known: true,
            error: new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E\u4E0D\u5B8C\u6574\uFF0C\u6587\u4EF6\u53EF\u80FD\u672A\u4E0B\u8F7D\u5B8C\u6574\uFF0C\u8BF7\u91CD\u65B0\u4E0B\u8F7D\u6216\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`)
          });
        }
      }
      break;
    }
    if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
      const chunk = bytes.subarray(dataStart, dataEnd);
      const nul1 = chunk.indexOf(0);
      const key = nul1 > 0 ? decodeLatin1(chunk.subarray(0, nul1)).trim().toLowerCase() : "";
      if (nul1 > 0) {
        const keyword = key;
        const known = key === "chara" || key === "ccv3";
        try {
          let payload;
          if (type === "tEXt") {
            payload = decodeUtf8OrLatin1(chunk.subarray(nul1 + 1));
          } else if (type === "zTXt") {
            if (nul1 + 2 >= chunk.length) {
              throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u538B\u7F29\u5143\u6570\u636E\u4E0D\u5B8C\u6574\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
            }
            if (chunk[nul1 + 1] !== 0) {
              throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E\u4F7F\u7528\u4E86\u4E0D\u652F\u6301\u7684\u538B\u7F29\u65B9\u5F0F\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
            }
            try {
              payload = decodeUtf8OrLatin1(await inflateZlib(chunk.subarray(nul1 + 2)));
            } catch (e) {
              const reason = e instanceof Error && /[\u4e00-\u9fff]/.test(e.message) ? `\uFF08${e.message}\uFF09` : "";
              throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u538B\u7F29\u5143\u6570\u636E\u89E3\u538B\u5931\u8D25${reason}\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
            }
          } else {
            if (nul1 + 3 >= chunk.length) {
              throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E\u4E0D\u5B8C\u6574\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
            }
            const compressionFlag = chunk[nul1 + 1];
            const nul2 = chunk.indexOf(0, nul1 + 3);
            const nul3 = nul2 >= 0 ? chunk.indexOf(0, nul2 + 1) : -1;
            if (nul3 < 0) {
              throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E\u4E0D\u5B8C\u6574\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
            }
            const textBytes = chunk.subarray(nul3 + 1);
            if (compressionFlag === 1) {
              if (chunk[nul1 + 2] !== 0) {
                throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E\u4F7F\u7528\u4E86\u4E0D\u652F\u6301\u7684\u538B\u7F29\u65B9\u5F0F\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
              }
              try {
                payload = new TextDecoder("utf-8").decode(await inflateZlib(textBytes));
              } catch {
                throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u538B\u7F29\u5143\u6570\u636E\u89E3\u538B\u5931\u8D25\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
              }
            } else if (compressionFlag === 0) {
              payload = new TextDecoder("utf-8").decode(textBytes);
            } else {
              throw new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E\u538B\u7F29\u6807\u8BB0\u65E0\u6548\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`);
            }
          }
          candidates2.push({ keyword, known, payload });
        } catch (e) {
          if (!known) continue;
          candidates2.push({
            keyword,
            known,
            error: e instanceof Error ? e : new Error(`PNG \u89D2\u8272\u5361\u7684 ${keyword} \u5143\u6570\u636E\u8BFB\u53D6\u5931\u8D25\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002`)
          });
        }
      }
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }
  if (candidates2.length === 0) return null;
  const ordered = [
    ...candidates2.filter((c) => c.known && c.keyword === "ccv3").reverse(),
    ...candidates2.filter((c) => c.known && c.keyword === "chara").reverse()
  ];
  const errors = [];
  for (const candidate of ordered) {
    try {
      if (candidate.error) throw candidate.error;
      return decodeCardPayload(candidate.payload ?? "", candidate.keyword);
    } catch (e) {
      const message = e instanceof Error ? e.message : "PNG \u89D2\u8272\u5361\u5143\u6570\u636E\u8BFB\u53D6\u5931\u8D25\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u51FA\u540E\u4E0A\u4F20\u3002";
      if (!errors.includes(message)) errors.push(message);
    }
  }
  if (ordered.length > 0) throw new Error(errors.join(" "));
  for (const candidate of [...candidates2.filter((c) => !c.known)].reverse()) {
    if (candidate.error || !candidate.payload) continue;
    const obj = tryParseCardPayload(candidate.payload);
    if (obj && looksLikeCharacterCard(obj)) return obj;
  }
  return null;
}
function tryParseCardPayload(payload) {
  const trimmed = stripBom(payload).replace(/[\s\u0000]+$/, "").trim();
  if (!trimmed) return null;
  const attempts = [trimmed];
  if (!trimmed.startsWith("{")) {
    try {
      attempts.push(decodeBase64ToUtf8(trimmed));
    } catch {
    }
  }
  for (const text of attempts) {
    try {
      const parsed = parseCardJson(text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {
    }
  }
  return null;
}
function looksLikeCharacterCard(obj) {
  const data = obj.data && typeof obj.data === "object" && !Array.isArray(obj.data) ? obj.data : obj;
  const keys = ["name", "char_name", "description", "char_persona", "first_mes", "char_greeting", "personality", "scenario"];
  const hits = keys.filter((k) => typeof data[k] === "string" && data[k].trim()).length;
  return hits >= 2 || typeof obj.spec === "string" && /chara_card/i.test(obj.spec);
}
function asString(v) {
  return typeof v === "string" ? v.trim() : "";
}
function loreList(book) {
  if (!book || typeof book !== "object") return [];
  const entries = book.entries;
  if (!entries || typeof entries !== "object") return [];
  const list = Array.isArray(entries) ? entries : Object.values(entries);
  return list.filter((e) => Boolean(e) && typeof e === "object");
}
function extractLoreEntries(cardData) {
  const books = [cardData.character_book, cardData.lorebook, cardData.world_book];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const book of books) {
    for (const entry of loreList(book)) {
      if (entry.enabled === false || entry.disable === true) continue;
      const content = asString(entry.content);
      const title = asString(entry.comment || entry.name);
      const keys = Array.isArray(entry.keys) ? entry.keys.map((k) => String(k)).filter(Boolean) : Array.isArray(entry.key) ? entry.key.map((k) => String(k)).filter(Boolean) : [];
      const head = [title, keys.length ? `\u5173\u952E\u8BCD\uFF1A${keys.join("\u3001")}` : ""].filter(Boolean).join(" \xB7 ");
      const text = [head, content].filter(Boolean).join("\n") || asString(entry.comment || entry.name);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      out.push(text);
    }
  }
  return out;
}
function stringList(v) {
  return Array.isArray(v) ? v.map((x) => typeof x === "string" ? x.trim() : "").filter(Boolean) : [];
}
function normalizeCardObject(obj, sourceKind, portraitDataUrl) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new Error("\u89D2\u8272\u5361\u5185\u5BB9\u4E0D\u662F\u6709\u6548\u7684 JSON \u5BF9\u8C61");
  }
  if (obj && typeof obj === "object" && "snapshot" in obj && obj.snapshot && typeof obj.snapshot === "object" && "locations" in obj.snapshot) {
    const pkg = obj.snapshot;
    return {
      name: pkg.characterName || pkg.title,
      description: pkg.worldSummary || "",
      personality: pkg.speechStyle || "",
      scenario: pkg.currentNarration || "",
      firstMes: pkg.currentSpeech || "",
      mesExample: "",
      loreEntries: [],
      tags: [],
      portraitDataUrl: pkg.portraitUrl || portraitDataUrl,
      sourceKind,
      rawGamePackage: pkg
    };
  }
  if (obj && typeof obj === "object" && "locations" in obj && "stats" in obj && "currentSpeech" in obj) {
    const pkg = obj;
    return {
      name: pkg.characterName || pkg.title,
      description: pkg.worldSummary || "",
      personality: pkg.speechStyle || "",
      scenario: pkg.currentNarration || "",
      firstMes: pkg.currentSpeech || "",
      mesExample: "",
      loreEntries: [],
      tags: [],
      portraitDataUrl: pkg.portraitUrl || portraitDataUrl,
      sourceKind,
      rawGamePackage: pkg
    };
  }
  const data = obj.data && typeof obj.data === "object" && !Array.isArray(obj.data) ? obj.data : obj;
  const rawTags = Array.isArray(data.tags) ? data.tags.map((t) => String(t)).filter(Boolean) : [];
  const normDesc = asString(data.description || data.char_persona || "");
  const normPers = asString(data.personality || "");
  const normScen = asString(data.scenario || data.world_scenario || "");
  const normFirst = asString(data.first_mes || data.char_greeting || "");
  const normSys = asString(data.system_prompt);
  const normLore = extractLoreEntries(data);
  const totalCardChars = normDesc.length + normPers.length + normScen.length + normFirst.length + normSys.length + normLore.reduce((sum, e) => sum + e.length, 0);
  if (totalCardChars > 12e4) {
    throw new Error(
      `\u89D2\u8272\u5361\u5185\u5BB9\u8FC7\u957F\uFF08\u5F53\u524D\u7EA6 ${totalCardChars.toLocaleString()} \u5B57\uFF0C\u4E0A\u9650 120,000 \u5B57\uFF09\uFF0C\u6682\u4E0D\u652F\u6301\u6574\u672C\u5C0F\u8BF4\u7EA7\u8D85\u957F\u8BBE\u5B9A\u76F4\u63A5\u5BFC\u5165\u3002\u8BF7\u7CBE\u7B80\u4E16\u754C\u4E66\u6216\u622A\u53D6\u6838\u5FC3\u7AE0\u8282\u540E\u518D\u4E0A\u4F20\u3002`
    );
  }
  return {
    name: asString(data.name || data.char_name || "\u672A\u547D\u540D\u89D2\u8272"),
    description: normDesc,
    personality: normPers,
    scenario: normScen,
    firstMes: normFirst,
    mesExample: asString(data.mes_example || data.example_dialogue || ""),
    loreEntries: normLore,
    tags: rawTags,
    portraitDataUrl,
    sourceKind,
    systemPrompt: normSys,
    postHistoryInstructions: asString(data.post_history_instructions),
    creatorNotes: asString(data.creator_notes || data.creatorcomment),
    alternateGreetings: stringList(data.alternate_greetings)
  };
}

// ../card2game/src/lib/pixverseIdle.ts
var PixverseQuotaError = class extends Error {
  constructor(message = "\u4F5C\u8005\u8BF7\u5BA2 PixVerse \u989D\u5EA6\u5DF2\u7528\u5B8C") {
    super(message);
    this.name = "PixverseQuotaError";
  }
};
var BlankPortraitError = class extends Error {
  constructor(message = "\u63D0\u53D6\u5230\u7684\u7ACB\u7ED8\u4E3A\u7A7A\u767D\u6216\u7EAF\u9ED1\u5E27\uFF0C\u5DF2\u963B\u6B62\u53D1\u9001\u7ED9 PixVerse") {
    super(message);
    this.name = "BlankPortraitError";
  }
};
var activeJobs = /* @__PURE__ */ new Map();
var activeComicPanelJobs = /* @__PURE__ */ new Map();
var activeBackdropJobs = /* @__PURE__ */ new Map();
var activeFusionJobs = /* @__PURE__ */ new Map();
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function buildIdleLoopPrompt(_game) {
  return [
    "Keep the exact same 2D anime / semi-realistic illustration art style, colors, lighting, framing, and composition from the reference image.",
    "Do NOT change into photorealistic or Western live-action style. Do NOT change faces, gender, hair, outfit, or background.",
    "Static locked-off tripod camera, zero zoom, zero pan, zero walking toward camera.",
    "Subtle seamless living idle loop: gentle ambient light shimmer, soft dust motes or breeze swaying hair/curtains/foliage, calm natural breathing and occasional gentle blink if a character is present.",
    "Start and end on the exact identical reference frame for a seamless loop."
  ].join(" ");
}
function assertNonBlankCanvas(ctx, width, height) {
  const sampleW = Math.min(64, width);
  const sampleH = Math.min(64, height);
  const tmp = document.createElement("canvas");
  tmp.width = sampleW;
  tmp.height = sampleH;
  const tctx = tmp.getContext("2d");
  if (!tctx) return;
  tctx.drawImage(ctx.canvas, 0, 0, width, height, 0, 0, sampleW, sampleH);
  const data = tctx.getImageData(0, 0, sampleW, sampleH).data;
  let minLuma = 255;
  let maxLuma = 0;
  let sumLuma = 0;
  const count = sampleW * sampleH;
  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (luma < minLuma) minLuma = luma;
    if (luma > maxLuma) maxLuma = luma;
    sumLuma += luma;
  }
  const avgLuma = sumLuma / count;
  if (avgLuma < 4 || maxLuma - minLuma < 8) {
    throw new BlankPortraitError("\u63D0\u53D6\u5230\u7684\u753B\u9762\u4E3A\u7A7A\u767D\u6216\u7EAF\u9ED1\u5E27\uFF0C\u5DF2\u963B\u6B62\u7EE7\u7EED\u5904\u7406");
  }
}
async function portraitToJpegBase64(src) {
  if (!src) throw new Error("\u7F3A\u5C11\u89D2\u8272\u7ACB\u7ED8\uFF0C\u65E0\u6CD5\u751F\u6210\u52A8\u6001\u5FAA\u73AF");
  const img = new Image();
  if (/^https?:/i.test(src)) img.crossOrigin = "anonymous";
  await new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("\u7ACB\u7ED8\u52A0\u8F7D\u8D85\u65F6")), 12e3);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve();
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("\u7ACB\u7ED8\u8BFB\u53D6\u5931\u8D25"));
    };
    img.src = src;
  });
  if (typeof img.decode === "function") {
    await img.decode().catch(() => {
    });
  }
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (!naturalW || !naturalH) throw new Error("\u7ACB\u7ED8\u5C3A\u5BF8\u65E0\u6548");
  const maxSide = 1080;
  let w = naturalW;
  let h = naturalH;
  if (w > maxSide || h > maxSide) {
    const scale = maxSide / Math.max(w, h);
    w = Math.max(64, Math.round(w * scale));
    h = Math.max(64, Math.round(h * scale));
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas \u4E0D\u53EF\u7528");
  ctx.fillStyle = "#0e0c0a";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  assertNonBlankCanvas(ctx, w, h);
  const jpegUrl = canvas.toDataURL("image/jpeg", 0.9);
  const comma = jpegUrl.indexOf(",");
  if (comma < 0) throw new Error("\u7ACB\u7ED8\u7F16\u7801\u5931\u8D25");
  return jpegUrl.slice(comma + 1);
}
async function rehostPixverseUrlToR2(mediaUrl, apiConfig, gameId, filename = "pixverse-loop.mp4") {
  const base = apiConfig.sponsorProxyUrl.replace(/\/+$/, "");
  if (!base || !mediaUrl) return mediaUrl;
  try {
    const resp = await fetch(`${base}/api/assets/import-url`, {
      method: "POST",
      headers: sponsorHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ url: mediaUrl, gameId, filename })
    });
    if (!resp.ok) return mediaUrl;
    const data = await resp.json().catch(() => ({}));
    return data.url || mediaUrl;
  } catch {
    return mediaUrl;
  }
}
async function uploadImageBlobToR2(blob, filename, apiConfig, gameId) {
  const base = apiConfig.sponsorProxyUrl.replace(/\/+$/, "");
  if (!base) throw new Error("\u672A\u914D\u7F6E R2 \u7D20\u6750\u6258\u7BA1\u4EE3\u7406");
  const resp = await fetch(`${base}/api/assets`, {
    method: "POST",
    headers: sponsorHeaders({
      "Content-Type": blob.type || "image/jpeg",
      "X-Filename": encodeURIComponent(filename),
      ...gameId ? { "X-Game-Id": gameId } : {}
    }),
    body: blob
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`\u7D20\u6750\u4E0A\u4F20\u5931\u8D25\uFF08${resp.status}\uFF09${errText ? "\uFF1A" + errText.slice(0, 100) : ""}`);
  }
  const data = await resp.json().catch(() => ({}));
  if (!data.url) throw new Error("\u7D20\u6750\u4E0A\u4F20\u672A\u8FD4\u56DE URL");
  return data.url;
}
function scoreFrameSharpness(ctx, w, h) {
  const probeW = Math.min(240, w);
  const probeH = Math.max(64, Math.round(h / Math.max(1, w) * probeW));
  const tmp = document.createElement("canvas");
  tmp.width = probeW;
  tmp.height = probeH;
  const tctx = tmp.getContext("2d");
  if (!tctx) return 0;
  tctx.drawImage(ctx.canvas, 0, 0, probeW, probeH);
  const { data } = tctx.getImageData(0, 0, probeW, probeH);
  const x0 = Math.max(1, Math.floor(probeW * 0.2));
  const x1 = Math.min(probeW - 2, Math.floor(probeW * 0.8));
  const y0 = Math.max(1, Math.floor(probeH * 0.12));
  const y1 = Math.min(probeH - 2, Math.floor(probeH * 0.62));
  const lumaAt = (x, y) => {
    const idx = (y * probeW + x) * 4;
    return data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
  };
  let lapSum = 0;
  let count = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const c = lumaAt(x, y);
      const lap = Math.abs(
        4 * c - lumaAt(x - 1, y) - lumaAt(x + 1, y) - lumaAt(x, y - 1) - lumaAt(x, y + 1)
      );
      lapSum += lap;
      count++;
    }
  }
  return count > 0 ? lapSum / count : 0;
}
function waitTwoAnimationFrames() {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}
async function extractCrispFrameFromVideoUrl(videoUrl, opts) {
  if (typeof document === "undefined") return __c2gNodeFrame(videoUrl, opts);
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  await new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("\u8BFB\u53D6\u4E3B\u89C6\u89C9\u89C6\u9891\u5E27\u8D85\u65F6")), 2e4);
    const done = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const fail = () => {
      window.clearTimeout(timer);
      reject(new Error("\u65E0\u6CD5\u89E3\u7801\u4E3B\u89C6\u89C9\u89C6\u9891"));
    };
    video.onloadeddata = done;
    video.onerror = fail;
    video.src = videoUrl;
    video.load();
  });
  const dur = Number.isFinite(video.duration) && video.duration > 0.15 ? video.duration : 1;
  const fractions = opts?.preferSettled === false ? [0.25, 0.5, 0.75] : [0.45, 0.65, 0.82, 0.94];
  const candidates2 = fractions.map((f) => Math.min(Math.max(0.08, dur - 0.04), Math.max(0.08, dur * f)));
  const vw = video.videoWidth || 720;
  const vh = video.videoHeight || 1280;
  const maxSide = 1080;
  let w = vw;
  let h = vh;
  if (w > maxSide || h > maxSide) {
    const scale = maxSide / Math.max(w, h);
    w = Math.max(64, Math.round(w * scale));
    h = Math.max(64, Math.round(h * scale));
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas \u4E0D\u53EF\u7528");
  const bestCanvas = document.createElement("canvas");
  bestCanvas.width = w;
  bestCanvas.height = h;
  const bestCtx = bestCanvas.getContext("2d");
  if (!bestCtx) throw new Error("Canvas \u4E0D\u53EF\u7528");
  let bestScore = -1;
  let lastError = null;
  for (const targetTime of candidates2) {
    await new Promise((resolve) => {
      const timer = window.setTimeout(() => resolve(), 2500);
      video.onseeked = () => {
        window.clearTimeout(timer);
        resolve();
      };
      try {
        video.currentTime = targetTime;
      } catch {
        window.clearTimeout(timer);
        resolve();
      }
    });
    await waitTwoAnimationFrames();
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(video, 0, 0, w, h);
    try {
      assertNonBlankCanvas(ctx, w, h);
      const score = scoreFrameSharpness(ctx, w, h);
      if (score > bestScore) {
        bestScore = score;
        bestCtx.clearRect(0, 0, w, h);
        bestCtx.drawImage(canvas, 0, 0);
      }
    } catch (err) {
      lastError = err;
    }
  }
  video.removeAttribute("src");
  video.load();
  if (bestScore < 0) {
    throw lastError instanceof Error ? lastError : new Error("\u672A\u80FD\u63D0\u53D6\u5230\u6E05\u6670\u7684\u4E3B\u89C6\u89C9\u5E27");
  }
  return await new Promise((resolve, reject) => {
    bestCanvas.toBlob(
      (b) => b ? resolve(b) : reject(new Error("\u4E3B\u89C6\u89C9\u56FE\u7247\u7F16\u7801\u5931\u8D25")),
      "image/jpeg",
      0.92
    );
  });
}
async function pollPixverseVideo(base, videoId, maxWaitMs = 15e4) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    await sleep(3e3);
    const poll = await fetch(`${base}/api/pixverse/status/${encodeURIComponent(videoId)}`, {
      method: "GET",
      headers: sponsorHeaders()
    });
    if (!poll.ok) continue;
    const statusData = await poll.json().catch(() => ({}));
    const code = statusData.status ?? statusData.Resp?.status;
    const url = statusData.video_url || statusData.Resp?.url || "";
    if (code === 1 && url) {
      return url;
    }
    if (code === 7 || code === 8) {
      throw new Error(code === 7 ? "\u753B\u9762\u672A\u901A\u8FC7 PixVerse \u5185\u5BB9\u5BA1\u6838\uFF0C\u8BF7\u5FAE\u8C03\u753B\u9762\u63D0\u793A\u8BCD\u540E\u91CD\u8BD5" : "PixVerse \u6E32\u67D3\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5");
    }
  }
  throw new Error("PixVerse \u751F\u6210\u8D85\u65F6\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
}
function runIdleLoopJob(game, apiConfig, opts) {
  const jobKey = `${game.id}::${opts?.jobTag || ""}::${(opts?.sourceImageUrl || game.stageCompositeUrl || game.portraitUrl || "").slice(-48)}`;
  if (!opts?.force) {
    const existing = activeJobs.get(jobKey);
    if (existing) return existing;
  }
  const promise = (async () => {
    const base = apiConfig.sponsorProxyUrl.replace(/\/+$/, "");
    if (!base) throw new Error("\u672A\u914D\u7F6E PixVerse \u4EE3\u7406\u5730\u5740");
    const sourceImg = opts?.sourceImageUrl || game.stageCompositeUrl || game.portraitUrl;
    if (!sourceImg) throw new Error("\u5F53\u524D\u4F5C\u54C1\u6CA1\u6709\u53EF\u7528\u7684\u52A8\u6001\u5FAA\u73AF\u6E90\u56FE");
    const isHttpPortrait = /^https?:\/\//i.test(sourceImg);
    let imagePayload;
    try {
      const imageBase64 = await portraitToJpegBase64(sourceImg);
      imagePayload = { image_base64: imageBase64 };
    } catch (err) {
      if (err instanceof BlankPortraitError) {
        throw err;
      }
      if (isHttpPortrait) {
        imagePayload = { image_url: sourceImg };
      } else {
        throw err instanceof Error ? err : new Error("\u7ACB\u7ED8\u7F16\u7801\u5931\u8D25");
      }
    }
    const resp = await fetch(`${base}/api/pixverse`, {
      method: "POST",
      headers: sponsorHeaders({
        "Content-Type": "application/json",
        "X-C2G-Source": "web-idle",
        "X-C2G-Game-Id": game.id
      }),
      body: JSON.stringify({
        ...imagePayload,
        mode: "loop",
        loop: true,
        prompt: buildIdleLoopPrompt(game),
        model: "v6",
        duration: 5,
        quality: "540p",
        source: "web-idle",
        gameId: game.id
      })
    });
    await inspectSponsorResponse(resp);
    if (resp.status === 402) throw new PixverseQuotaError();
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`PixVerse \u8BF7\u6C42\u5931\u8D25\uFF08${resp.status}\uFF09${errText ? "\uFF1A" + errText.slice(0, 120) : ""}`);
    }
    const submitted = await resp.json();
    if (submitted.ErrCode && submitted.ErrCode !== 0) {
      throw new Error(submitted.ErrMsg || `PixVerse \u8FD4\u56DE\u9519\u8BEF\u7801 ${submitted.ErrCode}`);
    }
    const videoId = String(submitted.Resp?.video_id ?? submitted.video_id ?? "").trim();
    if (!videoId) throw new Error("PixVerse \u672A\u8FD4\u56DE video_id");
    const rawVideoUrl = await pollPixverseVideo(base, videoId, 15e4);
    return await rehostPixverseUrlToR2(rawVideoUrl, apiConfig, game.id, "idle-loop.mp4");
  })().finally(() => {
    activeJobs.delete(jobKey);
  });
  activeJobs.set(jobKey, promise);
  return promise;
}
function locationWantsEmptyBackdrop(game) {
  return game.sourceKind === "png" && Boolean(game.portraitUrl);
}
function buildLocationScenePrompt(loc, game) {
  const styleAnchor = (game.visualPrompt || "").trim();
  const own = (loc.visualPrompt || "").trim();
  const desc = [loc.name, loc.description, loc.atmosphere].filter(Boolean).join(", ");
  const who = game.characterName && game.characterName !== "\u65C1\u767D" ? game.characterName : "";
  return [
    own.length >= 16 ? own : `Vertical 9:16 cinematic scene illustration of "${desc || "story scene"}" from "${game.title}".`,
    styleAnchor ? `Keep exactly the same era, art style, color palette and rendering as this key visual: ${styleAnchor}` : "",
    who ? `If a person appears, it is ${who}, consistent with the story.` : "Show the place itself with lived-in atmospheric detail; any figures are small and part of the environment.",
    "High-craft 2D anime / semi-realistic painterly illustration, locked static tripod camera, rich authentic era and cultural details, cinematic lighting.",
    "Clearly depict THIS specific place so it is visually distinct from the other locations. Strictly NO text, NO subtitles, NO watermark, NO UI frames."
  ].filter(Boolean).join(" ").slice(0, 900);
}
function buildSceneBackdropPrompt(loc, game) {
  const base = (loc.backdropPrompt || "").trim();
  if (base.length >= 16) {
    return [
      base,
      "Vertical 9:16 2D anime / semi-realistic painterly background illustration.",
      "Strictly EMPTY environment with NO people, NO characters, NO portraits in the foreground.",
      "Locked static camera, warm cinematic lighting, rich authentic era and cultural details, NO text, NO watermark."
    ].join(" ").slice(0, 780);
  }
  const desc = [loc.name, loc.description, loc.atmosphere].filter(Boolean).join(", ");
  return [
    `Vertical 9:16 2D anime / semi-realistic painterly background illustration of "${desc || "story scene"}" for "${game.title}".`,
    "Strictly EMPTY scene background with NO people, NO characters, NO foreground figures.",
    "Authentic architectural and interior details, natural atmospheric lighting, locked static tripod camera, NO text, NO watermark."
  ].join(" ").slice(0, 780);
}
function generateSceneBackdrop(game, locIndex, apiConfig, customPrompt, opts) {
  const loc = game.locations?.[locIndex];
  if (!loc) return Promise.reject(new Error(`\u672A\u627E\u5230\u7B2C ${locIndex + 1} \u4E2A\u573A\u666F`));
  const illustrated = Boolean(opts?.illustrated);
  const effectivePrompt = (customPrompt ?? (illustrated ? loc.visualPrompt : loc.backdropPrompt) ?? "").trim();
  const key = `${game.id}::loc-${locIndex}::${effectivePrompt.slice(0, 60)}`;
  if (!opts?.force) {
    const existing = activeBackdropJobs.get(key);
    if (existing) return existing;
  }
  const promise = (async () => {
    const base = apiConfig.sponsorProxyUrl.replace(/\/+$/, "");
    if (!base) throw new Error("\u672A\u914D\u7F6E PixVerse \u4EE3\u7406\u5730\u5740");
    const fullPrompt = illustrated ? buildLocationScenePrompt({ ...loc, visualPrompt: effectivePrompt || loc.visualPrompt }, game) : buildSceneBackdropPrompt(
      { ...loc, backdropPrompt: effectivePrompt || loc.backdropPrompt },
      game
    );
    const resp = await fetch(`${base}/api/pixverse`, {
      method: "POST",
      headers: sponsorHeaders({
        "Content-Type": "application/json",
        "X-C2G-Source": "web-backdrop",
        "X-C2G-Game-Id": game.id
      }),
      body: JSON.stringify({
        mode: "t2v",
        kind: "image",
        model: "v6",
        duration: 1,
        quality: "720p",
        aspect_ratio: "9:16",
        prompt: fullPrompt,
        source: "web-backdrop",
        gameId: game.id
      })
    });
    await inspectSponsorResponse(resp);
    if (resp.status === 402) throw new PixverseQuotaError();
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`\u5F00\u573A\u573A\u666F\u80CC\u666F\u63D0\u4EA4\u5931\u8D25\uFF08${resp.status}\uFF09${errText ? "\uFF1A" + errText.slice(0, 120) : ""}`);
    }
    const submitted = await resp.json();
    if (submitted.ErrCode && submitted.ErrCode !== 0) {
      throw new Error(submitted.ErrMsg || `PixVerse \u8FD4\u56DE\u9519\u8BEF\u7801 ${submitted.ErrCode}`);
    }
    const videoId = String(submitted.Resp?.video_id ?? submitted.video_id ?? "").trim();
    if (!videoId) throw new Error("PixVerse \u672A\u8FD4\u56DE\u573A\u666F\u80CC\u666F\u4EFB\u52A1 ID");
    const rawVideoUrl = await pollPixverseVideo(base, videoId, 15e4);
    const r2VideoUrl = await rehostPixverseUrlToR2(
      rawVideoUrl,
      apiConfig,
      game.id,
      `scene-loc-${locIndex + 1}-seed.mp4`
    );
    const frameBlob = await extractCrispFrameFromVideoUrl(r2VideoUrl);
    const imageUrl = await uploadImageBlobToR2(
      frameBlob,
      `scene-loc-${locIndex + 1}.jpg`,
      apiConfig,
      game.id
    );
    return { imageUrl, backdropPrompt: effectivePrompt || fullPrompt };
  })().finally(() => {
    activeBackdropJobs.delete(key);
  });
  activeBackdropJobs.set(key, promise);
  return promise;
}
function fuseCharacterIntoScene(game, portraitUrl, backdropUrl, apiConfig, opts) {
  const key = `${game.id}::fusion::${backdropUrl.slice(-32)}`;
  if (!opts?.force) {
    const existing = activeFusionJobs.get(key);
    if (existing) return existing;
  }
  const promise = (async () => {
    const base = apiConfig.sponsorProxyUrl.replace(/\/+$/, "");
    if (!base) throw new Error("\u672A\u914D\u7F6E PixVerse \u4EE3\u7406\u5730\u5740");
    let subjectB64 = "";
    try {
      subjectB64 = await portraitToJpegBase64(portraitUrl);
    } catch (err) {
      if (err instanceof BlankPortraitError) throw err;
    }
    const bodyPayload = {
      mode: "fusion",
      kind: "image",
      model: "v6",
      duration: 2,
      quality: "720p",
      aspect_ratio: "9:16",
      prompt: [
        "Place @character cleanly inside @scene as the background.",
        "Keep the exact 2D anime face, exact eye color, expression, hair, and outfit of @character completely identical to the reference without altering eye color or facial features, completely removing the original background of @character so @character stands naturally inside @scene with matching environmental lighting.",
        "Sharp crisp 2D anime facial features with both eyes clearly drawn, clean nose and mouth, zero blur, zero melting, zero ghosting, zero distortion, crisp cel-shaded lineart.",
        "Centered waist-up visual-novel character framing, static locked-off tripod camera, zero zoom, zero pan, 2D anime semi-realistic illustration style, no text, no watermark."
      ].join(" "),
      source: "web-fusion",
      gameId: game.id,
      background_image_url: backdropUrl
    };
    if (subjectB64) {
      bodyPayload.subject_image_base64 = subjectB64;
    } else if (/^https?:\/\//i.test(portraitUrl)) {
      bodyPayload.subject_image_url = portraitUrl;
    } else {
      throw new BlankPortraitError("\u89D2\u8272\u7ACB\u7ED8\u65E0\u6CD5\u89E3\u7801\uFF0C\u5DF2\u963B\u6B62\u573A\u666F\u878D\u5408");
    }
    const resp = await fetch(`${base}/api/pixverse`, {
      method: "POST",
      headers: sponsorHeaders({
        "Content-Type": "application/json",
        "X-C2G-Source": "web-fusion",
        "X-C2G-Game-Id": game.id
      }),
      body: JSON.stringify(bodyPayload)
    });
    await inspectSponsorResponse(resp);
    if (resp.status === 402) throw new PixverseQuotaError();
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`\u89D2\u8272\u4E0E\u573A\u666F\u878D\u5408\u5931\u8D25\uFF08${resp.status}\uFF09${errText ? "\uFF1A" + errText.slice(0, 120) : ""}`);
    }
    const submitted = await resp.json();
    if (submitted.ErrCode && submitted.ErrCode !== 0) {
      throw new Error(submitted.ErrMsg || `PixVerse \u8FD4\u56DE\u9519\u8BEF\u7801 ${submitted.ErrCode}`);
    }
    const videoId = String(submitted.Resp?.video_id ?? submitted.video_id ?? "").trim();
    if (!videoId) throw new Error("PixVerse \u672A\u8FD4\u56DE\u573A\u666F\u878D\u5408\u4EFB\u52A1 ID");
    const rawVideoUrl = await pollPixverseVideo(base, videoId, 15e4);
    const r2VideoUrl = await rehostPixverseUrlToR2(rawVideoUrl, apiConfig, game.id, "stage-fusion-seed.mp4");
    const frameBlob = await extractCrispFrameFromVideoUrl(r2VideoUrl);
    return await uploadImageBlobToR2(frameBlob, "stage-composite.jpg", apiConfig, game.id);
  })().finally(() => {
    activeFusionJobs.delete(key);
  });
  activeFusionJobs.set(key, promise);
  return promise;
}
function buildComicPanelPrompt(panel, game, actIndex) {
  const base = (panel.visualPrompt || "").trim() || `4:3 cinematic 2D anime semi-realistic story scene illustration for "${game.title}": ${panel.title}. ${panel.caption}`;
  const shotHint = actIndex === 0 ? "Wide atmospheric establishing scene." : actIndex === 1 ? "Expressive medium narrative scene." : "Dramatic emotional story beat scene.";
  return [
    base,
    shotHint,
    "4:3 horizontal cinematic visual-novel storyboard illustration, high-craft 2D anime / semi-realistic painterly art style.",
    "Faithful environmental storytelling matching the specific act setting, characters, age, props, and mood; NOT a generic repeated character portrait mugshot.",
    "Locked static camera, crisp composition, rich lighting and depth.",
    "Strictly NO text, NO speech bubbles, NO subtitles, NO watermark, NO UI frames, NO Western live-action stock photo look."
  ].join(" ").slice(0, 780);
}
function applyComicPanelImageToGame(game, actIndex, imageUrl, visualPrompt) {
  if (!game.comicIntro || actIndex < 0 || actIndex >= game.comicIntro.length) return game;
  const nextComic = game.comicIntro.map(
    (panel, idx) => idx === actIndex ? {
      ...panel,
      image: imageUrl,
      imageGenerated: true,
      ...visualPrompt !== void 0 ? { visualPrompt } : {}
    } : panel
  );
  return {
    ...game,
    comicIntro: nextComic
  };
}
function generateComicPanelImage(game, actIndex, apiConfig, customPrompt, opts) {
  const panel = game.comicIntro?.[actIndex];
  if (!panel) return Promise.reject(new Error(`\u672A\u627E\u5230\u7B2C ${actIndex + 1} \u5E55\u6F2B\u753B\u6570\u636E`));
  const effectivePrompt = (customPrompt ?? panel.visualPrompt ?? "").trim();
  const key = `${game.id}::act-${actIndex}::${effectivePrompt.slice(0, 60)}`;
  if (!opts?.force) {
    const existing = activeComicPanelJobs.get(key);
    if (existing) return existing;
  }
  const promise = (async () => {
    const base = apiConfig.sponsorProxyUrl.replace(/\/+$/, "");
    if (!base) throw new Error("\u672A\u914D\u7F6E PixVerse \u4EE3\u7406\u5730\u5740");
    const fullPrompt = buildComicPanelPrompt(
      { ...panel, visualPrompt: effectivePrompt || panel.visualPrompt },
      game,
      actIndex
    );
    const resp = await fetch(`${base}/api/pixverse`, {
      method: "POST",
      headers: sponsorHeaders({
        "Content-Type": "application/json",
        "X-C2G-Source": "web-comic",
        "X-C2G-Game-Id": game.id
      }),
      body: JSON.stringify({
        mode: "t2v",
        kind: "image",
        model: "v6",
        duration: 1,
        quality: "720p",
        aspect_ratio: "4:3",
        prompt: fullPrompt,
        source: "web-comic",
        gameId: game.id
      })
    });
    await inspectSponsorResponse(resp);
    if (resp.status === 402) throw new PixverseQuotaError();
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`\u7B2C ${actIndex + 1} \u5E55\u573A\u666F\u63D0\u4EA4\u5931\u8D25\uFF08${resp.status}\uFF09${errText ? "\uFF1A" + errText.slice(0, 120) : ""}`);
    }
    const submitted = await resp.json();
    if (submitted.ErrCode && submitted.ErrCode !== 0) {
      throw new Error(submitted.ErrMsg || `PixVerse \u8FD4\u56DE\u9519\u8BEF\u7801 ${submitted.ErrCode}`);
    }
    const videoId = String(submitted.Resp?.video_id ?? submitted.video_id ?? "").trim();
    if (!videoId) throw new Error("PixVerse \u672A\u8FD4\u56DE\u5206\u5E55\u4EFB\u52A1 ID");
    const rawVideoUrl = await pollPixverseVideo(base, videoId, 15e4);
    const r2VideoUrl = await rehostPixverseUrlToR2(
      rawVideoUrl,
      apiConfig,
      game.id,
      `comic-act-${actIndex + 1}-seed.mp4`
    );
    const frameBlob = await extractCrispFrameFromVideoUrl(r2VideoUrl);
    const imageUrl = await uploadImageBlobToR2(
      frameBlob,
      `comic-act-${actIndex + 1}.jpg`,
      apiConfig,
      game.id
    );
    return { imageUrl, visualPrompt: effectivePrompt || fullPrompt };
  })().finally(() => {
    activeComicPanelJobs.delete(key);
  });
  activeComicPanelJobs.set(key, promise);
  return promise;
}
var LocationAssetError = class extends Error {
  failedLocations;
  kind;
  partialGame;
  constructor(kind, failedLocations, detail, partialGame) {
    const label = kind === "backdrop" ? "\u573A\u666F\u753B\u9762" : "\u573A\u666F\u52A8\u6001\u5FAA\u73AF";
    super(
      `${label}\u672A\u80FD\u4E3A\u4EE5\u4E0B\u5730\u70B9\u751F\u6210\u4E13\u5C5E\u7D20\u6750\uFF1A${failedLocations.map((n) => `\u300C${n}\u300D`).join("\u3001")}\u3002\u4E3A\u907F\u514D\u591A\u4E2A\u5730\u70B9\u5171\u7528\u540C\u4E00\u5F20\u753B\u9762\uFF0C\u672C\u6B21\u4E0D\u4F1A\u6807\u8BB0\u4E3A 100% \u53EF\u73A9\u3002\u8BF7\u70B9\u51FB\u300C\u91CD\u8BD5\u300D\u8865\u9F50\u8FD9\u4E9B\u5730\u70B9\u3002` + (detail ? `\uFF08${detail}\uFF09` : "")
    );
    this.name = "LocationAssetError";
    this.kind = kind;
    this.failedLocations = failedLocations;
    this.partialGame = partialGame;
  }
};
async function runInBatches(items, size, fn) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.allSettled(items.slice(i, i + size).map((it) => fn(it)));
  }
}
async function withOneRetry(fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof PixverseQuotaError) throw err;
    await sleep(1500);
    return await fn();
  }
}
async function generateAllLocationBackdrops(game, apiConfig, onProgress) {
  const illustrated = !locationWantsEmptyBackdrop(game);
  const locs = game.locations || [];
  const total = locs.length;
  const results = /* @__PURE__ */ new Map();
  const errors = /* @__PURE__ */ new Map();
  locs.forEach((loc, idx) => {
    if (loc.backdropGenerated && loc.backdropUrl) {
      results.set(idx, {
        imageUrl: loc.backdropUrl,
        prompt: (illustrated ? loc.visualPrompt : loc.backdropPrompt) || ""
      });
    }
  });
  let done = results.size;
  onProgress?.({ done, total, failed: [] });
  const pending = locs.map((_, idx) => idx).filter((idx) => !results.has(idx));
  await runInBatches(pending, 4, async (idx) => {
    try {
      const res = await withOneRetry(
        () => generateSceneBackdrop(game, idx, apiConfig, void 0, { force: true, illustrated })
      );
      results.set(idx, { imageUrl: res.imageUrl, prompt: res.backdropPrompt });
    } catch (err) {
      errors.set(idx, err instanceof Error ? err.message : String(err));
      console.warn(`[card2game] location backdrop failed: ${locs[idx]?.name}`, err);
    } finally {
      done += 1;
      onProgress?.({
        done,
        total,
        failed: [...errors.keys()].map((i) => locs[i]?.name || `\u573A\u666F ${i + 1}`)
      });
    }
  });
  const seen = /* @__PURE__ */ new Map();
  const bad = /* @__PURE__ */ new Set();
  locs.forEach((_, idx) => {
    const r = results.get(idx);
    if (!r || !r.imageUrl) {
      bad.add(idx);
      return;
    }
    if (seen.has(r.imageUrl)) bad.add(idx);
    else seen.set(r.imageUrl, idx);
  });
  const nextLocations = locs.map((loc, idx) => {
    const r = results.get(idx);
    if (!r || bad.has(idx)) {
      if (loc.backdropGenerated && loc.backdropUrl && !bad.has(idx)) return loc;
      return { ...loc, backdropUrl: "", backdropGenerated: false };
    }
    return {
      ...loc,
      backdropUrl: r.imageUrl,
      backdropGenerated: true,
      ...illustrated ? { visualPrompt: r.prompt || loc.visualPrompt } : { backdropPrompt: r.prompt || loc.backdropPrompt }
    };
  });
  let next = { ...game, locations: nextLocations };
  const first = nextLocations[0];
  if (first?.backdropGenerated && first.backdropUrl) {
    next = { ...next, backdropUrl: first.backdropUrl };
    if (illustrated) {
      const firstUrl = first.backdropUrl;
      next = {
        ...next,
        portraitUrl: firstUrl,
        coverUrl: firstUrl,
        cast: next.cast.map((m, i) => i === 0 ? { ...m, bustUrl: firstUrl } : m)
      };
    }
  }
  if (bad.size > 0) {
    throw new LocationAssetError(
      "backdrop",
      [...bad].sort((a, b) => a - b).map((i) => locs[i]?.name || `\u573A\u666F ${i + 1}`),
      [...errors.values()][0],
      next
    );
  }
  return next;
}
async function fuseCharacterIntoAllLocations(game, apiConfig, onProgress) {
  if (!locationWantsEmptyBackdrop(game)) return game;
  const locs = game.locations || [];
  const composites = /* @__PURE__ */ new Map();
  locs.forEach((loc, idx) => {
    if (loc.stageCompositeUrl) composites.set(idx, loc.stageCompositeUrl);
    else if (idx === 0 && game.stageCompositeUrl && (!game.pixverseLocationId || game.pixverseLocationId === loc.id)) {
      composites.set(0, game.stageCompositeUrl);
    }
  });
  let done = composites.size;
  const total = locs.length;
  onProgress?.({ done, total, failed: [] });
  const pending = locs.map((_, idx) => idx).filter((idx) => !composites.has(idx) && Boolean(locs[idx].backdropGenerated && locs[idx].backdropUrl));
  await runInBatches(pending, 4, async (idx) => {
    try {
      const url = await withOneRetry(
        () => fuseCharacterIntoScene(game, game.portraitUrl, locs[idx].backdropUrl, apiConfig, { force: true })
      );
      composites.set(idx, url);
    } catch (err) {
      if (err instanceof PixverseQuotaError) throw err;
      console.warn(`[card2game] fusion failed for location ${locs[idx]?.name}; using its own backdrop`, err);
    } finally {
      done += 1;
      onProgress?.({ done, total, failed: [] });
    }
  });
  const nextLocations = locs.map(
    (loc, idx) => composites.has(idx) ? { ...loc, stageCompositeUrl: composites.get(idx) } : loc
  );
  const first = nextLocations[0];
  return {
    ...game,
    locations: nextLocations,
    ...first?.stageCompositeUrl ? { stageCompositeUrl: first.stageCompositeUrl, pixverseLocationId: first.id } : {}
  };
}
function locationLoopSource(game, idx) {
  const loc = game.locations?.[idx];
  if (!loc) return "";
  if (loc.stageCompositeUrl) return loc.stageCompositeUrl;
  if (idx === 0 && game.stageCompositeUrl && (!game.pixverseLocationId || game.pixverseLocationId === loc.id)) {
    return game.stageCompositeUrl;
  }
  return loc.backdropUrl || "";
}
async function generateAllLocationLoops(game, apiConfig, onProgress) {
  const locs = game.locations || [];
  const total = locs.length;
  const loops = /* @__PURE__ */ new Map();
  const errors = /* @__PURE__ */ new Map();
  locs.forEach((loc, idx) => {
    if (loc.idleLoopGenerated && loc.idleLoopUrl) loops.set(idx, loc.idleLoopUrl);
  });
  let done = loops.size;
  onProgress?.({ done, total, failed: [] });
  const pending = locs.map((_, idx) => idx).filter((idx) => !loops.has(idx));
  await runInBatches(pending, 4, async (idx) => {
    const source = locationLoopSource(game, idx);
    try {
      if (!source) throw new Error(`\u300C${locs[idx]?.name}\u300D\u6CA1\u6709\u53EF\u7528\u7684\u573A\u666F\u6E90\u56FE`);
      const url = await withOneRetry(
        () => runIdleLoopJob(game, apiConfig, { force: true, sourceImageUrl: source, jobTag: `loc-${idx}` })
      );
      if (!url) throw new Error("\u52A8\u6001\u5FAA\u73AF\u672A\u8FD4\u56DE\u5730\u5740");
      loops.set(idx, url);
    } catch (err) {
      errors.set(idx, err instanceof Error ? err.message : String(err));
      console.warn(`[card2game] location loop failed: ${locs[idx]?.name}`, err);
    } finally {
      done += 1;
      onProgress?.({
        done,
        total,
        failed: [...errors.keys()].map((i) => locs[i]?.name || `\u573A\u666F ${i + 1}`)
      });
    }
  });
  const seen = /* @__PURE__ */ new Set();
  const bad = /* @__PURE__ */ new Set();
  locs.forEach((_, idx) => {
    const u = loops.get(idx);
    if (!u || seen.has(u)) bad.add(idx);
    else seen.add(u);
  });
  const nextLocations = locs.map(
    (loc, idx) => loops.has(idx) && !bad.has(idx) ? { ...loc, idleLoopUrl: loops.get(idx), idleLoopGenerated: true } : { ...loc, idleLoopUrl: void 0, idleLoopGenerated: false }
  );
  const next = {
    ...game,
    locations: nextLocations,
    ...nextLocations[0]?.idleLoopUrl ? { pixverseVideoUrl: nextLocations[0].idleLoopUrl, pixverseVideoKind: "full" } : {}
  };
  if (bad.size > 0) {
    throw new LocationAssetError(
      "loop",
      [...bad].sort((a, b) => a - b).map((i) => locs[i]?.name || `\u573A\u666F ${i + 1}`),
      [...errors.values()][0],
      next
    );
  }
  return next;
}
function findIncompleteLocations(game) {
  const locs = game.locations || [];
  const backdrops = [];
  const loops = [];
  const seenBg = /* @__PURE__ */ new Set();
  const seenLoop = /* @__PURE__ */ new Set();
  locs.forEach((loc, idx) => {
    const name = loc.name || `\u573A\u666F ${idx + 1}`;
    if (!loc.backdropGenerated || !loc.backdropUrl || seenBg.has(loc.backdropUrl)) backdrops.push(name);
    if (loc.backdropUrl) seenBg.add(loc.backdropUrl);
    if (!loc.idleLoopUrl || seenLoop.has(loc.idleLoopUrl)) loops.push(name);
    if (loc.idleLoopUrl) seenLoop.add(loc.idleLoopUrl);
  });
  return { backdrops, loops };
}

// ../card2game/src/lib/cloudSync.ts
function dataUrlToBlob(dataUrl) {
  const m = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const binary = atob(m[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const ext = mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : mime.includes("webp") ? "webp" : "png";
  return { blob: new Blob([bytes], { type: mime }), ext };
}
async function uploadDataUrlToR2(dataUrl, gameId, proxyBase) {
  if (!dataUrl || !dataUrl.startsWith("data:image/")) return null;
  const decoded = dataUrlToBlob(dataUrl);
  if (!decoded || decoded.blob.size < 256) return null;
  try {
    const resp = await fetch(`${proxyBase}/api/assets`, {
      method: "POST",
      headers: sponsorHeaders({
        "Content-Type": decoded.blob.type,
        "X-Filename": `portrait.${decoded.ext}`,
        "X-Game-Id": gameId || "shared"
      }),
      body: decoded.blob
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    return data.url && /^https?:\/\//i.test(data.url) ? data.url : null;
  } catch {
    return null;
  }
}
function replacePortraitUrlInGame(game, oldUrl, newUrl) {
  if (!oldUrl || !newUrl || oldUrl === newUrl) return game;
  return {
    ...game,
    portraitUrl: game.portraitUrl === oldUrl ? newUrl : game.portraitUrl,
    coverUrl: game.coverUrl === oldUrl ? newUrl : game.coverUrl,
    cast: (game.cast || []).map((c) => c.bustUrl === oldUrl ? { ...c, bustUrl: newUrl } : c),
    comicIntro: game.comicIntro?.map((p) => p.image === oldUrl || !p.image ? { ...p, image: newUrl } : p)
  };
}
async function ensurePortraitHostedOnR2(game, apiConfig) {
  const proxy = apiConfig.sponsorProxyUrl.trim().replace(/\/+$/, "");
  if (!proxy || !game.portraitUrl || !game.portraitUrl.startsWith("data:image/")) {
    return game;
  }
  const r2Url = await uploadDataUrlToR2(game.portraitUrl, game.id, proxy);
  return r2Url ? replacePortraitUrlInGame(game, game.portraitUrl, r2Url) : game;
}
async function publishGameToCloud(game, apiConfig) {
  const proxy = apiConfig.sponsorProxyUrl.trim().replace(/\/+$/, "");
  if (!proxy) return null;
  let payloadGame = game;
  if (game.portraitUrl && game.portraitUrl.startsWith("data:image/")) {
    const r2Url = await uploadDataUrlToR2(game.portraitUrl, game.id, proxy);
    if (r2Url) {
      payloadGame = replacePortraitUrlInGame(game, game.portraitUrl, r2Url);
    }
  }
  const endpoint = proxy + "/api/games";
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payloadGame)
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  if (!data.id || !data.editToken) return null;
  const base = window.location.origin + window.location.pathname;
  return {
    id: data.id,
    editToken: data.editToken,
    playUrl: `${base}?g=${encodeURIComponent(data.id)}`,
    studioUrl: `${base}?studio=${encodeURIComponent(data.id)}&token=${encodeURIComponent(data.editToken)}`,
    game: payloadGame
  };
}

// ../card2game/src/lib/themes.ts
var HUD_THEMES = {
  obsidian_gold: {
    id: "obsidian_gold",
    name: "Midnight Gold",
    zhName: "\u5348\u591C\u938F\u91D1",
    bg: "#0e1015",
    bgDeep: "#121317",
    bgDeepRgb: "18, 19, 23",
    ink: "#090a0d",
    surface: "#181a20",
    surfaceRgb: "24, 26, 32",
    accent: "#d8b478",
    accentRgb: "216, 180, 120",
    accentBright: "#f3dbb0",
    accentBrightRgb: "243, 219, 176",
    line: "#d6ba86",
    lineRgb: "214, 186, 134",
    text: "#f4eee2",
    textDim: "#b5ad9e",
    danger: "#e57467",
    dangerRgb: "229, 116, 103",
    success: "#94c4a8",
    onAccent: "#16120c",
    light: false
  },
  parchment_ink: {
    id: "parchment_ink",
    name: "Cinnabar Ink",
    zhName: "\u6731\u7802\u58A8\u97F5",
    bg: "#101417",
    bgDeep: "#14181b",
    bgDeepRgb: "20, 24, 27",
    ink: "#0b0e10",
    surface: "#1a2024",
    surfaceRgb: "26, 32, 36",
    accent: "#d9734f",
    accentRgb: "217, 115, 79",
    accentBright: "#f2b88c",
    accentBrightRgb: "242, 184, 140",
    line: "#d8b482",
    lineRgb: "216, 180, 130",
    text: "#f2ebdd",
    textDim: "#b0b6b1",
    danger: "#e36352",
    dangerRgb: "227, 99, 82",
    success: "#96c2a2",
    onAccent: "#fff7f0",
    light: false
  },
  daylight_glass: {
    id: "daylight_glass",
    name: "Morning Glass",
    zhName: "\u6668\u5149\u7D20\u7EB8",
    bg: "#f8f2ea",
    bgDeep: "#fffaf3",
    bgDeepRgb: "255, 250, 243",
    ink: "#241c19",
    surface: "#f5ece1",
    surfaceRgb: "245, 236, 225",
    accent: "#a6422d",
    accentRgb: "166, 66, 45",
    accentBright: "#852f1d",
    accentBrightRgb: "133, 47, 29",
    line: "#b88f7b",
    lineRgb: "184, 143, 123",
    text: "#241c19",
    textDim: "#5c4d45",
    danger: "#b02c24",
    dangerRgb: "176, 44, 36",
    success: "#1e694a",
    onAccent: "#fffaf5",
    light: true
  },
  slate_dossier: {
    id: "slate_dossier",
    name: "Slate Dossier",
    zhName: "\u77F3\u677F\u5377\u5B97",
    bg: "#0f1318",
    bgDeep: "#131820",
    bgDeepRgb: "19, 24, 32",
    ink: "#090c10",
    surface: "#1a222d",
    surfaceRgb: "26, 34, 45",
    accent: "#7da6d8",
    accentRgb: "125, 166, 216",
    accentBright: "#bdd7f5",
    accentBrightRgb: "189, 215, 245",
    line: "#7e9bb8",
    lineRgb: "126, 155, 184",
    text: "#ecf1f7",
    textDim: "#9eb0c4",
    danger: "#e07272",
    dangerRgb: "224, 114, 114",
    success: "#82c5a6",
    onAccent: "#0d1520",
    light: false
  },
  astral_velvet: {
    id: "astral_velvet",
    name: "Astral Velvet",
    zhName: "\u661F\u7ED2\u591C\u5E55",
    bg: "#0c1020",
    bgDeep: "#101526",
    bgDeepRgb: "16, 21, 38",
    ink: "#080b16",
    surface: "#161d34",
    surfaceRgb: "22, 29, 52",
    accent: "#9bb8f0",
    accentRgb: "155, 184, 240",
    accentBright: "#d4e2ff",
    accentBrightRgb: "212, 226, 255",
    line: "#9bb8f0",
    lineRgb: "155, 184, 240",
    text: "#eef2fb",
    textDim: "#a5b2ce",
    danger: "#e8748a",
    dangerRgb: "232, 116, 138",
    success: "#8cd4b8",
    onAccent: "#0d1324",
    light: false
  },
  neon_noir: {
    id: "neon_noir",
    name: "Neon Night",
    zhName: "\u9713\u8679\u96E8\u591C",
    bg: "#080c12",
    bgDeep: "#0c1118",
    bgDeepRgb: "12, 17, 24",
    ink: "#05080d",
    surface: "#111924",
    surfaceRgb: "17, 25, 36",
    accent: "#48e0d2",
    accentRgb: "72, 224, 210",
    accentBright: "#8cfaf0",
    accentBrightRgb: "140, 250, 240",
    line: "#48e0d2",
    lineRgb: "72, 224, 210",
    text: "#eaf8f7",
    textDim: "#96b2b8",
    danger: "#f55c82",
    dangerRgb: "245, 92, 130",
    success: "#62e0a8",
    onAccent: "#071414",
    light: false
  },
  crimson_court: {
    id: "crimson_court",
    name: "Crimson Court",
    zhName: "\u7EEF\u7EA2\u5BAB\u5EF7",
    bg: "#120b0e",
    bgDeep: "#170f13",
    bgDeepRgb: "23, 15, 19",
    ink: "#0b0608",
    surface: "#22141b",
    surfaceRgb: "34, 20, 27",
    accent: "#e07a8f",
    accentRgb: "224, 122, 143",
    accentBright: "#f7b2c0",
    accentBrightRgb: "247, 178, 192",
    line: "#e07a8f",
    lineRgb: "224, 122, 143",
    text: "#f6eaed",
    textDim: "#b89fa7",
    danger: "#eb525c",
    dangerRgb: "235, 82, 92",
    success: "#96c9a8",
    onAccent: "#1a0c11",
    light: false
  },
  market_amber: {
    id: "market_amber",
    name: "Amber Market",
    zhName: "\u7425\u73C0\u96C6\u5E02",
    bg: "#f7efe0",
    bgDeep: "#fcf6ea",
    bgDeepRgb: "252, 246, 234",
    ink: "#21170e",
    surface: "#f2e5cf",
    surfaceRgb: "242, 229, 207",
    accent: "#994308",
    accentRgb: "153, 67, 8",
    accentBright: "#753103",
    accentBrightRgb: "117, 49, 3",
    line: "#b88b58",
    lineRgb: "184, 139, 88",
    text: "#21170e",
    textDim: "#5c4738",
    danger: "#b02c24",
    dangerRgb: "176, 44, 36",
    success: "#1e694a",
    onAccent: "#fffaf5",
    light: true
  }
};
function resolveHudTheme(id) {
  if (id && id in HUD_THEMES) {
    return HUD_THEMES[id];
  }
  return HUD_THEMES.obsidian_gold;
}

// ../card2game/src/lib/htmlExporter.ts
function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function toAbsoluteUrl(url) {
  if (!url) return "";
  if (url.startsWith("data:") || url.startsWith("http://") || url.startsWith("https://")) return url;
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}
function buildStandaloneHtml(game) {
  const theme = resolveHudTheme(game.hudTheme);
  const resolvedGame = {
    ...game,
    coverUrl: toAbsoluteUrl(game.coverUrl),
    portraitUrl: toAbsoluteUrl(game.portraitUrl),
    backdropUrl: toAbsoluteUrl(game.backdropUrl),
    locations: game.locations.map((l) => ({ ...l, backdropUrl: toAbsoluteUrl(l.backdropUrl) })),
    cast: game.cast.map((c) => ({ ...c, bustUrl: toAbsoluteUrl(c.bustUrl) }))
  };
  const safeJson = JSON.stringify(resolvedGame).replace(/</g, "\\u003c");
  const title = escapeHtml(game.title);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>${title} \xB7 Card2Game \u5355\u6587\u4EF6\u72EC\u7ACB\u7248</title>
<style>
  :root {
    --fw-bg: ${theme.bg}; --fw-bg-deep: ${theme.bgDeep}; --fw-bg-deep-rgb: ${theme.bgDeepRgb};
    --fw-surface: ${theme.surface}; --fw-surface-rgb: ${theme.surfaceRgb};
    --fw-accent: ${theme.accent}; --fw-accent-rgb: ${theme.accentRgb};
    --fw-accent-bright: ${theme.accentBright}; --fw-line-rgb: ${theme.lineRgb};
    --fw-text: ${theme.text}; --fw-text-dim: ${theme.textDim}; --fw-on-accent: ${theme.onAccent};
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; overflow: hidden; background: var(--fw-bg); color: var(--fw-text); font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; }
  .shell { max-width: 680px; margin: 0 auto; height: 100dvh; display: flex; flex-direction: column; position: relative; background: var(--fw-bg-deep); }
  .hud { position: absolute; top: 0; left: 0; right: 0; z-index: 12; display: flex; align-items: center; gap: 6px; padding: 8px 10px; background: rgba(var(--fw-bg-deep-rgb), 0.78); backdrop-filter: blur(12px); border-bottom: 1px solid rgba(var(--fw-line-rgb), 0.24); }
  .hud-title { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13.5px; }
  .loc-pill { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: rgba(var(--fw-accent-rgb), 0.16); border: 1px solid rgba(var(--fw-accent-rgb), 0.35); color: var(--fw-accent-bright); }
  .hud-btn { border: 1px solid rgba(var(--fw-line-rgb), 0.38); background: rgba(var(--fw-surface-rgb), 0.72); color: var(--fw-text); border-radius: 8px; padding: 5px 8px; font-size: 12px; cursor: pointer; }
  .stage { position: relative; flex: 0 0 44%; min-height: 220px; overflow: hidden; background: #090a0d; }
  .bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .bust { position: absolute; inset: auto 0 0 0; height: 92%; width: 100%; object-fit: contain; object-position: center bottom; z-index: 3; filter: drop-shadow(0 8px 22px rgba(0,0,0,0.42)); animation: br 5.6s ease-in-out infinite; }
  @keyframes br { 0%,100% { transform: scale(1) translateY(0); } 50% { transform: scale(1.012) translateY(-1.5px); } }
  .scrim { position: absolute; left: 0; right: 0; bottom: 0; height: 80px; z-index: 4; background: linear-gradient(180deg, transparent, rgba(var(--fw-bg-deep-rgb), 0.7) 68%, var(--fw-bg-deep)); }
  .ribbon { position: absolute; left: 10px; right: 10px; bottom: 8px; z-index: 6; display: flex; gap: 6px; overflow-x: auto; }
  .pill { flex: 0 0 auto; font-size: 11px; padding: 3px 9px; border-radius: 999px; border: 1px solid rgba(var(--fw-line-rgb), 0.36); background: rgba(var(--fw-surface-rgb), 0.84); }
  .pill b { color: var(--fw-accent-bright); margin-left: 4px; }
  .dock { flex: 1; min-height: 0; display: flex; flex-direction: column; background: var(--fw-bg-deep); }
  .log { flex: 1; overflow-y: auto; padding: 12px 14px; }
  .bubble { margin-bottom: 10px; padding: 11px 13px; border-radius: 12px; font-size: 14.5px; line-height: 1.65; background: rgba(var(--fw-surface-rgb), 0.56); border: 1px solid rgba(var(--fw-line-rgb), 0.18); }
  .bubble.player { margin-left: 28px; background: rgba(var(--fw-accent-rgb), 0.12); border-color: rgba(var(--fw-accent-rgb), 0.34); }
  .who { font-size: 12px; font-weight: 700; color: var(--fw-accent); margin-bottom: 5px; }
  .chips { display: flex; flex-wrap: wrap; gap: 7px; padding: 6px 14px 8px; }
  .chip { padding: 6px 12px; border-radius: 999px; border: 1px solid rgba(var(--fw-line-rgb), 0.42); background: rgba(var(--fw-surface-rgb), 0.82); color: var(--fw-text); font-size: 12.5px; cursor: pointer; }
  .composer { display: flex; gap: 8px; padding: 8px 14px 14px; border-top: 1px solid rgba(var(--fw-line-rgb), 0.18); }
  .composer input { flex: 1; border-radius: 10px; border: 1px solid rgba(var(--fw-line-rgb), 0.36); background: rgba(var(--fw-surface-rgb), 0.88); color: var(--fw-text); padding: 9px 12px; font: inherit; }
  .send { border: none; border-radius: 10px; background: var(--fw-accent); color: var(--fw-on-accent); font-weight: 700; padding: 0 16px; cursor: pointer; }
  .modal-bg { position: fixed; inset: 0; background: rgba(0,0,0,0.62); display: none; align-items: center; justify-content: center; padding: 16px; z-index: 40; }
  .modal-bg.open { display: flex; }
  .modal { width: 100%; max-width: 400px; background: var(--fw-surface); border: 1px solid rgba(var(--fw-line-rgb), 0.35); border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
  .modal input { width: 100%; padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(var(--fw-line-rgb), 0.35); background: var(--fw-bg-deep); color: var(--fw-text); }
</style>
</head>
<body>
<div class="shell">
  <div class="hud">
    <div class="hud-title"><span id="t-name"></span><span class="loc-pill" id="t-loc"></span></div>
    <button class="hud-btn" onclick="saveGame()">\u5B58\u6863</button>
    <button class="hud-btn" onclick="loadGame()">\u8BFB\u6863</button>
    <button class="hud-btn" onclick="openApi()">API</button>
  </div>
  <div class="stage">
    <img class="bg" id="s-bg" alt="" />
    <img class="bust" id="s-bust" alt="" />
    <div class="scrim"></div>
    <div class="ribbon" id="s-ribbon"></div>
  </div>
  <div class="dock">
    <div class="log" id="d-log"></div>
    <div class="chips" id="d-chips"></div>
    <form class="composer" onsubmit="sendCustom(event)">
      <input id="c-inp" placeholder="\u8F93\u5165\u4F60\u8981\u8BF4\u7684\u8BDD\u6216\u884C\u52A8..." autocomplete="off" />
      <button class="send" type="submit">\u53D1\u9001</button>
    </form>
  </div>
</div>
<div class="modal-bg" id="api-bg" onclick="if(event.target===this)closeApi()">
  <div class="modal">
    <strong>API \u8BBE\u7F6E\uFF08\u53EF\u9009\uFF0C\u7559\u7A7A\u79BB\u7EBF\u53EF\u73A9\uFF09</strong>
    <input id="a-base" placeholder="https://api.deepseek.com" />
    <input id="a-model" placeholder="deepseek-chat" />
    <input id="a-key" type="password" placeholder="sk-..." />
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button class="hud-btn" onclick="closeApi()">\u53D6\u6D88</button>
      <button class="send" style="padding:7px 14px" onclick="saveApi()">\u4FDD\u5B58</button>
    </div>
  </div>
</div>
<script>
const INITIAL_GAME = ${safeJson};
let g = JSON.parse(JSON.stringify(INITIAL_GAME));
const SAVE_KEY = 'c2g_standalone_' + g.id;
const API_KEY = 'c2g_standalone_api';
function getApi(){ try { return JSON.parse(localStorage.getItem(API_KEY)||'{}'); } catch { return {}; } }
function openApi(){ const c=getApi(); document.getElementById('a-base').value=c.baseUrl||'https://api.deepseek.com'; document.getElementById('a-model').value=c.model||'deepseek-chat'; document.getElementById('a-key').value=c.apiKey||''; document.getElementById('api-bg').classList.add('open'); }
function closeApi(){ document.getElementById('api-bg').classList.remove('open'); }
function saveApi(){ localStorage.setItem(API_KEY, JSON.stringify({ baseUrl: document.getElementById('a-base').value.trim(), model: document.getElementById('a-model').value.trim(), apiKey: document.getElementById('a-key').value.trim() })); closeApi(); }
function saveGame(){ localStorage.setItem(SAVE_KEY, JSON.stringify(g)); alert('\u5DF2\u5B58\u6863\uFF08\u56DE\u5408 ' + g.turn + '\uFF09'); }
function loadGame(){ const r=localStorage.getItem(SAVE_KEY); if(!r) return alert('\u6682\u65E0\u672C\u5730\u5B58\u6863'); g=JSON.parse(r); render(); }
function render(){
  const loc = g.locations.find(l=>l.id===g.currentLocationId)||g.locations[0]||{name:''};
  document.getElementById('t-name').textContent = g.title;
  document.getElementById('t-loc').textContent = loc.name;
  document.getElementById('s-bg').src = loc.backdropUrl || g.backdropUrl || '';
  const bust = document.getElementById('s-bust');
  bust.src = g.portraitUrl || '';
  bust.style.display = g.portraitUrl ? 'block' : 'none';
  const rb = document.getElementById('s-ribbon'); rb.innerHTML='';
  g.stats.forEach(s => { const d=document.createElement('div'); d.className='pill'; d.innerHTML=s.label+'<b>'+s.value+'</b>'; rb.appendChild(d); });
  (g.statusTags||[]).forEach(t => { const d=document.createElement('div'); d.className='pill'; d.innerHTML=t.key+'<b>'+t.value+'</b>'; rb.appendChild(d); });
  const tr=document.createElement('div'); tr.className='pill'; tr.innerHTML='\u56DE\u5408<b>'+g.turn+'</b>'; rb.appendChild(tr);
  const log = document.getElementById('d-log'); log.innerHTML='';
  g.log.forEach(e => {
    const b=document.createElement('div'); b.className='bubble'+(e.role==='player'?' player':'');
    b.innerHTML=(e.speaker?'<div class="who">\u25CF '+e.speaker+'</div>':'') + e.paragraphs.map(p=>'<p>'+p+'</p>').join('');
    log.appendChild(b);
  });
  log.scrollTop = log.scrollHeight;
  const ch = document.getElementById('d-chips'); ch.innerHTML='';
  g.choices.forEach(c => { const b=document.createElement('button'); b.className='chip'; b.textContent=c.label; b.onclick=()=>act(c.label); ch.appendChild(b); });
}
async function act(text){
  if(!text.trim()) return;
  g.turn += 1;
  g.log.push({ role:'player', speaker:'\u4F60', paragraphs:[text] });
  const cfg = getApi();
  if(cfg.apiKey){
    try {
      const base=(cfg.baseUrl||'https://api.deepseek.com').replace(//+$/,'');
      const r=await fetch(base.endsWith('/v1')?base+'/chat/completions':base+'/v1/chat/completions',{
        method:'POST', headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.apiKey},
        body:JSON.stringify({model:cfg.model||'deepseek-chat',max_tokens:700,messages:[{role:'system',content:g.systemPrompt+'
\u53EA\u8F93\u51FAJSON:{"narration":"\u65C1\u767D","speech":"\u81EA\u7136\u53E3\u8BED\u53F0\u8BCD","choices":[{"id":"c1","label":"\u9009\u98791"},{"id":"c2","label":"\u9009\u98792"}]}'},{role:'user',content:'\u73A9\u5BB6\u884C\u52A8\uFF1A'+text}]})
      });
      const d=await r.json(); const raw=d.choices[0].message.content;
      const p=JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}')+1));
      g.log.push({ role:'narrator', speaker:g.characterName, paragraphs:[p.narration, '\u201C'+p.speech+'\u201D'].filter(Boolean) });
      if(Array.isArray(p.choices)&&p.choices.length) g.choices=p.choices;
      return render();
    } catch {}
  }
  if(g.stats[0]) g.stats[0].value = Math.min(g.stats[0].max, g.stats[0].value + 4);
  g.log.push({ role:'narrator', speaker:g.characterName, paragraphs:[g.characterName+'\u62AC\u773C\u770B\u4F60\uFF0C\u8F7B\u8F7B\u70B9\u4E86\u4E00\u4E0B\u5934\u3002','\u201C\u884C\uFF0C\u6309\u4F60\u8BF4\u7684\u6765\u3002\u63A5\u4E0B\u6765\u4F60\u6253\u7B97\u600E\u4E48\u5904\u7406\uFF1F\u201D'] });
  render();
}
function sendCustom(e){ e.preventDefault(); const i=document.getElementById('c-inp'); const v=i.value.trim(); i.value=''; act(v); }
render();
</script>
</body>
</html>`;
}
export {
  MAX_PROMPT_CHARS,
  MIN_PROMPT_CHARS,
  applyComicPanelImageToGame,
  buildStandaloneHtml,
  cleanDocxTitle,
  compileCardLocally,
  compileCardToGame,
  ensurePortraitHostedOnR2,
  extractCharaJsonFromPngBuffer,
  extractRawFromPromptText,
  extractTextFromDocxFile,
  findIncompleteLocations,
  fuseCharacterIntoAllLocations,
  generateAllLocationBackdrops,
  generateAllLocationLoops,
  generateComicPanelImage,
  normalizeCardObject,
  publishGameToCloud,
  validatePromptTextSize
};
