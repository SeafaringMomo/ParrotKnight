# Essence and Dismantle

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-07
> **Last Verified**: 2026-12-07
> **Creative Director Review (CD-GDD-ALIGN)**: **APPROVE 2026-12-07** — Phase 5 run in-session. Pillar 6 is served mechanically rather than rhetorically: the active/passive ratio (**157×** after the W-24 recompute; was stated 23× on a now-retired /day basis) is *produced by* provenance pricing (R3), and without R3 passive income inflates ~94× and Pillar 6 fails, which system 3 had already quantified. Pillar 4 is served by R5 — the player specifies a shape, which rewards knowing what the wall needs instead of luck. Anti-pillars hold: flat dismantle value refuses a second judgement layer, R5 is deterministic (not a reroll), and the UI section forbids recommendations. **Checked hardest**: does the sink bypass the loot hunt? No — R4 excludes PEN, so the deepest penetration shape stays drop-only, and the exclusion is enforced twice (R4 and AC20, where `kBoost` explicitly does not participate).
> **Implements Pillar**: Pillar 6「练不到答案」——等待的产出比主动低一个数量级，所以「挂更久」买不到强度；Pillar 4「你的配装是答案」——essence 是唯一能把「我判断要什么形状」变成装备的资源

## Summary

本系统是 essence 的**唯一写者**：它把溢出与手动拆解变成 essence，并用固定价目表把它换成装备上的确定性改动。它是 Pillar 6 的执行者——溢出的产出被压到每 200 件 1 essence，使「挂更久」比「主动玩」低一个数量级。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `item-and-affix-model`（3）、`loot-and-auto-pickup`（9）

## Overview

本系统有两个不可交换的职责，它们的方向相反：

1. **水龙头（faucet）—— 把物品变成 essence。** 两类入口：**溢出通道**每 200 件记 1（整数累加器），**手动拆解**一件给 1——但**只限本会话新拾取的物品**。跨回归留在背包里的物品按溢出价计。**溢出通道有三个来源，件数相加后走同一次累加**：① 背包满后的进包溢出（系统 19）、② **被过滤器拒掉的件数 `filteredOut`（系统 9）**、③ 跨回归物品的手动拆解（系统 19）。三者都按 0.005/件、共用同一个 `accumulator`（C-4，2026-12-25）。这条「按出处定价」是 Pillar 6 的机制核心：只区分「手动 vs 溢出」不够，因为挂机产出的物品也能手动拆（系统 3 第 142 行）。
2. **水槽（sink）—— 把 essence 变成确定性改动。** **升档**（提升 `k` 上限与词条池层级）与**定向买词条**（玩家指定属性与点数）。两条都**不抽奖**（概念第 585 行明确「不做随机 reroll」）。

**R10 — `applyOverflow` 是 `essence` 片的唯一写者函数（N-5）。**

```ts
applyOverflow(essence: EssenceSlice, n: int, provenance: Provenance)
  -> { essence: EssenceSlice }

interface EssenceSlice { value: int; accumulator: int }   // accumulator ∈ [0,199]
type Provenance = 'thisSession' | 'carriedOver';
```

分两条通道，与系统 3 的 `manualDismantleValue` 一致：

- `thisSession` → `value += n × 1`，`accumulator` **不动**（手动拆解本会话物品走这一条）。
- `carriedOver` → 调系统 3 的纯函数 `overflowYield(accumulator, n)`，把返回的 `essence` 加到 `value`、`remainder` 写回 `accumulator`。**`n` 是三个来源之和**：进包溢出（19）+ `filteredOut`（9）+ 跨回归手动拆解（19）。

`n = 0` → 同引用返回。**每批事件调用一次，不是逐件一次**（整数累加器）。

> **这个函数此前不存在（N-5），而三个调用方已经在用它。** 系统 18 的调用链写 `applyOverflow(essence, n, provenance)`（`offline-simulation.md:104,324`，其 X15）、系统 21 的屏 2 每个溢出事件调一次（`return-summary-panel.md:216`）。本系统此前只有**纯公式** `overflowYield`（归系统 3）和「我是唯一写者」的散文——**没有任何可调用的写者函数**。`applyOverflow` 是那个缺口：它是 `essence` 片唯一的变更点，把纯公式与写权接在一起。

**它是 `essence` 片的唯一写者。** 系统 3 的 `overflowYield(acc, n)` 是纯函数，只返回增量与余数；**只有本系统写 `essence.value` 与 `essence.accumulator`**（系统 3 第 410 行的裁决）。任何其它系统只能读。

**它明确不拥有**：等级与 XP（→ 7）、属性合成（→ 5）、物品形状与派生（→ 3）、掉落概率（→ 9）、背包上限（→ 19）、拆解价值的**形状**（→ 3 的 F5 冻结；本系统只持有**最终数值**）。

**四条要记住的边界。**

- **溢出是 0.005/件，不是 1/200 的另一种写法。** 它是整数累加器：每 200 件记 1，余数跨会话保留。**一次遍历 127.5 件走溢出通道 → 0.6375 essence/遍历 = 0.0638/小时** → 一次 120 的采购要 **188 次遍历**（行走时间）。主动游玩 2 小时约 20 件本会话物品 → 6 个会话。**主动 ≈ 等待的 157 倍**。
- **「按出处定价」不是优化，是 Pillar 6 的支柱。** 若跨回归物品也能按 1.0 拆，一次遍历的 60 件 = 60 essence，而被动侧 127.5 件本应只给 0.6375——**被动收入被放大 ~94 倍**，Pillar 6 直接失效（系统 3 已量化这一条）。
- **升档不升破甲**（用户裁定 2026-12-07）。系统 3 R4 把 PEN 上限绑在稀有度上，传奇是唯一能到 90% 的档。若 essence 升档能升 PEN，深破甲就变成可购买的，掉落猎获（Pillar 6 认可的那条路）就被绕过了。**升档只放宽 `k` 与池层级**。
- **「定向买词条」现在有了存储位置。** 它需要玩家指定的形状，所以系统 3 的 `Item` 在 2026-12-07 加入了可选第五字段 `spec`（本系统是唯一写者）。这让「指定」成为可能，代价是 60 格背包从 ~4.3 KB 到 **~4.7 KB**（全部未指定；已指定的每件再多约 43 字节，而受 120 价格所限，一次 15 层通关通常只有 1–5 件）。

## Player Fantasy

**定位 `[C] both`**。`Category: Economy`，按 `/design-system` 落到 **Economy/loot/crafting** 行：主 `economy-designer`，辅 `systems-designer`（曲线）、`game-designer`（循环）。已经过 `creative-director` 的镜头。

**一句话幻想**：**「我知道我要什么形状，我可以去把它做出来。」**

**玩家时刻**：诊断屏说「Boss 的回血压过了你的 DPS」。玩家背包里有一件传奇武器，掷的是 POW 18 / SPD 6 —— 有用，但不是他想让这面墙看到的东西。他看看 essence：够买一次定向。他指定 POW 14 / SPD 4 / PEN 6，付 120，武器的形状变成他要的那个，提交配装，重试。**他没有抽奖，也没有等掉落。**

**为什么幻想是「做出来」而不是「攒出来」**：Pillar 4 要求判断得到回报。若 essence 只能买「更多」或「随机更好」，那它奖励的是耐心而不是判断。**定向指定奖励的是判断**——玩家必须先知道这面墙要什么形状，才能指定它。这同时也是 Pillar 6 的补集：卡关时等级被截断，但**判断这条路不被截断**。

**三个锚点之间的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「拆东西很爽」 | ❌ | 拆解必须是**低摩擦**的动作，不能变成一个决策（否则拆解变成第二套判断，系统 3 R8） |
| **「我知道我要什么，我把它做出来」** | ✅ **首要** | 唯一同时属于玩家判断与 Pillar 4 的动词 |
| 「攒 essence 是一种长期投资」 | 部分 | 概念第 68 行要求「现在花 vs 攒着给后面」的犹豫，所以价格要足够高 |

**幻想对设计提出的要求**：

| 要求 | 落在哪 |
|---|---|
| 拆解必须**不做判断** | R1：扁平计价，不看形状、不看稀有度 |
| 指定必须**确定性** | R5：玩家给 `spec`，不抽奖 |
| 价格必须**让人犹豫** | F2 校准：120 对应 **188 次遍历**被动或 **6 个主动会话** |
| 等待必须**明显低效** | F2：按出处定价，使主动 ≈ **157×** 等待 |

**这个幻想不承诺什么**：它**不**承诺「花 essence 就能过关」。它只承诺「你能把一件已有的装备改成你要的形状」。能不能过关由系统 5/6/15 决定。

**镜头备注（economy-designer / systems-designer）**：economy-designer 指出，若 essence 能买**新装备**而不只是改已有装备，它就会变成「用等待换掉落」，绕开 band 限制——所以水槽必须是「改一件你已经有的」，不是「产出一件新的」。systems-designer 指出，升档若不升破甲，那它到底升什么必须写清：`k` 上限与池层级，两者都在系统 3 R4 的表里。

## Detailed Design

### Core Rules

**R1 — 拆解价值扁平，只看出处。**

本系统**持有最终数值**，但**形状归系统 3 的 F5 冻结**：

```
MANUAL_DISMANTLE_THIS_SESSION = 1      # 本会话新拾取，每件
OVERFLOW_PER_ITEM             = 0.005  # 溢出与跨回归物品，每件
OVERFLOW_BATCH                = 200    # 整数累加器：每 200 件记 1
```

**不看稀有度、不看形状**（系统 3 R8）。理由：按形状给价会让玩家评估「这件值不值得拆」，把拆解变成第二套判断，而 Pillar 4 的判断应该只关于穿什么。

**R2 — 溢出走整数累加器，余数跨会话保留。**

```
{ essence: e, remainder: r } = overflowYield(accumulator, n)
value       += e
accumulator  = r
```

`overflowYield(acc, n) = { floor((acc + n) / 200), (acc + n) mod 200 }`，是**纯函数**（系统 3 F5）。本系统是唯一写者，**每次溢出事件只写一次**。

> **为什么必须是整数累加器。** 浮点 `0.005` 在 `structuredClone` 往返后会产生不可复现的舍入（概念第 526 行）。整数累加器让 `n=200` 精确等于 1。

**R3 — 按出处定价：只有「本会话新拾取」按 1.0。**

`provenance` 由系统的 `pickedAt` 判定（系统 19 拥有）：本会话内拾取 = `thisSession` → 1.0/件；跨回归仍在背包 = `carriedOver` → 走溢出累加器（0.005/件）。

> **这是 Pillar 6 的机制核心，不是细节。** 若不加这条，每次回归手动拆 60 件 = 60 essence，加上被动，120 采购只需约 2 次遍历（系统 3 已量化）。加上这条后，那 60 件按 0.005 计 = 0.3 essence，于是被动侧回到 0.6375/遍历、主动仍 157×。

**R4 — 升档：写入 `spec.kBoost`，只放宽 `k` 上限与池层级，不放宽 PEN 上限。**

```
FORGE_UPGRADE_COST = 120
```

一次升档给**一件已有装备**写入 `spec.kBoost += 1`。效果：

| 放宽 | 放宽 |
|---|---|
| `k` 上限（+1） | ✅ |
| 词条池层级（+1） | ✅ |
| **PEN 点数上限** | ❌ **不变** |

**不修改 `rarity`。** `rarity` 是系统 3 F4 哈希的输入，改它会让整件装备重掷成另一个形状——那是概念第 585 行禁止的随机 reroll。`kBoost` 是叠加增量，`affixSeed` 与 `rarity` 都不动，所以**除被放宽的 `k` 上限外，其余推导完全相同**。

**PEN 上限不随升档提升**（用户裁定 2026-12-07）。深破甲（90%）仍是传奇专属，且**只能靠掉落得到**。

> **为什么单独排除 PEN。** 系统 3 R4 把 PEN 上限绑在稀有度上：epic 6 点（48%）、legendary 12 点（90%）。若 essence 升档连 PEN 一起升，90% 破甲就变成可购买的——而破甲作为**形状差异**的价值会被价格抹平。排除它之后，essence 能买「更多词条形状」，但买不到**最深的那一个**。
>
> **`kBoost` 有上限（= 3，因为 `k` 上限最大是 4）。** 且升档**不改变 `rarity` 的校验**：一件 rare 装备升三次仍是 rare，只是 `kBoost = 3`，能掷 k=4。这与系统 3 R4 的「传奇可以掷出与稀有完全相同的 k=2 形状」是同一个哲学——`k` 是**选项**，不是强度。

**R5 — 定向买词条：玩家指定分配，不抽奖。**

```
FORGE_SPEC_COST = 120

forgeSpec(item, alloc) -> item'
  require 每项属性 ∈ item 的槽位池（系统 3 R7）
  require 点数 ≥ 0 且为整数
  require Σ点数 = B = 24（R5 必须掷满）
  require |alloc| ≤ k_max(item) + (item.spec?.kBoost ?? 0)
  require alloc.PEN ≤ PEN_MAX_POINTS[item.rarity]（R4 的稀有度绑定，不受 kBoost 影响）
  item'.spec = { ...item.spec, alloc }
  return item'
```

玩家指定**哪些属性、各多少点**。**结果确定，不调用 RNG。**

> **这不违反「不做随机 reroll」（概念第 585 行）。** 那句话禁止的是「付钱再抽一次」——抽奖奖励的是运气。指定奖励的是**判断**：玩家必须先知道要什么形状。这是 Pillar 4 的机制，不是漏洞。
>
> **指定不会提升 `PEN` 上限。** `PEN_MAX_POINTS[rarity]` 直接按原稀有度取，`kBoost` 不参与——所以一件 rare 装备即使升到 `kBoost = 3`，PEN 仍是 0 点。

**R6 — 水槽只作用于「已拥有的物品」，不产出新装备。**

升档与定向都修改一件**背包或已装备**的物品。**本系统不生成新 `Item`**——那会变成「用 essence 换掉落」，绕开 `lootBand` 的限制。

**R7 — 本系统是 `essence` 片的唯一写者。**

```
essence = { value: int, accumulator: int }   # accumulator ∈ [0, 199]
```

| 字段 | 谁写 | 谁读 |
|---|---|---|
| `value` | **只有本系统** | 系统 21、25、系统 3 的定价校验 |
| `accumulator` | **只有本系统** | 无人读（内部余数） |

**任何其它系统只能读 `value`。** 这是系统 3 第 410 行裁决的直接落地。

### States and Transitions

**本系统拥有一个片：`essence`。**

```
essence = { value: int, accumulator: int }   # value ≥ 0；accumulator ∈ [0, 199]
```

| From | 事件 | To | 副作用 |
|---|---|---|---|
| 任意 | 溢出 `n` 件（进包溢出 + `filteredOut` + 跨回归手动拆解，三者相加） | 累加 | `{e,r} = overflowYield(acc,n)`；`value += e`；`accumulator = r` |
| 任意 | 手动拆解本会话物品 `n` 件 | 累加 | `value += n × 1`（**不经累加器**——1.0 是整数） |
| 任意 | 手动拆解跨回归物品 `n` 件 | 累加 | **走溢出通道**：`{e,r} = overflowYield(acc,n)`（0.005/件） |
| 任意 | 升档（付 120） | 扣款 | `value −= 120`；`item.spec.kBoost += 1` |
| 任意 | 定向（付 120） | 扣款 | `value −= 120`；`item.spec.alloc = alloc` |
| 任意 | 付款时 `value < cost` | **拒绝** | `insufficient-essence`，状态不变 |

**`accumulator` 只在走溢出通道时改变。** 手动拆解本会话物品是整数 1.0，不触碰累加器——否则一次 1.0 的拆解会莫名其妙地把余数推 200 次。

> **一个容易写错的点：跨回归物品的手动拆解必须走累加器，不能直接 `value += 0`。** 它不是「不给」，是「按 0.005 给」——所以它和溢出事件共用同一个累加器，余数才能跨事件累积。

| 状态 | 何时 |
|---|---|
| `value = 0` | 新档；或花光 |
| `accumulator = 199` | 合法上界（差 1 件就产出） |
| `value` 无上界 | 但受价格与产出速率约束，实际不会爆炸 |

### Interactions with Other Systems

**上游（2 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **3** item-and-affix-model | **硬** | `overflowYield(acc,n)`、`manualDismantleValue(provenance)`；`spec` 字段定义；`makeItem` | ✅ 系统 3 第 177 / 410 / 504 行已列本系统，并裁决本系统是唯一写者 |
| **9** loot-and-auto-pickup | **硬** | 掉落产出（本系统的输入件数） | ✅ 系统 9 已列 |

**下游（4 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **19** bag-cap | **硬** | 溢出事件触发本系统；`pickedAt` 决定 `provenance` |
| **21** return-summary-panel | **硬** | `essence.value`（面板必须给标量，概念第 588 行） |
| **25** vue-panels | **软** | 拆解/升档/定向界面 |
| **8** equipment-and-statblock | **软** | 升档/定向后的物品进 `submittedBuild` |

**同时调用（非依赖）**：

| 系统 | 接口 | 状态 |
|---|---|---|
| **18** offline-simulation | 在 C-3 链里调本系统结算溢出：`applyOverflow(essence, n, provenance)`，**每个掉落事件一次**，`n` = 进包溢出 + `filteredOut` | ✅ 18 已设计（C-4/C-5 后接口对齐） |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 3 的 `overflowYield` 必须纯、只返回增量与余数 | 双记，同一批 `n` 记两遍 |
| 系统 3 的 `spec` 必须不进入哈希 | 指定会改变整件装备的身份 |
| 系统 9 必须不自己写 `essence` | 两个写者，余额错乱 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 19 必须在溢出时把 `n` 与 `provenance` 传对 | 跨回归物品按 1.0 拆，Pillar 6 的洞重开 |
| 系统 18 必须**每个掉落事件只调一次**，`n` = 溢出 + `filteredOut` 之和 | 拆成两次调用会改变累加器余数（路径相关），破坏离线/在线 parity |
| 系统 21 必须显示 `value` 而非自己累加 | 两个余额 |

**本系统明确不做**：不数等级（→ 7）、不合属性（→ 5）、不派生形状（→ 3）、不掉落（→ 9）、不管背包上限（→ 19）、不组装配装（→ 8）。

## Formulas

### F1 — 溢出产出与累加器

The `overflowYield` formula is defined as:

```
overflowYield(acc, n) = { essence: floor((acc + n) / OVERFLOW_BATCH), remainder: (acc + n) mod OVERFLOW_BATCH }
```

**本系统是唯一调用并写回者。** 公式本身归系统 3 F5（纯函数），本系统只持有 `OVERFLOW_BATCH = 200` 的最终值。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `acc` | int | 0 … 199 | `essence.accumulator` | 上一次的余数 |
| `n` | int | ≥ 0 | 系统 19 + **系统 9 的 `filteredOut`** | 本次走溢出通道的件数（三来源之和，C-4） |
| `OVERFLOW_BATCH` | int | 200 | constant（本系统） | 每 200 件记 1 |

**Output Range:** essence `0 … floor((199+n)/200)`；remainder `0 … 199`。
**Example:** `acc = 0, n = 127.5` → `{essence: 0, remainder: 127}`（一次遍历最优情形）；`acc = 0, n = 200` → `{essence: 1, remainder: 0}`。

**边界:**

| 输入 | 结果 |
|---|---|
| `(0, 0)` | `{0, 0}` |
| `(0, 199)` | `{0, 199}` |
| `(0, 200)` | `{1, 0}` |
| `(150, 30)` 然后 `(180, 30)` | `{0,180}` 然后 `{1,10}` → 合计 **1**，不是 2 |
| `(110, 200)` | `{1, 110}` |

**不变量:** remainder 恒在 `[0,199]`；同输入同输出；**一条 `n` 序列的总产出与一次性传入相同**（这是整数累加器的意义）。

### F2 — 稳态与主动/被动的比值

> **口径（W-23/24 重算，2026-12-28）：以「一次遍历」为单位，不以「/天」为单位。** 系统 9 已作废所有 /天 口径——一次遍历 15 层、`canWalk` 单调、无重跑，「逐日经济无稳态」（9 的 X12）。基准：**一次遍历 187.5 件 / 10 行走小时**（9 R3）。

The `essenceRate` formula is defined as:

```
n_passive        = perTraversalGenerated − bagCapacity       # 全部走 0.005 通道的件数
passivePerTraversal = n_passive / OVERFLOW_BATCH
activePerTraversal  = ACTIVE_ITEMS_PER_SESSION × (WALK_HOURS / SESSION_HOURS)
traversalsPerPurchase = PURCHASE_COST / passivePerTraversal
sessionsPerPurchase   = PURCHASE_COST / ACTIVE_ITEMS_PER_SESSION
ratio = activePerTraversal / passivePerTraversal
```

**Variables:**

| Variable | Type | Value | Source | Description |
|---|---|---|---|---|
| `perTraversalGenerated` | int | **187.5** | 系统 9 R3（50×1.0+50×1.25+50×1.5） | 一次遍历掉落件数 |
| `bagCapacity` | int | 60 | 系统 19 | 背包上限（包从空开始） |
| `n_passive` | int | **127.5** | calculated | 溢出 + `filteredOut`（C-4：两者相加走同一累加器） |
| `OVERFLOW_BATCH` | int | 200 | constant（本系统） | 每 200 件记 1 |
| `ACTIVE_ITEMS_PER_SESSION` | int | ~20 | 概念第 522 行 | 一次 2 h 会话新拾取件数 |
| `WALK_HOURS` / `SESSION_HOURS` | int | 10 / 2 | 系统 9 / 概念 | 遍历时长 / 会话时长 |
| `PURCHASE_COST` | int | 120 | constant（本系统） | 升档或定向一次 |

**Output Range:** `passivePerTraversal = 0.6375`；`passivePerHour = 0.06375`；`activePerTraversal = 100`（= 10/h）；`traversalsPerPurchase = 188`；`sessionsPerPurchase = 6`；`ratio = 157×`。

**Example:** 120 / 0.6375 = **188 次遍历**被动；120 / 20 = **6 个会话**（约 12 h）主动。遍历按 10 行走小时计，188 次是**行走时间**，现实日历时间因离线只有 6 h/天而更长。

**边界:**

| 输入 | 结果 |
|---|---|
| 被动（纯等待） | **188 次遍历**（每次 10 行走小时） |
| 主动（2 h 会话） | 6 个会话 = 12 h |
| **主动效率 vs 被动效率** | 10.0/h vs **0.06375/h** = **157×** |
| 背包从空开始（第 0 次） | 同上——`n_passive` 恒为 127.5（60 进包不算 0.005），**没有「首日更大」的分支** |

**不变量:** 主动效率恒高于被动一个数量级以上（当前 **157×**）；若这个比值掉到 5× 以下，Pillar 6 在实践上失效。

> **157× 是本系统唯一的「设计证明」。** 概念用「主动远高于等待」论证 Pillar 6 在实践上成立；系统 3 用它证明「按出处定价」不可省。任何调价都必须重算。**灵敏度（重算后）：** `PURCHASE_COST` 从 120 改到 60 或 240，比值**完全不变**（价格同时缩放两侧）。**只有 `OVERFLOW_BATCH` 动比值**（批次越大、被动产出越少、比值越高）：400 → 314×、200 → 157×、100 → 78×、50 → 39×。
>
> **与 19 的 ~94× 的关系（W-24）。** **同一条公式，只有主动侧假设不同**：本系统用「2 h 会话 20 件」→ 10/h → **157×**；19 用「一次遍历拆满一包 60 件」→ 6/h → **94×**。两者都基于 127.5/遍历 的正确被动侧（0.06375/h）。**旧稿的 23× 已作废**，因为它用 2,110 件/天（被动 0.440/h，高 6.9 倍）。取舍：157× 假设主动玩家每小时拆 10 件，94× 假设 6 件；**Stage A 实测 `ACTIVE_ITEMS_PER_SESSION` 后二选一**（OQ1）。
>
> **旧「70.5/天 / 1.7 天」的洞（按新口径）。** 若跨回归物品也按 1.0 拆，一次遍历的 60 件 = 60 essence，对比被动 0.6375/遍历——**主动通道不再是 157× 而是 94×（60/0.6375）**，但更重要的是「等待」侧那 127.5 件本应只给 0.6375、却按 1.0 给成了 60+——**被动收入凭空放大 ~94 倍**，Pillar 6 直接失效。这是按出处定价不可省的量化形式。

### F3 — 升档的 `k` 上限

The `effectiveKMax` formula is defined as:

```
effectiveKMax(item) = min(4, K_MAX[item.rarity] + (item.spec?.kBoost ?? 0))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `K_MAX[rarity]` | int | common 1 / rare 2 / epic 3 / legendary 4 | 系统 3 F4 | 稀有度 → `k` 上限 |
| `kBoost` | int | 0 … 3 | `spec`（本系统写） | 升档增量 |

**Output Range:** 1 … 4。
**Example:** rare + `kBoost 1` → `min(4, 2+1) = 3`（可掷 k=3）。

**边界:**

| 输入 | 结果 |
|---|---|
| common + 0 | 1 |
| rare + 1 | 3 |
| rare + 3 | `min(4, 5) = 4`（**钳到 4**） |
| legendary + 3 | 4（已是上限） |

**不变量:** `effectiveKMax ≤ 4`；升档**永不改变** `PEN_MAX_POINTS`——一件 rare 升到 `kBoost 3` 仍是 PEN 0 点。

## Edge Cases

### E1 — 跨回归物品手动拆解，误按 1.0 计

**若玩家一夜挂机后回来，手动拆掉背包里那 60 件**：按 `carriedOver` 走**溢出通道**（0.005/件），不是 1.0。

**处置**：这 60 件产出 `floor((acc+60)/200)`，通常为 0 或 1。若误按 1.0，一次遍历 = 60 essence，是被动侧（0.6375）的 **~94 倍**，Pillar 6 的洞重开（系统 3 已量化）。

**AC 必须直接测这个场景**，因为它是本系统最容易被"顺手写成 1.0"的地方。

### E2 — 玩家在离开前清空背包

**若玩家把本会话拾取的全部拆完再下线**：那是 `thisSession`，按 1.0 计，**合法**，且这是**期望行为**。

**处置**：这与 E1 不矛盾——关键在**物品何时拾取**，不在**何时拆**。本会话拾的、本会话拆的 = 1.0；上一个会话拾的、本会话拆的 = 0.005。

> **所以「按出处定价」不依赖玩家记得清包。** 系统 3 第 142 行明确写了这一点：玩家忘记清包时，那批物品自动落到 0.005，不会因为他忘了而多拿。

### E3 — `accumulator` 恰好 199

**若 `acc = 199` 且再来 1 件**：`{essence: 1, remainder: 0}`。

**处置**：合法边界，必须测。这也是"差 1 件"的 UI 状态——若界面显示「还差 1 件」，那是真实的。

### E4 — 悬停/预览不消耗

**若玩家在界面上试着指定一个形状但没付款**：**不改变任何状态**。`forgeSpec` 只在付款成功时才写。

**处置**：预览是纯的。这在实践上很重要：玩家会反复试不同的分配看效果，若每次预览都扣款，这个系统就不能用了。

### E5 — 只装得下一个属性

**若某件的槽位池在给定 `k` 上限下装不下 `B = 24` 点**（例如 common 只有 `k_max = 1`，一个属性最多 24 点）：**合法**——`alloc` 可以只有一个属性。

**处置**：单属性满配是合法形状。系统 3 的 `split` 每份 ≥ 1 且和 = 24，k=1 意味着 24 点全在一个属性上。

### E6 — 升档后 PEN 仍然是 0

**若玩家把一件 rare 武器升到 `kBoost = 3`**：`effectiveKMax = 4`，但它**仍然 PEN 0 点**，因为 `PEN_MAX_POINTS[rare] = 0`。

**处置**：**这是有意的**，也是用户裁定的内容。界面必须说清「升档不提升破甲」——否则玩家会付 120 期待破甲，然后发现没有。这是本系统最需要 UI 明示的一条。

### E7 — 付款时余额不足

**若 `value < 120`**：**拒绝**（`insufficient-essence`），状态不变，不写 `spec`。

**处置**：部分付款不存在。若允许「先付一半」，`spec` 就有一个中间态，而它没有对应的持久字段。

### E8 — 对同一件装备反复升档

**若玩家对一件 rare 连升 3 次**：`kBoost = 3`，共花 360 essence，`effectiveKMax` 钳到 4。

**处置**：合法，但**已到上限**。第 4 次升档应被拒绝（`kboost-capped`），而不是收钱后无效——那是本系统最直接的坑钱方式。

## Dependencies

**上游（2 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **3** item-and-affix-model | **硬** | `overflowYield`、`manualDismantleValue`；`spec` 定义；`makeItem` | ✅ 系统 3 第 177 / 410 / 504 行已列本系统并裁决唯一写者 |
| **9** loot-and-auto-pickup | **硬** | 掉落产出的件数 + **`filteredOut`（被过滤掉的件数，按 0.005/件进溢出通道）** | ✅ 系统 9 已列并回指（C-4 后接口补全） |

**下游（4 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **19** bag-cap | **硬** | 溢出事件；`pickedAt` 决定 `provenance` |
| **21** return-summary-panel | **硬** | `essence.value` |
| **25** vue-panels | **软** | 拆解/升档/定向界面 |
| **8** equipment-and-statblock | **软** | 改动后的物品进 `submittedBuild` |

**同时调用（非依赖）**：

| 系统 | 接口 | 状态 |
|---|---|---|
| **18** offline-simulation | C-3 链里结算溢出 | ⚠ 18 未设计 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 3 的 `overflowYield` 必须纯、只返回增量与余数 | 双记 |
| 系统 3 的 `spec` 必须不进入哈希 | 指定会改变整件装备身份 |
| 系统 9 必须不自己写 `essence` | 两个写者，余额错乱 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 19 必须传对 `n` 与 `provenance`（且 `n` **含** `filteredOut`，不是只管溢出） | 跨回归物品按 1.0 拆，Pillar 6 的洞重开；漏 `filteredOut` 则被过滤件数静默蒸发 |
| 系统 18 必须**每个掉落事件只调一次**，`n` = 溢出 + `filteredOut` 之和 | 拆成两次调用会改变累加器余数（路径相关），破坏离线/在线 parity |
| 系统 21 必须显示 `value` 而非自己累加 | 两个余额 |
| 系统 25 必须明示「升档不升破甲」 | 玩家付费后落空 |

**本系统明确不做**：不数等级（→ 7）、不合属性（→ 5）、不派生形状（→ 3）、不掉落（→ 9）、不管背包上限（→ 19）、不组装配装（→ 8）。

## Tuning Knobs

**本系统有 4 个真旋钮。**

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `OVERFLOW_BATCH` | **200** | 本系统 | **100–400** | 被动产出更低，比值更高（400 → 45×）；梯子太久没反馈 | 比值下降（100 → 11×，50 → 6×）；**≤50 时 Pillar 6 在实践上失效** |
| `MANUAL_DISMANTLE_THIS_SESSION` | **1** | 本系统 | 1–3 | 主动更强，比值上升 | 主动变弱，玩家不愿手动拆 |
| `PURCHASE_COST` | **120** | 本系统 | 60–360 | 攒得更久，「现在花 vs 攒着」的犹豫更强 | 采购过频，`spec` 失去分量 |
| `MAX_KBOOST` | **3** | 本系统 | 0–3 | 允许 rare 一路升到 k=4 | 0 = 升档不存在（等于删掉半个水槽） |

**不是旋钮的值**：

| 值 | 属性 | 为什么不是旋钮 |
|---|---|---|
| 扁平计价 | 系统 3 R8 冻结 | 按形状给价会把拆解变成第二套判断 |
| 按出处定价 | Pillar 6 机制 | 去掉它被动收入 ×94，洞重开 |
| 整数累加器 | 复现性要求 | 浮点会破坏 `structuredClone` 往返 |
| 升档不升 PEN | 用户裁定 | 升了就把深破甲变成可购买 |
| 本系统是唯一写者 | 系统 3 第 410 行 | 两个写者 = 两个余额 |

**旋钮相互作用**：

| 配对 | 交互 |
|---|---|
| **`OVERFLOW_BATCH` ↔ Pillar 6** | 它是**唯一**能改变主动/被动比值的旋钮（重算：400→314×、200→157×、100→78×、50→39×）。`PURCHASE_COST` 改多少都不动比值。 |
| **`PURCHASE_COST` ↔ 概念第 68 行** | 概念要求玩家在「现在花 vs 攒着」之间犹豫。成本太低就没有这个犹豫。 |
| **`MAX_KBOOST` ↔ 系统 3 R4** | `kBoost` 让低稀有度能到达高 `k`，但**永不到达高 PEN**——这两条必须一起读，否则会误以为升档能替代传奇。 |
| **`MANUAL_DISMANTLE_THIS_SESSION` ↔ E1** | 提高这个值只对**本会话**物品生效；跨回归物品永远走 0.005。 |

**校准表**（改任何旋钮都要复核）：

| 时长 | 箱数/essence | 来源 |
|---|---|---|
| 8 h 被动 | `703 件 → floor(703/200) = 3` essence + 余 103 | 概念推导 |
| 一次遍历被动 | `0.6375` | 系统 9 R3（187.5 件） |
| 一次 2h 主动会话 | `≈20` | 概念第 522 行 |
| 120 采购（被动） | **188 次遍历** | F2（行走时间，非日历天） |
| 120 采购（主动） | **6 会话 ≈ 12 h** | 概念第 522 行 |
| 主动/被动比值 | **157×**（19 口径为 94×） | F2 / 19 |

## Visual/Audio Requirements

**本系统有直接的视听输出**——拆解与打造是玩家点得到的东西。

| 元素 | 要求 | 归属 |
|---|---|---|
| essence 余额 | 始终可见的标量（概念第 588 行：面板必须给标量） | 21 / 25 |
| 溢出累加器进度 | **不得显示**「还差 N 件」的催促效果 | — |
| 拆解反馈 | 物品消失、essence 数字跳动 | 25 |
| 升档物品的标示 | `kBoost > 0` 的物品必须看得出「已升档」 | 23 / 25 |
| 指定形状的预览 | 展示派生结果，且**明确标注「升档不提升破甲」** | 25 |

**禁止的视听行为**：**不得有「essence 快够了」的闪烁**。这个系统奖励判断，不奖励等待——催促效果会让玩家觉得等待有价值，而 Pillar 6 说它没有。

**声音**：拆解与打造音效归 `sound-designer`。

## Game Feel

**部分适用。** `Category: Economy`；有输入响应（拆解、打造），无实时性。

「手感」在这里指**决策的清晰度**：玩家应该能一眼看出「我还差多少可以改这件」。若要看三处界面才知道，这系统就不可用。

**不适用**：无失败状态、无需要反应的时刻。「拆错了」不存在——拆解是扁平的，改形状不会变坏。

## UI Requirements

| 消费方 | 读什么 | 显示什么 |
|---|---|---|
| **21** return-summary-panel | `essence.value` | 「本次回归 +3 essence」 |
| **25** vue-panels | `value`、物品 `spec` | 余额、拆解、升档、定向界面 |

**必须有的界面行为**：

1. **余额始终可见**
2. **「升档不提升破甲」必须明示**（E6——否则玩家付费后落空）
3. **指定时必须预览派生结果**（E4）
4. **已到 `kBoost` 上限时按钮置灰**（E8——避免收钱后无效）

**禁止的界面行为**：

1. **不得显示累加器的催促进度**（Pillar 6）
2. **不得推荐「该拆哪件」**——拆解必须低摩擦，不构成第二套判断
3. **不得显示「再挂 N 小时就有 120」**——那是奖励等待的界面

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `item-and-affix-model.md` R1/R2 | **已落地（2026-12-07）**：`Item` 加可选第五字段 `spec = {alloc, kBoost?}`；`deriveAffixes` 收第五参数；`spec` 不进入哈希；四字段旧存档逐位兼容 | ✅ 本会话已改（中英双份） |
| **X2** | `item-and-affix-model.md` AC3 / AC23 / OQ4 | **已落地**：AC3 改为「四必填 + 一可选」；AC23 签名加 `spec?`；OQ4 标记为「部分解决——第五字段已发生」 | ✅ 本会话已改 |
| **X3** | `equipment-and-statblock.md`（4 处） | **已落地**：`deriveAffixes` 签名加 `spec?`；「四字段」表述改为「四必填 + 可选 `spec`」 | ✅ 本会话已改 |
| **X4** | `state-envelope-and-migrations.md` | `bag` 片的 `items[]` 现在可能是五字段——**字节预算需重算**（~4.3 → ~4.7 KB） | ⚠ 需确认；信封没有写死字节数，但系统 19 的上限推导用了「约 68 码元/件」 |
| **X5** | `game-concept.md` 第 585 行 | 「升档 / 定向买词条」的定义首次落地：升档 = `kBoost`（**不含 PEN**）；定向 = 玩家指定 `alloc`（确定性，非 reroll） | ✅ 本文件即定义处 |

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 |
|---|---|---|
| `game-concept.md` | 55 / 88 | essence 是「怎么配是玩家的事」的一部分 ← 幻想 |
| `game-concept.md` | 68 | 「现在花 vs 攒着给后面更好的」← 定价必须让人犹豫 |
| `game-concept.md` | 78 | 拆解掉落 → essence，唯一可兑换资源 ← 定位 |
| `game-concept.md` | 182 | 免费 respec 的理由（单机、无货币）← 与本系统的付费形成对照 |
| `game-concept.md` | 390 / 514 | 2,110 件/天是**玩具跑实测**（quota 论证用，第 403/468 行），**不是经济基准**；经济基准已改为每次遍历 187.5 件（系统 9 R3） |
| `game-concept.md` | 513 / 521–524 | 0.005 / 1.0 / 120（价格不变）；天数与比值已按 W-24 重算，概念侧仍待同步 |
| `game-concept.md` | 526 | 整数累加器，禁浮点 ← R2 |
| `game-concept.md` | 585 | 「升档 / 定向买词条，不做随机 reroll」← R4 / R5 |
| `game-concept.md` | 588 | 面板必须给标量 ← UI |
| `game-concept.md` | 676 | Boss 箱与 essence 是唯一过关的路 ← 水槽的定位 |
| `item-and-affix-model.md` | R8 / F5 | 扁平计价 + 按出处 ← R1 |
| `item-and-affix-model.md` | 410 | 本系统是 `essence.value` / `accumulator` 的唯一写者 ← R7 |
| `item-and-affix-model.md` | 142 | 按出处定价的量化（误按 1.0 → 被动 ×94）← R3 / E1 |
| `item-and-affix-model.md` | 418 | 已按 W-24 改为每次遍历口径 ← F2 |
| `item-and-affix-model.md` | F4 / 296–305 | `rarity` 是哈希输入 ← **R4 不能改 `rarity` 的理由** |
| `item-and-affix-model.md` | R4 | `PEN_MAX_POINTS = [0,0,6,12]` ← R4 / R5 的上限 |
| `item-and-affix-model.md` | R5 | 分配点数必须恰好 24 ← R5 的校验 |
| `state-envelope-and-migrations.md` | 257 | `essence` 片 = `value`、`accumulator`，归本系统 ← R7 |

### 四处必须讲清的澄清（防误读）

**① 升档不能改 `rarity`。** `rarity` 是哈希输入，改它会**整件重掷**——那是概念禁止的随机 reroll。所以升档写 `spec.kBoost`，`rarity` 不动。

**② 升档不升破甲。** `kBoost` 只放宽 `k` 与池层级；`PEN_MAX_POINTS` 按原 `rarity` 取。一件 rare 升到 `kBoost 3` 仍 PEN 0 点。

**③ 跨回归物品必须走溢出通道。** 不只是「手动 vs 溢出」的区分——否则挂机产出的物品也能按 1.0 拆，Pillar 6 的洞重开。

**④ 本系统是唯一写者。** 系统 3 的 `overflowYield` 是纯函数；只有本系统写 `value` 与 `accumulator`。

### 反向前提：本系统施加给下游的义务

| 义务 | 若未履行的后果 |
|---|---|
| 系统 19 必须传对 `provenance` | Pillar 6 的洞重开 |
| 系统 18 必须**每个掉落事件只调一次**，`n` = 溢出 + `filteredOut` 之和 | 拆成两次调用会改变累加器余数（路径相关），破坏离线/在线 parity |
| 系统 25 必须明示「升档不升破甲」 | 玩家付费后落空 |
| 系统 25 不得显示累加器催促进度 | 让玩家觉得等待有价值 |

## Acceptance Criteria

每条都可被 QA 独立验证。**下列字面量已在 2026-12-07 用 Python 验算。**

### A 组 — 溢出与累加器（F1、R2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `(0, 0)` → `{0, 0}` | 边界 |
| **AC2** | `(0, 199)` → `{0, 199}` | 边界 |
| **AC3** | `(0, 200)` → `{1, 0}` | 边界 |
| **AC4** | `(150, 30)` 然后 `(180, 30)` → 合计 **1**，不是 2 | 单写者验证 |
| **AC5** | `(110, 200)` → `{1, 110}` | 字面量 |
| **AC6** | 一条 `n` 序列的总产出 = 一次性传入同一总量 | 不变量 |
| **AC7** | remainder 恒在 `[0, 199]` | 类型 |
| **AC8** | 源码不含浮点 `0.005` 的算术（只用整数除法与取模） | `grep` |

### B 组 — 出处定价（R3、E1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC9** | `thisSession` 物品 → 1.0/件 | 字面量 |
| **AC10** | `carriedOver` 物品 → **走累加器**（0.005/件），不是 1.0 | 字面量 |
| **AC11** | 60 件跨回归物品误按 1.0 时，产出是被动侧（0.6375/遍历）的 ~94 倍——**回归测试必须钉住不是 1.0** | E1 |
| **AC12** | 本会话拾取、本会话拆解 → 1.0（E2） | 字面量 |

### C 组 — 水槽（R4、R5、F3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC13** | rare + `kBoost 1` → `effectiveKMax = 3` | 字面量 |
| **AC14** | rare + `kBoost 3` → `min(4, 5) = 4` | 钳值 |
| **AC15** | **升档后 `PEN_MAX_POINTS` 不变**（rare 升到 kBoost 3 仍 PEN 0） | 字面量（关键） |
| **AC16** | 升档**不修改 `rarity` 与 `affixSeed`** | 字面量 |
| **AC17** | `alloc` 点数之和 ≠ 24 → 拒绝 | 校验 |
| **AC18** | `alloc` 含槽位池外的属性 → 拒绝 | 校验 |
| **AC19** | `alloc` 属性个数 > `effectiveKMax` → 拒绝 | 校验 |
| **AC20** | `alloc.PEN` > `PEN_MAX_POINTS[rarity]` → 拒绝（**`kBoost` 不参与**） | 校验 |
| **AC21** | 余额不足 → 拒绝 `insufficient-essence`，不写 `spec` | 边界 |
| **AC22** | `kBoost` 已到 3 时再升档 → 拒绝 `kboost-capped`，**不扣款** | E8 |
| **AC23** | 预览不改变任何状态（不扣款、不写 `spec`） | E4 |

### D 组 — 派生与迁移（R1/R2 经系统 3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC24** | `spec` 省略时派生结果与旧版**逐位相同** | 迁移安全 |
| **AC25** | `spec` **不进入**哈希（同 `affixSeed` 不同 `spec` → 同基础形状、不同分配） | 字面量 |
| **AC26** | 带 `spec` 的物品仍**没有词条数组** | 存储形状 |
| **AC27** | 一件 rare 升级后仍是 `rarity: 'rare'` | AC16 的补充 |

### E 组 — 写者与契约

| # | 断言 | 验证方式 |
|---|---|---|
| **AC28** | 源码中写 `essence.value` / `accumulator` 的只有本系统 | `grep` |
| **AC29** | 本系统不调用 `Math.random` / `Date.now` / RNG | `grep` |
| **AC30** | 同输入恒同输出 | 纯度 |
| **AC31** | 本系统不生成新 `Item`（只改已有） | `grep` + 人工 |
| **AC32** | `applyOverflow(essence, n, 'carriedOver')` 的 `n` **含 `filteredOut`**：GIVEN 一次掉落事件「进包溢出 30 + `filteredOut` 30」、`acc = 150`，THEN **一次调用**给 `n = 60` → `{essence: 1, remainder: 10}`。同一数据若拆成两次调用（30、30）则结果不同——断言实现只调一次 | 字面量 + 调用计数（C-4） |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| 等级与 XP | 归系统 7 |
| 属性合成 | 归系统 5 |
| 超出声明的槽位校验（池本身） | 池归系统 3 R7 |
| 掉落概率 | 归系统 9 |
| 背包上限 | 归系统 19 |

> **AC15 与 AC25 是本系统最重要的两条。** AC15 钉住「升档不升破甲」——这是用户裁定，也是最容易在实现时被"顺手一起升"的地方。AC25 钉住「`spec` 不进入哈希」——若它进了哈希，指定一次就会改变整件装备的身份，等价于偷偷 reroll。

## Open Questions

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| **OQ1** | **`ACTIVE_ITEMS_PER_SESSION = 20` 是概念里的估计，不是实测。** 157× 比值完全依赖它。若实测是 10，比值降到 78×；若是 40，升到 314×。**它也是 13（157×）与 19（94×）两个口径分歧的唯一来源**——实测后须二选一。 | Pillar 6 在实践上是否成立 | Stage A 实测 |
| **OQ2** | **`spec` 的字节预算是否需要系统 19 重新推导？** 系统 19 的背包上限推导用过「约 68 码元/件」，现在是 ~74（未指定）/ ~124（已指定）。60 格仍是 4.7 KB，**看起来没问题**，但没有正式重算。 | 系统 19 的上限论证 | 系统 19 设计时（X4） |
| **OQ3** | **升档是否该有次数上限（`MAX_KBOOST = 3`）之外的稀有度上限？** 当前 rare 升 3 次等价于 legendary 的 `k` 选择权，但便宜 360 而非掉落。是否让「升档到 k=4」比「掉落传奇」更划算？ | 掉落猎 vs 建造的经济平衡 | Stage A |
| **OQ4** | **`PURCHASE_COST` 在升档与定向之间是同一个 120。** 它们价值不同（升档永久放宽上限，定向只改一次分配），同一个价格可能不合理。 | 两种水槽的相对价值 | Stage A |
| **OQ5** | **物品被拆解后，`spec` 是否影响拆解价值？** 按 R1 它是扁平计价（不看形状），所以 `spec` **不应**影响——但一个花 120 打造的物品拆掉只值 1.0，是明显的损失。是否该有部分返还？ | 玩家是否会被惩罚尝试 | Stage A |

**不构成 open question 的三件事**：

- **升档不升破甲** —— 用户裁定 2026-12-07。
- **定向 = 玩家指定分配，不抽奖** —— 用户裁定 2026-12-07。
- **`spec` 是可选第五字段** —— 用户裁定 2026-12-07（已落地到系统 3）。

> **OQ5 是一个真实的玩家体验风险，不是一个细节。** 玩家花 120 打造一件装备，拆掉只得 1.0——这不是数值 bug，是**行为惩罚**：它教玩家「别尝试」。而整个 Pillar 4 要求玩家尝试。这个数需要在 Stage A 用真人验证，而不是由我在这里定一个返还率。
