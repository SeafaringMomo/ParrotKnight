# Combat Resolution

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-02
> **Last Verified**: 2026-12-02
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-12-02 — 无支柱违反。一处措辞张力：E1（防御属性在打不动时无用）看似与 Pillar 3（变强要改变结果）矛盾，实为同一设计的两面，已在 E1 末补一段说明。另一处记录在案：Player Fantasy 的「然后知道它够不够」依赖系统 21/17 把 `CombatOutcome` 显示出来，本系统单独无法兑现——已在 Cross-References 登记该依赖。
> **Implements Pillar**: Pillar 1（不死，只退——战斗永不杀角色，只决定能否继续往下）与 Pillar 3（变强要改变结果——五属性各自改变某种"能不能"，不是百分比）。本系统**不实现** Pillar 5 的墙：那是系统 15 的 `resolveBoss`，本系统不含 Boss 判定。

## Summary

本系统结算**一场普通层战斗**：一个玩家、一个随从，对一个敌人。它是纯函数，输出"谁赢、打了几刀、每刀在哪一毫秒、玩家剩多少血"，不模拟每一帧。墙（Boss）不归它——那是系统 15。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `attributes-and-derived-stats`（系统 5）

## Overview

一个挂机地牢游戏里，"战斗"通常指屏幕上发生的事。在本项目里不是。屏幕上的事是**回放**；战斗本身是一次计算。

给定玩家的五个属性、随从的两个数值、敌人的一行数据，`resolveFloorCombat` 直接算出：这层清不清得掉、用了多少毫秒、玩家掉了多少血、每个事件发生在第几毫秒。没有循环推进血量，没有累积浮点，没有每帧状态。它是**闭式的**。

这个选择不是偏好，是三条要求逼出来的：

1. **离线与在线必须逐位一致。** C-3 要求同一个存档在 1 Hz 的服务端重放与 60 Hz 的浏览器里产生同样结果。逐帧模拟做不到——不同 tick 率下"打了多少刀"本身就不同。系统 2 用 `tickHz` 拒绝来兜底，但那是**拒绝**，不是**一致**。闭式结算让两者天然相等：`atkPeriodMs` 是整数，刀数由整数除法得出，与 tick 率无关。
2. **战斗时长必须是一个数。** Pillar 6 要封住"再挂一天变强"，而"这层要打多久"决定了挂机推进的速率。闭式给出精确的毫秒数；模拟给出一个取决于帧率的近似值，且每次都微差。
3. **表现层要能回放。** 概念把实时战斗保留为表现层（镜头切过去、看着队伍打）。闭式输出的是一条事件时间线，渲染层按时间轴播放即可——而如果是模拟，渲染层就得**成为**战斗，那就把判定和表现焊死了。

本系统**只结算普通层**。Boss 墙有它自己的、已经写好的判定式（系统 4 F6：`netTTKms`、`damageTaken`、腐蚀分段），执行者是系统 15。两者刻意分开，因为它们要证明的东西不同：普通层证明"队伍在变强"，墙证明"这个配装是错的"。把墙塞进这里会让 C-1「墙与随机无关」从类型保证退化成约定，而 `counter-rng` R6 刚刚才把它变成类型保证。

胜与败各有两个通道，但它们不是对称的。**赢**只有一个条件：敌人在超时前被打到 0 血**且**玩家还活着。**输**有两个：血量归零（撤退）或超时未清（清不掉）。两者都符合 Pillar 1——角色不死，代价是时间和这层没清掉。

玩家从不直接调用本系统。他看到的是它的产物：一个能自己打完的层，和一段能看的回放。

> **一个必须现在讲清的测量结果。** 用实测模型跑：基础配装（12/10/8/10/10）加一个 3 伤/1500 ms 的随从，**能打过第 1 层但在第 5 层撤退**（20.7 s 时血量到 −8）。而 `tank` 配装（12/10/20/30/70）过第 5 层要 **27 s**——超过 band 3 腐蚀的 20 s 起点。所以腐蚀必须在普通战斗里按时间生效，否则系统 5 那条设计只对 Boss 15 有效。

## Player Fantasy

**定位 `[A] 直接`** — `Category: Gameplay` 按 `/design-system` 路由表要求写出本节。但"直接"在此的含义要限定：玩家直接体验本系统的**结果**，不操作它的**过程**。本系统没有输入、没有按钮、没有可操作对象——它在玩家到达之前就跑完了。

**幻想一句话**：**「我看着它打，然后知道它够不够。」**

**玩家时刻**：他回来，或者只是在看着。队伍在下面一层，血条在掉，敌人在掉血，然后有一个结果——过了，或者退了。他不需要按任何键，也不能按任何键。

**为什么必须是「看」而不是「打」**：Pillar 5 已经把实时操作轴删掉了，只留表现层。如果战斗结算让玩家产生"我操作得好"的感觉，那就把一条被明确删除的技能轴又装回去了。本系统的幻想必须**只**关于判断——判断在战斗之前就已经做完了（配装、加点、姿态），战斗只是把它念出来。

> 引用 Pillar 3：「每次升级改变的是**"这场能不能赢、能推进几层"**，不是百分比。」

**这个幻想对设计提出的要求**：

| 要求 | 落点 |
|---|---|
| 结果不能靠运气 | 本系统**完全不读 RNG**——连表现层的伤害抖动都不在这里 |
| 结果必须可预期 | 闭式结算：同样的输入永远同样的输出与时长 |
| 时长必须短到能看完 | 若一层要打 5 分钟，"看"就变成"等"（→ Tuning Knobs 的 `TIMEOUT_SEC`） |
| 失败必须可解释 | 血量归零与超时是两个不同的原因，必须能分辨（→ 系统 17 的输入） |

**这个幻想不承诺什么**：

> 它**不**承诺「配得好就一定赢」。配装对不对取决于当前这层与当前 band，而这是系统 4 与系统 16 的事。本系统只承诺**同一份配装对同一个敌人永远给出同一个结果**。

**为什么不写成 `[C] 两者兼有`**：本系统没有任何玩家可操作的对象——它在玩家到达之前就跑完了。写成"两者兼有"会暗示存在一个操作层，而概念 227 行明确说「NOT 全程手动战斗」。

**参照游戏**：`Melvor Idle` 的战斗结算（同样是无操作、纯数值、结果可预期），以及 `Dungeon Squad` 的自动战斗。共同点：玩家"看"的是一个已经决定的答案。

## Detailed Design

### Core Rules

**R1 — 本系统是一个纯函数，不读时钟、不读 RNG、不含状态。**

```ts
resolveFloorCombat(input: CombatInput) -> CombatOutcome
```

**R2 — 输入恰好三块：玩家派生值、随从一个参数块、敌人一行。**

```ts
interface CombatInput {
  player: {
    POW: int; SPD: int; VIT: int; HP: int; RES: int;
    PEN: int;            // 整数千分比，0–900
  };
  companion: {
    DAMAGE: int;         // 每击伤害
    PERIOD: int;         // 攻击间隔毫秒
    stance: StanceModifiers;   // 系统 14 的四个乘子，见 R2b
  };
  enemy: EnemyRow;       // 系统 4 的 R3 形状，原样传入
  timeoutSec: int;
  corrosionOnsetSec: int | null;   // band 2 传 20，其余传 null
}
```

**玩家字段来自系统 8 的 `compose` 输出（`block.flat` + `PEN_permille`），本系统不做属性合成。** 读到什么就用什么 —— 与系统 15 读同一份 `StatBlock`，这是 Pillar 5「墙检验的是队伍实际用的配装」能成立的原因（C-2）。`PEN` 是千分比整数（系统 3/4/8 的统一单位），本系统只在 F1 里把它钳到 `[0, 900]`。

**R2b — 姿态乘子必须进 `CombatInput`，否则姿态在普通战斗里失效。**

```ts
interface StanceModifiers {
  interceptPermille: int;            // 0 | 400
  companionDamagePermille: int;      // 1000 | 2500 | 800
  enemyPenReductionPermille: int;    // 0 | 900
  enemyPeriodPermille: int;          // 1000 | 1600
}
```

系统 14 的 `stanceModifiers(stance)` 返回这四个整数，调用方把它原样塞进 `companion.stance`。**本系统按系统 14 的 R2/R3 施加它们**：

```
localHit    = max(1, ceil(hitTaken × (1000 − interceptPermille) / 1000))
enemyPeriod = max(1, ceil(enemy.periodMs × enemyPeriodPermille / 1000))
enemyPEN    = floor(enemy.incomingPEN × (1000 − enemyPenReductionPermille) / 1000)
companionDmg = floor(DAMAGE × companionDamagePermille / 1000)
taken(T)    = floor(T / enemyPeriod) × localHit
```

> **N-3：旧稿的 `CombatInput` 没有这个字段。** 系统 14 要求系统 6 接收四个乘数并在 `taken(T)` 与 `companionDpsMilli` 里施加；而系统 6 的 `CombatInput` 只有 `{DAMAGE, PERIOD}`，F4/F5 用裸 `DAMAGE`。结果：**姿态只在墙上起作用，在 90% 的战斗里是死的** —— 玩家换姿态看不出任何普通战斗差异，Pillar 4「每个 Boss 的正确姿态不同」失去日常可见性。**C-2 一并修了它**：姿态现在与 `block` 走同一条输入路径。

**R3 — 输出携带结论与证据，不只是布尔值。**

```ts
interface CombatOutcome {
  outcome: "win" | "retreat" | "timeout" | "permastunned";
  tMs: int;                    // 战斗持续毫秒
  playerHpLeft: int;           // 可为负——见 R6
  enemyHpLeft: int;            // 可为负——见 R6
  damageDealt: int;            // 玩家+随从累计输出
  damageTaken: int;            // 玩家累计受伤
  playerHits: int;
  companionHits: int;
  enemyHits: int;
  events: CombatEvent[];       // 时间线，供系统 23/24 回放
}
```

**`outcome` 是四值闭集，不是布尔。** 系统 17（败因诊断）必须能区分"撑不住"与"清不掉"——那是两个不同的轴，对应两条不同的修正建议。

**R4 — 战斗的唯一状态转移是"结束"。** 没有回合、没有阶段、没有 buff 计时。它从 `t=0` 开始，到第一次满足结束条件为止。

**R5 — 结束条件是三个里最早发生的那个：**

| 条件 | `outcome` |
|---|---|
| 玩家累计伤害 ≥ `enemy.hp` | `win` |
| 玩家累计受伤 ≥ `playerMaxHp` | `retreat` |
| `t ≥ timeoutSec × 1000` | `timeout` |
| `stunMs_eff ≥ enemy.periodMs`（永久控制） | `permastunned` |

**同一毫秒同时满足前两个 → `retreat`。** 理由见 Edge Cases。

**R6 — 血量允许为负，不做钳制。**

`playerHpLeft` 与 `enemyHpLeft` 记录的是**累计量扣除后的余值**，钳到 0 会丢掉"差多少"这个信息，而诊断屏需要它（"你差 3 刀"）。渲染层在显示时自行钳到 0。

**R7 — 眩晕按占空比折算，不逐次扣时间。**

```
stunMs_eff   = max(ceil(stunMs_base × 20 / 100), ceil(stunMs_base × 40 / (RES + 40)))
effAtkPeriod = stunMs_eff <= 0 ? atkPeriod
             : ceil(atkPeriod × enemy.periodMs / (enemy.periodMs − stunMs_eff))
```

`stunMs_eff` 的式子**原样复制系统 5 F7**，不重新推导。`effAtkPeriod` 是本系统的推导，含义是"被控制的时间摊薄到每一次攻击间隔上"。

**R8 — 本系统不使用 `Math.random`，也不接受 rng 参数。**

`resolveFloorCombat` 的签名里没有 rng。这与 `counter-rng` R6 的 `resolveBoss(build, bossDef)` 同构——不是"提供了但不用"，而是**类型上不存在**。

**R9 — 腐蚀按时间生效，不只对 Boss 15。**

`corrosionOnsetSec` 非 null 时，从该时刻起 `effArmor` 减半（整数除法），`DR` 重算。这是概念 541 行在普通战斗里的落地。

### States and Transitions

**本系统没有持久状态。** 唯一的"状态"是单次调用内的 `t` 与两个累计量：

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| 任意 | `dealt ≥ enemy.hp` 且 `taken < playerMaxHp` | `win` | 停止，返回 |
| 任意 | `taken ≥ playerMaxHp` | `retreat` | 停止，返回；**优先级高于 win** |
| 任意 | `t ≥ timeout` 且前两者未满足 | `timeout` | 停止，返回 |
| 任意 | `stunMs_eff ≥ enemy.periodMs` | `permastunned` | 立即返回，不等超时 |

**`win`、`retreat`、`timeout`、`permastunned` 都是终态**，之间没有转换。一次调用恰好产生一个。

> **`permastunned` 是立即返回而不是等到超时。** 玩家的有效攻击间隔是无穷大，模拟它没有意义，而等到 `timeoutSec` 才返回会让离线推进白白消耗时间。它是**数据错误**（系统 4 给了一个眩晕长到等于周期的敌人），必须被系统 17 报成错误而不是一场失败。

### Interactions with Other Systems

**上游（2 个，全部有 GDD）**：

| 系统 | 提供什么 | 本系统如何使用 |
|---|---|---|
| **5** attributes-and-derived-stats | `POW/SPD/VIT/HP/RES/PEN` 六个值 | R2 直接接收；**本系统不做任何属性合成** |
| **4** floor-and-boss-definitions | `EnemyRow = {enemyId, family, slot, armor, hp, damage, periodMs, incomingPEN, stunMsBase}` | R2 原样接收；**本系统不读 `family`/`slot`**（那是系统 10 与 23 的） |

**下游（6 个）**：

| 系统 | 它要什么 | 本系统给什么 |
|---|---|---|
| **7** xp-and-levels | 这层清没清、打了多久 | `outcome === "win"` + `tMs` |
| **14** companion-and-stances | 随从的伤害贡献与四个姿态乘子 | `companionHits`、`companionDmg × companionHits`、`StanceModifiers`（R2b） |
| **15** boss-build-check | **无。** 墙走它自己的 `resolveBoss` | **本系统不向 15 提供接口**——见 R8 |
| **16** run-progression | 能否推进 | `outcome` 四值 |
| **17** failure-diagnosis | 失败的是哪条轴 | `outcome`（retreat=防御 / timeout=输出）+ `damageDealt`/`damageTaken` |
| **18** offline-simulation | 可重放的纯函数 | 整个 `resolveFloorCombat` |
| **23/24** rendering | 回放时间线 | `events[]` |

**契约澄清**：`combat-resolution` 与 `boss-build-check` 是**并列**的结算器，不是上下游。索引 C-3 的推进链 `6 combat → … → 15 boss` 把它们排成先后，但**没有**让 6 为 15 提供输入。这一点必须写进 Cross-References，因为读者会自然以为 6 是 15 的上游。

## Formulas

### F1 — 每击伤害

The per-hit damage formula is defined as:

```
playerDamage = max(1, POW − floor(enemy.armor × (1000 − clamp(PEN, 0, 900)) / 1000))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `POW` | int | 1–200 | calculated（系统 5 F5） | 玩家力值 |
| `enemy.armor` | int | 0–20 | data file（系统 4 R3） | 敌人护甲 |
| `PEN` | int | 0–900 | calculated（系统 5 F5） | 破甲，整数千分比 |
| `playerDamage` | int | 1–200 | calculated | 每击伤害 |

**Output Range:** 1 到 `POW`。`PEN` 超界时钳到 `[0, 900]`——实测 `PEN = 1000` 与 `900` 同值（12→12），`PEN = −100` 与 `0` 同值（7→7）。
**Example:** `POW 12, armor 3, PEN 0` → `12 − 3 = 9`。同目标 `PEN 500` → `12 − floor(1.5) = 12 − 1 = 11`。

**边界:** `POW 1` 时恒为 1（触底）；`armor 20, PEN 0, POW 12` → **1**（完全打不动）。后者不是错误，是 Pillar 4 的"这层不适合你"。

> **本式原样复制系统 5 F1。** 本系统不重新定义伤害，只调用它。若系统 5 的 F1 改变，本系统必须同步——这是登记表 `enemyArmorFor` 那条的用途。

### F2 — 有效攻击间隔（含眩晕占空比）

The effective attack period formula is defined as:

```
baseAtkPeriod = clamp(ceil(10000 / SPD), 200, 2000)                    ← 系统 5 F2
stunMs_eff    = max(ceil(stunMs_base × 20 / 100), ceil(stunMs_base × 40 / (RES + 40)))   ← 系统 5 F7

effAtkPeriod =
    stunMs_eff <= 0              → baseAtkPeriod
    stunMs_eff >= enemy.periodMs → ∞   （outcome = "permastunned"）
    otherwise                    → ceil(baseAtkPeriod × enemy.periodMs / (enemy.periodMs − stunMs_eff))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `SPD` | int | 1–200 | calculated（系统 5 F5） | 玩家速值 |
| `stunMs_base` | int | 0–1200 | data file（系统 4 F3） | 敌人原始眩晕时长 |
| `RES` | int | 1–200 | calculated（系统 5 F5） | 玩家韧值 |
| `stunMs_eff` | int | 0 至 `stunMs_base` 的 20% 地板 | calculated（**系统 5 F7 原式**） | 实际眩晕 |
| `enemy.periodMs` | int | **1250–2000**（`swarm` ×½ → 625） | data file（系统 4 F4） | 敌人攻击间隔 |
| `effAtkPeriod` | int \| ∞ | 200–2 400 000 | calculated | 摊薄后的有效攻击间隔 |

**Output Range:** `200` 到 `2 400 000`（`stunMs_eff = 1199`、`periodMs = 1200` 时）。**达到或超过敌方周期则 `∞`。**
**Example:** `SPD 10, stunMs_base 600, RES 8, periodMs 2400` → `stunMs_eff = 500`，`effAtkPeriod = ceil(1000 × 2400 / 1900) = ceil(1263.2) = 1264 ms`。`RES` 提到 `160` → `stunMs_eff = 120`，`effAtkPeriod = ceil(2400000 / 2280) = 1053 ms`。

**实测 RES 效果（f3 flank 600ms，基础 12/10/10/10/10 + 随从 3/1500）：**

| `RES` | `ccReduction` | `stunMs_eff` | `effAtkPeriod` | 战斗时长 |
|---|---|---|---|---|
| 8 | 17% | 500 | 1264 | 12 640 ms |
| 20 | 33% | 400 | 1200 | 12 000 ms |
| 40 | 50% | 300 | 1143 | 11 430 ms |
| 80 | 67% | 200 | 1091 | 10 910 ms |
| 160 | 80%（封顶） | 120 | 1053 | 10 530 ms |

**边界:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| `stunMs_base = 0` | `stunMs_eff = 0` → `effAtkPeriod = baseAtkPeriod` | ✅ 无控制 |
| `RES = 0` | `ceil(600 × 40 / 40) = 600`（= base） | ⚠️ 系统 5 保证 `RES ≥ 1` |
| `stunMs_eff ≥ periodMs` | **`permastunned`**，立即返回 | ✅ 具名拒绝（R5） |
| `stunMs_eff = 2399, periodMs = 2400` | `effAtkPeriod = 2 400 000 ms` | ⚠️ 合法但极慢 |

> **占空比模型的前提是 `stunMs_eff < periodMs`。** 这个假设在系统 4 的数据下成立——最长 `stunMs_base` 是 1200 ms（`STUN_PROFILE` 的 band-2 `rear`），最短 `periodMs` 是 `swarm` 的 **625 ms**（band-2 末层 1250 × ½）。**两者交叉（1200 > 625）靠的是系统 4 的加载期校验 `stunMs_base < periodMs`（`floor-and-boss-definitions.md:495`），不是靠数值天然成立。** 且 `stunMs_eff ≤ stunMs_base`（减控只会缩短），所以一旦校验通过，模型的前提就成立。**若将来出现 `stunMs_base > periodMs` 的敌人，那条数据是错的**——敌人无法在同一时刻既攻击又眩晕。系统 4 的加载期校验应加 `stunMs_base < periodMs`。

### F3 — 玩家最大生命与每击受伤

The vitals and incoming-hit formulas are defined as:

```
playerMaxHp  = HP × 10                                                  ← 系统 5 F4
effArmor     = max(0, floor(VIT × (1000 − enemy.incomingPEN) / 1000))   ← 系统 5 F3
DRpermille   = min(750, floor(1000 × effArmor / (effArmor + 50)))       ← 系统 5 F3
hitTaken     = max(1, ceil(enemy.damage × (1000 − DRpermille) / 1000))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `HP` | int | 1–200 | calculated（系统 5 F5） | 生命属性 |
| `VIT` | int | 1–200 | calculated（系统 5 F5） | 体属性 |
| `enemy.damage` | int | **1**–60 | data file（系统 4 R3，**必须 ≥ 1**） | 敌人每击 |
| `enemy.incomingPEN` | int | 0–900 | data file | 对我方破甲，千分比 |
| `playerMaxHp` | int | 10–2000 | calculated | 最大生命 |
| `DRpermille` | int | 0–750 | calculated | 减伤，千分比 |
| `hitTaken` | int | **1**–60 | calculated | 每击实际受伤 |

**Output Range:** `hitTaken ∈ [1, enemy.damage]`。
**Example:** `VIT 10, incomingPEN 0` → `DRpermille 166`；`enemy.damage 26` → `ceil(26 × 834 / 1000) = ceil(21.684) = 22`。`VIT 150` → `DRpermille 750`（封顶）→ `ceil(26 × 0.25) = 7`。

**边界:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| `VIT = 0` | `effArmor 0` → `DRpermille 0` → `hitTaken = enemy.damage` | ✅ 无减伤 |
| `VIT = 150` 及以上 | `DRpermille` 封顶 750，`hitTaken ≥ ceil(damage × 0.25)` | ✅ **永不完全免伤** |
| `incomingPEN = 900` | `VIT 10` → `effArmor 1` → `DRpermille 19`（1.9%） | ✅ 破甲几乎废掉护甲 |
| `enemy.damage = 0` | `hitTaken = 1`（`max(1, …)`） | ❌ **系统 4 必须拒绝，见下** |

> **`enemy.damage = 0` 是系统 4 的规格缺口（2026-12-02 发现）。** `max(1, …)` 让 `damage = 0` 的敌人仍每击造成 1 点，而 0 的自然语义是「这怪不打人」。本系统**无法**在不违反系统 5 F3 的前提下改变这一点，也可能不一致地与系统 4 F6（Boss）分叉。**处置：系统 4 的 `EnemyRow` 加载期校验加 `damage ≥ 1`**，0 被拒为数据错误。本系统据此把 `enemy.damage` 的下界写成 **1**，而不是 0。

### F4 — 等效 DPS

The effective DPS formulas are defined as:

```
playerDpsMilli    = effAtkPeriod is finite ? floor(playerDamage × 1_000_000 / effAtkPeriod) : 0
companionDpsMilli = floor(companionDmg × 1_000_000 / companion.PERIOD)   # companionDmg 已乘姿态，见 R2b
totalDpsMilli     = playerDpsMilli + companionDpsMilli
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `companion.DAMAGE` | int | 0–50 | 系统 14（`COMPANION_DAMAGE`，**须为 10**） | 随从每击，姿态乘子前的基值 |
| `companionDmg` | int | 0–125 | calculated（`floor(DAMAGE × companionDamagePermille/1000)`） | 施加姿态后的随从每击 |
| `companion.PERIOD` | int | 200–5000 | data file（**临时值**） | 随从间隔 |

**Output Range:** `0` 到约 `200 000`（伤害/毫秒 × 1000）。
**Example:** `playerDamage 9, effAtkPeriod 1000` → `9 000`；随从 `DAMAGE 10/PERIOD 1500`、`burst`（`companionDamagePermille 2500`）→ `companionDmg = 25` → `floor(25×1_000_000/1500) = 16 666`；合计 `25 666`。

> **乘数是 ×1,000,000，不是 ×1000（D-4，2026-12-25 修正）。** 「毫‰/s」= 千分之一伤害 / 千秒 = 伤害每秒 ×10⁶。旧式 `floor(dmg × 1000 / period)` 与它自己的例子都不符：`9×1000/1000 = 9`，而例子写 `9 000`；`12×1000/834 = 14`，而系统 15 用 `14388`。两处都是 ×1,000,000 才成立（`9×10⁶/1000 = 9 000`、`12×10⁶/834 = 14 388`、`25×10⁶/1500 = 16 666`）。**这不是措辞**：`healPerSec × 1000` 把 120 变成 `120 000`，若 DPS 侧只有 ×1000，净输出会差 10³ 倍，tank 打 Boss 10 的「净 −98 946」判读全错。

**边界:** `companion.DAMAGE = 0` → `companionDpsMilli = 0`，即「没有随从」——合法配置（系统 14 未实现前）。`effAtkPeriod = ∞` 已被 R5 拦截，此处 `0` 分支只是防御性穷尽。

### F5 — 结束时刻求解（闭式）

The resolution formulas are defined as:

```
dealt(T) = floor(T / effAtkPeriod) × playerDamage + floor(T / companion.PERIOD) × companionDmg

taken(T) = total × hitTaken                              （无腐蚀：corrosionOnsetMs = null）
         = pre × hitTaken + post × hitTakenCorroded      （有腐蚀：见 F6）
  其中 total = floor(T / enemy.periodMs)

ttk = min { T ∈ [0, timeoutMs] : dealt(T) ≥ enemy.hp }     无解 → null
ttd = min { T ∈ [0, timeoutMs] : taken(T) ≥ playerMaxHp }  无解 → null
```

`dealt` 与 `taken` 都是**单调不减的阶梯函数**，所以最小解用二分搜索在 `O(log timeoutMs)` 内求得——**不需要循环推进**。

**判决（顺序即规格）：**

```
if ttd !== null && (ttk === null || ttd <= ttk):  outcome = "retreat", tMs = ttd
else if ttk !== null:                             outcome = "win",     tMs = ttk
else:                                             outcome = "timeout", tMs = timeoutMs
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `enemy.hp` | int | 1–900 | data file | 敌人血量 |
| `timeoutMs` | int | `timeoutSec × 1000`，1 000–120 000 | data file | 判定窗口 |
| `ttk` / `ttd` | int \| null | 0–`timeoutMs` | calculated | 打完 / 倒下时刻 |

**Example:** `playerDamage 9, effAtkPeriod 1000, companion 3/1500, enemy.hp 60`
→ `dealt(6000) = 6×9 + 4×3 = 66 ≥ 60` → **`ttk = 6000`**，`outcome = "win"`。

**验证：闭式与逐事件模拟在 25 组用例上结论与时刻逐位一致**（5 个敌人 × 5 个 `RES` 值）。

**边界:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| `enemy.hp ≤ 0` | `ttk = 0`，立即 `win` | ⚠️ 系统 4 应拒绝 `hp ≤ 0` 的普通怪 |
| 输出永远不够 | `ttk = null`，等 `ttd` 或 `timeout` | ✅ 正确 |
| `ttk === ttd` | **`retreat`**（判决顺序） | ✅ 见 Edge Cases |
| 事件恰落在 `timeoutMs` | **计入**（`floor(timeoutMs / period)`） | ✅ 与模拟的中断条件一致 |

### F6 — 腐蚀分段（band 2）

The corrosion formula is defined as:

```
effArmorCorroded = floor(effArmor / 2)
DRcorroded       = min(750, floor(1000 × effArmorCorroded / (effArmorCorroded + 50)))
hitTakenCorroded = max(1, ceil(enemy.damage × (1000 − DRcorroded) / 1000))

taken(T):  total = floor(T / enemy.periodMs)
           pre   = min(total, floor(corrosionOnsetMs / enemy.periodMs))
           post  = total − pre
           return pre × hitTaken + post × hitTakenCorroded
```

**与系统 4 F6 的分段完全一致**——包括边界归属：第 `floor(onset / period)` 击仍按未腐蚀计。

**Example:** `VIT 10, incomingPEN 0, damage 26, periodMs 2100, onset 20000`
→ `effArmor 10`，`DRpermille 166`，`hitTaken 22`
→ `effArmorCorroded 5`，`DRpermille 91`，`hitTakenCorroded 24`
→ 20 000 ms 内打了 `floor(20000 / 2100) = 9` 击，全部按 `22`；之后按 `24`。

> **为什么普通战斗也要腐蚀。** 实测：`tank` 配装（12/10/20/30/70）过第 5 层要 **27 000 ms**，超过 20 000 ms 起点。若腐蚀只在 Boss 15 生效，band 3 的整个设计（概念 541 行）对普通层就是空话——而普通层才是玩家 95% 的时间。

### F7 — 时间线输出

The event timeline is defined as:

```
events = concat(
  {t: k × effAtkPeriod,      kind: "playerHit",    v: playerDamage}  for k = 1..playerHits,
  {t: k × companion.PERIOD,  kind: "companionHit", v: companionDmg} for k = 1..companionHits,
  {t: k × enemy.periodMs,    kind: "enemyHit",     v: hitTaken(t)}   for k = 1..enemyHits,
  {t: tMs,                   kind: outcome}
)
按 t 升序排列；同一 t 内顺序固定为 playerHit → companionHit → enemyHit。
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `playerHits` | int | 0–600 | calculated | `floor(tMs / effAtkPeriod)` |
| `companionHits` | int | 0–600 | calculated | `floor(tMs / companion.PERIOD)` |
| `enemyHits` | int | 0–60 | calculated | `floor(tMs / enemy.periodMs)` |

**边界:** 时间线长度 = `playerHits + companionHits + enemyHits + 1`，最坏约 `120 000/200 × 2 + 120 000/2100 ≈ 1257` 条。**这是一次性分配的数组，不是流**——系统 23 可以按需截断，本系统不截断。

> **同一 `t` 内的顺序固定是规格的一部分。** 战斗结束的那一刻，三方可能同时出手（`ttk === ttd` 即由此产生）。若时间线顺序不定，同一场战斗的两个回放会看起来不同，而判定却相同——那会让玩家怀疑判定。

## Edge Cases

### E1 — HP/VIT 在「打不动」时是死值

**如果 `dealt(T)` 永远达不到 `enemy.hp`（`ttk = null`）**：战斗结果要么是 `timeout`，要么是 `retreat`，**`HP` 与 `VIT` 只决定前者还是后者，不决定输赢**。

**实测**：全血配装（`POW 1 / HP 150`）对 f10 得 **`timeout`**——撑住了 60 秒，但一刀都没打穿。

**这与系统 5 F6「五属性互不塌缩」不矛盾，但它限定了适用范围**：F6 证明的是**边际价值**，而边际价值是在「能赢」的前提下测的。当输出不足以清场时，防御属性确实只影响"退得多快"。

**处置：不修，登记。** 修它会破坏 Pillar 4——如果防御属性也能让"打不动"变成"过"，那就不存在"这层不适合你"。

> 这条必须写下来，否则调参时会被当成系统 6 的缺陷去"修"，而修法（让防御也贡献输出）会直接摧毁 Pillar 2 与 Pillar 5 的区分。

> **它与 Pillar 3 不矛盾，是同一个设计的两个面。** Pillar 3 说「每次升级改变的是"这场能不能赢"」——本系统保证了这一点：`POW` 改变能不能减穿护甲，`SPD` 改变减穿之后打多快，`RES` 改变被控多久（实测 f3 上 12 640 → 10 530 ms），`HP`/`VIT` 改变能撑几刀。**每个属性都改变结果，但改变的是不同的问题。** E1 只否定了一件事：`HP`/`VIT` 不能让一个清不掉的层变成清得掉——那是**问题维度不同**，不是"某属性没用"。把它读成 Pillar 3 的反例，是把"每个属性都要有用"误读成"每个属性都要能做所有事"。

### E2 — POW 支配 SPD，但只在低持仓时

**如果 `POW` 不足以减穿护甲**：`SPD` 几乎无用。

**实测（对 f10，护甲 14）**：

| 配装 | `playerDamage` | `effAtkPeriod` | 结果 |
|---|---|---|---|
| `POW 150 / SPD 10` | 136 | 1000 | `win` 4 000 ms |
| `POW 12 / SPD 50` | **1** | **200** | `retreat` 11 000 ms |
| `POW 60 / SPD 20` | 46 | 500 | `win` 4 500 ms |

**原因**：`playerDamage = max(1, POW − armor)` 是**减法**，`SPD` 只在这之后按**除法**放大。当 `POW − armor` 触到 1 的地板，`SPD` 把 1 放大到每秒 5 点——仍然打不动 420 血的敌人。

**处置：不修，登记为设计形状。** 顺序是「先减穿护甲，再谈攻速」，这是有意的：破甲与力量解决"打不打得动"，速解决"打得多快"。但调参时必须**按 `POW` 与敌方护甲的差值分组**测 `SPD` 的收益，不能整体测。

### E3 — `ttk === ttd` 判 retreat

**如果玩家打死敌人的同一毫秒也被打死**：`outcome = "retreat"`，`tMs = ttd`。

**实测这个局是可构造的**：玩家每 1 000 ms 打 10、敌人血 30，敌人每 1 000 ms 打 50、玩家血 100 → 在 `t = 3 000` 时玩家第 3 刀打死敌人，同时敌人第 3 击打死玩家。

**理由**：Pillar 1「不死，只退」——**宁可退，不可进**。反向选择（判赢）会让"惨胜"成为可能，而惨胜在挂机游戏里没有代价（角色不死），于是它等价于胜利。

**这条在 F5 的判决顺序里已经落实**（`ttd <= ttk` 含等号），此处登记理由。

### E4 — `HP = 1` 一击即退

**如果 `HP = 1`**：`playerMaxHp = 10`。band 1 敌人的 `hitTaken` 是 22–23，**第一击就退**。

**没有缓冲区**：`HP` 从 1 到 2 是从"一击死"到"两击死"的跳变。

**处置：不修。** 系统 5 的 `BASE_HP = 10` 与 `HP_PER_POINT = 10` 保证正常配装不会到 1；`HP = 1` 只能来自玩家把所有点都投到别处，那正是 Pillar 4 说的"代价"。

### E5 — 事件恰落在 `timeoutMs`

**如果第 `k` 刀恰好发生在 `timeoutMs`**：**计入**。

`floor(timeoutMs / effAtkPeriod)` 包含端点。实测 `timeoutMs = 5000, period = 1000` → 5 刀，第 5 刀在 `t = 5000`。

> 这与模拟实现的中断条件必须一致：模拟用 `nt > lim` 才退出（不是 `>=`），闭式用 `floor`。两者一起锁定。**若一处用 `>` 一处用 `>=`，边界上的每一场战斗都会差一刀。**

### E6 — `permastunned` 是数据错误，不是失败

**如果 `stunMs_eff ≥ enemy.periodMs`**：立即返回 `permastunned`，`tMs = timeoutMs`。

**实测**：`stunMs_base ≥ periodMs` 时有效周期是 `∞`。近界情况也很陡——`stunMs_eff = 2399, periodMs = 2400` 给出 **2 400 000 ms** 的有效周期（慢 2 400 倍）。

**处置**：这是**系统 4 的数据错误**。系统 17 应把它报成"配置错误"，而不是一场失败——玩家无法通过任何配装修正它，因为任何 `RES` 都只能缩短眩晕，而 `stunMs_base ≥ periodMs` 时即使 80% 封顶也仍然危险。

**顺带一条对系统 4 的校验要求**：`stunMs_base < periodMs` 必须在加载期成立。

### E7 — 腐蚀的边界归属

**如果一击恰好落在 `corrosionOnsetMs`**：**按未腐蚀计**（属于 `pre`）。

`pre = min(total, floor(onset / period))` —— `floor` 让恰在 `onset` 的那一击落在 `pre` 里。**与系统 4 F6 完全一致**，因为两边用的是同一个表达式。

**实测**：`onset 20000, period 2100` → `floor(20000 / 2100) = 9` 击未腐蚀，第 10 击（`t = 21000`）起腐蚀。

### E8 — 时间线同一时刻的顺序

**如果玩家、随从、敌人在同一毫秒各出手一次**：`events[]` 的顺序固定为 **`playerHit → companionHit → enemyHit`**。

**理由**：`ttk === ttd` 正来自这种情况。若顺序不定，同一场战斗的两次回放视觉不同而判定相同，玩家会怀疑判定。顺序固定让回放可复现。

**这也意味着渲染层不能在 `enemyHit` 播放死亡动画前就播 `win`**——`win` 事件在时间线末尾，位于同一毫秒的 `enemyHit` 之后。

### E9 — `companion.DAMAGE = 0` 是合法配置

**如果随从伤害为 0**：`companionDpsMilli = 0`，等价于"没有随从"。**注意 `COMPANION_DAMAGE` 现应为 10**（系统 14 的 R2/W-1）；0 只是测试用的防御性配置。

**这是系统 14 未实现前的默认**，不是错误。系统 14 落笔后可能改为"随从必有伤害"，但本系统两种都接受。

### E10 — 玩家输出不可能是 0

**`playerDamage ≥ 1` 恒成立**（F1 的 `max(1, …)`），所以 `dealt(T)` 在 `T ≥ effAtkPeriod` 后必然增长。**不存在"永远打不动"导致除零或死循环的情况**——`ttk` 可能很大，但有限。

> 除非 `permastunned`，那时 `effAtkPeriod = ∞` 已在 R5 拦截。两条一起保证：**任何输入要么在有限步内给出结果，要么在具名错误上终止。**

### E11 — `enemy.damage = 0` 被系统 4 拒绝

**如果 `enemy.damage = 0`**：本系统按 F3 仍会算出 `hitTaken = 1`（`max(1, …)`）。**这是不可接受的行为**，因为 0 的自然语义是「这怪不打人」。

**处置：系统 4 的 `EnemyRow` 加载期校验必须拒绝 `damage < 1`。** 本系统据此把 `enemy.damage` 的下界写成 1。本系统**不**自行特例处理，因为那会与系统 4 F6（Boss 的同一个 `max(1, …)`）分叉。

> 这条记在此处而不是 Dependencies，因为它是**输入校验的边界**，属于本系统必须依赖上游保证的那一类。若系统 4 未加校验，本系统收到的 0 会静默变成"每击 1 点"。

## Dependencies

**上游（2 个，均有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **5** attributes-and-derived-stats | **硬** | `damage()`、`atkPeriodMs()`、`maxHp()`、`DR()`、`stunMs_eff()` 五个纯函数 | ✅ 系统 5 第 426 行已列本系统为下游 |
| **4** floor-and-boss-definitions | **硬** | `EnemyRow = {enemyId, family, slot, armor, hp, damage, periodMs, incomingPEN, stunMsBase}` | ✅ 系统 4 第 477 行已列本系统为下游；❌ **索引第 50 行漏了——本次已修** |

**下游（6 个）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **7** xp-and-levels | 硬 | `outcome`、`tMs` |
| **14** companion-and-stances | 硬 | `companionHits`、随从伤害贡献；**14 反向决定 `companion` 参数块** |
| **16** run-progression | 硬 | `outcome` 四值 |
| **17** failure-diagnosis | 硬 | `outcome` + `damageDealt`/`damageTaken`（区分败因轴） |
| **18** offline-simulation | 硬 | 整个 `resolveFloorCombat` |
| **23/24** rendering | 软 | `events[]` 时间线 |

**`15 boss-build-check` 不在下游表里。** 这是刻意的：两者**并列**。索引 C-3 的链把它们排成 `6 → … → 15`，但那是**执行顺序**，不是数据依赖。

**本系统要求上游做的（反向义务）**：

| 义务 | 理由 | 若未履行 |
|---|---|---|
| 系统 4：`EnemyRow.damage ≥ 1` | `max(1, …)` 让 0 变成每击 1 点（E11） | "不打人"的怪静默变成"每击 1 点" |
| 系统 4：`stunMs_base < periodMs` | 否则 `effAtkPeriod = ∞`（E6） | 玩家永久被控，无法靠配装修正 |
| 系统 4：`hp ≥ 1` | `hp ≤ 0` 让 `ttk = 0`，开场即赢（F5） | 该层无战斗 |
| 系统 5：`POW/SPD/VIT/HP ≥ 1` | `VIT = 0` 让减伤为 0 | 可接受但非预期 |
| 系统 14：`companion.PERIOD ≥ 200` | 否则随从 DPS 爆表 | 随从支配战斗 |

**本系统向他们承诺的**：

1. **纯函数**：同样输入永远同样输出，无时钟、无 RNG、无状态。
2. **结论 + 证据**：不只给布尔，给 `damageDealt`/`damageTaken`/`events[]`。
3. **四值 `outcome`**：系统 17 能区分"撑不住"与"清不掉"。
4. **时间线可回放**：系统 23/24 无需重算战斗。

**本系统明确不做的事**：

- 不合成属性（→ 系统 5）
- 不决定敌人数值（→ 系统 4）
- 不实现随从姿态（→ 系统 14）
- 不判定 Boss 墙（→ 系统 15）
- 不推进楼层（→ 系统 16）
- 不产生掉落（→ 系统 9）
- 不读时钟、不用随机数、不碰 DOM

## Tuning Knobs

**本系统自己的旋钮只有 3 个，其余全在上游。** 标注 `data file` 的必须外置到配置；本系统没有 `constant`。

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `TIMEOUT_SEC` | **60** | data file | 20–120 | 撤退/超时变慢，离线推进被单场战斗拖住；band 3 腐蚀窗口被拉长，`tank` 配装吃亏 | 高血量敌人永远清不掉；`tank` 配装（27 s）会被短判定误杀 |
| `COMPANION_DAMAGE` | **10** | 系统 14（W-1 已裁定，2026-12-07） | 8–12 | 随从支配战斗，玩家配装的重要性被稀释——违反 Pillar 4 | 随从变成纯装饰，"该带谁"的判断消失 |
| `COMPANION_PERIOD` | **1500** | 系统 14（已裁定） | 1000–2500 | 同上 | 同上 |

**`TIMEOUT_SEC = 60` 的依据**：实测最慢的合法胜局是 `tank` 配装（12/10/20/30/70）对 f5 的 **27 000 ms**。60 s 给它 2.2 倍余量，同时保证一场战斗的离线代价不超过 60 秒。

**不属于本系统的旋钮（指向，不复制）**：

| 旋钮 | 拥有者 |
|---|---|
| `BASE_POW` / `BASE_SPD` / `BASE_VIT` / `BASE_HP` / `BASE_RES`、`HP_PER_POINT`、`ARMOR_PER_VIT`、`ARMOR_K`、`ARMOR_CAP`、`CC_K`、`CC_CAP`、`PEN_CAP` | **系统 5**（本系统原样使用） |
| `armor` / `hp` / `damage` / `periodMs` / `incomingPEN` / `stunMs_base` | **系统 4**（`EnemyRow`） |
| `CORROSION_ONSET_SEC = 20` | **系统 4**（本系统接收为参数，不拥有） |

**旋钮相互作用**：

| 配对 | 交互 |
|---|---|
| `TIMEOUT_SEC` ↔ `CORROSION_ONSET_SEC` | 把 `TIMEOUT_SEC` 缩到 20 以下会让腐蚀永不生效——band 3 的设计被静默关掉 |
| `COMPANION_DAMAGE` ↔ 系统 5 的 `POW` | 随从伤害高于玩家 DPS 时，属性点投入失去意义 |
| `TIMEOUT_SEC` ↔ 离线推进速率 | 系统 18 一次缺席的预算 = 层数 × 每场时长；60 s × 多层会吃光缺席预算 |

> **`COMPANION_DAMAGE` / `COMPANION_PERIOD` 已不再是临时值（W-1 闭合，2026-12-24 复核）。** 系统 14 已落笔并裁定 `COMPANION_DAMAGE = 10`（约占玩家 DPS 43%）、`COMPANION_PERIOD = 1500`；为 3 时 guard 在 99% 的可赢格子里最优，姿态选择是假的。**本系统现在读 14 的这两个值，不再自带一份。** 姿态如何改变它们由 `StanceModifiers` 施加（R2b），不是改这两个常量。

## Visual/Audio Requirements

**本系统不渲染，但输出系统 23/24 回放所需的全部时间信息。** `Category: Gameplay` 按 `/design-system` 规则本节强制，已过 `art-director` 镜片（读 `design/art/art-bible.md` §2.3 状态 2 "遭遇 / 自动战斗"）。

| `events[].kind` | art bible 承载 | 约束 |
|---|---|---|
| `playerHit` | 攻击弧（§2.3 状态 2） | 提灯琥珀 |
| `companionHit` | 随从侧影轮廓 | 与玩家可区分，但**不引入新色** |
| `enemyHit` | 受击反馈 | **绝不用闪白**——§2.3 状态 2 明令，用提灯琥珀的**两帧色相偏移** |
| `win` / `retreat` / `timeout` | 状态转场 | 归系统 23/24；本系统只给时刻 |
| `permastunned` | **无** | 数据错误，不播动画 |

**art bible §2.3 状态 2 的原话**：「情绪目标：紧张的**旁观**，不是肾上腺素。玩家不该想按任何键。」本系统输出的 `events[]` 正是那个「怪物曲线剪影在提灯边缘进出的频率」的数据源——**本系统决定节奏，不决定外观**。

**同一毫秒的顺序必须可见**（E8）：`playerHit → companionHit → enemyHit` 在回放里要有先后，不能三帧叠在一起。否则 `ttk === ttd` 的那一场，玩家看到的是"同时死"而判定是撤退。

**声音**：无。本系统不产生声音事件；攻击音、受击音、死亡音归 `sound-designer`，触发点在系统 23/24。

## Game Feel

**本系统没有手感。** 它没有输入、没有响应、没有打击时机——所有手感属于系统 23/24 的回放层。

唯一间接的责任：`effAtkPeriod` 的最快值是 **200 ms**（`SPD = 50`，系统 5 F2 的硬底）。这决定了回放层最快每 200 ms 播一次攻击，低于这个速度动画会糊成一团。**这是给 `technical-artist` 的硬约束，不是手感设计。**

`/design-system` 规则：Game Feel 对 `Gameplay` 强制。本节写成"没有手感"而不是留占位符，是为了记录这个判断——读者看到空占位符会以为忘了写。

## UI Requirements

**本系统没有 UI。** 无面板、无按钮、无 HUD。

它给 UI 层的唯一数据是 `CombatOutcome`：

| 消费方 | 读什么 | 用来做什么 |
|---|---|---|
| **21** return-summary-panel | `outcome`、`tMs` | "这层打了多久" |
| **17** failure-diagnosis | `outcome` | 决定说哪句话（`retreat` → 防御；`timeout` → 输出；`permastunned` → 配置错误） |

**本系统不决定文案。** "撑不住"与"清不掉"该怎么说，归系统 17 与 `writer`。

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `systems-index.md` 第 50 行 | `Depends On` 加 `floor-and-boss-definitions` | ✅ **已修**（2026-12-02）——系统 4 第 477 行早已声明是 6 的上游，索引漏列 |
| **X2** | `floor-and-boss-definitions.md` 第 477 行 | 下游表的「未落笔」→ 指向 `combat-resolution.md` | ✅ 已修 |
| **X3** | `floor-and-boss-definitions.md` 第 487 行后 | 新增本系统反向要求的**三条加载期校验**：`damage ≥ 1`、`stunMs_base < periodMs`、普通怪 `hp ≥ 1` | ✅ 已写入，**但系统 4 的 R3 规格尚未加这些约束**——需在系统 4 重新审阅时落地 |

> **X3 是本 GDD 唯一未闭环的项。** 三条校验写进了系统 4 的「反向义务」段，但 R3 的 `EnemyRow` 字段规格本身没有变。写在那里是**给系统 4 的待办**，不是已经生效的校验。若系统 4 下轮复审不加，本系统的 E6/E11 与 F5 的 `hp ≥ 1` 边界都只是文档承诺。

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 |
|---|---|---|
| `attributes-and-derived-stats.md` | F1 | `damage = max(1, POW − floor(armor × (1 − PEN)))` — 本系统 F1 原样复制 |
| `attributes-and-derived-stats.md` | F2 | `atkPeriodMs = clamp(ceil(10000/SPD), 200, 2000)` — 本系统 F2 的基础项 |
| `attributes-and-derived-stats.md` | F3 | `DR = min(0.75, effArmor/(effArmor+50))`、`effArmor = max(0, floor(VIT×(1−incomingPEN)))` — 本系统 F3 原样复制 |
| `attributes-and-derived-stats.md` | F4 | `maxHp = HP × 10` — 本系统 F3 原样复制 |
| `attributes-and-derived-stats.md` | F7 | `stunMs_eff = max(ceil(base×20/100), ceil(base×40/(RES+40)))` — 本系统 F2 的眩晕项原样复制 |
| `attributes-and-derived-stats.md` | F6 | 五属性互不塌缩 — 本系统 E1 限定了它在"能打赢"前提下成立 |
| `attributes-and-derived-stats.md` | 第 426 行 | 下游表已列本系统为硬依赖 |
| `attributes-and-derived-stats.md` | 第 440 行 | 「系统 6 必须设置战斗时长上限」— 本系统用 `TIMEOUT_SEC` 履行 |
| `floor-and-boss-definitions.md` | R3 | `EnemyRow` 九字段形状 |
| `floor-and-boss-definitions.md` | F3 | `STUN_PROFILE = [[0,600,0],[0,800,800],[400,800,1200]]` |
| `floor-and-boss-definitions.md` | F6 | 腐蚀分段 `pre/post` 与边界归属 — 本系统 F6 与之完全一致 |
| `floor-and-boss-definitions.md` | 第 477 行 | 下游表已列本系统为硬依赖 |
| `systems-index.md` | 第 225 行 | C-3 推进链 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` — **执行顺序，不是数据依赖** |
| `systems-index.md` | 第 217 行 | C-1 墙与 RNG 无关 — 本系统不涉及（墙归 15） |
| `counter-rng.md` | R6 | `resolveBoss(build, bossDef)` 签名无 rng — 本系统 R8 与之同构 |
| `game-concept.md` | 第 111 行 | 「队伍自动寻路、开打、掉落。你在看，不在操作」— Player Fantasy 的依据 |
| `game-concept.md` | 第 227 行 | 「NOT 全程手动战斗」— 本系统不提供操作层 |
| `game-concept.md` | 第 541 行 | band 3 腐蚀 `CORROSION_ONSET_SEC = 20` — 本系统 F6 的落地 |
| `art/art-bible.md` | §2.3 状态 2 | 紧张旁观、提灯琥珀两帧色相偏移、**绝不用闪白** |

### 三处必须讲清的澄清（防误读）

**① 本系统不是系统 15 的上游。** 索引 C-3 的链把 `6 combat` 排在 `15 boss` 之前，那是**执行顺序**。系统 15 的 `resolveBoss` 独立实现墙的判定（系统 4 F6），**不消费**本系统的输出。读者会自然以为 6 是 15 的上游，因为它排在前面。

**② 本系统不实现「一层有多个敌人」。** `EnemyRow` 一行 = 一个敌人，一次 `resolveFloorCombat` 结算一个敌人。系统 4 R3 已说明「2–3 行是遭遇组合，同一时刻只有一个敌人在屏幕上」（art bible §6.3.1）。多敌流程归系统 10。

**③ 本系统的 `outcome` 四值与系统 4 F6 的 `checks[]` 词汇表不同。** 系统 4 用 `["survival","ttk","heal"]`，本系统用 `["win","retreat","timeout","permastunned"]`。两者服务不同目的：前者是**墙的诊断维度**，后者是**普通层的结算结果**。不要合并。

### 反向前提：本系统施加给下游的义务

| 义务 | 若未履行的后果 |
|---|---|
| 系统 14 必须输出 `{DAMAGE, PERIOD}` 两个整数 | 本系统只能吃临时值 |
| 系统 17 必须把 `permastunned` 报成配置错误 | 玩家看到的是"一场失败"，而实际无法靠配装修正 |
| 系统 18 必须按整数毫秒推进，不得缩放 `tMs` | 离线与在线分叉 |
| 系统 23/24 必须按 `events[]` 的 `t` 回放，不得自行重算 | 表现与判定分叉 |

### 版本与状态

| 项 | 值 |
|---|---|
| 本系统 GDD 版本 | 1（初稿，2026-12-02） |
| 待处理 | X3（系统 4 R3 的三条校验未加） |
| 本文档尚未独立审阅 | 是 |

## Acceptance Criteria

每条都可被 QA 独立验证：给定输入，断言输出。**下列全部字面量已在 2026-12-02 用可执行模型验证通过（23/23）。**

### A 组 — 伤害（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `dmg(12, 3, 0) === 9` | 字面量 |
| **AC2** | `dmg(12, 3, 500) === 11` | 字面量 |
| **AC3** | `dmg(1, 20, 0) === 1` | 触底 |
| **AC4** | `dmg(12, 20, 0) === 1` | 完全打不动 |
| **AC5** | `dmg(12, 5, 1000) === dmg(12, 5, 900)` | PEN 上钳 |
| **AC6** | `dmg(12, 5, −100) === dmg(12, 5, 0)` | PEN 下钳 |
| **AC7** | 任意 `POW ∈ [1,200]`、`armor ∈ [0,20]`、`PEN ∈ [−1000, 2000]`，`playerDamage ≥ 1` | 穷举 |

### B 组 — 攻击间隔与眩晕（F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC8** | `atkPeriod(10) === 1000` | 字面量 |
| **AC9** | `atkPeriod(50) === 200` | 上底 |
| **AC10** | `atkPeriod(1) === 2000` | 下底 |
| **AC11** | `stunEff(600, 8) === 500` | 字面量 |
| **AC12** | `stunEff(600, 160) === 120` | 80% 封顶 |
| **AC13** | `stunEff(600, 400) === 120` | 封顶后不再降（`max` 地板） |
| **AC14** | `effP(1000, 2400, 500) === 1264` | 字面量 |
| **AC15** | `effP(1000, 2400, 120) === 1053` | 字面量 |
| **AC16** | `effP(1000, 2400, 2400) === Infinity` | 永久控制 |
| **AC17** | `effP(1000, 2400, 0) === 1000` | 无控制时等于基础周期 |

### C 组 — 受伤（F3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC18** | `DRm(effArmor(10, 0)) === 166` | 字面量 |
| **AC19** | `DRm(effArmor(150, 0)) === 750` | 封顶 |
| **AC20** | `DRm(effArmor(10, 900)) === 19` | 破甲几乎废掉护甲 |
| **AC21** | `hitTaken(26, 166) === 22` | 字面量 |
| **AC22** | `hitTaken(26, 750) === 7` | 封顶后仍有 25% 伤害 |
| **AC23** | 任意 `DRpermille ≤ 750`、`damage ≥ 1`，`hitTaken ≥ 1` | 穷举；**永不完全免伤** |

### D 组 — 结算（F5）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC24** | 基础配装（12/10/10/10/10，RES 8）+ 随从 3/1500 vs f1 brute（armor3/hp60/dmg6/per2400）→ `outcome === "win"`, `tMs === 6000` | 字面量 |
| **AC25** | 同上 vs f5 brute（armor8/hp160/dmg14/per2300）→ `outcome === "retreat"`, `tMs === 20700` | 字面量 |
| **AC26** | 同上 vs f3 flank（armor5/hp90/dmg9/per2400/PEN100/stun600）→ `outcome === "win"`, `tMs === 12640` | 字面量 |
| **AC27** | AC26 的配装把 `RES` 改为 160 → `tMs === 10530`（更快，因为眩晕短） | 字面量 |
| **AC28** | 闭式结果与逐事件模拟在 5 敌人 × 5 `RES` 的 25 组上 `outcome` 与 `tMs` **完全相同** | 对照测试（阻塞） |
| **AC29** | `ttk === ttd` 的构造用例（玩家 10 伤/1000ms、敌人 30 血；敌人 50 伤/1000ms、玩家 100 血）→ `outcome === "retreat"`, `tMs === 3000` | E3 |
| **AC30** | `enemy.hp = 0` → `outcome === "win"`, `tMs === 0` | F5 边界 |
| **AC31** | 玩家永远打不动（`POW 1` vs `armor 20, hp 780`）→ `outcome === "timeout"`, `tMs === 60000` | 非 `permastunned` |

### E 组 — 腐蚀（F6）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC32** | `effArmor(10, 0) = 10` → 腐蚀后 `5`；`DRpermille 166 → 91`；`hitTaken(26) 22 → 24` | 字面量 |
| **AC33** | `onset 20000, period 2100` → `floor(20000/2100) === 9` 击未腐蚀 | 边界归属 |
| **AC34** | `corrosionOnsetMs === null` 时 `taken(T)` 与腐蚀版本在 `T < onset` 时相同 | 无腐蚀等价 |

### F 组 — 纯度与契约（R1、R8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC35** | `resolveFloorCombat` 的源码中 `Math.random` 出现次数 === 0 | `grep` |
| **AC36** | `resolveFloorCombat` 的 TypeScript 签名**不含 rng 参数** | 类型层面 |
| **AC37** | 同一 `CombatInput` 调用两次，`CombatOutcome` 深度相等 | 纯度 |
| **AC38** | `resolveFloorCombat` 在 `src/game/` 中零 import（除系统 5、4 的纯函数模块） | 零 DOM、零时钟 |
| **AC39** | `outcome` 的值域恰好是 `{"win","retreat","timeout","permastunned"}` 四值 | 闭集 |

### G 组 — 时间线（F7）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC40** | `events[].length === playerHits + companionHits + enemyHits + 1` | 计数 |
| **AC41** | `events[]` 按 `t` 非降序 | 排序 |
| **AC42** | 同一 `t` 内顺序为 `playerHit → companionHit → enemyHit` | E8 |
| **AC43** | `events[]` 最后一项的 `kind === outcome` 且 `t === tMs` | 终态 |

### H 组 — 边界与错误（E6、E11）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC44** | `stunMs_eff ≥ enemy.periodMs` → `outcome === "permastunned"`, `tMs === timeoutMs` | E6 |
| **AC45** | `companion.DAMAGE = 0` → 结果与 `companion.PERIOD = ∞` 相同 | E9 |
| **AC46** | `enemy.damage = 0` 传入 → 系统 4 加载期应已拒绝；本系统**不**特例处理（仍算 `hitTaken = 1`） | E11 |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| 战斗动画、粒子、音效 | 归系统 23/24 |
| 多层推进、遭遇组合 | 归系统 10 |
| Boss 墙的胜负 | 归系统 15 |
| 掉落、经验 | 归系统 9/7 |
| `permastunned` 的玩家文案 | 归系统 17 + `writer` |

> **AC28 是最重要的一条。** 闭式与模拟必须逐位一致——若不一致，就意味着闭式推导里有假设没被显式化（例如边界含不含），而那正是 C-3 要防的东西。**这条必须是阻塞性测试，不能是"抽查"。**

## Open Questions

| # | 问题 | 谁回答 | 何时 | 阻塞什么 |
|---|---|---|---|---|
| **OQ1** | **`TIMEOUT_SEC = 60` 与系统 4 的 `resolveTimeoutSec` 是同一个数吗？** 系统 4 F6 的墙用 `30/60/40` 秒，本系统用 60 秒。普通层与墙是否该有不同窗口？ | 用户 | 系统 15 设计时 | 若应统一，两处要改 |
| **OQ2** | **随从的 `DAMAGE`/`PERIOD` 最终由谁定？** 本系统用的是临时值 3/1500。系统 14 落笔前，这个值影响所有平衡测量 | 系统 14 | 系统 14 设计时 | 本系统 Tuning Knobs 的最终值 |
| **OQ3** | **一层有 2–3 个敌人时，是逐场结算还是合成一个「遭遇」？** 本系统只结算单敌。系统 10 决定流程时会影响离线推进的调用次数 | 系统 10 | 系统 10 设计时 | 系统 18 的推进预算 |
| **OQ4** | **`X3` 的三条加载期校验何时加进系统 4 的 R3？** 现在只写在「反向义务」段，R3 字段规格未变 | 用户 | 系统 4 重新审阅时 | E6/E11/AC46 的实际生效 |
| **OQ5** | **`permastunned` 玩家该看到什么？** 本系统给 `outcome`，文案归 17 + `writer`。但这是**配置错误**，玩家无从修正 | 用户 + writer | 系统 17 设计时 | 不阻塞本系统 |
| **OQ6** | **`tank` 配装过 f5 要 27 s——band 0 的普通层是否太慢？** 27 秒看一层，挂机推进 100 层就是 45 分钟。这是可接受的挂机节奏还是太慢？ | 用户 | Stage A 实测 | 系统 4 的敌人数值与 `TIMEOUT_SEC` |
| **OQ7** | **`SPD` 的 200 ms 硬底在普通战斗里是否太紧？** `SPD 50` 之后每点只缩短不到 4 ms（系统 5 F2）。本系统 E2 已记录 POW 支配 SPD，但是否需要让高 SPD 有别的出口？ | 用户 | Stage A | 不阻塞 MVP |

### 已被本次设计关闭的问题

| 旧问题 | 关闭方式 |
|---|---|
| 「战斗用逐帧模拟还是闭式」 | **闭式**（Overview + F5）：1 Hz 与 60 Hz 逐位一致，AC28 验证 |
| 「血量归零算什么」 | **`retreat`**，与超时并列的两个败因（R5）——Pillar 1 的落地 |
| 「`VIT`/`HP` 在战斗里有没有用」 | 有，但**只在输出足够时**（E1）。这是 Pillar 4 的正确行为，不是缺陷 |
| 「战斗要不要读 RNG」 | **不读**，签名里没有（R8），与 `counter-rng` R6 同构 |
| 「同刻三方出手谁赢」 | `ttk === ttd` 判 `retreat`（E3 + F5 判决顺序） |
| 「腐蚀只对 Boss 15 吗」 | **不是**，普通战斗也按时间生效（R9 + F6），否则 band 3 对 95% 的游戏时间无效 |
| 「`enemy.damage = 0` 怎么办」 | 系统 4 加载期拒绝 `damage < 1`（E11），本系统不特例处理 |

### 本文档自身的状态

| 项 | 值 |
|---|---|
| 八节完成度 | 8/8（+ Summary 与 5 个可选节） |
| 已独立审阅 | **否**。设计者不得在自己的会话内提供 `/design-review` |
| 下一步 | Phase 5（CD-GDD-ALIGN 门、注册表、systems-index、`active.md`），然后在**新会话**里跑 `/design-review design/gdd/combat-resolution.md` |
