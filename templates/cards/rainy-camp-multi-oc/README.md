# 雨夜营地 · 多 OC（rainy-camp-multi-oc）

参考作品：[把 OC 们放进营地！](https://doki-rainy-camp.pages.dev/) · 仓库 [doki-rainy-camp](https://github.com/luaproxy1993/doki-rainy-camp)。在双卡卡组中的样子见 [房车露营模拟器](https://doki-deck-nomad-camp.pages.dev)。

## 机制骨架
- **3D 实时营地**：雨夜、篝火、帐篷、吧台等区域，镜头可浏览。
- **多 OC 共存**：多位 OC 以纸片立绘出现在各自区域，显示当前活动；可以放入自己的 OC。
- **AI 对话**：与 OC 对话时带入共享账本里的近期事件，能接住房车里发生的事。
- **首次切入懒加载**：3D 资产在第一次进入营地时加载并常驻缓存。

## 区域 id（与参考实现一致）
`tipi_front` `bar_lounge` `safari_deck` `rv_lawn`

## 接入卡组
- 出口：点击草坪上停泊的房车（`rv_lawn`）→ 房车玄关（`rv07_airlock`）。
- 生命周期：`mount / resume / pause`；pause 时暂停渲染循环。
- 空间门禁：2D 纸片立绘只放在可站立平面；跟拍机位接近平视中景，避免高角度俯拍暴露纸片感。
- 音频：雨声、篝火和 BGM 由宿主托管。

## 可运行脚手架（v0.2.0）

```bash
card2game templates scaffold rainy-camp-multi-oc cards/my-camp
cd cards/my-camp && python3 -m http.server 8000
```

- Three.js 实时雨夜营地：湿草地雨圈、尖顶主帐、原木吧台、篝火与火光闪动、松林、雨线，草坪上停着一辆亮着暖窗的房车。
- 三位 OC（小满、老周、阿澈）以纸片立绘站在各自区域；可换成自己的透明 PNG。
- 底部区域按钮在尖顶主帐、原木吧台、狩猎帐、房车草坪之间切换，机位是接近平视的中景。
- 点击 OC 弹出对话气泡，有机会接起共享账本里其他卡最近发生的事；账本里已经去了别的卡的角色不会在营地出现（实体守恒）。
- 点击草坪上的房车或底部「去房车」发出跨卡传送请求（`rv_lawn` → `rv07_airlock`）。
- Three.js 已放在 `vendor/`；`card.manifest.json` 里的 `deckCard` 可直接放进 deck.json。

双卡串联成品：[房车露营模拟器 / 雨夜房车与营地](https://doki-deck-nomad-camp.pages.dev/)。
