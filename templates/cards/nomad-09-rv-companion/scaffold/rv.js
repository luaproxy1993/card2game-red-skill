// 暖光房车 — 2D 动态循环陪伴脚手架
// 结构参照 luaproxy1993/nomad-warm-rv（《房车模拟器（极简版）》）与 doki-deck-nomad-camp：
//   · 8 个舱室，每舱一段固定机位动态循环；双 video 交叉淡入切换
//   · 横向拖屏带惯性（momentum），限制在当前舱室画面宽度内
//   · 热点用金色呼吸光圈；点击触发口语化对话，物资写进共享账本
//   · 手动横竖屏旋转；前景遮罩（竖屏站位）可选
//   · 玄关是通往营地卡的传送门；读取账本显示从营地串门来的角色
(function () {
  const Deck = window.Card2GameDeck;
  const CARD = 'rv';
  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), pano = $('panorama');

  // 舱室配置。video 留空时使用程序绘制的暖光动态画面；填入自己的 mp4 即换成真实动态循环。
  const ROOMS = [
    { id: 'rv01_cockpit', name: '驾驶舱', video: '', palette: ['#1d2a44', '#d98b4a', '#f6d7a8'], hotspots: [{ x: 38, y: 58, label: '中控电台', say: ['电台', '今晚这档夜航节目还挺对胃口，要不要换个台？'], action: 'radio' }] },
    { id: 'rv02_kitchen', name: '小厨房', video: '', palette: ['#3a2418', '#e2a15a', '#ffe2b0'], hotspots: [{ x: 46, y: 60, label: '自热餐盒', say: ['我', '番茄牛腩那盒还剩几份？晚上就吃它了。'], action: 'food' }, { x: 66, y: 52, label: '咖啡机', say: ['我', '豆子刚磨好，要不要来一杯？'], action: 'coffee' }] },
    { id: 'rv03_desk', name: '双屏工位', video: '', palette: ['#1b2233', '#6f8fc4', '#f1d3a1'], hotspots: [{ x: 52, y: 50, label: '气象雷达', say: ['我', '雷达上这阵雨还得下俩钟头，正好窝着干活。'] }] },
    { id: 'rv04_bedroom', name: '卧室', video: '', palette: ['#2c1d22', '#c98a6a', '#ffd9a6'], hotspots: [{ x: 58, y: 64, label: '橘猫', say: ['橘猫', '呼噜……别摸了，让我再睡会儿。'], action: 'cat' }] },
    { id: 'rv05_shower', name: '淋浴间', video: '', palette: ['#1f2b2e', '#7fb0a8', '#f3e3c2'], hotspots: [{ x: 50, y: 40, label: '天窗', say: ['我', '透过天窗能看见雨点，洗澡的时候听着挺舒服。'] }] },
    { id: 'rv06_storage', name: '储物舱', video: '', palette: ['#26201c', '#a8845a', '#efd6ad'], hotspots: [{ x: 44, y: 56, label: '露营装备', say: ['我', '帐篷和营地灯都在这儿，下车就能直接扎营。'] }] },
    { id: 'rv07_airlock', name: '玄关', video: '', palette: ['#22262b', '#b98a55', '#f5dcb2'], hotspots: [{ x: 50, y: 50, label: '舱门', say: ['我', '雨衣挂这儿就行，推门出去就是营地草坪。'], action: 'portal' }], portal: true },
    { id: 'rv08_lounge', name: '观景卡座', video: '', palette: ['#1a1f2e', '#8f7bb5', '#ffdcae'], hotspots: [{ x: 55, y: 55, label: '落地窗', say: ['我', '车尾落地窗看出去，松林里的雨一层一层的。'] }] },
  ];

  let index = 0, panX = 0, velocity = 0, panoW = 0, active = true, raf = 0;
  let slot = 'a';
  const videos = { a: $('video-a'), b: $('video-b') };
  const painted = $('painted');
  const ctx = painted.getContext('2d');

  function viewSize() {
    const r = stage.getBoundingClientRect();
    return { w: r.width, h: r.height };
  }
  function layout() {
    const { w, h } = viewSize();
    // 画面比视口宽，留出横向拖动空间（竖屏更明显）
    panoW = Math.round(h * (w < h ? 1.78 : 1.78));
    panoW = Math.max(panoW, Math.round(w * 1.25));
    pano.style.width = panoW + 'px';
    painted.width = panoW; painted.height = Math.round(h);
    clampPan();
    applyPan();
  }
  function clampPan() {
    const { w } = viewSize();
    const min = Math.min(0, w - panoW);
    panX = Math.max(min, Math.min(0, panX));
  }
  function applyPan() { pano.style.transform = 'translateX(' + panX + 'px)'; }

  // ---------- 程序绘制的暖光舱室动态画面（没有视频素材时的占位动态循环） ----------
  let t0 = performance.now();
  function paintRoom(time) {
    const room = ROOMS[index];
    const W = painted.width, H = painted.height;
    const [deep, warm, glow] = room.palette;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, deep); g.addColorStop(1, '#0d0a08');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 窗外雨夜
    ctx.fillStyle = 'rgba(120,150,190,.18)';
    ctx.fillRect(W * 0.08, H * 0.12, W * 0.36, H * 0.42);
    ctx.strokeStyle = 'rgba(200,220,255,.25)'; ctx.lineWidth = 1;
    for (let i = 0; i < 60; i++) {
      const x = W * 0.08 + ((i * 97) % (W * 0.36));
      const y = H * 0.12 + ((i * 53 + time * 0.25) % (H * 0.42));
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 2, y + 12); ctx.stroke();
    }
    // 暖光灯带，缓慢呼吸
    const pulse = 0.75 + Math.sin(time * 0.0012) * 0.12;
    const lg = ctx.createRadialGradient(W * 0.68, H * 0.3, 10, W * 0.68, H * 0.3, W * 0.35);
    lg.addColorStop(0, glow); lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = pulse; ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    // 家具剪影
    ctx.fillStyle = 'rgba(20,14,10,.78)';
    ctx.fillRect(W * 0.5, H * 0.62, W * 0.42, H * 0.3);
    ctx.fillRect(W * 0.12, H * 0.66, W * 0.3, H * 0.26);
    ctx.fillStyle = warm; ctx.globalAlpha = 0.35;
    ctx.fillRect(W * 0.5, H * 0.62, W * 0.42, 6);
    ctx.globalAlpha = 1;
    // 地板
    ctx.fillStyle = 'rgba(60,40,26,.7)';
    ctx.fillRect(0, H * 0.9, W, H * 0.1);
  }

  // ---------- 切换舱室：双 video 交叉淡入 ----------
  function showRoom(i, instant) {
    index = (i + ROOMS.length) % ROOMS.length;
    const room = ROOMS[index];
    $('room-name').textContent = room.name;
    [...$('rooms').children].forEach((b, k) => b.classList.toggle('active', k === index));
    $('btn-portal').hidden = !room.portal;
    if (room.video) {
      const next = slot === 'a' ? 'b' : 'a';
      videos[next].src = room.video;
      videos[next].play().catch(() => {});
      videos[next].classList.add('on');
      videos[slot].classList.remove('on');
      slot = next;
      painted.style.opacity = '0';
    } else {
      videos.a.classList.remove('on'); videos.b.classList.remove('on');
      painted.style.opacity = '1';
    }
    panX = (viewSize().w - panoW) / 2; velocity = 0; clampPan(); applyPan();
    renderHotspots();
    renderVisitors();
    if (!instant) Deck.event(CARD, '走进了房车' + room.name);
  }

  function renderHotspots() {
    const layer = $('hotspots');
    layer.innerHTML = '';
    ROOMS[index].hotspots.forEach((h) => {
      const b = document.createElement('button');
      b.className = 'hotspot'; b.type = 'button'; b.setAttribute('aria-label', h.label);
      b.style.left = h.x + '%'; b.style.top = h.y + '%';
      b.addEventListener('click', (e) => { e.stopPropagation(); interact(h); });
      layer.appendChild(b);
    });
  }
  let dialogueTimer = 0;
  function say(speaker, text) {
    $('dialogue-speaker').textContent = speaker; $('dialogue-text').textContent = text;
    $('dialogue').hidden = false;
    clearTimeout(dialogueTimer); dialogueTimer = setTimeout(() => { $('dialogue').hidden = true; }, 4200);
  }
  function interact(h) {
    let [speaker, text] = h.say;
    if (h.action === 'food') { const v = Deck.addResource(CARD, 'food', -1); text = v >= 0 ? '拿了一盒自热锅，还剩 ' + v + ' 份。' : '自热餐盒吃完了，下次补给再囤点。'; if (v < 0) Deck.addResource(CARD, 'food', 1); }
    if (h.action === 'coffee') { const v = Deck.addResource(CARD, 'coffee', -1); text = v >= 0 ? '萃了一杯拿铁，咖啡豆还够 ' + v + ' 杯。' : '咖啡豆用完啦。'; if (v < 0) Deck.addResource(CARD, 'coffee', 1); }
    if (h.action === 'cat') { const v = Deck.addResource(CARD, 'catMood', 2); text = '呼噜声更大了，心情 ' + v + '。'; }
    if (h.action === 'radio') { const st = 'FM ' + (88 + Math.floor(Math.random() * 20)) + '.' + Math.floor(Math.random() * 10) + ' 雨夜松林'; Deck.update ? 0 : 0; const l = Deck.read(); l.resources = l.resources || {}; l.resources.radioStation = st; Deck.write(l); Deck.event(CARD, '把中控电台换到了 ' + st); text = '换到 ' + st + '，这首刚好。'; }
    if (h.action === 'portal') { Deck.travel('rv-airlock-to-camp', { card: 'camp', zone: 'rv_lawn' }); text = '门一推开，外面是营地的雨声。'; }
    say(speaker, text);
  }

  // 从别的卡串门过来的角色（实体守恒：只显示账本里位于本舱室的角色）
  function renderVisitors() {
    const visitors = Deck.npcsIn(CARD, ROOMS[index].id);
    const v = $('visitor');
    if (!visitors.length) { v.hidden = true; return; }
    v.hidden = false;
    v.style.left = '62%';
    v.querySelector('.visitor-bubble').textContent = visitors[0].bubble || visitors[0].activity || '';
  }

  // ---------- 拖屏 + 惯性 ----------
  let dragging = false, lastX = 0, lastT = 0, downX = 0;
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, #dock, #dialogue')) return;
    dragging = true; lastX = downX = e.clientX; lastT = performance.now(); velocity = 0;
    stage.classList.add('dragging'); stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const now = performance.now(), dx = e.clientX - lastX;
    panX += dx; clampPan(); applyPan();
    velocity = dx / Math.max(1, now - lastT) * 16;
    lastX = e.clientX; lastT = now;
  });
  function endDrag() { dragging = false; stage.classList.remove('dragging'); }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  // ---------- 舱室条 ----------
  ROOMS.forEach((r, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = r.name; b.addEventListener('click', () => showRoom(i)); $('rooms').appendChild(b); });
  $('btn-prev').addEventListener('click', () => showRoom(index - 1));
  $('btn-next').addEventListener('click', () => showRoom(index + 1));
  $('btn-portal').addEventListener('click', () => { Deck.travel('rv-airlock-to-camp', { card: 'camp', zone: 'rv_lawn' }); say('我', '门一推开，外面是营地的雨声。'); });
  $('btn-rotate').addEventListener('click', () => { document.body.classList.toggle('landscape-rotated'); $('btn-rotate').textContent = document.body.classList.contains('landscape-rotated') ? '竖屏' : '横屏'; layout(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') showRoom(index - 1); if (e.key === 'ArrowRight') showRoom(index + 1); });
  window.addEventListener('resize', layout);
  window.addEventListener('storage', renderVisitors);

  function frame(now) {
    raf = 0;
    if (!dragging && Math.abs(velocity) > 0.05) { panX += velocity; velocity *= 0.92; clampPan(); applyPan(); }
    if (!ROOMS[index].video) paintRoom(now - t0);
    if (active) raf = requestAnimationFrame(frame);
  }
  function ensure() { if (!raf && active) raf = requestAnimationFrame(frame); }

  layout();
  showRoom(0, true);
  ensure();

  Deck.bindLifecycle({
    id: CARD,
    mount() { active = true; layout(); ensure(); },
    pause() { active = false; if (raf) cancelAnimationFrame(raf); raf = 0; videos.a.pause(); videos.b.pause(); },
    resume() { active = true; layout(); renderVisitors(); videos[slot].play?.().catch(() => {}); ensure(); },
    goRoom(id) { const i = ROOMS.findIndex((r) => r.id === id); if (i >= 0) showRoom(i); },
  });
})();
