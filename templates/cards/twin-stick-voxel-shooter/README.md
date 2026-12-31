# 双摇杆体素射击（twin-stick-voxel-shooter）

参考作品：[邻居快跑！僵尸来了](https://luaproxy1993.github.io/zamn-voxel-90s/) · 仓库 [zamn-voxel-90s](https://github.com/luaproxy1993/zamn-voxel-90s)

这是一张**非文字、街机动作**卡牌。参考作品是 90 年代 B 级片风格的 HD-2D 体素射击：微体素 3D 街区 + 像素纸片角色，5 个关卡、30 种敌人、救邻居、开出口。脚手架保留它验证过的骨架，做成一关五波的「街区守卫」，方便在此基础上换题材。

## 生成并运行脚手架

```bash
card2game templates scaffold twin-stick-voxel-shooter cards/my-shooter
cd cards/my-shooter
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000
```

脚手架是纯静态页面，Three.js r174 已随包放在 `vendor/`，不需要 npm install，也不依赖外网 CDN。直接双击 `index.html` 会被浏览器的模块跨域限制拦住，请用本地服务器打开。

| 文件 | 作用 |
|---|---|
| `index.html` / `style.css` | 页面、底部状态条、双摇杆、开始/暂停面板 |
| `game.js` | 体素场景、镜头、输入、波次、敌人、打击感、音效、卡组插座 |
| `card.manifest.json` | 卡牌清单，含可直接放进 deck.json `cards[]` 的 `deckCard` |
| `vendor/` | Three.js（MIT） |

## 机制骨架（与参考作品一致的做法）

### 1. 微体素美术
- 体素网格只生成**暴露面**，相邻实心体素之间的面剔除。
- 每个面按朝向给固定明暗（顶面最亮、底面最暗），顶点再乘**四邻域烘焙 AO**（`AO_CURVE = [1.0, 0.80, 0.62, 0.44]`），并按 AO 梯度翻转四边形对角线，避免插值出 X 形暗纹。
- 材质用 `MeshLambertMaterial({ vertexColors: true })`，比 PBR 便宜，手机上也稳。
- 渲染：DPR 上限 1.5，`PCFShadowMap`，ACES 色调映射。像素角色贴图用 `NearestFilter`。
- 想要更精致：把场景拆成区块分别合并（参考作品的 chunk batching），角色换成 8 方向像素序列帧纸片。

### 2. 镜头与 9:16 竖屏
- 斜俯视跟随镜头，平滑跟随玩家。
- `aspect < 0.85` 视为竖屏：FOV 从 56 提到约 58，机位高度约 37–40.5，后拉距离约 22–24，并让视线略向前偏（`lookShiftZ`），让玩家看到前方更多来敌。
- 横屏：FOV 45，机位高度 25.5，后拉 13.2。
- 玩家贴近地图边缘时，镜头焦点限制在场地内，避免竖屏上半部被界外虚空占满。
- 桌面横屏时，页面把舞台收成 9:16 的街机框，和参考作品的 CRT 竖屏框一致。

### 3. 操作
- **电脑**：WASD / 方向键移动；鼠标指向地面的位置决定瞄准方向；按住左键或空格射击。
- **手机**：左半屏任意处按下生成**浮动移动摇杆**，右半屏按下生成**浮动瞄准摇杆**，右摇杆推出死区即持续朝该方向射击。每根手指独立跟踪 `identifier`，互不抢占。
- 触摸开始时解锁 WebAudio。

### 4. 波次与敌人
- `WAVES` 定义每波数量、刷怪间隔和敌人池；一波清空后短暂休整再进入下一波，最后一波清空即胜利。
- `ENEMY_TYPES` 用数据描述敌人：血量、速度、半径、伤害、分数、体型。脚手架有慢速游荡、快速冲锋、高血量壮汉、远程吐弹四种；参考作品进一步扩展到 rush / lunge / lobber / shooter / splitter / turret / teleport / charger / boss 等 AI。
- 敌人朝玩家移动并互相避让，撞到房子、树和围墙会沿墙滑动。
- 开局第一波要让敌人尽快出现在竖屏画面里，第一秒就要有事发生。

### 5. 打击感
- **受击顿帧**：命中击杀时 `hitStop` 让模拟时间降到 8%，小怪约 45ms，大块头约 90ms。
- **受击闪白**：敌人被击中后材质 emissive 变白约 0.1 秒。
- **粒子**：一个 `InstancedMesh` 承载全部方块粒子，上限 600。
- **震屏**：按事件强度取最大值衰减。
- **音效**：WebAudio 合成（射击、命中、击杀、受伤、救援、波次），不依赖音频文件；之后可替换成采样。

### 6. 目标与奖励
- 场上有 4 位被困邻居，走近即救出并跟随玩家，每位 +500 分。
- 玩家血量归零失败；结算面板显示波次、救援数和得分。

## 接入卡组（Deck）
- 生命周期：`window.Card2GameCard` 提供 `mount() / resume() / pause()`；宿主也可以 `postMessage({ type: 'dokideck:pause' | 'dokideck:resume' })`。pause 会停掉渲染循环并记住是否正在游玩，resume 后继续。
- 共享账本：结算时写入 `localStorage['dokideck:shared-ledger']`：`resources.arcadeTickets`（按得分换算的街机券）、`resources.rescuedNeighbors`、`recentEvents` 追加一条结果。其他卡不认识的字段原样保留。
- 传送门：街机卡通常用结算页或场景里的出口作为跨卡入口，在 `card.manifest.json` 的 `portals` 里声明。
- 单卡独立：不接宿主也能完整游玩。
- 音频：如果卡组启用宿主音景，街机卡的 BGM 交给宿主或在 pause 时自行暂停。

## 改造建议
1. 换题材：改 `ROOMS` 配色、敌人名字与数值、救援对象。
2. 加武器：不同射速、散射、穿透、近战挥击，参考作品有 10 种日常物件武器。
3. 加关卡：把 `buildArena()` 按关卡参数化，通关后切换地图与敌人池。
4. 上小红书小工具前，按 minitool-zip-builder 审计，注意 10 MiB 包体上限。
