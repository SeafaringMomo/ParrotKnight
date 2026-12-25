# 调试时间跳（debug-time-skip）

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: user + Claude Code Game Studios
> **Last Updated**: 2026-12-12
> **Last Verified**: 2026-12-12
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-12-12 — OQ5: `?cheat=1` 若把「跳时间」直接给玩家，会同时绕过 Pillar 5 与 Pillar 6；OQ5 的推荐做法是把它收窄为「把 `skip` 暴露给非开发者」，但该范围尚未裁定。
> **Implements Pillar**: **6（练不到答案）** 为主 —— 概念 563 行明写 `level_cap` 曲线「需要 Stage A 的 debug 时间跳实测」；**Pillar 2（路自己会走）** 次之 —— 离线契约必须可被探针，否则 tick 与直播的偏差永远发现不了（概念 589 行）。

## Summary

**一个只给开发者用的时间跳**：给定存档与时长（`8h`、`3d`），它调系统 18 的 `simulate` 跑完这段缺席、经系统 20 的 `save()` 落盘，并把结果与完整诊断显示在一块面板上。它自己不含任何游戏规则——**它不模拟，它只注入时间**。它存在的理由是两条设计承诺各需要一个仪器：`level_cap` 曲线必须实测（Pillar 6），离线与在线的逐位一致必须可探针（Pillar 2）。玩家永不遇见它；生产构建里只有 `?debug=1` 能打开。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `offline-simulation, save-persistence`

## Overview

**一句话**：给定一份存档与一个时长（`8h`、`3d`），它调用系统 18 的 `simulate` 跑完这段缺席，再经系统 20 的 `save()` 落盘——**它不模拟，它只注入时间**。

**生产构建里玩家永远碰不到它**（`?cheat=1` 只在 DEV 构建生效，见 R7/R8）。它存在是因为两条设计承诺各需要一个仪器：

1. **`level_cap` 曲线要实测，不能靠估**（概念 563）：「正常打完一个 band 需要多久 vs 自然到顶需要多久」这个判据，只有跳时间才能在一分钟内量出来。曲线太松则 Pillar 6（练不到答案）失效，太紧则上限本身变成墙——**两者都是设计失败，而失败的方式无法从纸面看出**。
2. **离线与在线必须逐位一致**（概念 589、索引 C-3）：tick 驱动的缺席与玩家盯着看的 8 小时，如果有任何一处偏差，它就是 C-3 存在的理由本身。没有可重复的跳时间，「偏差」无法被探针。

**它为什么不是玩家功能**：跳时间会同时绕过 Pillar 5（5 连败）与 Pillar 6（band-cap）——前者靠真实缺席累积，后者靠 band 内掉落上限。`design/ux/return-summary.md:105` 已就此定调：**重看缺席摘要是开发工具，不是玩家功能**。

**它在 C-3 里的位置**：不在链上。它是一个**调用方**，与启动路径（系统 20 的 R13 第 3 步）并列，走**同一个** `simulate`。这是本系统唯一的架构贡献：**证明 18 的入参契约足够完整，不只服务启动路径。**

## Player Fantasy

**本系统没有玩家的 Player Fantasy。** `Meta` / `Feature` 层，玩家不会遇见它。

**但开发者有一个，而且它就是本系统的验收标准**：*「我能在三十秒内回答『这个 band 的 cap 是松还是紧』，而且我的答案与玩家真睡一晚得到的结果相同。」*

引用 Pillar 6 原文：**「"等更久"必须无效，否则天花板是回归频率的函数，不是判断的函数。」** 要证明这句话成立，必须能把回归频率调到任意值——**跳时间就是那个旋钮**。

引用 Pillar 2 原文：**「游戏在没有你的时候推进，只在必须你出现的地方停。」** 「没有你的时候」是一个无法直接观察的量；跳时间是它唯一可重复的替身。

> **这条幻想有一个必须承认的代价**：一旦跳时间与真实缺席**不完全等价**，上面两句引用就同时变成假的——工具会继续产出数字，但那些数字不描述玩家的游戏。**因此本系统的核心规则不是「怎么跳」，而是「跳的每一步都必须与真实缺席走同一段代码」**（R2/R3/R5）。

## Detailed Design

### Core Rules

**R1 — 它不模拟。它只把一段时间交给 18，然后交给 20 落盘。**

```ts
skipAbsence(
  state: GameState,          # 从 20 的 load() 得到
  seconds: int,              # 要跳过的秒数
  tuning: SimTuning,
  session: SessionSlice,     # 20 的 session 片
) -> SkipResult
```

`SkipResult` = `{ state', outcome, diagnoses, saved: boolean, refused: RefusalReason | null }`。

**它自己不含任何一条游戏规则。** 层数、掉落、essence、连败、宝箱——全部由 `simulate` 产出。本系统若写了一条自己的推进规则，它立刻成为第二份真相来源，而这正是 C-3 要防的（18 的 R1 立场照搬）。

**R2 — 它调的是 18 的 `simulate`，不是一份副本。**

```ts
const { state', outcome, diagnoses } = simulate(state, elapsedSeconds, tuning)
```

**没有第二种调用方式。** 18 的 Interactions 表把「启动路径 / 系统 22 debug-time-skip」并列为 `elapsedSeconds` 的两个来源——这个并列是本系统存在的前提，**一旦 22 自己写一份推进循环，18 与 22 就会给出两个不同的游戏**（概念 589 的问题原样复现）。

**R3 — `elapsedSeconds` 先钳制，再交给 18。**

```
elapsedSeconds = clamp(seconds, 0, IDLE_GAIN_CAP_SEC)   # 21600 (6 h)，D-3
```

钳制归**调用方**（20 的 R5 用 `IDLE_GAIN_CAP_SEC` 钳，见 D-3）。22 是调用方，所以 22 钳到同一个数。

**为什么不是「让 18 自己钳」**：22 必须遵守 20 的同一个钳制，否则跳出来的状态是玩家永远到不了的——**一个玩家到不了的状态，测不出玩家的曲线**。**D-3 之后这个数从 604800 变成 21600**：玩家能拿到的收益最多 6 小时，所以「跳 7 天」与「跳 6 小时」在收益上应当完全相同——那正是 Pillar 6 要的性质，也是调试工具必须能验证的性质。

**R4 — 它推进 `session`，使这次跳与一次真实缺席逐位等价。**

一次真实的缺席会：`absent = now − lastSeenAt`；若 `absent > ABSENCE_THRESHOLD_SEC` 则 `currentSessionId += 1`；`lastSeenAt = max(lastSeenAt, now)`；然后跑 18。

跳时间必须做同一件事，只把 `now` 换成 `lastSeenAt + elapsedSeconds`。**它调 20 的 `advanceSession(session, lastSeenAt + elapsedSeconds)`（C-10/W-6），不自己赋值**——22 不是 `session` 片的写者：

```
session' = advanceSession(session, session.lastSeenAt + elapsedSeconds)
```

20 的 `advanceSession` 已经做了 `absent` 判定、`currentSessionId += 1` 与 `lastSeenAt` 高水位，且在新缺席时把 `absenceSettled` 置回 `false`。**调用方给 `now`，20 给语义。**

**这一步不能省。** 物品出处由 `pickedAt == currentSessionId` 判定（19 的规则）：若不推进会话，缺席进包的物品会被盖成 `thisSession`，按 1.0/件计价——**跳一次 8 小时就白送约 60 essence**，而这正是 18 的 X10 与 X19 花了整节去堵的洞。**一个不推进会话的跳时间，是 Pillar 6 的测试后门。**

**R5 — 它经 20 的 `save()` 落盘，不自己写存储。**

```
if refused == null:
    saved = save(state').ok        # 20 的 save()，返回 {ok:true} 即已落盘（20 R14）
```

**22 不碰 `localStorage`**（20 是存储的唯一仲裁者，其 E14 / C-4）。`save()` 返回 `ok:false` 时本系统**不重试、不静默丢弃**——它把 `saved: false` 交回调用者，并由面板显示（E6）。

**R6 — 等价性检查：跳完必须与真实缺席逐字段相同。**

本系统在每次跳后**自动做一次自检**（不必等测试）：

```
1. 取跳前的 state 副本 state0
2. 在同一份 state0 上独立再算一次 simulate(state0, elapsedSeconds, tuning)
3. 断言两份 state' 与 outcome 深度相等
```

**这不是重复计算，这是本系统唯一的正确性证据。** 它抓的是「有人给 22 加了分支」这类错误——那种错误不会让任何东西崩溃，只会让所有测量悄悄失真。

> **自检失败时的行为**：面板显示红色错误（E5），`SkipResult` 带 `refused = 'self-check-failed'`，**且不落盘**。**一个不可信的测量比没有测量更坏**——它会说服你某条曲线是好的。

**R7 — 生产构建里它存在，但只能由 URL 参数打开。**

本项目所有 e2e 与 smoke 检查都跑在 `yarn build:single` 的产物上（`package.json`：`test:e2e: yarn build:single && playwright test`）。**编译期剥离会让本系统在自己的验收测试里不存在**，因此剥离去留被否掉（本文件 OQ1 记录了这次裁定）。

形状照 `?manual=1` 的先例（`src/hook.ts:48`）：

| 参数 | 效果 |
|---|---|
| `?debug=1` | 暴露 `window.game.skip(n, unit)` 与诊断面板 |
| `?cheat=1` | 额外暴露玩家侧入口（**仅 DEV 构建**，见 R8） |
| 都没有 | `window.game.skip` 是 `undefined`；面板不渲染 |

**R8 — `?cheat=1` 只在 DEV 构建里生效。**

```
if (import.meta.env.DEV && params.get('cheat') === '1') { ... }
```

**这是本系统唯一一处使用 `import.meta.env.DEV`。** 它守的是「玩家能不能用」，不是「代码在不在」：生产包里 `?cheat=1` 什么都不做，因为该分支的条件恒假。

> **知识缺口（不得假定）**：`docs/engine-reference/web/` **未覆盖 `import.meta.env.DEV` 的语义**——该目录只有 `import.meta.url` 在 UMD/IIFE 下变成 `undefined` 这一条相关记录。Vite 的 `import.meta.env` 是**编译期替换的常量**这一行为，本文件**不声称已对照 pin 住的版本文档核实**（`skill-authoring.md` 义务 4）。实现前须实测：用 `yarn build` 后 grep 产物，确认 `?cheat=1` 分支被消除或恒假。**若实测发现它不被消除，R8 的保证不成立，须改用运行时白名单。**

**R9 — 跳时间不做任何一件玩家做的事。**

它**不**开箱（11/21）、**不**提交配装（8）、**不**分配属性点（12）、**不**改随从姿态（14）。它只跑缺席。**要测「开箱后的状态」，先跳时间、再正常开箱**——两个动作分开，各自可归因。

**为什么这条是硬的**：若跳时间顺手开箱，那么「宝箱的 essence 产出」这项测量里就混进了开箱时机，而开箱时机本身就是被 X19 改过的规则。**一个同时改两件事的工具，量不出其中任何一件。**

**R10 — 它不推进 `level` 之外任何它不该碰的东西，且不提供「跳完后修正」的能力。**

没有 `resetSave()`、没有 `setFloor(10)`、没有 `giveEssence(n)`。**要测第 10 层，就跳够时间走到第 10 层。** 一个能直接设 `floor` 的工具，测的是「设过 floor 之后的行为」；一个跳过时间走到的第 10 层，测的是玩家的第 10 层。

> **如果跳不到呢？** 那本身就是一个发现：说明按设计玩家也到不了。**这是本系统最有用的一次失败。**

### States and Transitions

**本系统没有持久状态。** 它有一次调用的局部状态，与三个表面的开关。

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| 启动（`?debug=1`） | 22 被加载，`window.game.skip` 被装配 | **ready** | 面板可渲染，不跑任何模拟 |
| 启动（无参数） | — | **absent** | `window.game.skip === undefined`；面板不挂载 |
| ready | `skip(n, unit)` 被调用，`n ≤ 0` | ready | 零推进，**不调 `simulate`**，不落盘（E1） |
| ready | `skip(n, unit)`，钳制后 `elapsedSeconds > 0` | **simulating** | 调 `simulate`（R2） |
| simulating | `simulate` 返回 | **self-checking** | 独立重算一次并比对（R6） |
| self-checking | 一致 | **committing** | 推进 `session`（R4）→ `save()`（R5） |
| self-checking | 不一致 | **refused** | 显示红色错误、不落盘、`saved: false`（E5） |
| committing | `save().ok === true` | ready | 面板显示本次结果与新的存档状态 |
| committing | `save().ok === false` | **save-failed** | 显示失败原因与 `raw`（20 的 R8）；**不重试** |
| ready / save-failed | 再次 `skip(...)` | simulating | 允许——上一次失败不锁死工具 |

**不变式**：

- **`elapsedSeconds ≤ IDLE_GAIN_CAP_SEC` 恒成立**（R3 在调用前钳制）。
- **`currentSessionId` 一次 `skip` 至多推进一级**（R4；与 20 的启动不变式同形）。
- **`lastSeenAt` 单调不减**（R4 用 `lastSeenAt + elapsedSeconds`，不是 `Date.now()`）。
- **不落盘的跳不改变任何持久字段**——`refused` 与 `save-failed` 两个终态下，存档与跳前逐字节相同。
- **本系统从不读 `Date.now`**（R4 用存档里的 `lastSeenAt` 做锚点）。

### Interactions with Other Systems

| 系统 | 硬/软 | 本系统调它 / 给它什么 | 双向性 |
|---|---|---|---|
| **18** offline-simulation | **硬（上游）** | 调 `simulate(state, elapsedSeconds, tuning)`；消费 `{state', outcome, diagnoses}` | ✅ 18 的 Interactions 已并列「启动路径 / 系统 22」两个 `elapsedSeconds` 来源 |
| **20** save-persistence | **硬（上游）** | 调 `load()` / `save()`；读写 `session` 片（`lastSeenAt` / `currentSessionId`） | ⚠ 20 的 Dependencies **尚未列本系统**——回填见 X2 |
| **2** counter-rng | **软（上游，只读）** | 面板显示 `rng.cursor` 与 `rng.seed` | ✅ 2 的 598 行明写「调试面板显示随机状态，归系统 22」 |
| **17** failure-diagnosis | **软（上游，经 18）** | 面板渲染 `diagnoses[0]` 的完整 `Diagnosis`（21 只读标量） | ✅ 18 的 R1 已声明 `diagnoses` 是给 22 的 |
| **4** floor-and-boss-definitions | **软（只读）** | 面板显示 `levelCap` 与本层 band，供 curve 判读 | ✅ 只读，不改 |
| **7** xp-and-levels | **软（只读）** | 面板显示 `level` / `xp` / `xpToNext` | ✅ 只读 |
| **16** run-progression-stall-and-band-gate | **软（只读）** | 面板显示 `consecutiveBossLosses` / `checksThisAbsence` / `cleared` | ✅ 只读 |
| **21** return-summary-panel | **无** | 不调用。**跳时间不弹 21 的面板** | ✅ 21 是玩家界面，22 是开发面板 |

**本系统要求上游做的**：

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **18** | `simulate` 是纯函数且可被任意调用方调用 | 22 的每次跳都会与真实缺席不同，工具失效（R2） |
| **18** | 返回 `diagnoses[]`（0–1 条完整 `Diagnosis`） | 面板无法显示败因，只剩标量 |
| **20** | `save()` 返回 `{ok:true}` 即已落盘（R14） | 22 无法判断这次跳是否真的写进去了 |
| **20** | `session` 片可被读、且 22 能构造新的 `lastSeenAt` / `currentSessionId` | 无法做 R4 的等价推进 |
| **18 / 20** | 都**不读 `Date.now`**（18 R1、20 的 F1 用 `max()`） | 22 用 `lastSeenAt + elapsedSeconds` 做锚点会与它们不一致 |

**本系统承诺给上游的**：

| 上游 | 承诺 |
|---|---|
| **18** | 走**同一个** `simulate`，不复制一份推进循环（R2） |
| **20** | 只经 `save()` 落盘，从不直接碰 `localStorage`（R5） |
| **20** | 一次 `skip` 至多推进一级 `currentSessionId`，且 `lastSeenAt` 单调不减（R4） |
| **所有** | 生产构建里 `?debug=1` 之外不可达；`?cheat=1` 只在 DEV 生效（R7/R8） |
| **21** | 永不替 21 渲染、不弹 21 的面板（R9 的立场延伸） |

## Formulas

**本系统只有三条公式，且都不是游戏规则**——它们是「怎么把秒数变成一次跳」「怎么把跳的结果读成一条曲线」「一次跳要跑多久」。**游戏规则一条都不在这里**（R1）。

三条字面量已在 Python 中复算（2026-12-12）。

### F1 — 时长换算与钳制

The skipSeconds formula is defined as:

```
skipSeconds(n, unit) = clamp(unitSeconds(unit) × n, 0, IDLE_GAIN_CAP_SEC)   # 21600

unitSeconds: 's' → 1
             'm' → 60
             'h' → 3600
             'd' → 86400
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `n` | number | 0 – 1000 | 调用方（控制台 / 面板输入） | 跳几个单位 |
| `unit` | enum | `'s' \| 'm' \| 'h' \| 'd'` | 调用方 | 单位；默认 `'h'` |
| `IDLE_GAIN_CAP_SEC` | int | **21600** | **系统 20**（D-3，2026-12-25） | 6 h 离线收益上限；22 钳到同一个数 |
| `skipSeconds` | int | 0 – 21600 | calculated | 交给 18 的 `elapsedSeconds` |

**输出范围：** `0 – 21600`。`n ≤ 0` → `0`（零推进，不调 `simulate`，E1）。`unitSeconds(unit) × n` 超过 21600 → **钳到 21600 并把 `clamped: true` 带回**（E2），让调用者知道「你要的不是你得到的」。

**示例：**

| 输入 | `unitSeconds × n` | 结果 | 备注 |
|---|---|---|---|
| `skip(8, 'h')` | 28 800 | **28 800** | 8 h 锚点（18 的 F1：恰好 12 层） |
| `skip(1, 'd')` | 86 400 | **86 400** | 一天 |
| `skip(6, 'h')` | 21 600 | **21 600** | 恰好等于上界，**不触发钳制** |
| `skip(7, 'd')` | 604 800 | **21 600**，`clamped: true` | 远超 6 h 上界；E2 |
| `skip(5400, 's')` | 5 400 | **5 400** | 1.5 h；可用于细粒度探针 |
| `skip(0, 'h')` | 0 | **0** | E1：不调 `simulate` |

**不变式：** `skipSeconds ≤ IDLE_GAIN_CAP_SEC` 恒成立——**钳制发生在调用 `simulate` 之前**（R3），所以 `simulate` 永远看不到越界的输入。

> **为什么用 `IDLE_GAIN_CAP_SEC` 而不是自己定一个上界**：目标是「测玩家的曲线」。玩家能拿到的收益最多就是 6 小时（D-3）；一个能跳 30 天的工具会产出玩家永远看不到的状态。**反而更有用的一点：跳 7 天与跳 6 小时必须产出逐位相同的结果**——那是 Pillar 6 可被验证的最小断言。

### F2 — band-cap 利用率（本系统存在的理由）

The capUtilization formula is defined as:

```
capUtilization(band) = (ENCOUNTER_COUNT × FLOORS_PER_BAND × xpReward) / bandXpCost(band)

bandXpCost:  band 0 → 7 600
             band 1 → 9 800      (×1.29)
             band 2 → 13 800     (×1.41)
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `ENCOUNTER_COUNT` | int | **10** | 系统 10（registry，锁定） | 每层遭遇数 |
| `FLOORS_PER_BAND` | int | **5** | 系统 4 | 每个 band 的层数（15 层 / 3 band） |
| `xpReward` | int | 0 – 400 | 系统 4（`EnemyRow.xpReward`） | 单场遭遇的 XP；**当前未定价**（7 的 OQ3） |
| `bandXpCost(band)` | int | 7 600 / 9 800 / 13 800 | 系统 7（F1 的累计表） | 打满一个 band 所需的累计 XP |
| `capUtilization` | float | 0 – 1+ | calculated | 正常打完一个 band 时，等级到了 cap 的百分之几 |

**输出范围：** `0 – 1+`。**判据（概念 563 与 7 的 registry notes）：目标 0.70 – 0.90。** `< 0.70` → 曲线太松，`level_cap` 在游戏里从不撞顶，Pillar 6 的机制隐形；`> 0.90` → 曲线太紧，cap 本身成了墙，而墙只该出现在 Boss 上。

**示例**（`ENCOUNTER_COUNT × FLOORS_PER_BAND = 50` 场/band）：

| `xpReward` | band 0 | band 1 | band 2 | 判读 |
|---|---|---|---|---|
| **40**（7 的 `XP_BASE` 字面「40 XP = 一级」） | **26.3%** | 20.4% | 14.5% | ❌ 三个 band 全部太松；**cap 在游戏里从不撞顶** |
| **122** | **80.3%** | 62.2% | 44.2% | ⚠️ band 0 合格，band 1/2 太松 |
| **157** | 103% | **80.1%** | 56.9% | ⚠️ band 0 太紧（cap 成墙），band 2 仍太松 |
| **221** | 145% | 113% | **80.1%** | ❌ band 0/1 全部太紧 |

**这张表是本系统的第一份产出，而且它已经是一个发现**：**单一的全局 `xpReward` 无法让三个 band 同时落在 70–90%**，因为 `bandXpCost` 每 band 增长 29–41% 而每 band 的遭遇数恒定（50）。要么 `xpReward` 随 band 增长（把 `band` 作为定价输入），要么 `ENCOUNTER_COUNT` 随 band 增长。**这是系统 4 与系统 10 的联合作业，本系统只提供判据与测量**——记为 **OQ3**。

> **本系统不决定 `xpReward`，也不决定曲线形态。** 它只把「打一个 band 到 cap 的百分之几」这个数**量出来**。上表用的是概念与 registry 已锁定的字面量，不需要跳时间就能算；**需要跳时间的是下一层的验证**：真实战斗的 XP 收入是否等于 `ENCOUNTER_COUNT × xpReward`（`timeout`/`permastunned` 给 0 XP，缺席可能大量超时）。

### F3 — 一次跳要跑多久

The skipDurationBound formula is defined as:

```
simulatedSeconds = min(skipSeconds, (FLOOR_COUNT − floor + 1) × floorTimeSecMax)

primitiveCalls ≤ 30 × (FLOOR_COUNT − floor + 1)          # 20 房间 + 10 遭遇
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `skipSeconds` | int | 0 – 21600 | F1 | 本次跳的秒数 |
| `FLOOR_COUNT` | int | **15** | 系统 4 | 总层数 |
| `floor` | int | 1 – 15 | `progression` | 跳前所在层 |
| `floorTimeSecMax` | int | **2 800**（`TIMEOUT_SEC = 60`）；**3 400**（120） | 18 的 F4 | 单层最长耗时 |
| `simulatedSeconds` | int | 0 – 51 000 | calculated | 实际被模拟的秒数 |
| `primitiveCalls` | int | 0 – 450 | calculated | 10 的 `advanceOneSecond` 调用上界 |

**输出范围：** `simulatedSeconds ∈ [0, 51 000]`（`floor = 1`、`TIMEOUT_SEC = 120`）；`primitiveCalls ∈ [0, 450]`。**两者都与 `skipSeconds` 的上界 21 600 无关**——这是 18 的 F4 的循环上界在本系统上的直接推论。

**示例：**

| `skipSeconds` | `floor` | `simulatedSeconds` | 含义 |
|---|---|---|---|
| 28 800（8 h） | 1 | **28 800** | 时间先耗尽（18：走 12 层）|
| 21 600（6 h） | 1 | **21 600** | D-3 之后 `time-expired` 在 6 h 触发，几乎总先于 `floor-cap` |
| 21 600（6 h） | 1，`TIMEOUT_SEC = 120` | **21 600** | 同上 |
| 5 400（1.5 h） | 12 | **5 400** | 细粒度探针，走不满一层 |

**不变式：** 一次跳的耗时**不随 `skipSeconds` 线性增长**。`skip(8, 'd')` 与 `skip(14, 'd')` 在 `floor = 1` 上跑的是**同一段 42 000 秒**，因此面板必须显示 `simulatedSeconds` 而不只是 `skipSeconds`（E2 的同一条理由）。

> **这是 `skipSeconds` 与 `simulatedSeconds` 必须分开显示的唯一原因。** 一个只显示「跳了 8 天」的面板会让人以为跑了 8 天；实际它跑了 11.67 小时就停了，而**测出来的曲线是 11.67 小时的曲线**。这个区别在 `level_cap` 校准里是决定性的。

## Edge Cases

**E1 — `n ≤ 0` 或 `skipSeconds = 0`。**

零推进。**不调 `simulate`、不推进 `session`、不落盘。** 返回 `{state: 原状态, outcome: null, saved: false, refused: null}`。

**为什么不是「调 `simulate(_, 0)` 拿一个零 outcome」**：18 的 E1 说零推进**必须不调 `resetAbsence`**，而它自己在生产路径上永远不会收到 0（20 的 60 秒门槛）。22 若照常调用，就会成为唯一在 `elapsedSeconds = 0` 时调 `simulate` 的调用方，从而进入 18 为「同一秒内重开游戏」专门设计的边缘路径。**一个调试工具不该把自己放进最危险的那条路径。**

**E2 — 请求超过 `IDLE_GAIN_CAP_SEC`。**

钳到 21 600，`clamped: true`，**照常跑**。面板必须同时显示「你要的」与「实际跑的」，以及 `simulatedSeconds`（F3）。

**为什么不是「拒绝」**：开发者常常要一个「足够长」的跳来确认 `floor-cap`——拒绝会逼他们猜一个刚好够大的数。**钳制 + 明示**比拒绝有用，且不会产出玩家到不了的状态（那正是上界的目的）。

**E3 — `save()` 失败。**

`refused = 'save-failed'`，`saved: false`，`state'` **在内存里仍然有效**（下一次跳接着它跑），但**面板必须显示存档未落盘**。

**为什么内存状态仍然有效**：开发者可能正想连跳几次、每次都失败（配额满）。**若第一次失败就把内存状态回滚，连跳测不出任何东西**。但落盘失败必须显眼——否则他以为在测真实存档，实际在测一份幻觉。

**E4 — 连续跳两次，中间不重新 `load()`。**

允许，且**是主要的用法**：第二次跳从第一次的 `state'` 与推进过的 `session` 出发。

`currentSessionId` 的推进是**每次跳各算一次**（R4），所以连跳两次 8 小时会推进两级——与玩家隔两晚各回来一次等价。**这与 20 的「一次启动最多推进一级」不冲突**：22 不是启动路径，它的每一次 `skip` 是一次独立的缺席。

> **这一条必须写下来，因为它是两个不变式的接缝**：20 的启动不变式约束的是**启动**，22 的每次 `skip` 在语义上都是一次新的「启动」。若有人把 22 接进 `main.ts` 的启动序列并在中间调 `skip`，那次启动会推进两级——**这是禁止的**（E4 的禁止形式见 R7：`?debug=1` 只暴露 `window.game.skip`，不接进启动序列）。

**E5 — 自检不一致（R6）。**

`refused = 'self-check-failed'`，**不落盘**，面板红色错误显示**两份结果的第一处差异**（字段名 + 两个值）。

**这是本系统唯一会「拒绝工作」的情形**，且拒绝是正确的：自检不一致意味着 18 或 22 有一处不确定行为，**在那个状态下产出的任何数字都不可信**。**报错比给一个数有用。**

**E6 — `save().ok === false` 且携带 `raw`（20 的 R8）。**

面板给一个「导出 raw」按钮，把 `raw` 放进剪贴板。**22 不解析 `raw`、不尝试修复**——解析与迁移是 20 的职责。

**E7 — 存档已 `cleared = true`。**

`skip` 照常调用，18 返回 `floor-cap`、零推进（18 的 E9）、`simulatedSeconds = 0`。**22 不特判。**

**为什么**：这正是「通关后跳时间会发生什么」的答案，开发者需要亲眼看到它，而不是被工具挡掉。**特判会藏起一个真实行为。**

**E8 — 存档的 `submittedBuild === null`。**

18 会正常走路、到 Boss 层时以 `no-submitted-build` 停（18 的 R5）。**22 不替玩家提交配装**（R9）。

**这是一次有用的观察**：新档在 8 小时里走到第 5 层然后停下——这恰好是「玩家第一次睡觉」的真实形状。

**E9 — `?debug=1` 与 `?manual=1` 同时存在。**

两者独立，互不影响。`?manual=1` 让主循环睡眠（`window.game.step()` 才推进），`?debug=1` 暴露 `skip`。

**组合是本系统的标准用法**：`?manual=1&debug=1` 让开发者精确控制战斗步进、同时能跳时间——**分开的两件事，不该耦在一个参数里**。

**E10 — 存档损坏（`floor > 15`）。**

18 会抛 `RangeError('save-floor-out-of-range')`（18 的 E10）。**22 不捕获、不吞掉**——异常冒泡到控制台，面板显示错误原文。

**为什么不捕获**：捕获会让工具看起来工作正常，而实际它每次跳都在抛异常。**一个把异常变成静默的工具，比没有工具更坏。**

**E11 — `?debug=1` 在 `build:single` 产物里被检查驱动。**

Playwright 打开 `dist-single/index.html?manual=1&debug=1`，`window.game.skip` 存在。**这是 R7 的直接后果**：若改用编译期剥离，本 AC（H 节的静态/集成检查）在 e2e 里就无法通过。

**E12 — `?cheat=1` 在 DEV 构建里。**

`window.game.cheat` 存在；在生产构建里 `?cheat=1` 无效果，`window.game.cheat === undefined`（R8）。

**这条 AC 必须分两次构建验证**（`yarn dev` 起的一次与 `yarn build` 的一份）——**这正是本系统唯一需要两种构建的测试。**

## Dependencies

**上游（硬，2 个）**

| 系统 | 依赖类型 | 本系统用的接口 | 状态 |
|---|---|---|---|
| **18** offline-simulation | **硬** | `simulate(state, elapsedSeconds, tuning) -> {state', outcome, diagnoses}` | ✅ In Review |
| **20** save-persistence | **硬**（D-3 新增） | `IDLE_GAIN_CAP_SEC = 21600`；`advanceSession(session, now)` | ✅ 单向读取 |
| **20** save-persistence | **硬** | `load()` / `save()`；`session` 片的 `lastSeenAt` / `currentSessionId`；`ABSENCE_THRESHOLD_SEC = 60`；`save()` 返回 `{ok:true}` 即已落盘（R14） | ✅ |

**上游（软，只读，5 个）**

| 系统 | 依赖类型 | 本系统读它什么 | 状态 |
|---|---|---|---|
| **2** counter-rng | **软** | `rng.cursor` / `rng.seed`（面板显示；2 的 598 行明写此需求归 22） | ✅ |
| **4** floor-and-boss-definitions | **软** | `levelCap`、`bandIndex`、`FLOOR_COUNT = 15`、`EnemyRow.xpReward`（F2 的输入） | ✅ In Review |
| **7** xp-and-levels | **软** | `level` / `xp` / `xpToNext`；F1 的累计表（`bandXpCost`） | ✅ |
| **16** run-progression-stall-and-band-gate | **软** | `consecutiveBossLosses` / `checksThisAbsence` / `cleared` | ✅ In Review |
| **17** failure-diagnosis | **软（经 18）** | `diagnoses[0]` 的完整 `Diagnosis`（21 只读标量） | ✅ In Review |

**下游：无。** 本系统是全项目**唯一没有下游**的系统——没有任何系统依赖它，因为它不进生产路径的数据流。

**本系统要求上游做的**：

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **18** | `simulate` 可被任意调用方调用，且纯（无时钟、无 `Math.random`） | 每次跳都与真实缺席不同，工具失效（R2） |
| **18** | 返回 `diagnoses[]`（0–1 条完整 `Diagnosis`） | 面板只剩标量，败因不可读 |
| **20** | `save()` 的 `{ok:true}` 语义是「已落盘」（R14） | 22 无法判断这次跳是否真的写进去 |
| **20** | `session` 片字段可读，且调用方可构造新值 | 无法做 R4 的等价推进 |
| **20** | `load()` 在启动前已调用一次 | 22 拿到的是未迁移的原始状态 |

**本系统承诺给上游的**：

| 上游 | 承诺 |
|---|---|
| **18** | 走同一个 `simulate`，**不复制推进循环**（R2） |
| **20** | 只经 `save()` 落盘，**从不直接碰 `localStorage`**（R5） |
| **20** | 一次 `skip` 至多推进一级 `currentSessionId`（R4），且不接进启动序列（E4） |
| **21** | 不渲染玩家面板、不弹 21 的界面（R9） |
| **所有** | 生产构建里只有 `?debug=1` 可达；`?cheat=1` 仅 DEV（R7/R8） |

**已知的上游缺陷（本系统不能修，只能记录）**

| ID | 缺陷 | 影响本系统？ |
|---|---|---|
| **18 的 X13** | 10 尚无 `advanceOneSecond` 逐秒原语 | **是** —— 18 的实现被阻塞，22 也就无法实现 |
| **18 的 X14 / X15** | 11 无 `accumulateChests`、13 无 `applyOverflow` | **是（间接）** —— 18 跑不通，22 拿不到结果 |
| **4 的 X3 / 7 的 OQ3** | `EnemyRow.xpReward` 未定价 | **是** —— F2 只能用 40/122/157/221 四档假设计算，无法定论 |
| **20 的 Dependencies** | 尚未列本系统为下游 | **否** —— 只是双向性缺口，回填见 X2 |

## Tuning Knobs

**本系统只有一个真旋钮，且它不是数值旋钮——它是「谁能打开它」。**

| 旋钮 | 值 | 归属 | 安全范围 | 调大 | 调小 |
|---|---|---|---|---|---|
| `DEBUG_PARAM` | `'debug'` | **本系统** | 固定，不可调 | 改它会断开已有的 e2e 检查与开发者习惯 | — |
| `CHEAT_PARAM` | `'cheat'` | **本系统** | 固定，不可调 | 同上 | — |

**不动的量**（它们看起来像旋钮，实际不是）：

| 量 | 值 | 为什么不是旋钮 |
|---|---|---|
| `IDLE_GAIN_CAP_SEC` | 21 600 | 系统 20 拥有（D-3）；22 钳制到同一个值（R3/F1） |
| `ABSENCE_THRESHOLD_SEC` | 60 | 系统 20；22 读它判断是否推进会话（R4） |
| `FLOOR_COUNT` | 15 | 系统 4 |
| `ENCOUNTER_COUNT` | 10 | 系统 10 |
| `UNITS` | `s / m / h / d` | 换算常量，不是设计值（F1） |

**为什么只有两个字符串旋钮**：本系统**不携带任何游戏数值**——它的全部数值行为都由 18 的 F4 与 20 的 F1 决定。**若 22 自己有一个「跳多远」的默认值旋钮，它就会变成「默认缺席长度」的第二个真相来源**，而那个长度属于玩家行为，不属于工具。

> **`DEBUG_PARAM` / `CHEAT_PARAM` 标为「不可调」是设计决定**：它们出现在 e2e 检查、开发者脚本与本文档的每一处 AC 里。改一个字符串会静默让全部检查失效，而**失效的检查看起来像通过**（`skill-authoring.md` 义务 3）。

## Visual/Audio Requirements

**本系统没有视觉或音频需求**（`Meta` 类在本项目的规则下是可选节）。

**唯一的视觉接缝**：诊断面板的**错误态**必须与正常态可区分（E5/E6/E10）。这不归 art bible——它是开发工具，不经过 art bible 的调色板。**用系统默认的 `<pre>` 与一个红色边框即可**；任何设计过的样式都是浪费。

**配色 / 字号 / 音效**：无。

## Game Feel

**本系统没有 Game Feel。** `Meta` 类，玩家不操作它，因此本项目的规则下这一节对它是可选的。

**但开发者有一个，而它影响工具会不会被使用**：

1. **三十秒内给出答案。** 从打开面板到读出 `capUtilization`，不超过两步（输入时长 → 看第 6 行）。**一次跳若需要开发者写脚本读控制台，它会渐渐不被使用**——而不被使用的校准工具等于没有。
2. **失败必须刺眼。** 自检不一致（E5）、存档未落盘（E6）、异常冒泡（E10）都必须**红色、置顶、带原文**。**一个安静失败的调试工具会产出安静的错数据。**
3. **不猜。** 面板显示的每个数都是某个系统的原样输出，22 不做任何「大约」「约」的换算（UI Requirements 的禁止表）。

**为什么 2 是硬规则**：本系统的全部产出都是**测量**。一次静默失败的跳会让 `capUtilization` 偏低，而偏低会被读成「曲线太松」——**于是有人去调 `xpReward`，把一个没坏的东西调坏。** 这是本系统唯一能造成的真实伤害。

## UI Requirements

**本系统有一个 UI 表面：开发诊断面板。** 它**不是玩家界面**，不受 21 的 UX 规范约束，也不进 `design/ux/`。

**面板必显的六块**（按信息优先级，非 21 的顺序）：

| # | 内容 | 来源 | 为什么必须 |
|---|---|---|---|
| 1 | **`skip` 的输入与结果**：`n` / `unit` / `skipSeconds` / `simulatedSeconds` / `clamped` | F1 / F3 | 「你要的」与「它跑的」必须同时可见（E2） |
| 2 | **`stopReason` 与 `elapsedUsed`** | 18 的 R7 | 与 21 显示同一组字段，但**原样**、不配句子 |
| 3 | **完整 `Diagnosis`**（`axes` / `axis` / `gap` / `unit`） | 18 的 `diagnoses[0]` | 21 只读标量，完整诊断只有这里有 |
| 4 | **存档状态**：`floor` / `roomsDone` / `cleared` / `currentSessionId` / `lastSeenAt` | 20 + 18 | 判断「这次跳真的改变了什么」 |
| 5 | **随机状态**：`rng.seed` / `rng.cursor` | 2 | 2 的 598 行明写此需求归 22 |
| 6 | **band-cap 读数**：`bandIndex` / `level` / `levelCap` / `capUtilization` | F2 + 4 + 7 | 本系统存在的理由 |

**面板不得做的事**：

| 禁止 | 理由 |
|---|---|
| 不得把 `stopReason` 翻译成玩家句子 | 那归 21 的 R4；两份句子会漂移 |
| 不得显示「大约」「约」 | 数字自洽（18 的 Game Feel 2）——即使是开发者，估过的数也不能用于校准 |
| 不得隐藏 `simulatedSeconds < skipSeconds` | E2 的理由；藏起来会产出假曲线 |
| 不得提供「修正」按钮（改 floor / 给 essence） | R10 |

**技术形状**：纯 DOM（一个 `<dialog>` + `<pre>`），**不引 Vue**。Vue 3.5 已装但未接线（CLAUDE.md 的「Planned, not yet wired」），把它提前到本系统会把 Stage B 的 `vue-panels` 拉进 Stage A。

> **📌 UX Flag — debug-time-skip**：本系统有一个开发者面板。**它不进 `design/ux/`**——`/ux-design` 服务于玩家界面，而 `design/ux/return-summary.md:105` 已定调调试工具不是玩家功能。若日后决定做玩家侧界面，那是一次 Stage B 的工作，届时再跑 `/ux-design`。

## Cross-References

**X1 — 本系统选择的门禁方式是运行时 URL 参数，而不是编译期剥离。**（本会话裁定，2026-12-12）

初稿裁定「编译期剥离（`import.meta.env.DEV`）+ 静态 AC」。**该裁定在本项目的构建管道下不可实现**：`package.json` 的 `test:e2e` 与 `smoke` 都是 `yarn build:single && playwright test`，即**所有端到端检查跑在生产产物上**。编译期剥离会把本系统从那份产物里移除，其 AC 永远无法通过。改用 `?debug=1`，形状照 `?manual=1`（`src/hook.ts:48`）的先例。

**需回填**：无。**这是本文件自己的决定，不欠上游。**

**X2 — 系统 20 的 Dependencies 尚未列本系统。**（本会话发现，2026-12-12）

20 的 Interactions 表列了 18 / 19 / 21 作为下游，**没有 22**。而本系统读它的 `session` 片、调它的 `save()`。**需回填**：20 的 Dependencies 下游表加一行 `22 debug-time-skip`（读 `session`、调 `save()`）。

**X3 — 22 的钳制值必须与 20 的 `IDLE_GAIN_CAP_SEC` 同值（D-3 后为 21600）。**（本会话核对，2026-12-12；2026-12-25 随 D-3 更新）

20 的 R5 用 `min(absent, IDLE_GAIN_CAP_SEC)` 钳制，本系统的 F1 钳到同一个数。**两处同值，任一改动须同时改两处。** **D-3 之后 `MAX_ABSENCE_SEC` 不再是收益上界**（它只防时钟跳变），所以 22 不再跟随它。

**X4 — `EnemyRow.xpReward` 未定价，F2 的判据暂时无法定论。**（对齐 4 的 X3 / 7 的 OQ3，2026-12-12）

F2 的表用 40 / 122 / 157 / 221 四档假设演示判据，**结论是「单一全局 `xpReward` 无法让三个 band 同时落在 70–90%」**。这需要 4 与 10 联合决定（`xpReward` 随 band 增长，或 `ENCOUNTER_COUNT` 随 band 增长）。**本系统只提供判据与测量，不决定。** 这是 OQ3。

**X5 — 2 的随机状态面板需求与 `return-summary.md:105` 的「重看缺席摘要」需求，在本系统合并落地。**（本会话，2026-12-12）

两处分散的需求落在同一块面板上（UI Requirements 第 3 与第 5 行）。**这不是巧合**：它们都是「开发者在跳时间之后想立刻看到的东西」。合并后无冲突。

## Acceptance Criteria

**24 条，分 6 组。** 〔Unit〕是纯函数测试（可离线、无 DOM），〔Integration〕需要 18 与 20 的真实实现，〔e2e〕跑在 `yarn build:single` 的产物上，〔Static〕是源码/产物扫描。〔Manual〕需要人看一眼面板。

### Group A — 只注入时间，不模拟（R1 / R2）

1. **GIVEN** 系统 22 的完整源码，**WHEN** 搜索游戏规则的实现（`dropOne`、`resolveFloorCombat`、`grantXP`、`admit`、`allocEvent` 的直接调用），**THEN** 无匹配；所有游戏状态的推进都来自 `simulate` 的返回值。〔Static〕
2. **GIVEN** 一次 `skip(8, 'h')`，**WHEN** 记录全部被调用的上游函数，**THEN** 恰有一次 `simulate` 调用，且 22 自己调 `advanceOneSecond` / `onCombatResult` / `admit` / `grantXP` / `accumulateChests` **零次**。〔Integration〕
3. **GIVEN** 系统 22 的源码，**WHEN** 搜索 `stepFloor` / `resolveFloorCombat` / `dropOne`，**THEN** 无匹配（22 不复制 18 的推进循环）。〔Static〕

### Group B — 时长换算与钳制（F1 / R3）

4. **GIVEN** `skip(8, 'h')`，**WHEN** 换算，**THEN** `skipSeconds = 28800`、`clamped = false`。〔Unit〕
5. **GIVEN** `skip(6, 'h')`，**WHEN** 换算，**THEN** `skipSeconds = 21600`、`clamped = false`（**恰好等于上界不算钳制**）。〔Unit〕
6. **GIVEN** `skip(7, 'd')`，**WHEN** 换算，**THEN** `skipSeconds = 21600`、`clamped = true`。〔Unit〕
7. **GIVEN** `skip(1, 'd')`、`skip(5400, 's')`、`skip(90, 'm')`，**WHEN** 换算，**THEN** 分别为 86400 / 5400 / 5400。〔Unit〕
8. **GIVEN** 任一 `(n, unit)`，**WHEN** 换算，**THEN** `skipSeconds ∈ [0, 21600]` 恒成立（边界值测试：`n = 0`、`n = 1000, unit = 'd'`）。〔Unit〕

### Group C — 会话推进与落盘（R4 / R5 / 20 的不变式）

9. **GIVEN** `session.lastSeenAt = T`、`currentSessionId = 3`，**WHEN** `skip(8, 'h')`，**THEN** `currentSessionId = 4`、`lastSeenAt = T + 28800`、存档被 `save()` 写一次。〔Integration〕
10. **GIVEN** `skip(30, 's')`（`< ABSENCE_THRESHOLD_SEC = 60`），**WHEN** 换算与推进，**THEN** `currentSessionId` **不变**、`lastSeenAt += 30`、`simulate` **被调用**（22 不是启动路径，60 秒门槛只决定换不换会话，不决定跑不跑模拟——见 OQ2）。〔Integration〕
11. **GIVEN** 一次 `skip`，**WHEN** 检查 `currentSessionId` 的变化量，**THEN** 至多 `+1`。〔Unit〕
12. **GIVEN** 一次 `skip`，**WHEN** 检查 `lastSeenAt`，**THEN** 单调不减，且**不等于 `Date.now()`**（R4 用 `lastSeenAt + elapsedSeconds` 做锚点）。〔Unit〕
13. **GIVEN** 系统 22 的源码，**WHEN** 搜索 `localStorage` / `sessionStorage`，**THEN** 无匹配（R5：只经 20 的 `save()`）。〔Static〕
14. **GIVEN** `save()` 返回 `{ok:false}`，**WHEN** `skip` 结束，**THEN** `saved = false`、`refused = 'save-failed'`、**内存中的 `state'` 仍然有效**（下一次 `skip` 从它出发，E3）。〔Integration〕

### Group D — 等价性与自检（R6）

15. **GIVEN** 同一 `state0` 与 `elapsedSeconds`，**WHEN** 一次经 22 的 `skip`、一次直接调 `simulate(state0, elapsedSeconds, tuning)`，**THEN** 两份 `state'` 与 `outcome` **深度相等**（逐字段）。〔Integration〕〔Replay〕
16. **GIVEN** 自检时两次结果不一致（注入一次故意偏移），**WHEN** `skip` 结束，**THEN** `refused = 'self-check-failed'`、`saved = false`、**存档未被修改**（逐字节相同）。〔Integration〕
17. **GIVEN** 自检通过，**WHEN** 检查 `SkipResult`，**THEN** `refused === null` 且 `saved === true`。〔Unit〕

### Group E — 边界与错误（E1–E12）

18. **GIVEN** `skip(0, 'h')` 或 `skip(-1, 'h')`，**WHEN** 调用，**THEN** `simulate` **零次调用**、`save()` **零次调用**、`currentSessionId` 不变（E1）。〔Unit〕
19. **GIVEN** 存档 `floor = 16`（损坏），**WHEN** `skip`，**THEN** `RangeError('save-floor-out-of-range')` **冒泡**（不吞），面板显示错误原文（E10）。〔Integration〕
20. **GIVEN** 存档 `cleared = true`，**WHEN** `skip(8, 'h')`，**THEN** `outcome.stopReason = 'floor-cap'`、`simulatedSeconds = 0`、**22 不特判**（E7）。〔Integration〕
21. **GIVEN** 存档 `submittedBuild = null`，**WHEN** `skip(8, 'h')`，**THEN** 队伍走到 Boss 层后以 `no-submitted-build` 停；22 **不替玩家提交配装**（E8 / R9）。〔Integration〕
22. **GIVEN** `skip(21600)`（6 h）从 `floor = 1`，**WHEN** 结束，**THEN** `simulatedSeconds ≤ 21600`，**且面板同时显示 `skipSeconds` 与 `simulatedSeconds`**（F3 / E2）。**GIVEN** `skip(604800)`（7 d），**THEN** 结果与 `skip(21600)` **逐位相同**（D-3：超出部分不计入），仅 `clamped` 不同。〔Integration〕

### Group F — 门禁与不可达（R7 / R8）

23. **GIVEN** `yarn build:single` 的产物，**WHEN** 以 `?manual=1&debug=1` 打开，**THEN** `window.game.skip` 是函数、面板挂载（E11）；**WHEN** 以无参数打开，**THEN** `window.game.skip === undefined`、面板不挂载。〔e2e〕
24. **GIVEN** 生产构建（`yarn build`）的产物，**WHEN** 以 `?cheat=1` 打开，**THEN** `window.game.cheat === undefined`；**WHEN** `yarn dev` 的服务器以 `?cheat=1` 打开，**THEN** `window.game.cheat` 存在。**两次构建各验一次**（R8 / E12）。〔e2e〕〔Manual〕

> **AC24 的已知风险**：它依赖 `import.meta.env.DEV` 在 `yarn build` 下被消除或恒假。**该行为未对照 pin 住的 Vite 8.3.4 文档核实**（`docs/engine-reference/web/` 未覆盖它，见 R8 的知识缺口）。**若实测发现它不被消除，AC24 失败，R8 须改用运行时白名单**——这条必须在实现时第一件事就验。


## Open Questions

**OQ1 — 门禁方式：运行时 URL 参数，已裁定（2026-12-12）。**

初稿选「编译期剥离 + 静态 AC」，`yarn build:single` 是 e2e 的产物，剥离会让本系统在自己的验收测试里不存在。**裁定改为 `?debug=1`（X1）。** 本条保留为记录——它是「检查怎么跑」反过来约束了「功能怎么建」的一个实例。

**阻塞？** 不阻塞（已裁定）。

**OQ2 — `skip` 是否该受 `ABSENCE_THRESHOLD_SEC = 60` 约束？**

AC10 现写「`skip(30, 's')` 仍调用 `simulate`、但不推进会话」。理由：22 不是启动路径，60 秒门槛在 20 的 R13 里是**启动**的条件（「这次启动要不要跑离线」），不是「缺席多短算缺席」的定义。

**但另一种读法也成立**：60 秒门槛描述的是「玩家离线的语义阈值」，22 跳 30 秒在语义上不构成一次缺席，因此不该跑。**这会影响 AC10**，并影响开发者能否做秒级探针。

**建议**：保持现状（跑模拟、不换会话）——秒级探针正是本系统的用途之一（18 的 `time-expired` 与宝箱边界的探针需要它）。

**阻塞？** 不阻塞实现；阻塞 AC10 的最终措辞。**需 20 的 R13 复核一次。**

**OQ3 — 单一全局 `xpReward` 无法让三个 band 同时落在 70–90%（F2 的表）。**

`bandXpCost` 每 band 增长 29–41%，而每 band 的遭遇数恒定（`ENCOUNTER_COUNT × FLOORS_PER_BAND = 50`）。**这不是本系统能修的**：`xpReward` 归系统 4，`ENCOUNTER_COUNT` 归系统 10，`bandXpCost` 归系统 7。

**这是本系统最有用的一次产出**：它在写代码之前就把「band-cap 校准」这件事从「调一个数」变成了「调两个系统的耦合」。**建议在 Stage A 用本系统实测确认后，与 4 / 10 / 7 的复核一起处理。**

**阻塞？** 不阻塞 22 的实现；阻塞「`level_cap` 曲线是否成立」这个 Pillar 6 的核心问题。

**OQ4 — 面板是否需要历史（多次跳的记录）？**

现在只显示「本次跳」与「当前存档状态」。开发者做 band-cap 校准时会连跳多次，历史能省掉手抄。

**代价**：历史需要一个内存数组 + 一个「清空」按钮，且**不得进存档**（它是会话内的，与 20 的 `session` 片无关）。

**建议**：MVP 不做。连跳的记录可以看控制台（`skip` 返回值里就有 `outcome`）。

**阻塞？** 不阻塞。

**OQ5 — `?cheat=1` 具体提供什么？**

R8 只规定了「仅 DEV 生效」，没规定它暴露什么。可能的形状：`window.game.cheat.setFloor(n)` / `giveEssence(n)` / `unlockAll()`。

**这与 R10 直接冲突**——R10 说「不提供跳完后修正的能力」。**两种读法**：(a) `?cheat=1` 是一个与 `skip` 平行的、明确标记为作弊的入口，R10 只约束 `skip`；(b) R10 覆盖全部本系统的能力，`?cheat=1` 只提供「跳更长的时长」这类无害放宽。

**建议**：**取 (b)**，且 `?cheat=1` 只做一件事——把 `skip` 暴露给非开发者（面板换成最简形状）。理由：R10 的论证（「一个能直接设 `floor` 的工具，测的是设过 floor 之后的行为」）与「开发者还是玩家按的按钮」无关。

**阻塞？** 不阻塞实现；阻塞 AC24 的完整措辞与 R8 的展开。

**OQ6 — `simulate` 的 `tuning` 参数从哪来？**

18 的 R1 在 2026-12-12 加了 `tuning: SimTuning`（注入 `TIMEOUT_SEC` 等）。22 要传它，就必须有一个来源。**可能是** `data/config.json`（与 `src/main.ts` 的 `tuning` 同源）。

**需 18 与 6 确认** `SimTuning` 的字段集与来源。若不确认，22 只能传一个默认值，而**一个默认值会让 F3 的 42 000 / 51 000 双上界无法被测到**。

**阻塞？** 阻塞 F3 的 AC22 的一半（`TIMEOUT_SEC = 120` 的那一支）。
