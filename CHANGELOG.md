# Changelog

## 0.1.0 · 2026-12-31

首个公开版本，随小红书「我做了个文游一键还原为完整游戏的东西！」发布。

- CLI：`help` `version` `online` `build` `validate` `export` `publish` `templates` `deck init` `deck validate` `pixverse` `update`
- `build` 支持 `.docx` `.txt` `.md` `.json` `.png`，复用 card2game 网页版同一套编译与画面生成引擎（card2game `9f014bf`），默认走 https://card2game.pages.dev 赞助额度，可用 `DEEPSEEK_API_KEY` 自带 Key。
- 硬性质量门禁：输入边界、不降级、逐地点专属场景图与动态循环、无占位名与模板文本、数值 / 时间 / 结局 / 选项完整。
- 卡牌机制范例：文字 RPG / 角色卡、NOMAD-09 房车陪伴、雨夜营地多 OC。
- 卡组组合规范 `specs/deck-composition.md` 与 `specs/deck.schema.json`，附 NOMAD-09 房车 ↔ 雨夜营地参考清单。
- 命令行画面生成在 Node 中用 ffmpeg 截取清晰帧；动态循环被内容审核拒绝时，会重新生成该地点自己的场景图后再试；`--resume` 可接着上次未完成的进度只补缺失画面。
