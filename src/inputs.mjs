// Input readers: .docx / .txt / .md / .json / .png  ->  ImportedCardRaw
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

export const TEXT_MIN = 30;
export const TEXT_MAX = 50000;
export const CARD_MAX = 120000;

/** Read one entry from a ZIP buffer (stored or deflate). Zero dependencies. */
export function readZipEntry(buf, wanted) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  for (let n = 0; n < count && p + 46 <= bytes.length; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const csize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const lho = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    if (name === wanted) {
      const lNameLen = view.getUint16(lho + 26, true);
      const lExtraLen = view.getUint16(lho + 28, true);
      const start = lho + 30 + lNameLen + lExtraLen;
      const data = bytes.subarray(start, start + csize);
      if (method === 0) return data;
      if (method === 8) return new Uint8Array(zlib.inflateRawSync(data));
      throw new Error(`不支持的 zip 压缩方式 ${method}`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

function decodeXmlEntities(s) {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Extract paragraph + table text from word/document.xml in reading order (Node has no DOMParser). */
export function docxXmlToText(xml) {
  const lines = [];
  const paraRe = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>|<w:p(?:\s[^>]*)?\/>/g;
  let m;
  while ((m = paraRe.exec(xml))) {
    const inner = m[1] || "";
    let text = "";
    const tok = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>|<w:cr\b[^>]*\/>/g;
    let t;
    while ((t = tok.exec(inner))) {
      if (t[1] !== undefined) text += decodeXmlEntities(t[1]);
      else if (t[0].startsWith("<w:tab")) text += "\t";
      else text += "\n";
    }
    for (const part of text.split("\n")) lines.push(part);
  }
  return lines.join("\n").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function cleanDocxTitle(fileName) {
  let base = fileName.replace(/\.[^.]+$/, "").trim();
  base = base.replace(/^chat_file_[a-z0-9]+_/i, "").trim();
  return base.slice(0, 32) || "未命名文游";
}

export function extractDocxText(buf) {
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new Error("这不是有效的 .docx Word 文档（如果是旧版 .doc，请另存为 .docx 或复制文本）。");
  }
  const xml = readZipEntry(buf, "word/document.xml");
  if (!xml || xml.length === 0) throw new Error("未在 .docx 中找到正文 word/document.xml，请确认文件完整。");
  const text = docxXmlToText(new TextDecoder("utf-8").decode(xml));
  if (!text) throw new Error(".docx 文档正文为空，请确认文档中包含文字游戏设定或指令。");
  return text;
}

export function inputSizeGate(text, kind) {
  const n = text.trim().length;
  const max = kind === "card" ? CARD_MAX : TEXT_MAX;
  if (n < TEXT_MIN) {
    throw new Error(`输入内容过短（当前仅 ${n} 字，至少需要 ${TEXT_MIN} 字），请提供完整的角色设定或文游指令后再试。`);
  }
  if (n > max) {
    throw new Error(`文档内容过长（当前 ${n.toLocaleString()} 字，上限 ${max.toLocaleString()} 字），暂不支持整本小说或超长原文直接导入。请截取核心世界观、规则与开场白后再试，以保证成品还原度。`);
  }
  return text.trim();
}

export function cardTextChars(raw) {
  const lore = Array.isArray(raw.loreEntries) ? raw.loreEntries : [];
  return [raw.description, raw.personality, raw.scenario, raw.firstMes, raw.systemPrompt]
    .reduce((n, v) => n + String(v || "").length, 0) + lore.reduce((n, e) => n + String(e || "").length, 0);
}
function cardSizeGate(raw) {
  const n = cardTextChars(raw);
  if (n > CARD_MAX) throw new Error(`角色卡内容过长（当前约 ${n.toLocaleString()} 字，上限 ${CARD_MAX.toLocaleString()} 字），暂不支持整本小说级超长设定直接导入。请精简世界书或截取核心章节后再试。`);
}

/**
 * Load an input file into { raw, kind, title, sourceChars }.
 * engine = bundled card2game engine module.
 */
export async function loadInput(file, engine) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) throw new Error(`找不到输入文件：${file}`);
  const buf = fs.readFileSync(abs);
  const ext = path.extname(abs).toLowerCase();
  const base = path.basename(abs);

  if (ext === ".docx") {
    const text = inputSizeGate(extractDocxText(buf), "text");
    const raw = engine.extractRawFromPromptText(text);
    const title = cleanDocxTitle(base);
    if (!raw.name || raw.name === "未命名文游" || raw.name.length > 24) raw.name = title;
    return { raw, kind: "docx", title, sourceChars: text.length, text };
  }
  if (ext === ".txt" || ext === ".md" || ext === ".markdown") {
    const text0 = buf.toString("utf8");
    // A text file may also contain an exported JSON character card.
    const trimmed = text0.trim();
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object" && (parsed.name || parsed.char_name || parsed.data?.name)) {
          const raw = engine.normalizeCardObject(parsed, "json");
          cardSizeGate(raw);
          return { raw, kind: "json", title: cleanDocxTitle(base), sourceChars: cardTextChars(raw), text: trimmed };
        }
      } catch { /* fall through to plain text */ }
    }
    const text = inputSizeGate(text0, "text");
    const raw = engine.extractRawFromPromptText(text);
    return { raw, kind: "text", title: cleanDocxTitle(base), sourceChars: text.length, text };
  }
  if (ext === ".json" || ext === ".c2g") {
    const text = inputSizeGate(buf.toString("utf8"), "card");
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { throw new Error(`JSON 解析失败：${e.message}`); }
    if (parsed && parsed.format === "card2game-save-v1" && parsed.game) {
      return { raw: null, kind: "game", game: parsed.game, title: parsed.game.title, sourceChars: text.length };
    }
    if (parsed && typeof parsed.title === "string" && Array.isArray(parsed.locations)) {
      return { raw: null, kind: "game", game: parsed, title: parsed.title, sourceChars: text.length };
    }
    const raw = engine.normalizeCardObject(parsed, "json");
    cardSizeGate(raw);
    return { raw, kind: "json", title: cleanDocxTitle(base), sourceChars: cardTextChars(raw), text };
  }
  if (ext === ".png") {
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const card = await engine.extractCharaJsonFromPngBuffer(ab);
    if (!card) {
      throw new Error("这张 PNG 里没有 SillyTavern 角色卡数据（chara / ccv3 元数据）。请上传带角色卡数据的 PNG，或改用文字 / .docx 设定。");
    }
    const raw = engine.normalizeCardObject(card, "png");
    const size = cardTextChars(raw);
    if (size > CARD_MAX) throw new Error(`角色卡内容过长（当前约 ${size.toLocaleString()} 字，上限 ${CARD_MAX.toLocaleString()} 字），暂不支持整本小说级超长设定直接导入。`);
    return { raw, kind: "png", title: raw.name || cleanDocxTitle(base), sourceChars: size, text: JSON.stringify(card) };
  }
  throw new Error(`不支持的输入格式 ${ext || "(无扩展名)"}。支持：.docx .txt .md .json .png`);
}
