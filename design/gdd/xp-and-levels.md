# XP and Levels

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-03
> **Last Verified**: 2026-12-03
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-12-03 — F1 等级作为第三条通道已由新增小节澄清；F2 `XP_BASE`↔`level_cap` 比值已升为首要风险
> **Implements Pillar**: Pillar 6（练不到答案——`level_cap` 让「再挂一天」不产生新等级）与 Pillar 3（变强要改变结果——每一级给一个可花的属性点，而点花在哪改变能不能过关）。本系统是 Pillar 6 在等级维度上的执行者。

## Summary

本系统把战斗结果变成等级。每一场战斗给一份 XP，XP 满一级就加一级并给一个可花的属性点；等级在 `level_cap` 处硬停，溢出的 XP 被丢弃。它是 Pillar 6 在等级维度上的执行者——「再挂一天」不会让你更强，因为你的等级已经到顶了。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions`（4）、`combat-resolution`（6）

## Overview

挂机游戏最经典的失败模式是：等得越久，你越强。而挂机游戏的核心承诺恰恰是「你不在的时候它也在玩」。两者放在一起，就是 Pillar 6 要拆的那个洞——「你的天花板是回归频率的函数，不是判断的函数」。

本项目用一条规则堵住它：**每个 band 有一个等级上限，到顶之后 XP 不再累积。** band 0 是 20 级，band 1 是 30 级，band 2 是 40 级。你在 band 0 里挂三个月也只到 20 级；想过 Boss 5，只能换配装或者去拿 Boss 箱里的东西。

本系统只负责这条规则的一半：**数等级、加等级、在上限处停住**。另一半——把属性点变成实际战斗力——归系统 12（加点）与系统 5（属性合成）。本系统产出的 `unspentPoints` 是它们的输入。

三个设计细节值得先说：

1. **XP 在撞顶时被丢弃，不是攒着。** 这是系统 4 点名要本系统回答的问题（其第 492 行：「若 7 不回答，玩家会看到经验条涨而等级不动」）。如果攒着，那么「卡在墙前多挂几天」会变成跨 band 的一次性跳级，而那就是 Pillar 6 要封的漏洞换了个形状。丢掉溢出的代价是：一旦你升级了，之前攒的 XP 就没了——这是可接受的，因为**你能拿到的上限就是那个 band 的上限**。
2. **败北也给 XP，按同一层普通怪的速率。** 概念第 161 行要求这一点，理由是「否则卡关时玩家连『练一点』都做不到」。但这不违反 Pillar 6——败北给的 XP 永远把你推向 `level_cap`，而卡关时你多半已经到顶了。**败北给 XP 是让卡关的人不至于完全无事可做，不是让他靠挂机过关。**
3. **曲线是线性的：`xpToNext(L) = 40 × L`。** 每级成本线性增长，累计是二次。选它是因为它只有一个参数（`XP_BASE`），且没有拐点——拐点会让某个等级区间突然变快或变慢，而那在挂机游戏里会被玩家用来规划挂机时长。

本系统**不定义**「一层有多少场战斗」。那是系统 10（遭遇）的事，而它还没设计。所以本系统给出的所有速率都是**比例**：`XP_BASE = 40` 意味着「一个给 40 XP 的敌人让你升 1 级」，而不是「一分钟升一级」。**快慢必须在系统 10 落笔后由 Stage A 实测校准**，这里给的是形状，不是节奏。

> **首要风险（CD-GDD-ALIGN，2026-12-03）。** 本系统的全部职责压在一个比值上：`level_cap` 的累计需求 vs 一个 band 的总 XP 产出。**若正常打完一个 band 只能到上限的六成，撞顶永远不会发生，Pillar 6 在等级维度上形同虚设**——本系统还存在，但玩家永远看不到它唯一不可替代的那件事。这不是调参细节，它决定本系统是否有意义。见 OQ2 / OQ6；必须在 Stage A 用 debug 时间跳实测，不能靠推理。

### 等级不是第三条挂机强度通道

Pillar 6 原文说卡关时**「唯一过关的路是 Boss 箱里的装备，或用 essence 买的东西」**——它没有列等级。本系统让等级提供属性点，而属性点是强度，所以必须讲清为什么二者不冲突：

| | 正常推进时 | 卡关时（同层重复刷） |
|---|---|---|
| **等级** | 强度来源 ✅ ——「变强要改变结果」（Pillar 3） | **被 R4 截断**：撞顶后 XP 全部丢弃，刷一百场等级不动（AC28） |
| **Boss 箱装备** | 强度来源 ✅ | 强度来源 ✅（Pillar 6 认可的那条路） |
| **essence** | 强度来源 ✅ | 强度来源 ✅（Pillar 6 认可的那条路） |

**区别在于「刷」这个动作。** Pillar 6 的「唯一」修饰的是**卡关时的重复刷**，不是**正常推进**。等级在正常推进时是正当的强度来源（Pillar 3 要求「每次升级改变这场能不能赢」）；一旦卡住，R4 立刻把它变成零产出。**所以等级不是 Pillar 6 的漏洞，而是它的第一个执行点**——它是三条路里唯一会被「刷」这个动作关闭的那条。

> 顺带一提，这也解释了为什么撞顶必须**丢弃**而不是攒着（R4）：攒着会让等级变成「卡关时刷」的第四条路，而 Pillar 6 恰恰要关闭这个动作。

> **为什么以 Pillar 6 为核心而不是 Pillar 3。** 本系统做两件事——加上限（Pillar 6）与每级给一点（Pillar 3）。其中**「等级加一」是谁都能写的普通代码，「上限」是只有本系统能执行的设计约束**。GDD 的重心必须落在不可替代的那一半上。

## Player Fantasy

**定位 `[C] 两者兼有`**——玩家直接看到等级与经验条（`[A]` 的那一半），同时它是一条没有界面的累积管道（`[B]` 的那一半）。`Category: Progression` 按 `/design-system` 路由表是 `[C]`，已过 `creative-director` 镜片。

**幻想一句话**：**「它自己涨到头了，然后轮到我。」**

**玩家时刻**：离开一晚，回来看到队伍升了 7 级、多了 7 个没花的点，经验条卡在「已满」上。他不能靠再挂一晚让它继续涨。于是他必须花掉那些点，才往下走。

**为什么必须是「到头」而不是「涨了」**：这是本系统与绝大多数挂机游戏的**唯一区别**。挂机游戏的默认承诺是「离开越久越强」，而本项目的核心假设是「真正属于你的是判断」。**如果幻想写成「它自己涨了」，玩家会按挂机游戏的惯性期待无限增长，然后在撞顶时认为游戏坏了。** 必须让他一开始就知道：涨，但有头。

> 引用 Pillar 6：「**"等更久"必须无效，否则天花板是回归频率的函数，不是判断的函数。**」

**三个锚点的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「它自己涨了」 | ❌ | 与 Pillar 6 冲突，且是挂机玩家的默认预期——`creative-director` 镜片指出这是本节最危险的写法 |
| 「到顶了」 | ✅ **主锚点** | Pillar 6 的可见证据；它是本系统唯一不可替代的职责 |
| 「我花掉它」 | ✅ 次锚点 | 把玩家从「看」推向「做」——但花点归系统 12，本系统只提供点数 |

**幻想对设计的要求**：

| 要求 | 落点 |
|---|---|
| 撞顶必须**可见**，不能静默 | UI Requirements：经验条必须有「已满」状态，不是停在 99% |
| 每级必须给**同样多**的东西 | 每级 1 点，无例外（概念 581） |
| 点数必须**攒着可花** | `unspentPoints` 在存档里，不自动分配 |
| 升级不能靠等待跨越 band | `level_cap` 按 `bandIndex` 取（系统 4 F5） |

**这个幻想不承诺什么**：

> 它**不**承诺「等级高就打得过」。等级给的是属性点，点的效果由系统 5 决定，能不能过关由系统 6/15 决定。`combat-resolution` 的 E1 已经证明：当输出不足时，防御属性救不了你。本系统只承诺**每个 band 有一个明确的上限，且它不会因为等待而改变**。

**参照游戏**：无直接参照。绝大多数挂机游戏的等级是没有上限的，那正是本项目刻意不做的。最接近的是「赛季上限」类设计，但它们通常按时间重置，本系统按楼层推进。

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
grantXP(level, xp, unspentPoints, levelCap, gain)
  -> { level, xp, unspentPoints, gained, discarded }
```

**这是唯一的签名（N-9，2026-12-25）。** 旧稿在这里写了一个三参形式 `grantXP(state, enemy.xpReward, levelCap)`，而 F2 写的是五参形式——两者不是同一个函数，调用方（18 的离线批处理）无从知道该实现哪个。**五参形式为准**：它是完全展开的纯函数，重放只需要五个数字，不需要整个 `state`。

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

## Edge Cases

### E1 — 撞顶后刷低层仍能获得装备

**如果玩家在 band 0 达到 `levelCap = 20` 后继续在 band 0 战斗**：XP 全部丢弃（R4），**但掉落照常**（系统 9 不受本系统管辖）。

> **这条是 Pillar 6 的漏洞，而本系统堵不住它。** Pillar 6 说「再挂一天不产生任何新强度」，而装备就是强度——如果 band 0 的掉落不随等级封顶，玩家就可以在 L20 无限刷装备变强，然后用那身装备过 Boss 5。**本系统只封等级，封不住掉落。**

**处置：登记为跨系统约束，不由本系统实现。** 防线在系统 4 的 `lootBand`（楼层定义已按 band 锁定掉落表）与系统 16 的推进限制。**若系统 4 的 `lootBand` 不锁，本系统的 `level_cap` 就是半个洞。**

> 这正是为什么 Pillar 6 在概念里同时提到 `level_cap` **与**「掉落也由每层的 `lootTable` 限定在同一 band」（概念第 213 行）——两者缺一，另一个就白做。

### E2 — 离线批量 `gain` 是合法用法，不是边界情况

**如果系统 18 一次传入 8 小时的全部 XP**（可能几十万）：升级循环会一次跨很多级，这是**正确行为**。

**实测**：`L1, gain 10000 → L20, discarded 2400`。

**要求**：升级循环必须是 `while` 而不是 `if`，且**不得为了性能而设等级跳跃上限**。循环次数最多 `levelCap`（40），成本可忽略。

> **不能把「一次跨太多级」当作异常去限制。** 离线玩家的整个设计就是为了让一次传入很多——限制它就等于让离线比在线慢，而那是 C-3 要防的分叉。

### E3 — `permastunned` 与 `timeout` 不给 XP

**如果战斗结果是 `permastunned` 或 `timeout`**：不给 XP（R2）。

**`permastunned` 的理由**：它是数据错误（`combat-resolution` E6），不是一场战斗。若给它 XP，一个配置错误的层会变成刷 XP 的农场——玩家会故意寻找这种层。

**`timeout` 的理由**：清不掉 = 没打到。给超时 XP 会让「清不掉的层」变成农场，那是 Pillar 6 要堵的东西换了形状。

### E4 — 差 1 XP 升级是合法状态

**如果 `level = levelCap − 1` 且 `xp = xpToNext(level) − 1`**：差 1 XP 升级，**不是错误**。

`xp` 的值域是 `[0, xpToNext(level) − 1]`，所以这是上界内的合法值。

**UI 含义**：「还差 1 XP」是一个真实的、玩家可以理解的状态。**不要把它显示成「满格」**——满格意味着撞顶，而这里还差一点。

### E5 — `unspentPoints = level − 1` 是合法状态

**如果玩家从没花过点**：`unspentPoints = level − 1` 达到上界。

这不是「点数溢出」，是「玩家选择不花」。系统 12 的 respec 免费（Pillar 4），所以攒着的代价只是「现在穿不了更好的装备」，不是「浪费了」。

### E6 — `level = levelCap` 时 `xp` 必须为 0

**如果存档里 `level = levelCap` 但 `xp > 0`**：`parse` 拒绝为 `slice-malformed`。

**理由**：R4 保证撞顶时 `xp` 归零。一个 `xp > 0` 的满级存档违反了这条不变量，说明它来自一个不执行 R4 的版本——那版本一旦被修复，这个 `xp` 就会被静默丢弃，而玩家已经看到它在涨。**拒绝比静默修正诚实。**

### E7 — `XP_BASE` 改变会改变所有存档的解释

**如果改动 `XP_BASE`**：所有既有存档的 `xp` 值仍然合法（它只要求在 `[0, xpToNext(level) − 1]` 内），但**升到下一级的相对进度变了**。

**处置**：`XP_BASE` 不是「运行时旋钮」，是**版本化的常数**。改它必须升 `levels` 片的 `version` 并写迁移，或在 Stage A 校准期随便改（无存档）。

> 这与系统 5 的 `HP_PER_POINT` 同构——它们看起来像调参，但改变的是**存档的解释方式**。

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

## Visual/Audio Requirements

**本系统无直接视听输出。** 唯一可见表现是经验条与等级数字，归系统 25（vue-panels）。

**art bible §3.4「UI 形状语法：刻意不像世界」适用**：经验条必须用直角/直边，不用世界层的曲线与不对称形。它属于 UI 层，不属于提灯照亮的那个世界。

**撞顶状态必须有独立的视觉形态**，不是「满格」。这是 Player Fantasy 的要求——玩家必须能一眼看出「它不会再涨了」，而不是以为差一点。

**声音**：无。本系统不产生声音事件；升级音归 `sound-designer`，触发点在系统 21/25。

> `art-director` 镜片的结论：art bible 没有针对经验条的规则，唯一直接适用的是 §3.4（UI 形状语法）。不新增美术要求。

## Game Feel

**不适用。** `Category: Progression`，本系统没有输入、没有响应、没有时机。升级反馈的「手感」属于系统 21（返程摘要）的画面呈现。

`/design-system` 规则：Game Feel 仅对 `Gameplay` 与 `UI` 强制，`Progression` 可选。本节写成「不适用 + 理由」而不是留占位符，是为了记录这个判断。

## UI Requirements

**本系统提供数据，不做界面。** 三处消费：

| 消费方 | 读什么 | 显示什么 |
|---|---|---|
| **21** return-summary-panel | `level`、`gained` | 「升了 7 级」 |
| **25** vue-panels | `level`、`xp`、`unspentPoints`、`isCapped` | 经验条、等级、可花点数、已满标识 |
| **17** failure-diagnosis | `level`、`isCapped` | 「你已经在这层的等级上限了」——一句关键的诊断 |

**`isCapped` 必须有独立的视觉状态，不是经验条停在 99%。** 三个状态必须显示不同：

| 状态 | 条件 | 含义 |
|---|---|---|
| 未满 | `!isCapped && xp < max − 1` | 正常进度 |
| 差一点 | `!isCapped && xp = max − 1`（E4） | 还能升，别以为满了 |
| 已满 | `isCapped` | 本 band 到顶，只能过 Boss 或换 band |

> **三者混成两个的后果**：玩家会在撞顶时以为还差一点，于是继续挂机等待——那正是本系统想让他不要做的事。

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

## Open Questions

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| ~~OQ1~~ | ~~`level_cap` 是 20/30/40 还是 14/22/30？~~ **已解 2026-12-03**：概念第 557 行明确记录「2026-11-27 改版：点数曲线从 `14 + 8×band` 提高到 `20 + 10×band`」。**20/30/40 是现行值，14/22/30 是被取代的旧值**，active.md 里那段是改版前的历史记录。本系统的所有数值正确 | — | ✅ 已确认 |
| **OQ2** | **一层有几场战斗？** 决定 `XP_BASE = 40` 是「几分钟升一级」还是「几天升一级」 | Tuning Knobs 的绝对校准、AC 里明确排除的「节奏」 | 系统 10（遭遇）落笔后 |
| **OQ3** | **`EnemyRow.xpReward` 的定价规则**：按 `hp`？按 band 常数？按 slot？本系统只要求它 `≥ 0` 且是字段，不规定取值 | 系统 4 的 R3、Stage A 校准 | 系统 4 复审（X3）时 |
| **OQ4** | **XP 与 essence（系统 13）的相对费率**。两条进度轴并存（索引第 20 行），若 XP 先到顶，Pillar 6 的防线全压在 essence 上 | Pillar 6 的整体有效性 | 系统 13 设计时 |
| **OQ5** | **`level` 到顶后，系统 17 的失败诊断要说什么？** UI Requirements 列了「你已经在这层的等级上限了」，但这是诊断规则，归 17 | 系统 17 的诊断措辞 | 系统 17 设计时 |
| **OQ6** | **`level_cap` 本身是否太松或太紧？** 概念第 559 行与系统 4 第 94 行都点名：若「正常打完一个 band」只到上限的 60%，上限太松（等待仍有效）；若打完就撞顶，上限太紧。这与 OQ2 是同一个测量 | Pillar 6 的实际有效性（本系统的核心职责） | Stage A 实测 |

**不构成 open question 的两件事**（已定，写下来防止被当成待决）：

- **撞顶丢弃 XP**——这是 R4，已锁定，不是待议。
- **`timeout` 不给 XP**——这是 R2，已锁定。

> **OQ2 与 OQ6 是同一个测量的两面**，而它是本系统唯一真正悬着的风险：`XP_BASE = 40` 与 `level_cap = 20/30/40` 的**比值**决定了「撞顶」这个反馈是否会在正常游戏中出现。若永不出现，Pillar 6 在等级维度上虽然成立但玩家感受不到；若一路撞顶，等级就不再是一条进度轴。**两者都必须由 Stage A 的 debug 时间跳实测回答，不能靠推理。**
