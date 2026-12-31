#!/usr/bin/env node
// Offline end-to-end tests for the Card2Game CLI (no network, no quota).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIN = path.join(ROOT, "bin", "card2game.mjs");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "c2g-test-"));
let pass = 0, failN = 0;
function run(args, cwd = TMP) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: "utf8", env: { ...process.env } });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
function check(name, cond, detail = "") {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { failN++; console.log("  ✗ " + name + (detail ? "\n    " + detail.slice(0, 600) : "")); }
}
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
const example = path.join(ROOT, "examples", "games", "wanqing-liuyang.game.json");

console.log("help / version");
let r = run(["--help"]); check("--help exits 0 and lists build", r.code === 0 && r.out.includes("card2game build"), r.out);
r = run(["help"]); check("help exits 0", r.code === 0, r.out);
r = run(["version"]); check("version prints " + version, r.code === 0 && r.out.trim() === version, r.out);
r = run(["update"]); check("update prints update instructions", r.code === 0 && r.out.includes("git pull"), r.out);
r = run(["nope"]); check("unknown command exits non-zero", r.code !== 0, r.out);

console.log("templates");
r = run(["templates"]); check("templates lists 3 paradigms", r.code === 0 && ["text-rpg-character-card", "nomad-09-rv-companion", "rainy-camp-multi-oc"].every((id) => r.out.includes(id)), r.out);
r = run(["templates", "show", "rainy-camp-multi-oc"]); check("templates show", r.code === 0 && r.out.includes("雨夜营地"), r.out);
r = run(["templates", "scaffold", "nomad-09-rv-companion", "--out", "card-rv"]); check("templates scaffold", r.code === 0 && fs.existsSync(path.join(TMP, "card-rv", "template.json")), r.out);
r = run(["templates", "show", "missing"]); check("unknown template exits non-zero", r.code !== 0, r.out);

console.log("validate");
r = run(["validate", example]); check("real game passes", r.code === 0 && r.out.includes("通过"), r.out);
const good = JSON.parse(fs.readFileSync(example, "utf8"));
const bad = structuredClone(good);
bad.locations[1].backdropUrl = bad.locations[0].backdropUrl;
delete bad.locations[2].idleLoopUrl;
bad.title = "未命名文游";
bad.timeLabel = "第 0 回合";
bad.currentNarration = (bad.currentNarration || "") + "命运的齿轮开始转动。";
fs.writeFileSync(path.join(TMP, "bad.json"), JSON.stringify(bad));
r = run(["validate", "bad.json"]);
check("duplicated backdrop rejected", r.code !== 0 && r.out.includes("复用"), r.out);
check("missing loop rejected", r.out.includes("缺少专属动态循环"), r.out);
check("placeholder title rejected", r.out.includes("占位名"), r.out);
check("stuck time rejected", r.out.includes("第 0 回合"), r.out);
check("template phrase rejected", r.out.includes("命运的齿轮"), r.out);
const dir = path.join(TMP, "gamedir"); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, "game.json"), JSON.stringify(good));
r = run(["validate", "gamedir"]); check("validate accepts a directory", r.code === 0, r.out);
r = run(["validate", "bad.json", "--json"]); let parsed = null; try { parsed = JSON.parse(r.out); } catch {}
check("--json output is JSON", parsed && parsed.ok === false && parsed.errors.length >= 4, r.out);

console.log("input gates");
fs.writeFileSync(path.join(TMP, "short.txt"), "太短");
r = run(["build", "short.txt"]); check("too-short input rejected", r.code === 2 && r.out.includes("过短"), r.out);
fs.writeFileSync(path.join(TMP, "long.txt"), "小说内容".repeat(20000));
r = run(["build", "long.txt"]); check("oversized input rejected", r.code === 2 && r.out.includes("过长"), r.out);
r = run(["build", "file.pdf"]); check("unsupported format rejected", r.code !== 0, r.out);

console.log("deck");
r = run(["deck", "init", "deck-example", "--example", "nomad-rainy-camp"]); check("deck init --example", r.code === 0 && fs.existsSync(path.join(TMP, "deck-example", "deck.json")) && fs.existsSync(path.join(TMP, "deck-example", "DECK_COMPOSITION.md")), r.out);
r = run(["deck", "validate", "deck-example"]); check("reference deck passes", r.code === 0, r.out);
r = run(["deck", "init", "deck-new", "--cards", "nomad-09-rv-companion,rainy-camp-multi-oc", "--title", "测试卡组"]); check("deck init from templates", r.code === 0, r.out);
r = run(["deck", "validate", "deck-new/deck.json"]); check("scaffolded deck passes", r.code === 0, r.out);
const d = JSON.parse(fs.readFileSync(path.join(TMP, "deck-example", "deck.json"), "utf8"));
d.audio.continuous = false;
d.cards[1].standalone = false;
d.sharedState.npcLocations.ache = [{ card: "rv", roomOrZone: "rv02_kitchen" }, { card: "camp", roomOrZone: "bar_lounge" }];
d.portals.push({ from: { card: "rv", zone: "no_such_zone" }, to: { card: "camp" } });
fs.writeFileSync(path.join(TMP, "bad-deck.json"), JSON.stringify(d));
r = run(["deck", "validate", "bad-deck.json"]);
check("broken audio continuity rejected", r.code !== 0 && r.out.includes("continuous"), r.out);
check("non-standalone card rejected", r.out.includes("standalone"), r.out);
check("duplicated character location rejected", r.out.includes("实体守恒"), r.out);
check("unknown portal zone rejected", r.out.includes("no_such_zone"), r.out);
const one = structuredClone(JSON.parse(fs.readFileSync(path.join(TMP, "deck-example", "deck.json"), "utf8")));
one.cards = one.cards.slice(0, 1);
fs.writeFileSync(path.join(TMP, "one-card.json"), JSON.stringify(one));
r = run(["deck", "validate", "one-card.json"]); check("single-card deck rejected", r.code !== 0 && r.out.includes("至少"), r.out);

console.log("export");
r = run(["export", example, "--format", "html", "--out", "out.html"]); check("export html", r.code === 0 && fs.statSync(path.join(TMP, "out.html")).size > 10000, r.out);
r = run(["export", example, "--format", "c2g", "--out", "out.c2g.json"]); check("export c2g", r.code === 0 && JSON.parse(fs.readFileSync(path.join(TMP, "out.c2g.json"), "utf8")).format === "card2game-save-v1", r.out);

console.log("\n" + pass + " passed, " + failN + " failed");
fs.rmSync(TMP, { recursive: true, force: true });
process.exit(failN ? 1 : 0);
