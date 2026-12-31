# DokiDeck 卡组组合规范（deck composition spec v1）

> 依据首套标杆双卡实机：[房车露营模拟器](https://doki-deck-nomad-camp.pages.dev)（[doki-deck-nomad-camp](https://github.com/luaproxy1993/doki-deck-nomad-camp)）= [NOMAD-09 暖光房车](https://nomad-warm-rv.pages.dev/) ↔ [雨夜营地](https://doki-rainy-camp.pages.dev/)。
> 清单格式见 [deck.schema.json](deck.schema.json)，参考清单见 [examples/decks/nomad-rainy-camp.deck.json](../examples/decks/nomad-rainy-camp.deck.json)。

## 1. 概念

- **卡牌 Card**：一张独立可玩的游戏切片。可以是文字 RPG、2D 视频循环、3D 实时场景、街机动作、点击冒险或数字人。内部用什么引擎不限。
- **卡组 Deck**：一个很薄的宿主，把 2 张以上卡牌串起来，提供跨卡入口、共享账本、角色定位地图和不断流音频。
- **共享账本 deckLedger**：卡与卡之间唯一的轻量 JSON 状态总线。

## 2. 薄宿主原则

宿主只提供生命周期插座和可选的跨卡协议，不绑定任何玩法：

```js
card.mount(container, deckContext)  // 首次进入：创建场景
card.resume(deckContext)           // 切回：恢复渲染/视频，读取最新账本
card.pause()                       // 切走：暂停渲染/视频，写回账本
```

`deckContext` 至少包含：`ledger`（读写共享账本）、`goTo(cardId, zone?)`（跨卡跳转）、`audio`（宿主音频控制）。

## 3. 组合步骤

1. 选定卡牌：`card2game templates` 查看范例，或用 `card2game build` 生成文字 RPG 卡。
2. 初始化清单：`card2game deck init my-deck --cards nomad-09-rv-companion,rainy-camp-multi-oc`，或 `--example nomad-rainy-camp` 直接拿标杆清单改。
3. 给每张卡声明 `zones`（房间/区域），它们是地图落点和角色位置的坐标。
4. 设计 `portals`（跨卡入口）：每个方向都要有入口，并且入口最好长在场景里（推门、点击停泊的房车），底部按钮和地图作为补充。
5. 填写 `sharedState`：角色初始位置、共享物资、近期事件。
6. 配置 `audio`：由宿主托管，`continuous: true`。
7. `card2game deck validate my-deck/deck.json` 通过后再实现宿主与各卡接入。

## 4. 共享账本字段

| 字段 | 含义 | 规则 |
|---|---|---|
| `npcLocations` | 角色 id → `{ card, roomOrZone, activity, bubble, since }` | **实体守恒**：同一角色、宠物或唯一道具同一时刻只能在一张卡里，不能两边同时出现 |
| `resources` | 共享物资，如 `food`、`coffee`、`catMood`、`radioStation` | 一张卡消耗，另一张卡能看到变化 |
| `recentEvents` | `{ ts, text, card }` 列表 | 跨卡因果：在房车偷吃的事，营地的 OC 聊天能自然接梗 |
| `activeCard` | 当前激活的卡 | 由宿主维护 |

宽容原则：每张卡只读写自己认识的字段，其余字段原样保留。

## 5. 可选跨卡插件

- `ledger` 共享账本与实体守恒
- `map` 实时角色定位地图：竖屏上下分区、桌面左右并排；点区域或角色头像可跨卡直达
- `audio` 跨卡不断流音景：切卡只平滑切换滤波（如车内低通偏闷暖，到营地变室外通透），约 0.35 秒过渡
- `spatialGate` 空间门禁：跨卡串门的 2D 立绘只放在可站立平面；横屏默认腰部以上半身构图
- `aiBridge` 跨卡记忆与 AI 桥接：前端不出现任何 API Key；小红书容器内用 `window.xhs.AI`，公开网页走服务端代理

## 6. 四条底线

1. **单卡独立可玩**：拔掉宿主，每张卡仍是完整作品（`standalone: true`）。
2. **表现层自治**：不为统一引擎牺牲单卡最出效果的画面路径。
3. **竖屏顶部零常驻 HUD**：控制条停靠底部，避开手机状态栏和平台按钮。
4. **按需加载**：首屏只加载当前卡，重资产卡首次切入时懒加载并缓存。

## 7. `card2game deck validate` 检查项

- `schema` 为 `dokideck/1`，至少 2 张卡，卡 id 不重复
- 每张卡有来源、`standalone: true`、`mount / resume / pause`
- 每个 portal 指向存在的卡和区域；所有卡互相连通；单向入口给出警告
- `npcLocations` 中角色所在的卡和区域存在；同一角色不能写成多个位置
- `resources`、`recentEvents` 存在且格式正确
- 启用音频时 `audio.continuous` 必须为 true
- 竖屏顶部常驻 HUD 不允许
