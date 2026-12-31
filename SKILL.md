---
name: card2game
description: >-
  Card2Game CLI · DokiDeck 心动卡组：把文游指令、.docx、SillyTavern 角色卡（PNG/JSON）或设定集
  变成可玩的游戏卡牌，按硬性质量门禁校验，导出单文件网页、短链或小红书小工具包；
  提供多品类卡牌机制范例库（文字 RPG / 角色卡、双摇杆体素射击、NOMAD-09 房车陪伴、雨夜营地多 OC、3DGS 油画空间），
  每个范例都能用 templates scaffold 生成可运行脚手架，
  以及把多张卡牌串联成卡组（Deck）的组合规范。玩家可在线上 https://card2game.pages.dev 使用，
  也可在 Cursor、Claude Code、Codex 等 Code Agent 或小红书 Red Skill 中使用。
  Use when the user wants to turn a text-game prompt, docx, or character card into a playable game,
  validate a generated game, pick a card mechanic template, or compose cards into a deck.
metadata:
  version: "0.2.0"
---

# Card2Game CLI · DokiDeck 心动卡组

Card2Game 是「卡牌创建机」：丢进文游指令或角色卡，得到一张完整可玩的游戏卡牌。
Card2Game / DokiDeck **不只做文字 RPG**：它是一个持续扩充的多品类卡牌机制库——文字 RPG、双摇杆体素射击、3D 场景陪伴、多 OC 空间、3DGS 油画空间——每张卡都能单独玩，也能串进同一个卡组（Deck）。
DokiDeck 是「牌组创建机」的构想：把几张独立卡牌有机串联，组成玩家自己的游戏卡组。
本 Skill 会持续更新，更新方法见 [docs/UPDATING.md](docs/UPDATING.md)，变更见 [CHANGELOG.md](CHANGELOG.md)。

下文命令里的 `card2game` 指 `node <本目录>/bin/card2game.mjs`。需要 Node 18+，没有第三方依赖。

## 两种用法

- **线上用**：打开 https://card2game.pages.dev ，拖入文件即可生成。每位创作者有试用额度（约 5 美元 PixVerse 画面/动态额度 + 5 元人民币 DeepSeek 文本额度），用完可填自己的 Key。运行 `card2game online` 查看入口与说明。
- **在 Code Agent 里用**：把本目录放进 Agent 的 skills 目录（Cursor / Claude Code / Codex / Red Skill），Agent 按本文流程调用 CLI。
  - `git clone https://github.com/luaproxy1993/card2game-red-skill`
  - 或 `npx github:luaproxy1993/card2game-red-skill help`

## 额度与 Key

- 默认走 `https://card2game.pages.dev` 赞助代理，不需要任何 Key。
- 自带 DeepSeek Key：设置环境变量 `DEEPSEEK_API_KEY`，编译自动改用它；`--byok` 强制使用。
- 自带 PixVerse Key：设置 `PIXVERSE_API_KEY` 后用 `card2game pixverse --byok ...` 单独生成素材。完整自动构建的画面目前走赞助代理。
- **绝不**把 Key 写进文件、提交到仓库、打印到日志或放进截图。

## 一、把文本做成一张卡牌

1. **确认输入**：支持 `.docx` `.txt` `.md` `.json` 和带角色卡数据的 `.png`。
   - 文本 / docx：30–50,000 字；PNG / JSON 角色卡：正文合计不超过 120,000 字。
   - 超出范围会直接拒绝并说明原因。遇到这种情况，请用户截取核心设定，不要自行删改后硬做。
2. **构建**：
   ```bash
   card2game build 我的文游.docx --out cards/my-card
   card2game build card.png --theme parchment_ink
   card2game build 设定.md --no-publish        # 只要本地文件
   card2game build 我的文游.docx --export xhs  # 顺便打小红书小工具包
   ```
   构建依次完成：编译结构 → 三幕开场漫画 → 每个地点的场景图 → 每个地点的固定机位无缝动态循环 → 质量门禁 → 发布短链。动态循环比较慢是正常的，不要为了快而跳过。
3. **检查产物**（输出目录内）：
   - `game.json` 游戏数据；`index.html` 单文件网页；`game.c2g.json` 网站可导入的存档
   - `validation.json` 门禁结果；`publish.json` 短链与 editToken（editToken 不要公开）
4. **复查**：`card2game validate cards/my-card --source 我的文游.docx`，然后打开短链实际玩几回合。
5. **导出**：
   ```bash
   card2game export cards/my-card --format html
   card2game export cards/my-card --format c2g
   card2game export cards/my-card --format xhs
   ```
   小红书包上传前，用官方 minitool-zip-builder 审计，并在创作者模拟器和真机试玩。

## 二、硬性质量门禁

`card2game validate` 不通过就不能交付、发布或上传。构建命令在门禁失败时不会发布。

- **输入边界**：过短、过长或格式错误的输入直接拒绝。
- **不降级**：AI 编译没有完整解析时直接失败并提示重试，不能退回简陋模板。
- **逐地点画面完整**：每个明确地点都必须有**自己的**场景图和动态循环；缺失、文件不存在或与别的地点重复，都算失败。
- **无占位与模板**：标题、角色名不能是「主角」「未命名」等占位词；地点不能叫「主场景」；不能残留「命运的齿轮开始转动」「转折·相遇」、XML 标签等模板文本。纯文本模拟器没有固定主角时，角色名用「旁白」是正常的。
- **系统完整**：有数值且数值合法；时间不能停在「第 0 回合」；文游模拟器要有结局；开场至少 2 个选项；开场旁白或台词不为空；三幕开场漫画每幕都有画面。
- **还原原作**：保留原作的角色身份、性别与画风；开场符合原作开场和具体场景；原文列出的地点如果比游戏里多，会给出警告，需要人工核对。

## 三、中文文案

- 角色台词要像真人开口：「你别站水里，过来。」
- 台词不复述环境、不写舞台说明；画面和动作放在旁白里。
- 选项写成玩家会做的动作或会说的话，彼此方向不同。

## 四、卡牌机制范例（多品类）

```bash
card2game templates
card2game templates show twin-stick-voxel-shooter
card2game templates scaffold 3dgs-oil-painting-world cards/my-isle
card2game templates scaffold rainy-camp-multi-oc --out cards/camp
```

| id | 范例 | 类型 | 示范作品 |
|---|---|---|---|
| `text-rpg-character-card` | 文字 RPG / 角色卡（Card2Game 默认） | text-rpg | [晚清：留洋千金模拟器](https://card2game.pages.dev/?g=j2d9sehb) |
| `twin-stick-voxel-shooter` | 双摇杆体素射击 | arcade | [邻居快跑！僵尸来了](https://luaproxy1993.github.io/zamn-voxel-90s/) |
| `nomad-09-rv-companion` | NOMAD-09 房车陪伴（8 舱室 2D 动态循环） | video-loop-2d | [房车模拟器（极简版）](https://nomad-warm-rv.pages.dev/) |
| `rainy-camp-multi-oc` | 雨夜营地 · 多 OC（3D 实时场景） | realtime-3d | [把 OC 们放进营地！](https://doki-rainy-camp.pages.dev/) |
| `3dgs-oil-painting-world` | 3DGS 油画空间 | realtime-3d | [死亡岛 1883](https://luaproxy1993.github.io/isle-of-the-dead-3dgs/) |

房车与营地串成的双卡卡组示范：[雨夜房车与营地](https://doki-deck-nomad-camp.pages.dev/)。

### 用脚手架做一张非文字卡

1. `card2game templates show <id>` 读该品类的机制说明（`GUIDE.md`）：美术路线、操作、镜头、竖屏适配、打击感或氛围、卡组接口。
2. `card2game templates scaffold <id> <目录>` 生成可运行脚手架。输出目录里有 `index.html`、脚本、`GUIDE.md`、`card.manifest.json`，用到 Three.js 的范例会带上 `vendor/`（无需 npm install，也不依赖外网 CDN）。
3. 本地试玩：`cd <目录> && python3 -m http.server 8000`，浏览器打开 http://localhost:8000 。直接双击 HTML 会被浏览器的模块跨域限制拦住。
4. 按用户的题材改造：换配色、角色、敌人、热点故事、场景；保留该品类的操作手感和竖屏规则。
5. 交付前实际玩一遍，确认电脑和手机竖屏都能操作，控制条在底部，顶部没有常驻 HUD。

每张脚手架卡都实现 `window.Card2GameCard = { mount, resume, pause }`，并通过 `localStorage['dokideck:shared-ledger']` 读写共享账本；`card.manifest.json` 里的 `deckCard` 可以直接放进 deck.json 的 `cards[]`。

新增范例：在 `templates/cards/<id>/` 放 `template.json`、`README.md`（或 `GUIDE.md`），可选 `scaffold/` 目录，即可被 `templates` 列出并用 `scaffold` 生成。

## 五、把卡牌串联成卡组（Deck）

```bash
card2game deck init my-deck --example nomad-rainy-camp
card2game deck init my-deck --cards nomad-09-rv-companion,rainy-camp-multi-oc --title 房车露营
card2game deck validate my-deck/deck.json
```

按 [specs/deck-composition.md](specs/deck-composition.md) 设计，清单符合 [specs/deck.schema.json](specs/deck.schema.json)：

- 每张卡实现 `mount / resume / pause`，并且单独拿出来也能玩。
- `portals` 双向跨卡入口，优先长在场景里（房车玄关推门、点击营地草坪上停泊的房车）。
- `sharedState` 共享账本：角色位置 `npcLocations`（实体守恒，同一角色不能同时出现在两张卡）、物资 `resources`、近期事件 `recentEvents`（跨卡因果）。
- BGM 由宿主托管，切卡不断流。
- 竖屏顶部零常驻 HUD，控制条在底部。

参考成品：[房车露营模拟器](https://doki-deck-nomad-camp.pages.dev)。目前 CLI 负责生成和校验卡组清单；卡组宿主页面仍按参考仓库实现，在线牌组创建机还在制作中。

## 命令速查

| 命令 | 作用 |
|---|---|
| `card2game help` / `version` | 帮助 / 版本 |
| `card2game online` | 线上入口、额度与 Key 说明 |
| `card2game build <input>` | 编译 + 生成画面 + 门禁 + 发布 |
| `card2game validate <game.json\|dir>` | 质量门禁 |
| `card2game export <game.json\|dir> --format html\|c2g\|xhs` | 导出 |
| `card2game publish <game.json\|dir>` | 门禁通过后发布短链 |
| `card2game templates` | 卡牌机制范例 |
| `card2game deck init` / `deck validate` | 卡组清单 |
| `card2game pixverse ...` | 单独生成动态素材 |
| `card2game update` | 版本与更新方法 |

> 命令行生成画面需要本机安装 ffmpeg（用于从 PixVerse 生成结果中截取清晰画面）；没有 ffmpeg 时可以用线上版 https://card2game.pages.dev。
