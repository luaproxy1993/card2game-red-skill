// Card2Game / DokiDeck 卡牌适配器（所有非文字卡脚手架共用同一套约定）
// 1. 共享账本：localStorage['dokideck:shared-ledger']，结构同 specs/deck-composition.md 的 sharedState
// 2. 生命周期：window.Card2GameCard = { mount, resume, pause }，宿主也可发 postMessage 'dokideck:pause' / 'dokideck:resume'
// 3. 跨卡传送：Card2GameDeck.travel(portalId) 向宿主发送 'dokideck:portal'
(function () {
  const KEY = 'dokideck:shared-ledger';
  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
  }
  function write(ledger) {
    try { localStorage.setItem(KEY, JSON.stringify(ledger)); } catch {}
    try { window.parent && window.parent !== window && window.parent.postMessage({ type: 'dokideck:ledger', ledger }, '*'); } catch {}
    return ledger;
  }
  function update(fn) {
    const l = read();
    l.npcLocations = l.npcLocations || {};
    l.resources = l.resources || {};
    l.recentEvents = l.recentEvents || [];
    fn(l);
    l.recentEvents = l.recentEvents.slice(-30);
    return write(l);
  }
  window.Card2GameDeck = {
    key: KEY,
    read,
    write,
    /** 记录一条跨卡事件 */
    event(card, text) { return update((l) => l.recentEvents.push({ ts: Date.now(), card, text })); },
    /** 增减共享物资，返回新值 */
    addResource(card, name, delta, text) {
      let v = 0;
      update((l) => { v = (Number(l.resources[name]) || 0) + delta; l.resources[name] = v; if (text) l.recentEvents.push({ ts: Date.now(), card, text }); });
      return v;
    },
    /** 移动角色：同一角色只保留一个位置（实体守恒） */
    moveNpc(id, card, roomOrZone, activity, bubble) {
      return update((l) => { l.npcLocations[id] = { card, roomOrZone, activity, bubble, since: Date.now() }; });
    },
    /** 当前在某张卡某个区域的角色 */
    npcsIn(card, roomOrZone) {
      const l = read();
      return Object.entries(l.npcLocations || {}).filter(([, p]) => p.card === card && (!roomOrZone || p.roomOrZone === roomOrZone)).map(([id, p]) => ({ id, ...p }));
    },
    /** 请求宿主跨卡传送 */
    travel(portalId, to) {
      try { window.parent && window.parent !== window && window.parent.postMessage({ type: 'dokideck:portal', portalId, to }, '*'); } catch {}
      window.dispatchEvent(new CustomEvent('dokideck:portal', { detail: { portalId, to } }));
    },
    /** 绑定宿主的暂停 / 恢复消息 */
    bindLifecycle(card) {
      window.Card2GameCard = card;
      window.addEventListener('message', (e) => {
        const t = e.data && e.data.type;
        if (t === 'dokideck:pause') card.pause();
        if (t === 'dokideck:resume') card.resume();
        if (t === 'dokideck:ledger' && card.onLedger) card.onLedger(e.data.ledger);
      });
    },
  };
})();
