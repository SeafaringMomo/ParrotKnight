# Boss Build Check

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-07
> **Last Verified**: 2026-12-07
> **Creative Director Review (CD-GDD-ALIGN)**: **CONCERNS 2026-12-07** — Phase 5 run in-session. Pillar 5 is served by R1: a two-parameter signature with no `rng` means "the wall is independent of randomness" is enforced by the compiler rather than by every implementer remembering not to use it. Pillar 4 is served by R5: each leg reports `actual` and `threshold`, so "your loadout was wrong" becomes a readable sentence rather than a boolean — and F5's refusal to short-circuit is what keeps the diagnosis honest (a leg the player has headroom on is still shown). Anti-pillars hold: no recommendation of what to change, no rewriting the player's judgement. **The CONCERNS are X1/OQ1 and OQ2.** X1 (RESOLVED 2026-12-29): the "585/580" reading was this system's own truncation bug — `44/34/9/58` dropped the VIT dimension. Read as the 5-tuple `44/34/9/16/58` (RES 9, VIT 16, HP 58), `hybrid` PASSES Boss 15 at 540/580, matching system 4's table. There is no contradiction. OQ2: system 4's 11,329-build three-wall sweep was computed on the single-source model and does not include the companion, whose damage system 14 just raised to 43% of output. **OQ2 still attacks Pillar 4 condition 2's evidence chain and is not this system's to fix; X1 is now closed.**
> **Implements Pillar**: Pillar 5「Boss 是考试，考的是你的配装」——本系统是那张考卷的判分机：纯函数、无随机、用玩家上次提交的配装判生死；Pillar 4「你的配装是答案」——它把「配装对了」变成逐条可读的通过/失败，而不是一个布尔值

## Summary

本系统是**墙的判分机**：给定一份 `SubmittedBuild`（装备 + 加点 + 姿态）和一行 `BossDef`，返回「过或不过」**以及每一条 check 腿的实际值与阈值**。它是纯函数、无随机、无状态——`resolveBoss(build, bossDef)` 的两参签名由 C-1 强制（签名里不出现 rng，"墙与随机无关"由类型系统保证，而不是靠约定）。

**它存在的唯一理由是 Pillar 5**：如果玩家要先读文字才知道考什么，墙就只是一个数字门。本系统产出的逐腿证据是系统 17 诊断屏的输入——**没有证据字段，17 就只能说「你输了」**。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `combat-resolution`（6）、`equipment-and-statblock`（8）、`companion-and-stances`（14）、`floor-and-boss-definitions`（4）

## Overview

本系统做三件事，按依赖顺序：

1. **组装 `SubmittedBuild`。** 装备（系统 8 的 `block`）+ 加点（系统 12 的 `points`）+ 姿态（系统 14 的 `stance`）合成系统 5 的最终属性。**这三个参数此前分属三个系统，没有一处同时见过它们**——本系统是第一个。
2. **跑墙的判定。** 用**系统 6 的时间线模型**（含随从与姿态）而非系统 4 F6 的单源公式。理由见下。
3. **产出逐腿证据。** 每条 check 腿返回 `{passed, actual, threshold, unit}`，系统 17 直接引用。

**为什么改用系统 6 的时间线模型（用户裁定 2026-12-07）。** 系统 4 F6 的公式是**单伤害源**的：

```
netSwingPermille = playerDamage × 1000 − healPerSec × playerPeriodMs
```

它没有随从、没有姿态。而系统 14 刚把随从抬到玩家总输出的 **43%**——用 F6 判墙，**随从在墙前完全不存在，三个姿态也就完全无效**，Pillar 5 的「每个 Boss 正确姿态不同」直接不成立。

**代价可控，已实测。** 把 F6 的单源公式换成系统 6 的时间线（含随从、无姿态），在 5 个 `POW` × 5 个 `SPD` × 5 个 `VIT` × 4 个 `HP` × 3 面墙 = **1,500 组判定**（500 配装 × 3 墙）上，判定一致率是：

| 墙 | 一致率 |
|---|---|
| Boss 5（`endurance`） | **100%** |
| Boss 10（`sustain`） | **96%** |
| Boss 15（`dual`） | **99%** |

**所以墙的现有数值基本不用改**，只是补上它表达不了的两件事：随从与姿态。差异集中在 `sustain`（4%），原因是时间线的伤害在时间上不均匀（玩家和随从的节拍不同频），而 `netSwingPermille` 是把它摊平成一个平均值。

> **W-4 已关闭（2026-12-29）：`585/580` 是本系统自己的截断错误，不是与系统 4 的矛盾。** `44/34/9/58` 漏掉了 VIT 一位——系统 4 的表头是五元组「POW/SPD/RES/VIT/HP」，正确读法是 `44/34/9/16/58`（RES 9、VIT 16、HP 58）。按五元组复算：`effArmor 9`、`DR 152`、`hitTaken 17`、腐蚀后 19，`taken(40 s) = 15×17 + 15×19 = 540 < 580` → **过**，与系统 4 的表一致。系统 17 的复审日志（2026-12-11）早已判明这是 VIT 截断误读。
>
> **这不是本系统引入的差异——是系统 4 表格里的一个算术错误或一个没写清的假设**（可能原本想算 `RES`，但 F6 不读 `RES`）。记录为 OQ1 / X1，**没有擅自改系统 4 的表格**。

## Player Fantasy

**定位 `[C] both`**。`Category: Gameplay`，落到 **Combat/damage/health** 行：主 `game-designer`，辅 `systems-designer`（公式）、`qa-lead`（可测性）。

**一句话幻想**：**「我知道我错在哪一条，而且我知道差多少。」**

**玩家时刻**：Boss 连败五次，队伍停下。诊断屏不是「你输了」，而是（`duel 36/42/9/64` 打 **Boss 10** 的真实复算）：

```
heal      ✗  净输出 −12916 毫‰/s   （阈值 0，永远打不死）
ttk       ✗  打不死（INFINITY / 60000）
survival  ✓  撑住 600 / 640           （窗口退回超时 60 s）
```

再打 Boss 5（`endurance`，只有一条腿）：

```
survival  ✗  承受 667 / 上限 640   （差 27）
```

玩家看到的是**每条腿各自差多少**，于是知道该换哪一面。**他不是在猜，他在读一封信。**

**为什么本系统的幻想是「读得懂」而不是「打得赢」**：打不赢是 Pillar 5 要说的事。本系统的职责是让失败**可诊断**。Pillar 4 条 4 的诊断屏不是 UI 装饰——它是这个产品假设的测量仪器。没有它，玩家分不清「我回来变强了」和「我回来判断对了」，而核心假设要测的正是后者。

**三个锚点之间的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「Boss 很难」 | ❌ | 难是系统 4 的数值，不是本系统的输出 |
| **「失败是可读的」** | ✅ **首要** | 唯一属于本系统、且是 Pillar 4 要测的那件事 |
| 「一次就知道该改什么」 | ⚠ 部分 | 本系统给证据，**不给建议**——建议会替玩家做判断 |

**幻想对设计提出的要求**：

| 要求 | 落在哪 |
|---|---|
| 每条腿必须带**实际值和阈值** | `BossOutcome.checks[]` 的形状（用户裁定 2026-12-07） |
| 判定必须**确定性** | C-1：签名里没有 rng |
| 必须**说明是哪条腿** | 词汇表固定为 `["survival", "ttk", "heal"]`（系统 4 R6） |
| 不得**替玩家推荐** | UI 章节禁止 |

**这个幻想不承诺什么**：它**不**承诺「照着诊断屏改就一定能过」。玩家仍可能选错装备形状。本系统只承诺**把失败说清楚**。

> **一个诚实的限制。** 实测姿态只在 **20% / 2% / 7%** 的配装上改变判定结果（见 OQ3）。也就是说：诊断屏说「换姿态救不了这面墙」大多数时候是对的。这不削弱本系统——反而让它的证据更有价值，因为**它能让玩家停止浪费时间去试一个没用的旋钮**。

## Detailed Design

### Core Rules

**R1 — 签名恰好两个参数，且没有 rng。**

```
resolveBoss(build: SubmittedBuild, bossDef: BossDef) -> BossOutcome
```

`resolveBoss.length === 2`。签名里没有 `rng`，所以 C-1（「墙与随机无关」）由**类型系统**强制，而不是靠每个实现者记得别用它。

> **这是对索引契约的一处修正。** `systems-index.md` 写的是 `resolveBoss(build, bossDef, rng) → outcome`，同一句又说「`rng` 永远不能影响胜负」。签名里留一个永远不能用的参数，等于靠约定。系统 2 的 R6 已经提出改为两参（其 X1），**本系统按两参写**。

**R2 — `SubmittedBuild` 是三块，但**组装已在本系统之外完成**（C-2）。**

```
SubmittedBuild = {
  block:  StatBlock,                  # 系统 8：base + 装备 + 加点，已折好的最终属性
  points: { POW, SPD, RES, VIT },     # 系统 12：加点（每点 +POINT_VALUE），仅供校验与展示
  stance: 'guard'|'burst'|'disrupt',  # 系统 14
}
```

**本系统不拥有这个类型**（索引第 31 行：它进系统 1 的信封，作为具名类型定义，不归任何游戏系统所有）。本系统只**读**它，**不做任何加法**。

> **C-2 撤掉了本系统的组装职责（2026-12-25）。** 旧稿的 R2 在这里写 `final.POW = block.POW + points.POW × POINT_VALUE`，并在 R3 里把它说成「校验而非加法」。那条自述是错的：`block` 若已含加点，加它是双记；若不含，不加就是漏记 —— **两种读法都自洽，所以两种实现都会有人写**。而且它读的 `block.POW` **在系统 8 的类型上根本不存在**（8 是 `block.flat.POW`）。现在唯一的折点是 8 的 `compose(equipped, points, deriveAffixes)`，本系统读到什么就用什么。

**最终属性就是 `block.flat`**：

```
final.POW = block.flat.POW      # 已含 base 12 + 装备 + points × 1
final.SPD = block.flat.SPD
final.RES = block.flat.RES
final.VIT = block.flat.VIT
final.HP  = block.flat.HP       # HP 不可加点，见系统 12
PEN       = block.PEN_permille  # 整数千分比，系统 3/8 的约定
```

> **`HP` 没有加点项，这是系统 12 的既有决定。** 系统 12 的 `points` 只有四个键（`POW/SPD/RES/VIT`），`HP` 不在其中——它回答了系统 8 的 OQ1。**不要"顺手"给 `HP` 补一个加点项**，那会改变系统 12 的守恒律 `unspentPoints + Σpoints = level − 1`。

**R3 — 本系统做**恒等**校验，不做加法。**

```
require block.flat is a complete StatBlock            # 五属性 + pct + PEN_permille 全在场
require every flat[attr] >= 1                          # 系统 5 的下钳；0 会让 F2 除零
require block.PEN_permille ∈ [0, 900]                  # 系统 3/8 的钳值
```

**三条都是恒等检查：不满足就抛 `BuildError`，不修补、不相加、不钳制。**

> **为什么本系统不再是"跨片检查点"。** 系统 12 的 OQ4 原指望在这里做 `unspentPoints + Σpoints = level − 1`。**C-2 之后本系统拿不到 `level`**（它不在 `SubmittedBuild` 里，也不该在——那会让墙依赖等级片的形状）。所以**那个守恒式仍然无家**，本系统不再冒充它的落点。**OQ4 保持未闭合**，正确的位置是信封层或系统 7 与 12 的共享校验，见系统 12 的 X2。

**R4 — 判定用系统 6 的时间线模型，不用系统 4 F6 的单源公式。**

```
playerPeriodMs = clamp(ceil(10000 / SPD), 200, 2000)              ← 系统 5 F2
playerDamage   = max(1, POW − bossArmor)                           ← 系统 5 F1，PEN = 0
playerMaxHp    = HP × 10                                           ← 系统 5 F4

stance         = stanceModifiers(build.stance)                     ← 系统 14 F1
localHit       = max(1, ceil(hitTaken × (1000 − interceptPermille) / 1000))
enemyPeriod    = max(1, ceil(bossPeriodMs × enemyPeriodPermille / 1000))
companionDmg   = COMPANION_DAMAGE × companionDamagePermille / 1000

dealt(T) = floor(T / playerPeriodMs) × playerDamage
         + floor(T / COMPANION_PERIOD) × companionDmg
taken(T) = floor(T / enemyPeriod) × localHit
```

**`dealt(T) ≥ bossHp` 的最小 `T` 就是 `netTTKms`。** 求解用二分，不用浮点。《收敛证明与边界见 F2。》

> **为什么这是对的，而不只是"更完整"。** 系统 4 F6 的 `netTTKms = ceil(bossHp × 1000 / netSwingPermille) × playerPeriodMs` 把伤害摊平成一个**平均值**。当只有一个伤害源、且它的节拍与 Boss 的判定窗口对齐时，平均值和时间线给出同一个答案——**这就是实测 B5 100%、B15 99% 的原因**。一旦有两个不同频的伤害源（玩家 `periodMs` 与随从 `COMPANION_PERIOD`），摊平就会偏移。`sustain` 的 4% 差异全部来自这里。
>
> **`PEN = 0` 是正确读法，不是保守假设（D-1，2026-12-28）。** 三面墙的护甲是 **0 / 12 / 9**，全部 **≤ 交叉点 `A* = 1/PEN_RATE = 12.5`**。按系统 5 F1，破甲在 `enemyArmor ≤ A*` 时是**净亏**（它吃掉预算换取对低护甲的削减，收益为零或负）——所以**即使墙读玩家破甲，带破甲的配装也只会更差**。`playerDamage = max(1, POW − bossArmor)` 因此不是「假设玩家没有 PEN 装」，而是「墙的护甲低于破甲的临界点，读了也只有坏处」。**破甲的价值在普通遭遇（band 1/2 的高护甲怪），不在墙上**；这是系统 3 fantasy #3 的 D-1 裁定。旧稿的理由写成「band 0–1 的玩家没有 PEN 装」，那会让读者以为这是一个临时妥协——它不是。

**R5 — 三条 check 腿的定义，逐腿带回实际值。**

```
checks: [
  { leg: 'survival', passed, actual, threshold, unit },
  { leg: 'ttk',      passed, actual, threshold, unit },
  { leg: 'heal',     passed, actual, threshold, unit },
]
```

`axis` 决定哪几条腿在场（系统 4 R6 的映射）：`endurance → ['survival']`；`sustain → ['heal','ttk','survival']`；`dual → ['heal','ttk','survival']`。

| 腿 | `actual` | `threshold` | `unit` | 判据 |
|---|---|---|---|---|
| `survival` | `taken(window)` | `playerMaxHp` | `'damage'` | `actual < threshold` |
| `ttk` | `netTTKms`（或 `'INFINITY'`） | `resolveTimeoutSec × 1000` | `'ms'` | `actual ≤ threshold` |
| `heal` | `netDpsMilli`（净输出，可为负） | `0` | `'milli‰/s'` | `actual > threshold` |

**`unit` 是机器码，不是中文标签（C-8，2026-12-25）。** 三个值是闭集 `'damage' | 'ms' | 'milli‰/s'`，由系统 17 的 `export type Unit` **同名同值**定义。系统 15 是**生产者**，17 是**消费者**，两者必须发同一套字符串——旧稿在这里发中文（`伤害`/`毫秒`/`毫‰/秒`），而 17 的 R10 逐位对拍与 AC39、系统 21 的格式化器全建立在那套机器码上，于是三者谁也接不上谁。**中文只活在散文里，不进数据。**

> **`heal` 的 `actual` 是 `netDpsMilli`，不是一个符号（C-8）。** 旧稿写 `bossHp × 1000 / netDpsPermille` 的符号、`unit` 留空——但本文件的 F3、AC14–17 与 17 的 AC12（`heal.actual === -12916`）用的都是 `netDpsMilli`。一个符号既画不出诊断屏的「实际值」，也无法与 17 逐位对拍。**保留带符号的毫‰/秒整数，单位 `'milli‰/s'`。**

**每条腿必须同时给出 `actual` 与 `threshold`**（用户裁定 2026-12-07）。这是索引第 29 行的硬要求：**15 签名里没有证据字段，17 就不存在**。

> **`survival` 的 `actual` 是伤害，不是毫秒。** 系统 4 F6 已经踩过这个坑（`takenMs` 改名 `damageTaken`）。**本系统沿用「伤害」单位**，单位字段写死为 `'damage'`，防止实现者把它塞进毫秒变量。

**R6 — 判定窗口按 `axis` 取，两处不同不是笔误。**

| `axis` | `survival` 的窗口 |
|---|---|
| `endurance` | `resolveTimeoutSec × 1000`（撑满全场） |
| `sustain` | `netTTKms`（打到那一刻） |
| `dual` | `resolveTimeoutSec × 1000`，**含腐蚀** |

这是系统 4 F6 的既有裁定，**本系统原样继承**。`dual` 的腐蚀：`effArmor` 减半、`DR` 重算，从 `CORROSION_ONSET_SEC` 之后生效。

> **系统 4 F6 没有回答的一个情形：`sustain` 墙打不死时，`survival` 的窗口是什么？** F6 说 `sustain` 的窗口是 `netTTKms`——但 `netTTKms` 可以无穷（回血快过输出）。**本系统补一条规则：`killable = false` 时，`survival` 的窗口退回 `resolveTimeoutSec × 1000`。** 理由：打不死意味着战斗会一直拖到超时，玩家确实会挨满整场。若退回 `0`，存活腿会白白通过，而玩家在游戏里是必死的。
>
> **这条规则只影响 `sustain`**——`endurance` 的窗口本来就是超时，`dual` 的窗口是超时（因为 `dual` 要求打满全场）。**实测影响**：`duel 36/42/9/64` 打 Boss 10，`taken(60 s) = 50 × 12 = 600 < 640`，存活腿过——而玩家仍然过不了这面墙（`heal` 与 `ttk` 双败）。这正是诊断屏该说的话：**「你不是站不住，你是打不死它。」**

**R7 — 本系统是纯函数：无状态、无随机、无时钟。**

| 禁止 | 理由 |
|---|---|
| `Math.random` / RNG | C-1 |
| `Date.now` / 时钟 | 离线与在线必须同结果 |
| 写 `GameState` | 它是判分机，不是记录器 |
| 修改 `build` 或 `bossDef` | 入参只读 |

**R8 — 本系统不持有连败计数。**

连败、`checksThisAbsence`、终局判定归系统 16。**若本系统自己长出一个 `consecutiveBossLosses`，在线与离线会给出不同结果**（索引第 30 行）。

### States and Transitions

**本系统没有状态。** 它是一个纯函数，每次调用独立。

| 输入 | 输出 |
|---|---|
| 同一 `(build, bossDef)` | 恒同一个 `BossOutcome` |
| 不同 `build.stance`，其余相同 | 可能不同的 `BossOutcome`（实测只在 20%/2%/7% 的配装上不同，见 OQ3） |

**唯一的「状态」是调用方持有的**：系统 16 的连败计数器、系统 18 的推进游标。**本系统不读写它们。**

### Interactions with Other Systems

**上游（4 个）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **4** floor-and-boss-definitions | **硬** | 整个 `BossDef` 行（`axis`/`hp`/`damage`/`periodMs`/`armor`/`incomingPEN`/`healPerSec`/`resolveTimeoutSec`） | ✅ 系统 4 第 481 行已列本系统 |
| **6** combat-resolution | **硬** | 时间线模型（`dealt`/`taken`）、`hitTaken`、`effArmor` | ⚠ 系统 6 第 542 行**明确说不列本系统**（两者并列，C-3 链是执行顺序不是数据依赖）。本系统是**唯一**把它的模型用到墙上的地方——记录为 X4 |
| **8** equipment-and-statblock | **硬** | `build.block` | ⚠ 系统 8 定义了 `submittedBuild` 的冻结语义（第 23 / 105 / 107 行）但**下游表里没有本系统**——它的 X2 只讨论了 `submittedBuild` 的归属。记录为 X3 |
| **14** companion-and-stances | **硬** | `build.stance`、四个乘子 | ✅ 系统 14 的 R4 与 Dependencies 已列本系统为第三个输入 |

**下游（3 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **16** run-progression-stall-and-band-gate | **硬** | `outcome.passed`（连败计数） |
| **17** failure-diagnosis | **硬** | `outcome.checks[]` 的 `actual`/`threshold` |
| **18** offline-simulation | **硬** | 在 C-3 链里调用（`6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`） |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 4 的 `checks[]` 必须与 `axis` 一致 | 诊断屏点名一条不存在的轴（系统 4 R6 已校验） |
| 系统 8 的 `block` 必须已含加点 | 本系统 R3 的校验会拒绝，或双记 |
| 系统 14 的 `stance` 必选、无空值 | 组装失败 |
| 系统 6 的 `taken` 与 `dealt` 必须与系统 6 一字不差 | 离线与在线分叉 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 16 只读 `passed`，不自己判 | 两份判定分叉 |
| 系统 17 只用 `checks[]`，不重算 | 诊断与判定分叉 |
| 系统 18 只调一次（C-3 链内） | 双记 |

**本系统明确不做**：不记连败（→ 16）、不点名建议（→ 17）、不推进（→ 18）、不掷随机（→ 2）、不定义墙的数值（→ 4）、不实现普通战斗（→ 6）。

## Formulas

### F1 — 读取最终属性（恒等，不组装、不加法）

The `readFinal` step is defined as:

```
readFinal(build) -> final
  final.POW = build.block.flat.POW
  final.SPD = build.block.flat.SPD
  final.RES = build.block.flat.RES
  final.VIT = build.block.flat.VIT
  final.HP  = build.block.flat.HP
  PEN       = build.block.PEN_permille
```

**本系统不组装、不做属性加法。** `block.flat` 已经是系统 8 的 `compose(equipped, points, deriveAffixes)` 折好 base + 装备 + 加点的**最终属性**（C-2）。上式的五个等式**全部是恒等**。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `block` | `StatBlock` | 见系统 8 | 系统 8 | `flat` 是最终属性；`PEN_permille` 是整数千分比 |
| `points` | `{POW,SPD,RES,VIT}` | 每项 ≥ 0 | 系统 12 | 加点，**本系统不再用它校验**（拿不到 `level`，见 R3） |
| `stance` | enum | 三值 | 系统 14 | 姿态 |

**Output Range:** 恒等于 `block.flat` 的五个字段，加上 `PEN_permille`。

**Example:** `block.flat = {POW 52, SPD 34, RES 10, VIT 20, HP 75}`、`PEN_permille = 480`：

```
final = {52, 34, 10, 20, 75}, PEN = 0.480
```

**Boundaries:**

| Input | Result |
|---|---|
| `flat` 五项全在场且 ≥ 1 | 通过 |
| 任一 `flat[attr] = 0` | **拒绝** `build-inconsistent`（系统 5 的下钳被绕过） |
| `PEN_permille` 越出 `[0,900]` | **拒绝** `build-inconsistent` |
| `points` 含 `HP` 键 | **拒绝** `hp-not-allocatable`（形状错误，在组装时已该被系统 12 拦住） |

**Invariants:** `final` 与 `block.flat` 逐字段相同。**本系统绝不修改属性值**——它只读。

### F2 — 净 TTK（时间线模型，二分求解）

The `netTTK` formula is defined as:

```
netTTK(final, bossDef, stance) -> { ttkMs, killable }

playerPeriodMs = clamp(ceil(10000 / final.SPD), 200, 2000)      ← 系统 5 F2
playerDamage   = max(1, final.POW − bossDef.armor)               ← 系统 5 F1，PEN = 0
sm             = stanceModifiers(stance)                          ← 系统 14 F1
companionDmg   = floor(COMPANION_DAMAGE × sm.companionDamage / 1000)

dealt(T) = floor(T / playerPeriodMs) × playerDamage
         + floor(T / COMPANION_PERIOD) × companionDmg

netTTK = min { T ≥ 0 : dealt(T) − floor(bossDef.healPerSec × T / 1000) ≥ bossDef.hp }
```

**求解用二分，量程 `[0, resolveTimeoutMs × 2]`。** 二分 21 次足够覆盖 2,000,000 ms。**不展开成闭式，不用浮点**——`dealt(T)` 是阶梯函数，它的零点在阶梯上，闭式解会在节拍边界差一刀。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `final.SPD` | int | 1–∞ | 系统 5 | 速度，决定玩家节拍 |
| `final.POW` | int | 1–∞ | 系统 5 | 力量，决定每刀伤害 |
| `bossDef.armor` | int | 0–30 | 系统 4 | Boss 护甲 |
| `bossDef.hp` | int | 1–9999 | 系统 4 | Boss 血量（`endurance` 墙为 0，不走本式） |
| `bossDef.healPerSec` | int | 0–999 | 系统 4 | Boss 每秒回血（整数） |
| `COMPANION_DAMAGE` | int | 10 | 系统 14 | 随从每击伤害 |
| `COMPANION_PERIOD` | int | 1500 | 系统 14 | 随从攻击间隔 |
| `playerPeriodMs` | int | 200–2000 | 计算 | 玩家节拍（同系统 5 F2 的钳制） |

**Output Range:** `[0, ∞)`；不可击杀时 `killable = false`，`ttkMs = INFINITY`。

**Example:** `POW 24, armor 12, SPD 12` → `playerDamage = 12`，`playerPeriodMs = ceil(10000/12) = 834`。随从 `floor(10 × 1000/1000) = 10`，间隔 1500 ms：

```
dealt(834)  = 1×12 + 0×10 = 12
dealt(1500) = 1×12 + 1×10 = 22
dealt(1668) = 2×12 + 1×10 = 34
dealt(3000) = 3×12 + 2×10 = 56
```

窗口越长越贴近摊平值，而不是一开始就相等：

| 窗口 `T` | `dealt(T)` | 等效 DPS |
|---|---|---|
| 3,000 ms | 56 | **18.67/s** |
| 6,000 ms | 124 | 20.67/s |
| 30,000 ms | 620 | 20.67/s |
| 600,000 ms | 12,628 | 21.05/s |
| 摊平极限 | — | `12/0.834 + 10/1.5 = 21.06/s` |

**`sustain` 那 4% 的差异全部来自这张表的第一行。** Boss 10 的净 TTK 就在几秒的量级，时间线还没收敛到摊平值，而 `netSwingPermille` 直接用了极限值。`endurance` 的窗口是整场超时（30 s+），已经收敛，所以 100%；`dual` 的窗口是 40 s，也基本收敛，所以 99%。

**纯负例（tank 打 Boss 10）**：`final.POW 24 − armor 12 = 12` 每刀，`playerDps = 12000/834 = 14388 毫‰/s`，随从 `6666`，合计 `21054`；而 `healPerSec 120` = `120000` 毫‰/s。**净输出 −98946（`netDpsMilli`），恒不为正**，二分跑到上界仍未达标 → `killable = false`。

**Boundaries:**

| 输入 | 结果 |
|---|---|
| `dealt(0) ≥ hp`（`hp = 0`） | `ttkMs = 0`（`endurance` 不走本式，见 R6） |
| 净输出 ≤ 0 | `killable = false`，`ttkMs = INFINITY` |
| `SPD = 1` | `playerPeriodMs = 2000`（上限钳制） |
| `SPD = 50` | `playerPeriodMs = 200` → 实为 `ceil(10000/50) = 200`，恰好在下限 |
| 二分上界仍未达标 | `INFINITY`，**不是上界值** |

**Invariants:** `dealt(T)` 单调不减 → 二分合法；`killable = false` 时 `ttkMs` 必须是哨兵 `INFINITY`，**不能**返回一个很大的数（那会让下游以为「打得到，只是慢」）。

### F3 — 回血腿（Boss 的净恢复）

The `healLeg` formula is defined as:

```
playerDpsMilli = playerDamage × 1000000 / playerPeriodMs
companionDpsMilli = COMPANION_DAMAGE × 1000000 / COMPANION_PERIOD
netDpsMilli    = playerDpsMilli + companionDpsMilli − bossDef.healPerSec × 1000

passed = netDpsMilli > 0
```

**这条腿问的是「打得到吗」，不是「打多快」。** 它是 `sustain` 与 `dual` 墙的前置：净输出不为正时，`ttkMs` 是无穷，其余两条腿无意义。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `playerDpsMilli` | int | 1–∞ | 计算 | 玩家每秒伤害（毫单位） |
| `companionDpsMilli` | int | 0–∞ | 计算 | 随从每秒伤害（毫单位） |
| `bossDef.healPerSec` | int | 0–999 | 系统 4 | Boss 每秒回血 |
| `netDpsMilli` | int | 负–正 | 计算 | 净值 |

**Output Range:** `actual = netDpsMilli`，`threshold = 0`，`unit = 'milli‰/s'`。

**Example:** `glass` 打 Boss 10（`POW 70, SPD 50, armor 12, healPerSec 120`）：

```
playerPeriodMs = 200, playerDamage = 58 → playerDpsMilli = 290000
companionDpsMilli = 10 × 1000000 / 1500 = 6666
netDpsMilli = 290000 + 6666 − 120000 = 176666    ✅ 过
```

**Boundaries:**

| 配置 | `netDpsMilli` | 判据 |
|---|---|---|
| tank @B10（POW 24 / SPD 12） | **−98946** | 败 |
| duel @B15（POW 36 / SPD 42, heal 100） | **+19636** | 过 |
| `healPerSec = 0`（Boss 5） | 恒为正 | 过（但 `endurance` 墙不出这条腿） |
| 恰好 `netDpsMilli = 0` | **0** | **败**（需要 `> 0`，不是 `≥ 0`） |

**Invariants:** 玩家的 `playerDamage = max(1, …)` 保证 `playerDpsMilli > 0`；所以本腿失败的唯一原因是 **Boss 回血快过玩家输出**，绝不会因为「玩家伤害算成 0」。

### F4 — 存活腿（累计伤害 vs 生命上限）

The `survivalLeg` formula is defined as:

```
final.SPD → enemyPeriodMs = bossDef.periodMs（基数）
sm        = stanceModifiers(stance)
localHit  = max(1, ceil(hitTaken × (1000 − sm.interceptPermille) / 1000))
enemyPeriod = max(1, ceil(bossDef.periodMs × sm.enemyPeriodPermille / 1000))
maxHp     = final.HP × 10

takenUntil(ms) = floor(ms / enemyPeriod) × localHit          # 无腐蚀
passed = takenUntil(window) < maxHp
```

`hitTaken` 来自系统 6 F3（`effArmor` → `DRpermille` → `hitTaken`）。`window` 按 R6 的 `axis` 表取。

**腐蚀（仅 `dual`）**：`effArmor` 在 `CORROSION_ONSET_SEC` 后减半，`hitTaken` 重算：

```
takenUntil(ms) = pre × localHit + post × localHitCorroded
  where total = floor(ms / enemyPeriod)
        pre   = min(total, floor(onsetMs / enemyPeriod))
        post  = total − pre
        onsetMs = CORROSION_ONSET_SEC × 1000 = 20000
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `final.VIT` | int | 1–∞ | 系统 5 | 决定 `effArmor` |
| `final.HP` | int | 1–∞ | 系统 5 | `maxHp = HP × 10` |
| `bossDef.damage` | int | 1–60 | 系统 4 | Boss 每击伤害 |
| `bossDef.incomingPEN` | int | 0–1000 | 系统 4 | Boss 穿透（千分比） |
| `bossDef.periodMs` | int | 2100–2400 | 系统 4 | Boss 攻击间隔 |
| `window` | int (ms) | 见 R6 | 计算 | 判定窗口 |

**Output Range:** `actual = takenUntil(window)` ≥ 0；`threshold = maxHp`。

**Example:** `hybrid 44/34/9/16/58` 打 Boss 15，窗口 40 s（`dual` 取超时）：

```
effArmor = floor(16 × (1000 − 400) / 1000) = 9
DRpermille = min(750, floor(1000 × 9 / (9 + 50))) = 152
hitTaken = max(1, ceil(20 × (1000 − 152) / 1000)) = ceil(16.96) = 17
腐蚀后：effArmor 9/2 = 4 → DR 75 → hitTakenCorroded = ceil(20 × 925/1000) = 19
```

**精确复算（已在 Python 中核对，2026-12-29）：** `taken(40 s) = 15 × 17 + 15 × 19 = 540`，`maxHp = 58 × 10 = 580`，**540 < 580 → 过**。

**这与系统 4 的表一致**：`hybrid` 过 Boss 15。旧的「差 5 点」来自把 RES 当成 VIT 的四元组截断（W-4，2026-12-29 关闭）。

**Boundaries:**

| 输入 | 结果 |
|---|---|
| `final.VIT = 0` | `effArmor = 0` → `DR = 0` → `hitTaken = bossDamage` |
| `final.HP = 1` | `maxHp = 10`，几乎必败（设计上不应出现） |
| 腐蚀 | `dual` 且 `window > 20 s` 时必须算两段 |
| `sm.interceptPermille = 400`，`hitTaken = 1` | `max(1, ceil(0.6)) = 1`，**护主无效**（系统 14 E1） |

**Invariants:** `takenUntil` 单调不减；`max(1, …)` 保证每击至少 1 点，**永不免疫**（同系统 6 F3 的原则）。

### F5 — 汇总：`passed` 与 `checks[]`

```
for each leg in legsFor(bossDef.axis):
    leg.passed = legAlgorithm(leg)
passed = AND over all legs
```

```
legsFor('endurance') = ['survival']
legsFor('sustain')   = ['heal', 'ttk', 'survival']
legsFor('dual')      = ['heal', 'ttk', 'survival']
```

**三条腿全部算完再短路**，不是遇到第一个失败就返回。**诊断屏必须看到全部三条腿的实际值**——如果短路，玩家只看到第一条失败的腿，会以为改它就够了。

**Output Range:** `checks[]` 长度恒等于 `legsFor(axis).length`（1 或 3）。
**Invariants:** `passed === checks.every(c => c.passed)`；**没有腿被跳过**。


## Edge Cases

### E1 — Boss 血量是 0（`endurance` 墙）

**若 `bossDef.hp = 0`**（Boss 5）：没有「打死」这回事，**只有一条腿**——撑满 `resolveTimeoutSec`。

**处置**：`legsFor('endurance') = ['survival']`，`ttk` 与 `heal` 都不在场。**不要让 F2 去解一个 `hp = 0` 的方程**——它会立刻返回 `ttkMs = 0`，诊断屏就会显示「0 秒击杀」，与这面墙的含义完全相反。`axis` 必须在调用 F2 之前就分流。

### E2 — 净输出恰为 0

**若 `netDpsMilli = 0`**（Boss 回血恰好等于玩家输出）：判**败**（F3 要求 `> 0`，不是 `≥ 0`）。

**处置**：这不是浮点误差，是整数等式的精确边界。若判「平」，玩家会看到一个永远打不完的 Boss 被标成「过」，然后在游戏里实际打不完。**平局判给墙。**

### E3 — `ttk` 恰好等于超时

**若 `netTTKms = resolveTimeoutMs`**（恰好卡在超时那一毫秒）：按 R5，`ttk` 判据是 `actual ≤ threshold`，**判过**。

**处置**：过。与 E2 的方向相反，这是刻意的：打得到就打过，打不到才败。两条边界一个「平局判墙」，一个「平局判玩家」，因为它们是**不同的判据**——`heal` 问的是「能不能打死」，`ttk` 问的是「来不来得及」。

### E4 — `HP` 为 0 或极小

**若 `final.HP = 0`**：`maxHp = 0`，`takenUntil(...) < 0` 恒为假，**存活腿必败**。

**处置**：合法但不该出现——系统 5 的基础值下界保证 `HP ≥ 1`。本系统**不补 `maxHp` 下限**（补了会掩盖系统 5 的越界）；若实测出现，是系统 5 或系统 8 的上游缺陷，记录为诊断信息而不是静默修正。

### E5 — 缺少 `block`（从未提交过配装）

**若 `submittedBuild = null`**（系统 8 第 90 行：`null` = 从未提交）：本系统**不被调用**。

**处置**：这是调用方的责任（系统 16 / 18）。`resolveBoss` 的入参类型不可为空——**`null` 在类型层就该被拒绝**，而不是在函数体里返回一个「假的失败」。返回假失败会让连败计数器 +1，而玩家其实什么都没做。

### E6 — `block.flat` 形状不完整或值越界

**若任一 `flat[attr] < 1`、`flat` 缺键、或 `PEN_permille` 越出 `[0,900]`**（例如存档迁移把某字段写丢）：**拒绝**，抛 `build-inconsistent`，不判过也不判败。

**处置**：**不是一次失败**，是一次错误。若判败，玩家会以为配装有问题；若判过，错误被掩盖。见 E7 的处理方式——本系统的错误必须与判定分离。

> **旧稿这里是 `block.POW < points.POW × POINT_VALUE → points-not-folded`，已删除（C-2）。** 那条检查要求本系统同时拿到 `level`（算守恒上界）与一个**已含加点的 `block`** 却又要重算加点 —— 它既拿不到 `level`，重算也是双记。形状校验是它能诚实地做的全部。

### E7 — 错误与失败的区分

`BossOutcome` 有两种「不通过」，**绝不能混为一谈**：

| 情况 | 返回 | 连败计数 | 诊断屏 |
|---|---|---|---|
| 配装自洽但打不过 | `{ passed: false, checks: [...] }` | **+1** | 显示三条腿的实际值 |
| 配装本身不自洽 | **抛 `BuildError`**，不返回 `BossOutcome` | **不变** | 显示错误，不显示腿 |

**处置**：错误必须**抛出**，不能伪装成一个失败的 `BossOutcome`。否则系统 16 会把一次存档缺陷记成一次战败，玩家会看到「你已经连败六次」而其中三次是 bug。

### E8 — `stance` 非法

**若 `build.stance` 不在 `['guard','burst','disrupt']` 中**：抛 `invalid-stance`（系统 14 R1 的 E5 已在提交时拦截；本系统是第二道）。

**处置**：抛出。**不默认成 `guard`**——那会让一次缺陷看起来像一次合法判定。

### E9 — 腐蚀窗口短于 `CORROSION_ONSET_SEC`

**若 `dual` 墙的 `window < 20000 ms`**（Boss 15 超时 40 s，正常不会）：`pre = total`，`post = 0`，全部按未腐蚀算。

**处置**：F4 的分段公式自然退化为无腐蚀情形，**不需要特判**。这是分段的正确性，不是巧合——`min(total, floor(onset/enemyPeriod))` 在 `total` 更小时就等于 `total`。

### E10 — 随从伤害为 0

**若 `COMPANION_DAMAGE = 0`**（系统 14 的 E7，只在系统 6 单独运行时出现）：`companionDmg = 0`，`dealt(T)` 退化为单源。

**处置**：**不特判**。`floor(T / COMPANION_PERIOD) × 0 = 0`，公式自然成立。F3 的 `companionDpsMilli` 也自然为 0。**这保证了本系统在系统 14 接线前就能被单独测试。**

### E11 — `sustain` 墙打不死时存活腿的窗口

**若 `killable = false` 且 `axis = 'sustain'`**：`netTTKms = INFINITY`，而 F6 定义 `sustain` 的存活窗口就是 `netTTKms`。

**处置**：窗口**退回 `resolveTimeoutSec × 1000`**（R6 的补充规则）。打不死 = 拖到超时，玩家挨满整场。**不得退回 `0`**——那会让存活腿无条件通过，而玩家在游戏里是必死的。**不得返回错误**——打不死是一个合法的判定结果（E2 的近亲），不是一次配装不自洽。

### E12 — 数值溢出

**若 `bossDef.hp` 极大、`playerDamage` 为 1、`playerPeriodMs` 为 2000**：`netTTK` 可能超出 `resolveTimeoutMs × 2` 的量程。

**处置**：二分上界**固定为 `resolveTimeoutMs × 2`**。若上界仍未达标，返回 `INFINITY`，**不是上界值**（F2 的边界表）。这样「打不死」与「打得很慢」在数据上永远可区分。

## Dependencies

**上游（4 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **4** floor-and-boss-definitions | **硬** | 整个 `BossDef` 行；`axis` / `checks[]` 的词汇表 | ✅ 系统 4 第 481 行已列本系统为下游 |
| **6** combat-resolution | **硬** | `dealt(T)` / `taken(T)` / `hitTaken` / `effArmor` 的模型 | ⚠ 系统 6 第 542 行**明确不列本系统**（两者并列，C-3 是执行顺序不是数据依赖）——见 X4 |
| **8** equipment-and-statblock | **硬** | `submittedBuild.block` 的冻结语义 | ⚠ 系统 8 定义了 `submittedBuild`（第 23/105/107 行）但下游表**没有本系统**——见 X3 |
| **14** companion-and-stances | **硬** | `build.stance`、`stanceModifiers()` 的四个乘子、`COMPANION_DAMAGE` / `COMPANION_PERIOD` | ✅ 系统 14 的 R4 / Dependencies 已列本系统为第三输入 |

**下游（3 个，全部未有 GDD）**：

| 系统 | 硬/软 | 读什么 | 若未按此实现 |
|---|---|---|---|
| **16** run-progression-stall-and-band-gate | **硬** | 只读 `outcome.passed` | 若 16 自己重算判定，在线与离线分叉 |
| **17** failure-diagnosis | **硬** | `outcome.checks[]` 的 `actual` / `threshold` / `leg` | 若 17 重算而不是引用，诊断与判定会给出不同数字 |
| **18** offline-simulation | **硬** | 在 C-3 链的第五位调用一次 | 若调两次，连败计数双记 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 4 的 `checks[]` 必须与 `axis` 一致 | 诊断屏点名一条不存在的轴（系统 4 R6 已校验，本系统再断言一次） |
| 系统 8 的 `block` 必须已含加点 | R3 / F1 的校验拒绝，或双记 |
| 系统 14 的 `stance` 必选、无空值 | E8 抛出 |
| 系统 6 的 `dealt` / `taken` 与系统 6 一字不差 | 离线与在线分叉 |
| 系统 4 的 `axis` 决定腿的集合 | E1 的 `hp = 0` 必须分流 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 16 只读 `passed`，不自己判 | 两份判定分叉 |
| 系统 17 只用 `checks[]`，不重算 | 诊断与判定分叉 |
| 系统 18 只调一次（C-3 链内） | 双记 |
| 所有调用方把 `BuildError` 与 `passed: false` 分开处理 | 一次存档缺陷被记成一次战败（E7） |

**本系统明确不做**：不记连败（→ 16）、不点名建议（→ 17）、不推进时钟（→ 18）、不掷随机（→ 2）、不定义墙的数值（→ 4）、不实现普通战斗（→ 6）、不组装 `StatBlock`（→ 8）、不定义姿态（→ 14）、不写存档（→ 1 / 20）。

## Tuning Knobs

**本系统有 1 个旋钮，其余全是继承来的常量。**

| 旋钮 | 当前 | 来源 | 安全范围 | 调高 | 调低 |
|---|---|---|---|---|---|
| **`TTK_SEARCH_CAP_PERMILLE`** | 2000 | 本系统 | 1500–4000 | 二分量程变宽，能表达更慢的击杀；**但超过 4000 时 `INFINITY` 与「很慢」开始难以区分** | 低于 1500 时，合法但缓慢的配装会被误报为 `INFINITY` |

**不是旋钮的值（继承来的，改了要改上游）**：

| 值 | 归属 | 为什么本系统不能调 |
|---|---|---|
| `playerPeriodMs` 的 `[200, 2000]` 钳制 | 系统 5 F2 | 改了会让玩家的节拍与系统 6 不一致 |
| `maxHp = HP × 10` | 系统 5 F4 | 同上 |
| `DRpermille` 的 `750` 上限 | 系统 6 F3 | 改了会让玩家永不免疫（该上限的用途就是「永不免疫」） |
| `CORROSION_ONSET_SEC = 20` | 系统 4 | 墙的数值 |
| `COMPANION_DAMAGE` / `COMPANION_PERIOD` | 系统 14 | 随从的数值 |
| `POINT_VALUE = 1` | 系统 12（C-1） | 加点的数值（折进 `block.flat`，本系统不读它） |
| 三条腿的判据方向（`<` / `≤` / `>`） | 本系统，但**不开放** | 见 E2 / E3：方向是设计决定，不是调参 |

**旋钮交互**：

| 配对 | 交互 |
|---|---|
| `TTK_SEARCH_CAP_PERMILLE` ↔ E12 | 量程越窄，`INFINITY` 兜底越多。**这是唯一会让「打不死」与「打得很慢」混淆的旋钮** |
| `TTK_SEARCH_CAP_PERMILLE` ↔ 系统 4 的 `resolveTimeoutSec` | 量程应为超时的 1.5–4 倍。超出这个倍率区间时，二分求出的 `ttk` 在诊断屏上的意义会衰减（「1,400 秒才打死」没人看得懂） |

**验证表**（改任何继承常量后，必须重跑这张表）：

| 配置 | 结果 | 结论 |
|---|---|---|
| 系统 4 F6 单源 vs 本系统时间线（1,500 组判定 = 500 配装 × 3 墙） | B5 100% / B10 96% / B15 99% | ✅ 墙的数值不需要改 |
| `COMPANION_DAMAGE = 3`（系统 6 旧临时值） | 姿态决定性仍是 20%/2%/7%，但 B10 的 `heal` 腿会更容易失败 | ⚠ 未重测，见 OQ3 |
| `hybrid 44/34/9/16/58 @ B15` | 540 / 580 → **过** | ✅ 与系统 4 表格一致（W-4 已关闭） |


## Visual/Audio Requirements

**不适用。** 本系统是纯函数，不渲染任何东西。

它唯一与视觉有关的地方是**诊断屏需要的数据形状**（见 UI Requirements），而那是系统 17 / 25 的职责。本系统不画线、不播声音、不产生粒子。

> **一条给 art 的约束（不是需求）。** 诊断屏要同时显示三条腿的「实际值 / 阈值」，所以本系统的 `checks[]` **必须带 `unit` 字段**（机器码 `'damage'` / `'ms'` / `'milli‰/s'`；中文只在散文里）。这条是为了让 UI 层不必猜单位——一个把 585 和 580 都渲染成「585」的屏是没有用的。

## Game Feel

**不适用。** 本系统在玩家看不见的地方运行——它是一次提交后的一次判定，不是一个可感知的瞬间。

「感觉」属于系统 17（诊断屏出现的那一刻）和系统 21（回归结算）。**本系统只保证它在 16 ms 内算完**——对一帧的预算来说这是宽松的，因为二分 21 次、三条腿、无 I/O。

> **性能上界（供实现者参考）。** 单次 `resolveBoss` 最多 21 次 `dealt()` 求值 + 3 次腿计算。即使离线模拟一天要判 300 次，总量也在 2 万次算术内，远低于任何预算。

## UI Requirements

| 消费者 | 读什么 | 显示什么 |
|---|---|---|
| **17** failure-diagnosis | `checks[]`（`leg` / `actual` / `threshold` / `unit` / `passed`） | 逐腿的「实际 / 阈值」 |
| **21** return-summary-panel | `passed` | 通过与否（**不显示腿**——结算是标量屏） |
| **25** vue-panels | `checks[]` | 诊断屏的表格 |

**必须做到的 UI 行为**：

1. **三条腿都要显示，失败的在前，但不隐藏通过的**——只显示失败会让玩家不知道哪条腿有富余
2. **必须显示 `actual` 与 `threshold` 两个数**，不是只显示一个「差 27」
3. **必须显示单位**（由 `unit` 机器码映射到本地化文案）——三个腿的单位不同，混着显示会误导
4. **`INFINITY` 必须显示成「打不死」，不是一个大数字**

**禁止的 UI 行为**：

1. **不得给出「建议换什么」**——那是替玩家做判断（Pillar 4）
2. **不得只显示一条腿**（短路式显示）
3. **不得把 `BuildError` 显示成一次战败**（E7）
4. **不得显示 `INFINITY` 的原始值**

## Cross-References

### 本设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `floor-and-boss-definitions.md` F6 的 161 点配装表 | **✅ 已关闭（2026-12-29）**：不是表错，是本系统截断了五元组。`44/34/9/16/58` 复算 540/580 → 过，与表一致 | ✅ 已闭合 |
| **X2** | `state-envelope-and-migrations.md` lines 115 / 125 | `submittedBuild` 的三块归属：`block` ← 8、`points` ← 12、`stance` ← 14。**本系统只读，不写**；系统 14 的 X1 已提同样的修改 | ❌ **未落** |
| **X3** | `equipment-and-statblock.md` 的下游表 | 应把 **15 boss-build-check** 列为下游（它定义了 `submittedBuild` 的冻结语义，本系统是消费者）。系统 8 的 X2 只讨论了类型归属，没讨论谁读 | ❌ **未落** |
| **X4** | `combat-resolution.md` 第 542 行 | 「不列 15」的结论要**保留**（两者确实并列），但需补一句：**系统 15 是唯一把系统 6 的时间线模型用到墙上的地方**，所以系统 6 的 `dealt` / `taken` 改动会影响墙，必须通知系统 15 | ❌ **未落** |
| **X5** | `systems-index.md` 契约 C-1 的字面写法（第 219 行） | `resolveBoss(build, bossDef, rng)` → `resolveBoss(build, bossDef)`。**系统 2 的 R6 / X1 已提，本系统按两参实现** | ⚠ 系统 2 已记，索引未改 |
| **X6** | `systems-index.md` 第 29 行「15 签名里没有证据字段，17 就不存在」 | 本系统**已经给了证据字段**（R5 的 `checks[]`）。这句可以改成「已由 15 的 R5 落地」 | ❌ **未落** |
| **X7** | `combat-resolution.md` 的 `taken(T)` 单位 | 系统 6 与系统 4 F6 对「承伤」的单位表述曾不一致（伤害 vs 毫秒）。本系统**统一用伤害**，并在 `unit` 字段写死 | ✅ 本文件是定义处 |

### 本系统引用的其他文档的数值

| 文档 | 章节 / 行 | 引用的内容 |
|---|---|---|
| `counter-rng.md` | R6 / 145 | `resolveBoss(build, bossDef)` 两参签名 ← R1 |
| `counter-rng.md` | 198 | 索引 C-1 的字面写法需修正 ← X5 |
| `systems-index.md` | 29 | 「15 必须有证据字段，否则 17 不存在」 ← R5 |
| `systems-index.md` | 31 | `SubmittedBuild` 进信封，不归任何系统 ← R2 |
| `systems-index.md` | 30 | 连败计数归 16，不在 15 ← R8 |
| `floor-and-boss-definitions.md` | R6 / F6 | `checks[]` 词汇表 `["survival","ttk","heal"]`、三面墙的 `axis` ← R5 / R6 |
| `floor-and-boss-definitions.md` | 481 | 系统 4 已把本系统列为下游 ← Dependencies |
| `floor-and-boss-definitions.md` | F6 | `ENEMY_PEN_PROFILE`、`CORROSION_ONSET_SEC = 20` ← F4 |
| `combat-resolution.md` | 542 | 系统 6 刻意不列本系统（并列） ← X4 |
| `combat-resolution.md` | R2 / F4 | `companion: {DAMAGE, PERIOD}` ← F2 |
| `equipment-and-statblock.md` | 23 / 105 / 107 | `submittedBuild` 的冻结语义 ← R2 / E5 |
| `companion-and-stances.md` | R4 | `stance` 是第三输入 ← R2 |
| `companion-and-stances.md` | R5 / F1 | `STANCE_DEFS` 与 `stanceModifiers()` ← F2 / F4 |
| `attributes-and-derived-stats.md` | 289 | `Σflat` 已折入加点 ← F1 / R3 |
| `attribute-points-and-respec.md` | 守恒律 | `unspentPoints + Σpoints = level − 1` ← R3 |

### 四条必须写清的澄清

**① 本系统不拥有 `SubmittedBuild`，只读它。** 类型的定义在信封（系统 1）。本系统写 `stance` 的是系统 14，写 `block` 的是系统 8，写 `points` 的是系统 12。**本系统一个字段都不写。**

**② 本系统采用系统 6 的时间线模型，不是系统 4 F6 的单源公式。** 这是用户裁定 2026-12-07。理由：F6 没有随从也没有姿态，用它判墙会让系统 14 的三个姿态在最重要的场景下完全失效。实测一致率 100%/96%/99%，**所以墙的数值不需要改**。

**③ 错误不是失败。** `BuildError` 抛出，`passed: false` 是一个合法的判定结果。**调用方必须分开处理**，否则存档缺陷会被记成战败（E7）。

**④ 三条腿全部算完，不短路。** 诊断屏需要全部实际值；短路会让玩家以为改第一条就够了（F5）。

## Acceptance Criteria

**下列字面值均于 2026-12-07 在 Python 中核算。**

### A 组 — 组装与校验（F1, R2, R3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `resolveBoss.length === 2` | 字面 |
| **AC2** | `final` 与 `block.flat` 逐字段相同（本系统不修改属性） | 字面 |
| **AC3** | `block.flat.POW = 0` → 抛 `build-inconsistent` | 字面 |
| **AC4** | `block.PEN_permille = 1000` → 抛 `build-inconsistent`（越出 `[0,900]`） | 边界 |
| **AC5** | `points` 含 `HP` 键 → 抛 `hp-not-allocatable` | 字面 |
| **AC6** | `block.flat = {52,34,10,20,75}`、`PEN_permille = 480` → `final` 相同、`PEN = 0.480` | 字面 |

### B 组 — 净 TTK（F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC7** | `POW 24, armor 12, SPD 12` → `playerDamage 12`, `playerPeriodMs 834` | 字面 |
| **AC8** | 同上 → `dealt(834) = 12`, `dealt(1500) = 22`, `dealt(1668) = 34`, `dealt(3000) = 56` | 字面 |
| **AC9** | `tank @ B10`（净输出 −98946） → `killable = false`, `ttkMs = INFINITY` | 字面 |
| **AC10** | `glass @ B10`（POW 70 / SPD 50） → `netTTK = 8600 ms`（8.6 s） | 字面 |
| **AC11** | `killable = false` → `ttkMs` 是哨兵 `INFINITY`，**不是二分上界值** | 边界（E12） |
| **AC12** | 二分上界 = `resolveTimeoutMs × TTK_SEARCH_CAP_PERMILLE / 1000` | 结构 |
| **AC13** | `dealt(T)` 单调不减（二分合法性） | 不变量 |

### C 组 — 回血腿（F3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC14** | `glass @ B10` → `netDpsMilli = 176666`，判过 | 字面 |
| **AC15** | `tank @ B10` → `netDpsMilli = −98946`，判败 | 字面 |
| **AC16** | `duel @ B15`（POW 36 / SPD 42, heal 100） → `netDpsMilli = 19636`，判过 | 字面 |
| **AC17** | `netDpsMilli = 0` → **判败**（要求 `> 0`） | 边界（E2） |

### D 组 — 存活腿（F4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC18** | `hybrid 44/34/9/16/58 @ B15`：`effArmor 9`, `DR 152`, `hitTaken 17`, 腐蚀后 `hitTaken 19` | 字面 |
| **AC19** | 同上：`taken(40 s) = 15×17 + 15×19 = 540`, `maxHp = 580` → **通过**（系统 4 的表正确；旧的 585/580 是四元组截断，见 W-4） | 字面 |
| **AC20** | `guard`, `hitTaken 1` → `localHit = max(1, ceil(0.6)) = 1` | 边界（系统 14 E1） |
| **AC21** | `dual` 墙 `window < 20000 ms` → 全部按未腐蚀算（分段自然退化） | 边界（E9） |
| **AC21b** | `sustain` 墙 `killable = false` → `survival` 窗口退回 `resolveTimeoutMs`，**不是 0** | 边界（E11） |
| **AC22** | `takenUntil` 单调不减 | 不变量 |

### E 组 — 判定聚合（F5, R5）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC23** | `endurance` → `checks.length === 1`，只有 `survival` | 字面（E1） |
| **AC24** | `sustain` / `dual` → `checks.length === 3` | 字面 |
| **AC25** | 三条腿**全部计算**，不在第一个失败处短路 | 结构（F5） |
| **AC26** | `passed === checks.every(c => c.passed)` | 不变量 |
| **AC27** | 每条 `check` 都带 `actual` / `threshold` / `unit` / `leg` 四个字段 | 结构（R5） |

### F 组 — 纯函数约束（R7, R8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC28** | 本系统不调用 `Math.random` | `grep` |
| **AC29** | 本系统不调用 `Date.now` / `performance.now` | `grep` |
| **AC30** | 本系统不写 `GameState`，入参只读 | `grep` + review |
| **AC31** | 本系统不含 `consecutiveBossLosses` 或任何连败计数 | `grep` |
| **AC32** | 同一 `(build, bossDef)` 两次调用返回深相等的 `BossOutcome` | 确定性测试 |

### G 组 — 错误与失败分离（E7, E8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC33** | 不自洽的配装**抛 `BuildError`**，不返回 `BossOutcome` | 字面 |
| **AC34** | `submittedBuild = null` → 不被调用（类型层拒绝） | 类型（E5） |
| **AC35** | 非法 `stance` → 抛 `invalid-stance`，不默认成 `guard` | 字面（E8） |

### 明确不做验收的部分

| 不做 | 理由 |
|---|---|
| 墙的数值是否平衡 | 归系统 4 |
| 诊断屏怎么排版 | 归系统 17 / 25 |
| 连败怎么计 | 归系统 16 |
| 离线怎么推进 | 归系统 18 |
| 姿态的覆盖率 | 归系统 14 的 F3 |

> **AC19 是这份 GDD 最重要的一条。** 它断言 `hybrid` 打 Boss 15 **失败**，与系统 4 的表格相反。若实现后它「通过」，说明实现者用了系统 4 的 F6 而不是本系统的时间线（或改了某个继承常量）。**这条 AC 同时验证了模型选择与文档矛盾的处理。**

## Open Questions

| # | 问题 | 阻塞 | 何时可答 |
|---|---|---|---|
| **OQ1** | ~~系统 4 的 `hybrid` 行是否算错~~ **✅ 已关闭 2026-12-29（W-4）**：不是算术错误，是本系统把五元组 `44/34/9/16/58` 截断成四元组 `44/34/9/58`，把 RES 当成了 VIT。按五元组复算 540/580 → 过，与系统 4 的表一致。 | — | ✅ 已closed |
| **OQ2** | **系统 4 的 F6 三墙穷举（11,329 配装）是否算进了随从？** 系统 14 的 X3/OQ1 已提出同一个问题：`COMPANION_DAMAGE = 10` 让玩家 DPS 涨 74%。本系统用时间线模型，但**穷举结论本身是在旧模型上得出的**。是否需要按新模型重跑？ | Pillar 4 条 2 的证据 | 系统 4 复审时（**高优先**） |
| **OQ3** | **姿态只在 20% / 2% / 7% 的配装上改变判定结果（B10 只有 2%）。** 这意味着「每个 Boss 正确姿态不同」在数值上很弱。是本系统的证据太诚实，还是系统 4 的 B10 存活腿本来就无约束力（系统 14 已记录 B10 的明确缺陷：`glass` 无姿态也能过）？ | Pillar 5 的姿态判断面 | Stage A |
| **OQ4** | **`TTK_SEARCH_CAP_PERMILLE = 2000` 是否够用？** 若某个合法配装的净 TTK 超过超时的 2 倍，它会被判成 `INFINITY`（打不死），而实际上只是慢。需要实测最慢的合法配装。 | E11 的正确性 | Stage A |
| **OQ5** | ~~`BuildError` 由谁捕获？~~ **✅ 已裁定 2026-12-25（C-9）：由 `src/main.ts` 的启动路径捕获，不是 18。** 离线路径上 `resolveBoss` 只在 10 的 `advanceOneSecond` 内被调；18 在缺席循环**之前**先校验配装，不合法就**立即抛 `BuildError`**（与它处理「损坏存档」同类：入参不合法，不是一次缺席的结局——见 18 的 E 系列）。`main.ts` 的启动路径接住它，把消息交给 25 显示「存档里的配装自相矛盾，请重新提交」。在线提交路径由同一个 `main.ts` 提交处理接住。**16 与 21 都不捕获**——它们拿到的永远是已判定或已具名化的结果。**不引入第七个 `stopReason`**：那会与 21 的 AC19 与 E2 冲突，而 18 已论证损坏档不该成为一个缺席结局。 | 错误处理一致性 | ✅ 已闭合 |
| **OQ6** | **`points` 的合法性校验是否该在本系统？** R3 说本系统是唯一同时看见 `block` 与 `points` 的纯函数，但系统 12 的 OQ4 指出守恒律横跨两片、真正的检查点应在信封的 `parse`。本系统做的是**运行期兜底**，不是权威校验。权威归谁？ | 系统 12 的 OQ4 | 信封设计时 |

**三个不是开放问题的结论**：

- **用系统 6 的时间线模型判墙** —— 用户裁定 2026-12-07。
- **逐腿带 `actual` / `threshold`** —— 用户裁定 2026-12-07。
- **姿态决定性 20%/2%/7% 记录为 OQ 而不是修复** —— 用户裁定 2026-12-07。

