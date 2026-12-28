# Chest System

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-04
> **Last Verified**: 2026-12-04
> **Creative Director Review (CD-GDD-ALIGN)**: **CONCERNS 2026-12-04** — Phase 5 run in-session. Pillars 1 and 2 are served by rules (R5/E4: defeat yields no boss chest but never deducts inventory; R1: accumulation reads elapsed integer seconds and continues while stalled). **One concern, recorded as OQ5**: E3's defence of "keep accumulating while stalled" rests on "chest contents are `lootBand`-limited, so re-farming adds no strength" — true *only while* `ilvl` is stored-and-unused in MVP. If system 3 ever gates affix pools on `ilvl`, a chest opened on floor 12 beats one on floor 11 and stalling becomes a slow strength faucet. The GDD states the defence as conditional rather than universal.
> **Implements Pillar**: Pillar 1「不死只退」（Boss 箱每层一次，失败只是延迟不扣库存）；Pillar 2「路自己会走」（宝箱按时钟累积，不看队伍在哪）

## Summary

本系统**排程、累积、封顶并开启宝箱**，但**不滚内容**——内容由系统 9 的 `dropOne` 产出，本系统只决定「开几次」。它是「回来时有东西可开」这条承诺的执行者：每 36 分钟累积一个箱，30 个封顶，停滞期间停止累积（N-C）。**真实缺席的收益上限是 6 小时（D-3），即最多 10 个箱** —— `CHEST_CAP = 30` 是结构性上界，不会被触及。Boss 箱不占这 30 个名额，每层一次，失败只是延迟。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `loot-and-auto-pickup`（9）、`counter-rng`（2）、`floor-and-boss-definitions`（4）

## Overview

本系统只做四件事：**排程**（每 36 分钟一个箱）、**累积**（存进 `chests.queue`）、**封顶**（30 个）、**开启**（每个箱调用系统 9 的 `dropOne` 若干次）。它**不滚内容**：稀有度、部位、词条全部由系统 9 决定，本系统只决定「开几次」。

它有三个不可交换的职责：

1. **时间 → 箱数。** 36 分钟一个。**D-3 之后缺席被钳到 6 h，所以真实上限是 10 箱**（21,600 / 2,160）；`CHEST_CAP = 30` 是结构性上界（防整数越界），**6 h 内不可达**。旧稿的「8 h → 13 箱、18 h → 30 箱」是 D-3 之前的数字，已作废。
2. **队伍停住时箱子不再累（N-C，2026-12-25）。** 队伍 5 连败停住后，宝箱**停止累积**；停滞前已累积的保留可开。**旧稿写「照累」，理由是「同 band 刷箱不产生新强度」——该论证已被 C-13/D-2 证伪**（同 band 的每次抽取仍提升拿到目标形状的累积概率）。若停滞时继续累箱，就等于绕过 C-13 关掉的战斗掉落水龙头，Pillar 6「等更久买不到新形状」失效。「停下来没有**新**箱」不是缺席惩罚：已有库存不扣（概念第 226 行仍成立），付的是时间而非物品。
3. **Boss 箱是另一条通道。** 每层一次、不占 30 个名额、不再累积、失败只延迟不扣除。它是 Pillar 6 点名的「唯一过关的路」之一。

**它明确不拥有**：掉落内容与稀有度（→ 9）、物品形状与词条（→ 3）、背包上限与溢出（→ 19）、essence 定价（→ 13）、层的结构（→ 10）、推进与停滞（→ 16）、Boss 判定（→ 15）。

**三条要记住的边界。**

- **「宝箱三档」按件数分，不按稀有度分**：档 1/2/3 = 每个箱产出 **1/2/3 件**，档位由权重抽取，稀有度仍走系统 9 的 `RARITY_WEIGHTS[lootBand]`。按稀有度分档会让宝箱变成第二条强度来源，与概念第 511 行「宝箱不是深度奖励」冲突。
- **Boss 箱的「顶级」是显式保底表**（band 0/1/2 = rare/epic/legendary），不是「本 band 权重最大的非零档」。后者会退化成每档都给传奇——系统 9 的三张权重表在每个 band 都有非零的 legendary 权重（band 0 是 68/1,000,068），所以「最大非零档」恒为传奇。
- **在线与离线用同一条排程**：累积只读「流逝的整秒数」，不读 `Date.now`，不看在线的 tick 率。这与系统 10 的 `stepFloor` 同一条 C-3 纪律。按当前档位权重（`[60,30,10]`，**它本身尚无测量依据，见 OQ4**），一个 8 小时的缺席产出约 **20 件**宝箱物品，是同期约 703 件杀怪掉落的 **2.7%**——宝箱是保证，不是产出主力。这个比例由常量算出，**不是实测**。

## Player Fantasy

**定位 `[C] both`**。`Category: Economy`，按 `/design-system` 落到 **Economy/loot/crafting** 行：主 `economy-designer`，辅 `systems-designer`（曲线）、`game-designer`（循环）。已经过 `creative-director` 的镜头。

**一句话幻想**：**「箱子在门口等着，它不在路上。」**

**玩家时刻**：8 小时后回来，门口摆着 13 个箱子。点「全部打开」，13 个箱依次弹开，20 多件装备落进背包；其中一两件让「换掉哪件」这个问题变得值得想一想。**没有战斗、没有失败、没有时间压力**——只有「回来以后先做什么」这一件小事。

**为什么幻想是「等着」而不是「打出来」**：宝箱是**静止**的奖励。它不要求玩家做任何操作就能拿到，也不因为玩家做得不好而消失（概念 226「不丢不扣」）。这正是 Pillar 2「路自己会走」的延伸：连「开箱」这件事都可以设定为自动。若幻想是「凭本事开出好箱」，宝箱就会变成第三个技能轴，与反支柱「无实时技能轴」冲突。

**三个锚点之间的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「箱子里有好东西」 | ✅ **次要** | 但内容不归本系统（→ 9），本系统只保证**有箱可开** |
| **「它一直在门口等着」** | ✅ **首要** | 唯一同时属于离线累积与玩家判断的动词 |
| 「30 个封顶是一种惩罚」 | ❌ | 概念 226 明确「不是缺席惩罚」；封顶是**饱和**，不是惩罚 |

**幻想对设计提出的要求**：

| 要求 | 落在哪 |
|---|---|
| 回来时**一定有东西可开** | R1：按时钟累积，不看队伍在哪 |
| 数量必须**可预期** | F1：36 min/箱、30 封顶，确定性函数 |
| 封顶必须**不丢东西** | R5：到 30 就停，绝不扣减已有库存 |
| Boss 箱必须**和普通箱分开数** | R6：不占 30 名额 |
| 开箱**可以完全不看** | R7：自动开启，一次 `allocEvent` 排好 |

**这个幻想不承诺什么**：它**不**承诺「箱子越久越好」。D-3 之后缺席最多计入 6 h → 10 箱，更长的缺席不再多给一个箱（**超出 6 h 的每一分钟都是死的**），这正是 Pillar 6 要的——深度奖励由层数与 Boss 箱承担（概念 511）。

**镜头备注（economy-designer / systems-designer）**：economy-designer 指出，若 Boss 箱「保证顶级」按绝对稀有度实现，band 0 会直接产出传奇，与系统 3 OQ1（band 0 不出破甲装备）冲突，所以必须改成**相对本 band 的最高可得**。systems-designer 指出，`dropOne` 每次推进 `cursor`，所以一个三件档的箱子会推进 3 次——**开箱顺序会改变后续所有掉落**，必须把开箱排进 C-3 的固定链里，不能由 UI 的点击顺序决定。

## Detailed Design

### Core Rules

**R1 — 宝箱按时钟累积，不看队伍在哪。**

```
每经过 CHEST_INTERVAL_S = 2160 整秒（36 分钟），chests.queue 增加 1。
```

累积只读**流逝的整秒数**（`elapsedSeconds`），不读 `Date.now()`，不看在线 tick 率。这与系统 10 的 `stepFloor` 同一条 C-3 纪律。

**但累积在停滞期间停止（N-C，2026-12-25 裁定，取代 2026-12-04 的「箱子照累」）。**

```
dueCount = isStalled(progression) ? 0 : scheduledChests(elapsedSec, alreadyHeld)
accumulateChests(chests, cursor, dueCount, lootBand)   # 停滞时 dueCount = 0 → 原样返回
```

`isStalled` 是系统 16 的**纯谓词**（`consecutiveBossLosses >= STALL_THRESHOLD`），**不是 `canWalk`** —— `canWalk` 在 `check-budget`（一次缺席内第 3 次检验）与 `floor-cap`（通关）时也为假，那些情形**不该**停宝箱。**门由调用方（系统 18 / 在线循环）计算后以 `dueCount = 0` 表达**；本系统仍然只收一个整数，不持有、不读 `progression`。

> **为什么推翻 2026-12-04 的裁定（这是 N-C 的核心）。** 旧裁定的理由是「宝箱内容受 `lootBand` 限制，同 band 刷箱不产生新强度」。**C-13/D-2 已证明这条论证是错的**：同 band 的每一次箱子都是一次**独立同分布的抽取**，而墙要的是**特定形状**，所以 `P(拿到答案)` 严格随抽取次数单调。封住速率（`lootBand`、`CHEST_CAP`、`level_cap`）都不封**累积概率**。只要宝箱在停滞期间继续累、继续开，C-13 关掉的「战斗掉落」水龙头就被宝箱这一条重新打开，Pillar 6「等更久买不到新形状」就是假的。
>
> **「不丢不扣」仍然成立。** 停止的是**新增**，不是已有：停滞前累积的箱子一个不丢、照常可开（R2、R5 不变）。这与概念第 226 行「宝箱不是缺席惩罚」不冲突——玩家付的是**时间**（停滞期间不产出新箱），不是**已有库存**。

**R2 — 30 封顶，到顶即停，绝不扣减。**

`CHEST_CAP = 30`。`queue.length` 到 30 后不再增长（`min(rawCount, 30)`），已有箱子**永不丢失、永不扣减**。概念第 226 / 511 行两处明确「不丢不扣」。

> **封顶是饱和，不是惩罚。** 它只封**宝箱**：XP 与背包掉落继续（概念第 158 / 372 行）。这个区别是概念明确纠正过的一处误读——30 上限会让「回来越晚越赚」一直成立到 Boss 墙，而封住那个洞的是 Pillar 6 的 band-cap，不是宝箱上限。

**R3 — 箱子三档按件数分，不按稀有度分。**

```
CHEST_TIER_WEIGHTS = [60, 30, 10]        # 合计 100，整数权重
CHEST_TIER_ITEMS   = [1, 2, 3]           # 档 1/2/3 各产出 1/2/3 件
```

档位由一个样本抽定（`weightedPick(h, CHEST_TIER_WEIGHTS)`），只决定**这个箱开几件**；每件的稀有度、部位、词条**仍走系统 9 的 `dropOne`**，与杀怪掉落完全同一条路径。

> **为什么不是「按稀有度分三档」。** 若档 1 保底 rare、档 2 保底 epic，宝箱就成了**第二条强度来源**，绕过系统 3 的预算与 Pillar 4 的形状取舍。概念第 511 行说宝箱「不是深度奖励」；按件数分档只改变**数量**，不改变**单件强度**，所以不会变成第二个强度源，只是「多一次抽奖」。

**R4 — 内容由系统 9 的 `dropOne` 产出，本系统只决定开几次。**

**函数体见 F3 的 `openChest`，本节不重复定义（C-5，2026-12-25）。** 唯一契约是：每件 `i` 先派生 `h_i = hash32(seed, RNG_DOMAIN.CHEST, eventId, i)`，再调 `dropOne(seed, h_i, lootBand, floor)`。本系统**不**调用 `allocEvent` 来开箱（序号在累积时已分配），也**不**自己抽稀有度、部位或 `affixSeed`。

> **旧稿这里写的是 `dropOne(rngState, lootBand, floor)` 三参循环，已删除（C-5）。** 那个签名在任何一份文档里都不存在：系统 9 的 `dropOne` 是 `(seed, subject, lootBand, floor)`，且 `rngState` 不是它的参数。照旧稿实现会对不上 9 的 F2，且会让「三件档」与「一箱一序号」互斥。

**本系统绝不自己写稀有度权重、绝不自己抽部位、绝不自己派生 `affixSeed`。** 系统 9 的 `dropOne` 是唯一入口；两条掉落路径若各写一遍，宝箱与杀怪的掉落逻辑会漂移（系统 9 第 506 行已把这条列为反向义务）。

**R5 — Boss 箱每层一次，不占 30 名额。**

Boss 层（`floor % 5 = 0`）在 Boss **被打过且未清除**时产出一个 Boss 箱，每层**恰好一次**。它存在 `chests.pending` 而非 `chests.queue`，所以**不占 30 个名额、不被 30 截断、不随时间累积**。

失败只是**延迟**：Boss 未通过则没有 Boss 箱；通过后才能拿，而通过即离开本层，所以「每层一次」在结构上自然成立（系统 4 第 447 行已约束一个 `bossId` 只能被一层引用）。

**R6 — Boss 箱的「顶级」是**显式表**，不是按权重反推。**

```
BOSS_CHEST_RARITY = { 0: 'rare', 1: 'epic', 2: 'legendary' }
```

**不是** `max{r : RARITY_WEIGHTS[lootBand][r] ≥ 1}`——那个写法**会退化成「全部传奇」**：系统 9 R3 的三张表在**每个 band 都有非零的 legendary 权重**（band 0 是 68/1,000,068），所以「最大非零档」恒为 legendary，band 0 的 Boss 箱会直接给传奇，正是系统 9 D7 的同一个坑换了个位置。

**显式表按「本 band 的主导稀有度上一档」定**：

| band | 主导稀有度 | Boss 箱保底 | 该档自然出现率 | 相对自然速率 |
|---|---|---|---|---|
| 0 | common（80%） | **rare** | 18.00% | 3 个/趟 = 一天的 **0.79%** |
| 1 | common（50%） | **epic** | 11.00% | 3 个/趟 = 一天的 **1.29%** |
| 2 | rare（42%） | **legendary** | 5.00% | 3 个/趟 = 一天的 **2.84%** |

**这不会让 Boss 箱变成强度捷径**：一趟 15 层只有 3 个 Boss 箱（第 5/10/15 层），最深的 band 2 也只有一天自然产出量的 2.84%。所以它是**保证**，不是**主力**——与概念第 511 行「深度奖励由层数和 Boss 箱承担」一致（承担的是「保证有」，不是「大量有」）。

**R7 — 开启有两种模式，且都走同一条确定性排程。**

| 模式 | 何时发生 | 效果 |
|---|---|---|
| **手动** | 玩家点「开一个」或「全部打开」 | 按队列顺序逐个开，每箱按 R4 产出 |
| **自动** | 用户设置（`session.autoOpenChests`，由 25 的 settings 面板写、20 的写者落盘） | 累积时即开，产物直接进背包 |

**两种模式必须产生相同内容**：自动模式不能在累积时抽一套、手动模式再抽一套。做法是**开箱在同一个固定 tick 位置发生**（见 R8），模式只决定「谁来触发」。

**R8 — 开箱在 C-3 链的固定位置分配 RNG 序号。**

C-3 的固定链是 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`。本系统在第 **4** 位（`11`）。**开箱的单次 `allocEvent` 分配顺序由这条链决定，不由玩家的点击顺序决定**——否则「先开哪个箱」会改变后续所有掉落，C-3 的复现性立刻失效。

> **这是本系统最容易被写错的一条。** 手动开箱的界面天然鼓励「玩家自己决定顺序」，而每个箱都推进 `cursor`。正确做法是：**累积阶段就把每个箱的 `eventId` 排好**（每个箱一个序号），开箱只是**消费**已排好的序号。这样点击顺序无关紧要。

### States and Transitions

**本系统只有两个持久集合**，都在 `chests` 片内（信封第 120 行：`queue`、`pending`）。

```
chests = {
  queue:   Chest[],   # 时间累积的普通箱，上限 30
  pending: Chest|null # Boss 箱，每层至多一个；无 Boss 箱时为 null
}

Chest = { eventId: uint32, tier: int }   # tier ∈ {1,2,3} -> 产 1/2/3 件
```

**`eventId` 在累积时就分配，不在开箱时分配。** 每个箱出生时调用一次 `allocEvent(cursor)` 拿到序号；开箱时用 `nextUint32(seed, CHEST, eventId, i)` 取值（`i` 为该箱内的第 i 件），`nextUint32` 是纯函数、不推进 `cursor`。**这就是 R8 的落地方式**：点击顺序不影响任何值，因为序号早已排定。

> **一个箱只占一个序号，不是一件占一个。** 三件档的箱用 `index = 0/1/2` 取三件，与系统 9 的 `dropOne` 契约一致（系统 9 D1 裁定：一次掉落一个 `allocEvent`，多件用 `index`）。若一件一个序号，箱子数就会改变 `cursor` 的推进速度，与「宝箱不是产出主力」矛盾。

| From | 事件 | To | 副作用 |
|---|---|---|---|
| 任意 | 每满 `2160` 整秒 | `queue` +1 | `eventId = allocEvent(cursor)`；`tier` 由 `weightedPick` 抽定；若已达 30 则**丢弃该次**（不分配序号） |
| `queue.length = 30` | 继续流逝 | 不变 | **停止累积**，已有 30 个不动 |
| Boss 通过（未清除） | 进入 `pending` | `pending = Chest` | `eventId = allocEvent(cursor)`；稀有度由 R6 定 |
| Boss 失败 | — | `pending` 不变 | 无 Boss 箱；**只是延迟，不扣已有库存** |
| 玩家开箱 | 手动或自动 | 该箱移出集合 | 按 R4 产出物品；`cursor` **不推进** |
| 离线推进 | `stepChests(elapsedSeconds)` | `queue` 变化 | 与在线同一条函数；只读整数秒 |

**R9 — `accumulateChests` 是 `chests` 片的唯一累积写者（N-5）。**

```ts
accumulateChests(chests: ChestsSlice, cursor: uint32, dueCount: int, lootBand: int)
  -> { chests: ChestsSlice, cursor: uint32, added: int }
```

`dueCount` 是**本次要新增的箱数**（调用方用 `scheduledChests` 求累计应得、再减去已排定，只传增量）。函数对每个新箱调 `allocEvent(cursor)` 拿 `eventId`，按 `CHEST_TIER_WEIGHTS` 掷 `tier`，追加到 `queue`，并**把 `lootBand` 存在箱上**（系统 21 的 X5：一个在 band 0 累积、回到 band 2 才开的箱必须按 band 0 出内容）。

- `dueCount = 0` → 原样返回（同引用），`cursor` 不动。
- 队列到 `CHEST_CAP` 后**停止追加且不分配 `eventId`**（R1/R5：被丢弃的箱不推进 cursor）。
- **停滞期间 `dueCount = 0`**（N-C）：调用方从 16 的 `isStalled` 求出停滞，停滞时传 `dueCount = 0`，本函数原样返回、不分配 `eventId`、`cursor` 不动。本函数**不读时钟、不持有 `progression`**——它只按调用方给的增量追加，这正是它保持纯函数的理由。

> **为什么必须有这个函数（N-5）。** 系统 18 的调用链写了 `accumulateChests(chests, cursor, dueCount)`（`offline-simulation.md:99,123,127`），但本系统只有 `stepChests(elapsedSeconds)`——**名字和形状都不是同一个东西**。`stepChests` 收的是「经过多少秒」，它无法表达 18 需要的「只补这几箱」的增量语义（18 显式警告：每 tick 喂累计秒会重复累加，`t=2160→1、2161→2、4320→4`）。两者分工：`scheduledChests` 求应得数，`accumulateChests` 只做增量追加。

**`pending` 的清除时机**：Boss 箱被开走后 `pending = null`；若玩家带着未开的 Boss 箱离开本层（通过即离开），该箱**保留**直到被开——「每层一次」是**产出**约束，不是**持有**约束。

### Interactions with Other Systems

**上游（3 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **9** loot-and-auto-pickup | **硬** | `dropOne(seed, subject, lootBand, floor)`（一箱一序号，每件派生 subject，C-5）；`RARITY_WEIGHTS[lootBand]` | ✅ 系统 9 已列本系统，C-5 后签名一致 |
| **2** counter-rng | **硬** | `allocEvent`（累积时一次/箱）、`nextUint32(seed, CHEST, eventId, i)`、`weightedPick(h,w)`；`RNG_DOMAIN.CHEST = 3` | ✅ 系统 2 第 192 / 509 行已列本系统 |
| **3** item-and-affix-model | **软**（经 9） | 无直接接口——本系统不感知物品形状 | ✅ 系统 3 第 176 / 493 行：本系统不感知形状 |

**下游（3 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **19** bag-cap | **硬** | 开箱产物入包；溢出走系统 19 的规则 |
| **21** return-summary-panel | **硬** | 本次回归累积了几个箱 |
| **25** vue-panels | **软** | 开箱界面、箱子数量 |

**同时调用（非依赖）**：

| 系统 | 接口 | 状态 |
|---|---|---|
| **16** run-progression | 它告诉本系统「现在是第几层、什么 band」 | ✅ 字段已在信封 |
| **18** offline-simulation | 在本系统处调 `stepChests(elapsedSeconds)` | ⚠ 18 未设计；顺序已在 C-3 固定 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 9 的 `dropOne` 必须是唯一掉落入口 | 宝箱与杀怪逻辑漂移 |
| 系统 2 的 `allocEvent` 序号必须唯一且递增 | 开箱不可复现，C-3 失效 |
| 系统 9 的 `RARITY_WEIGHTS` 必须按 `lootBand` 可查 | R6 无法算「本 band 最高可得」 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 19 必须接住开箱产物并按溢出规则处理 | 箱子开了但东西丢了 |
| 系统 18 必须在 C-3 的第 4 位调本系统 | 开箱序号错位，后续掉落全变 |
| 系统 25 必须按队列顺序开（或不强制顺序） | 若强制点击顺序，R8 的保证被界面破坏 |

**本系统明确不做**：不滚内容（→ 9）、不造物品（→ 3）、不管背包上限（→ 19）、不定 essence 价（→ 13）、不做层的解剖（→ 10）、不判 Boss（→ 15）、不记推进（→ 16）。

## Formulas

### F1 — 累积箱数

The `scheduledChests` formula is defined as:

```
scheduledChests(elapsedSec, alreadyHeld) = clamp(floor(elapsedSec / CHEST_INTERVAL_S), 0, CHEST_CAP − alreadyHeld)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `elapsedSec` | int | 0 … 2⁵³ | 系统 18 / 20 | 流逝的**整秒数**（不读 `Date.now`） |
| `alreadyHeld` | int | 0 … 30 | `chests.queue.length` | 进入累积前已有几个箱 |
| `CHEST_INTERVAL_S` | int | 2160 | constant（本系统） | 36 分钟 |
| `CHEST_CAP` | int | 30 | constant（本系统） | 封顶 |

**Output Range:** 0 … 30。
**Example:** `elapsedSec = 28,800`（8 h）、`alreadyHeld = 0` → `floor(28800/2160) = 13` → `clamp(13, 0, 30) = 13`。

**边界:**

| 输入 | 结果 |
|---|---|
| `2,159` s | **0**（差 1 秒不够一个） |
| `2,160` s | **1**（整除即得） |
| `4,319` s | 1 |
| `4,320` s | 2 |
| 8 h | 13 |
| 18 h | 30（恰好封顶——**D-3 之后不可达**，仅示公式形状） |
| 24 h / 72 h | 30（**不再增长**） |
| `alreadyHeld = 10`，新增 8 h | `clamp(13, 0, 20) = 13` → 共 23 |
| `alreadyHeld = 30` | 0 |

**不变量:** 结果恒为整数；`alreadyHeld + 结果 ≤ 30`；同一 `(elapsedSec, alreadyHeld)` 恒同结果。

> **8 h / 18 h / 24 h / 72 h 四行是**公式**在没有收益上限时的行为，不是真实缺席。** D-3 之后，20 在调用 18 之前把缺席钳到 `IDLE_GAIN_CAP_SEC = 21600`（6 h），所以本系统**永远看不到** `elapsedSec > 21600`。6 h → **10 箱**。18 h 的「恰好封顶」与 24 h / 72 h 的「不再增长」因此不可达，保留它们只为说明公式本身的形状（若将来收益上限变化）。**真实缺席的箱数上界是 10，不是 30。**

> **`clamp` 的第三位是 `CHEST_CAP − alreadyHeld`，不是 `CHEST_CAP`。** 这是唯一容易写错的地方：写成 `clamp(n, 0, 30)` 会让「已有 10 个、再来 8 小时」加到 30，而正确值是 23。**封顶作用于最终持有数，不作用于单次增量。**

### F2 — 箱子档位与件数

The `chestSize` formula is defined as:

```
chestSize(h) = CHEST_TIER_ITEMS[ weightedPick(h, CHEST_TIER_WEIGHTS) ]
```

**变量说明:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | uint32 | 0 … 2³²−1 | 系统 2 `nextUint32(seed, CHEST, eventId, 0)` | 一个箱一个样本 |
| `CHEST_TIER_WEIGHTS` | int[] | `[60, 30, 10]`，每项 ≥ 1 | constant（本系统） | 档位权重，索引 0/1/2 |
| `CHEST_TIER_ITEMS` | int[] | `[1, 2, 3]` | constant（本系统） | 各档产出件数，索引 0/1/2 |

**Output Range:** 1 / 2 / 3，概率 60% / 30% / 10%。
**Example:** `h` 落在权重前 60 → 档 1 → 1 件。
**期望件数:** `1×0.6 + 2×0.3 + 3×0.1 = 1.5 件/箱`。

**边界:**

| 输入 | 结果 |
|---|---|
| 权重全 0 | 加载期拒绝（与系统 9 F1 同规则） |
| 单档权重为 0 | 拒绝（`weightedPick` F4a：每项 ≥ 1） |
| `CHEST_TIER_ITEMS.length ≠ CHEST_TIER_WEIGHTS.length` | 加载期拒绝 |

### F3 — 开箱产出

The `openChest` formula is defined as:

```
openChest(chest, lootBand, floor) -> { items, rngCursor }
  t = CHEST_TIER_ITEMS[chest.tier − 1]              # 1 / 2 / 3
  for i in 0 .. t−1:
      h_i  = hash32(seed, RNG_DOMAIN.CHEST, chest.eventId, i)   # 派生的 subject，纯函数、不推进 cursor
      item = dropOne(seed, h_i, lootBand, floor)                 # 系统 9 的唯一产出入口
      items.push(item)
  return { items, rngCursor }                          # cursor 不变
```

> **`i` 不会撞车，因为 9 的 `dropOne` 用 `h_i` 作为它自己三处取样（0/1/2）的 `subject`，而不是把 `i` 传进去（C-5 裁定，2026-12-25）。** 旧稿写 `rollItemFromBand(lootBand, floor, h_i)` 并注「走系统 9 的 `dropOne` 路径」，却没有落成可调用的函数；若把 `i` 直接当 `dropOne` 的 subject，`i=1` 会解析到 9 的 `index=1`，与 `i=0` 的取值空间重叠——三件档会给出重复物品。现在每个 `h_i` 是**互不相同**的 subject，`dropOne` 内部再取 `(0,1,2)`，所以 `t` 件互不相同。
>
> **一箱一序号（C-5 裁定）。** `chest.eventId` 在**累积时**由 `allocEvent` 分配一次（R2 / R9 的 `accumulateChests`），开箱只**消费**它，绝不推进 `cursor`。这样手动开箱的点击顺序不影响任何值（R8），也满足「一个箱只占一个序号」。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `chest.tier` | int | 1 / 2 / 3 | F2 | 决定件数 |
| `chest.eventId` | uint32 | 已分配 | R8，累积时分配 | 该箱的唯一序号 |
| `index i` | int | 0 … 2 | 本系统 | 第 i 件 |
| `lootBand` | int | 0 / 1 / 2 | 系统 4 | 稀有度权重与 base 池 |
| `floor` | int | 1 … 15 | 系统 4 | 写进 `ilvl` |

**Output Range:** 1–3 件 `Item`；`rngCursor` **不变**（`nextUint32` 是纯函数）。
**Example:** 三件档的箱、`eventId = 42`、band 1 → `i = 0/1/2` 取三件。

**边界:**

| 输入 | 结果 |
|---|---|
| `t = 3`、`i` 取 0/1/2 | 三件互不相同（`index` 不同即样本不同） |
| `t = 1` | 只取 `i = 0`，`i = 1/2` **不用** |
| `eventId` 重复 | **不应发生**——`allocEvent` 保证唯一；若发生则两个箱内容相同 |
| `lootBand` 越界 | 加载期拒绝 |

**不变量:** `items.length === t`；`cursor` 在开箱前后**相同**；同 `(eventId, tier, lootBand, floor)` 恒同结果。

> **为什么 `cursor` 在开箱时不变。** 序号在**累积**时分配（R8），所以「什么时候开、开哪个」不影响 `cursor`。若开箱时分配，UI 的点击顺序就会改变后续所有掉落——那是 C-3 点名的「改一行代码静默改掉全世界」。

### F4 — Boss 箱产出

The `bossChest` formula is defined as:

```
bossChest(lootBand) -> rarity
  rarity = BOSS_CHEST_RARITY[lootBand]
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `lootBand` | int | 0 / 1 / 2 | 系统 4 | 决定保底稀有度 |

**Output Range:** `rare` / `epic` / `legendary`（band 0/1/2）。
**Example:** band 0 → `rare`。

**边界:**

| 输入 | 结果 |
|---|---|
| `lootBand = 0` | `rare` |
| `lootBand = 1` | `epic` |
| `lootBand = 2` | `legendary` |
| `lootBand > 2` | 加载期拒绝 |
| Boss 未通过 | **不产出**（不是「产出但锁住」） |

**不变量:** Boss 箱的稀有度**不含随机**——它是保底表，不是抽样。

## Edge Cases

### E1 — 已持有若干箱，再离线 8 小时

**若 `queue.length = 10`，流逝 8 小时**：F1 给 `clamp(13, 0, 20) = 13`，共 **23**。

**真正会分叉的只有 `alreadyHeld > 17`**（已实测）：

| `alreadyHeld` | 正确 | 写错的 `clamp(n,0,30) + held` |
|---|---|---|
| 0 / 10 / 17 | 13 / 23 / 30 | 13 / 23 / 30（碰巧一致） |
| **18** | **30** | **31（越界）** |
| **25** | **30** | **38（越界）** |
| **30** | **30** | **43（越界）** |

**处置**：`clamp` 的第三位必须是 `CHEST_CAP − alreadyHeld`。AC 必须测 `alreadyHeld = 18` 与 `= 30` 两个点——前者是**第一个分叉点**，后者验证「满箱时不增长」。在 0–17 区间三种写法恰好一致，所以只测小值会漏掉这个缺陷。

### E2 — 玩家挂 72 小时

**若 72 小时未登录**：20 在交给 18 之前已把缺席钳到 `IDLE_GAIN_CAP_SEC = 21600`（6 h，D-3），所以本系统实际只看到 6 h → F1 给 **10**。

**处置**：**`CHEST_CAP = 30` 在 6 h 上限下不可达**（30 × 2160 s = 18 h > 6 h）。这是常量与收益上限的分工：`CHEST_CAP` 仍是队列的**结构性上界**（防止一个整数越界或一个 bug 无界增长），`IDLE_GAIN_CAP_SEC` 才是**设计上的收益上界**。两者不必相等，也不该合并。

> **旧稿的「18 小时触及 / 18 小时之后不再增长」是 D-3 之前的说法，现已被取代。** 旧饱和属于「封住速率」的一类（C-13 已证明它不封累积概率）；现在的收益上界是 **6 小时**，由系统 20 在调用 18 之前钳制。F1 的 18 h / 24 h / 72 h 三行因此只描述**公式**在无上限输入下的行为，**真实缺席永远到不了**——见 F1 边界表下方的注记。概念 Pillar 2 表（`game-concept.md` 第 158 行）的「宝箱上限 30」同此处理：它是常量，不是会被触及的饱和点。

### E3 — 队伍卡在 Boss 前，离线仍在流逝

**若队伍 5 连败停在第 12 层 Boss 前，玩家又走了 8 小时**：**不再累积新箱**（R1 的停滞门，N-C 2026-12-25）。停滞前已累积的箱子保留、可开。

**处置**：**这是 N-C 的裁定，取代 2026-12-04 的「照常累积 13 个」。**

> **旧辩护已撤回。** 旧稿写「宝箱内容受 `lootBand` 限制、同 band 不产生新强度，所以 Pillar 6 仍成立」。**这条论证正是 C-13/D-2 证伪的那一条**：每次开箱是一次独立同分布抽取，`P(拿到墙需要的那个形状)` 随抽取次数严格单调上升，所以「同 band」不等于「无新强度」——它等于「以更低的概率继续供给新形状」。既然 C-13 已经让系统 9 在停滞时停止战斗掉落（R3b），宝箱若继续累积就等于把同一个水龙头换个入口重新打开，C-13 白做。
>
> **代价与边界。** 停滞期间玩家确实「没有新箱」。这是有意的：停滞的定义就是**这个答案错了，该玩家判断了**，而不是该再等。玩家的新形状来源是 **Boss 箱**（R5，要求提交新配装）与 **essence 定向**，两条都要求判断，不是等待。停滞前累积的箱子全部保留，符合「不丢不扣」。

**与系统 16 的分工。** 停滞判定归系统 16；本系统**不持有**停滞状态，只调它的纯谓词 `isStalled(progression)`。这与「本系统不读 `canWalk`」一致——`canWalk` 混了 `check-budget` 与 `floor-cap` 两种非停滞情形，用它会让通关玩家也停止累积。

### E4 — Boss 失败后再次挑战

**若第 5 层 Boss 失败**：**没有 Boss 箱**（R5：Boss 未通过则不产出）。玩家换装后再打，通过后得到一个 Boss 箱。

**处置**：失败**只是延迟**，不扣已有库存、不给「失败补偿箱」。这是 Pillar 1「不死只退」的直接表述：退层失去的是**时间与本层 Boss 箱**，失败只是把「拿到」推迟，不是「失去已有」。

### E5 — 带着未开的 Boss 箱离开本层

**若玩家通过第 5 层时没开 Boss 箱，直接去了第 6 层**：`pending` 里的箱**保留**，直到被开。

**处置**：**「每层一次」是产出约束，不是持有约束**（R5）。玩家可以攒着 Boss 箱一起开——这与普通箱的「攒着开」一致，且不影响任何数值（`eventId` 已在产出时定死）。

### E6 — 自动开启与手动开启混用

**若玩家开了 5 个箱后切到自动模式**：剩余箱按**队列顺序**自动开，产出与手动模式逐一相同。

**处置**：两种模式**不改变内容**（R7），因为 `eventId` 早在累积时定死，开箱只消费序号。切换模式只改变「谁来点触发」，不改变任何 RNG 值。

### E7 — `eventId` 已分配但箱子被丢弃

**若一个箱在 `queue` 满 30 时出生**：**不分配 `eventId`**，所以 `cursor` 不推进。

**处置**：这是 R8 的一处细节但很关键。若先分配再丢弃，`cursor` 会随挂机时长一直涨。**D-3 之后这条路径在 MVP 内不可达**：6 h 只产 10 箱，`queue` 永远到不了 `CHEST_CAP = 30`，所以「满 30 丢弃」不会发生。规则仍保留（`CHEST_CAP` 是可调 20–40 的结构性上界；若将来抬高 `IDLE_GAIN_CAP_SEC` 或降低 `CHEST_CAP`，该路径复活），但**当前没有玩家能触发它**——旧稿的「18 h 差 0 / 24 h 差 10 / 72 h 差 90」是 D-3 之前的测算，已作废。**序号只发给会存在的箱**这条不变。

### E8 — 同时有 `pending` 与满 `queue`

**若 `queue.length = 30` 且 Boss 箱在 `pending`**：普通箱停止累积，Boss 箱**不受影响**（R5：不占名额）。

**处置**：`pending` 与 `queue` 是**两个独立集合**，封顶只作用于 `queue`。AC 必须单独断言「`queue` 满时 Boss 箱仍能产出」。

## Dependencies

**上游（3 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **9** loot-and-auto-pickup | **硬** | `dropOne(seed, subject, lootBand, floor)`（一箱一序号，每件派生 subject，C-5）；`RARITY_WEIGHTS[lootBand]` | ✅ 系统 9 已列本系统，C-5 后签名一致 |
| **2** counter-rng | **硬** | `allocEvent`（累积时一箱一次）、`nextUint32(seed, CHEST, eventId, i)`、`weightedPick(h,w)`；`RNG_DOMAIN.CHEST = 3` | ✅ 系统 2 第 192 / 509 行已列本系统 |
| **3** item-and-affix-model | **软**（经 9） | 无直接接口——本系统不感知物品形状 | ✅ 系统 3 第 176 / 493 行：本系统不感知形状 |

**下游（3 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **19** bag-cap | **硬** | 开箱产物入包；溢出走系统 19 的规则 |
| **21** return-summary-panel | **硬** | 本次回归累积了几个箱 |
| **25** vue-panels | **软** | 开箱界面、箱子数量 |

**同时调用（非依赖）**：

| 系统 | 接口 | 状态 |
|---|---|---|
| **16** run-progression | 提供「现在是第几层、什么 band」 | ✅ 字段已在信封 |
| **18** offline-simulation | 在 C-3 第 4 位调 `stepChests(elapsedSeconds)` | ⚠ 18 未设计；顺序已固定 |
| **10** auto-explore-and-encounters | 提供层与 band；本系统**不读**停滞状态 | ✅ 系统 10 已落笔 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 9 的 `dropOne` 必须是唯一掉落入口 | 宝箱与杀怪逻辑漂移 |
| 系统 2 的 `allocEvent` 序号必须唯一且递增 | 开箱不可复现，C-3 失效 |
| 系统 2 的 `nextUint32` 必须纯（不推进 `cursor`） | 开箱会让 `cursor` 变化，点击顺序影响结果 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 19 必须接住开箱产物并按溢出规则处理 | 箱子开了但东西丢了 |
| 系统 18 必须在 C-3 的第 4 位调本系统 | 开箱序号错位，后续掉落全变 |
| 系统 25 必须按队列顺序开或不强制顺序 | 若强制点击顺序，R8 的保证被界面破坏 |

**本系统明确不做**：不滚内容（→ 9）、不造物品（→ 3）、不管背包上限（→ 19）、不定 essence 价（→ 13）、不做层的解剖（→ 10）、不判 Boss（→ 15）、不记推进与停滞（→ 16）。

## Tuning Knobs

**本系统有 4 个真旋钮**，其中 3 个是全局常量、1 个是保底表。

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `CHEST_INTERVAL_S` | **2160**（36 min） | 本系统 | 1800–3600（30–60 min） | 6 h 少拿箱，单次回归的开箱量下降 | 6 h 内箱更多，但 D-3 的 6 h 收益上限不变，只是同一窗口内更密 |
| `CHEST_CAP` | **30** | 本系统 | 20–40 | （D-3 后 6 h 只给 10 箱，此旋钮在 MVP 内不再是约束） | （同上；它降为结构性上界，不再是设计饱和点） |
| `CHEST_TIER_WEIGHTS` | **`[60, 30, 10]`** | 本系统 | 各项 ≥ 1，合计任意 | 高档更多，箱均件数上升（当前 1.5） | 箱均件数下降，宝箱的存在感变弱 |
| `BOSS_CHEST_RARITY` | **`{0:rare, 1:epic, 2:legendary}`** | 本系统 | 每档可下移不可上移 | 上移会跨 band 供应强度（band 0 给传奇 = 系统 9 D7 的坑） | 下移会让 Boss 箱不再「比本层其它掉落好一档」 |

**不是旋钮的值**（写明防止被当成可调）：

| 值 | 属性 | 为什么不是旋钮 |
|---|---|---|
| 整数秒累积 | 数据编排规则 | 非整秒会让在线/离线在累积数上分叉（概念第 378 行） |
| `eventId` 在累积时分配 | C-3 契约 | 改到开箱时分配会让点击顺序影响全部掉落 |
| `queue`/`pending` 两个集合 | 信封字段 | 合并会让 Boss 箱占 30 名额 |
| `dropOne` 是唯一内容入口 | 系统 9 的反向义务 | 自写一套会让两条掉落路径漂移 |

**旋钮相互作用（重要）**：

| 配对 | 交互 |
|---|---|
| **`CHEST_INTERVAL_S` ↔ `CHEST_CAP` ↔ `IDLE_GAIN_CAP_SEC`** | 三者共同决定真实箱数上限。`cap × interval / 3600 = 18 h` 是**结构性**封顶；但 D-3 的 `IDLE_GAIN_CAP_SEC = 6 h` 更低，所以**真实上界 = min(18 h, 6 h) = 6 h → 10 箱**。三个数任一改动都须复核「真实上界」。 |
| **`CHEST_TIER_WEIGHTS` ↔ 系统 9 的产量** | 箱均 1.5 件 × 13 箱/8 h ≈ 20 件，占同期杀怪掉落约 **2.7%**。权重调高不会让宝箱成为主力，只会略微抬高这个比例。 |
| **`BOSS_CHEST_RARITY` ↔ band 的 `level_cap`** | Boss 箱是 Pillar 6 认可的三条路之一；若把 band 2 从 legendary 降到 epic，band 2 卡关时的强度出口会变窄。 |

**验证过的校准点**（任何旋钮改动都要复核这五个数）：

| 时长 | 箱数 | 来源 |
|---|---|---|
| 1 h | 1 | 概念第 503 行 |
| 4 h | 6 | 概念第 504 行 |
| 8 h | 13 | 概念第 505 行 |
| 12 h | 20 | 概念第 506 行 |
| 6 h（真实上界） | 10 | D-3 的 `IDLE_GAIN_CAP_SEC` |

**当前常量精确复现概念表的所有五行**（已用 Python 验算 2026-12-04）。

## Visual/Audio Requirements

**本系统有直接的视听输出**——这是它与系统 10 的区别。宝箱是玩家**看得见、点得到**的东西。

| 元素 | 要求 | 归属 |
|---|---|---|
| 箱子的等距投影 | 门口摆 N 个箱，间距由 art bible §4.4 `spacingMultiplier` 定 | 24 isometric-scene |
| 箱子三档的**可读差异** | 1/2/3 件档必须**一眼可辨**（尺寸或光效差异），否则玩家无法预期产出量 | 23 lantern-rendering |
| 开箱反馈 | 每件物品弹出、稀有度框色按系统 3 的四档 | 25 vue-panels + art bible |
| Boss 箱 | 与普通箱**形状不同**（不是换色的同一个箱） | art-director |

**禁止的视听行为**：**不得有「差一点就满 30」的催促效果**。概念第 226 行明确「不是缺席惩罚」；任何「快满了，别浪费」的闪烁都会把它变成惩罚。

**声音**：开箱音效归 `sound-designer`；本系统只提供「开了几个、各是什么档」的事实。

## Game Feel

**部分适用。** `Category: Economy`，本系统有输入响应（点击开箱），但**没有实时性**。

「手感」在这里指**开箱的节奏**：13 个箱应该是「一串连开的快感」，不是「13 次确认」。若每次开箱都要一次确认，玩家会把「全部打开」当成默认，那说明单次开启的反馈不够好。

**不适用的是**：本系统不产生需要玩家反应的时刻，也没有失败状态。开箱没有「开坏了」的可能。

## UI Requirements

**本系统有界面**，与系统 10 不同。

| 消费方 | 读什么 | 显示什么 |
|---|---|---|
| **21** return-summary-panel | `queue.length`、`pending` | 「门口有 13 个箱子」 |
| **25** vue-panels | 队列、档位、开箱结果 | 开箱界面；「全部打开」按钮 |
| **25** | `filter`（系统 9 的） | 开出的物品是否被过滤（但过滤归 9） |

**必须有的界面行为**：

1. **「全部打开」**——13 个箱逐个开会让玩家觉得是苦差事
2. **档位可预期**——开之前能看出「这个箱是 1 件还是 3 件」
3. **自动开启开关**——概念第 69 / 76 行承诺「可自动或手动」

**禁止的界面行为**：

1. **不得显示「满 30 后的损失」**——没有损失，停止累积就是全部
2. **不得要求确认每一次开箱**
3. **不得按「稀有度」排序开箱**——开箱顺序不影响内容（R8），界面上也不该暗示顺序有意义

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `game-concept.md` 第 76 行 | 「宝箱三档」首次获得定义：**按件数 1/2/3**，权重 `[60,30,10]` | ✅ 本文件即定义处 |
| **X2** | `state-envelope-and-migrations.md` 第 120 行 | ~~`chests` 片需含 `autoOpen`~~ **✅ 已闭合 2026-12-25（C-10）：设置住在 `session.autoOpenChests`（20 拥有，已在其 v2 片里），不进 `chests` 片。** 本系统只**读**它，不写 | ✅ 已闭合 |
| **X3** | `loot-and-auto-pickup.md` R4 | 该行写 `dropCount(floor) = floor.lootTable.dropMultiplier`，而 D4 已裁定 `lootTable` 不存在、改为系统 9 自持 `LOOT_BY_BAND[lootBand]`。**D4 的裁定未落到 R4 正文**，只写进了 Open Questions。 | ❌ **未落地**（系统 9 的既有缺陷） |
| **X4** | `loot-and-auto-pickup.md` AC8 | 该 AC 仍写「`dropOne` 推进 `cursor` 3 次」，D1 已裁定为「`allocEvent` 一次 + `index` 0/1/2」。**本系统 F3 按 D1 的裁定写**，但系统 9 正文未改。 | ❌ **未落地**（系统 9 的既有缺陷） |

> **X3/X4 不是本系统引入的。** 它们是系统 9 的 D4/D1 裁定「写进了 Open Questions 但没写进正文」的直接证据。本系统按**裁定**写，不按正文写——因为正文是错的。这是本系统第二次遇到「裁定与正文分叉」，应作为流程问题记入系统 9 的复审。

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 |
|---|---|---|
| `game-concept.md` | 69 | 「玩家会给离线设成自动开箱」← R7 自动模式 |
| `game-concept.md` | 76 | 「宝箱三档 + Boss 箱，上限 30」← R3/R5/R2 |
| `game-concept.md` | 104 / Pillar 1 | 「一次 Boss 失败结束本次缺席，Boss 箱只是延迟不丢」（W-15，2026-12-28 改写）← R5/E4 |
| `game-concept.md` | 158 | 「宝箱上限 30，只封宝箱」← R2 |
| `game-concept.md` | 226 | 「不是缺席惩罚……不丢不扣」← R1/R2/E3 |
| `game-concept.md` | 372 | 「30 封顶不是停滞」← R2 的说明 |
| `game-concept.md` | 378 | 「开一个箱也必须是整秒」← R1 的整数秒 |
| `game-concept.md` | 498–511 | 36 min/箱的五行走廊表 ← F1 的校准点 |
| `game-concept.md` | 511 | 「宝箱不是深度奖励，深度奖励由层数和 Boss 箱承担」← R3/R6 |
| `game-concept.md` | 676 | 「Boss 箱保证顶级」← R6（改为显式保底表） |
| `loot-and-auto-pickup.md` | R3 / 99 | `RARITY_WEIGHTS[lootBand]` 三张表 ← F4 的「主导稀有度」推导 |
| `loot-and-auto-pickup.md` | 506 | 「系统 11 必须复用 `dropOne`」← R4 |
| `loot-and-auto-pickup.md` | D1 / D4 | `allocEvent` 一事件一次；`LOOT_BY_BAND` 自持 ← F3 / X3 / X4 |
| `counter-rng.md` | 192 | 「11 开箱数与内容：`allocEvent` + `hash32(seed, CHEST, eventId, i)`」← R8 |
| `counter-rng.md` | 521 | 「推进链 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`」← R8 |
| `state-envelope-and-migrations.md` | 120 | `chests` 片 = `queue`、`pending` ← 状态定义；X2 提议扩字段 |
| `floor-and-boss-definitions.md` | 439–447 | 每 5 层必有 Boss、一个 `bossId` 只属一层 ← R5 的结构前提 |

### 三处必须讲清的澄清（防误读）

**① 本系统不产生强度，只产生「箱」这个容器。** 内容归系统 9，物品形状归系统 3。若有人在本系统里写稀有度权重，那就是把掉落逻辑复制了第二份。

**② 30 是饱和不是惩罚。** 到 30 就停，已有的不动，且只封宝箱（XP 与杀怪掉落继续）。任何「快满 30」的催促效果都违反概念第 226 行。

**③ `eventId` 在累积时分配，不是开箱时。** 这是本系统最容易写错的一条：它保证玩家点击顺序不影响任何 RNG 值。AC 用「乱序开箱结果不变」直接测它。

### 反向前提：本系统施加给下游的义务

| 义务 | 若未履行的后果 |
|---|---|
| 系统 18 必须在 C-3 第 4 位调本系统 | 开箱序号错位，后续所有掉落改变 |
| 系统 25 必须允许「全部打开」 | 13 次确认把开箱变成苦差事 |
| 系统 19 必须接住开箱产物 | 箱子开了但东西丢了 |
| 系统 24 必须让 Boss 箱与普通箱形状不同 | 玩家无法区分 |

### 待记入系统 9 复审的流程问题

系统 9 的 D1 与 D4 都有**已定裁定但正文未改**的情况。本系统的 X3/X4 正是它的两个现场证据。复审时应把「裁定即正文」作为一条检查项——否则后续系统会按裁定写、系统 9 按旧正文写，两边沉默地分叉。

## Acceptance Criteria

每条都可被 QA 独立验证。**下列字面量已在 2026-12-04 用 Python 验算。**

### A 组 — 累积（F1、R1、R2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `2,159 s` → 0 箱；`2,160 s` → 1 箱 | 边界 |
| **AC2** | `4,319 s` → 1；`4,320 s` → 2 | 边界 |
| **AC3** | 8 h → 13 箱 | 字面量 |
| **AC4** | 6 h（21,600 s）→ 10 箱；`elapsedSec > 21600` 不出现（20 已钳）。18 h → 30 的公式值仍可单测 `scheduledChests(64800, 0) = 30`，但它对应**不可达的输入** | 字面量（公式）+ 边界（真实上界） |
| **AC5** | 24 h → 30；72 h → 30（不再增长） | 字面量 |
| **AC6** | `alreadyHeld = 10`，+8 h → 共 23 | 字面量 |
| **AC7** | **`alreadyHeld = 18`，+8 h → 共 30**（不是 31） | 分叉点 |
| **AC8** | **`alreadyHeld = 30`，+8 h → 仍 30** | 分叉点 |
| **AC9** | 累积只读整秒，不调用 `Date.now` / `Math.random` | `grep` |
| **AC10** | 队伍停滞（`consecutiveBossLosses >= 5`）时 `accumulateChests` 返回原引用：不新增箱、不分配 `eventId`、`cursor` 不动；停滞前已累积的箱保留 | 行为（N-C） |
| **AC11** | 已有 30 个时**不分配 `eventId`**，`cursor` 不推进 | E7 |

### B 组 — 档位与内容（F2、F3、R3、R4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC12** | 档位分布 60/30/10 → 件数 1/2/3 | 统计 |
| **AC13** | 箱均件数 = 1.5 | 字面量 |
| **AC14** | `CHEST_TIER_ITEMS.length ≠ CHEST_TIER_WEIGHTS.length` → 拒绝 | 配置校验 |
| **AC15** | 单档权重为 0 → 拒绝（F4a） | 配置校验 |
| **AC16** | 开箱**不推进 `cursor`** | 字面量 |
| **AC17** | 三件档用 `index = 0/1/2`，一件档只用 `index = 0` | 字面量 |
| **AC18** | 本系统源码中**不存在**稀有度权重表或 `affixSeed` 派生 | `grep` + 人工 |
| **AC19** | **乱序开箱（先开后开、跳着开）产出逐件相同** | R8 的核心 |

### C 组 — Boss 箱（F4、R5、R6）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC20** | Boss 未通过 → 不产出 Boss 箱 | 字面量 |
| **AC21** | Boss 通过 → `pending` 得一个箱；同一层**不会有两个** | 字面量 |
| **AC22** | Boss 箱**不占** `queue` 的 30 名额 | E8 |
| **AC23** | `queue` 已满 30 时 Boss 箱**仍能产出** | E8 |
| **AC24** | band 0 → rare；band 1 → epic；band 2 → legendary | 字面量 |
| **AC25** | Boss 箱稀有度**不含随机**（同 band 恒同） | 字面量 |
| **AC26** | 失败不扣已有库存 | E4 |
| **AC27** | 未开的 Boss 箱可跨层保留 | E5 |

### D 组 — 开启模式（R7、R8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC28** | 自动与手动两模式对同一队列产出**逐件相同** | 端到端 |
| **AC29** | 开箱模式切换不改变任何 `cursor` 值 | 字面量 |
| **AC30** | 离线（`stepChests`）与在线产出的箱数相同 | 端到端 |
| **AC31** | 一个箱恰好消耗**一个** `eventId` | 字面量 |

### E 组 — 契约

| # | 断言 | 验证方式 |
|---|---|---|
| **AC32** | 本系统只经 `dropOne` 取内容，无第二条路径 | `grep` |
| **AC33** | 本系统**不持有**停滞状态：grep 无 `consecutiveBossLosses` 赋值；停滞只经 16 的 `isStalled(progression)` 读取，且门**不是** `canWalk` | `grep` + 行为（N-C） |
| **AC34** | `queue` / `pending` 是两个独立集合 | 类型/断言 |
| **AC35** | 本系统对同一 `(savedState, elapsedSec)` 恒同输出 | 纯度 |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| 稀有度权重 | 归系统 9 |
| 物品形状 | 归系统 3 |
| 背包溢出 | 归系统 19 |
| essence 定价 | 归系统 13 |
| Boss 判定 | 归系统 15 |
| 停滞判定 | 归系统 16 |

> **AC7 / AC8 / AC19 是本系统最重要的三条。** AC7/AC8 是 F1 唯一会分叉的区间（`alreadyHeld > 17`）；AC19 是 R8 的全部意义——若乱序开箱会改变产出，C-3 就在本系统这里断了。

## Open Questions

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| **OQ1** | ~~`autoOpen` 在信封里没有家。~~ **✅ 已闭合 2026-12-25（C-10）：`session.autoOpenChests`（系统 20 的 v2 片字段，默认 `true`）。** 本系统读它；写者是 20 的 `setAutoOpenChests`，UI 是 25 的 settings 面板。R7 的自动模式因此可持久化，21 的屏 2 也不再不可达 | ✅ 已闭合 |
| **OQ2** | **Boss 箱的件数未定。** 本系统只定了它的**稀有度**（F4），没定它开几件。按「比平行箱好」的逻辑应 ≥ 2 件，但没有依据。 | Boss 箱的强度 | Stage A 或与系统 9 一起定 |
| **OQ3** | **`BOSS_CHEST_RARITY` 的「主导稀有度上一档」是构造规则还是事后观察？** 当前表（rare/epic/legendary）是我按 band 的主导档推的。若系统 9 的权重表在 Stage A 调整，这张表要跟着重算——需要一个可执行的规则，不是三个硬编码值。 | 权重表变动时的可维护性 | 系统 9 复审时 |
| **OQ4** | **`CHEST_TIER_WEIGHTS = [60,30,10]` 无依据。** 它让箱均 1.5 件，但没有测量支撑。 | 箱均件数与宝箱存在感 | Stage A |
| **OQ5** | **停滞时累积宝箱，会不会在 band 之外的场景产生新强度？** 本系统论证的前提是「宝箱内容受 `lootBand` 限制，同 band 不产生新强度」。但 `ilvl = floor`，而**同 band 内不同层的 `firstFloor` 不同**——卡在第 12 层的箱子 `ilvl = 12`，比第 11 层的好。系统 3 说 `ilvl` 存而不用（MVP），所以当前无影响；若 Alpha 启用 `ilvl` 解锁词条池，这条论证会失效。 | E3 的论证是否长期成立 | 系统 3 启用 `ilvl` 时 |
| **OQ6** | **系统 9 正文与裁定的分叉（X3/X4）由谁修？** 本系统按 D1/D4 的**裁定**写，系统 9 正文仍是旧写法。两文档现在**互相矛盾**，且都自称正确。 | 系统 9 与 11 的一致性 | 系统 9 复审 |

**不构成 open question 的四件事**（已定，写下来防止被当成待决）：

- **宝箱三档 = 1/2/3 件** —— 用户裁定 2026-12-04。
- **30 不包含 Boss 箱** —— 用户裁定 2026-12-04。
- **停滞时继续累积** —— 用户裁定 2026-12-04。
- **`eventId` 在累积时分配** —— R8，C-3 的直接要求。

> **OQ5 是本系统唯一一处「论证依赖别人的实现选择」。** E3 的辩护（停滞刷箱不产生新强度）在 MVP 下成立，因为 `ilvl` 不被使用。若系统 3 将来让 `ilvl` 决定词条池，同 band 内的高层箱就会比低层箱强，E3 需要重新论证——要么接受「卡在高层的玩家刷箱确实变强」，要么让 `ilvl` 在停滞时不推进。这不该在本系统里悄悄假设过去。
