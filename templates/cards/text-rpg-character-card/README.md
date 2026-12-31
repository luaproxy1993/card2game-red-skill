# 文字 RPG / 角色卡（text-rpg-character-card）

Card2Game 卡牌创建机的默认机制。输入一份文游指令、`.docx`、SillyTavern 角色卡（PNG/JSON）或设定集，产出一张可以独立游玩的文字游戏卡牌。

## 机制骨架
- **AI 导演回合制**：每回合输出旁白、角色台词、数值变化和 2–8 个选项，允许自由输入行动。
- **全量数值**：保留原作定义的全部核心数值（最多 8 项），另存货币、隐藏值、NPC 关系、待办。
- **时间系统**：`timeSystem` 记录时间单位、起始时间、推进方式和里程碑；时间不能停在「第 0 回合」。
- **多结局**：`endings` 列出 3–8 个结局及触发条件，达成后展示结局回顾卡。
- **长程记忆**：`persistentState` 保存滚动记忆、NPC、货币、隐藏值、待办、已用事件和标记，支撑 50 回合以上。
- **逐地点画面**：每个明确地点都有自己的场景图和固定机位无缝动态循环；三幕开场漫画忠实原作开场。
- **原作文风**：`styleGuide` 记录文风、篇幅、选项数、物品栏规则和禁忌。

## 制作
```bash
card2game build 我的文游.docx --out cards/my-text-rpg
card2game validate cards/my-text-rpg --source 我的文游.docx
```

## 接入卡组
- 生命周期：实现 `mount / resume / pause`，切换时保存当前回合与 persistentState。
- 共享账本：把会影响其他卡的结果（获得的物品、角色去向、关键事件）写入 `sharedState.resources / npcLocations / recentEvents`。
- 单卡独立：拔掉卡组宿主后，这张卡仍能完整游玩。

## 质量门禁
见 SKILL.md「硬性质量门禁」。`card2game validate` 必须通过。

## 可运行脚手架（v0.2.0）

```bash
card2game templates scaffold text-rpg-character-card cards/my-text-rpg
```

脚手架里有一张可离线直接玩的迷你文字 RPG「雨夜驿站」，用来看清数值、时间推进、选项代价和多结局的结构。要还原自己的文游指令、`.docx` 或角色卡，请用 `card2game build`，它会生成带三幕开场漫画、逐地点场景图和动态循环的完整卡牌。
