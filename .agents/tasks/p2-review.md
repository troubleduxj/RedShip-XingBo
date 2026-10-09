# 红船号 3D 舞台 P2：动效参数归口 fx.config 与 postprocessing 锁定说明（第 2 轮审查）

这是 P2 审查的第 2 轮，看的是第 1 轮两条发现的修复。

第 1 轮的发现 1 是阻塞项：FEAT-004 新写的道具着色器里还有动效速率字面量。这一轮把它们全部迁到 `fx.config.ts`，以 uniform 形式传进着色器，数值不变。核心等离子体的噪声演化速率是同类遗漏，也顺带迁了。

发现 2 是非阻塞项：`postprocessing` 是幽灵依赖。修法用的是注释方案，在 `Effects.tsx` 文件头写明了锁定前提，`package.json` 没有改。

本轮改动只涉及 6 个源码文件，都在第 1 轮的修改或新增列表里：
- `fx.config.ts`
- `CommandProps.tsx`
- `LivingProps.tsx`
- `PowerProps.tsx`
- `Effects.tsx`
- `config.test.ts`

我复跑了测试和构建：`npm test` 共 11 个文件 76 个测试全部通过，`npm run build` 0 错误。基线哈希比对结果是新增 19、修改 35、未改 26、删除 0，和第 1 轮一致。

Watch for：没有新的阻塞项。第 1 轮已经接受的两项取舍仍然存在，本轮不再列入：
- B3：跟随乘梯时楼板扫过画面，停靠时楼层门玻璃叠在画面上。
- 候梯时 B 排和 A 排在走动中短暂穿插。

**Verdict**: APPROVED

## High-level view

动效参数现在只有一个来源，数值与迁移前完全一致：
- `FX.xin`：「薪」环和「眼」的呼吸，以及「眼」的虹膜转速。
- `FX.medMonitor.sweep`：心电扫描速度。
- `FX.gauge`：仪表指针的摆幅、摆速、摆速离散和高频抖动。
- `FX.holo.twinkle`：全息点闪烁。
- `FX.hydro.mistSway`：水雾横摆。
- `FX.core.churn`：核心等离子体的噪声演化。

各着色器都改成读同名 uniform。`config.test` 加了两层防回归（confirmed）：一层断言新字段的值，另一层用 `?raw` 读三个道具文件的源码，断言不再出现 `uTime * <数字>`，也不再有写死数值的 `uBase`。我又用 grep 扫了整个 `scene/**`，没有找到其他把时间乘以数字字面量的动效速率。剩下的 `* 1.3`、`* 2.71` 这类乘数都是乘在 FX 频率之后的谐波比，属于波形形状，不是独立的速率参数。

`postprocessing` 的锁定前提写得准确（confirmed）。lockfile 里 `@react-three/postprocessing` 是 2.19.1，它的 dependencies 声明 `postprocessing ^6.32.1`，顶层 `node_modules/postprocessing` 锁在 6.39.5，和注释一致。`package-lock.json` 的修改时间早于 P2 基线，说明 P2 期间没有动过它。`package.json` 的哈希与基线一致。

其余约束和第 1 轮结论相同：
- `CryoProps.tsx` 的哈希与基线一致，D8 没有被触及。
- 光源仍然只有 `Lights.tsx` 渲染的那几盏，任何新增或修改的组件里都没有新的灯光节点。
- 没有新依赖，也没有越界改动。

verify-p2.md 第 0' 节记录了本轮全部机位的 DC，最大值 336，因为只改了 uniform，DC 没有变化。我看了 `int2-l-room-bridge-0` 和 `int2-l-room-engine_control-0` 两张截图：琥珀色的「薪」环和舰桥上的 CRT 都正常渲染，5 块指针仪表也都正常，没有着色器编译失败的迹象。

<details>
<summary>Issues (0)</summary>

第 1 轮的两条发现都已解决，本轮没有新增问题。

</details>

<details><summary>Details</summary>

## 迁移的覆盖面与防回归

`config.test` 的源码断言只覆盖 `CommandProps`、`LivingProps`、`PowerProps` 三个文件（confirmed）。以后如果别的文件新写着色器，又把速率写成字面量，这条测试拦不住（非阻塞：目前 `scene/**` 的 grep 结果里，不存在这种字面量）。

## 证据与未能验证的项

我亲自做了这些：
- 复跑 `npm test` 和 `npm run build`。
- 用 `Get-FileHash` 和基线逐个比对文件。
- 找出 11:03（第 1 轮审查）之后改过的文件。
- 用 node 读取 lockfile 里的版本号。
- grep 了光源和时间字面量。
- 看了两张 int2 截图。

DC 读数、控制台 0 error、`?page=` 原型键回退，这几项依据的是 verify-p2.md 第 0' 节，我没有重跑 Playwright。真 GPU 下的帧率、OBS 实测、动效实际在动的观感，仍然没有验证。

</details>

<details>
<summary>File map（本轮）</summary>

- `ship3d/fx.config.ts`：新增 `xin`、`medMonitor`、`gauge`，补充 `holo.twinkle`、`hydro.mistSway`、`core.churn`
- `scene/decks/props/CommandProps.tsx`：全息闪烁、「薪」环和「眼」改读 uniform
- `scene/decks/props/LivingProps.tsx`：水雾横摆、心电扫描改读 uniform
- `scene/decks/props/PowerProps.tsx`：仪表指针、等离子体 churn 改读 uniform
- `scene/Effects.tsx`：文件头补充 postprocessing 的锁定前提
- `__tests__/config.test.ts`：新增 FX 字段断言和源码字面量断言

改动范围以 `p2-baseline.sha256.json` 的哈希比对为准，P2 全量文件清单见第 1 轮审查和 verify-p2.md 第 8 节。

</details>
