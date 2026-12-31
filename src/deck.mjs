// Deck composition: scaffold + validate a deck manifest (specs/deck.schema.json).
import fs from "node:fs";
import path from "node:path";

export const DECK_SCHEMA_ID = "dokideck/1";
const GENRES = new Set(["text-rpg", "video-loop-2d", "realtime-3d", "arcade", "point-and-click", "digital-human", "other"]);
const LIFECYCLE_REQUIRED = ["mount", "resume", "pause"];

export function validateDeck(deck, opts = {}) {
  const errors = [];
  const warnings = [];
  const info = {};
  if (!deck || typeof deck !== "object" || Array.isArray(deck)) return { ok: false, errors: ["根节点必须是 deck JSON 对象"], warnings, info };
  if (deck.schema !== DECK_SCHEMA_ID) errors.push(`schema 必须是 "${DECK_SCHEMA_ID}"（当前 ${JSON.stringify(deck.schema)}）`);
  if (!deck.id || !/^[a-z0-9][a-z0-9-]{1,48}$/.test(deck.id)) errors.push("id 必须是小写字母/数字/连字符");
  if (!deck.title || !String(deck.title).trim()) errors.push("缺少 title");

  const cards = Array.isArray(deck.cards) ? deck.cards : [];
  info.cards = cards.length;
  if (cards.length < 2) errors.push(`卡组至少要串联 2 张卡牌（当前 ${cards.length}）`);
  const cardIds = new Set();
  const zonesByCard = new Map();
  cards.forEach((c, i) => {
    const label = c?.id ? `卡牌「${c.id}」` : `cards[${i}]`;
    if (!c || typeof c !== "object") { errors.push(`cards[${i}] 不是对象`); return; }
    if (!c.id) errors.push(`cards[${i}] 缺少 id`);
    else if (cardIds.has(c.id)) errors.push(`卡牌 id 重复：${c.id}`);
    else cardIds.add(c.id);
    if (!c.title) errors.push(`${label} 缺少 title`);
    if (!c.genre) errors.push(`${label} 缺少 genre`);
    else if (!GENRES.has(c.genre)) warnings.push(`${label} genre「${c.genre}」不在推荐列表中`);
    const src = c.source || {};
    if (!src.playUrl && !src.repo && !src.path && !src.gameId) errors.push(`${label} 缺少 source（playUrl / repo / path / gameId 至少一项）`);
    if (c.standalone !== true) errors.push(`${label} 必须 standalone: true（单卡拔掉宿主后仍要独立可玩）`);
    const lc = Array.isArray(c.lifecycle) ? c.lifecycle : [];
    const missing = LIFECYCLE_REQUIRED.filter((k) => !lc.includes(k));
    if (missing.length) errors.push(`${label} 生命周期插座缺少 ${missing.join(" / ")}（薄宿主需要 mount / resume / pause）`);
    const zones = new Set((Array.isArray(c.zones) ? c.zones : []).map((z) => z?.id).filter(Boolean));
    zonesByCard.set(c.id, zones);
    if (zones.size === 0) warnings.push(`${label} 没有声明 zones（房间/区域），地图与角色定位无法落点`);
  });
  if (deck.startCard && !cardIds.has(deck.startCard)) errors.push(`startCard「${deck.startCard}」不是卡组里的卡牌`);

  // portals
  const portals = Array.isArray(deck.portals) ? deck.portals : [];
  info.portals = portals.length;
  if (portals.length === 0) errors.push("没有 portals：卡牌之间需要至少一个跨卡入口");
  const edges = new Set();
  portals.forEach((p, i) => {
    for (const side of ["from", "to"]) {
      const ep = p?.[side];
      if (!ep || !ep.card) { errors.push(`portals[${i}].${side} 缺少 card`); continue; }
      if (!cardIds.has(ep.card)) errors.push(`portals[${i}].${side}.card「${ep.card}」不存在`);
      else if (ep.zone && zonesByCard.get(ep.card)?.size && !zonesByCard.get(ep.card).has(ep.zone)) {
        errors.push(`portals[${i}].${side}.zone「${ep.zone}」不在卡牌「${ep.card}」的 zones 里`);
      }
    }
    if (p?.from?.card && p?.to?.card) {
      if (p.from.card === p.to.card) warnings.push(`portals[${i}] 的起点和终点是同一张卡`);
      edges.add(`${p.from.card}->${p.to.card}`);
    }
  });
  // connectivity: every card reachable from the first card ignoring direction
  if (cards.length >= 2) {
    const adj = new Map([...cardIds].map((id) => [id, new Set()]));
    for (const e of edges) { const [a, b] = e.split("->"); adj.get(a)?.add(b); adj.get(b)?.add(a); }
    const start = deck.startCard && cardIds.has(deck.startCard) ? deck.startCard : cards[0]?.id;
    const seen = new Set([start]);
    const stack = [start];
    while (stack.length) { const n = stack.pop(); for (const m of adj.get(n) || []) if (!seen.has(m)) { seen.add(m); stack.push(m); } }
    const unreachable = [...cardIds].filter((id) => !seen.has(id));
    if (unreachable.length) errors.push(`这些卡牌没有任何 portal 连通：${unreachable.join("、")}`);
    for (const e of edges) { const [a, b] = e.split("->"); if (a !== b && !edges.has(`${b}->${a}`)) warnings.push(`「${a}」能去「${b}」，但没有返回的 portal（串联应双向可达）`); }
  }

  // shared ledger
  const ss = deck.sharedState;
  if (!ss || typeof ss !== "object") errors.push("缺少 sharedState（共享账本 deckLedger）");
  else {
    for (const k of ["npcLocations", "resources", "recentEvents"]) if (!(k in ss)) errors.push(`sharedState 缺少 ${k}`);
    const npc = ss.npcLocations && typeof ss.npcLocations === "object" ? ss.npcLocations : {};
    info.characters = Object.keys(npc).length;
    const declared = new Set((Array.isArray(deck.characters) ? deck.characters : []).map((c) => c?.id));
    for (const [id, loc] of Object.entries(npc)) {
      if (!loc || typeof loc !== "object") { errors.push(`npcLocations.${id} 不是对象`); continue; }
      if (Array.isArray(loc)) { errors.push(`角色「${id}」同时出现在多个位置（实体守恒：同一角色同一时刻只能在一张卡）`); continue; }
      if (!loc.card) errors.push(`npcLocations.${id} 缺少 card`);
      else if (!cardIds.has(loc.card)) errors.push(`npcLocations.${id}.card「${loc.card}」不存在`);
      else if (loc.roomOrZone && zonesByCard.get(loc.card)?.size && !zonesByCard.get(loc.card).has(loc.roomOrZone)) {
        errors.push(`npcLocations.${id}.roomOrZone「${loc.roomOrZone}」不在卡牌「${loc.card}」的 zones 里`);
      }
      if (!loc.roomOrZone) errors.push(`npcLocations.${id} 缺少 roomOrZone`);
      if (declared.size && !declared.has(id)) warnings.push(`npcLocations.${id} 没有在 characters 里声明`);
    }
    if (ss.resources && typeof ss.resources !== "object") errors.push("sharedState.resources 必须是对象");
    if (ss.recentEvents && !Array.isArray(ss.recentEvents)) errors.push("sharedState.recentEvents 必须是数组");
    else (ss.recentEvents || []).forEach((e, i) => { if (!e || !String(e.text || "").trim()) errors.push(`recentEvents[${i}] 缺少 text`); });
    if (ss.activeCard && !cardIds.has(ss.activeCard)) errors.push(`sharedState.activeCard「${ss.activeCard}」不存在`);
  }
  for (const ch of Array.isArray(deck.characters) ? deck.characters : []) {
    if (ch?.homeCard && !cardIds.has(ch.homeCard)) errors.push(`characters「${ch.id}」的 homeCard「${ch.homeCard}」不存在`);
  }

  // audio continuity
  if (deck.capabilities?.audio !== false) {
    if (!deck.audio) warnings.push("没有 audio 配置：建议由宿主托管 BGM，切卡不断流");
    else if (deck.audio.continuous !== true) errors.push("audio.continuous 必须为 true：切卡时 BGM / 环境声不能断流重播");
    else if (deck.audio.owner && deck.audio.owner !== "host") errors.push("audio.owner 必须是 host（由宿主统一托管音频）");
  }

  if (deck.rules?.portraitTopHud === true) errors.push("竖屏顶部必须零常驻 HUD（rules.portraitTopHud 应为 false）");
  if (opts.strictWarnings && warnings.length) errors.push(...warnings.map((w) => `[strict] ${w}`));
  return { ok: errors.length === 0, errors, warnings, info };
}

export function scaffoldDeck({ id = "my-deck", title = "我的卡组", cards = [] } = {}) {
  const list = cards.length >= 2 ? cards : [
    { id: "card-a", title: "卡牌 A", genre: "text-rpg" },
    { id: "card-b", title: "卡牌 B", genre: "text-rpg" },
  ];
  const norm = list.map((c, i) => ({
    id: c.id || `card-${i + 1}`,
    title: c.title || `卡牌 ${i + 1}`,
    ...(c.template ? { template: c.template } : {}),
    genre: c.genre || "text-rpg",
    source: c.source || { path: `./cards/${c.id || `card-${i + 1}`}` },
    lifecycle: ["mount", "resume", "pause"],
    standalone: true,
    lazyLoad: i > 0,
    zones: c.zones || [{ id: "main", name: "主区域" }],
  }));
  const portals = [];
  for (let i = 0; i < norm.length - 1; i++) {
    portals.push({ id: `${norm[i].id}-to-${norm[i + 1].id}`, from: { card: norm[i].id }, to: { card: norm[i + 1].id }, trigger: "底部按钮", label: `去${norm[i + 1].title}` });
    portals.push({ id: `${norm[i + 1].id}-to-${norm[i].id}`, from: { card: norm[i + 1].id }, to: { card: norm[i].id }, trigger: "底部按钮", label: `回${norm[i].title}` });
  }
  return {
    schema: DECK_SCHEMA_ID,
    id, title, version: "0.1.0",
    description: "按 specs/deck-composition.md 填写：跨卡入口、共享账本、角色位置、物资、近期事件、不断流 BGM。",
    startCard: norm[0].id,
    cards: norm,
    portals,
    characters: [],
    sharedState: { version: 1, storageKey: `dokideck:${id}:ledger`, activeCard: norm[0].id, npcLocations: {}, resources: {}, recentEvents: [] },
    capabilities: { ledger: true, map: true, audio: true, spatialGate: false, aiBridge: true },
    audio: { continuous: true, owner: "host", tracks: [], perCardFilter: {}, crossfadeSec: 0.35 },
    rules: { portraitTopHud: false, controlsDock: "bottom" },
  };
}

export function loadDeckFile(target) {
  let file = path.resolve(target);
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    const cand = ["deck.json", "dokideck.json"].map((f) => path.join(file, f)).find((f) => fs.existsSync(f));
    if (!cand) throw new Error(`目录里没有 deck.json：${target}`);
    file = cand;
  }
  if (!fs.existsSync(file)) throw new Error(`找不到文件：${target}`);
  try { return { deck: JSON.parse(fs.readFileSync(file, "utf8")), file }; }
  catch (e) { throw new Error(`JSON 解析失败：${e.message}`); }
}
