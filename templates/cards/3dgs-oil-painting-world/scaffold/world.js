// 雾中孤岛 — 3DGS 油画空间脚手架
// 结构参照 luaproxy1993/isle-of-the-dead-3dgs（《死亡岛 1883》）：
//   · Three.js + WebGL2；油画笔触用朝向表面 / 朝向镜头混合的各向异性高斯泼溅面片渲染
//   · 可加载标准 .splat（32 字节/点）或 3DGS .ply（binary_little_endian）；没有文件时用程序生成的分层笔触孤岛
//   · 乘舟导览（自动镜头）+ 自由环绕 + 视角预设
//   · 金色呼吸光点热点：点击展开岛上故事，并用 WebAudio 合成一声钟 / 水声
//   · 雾、浮尘、水面波光；按设备分档 DPR；静止 5 秒隐藏界面
//   · window.Card2GameCard 暴露 mount / resume / pause，供卡组宿主接入
import * as THREE from './vendor/three.module.min.js';

const canvas = document.getElementById('world');
const $ = (id) => document.getElementById(id);
const CFG = await fetch('./world.config.json').then((r) => r.json()).catch(() => ({}));

// ------------------------------------------------------------ 设备分档（参照 device.ts）
const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || innerWidth <= 768;
const dprCap = isMobile ? 1.5 : 2;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const FOG = new THREE.Color(CFG.fogColor || '#8d99a6');
scene.background = FOG;
scene.fog = new THREE.FogExp2(FOG, 0.012);
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xc9d6e2, 0x2a2f33, 1.1));
const sun = new THREE.DirectionalLight(0xffe2b8, 1.4);
sun.position.set(-18, 26, 14);
scene.add(sun);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 竖屏时稍微拉远视野，保证孤岛完整入画
  camera.fov = camera.aspect < 0.8 ? 56 : 42;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------ 笔触泼溅渲染器
const splatVert = /* glsl */ `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aScale;
attribute vec3 aColor;
attribute float aAlpha;
attribute float aBillboard;
uniform float uScaleMul;
uniform float uTime;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying float vLight;
void main() {
  vUv = uv * 2.0 - 1.0;
  vColor = aColor;
  vAlpha = aAlpha;
  vec3 n = normalize(aNormal);
  vec3 upRef = abs(n.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 T = normalize(cross(upRef, n));
  vec3 B = normalize(cross(n, T));
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 ax = normalize(mix(T, camRight, aBillboard));
  vec3 ay = normalize(mix(B, camUp, aBillboard));
  vec2 rad = aScale * uScaleMul;
  vec3 p = aPos + n * 0.01 + ax * position.x * rad.x + ay * position.y * rad.y;
  vLight = 0.62 + 0.38 * max(dot(n, normalize(vec3(-0.5, 0.8, 0.4))), 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const splatFrag = /* glsl */ `
uniform float uOpacity;
uniform float uSoft;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying float vLight;
void main() {
  // 高斯衰减：中心厚、边缘羽化，叠起来像一层层油画笔触
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0) discard;
  float g = exp(-r2 * mix(3.2, 1.6, uSoft));
  float a = g * vAlpha * uOpacity;
  if (a < 0.02) discard;
  // 笔触内部的细微明暗变化
  float brush = 0.94 + 0.06 * sin(vUv.x * 9.0 + vUv.y * 3.0);
  gl_FragColor = vec4(vColor * vLight * brush, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function makeSplatMesh(data, { scaleMul = 1, opacity = 1, soft = 0 } = {}) {
  const n = data.count;
  const quad = new THREE.PlaneGeometry(2, 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(data.pos, 3));
  geo.setAttribute('aNormal', new THREE.InstancedBufferAttribute(data.normal, 3));
  geo.setAttribute('aScale', new THREE.InstancedBufferAttribute(data.scale, 2));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(data.color, 3));
  geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(data.alpha, 1));
  geo.setAttribute('aBillboard', new THREE.InstancedBufferAttribute(data.billboard, 1));
  geo.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    vertexShader: splatVert, fragmentShader: splatFrag,
    uniforms: { uScaleMul: { value: scaleMul }, uTime: { value: 0 }, uOpacity: { value: opacity }, uSoft: { value: soft } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

// ------------------------------------------------------------ 程序生成：分层笔触孤岛
function mulberry32(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = mulberry32(1883);
const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.2;

// 岛的高度场：两座陡崖夹着中间的柏树林，前面一道低矮石堤
function islandShape(x, z) {
  const e = (x / 15) ** 2 + (z / 9) ** 2;
  if (e > 1) return null;
  const cliffL = 11 * Math.exp(-(((x + 7) / 4.2) ** 2 + ((z + 0.5) / 6) ** 2));
  const cliffR = 12.5 * Math.exp(-(((x - 6.5) / 3.8) ** 2 + ((z - 0.5) / 6.2) ** 2));
  const ridge = 3.2 * Math.exp(-((x / 6) ** 2 + (z / 5) ** 2));
  const edge = Math.pow(1 - e, 0.45);
  return (1.2 + cliffL + cliffR + ridge) * edge;
}
const rockA = new THREE.Color('#b56a45'), rockB = new THREE.Color('#d99a62'), rockC = new THREE.Color('#6e4a3e'), rockD = new THREE.Color('#e8c08a');
const cypressA = new THREE.Color('#14201f'), cypressB = new THREE.Color('#23352c'), cypressC = new THREE.Color('#3b4a36');

function buildProceduralSplats() {
  const pos = [], normal = [], scale = [], color = [], alpha = [], billboard = [];
  const c = new THREE.Color();
  const push = (p, n, s, col, a, bb) => { pos.push(...p); normal.push(...n); scale.push(...s); color.push(col.r, col.g, col.b); alpha.push(a); billboard.push(bb); };
  const density = isMobile ? 0.55 : 1;
  // 岩壁与地面
  const N = Math.floor(26000 * density);
  for (let i = 0; i < N; i++) {
    const x = (rnd() * 2 - 1) * 15.5, z = (rnd() * 2 - 1) * 9.5;
    const h = islandShape(x, z);
    if (h === null) continue;
    const hx = (islandShape(x + 0.3, z) ?? h) - (islandShape(x - 0.3, z) ?? h);
    const hz = (islandShape(x, z + 0.3) ?? h) - (islandShape(x, z - 0.3) ?? h);
    const n = new THREE.Vector3(-hx, 0.6, -hz).normalize();
    const steep = 1 - n.y;
    const y = rnd() * h;
    const t = y / Math.max(h, 0.01);
    c.copy(rockC).lerp(rockA, Math.min(1, t * 1.3)).lerp(rockB, rnd() * 0.5).lerp(rockD, Math.max(0, t - 0.6) * rnd());
    if (steep < 0.25 && t > 0.85) c.lerp(cypressB, 0.35); // 崖顶薄土
    c.offsetHSL(gauss() * 0.01, gauss() * 0.04, gauss() * 0.05);
    const vertical = steep > 0.35;
    push([x + gauss() * 0.1, y, z + gauss() * 0.1], vertical ? [n.x, n.y * 0.4, n.z] : [0, 1, 0],
      vertical ? [0.22 + rnd() * 0.25, 0.6 + rnd() * 0.9] : [0.5 + rnd() * 0.5, 0.35 + rnd() * 0.3], c, 0.95, vertical ? 0.05 : 0.1);
  }
  // 柏树：中间一片高耸的深色火炬形树冠
  const trees = [];
  for (let i = 0; i < 34; i++) {
    const x = gauss() * 3.2, z = gauss() * 2.4 - 0.5;
    const base = islandShape(x, z);
    if (base === null || base < 2.5) continue;
    trees.push([x, base, z, 7 + rnd() * 6]);
  }
  for (const [tx, ty, tz, th] of trees) {
    const M = Math.floor(420 * density);
    for (let i = 0; i < M; i++) {
      const t = rnd();
      const y = ty + t * th;
      const r = (1 - t) * (0.9 + th * 0.05) * (0.6 + rnd() * 0.5) + 0.05;
      const a = rnd() * Math.PI * 2;
      const x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r;
      c.copy(cypressA).lerp(cypressB, rnd() * 0.8).lerp(cypressC, Math.max(0, Math.cos(a)) * 0.5 * rnd());
      push([x, y, z], [Math.cos(a), 0.2, Math.sin(a)], [0.18 + rnd() * 0.15, 0.55 + rnd() * 0.6], c, 0.92, 0.5);
    }
  }
  // 石堤与登岛石阶（前方临水）
  for (let i = 0; i < Math.floor(1800 * density); i++) {
    const x = (rnd() * 2 - 1) * 4.5, z = 7.2 + rnd() * 2.2;
    c.set('#9a8f7c').lerp(new THREE.Color('#c9bda4'), rnd() * 0.6).offsetHSL(0, 0, gauss() * 0.04);
    push([x, 0.3 + rnd() * 0.9, z], [0, 0.6, 0.8], [0.35 + rnd() * 0.3, 0.18 + rnd() * 0.12], c, 0.95, 0.1);
  }
  // 崖壁上的方形墓门
  for (const [dx, dz, face] of [[-6.2, 5.2, 1], [5.6, 5.6, 1]]) {
    const base = 2.2;
    for (let i = 0; i < 260; i++) {
      const x = dx + (rnd() - 0.5) * 1.6, y = base + rnd() * 2.8;
      c.set(rnd() > 0.15 ? '#1a1716' : '#4a3a30');
      push([x, y, dz + face * 0.15], [0, 0, face], [0.18, 0.22], c, 1, 0.02);
    }
  }
  const count = alpha.length;
  return { count, pos: new Float32Array(pos), normal: new Float32Array(normal), scale: new Float32Array(scale), color: new Float32Array(color), alpha: new Float32Array(alpha), billboard: new Float32Array(billboard), trees };
}

// ------------------------------------------------------------ 外部泼溅文件：.splat / 3DGS .ply
function parseSplat(buf) {
  const n = Math.floor(buf.byteLength / 32), dv = new DataView(buf);
  const pos = new Float32Array(n * 3), normal = new Float32Array(n * 3), scale = new Float32Array(n * 2), color = new Float32Array(n * 3), alpha = new Float32Array(n), billboard = new Float32Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    const o = i * 32;
    pos[i * 3] = dv.getFloat32(o, true); pos[i * 3 + 1] = dv.getFloat32(o + 4, true); pos[i * 3 + 2] = dv.getFloat32(o + 8, true);
    const sx = dv.getFloat32(o + 12, true), sy = dv.getFloat32(o + 16, true), sz = dv.getFloat32(o + 20, true);
    const s = [sx, sy, sz].sort((a, b) => b - a);
    scale[i * 2] = s[0]; scale[i * 2 + 1] = s[1];
    color[i * 3] = dv.getUint8(o + 24) / 255; color[i * 3 + 1] = dv.getUint8(o + 25) / 255; color[i * 3 + 2] = dv.getUint8(o + 26) / 255;
    alpha[i] = dv.getUint8(o + 27) / 255;
    normal[i * 3 + 1] = 1;
  }
  return { count: n, pos, normal, scale, color, alpha, billboard };
}
function parsePly(buf) {
  const bytes = new Uint8Array(buf);
  const headEnd = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 65536))).indexOf('end_header');
  const header = new TextDecoder().decode(bytes.subarray(0, headEnd));
  if (!/binary_little_endian/.test(header)) throw new Error('只支持 binary_little_endian 的 .ply');
  const n = parseInt(/element vertex (\d+)/.exec(header)[1], 10);
  const props = [...header.matchAll(/property (\w+) (\w+)/g)].map((m) => m[2]);
  if (props.some((p) => p !== 'float' && p !== 'float32')) throw new Error('.ply 顶点属性需要全部是 float');
  const stride = props.length, idx = (name) => props.indexOf(name);
  const start = headEnd + 'end_header'.length + (bytes[headEnd + 'end_header'.length] === 13 ? 2 : 1);
  const dv = new DataView(buf, start);
  const [ix, iy, iz, i0, i1, i2, iop, is0, is1, is2] = ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2'].map(idx);
  const pos = new Float32Array(n * 3), normal = new Float32Array(n * 3), scale = new Float32Array(n * 2), color = new Float32Array(n * 3), alpha = new Float32Array(n), billboard = new Float32Array(n).fill(1);
  const SH0 = 0.28209479177387814, sig = (v) => 1 / (1 + Math.exp(-v));
  for (let i = 0; i < n; i++) {
    const o = i * stride * 4, f = (k) => dv.getFloat32(o + k * 4, true);
    pos[i * 3] = f(ix); pos[i * 3 + 1] = -f(iy); pos[i * 3 + 2] = -f(iz); // 3DGS 训练坐标 y 向下，翻转
    const s = [Math.exp(f(is0)), Math.exp(f(is1)), Math.exp(f(is2))].sort((a, b) => b - a);
    scale[i * 2] = s[0]; scale[i * 2 + 1] = s[1];
    color[i * 3] = 0.5 + SH0 * f(i0); color[i * 3 + 1] = 0.5 + SH0 * f(i1); color[i * 3 + 2] = 0.5 + SH0 * f(i2);
    alpha[i] = sig(f(iop));
    normal[i * 3 + 1] = 1;
  }
  return { count: n, pos, normal, scale, color, alpha, billboard };
}
async function loadExternalSplats() {
  for (const url of CFG.splatSources || []) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      const data = url.endsWith('.ply') ? parsePly(buf) : parseSplat(buf);
      if (data.count > 0) return { data, url };
    } catch (e) { console.warn('泼溅文件读取失败', url, e.message); }
  }
  return null;
}

// ------------------------------------------------------------ 搭建场景
$('loader-status').textContent = '正在调色…';
const external = await loadExternalSplats();
let splats, solid = null, treeTops = [];
if (external) {
  splats = makeSplatMesh(external.data, { scaleMul: CFG.splatScale || 1 });
  $('loader-status').textContent = `已载入 ${external.data.count.toLocaleString()} 个泼溅`;
} else {
  const data = buildProceduralSplats();
  treeTops = data.trees;
  splats = makeSplatMesh(data, { scaleMul: 1 });
  // 实体底模：给半透明笔触一个遮挡体，避免背面笔触透出来
  const geo = new THREE.PlaneGeometry(34, 22, 120, 80);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, colors = [];
  const cc = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const h = islandShape(p.getX(i), p.getZ(i));
    p.setY(i, h === null ? -0.6 : h * 0.985);
    cc.copy(rockC).lerp(rockA, Math.min(1, (h || 0) / 9));
    colors.push(cc.r, cc.g, cc.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  solid = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  scene.add(solid);
}
scene.add(splats);

// 水面：油画式横向波光
const waterMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uFog: { value: FOG }, uDeep: { value: new THREE.Color(CFG.waterColor || '#1f3442') }, uGlint: { value: new THREE.Color('#d9c39a') } },
  vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */ `
uniform float uTime; uniform vec3 uFog; uniform vec3 uDeep; uniform vec3 uGlint; varying vec3 vW;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 q = vec2(vW.x * 0.18, vW.z * 0.9); // 横向拉长的笔触
  float n = noise(q + vec2(uTime * 0.05, 0.0)) * 0.6 + noise(q * 2.3 - vec2(uTime * 0.08, 0.0)) * 0.4;
  float streak = smoothstep(0.62, 0.9, n);
  float d = length(vW.xz) / 220.0;
  vec3 col = mix(uDeep, uFog, clamp(d * 1.4 + 0.15, 0.0, 0.85));
  col = mix(col, uGlint, streak * 0.35);
  float shore = smoothstep(20.0, 12.0, length(vW.xz * vec2(1.0, 1.6)));
  col = mix(col, col * 0.8 + uGlint * 0.12, shore * 0.5);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
});
const water = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), waterMat);
water.rotation.x = -Math.PI / 2;
water.position.y = 0;
scene.add(water);

// 渡船：深色小舟 + 白衣摆渡人
const boat = new THREE.Group();
{
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 3.6), new THREE.MeshLambertMaterial({ color: 0x2a211c }));
  hull.position.y = 0.2;
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.2, 4), new THREE.MeshLambertMaterial({ color: 0x2a211c }));
  bow.rotation.x = -Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.position.set(0, 0.2, 2.3);
  const figure = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.9, 10), new THREE.MeshLambertMaterial({ color: 0xe9e4d8 }));
  figure.position.set(0, 1.25, -0.6);
  const coffin = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.4, 1.9), new THREE.MeshLambertMaterial({ color: 0xd8d2c4 }));
  coffin.position.set(0, 0.6, 0.7);
  boat.add(hull, bow, figure, coffin);
  boat.position.set(0.4, 0, 13.5);
  scene.add(boat);
}

// 浮尘
const MOTES = isMobile ? 260 : 600;
const moteGeo = new THREE.BufferGeometry();
{
  const mp = new Float32Array(MOTES * 3);
  for (let i = 0; i < MOTES; i++) { mp[i * 3] = gauss() * 30; mp[i * 3 + 1] = rnd() * 22; mp[i * 3 + 2] = gauss() * 24; }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(mp, 3));
}
const moteMat = new THREE.PointsMaterial({ color: 0xf3e6c8, size: 0.12, transparent: true, opacity: 0.55, depthWrite: false });
const motes = new THREE.Points(moteGeo, moteMat);
scene.add(motes);

// 低雾带
const mistMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uColor: { value: FOG } },
  transparent: true, depthWrite: false,
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
void main(){ float band = smoothstep(0.0, 0.5, vUv.y) * smoothstep(1.0, 0.5, vUv.y); float w = sin(vUv.x * 18.0 + uTime * 0.2) * 0.5 + 0.5; gl_FragColor = vec4(uColor, band * (0.18 + 0.12 * w)); }`,
});
for (let i = 0; i < 3; i++) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(120, 7), mistMat);
  m.position.set(0, 1.6 + i * 0.8, 16 + i * 9);
  scene.add(m);
}

// ------------------------------------------------------------ 镜头：环绕 + 视角预设 + 乘舟导览
const VIEWS = CFG.views || [
  { id: 'classic', name: '经典构图', pos: [0, 6, 46], target: [0, 7, 0] },
  { id: 'boat', name: '渡船', pos: [3, 2.2, 22], target: [0, 6, 0] },
  { id: 'landing', name: '登岛石阶', pos: [-6, 2.5, 16], target: [0, 4, 6] },
  { id: 'cypress', name: '柏树林', pos: [1, 9, 14], target: [0, 10, -1] },
  { id: 'back', name: '岛背悬崖', pos: [-26, 10, -30], target: [0, 7, 0] },
  { id: 'aerial', name: '空中鸟瞰', pos: [10, 40, 30], target: [0, 3, 0] },
];
const orbit = { target: new THREE.Vector3(...VIEWS[0].target), radius: 46, theta: 0, phi: 1.25 };
function applyOrbit() {
  const { radius, theta, phi, target } = orbit;
  camera.position.set(target.x + radius * Math.sin(phi) * Math.sin(theta), target.y + radius * Math.cos(phi), target.z + radius * Math.sin(phi) * Math.cos(theta));
  camera.lookAt(target);
}
function syncOrbitFromCamera() {
  const off = camera.position.clone().sub(orbit.target);
  orbit.radius = off.length(); orbit.theta = Math.atan2(off.x, off.z); orbit.phi = Math.acos(THREE.MathUtils.clamp(off.y / orbit.radius, -1, 1));
}
let fly = null; // {fromPos, fromTarget, toPos, toTarget, t, dur}
function flyTo(view, dur = 2.2) {
  tour = null;
  fly = { fromPos: camera.position.clone(), fromTarget: orbit.target.clone(), toPos: new THREE.Vector3(...view.pos), toTarget: new THREE.Vector3(...view.target), t: 0, dur };
}
function setViewInstant(view) { orbit.target.set(...view.target); camera.position.set(...view.pos); camera.lookAt(orbit.target); syncOrbitFromCamera(); }
setViewInstant(VIEWS[0]);

const ease = (t) => t * t * (3 - 2 * t);
let tour = null;
const TOUR = CFG.tour || [
  { pos: [1.5, 1.6, 40], target: [0, 6, 2] },
  { pos: [2.5, 1.8, 26], target: [0, 6, 0] },
  { pos: [-5, 2.6, 17], target: [0, 4.5, 6] },
  { pos: [-12, 6, 12], target: [-2, 8, 0] },
  { pos: [0, 6, 46], target: [0, 7, 0] },
];
function startTour() { fly = null; tour = { seg: 0, t: 0, fromPos: camera.position.clone(), fromTarget: orbit.target.clone() }; $('btn-tour').classList.add('active'); }
function stopTour() { tour = null; syncOrbitFromCamera(); $('btn-tour').classList.remove('active'); }

const pointers = new Map();
let pinchDist = 0, moved = 0;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; if (tour) stopTour(); fly = null; wake(); });
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const [px, py] = pointers.get(e.pointerId);
  const dx = e.clientX - px, dy = e.clientY - py;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  moved += Math.abs(dx) + Math.abs(dy);
  if (pointers.size === 1) {
    orbit.theta -= dx * 0.005;
    orbit.phi = THREE.MathUtils.clamp(orbit.phi - dy * 0.005, 0.12, Math.PI * 0.495);
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinchDist) orbit.radius = THREE.MathUtils.clamp(orbit.radius * pinchDist / d, 6, 120);
    pinchDist = d;
  }
  wake();
});
function endPointer(e) { pointers.delete(e.pointerId); if (pointers.size < 2) pinchDist = 0; if (moved < 6 && e.type === 'pointerup') pickHotspot(e.clientX, e.clientY); }
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); orbit.radius = THREE.MathUtils.clamp(orbit.radius * (1 + e.deltaY * 0.001), 6, 120); if (tour) stopTour(); wake(); }, { passive: false });

// ------------------------------------------------------------ 热点：故事 + 声音
const HOTSPOTS = CFG.hotspots || [];
const hotspotEls = HOTSPOTS.map((h, i) => {
  const b = document.createElement('button');
  b.className = 'hotspot'; b.type = 'button'; b.setAttribute('aria-label', h.title);
  b.addEventListener('click', (e) => { e.stopPropagation(); openLore(i); });
  document.body.appendChild(b);
  return b;
});
function openLore(i) {
  const h = HOTSPOTS[i];
  $('lore-kicker').textContent = h.kicker || '岛上记事';
  $('lore-title').textContent = h.title;
  $('lore-text').textContent = h.text;
  $('lore').hidden = false;
  hotspotEls[i].classList.add('seen');
  sound.chime(h.tone || 220);
  if (h.view) { const v = VIEWS.find((x) => x.id === h.view); if (v) flyTo(v, 1.8); }
  deckNote(`在油画孤岛查看了「${h.title}」`);
  wake();
}
$('lore-close').addEventListener('click', () => { $('lore').hidden = true; });
const _p = new THREE.Vector3();
function updateHotspots() {
  HOTSPOTS.forEach((h, i) => {
    _p.set(...h.position).project(camera);
    const visible = _p.z < 1 && !tour;
    const el = hotspotEls[i];
    el.style.display = visible ? '' : 'none';
    el.style.left = `${(_p.x * 0.5 + 0.5) * innerWidth}px`; el.style.top = `${(-_p.y * 0.5 + 0.5) * innerHeight}px`;
  });
}
const ray = new THREE.Raycaster();
function pickHotspot(cx, cy) {
  // 点击光点以外的位置时，若离某个热点投影很近也算点中（手机上更好点）
  let best = -1, bestD = 28;
  HOTSPOTS.forEach((h, i) => {
    _p.set(...h.position).project(camera);
    const d = Math.hypot((_p.x * 0.5 + 0.5) * innerWidth - cx, (-_p.y * 0.5 + 0.5) * innerHeight - cy);
    if (_p.z < 1 && d < bestD) { bestD = d; best = i; }
  });
  if (best >= 0) openLore(best);
}

// ------------------------------------------------------------ 声音：环境水声 + 热点钟声（WebAudio 合成）
const sound = {
  ctx: null, on: false, master: null,
  ensure() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain(); this.master.gain.value = 0; this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 4, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480;
    const lfo = this.ctx.createOscillator(), lg = this.ctx.createGain(); lfo.frequency.value = 0.08; lg.gain.value = 220;
    lfo.connect(lg).connect(lp.frequency); lfo.start();
    src.connect(lp).connect(this.master); src.start();
  },
  toggle() {
    this.ensure(); this.ctx.resume();
    this.on = !this.on;
    this.master.gain.setTargetAtTime(this.on ? 0.5 : 0, this.ctx.currentTime, 0.4);
    $('btn-sound').setAttribute('aria-pressed', String(this.on));
  },
  chime(freq) {
    if (!this.on || !this.ctx) return;
    [1, 2.76, 5.4].forEach((m, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime;
      o.frequency.value = freq * m; g.gain.setValueAtTime(0.12 / (i + 1), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2 - i * 0.6);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 3.4);
    });
  },
};

// ------------------------------------------------------------ 界面
const viewsEl = $('views');
VIEWS.forEach((v) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = v.name; b.addEventListener('click', () => { flyTo(v); viewsEl.hidden = true; }); viewsEl.appendChild(b); });
$('btn-views').addEventListener('click', () => { viewsEl.hidden = !viewsEl.hidden; wake(); });
$('btn-tour').addEventListener('click', () => { if (tour) stopTour(); else startTour(); viewsEl.hidden = true; wake(); });
const MODES = ['笔触', '厚涂', '底稿'];
let modeIdx = 0;
$('btn-mode').addEventListener('click', () => {
  modeIdx = (modeIdx + 1) % (solid ? 3 : 2);
  $('btn-mode').textContent = MODES[modeIdx];
  splats.visible = modeIdx !== 2;
  splats.material.uniforms.uScaleMul.value = modeIdx === 1 ? 1.6 : 1;
  splats.material.uniforms.uOpacity.value = modeIdx === 1 ? 1 : 1;
  if (solid) solid.visible = modeIdx !== 1 || true;
  wake();
});
$('btn-sound').addEventListener('click', () => sound.toggle());

let idleTimer = 0;
function wake() { document.body.classList.remove('idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => { if ($('lore').hidden) document.body.classList.add('idle'); }, 5000); }
window.addEventListener('keydown', wake);
wake();

// ------------------------------------------------------------ 卡组账本
const LEDGER_KEY = 'dokideck:shared-ledger';
function deckNote(text) {
  try {
    const ledger = JSON.parse(localStorage.getItem(LEDGER_KEY) || '{}');
    ledger.recentEvents = ledger.recentEvents || [];
    ledger.recentEvents.push({ ts: Date.now(), card: 'isle', text });
    ledger.recentEvents = ledger.recentEvents.slice(-30);
    localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger));
  } catch {}
}

// ------------------------------------------------------------ 渲染循环
let raf = 0, last = performance.now(), elapsed = 0, hostPaused = false;
function frame(now) {
  raf = 0;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  elapsed += dt;
  if (fly) {
    fly.t += dt / fly.dur;
    const k = ease(Math.min(1, fly.t));
    camera.position.lerpVectors(fly.fromPos, fly.toPos, k);
    orbit.target.lerpVectors(fly.fromTarget, fly.toTarget, k);
    camera.lookAt(orbit.target);
    if (fly.t >= 1) { fly = null; syncOrbitFromCamera(); }
  } else if (tour) {
    const segDur = 4.2;
    tour.t += dt / segDur;
    const to = TOUR[tour.seg];
    const k = ease(Math.min(1, tour.t));
    camera.position.lerpVectors(tour.fromPos, new THREE.Vector3(...to.pos), k);
    orbit.target.lerpVectors(tour.fromTarget, new THREE.Vector3(...to.target), k);
    camera.lookAt(orbit.target);
    boat.position.z = THREE.MathUtils.lerp(34, 11, Math.min(1, (tour.seg + k) / 3));
    if (tour.t >= 1) {
      tour.fromPos = camera.position.clone(); tour.fromTarget = orbit.target.clone();
      tour.seg++; tour.t = 0;
      if (tour.seg >= TOUR.length) { stopTour(); boat.position.z = 13.5; }
    }
  } else applyOrbit();
  boat.position.y = Math.sin(elapsed * 0.9) * 0.06;
  waterMat.uniforms.uTime.value = elapsed;
  mistMat.uniforms.uTime.value = elapsed;
  splats.material.uniforms.uTime.value = elapsed;
  motes.rotation.y = elapsed * 0.01;
  updateHotspots();
  renderer.render(scene, camera);
  if (!hostPaused) raf = requestAnimationFrame(frame);
}
function ensureLoop() { if (!raf && !hostPaused) { last = performance.now(); raf = requestAnimationFrame(frame); } }
ensureLoop();
setTimeout(() => $('loader').classList.add('done'), 400);

window.Card2GameCard = {
  id: 'isle',
  source: external ? external.url : 'procedural',
  mount() { resize(); ensureLoop(); },
  pause() { hostPaused = true; if (raf) cancelAnimationFrame(raf); raf = 0; if (sound.ctx) sound.ctx.suspend(); },
  resume() { hostPaused = false; if (sound.ctx && sound.on) sound.ctx.resume(); resize(); ensureLoop(); },
  flyTo: (id) => { const v = VIEWS.find((x) => x.id === id); if (v) flyTo(v); },
};
window.addEventListener('message', (e) => {
  const t = e.data && e.data.type;
  if (t === 'dokideck:pause') window.Card2GameCard.pause();
  if (t === 'dokideck:resume') window.Card2GameCard.resume();
});
