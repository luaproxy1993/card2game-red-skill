# Card2Game CLI · DokiDeck 心动卡组（Red Skill）

把文游指令、`.docx`、SillyTavern 角色卡或设定集，一键变成完整可玩的游戏卡牌；再把多张卡牌串联成自己的游戏卡组。

- 线上使用：https://card2game.pages.dev
- 在 Code Agent 中使用：见 [SKILL.md](SKILL.md)
- 卡组组合规范：[specs/deck-composition.md](specs/deck-composition.md)
- 更新方法：[docs/UPDATING.md](docs/UPDATING.md)

## 安装

```bash
git clone https://github.com/luaproxy1993/card2game-red-skill
cd card2game-red-skill
node bin/card2game.mjs help
```

或直接：`npx github:luaproxy1993/card2game-red-skill help`

需要 Node 18+，无第三方依赖。

## 快速开始

```bash
node bin/card2game.mjs online
node bin/card2game.mjs build 我的文游.docx
node bin/card2game.mjs validate card2game-out/我的文游 --source 我的文游.docx
node bin/card2game.mjs templates
node bin/card2game.mjs deck init my-deck --example nomad-rainy-camp
node bin/card2game.mjs deck validate my-deck
```

## 示范

- 文游卡牌：[晚清：留洋千金模拟器](https://card2game.pages.dev/?g=j2d9sehb)
- 房车卡牌：[NOMAD-09 · 暖光高科技房车](https://nomad-warm-rv.pages.dev/)
- 营地卡牌：[雨夜营地](https://doki-rainy-camp.pages.dev/)
- 双卡卡组：[房车露营模拟器](https://doki-deck-nomad-camp.pages.dev)

## License

MIT

> 命令行生成画面需要本机安装 ffmpeg（用于从 PixVerse 生成结果中截取清晰画面）；没有 ffmpeg 时可以用线上版 https://card2game.pages.dev。
