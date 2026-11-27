# Cabin interior v2 —— 切默认前的验收清单

目标：确认可以把 `interior=v2` 设为默认（见 `cabin-interior-v2.md` 的「切默认」三步）。
v2 已覆盖全部 20 舱，所以这不是「v2 做完没」，而是「v2 上播有没有问题」。

## 怎么跑

```bash
npm run dev
# 对照看两条路径，同一相机位各截一张
http://localhost:5173/?page=ship&layout=portrait          # v1（当前默认）
http://localhost:5173/?page=ship&layout=portrait&interior=v2
```

`&debug=1` 打开 Stats 与 DebugPanel，用 `window.__ship3d.focusRoom('<room_id>')`
或点击舱室内衬逐个舱看。

## 逐舱检查（20 舱都要过一遍）

- [ ] 没有穿模：家具不出墙、不进地板、不切到邻近舱
- [ ] 没有 z-fighting：地板 / 墙面 / 贴片之间不闪
- [ ] 机位没被挡：`cams[0]`（wide）能看全本舱，`cams[1]`（detail）主体在画面内
- [ ] 门洞没被封：door 位置能过人，门扇能开合
- [ ] 剖面遮罩正确：只有被剖开的舱露出内衬，前脸不被误遮
- [ ] 船员能走：从候梯位进门、走到每个锚点都不卡住（观察 5 分钟即可）

## 重点舱的对照点

| 舱 | 要看什么 |
|---|---|
| `bridge` | 空船长席 + 誓约红坐垫、投票祭台、两个驾驶席朝向、后墙主视屏、星图台 |
| `mess` | 誓约墙正对剖面镜头、长桌 + 座具、厨区（v4.5 起 galley 并入 mess） |
| `medbay` | 诊疗床 / 扫描拱 / 监护屏，右舷疏导角（对谈椅） |
| `cold_store` | GLB 货架落位、货箱不穿墙 |
| `core` / `engine_control` / `workshop` | 大件设备不出舱、灯光不压暗主体 |
| `gym` / `briefing` / `landing_bay` | 只有 v2 版本，v1 路径也走它，重点看门与锚点 |

## 性能

- `&debug=1` 看 Stats：OBS 竖屏目标 60 fps，`calls` 与 `tris` 与 v1 同机位对比不应明显上涨
- 三个新增 GLB 舱（cold_store / core / escape_bay）切换镜头时不应有一次性卡顿

## 回滚

1. URL 加 `interior=v1`（切默认后仍保留一个版本）
2. 或删掉 `localStorage` 的 `redship.interior`
3. 真要回退提交：`git revert` 切默认那一个 commit，`scene/interior/` 在删除前一直可用
