# 舱内 · 逐舱人工检查清单

v1 已删除，现在只有一套内装（`src/ship3d/scene/interior/`）。这份清单用于大改（换舱、
换 GLB、调锚点）之后的目视回归；`npm run smoke` 只覆盖「页面能开、模型不 404」，
穿模 / 机位 / 坐姿这些东西只能靠眼睛。

## 怎么跑

```bash
npm run dev
# 竖屏（OBS 主用）与横屏各看一遍
http://localhost:5173/?page=ship&layout=portrait&debug=1
http://localhost:5173/?page=ship&layout=landscape&debug=1
```

`&debug=1` 打开 Stats 与 DebugPanel，用 `window.__ship3d.focusRoom('<room_id>')`
或直接点舱室内衬逐个舱看。

## 逐舱检查（20 舱都要过一遍）

- [ ] 没有穿模：家具不出墙、不进地板、不切到邻近舱
- [ ] 没有 z-fighting：地板 / 墙面 / 贴片之间不闪
- [ ] 机位没被挡：`cams[0]`（wide）能看全本舱，`cams[1]`（detail）主体在画面内
- [ ] 门洞没被封：door 位置能过人，门扇能开合
- [ ] 剖面遮罩正确：只有被剖开的舱露出内衬，前脸不被误遮
- [ ] 船员能坐对：每个 seat 锚点的角色落在座具上（`mess` 的三张长凳、`bridge` 两个驾驶席、
      `briefing` 两个简报席、`medbay` 两把扶手椅、各舱 `bed`）
- [ ] 船员能走：从候梯位进门、走到每个锚点都不卡住

## 重点舱的对照点

| 舱 | 要看什么 |
|---|---|
| `bridge` | 空船长席 + 誓约红坐垫、投票祭台、两个驾驶席朝向、后墙主视屏、星图台 |
| `mess` | 誓约墙正对剖面镜头、圆桌 + 六把椅、两条长凳（`mess_seat_*` 就在 +z 侧长凳上）、厨区 |
| `medbay` | 诊疗床 / 扫描拱 / 监护屏，右舷疏导角（对谈椅） |
| `cold_store` | GLB 货架落位、货箱不穿墙 |
| `core` / `engine_control` / `workshop` | 大件设备不出舱、灯光不压暗主体 |
| `gym` / `briefing` / `landing_bay` | v4.5 新增舱，重点看门、锚点与 GLB 家具 |

## 性能

- `&debug=1` 看 Stats：OBS 竖屏目标 60 fps
- 切换镜头时不应有一次性卡顿（GLB 都是首屏预加载，卡顿通常意味着新加了同步 `useGLTF`）

## 出问题怎么回退

内装已经没有第二套实现可切，回退靠 git：`git revert` 那个提交，
或者在分支上修。`public/models/*.glb` 走 Git LFS，回退时注意 LFS 对象也要在。
