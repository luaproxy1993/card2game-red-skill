// 街区守卫 — 双摇杆体素射击脚手架
// 结构参照 luaproxy1993/zamn-voxel-90s（《邻居快跑！僵尸来了》）：
//   · 微体素场景：只生成暴露面 + 顶点色 + 烘焙 AO，按区块合并
//   · 斜俯视跟随镜头，竖屏（aspect < 0.85）抬高机位、加大 FOV
//   · 电脑 WASD + 鼠标瞄准射击；手机左右半屏浮动双摇杆
//   · 波次推进、敌人 AI、受击顿帧、粒子、震屏、WebAudio 合成音效
//   · 通过 window.Card2GameCard 暴露 mount / resume / pause，供卡组宿主接入
import * as THREE from './vendor/three.module.min.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('game');
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- 配置
const ARENA = 22;                 // 场地半径（世界单位）
const VOX = 0.5;                  // 微体素边长
const WAVES = [
  { count: 8,  interval: 1.3, types: ['shamble'] },
  { count: 12, interval: 1.1, types: ['shamble', 'rush'] },
  { count: 16, interval: 0.95, types: ['shamble', 'rush', 'brute'] },
  { count: 20, interval: 0.8, types: ['rush', 'brute', 'spitter'] },
  { count: 26, interval: 0.65, types: ['shamble', 'rush', 'brute', 'spitter'] },
];
const ENEMY_TYPES = {
  shamble: { hp: 3, speed: 2.6, r: 0.55, dmg: 10, score: 100, color: 0x6fbf5a, scale: 1.0 },
  rush:    { hp: 2, speed: 4.6, r: 0.45, dmg: 8,  score: 140, color: 0xd96bd9, scale: 0.85 },
  brute:   { hp: 9, speed: 1.9, r: 0.85, dmg: 18, score: 260, color: 0xc0563a, scale: 1.45 },
  spitter: { hp: 4, speed: 2.2, r: 0.55, dmg: 9,  score: 200, color: 0x5aa8d9, scale: 1.0, ranged: true },
};
const NEIGHBOR_SPOTS = [[-12, -9], [13, -7], [-10, 11], [11, 12]];

// ---------------------------------------------------------------- 渲染器 / 场景 / 镜头
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); // 参考作品：DPR 上限 1.5
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x151126);
scene.fog = new THREE.Fog(0x151126, 48, 95);
const camera = new THREE.PerspectiveCamera(56, 9 / 16, 0.5, 240);
const camRig = { portrait: true, height: 36, zOffset: 22, lookShiftZ: 3.2 };

scene.add(new THREE.HemisphereLight(0xbcd4ff, 0x2c2238, 1.25));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.9);
sun.position.set(14, 30, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 80 });
sun.shadow.bias = -0.0008;
scene.add(sun);

function stageSize() {
  return { w: Math.max(240, stage.clientWidth || innerWidth), h: Math.max(320, stage.clientHeight || innerHeight) };
}
function updateCameraRig() {
  const { w, h } = stageSize();
  const aspect = w / h;
  camera.aspect = aspect;
  camRig.portrait = aspect < 0.85;
  if (camRig.portrait) {
    const t = THREE.MathUtils.clamp((0.62 - aspect) / (0.62 - 0.44), 0, 1);
    camera.fov = 56 + 2 * t;
    camRig.height = 37 + 3.5 * t;
    camRig.zOffset = 22 + 2 * t;
    camRig.lookShiftZ = 3.2 + 0.6 * t;
  } else {
    camera.fov = 45; camRig.height = 25.5; camRig.zOffset = 13.2; camRig.lookShiftZ = 0;
  }
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  syncStickVisibility();
}
window.addEventListener('resize', updateCameraRig);

// ---------------------------------------------------------------- 微体素：暴露面剔除 + 顶点色 + 烘焙 AO
const AO_CURVE = [1.0, 0.80, 0.62, 0.44];
const FACES = [
  { d: [1, 0, 0],  s: 0.92, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { d: [-1, 0, 0], s: 0.86, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { d: [0, 1, 0],  s: 1.00, c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { d: [0, -1, 0], s: 0.55, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { d: [0, 0, 1],  s: 0.96, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { d: [0, 0, -1], s: 0.80, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
class VoxelGrid {
  constructor() { this.cells = new Map(); }
  key(x, y, z) { return x + ',' + y + ',' + z; }
  set(x, y, z, color) { this.cells.set(this.key(x, y, z), new THREE.Color(color)); }
  has(x, y, z) { return this.cells.has(this.key(x, y, z)); }
  build(origin = [0, 0, 0], scale = VOX) {
    const pos = [], nor = [], col = [], idx = [];
    const tmp = new THREE.Color();
    for (const [k, color] of this.cells) {
      const [x, y, z] = k.split(',').map(Number);
      for (const f of FACES) {
        const [dx, dy, dz] = f.d;
        if (this.has(x + dx, y + dy, z + dz)) continue;
        // 面内两条切线方向，用来找 AO 邻居
        const axes = [0, 1, 2].filter((a) => f.d[a] === 0);
        const base = pos.length / 3;
        const ao = [];
        f.c.forEach((corner, ci) => {
          const su = corner[axes[0]] ? 1 : -1, sv = corner[axes[1]] ? 1 : -1;
          const n = [x + dx, y + dy, z + dz];
          const a1 = [...n]; a1[axes[0]] += su;
          const a2 = [...n]; a2[axes[1]] += sv;
          const ac = [...n]; ac[axes[0]] += su; ac[axes[1]] += sv;
          const s1 = this.has(...a1), s2 = this.has(...a2), sc = this.has(...ac);
          const occ = s1 && s2 ? 3 : (s1 ? 1 : 0) + (s2 ? 1 : 0) + (sc ? 1 : 0);
          ao.push(AO_CURVE[occ]);
          pos.push(origin[0] + (x + corner[0]) * scale, origin[1] + (y + corner[1]) * scale, origin[2] + (z + corner[2]) * scale);
          nor.push(dx, dy, dz);
          tmp.copy(color).multiplyScalar(f.s * AO_CURVE[occ]);
          col.push(tmp.r, tmp.g, tmp.b);
        });
        // 沿 AO 梯度翻转对角线，避免插值出 X 形暗纹
        if (ao[0] + ao[2] > ao[1] + ao[3]) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else idx.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }
}

// 可复现随机数
function mulberry32(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const obstacles = []; // {x, z, r}
function buildArena() {
  const rnd = mulberry32(1883);
  const grid = new VoxelGrid();
  const half = Math.round((ARENA + 3) / VOX);
  // 界外地面：一整块深色底，镜头看到地图外时不会露出虚空
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: 0x232b33 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -VOX - 0.02; outer.receiveShadow = true; scene.add(outer);
  for (let x = -half; x < half; x++) for (let z = -half; z < half; z++) {
    const wx = (x + 0.5) * VOX, wz = (z + 0.5) * VOX;
    const d = Math.hypot(wx, wz);
    const road = Math.abs(wx) < 2.2 || Math.abs(wz) < 2.2;
    let c = road ? 0x4a4658 : ((x + z) & 1 ? 0x3f6b3a : 0x46753f);
    if (d > ARENA) c = 0x2b2838;
    const n = rnd();
    const col = new THREE.Color(c).offsetHSL(0, 0, (n - 0.5) * 0.05);
    grid.set(x, -1, z, col);
    if (d > ARENA && d < ARENA + 1.6) { grid.set(x, 0, z, 0x6b6478); if (rnd() > 0.6) grid.set(x, 1, z, 0x5d566b); }
  }
  // 房子、树、路灯
  const houses = [[-14, -14, 0xc9684f], [14, -14, 0x5b7fb5], [-15, 14, 0xd2a24c], [15, 14, 0x8a6bb0]];
  for (const [hx, hz, wall] of houses) {
    const x0 = Math.round(hx / VOX), z0 = Math.round(hz / VOX);
    for (let x = x0 - 5; x < x0 + 5; x++) for (let z = z0 - 4; z < z0 + 4; z++) for (let y = 0; y < 6; y++) {
      const edge = x === x0 - 5 || x === x0 + 4 || z === z0 - 4 || z === z0 + 3;
      if (edge || y === 5) grid.set(x, y, z, y === 2 && edge && (x + z) % 3 === 0 ? 0xffe29a : wall);
    }
    for (let layer = 0; layer < 3; layer++) for (let x = x0 - 6 + layer; x < x0 + 6 - layer; x++) for (let z = z0 - 5 + layer; z < z0 + 5 - layer; z++) grid.set(x, 6 + layer, z, 0x5a2f3a);
    obstacles.push({ x: hx, z: hz, r: 3.1 });
  }
  for (const [tx, tz] of [[-7, -15], [7, 16], [-17, 2], [17, -2], [6, -6], [-6, 7]]) {
    const x0 = Math.round(tx / VOX), z0 = Math.round(tz / VOX);
    for (let y = 0; y < 4; y++) grid.set(x0, y, z0, 0x6b4a2e);
    for (let y = 4; y < 9; y++) { const r = y < 7 ? 3 : 2; for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) if (Math.abs(x) + Math.abs(z) <= r + 1) grid.set(x0 + x, y, z0 + z, (x + y + z) & 1 ? 0x2f7d45 : 0x37924f); }
    obstacles.push({ x: tx, z: tz, r: 0.7 });
  }
  for (const [lx, lz] of [[-3.2, -3.2], [3.2, 3.2]]) {
    const x0 = Math.round(lx / VOX), z0 = Math.round(lz / VOX);
    for (let y = 0; y < 8; y++) grid.set(x0, y, z0, 0x2a2a33);
    grid.set(x0, 8, z0, 0xfff0b0); grid.set(x0, 8, z0 + 1, 0xfff0b0);
    const lamp = new THREE.PointLight(0xffd28a, 18, 14, 1.6); lamp.position.set(lx, 4.2, lz); scene.add(lamp);
  }
  scene.add(grid.build());
}
buildArena();

// ---------------------------------------------------------------- 角色：体素小人
function voxelFigure({ skin, shirt, pants, hair }) {
  const g = new VoxelGrid();
  const s = 0.2;
  for (let x = -2; x <= 1; x++) for (let z = -1; z <= 0; z++) {
    for (let y = 0; y < 3; y++) g.set(x, y, z, pants);
    for (let y = 3; y < 7; y++) g.set(x, y, z, shirt);
    for (let y = 7; y < 10; y++) g.set(x, y, z, y >= 9 ? hair : skin);
  }
  for (let y = 3; y < 6; y++) { g.set(-3, y, 0, shirt); g.set(2, y, 0, shirt); g.set(-3, y, -1, shirt); g.set(2, y, -1, shirt); }
  g.set(-1, 8, 1, 0x1a1a22); g.set(0, 8, 1, 0x1a1a22); // 眼睛朝 +z
  const m = g.build([0, 0, 0], s);
  m.position.set(0, 0, 0);
  const wrap = new THREE.Group();
  m.position.set(0, 0, 0.0);
  wrap.add(m);
  // 居中
  m.position.x = 0.08; m.position.z = 0.08;
  return wrap;
}

const player = {
  group: voxelFigure({ skin: 0xf1c9a5, shirt: 0x3a7bd5, pants: 0x2b2f55, hair: 0x3b2618 }),
  x: 0, z: 0, r: 0.5, hp: 100, maxHp: 100, aim: 0, fireCd: 0, invuln: 0, step: 0,
};
const gun = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.9), new THREE.MeshLambertMaterial({ color: 0x2d3142 }));
gun.position.set(0.38, 0.95, 0.45);
player.group.add(gun);
scene.add(player.group);

// ---------------------------------------------------------------- 状态
const state = {
  mode: 'title', // title | playing | paused | won | lost
  wave: 0, score: 0, rescued: 0,
  toSpawn: 0, spawnTimer: 0, waveBreak: 0,
  enemies: [], bullets: [], enemyShots: [], particles: [], neighbors: [],
  shake: 0, hitStop: 0, time: 0, kills: 0,
};

// 邻居（救援目标）
for (const [nx, nz] of NEIGHBOR_SPOTS) {
  const fig = voxelFigure({ skin: 0xf1c9a5, shirt: 0xf2b134, pants: 0x6b4a2e, hair: 0x7a4a2a });
  fig.position.set(nx, 0, nz);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.1, 28), new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
  fig.add(ring);
  scene.add(fig);
  state.neighbors.push({ fig, ring, x: nx, z: nz, rescued: false });
}

// ---------------------------------------------------------------- 粒子（InstancedMesh）
const MAX_PARTICLES = 600;
const particleMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_PARTICLES);
particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
particleMesh.frustumCulled = false;
particleMesh.count = 0;
scene.add(particleMesh);
const _m = new THREE.Matrix4(), _c = new THREE.Color();
function burst(x, y, z, color, count = 10, speed = 7) {
  for (let i = 0; i < count && state.particles.length < MAX_PARTICLES; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
    state.particles.push({ x, y, z, vx: Math.cos(a) * v, vy: 2 + Math.random() * 4, vz: Math.sin(a) * v, life: 0.35 + Math.random() * 0.35, color });
  }
}
function updateParticles(dt) {
  const ps = state.particles;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    p.life -= dt;
    if (p.life <= 0) { ps.splice(i, 1); continue; }
    p.vy -= 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 0.08) { p.y = 0.08; p.vy *= -0.35; }
  }
  ps.forEach((p, i) => {
    const s = Math.max(0.2, p.life * 2.2);
    _m.makeScale(s, s, s).setPosition(p.x, p.y, p.z);
    particleMesh.setMatrixAt(i, _m);
    particleMesh.setColorAt(i, _c.setHex(p.color));
  });
  particleMesh.count = ps.length;
  particleMesh.instanceMatrix.needsUpdate = true;
  if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
}

// ---------------------------------------------------------------- 音效（WebAudio 合成，无需音频文件）
const sfx = {
  ctx: null, muted: false,
  unlock() { if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch {} } this.ctx?.resume?.(); },
  tone(freq, dur, type = 'square', gain = 0.06, slide = 0) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur = 0.12, gain = 0.08) {
    if (this.muted || !this.ctx) return;
    const n = Math.floor(this.ctx.sampleRate * dur), buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain(); src.buffer = buf; g.gain.value = gain;
    src.connect(g).connect(this.ctx.destination); src.start();
  },
  shoot() { this.tone(720, 0.07, 'square', 0.035, -420); },
  hit() { this.noise(0.06, 0.05); },
  kill() { this.tone(220, 0.18, 'sawtooth', 0.05, -150); this.noise(0.12, 0.06); },
  hurt() { this.tone(140, 0.25, 'sawtooth', 0.08, -80); },
  rescue() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.16, 'triangle', 0.07), i * 80)); },
  wave() { [392, 523, 659].forEach((f, i) => setTimeout(() => this.tone(f, 0.2, 'square', 0.04), i * 120)); },
};

// ---------------------------------------------------------------- 输入：键盘 + 鼠标 + 浮动双摇杆
const keys = new Set();
const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, used: false };
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === 'p' || k === 'escape') { if (state.mode === 'playing') pauseGame(); else if (state.mode === 'paused') resumeGame(); }
  if (k === 'm') toggleMute();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
stage.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; mouse.used = true; } });
stage.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && !e.target.closest('button')) { mouse.down = true; mouse.used = true; sfx.unlock(); } });
window.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') mouse.down = false; });

const stickMoveEl = $('stick-move'), stickAimEl = $('stick-aim');
const touchMove = { id: null, dx: 0, dy: 0, ox: 0, oy: 0 };
const touchAim = { id: null, dx: 0, dy: 0, ox: 0, oy: 0 };
const STICK_R = 44;
let isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
function syncStickVisibility() {
  const show = isTouchDevice || camRig.portrait;
  stickMoveEl.style.display = stickAimEl.style.display = show ? '' : 'none';
  if (show) {
    const sr = stage.getBoundingClientRect();
    if (touchMove.id === null) placeStick(stickMoveEl, touchMove, sr.left + sr.width * 0.22, sr.bottom - 150);
    if (touchAim.id === null) placeStick(stickAimEl, touchAim, sr.left + sr.width * 0.78, sr.bottom - 150);
    stickMoveEl.classList.add('on'); stickAimEl.classList.add('on');
  }
}
function placeStick(el, t, cx, cy) { el.style.left = cx + 'px'; el.style.top = cy + 'px'; t.ox = cx; t.oy = cy; }
function moveKnob(el, t, cx, cy, isAim) {
  let dx = cx - t.ox, dy = cy - t.oy;
  const len = Math.hypot(dx, dy);
  if (len > STICK_R) { dx *= STICK_R / len; dy *= STICK_R / len; }
  el.querySelector('.knob').style.transform = `translate(${dx}px, ${dy}px)`;
  t.dx = dx / STICK_R; t.dy = dy / STICK_R;
  if (isAim) el.classList.toggle('firing', Math.hypot(t.dx, t.dy) > 0.25);
}
function resetStick(el, t) { t.id = null; t.dx = 0; t.dy = 0; el.querySelector('.knob').style.transform = ''; el.classList.remove('firing'); }
stage.addEventListener('touchstart', (e) => {
  sfx.unlock(); isTouchDevice = true;
  if (state.mode !== 'playing') return;
  const sr = stage.getBoundingClientRect();
  for (const t of e.changedTouches) {
    if (t.target.closest && t.target.closest('button, .overlay')) continue;
    e.preventDefault();
    if (t.clientX - sr.left < sr.width * 0.5) {
      if (touchMove.id === null) { touchMove.id = t.identifier; placeStick(stickMoveEl, touchMove, t.clientX, t.clientY); moveKnob(stickMoveEl, touchMove, t.clientX, t.clientY, false); }
    } else if (touchAim.id === null) { touchAim.id = t.identifier; placeStick(stickAimEl, touchAim, t.clientX, t.clientY); moveKnob(stickAimEl, touchAim, t.clientX, t.clientY, true); }
  }
}, { passive: false });
window.addEventListener('touchmove', (e) => {
  if (touchMove.id === null && touchAim.id === null) return;
  for (const t of e.changedTouches) {
    if (t.identifier === touchMove.id) { moveKnob(stickMoveEl, touchMove, t.clientX, t.clientY, false); e.preventDefault(); }
    if (t.identifier === touchAim.id) { moveKnob(stickAimEl, touchAim, t.clientX, t.clientY, true); e.preventDefault(); }
  }
}, { passive: false });
function endTouch(e) { for (const t of e.changedTouches) { if (t.identifier === touchMove.id) resetStick(stickMoveEl, touchMove); if (t.identifier === touchAim.id) resetStick(stickAimEl, touchAim); } syncStickVisibility(); }
window.addEventListener('touchend', endTouch);
window.addEventListener('touchcancel', endTouch);

// 鼠标射线落到地面，得到瞄准点
const raycaster = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _hit = new THREE.Vector3();
function mouseGroundPoint() {
  const r = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((mouse.x - r.left) / r.width) * 2 - 1, -((mouse.y - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray.intersectPlane(ground, _hit) ? _hit.clone() : null;
}

// ---------------------------------------------------------------- 波次与敌人
function banner(text, ms = 1400) { const b = $('banner'); b.textContent = text; b.hidden = false; clearTimeout(banner.t); banner.t = setTimeout(() => { b.hidden = true; }, ms); }
function startWave(i) {
  state.wave = i;
  const w = WAVES[i];
  state.toSpawn = w.count; state.spawnTimer = 0.6;
  banner(`第 ${i + 1} 波`); sfx.wave();
  updateHud();
}
function spawnEnemy(typeId) {
  const def = ENEMY_TYPES[typeId];
  const a = Math.random() * Math.PI * 2, d = ARENA - 1.5;
  const e = {
    type: typeId, def, hp: def.hp, x: Math.cos(a) * d, z: Math.sin(a) * d, flash: 0, bob: Math.random() * 6, fireCd: 1 + Math.random(),
    group: voxelFigure({ skin: def.color, shirt: def.color, pants: new THREE.Color(def.color).multiplyScalar(0.6).getHex(), hair: 0x222222 }),
  };
  e.group.scale.setScalar(def.scale);
  e.materials = [];
  e.group.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); e.materials.push(o.material); } });
  scene.add(e.group);
  state.enemies.push(e);
}
function killEnemy(e, i) {
  burst(e.x, 0.9, e.z, e.def.color, e.def.scale > 1.2 ? 26 : 14, 8);
  scene.remove(e.group);
  state.enemies.splice(i, 1);
  state.score += e.def.score; state.kills++;
  state.hitStop = Math.max(state.hitStop, e.def.scale > 1.2 ? 0.09 : 0.045);
  state.shake = Math.max(state.shake, e.def.scale > 1.2 ? 0.5 : 0.22);
  sfx.kill();
}

const bulletGeo = new THREE.BoxGeometry(0.16, 0.16, 0.55);
const bulletMat = new THREE.MeshBasicMaterial({ color: 0xfff1a8 });
function shoot(angle) {
  const b = new THREE.Mesh(bulletGeo, bulletMat);
  const x = player.x + Math.sin(angle) * 0.8, z = player.z + Math.cos(angle) * 0.8;
  b.position.set(x, 0.95, z); b.rotation.y = angle;
  scene.add(b);
  state.bullets.push({ mesh: b, x, z, vx: Math.sin(angle) * 26, vz: Math.cos(angle) * 26, life: 1.1 });
  burst(x, 0.95, z, 0xffe08a, 3, 3);
  sfx.shoot();
}
const shotGeo = new THREE.SphereGeometry(0.22, 8, 6);
const shotMat = new THREE.MeshBasicMaterial({ color: 0x7fd4ff });

function blocked(x, z, r) {
  if (Math.hypot(x, z) > ARENA - r) return true;
  return obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + r);
}
function moveWithSlide(ent, dx, dz, r) {
  if (!blocked(ent.x + dx, ent.z, r)) ent.x += dx;
  if (!blocked(ent.x, ent.z + dz, r)) ent.z += dz;
}

// ---------------------------------------------------------------- 主循环
function update(dt) {
  state.time += dt;
  // 移动
  let mx = 0, mz = 0;
  if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
  if (keys.has('d') || keys.has('arrowright')) mx += 1;
  if (keys.has('w') || keys.has('arrowup')) mz -= 1;
  if (keys.has('s') || keys.has('arrowdown')) mz += 1;
  if (touchMove.id !== null) { mx += touchMove.dx; mz += touchMove.dy; }
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const speed = 7.2;
  moveWithSlide(player, mx * speed * dt, mz * speed * dt, player.r);
  if (ml > 0.1) player.step += dt * 12;

  // 瞄准
  let firing = false;
  if (touchAim.id !== null && Math.hypot(touchAim.dx, touchAim.dy) > 0.25) {
    player.aim = Math.atan2(touchAim.dx, touchAim.dy); firing = true; mouse.used = false;
  } else if (mouse.used) {
    const p = mouseGroundPoint();
    if (p) player.aim = Math.atan2(p.x - player.x, p.z - player.z);
    firing = mouse.down || keys.has(' ');
  } else if (ml > 0.1) {
    player.aim = Math.atan2(mx, mz); firing = keys.has(' ');
  } else firing = keys.has(' ');
  // 自动朝最近敌人开火（手机上右摇杆轻推也算瞄准）
  player.fireCd -= dt;
  if (firing && player.fireCd <= 0) { shoot(player.aim); player.fireCd = 0.16; }

  player.group.position.set(player.x, Math.abs(Math.sin(player.step)) * (ml > 0.1 ? 0.08 : 0), player.z);
  player.group.rotation.y = player.aim;
  player.invuln = Math.max(0, player.invuln - dt);

  // 子弹
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.x += b.vx * dt; b.z += b.vz * dt; b.life -= dt;
    let dead = b.life <= 0 || blocked(b.x, b.z, 0.05);
    for (let j = state.enemies.length - 1; j >= 0 && !dead; j--) {
      const e = state.enemies[j];
      if (Math.hypot(b.x - e.x, b.z - e.z) < e.def.r * e.def.scale + 0.2) {
        e.hp -= 1; e.flash = 0.1; dead = true;
        burst(b.x, 0.9, b.z, 0xffffff, 4, 4); sfx.hit();
        e.x += b.vx * 0.004; e.z += b.vz * 0.004;
        if (e.hp <= 0) killEnemy(e, j);
      }
    }
    if (dead) { scene.remove(b.mesh); state.bullets.splice(i, 1); } else b.mesh.position.set(b.x, 0.95, b.z);
  }

  // 敌人
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    const dx = player.x - e.x, dz = player.z - e.z, d = Math.hypot(dx, dz) || 1;
    let vx = dx / d, vz = dz / d;
    if (e.def.ranged && d < 9) { vx *= -0.6; vz *= -0.6; }
    // 简单避让同伴
    for (const o of state.enemies) { if (o === e) continue; const ox = e.x - o.x, oz = e.z - o.z, od = Math.hypot(ox, oz); if (od < 1.1 && od > 0) { vx += ox / od * 0.6; vz += oz / od * 0.6; } }
    const vl = Math.hypot(vx, vz) || 1;
    moveWithSlide(e, vx / vl * e.def.speed * dt, vz / vl * e.def.speed * dt, e.def.r * e.def.scale);
    e.bob += dt * (e.type === 'rush' ? 14 : 8);
    e.group.position.set(e.x, Math.abs(Math.sin(e.bob)) * 0.1, e.z);
    e.group.rotation.y = Math.atan2(dx, dz);
    if (e.flash > 0) { e.flash -= dt; e.materials.forEach((m) => m.emissive?.setHex(e.flash > 0 ? 0xffffff : 0x000000)); }
    if (e.def.ranged) {
      e.fireCd -= dt;
      if (e.fireCd <= 0 && d < 16) {
        e.fireCd = 2.2;
        const s = new THREE.Mesh(shotGeo, shotMat); s.position.set(e.x, 1, e.z); scene.add(s);
        state.enemyShots.push({ mesh: s, x: e.x, z: e.z, vx: dx / d * 8, vz: dz / d * 8, life: 3 });
      }
    }
    if (d < e.def.r * e.def.scale + player.r && player.invuln <= 0) hurtPlayer(e.def.dmg);
  }
  for (let i = state.enemyShots.length - 1; i >= 0; i--) {
    const s = state.enemyShots[i];
    s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt;
    let dead = s.life <= 0 || blocked(s.x, s.z, 0.1);
    if (!dead && Math.hypot(s.x - player.x, s.z - player.z) < player.r + 0.25) { dead = true; if (player.invuln <= 0) hurtPlayer(9); }
    if (dead) { scene.remove(s.mesh); state.enemyShots.splice(i, 1); } else s.mesh.position.set(s.x, 1, s.z);
  }

  // 救援邻居
  for (const n of state.neighbors) {
    if (n.rescued) continue;
    n.ring.rotation.z += dt;
    n.fig.position.y = Math.sin(state.time * 3) * 0.05;
    if (Math.hypot(n.x - player.x, n.z - player.z) < 1.3) {
      n.rescued = true; state.rescued++; state.score += 500;
      burst(n.x, 1, n.z, 0xffc857, 24, 7); sfx.rescue(); banner('救出一位邻居！', 1100);
    }
  }
  for (const n of state.neighbors) if (n.rescued) { // 跟着玩家跑向安全处
    const dx = player.x - n.x, dz = player.z - n.z, d = Math.hypot(dx, dz);
    if (d > 1.8) { n.x += dx / d * 5.5 * dt; n.z += dz / d * 5.5 * dt; }
    n.fig.position.set(n.x, 0, n.z); n.ring.visible = false;
  }

  // 刷怪与波次推进
  const w = WAVES[state.wave];
  if (state.toSpawn > 0) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      const t = w.types[Math.floor(Math.random() * w.types.length)];
      spawnEnemy(t); state.toSpawn--; state.spawnTimer = w.interval;
    }
  } else if (state.enemies.length === 0) {
    if (state.wave >= WAVES.length - 1) return endGame(true);
    state.waveBreak += dt;
    if (state.waveBreak === dt) banner('这一波守住了', 1200);
    if (state.waveBreak > 2.4) { state.waveBreak = 0; startWave(state.wave + 1); }
  }
  updateHud();
}
function hurtPlayer(dmg) {
  player.hp = Math.max(0, player.hp - dmg);
  player.invuln = 0.7;
  state.shake = Math.max(state.shake, 0.6);
  state.hitStop = Math.max(state.hitStop, 0.06);
  burst(player.x, 1, player.z, 0xff4f7b, 12, 6);
  sfx.hurt();
  if (player.hp <= 0) endGame(false);
}
function updateHud() {
  $('hp-fill').style.width = (player.hp / player.maxHp * 100) + '%';
  $('wave-label').textContent = `第 ${state.wave + 1} / ${WAVES.length} 波 · 邻居 ${state.rescued}/${state.neighbors.length}`;
  $('score-label').textContent = state.score + ' 分';
}

// ---------------------------------------------------------------- 流程
const overlay = $('overlay');
function showOverlay(title, text, btn) { $('overlay-title').textContent = title; $('overlay-text').textContent = text; $('btn-start').textContent = btn; overlay.hidden = false; }
function clearField() {
  for (const e of state.enemies) scene.remove(e.group);
  for (const b of state.bullets) scene.remove(b.mesh);
  for (const s of state.enemyShots) scene.remove(s.mesh);
  state.enemies = []; state.bullets = []; state.enemyShots = []; state.particles = [];
}
function startGame() {
  sfx.unlock();
  clearField();
  Object.assign(player, { x: 0, z: 0, hp: player.maxHp, invuln: 1 });
  state.score = 0; state.kills = 0; state.rescued = 0; state.waveBreak = 0;
  state.neighbors.forEach((n, i) => { n.rescued = false; n.x = NEIGHBOR_SPOTS[i][0]; n.z = NEIGHBOR_SPOTS[i][1]; n.fig.position.set(n.x, 0, n.z); n.ring.visible = true; });
  overlay.hidden = true;
  state.mode = 'playing';
  startWave(0);
  ensureLoop();
}
function pauseGame() { if (state.mode !== 'playing') return; state.mode = 'paused'; showOverlay('暂停', '喘口气，街区还等着你。', '继续'); }
function resumeGame() { if (state.mode !== 'paused') return; state.mode = 'playing'; overlay.hidden = true; ensureLoop(); }
function endGame(won) {
  state.mode = won ? 'won' : 'lost';
  const text = won ? `五波怪物全部挡回去了，救出 ${state.rescued} 位邻居，得分 ${state.score}。` : `你被怪物围住了，撑到第 ${state.wave + 1} 波，得分 ${state.score}。`;
  showOverlay(won ? '街区守住了！' : '守卫失败', text, '再来一局');
  writeDeckResult(won);
}
$('btn-start').addEventListener('click', () => { if (state.mode === 'paused') resumeGame(); else startGame(); });
$('btn-pause').addEventListener('click', () => { if (state.mode === 'playing') pauseGame(); else if (state.mode === 'paused') resumeGame(); });
function toggleMute() { sfx.muted = !sfx.muted; $('btn-mute').textContent = sfx.muted ? '×' : '♪'; }
$('btn-mute').addEventListener('click', toggleMute);

// ---------------------------------------------------------------- 卡组接入：共享账本（战利品 / 奖励）
// 账本格式与 specs/deck-composition.md 一致：resources / recentEvents 原样透传其他卡的字段。
const LEDGER_KEY = 'dokideck:shared-ledger';
function writeDeckResult(won) {
  try {
    const ledger = JSON.parse(localStorage.getItem(LEDGER_KEY) || '{}');
    ledger.resources = ledger.resources || {};
    ledger.recentEvents = ledger.recentEvents || [];
    const loot = Math.floor(state.score / 250);
    ledger.resources.arcadeTickets = (ledger.resources.arcadeTickets || 0) + loot;
    ledger.resources.rescuedNeighbors = Math.max(ledger.resources.rescuedNeighbors || 0, state.rescued);
    ledger.recentEvents.push({ ts: Date.now(), card: 'shooter', text: won ? `街区守卫通关，带回 ${loot} 张街机券` : `街区守卫撑到第 ${state.wave + 1} 波，带回 ${loot} 张街机券` });
    ledger.recentEvents = ledger.recentEvents.slice(-30);
    localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger));
    window.parent?.postMessage?.({ type: 'dokideck:ledger', card: 'shooter', ledger }, '*');
  } catch {}
}

// ---------------------------------------------------------------- 渲染
const camPos = new THREE.Vector3(0, camRig.height, camRig.zOffset);
let raf = 0, last = performance.now(), hostPaused = false;
function frame(now) {
  raf = 0;
  const raw = Math.min(0.05, (now - last) / 1000); last = now;
  let dt = raw;
  if (state.mode === 'playing' && !hostPaused) {
    if (state.hitStop > 0) { state.hitStop -= raw; dt = raw * 0.08; } // 受击顿帧
    update(dt);
  }
  updateParticles(state.mode === 'playing' ? dt : raw * 0.3);

  // 玩家贴近地图边缘时，镜头停在边界内，避免大片界外虚空占满竖屏
  const lim = ARENA - (camRig.portrait ? 9 : 6);
  const fx = THREE.MathUtils.clamp(player.x, -lim, lim), fz = THREE.MathUtils.clamp(player.z, -lim - 3, lim);
  const lookZ = fz + camRig.lookShiftZ;
  const target = new THREE.Vector3(fx, camRig.height, lookZ - camRig.lookShiftZ + camRig.zOffset);
  camPos.lerp(target, 1 - Math.pow(0.001, raw));
  camera.position.copy(camPos);
  if (state.shake > 0) { state.shake = Math.max(0, state.shake - raw * 2.2); camera.position.x += (Math.random() - 0.5) * state.shake; camera.position.z += (Math.random() - 0.5) * state.shake; }
  camera.lookAt(fx, 0.5, lookZ);
  renderer.render(scene, camera);
  if (!hostPaused) raf = requestAnimationFrame(frame);
}
function ensureLoop() { if (!raf && !hostPaused) { last = performance.now(); raf = requestAnimationFrame(frame); } }

updateCameraRig();
updateHud();
ensureLoop();

// ---------------------------------------------------------------- Deck 插座：mount / resume / pause
const card = {
  id: 'shooter',
  mounted: true,
  mount() { this.mounted = true; updateCameraRig(); ensureLoop(); },
  pause() {
    hostPaused = true;
    if (raf) cancelAnimationFrame(raf); raf = 0;
    if (state.mode === 'playing') { state.mode = 'paused'; this._wasPlaying = true; }
    endTouch({ changedTouches: [] });
  },
  resume() {
    hostPaused = false;
    if (this._wasPlaying) { this._wasPlaying = false; state.mode = 'playing'; }
    updateCameraRig(); ensureLoop();
  },
  getState() { return { mode: state.mode, wave: state.wave + 1, score: state.score, rescued: state.rescued }; },
};
window.Card2GameCard = card;
window.addEventListener('message', (e) => {
  const t = e.data && e.data.type;
  if (t === 'dokideck:pause') card.pause();
  if (t === 'dokideck:resume') card.resume();
});
document.addEventListener('visibilitychange', () => { if (document.hidden && state.mode === 'playing') pauseGame(); });
