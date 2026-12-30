# Equipment and StatBlock

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-03
> **Last Verified**: 2026-12-03
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-12-03 — F1 无回滚的理由已改为 Anti-pillar 依据；F2 从未提交已被记为每个新档的必经路径
> **Implements Pillar**: Pillar 5「Boss 是对你**上次提交的配装**的检验」（首要）+ Pillar 4「你的配装是答案，每个选择都有代价」

## Summary

本系统把「穿在身上的三件装备 + 加点 + base」拼成一个**最终属性**的 `StatBlock`——五个属性各一个整数，加一个破甲千分比。它是唯一的折点（C-2，2026-12-25）。它同时持有两份快照：当前穿着的，和上次提交给 Boss 的。后者是 Pillar 5 的全部载体。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `attributes-and-derived-stats`（5）、`item-and-affix-model`（3）

## Overview

概念文档第 33 行说，真正属于玩家的不是操作，是**判断**——「配哪件装备、点哪个属性、让随从跟谁」。本系统是那句话里**第一项**的执行机构。

它做三件事：

1. **合成。** 对每个已穿部位调用系统 3 的 `deriveAffixes`，累加词条，**再加上 `BASE_ATTRS` 与 `points × POINT_VALUE`**，得到最终五属性 `flat` 与 `PEN_permille`。它**不算派生值**（`damage`/`atkPeriodMs`/`maxHp`/`DR`）——那些归系统 5。
2. **保存两份快照。** `currentBuild` 是玩家此刻穿着的；`submittedBuild` 是上次点「提交并重试」时冻结的那份。**Boss 检验的是后者。** 这是 Pillar 5 的机制核心：「自动队用你**上次提交的配装**打，打不过说明**配装错了**」。
3. **守住三条不变量。** 三件装备互不相同；一件都没穿是合法状态（贡献 0）；两次相同输入的合成必须深度相等。

**为什么必须有两份快照。** 如果只有一个实时配装，玩家换装的瞬间正在跑的 Boss 就换了答案——那会让「提交」这个动作失去意义，而 Pillar 5 的整个钩子（「改对的配装必须 ≤2 次尝试内通过」，概念第 193 行）就挂在那个动作上。冻结让「上次的答案」可被检验（系统 15）、可被诊断（系统 17）、可被返程摘要讲述（系统 21）。

**MVP 的 `pct` 恒为 0。** 系统 5 的 F5 有乘算项 `Σpct`，但百分比词条是 Alpha 才引入的（系统 3 的 Edge Cases 明说 MVP 内 `Σpct = 0`）。所以本系统的 `StatBlock` **形状里保留 `pct` 字段但恒为 0**——形状完整，实现最简，且 MVP 里 `flat` 直接就是最终属性。这不是过度设计：若现在不预留字段，Alpha 引入百分比时要改 `equip` 片的形状，而那是一次存档迁移。

**本系统不生成装备（→ 3）、不算派生值（→ 5）、不掉落（→ 9）、不管背包容量（→ 19）、不判 Boss（→ 15）。** 它**算最终属性**（C-2 后），这是它唯一的职责扩大。

## Player Fantasy

**定位 `[A] 玩家直接感受`**。`Category: Gameplay`，按 `/design-system` 路由表走 **Character systems (stats, archetypes)** 行：主 `game-designer`，辅 `art-director`（配装的视觉辨识）、`systems-designer`（合成公式）。已过 `creative-director` 镜片。

**幻想一句话**：**「这是我上次交上去的答案。现在看它对不对。」**

**玩家时刻**：回来，开箱，掉了一件词条不同的武器。它和身上那件都「有用」——一件力更高，一件速度更快。玩家算了一下刀数：打 Boss 10（有回血）需要的是 DPS，所以速度那件更近；但打 Boss 5（打不死，只能撑 30 秒）需要的是血量，力那件没帮助。他换上去，点提交，看着自动队拿**新答案**去打。

**为什么锚在「交上去」而不是「算出来」**：算只是过程，任何挂机游戏都有。**「上次提交的」这个时间差**才是本作独有的——它把一次换装变成一次**可被证伪的判断**。没有那个时间差，玩家换了就立刻知道结果，那不是判断，是试错。

> `creative-director` 镜片指出候选「我算出来了」有滑向「刷装备」的风险：若「算出更强」只是「稀有度更高」，玩家不是在判断，是在按排序选——而 Pillar 4 条 1 明确拒绝「统一更大」。主锚点因此必须是「我交上去了」，不是「我算出来了」。

**三个锚点的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「我算出来了」 | ⚠️ **手段，非主锚点** | 它是判断的过程；单独存在时退化为「选稀有度更高的」 |
| 「我交上去了」 | ✅ **主锚点** | 唯一让「判断」成立的时刻；概念第 189 行原话的重心 |
| 「它倒了」 | ✅ 次锚点（反馈） | 结果，但归系统 15/21 呈现 |

**幻想对设计的要求**：

| 要求 | 落点 |
|---|---|
| 提交必须**冻结**一份，不是打时间戳 | R2：`submittedBuild` 是独立快照 |
| 提交后换装**不得**影响正在跑的 Boss | R2：只有 `submit()` 会改 `submittedBuild` |
| 两份快照都必须**可读**，供诊断 | 系统 17 读 `submittedBuild`，25 读 `currentBuild` |
| 空部位必须合法 | 否则开局玩家没有配装可提交，幻想从第一秒就不成立 |

**这个幻想不承诺什么**：

> 它**不**承诺「换了就赢」。Pillar 5 的设计测试是「**改对的**配装 ≤2 次通过」（概念第 193 行）——改错了一样失败。本系统只保证**检验的是你交的那份**，不保证那份是对的。

**参照游戏**：类似《暗黑地牢》的队伍编成检验，但那里是连续战斗；类似 MMO 的「装备评分」，但那里有客观最优。本作刻意让**没有客观最优**——这是 Pillar 4 条 1 的全部内容，也是为什么系统 3 的预算是恒定的。

## Detailed Design

### Core Rules

**R1 — `StatBlock` 是本系统的唯一输出形状，`flat` 是最终属性值。**

```ts
interface StatBlock {
  flat: { POW: int; SPD: int; RES: int; VIT: int; HP: int };  // 最终五属性 = base + Σgear + points×POINT_VALUE
  pct:  { POW: int; SPD: int; RES: int; VIT: int; HP: int };  // Σpct 千分比，MVP 恒 0
  PEN_permille: int;                                          // 0 … 900
}
```

**`flat` 不再是「词条平加之和」，而是拼好的最终属性。** 这是 2026-12-25 的 C-2 裁定：`compose` 是 **base + 装备 + 加点** 的唯一折点，因为在此之前**没有任何系统做这次加法**——墙（15）与地面战（6）各读一套向量，Pillar 5「墙检验的是队伍实际用的配装」因此作废。字段名 `flat` 保留是为了不动 `equip` 片形状，但它的语义是**最终属性**，不是词条和。

> **`base` 从哪来。** 系统 5 仍是 `BASE_ATTRS = {POW:12, SPD:10, RES:8, VIT:10, HP:10}` 的主人（和为 50），本系统**读取**它，不复制它。系统 5 的 F5 从此只做乘算与钳制：`attr = clamp(1, floor(flat × (1 + pct/1000)), 200)` —— 它不再加 base，否则 base 被加两次。

**三个字段都归本系统定义，但只有 `flat` 与 `PEN_permille` 在 MVP 里有非零值。** `pct` 是形状占位（见 Overview），且 MVP 恒 0，所以 MVP 里 `flat` 直接就是最终属性。

> **为什么 `pct` 现在就进形状。** 系统 5 的 F5 是 `attr = clamp(1, floor(flat × (1 + pct/1000)), 200)`。若 Alpha 引入百分比词条时 `StatBlock` 再加字段，那要改 `equip` 片的形状 → 一次存档迁移（信封 C-2）。预留一个恒为 0 的字段，成本是一个 `int[5]`，收益是免一次迁移。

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
| `submit()` | ❌ | ✅ 冻结当前 `compose(equipped, points)` |

> **`submittedBuild` 存的是 `StatBlock`，不是装备引用。** 若存装备引用，那么「已提交的配装」会在玩家换装后跟着变——因为它指向同一个 `Item` 对象。**冻结必须是值拷贝。** 这也是为什么 `SubmittedSnapshot` 里没有 `equipped` 字段。

> **`submittedBuild` 存的是 `StatBlock`，不是派生的战斗值。** `damage`/`atkPeriodMs`/`maxHp` 由系统 5 从 `StatBlock` 算，系统 15 再消费。冻结在 `StatBlock` 这一层，让「同一份答案用不同版本的系统 5 算会得到不同结果」这个风险存在但不扩散——存档只锁响应式的**输入**，不锁**输出**。

**R3 — 合成是纯函数，且是唯一的折点。**

```ts
compose(equipped, points, deriveAffixes) -> StatBlock
```

对三个部位各调一次 `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec)`，把结果逐属性相加，**再加上 `base` 与 `points × POINT_VALUE`**：

```
flat[attr] = BASE_ATTRS[attr]
           + Σ over equipped slots of (derived[attr] ?? 0)
           + points[attr] × POINT_VALUE
pct[attr]  = 0                                  // MVP
PEN_permille = min(900, Σ over equipped slots of (derived.PEN ?? 0))
```

**`points` 与 `BASE_ATTRS` 是仅有的两个非装备入参。** `points` 来自 `attribute-points-and-respec` 的 `submittedBuild.points` 形状（`{POW,SPD,RES,VIT}`，HP 不可加点），`BASE_ATTRS` 来自系统 5。**`POINT_VALUE = 1`**（C-1 裁定 2026-12-25）。

> **加法只能在这里做一次。** 系统 5 的 F5 不再加 `base`、不再加 `points`——它只做 `pct` 乘算与 `[1,200]` 钳制。若 5 也加，`base` 或加点会被算两次（旧稿 OQ3/X3 记录的双乘风险，现在**由签名消除**：`compose` 是唯一同时拿到 base、gear、points 的函数）。

**不读时钟、不读 RNG、不读缓存。** 系统 3 的反向义务明确要求「系统 8 必须通过 `deriveAffixes` 读装备，不得缓存或自行推算」。

> **`points` 是值不是引用。** 传入的是 `{POW,SPD,RES,VIT}` 四个整数，不是 `levels` 片或 `equip` 片的引用——这样 `compose` 在离线重放里逐位一致，且调用方（15 / 6 / 10 / 25）无法借它反向写片。

**R4 — 三件装备互不相同。**

`equipped` 是三个**不同** `Item`。同一件物品不能占两个部位；同一部位不能放两件。

**校验点**：`equip(slot, item)` 若 `item` 已在另一个部位，拒绝（`item-already-equipped`）。`parse` 若发现两个部位指向同一件，拒绝为 `slice-malformed`。

> **为什么不让同一件穿两个部位。** 系统 3 的部位池不同，所以一件武器放进护甲位本来就没意义；但**更重要的是存档形状**——若允许重复，`equipped` 就不再是「三个槽各一件」的简单结构，而要去重、要处理「拆掉一件会不会连带拆掉另一件」。禁止重复让整个片保持简单。

**R5 — 空部位贡献 0，且合法。**

`equipped` 允许任意子集为空（包括三个全空）。空部位不产生任何词条，`compose` 不需要特例——它遍历存在的部位。

**开局就是三个空位**，`compose({}, {POW:0,SPD:0,RES:0,VIT:0})` 返回**只有 base** 的 `StatBlock`（`POW 12 / SPD 10 / RES 8 / VIT 10 / HP 10`）—— 这与旧稿「全 0」不同：`flat` 现在是最终属性，开局玩家本来就该有 base 那 50 点。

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
| **5** | `BASE_ATTRS`、`pct` | 本系统读 `BASE_ATTRS` 并入 `flat`；F5 只做 `pct` 乘算与钳制 |
| **15** boss-build-check | 已提交的配装 | `submittedBuild.block` |
| **17** failure-diagnosis | 已提交的配装 + 当前配装 | 两者对比 |
| **18** offline-simulation | 可重放的纯函数 | `compose` |
| **25** vue-panels | 当前配装 | `equipped` + `compose(equipped, points)` |

**`equip` 片的唯一写者。** 信封 C-4 把 `equipped` 与 `submittedBuild` 都放在 `equip` 片内并归本系统——本系统是它唯一的 `make`/`parse`/`migrate` 作者。系统 12（加点）与 14（姿态）的产出**不写进这个片**：`submittedBuild.block` 只含装备贡献，加点与姿态是系统 15 组装 Boss 输入时的独立参数。

> **这一条需要澄清信封的措辞。** C-4 说 `submittedBuild` 是「8 装配、12 加点、14 姿态共同决定的提交快照」，读起来像本系统要存三者的合成。实际不是：本系统存的是**装备那部分**（`StatBlock`），加点归 `levels` 片（系统 7 拥有），姿态归系统 14 自己的片。三者由系统 15 在检验时组装。**这是 X2，未落地。**

**本系统提出的形状改动**：

> **X1 — 已由 C-2 关闭。** 系统 8 现在确实产出「五个整数」的最终属性 + `PEN_permille`；系统 5 的 F5 只做 `pct` 乘算与 `[1,200]` 钳制，不再加 `base`。详见下方 Cross-References 的 X1。

## Formulas

### F1 — 合成

The compose formula is defined as:

```
compose(equipped, points, deriveAffixes) -> StatBlock

  flat = {...BASE_ATTRS}          # POW 12 / SPD 10 / RES 8 / VIT 10 / HP 10
  pct  = {POW:0, SPD:0, RES:0, VIT:0, HP:0}
  penSum = 0

  for slot in [weapon, armor, charm]:
      if equipped[slot] is absent: continue
      d = deriveAffixes(item.baseId, item.rarity, item.ilvl, item.affixSeed, item.spec)
      for attr in [POW, SPD, RES, VIT, HP]:
          flat[attr] += d[attr]     ?? 0
          pct[attr]  += d.pct[attr] ?? 0      # MVP: always 0
      penSum += d.PEN ?? 0

  for attr in [POW, SPD, RES, VIT]:           # HP is not allocatable
      flat[attr] += points[attr] * POINT_VALUE

  return { flat, pct, PEN_permille: min(900, penSum) }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `equipped` | `{weapon?, armor?, charm?}` | 任意子集，含全空 | `equip` 片 | 三个部位的当前装备 |
| `points` | `{POW,SPD,RES,VIT}` | 各 ≥ 0，和 ≤ `level − 1` | `equip` 片（形状归 12） | 已花点数 |
| `BASE_ATTRS[attr]` | int | 12/10/8/10/10 | 系统 5 | 基值；**本系统读取，不复制** |
| `POINT_VALUE` | int | 1 | 系统 12（C-1） | 每点加值 |
| `item.{baseId, rarity, ilvl, affixSeed, spec?}` | — | 系统 3 R1 | 系统 3 | `deriveAffixes` 的入参 |
| `d[attr]` | int | 0 … 24 | `deriveAffixes` | 单件在该属性的平加 |
| `d.PEN` | int | 0 … 900 | `deriveAffixes` | 单件破甲千分比（系统 3 已钳到 900） |
| `flat[attr]` | int | 1 … 200 | calculated | **最终属性**，与系统 5 的 F5 输出同值 |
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
    block: compose(state.equipped, state.points, deriveAffixes),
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
**Example:** 三空位、零加点提交 → `block.flat` 恰为 base（12/10/8/10/10），`submittedAt = now`。这是**合法**的首次提交。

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

## Edge Cases

### E1 — 快照与公式版本漂移

**如果系统 5 的 F5 系数改版**（例如 `ARMOR_K` 从 50 变 40）：已冻结的 `submittedBuild.block` 不变，但**用新公式算出的战斗值变了**。

**后果**：同一份「上次的答案」在改版前后打 Boss 的结果可能不同。玩家会觉得「我没改配装，怎么结果变了」。

**处置**：**这不是本系统的缺陷，是「锁输入不锁输出」的真实后果**，必须被接受和记录。理由：若本系统冻结的是派生战斗值（`damage`/`maxHp`），那么玩家在系统 5 改版后会看到「我的配装显示的血量」与「实际打出来的血量」不一致——那才是真的坏。

**操作要求**：`ARMOR_K` / `CC_K` / `HP_PER_POINT` 这类系数是**版本化常数**（系统 5 的 Tuning Knobs 已如此标注），改动需升版本并写迁移。**本系统不负责把旧快照重算成新公式**——那会让「上次提交的答案」被偷偷改写。

### E2 — 拆解已穿装备

**如果系统 13/19 拆解一件正在 `equipped` 里的装备**：本系统**不感知**，`equipped` 会指向一个已不存在的物品。

**处置**：**系统 13/19 必须在拆解前要求卸下。** 这是系统 3 已记录的反向义务（其第 470 行：「如果玩家拆解一件已穿的装备：本系统不感知。系统 8/19 必须在拆解前要求卸下」）。

**本系统的防线**：`parse` 无法校验「`equipped` 里的物品是否还在背包」——因为 `equipped` 与 `bag` 是两个片、由不同系统拥有，且**已穿装备本来就不在背包里**。所以这条防线只能在系统 19 的拆解路径上。

> **这是本系统唯一无法自己守住的完整性约束。** 记录在此，作为给系统 13/19 的义务。

### E3 — 从未提交就遇到 Boss

**如果 `submittedBuild === null` 而玩家到达 Boss 层**：系统 15 必须**拒绝检验**，而不是把 `null` 当全 0 配装。

**理由**：全 0 配装会算出「基础属性 + 0」，那是**一个玩家从未做过的答案**。把它当成一次失败会让 Pillar 5 的「提交未改的配装必须 5/5 失败」被污染——因为那次根本没提交。

**处置**：系统 15 返回 `no-submitted-build`，系统 16 的停滞探测**不计数**。

**本系统的职责**：`submit()` 永远合法（包括三空位提交），所以「从未提交」只能来自「玩家还没点过那个按钮」，不是本系统的错误。

> **这不是边缘情况——它是每个新档的必经路径（CD-GDD-ALIGN F2，2026-12-03）。** 新玩家从 1 层走到 5 层，全程可能一次都没点过提交（界面上那个按钮不显眼、或者玩家没意识到它的意思）。所以「`submittedBuild === null` 时到达 Boss」**必然会发生一次**，而且是在玩家最没有上下文的时候。**系统 25 必须在第一场 Boss 前主动提示提交**，否则玩家会撞上 `no-submitted-build` 而不知道自己做错了什么——那不是判断，是谜题。

### E4 — 完全相同的两件装备

**如果系统 9 掉落一件与身上那件四字段完全相同的装备**（同 `baseId`、`rarity`、`ilvl`、`affixSeed`，且 `spec` 也相同）：它们是**两个不同的物品实例**。

**处置**：可以同时存在——一件穿着，一件在背包。**但不能同时穿**（R4 禁止跨部位重复）。

**判定「同一件」的依据是实例身份，不是字段相等。** 本系统的 `equip` 校验必须比较实例引用（或实例 ID），**不能**比较 `{baseId, rarity, ilvl, affixSeed}` 四元组——否则两件真实存在的同款会被误判为「已在另一个部位」。

> **这条是个真陷阱。** 系统 3 的 R9 说「同一四元组永远派生出同一件装备」，听起来像「它们就是同一件」。但那是**派生确定性**，不是**实例身份**。本系统必须区分两者。

### E5 — 降级装备是合法的

**如果玩家把一件更好的装备换成更差的**：合法，无警告。

**理由**：Pillar 4 ——「每个选择都有代价」，而**判断好坏的权力属于玩家**。系统不比较好坏、不提示、不给评分。这正是 Player Fantasy 里说的「没有客观最优」在界面上的体现。

**唯一的例外是系统 17 的诊断屏**——它会在 Boss 失败后对比 `submittedBuild` 与 `currentBuild`，指出差异。**那是事后诊断，不是事前警告。**

## Dependencies

**上游（2 个，都有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **3** item-and-affix-model | **硬** | `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec?) -> {POW?,SPD?,RES?,VIT?,HP?,PEN?}`；`Item` 四必填 + 可选 `spec` | ✅ 系统 3 已列本系统并复述义务 |
| **5** attributes-and-derived-stats | **硬** | `base` 五属性表（**不直接读**，经 F5 合成） | ⚠️ **措辞冲突，见 X1** |

**下游（5 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 | 本系统承诺 |
|---|---|---|---|
| **5** | **硬** | `BASE_ATTRS`、`pct` 语义 | `StatBlock`（本系统读 base 表） |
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
| 系统 5 的 `BASE_ATTRS` 可读、F5 只做乘算与钳制 | `flat` 不是最终属性，或 base 被加两次 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 13/19 拆解前必须要求卸下（E2） | `equipped` 指向已不存在的物品 |
| 系统 15 在 `submittedBuild === null` 时必须拒绝检验（E3） | 一次没发生的提交被记成失败，污染 Pillar 5 的 5/5 断言 |
| 系统 15 必须读 `submittedBuild` 而非 `compose(equipped, points)` | Boss 检验的是当前配装，Pillar 5 的钩子失效 |
| 系统 17 必须能读到两份快照 | 无法指出「你改了什么」 |

**本系统向他们承诺的**：

1. `compose` 是纯函数，同一 `(equipped, points)` 永远同一 `StatBlock`
2. `flat[attr] ≥ 0` 恒成立
3. `0 ≤ PEN_permille ≤ 900` 恒成立
4. `submittedBuild` 一旦冻结，只有再次 `submit()` 才会改
5. `equipped` 三个部位互不相同

**本系统明确不做**：不生成装备（→ 3）、不算派生战斗值（→ 5）、不掉落（→ 9）、不管背包（→ 19）、不管加点的**归属**（→ 12；本系统只在 `compose` 时读一次）、不管姿态（→ 14）、不判 Boss（→ 15）。

**两处待落地的措辞改动**：

**X1 — 已由 C-2 关闭（2026-12-25）。系统 8 现在出最终五整数，系统 5 只做乘算与钳制。**

旧稿的分工是「8 出 `Σflat`，5 把 `base + Σflat` 合成最终属性」。C-2 证明这条分工**不可实现**：`base`、`gear`、`points` 分属 5、3、12 三个系统，而**没有任何函数同时拿到三者**，所以墙（15）与地面战（6）各读一套向量。

**新分工**：`compose(equipped, points, deriveAffixes)` 是唯一折点，输出**最终五属性 + `PEN_permille`**；系统 5 的 F5 变成 `attr = clamp(1, floor(flat × (1 + pct/1000)), 200)`，不再加 `base`、不再加 `points`。

> **代价必须记下：系统 8 现在知道 `BASE_ATTRS` 与 `POINT_VALUE`。** 它读取系统 5 的 base 表与系统 12 的每点值，不再只做加法。这是「一个组装点」换来的耦合，比「两套属性向量」便宜——Pillar 5 是游戏的假设本身，而 base 表的读取只是一次 import。

**X2 — 信封 C-4 说 `submittedBuild` 由「8 装配、12 加点、14 姿态共同决定」，实际本系统只存装备部分。**

信封 C-4 的 `equip` 片：`equipped`、`submittedBuild`（「8 装配、12 加点、14 姿态共同决定的提交快照」），拥有者「8 equipment-and-statblock」。

**正确表述（C-2 后）**：`submittedBuild.block` 是**已折入 base、加点与装备的最终 `StatBlock`**，由系统 8 拥有并冻结。**加点不再是「在 15 组装」，而是 `submit()` 时经 `compose(equipped, points, …)` 折进 `block`。** 姿态仍不进 `block`：它是一个枚举，存在 `equip` 片的 `submittedBuild` 旁，由系统 14 写、系统 15 读。

> **`points` 仍住在 `levels` 片（系统 7 拥有），不进 `equip`。** `compose` 在 `submit()` 时读它一次，把结果折进 `block`；此后 `block` 是自足的值快照。**这不是「`equip` 横跨三个系统」**——`equip` 仍只有一个 `make`/`parse` 作者（本系统），它只是通过入参读了别人片里的一个值。C-4 的单作者原则保护的是**写权**，不是读权。

## Tuning Knobs

**本系统没有自己的旋钮。** 它是组装器：所有数值的定价权在别处，它只负责把 base、装备、加点加到一起。

| 旋钮 | 拥有者 | 本系统如何用它 |
|---|---|---|
| `B = 24`（每部位预算） | **系统 3**（R3） | 只影响装备那一项的上界（72） |
| 部位池（weapon/armor/charm） | **系统 3**（R7） | 只影响哪个属性能出现在哪 |
| 稀有度上限（k、PEN 点数） | **系统 3**（R4） | 只影响单件最大值 |
| `PEN_RATE = 80`（每点破甲千分比） | **系统 3**（R3 / F3） | 只影响 `PEN_permille` |
| `PEN_MAX = 900` | **系统 3** 与 **系统 5** 共同约定 | 本系统 R6 的钳值 |
| `base` 五属性表（`BASE_ATTRS`） | **系统 5** | **读取并入 `flat`**（C-2 后） |
| `POINT_VALUE` | **系统 12**（C-1，值为 1） | **读取并折入 `flat`**（C-2 后） |
| `HP_PER_POINT` 等派生系数 | **系统 5** | 完全不碰（`flat` 只到五属性，派生值归 5） |

**唯一的、真正属于本系统的「旋钮」是部位数量（3）。**

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `EQUIP_SLOTS` | **3**（weapon / armor / charm） | 概念第 74 行 | 3（固定） | 每加一个部位，装备项上界 +24，**系统 5 的 F6 互不塌缩证明要重跑** | 少于 3 则系统 3 的部位池装不下，`charm` 作为「唯一全能」的定位失效 |

> **这个值不是可调的。** 它与系统 3 的部位池定义、系统 5 的 F6 证明、以及概念第 74 行的 MVP 声明三者绑定。**改动它不是调参，是重新设计。**

**为什么本系统没有真旋钮**：它的输出完全由输入决定——`compose` 是加法加一次乘。任何看起来像「本系统的数值」的东西，实际上都是系统 3 的定价或系统 5 的公式。**记录这一点是重要的**：它让读者知道调平衡时不需要来看本 GDD。

**旋钮相互作用**（全部在别处）：

- `B` ↔ 稀有度上限：系统 3 的领地。
- `PEN_RATE` ↔ `PEN_MAX`：`PEN_MAX = 900` 是钳值，`PEN_RATE × 12 = 960 > 900`，所以传奇的破甲上限**实际上由钳值决定，不由点数决定**。这个关系在系统 3 里，本系统只执行钳制。

## Visual/Audio Requirements

**本系统无直接视听输出。** 它的可见形态是装备卡与配装面板，归系统 25（vue-panels）。

**唯一属于本系统的视觉要求是「两份快照必须可区分」**：玩家必须能一眼看出「这是我现在穿的」与「这是我上次交的」，因为 Player Fantasy 的全部张力在两者之间。

**art bible §3.4「UI 形状语法：刻意不像世界」适用**：装备卡与快照标识属于 UI 层，用直边几何，不用世界层的曲线。

**声音**：无。换装音归 `sound-designer`，触发点在系统 25。

## Game Feel

**不适用。** `Category: Gameplay`，但本系统没有任何输入响应、动画或时机——它是按钮按下后的一次纯函数调用。

玩家的「手感」发生在别处：换装时的即时反馈归系统 25，Boss 结算的顿挫归系统 21。

`/design-system` 规则：Game Feel 对 `Gameplay` 类别是强制的。本节写成「不适用 + 理由」而不是留占位符，是记录这个判断：**本系统是数据层，不是可玩层**。

## UI Requirements

**本系统提供数据，不做界面。** 四处消费：

| 消费方 | 读什么 | 显示什么 |
|---|---|---|
| **25** vue-panels | `equipped` + `compose(equipped, points)` | 当前三件 + 最终属性 |
| **25** vue-panels | `submittedBuild.block` + `submittedAt` | 「上次提交：N 小时前」 |
| **17** failure-diagnosis | 两份 `StatBlock` 的差 | 「你换了什么」 |
| **21** return-summary-panel | `submittedAt` | 「上次提交后你还没改过配装」 |

**三个必须可区分的状态**：

| 状态 | 条件 | 含义 |
|---|---|---|
| 从未提交 | `submittedBuild === null` | 玩家还没点过提交（E3） |
| 已提交，未改动 | `compose(equipped, points)` 深度等于 `submittedBuild.block` | 当前 = 上次的答案 |
| 已提交，已改动 | 两者不相等 | 玩家改了但没交 |

> **第三态是本作最重要的界面状态。** 它告诉玩家「你改了但还没交，所以下一场 Boss 用的还是旧答案」。没有这个提示，玩家会以为换装立刻生效——而那正是 Pillar 5 要防止的误解。

**禁止的界面行为**：不给装备评分、不比较高下、不提示「这件更好」（E5）。**唯一的例外是系统 17 的事后诊断。**

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `attributes-and-derived-stats.md` 下游表 + 第 111 行 + 第 420 行 | **已闭合（C-2，2026-12-25）**：8 现在产出最终五整数；5 的 F5 改为只做 `pct` 乘算与钳制，**不再加 `base`** | ✅ 已闭合 |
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
| `attributes-and-derived-stats.md` | F5 | `attr = clamp(1, floor(flat × (1 + pct/1000)), 200)` ← 本系统的 `flat` 已是最终属性 |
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
| 系统 15 必须读 `submittedBuild.block`，不得读 `compose(equipped, points)` | Pillar 5 的整个钩子失效——Boss 检验的是当前配装 |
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

每条都可被 QA 独立验证。**A/B/C/D 组字面量已于 2026-12-28 用可执行模型复核。** AC2/AC3/AC6 此前写成「只算装备」的旧值（24/72/`{12,8,16,8,24}`），与 C-2 后的 R1（`flat` = base + 装备 + 加点）以及 AC1（空配装 = base）自相矛盾，已改为 base-inclusive；任何按 R1 实现都会让旧值失败。

### A 组 — 合成（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `compose({}, {POW:0,SPD:0,RES:0,VIT:0})` → `flat` 恰为 base 12/10/8/10/10、`PEN_permille 0` | 字面量 |
| **AC2** | `compose({weapon:{POW:24}})` → `flat.POW === 36`（base 12 + 装备 24，C-2 后 `flat` 含 base） | 字面量 |
| **AC3** | 三件各 `{POW:24}` → `flat.POW === 84`（base 12 + 72） | 上界 |
| **AC4** | `compose({weapon:{PEN:960}})` → `PEN_permille === 900` | 钳制 |
| **AC5** | 两件各 `{PEN:500}` → `PEN_permille === 900` | **累加后钳**，不是逐次钳 |
| **AC6** | 武器 `{POW:12,SPD:8,PEN:320}` + 护甲 `{RES:16,VIT:8}` + 饰品 `{HP:24}` → `flat = {24,18,24,18,34}`（base `{12,10,8,10,10}` + 装备 `{12,8,16,8,24}`，C-2 后 `flat` 含 base）、`PEN 320` | 字面量 |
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

## Open Questions

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| **OQ1** | **系统 12 的加点如何进入 Boss 检验？** 概念第 555 行说每级 1 点、可花点数 19/29/39，而本系统的 `submittedBuild.block` 只含装备。系统 15 组装时要读系统 12 的分配结果——那个形状现在没人定义 | 系统 15 的输入契约 | 系统 12 设计时 |
| **OQ2** | **系统 14 的姿态如何进入 Boss 检验？** 同上，姿态是第三个参数 | 系统 15 的输入契约 | 系统 14 设计时 |
| **OQ3** | **`submittedAt` 的秒级精度够不够？** 返程摘要（系统 21）要显示「上次提交后 N 小时」，诊断（17）可能要说「你交的时候是昨天」。若需要更细，形状要改——**这在有存档后就贵了** | `SubmittedSnapshot` 的形状 | 系统 17/21 设计时 |
| **OQ4** | **`parse` 能否校验「`equipped` 的物品还在 `bag` 里」？** 不能（E2），但若系统 19 把背包与已穿合并成一个可校验的结构，这条就能守住 | E2 的防线归属 | 系统 19 设计时 |
| **OQ5** | **Alpha 的 `pct` 引入时，是否要重跑系统 3 的预算证明？** 百分比词条会改变 `B = 24` 的语义（24 点变成 24 点的基准，再乘 `1+Σpct`） | Alpha 的系统 3/5 修订 | Alpha |

**不构成 open question 的三件事**（已定，写下来防止被当成待决）：

- **两根快照，`submittedBuild` 冻结值** —— R2，已锁定。
- **空部位合法、贡献 0** —— R5，已锁定。
- **禁止跨部位重复** —— R4，已锁定。

> **OQ1 与 OQ2 是同一个问题**：本系统的输出只是 Boss 检验三个输入中的一个。另外两个（加点、姿态）的形状还没人定义，而系统 15 必须同时拿到三者。这不会让本 GDD 作废，但**它意味着「`submittedBuild` 是完整的提交答案」这个说法只在装备维度成立**——完整的提交快照要等 12 与 14 落笔后由系统 15 定义。
