# Offline Simulation

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: user + Claude (design-system)
> **Last Updated**: 2026-12-10
> **Last Verified**: 2026-12-10
> **Implements Pillar**: Pillar 2 (路自己会走) — primary; Pillar 6 (练不到答案) — the absence must not buy strength; Pillar 1 (不死，只退) — the absence never costs the character

## Summary

本系统是**缺席的段驱动器**：给定整数秒的缺席时长与一份存档，它按写死的 C-3 顺序调用上游的纯函数，把「你不在的 8 小时」跑成一条可交给系统 21 的扁平结果（`AbsenceOutcome`）。它自己不读时钟、不掷随机、不写任何存档字段、不做任何判定——这是「离线 8 小时」与「在线看 8 小时」能得到逐位相同结果的全部来源。它用**六种停法**：`stalled` / `check-budget` / `floor-cap` / `boss-lost` / `no-submitted-build`（由上游决定），以及 `time-expired`（由自己的时钟决定）。**它最重要的性质是一个可证明的循环上界：整局最多 42,000 模拟秒（11.67 h，`TIMEOUT_SEC = 60`；120 s 时为 51,000），与缺席长短无关**——一次 168 h 的缺席在 11.67 h 后就已是死时间，写错的实现会慢 14 倍却不被任何正确性测试抓到。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `combat-resolution, auto-explore-and-encounters, boss-build-check, run-progression-stall-and-band-gate, loot-and-auto-pickup, chest-system, bag-cap, essence-and-dismantle, xp-and-levels, failure-diagnosis, counter-rng, equipment-and-statblock`

## Overview

本系统是**缺席的段驱动器**。给定一段流逝的整秒数、一份存档，它按一个**写死的顺序**调用同一批纯函数，把「你不在的这 8 小时」跑成「走到第几层、丢了几次、拿到什么」，然后把结果交给系统 21。

它做四件事：

1. **拥有缺席的时钟，而不读时钟。** `simulate(state, elapsedSeconds, tuning)` 收一个**整数秒**，自己按 tick 推进；它从不读 `Date.now`（那是启动路径的事，系统 20）。这就是「离线 8 小时」与「在线看 8 小时」能是同一个结果的全部来源。

2. **按 C-3 的规范顺序调用。** 索引写死的链是 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`。本系统是**唯一**按这个顺序驱动它们的地方；它自己**不做任何判定**——不判 Boss、不记连败、不掷掉落、不算容量。

3. **在五个地方停，且每种停都说得出来。** 系统 16 的 `canWalk` 说停（`stalled` / `check-budget` / `floor-cap`）、战斗打输说停（`boss-lost`）、**时间用完**由本系统自己说（`time-expired`，因为 16 不读时钟）、**从未提交配装**说停（`no-submitted-build`）。**五类事件、六条停法**，一条 `AbsenceOutcome`。

4. **一次缺席产出一个 `AbsenceOutcome`。** 它带层数、房间进度、停机理由、失败的轴（系统 17 的完整 `DiagnosisScalar`，本次缺席至多一次判败）、连败计数、essence 与背包增量。**面板要的是标量**（概念 588），所以它是一个扁平的记录，不是一棵树。

**它不做的事，同样重要**：它不写任何存档字段（系统 16 是 `progression` 的唯一写者，系统 9/11/19/13/7 各写各的片），不判定，不掷随机，不实现战斗，不打开 UI。**「段驱动器只驱动」**——若本系统自己实现一次腐蚀或一个连败计数器，离线与在线就会给出两个不同的游戏，而那是这个概念最先点名的问题（索引 C-3）。

> **① 缺席的长度不决定循环的长度，**这是设计时复算出来的第一件事，也是本系统唯一真正的性能结论。**标称 40 min/层 → 15 层 × 40 min = 10.0 h**（以 8 h 锚点用的 2,400 s/层计）到**最坏 60 s/场 → 42,000 s = 11.67 h**（10 场全打满超时，F4）。一次 168 小时的缺席**在 11.67 小时后就已经停在 `floor-cap`**，剩下的 156 小时不产生任何 tick。所以 tick 循环有一个**可证明的上界**（最多 42,000 次，见 F4），与缺席长短无关。缺席的长短只决定**能不能**碰到 `time-expired` 这个停法——它是 `min(缺席时间, 整局剩余时间)` 的函数。**标称 10.0 h 与最坏 11.67 h 不矛盾：前者是 40 min/层的锚点，后者是 F4 在 `TIMEOUT_SEC = 60` 下证明的上界**（`TIMEOUT_SEC` 是 data file，安全范围 20–120；120 s 时上界为 51,000 s = 14.17 h，AC29 断言的是公式而非常数）。

> **② 两个锚点已在 Python 中复算（2026-12-25，D-3 后）。** 缺席先被 20 钳到 **6 h = 21,600 s**。按 20 s/场（`2,400 s/层`）：`21,600 / 2,400 = 9.00` → **9 层，停在第 10 层**（`time-expired`，Boss 5 与 Boss 10 各一次）；按 60 s/场（`2,800 s/层`）：`21,600 / 2,800 = 7` 余 `2,000 s` → **第 8 层，`roomsDone = 17`**。**单次缺席永远到不了 `floor-cap`**（6 h 只 9 层 < 15），旧表「12 h 以上一夜通关」在 D-3 之后不可能。与系统 16 的合并表逐位一致。

> **③ 批量调用与逐次调用必须同结果，但只有一半是免费的。** 13 的 `applyOverflow`（内部 `overflowYield`）与 16 的 `recordOfflineCheck`（计数器部分）天然可批（整数累加器 / 钳制）；**7 的 `grantXP` 对 `gain ≥ 0` 无条件可批**——它是累计总 XP 上的单调函数，加总数与分次加在同一 `T` 上等价（旧文说「只从可达状态可批」是错的，见 F2 的修正）。而 9 的 `onCombatResult` **不可批也不许批**（它推进 `cursor`）。这是本系统必须显式规定的等价性条件，不能假设。

> **④ 开箱不归本系统（2026-12-10 改）。** 缺席期只通过 11 的 `accumulateChests` 累积 `chests.queue`（X14）；逐箱开箱与点亮序列归 **21**，因为 art bible §2.3 状态 5 的承载元素就是那个顺序。这个改动 **RNG 中性**（11 的 `eventId` 在累积时分配，`openChest` 用纯函数 `nextUint32`），所以 `AbsenceOutcome` 不需要逐箱字段。

## Player Fantasy

**定位 `[B] indirect`**。`Category: Persistence` → **Foundation/Infrastructure** 行：主 `systems-designer`，辅 `gameplay-programmer`（可行性）、`engine-programmer`（启动集成）。玩家从不直接操作本系统——但玩家**每个早上**读它的产出，所以它的幻想是**间接而准时**的。

**一句话幻想**：**「我睡着的时候，路没有停。」**

> **2026-12-11 评审修正（模式化早上）。** 旧文把「玩家时刻」写成「走到了第 13 层，失败于输出」。**这个早上不可能发生**：Boss 层是 5/10/15，第 13 层不是 Boss 层；从第 1 层起的一次 8 h 缺席以 `time-expired` 结束，且 `failedAxes = null`（F1、AC9）。**真实的模式化早上由配装是否已经解得开当前那面墙决定**，下面两个都要写。

**玩家时刻 — 两种，而第二种是常态**：

| 情形 | 面板说 | 玩家感到 |
|---|---|---|
| **配装解开了墙**（如 8 h 通过 Boss 5、Boss 10 → 第 13 层，`time-expired`） | 「走到了第 13 层」＋中途若输过一次，那一次判败的轴 | 路真的在走，且走得比我在时还远 |
| **配装没解开墙**（模式化常态） | 「走到了第 5 层，**失败于续航**，停在那里」 | 路把我送到了必须我自己判断的地方——**这正是 Pillar 2** |

**第二种就是 Pillar 2 的原话**：「**游戏在没有你的时候推进，只在必须你出现的地方停。**」一次缺席**最多一次判败**（16 R3：失败即结束本次缺席），所以「停」在大多夜里就是「撞上墙、输一次、停」。连续五晚都这样 → `stalled`，队伍**不再自动往前走**，直到玩家改配对、手动提交并打赢一次（16 R4 清零）。**「五晚之后不走了」不是失败模式，它是 Pillar 2 在履行承诺**——探测器让路停下等玩家的判断，而不是让队伍无限撞墙。

**为什么是 `indirect` 而不是 `direct`**：玩家不理解「段驱动器」是什么，也不该理解。他感受到的不是本系统，而是**本系统缺席时会失去的东西**——如果离线不跑，「回来」这件事就只剩一个时间戳；Pillar 2 的整个契约会变成一次登录奖励。

**这个幻想对设计提出的三条要求**：

| 要求 | 落在哪 |
|---|---|
| 结果必须**与在线 8 小时逐位相同** | R1 / R2 的纯度与 C-3 顺序；AC1–AC4 |
| 停机理由必须**说得出来**（六值各一句话） | R7 / F3 的 `stopReason` 合成 |
| 缺席**不得**买来强度 | R8（它只调纯函数，不自己发东西）；Pillar 6 的封顶在上游（4/9/16） |

**这个幻想不承诺什么**：

1. **不承诺「离线你在变强」。** 它不承诺任何强度——Pillar 6 的原话是「**练不到答案**」，而本系统只是执行它：调 9 的掉落、调 7 的 XP，两者的封顶都在上游。**一次 8 h 缺席通常拿不到 1 essence**（F5：被过滤掉才进 0.005 通道，且需累加器已有约 118 的余量），面板会如实显示「essence +0」，那是机制在如实回答，不是 bug。
2. **不承诺「永远能走」。** `stalled` 一出现，`canWalk` 就假，本系统立刻停。Pillar 2 说「只在必须你出现的地方停」，本系统就是那个「停」的执行者。**5 连败之后，每个早上都是「卡住了、零推进」，直到你改配装。**
3. **不承诺一次读完整个缺席。** 时间在房间 k 用尽就是房间 k，不补完本层——因为补完就是替玩家多给了 60 秒。

> **一个诚实的限制。** 本系统是整份设计里**最难验证**的一块：它没有屏、没有动画，玩家也无法直接看到它是否错了。它唯一能被检验的方式就是**重放一致性**（AC1–AC4）与**缺席基准表**（AC9–AC13）。这也是它的验收费高于其他系统一个档次的理由。

## Detailed Design

### Core Rules

**R1 — 本系统不读时钟、不掷随机、不写存档字段。它驱动，不决定。**

```ts
simulate(state: GameState, elapsedSeconds: int, tuning: SimTuning)
  -> { state': GameState, outcome: AbsenceOutcome, diagnoses: Diagnosis[] }   # diagnoses 长度 0–1
```

- 时钟：`elapsedSeconds` 是**整数秒**，由调用方（启动路径 / 系统 22 debug-time-skip）给出。本系统不读 `Date.now`。
- 随机：全部经上游的 `allocEvent` / `hash32`，本系统**不**调用 `Math.random`，也不自己维护 `cursor`——`cursor` 随 `state.rng.cursor` 走，由 2 的 `allocEvent` 推进。
- 写入：本系统返回 `state'`，但**每一个字段的写者都不是它**。`progression` ← 16、`levels` ← 7、`bag` ← 19/9、`chests` ← 11、`essence` ← 13、`equip` ← 8。本系统只**调用**它们的函数并透传返回值。**这要成立，上游必须各有一个返回新片的写者函数**（10 的 `advanceOneSecond`、11 的 `accumulateChests`、13 的 `applyOverflow`；X13/X14/X15）。
- `tuning: SimTuning` 是**注入的常量集合**（`TIMEOUT_SEC` 等），不是本系统硬编码（F4 的公式化，2026-12-12）。
- **`diagnoses` 是独立返回值，不是 `outcome` 的字段**（2026-12-12）：22 的 debug 工具需要完整 `Diagnosis`，而 21 只读标量 `outcome.failedAxes`。两者分开，`outcome` 保持扁平。

> **这条规则是 C-3 的字面写法。** 索引：*"18 is a segment driver: advance the clock in integer-second ticks and call these same functions in this order. It must not own the streak, the push cap, or resolution."* 若本系统自己长出一个 `consecutiveBossLosses`，在线与离线分叉；若它自己实现腐蚀，C-3 在它这里断。

**R2 — 调用顺序写死一次，不可重排。**

```
缺席开始:
  0. 若 elapsedSeconds > 0 → resetAbsence(progression) → progression'（16；E1）
每次推进（循环内，按整秒 t 推进，直到 R6 的终止）:
  1. 若本秒 t 跨过宝箱边界 → 为**新排定**的箱调用 accumulateChests（11；见 R2a 与 X14）
  2. advanceOneSecond(floorInput)（10，**逐秒原语**；内部含 resolveFloorCombat（6）
     与 Boss 层内的 resolveBoss（15））→ { floorInput', events[], elapsedSec }
  2a. floorInput' 被固定的层在各段秒数上只被调用一次；**禁止按整层调用 stepFloor**
      再假装逐秒（X13）
  3. 每次遭遇结束 → onCombatResult（9）→ admit（19）→ 溢出 → applyOverflow（13；X15）
  4. 每次遭遇结束**且 outcome ∈ {win, retreat}** → grantXP（7）；
     gain = FloorResult.encounters[i].xpReward
  5. 一次 `elapsedSec` 的推进**清掉非 Boss 层**（floorCleared ∧ NOT reachedBoss）
     → walkStep（16）→ floor'
  6. 遭遇结束且 Boss 判败 → diagnose（17，入参由 10 的 BossDiagnosisInput 构造；X17）
  7. Boss 判过/判败 → recordOfflineCheck（16）→ { progression', stopReason }
     → **置 blockedThisAbsence（若判败）并结束循环**（R6）
循环因 R6 终止、但 elapsedSeconds 尚有剩余:
  8. 若 elapsedSeconds > 0（无论停因）→ 把剩余时长内**尚未排定**的宝箱补排
     （≤ CHEST_CAP，见 R2a 的「尾巴」与 E17）
```

**R2a — 宝箱按时钟、按时间序排定；撞墙后补排「尾巴」，但绝不改变 cursor 序。**

宝箱的 `eventId` **从同一条 `cursor` 分配**（11 R8：每箱出生时一次 `allocEvent`）。这意味着**宝箱与战斗的 cursor 交错必须按时间序**，否则离线与在线会得到两条不同的随机流——正是 C-3 要防的那件事。所以宝箱**不能**「整段时长一次性在循环外结算」，那会把所有宝箱的 `eventId` 挤到战斗之前或之后，破坏 parity。

正确形状分两段：

1. **队伍还在走时（循环内）**：每秒检查是否跨过 `2160` 边界；跨过就为新排定的箱调用 11 的 `accumulateChests(chests, cursor, dueCount, lootBand)`（X14：11 新增的唯一写者）；**停滞（`isStalled`）时 `dueCount = 0`**（N-C）。这里必须用 11 的 `scheduledChests(elapsedSec, alreadyHeld)` 求**累计应得箱数**，只对**增量**追加——**不能**每 tick 把累计秒喂给一个会重复累加的接口（旧 bug：t=2160→1、t=2161→2、t=4320→4）。维护一个 `chestsScheduled` 计数器，增量 = `已到箱数 − chestsScheduled`。

   **`elapsedSec` 的起点是存档里的累计缺席秒，不是本次缺席的局部秒**（R2a 的补充，2026-12-12）。若起点是本地 `t`，两次 4 h 缺席会得到 `floor(14400/2160) × 2 = 12` 箱，而一次 8 h 是 13 箱——**短回归被悄悄惩罚**，且 `rng.cursor` 与一次 8 h 不相等（AC4 的另一半原因）。起点必须来自 `session` 片（20 持有）；18 只读它。
   **边界落在遭遇内部时的分配规则（2026-12-12 新增，X13）。** 一场遭遇以一次 `advanceOneSecond` 返回、耗时 `ceil(tMs/1000)` 秒。若某个 `2160` 边界落在这段秒数**内部**，该箱的 `accumulateChests` 必须在**该遭遇的首个 `allocEvent` 之前**执行。在线循环必须遵守同一条规则（否则它替 18 决定了 cursor 序）。这是 R2a 唯一需要「约定」而非「同一个函数」保证的地方，因此写死在这里而不是留给实现选择。
2. **队伍撞墙停住后（循环外「尾巴」）**：**停滞（`isStalled`，5 连败）时不补排任何箱**（N-C，2026-12-25）——11 的 `accumulateChests` 在停滞时返回原引用，本系统不必额外判。**非停滞的停因（`check-budget` / `floor-cap` / `time-expired` / `no-submitted-build`）仍照常补排**：尾巴照跑。此时战斗已停，剩下的宝箱在 cursor 序里**全部位于最后一场战斗之后**——与在线路径一致（在线也没有战斗了）。所以这段可以**批量**补排：对剩余时长仍按 `2160` 边界逐个调用 `accumulateChests`，直到 `CHEST_CAP`。批量与逐秒在本段结果相同，因为**没有战斗再插入 cursor 序**。

   **尾巴无条件执行**（2026-12-12 修正，E17）：「因 `canWalk` 假而终止」只是 R2 的**一句**原因；`floor-cap`、`no-submitted-build`、`time-expired` 都会落入第 8 步。**只要 `elapsedSeconds > 0`，尾巴就跑**，与停因无关——否则一个已通关的 168 h 缺席会既不走路也不攒箱，违反 11 的「不丢不扣」。

**这样 F4 仍成立**：走着的段 ≤ 42,000 模拟秒（推进原语至多 450 次调用）；尾巴段最多补排 30 个箱（`CHEST_CAP`），不需要逐秒空转。**宝箱总量只受 `IDLE_GAIN_CAP_SEC`（6 h，D-3）与 `CHEST_CAP = 30` 约束，与 `floor` 无关。** 6 h ÷ 2160 s = **10 箱**，所以 D-3 之后宝箱永远碰不到 30 的上限（30 需要 18 h）。

**为什么顺序必须写死**：因为 `allocEvent` 按**调用序**推进 `cursor`，而 `cursor` 是存档字段。**两个顺序 = 两条随机流 = 两份存档。** 索引 C-3 的**字面**链是 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`（跨系统、按「一层」的粒度）。本 GDD 在它之上补 **17**（15 判败后，进 16 的记账前）与 **7**（每场遭遇后）；11 保持在链上的第 4 位（按时间序与战斗交错），只是撞墙后多了一段「尾巴」（R2a）。**17 与 7 的位置由本系统补写**（见 X1），索引里没有。

> **15 由 10 在 `advanceOneSecond` 内部调用（用户裁定 2026-12-11 Q3；2026-12-12 改为逐秒原语，X13）。** 18 **不自己组装 `SubmittedBuild`**——它只把 10 交回的 `BossDiagnosisInput`（内含 `BossOutcome`）拿去喂 17、把 `blocked` 拿去喂 16（X17）。旧文 R2 第 5 步写「18 调 `resolveBoss`」与 10 的状态表（`auto-explore-and-encounters.md:149`）冲突，且 18 手上只有 `submittedBuild.block`，没有 points/stance/bossDef，**根本组不出完整入参**。现按 10 拥有这次调用，**并把 17 需要的三块入参一并交回**。

**R3 — 时钟按整秒 tick 推进，一次 tick 推进一秒。**

```
for t = 1 .. elapsedSeconds:         # 但见 R6 的提前终止
    state', done = stepOneSecond(state', t)   # 推进 1 整秒
    if done: break
    elapsedUsed = t
```

**一个房间 = 110 个 tick，一场遭遇 = `ceil(tMs/1000)` 个 tick——但解算器不是逐秒的。** 这是 2026-12-12 修正的核心：系统 10 的 `stepFloor` 一次解整房间（含遭遇），**没有逐秒入口**；若 18 每 tick 调一次 `stepFloor`，要么每房间调 110 次（10 未定义），要么逐秒循环是虚构的，而**宝箱的 `2160` 边界会落在一次遭遇内部的多次 `allocEvent` 之间，cursor 序无法确定**——正是 R2a 声称绝不会发生的事。

正确的形状是**分段**：

```
推进原语 = 10 的 advanceOneSecond(floorInput) -> { floorInput', events[], elapsedSec }
```

- 一个房间的 110 s = 110 次 `advanceOneSecond`，其中每一次只推进 1 s 的行走状态；
- 一场遭遇以**一次** `advanceOneSecond` 返回 `events[]` 与 `elapsedSec = ceil(tMs/1000)` 结束（解算按 6 F3 的二分，不是逐毫秒步进）；
- **逐秒检查宝箱边界仍要做**，但只在**已解算的时间段之间**做。**边界落在遭遇内部时**：在该遭遇的首个 `allocEvent` 之前排定（规则见 R2a 末尾），**不是事后补**。

> **这条把 F4 从「迭代次数」改成了「模拟秒数」。** 42,000 证明的是**时钟**上界，不是 `advanceOneSecond` 的调用次数；真正的调用次数 ≤ 每层 30 次（20 房间 + 10 遭遇）× 15 层 = **450 次**。F4 的正文已按此重写。

**空转成本极低**：每 tick 只是一次状态推进，42,000 次纯整数运算在桌面约 7.6 ms（**该数字无 harness，标 unverified，见 OQ4**）。**唯一必须避免的是「每 tick 深拷贝整个 `GameState`」**——那会把 7.6 ms 变成秒级（见 §Visual/Audio Requirements 的纯度实现约束与 OQ4 的算术更正）。GDD 要求「纯」，但**纯 ≠ 每 tick `structuredClone`**：实现必须持有**一份本地可变草稿**，在 `simulate` 返回时才产出新的 `state'`。

**为什么不是逐层跳跃**（用户裁定 2026-12-10）：宝箱按 `CHEST_INTERVAL_S = 2160` 整秒累积；跳跃式推进会让「本层在第 N 秒结束、第 N 秒跨过宝箱边界」这类边界要靠跨层对账，漏一处就少一箱。逐秒的代价是循环次数，而 F4 证明它**有界**。

> **`t` 从 1 开始计量，不是从 0。** `elapsedSeconds = 0`（同一秒内反复打开游戏）必须产生**零**推进，且 `AbsenceOutcome` 与空标题长度一致（E1）。从 0 开始会让「第二次启动」多跑一个 tick。

**R4 — 本系统不拥有 `roomsDone` 的持久化。**

`advanceOneSecond` 的 `roomsDone` 活在**本次缺席的内存里**，缺席结束即丢弃。读档从 `floor` 重新开始（系统 10 的 E8 与 OQ5：层是最小存档粒度）。

**这只影响一个东西**：`AbsenceOutcome.roomsDone` **不是存档字段**，是给 21 的**一次性读数**（用户裁定 2026-12-10：时间在半层用尽时报房间进度）。它带出去就不回来了。

**R5 — Boss 检验用 `submittedBuild`，且从未提交时不是失败。**

```
if reachedBossFloor ∧ state.equip.submittedBuild === null:
    stopReason = 'no-submitted-build'; END absence    # 不是 boss-lost，不计连败
```

> **必须同时满足「到达 Boss 层」**（2026-12-12 修正；此前伪代码漏掉这一项）。缺了它，**每个从未提交过配装的新档会在第 1 tick、第 1 层就停**，8 小时被静默作废，而 21 会印出「停在 Boss 前」——玩家站在第 1 层读这句话。F3 与 R6 的表本来就有这个守卫，旧伪代码与它们不一致。AC14/AC30b 按本条重写。

系统 8 的 E3 与系统 15 的 E5 都规定了这条：`resolveBoss` **不被调用**。本系统必须把它实现成**一种独立停法**，而不是把 `null` 当全 0 配装。

> **这是每个新档的必经路径。** 新玩家从 1 层走到 5 层可能一次都没点过提交。若本系统把它当成一次 `boss-lost`，新档会在第一个 Boss 前神秘地「连败一次」——**那不是判断，是谜题**（系统 8 E3 原话）。

**R6 — 循环在以下情况下提前终止；终止条件全部由上游字段给出，本系统只加 `time-expired`。**

```
循环继续 ⟺  canWalk(progression) ∧ elapsedSeconds 未用完 ∧ NOT progression.cleared
           ∧ NOT blockedThisAbsence
```

> **`blockedThisAbsence` 是 2026-12-12 补上的第四个合取项。** 没有它，Boss 判败且 `losses < STALL_THRESHOLD` 时前三个合取项全真，循环会重新进入 Boss 层、再判一次败——**直接违反 R6 自己的「一次缺席至多一次判败」、E12 与 16 R3**。它是本系统自己的循环簿记（不写存档），判败即置位并 break。

| 终止 | 谁说的 | `stopReason` |
|---|---|---|
| `canWalk` 假 | 16（`stalled` / `check-budget` / `floor-cap`）→ 16 的 `stopReason(progression)` | 取 16 的派生值 |
| Boss 判败 | 10 的 `elapsedSec` 返回里 `blocked=true`（含 15 的 `BossOutcome.passed=false`）→ 16 的 R3 | `boss-lost`（或 `stalled`，若本次失败撞上阈值） |
| 时间用完 | **本系统** | `time-expired` |
| 从未提交配装 | `equip.submittedBuild === null` **∧ 到达 Boss 层**（8/10）→ 本系统 | `no-submitted-build` |

**`elapsedSeconds` 不可能全部被消费。** 见 F4：整局标称 **10.0 h**、最坏 **11.67 h**，一次 168 h 的缺席在那之前就 `floor-cap`。所以「时间用完」只会在缺席**短于**剩余进度时发生（8 h → 第 13 层）。

> **一次缺席至多一次判败（用户裁定 2026-12-11，Q1；对齐 16 R3）。** 16 的 R3 规定「一次失败的 Boss 检验**结束**本次缺席」，所以 18 **不需要**、也**不能**为一次缺席产出多次判败。`diagnose`（17）在一次缺席里因此**至多调用一次**（E12 与 R11 据此重写）。概念里「N = 2–3 次检验/缺席」指的是**连续通过**的检验预算（16 的 `checksThisAbsence`），与「判败几次」是两个轴——本系统的 `loop` 只对失败这一轴诚实。

**R7 — `AbsenceOutcome` 是一条扁平记录，不是一个集合。**

```ts
interface AbsenceOutcome {
  floorsAdvanced: int;          # 本次缺席前进的层数
  floor: int;                   # 结束时的层
  roomsDone: int;               # 结束时的房间（0–20）；非 time-expired 时为 0 或 20
  stopReason: 'boss-lost' | 'check-budget' | 'floor-cap' | 'stalled'
            | 'time-expired' | 'no-submitted-build';
  failedAxes: DiagnosisScalar | null;   # 17 的标量（含 axes/axis/gap/unit）；来源见 R7a
  lossesAtStop: int;            # 结束时的 consecutiveBossLosses（0–5）；21 用于「第 N/5 次」
  essenceGained: int;           # 13 的累计产出
  bagDelta: int;                # 19 的 admitted 累计（仅战斗掉落，不含宝箱）
  overflowCount: int;           # 19 的 overflowed 累计（仅战斗掉落）
  elapsedUsed: int;             # 实际消耗的模拟秒（≤ 输入；输入已被 20 的 IDLE_GAIN_CAP_SEC 钳到 ≤ 21600）
}
```

> **`failedAxes` 直接就是 17 的 `DiagnosisScalar`，不是它的裁剪版**（2026-12-12 修正）。旧文写 `{axes, gap} | null`，**丢了 `axis` 与 `unit`**——而 17 F4 明文规定「缺口被消费时必须带上 `unit`」，且 `gap` 在 `ttk` 腿是 ms、在 `heal` 腿是 milli‰/s，没有单位就印不出可读的数。21 的 `present()` 因此**不再收第三个参数**，只读 `outcome.failedAxes`（X16 回填 21 R1）。
>
> **`lossesAtStop` 是 2026-12-12 新增的推荐项。** 没有它，第 1–4 晚的 `boss-lost` 面板完全相同，第 5 晚突然「卡住了」，玩家看不到 5 连败的倒计时。它只是**读取** `progression.consecutiveBossLosses`，不写。

**它是标量集合，不是逐层记录。** 概念 588 与索引第 147 行：面板必须给「essence、层数、失败的轴」。**不给逐层列表**——那属于 debug 工具（系统 22），不属于玩家面板。

> **`failedAxes` 取本次缺席那一次判败的标量（至多一次，见 R6）。** `diagnose` 在判败时调用一次（保持与在线一致），而一次缺席至多一次判败（16 R3），所以 outcome 里只有一份标量；`simulate` 另返回 `diagnoses: Diagnosis[]`（至多一条，系统 22 用，见 R1）。**若 16 将来允许离线连续判败（Alpha 100 层），此处再扩为「取最后一次」。**

**R7a — `failedAxes` 的来源：本次缺席优先，没有则读 16 的持久化摘要。**

```
if 本次缺席有判败:      failedAxes = 那一次判败的 DiagnosisScalar
else if stopReason = 'stalled':  failedAxes = progression.lastFailureAxes   # 16 持久化（X9 改为标量）
else:                   failedAxes = null
```

**为什么需要这条**（用户裁定 2026-12-10，选项「16 持久化上次轴」）：连败 5 次后，下一次缺席在第一个 tick 就 `stalled`，**本次缺席零次判败**——若只取本次，玩家会看到「卡住了」而没有原因。而 Pillar 2 的停机理由必须说得出来（E12 / OQ3）。

**对系统 16 的义务（**未落地**，见 X9）**：`progression` 片需新增 `lastFailureAxes: DiagnosisScalar | null`（**2026-12-12 修正：从 `Leg[]` 改为完整标量**——只存 `Leg[]` 时第 6 晚能点名却报不出缺口，"卡住了、差多少"说不出口），在 `recordOfflineCheck(passed=false)` 时写入，在 `passed=true` 时清空。这是一个**存档字段新增**，要走系统 1 的迁移链。**本系统只读，不写**——16 是 `progression` 的唯一写者（C-4）。

**R8 — 本系统不产生强度。它只透传上游的产出。**

它有**没有**自己的 faucet：不掉落（9）、不给 XP（7）、**不开箱**（11 只累积，开箱归 21，见 R9）、不写 essence（13）。**Pillar 6 的封顶在上游**（`lootBand`、`levelCap`、系统 16 的停法），本系统只是那条路。

**R9 — 缺席期间只累积宝箱，按时间序排定，撞墙后补排尾巴，开箱交给 21。**

缺席期间**只累积** `chests.queue`。累积**按整数秒边界、以时间序**与战斗交错（11 R8：每箱出生时一次 `allocEvent`，从同一条 `cursor` 分配），所以宝箱不能脱离循环一次性结算（那会改变 cursor 序、破坏 parity，见 R2a）。撞墙停住后，剩余排定在**尾巴**里批量补（此时无战斗插入 cursor 序，批量与逐秒等价）。**宝箱总量只受 `IDLE_GAIN_CAP_SEC`（6 h，D-3）与 `CHEST_CAP = 30` 约束，与 `floor` 无关。6 h ÷ 2160 s = 10 箱，所以 D-3 之后 30 的上限永远碰不到。本系统不开箱**（用户裁定 2026-12-10，改自「结束时自动开」）。

**为什么改**：art bible §2.3 状态 5（回归/开箱结算）的承载元素是**逐箱点亮顺序**——「队列从左到右逐池点亮，最稀有的最后」。若本系统在缺席结束时就把箱全开了，那个序列在面板出现前就已经消失，`AbsenceOutcome` 只剩 `bagDelta` / `overflowCount` 两个聚合数，**玩家永远看不到它**。而概念第 69 行预设开箱是一个**可见的序列**（「以换取回来时更长的开箱序列」）。

**这个改动是 RNG 中性的**：系统 11 的 R8 规定 `eventId` 在**累积时**分配，`openChest` 用 `nextUint32`（纯函数、不推进 `cursor`）。所以「谁开箱、何时开」不改变任何一个随机值，只改变**何时显示**。因此 18 的 `AbsenceOutcome` 不需要新增逐箱字段，21 直接从 `chests.queue` 读并逐箱调 `openChest`。

**为什么仍不在累积途中开**：那会让开箱的 `eventId` 与累积的 `eventId` 交错进同一条随机流（11 R8 的反面）。累积期不开、结束也不开——**只有 21 开**，一次，在面板关闭后。

**R10 — 纯函数：同 `(state, elapsedSeconds)` 恒同 `(state', outcome)`。**

无缓存、无模块级可变状态、无 `Date.now`、无 `Math.random`。这是系统 18 能重放的前提，也是 AC1–AC4 的内容。

> **「纯」的实现形状写死：一份本地可变草稿，返回时产出一次新 `state'`。** R10 的「纯」是**可观察行为**（同输入同输出），不是「每 tick 深拷贝整个 `GameState`」。若实现按字面每 tick `structuredClone`，42,000 次 × ~0.24 ms ≈ **10 s**，远超 AC30；持有草稿并在返回时一次性落成新对象则是 **~7.6 ms**（performance-analyst 2026-12-11 实测）。**这条约束必须进 `create-control-manifest`（18 的 never-do：不得逐 tick 克隆状态）。**

**R11 — 本系统不持历史；一次缺席至多一次判败，所以 `diagnose` 至多调用一次。**

一次缺席里 `resolveBoss` 至多判败一次（16 R3），所以 `diagnose` 至多调用一次，其标量直接进 `failedAxes`（R7a）。**若 Alpha 的 100 层让一次缺席能多次判败，本条扩为「每次都调、outcome 只带最后一次」，与在线调用次数保持一致**——这是本 GDD 与 16 之间唯一会随层数规模改变的行为。

**R12 — 本系统不推进「在线」路径做的事。**

玩家在线看着队伍走时，本系统**不被调用**——在线循环自己调同一批函数。本系统只负责**缺席**。这条决定了它的测试形状：它必须在**没有 DOM、没有 tick 率**的环境里跑完一次完整缺席。

**R13 — `BuildError` 在缺席循环之前抛出，由启动路径捕获（C-9）。**

`resolveBoss` 在系统 10 的 `advanceOneSecond` 内被调用；一份自相矛盾的配装（`block.flat` 缺字段或越界）会让它抛 `BuildError`。**本系统在进入缺席循环之前先校验配装，不合法就立即抛 `BuildError`，不让它落进循环里。** 这与本系统对「损坏存档」的处理同类（见 E 系列：入参不合法，不是一次缺席的结局），因此**不引入第七个 `stopReason`**，21 的六值闭合集不变。

```
simulate(state, elapsedSeconds, tuning):
    validate submittedBuild.block       # C-9: 不合法则 throw BuildError（循环之前）
    ... 缺席循环 ...
```

- 捕获方是 **`src/main.ts` 的启动路径**（20 的 R13 第 3 步的调用者），它接住 `BuildError`、不跑离线、把消息交给 25 显示「存档里的配装自相矛盾，请重新提交」。在线提交路径由同一个 `main.ts` 的提交处理接住。
- 16 与 21 **都不捕获**——它们看到的永远是 15 已判定或已具名化的结果。
- 22 的 `skipAbsence` 调 `simulate`，因此也会抛；它已有的 `refused` 机制**不覆盖**这一条（`refused` 是自检与存档失败），所以 22 的调用方同样在 `main.ts`。

> **C-9：此前这个异常没有任何捕获方。** 15 抛 `BuildError`，18 的签名 `{state', outcome, diagnoses}` 没有错误分支，20 的启动契约没有错误处理，22 的 `SkipResult` 没有错误字段。**一份 `block.flat` 越界的存档会从整个离线路径逃逸且没有 `AbsenceOutcome`** —— E7 的「错误不是失败」在离线侧完全没人履行。现在捕获方是启动路径，显示方是 25，二者都具名。


### States and Transitions

**本系统没有持久状态。** 唯一的「状态」是调用内的一次 tick 游标与累计量。

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| `elapsedUsed = 0` | `resetAbsence(progression) → progression'`（**必须先调，且 `elapsedSeconds > 0` 才调**） | `checksThisAbsence = 0` | 系统 16 AC31：漏调会让第二次缺席立刻 `check-budget` |
| 逐秒推进 | `advanceOneSecond(floorInput)` | 时钟 +1 s（或一次遭遇的 `ceil(tMs/1000)`） | 10 解算；**不写 `floor`** |
| 一场遭遇结束 | 9 → 19 → 13 → 7 | `roomsDone` 不变；`cursor` 前进 | 6 的 `resolveFloorCombat` 结果经 10 返回 |
| 一次推进清掉**非 Boss 层** | `walkStep(progression) → progression'`（16 守卫 `!isBossFloor`） | `floor + 1` | **只有这条推进非 Boss 层**（R2 第 5 步） |
| 本层房间走完且有 Boss | `advanceOneSecond` 内部调 `resolveBoss` | `blocked` → **置 `blockedThisAbsence` 并停** | 15 的 `BossOutcome` 经 `bossDiagnosisInput` 带回 → 17 → 16 |
| Boss 判过 | `recordOfflineCheck(true)` | `floor + 1`（Boss 层） | **`floor` 由 16 推进，18 不再调 `walkStep`**（防双推进） |
| `canWalk(progression) == false` | — | **停** | `stalled` / `check-budget` / `floor-cap`（16 的 `stopReason`） |
| 时间用完 | — | **停** | `time-expired`（本系统合成） |
| 全部层走完（`cleared`） | — | **停** | `floor-cap` |

**不变式**：`elapsedUsed ≤ elapsedSeconds`；`floorsAdvanced ≥ 0`；`stopReason ∈` 六值；`roomsDone ∈ [0, 20]`；**任何 tick 之后 `state'.rng.cursor` 只增不减**；**一次缺席内 `resolveBoss` 至多判败一次**（`blockedThisAbsence`）；**`floor` 每推进一次恰好由一条路径写**（非 Boss 层 `walkStep`、Boss 层 `recordOfflineCheck`，二者互斥）。

### Interactions with Other Systems

**上游（13 个，全部有 GDD）**：见 §Dependencies 的五段表。这里只写**本系统怎么用它们**：

| 系统 | 本系统调它做什么 | 在哪里 |
|---|---|---|
| **10** | `advanceOneSecond(FloorInput)`（**逐秒原语**，内部调 6/15；返回 `{floorInput', events[], elapsedSec, blocked, bossDiagnosisInput}`） | 每次推进 |
| **6** | （经 10 内部）`resolveFloorCombat` | 每次遭遇 |
| **9** | `onCombatResult(seed, outcome, floorIndex, lootBand, cursor, filter, stalled)`；`stalled = 16.isStalled(progression)`（N-B） | 每次遭遇结束 |
| **19** | `admit(bag, item)` | 每件掉落 |
| **13** | `applyOverflow(essence, n, provenance) -> essence'`（**把 `n` 与 `provenance` 一起交，串接 `remainder`；X15：13 的唯一写者**） | **每次掉落事件一次**（`n` = 该事件的进包溢出 + `filteredOut` 之和；见下方注） |
| **7** | `grantXP(level, xp, unspentPoints, levelCap, gain)`（**仅 `outcome ∈ {win, retreat}`**；`gain` 来自 10 的 `elapsedSec`） | 每次遭遇结束 |
| **15** | `resolveBoss(build, bossDef)`（**经 10 的 `advanceOneSecond` 内部调用；18 只消费 `elapsedSec` 里的 `bossDiagnosisInput`**） | 到达 Boss 层、房间走完 |
| **17** | `diagnose(input)`（`input` = 10 带回的 `BossDiagnosisInput`；X17） | 本次缺席的那一次判败 |
| **16** | `resetAbsence` / `canWalk` / `walkStep` / `recordOfflineCheck` | 缺席开始、每次推进、本次判败/判过 |
| **11** | `scheduledChests(elapsedSec, alreadyHeld)`（求累计应得箱数）+ `accumulateChests(chests, cursor, dueCount, lootBand)`（**唯一写者；X14**；N-C：停滞时 `dueCount = 0`） | 每 tick / 尾巴 |
| **2** | （经 9/10/11）`allocEvent` / `hash32` | 每次抽样 |
| **8** | `submittedBuild`（只读） | 到达 Boss 层 |

**下游（3 个，全部未设计/待复核）**：

| 系统 | 读什么 |
|---|---|
| **21** return-summary-panel | 整条 `AbsenceOutcome`（标量）；**并从 `chests.queue` 逐箱开箱、播放点亮序列**（R9 改后）；诊断只读 `outcome.failedAxes`（X16） |
| **22** debug-time-skip | `simulate()` 的 `diagnoses[]`（0–1 条完整 `Diagnosis`） |
| **32** fastify-backend | 在服务端重算缺席（概念 393：跨设备只有服务端重算才正确） |

**调用方（不是依赖，但 18 的入参由它决定）**：**20** save-persistence —— 它钳制 `elapsedFor18 = min(absent, IDLE_GAIN_CAP_SEC)`、在 `absent > ABSENCE_THRESHOLD_SEC` 时才调 `simulate`、并提供 `session` 累计缺席秒作为 R2a 的 `elapsedSec` 起点（X18）。18 **不依赖** 20（索引禁止 20 ← 18），只声明这三项入参契约。

**本系统要求上游做的**：

| 义务 | 若未履行 |
|---|---|
| 16：`resetAbsence(progression) -> progression'` 存在且幂等；`elapsedSeconds = 0` 时不调 | 第二次缺席立即 `check-budget`（E1） |
| 16：新增 `progression.lastFailureAxes: DiagnosisScalar \| null`（X9，**2026-12-12 改为标量**） | 第二晚 `stalled` 无原因可报（只存 `Leg[]` 时报不出缺口） |
| 10：新增 **`advanceOneSecond(floorInput) -> {floorInput', events[], elapsedSec, blocked, bossDiagnosisInput}`**（X13） | 逐秒循环不可组合；宝箱边界落进遭遇内部时 cursor 序无定义 |
| 10：`elapsedSec` 里带上 `encounters[i].xpReward` 与 `bossDiagnosisInput`（含 `build`/`bossDef`/`outcome`/`tuning`）（X17） | 18 组不出 `BossDiagnosisInput`、`grantXP` 无 `gain` |
| 9/11：`allocEvent` 只在内部推进 `cursor`，不手写 `cursor + n` | 两条随机流，C-3 断 |
| 8：`submittedBuild = null` 时 15 不被调用 | 新档被记一次假败 |
| 2：`allocEvent` 在 `0xFFFFFFFF` 具名拒绝 | 回绕会让世界随机流回到起点 |
| 7：`grantXP` 对 `gain ≥ 0` 无条件可批（F2 修正）；**调用方只在 `win`/`retreat` 时调** | 批量与逐次给出不同等级；`timeout` 也发 XP 会开出刷层农场 |
| 15：`resolveBoss` 两参、无 rng | 墙与随机挂钩，Pillar 5 不可测 |
| 11：新增 **`accumulateChests(chests, cursor, dueCount) -> {chests', cursor'}`**（X14，唯一写者） | AC36 禁止 18 写 `chests.`，宝箱累积无人可写 |
| 13：新增 **`applyOverflow(essence, n, provenance) -> essence'`**（X15，唯一写者） | 18 被迫写它不被允许写的 `essence.` |
| 11：`Chest` 记 `createdAtSession`，缺席产生的宝箱按 `carriedOver` 计价（X19） | 清关后 30 箱白送约 45 essence/18.5 h（Pillar 6） |

**本系统明确不做**：不判 Boss（15）、不记连败（16）、不掷掉落（9/2）、不实现战斗（6）、不算容量（19）、不写 essence（13）、不打开 UI（21/25）、不读时钟（20 给秒数）。

## Formulas

**全部字面量已在 Python 中复算（2026-12-10）。** 本系统的公式只有五个，其中两个是**边界证明**（F1、F4），三个是**聚合规则**（F2、F3、F5）。

### F1 — 一层耗时与缺席到达的位置

The floor-time formula is defined as:

```
floorTimeSec(floor) = ROOM_COUNT × ROOM_S + Σ_{i=1..ENCOUNTER_COUNT} ceil(battles[i].tMs / 1000)
roomTimeSec(k)      = k × ROOM_S + Σ_{encounters in rooms 2..k−1} ceil(battles[i].tMs / 1000)
floorsReached       = max n such that Σ_{j=floor..floor+n−1} floorTimeSec(j) ≤ elapsedSeconds
remainingSec        = elapsedSeconds − Σ consumed
roomsDoneAtExpiry   = max k ∈ [0, ROOM_COUNT] such that roomTimeSec(k) ≤ remainingSec
```

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `ROOM_COUNT` | int | 20 | 系统 10 | 每层房间数 |
| `ROOM_S` | int | 110 | 系统 10 | 每房间行走秒 |
| `ENCOUNTER_COUNT` | int | 10 | 系统 10 | 每层遭遇数；**插在房间 2/4/…/20**（10 第 69 行） |
| `battles[i].tMs` | int | 0 – 60,000 | 系统 6 | 第 i 场耗时；上限 = `TIMEOUT_SEC × 1000` |
| `elapsedSeconds` | int | 0 – 21600 | 调用方 | 缺席整秒，**调用方已钳到 `IDLE_GAIN_CAP_SEC`**（E13 / 20 的 R5）；超过 21600 只可能来自绕过 20 的调用，本系统仍按 F4 上界安全结束 |
| `floorTimeSec` | int | **2,210 – 2,800** | calculated | 单层耗时 |
| `roomTimeSec` | int | 0 – 2,740 | calculated | **到达 `roomsDone = k`** 的累计秒（含已走过的房间 2…k−1 的遭遇） |
| `roomsDoneAtExpiry` | int | 0 – 20 | calculated | 时间用尽时的房间进度 |

**Output Range:** 单层 `2,210 – 2,800 s`（下界 = 10 场各 `ceil(1 ms) = 1 s`，见 E5；上界 = 10 场各打满 `TIMEOUT_SEC`）；整局 15 层 `33,150 – 42,000 s`（9.21 – 11.67 h）。`roomTimeSec` 的上界是 **2,740**：到达 `roomsDone = 20` 只含房间 2…19 的 **9** 场遭遇，房间 20 的遭遇发生在 `roomsDone = 20` **之后**。

> **`roomTimeSec` 计入哪些遭遇，按系统 10 的状态表定义。** 10 的表（`auto-explore-and-encounters.md:146–147`）是：走到第 `n+1` 个房间 → **`roomsDone = n+1`**（+110 s）；若该房间有遭遇 → `resolveFloorCombat`，**`roomsDone` 不变**（+`ceil(tMs/1000)`）。所以**到达 `roomsDone = k` 的代价 = `110k` + 房间 2…k−1 的遭遇**（房间 k 自己的遭遇发生在 `roomsDone = k` **之后**）。旧文写成 `k × 110`，漏掉了前面房间的遭遇，导致行 2 的 `roomsDone` 被高估。

**Example（锚点复算）：**

| 输入 | 计算 | 结果 |
|---|---|---|
| 6 h = 21,600 s，20 s/场 | `2,200 + 10×20 = 2,400`；`21,600 / 2,400 = 9.00` | **9 层**，`remaining = 0`，`roomsDone = 0`，停在第 10 层 → `time-expired` |
| 6 h，60 s/场（打满超时） | `2,200 + 600 = 2,800`；`21,600 / 2,800 = 7` 余 `2,000` | **7 层**，`remaining = 2,000`，**`roomsDone = 17`**（`roomTimeSec(17) = 1,870 + 17×60 = 1,990 ≤ 2,000 < roomTimeSec(18)`） → 第 8 层，`time-expired` |
| ≥ 6 h（12/24/72/168 h） | 20 钳到 21,600 s | **与 6 h 行相同**（D-3：超出部分不产生任何 tick） |

**Invariants:** `floorsReached ≤ FLOOR_COUNT`；`remainingSec < floorTimeSec(下一层)`；`roomsDoneAtExpiry ∈ [0, 20]`；**只有 `stopReason = 'time-expired'` 时 `roomsDoneAtExpiry` 才可能 `∈ (0, 20)`**——其他停法要么是 0（刚进一层）要么是 20（层已走完）。

> **`60 s/场` 是硬上限，不是估计。** 系统 6 的 `TIMEOUT_SEC = 60`（其第 577 行）意味着没有任何一场遭遇能超过 60,000 ms；每层最多 10 场，所以每层最多 2,800 s。**整局最多 42,000 s = 11.67 h。** 这个数是 F4 的直接输入。

> **`permastunned` 消耗 `tMs = timeoutMs = 60 s`，不是 0 s。** 系统 6 的 E6/AC44 明确 `permastunned` 返回 `tMs = timeoutMs`（60,000 ms）；「立即返回」只指**不必等到超时才有结果**，但该场的时间代价仍是满超时。旧文 E5 曾假设「该场 0 s」，与 6 冲突，已按本条统一（E5、AC34 同改）。

> **`roomsDone` 不是「时间进度」，是「房间计数」。** 即使计入遭遇时间，`roomsDone` 也只在 `time-expired` 时落在 `(0, 20)`；其他停法要么刚进层（0）要么层已走完（20）。21 若把它当进度条（`roomsDone/20`）会误导——这是 E6 的来源。

### F2 — 批量与逐次调用的等价条件

The batch-equivalence rule is defined as:

```
逐次：fold(f, n₁, n₂, …, nₖ)
批量：f(n₁ + n₂ + … + nₖ)
```

**逐系统成立表（全部在 Python 中枚举验证，2026-12-10）：**

| 上游函数 | 可批？ | 条件 | 验证结果 |
|---|---|---|---|
| 13 `overflowYield(acc, n)` | **是** | 无条件。整数累加器的定义性质：一条 `n` 序列的总产出 = 一次性传入同一总量 | 2,000 组随机序列，**0 不一致** |
| 16 `recordOfflineCheck` | **是** | 仅限**计数器字段**（`losses` / `checks`）。`min(losses+1, 5)` 与 `min(checks+1, N)` 都是钳制，钳制可交换；**`floor` / `cleared` 的转移不要批**（16 R4 的「赢即前进」是逐次事件） | 代数性质，见 16 R3 / R8 |
| 7 `grantXP(level, xp, unspentPoints, levelCap, gain)` | **是（对 `gain ≥ 0` 无条件成立）** | **不需要「可达状态」前提。** 累计总 XP `T = Σ_{i<level} xpToNext(i) + xp` 单调不减，`grantXP` 是 `T += gain` 再按 `T` 做**确定性的**封顶与升级——它是 `T ↦ T'` 的单调函数，而「先两次调用」等于在 `T` 上连续加两次再各做一次封顶，与一次加总量后封顶**结果相同**（封顶是阈值判定，加总数与分次加在同一 `T` 上等价） | **穷举 + 30 万随机组，0 不一致**（含 `xp ≥ xpToNext(level)` 的「不可达」起始态） |
| 9 `onCombatResult` | **否** | 每次调用推进 `cursor`，且按调用序分派 `eventId` | 不可批，**也不许批**——批了就是两条随机流 |
| 11 `accumulateChests` | **可批（仅限撞墙后的尾巴段）** | `CHEST_INTERVAL_S = 2160` 的整数除法累积。**走着的段必须按时间序与战斗交错**（`eventId` 共享 `cursor`）；撞墙后无战斗插入，尾巴段可批量。**逐 tick 传累计秒会重复累加**（见 R2a） | 见 11 R1 的不变量 |
| 17 `diagnose` | **否（按调用计次）** | 一次缺席至多一次判败（16 R3），所以这里没有「批」的问题；Alpha 若允许多次判败，仍按调用计次 | 见 R11 |

> **旧文 F2 的 `grantXP` 反例是错的，已删除（2026-12-11 复算）。** 旧例称 `level 10, xp 474, gains [200,200]` 得逐次 `(11,274)` vs 批量 `(11,74)`；但第二个 200 会把 `274` 推到 `474 ≥ xpToNext(11)=440` → `L12, 34`，批量 `474+400=874 → −400 → L11,474 → −440 → L12,34`——**两者都是 `(12,34)`**。旧例只算了一步就下结论。**`grantXP` 对 `gain ≥ 0` 无条件可批**，不需要「可达状态」这个刹车，也不需要 `levelCap` 特判（cap 也只是 `T` 的封顶）。

### F3 — `stopReason` 的合成规则

The stop-reason composition formula is defined as:

```
stopReason = 
  'no-submitted-build'   if 到达 Boss 层 ∧ submittedBuild = null
  'floor-cap'            if cleared = true
  'stalled'              if consecutiveBossLosses ≥ STALL_THRESHOLD
  'boss-lost'            if 最近一次 15 判败 ∧ 未撞阈值
  'check-budget'         if checksThisAbsence ≥ MAX_BOSS_CHECKS_PER_ABSENCE
  'time-expired'         if elapsedSeconds 用尽 ∧ 其余五者皆假
```

**优先级自上而下，第一个为真者胜。** 这个顺序不是任意的：

| 位置 | 为什么在这个位置 |
|---|---|
| `no-submitted-build` 第一 | 它不是「走不下去了」，是「还没有答案」。若排在 `boss-lost` 后，新档会被记成一次败 |
| `floor-cap` 第二 | 通关压过一切——`cleared = true` 时其他字段可能同时为真（如 `checks == N`），但玩家赢了 |
| `stalled` 在 `boss-lost` 前 | 第 5 连败时**两个都为真**；「停滞」比「刚输了」更可操作（长时间回归后需要玩家改配装） |
| `time-expired` 最后 | 它是**唯一**由本系统自己的时钟决定的；只有其他五者全假才轮到它 |

**Variables:**

| Variable | Type | Range | Source |
|---|---|---|---|
| `cleared` | boolean | — | `progression` |
| `consecutiveBossLosses` | int | 0 – 5 | `progression`（16 钳制） |
| `checksThisAbsence` | int | 0 – 3 | `progression`（16 钳制） |
| `STALL_THRESHOLD` | int | 5 | 系统 16 |
| `MAX_BOSS_CHECKS_PER_ABSENCE` | int | 3 | 系统 16 |
| `submittedBuild` | `SubmittedSnapshot \| null` | — | `equip`（8） |

**Output Range:** 六值之一。

**Example:** 第 5 连败的 `time-expired` 缺席 → `stalled`（不是 `time-expired`）。玩家早上看到的是「卡住了」，而不是「时间用完」——后者会说谎（时间可能还剩很多）。

**Invariants:** `stopReason = 'time-expired'` ⟹ `elapsedUsed = elapsedSeconds`；`stopReason = 'floor-cap'` ⟹ `cleared`；`stopReason = 'no-submitted-build'` ⟹ `submittedBuild = null`。

> **F3 必须是**字段 + 本缺席事件的组合，不能只看字段（2026-12-11 修正）。** `boss-lost` 的判据不是 `progression` 里的持久字段（16 不存「最近一次判败」这个布尔），而是**本缺席内**10 的 `FloorResult.blocked = true`（它内嵌 15 的 `BossOutcome.passed = false`）**且** `losses < STALL_THRESHOLD`。`stalled` 与 `check-budget` 直接读 16 的派生 `stopReason(progression)`；`floor-cap` 读 `cleared`；`no-submitted-build` 读 `submittedBuild === null ∧ 到达 Boss 层`；`time-expired` 只在其余五者全假且 `elapsedUsed = elapsedSeconds` 时由本系统给。**实现上：F3 的优先级是「16 的派生值 + 本缺席的 `blocked` 事件」的自洽合成，不是纯字段函数。**

### F4 — 循环上界与事件预算

The loop-bound formula is defined as:

```
floorTimeSecMax = ROOM_COUNT × ROOM_S + ENCOUNTER_COUNT × TIMEOUT_SEC
maxSimSec       = (FLOOR_COUNT − floor + 1) × floorTimeSecMax
maxEvents       = FLOOR_COUNT × ENCOUNTER_COUNT × MAX_EVENTS_PER_ENCOUNTER
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `FLOOR_COUNT` | int | 15 | 系统 4 |
| `floor` | int | 1 – 15 | `progression` |
| `ROOM_COUNT × ROOM_S` | int | 2,200 | 系统 10 |
| `ENCOUNTER_COUNT` | int | 10 | 系统 10 |
| `TIMEOUT_SEC` | int | **注入参数**（MVP 默认 **60**；系统 6 的安全范围 20–120） | `SimTuning`（系统 6） |
| `MAX_EVENTS_PER_ENCOUNTER` | int | **3**（10 R4 每场 1 次 `drawEncounter` 的 `allocEvent` + 9 F3 每场 1 或 2 次掉落） | 系统 10 + 系统 9 |
| `floorTimeSecMax` | int | **60 s → 2,800；120 s → 3,400** | calculated |
| `maxSimSec` | int | **60 s → 42,000（11.67 h）；120 s → 51,000（14.17 h）** | calculated |
| `maxEvents` | int | 15 × 10 × 3 = **450** | calculated |

**Output Range:** 模拟秒数 ≤ `maxSimSec` ∈ [2,800, 51,000]（`floor = 1` 时取上限；`TIMEOUT_SEC = 60` 的 MVP 默认给出 42,000）；战斗/掉落的 `allocEvent` 次数 ≤ **450**/整局（旧文的 1,050 用了一个不存在的 `MAX_DROPS_PER_ENCOUNTER = 6`，且把「每次结算」当成了掉落件数的上界；9 F3 每场最多 2 件）。**宝箱的 `allocEvent` 另计，≤ `CHEST_CAP = 30`/缺席**（每箱一个），所以单次缺席的 `allocEvent` 总数 ≤ **480**。

> **`TIMEOUT_SEC` 是注入参数，不是硬编码的 60（2026-12-12 修正）。** 系统 6 标它是 data file、安全范围 20–120；`tMs ≤ timeoutMs` 恒成立，所以一次合法的数据编辑就能把单层推到 3,400 s、整局推到 **51,000 s（14.17 h）**。旧文的「42,000 是硬上界」在文档自己声明的安全范围里**不可满足**。公式保持不变，`42,000` 只作为「`TIMEOUT_SEC = 60` 时的值」陈述；AC29 断言**公式**而非常数。

**Example:** 从第 1 层开始、168 h 缺席 → `maxSimSec = 15 × 2,800 = 42,000`（`TIMEOUT_SEC = 60`）。**即使全超时，一次缺席也只跑 42,000 个模拟秒。** 剩下的 562,800 s 是死时间；其中**宝箱仍按 `2160` 边界累积，但因为有 `CHEST_CAP = 30` 的天花板，168 h 也只是排满 30 个箱**（尾巴段最多 30 次 `allocEvent`），不需要逐秒空转。

**Invariants:** 事件预算与缺席长度**正交**；`uint32` 回绕需要 `0xFFFFFFFF / 450 ≈ 9.5M` 次整局通关，不是本系统的风险。**推进原语的调用次数** ≤ 每层 30 次（20 房间 + 10 遭遇）× 15 层 = **450 次**（不是 42,000 次；R3 的逐秒检查不要求逐秒调解算器）。

> **这两个数字是同一个事实的两面。** 缺席的时钟很长（可达 604,800 s），但**可走的路很短**（`TIMEOUT_SEC = 60` 时最多 42,000 s）。所以本系统的性能形状是「一个 42,000 模拟秒的循环」，不是「一个 604,800 秒的循环」——**写错的实现会在 168 h 缺席时慢 14 倍，而且不会给出不同结果**（只会在 `floor-cap` 处空转到时间用完，或者提前 break）。

> **为什么这条值得一整条公式。** 索引把本系统标为 `L`「最难的一块」，最省事的实现是 `while (tick--)` 空转满缺席时长：168 h = 604,800 次。它**答案正确但慢 14 倍**，且不会被任何正确性测试抓到——只有这条上界能抓。

### F5 — 缺席摘要的聚合标量

The outcome-aggregate formula is defined as:

```
floorsAdvanced = endFloor − startFloor
# 两个 disjoint 的 item 流，各自进 13 的累加器（串接 remainder）
drops_i        = onCombatResult(...).drops           # 9 已过滤、已按 band 定价
filtered_i     = onCombatResult(...).filteredOut     # 9 未通过过滤的件数
n_i            = drops_i 中被 admit 判 rest 的件数（overflowed） + filtered_i   # 两者相加，一次调用（见注）
essenceGained  = Σ applyOverflow(essence, n_i, provenance).gained   # 逐次累加；acc 串接下一轮 remainder（X15）
bagDelta       = Σ admit(item).admitted              # 逐件累加（仅 drops_i）
overflowCount  = Σ admit(item).overflowed            # 逐件累加（仅 drops_i）
elapsedUsed    = 实际消耗的模拟秒（≤ elapsedSeconds）
```

**Variables:**

| Variable | Type | Range | Source |
|---|---|---|---|
| `startFloor` | int | 1 – 15 | `progression`（缺席前快照） |
| `endFloor` | int | `startFloor` – 15 | `progression`（缺席后） |
| `acc` | int | 0 – 199 | `essence.accumulator`（**逐次串接** `remainder`） |
| `drops_i` | int | 0 – 2 | 系统 9 F3（每场结算 1 或 2 件，未通过过滤者除外） |
| `filtered_i` | int | 0 – 2 | 系统 9 R8（过滤掉的件数，交给 13 按 0.005/件） |

**Output Range:** `floorsAdvanced ∈ [0, 14]`；`essenceGained ≥ 0`；`bagDelta ∈ [0, capacity − bagAtStart]`（**不是憋死的 60**：19 的 `admit` 在包满时拒收，所以本缺席进包量 ≤ 剩余格数）；`overflowCount ≥ 0`。

**Example:** 8 h 缺席，从第 1 层到第 13 层（完成 1–12 层）→ `floorsAdvanced = 12`；按 band 的 `dropMultiplier` 期望（band 0/1/2 = 1.0/1.25/1.5）：`5×10×1.0 + 5×10×1.25 + 2×10×1.5 = 50 + 62.5 + 30 = **142.5 件**`（不是旧文的 180——旧文把 `dropMultiplier` 当成了均值）。过滤按**各 band 自己的默认预设**（band 0 全通过；band 1/2 `minRarity: 1` = rare+），不是全文统一的 48%：band 0 过滤 0%（`common` 占 80% 但全通过）、band 1 过滤 `common` 的 50% = **31.25**、band 2 过滤 `common` 的 25% = **7.5** → 合计 **filteredOut ≈ 38.75**；`92.5 − 38.75 = 53.75` 通过 band 1/2 的过滤，加 band 0 的 50 件 → **进 `admit` ≈ 103.75 件**。旧文的「44 件 filtered、98 件 admit」把「全 band rare+ 的 48%」错记到 band 1/2 上（2026-12-12 复算）。
进包 ≤ 60 − `bagAtStart`，其余溢出（`bagAtStart = 0` 时溢出 ≈ 43.75）。**essenceGained 的期望不是 0**：`n = overflow + filtered ≈ 43.75 + 38.75 = 82.5`，而 `essence.accumulator` **持久且准均匀分布在 [0, 199]**，所以 `floor((acc + 82.5)/200) ≥ 1` 当且仅当 `acc ≥ 118` —— **约 41% 的 8 h 缺席会拿到 1 essence**；`bagAtStart = 40` 时 `n ≈ 122.5`（61%），`= 60` 时 `n ≈ 142.5`（71%）。旧文「累加器通常从 0 开始」是错的，**「通常拿不到」应读作「约六成拿不到」**（2026-12-12 修正）。

**Invariants:** `bagDelta + overflowCount` = 本缺席**进入 `admit` 的物品数**（= `Σ drops_i`），**不包括 `filteredOut`**；`bagDelta ≤ capacity − bagAtStart`；**`essenceGained` 由 13 的累加器决定，不由本系统估算**——本系统只把逐次返回值相加，不重算 `floor(n/200)`，**且必须把每轮的 `remainder` 串接进下一轮的 `acc`**。

> **`bagDelta` 与 `overflowCount` 之和是一个可验证的守恒量。** 系统 19 的 `admit` 必居其一（`admitted + overflowed = 1`，其 F1），所以本系统的两次累加**必须**等于 9 给出的 `drops` 件数。这是 AC20 的内容，也是本系统最容易写错的地方（漏调一次 `admit` 会让和小于掉落数，静默丢失物品）。

> > **一次掉落事件只调 `applyOverflow` 一次，`n` 是该事件的「进包溢出 + `filteredOut`」之和（C-4/C-5，2026-12-25）。** 旧稿的依赖表写「每次溢出 / 每次被过滤」= **两次调用**，与 F5 的合并式矛盾。因为累加器是 `floor((acc+n)/200)`、**路径相关**，把同一事件的件数拆成两次调用会得到不同的余数（例：acc=150、溢出 30、过滤 30 → 一次调用 `(210)→1 余 10`；两次调用 `(180)→0 余 180` 再 `(210)→1 余 10`，末态同为 10 但中间写盘点不同，且与在线逐秒路径不一致）。**统一为每事件一次**，在线循环遵守同一条。

**两条 essence 通道都在，别漏 `filteredOut`。** 9 的 R8 明文：被过滤掉的件数**不消失**，由**调用 `onCombatResult` 的一方**（18 或在线循环）按 0.005/件进 13 的累加器。旧文 F5 只累加了 `admit` 的溢出，**把 `filteredOut` 整条漏了**。现在把「进包溢出」与「过滤掉」两个 disjoint 的件数合并成 `n_i` 喂给 `applyOverflow`（X15），并串接 `remainder`——这是 AC22 重新验的内容。

> **缺席进包物品的 `provenance` 是 19 的职责，18 只把「整场缺席视为一个收尾会话」的通告交给 19。** 8 h 缺席进包的 60 件**必须是 `carriedOver`**（否则按 13 的 1.0/件手动拆，一次缺席白送约 60 essence，是设计被动速率的 ~17 倍）。18 自己不盖 `pickedAt`，但它**要求 19 在缺席期间盖收尾会话戳**（X10）。
>
> **「唯一的洞」这个说法在 2026-12-12 被推翻。** **更大会复发**的洞是 **21 打开的宝箱物品**：21 在**当前会话**里 `openChest → admit`，19 用 `currentSessionId` 盖戳 → `thisSession` → 1.0/件。清关后战斗掉落停止，但宝箱仍按 18 h 上限累积：**30 箱 ≈ 45 件 = 45 essence / 18.5 h**，对比被动 0.44/h，等于白送。修法见 **X19**（11 记 `createdAtSession`，21 传出处覆盖）。**X10 与 X19 是同一个 Pillar 6 洞的两条入口，必须一起堵。**

## Edge Cases

**E1 — `elapsedSeconds = 0`（同一秒内重开游戏）。**

零推进、零 tick。`AbsenceOutcome` 为 `{floorsAdvanced: 0, floor: 原层, roomsDone: 0, stopReason: <见下>, failedAxes: null, lossesAtStop: 原值, essenceGained: 0, bagDelta: 0, overflowCount: 0, elapsedUsed: 0}`。

**`stopReason` 在零推进时取什么，必须定死**：因为本系统**没有跑**，它不能凭空说「这次缺席因为 X 停了」。**注意：`elapsedSeconds = 0` 与「离线被关闭」是两件事**——后者调用方**不调** `simulate`（E16），前者**照常调用**且必须返回一个零推进的 outcome（AC27）。零推进时 `stopReason` **取输入 `state` 里 16 的派生值**（`stopReason(progression)`）——那是「当前状态为什么不能再走」，不是「这次缺席为什么停」；`elapsedUsed = 0` 是唯一确定的新字段。旧文写「原停法或 `'time-expired'`」，后一半是错的：零推进不是「时间用完」；`'time-expired'` 虽满足 `elapsedUsed = elapsedSeconds`（0 = 0），却把「没跑」误报成「跑完时间」。

**关键**：**不调 `resetAbsence`、不开箱**。若调了 `resetAbsence`，玩家反复重开游戏会把 `checksThisAbsence` 清零，等于**无限次 Boss 检验**——Pillar 5 的「5 次连败」会被绕开。判定条件：`elapsedSeconds > 0` 才进入缺席流程。

> **这是本系统最危险的一条边缘情况。** 它不产生错误答案，它产生**免费的重试**。系统 20（存档）与启动路径必须保证「同一秒内重开」不会调用 `resetAbsence`。

**E2 — 时间恰好在整层边界用尽。**

`remainingSec = 0` 且恰好在某层走完时耗尽 → `roomsDone = 0`（下一层的第 0 个房间），`floor` = 下一层，`stopReason = 'time-expired'`。

**为什么不报 `roomsDone = 20`**：那会说「上一层的房间走完了但层没完成」，而实际层已清、人已在下一层门口。**`floor` 已经前进了，`roomsDone` 必须归零**——两者不能同时表达「上一层完成」与「下一层未开始」。

**E3 — 时间在 Boss 检验前用尽。**

到达 Boss 层、房间走完（`roomsDone = 20`），但剩余时间不够走完最后一场遭遇 → 不调 `resolveBoss`，`stopReason = 'time-expired'`，`roomsDone = 20`，`floor` = Boss 层。

**下次缺席重跑这一层时从房间 0 开始**（R4：`roomsDone` 不持久化）。**玩家会在两次缺席里看到同一个 Boss 层两次**——这不是 bug，是「层是最小存档粒度」的代价。

**E4 — `submittedBuild = null` 到达 Boss 层。**

`stopReason = 'no-submitted-build'`，`resolveBoss` **不被调用**，`consecutiveBossLosses` **不变**（系统 8 E3 / 系统 15 E5 / 系统 16 R8）。

**这是新档的必经路径**，不是错误。

**E5 — 单场遭遇 `permastunned`（数据错误）。**

系统 6 的 `permastunned` 是**立即返回**的（不必等到超时才有结果），但 **`tMs = timeoutMs = 60 s`**（其 E6/AC44）——**该场仍是满超时的时间代价**，不是 0 s。本系统把它当作该场遭遇结束（`outcome = 'permastunned'`），**继续下一场**。

**掉落的处置**：系统 9 对 `permastunned` **不产出掉落**（其 R1 的判定表）。本系统不补发。系统 17 会把它报成错误而不是一场失败。

> **旧文说「该场 0 s」是错的**（2026-12-11 修正）。系统 6 的 E6 明写 `tMs = timeoutMs`；「立即返回」与「耗时为 0」是两件事。**F1 的下界 2,200 s 因此只在「所有遭遇都真正 0 ms」时成立**——而那在 6 的结算里不可能（最小也是 `1 ms → ceil = 1 s`）。所以 `floorTimeSec` 的下界实际是 `2,200 + 10×1 = 2,210`，不是 2,200；F1 的 Variables 与 Output Range 已于 2026-12-12 统一为 2,210，整局下界 33,150 s。

**E6 — `roomsDone` 与时间进度不一致。**

如 F1 第二行：10 场全超时，`remaining = 800 s` 但 `roomsDone = 6`。**`roomsDone` 只计行走，不计遭遇**（房间 6 的遭遇发生在 `roomsDone = 6` 之后）。21 若把它当进度条会显示「6/20 房间」而时间已用了 800 s——正确，但那 800 s 里大部分是遭遇时间。

**处置**：本系统如实报 `roomsDone`，**不修正**它。若 21 想要真进度，它得自己读 `elapsedUsed` 与层耗时——那是 21 的设计面，不是本系统撒谎的理由。

**E7 — 缺席期间宝箱队列达到 30 上限。**

系统 11 的 `queue` 封顶 30，**永不扣减**。本系统照常累积，**不压缩、不丢弃、不提前开**。

**为什么不在累积途中开箱以腾位**：那会让开箱的 `eventId` 与后续累积的 `eventId` 交错（R9）。**代价**：真正的数月缺席会停在 30 箱，之后的时间不再产箱——这是 11 的已有决定，不是本系统的。

**E8 — `cursor` 在缺席中达到 `0xFFFFFFFF`。**

系统 2 的 `allocEvent` 抛 `RangeError('rng-cursor-exhausted')`，**`cursor` 保持不变**。本系统**不捕获、不重试、不回绕**——异常直接冒泡到调用方（系统 20 的加载路径），缺席中止，存档保持缺席前状态。

**概率**：F4 的 `maxEvents = 450/整局` → 需要约 **950 万次整局通关**才会碰到。**但它必须被定义**，因为「回绕」是一个能被写出来的错误实现，而回绕会让世界随机流回到起点——所有已掉落的东西会重来一遍。

**E9 — 存档的 `floor` 已是 15 且 `cleared = true`。**

`canWalk` 恒假 → 零推进，`stopReason = 'floor-cap'`，`floorsAdvanced = 0`。**不报 `time-expired`**——通关状态压过时钟（F3 的优先级）。

**E10 — 缺席时 `floor > FLOOR_COUNT`（损坏存档）。**

系统 16 的 `canWalk` 对 `floor > 15` 返回 `false`（其 F3 的 `<=` 讨论明确保留这一项正是为了此情形）。**处置（2026-12-12 定稿）：不新增第七个 `stopReason` 值，而是抛具名错误**——照 E15 的先例：

```
售前校验（R1 入口）:
  if floor ∉ [1, FLOOR_COUNT] → throw RangeError('save-floor-out-of-range')
```

**为什么不是第七值**：`AbsenceOutcome.stopReason` 是**六值闭集**（R7），21 的 R4/E2 为六个值各配了一句话、并把第七值称为「不可能」；再引入 `'corrupt-save'` 会让 21 少一句话、AC19 失配，并在 registry 里多一个没人消费的枚举成员。损坏档**不是一次缺席的结局**——它是**入参不合法**，与 `elapsedSeconds < 0`（E15，抛 `TypeError`）同类。**20 的迁移链负责在 18 之前处理后**；18 的前置校验只兜底。

> **旧文写「`stopReason` 取 16 的值」会漏进 `'none'`**（16 的 F2 在损坏档返回 `'none'`，不是六值之一）。2026-12-12 的处置是**让 `'none'` 根本进不来**：前置抛错，而不是把它映射成第七值。AC33 按本条重写。

**E17 — 尾巴段在非 `canWalk` 停因下也必须执行（2026-12-12 新增）。**

旧文 R2 第 8 步写「循环因 `canWalk` 假而终止、但 `elapsedSeconds` 尚有剩余」，字面上只覆盖一种停因。实际上 `floor-cap`（已通关）、`no-submitted-build`（停在 Boss 前）、`time-expired`（时间恰好在最后一秒跨过宝箱边界）都会走到第 8 步，且**都必须补排宝箱**——否则一个已通关的 168 h 缺席既不走路也不攒箱，违反 11 的「不丢不扣」（概念 226/511）。**规则：只要 `elapsedSeconds > 0`，尾巴就跑；与停因无关。** 尾巴里没有战斗插入 cursor 序，所以可以批量（R2a 第 2 段）。

**E11 — 时间用尽正好在 Boss 判过的那一秒。**

`resolveBoss` 通过 → 16 推进到下一层 → 下一秒时间用完 → `stopReason = 'time-expired'`，`floor` = 新层，`roomsDone = 0`。

**不优先于 `time-expired`。** 只有通关（`floor-cap`）才压过时钟；「刚赢了一次 Boss」不是停法，它只是推进。

**E12 — 连败 5 次发生在多次缺席里，不是一次里。**

**一次缺席至多一次判败**（16 R3，用户裁定 2026-12-11 Q1），所以「一次缺席连败 5 次」**不可能发生**——旧文的标题是错的。真实形状是：**五次各自撞墙的缺席**，每次失败一次、`losses` 从 1 加到 5。第 5 次失败的那场缺席以 `stalled` 结束（`stalled` 在 F3 里高于 `time-expired`）；玩家看到「卡住了」。

**下一次（第 6 次）缺席**：`resetAbsence` 把 `checksThisAbsence` 归零，但 `consecutiveBossLosses` **不清零**（那是 16 的状态，只有打赢才清零）。所以**第 6 次缺席一开场就 `stalled`**，零推进、零判败——**此时 `failedAxes` 靠 16 的 `lastFailureAxes` 持久化摘要回答「为什么卡住」**（R7a / X9）。

> **这是 Pillar 2 的边界，也是它的诚实之处。** 「只在必须你出现的地方停」——停滞就是那个地方。系统 16 的 OQ1 已经算过这条；本系统只是执行它。**这也是为什么 R7a 需要 16 持久化上一次失败的轴：第 6 晚零判败，却仍要说得出「卡在哪条轴」。**

**E13 — 缺席时长超过一周。**

`elapsedSeconds` 若来自 `Date.now()` 差值，可能大得离谱（系统时钟跳变、离线数年）。**处置**：调用方（20）先钳到 `IDLE_GAIN_CAP_SEC = 21600`（6 h，D-3 的收益上界）；`MAX_ABSENCE_SEC = 604800` 只用于挡异常的时钟跳变。本系统按钳制后的值跑。

**为什么一周**：更长没有机制意义（F4 证明 11.67 h 后就是死时间），且能防「系统时钟跳到 2100 年」。**钳制是 20 的责任，本系统只声明所需上界。**

**E14 — 同一份存档被并发模拟两次（多标签页）。**

本系统是纯函数，两次调用互不影响内部——**但它们都会写 `state'`，后写的赢**。**处置**：本系统不做锁、不做版本检查；并发防护归系统 20（存档写入的单一仲裁者）。

> **不要在 18 里加锁。** 加了锁也只是把一个纯函数变成有状态的，而真正的仲裁点必须知道「哪份存档是新」——那是 20 的知识。

**E15 — `elapsedSeconds` 为负。**

**拒绝**：抛 `TypeError('absence-seconds-negative')`，不进入循环。`0` 合法（E1），负数没有任何语义。

**E16 — 玩家关闭了离线推进。**

若设置里关闭，本系统**不被调用**——**「关闭」是调用方的决定，不是 `simulate` 的参数**（用户裁定 2026-12-11 隐含）。启动路径在调用 `simulate` 之前先读设置；若关闭，它**根本不调** `simulate`，并**自己**对 21 传 `null`。21 显示「你不在的时候，路停着」。**这样 `simulate` 的签名保持无 `null` 返回**（R1），「关了」与「走了 0 秒」由**21 的入参**区分（`present(outcome | null, ...)`，21 R1 已接受 `null`）。

> **旧文写「本系统返回 `null`」是矛盾**：一个不被调用的函数不能「返回」任何东西。现改为调用方短路，`simulate` 的返回类型统一为 `{ state', outcome }`（R1），`null` 只出现在 **21 的入口**。**这同时修正了 registry 里 `| null` 的旧标注。**

## Dependencies

**本系统有 13 个上游依赖，是全部 22 个系统里最多的一个。** 这个数字本身就是它的风险：它正确，当且仅当 13 个上游都正确。C-3 之所以写死调用顺序，正是为了让这 13 个依赖有一个可验证的组合方式。

### 上游（硬，13 个 —— 全部已有 GDD）

| 系统 | 依赖类型 | 本系统用的接口 | 状态 |
|---|---|---|---|
| **2** counter-rng | **硬** | `allocEvent` / `hash32`（经 9/10/11 间接） | ✅ |
| **4** floor-and-boss-definitions | **硬** | `FLOOR_COUNT = 15`、`levelCap`、`EnemyRow` 数值（含 `xpReward`） | ✅ |
| **6** combat-resolution | **硬** | `resolveFloorCombat`（经 10）、`TIMEOUT_SEC`（**注入**，安全范围 20–120）、四值 `outcome` | ✅ |
| **7** xp-and-levels | **硬** | `grantXP(level, xp, unspentPoints, levelCap, gain)`；**仅 `win`/`retreat`**；**对 `gain ≥ 0` 可批**（F2） | ✅ |
| **8** equipment-and-statblock | **硬** | `submittedBuild`（只读）、`null` 语义 | ✅ |
| **9** loot-and-auto-pickup | **硬** | `onCombatResult(...)`、`dropCount -> 1|2`；**不可批** | ✅ |
| **10** auto-explore-and-encounters | **硬** | **`advanceOneSecond(floorInput)`（新增逐秒原语，X13）**、`ROOM_COUNT`/`ROOM_S`/`ENCOUNTER_COUNT` | ✅（原语 ❌ 未落） |
| **11** chest-system | **硬** | `scheduledChests(elapsedSec, alreadyHeld)` + **`accumulateChests(chests, cursor, dueCount)`（新增唯一写者，X14）**、`CHEST_INTERVAL_S = 2160`；**不调 `openChest`**（R9，归 21） | ✅（写者 ❌ 未落） |
| **13** essence-and-dismantle | **硬** | **`applyOverflow(essence, n, provenance) -> essence'`（新增唯一写者，X15）**；两条通道（溢出 + `filteredOut`） | ✅ 已落（N-5 写者 + C-4 承认 `filteredOut` 来源） |
| **15** boss-build-check | **硬** | `resolveBoss(build, bossDef)`（两参、无 rng；**经 10 调用**） | ✅ |
| **16** run-progression-stall-and-band-gate | **硬** | `resetAbsence` / `canWalk` / `walkStep` / `recordOfflineCheck` / `stopReason` / **`lastFailureAxes`（新增，见 X9；2026-12-12 改为 `DiagnosisScalar`）** | ✅（`lastFailureAxes` ❌ 未落） |
| **17** failure-diagnosis | **硬** | `diagnose(input)`；**入参 `BossDiagnosisInput` 由 10 带回**（X17）；**一次缺席至多一次**（R11） | ✅ |
| **19** bag-cap | **硬** | `admit(bag, item) -> {admitted, overflowed}`、`capacity = 60`、**缺席物品盖 `carriedOver` 戳** | ✅（戳的缺席语义 ❌ 未落，见 X10） |

### 下游（3 个 —— 全部未设计/待复核）

| 系统 | 依赖类型 | 它读本系统的什么 | 反向义务（本系统已承诺） |
|---|---|---|---|
| **21** return-summary-panel | **硬** | 整个 `AbsenceOutcome`（R7）；「离线关闭」时读 `null` 而非 outcome（E16） | 六值 `stopReason` 各配一句话（F3）；`roomsDone` 如实报（E6） |
| **22** debug-time-skip | **软** | `simulate()` 的 `diagnoses[]`（0–1 条完整 `Diagnosis`） | 时间跳过走**同一个** `simulate`，不另写一份 |
| **32** fastify-backend | **软** | 服务端重算缺席（概念 393） | 纯函数、无平台依赖 → 可在 Node 里跑（R10） |

### 本系统要求上游履行的义务（缺一即错）

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **16** | `resetAbsence(progression) -> progression'` 存在；`elapsedSeconds = 0` 时**不被调**；`recordOfflineCheck` 逐次调用（计数器可批、`floor`/`cleared` 不可批） | 第二次缺席立即 `check-budget`（16 的 AC31 / E1） |
| **16** | `canWalk` 对 `floor > 15` 返 `false`；18 在入口**抛 `RangeError('save-floor-out-of-range')`**（E10） | 损坏档漏进六值 union（AC33） |
| **16** | 新增 `progression.lastFailureAxes: DiagnosisScalar \| null`，`passed=false` 写入、`true` 清空（X9） | 第 6 晚零判败时 `failedAxes` 为空、或报不出缺口 |
| **10** | 新增 **`advanceOneSecond(floorInput)`** 逐秒原语；**在 Boss 层内部调 15，并把 `BossDiagnosisInput`（含 `BossOutcome`）与 `encounters[i].xpReward` 带回** | 逐秒循环不可组合；18 组不出诊断入参、`grantXP` 无 `gain`（X13/X17） |
| **9** | `allocEvent` 在内部推进 `cursor`，调用方不手写 `cursor + n` | 两条随机流，C-3 崩 |
| **9** | 对 `permastunned` 不产出掉落；`filteredOut` 如实返回给调用方 | 本系统无法补发；`filteredOut` 通道丢失（E5 / F5） |
| **11** | `eventId` 在**累积时**分配，不在开箱时；**`accumulateChests` 是唯一写者，只对增量写入、按时间序交错**（X14） | 开箱顺序影响产出（R9）；每秒重复累加（R2a） |
| **11** | **`Chest` 记 `createdAtSession`**，缺席产生的箱子按 `carriedOver` 计价（X19） | 清关后 30 箱白送约 45 essence/18.5 h（Pillar 6） |
| **11** | **Boss 箱 `pending` 需支持多面 Boss 通过的累积**（队列而非单槽） | 两次 Boss 通过会覆盖第一面（X11） |
| **2** | `allocEvent` 在 `0xFFFFFFFF` 具名拒绝且不推进 | 回绕 → 世界随机流重置（E8） |
| **8** | `submittedBuild = null` 时 15 不被调用 | 新档被记假败（E4） |
| **15** | `resolveBoss` 恰好两参、不读 rng | 墙与随机挂钩，Pillar 5 不可测 |
| **7** | `grantXP` 对 `gain ≥ 0` 无条件可批（F2 修正）；**18 只在 `win`/`retreat` 时调** | 批量与逐次不同等级；`timeout` 也发 XP 会开出刷层农场 |
| **13** | 新增 **`applyOverflow(essence, n, provenance)`** 唯一写者（X15） | 18 被迫写它不被允许写的 `essence.` |
| **19** | `admit` 对缺席进包物品盖 `carriedOver` 戳（见 X10） | 一次 8 h 缺席白送约 60 essence（Pillar 6 洞） |
| **6** | `TIMEOUT_SEC` **注入**且 `permastunned` 也是 `timeoutMs` | F4 公式取错上界；F1 下界改动（E5） |

### 本系统承诺给上游的（反向义务）

| 系统 | 本系统承诺 |
|---|---|
| **9 / 11 / 13** | 只按 C-3 顺序调它们，不重排、不批量、不跳过 |
| **16** | 缺席开始调一次 `resetAbsence`；`elapsedSeconds = 0` 时不调（E1） |
| **17** | 一次缺席至多一次判败 → 至多调一次 `diagnose`，与在线计数一致（R11） |
| **8** | 只读 `submittedBuild`，从不写 |
| **所有** | 不写任何存档字段（R1）；纯函数（R10）；**不逐 tick 克隆 `GameState`** |

### 已知的上游缺陷（本系统不能修，只能记录）

| ID | 缺陷 | 影响本系统吗 |
|---|---|---|
| 系统 8 的 **X2** | 信封 C-4 说 `submittedBuild` 由 8/12/14 共同决定，实际 8 只存装备部分 | 不影响——Boss 组装归 10，18 只消费结果 |
| 系统 16 的第 45 行 | `N = 3` 在 MVP 的 15 层里永不生效（OQ1） | 影响——E12 的「跨多次缺席连败」因此只在 `N=2` 下能被验证 |
| 系统 6 的 `COMPANION_DAMAGE` 占位 | 6 的 GDD 写 3，系统 14 的真实值是 10，让 6 的 AC24/AC25 失效（**无 `X5` 标号，旧文误引**） | **影响**——F1 的 `battle.tMs` 全来自 6，基准值变了 8 h 锚点会移动 |
| 系统 11 的 **Boss 箱单槽**（本会话发现，X11） | 8 h 缺席会通过 5/10 两面 Boss，`pending` 只有一个槽 | **影响**——第二次 Boss 箱覆盖第一次，`eventId` 已分配永不消费 |
| 系统 19 的 **缺席 provenance**（本会话发现，X10） | 缺席进包物品若盖 `thisSession`，按 1.0/件可拆，白送约 60 essence/次 | **影响**——Pillar 6 在离线路径上的唯一漏洞 |

## Tuning Knobs

**本系统只有两个真旋钮。** 这是刻意的：一个段驱动器若能调的东西多，它就不再是驱动器。

| 旋钮 | 值 | 归属 | 安全范围 | 调大 | 调小 |
|---|---|---|---|---|---|
| `IDLE_GAIN_CAP_SEC` | **21600**（6 h） | **系统 20**（D-3，2026-12-25） | 21600 固定到 Stage A 校准 | 等待开始买到强度，Pillar 6 失效 | 一次回归走不到 Boss 10，样本量掉回 1 |
| `TICK_GRANULARITY_SEC` | **1** | **本系统** | 固定 1，**不可调** | 宝箱边界漏计（R3） | 无 |
| `SimTuning.TIMEOUT_SEC` | **60**（README：安全范围 20–120） | **系统 6 拥有；18 注入** | 20 – 120 | 单层与整局上界抬高：F4 的 `maxSimSec` 由 42,000 升到 **51,000**（14.17 h）；**6 h 的 `IDLE_GAIN_CAP_SEC` 远小于两者，所以 D-3 之后 `time-expired` 几乎总在 6 h 触发** | 战斗过快，Boss 构筑检验失去区分度（6 的设计面） |

**为什么只有两个真旋钮**：缺席的「形状」全部由上游的常数决定——层耗时（10 的 `ROOM_COUNT`/`ROOM_S`）、Boss 次数（16 的 `MAX_BOSS_CHECKS_PER_ABSENCE`）、宝箱节奏（11 的 `CHEST_INTERVAL_S`）、掉落（9 的 `lootBand`）、XP（4 的 `levelCap`）。**本系统若自己带一个「缺席倍率」旋钮，它就成了第二个真相来源**，而 C-3 要的正是单一来源。

> **`TICK_GRANULARITY_SEC = 1` 被标为「不可调」是一个设计决定，不是一个默认值。** 它必须是 1，因为 11 的 `CHEST_INTERVAL_S = 2160` 只保证整秒边界；任何更粗的粒度都要在层与宝箱之间对账，而对账的缝就是漏箱的缝。

**不动的量**（它们看起来像旋钮，实际不是）：

| 量 | 值 | 为什么不是旋钮 |
|---|---|---|
| `FLOOR_COUNT` | 15 | 系统 4 的数据行数，不是本系统的 |
| `ROOM_COUNT` / `ROOM_S` / `ENCOUNTER_COUNT` | 20 / 110 / 10 | 系统 10 |
| `TIMEOUT_SEC` | 60（**注入**，见上表） | 系统 6 |
| `CHEST_INTERVAL_S` | 2160 | 系统 11 |
| `STALL_THRESHOLD` / `MAX_BOSS_CHECKS_PER_ABSENCE` | 5 / 3 | 系统 16 |
| `capacity` | 60 | 系统 19 |
| `OVERFLOW_BATCH` | 200 | 系统 13 |

## Visual/Audio Requirements

**本系统没有自己的视觉或音频。** 它是 `Persistence` 层的纯函数，没有屏、没有动画、没有声音。

**唯一的视觉接缝**：缺席结束到 21 打开之间的**那一帧**。若本系统要跑 42,000 次 tick，它在主线程上会阻塞——这是它唯一需要「视觉」的地方：一个**加载态**，由 21 或启动路径提供，不由本系统提供。

**本系统声明给 UI 的**：`simulate()` 的**最坏耗时**目标为桌面 < 100 ms（advisory，AC30）。**这个数字目前无 harness，标 unverified**（OQ4）：document 里同时存在 7.6 ms、< 100 ms、概念 200–800 ms 三个互斥估计；最大遗漏成本是 6 的 `events[]`（单场最多约 1,257 个对象 × 150 场 ≈ 188k）加词条派生，**现实桌面估计 20–50 ms、低端移动 60–250 ms**。若超标，UI 需要一个进度指示——但那是 21 的界面，不是本系统的资产，且 20 的同步 boot 路径上无法渲染它（X12）。

**配色 / 字号 / 音效**：无。见 art bible §2.3 状态 4（缺席中）——那个状态的呈现归 21。

## Game Feel

**`Category: Persistence` 的 Game Feel 是「不被察觉」，具体三条：**

1. **不可察觉的延迟。** 玩家点「继续」，缺席已在读档时算完。**不出现「正在模拟你的 8 小时…」的进度条**——若出现，说明它没在存档加载路径上跑完（见 UI Requirements）。
2. **数字必须自洽。** 面板说「12 层」，则 essence 增量、背包增量、失败的轴都必须与那 12 层一致。**任何一处对不上，玩家对整个离线的信任就没了**——而他无法自己验证，所以只能不信任。
3. **绝不出现「你不在时发生了什么」的过程动画。** 那会把一个基础设施变成一段过场，且它必然与真实模拟不一致（动画是近似的，模拟是精确的）。

**为什么 3 是硬规则**：Pillar 2 的幻想是「路自己走」，不是「看路走」。播放缺席过程会把「你不在时它在走」变成「你现在在看它走」——后者不是缺席，是一次不能操作的游戏。

## UI Requirements

**本系统不拥有任何 UI。** 它输出数据，21 渲染。

**但它对 UI 有一条硬约束**（写在下面，供 21 引用）：

| 约束 | 理由 |
|---|---|
| `AbsenceOutcome` 的所有字段必须**原样**显示，不得四舍五入成「大约」 | 数字自洽（Game Feel 2） |
| `stopReason` 六值各配**一句话**，不配图标/颜色 | 语义优先；颜色归 art bible §4.6 |
| `roomsDone` **不得**单独作为进度条 | E6：它只计行走不计遭遇 |
| `failedAxes` 为空时**不显示**「失败原因」区块 | 非 Boss 停法没有轴 |
| 缺席未被调用（`null`）时显示「路停着」，不是「走了 0 层」 | E16：两者必须可区分 |
| **必须显示「离开了 N 小时」**（由 `elapsedUsed` 换算），与 `stopReason` 同一行 | 2026-12-12：`elapsedUsed` 算了却从不显示，168 h 与 18 h 的 `stalled` 缺席渲染完全相同 |
| **`lossesAtStop > 0` 时，`boss-lost` 句读作「第 N/5 次」** | 五个同质早晨只是收据；玩家看不到连败倒计时（R7） |

**加载态**：若 `simulate()` 超过 100 ms，21 提供一个不阻塞的指示。本系统不提供。

## Cross-References

**X1 — 索引的 C-3 调用顺序没有 7 与 17 的位置；15 由 10 内部调用；11 按时间序并与战斗交错。**

索引写死 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`。本系统在它之上补三件事：

1. **17 在 15 之后、16 之前**：它读 `BossOutcome`，且结果要进 `recordOfflineCheck` 的记账。（一次缺席至多一次，R11。）
2. **7 在每场遭遇结束、9 之后**：它独立于 9/19（前者掉落，后者 XP），但必须在 9 之后，因为 9 推进 `cursor`、7 不碰。
3. **11 的宝箱按时间序、只对增量排定**（R2a）：`eventId` 从同一条 `cursor` 分配，所以宝箱与战斗的 cursor 交错必须按时间序——**它不能脱离循环一次性结算**（那会破坏 parity）。撞墙停住后在「尾巴」里批量补排（此时无战斗插入 cursor 序）。

**15 的调用归 10**（用户裁定 2026-12-11，Q3）：18 不自己调 `resolveBoss`，它消费 10 的 `FloorResult` 里带回的 `BossOutcome`。所以对本系统而言，一层的顺序是：

```
10[内含 15] → 17(仅判败) → 16(recordOfflineCheck) → 9 → 7 → 19，11 按时间序穿插
```

**建议的回填**：`systems-index.md` 的 C-3 段应加注「7 与 17 由 18 驱动；15 在 10 内部；11 按时间序与战斗交错（撞墙后补尾巴），位置见 offline-simulation.md 的 X1」。**未落地**。

**X2 — 概念第 588 行说面板给「essence、层数、失败的轴」，本系统的 `AbsenceOutcome` 多了四个字段。**

多了 `roomsDone`、`bagDelta`、`overflowCount`、`elapsedUsed`。**这不是矛盾**——概念给的是**最低要求**，本系统给的是**完整标量集**。但需确认 21 不会因此把它做成一个数据表（概念要的是三行摘要）。

**X3 — 系统 16 的 `'time-expired'` 归属，已在本 GDD 落地。**

16 的 R5 与 X5 说「`'time-expired'` 属于 18 的 outcome」。本系统 F3 已实现。**✅ 闭合，无需回填。**

**X4 — 系统 10 的 `roomsDone` 不持久化，本系统 R4 与 E3 依赖它。**

10 的 E8 / OQ5 说「层是最小存档粒度」。本系统因此在 E3 里接受「同一 Boss 层被跑两次」。**✅ 一致，无需回填。**

**X5 — 系统 17 的 `scalar` 类型本系统直接用，未重新定义。**

17 的 R2 定义 `Diagnosis` → `scalar`。本系统 R7 的 `failedAxes: DiagnosisScalar | null` 直接引用（**2026-12-12：裁剪版 `{axes, gap}` 已换为完整标量**）。**✅ 一致，但 17 的 `DiagnosisScalar`（与 `Unit`）必须在 17 的 GDD 里是公开导出的**——需在 17 的 registry 条目确认。

**X6 — 系统 8 的 X2（`submittedBuild` 归属）不影响本系统。**

18 不组装 `SubmittedBuild`（Q3：10 组装并调 15），所以它由谁组成不影响本系统。**✅ 无影响。**

**X7 — 系统 6 的 `COMPANION_DAMAGE` 占位（3 vs 14 的真实值 10）会移动本系统的锚点。**

F1 的 `battle.tMs` 全来自 6。**若 6 的基准值变了，8 h → 12 层这个锚点要重算。** 本 GDD 的锚点是在**当前 6 的实现**下算的。**记录，不回填**——它是 6 的缺陷。（**注意：6 里没有 `X5` 这个标号**，旧文误引成「系统 6 的 X5」，此处更正。）

**X8 — 系统 11 的 OQ5（条件性 `ilvl` 防御）与宝箱开箱数（其 OQ2）未决。**

**R9 改后本系统不再调 `openChest`**，所以箱内件数只影响 **21** 的显示与 F5 的 `bagDelta` 期望值，不影响本系统的结构。**记录，转给 21。**

**X9 — 系统 16 需新增 `progression.lastFailureAxes: DiagnosisScalar | null` 字段。**（2026-12-10 发现；**2026-12-12 类型修正：从 `Leg[]` 改为完整标量**）

用户裁定「16 持久化上次轴」。**16 的 GDD 未落此字段**，其 `progression` 片当前只有 `floor` / `consecutiveBossLosses` / `checksThisAbsence` / `cleared`。

**为什么是标量而不是 `Leg[]`**：只存轴时，第 6 晚 `stalled` 只能说出「卡在续航」，**说不出差多少**——而 21 的诊断行是「`✕` + 轴 + 差距」，缺了 `gap` 与 `unit` 就只能印半行（17 F4 的「缺口必须带 `unit`」）。存 `DiagnosisScalar` 让两条路径（本次判败 / 上次判败）产出同一形状。

**需回填的地方**：

| 位置 | 改动 |
|---|---|
| 16 的 `progression` 片定义 | 加 `lastFailureAxes: DiagnosisScalar \| null` |
| 16 的 `recordOfflineCheck` | `passed=false` 时写入（由调用方把 `diagnose` 的标量传入或由 16 调 17）；`passed=true` 时清空 |
| 16 的 Tuning Knobs / Dependencies | 声明它依赖 17 的 `DiagnosisScalar` 类型 |
| 系统 1 的迁移链 | 新增字段的默认值（旧档 → `null`） |

**本系统（18）只读该字段，不写。** 若 16 拒绝加，则本系统的 R7a 退化为「本次缺席无判败时 `failedAxes = null`」——E12 的第二次缺席会说「卡住了」而没有原因。

**X10 — 系统 19 必须把「缺席期间进包的物品」盖 `carriedOver` 戳。**（本会话发现，2026-12-11）

19 的 provenance 规则：`pickedAt == currentSessionId ? thisSession : carriedOver`，`thisSession` 是 **1.0 essence/件**，`carriedOver` 是 **0.005/件**。18 的缺席里进的 60 件若被盖成 `thisSession`，手动拆一次提 ≈ **60 essence**——而 F5 证明一次 8 h 缺席的**被动** essence 期望只有 **0.41 essence**（41% 概率拿 1）。这等于说「离线进包 = 免费 essence 农场」，Pillar 6（练不到答案）在离线路径上直接破。

**18 自己不写 `pickedAt`**（C-4：19 是 `bag` 的唯一写者）。但它**要求 19 在缺席路径上把「整个缺席」视为一个收尾会话**：缺席期间 `admit` 的物品全部盖 `carriedOver`，不盖 `thisSession`。**需回填**：19 的 R3/R5 + AC 加一条「缺席来源的物品 `provenance = carriedOver`」。

**X11 — 系统 11 的 Boss 箱只有一个 `pending` 槽，会覆盖。**（本会话发现，2026-12-11）

11 的 `Chest` 与 `pending: Chest | null` 只容**一个** Boss 箱。但一次 8 h 缺席会**通过 Boss 5 与 Boss 10 两面**，两次 `pending` 写入第二次覆盖第一次，且第一次的 `eventId` 已分配、永不消费——**静默丢一个 Boss 箱**，违反 Pillar 1（不丢不扣）。

**用户裁定（2026-12-11，Q2）：只在 18 记录为对 11 的阻塞缺陷，本 GDD 不改 11。** **需回填**：11 把 `pending` 扩为队列（或每次 Boss 通过立即 flush 进 `chests.queue`），并走系统 1 的迁移链。在此之前，18 的 AC 对「多面 Boss 通过」标注为 **BLOCKED on 11**。

**X12 — 系统 20 的同步启动路径与「加载态」冲突。**（performance-analyst 2026-12-11）

20 的 R13 规定 boot 顺序**同步**：`load → absent → simulate → present → world`。而 §Visual/Audio 又说「超过 100 ms 需要一个加载态由 21 提供」——**同步路径上没有任何一帧可以渲染它**。这是 18 与 20 的契约冲突，不是本系统能单独修的。**需回填**：20 决定「先 present 再异步补 world」或「接受一次更长的白屏」；18 只声明最坏耗时上界（AC30）。**记录，待垂直切片实测。**

**X13 — 系统 10 需新增逐秒推进原语 `advanceOneSecond`。**（full review systems-designer 2026-12-12）

R3 要求「一房间 = 110 tick」，但 10 只有 `stepFloor(input) -> FloorResult`，一次解整房间并返回耗时秒数，**没有逐秒入口**。两种字面实现都坏：每房间调 110 次 `stepFloor`（10 未定义、会重跑遭遇），或每房间调 1 次（逐秒循环是虚构的，**宝箱 2160 边界可能落在一次遭遇的多次 `allocEvent` 之间，cursor 序无法确定**）。

**需回填**：10 新增

```
advanceOneSecond(floorInput) -> {
  floorInput',            # 行走进度 / roomsDone / cursor
  events: CombatOutcome[], # 本秒若解算了一场遭遇，则这一条；否则空
  elapsedSec: int,        # 通常 1；遭遇结束时 = ceil(tMs/1000)
  blocked: boolean,       # Boss 判定为败
  bossDiagnosisInput: BossDiagnosisInput | null   # 见 X17
}
```

并写死「**宝箱边界落在遭遇内部时，在该遭遇首个 `allocEvent` 之前分配**」——在线循环与 18 必须同一规则（R2a）。**同时把 F4 的「迭代次数」改为「模拟秒数」**。

**X14 — 系统 11 需新增 `accumulateChests(chests, cursor, dueCount)` 作为唯一写者。**（lead-programmer 2026-12-12）

11 只有 `scheduledChests(...) -> int`（算应得箱数），**没有任何函数负责向 `chests.queue` 追加、分配 `eventId`、抽 `tier`**；而 AC36 禁止 18 写 `chests.`。宝箱累积因此**没有可指派的写者**。

**需回填**：11 新增

```
accumulateChests(chests, cursor, dueCount) -> { chests', cursor' }
```

在内部按序 `allocEvent`、`weightedPick` 档位、遵守 `CHEST_CAP − alreadyHeld`。18 每次跨边界调用一次，`dueCount = scheduledChests(t, alreadyHeld) − chestsScheduled`。**18 的 R2 第 1 步、Interactions、Dependencies、AC24/25 已同步改名**（`stepChests` 是幽灵符号，2026-12-12 删除）。

**X15 — 系统 13 需新增 `applyOverflow(essence, n, provenance) -> essence'` 作为唯一写者。**（lead-programmer 2026-12-12）

13 只导出纯函数 `overflowYield(acc, n) -> {essence, remainder}`，**没有返回新 `essence` 片的函数**；而 R1/AC36 禁止 18 写 `essence.`。18 因此**被迫写一个它不被允许写的字段**。

**需回填**：13 新增 `applyOverflow(essence, n, provenance) -> essence'`（内部 `value += e; accumulator = r`；`provenance` 决定费率）。这是 16 为 `floor` 加 `walkStep` 的同一先例。`overflowYield` 保持纯函数、可被 13 内部调用。

**X16 — 系统 21 需从 `present()` 的第三参数改读 `outcome.failedAxes`。**（game-designer + lead-programmer 2026-12-12）

21 R1 的签名是 `present(outcome, queue, diag: DiagnosisScalar | null)`，但**没有任何系统产出那个 `diag`**（18 只返回 outcome+diagnoses）。2026-12-12 的决定是**把标量直接放进 outcome**（R7 已是 `DiagnosisScalar`）。

**需回填**：21 R1 改为 `present(outcome: AbsenceOutcome | null, queue: Chest[])`，诊断行读 `outcome.failedAxes`；删掉第三个参数。同时 21 的 R4 句子表不受影响（六值不变）。

**X17 — 系统 10 需回传 `BossDiagnosisInput` 与 `xpReward`。**（lead-programmer 2026-12-12）

17 的 `BossDiagnosisInput` 需要 `{build: SubmittedBuild, bossDef, outcome: BossOutcome, tuning}` 四块；18 手上只有 `submittedBuild.block`，**组不出**。`grantXP` 也需要 `gain`，而 `CombatOutcome` 没有 `xpReward`。

**需回填**：10 在 `advanceOneSecond` 的返回里带上（X13）`bossDiagnosisInput`（10 已持有 build/bossDef），并在 `encounters[i]` 上带 `xpReward`（来自 4 的 `EnemyRow`）。18 只透传，不组装。

**X18 — 系统 20 需提供两件事：60 s 门槛已在，`session` 累计缺席秒不在。**（economy-designer + lead-programmer 2026-12-12）

20 R13 的 `absent > ABSENCE_THRESHOLD_SEC` 已是事实（18 的 E1 因此在生产路径上不会被触发；AC27 只经 22 抵达）。**缺的是 R2a 的箱起点**：`scheduledChests` 必须收**存档累计缺席秒**而非本次缺席的局部 `t`，否则两次 4 h = 12 箱、一次 8 h = 13 箱（短回归被惩罚，且与 AC4 的 parity 冲突）。

**需回填**：20 的 `session` 片记一个累计缺席秒（或让 18 的 `simulate` 收 `absentSecTotal` 参数），并在 20 R13 第 3 步传入。**18 不依赖 20**（索引禁止 20 ← 18），只声明此项入参契约。

**X19 — 系统 11 与 19：宝箱物品的出处必须按缺席计价。**（economy-designer 2026-12-12，用户裁定「宝箱按缺席出处计价」）

这是**比 X10 更大且会复发**的 Pillar 6 洞。21 在**当前会话**里 `openChest → admit`，19 用 `currentSessionId` 盖戳 → `thisSession` → 1.0/件。清关后战斗掉落停止，但宝箱仍按 18 h 上限累积：**30 箱 ≈ 45 件 = 45 essence / 18.5 h**（2.4/h，对比被动 0.44/h，5.5 倍），**无限期、零游玩、`cleared = true` 之后**。

**需回填**：11 的 `Chest` 记 `createdAtSession: int`（累积时的会话号）；21 开箱时把「这箱属于哪个会话」传给 19；19 的出处判定用 `chest.createdAtSession == currentSessionId ? thisSession : carriedOver`。**走系统 1 的迁移链**（旧档 `Chest` 无此字段 → `carriedOver`，fail-closed）。**在此之前，F5 的「essence ≈ 0.41」只对战斗掉落成立，不含宝箱**——这一点必须写进 AC 的 BLOCKED 标注。

## Acceptance Criteria

**58 条，分 11 组**（2026-12-12 由 52 增 6：AC1/9/13/24/25/29 修正 + 新增 AC53–58）。标注〔Unit〕的是纯函数测试（可离线、无 DOM），〔Integration〕的需要至少 6 与 16 的真实实现，〔Replay〕需要两次运行比对。〔Static〕是源码扫描（AC2/8/36–41/50），不运行游戏。〔Advisory〕是 AC30（性能），**不计入 MVP 通过率**。标 **BLOCKED** 的等上游回填后才能验证：AC1（在线循环）、AC47/49（X9）、AC51（X10）、AC52（X11）、AC56（X13）、AC57（X14）、AC58（X19）。

### Group A — 纯度与重放（本系统的核心）

1. **GIVEN** 同一 `(state, elapsedSeconds, tuning)`，**WHEN** 连续调用 `simulate` 两次，**THEN** 两次的 `state'`、`outcome` 与 `diagnoses` 深度相等（不依赖在线循环即可验证纯度这一半）。**与在线循环逐位相同**这一半单列 AC55。〔Unit〕〔Replay〕
2. **GIVEN** 系统 18 的完整实现，**WHEN** 静态检查其源码，**THEN** 不含 `Math.random`、`Date.now`、`performance.now`、`new Date`。〔Static〕
3. **GIVEN** 一次 8 h 缺席，**WHEN** 在 Node 与浏览器各跑一次，**THEN** `state'` 与 `outcome` 逐位相同（无平台依赖）。〔Unit〕
4. **GIVEN** 一次 6 h 缺席（`elapsedSeconds = 21600`，D-3 后的真实上界），**WHEN** 拆成两次 3 h 缺席（**拆点在 `CHEST_INTERVAL_S = 2160` 的整倍数上**，或调用方串接了未满箱的秒余（X18），且第一次**没有**耗尽 `checksThisAbsence`，且 `submittedBuild` 在两次之间不变）调用，**THEN** 最终 `floor`、`cleared`、`consecutiveBossLosses`、`rng.cursor` 与一次 6 h 相同。**`checksThisAbsence` 除外**（16 按缺席清零）。**两个不适用的边界**：(a) 第一次耗尽了 `checksThisAbsence`（OQ1）；(b) 拆点不在 2160 整倍数上且未串接箱余——`floor(10800/2160)` 两次 = 8 箱 vs 一次 6 h 的 10 箱，`cursor` 必然不等。**D-3 之后旧稿的「一次 8 h / 两次 4 h」不再成立**：20 把一次 8 h 钳到 6 h（模拟 21,600 s），两次 4 h 却各模拟 14,400 s（合计 28,800 s），世界时间不等，必然产出不同（AC55 的注记）。拆一半必须拆的是**钳制后的时长**。〔Integration〕〔Replay〕

### Group B — C-3 调用顺序

5. **GIVEN** 一次包含一次 Boss 判败的缺席，**WHEN** 记录全部函数调用序列，**THEN** 它匹配 `6 → 8 → 10[15] → 17 → 16 → 9 → 7 → 19` 的相对次序（同一层内），且 `resolveBoss` 由 10 触发、18 只消费结果。〔Integration〕
6. **GIVEN** 一次缺席（至多一次判败，16 R3），**WHEN** 检查 `diagnose` 的调用次数，**THEN** 等于判败次数（0 或 1），**不是** 3（旧文按「一次缺席 3 次判败」写，与 16 R3 冲突）。〔Integration〕
7. **GIVEN** 一场遭遇结束，**WHEN** 记录调用，**THEN** `onCombatResult` 在 `admit` 之前，`admit` 在 `applyOverflow` 之前。〔Integration〕
8. **GIVEN** 系统 18 的实现，**WHEN** 搜索 `cursor` 的赋值，**THEN** 无任何 `cursor + n` 形式的手写推进；全部经 `allocEvent`。〔Static〕

### Group C — 缺席锚点表（数值）

9. **GIVEN** `floor = 1`、`cleared = false`、`submittedBuild ≠ null`、`consecutiveBossLosses = 0`、`checksThisAbsence = 0`、背包空、`rng.cursor = 0`、20 s/场、`elapsedSeconds = 28800`（8 h），**WHEN** 模拟，**THEN** `floor = 13`、`floorsAdvanced = 12`、`stopReason = 'time-expired'`、`roomsDone = 0`、`failedAxes = null`、`lossesAtStop = 0`。〔Integration〕
10. **GIVEN** 同上但 `elapsedSeconds = 43200`（12 h），**WHEN** 模拟，**THEN** `floor = 15`、`cleared = true`、`stopReason = 'floor-cap'`。〔Integration〕
11. **GIVEN** 第 1 层、每场打满 `TIMEOUT_SEC = 60`、`elapsedSeconds = 28800`，**WHEN** 模拟，**THEN** `floor = 11`、`floorsAdvanced = 10`、**`roomsDone = 6`**、`stopReason = 'time-expired'`（F1 行 2：`roomTimeSec(6) = 780 ≤ 800 < 950`）。〔Integration〕
12. **GIVEN** 第 1 层、20 s/场、`elapsedSeconds = 29400`（8 h + 600 s），**WHEN** 模拟，**THEN** `floor = 13`、`roomsDone = 5`（`roomTimeSec(5) = 590 ≤ 600 < 700`）。〔Integration〕
13. **GIVEN** 第 1 层、`cleared = false`、**`submittedBuild ≠ null`**、20 s/场、8 h 缺席，**WHEN** 检查 Boss 检验次数（`resolveBoss` 被 10 调用的次数），**THEN** 恰为 **2**（Boss 5 与 Boss 10），且两面的 `BossOutcome.passed = true`。〔Integration〕

### Group D — 停机理由

14. **GIVEN** `submittedBuild = null` 且到达第 5 层，**WHEN** 模拟，**THEN** `stopReason = 'no-submitted-build'` 且 `resolveBoss` **零次调用**、`consecutiveBossLosses` 不变。〔Integration〕
15. **GIVEN** 第 5 连败且时间同时用完，**WHEN** 模拟，**THEN** `stopReason = 'stalled'`（不是 `'time-expired'`）。〔Unit〕
16. **GIVEN** `cleared = true` 存读档后再次缺席，**WHEN** 模拟，**THEN** `stopReason = 'floor-cap'`、`floorsAdvanced = 0`。〔Unit〕
17. **GIVEN** `MAX_BOSS_CHECKS_PER_ABSENCE` 注入为 **2**（非默认，16 的 Tuning Knob）、`submittedBuild ≠ null`、8 h 全胜，**WHEN** 模拟，**THEN** 赢下 Boss 10 后 `checksThisAbsence = 2` 且 `stopReason = 'check-budget'`、`floor = 11`。**在 `N = 3` 下本 AC 不可达**（R2 的 `resetAbsence` 归零；16 OQ1：MVP 只有 3 次检验且 `check-budget` 从不作为缺席结局），因此**不参与 MVP 门禁**，只在注入 `N = 2` 时执行。〔Unit〕
18. **GIVEN** Boss 判败且 `consecutiveBossLosses` 由 0 变 1，**WHEN** 模拟，**THEN** `stopReason = 'boss-lost'`。〔Unit〕
19. **GIVEN** 全部六值 `stopReason`，**WHEN** 检查优先级表（F3），**THEN** 每个值都在表中有一行且顺序与 F3 一致。〔Unit〕

### Group E — 背包与 essence 守恒

20. **GIVEN** 一次缺席产出 N 件 `drops`（经 9 过滤后、交给 `admit` 的），**WHEN** 模拟结束，**THEN** `outcome.bagDelta + outcome.overflowCount = N`（**不包括 `filteredOut`**，后者走 essence 通道，见 F5）。〔Integration〕
21. **GIVEN** `bagDelta`，**WHEN** 检查，**THEN** `bagDelta ≤ capacity − bagAtStart`（19 的 `capacity = 60`；旧文写死 `≤ 60` 在包已非空时是 vacuous 的）。〔Integration〕
22. **GIVEN** `essenceGained`，**WHEN** 与 13 的 `applyOverflow` 逐次累加结果（含 `remainder` 串接、含 `filteredOut` 的 0.005/件通道）比对，**THEN** 相等（本系统不重算 `floor(n/200)`）。〔Unit〕
23. **GIVEN** 一次缺席产出 0 件掉落，**WHEN** 模拟，**THEN** `bagDelta = 0`、`overflowCount = 0`、`essenceGained = 0`，且 `admit` 零次调用。〔Unit〕

### Group F — 宝箱

24. **GIVEN** `floor = 1`、`cleared = false`、`submittedBuild ≠ null`、`elapsedSeconds = 2160`（恰一箱，起点 `alreadyHeld = 0`），**WHEN** 模拟，**THEN** `scheduledChests(2160, 0) − chestsScheduled = 1`，恰 1 次 `accumulateChests` 调用、队列 +1、恰好分配 1 个 `eventId`（不逐 tick 重复累加），且 `openChest` **零次调用**（R9：开箱归 21）。〔Integration〕〔BLOCKED：X14〕
25. **GIVEN** 缺席期间累积 3 箱，**WHEN** 模拟结束，**THEN** `chests.queue.length` 增加 3、恰好分配 3 个 `eventId`（无重复累加），且 `openChest` **零次调用**。**若这次缺席在 Boss 判败后仍有剩余时长（队伍停住），宝箱仍按整段时长补排（尾巴）**（11 R1：队伍停住时箱子照累；E17：尾巴与停因无关）。〔Integration〕〔BLOCKED：X14〕
26. **GIVEN** 宝箱队列已达 30，**WHEN** 再模拟 100 箱时长，**THEN** 队列仍为 30、零次新 `eventId`，且 `elapsedUsed`、`floor`、`essenceGained`、`bagDelta`、`overflowCount` 与同输入的无箱基线逐字段相等。〔Integration〕

### Group G — 时钟与边界

27. **GIVEN** `elapsedSeconds = 0`，**WHEN** 模拟，**THEN** 零 tick、零推进、`outcome.elapsedUsed = 0`，且 `resetAbsence` **零次调用**（E1）。〔Unit〕
28. **GIVEN** `elapsedSeconds = -1`，**WHEN** 模拟，**THEN** 抛 `TypeError('absence-seconds-negative')`。〔Unit〕
29. **GIVEN** `elapsedSeconds = 604800`（**超出契约的防御性输入**：20 已钳到 21600，见 E13）、第 1 层，**WHEN** 模拟，**THEN** `elapsedUsed ≤ (FLOOR_COUNT − floor + 1) × (ROOM_COUNT×ROOM_S + ENCOUNTER_COUNT×TIMEOUT_SEC)`（F4 的**公式**，不随缺席时长增长）：`TIMEOUT_SEC = 60` → 42,000；`TIMEOUT_SEC = 120` → 51,000。**断言公式，不断言 42,000 这个常数**（2026-12-12 修正：`TIMEOUT_SEC` 是 data file，安全范围 20–120，42,000 只在 60 时成立）。〔Unit〕
30. **GIVEN** 168 h 缺席，**WHEN** 在**指定的目标硬件**上计时（桌面 Chrome 中端机：约 4 核 / 8 GB；低端 Android：约 2 核 / 3 GB），**THEN** `simulate` 在桌面 **< 100 ms**、低端移动 **< 450 ms** 内返回。**这是 advisory 性能目标，不是 offline 逻辑的通过门槛**；若低端超过 450 ms，由 20 的启动路径决定是否异步（X12）。**硬件型号必须写进测试记录**，否则 AC 不可复现。〔Advisory〕
31. **GIVEN** 每次缺席开始，**WHEN** 记录调用，**THEN** `resetAbsence` 恰被调用一次，且在第一个推进之前（`elapsedSeconds > 0` 时）。〔Integration〕

### Group H — 错误与损坏

32. **GIVEN** `rng.cursor` 使 `allocEvent` 抛 `RangeError('rng-cursor-exhausted')`，**WHEN** 模拟，**THEN** 异常冒泡，`cursor` 不变，不重试不回绕。〔Unit〕
33. **GIVEN** 存档 `floor = 16`（损坏），**WHEN** 调用 `simulate`，**THEN** 抛 `RangeError('save-floor-out-of-range')`，不返回 `outcome`，存档不被修改（E10）。`stopReason` 仍是**六值闭集**，不新增第七值。〔Unit〕
34. **GIVEN** 单场 `permastunned`，**WHEN** 模拟，**THEN** 该场消耗 **60 s**（`tMs = timeoutMs`，非 0 s）、继续下一场、`onCombatResult` 仍被调用（但不产出掉落）（E5）。〔Integration〕
35. **GIVEN** 离线推进被玩家关闭，**WHEN** 调用方**不调** `simulate`，**THEN** `simulate` 的返回类型始终是 `{state', outcome, diagnoses}`、**不可能是 `null`**（E16）。〔Unit〕**「21 显示路停着」归 21 自己的测试**（18 不渲染）。

### Group I — 不越权

36. **GIVEN** 系统 18 的源码，**WHEN** 搜索字段突变（`attempt.value =`、`.accumulator =`、`cursor++`、`cursor +=`），**THEN** 无任何一处；**唯一的写入形状是 `draft.<slice> = ownerFn(draft.<slice>, …)`**（把上游返回的新片整体赋回草稿，R10）。**旧的「无 `progression.` / `essence.` 直接写入」表述不可满足**——R10 的可变草稿必然整体赋值（2026-12-12 裁定，creative-director）。〔Static〕
37. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `consecutiveBossLosses`，**THEN** 无任何赋值，只读。〔Static〕
38. **GIVEN** 系统 18 的源码，**WHEN** 搜索赋值模式 `/\bpassed\s*=(?!=)/`，**THEN** 无匹配（读取与参数传递允许）；`passed` 只来自 10 带回的 `bossDiagnosisInput.outcome.passed`（X17）。〔Static〕
39. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `/(CORROSION|corros|ONSET)/i`，**THEN** 无匹配；且**断言 `advanceOneSecond` 的入参只含 `floorInput`（本层已用秒），18 无逐秒腐蚀算术**。**腐蚀归系统 10**（旧文 AC39 的「向 10 传 `CORROSION_ONSET_SEC` 常量」是错的，常量由 10 自己持有）。〔Static〕
40. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `Math.pow`/`Math.log`/`Math.sqrt`/`Math.exp`，**THEN** 无匹配。〔Static〕**「无浮点运算」单列为 AC40b〔Unit〕**：对每个数值出参断言 `Number.isInteger(...)`（grep 检测不了浮点，2026-12-12）。
41. **GIVEN** `simulate` 的返回值，**WHEN** 检查 `outcome` 的键集，**THEN** 恰为 R7 的 10 个字段（不含逐层记录、不含 `Diagnosis` 数组）；完整 `Diagnosis` 只在顶层 `diagnoses[]`（0–1 条）。〔Unit〕

### Group J — 诊断接缝

42. **GIVEN** 一次缺席（至多一次判败，16 R3），**WHEN** 检查 `outcome.failedAxes`，**THEN** 它等于那次判败的 `scalar`（不是「最后一次」——只有一次）。〔Integration〕
43. **GIVEN** 一次缺席零次判败且 `stopReason ≠ 'stalled'`，**WHEN** 检查 `outcome.failedAxes`，**THEN** 为 `null`；21 不显示失败原因区块。〔Unit〕
44. **GIVEN** 一次缺席的 `stopReason = 'boss-lost'`，**WHEN** 检查 `diagnose` 的入参，**THEN** 它是 10 的 `advanceOneSecond` 带回的 `bossDiagnosisInput`（含那一次 `BossOutcome`），不是别的层的。〔Integration〕〔BLOCKED：X17〕
45. **GIVEN** 一次缺席返回 `diagnoses`，**WHEN** 检查它，**THEN** 长度**至多 1**、若存在则是一次判败的完整 `Diagnosis`，且修改 `diagnoses` 内容**不影响** `outcome` 的任何字段。〔Unit〕
46. **GIVEN** 一次缺席的 `stopReason = 'time-expired'`，**WHEN** 检查 `outcome.failedAxes`，**THEN** 为 `null`（时间用完不是失败）。〔Integration〕
47. **GIVEN** `progression.lastFailureAxes` 非空且本次缺席零次判败、`stopReason = 'stalled'`，**WHEN** 检查 `outcome.failedAxes`，**THEN** 等于 `lastFailureAxes`（R7a）。〔Integration〕〔BLOCKED：X9〕
48. **GIVEN** 本次缺席有判败**且** `lastFailureAxes` 也非空，**WHEN** 检查 `outcome.failedAxes`，**THEN** 取**本次**的，不是持久化的。〔Unit〕
49. **GIVEN** 一次 `passed=true` 的 Boss 检验，**WHEN** 模拟结束，**THEN** `progression.lastFailureAxes` 被清空（由 16 执行，18 只读）。〔Integration〕〔BLOCKED：X9〕
50. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `/lastFailureAxes\s*=(?!=)/`，**THEN** 无匹配（读取与参数传递允许）；C-4：16 是 `progression` 唯一写者。〔Static〕

### Group K — 上游义务回归（跨系统；BLOCKED 直至回填）

51. **GIVEN** 一次缺席进包 n 件（`bagDelta` 件），**WHEN** 检查这些物品的 `pickedAt` 与 `provenance`，**THEN** 全部为 `carriedOver`（不是 `thisSession`），且手动拆一件只得 0.005 essence（19 的 X10 回填后）。**当前 BLOCKED：19 尚未落缺席 provenance。**〔Integration〕〔BLOCKED：X10〕
52. **GIVEN** 一次 8 h 缺席通过 Boss 5 与 Boss 10 两面，**WHEN** 缺席结束，**THEN** `chests` 里保留**两个** Boss 箱（不覆盖），且各自的 `eventId` 都被 21 消费一次。**当前 BLOCKED：11 的 `pending` 只有一个槽。**〔Integration〕〔BLOCKED：X11〕

53. **GIVEN** 存档 `submittedBuild = null`、`floor = 1`、`cleared = false`、`elapsedSeconds = 28800`（8 h），**WHEN** 模拟，**THEN** 队伍正常前进（`floor > 1`）、`stopReason ≠ 'no-submitted-build'`（未到 Boss 层），`consecutiveBossLosses` 不变。**这是 R5 守卫的反例**：旧伪代码会在第 1 tick 停住。〔Integration〕
54. **GIVEN** Boss 判败、`consecutiveBossLosses` 由 0 变 1（低于 `STALL_THRESHOLD`）、`elapsedSeconds` 仍有大量剩余，**WHEN** 模拟，**THEN** `resolveBoss` 只被调用**一次**、`elapsedUsed` 停在判败那一刻之前、`stopReason = 'boss-lost'`（`blockedThisAbsence` 生效）。**一次缺席至多一次判败**（R6/16 R3）。〔Unit〕
55. **GIVEN** 同一初始存档，**WHEN** 一次缺席（计入 `E = min(absent, 21600)` 秒）与在线循环推进**同样的 `E` 秒**（在线循环按 `advanceOneSecond` 逐秒驱动），**THEN** 两者的 `rng.cursor`、`floor`、`roomsDone`、`chests.queue.length`、`bag` 件数与 `essence` 逐字段相等。**宝箱边界落在遭遇内部的用例必须包含**（R2a 的分配规则）。**注意 D-3 的重划（2026-12-25）**：parity 的基准是**模拟的秒数 `E`**，不是墙钟缺席时长——离线 8 h 只模拟 6 h，所以它只能与**在线 6 h** 逐位相同，不能与在线 8 h 比。旧稿写「8 h vs 8 h」，在 D-3 之后不可满足。〔Replay〕〔BLOCKED：X13 / 在线循环尚无实现〕
56. **GIVEN** 一次缺席中某个 `2160` 边界落在某场遭遇的耗时内部，**WHEN** 模拟，**THEN** 该箱的 `accumulateChests` 调用序**早于**该遭遇的首个 `allocEvent`，且 `chests.queue` 里该箱的 `eventId` 小于该遭遇分配的 `eventId`。**边界若落在遭遇内部却在遭遇之后才排，本 AC 失败。**〔Unit〕〔BLOCKED：X13〕
57. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `chests.queue.push` / `chests.queue =` / `allocEvent` 的直接调用与 `essence.value` / `essence.accumulator` 的赋值，**THEN** 无匹配；所有宝箱与 essence 的写入都经过 `accumulateChests` / `applyOverflow` 的返回值。〔Static〕〔BLOCKED：X14 / X15〕
58. **GIVEN** 已 `cleared = true` 的存档、宝箱队列空、`elapsedSeconds = 2160`（恰一箱），**WHEN** 21 打开该箱并把物品 `admit` 进包，**THEN** 该物品的 `provenance = 'carriedOver'`（不是 `'thisSession'`），手动拆只得 0.005 essence（19 的 X10 + X19 回填后）。**当前 BLOCKED：11 的 `Chest` 无 `createdAtSession`。**〔Integration〕〔BLOCKED：X19〕

## Open Questions

**OQ1 — 分次缺席与一次缺席的等价性，AC4 声称成立但未验证。**

AC4 说「两次 3 h = 一次 6 h」（D-3 后；旧「两次 4 h = 一次 8 h」作废，因为 20 把一次 8 h 钳到 6 h）。但 `resetAbsence` 在第二次缺席开始时把 `checksThisAbsence = 0`（16 的 AC31）——所以两次 3 h 的缺席**多了一次检验预算**。若 6 h 里本来用完了 3 次检验，分次后会变成 6 次。

**这不是本系统能决定的**：它是「缺席边界由玩家会话定义」的直接后果。**处置建议**：AC4 应缩窄为「在 `checksThisAbsence` 未耗尽的前提下成立」。**待 16 的 OQ1 结论**（`N = 3` 在 MVP 无效）一起处理。

**阻塞？** 不阻塞实现，阻塞 AC4 的措辞。

**OQ2 — `roomsDone` 的语义在 21 手里可能被误用。**

E6 已记录：`roomsDone` 只计行走不计遭遇。若 21 把它做成进度条，玩家会看到「房间 6/20」但时间已用 800 s。

**本系统的立场**：如实报，不修正。**但如果 21 的 UX 让它必然被误用**，则本系统应额外报 `floorElapsedSec`（本层已用时间），让 21 能算真进度。**这是一个可选的字段扩展，等 21 设计时再定。**

**阻塞？** 不阻塞 18，阻塞 21 的进度表达。

**OQ3 — 已裁定（2026-12-10）：16 持久化 `lastFailureAxes`，本系统 R7a 读取。** 原问题「连败 5 次后第二晚立刻 `stalled` 却无原因可报」由 X9 回填。**16 的 GDD 尚未落此字段**——这是 X9，是本 GDD 唯一一条**要求另一个系统改存档结构**的缺陷。

**OQ4 — 42,000 个 tick 在主线程上真的够快吗？（2026-12-11 修正前提）**

AC30 要求桌面 < 100 ms / 低端移动 < 450 ms，这仍待实测。**但旧文的「9 百万步」估算是错的**：系统 6 的 F3 用**二分查找 O(log)** 求 `ttk`/`ttd`（`combat-resolution.md:336`），**不是逐毫秒步进**。所以 150 场遭遇的成本是 `150 × log(60000) ≈ 150 × 16` 次判定，不是 900 万步。

**真正的成本在别处**：若每次 tick **深拷贝** `GameState`，成本按克隆次数线性爆炸；持有本地草稿、返回时落成一次新对象则只需一次克隆。**这是 R10 的「纯 ≠ 逐 tick 克隆」约束的来源**，已写进 Detailed Design。

**四个性能数字互斥且没有一个有 harness（2026-12-12 更正）**：本文的 `~7.6 ms`、AC30 的 `< 100 ms`、`game-concept.md` 的 `200–800 ms`、系统 1 的「每步 `structuredClone` ~220 ms」——同一操作相差 900 倍。**最大遗漏成本是系统 6 的 `events[]`**（单场最多约 1,257 个对象 × 150 场 ≈ 188k）加词条派生。**现实桌面估计 20–50 ms、低端移动 60–250 ms**（在 450 ms 内、不在 100 ms 内）。**四个数字全部标 `unverified`，直到有 harness**；AC30 因此保持 advisory，且不应被当成验收常数。

**处置**：AC30 是 advisory（不阻塞 18 的逻辑），硬件型号必须写进测试记录。若低端超标，由 20 决定是否异步（X12）。

**阻塞？** 不阻塞设计；阻塞「是否需要异步」这一 20 的决定。

**OQ5 — `permastunned` 会让 F1 的 `Σ` 在极端层变成 2,200 s 吗？（2026-12-11 修正）**

**不会变成 2,200 s。** 系统 6 的 `permastunned` 返回 `tMs = timeoutMs = 60 s`（其 E6/AC44），不是 0。所以即使一层 10 场全 `permastunned`，该层耗时仍是 `2,200 + 10×60 = 2,800 s`（上界），不是下界。**旧文 OQ5 的「全部 permastunned → 2,200 s」推理建立在错误的 0 s 假设上**，已作废。F1 的 `Σ` 仍必要（它让 `floorTimeSec` 成为 `battles.tMs` 的函数），但下界是 `2,210 s`（每场至少 1 s），不是 2,200。

**无需动作。**

**OQ6 — `failedAxes` 只取一次判败，是否符合玩家期待？（2026-12-11 作废）**

**一次缺席至多一次判败**（16 R3，用户裁定 Q1），所以「两次判败原因不同」的情形**在本 MVP 里不可能出现**，本 OQ 作废。若 Alpha 的 100 层允许离线多次判败，再按 R11 的扩展语义重开这个问题。

**OQ7 — 宝箱物品的出处（X19）会改变「回来开箱」的手感，是一次设计取舍，不是纯修复。**

2026-12-12 裁定「宝箱按缺席出处计价」。它的后果需要被承认：**宝箱原本是「回来开箱」的奖励**，按 `carriedOver`（0.005/件）计价后，30 箱 ≈ 0.15 essence——从「白送 45」变成「几乎为零」。这是 Pillar 6 想要的方向，但它同时让**宝箱在 essence 经济里接近于零产出**，而宝箱的其它价值（装备、词条）不受影响。

**待验证**：若宝箱的装备价值本身足够，「0.15 essence」没有损失；若玩家抱怨「开箱没有 essence」，则说明宝箱的价值主张需要重新表述（归 11/21 的 UX，不归 18）。

**阻塞？** 不阻塞 18；在 X19 回填前，F5 的 essence 数字只对战斗掉落成立。

## 变更记录

**2026-12-12 评审后修订（`/design-review full`，NEEDS REVISION → 本次修订）。** 七位专家（systems-designer / game-designer / economy-designer / qa-lead / performance-analyst / lead-programmer + creative-director）。**用户裁定四项**：**Q1 系统 10 新增逐秒原语 `advanceOneSecond`**（在线与离线共享，parity 由同一个函数保证）；**Q2 `AbsenceOutcome.failedAxes` 直接是 17 的 `DiagnosisScalar`**（21 去掉 `present()` 的第三参数）；**Q3 宝箱物品按缺席出处计价**（11 记 `createdAtSession`，堵住比 X10 更大的 Pillar 6 洞）；**Q4 F4 公式化 `TIMEOUT_SEC`**（注入参数，42,000 / 51,000 双数值）。据此改了 13 项阻塞 + 13 项建议：

1. **R3 时钟原语**：`stepFloor` → 10 的 `advanceOneSecond`；写死「宝箱边界落在遭遇内部时，在该遭遇首个 `allocEvent` 之前分配」；F4/AC29 从「迭代次数」改为「模拟秒数」；推进原语调用次数上界 450（非 42,000）。**X13**。
2. **R6 终止状态机**：循环谓词补 `∧ NOT blockedThisAbsence`；R2 第 7 步判败即置位并 break；不变式加「一次缺席至多一次判败、`floor` 每条路径恰写一次」。AC54 新增。
3. **R5 Boss 层守卫**：`submittedBuild === null` **∧ 到达 Boss 层**；旧伪代码会让每个新档在第 1 tick 停住，8 h 被静默作废。AC53 新增。
4. **`floor` 双推进**：R2 第 5 步只在 `floorCleared ∧ NOT reachedBoss` 时调 `walkStep`；Boss 层由 `recordOfflineCheck` 推进。
5. **宝箱写入契约**：删幽灵符号 `stepChests`（11 只定义 `scheduledChests`），改为 `scheduledChests` + **`accumulateChests`（X14 新增唯一写者）**；R2 第 1 步 / Interactions / Dependencies / AC24/25 同步；R2a 第 1 段补「遭遇内部边界」规则。**尾巴无条件执行**（E17）。
6. **essence 写入契约**：`overflowYield` → **`applyOverflow`（X15 新增唯一写者）**；F5 同步。
7. **诊断接缝**：R7 的 `failedAxes` 改为 `DiagnosisScalar | null`（补 `axis`/`unit`/`lossesAtStop`）；X9 的 `lastFailureAxes` 从 `Leg[]` 改为标量；**X17**（10 回传 `BossDiagnosisInput` 与 `xpReward`）；**X16**（21 读 `outcome.failedAxes`）。`diagnoses[]` 成为 `simulate` 的独立返回值（AC45 同步）。
8. **XP 接缝**：`grantXP` **仅 `win`/`retreat`**，`gain` 来自 10 的 `encounters[i].xpReward`。
9. **F5 数值复算**：过滤按各 band 自己的预设重算（**38.75 过滤 / 103.75 admit / n ≈ 82.5**，非旧文 44/98/82）；**「essence 期望 ≈ 0.41」**（累加器持久且准均匀，非「通常从 0 开始」）；`bagDelta`/`overflowCount` 明确「仅战斗掉落，不含宝箱」。
10. **F1 边界**：单层下界 **2,210**、`roomTimeSec` 上界 **2,740**、整局 **33,150 – 42,000**（非 2,200/2,800/33,000）。
11. **F4 公式化**：`TIMEOUT_SEC` 改注入参数（安全范围 20–120），上界给 42,000 / 51,000 两值；`MAX_EVENTS_PER_ENCOUNTER` 归因改为「10 R4 + 9 F3」；AC29 断言公式。
12. **AC 修复**：AC1 去掉内嵌的 parity 半（转 AC55）；AC4 补「拆点在 2160 整倍数上，或串接箱余」两个不适用边界；AC9 的 `clear 状态` 改为具体前置；AC13 补 `submittedBuild ≠ null`；AC17 改为注入 `N = 2` 才可执行（`N = 3` 下不可达）；AC24/25/26 补符号与断言；AC33 由「七值之一」改为**抛 `RangeError`**（不新增第七值，E10）；AC35/41 改〔Unit〕；AC36 改为「唯一写入形状是 `draft.<slice> = ownerFn(...)`」（creative-director 裁定：旧表述不可满足）；AC38/39/40/50 的 grep 改为可执行的正则，浮点单列 AC40b；**新增 AC53–58**（R5 守卫 / 单次判败 / 在线 parity / 遭遇内部箱边界 / 不越权 grep / 宝箱出处）。计数 **52 → 58**。
13. **经济裁决**：**X19**（宝箱按缺席出处计价；30 箱 ≈ 45 essence/18.5 h，比 X10 更大且会复发，推翻 X10 的「唯一洞」说法）；**X18**（20 提供累计缺席秒作为箱起点，否则两次 4 h = 12 箱 ≠ 一次 8 h 的 13 箱）；`elapsedUsed` 与 `lossesAtStop` 进 UI 表格。

**对外义务（本次新增/修改，本文件未改）**：10 加 `advanceOneSecond` 与 `encounters[i].xpReward`、`bossDiagnosisInput`（X13/X17）；11 加 `accumulateChests` 与 `Chest.createdAtSession`（X14/X19）；13 加 `applyOverflow`（X15）；21 去掉 `present()` 第三参数（X16）；20 提供累计缺席秒（X18）；16 的 `lastFailureAxes` 改类型（X9）。

**仍未解决（记录，待后续）**：`systems-index.md` 第 18 行陈旧（「50 ACs」「roomsDone 7」「12 upstreams」→ 实际 58 / 6 / 13）；registry 的 `simulate` notes「Returns null」与 `absenceOutcome` 的 `elapsedSeconds` 字段名需重生成；OQ4（四个互斥的性能数字，无 harness）。

**2026-12-10 创建。** 本 GDD 由 `/design-system offline-simulation` 逐节撰写。已有的四个决定来自用户在 Phase 2 的裁定：逐整秒 tick、半层报 `roomsDone`、17 每次都调但 outcome 只带最后一次、宝箱结束时自动开。

**已复算的字面量**：8 h → 第 13 层（12 层）；12 h → `floor-cap`；60 s/场 → 第 11 层、`roomsDone = 6`（2026-12-11 由 7 修正，计入房间遭遇）；42,000 tick 上界；`maxEvents = 450`（2026-12-11 由 1,050 修正）。全部在 Python 中验证，不来自估计。

**2026-12-11 评审后修订（`/design-review full`，MAJOR REVISION NEEDED → 本次修订）。** 用户裁定三件事：**Q1 对齐 16——一次缺席至多一次判败**；**Q2 Boss 箱单槽只记为对 11 的阻塞缺陷，不改 11**；**Q3 由 10 在 `stepFloor` 内调 15，18 只消费结果**。据此改了 14 项阻塞 + 5 项建议：

1. **失败次数**：R7/R7a/R11 改为单次判败；E12 改为「跨多次缺席」；AC5/6/42/44/45 重写；删 OQ6。概念「N 次连续通过的检验预算」与「判败次数」是两个轴。
2. **Player Fantasy**：改为「模式化早上」双情形——配装没解开墙时在第 5 层停（Pillar 2 本来如此），五晚后 `stalled` 是承诺而非失败。
3. **宝箱**：改为**按时间序、只对增量排定、撞墙后补尾巴**（R2a/R9）——既修掉逐 tick 双计，又保住 cursor 序与 parity；AC24/25 同步。
4. **F5 经济**：用 `dropCount` 1–2 期望重建（8 h ≈ 142.5 件，非 180）；补 `filteredOut → 13` 通道； `bagDelta + overflowCount = drops.length`，不含 filtered；`bagDelta ≤ capacity − bagAtStart`；`remainder` 串接。
5. **Boss 箱**：新增 X11（8 h 通过两面 Boss 会覆盖单槽），只记录为对 11 的缺陷。
6. **provenance**：新增 X10（缺席进包必须 `carriedOver`，否则白送约 60 essence）；记为对 19 的义务。
7. **F4**：`MAX_DROPS_PER_ENCOUNTER` 定义 ⇒ `MAX_EVENTS_PER_ENCOUNTER = 3`，上界 450（非 1,050）。
8. **F2**：删错误反例；`grantXP` 对 `gain ≥ 0` **无条件可批**（旧反例算错一步）。
9. **grantXP 签名**：统一为 7 的 `grantXP(level, xp, unspentPoints, levelCap, gain)`。
10. **F1**：定义 `roomsDone` 的遭遇会计方式（按 10 的状态表）；行 2 `roomsDone = 6`（非 7）；行 4 = 5；删不可能的 `roomsDone = 20`。
11. **`permastunned`**：统一为 60 s（E5/AC34），非 0 s；OQ5 作废。
12. **接口契约**：`simulate` 返回 `{state', outcome}`（`null` 只在 21 入口，E16）；`resetAbsence(progression)`；`recordOfflineCheck` 逐次、仅计数器可批；F3 改为「字段 + 本缺席 `blocked`」可计算；`diagnose` 入参从 `FloorResult` 构造；与 10 调 15（Q3）一致。
13. **AC 缺陷**：AC1 加在线 parity（BLOCKED，在线循环未实现）；AC16 加 `not cleared`；AC33 处理 `'none'`；AC39 去掉 18 传 `CORROSION`（归 10）；AC30 改 advisory、点名硬件；计数 50→52（新增 51/52 覆盖 X10/X11）、11 组、依赖 12→13；〔Static〕标注。
14. **纯/性能**：R10 明写「单一返回态、绝不逐 tick 克隆」；X12 记录 20 的同步 boot 与加载态冲突。
15. 建议项：AC9–13 冻结 tMs 档案、3 处上游义务补测、F3 与 16 优先级差异说明、registry 陈旧条目（见下）。

**对外义务（本文件未改，已记录）**：16 加 `lastFailureAxes`（X9）；19 缺席物品盖 `carriedOver`（X10）；11 Boss 箱改队列（X11）；20 解决同步 boot vs 加载态（X12）；`systems-index.md` C-3 补注 7/17/15/11 位置（X1）；registry 的 `simulate` 返回类型与 `onCombatResult` 陈旧条目需重生成。

**发现的设计缺陷**：X9 / OQ3（第二次 `stalled` 缺席无 `failedAxes` 可报）。**已记录，待用户裁定。**
