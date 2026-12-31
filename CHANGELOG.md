# Changelog

## 0.2.0 · 2026-12-31

Card2Game / DokiDeck 不只做文字 RPG：卡牌机制范例扩充为多品类库，每个范例都能生成可运行脚手架。

- 新增范例 **双摇杆体素射击** `twin-stick-voxel-shooter`（示范：[邻居快跑！僵尸来了](https://luaproxy1993.github.io/zamn-voxel-90s/)）：微体素暴露面剔除 + 烘焙 AO、竖屏斜俯视镜头、WASD + 鼠标与手机浮动双摇杆、五波推进、四种敌人、救援邻居、受击顿帧 / 闪白 / 粒子 / 震屏、WebAudio 合成音效。
- 新增范例 **3DGS 油画空间** `3dgs-oil-painting-world`（示范：[死亡岛 1883](https://luaproxy1993.github.io/isle-of-the-dead-3dgs/)）：Three.js + WebGL2 高斯笔触泼溅，可加载 `.splat` / 3DGS `.ply`，无资产时使用程序生成的分层笔触孤岛；乘舟导览、自由环绕、视角预设、故事热点与合成钟声、雾、浮尘、水面波光。
- 五个范例都带可运行 `scaffold/`：`card2game templates scaffold <id> <目录>`（也兼容 `--out`）生成可直接试玩的静态页面，附 `GUIDE.md` 与 `card.manifest.json`（含可放进 deck.json 的 `deckCard`）。
- 房车、营地、文字 RPG 范例补上可运行脚手架；房车与营地范例补充示范链接和双卡卡组链接 [雨夜房车与营地](https://doki-deck-nomad-camp.pages.dev/)。
- 共用 `templates/shared/card-adapter.js`：共享账本读写、实体守恒查询、跨卡传送消息、`mount / resume / pause` 绑定。Three.js r174 随包放在 `templates/vendor/`，脚手架不依赖外网 CDN。
- `templates show` 优先显示 `GUIDE.md`。
- 测试从 31 项增加到 82 项，覆盖 5 个范例的脚手架生成、脚本语法、清单与卡组校验。

## 0.1.0 · 2026-12-31

首个公开版本，随小红书「我做了个文游一键还原为完整游戏的东西！」发布。

- CLI：`help` `version` `online` `build` `validate` `export` `publish` `templates` `deck init` `deck validate` `pixverse` `update`
- `build` 支持 `.docx` `.txt` `.md` `.json` `.png`，复用 card2game 网页版同一套编译与画面生成引擎（card2game `9f014bf`），默认走 https://card2game.pages.dev 赞助额度，可用 `DEEPSEEK_API_KEY` 自带 Key。
- 硬性质量门禁：输入边界、不降级、逐地点专属场景图与动态循环、无占位名与模板文本、数值 / 时间 / 结局 / 选项完整。
- 卡牌机制范例：文字 RPG / 角色卡、NOMAD-09 房车陪伴、雨夜营地多 OC。
- 卡组组合规范 `specs/deck-composition.md` 与 `specs/deck.schema.json`，附 NOMAD-09 房车 ↔ 雨夜营地参考清单。
- 命令行画面生成在 Node 中用 ffmpeg 截取清晰帧；动态循环被内容审核拒绝时，会重新生成该地点自己的场景图后再试；`--resume` 可接着上次未完成的进度只补缺失画面。
