#!/usr/bin/env node
// Make the bundled browser engine able to grab still frames in Node (uses ffmpeg via vendor/node-frame-shim.mjs).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const p = path.join(ROOT, "vendor", "card2game-engine.mjs");
let s = fs.readFileSync(p, "utf8");
const marker = "async function extractCrispFrameFromVideoUrl(videoUrl, opts) {";
if (!s.includes(marker)) { console.error("engine marker missing; check upstream changes"); process.exit(1); }
if (!s.includes("node-frame-shim")) {
  s = 'import { extractFrameWithFfmpeg as __c2gNodeFrame } from "./node-frame-shim.mjs";\n' + s;
  s = s.replace(marker, marker + '\n  if (typeof document === "undefined") return __c2gNodeFrame(videoUrl, opts);');
  fs.writeFileSync(p, s);
}
s = fs.readFileSync(p, "utf8").split("import.meta.env.BASE_URL").join(JSON.stringify("/"));
fs.writeFileSync(p, s);
console.log("✓ Node 截帧补丁已应用");
