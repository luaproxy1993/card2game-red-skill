// 雨夜营地 — 多 OC 3D 实时陪伴脚手架
// 结构参照 luaproxy1993/doki-rainy-camp（《把 OC 们放进营地！》）与 doki-deck-nomad-camp：
//   · Three.js 实时场景：雨夜、尖顶帐、原木吧台、篝火、狩猎帐露台、停在草坪上的房车
//   · OC 用 2D 纸片立绘（Canvas 绘制，可换成自己的透明 PNG），站在可站立平面上
//   · 机位切换在几个接近平视的中景之间缓动，避免高角度俯拍暴露纸片感
//   · 点击 OC 弹出对话气泡；对话会带上共享账本里的近期事件
//   · 点击草坪上的房车 = 传送到房车卡玄关；mount / resume / pause 供宿主接入
import * as THREE from './vendor/three.module.min.js';

const Deck = window.Card2GameDeck;
const CARD = 'camp';
const canvas = document.getElementById('camp');
const $ = (id) => document.getElementById(id);
const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || innerWidth <= 768;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a121b);
scene.fog = new THREE.FogExp2(0x0c1620, 0.028);
const camera = new THREE.PerspectiveCamera(39, innerWidth / innerHeight, 0.1, 200);
scene.add(new THREE.HemisphereLight(0x6f88a8, 0x1a2418, 0.9));
const moon = new THREE.DirectionalLight(0x9fb6d8, 0.7);
moon.position.set(-8, 14, 6); moon.castShadow = true;
moon.shadow.mapSize.set(1024, 1024);
scene.add(moon);
const fireLight = new THREE.PointLight(0xff9a45, 30, 16, 1.6);
fireLight.position.set(0, 1.2, 0.5);
scene.add(fireLight);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 0.8 ? 52 : 39;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------------- 地面（湿草地 + 雨圈） ----------------
const groundMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 } },
  vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `uniform float uTime; varying vec3 vW;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec3 grass = mix(vec3(0.05, 0.11, 0.07), vec3(0.10, 0.19, 0.11), hash(floor(vW.xz * 3.0)));
      float ring = 0.0;
      for (int i = 0; i < 6; i++) {
        vec2 c = vec2(hash(vec2(float(i), 1.3)) * 30.0 - 15.0, hash(vec2(float(i), 7.1)) * 30.0 - 15.0);
        float t = fract(uTime * 0.6 + float(i) * 0.17);
        ring += smoothstep(0.06, 0.0, abs(length(vW.xz - c) - t * 0.9)) * (1.0 - t);
      }
      grass += vec3(0.25, 0.32, 0.38) * ring * 0.5;
      float path = smoothstep(1.6, 1.2, abs(vW.x + vW.z * 0.2 - 6.0));
      grass = mix(grass, vec3(0.16, 0.15, 0.13), path * 0.6);
      gl_FragColor = vec4(grass, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), groundMat);
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
scene.add(ground);

// ---------------- 帐篷、吧台、篝火、树 ----------------
function lambert(color) { return new THREE.MeshLambertMaterial({ color }); }
function tipi(x, z, r, h, color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9, 1, true), new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
  body.position.y = h / 2; body.castShadow = true;
  const glow = new THREE.Mesh(new THREE.CircleGeometry(r * 0.32, 12), new THREE.MeshBasicMaterial({ color: 0xffc27a }));
  glow.position.set(0, r * 0.42, r * 0.9);
  for (let i = 0; i < 3; i++) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, h * 0.35), lambert(0x5a3d26)); pole.position.set(Math.sin(i * 2.1) * 0.2, h + h * 0.12, Math.cos(i * 2.1) * 0.2); pole.rotation.z = (i - 1) * 0.2; g.add(pole); }
  g.add(body, glow); g.position.set(x, 0, z);
  scene.add(g);
  return g;
}
tipi(-6, -5, 3.2, 5.2, 0xd9c7a4);   // 尖顶主帐
tipi(7.5, -6, 2.6, 3.6, 0x8c9a78);  // 狩猎帐

// 原木吧台
const bar = new THREE.Group();
const counter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.1, 1.1), lambert(0x6b472c)); counter.position.y = 0.55; counter.castShadow = true;
const roof = new THREE.Mesh(new THREE.BoxGeometry(5, 0.15, 2.6), lambert(0x3e2c20)); roof.position.y = 2.8;
for (const x of [-2.2, 2.2]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.8), lambert(0x4a3424)); p.position.set(x, 1.4, -0.8); bar.add(p); }
const barLamp = new THREE.PointLight(0xffb866, 10, 8, 1.8); barLamp.position.set(0, 2.4, 0.2);
bar.add(counter, roof, barLamp); bar.position.set(6.5, 0, 1.5); scene.add(bar);

// 篝火
const fire = new THREE.Group();
for (let i = 0; i < 8; i++) { const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22), lambert(0x4b4a48)); s.position.set(Math.cos(i / 8 * Math.PI * 2) * 0.8, 0.12, Math.sin(i / 8 * Math.PI * 2) * 0.8); fire.add(s); }
const flames = [];
for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.22 - i * 0.02, 0.9, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffb347 : 0xff6a2a, transparent: true, opacity: 0.85 })); f.position.set((i - 2) * 0.12, 0.5, (i % 2) * 0.1); flames.push(f); fire.add(f); }
scene.add(fire);

// 松树
for (let i = 0; i < 40; i++) {
  const a = i / 40 * Math.PI * 2, d = 16 + (i * 7 % 12);
  const t = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.4), lambert(0x2e221a)); trunk.position.y = 0.7;
  for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(1.6 - k * 0.4, 2.2, 7), lambert(0x14281c)); c.position.y = 1.8 + k * 1.3; t.add(c); }
  t.add(trunk); t.position.set(Math.cos(a) * d, 0, Math.sin(a) * d - 4); scene.add(t);
}

// 停在草坪上的房车（传送门）
const rv = new THREE.Group();
const body = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.2, 2.2), lambert(0xcfd3d6)); body.position.y = 1.5; body.castShadow = true;
const cab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.5, 2.1), lambert(0xb9c0c6)); cab.position.set(3.1, 1.15, 0);
const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.22, 0.18, 2.22), new THREE.MeshBasicMaterial({ color: 0xd08a45 })); stripe.position.y = 1.2;
for (const x of [-1.6, 0.2, 1.6]) { const win = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.7), new THREE.MeshBasicMaterial({ color: 0xffcf85 })); win.position.set(x, 1.8, 1.11); rv.add(win); }
const door = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.5), new THREE.MeshBasicMaterial({ color: 0xffb45e })); door.position.set(-2.0, 1.1, 1.12);
for (const [x, z] of [[-1.6, 1.1], [1.8, 1.1], [-1.6, -1.1], [1.8, -1.1]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14), lambert(0x151515)); w.rotation.x = Math.PI / 2; w.position.set(x, 0.42, z); rv.add(w); }
rv.add(body, cab, stripe, door);
rv.position.set(10.5, 0, 6.5); rv.rotation.y = -0.5;
scene.add(rv);
const portalRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 28), new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
portalRing.position.set(9.2, 0.03, 7.9); portalRing.rotation.x = -Math.PI / 2; scene.add(portalRing);

// ---------------- 雨 ----------------
const RAIN = isMobile ? 1800 : 4000;
const rainGeo = new THREE.BufferGeometry();
const rainPos = new Float32Array(RAIN * 6);
for (let i = 0; i < RAIN; i++) {
  const x = Math.random() * 60 - 30, y = Math.random() * 24, z = Math.random() * 60 - 30;
  rainPos.set([x, y, z, x - 0.05, y - 0.45, z], i * 6);
}
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0x9fb4cc, transparent: true, opacity: 0.35 }));
scene.add(rain);

// ---------------- OC 纸片立绘 ----------------
function ocTexture(palette, label) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  const [hair, coat, skin] = palette;
  g.fillStyle = coat; g.beginPath(); g.moveTo(70, 210); g.quadraticCurveTo(128, 180, 186, 210); g.lineTo(206, 500); g.lineTo(50, 500); g.closePath(); g.fill();
  g.fillStyle = skin; g.beginPath(); g.ellipse(128, 130, 52, 62, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = hair; g.beginPath(); g.ellipse(128, 112, 60, 66, 0, Math.PI, Math.PI * 2); g.fill(); g.fillRect(68, 110, 16, 110); g.fillRect(172, 110, 16, 110);
  g.fillStyle = '#2a211c'; g.beginPath(); g.arc(110, 136, 5, 0, Math.PI * 2); g.arc(146, 136, 5, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.0)';
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.label = label;
  return tex;
}
const OCS = [
  { id: 'xiaoman', name: '小满', zone: 'tipi_front', pos: [-5.2, 0, -1.6], palette: ['#3a2a22', '#c97b5a', '#f1d2ba'], lines: ['这顶尖顶帐透出来的暖光，怎么拍都像电影画面。', '雨小一点我就去拍松林。'] },
  { id: 'zhou', name: '老周', zone: 'bar_lounge', pos: [6.4, 0, 3.0], palette: ['#55504a', '#4d5d4a', '#e8c7a8'], lines: ['刚煮好一壶十年老陈皮，过来喝一杯？', '外头雨大，吧台这边暖和。'] },
  { id: 'ache', name: '阿澈', zone: 'safari_deck', pos: [7.2, 0, -2.8], palette: ['#1f1c24', '#3e4a6b', '#f0cdb2'], lines: ['露台上风有点大，不过听雨打松针挺解压。', '你也睡不着啊？'] },
];
const ocMeshes = [];
function makeOC(oc, texture) {
  const mat = new THREE.SpriteMaterial({ map: texture || ocTexture(oc.palette, oc.name), transparent: true, alphaTest: 0.05 });
  const s = new THREE.Sprite(mat);
  s.scale.set(1.1, 2.2, 1);
  s.position.set(oc.pos[0], 1.1, oc.pos[2]);
  s.userData.oc = oc;
  scene.add(s);
  ocMeshes.push(s);
  return s;
}
OCS.forEach((oc) => makeOC(oc));
// 可选：把自己的 OC 透明 PNG 放进 assets/oc/ 并在这里加载
// new THREE.TextureLoader().load('./assets/oc/my-oc.png', (t) => { t.colorSpace = THREE.SRGBColorSpace; makeOC({ id: 'myoc', name: '我的 OC', zone: 'tipi_front', pos: [-3, 0, -1], lines: ['你来啦。'] }, t); });

// 实体守恒：账本里已经去了别的卡的角色，在营地隐藏
function syncConserved() {
  const l = Deck.read();
  for (const s of ocMeshes) {
    const loc = l.npcLocations && l.npcLocations[s.userData.oc.id];
    s.visible = !loc || loc.card === CARD;
  }
}

// ---------------- 机位（接近平视的中景） ----------------
const VANTAGES = [
  { id: 'tipi_front', name: '尖顶主帐', pos: [-4.6, 2.0, 5.2], target: [-5.6, 1.6, -2.4] },
  { id: 'bar_lounge', name: '原木吧台', pos: [6.2, 2.0, 8.6], target: [6.5, 1.5, 2.0] },
  { id: 'safari_deck', name: '狩猎帐', pos: [8.4, 2.1, 3.6], target: [7.4, 1.6, -3.4] },
  { id: 'rv_lawn', name: '房车草坪', pos: [5.2, 2.2, 13.5], target: [10.0, 1.5, 6.8] },
];
let camPos = new THREE.Vector3(...VANTAGES[0].pos), camTarget = new THREE.Vector3(...VANTAGES[0].target);
let goalPos = camPos.clone(), goalTarget = camTarget.clone(), currentZone = VANTAGES[0].id;
function goZone(id) {
  const v = VANTAGES.find((x) => x.id === id); if (!v) return;
  currentZone = id; goalPos = new THREE.Vector3(...v.pos); goalTarget = new THREE.Vector3(...v.target);
  [...$('zones').children].forEach((b) => b.classList.toggle('active', b.dataset.zone === id));
  $('btn-portal').style.display = id === 'rv_lawn' ? '' : '';
}
VANTAGES.forEach((v) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = v.name; b.dataset.zone = v.id; b.addEventListener('click', () => goZone(v.id)); $('zones').appendChild(b); });

// ---------------- 交互 ----------------
const ray = new THREE.Raycaster();
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 8) return;
  const ndc = new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hitOC = ray.intersectObjects(ocMeshes.filter((m) => m.visible))[0];
  if (hitOC) return talkTo(hitOC.object);
  if (ray.intersectObject(rv, true).length) { goZone('rv_lawn'); Deck.travel('camp-rv-lawn-to-rv', { card: 'rv', zone: 'rv07_airlock' }); showBubble(null, '房车', '车门的暖光从雨里透出来。'); }
});
$('btn-portal').addEventListener('click', () => { goZone('rv_lawn'); Deck.travel('camp-rv-lawn-to-rv', { card: 'rv', zone: 'rv07_airlock' }); });

let bubbleTimer = 0;
function showBubble(obj, name, text) {
  const b = $('bubble');
  b.querySelector('b').textContent = name; b.querySelector('span').textContent = text;
  b.hidden = false; b.userData = obj;
  positionBubble();
  clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => { b.hidden = true; }, 4600);
}
function positionBubble() {
  const b = $('bubble'); const obj = b.userData;
  if (b.hidden || !obj) { if (!obj) { b.style.left = '50%'; b.style.top = '30%'; } return; }
  const p = obj.position.clone(); p.y += 1.4; p.project(camera);
  b.style.left = (p.x * 0.5 + 0.5) * innerWidth + 'px';
  b.style.top = (-p.y * 0.5 + 0.5) * innerHeight + 'px';
}
function talkTo(mesh) {
  const oc = mesh.userData.oc;
  const l = Deck.read();
  const recent = (l.recentEvents || []).filter((e) => e.card && e.card !== CARD).slice(-1)[0];
  let text = oc.lines[Math.floor(Math.random() * oc.lines.length)];
  if (recent && Math.random() < 0.6) text = '刚才听说' + recent.text + '，是真的吗？';
  showBubble(mesh, oc.name, text);
}

// 雨声（WebAudio 合成）
let audioCtx = null, rainGain = null;
$('btn-rain').addEventListener('click', () => {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const len = audioCtx.sampleRate * 2, buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = audioCtx.createBufferSource(); src.buffer = buf; src.loop = true;
    const hp = audioCtx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 2400;
    rainGain = audioCtx.createGain(); rainGain.gain.value = 0;
    src.connect(hp).connect(rainGain).connect(audioCtx.destination); src.start();
  }
  audioCtx.resume();
  const on = rainGain.gain.value < 0.05;
  rainGain.gain.setTargetAtTime(on ? 0.12 : 0, audioCtx.currentTime, 0.3);
  $('btn-rain').textContent = on ? '静音' : '雨声';
});

// ---------------- 循环 ----------------
let raf = 0, last = performance.now(), elapsed = 0, active = true;
function frame(now) {
  raf = 0;
  const dt = Math.min(0.05, (now - last) / 1000); last = now; elapsed += dt;
  const k = 1 - Math.pow(0.02, dt);
  camPos.lerp(goalPos, k); camTarget.lerp(goalTarget, k);
  camera.position.copy(camPos); camera.lookAt(camTarget);
  const rp = rainGeo.attributes.position.array;
  for (let i = 0; i < RAIN; i++) { for (const o of [1, 4]) { rp[i * 6 + o] -= dt * 14; } if (rp[i * 6 + 1] < 0) { const y = 24; rp[i * 6 + 1] = y; rp[i * 6 + 4] = y - 0.45; } }
  rainGeo.attributes.position.needsUpdate = true;
  flames.forEach((f, i) => { f.scale.y = 0.8 + Math.sin(elapsed * 9 + i) * 0.2; });
  fireLight.intensity = 26 + Math.sin(elapsed * 11) * 5 + Math.sin(elapsed * 23) * 3;
  groundMat.uniforms.uTime.value = elapsed;
  portalRing.material.opacity = 0.55 + Math.sin(elapsed * 2.4) * 0.25;
  ocMeshes.forEach((s, i) => { s.position.y = 1.1 + Math.sin(elapsed * 1.6 + i) * 0.015; });
  positionBubble();
  renderer.render(scene, camera);
  if (active) raf = requestAnimationFrame(frame);
}
function ensure() { if (!raf && active) { last = performance.now(); raf = requestAnimationFrame(frame); } }
goZone('tipi_front');
syncConserved();
ensure();

Deck.bindLifecycle({
  id: CARD,
  mount() { active = true; resize(); syncConserved(); ensure(); },
  pause() { active = false; if (raf) cancelAnimationFrame(raf); raf = 0; if (audioCtx) audioCtx.suspend(); },
  resume() { active = true; if (audioCtx) audioCtx.resume(); resize(); syncConserved(); ensure(); },
  goZone,
});
