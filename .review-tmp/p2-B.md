<!-- combat-resolution.md -->
## Summary

本系统结算**一场普通层战斗**：一个玩家、一个随从，对一个敌人。它是纯函数，输出"谁赢、打了几刀、每刀在哪一毫秒、玩家剩多少血"，不模拟每一帧。墙（Boss）不归它——那是系统 15。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `attributes-and-derived-stats`（系统 5）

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
  };
  enemy: EnemyRow;       // 系统 4 的 R3 形状，原样传入
  timeoutSec: int;
  corrosionOnsetSec: int | null;   // band 2 传 20，其余传 null
}
```

**玩家字段全部来自系统 5 的 F5 合成结果，本系统不做属性合成。** `PEN` 是千分比整数（系统 3 的约定），本系统只在 F1 里把它钳到 `[0, 900]`。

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
| **14** companion-and-stances | 随从的伤害贡献 | `companionHits` 与 `companion.DAMAGE × companionHits` |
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
| `enemy.periodMs` | int | 2100–2400 | data file | 敌人攻击间隔 |
| `effAtkPeriod` | int \| ∞ | 200–2 400 000 | calculated | 摊薄后的有效攻击间隔 |

**Output Range:** `200` 到 `2 400 000`（`stunMs_eff = 2399`、`periodMs = 2400` 时）。**达到或超过敌方周期则 `∞`。**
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

> **占空比模型的前提是 `stunMs_eff < periodMs`。** 这个假设在系统 4 F3 的数据下成立——最长 `stunMs_base` 是 1200 ms，最短 `periodMs` 是 2100 ms，且 `stunMs_eff ≤ stunMs_base`（减控只会缩短）。**若将来出现 `stunMs_base > periodMs` 的敌人，那条数据是错的**——敌人无法在同一时刻既攻击又眩晕。系统 4 的加载期校验应加 `stunMs_base < periodMs`。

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
playerDpsMilli    = effAtkPeriod is finite ? floor(playerDamage × 1000 / effAtkPeriod) : 0
companionDpsMilli = floor(companion.DAMAGE × 1000 / companion.PERIOD)
totalDpsMilli     = playerDpsMilli + companionDpsMilli
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `companion.DAMAGE` | int | 0–50 | data file（**临时值**，待系统 14） | 随从每击 |
| `companion.PERIOD` | int | 200–5000 | data file（**临时值**） | 随从间隔 |

**Output Range:** `0` 到约 `200 000`（伤害/毫秒 × 1000）。
**Example:** `playerDamage 9, effAtkPeriod 1000` → `9 000`；随从 `3/1500` → `2 000`；合计 `11 000` = 每秒 11 点。

**边界:** `companion.DAMAGE = 0` → `companionDpsMilli = 0`，即「没有随从」——合法配置（系统 14 未实现前）。`effAtkPeriod = ∞` 已被 R5 拦截，此处 `0` 分支只是防御性穷尽。

### F5 — 结束时刻求解（闭式）

The resolution formulas are defined as:

```
dealt(T) = floor(T / effAtkPeriod) × playerDamage + floor(T / companion.PERIOD) × companion.DAMAGE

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
  {t: k × companion.PERIOD,  kind: "companionHit", v: companion.DAMAGE} for k = 1..companionHits,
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
| `COMPANION_DAMAGE` | **3** | data file（**临时**，待系统 14） | 0–20 | 随从支配战斗，玩家配装的重要性被稀释——违反 Pillar 4 | 随从变成纯装饰，"该带谁"的判断消失 |
| `COMPANION_PERIOD` | **1500** | data file（**临时**，待系统 14） | 500–5000 | 同上 | 同上 |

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

> **`COMPANION_DAMAGE` / `COMPANION_PERIOD` 是临时值，不是设计结论。** 它们会在系统 14 落笔时被替换——14 决定姿态如何改变这两个数。本系统只要求 14 输出 `{DAMAGE, PERIOD}` 这一对，不关心它怎么算。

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



<!-- xp-and-levels.md -->
## Summary

本系统把战斗结果变成等级。每一场战斗给一份 XP，XP 满一级就加一级并给一个可花的属性点；等级在 `level_cap` 处硬停，溢出的 XP 被丢弃。它是 Pillar 6 在等级维度上的执行者——「再挂一天」不会让你更强，因为你的等级已经到顶了。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions`（4）、`combat-resolution`（6）

## Detailed Design

### Core Rules

**R1 — 本系统拥有 `levels` 片的全部三个字段，并且是它唯一的写者。**

```ts
interface LevelsSlice {
  level: int;          // 1 … levelCap
  xp: int;             // 0 … xpToNext(level) − 1，撞顶时恒为 0
  unspentPoints: int;  // 0 … level − 1
}
```

系统 12 通过调用 `spendPoint(state)` 修改 `unspentPoints`，**不直接写片**。

> **为什么整片归 7 而不是拆成 `levels` + `points`（2026-12-02 决定）。** 拆片会让 `level`、`xp`、`unspentPoints` 三者的**不变量**跨两个片，而 `parse` 只有一个作者、只能校验自己片内的东西——拆开后「`unspentPoints ≤ level − 1`」就无人校验。整片归 7 则 12 花的点由 7 的 `parse` 把关。12 本来也没有第二样东西要存。

**R2 — XP 只从两处来，且都由战斗结果驱动。**

```ts
grantXP(state, enemy.xpReward, levelCap) -> LevelsSlice
```

调用方在 `CombatOutcome.outcome ∈ {"win", "retreat"}` 时调用；`timeout` 与 `permastunned` **不给 XP**。

> **为什么 `retreat` 给、`timeout` 不给。** 撤退意味着「你打到了它」，你受伤了、你推进了；超时意味着「你连它都够不着」。概念第 161 行要求败北给 XP，要的是「卡关时还能练一点」——而卡关的人通常**不是**超时，是撤退。给超时 XP 会让「清不掉的层」变成刷 XP 的农场，那正是 Pillar 6 要堵的东西换了个形状。

**R3 — 升级是循环，不是一次判定。**

```
while level < levelCap and xp >= xpToNext(level):
    xp -= xpToNext(level)
    level += 1
    unspentPoints += 1
```

实测：`L1 + 120 XP → L3`（`xpToNext(1) = 40`、`xpToNext(2) = 80`，正好两级）。

**R4 — 撞顶后 XP 被丢弃，`xp` 归零。**

```
if level >= levelCap:
    discarded = xp
    xp = 0
```

这是 `level_cap` 的执行点，也是 Pillar 6 的落地。**丢弃而不是保留**，否则「卡在墙前挂机」会变成跨 band 的跳级。

**R5 — 等级只能升不能降。**

没有任何规则会降低 `level` 或 `xp`。`unspentPoints` 只由 12 的 `spendPoint` 减少。respec（系统 12）退还点数但**不降等级**。

### States and Transitions

`level` 的转移是单向的：

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| `level = L`，`xp + gain < xpToNext(L)` | `grantXP` | 不变 | `xp += gain` |
| `level = L`，`xp + gain ≥ xpToNext(L)` | `grantXP` | `L+1` | `xp -= xpToNext(L)`，`unspentPoints += 1`，继续循环 |
| `level = levelCap` | `grantXP` | 不变 | `xp = 0`，溢出丢弃 |
| 任意 | `spendPoint`（归 12） | 不变 | `unspentPoints -= 1` |
| 任意 | `bandIndex` 变化（系统 16） | 不变 | `levelCap` 改变 → 升级重新可用 |

**`level` 永不下降**，没有从 `L+1` 回到 `L` 的转移。

> **`bandIndex` 变化是唯一能让「撞顶」失效的事件。** 玩家过了 Boss 5，`bandIndex` 从 0 变 1，`levelCap` 从 20 变 30，于是他又能升级了。**这不是「保留的 XP 被释放」**——撞顶时 XP 已被丢弃（R4），所以他只能从 0 开始积累。这个选择让「卡在墙前挂机」完全无收益，也让过墙后的进度真实反映过墙后的战斗。

### Interactions with Other Systems

**上游（2 个系统，3 个接口）**：

| 系统 | 提供什么 | 本系统如何使用 |
|---|---|---|
| **4** floor-and-boss-definitions | `levelCap`（按 `bandIndex` 取）、`EnemyRow.xpReward`（**新增字段**） | R4 的上限；R2 的 `gain` |
| **6** combat-resolution | `CombatOutcome.outcome` | R2 决定是否给 XP |

**下游（4 个）**：

| 系统 | 它要什么 | 本系统给什么 |
|---|---|---|
| **12** attribute-points-and-respec | 可花的点数 | `unspentPoints`，通过 `spendPoint()` |
| **5** attributes-and-derived-stats | 总点数 | `level − 1`（间接，经由 12） |
| **16** run-progression-stall-and-band-gate | **不消费任何值**（R6：16 不读等级，Boss 是门、`levelCap` 全部由本系统征税） | — （本系统只是必须在撞顶处真的丢 XP，这是 16 的 Pillar 6 前提；见反向前提） |
| **18** offline-simulation | 可重放的纯函数 | `grantXP` |

**本系统新增的 `EnemyRow` 字段**：`xpReward: int`。系统 4 的 R3 表要从 9 个字段变成 10 个。

> **这是本 GDD 提出的唯一一个数据形状改动。** 它是必要的：XP 若从 `hp`/`armor` 推导（选项 [C]），那么「同层不同敌人给不同 XP」这个设计自由就消失了，而且推导公式会重复系统 4 已经做过的平衡工作。让它成为字段，系统 4 就能为每个敌人独立定价。

## Formulas

### F1 — 升级所需 XP

The xpToNext formula is defined as:

```
xpToNext(L) = XP_BASE × L
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `L` | int | 1 … `levelCap − 1` | calculated | 当前等级 |
| `XP_BASE` | int | 20–80 | data file | 每级的成本系数 |
| `xpToNext(L)` | int | 40 … 3120 | calculated | 升到 `L+1` 所需 XP |

**Output Range:** `XP_BASE` 到 `XP_BASE × (levelCap − 1)`。band 0：40…760；band 2：40…1560。
**Example:** `XP_BASE 40`：`L1` 需 40，`L19` 需 760；`L20` 撞顶，不再需要。

**累计需求：**

| 等级 | 累计 XP | band |
|---|---|---|
| L5 | 400 | 0 |
| L10 | 1 800 | 0 |
| L15 | 4 200 | 0 |
| **L20** | **7 600** | 0 末 |
| L25 | 12 000 | 1 |
| **L30** | **17 400** | 1 末 |
| L35 | 23 800 | 2 |
| **L40** | **31 200** | 2 末 |

**每个 band 的增量**：band 0 需 7 600，band 1 需 9 800（**×1.29**），band 2 需 13 800（**×1.41**）。

> **这两个倍数是线性曲线的正确副产品。** 一次函数在更高等级上的累计是二次的，所以每个 band 比前一个贵 29–41%——**平滑递增，没有指数爆炸**。若换成指数曲线，band 2 / band 1 的比会是 3–5 倍，而那时「打完 band 1 的正常节奏」与「打完 band 2」会差到无法用同一套敌人 XP 定价。

**边界:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| `L = 1` | 40 | ✅ |
| `L = levelCap − 1` | `40 × 19 = 760` | ✅ 最后一级的成本 |
| `L ≥ levelCap` | **永不调用**（R4 已拦截） | — |
| `XP_BASE = 0` | 恒为 0 → 每次 `grantXP` 直接撞顶 | ❌ **必须拒绝**，见 D3 |

### F2 — 施加 XP

The grantXP formula is defined as:

```
grantXP(level, xp, unspentPoints, levelCap, gain):

  # 0. 入口校验
  if not isNonNegativeInteger(gain):  throw RangeError('gain-invalid')
  if level > levelCap:                return { overCap: true }        ← 见 D1

  # 1. 已撞顶：直接丢弃
  if level >= levelCap:
      return { level, xp: 0, unspentPoints, gained: 0, discarded: gain }

  # 2. 升级循环
  xp = xp + gain
  gained = 0
  while level < levelCap and xp >= xpToNext(level):
      xp = xp - xpToNext(level)
      level = level + 1
      unspentPoints = unspentPoints + 1
      gained = gained + 1

  # 3. 撞顶后丢弃剩余
  discarded = 0
  if level >= levelCap:
      discarded = xp
      xp = 0

  return { level, xp, unspentPoints, gained, discarded }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `gain` | int | 0 … 1 000 000 | data file（`EnemyRow.xpReward` 或离线批量） | 本次获得的 XP |
| `level` | int | 1 … `levelCap` | data（`levels` 片） | 当前等级 |
| `xp` | int | 0 … `xpToNext(level) − 1` | data | 当前级内 XP |
| `unspentPoints` | int | 0 … `level − 1` | data | 未花点数 |
| `gained` / `discarded` | int | 0 … `levelCap` | calculated | 升了几级 / 丢了多少 XP |

**Output Range:** `level` 单调不减；`xp` 恒在 `[0, xpToNext(level) − 1]`；`unspentPoints ≤ level − 1`。
**Example:** `L19, xp 0, cap 20, gain 800` → `xpToNext(19) = 760`，扣 760 升到 20，剩 40；`level >= cap` → 丢弃 40 → **`{level: 20, xp: 0, unspentPoints: 19, gained: 1, discarded: 40}`**。

**边界（全部实测）:**

| 输入 | 结果 |
|---|---|
| `gain = 0` | 全部不变 |
| `gain = 39` | `L1, xp 39`，未升级 |
| `gain = 40` | `L2, xp 0, points 1` |
| `gain = 41` | `L2, xp 1, points 1` |
| `L = cap` | `xp 归 0`，`gained 0`，`discarded = gain` |
| `L = 1, gain = 10 000` | `L20, xp 0, points 19, discarded 2 400` |
| `cap = 1` | 开局即撞顶，全部丢弃 |
| `gain = −1 / 1.5 / NaN` | 抛 `RangeError('gain-invalid')` |

**不变量（`parse` 必须校验）:**

```
1 ≤ level ≤ levelCap
unspentPoints ≤ level − 1
0 ≤ xp < xpToNext(level)        （level < levelCap 时）
xp = 0                           （level = levelCap 时）
```

> **`unspentPoints ≤ level − 1` 是本系统能校验的最强条件。** 实际的不变量是 `unspentPoints = level − 1 − spentPoints`，而 `spentPoints` 归系统 12、不在本片里——所以本系统只能检查上界。**下界无法检查**：一个被 12 花掉更多点的存档（`unspentPoints` 为负）必须由 12 的 `parse` 或本系统的 `parse`（12 通过 `spendPoint` 写入，所以负值会在本系统这里被拒）拦住。

### F3 — 撞顶判定

The capped formula is defined as:

```
isCapped(level, levelCap) = level >= levelCap
```

**Variables:**

| Variable | Type | Range | Source |
|---|---|---|---|
| `level` | int | 1 … `levelCap` | data |
| `levelCap` | int | 20 / 30 / 40 | 系统 4 F5 |

**用途**：系统 16 判断「本 band 还能不能升级」；UI 显示「已满」。
**边界:** `level = levelCap − 1` → `false`（还能升一级）；`level = levelCap` → `true`。

### D — 三处必须拒绝的输入（不是静默修正）

**D1 — `level > levelCap` 由 `parse` 拒绝。**

实测 `L25 / cap20` 给出 `unspentPoints 24`，但 cap 只允许 19 点——**多发了 5 点**。这个状态只可能来自：调低了 `level_cap` 曲线、存档来自旧版本、或手动改档。三者都该被拒绝为 `slice-malformed`，而不是静默接受一个超发的点数池。

**D2 — `gain` 非非负整数时抛 `RangeError('gain-invalid')`。**

实测 `−1`、`1.5`、`NaN` 全部被拦。**不做静默钳制**——负 XP 奖励是数据错误，不是「不给 XP」。

**D3 — `XP_BASE = 0` 由加载期拒绝。**

`xpToNext` 恒为 0 会让每次 `grantXP` 直接撞顶（被 `level < levelCap` 挡住的空循环），配置无意义。

## Dependencies

**上游（2 个）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **4** floor-and-boss-definitions | **硬** | `levelCap`（按 `bandIndex` 取）；`EnemyRow.xpReward`（**新增字段**） | ✅ 系统 4 第 478 行已列本系统为下游 |
| **6** combat-resolution | **硬** | `CombatOutcome.outcome` 四值 | ✅ 系统 6 第 177 / 535 行已列本系统为下游 |

> **本系统不读系统 5。** 索引第 51 行与第 130 行把 `attributes-and-derived-stats` 列为本系统的上游，那是**方向反了**：链条是 **7 产出 `level` → 12 消费它产出点数 → 5 消费点数**。系统 5 是下下游。已修正索引。

**下游（4 个）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **12** attribute-points-and-respec | **硬** | `unspentPoints`（经 `spendPoint()`） |
| **16** run-progression-stall-and-band-gate | **反向前提（无代码依赖）** | **不调用 `isCapped`**。系统 16 不读等级；它只依赖本系统的一条事实——`isCapped` 在撞顶处**真的丢弃** XP，Pillar 6「等待不产生等级强度」才成立（见 X4） |
| **18** offline-simulation | **硬** | `grantXP` |
| **5** attributes-and-derived-stats | **间接** | 不直接读；`level − 1` 经 12 传给它 |

**本系统要求上游做的（反向义务）**：

| 义务 | 理由 | 若未履行 |
|---|---|---|
| 系统 4 新增 `EnemyRow.xpReward ≥ 0` | R2 的唯一 XP 来源 | 无 XP 可得，等级永远 1 |
| 系统 4 的 `lootBand` 必须按 band 锁定 | E1：本系统封 XP，封不住掉落 | `level_cap` 只是半个洞 |
| 系统 6 的 `outcome` 四值必须是闭集 | R2 按值决定是否给 XP | 无法区分 `win`/`retreat` 与 `timeout` |

**本系统向他们承诺的**：

1. `level` 单调不减，`1 ≤ level ≤ levelCap`
2. `unspentPoints ≤ level − 1` 恒成立
3. 撞顶后 `xp = 0`，无残留
4. 纯函数，可被离线重放

**本系统明确不做的事**：不合属性（→ 5）、不加点（→ 12）、不掉落（→ 9）、不判战斗（→ 6/15）、不读时钟、不用 RNG。

## Tuning Knobs

**本系统只有一个真旋钮：`XP_BASE`。**

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `XP_BASE` | **40** | data file（**版本化常数**，见 E7） | 20–80 | 到顶更慢，band 0 内挂机时长拉长；但撞顶后无收益，所以只是让「升满」更晚 | 到顶更快，玩家很快撞顶然后无事可做；若快到「打几场就满」，等级失去作为进度轴的意义 |

**不属于本系统的旋钮（指向，不复制）**：

| 旋钮 | 拥有者 | 说明 |
|---|---|---|
| `level_cap = 20 + 10 × bandIndex` | **系统 4**（F5） | 本系统只读它 |
| `EnemyRow.xpReward` | **系统 4**（R3，**新增字段**） | 本系统只读它 |
| `HP_PER_POINT`、`ARMOR_PER_VIT` 等 | **系统 5** | 与本系统无关 |

**`XP_BASE = 40` 的依据**：它让「一个给 40 XP 的敌人 = 一级」，这在早期是一个自然的锚点（L1 → L2 正好一场）。但它**不是**节奏结论——「一场战斗」有多长、一层有几场，都还没定（系统 10 未落笔）。

**旋钮相互作用**：

| 配对 | 交互 |
|---|---|
| `XP_BASE` ↔ `EnemyRow.xpReward` | 只有两者的**比值**有意义。`XP_BASE` 翻倍而 `xpReward` 不变 = 到顶慢一倍 |
| `XP_BASE` ↔ `level_cap` | 若 band 0 的累计需求（7 600）远大于 band 0 的总 XP 产出，玩家永远到不了顶 → `level_cap` 形同虚设（Pillar 6 仍成立，但「到顶」这个反馈永远不出现） |
| `XP_BASE` ↔ 系统 13 的 essence | XP 与 essence 是**两条并行的进度轴**（索引第 20 行）。**这是本系统的首要风险所在（CD-GDD-ALIGN F2）**，不是一条平行说明：若 XP 先到顶，玩家会转而刷 essence，此时 Pillar 6 的防线全压在系统 13 的定价上——**本系统堵住了等级这条通道，而强度从另一条通道继续流出。** 这必须在系统 13 设计时与 essence 费率一起校准（OQ4） |

> **三条相互作用都指向同一个未解问题**：本系统的旋钮不能单独校准。它必须与系统 4 的 `xpReward`、系统 10 的「一层几场」、系统 13 的 essence 定价**一起**由 Stage A 实测决定。当前值 40 是形状锚点，不是平衡结论。

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `systems-index.md` 第 51 行 | `Depends On` 去掉 `attributes-and-derived-stats` | ✅ **已修**（2026-12-03）——方向反了，系统 5 是下下游 |
| **X2** | `systems-index.md` 第 130 行 | 「← 5, 6, 4」→「← 6, 4」 | ✅ 已修 |
| **X3** | `floor-and-boss-definitions.md` R3 | `EnemyRow` 新增第 10 个字段 `xpReward: int` | ❌ **未落地** — 需在系统 4 复审时加进 R3 的表 |
| **X4** | `state-envelope-and-migrations.md` C-4 | `levels` 片的拥有者标注从「7 / 12」改为「7（12 通过 `spendPoint` 写入）」 | ❌ **未落地** — 需在信封复审时改 |

> **X3 是本系统唯一必需的形状改动。** 没有 `xpReward`，本系统没有 XP 来源。它是系统 4 的 R3 表从 9 字段变 10 字段的唯一理由。
>
> **X4 是所有权澄清，不是形状改动。** 信封现在写「7 xp-and-levels / 12 attribute-points」共管，而一个片只有一个 `make`/`parse`。本系统据此声明整片归 7，12 通过 `spendPoint()` 写入。

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 |
|---|---|---|
| `game-concept.md` | 552 | `level_cap(bandIndex) = 20 + 10 × bandIndex` → 20/30/40 |
| `game-concept.md` | 581 | 「属性点分配（每级一点）」 |
| `game-concept.md` | 161 | 「败北是否给 XP/掉落 → **给**（按本层普通怪速率）」 |
| `game-concept.md` | 158 / 163 | 宝箱 30 上限只封宝箱，XP 与掉落继续 |
| `game-concept.md` | 370 | 离线 XP 必须分段向前模拟，不是 `elapsed × rate` |
| `game-concept.md` | 213 | Pillar 6 同时要求 `level_cap` **与** band-locked 掉落 |
| `floor-and-boss-definitions.md` | F5 | `levelCap = 20 + 10 × bandIndex` |
| `floor-and-boss-definitions.md` | 446 | 「`levelCap` 撞顶时上限照常执行，不加等级」 |
| `floor-and-boss-definitions.md` | 492 | 「**系统 7 必须定义 `levelCap` 撞顶后 XP 的去向**」← 本系统 R4 回答 |
| `floor-and-boss-definitions.md` | 478 | 下游表已列本系统为硬依赖 |
| `combat-resolution.md` | R5 | `outcome` 四值 `{win, retreat, timeout, permastunned}` |
| `combat-resolution.md` | E6 | `permastunned` 是数据错误，不是失败 ← 本系统 E3 据此不给 XP |
| `combat-resolution.md` | 177 / 535 | 下游表已列本系统为硬依赖 |
| `state-envelope-and-migrations.md` | C-4 | `levels` 片 = `{level, xp, unspentPoints}` |
| `art/art-bible.md` | §3.4 | UI 形状语法：刻意不像世界 |

### 三处必须讲清的澄清（防误读）

**① 本系统的核心职责是上限，不是升级。** 升级是一段 6 行的循环；上限是 Pillar 6 的执行点。读者若只看到「加等级」会低估本系统——它是**唯一**能执行「等待无效」的系统。

**② 撞顶丢弃 XP 不是惩罚，是设计的全部。** 保留溢出会让「卡墙挂机」变成跨 band 跳级。玩家损失的是**已经到不了的 XP**，不是他挣来的东西。

**③ 系统 5 不是本系统的上游。** 索引曾经这么写。链条是 7 → `level` → 12 → `unspentPoints` → 5。已修正。

### 反向前提：本系统施加给下游的义务

| 义务 | 若未履行的后果 |
|---|---|
| 系统 12 必须调用 `spendPoint()`，不得直接写 `levels` 片 | 不变量 `unspentPoints ≤ level − 1` 无人把关 |
| 系统 16 不读等级、也不调用 `isCapped()`（R6：Boss 是门、`levelCap` 全部由本系统征税）——**但本系统必须保证 `isCapped()` 在撞顶处真的丢 XP** | 若 `isCapped` 只钳住等级显示、仍累积 XP，则「撞顶后等待仍能换强度」复活，Pillar 6 的前提崩塌（系统 16 记为 X4） |
| 系统 18 必须用 `while` 语义的 `grantXP`，不得自行实现升级 | 离线与在线分叉 |
| 系统 21/25 必须区分三种经验条状态（未满 / 差一点 / 已满） | 玩家在撞顶时以为还差一点，继续挂机 |

### 版本与状态

| 项 | 值 |
|---|---|
| 本系统 GDD 版本 | 1（初稿，2026-12-03） |
| 待处理 | X3（`EnemyRow.xpReward` 未加进系统 4 的 R3）、X4（信封 C-4 的拥有者标注未改） |
| 本文档尚未独立审阅 | 是 |

## Acceptance Criteria

每条都可被 QA 独立验证。**下列全部字面量已在 2026-12-03 用可执行模型验证通过（15/15）。**

### A 组 — 曲线（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `xpToNext(1) === 40` | 字面量 |
| **AC2** | `xpToNext(19) === 760` | 字面量；band 0 最后一级 |
| **AC3** | 累计到 L20 需 `7 600` XP | 求和 |
| **AC4** | 累计到 L30 需 `17 400`，L40 需 `31 200` | 求和 |
| **AC5** | `XP_BASE = 0` → 加载期拒绝 | D3 |

### B 组 — 升级（F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC6** | `L1, xp 0, cap 20, gain 40` → `{level:2, xp:0, unspentPoints:1, gained:1, discarded:0}` | 字面量 |
| **AC7** | `L1, gain 39` → `{level:1, xp:39, unspentPoints:0, gained:0}` | 差 1 不升级 |
| **AC8** | `L1, gain 41` → `{level:2, xp:1, unspentPoints:1}` | 溢出 1 保留 |
| **AC9** | `L1, gain 120` → `{level:3, xp:0, unspentPoints:2, gained:2}` | **一次跨两级** |
| **AC10** | `L19, xp 0, cap 20, gain 800` → `{level:20, xp:0, unspentPoints:19, gained:1, discarded:40}` | 撞顶丢弃 |
| **AC11** | `L20, cap 20, gain 1000` → `{level:20, xp:0, gained:0, discarded:1000}` | 已撞顶全丢 |
| **AC12** | `L1, gain 10000` → `{level:20, xp:0, unspentPoints:19, gained:19, discarded:2400}` | 离线批量（E2） |
| **AC13** | `cap = 1, L1, gain 100` → `{level:1, xp:0, gained:0, discarded:100}` | 开局即撞顶 |

### C 组 — 输入校验（D1、D2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC14** | `gain = −1` → 抛 `RangeError('gain-invalid')` | 字面量 |
| **AC15** | `gain = 1.5` → 抛 `RangeError('gain-invalid')` | 字面量 |
| **AC16** | `gain = NaN` → 抛 `RangeError('gain-invalid')` | 字面量 |
| **AC17** | `level = 25, levelCap = 20` → `{overCap: true}`，不静默接受 | D1 |
| **AC18** | `parse` 拒绝 `level > levelCap` 为 `slice-malformed` | D1 |
| **AC19** | `parse` 拒绝 `level = levelCap && xp > 0` 为 `slice-malformed` | E6 |

### D 组 — 不变量（F2 末）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC20** | 任意合法输入后 `1 ≤ level ≤ levelCap` | 穷举 |
| **AC21** | 任意合法输入后 `unspentPoints ≤ level − 1` | 穷举 |
| **AC22** | `level < levelCap` 时 `0 ≤ xp < xpToNext(level)` | 穷举 |
| **AC23** | `level = levelCap` 时 `xp === 0` | 穷举 |
| **AC24** | 连续 1000 次随机 `grantXP`，`level` 单调不减 | 性质测试 |

### E 组 — 撞顶与 band（F3、R4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC25** | `isCapped(19, 20) === false` | 字面量 |
| **AC26** | `isCapped(20, 20) === true` | 字面量 |
| **AC27** | `bandIndex` 从 0 变 1 后，L20 的 `isCapped` 变 `false`，且 `xp` 从 0 开始（不释放） | 状态转移表 |
| **AC28** | 撞顶后连续 100 场战斗，`level` 与 `unspentPoints` 均不变 | 核心断言（Pillar 6） |
| **AC29** | `discarded` 累计等于撞顶后所有 `gain` 之和 | 守恒 |

### F 组 — 纯函数与契约

| # | 断言 | 验证方式 |
|---|---|---|
| **AC30** | `grantXP` 源码中 `Math.random` 与 `Date.now` 出现次数 === 0 | `grep` |
| **AC31** | 同一输入调用两次，结果深度相等 | 纯度 |
| **AC32** | `grantXP` 签名不含 rng 参数 | 类型层面 |
| **AC33** | 系统 12 的写入路径只有 `spendPoint()`（`levels` 片无其他写者） | 代码审查 |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| 节奏（「到 L20 要多久」） | 依赖系统 10「一层几场」，尚未设计 |
| 升级动画/音效 | 归系统 21/25 |
| 属性点如何花 | 归系统 12 |
| 掉落是否按 band 锁 | 归系统 4 的 `lootBand`（E1 的跨系统约束） |

> **AC28 是最重要的一条。** 「撞顶后 100 场战斗什么都没变」就是 Pillar 6 在等级维度上的全部内容。它必须是阻塞性测试。



<!-- equipment-and-statblock.md -->
## Summary

本系统把「穿在身上的三件装备」变成一个可被系统 5 消费的 `StatBlock`——五个属性的平加之和 `Σflat`，加一个破甲千分比。它同时持有两份快照：当前穿着的，和上次提交给 Boss 的。后者是 Pillar 5 的全部载体。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `attributes-and-derived-stats`（5）、`item-and-affix-model`（3）

## Detailed Design

### Core Rules

**R1 — `StatBlock` 是本系统的唯一输出形状。**

```ts
interface StatBlock {
  flat: { POW: int; SPD: int; RES: int; VIT: int; HP: int };  // Σflat，每项 ≥ 0
  pct:  { POW: int; SPD: int; RES: int; VIT: int; HP: int };  // Σpct 千分比，MVP 恒 0
  PEN_permille: int;                                          // 0 … 900
}
```

**三个字段都归本系统定义，但只有 `flat` 与 `PEN_permille` 在 MVP 里有非零值。** `pct` 是形状占位（见 Overview）。

> **为什么 `pct` 现在就进形状。** 系统 5 的 F5 是 `attr = max(1, floor((base + Σflat) × (1 + Σpct)))`。若 Alpha 引入百分比词条时 `StatBlock` 再加字段，那要改 `equip` 片的形状 → 一次存档迁移（信封 C-2）。预留一个恒为 0 的字段，成本是一个 `int[5]`，收益是免一次迁移。

**R2 — 两份快照，只有 `submit()` 会改后一份。**

```ts
interface EquipSlice {
  equipped: { weapon?: Item; armor?: Item; charm?: Item };
  submittedBuild: SubmittedSnapshot | null;   // null = 从未提交
}

interface SubmittedSnapshot {
  block: StatBlock;         // 冻结时的合成结果
  submittedAt: int;         // Unix 秒（诊断与摘要用）
}
```

| 操作 | 改 `equipped` | 改 `submittedBuild` |
|---|---|---|
| `equip(slot, item)` | ✅ | ❌ |
| `unequip(slot)` | ✅ | ❌ |
| `submit()` | ❌ | ✅ 冻结当前 `compose(equipped)` |

> **`submittedBuild` 存的是 `StatBlock`，不是装备引用。** 若存装备引用，那么「已提交的配装」会在玩家换装后跟着变——因为它指向同一个 `Item` 对象。**冻结必须是值拷贝。** 这也是为什么 `SubmittedSnapshot` 里没有 `equipped` 字段。

> **`submittedBuild` 存的是 `StatBlock`，不是派生的战斗值。** `damage`/`atkPeriodMs`/`maxHp` 由系统 5 从 `StatBlock` 算，系统 15 再消费。冻结在 `StatBlock` 这一层，让「同一份答案用不同版本的系统 5 算会得到不同结果」这个风险存在但不扩散——存档只锁响应式的**输入**，不锁**输出**。

**R3 — 合成是纯函数。**

```ts
compose(equipped, deriveAffixes) -> StatBlock
```

对三个部位各调一次 `deriveAffixes(baseId, rarity, ilvl, affixSeed)`，把结果逐属性相加：

```
flat[attr] = Σ over equipped slots of (derived[attr] ?? 0)
pct[attr]  = 0                                  // MVP
PEN_permille = min(900, Σ over equipped slots of (derived.PEN ?? 0))
```

**不读时钟、不读 RNG、不读玩家状态、不缓存。** 系统 3 的反向义务明确要求「系统 8 必须通过 `deriveAffixes` 读装备，不得缓存或自行推算」。

**R4 — 三件装备互不相同。**

`equipped` 是三个**不同** `Item`。同一件物品不能占两个部位；同一部位不能放两件。

**校验点**：`equip(slot, item)` 若 `item` 已在另一个部位，拒绝（`item-already-equipped`）。`parse` 若发现两个部位指向同一件，拒绝为 `slice-malformed`。

> **为什么不让同一件穿两个部位。** 系统 3 的部位池不同，所以一件武器放进护甲位本来就没意义；但**更重要的是存档形状**——若允许重复，`equipped` 就不再是「三个槽各一件」的简单结构，而要去重、要处理「拆掉一件会不会连带拆掉另一件」。禁止重复让整个片保持简单。

**R5 — 空部位贡献 0，且合法。**

`equipped` 允许任意子集为空（包括三个全空）。空部位不产生任何词条，`compose` 不需要特例——它遍历存在的部位。

**开局就是三个空位**，`compose({})` 返回全 0 的 `StatBlock`。系统 5 的 F5 用 `flat = 0` 算出基础属性（`POW 12 / SPD 10 / RES 8 / VIT 10 / HP 10`）。

> **若空部位非法，开局玩家就没有配装可提交**，Player Fantasy 从第一秒就不成立，而且 Pillar 5 的「提交未改的配装 5/5 必败」在开局无法测试。

**R6 — `PEN_permille` 钳到 900。**

```
PEN_permille = min(900, Σ derived.PEN)
```

**实测**：系统 3 的 R7 说「武器是唯一能出破甲的部位」，所以实践中 `Σ` 只有一项、最大 960（传奇 12 点 × 80）→ 钳到 900。

**但仍然必须钳。** 理由：`PEN_permille` 的上游是 `deriveAffixes`，而那个函数的返回值由系统 3 决定。若系统 3 将来放宽（例如给饰品破甲），本系统**不能**假设只有一件能出。钳制是形状层面的防线，不是对当前数据的补丁。

**R7 — MVP 内 `pct` 恒为全 0。**

系统 3 的 Edge Cases 明确：MVP 不做百分比词条。所以本系统在 MVP 里 `pct` 永远是 `{0,0,0,0,0}`。

**但 `pct` 仍参与 `StatBlock` 的形状**，且 `compose` 必须**写入**它（写 0），不能省略。省略会让 `parse` 无法区分「MVP 存档」与「字段缺失的损坏存档」。

### States and Transitions

`submittedBuild` 的转移是**单向且稀疏**的：

| 从 | 事件 | 到 |
|---|---|---|
| `null` | `submit()` | `{block, submittedAt}` |
| `{block, ...}` | `submit()` | `{block', submittedAt'}` — **整体替换** |
| `{block, ...}` | `equip` / `unequip` | **不变** |
| 任意 | 拆解已穿装备 | **不变**（但拆解前必须卸下，见 E5） |

`equipped` 的转移是自由的：任意部位可换、可卸，不影响 `submittedBuild`。

> **没有「回滚到上次提交」的转移。** 玩家换错了可以自己再换回来，但系统不提供一键还原。**理由不是「换装有代价」**——Pillar 4 里换装本来免费（无货币、无消耗）。真实理由是：**一键回滚会把「判断」自动化**，玩家可以在不理解自己改了什么的情况下把旧答案拿回来。这与 Anti-pillar「**无自动装备、无自动加点**」（概念第 221 行）是同一条规则的延伸——回滚就是一种自动决策。

### Interactions with Other Systems

**上游（2 个）**：

| 系统 | 提供 | 本系统如何使用 |
|---|---|---|
| **3** item-and-affix-model | `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec?)`；`Item` 四必填 + 可选 `spec` | R3 逐部位调用 |
| **5** attributes-and-derived-stats | `base` 五属性表 | **不直接读**——`base` 由系统 5 在 F5 里加 |

**下游（5 个）**：

| 系统 | 它读什么 | 本系统给什么 |
|---|---|---|
| **5** | `Σflat`、`Σpct` | `StatBlock` → 系统 5 的 F5 合成最终属性 |
| **15** boss-build-check | 已提交的配装 | `submittedBuild.block` |
| **17** failure-diagnosis | 已提交的配装 + 当前配装 | 两者对比 |
| **18** offline-simulation | 可重放的纯函数 | `compose` |
| **25** vue-panels | 当前配装 | `equipped` + `compose(equipped)` |

**`equip` 片的唯一写者。** 信封 C-4 把 `equipped` 与 `submittedBuild` 都放在 `equip` 片内并归本系统——本系统是它唯一的 `make`/`parse`/`migrate` 作者。系统 12（加点）与 14（姿态）的产出**不写进这个片**：`submittedBuild.block` 只含装备贡献，加点与姿态是系统 15 组装 Boss 输入时的独立参数。

> **这一条需要澄清信封的措辞。** C-4 说 `submittedBuild` 是「8 装配、12 加点、14 姿态共同决定的提交快照」，读起来像本系统要存三者的合成。实际不是：本系统存的是**装备那部分**（`StatBlock`），加点归 `levels` 片（系统 7 拥有），姿态归系统 14 自己的片。三者由系统 15 在检验时组装。**这是 X2，未落地。**

**本系统提出的形状改动**：

> **X1 — 系统 5 的下游表需要改措辞。** 它现在写「8 必须产出本系统能吃的**五个整数**……8 不得输出派生值」，而本系统实际产出的是 `Σflat` + `PEN_permille`，最终属性由**系统 5 的 F5** 合成。两者说的是同一件事，但措辞让读者以为系统 8 该调 F5。

## Formulas

### F1 — 合成

The compose formula is defined as:

```
compose(equipped) -> StatBlock

  flat = {POW:0, SPD:0, RES:0, VIT:0, HP:0}
  pct  = {POW:0, SPD:0, RES:0, VIT:0, HP:0}
  penSum = 0

  for slot in [weapon, armor, charm]:
      if equipped[slot] is absent: continue
      d = deriveAffixes(item.baseId, item.rarity, item.ilvl, item.affixSeed)
      for attr in [POW, SPD, RES, VIT, HP]:
          flat[attr] += d[attr]     ?? 0
          pct[attr]  += d.pct[attr] ?? 0      # MVP: always 0
      penSum += d.PEN ?? 0

  return { flat, pct, PEN_permille: min(900, penSum) }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `equipped` | `{weapon?, armor?, charm?}` | 任意子集，含全空 | `equip` 片 | 三个部位的当前装备 |
| `item.{baseId, rarity, ilvl, affixSeed}` | — | 系统 3 R1 | 系统 3 | `deriveAffixes` 的四个入参 |
| `d[attr]` | int | 0 … 24 | `deriveAffixes` | 单件在该属性的平加 |
| `d.PEN` | int | 0 … 960 | `deriveAffixes` | 单件破甲千分比 |
| `flat[attr]` | int | 0 … 72 | calculated | 五属性平加之和 |
| `pct[attr]` | int | 0（MVP） | calculated | 千分比之和，恒 0 |
| `PEN_permille` | int | 0 … 900 | calculated | 破甲，钳后 |

**Output Range:** `flat` 每项 `[0, 72]`（三件各 24 点全灌同一属性；`POW` 三池都有，其余四属性只有两池 → 最大 48）。`PEN_permille` `[0, 900]`。

**Example:** 武器 `{POW:12, SPD:8, PEN:320}`、护甲 `{RES:16, VIT:8}`、饰品 `{HP:24}` → `flat = {POW:12, SPD:8, RES:16, VIT:8, HP:24}`，`PEN_permille = 320`。

**边界（全部实测）:**

| 输入 | 结果 |
|---|---|
| 三空 `{}` | 全 0，`PEN 0` |
| 仅武器 `{POW:24}` | `flat.POW = 24` |
| 三件各 `{POW:24}` | `flat.POW = 72` |
| 武器 `{PEN:960}`（传奇最大） | `PEN_permille = 900`（钳） |
| 假设两件各 `{PEN:500}` | `PEN_permille = 900`（**累加后钳**，不是逐次钳） |

**不变量:**

```
flat[attr] ≥ 0           ∀ attr            （系统 3 不做负词条）
pct[attr]  = 0           ∀ attr            （MVP）
0 ≤ PEN_permille ≤ 900
同一 equipped 两次调用 → 深度相等
累加与部位遍历顺序无关
```

> **为什么 `PEN` 必须在累加之后钳，不是每次累加后。** 若逐次钳，`500 + 500` 会变成 `min(900, 500) = 500` 再加 500 → 900；正确结果是 `min(900, 1000) = 900`。**两者数值恰好相同，但语义不同**——逐次钳会让「总和超了多少」这个信息在中途丢失。当前系统 3 只有一件能出 PEN，所以两种写法结果相同；**但一旦有第二件能出，逐次钳就会错。** 规则：先求和，后钳。

### F2 — 提交

The submit formula is defined as:

```
submit(state, now) -> EquipSlice

  snapshot = {
    block: compose(state.equipped),
    submittedAt: now
  }
  return { equipped: state.equipped, submittedBuild: snapshot }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `state.equipped` | 见 F1 | — | `equip` 片 | 提交时的穿着 |
| `now` | int | Unix 秒 | 调用方（系统 20） | 提交时间戳，诊断与摘要用 |
| `snapshot.block` | `StatBlock` | — | calculated | **值拷贝**，不与 `equipped` 共享引用 |

**Output Range:** `submittedBuild` 从 `null` 变为非 `null`，或整体替换。
**Example:** 三空位提交 → `block` 全 0，`submittedAt = now`。这是**合法**的首次提交。

**边界:**

| 输入 | 结果 |
|---|---|
| 首次 `submit()`（`submittedBuild = null`） | 建立快照 |
| 再次 `submit()`，配装未变 | 整体替换，`block` 相同，`submittedAt` 更新 |
| 再次 `submit()`，配装已变 | 整体替换，`block` 变化 |
| `submit()` 后 `equip(...)` | `submittedBuild` **不变** |
| `submit()` 后 `unequip(...)` | `submittedBuild` **不变** |

**不变量:**

```
submittedBuild ≠ null  ⟹  submittedBuild.block 是值快照
submittedBuild 只在 submit() 内被赋值
equipped 的任何变动都不改 submittedBuild
```

> **`now` 是唯一的外部输入。** 它只写进 `submittedAt`，**不参与** `compose`。这条保证 `compose` 在离线重放时逐位一致（C-3）——若时间戳进了合成，同一份装备在不同时刻会算出不同结果。

### F3 — 装备/卸下

The equip formula is defined as:

```
equip(state, slot, item) -> EquipSlice | EquipError
  if slot ∉ {weapon, armor, charm}:            return 'invalid-slot'
  if item is already in another slot:          return 'item-already-equipped'
  return { equipped: {...state.equipped, [slot]: item},
           submittedBuild: state.submittedBuild }        # 不变

unequip(state, slot) -> EquipSlice | EquipError
  if slot ∉ {weapon, armor, charm}:            return 'invalid-slot'
  return { equipped: without(state.equipped, slot),
           submittedBuild: state.submittedBuild }        # 不变
```

**边界:**

| 输入 | 结果 |
|---|---|
| `equip('weapon', item)` 该位已有一件 | 替换，旧件回背包（由系统 19 处理） |
| `equip('weapon', item)` `item` 已在 `armor` 位 | `'item-already-equipped'` |
| `equip('weapon', item)` `item` 已在 `weapon` 位 | **合法**，无操作（幂等） |
| `unequip` 空位 | **合法**，无操作（幂等） |
| `equip('ring', ...)` | `'invalid-slot'` |

> **同部位重复穿同一件是幂等的**，不是错误——玩家点两次不该报错。**跨部位重复才是错误**（R4）。

## Dependencies

**上游（2 个，都有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **3** item-and-affix-model | **硬** | `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec?) -> {POW?,SPD?,RES?,VIT?,HP?,PEN?}`；`Item` 四必填 + 可选 `spec` | ✅ 系统 3 已列本系统并复述义务 |
| **5** attributes-and-derived-stats | **硬** | `base` 五属性表（**不直接读**，经 F5 合成） | ⚠️ **措辞冲突，见 X1** |

**下游（5 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 | 本系统承诺 |
|---|---|---|---|
| **5** | **硬** | `Σflat`、`Σpct` | `StatBlock` |
| **15** boss-build-check | **硬** | `submittedBuild.block` | 冻结的答案 |
| **17** failure-diagnosis | **硬** | `submittedBuild` + `currentBuild` | 两者可对比 |
| **18** offline-simulation | **硬** | `compose` 纯函数 | 可重放 |
| **25** vue-panels | 软 | `equipped` + `StatBlock` | 展示数据 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 3 的 `deriveAffixes` 必须是纯函数、无缓存 | 合成结果不可复现，存档往返后玩家看到不同装备 |
| 系统 3 的 `PEN` 必须是千分比整数，非浮点 | 累加破坏 C-3 的逐位一致 |
| 系统 3 不做负词条 | `flat[attr] ≥ 0` 不成立，系统 5 的 F5 可能算出非法值 |
| 系统 5 的 F5 接受 `Σflat` 与 `Σpct` 作为输入 | 本系统的输出无处可去 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 13/19 拆解前必须要求卸下（E2） | `equipped` 指向已不存在的物品 |
| 系统 15 在 `submittedBuild === null` 时必须拒绝检验（E3） | 一次没发生的提交被记成失败，污染 Pillar 5 的 5/5 断言 |
| 系统 15 必须读 `submittedBuild` 而非 `compose(equipped)` | Boss 检验的是当前配装，Pillar 5 的钩子失效 |
| 系统 17 必须能读到两份快照 | 无法指出「你改了什么」 |

**本系统向他们承诺的**：

1. `compose` 是纯函数，同一 `equipped` 永远同一 `StatBlock`
2. `flat[attr] ≥ 0` 恒成立
3. `0 ≤ PEN_permille ≤ 900` 恒成立
4. `submittedBuild` 一旦冻结，只有再次 `submit()` 才会改
5. `equipped` 三个部位互不相同

**本系统明确不做**：不生成装备（→ 3）、不算最终属性（→ 5）、不算派生战斗值（→ 5）、不掉落（→ 9）、不管背包（→ 19）、不管加点（→ 12）、不管姿态（→ 14）、不判 Boss（→ 15）。

**两处待落地的措辞改动**：

**X1 — 系统 5 有三处说「8 出五个整数」，实际是「8 出 `Σflat`，5 调 F5 合成」。**

| 位置 | 现文 |
|---|---|
| 系统 5 下游表 | 「8 必须产出本系统能吃的五个整数……8 **不得**输出派生值」 |
| 系统 5 第 111 行 | 「系统 8 负责把装备合成这五个整数」 |
| 系统 5 第 420 行 | 「系统 8 负责把装备合成五个整数，那是一个调用方」 |

三处说的是同一件事，但「合成五个整数」让读者以为系统 8 该调 F5。**正确表述是**：系统 8 产出 `Σflat`（五属性各一个整数）与 `PEN_permille`；系统 5 的 F5 把 `base + Σflat` 合成为最终属性。

> **为什么不用另一种分工。** 若让系统 8 调 F5 并交出最终五整数，系统 5 就成了「被调用方」，与它「零上游、可在 Stage A 独立调用 100 次」的自述矛盾（其第 420 行）。F5 留在系统 5，系统 8 只出加法累加值。

**X2 — 信封 C-4 说 `submittedBuild` 由「8 装配、12 加点、14 姿态共同决定」，实际本系统只存装备部分。**

信封 C-4 的 `equip` 片：`equipped`、`submittedBuild`（「8 装配、12 加点、14 姿态共同决定的提交快照」），拥有者「8 equipment-and-statblock」。

**正确表述**：`submittedBuild.block` 是**装备那部分**（一个 `StatBlock`），由系统 8 拥有并冻结。加点在 `levels` 片（系统 7 拥有）；姿态归系统 14 自己的片。三者在系统 15 检验 Boss 时**组装**，不在本片内合成。

> **若按信封的字面理解**，系统 8 就要在 `equip` 片里存加点和姿态——那会让 `equip` 片横跨三个系统，且 `parse` 无法校验跨片一致性。**这直接违反本系统 C-4 的所有权原则**（一个片只有一个 `make`/`parse` 作者）。

## Tuning Knobs

**本系统没有自己的旋钮。** 它是纯粹的累加器：所有数值的定价权在别处。

| 旋钮 | 拥有者 | 本系统如何用它 |
|---|---|---|
| `B = 24`（每部位预算） | **系统 3**（R3） | 只影响 `flat` 的上界（72） |
| 部位池（weapon/armor/charm） | **系统 3**（R7） | 只影响哪个属性能出现在哪 |
| 稀有度上限（k、PEN 点数） | **系统 3**（R4） | 只影响单件最大值 |
| `PEN_RATE = 80`（每点破甲千分比） | **系统 3**（R3 / F3） | 只影响 `PEN_permille` |
| `PEN_MAX = 900` | **系统 3** 与 **系统 5** 共同约定 | 本系统 R6 的钳值 |
| `base` 五属性表 | **系统 5** | 不读，由 F5 加 |
| `HP_PER_POINT` 等派生系数 | **系统 5** | 完全不碰 |

**唯一的、真正属于本系统的「旋钮」是部位数量（3）。**

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `EQUIP_SLOTS` | **3**（weapon / armor / charm） | 概念第 74 行 | 3（固定） | 每加一个部位，`Σflat` 上界 +24，**系统 5 的 F6 互不塌缩证明要重跑** | 少于 3 则系统 3 的部位池装不下，`charm` 作为「唯一全能」的定位失效 |

> **这个值不是可调的。** 它与系统 3 的部位池定义、系统 5 的 F6 证明、以及概念第 74 行的 MVP 声明三者绑定。**改动它不是调参，是重新设计。**

**为什么本系统没有真旋钮**：它的输出完全由输入决定——`compose` 是加法。任何看起来像「本系统的数值」的东西，实际上都是系统 3 的定价或系统 5 的公式。**记录这一点是重要的**：它让读者知道调平衡时不需要来看本 GDD。

**旋钮相互作用**（全部在别处）：

- `B` ↔ 稀有度上限：系统 3 的领地。
- `PEN_RATE` ↔ `PEN_MAX`：`PEN_MAX = 900` 是钳值，`PEN_RATE × 12 = 960 > 900`，所以传奇的破甲上限**实际上由钳值决定，不由点数决定**。这个关系在系统 3 里，本系统只执行钳制。

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `attributes-and-derived-stats.md` 下游表 + 第 111 行 + 第 420 行 | 「8 产出五个整数」→「8 产出 `Σflat` + `PEN_permille`；5 的 F5 合成最终属性」 | ❌ **未落地** |
| **X2** | `state-envelope-and-migrations.md` C-4 的 `equip` 片行 | `submittedBuild` 的标注从「8 装配、12 加点、14 姿态共同决定」改为「装备部分（`StatBlock`），由 8 冻结；加点与姿态在系统 15 检验时组装」 | ❌ **未落地** |

> **X1 与 X2 都是措辞冲突，不是数值冲突。** 系统 5 与本系统说的是同一件事，只是「谁调 F5」的表述让读者以为系统 8 该自己合成最终属性；信封的 `submittedBuild` 描述让读者以为 `equip` 片要横跨三个系统。两处都不改变任何已锁定的数值。

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 |
|---|---|---|
| `game-concept.md` | 33 | 「配哪件装备、点哪个属性、让随从跟谁」——本系统是其中第一项 |
| `game-concept.md` | 74 | 「3 个装备部位」 |
| `game-concept.md` | 189 | Pillar 5：「自动队用你**上次提交的配装**打」← 本系统 R2 |
| `game-concept.md` | 193 | 「改对的配装必须 ≤2 次尝试内通过」 |
| `game-concept.md` | 221 | Anti-pillar：「无自动装备、无自动加点」 |
| `item-and-affix-model.md` | R1 | `Item` 四必填 `{baseId, rarity, ilvl, affixSeed}` + 可选 `spec`（系统 13 写） |
| `item-and-affix-model.md` | R2 | `deriveAffixes` 纯函数 |
| `item-and-affix-model.md` | R3 | `B = 24` 恒定预算 |
| `item-and-affix-model.md` | R4 | 稀有度 → k 上限、PEN 点数上限 |
| `item-and-affix-model.md` | R7 | 三部位池；「武器是唯一能出破甲的部位」← 本系统 R6 |
| `item-and-affix-model.md` | R9 | 「同一四元组永远派生出同一件装备」← **不等于实例身份**，见 E4 |
| `item-and-affix-model.md` | 183 | 「系统 8 必须通过 `deriveAffixes` 读装备，不得缓存」← 本系统 R3 |
| `item-and-affix-model.md` | 470 | 「拆解已穿装备：本系统不感知。系统 8/19 必须在拆解前要求卸下」← E2 |
| `attributes-and-derived-stats.md` | F5 | `attr = max(1, floor((base + Σflat) × (1 + Σpct)))` ← 本系统的输出交给它 |
| `attributes-and-derived-stats.md` | R7 | 百分比加算叠加 |
| `attributes-and-derived-stats.md` | R8 | 加算在派生之前 |
| `attributes-and-derived-stats.md` | 420 | 「零上游是刻意的……系统 8 是一个调用方，不是依赖」← X1 的依据 |
| `state-envelope-and-migrations.md` | C-4 | `equip` 片 = `equipped` + `submittedBuild` |

### 三处必须讲清的澄清（防误读）

**① 本系统不是「装备系统」，是「装备 → StatBlock 的转换器 + 两份快照的保管者」。** 装备怎么生成、词条怎么掷、值多少，全部归系统 3。本系统的全部逻辑是加法。

**② `submittedBuild` 冻结的是 `StatBlock`，不是装备引用也不是战斗值。** 存引用会随换装漂移；存战斗值会让公式改版后玩家看到显示值与实际值不一致（E1）。

**③ 没有任何界面上下文的数值比较。** 本系统不提供评分、排序、推荐。Pillar 4 要求每个选择有代价，而代价的前提是玩家自己判断（E5）。

### 反向前提：本系统施加给下游的义务

| 义务 | 若未履行的后果 |
|---|---|
| 系统 15 必须读 `submittedBuild.block`，不得读 `compose(equipped)` | Pillar 5 的整个钩子失效——Boss 检验的是当前配装 |
| 系统 15 在 `submittedBuild === null` 时必须拒绝（E3） | 一次没发生的提交被记成 5 连败之一 |
| 系统 17 必须能同时读两份快照 | 无法指出「你改了什么」 |
| 系统 18 必须用 `compose` 而非自己累加 | 离线与在线分叉 |
| 系统 13/19 拆解前必须要求卸下（E2） | `equipped` 指向已不存在的物品 |

### 版本与状态

| 项 | 值 |
|---|---|
| 本系统 GDD 版本 | 1（初稿，2026-12-03） |
| 待处理 | X1（系统 5 三处措辞）、X2（信封 C-4 的 `submittedBuild` 标注） |
| 本文档尚未独立审阅 | 是 |

## Acceptance Criteria

每条都可被 QA 独立验证。**下列全部字面量已在 2026-12-03 用可执行模型验证通过（12/12）。**

### A 组 — 合成（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `compose({})` → `flat` 全 0、`PEN_permille 0` | 字面量 |
| **AC2** | `compose({weapon:{POW:24}})` → `flat.POW === 24` | 字面量 |
| **AC3** | 三件各 `{POW:24}` → `flat.POW === 72` | 上界 |
| **AC4** | `compose({weapon:{PEN:960}})` → `PEN_permille === 900` | 钳制 |
| **AC5** | 两件各 `{PEN:500}` → `PEN_permille === 900` | **累加后钳**，不是逐次钳 |
| **AC6** | 武器 `{POW:12,SPD:8,PEN:320}` + 护甲 `{RES:16,VIT:8}` + 饰品 `{HP:24}` → `flat = {12,8,16,8,24}`、`PEN 320` | 字面量 |
| **AC7** | 同一 `equipped` 调两次 `compose` → 深度相等 | 纯度 |
| **AC8** | 累加与部位遍历顺序无关（`10+20+5 === 35`，任意顺序） | 交换律 |
| **AC9** | `compose` 源码中 `Math.random` / `Date.now` / `performance.now` 出现次数 === 0 | `grep` |
| **AC10** | `pct` 五项在所有输入下都 === 0 | MVP 约束（R7） |

### B 组 — 快照（F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC11** | 首次 `submit()` → `submittedBuild !== null` | 字面量 |
| **AC12** | `submit()` 后 `equip(...)` → `submittedBuild.block` 深度不变 | **核心断言（Pillar 5）** |
| **AC13** | `submit()` 后 `unequip(...)` → `submittedBuild.block` 深度不变 | 同上 |
| **AC14** | 连续两次 `submit()`（配装不变）→ `block` 相等、`submittedAt` 递增 | 整体替换 |
| **AC15** | `submittedBuild.block` 与 `equipped` **不共享对象引用**（改一件装备对象不影响快照） | 值拷贝 |
| **AC16** | 三空位 `submit()` 合法，`block` 全 0 | E3 前提 |

### C 组 — 装备/卸下（F3、R4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC17** | `equip('ring', item)` → `'invalid-slot'` | 字面量 |
| **AC18** | `equip('weapon', A)` 当 `A` 已在 `armor` 位 → `'item-already-equipped'` | 跨部位检测 |
| **AC19** | `equip('weapon', A)` 当 `A` 已在 `weapon` 位 → 合法、幂等 | 同部位幂等 |
| **AC20** | `unequip` 空位 → 合法、无操作 | 幂等 |
| **AC21** | 两件**四字段完全相同但实例不同**的装备可同时穿在两个部位 | **E4 陷阱**：比较必须用实例 ID，不是四元组+`spec` |
| **AC22** | `parse` 发现两个部位指向同一实例 → `slice-malformed` | R4 的持久化防线 |

### D 组 — 存档与重建

| # | 断言 | 验证方式 |
|---|---|---|
| **AC23** | `equip` 片往返（encode → decode）后 `equipped` 与 `submittedBuild` 深度相等 | 信封 C-2 |
| **AC24** | `submittedBuild = null` 往返后仍是 `null`，不是 `{}` | E3 前提 |
| **AC25** | `compose` 的输出**不含**任何派生值（无 `damage`/`atkPeriodMs`/`maxHp`/`DR`/`ccReduction`） | 系统 5 的 §Dependencies |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| 装备评分/推荐 | E5：Pillar 4 要求玩家自己判断 |
| 掉落生成 | 归系统 9 |
| 背包容量 | 归系统 19 |
| 加点/姿态如何进入 Boss 检验 | 归系统 12/14/15 |
| 拆解时自动卸下 | 归系统 13/19（E2） |

> **AC12 是最重要的一条。** 「提交后换装不改快照」就是本系统存在的全部理由——它是 Pillar 5「Boss 检验的是你上次提交的配装」在代码层面的唯一实现。它必须是阻塞性测试。



<!-- auto-explore-and-encounters.md -->
## Summary

本系统把一层拆成 20 个房间和 10 场遭遇，让时钟自动走完它们，并实现三条地形危害。它是「路自己会走」在时间维度上的执行者：一层约 40 分钟，所以 8 小时缺席恰好跨过 10–13 层、2–3 面墙，不多不少。它也是系统 7 的等级上限能被玩家看到的速率前提——每层 10 场遭遇决定了每级要打多少场。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions`（4）、`counter-rng`（2）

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

`FloorInput` 携带：当前层、`cursor`、玩家 `StatBlock`、随从姿态、已完成房间数。`FloorResult` 返回：新 `cursor`、各场 `CombatOutcome`、本层是否清掉、是否到达 Boss、耗时秒数。**没有 `Math.random`，没有 `Date.now`**——时钟由调用方（18 或在线循环）持有。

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
| **14** companion-and-stances | 本系统向它声明 `narrow`；它返回本场生效的姿态。**14 尚未设计**，接口为**暂定**：`getActiveStance(hazard, stances) -> Stance` |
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
| 平均 `tMs > 68,000` | **越过 Pillar 2 上限**：8 小时缺席推不到 10 层 |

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
| **14** companion-and-stances | `getActiveStance(hazard, stances)` | ⚠ **暂定**——14 未设计 |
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
| **`ENCOUNTER_COUNT` ↔ 宝箱速率** | 宝箱按时间（36 min/chest），不按遭遇数。层时长变化会让宝箱/层比值变化，但 30 上限始终在 18 小时触及（与层时长无关）。 |

**`level_cap` 校准约束（本系统对系统 4 的输入）**：

band 0 从 1 级到 20 级需累计 **7,600 XP**。若希望正常通关一个 band 时等级落在上限的 **80%**：

```
XP_per_floor = 0.8 × 7600 / 5 = 1,216 XP/floor
avg(xpReward) = 1,216 / ENCOUNTER_COUNT = 1,216 / 10 = 122 XP/battle
```

**这个数归系统 4 的 `EnemyRow.xpReward`。** 若按系统 7 的「40 XP = 一级」字面取 40，band 0 只能到上限的 26%，撞顶永不发生——**那正是系统 7 的首要风险**。本系统只给出约束，不定价。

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



<!-- attribute-points-and-respec.md -->
## Summary

本系统把系统 7 的 `unspentPoints` 变成一份**可撤销的属性分配**，并定义系统 8 的 `submittedBuild.points` 那个「没人定义的形状」。它只做三件事：花点、退回、把结果交给系统 8 组装。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `attributes-and-derived-stats`（5）、`xp-and-levels`（7）、`equipment-and-statblock`（8）

## Detailed Design

### Core Rules

**R1 — 每点给对应属性 +2。**

```
POINT_VALUE = 2
```

一点 `unspentPoints` 投入某属性，该属性从加点获得的加值为 `2`。四属性 `POW / SPD / RES / VIT`（系统 5 的四个）。

> **这个 2 是已记录的风险，不是已证明的值。** 见 Overview 与 OQ2：它让 band 2 的总属性点达到 172，超过系统 4 验证过的 141/151/161。

**R2 — 分配结果是一个四元组，存「从加点得到的点数」，不是最终值。**

```
points = { POW: int, SPD: int, RES: int, VIT: int }
```

`points[X]` 是**从加点获得的点数**（每点值 2 已经或尚未乘算，见 F1），**不是**属性最终值。最终值的合成归系统 5：

```
attr[X] = max(1, floor((base[X] + gear[X] + points[X] × POINT_VALUE) × (1 + pct[X])))
```

本系统**只提供 `points`**，绝不计算 `attr`——那是系统 5 的 F 组公式。

**R3 — 花点必须经接口，不直接写片。**

```
spendPoint(state, attr) -> state'
  require attr ∈ {POW, SPD, RES, VIT}
  require state.unspentPoints ≥ 1
  state.unspentPoints -= 1
  state.points[attr] += 1
  return state'
```

`unspentPoints` 在 `levels` 片内（系统 7 拥有），`points` 在 `equip` 片内（系统 8 拥有）。**本系统两个片都不直接写**：它调用系统 7 的 `spendPoint` 语义，并由系统 8 组装 `points` 进 `submittedBuild`。这与系统 7 第 99 行的模式一致（「系统 12 通过调用 `spendPoint(state)` 修改 `unspentPoints`，不直接写片」）。

**R4 — respec 免费、无限次、全部退回、不降等级。**

```
respec(state) -> state'
  totalSpent = Σ points[X]
  state.unspentPoints += totalSpent
  state.points = {POW:0, SPD:0, RES:0, VIT:0}
  return state'
```

**不收费**（本项目没有货币）、**不限次数**、**不降等级**（系统 7 第 136 行：respec 退还点数但不降等级）。

**R5 — 分配结果必须以 `submittedBuild.points` 的形状交出。**

系统 8 的 OQ1 要求这个形状。本系统定义为：`submittedBuild.points = {POW, SPD, RES, VIT}`，四项均为**非负整数**，语义同 R2。

**R6 — 分配不立即生效，直到提交配装。**

`spendPoint` 与 `respec` 只改变 `points` 与 `unspentPoints`，**不改变当前 `StatBlock`**。新的分配在下一次 `submittedBuild` 提交时生效。

> **为什么必须显式写这一条。** 系统 8 的 `submittedBuild` 是「提交快照」——它存在正是为了让「我改了装备/点数」与「队伍按新配装重试」分开。若加点立即生效，玩家会在战斗中途改属性，而离线推进不允许这种行为。

**R7 — 分配的状态在信封里有两个家，本系统不新增片。**

| 数据 | 片 | 拥有者 | 本系统如何写 |
|---|---|---|---|
| `unspentPoints` | `levels`（系统 7） | 7 | 经 `spendPoint` 语义 |
| `points` | `equip`（系统 8） | 8 | 经系统 8 组装进 `submittedBuild` |

**本系统不拥有任何片。** 这是有意的：系统 7 第 101 行已裁定整片归 7，理由是不变量跨片就无人校验；同样的理由在这里成立——`points` 与 `unspentPoints` 的和必须守恒，若各占一片，那条不变量会跨两个 `parse`。

### States and Transitions

**本系统不拥有片，但它维护一条跨两个片的守恒式。**

```
unspentPoints + Σ points[X] = level − 1
```

| 事件 | `unspentPoints` | `Σ points` | 守恒式 |
|---|---|---|---|
| 升级（系统 7） | +1 | 不变 | ✅ 两边同增 |
| `spendPoint(a)` | −1 | +1 | ✅ 和不变 |
| `respec()` | +Σpoints | → 0 | ✅ 和不变 |
| 读档 | 不变 | 不变 | 必须成立，否则拒绝 |

**`points` 的初始值**：新存档为 `{0,0,0,0}`；迁移必须产出同样形状。

> **守恒式是本系统唯一可校验的东西，而它跨两个片。** 系统 7 的 `parse` 只能查 `unspentPoints ≤ level − 1`（上界）；本系统的 `parse`（或系统 8 组装时的校验）必须查**等号**。若只查上界，一个被作废的 respec（`unspentPoints` 加回去了但 `points` 没清零）会静默地多发点数——那是本系统最危险的失效模式。

| From | 事件 | To | 副作用 |
|---|---|---|---|
| 任意 | `spendPoint(a)` 且 `unspentPoints ≥ 1` | 点已花 | `unspentPoints −1`，`points[a] +1` |
| 任意 | `spendPoint(a)` 且 `unspentPoints = 0` | 不变 | **拒绝**（`no-points-to-spend`） |
| 任意 | `spendPoint` 传非法属性名 | 不变 | 拒绝（`unknown-attribute`） |
| 任意 | `respec()` | 全部退回 | `unspentPoints += Σpoints`，`points = 0` |
| 任意 | `respec()` 且 `Σpoints = 0` | 不变 | 合法空操作，不报错 |
| 提交配装 | 系统 8 读 `points` | `submittedBuild` | 本系统不参与写入 |

### Interactions with Other Systems

**上游（3 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **7** xp-and-levels | **硬** | `unspentPoints`、`spendPoint` 语义；`unspentPoints ≤ level − 1` | ✅ 系统 7 第 167 / 398 行已列本系统 |
| **5** attributes-and-derived-stats | **硬** | 四个属性名 `POW/SPD/RES/VIT`；`POINT_VALUE` 进入 `attr` 合成公式 | ✅ 系统 5 第 45 行点名 respec 是 Pillar 4 的机制之一 |
| **8** equipment-and-statblock | **硬** | `submittedBuild.points` 的形状（回答其 OQ1）；`equip` 片的组装权 | ✅ 系统 8 第 651 行明确把 OQ1 交给本系统 |

**下游（2 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **15** boss-build-check | **硬** | `submittedBuild.points`（经 8 组装） |
| **17** failure-diagnosis | **软** | 玩家当前分配，用于「你缺什么」的措辞 |

**同时调用（非依赖）**：

| 系统 | 接口 | 状态 |
|---|---|---|
| **16** run-progression | 提交配装是重试的前提 | ✅ 字段已在信封 |
| **25** vue-panels | 加点界面 | ⚠ 未设计 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 7 的 `spendPoint` 必须拒绝 `unspentPoints = 0` 的调用 | 点数可被刷成负数 |
| 系统 5 必须接受 `points × POINT_VALUE` 作为 `attr` 合成的一项 | 加点无处生效 |
| 系统 8 必须把 `points` 原样并入 `submittedBuild`，不再缩放 | 两处乘算同一个 2 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 15 必须读 `submittedBuild.points`，不得自己再算一遍属性 | 两套属性计算分叉 |
| 系统 8 必须校验守恒式（等号，不是上界） | 作废的 respec 静默多发点数 |

**本系统明确不做**：不数等级（→ 7）、不合属性（→ 5）、不组装 `submittedBuild`（→ 8）、不判 Boss（→ 15）、不拥有任何片。

## Formulas

### F1 — 属性加值

The `pointBonus` formula is defined as:

```
pointBonus(points, attr) = points[attr] × POINT_VALUE
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `points[attr]` | int | 0 … `level − 1` | `equip` 片（系统 8） | 该属性上的已花点数 |
| `POINT_VALUE` | int | 2 | constant（本系统） | 每点加值 |

**Output Range:** 0 … `(level − 1) × 2`（band 2 上限 78）。
**Example:** band 1，`points.POW = 29` → `29 × 2 = 58` 点 POW。

**边界:**

| 输入 | 结果 |
|---|---|
| `points[attr] = 0` | 0（该属性只有基值与装备） |
| 全部 39 点投 POW（band 2） | 78 → 总 POW `12 + 78 + gear`，见 OQ3 |
| 属性名非法 | 拒绝（`unknown-attribute`） |

### F2 — 已花点数与退回

The `spentPoints` / `respec` formulas are defined as:

```
spentPoints(points) = Σ_{X ∈ {POW,SPD,RES,VIT}} points[X]

respec(unspentPoints, points) -> { unspentPoints', points' }
  unspentPoints' = unspentPoints + spentPoints(points)
  points'        = { POW:0, SPD:0, RES:0, VIT:0 }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `unspentPoints` | int | 0 … `level − 1` | `levels` 片（系统 7） | 未花点数 |
| `points` | map | 每项 ≥ 0 | `equip` 片（系统 8） | 已花点数 |

**Output Range:** `unspentPoints' = level − 1`（退回后必然满额）；`points'` 全零。
**Example:** `unspentPoints = 5`、`points = {POW:10, SPD:4, RES:0, VIT:0}` → `unspentPoints' = 19`、全零。

**边界:**

| 输入 | 结果 |
|---|---|
| `Σpoints = 0` | `unspentPoints` 不变，合法空操作 |
| `unspentPoints + Σpoints = level − 1` | 恒成立（守恒式） |
| 违反守恒式 | **拒绝**（`slice-malformed`），不静默修正 |

**不变量:**

```
unspentPoints + spentPoints(points) = level − 1
```

> **这条等号是本系统的全部。** 系统 7 只能查 `unspentPoints ≤ level − 1`（上界），因为 `spentPoints` 不在它的片里。**下界和等号必须由本系统或系统 8 的组装校验**——否则一个作废的 respec 会静默多发点数，而玩家永远看不到那个 bug，只会觉得「点数好像比该有的多」。

### F3 — 加点的强度占比（诊断用，不是游戏规则）

The `levelShare` formula is defined as:

```
levelShare(band) = (POINT_TOTAL[band] × POINT_VALUE) / (BASE_SUM + POINT_TOTAL[band] × POINT_VALUE + GEAR_TOTAL)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `POINT_TOTAL[band]` | int | 19 / 29 / 39 | 概念第 555 行 | 该 band 可花点数 |
| `BASE_SUM` | int | 40 | 系统 5（12+10+8+10） | 基值总和 |
| `GEAR_TOTAL` | int | 54 | 系统 3（18 × 3 部位） | 装备总预算 |

**Output Range:** 17% … 29%（若 `POINT_VALUE = 1`）；**29% … 45%（当前 `POINT_VALUE = 2`）**。
**Example:** band 2、`POINT_VALUE = 2` → `78 / 172 = 45%`。

**边界:**

| 输入 | 结果 |
|---|---|
| band 0、`POINT_VALUE = 1` | 19 / 113 = **17%** |
| band 0、`POINT_VALUE = 2` | 38 / 132 = **29%** |
| band 2、`POINT_VALUE = 2` | 78 / 172 = **45%** |
| band 2、`POINT_VALUE = 1` | 39 / 133 = **29%** |

> **这条公式不是游戏规则，是诊断。** 它存在的唯一目的是让 OQ2 可被看见：在 `POINT_VALUE = 2` 下，band 2 的等级贡献 45%、装备只贡献 31%（`54/172`）——**后期等级压过配装**，与 Pillar 4「你的配装是答案」相反。这个数应该出现在 Stage A 的校准表里，而不是等玩家发现「我不用管装备，堆属性就行」。

## Dependencies

**上游（3 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **7** xp-and-levels | **硬** | `unspentPoints`、`spendPoint` 语义；上界 `level − 1` | ✅ 系统 7 第 167 / 398 行已列本系统 |
| **5** attributes-and-derived-stats | **硬** | 四个属性名；`attr` 合成公式的输入项 | ✅ 系统 5 第 45 行点名 respec |
| **8** equipment-and-statblock | **硬** | `submittedBuild.points` 的形状（答其 OQ1）；`equip` 片组装权 | ✅ 系统 8 第 651 行把 OQ1 交给本系统 |

**下游（2 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **15** boss-build-check | **硬** | `submittedBuild.points`（经 8 组装） |
| **17** failure-diagnosis | **软** | 当前分配，用于诊断措辞 |

**同时调用（非依赖）**：

| 系统 | 接口 | 状态 |
|---|---|---|
| **16** run-progression | 提交配装是重试的前提 | ✅ 字段已在信封 |
| **25** vue-panels | 加点界面 | ⚠ 未设计 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 7 的 `spendPoint` 必须拒绝 `unspentPoints = 0` | 点数可为负，守恒式失效 |
| 系统 5 必须接受 `points × POINT_VALUE` 作为 `attr` 的一项 | 加点无处生效 |
| 系统 8 必须原样并入 `points`，不再缩放 | 同一个 2 被乘两次 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 15 必须读 `submittedBuild.points`，不得自己再算属性 | 两套属性计算分叉 |
| 系统 8 必须校验守恒式（等号非上界） | 作废的 respec 静默多发点数 |

**本系统明确不做**：不数等级（→ 7）、不合属性（→ 5）、不组装 `submittedBuild`（→ 8）、不判 Boss（→ 15）、**不拥有任何片**。

## Tuning Knobs

**本系统只有 1 个真旋钮。**

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `POINT_VALUE` | **2** | 本系统（用户裁定 2026-12-04） | **1 … 2** | 更高会让 band 2 的总属性点远超 172，等级完全压过配装 | 1 让 band 2 为 133 点，落在系统 4 验证过的 141 附近 |

**不是旋钮的值**：

| 值 | 属性 | 为什么不是旋钮 |
|---|---|---|
| respec 免费 | Pillar 4 机制 | 收费会制造软锁并污染诊断（概念 182） |
| respec 全部退回 | 用户裁定 | 逐点退还需要一个「哪些点被退过」的历史，信封里没有位置 |
| 不设单属性上限 | 用户裁定 | 但见 OQ3——这是风险，不是免检 |
| 守恒式 | 不变量 | 可被违反的状态必须拒绝，不能调 |

**旋钮相互作用**：

| 配对 | 交互 |
|---|---|
| **`POINT_VALUE` ↔ 系统 4 的墙穷举** | 系统 4 用 141/151/161 总属性点验证过三面墙互逆。`POINT_VALUE = 2` 让 band 2 达到 **172**，**超出验证范围**。改这个值必须重跑穷举。 |
| **`POINT_VALUE` ↔ 系统 3 的装备预算** | 装备总预算 54 是固定的。`POINT_VALUE = 2` 让等级贡献（78）超过装备（54），与 Pillar 4 相反。 |
| **`POINT_VALUE` ↔ 系统 7 的 `XP_BASE`** | 若 `POINT_VALUE` 调低，等级带来的强度下降，玩家会更依赖「再挂一天」攒等级——但那撞 `level_cap`，所以实际效果是更依赖装备与 essence。 |

**校准表**（改 `POINT_VALUE` 必须复核）：

| band | 点数 | +1 时属性点 | +2 时属性点 | +2 时总属性点 | +2 时等级占比 |
|---|---|---|---|---|---|
| 0 | 19 | 19 | 38 | 132 | 29% |
| 1 | 29 | 29 | 58 | 152 | 38% |
| 2 | 39 | 39 | 78 | **172** | **45%** |

> **`+2` 时 band 2 的 172 超过系统 4 验证过的 161，这是本系统最重要的一个未解决风险（OQ2）。** 它不影响本系统自身的正确性，但影响「三面墙是否仍然互逆」——那是系统 4 的核心结论。

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `equipment-and-statblock.md` 第 651 行（OQ1） | **已回答**：`submittedBuild.points = {POW, SPD, RES, VIT}`，每项为从加点得到的点数（R2/R5） | ✅ 本文件即答案；OQ1 可关闭 |
| **X2** | `equipment-and-statblock.md` | `equip` 片的组装校验必须包含**守恒式等号**：`unspentPoints + Σpoints = level − 1`。系统 8 目前的 `submittedBuild` 定义没有这条 | ❌ **未落地** |
| **X3** | `attributes-and-derived-stats.md` F5（第 282 行） | **无需改动——已核实。** 系统 5 的 `attr = max(1, floor((base + Σflat) × (1 + Σpct)))`，其 `Σflat` 的变量表已写明「**升级点** + 装备平加词条」（第 289 行）。所以加点通过 `Σflat` 进入，系统 5 不需要新增项。**真正需要确认的是谁算 `Σflat`**：系统 8 的 X1 已定由 8 输出 `Σflat`，那么 `points × POINT_VALUE` 必须在**那一次**加进去，且只加一次。 | ✅ 已核实；⚠ 双乘风险在系统 8 |
| **X4** | `floor-and-boss-definitions.md` | 若 `POINT_VALUE = 2` 保留，墙的穷举必须扩到 **172** 总属性点（原验证范围 141/151/161） | ❌ **未落地**（OQ2） |

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 |
|---|---|---|
| `game-concept.md` | 182 | 「有 respec」「免费 respec 在本项目里是对的」← R4 |
| `game-concept.md` | 178 | 「词条是形状，不是大小」← Pillar 4 的前提 |
| `game-concept.md` | 555 | 每 band 可花点数 19 / 29 / 39 ← F3 的校准表 |
| `game-concept.md` | 439 | 「Pillar 4 未实现」四条之一就是 respec ← 本系统的立项理由 |
| `xp-and-levels.md` | 95–101 | `unspentPoints` 在 `levels` 片内、由 7 拥有、12 经 `spendPoint` 写入 ← R3/R7 |
| `xp-and-levels.md` | 136 | 「respec 退还点数但不降等级」← R4 |
| `xp-and-levels.md` | 285–291 | 上界 `unspentPoints ≤ level − 1`；下界无法由 7 校验 ← 守恒式的由来 |
| `xp-and-levels.md` | 363–367 | E5：`unspentPoints = level − 1` 合法 ← 本系统 E2 |
| `equipment-and-statblock.md` | 651 | OQ1：系统 12 的加点形状交给本系统 ← R5 的全部理由 |
| `state-envelope-and-migrations.md` | 115 | `equip` 片 = `equipped`、`submittedBuild`，归 8 ← R7 |
| `state-envelope-and-migrations.md` | 125 | `submittedBuild` 的形状由 8 + 12 + 14 组合 ← R5 |
| `attributes-and-derived-stats.md` | 282 | `attr = max(1, floor((base + Σflat) × (1 + Σpct)))`；`Σflat` 已含升级点 ← X3 已核实无需改 |
| `attributes-and-derived-stats.md` | 289 | `Σflat` 的来源写明「升级点 + 装备平加词条」← 加点经此进入，**不新增公式项** |
| `attributes-and-derived-stats.md` | 45 | 五个可辨选择轴；respec 是四机制之一 ← E3 / OQ2 |

### 三处必须讲清的澄清（防误读）

**① 本系统不拥有任何片。** `unspentPoints` 归 7，`points` 归 8。本系统是**规则**，不是**存储**。任何在本系统里新建 `points` 片的想法都会让守恒式跨三个 `parse`。

**② 守恒式是等号，不是上界。** 系统 7 只能查上界（`spentPoints` 不在它的片里）。**「左边更大」意味着玩家静默变强**，必须由本系统或系统 8 的组装拒绝——不能指望 7。

**③ `POINT_VALUE = 2` 是用户裁定，但它超出了验证范围。** band 2 因此达到 172 总属性点，而系统 4 的三面墙只在 141/151/161 上验证过互逆。这不是「错的」，是「未验证的」——OQ2 记录它，Stage A 必须重跑穷举。

### 反向前提：本系统施加给下游的义务

| 义务 | 若未履行的后果 |
|---|---|
| 系统 8 必须校验守恒式等号 | 作废的 respec 静默多发点数 |
| 系统 15 必须读 `submittedBuild.points` | 两套属性计算分叉 |
| 系统 25 不得提供推荐分配 | 反支柱「无自动加点」 |
| 系统 25 不得有 respec 确认框 | 暗示 respec 有代价 |

## Acceptance Criteria

每条都可被 QA 独立验证。**下列字面量已在 2026-12-04 用 Python 验算。**

### A 组 — 花点（R1、R3、F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `spendPoint('POW')` → `unspentPoints −1`、`points.POW +1` | 字面量 |
| **AC2** | `points.POW = 3` → `pointBonus = 6`（`POINT_VALUE = 2`） | 字面量 |
| **AC3** | `unspentPoints = 0` 时 `spendPoint` → 拒绝（`no-points-to-spend`），状态不变 | 边界 |
| **AC4** | `spendPoint('HP')` → 拒绝（`unknown-attribute`） | 边界 |
| **AC5** | 四个属性名恰为 `POW/SPD/RES/VIT` | 类型 |

### B 组 — respec（R4、F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC6** | `respec()` 后 `unspentPoints = level − 1`、`points` 全零 | 字面量 |
| **AC7** | respec **不改变 `level`** | 字面量 |
| **AC8** | respec **不限次数**（连续 10 次结果一致） | 字面量 |
| **AC9** | `Σpoints = 0` 时 respec → 合法空操作，不报错 | 边界 |
| **AC10** | respec 不收费（无任何资源字段变化） | 断言 |

### C 组 — 守恒式（状态、E4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC11** | `unspentPoints + Σpoints = level − 1` 在花点后成立 | 字面量 |
| **AC12** | 该式在 respec 后成立 | 字面量 |
| **AC13** | 该式在升级后成立（`unspentPoints` 与等式右边同增 1） | 字面量 |
| **AC14** | 左边**更小**（丢点）→ 拒绝 `slice-malformed` | 边界 |
| **AC15** | 左边**更大**（多发点）→ 拒绝 `slice-malformed` | 边界 |
| **AC16** | 守恒式校验**用等号**，不是 `≤` | `grep` + 人工 |

### D 组 — 提交与生效（R5、R6）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC17** | `submittedBuild.points` 恰好含四个键 | 字面量 |
| **AC18** | 改加点**不立即**改变当前 `StatBlock` | 字面量 |
| **AC19** | 提交后 `StatBlock` 反映新分配 | 端到端 |
| **AC20** | 系统 8 组装时**不再**乘 `POINT_VALUE` | `grep`（防双乘） |

### E 组 — 边界与契约

| # | 断言 | 验证方式 |
|---|---|---|
| **AC21** | `level = levelCap` 时仍可 respec | E5 |
| **AC22** | 本系统**不拥有任何片**（源码无片读写） | `grep` |
| **AC23** | 本系统不计算 `attr` 最终值 | `grep` |
| **AC24** | 本系统不含 `Math.random` / `Date.now` | `grep` |
| **AC25** | 同一输入恒同输出 | 纯度 |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| 等级与 XP | 归系统 7 |
| 属性合成 | 归系统 5 |
| 装备形状 | 归系统 3 |
| `submittedBuild` 的组装 | 归系统 8 |
| 墙是否仍互逆 | 归系统 4（OQ2 是它的重跑任务） |

> **AC16 是本系统最重要的一条。** 其余 AC 都在测「功能对不对」，只有它在测「**危险的那个 bug 会不会发生**」——`≤` 与 `=` 一字之差，就是一个玩家静默变强的漏洞，而它不崩溃、不报错、看不出来。



<!-- companion-and-stances.md -->
## Summary

本系统定义**随从**与**姿态**：随从是队伍的第二输出源，姿态是玩家对它下的一个指令。**任何时刻只有一个姿态生效**，所以「带哪个姿态」是一次取舍，不是叠加 buff。三个姿态分别喂系统 4 `checks[]` 词汇表里的三条腿——`survival`（护主）、`ttk`（强攻）、`heal`（扰敌）——因此每个 Boss 的最优姿态不同，这正是 Pillar 5 要的。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `combat-resolution`（6）、`auto-explore-and-encounters`（10）

## Detailed Design

### Core Rules

**R1 — 任何时刻只有一个姿态生效。**

```
STANCES = ['guard', 'burst', 'disrupt']
activeStance ∈ STANCES        # 恰好一个，无「无姿态」状态
```

`submittedBuild.stance` 是**一个枚举值**，不是数组、不是集合。玩家在提交配装时选定，系统 15 在 Boss 检验时使用。

> **没有「无姿态」这个状态，这是有意的。** 若允许「不带姿态」，玩家会把它当成一个合法的最优解（省掉代价），姿态就变成了「有空再考虑」的选项。**必选一个**才让「带谁」等于「不带谁」。

**R2 — 三姿态各自读一条 check 腿。**

系统 4 的 `checks[]` 词汇表恰好是三项（`["survival", "ttk", "heal"]`），姿态恰好是三个，一一对应：

| 姿态 | 喂哪条腿 | 对系统 6 的改动 | 取舍 |
|---|---|---|---|
| **护主 `guard`** | `survival` | `interceptPermille = 400`：随从替玩家吃掉 **40%** 的来袭伤害 | 随从输出**不变**（×1.0）——见下 |
| **强攻 `burst`** | `ttk` | `companionDamagePermille = 2500`：随从输出 **×2.5** | 没有任何防御收益 |
| **扰敌 `disrupt`** | `heal` | `enemyPenReductionPermille = 900`、`enemyPeriodPermille = 1600`：削掉敌人 **90%** 的来袭破甲、把它的攻击间隔拉长 **60%** | 随从输出 ×0.8 |

**三个效果都是系统 6 闭式解里的乘子，不改变它的结构。** 系统 6 的 `taken(T)` 从 `(T / periodMs) × hitTaken` 变成：

```
localHit    = max(1, ceil(hitTaken × (1000 − interceptPermille) / 1000))
enemyPeriod = max(1, ceil(enemy.periodMs × enemyPeriodPermille / 1000))
taken(T)    = floor(T / enemyPeriod) × localHit
```

这仍是整数闭式，**没有循环、没有随机、没有浮点**。

> **护主的取舍不是「少输出」，是「少了另外两条腿」。** 实测：把护主的随从输出也砍到 70%，它在网格里只剩 12 格最优；不砍则占 36 格。**只生效一个**本身就是代价——选了护主就拿不到强攻的 `ttk` 腿和扰敌的 `heal` 腿。再叠一层输出惩罚会让它变成没人选的选项。

> **`interceptPermille = 400` 而不是 900，这是验证出来的。** 我第一版给护主 `intercept = 900`（吃掉 90%），实测它**在 99–100% 的可赢格子里都是最优**——防御腿的杠杆一旦过大就压倒一切。封到 40% 之后三个姿态的占比才均衡（实测 300 格网格里可赢 152 格，其中 **护主 36 / 强攻 70 / 扰敌 46**，最弱的一个占 24%）。
>
> **三个姿态都必须有格可赢，否则「三选一」是假的。** 早期参数下表里最弱的一个只占 0–1%。当前 `cD10 / VIT10` 基线下 24% 是调出来的下限——它由 `interceptPermille 400`、`companionDamagePermille {1000, 2500, 800}`、`enemyPenReduction 900`、`enemyPeriod 1600` 五个数共同决定，改任何一个都要重跑这张表。

**R3 — 扰敌削的是「来袭破甲」，不是敌人护甲。**

```
enemyPEN_eff = floor(enemy.incomingPEN × (1000 − 900) / 1000)
```

这直接影响系统 6 F3 的 `effArmor`：`effArmor = max(0, floor(VIT × (1000 − enemyPEN_eff) / 1000))`。所以扰敌在**高 `incomingPEN` 的敌人**（band 1 的 `flank` 100‰、band 2 的 `flank` 300‰）上价值最大，在 `incomingPEN = 0` 的敌人上只靠拉长间隔起作用。

> **为什么是削来袭破甲而不是削敌人护甲。** 削敌人护甲等于提高玩家输出，那是**强攻**的腿——两个姿态读同一条腿会让它们互相替代而不是各司其职。来袭破甲属于 `survival`/`heal` 一侧，和强攻不重叠。

**R4 — 姿态必须进入 `submittedBuild`，且是系统 15 的第三个输入。**

```
submittedBuild = {
  block:  StatBlock,                 # 装备部分，系统 8 写
  points: { POW, SPD, RES, VIT },    # 加点，系统 12 写
  stance: 'guard'|'burst'|'disrupt'  # 姿态，本系统写
}
```

这是系统 8 的 OQ2 和系统 12 的 OQ1 共同指向的那个**第三参数**。系统 15 在检验 Boss 时把三者组装。

> **信封的 `submittedBuild` 措辞需要改（X1）。** `state-envelope-and-migrations.md` 第 115/125 行说 `submittedBuild` 由「8 装配、12 加点、14 姿态共同决定」且「由系统 8 组装并写入」。但本系统**自己写 `stance` 字段**——这与「8 是唯一写者」冲突。正确表述：`stance` 在本系统自己的片里，由本系统写；系统 8 只写 `block`，系统 12 只写 `points`。

**R5 — 姿态是纯数据，不含行为。**

```
STANCE_DEFS = {
  guard:   { interceptPermille: 400, companionDamagePermille: 1000, enemyPenReductionPermille: 0,   enemyPeriodPermille: 1000 },
  burst:   { interceptPermille: 0,   companionDamagePermille: 2500, enemyPenReductionPermille: 0,   enemyPeriodPermille: 1000 },
  disrupt: { interceptPermille: 0,   companionDamagePermille: 800,  enemyPenReductionPermille: 900, enemyPeriodPermille: 1600 },
}
```

**本系统不实现战斗、不做动画决策、不调用 RNG。** 它只提供四个整数乘子，系统 6 把它们代进闭式解。视觉层（23/24）读同一个表决定动作。

**R6 — `narrow` 不再需要单独规则。**

系统 10 的 R6 在 band 1 声明「同一时刻只能一个姿态生效」。**本系统里这就是常态**，所以那条声明退化为恒真。

> **这会让系统 10 的 R6/AC24 失去意义（X2）。** 它们的设计意图是「平时可叠加、狭窄时只能一个」。既然任何时刻都只一个，band 1 的狭窄就必须由**别的东西**承载（或降级为纯表现）。系统 10 的 OQ3 应关闭。**我没有擅自改系统 10 的正文，只记录。**

### States and Transitions

**本系统拥有一个字段：`stance`。**

```
stance ∈ { 'guard', 'burst', 'disrupt' }      # 无空值、无「无」
```

| From | 事件 | To | 副作用 |
|---|---|---|---|
| 任意 | 玩家选一个新的姿态 | 新姿态 | 若进入 Boss 检验，需**重新提交**才生效 |
| 任意 | 进入一层 / 一次遭遇 | 不变 | **姿态不会自动切换** |
| 任意 | 玩家未提交任何改动 | 不变 | — |
| 任意 | 试图设为 `null` / `undefined` | **拒绝** | `invalid-stance`，状态不变 |

**姿态不随层、不随敌人自动变化。** 这是有意的：自动切换会让「选姿态」变成系统的事，玩家只看到结果。

| 状态 | 何时 |
|---|---|
| 三选一，恒有值 | 永远 |
| 与 `room`/`floor` 无关 | 永远 |

### Interactions with Other Systems

**上游（2 个）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **6** combat-resolution | **硬** | 提供 `companion: {DAMAGE, PERIOD}` 与四个乘子；本系统读它的 `hitTaken` / `periodMs` | ✅ 系统 6 第 178/536 行已列本系统，且注明「14 反向决定 companion 参数块」 |
| **10** auto-explore-and-encounters | **软** | `narrow` 声明 | ⚠ 系统 10 的接口是 `getActiveStance(hazard, stances)` — 本系统**不需要**它（永远只一个） |

**下游（3 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **15** boss-build-check | **硬** | `submittedBuild.stance`（第三输入） |
| **17** failure-diagnosis | **软** | 失败时点名的轴（`survival`/`ttk`/`heal`） |
| **25** vue-panels | **软** | 姿态选择界面 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 6 必须接受四个乘子 | 姿态无法影响战斗 |
| 系统 6 的 `COMPANION_DAMAGE` 必须是 10（约 43% 总输出） | 强攻没有杠杆，护主重新主导 |
| 系统 10 的 `narrow` 声明必须改为「退化为恒真」 | 两份 GDD 互相矛盾 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 15 必须把 `stance` 当第三输入 | 选了姿态但墙不读它 |
| 系统 25 必须明示「同一时刻只一个」 | 玩家以为能叠加 |

**本系统明确不做**：不实现战斗（→ 6）、不掷随机（→ 2）、不判墙（→ 15）、不画动作（→ 23/24）。

## Formulas

### F1 — 姿态乘子的合成

The `stanceModifiers` formula is defined as:

```
stanceModifiers(stance) -> { interceptPermille, companionDamage, enemyPenReduction, enemyPeriod }
```

**本系统只提供查表，不做算术。** 系统 6 把四个值代进它自己的闭式解。这是本系统唯一对外输出的公式。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `stance` | enum | `guard` / `burst` / `disrupt` | `submittedBuild.stance` | 当前生效姿态 |
| `interceptPermille` | int | 0 / 400 | `STANCE_DEFS` | 随从替玩家吃掉的伤害比例 |
| `companionDamage` | int | 800 / 1000 / 2500 | `STANCE_DEFS` | 随从输出的乘子（千分比） |
| `enemyPenReduction` | int | 0 / 900 | `STANCE_DEFS` | 削掉的来袭破甲比例（千分比） |
| `enemyPeriod` | int | 1000 / 1600 | `STANCE_DEFS` | 敌人攻击间隔的乘子（千分比） |

**Output Range:** 每个字段恒为表中某一行。
**Example:** `stanceModifiers('guard')` → `{400, 1000, 0, 1000}`。

**边界:**

| 输入 | 结果 |
|---|---|
| `'guard'` | `{400, 1000, 0, 1000}` |
| `'burst'` | `{0, 2500, 0, 1000}` |
| `'disrupt'` | `{0, 800, 900, 1600}` |
| 其它任何值 | **拒绝**（R1 的 `invalid-stance`） |

**不变量:** 四个乘子**永远只来自一行**——没有任何路径把两行的值混合。

### F2 — 姿态对战斗结果的影响（借系统 6 的式子）

The effective combat quantities are defined as:

```
localHit    = max(1, ceil(hitTaken × (1000 − interceptPermille) / 1000))
enemyPeriod = max(1, ceil(enemy.periodMs × enemyPeriodPermille / 1000))
localDamage = times(companion.DAMAGE × companionDamage, PERIOD)     # 随从每击
taken(T)    = floor(T / enemyPeriod) × localHit
```

**这不是本系统的新公式**——它是系统 6 的 `taken(T)` 套上四个乘子之后的样子。**写在这里是为了让「姿态到底改了什么」不靠读者自己推。**

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `hitTaken` | int | 1–60 | 系统 6 F3 | 未加姿态时的每击受伤 |
| `enemy.periodMs` | int | 2100–2400 | 系统 4 R3 | 敌人原始攻击间隔 |
| `companion.DAMAGE` | int | 0–50 | 本系统（`COMPANION_DAMAGE = 10`） | 随从每击 |
| `localHit` | int | 1–60 | calculated | 姿态处理后的每击受伤 |
| `enemyPeriod` | int | 1–3840 | calculated | 姿态处理后的攻击间隔 |

**Output Range:** `localHit ∈ [1, hitTaken]`；`enemyPeriod ∈ [periodMs, 1.6 × periodMs]`。
**Example:** `hitTaken 22, guard` → `localHit = max(1, ceil(22 × 600 / 1000)) = max(1, ceil(13.2)) = 14`。

**边界:**

| 输入 | 结果 |
|---|---|
| `guard`, `hitTaken = 1` | `max(1, ceil(0.6)) = 1`（**永不为 0**） |
| `guard`, `hitTaken = 60` | `36` |
| `disrupt`, `periodMs = 2400` | `3840` |
| `burst`, 任意 `hitTaken` | 不变（`interceptPermille = 0`） |

**不变量:** 三个姿态都**不能把受伤降到 0**（`max(1, …)`），也都**不能把攻击间隔缩到 0**（`max(1, …)`）。这与系统 6 F3 的「永不完全免伤」是同一条原则。

### F3 — 三姿态的均衡度（设计校验，不是运行时公式）

The `stanceCoverage` check is defined as:

```
coverage(s) = 该姿态在（敌人类型 × 数值）网格里成为最优的次数 / 可赢格总数
require min(coverage) ≥ 0.15
```

**这是调参时跑的校验，不是游戏里跑的公式。** 它存在的原因是：姿态若有一个永远不是最优，三选一就是**二选一加一个陷阱**。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| 网格 | — | 5 `hp` × 5 `damage` × 4 `incomingPEN` × 3 `armor` = 300 格 | 校验脚本 | 覆盖四类威胁 |
| `coverage(s)` | float | 0–1 | calculated | 该姿态最优的占比 |
| `threshold` | float | 0.15 | 本系统 | 下限 |

**Output Range:** 当前参数在 `cD10 / VIT10` 下是 **护主 36 / 强攻 70 / 扰敌 46**（300 格网格，152 格可赢），最弱 **24%** ≥ 15% ✅。
**Example:** 若把护主的 `companionDamagePermille` 从 1000 降到 700，护主从 36 格掉到 12 格（5%），**校验失败**。

**边界:**

| 参数改动 | 结果 |
|---|---|
| `interceptPermille 900` | 护主占 ≥99% → **失败（主导）** |
| `companionDamagePermille(guard) = 700` | 护主 5% → **失败（陷阱）** |
| `enemyPeriodPermille 2000` | 扰敌独占 → **失败（主导）** |
| 当前值 | 护主 24% / 强攻 46% / 扰敌 30% → **通过** |

**不变量:** 任何调参都必须重跑这张表；**没有一种改法能让三个都超过 33%**（那意味着没有真正的最优解）。

## Dependencies

**上游（2 个）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **6** combat-resolution | **硬** | `companion: {DAMAGE, PERIOD}`、`hitTaken`、`enemy.periodMs`；本系统回传四个乘子 | ✅ 系统 6 第 178 / 536 行已列本系统，并注明「14 反向决定 companion 参数块」 |
| **10** auto-explore-and-encounters | **软** | `narrow` 声明 | ⚠ 系统 10 的 `getActiveStance(hazard, stances)` 本系统**不需要** |

**下游（3 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **15** boss-build-check | **硬** | `submittedBuild.stance` |
| **17** failure-diagnosis | **软** | 失败轴（`survival`/`ttk`/`heal`） |
| **25** vue-panels | **软** | 姿态选择界面 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 6 必须接受四个乘子 | 姿态无法影响战斗 |
| 系统 6 的 `companion.DAMAGE` 必须是 **10** | 强攻没有杠杆，护主重新主导（实测 18% → ≥99%） |
| 系统 6 F4 的 `companionDpsMilli` 必须用乘子后的值 | 输出的姿态不改变 TTK |
| 系统 10 的 `narrow` 声明必须改为「恒真」 | 两份 GDD 矛盾 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 15 必须把 `stance` 当第三输入 | 选了姿态但墙不读 |
| 系统 25 必须明示「同一时刻只一个」 | 玩家以为能叠加 |
| 系统 17 必须能说出「你选错了姿态」 | 诊断屏只能说「你输了」 |

**本系统明确不做**：不实现战斗（→ 6）、不掷随机（→ 2）、不判墙（→ 15）、不画动作（→ 23/24）、不管加点（→ 12）、不管装备（→ 8）。

## Tuning Knobs

**本系统有 7 个旋钮，其中 2 个是「必须先调对」的。**

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| **`COMPANION_DAMAGE`** | **10** | 本系统（系统 6 的临时值是 3） | **10–22** | 随从主导战斗，玩家属性贬值，Pillar 4 的装备判断被冲淡 | **< 10 时强攻没有杠杆，护主 ≥99% 主导——实测失效** |
| `COMPANION_PERIOD` | 1500 | 系统 6 | 1000–2500 | 随从 DPS 下降，等同降低 `COMPANION_DAMAGE` | 随从 DPS 上升；系统 6 的下界是 200 |
| **`interceptPermille(guard)`** | **400** | 本系统 | **300–450** | > 500 时护主主导（实测 900 → ≥99%） | < 300 时护主几乎无用（实测 700‰ 输出惩罚下只剩 12 格） |
| `companionDamage(burst)` | 2500 | 本系统 | 2000–3000 | 强攻主导 | 强攻失去功能 |
| `companionDamage(disrupt)` | 800 | 本系统 | 700–1000 | 扰敌变强 | 扰敌只靠特征（破甲/间隔），但仍是唯一答破甲的姿态 |
| `enemyPenReduction(disrupt)` | 900 | 本系统 | 600–900 | — | 扰敌在 band 2 `flank` 上失去决定性 |
| `enemyPeriod(disrupt)` | 1600 | 本系统 | 1300–2000 | > 2000 时扰敌主导 | < 1300 时扰敌只剩削破甲 |

**不是旋钮的值**：

| 值 | 属性 | 为什么不是旋钮 |
|---|---|---|
| 「只生效一个」 | 用户裁定 2026-12-07 | 四轮穷举证明叠加在数学上只有两种结局，都不可接受 |
| 三姿态与三条 check 腿的对应 | 结构 | 一一对应是 Pillar 5 的全部分 |
| 姿态不含行为 | 契约 | 行为在系统 6 / 视觉在 23/24 |
| 姿态必选、无「无姿态」状态 | R1 | 允许空值就是把姿态变成可跳过的选项 |

**旋钮相互作用**：

| 配对 | 交互 |
|---|---|
| **`COMPANION_DAMAGE` ↔ `interceptPermille(guard)`** | 这是**唯一一对必须先联合调对**的值。随从占比 18%（`DAMAGE 3`）时，即使 `intercept = 400` 护主仍占 ≥99%；随从到 43%（`DAMAGE 10`）后 400 才均衡。**先定随从伤害，再定拦截。** |
| **`COMPANION_DAMAGE` ↔ 系统 4 的三墙穷举** | 随从伤害进了系统 6 的 DPS，而系统 4 的 11,329 配装穷举是按旧值算的。**改这个值必须重跑系统 4 的穷举**（X3）。 |
| **`enemyPeriod(disrupt)` ↔ band 2 腐蚀** | 拉长间隔会让战斗超过 `CORROSION_ONSET_SEC = 20 s` 的概率上升——扰敌在 band 2 有**反噬**。这是有意的，但必须被测量。 |
| **`interceptPermille(guard)` ↔ 系统 6 的 `max(1, …)`** | 受伤永不为 0，所以护主在极端防御配装上会**溢出失效**（E1）。 |

**校验表**（改任何旋钮都要重跑 F3）：

| 配置 | 护主 / 强攻 / 扰敌 | 结论 |
|---|---|---|
| `COMPANION_DAMAGE = 3`（系统 6 原临时值） | ≥99% / — / — | ❌ 主导 |
| `DAMAGE 10`, `intercept 900` | ≥99% / — / — | ❌ 主导 |
| `DAMAGE 10`, `intercept 400`, `guard 输出 700%` | 5% / 60% / 35% | ❌ 护主成陷阱 |
| **`DAMAGE 10`, `intercept 400`, `guard 输出 1000%`** | **24% / 46% / 30%** | ✅ **当前** |
| `DAMAGE 22`, `intercept 400` | 32% / 33% / 35% | ✅ 更均匀，但随从过强 |
| `enemyPeriod 2000` | — / — / 主导 | ❌ |

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `state-envelope-and-migrations.md` 第 115 / 125 行 | `submittedBuild` 的措辞：`stance` **由本系统自己写**，不是「由系统 8 组装」。系统 8 只写 `block`，系统 12 只写 `points` | ❌ **未落地** |
| **X2** | `auto-explore-and-encounters.md` R6 / AC24 / OQ3 | band 1 的 `narrow` 在本系统里**恒真**，失去意义。R6/AC24 必须改写或降级为纯表现，OQ3 关闭 | ❌ **未落地** |
| **X3** | `floor-and-boss-definitions.md` F6 的三墙穷举 | 穷举用的 DPS **不含随从**（或含旧的 `DAMAGE 3`）。`COMPANION_DAMAGE = 10` 让玩家总 DPS 上升约 **74%**（9.0 → 15.67/s，`POW 12 / armor 3`），11,329 配装的三墙互斥结论**很可能变化** | ❌ **未落地，必须重跑** |
| **X4** | `combat-resolution.md` R2 / F4 | `companion` 块必须接受四个乘子；`companionDpsMilli` 必须用乘子后的 `DAMAGE`；`COMPANION_DAMAGE` 的临时值 3 改为 10 | ❌ **未落地** |
| **X5** | `equipment-and-statblock.md` OQ2 | 姿态是 Boss 检验的第三输入，形状已定：`submittedBuild.stance ∈ {guard,burst,disrupt}` | ✅ 本文件即定义处 |

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 |
|---|---|---|
| `game-concept.md` | 33 / 173 | 「让随从跟谁」是判断的一部分 ← 幻想 |
| `game-concept.md` | 55 / 88 | 随从姿态属 Expression / Autonomy ← 定位 |
| `game-concept.md` | 90 | Relatedness Minimal —— 本文件把它降级，理由见 Player Fantasy |
| `game-concept.md` | 540 | band 2「狭窄」——本系统使其恒真（X2） |
| `game-concept.md` | 590 | 一个随从 + 2–3 姿态，每个 Boss 正确姿态不同 ← 本系统的范围 |
| `combat-resolution.md` | R2 / 83 | `companion: {DAMAGE, PERIOD}` ← 本系统改写的对象 |
| `combat-resolution.md` | F4 / 305 | `companionDpsMilli` ← 强攻作用处 |
| `combat-resolution.md` | F3 | `hitTaken` ← 护主作用处 |
| `combat-resolution.md` | F2 | `enemy.periodMs` ← 扰敌作用处 |
| `combat-resolution.md` | E9 / 502 | `companion.DAMAGE = 0` 合法 ← E7 |
| `floor-and-boss-definitions.md` | R6 / F6 | `checks[]` 词汇表 `["survival","ttk","heal"]` ← 三姿态的对应目标 |
| `floor-and-boss-definitions.md` | F2 | `ENEMY_PEN_PROFILE = [[0,0,0],[0,100,200],[0,300,0]]` ← 扰敌的价值分布 |
| `auto-explore-and-encounters.md` | 168 / 392 | `getActiveStance(hazard, stances)` ← 本系统不需要 |
| `systems-index.md` | 31 | 姿态独立于 8（用户裁定 2026-11-24）← 本系统的存在理由 |

### 四处必须讲清的澄清（防误读）

**① 只生效一个是验证结论，不是简化。** 四轮穷举（504 组参数）证明叠加只有两种结局：判断消失，或无代价更强。**不要「顺手」改成叠加。**

**② 随从伤害必须先抬到 10。** 若沿用系统 6 的临时值 3（18% 总输出），护主会重新主导（≥99%）。**这是本系统的第一个前置条件。**

**③ 三姿态对应系统 4 的三条 check 腿，不是三个「属性」。** 护主喂 `survival`、强攻喂 `ttk`、扰敌喂 `heal`。**姿态不是第二个加点系统**——它不改变任何属性值。

**④ `narrow` 恒真。** band 1 的狭窄在本系统里没有额外效果，系统 10 必须处理（X2）。

### 反向前提：本系统施加给下游的义务

| 义务 | 若未履行的后果 |
|---|---|
| 系统 6 接受四个乘子 | 姿态无法影响战斗 |
| 系统 15 把 `stance` 当第三输入 | 选了姿态但墙不读 |
| 系统 17 能说出「选错姿态」 | 诊断屏只能说「你输了」 |
| 系统 25 不得推荐姿态 | 替玩家做判断 |

## Acceptance Criteria

**下列字面量已在 2026-12-07 用 Python 验算。**

### A 组 — 姿态表与乘子（F1、R2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `stanceModifiers('guard')` → `{400, 1000, 0, 1000}` | 字面量 |
| **AC2** | `stanceModifiers('burst')` → `{0, 2500, 0, 1000}` | 字面量 |
| **AC3** | `stanceModifiers('disrupt')` → `{0, 800, 900, 1600}` | 字面量 |
| **AC4** | 四个乘子**永远只来自一行**，无混合路径 | 结构 |
| **AC5** | `stance` 为 `null`/`''`/其它 → 拒绝 `invalid-stance` | 校验 |

### B 组 — 战斗影响（F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC6** | `hitTaken 22, guard` → `localHit = 14` | 字面量 |
| **AC7** | `hitTaken 1, guard` → `localHit = 1`（**不为 0**） | 边界（E1） |
| **AC8** | `periodMs 2400, disrupt` → `enemyPeriod = 3840` | 字面量 |
| **AC9** | `burst` 下 `hitTaken` 不变 | 字面量 |
| **AC10** | `burst` 下 `companionDpsMilli` 为基线的 **2.5 倍** | 字面量 |
| **AC11** | `disrupt` 下 `effArmor` 按 `enemyPEN × 0.1` 计算 | 字面量 |
| **AC12** | 三个姿态都**不能把受伤降到 0** | 不变量 |
| **AC13** | 三个姿态都**不能把攻击间隔降到 0** | 不变量 |

### C 组 — 均衡度（F3，设计校验）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC14** | 当前参数下三个姿态的 coverage 分别 ≥ 15%（实测 24%/46%/30%） | 脚本 |
| **AC15** | `interceptPermille = 900` 时护主 coverage ≥ 99%（**证明这是主导配置，不可用**） | 脚本 |
| **AC16** | `COMPANION_DAMAGE = 3` 时护主 coverage ≥ 99%（**证明随从伤害是前置条件**） | 脚本 |

### D 组 — 契约与纯度

| # | 断言 | 验证方式 |
|---|---|---|
| **AC17** | 本系统不调用 `Math.random` / `Date.now` / RNG | `grep` |
| **AC18** | 本系统不实现战斗循环、不模拟每帧 | `grep` + 人工 |
| **AC19** | 本系统不写 `block` 或 `points` | `grep` |
| **AC20** | `stance` 恒有值，不存在 `null` 状态 | 类型 |
| **AC21** | 姿态不随层/敌人自动变化 | 人工 |

### E 组 — 与系统 6 的接缝

| # | 断言 | 验证方式 |
|---|---|---|
| **AC22** | 系统 6 的 `COMPANION_DAMAGE` 常量为 **10** | `grep` |
| **AC23** | 系统 6 的 `taken(T)` 使用 `localHit` 而非 `hitTaken` | 人工 |
| **AC24** | 系统 6 F4 的 `companionDpsMilli` 使用乘子后的伤害 | 人工 |
| **AC25** | 系统 6 的 46 条 AC 在乘子全为默认值时**仍全部通过** | 回归 |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| Boss 检验本身 | 归系统 15 |
| 战斗结算 | 归系统 6 |
| 动画与特效 | 归 23/24 |
| 属性值 | 归系统 5 |
| 加点 | 归系统 12 |

> **AC14/AC15/AC16 是本系统最重要的三条。** 它们把「姿态是判断」这件事变成可测的数字。AC15/AC16 是**反证**——它们断言「这个配置会变成主导」，用来防止有人「顺手」把随从伤害调回去或把拦截调大。

