# 更新与维护 / Updating

本 Skill 会随着 DokiDeck 的迭代持续更新。所有分发方式都来自同一个仓库：
https://github.com/luaproxy1993/card2game-red-skill

## 使用者如何更新

| 方式 | 命令 |
|---|---|
| git | `cd card2game-red-skill && git pull` |
| npx | `npx github:luaproxy1993/card2game-red-skill@main <命令>`（每次取 main 最新） |
| Red Skill 压缩包 | 从 Releases 下载最新 `card2game-red-skill-<版本>.skill` 或 `.zip`，覆盖旧目录 |

查看版本：`card2game version`；查看更新方法：`card2game update`。

## 维护者发布新版本

1. 修改 CLI、范例或规范。
2. 如果 card2game 网页版引擎有更新，同步内置引擎：
   ```bash
   CARD2GAME_SRC=/path/to/card2game npm run sync-engine
   ```
   `vendor/ENGINE_SOURCE.json` 会记录来源提交。
3. 升级 `package.json`、`skill-package.json`、`SKILL.md` 里的版本号，并在 `CHANGELOG.md` 顶部写一条。
4. 运行测试：`npm test`
5. 打包：`npm run pack`，产物在 `dist-skill/`。
6. 密钥扫描：确认仓库和压缩包里没有任何 API Key / Token。
7. 提交并推送，打 tag `v<版本>`，把压缩包附到 Release。

## 新增卡牌机制范例

在 `templates/cards/<新id>/` 新建 `template.json`（含 `id` `name` `genre` `summary` `status`）和 `README.md` 或 `GUIDE.md`，可选 `scaffold/` 目录存放可运行脚手架。`card2game templates` 会自动列出；`templates scaffold` 会把 `scaffold/` 放到输出根目录，并按需附上 `templates/shared/` 的适配器和 `templates/vendor/` 的 Three.js。

## 新增卡组规则

修改 `specs/deck-composition.md` 说明规则，必要时同步 `specs/deck.schema.json` 和 `src/deck.mjs` 的校验逻辑，并补测试。
