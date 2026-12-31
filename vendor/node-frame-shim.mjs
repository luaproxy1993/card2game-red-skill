// Node replacement for the browser canvas frame grabber used by the bundled engine.
// The engine turns a 1-second PixVerse "image" video into a still JPEG; in Node we do that with ffmpeg.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

let ffmpegOk;
export function hasFfmpeg() {
  if (ffmpegOk === undefined) {
    try { execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-version"], { stdio: "ignore" }); ffmpegOk = true; }
    catch { ffmpegOk = false; }
  }
  return ffmpegOk;
}

function probeDuration(file) {
  try {
    const out = execFileSync(process.env.FFPROBE_PATH || "ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim();
    const d = Number(out);
    return Number.isFinite(d) && d > 0.15 ? d : 1;
  } catch { return 1; }
}

function grayStats(file) {
  // decode to 64x64 gray and compute mean / range / sharpness (Laplacian variance)
  const buf = execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=64:64,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1 << 20 });
  const n = 64;
  let min = 255, max = 0, sum = 0;
  for (const v of buf) { if (v < min) min = v; if (v > max) max = v; sum += v; }
  let lap = 0, cnt = 0;
  for (let y = 8; y < 40; y++) for (let x = 13; x < 51; x++) {
    const i = y * n + x;
    lap += Math.abs(4 * buf[i] - buf[i - 1] - buf[i + 1] - buf[i - n] - buf[i + n]);
    cnt++;
  }
  return { avg: sum / buf.length, range: max - min, sharp: cnt ? lap / cnt : 0 };
}

export async function extractFrameWithFfmpeg(videoUrl, opts) {
  if (!hasFfmpeg()) {
    throw new Error("在命令行生成画面需要 ffmpeg（用于从 PixVerse 生成结果中截取清晰画面）。请安装 ffmpeg 后重试，或改用线上版 https://card2game.pages.dev 生成。");
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "c2g-frame-"));
  try {
    const src = path.join(dir, "seed.mp4");
    if (/^https?:/i.test(videoUrl)) {
      const r = await fetch(videoUrl);
      if (!r.ok) throw new Error(`下载生成结果失败（HTTP ${r.status}）`);
      fs.writeFileSync(src, Buffer.from(await r.arrayBuffer()));
    } else if (videoUrl.startsWith("data:")) {
      fs.writeFileSync(src, Buffer.from(videoUrl.slice(videoUrl.indexOf(",") + 1), "base64"));
    } else {
      fs.copyFileSync(videoUrl, src);
    }
    const dur = probeDuration(src);
    const fractions = opts?.preferSettled === false ? [0.25, 0.5, 0.75] : [0.45, 0.65, 0.82, 0.94];
    let best = null;
    let blank = 0;
    fractions.forEach((f, i) => {
      const t = Math.min(Math.max(0.08, dur - 0.04), Math.max(0.08, dur * f));
      const out = path.join(dir, `f${i}.jpg`);
      try {
        execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-v", "error", "-y", "-ss", t.toFixed(3), "-i", src, "-frames:v", "1", "-vf", "scale='min(1080,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease", "-q:v", "2", out]);
        const s = grayStats(out);
        if (s.avg < 4 || s.range < 8) { blank++; return; }
        if (!best || s.sharp > best.sharp) best = { out, sharp: s.sharp };
      } catch { /* try next candidate */ }
    });
    if (!best) throw new Error(blank ? "提取到的画面为空白或纯黑帧，已阻止继续处理" : "未能提取到清晰的主视觉帧");
    return new Blob([fs.readFileSync(best.out)], { type: "image/jpeg" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
