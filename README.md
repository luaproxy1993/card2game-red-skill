# Card2Game CLI · DokiDeck 心动卡组（Red Skill）

把文游指令、`.docx`、SillyTavern 角色卡或设定集，一键变成完整可玩的游戏卡牌；再把多张卡牌串联成自己的游戏卡组。

Card2Game / DokiDeck 不只做文字 RPG。它是一个持续扩充的多品类卡牌机制库：文字 RPG、双摇杆体素射击、3D 场景陪伴（房车）、多 OC 空间（营地）、3DGS 油画空间。每个品类都能用 `card2game templates scaffold <id> <目录>` 生成可直接运行的脚手架，再串进卡组。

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
node bin/card2game.mjs templates scaffold twin-stick-voxel-shooter cards/my-shooter
node bin/card2game.mjs templates scaffold 3dgs-oil-painting-world cards/my-isle
node bin/card2game.mjs deck init my-deck --example nomad-rainy-camp
node bin/card2game.mjs deck validate my-deck
```

## 卡牌机制范例与示范

| 范例 id | 品类 | 示范作品 |
|---|---|---|
| `text-rpg-character-card` | 文字 RPG / 角色卡 | [晚清：留洋千金模拟器](https://card2game.pages.dev/?g=j2d9sehb) |
| `twin-stick-voxel-shooter` | 双摇杆体素射击 | [邻居快跑！僵尸来了](https://luaproxy1993.github.io/zamn-voxel-90s/) |
| `nomad-09-rv-companion` | 3D 场景陪伴 · 房车（2D 动态循环） | [NOMAD-09 · 暖光高科技房车](https://nomad-warm-rv.pages.dev/) |
| `rainy-camp-multi-oc` | 多 OC 空间 · 营地（3D 实时） | [把 OC 们放进营地！](https://doki-rainy-camp.pages.dev/) |
| `3dgs-oil-painting-world` | 3DGS 油画空间 | [死亡岛 1883](https://luaproxy1993.github.io/isle-of-the-dead-3dgs/) |

双卡卡组：[房车露营模拟器 / 雨夜房车与营地](https://doki-deck-nomad-camp.pages.dev)

## License

MIT

> 命令行生成画面需要本机安装 ffmpeg（用于从 PixVerse 生成结果中截取清晰画面）；没有 ffmpeg 时可以用线上版 https://card2game.pages.dev。
