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
