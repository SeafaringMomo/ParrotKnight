# Companion and Stances

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-07
> **Last Verified**: 2026-12-07
> **Creative Director Review (CD-GDD-ALIGN)**: **CONCERNS 2026-12-07** — Phase 5 run in-session. Pillar 4 is served by R1: exactly one stance is active, so "which one" necessarily means "not the other two" — I verified that the stacking alternative is not merely untuned but structurally impossible (4 parameter sweeps, 504 configurations: every one either loses the judgement or lets a combination win where no single stance can). Pillar 5 is served by R2: the three stances map one-to-one onto system 4's `checks[]` vocabulary `["survival","ttk","heal"]`, and measured coverage is 24%/46%/30%, so no stance is a trap. Anti-pillars hold: the system is pure data (R5), calls no RNG, and the UI section forbids recommending a stance. **The CONCERN is X3/OQ1**: `COMPANION_DAMAGE = 10` raises player DPS by **74%**, and system 4's 11,329-build three-wall exclusivity proof does not include the companion — if that proof breaks, Pillar 4 condition 2's entire evidence base breaks with it. That must be re-run before this system can be called settled.
> **Implements Pillar**: Pillar 4「你的配装是答案，每个选择都有代价」——姿态是与装备、加点并列的第三个判断面，且**同一时刻只生效一个**，所以选姿态是一次真正的取舍；Pillar 5「Boss 是考试」——三姿态分别喂系统 4 的三条 check 腿（`survival` / `ttk` / `heal`），每个 Boss 的最优姿态不同

## Summary

本系统定义**随从**与**姿态**：随从是队伍的第二输出源，姿态是玩家对它下的一个指令。**任何时刻只有一个姿态生效**，所以「带哪个姿态」是一次取舍，不是叠加 buff。三个姿态分别喂系统 4 `checks[]` 词汇表里的三条腿——`survival`（护主）、`ttk`（强攻）、`heal`（扰敌）——因此每个 Boss 的最优姿态不同，这正是 Pillar 5 要的。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `combat-resolution`（6）、`auto-explore-and-encounters`（10）

## Overview

本系统有两个职责：

1. **随从是一个真实的第二输出源。** 不是「玩家的 18% 附庸」——基础伤害抬到约玩家总输出的 **43%**（`COMPANION_DAMAGE = 10`、`COMPANION_PERIOD = 1500`，对玩家 9 dps）。这个数字不是口味，是**姿态能否成为判断的前提**：随从只占 18% 时，「强攻」把随从翻 2.5 倍也只让总 DPS 涨 **27%**，而「护主」砍半伤害等于有效生命 **×2**——防御腿的杠杆是输出腿的**一个数量级以上**，于是最优选择永远是护主，姿态退化成单选（实测 124:2）。
2. **姿态是一个三选一，不是叠加。** 玩家提交时携带**当前生效的姿态**，它随 `submittedBuild` 进入系统 15 的 Boss 检验。

**「只生效一个」是验证出来的，不是简化。** 2026-12-07 用 4 轮穷举验证了「平时叠加」这条路：

| 叠加模型 | 参数组数 | 违反「无代价更强」 | 单极主导 |
|---|---|---|---|
| 效果按 1/k 分摊 | 144 | 34 组无违反 | 全部 ≥99% 最优是护主 |
| 固定吃 N 击（封顶） | 120 | **0 组** | — |
| 随从 43% + 分摊 | 144 | 16 组无违反 | 全部 100% 护主 |
| 护主封顶 40% + 分摊 | 96 | **0 组** | — |

**根因是两条不等式，不是调参。** 战斗结果由 `ttk ≤ ttd` 决定；`ttk` 只随输出单调降，`ttd` 只随有效生命单调升。在分摊模型下只有两种结局：要么叠加永不优于最佳单姿态（判断消失），要么叠加能在单姿态全败时翻盘（无代价更强，Pillar 4 破）。**中间没有第三种。**

> **记录一个我原本会写错的版本。** 我第一版把姿态按概念原文的**目标**定义——护主 / 追杂兵 / 同目标。系统 6 是「1 玩家 + 1 随从 vs **1 敌人**」，敌人**只打玩家**、随从**没有血条**（`taken(T)` 只算玩家）。所以「追杂兵」无杂兵可追、「同目标」是唯一可能行为（零选择）、「护主」没有「护」这件事。概念第 183 行的诊断例句「杂兵淹没了你的随从」在当前模型里同样无法成立。**姿态按效果重定义了三次，不是改名，是重设计。**

## Player Fantasy

**定位 `[C] both`**。`Category: Gameplay`，按 `/design-system` 落到 **Combat/damage/health** 行：主 `game-designer`，辅 `systems-designer`（公式）、`ai-programmer`（行为）。已经过 `creative-director` 的镜头。

**一句话幻想**：**「我知道这面墙要什么，我让随从去做那件事。」**

**玩家时刻**：诊断屏说「Boss 的回血压过了你的 DPS」。玩家看背包：装备和加点都已经换到位了。他把随从从「强攻」改成「扰敌」——随从不再猛打，转而拖慢 Boss、削掉它的回血窗口。提交，重试，过关。**他换的不是数值，是一个指令。**

**为什么幻想是「下指令」而不是「配数值」**：Pillar 4 要求每个选择换走点什么。若姿态能叠加，就没有「换走」——全都带着最好。**只生效一个**才让「带谁」成为「不带谁」。

**三个锚点之间的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「随从是我的伙伴」（概念第 90 行 Relatedness Minimal） | ⚠ 部分 | 随从**没有血条、永不死**——这是系统 6 的既定事实，不是本系统能改的。伙伴感只能来自**它的行为改变**（换姿态时动作不同），不能来自「保护它」 |
| **「我下指令，随从执行」** | ✅ **首要** | 唯一同时属于玩家判断与 Pillar 4 的动词 |
| 「随从是个可培养的单位」 | ❌ | MVP 只有一个随从、无成长轴；培养属 Alpha |

**幻想对设计提出的要求**：

| 要求 | 落在哪 |
|---|---|
| 随从必须**有足够杠杆**让指令有意义 | `COMPANION_DAMAGE = 10`（总输出 43%），不是 3 |
| 姿态必须**三选一** | R1：任何时刻只一个 |
| 三个姿态必须**各自对应一种威胁** | R2/R3/R4：`survival` / `ttk` / `heal` |
| 换姿态必须**看得出变化** | Visual/Audio：动作、弹道、站位不同 |

**这个幻想不承诺什么**：它**不**承诺随从会被打、会死、会成长。它只承诺「你下的指令会改变战斗的结果，而且不是免费变强」。

> **Relatedness 从 Minimal 降到更低的诚实话。** 概念第 90 行把「随从是唯一的伙伴关系」列为 Minimal 需求。但系统 6 里随从没有血条、永不被攻击、不会死——**没有可失去的东西，就没有依附感**。把它写成「伙伴」会是一个不会被机制兑现的承诺。本系统保留的只有「它的行为会响应你的判断」这一层。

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

## Edge Cases

### E1 — 姿态把受伤降到 1 之后再加护主

**若 `hitTaken = 1` 且姿态是 `guard`**：`max(1, ceil(1 × 600 / 1000)) = max(1, 1) = 1`。

**处置**：护主**不产生任何效果**。这是合法的，不是 bug——已经打不动了，再降没有意义。**不要**为了让护主「总有价值」去掉 `max(1, …)`，那会让它变成无敌。

### E2 — `disrupt` 遇上 `incomingPEN = 0` 的敌人

**若敌人的 `incomingPEN = 0`（band 0 全部、band 2 的前排）**：削破甲**无事可做**，扰敌只剩「拉长攻击间隔 60%」这一半。

**处置**：合法且有意。band 0 的敌人破甲为 0（系统 4 F2 的 `ENEMY_PEN_PROFILE[0] = [0,0,0]`），所以扰敌在 band 0 主要靠拖延。**它的完整价值只在 band 1/2 的 `flank`/`rear` 上兑现**。

### E3 — 敌人没有可拉的间隔

**若 `enemy.periodMs` 已经很大**：`enemyPeriod = ceil(periodMs × 1.6)` 仍然有效，扰敌永远是「更慢」。

**处置**：合法。系统 4 的 `periodMs ∈ [2100, 2400]`，所以扰敌后是 `[3360, 3840]`。**没有上界问题**——它是乘子，不是加数。

### E4 — 玩家提交了姿态但没进 Boss 检验

**若玩家改了姿态但只是继续自动探索**：姿态**不改变普通战斗的结果推导之外的任何东西**——它确实改变普通战斗（系统 6 用同样的乘子），但**不触发任何重新判定**。

**处置**：合法。姿态对普通战斗和 Boss 检验**用同一套乘子**，所以玩家在普通层就能观察到它的效果，不必等到 Boss。

### E5 — 试图提交空姿态

**若 `stance` 为 `null` / `undefined` / `''`**：**拒绝**（`invalid-stance`），提交失败。

**处置**：R1 的「必选一个」在提交时强制。**不提供默认值**——静默补一个 `guard` 会让玩家以为自己选了。

### E6 — `narrow` 声明（系统 10 的 band 1 危害）

**若系统 10 声明 `narrow`**：**无事发生**——本系统任何时刻本来就只生效一个。

**处置**：这是 X2 的内容。系统 10 的 R6/AC24 假定「平时可叠加」，本系统不成立。**band 1 的狭窄必须由别的东西承载，或降级为纯表现。**

### E7 — 随从伤害为 0

**若 `COMPANION_DAMAGE = 0`**（系统 6 E9 承认的合法配置）：三个姿态里**强攻完全失效**（×2.5 的 0 还是 0），护主与扰敌仍有效。

**处置**：合法但退化。**本系统把 `COMPANION_DAMAGE = 10` 定为必选值**，所以这不是正常状态——只有在系统 6 独立运行（未接入本系统）时才会出现。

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

## Visual/Audio Requirements

**姿态必须在画面上看得出来，否则玩家分不清「我改对了」和「我改错了」。**

| 姿态 | 动作 | 弹道/颜色 | 站位 |
|---|---|---|---|
| **护主 `guard`** | 随从移动到玩家与敌人之间，身体外张 | 无弹道（它不攻击）——**必须与另两个明显不同** | 玩家**前方** |
| **强攻 `burst`** | 高频小动作，出手快 | 更亮、更密的弹道 | 与玩家**并排** |
| **扰敌 `disrupt`** | 绕行、游走 | 干扰/减速类特效（不是伤害类） | 敌人**侧后** |

**归属**：动作与特效归系统 23（提灯渲染）/ 24（等距场景）与 `art-director`；本系统只提供三值枚举。

**禁止**：**不得让三个姿态共用同一种弹道颜色。** 姿态是判断面，若视觉无法区分，玩家只能靠读数字判断——那就退化成系统 12 的加点。

**声音**：三姿态各一条音效（`sound-designer`）。切换姿态时有一声短确认音。

## Game Feel

**部分适用。** `Category: Gameplay`，但随从是**自动**的——玩家不操作它，只下指令。

「手感」在这里指**指令的可见后果**：玩家换姿态后，第一场战斗就该看出随从行为变了。若要看三处界面才知道，这个系统就不可用。

**不适用**：无实时输入、无失败时机。「下错指令」的代价是下一场战斗，不是这一瞬。

## UI Requirements

| 消费方 | 读什么 | 显示什么 |
|---|---|---|
| **25** vue-panels | `stance`、`STANCE_DEFS` | 三选一界面、当前姿态 |
| **21** return-summary-panel | 失败轴 | 「随从的姿态没能回答这面墙」 |
| **17** failure-diagnosis | `checks[]` 的 true/false | 点名失败的腿 |

**必须有的界面行为**：

1. **三选一，且恒有一个选中**（R1——不得有「无」选项）
2. **明示「同一时刻只生效一个」**（否则玩家以为能叠加）
3. **每个姿态标明它喂哪条腿**（护主→生存、强攻→输出、扰敌→回血/破甲）
4. **切换后立刻在普通战斗可见**（E4）

**禁止的界面行为**：

1. **不得显示「推荐姿态」**——那会替玩家做 Pillar 4 的判断
2. **不得在 Boss 战前自动切换**——自动切换让姿态变成系统的事
3. **不得把姿态显示成「加成」列表**（暗示可叠加）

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

## Open Questions

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| **OQ1** | **`COMPANION_DAMAGE = 10` 会让系统 4 的三墙互斥结论失效吗？** 随从进 DPS 后玩家总输出上升 **74%**（9.0 → 15.67/s），而系统 4 的 11,329 配装穷举不含随从。若互斥被打破，Pillar 4 条 2 的证据链就断了。 | **Pillar 4 的全部** | X3 重跑（**最高优先**） |
| **OQ2** | **band 2 的腐蚀会不会让扰敌变成自杀？** 拉长攻击间隔让战斗更久，更容易跨过 20 s 腐蚀起点。当前模型没算腐蚀与扰敌的交叉。 | band 2 的可玩性 | Stage A |
| **OQ3** | **护主「不惩罚输出」是否太宽？** 当前 guard 输出 ×1.0。它靠「少了另外两条腿」来构成代价，但如果玩家只用普通战斗（不判墙），护主可能是无脑最优。 | 普通层的判断是否存在 | Stage A |
| **OQ4** | **三姿态够不够撑「每个 Boss 正确姿态不同」？** 只有三面墙（5/10/15）和三个姿态，可能退化成一一映射，玩家背表就能过。是否需要与环境组合（如 band 2 的 eq 破甲）产生第二层。 | Pillar 5 的可重玩性 | Stage A |
| **OQ5** | **`COMPANION_PERIOD = 1500` 是否该随 band 成长？** 当前是定值，意味着随从在全 15 层强度不变。若玩家属性成长，随从占比会下降，强攻的杠杆随之衰减。 | 后期层姿态是否还有效 | Stage A |

**不构成 open question 的三件事**：

- **任何时刻只生效一个姿态** —— 用户裁定 2026-12-07（四轮穷举后的结论）。
- **姿态按效果而非目标定义** —— 用户裁定 2026-12-07（系统 6 是单体模型）。
- **随从是第二输出源** —— 用户裁定 2026-12-07。
