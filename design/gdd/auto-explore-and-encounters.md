# Auto-Explore and Encounters

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-04
> **Last Verified**: 2026-12-04
> **Creative Director Review (CD-GDD-ALIGN)**: **APPROVE 2026-12-04** — Phase 5 run in-session. Each pillar is served by a rule, not only by fantasy text: Pillar 2 by F1's 40 min/floor (the mechanism behind "2–3 boss checks per absence") and R5's "only Boss blocks"; Pillar 6 by the fact that this system grants no strength itself and its 10-encounter anchor is what lets `level_cap` fire at all; Pillar 4 by E1 (a defence-stacked build slows the floor toward the 48-minute ceiling, so "turtle up" has a real cost). Anti-pillars hold: R3 forbids constructing enemy rows; stance and equip choices stay in systems 14/8, and AC24 asserts system 10 does not return a stance.
> **Implements Pillar**: Pillar 2「路自己会走」（首要）——本系统是离线推进的节奏来源；Pillar 6「练不到答案」——每层 10 场战斗是「再挂一天」不产生新强度的速率基点

## Summary

本系统把一层拆成 20 个房间和 10 场遭遇，让时钟自动走完它们，并实现三条地形危害。它是「路自己会走」在时间维度上的执行者：一层约 40 分钟，所以一次 6 小时缺席（D-3 的 `IDLE_GAIN_CAP_SEC`）恰好跨过 9 层、2 面墙，不多不少。它也是系统 7 的等级上限能被玩家看到的速率前提——每层 10 场遭遇决定了每级要打多少场。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions`（4）、`counter-rng`（2）

## Overview

此系统把一层拆成 **20 个房间**和 **10 场遭遇**，并让时钟自动走完它们。它是「路自己会走」这条 Pillar 在**时间维度**上的唯一执行者：没有它，离线模拟无从推进；有了它，一次 6 小时的缺席恰好跨越 9 层、2 面墙（到第 10 层），这正是 Pillar 2 + D-3 的缺席契约所要求的。

它有三个不可交换的职责：

1. **层的解剖。** 房间数与每房间行走时长决定一层要多久走完。锚点 **20 房 × 110 s + 10 遭遇 × 20 s = 40.0 分钟/层**。这个数不是品味，是从 Pillar 2 反推的：缺席只能推进 2–3 次 Boss 检验，Boss 在 5/10/15 层，所以一次缺席（D-3 钳到 6 h）必须落在 10 层附近、2 面墙，即每层 **≤ 48 分钟**。**行走本身已占 36.7 分钟**，所以可行区间是 **36.7–48 分钟**（不是 32–48——低于 36.7 在本锚点下不可能达到），对应每场战斗平均 **0–68 秒**。
2. **遭遇的抽取。** 每场遭遇用系统 2 的计数器 RNG 决定排哪套阵容（`slot` × `family`），由 `encounterWeights` 加权。抽取只选**该层 `enemies[]` 里已有的一行**，绝不生成新敌人数值。
3. **地形危害的执行。** 系统 4 只声明「哪层带哪条 hazard」；本系统是**唯一**实现规则的地方——band 1 的狭窄（同一时刻只有一个随从姿态生效）、band 2 的腐蚀（`CORROSION_ONSET_SEC = 20` 秒后护甲减伤减半）。离线与在线调用同一个函数。

**它明确不拥有**：敌人数值（→ 4）、战斗结算（→ 6）、掉落（→ 9）、宝箱触发（→ 11）、楼层推进与停滞探测（→ 16）、`levelCap` 怎么长（→ 7）、随从姿态怎么选（→ 14）。

**两个必须承认的连带后果。**

- 锚点 A 给出每层约 **1.1 个宝箱**（40 min ÷ 36 min/chest），所以一次 6 小时缺席约 **10 个箱**。**`CHEST_CAP = 30` 在 D-3 之后不可达**（需 18 h，但缺席被钳到 6 h）——它是结构性上界，不是会被触及的饱和点。本系统只负责不破坏「按时间累积」这条。
- 锚点 A 的 10 场遭遇让 **`level_cap` 的校准有了明确数值**：band 0 从 1 级到 20 级需累计 7,600 XP，若希望正常通关一个 band 时等级落在上限的 80%，则每层需 1,216 XP，即每场遭遇平均 **122 XP**。这个数**归系统 4 的 `EnemyRow.xpReward`**，本系统只把它写成约束（见 §Formulas 与 §Open Questions）。若 `xpReward` 按系统 7 的「40 XP = 一级」字面取 40，band 0 只能到上限的 26%，撞顶永不发生——那正是系统 7 的首要风险。

## Player Fantasy

**定位 `[C] 两者兼有`**。`Category: Gameplay`，按 `/design-system` 路由表走 **Level/world systems** 行：主 `game-designer`，辅 `level-designer`（空间）、`world-builder`（lore）。已过 `creative-director` 镜片。

**幻想一句话**：**「它一直在走。我回来时，它已经站到了走不下去的地方。」**

**玩家时刻**：离开 8 小时（D-3 只计入 6）。回来打开游戏，队伍停在第 10 层，背包多了约一批东西（过滤后约 40 件进包，其余溢出），经验条涨了一截，宝箱 **10** 个。玩家没有看到任何一场战斗发生——他看到的是一段**已经走完的路**。真正属于他的动作只有一个：判断这 6 小时走出的东西够不够，然后决定改不改配装。

**为什么锚在「走」而不是「打」**：本作的战斗是自动的，也可以离线结算；如果幻想写成「打得很爽」，那就把用户拉回了手动战斗，与 Anti-pillar「无实时操作技能轴」冲突。**「走」是唯一一个既属于离线、又属于玩家掌控的动词**——玩家决定路线（哪层）、节奏（回来多频繁）、以及什么时候停在墙前。

**三个锚点的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「它打得很好看」 | ❌ | 战斗是表现层，不是技能轴；本系统不拥有战斗表现 |
| **「它一直在走，停在墙前」** | ✅ **主锚点** | 唯一同时属于离线模拟与玩家判断的动词 |
| 「这里的地形在惩罚我堆的东西」 | ✅ 次锚点 | 三条 hazard 是 Pillar 4「每个选择都有代价」在环境层的声音 |

**幻想对设计的要求**：

| 要求 | 落点 |
|---|---|
| 走的节奏必须**可预测** | F1：40.0 分钟/层是确定的，不是随机的 |
| 停下的地方必须是**墙**，不是「累了」 | R5：只有 Boss 检验会阻塞；其余延后处理 |
| 地形危害必须**改变配装判断**，不是装饰 | R7：狭窄与腐蚀各削掉一个轴，且离线与在线同一条规则 |
| 离线与在线必须**走同一条路** | C-3：同一个 `stepFloor()`，同一个调用顺序 |

**这个幻想不承诺什么**：它**不**承诺「走得越久越强」。Pillar 6 明令：在卡住的层，走多久边际强度都为零。本系统保证的是一段**可读的进度**，不是一段可兑换的强度。

**镜片点（level-designer / ai-programmer）**：level-designer 指出，「20 个房间」如果全是同一种房间，玩家第 3 层就会停止阅读它——所以 `corridorRoomPermille` 必须真的改变房间的**类型比例**，而不只改变房间的**数量**。ai-programmer 指出，`encounterWeights` 必须能表达「这一层偏重某一 slot」，否则 band 2 的 `flank`（唯一带来袭破甲的敌人）在加权后可能被稀释到读不出来。

## Detailed Design

### Core Rules

**R1 — 一层 = 20 个房间 + 10 场遭遇，房间与遭遇交错排列。**
`ROOM_COUNT = 20`、`ENCOUNTER_COUNT = 10`。房间行走 `ROOM_S = 110`（秒）。遭遇在房间序列中**均匀插入**（第 2、4、6…20 个房间各一场），不是打完 20 个房间再连打 10 场。

**R2 — 层的总时长 = 行走 + 战斗，两者都是整数秒。**

```
T_floor = ROOM_COUNT × ROOM_S + Σ ceil(battle_i.tMs / 1000)
```

每场战斗的 `tMs` 由系统 6 的 `resolveFloorCombat` 返回，**向上取整到秒**后累加。1313 ms 这样的周期若不整秒化，10 场之后会累积出十几秒误差，而离线就可能走不到 Boss（系统 4 R12 与概念第 378 行的数据编排规则）。

> **本系统的可控边界。** 本系统决定房间数与遭遇数，**不能**决定每场战斗多久——那由系统 4 的敌人数值与系统 5 的玩家输出共同决定。所以 `T_floor` 是一个**联合约束**：行走 **36.7 min 是下限**（任何战斗时长都只会加在这之上），40.0 min 对应平均 **20 s/场**，48 min 的 Pillar 2 上限在平均 **68 s/场**时触破。见 §Formulas F1。

**R3 — 遭遇抽取只从本层 `enemies[]` 里选，不生成新数值。**

```
drawEncounter(h, floor) -> EnemyRow
  w = floor.encounterWeights          # int[]，与 floor.enemies[] 同长、同序
  i = weightedPick(h, w)
  return floor.enemies[i]
```

**绝不允许**本系统构造一个 `EnemyRow`——敌人数值全部来自系统 4 的行。抽取只决定「这一层这几次遭遇，排的是哪一种敌人」。

> **为什么不用 `rangeDraw`。** `rangeDraw(h, 0, len−1)` 是等概率；而 `encounterWeights` 的存在就是为了让「这一层偏重某一 `slot`」能被表达。系统 2 的 `weightedPick(h, weights)` 正是为此提供的，且系统 9 已在用它选稀有度——两处用同一个函数，离线重放的顺序才只有一处可错。

**R4 — 每场遭遇恰好推进一次 `allocEvent`。**

```
eventId = allocEvent(cursor)                    # 一场遭遇一个事件序号
h       = nextUint32(seed, ENCOUNTER, eventId, 0)
enemy   = drawEncounter(h, floor)
```

与系统 9「每次掉落一个事件」同构。`index` 只用 0——一场遭遇只需一个样本。**绝不**在同一场遭遇里再抽一次（那会让「打了几场」与「cursor 前进几格」脱钩，破坏 C-3 的重放）。

**R5 — 只有 Boss 检验会阻塞推进。**

层内：房间走完、遭遇打完、`outcome` 为任意四值，都**继续**推进。到 Boss 层：调用系统 15；`pass` → 进入下一层，`fail` → 停在本层。**连败计数归系统 16**，本系统不持有它。

> **`timeout` 与 `retreat` 不清层。** 它们让队伍留在本层**重试同一场遭遇**，但不阻塞同层内的推进——否则一次撤退就会让 8 小时缺席停在第 3 个房间。这与系统 6 的四值 `outcome` 一致：四值区分的是**为什么结束**，不是**推进是否继续**。

**R6 — `hazard` 在本系统实现，且只有一份实现。**

| hazard | 本系统做什么 | 不做什么 |
|---|---|---|
| `none` | 无操作 | — |
| `narrow` | 每场遭遇开始时，向系统 14 声明「本场只有 1 个姿态生效」 | **不选择**生效哪一个——那是系统 14 的判断面 |
| `corrosion` | 把 `corrosionOnsetSec = CORROSION_ONSET_SEC` 传给系统 6 的 `resolveFloorCombat` | **不实现**减半公式——系统 6 的 R9 已实现，本系统只传常量 |

**离线与在线调用同一个 `stepFloor`，不各写一份。** 这条是 C-3 的直接要求：若 18 自己实现腐蚀，8 小时缺席与 8 小时观看会得出不同结果。

**R7 — `corridorRoomPermille` 改变房间类型比例，不改变数量。**

`corridorRoomPermille ∈ [0, 1000]` 是**走廊房间**占 20 个房间的比例（千分比）。它不改变 `ROOM_COUNT`，只改变 `rooms.types` 的分布，再由系统 24/23 投影成光池间距。

**R8 — `rooms` 是 20 个房间的抽象描述，不是坐标。**

```
rooms = { count: 20, types: int[20] }   # types[i] ∈ {0 = room, 1 = corridor}
```

`count` 必须等于 `ROOM_COUNT`；`types` 由 `corridorRoomPermille` 决定：恰好 `round(corridorRoomPermille × 20 / 1000)` 个 1，其余为 0。**不出现像素值，不出现光池坐标**——投影归系统 24。房间类型的**排列**由层号确定性导出（同一层永远同一种排列），不由 RNG 决定，否则每次读档走廊位置都会变。

**R9 — 本系统无内部状态，是纯函数。**

```
stepFloor(input: FloorInput) -> FloorResult
```

`FloorInput` 携带：当前层、`cursor`、**已折好的 `player`**（即系统 8 `compose` 输出的 `block.flat` + `PEN_permille`）、`StanceModifiers`、已完成房间数。`FloorResult` 返回：新 `cursor`、各场 `CombatOutcome`、本层是否清掉、是否到达 Boss、耗时秒数。**没有 `Math.random`，没有 `Date.now`**——时钟由调用方（18 或在线循环）持有。

```ts
interface FloorInput {
  floor: int;
  cursor: uint32;
  player: { POW, SPD, VIT, HP, RES, PEN: int };   // = block.flat 五项 + PEN_permille
  stance: StanceModifiers;                        // 系统 14 的四个乘子
  roomsDone: int;                                 // 0..20
}
```

> **N-3/C-2：旧稿把这一项写成「玩家 `StatBlock`」，那是喂不进 `CombatInput` 的。** 系统 6 的 `CombatInput.player` 要五个整数 + `PEN` 在**顶层**，而 `StatBlock` 是 `{flat:{...}, PEN_permille}` —— 直接传会形状不符，掏字段传就绕过了本系统的类型。现在本系统明确接收**已折好的顶层五属性**（与 15 读的是同一份 `StatBlock` 的两个字段），并**把 `stance` 一并带进 `resolveFloorCombat`**（R2b 的 `companion.stance`）。本系统仍不做属性合成 —— 它只把系统 8 的输出摆到系统 6 要的形状上。

**R10 — `advanceOneSecond` 是逐秒推进原语，也是系统 15 的唯一调用点（N-5）。**

```ts
advanceOneSecond(input: FloorInput) -> AdvanceResult

interface AdvanceResult {
  input:        FloorInput;        // 推进后的 input（roomsDone 或 cursor 已变）
  events:       CombatEvent[];     // 本秒内解算出的战斗事件；无遭遇则空数组
  elapsedSec:   int;               // ≥ 1；一场遭遇为 ceil(tMs/1000)，一次行走为 1
  blocked:      boolean;           // 本秒内到达 Boss 且判定为 fail
  bossDiagnosis: BossDiagnosisInput | null;  // 仅在发生 Boss 结算时非 null
}
```

**这是系统 18 的离线循环与在线循环共用的同一个原语。** 它把「行走一秒」与「解算一整个遭遇」统一成一次调用：行走时 `elapsedSec = 1`、`events` 为空；遭遇时 `elapsedSec = ceil(tMs/1000)`、`events` 是那场战斗的时间线。

> **为什么这个函数必须在本系统而不是 18（N-5 的裁定依据）。** 18 是**段驱动器**，不是决策器——它不组装 `SubmittedBuild`、不调 `resolveBoss`、不拥有楼层推进规则。若 18 自己做这些，离线和在线会各写一份「什么时候算遭遇、什么时候算 Boss」，而这正是 C-3「一个规范调用顺序」要防的事。`advanceOneSecond` 把「本层推进一秒」的全部规则收在系统 10 里，18 只负责喂秒数。
>
> **旧稿没有这个函数。** 18 的调用链写了 `advanceOneSecond`（`offline-simulation.md:99-100,151`），本系统却只有 `stepFloor`——**调用方看见的接口不存在**。现在补上，并让 `stepFloor` 成为「反复调 `advanceOneSecond` 直到本层结束」的便利包装（保留它是为了离线一次跑完整层时不必手写循环）。

### States and Transitions

**本系统不持有跨调用状态。** 唯一的「状态」是调用方传入的「已完成房间数」（`roomsDone ∈ [0, 20]`），它让一次 `stepFloor` 可以从任意房间续跑——这是离线分段推进所必需的。

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| `roomsDone = n < 20` | 走到第 n+1 个房间（行走 `ROOM_S`） | `roomsDone = n+1` | 耗时 +110 s；若该房间有遭遇则进入下面的遭遇表 |
| 房间带遭遇 | 抽取 → `resolveFloorCombat` | `roomsDone` 不变 | 耗时 +`ceil(tMs/1000)`；`cursor + 1`；四值 `outcome` 之一，**均继续** |
| `roomsDone = 20`，本层无 Boss | 层走完 | `cleared = true` | 调用方进入下一层 |
| `roomsDone = 20`，本层有 Boss | 调用系统 15 | `pass` → `cleared = true`；`fail` → `blocked = true` | 本系统只报「卡住了」，**不记连败**（→ 16） |
| `blocked = true` | 提交新配装（→ 8） | 重新调用 `stepFloor` | 从 Boss 检验重新开始，房间不重走 |

> **`roomsDone` 是 `progression` 片的一部分吗？** **不是。** 本系统不拥有任何存档字段：离线一次跑完一层，`roomsDone` 只在 `FloorInput` 里活一瞬；在线循环把它放在内存里，读档时从 `floor` 重新开始（层是最小存档粒度）。这是有意的最小化——若「走到第 13 个房间」也要持久化，一次返回就要多一个迁移维度。

### Interactions with Other Systems

**上游（2 个，都有 GDD）**：

| 系统 | 提供 | 本系统如何使用 |
|---|---|---|
| **2** counter-rng | `allocEvent`、`nextUint32`、`weightedPick`；`RNG_DOMAIN.ENCOUNTER = 2` | R3/R4 的每场遭遇一次抽取 |
| **4** floor-and-boss-definitions | `rooms`、`corridorRoomPermille`、`encounterWeights`、`enemies[]`、`hazard`、`bossId` | R1/R7/R8 的层解剖；R3 的抽取源；R6 的危害声明 |

**同时调用（不是依赖，是同一 tick 内的顺序伙伴）**：

| 系统 | 关系 |
|---|---|
| **6** combat-resolution | 本系统调 `resolveFloorCombat`；**6 不反向依赖 10**。顺序固定为 `6 → 8 → 10 → …`（C-3） |
| **14** companion-and-stances | 本系统向它声明 `narrow`。**14 已设计（W-5）并裁定：任何时刻都只生效一个姿态，所以 `narrow` 退化为恒真，本系统不需要 `getActiveStance` 这类选择接口**——它只是把 `hazard` 传进 `advanceOneSecond`，姿态由玩家设定、不由本系统选。旧稿的 `getActiveStance(hazard, stances)` 已撤销 |
| **15** boss-build-check | 本系统在 Boss 层调用它；15 尚未设计，接口为暂定：`resolveBoss(build, bossDef)` |

**下游（4 个，全部未有 GDD）**：

| 系统 | 它读什么 |
|---|---|
| **11** chest-system | 层的房间/遭遇节奏（宝箱在房间之间累积） |
| **16** run-progression-stall-and-band-gate | `blocked` 信号；本系统报「卡住」，16 记连败并判定停滞 |
| **18** offline-simulation | `stepFloor` 可重放 |
| **23/24** lantern-rendering / isometric-scene | `rooms.types`、`corridorRoomPermille` |

**本系统向他们承诺的**：

1. 每场遭遇恰好推进 `cursor` **1** 次（`allocEvent` 一次，`index = 0`）
2. `drawEncounter` 只返回 `floor.enemies[]` 中的一行，永不构造新行
3. `stepFloor` 是纯函数：无 `Math.random`、无 `Date.now`
4. 所有时长是整数秒
5. `hazard` 的实现只有一份，离线与在线调用同一个 `stepFloor`

## Formulas

### F1 — 一层耗时

The `floorTimeSec` formula is defined as:

```
floorTimeSec(floor, battles) = ROOM_COUNT × ROOM_S + Σ_{i=1..ENCOUNTER_COUNT} ceil(battles[i].tMs / 1000)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `ROOM_COUNT` | int | 20 | constant（本系统） | 每层房间数 |
| `ROOM_S` | int | 110 | constant（本系统） | 每个房间行走秒数 |
| `ENCOUNTER_COUNT` | int | 10 | constant（本系统） | 每层遭遇数 |
| `battles[i].tMs` | int | ≥ 0 | 系统 6 `resolveFloorCombat` | 第 i 场战斗的实际毫秒时长 |

**Output Range:** 最小值 `20 × 110 = 2,200 s = 36.7 min`（所有战斗 0 ms，不可能）；典型 40.0 min（平均 20 s/场）；Pillar 2 上限对应的最大值 **48.0 min**（平均 68 s/场）。
**Example:** 战斗毫秒 `[12500, 9800, 13000, 11500, 12000, 10400, 9900, 13100, 12700, 11300]` → 逐场 ceil 后 `[13,10,13,12,12,11,10,14,13,12]` 秒，合计 120 s → `2200 + 120 = 2320 s = 38.7 min`。

**边界:**

| 输入 | 结果 |
|---|---|
| 所有战斗 `tMs = 0` | `2,200 s`（只走不打的层） |
| 平均 `tMs = 20,000` | `2,400 s = 40.0 min`（锚点） |
| 平均 `tMs = 68,000` | `2,880 s = 48.0 min` → **Pillar 2 上限** |
| 平均 `tMs > 68,000` | **越过 Pillar 2 上限**：6 小时缺席推不到第 10 层（称 9 层需 ≤ 2400 s/层） |

**不变量:** `floorTimeSec` 是整数秒；`ROOM_COUNT × ROOM_S` 与每个 `ceil(tMs/1000)` 都是整数。

> **为什么 `ceil` 而不是 `round`。** 系统 4 R12 要求「走一个房间／杀一只怪／过一层／开一个箱」各自是整秒，否则误差逐怪累积。`ceil` 是**保守**方向：它让离线比在线慢一点点，而不是快——离线跑得比在线快会让「8 小时缺席」推进得比 8 小时观看更远，那正是 C-3 要防的分叉方向。

### F2 — 行走占比与可控度

The `walkShare` formula is defined as:

```
walkShare = (ROOM_COUNT × ROOM_S) / floorTimeSec
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `ROOM_COUNT × ROOM_S` | int | 2,200 s（固定） | constant | 行走总时长 |
| `floorTimeSec` | int | 2,200 … 2,880 s | F1 | 层总时长 |

**Output Range:** 76.4%（48 min 时）到 100%（战斗为零时）。典型 91.7%（40 min 时）。
**Example:** 40.0 min → `2200 / 2400 = 91.7%`。

**边界:**

| 输入 | 结果 |
|---|---|
| 战斗极快（平均 10 s） | 层 38.3 min → `2200 / 2300 = 95.7%`——**行走主导**，层时长几乎由本系统钉死 |
| 战斗极慢（平均 68 s） | 层 48.0 min → `2200 / 2880 = 76.4%`——战斗开始主导，但行走仍占四分之三 |

> **这个比例是本系统最重要的一条自证。** 它说明「层多久走完」**主要由本系统控制**，而不是主要由战斗控制——所以 Pillar 2 的节奏可以靠调 `ROOM_S` 与 `ROOM_COUNT` 校准，不必去动敌人数值。反过来说，如果哪天 `walkShare` 掉到 50% 以下，就说明战斗已经压过了节奏，那时该调的是系统 4 的 `hp`，不是 `ROOM_S`。

### F3 — 遭遇抽取

The `drawEncounter` formula is defined as:

```
drawEncounter(h, floor) = floor.enemies[ weightedPick(h, floor.encounterWeights) ]
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | uint32 | 0 … 2³²−1 | 系统 2 `nextUint32(seed, ENCOUNTER, eventId, 0)` | 一场遭遇一个样本 |
| `floor.enemies` | `EnemyRow[]` | 2–3 行 | 系统 4 | 本层可排的遭遇种类 |
| `floor.encounterWeights` | int[] | 与 `enemies[]` **同长同序**，每项 ≥ 1，和 ≤ 2³²−1 | 系统 4 | 每行的抽取权重 |

**Output Range:** `floor.enemies[]` 中的一行，概率 `weights[i] / Σweights`。
**Example:** `enemies = [brute, stalker, swarm]`、`weights = [5, 3, 2]` → brute 50%、stalker 30%、swarm 20%。

**边界:**

| 输入 | 结果 |
|---|---|
| `weights` 全 0 | **加载期拒绝**（系统 4 已有此规则，第 449 行） |
| `weights.length ≠ enemies.length` | **加载期拒绝**（本系统新增） |
| 单项权重为 0 | **拒绝**——`weightedPick` 的 F4a 规定每项 ≥ 1（与系统 9 的 D2 同源） |
| `weights` 含负数或非整数 | 拒绝（`weightedPick` 的 F4a） |

**不变量:** 返回值恒为 `floor.enemies[]` 的成员；绝不构造新行。

### F4 — 走廊房间数

The `corridorCount` formula is defined as:

```
corridorCount(floor) = round(floor.corridorRoomPermille × ROOM_COUNT / 1000)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `corridorRoomPermille` | int | 0 … 1000 | 系统 4（本系统定义语义） | 走廊房间的千分比 |
| `ROOM_COUNT` | int | 20 | constant | 每层房间数 |

**Output Range:** 0（纯房间层）到 20（纯走廊层）。
**Example:** `permille = 500` → 10 个走廊房间、10 个房间。

**边界:**

| 输入 | 结果 |
|---|---|
| `0` | 全房间（0 个走廊） |
| `250` | 5 个走廊 |
| `500` | 10 个走廊 |
| `1000` | 全走廊（20 个） |
| `< 0` 或 `> 1000` | 加载期拒绝 |
| 非整数 | 加载期拒绝 |

**不变量:** `corridorCount ∈ [0, 20]`；`round` 是半上取整（`Math.floor(x + 0.5)`），与系统 4 F4 的取整口径一致。


## Edge Cases

### E1 — 战斗时长越过 Pillar 2 上限

**若玩家输出过低**（例如全堆 VIT），每场战斗可能远超 68 s。若平均 120 s，则层耗时 `2200 + 1200 = 3400 s = 56.7 min`，8 小时只能推进 8.5 层——**推不到第 10 层**。

**处置**：**不夹紧战斗时长**。战斗多慢是系统 6 的结算结果，本系统不能替它截断。后果是「堆防御拖慢推进」变成一条**策略代价**——这正是 Pillar 4 要的情境性取舍。但如果 Stage A 实测发现玩家普遍拖到推不动，那该调的是系统 4 的 `hp`，不是本系统的 `ROOM_S`。

> **这条是本系统唯一会「怪别人」的地方。** 层时长由本系统与系统 6/4 共同决定，本系统只能保证行走那 36.7 分钟是确定的。

### E2 — `encounterWeights` 让某 `slot` 的权重为 0

**若某层把 `flank` 的权重设为 0**：band 2 的来袭破甲在这一层**完全消失**——因为只有 `flank` 的 `incomingPEN` 非零。

**处置**：**加载期拒绝**（本系统比系统 4 更严）。系统 4 第 451 行只说「允许但警告」，本系统把它们升级为**拒绝**，理由：删掉一个 `slot` 等于删掉一条机制，而机制消失是静默的——玩家只会觉得这一层「怪打人不疼」，不会知道是数据删掉了机制。

> **与系统 4 的差异要写明。** 系统 4 的警告是为「数据作者可能想实验」留的余地；本系统是**消费者**，消费到的数据少一条机制就是一条机制。若系统 4 不同意，应在本系统落笔时协商，而不是让两层各持一个口径。

### E3 — 一层只有 2 行 `enemies[]`，但要抽 10 场

**若 `enemies = [brute, swarm]`、`weights = [7, 3]`**：10 场遭遇里大约 7 场 brute、3 场 swarm。**没有「至少各出现一次」的保证**——10 场全靠概率。

**处置**：**接受**。加「保底各出现一次」会让抽取依赖历史（`encounterWeights` 之外多一个状态），而状态会破坏重放的纯粹性。若某层必须保证出现某敌人，那应该改**权重的悬殊度**，不是加保底。

### E4 — `rooms.count` 与 `ROOM_COUNT` 不一致

**若某层数据写 `rooms.count = 24`**：**加载期拒绝**，具名报错。

**处置**：本系统的 `ROOM_COUNT` 是**全局常量**（20），不是每层可变量。若将来要分层改变，那是把 `rooms.count` 提升为每层字段——那是一次结构调整，不是调参。

### E5 — 离线一次跑完 15 层

**若系统 18 重放 8 小时**：约 12 层 × 10 场 = 120 次 `resolveFloorCombat` + 120 次 `allocEvent`。

**要求**：`stepFloor` 必须能在**常数内存**内重复调用——不累积事件列表，不缓存已完成的战斗结果。每次调用返回本轮摘要，调用方（18）决定是否保留。

### E6 — 在 Boss 层 `fail` 后再次推进

**若队伍在第 5 层 Boss 失败**：`blocked = true`，本系统返回「卡住」。**下一次调用仍是同一层的 Boss 检验**，房间不重走。

**处置**：本系统**不记忆连败次数**——每次失败都返回 `blocked`，由系统 16 累加。若 16 计数到 5 并判定停滞，那是 16 的决定，本系统只提供一个纯函数的 `blocked` 信号。

> **这与 Pillar 2 的「5 连败停止」同构**：停止是 16 的职责，本系统只是「把队伍带到墙前」的那段路。

### E7 — `corridorRoomPermille` 为 0 或 1000

**若 `permille = 0`**：20 个房间全是房间，无走廊。**若 `permille = 1000`**：全是走廊。

**处置**：两者**均合法**。它们都是极端但可读的层设计（纯房间层 = 连续遭遇；纯走廊层 = 长距离无遭遇）。本系统不警告——与 E5（降级装备）同一条原则：数据作者有权表达极端。

### E8 — `stepFloor` 在房间中途被中断

**若在线循环在走完第 13 个房间时玩家关闭游戏**：`roomsDone = 13` 只在内存里，**不持久化**。下次读档从第 12 层重新开始。

**处置**：**接受**。层是最小存档粒度；若「走到第 13 个房间」也要持久化，一次回归就要多一个迁移维度。代价是：在线玩家中途退出会重走本层——但离线玩家本来就不会中途退出（他们一次跑完 8 小时）。

> **这条只影响在线，不影响离线。** 离线是分段推进，`roomsDone` 在单次调用内走完；在线是实时推进，中途退出是玩家的选择。

## Dependencies

**上游（2 个，都有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **2** counter-rng | **硬** | `allocEvent`、`nextUint32`、`weightedPick`；`RNG_DOMAIN.ENCOUNTER = 2` | ✅ 系统 2 第 191 / 508 行已列本系统 |
| **4** floor-and-boss-definitions | **硬** | `rooms`、`corridorRoomPermille`、`encounterWeights`、`enemies[]`、`hazard`、`bossId` | ✅ 系统 4 第 480 行已列本系统 |

**下游（4 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **11** chest-system | **硬** | 层的房间/遭遇节奏 |
| **16** run-progression-stall-and-band-gate | **硬** | `blocked` 信号 |
| **18** offline-simulation | **硬** | `stepFloor` 可重放 |
| **23/24** lantern-rendering / isometric-scene | **软** | `rooms.types`、`corridorRoomPermille` |

**同时调用（非依赖）**：

| 系统 | 接口 | 状态 |
|---|---|---|
| **6** combat-resolution | `resolveFloorCombat` | ✅ 已落笔 |
| **14** companion-and-stances | **无选择接口**——`narrow` 退化为恒真（14 已裁定同一时刻只一个姿态）；本系统只透传 `hazard` | ✅ 14 已设计，W-5 关闭 |
| **15** boss-build-check | `resolveBoss(build, bossDef)` | ⚠ **暂定**——15 未设计 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 2 的 `allocEvent` 必须给出唯一且递增的序号 | 遭遇序列不可重放，C-3 失效 |
| 系统 4 的 `encounterWeights` 必须与 `enemies[]` 同长同序 | F3 的抽取越界 |
| 系统 4 的 `rooms.count` 必须等于 `ROOM_COUNT`（20） | E4 拒绝加载 |
| 系统 4 的 `hazard` 枚举必须是闭集 `{none, narrow, corrosion}` | R6 无法穷尽 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 18 必须重放 `stepFloor`，不得自己算遭遇 | 在线与离线分叉 |
| 系统 16 必须持有连败计数，不得让本系统记 | 状态落在错误的系统里 |
| 系统 14 必须接收 `narrow` 声明并返回姿态 | band 1 的 hazard 无法实现 |
| 系统 11 必须从本系统的房间节奏推出宝箱时机 | 宝箱速率与层时长脱钩 |

**本系统明确不做**：不生成敌人数值（→ 4）、不判战斗（→ 6）、不决定姿态（→ 14）、不判 Boss（→ 15）、不记连败（→ 16）、不算掉落（→ 9）、不渲染（→ 23/24）。

## Tuning Knobs

**本系统有 3 个真旋钮**，全部是**全局常量**（不是每层可变量）。

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `ROOM_COUNT` | **20** | 本系统 | 12–32 | 层更久，8 小时推进更少层；宝箱/层上升 | 层更快，可能一小时推 5 层；Pillar 2 的 2–3 次 Boss 上限被绕过 |
| `ROOM_S` | **110 s** | 本系统 | 60–180 | 层更久（行走主导，见 F2）；8 小时推进更少层 | 层更快；但战斗占比上升，节奏变得更依赖敌人强度 |
| `ENCOUNTER_COUNT` | **10** | 本系统 | 6–16 | 每层 XP 更多，band 更快到 `level_cap`；战斗占比上升 | 每层 XP 更少，撞顶更难；`level_cap` 校准的可行性下降 |

**不是旋钮的值**（写明防止被当成可调）：

| 值 | 属性 | 为什么不是旋钮 |
|---|---|---|
| `ROOM_MS` 的整数秒约束 | 数据编排规则 | 非整秒会累积误差，离线走不到 Boss（系统 4 R12） |
| `encounterWeights` | **每层字段**（系统 4） | 它是层的设计，不是全局节奏 |
| `corridorRoomPermille` | **每层字段**（系统 4） | 同上 |
| `CORROSION_ONSET_SEC = 20` | **系统 4 的常量** | 本系统只传它，不定义它 |
| `ceil` 而非 `round` | 方向选择 | 见 F1——`ceil` 是 C-3 的安全方向 |

**旋钮相互作用（重要）**：

| 配对 | 交互 |
|---|---|
| **`ROOM_COUNT` ↔ `ENCOUNTER_COUNT`** | 两者共同决定层时长与每层 XP。**`ENCOUNTER_COUNT` 是 `level_cap` 校准的主旋钮**——每层 XP = `ENCOUNTER_COUNT × avg(xpReward)`。 |
| **`ROOM_S` ↔ Pillar 2** | 行走占层时长的 76–96%（F2）。**调 `ROOM_S` 是调 Pillar 2 节奏最直接的手段**，比调敌人 `hp` 干净。 |
| **`ENCOUNTER_COUNT` ↔ 宝箱速率** | 宝箱按时间（36 min/chest），不按遭遇数。层时长变化会让宝箱/层比值变化，但 D-3 之后 30 上限不可达（6 h 只给 10 箱），见 E2。 |

**`level_cap` 校准约束（本系统对系统 4 的输入）**：

band 0 从 1 级到 20 级需累计 **7,600 XP**。若希望正常通关一个 band 时等级落在上限的 **80%**：

```
XP_per_floor = 0.8 × 7600 / 5 = 1,216 XP/floor
avg(xpReward) = 1,216 / ENCOUNTER_COUNT = 1,216 / 10 = 122 XP/battle
```

**这个数归系统 4 的 `EnemyRow.xpReward`。** 若按系统 7 的「40 XP = 一级」字面取 40，band 0 只能到上限的 26%，撞顶永不发生——**那正是系统 7 的首要风险**。本系统只给出约束，不定价。

## Visual/Audio Requirements

**本系统无直接视听输出。** 房间行走、遭遇发生、层的推进都是规则层事实；它们的可见表现归系统 23（lantern-rendering）与 24（isometric-scene）。

**唯一属于本系统的视觉要求是「房间类型必须可读」**：`rooms.types` 决定了哪些房间是走廊、哪些是房间。玩家必须能从光池间距的疏密读出「我现在在什么样的房间里」，否则 level-designer 的「20 个房间」就退化成 20 个一样的格子。

**art bible §4.4 `spacingMultiplier` 是承载者**：走廊房间的光池更疏，房间房间的更密。本系统提供 `rooms.types`，系统 24 投影成间距——**不新增粒子或屏幕效果**（系统 4 第 576 行已写明：`hazard` 也不得有独立视觉特效）。

**声音**：无。遭遇开始/结束的声音归 `sound-designer`，本系统只提供「一场遭遇发生了」这个事实。

## Game Feel

**部分适用。** `Category: Gameplay`，但本系统没有输入响应——它是自动推进的结算。

「手感」在这里的含义是**节奏感**：玩家回来时，应该感觉「队伍走了很长一段路」，而不是「跳了一下」。这个感觉由 40 分钟的层时长与 1.1 个宝箱/层共同构成，不是由动画构成。

**不适用的是**：本系统不产生任何需要玩家反应的时刻。所有判断都发生在系统 14/15/16。

## UI Requirements

**本系统提供数据，不做界面。** 两处消费：

| 消费方 | 读什么 | 显示什么 |
|---|---|---|
| **21** return-summary-panel | `stepFloor` 的返回摘要 | 「走了 12 层、打了 117 场、开了 13 个宝箱」 |
| **25** vue-panels | `rooms.types`、当前层 | 等距场景中的房间/走廊分布 |

**禁止的界面行为**：不显示「还剩几场遭遇」的进度条——那会让玩家开始数「还有几场」，而本系统的节奏应该读起来是「一段路」，不是「一串任务」。

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `floor-and-boss-definitions.md` R2 | 为 `rooms` 定义形状 `{ count: 20, types: int[20] }`；为 `corridorRoomPermille` 定义语义（走廊房间千分比，见 F4） | ❌ **未落地** |
| **X2** | `floor-and-boss-definitions.md` 第 451 行 | 把「`slot` 权重为 0 → 允许但警告」改为「拒绝」，理由见 E2 | ❌ **未落地**（需系统 4 同意） |
| **X3** | `floor-and-boss-definitions.md` R3 | `encounterWeights` 必须是 `int[]`、与 `enemies[]` 同长同序、每项 ≥ 1（本系统 F3 的定义） | ❌ **未落地** |
| **X4** | `xp-and-levels.md` OQ2/OQ6 | 给出校准约束：`ENCOUNTER_COUNT = 10`、`avg(xpReward) = 122` 才能让 band 0 到上限的 80% | ❌ **未落地**（约束已给，定价归系统 4） |

> **X1–X3 全部是「系统 4 定义的字段，本系统给出消费语义」。** 这与系统 9 的 D4 同一个模式：字段的主人在系统 4，但**谁在读它、读成什么形状**由消费者定义。不同之处是这次不涉及字段搬家——`rooms`/`corridorRoomPermille`/`encounterWeights` 已经在系统 4 的 12 个字段里，只是没有类型。

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 |
|---|---|---|
| `game-concept.md` | 24 | 「5–15 分钟日常回归」← 层时长的节奏背景 |
| `game-concept.md` | 156 | 「推进上限 N = 2–3 次 Boss 检验/缺席」← 48 min 上限的来源 |
| `game-concept.md` | 378 | 「走一个房间／杀一只怪……必须是整秒」← R2 的 `ceil` |
| `game-concept.md` | 498–509 | 宝箱 36 min/个、18 小时封顶 ← E2 / Tuning Knobs |
| `game-concept.md` | 537–547 | 三条 hazard ← R6 |
| `floor-and-boss-definitions.md` | R2 / 56–57 | `FloorDefinition` 的 12 字段 ← R1/R3/R7/R8 |
| `floor-and-boss-definitions.md` | R3 | `EnemyRow` 是遭遇种类，同屏最多一个敌人 ← R3 |
| `floor-and-boss-definitions.md` | R9 | `hazard` 是楼层声明，规则归 10 ← R6 |
| `floor-and-boss-definitions.md` | R12 | 所有离线时长是整数秒 ← F1 |
| `floor-and-boss-definitions.md` | 449–451 | `encounterWeights` 的现有校验规则 ← E2 / F3 |
| `floor-and-boss-definitions.md` | 529 | `CORROSION_ONSET_SEC = 20` ← R6 |
| `combat-resolution.md` | R5 | 四值 `outcome` ← R5 |
| `combat-resolution.md` | R9 | 腐蚀按时间生效 ← R6 |
| `combat-resolution.md` | 680 | 「多敌流程归系统 10」← R3 |
| `counter-rng.md` | R2 / 191 | `ENCOUNTER = 2`、`allocEvent` 每事件一次 ← R4 |
| `counter-rng.md` | F4 | `weightedPick(h, weights)` 2 参 ← F3 |
| `xp-and-levels.md` | 199–209 | 累计 XP 7,600 / 17,400 / 31,200 ← Tuning Knobs |

### 三处必须讲清的澄清（防误读）

**① 本系统是 Pillar 2 的节奏来源，不是推进决策者。** 它把队伍从一层带到墙前；是否推进、是否停滞，归系统 16。少了本系统，离线模拟没有「一层」这个时间单位。

**② 层时长由本系统与战斗共同决定，行走占 76–96%。** 本系统能钉死的是那 36.7 分钟的行走；战斗时长归系统 6。所以「层太慢」时先看是不是玩家输出太低，再考虑调 `ROOM_S`。

**③ `hazard` 的规则在本系统，声明在系统 4。** 这是**唯一**一处本系统实现系统 4 的数据的规则；若有人把腐蚀写进系统 6 的调用方，离线与在线就会分叉。

### 反向前提：本系统施加给下游的义务

| 义务 | 若未履行的后果 |
|---|---|
| 系统 18 必须重放 `stepFloor` | 在线与离线分叉 |
| 系统 16 必须持有连败计数 | 状态落在错误系统 |
| 系统 14 必须接收 `narrow` 声明 | band 1 hazard 无法实现 |
| 系统 11 必须从房间节奏推宝箱时机 | 宝箱速率与层时长脱钩 |
| 系统 24 必须把 `rooms.types` 投影成间距 | 房间不可读 |

### 版本与状态

| 项 | 值 |
|---|---|
| 本系统 GDD 版本 | 1（初稿，2026-12-04） |
| 锚点 | 20 房 × 110 s + 10 遭遇 × 20 s = 40.0 min/层 |
| 待处理 | X1–X4（系统 4 的 `rooms` 形状、`slot` 零权重、`encounterWeights` 类型；系统 7 的 XP 校准约束） |
| 本文档尚未独立审阅 | 是 |

## Acceptance Criteria

每条都可被 QA 独立验证。**下列字面量已在 2026-12-04 用 Python 验算。**

### A 组 — 层时长（F1、F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `floorTimeSec` 在战斗全 0 ms 时 = `2,200 s` | 字面量 |
| **AC2** | 战斗 `[12500,9800,13000,11500,12000,10400,9900,13100,12700,11300]` → `2,320 s` | 字面量 |
| **AC3** | 单场 `tMs = 999` → 计 **1 s**；`tMs = 1000` → 计 **1 s**；`tMs = 1001` → 计 **2 s** | 边界（ceil） |
| **AC4** | 平均 `tMs = 20000` → 层 `2,400 s = 40.0 min`（锚点） | 字面量 |
| **AC5** | 平均 `tMs = 68000` → 层 `2,880 s = 48.0 min` | Pillar 2 上限 |
| **AC6** | `walkShare` 在 40 min 时 = `91.7%` | 字面量 |
| **AC7** | `walkShare` 在 48 min 时 = `76.4%` | 字面量 |
| **AC8** | `floorTimeSec` 结果恒为整数 | 类型/断言 |

### B 组 — 遭遇抽取（F3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC9** | `weights = [5,3,2]`、`h` 分布 → brute 50% / stalker 30% / swarm 20% | 统计 |
| **AC10** | `drawEncounter` 的返回值恒为 `floor.enemies[]` 的成员 | 穷举 `h` |
| **AC11** | `weights.length ≠ enemies.length` → 加载期拒绝 | 配置校验 |
| **AC12** | `weights` 全 0 → 拒绝（`weights-invalid`） | 配置校验 |
| **AC13** | `weights` 单项为 0 → 拒绝（F4a） | 配置校验 |
| **AC14** | 一场遭遇恰好调用 `allocEvent` **1** 次，`index` 恒为 0 | 字面量 |

### C 组 — 房间（F4、R8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC15** | `corridorRoomPermille = 0` → `corridorCount = 0` | 边界 |
| **AC16** | `corridorRoomPermille = 500` → `corridorCount = 10` | 字面量 |
| **AC17** | `corridorRoomPermille = 1000` → `corridorCount = 20` | 边界 |
| **AC18** | `corridorRoomPermille = 250` → `corridorCount = 5` | 字面量 |
| **AC19** | `corridorRoomPermille` 不在 `[0,1000]` 或非整数 → 拒绝 | 配置校验 |
| **AC20** | `rooms.count ≠ 20` → 拒绝（E4） | 配置校验 |
| **AC21** | `rooms.types` 中 1 的个数 = `corridorCount` | 字面量 |
| **AC22** | 同一层两次调用 → `rooms.types` 的排列相同 | 纯度（R8 的确定性排列） |

### D 组 — hazard（R6）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC23** | `hazard = 'corrosion'` → 传给 `resolveFloorCombat` 的 `corrosionOnsetSec = 20` | 字面量 |
| **AC24** | `hazard = 'narrow'` → 向系统 14 声明「本场 1 个姿态」，且本系统不返回具体姿态 | 字面量 |
| **AC25** | `hazard = 'none'` → 不传 `corrosionOnsetSec`、不声明 `narrow` | 字面量 |
| **AC26** | `stepFloor` 源码中 `Math.random` / `Date.now` 出现次数 === 0 | `grep` |
| **AC27** | `stepFloor` 源码中只有一个 hazard 实现（不按在线/离线分支） | `grep` + 人工 |

### E 组 — 推进（R5）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC28** | 层内任意四值 `outcome` 均继续推进 | 字面量 |
| **AC29** | `roomsDone = 20` 且无 Boss → `cleared = true` | 字面量 |
| **AC30** | Boss `pass` → `cleared = true`；Boss `fail` → `blocked = true` | 字面量 |
| **AC31** | `blocked` 后再次调用仍从 Boss 检验开始，房间不重走 | 字面量 |
| **AC32** | `stepFloor` 不返回、不累加任何连败计数 | 字面量（16 的职责） |

### F 组 — 离线与契约

| # | 断言 | 验证方式 |
|---|---|---|
| **AC33** | 离线重放 12 层与在线逐场调用的遭遇序列逐场相同 | 端到端 |
| **AC34** | 一次 `stepFloor` 的遭遇数不被任何上限截断 | E5 |
| **AC35** | 120 场遭遇 → `cursor` 恰好前进 120 | 字面量 |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| 敌人数值 | 归系统 4 |
| 战斗结果 | 归系统 6 |
| 连败计数 | 归系统 16 |
| Boss 判定 | 归系统 15 |
| 姿态选择 | 归系统 14 |
| 渲染与坐标 | 归系统 23/24 |

> **AC26 + AC27 是本系统最重要的两条。** 它们把 C-3 的「离线与在线同一条路」从一句话变成可 grep 的断言——`stepFloor` 里只要出现 `Math.random`，或出现第二个腐蚀实现，离线与在线就会分叉。

## Open Questions

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| **OQ1** | **`avg(xpReward) = 122` 能否实现？** 系统 7 的字面形状是「40 XP = 一级」，而本系统的锚点要求每场 122 XP。若系统 4 的敌人数值无法给出 122 的平均值，则要么调 `ENCOUNTER_COUNT`（→ 变大），要么接受 band 0 永远到不了上限（Pillar 6 在等级维度失效）。**这是系统 7 首要风险的具体数值形式。** | band 0 的 `level_cap` 是否会被触及 | Stage A 实测 + 系统 4 定价 |
| **OQ2** | **`ROOM_COUNT` / `ROOM_S` / `ENCOUNTER_COUNT` 是否真的要全局恒定？** 若某些层需要更长的行走（例如 band 2 的腐蚀层想让战斗占比更高），那这三个常量要提升为每层字段——一次结构调整，不是调参。 | 层的差异化空间 | Stage A 之后 |
| **OQ3** | ~~**`narrow` 与系统 14 的接口**：本系统声明「只有 1 个姿态生效」，14 返回哪个。~~ **✅ 已闭合 2026-12-25（W-5）：14 裁定任何时刻只生效一个姿态，`narrow` 退化为恒真；本系统不需要选择接口，只透传 `hazard`。** | band 1 hazard | ✅ 已闭合 |
| **OQ4** | **`encounterWeights` 的零权重**：本系统要求拒绝（E2），系统 4 现状是允许但警告（第 451 行）。谁的口径为准？ | 数据作者能否删掉一个 slot | 系统 4 复审时（X2） |
| **OQ5** | **在线循环的 `roomsDone` 是否真的不需要持久化？** 本系统假设层是最小存档粒度（E8）。若 UX 要求「从第 13 个房间接着走」，则需要新的存档字段与迁移。 | 存档粒度 | 系统 20 / 25 设计时 |

**不构成 open question 的三件事**（已定，写下来防止被当成待决）：

- **每场遭遇一次 `allocEvent`、`index = 0`** —— R4，已锁定。
- **`ceil` 而非 `round`** —— F1，C-3 的安全方向。
- **`hazard` 规则实现在本系统，只有一份** —— R6，AC27 机器化。
