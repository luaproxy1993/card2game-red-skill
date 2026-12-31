# NOMAD-09 房车陪伴（nomad-09-rv-companion）

参考作品：[房车模拟器（极简版）](https://nomad-warm-rv.pages.dev/) · 仓库 [nomad-warm-rv](https://github.com/luaproxy1993/nomad-warm-rv)。在双卡卡组中的样子见 [房车露营模拟器](https://doki-deck-nomad-camp.pages.dev)。

## 机制骨架
- **舱室切换**：8 个舱室（驾驶舱、小厨房、双屏工位、卧室、淋浴间、储物舱、玄关、观景卡座），每个舱室一段固定机位动态循环视频。
- **拖屏与前景遮罩**：横向惯性拖屏浏览舱室；竖屏站位使用从原帧提取的透明前景遮罩，横屏串门角色用腰部以上半身构图。
- **OC 陪伴**：角色在舱室里做符合人设的小事，点击触发口语化对话。
- **物资互动**：自热餐盒、咖啡机、橘猫心情、中控电台等写入共享账本。

## 区域 id（与参考实现一致）
`rv01_cockpit` `rv02_kitchen` `rv03_desk` `rv04_bedroom` `rv05_shower` `rv06_storage` `rv07_airlock` `rv08_lounge`

## 接入卡组
- 出口：玄关（`rv07_airlock`）推门 → 营地草坪（`rv_lawn`）。
- 生命周期：`mount / resume / pause`；pause 时暂停视频，resume 时续播，不重新加载。
- 音频：不自己播放 BGM，交给卡组宿主，切卡不断流。
- 读账本：显示从营地串门过来的角色；写账本：角色离开、消耗物资、换电台。

## 可运行脚手架（v0.2.0）

```bash
card2game templates scaffold nomad-09-rv-companion cards/my-rv
cd cards/my-rv && python3 -m http.server 8000
```

- 8 个舱室，底部舱室条切换；每个舱室的 `video` 字段留空时，用程序绘制的暖光雨夜动态画面代替，填入自己的 mp4 就换成真实的固定机位动态循环，切换时双 `<video>` 交叉淡入。
- 横向拖屏带惯性，限制在当前舱室画面宽度内；「横屏」按钮可手动旋转画面。
- 金色呼吸光圈热点：自热餐盒、咖啡机、橘猫、电台会读写共享账本 `resources`，对话是口语。
- 玄关的舱门和底部「推门去营地」会发出跨卡传送请求（`rv07_airlock` → `rv_lawn`）。
- 账本 `npcLocations` 里位于当前舱室的角色会以串门访客出现（实体守恒）。
- `card-adapter.js` 提供共享账本与 `mount / resume / pause` 约定；`card.manifest.json` 里的 `deckCard` 可直接放进 deck.json。

双卡串联成品：[房车露营模拟器 / 雨夜房车与营地](https://doki-deck-nomad-camp.pages.dev/)。
