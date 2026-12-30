
<!-- ========== attribute-points-and-respec.md ========== -->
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

## Open Questions

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| **OQ1** | **`POINT_VALUE = 2` 是由用户裁定，还是可由系统 4 的穷举推翻？** band 2 因此达 172 总属性点，超出验证过的 161。若 Stage A 显示三面墙在 172 上不再互逆（或「堆一个属性」能过墙），这个 2 必须降回 1。 | 后期等级是否压过配装 | Stage A（需重跑系统 4 的穷举） |
| **OQ2** | **不设单属性上限的代价有多大？** 19 点全投 POW 让伤害相对基值涨 5–10 倍（视敌人护甲），其余三属性形同虚设。用户裁定不设上限，但系统 5 F6 的「五个可辨选择轴」需要一个下限保护。 | 极端分配是否退化成一个轴 | Stage A；或由系统 5 的边际价值论证回答 |
| **OQ3** | **`points × POINT_VALUE` 由谁加进 `Σflat`，会不会被加两次？** 系统 5 的 `Σflat` 已定义含「升级点」，而系统 8 的 X1 已定由 8 输出 `Σflat`。若 8 加一次、5 再加一次，`POINT_VALUE` 实际变成 4。这是**双乘风险**，不是调参。 | F1 是否被重复计入 | 系统 8 复审时确认 |
| **OQ4** | **守恒式等号校验的归属：本系统还是系统 8？** 本系统不拥有片，无法在 `parse` 里校验；系统 8 拥有 `equip` 片但不知道 `unspentPoints`。二者都不完整。需要一个跨片校验点。 | E4 的拒绝能否真正落地 | 系统 8 复审或信封扩展时 |
| **OQ5** | **`POINT_VALUE` 是否该按 band 递减？** 若 band 2 的 78 点过强，可改为 2/1.5/1（但点数必须是整数，会变成 2/2/1 这种台阶）。 | 后期强度的曲线形状 | Stage A |

**不构成 open question 的三件事**（已定）：

- **每点 +2** —— 用户裁定 2026-12-04（OQ1 记录其未验证性，但不改裁定）。
- **respec 全部退回** —— 用户裁定 2026-12-04。
- **不设单属性上限** —— 用户裁定 2026-12-04（OQ2 记录其代价）。

> **OQ4 是一个结构性问题，不是调参。** 守恒式跨两个片，而两个片的 `parse` 都只看得到自己那一半。若没有一个能同时读到 `levels.unspentPoints` 与 `equip.submittedBuild.points` 的校验点，E4 的拒绝就**无处执行**——那意味着本系统最重要的不变量实际上无人把关。这不该被当作「以后再说」。



<!-- ========== attributes-and-derived-stats.md ========== -->
## Summary

`attributes-and-derived-stats` 是五个原始属性（力 POW / 速 SPD / 韧 RES / 体 VIT / 生命 HP）与它们派生出的战斗数值之间的**唯一换算处**。它不持有装备、不结算战斗、不做 Boss 判定——它只回答一个问题：**给定五个数字，伤害、攻速、护甲减伤、最大生命、减控各是多少。**

它是索引里五个零依赖系统之一，也是**唯一同时被攻击侧和防御侧消费的系统**：系统 6（战斗结算）读它算伤害与挨打次数，系统 8（配装）写它，系统 15（Boss 检验）用它构造墙。三个系统读同一份派生值，所以这里定错一个系数，三条路径一起错。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: None (zero upstream)

## Detailed Design

### Core Rules

**R1 — 五个原始属性，无第六个。**
`POW`（力）、`SPD`（速）、`RES`（韧）、`VIT`（体）、`HP`（生命）。五者都是整数，最小值 1。破甲（`PEN`）**不是属性**，是装备词条（系统 3 的词条池），按百分比生效。

> **2026-11-27 改版：从四属性扩到五属性。** 原设计里韧（RES）与体（VIT）在 `EHP = 10×(VIT+RES)` 上**完全等价**（见 F3 的「改版删除了 `DR = RES/(VIT+RES)`」说明），"四属性"实际塌缩成三个，Pillar 4 的「各有失效情境」不成立。改版给两轴各一条独立通道，并拆出一个独立的生命轴：
>
> | 属性 | 职责 | 公式 |
> |---|---|---|
> | 力 POW | 每击伤害 | R2 |
> | 速 SPD | 攻击间隔 | R3 |
> | **韧 RES** | **缩短被控制时间** | R11 |
> | **体 VIT** | **提供护甲** | R5 |
> | **生命 HP** | **提供最大生命** | R6 |
>
> 三条防御通道互不塌缩：存活时间 `= 生命×10 / (怪物攻击 × (1 − 减伤(护甲)))`——生命是分子（线性），护甲是分母（非线性递减），二者不可互换（见 Formulas F3 的验证）。

**R2 — 力的唯一职责是每击伤害基底。**
`POW` 决定 `POW − 敌人护甲 × (1 − PEN)`。**没有任何其他属性进入这条式子。** 特别是：`SPD` 不出现在伤害里，`VIT`/`RES`/`HP` 不提供任何攻击加成。

**R3 — 速的唯一职责是攻击间隔。**
`SPD` 决定 `atkPeriodMs`。它**不进伤害式子**。这意味着同一场战斗里，力改变"每刀多痛"，速改变"多久一刀"，两者独立。

**R4 — 伤害 = max(1, POW − 有效护甲)。**
```
effArmor = floor(enemyArmor × (1 − clamp(PEN, 0, 0.90)))
damage   = max(1, POW − effArmor)
```
地板 1 保证任何攻击至少造成 1 点伤害——**没有"完全免疫"**。这是 Pillar 1「不死，只退」在战斗数学上的落地：再厚的甲也会被磨死，只是很慢。`floor` 让 `effArmor` 与 `damage` 恒为整数（R9），`PEN` 的 `[0, 0.90]` 钳制是 AC5 的防线。

**R5 — 体提供护甲，护甲给渐近减伤，永不到达 100%。**
```
armor  = VIT × ARMOR_PER_VIT            (默认 ARMOR_PER_VIT = 1)
effArmor = max(0, armor × (1 − incomingPEN))
DR     = min(ARMOR_CAP, effArmor / (effArmor + ARMOR_K))   (默认 K=50, CAP=0.75)
```

减伤对护甲是**递减**的：每多一点护甲，绝对减伤增量变小，但永不为零直到封顶。`ARMOR_CAP = 0.75` 是硬封顶——**护甲再高也只减伤 75%，永不到达 100%**，所以不存在"护甲堆到等于怪物攻击就无敌"的悬崖（这是 Pillar 1「不死，只退」在防御侧的落地，也是本改版相对"纯减法护甲"的核心修正）。

> **为什么不用「受伤 = 怪物攻击 − 护甲」的纯减法。** 纯减法在 `护甲 ≥ 怪物攻击` 时受伤归零 = **完全免疫**，与 Pillar 1 直接冲突；且同一个护甲值对弱怪是神（50% 减伤）、对强怪是废（1.7%），价值随敌人波动 8 倍。递减百分比 + 封顶让护甲对任何敌人都有效、都永不到顶，同时保留了「护甲越高收益越小」的自然成长曲线。

**`incomingPEN`（来袭破甲）是本改版新增的敌人字段。** 它让「Boss 的破甲穿透了你的防御」从空话变成真机制：Boss 破甲 75% 让护甲 100 只剩 25 有效，减伤从 67% 掉到 33%。**该字段由系统 4（楼层定义）提供**，见 §Dependencies。

**R6 — 生命的职责是最大生命。**
```
maxHp = HP × HP_PER_POINT              (默认 HP_PER_POINT = 10)
```
**本改版删除了每秒回复（`regenPerS`）。** 原设计里体同时给生命和回复，导致体在长战永远强于韧；改版把回复整条通道拿掉，防御三轴（减控 / 护甲 / 生命）各司其职、互不重叠。band 3 的腐蚀随之改为「削护甲」而非「削回复」（见 §Cross-References 与概念文档）。

**R7 — 百分比词条加算叠加。**
```
total = (base + Σflat) × (1 + Σpct)
```
其中 `Σpct` 是所有百分比词条之和，**不相乘**。10 条 +5% = +50%，第 11 条仍然只 +5%。这是 Pillar 4 不被"稀有度跑步机"吞掉的数学前提。

**R8 — 加算在派生之前。**
`Σflat` 与 `Σpct` 先合并成最终原始属性，**再**进入 R2/R3/R5/R6/R11 的派生。也就是说 `POW` 是一个已经算好的整数，派生只读它。这保证"总属性"是唯一可以直接比较的东西。

**R9 — 全整数运算，唯一浮点是展示层。**
`maxHp`、`atkPeriodMs`、`POW`、`armor`、`HP` 全部整数。`DR`、`减控` 是分数——**在内部以有理数（分子/分母）或定点整数保存**，只在 UI 上格式化成百分比。`effArmor = armor × (1 − incomingPEN)` 会产生小数（如 armor 3、PEN 8% → 2.76），**必须在进入 `DR` 前一次性 `floor` 成整数**（与 F5 的"floor 只做一次"规则同构），否则 R9 的整数承诺不成立、且 C-5 的往返逐位一致无法保证。理由：C-3 要求离线重放逐位一致，浮点累积会让 8 小时离线与 8 小时在线结果不同。

**R10 — 本系统不读任何外部状态。**
纯函数：入参是五个整数（+ 敌人护甲、来袭护甲对应破甲），出参是派生值。无 RNG、无时钟、无装备数组、无 DOM。系统 8 负责把装备合成这五个整数；系统 4 负责提供敌人护甲与来袭破甲、以及控制敌人的定义（决定 `RES` 是否有可减的控制）；系统 3 负责决定破甲词条何时出现。

**R11 — 韧缩短被控制时间，永不完全免控。**
```
ccReduction = min(CC_CAP, RES / (RES + CC_K))        (默认 K=40, CAP=0.80)
stunMs_effective = ceil(stunMs_base × (1 − ccReduction))    ← 或等价的整数安全式（见 F7）
```
减控对韧是**递减**的，封顶 `CC_CAP = 0.80`：韧再高也至少承受 20% 的控制时长，所以控场永远有威胁、不会被完全免疫。眩晕时长以**整数毫秒**计算（`ceil`），与 F2 攻击间隔同构，保证 C-3 的离线/在线逐位一致。

> **`ccReduction` 必须先被 `CC_CAP` 截断，`stunMs_effective` 才会守住 20% 地板。** 若实现图省事写成 `ceil(stunMs_base × CC_K / (RES + CC_K))`（跳过 `CC_CAP`），在 `RES > 160` 时它会给出 500ms 而非 600ms 地板——**违反"永不完全免控"**。F7 给了正确的整数安全式。

> **韧的成立前提是"有控制"。** 若系统 4/10 不定义会眩晕的敌人，`RES` 就是死属性。这是本改版最大的**待验证风险**，已记入 §Open Questions，并作为 §Dependencies 对系统 4 的硬义务。

### States and Transitions

本系统**无状态**——它是纯函数，不存在"当前处于哪个状态"。

唯一需要描述的"状态"是**属性值的来源组合**，它决定玩家看到的是哪一套派生值：

| 场景 | `POW/SPD/RES/VIT/HP` 来自 | 派生值被谁消费 |
|---|---|---|
| 玩家自身的有效配装 | 基础值 + 升级点（系统 12）+ 装备（系统 8） | 系统 6 算玩家输出与挨打；系统 15 构造墙 |
| 装备预览/比较 | 同上，但换入候选装备 | UI 比较列（系统 25） |
| 敌人 | **不适用**——敌人不用这五个属性 | 系统 4 直接给 `armor`/`hp`/`damage`/`period`/`incomingPEN`/`stun` |
| Boss | **不适用**——同上，但多一个 `requiresAxis` 声明 | 系统 15 |
| 随从 | 独立的一组，由系统 14 决定是否共享 | 系统 6 |

> **这张表不是"状态机"，是一份消费约定。** 敌人与 Boss 刻意**不用**这套属性，因为 Pillar 5 要求墙是构造性的：如果 Boss 也有 STR/VIT，调 Boss 的数值就能让玩家过关，"未改配装 5/5 必败"就不再成立。这条边界写在 §Dependencies。
>
> **敌人不用五属性，但敌人的 `incomingPEN` 与 `stun` 会通过本系统的 R5/R11 影响玩家**——那是"敌人参数进入公式的位置"，不是"敌人拥有属性"，两者不是一回事。

### Interactions with Other Systems

**上游：无。** 本系统零依赖，是索引里五个零依赖系统之一。

**下游消费（数据流方向：本系统 → 他们）**：

| 系统 | 它读什么 | 它不能做什么 |
|---|---|---|
| **6 combat-resolution** | `damage`、`atkPeriodMs`、`maxHp`、`DR`（护甲减伤）、`ccReduction`（减控）；敌人的 `armor/hp/damage/period/incomingPEN/stun` | **不得自己乘任何系数**。战斗里出现的每一个数字都必须能追到本系统的某一项 |
| **8 equipment-and-statblock** | 不读派生值，**写**五个原始属性 | 不得把装备加成直接加在派生值上（如"直接 +5 伤害"），只能加原始属性 |
| **15 boss-build-check** | 用派生值构造墙的检验条件 | 不得引入本系统之外的第六种属性 |
| **17 failure-diagnosis** | 从 15 的 evidence 里读失败的轴 | 不得自己重算属性判断"你死于什么" |
| **18 offline-simulation** | 以 1 秒 tick 重放同一批纯函数 | 不得用速率公式跳过本系统（那就是 `elapsed × rate` 的老路） |
| **25 vue-panels**（Stage B） | 全部五个派生值，用于比较列 | 不得在 UI 里做自己的减伤或 DPS 算式 |

**破甲（PEN）的归属**：我方打怪用的 `PEN` 由系统 3（物品与词条）生成，本系统只规定它在 R4 里的位置。系统 3 必须保证破甲是**百分比、加算叠加、上限 < 100%**，否则 `effArmor` 会变负。**敌方的 `incomingPEN`**（打我方的破甲）由系统 4 提供，本系统只规定它在 R5 里的位置。

## Formulas

### F1 — 每击伤害（含护甲与破甲）

The per-hit damage formula is defined as:

`damage = max(1, POW − floor(enemyArmor × (1 − clamp(PEN, 0, PEN_CAP))))`

其中 `PEN_CAP = 0.90`（见 §Tuning Knobs）。`PEN` 先钳到 `[0, 0.90]` 再参与运算——这条钳制是 AC5 的核心（未钳时 `PEN=1.0` 与 `PEN=2.0` 会给出不同结果）。`floor` 只作用在 `enemyArmor × (1 − PEN)` 上，保证 `damage` 恒为整数（R9 / C-3）。

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `POW` | int | 1–200 | calculated（基础 + 加点 + 装备，见 F5） | 玩家当前力值 |
| `enemyArmor` | int | 0–60 | data file（`FloorDefinition` 的怪行） | 该敌人的护甲值 |
| `PEN` | rational | 0.00–0.90 | calculated（装备破甲词条之和，加算） | 破甲百分比 |
| `damage` | int | 1–200 | calculated | 每击造成的伤害 |

**Output Range:** 1 到 `POW`。`PEN=0` 且 `enemyArmor=0` 时取上界；`POW ≤ enemyArmor×(1−PEN)` 时取下界 1。

**Example:** `POW 12`、`enemyArmor 4`、`PEN 0` → `max(1, 12 − floor(4)) = 8`。同一目标换上 `PEN 50%` 的装备 → `max(1, 12 − floor(4×0.5)) = max(1, 12 − 2) = 10`，**伤害 +25%**。

> **为什么破甲用「护甲 ×(1−PEN)」而不是「伤害 ×(1+PEN)」。** 后者会让破甲对**无甲目标**也有效，于是它是一个无条件的乘数——那是"更大的数字"，不是形状。前者在 `enemyArmor=0` 时**精确地零收益**（实测：护甲 0 时破甲 0% 与 90% 的 TTK 完全相同）。这条性质是破甲作为 Pillar 4 情境性词条成立的全部依据。

**破甲的情境价值（实测，`POW 12 / SPD 10`，400 HP 目标）：**

| 敌人护甲 | 破甲 0% | 破甲 50% | 收益 |
|---|---|---|---|
| **0** | 34,000 ms | 34,000 ms | **0.0%** ← 完全死值 |
| 2 | 40,000 ms | 37,000 ms | 7.5% |
| 6 | 67,000 ms | 45,000 ms | 32.8% |
| 12 | 400,000 ms | 67,000 ms | **83.2%** |

### F2 — 攻击间隔

The attack period formula is defined as:

`atkPeriodMs = clamp(ceil(10000 / SPD), 200, 2000)`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `SPD` | int | 1–200 | calculated（见 F5） | 玩家当前速值 |
| `atkPeriodMs` | int | 200–2000 | calculated | 两次攻击之间的毫秒数，恒为整数 |

**Output Range:** 200 ms（`SPD ≥ 50`，每秒 5 刀，上限）到 2000 ms（`SPD ≤ 5`，每秒 0.5 刀，下限）。

**Example:** `SPD 10` → `ceil(10000/10) = 1000 ms` = 1.00 刀/秒。`SPD 12` → `834 ms` = 1.20 刀/秒。

> **为什么是 `10000/SPD` 而不是 `1000/SPD` 秒。** 整数毫秒让「10 秒内打了几刀」是一个整数计数，不需要浮点累加。系统 18 用 1 秒 tick 重放时，累积毫秒是精确整数运算——这是 C-3（离线/在线一致）的直接要求。`SPD=10` 给出 1000 ms，让基准值 10 对应"每秒一刀"这个直觉锚点。

**为什么上下限是 200 / 2000：**
- **200 ms 上限**：`SPD 50` 之后每 1 点速只缩短不到 4 ms，收益趋零。不设上限则速 在后期变成"无限 DPS"，且 60 fps 下单帧内多刀会让动画失去意义。
- **2000 ms 下限**：防止 `SPD=1` 时 `10000/1 = 10000 ms`（10 秒一刀），让极端配装不至于完全不可玩。

> **`ceil` 的副作用与它是故意的。** `SPD 23` → 435 ms 而非 434.78——取整让速 在高值区间出现"1 点换 0 ms"的阶梯。这是可接受的（比浮点累积便宜得多），但它意味着**速 的边际收益不是光滑的**，调参时必须按整数点测量而非按公式微分。记入 §Edge Cases。

### F3 — 护甲减伤与有效生命（含来袭破甲）

The damage reduction formula is defined as:

```
armor    = VIT × ARMOR_PER_VIT                 (默认 1)
effArmor = max(0, floor(armor × (1 − incomingPEN)))
DR       = min(ARMOR_CAP, effArmor / (effArmor + ARMOR_K))   (默认 K=50, CAP=0.75)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `VIT` | int | 1–200 | calculated（见 F5） | 玩家当前体值 |
| `ARMOR_PER_VIT` | int | 1 | constant | 每点体提供的护甲 |
| `armor` | int | 1–200 | calculated | 玩家护甲值 |
| `incomingPEN` | rational | 0.00–0.90 | data file（系统 4 的怪行） | 敌方破甲百分比 |
| `effArmor` | int | 0–200 | calculated | 破甲后的有效护甲（**先 floor，保证整数**，见 R9） |
| `ARMOR_K` | int | 50 | constant | 递减曲线的半衰常数 |
| `ARMOR_CAP` | rational | 0.75 | constant | 减伤硬封顶 |
| `DR` | rational | [0, 0.75] | calculated | 减伤比例，**永不超过 75%** |

**Output Range:** `[0, 0.75]`。`effArmor=0` → 0%；`effArmor=50` → 50%；`effArmor=150` → 75%（封顶）。**数学上永不到达 100%**，所以不存在"护甲堆到等于怪物攻击就无敌"的退化解。

**Example:** `VIT 10` → `armor 10`；`incomingPEN 0` → `effArmor 10` → `DR = 10/60 = 16.7%`。同一玩家遇破甲 50% 的 Boss → `effArmor 5` → `DR = 5/55 = 9.1%`。

**由此得到的有效生命：**

`EHP = maxHp / (1 − DR) = (HP × HP_PER_POINT) / (1 − DR)`

> **为什么护甲用递减百分比而非纯减法。**
>
> 纯减法 `受伤 = 怪物攻击 − 护甲` 会在 `护甲 ≥ 怪物攻击` 时受伤归零——**完全免疫**，与 Pillar 1「不死，只退」直接冲突（实测：生命100、怪攻20，护甲19 能扛 100 击、护甲20 变 ∞）。且同一个护甲值对弱怪是神、对强怪是废，价值随敌人波动 8 倍。
>
> 递减百分比 + 封顶让护甲对任何敌人都有效、且永不到顶：护甲 100 → 67%，护甲 150 → 75%，再高也只到 75%。「护甲越高收益越小」的自然曲线保留了，但不再有悬崖。
>
> **改版删除了原 F3 的 `DR = RES/(VIT+RES)`。** 那个式子让 `EHP = 10×(VIT+RES)`，韧与体只取决于和、**完全等价**（原文件的致命缺陷）。现在韧走减控（F7/R11）、体走护甲（F3）、生命走血量（F4），三条独立通道互不塌缩。

### F4 — 最大生命

The vitals formula is defined as:

`maxHp = HP × HP_PER_POINT`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `HP` | int | 1–200 | calculated（见 F5） | 玩家当前生命值属性 |
| `HP_PER_POINT` | int | 10 | constant | 每点生命提供的最大生命 |
| `maxHp` | int | 10–2000 | calculated | 最大生命 |

**Output Range:** 见上表。

**Example:** `HP 10` → `maxHp 100`。`HP 30` → `maxHp 300`。

> **本改版删除了每秒回复（`regenPerS`）。** 原设计里体同时给生命和回复，导致体在长战永远强于韧、且 band 3 腐蚀（回复减半）专门惩罚体——这条塌缩正是改版要修的。现在生命只给血条，单位时间内的生存就看「血条 ÷ 每击受伤」；「回血快」这条捷径没有了，防御决策回到「我该堆护甲还是堆血」。


### F5 — 属性合成（含百分比加算）

The attribute composition formula is defined as:

`attr = max(1, floor((base + Σflat) × (1 + Σpct)))`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `base` | int | 8–30 | data file（初始属性表） | 该属性的基础值 |
| `Σflat` | int | 0–200 | calculated（升级点 + 装备平加词条） | 所有平加之和（**≥ 0**：本作不做负词条，见 §Edge Cases） |
| `Σpct` | rational | 0–3.0 | calculated（装备百分比词条之和，**加算**） | 所有百分比之和（**≥ 0**：百分比词条 Alpha 才引入，见 §Edge Cases） |
| `attr` | int | 1–200 | calculated | 最终属性值，进入 F1–F4/F7 |

**Output Range:** 1 到约 200（在 MVP 数值范围内）。`max(1, ...)` 保证属性永不为 0 或负（否则 F2 除零、F3 的 `VIT+` 派生无意义）。**实现必须再加一道上钳 `min(200, ...)`**——`max(1, floor((base+Σflat)×(1+Σpct)))` 本身没有上界（理论最大 `(30+200)×4=920`），钳到 200 才能守住 R9 与 F1/F2 声明的 1–200。MVP 内 `Σpct=0`，实际上界为 `30+200=230`，仍略超 200，所以上钳是必要的而非装饰。

**Example:** 基础力 `12`、装备 `+3 力`、10 条 `+5% 力` → `floor((12+3) × (1+0.50)) = floor(22.5) = 22`。

> **加算 vs 乘算：同一组词条的差距。** 上例加算得 22。若乘算（`1.05^10`）则得 `floor(15 × 1.629) = 24`。差距随词条数指数拉开：20 条 +5% 时加算 `15×2.0=30`、乘算 `15×2.65=39`。**乘算会让"多穿词条"本身成为强度来源**，稀有度越高的装备自动越强——那正是 Pillar 4 拒绝的"统一更大"。

**`floor` 而非 `round`**：向下取整让玩家不会因为"差 0.4 点"而白高兴。且它让 `Σpct` 的效果在整数边界上可预测（`+5%` 在 `POW 20` 时精确给出 +1，在 `POW 19` 时给 0）。

### F6 — 五个属性的边际价值（互不塌缩的证明）

这是本系统成立的**验收式**——若某些属性可互相替代，Pillar 4 在数学上就失败了。

| 投入 1 点 | 主要增益 | 作用于 |
|---|---|---|
| **力 POW** | 每击伤害 `+1`（→ DPS ∝ `+1/period`） | 攻击侧 |
| **速 SPD** | 攻击周期变短（DPS ∝ `POW × Δ(1/period)`） | 攻击侧 |
| **韧 RES** | 减控 `+Δcc`（缩短被控时长） | 防御·减控 |
| **体 VIT** | 护甲 `+ARMOR_PER_VIT` → 减伤 `+ΔDR` | 防御·护甲 |
| **生命 HP** | 最大生命 `+HP_PER_POINT` | 防御·血量 |

**边际增量的量级（基础 `POW12/SPD10/RES8/VIT10/HP10`，各 +1，参考敌人 攻20/护甲4）：**

```
+1 力:   每击伤害 8 → 9               (存活/输出曲线随怪护甲移动)
+1 速:   攻击间隔 1000 → 910 ms
+1 韧:   减控 16.7% → 18.4%           (对 3 秒眩晕：2500 → 2449 ms)
+1 体:   护甲 10 → 11，减伤 16.7% → 18.0%（存活时间 +1.67%）
+1 生命: 最大生命 100 → 110（存活时间 +10%）
```

**三条防御轴互不塌缩的证明：**

存活时间 `T = maxHp / (怪物攻击 × (1 − DR))`。

- **生命是分子**（线性：`+10 HP` → `+10%` 血条 → `+10%` 存活时间，与护甲无关）。
- **护甲在分母的非线性处**（`DR = A/(A+50)`：护甲 10→11 只把减伤从 16.7% 抬到 18.0%，**存活时间仅 +1.67%**；护甲 100→110 也只 +6.67%）。
- **减控是独立的时间轴**（只影响被控期间，不影响挨打间隔的生存）。

三者不能互换：把「+1 体」和「+1 生命」对调，存活时间不同；把「+1 韧」换成任何别的点，被控时长不变。**这就是改版前缺的东西**——改版前 `EHP=10×(VIT+RES)`，韧与体任何组合只要和相同就完全等价。

**攻击侧与防御侧不宣称"数值相等"**（那是单位错误：DPS 与 EHP 不可比）。本系统只保证：**每条轴对其面对的情境是有效且唯一的**，具体权重由 Stage A 的敌人分布校准。原文件那句「每点 +10 EHP 或 +1 DPS」已删——它把不可比的单位并列，是错的。

> **已知的感知风险（诚实记录）**：韧（减控）的高度依赖系统 4 是否定义控制敌人。若 band 1 没有会眩晕的怪，韧在前 5 层就是死点——这与原 OQ2 同性质，已记入 §Open Questions，必须由 Stage A 实测。

### F7 — 减控（韧的唯一职责）

The crowd-control reduction formula is defined as:

```
ccReduction  = min(CC_CAP, RES / (RES + CC_K))              (默认 K=40, CAP=0.80)
stunMs_eff   = ceil(stunMs_base × (1 − ccReduction))         ← 展示/参考式

实现用整数安全式（与之等价，且守住封顶）：
CC_CAP_PCT   = 80                                            (整数百分比 = CC_CAP×100)
stunMs_eff   = max( ceil(stunMs_base × (100 − CC_CAP_PCT) / 100),
                    ceil(stunMs_base × CC_K / (RES + CC_K)) )
```

> **为什么必须带 `max(...)`、不能只写 `ceil(stunMs_base × CC_K / (RES + CC_K))`。** 后者在 `RES > 160`（封顶生效后）会继续下降：`RES 200` 给 500ms、`RES 400` 给 273ms——**击穿 20% 地板、违反"永不完全免控"**。`max` 的第一项就是地板 `stunMs_base × (1 − CC_CAP)`，用整数 `×20/100` 算，避开 `1 − 0.8 = 0.1999...` 的浮点残差。`ccReduction` 仅用于展示（"减控 33%"）。

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `RES` | int | 1–200 | calculated（见 F5） | 玩家当前韧值 |
| `CC_K` | int | 40 | constant | 递减曲线的半衰常数 |
| `CC_CAP` | rational | 0.80 | constant | 减控硬封顶 |
| `stunMs_base` | int | — | data file（系统 4 的怪行） | 敌方控制的原始时长（整数毫秒） |
| `ccReduction` | rational | [0, 0.80] | calculated | 减控比例 |
| `stunMs_eff` | int | — | calculated | 实际被控时长（整数毫秒） |

**Output Range:** `ccReduction ∈ [0, 0.80]`，`stunMs_eff ≥ 20% × stunMs_base`。**韧永不完全免控**，所以控场始终是威胁。

**Example:** 3 秒眩晕（`stunMs_base=3000`）、`RES 20` → `ccReduction = 20/60 = 33%` → `stunMs_eff = 2000 ms`。`RES 80` → 67% → 1000 ms。`RES 160` → 80%（封顶）→ 600 ms。

> **整数毫秒的理由与 F2 相同**：C-3 要求离线与在线逐位一致，眩晕时长若用浮点秒会累积误差。`ceil` 让结果恒为整数。
> **韧的成立前提是"有控制"。** 若系统 4/10 不定义会眩晕的敌人，`RES` 就是死属性——这是本改版最大的待验证风险，见 §Dependencies 与 §Open Questions。

## Dependencies

**上游：无。** 本系统零依赖，是索引里五个零依赖系统之一（其余四个：1 状态信封、2 计数器 RNG、4 楼层定义、3 物品词条）。它的五个输入全部来自数据文件或本系统自己的常量，没有任何一个需要先读另一个系统的输出。

> **零上游是刻意的，不是巧合。** 属性系统若依赖任何系统（例如"依赖装备才能算出属性"），它就无法在 Stage A 的纯规则原型里独立测试，也无法成为系统 6 的稳定地基。系统 8 负责把装备合成五个整数，**那是一个调用方，不是依赖**：本系统可以被调用 100 次、每次用不同的五个数字，它不知道也没必要知道这些数字从哪来。

**下游（本系统 → 他们）：**

| 系统 | 关系的硬/软 | 数据接口 |
|---|---|---|
| **6 combat-resolution** | **硬** — 没有派生值就没有战斗 | 入：`damage(POW, enemyArmor, PEN)`、`atkPeriodMs(SPD)`、`maxHp(HP)`、`DR(VIT, incomingPEN)`、`ccReduction(RES)` 与 `stunMs_eff(RES, stunMs_base)`。出：无（6 消费完就结束） |
| **8 equipment-and-statblock** | **硬** — 8 必须产出本系统能吃的五个整数 | 出：`{POW, SPD, RES, VIT, HP}` 五个整数 + `PEN` 一个有理数。8 **不得**输出派生值 |
| **15 boss-build-check** | **硬** — 墙的构造条件由派生值定义 | 入：玩家的一整套派生值 + Boss 的 `{armor, hp, damage, period, incomingPEN, stun, requiresAxis}` |
| **17 failure-diagnosis** | 软 — 17 读 15 的 evidence，不直接读本系统 | 间接：17 的"失败的轴"必须能映射回五属性之一 |
| **18 offline-simulation** | **硬** — C-3 要求它重放本系统 | 入：同样的纯函数，1 秒 tick。**18 不得自己实现属性数学** |
| **25 vue-panels**（Stage B） | 软 — UI 只展示不计算 | 入：五个派生值 + 五个原始值 |

**反向义务（本系统要求他们做的）：**

- **系统 3（物品词条）必须保证**：破甲是百分比且加算上限 0.90；百分比词条加算不相乘；百分比以整数千分比存储；同一属性上不同时出现正负百分比词条；词条池包含五属性（含 `HP`）。
- **系统 4（楼层定义）必须保证**：
  - 每层敌人的 `armor ≥ 0`，且护甲落在 §Tuning Knobs 的安全表内（否则最优解退化为"速归零"）。
  - 提供 `incomingPEN ∈ [0, 0.90]`（打我方的破甲）——这是「Boss 破甲穿透防御」诊断成立的硬前提。
  - **每个 band（至少 band 2–3）至少定义一个会眩晕的敌人**，并提供其 `stunMs_base`——这是韧（减控）不以死属性存在的硬前提。**缺失则韧在该 band 无意义。**
- **系统 6（战斗结算）必须保证**：设置战斗时长上限，或让 Boss 有递增伤害。否则高防配装可能在低 DPS 下永不落败（见 §Edge Cases）。
- **系统 14（随从）必须保证**：随从的属性独立计算，不继承玩家的 `Σpct`。

**本系统明确不做的事：**

- 不生成装备、不决定词条池（→ 3）
- 不合成 `StatBlock`（→ 8）
- 不结算战斗、不判断胜负、不产生控制效果（→ 6、4）
- 不存盘（→ 1 的 `equip` 片由 8 写）
- 不读时钟、不用随机数

**双向一致性待办：** 系统 6、8、15、17、18 的 GDD 落笔时，必须在各自的 Dependencies 里回指本系统，并复述上表的接口。若任何一方引入本系统之外的第六个原始属性，或改变 `incomingPEN`/`stun` 的归属，必须回到这里改 F1–F7 并重跑 F6 的互不塌缩证明。

## Tuning Knobs

每个值都是**初始值，待 Stage A 实测校准**，不是结论。标注 `data file` 的必须外置到配置，标注 `constant` 的是刻意例外（改动需要重跑本 GDD 的 F6 互不塌缩证明）。

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `BASE_POW` | 12 | data file | 8–16 | 开局偏攻，防御轴的相对价值下降 | 开局打不动有甲怪 |
| `BASE_SPD` | 10 | data file | 8–16 | 开局 DPS 偏高，力 的价值被速 掩盖 | 开局节奏拖沓，1 秒以上一刀 |
| `BASE_RES` | 8 | data file | 6–16 | 开局减控强，控制敌人显得无用 | 开局被控到死，band 1 就卡 |
| `BASE_VIT` | 10 | data file | 8–16 | 开局护甲高，减伤起步快 | 开局护甲低，被秒风险 |
| `BASE_HP` | 10 | data file | 6–16 | 开局血厚，战斗时长拉长 | 开局一刀被秒，Pillar 1 受威胁 |
| `HP_PER_POINT` | 10 | constant | 8–12 | 生命单点价值过高（生命支配护甲） | 血条太短，护甲相对过强 |
| `ARMOR_PER_VIT` | 1 | constant | 1–2 | 体单点护甲过高，减伤起步太快 | 体太弱，生命与护甲失衡 |
| `ARMOR_K` | 50 | constant | 30–80 | 减伤曲线更陡，护甲前几点收益更高 | 减伤更平，需更多护甲才见效 |
| `ARMOR_CAP` | 0.75 | constant | 0.60–0.90 | 接近 1 时护甲接近无敌，Pillar 1 受威胁 | 高护甲不够看，后期堆护甲无意义 |
| `CC_K` | 40 | constant | 25–60 | 减控曲线更陡，韧前几点收益更高 | 减控更平，需更多韧才见效 |
| `CC_CAP` | 0.80 | constant | 0.60–0.90 | 接近 1 时韧接近免控，控场失去威胁 | 减控不够看，堆韧无意义 |
| `ATK_RATE_BASE` | 10000 | constant | 固定 | — | — |
| `ATK_PERIOD_MIN` | 200 ms | data file | 150–400 | 速 上限更高，60 fps 下可能一帧多刀 | 速 太早到顶，后期收益归零 |
| `ATK_PERIOD_MAX` | 2000 ms | data file | 1500–3000 | 极端低配装完全不可玩 | 低配装仍有节奏，速度下限失去保护意义 |
| `PEN_CAP` | 0.90 | constant | 0.80–0.95 | 接近 1.0 时我方护甲穿透过强，系统 4 的护甲设计变成装饰 | 破甲在高甲场景不够力，退化到"只能堆力" |
| `PCT_STORAGE_SCALE` | 1000 | constant | 固定 | — | — |

### 旋钮之间的相互作用（改一个会让另一个失效）

1. **`ARMOR_K` 与 `ARMOR_CAP` 共同定义护甲曲线**。`K` 决定"多快接近封顶"，`CAP` 决定"封顶多高"。二者一起调，不要单独动——单独降 `K` 会让护甲过早撞封顶（等于变相降低上限）。

2. **`HP_PER_POINT` 与 `ARMOR_PER_VIT` 互相牵制生命/护甲的平衡**。存活 `= maxHp/(atk×(1−DR))`：生命走分子、护甲走分母。把 `HP_PER_POINT` 调高会让生命支配护甲、反之亦然。**改一个必须重测 F6 的三轴互不塌缩。**

3. **`CC_K` 与 `CC_CAP` 定义减控曲线**，关系同护甲。韧的"值不值"取决于控制敌人的出现频率（系统 4）——`CC_K/CAP` 只能调曲线，调不了"有没有控制可减"。

4. **`ATK_PERIOD_MIN` 与 `BASE_SPD` 绑定**。`BASE_SPD=10` 时上限 200 ms 对应 `SPD 50`，即 5 倍基础值。若 `BASE_SPD` 提到 16，到达上限只需 3.1 倍，速 的成长空间被压缩。**两者必须同时调。**

5. **`enemyArmor` 的上限受属性池约束**（这是系统 4 的旋钮，但约束来自本系统）。安全上限是"速的边际收益不归零"：

| 属性池（力+速，含基础+加点） | 安全护甲上限 | 占池比例 |
|---|---|---|
| 41（band 1：基础 22 + 19 点） | 约 20 | 49% |
| 51（band 2：基础 22 + 29 点） | 约 30 | 59% |
| 61（band 3：基础 22 + 39 点） | 约 40 | 66% |

   若把装备（54 点）也计入，池变为 95/105/115，退化边界升到约 74/84/94（78%–82%）。

   **超过这个上限，最优解退化为"速归零"**——护甲吃掉每一刀的绝大部分，只有力有意义，速 成为死值。系统 4 必须按上表约束每层敌人的 `armor`，本系统不提供运行时保护（那会掩盖数据错误）。
   > **这张表是 2026-11-27 按实测重算的。** 旧表用 22/29/40 三个互不一致的属性池定义（22=基础力速、29=band3点数、40=四属性基础），已废弃。新表用「基础力速 22 + 可分配点」的统一定义，点数取自新 level_cap 20/30/40（19/29/39 点），并按穷举实测得出退化边界（约池的 49%–66%）。这些是**经验边界，不是定理**，必须由 Stage A 的 debug 时间跳逐层校验。

6. **`PEN_CAP` 与 `enemyArmor` 上限互相牵制**。破甲 90% 意味着 `enemyArmor 20` 实际只算 2——**破甲越强，护甲的设计空间越小**。若后期发现破甲让护甲形同虚设，先降 `PEN_CAP`，不要涨护甲（涨护甲只会让无破甲配装更绝望）。

> **没有 `DAMAGE_VARIANCE`。** 本作**不做伤害浮动**（±10% 随机）。理由：C-1 要求 Boss 墙在 rng 上无关，伤害浮动会让"未改配装 5/5 必败"变成概率事件；且玩家读的是"击杀所需刀数"（概念第 103 行），浮动会让同一个数字对应不同的实际刀数。**这是一处有意的缺失，不是遗漏。**
>
> **没有 `REGEN_DIVISOR`（回复已删除）。** 本改版拿掉了每秒回复，band 3 腐蚀随之改为「削护甲」。见 §Cross-References。

## Cross-References

| 引用处 | 引用对象 | 引用了什么 |
|---|---|---|
| F1、§Core Rules R4 | `game-concept.md` Pillar 1「不死，只退」 | 伤害地板 1 + 减伤封顶 75% —— 没有完全免疫 |
| F1 的破甲设计 | `game-concept.md` Pillar 4 条 1「词条是形状，不是大小」 | 破甲在无甲目标上零收益，是形状而非大小 |
| F3 的护甲公式 | `game-concept.md` Pillar 1「不死，只退」 | 递减百分比 + 封顶 = 无无敌悬崖 |
| F3/R5 的 `incomingPEN` | `game-concept.md` Pillar 4 条 4「败因诊断」 | 「Boss 的破甲穿透了你的防御」的机制来源 |
| F2 的整数毫秒 | `systems-index.md` C-3（离线/在线一致） | 整数毫秒让 1 秒 tick 重放逐位相同 |
| F2/F7 的整数毫秒 | `design/gdd/state-envelope-and-migrations.md` C-5 | 浮点累积会被 `structuredClone` 往返破坏 |
| F5 的千分比存储 | `design/gdd/state-envelope-and-migrations.md` C-5 | 同上 |
| §Detailed Design 消费约定 | `systems-index.md` C-1（墙与 RNG 无关） | 敌人不用五属性，墙才是构造性的 |
| §Tuning Knobs 护甲上限表 | `systems-index.md` 高风险表（系统 3 keystone） | 9 的掉落与 4 的楼层数据必须满足此约束 |
| §Visual/Audio 禁令 | `design/art/art-bible.md` §1（拒绝世界层伤害数字） | 伤害数字归属 UI 层 |
| §Game Feel 的感知单位 | `game-concept.md` 第 103 行 | 「换装后立刻看到击杀所需刀数变化」 |
| §Game Feel 的感知单位 | `game-concept.md` Pillar 3 设计测试 | 「争论 +2% 伤害 vs 少打一刀，选少打一刀」 |
| F3 护甲封顶 / 删回复 | `game-concept.md` band 3 腐蚀（改为削护甲） | 本改版 2026-11-27 同步修改概念文档 |

## Acceptance Criteria

> **2026-11-27 全面重写。** 旧 AC 大量依赖已删除的 `DR = RES/(VIT+RES)` 与 `regenPerS`，整段作废。以下每一条都可独立执行；跨系统条目（系统 6/8/15/18 未落笔）标为 Integration，不能靠本系统单测关闭。

### 伤害公式（F1）

1. **GIVEN** `POW 12`、`enemyArmor 4`、`PEN 0`，**WHEN** 调用 `damage(...)`，**THEN** 返回 `8`。
2. **GIVEN** `POW 12`、`enemyArmor 4`、`PEN 0.50`，**WHEN** 调用，**THEN** 返回 `10`（`effArmor = floor(4×0.5) = 2`）。
3. **GIVEN** `POW 12`、`enemyArmor 20`、`PEN 0`，**WHEN** 调用，**THEN** 返回 `1`（地板），不是 0、不是负数。**AND** 连续调用两次结果相同（纯函数）。
4. **GIVEN** `enemyArmor 0`，**WHEN** `PEN` 从 `0` 变到 `0.90`，**THEN** `damage` **完全不变**（破甲对无甲目标零收益）。破甲作为「形状」成立的关键断言。
5. **GIVEN** `POW 12`、`enemyArmor 10`、`PEN` 分别取 `0.90 / 0.95 / 1.0 / 2.0`，**WHEN** 调用，**THEN** 四者返回**同一值**（PEN 被钳到 0.90），**且该值 ≤ POW**。
   - **这一条必须能失败**：若实现漏了钳制，`PEN=1.0` 会返回 `POW`（12）而 `PEN=2.0` 返回 `POW+10`（22），两者不等，测试红。
   - 旧版写「`damage ≤ POW + 0.9×armor`」是**假阳性**（不钳制也满足），已废弃。

### 攻速公式（F2）

6. **GIVEN** `SPD 10`，**WHEN** 调用 `atkPeriodMs(10)`，**THEN** 返回 `1000`。
7. **GIVEN** `SPD 12`，**WHEN** 调用，**THEN** 返回 `834`（`ceil(10000/12)`），是整数。
8. **GIVEN** `SPD 49`、`SPD 50`、`SPD 50`，**WHEN** 分别调用，**THEN** 返回 `205`、`200`、`200`（上限钳制的两侧，含未钳制的临界）。
9. **GIVEN** `SPD 5`、`SPD 6`、`SPD 1`，**WHEN** 分别调用，**THEN** 返回 `2000`、`1667`、`2000`（下限钳制两侧）。
10. **GIVEN** `SPD = 1..200` 逐点各调用一次，**WHEN** 检查，**THEN** 每个返回值都是整数且落在 `[200, 2000]`。

### 护甲减伤（F3）

11. **GIVEN** `VIT 10`、`incomingPEN 0`，**WHEN** 调用，**THEN** `armor = 10`、`effArmor = 10`、`DR = 10/60 = 0.1667`。
12. **GIVEN** `VIT 10`、`armor 10`、`incomingPEN 0.50`，**WHEN** 调用，**THEN** `effArmor = floor(10×0.5) = 5`、`DR = 5/55 = 0.0909`（比无破甲时**更低**）。
13. **GIVEN** `effArmor = 0`（如 `incomingPEN ≥ 1.0`），**WHEN** 调用，**THEN** `DR = 0`，且 `effArmor` **不为负**。
14. **GIVEN** `VIT 150` 与 `VIT 200`，**WHEN** 分别调用，**THEN** 两者 `DR` 均为 `0.75`（封顶），**严格 < 1**——不存在无敌。
15. **GIVEN** 任意 `armor ∈ [0,200]`、`incomingPEN ∈ [0,0.90]`，**WHEN** 调用，**THEN** `DR ∈ [0, 0.75]` 恒成立，且 `effArmor` 为整数。

### 最大生命（F4）

16. **GIVEN** `HP 10`，**WHEN** 调用，**THEN** `maxHp = 100`。**GIVEN** `HP 30`，**THEN** `maxHp = 300`。
17. **GIVEN** 本改版，**WHEN** 检查派生值集合，**THEN** **不存在** `regenPerS`（回复已删）；调用接口不暴露任何"每秒回复"字段。

### 减控（F7）

 18. **GIVEN** `RES 20`、`stunMs_base = 3000`，**WHEN** 调用，**THEN** `ccReduction = 20/60 = 0.333`、`stunMs_eff = 2000`（整数毫秒）。
        - 实现必须用 F7 的**带 `max` 的整数安全式**：`max(ceil(3000×20/100), ceil(3000×40/60)) = max(600, 2000) = 2000`。**不要**只写 `ceil(3000×40/60)`——它在 `RES>160` 时会击穿 20% 地板（`RES 200` 给 500，应给 600）。
19. **GIVEN** `RES 80` 与 `RES 160`，**WHEN** 调用，**THEN** `stunMs_eff = 1000` 与 `600`（后者封顶 80%）。**AND** 对任意 `RES ∈ [1,200]`，`stunMs_eff ≥ ceil(stunMs_base × 20 / 100)`（永不完全免控）——**特别地 `RES 200` 必须给 600，不是 500**。
20. **GIVEN** `stunMs_base = 0`（无控制敌人），**WHEN** 调用，**THEN** `stunMs_eff = 0`，不报错（该敌人不触发减控轴）。

### 属性合成（F5）

21. **GIVEN** 基础 `12`、`Σflat = 3`、`Σpct = 0.50`，**WHEN** 调用，**THEN** 返回 `22`（`floor(22.5)`）。
22. **GIVEN** 基础 `12`、`Σflat = 3`、`Σpct` 由 10 条 `+5%` 组成（加算 `0.50`），**WHEN** 调用，**THEN** 返回 `22`；**AND** 若误用乘算（`1.05^10`）会得 `24`，测试必须区分二者。
23. **GIVEN** 基础 `12`、`Σflat = 0`、`Σpct = 0`，**WHEN** 调用，**THEN** 返回 `12`（无加成恒等）。**GIVEN** 原始值被压到 0 以下（数据错误），**THEN** 钳到 `1`。
24. **GIVEN** `Σpct` 以整数千分比存储（`50` 表示 5%），**WHEN** 经过 `structuredClone` 往返后再合成，**THEN** 结果**逐位相同**。**AND** 累加器在往返前后都是整数（浮点 `0.05×10` 会得 `0.4999999...`，必须禁止）。
25. **GIVEN** 理论极值 `base 30`、`Σflat 200`、`Σpct 3.0`，**WHEN** 调用，**THEN** 返回 `200`（上钳），**不是** `920`。上钳是本条的核心。

### 五属性互不塌缩（F6 — 本系统的核心验收）

26. **GIVEN** `VIT 10`、`HP 10`、`armor 10`、`maxHp 100`、`enemyAtk 20`，**WHEN** 分别 +1 体 与 +1 生命，**THEN** 两者带来的「存活时间」**不相等**（体通过减伤、生命通过血量，路径不同），且都不为零增益。
27. **GIVEN** 同一初始状态，**WHEN** +1 韧，**THEN** 「存活时间」**不变**（韧不影响挨打间隔），但「被控时长」下降——证明韧是独立轴，不与体/生命塌缩。
28. **GIVEN** `VIT 10` 与 `VIT 20`（护甲 10 与 20），**WHEN** 比较每点体的减伤增量，**THEN** **递减**（护甲 10→11 的 ΔDR > 护甲 20→21 的 ΔDR），且永不为负——护甲无悬崖。
29. **GIVEN** 属性池 41 点（band 1：基础力速 22 + 19 点）、敌人护甲 `0`，**WHEN** 穷举 `POW/SPD` 分配，**THEN** 最优解**不是**全投某一项（速占比 > 池的 25%）。
30. **GIVEN** 同一属性池、敌人护甲 `3`，**WHEN** 穷举，**THEN** 最优解的 `POW − SPD` 差**大于**护甲 0 时——护甲移动了最优点。
31. **GIVEN** 属性池 41/51/61、护甲在 §Tuning Knobs 安全表内，**WHEN** 穷举，**THEN** 最优解始终是**内点**（力速都不低于池的 25%）。

### 跨系统契约（Integration — 依赖系统未落笔，标为集成测试）

32. **[8] GIVEN** 系统 8 产出 `{POW, SPD, RES, VIT, HP}`（整数）+ `PEN`（有理数），**WHEN** 检查，**THEN** 输出**不含**任何派生值（`damage/atkPeriodMs/maxHp/DR/ccReduction`）。
33. **[6] GIVEN** 同一 `StatBlock` 与敌人 `{armor,hp,damage,period,incomingPEN,stun}`，**WHEN** 系统 6 跑 60 秒，**THEN** 它只调用本系统的派生函数、不自行乘系数——用一个只暴露这些函数、其余抛错的接口验证。
34. **[6/15] GIVEN** 两组 `StatBlock` 派生值完全相同、但 `POW/SPD` 拆分不同，**WHEN** 系统 15 对同一 Boss 判定，**THEN** 结论**相同**（墙读派生值，不读属性形状）——这是防止系统 15 偷偷重算属性的那条断言。
35. **[4] GIVEN** 敌人数据 `{armor, hp, damage, period, incomingPEN, stun}`，**WHEN** 检查，**THEN** 敌人**没有** `POW/SPD/RES/VIT/HP` 五键。
36. **[18] GIVEN** 系统 18 以 1 秒 tick、在线以固定步长运行同一段 60 秒战斗，**WHEN** 比较第 k 次攻击的累计整数毫秒，**THEN** 每一个 k 都相同（F2/F7 都用整数毫秒）。

### 已知风险（诚实记录）

- **AC 29–31 的"安全区"是穷举出来的经验边界，不是定理。** 必须在 Stage A 用 debug 时间跳逐层校验；数据作者把护甲设到边界时，玩家会感到"再多 1 点护甲，最优配装突然翻转"。
- **韧（减控）的可感知性未验证。** 若某 band 没有控制敌人，AC 26–27 仍通过（数学上韧是独立轴），但玩家感受不到。**这不是测试能证明的，必须试玩。**
- **本文件此前的 15 处「实测」已全部重标。** 本机无属性实现（`src/` 只有 save/codec，无属性代码），那些数字是**手算**而非实测——且审查发现其中两处算错（韧体等价、`HP_PER_VIT` 的后果）。现文中凡标「实测」者，均为 2026-11-27 用 Node 脚本复算过的；其余标「初始值，待 Stage A 校准」。

## Open Questions

| # | 问题 | 归属 | 目标解决时间 |
|---|---|---|---|
| OQ1 | **护甲安全上限表（41/51/61 池 → 约 20/30/40 护甲）是穷举出的经验边界，不是定理。** 若数据作者把护甲设到边界，最优配装会突然翻转。必须用 Stage A 的 debug 时间跳逐层校验。 | 系统 4 + 本系统 | Stage A 的 debug 时间跳实测 |
| OQ2 | **韧（减控）是否可感知？** 这是本改版最大的风险。若 band 1 没有会眩晕的敌人，韧在前 5 层就是死点。必须由系统 4 保证每个 band 至少一个控制敌人，并实测玩家能否感到"少被控 0.5 秒"。 | 系统 4/10 + 本系统 | Stage A 前 30 分钟试玩 |
| OQ3 | **速 到顶（200 ms）之后玩家的点数该去哪？** 这是老问题，改版未解。若最优策略是"堆到速上限然后全投力"，速 的上限把五属性压缩成"一个阈值 + 四个属性"。确认是否改上限为 150 ms，或让速 线性化。 | 本系统 | Stage A 平衡期 |
| OQ4 | **破甲词条的出现频率**归系统 3，但本系统需要"典型 PEN 值"才能校准护甲上限，也需要"典型 incomingPEN"才能校准防御曲线。系统 3 定完词条池后必须回填。 **2026-11-27 部分回填（系统 3 GDD 已落笔）：** 典型 PEN 值 = 史诗 ≤ 48%（6 点）、传奇 ≤ 90%（12 点封顶）；破甲只在史诗以上出现，且只在武器槽。交叉点 `A* = 1/PEN_RATE = 12.5`（护甲）。**典型 incomingPEN 仍待系统 4 回填。** | 系统 3 → 本系统 | 系统 3 部分完成，incomingPEN 待系统 4 |
| OQ5 | **随机伤害浮动已决定不做**（§Tuning Knobs 末）。若 Stage A 发现战斗"太可预测"，是否引入"仅影响表现不影响胜负"的浮动？C-1 允许 presentation-level 浮动。 | 系统 6 + 本系统 | Stage A 试玩后 |
| OQ6 | **`ARMOR_K/CAP`、`CC_K/CAP` 的具体值全是初始值，未校准。** 它们决定三条防御轴的手感；必须在 Stage A 用真实敌人（攻击/护甲/incomingPEN/stun 分布）重算，本文件不能替 Stage A 下结论。 | 本系统 | Stage A 平衡期 |
| OQ7 | **体（护甲）与生命是否在某个数值区间又退化成"只看和"？** 数学上不是（分子分母结构不同），但若 `ARMOR_PER_VIT` 与 `HP_PER_POINT` 比例选得极差，两者的边际价值可能接近。必须用 AC 26 守住"不相等"，并实测可感性差异。 | 本系统 | Stage A 平衡期 |

**继承自索引、本系统依赖但不是本系统能解决的问题：**

- **系统 4 必须定义控制敌人 + 提供 `incomingPEN` 与 `stun` 字段**。缺控制敌人 → 韧是死属性；缺 `incomingPEN` → 「破甲穿透防御」的诊断不成立。
- **系统 6 必须设战斗时长上限**（见 §Edge Cases）。若 6 不设，高防配装可能在低 DPS 下永不落败。
- **系统 14 的随从是否共享玩家属性**尚未定。若共享，`Σpct` 会被继承，随从会因玩家装备强度被动变强——与"随从是姿态判断"冲突。系统 14 落笔时必须回答。



<!-- ========== auto-explore-and-encounters.md ========== -->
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

## Open Questions

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| **OQ1** | **`avg(xpReward) = 122` 能否实现？** 系统 7 的字面形状是「40 XP = 一级」，而本系统的锚点要求每场 122 XP。若系统 4 的敌人数值无法给出 122 的平均值，则要么调 `ENCOUNTER_COUNT`（→ 变大），要么接受 band 0 永远到不了上限（Pillar 6 在等级维度失效）。**这是系统 7 首要风险的具体数值形式。** | band 0 的 `level_cap` 是否会被触及 | Stage A 实测 + 系统 4 定价 |
| **OQ2** | **`ROOM_COUNT` / `ROOM_S` / `ENCOUNTER_COUNT` 是否真的要全局恒定？** 若某些层需要更长的行走（例如 band 2 的腐蚀层想让战斗占比更高），那这三个常量要提升为每层字段——一次结构调整，不是调参。 | 层的差异化空间 | Stage A 之后 |
| **OQ3** | **`narrow` 与系统 14 的接口**：本系统声明「只有 1 个姿态生效」，14 返回哪个。若 14 的接口不是 `getActiveStance(hazard, stances)`，R6 的声明方式要改。 | band 1 hazard 的可实现性 | 系统 14 设计时 |
| **OQ4** | **`encounterWeights` 的零权重**：本系统要求拒绝（E2），系统 4 现状是允许但警告（第 451 行）。谁的口径为准？ | 数据作者能否删掉一个 slot | 系统 4 复审时（X2） |
| **OQ5** | **在线循环的 `roomsDone` 是否真的不需要持久化？** 本系统假设层是最小存档粒度（E8）。若 UX 要求「从第 13 个房间接着走」，则需要新的存档字段与迁移。 | 存档粒度 | 系统 20 / 25 设计时 |

**不构成 open question 的三件事**（已定，写下来防止被当成待决）：

- **每场遭遇一次 `allocEvent`、`index = 0`** —— R4，已锁定。
- **`ceil` 而非 `round`** —— F1，C-3 的安全方向。
- **`hazard` 规则实现在本系统，只有一份** —— R6，AC27 机器化。



<!-- ========== bag-cap.md ========== -->
## Summary

`bag-cap` 拥有 60 格背包的容量、进包判定、满包溢出与每件物品的 `pickedAt`。满包时**不淘汰任何东西**——新物品直接走溢出，由系统 13 按 0.005/件折成 essence。它存在是为了让存档有界（系统 1 的配额门限），并让「挂机变强」在物理上不可能（Pillar 6）。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `13 essence-and-dismantle`, `3 item-and-affix-model`, `1 state-envelope`, `20 save-persistence`（未设计）; 下游 `9 loot`, `11 chest`, `8 equipment`, `18 offline-simulation`

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `13 essence-and-dismantle`, `3 item-and-affix-model`; 下游 `9 loot-and-auto-pickup`, `11 chest-system`, `18 offline-simulation`

## Detailed Design

### Core Rules

**R1 — 容量是 60，且只在一个地方被检查。**

`capacity = 60`。容量检查**只发生在物品到达时**（系统 9 的掉落、系统 11 的开箱）。这是唯一的入口。

**R2 — 到达：进得去就进，进不去就走溢出。不淘汰任何东西。**

```
admit(item) ->
  if items.length < capacity:  push(item); return { admitted: 1, overflowed: 0 }
  else:                        return { admitted: 0, overflowed: 1 }
```

没有 FIFO，没有「按稀有度挤掉一件」，没有淘汰顺序。**包里的东西只有玩家自己放进去的，也只有玩家自己（穿装备、拆解、丢弃）能拿走。**

> **这条裁定消解了 X13。** 系统 3 第 497 行建议的淘汰顺序（稀有度最低 → `affixSeed` 最小 → 最旧）**不再需要存在**——不是因为它错了，而是因为**没有淘汰**。这比「挑一个安全的淘汰顺序」更强：任何基于形状的淘汰都会删掉 Boss 5 的答案；不淘汰则一条这样的路径都没有。

> **代价必须写明（economy-designer）。** 不淘汰意味着溢出量是 `max(0, 通过数 − 60)`，一次遍历约 **127.5 件**。若改成「进包并挤掉最旧」，溢出量接近 187.5，**系统 13 的主动/被动比会从 23× 掉到约 12×**，Pillar 6 在实践上松掉一半。R2 的这个选择是 Pillar 6 数值成立的前提，不是实现细节。

**R3 — 溢出：件数交给系统 13，每次事件只写一次。**

溢出返回**件数**，不返回物品。调用方把 `n` 与 `provenance` 一起交给系统 13 的 `overflowYield(acc, n)`，**每次溢出事件只调一次**。

本系统**不写** `essence` 片——`essence.value` 与 `essence.accumulator` 的唯一写者是系统 13（`essence-and-dismantle.md`：本系统是唯一写者）。双写会双记。

**R4 — 不去重。四字段 + `spec` 完全相同也各占一格。**

两件完全相同的物品存为两条。理由：去重会让可拆解总值减少（两件本可拆 2.0，合并只剩 1.0），与 Player Fantasy「什么都没丢」直接冲突；而且「同 seed 同装备」是系统 3 R9 的**可复现性**要求，不是去重许可。

> **这条把系统 3 第 487 行派给本系统的职责退回。** 那句「本系统不负责去重（那是 19 的事）」应改为「19 明确不去重」——记为 **X1**，不在本文件静默改写。

**R5 — `pickedAt` 是会话标识，`provenance` 由它判定。**

每件物品带 `pickedAt: int`（拾取时所处的会话标识）。判定：

```
provenance = (item.pickedAt == currentSessionId) ? thisSession : carriedOver
```

- `thisSession` → 手动拆解 **1.0/件**
- `carriedOver` → 走 **0.005/件** 整数累加器

> **⚠ 本系统拿不到 `currentSessionId`（X2）。** 信封的 `session` 片（`lastSeenAt`）归**系统 20**（`state-envelope-and-migrations.md:125`），而系统 20 未设计。本文件只**声明接口**，不自己造会话概念——信封的原则是「一个概念一个来源」。在它落地前**降级为全部 `carriedOver`**（F4），不用 `meta.savedAt` 近似：那会让「刷新页面 = 新会话」，玩家重进一次就能把手里 60 件按 1.0 拆，**Pillar 6 的洞原样重开**（系统 13 第 142 行已量化：1.7 天即可完成一次 120 采购）。降级状态下主动通道暂时失效，游戏仍可玩——这是有意的取舍，不是疏忽。

**R6 — 不抽 RNG。**

本系统在 C-3 链的**末位**（`6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`），不调 `allocEvent`、不调 `hash32`。任何随机的淘汰或溢出选择都会让 C-3 的复现性失效——R2 的不淘汰规则同时保证了这一点。

**R7 — `bag` 片升到 v3，是普通对象。**

```
{ items: Item[], capacity: 60, filterPresets: [FP, FP, FP] }

FP = { minRarity: 0..3, slots: 0..7, attrs: 0..63, minAttr: int, minValue: 0..24 }
```

- **从数组改为普通对象**：信封的往返守卫拒绝「数组 + `capacity` 属性」（`src/game/save/roundtrip.ts`；`tests/unit/state-envelope/codec.test.ts:475` 正是这个用例并断言 `{ok:false}`）。当前登记仍是 `version: 2`、形状 `{items[], capacity}`。
- **`filterPresets` 归系统 9 读，但存在本系统的片里**——系统 9 不拥有片（X3：系统 9 的 X6 即此项）。三个预设的下标就是 `lootBand`（0/1/2），与系统 9 R5 一致。
- **`minAttr`/`minValue`** 是系统 9 的 OQ4 裁定（2026-12-09）新增的数值阈值：`minAttr` 为 0 或单个属性位，`minValue` 为 0–24 的点数门限。
- **迁移**：`migrate: { 2: (raw) => ({ items: raw, capacity: 60, filterPresets: [PASS_ALL, PASS_ALL, PASS_ALL] }) }`——注意 v2 的 `raw` **是数组本身**，不是 `{items}`。

### States and Transitions

| 状态 | 谁负责 | 本系统的责任 |
|---|---|---|
| 生成（裸数据） | 9 掉落 / 11 开箱 | 提供 `admit` |
| **在包内** | **19（本系统）** | 写入 `pickedAt`、容量记账 |
| **已溢出** | 19 判定 → 13 计价 | 返回 `n` 与 `provenance`；不写 essence |
| 已穿戴 | 8 | 不在包内（另一片） |
| 已拆解 | 13 | 从包内移除；本系统不管计价 |
| 已丢弃 | 25（UI） | 从包内移除 |

**穿戴/替换的净额不变式（回应系统 8 的 OQ4/E2）**：从包内穿装备 → 包 −1；被替换的旧件回包 → 包 +1，**净 0**。空槽穿戴 → 净 −1。所以**穿装备永远不需要容量**，包不会因此超过 60 或触发溢出，信封 `save_quota_ratio` 的 `bagSize ≤ 60` 硬上限保持成立。

> 系统 8 的 OQ4 问「`parse` 能否校验 `equipped` 的物品还在 `bag` 里」。**不能**，而且不该能：已穿装备本来就不在背包里（这是同一件物品的两种状态，不是两处副本）。这项校验只能在拆解路径上做——拆解一件**已穿戴**的装备必须先卸下，由系统 8 的 R4 拒绝。

### Interactions with Other Systems

| 系统 | 方向 | 接口 | 双向一致？ |
|---|---|---|---|
| **3** item-and-affix-model | 上游 | `Item` 形状 `{baseId, rarity, ilvl, affixSeed, spec?}`；**去重不再归本系统**（R4 / X1） | ⚠ 需改系统 3 第 487 行 |
| **13** essence-and-dismantle | 上游（计价） | 本系统传 `n` + `provenance`；它写 `essence` | ✅ 它第 199/394 行已列本系统 |
| **1** state-envelope | 上游（片注册） | `bag` 片 v3；本系统是片所有者 | ⚠ 需升片版本（X3） |
| **20** save-persistence | **上游（未设计）** | `currentSessionId`（R5 / X2） | ❌ 未设计 |
| **9** loot | **下游** | 读 `drops`，调 `admit`，得 `overflowed` 件数 | ✅ 其 AC33 已移入本系统 |
| **11** chest | **下游** | 同上 | ✅ 它第 188/430 行已列本系统 |
| **8** equipment | 双向 | 穿戴/替换的净额不变式（States） | ✅ 它第 327 行已列本系统 |
| **18** offline-simulation | 下游 | C-3 链末位，它按序调本系统 | ❌ 未设计 |
| **21** return-summary | 下游 | 显示溢出件数 | ❌ 未设计 |
| **25** vue-panels | 下游 | 背包 UI、丢弃 | ❌ 未设计 |

**本系统明确不做**：不定掉落（→9）、不定箱内容（→11）、不造物品（→3）、不算 essence 价（→13）、**不淘汰**（R2）、**不去重**（R4）、不抽随机（R6）。

## Formulas

### F1 — `admit`：纯函数，O(1)

```
admit(bag, item) -> { bag', admitted: 0|1, overflowed: 0|1 }

  if bag.items.length < bag.capacity:
      return { bag': { ...bag, items: [...bag.items, stamp(item)] }, admitted: 1, overflowed: 0 }
  else:
      return { bag': bag, admitted: 0, overflowed: 1 }

stamp(item) = { ...item, pickedAt: currentSessionId }
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `bag` | object | `{items, capacity, filterPresets}` | `bag` 片 v3 | 不变；返回新对象 |
| `item` | object | 系统 3 的 `Item` | 9 / 11 | 五个字段（`spec` 可缺） |
| `bag.capacity` | int | 60 | `bag` 片 | **从片里读，不硬编码** |
| `currentSessionId` | int | ≥ 0 | 系统 20（X2） | 会话标识 |
| `bag'` | object | 同上 | calculated | 未进包时**与 `bag` 同一引用**（无分配） |

**输出范围：** `admitted` 与 `overflowed` 恰好一个为 1，另一个为 0。
**复杂度：** `bag.items.length` 是 O(1)；满包路径不复制数组。
**示例：** 60 件的包收到第 61 件 → `{admitted: 0, overflowed: 1}`，`bag'` 不变。

### F2 — 溢出吞吐：Pillar 6 的输入值

```
perTraversalOverflow = perTraversalGenerated − capacity = 187.5 − 60 = 127.5
```

**变量：**

| 变量 | 值 | 来源 |
|---|---|---|
| `perTraversalGenerated` | 187.5 | 系统 9（`50×1.0 + 50×1.25 + 50×1.5`） |
| `capacity` | 60 | 本系统 |
| `perTraversalOverflow` | **127.5** | calculated |

这 127.5 就是系统 13 的 `n`。`127.5 / OVERFLOW_BATCH(200) = 0.6375 essence/遍历`——与系统 9 的 E2 逐字一致。

> **为什么这个数字是 Pillar 6 的开关。** `OVERFLOW_BATCH` 是唯一能改变主动/被动比值的旋钮（系统 13：400→45×、200→23×、50→6×），而它的**输入 `n` 由本系统产生**。R2 若改成「挤掉最旧」，`n` 接近 187.5，比值掉到约 12×。**本系统的规则决定了那个 23× 是真的还是假的。**

### F3 — 存档体积（重算系统 13 的 OQ2）

```
save_chars ≈ bagSize × item_chars + Σ_other        Σ_other ≈ 282（实测）
ratio       = save_chars / QUOTA_CHARS             QUOTA_CHARS = 5,242,880 码元
```

| 物品形态 | `item_chars` | 60 格 `save_chars` | `ratio` |
|---|---|---|---|
| 无 `spec` 字段（旧公式 ~68） | ~68 | **4,362** | **0.083%** |
| `spec: null`（当前 `makeItem` 默认） | **~74** | **~4,722** | **0.090%** |
| 已指定 `spec`（每件约 +50 码元） | **~124** | **~7,722** | **0.147%** |

**结论：60 上限在三种形态下都远低于 1% 的验收门限。** 系统 13 的 **OQ2 可以关闭**——最坏情形（60 件**全部**已指定 `spec`）也只有配额的 **0.147%**，而受 120 essence 价格限制，一次 15 层通关实际只有 1–5 件带 `spec`，真实值接近 0.090%。

**边界验算：**

| `bagSize` | `K` | 成立？ |
|---|---|---|
| 0 | `K = 1` | ✅ 只有固定开销 282 码元（0.0054%） |
| 60（上限，最坏形态） | `K = 2` | ✅ 0.147% < 1% |
| 61 | `K = 3` | **不可达**——R1/R2 保证 `items.length ≤ 60` |

> **单位纪律沿用系统 1 的警告**：若浏览器按**字节**计配额，上表比值**翻倍**（最坏 0.294%），结论不变。实施前须在三个目标浏览器各写一次已知大小的字符串实测。

### F4 — `provenance` 判定

```
provenance(item, currentSessionId) = (item.pickedAt === currentSessionId) ? "thisSession" : "carriedOver"
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `item.pickedAt` | int \| undefined | ≥ 0 | 本系统写入 | v2 迁移来的物品**没有**这个字段 |
| `currentSessionId` | int | ≥ 0 | 系统 20（X2） | |

**输出范围：** 两个枚举值之一。
**边界：**

| 输入 | 结果 | 理由 |
|---|---|---|
| `pickedAt === currentSessionId` | `thisSession`（1.0/件） | |
| `pickedAt !== currentSessionId` | `carriedOver`（0.005/件） | |
| `pickedAt === undefined`（旧档） | **`carriedOver`** | **fail-closed**：宁可少给，也不给 Pillar 6 开洞 |
| `currentSessionId` 不可得（X2 未落地） | **全部降级为 `carriedOver`**，并在 UI 明示 | 抛错会让整条拆解路径不可用；近似会让刷新页面 = 新会话。降级既保游戏可玩，又保住 Pillar 6 的方向（少给，不是多给） |

> 用 `===` 而不是 `==`：两者都是整数，但 `==` 会让 `undefined == 0` 恰好为真，把旧档物品误判成 `thisSession`——那正是这条 fail-closed 规则要挡的情形。

## Dependencies

**本系统是 `bag` 片的唯一写者。** 系统 9 决定掉什么、11 决定箱里有什么、8 决定穿什么、25 提供 UI——但**写入 `items` / `capacity` / `filterPresets` 的只有本系统**。

### 上游（4 个）

| 系统 | 硬/软 | 本系统要什么 | 双向一致？ |
|---|---|---|---|
| **3** item-and-affix-model | **硬** | `Item` 形状 `{baseId, rarity, ilvl, affixSeed, spec?}`；`makeItem` 的构造契约 | ⚠ **需改它第 487 行**（去重不再归本系统，X1） |
| **13** essence-and-dismantle | **硬** | `overflowYield(acc, n)`、`OVERFLOW_BATCH = 200`、`manualDismantleValue(provenance)` | ✅ 它第 199 / 394 行已列本系统 |
| **1** state-envelope | **硬** | `bag` 片注册、片版本、`parse` 契约、往返守卫 | ⚠ **需升 v3**（X3） |
| **20** save-persistence | **硬（未设计）** | `currentSessionId`（R5 / X2） | ❌ **未设计** |

### 下游（6 个，全部无 GDD）

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **9** loot-and-auto-pickup | **硬** | 调 `admit`；得 `overflowed` 件数（其 AC33 已移入本系统） |
| **11** chest-system | **硬** | 同上；开箱产物入包 |
| **8** equipment-and-statblock | **硬** | 穿戴/替换的净额不变式；旧件回包 |
| **18** offline-simulation | **硬** | C-3 链末位按序调 |
| **21** return-summary-panel | **软** | 显示溢出件数 |
| **25** vue-panels | **软** | 背包 UI、丢弃 |

### 本系统要求上游做的（反向义务）

| 义务 | 若未履行 |
|---|---|
| 系统 3 必须接受「不去重」，并撤回第 487 行的派活 | 实现者按系统 3 做去重，可拆解总值下降，与「什么都没丢」冲突 |
| 系统 13 必须用**每次事件一次**的 `overflowYield` | 逐件调用产生 127 次片写入 |
| 系统 1 必须接受 `bag` 片 v3 与 `migrate[2]` | v2 的数组被静默当成对象，索引拍平成键 |
| 系统 20 必须提供 `currentSessionId` | 只能用 `savedAt` 近似 → 刷新页面 = 新会话 → Pillar 6 洞重开 |

### 本系统要求下游做的

| 义务 | 若未履行 |
|---|---|
| 9 / 11 必须把溢出**件数批量**交给 13，不逐件 | 双记，或 127 次片写入 |
| 9 / 11 必须**不**自己写 `bag` 片 | 两个写者，容量记账错乱 |
| 8 必须拒绝拆解**已穿戴**的装备（R4） | 同一件物品两处状态 |
| 18 必须按 C-3 链序调本系统 | 复现性失效 |
| 21 / 25 必须**不**自己累加或计价溢出 | 两个余额 |

### 本系统明确不做

不定掉落（→9）、不定箱内容（→11）、不造物品（→3）、不算 essence 价（→13）、**不淘汰**（R2）、**不去重**（R4）、不抽随机（R6）、不拥有会话概念（→20）。

## Tuning Knobs

| 旋钮 | 值 | 拥有者 | 安全范围 | 太低 | 太高 |
|---|---|---|---|---|---|
| `capacity` | **60** | 本系统 | **30–120** | 满包太早，玩家频繁撞到溢出，「没丢」变成「一直在漏」 | 被动 essence 收入下降，主动/被动比失真；教学时刻消失 |
| `filterPresets` 长度 | **3** | 系统 9 R5 | **固定 3** | band 1/2 无预设 | 无 `lootBand` 可映射 |
| `UNIT_CHARS`（物品码元） | ~68 / ~74 / ~124 | 系统 3 | 观察值，非旋钮 | — | — |

**只有一个真旋钮：`capacity`。**

**它为什么是 60。** 三个约束同时收窄：

1. **Pillar 6。** 60 是让一次遍历溢出 127.5 件的那个值，配合 `OVERFLOW_BATCH = 200` 得出 `0.6375` essence/遍历（F2）。容量越大，溢出越少，等待越不划算——但玩家也越容易「攒住」。
2. **系统 1 的配额门限。** `bagSize ≤ 60` 时 `ratio < 1%` 是系统 1 **写进它自己验收标准**的数字（`state-envelope-and-migrations.md`：`save_quota_ratio` 的边界验算表），不是本系统随便挑的。
3. **系统 13 的价格。** 120 essence 一次采购。容量改变 `n`，`n` 改变被动产出，被动产出改变采购时间。

**安全范围的推导（F2 的直接后果）：**

| `capacity` | 一次遍历溢出 `n` | 0.005 通道 essence/遍历 | 相对 60 |
|---|---|---|---|
| 30 | 157.5 | 0.7875 | +24% 被动收入 |
| **60** | **127.5** | **0.6375** | 基准 |
| 120 | 67.5 | 0.3375 | −47% 被动收入 |

**120 是最危险的边界，但方向的论证是反直觉的。** 容量 120 让被动收入腰斩，而主动拆解不变（1.0 × 60 仍是 60），所以主动/被动比从 ~94× 升到 ~178×——**看起来对 Pillar 6 更好**。实际不是：被动收入降到 0.34 之后，玩家的正确应对是**永远不拆任何东西**，让包一直满着，于是 60 件 1.0 的主动通道也用不上。**上界不是配额给的，是玩家行为给的。**

> **配额不能论证这个上界。** `capacity = 120` 时最坏形态 `120 × 124 + 282 = 15,162` 码元 = 配额的 **0.289%**（F3），仍然安全。所以「60」只能靠 Pillar 6 的被动收入论证，不能靠存档大小论证——任何试图用「存档放得下」来抬高上限的论证都是错的。

**不动的旋钮**：`filterPresets` 长度固定 3，因为它就是 `lootBand` 的域（0/1/2）。改它等于改系统 4 的 band 数，不在本系统权限内。

## Cross-References

| X | 文件 | 内容 | 状态 |
|---|---|---|---|
| **X1** | `item-and-affix-model.md:487` | 「两件…仍占两个背包格——本系统不负责去重（那是 19 的事）」应改为「19 **明确不去重**」（R4） | ❌ 未落地 |
| **X2** | `state-envelope-and-migrations.md:125` / 系统 20 | 本系统需要 `currentSessionId`（R5）；`session` 片 `{lastSeenAt}` 归系统 20，而系统 20 未设计 | ❌ 未落地（阻塞 R5 与 AC10） |
| **X3** | `state-envelope-and-migrations.md:65/93/116` | `bag` 片 `version: 2 → 3`，形状从 `{items[], capacity}` 改为普通对象 `{items, capacity, filterPresets}`；`migrate[2]` 接收 v2 的裸数组 | ❌ 未落地（= 系统 9 的 X6） |
| **X4** | `essence-and-dismantle.md` / `loot-and-auto-pickup.md` E2 | 0.005 通道 essence 的区间应为 **0.6375–0.9375**（含 E11 全溢出情形）；系统 9 E2 的上界 0.77625 未覆盖它 | ❌ 未落地 |
| **X5** | `essence-and-dismantle.md` OQ2 | 字节预算重算完成：60 格在三种 `spec` 形态下最坏 **0.147%**，**OQ2 可关闭**，`capacity` 不需要改 | ✅ 本文件给出答案 |

**实现对照位置**：

| 文件 | 用途 |
|---|---|
| `src/game/save/roundtrip.ts` | 往返守卫；拒绝「数组 + `capacity` 属性」 |
| `tests/unit/state-envelope/codec.test.ts:475` | 该拒绝的既有用例，AC18 沿用 |
| `src/game/save/codec.ts` | 片注册与迁移链，实现 X3 时改这里 |

## Acceptance Criteria

**每条要么是纯字面量、要么有具名 seam（`admit` / `provenance` / `parse` / `migrate`）、要么是结构/导入图断言。** 与系统 9 v4 同一原则：把纯函数断言写成本地行为测试会漏掉「重进了 RNG」这一类错误。

| # | 断言 | 验证 |
|---|---|---|
| **AC1** | `admit` 在 59 件时收一件 → `{admitted:1, overflowed:0}`，`bag'.items.length === 60` | 字面量 |
| **AC2** | `admit` 在 60 件时收一件 → `{admitted:0, overflowed:1}`，且 `bag' === bag`（同一引用） | 字面量 + 引用相等 |
| **AC3** | `capacity` 从片里读：`{capacity: 30}` 的包在第 31 件时溢出 | 参数化，非硬编码 |
| **AC4** | `stamp` 写入 `pickedAt === currentSessionId` | 字面量 |
| **AC5** | 批量：187 件从空包开始 → 60 进包、127 溢出，`overflowYield` **只被调一次**（spy） | spy |
| **AC6** | 跨遍历不清包：满包再收 187 件 → 187 全溢出、`0.9375`（E11） | 字面量 |
| **AC7** | `provenance`：`pickedAt === 5, currentSessionId === 5` → `thisSession` | 字面量 |
| **AC8** | `provenance`：`pickedAt === 4, currentSessionId === 5` → `carriedOver` | 字面量 |
| **AC9** | `provenance`：`pickedAt === undefined` → `carriedOver`（**fail-closed**） | 边界 |
| **AC10** | `provenance` 在 `currentSessionId` 不可得时 → **全部返回 `carriedOver`**，不抛错、不猜 | 边界 |
| **AC11** | 穿戴净额：替换 → `items.length` 不变；空槽 → −1。两者都不触发 `admit` | 不变式 |
| **AC12** | 不去重：两件 `toStrictEqual` 的物品 `admit` 两次 → `items.length === 2` | 字面量 |
| **AC13** | 迁移 v2→v3：`["a","b"]` → `{items:["a","b"], capacity:60, filterPresets:[×3 全通过]}` | 字面量 |
| **AC14** | 迁移后再 `admit`：旧物品 `pickedAt` 未定义 → `carriedOver` | 集成 |
| **AC15** | 加载期：`{items:[], capacity:0}` → `bag-malformed`；`capacity:-1` → 同 | `parse` |
| **AC16** | 加载期：`items` 长度 61、`capacity` 60 → `bag-malformed` | `parse` |
| **AC17** | 加载期：`filterPresets` 长度 2 → `bag-malformed`；长度 4 → 同 | `parse` |
| **AC18** | 往返：合法 v3 片 `roundTrip(...).ok === true` | 信封守卫 |
| **AC19** | F3 体积：60 件 `spec:null` → `ratio < 1%`；60 件全指定 → `ratio < 1%` | 计算 |
| **AC20** | 纯度：`admit` 不读时钟、不调 `hash32` / `allocEvent` | 导入图扫描 |
| **AC21** | 导出面：`src/game/bag/**` 导出 `admit`、`provenance`、`migrate`、`parse`，**无可变绑定** | 结构 |
| **AC22** | 不写 `essence`：`src/game/bag/**` 不导入 `src/game/essence/**` | 结构 |
| **AC23** | `admit` 的返回键集合**恰好** `{bag', admitted, overflowed}` | 结构 |
| **AC24** | O(1)：满包路径不复制 `items`（60 件时引用相等） | 引用相等 |

**三条判据说明**

- **AC5 是本节最重要的一条**：它同时守住 E1 的记账纪律（127 次写 vs 1 次写）与系统 13 的唯一写者契约。
- **AC9 / AC10 是 Pillar 6 的守门员**：`undefined` 一律 `carriedOver`、`currentSessionId` 缺失时全量降级——两条都是「宁可少给」。它们是防止 1.7 天洞重开的仅有两道防线。
- **AC20–AC22 用导入图而非行为**：系统 9 的 v4 已证明，行为测试会漏掉「重进了 RNG」这一类错误。

**本节刻意不包含**：「背包 UI 显示正确」（系统 25，需截图证据）、「掉落内容正确」（系统 9）、「essence 数值正确」（系统 13）。系统 9 的 AC36/AC37 移到本系统的部分由 AC13 / AC14 / AC18 接住。

## Open Questions

| # | 问题 | 影响 | 归属 |
|---|---|---|---|
| **OQ1** | **`currentSessionId` 由谁递增、何时递增？** 本系统只声明需要它。若系统 20 定义「每次页面加载递增」，Pillar 6 的 1.7 天洞原样重开；若定义「每次新遍历」，语义最接近「本会话」，但需确认在线/离线模拟共享同一个值 | R5 / AC10 / Pillar 6 | 系统 20 设计时 |
| **OQ2** | **`capacity` 是否应随 band 变化？** 当前固定 60。若 band 2 给 90 格，深层遍历溢出减少、被动收入下降——方向对 Pillar 6 有利，但会让容量成为第二个 band 参数，且系统 1 的配额表只按 60 验证过 | Tuning Knobs | 待决 |
| **OQ3** | **玩家能否主动「全部溢出」？** 一次遍历结束时若包满，下一遍历全溢出（E11）。一个「清空背包」按钮会让玩家跳过手动拆解——那是 60 essence，是主动通道的全部价值。当前设计**不提供**该按钮；需确认这是有意的 | Pillar 6 / 系统 25 | 待决 |
| **OQ4** | **`items.length > capacity` 的存档应修复还是拒绝？** AC16 选择**拒绝**（`bag-malformed`）。但一封旧档若因更早的 bug 超限，玩家会丢失整份存档。备选：「截断到 60，其余按溢出记账」 | AC15–AC17 | 待决 |



<!-- ========== boss-build-check.md ========== -->
## Summary

本系统是**墙的判分机**：给定一份 `SubmittedBuild`（装备 + 加点 + 姿态）和一行 `BossDef`，返回「过或不过」**以及每一条 check 腿的实际值与阈值**。它是纯函数、无随机、无状态——`resolveBoss(build, bossDef)` 的两参签名由 C-1 强制（签名里不出现 rng，"墙与随机无关"由类型系统保证，而不是靠约定）。

**它存在的唯一理由是 Pillar 5**：如果玩家要先读文字才知道考什么，墙就只是一个数字门。本系统产出的逐腿证据是系统 17 诊断屏的输入——**没有证据字段，17 就只能说「你输了」**。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `combat-resolution`（6）、`equipment-and-statblock`（8）、`companion-and-stances`（14）、`floor-and-boss-definitions`（4）

## Detailed Design

### Core Rules

**R1 — 签名恰好两个参数，且没有 rng。**

```
resolveBoss(build: SubmittedBuild, bossDef: BossDef) -> BossOutcome
```

`resolveBoss.length === 2`。签名里没有 `rng`，所以 C-1（「墙与随机无关」）由**类型系统**强制，而不是靠每个实现者记得别用它。

> **这是对索引契约的一处修正。** `systems-index.md` 写的是 `resolveBoss(build, bossDef, rng) → outcome`，同一句又说「`rng` 永远不能影响胜负」。签名里留一个永远不能用的参数，等于靠约定。系统 2 的 R6 已经提出改为两参（其 X1），**本系统按两参写**。

**R2 — `SubmittedBuild` 是三块，本系统负责组装。**

```
SubmittedBuild = {
  block:  StatBlock,                  # 系统 8：基础 + 装备
  points: { POW, SPD, RES, VIT },     # 系统 12：加点（每点 +POINT_VALUE）
  stance: 'guard'|'burst'|'disrupt',  # 系统 14
}
```

**本系统不拥有这个类型**（索引第 31 行：它进系统 1 的信封，作为具名类型定义，不归任何游戏系统所有）。本系统只**读**它并组装出最终属性。

组装规则（调用系统 5 的 F5）：

```
final.POW = block.POW + points.POW × POINT_VALUE
final.SPD = block.SPD + points.SPD × POINT_VALUE
final.RES = block.RES + points.RES × POINT_VALUE
final.VIT = block.VIT + points.VIT × POINT_VALUE
final.HP  = block.HP
```

> **`HP` 没有加点项，这是系统 12 的既有决定。** 系统 12 的 `points` 只有四个键（`POW/SPD/RES/VIT`），`HP` 不在其中——它回答了系统 8 的 OQ1。**不要"顺手"给 `HP` 补一个加点项**，那会改变系统 12 的守恒律 `unspentPoints + Σpoints = level − 1`。
>
> **`POINT_VALUE = 2` 是已加在 `block` 里还是本系统加？** 系统 8 的 X2 和系统 12 的 OQ3 都指出过 `Σflat` 的双记风险。**本系统的立场：`block` 里的值已经含加点**（系统 5 的 `Σflat` 已经折入「升级点」，见 `attributes-and-derived-stats.md:289`），所以上面那四行里的 `points × POINT_VALUE` **是一个校验项，不是一次加法**——见 R3。

**R3 — 组装必须校验，不能盲目相加。**

```
require block.POW ≥ points.POW × POINT_VALUE     # 否则是双记 or 缺记
require Σpoints ≤ level − 1                       # 系统 12 的守恒律上界
```

**本系统是唯一同时看见 `block` 与 `points` 的地方**，所以它必须做这个校验——系统 7 只看得到 `unspentPoints ≤ level − 1`，系统 8 只看得到装备。

> **这是系统 12 的 OQ4 一直在找的那个「跨片检查点」。** 守恒律 `unspentPoints + Σpoints = level − 1` 横跨 `levels` 与 `equip` 两片，**两个 `parse` 都看不全**。本系统不是 `parse`，但它是在运行期唯一能同时读到两边的纯函数。**记录为 X2，正式的责任归属仍需在信封层决定。**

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
> **仍然保留 `PEN = 0`。** 系统 4 F6 说「见证配装全部不带破甲词条——这是保守读法」。本系统沿用：`playerDamage = max(1, POW − bossArmor)`，**不读 `PEN`**。理由不变——band 0–1 的玩家没有 PEN 装，墙必须在他们自己的 band 上前可解。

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
| `survival` | `taken(window)` | `playerMaxHp` | 伤害 | `actual < threshold` |
| `ttk` | `netTTKms`（或 `∞`） | `resolveTimeoutSec × 1000` | 毫秒 | `actual ≤ threshold` |
| `heal` | `bossHp × 1000 / netDpsPermille` 的符号 | `0` | — | 净输出 > 0 |

**每条腿必须同时给出 `actual` 与 `threshold`**（用户裁定 2026-12-07）。这是索引第 29 行的硬要求：**15 签名里没有证据字段，17 就不存在**。

> **`survival` 的 `actual` 是伤害，不是毫秒。** 系统 4 F6 已经踩过这个坑（`takenMs` 改名 `damageTaken`）。**本系统沿用「伤害」单位**，单位字段写死为 `伤害`，防止实现者把它塞进毫秒变量。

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

### F1 — 组装（校验，不是加法）

The `assembleBuild` formula is defined as:

```
assembleBuild(build) -> final
  final.POW = build.block.POW
  final.SPD = build.block.SPD
  final.RES = build.block.RES
  final.VIT = build.block.VIT
  final.HP  = build.block.HP
```

**本系统不做属性加法。** `block` 已经是系统 8 组装好、系统 5 的 `Σflat` 折过加点的最终属性。上式的五个等式**全部是恒等**——它们的作用是让 R3 的校验有一个明确的比较对象。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `block` | `StatBlock` | 见系统 8 | 系统 8 | 已含加点与装备的最终属性 |
| `points` | `{POW,SPD,RES,VIT}` | 每项 ≥ 0 | 系统 12 | 加点，仅用于校验 |
| `POINT_VALUE` | int | 2 | 系统 12 | 每点属性价值，仅用于校验 |
| `level` | int | 1–40 | 系统 7 | 当前等级 |

**Output Range:** 恒等于 `block` 的五个字段。

**Example:** `block = {POW 52, SPD 34, RES 10, VIT 20, HP 75}`，`points = {POW 6, SPD 2, RES 0, VIT 0}`，`level 25`：

```
block.POW 52 ≥ points.POW 6 × 2 = 12    ✅
Σpoints = 8 ≤ level − 1 = 24             ✅
final = {52, 34, 10, 20, 75}             （与 block 相同）
```

**Boundaries:**

| Input | Result |
|---|---|
| `block.POW = 12`, `points.POW = 0` | 通过，`final.POW = 12` |
| `block.POW = 10`, `points.POW = 6` | **拒绝** `points-not-folded`（10 < 12） |
| `Σpoints = 25`, `level = 25` | **拒绝** `points-over-budget`（25 > 24） |
| `points` 含 `HP` 键 | **拒绝** `hp-not-allocatable` |

**Invariants:** `final` 与 `block` 逐字段相同。**本系统绝不修改属性值**——它只决定「这份配装是否自洽」。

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

**纯负例（tank 打 Boss 10）**：`final.POW 24 − armor 12 = 12` 每刀，`playerDps = 12000/834 = 14388 毫‰/s`，随从 `6666`，合计 `21054`；而 `healPerSec 120` = `120000` 毫‰/s。**净输出 −98946，恒不为正**，二分跑到上界仍未达标 → `killable = false`。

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

**Output Range:** `actual = netDpsMilli`，`threshold = 0`，单位 `毫‰/秒`。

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

**Example:** `hybrid 44/34/9/58` 打 Boss 15，窗口 40 s（`dual` 取超时）：

```
effArmor = floor(9 × (1000 − 400) / 1000) = 5
DRpermille = min(750, floor(1000 × 5 / (5 + 50))) = 90
hitTaken = max(1, ceil(20 × (1000 − 90) / 1000)) = ceil(18.2) = 19
腐蚀后：effArmor 5/2 = 2 → DR 38 → hitTakenCorroded = ceil(20 × 962/1000) = 20
```

**精确复算（已在 Python 中核对）：** `taken(40 s) = 15 × 19 + 15 × 20 = 585`，`maxHp = 58 × 10 = 580`，**585 ≥ 580 → 败**。

**这复现了系统 4 表格里 `hybrid` 那一行的矛盾**（概览已记录）：系统 4 的表把它列为「过」，但按 F6 自己的公式（以及本系统的时间线）它差 5 点。**本系统按 `585 < 580` 为假处理，即判败。**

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
| `POINT_VALUE = 2` | 系统 12 | 加点的数值 |
| 三条腿的判据方向（`<` / `≤` / `>`） | 本系统，但**不开放** | 见 E2 / E3：方向是设计决定，不是调参 |

**旋钮交互**：

| 配对 | 交互 |
|---|---|
| `TTK_SEARCH_CAP_PERMILLE` ↔ E12 | 量程越窄，`INFINITY` 兜底越多。**这是唯一会让「打不死」与「打得很慢」混淆的旋钮** |
| `TTK_SEARCH_CAP_PERMILLE` ↔ 系统 4 的 `resolveTimeoutSec` | 量程应为超时的 1.5–4 倍。超出这个倍率区间时，二分求出的 `ttk` 在诊断屏上的意义会衰减（「1,400 秒才打死」没人看得懂） |

**验证表**（改任何继承常量后，必须重跑这张表）：

| 配置 | 结果 | 结论 |
|---|---|---|
| 系统 4 F6 单源 vs 本系统时间线（2,250 组配装） | B5 100% / B10 96% / B15 99% | ✅ 墙的数值不需要改 |
| `COMPANION_DAMAGE = 3`（系统 6 旧临时值） | 姿态决定性仍是 20%/2%/7%，但 B10 的 `heal` 腿会更容易失败 | ⚠ 未重测，见 OQ3 |
| `hybrid 44/34/9/58 @ B15` | 585 / 580 → **败** | ⚠ 与系统 4 表格矛盾，见 OQ1 |


## Cross-References

### 本设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `floor-and-boss-definitions.md` F6 的 161 点配装表 | `hybrid 44/34/9/58` 标为「过」，按 F6 自己算得 `585 / 580` → **败**。需要重跑该表并修正，或说明 `RES` 为何未参与 | ❌ **未落**，见 OQ1 |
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
| **AC2** | `final` 与 `block` 逐字段相同（本系统不修改属性） | 字面 |
| **AC3** | `block.POW 10, points.POW 6` → 抛 `points-not-folded` | 字面 |
| **AC4** | `Σpoints = 25, level = 25` → 抛 `points-over-budget` | 边界 |
| **AC5** | `points` 含 `HP` 键 → 抛 `hp-not-allocatable` | 字面 |
| **AC6** | `block.POW 52, points.POW 6, level 25` → 通过 | 字面 |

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
| **AC18** | `hybrid 44/34/9/58 @ B15`：`effArmor 5`, `DR 90`, `hitTaken 19`, 腐蚀后 `hitTaken 20` | 字面 |
| **AC19** | 同上：`taken(40 s) = 15×19 + 15×20 = 585`, `maxHp = 580` → **判败** | 字面 |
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
| **OQ1** | **系统 4 的 161 点配装表里 `hybrid` 那一行是否算错？** 按 F6 自己的公式得 `585 / 580` 判败，表里写「过」。若表错，是表要改；若表对，说明 F6 有一个没写清的假设（例如 `RES` 本该参与）。**在它澄清之前，系统 4 的「三墙互斥」证据有一个已知的算术缺口。** | 系统 4 的证据链 | 系统 4 复审时（**高优先**） |
| **OQ2** | **系统 4 的 F6 三墙穷举（11,329 配装）是否算进了随从？** 系统 14 的 X3/OQ1 已提出同一个问题：`COMPANION_DAMAGE = 10` 让玩家 DPS 涨 74%。本系统用时间线模型，但**穷举结论本身是在旧模型上得出的**。是否需要按新模型重跑？ | Pillar 4 条 2 的证据 | 系统 4 复审时（**高优先**） |
| **OQ3** | **姿态只在 20% / 2% / 7% 的配装上改变判定结果（B10 只有 2%）。** 这意味着「每个 Boss 正确姿态不同」在数值上很弱。是本系统的证据太诚实，还是系统 4 的 B10 存活腿本来就无约束力（系统 14 已记录 B10 的明确缺陷：`glass` 无姿态也能过）？ | Pillar 5 的姿态判断面 | Stage A |
| **OQ4** | **`TTK_SEARCH_CAP_PERMILLE = 2000` 是否够用？** 若某个合法配装的净 TTK 超过超时的 2 倍，它会被判成 `INFINITY`（打不死），而实际上只是慢。需要实测最慢的合法配装。 | E11 的正确性 | Stage A |
| **OQ5** | **`BuildError` 由谁捕获？** 本系统抛出，但系统 16（连败）和系统 21（结算屏）都调用它。若捕获方不同，E7 的「错误不是失败」会在某一处漏掉。 | 错误处理一致性 | 系统 16 / 21 设计时 |
| **OQ6** | **`points` 的合法性校验是否该在本系统？** R3 说本系统是唯一同时看见 `block` 与 `points` 的纯函数，但系统 12 的 OQ4 指出守恒律横跨两片、真正的检查点应在信封的 `parse`。本系统做的是**运行期兜底**，不是权威校验。权威归谁？ | 系统 12 的 OQ4 | 信封设计时 |

**三个不是开放问题的结论**：

- **用系统 6 的时间线模型判墙** —— 用户裁定 2026-12-07。
- **逐腿带 `actual` / `threshold`** —— 用户裁定 2026-12-07。
- **姿态决定性 20%/2%/7% 记录为 OQ 而不是修复** —— 用户裁定 2026-12-07。




<!-- ========== chest-system.md ========== -->
## Summary

本系统**排程、累积、封顶并开启宝箱**，但**不滚内容**——内容由系统 9 的 `dropOne` 产出，本系统只决定「开几次」。它是「回来时有东西可开」这条承诺的执行者：每 36 分钟累积一个箱，30 个封顶，18 小时触及。Boss 箱不占这 30 个名额，每层一次，失败只是延迟。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `loot-and-auto-pickup`（9）、`counter-rng`（2）、`floor-and-boss-definitions`（4）

## Detailed Design

### Core Rules

**R1 — 宝箱按时钟累积，不看队伍在哪。**

```
每经过 CHEST_INTERVAL_S = 2160 整秒（36 分钟），chests.queue 增加 1。
```

累积只读**流逝的整秒数**（`elapsedSeconds`），不读 `Date.now()`，不看在线 tick 率。这与系统 10 的 `stepFloor` 同一条 C-3 纪律。队伍卡在 Boss 前、离线时钟仍在走，**箱子照累**（用户裁定 2026-12-04）——理由：概念第 226 行「宝箱不是缺席惩罚」，且宝箱内容受 `lootBand` 限制，同 band 刷箱不产生新强度。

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

```
openChest(chest, lootBand, floor) -> { items, rngState' }
  t = CHEST_TIER_ITEMS[chest.tier]
  for i in 0 .. t−1:
      { item, rngState } = dropOne(rngState, lootBand, floor)
      items.push(item)
```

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
| **自动** | 概念第 69 / 76 行承诺的设置 | 累积时即开，产物直接进背包 |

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

**`pending` 的清除时机**：Boss 箱被开走后 `pending = null`；若玩家带着未开的 Boss 箱离开本层（通过即离开），该箱**保留**直到被开——「每层一次」是**产出**约束，不是**持有**约束。

### Interactions with Other Systems

**上游（3 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **9** loot-and-auto-pickup | **硬** | `dropOne(rngState, lootBand, floor)`；`RARITY_WEIGHTS[lootBand]` | ✅ 系统 9 第 484 / 506 行已列本系统 |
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
| 18 h | 30（恰好封顶） |
| 24 h / 72 h | 30（**不再增长**） |
| `alreadyHeld = 10`，新增 8 h | `clamp(13, 0, 20) = 13` → 共 23 |
| `alreadyHeld = 30` | 0 |

**不变量:** 结果恒为整数；`alreadyHeld + 结果 ≤ 30`；同一 `(elapsedSec, alreadyHeld)` 恒同结果。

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
      h_i = nextUint32(seed, CHEST, chest.eventId, i)  # 纯函数，不推进 cursor
      item = rollItemFromBand(lootBand, floor, h_i)    # 走系统 9 的 dropOne 路径
      items.push(item)
  return { items, rngCursor }                          # cursor 不变
```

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

## Dependencies

**上游（3 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **9** loot-and-auto-pickup | **硬** | `dropOne(rngState, lootBand, floor)`；`RARITY_WEIGHTS[lootBand]` | ✅ 系统 9 第 484 / 506 行已列本系统 |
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
| `CHEST_INTERVAL_S` | **2160**（36 min） | 本系统 | 1800–3600（30–60 min） | 8 h 拿不到 13 个；18 h 封不了顶，30 上限变成永不生效 | 8 h 就顶满 30，让最常见的缺席永远撞上限（概念点名的失效模式） |
| `CHEST_CAP` | **30** | 本系统 | 20–40 | 挂久一点更赚，与「宝箱不是深度奖励」背离 | 18 h 前就封顶，8 h 常态缺席拿不满 |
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
| **`CHEST_INTERVAL_S` ↔ `CHEST_CAP`** | 二者共同决定「几小时封顶」：`cap × interval / 3600`。当前 `30 × 36 / 60 = 18 h`（概念第 509 行点名要的正是 18）。**只调一个会破坏这个数**——调 interval 到 48 min 而 cap 不变，封顶推到 24 h。 |
| **`CHEST_TIER_WEIGHTS` ↔ 系统 9 的产量** | 箱均 1.5 件 × 13 箱/8 h ≈ 20 件，占同期杀怪掉落约 **2.7%**。权重调高不会让宝箱成为主力，只会略微抬高这个比例。 |
| **`BOSS_CHEST_RARITY` ↔ band 的 `level_cap`** | Boss 箱是 Pillar 6 认可的三条路之一；若把 band 2 从 legendary 降到 epic，band 2 卡关时的强度出口会变窄。 |

**验证过的校准点**（任何旋钮改动都要复核这五个数）：

| 时长 | 箱数 | 来源 |
|---|---|---|
| 1 h | 1 | 概念第 503 行 |
| 4 h | 6 | 概念第 504 行 |
| 8 h | 13 | 概念第 505 行 |
| 12 h | 20 | 概念第 506 行 |
| 18 h | 30（封顶） | 概念第 507 行 |

**当前常量精确复现概念表的所有五行**（已用 Python 验算 2026-12-04）。

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `game-concept.md` 第 76 行 | 「宝箱三档」首次获得定义：**按件数 1/2/3**，权重 `[60,30,10]` | ✅ 本文件即定义处 |
| **X2** | `state-envelope-and-migrations.md` 第 120 行 | `chests` 片的字段需从 `queue`、`pending` 扩为含 `autoOpen`（概念第 69/76 行承诺的自动开启设置） | ❌ **未落地** |
| **X3** | `loot-and-auto-pickup.md` R4 | 该行写 `dropCount(floor) = floor.lootTable.dropMultiplier`，而 D4 已裁定 `lootTable` 不存在、改为系统 9 自持 `LOOT_BY_BAND[lootBand]`。**D4 的裁定未落到 R4 正文**，只写进了 Open Questions。 | ❌ **未落地**（系统 9 的既有缺陷） |
| **X4** | `loot-and-auto-pickup.md` AC8 | 该 AC 仍写「`dropOne` 推进 `cursor` 3 次」，D1 已裁定为「`allocEvent` 一次 + `index` 0/1/2」。**本系统 F3 按 D1 的裁定写**，但系统 9 正文未改。 | ❌ **未落地**（系统 9 的既有缺陷） |

> **X3/X4 不是本系统引入的。** 它们是系统 9 的 D4/D1 裁定「写进了 Open Questions 但没写进正文」的直接证据。本系统按**裁定**写，不按正文写——因为正文是错的。这是本系统第二次遇到「裁定与正文分叉」，应作为流程问题记入系统 9 的复审。

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 |
|---|---|---|
| `game-concept.md` | 69 | 「玩家会给离线设成自动开箱」← R7 自动模式 |
| `game-concept.md` | 76 | 「宝箱三档 + Boss 箱，上限 30」← R3/R5/R2 |
| `game-concept.md` | 104 / 141 | 「失去的是时间与本层 Boss 箱」（每层一次，失败只是延迟）← R5/E4 |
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
| **AC4** | 18 h → 30 箱（恰好封顶） | 字面量 |
| **AC5** | 24 h → 30；72 h → 30（不再增长） | 字面量 |
| **AC6** | `alreadyHeld = 10`，+8 h → 共 23 | 字面量 |
| **AC7** | **`alreadyHeld = 18`，+8 h → 共 30**（不是 31） | 分叉点 |
| **AC8** | **`alreadyHeld = 30`，+8 h → 仍 30** | 分叉点 |
| **AC9** | 累积只读整秒，不调用 `Date.now` / `Math.random` | `grep` |
| **AC10** | 队伍停滞时宝箱照常累积 | E3 |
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
| **AC33** | 本系统不读系统 16 的停滞状态 | `grep` |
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
| **OQ1** | **`autoOpen` 在信封里没有家。** `chests` 片只登记 `queue`、`pending`（X2）。概念第 69/76 行承诺「可自动或手动开启」，但没有任何字段存这个设置。 | R7 的自动模式能否持久化 | 信封编辑时（X2） |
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



<!-- ========== combat-resolution.md ========== -->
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



<!-- ========== companion-and-stances.md ========== -->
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



<!-- ========== counter-rng.md ========== -->
## Summary

游戏里每一个「运气」决定（掉什么、遇什么、开几个箱子、掷哪几条词条）都来自本系统，而它的全部状态只有一个整数 `cursor`。它把随机数从「会推进的流」改成「由 `(seed, domain, subject, index)` 四个整数唯一确定的点」，因此存档读档、换台机器、跳过某个分支都不改变结果。

对玩家来说，它保证的是**「我这批东西，是早就定下的」**——隔三天回来看到的掉落，和当时不在场时看到的完全一样。这是 Pillar 6「等更久必须无效」在随机维度上的执行器：如果掉落靠闭包在读取时掷骰，挂机就会通过随机性绕过那条支柱。

它在 MVP 里零依赖，被 6 个系统依赖（3、9、10、11、18、20），并且是**唯一一处**改动会静默影响所有既有存档的地方——推进链或域表一变，全世界的掉落都变。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None`

## Detailed Design

### Core Rules

**R1 — 本系统是纯函数，不是状态机。**

```
hash32(seed: uint32, domain: uint32, subject: uint32, index: uint32) -> uint32
```

四个输入全为 **uint32**（`0 ≤ x ≤ 0xFFFFFFFF`，整数）。函数无内部状态、无全局变量、无 `this`。对同一四元组永远返回同一 uint32。

> **`domain` 与 `subject` 均为 uint32，不是任意整数。** `index` 亦然，理由由 `systems-designer` 给出：`1 << 32` 与 `0` 在 `>>> 0` 之后是同一个值，若不锁域就会静默撞车。

**R2 — 唯一的可变状态是 `rngCursor`，它是「事件序号」而不是「抽样次数」。**

```ts
// 存档 rng 片的内容，全部
{ cursor: uint32 }
```

规则：
1. 每个**需要随机数的逻辑事件**在开始前向分配器请求一个新序号：`const eventId = allocEvent(cursor)`，返回 `cursor` 并把 `cursor` 加一。
2. 序号**永不重用**。回滚不退还序号。
3. `eventId` 通常**同时是该事件的实体 ID**（如掉落的 `itemId`）——一件装备的序号就是它的身份，也是它随机流的 subject。
4. 同一事件内需要多样本时用不同的 `index`（0、1、2……），**不**推进 `cursor`。

> **为什么不是「抽一次 +1」。** 实测：一个事件多抽一次，后面所有值错位。同一件装备的 `affixSeed` 从 `2266099036` 变成 `1508321999`。事件序号让「哪个事件」而不是「第几次抽样」决定值，一次多抽/少抽/重试都不影响其它事件。

**R3 — 域是闭集常量表，构建期唯一。**

```ts
const RNG_DOMAIN = {
  GENERIC:   0,   // 一次性推导；无归属的随机
  LOOT:      1,   // 系统 9：掉落生成
  ENCOUNTER: 2,   // 系统 10：遭遇抽取
  CHEST:     3,   // 系统 11：宝箱开出
} as const;
```

规则：
1. 域号是**构建期常量**，必须唯一且连续从 0 起。重复或跳号是**加载时具名错误**，不是静默接受。
2. 新增域 = 改这张表 + 升 `rng` 片的 `version`。不改表就传入的域号，运行时应拒绝（`unknown-rng-domain`）。
3. 表**不写进存档**——存档只存 `cursor`。域号是代码常量，存档不携带它。

> **这条与系统 1 的 `SLICE_KEYS` 同构**：片键是构建期闭集（`state-envelope-and-migrations` §R4），域号同理。两个闭集都靠「不是谁传进来就算数」来防静默漂移。

**R4 — 输出面是 uint32 与 float 两种视图，float 由 uint32 除 2³² 得到。**

```ts
nextUint32(ctx) -> uint32          // ctx = { seed, domain, subject, index }
nextFloat(ctx)  -> number          // = nextUint32(ctx) / 4294967296, 值域 [0, 1)
```

`nextFloat` 是**视图**，不是另一个随机源。`nextUint32 / 2**32` 精确可表示（分母是 2 的幂，分子 < 2³²），所以 `nextFloat` 逐位可复现。

**R5 — 已实现的派生函数 `makeRng(seed)` 保留为内部封装。**

`makeRng` 是 mulberry32 闭包，返回 `() => number`（float）。它**继续存在**，用于「给定一个种子，需要一连串有状态随机数」的场景——具体是系统 3 的 `deriveAffixes`，它的 Fisher–Yates 与星棒采样必须连续抽。

规则：
1. `makeRng` **不是**本系统的对外接口。它不读、不写 `rngCursor`。
2. `makeRng` 的种子来自本系统的 `nextUint32`，由调用方传入。
3. `makeRng` 与本系统的关系是**并列**，不是「旧的被新的取代」。

| | `hash32` / `nextUint32` | `makeRng` |
|---|---|---|
| 状态 | 无 | 闭包内 `s` |
| 输入 | 四元组 | 一个种子 |
| 用途 | 存档可持久化的事件随机 | 一次性种子推导（词条、洗点） |
| 可跨进程复现 | 是 | 是（种子固定即可） |
| 读取 `rngCursor` | 否（它是调用方） | 否 |

> **为什么要写这条。** 「保留 `makeRng` 作为内部封装」听起来像技术债，实际不是：`deriveAffixes` 需要的是**流**，本系统提供的是**点**。删掉 `makeRng` 会迫使 `deriveAffixes` 改成无状态，而它的 Fisher–Yates 与星棒采样都依赖「我这次抽到了什么」。这是两种兵种，不是新旧两版。

**R6 — C-1 在接口上落地：`resolveBoss` 签名里没有 rng 参数。**

```ts
resolveBoss(build: SubmittedBuild, bossDef: BossDef) -> BossOutcome
```

规则：本系统**不向系统 15 提供任何接口**。不是「提供了但墙前不调用」——签名里根本没有这个参数。

> **这条改写了索引 C-1 的字面写法。** 索引第 219 行写的是 `resolveBoss(build, bossDef, rng) → outcome`，同一句又说「`rng` 永远不能影响胜负」。签名里留一个永远不能用的参数，等于让每个实现者自己记得别用它。改为签名不出现后，C-1 由类型系统强制。**这是索引契约的一处修正，见 Cross-References。**

**R7 — 取值操作是纯函数，定义在 uint32 之上。**

```ts
rangeDraw(h: uint32, lo: int, hi: int) -> int         // lo + h % (hi - lo + 1)
weightedPick(h: uint32, weights: int[]) -> int        // 累积减，整数，无浮点
```

两者均为整数运算，**不用浮点**。`weightedPick` 的实测分布（权重 `[1,4,3,1]`，20 万样本）：`10.95 / 44.63 / 33.22 / 11.20 %`，理想 `11.11 / 44.44 / 33.33 / 11.11`。

> **权重和为 0 时**：`weightedPick` 抛 `RangeError`，不返回 `0`。返回 `0` 会让「没有可选项」伪装成「选了第一项」。

### States and Transitions

**本系统没有状态机。** 全部状态是 `rng` 片的 `{ cursor: uint32 }`。下面列出它的全部合法转换：

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| `freshState`（`cursor = 0`） | 首次调用 `allocEvent` | `cursor = 1` | 返回 `eventId = 0` |
| `cursor = n` | `allocEvent` | `cursor = n + 1` | 返回 `eventId = n`，当且仅当 `n < 0xFFFFFFFF` |
| `cursor = 0xFFFFFFFF` | `allocEvent` | **拒绝** | 抛 `rng-cursor-exhausted`，`cursor` 不变 |
| `cursor = n` | `nextUint32` / `nextFloat` | `cursor = n` | **不推进**——它们是纯函数 |
| `cursor = n` | 存档写出 | 存档 `{cursor: n}` | — |
| 存档 `{cursor: n}` | 读档 | `cursor = n` | — |
| 任意 | 相同 `seed` + 相同事件序列 | 相同 `cursor` 序列 | 与调用顺序无关 |

**不可达的状态**：`cursor` 为负数、非整数、`> 0xFFFFFFFF`。这三种由 `parse` 拒绝为 `slice-malformed`（信封已有该错误码）。

> **`cursor` 耗尽（`0xFFFFFFFF`）是真实边界，不是理论。** 服务端跑 8 年、每秒 10 个事件，达不到；但一个 `allocEvent` 写在循环里的 bug 可以一天内耗尽。所以它必须是**具名拒绝**而不是回绕——回绕会让整个世界的随机流回到起点，而玩家不会看到任何错误提示。

### Interactions with Other Systems

**上游：无。** 本系统零依赖。`src/game/rules.ts` 当前也是零 import（实测 `grep -c '^import'` = 0）。

**下游（6 个 MVP 系统）**：

| 系统 | 它要什么 | 本系统给什么 | 谁拥有接口 |
|---|---|---|---|
| **3** item-and-affix-model | 一次性种子 PRNG | `makeRng`（**内部封装，非公开接口**）；`affixSeed` 由 9 传入 | 3 拥有 `deriveAffixes` 的纯度契约；本系统拥有 `makeRng` 的实现 |
| **9** loot-and-auto-pickup | 掉落稀有度、基础、`affixSeed` | `allocEvent` + `nextUint32(hash32(seed, LOOT, itemId, i))` | 9 拥有掉落表；本系统拥有抽样 |
| **10** auto-explore-and-encounters | 遭遇抽取 | `allocEvent` + `hash32(seed, ENCOUNTER, eventId, i)` | 10 拥有遭遇权重；本系统拥有抽样 |
| **11** chest-system | 开箱数与内容 | `allocEvent` + `hash32(seed, CHEST, eventId, i)` | 11 拥有宝箱表；本系统拥有抽样 |
| **18** offline-simulation | 纯函数 `(savedState, elapsedSeconds, rngCursor)` | `{cursor}` 是切片之一 | 18 拥有推进顺序 `6→8→10→11→15→16→9→19` |
| **20** save-persistence | `rng` 片的读写 | `{cursor}` 的 `make`/`parse` | 20 拥有何时写；本系统拥有字段与 `parse` |

**契约改动（见 Cross-References 记录）**：

1. **索引 C-1 的 `resolveBoss(build, bossDef, rng)` → `resolveBoss(build, bossDef)`**（见 R6）。
2. **索引 C-4 与概念第 380 行的 `rngCursor`** — 概念说「`rngCursor`，每次抽样推进」。改为**事件序号**（R2）。字段名仍为 `cursor`（信封已定），语义变了。
3. **系统 3 F4 的 `makeRng(h)` 保持不变**——R5 确认它是并列兵种，不是待删的旧接口。

## Formulas

### F1 — `hash32`

The hash32 formula is defined as:

```
hash32(seed, domain, subject, index) =
    finalize( finalize( finalize( finalize(seed XOR 0x9E3779B9) XOR domain ) XOR subject ) XOR index )
```

where `finalize(h)` is the 32-bit avalanche:

```
finalize(h):
  h = h XOR (h >>> 16)
  h = (h * 0x7FEB352D) mod 2^32      # Math.imul
  h = h XOR (h >>> 15)
  h = (h * 0x846CA68B) mod 2^32      # Math.imul
  h = h XOR (h >>> 16)
  return h
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `seed` | int | 0 … 4294967295 | data file（存档 `meta`，非 `rng` 片） | 世界种子 |
| `domain` | int | 0 … 3（闭集 `RNG_DOMAIN`） | constant | 随机流分隔符 |
| `subject` | int | 0 … 4294967295 | calculated（`rngCursor` 分配的事件序号） | 事件身份 |
| `index` | int | 0 … 4294967295 | calculated | 同一事件内的样本序号 |
| `0x9E3779B9` | int | — | constant | 黄金比例常数，防空种子 |
| `0x7FEB352D` / `0x846CA68B` | int | — | constant | avalanche 混合常数（lowbias32） |

**Output Range:** 0 to 4294967295，均匀覆盖（实测 10⁶ 次抽样 0 碰撞；2²⁰ 次高四位分布最大偏差 0.033 个百分点）。
**Example:** `hash32(7, LOOT, 42, 0) = 1002313092`；`hash32(7, LOOT, 42, 1) = 2346881634`；`hash32(7, LOOT, 42, 2) = 3617159194`。

**边界（镜片要求，逐个变量）:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| `seed = 0` | `1106484830`（`domain=subject=index=0`） | ✅ `0x9E3779B9` 保证非退化 |
| `seed = 4294967295` | `838040544` | ✅ |
| `seed = -0` | 与 `0` 同值 | ⚠️ 见 Edge Cases：`-0` 必须被 `parse` 归一为 `0` |
| `seed < 0`（如 `-1`） | JS 的 `XOR` 先做 ToInt32 符号扩展 → **静默不同值** | ❌ **必须在入口拒绝**，见 F1a |
| `subject = 4294967295` | `838040544` | ✅ |
| `index` 翻转任意单比特 | 输出平均翻转 15.81 位（理想 16） | ✅ |

**F1a — 输入域校验。** 四个输入必须逐个通过 `isUint32`（`Number.isInteger(x) && x >= 0 && x <= 0xFFFFFFFF`），否则抛 `RangeError('rng-input-not-uint32')`。**这不是防御性编程，是正确性要求**：JS 的 `XOR` 在遇到负数时先做 ToInt32（符号扩展），`hash32(-1, …)` 与 `hash32(4294967295, …)` 给出**不同**结果，而两者是同一个位模式。不拒绝就会出现「服务端算出 A、浏览器算出 B」。

> `Number.isInteger(-0)` 为 `true` 且 `-0 >= 0` 为 `true`，所以 `-0` 会通过 F1a。它的处理不在这里，在 `parse`（Edge Cases）——入口只保证「不是明显错的」，归一化是存档层的职责。

### F2 — `nextUint32` / `nextFloat`

The nextUint32 formula is defined as:

```
nextUint32(ctx) = hash32(ctx.seed, ctx.domain, ctx.subject, ctx.index)
```

The nextFloat formula is defined as:

```
nextFloat(ctx) = nextUint32(ctx) / 4294967296
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `ctx` | object | 四个 uint32，见 F1 | calculated | 四元组 |

**Output Range:** `nextUint32` → 0 … 4294967295；`nextFloat` → 0 … 0.9999999997671694（**严格小于 1**）。
**Example:** `nextFloat({seed:7, domain:1, subject:42, index:0}) = 0.23336920235306025`。

**边界:**

| 输入 | 结果 | 说明 |
|---|---|---|
| `nextUint32 = 0` | `nextFloat = 0` | 合法，调用方须能处理 0 |
| `nextUint32 = 4294967295` | `0.9999999997671694` | **永远到不了 1.0** |
| 任意 v | `v / 2^32 * 2^32 === v` | 实测 10 万次全部精确往返（分母是 2 的幂） |

> **为什么不用 `v / (2^32 − 1)`。** 那会让最大值映射到**恰好 1.0**，而 `[0,1)` 的调用方（如 `Math.floor(f * n)`）在 `f = 1.0` 时越界。除以 2³² 保证半开区间。

### F3 — `rangeDraw`

The rangeDraw formula is defined as:

```
rangeDraw(h, lo, hi) = lo + (h mod (hi − lo + 1))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | int | 0 … 4294967295 | calculated（`nextUint32`） | 随机值 |
| `lo` | int | −2³¹ … 2³¹−1 | data file | 闭区间下界 |
| `hi` | int | −2³¹ … 2³¹−1 | data file | 闭区间上界，`hi ≥ lo` |

**Output Range:** `lo` to `hi`（含两端）。
**Example:** `rangeDraw(1002313092, 1, 4) = 1 + (1002313092 mod 4) = 1 + 0 = 1`。

**边界:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| `lo = hi` | 恒等于 `lo` | ✅ 合法（单元素） |
| `lo > hi` | **抛 `RangeError('range-empty')`** | ❌ 程序错误 |
| `lo = 0, hi = 4294967295` | `h` 原样返回（span = 2³²，`h mod 2^32 = h`） | ✅ |
| `lo = −10, hi = 10` | `−7`（实测 `h = 3`） | ✅ 允许负下界 |
| `span` 非 2 的幂 | 前 `2^32 mod span` 个桶相对过采 `1/floor(2^32/span)` | ⚠️ **有意识的接受**，见下 |

**取模偏的定量与决定:**

| `span` | 相对过采 | 本游戏是否出现 |
|---|---|---|
| 3（三种稀有度档） | 6.4×10⁻⁹ % | 是 → 无影响 |
| 100（掉落条目） | 2.3×10⁻⁶ % | 是 → 无影响 |
| 10⁶ | 0.023 % | 否 |
| 10⁹ | 25 % | 否 |

**决定：接受取模偏，不加拒绝采样。** 理由：本系统的 `span` 都在 100 以内（掉落表条目、遭遇种类、宝箱数量），过采量级在 10⁻⁸ 以下。拒绝采样需要「样本不合格就换 `index` 重抽」，而这会让 `rangeDraw` 反过来推进 `index`，破坏 R2 中「同一事件内 `index` 由调用方决定」的规则，并使 `index → uint32` 的双射失效。**用 10⁻⁸ 的偏换掉一个结构保证，是坏交易。**

> 这是显式记录的决定，不是疏漏。若将来出现 `span > 10⁵` 的用法，届时重新评估——那时的正确答案是在**该调用点**做拒绝采样，而不是改 `rangeDraw` 的语义。

### F4 — `weightedPick`

The weightedPick formula is defined as:

```
weightedPick(h, weights):
  if len(weights) == 0: throw RangeError('weights-empty')
  for i in 0 .. len(weights)-1:                 # 逐项校验先于求和
    if not (isInteger(weights[i]) and weights[i] >= 1): throw RangeError('weights-invalid')
  W = SUM(weights[i])
  if W > 0xFFFFFFFF: throw RangeError('weights-too-large')
  r = h mod W
  for i in 0 .. len(weights)-1:
    if r < weights[i]: return i
    r = r - weights[i]
  throw new Error('unreachable')                # 见 F4a 第 3 条
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | int | 0 … 4294967295 | calculated | 随机值 |
| `weights` | int[] | 每项 **≥ 1**，`W ≤ 4294967295` | data file | 各项权重 |

**Output Range:** 0 to `len(weights) − 1`，概率 `weights[i] / W`。
**Example:** 权重 `[1,4,3,1]`，`h = 1002313092` → `W = 9`，`r = 1002313092 mod 9 = 3`；`3 < 1`? 否，`r = 2`；`2 < 4`? 是 → **返回 1**。

**边界（镜片要求的三个值）:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| **单项** `[1]` | 恒返回 0（实测 `h = 0` 与 `h = 0xFFFFFFFF` 都是 0） | ✅ |
| **空数组** `[]` | **抛 `RangeError('weights-empty')`** | ✅ 具名拒绝 |
| **全零** `[0,0]` | **抛 `RangeError('weights-invalid')`**（不是 `weights-empty`） | ✅ 具名拒绝，见 F4a 第 1 条 |
| **最大权重** `[2^31, 2^31]` | `W = 2^32` 超限 → **抛 `weights-too-large`** | ✅ 具名拒绝 |
| **负权重** `[-4,10]` | **索引 0 静默不可达**（实测三个 `h` 全返回 1） | ❌ **必须拒绝**，见 F4a |
| **非整数权重** `[0.5,1.5]` | `h mod 2` 结果与意图不符（实测 `h=1` 返回 1，`h=0` 返回 0，看似正常但 `W` 是浮点和） | ❌ **必须拒绝**，见 F4a |
| **单零项** `[0,1]` | 索引 0 不可达，索引 1 恒选 | ❌ **拒绝**，理由见下 |

**F4a — 权重校验（三条），全部是具名拒绝而非静默修正：**

1. **先查空表，再逐项查值，最后查和。** 这个顺序是规范的一部分：`[]` → `weights-empty`；`[0,0]` → `weights-invalid`（不是 `weights-empty`）。两条规则同时可能命中时，**逐项校验优先**——空表是"没有可选项"，零权重是"表里有不合法的项"，两者的病因不同，混成一个错误码会让调用方改错地方。

   `weights` 长度 ≥ 1，且**每项是正整数**（`Number.isInteger(w) && w >= 1`），否则 `weights-invalid`。负权重让前面的项不可达（已实测）；非整数让取模语义失真（`0.1 × 10` 的浮点和是 `0.9999999999999999`）；**零项同样拒绝**——零本身语义清晰（不可达），但它唯一的实际用途是「临时关掉一个选项」，而运行时开关应该**换表**，不是在表里塞 0：塞 0 会改变 `W`，从而改变所有其它项的概率，这几乎从不是调用方想要的。
2. `W ≤ 0xFFFFFFFF`，否则 `weights-too-large`。`W > 2^32` 时 `h mod W` 恒等于 `h`（因为 `h < 2^32`），后段权重永远抽不到，且不报错。
3. 循环末尾的 `throw new Error('unreachable')` **不可达**——它是给编译器看的穷尽分支，且**故意用裸 `Error` 而非 `RangeError`**：若它被执行，说明上面的校验被绕过，那是实现 bug 不是输入错误，错误类型必须能让调用方区分。

### F5 — `allocEvent`

The allocEvent formula is defined as:

```
allocEvent(cursor) = { eventId: cursor, nextCursor: cursor + 1 }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `cursor` | int | 0 … 4294967295 | data file（`rng` 片的 `cursor`） | 下一个可用事件序号 |

**Output Range:** `eventId` 0 … 4294967295；`nextCursor` 1 … 4294967295。
**Example:** `cursor = 0` → `{eventId: 0, nextCursor: 1}`。
**边界:** `cursor = 0xFFFFFFFF` → **抛 `RangeError('rng-cursor-exhausted')`，`cursor` 不变**（不是回绕到 0）。

### F6 — 分布质量（验收依据）

| 检验 | 实测值 | 理想值 | 判定 |
|---|---|---|---|
| 高四位分布（2²⁰ 抽样） | 最大偏差 0.033 pp | 0 | ✅ |
| 单比特翻转 `seed`（32 位 × 500 subject） | 均值 15.98 | 16 | ✅ |
| 单比特翻转 `index` | 均值 16.01 | 16 | ✅ |
| `domain` 1 vs 2 逐 subject 差 | 均值 16.00 | 16 | ✅ |
| 10⁶ 次抽样碰撞 | 0 | ≈ 116（生日界） | ✅ |
| 固定 `(seed,domain,subject)` 的 `index` 双射（30 万） | 0 重复 | 0 | ✅ |
| `weightedPick([1,4,3,1])` 20 万样本 | 10.95/44.63/33.22/11.20 % | 11.11/44.44/33.33/11.11 | ✅ |

> **三种哈希构造的对比。** 测了 A（顺序 mix）、B（先乘再加常数）、C（A + 末段加常数）。三者均值都在 15.98–16.03，无实质差异。选 A 因为最短且实现歧义最少。**单次抽样可能给出 11 位这样的低值——那是噪声，不是缺陷**；判定只看大样本均值。

## Dependencies

**上游：无。** 本系统零依赖。仓库实测（剔除注释后）：`src/game/rules.ts` 零 import，无 `Math.random`、无 `Date.now`、无 DOM 引用。

**下游：6 个 MVP 系统**（全部为**硬依赖**——没有本系统它们无法可复现地产生随机数）。

| 系统 | 方向 | 性质 | 接口 | 双向一致？ |
|---|---|---|---|---|
| **3** item-and-affix-model | 3 ← 2 | 硬（由 9 代持） | 系统 3 §Dependencies 第 481 行已写「`2 counter-rng` · 硬（由 9 代持）· 一个可复现的 uint32 整数源」 | ✅ 一致 |
| **9** loot-and-auto-pickup | 9 ← 2 | 硬 | 索引第 53 行已列 | ✅ 一致 |
| **10** auto-explore-and-encounters | 10 ← 2 | 硬 | 索引第 54 行已列 | ✅ 一致 |
| **11** chest-system | 11 ← 2 | 硬 | 索引第 55 行已列 | ✅ 一致 |
| **18** offline-simulation | 18 ← 2 | 硬 | 索引第 62 行已列 | ✅ 一致 |
| **20** save-persistence | 20 ← 2 | 硬 | 索引第 64 行已列 | ✅ 一致 |

**双向检查结果**：六个下游全部在索引的「Depends on」列中列出了本系统，无需修正。系统 3 与信封的 GDD 也各自在自己的 Dependencies 节列出了本系统（系统 3 第 481 行、信封第 114 行）。

**软依赖（本系统依赖别人，但可降级运行）**：无。

**本系统被依赖但**不拥有**的两个契约**：

| 契约 | 拥有者 | 本系统如何使用它 | 若它变了 |
|---|---|---|---|
| 推进链 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` | 系统 18（索引第 37 行） | 决定同一 tick 内事件序号的分配顺序（E1） | **所有既有存档的掉落全变**。这是唯一一处「改一行代码静默改掉全世界」 |
| `rng` 片键与 `cursor` 字段名 | 系统 1 信封（`SLICE_KEYS`） | 本系统是它的唯一写者 | 片键改名走信封的声明式迁移；语义变更不能走迁移（E3） |

**本系统反向施加给下游的约束**（下游必须遵守，本系统无法强制）：

1. **系统 9/10/11** 必须通过 `allocEvent` 取序号，**不得**自己维护计数器或复用序号（E4）。
2. **系统 18** 必须在分配的每个 tick 上推进 `cursor` 时不重排序（E1）。
3. **系统 20** 必须在存档 `meta` 里记 `tickHz`，并在读档时比对（E2）。
4. **系统 3** 必须用 `makeRng` 而非 `nextUint32` 做词条推导（R5）——`deriveAffixes` 需要的是**流**，不是点。

## Tuning Knobs

**本系统没有游戏性调参旋钮。** 随机源的正确性不随难度调整，调它只会让存档失效。

但有两个值**看起来像旋钮，实际不是**，必须写明它们的真实属性：

| 值 | 属性 | 为什么不是旋钮 | 谁能改 |
|---|---|---|---|
| `RNG_DOMAIN` 表（4 个域号） | **构建期常量** | 改它会让所有既有存档的掉落全变。它不是「调随机性」，是「换世界」 | 只能在新版本发布时改，并同步升 `rng` 片 version |
| avalanche 常数 `0x7FEB352D` / `0x846CA68B` / `0x9E3779B9` | **算法常量** | 同上。换常数 = 换哈希 = 所有存档的随机流重排 | 永不。若必须换（发现分布缺陷），那是重大版本，需存档迁移策略 |

**真正的旋钮在下游**（本系统故意不碰）：

| 旋钮 | 拥有者 | 说明 |
|---|---|---|
| 掉落表权重 | 系统 9 | 通过 `weightedPick(h, weights)` 的 `weights` 传入 |
| 遭遇权重 | 系统 10 | 同上 |
| 宝箱开出数范围 | 系统 11 | 通过 `rangeDraw(h, lo, hi)` 的 `lo`/`hi` 传入 |
| `seed` | 系统 20（新开档时） | 存档身份，不是难度参数 |

> **为什么本系统刻意不暴露「随机性强度」这类旋钮。** 「让运气更重要/更不重要」的正确做法是改**权重分布**（下游拥有），不是改随机源。把随机源参数化会造出一个玩家看不见、设计师也说不清效果的旋钮，而它的失效方式是"某些存档的掉落开始重复"。

**安全范围**（对下游传参的约束，见 F3/F4）：

| 参数 | 安全范围 | 越界的后果 |
|---|---|---|
| `rangeDraw` 的 `span = hi−lo+1` | 1 … 10⁵ | 超过 10⁵ 取模偏 > 0.02%，需在该调用点改拒绝采样 |
| `weightedPick` 的每项权重 | 1 … 2³²−1 | 0 或负 → 抛错；和为 0 → 抛错；和 > 2³² → 抛错 |
| 权重表长度 | 1 … 数百 | 无硬上限，但 `W` 必须 ≤ 2³²−1 |

## Cross-References

本系统引用了其他 GDD 的机制或值，因此本节必需。

### 本系统对既有文档提出的三处契约改动（**未获批准，需在 Phase 5 处理**）

| # | 文档 | 现文 | 改为 | 理由 | 谁批准 |
|---|---|---|---|---|---|
| **X1** | `systems-index.md` 第 219 行（契约 C-1） | `resolveBoss(build, bossDef, rng) → outcome` | `resolveBoss(build, bossDef) → outcome` | 签名里留一个永远不能用的参数，等于靠约定而非类型系统强制 C-1。改为不出现后，"墙与随机无关"由编译器保证（本系统 R6） | 待批 |
| **X2** | `game-concept.md` 第 380 行 | 「`rngCursor`，**每次抽样推进**」 | 「`rngCursor`，**每次事件推进**」 | 「每次抽样推进」会让一次多抽/少抽/重试全体错位。实测同一装备的 `affixSeed` 从 `2266099036` 变成 `1508321999`（本系统 R2） | 待批 |
| **X3** | `systems-index.md` 第 37 行 + `state-envelope-and-migrations.md` `meta` 规格 | 推进链已存在；`meta` 为 `{savedAt, gameBuild}` | 推进链**不改**；`meta` 增加 `tickHz: int` | 服务端自定推进粒度（2026-12-01 裁决），但重放必须能验证频率一致。`tickHz` 属执行环境描述，不属 `rng` 片（本系统 E2） | 待批 |

> **X2 的措辞要小心**：不能只说「改成事件推进」就完事——概念文档同一段还写着「seeded from `hash(baseSeed, cursor)`」，那是**两输入**哈希，而本系统是**四输入** `hash(seed, domain, subject, index)`。所以 X2 实际是两处：`rngCursor` 的语义 + 哈希签名。**建议整段重写而不是替换短语**，否则改完仍然自相矛盾。

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 | 本系统如何使用 |
|---|---|---|---|
| `systems-index.md` | 第 37 行 | 推进链 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` | E1：事件序号的唯一排序依据。**本系统不拥有它** |
| `systems-index.md` | 第 253 行 | C-4 表：`rng` 片 → 字段 `cursor` | R2：本系统是 `rng` 片的唯一写者 |
| `state-envelope-and-migrations.md` | §R4 + C-4 表 | `SLICE_KEYS` 闭集；`rng` 片只有 `cursor` | R3 的域号闭集与它同构；本系统据此确定片内容只有 `cursor` |
| `state-envelope-and-migrations.md` | C-5 | 三条往返断言，其中 `toStrictEqual` 区分 `-0` | E6：`-0` 必须在 `parse` 归一，否则断言失败 |
| `state-envelope-and-migrations.md` | C-5 / `meta` | `meta = {savedAt, gameBuild}` | X3：需增加 `tickHz` |
| `item-and-affix-model.md` | 第 93、298 行 | `deriveAffixes` 内部构造一次性种子 PRNG，绝不读 `rngCursor` | R5：`makeRng` 保留为并列兵种，不是待删的旧接口 |
| `item-and-affix-model.md` | 第 147 行 | `affixSeed` 必须是 uint32，且 `makeRng` 必须原样接受 `0xFFFFFFFF` | F1a / R5：`makeRng` 的 `seed \| 0` 接受任意 uint32，与 `hash32` 的 uint32 域一致 |
| `item-and-affix-model.md` | 第 481 行 | 「`2 counter-rng` · 硬（由 9 代持）」 | Dependencies：双向一致已确认 |
| `art/art-bible.md` | §4.3 | 「亮度是排序线索，不是辨识线索」；颜色只做边框与光晕 | Visual/Audio：稀有度不得靠颜色承载信息 |
| `art/art-bible.md` | §2.3 状态 2 | 受击反馈用提灯琥珀两帧色相偏移，绝不用闪白 | Visual/Audio：遭遇表现约束 |
| `game-concept.md` | Pillar 6（第 209 行） | 「等更久必须无效，否则天花板是回归频率的函数」 | Player Fantasy：本系统是该支柱在随机维度的执行器 |
| `game-concept.md` | 第 382 行 | 「计数器式 RNG 不能跨 tick 率复现」 | E2：`tickHz` 显式拒绝是该问题的答案 |
| `game-concept.md` | 第 368 行 | 离线函数必须是 `(savedState, elapsedSeconds, rngCursor)` 的纯函数 | Overview 第 2 条；E2 |

### 反向前提：本系统施加给系统 20 的义务

| 义务 | 理由 | 若未履行的后果 |
|---|---|---|
| 导出文件必须包含 `seed` | E5 的「输入 seed 复现」依赖它 | 本系统功能完好，但可调试性静默消失 |
| `meta` 必须含 `tickHz` | E2 的重放校验依赖它 | 跨频率重放给出"看着对"的错误结果 |
| `parse` 必须把 `-0` 归一为 `0` | 信封 C-5 的 `toStrictEqual` | 往返断言失败，存档被判损坏 |

### 版本与状态

| 项 | 值 |
|---|---|
| 本系统 GDD 版本 | 1（初稿，2026-12-01） |
| `rng` 片 version | 1（MVP 只有 1，无迁移） |
| 待处理契约改动 | X1、X2、X3（Phase 5） |
| 本文档尚未独立审阅 | 是——按 `.claude/docs/automation-modes.md`，设计者不得在自己的会话内提供 `/design-review` |

## Acceptance Criteria

每个条目都可被 QA 独立验证：给定输入，断言输出。**没有任何一条要求"看起来对"。**

### A 组 — 哈希正确性（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `hash32(7, 1, 42, 0) === 1002313092` | 单元测试，字面量断言 |
| **AC2** | `hash32(7, 1, 42, 1) === 2346881634` | 单元测试 |
| **AC3** | `hash32(7, 1, 42, 2) === 3617159194` | 单元测试 |
| **AC4** | `hash32(0, 0, 0, 0) === 1106484830` | 单元测试；断言种子 0 不退化 |
| **AC5** | `hash32(0xDEADBEEF, 1, 0xFFFFFFFF, 0) === 838040544` | 单元测试；断言 uint32 上界 |
| **AC6** | 同一四元组调用两次，返回值 `===` | 纯函数性 |
| **AC7** | 对 `seed` 任意单比特翻转（32 个位置），输出与原值不同的位数均值 ∈ [15, 17] | 统计测试，32 × 500 个 subject |
| **AC8** | 固定 `(seed=7, domain=1, subject=42)`，`index` 取 0…299999，300000 个输出**无重复** | 双射性 |
| **AC9** | `hash32(-1, 0, 0, 0)` 抛 `RangeError('rng-input-not-uint32')` | F1a；**不得**静默当成 `0xFFFFFFFF` |
| **AC10** | `hash32(4294967296, 0, 0, 0)` 抛 `RangeError('rng-input-not-uint32')` | F1a；`2^32` 越界 |
| **AC11** | `hash32(1.5, 0, 0, 0)` 抛 `RangeError('rng-input-not-uint32')` | F1a |
| **AC12** | 四个输入的任意一个是 `NaN` 或 `Infinity`，抛 `RangeError` | F1a |

### B 组 — 输出视图（F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC13** | `nextFloat({seed:7,domain:1,subject:42,index:0}) === 0.23336920235306025` | 字面量断言 |
| **AC14** | 10 万次抽样，`nextFloat` 的值域 ⊆ [0, 1)，**无一个 === 1** | 半开区间 |
| **AC15** | `nextUint32 === 0xFFFFFFFF` 时 `nextFloat === 0.9999999997671694` | 上界 |
| **AC16** | 10 万次抽样，`v / 2^32 * 2^32 === v` 全部成立 | 精确往返 |

### C 组 — 取值操作（F3、F4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC17** | `rangeDraw(1002313092, 1, 4) === 1` | 字面量 |
| **AC18** | `rangeDraw(h, 5, 5) === 5`，对任意 `h` | 单元素区间 |
| **AC19** | `rangeDraw(0, 0, 0xFFFFFFFF) === 0` | 满域 |
| **AC20** | `rangeDraw(h, 10, 5)` 抛 `RangeError('range-empty')` | `lo > hi` |
| **AC21** | `weightedPick(1002313092, [1,4,3,1]) === 1` | 字面量；`W=9, r=3` |
| **AC22** | 权重 `[1,4,3,1]` 20 万样本，各索引占比与 `11.11/44.44/33.33/11.11` 相差 < 1.0 pp | 分布 |
| **AC23** | `weightedPick(h, [])` 抛 `RangeError('weights-empty')` | 空表 |
| **AC24** | `weightedPick(h, [0,0])` 抛 `RangeError('weights-invalid')`——**不是** `weights-empty` | 全零；F4a 第 1 条的校验顺序 |
| **AC25** | `weightedPick(h, [0,1])` 抛 `RangeError('weights-invalid')` | 零项拒绝（F4a） |
| **AC26** | `weightedPick(h, [-4,10])` 抛 `RangeError('weights-invalid')` | 负权重；**不得**静默让索引 0 不可达 |
| **AC27** | `weightedPick(h, [0.5,1.5])` 抛 `RangeError('weights-invalid')` | 非整数 |
| **AC28** | `weightedPick(h, [2**31, 2**31])` 抛 `RangeError('weights-too-large')` | `W > 2^32−1` |
| **AC29** | `weightedPick(h, [1]) === 0`，对 `h=0` 与 `h=0xFFFFFFFF` | 单项 |

### D 组 — 事件序号（F5、R2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC30** | `allocEvent(0)` 返回 `{eventId: 0, nextCursor: 1}` | 字面量 |
| **AC31** | `allocEvent(0xFFFFFFFE)` 返回 `{eventId: 0xFFFFFFFE, nextCursor: 0xFFFFFFFF}` | 边界 |
| **AC32** | `allocEvent(0xFFFFFFFF)` 抛 `RangeError('rng-cursor-exhausted')` 且**不修改** `cursor` | 边界；不得回绕 |
| **AC33** | 调用 `allocEvent` 300 次，`eventId` 序列严格递增且**无重复** | 永不重用 |
| **AC34** | 调用 `nextUint32` 100 次，`rng.cursor` **不变** | R2：纯函数不推进 |
| **AC35** | 同一事件内 `index` 取 0…4 得 5 个不同值，且 `cursor` **不变** | R2 第 4 条 |

### E 组 — 顺序无关性（R1、E1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC36** | 事件序列 `[A, B, C]` 与 `[C, A, B]` 求值，**每个事件得到的 uint32 相同** | 交换律；`hash32` 无隐藏状态 |
| **AC37** | 若 B 被跳过、只跑 `[A, C]`，A 与 C 的值与 `[A, B, C]` 中**完全相同** | 跳过一个事件不影响其他事件 |
| **AC38** | 同一事件多抽一次（`index` 0…2 而不是 0…1），下一个事件的 `index` 0 值**不变** | 对照 E7 的错误模型 |

### F 组 — 存档往返（R2、E6、E8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC39** | `structuredClone({cursor: 12345})` 与 `JSON.parse(JSON.stringify(...))` 都得到 `{cursor: 12345}` | 信封 C-5 前两条 |
| **AC40** | `parse({cursor: -0})` 返回 `{cursor: 0}` 且 `Object.is(result.cursor, -0) === false` | E6；信封 C-5 第三条 |
| **AC41** | `parse({cursor: 1.5})` 返回 `slice-malformed` | E8 |
| **AC42** | `parse({cursor: NaN})`、`parse({cursor: Infinity})`、`parse({cursor: "5"})`、`parse({cursor: null})` 全部返回 `slice-malformed` | E8 相邻输入 |
| **AC43** | `parse({cursor: 4294967296})` 返回 `slice-malformed` | E8 上界 |
| **AC44** | `parse({cursor: 0})` 与 `parse({cursor: 0xFFFFFFFF})` 均成功 | 合法边界 |

### G 组 — 部署与重放（E2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC45** | 存档 `meta.tickHz = 10`，执行器 `tickHz = 60` → 重放抛 `RangeError('tick-hz-mismatch')` 并回报 `{stored: 10, current: 60}` | E2 |
| **AC46** | 存档 `meta.tickHz = 10`，执行器 `tickHz = 10` → 重放成功 | 一致时放行 |
| **AC47** | 存档缺少 `meta.tickHz` → 重放拒绝（不是默认放行） | **缺席不得默认为宽松值** |
| **AC48** | 同一存档、两个不同进程（浏览器与 Node）跑同一事件序列 → `cursor` 序列与全部 uint32 **逐字节相同** | 跨环境一致性；`rules.ts` 零 import 是前提 |

### H 组 — 契约与文档一致性

| # | 断言 | 验证方式 |
|---|---|---|
| **AC49** | `src/game/rules.ts` 的 import 语句数 === 0 | 零依赖；`grep -c '^import'` |
| **AC50** | `src/game/rules.ts` 的**代码**（剔除注释后）中 `Math.random` 与 `Date.now` 出现次数 === 0 | 确定性。**必须剔除注释**——第 27 行的文档注释里写着「never Math.random」，直接 grep 会数到它并假失败 |
| **AC51** | `resolveBoss` 的 TypeScript 签名**参数个数 === 2** | X1 落地后 |
| **AC52** | `makeRng` 仍可从 `src/game/rules.ts` 导入，且 `makeRng(0xFFFFFFFF)()` 的值 ∈ [0,1) | R5；系统 3 第 147 行要求原样接受 uint32。实测首值 `0.8964226141106337` |
| **AC53** | `src/game/rules.ts` 的代码中不出现 `cursor` / `rngCursor` 字样 | R5 第 1 条：不读不写游标（实测代码中 0 处） |
| **AC54** | `RNG_DOMAIN` 的值是 `{0,1,2,3}` 且连续无重复 | R3；构建期检查 |

### 明确不被验收的东西（记录以免被误当成遗漏）

| 不做 | 理由 |
|---|---|
| 密码学强度 | 这是游戏掉落，不是密钥生成。`hash32` 是统计均匀的，不是抗预像的 |
| 跨平台浮点一致性 | `nextFloat` 只做一次除法，IEEE-754 保证 `/ 2^32` 精确；不做累加 |
| 抗预测性（玩家猜不到下一个掉落） | **不要求**。单人游戏，且 E5 明确「同 seed 同历史」是可观察的、按设计如此 |
| 取模偏的消除 | F3 显式接受，理由已量化 |

> **AC47 是最重要的一条。** 一个缺席字段默认为「放行」会让 E2 的整个设计失效——而失效方式是静默的：重放成功，结果是另一段历史。这是 `.claude/rules/skill-authoring.md` 义务 2 在游戏数据上的同构形态。

## Open Questions

| # | 问题 | 谁回答 | 何时 | 阻塞什么 |
|---|---|---|---|---|
| **OQ1** | **X1/X2/X3 三处契约改动是否批准？** 尤其 X2 需要整段重写概念第 380 行（不只是替换短语——同一段还写着两输入哈希 `hash(baseSeed, cursor)`，与本系统的四输入不相容） | 用户 | Phase 5 | 概念文档与索引现在与本文档**互相矛盾**。AC51 无法验证 |
| **OQ2** | **`seed` 从哪来、存在哪层？** 本文档假设它在信封 `meta` 或存档顶层，但信封的 `meta` 现为 `{savedAt, gameBuild}`。这个字段属于谁？ | 系统 1 / 20 | 系统 20 设计时 | F1 的 `seed` 来源；E5 的复现能力 |
| **OQ3** | **域表将来如何扩展？** 现在 4 个域覆盖 MVP 的 6 个下游。Alpha 增加系统 27–32 时，是继续加域号（升片 version），还是改为「调用方自带域号但需注册」？ | 用户 | Alpha 设计期 | 不是 MVP 阻塞项 |
| **OQ4** | **服务端是否与客户端共用同一份 `rules.ts`？** 2026-12-01 裁决为「只设计服务端」，但同时批准「开发态允许浏览器当执行器」。这意味着**同一份代码在两处跑**，而 AC48 断言它们逐字节相同。服务端用的是 Node 还是别的运行时？ | technical-director | `/create-architecture` | AC48 的验证环境 |
| **OQ5** | **`tickHz` 取什么值？** 本文档只要求「存档记录它并在重放时比对」，没有规定数值。候选：1（规则按整数秒）、10、60 | technical-director | `/create-architecture` | E2 的 `stored` 值；离线性能预算（概念第 376 行的实测表显示 1 Hz 在手机上无压力，60 Hz 在 7 天缺席时卡 14–125 秒） |
| **OQ6** | **游标耗尽的玩家体验是什么？** E7 说「系统 20 有机会说『这个世界太老了』」，但没说具体文案或流程 | 用户 + writer | 系统 20 设计时 | 不是 MVP 阻塞项（497 天 @ 100 事件/秒） |
| **OQ7** | **宝箱开出数没有视觉承载规则**（art-bible §2.3 没有对应状态） | art-director | 系统 11 设计时 | 系统 11 的 Visual/Audio 节 |
| **OQ8** | **`RNG_DOMAIN` 是否要拒绝跳号？** R3 说「必须唯一且连续从 0 起」，但没说不连续时是编译错误还是运行时错误。TypeScript 无法表达「值域恰好是 0..N」，只能靠单元测试 | gameplay-programmer | 实现期 | AC54 的形式 |
| **OQ9** | **「读到 `seed` 就能推算后续掉落」是可接受的取舍吗？** CD-GDD-ALIGN 判为 CONCERNS（已接受）：三条补救都比问题更糟——① 加盐/隐藏 seed 破坏 E5 的复现能力，而 C-3 验收依赖它；② 服务端不暴露 seed 属系统 20 的 UI 决定；③ 加密推送超出 MVP 且违背概念第 394 行「单人游戏不做反作弊」。**处置**：服务端权威部署下玩家本来拿不到 seed；MVP 的单机开发态接受此性质 | 用户 | 系统 20 设计时 | 不阻塞本系统 |

### 已被本次设计关闭的旧问题

| 旧问题 | 关闭方式 |
|---|---|
| 「计数器式 RNG 不能跨 tick 率复现」（概念第 382 行） | **不是被解决，是被显式拒绝**（E2）：频率不同就拒绝重放，而不是给出"看着对"的结果 |
| 「RNG 必须可序列化」 | R2：唯一状态是 `cursor` 一个整数 |
| 「调用顺序不可复现」（索引第 37 行） | 域分隔 + 事件序号（R1/R2）；AC36–AC38 验证 |
| 「`makeRng` 闭包游标不可达」 | R5：不改成无状态，而是明确它是**并列兵种**，只用于一次性种子推导；系统 3 的 `deriveAffixes` 需要的是流，不是点 |
| 「C-1 靠约定强制」 | R6：`resolveBoss` 签名里不出现 rng（待 X1 批准） |

### 本文档自身的状态

| 项 | 值 |
|---|---|
| 八节完成度 | 8/8（+ Summary 与 5 个可选节） |
| 已独立审阅 | **否**。按 `.claude/docs/automation-modes.md` 与设计系统 §5c，设计者不得在自己的会话内提供 `/design-review`——审阅者会继承本会话的设计历史，从而无法独立判断 |
| 下一步 | Phase 5（注册表、systems-index 状态、`active.md`），然后在**新会话**里跑 `/design-review design/gdd/counter-rng.md` |



<!-- ========== debug-time-skip.md ========== -->
## Summary

**一个只给开发者用的时间跳**：给定存档与时长（`8h`、`3d`），它调系统 18 的 `simulate` 跑完这段缺席、经系统 20 的 `save()` 落盘，并把结果与完整诊断显示在一块面板上。它自己不含任何游戏规则——**它不模拟，它只注入时间**。它存在的理由是两条设计承诺各需要一个仪器：`level_cap` 曲线必须实测（Pillar 6），离线与在线的逐位一致必须可探针（Pillar 2）。玩家永不遇见它；生产构建里只有 `?debug=1` 能打开。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `offline-simulation, save-persistence`

## Detailed Design

### Core Rules

**R1 — 它不模拟。它只把一段时间交给 18，然后交给 20 落盘。**

```ts
skipAbsence(
  state: GameState,          # 从 20 的 load() 得到
  seconds: int,              # 要跳过的秒数
  tuning: SimTuning,
  session: SessionSlice,     # 20 的 session 片
) -> SkipResult
```

`SkipResult` = `{ state', outcome, diagnoses, saved: boolean, refused: RefusalReason | null }`。

**它自己不含任何一条游戏规则。** 层数、掉落、essence、连败、宝箱——全部由 `simulate` 产出。本系统若写了一条自己的推进规则，它立刻成为第二份真相来源，而这正是 C-3 要防的（18 的 R1 立场照搬）。

**R2 — 它调的是 18 的 `simulate`，不是一份副本。**

```ts
const { state', outcome, diagnoses } = simulate(state, elapsedSeconds, tuning)
```

**没有第二种调用方式。** 18 的 Interactions 表把「启动路径 / 系统 22 debug-time-skip」并列为 `elapsedSeconds` 的两个来源——这个并列是本系统存在的前提，**一旦 22 自己写一份推进循环，18 与 22 就会给出两个不同的游戏**（概念 589 的问题原样复现）。

**R3 — `elapsedSeconds` 先钳制，再交给 18。**

```
elapsedSeconds = clamp(seconds, 0, MAX_ABSENCE_SEC)      # 604800
```

钳制归**调用方**（18 的 E13 明文：`MAX_ABSENCE_SEC` 由本系统声明、由 20 执行钳制）。22 是调用方，所以 22 钳制。

**为什么不是「让 18 自己钳」**：18 的 `MAX_ABSENCE_SEC` 是对**玩家**缺席的上界，22 必须遵守同一个上界，否则跳出来的状态是玩家永远到不了的——**一个玩家到不了的状态，测不出玩家的曲线**。

**R4 — 它推进 `session`，使这次跳与一次真实缺席逐位等价。**

一次真实的缺席会：`absent = now − lastSeenAt`；若 `absent > ABSENCE_THRESHOLD_SEC` 则 `currentSessionId += 1`；`lastSeenAt = max(lastSeenAt, now)`；然后跑 18。

跳时间必须做同一件事，只把 `now` 换成 `lastSeenAt + elapsedSeconds`：

```
now' = session.lastSeenAt + elapsedSeconds
absent = elapsedSeconds
if absent > ABSENCE_THRESHOLD_SEC:
    currentSessionId' = currentSessionId + 1
lastSeenAt' = now'
```

**这一步不能省。** 物品出处由 `pickedAt == currentSessionId` 判定（19 的规则）：若不推进会话，缺席进包的物品会被盖成 `thisSession`，按 1.0/件计价——**跳一次 8 小时就白送约 60 essence**，而这正是 18 的 X10 与 X19 花了整节去堵的洞。**一个不推进会话的跳时间，是 Pillar 6 的测试后门。**

**R5 — 它经 20 的 `save()` 落盘，不自己写存储。**

```
if refused == null:
    saved = save(state').ok        # 20 的 save()，返回 {ok:true} 即已落盘（20 R14）
```

**22 不碰 `localStorage`**（20 是存储的唯一仲裁者，其 E14 / C-4）。`save()` 返回 `ok:false` 时本系统**不重试、不静默丢弃**——它把 `saved: false` 交回调用者，并由面板显示（E6）。

**R6 — 等价性检查：跳完必须与真实缺席逐字段相同。**

本系统在每次跳后**自动做一次自检**（不必等测试）：

```
1. 取跳前的 state 副本 state0
2. 在同一份 state0 上独立再算一次 simulate(state0, elapsedSeconds, tuning)
3. 断言两份 state' 与 outcome 深度相等
```

**这不是重复计算，这是本系统唯一的正确性证据。** 它抓的是「有人给 22 加了分支」这类错误——那种错误不会让任何东西崩溃，只会让所有测量悄悄失真。

> **自检失败时的行为**：面板显示红色错误（E5），`SkipResult` 带 `refused = 'self-check-failed'`，**且不落盘**。**一个不可信的测量比没有测量更坏**——它会说服你某条曲线是好的。

**R7 — 生产构建里它存在，但只能由 URL 参数打开。**

本项目所有 e2e 与 smoke 检查都跑在 `yarn build:single` 的产物上（`package.json`：`test:e2e: yarn build:single && playwright test`）。**编译期剥离会让本系统在自己的验收测试里不存在**，因此剥离去留被否掉（本文件 OQ1 记录了这次裁定）。

形状照 `?manual=1` 的先例（`src/hook.ts:48`）：

| 参数 | 效果 |
|---|---|
| `?debug=1` | 暴露 `window.game.skip(n, unit)` 与诊断面板 |
| `?cheat=1` | 额外暴露玩家侧入口（**仅 DEV 构建**，见 R8） |
| 都没有 | `window.game.skip` 是 `undefined`；面板不渲染 |

**R8 — `?cheat=1` 只在 DEV 构建里生效。**

```
if (import.meta.env.DEV && params.get('cheat') === '1') { ... }
```

**这是本系统唯一一处使用 `import.meta.env.DEV`。** 它守的是「玩家能不能用」，不是「代码在不在」：生产包里 `?cheat=1` 什么都不做，因为该分支的条件恒假。

> **知识缺口（不得假定）**：`docs/engine-reference/web/` **未覆盖 `import.meta.env.DEV` 的语义**——该目录只有 `import.meta.url` 在 UMD/IIFE 下变成 `undefined` 这一条相关记录。Vite 的 `import.meta.env` 是**编译期替换的常量**这一行为，本文件**不声称已对照 pin 住的版本文档核实**（`skill-authoring.md` 义务 4）。实现前须实测：用 `yarn build` 后 grep 产物，确认 `?cheat=1` 分支被消除或恒假。**若实测发现它不被消除，R8 的保证不成立，须改用运行时白名单。**

**R9 — 跳时间不做任何一件玩家做的事。**

它**不**开箱（11/21）、**不**提交配装（8）、**不**分配属性点（12）、**不**改随从姿态（14）。它只跑缺席。**要测「开箱后的状态」，先跳时间、再正常开箱**——两个动作分开，各自可归因。

**为什么这条是硬的**：若跳时间顺手开箱，那么「宝箱的 essence 产出」这项测量里就混进了开箱时机，而开箱时机本身就是被 X19 改过的规则。**一个同时改两件事的工具，量不出其中任何一件。**

**R10 — 它不推进 `level` 之外任何它不该碰的东西，且不提供「跳完后修正」的能力。**

没有 `resetSave()`、没有 `setFloor(10)`、没有 `giveEssence(n)`。**要测第 10 层，就跳够时间走到第 10 层。** 一个能直接设 `floor` 的工具，测的是「设过 floor 之后的行为」；一个跳过时间走到的第 10 层，测的是玩家的第 10 层。

> **如果跳不到呢？** 那本身就是一个发现：说明按设计玩家也到不了。**这是本系统最有用的一次失败。**

### States and Transitions

**本系统没有持久状态。** 它有一次调用的局部状态，与三个表面的开关。

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| 启动（`?debug=1`） | 22 被加载，`window.game.skip` 被装配 | **ready** | 面板可渲染，不跑任何模拟 |
| 启动（无参数） | — | **absent** | `window.game.skip === undefined`；面板不挂载 |
| ready | `skip(n, unit)` 被调用，`n ≤ 0` | ready | 零推进，**不调 `simulate`**，不落盘（E1） |
| ready | `skip(n, unit)`，钳制后 `elapsedSeconds > 0` | **simulating** | 调 `simulate`（R2） |
| simulating | `simulate` 返回 | **self-checking** | 独立重算一次并比对（R6） |
| self-checking | 一致 | **committing** | 推进 `session`（R4）→ `save()`（R5） |
| self-checking | 不一致 | **refused** | 显示红色错误、不落盘、`saved: false`（E5） |
| committing | `save().ok === true` | ready | 面板显示本次结果与新的存档状态 |
| committing | `save().ok === false` | **save-failed** | 显示失败原因与 `raw`（20 的 R8）；**不重试** |
| ready / save-failed | 再次 `skip(...)` | simulating | 允许——上一次失败不锁死工具 |

**不变式**：

- **`elapsedSeconds ≤ MAX_ABSENCE_SEC` 恒成立**（R3 在调用前钳制）。
- **`currentSessionId` 一次 `skip` 至多推进一级**（R4；与 20 的启动不变式同形）。
- **`lastSeenAt` 单调不减**（R4 用 `lastSeenAt + elapsedSeconds`，不是 `Date.now()`）。
- **不落盘的跳不改变任何持久字段**——`refused` 与 `save-failed` 两个终态下，存档与跳前逐字节相同。
- **本系统从不读 `Date.now`**（R4 用存档里的 `lastSeenAt` 做锚点）。

### Interactions with Other Systems

| 系统 | 硬/软 | 本系统调它 / 给它什么 | 双向性 |
|---|---|---|---|
| **18** offline-simulation | **硬（上游）** | 调 `simulate(state, elapsedSeconds, tuning)`；消费 `{state', outcome, diagnoses}` | ✅ 18 的 Interactions 已并列「启动路径 / 系统 22」两个 `elapsedSeconds` 来源 |
| **20** save-persistence | **硬（上游）** | 调 `load()` / `save()`；读写 `session` 片（`lastSeenAt` / `currentSessionId`） | ⚠ 20 的 Dependencies **尚未列本系统**——回填见 X2 |
| **2** counter-rng | **软（上游，只读）** | 面板显示 `rng.cursor` 与 `rng.seed` | ✅ 2 的 598 行明写「调试面板显示随机状态，归系统 22」 |
| **17** failure-diagnosis | **软（上游，经 18）** | 面板渲染 `diagnoses[0]` 的完整 `Diagnosis`（21 只读标量） | ✅ 18 的 R1 已声明 `diagnoses` 是给 22 的 |
| **4** floor-and-boss-definitions | **软（只读）** | 面板显示 `levelCap` 与本层 band，供 curve 判读 | ✅ 只读，不改 |
| **7** xp-and-levels | **软（只读）** | 面板显示 `level` / `xp` / `xpToNext` | ✅ 只读 |
| **16** run-progression-stall-and-band-gate | **软（只读）** | 面板显示 `consecutiveBossLosses` / `checksThisAbsence` / `cleared` | ✅ 只读 |
| **21** return-summary-panel | **无** | 不调用。**跳时间不弹 21 的面板** | ✅ 21 是玩家界面，22 是开发面板 |

**本系统要求上游做的**：

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **18** | `simulate` 是纯函数且可被任意调用方调用 | 22 的每次跳都会与真实缺席不同，工具失效（R2） |
| **18** | 返回 `diagnoses[]`（0–1 条完整 `Diagnosis`） | 面板无法显示败因，只剩标量 |
| **20** | `save()` 返回 `{ok:true}` 即已落盘（R14） | 22 无法判断这次跳是否真的写进去了 |
| **20** | `session` 片可被读、且 22 能构造新的 `lastSeenAt` / `currentSessionId` | 无法做 R4 的等价推进 |
| **18 / 20** | 都**不读 `Date.now`**（18 R1、20 的 F1 用 `max()`） | 22 用 `lastSeenAt + elapsedSeconds` 做锚点会与它们不一致 |

**本系统承诺给上游的**：

| 上游 | 承诺 |
|---|---|
| **18** | 走**同一个** `simulate`，不复制一份推进循环（R2） |
| **20** | 只经 `save()` 落盘，从不直接碰 `localStorage`（R5） |
| **20** | 一次 `skip` 至多推进一级 `currentSessionId`，且 `lastSeenAt` 单调不减（R4） |
| **所有** | 生产构建里 `?debug=1` 之外不可达；`?cheat=1` 只在 DEV 生效（R7/R8） |
| **21** | 永不替 21 渲染、不弹 21 的面板（R9 的立场延伸） |

## Formulas

**本系统只有三条公式，且都不是游戏规则**——它们是「怎么把秒数变成一次跳」「怎么把跳的结果读成一条曲线」「一次跳要跑多久」。**游戏规则一条都不在这里**（R1）。

三条字面量已在 Python 中复算（2026-12-12）。

### F1 — 时长换算与钳制

The skipSeconds formula is defined as:

```
skipSeconds(n, unit) = clamp(unitSeconds(unit) × n, 0, MAX_ABSENCE_SEC)

unitSeconds: 's' → 1
             'm' → 60
             'h' → 3600
             'd' → 86400
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `n` | number | 0 – 1000 | 调用方（控制台 / 面板输入） | 跳几个单位 |
| `unit` | enum | `'s' \| 'm' \| 'h' \| 'd'` | 调用方 | 单位；默认 `'h'` |
| `MAX_ABSENCE_SEC` | int | **604800** | **系统 18**（registry，锁定） | 一周；与 20 的钳制同值 |
| `skipSeconds` | int | 0 – 604800 | calculated | 交给 18 的 `elapsedSeconds` |

**输出范围：** `0 – 604800`。`n ≤ 0` → `0`（零推进，不调 `simulate`，E1）。`unitSeconds(unit) × n` 超过 604800 → **钳到 604800 并把 `clamped: true` 带回**（E2），让调用者知道「你要的不是你得到的」。

**示例：**

| 输入 | `unitSeconds × n` | 结果 | 备注 |
|---|---|---|---|
| `skip(8, 'h')` | 28 800 | **28 800** | 8 h 锚点（18 的 F1：恰好 12 层） |
| `skip(1, 'd')` | 86 400 | **86 400** | 一天 |
| `skip(7, 'd')` | 604 800 | **604 800** | 恰好等于上界，**不触发钳制** |
| `skip(8, 'd')` | 691 200 | **604 800**，`clamped: true` | 超过一周；E2 |
| `skip(5400, 's')` | 5 400 | **5 400** | 1.5 h；可用于细粒度探针 |
| `skip(0, 'h')` | 0 | **0** | E1：不调 `simulate` |

**不变式：** `skipSeconds ≤ MAX_ABSENCE_SEC` 恒成立——**钳制发生在调用 `simulate` 之前**（R3），所以 18 的 E13 永远看不到越界的输入。

> **为什么用 `MAX_ABSENCE_SEC` 而不是自己定一个上界**：目标是「测玩家的曲线」。玩家能到的最远处就是 `MAX_ABSENCE_SEC`；一个能跳 30 天的工具会产出玩家永远看不到的状态，那个状态上的任何数都不能回答 Pillar 6 的问题。

### F2 — band-cap 利用率（本系统存在的理由）

The capUtilization formula is defined as:

```
capUtilization(band) = (ENCOUNTER_COUNT × FLOORS_PER_BAND × xpReward) / bandXpCost(band)

bandXpCost:  band 0 → 7 600
             band 1 → 9 800      (×1.29)
             band 2 → 13 800     (×1.41)
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `ENCOUNTER_COUNT` | int | **10** | 系统 10（registry，锁定） | 每层遭遇数 |
| `FLOORS_PER_BAND` | int | **5** | 系统 4 | 每个 band 的层数（15 层 / 3 band） |
| `xpReward` | int | 0 – 400 | 系统 4（`EnemyRow.xpReward`） | 单场遭遇的 XP；**当前未定价**（7 的 OQ3） |
| `bandXpCost(band)` | int | 7 600 / 9 800 / 13 800 | 系统 7（F1 的累计表） | 打满一个 band 所需的累计 XP |
| `capUtilization` | float | 0 – 1+ | calculated | 正常打完一个 band 时，等级到了 cap 的百分之几 |

**输出范围：** `0 – 1+`。**判据（概念 563 与 7 的 registry notes）：目标 0.70 – 0.90。** `< 0.70` → 曲线太松，`level_cap` 在游戏里从不撞顶，Pillar 6 的机制隐形；`> 0.90` → 曲线太紧，cap 本身成了墙，而墙只该出现在 Boss 上。

**示例**（`ENCOUNTER_COUNT × FLOORS_PER_BAND = 50` 场/band）：

| `xpReward` | band 0 | band 1 | band 2 | 判读 |
|---|---|---|---|---|
| **40**（7 的 `XP_BASE` 字面「40 XP = 一级」） | **26.3%** | 20.4% | 14.5% | ❌ 三个 band 全部太松；**cap 在游戏里从不撞顶** |
| **122** | **80.3%** | 62.2% | 44.2% | ⚠️ band 0 合格，band 1/2 太松 |
| **157** | 103% | **80.1%** | 56.9% | ⚠️ band 0 太紧（cap 成墙），band 2 仍太松 |
| **221** | 145% | 113% | **80.1%** | ❌ band 0/1 全部太紧 |

**这张表是本系统的第一份产出，而且它已经是一个发现**：**单一的全局 `xpReward` 无法让三个 band 同时落在 70–90%**，因为 `bandXpCost` 每 band 增长 29–41% 而每 band 的遭遇数恒定（50）。要么 `xpReward` 随 band 增长（把 `band` 作为定价输入），要么 `ENCOUNTER_COUNT` 随 band 增长。**这是系统 4 与系统 10 的联合作业，本系统只提供判据与测量**——记为 **OQ3**。

> **本系统不决定 `xpReward`，也不决定曲线形态。** 它只把「打一个 band 到 cap 的百分之几」这个数**量出来**。上表用的是概念与 registry 已锁定的字面量，不需要跳时间就能算；**需要跳时间的是下一层的验证**：真实战斗的 XP 收入是否等于 `ENCOUNTER_COUNT × xpReward`（`timeout`/`permastunned` 给 0 XP，缺席可能大量超时）。

### F3 — 一次跳要跑多久

The skipDurationBound formula is defined as:

```
simulatedSeconds = min(skipSeconds, (FLOOR_COUNT − floor + 1) × floorTimeSecMax)

primitiveCalls ≤ 30 × (FLOOR_COUNT − floor + 1)          # 20 房间 + 10 遭遇
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `skipSeconds` | int | 0 – 604800 | F1 | 本次跳的秒数 |
| `FLOOR_COUNT` | int | **15** | 系统 4 | 总层数 |
| `floor` | int | 1 – 15 | `progression` | 跳前所在层 |
| `floorTimeSecMax` | int | **2 800**（`TIMEOUT_SEC = 60`）；**3 400**（120） | 18 的 F4 | 单层最长耗时 |
| `simulatedSeconds` | int | 0 – 51 000 | calculated | 实际被模拟的秒数 |
| `primitiveCalls` | int | 0 – 450 | calculated | 10 的 `advanceOneSecond` 调用上界 |

**输出范围：** `simulatedSeconds ∈ [0, 51 000]`（`floor = 1`、`TIMEOUT_SEC = 120`）；`primitiveCalls ∈ [0, 450]`。**两者都与 `skipSeconds` 的上界 604 800 无关**——这是 18 的 F4 的循环上界在本系统上的直接推论。

**示例：**

| `skipSeconds` | `floor` | `simulatedSeconds` | 含义 |
|---|---|---|---|
| 28 800（8 h） | 1 | **28 800** | 时间先耗尽（18：走 12 层）|
| 604 800（7 d） | 1 | **42 000** | 道路先耗尽（`floor-cap`）；**其余 562 800 s 是死时间** |
| 604 800（7 d） | 1，`TIMEOUT_SEC = 120` | **51 000** | 同上，超时上界抬高 |
| 5 400（1.5 h） | 12 | **5 400** | 细粒度探针，走不满一层 |

**不变式：** 一次跳的耗时**不随 `skipSeconds` 线性增长**。`skip(8, 'd')` 与 `skip(14, 'd')` 在 `floor = 1` 上跑的是**同一段 42 000 秒**，因此面板必须显示 `simulatedSeconds` 而不只是 `skipSeconds`（E2 的同一条理由）。

> **这是 `skipSeconds` 与 `simulatedSeconds` 必须分开显示的唯一原因。** 一个只显示「跳了 8 天」的面板会让人以为跑了 8 天；实际它跑了 11.67 小时就停了，而**测出来的曲线是 11.67 小时的曲线**。这个区别在 `level_cap` 校准里是决定性的。

## Dependencies

**上游（硬，2 个）**

| 系统 | 依赖类型 | 本系统用的接口 | 状态 |
|---|---|---|---|
| **18** offline-simulation | **硬** | `simulate(state, elapsedSeconds, tuning) -> {state', outcome, diagnoses}`；`MAX_ABSENCE_SEC = 604800` | ✅ In Review |
| **20** save-persistence | **硬** | `load()` / `save()`；`session` 片的 `lastSeenAt` / `currentSessionId`；`ABSENCE_THRESHOLD_SEC = 60`；`save()` 返回 `{ok:true}` 即已落盘（R14） | ✅ |

**上游（软，只读，5 个）**

| 系统 | 依赖类型 | 本系统读它什么 | 状态 |
|---|---|---|---|
| **2** counter-rng | **软** | `rng.cursor` / `rng.seed`（面板显示；2 的 598 行明写此需求归 22） | ✅ |
| **4** floor-and-boss-definitions | **软** | `levelCap`、`bandIndex`、`FLOOR_COUNT = 15`、`EnemyRow.xpReward`（F2 的输入） | ✅ In Review |
| **7** xp-and-levels | **软** | `level` / `xp` / `xpToNext`；F1 的累计表（`bandXpCost`） | ✅ |
| **16** run-progression-stall-and-band-gate | **软** | `consecutiveBossLosses` / `checksThisAbsence` / `cleared` | ✅ In Review |
| **17** failure-diagnosis | **软（经 18）** | `diagnoses[0]` 的完整 `Diagnosis`（21 只读标量） | ✅ In Review |

**下游：无。** 本系统是全项目**唯一没有下游**的系统——没有任何系统依赖它，因为它不进生产路径的数据流。

**本系统要求上游做的**：

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **18** | `simulate` 可被任意调用方调用，且纯（无时钟、无 `Math.random`） | 每次跳都与真实缺席不同，工具失效（R2） |
| **18** | 返回 `diagnoses[]`（0–1 条完整 `Diagnosis`） | 面板只剩标量，败因不可读 |
| **20** | `save()` 的 `{ok:true}` 语义是「已落盘」（R14） | 22 无法判断这次跳是否真的写进去 |
| **20** | `session` 片字段可读，且调用方可构造新值 | 无法做 R4 的等价推进 |
| **20** | `load()` 在启动前已调用一次 | 22 拿到的是未迁移的原始状态 |

**本系统承诺给上游的**：

| 上游 | 承诺 |
|---|---|
| **18** | 走同一个 `simulate`，**不复制推进循环**（R2） |
| **20** | 只经 `save()` 落盘，**从不直接碰 `localStorage`**（R5） |
| **20** | 一次 `skip` 至多推进一级 `currentSessionId`（R4），且不接进启动序列（E4） |
| **21** | 不渲染玩家面板、不弹 21 的界面（R9） |
| **所有** | 生产构建里只有 `?debug=1` 可达；`?cheat=1` 仅 DEV（R7/R8） |

**已知的上游缺陷（本系统不能修，只能记录）**

| ID | 缺陷 | 影响本系统？ |
|---|---|---|
| **18 的 X13** | 10 尚无 `advanceOneSecond` 逐秒原语 | **是** —— 18 的实现被阻塞，22 也就无法实现 |
| **18 的 X14 / X15** | 11 无 `accumulateChests`、13 无 `applyOverflow` | **是（间接）** —— 18 跑不通，22 拿不到结果 |
| **4 的 X3 / 7 的 OQ3** | `EnemyRow.xpReward` 未定价 | **是** —— F2 只能用 40/122/157/221 四档假设计算，无法定论 |
| **20 的 Dependencies** | 尚未列本系统为下游 | **否** —— 只是双向性缺口，回填见 X2 |

## Tuning Knobs

**本系统只有一个真旋钮，且它不是数值旋钮——它是「谁能打开它」。**

| 旋钮 | 值 | 归属 | 安全范围 | 调大 | 调小 |
|---|---|---|---|---|---|
| `DEBUG_PARAM` | `'debug'` | **本系统** | 固定，不可调 | 改它会断开已有的 e2e 检查与开发者习惯 | — |
| `CHEAT_PARAM` | `'cheat'` | **本系统** | 固定，不可调 | 同上 | — |

**不动的量**（它们看起来像旋钮，实际不是）：

| 量 | 值 | 为什么不是旋钮 |
|---|---|---|
| `MAX_ABSENCE_SEC` | 604 800 | 系统 18 声明、20 执行；22 只是钳制到同一个值（R3/F1） |
| `ABSENCE_THRESHOLD_SEC` | 60 | 系统 20；22 读它判断是否推进会话（R4） |
| `FLOOR_COUNT` | 15 | 系统 4 |
| `ENCOUNTER_COUNT` | 10 | 系统 10 |
| `UNITS` | `s / m / h / d` | 换算常量，不是设计值（F1） |

**为什么只有两个字符串旋钮**：本系统**不携带任何游戏数值**——它的全部数值行为都由 18 的 F4 与 20 的 F1 决定。**若 22 自己有一个「跳多远」的默认值旋钮，它就会变成「默认缺席长度」的第二个真相来源**，而那个长度属于玩家行为，不属于工具。

> **`DEBUG_PARAM` / `CHEAT_PARAM` 标为「不可调」是设计决定**：它们出现在 e2e 检查、开发者脚本与本文档的每一处 AC 里。改一个字符串会静默让全部检查失效，而**失效的检查看起来像通过**（`skill-authoring.md` 义务 3）。

## Cross-References

**X1 — 本系统选择的门禁方式是运行时 URL 参数，而不是编译期剥离。**（本会话裁定，2026-12-12）

初稿裁定「编译期剥离（`import.meta.env.DEV`）+ 静态 AC」。**该裁定在本项目的构建管道下不可实现**：`package.json` 的 `test:e2e` 与 `smoke` 都是 `yarn build:single && playwright test`，即**所有端到端检查跑在生产产物上**。编译期剥离会把本系统从那份产物里移除，其 AC 永远无法通过。改用 `?debug=1`，形状照 `?manual=1`（`src/hook.ts:48`）的先例。

**需回填**：无。**这是本文件自己的决定，不欠上游。**

**X2 — 系统 20 的 Dependencies 尚未列本系统。**（本会话发现，2026-12-12）

20 的 Interactions 表列了 18 / 19 / 21 作为下游，**没有 22**。而本系统读它的 `session` 片、调它的 `save()`。**需回填**：20 的 Dependencies 下游表加一行 `22 debug-time-skip`（读 `session`、调 `save()`）。

**X3 — 系统 18 的 `MAX_ABSENCE_SEC` 与 20 的钳制必须同值。**（本会话核对，2026-12-12）

18 声明 `MAX_ABSENCE_SEC = 604800`（registry 锁定），20 的 F1 用 `min(absent, MAX_ABSENCE_SEC)` 钳制。本系统的 F1 钳到同一个数。**三处同值，任一改动须同时改三处。** 这不是新缺陷，是**登记**——它现在有第三个使用点。

**X4 — `EnemyRow.xpReward` 未定价，F2 的判据暂时无法定论。**（对齐 4 的 X3 / 7 的 OQ3，2026-12-12）

F2 的表用 40 / 122 / 157 / 221 四档假设演示判据，**结论是「单一全局 `xpReward` 无法让三个 band 同时落在 70–90%」**。这需要 4 与 10 联合决定（`xpReward` 随 band 增长，或 `ENCOUNTER_COUNT` 随 band 增长）。**本系统只提供判据与测量，不决定。** 这是 OQ3。

**X5 — 2 的随机状态面板需求与 `return-summary.md:105` 的「重看缺席摘要」需求，在本系统合并落地。**（本会话，2026-12-12）

两处分散的需求落在同一块面板上（UI Requirements 第 3 与第 5 行）。**这不是巧合**：它们都是「开发者在跳时间之后想立刻看到的东西」。合并后无冲突。

## Acceptance Criteria

**24 条，分 6 组。** 〔Unit〕是纯函数测试（可离线、无 DOM），〔Integration〕需要 18 与 20 的真实实现，〔e2e〕跑在 `yarn build:single` 的产物上，〔Static〕是源码/产物扫描。〔Manual〕需要人看一眼面板。

### Group A — 只注入时间，不模拟（R1 / R2）

1. **GIVEN** 系统 22 的完整源码，**WHEN** 搜索游戏规则的实现（`dropOne`、`resolveFloorCombat`、`grantXP`、`admit`、`allocEvent` 的直接调用），**THEN** 无匹配；所有游戏状态的推进都来自 `simulate` 的返回值。〔Static〕
2. **GIVEN** 一次 `skip(8, 'h')`，**WHEN** 记录全部被调用的上游函数，**THEN** 恰有一次 `simulate` 调用，且 22 自己调 `advanceOneSecond` / `onCombatResult` / `admit` / `grantXP` / `accumulateChests` **零次**。〔Integration〕
3. **GIVEN** 系统 22 的源码，**WHEN** 搜索 `stepFloor` / `resolveFloorCombat` / `dropOne`，**THEN** 无匹配（22 不复制 18 的推进循环）。〔Static〕

### Group B — 时长换算与钳制（F1 / R3）

4. **GIVEN** `skip(8, 'h')`，**WHEN** 换算，**THEN** `skipSeconds = 28800`、`clamped = false`。〔Unit〕
5. **GIVEN** `skip(7, 'd')`，**WHEN** 换算，**THEN** `skipSeconds = 604800`、`clamped = false`（**恰好等于上界不算钳制**）。〔Unit〕
6. **GIVEN** `skip(8, 'd')`，**WHEN** 换算，**THEN** `skipSeconds = 604800`、`clamped = true`。〔Unit〕
7. **GIVEN** `skip(1, 'd')`、`skip(5400, 's')`、`skip(90, 'm')`，**WHEN** 换算，**THEN** 分别为 86400 / 5400 / 5400。〔Unit〕
8. **GIVEN** 任一 `(n, unit)`，**WHEN** 换算，**THEN** `skipSeconds ∈ [0, 604800]` 恒成立（边界值测试：`n = 0`、`n = 1000, unit = 'd'`）。〔Unit〕

### Group C — 会话推进与落盘（R4 / R5 / 20 的不变式）

9. **GIVEN** `session.lastSeenAt = T`、`currentSessionId = 3`，**WHEN** `skip(8, 'h')`，**THEN** `currentSessionId = 4`、`lastSeenAt = T + 28800`、存档被 `save()` 写一次。〔Integration〕
10. **GIVEN** `skip(30, 's')`（`< ABSENCE_THRESHOLD_SEC = 60`），**WHEN** 换算与推进，**THEN** `currentSessionId` **不变**、`lastSeenAt += 30`、`simulate` **被调用**（22 不是启动路径，60 秒门槛只决定换不换会话，不决定跑不跑模拟——见 OQ2）。〔Integration〕
11. **GIVEN** 一次 `skip`，**WHEN** 检查 `currentSessionId` 的变化量，**THEN** 至多 `+1`。〔Unit〕
12. **GIVEN** 一次 `skip`，**WHEN** 检查 `lastSeenAt`，**THEN** 单调不减，且**不等于 `Date.now()`**（R4 用 `lastSeenAt + elapsedSeconds` 做锚点）。〔Unit〕
13. **GIVEN** 系统 22 的源码，**WHEN** 搜索 `localStorage` / `sessionStorage`，**THEN** 无匹配（R5：只经 20 的 `save()`）。〔Static〕
14. **GIVEN** `save()` 返回 `{ok:false}`，**WHEN** `skip` 结束，**THEN** `saved = false`、`refused = 'save-failed'`、**内存中的 `state'` 仍然有效**（下一次 `skip` 从它出发，E3）。〔Integration〕

### Group D — 等价性与自检（R6）

15. **GIVEN** 同一 `state0` 与 `elapsedSeconds`，**WHEN** 一次经 22 的 `skip`、一次直接调 `simulate(state0, elapsedSeconds, tuning)`，**THEN** 两份 `state'` 与 `outcome` **深度相等**（逐字段）。〔Integration〕〔Replay〕
16. **GIVEN** 自检时两次结果不一致（注入一次故意偏移），**WHEN** `skip` 结束，**THEN** `refused = 'self-check-failed'`、`saved = false`、**存档未被修改**（逐字节相同）。〔Integration〕
17. **GIVEN** 自检通过，**WHEN** 检查 `SkipResult`，**THEN** `refused === null` 且 `saved === true`。〔Unit〕

### Group E — 边界与错误（E1–E12）

18. **GIVEN** `skip(0, 'h')` 或 `skip(-1, 'h')`，**WHEN** 调用，**THEN** `simulate` **零次调用**、`save()` **零次调用**、`currentSessionId` 不变（E1）。〔Unit〕
19. **GIVEN** 存档 `floor = 16`（损坏），**WHEN** `skip`，**THEN** `RangeError('save-floor-out-of-range')` **冒泡**（不吞），面板显示错误原文（E10）。〔Integration〕
20. **GIVEN** 存档 `cleared = true`，**WHEN** `skip(8, 'h')`，**THEN** `outcome.stopReason = 'floor-cap'`、`simulatedSeconds = 0`、**22 不特判**（E7）。〔Integration〕
21. **GIVEN** 存档 `submittedBuild = null`，**WHEN** `skip(8, 'h')`，**THEN** 队伍走到 Boss 层后以 `no-submitted-build` 停；22 **不替玩家提交配装**（E8 / R9）。〔Integration〕
22. **GIVEN** `skip(604800)`（7 d）从 `floor = 1`，**WHEN** 结束，**THEN** `simulatedSeconds ≤ 42000`（`TIMEOUT_SEC = 60`）或 `≤ 51000`（120），**且面板同时显示 `skipSeconds` 与 `simulatedSeconds`**（F3 / E2）。〔Integration〕

### Group F — 门禁与不可达（R7 / R8）

23. **GIVEN** `yarn build:single` 的产物，**WHEN** 以 `?manual=1&debug=1` 打开，**THEN** `window.game.skip` 是函数、面板挂载（E11）；**WHEN** 以无参数打开，**THEN** `window.game.skip === undefined`、面板不挂载。〔e2e〕
24. **GIVEN** 生产构建（`yarn build`）的产物，**WHEN** 以 `?cheat=1` 打开，**THEN** `window.game.cheat === undefined`；**WHEN** `yarn dev` 的服务器以 `?cheat=1` 打开，**THEN** `window.game.cheat` 存在。**两次构建各验一次**（R8 / E12）。〔e2e〕〔Manual〕

> **AC24 的已知风险**：它依赖 `import.meta.env.DEV` 在 `yarn build` 下被消除或恒假。**该行为未对照 pin 住的 Vite 8.3.4 文档核实**（`docs/engine-reference/web/` 未覆盖它，见 R8 的知识缺口）。**若实测发现它不被消除，AC24 失败，R8 须改用运行时白名单**——这条必须在实现时第一件事就验。


## Open Questions

**OQ1 — 门禁方式：运行时 URL 参数，已裁定（2026-12-12）。**

初稿选「编译期剥离 + 静态 AC」，`yarn build:single` 是 e2e 的产物，剥离会让本系统在自己的验收测试里不存在。**裁定改为 `?debug=1`（X1）。** 本条保留为记录——它是「检查怎么跑」反过来约束了「功能怎么建」的一个实例。

**阻塞？** 不阻塞（已裁定）。

**OQ2 — `skip` 是否该受 `ABSENCE_THRESHOLD_SEC = 60` 约束？**

AC10 现写「`skip(30, 's')` 仍调用 `simulate`、但不推进会话」。理由：22 不是启动路径，60 秒门槛在 20 的 R13 里是**启动**的条件（「这次启动要不要跑离线」），不是「缺席多短算缺席」的定义。

**但另一种读法也成立**：60 秒门槛描述的是「玩家离线的语义阈值」，22 跳 30 秒在语义上不构成一次缺席，因此不该跑。**这会影响 AC10**，并影响开发者能否做秒级探针。

**建议**：保持现状（跑模拟、不换会话）——秒级探针正是本系统的用途之一（18 的 `time-expired` 与宝箱边界的探针需要它）。

**阻塞？** 不阻塞实现；阻塞 AC10 的最终措辞。**需 20 的 R13 复核一次。**

**OQ3 — 单一全局 `xpReward` 无法让三个 band 同时落在 70–90%（F2 的表）。**

`bandXpCost` 每 band 增长 29–41%，而每 band 的遭遇数恒定（`ENCOUNTER_COUNT × FLOORS_PER_BAND = 50`）。**这不是本系统能修的**：`xpReward` 归系统 4，`ENCOUNTER_COUNT` 归系统 10，`bandXpCost` 归系统 7。

**这是本系统最有用的一次产出**：它在写代码之前就把「band-cap 校准」这件事从「调一个数」变成了「调两个系统的耦合」。**建议在 Stage A 用本系统实测确认后，与 4 / 10 / 7 的复核一起处理。**

**阻塞？** 不阻塞 22 的实现；阻塞「`level_cap` 曲线是否成立」这个 Pillar 6 的核心问题。

**OQ4 — 面板是否需要历史（多次跳的记录）？**

现在只显示「本次跳」与「当前存档状态」。开发者做 band-cap 校准时会连跳多次，历史能省掉手抄。

**代价**：历史需要一个内存数组 + 一个「清空」按钮，且**不得进存档**（它是会话内的，与 20 的 `session` 片无关）。

**建议**：MVP 不做。连跳的记录可以看控制台（`skip` 返回值里就有 `outcome`）。

**阻塞？** 不阻塞。

**OQ5 — `?cheat=1` 具体提供什么？**

R8 只规定了「仅 DEV 生效」，没规定它暴露什么。可能的形状：`window.game.cheat.setFloor(n)` / `giveEssence(n)` / `unlockAll()`。

**这与 R10 直接冲突**——R10 说「不提供跳完后修正的能力」。**两种读法**：(a) `?cheat=1` 是一个与 `skip` 平行的、明确标记为作弊的入口，R10 只约束 `skip`；(b) R10 覆盖全部本系统的能力，`?cheat=1` 只提供「跳更长的时长」这类无害放宽。

**建议**：**取 (b)**，且 `?cheat=1` 只做一件事——把 `skip` 暴露给非开发者（面板换成最简形状）。理由：R10 的论证（「一个能直接设 `floor` 的工具，测的是设过 floor 之后的行为」）与「开发者还是玩家按的按钮」无关。

**阻塞？** 不阻塞实现；阻塞 AC24 的完整措辞与 R8 的展开。

**OQ6 — `simulate` 的 `tuning` 参数从哪来？**

18 的 R1 在 2026-12-12 加了 `tuning: SimTuning`（注入 `TIMEOUT_SEC` 等）。22 要传它，就必须有一个来源。**可能是** `data/config.json`（与 `src/main.ts` 的 `tuning` 同源）。

**需 18 与 6 确认** `SimTuning` 的字段集与来源。若不确认，22 只能传一个默认值，而**一个默认值会让 F3 的 42 000 / 51 000 双上界无法被测到**。

**阻塞？** 阻塞 F3 的 AC22 的一半（`TIMEOUT_SEC = 120` 的那一支）。



<!-- ========== equipment-and-statblock.md ========== -->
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



<!-- ========== essence-and-dismantle.md ========== -->
## Summary

本系统是 essence 的**唯一写者**：它把溢出与手动拆解变成 essence，并用固定价目表把它换成装备上的确定性改动。它是 Pillar 6 的执行者——溢出的产出被压到每 200 件 1 essence，使「挂更久」比「主动玩」低一个数量级。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `item-and-affix-model`（3）、`loot-and-auto-pickup`（9）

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

> **这是 Pillar 6 的机制核心，不是细节。** 若不加这条，日回归玩家每次回来手动拆 60 件 = 60 essence，加上溢出 10.55，约 70.5/天，120 采购只需 1.7 天（系统 3 第 142 行已量化）。加上这条后，那 60 件按 0.005 计 = 0.3 essence。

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
| 任意 | 溢出 `n` 件 | 累加 | `{e,r} = overflowYield(acc,n)`；`value += e`；`accumulator = r` |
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
| **18** offline-simulation | 在 C-3 链里调本系统结算溢出 | ⚠ 18 未设计 |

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
| 系统 18 必须只调一次 | 双记 |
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
| `n` | int | ≥ 0 | 系统 19 | 本次走溢出通道的件数 |
| `OVERFLOW_BATCH` | int | 200 | constant（本系统） | 每 200 件记 1 |

**Output Range:** essence `0 … floor((199+n)/200)`；remainder `0 … 199`。
**Example:** `acc = 0, n = 2110` → `{essence: 10, remainder: 110}`（一天稳态）。

**边界:**

| 输入 | 结果 |
|---|---|
| `(0, 0)` | `{0, 0}` |
| `(0, 199)` | `{0, 199}` |
| `(0, 200)` | `{1, 0}` |
| `(150, 30)` 然后 `(180, 30)` | `{0,180}` 然后 `{1,10}` → 合计 **1**，不是 2 |
| `(110, 2110)` | `{11, 20}` |

**不变量:** remainder 恒在 `[0,199]`；同输入同输出；**一条 `n` 序列的总产出与一次性传入相同**（这是整数累加器的意义）。

### F2 — 稳态与主动/被动的比值

The `essenceRate` formula is defined as:

```
passivePerDay   = LOOT_DAILY_RATE / OVERFLOW_BATCH
activePerSession = ACTIVE_ITEMS_PER_SESSION × MANUAL_DISMANTLE_THIS_SESSION
daysPerPurchase  = PURCHASE_COST / passivePerDay
sessionsPerPurchase = PURCHASE_COST / activePerSession
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `LOOT_DAILY_RATE` | int | 2110 | 概念第 390 / 514 行 | 稳态溢出件数/天 |
| `ACTIVE_ITEMS_PER_SESSION` | int | ~20 | 概念第 522 行 | 一次 2 小时会话新拾取件数 |
| `PURCHASE_COST` | int | 120 | constant（本系统） | 升档或定向一次 |

**Output Range:** `passivePerDay = 10.55`；`activePerSession = 20`；`daysPerPurchase = 11.37`；`sessionsPerPurchase = 6`。
**Example:** 120 / 10.55 = **11.37 天**被动；120 / 20 = **6 个会话**（约 12 小时）主动。

**边界:**

| 输入 | 结果 |
|---|---|
| 被动（纯等待） | 11.37 天/次 |
| 主动（2h 会话） | 6 次/采购 = 12 h |
| **主动效率 vs 被动效率** | 10.0/h vs 0.440/h = **23×** |
| 日 0（背包首次装满） | `(2110−60)/200 = 10.25/天`（首日，非常态） |

**不变量:** 主动效率恒高于被动一个数量级以上（当前 23×）；若这个比值掉到 5× 以下，Pillar 6 在实践上失效。

> **23× 是本系统唯一的「设计证明」。** 概念第 524 行用它论证 Pillar 6 在实践上成立；系统 3 第 142 行用它证明「按出处定价」不可省。任何调价都必须重算这个比值。**实测灵敏度：**把 `PURCHASE_COST` 从 120 改到 60 或 240，比值**完全不变**（仍 23×）——因为价格同时缩放两者的「多少次/采购」。只有改 `OVERFLOW_BATCH` 才动比值：400 → 45×，200 → 23×，100 → 11×，**50 → 6×**。所以**价格是可调的，`OVERFLOW_BATCH` 才是不该轻动的那个**。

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

## Dependencies

**上游（2 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **3** item-and-affix-model | **硬** | `overflowYield`、`manualDismantleValue`；`spec` 定义；`makeItem` | ✅ 系统 3 第 177 / 410 / 504 行已列本系统并裁决唯一写者 |
| **9** loot-and-auto-pickup | **硬** | 掉落产出的件数 | ✅ 系统 9 已列 |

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
| 系统 19 必须传对 `n` 与 `provenance` | 跨回归物品按 1.0 拆，Pillar 6 的洞重开 |
| 系统 18 必须只调一次 | 双记 |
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
| 按出处定价 | Pillar 6 机制 | 去掉它 70.5/天，洞重开 |
| 整数累加器 | 复现性要求 | 浮点会破坏 `structuredClone` 往返 |
| 升档不升 PEN | 用户裁定 | 升了就把深破甲变成可购买 |
| 本系统是唯一写者 | 系统 3 第 410 行 | 两个写者 = 两个余额 |

**旋钮相互作用**：

| 配对 | 交互 |
|---|---|
| **`OVERFLOW_BATCH` ↔ Pillar 6** | 它是**唯一**能改变主动/被动比值的旋钮（实测：400→45×、200→23×、100→11×、50→6×）。`PURCHASE_COST` 改多少都不动比值。 |
| **`PURCHASE_COST` ↔ 概念第 68 行** | 概念要求玩家在「现在花 vs 攒着」之间犹豫。成本太低就没有这个犹豫。 |
| **`MAX_KBOOST` ↔ 系统 3 R4** | `kBoost` 让低稀有度能到达高 `k`，但**永不到达高 PEN**——这两条必须一起读，否则会误以为升档能替代传奇。 |
| **`MANUAL_DISMANTLE_THIS_SESSION` ↔ E1** | 提高这个值只对**本会话**物品生效；跨回归物品永远走 0.005。 |

**校准表**（改任何旋钮都要复核）：

| 时长 | 箱数/essence | 来源 |
|---|---|---|
| 8 h 被动 | `703 件 → floor(703/200) = 3` essence + 余 103 | 概念推导 |
| 24 h 被动 | `10.55` | 概念第 521 行 |
| 一次 2h 主动会话 | `≈20` | 概念第 522 行 |
| 120 采购（被动） | **11.37 天** | 概念第 521 行（11.7 是首日数） |
| 120 采购（主动） | **6 会话 ≈ 12 h** | 概念第 522 行 |
| 主动/被动比值 | **23×** | 概念第 524 行 |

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
| `game-concept.md` | 390 / 514 | 2,110 件/天 ← F2 的 `LOOT_DAILY_RATE` |
| `game-concept.md` | 513 / 521–524 | 0.005 / 1.0 / 120 / 11.7 天 / 23× ← F2 与校准表 |
| `game-concept.md` | 526 | 整数累加器，禁浮点 ← R2 |
| `game-concept.md` | 585 | 「升档 / 定向买词条，不做随机 reroll」← R4 / R5 |
| `game-concept.md` | 588 | 面板必须给标量 ← UI |
| `game-concept.md` | 676 | Boss 箱与 essence 是唯一过关的路 ← 水槽的定位 |
| `item-and-affix-model.md` | R8 / F5 | 扁平计价 + 按出处 ← R1 |
| `item-and-affix-model.md` | 410 | 本系统是 `essence.value` / `accumulator` 的唯一写者 ← R7 |
| `item-and-affix-model.md` | 142 | 按出处定价的量化（70.5/天 vs 1.7 天）← R3 / E1 |
| `item-and-affix-model.md` | 418 | 稳态 2,110 不是 2,050 ← F2 |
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
| 系统 18 必须只调一次 | 双记 |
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
| **AC5** | `(110, 2110)` → `{11, 20}` | 字面量 |
| **AC6** | 一条 `n` 序列的总产出 = 一次性传入同一总量 | 不变量 |
| **AC7** | remainder 恒在 `[0, 199]` | 类型 |
| **AC8** | 源码不含浮点 `0.005` 的算术（只用整数除法与取模） | `grep` |

### B 组 — 出处定价（R3、E1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC9** | `thisSession` 物品 → 1.0/件 | 字面量 |
| **AC10** | `carriedOver` 物品 → **走累加器**（0.005/件），不是 1.0 | 字面量 |
| **AC11** | 60 件跨回归物品误按 1.0 时，日产出会到 ~70.5——**回归测试必须钉住不是 1.0** | E1 |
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
| **OQ1** | **`ACTIVE_ITEMS_PER_SESSION = 20` 是概念里的估计，不是实测。** 23× 比值完全依赖它。若实测是 10，比值降到 12×；若是 40，升到 46×。 | Pillar 6 在实践上是否成立 | Stage A 实测 |
| **OQ2** | **`spec` 的字节预算是否需要系统 19 重新推导？** 系统 19 的背包上限推导用过「约 68 码元/件」，现在是 ~74（未指定）/ ~124（已指定）。60 格仍是 4.7 KB，**看起来没问题**，但没有正式重算。 | 系统 19 的上限论证 | 系统 19 设计时（X4） |
| **OQ3** | **升档是否该有次数上限（`MAX_KBOOST = 3`）之外的稀有度上限？** 当前 rare 升 3 次等价于 legendary 的 `k` 选择权，但便宜 360 而非掉落。是否让「升档到 k=4」比「掉落传奇」更划算？ | 掉落猎 vs 建造的经济平衡 | Stage A |
| **OQ4** | **`PURCHASE_COST` 在升档与定向之间是同一个 120。** 它们价值不同（升档永久放宽上限，定向只改一次分配），同一个价格可能不合理。 | 两种水槽的相对价值 | Stage A |
| **OQ5** | **物品被拆解后，`spec` 是否影响拆解价值？** 按 R1 它是扁平计价（不看形状），所以 `spec` **不应**影响——但一个花 120 打造的物品拆掉只值 1.0，是明显的损失。是否该有部分返还？ | 玩家是否会被惩罚尝试 | Stage A |

**不构成 open question 的三件事**：

- **升档不升破甲** —— 用户裁定 2026-12-07。
- **定向 = 玩家指定分配，不抽奖** —— 用户裁定 2026-12-07。
- **`spec` 是可选第五字段** —— 用户裁定 2026-12-07（已落地到系统 3）。

> **OQ5 是一个真实的玩家体验风险，不是一个细节。** 玩家花 120 打造一件装备，拆掉只得 1.0——这不是数值 bug，是**行为惩罚**：它教玩家「别尝试」。而整个 Pillar 4 要求玩家尝试。这个数需要在 Stage A 用真人验证，而不是由我在这里定一个返还率。



<!-- ========== failure-diagnosis.md ========== -->
## Summary

本系统把一次 **Boss 失败**翻译成**可读的缺口**：它读系统 15 的逐腿证据（`BossOutcome.checks[]`），输出「哪条腿不够、差多少、哪个机制在扩大这个差」。它**不判、不推荐、不持历史、无 RNG、无时钟**，所以离线路径不必有屏就能产出失败的轴。

它存在的理由是 **Pillar 5**：概念的成功阈值 3 要求 **≥60% 的测试者能不看提示、自己说出失败的轴**。它**只归因、不推荐**：会说「破甲把有效护甲 12 削到 7」，不会说「换哪件」。

> **Quick reference** — Layer: `Feature`（拓扑上是 Core；设计顺序排在 15 之后） · Priority: `MVP` · Key deps: `boss-build-check`（15）、`combat-resolution`（6）、`equipment-and-statblock`（8）

## Detailed Design

### Core Rules

**R1 — 本系统是纯函数：无时钟、无 RNG、无状态、不写 `GameState`。**

```ts
diagnose(input: DiagnosisInput) -> Diagnosis | null
```

它不读 `Date.now`、不掷随机、不取存档字段。**离线路径必须能调用它并拿到轴**。屏是消费者，不是本系统。

**R2 — Boss 一种入口（`kind='run'` 暂缓，见 OQ4）。**

输入 `BossOutcome.checks[]`。`Diagnosis` 按腿输出。**`kind='run'` 的完整诊断在本轮移出范围**：系统 18 只在 Boss 判败时调用，系统 10 从不为普通层失败暂停——**没有生产调用者**，且其公式不能与系统 6 逐位对齐。本系统保留 `kind` 字段以便未来扩展，但当前只接受 `'boss'`。

**R3 — `passed` 一律引用，绝不重算。**

```ts
leg.passed = checks[i].passed       # 原样转出
```

系统 15 第 260 行：*「系统 17 只用 `checks[]`，不重算」*。**若重算，诊断与判定分叉。** 本系统的重推导只用于**机制份额**（R4），且必须与上游逐位相等（R10）——这是对 15 那句的**明确限定**：引用 `passed`，重推导 `actual` 仅作自检与归因，绝不反过来改写 `passed`。

> **本文档早先误把这句话归给系统 6 第 636 行。** 系统 6 第 636 行是 UI 表的一行，只承诺 `outcome`。**「不重算」只出自系统 15。** 已更正。

**R4 — 归因用重推导，但只重推导「机制份额」，不重推导胜负。**

机制份额用**上游同一批纯函数**重推导，且只允许**逐个机制的加法分解**。一个机制的**份额**，等于「把该机制置为中性、其余不动」时该腿缺口的减少量：

| 机制 | 中性化后的取值 | 适用腿 |
|---|---|---|
| `enemyPen` | `incomingPEN = 0` | `survival` |
| `corrosion` | `corrosionOnset = null` | `survival`（`dual`） |
| `stanceIntercept` | `interceptPermille = 0` | `survival` |
| `stancePeriod` | `enemyPeriodPermille = 1000` | `survival` |
| `bossHeal` | `healPerSec = 0` | `heal`、`ttk` |
| `companion` | `COMPANION_DAMAGE = 0` | `heal`、`ttk` |

**这是「归因」而非「反事实」的分界。** 中性化一个机制后重算**同一条腿**，问的是「这个机制此刻贡献了多少」；它**不产出另一份配装**、不问「换成别的会不会过」。anti-pillar（**NOT 自动优化的配装**）约束的是后者。

> **姿态的两种机制永远不可能被报出。** `interceptPermille→0` 拿掉的是防御，`enemyPeriodPermille→1000` 让敌人打得更勤——两者的中性化都让腿**更差**，所以 `contribution(stance*)` 恒 ≤ 0，而 R7 只报正贡献。唯一会伤人的姿态机制（扰敌的 `enemyPenReduction`）系统 15 尚未消费（X1）。**因此本系统不说任何关于姿态的话**（X4）。

> **为什么份额不可相加。** `hitTaken` 是 `ceil` 的结果，机制之间不独立。**两个机制同时在场时份额不可直接相加**（不是线性系统）。所以本系统逐个机制单独中性化，**绝不做「破甲 45 + 腐蚀 15 = 60」这种求和**。

**R5 — 每条腿带实际值、阈值、单位；单位是腿的属性，不是渲染决定。**

| `leg` | `actual` | `threshold` | `unit` | 判据 |
|---|---|---|---|---|
| `survival` | 累计承受伤害 | `maxHp` | `damage` | `actual < threshold` 为过 |
| `ttk` | 击杀毫秒（`INFINITY` = 打不死） | `resolveTimeoutSec × 1000` | `ms` | `actual ≤ threshold` 为过 |
| `heal` | `netDpsMilli` | `0` | `milli‰/s` | `actual > 0` 为过 |

**单位必须由本系统给出，不能交给 UI 猜。** 系统 15 的 R5 已把 `unit` 写进 `checks[]`；本系统转出同一套字符串（`'damage'` / `'ms'` / `'milli‰/s'`）。UI 的显示格式（比率转百分比、毫秒转秒）归 25 / UX，但**契约里的单位是这几个机器码**。

> **`survival` 的 `actual` 是伤害，不是毫秒。** 系统 4 F6 曾把这个量叫 `takenMs`，改名 `damageTaken` 就是为了防这一处。

**R6 — 所有腿都算完、都输出，绝不短路。**

`checks[]` 已经是全量（15 F5）；本系统**保持全量**，包括**通过的腿**。

> **只报失败腿是省略的谎言。** `dual` 墙的 `survival ✓` 告诉玩家「你站得住，别再去堆血」。抹掉它，玩家会去改一个没问题的旋钮。

**R7 — 每条**失败**的腿：报「单独移除即可让该腿通过」的机制；多于一个时报共同致因。**

```
failedLegs = legs.filter(!l.passed)
for l in failedLegs:
    sufficient = activeMechanisms(l).filter(m => rederiveLeg(l, neutralise=m).passed)
    if sufficient non-empty:
        note = sufficient.maxBy(contribution)        # 唯一的 headline 机制
        coFaultCount = sufficient.length - 1          # 另有 N 项也足以通过
    else:
        positive = activeMechanisms(l).filter(m => contribution(l,m) > 0)
        note = positive.isEmpty ? null : positive.maxBy(contribution)
        coFaultCount = 0
```

- **只在 `passed === false` 的腿上出现**；通过的腿没有注脚。
- **`NOTE_COUNT_PER_LEG = 1`** 指**一个 headline 机制**；`coFaultCount` 是同一行的文字后缀（「另有 N 项也足以让此腿通过」），不是额外注脚对象。
- **可以没有**。若没有任何机制让腿翻转、也没有正贡献（玩家只是**原始数值不够**），`note` 缺省，腿只报读数——这是诚实的一种结果，不是失败。
- 份额为**负**的机制（在帮忙）**永远不被报**。

> **旧版的「占 45 点，占整个 5 点缺口的绝大部分」是错的**：45 点的份额对着 5 点的缺口，是拿份额当分区。份额不是缺口的分区。正确的读法是「移除破甲：585→540，通过；移除腐蚀：585→570，通过」——两者**各自**都足以翻转。R7 的新规则说的正是这件事。

**R8 — `kind='run'` 暂缓（本轮移出范围，见 OQ4）。**

原普通层三条腿的映射（`retreat`/`timeout`/`win`/`permastunned`）保留在 §Deferred 备查，但**当前 `diagnose` 不接受 run 输入**。`permastunned`（系统 6 E6 的数据错误）因此在 MVP 中不会到达玩家面板；它应在系统 4 的加载期被拒绝。

**R9 — 本系统不推荐、不建议、不比较配装。**

| 禁止 | 理由 |
|---|---|
| 产出「换成 X 就能过」 | 反事实模拟 = 自动优化器（anti-pillar） |
| **改写**入参 `build` / `bossDef` / `outcome` | 调用方对象只读；中性化在**局部副本**上进行 |
| 自己判 `passed` | R3 |
| 在 `BuildError` 时输出腿 | 那是错误，不是失败（系统 15 E7） |

> **「不修改入参」与 F2 的中性化不矛盾**：中性化克隆 `bossDef`/`CombatInput` 到局部副本再改，**调用方的对象一个字节都不动**。R9 禁止的是修改调用方对象，不是禁止计算。

**`BuildError` 与 `DiagnosisMismatch` 都抛出，不返回一个「空诊断」。** 一个空诊断在屏上等于「你输了，没有原因」，比错误更坏。

**R10 — 交叉校验：重推导的腿值必须与上游逐位相等，否则抛 `DiagnosisMismatch`。**

```
for each leg in checks:  rederive(leg).actual === check.actual
if any differs → throw DiagnosisMismatch { leg, upstream, rederived }
```

**这是本系统唯一能自证「我没说错」的手段。** 若 `block` 漏了加点、或加点被双记，`final` 就错，重推导的腿就会与 15 的 `checks[].actual` 不符——**而这种配装缺陷本来不会崩、只会静默给出一个错误的判定**。

> **对不上时停，不是对不上时迁就。** 迁就上游会让机制注脚建立在错的 `final` 上；用重推导值覆盖上游又等于 R3 禁止的重算。两条路都错，所以**抛出**。

**R11 — 不持历史；允许已提交快照的只读差异。**

**R11a — 不持跨次诊断历史。** 每次诊断只看**这一次失败**的输入。它**不知道**上一次提交的配装，因此**不会**说「你改过了，但同一条腿还没过」。要这句话需要信封里存上一次诊断，记为 OQ1。

**R11b — 允许两份已提交快照的只读差异。** 本系统可以接收可选的 `currentBuild`，与 `build.block` 做**纯结构差异**，回答「你换了什么」。这是系统 8 的既有承诺（它把 17 列为「从不比较装备」的**唯一例外**），且**不是反事实**：它比较的是两个已经存在的值，不重跑判定、不产出替代配装。差异**不进** `Diagnosis` 的逐腿读数，只作为可选的旁注。

**R12 — 词汇表封闭，且与系统 4 的轴一致。**

`leg ∈ {'survival', 'ttk', 'heal'}`，**恰好三个值**，与系统 4 R6 的词汇表、系统 15 R5 的 `checks[]` 一字不差。

**不得新增第四条轴。** 系统 4 的剪影原则（art bible 原则二）是「Boss 的剪影就是考卷的题干」；诊断屏若说出剪影没表达的轴，就不是补充信息，而是**与剪影打架**。

> **概念第 183 行的第三句例句不在这个词汇表里，且不可实现；替换句也被退役。** 「杂兵淹没了你的随从」需要杂兵会死（随从**没有 HP、永不被攻击、不会死**）；「你选的姿态没有回答这面墙」需要姿态贡献为正（它恒 ≤ 0，见 R4）。两句话都不能由本系统产出。

### States and Transitions

**本系统没有状态。** 它是一次调用的一次转换，每次独立。

**唯一的「状态」是 `Diagnosis` 的几种形状**，由输入直接决定，彼此无转换：

| 输入 | 结果 | 腿数 | 谁消费 |
|---|---|---|---|
| `BossOutcome.passed = false` | `Diagnosis` 逐腿 | 1（`endurance`）或 3（`sustain`/`dual`） | 17 屏、25 vue-panels、21 标量 |
| `BossOutcome.passed = true` | **`null`**（E1） | 0 | — |
| 上游 `BuildError` | **抛出**（系统 15 拥有） | — | 错误通道 |
| 交叉校验不符 | **抛 `DiagnosisMismatch`** | — | 错误通道（降级见 OQ6） |
| `kind='run'` | **暂缓**（OQ4） | — | — |

**不变式**：`legs.length === legsFor(axis)`（boss）；`legs.every(l => l.actual ≠ undefined ∧ l.unit ≠ undefined)`；`notes ≤ 失败腿数`（每腿至多一个 `note` 对象）；`passed` 与上游逐位一致（R10）。

### Interactions with Other Systems

**上游（3 个，全部有 GDD）**：

| 系统 | 硬/软 | 本系统读什么 | 双向一致？ |
|---|---|---|---|
| **15** boss-build-check | **硬** | `BossOutcome.checks[]`（`leg/passed/actual/threshold/unit`）+ `BossDef` | ✅ 系统 15 第 605 行已列本系统为下游 |
| **6** combat-resolution | **硬** | `CombatOutcome` 的 `outcome`（区分败因）；`CombatInput`（归因用，X2） | ⚠ 系统 6 第 536 行只承诺 `outcome` + 两个累计量——本系统需要 `CombatInput`。记为 **X2** |
| **8** equipment-and-statblock | **硬** | `SubmittedBuild.block`；`compose()` 的语义（`block` 已含加点，见系统 5 第 289 行）；可选 `currentBuild`（R11b） | ✅ 系统 8 第 187/402 行已列本系统为下游 |

**上游（借用纯函数，不构成数据依赖）**：

| 系统 | 借用什么 | 为什么不算依赖 |
|---|---|---|
| **5** attributes-and-derived-stats | F1 伤害、F3 `effArmor`/`DR‰`/`hitTaken`、F4 `maxHp` | 本系统**不合成属性、不改公式**，只调用 |
| **14** companion-and-stances | `stanceModifiers(stance)` → 四个乘子 | 经 15 的 `SubmittedBuild.stance` 间接持有 |

**下游（未有完整消费者）**：

| 系统 | 硬/软 | 它读什么 | 状态 |
|---|---|---|---|
| **18** offline-simulation | **硬** | 无屏调用 `diagnose()`，把标量带进 `AbsenceOutcome.failedAxes` | ✅ GDD 已有 |
| **21** return-summary-panel | **硬** | **标量**：主轴 + 缺口 + 单位——**不读机制注脚** | ✅ GDD 与 `design/ux/return-summary.md` 已有 |
| **25** vue-panels | **硬** | 整张 `Diagnosis`（逐腿 + 注脚 + 单位） | ✗ 未设计 |
| **30** audio-state-cues | **软** | 「状态 4 已进入」这一布尔 | ✗ 未设计 |

**本系统要求上游做的（反向义务）**：15 的 `unit` 必须存在且正确；15 所有腿全量、不短路；15 的 `BuildError` 抛出、不伪装成 `passed:false`；6 的 `CombatOutcome` 累计量与时间线一致；8 的 `block` 已含加点；5 的 `hitTaken`/`effArmor` 只有一处实现。

**本系统要求下游做的**：21 只读标量（主轴 + 缺口 + 单位），不读注脚；25 不重算任何腿值、只渲染 `note.detail`；18 必须调用本系统，而不是自己判轴。

**本系统明确不做**：不判胜负（→ 15/6）、不组装属性（→ 5/8/12）、不改墙的数值（→ 4）、不记连败（→ 16）、不推进（→ 18）、不推荐装备（→ anti-pillar）、不渲染（→ 25/30）。

## Formulas

**全部字面量已在 Python 中复算（2026-12-11），整数逐位。**

### F1 — Boss 腿的推导

The leg derivation formula is defined as:

```
# 共用（整数运算；floorDiv/ceilDiv 见下）
final       = build.block                                   # 恒等：block 已含加点（15 F1）
playerPeriodMs = clamp(ceilDiv(10000, final.SPD), 200, 2000)          # 系统 5 F2
playerDamage   = max(1, final.POW − floorDiv(bossArmor × (1000 − clamp(PEN,0,900)), 1000))
                                                              # boss 战 PEN = 0（15 R4）→ max(1, POW − bossArmor)
maxHp       = final.HP × 10                                 # 系统 5 F4
sm          = stanceModifiers(build.stance)                 # 系统 14 F1

# survival 腿
effArmor    = max(0, floorDiv(final.VIT × (1000 − effectiveIncomingPEN), 1000))   # 系统 5 F3
DR          = min(750, floorDiv(1000 × effArmor, effArmor + 50))
hitTaken    = max(1, ceilDiv(bossDamage × (1000 − DR), 1000))                     # 系统 6 F3
localHit    = max(1, ceilDiv(hitTaken × (1000 − sm.interceptPermille), 1000))
enemyPeriod = max(1, ceilDiv(bossPeriodMs × sm.enemyPeriodPermille, 1000))
# 仅 dual：
effArmorC   = floorDiv(effArmor, 2)
DRc         = min(750, floorDiv(1000 × effArmorC, effArmorC + 50))
hitTakenC   = max(1, ceilDiv(bossDamage × (1000 − DRc), 1000))
localHitC   = max(1, ceilDiv(hitTakenC × (1000 − sm.interceptPermille), 1000))

W           = window(axis)                                  # 见下表
total       = floorDiv(W, enemyPeriod)
onsetMs     = (axis === 'dual' ? tuning.corrosionOnsetSec × 1000 : null)
pre         = onsetMs == null ? total : min(total, floorDiv(onsetMs, enemyPeriod))
post        = total − pre
survival.actual    = pre × localHit + (onsetMs == null ? 0 : post × localHitC)
survival.threshold = maxHp
survival.passed    = survival.actual < maxHp

# heal 腿（Boss 专属；companion 用 RAW，遵照 15 F3）
playerDpsMilli    = floorDiv(playerDamage × 1000000, playerPeriodMs)
companionDpsMilli = floorDiv(COMPANION_DAMAGE × 1000000, COMPANION_PERIOD)   # 无姿态乘子
netDpsMilli = playerDpsMilli + companionDpsMilli − healPerSec × 1000
heal.actual = netDpsMilli; threshold = 0; passed = netDpsMilli > 0

# ttk 腿（companion 用姿态乘子，遵照 15 F2）
companionDmg = floorDiv(COMPANION_DAMAGE × sm.companionDamagePermille, 1000)
net(T)  = floorDiv(T, playerPeriodMs) × playerDamage
        + floorDiv(T, COMPANION_PERIOD) × companionDmg
        − floorDiv(healPerSec × T, 1000)                    # ← 必须减回血
cap     = floorDiv(resolveTimeoutMs × tuning.ttkSearchCapPermille, 1000)   # =60 000 ms
ttk.actual = min{ T ∈ [0, cap] : net(T) ≥ bossHp }，无解则为 INFINITY
ttk.threshold = resolveTimeoutMs
ttk.passed = (ttk.actual === 'INFINITY') ? false : ttk.actual ≤ resolveTimeoutMs
```

**整数运算约定**：F1 里每个 `/` 都是整数除法；`floorDiv(a,b) = Math.floor(a/b)`，`ceilDiv(a,b) = Math.ceil(a/b)`（a,b 非负）。**不用 `Math.round`，不用浮点累加。**

**`Measure` 算术**（把 `'INFINITY'` 当成一个引入了无穷的整数域）：
```
sub(a,b) = a===INF ∧ b===INF ? 0 : a===INF ? INF : b===INF ? -INF : a − b
cmp(a,b) = a===INF ? (b===INF ? 0 : +1) : (b===INF ? -1 : a − b)
```

**变量：**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `final` | StatBlock | 1–200 每属性 | 系统 5 F5 | 恒等于 `block`（含加点） |
| `playerPeriodMs` | int | 200–2000 | calculated | 玩家攻击间隔 |
| `playerDamage` | int | ≥ 1 | calculated | 每击伤害（boss：PEN=0） |
| `maxHp` | int | ≥ 10 | calculated | 最大生命 |
| `sm.interceptPermille` | int | 0 / 400 | 系统 14 | 随从挡伤比例 |
| `sm.enemyPeriodPermille` | int | 1000 / 1600 | 系统 14 | 敌人攻击间隔乘子 |
| `sm.companionDamagePermille` | int | 800 / 1000 / 2500 | 系统 14 | 随从输出乘子（**只进 ttk 腿**） |
| `effectiveIncomingPEN` | int | 0–900 | 系统 4（若 X1 裁定）| 当前 = `incomingPEN`（`EFFECTIVE_PEN_IN_WALL=false`）|
| `effArmor` / `effArmorC` | int | 0–200 | calculated | 破甲后 / 腐蚀后有效护甲 |
| `DR` / `DRc` | int | 0–750 | calculated | 减伤千分比 |
| `hitTaken` / `hitTakenC` | int | ≥ 1 | 系统 6 F3 | 每击承伤 / 腐蚀后 |
| `localHit` / `localHitC` | int | ≥ 1 | calculated | 含姿态挡伤 |
| `enemyPeriod` | int | ≥ 200 | calculated | 含姿态乘子的敌人间隔 |
| `W` | int (ms) | 见窗口表 | calculated | 判定窗口 |
| `total` / `pre` / `post` | int | ≥ 0 | calculated | 总击数 / 腐蚀前 / 腐蚀后 |
| `hpTarget` | int | ≥ 0 | `bossDef.hp` | 击杀目标（endurance 为 0） |
| `netDpsMilli` | int | −999000 – 1016666 | calculated | 净输出（千分之一伤害/秒） |
| `companionDmg` | int | 0–25 | calculated | 每击随从伤害（含姿态） |
| `COMPANION_DAMAGE` | int | 10 | 系统 14 | 随从每击伤害 |
| `COMPANION_PERIOD` | int | 1500 | 系统 14 | 随从攻击间隔 |
| `healPerSec` | int | 0–120 | 系统 4 `BossDef` | Boss 每秒回血 |

**窗口 `W`（原样继承系统 15 R6）：**

| 墙 | `survival` 的 `W` |
|---|---|
| `endurance` | `resolveTimeoutSec × 1000` |
| `sustain` | `netTTKms`；`killable = false` 时退回 `resolveTimeoutSec × 1000` |
| `dual` | `resolveTimeoutSec × 1000`，含腐蚀 |

**Example（`duel 36/42/9/10/64` 打 Boss 5，`burst`）：**

```
final = block：VIT 10, HP 64, SPD 42, POW 36
effArmor = floor(10 × 300/1000) = 3；DR = floor(3000/53) = 56
hitTaken = ceil(30 × 944/1000) = 29
W = 30 000；enemyPeriod 1300；total = 23
survival = 23 × 29 = 667 ≥ 640   ✗（差 27）
PEN 中性化：effArmor 10 → DR 166 → hitTaken 26 → 23×26 = 598 < 640 ✅
```

**Example（`duel 36/42/9/10/64` 打 Boss 10，`burst`）：**

```
playerDamage = max(1, 36−12) = 24；playerPeriodMs = 239
heal：playerDps 100418 + companion 6666 − 120000 = −12916   ✗ heal（threshold 0）
ttk：companionDmg = floor(10×2500/1000) = 25；净率 = 24/239 + 25/1500 − 0.12 < 0
     → net(cap) < 1500 → ttk = INFINITY                     ✗ ttk
survival：hitTaken 12；W = 60 000（killable=false）→ 50 击；50 × 12 = 600 < 640 ✅
```

**Example（`duel` 的三腿一致性与 AC12 逐位相同，`burst`）。**

**Example（`hybrid 44/34/9/16/58` —— 5 元组，VIT 16 —— 打 Boss 15，`burst`）：**

```
effArmor = floor(16 × 600/1000) = 9；DR = floor(9000/59) = 152
hitTaken = ceil(20 × 848/1000) = 17；腐蚀后 effArmor 4 → DR 74 → hitTakenC 19
W = 40 000；total 30；pre 15；post 15
survival = 15×17 + 15×19 = 540 < 580   ✅ 通过
```

> **正确读法下 `hybrid` 打 Boss 15 是过的（540/580），与系统 4 的表格一致。** 旧文写 `hybrid 44/34/9/58`（漏了 VIT 一维、读成 VIT 9）才得到 585/580 判败——那是一个元组误读，不是系统 4 的算术错误，也不是一个可以拿去当例子的真实失败。**引此配装必须写全 5 个分量。**

**Example（`hybrid 44/34/9/16/58` 打 Boss 5，`burst`）：**

```
effArmor = floor(16 × 300/1000) = 4；DR = floor(4000/54) = 74
hitTaken = ceil(30 × 926/1000) = 28；23 × 28 = 644 ≥ 580   ✗（差 64）
PEN 中性化：effArmor 16 → DR 242 → hitTaken 23 → 23×23 = 529 < 580 ✅
contribution(enemyPen) = (644−580) − (529−580) = 64 − (−51) = 115
```

**Example（双轴墙见证 `30/50/8/21/52` 配装——POW/SPD/RES/VIT/HP 共 161 点——打 Boss 15，`burst`）：**

```
playerPeriodMs = 200；playerDamage = max(1, 30−9) = 21
survival：effArmor 12 → DR 193 → hitTaken 17；腐蚀后 effArmor 6 → DR 107 → hitTakenC 18
          total 30 / pre 15 / post 15 → 15×17 + 15×18 = 525 ≥ 520   ✗（差 5）
heal：105000 + 6666 − 100000 = 11666 > 0           ✅
ttk：companionDmg 25；解 net(T) ≥ 400 → 19 500 ≤ 40 000 ms   ✅
```

**这条腿同时被破甲与腐蚀拖累**（F2 量出 45 / 15），且**两者各自移除都能让你通过**——这是 OQ3 那个「双机制同时在坑你」教训的正确载体。旧版用 `hybrid` 承载它，但 `hybrid` 在这面墙上是过的，承载不了。

### F2 — 机制份额（中性化重算，按**缺口**计）

The mechanism contribution formula is defined as:

```
legGap(leg)          = direction-normalised 缺口，失败方向为正
legContribution(leg,m) = legGap(leg | m 原样) − legGap(leg | m 置为中性)
```

`legGap`（有符号，> 0 表示该腿在失败方向上差这么多）：
```
survival:  actual − threshold            （伤害）
heal:      threshold − actual = −netDpsMilli   （毫‰/s）
ttk:       actual − threshold            （毫秒）；INFINITY 时为 INFINITY
```

**份额以缺口为单位，不以 `actual` 为单位。** 原因是符号：`survival` 的 `actual` **越小越好**，`ttk` 的 `actual` **越大越差**。用缺口差后，`contribution > 0` **在每一条腿上都统一表示「该机制扩大了缺口」**。

**Variables：**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `leg` | enum | `survival`/`ttk`/`heal` | 本系统 | 被归因的腿 |
| `m` | enum | 见 R4 表 | 本系统 | 被中性化的机制 |
| `legGap` | Measure | −∞ – ∞ | F4 | 该腿的有符号缺口 |
| `contribution` | Measure | −2×10⁷ – 2×10⁷ | calculated | 该机制占用的缺口 |

**Output Range:** 每对 `(leg, m)` 一个带符号值；同一腿的全部 `contribution` **不可相加**（R4 的论证）。

**Example（双轴见证 `30/50/8/21/52` 打 Boss 15，`survival`，Python 复算）：**

```
原样（PEN 400，腐蚀）   525   gap = +5
enemyPen 中性化（PEN 0） 480   gap = −40      → contribution(enemyPen) = 5 − (−40) = +45
corrosion 中性化        510   gap = −10      → contribution(corrosion) = 5 − (−10) = +15
```

**两者各自都足以翻转**（中性化后 480 < 520、510 < 520 都通过）。R7 报 headline = `enemyPen`（45 > 15），`coFaultCount = 1`，屏上写「另有 1 项也足以让此腿通过」。

> **贡献大于缺口本身是正确的读数。** 旧版在 `duel` 打 Boss 5 上见过 27 点缺口、破甲 69 点——因为破甲之外还有别的机制在帮忙（counter-contribution）。取 headline 不受影响。

**Example（真正无注脚：`40/40/20/1/60` 打 Boss 5，`burst`）：**

```
VIT 1 → effArmor 0 → hitTaken 30；W 30 000 → 23 击 → 690 ≥ 600   ✗（差 90）
所有机制中性化后仍是 690（VIT 1 本就没有护甲，破甲对它无效）→ positive = ∅ → note = null
```

屏上只有一句：**「承受差 90」**，没有注脚。这是诚实的：**没有机制在坑你，就是原始血量不够。** 玩家该加的是 `HP` 或 `VIT`。

### F3 — 注脚选择

The note selection formula is defined as:

```
for l in failedLegs:
    sufficient = activeMechanisms(l).filter(m => rederiveLeg(l, m).passed)
    if sufficient non-empty:
        l.note = sufficient.maxBy(contribution); l.note.coFaultCount = sufficient.length − 1
    else:
        positive = activeMechanisms(l).filter(m => contribution(l,m) > 0)
        l.note = positive.isEmpty ? null : { maxBy: positive, coFaultCount: 0 }
```

**不变量**：注脚**永不出现在通过的腿上**；`note.contribution` **恒 > 0**；每腿至多一个 `note` 对象（`NOTE_COUNT_PER_LEG = 1`），共同致因由 `coFaultCount` 表达。平手时按 R4 表的**固定机制次序**取第一个（确定性）。

### F4 — 标量投影（给系统 21）

The scalar projection formula is defined as:

```
scalar = {
  kind: 'boss',
  axes: failedLegs.map(l => l.leg),   # 有序，按 legsFor(axis) 的次序
  axis: axes[0] ?? null,              # 主轴 = 第一个失败腿
  gap:  axes.isEmpty ? 0 : legGap(axes[0]),   # 主轴自己的缺口，不是跨单位最大值
  unit: axes.isEmpty ? null : unitOf(axes[0])
}
```

> **旧版 `gap = max over failedLegs |actual − threshold|` 是错的**：它把 `damage`、`ms`、`milli‰/s` 三种单位放进同一个 `max`，于是可能「点名一条轴、印出另一条轴的数」。正确做法是**主轴 + 它自己的缺口 + 它的单位**——数字永远属于被点名的轴。

**方向归一化**（`legGap` 已定义，此处复述）：

| 腿 | 缺口 |
|---|---|
| `survival` | `actual − threshold`（伤害） |
| `heal` | `threshold − actual = −netDpsMilli`（毫‰/s）；`netDpsMilli = 0` 时缺口为 0 但**仍判败**（15 E2 平局判墙） |
| `ttk` | `actual − threshold`（毫秒）；`INFINITY` 时为 `INFINITY` |

**Example:** `duel` 打 Boss 10 → `axes = ['heal','ttk']`，`axis = 'heal'`，`gap = 12916`，`unit = 'milli‰/s'`。`survival` 不在 `axes` 里——这正是「你不是站不住」的数据形式。

> **21 只读 `axes` / `axis` / `gap` / `unit`，不读 `notes`。** 结算面板必须给**标量**；逐腿的机制注脚是 25 的表格。缺口被消费时**必须带上 `unit`**。

### F5 — 交叉校验

The cross-check formula is defined as:

```
for each leg in checks:
    if rederive(leg).actual !== check.actual:
        throw DiagnosisMismatch { leg, upstream: check.actual, rederived: rederive(leg).actual }
```

**Example:** 若系统 8 的 `block` 漏了一次加点，`final.SPD` 偏低 → `playerPeriodMs` 偏高 → `ttk.actual` 与上游不符 → 抛 `DiagnosisMismatch { leg: 'ttk', upstream: 12000, rederived: 13500 }`。

> **整数逐位相等，不容忍浮点误差。** 全部公式都是整数运算（系统 4 F6 的裁定），所以「逐位相等」是可实现的。

**Invariants:** 校验在**任何输出产生之前**完成；抛错时不返回 `Diagnosis`（R9）。校验只针对 boss 腿（run 暂缓，OQ4）。

## Dependencies

### 上游

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **15** boss-build-check | **硬** | `BossOutcome.checks[]`（`leg/passed/actual/threshold/unit`）、`BossDef` | ✅ 系统 15 第 605 行已列本系统为下游 |
| **6** combat-resolution | **硬** | `CombatOutcome.outcome`（区分败因）；`CombatInput`（归因用） | ⚠ 系统 6 第 536 行只承诺 `outcome` + 两个累计量。记为 **X2** |
| **8** equipment-and-statblock | **硬** | `SubmittedBuild.block`（已含加点）；可选 `currentBuild` | ✅ 系统 8 第 187/402 行已列本系统为下游 |
| **5** attributes-and-derived-stats | 借用（非数据依赖） | F1 / F3 / F4 纯函数 | ✅ 公开纯函数 |
| **14** companion-and-stances | 借用（经 15 的 `SubmittedBuild.stance`） | `stanceModifiers()` 四个乘子 | ⚠ 系统 14 的 `enemyPenReduction` 系统 15 未消费。记为 **X1** |

### 下游

| 系统 | 硬/软 | 它读什么 | 本系统的反向义务 |
|---|---|---|---|
| **18** offline-simulation | **硬** | 无屏调用 `diagnose()` | `Diagnosis` 必须可序列化、无 DOM 依赖 |
| **21** return-summary-panel | **硬** | 仅 `axes` / `axis` / `gap` / `unit`（F4） | 标量形状稳定，带单位 |
| **25** vue-panels | **硬** | 整张 `Diagnosis` | 腿数组有序，注脚含 `detail` 载荷 |
| **30** audio-state-cues | **软** | 「状态 4 已进入」这一布尔 | 不提供逐腿音频触发 |

### 本系统施加给上游的义务

| 义务 | 若未履行 |
|---|---|
| 15：`checks[].unit` 存在且正确 | 本系统无法转出单位 |
| 15：所有腿全量、不短路 | R6 失效 |
| 15：`BuildError` 抛出、不伪装成 `passed:false` | 一次存档缺陷会被诊断成一次失败 |
| 6：`CombatOutcome` 的累计量与时间线一致 | `ttk` 归因建立在错的量上，R10 会抛 |
| 8：`block` 已含加点 | R10 抛 `DiagnosisMismatch`（**这是它该做的**） |
| 14：`stanceModifiers` 单一实现 | 两处实现 → 两套归因 → 诊断与判定分叉 |

### 本系统明确不做

不判胜负（→ 15/6）、不组装属性（→ 5/8/12）、不改墙的数值（→ 4）、不记连败（→ 16）、不推进（→ 18）、不推荐装备或姿态（→ anti-pillar）、不渲染（→ 25/30）、不持跨次历史（R11a；允许 R11b 的只读差异）。

## Tuning Knobs

**本系统几乎不拥有旋钮——这是它作为「测量仪器」的属性。** 影响数值的东西全在上游；本系统唯一可调的是**归因的呈现选择**，都不改变任何判定。

| 旋钮 | 当前值 | 来源 | 安全范围 | 改动的后果 |
|---|---|---|---|---|
| `NOTE_COUNT_PER_LEG` | **1** | constant | **只能为 1** | headline 机制只有一个；共同致因由 `coFaultCount` 一行文字表达，不增加注脚对象 |
| `ATTRIBUTION_TOLERANCE` | **0** | constant | **只能为 0** | 容差 > 0 会放过两处实现不一致，R10 失去意义 |
| `EFFECTIVE_PEN_IN_WALL` | **false** | constant（待裁定，见 X1） | `false` / `true` | 若为 `true`，本系统按系统 14 R3 削破甲，**与系统 15 当前实现不符**，每次扰敌打 PEN 墙都会抛 `DiagnosisMismatch` |

**为什么 `NOTE_COUNT_PER_LEG` 与 `ATTRIBUTION_TOLERANCE` 是写死的常量而非「可调参数」**：它们是**本系统的定义**，不是平衡值。

**不属于本系统的旋钮（指向，不复制）**：`POINT_VALUE`、`STANCE_DEFS`、`COMPANION_DAMAGE`、`COMPANION_PERIOD`（系统 12/14）；`ARMOR_K`、`ARMOR_CAP`、`HP_PER_POINT`、`PEN_CAP`（系统 5）；`incomingPEN`、`healPerSec`、`resolveTimeoutSec`、`axis`（系统 4）；`TTK_SEARCH_CAP_PERMILLE`（系统 15，必须与 `tuning.ttkSearchCapPermille` 相等）；`CORROSION_ONSET_SEC`（系统 4/6，必须与 `tuning.corrosionOnsetSec` 相等）。

> **`EFFECTIVE_PEN_IN_WALL` 是本 GDD 里唯一一个「等别人修」的旋钮。** 在那之前它必须停在 `false`（跟随 15 的现状），否则 R10 会天天抛错。见 X1。

## Cross-References

### 本设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `companion-and-stances.md` R3 **与** `boss-build-check.md` F4 | 扰敌的 `enemyPenReduction = 900` 没有被墙的判定消费。需系统 15 裁定：消费它，还是让 14 的 R3 不再声称它影响墙 | ❌ **未落** |
| **X2** | `combat-resolution.md` 第 536 行的下游承诺 | 系统 6 只承诺 `outcome` + `damageDealt`/`damageTaken`；归因还需要 **`CombatInput` 可被重构**。补一句即可 | ❌ **未落** |
| **X3** | `boss-build-check.md` 第 54 / 466 行 | **`hybrid` 配装写成 4 元组 `44/34/9/58`，漏 VIT 一维**（应为 `44/34/9/16/58`）。连带其 X1/OQ1 把「585/580」当成系统 4 的算术错误——实为元组误读，`hybrid` 打 Boss 15 是 540/580 通过的。需系统 15 更正字面量并撤回 OQ1/X1 | ❌ **未落** |
| **X4** | `game-concept.md` 第 183 行、`companion-and-stances.md`、`return-summary-panel.md` | 第三句例句「杂兵淹没了你的随从」**不可实现**；拟替换句「你选的姿态没有回答这面墙」**结构上不可产生**（姿态贡献恒 ≤ 0）。两句一并退役，三处承诺需一起撤回 | ❌ **未落** |
| **X5** | `combat-resolution.md` AC24 / AC25 | `COMPANION_DAMAGE 3 → 10` 让这两条 AC 失效（本系统复算时发现） | ❌ **未落** |
| **X6** | `combat-resolution.md` R3 | `CombatOutcome` 没有 `hits` 字段（是 `playerHits`/`companionHits`/`enemyHits`）；本系统早期引用有误，已更正 | ✅ 本系统已改 |
| **X7** | `boss-build-check.md` F2 / F3 | **15 自身不一致**：F2（`netTTK`）对随从乘姿态，F3（`healLeg`）不乘。本系统必须**逐腿镜像**这一不对称才能过 R10。根治需 15 裁定，或让 14 停止把姿态喂进 heal 腿 | ❌ **未落** |
| **X8** | `equipment-and-statblock.md` 第 187/402/511/524 行 | 系统 8 承诺 17 对比 `submittedBuild` 与 `currentBuild`——本系统 R11b 已允许（只读差异）。需 8 确认口径一致 | ⚠ 部分 |
| **X9** | `systems-index.md` 第 61 / 301 行 | 17 的 Status 改为 `In Review`（本次评审结论） | ✅ **已落** 2026-12-11 |

### 本系统引用的其他文档的数值

| 文档 | 章节 / 行 | 引用的内容 |
|---|---|---|
| `boss-build-check.md` | R5 / F5 | `checks[]` 形状与三腿集合 ← R2 / R3 / R5 |
| `boss-build-check.md` | R6 / F4 | `survival` 窗口按 `axis` 取 ← F1 |
| `boss-build-check.md` | 605 | 15 已把 17 列为下游 ← Dependencies |
| `boss-build-check.md` | 260 | 「17 只用 `checks[]`，不重算」 ← R3 |
| `boss-build-check.md` | 433–434 | 墙的 `survival` 只用 intercept 与 period ← X1 |
| `combat-resolution.md` | R3 / R5 | `CombatOutcome` 四值 ← R8（run 暂缓） |
| `combat-resolution.md` | 536 | 6 已把 17 列为下游（只承诺两个累计量） ← X2 |
| `combat-resolution.md` | E6 | `permastunned` 是数据错误 ← E4 |
| `attributes-and-derived-stats.md` | F1 / F3 / F4 | `playerDamage`、`effArmor`/`DR‰`/`hitTaken`、`maxHp` ← F1 |
| `attributes-and-derived-stats.md` | 289 | `Σflat` 已折入加点 ← R10 / F1 |
| `attribute-points-and-respec.md` | `POINT_VALUE = 2` | 加点值（仅校验用） ← F1 |
| `companion-and-stances.md` | R2 / R3 / F1 | `STANCE_DEFS`、`enemyPenReduction` ← F1 / X1 |
| `equipment-and-statblock.md` | 105 / 107 | `submittedBuild` 的冻结语义 ← R2 / R11b |
| `floor-and-boss-definitions.md` | R6 / R7 | `axis` 与 `checks[]` 映射 ← R12 / F1 |
| `floor-and-boss-definitions.md` | 390–395 | 161 点配装表（5 元组，`hybrid` = 44/34/9/16/58） ← F1 / X3 |
| `game-concept.md` | 183 | 三句诊断例句（第三句退役） ← X4 |
| `game-concept.md` | 588 | 结算面板必须给标量 ← F4 |
| `game-concept.md` | 623 | 成功阈值 3 ← Overview |
| `design/art/art-bible.md` | §2.3 状态 4 | 「诊断屏是测量仪器——仪器不愤怒」 ← Visual/Audio |
| `design/art/art-bible.md` | §1 原则二 | 剪影 = 题干，不得出现剪影没表达的轴 ← R12 |
| `design/art/art-bible.md` | §4.6 | `✕`/`✓` + 分组；失败轴需声音回执 ← Visual/Audio / UI |
| `design/ux/return-summary.md` | 标量行 | 结算面板的标量措辞 ← F4 / 21 |

### 四条必须写清的澄清

**① 本系统不判、只读。** `passed` 引用上游（R3）；重推导只用于机制份额与自检，且必须与上游逐位相等（R10）。

**② 「归因」与「反事实」的分界**：中性化**同一条腿里的一个机制**并重算这条腿，是归因；替换**配装**并重算胜负，是反事实（anti-pillar 禁止）。R11b 的只读差异比较两份**已存在**的配装，不是反事实。

**③ 机制份额不可相加。** `hitTaken` 是 `ceil` 的结果，机制之间非线性。本系统每腿只报一个 headline 机制（+ 共同致因计数），从不求和。

**④ 本系统不持跨次历史。** 它不知道上一次提交的配装，因此不会说「你改过但同一条腿还不过」。要这句话需要信封里存上一次诊断（OQ1）。R11b 只比当前两份内存快照，不提供跨次记忆。

## Acceptance Criteria

每条都能被 QA 独立验证：给定输入，断言输出。**所有字面量已在 Python 中复算（2026-12-11）。**

### A 组 — 纯函数与契约（R1、R3、R9）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `src/**/failure-diagnosis/**` 中 `Math.random` 出现 0 次 | `grep -R 'Math\.random'` |
| **AC2** | 同上，`Date.now` / `performance.now` / `new Date(` 出现 0 次 | `grep` |
| **AC3** | 同一 `DiagnosisInput` 调用两次，返回深度相等的 `Diagnosis`，且输入对象未被修改 | 纯度 + `toEqual` |
| **AC4** | 诊断模块**不导入** `resolveBoss`；运行 `diagnose` 期间 `resolveBoss` 桩零调用 | 导入图 + 桩 |
| **AC5** | `diagnosis.legs[i].passed === outcome.checks[i].passed`（逐位） | 对照 |
| **AC6** | 源码中不存在 `consecutiveBossLosses` 的读写 | `grep` |

### B 组 — Boss 5（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC7** | `duel 36/42/9/10/64`（`burst`）打 Boss 5 → `survival.actual === 667` | 字面量 |
| **AC8** | 同上 → `survival.threshold === 640`、`passed === false` | 字面量 |
| **AC9** | 同上，经 `rederiveLeg(input,'survival','enemyPen')` → `actual === 598`、`passed === true` | 公开纯函数 |
| **AC10** | 同上 → `diagnosis.legs.length === 1` | 计数 |
| **AC11** | Boss 5 的诊断中不存在 `ttk` 或 `heal` 腿 | 集合 |

### C 组 — Boss 10（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC12** | `duel 36/42/9/10/64`（`burst`）打 Boss 10 → `heal.actual === -12916` | 字面量（heal 腿用 RAW companion，与 15 F3 一致） |
| **AC13** | 同上 → `ttk.actual === 'INFINITY'` | 哨兵 |
| **AC14** | 同上 → `survival.actual === 600`、`passed === true` | 字面量 |
| **AC15** | 同上 → `axes === ['heal','ttk']`（`survival` 不在其中） | 字面量（`legsFor` 次序） |

### D 组 — Boss 15 / 双轴机制份额（F1、F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC16** | `hybrid 44/34/9/16/58`（`burst`）打 Boss 15 → `survival.actual === 540`、`threshold === 580`、`passed === true` → `diagnose` 返回 `null` | 字面量（5 元组；旧 585/580 是元组误读） |
| **AC17** | 见证 `30/50/8/21/52`（`burst`）打 Boss 15 → `survival.actual === 525`、`threshold === 520`、`passed === false` | 字面量 |
| **AC18** | 同上，`rederiveLeg(...,'enemyPen')` → `actual === 480`；`rederiveLeg(...,'corrosion')` → `actual === 510` | 公开纯函数 |
| **AC19** | 同上 → `legContribution('enemyPen') === 45`、`legContribution('corrosion') === 15` | 字面量 |
| **AC20** | 同上 → 注脚 headline 为 `enemyPen`（45 > 15）、`coFaultCount === 1`；`detail` 的 `effArmorBefore === 12`、`effArmorAfter === 21`、`drBefore === 193`、`drAfter === 295`、`hitBefore === 17`、`hitAfter === 15` | 字面量（读 `note.detail`） |
| **AC21** | `duel`（`burst`）打 Boss 5 → `legContribution('stanceIntercept') === 0` | 字面量（贡献相对**提交的输入**） |
| **AC21b** | 同一配装改提交 `guard`，经 `legContribution` 直接调用 → `legContribution('stanceIntercept') === -253`（−226 − 27） | 公开纯函数（不经过 `diagnose`，因 guard 下 Boss 5 通过） |

### E 组 — 注脚选择（F3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC22** | `40/40/20/1/60`（`burst`）打 Boss 5 → `survival.actual === 690`、`note === null`（无机制在坑你） | 字面量 |
| **AC23** | 通过的腿上恒无注脚：`legs.filter(l => l.passed).every(l => l.note === null)` | 不变式 |
| **AC24** | 任一 `note.contribution` 恒 > 0 | 不变式 |
| **AC25** | 每条腿至多 1 个 `note` 对象：`legs.filter(l => l.note).length <= failedCount` 且 `legs.every(l => l.note === null || typeof l.note === 'object')` | 计数 |
| **AC26** | `24/10/54/21/52`（`burst`）打 Boss 15 → `heal` 与 `ttk` 双败，各自独立选注脚：`heal.note.mechanism === 'bossHeal'`（中性化后 21666 > 0，翻转）；`ttk.note.mechanism === 'bossHeal'`（中性化后 13 500 ms ≤ 40 000） | 构造用例（E6） |

### F 组 — run 暂缓（OQ4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC27** | `DiagnosisInput` 当前只接受 `kind:'boss'`；传入 `kind:'run'` 在类型层被拒绝 | 类型检查（`@ts-expect-error`） |
| **AC28** | `toScalar(null) === null`；`toScalar(configError)` 在当前版本不可构造（run 暂缓），规则保留于 E4 | 字面量 |
| **AC29** | *（Deferred）* 普通层 `retreat` 的逐腿诊断——随 run 恢复时补齐字面量 | 待 OQ4 |
| **AC30** | *（Deferred）* 普通层双败 `axes` 顺序——随 run 恢复 | 待 OQ4 |
| **AC31** | Boss 通过（`hybrid`@B15 或任意过墙）→ `diagnose` 返回 `null`，不返回空 `Diagnosis` | 字面量（E1） |

### G 组 — 标量投影（F4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC32** | `duel` 打 Boss 10 → `scalar.axes === ['heal','ttk']`、`scalar.axis === 'heal'`、`scalar.gap === 12916`、`scalar.unit === 'milli‰/s'` | 字面量（主轴 + 它自己的缺口） |
| **AC33** | `duel` 打 Boss 5 → `scalar.axis === 'survival'`、`scalar.gap === 27`、`scalar.unit === 'damage'` | 字面量 |
| **AC34** | `scalar` 不含任何机制名（注脚不进 21），且 `gap` 必带 `unit` | 结构断言 |

### H 组 — 交叉校验（R10、F5）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC35** | 注入 `block.POW 10 / points.POW 6` 的配装 → 抛 `DiagnosisMismatch`，错误对象带 `{leg, upstream, rederived}` | 注入 |
| **AC36** | 重推导与上游差 1 → **仍抛**（容差 0） | 注入 |
| **AC37** | `expect(() => diagnose(bad)).toThrow(DiagnosisMismatch)`，且未逃逸部分对象、未改 `GameState` | 断言 |
| **AC38** | `BuildError` 由系统 15 抛出；本系统不捕获、不转换（测试在调用层，不经 `diagnose`） | 调用层测试 |

### I 组 — 呈现与建筑（UI、Visual/Audio）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC39** | 每条腿都带 `unit`，取值 ⊆ `{'damage','ms','milli‰/s'}` | 集合 |
| **AC40** | 腿的顺序恒为系统 15 `legsFor(axis)` 的次序：`endurance → [survival]`，`sustain`/`dual` → `[heal, ttk, survival]` | 排序 |
| **AC41** | 源码中不存在 DOM / Phaser / Vue 导入 | 导入图 |
| **AC42** | `diagnose()` 在 4 组最坏输入上的单次耗时 < 16 ms（记录基准，非阻塞） | 性能 |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| 判定胜负 | 归 15 / 6（R3） |
| 墙的数值 | 归 4 |
| 姿态的参数 / 姿态诊断 | 归 14；姿态贡献恒 ≤ 0（R4） |
| 连败计数 | 归 16 |
| 跨次历史 | R11a，OQ1 |
| 反事实「换装会不会过」 | anti-pillar，R9 |
| 普通层逐腿诊断 | run 暂缓（OQ4） |

> **AC7–AC9 与 AC17–AC20 是本系统最重要的两组。** 前者是「读数准 + 破甲翻转判定」；后者是「双机制各自足以翻转，且共同致因被如实标出」。

## Open Questions

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| **OQ1** | **诊断不知道上一次提交的配装**（R11a）。因此它无法说「你改了，但同一条腿还差 27」。要这句话需要信封里存上一次诊断，归系统 8 / 1。**R11b 已解决「你换了什么」这一半**（只读差异），但「同一条腿还差」仍需历史。 | 停滞期诊断的说服力 | 系统 8 或 1 的下一次修订 |
| **OQ2** | **扰敌的 `enemyPenReduction` 在墙上到底算不算**（X1）。若裁定「算」，`EFFECTIVE_PEN_IN_WALL` 改 `true`，15 的墙判定与 14 的覆盖率表都要重算。 | 姿态归因（当前本就不产出姿态注脚，影响限于数值） | 系统 15 复审时 |
| **OQ3** | **`NOTE_COUNT_PER_LEG = 1` 是否够**（用户裁定 2026-12-10，本轮改为「充分因 + `coFaultCount`」）。见证 `30/50/8/21/52` 同时被破甲（45）与腐蚀（15）拖累；现在 headline 报破甲、并以「另有 1 项也足以通过」如实标出腐蚀。Stage A 需验证测试者能否据此说出「两条机制都在坑我」。 | 注脚密度 | Stage A |
| **OQ4** | **`kind='run'` 是否恢复。** 当前**无生产调用者**（系统 18 只在 Boss 判败时调；系统 10 从不为普通层失败暂停），且其公式不能与系统 6 逐位对齐（无 stance、需 `effAtkPeriod`、无逐腿 `actual`、窗口未定义）。要么接上消费者（25 在连续普通层失败时），要么永久只留标量。 | 一半的代码面 | 系统 10 / 18 / 25 设计时 |
| **OQ5** | **`INFINITY` 的排序与线上表示。** F4 用 `'INFINITY'` 字符串（过得了 JSON，`sub(INF,INF)=0`）。但若有多条无限腿，主轴由 `legsFor` 次序决定，不依赖大小比较——已避开跨无限比较。 | 21 的排序稳定性 | 与 21 一起验证 |
| **OQ6** | **`DiagnosisMismatch` 的玩家可见性**（拆成三类）：`DiagnosisMismatch` 是证据缺陷 → 建议降级为 E2 形状（读数、无注脚）+ 遥测，不再抛给玩家；`permastunned` 是内容缺陷 → 不消耗本次运行、加载期标记，屏上不出现；`BuildError` 是输入缺陷 → 系统 15 的提交流程处理。**永不向玩家显示「请导出存档」**。 | 屏的错误态设计 | 与 25 一起设计时，或 Stage A |

**不构成 open question 的五件事**（已定）：

- **归因用重推导 + 交叉校验** —— 用户裁定 2026-12-10。
- **Boss 轴诊断**（普通层暂缓） —— 用户裁定 2026-12-11。
- **每腿至多一注 + 共同致因计数** —— 用户裁定 2026-12-11（重构 OQ3）。
- **只看最近一次失败；允许已提交快照的只读差异** —— 用户裁定 2026-12-11（R11a / R11b）。
- **退役第三句例句与其替换句** —— 用户裁定 2026-12-11。



<!-- ========== floor-and-boss-definitions.md ========== -->
## Summary

`floor-and-boss-definitions` 是**两张只读数据表**：`FloorDefinition`（15 行，每层一行）与 `BossDef`（3 行，每面墙一行）。它没有任何上游、没有任何写入路径、没有随机、没有时钟——它是规则的目录，不是一段玩法代码。

它是系统 3 与系统 5 点名阻塞的那张表的**唯一所有者**：敌人护甲按 band 的分布（决定系统 3 的破甲交叉点是否真的落在情境性区间）、来袭破甲 `incomingPEN`（让「Boss 的破甲穿透了你的防御」从一句话变成真机制）、控制敌人的分布（让韧从第一层起就不是死属性）、以及 `levelCap = 20 + 10 × bandIndex`（Pillar 6 的落地之一）。它还拥有三面墙的轴：Boss 5 考**耐力**（撑住）、Boss 10 考**续航**（压过回血）、Boss 15 **两者都考**。

**它只被读，不被写。** 上游为零；下游七个（6、7、10、15、16、23、24），全部尚未落笔——因此本 GDD 的跨系统契约都是**临时的**，§Dependencies 逐条记了欠账。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None` (zero upstream)

## Detailed Design

### Core Rules

**R1 — 两张表，不是一段代码。**
`FloorDefinition` 一行管一层，`BossDef` 一行管一面墙。两者都是纯 JSON 数据。Pillar 5 的墙必须能**照着公式构造**；一旦楼层与 Boss 是代码，"换一个形状就过了"就只能靠手感调，而手感调出来的墙不可测。

**R2 — `FloorDefinition` 的字段集。**
```
{ floor, bandIndex, monsterFamilies[], encounterWeights, rooms, corridorRoomPermille,
  poolLayout, hazard, levelCap, lootBand, bossId, enemies[] }
```
其中 `enemies[]` 是 `EnemyRow`（R3）；`bandIndex` 是**派生字段**（`floor((floor−1)/5)`），行里带着只为可读，加载器会重算并拒绝不一致；其余字段是布局与索引。**概念文档的 `FloorDefinition` 把布局与数值混在一行**（`{rooms, poolPositions, monsterFamilies, bossId, lootTable, levelCap}`），本系统把它们分开：布局归系统 10 与 24 读，数值归系统 6 读，两者改动频率不同（数值每个平衡期都动，布局几乎不动），混在一张表里会让每次改数都触碰渲染结构。

**R3 — `EnemyRow` 是直接整数，敌人不带五属性。**
```
{ enemyId, family, slot, armor, hp, damage, periodMs, incomingPEN, stunMsBase }
```
`enemyId`、`family`（`brute`/`stalker`/`swarm`）、`slot`（`front`/`flank`/`rear`）是字符串，**其余六个是整数**。`family` 决定护甲与数值缩放（F1、F4），`slot` 是 `ENEMY_PEN_PROFILE` 与 `STUN_PROFILE` 的列索引（F2、F3）。**敌人与 Boss 永远不持有 `POW/SPD/RES/VIT/HP`。** 这是系统 5 的消费约定，理由必须在这里复述一次：Pillar 5 要求墙是**构造性**的——如果 Boss 也有一套属性，调 Boss 的属性就能让玩家过关，"提交未改的配装 5/5 必败"就变成概率事件而不是构造。**属性是玩家的语言，数值是敌人的语言，两者不互通。**

`incomingPEN` 是**整数千分比**（`0–900`），与系统 3 的 `PEN_permille` 同单位、同理由：浮点相加会让离线重放逐位不一致（C-3）。`stunMsBase` 是整数毫秒。

> **「每层 2–3 个 `EnemyRow`」不等于「同屏 3 个怪」。** art bible §6.3.1 的每屏上限是 **≤3 个角色体块 = 主角 + 随从 + 一次遭遇里最近的那一只**，所以同屏最多**一个**敌人。每层 2–3 个 `EnemyRow` 是**该层可排的遭遇种类**，由系统 10 逐个排出（一次遭遇一套阵容），不是同时上场。**这是本系统与 art bible 的接缝，必须写下来**：若系统 10 把一层的三个 `EnemyRow` 一次性摆上屏，它同时违反 §6.3.1 与 R3 的 `slot`（`front`/`flank`/`rear` 只有在一次遭遇内部才区分位置）。

**R4 — band 是平衡单位，层是数据行。**
每个 band 定一份**模板**（家族集合、遭遇权重基数、`armor/hp/damage` 的区间、`levelCap`），每层只在模板上给一个**小增量**（楼层越深，数值沿 band 内插值）。**不允许 15 层各自独立手调数值行。** 理由有两条：15×3 = 45 行独立数值无法被一个人复核，一次平衡改动要改 45 处；而且 band 是玩家能感知的章节——`levelCap` 在 band 内封顶、在 band 间跃升，如果数值不跟着 band 走，章节感就只存在于上限里。

> **放在行里的是「求值后的值」，不是「求值公式」。** `EnemyRow` 的 `armor/hp/damage/periodMs` 存的是 F1/F4 算出来的**最终整数**（第 15 层 `brute` 那一行就写 `hp: 224`），`FAMILY_STAT`/`FAMILY_ARMOR` 只在**生成数据时**运行一次。理由：如果行里存的是「模板索引 + 家族」，那么改一个模板常数就会静默改掉全部 15 层，而 C-3 的重放要求「这份存档当时用的那张表」能被逐位复现——表变了，旧存档就重放不出旧结果。**所以模板是作者的输入，行是冻结的产物；改模板必须重新生成数据并升版本（系统 1 的迁移链负责）。**

**R5 — 数据行里不得出现函数、类实例或策略对象。**
一行只能带**字符串键**（如 `presentKey: "boss-ring"`），策略在代码里。这是概念文档自己点名的陷阱提前一层：`JSON.stringify` 静默丢弃函数值属性，失败会延迟到**下一次读档**才出现。存档里有 `structuredClone` 往返断言；**楼层数据表里有这条更便宜的规则**——根本不让函数进表。

**R6 — `BossDef` 必须声明轴，且 `checks[]` 必须与轴一致。**
```
BossDef { bossId, axis, hp, damage, periodMs, armor, incomingPEN,
          healPerSec, resolveTimeoutSec, checks[], presentKey }
```
`axis ∈ { endurance, sustain, dual }`。`checks[]` 必须能由 `axis` 构造出来，且**只取词汇表 `["survival", "ttk", "heal"]` 中的值**（F6 给出三族到词汇的映射）；**一行 `BossDef` 如果它的 `checks` 与它的 `axis` 不一致、或出现词汇表以外的字符串，是无效数据，在加载时拒绝并具名报错。** 理由：剪影说"我考这个"、玩家实际死在别的地方，比没有剪影更坏——玩家据此换装后会第二次失败，而 Pillar 4 条 4 的诊断屏会点名一条与剪影矛盾的轴。

**R7 — 三面墙的轴：Boss 5 = `endurance`，Boss 10 = `sustain`，Boss 15 = `dual`。**
Boss 5 **打不死**（`hp = 0` 哨兵），你只需要撑满判定窗口；它带 `incomingPEN = 700`，把护甲的边际价值砍到 30%，**所以耐力墙的正确答案是"血量 + 最低输出"，不是"堆护甲"**。Boss 10 在 `healPerSec = 120` 下要求净输出为正且快——**只靠输出就能过，防御帮不上忙**。Boss 15 同时要"打得穿"与"撑得住"（band 2 的腐蚀会在 20 s 后削掉一半护甲），**两者都必须做到**。这就是概念要求的"改两次"，而不是三面墙考同一件事。

> **为什么破甲型 A 轴被 endurance 取代（2026-12-01 修正，必须记录）。** 旧版 R7 把 Boss 5 设为 `penetration`（击杀墙 + 高 `incomingPEN`）。本次审查用穷举证明**任何可击杀的墙都只给「输出 × 有效生命」一个乘积排序，攻防完全可互换**，所以破甲型墙永远奖励"更高乘积"，不可能奖励防御（见 F6 的结构性论证）。为了让 Pillar 4 的「两边都有对」在墙这一侧成立，Boss 5 改为不读输出腿的 endurance 墙。**破甲的机制没有消失**——`incomingPEN = 700` 仍在，只是它的作用从"让你打不动"变成"让你的护甲不值钱，逼你投血量"。**概念文档 Pillar 4 条 2 已同步改写。**

> **与 art bible 的裁定（必须记录，不能默默绕过）。** art bible 原则二只定义**两种**剪影语汇：`sustain` 型 = 高、软、环状重复、重心高、负空间大；防御型 = 实心厚块、重心低、几乎无负空间。**`endurance` 与旧的 `penetration` 共用"实心厚块"这一种语汇**，靠**比例**区分：`endurance` 块体更宽、更矮、横向占比更大，读作"一堵墙"，而 `penetration` 的窄厚块读作"压过来"。**这不引入第三种形状语言**，只新增一条比例规则。Boss 15 的 `dual` 是**两种语汇同时在场**——实心厚块 + 外围环——读作"最后一道题，两种都考"。若美术认为"同时在场"不可读，**改的是 art bible 原则二，不是这里的 R7**：把第三面墙降为两种之一会让 Pillar 4 条 2 的"互逆"在第三面墙上失效，那才是实质损失。

**R8 — `levelCap` 按 bandIndex 写死，逐层执行。**
`levelCap = 20 + 10 × bandIndex`，bandIndex = 0/1/2 → **20 / 30 / 40**。封顶是 Pillar 6 的落地之一：没有它，"再挂一天"永远有新强度。**上限必须能被"正常打完这个 band"自然达到**——太松则等待仍有效，太紧则上限自己成了墙（而墙只应该出现在 Boss 上）。这是**待验证的初始值**，见 §Open Questions。

**R9 — `hazard` 是楼层级的声明，规则归系统 10。**
`hazard ∈ { none, narrow, corrosion }`。band 0 全 `none`；band 1 全 `narrow`（同一时刻只有一个随从姿态生效）；band 2 全 `corrosion`（战斗超过 `CORROSION_ONSET_SEC = 20` 秒后护甲减伤按 `effArmor / 2` 计）。**系统 4 只说哪一层带哪条危害；危害怎么作用于战斗归系统 10 与 6。** 这条边界是为了让离线（18）与在线循环调用同一个规则，而不是各写一份。**`CORROSION_ONSET_SEC` 与"减半"是常量，住在 F6**，因为 `dual` 墙的存活腿必须用到它们才能被静态审查；系统 10 只负责执行同一组常量。

**R10 — `lootBand` 是指向系统 3 词条池的索引，不是副本。**
三个 band 对应三个 `lootBand`（0/1/2）。本系统只引用，**不复制池内容**。复制会保证漂移；引用让系统 3 改池时无处不同步。

**R11 — `poolLayout` 是抽象描述，不是屏幕坐标。**
形如 `{ corridorSegments, poolsPerScreen, spacingMultiplier }`，由系统 24 投影成等距坐标。**楼层数据里不出现任何像素值。** 否则纯规则模块就被耦合到 Phaser，违反"零 DOM/引擎导入"这条预代码决定。

**R12 — 所有离线相关时长是整数秒或整数毫秒。**
`periodMs`、`stunMsBase`、`resolveTimeoutSec`、`healPerSec` 全部整数。概念文档的数据编排规则：在 1 秒 tick 下，"走一个房间／杀一只怪／过一层／开一个箱"各自必须是整秒，否则误差逐怪累积，离线可能根本走不到 Boss。

### States and Transitions

本系统**没有玩法状态机**。它有两个生命周期：数据的加载，和一面墙的检验。

| 状态 | 由什么进入 | 出到 | 备注 |
|---|---|---|---|
| `Unloaded` | 启动 | `Loaded` | 所有行在此解析并校验；任一行无效 → **启动即大声失败**，不进入游戏 |
| `Loaded(floorId)` | `setFloor(id)` | `Loaded(other)` | **同一时刻只有一层驻留**（概念决定 3）；切层时销毁或回收对象 |
| `BossIdle` | 到达带 `bossId` 的层 | `BossChecking` | 1–4、6–9、11–14 层没有 Boss，永远不停在这个状态之外 |
| `BossChecking` | 队伍抵达墙 | `BossPassed` / `BossFailed` | **结算归系统 15**，本系统只提供那一行的数据 |
| `BossFailed` | check 返回失败 | `BossIdle`（提交新配装后）或停滞 | **连败计数归系统 16**，本系统不持有它 |

> **本系统不持有任何跨层状态。** `consecutiveBossLosses`、`checksThisAbsence` 在系统 16 的 `progression` 片里；当前楼层在系统 16 或 20 的片里（见 systems-index C-4 的切片表）。**系统 4 是只读的**——它没有写入路径，因此没有迁移、没有版本、没有"上一次的楼层定义"。这是它零上游的直接后果；一旦有人在这里加一个可变字段，它就从一个目录变成了状态，而状态要有归主与迁移。

### Interactions with Other Systems

逐系统的接口矩阵写在 §Dependencies（该节是双向一致性的唯一权威）。此处只记一句边界：**本系统只被读，不被写**。上游为零；下游七个（6、7、10、15、16、23、24），全部尚未落笔，因此本节所有的跨系统契约都是**临时的**，见 §Dependencies 的"双向一致性待办"。

## Formulas

六个公式，按它们被读用的顺序排列。**F1–F3 是系统 3 与系统 5 点名阻塞的两张表**，F4 是数值模板，F5 是 `levelCap`，F6 是墙的构造。所有数值都是**待 Stage A 校准的初始值**，不是结论。

> **这些数字的来源必须诚实记录。** 它们是按系统 5 的派生公式与新 `levelCap` 曲线**手算**出来的，本机没有楼层或战斗实现（`src/game/` 只有 `rng`/`save`）。凡是标「实测」的都没有实测过。§Acceptance Criteria 末尾的"已知风险"会逐条重述这一点。

### F1 — 敌人护甲分布（回答系统 5 的 OQ1、系统 3 的 `PEN_RATE` 前提）

The `enemyArmor` distribution formula is defined as:

`baseArmor(bandIndex, floorIndex) = clamp(ARMOR_MIN[bandIndex] + ARMOR_STEP[bandIndex] × floorIndex, ARMOR_MIN[bandIndex], ARMOR_MAX[bandIndex])`

`armor(floor, family) = FAMILY_ARMOR[family](baseArmor(bandIndex(floor), floorIndex(floor)))`

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `bandIndex` | int | 0–2 | calculated（由 `floor` 推出：`floor((floor−1)/5)`） | 楼层带，**0 基**；旧文的 `band` 即此值 |
| `floorIndex` | int | 0–4 | calculated（`floor − 1 − 5 × bandIndex`） | band 内的序号（层 1 → 0，层 5 → 4） |
| `ARMOR_MIN` | int[] | `[3, 8, 14]` | data file | 每 band 的护甲基准下界 |
| `ARMOR_STEP` | int[] | `[1, 2, 2]` | data file | band 内每层的护甲增量 |
| `ARMOR_MAX` | int[] | `[8, 16, 20]` | data file | 每 band 的护甲基准上界 |
| `family` | enum | `brute` / `stalker` / `swarm` | data file（`EnemyRow.family`） | 怪物家族；决定护甲缩放 |
| `FAMILY_ARMOR[brute]` | fn | `a → a` | constant | 基准值 |
| `FAMILY_ARMOR[stalker]` | fn | `a → max(2, a × 4 / 5)`（整数向下取整） | constant | 快、软一半 |
| `FAMILY_ARMOR[swarm]` | fn | `a → max(2, (a + 1) / 2)`（整数向下取整，即半数向上） | constant | 群体、护甲减半 |

**Output Range:** `2` 到 `20`。**主怪（`brute`）的全层中位数：band 0 = 5、band 1 = 12、band 2 = 18**（逐层：3,4,5,6,7 / 8,10,12,14,16 / 14,16,18,20,20）。**`FAMILY_ARMOR` 的判据是同一层内最高与最低护甲之比 ≤ 2.0**——超过 2 倍时"打低甲怪绕过高甲怪"会变成有意义的选择，而本作队伍是自动选目标的（系统 10），玩家没有这个操作面（见 §Edge Cases 与 OQ5）。当前最宽处恰为 2.00（band 1 与 band 2 的多层，如第 10 层 `brute` 16 对 `swarm` 8），此后不得再放宽。

**Example:** band 1、第 8 层（`floorIndex = 2`）→ `baseArmor = clamp(8 + 2×2, 8, 16) = 12`；同层 `stalker` → `max(2, 12×4/5) = 9`，`swarm` → `max(2, (12+1)/2) = 6`。

**边界与后果（systems-designer 的边界运行，逐项做了）：**
- `floorIndex = 0` → 取 `ARMOR_MIN`，**不取 0**——护甲 0 会让 `PEN` 精确零收益，而 band 0 本来就不出 PEN 装（系统 3 OQ1），两者一致。
- `floorIndex = 4` → 取上界；band 2 的 20 是系统 5 在池 61 上的安全上限 40 的**一半**（池 41/51/61 对应约 20/30/40），所以 band 2 最高的怪在第 15 层仍有 2 倍余量。`ARMOR_MAX` 若被上调到系统 5 的安全上限本身（20/30/40），**最优配装会在边界处突然翻转**（系统 5 的 OQ1）——**这是数据作者的禁入区，不是运行时会保护的东西**。系统 5 明确说"不提供运行时保护（那会掩盖数据错误）"，本系统继承该裁定。
- `swarm` 与 `stalker` 在低护甲层会撞到地板 2：第 1 层 `swarm` 的 2 与 `brute` 的 3 之比只有 1.5，第 2 层是 2.0。**地板 2 是有意的**——护甲 1 会让破甲在该目标上仍精确零收益，而 band 0 的破甲教学需要"有些目标破甲真的没用"、"有些目标有微小用处"两极都存在。

> **与系统 3 的交叉点对齐（这是本公式最重要的输出）。** 系统 3 的纯换交叉点 `A* = 1/PEN_RATE = 12.5`（护甲）。**band 1 的区间 8–16 恰好把 12.5 装在中部**——band 1 前两层的怪身上破甲是**负资产**，后三层是**正收益**。这就是系统 3 要的"情境性而非免费乘数"。注意 `stalker` 与 `swarm` 把同一层的有效护甲摊到 6–16，**破甲词条在 band 1 的单个遭遇里已经有赚有亏**，不只跨层。band 0 全区间 `2–7 < 12.5`，破甲在 band 0 永远亏——**与系统 3 OQ1「band 0 只出普通/稀有」互相印证，不是巧合**。band 2 的 `brute` 区间 `14–20 > 12.5`，破甲在 band 2 稳定为正，但**尚未进入饱和区**（真死区需护甲 ≥ 260）。
>
> **反向依赖，写明给系统 3：** 如果这两个表被整体下调 30%（主怪中位数 3.5 / 8.4 / 12.6），`PEN_RATE` 必须**上调**到约 `1/8.4 ≈ 0.119` 才能让交叉点重新落在新 band 1 区间的中部；**旧文写的 `1/8.4 ≈ 0.056` 是算术错误，且方向写反了**（压低护甲需要更大的 `PEN_RATE`，不是更小的）。**这是系统 3 的 Tuning Knobs 第 1 条点名要的反馈，系统 3 侧已同步修正。**

---

### F2 — 敌人来袭破甲分布（回答系统 5 的 OQ4 后半）

The `incomingPEN` distribution formula is defined as:

`incomingPEN(enemy) = ENEMY_PEN_PROFILE[bandIndex][enemy.slot]`，Boss 用 `BOSS_PEN[bossId]`

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `bandIndex` | int | 0–2 | calculated（`floor((floor−1)/5)`） | 楼层带，0 基 |
| `slot` | enum | `front` / `flank` / `rear` | data file（`EnemyRow.slot`） | 该怪在遭遇中的比例位；**系统 10 只负责把它投影成站位** |
| `ENEMY_PEN_PROFILE` | int[][] | `[[0,0,0], [0,100,200], [0,300,0]]` | data file | 千分比；列序 = `front / flank / rear` |
| `BOSS_PEN` | int[] | `[700, 0, 400]` | data file | 对应 Boss 5 / 10 / 15 |

**Output Range:** `0` 到 `900`（千分比），实际值 `0–700`。

| bandIndex | `front` | `flank` | `rear` | Boss |
|---|---|---|---|---|
| 0 | 0 | 0 | 0 | Boss 5 = **700**（70%） |
| 1 | 0 | 100 | 200 | Boss 10 = **0** |
| 2 | 0 | 300 | 0 | Boss 15 = **400**（40%） |

**Example:** 玩家 `VIT 10` → 护甲 10。遇 Boss 5（`incomingPEN = 700`）→ `effArmor = floor(10 × 300 / 1000) = 3` → `DR‰ = floor(1000 × 3 / 53) = 56`（原 `floor(1000 × 10 / 60) = 166`）。**减伤掉了 110 个千分点（11 个百分点）——这是「破甲穿透了你的防御」这句话在数值上成立的地方。**

**边界：**
- `incomingPEN = 0` → `effArmor = armor`，无变化。Boss 10 取 0 是**刻意的**：续航型墙不该同时削防御，否则它变成双轴，而 R7 把双轴留给 Boss 15。
- `incomingPEN = 1000` → 系统 5 的 `max(0, ...)` 钳到 0，DR 归零但**不变负**。本系统禁止下发 `> 900` 的值（R3 与系统 5 的 `[0, 0.90]` 义务），`1000` 不可达。
- **band 0 的普通怪全为 0，只有 Boss 5 有 700**：这让"来袭破甲"在 band 0 只作为**Boss 的机制**出现，不在日常战斗里消耗玩家。"我看到减伤掉了"这件事与"我在打那面墙"绑定，诊断更干净。
- **`rear` 位在 band 2 是 0，`flank` 是 300**：破甲在 band 2 只从侧翼来。这是有意的——band 2 的 `brute` 是 `front`（0 破甲），玩家若只盯着它，会读不到"破甲"这一面；侧翼与后排的存在让 band 2 的防御决策不是单值的。**系统 10 的遭遇权重必须保证 `flank` 怪真的出现**（OQ5）。

---

### F3 — 控制敌人分布（回答系统 5 的 OQ2）

The stun distribution formula is defined as:

`stunMsBase(enemy) = STUN_PROFILE[bandIndex][enemy.slot]`，`0` 表示该怪不控制

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `STUN_PROFILE` | int[][] | `[[0,600,0], [0,800,800], [400,800,1200]]` | data file | 整数毫秒；列序 = `front / flank / rear` |

**Output Range:** `0` 到 `1200` ms。

| bandIndex | 会控制的怪数 | 时长 | 系统 5 的要求 |
|---|---|---|---|
| 0 | **1**（`flank`） | 600 ms | 系统 5 只要求 band 1–2；**band 0 也给了** |
| 1 | 2（`flank`、`rear`） | 800 ms | ✅ |
| 2 | 3（全部） | 400 / 800 / 1200 ms | ✅ |

**Example:** 玩家 `RES 8` → `ccReduction = 8/(8+40) = 16.7%` → `stunMs_eff = max(ceil(600×20/100), ceil(600×40/(8+40))) = max(120, 500) = 500 ms`。`RES` 从 8 提到 20 → `max(120, ceil(24000/60)) = 400 ms`，**少被控 100 ms**。（整数安全式见系统 5 的 F7。）

> **band 0 给一个控制怪，是对系统 5 的 OQ2 的主动超出。** 系统 5 的原文只要求"至少 band 1–2"，并自己承认"若 band 0 没有会眩晕的怪，韧在前 5 层就是死点"。**本系统选择在 band 0 也放一个**：600 ms、频率低，它不会让开局变难，但让 `RES` 从第 1 层起就是一个可被感知的属性，而不是"到了第 6 层才突然有用"。**代价是 band 0 多一条战斗规则，收益是五属性从第一层起就全部活着。**
>
> **band 2 的控制怪在 `front` 只有 400 ms**：band 2 的前排怪是 `brute`（厚甲、慢、低控制），控制压力主要从侧翼与后排来。若 band 2 的前排也带 800 ms，前排怪会同时是"最硬的"和"控最久的"，玩家的集火决策会退化成单值。

---

### F4 — 普通怪数值模板（band 是平衡单位）

The enemy stat template formula is defined as:

`baseStat(bandIndex, floorIndex) = STAT_MIN[bandIndex] + round((STAT_MAX[bandIndex] − STAT_MIN[bandIndex]) × floorIndex / 4)`

`stat(floor, family) = FAMILY_STAT[family](baseStat(bandIndex(floor), floorIndex(floor)))`

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `STAT_MIN` | `{hp,damage,periodMs}[]` | 见下 | data file | band 首层基准值（`brute` 用值） |
| `STAT_MAX` | `{hp,damage,periodMs}[]` | 见下 | data file | band 末层基准值（`brute` 用值） |
| `FAMILY_STAT[brute]` | fn | 恒等 | constant | `(a,h,d,p) → (a,h,d,p)` |
| `FAMILY_STAT[stalker]` | fn | `armor×4/5`、`hp×3/4`、`damage×1`、`periodMs×3/4` | constant | 快、软、同伤害 |
| `FAMILY_STAT[swarm]` | fn | `armor×1/2`、`hp×1/2`、`damage×1/2`、`periodMs×1/2` | constant | 多、脆、快、低伤害 |

**band 模板（`brute` 基准值）：**

| bandIndex | `hp` | `damage` | `periodMs` |
|---|---|---|---|
| 0 | 30 → 42 | 5 → 7 | 2000 → 1750 |
| 1 | 70 → 98 | 10 → 14 | 1750 → 1500 |
| 2 | 160 → 224 | 20 → 28 | 1500 → 1250 |

> **`round` 的定义是「四舍五入，.5 进位」（half-up），不是 JS 的 `Math.round` 之外的任何约定，也不是 Python 的银行家舍入。** 两者在这张表里会分叉：band 2 首层的 `periodMs` 是 `1500 − 250×3/4 = 1312.5`，half-up 给 `1313`，银行家舍入给 `1312`。**AC25/AC26 会逐值断言，所以这条必须定死。** 生成脚本用 `Math.floor(x + 0.5)`。

**全部 15 层的 `brute` 值（由模板求值，不是手填）：**

| floor | bandIndex | armor | hp | damage | periodMs |
|---|---|---|---|---|---|
| 1 | 0 | 3 | 30 | 5 | 2000 |
| 2 | 0 | 4 | 33 | 6 | 1938 |
| 3 | 0 | 5 | 36 | 6 | 1875 |
| 4 | 0 | 6 | 39 | 7 | 1813 |
| 5 | 0 | 7 | 42 | 7 | 1750 |
| 6 | 1 | 8 | 70 | 10 | 1750 |
| 7 | 1 | 10 | 77 | 11 | 1688 |
| 8 | 1 | 12 | 84 | 12 | 1625 |
| 9 | 1 | 14 | 91 | 13 | 1563 |
| 10 | 1 | 16 | 98 | 14 | 1500 |
| 11 | 2 | 14 | 160 | 20 | 1500 |
| 12 | 2 | 16 | 176 | 22 | 1438 |
| 13 | 2 | 18 | 192 | 24 | 1375 |
| 14 | 2 | 20 | 208 | 26 | 1313 |
| 15 | 2 | 20 | 224 | 28 | 1250 |

**Output Range:** `hp 30–224`、`damage 5–28`、`periodMs 1250–2000`（全部整数毫秒；`hp` 与 `damage` 为整数）。

**Example:** floor 8（bandIndex 1、floorIndex 2）→ `hp = 70 + round(28×2/4) = 84`、`damage = 10 + round(4×2/4) = 12`、`periodMs = 1750 + round(−250×2/4) = 1625`。同层 `stalker` → `armor 9 / hp 63 / damage 12 / periodMs 1218`。

**边界与"可感"判据（来自系统 5 的感知单位表）：**
- **`.periodMs` 必须整毫秒，不允许"1.5 秒"写成 1500.5**——R12 的数据编排规则。**且跨 15 层必须单调不增**：第 5 层 1750 → 第 6 层 1750、第 10 层 1500 → 第 11 层 1500 是允许的（相等），**任何"更深但更慢"都是数据错误**，因为玩家会读到"这一章怪我反而出手慢了"。
- **band 间必须有不连续的跃升，band 内必须平滑。** `hp`：band 内 +40.0%，band 0 末 42 → band 1 首 70 是 `+66.7%`，band 1 末 98 → band 2 首 160 是 `+63.3%`。`damage`：band 内 +40.0%，band 间 `+42.9%`。**每一次 band 间的跳变都严格大于 band 内的变化**——这是旧文的硬伤（旧数据 `hp` band 间 `+56%` 小于 band 内 `+57%`，读起来像没有章节）。`periodMs` 是唯一例外：band 间跳变为 0%，因为"移动速度变快"的感知会与玩家自己的速 混淆，**深度感由 `hp`/`damage` 承载，不由攻速承载**。
- **`damage` 与玩家 `maxHp` 的关系是"能扛几击"的判据。** 每 band 取该 band 的代表性 `maxHp`（`HP` 基础 10 → 100，band 1 代表 `HP 20` → 200，band 2 代表 `HP 30` → 300），band 内 `damage` 由低到高给出 **11–20 击**（band 0：100/7 = 15 到 100/5 = 20；band 1：200/14 = 15 到 200/10 = 20；band 2：300/28 = 11 到 300/20 = 15）。**两头都落在系统 5 的"可数"窗口内。** 这条**要求玩家的 `HP` 必须跟着 band 涨**——如果 `HP` 不涨，band 2 的 28 点伤害对 100 血是 4 击，`maxHp` 的边际收益会突变（OQ6）。

---

### F5 — `levelCap`

The `levelCap` formula is defined as:

`levelCap(bandIndex) = LEVEL_CAP_BASE + LEVEL_CAP_STEP × bandIndex`

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `LEVEL_CAP_BASE` | int | 20 | constant | band 0 上限 |
| `LEVEL_CAP_STEP` | int | 10 | constant | 每 band 增量 |
| `bandIndex` | int | 0–2 | calculated | 楼层带，0 基 |

**Output Range:** `20 / 30 / 40`。

| bandIndex | 层 | `levelCap` | 可花点数（每级 1 点，起始 1 级） |
|---|---|---|---|
| 0 | 1–5 | 20 | 19 |
| 1 | 6–10 | 30 | 29 |
| 2 | 11–15 | 40 | 39 |

**Example:** bandIndex 2 → `20 + 10 × 2 = 40`，39 点可分配。

**边界：**
- **`levelCap` 是"上限可达"，不是"上限必达"。** 正常打完一个 band 时等级应落在上限的 **70–90%**，而不是撞顶。低于 60% → 曲线太松，等待仍有效（Pillar 6 失败）；撞顶 → 上限自己成了墙（Pillar 1 与 Pillar 5 都受威胁：墙只应该出现在 Boss 上）。**这是待验证的核心数，见 §Open Questions OQ2。**
- **`bandIndex` 必须用 `floor((floor − 1) / 5)`。** 用向下取整以外的方式（如按 `levelCap` 反推）会让第 5 层与第 6 层的归属在边界摆动。
- **`levelCap` 不是 Pillar 6 的唯一落地。** 它封的是等级；`lootBand`（R10）封的是装备。**两者必须同时在场**——只封等级不封装备，玩家仍能从低级层刷到更强的词条形状；只封装备不封等级，等待仍能把五属性点满。旧文把 Pillar 6 整个压在 `levelCap` 一个未校准的数上，是过度声明（本次审查修正）。

---

### F6 — 墙的三族检验（Pillar 5 的数学形式）

The wall check formula is defined as:

```
playerPeriodMs  = clamp(ceil(10000 / SPD), 200, 2000)          ← 系统 5 F2
playerDamage    = max(1, POW − bossArmor)                       ← 系统 5 F1，PEN = 0（见下）
playerMaxHp     = HP × 10                                       ← 系统 5 F4
effArmor        = max(0, floor(VIT × (1000 − incomingPEN) / 1000))   ← 系统 5 F3，整数千分比
DRpermille      = min(750, floor(1000 × effArmor / (effArmor + 50)))
hitTaken        = max(1, ceil(bossDamage × (1000 − DRpermille) / 1000))   ← 每击伤害，整数
netSwingPermille= playerDamage × 1000 − healPerSec × playerPeriodMs       ← 每刀净伤害（×1000）
netTTKms        = ceil(bossHp × 1000 / netSwingPermille) × playerPeriodMs (仅当 netSwingPermille > 0)
hitsIn(ms)      = ms / bossPeriodMs                             ← 整数除法，向下取整
damageTaken(ms) = hitsIn(ms) × hitTaken                         ← 窗口内累计受到的伤害（不是毫秒，无腐蚀）
```

> **`damageTaken` 的单位是"伤害"，不是"毫秒"。** 旧文把它写作 `takenMs` 并在一处用毫秒比较，读起来像"撑了多久"——**实际每次比较都是"累计伤害 vs `playerMaxHp`"**。改名是为了让实现者不会把它塞进以毫秒为单位的变量里（那会让"撑住"的判据差三个数量级）。

**腐蚀（band 2 的唯一 hazard，R9）在 `dual` 墙上的精确形式：**

```
effArmorCorroded = effArmor / 2                                 ← 整数除法
DRcorroded       = min(750, floor(1000 × effArmorCorroded / (effArmorCorroded + 50)))
hitTakenCorroded = max(1, ceil(bossDamage × (1000 − DRcorroded) / 1000))

damageTaken(ms, onsetMs = CORROSION_ONSET_SEC × 1000) =
    let total = ms / bossPeriodMs
        pre   = min(total, onsetMs / bossPeriodMs)
        post  = total − pre
    in  pre × hitTaken + post × hitTakenCorroded
```

> **腐蚀的边界归属。** 第 `onsetMs / bossPeriodMs` 击（恰好落在 20 000 ms 上）仍按**未腐蚀**计，腐蚀从下一击开始。这个选择必须在实现前定死：若按"命中时刻 ≥ onsetMs 即腐蚀"，同一配装会少吃或多吃一击（Boss 15 上 `duel` 差 18 点伤害，不影响结论，但 AC 的逐值断言会失败）。**`hitsIn` 向下取整 + 边界含 `pre`，两者一起锁定。**

**三族 check（`checks[]` 由 `axis` 构造，R6）：**

| `axis` | check 表达式 | 读法 |
|---|---|---|
| `endurance` | `bossHp = 0`（不可击杀哨兵）**且** `damageTaken(resolveTimeoutSec × 1000) < playerMaxHp` | 撑住，不要打死它 —— 它打不死 |
| `sustain` | `netSwingPermille > 0` **且** `netTTKms ≤ resolveTimeoutSec × 1000` **且** `damageTaken(netTTKms) < playerMaxHp` | 压得过回血、在超时内打完、且撑到打完 |
| `dual` | `netSwingPermille > 0` **且** `netTTKms ≤ resolveTimeoutSec × 1000` **且** `damageTaken(resolveTimeoutSec × 1000, 腐蚀) < playerMaxHp` | 两件事同时做到：打得出净输出，且在腐蚀削防后撑满全场 |

> **`sustain` 的存活腿用 `netTTKms`，`dual` 的用整个窗口——这不是笔误。** 续航墙的要求是"打完时还活着"，所以只看打到结束那一刻；双轴墙的要求是"撑满全场"，因为它的 `hp` 较高、`timeoutSec` 较短，实际打不完也得撑住这一考期。旧文对两面墙都用 `survivalMs ≥ TTK`，会让 `dual` 的存活腿形同虚设（TTK 31 s < 窗口 40 s，剩下 9 s 白送）。

`checks[]` 的**唯一合法词汇表是 `["survival", "ttk", "heal"]`**（R6 的加载期校验用）。三族到词汇的映射：`endurance → ["survival"]`；`sustain → ["heal", "ttk", "survival"]`；`dual → ["heal", "ttk", "survival"]`。**诊断屏（17）拿到的就是这三项各自的 true/false。**

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `bossHp` / `bossDamage` / `bossPeriodMs` | int | 见 `BossDef` | data file | 墙的数值；`bossHp = 0` 表示不可击杀 |
| `bossArmor` | int | 0–20 | data file | 墙的护甲（削我方 `playerDamage`） |
| `incomingPEN` | int | 0–900 | data file | 千分比，削我方 `effArmor` |
| `healPerSec` | int | 0–200 | data file | 每秒回血（整数） |
| `resolveTimeoutSec` | int | 1–120 | data file | 判定窗口（整数秒） |
| `CORROSION_ONSET_SEC` | int | 20 | constant | band 2 腐蚀起效秒数（R9） |
| `playerDmg` | int | 1–200 | calculated（系统 5 F1，PEN=0） | 每击伤害，已减 `bossArmor` |
| `playerPeriodMs` | int | 200–2000 | calculated（系统 5 F2） | 攻击间隔 |
| `playerMaxHp` | int | 10–2000 | calculated（系统 5 F4） | 最大生命 |
| `DRpermille` | int | 0–750 | calculated（系统 5 F3） | 减伤，千分比 |

**为什么 `PEN = 0`。** 见证配装全部不带破甲词条——这是**保守**读法：带破甲只会提高 `playerDamage`，让"过"更容易、"败"更难。**墙的设计必须在不依赖破甲的前提下成立**，否则 band 0–1（不出 PEN 装）的玩家会在自己的 band 墙前无解。

**Output Range:** `checks[]` 非空且全部为 `true` → 过；任一为 `false` → 不过。C-1 要求墙在 rng 上无关：**所有量都是整数运算（整数除法 + `ceil`/`floor`），没有随机项、没有浮点累加。**

**墙的初始值（2026-12-01 用穷举脚本在 161 点等预算空间逐项复算）：**

| 墙 | `axis` | `hp` | `damage` | `periodMs` | `armor` | `incomingPEN` | `healPerSec` | `timeoutSec` |
|---|---|---|---|---|---|---|---|---|
| Boss 5 | `endurance` | **0**（不可击杀） | 30 | 1300 | 0 | 700 | 0 | 30 |
| Boss 10 | `sustain` | 1500 | 14 | 1200 | 12 | 0 | 120 | 60 |
| Boss 15 | `dual` | 400 | 20 | 1300 | 9 | 400 | 100 | 40 |

**逐配装复算结果（161 点 = 基础 50 + 加点 39 + 装备 72；这一列是 Pillar 4 条 2 的实际证据）：**

| 配装（POW/SPD/RES/VIT/HP） | 合计点 | Boss 5 | Boss 10 | Boss 15 | 读法 |
|---|---|---|---|---|---|
| `tank` 24/12/20/30/75 | 161 | **过**（撑 30 s 只吃 598 血，`maxHp` 750） | 败（净输出为负） | 败（净输出为负） | 只靠防御撑得住耐力墙 |
| `glass` 70/50/15/10/16 | 161 | 败（30 s 吃 667，`maxHp` 160） | **过**（净 TTK 9.0 s，期间只吃 84） | 败（TTK 2.0 s 合格，但腐蚀后 11.7 s 就死） | 只靠输出打死续航墙 |
| `duel` 36/42/9/10/64 | 161 | 败（30 s 吃 667，`maxHp` 640） | 败（净输出为负） | **过**（净 TTK 31.1 s，全场撑住） | 输出与血量都要有 |
| `hybrid` 44/34/9/16/58 | 161 | 败（644 vs 580） | 败（净输出为负） | **过**（净 TTK 21.5 s） | 同上，另一条可行形状 |
| `balanced` 40/30/24/30/37 | 161 | 败 | 败 | 败 | **均匀分点即三面全败** |

**这张表证明了什么，以及它没有证明什么。**

**它证明了：三面墙在 161 点预算内严格互斥。** 对 `POW ∈ [12,120]`、`SPD ∈ {10…50}`、`VIT ∈ [10,108]`、`HP ∈ [10,150]`、`RES` 补足余额（`RES ∈ [8,60]`）的网格做了穷举（31 层网格，共 **11 329** 个配装）：

| 预算 | 通过 B5 | 通过 B10 | 通过 B15 | B5∩B10 | B5∩B15 | B10∩B15 | 三墙全过 |
|---|---|---|---|---|---|---|---|
| 141（band 0） | 269 | 4 | 0 | **0** | **0** | **0** | **0** |
| 151（band 1） | 654 | 92 | 0 | **0** | **0** | **0** | **0** |
| 161（band 2） | 1351 | 385 | 28 | **0** | **0** | **0** | **0** |

**三面墙的可行区两两不相交，三墙交集为空。** 这就是 Pillar 4 条 2「同一个配装不可能同时赢两个」在数据上的证据，而不是靠 4 个手挑配装的巧合。

**它没有证明的：** 网格是 4/6/8 步长的抽样，不是连续空间；`RES` 被压在 `[8,60]`，极端配装未覆盖；数字是**手写脚本按系统 5 的公式重算**的，不是导入系统 5 的实现。**这些是"在抽样网格上互斥"，不是"在整个可达空间上互斥"** — 必须由 Stage A 在真实数值下重跑（OQ1）。

**为什么必须有 `endurance` 轴（2026-12-01 新增的结构性论证）。**

对**可击杀**的墙，两条不等式 `TTK ≤ TO` 与 `survivalMs ≥ TTK` 联立后等价于

`DPS × EHP ≥ K(boss)`，且 `K` 与配装无关。

也就是说**击杀型墙只给「输出 × 有效生命」这一个乘积排序，攻与防完全可互换**。穷举证实：在 161 点下，纯输出配装的乘积是 66 850，纯防御配装只有 27 290——**无论怎样调 `hp/damage/periodMs/timeout`，都不可能让纯防御配装通过一面可击杀的墙而纯输出配装失败**（我为此穷举了 2 万多个 BossDef 网格，零个解）。因此"某面墙奖励防御"在击杀族里不可实现；唯一能让防御成为正确答案的，是**不读输出腿**的 check — 即 `endurance`。这是新增该轴的全部理由，不是口味。

**边界：**
- `playerDmg = 1`（伤害触底）→ `netSwingPermille` 很小但有限 → 失败。**不会除零**，因为系统 5 保证 `damage ≥ 1`。
- `healPerSec = 0` 而 `axis ∈ {sustain, dual}` → `netSwingPermille = playerDamage × 1000 > 0` 恒真，`ttk` 腿退化成"打得动就行"。**这是无效数据**，R6 的加载期校验必须拒绝（该轴要求 `healPerSec > 0`）。
- `bossHp ≠ 0` 而 `axis = endurance` → **加载期拒绝**。耐力墙必须不可击杀，否则它会退化成"打得慢的普通墙"，玩家用纯输出也能过，`endurance` 就失去了唯一使命。
- `DRpermille = 750`（封顶）→ `hitTaken` 仍有至少 25% 伤害穿过。**封顶让"堆护甲到无敌"不可能**（系统 5 Pillar 1 的落地）。注意对 **Boss 5** 的 `incomingPEN = 700`，`VIT` 的边际价值被砍到 30%，**这正是耐力墙逼迫玩家投 `HP` 而非 `VIT` 的机制**（`tank` 配装即为此形状）。
- `resolveTimeoutSec ≤ 0` → 判定窗口为空，墙永不可过。**禁止；加载期校验。**
- **`dual` 的可行区极窄（161 点下只有 28 个网格点）。** 若 Stage A 的参数漂移把它压空，**那是墙的设计错误，不是玩家的错误**——必须放宽的是 `healPerSec` 或 `timeoutSec`，不是让玩家"再练一点"。
- **`damageTaken` 的整数除法是向下取整，不是四舍五入。** `hitsIn(31000 ms / 1300) = 23` 击而不是 23.8 击的向上取整——**少算一击会让墙偏软**，这是保守方向；反过来会把"差一点撑住"判成失败，那会与诊断屏的"你差一点"矛盾。**统一向下取整，并在 AC 里锁定。**
- **`survivalMs` 这个旧量已从公式中删除。** 它的定义（`floor(maxHp × bossPeriod / hit)`）与 `damageTaken` 在"撑多久"上等价，但**两套写法并存会导致两个实现各取一套**（旧文正是如此，且一处用毫秒一处用秒）。**本系统只保留 `damageTaken`，单位是伤害值；需要"撑多久"时由 `damageTaken ≥ playerMaxHp` 的首次命中时刻反推，那是系统 15 的展示逻辑，不是本系统的量。**

**反馈回路：**
- **正回路（有意）：** 更深 → 更多装备与等级 → 过更深的墙。由 `levelCap` 与 `lootBand` 同时封顶，所以它不是无界的。
- **正回路（有害，已封）：** 卡住 → 多挂 → 更强。由 `levelCap`（F5）与系统 13 的 essence 定价封，本系统只负责前者存在。
- **负回路（无）：** 本系统没有负反馈；它是一张静态表。**这是有意的**——如果墙会"因为你打输了而变软"，Pillar 5 的检验就失效了。

## Dependencies

**上游：无。** 本系统是索引里五个零依赖系统之一（其余四个：1 状态信封、2 计数器 RNG、3 物品词条、5 属性）。它的全部输入是概念文档的范围决定（15 层、3 个 band、3 面墙）与 art bible 的剪影规则；它不从任何系统读数据。

> **零上游是结构性的，不是偷懒。** 楼层与 Boss 定义若依赖任何系统（例如"依赖系统 5 才能算出敌人数值"），它就不再是目录而是一个计算——而计算会有运行时误差、会需要随机源、会需要版本迁移。**保持它是一张常量表，是让 Pillar 5 的墙能被静态审查的前提**：任何人可以打开数据文件，用一支笔验证"这面墙是不是真的考这个轴"，而不需要跑起来。

**下游（本系统 → 他们）：**

| 系统 | 关系的硬/软 | 数据接口 | 状态 |
|---|---|---|---|
| **6 combat-resolution** | **硬** — 没有敌人数值就没有战斗 | 入：`EnemyRow` 的 `armor/hp/damage/periodMs/incomingPEN/stunMsBase`。**本系统要求 6 接受整行，但 6 的 GDD 已落笔（2026-12-02），反向义务见下** | `design/gdd/combat-resolution.md` |
| **7 xp-and-levels** | **硬** — 等级上限在此 | 入：`levelCap`、`EnemyRow.xpReward`（**新增字段**）；**7 必须在本系统给的 `levelCap` 处停止加等级** | `design/gdd/xp-and-levels.md` |
| **9 loot-and-auto-pickup** | **硬** — 掉落按 band 封顶，这是 Pillar 6 的第二条落地 | 入：`lootBand`（指向系统 3 词条池的索引）、`lootTable.dropMultiplier`；**9 是 `lootBand` 的唯一读者**，少了它 R10 就是一个没人用的字段 | 未落笔 |
| **10 auto-explore-and-encounters** | **硬** — 没有楼层就没有遭遇 | 入：`monsterFamilies`、`encounterWeights`、`hazard`、`rooms`；**危险规则的实现归 10** | 未落笔 |
| **15 boss-build-check** | **硬** — 墙的数据就是检验的输入 | 入：整个 `BossDef` 行（含 `axis`/`checks`/`healPerSec`） | 未落笔 |
| **16 run-progression-stall-and-band-gate** | **硬** — band 门禁与停滞探测 | 入：`bandIndex`、`BOSS_FLOORS`（= 带 `bossId` 的楼层）、`FLOOR_COUNT`（= 楼层表行数）；**不读 `levelCap`**；**16 按同一 Boss 连败探测停滞，不按层数** | 未落笔 |
| **23 lantern-rendering**（Stage B） | 软 — 光池布局 | 入：`poolLayout`（抽象描述，由 24 投影） | 未落笔 |
| **24 isometric-scene**（Stage B） | 软 — 场景布局 | 入：`rooms`、`poolLayout` | 未落笔 |

**反向义务（本系统要求下游做的）：**

- **系统 6 必须保证**：敌人数值只从本系统的 `EnemyRow` 读，不在战斗代码里写死任何怪物常数。
- **本系统反向欠系统 6 三条校验**（2026-12-02 由 `combat-resolution` 的 F3/E6/E11 提出，**尚未加进 R3 的加载期校验**）：
  1. **`EnemyRow.damage ≥ 1`。** 系统 5 F3 的 `hitTaken = max(1, …)` 让 `damage = 0` 仍每击造成 1 点，而 0 的自然语义是「这怪不打人」。不加校验则静默变强。
  2. **`stunMs_base < periodMs`。** 否则系统 6 的有效攻击间隔为 `∞`（永久被控），玩家无法靠任何配装修正——`stunMs_eff ≤ stunMs_base` 且减控有 80% 地板。
  3. **普通怪 `hp ≥ 1`。** `hp ≤ 0` 让系统 6 的 `ttk = 0`，该层开场即赢。（Boss 5 的 `hp = 0` 是 `endurance` 轴的哨兵，**不在此列**——它走系统 15 而非系统 6。）
- **系统 7 必须定义 `levelCap` 撞顶后 XP 的去向**——本系统只提供上限，不提供"撞顶后怎么办"。**若 7 不回答，玩家会看到经验条涨而等级不动。**
- **系统 10 必须保证**：`hazard` 的规则实现在 10 内且只有一份，离线（18）与在线循环调用同一个函数；`CORROSION_ONSET_SEC` 与「减半」系数从本系统 F6 读，不另定义。**本系统只声明哪层带哪条危害。**
- **系统 10 还必须保证**：一层的 2–3 个 `EnemyRow` 是**遭遇种类**，一次遭遇只排一套阵容。**同屏最多一个敌人**（art bible §6.3.1 的 ≤3 角色体块 = 主角 + 随从 + 最近的那只），把一层的三个一次性摆上屏会同时违反 §6.3.1 与 `slot` 的语义。
- **系统 15 必须保证**：`checks[]` 与 `axis` 一致（本系统在加载期校验数据，但"计算真的照 checks 走"是 15 的义务）。
- **系统 16 必须保证**：`FLOOR_COUNT` 与 `BOSS_FLOORS` 从本系统楼层表派生，不写死 15 或 `[5,10,15]`；它不读 `levelCap`、也不执行任何 `levelCap` 判定（那完全归系统 7）。

**本系统明确不做的事：**
- 不生成敌人、不调度遭遇（→ 10）
- 不结算战斗（→ 6）
- 不持有连败计数或当前楼层（→ 16 / 20）
- 不决定掉落概率（→ 9）
- 不定义词条池内容（→ 3）
- 不存盘（本系统只读，没有切片）

**双向一致性待办（本系统七个下游全部未落笔，因此以下每一条都是欠账，不是已完成项）：**
- 6、7、10、15、16 落笔时必须在各自的 Dependencies 里回指本系统，并复述上表的接口。
- **若任何一方引入本系统之外的敌人字段**（例如 6 想要一个 `critChance`），必须回到这里改 `EnemyRow`，而不是在战斗代码里加。
- **系统 3 与系统 5 的欠账方向相反**：本系统已回填它们要的 `enemyArmor` 分布（F1）、`incomingPEN` 典型值（F2）、控制敌人分布（F3）——**见下节 Cross-References，那三条是"已交付"，不在待办里。**

## Tuning Knobs

每个值都是**初始值，待 Stage A 实测校准**。标 `data file` 的必须外置；标 `constant` 的是刻意例外。

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `ARMOR_MIN` | `[3,8,14]` | data file | band 0 2–10、band 1 5–18、band 2 10–25 | 破甲在 band 0 也回本，band 0 的"破甲无用"教学失效 | 高甲目标消失，破甲词条变死值 |
| `ARMOR_STEP` | `[1,2,2]` | data file | 1–3 | band 内爬升过陡，同一 band 前后两层感觉不同章 | band 内无变化，层与层读成重复 |
| `ARMOR_MAX` | `[8,16,20]` | data file | 见系统 5 安全表（20/30/40） | **进入系统 5 的禁入区**：最优配装翻转为"速归零" | 破甲与力都过强，防御配装无意义 |
| `FAMILY_ARMOR` | `brute ×1`、`stalker ×4/5`、`swarm ×1/2`（下限 2） | constant | 层内最大/最小比 ≤ 2.0 | `swarm` 护甲过高 → 层内比超 2，"换目标"变成策略而玩家没有操作面 | `stalker`/`swarm` 撞地板 2 → 破甲在小怪身上恒零收益 |
| `ENEMY_PEN_PROFILE` | `[[0,0,0],[0,100,200],[0,300,0]]`（列序 front/flank/rear） | data file | 每项 0–400 | 日常战斗也削防，诊断屏的"Boss 破甲"不再醒目 | band 1–2 的防御轴单调，缺少"破甲"这一变化 |
| `BOSS_PEN` | `[700,0,400]` | data file | Boss 5: 500–800；Boss 10 固定 0；Boss 15: 200–600 | Boss 5 让护甲几乎无效，玩家被迫全换 HP（**这是 endurance 墙的目的，不是副作用**） | Boss 5 的 `VIT` 重新有用，耐力墙退化成"防御配装也过得去" |
| `STUN_PROFILE` | `[[0,600,0],[0,800,800],[400,800,1200]]`（列序 front/flank/rear） | data file | 400–1500 ms | 韧的边际价值过高，控制变成主要威胁 | 韧重新变死属性（系统 5 OQ2 回归） |
| `STAT_MIN`/`STAT_MAX` | 见 F4 | data file | band 间 `hp`/`damage` 跳变 > band 内变化（当前 66.7%/63.3% 对 40%）；`periodMs` 跨层单调不增 | band 间无章节感；或 band 内跳变过大 | — |
| `LEVEL_CAP_BASE` | 20 | constant | 14–26 | band 0 点数过多，配装差异被淹没 | band 0 点数太少，五属性每项 2 点不可感 |
| `LEVEL_CAP_STEP` | 10 | constant | 6–14 | band 2 点数过多，`dual` 墙可行区变宽（容易被一装配装通吃） | band 2 点数不足，`dual` 墙可行区可能为空 |
| `BOSS_TO` | `[30,60,40]` 秒 | data file | Boss 5: 20–45；Boss 10: 45–120；Boss 15: 30–60 | 耐力墙可撑的人变多（`endurance` 失效）；`dual` 可行区变宽 | 耐力墙要更厚的血；`dual` 可行区可能为空 |
| `CORROSION_ONSET_SEC` | 20 | constant | 10–40 | 腐蚀起效太晚，band 2 的 hazard 在 boss 战里读不到 | 腐蚀太早，`dual` 墙的存活腿对 `VIT` 玩家近乎无解 |
| `BOSS_HEAL` | `[0,120,100]` 每秒 | data file | Boss 10: 100–150；Boss 15: 80–130 | 续航墙变成不可过 | 续航墙退化成普通墙（纯防御也能过） |
| `BOSS_HP/DMG/PER` | 见 F6 表 | data file | 每面墙独立 | `endurance`：`damage` 过高则无人可撑；`sustain`：`hp` 过高则 TTK 超时；`dual`：两条腿同时收紧 | `endurance`：`damage` 过低则谁都能撑；`sustain`：`hp` 过低则 TTK 永不过期；`dual`：可行区爆炸 |
| `BOSS_ARMOR` | `[0,12,9]` | data file | 每面墙独立，0–20 | 削 `playerDamage`，`sustain`/`dual` 的净输出腿收紧 | 净输出腿放宽，两墙向"打得动就行"退化 |

### 旋钮之间的相互作用

1. **`ARMOR_MAX` 与系统 5 的安全表、系统 3 的 `PEN_RATE` 三者互锁。** `ARMOR_MAX` 涨 → 系统 5 的最优配装可能翻转（禁入区）；`PEN_RATE` 若不跟着涨，破甲在高甲区间才回本。**改一个必须重跑 F1 的交叉点对齐与系统 5 的 F6 互不塌缩证明。**

2. **`LEVEL_CAP_STEP` 与 `BOSS_HEAL` 互锁。** 等级上限越高 → 玩家 DPS 越高 → 续航墙需要更高的回血才能保持"纯防御过不了"。**这是严格互逆的代价：可用点数与墙的余量互相牵制。** 若 Stage A 发现 band 2 点数实际可以过 120 的回血，先抬 `BOSS_HEAL`，不要降 `LEVEL_CAP_STEP`（降它会让 Pillar 6 的上限变紧）。

3. **`ARMOR_MIN/STEP` 与 `ENEMY_PEN_PROFILE` 方向相反地影响防御。** 高护甲怪 + 高来袭破甲 = 双削，玩家会感到"防御完全没用"。**band 2 的 `flank` 已经有 300 的来袭破甲，若 `ARMOR_MAX` 再上抬，band 2 会变成"只有 HP 有用"。**

4. **`BOSS_PEN` 与 `BOSS_TO` 互锁。** 对 **Boss 5** 这是最紧的一条：破甲越高 → `hitTaken` 越大 → 需要更多 `maxHp` 才能撑满 `timeoutSec`。**Boss 5 的 700 配 30 秒是已验证的组合（`tank` 吃 598/750，余量 25%）；改任一必须重跑 F6 的三个见证。**

5. **`STUN_PROFILE` 与系统 5 的 `CC_K/CC_CAP` 互锁。** 本系统只决定"有没有控制、多长"，系统 5 决定"韧能减多少"。**本系统不调 `CC_K/CAP`**——那是系统 5 的旋钮，这里只指向它。

6. **`CORROSION_ONSET_SEC` 与 `BOSS_HEAL` 在 `dual` 墙上互锁。** 腐蚀越早起效 → `survivalms` 越短 → 要么降 `healPerSec`（放宽输出腿），要么降 `bossDamage`（放宽存活腿）。**Boss 15 的 20 s / 100 heal / `damage` 20 是已验证的组合（`duel` 净 TTK 31.1 s，撑满 40 s）；改任一必须重跑 F6。**

> **与 art bible 的旋钮无关性。** 剪影拓扑（原则二）不随任何数值旋钮变化——它只随 `axis` 变化，而 `axis` 是**结构字段**，不是旋钮。**这是有意的：如果剪影能靠调数值改变，玩家读到的"我考耐力"就会因为一次平衡改动而变成谎言。**

## Cross-References

| 引用 | 引用谁 | 具体是什么 |
|---|---|---|
| F1 护甲分布 | `design/gdd/attributes-and-derived-stats.md` Tuning Knobs §5 | 落实其安全上限（20/30/40）与 OQ1 |
| F2 `incomingPEN` | `design/gdd/attributes-and-derived-stats.md` §R5 / §Dependencies | 落实其 `[0,0.90]` 义务与 OQ4 后半 |
| F3 控制敌人 | `design/gdd/attributes-and-derived-stats.md` §OQ2 / §Dependencies | 落实"每 band 至少一个控制敌人"，并在 band 0 超出要求 |
| F1 ↔ `PEN_RATE` | `design/gdd/item-and-affix-model.md` §F3 / Tuning Knobs 第 1 条 | 交叉点 `A* = 12.5` 落在 band 1 区间中部；**`0.056` 错值已改 `0.119`** |
| F5 `levelCap` | `design/gdd/game-concept.md` §已定 2026-11-24 第 4 条；`systems-index.md` 系统 4 行 | `20 + 10 × bandIndex` |
| R7 三面墙的轴 | `design/gdd/game-concept.md` Pillar 4 条 2（**2026-12-01 已改为三轴**）/ Pillar 5；`design/art/art-bible.md` 原则二 | endurance vs sustain 互逆 + 第三面双轴 |
| R9 hazard 归属 | `design/gdd/game-concept.md` §已定 2026-11-24 第 3 条 | band 0 无 / band 1 狭窄 / band 2 腐蚀（削护甲） |
| R10 `lootBand` | `design/gdd/item-and-affix-model.md` §F2 | 按 band 的稀有度与池深 |
| R3 敌人不用五属性 | `design/gdd/attributes-and-derived-stats.md` §Detailed Design 消费约定表 | 墙的构造性检验 |
| 剪影不可读风险 | `design/art/art-bible.md` §1 原则二、§3.2 | `dual` 的"两种语汇同时在场"与 `endurance` 的"宽矮比例"待美术确认 |
| `UnknownFloorError` 归属 | `design/gdd/state-envelope-and-migrations.md` C-4 `DecodeResult` | 它是**数据加载错误，不进 `FailureReason`**；见 §Edge Cases |

## Open Questions

| # | 问题 | 归属 | 目标解决时间 |
|---|---|---|---|
| OQ1 | **F6 的三组墙初始值（`endurance` 0/30/1300、`sustain` 1500/14/1200/heal120、`dual` 400/20/1300/heal100）是脚本在 161 点抽样网格上枚举出来的，未在真实数值下验证。** 网格是 4/6/8 步长、`RES ∈ [8,60]` 的抽样，不是连续空间；`PEN = 0` 是保守假设。Stage A 的任何参数漂移都可能让某条结论翻转。 | 系统 15 + 本系统 | Stage A 平衡期，debug 时间跳逐面墙 |
| OQ2 | **`levelCap` 曲线（20/30/40）是否太松或太紧？** 判据是"正常打完一个 band 时等级落在上限的 70–90%"。太松 → 等待仍有效（Pillar 6 失败）；撞顶 → 上限自己成了墙。 | 系统 7 + 本系统 | Stage A，debug 时间跳 |
| OQ3 | **`dual` 墙的剪影（实心厚块 + 外围环）与 `endurance` 的"宽矮比例"在 48–72 px 下是否可读为两种不同的墙，而不是"三个胖块"？** art bible 原则二只定义了两件语汇；`endurance` 靠比例区分，`dual` 靠叠加，两者都是新的读法。**另外：`design/art/art-bible.md` 第 53 行与第 194 行仍把这种语汇叫「破甲型」——名称已与数据不符（没有破甲墙了）。本次改动的批准范围不含 art bible，故未改；art-director 必须在剪影 spike 时一并改名（建议「耐力型／防御型」），否则美术文档与 `axis` 枚举各说各话。** | 23/24 + art-director | Stage B 前的剪影 spike（含 art bible 两处改名） |
| OQ4 | **`axis` 是否只允许三种？** 若 Alpha 的 100 层需要更多墙的类型（如"控场型"），那会引入第四条轴，也会引入第三种剪影。 | 本系统 + 概念 | Alpha 设计期（100 层扩展时） |
| OQ5 | **`encounterWeights` 是否保证每个 band 的每个 `slot` 都被实际遇到？** 若 `band 2` 的 `flank` 权重设为 0，band 2 的来袭破甲整条消失；若 `band 1` 的 `rear` 为 0，200‰ 的破甲永不出现。 | 系统 10 | 系统 10 GDD 落笔时 |
| OQ6 | **F4 的数值模板是否让 `HP` 必须在 band 间加满？** 我在 F4 的边界分析里断言"若玩家的 HP 不跟着 band 涨，band 2 的 28 点伤害对 100 血是 4 击"。这条对系统 3 的装备预算与系统 12 的加点分布提出了隐含要求，需回填。 | 系统 3 / 12 / 5 | 系统 12 GDD 落笔时 |
| OQ7 | **本系统被定为完整 GDD（2026-11-30 用户裁定），推翻了概念文档第 645 行"系统 4 只写 quick-spec"的决定。** 需要回写概念文档的 Stage A 六份 GDD 清单，否则下一个读概念的人会按旧清单行事。 | 概念文档 | 下一次概念修订 |
| OQ8 | **`data/config.json` 目前只有 `seed/volume/speed`，且 `seed` 是裸数字，与本文件要求的 `{value,...}` 形状不符。** 本系统的全部 `data file` 旋钮**当前不存在于任何数据文件**—按 `data-files.md` 的"无孤儿数据条目"规则，第一个楼层代码故事必须把它们落盘（含 `FAMILY_ARMOR`、`FAMILY_STAT`、`CORROSION_ONSET_SEC`）。 | 实现故事 | 第一个楼层故事 |
| OQ9 | **跨层感知（"跨过第 6 层时感到进了一章"）无法自动测。** 它依赖 F4 的数值跳变 + `levelCap` 跃升 + 色温带，三者叠加是否可感只有试玩能答。**其中第三项目前还不存在**：art bible §4.4 的色温带跨 10 层一档，所以第 6 层没有色温切换，只有第 11 层有——**第 6 层这一章的视觉载体是空的**（本次审查 [RECOMMENDED]，未解决）。两条出路：把 §4.4 的色温档改成 5 层一档（art-director 的决定，不在本系统权限内），或接受第 6 层只靠数值跳变与 `levelCap` 制造章节感并重新校准 70–90% 判据。 | UX / art-director / 本系统 | Stage A 前 30 分钟试玩 |
| OQ10 | **`endurance` 墙在 Pillar 4 条 2 的概念原文里没有对应句。** 概念已验证为「破甲型（DEF 无效）vs 续航型（DPS 压不过回血）」，本 GDD 改为「耐力型（撑住）vs 续航型（压过回血）」。**概念文档 Pillar 4 条 2 已于 2026-12-01 同步改写**，但该改写的设计后果——"破甲从墙机制降级为 band 2 的日常威胁"——需 `/consistency-check` 复核它是否削弱了诊断屏的「破甲穿透防御」叙事。 | 概念 / 系统 17 | 下一次一致性检查 |
| OQ11 | **`endurance` 墙让 Boss 5 变成"打不死的墙"，玩家可能读成"这面墙没有输出要求"。** 实际上它要求 `timeoutSec` 内不死——纯输出配装（`glass`）25 秒就死。**这一读法是否会让玩家误以为"永远打不死 = 永远过不去"**，需要在 Stage A 用调试工具确认玩家能识别"撑住即胜利"。 | UX / 系统 15 | Stage A 试玩 |

## Acceptance Criteria

**12 条规则（R1–R12）+ 6 个公式（F1–F6）各有至少一条。** 标〔Unit〕的可由本系统单测关闭；标〔Integration〕的依赖未落笔的下游，**不能靠本系统关闭**；标〔Stage A〕的需要真实数值或试玩，**GDD 阶段只能写成待办，不能宣称通过**。

### 数据结构与加载（R1–R5, R11, R12）

1. **GIVEN** 一张合法的 15 行 `FloorDefinition` 与 3 行 `BossDef`，**WHEN** 加载，**THEN** 得到 15 个楼层对象与 3 个 Boss 对象，且同一时刻只有一个楼层驻留。〔Unit〕
2. **GIVEN** 任一行含函数值或类实例，**WHEN** 深拷贝往返（`structuredClone` 只有在**数据里根本没有函数**时才成立——AC2 的旧写法自相矛盾，本版改成"表里不含函数，因此深拷贝是恒等的"），**THEN** 往返前后 JSON 序列化结果逐字节相等。〔Unit〕
3. **GIVEN** 任一 `EnemyRow`，**WHEN** 检查其类型，**THEN** 9 个字段（`enemyId`、`family`、`slot` 为字符串，其余 7 个为整数）全部通过类型检查，且 `incomingPEN ∈ [0,900]`、`armor ≥ 2`、`hp ≥ 1`、`damage ≥ 1`、`periodMs` 与 `stunMsBase` 为非负整数毫秒。〔Unit〕
4. **GIVEN** 30 行 `EnemyRow`（15 层 × 每层 2–3 个），**WHEN** 检查每行的 `family` 与 `slot`，**THEN** `family ∈ {brute, stalker, swarm}` 且 `slot ∈ {front, flank, rear}`。〔Unit〕
5. **GIVEN** 任一 `EnemyRow`，**WHEN** 检查键集合，**THEN** **不含** `POW/SPD/RES/VIT/HP` 中任何一个（五个属性名在敌人行里不出现）。〔Unit〕
6. **GIVEN** 任一层的数据行，**WHEN** 检查 `poolLayout`，**THEN** 不含任何像素字段（无 `x`/`y`/`px`/`screenX`）。〔Unit〕
7. **GIVEN** 任一离线相关字段，**WHEN** 检查单位，**THEN** `periodMs`、`stunMsBase`、`healPerSec`、`resolveTimeoutSec` 均为整数（无浮点、无小数秒）。〔Unit〕

### Boss 轴与 check 一致性（R6, R7, F6）

8. **GIVEN** 一张 `BossDef`，**WHEN** `axis = endurance` 且 `hp ≠ 0`，**THEN** 加载被拒绝并具名报错。〔Unit〕
9. **GIVEN** 一张 `BossDef`，**WHEN** `axis ∈ {sustain, dual}` 且 `healPerSec = 0`，**THEN** 加载被拒绝并具名报错。〔Unit〕
10. **GIVEN** 一张 `BossDef`，**WHEN** `axis ∈ {sustain, dual}` 且 `hp = 0`，**THEN** 加载被拒绝并具名报错。〔Unit〕
11. **GIVEN** 一张 `BossDef`，**WHEN** `checks[]` 与 `axis` 构造出的 check 族不一致，**THEN** 加载被拒绝，报错信息同时列出 `axis` 与 `checks`。〔Unit〕
12. **GIVEN** 一张 `BossDef`，**WHEN** `checks[]` 含 `survival`/`ttk`/`heal` 以外的字符串，**THEN** 加载被拒绝并列出全部未知项。〔Unit〕
13. **GIVEN** Boss 5/10/15，**WHEN** 读 `axis`，**THEN** 分别是 `endurance` / `sustain` / `dual`。〔Unit〕
14. **GIVEN** Boss 15，**WHEN** 求值 `checks[]`，**THEN** `heal`/`ttk`/`survival` 三项**全部**为 true 才算过（任一 false 即败）。〔Unit，集成于 15〕

### `enemyArmor` 分布（F1 — 回答系统 5 OQ1、系统 3 前提）

15. **GIVEN** F1 的参数，**WHEN** 逐层求值 `brute` 护甲，**THEN** band 0 落在 `[3,7]`、band 1 在 `[8,16]`、band 2 在 `[14,20]`，且中位数为 **`5/12/18`**。〔Unit〕
16. **GIVEN** 任一层的全部 `family`，**WHEN** 比较该层最高与最低护甲，**THEN** 比值 **≤ 2.0**。〔Unit〕
17. **GIVEN** 系统 3 的 `PEN_RATE = 0.08`，**WHEN** 计算交叉点 `A* = 1/0.08 = 12.5`，**THEN** `A*` 落在 band 1 的 `brute` 区间内部（`8 < 12.5 < 16`），即 band 1 的破甲既有亏也有赚。〔Unit〕
18. **GIVEN** band 0 的全部护甲值，**WHEN** 与 `A* = 12.5` 比较，**THEN** 全部小于 `A*`（破甲在 band 0 是负资产）。〔Unit〕
19. **GIVEN** F1 的任一层，**WHEN** 其护甲与系统 5 的安全上限比较，**THEN** 不超过安全上限（20/30/40）。〔Unit〕
20. **GIVEN** `ARMOR_MAX` 被上调到系统 5 的安全上限，**WHEN** 重跑系统 5 的 F6，**THEN** 最优配装在两边界之间出现翻转——**本条只能由系统 5 关闭**。〔Integration〕

### 来袭破甲与控制敌人（F2, F3 — 回答系统 5 OQ4/OQ2）

21. **GIVEN** F2 的参数，**WHEN** 逐项检查，**THEN** 全部 `incomingPEN ∈ [0,900]`，且 Boss 10 为 0、Boss 5 为 700、Boss 15 为 400。〔Unit〕
22. **GIVEN** 玩家 `VIT 10`、遇 Boss 5，**WHEN** 计算 `DR‰`，**THEN** 从 `166`（`10/60`）降到 `56`（`3/53`），差 **≥ 100 千分点**。〔Unit〕
23. **GIVEN** band 0/1/2，**WHEN** 数 `STUN_PROFILE` 中 `> 0` 的项，**THEN** 分别是 **1/2/3** 个，且对应 `stunMsBase > 0`。〔Unit〕
24. **GIVEN** 玩家 `RES` 从 8 提到 20、遇 600 ms 眩晕，**WHEN** 按系统 5 F7 的整数安全式算 `stunMs_eff`，**THEN** 从 `500 ms` 降到 `400 ms`（差 100 ms）。〔Unit，依赖系统 5 F7〕

### 数值模板与 `levelCap`（F4, F5, R4, R8）

25. **GIVEN** F4 的参数，**WHEN** 逐层求值 `brute` 的 `hp`/`damage`，**THEN** 两者都单调不减，且 band 内的变化为 **+40.0%**。〔Unit〕
26. **GIVEN** 任一 band 的边界，**WHEN** 比较 band 末层与下一 band 首层，**THEN** `hp` 与 `damage` 的跳变**严格大于**该 band 内的变化（当前 `hp` +66.7%/+63.3%，`damage` +42.9%/+42.9%，band 内 +40.0%）。〔Unit〕
27. **GIVEN** 全部 15 层的 `periodMs`，**WHEN** 逐层比较，**THEN** 单调不增（允许相等）。〔Unit〕
28. **GIVEN** `floor`，**WHEN** 求 `bandIndex`，**THEN** `bandIndex = floor((floor−1)/5)`，且第 5 层归 band 0、第 6 层归 band 1，边界不摆动。〔Unit〕
29. **GIVEN** bandIndex 0/1/2，**WHEN** 求 `levelCap`，**THEN** 分别是 20/30/40，且可分配点为 19/29/39。〔Unit〕
30. **GIVEN** 一个 band 被正常打完，**WHEN** 记录玩家等级，**THEN** 等级落在 `levelCap` 的 **70–90%**——**本条只能由 Stage A 的 debug 时间跳关闭**。〔Stage A〕

### 三面墙的严格互逆（F6）

31. **GIVEN** `tank`（24/12/20/30/75，161 点）与三面墙，**WHEN** 求值，**THEN** 过 Boss 5（30 s 内吃 598 < `maxHp` 750），且败 Boss 10（净输出为负）与 Boss 15（净输出为负）。〔Unit·依赖系统 5 公式〕
32. **GIVEN** `glass`（70/50/15/10/16，161 点）与三面墙，**WHEN** 求值，**THEN** 过 Boss 10（净 TTK 9.0 s ≤ 60 s，期间吃 84 < 160），且败 Boss 5（30 s 吃 667 > 160）与 Boss 15（腐蚀后 11.7 s 就死，`survival` 腿败）。〔Unit〕
33. **GIVEN** `duel`（36/42/9/10/64，161 点）与三面墙，**WHEN** 求值，**THEN** 过 Boss 15（净 TTK 31.1 s ≤ 40 s，撑满 40 s），且败 Boss 5、Boss 10。〔Unit·依赖系统 5 公式〕
34. **GIVEN** `balanced`（40/30/24/30/37，161 点），**WHEN** 对三面墙求值，**THEN** 三面全败——**均匀分点不是任何一面墙的答案**。〔Unit·依赖系统 5 公式〕
35. **GIVEN** 161 点预算下的配装网格（`POW` 12–120 步 4、`SPD` 10–50、`VIT` 10–108 步 6、`HP` 10–150 步 6、`RES` 补足余额且 ∈ [8,60]，共 ≥ 11 000 个），**WHEN** 按 F6 求值三面墙，**THEN** 通过 B5 的集合、通过 B10 的集合、通过 B15 的集合**两两交集为空**，且三墙交集为空。〔Unit·依赖系统 5 公式〕
36. **GIVEN** Boss 15 的可行区（161 点下 ≥ 20 个网格点），**WHEN** 枚举该区，**THEN** 其中**没有**任何纯输出或纯防御配装（即 `POW+SPD ≥ 140` 或 `VIT+HP ≥ 140` 的极端形状）——**"双轴"名不副实即为失败**。〔Unit·依赖系统 5 公式〕
37. **GIVEN** 三面墙的任意参数朝安全范围边缘漂移 ±10%，**WHEN** 重跑 AC31–34，**THEN** 互逆关系仍成立——**本条只能由 Stage A 在真实数值下关闭**。〔Stage A〕

### 加载期校验与失败路径（R6, Edge Cases）

38. **GIVEN** 存档楼层大于数据表长度，**WHEN** `setFloor`，**THEN** 抛出具名 `UnknownFloorError(floor)`，不夹紧到最后一层；**且该错误不进入系统 1 的 `DecodeResult`**。〔Unit〕
39. **GIVEN** `floor % 5 = 0` 而无 `bossId`，或 `floor % 5 ≠ 0` 而有 `bossId`，**WHEN** 加载，**THEN** 拒绝并具名报错。〔Unit〕
40. **GIVEN** 两层引用同一 `bossId`，**WHEN** 加载，**THEN** 拒绝并报出两个楼层号。〔Unit〕
41. **GIVEN** 某层 `encounterWeights` 全为 0，**WHEN** 加载，**THEN** 拒绝并报出楼层号。〔Unit〕
42. **GIVEN** 某层的某个 `slot` 权重为 0（如 band 2 的 `flank`），**WHEN** 加载，**THEN** 输出**具名警告**（含楼层号与 slot），但**不拒绝**。〔Unit〕
43. **GIVEN** `poolLayout.poolsPerScreen` 超出 art bible §4.4 的每带区间（band 0：8–10、band 1：7–9、band 2：6–8）或 §6.3.1 的元素上限 9，**WHEN** 加载，**THEN** 输出**具名警告**（含楼层号、实际值与两个界），但**不拒绝**。〔Unit〕
44. **GIVEN** 数据表在 `Loaded` 后尝试热改，**WHEN** 写入，**THEN** 被冻结拒绝（改表必须重启）。〔Unit〕
45. **GIVEN** 任一 `FloorDefinition` 行，**WHEN** 检查其字段集，**THEN** 恰含 R2 列出的 12 个字段，无多余键。〔Unit〕

### 跨系统契约（Integration）

46. **GIVEN** 系统 6 落笔，**WHEN** 检查其战斗代码，**THEN** 敌人数值只从 `EnemyRow` 读，无任何写死的怪物常数。〔Integration〕
47. **GIVEN** 系统 7 落笔，**WHEN** 检查其等级代码，**THEN** 等级在本系统给的 `levelCap` 处停止，且 XP 撞顶后的去向有定义。〔Integration〕
48. **GIVEN** 系统 10 落笔，**WHEN** 检查 hazard 实现，**THEN** 只有一份实现，且离线（18）与在线循环调用同一个函数；`CORROSION_ONSET_SEC` 与减半系数从 F6 读取，不另定义。〔Integration〕
49. **GIVEN** 系统 15 落笔，**WHEN** 检查 `resolveBoss`，**THEN** 它读 `checks[]` 求值，不自己发明 check 表达式；取整方向与 F6 一致（`hitsIn` 向下取整、腐蚀边界含 `pre`）。〔Integration〕
50. **GIVEN** 系统 17 落笔，**WHEN** 检查诊断屏实现，**THEN** 它把 `survival`/`ttk`/`heal` 三项分别翻译成可读句，且不依赖任何词汇表之外的 check 名。〔Integration〕

### 已知风险（诚实记录）

- **AC31–36 是手写脚本按系统 5 的公式重算的结果，不是运行中的游戏。** `src/game/` 目前只有 `rules.ts` 与 `save/`，没有我方属性派生代码——这些 check 的"玩家伤害/攻速/减伤"是我在脚本里按系统 5 的公式重写的，**不是导入系统 5 的实现**。两者若有偏差，AC31–34 的结论会跟着偏。
- **AC35 的网格是抽样**（4/6/8 步长、`RES ∈ [8,60]`），**不是连续空间**。"交集为空"是在这 11 000 个点上成立，不是定理。
- **`PEN = 0` 是保守假设。** 带破甲词条的配装会提高 `playerDamage`；AC31–34 不带 PEN，所以"过"的结论偏保守、"败"的结论偏宽松。**真实配装带 PEN 时互逆余量可能更窄**（非 PEN 方向的组合空间更大），Stage A 必须带 PEN 重跑。
- **AC30、AC37 无法在 GDD 阶段关闭**，必须靠 Stage A 的 debug 时间跳。
- **`axis` 只有三个取值，art bible 只定义两种剪影语汇。** `endurance` 靠比例、`dual` 靠叠加，两者都不新增语汇但都是新读法。若 23/24 实现时判定不可读，必须回到 §R7 的裁定，而不是在美术层私自加第三种形状——那会让 `axis` 与剪影失去一一对应。
- **`endurance` 墙的"打不死"是数据哨兵（`hp = 0`），不是引擎特性。** 若系统 15 或 6 把 `hp = 0` 解读成"零血目标 = 立即击杀"，测试会看到这面墙"秒过"。**加载期校验（AC8）是唯一的防线，必须在实现时第一条写。**



<!-- ========== item-and-affix-model.md ========== -->
## Summary

`item-and-affix-model` 定义一件装备**是什么**、词条**怎么生成**、以及为什么"换一件装备"能改变结果而不只是改变数字。它是索引里依赖者最多的系统（8 个），因为掉落（9）、宝箱（11）、拆解（13）、背包（19）、耐久（27）、crafting（28）、ilvl（29）全都要读同一个物品形状。

**它不拥有属性数值**——力/速/韧/体/破甲的公式属于系统 5。本系统只决定：这些属性的**点数从哪来、怎么分配、什么形状能出现**。两者的边界是「系统 5 算数，系统 3 决定喂进去什么数」。

核心存储形状由概念文档定义：`{ baseId, rarity, ilvl, affixSeed }`，另有**可选的第五字段 `spec`**（2026-12-07 加入，只由系统 13 的水槽写入）。**词条不存**，读取时由 `affixSeed` 派生。这让 60 格背包在存档里只有约 4.3 KB（**加上 `spec:null` 后约 4.7 KB**），且装备表成为词条池的唯一真相来源。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: attributes-and-derived-stats

## Detailed Design

### Core Rules

**R1 — 一件装备是五个字段，词条仍不存。**

```
{ baseId, rarity, ilvl, affixSeed, spec? }
```

`affixSeed` 是一个非负整数（`0 ≤ seed ≤ 0xFFFFFFFF`）。**词条在读取时派生**，不进入存档。`spec` 是**可选的第五字段**，只由系统 13 的水槽写入；`undefined` 或 `null` 表示「按 `affixSeed` 派生」，这是绝大多数的物品。

`spec` 是一个对象：

```
spec = { alloc: { POW?, SPD?, RES?, VIT?, HP?, PEN?: int }, kBoost?: int }
```

- `alloc` —— 玩家指定的分配（哪些属性、各多少点），受 R3 预算、R4 上限、R5「必须掷满」约束
- `kBoost` —— 升档带来的 `k` 上限增量（系统 13 的升档写入），缺省 0

> **第五字段是 2026-12-07 的决定，推翻了原来的四字段硬约束。** 概念文档第 389 行与本文件旧版都写死了四字段，理由是字节预算与「词条不存」。系统 13 的水槽要求玩家**指定**形状而不是抽一个——而指定结果必须存在某个地方。可选字段是代价最小的一处：**未购买的物品多 12 字节（`"spec":null,`），已购买的物品多约 55 字节**，60 格背包从 ~4.3 KB 升到 ~4.7 KB（全部未指定）。essence 购买受价格限制，一次 15 层通关大约只有 1–5 件带 `spec`，所以真实体积接近 4.7 KB。**词条仍然不存**——`spec` 存的是「玩家要哪个形状」，不是派生出的属性值。
>
> **升档为什么不能直接改 `rarity`（2026-12-07，关键）。** `rarity` 是 F4 哈希的输入之一，所以**改它会让整件装备重掷成另一个形状**——那正是概念第 585 行禁止的「随机 reroll」，而且玩家付了钱却拿到一件不可预期的东西。所以升档写成 `spec.kBoost`（一个叠加增量），`rarity` 保持原值。`kBoost` 只放宽 `k` 上限与词条池层级，**不放宽 `PEN` 上限**（系统 13 R4）。
>
> **`spec` 不能取代 `affixSeed`。** 一件带 `spec` 的物品，其 `affixSeed` 仍然存在且仍然参与哈希。这样「同一件物品」的身份仍由四元组决定，而 `spec` 是一层叠加。

**R2 — 派生是纯函数，输入只有这五个字段。**

```
deriveAffixes(baseId, rarity, ilvl, affixSeed, spec?) -> { POW?, SPD?, RES?, VIT?, HP?, PEN?: int }
```

当 `spec` 为 `undefined`/`null` 时行为与旧版**逐位相同**（这是迁移安全的前提：所有既有存档没有这个字段，派生结果不变）。当 `spec` 存在时：

- `spec.alloc` **覆盖分配**（哪些属性、各多少点），但仍受 R3 的固定预算、R4 的稀有度上限与 R5 的「必须掷满」约束——**`spec` 不能凭空增加总点数**；
- `spec.kBoost` **放宽** `k_max` 与池层级，但不放宽 `PEN_MAX_POINTS`。

**`spec` 不进入哈希**：它是叠加层，不参与决定「掷出什么」，只覆盖结果。
同样输入永远同样输出。不读时钟、不读全局 RNG 游标、不读玩家状态。**这是可复现的前提**：没有它，存档往返后玩家会看到不同的装备。

> **PEN 返回的是整数千分比，不是浮点。** `PEN_permille = min(900, points_to_PEN × 80)`；调用方除以 1000 得到 0.0–0.90。这与系统 5 的 `PCT_STORAGE_SCALE=1000` 契约一致，且避免浮点求和在多件装备相加时破坏逐位一致的重放（C-3）。R10 也要求百分比以整数千分比存储。
>
> **纯度要求 `deriveAffixes` 内部构造一个一次性种子化 PRNG**，绝不调用系统 2 的有状态游标（`rngCursor`）。见 F4 规格。`affixSeed` 由系统 9 在生成时从计数器 RNG 取出并写入——那是**上游**的一次状态推进，不是本函数读取状态。

**R3 — 总预算恒定，与稀有度无关。**
每个部位的每件装备花掉同样的预算 `B = 24`。稀有度只决定两件事：**最多能掷几个属性 `k`**，与**能掷进哪个词条池层级**。

> **这是本系统最重要的一条决定。** 若预算随稀有度增长（普通 12 点、传奇 30 点），传奇在每一个场景都更强。用统一 fixture（enemyHp 520、护甲 0）取每档最优伤害形状：12 点是 18 125 ms、24 点是 10 000 ms、30 点是 7 700 ms——预算每涨一档，击杀只会更快，无场景反转。恒定预算下则是单轴各有单调最优（伤害 k=2、纯生存 k=1），但**胜负裕度（先杀死/别先死）的最优解随目标移动**——**没有哪一个形状在所有目标下都最优**。
>
> **预算从 18 定为 24（2026-11-27 修订）。** 本文件的所有原始表格都是在 24 点下平衡的；18 是后来一次求稳的改动，它把形状差异从约 29% 收窄到约 18%，反而削弱了 keystone 改变结果的能力。现回到 24，并把所有表格在 24 下重算（见 §Formulas）。

**R4 — 稀有度放宽上限，不收窄。**
| 稀有度 | `k` 上限 | 词条池层级 | `PEN` 点数上限 | 专有 |
|---|---|---|---|---|
| 普通 common | 1 | 1 | 0 | — |
| 稀有 rare | 2 | 2 | 0 | — |
| 史诗 epic | 3 | 3 | 6（≈48% 破甲） | 破甲（浅） |
| 传奇 legendary | 4 | 4 | 12（=90% 破甲，封顶） | 破甲（深） |

**传奇可以掷出与稀有完全相同的 k=2 形状**——实测 TTK 完全相同（10000ms），没有强度膨胀。它多出来的只是**选项**：能出 k=3/k=4，能出更深的破甲。

> **"浅/深破甲"现在有公式了（2026-11-27 修订）。** 旧版本 R4 写了"破甲（浅）/（深）"却没有任何实现——F3 只有一个 `PEN_RATE`，两者相同。修订后：史诗的 `PEN` 点数上限 **6**（→ 48%），传奇上限 **12**（→ 90% 封顶）。`PEN` 点数是**该稀有度的预算分配上限**，不是另立费率。这同时消解了旧的 `points_to_PEN` 域矛盾（旧表写 1–11，AC13 用 12，实际可达 24）。**传奇的 PEN 上限 12 点 × 0.08 = 0.96 → 钳到 0.90**，这是唯一能到达 0.90 的路径；史诗永远到不了。

**R5 — 总预算必须被掷满。**
掷出的**分配点数**之和**恰好等于 `B = 24`**。注意：破甲一旦钳到 0.90 就**不可从派生值反推回点数**（`0.90/0.08 = 11.25`，非整数），所以本不变量只在**折算前**的分配值上成立，绝不能在折算后的属性值上校验。超出该稀有度 PEN 上限（R4）的点数**再分配给其余属性**，不得凭空蒸发——那会让"掷得不好所以点数少了"，等于把预算又变成随机。

> **修订（2026-11-30）。** 旧 AC5 写"点数之和（破甲按 F3 折算）恰为 18"，对任何 PEN ≥ 12 的装备都失败（折算后是 11.25 点）。现明确：和 = 24 是**分配值**的不变量，折算后的 PEN 另行校验（见 AC5 拆分）。
>
> **"再分配"要求 k≥2，且当 k=1 时破甲必须先从抽取池剔除。** 当 `k_eff = 1` 且唯一属性是 `PEN` 时，24 点无法塞进上限 6（史诗）或 12（传奇），合法拆分集合为空——"再分配给其余属性"无处可去。规则：**k=1 时从抽取池中剔除 `PEN`**（武器的 k=1 只在 POW/SPD 中选），破甲只在 k≥2 时出现。这样"再分配"总有落点，且 `randomComposition` 的合法集合永不为空（F4 step 4 / F4a 的 `|S|>0` 断言）。

**R6 — 破甲吃预算，且只出现在史诗以上。**
`PEN` 不是一个免费附加项。每 1 点预算换成固定百分比的破甲（§F3）。因此一件带破甲的传奇，其平加属性点数必然少于同稀有度不带破甲的装备。**普通与稀有的词条池中根本不包含 `PEN`**（见 R4 与 F4 的池过滤）——不是"掷不出"，是"池里没有"。

> **这是破甲作为"情境性词条"成立的全部依据。** 用统一 fixture（enemyHp 520，`{POW:10,SPD:10,PEN:4}` 32% 破甲 对 `{POW:14,SPD:10}` 无破甲，两者都满 24 点、SPD 相等）：护甲 0 时带破甲更**慢**（12,000 vs 10,000 ms，平加点数被吃掉）；**护甲 10–12 打平**（16,500 / 17,500 / 19,000 ms，两侧同值）；护甲 13 起破甲**反超**（19,000 vs 20,000 ms），护甲 20 时 29,000 vs 43,500 ms。平手点 `A*≈1/PEN_RATE` 的下缘落在护甲 10、上缘落在 12，与身份一致。若破甲不花预算，它就是无条件的乘数，传奇永远更强。交叉点身份见 §F3。

**R7 — 三个部位有各自的词条池。**
| 部位 | 词条池 | 理由 |
|---|---|---|
| 武器 weapon | `POW`, `SPD`, `PEN`（PEN 仅史诗+，见 R6） | 攻 / 破甲（唯一能出 PEN 的部位） |
| 护甲 armor | `RES`, `VIT`, `HP`, `POW` | 防（带一点力，避免纯防装完全无用） |
| 饰品 charm | 全五属性（`POW/SPD/RES/VIT/HP`） | **唯一能出攻速（SPD）又能配任意形状的部位** |

部位**不改变预算 `B`**，只改变能出什么。这让 `3 部位 × 形状` 组成可辨识的掉落空间，而不需要为每个部位单独调预算。

> **修订（2026-11-27）：** 五属性改版后，护甲池也扩到 4 个属性，**护甲与饰品在 k=4 时都能掷满 4 个属性**——所以饰品不再胜在"属性个数更多"，而是胜在"能出 SPD 且能任意组合"（武器有 PEN 但无 RES/VIT/HP；护甲无 SPD/PEN）。"唯一全能"的旧措辞已修正。**武器是唯一能出破甲的部位**，因此破甲的形状只可能出现在武器上。

**R8 — 拆解价值只按来源与出处、不按形状；MVP 为扁平计价。**
一件装备拆解得多少 essence，**不看掷出的形状好坏**。理由：如果按形状给价，玩家会开始评估"这件值不值得拆"，把拆解变成第二套判断——而 Pillar 4 的判断应该只关于**穿什么**，不是**算账**。

> **扁平计价，以 systems-index 为准（2026-11-27 修订）。** 旧版本 F5 给了按稀有度递增的 `{1,3,8,20}`，与 `systems-index.md` 第 134 行及 `game-concept.md` 第 512 行的**扁平**契约直接冲突（手动 1.0/件、溢出 0.005/件、整数累加器、采购定价 120）。稀有度阶梯会让 2,050 件/日的溢出量产出约 5,000 essence/日，而校准值是 10.25——**200–500 倍的漏洞，摧毁 Pillar 6**。现裁决：**以 systems-index 为准**；F5 只写扁平契约，"按稀有度递增"记为被否决方案并附理由。essence 的最终定价归系统 13。
>
> **出处必须参与定价（2026-11-30 修订，D2/B15）。** 仅区分"手动 vs 溢出"不够——**挂机也是手动可拆的**。一次回归时背包里那 60 件是流逝时间产出的（`game-concept.md` 514 行：2,110 件/天、上限 60），按 1.0 手动拆 = 每次回归 60 essence，日回归玩家约 **70.5/day**，120 采购只需 **1.7 天**，而非 11.7 天——这才是 Pillar 6 的大洞。规则：**手动 1.0 只适用于"本会话内新拾取"的物品；跨回归仍在背包里的物品按溢出价 0.005 计**。这把"主动 > 缺席"从一句口号变成机制，且不依赖玩家是否记得在离开前清包。该规则属于 F5 冻结的**形状契约**（是机制，不是数字），最终值仍归系统 13。

**R9 — 同一 `(baseId, rarity, ilvl, affixSeed)` 永远派生出同一件装备。**
`affixSeed` 必须是确定性的整数，范围 **`0 ≤ seed ≤ 0xFFFFFFFF`**，不能用 `Math.random()`。它由系统 9（掉落）在生成时从计数器 RNG 取一个 uint32 写入。

> **为什么是 uint32 而不是任意整数（2026-11-30 修订）。** `Number.isInteger` 对 `2**53`、`1e21` 都为真，把 seed 域锁在 uint32 有两个真实理由：(a) **序列化成本**——uint32 的十进制最多 10 位，封顶了每件装备的 JSON 字节数；(b) **`-0` 陷阱**——`-0` 通过 `Number.isInteger(-0) && -0 >= 0` 检查，却序列化成 `0`，使"同一 seed"在内存与存档里不是同一个值。旧文另给了一条**错误的**理由——"32 位哈希会把 `4294967295` 变成 −1 导致不同 seed 碰撞"：`makeRng` 用 `seed | 0` 把 uint32 映射到同一位模式的 int32，`0xFFFFFFFF|0 = -1` 只是另一种符号视图，没有别的合法 uint32 也映射到 −1，所以并不存在这种碰撞。`makeRng` 必须原样接受任何 uint32（含 `0xFFFFFFFF`）。

**R10 — 词条不得互相破坏系统 5 的保证。**
本系统生成的词条必须满足系统 5 §Dependencies 的五条义务：破甲加算上限 0.90；百分比加算不相乘；百分比存整数千分比；同一属性不同时出现正负百分比；五个原始属性最小 1。

### States and Transitions

一件装备在生命周期里经历这些状态。**本系统只拥有前三段**，其余属于别的系统。

| 状态 | 谁负责 | 本系统的责任 |
|---|---|---|
| **生成（生成裸数据）** | 9 掉落 / 11 宝箱 | 提供 `makeItem(baseId, rarity, ilvl, affixSeed)` |
| **在背包里** | 19 背包 | 无——四个必填字段（+ 可选 `spec`）就是全部 |
| **派生（被读取/展示）** | 本系统 | `deriveAffixes(...)` 纯函数 |
| **被穿上** | 8 配装 | 派生出 `Σflat` / `Σpct` 交给系统 5 |
| **被拆解** | 13 essence | 提供扁平 `dismantleValue()` |
| **被替换/丢弃** | 19 背包 | 无 |

> **没有"鉴定"状态。** 这是刻意的：`affixSeed` 存下来的一刻，词条就已经确定，只是还没算。玩家不需要一个"点开看看"的动作，因为挂机游戏里那会变成 60 次点击。UI 直接展示派生结果。
>
> **修订订正（2026-11-27）：** 旧表把背包状态误写成"在背包里（未鉴定）"——与本节的"没有鉴定状态"自相矛盾。已删除"（未鉴定）"。**"何时首次看到形状"仍是未决 UX 问题**：地面掉落若直接显示派生属性则没有揭示节拍，若只显示光晕则拾取即揭示。记入 §Open Questions（OQ6）。

### Interactions with Other Systems

| 系统 | 方向 | 接口 |
|---|---|---|
| **5 attributes-and-derived-stats** | 本系统 → 5 | 派生出的 `{POW, SPD, RES, VIT, HP}` 五属性 + `PEN`（破甲，非属性）。5 只管算，不管来源 |
| **8 equipment-and-statblock** | 8 ← 本系统 | 8 对每件已穿装备调用 `deriveAffixes`，把所有平加/百分比相加 |
| **9 loot-and-auto-pickup** | 9 ← 本系统 | 9 生成 `affixSeed`，调用 `makeItem`。**9 不做词条逻辑** |
| **11 chest-system** | 11 ← 9 | 见索引：11 只排程与累积，内容由 9 滚。本系统不感知宝箱 |
| **13 essence-and-dismantle** | 13 ← 本系统 | `manualDismantleValue()` / `overflowYield(n)`（扁平计价，见 F5） |
| **19 bag-cap** | 19 ← 本系统 | 背包存五字段的数组（`spec` 可为 `null`）；`bag.items[]` 的形状由本系统定义 |
| **27 durability / 28 crafting / 29 ilvl** | Alpha | 本系统现在定的形状必须能容纳它们（见 §Open Questions） |

**反向义务（本系统要求他们做的）：**
- **系统 9 必须**从计数器 RNG 取 `affixSeed`，不能用 `Math.random()`。
- **系统 8 必须**通过 `deriveAffixes` 读装备，不得缓存或自行推算。
- **系统 4 必须**保证 `enemyArmor` 落在系统 5 给的安全上限内，否则破甲的平衡前提失效。
- **系统 19 必须**把 `affixSeed` 当不透明整数存，不得截断或规范化。

## Formulas

### F1 — 每部位总预算

The per-slot budget is defined as:

`B = 24` （属性点，所有稀有度相同）

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `B` | int | 18–30 | data file | 每件装备可分配的总属性点 |
| `slotCount` | int | 3（MVP） | constant | 装备部位数 |
| `totalGearPoints` | int | `B × slotCount` = 72 | calculated | 全身装备提供的总点数 |

**Output Range:** 三件装备共 72 点。对当前**五属性基础池 50 点**（`BASE_POW 12 + BASE_SPD 10 + BASE_RES 8 + BASE_VIT 10 + BASE_HP 10`）是 **144%**。这是刻意的量级——装备该能显著改变结果，但不该主导（否则加点与判断被淹没）。

> **修订（2026-11-27）。** 旧文本写"对基础池 40 点是 135%"——两处都错：40 是**已被系统 5 废弃的四属性池**（其 Tuning Knobs 明确标注废弃），当前五属性基础是 **50**；且预算已从 18 改回 24，所以 72/50 = **144%**，不是 135%。注意若把升级点（band 1 约 19 点）也计入，占比会降到约 104%——**装备占比随 band 递减**，这是设计意图（装备在早期更强、后期让位给加点）。调 `B` 时必须重算系统 5 的护甲安全上限。

**Example:** 一件 k=2 的稀有武器，`B=24` 分成力 14 / 速 10。玩家 `POW 12 + 14 = 26`、`SPD 10 + 10 = 20`。

### F2 — 稀有度到形状上限

The rarity cap formula is defined as:

`k_max(rarity) = { common: 1, rare: 2, epic: 3, legendary: 4 }`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `rarity` | enum | 4 档 | data file | 装备稀有度 |
| `k_max` | int | 1–4 | calculated | 该稀有度最多能掷出的属性个数 |
| `k_actual` | int | 1–`k_max` | calculated（RNG 决定） | 实际掷出的个数，加权偏向中值 |

**Output Range:** 1–4。**传奇不强制 k=4**——它可以掷出 k=1（普通形状）且强度完全相同。

**Example:** 传奇装备掷出 `k_actual=2`，形状 `{POW:14, SPD:10}`。与一件掷出同样结果的稀有装备**逐位等价**——实测 TTK 相同（10000ms），无强度膨胀。

> **修订（2026-11-27）。** 旧例写 `{POW:14, SPD:4}`"TTK 10000ms"——那在 B=24 下实际是 **14300ms**，10000ms 对应的是 24 点最优形状 `{POW:14, SPD:10}`（POW 26 / SPD 20 / 20 刀 × 500ms）。已更正为真值。

> **`k_actual` 的加权分布必须偏向中值，不是均匀。** 若 k 均匀分布，传奇有较高概率掷出 k=4 的"坏形状"（伤害比 k=2 低 11%），玩家会觉得传奇在坑他。建议权重 `[1,4,3,1]`（k=1..4），让 k=2 最常见。

> **加权表的分片必须固定（2026-11-27 修订）。** 对稀有（`k_max=2`）而言，`[1,4,3,1]` 是切片到 `[1,4]`（k=2 占 80%）还是保留整表再钳位（k=2 占 89%），会给出不同的稀有度分布。规定：**`weights = rarityWeights.slice(0, k_max)` 后归一化**。

### F3 — 破甲折算

The penetration conversion formula is defined as:

`PEN_permille = min(900, points_to_PEN × 80)`
`PEN = PEN_permille / 1000`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `points_to_PEN` | int | 1–12 | calculated（从 `B` 里分配，上限见 R4） | 分给破甲的预算点数 |
| `PEN_RATE` | int | 80（即 0.08） | data file（`pen_rate_permille`） | 每点预算换来的破甲千分比 |
| `PEN_CAP` | int | 900（即 0.90） | constant（继承系统 5） | 破甲上限千分比 |
| `PEN_permille` | int | 0–900 | calculated | 最终破甲（整数千分比，存储与相加都用它） |
| `PEN` | rational | 0–0.90 | calculated（= `PEN_permille/1000`） | 仅在交给系统 5 公式时一次性展开 |

**Output Range:** 8%（1 点）到 **90%**（12 点封顶）；11 点为 88%，第 12 点只把 880‰ 抬到 900‰（**边际值仅为其余点的 25%，见下**）。PEN 点数上限按稀有度（R4）：史诗 ≤ 6，传奇 ≤ 12。

> **为什么是整数千分比（2026-11-27 修订，计数于 2026-11-30 更正）。** 旧版把 PEN 当浮点 `min(0.90, pts×0.08)` 返回；三件装备（各 1–11 点）的破甲浮点相加，在 **1331 种组合中有 37 种**偏离精确的整数千分比值（如 `{1,1,7}` 得 `0.7200000000000001`），且 `floor(enemyArmor×(1−PEN))` 随之在其中 **27 种**组合的某些护甲值上翻一位。旧文写的是 1286/1331 与 308——高估了约 35 倍；缺陷是真的，但比旧文所说罕见得多，仍会击穿逐位一致重放（C-3），只是涉及的配装更少。改成整数千分比后，相加是整数加法，只在最后除以 1000 一次。

**Example:** `points_to_PEN = 4` → `PEN_permille = 320` → `PEN = 0.32`（32%）。此时剩余 `24 − 4 = 20` 点分给其他属性。

> **`PEN_RATE = 0.08` 是整个系统的平衡支点，不是随手取的值。**
>
> **交叉点身份：** 纯 `p` 点 `POW` 与 `p` 点 `PEN` 互换、**其余属性全部固定**时，两者打平所需的敌方护甲是 **`A* = 1 / PEN_RATE`**——与 `B`、与投入点数无关。`PEN_RATE = 0.08` → 交叉点 **护甲 12.5**（逐位推导：`0.08·A = 1`，`floor` 在 `A=12.5` 处不改变结果；只有 p=12 撞 0.90 封顶时才失效）。
>
> **⚠️ 这条身份有前置条件，不能套到所有比较上。** 它只对**纯粹的 `POW ↔ PEN` 互换、其余属性完全相同**成立。§R6/AC14/15 的 fixture `{POW:10,SPD:10,PEN:4}` vs `{POW:14,SPD:10}` **SPD 相等（10 vs 10）**，正是纯换，身份适用——实测 TTK 在**护甲 12** 打平（19,000 = 19,000 ms），护甲 13 起 PEN 胜（19,000 vs 20,000），护甲 0 时稀有胜（10,000 vs 12,000）。但 **AC12** 的 fixture `{POW:12,SPD:8,PEN:4}` vs `{POW:14,SPD:10}` 动了 SPD（8 → 10），`A*=12.5` 在那里**不**适用，实测交叉点在**护甲约 10**（16,124 vs 16,500 ms），比身份预测得更早。
>
> | `PEN_RATE` | 交叉点 `A* = 1/PEN_RATE` | 评价 |
> |---|---|---|
> | 0.04 | **25** | 交叉点落在系统 4 安全区（band 2–3 护甲约 12–20）之外，破甲几乎永远无用 |
> | **0.08** | **12.5** | 交叉点在 band 2 护甲区间下缘，破甲是情境性选择 |
> | 0.12 | **8.33** | 交叉点前移，破甲在 band 1–2 就回本，成为通用解 |
>
> **让交叉点落在 band 2–3（护甲 12–20）的费率是区间 `0.050–0.083`，不是单点 0.08。** `0.08` 落在区间下缘，所以交叉点在 band 2 的底部而非中部；若系统 4 的典型护甲偏高，可上调 `PEN_RATE` 把交叉点推进 band 中部（旧文"0.08 是唯一"是错的）。
>
> **修订（2026-11-30）。** 旧文本的敏感度数字是错的：写"0.12 → 交叉点 6"（实为 **8.33**）、"0.04 → 26"（实为 **25**）。且旧版"25% 慢"与"32% 破甲"两个数不自洽——32% 破甲只花 4 点，对应平加少 4 点，无甲时应慢约 15%；要慢 25% 须花 6 点（48% 破甲）。现已改用交叉点身份表述，并补上前置条件与费率区间。
>
> **高护甲饱和边界（2026-11-30 改）。** `damage = max(1, POW − floor(armor×(1−PEN)))`。要区分两个不同的说法：
> - **"当前配装的伤害先触底 1"**：对 POW 26 / PEN 0.32，`floor(armor×0.68)` 在 **护甲 37** 时首次 ≥ 26 → 伤害 1。但这**不代表 PEN 失效**——同一护甲下把 PEN 提到 0.90 得 `floor(37×0.10)=3`，伤害 23。
> - **"PEN 再高也救不了"**（真正的死区）：需要 `floor(armor×(1−PEN_CAP)) ≥ POW`，即 `floor(armor×0.10) ≥ 26` → **护甲 ≥ 260**（且从护甲 250 起伤害已钉在 1–2）。
>
> 旧文把第一个说法写成"无论 PEN 多高伤害都是 1"，与自身前提（PEN 升高时 LHS 下降）矛盾。系统 4 应把护甲约束在**远低于 250** 的区间；`enemyArmor` 上限以系统 5 的安全表为准（band 1 约 20）。

### F4 — 派生算法

The derivation procedure is defined as:

```
# ── 0. 入口与纯性 ─────────────────────────────────────────────
deriveAffixes(baseId, rarity, ilvl, affixSeed):
    if rarity not in RARITY or baseId not in TABLE: return null   # 未知输入，见 Edge Cases
    if not isUint32(affixSeed): throw RangeError                 # 见下方 isUint32 定义

# ── 1. 确定性哈希（FNV-1a 32-bit，全整数运算，Math.imul）────
    h = 0x811C9DC5
    for i, token in enumerate([baseId, rarity, str(ilvl), str(affixSeed)]):
        if i > 0: h = fnvStep(h, 0xFF)          # 分隔字节，防拼接歧义（见下）
        for byte in utf8(token):
            h = fnvStep(h, byte)
    # fnvStep(h,b) = Math.imul(h XOR b, 0x01000193) >>> 0
    # 必须用 Math.imul + >>> 0：直接 (h^b)*0x01000193 会溢出浮点精度变负数

# ── 2. 一次性种子化 PRNG（makeRng，见 src/game/rules.ts:29）───
    rng = makeRng(h)              # 每次调用新建，绝不读系统 2 的 rngCursor
    # mulberry32 的 JS 导出名是 makeRng，不是 mulberry32；它做 seed|0（接受任意 uint32）

# ── 3. 选取 k（按稀有度切片后的权重，中值优先）────────────────
    k_max = K_MAX[rarity]                         # common1 rare2 epic3 legendary4
    w     = K_WEIGHTS.slice(0, k_max)             # [1,4,3,1] 切片后归一化
    k_roll= weightedPick(rng, w) + 1              # 1..k_max（一次 rng 抽取，累积减）

# ── 4. 构建该部位 + 稀有度的词条池（含 PEN 稀有度门与 k=1 门）──
    pool = SLOT_POOL[slot(baseId)]                # R7 的三张池子
    pool = [a for a in pool if (a != 'PEN' or RARITY_RANK[rarity] >= RARITY_RANK['epic'])]
    if k_roll == 1:                               # k=1 时剔除 PEN（R5/F4a：否则拆分集合为空）
        pool = [a for a in pool if a != 'PEN']
    k_eff = min(k_roll, len(pool))                # 池不足则钳位（如传奇武器 3 属性）

# ── 5. 无放回选属性，按池声明序返回（顺序决定点数归属！）──────
    attrs = chooseK(rng, pool, k_eff)             # Fisher–Yates 于池序副本，取前 k_eff，再按池序回排

# ── 6. 分配点数：每份 ≥1 且和恰为 B，PEN 受稀有度上限 ────────
    pen_max = PEN_MAX_POINTS[rarity]              # common/rare 0, epic 6, legendary 12
    split = randomComposition(rng, B, k_eff, cap=(indexOf('PEN', attrs), pen_max))
    # cap 只在 attrs 含 PEN 时生效；均匀星棒 + 具名采样（见 F4a）；
    # 先断言合法集合 |S| > 0，否则抛 RangeError（不得返回 undefined）

# ── 7. 折叠为结果（PEN 转整数千分比，余点已在 step 6 重分配）──
    result = {}
    for i, attr in enumerate(attrs):
        pts = split[i]
        if attr == 'PEN': result.PEN = min(900, pts * PEN_RATE)   # PEN_RATE=80
        else:             result[attr] = pts
    return result
```

> **`isUint32` 必须显式排除 `-0`。** 定义：`isUint32(x) = Number.isInteger(x) && x >= 0 && x <= 0xFFFFFFFF && !Object.is(x, -0)`。裸的 `Number.isInteger(x) && 0 ≤ x ≤ 0xFFFFFFFF` **会接受 `-0`**（`Number.isInteger(-0)===true`、`-0>=0===true`），使 AC4 要求的 `RangeError` 无法成立。

> **哈希必须带分隔符、且必须用 `Math.imul`。** (a) **分隔符**：无分隔的 token 拼接会碰撞——`[baseId,'rare','1','8841']` 与 `[baseId,'rare','18','841']` 产生同一字节流、同一哈希（实测均得 `891961850`）。在 token 间插入 `0xFF` 字节（合法 UTF-8 不会出现单独的 `0xFF`）即可区分。(b) **`Math.imul`**：`((h XOR b) * 0x01000193)` 的中间积超出 `Number.MAX_SAFE_INTEGER`，JS 会退化为浮点并给出**负数**（实测 `-468965076`），必须 `Math.imul(h^b, 0x01000193) >>> 0` 保持 32 位非负。

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `hash(...)` | uint32 | `0..2^32−1` | calculated（FNV-1a） | 四字段的确定性混合，**非负**（`spec` **不进入**哈希——它是叠加层，见 R1/R2） |
| `K_WEIGHTS` | int[4] | `[1,4,3,1]` | data file | k=1..4 的抽取权重，按 `k_max` 切片后归一化 |
| `K_MAX` | int[4] | `[1,2,3,4]` | constant | 稀有度 → k 上限 |
| `RARITY_RANK` | int map | common 0 / rare 1 / epic 2 / legendary 3 | constant | **稀有度门必须用整数比较**；`'rare' >= 'epic'` 在 JS 里是字符串比较且为 `true`，会让稀有武器掷出 PEN |
| `PEN_MAX_POINTS` | int[4] | `[0,0,6,12]` | data file | 稀有度 → PEN 分配点上限（R4） |
| `slot` | enum | weapon/armor/charm | calculated（`baseId` 前缀） | 装备部位 |
| `k_eff` | int | 1–`min(k_max, |pool|)` | calculated | 实际属性个数 |
| `split` | int[] | 每份 ≥1，和 = `B` | calculated | 每个属性分到的点数（**分配值，非折算值**） |

**Output Range:** 恰好 `k_eff` 个键，**分配点数之和恰为 `B = 24`**（PEN 的分配点计入，折算后另算）。

**Example（黄金向量）：** `baseId='weapon.01'`、`rarity='rare'`、`ilvl=1`、`affixSeed=8841` → 具体形状**必须在实现时用 golden-vector 锁定**（见 §Acceptance Criteria 的 AC25），不得手算，因为哈希与 PRNG 的具体输出取决于实现参数。

> **`split` 必须是"每份 ≥1 的整数组合"，不能是"逐个掷点"。** 逐个掷点会让某些掷法产生"某属性 0 点"，等于实际 k 变小但预算没满——违反 R5。数学上这是把 `B` 分给 `k` 个正整数，方案数 `C(B−1, k−1)`：`B=24, k=2` → 23 种，`k=4` → 1771 种。

#### F4a — `randomComposition` 的分布（此前未定，OQ5 在此解决）

**规定：均匀分布在所有"每份 ≥1、和 = B"的组合上（均匀星棒）。** 采样用**星棒计数 + 固定枚举序**，保证可复现：

```
randomComposition(rng, B, k, cap):
    # cap = (index, max) 仅在 attrs[index] 是 PEN 时传入；否则 None
    S = enumerateCompositions(B, k, cap)     # 每份 ≥1，和 = B，且第 index 份 ≤ max
    assert |S| > 0, "empty feasible set"     # 见下；绝不返回 undefined
    return S[floor(rng() * |S|)]             # rng() < 1，故索引必 ∈ [0,|S|)
    # 绝不"采样后再钳位"——那会消耗预算（违反 R5）

enumerateCompositions(B, k, cap):
    # 生成 (p1,…,pk)，p1 最外层、逐坐标升序（字典序），每份 ≥1，和 = B
    # (p1,…,pk) 的索引 = 该枚举序中的位置；同一 B、k、cap 下枚举结果确定
```

> **`|S| = 0` 必须被 `assert` 拦住（2026-11-30 修订）。** 旧版在 `k_eff=1` 且 `attrs=[PEN]` 时，把 24 点全压进一个受 6/12 上限约束的份——合法集合为空，`S[floor(rng()*0)] = S[0] = undefined`，`split` 变 NaN，静默击穿 R5。`k_eff=1` 时 PEN 已在 step 4 被剔除，正常路径不会触发；但数据文件把 `PEN_MAX_POINTS` 误设为 0（而 PEN 仍在池中）等情形仍会走到这里，所以 `|S|>0` 断言是必需的，且必须抛具名 `RangeError` 而非返回 `undefined`。

> **为什么是均匀而非"偏向均衡"（2026-11-27 决策）。** 均匀让 `{23,1}` 与 `{12,12}` 在 k=2 时等概率（各 1/23）。偏向均衡会削弱极端形状的价值，且让"形状是选择"变模糊。均匀分布明确、可测，AC 可用固定 seed 列表验证直方图。**注意"均匀"指"在组合上均匀"，不是"在 k−1 个均匀切点"上均匀**——后者的质量集中在 `{B/k,…}` 附近，是另一种分布，实现时必须用组合计数索引，不得用切点法。**PEN 的稀有度上限通过"在 cap 内枚举后再采样"实现，不是采样后截断**——后者会让超限点数蒸发，击穿 R5。

> **`chooseK` 必须按池声明序返回。** `zip(attrs, split)` 用属性**顺序**决定点数归属：`['POW','SPD']+[14,10]` 是 `{POW:14,SPD:10}`，`['SPD','POW']+[14,10]` 则是 `{SPD:14,POW:10}`。规范：`chooseK = Fisher–Yates(rng, pool 的副本) 取前 k_eff，再按池原序回排返回`——若返回 Set 或哈希序，同一 seed 在不同引擎会给出不同装备，违反 R2/R9。

> **全 PEN 空装不可出现（2026-11-30 修订）。** 旧文说"k=1 传奇武器约 1/9 是废品"。实际比例是 `P(k=1) × P(PEN|k=1) = 1/9 × 1/3 ≈ 1/27`，且现行规则在 `k=1` 时把 PEN 从池中剔除（step 4），所以该情形**根本不再产生**；`PEN_MAX_POINTS` 的 cap 与 F4a 的 `|S|>0` 断言是第二道防线。k≥2 时，传奇 PEN 至多 12 点，超过上限的点按 R5 重分配给其余属性。

#### F4b — 版本与迁移（2026-11-30 重写）

派生读取三样**非版本化**输入：物品表（`slot`/池）、`PEN_MAX_POINTS`/`K_WEIGHTS`、算法本身。任一改动会静默改写所有已存装备的形状——这正是 state-envelope 禁止的静默数据错。

**裁决：算法版本存于信封层（`schemaVersion` 旁），不是 `bag` 片。** 理由：`equipped` 是**独立片**（state-envelope `equipped` 归系统 8），装备的同一件物品也可能同时出现在 `bag` 与 `equipped`；把版本塞进 `bag` 片保护不到已穿装备。版本必须在**比任何片都高的层**，让 `bag` 与 `equipped` 共读同一数字。

**迁移只能是"重算 + 明确告知"，不能"大包内混版本"。** 由于 `deriveAffixes` 是纯函数（R2），它没有"旧算法"可调——一旦算法变，旧物品的形状定义就变了。两条不可兼得的路：(a) **快照**派生结果 = 把词条数组塞进存档，与 R1「词条不存」及字节预算冲突；(b) **静默重算** = 改变玩家已穿的属性而玩家不知情。选定：(b) 重算，**但迁移必须是一次性、显式的，并在回归摘要（系统 21）里告诉玩家"装备属性因规则更新重算"**——把"静默"变成"可见"。这与 state-envelope 的"失败不写"一致：迁移前先在内存里算出新旧形状，若玩家拒绝则整体放弃本次更新（回滚），绝不半写。

> **注意 `spec` 不参与这条迁移叙事。** `spec` 是玩家显式购买的形状，**重算不得覆盖它**——若算法更新改变了派生规则，带 `spec` 的物品仍按玩家的指定分配，只是其派生值随新规则重算。否则一次算法更新会静默抹掉玩家花 essence 买的东西。

> **AC（新增，见 AC28）：** 给一件 vN 装备写入 vN+1 的算法/表后，`load` 必须(a) 重算出确定的新形状，(b) 在回归摘要里登记"本次有 K 件装备重算"。不得出现"部分装备用旧规则、部分用新规则"的混合状态。

### F5 — 拆解价值

The dismantle value is **flat in MVP**（不按稀有度、不按形状，但按**出处**）:

`manualDismantleValue(provenance) = provenance == 'thisSession' ? 1 : 0.005` （本会话新拾取 1/件；跨回归背包物品按溢出价）
`overflowYield(acc, n) = { essence: floor((acc + n) / 200), remainder: (acc + n) mod 200 }` （整数累加器，0.005/件）

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `manualDismantleValue` | rational | 1 或 0.005 | data file（**系统 13 拥有最终值**） | 手动拆解一件的 essence；按 `provenance` 定价 |
| `provenance` | enum | thisSession / carriedOver | calculated（物品的 `pickedAt`，19 拥有） | 本会话新拾取 vs 跨回归留存 |
| `n` | int | ≥0 | calculated（溢出件数） | 本次溢出自动拆解的件数 |
| `acc` | int | 0–199 | **入参**（`essence.accumulator`，由调用方传入） | 溢出累加器余数，跨会话保留 |
| `overflowYield` | pure `(acc,n)→{int,int}` | — | calculated | 整数累加器：每 200 件记 1 essence，余数返回给调用方**写回**状态 |

**Output Range:** 本会话手动每件 **1**；跨回归手动每件 **0.005**；溢出每 **200** 件 **1**（即 0.005/件）。**只看来源与出处，不看稀有度、不看形状**（R8）。

**Example:** 拆解一件本会话传奇得 1 essence；拆解一件昨夜挂机留在背包里的传奇得 0.005（走累加器）。背包满时 2,050 件溢出产出 `floor(2050/200) = 10` essence + 余数 50。

> **`overflowYield` 必须是纯函数、单写者（2026-11-30 修订）。** 旧版签名只收 `n` 却在体内读 `essence.accumulator`——既违反 R2 纯度，又允许系统 18（离线重放）与系统 13（回归结算）各调一次、把同一批 `n` 记两遍。裁决：`overflowYield(acc, n)` 是**纯的**，只返回增量与余数；**系统 13 是 `essence.accumulator` 与 `essence.value` 的唯一写者**，每次溢出事件写一次：`{e, r} = overflowYield(acc, n); value += e; accumulator = r`。任一其它调用方只能读，不能写。

> **`acc` 的边界必须测：** `n=0`（无变化）；`n=199`（acc→199，得 0 essence）；`n=200`（acc→0，得 1）；两次 `n=30` 于 `acc=150`（第一次得 0、acc→180，第二次得 1、acc→10，合计 1，不是 2）。

> **出处定价是 R8 的机制部分（2026-11-30，见 R8）。** 本会话 1.0、跨回归 0.005 使"主动 > 缺席"成立；单靠"手动 vs 溢出"不够，因为挂机产出的 60 件也能手动拆。

> **裁决：扁平，以 systems-index 为准（2026-11-27）。** 旧版用稀有度阶梯 `{1,3,8,20}`，与本文件自身"溢出同价"及 `systems-index.md` 第 134 行（手动 1.0 / 溢出 0.005 / 采购 120）**三方矛盾**。稀有度阶梯会让 2,050 件/日的溢出产出约 5,000–6,000 essence/日（按 70/20/8/2 稀有度混合估算约 4,800/日——**该混合是假设，9 的掉落表未落笔**），而校准值是 **10.25**——一个 100× 以上的漏洞，直接摧毁 Pillar 6（"等更久必须无效"）。**被否决的方案：** 稀有度阶梯 `{1,3,8,20}`。若未来要重新引入，**必须**先重算 120 采购定价与 23× 主动/离线比值，并同步改本行、§Edge Cases 与 systems-index。

> **稳态日流量是 2,110，不是 2,050（2026-11-30 修订）。** 2,050 = 2,110 − 60 只是**第 0 天**（背包首次装满吸收 60 件）。稳态背包已满，溢出 ≈ 2,110/天 → 10.55 essence/天 → 11.4 天/采购。旧文 10.25 与 11.7 是首日数，已标为"day 0"。

### F6 — ilvl（存而不用）

`ilvl` 在 MVP **只被存储，不参与任何计算**。

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `ilvl` | int | 1–100 | data file（楼层 band） | 物品等级 |

**Output Range:** MVP 中 `deriveAffixes` **不读 `ilvl` 决定强度**（它只作为 `hash` 的输入，以防两件同 `affixSeed` 的不同 ilvl 装备掷出相同形状）。

**Example:** 两件 `affixSeed` 相同但 `ilvl` 为 1 与 15 的装备，形状**不同**——因为 `ilvl` 进了 hash——但**强度相同**（预算都是 24）。

> **ilvl 在 MVP 只是"形状扰动器"，不是进度轴（2026-11-27 澄清）。** 它进了 hash 却没有改变任何装备的强度，所以 §Dependencies 里"系统 29 必须让 ilvl 真的参与派生"这条义务 **在 MVP 未满足**——系统 29 不能宣称它已实现。这是有意的：MVP 三个 band 的词条池已由稀有度区分，再叠 ilvl 会让 15 层内的变化过密。
>
> **Alpha 才让 ilvl 解锁词条池（数字或池深）。** 概念文档：「ilvl 必须按 band 解锁新词条池，否则它只是'数字变大'的跑步机」。注意：**加深点数会破坏恒定预算**（R3），所以 Alpha 的 ilvl 增长轴只能走"解锁新词条/新属性"或"更高稀有度上限"，不能走"更多点数"。且 ilvl 一旦参与派生，就必须遵守 F4b 的 `affixAlgoVersion` 迁移。记入 §Open Questions（OQ2）。

## Dependencies

**上游：**

| 系统 | 硬/软 | 本系统要什么 |
|---|---|---|
| **5 attributes-and-derived-stats** | **硬** | 五个属性的名字与语义（POW/SPD/RES/VIT/HP）、破甲的位置（F1 的 `PEN`）、破甲上限 0.90、以及 `enemyArmor` 的安全上限（决定 `PEN_RATE` 的校准） |
| **2 counter-rng** | 硬（由 9 代持） | 一个可复现的 uint32 整数源，用于 `affixSeed`。本系统自己不调 RNG |

> **上游只有两个，且都已被设计。** 系统 5 已完成 GDD；系统 2 是纯技术系统（`rngCursor` 在信封里），本系统不需要它的 GDD 细节，只需要"`affixSeed` 从计数器 RNG 取一个 uint32"这条约定。
>
> **索引待补：** `systems-index.md` 系统 3 的 Depends On 列当前只列了 `attributes-and-derived-stats`，**漏了 counter-rng（2）**。本 GDD 依赖它是硬的（seed 来源），需回填索引。

**下游（8 个，索引里最多的）：**

| 系统 | 它读本系统的什么 | 本系统对它的义务 |
|---|---|---|
| **8 equipment-and-statblock** | `deriveAffixes(...)` | 纯函数，无缓存 |
| **9 loot-and-auto-pickup** | `makeItem(baseId, rarity, ilvl, seed)` | 不替 9 做掉落概率 |
| **11 chest-system** | 间接（经 9） | 无——11 不感知形状 |
| **13 essence-and-dismantle** | `manualDismantleValue(provenance)` / `overflowYield(acc, n)` | 扁平 + 按出处计价（R8/F5），不相乘稀有度 |
| **19 bag-cap** | 物品形状 | 形状必须紧凑（约 74 码元/件；带 `spec` 约 108 码元） |
| **27 durability**（Alpha） | `baseId` 指向的装备表行 | 表行必须能容纳耐久字段 |
| **28 crafting**（Alpha） | `deriveAffixes` 的确定性 | 必须能"重掷"（换 seed）而不改形状规则 |
| **29 ilvl**（Alpha） | `ilvl` 字段 | **MVP 只进 hash 扰动形状，不改强度**；Alpha 才必须真的参与派生（F6） |

**本系统明确不做的事：**
- 不决定掉落概率（→ 9）
- 不算属性值（→ 5）
- 不管背包容量（→ 19）
- 不管 essence 定价（→ 13 覆盖 F5 的数值，本系统只冻结"扁平 + 按来源"的形状）
- 不存盘（→ 1 的 `bag` 片由 19 写，形状由本系统定）

**双向一致性待办：**
- 系统 8、9、13、19 落笔时必须回指本系统，并复述 `deriveAffixes`、`makeItem`、`manualDismantleValue`/`overflowYield` 的签名。
- **系统 4 必须回填 `enemyArmor` 的实际 band 分布**——F3 的 `PEN_RATE=0.08` 是按"band 2–3 护甲落在 12–20"校准的（纯换交叉点 `A*=1/PEN_RATE=12.5`；AC14/15 那对 SPD 相等、实测打平在护甲 12，与身份一致）。若系统 4 定出别的分布，`PEN_RATE` 必须重算；护甲上限以系统 5 安全表为准（band 1 约 20），真死区在护甲 ≥ 260，远不可达。**这是完整 DPS×EHP 证明的前置——在系统 4/15 落笔前，本系统的最优解论证只是机制方向，不是最终校准。**
- **系统 5 的 OQ4 由本系统回答**：系统 5 的 OQ4 原文是"破甲词条的出现频率 / 典型 PEN 值"（不是"能否出"）。本系统已定：`PEN` 只在史诗以上出现（R4/R6），且只在武器槽。可提供的典型值：史诗 ≤ 48%（6 点）、传奇 ≤ 90%（12 点封顶）；纯换交叉点见 F3。
  > **修订（2026-11-30）：** 旧文把系统 5 的 OQ4 误述为"band 1 能出破甲吗"，并据此说"band 1 护甲安全上限 3"——**两处都错**。系统 5 的 OQ4 原文是"破甲词条的出现频率/典型 PEN 值"；band 1 的护甲安全上限按系统 5 的 Tuning Knobs 是**约 20**（属性池 41，49%），不是 3。
- **VIT 支配是系统 5 的缺陷（2026-11-30 联合发现，D2）。** 系统 5 的 `EHP = 10·HP·(VIT+50)/50` 使 VIT 被 HP 严格支配（基础值处 +1 HP = +12 EHP、+1 VIT = +2，6:1），护甲槽分给 VIT 的点是"税"。目标：VIT 的边际 EHP 进入 HP 的 2 倍以内。**在系统 5 修复前，本系统不宣称护甲槽"形状选择已被证明"。**
- **索引待办已解决（2026-11-30 核对）：** `systems-index.md` 系统 3 的 Depends On 列**已包含** `counter-rng`，本条旧待办已过时，删除。

## Tuning Knobs

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `SLOT_BUDGET` | 24 | data file | 18–30 | 装备主导游戏，加点与判断被淹没 | 装备无关紧要，Pillar 4 失去载体 |
| `PEN_RATE` | 80‰（0.08/点） | data file | **60–100‰** | 交叉点 `A*=1/PEN_RATE` 前移，破甲过易回本，成为通用解 | 交叉点后移出安全区，破甲永远无用 |
| `PEN_CAP` | 900‰（0.90） | constant（继承 5） | 800–950‰ | 接近 1 时护甲设计失效 | 高甲场景只能堆力 |
| `K_WEIGHTS` | `[1,4,3,1]` | data file | 中值权重 ≥ 两侧 | 传奇常见好形状，稀有失去意义 | 传奇常出坏形状，玩家觉得被坑 |
| `PEN_MAX_POINTS` | `[0,0,6,12]` | data file | 史诗 3–8、传奇 10–16 | 高稀有度破甲更强，情境性减弱 | 破甲到不了高甲区间，成死词条 |
| `SLOT_POOL_WEAPON` | `[POW,SPD,PEN]` | data file | 3–4 个 | — | — |
| `SLOT_POOL_ARMOR` | `[RES,VIT,HP,POW]` | data file | 3–5 个 | — | — |
| `SLOT_POOL_CHARM` | 全 5 属性 | data file | 必须 5 个 | — | 饰品失去"唯一全能"的地位 |
| `MANUAL_DISMANTLE` | 1 | data file（**系统 13 拥有**） | — | 拆解收益过高，随机掉落变成资源农场 | 拆解无意义，背包上限只剩防爆 |
| `OVERFLOW_YIELD` | 0.005（1/200 累加器） | data file（**系统 13 拥有**） | 0–0.0049 | 缺席可刷，Pillar 6 失效 | 溢出无收益，背包更早变成纯删除 |

> **修订（2026-11-27）关键改动：**
> - `SLOT_BUDGET` 18 → **24**（所有表格按 24 重算；见 §Formulas）。
> - `PEN_RATE`/`PEN_CAP` 改为整数千分比（见 F3），不再是浮点。
> - **新增 `PEN_MAX_POINTS`**（R4 的"浅/深破甲"终于有实现）。
> - `DISMANTLE_VALUES [1,3,8,20]` **删除**，改为扁平的 `MANUAL_DISMANTLE`=1 与 `OVERFLOW_YIELD`=0.005，归系统 13 拥有（见 F5，与 systems-index 一致）。

### 旋钮间的相互作用

1. **`PEN_RATE` 与系统 4 的 `enemyArmor` 分布强耦合。** 交叉点身份 `A* = 1/PEN_RATE`，与 `B` 和投入点数都无关。当前 `PEN_RATE = 0.08` → 交叉点 **护甲 12.5**，依赖"band 1 的护甲区间 8–16 把它装在中部"（band 0 全区间 < 12.5，破甲在那里恒为负资产）。若系统 4 把护甲整体压低 30%（`brute` 中位数变成 3.5/8.4/12.6），`PEN_RATE` 必须**上调**到约 `1/8.4 ≈ 0.119`（交叉点仍落在新区间中点）。**旧文写的 `0.056` 是算术错误，方向也写反了**——压低护甲需要更大的 `PEN_RATE`，不是更小的。**注意饱和区**：护甲过高时 `floor(armor×(1−PEN)) ≥ POW`，破甲价值反而归零。

2. **`SLOT_BUDGET` 与系统 5 的属性池耦合。** 预算 24 × 3 部位 = 72，对五属性基础池 **50** 点是 **144%**（若计入 band 1 升级点 19，则约 104%）。若 `SLOT_BUDGET` 提到 30（总 90 = 180%），系统 5 的 `enemyArmor` 安全上限也要跟着涨——否则护甲相对装备变弱，`PEN` 的价值下降。

3. **`K_WEIGHTS` 与稀有度感知耦合。** 若玩家抱怨"传奇不如稀有"，先查权重是否过于偏向 k=4。`[1,4,3,1]` 切片后 **k=2 在每档都是众数：稀有 80%、史诗 50%、传奇 44%**（不是全局 44%）。k=2 正是"伤害最优形状"。**此断言由 AC26 按稀分别验证**（旧文"k=2 占 44%"只对传奇成立）。

4. **`PEN_MAX_POINTS` 与 `PEN_RATE`、`PEN_CAP` 三者共同决定破甲天花板。** 传奇 12 点 × 0.08 = 0.96 → 钳 0.90；若把 `PEN_RATE` 降到 0.06，12 点只有 0.72，得抬 `PEN_MAX_POINTS` 才能重到 0.90。三者要一起调。

> **没有"词条数值随机浮动"。** 同一 `(baseId, rarity, ilvl, affixSeed)` 的点数是确定的整数。理由：浮动会让"这件装备多少点"不可比较，而玩家的核心判断是形状比较。概念的"词条是形状不是大小"要求形状可读，浮动会破坏可读性。

> **⚠️ 外置数据待落盘（2026-11-30 修订）。** 本表所有标 `data file` 的旋钮**当前不存在于任何数据文件**——`data/config.json` 只有 `seed/volume/speed`。按 `data-files.md` 的"无孤儿数据条目"规则，不应在代码引用它们之前预先写入。**第一个词条代码故事必须**把下列键加入 `data/config.json`。**标量用 `{value,min,max,step}`；数组用 `{value:[…]}`（无 min/step）**——旧文说"每个值形如 `{value,min,max,step}`"无法表示数组：
> - 标量：`slot_budget`=24、`pen_rate_permille`=80、`overflow_yield`=0.005
> - 数组：`k_weights`=[1,4,3,1]、`pen_max_points`=[0,0,6,12]
> - 池（字符串数组）：`slot_pool_weapon`=["POW","SPD","PEN"]、`slot_pool_armor`=["RES","VIT","HP","POW"]、`slot_pool_charm`=["POW","SPD","RES","VIT","HP"]
>
> 在此之前，本表的"来源"列应读作"**应来自数据文件**"。`PEN_CAP` 是继承系统 5 的 `constant`，不进本文件。现有 `seed: 1` 是裸数字，与新形状不符；**迁移时**把它改成 `{value:1}` 或视为历史遗留，由实现故事决定（记入 OQ4 同类待办）。

## Cross-References

| 引用处 | 引用对象 | 引用了什么 |
|---|---|---|
| §Overview 恒定预算 | `game-concept.md` 第 179 行 Pillar 4 条 1 | 「每部位有固定的属性预算，词条在预算内随机分配形状」 |
| §Overview 论点 | 本文件 §Player Fantasy + §Formulas F3 | 「最优解随目标移动」——**概念文档未含此论证，本文件补足** |
| R1 存储形状 | `game-concept.md` 第 389 行 | `{baseId, rarity, ilvl, affixSeed}` 原文 |
| R3/R4 稀有度模型 | `game-concept.md` 第 179 行 | 「传奇是形状不同，不是统一更大」 |
| F3 破甲折算 | `design/gdd/attributes-and-derived-stats.md` F1 | `damage = max(1, POW − armor×(1−PEN))` |
| F3 `PEN_CAP` | `design/gdd/attributes-and-derived-stats.md` R4 | 破甲加算上限 0.90 |
| F3 交叉点校准 | `design/gdd/attributes-and-derived-stats.md` Tuning Knobs | `enemyArmor` 安全上限表（band 1 约 20，非 3） |
| R10 五条义务 | `design/gdd/attributes-and-derived-stats.md` §Dependencies | 系统 3 必须履行的契约 |
| R8 / F5 拆解计价 | `systems-index.md` 第 134 行 | 「手动拆解 1.0/件，溢出 0.005/件，采购 120」——**扁平，非稀有度阶梯** |
| §Visual 光池参数 | `design/art/art-bible.md` §1 | 半径 9/12/15/18 px、柱高 **0/6/12/18**、粒子 **2/3/5/7** |
| §Visual 面板边框 | `design/art/art-bible.md` §2 状态 6 | 平/单/双/带冠（**与地面并行不共用**） |
| §Visual 颜色禁令 | `design/art/art-bible.md` §4.2 | 颜色永不作文字色 |
| §Visual 破甲标记 | `design/art/art-bible.md` §7.1 + §4.6 | 直角族字形、不在 `✕/✓/!` 集合、固定槽位、不倒角 |
| F6 ilvl 存而不用 | `game-concept.md` 第 669 行 | 「ilvl 必须按 band 解锁新词条池」 |
| §Game Feel 约 1 秒可读 | `design/art/art-bible.md` §2 状态 6 + §1 计数纪律 | 比较列对齐规则；每屏 ≤9 元素 1 秒数清 |

> **概念文档核对（2026-11-30）：** `game-concept.md` 第 124 行现已写「装备随稀有度解锁词条**选项**（形状，不是点数变大）」——与 R3 一致，旧待办"需订正第 124 行"已解决。

## Acceptance Criteria

### 存储与派生（R1, R2, R9）

1. **GIVEN** 一件装备 `{baseId:'weapon.01', rarity:'rare', ilvl:1, affixSeed:8841}`，**WHEN** 调用 `deriveAffixes` 两次，**THEN** 两次结果逐位相同。（Logic，`tests/unit/item-and-affix-model/`）
2. **GIVEN** 上述装备，**WHEN** 经过 `structuredClone` 往返后再派生，**THEN** 结果与往返前逐位相同。
3. **GIVEN** 一件装备，**WHEN** 检查其存储对象，**THEN** 它有**四个必填字段**（`baseId`/`rarity`/`ilvl`/`affixSeed`）与**一个可选字段 `spec`**，**没有词条数组**。（Logic）**AND** 未指定形状的物品 `spec` 为 `undefined` 或 `null`；**AND** 带 `spec` 的物品仍然**没有**词条数组——`spec` 存的是分配意图，不是派生值。
4. **GIVEN** `affixSeed` 为 `-1`、`1.5`、`2**32`、`2**53`、`1e21`、`NaN`、`Infinity`、或 **`-0`**，**WHEN** 构造装备，**THEN** 抛 `RangeError`，不产生默认值（`-0` 需由 `isUint32` 的 `!Object.is(x,-0)` 显式拒绝，裸的 `0 ≤ x` 会放过它）；**AND** `rarity` 或 `baseId` 不在表里时 `deriveAffixes` 返回 `null`（两种错误契约不同，分别断言）。（Logic）

### 预算恒定（R3, R5）

5. **GIVEN** 固定扫描 `affixSeed ∈ [0, 4095]` × `{weapon,armor,charm}` × `{common,rare,epic,legendary}`，**WHEN** 派生，**THEN** **分配点（`Σ split`，折算前）恰为 24**；**AND** 若形状含 PEN，`PEN_permille == min(900, penPoints × 80)` 是**另一条独立断言**。**不得**用折算后的 PEN 反推点数（`900/80=11.25` 非整数）。〔`split` 不在公开输出里：实现需提供 `deriveAffixesDebug` 或对 `randomComposition` 单测，见 AC7〕
6. **GIVEN** 一件传奇掷出 k=2，**WHEN** 与一件掷出相同 `{POW:14,SPD:10}` 的稀有装备比较，**THEN** 两者派生结果**逐位相同**——传奇无强度膨胀。（需用固定一对 seed 构造，见 AC25）
7. **GIVEN** 任意装备，**WHEN** 派生，**THEN** 没有任何属性点数为 0（`split` 每份 ≥1）。**AND** 直接单测 `randomComposition`：对 `B=24, k∈1..4` 的每个输出，每份 ≥1 且和为 24。
   > **新增：分布必须均匀，不只是合法。** 仅断言"每份 ≥1、和 = 24"无法区分均匀与切点法（切点法也满足）。加一条：**固定 `[0,9999]` seed 集、k=2 时，23 种拆分各出现约 10000/23 ≈ 435 次（χ² 在 α=0.01 通过），且 `{23,1}` 与 `{12,12}` 的次数相差不超过 2 倍**——这是"形状是选择"的前提，此前无任何 AC。

### 稀有度上限（R4）

8. **GIVEN** 一件普通装备（`k_max=1`），**WHEN** 在固定 seed 集 `affixSeed ∈ [0, 4095]` 上穷举派生，**THEN** 每次结果**恰好 1 个属性键**。（不得用随机 seed——违反 determinism 规则）
9. **GIVEN** 一件传奇武器（池 3 个属性），**WHEN** 在固定 seed 集 `[0,4095]` 上穷举，**THEN** **从不**出现 4 个属性键；**AND** 若观察 `k_eff = min(k_roll, |pool|)` 的钳位，须用导出的 picker 单测（公开 API 不返回 `k_roll`）。
10. **GIVEN** 一件传奇饰品（池 5 个属性、k_max=4），**WHEN** 在固定 seed 集上穷举，**THEN** (a) **存在**恰好 4 个键的 seed；(b) **没有** 5 个键的 seed。

### 破甲（R6, F3）

11. **GIVEN** 一件普通或稀有装备，**WHEN** 在固定 seed 集上穷举，**THEN** **从不出现** `PEN` 键（池过滤，非概率）。
12. **GIVEN** 一件带破甲的装备，**WHEN** 与同稀有度、同预算、不带破甲且**其余属性也相同**的装备比较，**THEN** 其平加属性点数**必然更少**（破甲吃预算）。例：传奇武器 `{POW:12,SPD:8,PEN:4}`（平加 20，合计 24）< `{POW:14,SPD:10}`（平加 24，合计 24）。**两件都必须满 24 点**（R5）；旧例 `{POW:10,SPD:4,PEN:4}` 合计仅 18，已修正。
13. **GIVEN** 传奇 `points_to_PEN = 12`，**WHEN** 派生，**THEN** `PEN_permille == 900`（`12×80=960 → 钳 900`），不是 960。（史诗 `points_to_PEN` 上限 6，不可能到 900）
14. **GIVEN** 一件 32% 破甲的传奇与一件无破甲的稀有，**WHEN** 在 `enemyArmor = 0` 目标上比较 TTK，**THEN** **稀有更快**（破甲是负资产）。〔Integration，依赖系统 5 F1/F2 + 系统 4 护甲目标；见 AC28 的 fixture〕
15. **GIVEN** 同样的两件，**WHEN** 在 `enemyArmor = 20` 目标上比较，**THEN** **传奇更快**（破甲回本）。〔Integration，同上〕

### 部位池（R7）

16. **GIVEN** 一件武器，**WHEN** 在固定 seed 集上穷举，**THEN** 属性键只能是 `POW`/`SPD`/`PEN` 的子集（普通/稀有排除 PEN）。
17. **GIVEN** 一件护甲，**WHEN** 在固定 seed 集上穷举，**THEN** 属性键只能是 `RES`/`VIT`/`HP`/`POW` 的子集，且**从不出现 PEN**。
18. **GIVEN** 一件饰品，**WHEN** 在固定 seed 集上穷举，**THEN** 每个键 ∈ `{POW,SPD,RES,VIT,HP}`；**AND** 大小 1–4 都出现，**大小 5 从不出现**（`k_max=4`），且**无 PEN**。（旧版"任意子集"字面包含不可能的 size-5，已改）

### 拆解（R8）

19. **GIVEN** `manualDismantleValue(provenance)`，**WHEN** 分别以 `'thisSession'` 与 `'carriedOver'` 调用，**THEN** 返回 1 与 0.005；**AND** 该函数**不接受 item/rarity/shape 参数**（类型层断言：扁平静态定价不看形状，R8）。替换旧版"两件不同形状返回相同值"——旧版对一个零参函数是无意义的。
20. **GIVEN** 溢出件数 `n` 与累加器 `acc`，**WHEN** 求 `overflowYield(acc, n)`，**THEN** 每 200 件产 1 essence、余数返回给调用方写回；`overflowYield(0, 2050)` → `{essence:10, remainder:50}`；`overflowYield(0,199)` → `{0,199}`；`overflowYield(0,200)` → `{1,0}`；**AND** 两次 `n=30` 于 `acc=150`：第一次 `{0,180}`、第二次 `{1,10}`，合计 **1**（不是 2——验证单写者、不双记）。且**手动 1.0 ≠ 溢出 0.005**，故意不同价。

### 与系统 5 的契约

21. **GIVEN** 任意派生的 `PEN_permille`，**THEN** 它 ∈ `[0, 900]`；**AND** 系统 5 的 F1 再次钳 `clamp(PEN,0,0.90)`，使 `damage = max(1, POW − floor(enemyArmor×(1−clamp(PEN,0,0.90))))`。〔Integration，依赖系统 5〕
22. **GIVEN** 任意派生的属性点数，**WHEN** 传入系统 5 的 F5 合成，**THEN** 最终属性 ≥ 1（不出现 0 或负）。〔Integration，依赖系统 5〕

### 与系统 9 的契约

23. **GIVEN** `makeItem(baseId, rarity, ilvl, affixSeed, spec?)` 是一个**纯装配函数**（校验并返回五字段，不做掉落概率、不调 RNG），**WHEN** 断言其签名只有这些数据参数，**THEN** 它无法访问 counter-RNG。**归属**：`makeItem` 由**系统 3 提供**、系统 9 调用（见 §States）；旧 AC23 说"给 makeItem 注入 counter-RNG stub"在纯参数签名下不可能，已改。若需要测"9 不替 3 生成 seed"，那是**系统 9 的 AC**。**AND** `spec` 省略时结果与 2026-12-07 之前的四字段版本**逐位相同**（迁移安全）。
24. **GIVEN** 固定 fixture 对 `(weapon.01, weapon.02)`，**两者 rarity='rare'、ilvl=1、affixSeed=8841 完全相同**，**WHEN** 派生，**THEN** 两者形状不同（`baseId` 进 hash）。**这是确定性 fixture，不是"任意 baseId 必有不同形状"的普遍断言**——两个不同 hash 可能映到同一形状，那是概率不是必然。

### 派生确定性（F4 — 新增）

25. **金色向量（golden vector）**：**GIVEN** 一组**逐一列出**的 `(baseId, rarity, ilvl, affixSeed)` 元组（≥8 个，覆盖四稀有度、三部位、PEN 与无 PEN），**WHEN** 调用 `deriveAffixes`，**THEN** 输出**逐位等于**锁定值。**锁值必须来自 F4 规格的独立复算，不是"首跑输出直接抄"**——首跑固化的向量只能防未来漂移，不能证明首跑本身符合规格；因此至少 1 个元组须是可手推的纯 POW/SPD 形状（chooseK 顺序与切片权重确定时形状可解析推导），用它校验"规格 vs 实现"。其余向量可首跑固化作回归锁。
26. **`K_WEIGHTS` 分布**：(a) **GIVEN** `K_WEIGHTS=[1,4,3,1]` 切片到 `k_max`，**WHEN** 单测 `weightedPick`，**THEN** k=2 的权重占比按稀有度分别为 **稀有 4/5=80%、史诗 4/8=50%、传奇 4/9≈44%**（不是全局 4/9——旧文"k_max≥2 时 4/9"对稀有/史诗是错的）；(b) **GIVEN** 固定 seed 集 `[0, 9999]`、**固定的传奇饰品**（池 5，k_eff=k_roll），**WHEN** 统计 k 分布，**THEN** k=2 占比 44% ± 3%，并用 step (a) 的三档比值复核。

### 阅读与展示（Game Feel / UI — 新增）

27. **GIVEN** **同两把武器** `{POW:24}`（k=1）与 `{POW:12,PEN:12}`（k=2，合计 24），**WHEN** 并排展示，**THEN** 固定网格中同一属性同 y 轴对齐；**AND** k = 已填充行数（1 行 vs 2 行）；**AND** 两卡在固定位置都标"24 点"；**AND** 破甲卡的 `%` 用独立单位子列、数值右对齐不位移。〔UI，依赖系统 25。**证据**：两张卡并排的截图须存入 `production/qa/evidence/`，UI 故事的门禁是留存截图，不是代码断言。〕

### 版本迁移与 ilvl（F4b / F6 — 新增）

28. **GIVEN** 一件按算法 vN 写入的已穿 + 在包装备，**WHEN** 把算法/表升到 vN+1 后 `load`，**THEN** 全部装备按新规则**重算**（不出现新旧规则混用），且回归摘要（系统 21）登记"本次有 K 件装备重算"。〔Integration，依赖系统 1/8/21；这是 state-envelope "禁止静默数据错"的落地点。〕
29. **GIVEN** 两件装备 `affixSeed` 相同、`ilvl` 分别为 1 与 15、其余相同，**WHEN** 派生，**THEN** 形状**不同**（`ilvl` 进了 hash）**但总点数相同（都是 24）**——F6 的"ilvl 存而不用、只扰动形状不改强度"必须被断言，否则系统 29 可能误以为 MVP 已实现 ilvl 强度轴。

### Integration 前置说明

> AC14/15/21/22/27/28 依赖尚未落笔的系统（5 已设计但无代码；1/4/6/21/25 Not Started）。它们**现在无法运行**，必须在相应系统落地后作为集成测试执行。系统 3 的纯函数 AC（1–13、16–20、23–26、29）可在 `tests/unit/item-and-affix-model/` 独立运行。**AC5/AC9 需 `deriveAffixesDebug` 或直接单测 `randomComposition`/`chooseK` 才能观察内部 `split`/`k_eff`**，否则不可运行。

### 已测未通过的已知风险（诚实记录）

- **AC 14/15 的交叉点**：`A*=1/PEN_RATE=12.5` 只对**纯 POW↔PEN 互换**成立；AC14/15 的 fixture SPD 相等（10 vs 10），正是纯换——实测打平在**护甲 12**（19,000 = 19,000 ms），护甲 20 时 PEN 明显胜（29,000 vs 43,500 ms），与身份一致。会偏离身份的是 **AC12** 那对（SPD 8 vs 10，实测交叉点在护甲约 10）。真死区（PEN 再高也救不了）需护甲 ≥ 260。**完整 DPS×EHP 胜负裕度证明阻塞于系统 4/15。**
- **`K_WEIGHTS=[1,4,3,1]` 未经试玩验证，且存在 EV 反转。** 稀有掷出伤害最优 k=2 的概率 80%、传奇仅 44%（见 §Player Fantasy 的 D1 警告）——传奇作为通用伤害件的 EV 略差，换来的是破甲解与形状宽度。若 Stage A 实测传奇在主模目标上 EV 低于稀有，奖励循环会惩罚玩家，届时必须改机制。（现由 AC26 锁定分布）
- **部位池的属性数不等（3/4/5）会让饰品天然更"有趣"。** Stage A 试玩需观察三部位的换装频率。
- **纯生存轴的最优是 k=1（max-per-k），且受系统 5 的 VIT 支配所累。** "堆生存"时低稀有度反而更好；护甲槽里 VIT 是税（+1 VIT = +2 EHP，+1 HP = +12）——这是**系统 5** 的缺陷，已升级为联合发现，本系统不宣称护甲槽形状选择已证明。需 Stage A 观察。

## Open Questions

| # | 问题 | 归属 | 目标解决时间 |
|---|---|---|---|
| OQ1 | **band 1 是否出史诗？** 若出，band 1 就有破甲。但注意：band 1 的护甲安全上限按系统 5 是**约 20**（不是旧文误写的 3），所以 band 1 若护甲偏低，破甲确实价值有限。**建议 band 1 只出普通/稀有。** | 系统 9 / 11 | 系统 9 GDD |
| OQ2 | **ilvl 在 Alpha 怎么解锁词条池？** MVP 三个 band 已由稀有度区分。Alpha 若要 100 层，需要 `ilvl` 引入第二个增长轴。候选：按 ilvl 分层加新属性或加深现有池。**加深点数会破坏恒定预算（R3），必须走"解锁新词条/新属性"路线。** 且 ilvl 一旦参与派生须遵 F4b 版本迁移。 | 系统 29 | Alpha 设计期 |
| OQ3 | **三个部位是否共用同一个 `B`？** 当前是共用（24/24/24）。若装备主导度需要更细控制，可让武器 `B` 更高。但这会让"换武器"更重要，削弱部位间平衡。**若改变，需重跑整套 §Formulas 表格。** | 本系统 | Stage A 平衡期 |
| OQ4 | **耐久（27）与 crafting（28）能否在不改本系统的前提下实现？** 耐久需要可变的"当前耐久"字段。~~但 R1 规定只有四字段。~~ **部分解决（2026-12-07）**：R1 已加入可选的第五字段 `spec`（归系统 13 写），所以"第五字段"这个破坏性改动**已经发生**。耐久与 crafting 现在可以继续用同样的方式加入——但必须各自使用**不同的字段名**，且不能让 `deriveAffixes` 的输入域再扩大（每一次扩大都要重算迁移）。 | 系统 27/28 | Alpha 设计期 |
| OQ5 | **`randomComposition` 分布** — **已解决**：规定为均匀星棒（见 F4a）。留此条仅为记录决策与理由（偏向均衡会削弱极端形状价值）。 | 本系统 | 已解决 |
| OQ6 | **玩家何时首次看到装备形状？** 地面掉落只显示稀有度（art-bible §1 禁世界层白字数字），形状在**拾取时**揭示；真正的未决问题是**背包里多达 60 件时如何分诊**（新增标记/排序/与已穿比较的入口）——归系统 19/25，不是本系统。 | 系统 19 + 系统 25 | /ux-design |
| OQ7 | **破甲零收益提示 / 刀数变化反馈的数据路径。** 破甲提示推荐走 (c) 静态规则说明（不需要 `enemyArmor`）；"换装后刀数变化"是**另一个**缺口，只有系统 6 能算，需系统 6 落地。 | 系统 25 + 系统 6 | /ux-design |
| OQ8 | **是否存在 per-band 的强度天花板？**（2026-12-07 由系统 16 复审提出，归本系统/4/9）系统 16 的 X1/OQ2 证明：`lootBand` 只调掉落*频率*、不调形状；本系统预算恒定 `B=24` 且 `k_max`/`PEN_MAX_POINTS`（R4）**不随 band 变**。于是「挂在高 band、不往前走」按更高速率抽到与深层同形的装备——Pillar 6 的强度天花板**当前无归属**。这不是机械修复：要么 **R4 的上限随 band 变**（band 0 的传奇 `k_max`/PEN 更低），要么**掉落频率随 band 收敛**，要么**接受**系统 9 的 OQ1 作为已接受风险。系统 9 的 D7 已指出本系统是这条的落点。**必须有本案一个裁定，否则 Pillar 6 在 band 0 不成立。** | 系统 3 / 4 / 9 | Stage A 前（阻塞 Pillar 6） |



<!-- ========== loot-and-auto-pickup.md ========== -->
## Summary

本系统把「杀死一只怪」变成「背包里多一件装备」。它抽稀有度、从该层 `lootBand` 的 base 表取一件底材、生成 `affixSeed`，然后交给系统 3 造出物品。拾取由一个三层位掩码过滤决定，而过滤是本系统唯一让玩家参与判断的地方。

> **Quick reference** — Layer: `Economy` · Priority: `MVP` · Key deps: `counter-rng`（2）、`item-and-affix-model`（3）、`floor-and-boss-definitions`（4）

## Detailed Design

### Core Rules

**R1 — 掉落由战斗结算事件触发，每场一次判定；败北也掉。**

```
onCombatResult(seed, outcome, floorIndex, lootBand, cursor, filter)
    -> { drops[], filteredOut, cursor }
```

- `outcome ∈ {win, retreat}`：走完整掉落流程（R2–R8）。
- `outcome ∈ {timeout, permastunned}`：**不掉落**，`cursor` 不动，`filteredOut = 0`。

> **签名补上 `seed` 与 `filter`（2026-12-08 v3 修）。** v2 的签名漏了这两个参数，却说 `seed` 「必须是显式参数…否则本系统不是纯函数」（第 317 行）——自相矛盾。v3 把 `seed: uint32` 与 `filter` 放进签名，`onCombatResult` 才是真纯函数。返回值键统一为 `cursor`（v2 的 `cursor'` 与 F3 的 `cursor` 不一致，调用方解构 `cursor'` 会在无掉落路径拿到 `undefined`）。

> **`filter` 是「按 band 三份预设」中的**当前 band** 那一份**（R5）。调用方按 `lootBand` 取对应预设传入；本系统不自己切换。

> **为什么败北也掉（2026-12-08 改）。** 概念第 161 行锁定「败北是否给 XP/掉落 → **给**（按本层普通怪速率）」，理由是不这么做的话卡关时玩家连「练一点」都做不到，而 Pillar 1 说「不死只退」。旧稿 R1 只在 `win` 时掉落，还错误地声称与系统 7 一致——系统 7 在 `win` **和** `retreat` 都给 XP，`timeout` 与 `permastunned` 才不给。本系统现在与系统 7 的判据逐字对齐：**`retreat` 是「打了但没清掉」，有产出；`timeout`/`permastunned` 是「没打」，无产出。**

> **`retreat` 的产出不是 Pillar 6 的漏洞。** Pillar 6 的封顶由 `lootBand` 与 `levelCap` 执行，不由「败北扣光」执行。让失败有产出而强度仍有天花板，才是 Pillar 1 + 6 同时成立的形式。

> **⚠ 稳态下 `retreat` 产出为空的已知边界（X12）。** 当 `stalled` 为真时系统 16 的 `canWalk = false`，离线不再战斗、也就没有 `retreat`。这条「败北有产出」只在**玩家仍在推进**时成立；卡死在墙前时 faucet 是关的。这不是本系统能修的，记入 X12（系统 16/18 的稳态问题）。

**R2 — 一个物品一个事件序号，固定三处取样。**

```
{ eventId: e, nextCursor } = allocEvent(cursor)   # allocEvent 返回对象，不是整数
rarity    = RARITY[weightedPick(hash32(seed, RNG_DOMAIN.LOOT, e, 0), RARITY_WEIGHTS[lootBand])]
slot      = SLOT[hash32(seed, RNG_DOMAIN.LOOT, e, 1) mod 3]
affixSeed = hash32(seed, RNG_DOMAIN.LOOT, e, 2)
```

**顺序是契约。** 改变顺序会改变所有存档的掉落序列，破坏 C-3 的逐位一致。系统 2 的 `nextUint32(ctx) = hash32(ctx.seed, ctx.domain, ctx.subject, ctx.index)` 是**纯函数，永不推进 `cursor`**；推进只由 `allocEvent` 发生。

> **取样用四参 `hash32(seed, domain, subject, index)`，不是 `nextUint32(seed, LOOT, e, i)`（2026-12-09 修）。** `nextUint32` 在系统 2 的签名是**单个 `ctx` 对象**（`counter-rng.md:259`：`nextUint32(ctx) = hash32(ctx.seed, …)`），而 v3 全程写成 4 个位置参数——对系统 2 不可调用（`ctx = seed` 是数字，`ctx.seed = undefined`）。系统 2 自身的消费方行（`counter-rng.md:190`）又写第三种 `nextUint32(hash32(...))`。**三份文档三种签名**。v4 统一：取样的 4 个平凡值直接调 `hash32(seed, RNG_DOMAIN.LOOT, eventId, index)`，与系统 2 F1 的定义逐字一致。（`counter-rng.md:190` 自身也须改成同样的 4 参调用——记为跨系统注记，不在本文静默改。）

> **`allocEvent` 返回 `{eventId, nextCursor}`，不是整数（v3 修）。** v2 写 `e = allocEvent(cursor)`，注释「cursor + 1」，然后把 `e` 当整数做 `e + i` 与 `nextUint32(..., e, 3)`。系统 2 F5 明确返回对象 `{eventId: cursor, nextCursor: cursor+1}`；照 v2 实现，`e + i` 是 `"[object Object]0"`/`NaN`。v3 解构 `eventId`。

> **旧稿的 `r1.advance()` 不存在。** 系统 2 没有 `advance()`。正确契约是「每个逻辑事件 `allocEvent` 一次 → 取得 `subject`；同一事件内的多样本用调用方指定的 `index`」。系统 2 第 190 行已逐字写给本系统：`allocEvent` + `nextUint32(hash32(seed, LOOT, itemId, i))`。

> **一次掉落消费的序号数：1 或 2，且第二件各 `allocEvent` 一次（v3 修）。** 见 F3——第二件的判定用**第一件那个事件**的 `index = 3`，判定为真时**再调一次 `allocEvent`** 给第二件（`e + 1` 由分配器给出，不手写）。这样推进只经 `allocEvent`，耗尽边界由系统 2 的 `rng-cursor-exhausted` 具名拒绝，不由调用方 `cursor + n` 绕过（v2 正是后者）。

**R3 — `lootBand` 决定稀有度权重表，不决定词条内容。**

```
RARITY = ['common','rare','epic','legendary']
RARITY_WEIGHTS[lootBand]            # 每项 ≥ 1，长度 = 该 band 可出的档数

band 0: [800000, 200000]                    common 80% · rare 20% · epic 0 · legendary 0
band 1: [500000, 380000, 110000, 10000]     common 50% · rare 38% · epic 11% · legendary 1.0%
band 2: [250000, 420000, 280000, 50000]     common 25% · rare 42% · epic 28% · legendary 5.0%
```

**每张表的权重和都是 1,000,000**，所以概率可以直接读数。

> **band 0 只出普通/稀有（2026-12-08 裁）。** 旧稿给 band 0 一个 68/1,000,068 的传奇权重，同时承认它的形状与 band 2 完全相同（`k_max = 4`、PEN 90%）——那意味着本系统声称的 Pillar 6 第二条封顶**只封频率，不封形状**，机制在文档里存在、在数据里不存在。系统 3 的 OQ8 已经指出：`B = 24` 与 `k_max`/`PEN_MAX_POINTS` **都不随 band 变**，所以「挂在高 band 抽到与深层同形的装备」是无归属的洞。收窄 band 0 是形状层面的封顶，比任何权重都强。

> **零权重不再出现。** 旧稿的边界表说「单档权重为 0 → 该档永不出现（合法）」，而系统 2 的 `weightedPick` 要求每项 ≥ 1，`[0,…]` 一律抛 `weights-invalid`。两者不能同时成立。现在**关掉一档 = 缩表**（band 0 的表长度为 2），系统 2 的校验一条都不需要改。

> **band 1 出 epic 仍待裁（OQ6）。** 系统 3 的 OQ1 问的是「band 1 是否出史诗？建议只出普通/稀有」；系统 4 第 162 行引用它时写成了「band 0 只出普通/稀有」。两者对 band 0 一致，对 band 1 **不一致**。本稿保留 band 1 的 11% epic（因为 band 1 的护甲区间 8–16 把 PEN 的交叉点 12.5 装在正中，PEN 在 band 1 有赚有亏，正是系统 3 要的「情境性」），并把它记为 OQ6 而不是替系统 3 回答。

**R4 — 每 band 一个相对倍率缩放掉落频率。**

```
dropMultiplier = LOOT_BY_BAND[lootBand].dropMultiplier   # {1.0, 1.25, 1.5}
```

每场胜利掉 1 或 2 件（F3）。**这是「深层掉得多」的数据出口**，不是代码分支。

> **倍率住在 `LOOT_BY_BAND`，由本系统自持。** 概念把 `lootTable` 挂在 `FloorDefinition` 上，但系统 4 的 `FloorDefinition` 是 12 字段，其 AC45 断言「恰含 12 个字段，无多余键」。**三行**（一个 band 一行），不是十五行。`{1.0, 1.25, 1.5}` 之外的取值是加载期拒绝。

> **为什么不是整数倍率。** 整数倍率（2、3）会把日总量推到 720、1,080 件，背包 120 / 80 分钟满，**94% 以上的掉落从未被看见**（E5）。相对倍率让「深层多掉」变成 1.25×/1.5×，而不是翻倍。

**R5 — 三层过滤，存为位掩码，**按 band 三份预设**，全部由玩家设定并持久化。**

```
FilterPreset = {
  minRarity: 0 | 1 | 2 | 3,   # RARITY_RANK 的整数，直接比较，不做字符串比较
  slots: int,                 # 位掩码 {weapon:1, armor:2, charm:4}，0 = 不限制
  attrs: int,                 # 位掩码 {POW:1, SPD:2, RES:4, VIT:8, HP:16, PEN:32}，0 = 不限制
  minAttr: int,               # 单个属性位（0 = 关）；与 minValue 配合表达「某属性 ≥ N」
  minValue: int               # 该属性点数下限（0 = 关）；仅当 minAttr ≠ 0 时生效
}

filterPresets: FilterPreset[3]   # 每个 lootBand 一份，索引 = lootBand
filter = filterPresets[lootBand] # 当前生效的那份；由调用方按当前 band 取
```

一件装备**通过**当前 band 的过滤，当且仅当四个条件同时满足：

1. `RARITY_RANK[item.rarity] >= filter.minRarity`
2. `filter.slots == 0`，或 `filter.slots & SLOT_BIT[slot(item.baseId)] != 0`
3. `filter.attrs == 0`，或 `attrMask(item) & filter.attrs != 0`
4. `filter.minAttr == 0`，或 `d[attr(filter.minAttr)] >= filter.minValue`（`d` 是 `deriveAffixes` 的结果；该键不存在则**不通过**）

> **第 4 条是 OQ4 的答案（2026-12-09 裁定）。** v3 的 attrs 层只能表达「只要有这个属性」，表达不了「POW ≥ 10」——而那正是唯一能编码**形状假设**的过滤器，也是幻想「我说了算」真正要的工具。`minAttr` + `minValue` 让玩家能说「我只留 SPD 高的」，把判断锚在形状而非稀有度上（系统 3 第 68 行明确把「哪个稀有度更好」的算术称作反幻想）。代价：多一个整数对、bag 片迁移多两字段、系统 25 的 UI 多一个数值输入。

**空掩码 = 不限制。** 这是安全方向的选择：一个刚清空了过滤器的玩家应该捡到东西，而不是什么都捡不到却没意识到。

> **为什么改成「按 band 三份预设」（2026-12-08 v3 裁定）。** 单一全局过滤器在换 band 时互相破坏（系统 4 第 452 行明确允许换 band），且一个为 band 2 调的 `rare+` 预设会在 band 0 把 Boss 5 的答案（k=1 全 HP 普通装）遮掉。三份预设各自独立：**band 0 的默认预设可以保留普通装（`minRarity: 0`），深 band 用 `rare+`**。这同时把过滤从「一次性设定」变成「每次换 band 的一次真实判断」——正是 Player Fantasy 需要的循环。

> **默认值按 band 不同（2026-12-09 裁定，取代 v3 的「全通过」）。** band 0 的 `make()` 默认是 `{minRarity: 0, slots: 0, attrs: 0, minAttr: 0, minValue: 0}`（全通过）——概念第 101 行要求新手第一件白装自动进包，且 Boss 5 的答案是一件普通装。**band 1/2 的默认是 `minRarity: 1`（rare+）**，其余字段为 0。理由：v3 写「所有 band 全通过」与 Overview 的「默认 rare+」直接矛盾，且使广告里的玩家时刻（rare+ 体验）不是实际默认体验——全通过下背包 3.2 小时满、非 6.2 小时，玩家先被 187.5 件淹没。band 1/2 默认 rare+ 让「广告体验 = 默认体验」，band 0 保留全通过以让 Boss 5 的普通装答案不被遮掉。`rare+` 仍可被玩家随时放宽（R7）。

> **为什么是整数而不是 `Set`（2026-12-08 改）。** 旧稿用 `Set<'weapon'|'armor'|'charm'>`。存档信封的往返守卫是 `JSON.parse(JSON.stringify(slices))` 与 `slices` 做 `toStrictEqual`，而 `JSON.stringify` 把 `Set` 序列化成 `{}`。`src/game/save/roundtrip.ts:82` 的 `findNonPlainBuiltin` 会抓到非普通原型并返回路径，`checkRoundTrip` 返回 `{ok:false}`——**任何含过滤器的存档都写不出来**。位掩码是整数，JSON 往返逐位相同，`toStrictEqual` 稳定。

> **存储形状：三份预设的普通对象，不是数组带属性（v3）。** `bag` 片存 `filterPresets: [FP, FP, FP]`；每份 `FP` 是 `{minRarity, slots, attrs}` 三个整数的普通对象。AC 与迁移以此为形状（v2 的 `bag` 是「数组 + capacity 属性」，被信封的往返守卫拒绝——见 AC36 的修正）。

**R6 — 过滤只读单件自身，禁止任何比较。**

**允许的规则**（全部只依赖这一件装备自身的字段）：

| 规则 | 依赖 |
|---|---|
| 稀有度阈值 | `item.rarity` 经 `RARITY_RANK` 转整数 |
| 部位 | `slot(item.baseId)`（系统 3 的 `slot()`，`baseId` 前缀） |
| 属性包含 | `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec)` 的键集 |
| 属性数值阈值（如「POW ≥ 10」） | 同上（`minAttr` + `minValue`，OQ4——**2026-12-09 已解决**） |

**禁止的规则**（需要另一个对象）：

| 规则 | 为什么禁止 |
|---|---|
| 「只捡比身上好的」 | 需要与 `equipped` 比较 → **就是自动装备**（概念第 221 行 anti-pillar） |
| 「只捡能提高 TTK 的」 | 需要跑战斗结算 → 自动判断 |
| 「只捡与身上不同的」 | 需要比较 → 同上 |

> **这条边界是「最灵活过滤」能成立的全部原因。** 过滤可以看**输入**（这件装备是什么），不可以看**输出**（它让我的配装变成什么样）。前者是玩家预先表达的标准，后者是系统替玩家做判断。

**R7 — 过滤规则可随时改，且改后不追溯。**

修改 `filter` **不会**把已拆解的物品还原、**不会**重新处理背包里已有的物品；**只**影响之后所有掉落。

> **不追溯是必要的。** 若改过滤器能「重新判定」背包里的东西，玩家可以设一个宽过滤器收下所有东西，再设窄过滤器让系统替他筛——那就等于自动筛选，绕过了 R6 的边界。

**R8 — 未通过过滤的物品不消失；它们的件数作为返回值交给调用方。**

```
return { drops, filteredOut, cursor }          # 本系统只返回结果，不写任何字段
```

`filteredOut` 只统计**被过滤规则拒绝**的物品件数。调用方（系统 18/19）把它交给系统 13 的换能口，按自身费率（概念：0.005/件）折算。

> **为什么是返回值而不是字段（2026-12-08 改）。** 旧稿的 `filteredOutCount += 1` 有三处问题：(a) 它让本系统变成有状态的写入者，与同节「本系统不拥有任何存档字段」直接矛盾；(b) 信封里没有这个字段的宿主片（`essence` 片只登记 `value, accumulator`），系统 13 全文零次提及它——承诺的出口不存在；(c) 它和系统 19 的「满包溢出」会重复计同一个物品。返回值让本系统保持无状态、免去新片、并让计数只发生一次。

> **满包通过的物品不计入 `filteredOut`（2026-12-08 改）。** 那些物品**通过**了过滤，只是装不下——它们归系统 19 的溢出队列。两条出口各计各的，不再重复。

### States and Transitions

| From | Event | To |
|---|---|---|
| 战斗结算（`win`/`retreat`） | `onCombatResult(seed, …, filter)` | 按 F3 定 1 或 2 件 → 逐件 `passesFilter` → 通过的进 `drops`，未过的累加 `filteredOut` |
| 战斗结算（`timeout`/`permastunned`） | `onCombatResult` | 无掉落，`cursor` 不动 |
| 任意 | 改某个 band 的预设 `filterPresets[b]` | 该预设变，背包不变（R7）；其他 band 的预设不受影响 |
| 任意 | 进入新 band | 生效的 `filter` 自动切到 `filterPresets[新 band]`；不回溯已处理物品 |
| 任意 | 背包满（系统 19） | 通过的物品也装不下 → **系统 19 的溢出队列**，不计入本系统的 `filteredOut` |

**本系统不拥有任何存档字段。** `filterPresets` 住在系统 19 的 `bag` 片内（片 `version: 3`）；除此之外本系统无持久数据。**本系统是无状态的**——这让它天然可重放。

```
bag 片：version 2 → 3
  migrate[2] = (raw) => ({ ...raw,
    filterPresets: [
      { minRarity: 0, slots: 0, attrs: 0, minAttr: 0, minValue: 0 },   # band 0：保留普通装（Boss 5 的答案）
      { minRarity: 1, slots: 0, attrs: 0, minAttr: 0, minValue: 0 },   # band 1：rare+
      { minRarity: 1, slots: 0, attrs: 0, minAttr: 0, minValue: 0 }    # band 2：rare+
    ] })
```

> **迁移默认值随 2026-12-09 的 band 1/2 = rare+ 裁定更新。** 旧档迁移后 band 0 保留普通装、band 1/2 得到 rare+（与 R5 的新默认一致）。这是同一次 `bag` v2→v3 迁移的一部分，不额外加版本。

> **`bag` 片必须是普通对象，不是数组带属性（v3）。** 信封的往返守卫（`src/game/save/roundtrip.ts`，三处检查）会拒绝「数组 + `capacity` 属性」——`tests/unit/state-envelope/codec.test.ts:475` 正是这个用例并断言 `{ok:false}`。所以 `bag` 片定义为普通对象 `{ items: Item[], capacity: 60, filterPresets: [...] }`。v2 的迁移写成 `{...raw, filter}`，若 `raw` 是数组会把索引拍平成对象键，静默损坏——v3 明确要求普通对象并由系统 19 定形。见 X6。

> **片版本必须递增（2026-12-08 新增）。** 信封的 `bag` 片当前登记 `version: 2`（`state-envelope-and-migrations.md` 第 65 / 93 行）。新增 `filterPresets` 字段是**片级**变更，按 C-2 走片版本、不动 `schemaVersion`、不动 `SLICE_KEYS`。旧档迁移后得到三份「全通过」初值，与 R5 一致。这条登记欠信封的所有者——见 X6。

### Interactions with Other Systems

**上游（3 个）**：

| 系统 | 提供 | 本系统如何使用 |
|---|---|---|
| **2** counter-rng | `allocEvent`、`nextUint32(ctx)`、`weightedPick(h, w)` | R2 的取样；F3 的阈值 |
| **3** item-and-affix-model | `makeItem`、`deriveAffixes`、`slot(baseId)`、`RARITY_RANK`、`BASE_TABLE` | F2 生成；R5/R6 过滤判定 |
| **4** floor-and-boss-definitions | `lootBand`、`floorIndex` | R3 权重表；F2 的 `ilvl` |

**下游（4 个）**：

| 系统 | 它读什么 |
|---|---|
| **11** chest-system | 宝箱内容由本系统的 `dropOne` 产出（触发不同：宝箱 vs 结算） |
| **13** essence-and-dismantle | 调用方交来的 `filteredOut` 件数 → essence |
| **19** bag-cap | 通过的物品进 `bag.items[]`；`filterPresets`（三份）住在该片（v3） |
| **18** offline-simulation | `onCombatResult` 可重放 |

## Formulas

### F1 — 稀有度抽取

```
rollRarity(h, lootBand) -> rarity

  w = RARITY_WEIGHTS[lootBand]         # 每项 ≥ 1，长度 2 或 4
  return RARITY[weightedPick(h, w)]    # weightedPick 返回下标
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `lootBand` | int | 0 / 1 / 2 | 系统 4 R10 | 当前层的 band |
| `w` | int[k] | 每项 ≥ 1，和 1,000,000 | data file | 该 band 的权重表 |
| `h` | uint32 | 0 … 2³²−1 | 系统 2 `nextUint32`（index 0） | 一次样本 |
| `rarity` | enum | 4 档 | calculated | 抽中的稀有度 |

**Output Range:** `RARITY` 的前 k 档之一，按 `w` 归一化分布。
**Example:** band 0 权重 `[800000, 200000]`：`h mod 1,000,000 < 800000` → common，否则 rare。band 2 `[250000, 420000, 280000, 50000]`：`< 250000` common，`< 670000` rare，`< 950000` epic，其余 legendary。

**Boundaries:**

| Input | Result |
|---|---|
| 权重全 0 / 含负数 / 某项 0 | **加载期拒绝**（本系统自己的校验，不依赖 `weightedPick` 的运行时抛错） |
| 表长 0 或 > 4 | 加载期拒绝 |
| **权重和不等于 1,000,000** | **加载期拒绝**（v3 补）——`weightedPick` 用 `h mod W`，W 是实际和；只有 `W=1,000,000` 时「`h mod 1,000,000`」的读法才成立。不校验的话，一个和漂到 999,999 的表会让文档的概率读法与实现静默分叉 |
| band 0 | 表长 2，`epic`/`legendary` 不可达 |

**Invariants:** 每项 ≥ 1；权重和 = 1,000,000；表是 `RARITY` 的前缀（长度 2 或 4）；同 `h` 同 `w` → 同结果。

> **`weightedPick` 的签名是两参、返回下标。** 旧稿写 `weightedPick(d, w, labels)`（三参）是错的，已删除。

> **`weightedPick` 在 W=1,000,000 上的取模偏差。** 系统 2 的「接受取模偏、不加拒绝采样」裁决（第 325 行）是对「span 在 100 以内」写的；这里 W=1,000,000，`2³² = 4294×1,000,000 + 967,296`，所以余数 [0, 967,295] 出现 4295 次、[967,296, 999,999] 出现 4294 次，相对偏约 2.3×10⁻⁴。**绝对偏差仅约 0.0007 个百分点**（band 2 传奇 4.99928% 而非 5.0%），可接受——但系统 2 的论证没有覆盖这个量级，记为跨系统注记，不阻塞。

### F2 — 掉落一件

```
dropOne(seed, eventId, lootBand, floorIndex) -> Item

  rarity    = rollRarity(hash32(seed, RNG_DOMAIN.LOOT, eventId, 0), lootBand)
  slot      = SLOT[hash32(seed, RNG_DOMAIN.LOOT, eventId, 1) mod 3]     # ['weapon','armor','charm']
  affixSeed = hash32(seed, RNG_DOMAIN.LOOT, eventId, 2)

  basePool = BASE_TABLE[lootBand][slot]                  # 系统 3 的数据
  baseId   = basePool[affixSeed mod basePool.length]
  return makeItem(baseId, rarity, floorIndex, affixSeed)  # spec 省略 = 按 seed 派生
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `seed` | uint32 | 0 … 2³²−1 | 存档 `meta` | 全部掉落采样的根（见「`seed` 的来历」） |
| `eventId` | uint32 | 0 … 2³²−1 | 系统 2 `allocEvent` | 该物品的事件序号，也是抽取的 `subject` |
| `lootBand` | int | 0 / 1 / 2 | 系统 4 | 决定权重与 base 池 |
| `floorIndex` | int | 1 … 15 | 系统 4（**注意**：系统 4 自己的 `floorIndex` 是 band 内 0–4，见 AC12/OQ3） | 写进 `ilvl`；语义未定，暂取全局层号 |
| `basePool` | `baseId[]` | 每 band 每部位非空 | 系统 3 | 该 band 该部位可用的 base 列表 |
| `affixSeed` | uint32 | 0 … 2³²−1 | calculated | 系统 3 R9 要求的域 |
| `Item` | — | — | `makeItem` | `{baseId, rarity, ilvl, affixSeed, spec?}` |

**Output Range:** 一件合法 `Item`（无 `spec`）。
**Example:** band 0、`floorIndex 3`、`affixSeed = 123456789`、`slot = 'weapon'`、`BASE_TABLE[0].weapon.length = 6` → `baseId = basePool[123456789 mod 6] = basePool[3]`。

**Boundaries:**

| Input | Result |
|---|---|
| `basePool` 为空 | **加载期拒绝**（该 band 该部位无 base 可出） |
| `slotIdx` 0 / 1 / 2 | `weapon` / `armor` / `charm` |
| `affixSeed = 0` | 合法，`baseId = basePool[0]` |
| `affixSeed = 0xFFFFFFFF` | 合法（系统 3 R9 明确要求接受） |

**Invariants:**

```
dropOne 只读 index 0/1/2；它从不读取 index 3
dropOne 不推进任何 cursor（推进只由调用方的 allocEvent 发生）
affixSeed ∈ [0, 2³²−1]
item.ilvl === floorIndex
同 (seed, eventId, lootBand, floorIndex) → 同 item（逐位）
```

> **`seed` 的来历。** 旧稿的 `onCombatResult`/`dropOne` 都没有 `seed` 参数，而变量表也没有它——没有它掉落无法确定，也谈不上重放。`seed` 是**存档 `meta` 里的一个 uint32**（系统 2 的种子，系统 1 负责落盘）。它必须是显式参数而不是模块级全局，否则本系统不是纯函数。

> **为什么用 `affixSeed mod basePool.length` 而不是第 4 次取样。** 加第 4 次取样要改 R2 的契约，而那个契约是存档兼容性的基础。`affixSeed` 已经是均匀 uint32，取模偏差与系统 2 已接受的 `rangeDraw` 偏差同量级（`basePool.length` 是个位数量级，相对偏差约 10⁻⁹）。

> **代价是 `baseId` 与 `affixSeed` 相关**：同一个 seed 永远配同一个 base。这不构成问题——玩家看到的是一件装备，不是 seed。而系统 3 的 `deriveAffixes` 本来就把 `baseId` 当输入之一，所以相关性不减少形状多样性。

> **`BASE_TABLE` 尚不存在（D3）。** 系统 3 只定义 `SLOT_POOL`（属性池）；它的 `deriveAffixes` 对不认识的 `baseId` 返回 `null`，而它检查的 `TABLE` 从未定义。系统 3 必须新增 `BASE_TABLE: band × slot → baseId[]`（**纯 id，无属性**——属性全部来自词条）。记为 X11。

### F3 — 一场结算掉多少

```
# 具名helper：把件数判定从 F3 内联表达式中抽出，供 AC16/17/19 直接测（2026-12-09）
dropCount(thr: 0..999, mult: {1.0,1.25,1.5}) -> 1 | 2
    return 1 + (thr < (mult − 1.0) × 1000 ? 1 : 0)

onCombatResult(seed, outcome, floorIndex, lootBand, cursor, filter)

  if outcome ∉ {win, retreat}:  return { drops: [], filteredOut: 0, cursor }
  mult = LOOT_BY_BAND[lootBand].dropMultiplier          # {1.0, 1.25, 1.5}
  { eventId: e0, nextCursor: c1 } = allocEvent(cursor)  # 返回对象
  thr  = hash32(seed, RNG_DOMAIN.LOOT, e0, 3) mod 1000
  n    = dropCount(thr, mult)                            # 1 或 2

  drops = []; filteredOut = 0; c = c1                   # c 是下一次可用的 cursor
  for i in 0..n−1:
      if i > 0: { eventId: e, nextCursor: c } = allocEvent(c)   # 第二件再分配一次
      else:     e = e0
      x = dropOne(seed, e, lootBand, floorIndex)
      if passesFilter(x, filter): drops.push(x) else filteredOut += 1

  return { drops, filteredOut, cursor: c }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `seed` | uint32 | 0 … 2³²−1 | 存档 `meta` | 采样根；**显式参数**（v2 漏了它） |
| `filter` | FilterPreset | 见 R5 | `bag` 片的 `filterPresets[lootBand]` | 当前 band 的预设 |
| `dropMultiplier` | rational | **1.0 / 1.25 / 1.5** | data file（本系统 `LOOT_BY_BAND`） | 该 band 的相对掉落速率 |
| `n` | int | 1 或 2 | calculated | 本次掉落件数（未过滤前） |
| `e0` | uint32 | 0 … 0xFFFFFFFE | `allocEvent().eventId` | 本次战斗的首个事件序号 |
| `c` | uint32 | 0 … 0xFFFFFFFF | `allocEvent().nextCursor` | 推进后的 cursor |

**Output Range:** `drops` 0–2 件（过滤后），`filteredOut` 0–2，`cursor` 相对原值 +1 或 +2。**生成件数的期望 = `dropMultiplier`；进包件数 ≤ 生成件数。**
**Example:** `mult = 1.25` → `thr < 250` 时生成 2 件，否则 1 件（生成期望 1.25）。`mult = 1.0` → 阈值 0，恒 1 件。

**Boundaries:**

| Input | Result |
|---|---|
| `1.0` | 恒 1 件（`thr < 0` 永假） |
| `1.25`，`thr = 249` | 生成 **2 件** |
| `1.25`，`thr = 250` | 生成 **1 件** |
| `1.5`，`thr = 499` | 生成 **2 件** |
| `1.5`，`thr = 500` | 生成 **1 件** |
| `mult ∉ {1.0,1.25,1.5}` | **加载期拒绝**（精确集合，不是区间——1.1 会让 `(1.1−1.0)×1000` 得 `100.00000000000001`） |
| 第二件存在 | 由**第二次** `allocEvent` 给出序号，`cursor` 由返回的 `nextCursor` 推进 |
| `cursor = 0xFFFFFFFE`，需生成 2 件 | 第二次 `allocEvent` 抛 `rng-cursor-exhausted`——由系统 2 具名拒绝，不由 `cursor + n` 静默越界 |

> **v3 的三处契约修正（相对 v2）。** (a) `allocEvent` 返回对象，解构 `eventId`，不再把对象当整数；(b) 第二件**真的再调一次 `allocEvent`**，`cursor` 由它的 `nextCursor` 推进，不手写 `cursor + n`——这样耗尽时由系统 2 抛具名错误，不会产生 `0x100000000` 这种越界 cursor；(c) 补上 v2 完全遗漏的**过滤循环**：v2 的 F3 只生成不过滤，`filteredOut` 在 win 路径从未赋值（返回 `undefined`），与 R1/States 声称的「逐件过滤」矛盾。

> **只有这一条 `dropCount` 公式（2026-12-08 改）。** 旧稿给了两条互相排斥的写法：确定式（`>= 1.25` 就掉 2 件 → EV 2.0）与概率式（→ EV 1.25）。旧稿的 AC16/AC17 只验收概率式，确定式必须删除。现在确定式不存在。

> **`index = 3` 由调用方读取，`dropOne` 从不读它。** 这样 `dropOne` 被系统 11 单独复用时（宝箱每件一个序号）不需要任何「件数阈值」的概念。

> **`dropMultiplier` 的合法值是精确集合 `{1.0, 1.25, 1.5}`，不是区间。** v2 写 `[1.0, 1.5]` 且只拒绝 `< 1.0 / > 1.5`；一个配置 `1.1` 能通过，而 `(1.1 − 1.0) × 1000` 在二进制里是 `100.00000000000009`，于是 `thr < 100` 被读成 `thr ≤ 100`（`thr` 是 0–999 的整数），P(2 件) = 101/1000 = 10.1%，EV 变 1.101。三个钉死值 `1.0/1.25/1.5` 的减法是精确的（0.25、0.5），所以只允许这三个。

### F4 — 过滤判定

```
passesFilter(item, filter) -> bool

  r = RARITY_RANK[item.rarity]
  if r == undefined:                                             return false   # 非法 rarity → 失败关闭（不 fail-open）
  if r < filter.minRarity:                                       return false
  if filter.slots != 0:
      s = SLOT_BIT[slot(item.baseId)]                            # slot() 可能对坏 baseId 抛错
      if s == undefined or (filter.slots & s) == 0:              return false
  if filter.attrs != 0 or filter.minAttr != 0:
      try:
          d = deriveAffixes(item.baseId, item.rarity, item.ilvl, item.affixSeed, item.spec)
      catch anything:                                            return false   # 非法 spec/seed/slot → 不通过，不抛
      if d == null:                                              return false   # 未知 baseId
      if filter.attrs != 0:
          mask = OR_{k ∈ keys(d)} ATTR_BIT[k]
          if (mask & filter.attrs) == 0:                         return false
      if filter.minAttr != 0:                                    # OQ4：某属性 ≥ N
          attr = ATTR_NAME[filter.minAttr]                       # 位 → 属性名（单个位）
          if attr == undefined or attr ∉ keys(d):                return false
          if d[attr] < filter.minValue:                          return false
  return true
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `filter.minRarity` | int | 0–3 | `bag` 片 | 稀有度下限（`RARITY_RANK` 的整数） |
| `filter.slots` | int | 0–7 | `bag` 片 | 部位位掩码 |
| `filter.attrs` | int | 0–63 | `bag` 片 | 属性位掩码，至少含其一 |
| `filter.minAttr` | int | 0 或单个属性位 | `bag` 片 | 数值阈值的属性（0 = 关） |
| `filter.minValue` | int | 0–24 | `bag` 片 | 该属性点数下限（仅 `minAttr ≠ 0` 生效） |
| `SLOT_BIT` | map | weapon 1 / armor 2 / charm 4 | constant | 部位位 |
| `ATTR_BIT` | map | POW 1 / SPD 2 / RES 4 / VIT 8 / HP 16 / PEN 32 | constant | 属性位 |
| `ATTR_NAME` | map | 1→POW / 2→SPD / 4→RES / 8→VIT / 16→HP / 32→PEN | constant | 单个属性位 → 属性名（`minAttr` 用） |
| `d` | map | 1–4 个键，或 `null`，或抛 `RangeError` | `deriveAffixes` | 该件实际掷出的属性→点数 |
| `item.spec` | `{alloc, kBoost?}` 或 `null`/`undefined` | 系统 3 R1 | `makeItem` | 可选第五字段；`null` 视同按 seed 派生 |

**Output Range:** `true` / `false`。
**Example:** `filter = {minRarity: 1, slots: 1, attrs: 3, minAttr: 0, minValue: 0}`（rare+、只要武器、要 POW 或 SPD）；一件 `rare` 武器掷出 `{POW:14, SPD:10}` → **通过**。一件 `rare` 饰品掷出 `{HP:20}` → **不通过**（部位位不匹配）。`filter = {minRarity: 0, slots: 0, attrs: 0, minAttr: 2, minValue: 12}`（SPD ≥ 12）→ 一件掷出 `{SPD:16, POW:8}` 的武器**通过**，掷出 `{SPD:8}` 的**不通过**。

> **`catch anything` 与 `r == undefined` 守卫（2026-12-09）。** v3 的 `RARITY_RANK[invalid] < minRarity` 求值为 `undefined < n` = `false`，即**失败开放**——一件非法稀有度的装备会通过稀有度层。而 `slot()` 对坏 `baseId` 若抛错，v3 只在 `attrs ≠ 0` 时用 `try` 包住 `deriveAffixes`，`slot()` 在它之外，抛出会违反「passesFilter 永不抛」的契约。v4 把 `slot()` 也纳入守卫、把 `catch` 放宽到任何异常，并把非法 rarity 显式判 `false`（失败关闭）。系统 13 的 `spec` 水槽也写物品，这些守卫不只防迁移坏档。

**Boundaries:**

| Input | Result |
|---|---|
| `filter` 全空（`0/0/0`） | **全部通过** |
| `minRarity = 2`（epic），`common` 装备 | 不通过 |
| `minRarity = 2`，`rare` 装备 | **不通过**（`RARITY_RANK['rare'] = 1 < 2`） |
| `minRarity = 0`，`legendary` 装备 | **通过**（正对照） |
| `slots = 1`（weapon），`armor` 装备 | 不通过 |
| `attrs = 3`（POW|SPD），装备掷出 `{RES:20}` | 不通过（掩码无交集） |
| `attrs = 3`，装备掷出 `{POW:5}` | **通过**（交集非空，不是全含） |
| `deriveAffixes` 返回 `null`（未知 `baseId`） | 不通过，不抛异常 |
| `deriveAffixes` 抛 `RangeError`（非法 `spec`/`affixSeed`） | 不通过，**不向外抛**（v3 补） |
| `attrs ≠ 0` 且 `BASE_TABLE` 未定义 | **所有掉落不通过**——系统 3 的 `TABLE` 尚不存在（X11），实现前必须落地 |

**Invariants:**

```
passesFilter 只读 item 的字段、slot() 与 deriveAffixes 的结果
passesFilter 不读 equipped、不读战斗结果、不读 clock
同 (item, filter) → 同结果
稀有度比较是整数比较，绝不是字符串比较
```

> **`RARITY_RANK` 必须用（2026-12-08 修）。** 旧稿写 `if item.rarity < filter.minRarity`。在 JS 里 `'epic' < 'rare'` 为 `true`（字符串比较），所以默认 `minRarity = 'rare'` 会**静默丢弃全部 epic 与 legendary**，而旧稿的 AC21 只测 rare 对 common，测试全绿。系统 3 第 366 行已经就这个陷阱写过警告，本稿现在使用它的 `RARITY_RANK`。

> **`deriveAffixes` 没有 `.attrs`。** 它直接返回属性→点数的映射。旧稿的 `d.attrs` 是 `undefined`，`∩` 会抛 `TypeError` 或静默空集——两种都让测试「通过」得毫无意义。现在对键集取掩码。

> **`spec` 必须传进去（2026-12-08 补）。** 系统 3 在 2026-12-07 加了可选的第五字段 `spec`（只由系统 13 的水槽写）。old 稿的四参调用会让一件带 `spec` 的物品按**购买前的形状**参与过滤。这是「稀有度比较」之外第二个「过滤判定与真实形状不一致」的入口。

> **`item.slot` 不是字段。** `Item` 是 `{baseId, rarity, ilvl, affixSeed, spec?}`，部位由 `slot(baseId)` 派生（系统 3 第 331 行）。旧稿的 `item.slot ∈ filter.slots` 在部位过滤器非空时对所有物品为假——旧 AC22 恰好因为 `undefined ∉ {...}` 而「通过」。

> **`attrs` 的判定是「交集非空」，不是「全含」。** 勾选 POW 与 SPD 意味着「只要有其中一个就要」，不是「两个都要」。理由：玩家设过滤时说的是「我关心这些属性」，而不是「必须全都有」——后者在 k=1 的普通装备上几乎永远不成立，会让过滤看起来坏了。

## Dependencies

**上游（3 个，都有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **2** counter-rng | **硬** | `allocEvent`（返回 `{eventId, nextCursor}`）、`nextUint32(ctx)`、`weightedPick(h, w)`；`RNG_DOMAIN.LOOT = 1` | ✅ 系统 2 第 101 / 190 / 526 / 546 行已列本系统 |
| **3** item-and-affix-model | **硬** | `makeItem`、`deriveAffixes`、`slot(baseId)`、`RARITY_RANK`、`BASE_TABLE` | ⚠ **部分** — 系统 3 已列本系统，但 `BASE_TABLE` 与它内部的 `TABLE` 均未定义（X11） |
| **4** floor-and-boss-definitions | **硬** | `lootBand`、`floorIndex`、`FLOOR_COUNT`/`BOSS_FLOORS` | ⚠ **部分** — 中文稿下游表仍写已被取代的 `lootTable.dropMultiplier`；英文稿下游表**缺本系统行**（X9） |
| **15** boss-build-check | **软** | Boss 的墙构造（`resolveBoss` 的阈值） | ✅ 本系统不直接调用，但 Player Fantasy 的「打 Boss 10 需要什么形状」来自 15/17 的诊断 |
| **17** failure-diagnosis | **软** | 「净输出 > 0」这类数字的呈现（`boss-build-check.md:183`） | ⚠ Player Fantasy 依赖它向玩家呈现阈值；v2 依赖表缺这两行 |

**下游（4 个）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **11** chest-system | **硬** | 本系统的 `dropOne`（触发不同：宝箱 vs 结算） |
| **13** essence-and-dismantle | **硬** | 调用方交来的 `filteredOut` 件数 → essence |
| **18** offline-simulation | **硬** | `onCombatResult` 可重放 |
| **19** bag-cap | **硬** | 通过的物品进 `bag.items[]`；`filter` 存在该片（v3） |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 2 的 `allocEvent` 必须给出**唯一、递增、相邻差 1** 的序号 | F3 第二次取序号不属于本场，第二件掉落错位 |
| 系统 2 的 `nextUint32(ctx)` 必须**纯**、不推进 | 同 seed 不同结果，C-3 失效 |
| 系统 2 的 `allocEvent` 在 `cursor = 0xFFFFFFFF` 抛 `rng-cursor-exhausted` | F3 第二次取号越界时应有具名拒绝，而不是静默回绕（v3 依赖此行为） |
| 系统 3 的 `BASE_TABLE[band][slot]` 必须**每个 band 每个部位都非空** | F2 无法产出该 band 该部位的装备（X11） |
| 系统 3 的 `deriveAffixes` 必须是纯函数，且对未知 `baseId` 返回 `null` | F4 的过滤判定不可复现 |
| 系统 4 的 `lootBand ∈ {0,1,2}` | F1 的权重表越界 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 19 的 `bag` 片必须升到 `version: 3`，改为**普通对象**（含 `items/capacity/filterPresets`）并容纳三份预设 | 过滤器无处持久化（X6） |
| 系统 13 必须接收调用方交来的 `filteredOut`，不得自己统计 | 过滤掉的物品失去出口（R8） |
| 系统 18 必须重放 `onCombatResult(seed, …)`，不得自己算掉落，且**不设每批上限** | 在线与离线分叉 |
| 系统 11 必须复用 `dropOne`，**每件一个 `allocEvent`** | 宝箱与结算两套掉落逻辑会漂移 |
| 系统 11 的宝箱产出必须也过 `passesFilter`（用当前 band 的预设） | 宝箱会绕过过滤，把普通装塞进 `rare+` 背包 |

**本系统向他们承诺的**：

1. 一个物品恰好消费 **1 个** `allocEvent` 序号，只读 `index 0/1/2`
2. 一场结算消费 **1 或 2 个**序号，由首事件的 `index = 3` 决定，第二件由**第二次 `allocEvent`** 给出
3. `affixSeed` 恒在 `[0, 2³²−1]`
4. 过滤只读单件自身，**绝不**比较（R6）；按 band 三份预设（R5）
5. `passesFilter` 与 `dropOne` 都是纯函数；`onCombatResult` 以 `(seed,…)` 为纯函数
6. 未通过的掉落**不消失**，其件数出现在返回的 `filteredOut` 里（R8）

**本系统明确不做**：不做词条逻辑（→ 3）、不决定穿什么（→ 8）、不管背包容量与溢出（→ 19）、不管拆解定价（→ 13）、不管宝箱触发（→ 11）、不判战斗（→ 6）。

**X2 — 已修复（2026-12-03）。** 系统 4 的下游表原来缺本系统——它定义了 `lootBand`，却没人说谁读它。中文稿已补该行；**英文稿仍缺**（X9）。

## Tuning Knobs

**本系统有 4 个真旋钮。**

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| **基准战斗量** | **150 场/遍历**（= 187.5 件） | 系统 10 的节奏（40 min/层 × 15 层） | 一次遍历 100–200 场 | 背包更快满；被过滤的份额上升（Pillar 4 的洞变大） | 主动游玩的掉落变少；「杀怪的即时反馈」变弱 |
| `RARITY_WEIGHTS[band][rarity]` | 见 R3 三张表 | data file | 每项 ≥ 1，和 1,000,000 | 高档泛滥（band 2 已是 3.75 件传奇/遍历） | 高档绝迹，系统 3 的深破甲永不可得 |
| `LOOT_BY_BAND[band].dropMultiplier` | 1.0 / 1.25 / 1.5 | data file（本系统） | **精确集合 {1.0,1.25,1.5}** | 见 E5：看不见的份额 > 80%（不可用） | 深层与浅层无差别 |
| `filterPresets` 默认值 | band 0 全通过；band 1/2 `minRarity:1`（rare+） | 玩家状态（`bag` 片 v3） | 任意合法值（含 `minAttr`/`minValue` 数值阈值） | 更严：背包更慢满、看见更少 | 更宽：背包更快满、被量淹没 |

**初值按 band 不同（2026-12-09 裁定，取代 v3 的「全通过」）**：band 0 全通过（概念第 101 行要求第一件白装自动进包，且 Boss 5 的答案是一件普通装）；**band 1/2 初值 `minRarity: 1`（rare+）**，让广告里的玩家时刻就是默认体验，而非「全通过后背包 3.2 小时满」。`rare` 仍可被玩家随时放宽。

> **注意 v3 的单位**：旋钮是「**战斗场次/遍历**」，不是「件/天」。件数 = 场次 × 每场期望（按 band 倍率）。v2 的「360 件/天」把战斗数当成了件数，且假定无限重跑（X12）。

**建议（深 band）`minRarity = 'rare'` 的理由与代价**：

选它是因为：

- `common` 只出现于 band 0（80%）与 band 1（50%），且 `k_max = 1`——形状空间窄。**但注意：窄不等于没有形状。** 系统 3 的 k=1 全 `HP` 在极端护甲目标上是**最大**的生存形状（408 > 传奇最佳 378），系统 3 第 477 行明确写着「一件普通（k=1）装备在极端护甲目标上强过传奇：成立且有意……这正是『留着破烂』的来源」。旧稿说「`common` 的 `k=1` 保证了它没有形状可言」是**事实错误**，已删。
- `epic`（32.25 件/遍历）过滤太狠：一次遍历只看到 32 件，且背包要 18.6 小时才填满（比一次遍历 10 小时还长）。
- `rare`（97.5 件/遍历，约 6.2 小时满）是**判断最常发生的稀有度**：`k ≤ 2`，两件都可能有用。

**它牺牲了什么**：玩家在深 band 默认看不到约 48% 的掉落（被过滤掉的 90/187.5）。**这恰恰是为什么 band 0 必须用不同的预设**：Boss 5 生存墙的答案是一件普通装，所以 band 0 的预设**不能**设 `rare+`，否则玩家会站在墙前看不到答案。`rare` 只能在 band 1/2 作为建议值，且 UI 必须让玩家随时放宽（系统 25）。

**旋钮相互作用（重要）**：

| 配对 | 交互 |
|---|---|
| **基准战斗量 ↔ `filterPresets` 默认值** | 这是**唯一**决定背包满速率的配对。187.5 件/遍历 + 默认 `rare+`（97.5 件进包）→ **约 6.2 行走小时满**。 |
| **基准战斗量 ↔ essence 费率** | 一次遍历的 **0.005 通道** essence ≈ 0.64–0.78/遍历（冷包，见 E2）；**手动拆解通道**（1.0/件）另计，由系统 13 拥有。**逐日流量不存在**（X12）。系统 13 的定价应以此两条通道为基准（X5），**断言「filter 与 essence 无关」是错的**（E2） |
| `RARITY_WEIGHTS` ↔ `filter.minRarity` | band 2 的 epic+ 已占 33%，所以 epic 过滤器在 band 2 不算严格 |
| **band 0 的取向 ↔ Pillar 6** | band 0 只出普通/稀有是 Pillar 6 在形状层的落地（R3 / OQ8）。若放开，整个「等更久不产生更强」的论证要重写；但 band 0 的预设要保留普通装（R5），否则 Boss 5 的答案被遮 |

> **「主动是等待的 23 倍」不在本系统成立（2026-12-08 记录，v3 更正）。** 概念第 522 行的 23× 是在 2,050 件/天 的尺子上算的。逐日流量本身在 MVP 不存在（X12），所以这个比值的分母无定义。本系统**不再给出任何 /天 的数字**；0.005 通道一次遍历约 0.64–0.78，手动拆解通道（1.0/件）另计。**购买次数归系统 13 重算（X4、X5），本系统不再给出「≈128 次遍历」这类数字**——它漏算了 1.0/件的主通道（见 E2）。

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `item-and-affix-model.md` R4 | 「深破甲的唯一路径」→「唯一能出深破甲的稀有度」，产量改为 band 2 = **3.75 件/遍历**（约 2.7 行走小时一件） | ❌ **未落地** |
| **X2** | `floor-and-boss-definitions.md` 下游表 | 补一行 **9 loot-and-auto-pickup** | ✅ **中文稿已修**；英文稿缺（见 X9） |
| **X3** | `floor-and-boss-definitions.md` R10 区域 | `dropMultiplier` 的取值范围 | ✅ **由 D4 取代**：字段移到本系统的 `LOOT_BY_BAND`，系统 4 的 12 字段不动 |
| **X4** | `game-concept.md` 第 390 / 515–524 行 | 2,110 件/天是「玩具跑实测」，不是本作节奏的推导值；**系统 16 的单次遍历模型**使任何 /天 口径都需重定。23× 的分母在 MVP 无定义 | ❌ **未落地**（需概念方裁定：改口径还是标为已被取代） |
| **X5** | `essence-and-dismantle.md` | 稳态 essence 10.55/天 → **0.005 通道一次遍历约 0.64–0.78（冷包）**；**真正的主通道是手动拆解 1.0/件（60 件进包 = 60 essence）**，系统 13 须以此重算购买成本；v3 的「≈128 次遍历才够一次 120 购买」**错误并已撤回**（漏算 1.0 通道）；「120 essence = 11.4 天」「~20 件/会话」需重推 | ❌ **未落地** |
| **X6** | `state-envelope-and-migrations.md` | `bag` 片 `version: 2 → 3`，改为**普通对象** `{items,capacity,filterPresets}`；`migrate[2]` 注入三份全通过预设 | ❌ **未落地** |
| **X7** | `design/registry/entities.yaml` | **六个条目全部过期**：`RARITY_WEIGHTS`（band0 仍是 68 传奇、和 1,000,068）、`FILTER_DEFAULT`（仍是 `'rare'` 字符串）、`passesFilter`（仍是 string/`.attrs`）、`onCombatResult`（仍是 win-only、缺 seed/lootBand/cursor）、`dropOne`（仍是 3 参）、`LOOT_BY_BAND`（旧 3.0/14-min 论证）、`LOOT_DAILY_RATE`（2,110 基准） | ❌ **未落地**（v2 只列了 LOOT_DAILY_RATE 一个，v3 扩为六个） |
| **X8** | `design/gdd/systems-index.md` | 系统 9 行改为 **Needs Revision**（改写后仍需复审） | ❌ **未落地** |
| **X9** | `floor-and-boss-definitions.en.md` | 下游表**缺系统 9 行**；中文稿该行仍写 `lootTable.dropMultiplier` | ❌ **未落地** |
| **X10** | `chest-system.md` R4 / F3 | `dropOne(rngState, lootBand, floor)` → `dropOne(seed, eventId, lootBand, floorIndex)`；**每件一个 `allocEvent`**；宝箱产出必须过 `passesFilter` | ❌ **未落地** |
| **X11** | `item-and-affix-model.md` | 新增 `BASE_TABLE: band × slot → baseId[]`（纯 id，无属性），且定义 F4 引用的 `TABLE`（当前未定义） | ❌ **未落地**（= D3；v3 补：`TABLE` 本身也未定义，未知 baseId 的 null 路径无法落地） |
| **X12** | `run-progression-stall-and-band-gate.md` / `offline-simulation` / `game-concept.md` | **逐日经济无稳态**：`canWalk = floor < FLOOR_COUNT`、`floor` 单调不减、`cleared` 终态 → 一次遍历 15 层即结束，无重跑机制。**「N 场/天」在 MVP 全部无定义。** 须由系统 16/18 与概念裁定「通关层能否重走刷本 band」；系统 16 自身还有 `canWalk` vs AC3（`{floor 15, cleared false}→true`）的自相矛盾 | ❌ **未落地**（新，v3 最高优先级；本系统所有 /天 数字依赖它） |
| **X13** | `bag-cap`（19）/ `item-and-affix-model.md` | **淘汰顺序会删掉 Boss 5 的答案**：`item-and-affix-model.md:497` 建议背包满时按「稀有度最低 → affixSeed 最小 → 最旧」淘汰。本系统的 band 0 默认（全通过，保普通装）恰好用这些物品填满背包，若 19 照此淘汰，**band 0 的 k=1 全 HP 普通装会被系统性删掉**——正是 Boss 5 生存墙的答案。19 必须选「深层优先」「按 band 分区」或其它不删 band-0 答案的策略；本文只管掉落，不拥有溢出（44 / 615 / AC33）。**必须在 19 写 GDD 时解决** | ❌ **未落地**（新，2026-12-09 creative-director 提） |
| **X14** | `counter-rng.md:190` | 系统 2 自身的消费方行写 `nextUint32(hash32(seed, LOOT, itemId, i))`（把 hash 当 ctx 传入），与其 F2 定义 `nextUint32(ctx)` 也不一致。应改为直接的 `hash32(seed, RNG_DOMAIN.LOOT, eventId, index)`（与本系统 v4 一致） | ❌ **未落地**（新，2026-12-09 签名扫描的根因之一） |

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 |
|---|---|---|
| `game-concept.md` | 24 | 「5–15 分钟日常回归」← E5 的会话尺度 |
| `game-concept.md` | 101 | 「第一件白装自动进包」← R5 初始值必须是全通过 |
| `game-concept.md` | 161 | 「败北也给 XP/掉落」← R1（已改为 `win`+`retreat`） |
| `game-concept.md` | 213 | 「掉落也由每层的 `lootTable` 限定在同一 band」← `lootBand` 的来源；`lootTable` 字段名已由 X3 取代 |
| `game-concept.md` | 221 | Anti-pillar「无自动装备、无自动加点」← R6 的边界 |
| `game-concept.md` | 390 | 「24 小时 ~2,110 件」← **旧基准，本稿不改用它**（X4） |
| `game-concept.md` | 455 | 「背包无界 → 先崩的是 `JSON.stringify`」← 背包上限的理由 |
| `game-concept.md` | 515–524 | 「主动是等待的 23 倍」← **在 360 尺子上不成立**（X4/X5） |
| `counter-rng.md` | R2 / 172 / 190 / 526 | `allocEvent` 一次一事件；`nextUint32` 纯，不推进 |
| `counter-rng.md` | F4 / F4a | `weightedPick(h, weights)` 两参，返回下标；每项 ≥ 1 |
| `item-and-affix-model.md` | R1 | `Item` 五字段（`spec` 可选，2026-12-07 加入） |
| `item-and-affix-model.md` | R4 | `k_max = [1,2,3,4]`；`PEN_MAX_POINTS`；`PEN` 仅史诗+，仅武器 |
| `item-and-affix-model.md` | R9 | `affixSeed ∈ [0, 2³²−1]` |
| `item-and-affix-model.md` | 104 | `deriveAffixes(..., spec?)` 返回属性→点数映射，无 `.attrs` |
| `item-and-affix-model.md` | 331 | `slot(baseId)` 由 `baseId` 前缀派生 |
| `item-and-affix-model.md` | 366 | `RARITY_RANK`；「`'rare' >= 'epic'` 是字符串比较且为 `true`」 |
| `item-and-affix-model.md` | 477 | 「一件普通（k=1）在极端护甲目标上强过传奇：成立且有意」 |
| `item-and-affix-model.md` | 747 / 754 | OQ1（band 1 是否出 epic，仍待裁 = OQ6）；OQ8（per-band 强度天花板无归属） |
| `auto-explore-and-encounters.md` | F1 | 40.0 分钟/层；20 房间 × 110 s + 10 遭遇 × 20 s |
| `floor-and-boss-definitions.md` | R10 | `lootBand` 是「指向系统 3 词条池的索引，不是副本」 |
| `floor-and-boss-definitions.md` | 158–162 | band 0 不出 PEN 装；band 1 的 8–16 把交叉点 12.5 装在正中 |
| `floor-and-boss-definitions.md` | 452 | 「退回 band 0 只能拿到 band 0 的装备与等级」← Pillar 6 双封顶 |
| `state-envelope-and-migrations.md` | 65 / 93 / 116 | `bag` 片 `version: 2`；片版本独立于 `schemaVersion`；片字段表 |
| `state-envelope-and-migrations.md` | 198 | 往返守卫 `JSON.parse(JSON.stringify(slices))` 与 `toStrictEqual` |
| `src/game/save/roundtrip.ts` | 82–102 | `findNonPlainBuiltin` 拒绝非普通原型 → `Set` 会让存档写入失败 |

### 三处必须讲清的澄清（防误读）

**① 本系统是 Pillar 6 的第二条落地，不是便利功能。** 系统 4 定义了 `lootBand`，但本系统是它**唯一**的读者。少了本系统，「退回低级层刷装备」就没东西拦。

**② 过滤器决定的是「看到什么」，不是「essence 有多少」——但只在 0.005 单通道内成立。** 一次遍历的 0.005 通道 essence ≈ 0.64–0.78（冷包），与 filter 近似无关（被过滤的和溢出走同一条 0.005 出口）；**一旦把手动拆解（1.0/件）算进来，窄过滤让进包件数减半、essence 大降**。所以 essence 口径归系统 13（X5），本系统只报 `filteredOut` 件数。**逐日流量不存在**（X12），v2 的「1.8 essence/天」作废（E2）。

**③ band 0 不出传奇，所以「挂机等传奇」这条路径不存在。** 这是 Pillar 6 的形状层封顶（R3 / OQ8）。band 2 的传奇是常规品（**3.75 件/遍历**），因为那里的护甲 14–20 让破甲稳定为正（系统 4 第 162 行）。但 band 0 的**预设保留普通装**——Boss 5 的答案是一件 k=1 全 HP 普通装（系统 3 第 477 行），所以「band 0 不出传奇」不等于「band 0 没用」。

### 反向前提：本系统施加给下游的义务

| 义务 | 若未履行的后果 |
|---|---|
| 系统 19 必须让 `bag` 片（v3，标准对象）容纳 `filterPresets` 三份 | 过滤器无处持久化 |
| 系统 13 必须接收调用方交来的 `filteredOut` | 被过滤的物品失去出口（R8） |
| 系统 18 必须重放 `onCombatResult(seed, …)`，且不设每批上限 | 在线与离线分叉 |
| 系统 11 必须复用 `dropOne`，每件一个序号，且宝箱产出过 `passesFilter` | 宝箱与结算两套掉落逻辑会漂移，或绕过过滤 |
| 系统 25 必须常驻显示当前 band 的过滤档位，并提示「传奇 + band 0 = 空」 | 玩家看不到自己被过滤了什么（E3） |
| 系统 16/18 必须提供「能否重走已通关层刷本 band」的裁定 | 本系统全部 /天 口径无定义（X12） |

### 版本与状态

| 项 | 值 |
|---|---|
| 本系统 GDD 版本 | **4**（2026-12-09，签名/E2/AC/玩家时刻修订 + 数值阈值过滤器 + band 1/2 默认 rare+） |
| 2026-12-03 修正 | `dropMultiplier` 从整数倍率改为相对倍率 |
| 2026-12-04 | Phase 5：CD-GDD-ALIGN = CONCERNS；记录 D1–D8、D10 |
| 2026-12-08 (v2) | `/design-review` full → MAJOR REVISION NEEDED（21 阻塞 + 16 AC 缺陷）；落地 D1–D8，数值基准 2,110 → 360 场/天，AC 重写 |
| 2026-12-08 (v3) | 第二轮 `/design-review` full（5 专家）对 v2 → **MAJOR REVISION NEEDED**（12 阻断）。v3 落地：每次遍历计价、按 band 三份预设、主锤点改「哪些进我眼里」、F3 修 `allocEvent`/过滤循环/耗尽守卫、签名补 `seed`/`filter`、F4 处理 `RangeError`、UI 区分呈现事实 vs 替玩家排序 |
| **2026-12-09 (v4，本次)** | 第三轮 `/design-review` full（5 专家）对 v3 → **NEEDS REVISION**（10 本文内阻塞 + 3 跨文档）。v4 修：①`nextUint32(seed,LOOT,e,i)` → `hash32(seed, DOMAIN.LOOT, e, i)` 全量替换（三文档三种签名的根因）；②E2 的 `0.9375`→`0.6375`（二次计数）、区间改 0.6375–0.77625、删「128 次遍历 / forge 不可达」（漏算手动 1.0 通道）、交系统 13；③`51.9%`→`48.0%`；④玩家时刻改为「60 件进包 / SPD 优 / 净输出 > 0」；⑤`### F2` 标题独立；⑥F3 具名 `dropCount(thr,mult)`；⑦AC8 断言 index→字段映射、AC22 去掉 `eventId`、AC12/13 标 ⛔ BLOCKED、加载期拒绝统一 `validateLootConfig`；⑧AC 前言计数改 42/约 29；⑨UI「史诗以上」11%→12%；⑩F4 加 rarity 守卫 + `slot()` 入 try + `minAttr`/`minValue`（**用户裁定：加数值阈值到 MVP**）；⑪band 1/2 默认 rare+（**用户裁定**）；⑫新增 X13（19 淘汰顺序删 Boss 5 答案）、X14（counter-rng 签名） |
| 待处理（阻塞复审） | **X12（逐日经济无稳态，最高优先级）**、X4/X5（概念与系统 13 数值口径，含手动 1.0 通道）、X6（信封 `bag` v3 标准对象 + 数值阈值两字段）、X11（`BASE_TABLE`/`TABLE`）、X7（registry 六项）、**X13（19 淘汰顺序）** |
| 待处理（非阻塞） | OQ3/`D10`（`ilvl`）、OQ6（band 1 是否出 epic）、X1/X8/X9/X10/X14 |
| 英文副本 | `loot-and-auto-pickup.en.md`（同步修订 v4） |
| 改写后独立复审 | **否**——需在新会话再跑一次 `/design-review` |

## Acceptance Criteria

**每条都是可执行的断言。** 不在其中使用无样本量、无容差的「统计」；不确定的字面量标为**golden vector（实现期锁定）**，而不是编一个数。

> **数量与状态（2026-12-09 修正）。** 本节共 **42 行** AC（AC1–AC39 + AC15b/21a/21b + AC40 删除墓碑），不是 v3 前言写的「约 30/38」。**约 29 行未修订即不可执行**：AC33/AC37/AC39 已显式移到无 GDD 的系统 18/19；AC12/AC13 依赖系统 3 未实现的 `ilvl` 校验与 `validateBaseTable`（下方标 blocked）；AC20/AC15b 是算术恒真而非实现断言。v4 修了 AC8（字段映射）、AC22（参数）、AC16/17/19（`dropCount` 具名，已在 F3 定义），并把加载期拒绝统一到一个具名入口 `validateLootConfig(tables)`（错误码 `loot-config-invalid`），使 AC1/5/6/7/18 可观测。

**隔离原则**：每条只让一个篐语起作用——稀有度用 `slots = 0, attrs = 0, minAttr = 0`；部位用 `minRarity = 0, attrs = 0, minAttr = 0`；属性用 `minRarity = 0, slots = 0`；数值阈值用 `minRarity = 0, slots = 0, attrs = 0`。

### A 组 — 稀有度抽取（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `validateLootConfig(tables)` 接受三张权重表：各和 1,000,000；band 0 表长 2，band 1/2 表长 4；每项 ≥ 1；恰三个 band 条目、无缺档 | 字面量 + `validateLootConfig` |
| **AC2** | band 0：`h = 0` → common；`799999` → common；`800000` → rare；`4294967295`（mod 1,000,000 = 967,295）→ **rare** | 边界 + 回绕 |
| **AC3** | band 2：`249999` → common；`250000` → rare；`669999` → rare；`670000` → epic；`949999` → epic；`950000` → legendary；`999999` → legendary | 边界 |
| **AC4** | band 1 传奇**权重占比** = `10000 / 1,000,000` = 1.0%；band 2 = 5.0%；band 0 无 legendary 档。**注意**：这是权重表分数，不是实现抽取概率——`h mod 1,000,000` 的取模偏使实际为 0.99978% / 4.99928%（F1 注记），若要断言实现概率须用精确计数 | 精确分数（权重表，非采样） |
| **AC5** | band 0 表长必须 = 2（任何 4 档表 → `validateLootConfig` 抛 `loot-config-invalid`）。**「含 epic/legendary 权重」在无标签数组上不可检测**，改用表长 = 2 表达 | `validateLootConfig` |
| **AC6** | 某项权重为 0 → `validateLootConfig` 抛 `loot-config-invalid`；关档只能用缩表 | `validateLootConfig` |
| **AC7** | 权重含负数 → 拒绝；表长 0 或 > 4 → 拒绝；band 1/2 必须**恰为 4**（不是 ≤4）；band 0 恰为 2。**「不是 RARITY 前缀」不可构造**，已删该子句 | `validateLootConfig` |

### B 组 — 掉落生成（F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC8** | 用 `vi.mock` 桩住 `hash32`，令 `hash32(seed, LOOT, e, 0/1/2)` 分别返回三个**不同**的固定值，调 `dropOne` 一次：断言 (a) `index` 序列 `=== [0,1,2]`；(b) **`rarity` 来自 index-0 的值、`slot` 来自 index-1、`affixSeed` === index-2 的值**（index→字段**映射**，不只是集合——0↔1 互换会通过集合断言却静默改写所有存档） | 行为（`vi.mock` 记录替身），**不用 grep** |
| **AC9** | `affixSeed = 123456789`、`basePool.length = 6` → `baseId = basePool[3]` | 字面量 |
| **AC10** | `affixSeed = 0xFFFFFFFF`（=4,294,967,295）合法：`len 6` → `mod 6 = 3` → `basePool[3]`；`len 8` → `mod 8 = 7` → `basePool[7]` | 系统 3 R9 的域 |
| **AC11** | `affixSeed = 0` 合法，`baseId = basePool[0]` | 边界 |
| **AC12** | **⛔ BLOCKED（OQ3 + 系统 3 未实现）**：`for floor ∈ {1,15}: item.ilvl === floor` 可测；但 `makeItem(…, ilvl=0/101)` 抛 `RangeError` 依赖系统 3 的 `ilvl` 校验，**系统 3 当前只校验 `affixSeed`，无该检查**。且系统 4 的 `floorIndex` 是 band 内 0–4、本文是全局 1–15，同名异物（OQ3 未决）。**第一半可执行，第二半 blocked** | 部分字面量，OQ3 未决 |
| **AC13** | **⛔ BLOCKED（X11）**：`validateBaseTable()` 与错误码 `base-table-empty(band,slot)` 都**不存在**，`BASE_TABLE` 本身在系统 3 未定义。落地时：任一 `(band,slot)` 为空 → 抛该错，九对全测；每个 id 前缀 ∈ `^(weapon\|armor\|charm)\.`（防 charm 池混入 weapon id） | 配置校验（blocked: X11） |
| **AC14** | 同 `(seed, eventId, lootBand, floorIndex)` 两次 → `toStrictEqual`（含 `spec` 为 `undefined`） | 纯度 |
| **AC15** | 固定 `(seed, lootBand, floorIndex)`，对 `eventId ∈ 0..99` 生成，断言 `affixSeed` 的去重数 ≥ 90（**样本量 100 已写明**） | 统计（有样本量） |
| **AC15b** | 部位索引：`h mod 3` 的 0/1/2 → weapon/armor/charm；`affixSeed mod len` 的精确计数：`len 6` → 余数 0–3 出现 **715,827,883** 次、4–5 出现 **715,827,882** 次；`len 8` → 每个余数恰 **536,870,912** 次；`len 1` → 4,294,967,296 次。**删除「均匀」一词，用整数计数** | 纯算术字面量 |

### C 组 — 掉落数量（F3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC16** | 纯函数 `dropCount(thr: 0..999, mult): 1|2`：`mult=1.25`，`thr=249` → **2**；`thr=250` → **1**；`mult=1.5`，`thr=499` → **2**；`thr=500` → **1**；`mult=1.0`，任意 `thr` → **1**（含 999） | 精确边界（有 seam） |
| **AC17** | `dropCount` 的同函数在 `mult=1.25`：`thr=0` → 2；`thr=999` → 1（正/负对照） | 精确边界 |
| **AC18** | `mult ∈ {1.0,1.25,1.5}` 接受；`1.1` / `0.9` / `1.6` → 加载期拒绝（**精确集合**，不是区间；1.1 的 `(1.1−1.0)×1000` 是 `100.000…01`） | 字面量 + 配置校验 |
| **AC19** | `cursor=100, mult=1.25, thr=249` → 生成 2 件，两次 `allocEvent`，返回 `cursor=102`；`thr=250` → 1 件，返回 `cursor=101`；**`cursor=0xFFFFFFFE, mult=1.5, thr=0` → 第二次 `allocEvent` 抛 `rng-cursor-exhausted`（不是产生 0x100000000）** | 字面量（含耗尽边界） |
| **AC20** | 一次遍历全通过：187.5 件（50×1.0+50×1.25+50×1.5）；背包满 `60/187.5×600 min = 3.2 h`；未见份额 `(187.5−60)/187.5 = 68.0% < 80%`。**这是设计模型断言，不是实现断言**；实现侧的上界由 AC18 的精确集合保证 | 纯整数模型（明确标注为设计断言） |
| **AC21a** | `outcome='timeout'` → `drops=[]`, `filteredOut=0`, `cursor` 不变，不抛 | 字面量 |
| **AC21b** | `outcome='permastunned'` → 同 21a（空结果，不抛）；系统 17 负责报告该数据错误 | 字面量 |
| **AC22** | 固定 `seed, floorIndex, lootBand, cursor, filter`（**注意：`onCombatResult` 没有 `eventId` 参数**，签名见 R1/F3）：`onCombatResult(seed, 'win', floorIndex, lootBand, cursor, filter)` 与 `…'retreat'…` 的 `drops` 与 `cursor` **逐位 `toStrictEqual`**（两者都走完整掉落流程） | 字面量（输入已钉死） |

### D 组 — 过滤（F4、R5、R6）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC23** | `filter = {minRarity:0, slots:0, attrs:0, minAttr:0, minValue:0}` → 全部通过；且传奇武器（带属性）也通过 | 正对照 |
| **AC24** | 稀有度（`slots=0,attrs=0,minAttr=0`）：`minRarity=2`×`rare` → 不通过；`minRarity=3`×`epic` → 不通过；`minRarity=0`×`legendary` → 通过；**必测 `minRarity=1`×`epic` → 通过** 与 **`minRarity=1`×`legendary` → 通过**；`minRarity=3`×`legendary` → 通过（上界） | 整数比较，六向 |
| **AC25** | 部位（`minRarity=0,attrs=0,minAttr=0`）：`slots=1`×`baseId='weapon.01'` → 通过；×`'armor.01'` → 不通过；`slots=2`×`'weapon.01'` → 不通过；**`slots=4`×`'charm.01'` → 通过**；并断言 `SLOT_BIT === {weapon:1,armor:2,charm:4}` | 用 `slot(baseId)` + 常量字面量 |
| **AC26** | 属性（`minRarity=0,slots=0,minAttr=0`）：注入 `deriveAffixes` 替身返回 `{RES:20}` → `attrs=3`(POW|SPD) 不通过；返回 `{POW:5}` → 通过；返回 `{POW,SPD}` → 通过；并断言 `ATTR_BIT === {POW:1,SPD:2,RES:4,VIT:8,HP:16,PEN:32}` | 交集非空（注入替身）+ 常量字面量 |
| **AC26b** | **数值阈值（OQ4 答案，2026-12-09）**（`minRarity=0,slots=0,attrs=0`）：注入 `deriveAffixes` 替身返回 `{SPD:16, POW:8}` → `minAttr=2(SPD), minValue=12` **通过**；返回 `{SPD:8}` → **不通过**；返回 `{POW:20}`（无 SPD 键）→ **不通过**（键不存在）；`minAttr=0` → 恒通过（关） | 边界 + 注入替身 |
| **AC26c** | **F4 守卫**：注入 `deriveAffixes` 抛 `RangeError` → 返回 **false，不向外抛**；`item.rarity = 'bogus'`（非法）→ 返回 **false**（失败关闭，不是 `undefined < n = false` 的失败开放）；`baseId='nonexistent.99'` 且 `attrs≠0` → 返回 **false，不抛** | 边界 + 注入替身 |
| **AC27** | 一件**护甲**带合法 `spec.alloc = {RES: 24}`（k=1，和为 B=24）：`attrs = POW|SPD`、`minRarity=0,slots=0` → **不通过**（按 spec 后的形状判定）；正对照 `spec.alloc={POW:24}` → 通过。（v2 的 `{RES:10}` 是非法的：不为 24，且 RES 不在武器池） | R6 + 第五字段 |
| **AC28** | `minRarity=0, slots=0, attrs=1`，`item.baseId = 'nonexistent.99'` → **不通过，不抛**。（v2 漏了 `attrs≠0`，此时 F4 根本不调 `deriveAffixes`，空路径不执行） | 边界 |
| **AC29** | 类型层：`passesFilter(item: Item, filter: FilterPreset): boolean`；在 `tests/unit/loot/filter.type.ts` 里对 `passesFilter(item, filter, {} as never)` 加 `// @ts-expect-error`，经 `yarn test:typecheck` 执行。**删除 `Loadout`**（全项目无此类型） | 类型测试 |
| **AC30** | 导入图：`src/game/loot/**` 不 import `src/game/equipment/**`、任何时钟模块、任何 store；**删除「注入 `loadout`/`clock` 双体」子句**（两参签名没有注入点） | 源码扫描（按路径） |
| **AC31** | 具体配对（一件 epic 武器）：`{minRarity:3,slots:0,attrs:0}` → false vs `{0,0,0}` → true；`{0,slots:1,attrs:0}` → true vs `{0,slots:2,attrs:0}` → false；`{POW:5}` 件 `{0,0,attrs:2}` → false vs `{0,0,attrs:1}` → true | 纯度 + 敏感性（具体值） |

### E 组 — 出口（R8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC32** | `outcome='win'`、`filter={minRarity:3,slots:0,attrs:0}`、生成 1 件 epic → `result.drops.length===0 && result.filteredOut===1`。（`filteredOut` 是**计数**，不是列表；本系统不写 bag） | 字面量 |
| **AC33** | **移到系统 19**：本系统签名看不到背包容量与「满」状态，无法断言。本系统只保证「通过过滤的进 `drops`」；满包溢出是调用方（系统 19）的事 | 移到 19（无 GDD，阻塞） |
| **AC34** | **改为结构断言**：`src/game/loot/**` 无导出可变绑定、无 store import；「改 filter 不回溯」是调用方存储行为，归系统 19/13 | 结构 + 归属判定 |
| **AC35** | `onCombatResult` 返回对象的键集**恰为** `{drops, filteredOut, cursor}`；模块无导出可变绑定。（v2 比较的 bag/essence 双体从未传入，空断言） | 结构 |

### F 组 — 存档与重放

| # | 断言 | 验证方式 |
|---|---|---|
| **AC36** | `bag` 片定义为**普通对象** `{items: Item[], capacity: 60, filterPresets: [FP,FP,FP]}`；`roundTrip(bag).ok === true`（项目三检查的往返守卫，不是裸 `JSON.parse`）；三份 `FP` 的 `minRarity/slots/attrs/minAttr/minValue` 都是整数，且 `minRarity ∈ 0–3 / slots 0–7 / attrs 0–63 / minAttr 为 0 或单属性位 / minValue 0–24` | roundtrip 守卫（blocked: 系统 19 + X6） |
| **AC37** | 经 codec：v2 切片 `{items:[…], capacity:60}` 载入为 v3，三份 `filterPresets` = 全通过，items/capacity 保留；v3 切片不走 `migrate`（用 spy 断言）。**本系统不写迁移代码**，此 AC 归信封/系统 19 | 信封迁移（blocked: X6 + 系统 19） |
| **AC38** | `onCombatResult` 两次输出逐位相同（AC14 已覆盖纯度）；`src/game/loot/**` 的依赖闭包不含任何时间源（按 import 图，不是全仓 grep——`src/hook.ts` 有 `performance.now` 属正常） | 行为 + 闭包扫描 |
| **AC39** | **移到系统 18**：离线重放 150 场（一次遍历）与在线逐场 `drops` 展平逐件 `toStrictEqual`；「不设每批上限」在系统 18 的 AC 里（重放远大于任何上限的批，断言零截断）。本系统无此 AC | 移到 18（无 GDD，阻塞） |
| **AC40** | **删除**：`n = 1 + (binary)` 对任何 mult（包括非法的 3.0）都是 1 或 2，无法判错；上界由 AC18 的精确集合负责 | — |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| essence 定价 | 归系统 13（R8 只返回件数） |
| 背包容量与溢出策略 | 归系统 19（AC33 因此移到 19） |
| 宝箱触发与件数 | 归系统 11 |
| 装备穿不穿 | 归系统 8（R6 明令禁止比较） |
| 「这件更好」的提示 | 同上；但「呈现事实」（形状、总 24、同部位对照）是**允许**的（见 UI Requirements） |
| 离线批量不截断 | 归系统 18（AC39 因此移到 18） |

> **AC29 + AC30 是最重要的一对。** 旧稿用「源码里 grep `equipped`」来机器化 R6，但那可以被重命名参数、闭包、单例或辅助函数轻易绕过。现在靠「类型层不接受第三个参数」+「导入图不相连」两层。

> **v4 的 AC 原则（2026-12-09）。** 每条要么是纯字面量、要么有具名注入 seam（`dropCount(thr,mult)` 已在 F3 定义、`vi.mock` 的 `hash32`、注入 `deriveAffixes`）、要么是结构/导入图断言。**42 行中约 29 行未修订即不可执行**：AC33/AC37/AC39 显式移到无 GDD 的系统 18/19；AC12（后半）/AC13 依赖系统 3 未实现（标 ⛔ BLOCKED）；AC20/AC15b 是算术恒真。v4 修复了 AC8（index→字段映射）、AC22（去掉不存在的 `eventId`）、AC16/17/19（`dropCount` 具名）、加载期拒绝统一到 `validateLootConfig`，并新增 AC26b（数值阈值）、AC26c（守卫）。**不再声称「30/38」。**

## Open Questions

> **2026-12-08 的状态**：D1–D8 全部**已在正文落地**。v3 又修了六处契约/AC 缺陷（见「v3 已解决」）。

### 已解决（2026-12-08，写下来防止被当成待决）

| # | 缺陷 | 处置 |
|---|---|---|
| **D1** | RNG 契约与系统 2 冲突（`advance()` 不存在） | 已改：一个物品一个 `allocEvent`，`index 0/1/2`；件数判定用首事件的 `index 3`（R2 / F2 / F3） |
| **D2** | `weightedPick` 三参签名 + 零权重冲突 | 已改：两参返回下标；关档用缩表，零权重消失（F1 / R3 / AC6） |
| **D3** | `BASE_TABLE` 不存在 | 记为 **X11** 欠系统 3；本系统 F2 依赖它，实现前必须落（v3 补：`TABLE` 也未定义） |
| **D4 / D5** | `lootTable.dropMultiplier` 无主人；范围四种写法 | 已改：`LOOT_BY_BAND`（3 行）自持；唯一范围 `{1.0,1.25,1.5}`（R4 / F3 / E5） |
| **D6** | 败北是否掉落 | 已裁：`win` **和** `retreat` 掉；`timeout`/`permastunned` 不掉，与系统 7 逐字对齐（R1 / AC21 / AC22） |
| **D7** | band 0 传奇 | 已裁：band 0 只出普通/稀有（R3 / E1 / AC5） |
| **D8** | `filter` / `filteredOutCount` 无宿主片 | 已改：`filterPresets` 并入 `bag` 片 v3（位掩码，三份）；`filteredOutCount` 取消，改返回值（R5 / R8 / AC36 / AC37） |
| **OQ1** | band 0 传奇被利用的风险 | **随 D7 关闭**——band 0 无传奇，该路径不存在 |
| **OQ5** | `filter` 住在 `bag` 片是否复杂化系统 19 的 `parse` | 已答：位掩码是三整数，`parse` 只校验 0–3 / 0–7 / 0–63 |

### v3 已解决（第二轮评审）

| # | 缺陷 | 处置 |
|---|---|---|
| **V1** | 逐日经济无稳态（360 场/天假设无限重跑） | 计价改为**每次遍历/小时**；/天 全删；X12 记录跨系统裁定 |
| **V2** | 360 场 ≠ 360 件（倍率被忽略） | 用 187.5 件/遍历（50×1.0+50×1.25+50×1.5） |
| **V3** | 99.4% / 51.9% 不可复现 | 改为 68.0%（全通过未见）与 **48.0%**（被过滤，`(187.5−97.5)/187.5`——v3 此处误写 51.9%，v4 更正）；见 E2 |
| **V4** | `allocEvent` 返回对象却当整数用 | F3 解构 `{eventId,nextCursor}` |
| **V5** | F3 缺过滤循环、`filteredOut` 未赋值 | F3 补 `passesFilter` 循环 |
| **V6** | `cursor'=cursor+n` 绕过耗尽守卫 | 第二件再调 `allocEvent`，由它抛 `rng-cursor-exhausted` |
| **V7** | `seed`/`filter` 不在签名，纯度声明为假 | 签名补 `(seed, …, filter)` |
| **V8** | 主锤点「留」是别的系统的动词 | 改「哪些进我眼里」；玩家时刻改到 rare+/遍历尺度 |
| **V9** | line 70 与 579 自相矛盾 | 统一为「band 0 不出更强，但可能更对；预设保留普通装」 |
| **V10** | 单一全局过滤器换 band 互破 | 改为按 band 三份预设 |
| **V11** | 29/41 AC 不可测；`bag` 形状被守卫拒 | AC 重写；`bag` 改普通对象 |

### 仍开放

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| **OQ2** | **`BASE_TABLE`/`TABLE` 由谁定义？** 内容（3 部位 × 每 band 2–3 件）与长度必须由系统 3 定，本系统只读 | F2/F4 的可实现性 = **X11** | 系统 3 复审 |
| **OQ3** | **`ilvl` 写 `floorIndex` 对不对？** 系统 3 的 `ilvl` 域是 1–100；系统 4 的 `floorIndex` 是 band 内 0–4，本文写 1–15——同名异物，语义未定 | F2 的字面量 / AC12 | 系统 3 复审（= D10） |
| **OQ4** | ~~**过滤器能否按「属性数值 ≥ N」过滤？**~~ **已解决（2026-12-09 裁定）**：R5 的 `FilterPreset` 增 `minAttr`（单属性位）+ `minValue`（阈值），F4 增第 4 条判定分支，AC26b 验收。用户裁定加数值阈值到 MVP——它是唯一能编码**形状假设**的过滤器，也是幻想「我说了算」真正要的工具（系统 3 第 68 行把「哪个稀有度更好」称作反幻想）。代价：多一字段对、bag 迁移多两字段、系统 25 UI 多数值输入 | — | 已裁决 |
| **OQ6** | **band 1 是否出 epic？** 系统 3 的 OQ1 建议 band 1 只出普通/稀有；系统 4 第 162 行引用它时写成了 band 0。本稿保留 band 1 的 11% epic（PEN 在 band 1 有赚有亏），但这是**替系统 3 做的选择**，必须由系统 3 确认 | R3 的 band 1 表 | 系统 3 复审 |
| **OQ7** | **逐日经济是否存在？** 「一次遍历后能否重走旧层刷本 band」= X12。本文件所有数字都改成「/遍历」，但如果将来允许重跑，需要重新定义 /天 与 essence 定价 | 全部 /天 口径、系统 13 定价 | 系统 16/18 + 概念（**最高优先级**） |

**不构成 open question 的三件事**（已定，写下来防止被当成待决）：

- **过滤只读单件、禁止比较** —— R6，已锁定，AC29/AC30 机器化。
- **`dropMultiplier` 上界 1.5** —— F3 / E5，判据是「看不见的份额 < 80%」。
- **未通过过滤转 essence** —— R8，已锁定（件数随返回值交给系统 13）。

> **OQ6 是本稿最需要外部裁定的缺口。** band 0 已经收窄，但 band 1 是否出 epic 直接决定「band 1 能否出 PEN」。系统 3 自己倾向「不出」，系统 4 的交叉点论证倾向「出」，本稿选择了「出」并把它标注出来，而不是把一个跨系统的裁定藏在本系统里。



<!-- ========== offline-simulation.md ========== -->
## Summary

本系统是**缺席的段驱动器**：给定整数秒的缺席时长与一份存档，它按写死的 C-3 顺序调用上游的纯函数，把「你不在的 8 小时」跑成一条可交给系统 21 的扁平结果（`AbsenceOutcome`）。它自己不读时钟、不掷随机、不写任何存档字段、不做任何判定——这是「离线 8 小时」与「在线看 8 小时」能得到逐位相同结果的全部来源。它用**六种停法**：`stalled` / `check-budget` / `floor-cap` / `boss-lost` / `no-submitted-build`（由上游决定），以及 `time-expired`（由自己的时钟决定）。**它最重要的性质是一个可证明的循环上界：整局最多 42,000 模拟秒（11.67 h，`TIMEOUT_SEC = 60`；120 s 时为 51,000），与缺席长短无关**——一次 168 h 的缺席在 11.67 h 后就已是死时间，写错的实现会慢 14 倍却不被任何正确性测试抓到。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `combat-resolution, auto-explore-and-encounters, boss-build-check, run-progression-stall-and-band-gate, loot-and-auto-pickup, chest-system, bag-cap, essence-and-dismantle, xp-and-levels, failure-diagnosis, counter-rng, equipment-and-statblock`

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

1. **队伍还在走时（循环内）**：每秒检查是否跨过 `2160` 边界；跨过就为新排定的箱调用 11 的 `accumulateChests(chests, cursor, dueCount)`（X14：11 新增的唯一写者）。这里必须用 11 的 `scheduledChests(elapsedSec, alreadyHeld)` 求**累计应得箱数**，只对**增量**追加——**不能**每 tick 把累计秒喂给一个会重复累加的接口（旧 bug：t=2160→1、t=2161→2、t=4320→4）。维护一个 `chestsScheduled` 计数器，增量 = `已到箱数 − chestsScheduled`。

   **`elapsedSec` 的起点是存档里的累计缺席秒，不是本次缺席的局部秒**（R2a 的补充，2026-12-12）。若起点是本地 `t`，两次 4 h 缺席会得到 `floor(14400/2160) × 2 = 12` 箱，而一次 8 h 是 13 箱——**短回归被悄悄惩罚**，且 `rng.cursor` 与一次 8 h 不相等（AC4 的另一半原因）。起点必须来自 `session` 片（20 持有）；18 只读它。
   **边界落在遭遇内部时的分配规则（2026-12-12 新增，X13）。** 一场遭遇以一次 `advanceOneSecond` 返回、耗时 `ceil(tMs/1000)` 秒。若某个 `2160` 边界落在这段秒数**内部**，该箱的 `accumulateChests` 必须在**该遭遇的首个 `allocEvent` 之前**执行。在线循环必须遵守同一条规则（否则它替 18 决定了 cursor 序）。这是 R2a 唯一需要「约定」而非「同一个函数」保证的地方，因此写死在这里而不是留给实现选择。
2. **队伍撞墙停住后（循环外「尾巴」）**：11 R1 要求「队伍卡在 Boss 前、离线时钟仍在走，箱子照累」。此时战斗已停，剩下的宝箱在 cursor 序里**全部位于最后一场战斗之后**——与在线路径一致（在线也没有战斗了）。所以这段可以**批量**补排：对剩余时长仍按 `2160` 边界逐个调用 `accumulateChests`，直到 `CHEST_CAP`。批量与逐秒在本段结果相同，因为**没有战斗再插入 cursor 序**。

   **尾巴无条件执行**（2026-12-12 修正，E17）：「因 `canWalk` 假而终止」只是 R2 的**一句**原因；`floor-cap`、`no-submitted-build`、`time-expired` 都会落入第 8 步。**只要 `elapsedSeconds > 0`，尾巴就跑**，与停因无关——否则一个已通关的 168 h 缺席会既不走路也不攒箱，违反 11 的「不丢不扣」。

**这样 F4 仍成立**：走着的段 ≤ 42,000 模拟秒（推进原语至多 450 次调用）；尾巴段最多补排 30 个箱（`CHEST_CAP`），不需要逐秒空转。**宝箱总量只受 `MAX_ABSENCE_SEC` 与 `CHEST_CAP = 30` 约束，与 `floor` 无关。**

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
  elapsedUsed: int;             # 实际消耗的模拟秒（≤ 输入；与 F3/F5 命名统一）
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

缺席期间**只累积** `chests.queue`。累积**按整数秒边界、以时间序**与战斗交错（11 R8：每箱出生时一次 `allocEvent`，从同一条 `cursor` 分配），所以宝箱不能脱离循环一次性结算（那会改变 cursor 序、破坏 parity，见 R2a）。撞墙停住后，剩余排定在**尾巴**里批量补（此时无战斗插入 cursor 序，批量与逐秒等价）。**宝箱总量只受 `MAX_ABSENCE_SEC` 与 `CHEST_CAP = 30` 约束，与 `floor` 无关。本系统不开箱**（用户裁定 2026-12-10，改自「结束时自动开」）。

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
| **9** | `onCombatResult(seed, outcome, floorIndex, lootBand, cursor, filter)` | 每次遭遇结束 |
| **19** | `admit(bag, item)` | 每件掉落 |
| **13** | `applyOverflow(essence, n) -> essence'`（**把 `n` 与 `provenance` 一起交，串接 `remainder`；X15：13 的唯一写者**） | 每次溢出 / 每次被过滤 |
| **7** | `grantXP(level, xp, unspentPoints, levelCap, gain)`（**仅 `outcome ∈ {win, retreat}`**；`gain` 来自 10 的 `elapsedSec`） | 每次遭遇结束 |
| **15** | `resolveBoss(build, bossDef)`（**经 10 的 `advanceOneSecond` 内部调用；18 只消费 `elapsedSec` 里的 `bossDiagnosisInput`**） | 到达 Boss 层、房间走完 |
| **17** | `diagnose(input)`（`input` = 10 带回的 `BossDiagnosisInput`；X17） | 本次缺席的那一次判败 |
| **16** | `resetAbsence` / `canWalk` / `walkStep` / `recordOfflineCheck` | 缺席开始、每次推进、本次判败/判过 |
| **11** | `scheduledChests(elapsedSec, alreadyHeld)`（求累计应得箱数）+ `accumulateChests(chests, cursor, dueCount)`（**唯一写者；X14**） | 每 tick / 尾巴 |
| **2** | （经 9/10/11）`allocEvent` / `hash32` | 每次抽样 |
| **8** | `submittedBuild`（只读） | 到达 Boss 层 |

**下游（3 个，全部未设计/待复核）**：

| 系统 | 读什么 |
|---|---|
| **21** return-summary-panel | 整条 `AbsenceOutcome`（标量）；**并从 `chests.queue` 逐箱开箱、播放点亮序列**（R9 改后）；诊断只读 `outcome.failedAxes`（X16） |
| **22** debug-time-skip | `simulate()` 的 `diagnoses[]`（0–1 条完整 `Diagnosis`） |
| **32** fastify-backend | 在服务端重算缺席（概念 393：跨设备只有服务端重算才正确） |

**调用方（不是依赖，但 18 的入参由它决定）**：**20** save-persistence —— 它钳制 `elapsedFor18 = min(absent, MAX_ABSENCE_SEC)`、在 `absent > ABSENCE_THRESHOLD_SEC` 时才调 `simulate`、并提供 `session` 累计缺席秒作为 R2a 的 `elapsedSec` 起点（X18）。18 **不依赖** 20（索引禁止 20 ← 18），只声明这三项入参契约。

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
| `elapsedSeconds` | int | 0 – 604800 | 调用方 | 缺席整秒 |
| `floorTimeSec` | int | **2,210 – 2,800** | calculated | 单层耗时 |
| `roomTimeSec` | int | 0 – 2,740 | calculated | **到达 `roomsDone = k`** 的累计秒（含已走过的房间 2…k−1 的遭遇） |
| `roomsDoneAtExpiry` | int | 0 – 20 | calculated | 时间用尽时的房间进度 |

**Output Range:** 单层 `2,210 – 2,800 s`（下界 = 10 场各 `ceil(1 ms) = 1 s`，见 E5；上界 = 10 场各打满 `TIMEOUT_SEC`）；整局 15 层 `33,150 – 42,000 s`（9.21 – 11.67 h）。`roomTimeSec` 的上界是 **2,740**：到达 `roomsDone = 20` 只含房间 2…19 的 **9** 场遭遇，房间 20 的遭遇发生在 `roomsDone = 20` **之后**。

> **`roomTimeSec` 计入哪些遭遇，按系统 10 的状态表定义。** 10 的表（`auto-explore-and-encounters.md:146–147`）是：走到第 `n+1` 个房间 → **`roomsDone = n+1`**（+110 s）；若该房间有遭遇 → `resolveFloorCombat`，**`roomsDone` 不变**（+`ceil(tMs/1000)`）。所以**到达 `roomsDone = k` 的代价 = `110k` + 房间 2…k−1 的遭遇**（房间 k 自己的遭遇发生在 `roomsDone = k` **之后**）。旧文写成 `k × 110`，漏掉了前面房间的遭遇，导致行 2 的 `roomsDone` 被高估。

**Example（锚点复算）：**

| 输入 | 计算 | 结果 |
|---|---|---|
| 8 h = 28,800 s，20 s/场 | `2,200 + 10×20 = 2,400`；`28,800 / 2,400 = 12.00` | **12 层**，`remaining = 0`，`roomsDone = 0`，停在第 13 层 → `time-expired` |
| 8 h，60 s/场（打满超时） | `2,200 + 600 = 2,800`；`28,800 / 2,800 = 10` 余 `800` | **10 层**，`remaining = 800`，**`roomsDone = 6`**（`roomTimeSec(6) = 660 + 2×60 = 780 ≤ 800 < roomTimeSec(7) = 770 + 3×60 = 950`） → 第 11 层，`time-expired` |
| 12 h = 43,200 s，20 s/场 | 预算 18 层 > `FLOOR_COUNT = 15` | **通关**，`floor-cap` |
| 8 h + 600 s，20 s/场 | 12 层后剩 600 s | **`roomsDone = 5`**（`roomTimeSec(5) = 550 + 2×20 = 590 ≤ 600 < roomTimeSec(6) = 660 + 2×20 = 700`） |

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
n_i            = drops_i 中被 admit 判 rest 的件数（overflowed） + filtered_i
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

> **两条 essence 通道都在，别漏 `filteredOut`。** 9 的 R8 明文：被过滤掉的件数**不消失**，交给调用方（18/19）按 0.005/件进 13 的累加器。旧文 F5 只累加了 `admit` 的溢出，**把 `filteredOut` 整条漏了**。现在把「进包溢出」与「过滤掉」两个 disjoint 的件数合并成 `n_i` 喂给 `applyOverflow`（X15），并串接 `remainder`——这是 AC22 重新验的内容。

> **缺席进包物品的 `provenance` 是 19 的职责，18 只把「整场缺席视为一个收尾会话」的通告交给 19。** 8 h 缺席进包的 60 件**必须是 `carriedOver`**（否则按 13 的 1.0/件手动拆，一次缺席白送约 60 essence，是设计被动速率的 ~17 倍）。18 自己不盖 `pickedAt`，但它**要求 19 在缺席期间盖收尾会话戳**（X10）。
>
> **「唯一的洞」这个说法在 2026-12-12 被推翻。** **更大会复发**的洞是 **21 打开的宝箱物品**：21 在**当前会话**里 `openChest → admit`，19 用 `currentSessionId` 盖戳 → `thisSession` → 1.0/件。清关后战斗掉落停止，但宝箱仍按 18 h 上限累积：**30 箱 ≈ 45 件 = 45 essence / 18.5 h**，对比被动 0.44/h，等于白送。修法见 **X19**（11 记 `createdAtSession`，21 传出处覆盖）。**X10 与 X19 是同一个 Pillar 6 洞的两条入口，必须一起堵。**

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
| **13** essence-and-dismantle | **硬** | **`applyOverflow(essence, n, provenance) -> essence'`（新增唯一写者，X15）**；两条通道（溢出 + `filteredOut`） | ✅（写者 ❌ 未落） |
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
| `MAX_ABSENCE_SEC` | **604800**（168 h） | **本系统声明上界 / 20 执行钳制** | 86400 – 604800 | 超过一周无机制意义；防时钟跳变的作用减弱 | 短于 14.17 h 会截断合法的全通关缺席（`TIMEOUT_SEC = 120` 时的 51,000 s） |
| `TICK_GRANULARITY_SEC` | **1** | **本系统** | 固定 1，**不可调** | 宝箱边界漏计（R3） | 无 |
| `SimTuning.TIMEOUT_SEC` | **60**（README：安全范围 20–120） | **系统 6 拥有；18 注入** | 20 – 120 | 单层与整局上界抬高：F4 的 `maxSimSec` 由 42,000 升到 **51,000**（14.17 h）；超过 120 时 `MAX_ABSENCE_SEC` 会截断一次合法全通关 | 战斗过快，Boss 构筑检验失去区分度（6 的设计面） |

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
4. **GIVEN** 一次 8 h 缺席，**WHEN** 拆成两次 4 h 缺席（**拆点在 `CHEST_INTERVAL_S = 2160` 的整倍数上**，或调用方串接了未满箱的秒余（X18），且第一次**没有**耗尽 `checksThisAbsence`，且 `submittedBuild` 在两次之间不变）调用，**THEN** 最终 `floor`、`cleared`、`consecutiveBossLosses`、`rng.cursor` 与一次 8 h 相同。**`checksThisAbsence` 除外**（16 按缺席清零）。**两个不适用的边界**：(a) 第一次耗尽了 `checksThisAbsence`（OQ1）；(b) 拆点不在 2160 整倍数上且未串接箱余——`floor(14400/2160)` 两次 = 12 箱 vs 一次 8 h 的 13 箱，`cursor` 必然不等（2026-12-12 复算）。〔Integration〕〔Replay〕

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
29. **GIVEN** `elapsedSeconds = 604800`（168 h）、第 1 层，**WHEN** 模拟，**THEN** `elapsedUsed ≤ (FLOOR_COUNT − floor + 1) × (ROOM_COUNT×ROOM_S + ENCOUNTER_COUNT×TIMEOUT_SEC)`（F4 的**公式**，不随缺席时长增长）：`TIMEOUT_SEC = 60` → 42,000；`TIMEOUT_SEC = 120` → 51,000。**断言公式，不断言 42,000 这个常数**（2026-12-12 修正：`TIMEOUT_SEC` 是 data file，安全范围 20–120，42,000 只在 60 时成立）。〔Unit〕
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
55. **GIVEN** 同一初始存档，**WHEN** 一次 8 h 缺席与在线循环各跑 8 h（在线循环按 `advanceOneSecond` 逐秒驱动），**THEN** 两者的 `rng.cursor`、`floor`、`roomsDone`、`chests.queue.length`、`bag` 件数与 `essence` 逐字段相等。**宝箱边界落在遭遇内部的用例必须包含**（R2a 的分配规则）。〔Replay〕〔BLOCKED：X13 / 在线循环尚无实现〕
56. **GIVEN** 一次缺席中某个 `2160` 边界落在某场遭遇的耗时内部，**WHEN** 模拟，**THEN** 该箱的 `accumulateChests` 调用序**早于**该遭遇的首个 `allocEvent`，且 `chests.queue` 里该箱的 `eventId` 小于该遭遇分配的 `eventId`。**边界若落在遭遇内部却在遭遇之后才排，本 AC 失败。**〔Unit〕〔BLOCKED：X13〕
57. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `chests.queue.push` / `chests.queue =` / `allocEvent` 的直接调用与 `essence.value` / `essence.accumulator` 的赋值，**THEN** 无匹配；所有宝箱与 essence 的写入都经过 `accumulateChests` / `applyOverflow` 的返回值。〔Static〕〔BLOCKED：X14 / X15〕
58. **GIVEN** 已 `cleared = true` 的存档、宝箱队列空、`elapsedSeconds = 2160`（恰一箱），**WHEN** 21 打开该箱并把物品 `admit` 进包，**THEN** 该物品的 `provenance = 'carriedOver'`（不是 `'thisSession'`），手动拆只得 0.005 essence（19 的 X10 + X19 回填后）。**当前 BLOCKED：11 的 `Chest` 无 `createdAtSession`。**〔Integration〕〔BLOCKED：X19〕

## Open Questions

**OQ1 — 分次缺席与一次缺席的等价性，AC4 声称成立但未验证。**

AC4 说「两次 4 h = 一次 8 h」。但 `resetAbsence` 在第二次缺席开始时把 `checksThisAbsence = 0`（16 的 AC31）——所以两次 4 h 的缺席**多了一次检验预算**。若 8 h 里本来用完了 3 次检验，分次后会变成 6 次。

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



<!-- ========== return-summary-panel.md ========== -->
## Summary

本系统是**回归的第一屏**：玩家离开 8–24 小时后打开游戏，它用一次读得完的摘要说出「路走到哪、你不在时发生了什么、下一步该改什么」，然后**把宝箱逐箱点亮**。它是 Pillar 2 的证据屏——如果玩家看不出昨晚真的有人在走，整个「路自己会走」的契约就退化成一次登录奖励。

它只做三件事：**读**（18 的 `AbsenceOutcome`，含其中的 17 标量 `failedAxes`）、**说**（每个 `stopReason` 一句话、失败轴一句话带单位、essence 与层数两个数）、**开**（调 11 的 `openChest` 逐箱开，按 art bible 状态 5 的顺序逐池点亮，结束时给一行收尾标量）。

它**不**做：不算任何值（全部读上游）、不排版逐腿的机制注脚（那是 25 的表格）、不做物品列表（概念 625：面板给标量，不给列表）、不优化配装（anti-pillar）。

**它有一条贯穿全系统的硬约束：面板是仪表，不是奖状。** 概念 625 把「面板给标量」写成可测阈值 5；art bible 状态 5 把它写成「被记得」而不是「被奖励」。所以本系统**不能说「你变强了」**——它只能说「你走到了第几层、差多少、该改哪条轴」。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `offline-simulation, save-persistence, essence-and-dismantle, failure-diagnosis, chest-system, loot-and-auto-pickup, bag-cap`

## Detailed Design

### Core Rules

**R1 — 本系统不算任何值。它读、措辞、显示。**

```ts
present(outcome: AbsenceOutcome | null, queue: Chest[]) -> SummaryView
```

**签名里没有第三个 `diag` 参数。** 诊断标量已经**在 `AbsenceOutcome.failedAxes` 里**（18 的 X16，2026-12-12）——18 明文「21 的 `present()` 因此不再收第三个参数」。旧稿的 `present(outcome, queue, diag)` 造了两个来源（outcome 与 diag），二者冲突时无从裁决，**已删**。

- **不重算层数**：读 `outcome.floor` / `outcome.floorsAdvanced`。
- **不重算 essence**：读 `outcome.essenceGained`（13 的累加器产出，18 已累加）。
- **不重算差距**：读 `outcome.failedAxes.gap` 与 `.unit`（17 的 `scalar`；**缺口必须带 `unit`**，见 R3）。
- **不重算掉率**：`openChest` 返回什么就显示什么。

**唯一的「计算」是字符串选择**——那正是本系统存在的理由。

**R1a — `SummaryView` 是本系统唯一的公开契约（给 25）。**

```ts
interface SummaryView {
  floor: int;                          // outcome.floor，原样
  floorUnitLabel: string;              // 「层」
  stopSentence: string;                // R4 六句之一；非法值 → 原始字符串（E2）
  elapsedLabel: string | null;         // 「离开 8 小时」，由 outcome.elapsedUsed 换算（18 的 UI 约束）；null 时整段不出现
  essenceGained: int;                   // 原样，含 0
  bagDelta: int;                        // 原样；> 0 才渲染
  bagRowVisible: boolean;               // bagDelta > 0
  diagnosisRow: {
    axes: Leg[];                        // outcome.failedAxes.axes，有序
    axis: Leg | null;                   // 主轴
    gap: int | 'INFINITY';              // 主轴自己的缺口
    unit: Unit;                         // 'damage' | 'ms' | 'milli‰/s'——R3 格式化所需
    fromLastAbsence: boolean;           // true = 轴来自 16 的 lastFailureAxes（本次缺席零检验）
    renderedText: string;               // 「✕ 未通过：续航 —— 差 27」或「上次停在：…」
  } | null;                             // failedAxes 为 null → null（整行不出现）
  primaryButton: { label: string; chestCount: int } | null;  // queue 非空才非 null
  closeButton: { label: string };       // 永远存在（见 R7 / E1：空队列也要能出屏）
  sequence: {
    poolCount: int;
    sequenceMs: int;                    // F1；0 时不出现屏 2
  };
  closingScalar: {                      // 屏 2 收尾，F3 计算；只在屏 2 播放后填充
    openedCount: int;
    admittedCount: int;
    overflowedCount: int;
    essenceFromChests: int;
    renderedText: string;               // 「13 箱 · 3 件入包 · 10 件溢出 · +5 essence」
  } | null;
}
```

**为什么这个类型必须存在。** 它是 21 与 25 之间唯一的边界（25 未设计）；25 的工程师无从下笔，除非这里先有字段表。**这正是 `design/gdd/vue-panels.md` 不存在时、本系统仍能被独立评审的原因。**

> **`fromLastAbsence` 的来源。** 18 的 R7a：本次缺席零检验（第 6 晚起 `stalled`）时，`failedAxes` 来自 16 持久化的 `lastFailureAxes`。**没有这个标志，面板会在一个没打过的早晨印出「✕ 未通过」**——那是谎言。见 Dependencies 对 18 的义务（`〔BLOCKED〕`：18 尚未吐这个布尔）。

**R2 — 屏 1 是**三行 + 一个数字**，不是一张表。**

| 区 | 内容 | 硬性 |
|---|---|---|
| **① 读位置** | `floor` + `stopReason` 的一句话 + 「离开 N 小时」 | 必须都在；时长由 `outcome.elapsedUsed` 换算（18 的 UI 约束） |
| **② 读产出** | `essenceGained`；若 `bagDelta > 0` 加「背包 +N」 | essence 永远显示（0 也显示） |
| **③ 读诊断** | `outcome.failedAxes` 的 `axes` + `gap`（带 `unit`）的一句话 | **`failedAxes` 为 null 时整行不出现**（18 的 UI 约束） |

**三行是上限，不是目标。** **AC5** 钉住「信息行 ≤ 3」（不是旧稿误写的「12 条 AC 中的 AC9」——AC9 是「无物品名」）。概念 625 的阈值 5 是「标量，不是列表」，而一张四行的表已经是列表了。

> **`lossesAtStop` 落在 ① 里，不新增一行。** 18 的 UI 约束要求 `boss-lost` 句在 `lossesAtStop > 0` 时读作「第 N/5 次」。它折进停法句本身（`R4`），**不占第四行**——这样 5 连败的倒计时可见，而三行上限不被破坏。
>
> **`roomsDone` 落在 ① 里，不新增一行。** 18 说它是「给 21 的一次性读数（时间在半层用尽时报房间进度）」，但**不得单独作进度条**。折进层数：「第 11 层 · 第 6 间」。这让 60 s/场的早晨（18 的 F1：8 h 只走到第 11 层）不再被层数低报。

> **为什么 essence 为 0 也要显示。** 「0 essence」是一条信息（这次没攒到够拆的量）；**隐去它会让玩家以为面板漏了东西**，而面板的可信度是本系统唯一的资产（18 的 Game Feel 2）。而 `bagDelta = 0` 时**不显示**——那是常态，显示「背包 +0」是噪声。**两者的差别是：essence 是每次都该有的账，背包增量是偶发事件。**
>
> **屏 1 的 essence 是战斗掉落，不含宝箱。** 这是 18 的 F5 定义（`essenceGained = Σ applyOverflow(…drops_i…)`，只计战斗流）。屏 2 开箱的溢出是**另一笔**，由屏 2 的收尾标量（R5a / F3）呈现——**两者不合并、不互相抵消**。

**R3 — 诊断行说轴与差距（带单位），不说建议、不说比较。**

```
合法：「未通过：防御 —— 差 27」        （unit = damage）
合法：「未通过：续航 —— 差 12.9 ‰/s」   （unit = milli‰/s）
合法：「未通过：输出 —— 差 2.4 s」       （unit = ms）
合法：「未通过：输出、续航」（多轴时只点名，不印跨单位数字）
禁止：「你需要更多破甲」（建议）
禁止：「比上次好」（比较）
禁止：「你变强了」（评价）
```

**缺口必须带 `unit`，且数字永远属于被点名的轴。** 17 的 F4 / AC34 明令「缺口被消费时**必须带上 `unit`**」——`gap` 在 `survival` 腿是伤害、`heal` 腿是 milli‰/s、`ttk` 腿是毫秒，**没有单位的「差 27」在 heal/ttk 腿上是不可读的**。17 自己的例子是 `gap = 12916, unit = 'milli‰/s'`。

**按单位格式化：**

| `unit` | 印法 |
|---|---|
| `'damage'` | 整数原样（「差 27」） |
| `'ms'` | 毫秒转秒，保留一位小数（「差 2.4 s」） |
| `'milli‰/s'` | 千分比转 ‰/s，保留一位小数（「差 12.9 ‰/s」） |
| `'INFINITY'`（哨兵，见 E5） | 「打不死」/「无法击杀」，不印数字 |

**多轴（`axes.length > 1`）时只点名轴、不印数**——因为主轴与次轴可能不同单位，印在一起就是 17 警告的「点名一条轴、印出另一条轴的数」。

**禁止建议**是 anti-pillar 的直接要求（「队伍可以自己战斗，不能自己决定」）。**禁止比较**是 Pillar 6 的直接要求：一个说「比上次好」的面板把「等待」变成了「进步」。

**禁止评价**（「变强了」/「不错」）是 art bible 状态 4 的「仪器不愤怒」——**仪器也不祝贺。**

**R4 — `stopReason` 六值各一句，且句子必须不同。停法句按 `lossesAtStop` 与 `STALL_THRESHOLD` 参数化。**

| `stopReason` | 句子（中文定稿） |
|---|---|
| `floor-cap` | 通关了。路走完了。 |
| `boss-lost` | 停在 Boss 前。**（`lossesAtStop > 0` 时 →「停在 Boss 前——第 N/{STALL_THRESHOLD} 次没过。」）** |
| `stalled` | 卡住了——连续 {STALL_THRESHOLD} 次没过同一个 Boss。 |
| `check-budget` | 这次的检验用完了，下次继续。 |
| `time-expired` | 时间用完了，路还在走。 |
| `no-submitted-build` | 停在 Boss 前——你还没提交过配装。 |

**`{STALL_THRESHOLD}` 是注入值，不是字面量。** `STALL_THRESHOLD` 在系统 16 是可调旋钮（安全范围 **3–8**，registry `output_range: [3,8]`）。**旧稿写死「连续五次」是错的**——若 16 把它调成 3，面板就在撒谎。21 把它作为**显示依赖**读入（见 Tuning Knobs）。

**六句必须两两不同**（AC11）。这不是排版洁癖：若 `stalled` 与 `boss-lost` 共用一句，玩家会以为「再挂一晚就好」，而那正是 Pillar 2 要防的误解。**`lossesAtStop` 的「第 N/5 次」折进 `boss-lost` 句**，让 5 连败倒计时可见（18 的 UI 约束）而不新增第四行。

> **`no-submitted-build` 的句子是本系统最重要的一句。** 系统 8 的 E3 说它是**每个新档的必经路径**，而「那不是判断，是谜题」。**本系统就是解开那个谜题的地方**——所以这句话必须明确说「你还没提交过」，而不是「你失败了」。

**R5 — 屏 2 由 21 驱动开箱，逐箱点亮。**

```ts
for chest of queue (oldest → newest):          # 数组序即创建序（F2）
    { items } = openChest(chest, chest.lootBand, floor)   # 纯函数，不推进 cursor（11 F3）
    for item of items:
        { bag, admitted, overflowed } = admit(bag, item)   # 19；逐件
    if any overflowed:
        { essence, remainder } = applyOverflow(essence, n, provenance)  # 13；按事件调一次
    consumeChests(chests, 1)                   # 11——〔BLOCKED：11 无此写者，见 X5b〕
    点亮该箱的光池
```

**21 只调 11 的 `openChest`，从不直调 9 的 `dropOne`。** `openChest`（11 F3）内部走系统 9 的 `dropOne` 路径；21 不感知物品形状（与 17/25 的分工一致）。旧稿伪码 `dropOne(items) → admit(19) → 溢出 → 13` 不是任何真实签名（9 的是 `dropOne(seed, eventId, lootBand, floorIndex)`，19 的是 `admit(bag, item)`），**已删**。

**溢出按事件调一次 13，不逐件。** 19 的 `admit` 只返回 `{admitted, overflowed}` 计数；13 的 `overflowYield(acc, n)` 接收件数 `n`、返回增量与余数（19 的 F1、13 的 R2）。逐件调 13 会重复计 `floor(n/200)`。

**`lootBand` 用宝箱产出时的那个（`chest.lootBand`），不是当前的。** 见 E12——而 `chest.lootBand` 字段当前**不存在**（〔BLOCKED：X5，11 未存它〕）。在 11 修好前，R5 的行为退化为「用当前 band」，这是 Pillar 6 的已知洞。

**顺序：从旧到新，最稀有的最后。** art bible 状态 5 的原话：「队列从左到右逐池点亮，最稀有的最后——玩家读到的是『我离开了多久，换来了什么顺序』」。

**为什么 21 开而不是 18 开**（用户裁定 2026-12-10）：18 若在缺席结束时开完，序列在面板出现前就消失了。**11 的 `eventId` 在累积时分配、`openChest` 用纯函数 `nextUint32`，所以谁开、何时开都不改变任何随机值**——这是一个**纯显示层的转移**。

**R5a — 屏 2 结束时给一行收尾标量。**

序列走完后，屏 2 显示一行：

```
13 箱 · 3 件入包 · 10 件溢出 · +5 essence
```

```
closingScalar = {
  openedCount     = 已开的箱数
  admittedCount   = Σ admit(item).admitted      # 进包的件数
  overflowedCount = Σ admit(item).overflowed    # 溢出的件数
  essenceFromChests = Σ applyOverflow(...).essence  # 由开箱溢出产出的 essence
}
```

**为什么必须有这一行。** 缺席把背包填满（18 的 F5），屏 2 开箱的多数物品走 19 的溢出通道、经 13 记入 essence——**而屏 1 的 `essenceGained` 不含这笔**（它是战斗掉落）。**没有收尾行，玩家看到 13 个池亮起、钱包变了、却不知道变了多少**，而 R2 说面板的可信度是本系统唯一的资产。**这一行是标量，不是物品列表**（概念 625 允许：「essence + 层数 + 失败的轴」之外的计数仍是标量）。

> **只显示合计，不显示逐箱。** `100 箱 · 3 件 · 97 溢出 · +48 essence` 仍是三四个整数，不是清单。**`overflowedCount` 就是 19 说「21 显示溢出件数」的那条义务的落地**（19:148/295）。

**R6 — 开箱是原子的：一箱要么全开，要么不开。**

若中途 `RangeError('rng-cursor-exhausted')` 或任何异常，**已开的箱保留、未开的不动**，队列截断到未开的位置（`consumeChests` 只对已开箱生效）。**不回滚已开的箱**——那会让「已经看到的东西又消失」，违反 Pillar 1（不死，只退）的承诺。

> **箱内原子性也适用。** 一个 3 件箱里若第 2 件 `admit` 抛（不该发生，但 R6 不能假设），**该箱视为未完整开**：已 admit 的物品保留、箱子**不**从队列移除（`consumeChests` 不调）——否则未开的第 3 件永远消失。这与「一箱要么全开、要么不开」的严格读法不同：**它是「已进包的保留，箱留在队列」、「不回滚」优先于「整箱原子」**，因为 Pillar 1 高于便利。

**R7 — 面板每次缺席至多出现一次，且屏 2 不能跳过（可加速）。**

缺席结束后的**第一次启动**显示。玩家**可以关掉屏 1**，但关闭的行为取决于队列是否为空——**这是本系统唯一的出口规则，GDD 说了算**（用户裁定 2026-12-14，覆盖 `design/ux/return-summary.md` 的 Esc 直回世界层）：

| 屏 | 队列非空 | 队列为空 |
|---|---|---|
| **屏 1 · 关闭 / Esc / 按钮** | **进屏 2**（开始开箱） | **回世界层**（`absenceSettled` 置真） |
| **屏 2 · Esc** | 无效果（序列一旦开始要走完） | — |

**空队列时按钮文案是「关闭」，不是「开箱」。** 旧稿「按钮仅在 `queue.length > 0` 时显示」会让空队列的屏 **变成一块完全静止、零可交互元素、触屏无 Esc 的死屏**——出不去。改：**按钮永远存在，文案随队列变化**（`primaryButton` 与 `closeButton` 至少有一个可点）。

**屏 2 的序列一旦开始就要走完**——不能跳过。跳过一个光池序列等于把「你离开了多久」这件事删掉。

> **但屏 2 必须可加速。** 见 R9：点一下加速，再点一下全开。**「可加速」不是「可跳过」**——加速仍然看见顺序，跳过就看不见了。

**R8 — 零运动，除屏 2 的光池。**

屏 1 **进入时不运动**：无滑动、无数值滚动、无呼吸/循环。art bible 状态 4：「全游戏唯一零运动的状态」。（**一次性 120–160 ms 的挂载淡入允许**——§7.1 明说面板出现/消失用一次性过渡；禁止的是持续运动与循环，见 UX 规范的 Transition 表。）

屏 2 **只有光池在动**：光量累积、按序点亮。**无粒子爆发、无屏幕抖动、无音效冲击**（art bible 状态 4 的「无满屏红、无抖动、无音效掩盖文字」在状态 5 同样适用——状态 5 是暖，不是爆炸）。

> **减弱动效（`prefers-reduced-motion`）。** 屏 1 不变（本就零持续运动）。屏 2 **保留序列**（顺序是语义，不是装饰），但**去掉亮度渐变**，改为 120 ms 硬切换。**减去的是过渡，不是序列**——见 `design/ux/return-summary.md` 的 reduced-motion 一节，21 照此执行。

**R9 — 序列时长有上限，且玩家可控。**

```
序列总时长 = min(Σ perChestMs, SEQUENCE_CAP_MS)      SEQUENCE_CAP_MS = 6000
```

- **默认每箱 450 ms**，30 箱 = 13.5 s → **被压到 6 s**。
- **点一下 → 加速到 2×**；再点一下 → 全部立即点亮（但**仍然按顺序**，见下）。
- **30 箱的缺席不该让玩家等 13.5 秒**，但**也不该让序列消失在 0.5 秒里**（那等于没看见顺序）。

**加速时序的精确定义（旧稿没定义，AC24 因此不可测）：**

```
加速状态 = { phase: 'playing' | 'instant', startedAt, remainingMs, litCount }

点击 1 次：remainingMs ← remainingMs / 2          # 剩余时长减半，不是整体重算
           此后每个未亮的池间隔 = perChestMs / 2
点击 2 次：phase ← 'instant'
           剩余池每帧点亮 1 个（≈16.7 ms/池），仍然从旧到新
```

- **点击窗口：序列开始到结束全程合法**（含挂载淡入的 120–160 ms 内）。
- **已亮的池不动**（玩家看过的不消失）。
- **「总时长减半」指从点击那一刻起的剩余时长减半**——若在序列中途点，整体时长不是原时长的一半，AC24 必须按「剩余」措辞测。
- **第二次点击不给「0 帧全亮」**：30 池若压进一帧，等于 R9 自己反对的「消失在 0.5 秒里」。改为**每帧 1 池**，30 池约 0.5 s——顺序仍可见。

> **6 秒这个数是本系统唯一真正的时间选择**，它来自概念第 24 行：**日常回归会话是 5–15 分钟**。6 秒约占 5 分钟会话的 2%——足够被看见，不足以让人烦躁。见 OQ3。

**R10 — 本系统不写存档。**

它读 `AbsenceOutcome`、读 `chests.queue`。开箱的写入经 **11 与 19 的纯函数**（它们是各自片的写者），本系统只调用、不赋值。

**具体地**：`chests.queue` 的缩短由 11 的 `consumeChests` 执行；`bag` 由 19 的 `admit` 执行；`essence` 由 13 执行。**本系统在任何时刻的返回值里都不含 `GameState` 字段的直接赋值。** 21 返回的是 `SummaryView`（R1a），一个只读视图——它交给 25 渲染，不含状态。

> **但 21 仍是启动路径上唯一的写入触发器。** 它调 11/19/13 的写者确实改变 `GameState`。**边界不是「21 不改变状态」，而是「21 从不直接赋值 `GameState` 字段——改变只经纯写者的返回值」**（UX 规范的「架构关注点」已 flag：谁触发 `save()` 归 gap 事务，见 X9）。

**R11 — 面板永不重复显示同一次缺席。**

`session.absenceSettled`（**已落地**，系统 20 的 R10/R11 定义了它；**不是旧稿说的「未落地」**）是判据：屏 2 结束（或空队列时屏 1 关闭）后置真并落盘，下次启动看到真就不显示面板。**否则玩家重开游戏会反复看到同一次缺席的奖励**——而这同时会**重复开箱**：第二次进入屏 2 时队列已空，但若队列有残留（R6 的中断情形），会重复发放。

> **已读标记在屏 2 结束（或空队列直接关闭）时置位，不在屏 1 结束时。** 见 E9：中途关闭会丢掉没开的箱，所以标记不能提前。这与 20 的 R11 一致。

> **〔BLOCKED：X2 复位钩子缺失〕** 20 从未在新缺席开始时把 `absenceSettled` 置回 `false`（全仓搜索无匹配；20 的 R4 只推进 `currentSessionId`）。**迁移后它恒为 `true`，面板永不出现。** 修法：20 的 R11 补「检测到新缺席 → `absenceSettled = false`」。**这是 20 的缺陷，21 记录并依赖它。**

**R12 — 面板不显示物品列表。**

开箱后不列出「你拿到了：破旧的护腕 ×3」。**概念 625 原话：「面板给的是标量，不是物品列表」。**

物品可见的地方是**背包**（25 的面板）与**地面光池**（24 的渲染）。**本系统只显示数量和顺序，不显示清单。**

> **这条和 art bible 状态 5 不冲突。** 状态 5 说「点亮顺序」是承载元素——**顺序是时间的形状，不是物品的名字**。玩家看到 7 个池亮起来，不需要知道每个池里是什么。

### States and Transitions

**本系统没有持久状态**（R10），只有一次会话内的两个屏。

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| 启动（有缺席） | 18 返回非 null `outcome`，且 `absenceSettled` 为假 | **屏 1** | 读 `outcome`，零写入 |
| 启动（`outcome = null`） | 玩家关闭了离线推进 | **世界层** | 无面板；21 不被调用（E4） |
| 启动（`outcome` 已读） | `absenceSettled` 为真 | **世界层** | 无面板；不重复开箱 |
| 屏 1 | 关闭 / Esc / 按钮，且 `queue` 非空 | **屏 2** | 开始逐箱开箱 |
| 屏 1 | 关闭 / Esc / 按钮，且 `queue` 为空 | **世界层** | `absenceSettled` 置真并落盘（E1） |
| 屏 2 | 序列结束 | **世界层** | `chests.queue` 已清空；`absenceSettled` 置真并落盘 |
| 屏 2 | 中断（异常） | **世界层** | 队列截断到未开位置（R6）；`absenceSettled` 置真 |

**不变式**：屏 1 **必先于**屏 2；屏 2 的每箱恰开一次；**面板出现的次数 ≤ 1 次每缺席**（R11）；**每个可达状态至少有一个可交互出口**（空队列也不例外，见 R7）。

> **「缺席但队列为空」会发生吗？** 会——一次 8 h 缺席若 `CHEST_INTERVAL_S = 2160` 没跨过整点边界（极短缺席，如 30 分钟），队列可能已有旧箱。**屏 2 显示队列里所有箱，不只是本次缺席产的**——因为队列不解 30 箱上限、永不扣减（11 R1）。**旧箱也是玩家的箱**，丢掉它们违反 Pillar 1。

### Interactions with Other Systems

| 系统 | 硬/软 | 本系统读/调什么 | 双向一致? |
|---|---|---|---|
| **18** offline-simulation | **硬** | `AbsenceOutcome` 全 10 字段（floor/stopReason/essenceGained/bagDelta/failedAxes/elapsedUsed/roomsDone/lossesAtStop/floorsAdvanced/overflowCount）；`null` 语义 | ✅ 18 已列本系统为下游；⚠ 缺 `axesFromLastAbsence` 标志——见 X10 |
| **17** failure-diagnosis | **硬** | **仅** `axes` / `axis` / `gap` / `unit`（不读 `notes`） | ✅ 17 第 655 行已声明 |
| **20** save-persistence | **硬** | `session.absenceSettled`（R11）、`session.autoOpenChests`（E11） | ⚠ 20 已列本系统为下游；⚠ `absenceSettled` 复位钩子缺失——见 X2 |
| **1** state-envelope | **软** | 无直接接口；`Chest` 若加字段需走它的迁移链（经 11/20） | ⚠ 间接——见 X5 / X5b |
| **11** chest-system | **硬** | `openChest(chest, chest.lootBand, floor)`；`consumeChests(chests, n)`（**不存在**）；`chests.queue` 形状 | ⚠ 见 X3 / X5 / X5b / X6 |
| **9** loot-and-auto-pickup | **硬（经 11 间接）** | `openChest` 内部的 `dropOne` 产物——**21 不直调 9** | ✅ 经 11 |
| **19** bag-cap | **硬** | `admit(bag, item)`（逐件）、溢出计数 | ✅ |
| **13** essence-and-dismantle | **硬** | `applyOverflow(essence, n, provenance)`（按事件一次） | ✅ |
| **25** vue-panels | **硬（下游）** | 本系统的 `SummaryView`（R1a）、序列事件、收尾标量 | ❌ 未设计 |

**本系统要求上游做的**：

| 义务 | 若不履行 |
|---|---|
| 18 的 `stopReason` 恒在六值内 | 第 7 个值出现时面板没有句子（E2） |
| 17 的 `gap` 带 `unit` | 「差 27」在 heal/ttk 腿上不可读（R3 / AC34） |
| 11 的 `openChest` 是纯函数、`eventId` 在累积时分配 | 开箱顺序影响产出（R5 失效） |
| 11 的 `Chest` 记 `lootBand`（产出时） | band 漂移，Pillar 6 闸门被绕过（E12 / X5） |
| 11 提供 `consumeChests(chests, n)` 写者 | 重复进入屏 2 重复开箱（R5 / X5b） |
| 20 在新缺席开始时把 `absenceSettled` 置回 `false` | 面板永不出现（R11 / X2） |
| 18 吐 `axesFromLastAbsence` 布尔 | 没打过的早晨印「✕ 未通过」（X10） |

**本系统明确不做**：不算任何值（R1）、不建议配装（R3）、不比较历史（R3）、不给物品列表（R12）、不做逐腿注脚表（那是 25）、不写存档（R10）、不做缺席过程动画（18 的 Game Feel 3）。

## Formulas

**本系统的全部「数学」只有三个公式，且都不是平衡数值——它们是时序、集合运算与收尾计数。** 所有平衡数值在上游（18 的锚点、13 的 essence、17 的 gap），本系统一个都不重算（R1）。

### F1 — 序列时长与每箱间隔

The sequence-timing formula is defined as:

```
sequenceMs(n)     = 0                                     if n = 0   # E1：不进屏 2
sequenceMs(n)     = min(n × PER_CHEST_MS, SEQUENCE_CAP_MS) if n ≥ 1
perChestMs(n)     = 0                                     if n = 0
perChestMs(n)     = floor(sequenceMs(n) / n)              if n ≥ 1
lastChestMs(n)    = sequenceMs(n) − (n − 1) × perChestMs(n)           # 末区间（见下）
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `n` | int | 0 – 30 | `chests.queue.length`（11 的 `CHEST_CAP = 30`）；**n = 0 走 E1** |
| `PER_CHEST_MS` | int | **450** | 本系统 |
| `SEQUENCE_CAP_MS` | int | **6000** | 本系统 |
| `sequenceMs` | int | 0, 或 450 – 6000 | calculated |
| `perChestMs` | int | 0, 或 200 – 450 | calculated（n ≥ 1 时） |
| `lastChestMs` | int | 0, 或 perChestMs … perChestMs+29 | calculated（末区间，**不是**「余数」） |

**Output Range:** `n = 0 → sequenceMs = perChestMs = 0`（无屏 2）；`n ≥ 1 → sequenceMs ∈ [450, 6000]`、`perChestMs ∈ [200, 450]`。

> **旧稿的三处错已修。** (1) 变量表写 `n ∈ 0–30` 而公式 `sequenceMs/n` 在 n = 0 除零——现给 n = 0 显式分支。(2) 旧不变量 `Σ perChestMs + lastChestExtraMs = sequenceMs` **按字面（n 项和）是假的**：n = 14 得 14×428 + 436 = 6028 ≠ 6000；**正确的不变量对 n−1 个区间成立**：`(n−1)×perChestMs + lastChestMs = sequenceMs`（13×428 + 436 = 6000 ✓；12×450 + 450 = 5850 ✓）。(3) 变量名 `lastChestExtraMs` 名不副实——它装的是**整个末区间**（n = 14 是 436 ms，其中「多出 perChestMs 的部分」只有 8 ms；n = 29 时多出 26 ms），故改名 `lastChestMs`。

**Example（Python 全复算 2026-12-14）：**

| n | `n × 450` | `sequenceMs` | `perChestMs` | `lastChestMs` |
|---|---|---|---|---|
| 1 | 450 | 450 | 450 | 450 |
| 7 | 3,150 | 3,150 | 450 | 450 |
| 13 | 5,850 | 5,850 | **450**（未触顶） | 450 |
| **14** | 6,300 | **6,000** | 428（触顶） | **436**（多 8） |
| 20 | 9,000 | 6,000 | 300 | 300 |
| 29 | 13,050 | 6,000 | 206 | **232**（多 26） |
| 30 | 13,500 | 6,000 | **200** | 200 |

**Invariants:** `sequenceMs ≤ SEQUENCE_CAP_MS`；`perChestMs` 对 n ∈ [1,30] 单调不增（13→14：450→428；29→30：206→200）；**`(n−1) × perChestMs + lastChestMs = sequenceMs` 恒等**（n ≥ 1）；`perChestMs(13) = PER_CHEST_MS`（**14 箱是压缩拐点**）。

> **`n = 14` 是「未触顶」与「触顶」的分界，而它的单位是**箱**不是小时**。** 8 h 缺席产 **13 箱**（28,800 / 2,160 = 13 余 720 s），落在拐点下方最后一格——每箱完整 450 ms（5,850 ms）。**压缩第一次出现是 n = 14 = 8.4 h**（14 × 2,160 s = 30,240 s），**不是旧稿说的「12 h 以上」**；**30 箱封顶在 18 h**（30 × 2,160 s = 64,800 s = 64800/3600），**不是旧稿说的「24 h 起」**（12 h 是 20 箱，早于封顶）。
>
> **`PER_CHEST_MS` 的安全上界是 461，不是 500。** 首次压缩发生在**第一个**满足 `13 × PER > 6,000` 的值：13 × 461 = 5,993（不压缩），13 × 462 = 6,006（压缩）。所以安全范围是 **300–461**，461 是「8 h 缺席仍不被压缩」的最大值。旧稿（与 registry 第 1589 行）写「500」是取了一个**早已压缩**的值。
>
> **余数补给末池的理由（改名后的精确定义）**：`6000 / 14 = 428.57`，向下取整 428，前 13 个区间共 5,564 ms，末池需补到 6,000——**末区间 436 ms**（比常区间多 8 ms）。补在末池而非摊派，是因为**至多 n−1 ms、且末池是最后被看到的那池**——多给它不超过 29 ms 没有坏处。

### F2 — 光池点亮顺序

The lighting-order formula is defined as:

```
order = queue                                  # 数组序即创建序（append-only，见下）
interval[k]  = perChestMs      for k < n−1     # 前 n−1 个区间等长
interval[n−1] = lastChestMs                    # 末区间吸收余数
revealTime[0] = 0
revealTime[i] = revealTime[i−1] + interval[i−1]
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `order` | `Chest[]` | `chests.queue` 原数组 | 11 的 `queue`：**append-only、永不扣减、截断只砍前缀**（11 R1 / E6） |
| `poolGapMs` | int | **0** | 本系统（相邻池**不重叠**，见 art bible §2.3 状态 5） |

**Output Range:** `revealTime[i]` 严格递增；**末池在 `revealTime[n−1] = (n−1) × perChestMs` 时刻点亮，保持到 `sequenceMs`**（差 `lastChestMs − perChestMs` 到末池自己点完）。

> **旧稿的「最后一个池在 `sequenceMs` 时刻点亮」是错的**——它在 `(n−1)·perChestMs` 点亮（n = 7 是 2,700，不是 3,150；n = 14 是 5,564，不是 6,000），旧稿自己的 n = 7 例子已自证。**已改。**

**Example:** `n = 7` → 池在 `450 × i` ms 点亮：0 / 450 / 900 / 1,350 / 1,800 / 2,250 / 2,700 ms；末池保持到 3,150 ms 序列结束。

**Invariants:** `revealTime` 严格单调；**数组序 = 创建序**（见下）——**没有 `createdAtSec` 这个字段**。

> **排序键不是 `createdAtSec`——那个字段不存在。** 旧稿 F2 按 `(chest.createdAtSec, chestIndex)` 排序，但系统 11 的 `Chest = { eventId, tier }`（chest-system.md:156）**根本没有 `createdAtSec`**，`chestIndex` 也不是字段。队列是 append-only（11 第 80 行「永不丢失、永不扣减」），手动乱序开箱只留**子序列**、中断只砍**前缀**——所以**数组下标本就是创建序**，那个「排序」是掩盖缺字段的空操作。**已删，改为直接用数组序**。若将来 11 给 `Chest` 加稳定的创建序键（如 `eventId` 单调递增），可显式 `sort by eventId`，与数组序等价。
>
> **「最稀有的最后」是概率成立，不是保证（OQ1）。** 系统 11 的 `tier` 在累积时由 `weightedPick` 抽定，**与创建时间无关**——严格按时间序**并不保证**最后的池最稀有。**本系统当前实现为严格时间序**（「我离开了多久」那条语义更重要），并与 OQ1 的「选项 A」一致。**art bible 的字面「最稀有的最后」待裁定，不改实现。**

### F3 — 收尾标量

The closing-scalar formula is defined as:

```
closingScalar = {
  openedCount       = 本次屏 2 成功开箱的箱数
  admittedCount     = Σ_{box} Σ_{item} admit(item).admitted
  overflowedCount   = Σ_{box} Σ_{item} admit(item).overflowed
  essenceFromChests = Σ_{box} applyOverflow(essence, overflowedInBox, provenance).essence
}
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `openedCount` | int | 0 – 30 | 本次屏 2 实际开的箱（中断则 < 队列长度） |
| `admittedCount` | int | 0 – 3·openedCount | 19 的 `admit` 逐件 |
| `overflowedCount` | int | 0 – 3·openedCount | 19 的 `admit` 逐件 |
| `essenceFromChests` | int | ≥ 0 | 13 的 `applyOverflow`（**开箱流**，与 `essenceGained` 的战斗流分开） |

**Output Range:** 四个计数均 ≥ 0；`admittedCount + overflowedCount = Σ 箱内件数`（19 F1 守恒）。
**Invariant:** **`essenceFromChests` 与 `outcome.essenceGained` 是两个独立的累加器实例**——前者是开箱溢出，后者是战斗溢出（18 的 F5）。**不合并、不比较。**

> **这一行是 R5a 的落地，也是「面板可信度」的补丁。** 旧稿没有它：屏 1 显示 `essenceGained`（战斗），屏 2 开箱把溢出记入 essence 却不显示——玩家看到钱包变了、不知道变了多少。概念 625 允许这个标量（「essence + 层数 + 失败的轴」之外的计数仍是标量，不是物品列表）。

## Dependencies

### 上游（9 个，全部已设计）

| 系统 | 硬/软 | 本系统读/调什么 | 状态 |
|---|---|---|---|
| **18** offline-simulation | **硬** | `AbsenceOutcome` 全 **10** 字段；`null` 语义 | ✅；⚠ 缺 `axesFromLastAbsence` 布尔（X10） |
| **17** failure-diagnosis | **硬** | **仅** `axes` / `axis` / `gap` / `unit`（其 F4 明令不读 `notes`） | ✅ 17 第 655 行已声明 |
| **20** save-persistence | **硬** | `session.absenceSettled`、`session.autoOpenChests` | ✅ 已设计；⚠ `absenceSettled` 复位钩子缺失（X2） |
| **1** state-envelope | **软** | 无直接接口；`Chest` 加字段需走它（经 11/20） | ⚠ 间接（X5 / X5b） |
| **11** chest-system | **硬** | `openChest(chest, chest.lootBand, floor)`；`consumeChests(chests, n)`（**不存在**）；`chests.queue` 形状 | ⚠ X3 / X5 / X5b / X6 |
| **9** loot-and-auto-pickup | **硬（经 11 间接）** | `openChest` 内部的 `dropOne`；**21 不直调 9** | ✅ |
| **19** bag-cap | **硬** | `admit(bag, item)`（逐件）、溢出计数 | ✅ |
| **13** essence-and-dismantle | **硬** | `applyOverflow(essence, n, provenance)`（按事件一次） | ✅ |
| **25** vue-panels | **硬（下游）** | `SummaryView`（R1a）、序列事件、收尾标量 | ❌ 未设计 |

### 下游（1 个，未设计）

| 系统 | 读什么 |
|---|---|
| **25** vue-panels | `SummaryView`、序列事件（逐池点亮）、收尾标量、逐腿注脚表（**不归 21**，见 17 的 F4） |

### 本系统要求上游履行的义务

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **18** | `stopReason` 恒在六值闭集 | 第七条值没有句子（E2） |
| **18** | `failedAxes` 是完整 `DiagnosisScalar`（含 `axis` 与 `unit`） | 「差 27」在 heal/ttk 腿不可读（R3 / X16） |
| **18** | 吐 `axesFromLastAbsence` 布尔（本次缺席是否零检验） | 没打过的早晨印「✕ 未通过」（X10） |
| **17** | `gap` 用 `'INFINITY'` 哨兵并带 `unit` | 显示 `Infinity` 或跨单位误读（E5 / R3） |
| **11** | `openChest` 是纯函数（`nextUint32`），`eventId` 在累积时分配 | **顺序影响产出**，R5 的前提失效（X3） |
| **11** | `Chest` 记录产出时的 `lootBand` | band 漂移，Pillar 6 的闸门被绕过（X5 / E12） |
| **11** | 提供 `consumeChests(chests, n)` 写者（取走已开箱） | 重复进入屏 2 重复开箱（X5b / E9） |
| **20** | 在新缺席开始时把 `absenceSettled` 置回 `false` | 面板永不出现（X2） |
| **1** | `Chest` 加字段时走迁移链 | 旧档的箱缺 band（经 11/20，间接） |

### 本系统承诺给上游的

| 系统 | 承诺 |
|---|---|
| **18** | 只读 `AbsenceOutcome`，**从不修改它**；`failedAxes` 为 null 时不显示诊断行 |
| **17** | 只读 `axes` / `axis` / `gap` / `unit`，**不读 `notes`**——注脚表归 25 |
| **20** | 只读 `absenceSettled` / `autoOpenChests`，**不自己造会话状态** |
| **11** | 逐箱调 `openChest` 一次，按**数组序**（旧→新），**不重排、不跳过**；调 `consumeChests` 取走已开箱 |
| **19** | 逐件调 `admit`，只读 `admitted` / `overflowed` |
| **13** | 溢出不重算，只调 `applyOverflow`（唯一写者是 13，**21 也不写**） |

## Tuning Knobs

**本系统只有四个旋钮：三个时序、一个显示依赖；没有一个是平衡数值。** 这是刻意的：一个面板若能调的东西是数值，它就开始影响游戏平衡，而 Pillar 6 的闸门必须在上游。

| 旋钮 | 值 | 安全范围 | 调大 | 调小 |
|---|---|---|---|---|
| `PER_CHEST_MS` | **450** | **300 – 461** | **462 起 8 h 缺席（13 箱）触顶**（13×462=6,006>6,000），常态缺席开始被压缩 | 低于 300 时 13 箱只用 3.9 s，「顺序」读不出来 |
| `SEQUENCE_CAP_MS` | **6000** | 4000 – 10000 | 超过 10 s 与「5–15 分钟日常回归」不成比例 | 低于 4 s 时 30 箱每箱 133 ms，等于没有序列 |
| `ACCELERATE_MULTIPLIER` | **2×** | 固定 2 | — | — |
| **`STALL_THRESHOLD`**（**显示依赖，非本系统旋钮**） | **5** | 3 – 8（系统 16） | `stalled` 句的「连续 N 次」随之变 | 同上；**21 只读它拼句，不拥有它** |

**`PER_CHEST_MS` 的安全上界是 461，不是 500。** 首次压缩发生在**第一个**满足 `13 × PER > 6,000` 的值：13 × 461 = 5,993（不压缩），13 × 462 = 6,006（压缩）。**旧稿写「500」错**——那是早已压缩的值；registry 第 1589 行同错，**应改为 300–461**。

**`STALL_THRESHOLD` 为什么在这个表里：** R4 的 `stalled` 句写「连续 {STALL_THRESHOLD} 次」，`boss-lost` 句写「第 N/{STALL_THRESHOLD} 次」。**若 16 把它调成 3，面板必须跟着说 3**——所以 21 把它作为**注入的显示值**读取，不在句子里写死「五次」。

**不动的量**：

| 量 | 值 | 为什么不是旋钮 |
|---|---|---|
| `CHEST_CAP` | 30 | 系统 11 |
| `CHEST_INTERVAL_S` | 2160 | 系统 11 |
| 面板出现次数 | 1 / 缺席 | R11，是定义不是参数 |
| 三行结构 | 3 | R2，是定义不是参数 |

## Cross-References

**X1 — 18 的 R9 已改：开箱从 18 移到 21。**（本会话，2026-12-10）

18 原写「缺席结束一次性自动开箱」，改后「只累积，开箱归 21」。**已同步 18 的 R8/UI 约束/Group F 的 AC24–26/X8/下游表。** ✅ 双向一致。

**X2 — 「本次缺席已结算」标记：已落地，但复位钩子缺失。**

`session.absenceSettled` 与 `session.autoOpenChests` **都已存在于系统 20**（save-persistence.md 的 R10，S 片 v2，迁移默认 `true`）。**旧稿称「未落地」是错的**——它们落地了。**缺的是复位**：全仓没有任何一处在新缺席开始时把 `absenceSettled` 置回 `false`（20 的 R4 只推进 `currentSessionId`），所以迁移后它恒为 `true`，面板永不出现。

**归属**：系统 20 的 R11 补「检测到新缺席 → `absenceSettled = false`」。**21 只读、只在其结束时置真，不拥有复位。**

**X3 — 系统 11 自身有两套矛盾的 RNG 模型（本会话发现）。**

| 位置 | 写法 | 顺序相关? |
|---|---|---|
| 11 R4（第 101 行） | `dropOne(rngState, lootBand, floor)` **推进 cursor** | **是** — 点击顺序改变后续所有掉落 |
| 11 F3（第 293 行） | `nextUint32(seed, CHEST, eventId, i)` **纯函数** | 否 |
| 11 R8（第 140–146 行） | 明文要求「**点击顺序无关紧要**」 | 否 |

**F3 与 R8 一致，R4 是陈旧的。** 11 的下游表（第 180 / 422 行）仍然按 R4 写 `dropOne(rngState, lootBand, floor)`。**本系统按 F3 实现**（否则 R5 的「顺序由时间决定」不成立）。**11 需删 R4 的旧签名。**

> **X4 已撤（2026-12-14）。** 旧稿说「11 的下游表未列 21」——**这是错的**。11 在第 **189 / 431 / 529** 行**都列了** 21；旧稿引的 180 / 422 行是「系统 9 上游行」，不是无 21 的下游表。**X4 删除。**

**X5 — `Chest` 未记录产出时的 `lootBand`（影响 Pillar 6）。**

11 的 `Chest = { eventId, tier }`（第 156 行）**不含 `lootBand` 或 `floor`**。而 18 的缺席可以从第 3 层（band 0）推进到第 13 层（band 2），**中途累积的箱会在缺席结束时按 band 2 开**——band 0 的时间产出 band 2 的战利品。

11 的 E3 防线原话：「宝箱内容受 `lootBand` 限制，同 band 刷箱不产生新强度」——**这条防线假设 band 在累积时固定**，而 `Chest` 没有存它。

**处置**：`Chest` 需加 `lootBand`（或 `floor`），在累积时写入。**这是本系统 E12 无法实现的原因**——本系统想用「产出时的 band」，但那个 band 没被存下来。**记为阻塞项**，归属 11；21 用 `〔BLOCKED：X5〕` 标注，不再断言可达。

**X5b — 没有「取走已开箱」的写者（本会话发现，比 X5 更早挡住实现）。**

11 的状态表有一行「玩家开箱 → 该箱移出集合」（第 169 行），但**没有函数**。`openChest` 是纯函数、只返回 `{items, rngCursor}`，**不删箱**。R5 的 `for chest of queue … openChest` 因此不缩短队列，**重复进入屏 2 会重复开同一批箱**。R6 的「截断」、E9 的「从剩余继续」都建立在这个不存在的写者上。

**处置**：11 需定义 `consumeChests(chests, openedCount) -> chests'`。**21 依赖它**；在 11 落地前，E9 的幂等不成立。**记为阻塞项**，归属 11。

> **X5 与 X5b 谁更严重？** X5b 是十行上游补充、坏了可修；**X5 是不可恢复的数据丢失、每次存档都破 Pillar 6**（band 一旦没存，无法重建）。**X5 更严重。**

**X6 — 17 的 F4 声明 21 只读 `axes` / `axis` / `gap` / `unit`，本系统照此实现。** ✅

**X7 — 「自动开箱」的语义与概念 69 的字面相反（用户裁定 2026-12-14）。**

概念第 69 行：「设自动开箱，以换取回来时更长的开箱序列」——**这句自我矛盾**。自动开箱让队列在回来前就空了，序列**消失**，不是变长。**正确语义**：关掉自动开箱 → 回来自己开 → 序列更长。11 的 R7（自动=累积时即开）、本系统 E11、20 的 `autoOpenChests`（默认真）**都按此实现**；**概念 69 逐字撤回**。

**X8 — `AbsenceOutcome` 不持久，E9 的「同一份结果」指重新跑出。**

18 不持久 `AbsenceOutcome`（18 的 R1）。玩家在屏 2 中途关闭、下次启动时，`simulate` 会**重新跑一次**（`lastSeenAt` 已更新，缺席秒数极小）——所以严格说**不是「同一份 outcome」**，而是「按剩余队列重算的一份」。**队列里未开的箱是持久的**（11 的 `chests` 片），所以 E9 的「从剩余继续」成立；但**屏 1 的层数/停法可能与上次不同**（因为缺席时长变了）。这是可接受的（E9 的优先级是「不丢箱」），但需记录。

**X9 — 启动事务与「谁触发 save()」未定（架构）。**

21 是启动路径上唯一调用写者（11/19/13）的地方。`load → 18 → 21 → save` 的归属、以及「屏 2 结束后由谁调 `save()`」，**在 `docs/architecture/` 里没有 ADR**（该目录目前只有 `tr-registry.json`）。**这是 20 的 R13 契约 + 一个待补 ADR**，不是 21 的实现细节。21 只规定「屏 2 结束必须落盘」（UX 规范同）。

**X10 — 18 需吐 `axesFromLastAbsence` 布尔（本会话发现）。**

18 的 R7a：本次缺席零检验（第 6 晚起 `stalled`）时，`failedAxes` 来自 16 持久化的 `lastFailureAxes`。**但 21 没有字段区分「本次判败」与「上次残留」**——它会在一个没打过的早晨印「✕ 未通过」。**处置**：18 在 `AbsenceOutcome` 加一个 `axesFromLastAbsence: boolean`，21 据此把句子改成「上次停在：续航 —— 差 27」。**归属**：18（`〔BLOCKED〕`）。

**X11 — 概念第 625 行（阈值 5）是本系统的验收基准。**

「缺席结算面板给出的是**标量**（essence + 层数 + 失败的轴），不是物品列表」——R2 / R12 / AC9 逐条对应。**收尾标量（R5a / F3）也在这个前提下**：它给的是计数标量，不是物品清单，符合阈值 5。

## Acceptance Criteria

**43 条可执行 AC，分 8 组；另有 4 条被移入文末「阻断标准」单列（不计入这 43 条）。**〔Unit〕是纯视图函数测试；〔UI〕需要真实渲染（截图存 `production/qa/evidence/`）；〔Integration〕需要 18 与 11 的真实实现。

> **2026-12-14 QA 修正：** 删除「搜索源码」型断言（旧 AC2/36 区分不了读与算/写）、补假时钟与间谍替身、隔离两条自我声明 NOT ASSESSED（旧 AC38/39）、删去旧 AC18（其输入不可达：`time-expired` ⟹ `failedAxes = null`）。**原文写「42 条」，重排后为 43 条可执行 + 4 条阻断标准。**

### Group A — 只读不重算（R1）

1. **GIVEN** `outcome = { floor: 13, floorsAdvanced: 2, essenceGained: 12, bagDelta: 8, failedAxes: { gap: 27, unit: 'damage' } }`（若重算，`floor` 可由 `floorsAdvanced+11` 推得别值），**WHEN** 生成 `SummaryView`，**THEN** 四个数字与输入**逐位相等**，且输出中**不含**任何「可推得的别值」（无 `11`/`15`/四舍五入后的数）。〔Unit〕
2. **GIVEN** 本系统的源码依赖图，**WHEN** 检查导入，**THEN** `present` 模块**不导入** 13/17/11 的公式模块（只导入类型）。另：给定一个 sentinel 值 `essenceGained = 12`（可被 13 的 `floor(n/200)` 重算成 0），**WHEN** 渲染，**THEN** 仍显示 12。〔Unit〕
3. **GIVEN** `essenceGained = 0`，**WHEN** 渲染屏 1，**THEN** 显示「essence 0」，**不隐藏该行**。〔Unit〕
4. **GIVEN** `bagDelta = 0`，**WHEN** 渲染屏 1，**THEN** **不显示**背包行。〔Unit〕

### Group B — 三行结构与禁令（R2 / R3 / R12）

5. **GIVEN** 任意合法输入，**WHEN** 渲染屏 1，**THEN** 带 `data-info-row` 属性的 DOM 节点 ∈ {`locate`,`output`,`diagnostic`}，**计数 ∈ {2,3}**（层数/停法/时长同属 `locate`，背包是 `output` 的子行，**不单独计数**）。文本换行**忽略**。〔UI〕
6. **GIVEN** `failedAxes = null`，**WHEN** 渲染屏 1，**THEN** 诊断行**整行不出现**，不留空白占位。〔UI〕
7. **GIVEN** 任意输入，**WHEN** 检查屏 1 的全部文本，**THEN** 不含「建议」「应该」「需要」「推荐」等指导性词。〔Unit〕
8. **GIVEN** 任意输入，**WHEN** 检查屏 1 的全部文本，**THEN** 不含「比上次」「进步」「变强」「更多」「不错」「很好」等比较/评价性词。〔Unit〕
9. **GIVEN** 任意输入，**WHEN** 检查屏 1 的全部文本，**THEN** **不含任何物品名**（不出现 `itemId` / base 名）。〔Unit〕
10. **GIVEN** 一次开箱产出 8 件物品，**WHEN** 屏 2 结束，**THEN** 界面**不出现**物品清单；屏 2 进行中只显示进度「n / N」，收尾只显示计数标量（R5a）。〔UI〕

### Group C — 停法措辞（R4）

11. **GIVEN** 六个 `stopReason` 值，**WHEN** 取各自的句子，**THEN** 六句与 R4 表中定稿**逐字相等**（不是仅两两不同——另断言两两不同）。〔Unit〕
12. **GIVEN** `stopReason = 'no-submitted-build'`，**WHEN** 渲染，**THEN** 句子明确含「还没提交」语义，**不**含「失败」二字。〔Unit〕
13. **GIVEN** `stopReason = 'stalled'`、`STALL_THRESHOLD = 5`，**WHEN** 渲染，**THEN** 句子含「卡住」且含「5 次」；**GIVEN** `STALL_THRESHOLD = 3`，**THEN** 句子含「3 次」（**不写死五次**）。〔Unit〕
14. **GIVEN** 七个（含非法）`stopReason`，**WHEN** 渲染，**THEN** 非法值显示原始字符串 + console warning，不崩溃、不显示「未知」。〔Unit〕（E2）
15. **GIVEN** `stopReason = 'boss-lost'`、`lossesAtStop = 2`、`STALL_THRESHOLD = 5`，**WHEN** 渲染，**THEN** 句为「停在 Boss 前——第 2/5 次没过。」；`lossesAtStop = 0` 时回到 `R4` 短句。〔Unit〕（18 的 UI 约束）

### Group D — 诊断（R3 / E5）

16. **GIVEN** `axes = ['heal','ttk']`、`axis = 'heal'`、`gap = 12916`、`unit = 'milli‰/s'`，**WHEN** 渲染，**THEN** 显示两条轴名，且差距印为「12.9 ‰/s」（**不是 `gap = 12916` 裸数**）。〔Unit〕
17. **GIVEN** `gap = 'INFINITY'`，**WHEN** 渲染，**THEN** 显示「打不死」或「无法击杀」，**不显示 `Infinity`**。〔Unit〕
18. **GIVEN** `failedAxes.fromLastAbsence = true`，**WHEN** 渲染，**THEN** 句子以「上次停在：」开头，**不**以「✕ 未通过」开头（X10）。〔Unit〕
19. **GIVEN** 有 `Diagnosis.notes`，**WHEN** 渲染，**THEN** 面板**不显示**任何注脚（那是 25 的表）。〔Unit〕

> **旧 AC18（「`failedAxes` 非 null 但 `stopReason = 'time-expired'`」）已删——输入不可达。** 16 的 R3「一次失败的 Boss 检验结束本次缺席」，而 18 的 AC46「`time-expired` ⟹ `failedAxes = null`」。二者不能同时成立，那条 AC 测的是不可能输入。**它原本测的「两行不互斥」已由 AC16/AC19 覆盖。**

### Group E — 序列时序（F1 / R9）

20. **GIVEN** `n = 0`，**WHEN** 计算，**THEN** `sequenceMs = 0`、`perChestMs = 0`，且**无屏 2**（E1）。〔Unit〕
21. **GIVEN** `n = 13`，**WHEN** 计算，**THEN** `sequenceMs = 5,850`、`perChestMs = 450`、`lastChestMs = 450`（未触顶）。〔Unit〕
22. **GIVEN** `n = 14`，**WHEN** 计算，**THEN** `sequenceMs = 6,000`、`perChestMs = 428`、`lastChestMs = 436`（触顶）。〔Unit〕
23. **GIVEN** `n = 30`，**WHEN** 计算，**THEN** `sequenceMs = 6,000`、`perChestMs = 200`。〔Unit〕
24. **GIVEN** 任意 `n ∈ [1,30]`，**WHEN** 计算，**THEN** `sequenceMs ≤ 6,000` 且 **`(n−1)·perChestMs + lastChestMs = sequenceMs`**（不是旧稿写到 n 项的假不变量）且 `perChestMs` 单调不增。〔Unit〕
25. **GIVEN** 8 h 缺席（13 箱）、假时钟按 450 ms/箱推进，**WHEN** 播放，**THEN** 每池间隔**恰 450 ms**，末池在 5,400 ms 点亮、5,850 ms 结束。〔Integration／假时钟〕
26. **GIVEN** `n = 13`、假时钟，**WHEN** 在序列第 4 池后点击一次，**THEN** 剩余 9 池每池间隔 **225 ms**（`perChestMs/2`），亮池数不变；点击第二次后剩余池**每帧 1 个**按序点亮。**「减半」按「剩余」措辞测，不按整体。**〔UI／假时钟〕

### Group F — 开箱（R5 / R6）

27. **GIVEN** 队列 7 箱，**WHEN** 屏 2 完成，**THEN** `openChest` 恰被调用 **7 次**，参数序列 = `queue` 的**数组序**（旧→新；无 `createdAtSec`）。**用间谍替身捕获调用序，不靠轮询。**〔Integration〕
28. **GIVEN** 队列 7 箱，**WHEN** 用间谍记录 `openChest` 的入参 `eventId`，**THEN** 序列与 `queue` 数组序一致，**不按稀有度/`tier` 重排**。〔Integration〕
29. **GIVEN** 开箱产出 3 件中 1 件 `admit` 抛异常（模拟），**WHEN** 处理，**THEN** 已 admit 的 2 件保留、该箱**不**移出队列（R6 箱内规则）、后续箱不动、**不回滚**。〔Integration〕
30. **GIVEN** 中断后再次启动，**WHEN** 显示面板，**THEN** 屏 1 重新显示，屏 2 从剩余箱继续；`absenceSettled` 仍为假（E9）。**〔BLOCKED：X5b——11 无 `consumeChests` 时本条不成立〕**〔Integration〕
31. **GIVEN** 队列为空，**WHEN** 渲染屏 1，**THEN** 按钮是「关闭」、**可点**，点击后进世界层并置 `absenceSettled`（E1 / R7）。〔UI〕
32. **GIVEN** 一次屏 2 完成，**WHEN** 检查收尾，**THEN** 显示 `openedCount / admittedCount / overflowedCount / essenceFromChests` 四个计数（F3），且 `essenceFromChests` **不**并入屏 1 的 `essenceGained`。〔Integration〕

### Group G — 显示与可达性（art bible）

33. **GIVEN** 屏 1，**WHEN** 转灰度，**THEN** (a) 每个失败轴节点含 `✕` 且带 `aria-label="未通过"`；(b) 灰度截图存入 `production/qa/evidence/`；(c) `✕` 与其背景对比度 ≥ 4.5:1（axe‑core/Chromium）。〔UI〕
34. **GIVEN** 屏 1 的每个文本元素，**WHEN** 用 axe‑core/Chromium 在 100% 缩放、16 px 基准下测**渲染后**颜色对面板背景，**THEN** 正文 ≥ 14.29:1、次级 ≥ 6.99:1、判红 ≥ 6.36:1。〔UI〕
35. **GIVEN** 屏 1（挂载淡入结束后），**WHEN** 间隔 1 s 截两张图 + 检查 `getComputedStyle` 子树，**THEN** 像素差 = 0 且无 `animation-name`/`transition`（**持续运动**为零，挂载一次性过渡允许）。〔UI〕
36. **GIVEN** 屏 2，**WHEN** 检查任意两相邻池的 `getBoundingClientRect`，**THEN** 矩形不相交。〔UI〕
37. **GIVEN** 屏 2，**WHEN** 播完，**THEN** 无粒子爆发、无屏幕抖动（连续两帧像素差只出现在光池矩形内）。〔UI〕
38. **GIVEN** 整屏转灰度，**WHEN** 检查光池半径，**THEN** 可按 **9 / 12 / 15 / 18 px** 排序（art bible §1 光池半径列，经核实正确）。〔UI〕

### Group H — 上游契约、不越权、阻塞标准（R10 / R11）

39. **GIVEN** 屏 2 对只读 `GameState` 代理运行（setter 抛），**WHEN** 播完，**THEN** 不抛、且间谍看到 `openChest`/`admit`/`applyOverflow` 被调；源码依赖图里 `present` 模块**不导入**持久化模块。〔Unit〕（R10）
40. **GIVEN** `outcome = null`，**WHEN** 启动，**THEN** 不进面板；**不显示**「走了 0 层」。〔Unit〕（E4 / OQ7）
41. **GIVEN** `failedAxes = null` 但 `stopReason = 'boss-lost'`，**WHEN** 渲染，**THEN** 不显示诊断行，console 记 error。〔Unit〕（E3）
42. **GIVEN** `stopReason = 'floor-cap'`，**WHEN** 渲染，**THEN** 显示通关句子，且按钮仍出现（队列非空时为「开箱」，否则为「关闭」）。〔Unit〕
43. **GIVEN** 一次 24 h 缺席（注入 `absenceSec = 86400`，不读墙钟），**WHEN** 渲染，**THEN** 显示 30 箱（11 的上限），**不解释**「为什么没有更多」。〔Integration〕（E7）

### 阻断标准（Blocked — 不计入交付门，直到前置满足）

> 以下 4 条**不是可执行的 AC**：它们各自依赖一个尚未落地的上游或一个未 APPROVED 的规范。**移到此处，附 owner 与退出条件**——不当作已通过的 AC（旧稿把 38/39 留在 AC 列表里自认 NOT ASSESSED，是错的）。

| # | 条件 | 退出条件 |
|---|---|---|
| **B1** | 布局、间距、字号、焦点顺序由 `design/ux/return-summary.md` 定义 | `/ux-review` 把该规范推为 **APPROVED**（当前 **In Review**，B1–B6 已修，待重跑评审） |
| **B2** | 无障碍 tier 已定义于 `design/accessibility-requirements.md`，本屏满足它 | **该文件存在**（当前不存在）且 `/ux-design accessibility` 跑过 |
| **B3** | 同一缺席不重复开箱（R11） | **X2**（20 的 `absenceSettled` 复位钩子）+ **X5b**（`consumeChests`）均落地 |
| **B4** | 200% 缩放、屏幕阅读器实测 | 真机/AT 验证（项目无此管线，见 OQ5） |

> **Status 在 B1–B4 全清前不能进 `Done`。** 这与 21 作为 MVP 唯一「先设计、后补 UX/无障碍」的 UI 系统的处境一致——是记录在案的技术债，不是遗漏。

## Open Questions

**OQ1 — art bible 说「最稀有的最后」，但按时间排序不保证这一点。（阻塞 art bible 合规）**

art bible §2.3 状态 5 的承载元素原话：「队列从左到右逐池点亮，**最稀有的最后**——玩家读到的是『我离开了多久，换来了什么顺序』」。

**矛盾**：系统 11 的 `tier` 在累积时由 `weightedPick` **随机**抽定，与时间无关。严格按时间序（数组序）时，**「最后的池最稀有」只是概率成立，不是保证**。

**三个选项**：

| 选项 | 代价 |
|---|---|
| **A. 按时间序（数组序）**（当前实现） | 违背 art bible 的字面；保住「我离开了多久」的语义 |
| **B. 按稀有度重排** | 保住 art bible；但时间顺序失真，玩家读不出「我离开了多久」 |
| **C. 混合：时间为主，同档内按稀有度升序** | 部分满足两者；实现复杂，且仍不保证最后最稀有 |

**当前选择 A**，理由是那句 art bible 的后半句（「我离开了多久」）比前半句更接近本系统的 Pillar 归属（Pillar 2，不是稀有度）。**待裁定。**

**OQ2 — 面板的措辞无法单元测试。**

AC7/8/9 只能钉住「哪些词禁止」，钉不住「读起来像不像仪器」。而成功阈值 3（≥60% 的测试者能自己说出失败的轴）**依赖的正是措辞的可读性**。

**处置**：需要一次真人可读性测试，样本 ≥ 10，任务是「读面板 10 秒后说出该改什么」。**本系统没有测试管线**——这是全项目 OQ（active.md 已记「No playtest pipeline exists」）。

**阻塞？** 阻塞阈值 3 的验证，不阻塞实现。

**OQ3 — `SEQUENCE_CAP_MS = 6000` 是推断，不是测量。**

它来自「日常回归 5–15 分钟」的比例论证（6 s ≈ 2%），**没有任何玩家数据**。真实的烦躁阈值未知。

**处置**：`PER_CHEST_MS` 与 `SEQUENCE_CAP_MS` 都是**可在不发版的情况下调整**的（纯前端常量），所以初版可以先跑，用遥测（`analytics-engineer`）找「玩家在序列中途关闭」的比例。**比例高 → 太长。**

**OQ4 — 「自动开箱」语义已裁定（2026-12-14），概念 69 需撤回。**

概念第 69 行「设自动开箱以换取更长的序列」自我矛盾。**用户裁定：自动 = 累积时即开**（见 X7 / E11）。`session.autoOpenChests` 已在系统 20 **落地**（S 片 v2，默认真）——旧稿说「若 20 不提供」不成立。**唯一悬而未决的是概念 69 的字面撤回**（game-concept.md 的编辑，属跨域，未在本修订内改）。

**OQ5 — UX 规范与无障碍：仍不完整（2026-12-11 起，2026-12-14 复核）。**

`design/ux/return-summary.md` 已写好，给出字号阶、焦点顺序、触屏尺寸、屏幕阅读器语义（`role="dialog"` + `aria-live`）。**但它 `Status: In Design`、未 APPROVED**；`design/accessibility-requirements.md` 仍**不存在**；200% 缩放未实测；屏幕阅读器未实现验证。

**所以这是「阻断标准」B1/B2/B4，不是「部分满足」。** 21 的 Done 门要求：该规范 APPROVED + 无障碍 tier 文件存在。

> **关闭路径已由本 GDD 覆盖 UX 规范**（用户裁定 2026-12-14：关闭→屏 2，见 R7）。其余布局以 UX 规范为准。**两文档的 Esc 冲突已消解**——以 GDD 为准。

**OQ6 — X5（`Chest` 未记录 `lootBand`）是本系统的阻塞项还是 11 的？**

E12 要求「用产出时的 band」，但 11 的 `Chest = { eventId, tier }` 没存 band。**本系统无法实现 E12 的正确行为，只能退化为「用当前 band」**——而那是 Pillar 6 的一个洞（band 0 的时间产出 band 2 战利品）。

**归属**：这是 11 的字段缺失，不是 21 的。**本系统记录并等待 11 修。** 在修好之前，E12 的「处置」是**规格描述而非可验证行为**。**同类还有 X5b（缺 `consumeChests` 写者），且 X5b 先挡实现。** 二者均为 11 的裁决。

**OQ7 — `outcome = null` 时是否显示「路停着」（21 vs 18 冲突）。**

18 的 UI 约束表（offline-simulation.md:770）要求「缺席未被调用（`null`）时显示『路停着』」，本系统 E4 说「不进面板」。**两者不能同时成立。** 当前按 E4（不进面板）实现；若要显示「路停着」，那是 25 在世界层的职责，不是 21 的。**待裁定，不阻塞实现。**



<!-- ========== run-progression-stall-and-band-gate.md ========== -->
## Summary

本系统是**那条路的停止规则**。它不推进时钟、不结算战斗，只回答三个问题：**还能往前吗、该停下来吗、已经到哪了。**

三件事，按发生顺序：

1. **推进上限**：一次缺席最多 3 次 Boss 检验（Pillar 2 的六行契约之一）。
2. **停滞探测**：同一个 Boss 连续 5 次失败 → **阻塞型停止**，等玩家接手。
3. **band 门**：Boss 是进下一 band 的**唯一门槛**；`level_cap` 只封 XP，不阻推进。

它拥有 `progression` 片的四个字段（`floor`、`consecutiveBossLosses`、`checksThisAbsence`、`cleared`），**且是它们唯一的写者**。线上循环和离线模拟（18）都调它——**如果各自长一个连败计数器，两条路会给出不同结果**。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions`（4）、`boss-build-check`（15）、`xp-and-levels`（7，反向义务）、`offline-simulation`（18，下游）

## Detailed Design

### Core Rules

**R1 — 唯一写者是它，字段是四个。**

```
progression = {
  floor: 1 … FLOOR_COUNT,     # 当前楼层
  consecutiveBossLosses: 0 … STALL_THRESHOLD,   # 在阈值处钳制，见 R3
  checksThisAbsence: 0 … MAX_BOSS_CHECKS_PER_ABSENCE,
  cleared: boolean,           # 打赢 Boss 15 才为 true（见 R7）
}
```

`FLOOR_COUNT = 15`（系统 4，**派生自楼层表行数**，不是独立常量）。**线上循环与离线模拟（18）都只调本系统写这四个字段**；任何地方再出现一个 `losses` 计数器都是缺陷。

> **`cleared` 是本修订新增的第四个字段。** 三个成规模字段区分不了「已到第 15 层、Boss 15 还活着、应再打」与「已打赢 Boss 15、通关」——两者都是 `{floor: 15, …}`。没有 `cleared`，`floor-cap`（通关）与「停在 15 层等 Boss」就无法区分，且一次 10 小时缺席恰好在第 15 层停住时会误报「已通关」。**信封改动记为对系统 1 的 X5（本修订新增，需系统 1 批准）。** 它取代了原先预留给 `lastBossId` 的位置——后者经证可实现无需持久化（见 OQ3）。

> **这是索引第 30 行的硬约束。** 「如果 15 或 18 各自长出一个连败计数器，在线和离线会给出不同结果」。**本系统存在的一个主要理由，就是让这两个字段只有一个写者。**

**R2 — 推进上限 `N = 3`，且它是延后型。**

```
checksThisAbsence >= MAX_BOSS_CHECKS_PER_ABSENCE   # = 3
  → 停止本次推进（stopReason = 'check-budget'），不清零，等玩家回来
```

**延后型，不是阻塞型**（用户裁定 2026-12-07）。概念文档第 150 行明说**只有 5 连败是阻塞型**；上限是「安全网」，用完就让玩家回来继续，**不是惩罚**。

> **上限只停「本次缺席」，不停「整局」。** 若它阻塞，Pillar 6 的「NOT 缺席惩罚」立刻被违反——「今天先不玩」会变成一个人为的墙。

**R3 — 一次失败的 Boss 检验结束本次缺席。**

```
recordOfflineCheck(passed = false)   # 离线；手动走 recordManualAttempt
  consecutiveBossLosses = min(consecutiveBossLosses + 1, STALL_THRESHOLD)   # 在阈值处钳制
  stopReason = (consecutiveBossLosses' >= STALL_THRESHOLD) ? 'stalled' : 'boss-lost'
  → 本次推进结束
```

> **第 5 次失败返回 `'stalled'`，不是 `'boss-lost'`（2026-12-10 复审修正）。** 旧文无条件写 `'boss-lost'`，与 F2 的优先级（`stalled` 最高，L369）、状态表 L270、AC5 直接冲突：同一事件给出两个玩家消息，而 UI 要求 2（L665）明令不得隐藏 `stalled`——旧写法恰在停滞**触发那一刻**把它藏掉。现在的契约是：**失败返回值 = 派生值 `'stalled'`（若本次失败恰好撞上阈值），否则 `'boss-lost'`**。`'boss-lost'` 仍是事件性理由（F2 不产生它），但它只在 `losses` 未达阈值时使用。

**打赢了才继续往下一层走。** 这不是额外规则，是 Pillar 5 的必然结果：**打不过说明答案错了，继续往前走只会让队伍带着错的答案撞下一面墙**。

> **这条规则有一个必须讲清的后果：一次缺席最多产生 1 次失败。** 所以 5 连败**至少横跨 5 次缺席**。见 Overview 的表。

> **钳制在阈值处（`min(·, STALL_THRESHOLD)`）。** 否则一个已在 5 连败的玩家再输一次会让 `losses` 变成 6，破坏 R1 的不变量 `[0, STALL_THRESHOLD]`；纯函数无法依赖「调用方不会再调用」这种保证。

**R4 — `consecutiveBossLosses` 按 Boss 实例计，打赢就清零。**

```
offlineWin  = recordOfflineCheck(passed = true)
manualWin   = recordManualAttempt(passed = true)
  both:  consecutiveBossLosses = 0
         floor' = (floor === FLOOR_COUNT) ? FLOOR_COUNT : floor + 1   # 前进一层
         if floor === FLOOR_COUNT → cleared = true, stopReason = 'floor-cap'
  offline only:  checksThisAbsence += 1
  manual only:   checksThisAbsence 不变
```

> **手动赢与离线赢完全对等（用户裁定 2026-12-10，2026-12-10 复审修正）。** 旧文只在 R4 写「手动赢同样清零」，**从未规定它推进 `floor` 或置 `cleared`**；按字面读，在线玩家打赢任何 Boss 后 `floor` 不动、再打同一个，15 层永远无法通关——正是 R8 L226 宣称已消除的永久软锁。现在的契约：**两个入口在「楼层前进 / `cleared` / 连败清零」上完全相同，唯一差别是 `checks` 的记账**（离线 +1，在线不变，见 R8）。`stopReason` 由当前 `floor` 派生：若 `floor` 到了 15 且赢下 Boss 15，返回 `'floor-cap'`；否则返回 `'none'`（对成功路径，F2 派生，可能因 `checks` 撞顶而为 `'check-budget'`，见下）。
>
> **成功路径的返回值 = `F2(progression')`，不是硬编码。** 赢下 Boss 10 在 `N=2` 下会使 `checks=3`，此时返回 `'check-budget'`（AC17 即测此）；赢下 Boss 15 使 `cleared=true`，F2 优先级报 `'floor-cap'`。硬编码 `'none'` 会与 AC17 冲突。

**按 Boss 实例计**（用户裁定 2026-12-07）。概念文档第 157 行写的是「同一个 Boss 连续 5 次失败」，本系统按字面实现——而**在这个状态机里「按实例」与「按楼层」是同一件事**，见下。

> **不需要 `lastBossId`，也不需要「换 Boss 清零」这条独立规则。** 三字段不变量保证 `consecutiveBossLosses > 0` 时队伍必在某个 Boss 层且正输在那一面墙上（输时 `floor` 不变，R3）；而**要换到另一个 Boss，唯一路径是先打赢当前这个**，打赢已在上面清零。所以在 MVP 里「换 Boss」永远不会发生在 `losses > 0` 的时刻。**OQ3 就此关闭：`lastBossId` 可推导，无需信封字段。** 这保留了用户的「按实例」裁定——实例键由 `floor` 本身代表。

**R5 — `StopReason` 是封闭枚举，且每个值都能显示给玩家。**

```
StopReason = 'none' | 'boss-lost' | 'check-budget' | 'floor-cap' | 'stalled'
```

| 值 | 何时 | 玩家看到 | 阻塞型？ | 谁产出 |
|---|---|---|---|---|
| `none` | 还在推进 | — | — | F2（派生） |
| `boss-lost` | 一次 Boss 检验失败 | 「停在第 N 层的 Boss 前」 | 否（回来并改答案） | R3（事件） |
| `check-budget` | 本次缺席用完 3 次检验 | 「本次推进到此为止」 | 否 | F2（派生） |
| `floor-cap` | 已打赢 Boss 15（`cleared`） | 「已通关」 | 是（终局） | F2（派生自 `cleared`） |
| `stalled` | 同一 Boss 5 连败 | 「你的答案还需要改」 | **是** | F2（派生） |

**每一个值都必须能被玩家看见。** 一个停机理由如果说不出来，玩家就分不清「卡住了」和「出 bug 了」。

> **`'time-expired'` 不在这个枚举里——它归系统 18。** 8 小时缺席走到第 13 层后因时钟耗尽而停，`stopReason` 五值枚举没有一个能表达它（`'none'` 意为「还在推进」，是谎报）。**但本系统不读时钟（AC24），一个不读时钟的纯函数不可能知道时间用完。** 因此正确的位置是**缺席的拥有者系统 18**：18 在自己每一步问 `canWalk()`，遇到 `'none'` 但时间已到时，自行产出 `'time-expired'`，并把 `{progression, stopReason | 'time-expired'}` 作为 `AbsenceOutcome` 交给系统 21。**本系统仍是纯函数、仍无时钟；21 读的是 18 的 outcome，不是本系统的 `stopReason`。** 见 R8 与 Cross-References X5。

**R6 — `level_cap` 只封 XP，不阻推进。**

```
# 旧文的 advanceable(floor, level) = floor < FLOOR_COUNT 已删除（AC29）
# 其职责并入 canWalk（含 cleared 项）——「不读 level」由签名不含 level 保证
```

> **`advanceable` 已删除（2026-12-10 复审）.** 旧文在 R6 定义 `advanceable(floor, level)` 并重复了与 F1 同款的 `< FLOOR_COUNT` 错误（且它在第 15 层也返回 false，与「Boss 是门」矛盾）。AC29 早说它「并入 `canWalk`」；此处显式删除，只留注释以免引用失效。

**Boss 是进下一 band 的唯一门槛**（用户裁定 2026-12-07）。`levelCap` 的作用完全由系统 7 的 `isCapped` 承担：撞顶后 XP 丢弃（系统 7 R4），**但推进不因等级不足而停止**。

> **为什么这条是对的，而不是放松了 Pillar 6。** `level_cap` 要封的是「**再挂一天换等级**」。既然 XP 撞顶就丢，等待**已经无法**换来等级——那么用等级去*阻止推进*就是多余的，而且会造成「打得过却不让打」这种荒谬状态。
>
> **但必须记下代价，并且这次是认真的。** 等级轴被封死后，「再挂一天」剩下的唯一收益是**装备**。旧文说「装备轴（`lootBand`，系统 4 R10）成为唯一通道，所以 `lootBand` 上限必须确实在场，它是 Pillar 6 剩下的那根支柱」。**这个说法经 2026-12-07 复审证伪：`lootBand` 只调掉落*频率*、不调形状。** 系统 9 明文（`loot-and-auto-pickup.md`）：band 1/2 的传奇 `k_max = 4`、PEN 可达 90%，**彼此完全相同**，本系统只按 band 调频率。系统 3 的预算恒定（`item-and-affix-model.md` 第 33 行，`B = 24` 不分稀有度）。所以**band 1 与 band 2 的强度天花板是平的**，band 高的唯一好处是「更频繁地抽到那个天花板」。
>
> **更正（2026-12-10 复审，引用已过期）。** 上面这句旧文写于 2026-12-07，引用的「band 0 传奇 `k_max=4`、与 band 2 同形」**已不成立**：系统 9 于 **2026-12-08** 把 band 0 的掉落表改为 `[800000, 200000]`（只出普通/稀有，`loot-and-auto-pickup.md` 第 134/141 行，D7 裁定）。因此：
> - **band 0（Boss 5 所在）已被形状封顶**——它只出普通/稀有，锐利度最高 k≤2、无 PEN 词条。Boss 5 的答案（k=1 全 HP 普通装）仍在射程内，Pillar 6 在 band 0 成立。**这不是本系统的功劳，是系统 9 的 2026-12-08 改动的功劳**，也是「形状封顶」的正确范式。
> - **band 1（Boss 10）与 band 2（Boss 15）仍未封顶**，彼此同形。band 1 是否保留 epic（11%）是系统 9 的 **OQ6**，尚未裁定——**这是 Pillar 6 决策，不是口味决策**：保留 epic 则 Boss 10 可被频率农场攻破，只出普通/稀有则与 band 0 一样安全。
> - 所以 X1 的洞**比旧文声称的窄**（不是「每个 band 都平」，而是 band 1/2 之间平），但**仍然真实**，且在 band 2 最该封的那面墙上最宽。
>
> **结论：本系统不声称封住 Pillar 6 的强度上限。** 它只负责把等级轴封住（靠系统 7 的 `isCapped`）并执行「Boss 是门」。真正的 per-band 强度上限**必须由系统 3/4/9 提供**（随 band 变化的预算、`k_max` 或 PEN 上限），否则「挂在高 band、不往前走」会以更高速率抽到与更深层同形的装备。**记为 X1 门禁（高优先），不是本文件可解的。** 本文件的「Does waiting buy strength?」答案因此是：**等级轴否、装备轴是（按频率）**，而后者需要系统 3/4/9 修。

**R7 — 终局：打赢 Boss 15 才置 `cleared`，`floor` 停在 15。**

```
recordOfflineCheck(p, passed = true)          # p.floor === FLOOR_COUNT 且 p.cleared === false
  floor stays FLOOR_COUNT
  cleared = true
  stopReason = 'floor-cap'
  → 不再推进
```

> **签名与 R8 一致（2026-12-10 复审修正）。** 旧文写 `recordOfflineCheck(passed = true, floor = FLOOR_COUNT)`——参数个数与顺序都与 R8 的 `recordOfflineCheck(progression, passed)` 冲突。现统一为收 `p`，前置条件是「已在第 15 层、Boss 15 尚未打赢」；同一转移由手动赢走 `recordManualAttempt` 时也适用（R4 已规定两者对等）。

概念文档第 159 行：「100 层之后终局态」。**MVP 的终局在第 15 层**，因为 MVP 只有 15 层。

> **关键的循环次序（本修订明确，替代旧文的歧义）。** 「到达第 15 层」≠「通关」：第 15 层**是 Boss 15 的竞技场**，Boss 15 必须被**检验**。正确次序：
> 1. 队伍在第 14 层赢 → `floor = 15`。
> 2. 到第 15 层后**先做 Boss 15 检验**（战斗 → `recordOfflineCheck`），**不是**一到 15 就报 `floor-cap`。
> 3. `passed = false` → `boss-lost`，`floor` 仍为 15，`cleared` 仍为 false；玩家回来再打。
> 4. `passed = true` → `cleared = true`，`stopReason = 'floor-cap'`。
>
> **旧文的两处相反读法（「到达 15 层即 `floor-cap`」的 AC3 / 状态表 vs「打赢 Boss 15 才 `floor-cap`」的 R7 / AC27）不能共存；本修订取后者。** 一次 10 小时缺席恰好在第 15 层停住——按旧写法会误报「已通关」且 Boss 15 从未被打；这正是 `cleared` 字段存在的理由。

> **`floor` 不得越过 `FLOOR_COUNT`。** 系统 4 的第 437 行明确：楼层超出数据表时**拒绝加载**（`UnknownFloorError`），不夹紧。本系统在写 `floor` 时就不让它越界，所以那个错误只可能来自存档迁移，而不是正常推进。

**R8 — 本系统是纯函数 + 四个字段，不含时钟。**

```
createProgressionRules(floorTable, tuning) -> {
  readonly floorCount: int              # = floorTable.length（派生，供 18/21 读取，勿硬编码 15）
  readonly bossFloors: int[]            # = 带 bossId 的楼层（派生）
  isBossFloor(floor)   -> boolean
  walkStep(progression) -> progression'  # 非 Boss 层且未通关时 floor+1；否则原样返回
  recordOfflineCheck(progression, passed) -> { progression', stopReason }   # 离线，checks = min(checks+1, N)
  recordManualAttempt(progression, passed) -> { progression', stopReason }  # 在线，checks 不变
  canWalk(progression)   -> boolean    # 离线自动推进是否继续（受 stalled 约束）
  maySubmit(progression) -> boolean    # 玩家是否可手动提交（stalled 不阻止，只封离线；非 Boss 层不得提交）
  resetAbsence(progression) -> progression'   # checksThisAbsence = 0
  stopReason(progression) -> StopReason       # 派生：stalled / floor-cap / check-budget / none
}

tuning = {
  maxBossChecksPerAbsence: 3,   # 默认 3，安全 2–4
  stallThreshold: 5,            # 默认 5，安全 3–8
}
```

> **`walkStep` 是 2026-12-10 复审补上的第七个函数。** 旧文的状态机（L248「留在非 Boss 层时 `floor+1`」、L266「走过非 Boss 层 → +1」）只把楼层推进写成**散文**，六个 API 函数没有一个做它。于是系统 18 只有两条路：自己写 `p.floor += 1`（违反 R1「唯一写者」L106，且 AC26 的白名单原本看不见 `floor`），或凭空发明一个未命名的函数。**`walkStep` 补上这个原语**，并进入 R1 的写者清单与 AC26 的白名单。它只在 `!isBossFloor(floor) && floor < floorCount && !cleared` 时 +1，其余原样返回——Boss 层的下一步永远是 `recordOfflineCheck`/`recordManualAttempt`，不是走。
>
> **`tuning` 必须注入（2026-12-10 复审补上）。** 旧签名 `createProgressionRules(floorTable)` 只收楼层表，`STALL_THRESHOLD` / `MAX_BOSS_CHECKS_PER_ABSENCE` 却是模块常量——AC17（`N=2`）与 AC18（100 层）无法在不改源码的前提下测，且违反「数值数据驱动、绝不硬编码」。两者从 `data/config.json`（现有 `{value,min,max,step}` 形状）读入。**`checks` 在 `recordOfflineCheck` 内钳制到 `N`（`min(checks+1, N)`）**，与 `losses` 的钳制（R3 L127）对称——R3 L136 的论证「纯函数不能依赖调用方不再调用」同样适用于 `checks`。

| 禁止 | 理由 |
|---|---|
| 读时钟 | 缺席由系统 18 / 20 决定，本系统只被告诉「开始了」 |
| 读 RNG | 与随机无关 |
| 写 `levels` / `equip` / `bag` | 它只拥有 `progression` 一片 |
| 自己调 `resolveBoss` | 它读结果，不跑战斗（→ 15；`BuildError` 由 18/在线提交路径捕获） |

**本系统不决定「推进多久」。** 那是系统 18 的段驱动器。本系统只在每一步问「还能不能走」。

> **为什么分成 `recordOfflineCheck` / `recordManualAttempt` 两个入口（本修订修正）。** E4 明确：在线手动提交**不消耗**缺席的检验预算（否则玩家一天只能试 3 次，那是惩罚）。旧 API 只有一个 `onBossResult(p, result)`，没有模式参数，且 AC10 无条件 `checks += 1`——结果是在线提交五次就让 `checks = 5`，破坏不变量 `checks ∈ [0, N]`。拆成两个入口后：离线 `checks = min(checks+1, N)`（钳制，见 R8），在线 `checks` 不变。**两者都走同一个「失败清零/加一」的连败逻辑**，只有 `checks` 的记账不同。

> **为什么 `canWalk` 与 `maySubmit` 是两个谓词（本修订修正）。** 旧文只有一个 `canAdvance`，同时回答「自动路能否继续」与「玩家能否提交」，于是 `stalled` 会**同时封住两者**——但「打赢才清零」的进攻手段正是提交，形成永久软锁，与「防止永久软锁的兜底」这一初衷相反。现在：**`stalled` 只封离线自动推进（`canWalk=false`），手动提交始终允许（`maySubmit=true`）**，玩家打赢即清零（R4）。这符合「NOT 缺席惩罚」anti-pillar：探测器让路停下等玩家判断，而不是把玩家关在门外。

> **为什么 `createProgressionRules(floorTable, tuning)` 而非模块级常量。** `FLOOR_COUNT` 与 Boss 层位置来自系统 4 的楼层表，不是写死的 15——否则 AC18（Alpha 100 层）无法在不打补丁的情况下测试，也不符「配置值从数据文件读、绝不硬编码」。**`STALL_THRESHOLD` 与 `MAX_BOSS_CHECKS_PER_ABSENCE` 走同一条注入路径（2026-12-10 复审补上）**：旧签名只收楼层表，AC17 的 `N=2` 无法构建。两者从 `data/config.json` 读，与 `floorTable` 一起作为构造参数传入后，「纯函数」才在字面上成立，且测试可在不动源码下换旋钮。

### States and Transitions

**本系统拥有的「状态」就是 `progression` 四个字段。** `stopReason` 是输出，不是持久字段之一（它由 `progression` 与当前层推导）。

```
canWalk(p) = p.floor <= FLOOR_COUNT
         and p.consecutiveBossLosses < STALL_THRESHOLD      # 5
         and p.checksThisAbsence < MAX_BOSS_CHECKS_PER_ABSENCE # 3
         and not p.cleared

maySubmit(p) = not p.cleared            # stalled 不阻止手动提交；通关才阻止
              and isBossFloor(p.floor) and not isBossCleared(p.floor)
```

> **`isBossFloor(p.floor)` 是 2026-12-10 复审补上的前置条件。** 旧文只写 `not p.cleared`，于是新档在第 1 层「可以提交 Boss 检验」——本系统不该允许非 Boss 层的提交，却把这条门禁甩给了 UI。现要求调用方（或 `maySubmit` 自身）检查当前层是 Boss 层。`isBossCleared(floor)` 在 `cleared` 为真或该 Boss 已被打赢（`floor` 已越过它）时为真——MVP 里因「打赢即前进」，等价于 `!cleared`，但写明可让 Alpha 的多 Boss 语义不靠推断。

**状态机**（以一次缺席为单位）：

```
[absence start] → resetAbsence()  → checksThisAbsence = 0
      ↓
   walk floors → 每步 canWalk()；非 Boss 层则 walkStep() → floor+1
      ↓
   到达 Boss 层（5/10/15）→ 先做 Boss 检验（不是一到就报 floor-cap）
      ├─ passed=true  → losses=0, checks+=1
      │                 if floor=15 then cleared=true, floor-cap
      │                 else floor+1, continue
      ├─ passed=false → losses=min(losses+1,5), checks=min(checks+1,N)
      │                 → stopReason = (losses'>=5 ? 'stalled' : 'boss-lost'), END absence
      ↓
   losses>=5 → stalled, 停离线自动推进（BLOCK 手动提交？否——maySubmit 仍真）
      ↓
   checksThisAbsence >= N → check-budget, END absence
      ↓
   时间耗尽（由系统 18 判定）→ time-expired（18 的 outcome，非本系统枚举）
```

| 触发 | `floor` | `losses` | `checks` | `cleared` | `stopReason` | 阻塞？ |
|---|---|---|---|---|---|---|
| 缺席开始 | 不变 | 不变 | **0** | 不变 | `none` | 否 |
| 走过非 Boss 层（`walkStep`） | **+1** | 不变 | 不变 | 不变 | `none` | 否 |
| Boss 赢（<15） | +1 | **0** | +1 | 不变 | `none`（或 `check-budget`，若 `checks` 撞顶，见 AC17） | 否 |
| Boss 15 赢 | 15 | **0** | +1 | **true** | `floor-cap` | 是（终局） |
| Boss 输（未达阈值） | 不变 | **+1**（钳制 ≤5） | +1 | 不变 | `boss-lost` | 否 |
| 输到第 5 次 | 不变 | 5 | +1 | 不变 | `stalled` | **是（只封离线）** |
| 本次缺席第 3 次检验 | 不变 | 不变 | 3 | 不变 | `check-budget` | 否 |

**不变式**：`floor` 单调不减；`consecutiveBossLosses ∈ [0, 5]`（到 5 就钳制并阻塞离线）；`checksThisAbsence ∈ [0, 3]`（`recordOfflineCheck` 内钳制，见 R8）；`cleared` 一旦为 true 永不为 false；**`cleared ⇒ floor = FLOOR_COUNT 且 losses = 0`**（迁移存档若破坏此式，F2 可能派生 `stalled` + `maySubmit=false` 的死态，系统 1 迁移须保证此式）。

### Interactions with Other Systems

**上游（3 个，本修订修正）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **4** floor-and-boss-definitions | **硬** | 楼层表行数（= `FLOOR_COUNT`）、带 `bossId` 的楼层（= `BOSS_FLOORS`）、Boss 在哪几层 | ✅ 系统 4 的下游表列了本系统 |
| **15** boss-build-check | **硬** | `BossOutcome.passed` **一个布尔** | ✅ 系统 15 的下游表列了本系统 |
| **7** xp-and-levels | **硬（反向义务）** | 不调用；依赖其 `isCapped` 真的在撞顶处丢弃 XP。本系统**不读 level、不读 levelCap**（R6） | ⚠ 系统 7 第 399 行把本系统列为 `isCapped` 的硬消费者，与本系统 R6 矛盾；见 X6 |

> **本系统不读 `levelCap`，也不读 `level`。** R6（用户裁定 2026-12-07）让 Boss 成为门、让等级成为背景；`levelCap` 的全部行为由系统 7 承担。旧文的依赖表把 `levelCap` 列为输入、把 `combat-resolution` 与 `attributes-and-derived-stats` 列为依赖，都是「系统尚未设计时按大致相关」列的，**本修订删除**。系统 4 第 25 行「系统 16 读 `levelCap`」与系统 7 第 399/534 行同样矛盾于这条裁定，记为 X6（归系统 4/7 改，不在本文件）。
>
> **`FLOOR_COUNT` / `BOSS_FLOORS` / `FLOOR_MINUTES` 都是派生量，不是上游发布的独立常量。** `FLOOR_COUNT = floorTable.length`；`BOSS_FLOORS = floors.filter(f => f.bossId != null).map(f => f.floor)`；`FLOOR_MINUTES` 是系统 10 `floorTimeSec` 在其 20 s/场锚点处的值（= 2400 s = 40.0 min），**只在设计期核算 F3 时用，运行时不存在**。见 X7。

**下游（2 个，均无 GDD）**：

| 系统 | 硬/软 | 读什么 |
|---|---|---|
| **18** offline-simulation | **硬** | `canWalk()` / `walkStep()` / `recordOfflineCheck()` / `resetAbsence()`；并把 `stopReason` 与本系统 `'time-expired'` 合成 `AbsenceOutcome` 给 21 |
| **21** return-summary-panel | **软** | 18 给的 `AbsenceOutcome`（`stopReason` 或 `'time-expired'`）、`floor` |

**本系统要求上游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 15 的 `passed` 必须是纯布尔，不带「差点过」 | 本系统无法计数 |
| 系统 4 的 `FLOOR_COUNT` 与「哪些层是 Boss」必须自洽 | R7 的终点可能不存在 |
| 系统 7 的 `isCapped` 必须真的丢 XP | R6 的「level_cap 只封 XP」就没有封住任何东西 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 18 每次缺席开头都调 `resetAbsence()` | `checksThisAbsence` 永不归零，第二次缺席立刻 `check-budget` |
| 系统 18 每层都调 `canWalk()`（离线） | 阻塞型停止被忽略，队伍带错的答案继续撞墙 |
| 系统 18 用 `walkStep()` 推进非 Boss 层，而非直接写 `p.floor` | 违反 R1「唯一写者」，且 AC26 只能看见 `progression.ts` 内的写入 |
| 系统 18 把 `'time-expired'` 与本系统的 `stopReason` 合成 `AbsenceOutcome` | 时间耗尽的晨报无法生成（报 `'none'` = 谎报） |
| 系统 18/在线路径不阻止 `maySubmit` | `stalled` 玩家永久软锁 |
| 系统 21 显示 18 的 outcome | 玩家分不清「卡住」和「出 bug」 |
| **无人**写 `progression` 四字段 | 在线与离线分叉（R1） |

**本系统明确不做**：推进时钟（→ 18）、跑战斗（→ 15）、算 XP（→ 7）、定义楼层（→ 4）、组装属性（→ 8）。

## Formulas

### F1 — 能不能继续走

The `canWalk` formula is defined as:

```
canWalk(p) = p.floor <= FLOOR_COUNT
           AND p.consecutiveBossLosses < STALL_THRESHOLD
           AND p.checksThisAbsence < MAX_BOSS_CHECKS_PER_ABSENCE
           AND NOT p.cleared
```

> **第一项是 `<=`，不是 `<`（2026-12-10 复审修正）。** 第 15 层**是 Boss 15 的竞技场**，到达 15 层不等于通关——Boss 15 仍须检验（R7）。若写 `<`，`15 < 15` 为假，离线驱动器在第 15 层前就停下、永远不做 Boss 15 检验，`cleared` 只能靠手动，**离线不可通关**；Overview 的「12 h/24 h → 通关」行（第 36–39 行）也随之不可达。写成 `<=` 后 `{floor 15, losses<5, checks<3, cleared:false} → true`，语义是「竞技场已到、还有一次检验待做」。写侧不变量 `floor ≤ FLOOR_COUNT`（R7）保证该条件在合法状态下恒真，`<=` 因此等价于删去 floor 项、仅靠 `NOT cleared`；保留它只是为了对损坏存档（`floor > 15`）仍返回 false。

**四个条件全部为真才继续。** 任一为假 → 停，并按 R5 给出理由。**`maySubmit(p) = NOT p.cleared` 是独立的第二个谓词**（手动提交只受通关阻止，不受 `stalled` 阻止，见 R8）。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `p.floor` | int | 1–15 | `progression` | 当前楼层 |
| `p.consecutiveBossLosses` | int | 0–5 | `progression` | 同一 Boss 连败（钳制于阈值） |
| `p.checksThisAbsence` | int | 0–3 | `progression` | 本次缺席已用检验 |
| `p.cleared` | boolean | — | `progression` | 已打赢 Boss 15 |
| `FLOOR_COUNT` | int | 15 | 系统 4（楼层表行数） | 楼层总数 |
| `STALL_THRESHOLD` | int | 5 | 本系统 | 连败上限 |
| `MAX_BOSS_CHECKS_PER_ABSENCE` | int | 3 | 本系统 | 缺席检验上限 |

**Output Range:** `true` / `false`。

**Example:** `{floor 10, losses 1, checks 2, cleared false}` → `10 < 15 ✅ AND 1 < 5 ✅ AND 2 < 3 ✅` → `true`。
`{floor 10, losses 1, checks 3, cleared false}` → 第三条假 → **`false`，`check-budget`**。

**Boundaries:**

| 输入 | 结果 |
|---|---|
| `floor = 14` | `true`（还能走到 15） |
| `floor = 15, cleared = false` | **`true`**（到达 Boss 15 的竞技场，须再检验） |
| `floor = 15, cleared = true` | **`false`，`floor-cap`** |
| `losses = 4` | `true`（第 5 次才停） |
| `losses = 5` | **`false`，`stalled`**（只封离线；`maySubmit` 仍 true） |
| `checks = 3` | **`false`，`check-budget`** |
| `floor = 15, cleared = true, losses = 5` | `false`；**理由优先报 `stalled`**（见 F2 的优先级） |

**Invariants:** `floor` 单调不减；`cleared` 一旦 true 永不为 false；`canWalk` 单次缺席内只会从 `true` 变 `false`（`resetAbsence` 之后才可能回头）。**注意：`canWalk` 从 `false` 变 `true` 是可能的——当玩家手动打赢（R4 清零 `losses`）后，`stalled` 解除。因此旧的「单次缺席内单调」表述已改为「除非清零否则只会变 false」。**

### F2 — 停机理由的优先级

The `stopReason` formula is defined as:

```
stopReason(p) =
  if p.consecutiveBossLosses >= STALL_THRESHOLD          → 'stalled'       # 阻塞型（只封离线），最高
  if p.cleared                                          → 'floor-cap'     # 终局
  if p.checksThisAbsence >= MAX_BOSS_CHECKS_PER_ABSENCE → 'check-budget'  # 延后型
  else                                                  → 'none'
```

**顺序是有意义的，不是任意的。**

| 优先级 | 理由 | 为什么在这个位置 |
|---|---|---|
| 1 | `stalled` | **阻塞型**。如果玩家现在必须接手，其他理由都是次要的 |
| 2 | `floor-cap` | 终局，也是阻塞型——已经通关，没有更多可走 |
| 3 | `check-budget` | **延后型**。它只说明这次缺席到此为止，不该盖过前两者 |

> **`stalled` 高于 `floor-cap` 的边界情形**：`floor 15, cleared true, losses 5`。按优先级报 `stalled`——但**这实际上不可达**：`cleared` 为真必须赢下 Boss 15，而赢会把 `losses` 清零（R4）。**记下它不可达，而不是假装需要一个特判。**

**Output Range:** `'none'` / `'check-budget'` / `'floor-cap'` / `'stalled'`（**本公式不产出 `'boss-lost'`**——它是 R3 在失败那一刻置入的事件值；`'time-expired'` 由系统 18 合成）。
注意 **`'boss-lost'` 不由本公式产生**——它由 R3 在失败那一刻直接置入，因为它是事件而不是状态。**`'time-expired'` 更不在本公式里**——它由系统 18 在其 `AbsenceOutcome` 中合成（R5 说明），因为本系统不读时钟。

**Example:** `{floor 10, cleared false, losses 5, checks 3}` → `'stalled'`（不是 `'check-budget'`）。

**Boundaries:**

| 输入 | 结果 |
|---|---|
| `{10, 0, 0, cleared false}` | `'none'` |
| `{10, 5, 3, cleared false}` | `'stalled'` |
| `{15, 0, 3, cleared true}` | `'floor-cap'` |
| `{15, 0, 3, cleared false}` | `'check-budget'`（到 15 层但 Boss 未打赢，预算耗尽） |
| `{10, 0, 3, cleared false}` | `'check-budget'` |

**Invariants:** 返回值恒在枚举内；`'none'` 当且仅当 `canWalk` 为真（除 `'boss-lost'`、`'time-expired'` 两个事件性理由）。**注意 `stalled` 为真时 `canWalk` 为假但 `maySubmit` 为真**——派生理由不区分这两个谓词。

### F3 — 一次缺席能走多深

The `absenceDepth` formula is defined as (a design check, not runtime):

```
slots            = floor(hours × 60 / FLOOR_MINUTES)          # 本次缺席能走完的整层数
clearedThrough   = min(startFloor + slots − 1, FLOOR_COUNT)   # 走完且离开的最后一层
absenceDepth     = min(clearedThrough + 1, FLOOR_COUNT)       # 到达（可能正打）的层
bossChecks       = count(f in BOSS_FLOORS where startFloor <= f <= clearedThrough)
```

> **两处 2026-12-10 复审修正（不改变任何印刷行，只修正一般式）。**
> ① **`bossChecks` 必须穿入 `startFloor`。** 旧式 `count(f <= depth)` 会把**玩家脚下已经打死的 Boss** 也算进去：从第 10 层回来、8 h → 旧式给 3，实际只有 Boss 10 与 Boss 15 两次（Boss 5 已死）；从第 13 层回来 → 旧式给 3，实际只有 Boss 15 一次。旧表全部从第 1 层起，所以掩盖了这个错误。改成 `startFloor <= f <= clearedThrough`。
> ② **到达层的 Boss 只有在时间预算真的够打它时才算。** 旧式用 `f <= depth`，而 `depth` 是「到达层」，会把站在到达层、时间已不足一层预算的 Boss 也计入：9.5 h 从第 1 层 → 走完 14 层（1–14）、到达 15，但只剩 10 min 不足一层，Boss 15 未打 → 实际 2 次，旧式给 3。改用 `clearedThrough`（`slots` 走完后离开的最后一层）计数。印刷行全是 40 min 的整数倍，故不受影响。

**这是设计期的核算，游戏里不运行。** 它的用途是回答唯一重要的问题：**`N = 3` 到底约束了什么？**

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `hours` | number | 0.5–168 | 输入 | 缺席时长 |
| `startFloor` | int | 1–15 | `progression.floor` | 缺席开始时的楼层（**旧文漏了它**：从第 10 层回来的玩家不是从第 1 层走） |
| `FLOOR_MINUTES` | number | 40.0 | 系统 10 F1（20 s/场锚点） | 每层预算（20 房 × 110 s + 10 场 × 20 s），**设计期标称值** |
| `BOSS_FLOORS` | int[] | `[5, 10, 15]` | 系统 4（带 `bossId` 的楼层） | Boss 层 |

**Output Range:** `absenceDepth ∈ [1, 15]`；`bossChecks ∈ [0, 3]`。

**Example:** 24 h 从第 1 层 → `1 + floor(24 × 60 / 40) = 37`，封顶到 15 → **第 15 层**，`bossChecks(15) = 3`（第 5、10、15 层）。

> **`FLOOR_MINUTES = 40.0` 是标称值，不是常量。** 系统 10 的 `floorTimeSec` 在 36.7–48.0 min 间随战斗时长浮动。8 h 缺席从第 1 层起在 48 min/层时只到**第 11 层**、在 36.7 min/层时到**第 14 层**——8 h 行的「13」是 40 标称值，**不稳健**。12 h 行在任何层时间下都跑完 MVP（720/48 = 15 层）。F3 的全部「层数」都是 40.0 标称下的值，标注为标称；AC 的验证列写「重算 F3」而非「字面」。
>
> **本修订里层数为何全都 +1。** `absenceDepth` 现在收 `startFloor`、返回的是**到达的层号**（`startFloor + 推进次数`）。从第 1 层起，满 8 h 推进 12 次、落在**第 13 层**——旧文报 12，把「推进了几层」和「层号」混为一谈。下表所有「层」都是到达的层号，「时间可走」是 15 层封顶前的标称深度。

**The table that matters** (all-pass, MVP 15 floors, **从第 1 层起**):

| 缺席 | 时间可走（标称） | 实际到层（N=3） | 检验 | `N=3` 生效？ | `N=2` 生效？ |
|---|---|---|---|---|---|
| 8 h | 13 | 13 | 2 | ❌（时间耗尽在第 13 层） | **✅ 停在第 11 层** |
| 12 h | 19 | 15 | 3 | ❌（跑完 MVP → `floor-cap`） | **✅ 停在第 11 层** |
| 24 h | 37 | 15 | 3 | ❌（跑完 MVP → `floor-cap`） | **✅ 停在第 11 层** |
| 72 h | 109 | 15 | 3 | ❌（跑完 MVP → `floor-cap`） | **✅ 停在第 11 层** |
| 168 h | 253 | 15 | 3 | ❌（跑完 MVP → `floor-cap`） | **✅ 停在第 11 层** |

**结论：`N = 3` 在 MVP 里永不生效；`N = 2` 在 8 h 起就生效（不等 12 h）。** 见 Overview 与 OQ1。**「实际到层」列是 N=3 下的结果；N=2 下它是第 11 层（赢下 Boss 10、预算用尽）。** 这张表两列必须分开读。**另请注意：12 h 以上，全胜缺席一整夜就跑完整个 15 层 MVP**——它是 `floor-cap` 结束，不是 `time-expired`。这正是 Pillar 2 在工作（路自己走到头），也意味着停滞只可能通过一次**结束缺席的失败**出现。

**Alpha 的形状**（100 层，Boss 每 5 层，共 20 个）：

| 缺席 | 时间可走 | 检验（未截） | `N=3` 把队伍停在哪 |
|---|---|---|---|
| 8 h | 13 | 2 | 不触发（时间耗尽，第 13 层） |
| 12 h | 19 | 3 | **触发，停在第 16 层**（打赢 Boss 15 后「先移后查」） |
| 24 h | 37 | 7 | **停在第 16 层**（7 次被截到 3） |
| 72 h | 109 → 封顶 100 | **20** | **停在第 16 层** |
| 168 h | 253 → 封顶 100 | **20** | **停在第 16 层** |

> **本修订修正了四处 Alpha 表错误。** ① 12 h 行旧文写「不触发（恰好 3）」——**错**：`>=` 让恰 3 次就触发，停在第 16 层。② 24/72/168 h 旧文写「第 15 层」——**错**：打赢 Boss 15 后 `floor` 先移到 16，再因 `checks = 3` 停下（「先移后查」，与 AC17「赢 Boss 10 停在第 11 层」同一逻辑）；Alpha 里 16 < 100，不是 `floor-cap`。③ 72 h/168 h 检验数旧文写 21/50——**错**：封顶到 100 层后 Boss 层是 5…100 共 **20** 个。④ 8 h 行旧文写「第 12 层」——**错**：带 `startFloor` 后，第 1 层 + 推进 12 次 = **第 13 层**。

**Alpha 里它立刻变成唯一的刹车。** 这就是这个数的真实归属。

**Invariants:** `bossChecks` 是有效楼层区间的单调不减函数；`N` 只有在 `bossChecks >= N` 的缺席长度下才可能被触及（`>=` 而非 `>`——Alpha 12 h 行「恰好 3 次」就会触发，见下）。**但「触及」不等于「截断一次合法转换」**：MVP 里第三次检验恰是最后一个可用检验（Boss 15），之后无检验可失，所以行为上 `N=3` 不损失任何推进（AC16）。

### F4 — 连败到停滞需要几次缺席

The `absencesToStall` formula is defined as:

```
absencesToStall = ceil(STALL_THRESHOLD / max(1, lossesPerAbsence))
lossesPerAbsence = 1        # 由 R3 固定：一次失败结束本次缺席
```

**因为 R3，`lossesPerAbsence` 恒为 1**（除非玩家中途打赢别的 Boss 清零）。所以：

```
absencesToStall = ceil(5 / 1) = 5
```

> **`lossesPerAbsence = 1` 只对离线缺席成立。** 在线玩家可以在一小时内手动输满 5 次就触发停滞（E4）。所以 `absencesToStall = 5` 是「5 次**缺席**」，在线场景下它等于「5 次手动失败、可能同一天内完成」。`ceil(STALL_THRESHOLD / max(1, lossesPerAbsence))` 里的 `max(1, ·)` 在在线路径会取到 `lossesPerAbsence > 1`，结果 **1**（一次会话内停滞）。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `STALL_THRESHOLD` | int | 5（可调 3–8） | 本系统 | 触发停滞的连败数 |
| `lossesPerAbsence` | int | 1（离线） | 由 R3 推出 | 一次缺席最多几次失败；在线可 >1 |

**Output Range:** 离线恒为 **`STALL_THRESHOLD`**（= 5 在 R3 成立时）；**安全范围内 3–8**。在线可低至 **1**（一次会话内输满）。
**Example:** 玩家每次回来都在 Boss 10 输一次，不改配装 → 第 5 次回来时 `stalled`。

**Boundaries:**

| 情况 | 结果 |
|---|---|
| 每次缺席都输 | 5 次缺席后停滞 |
| 中途打赢同一个 Boss | `losses` 清零，重新计 |
| 中途换 Boss | `losses` 清零（R4） |
| 一次缺席连输两次 | **不可能**（R3 让第一次失败就结束缺席） |

**Invariant:** 停滞**不可能**在单次缺席内触发。这不是缺陷，是 Pillar 2 的「探测器，不是长度调节器」的字面含义。

## Dependencies

**上游（3 个）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **4** floor-and-boss-definitions | **硬** | `FLOOR_COUNT`（= 楼层表行数）、`BOSS_FLOORS`（= 带 `bossId` 的楼层） | ✅ 系统 4 第 482 行已列出本系统 |
| **15** boss-build-check | **硬** | `BossOutcome.passed`（一个布尔） | ✅ 系统 15 的下游表已列本系统 |
| **7** xp-and-levels | **硬（反向义务）** | 不调用；依赖其 `isCapped` 真的丢 XP。本系统不读 level / levelCap（R6） | ✅ 系统 7 已于 2026-12-07 同步（X6 已落：不再把 16 列为 `isCapped` 消费者） |

**下游（2 个，均无 GDD）**：

| 系统 | 硬/软 | 读什么 |
|---|---|---|
| **18** offline-simulation | **硬** | `canWalk()` / `walkStep()` / `recordOfflineCheck()` / `recordManualAttempt()` / `resetAbsence()`；合成 `AbsenceOutcome`（含 `'time-expired'`）给 21 |
| **21** return-summary-panel | **软** | 18 的 `AbsenceOutcome`（`stopReason` 或 `'time-expired'`）、`floor` |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 15 的 `passed` 是纯布尔 | 本系统无法计数 |
| 系统 4 的 `FLOOR_COUNT` 与 Boss 层自洽 | R7 的终点可能不存在 |
| 系统 7 的 `isCapped` 真的丢 XP | R6 的「只封 XP」没封住任何东西 |
| **系统 3/4/9 提供 per-band 强度上限；系统 11 处理停滞窗口的宝箱累积** | 等级轴被封后，装备轴仍按频率产出同形装备 → wait 仍能变强（X1）；且停滞窗口按频率累积同 band 宝箱（OQ7） |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 18 每次缺席开头调 `resetAbsence()` | 第二次缺席立刻 `check-budget`（E3） |
| 系统 18 每层调 `canWalk()` 并用 `walkStep()` 推进（离线），不直接写 `floor` | 阻塞型停止被忽略；或违反 R1 唯一写者 |
| 系统 18 合成 `'time-expired'` outcome 给 21 | 时间耗尽的晨报无从生成 |
| 系统 18/在线路径不阻止 `maySubmit` | `stalled` 玩家永久软锁 |
| 系统 21 显示 18 的 outcome | 玩家分不清「卡住」和「出 bug」 |
| **无人**写 `progression` 四字段 | 在线与离线分叉（R1） |

**本系统明确不做**：推进时钟（→ 18）、跑战斗（→ 15）、算 XP（→ 7）、定义楼层（→ 4）、组装属性（→ 8）、**决定装备的 per-band 强度上限（→ 3/4/9，X1）**。

## Tuning Knobs

**2 个旋钮，且只有一个在 MVP 里能被观察到。**

| 旋钮 | 当前 | 来源 | 安全范围 | 调高 | 调低 |
|---|---|---|---|---|---|
| **`MAX_BOSS_CHECKS_PER_ABSENCE`** | **3** | 本系统（概念第 156 行） | **2–4** | 4 时 Alpha 的 72 h 缺席能推更远，安全网变松 | 2 时 MVP 里立刻生效（赢下 Boss 10 后预算用完）——**这是 MVP 里唯一能让它可见的值** |
| **`STALL_THRESHOLD`** | **5** | 本系统（概念第 157 行） | **3–8** | 玩家要更多次回来才被停；高于 8 时探测器形同虚设（玩家早就放弃了） | 低于 3 时长按「反复试」的正常行为会被误判 |

**不是旋钮的值**：

| 值 | 归属 | 为什么本系统不能调 |
|---|---|---|
| `FLOOR_COUNT = 15` | 系统 4 | 楼层数是范围决定 |
| `FLOOR_MINUTES = 40.0` | 系统 10 | 每层预算是系统 10 的锚点 |
| `BOSS_FLOORS = [5,10,15]` | 系统 4 | 墙的位置 |
| `levelCap = 20/30/40` | 系统 4 R8 | Pillar 6 的数值 |
| 「失败结束缺席」 | R3 | 这是 Pillar 5 的推论，不是调参 |
| 「按 Boss 实例计连败」 | R4 | 用户裁定 2026-12-07 |

**旋钮交互**：

| 配对 | 交互 |
|---|---|
| **`MAX_BOSS_CHECKS_PER_ABSENCE` ↔ MVP 的 15 层** | **这是本系统最重要的交互**：`N=3` 在 MVP 里永不生效，因为整局只有 3 次检验。要观察它，二选一：把 `N` 降到 2，或等 Alpha 的 100 层 |
| `MAX_BOSS_CHECKS_PER_ABSENCE` ↔ `STALL_THRESHOLD` | 上限越紧，每次缺席产生的失败越少。`N=3` 时一次缺席最多 1 次失败（R3），所以两者互不干扰；但若 R3 被改动（例如允许败后继续），它们会立刻互相盖过 |
| `STALL_THRESHOLD` ↔ 玩家的耐心 | 5 次尝试。离线玩家每天回来一次 ≈ 5 天；**但在线玩家可以在一小时内输满 5 次就触发**（E4），所以它其实是「5 次失败」而非「5 天」。这是个**产品决定**，不是数值决定——它是防止「永久软锁」的兜底，不是校准过的平衡值。**注意：它只封离线自动推进，手动提交永远开着，所以不会真的软锁。** |

**验证表**（改任何值后重跑 F3 / F4）：

| 配置 | 结果 | 结论 |
|---|---|---|
| `N=3`, MVP 15 层 | 永不生效 | ❌ 死规则（OQ1） |
| `N=2`, MVP 15 层，8 h 缺席 | 赢下 Boss 10 后停在**第 11 层**（预算用完） | ✅ 可观察 |
| `N=3`, Alpha 100 层，24 h 缺席 | 停在**第 16 层**（7 次检验被截到 3） | ✅ 安全网生效 |
| `STALL_THRESHOLD=5`, 每次缺席输一次 | **5 次缺席**后停滞 | ✅ 与 F4 一致 |

## Cross-References

### 本设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `floor-and-boss-definitions.md` R10 / `item-and-affix-model.md` / `loot-and-auto-pickup.md` / `chest-system.md` | **本修订证伪了旧说法。** `lootBand` 只调掉落**频率**、不调形状（band 1/2 的传奇 `k_max=4`、PEN 90%，彼此同形）；系统 3 预算恒定 `B=24`。所以**不存在**「验证 `lootBand` 就封住 Pillar 6」这件事。真正的 per-band **强度**上限（随 band 变的预算 / `k_max` / PEN 上限）必须由系统 3/4/9 提供，否则「挂在高 band 不往前走」会以更高频率抽到同形装备。**2026-12-10 更正：** band 0 已于 2026-12-08 收窄为普通/稀有（`loot-and-auto-pickup.md:134/141`），故 band 0 已封、band 1/2 未封；band 1 是否保留 epic 是 loot OQ6（Pillar 6 决策）。**且本系统 X1 的同一证明也否定了宝箱系统「同 band 宝箱不产新强度」的辩护**——停滞窗口（R3 一败结束缺席 + 不重走房间 + 宝箱照常累积）会产出同 band 装备，见 OQ7 | ⏳ **已立案**：系统 3 的 OQ8（2026-12-07，阻塞 Pillar 6），联动系统 9 的 D7/OQ6 与系统 11 的停滞窗口；待 Stage A 前裁定（见 OQ2 / OQ7） |
| **X2** | `systems-index.md` 行 16 的 `Depends On` | 列出了 `combat-resolution` 与 `attributes-and-derived-stats`，但本系统**一个都不读**。真实依赖是 4、15、7（反向义务），下游 18、21 | ✅ **已落**（2026-12-07：索引行 16 与叙述已改为 4/15/7，删 5、6） |
| **X3** | `game-concept.md` 第 156 行 | 「N = 2–3 次 Boss 检验/缺席」在 MVP 的 15 层里是死规则。**概念无需改**——它说的是 100 层。但需要在系统 16 的 GDD 里记下这个失效范围，否则 Stage A 会以为它校准过 | ✅ 本文件是记录处 |
| **X4** | `xp-and-levels.md` R4 / F3 | 本系统依赖 `isCapped` 真的丢 XP。系统 7 的 E1 已确认「撞顶后刷低层仍能获得装备，但 XP 全部丢弃」 | ✅ 系统 7 已落 |
| **X5** | `state-envelope-and-migrations.md` 第 118 行 | `progression` 片从三字段扩为**四字段**：新增 `cleared: boolean`（R1/R7）。这是 `floor-cap` 与「到 15 层但 Boss 未打赢」可区分的前提。**取代旧文预留给 `lastBossId` 的位置**（已证 `lastBossId` 可推导，见 OQ3）。需系统 1 批准 | ✅ **已落**（2026-12-07：信封片表加入 `cleared`，注明 `progression` 升 version 2、`migrate: {1: …cleared:false}`；代码实现记为信封 OQ7） |
| **X6** | `floor-and-boss-definitions.md` 第 25 行 / `xp-and-levels.md` 第 399、534 行 | 三处都把本系统描述为 `levelCap` / `isCapped` 的消费者，与 R6（不读 level、不读 levelCap）矛盾。R6 是 2026-12-07 用户裁定，**晚于且高于这三处**，须由系统 4/7 改 | ✅ **已落**（2026-12-07：系统 4（中英）与系统 7 的这三处均已按 R6 改写） |
| **X7** | `auto-explore-and-encounters.md` F1 / `floor-and-boss-definitions.md` | `FLOOR_COUNT`、`BOSS_FLOORS`、`FLOOR_MINUTES` 在本系统与注册表里被当成上游发布的独立常量，但**上游从未发布它们**：`FLOOR_COUNT` 应派生自楼层表行数，`BOSS_FLOORS` 派生自带 `bossId` 的楼层，`FLOOR_MINUTES` 是系统 10 `floorTimeSec` 在 20 s/场锚点处的值（40.0，仅在设计期核算 F3 时用）。建议在注册表登记 `FLOOR_COUNT` 与派生关系，或在系统 4/10 各加一条派生导出 | ✅ **已落**（2026-12-07：注册表新增 `FLOOR_COUNT`、`BOSS_FLOORS` 两个派生条目；`FLOOR_MINUTES` 记在 notes） |

### 本系统引用的其他文档的数值

| 文档 | 章节 / 行 | 引用的内容 |
|---|---|---|
| `game-concept.md` | 155–161 | Pillar 2 六行缺席契约（表头在第 154 行，六行在第 156–161 行） ← 整个系统 |
| `game-concept.md` | 150 | 「只有 Boss 5 连败是阻塞型」 ← R2 的延后型 |
| `game-concept.md` | 156 | 「推进上限 N = 2–3 次检验/缺席」 ← `MAX_BOSS_CHECKS_PER_ABSENCE` |
| `game-concept.md` | 157 | 「同一 Boss 5 连败」 ← R4 |
| `game-concept.md` | 159 | 「100 层之后终局态」 ← R7 |
| `game-concept.md` | 160 | 「手动/提交重试的败北计入」 ← E4 |
| `game-concept.md` | 209–226 | Pillar 6 与「NOT 缺席惩罚」 ← R2 / R6 |
| `floor-and-boss-definitions.md` | R8 / F5 | `levelCap = 20 + 10 × bandIndex` ← R6 |
| `floor-and-boss-definitions.md` | 25 | 系统 16 读 `levelCap` ← Dependencies |
| `floor-and-boss-definitions.md` | 437 | `UnknownFloorError`，不夹紧 ← E6 |
| `floor-and-boss-definitions.md` | R10 | `lootBand` ← OQ2 / X1（频率，非强度） |
| `xp-and-levels.md` | R4 / F3 / E1 | `isCapped` 丢 XP ← R6 / X4 |
| `systems-index.md` | 30 | 连败计数归 16 ← R1 |
| `systems-index.md` | 256 | `progression` 片三字段 ← R1（现实为四字段，见 X5） |
| `state-envelope-and-migrations.md` | 118 | `progression` 片 ← R1 / X5 |
| `auto-explore-and-encounters.md` | F1 / 锚点 | `floorTimeSec`（40.0 标称） ← F3 |
| `boss-build-check.md` | R5 | `passed` 纯布尔 ← Dependencies |

### 四条必须写清的澄清

**① `N = 3` 在 MVP 里是死规则。** MVP 只有 3 次检验，所以这个上限永不生效。**它属于 Alpha 的 100 层**（那里 24 h 缺席就 7 次检验，被 `N=3` 截在第 16 层）。要在 MVP 里观察它，必须用 `N = 2`（8 h 起就生效，停在第 11 层）。

**② 上限是延后型，停滞是阻塞型——但停滞只封离线。** 这是概念第 150 行的字面意思。把上限做成阻塞型会违反 Pillar 6 的「NOT 缺席惩罚」。**停滞阻塞的是离线自动推进（`canWalk`），不是手动提交（`maySubmit`）——后者让玩家能靠打赢解除停滞，避免永久软锁。**

**③ 一次失败结束一次缺席。** 所以 5 连败至少横跨 5 次缺席（离线；在线可在一小时内完成）。这是 R3 与 R4 的直接推论，不是单独规则。

**④ 在线手动提交不受 `MAX_BOSS_CHECKS_PER_ABSENCE` 约束，也不被 `stalled` 阻止。** 它只约束离线推进。在线提交走 `recordManualAttempt`（不改 `checks`），且 `maySubmit` 始终为真（除通关）。**两者不同是刻意的**——否则玩家一天只能试 3 次，那是惩罚；而被 `stalled` 锁死更是永久软锁。

## Acceptance Criteria

**下列字面值均于 2026-12-07 在 Python 中核算。** `src/game/` 目前只有 `rules.ts` 与 `save/`，尚**没有** `progression` 模块——AC 的「文件」指各测试最终落地的模块路径（建议 `src/game/rules/progression.ts`，测试 `tests/unit/run-progression/progression.test.ts`）。

### A 组 — `canWalk` / `maySubmit` 与停机理由（F1, F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `{floor 10, losses 1, checks 2, cleared false}` → `canWalk = true` | 字面 |
| **AC2** | `{floor 10, losses 1, checks 3, cleared false}` → `false`, `check-budget` | 字面（边界探针） |
| **AC3** | `{floor 15, losses 0, checks 0, cleared false}` → `canWalk = true`（**到达第 15 层不是通关，Boss 15 仍须打**） | 字面 |
| **AC4** | `{floor 10, losses 5, checks 0, cleared false}` → `canWalk = false`, `stalled`；**但 `maySubmit = true`** | 字面 |
| **AC5** | `{floor 10, losses 5, checks 3, cleared false}` → `stalled`（**优先级高于 `check-budget`**） | 字面（E7） |
| **AC6** | `{floor 14, losses 4, checks 2, cleared false}` → `true` | 边界 |
| **AC7** | 在 `floor∈[1,15]`、`losses∈[0,6]`、`checks∈[0,4]`、`cleared∈{false,true}` 上有界枚举：`stopReason(p) ∈ {'none','check-budget','floor-cap','stalled'}`（**F2 不产出 `'boss-lost'`**；事件性理由单独测，见 AC10） | 不变量（有界域） |
| **AC8** | 在 F2 的状态域内（排除 `boss-lost` 事件路径）：`stopReason(p) = 'none' ⟺ canWalk(p) = true`，双向都测 | 不变量（有界域） |

### B 组 — 计数与清零（R3, R4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC9** | **离线** Boss 赢（`recordOfflineCheck(true)`）→ `losses = 0`，`checks = min(checks+1,N)`；`floor<15` 时 `floor+1`，`floor=15` 时 `cleared=true`/`floor-cap`。**手动** Boss 赢（`recordManualAttempt(true)`）→ **完全相同**（`losses=0`、`floor+1`、15 层置 `cleared`），**唯 `checks` 不变**（R4，用户裁定 2026-12-10） | 字面 |
| **AC10** | **离线** Boss 输（`recordOfflineCheck(false)`）→ `losses = min(losses+1,5)`，`checks = min(checks+1,N)`，`stopReason = (losses'>=5 ? 'stalled' : 'boss-lost')`；**在线** `recordManualAttempt(false)` 输 → `losses` 同样 +1（钳制），**但 `checks` 不变**，`stopReason` 同样按阈值取 `'stalled'`/`'boss-lost'` | 字面（R3/R8） |
| **AC11** | `losses > 0` 时 `floor` 必为 Boss 层且 `cleared = false`；「换 Boss」在 `losses > 0` 时不可达（因换 Boss 须先赢、赢会清零）——**不变量，不测 `lastBossId`** | 结构（R4/OQ3） |
| **AC12** | `resetAbsence()` → `checksThisAbsence = 0`，其余不变 | 字面 |
| **AC13** | **（移入系统 18 集成测试）** 一次缺席的 `resetAbsence`…停止窗口内，`recordOfflineCheck(false)` 至多被调用一次；`losses` 每次缺席最多 +1 | 集成（18） |
| **AC14** | `losses` 恒在 `[0, STALL_THRESHOLD]`：`recordOfflineCheck(false)` 在 `losses = 5` 时返回不变（钳制）；对任意调用路径成立 | 不变量 |

### C 组 — 缺席深度（F3，设计期核算，**验证列 = 重算 F3**）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC15** | 从第 1 层、24 h → 深度 `min(1 + 36, 15) = 15`，`bossChecks = 3` | 重算 F3（标称 40.0） |
| **AC16** | **结构，有界域**：对所有 `h≥0`，`absenceDepth(h, startFloor) ≤ 15` ⇒ `bossChecks ≤ 3 = N` ⇒ **`N=3` 永不截断任何合法转换**（第三个检验是最后一个可用检验，之后无检验可失）。对 `floor∈[1,15]`、`losses∈[0,5]`、`checks∈[0,3]`、`cleared∈{false,true}` 穷举证明；168 h 只是样本，不是证明。**不再断言「`check-budget` 不可达」**——可达状态 `{floor 15, losses 1, checks 3, cleared false}`（赢 Boss 5 → 赢 Boss 10 → 输 Boss 15）会使 F2 返回 `'check-budget'`；该理由可作为**终局后的派生查询值**出现，但作为缺席结局总被 R3 的 `'boss-lost'`/`'stalled'` 抢先（见 AC10） | 结构（有界域穷举） |
| **AC17** | `N = 2` 时，8 h 全胜缺席**赢下 Boss 10** 后停在**第 11 层**，`stopReason = 'check-budget'`（8 h 起即生效，非 12 h） | 重算 F3 |
| **AC18** | Alpha 100 层，24 h 缺席 → 7 次可用检验被 `N=3` 截到 **第 16 层**（先移后查，赢 Boss 15 后 floor=16；16<100 故非 `floor-cap`），`checksThisAbsence = 3` | 重算 F3 |

### D 组 — 停滞（F4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC19** | 离线每次缺席输一次 → **5 次缺席**后 `stalled` | 字面 |
| **AC20** | 连输 4 → 赢 1（清零、floor 前进）→ 后续再输 → 是 **1 连败**，不是 5（真实序列，见 E8） | 字面（R4） |
| **AC21** | **（移入系统 18 集成测试）** 停滞不可能在单次缺席内触发：因 AC13（一缺席至多 1 次离线失败）且 `STALL_THRESHOLD = 5`，需 ≥5 次缺席 | 集成（18） |

### E 组 — 纯函数与切片所有权（R1, R8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC22** | 目标模块 `src/game/rules/progression.ts` 中无赋值指向 `{floor, consecutiveBossLosses, checksThisAbsence, cleared}` 之外 | 静态 review |
| **AC23** | 目标模块不引用 `levels` / `equip` / `bag` | `grep -nE 'levels|equip|bag' src/game/rules/progression.ts` 零命中（**注意：`\|` 在 POSIX ERE 里是字面竖线，必须用 `|` 才是「或」；先对含三词的样本文件验证该正则能命中，再要求零命中**） |
| **AC24** | 目标模块不调用 `Math.random` / `Date.now` | `grep -nE 'Math\.random|Date\.now' src/game/rules/progression.ts` 零命中（同样先正对照） |
| **AC25** | 目标模块不调用 `resolveBoss`（`BuildError` 由 18/在线路径捕获） | `grep -n resolveBoss src/game/rules/progression.ts` 零命中 |
| **AC26** | 全仓 `grep -rnE 'consecutiveBossLosses|checksThisAbsence' src/` 只命中 `progression.ts` 与其测试；任何其他命中须在提交正文说明。**并补：`floor` 与 `cleared` 的写入只出现在 `progression.ts`**（`grep -rnE '\.floor\s*=|\.cleared\s*=' src/` 同样白名单） | `grep` 全仓（allow-list，正对照先行） |

### F 组 — 终局与越界（R6, R7）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC27** | Boss 15 赢（离线 `recordOfflineCheck(true)` 或手动 `recordManualAttempt(true)`）→ `floor` 保持 15，`cleared = true`，`stopReason = 'floor-cap'`；`maySubmit = false` | 字面 |
| **AC28** | 对 AC7 网格中任意 `p` 及每个入口（`walkStep`、`recordOfflineCheck`、`recordManualAttempt`），结果 `floor∈[1,15]`；`recordOfflineCheck(true)` 在 15 层返回 15，在 `f<15` 返回 `f+1` | 不变量（有界域） |
| **AC29** | **（并入 `canWalk`，删除 `advanceable`）** `canWalk`/`maySubmit` 签名只含 `progression` 四字段（类型层断言，不含 `level`/`levelCap` 参数）；以一个额外携带 `level`/`levelCap` 的对象调用，任意取值给出相同结果 | 结构（并在 AC23 中体现） |
| **AC30** | **（明确不做，不计入本系统 AC）** 本系统不处理越界存档：`floor=40` 由系统 4 `UnknownFloorError` 拒绝，在系统 4 的套件测，不在此 | —（越界归系统 4） |

### 新增（本修订）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC31** | **（系统 18 集成，标 DEFERRED-18）** 每个缺席在首个 `canWalk()` 之前恰好调用一次 `resetAbsence()`；以 `checksThisAbsence = 2` 存档后，下一次缺席开始时为 0 | 集成（18） |
| **AC32** | `stalled`（`losses = 5`）时有出口：`maySubmit` 为真，一次手动赢使 `losses = 0` 且 `canWalk` 恢复为真。**注意 `f=15` 时该恢复须结合 AC27（手动赢在 15 层置 `cleared`）**，而非笼统「canWalk 恢复」——15 层清完是 `floor-cap` 不是继续走 | 字面（R4/R8） |
| **AC33** | **（系统 18 集成，标 DEFERRED-18）** 8 h 缺席从第 1 层走到第 13 层（`floorTimeSec=2400` 时；2200–2880 时为第 11–14 层，故稳定断言是「`stopReason(p)` 全程 `'none'`、`AbsenceOutcome='time-expired'`」而非具体楼层），时间用尽时 18 的 `AbsenceOutcome` 为 `'time-expired'`（不是 `'none'`，本系统枚举不扩） | 集成（18） |
| **AC34** | **（本次修订新增）** `walkStep(p)`：非 Boss 层且 `floor < floorCount` 且 `!cleared` → `floor+1`；Boss 层、第 15 层、已通关 → 原样返回。例：`{floor 4}` → `{floor 5}`；`{floor 5}` → `{floor 5}`；`{floor 15, cleared:false}` → `{floor 15}` | 字面（R8） |
| **AC35** | **（本次修订新增）** 常数注入：`createProgressionRules(floors(15), {maxBossChecksPerAbsence:2, stallThreshold:5})` 可使 AC17 的 `N=2` 行为在不动源码的情况下成立；两个旋钮从 `data/config.json` 读入，模块内无硬编码 3/5 | 字面（R8） |

### 明确不做验收的部分

| 不做 | 理由 |
|---|---|
| 楼层走多久 | 归系统 10 / 18 |
| 墙的判定 | 归系统 15 |
| XP 怎么给 | 归系统 7 |
| 摘要怎么排版 | 归系统 21 |
| `time-expired` 的产出 | 归系统 18（AC33） |
| **Pillar 6 的 per-band 强度上限** | 归系统 3/4/9（X1 / OQ2）；本系统只封等级轴 |

> **AC16 是这份 GDD 最重要的一条。** 它断言 `N = 3` 在 MVP 里**永不截断一次合法转换**（不是「永不触发」）。若实现后发现 `N=3` 真的截断了某次推进，说明有人改了 `FLOOR_COUNT`、改了 Boss 层、或让失败不结束缺席——三者都是结构性错误。**（2026-12-10 复审更正：** 旧文写「`check-budget` 永不发生」，那是过度断言——它作为派生值可达，只是从不作为缺席结局，因为 R3 先结束那次缺席。）
>
> **本 MVP 无法验证的两件事（诚实记录）**：① `check-budget` 从不作为缺席结局出现（AC16，它作为派生值可达但总被 R3 抢先）；② 停滞不可能在单次缺席内触发（AC21）。所以任何关于在线重试（OQ4）或回归节律（OQ6）的行为，在 Alpha 前都不会被 Stage A 实测到。

## Open Questions

| # | 问题 | 阻塞 | 何时可答 |
|---|---|---|---|
| **OQ1** | **`N = 3` 在 MVP 里是死规则，这个旋钮要不要改成 2？** `N=2` 会让全胜的缺席赢下 Boss 10 后停在第 11 层，可观察、可测。但概念文档写的是 2–3，`N=3` 是为 Alpha 的 100 层选的。**留着 3 意味着 Stage A 无法验证这个旋钮；改成 2 意味着 MVP 玩家会多遇到一次不必要的停下。** | 本系统唯一的 MVP 可见旋钮 | Stage A（本修订保留 N=3） |
| **OQ2** | **（重写，2026-12-07 复审证伪旧前提；2026-12-10 更新引用）** 旧文问「`lootBand` 真的封住了装备轴吗」。**答案：它封的是频率不是强度。** 系统 9 明文：band 1/2 的传奇 `k_max=4`、PEN 90%、彼此同形；系统 3 预算恒定 `B=24`。所以「验证 `lootBand` 就封住 Pillar 6」是**不可能成立的**。**2026-12-10 更正：** band 0 已于 2026-12-08 收窄为普通/稀有，故 band 0 已封；未封的是 band 1/2。真正的问题是：**band 1/2 的强度上限（随 band 变的预算 / `k_max` / PEN 上限）是什么，在哪强制？** 且「挂在高 band 不往前走」会以更高频率抽到同形装备——这是**频率也待封**的第二问；band 1 保留 epic 与否见 loot OQ6。 | Pillar 6 的全部 | **系统 3/4/9 复审（高优先，非本文件可解）** |
| **OQ3** | **（已关闭，本修订）** 旧文问 `lastBossId` 放在哪个片。**答案：不需要它。** R4 的「换 Boss 清零」在这套状态机里可推导——`losses>0` 时必在 Boss 层，换 Boss 须先赢、赢已清零（详见 R4）。本修订**不新增 `lastBossId`**；新增的是 `cleared` 字段（X5，需系统 1 批准）。 | —（已关闭） | 已答 |
| **OQ4** | **（改归 Pillar 4/5）** 在线手动提交要不要有上限？**不是 Pillar 6 的洞**：重试不增加时间换来的强度（只增加有界的败北 XP/掉落，且被 5 次连败封顶）。它是 **Pillar 4/5 的洞**——检验是确定性的（系统 15 无随机）、respec 免费，所以无限重试让玩家**穷举配装空间**而不必「判断」。应由「每个 Boss 实例的连续尝试上限」回答，而非时间成本。 | Pillar 4/5 的「判断」 | Stage A（重挂 Pillar 4/5） |
| **OQ5** | **`STALL_THRESHOLD = 5` 是产品决定还是数值决定？** 离线 ≈ 5 天，但在线可在**几分钟内**输满 5 次触发（E4）。所以它是「5 次失败」而非「5 天」，是**防永久软锁的兜底**（且不真锁，因手动始终可提交），**不可被平衡校准**。 | 是否需要另一个可测的停滞指标 | Stage A |
| **OQ6** | **（新增）回归节律是否成为天花板？** `checksThisAbsence` 按缺席计、宝箱上限也按缺席计，两者都随回归频率刷新：Alpha 里 8 h 回归从不撞 `N`、24 h 回归总被截到 3；宝箱 18 h 填满（≈40/day）vs 72 h（≈10/day）是 4× 差距。这违反概念第 217 行「天花板是判断的函数，不是回归频率的函数」。根因是预算按**缺席数**而非**时间**计。**（2026-12-10 复审补正：** `checksThisAbsence` 按缺席**重置**，但宝箱是按缺席**封顶**而非重置——两者机制不同，措辞须分开；频率效应对检验是 ~6 次/天（8–12 h） vs 1 次/天（72 h）≈ 6×，对宝箱是 ~4×。OQ6 旧文说「弱弱地成为天花板」低估了 4–6×。） | 概念第 217 行 | 系统 11/13/18 复审 |
| **OQ7** | **（新增，2026-12-10 复审）停滞窗口是否是一个必然的同 band 掉落农场？** R3（一败结束缺席）+ 不重走房间 + 宝箱照常累积，使 `stalled` 触发前的 5 次缺席产出 65–150 个宝箱（依回归频率）、最多约 225 件、约 11 件 band-2 传奇。这与 Pillar 6「刷卡层边际强度为零」直接冲突，而**本系统 X1 的同一证明**（掉落只调频率不调形状）恰好否定了宝箱系统「同 band 宝箱不产新强度」的辩护。裁决必须落到系统 3/4/9/11/13（per-band 强度上限，或停滞时暂停宝箱累积）。**本文件只登记并升级，不擅自修改宝箱累积或 `stalled` 作用域（均为用户已锁定决定）。** | Pillar 6 的全部 | 系统 3/4/9/11/13/18 复审（高优先） |

**三个不是开放问题的结论**：

- **上限是延后型（只停本次缺席）** —— 用户裁定 2026-12-07。
- **Boss 是门，等级只是背景** —— 用户裁定 2026-12-07。
- **连败按 Boss 实例计** —— 用户裁定 2026-12-07（本修订证明：本状态下按实例 = 按楼层，无需 `lastBossId`）。
- **`stalled` 只封离线，手动提交始终允许** —— 本修订（2026-12-07 复审裁定），防永久软锁。
- **`'time-expired'` 归系统 18 的 outcome，不扩本系统枚举** —— 本修订（2026-12-07 复审裁定），本系统保持无时钟。



<!-- ========== save-persistence.md ========== -->
## Summary

本系统是**存档的调用方**：它决定**什么时候存、存在哪、存失败怎么办**，以及**启动时向谁要哪些数**。系统 1 已经拥有信封的形状与迁移链（`encode`/`load` 是它的纯函数），本系统拿那些函数去碰 `localStorage`——**一个字节都不自己拼**。

它做五件事：

1. **写**：在玩家决策点调 `encode` + `setItem`，并把 `meta.savedAt` 在调用前盖好。
2. **读**：启动时 `getItem` → `load`，把 `loaded` / `fresh` / `salvaged` / `ok:false` 四种结果各走一条路。
3. **答别人的问**：`currentSessionId`（19 等它）、`lastSeenAt` 与缺席秒数（18 等它）、「本次缺席已结算」标记（21 等它）、自动开箱开关（21 读它）。
4. **兜底**：任何 `ok:false` 或 `salvaged` 都**先给导出，再给提示**——因为 Safari ITP 约 7 天删存储，而导出/导入是概念升进 MVP 的唯一保险。
5. **钳制**：把缺席秒数钳到 `MAX_ABSENCE_SEC` 再交给 18——18 只声明所需上界，钳制是调用方的责任。

**它不拥有信封**（系统 1）、不拥有会话内容的语义（19 的 `provenance`、18 的缺席推算）、不组装启动顺序（那是 `src/main.ts` 的契约）。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `state-envelope-and-migrations, counter-rng`

## Detailed Design

### Core Rules

**R1 — 本系统不拼字节，只调系统 1 的纯函数。**

```ts
save(slices: SliceMap, savedAt: int): SaveResult
load(): LoadResult
```

- **不构造** `SaveFile`：`encode` 做（系统 1 的 C-1）。
- **不解析** JSON：`load` 做（系统 1 的 C-3）。
- **不迁移**：`load` 内部跑迁移链（系统 1 的 C-3 六阶段）。
- **不校验片形状**：`parse` 做（系统 1 的 C-2）。

**本系统只做四件系统 1 不做的事**：读时钟、碰 `localStorage`、catch 异常、决定 UI 提示。

**R2 — `meta.savedAt` 在 `encode` **之前**写入，且是整数秒。**

```
save(slices, savedAt = floor(now / 1000)):
    if not Number.isInteger(savedAt) or savedAt < 0: return { ok:false, reason:'invalid-savedAt' }
    meta = { savedAt, gameBuild: BUILD_ID }
    enc  = encode(slices, meta)          # 系统 1 的纯函数
    if not enc.ok: return { ok:false, reason:enc.reason }
    try: localStorage.setItem(KEY, enc.bytes)
    catch e: return { ok:false, reason:'quota-exceeded', raw:enc.bytes }
    return { ok:true, chars: enc.bytes.length }
```

系统 1 的 `encode` 是**纯函数**（其 §Dependencies 明写「`meta.savedAt` 在 `encode` 前由 20 写入」），所以时钟只能在这里读。

**`savedAt` 必须来自 `Math.floor(Date.now()/1000)`，不能用 `Math.floor(performance.now())`**——后者是页面加载以来的毫秒，跨会话无意义。

**R3 — 写入时机：只在决策点，不在 tick 里。**

**允许写**（全部是「玩家做了一件事」）：

| 决策点 | 为什么 |
|---|---|
| 提交配装（8 的 `submit`） | Pillar 5 的核心动作，丢了最贵 |
| 换装 / 卸装（8） | 玩家判断的产物 |
| 姿态切换（14） | 同上 |
| 加点 / 洗点（12） | 同上 |
| 拆解 / 升档（13） | 消耗了不可逆资源 |
| 面板关闭（21 的屏 2 结束） | `absenceSettled` 置位必须落盘，否则重复开箱 |
| 开箱序列结束 | 背包与 essence 变了 |
| 页面隐藏（`visibilitychange` → hidden） | 最后一次机会；不含 tick |

**禁止写**：战斗 tick、房间推进、任何 60 Hz 循环内。系统 1 的 §Dependencies 原话：「`encode` + `setItem` ≤ 2 ms p99（背包满时）；**每次玩家决策最多存一次；60 Hz 循环里不保存**」。

> **同一决策内多次调用必须去重。** 一次「拆解 5 件」是一个决策、一次写，不是 5 次写。实现上由调用方合并，本系统**不内置节流**（节流会隐藏调用方的问题，且引入隐藏状态）。

**R4 — 会话标识由缺席边界推进。**

```
on boot:
    now      = floor(Date.now()/1000)
    lastSeen = session.lastSeenAt            # 0 if fresh
    absent   = (lastSeen === 0) ? 0 : max(0, now − lastSeen)

    if fresh:                    session.currentSessionId = 1
    elif absent > ABSENCE_THRESHOLD_SEC:  session.currentSessionId += 1
    # else: same session, id unchanged

    session.lastSeenAt = max(session.lastSeenAt, now)     # 见下
```

- **`absent` 用 `max(0, …)`**：系统时钟可能回拨（用户改时间、NTP 校正），负的缺席必须钳成 0，不是负的。
- **`lastSeenAt` 用 `max(旧值, now)`，不是直接赋 `now`**：时钟回拨时直接赋值会把时间戳**往里推**，于是下一次启动算出的缺席更大，且可能被当成一次真实缺席。**`lastSeenAt` 是一个 high-water mark**，不是「最近一次看到的时间」——名字保留了，语义是单调的。
- **`absent` 在交给 18 前钳到 `MAX_ABSENCE_SEC`**（R5）。
- **`fresh` 时 id = 1**，不是 0——0 保留给「无会话」（19 的 `pickedAt === undefined` 走 `carriedOver`，若 id 也是 0，`undefined == 0` 的近似就会误判，**19 已明确用 `===` 防这一点**；本系统不制造这个陷阱）。

**为什么 id 是 `+1` 而不是时间戳**：时间戳会随系统时钟跳变（用户改时间 → id 倒退 → 已经「本会话」的物品变成「跨会话」，或反过来）。**单调整数不依赖时钟。**

**R5 — 缺席秒数在交给 18 前钳制。**

```
elapsedFor18 = min(absent, MAX_ABSENCE_SEC)      # MAX_ABSENCE_SEC = 604800 (168 h)
```

18 的 F1 与 E13 明写：「钳制是 20 的责任，本系统只声明所需上界」。**`MIN` 而不是报错**——一次异常的时钟跳变不该让游戏拒绝启动。

**R6 — `setItem` 抛异常必须被 catch，且是一条独立的失败路径。**

```
catch e:
    if e.name === 'QuotaExceededError' or e.code === 22:
        return { ok:false, reason:'quota-exceeded', raw }
    return { ok:false, reason:'storage-unavailable', raw }
```

- **`raw` 是已经编码好的字节**——它**没有写进去**，但它是玩家导出时唯一能拿回的东西。
- **`storage-unavailable`** 覆盖 Safari 隐私模式（`setItem` 抛 `SecurityError`）、存储被禁用、跨源 iframe 限制。

**为什么必须分开两个 reason**：`quota-exceeded` 玩家可以删点东西再试；`storage-unavailable` 改不了，只能导出。**同一句提示会误导其中一半的人。**

**R7 — 加载的四种结果各走一条路。**

| `load()` 返回 | 本系统的动作 |
|---|---|
| `loaded` | 正常进入，无提示 |
| `fresh` | 正常进入（无档），**不提示**——「无档」与「被驱逐」不可区分（系统 1 的 C-4），提示会把首次启动吓成一次事故 |
| `salvaged` | 进入，**显示「部分数据未能读回：<lost>」+ 导出按钮** |
| `ok:false` | **不进入游戏**，显示失败原因 + 导出按钮 + 「重试」 |

**`salvaged` 必须显示 `lost` 的片名（人类可读）**，不是「存档部分损坏」。系统 1 的 C-4 原话：让 20 能说「背包读不出来，但角色是安全的」而不是笼统的「存档坏了」。

**R8 — 任何失败路径都先给导出。**

```
if load failed or salvaged:
    offer(export(raw))       # 先
    show(message)
```

**顺序不能反**：先提示后导出，玩家可能已经在读提示时关掉了页面。系统 1 的 §Dependencies 原话：「任何 `ok: false` 或 `salvaged`：先提供导出，再提示」。

**导出是**下载一段文本（`raw`）+ 一个可粘贴回来的输入框**。本系统不定义那个 UI 的细节**（R12 / UI Requirements），只保证 `raw` 被交出去。

**R9 — 存档与被驱逐后，`fresh` 是唯一的结果，且不区分。**

`getItem` 返回 `null` 时，**本系统无法知道**是首次启动还是 ITP 删了档。系统 1 的 C-4 已把这个歧义写进 `fresh` 的类型里。**本系统不做「猜」**：

- 不检查「有没有历史活跃的痕迹」（那需要另一个存储键，而那个键也会被删）。
- **不提示「你的存档可能丢失了」**——对首次启动的玩家，那是一条假警报。

> **这条是本系统最不令人满意的一条，而它不能更好。** 如果 ITP 删了档，玩家体验是「回到第 1 层」——**与第一次玩一模一样**。唯一的缓解是导出/导入（本系统保证 `raw` 能出来，但驱逐后 `raw` 也没了）。**这是平台的限制，不是设计的疏忽**（概念 388 已承认）。

**R10 — 本系统拥有 `session` 片，且它是唯一写者。**

```ts
interface SessionSlice {
  currentSessionId: int;     // ≥ 1
  lastSeenAt: int;           // 整数秒 Unix；0 = 从未存过
  absenceSettled: boolean;   // 21 的 R11 / X2
  autoOpenChests: boolean;   // 21 的 E11 / X7
}
```

**这是信封登记的第 9 个片**（系统 1 的 C-2 表列了 8 个，`session` 只有 `lastSeenAt` 一个字段——本系统加三个字段，**升片版本到 2**）。

**迁移**：`migrate: { 1: (raw) => ({ currentSessionId: 1, lastSeenAt: raw.lastSeenAt ?? 0, absenceSettled: true, autoOpenChests: true }) }`。

- `currentSessionId: 1`——旧档视为会话 1，**不是 0**。
- `absenceSettled: true`——旧档没有未结算的缺席，**否则升级后第一次启动会重复开箱**（旧档的 `chests.queue` 可能非空）。
- `autoOpenChests: true`——概念第 69 行预设默认开。

**R11 — `absenceSettled` 的置位时机是屏 2 结束，不是屏 1 结束。**

```
boot: if not session.absenceSettled: → 21 显示面板
      21 完成（屏 2 结束后）→ session.absenceSettled = true → save()
```

21 的 E9 与 R11 明写：中途关闭会丢箱，所以**标记必须在屏 2 完成后置位**。

> **这会造成一个可接受的状态**：若玩家在屏 2 中途关闭，下次启动会**再次显示同一个面板**（同一份 `AbsenceOutcome` 已经没了，但 `chests.queue` 里剩下的箱还在）。21 的 E9 已定义这个行为：屏 1 重新显示、屏 2 从剩余箱继续。**这是有意的**——「重复看到面板」比「丢掉没开的箱」好。

**R12 — 本系统不拥有导出的 UI，只拥有导出所需的字节。**

`raw` 是 `string`（已编码的 JSON）。**`download` 与 `paste` 的界面归 25**（或其前的临时 HTML）。本系统保证：**任何 `ok:false` 结果都携带 `raw`**（系统 1 的 C-4 已保证），且本系统把它原样转交。

**R13 — 启动顺序是一条契约，不是一个函数。**

**顺序**（写在这里供 `src/main.ts` 实现，**本系统不实现它**）：

```
1. load()                    → SliceMap | salvaged | fresh | fail
2. 计算 absent（R4）          → 推进 session、钳制 elapsed
3. 若 absent > ABSENCE_THRESHOLD_SEC:
     18.simulate(state, elapsedFor18)  → AbsenceOutcome
4. 若 absenceSettled 为假:
     21.present(outcome, queue, diag)
5. → 世界层
```

**第 2 步必须在第 1 步之后、第 3 步之前**：`absent` 需要 `lastSeenAt`（从存档读），而 18 需要钳制后的 `absent`。

**第 3 步的条件是 `absent > ABSENCE_THRESHOLD_SEC`**——与 R4 换会话的条件**必须是同一个数**。若两个数不同，会出现「换了会话但没跑离线」（物品按 `carriedOver` 拆，时间却没推进），或反过来。

**R14 — 存档不因「成功」而延迟。**

`save()` 返回 `{ok:true}` 后**立即**认为已落盘。**不做「延迟批量写」**——那会让「玩家点了提交就关页面」丢档，而提交是本系统最重要的决策点。

### States and Transitions

**本系统没有内存中的持久状态**，只有一次会话内的 `session` 片（它本身是存档的一部分）。

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| 启动 | `getItem` → `null` | `fresh` | `currentSessionId = 1`，`lastSeenAt = now`，**无提示** |
| 启动 | `load` → `loaded` | 正常 | 计算 `absent`，可能推进 session |
| 启动 | `load` → `salvaged` | 降级进入 | 显示 `lost` + 导出 |
| 启动 | `load` → `ok:false` | **不进入** | 导出 + 重试 |
| 决策点 | 玩家动作 | 落盘 | `encode` + `setItem` |
| 决策点 | `setItem` 抛 | 失败路径 | `quota-exceeded` / `storage-unavailable`，携带 `raw` |
| 屏 2 结束 | 21 完成 | `absenceSettled = true` | 落盘 |

**不变式**：`currentSessionId` 单调不减；`lastSeenAt` 单调不减（除系统时钟回拨被 `max(0,·)` 吸收）；**一次启动最多推进一级 `currentSessionId`**；`absent ≥ 0`。

### Interactions with Other Systems

| 系统 | 硬/软 | 本系统调/给它什么 | 双向 |
|---|---|---|---|
| **1** state-envelope-and-migrations | **硬** | 调 `encode(slices, meta)` / `load(bytes)` | ⚠ 1 已列本系统为下游，**本系统需回填反向引用**（1 的「双向一致性待办」明写） |
| **2** counter-rng | **硬** | `rng` 片经信封读写（本系统不认识字段） | ✅ |
| **19** bag-cap | **硬（下游）** | `currentSessionId` | ⚠ 19 明写等它（X2） |
| **18** offline-simulation | **硬（下游）** | `lastSeenAt`、钳制后的 `absent` | ✅ 18 的 E13 已写明钳制归 20 |
| **21** return-summary-panel | **硬（下游）** | `absenceSettled`、`autoOpenChests` | ✅ 21 的 X2 / X7 |
| **32** fastify-backend | **软** | 同一份信封契约 | ❌ 未设计 |

**本系统要求上游做的**：

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **1** | `encode` 是纯函数（不读时钟） | `savedAt` 无法在调用前盖好（R2） |
| **1** | 每个 `ok:false` 携带 `raw` | 导出路径无数据可导（R8） |
| **1** | `createRegistry` 失败可被捕获 | 启动白屏（系统 1 的 §Dependencies 要求「渲染可见诊断」） |
| **2** | `rng.cursor` 是普通整数 | 它无法进信封 |

**本系统承诺给下游的**：

| 下游 | 承诺 |
|---|---|
| **19** | `currentSessionId ∈ [1, 2³¹−1]`，单调不减，**只在缺席边界推进** |
| **18** | `elapsedFor18 ∈ [0, 604800]`，整数秒，**已钳制** |
| **21** | `absenceSettled` 在屏 2 完成后才置真；`autoOpenChests` 默认真 |
| **所有** | 任何失败路径都交出一个 `raw` 字符串 |

## Formulas

**本系统只有两个公式，都是整数边界运算。** 全部字面量已在 Python 中复算（2026-12-10）。

### F1 — 缺席时长、会话判定与钳制

The absence-resolution formula is defined as:

```
absent(lastSeen, now)  = (lastSeen == 0) ? 0 : max(0, now − lastSeen)
newSession(lastSeen, now) = (lastSeen == 0) OR (absent > ABSENCE_THRESHOLD_SEC)
elapsedFor18          = min(absent, MAX_ABSENCE_SEC)
lastSeen'             = max(lastSeen, now)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `lastSeen` | int | 0 – 2⁵³ | `session.lastSeenAt` | 整数秒 Unix；0 = 从未存过 |
| `now` | int | 0 – 2⁵³ | `floor(Date.now()/1000)` | 当前整数秒 |
| `ABSENCE_THRESHOLD_SEC` | int | **60** | 本系统 | 超过它 = 新会话 + 跑离线 |
| `MAX_ABSENCE_SEC` | int | **604800** | 系统 18（其 E13） | 交 18 前的硬上界（168 h） |
| `absent` | int | 0 – 2⁵³ | calculated | 真实缺席秒（未钳制） |
| `elapsedFor18` | int | **0 – 604800** | calculated | 交 18 的值（已钳制） |

**Output Range:** `absent ≥ 0`；`elapsedFor18 ∈ [0, 604800]`。

**Example（全部复算 2026-12-10）：**

| `lastSeen` | `now` | `absent` | `elapsedFor18` | 新会话? | `lastSeen'` |
|---|---|---|---|---|---|
| 0（fresh） | 1795000000 | 0 | 0 | **是**（id → 1） | 1795000000 |
| 1795000000 | +30 s | 30 | 30 | **否**（刷新页面） | 不变 |
| 1795000000 | +61 s | 61 | 61 | **是** | 1795000061 |
| 1795000000 | −100000 s（回拨） | **0** | 0 | **否** | **1795000000（不后退）** |
| 1795000000 | +7 d | 604800 | **604800** | 是 | 1795604800 |
| 1795000000 | +10⁹ s | 1000000000 | **604800** | 是 | 2795000000 |

**Invariants:** `elapsedFor18 ≤ MAX_ABSENCE_SEC` 恒成立；`lastSeen'` 单调不减；**`elapsedFor18 ≤ absent` 且只在 `absent > MAX_ABSENCE_SEC` 时严格小于**；时钟回拨后 `absent` 为 0 直到时钟越过 high-water mark。

> **`lastSeen'` 用 `max` 而不是直接赋值，是一个被 Python 抓到的修正。** 初稿写 `lastSeen = now`：时钟回拨 100,000 秒后再过 61 秒，`absent = (now' − 回拨后的 now) = 61 > 60` → **假装有一次一分钟的缺席**。改成 high-water mark 后，回拨期间 `absent` 恒为 0——**玩家把系统时间往回拨，什么也得不到**。这与 Pillar 6 同向：不靠时钟取巧。

> **`ABSENCE_THRESHOLD_SEC = 60` 这一个数同时回答两个问题**（换不换会话、跑不跑离线）。**它们必须是同一个数**——否则会出现「换了会话但没跑离线」（物品按 `carriedOver` 拆，时间没推进），或「跑了一天离线但所有物品都算本会话」（19 的 1.0 通道被白送）。这是 R4 与 R13 之间唯一的耦合点。

### F2 — 存档体积与写入耗时

The save-size formula is defined as:

```
saveChars = encode(slices, meta).bytes.length      # UTF-16 码元
budgetMs  = 2                                       # p99，背包满时
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `saveChars` | int | **282 – 4,421** | 系统 1 的 F2 实测 |
| `QUOTA_CHARS` | int | 5,242,880 | 系统 1 的 F2（5 MiB 码元） |
| `budgetMs` | int | 2 | 系统 1 的 §Dependencies |

**Output Range:** `saveChars ≈ 0.084%` 配额（背包满）；写入 ≤ 2 ms p99。

**Example:** `bagSize = 60` → `4,421` 码元 → 配额的 **0.084%**（系统 1 的 F2 实测值，不是估算）。

**Invariants:** `saveChars < 1% × QUOTA_CHARS` 在 `bagSize ≤ 60` 时恒成立；**本系统不重算这个公式，它引用系统 1 的 F2**。

> **本系统的配额风险不来自体积，来自同源竞争。** 0.084% 意味着一次存档几乎不可能撞配额。但 `localStorage` 是**同源共享**的——同域下另一个标签页/另一个应用（开发服务器上很常见）可能占满 5 MiB。**所以 `quota-exceeded` 是可发生的**，只是原因不是本游戏自己的数据。这解释了为什么 R6 必须真的 catch 而不是「反正不会满」。

## Dependencies

### 上游（2 个，全部已设计）

| 系统 | 硬/软 | 本系统读/调什么 | 状态 |
|---|---|---|---|
| **1** state-envelope-and-migrations | **硬** | `encode(slices, meta)` / `load(bytes)` / 片注册表 | ✅ 已实现 66 测试 |
| **2** counter-rng | **硬** | `rng` 片（经信封；本系统不认识字段） | ✅ |

### 下游（4 个）

| 系统 | 依赖性质 | 它读本系统的什么 | 状态 |
|---|---|---|---|
| **19** bag-cap | **硬** | `currentSessionId`（其 X2） | ✅ 已设计，**等它** |
| **18** offline-simulation | **硬** | `lastSeenAt`、钳制后的 `elapsedFor18` | ✅ 已设计，其 E13 指明钳制归本系统 |
| **21** return-summary-panel | **硬** | `absenceSettled`（其 X2）、`autoOpenChests`（其 X7） | ✅ 已设计，**等它** |
| **32** fastify-backend | **软** | 同一份信封契约 | ❌ Beta |

### 本系统要求上游履行的义务

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **1** | `encode` 纯函数、不读时钟 | `savedAt` 无法在调用前盖好（R2） |
| **1** | 每个 `ok:false` 携带 `raw` | 导出路径无数据（R8） |
| **1** | `createRegistry` 失败可捕获 | 启动白屏（其 §Dependencies 要求「渲染可见诊断」） |
| **1** | `CURRENT` 单调不减 | 回滚锁死全场玩家（其 C-4） |
| **2** | `cursor` 是普通整数 | 无法进信封 |

### 本系统承诺给下游的

| 下游 | 承诺 |
|---|---|
| **19** | `currentSessionId ∈ [1, 2³¹−1]`，单调不减，**只在 `absent > 60` 时推进** |
| **18** | `elapsedFor18 ∈ [0, 604800]`，整数秒，已钳制 |
| **21** | `absenceSettled` 在屏 2 完成后才置真；`autoOpenChests` 默认真 |
| **所有** | 任何失败路径都交出一个 `raw` 字符串 |

### 本系统不依赖 18 —— 这是硬约束

索引 C-3 段原文：「**20 save-persistence is ← 1, 2 — not ← 18.**」理由：让持久化依赖全项目最难的系统，既堵住导出/导入按钮（概念升进 MVP 的廉价保险），又把启动顺序藏进一个系统。

**所以 R13 的启动顺序是契约，不是函数。** 本系统**不提供** `bootstrap()`；`src/main.ts` 按 R13 的顺序调 1 / 18 / 21。

> **这是一条容易被"顺手实现"破坏的约束。** 一个 `bootstrap()` 只需 20 行，看起来完全合理——但它会让 20 的测试依赖 18，而 18 依赖 12 个系统。**测试半径会从 2 个系统变成 14 个。**

## Tuning Knobs

**本系统只有三个旋钮，且都不是平衡数值。**

| 旋钮 | 值 | 安全范围 | 调大 | 调小 |
|---|---|---|---|---|
| `ABSENCE_THRESHOLD_SEC` | **60** | 30 – 300 | 300 时「刷新一下」变成新会话并跑离线，产生大量无意义面板 | 30 时慢网络重载会被判成缺席 |
| `MAX_ABSENCE_SEC` | **604800**（168 h） | 86400 – 604800 | 一周以上无机制意义（18 的 F4 证明 11.67 h 后是死时间） | 低于 11.67 h 会截断合法的全通关缺席 |
| `STORAGE_KEY` | `'parrotknight.save.v1'` | 固定 | — | — |

**`ABSENCE_THRESHOLD_SEC` 是唯一会影响体验的一个**：它与 18 的离线判定**共用同一个数**（F1 的告诫），所以改它必须同时改 18 的 R13 条件——**它们不是一个系统的旋钮，是两个系统共用的一个常量**。

**不动的量**：

| 量 | 值 | 为什么不是旋钮 |
|---|---|---|
| `QUOTA_CHARS` | 5,242,880 | 平台常量（系统 1 的 F2） |
| `budgetMs` | 2 | 系统 1 的工程阈值 |
| 写入时机表 | R3 的 8 行 | 是定义不是参数 |
| `currentSessionId` 增量 | +1 | R4，是定义 |

## Cross-References

**X1 — 系统 1 的「双向一致性待办」要求本系统回填反向引用。**（其 §Dependencies 原话：「`20` 和 `32` 都还没有 GDD，无法在它们那边记录『被 1 依赖』。**这两条在它们的 GDD 写出来时必须补上反向引用**」）

**✅ 本 GDD 已在 §Dependencies 的上游表第一行明确记载「1 ← 被 20 依赖」。** 但 `state-envelope-and-migrations.md` 的下游表**仍写着「20 未设计」**——**需回填**，否则 `/review-all-gdds` 会报单向依赖。

**X2 — `session` 片从 1 个字段扩到 4 个，版本升到 2。**

系统 1 的 C-2 表写 `session | lastSeenAt | 20`。本系统新增三个字段：

| 字段 | 新增原因 | 消费方 |
|---|---|---|
| `currentSessionId` | 19 的 `provenance`（其 X2） | 19 |
| `absenceSettled` | 21 的重复开箱（其 X2） | 21 |
| `autoOpenChests` | 21 的 E11（其 X7） | 21 |

**需回填系统 1 的 C-2 表**，并确认迁移链：`session` v1 → v2 的 `migrate` 见本系统 R10。

**X3 — 索引 C-3 的「20 ← 1, 2 — not ← 18」在本系统落地。**

`bootstrap()` 不在本系统（R13 是契约不是函数）。**✅ 一致，无需回填。**

**X4 — 19 的 X2 由本系统关闭。**

19 说「拿不到 `currentSessionId`，在它落地前降级为全部 `carriedOver`」。**本系统 R4 提供了它**，所以 19 可以撤掉降级路径。**但 19 的 GDD 仍写着降级**——**需回填**：19 的 F4 边界表里「`currentSessionId` 不可得」那一行应标注「已由 20 提供，此降级路径保留为防御」。

**X5 — 21 的 X2 与 X7 由本系统关闭。**

`absenceSettled`（X2）与 `autoOpenChests`（X7）都在 `session` 片。**需回填 21 的 Cross-References。**

**X6 — 18 的 E13 要求钳制，本系统 R5 实现。** ✅

**X7 — 概念第 612 行的导出/导入按钮，本系统提供 `raw` 但不提供界面。**

概念把它升进 MVP（「Safari ITP 约 7 天后删 localStorage」）。**字节侧由本系统保证**（任何失败都带 `raw`），**界面侧归 25**。**MVP 阶段需要一个临时 HTML 实现**，否则这条 MVP 承诺在 Stage A 没有着陆点——**记为 OQ3。**

**X8 — 概念第 690 行的清单项「`lastSeenAt` 持久化 + 启动时调用离线函数」是本系统的验收基准。**

前半句是本系统（`session.lastSeenAt`），后半句是 R13 的契约（`src/main.ts`）。**✅ 覆盖。**

## Acceptance Criteria

**38 条，分 7 组。**〔Unit〕需要注入假的 `localStorage`（系统 1 的 F2 已写明「测试可注入小值」）；〔Integration〕需要真实系统 1；〔Manual〕需要人工确认。

### Group A — 会话标识（R4 / F1）

1. **GIVEN** 无存档，**WHEN** 首次启动，**THEN** `currentSessionId = 1`、`lastSeenAt = now`。〔Unit〕
2. **GIVEN** `lastSeenAt = T`、`currentSessionId = 5`，**WHEN** 30 秒后启动，**THEN** id 仍为 5，**不跑离线**。〔Unit〕
3. **GIVEN** 同上，**WHEN** 61 秒后启动，**THEN** id = 6 且 `elapsedFor18 = 61`。〔Unit〕
4. **GIVEN** 恰好 60 秒，**WHEN** 启动，**THEN** **不换 id、不跑离线**（`>` 而非 `≥`，E14）。〔Unit〕
5. **GIVEN** 系统时钟回拨 100,000 秒，**WHEN** 启动，**THEN** `absent = 0`、id 不变、`lastSeenAt` **不后退**。〔Unit〕（E4）
6. **GIVEN** 回拨后再过 61 秒真实时间，**WHEN** 启动，**THEN** `absent` 仍为 0（high-water mark 未越过）。〔Unit〕（F1 的告诫）
7. **GIVEN** 任意启动序列，**WHEN** 检查 `currentSessionId`，**THEN** 单调不减，且**一次启动最多 +1**。〔Unit〕

### Group B — 钳制（R5）

8. **GIVEN** 缺席 100,000 秒，**WHEN** 计算 `elapsedFor18`，**THEN** = 604,800。〔Unit〕
9. **GIVEN** 缺席 7 天（604,800），**WHEN** 计算，**THEN** = 604,800（不截断）。〔Unit〕
10. **GIVEN** 任意 `absent`，**WHEN** 计算，**THEN** `elapsedFor18 ≤ 604800` 且 `elapsedFor18 ≤ absent`。〔Unit〕

### Group C — 写入（R2 / R3 / R6 / R14）

11. **GIVEN** 一次 `save(slices, T)`，**WHEN** 检查 `meta.savedAt`，**THEN** 等于 `T`（整数秒）。〔Unit〕
12. **GIVEN** `savedAt = -1` 或 `1.5`，**WHEN** `save`，**THEN** 返回 `{ok:false, reason:'invalid-savedAt'}`。〔Unit〕
13. **GIVEN** 注入一个总是抛 `QuotaExceededError` 的 `setItem`，**WHEN** `save`，**THEN** 返回 `{ok:false, reason:'quota-exceeded', raw}`，且 **`raw` 非空**。〔Unit〕（E2）
14. **GIVEN** `setItem` 抛 `SecurityError`，**WHEN** `save`，**THEN** 返回 `reason:'storage-unavailable'`，**不是** `quota-exceeded`。〔Unit〕（R6）
15. **GIVEN** `encode` 返回 `ok:false`，**WHEN** `save`，**THEN** `setItem` **零次调用**，返回 `encode` 的 reason。〔Unit〕（E11）
16. **GIVEN** 玩家做一次「拆解 5 件」，**WHEN** 检查写入次数，**THEN** **恰 1 次** `setItem`。〔Integration〕（R3）
17. **GIVEN** 战斗 tick 运行 60 秒，**WHEN** 检查 `setItem`，**THEN** **零次调用**。〔Integration〕（R3）
18. **GIVEN** `save` 返回 `ok:true`，**WHEN** 立即读取存储，**THEN** 字节已在（无延迟批量写）。〔Unit〕（R14）

### Group D — 加载（R7 / R8 / E1 / E10）

19. **GIVEN** `load` → `loaded`，**WHEN** 渲染，**THEN** **无提示**。〔Unit〕
20. **GIVEN** `load` → `fresh`，**WHEN** 渲染，**THEN** **无提示**（不区分首次与驱逐）。〔Unit〕（R9 / E3）
21. **GIVEN** `load` → `salvaged`，**WHEN** 渲染，**THEN** 显示 `lost` 的**片名**（非「存档损坏」）+ 导出按钮。〔Unit〕（R7）
22. **GIVEN** `load` → `ok:false`，**WHEN** 渲染，**THEN** 显示 reason + 导出 + 重试，**且不进入游戏**。〔Unit〕
23. **GIVEN** 任何失败路径，**WHEN** 渲染，**THEN** 导出按钮**先于**提示文字出现（DOM 顺序）。〔UI〕（R8）
24. **GIVEN** `getItem` 抛异常，**WHEN** 启动，**THEN** 视同 `fresh`，**游戏仍启动**。〔Unit〕（E1）
25. **GIVEN** 导入一份合法存档，**WHEN** `import(bytes)` 成功，**THEN** 立即 `save()`，且下次启动读到新档。〔Integration〕（E10）
26. **GIVEN** 导入一份非法存档，**WHEN** `import(bytes)` 失败，**THEN** **现有存档未被覆盖**。〔Integration〕（E10）

### Group E — `session` 片（R10 / R11 / E7 / E8）

27. **GIVEN** 旧档 `session: {lastSeenAt: T}`，**WHEN** 加载，**THEN** 迁移为 `{currentSessionId:1, lastSeenAt:T, absenceSettled:true, autoOpenChests:true}`。〔Unit〕
28. **GIVEN** 旧档迁移后 `chests.queue` 非空，**WHEN** 启动，**THEN** **不重复开箱**（`absenceSettled` 已为真）。〔Integration〕（R10）
29. **GIVEN** `session` 片缺失，**WHEN** `make()`，**THEN** `lastSeenAt = 0`（**不是 `now`**）。〔Unit〕（E7）
30. **GIVEN** `make()` 的 `lastSeenAt = 0`，**WHEN** 计算 `absent`，**THEN** = 0，**不凭空生成缺席**。〔Unit〕
31. **GIVEN** `session.currentSessionId = 0`，**WHEN** `parse`，**THEN** 拒绝为 `slice-malformed`。〔Unit〕（E8）
32. **GIVEN** 21 完成屏 2，**WHEN** 检查 `absenceSettled`，**THEN** 为真且**已落盘**。〔Integration〕（R11）
33. **GIVEN** 屏 2 中途关闭，**WHEN** 下次启动，**THEN** `absenceSettled` 仍为假，面板重新显示。〔Integration〕（E13）

### Group F — 不越权（R1 / R13）

34. **GIVEN** 本系统源码，**WHEN** 搜索 `JSON.stringify` / `JSON.parse`，**THEN** **零处**（全部走系统 1）。〔Unit〕（R1）
35. **GIVEN** 本系统源码，**WHEN** 搜索 `bootstrap` / `main`，**THEN** 无启动组装函数。〔Unit〕（R13）
36. **GIVEN** 本系统源码，**WHEN** 检查 import，**THEN** **不 import** 系统 18 / 21。〔Unit〕（索引 C-3）
37. **GIVEN** 本系统源码，**WHEN** 搜索 `Date.now`，**THEN** 只在 `save`/启动的**入参构造**处出现，不在纯逻辑里。〔Unit〕（R2）

### Group G — 验收限制（如实记录）

38. **GIVEN** 本系统的 UI 部分，**WHEN** 检查布局、焦点顺序、屏幕阅读器语义，**THEN** 已由 `/ux-design` 复核并记录。**未复核 → NOT ASSESSED**。〔Manual〕（OQ4）

## Open Questions

**OQ1 — `ABSENCE_THRESHOLD_SEC = 60` 与 18 的离线判定共用，但是两个系统的常量。**

R4 换会话与 R13 跑离线**必须是同一个数**（F1 的告诫）。当前它写在**本系统**里，18 的 R13 条件引用它。

**风险**：若 18 的实现硬编码了 `elapsedSeconds > 0`，两个数就会分叉。**18 的 R13 需要写成「调用方给的 `absent > ABSENCE_THRESHOLD_SEC` 才进入 simulate」**，而不是自己判断。

**待办**：在 18 的 GDD 里补一句指向本系统的常量。**记为 X9。**

**OQ2 — 两个标签页会让 `currentSessionId` 交错（E6）。**

标签 A 推进到 2，标签 B 仍以为 1，B 存档覆盖 A。**当前接受**，因为「两个标签页」不是 MVP 目标场景。

**但如果概念第 612 行的导出/导入是玩家常用的手动备份方式**，多标签页操作会变常见（一个标签玩、一个标签导入）。**那时需要重新评估**——可能的解法是 `storage` 事件监听（但增加了跨标签页的隐藏状态）。

**OQ3 — MVP 阶段导出/导入没有界面着陆点（X7）。**

概念把它升进 MVP（「Safari ITP 约 7 天后删 localStorage」），但 System 25（Vue 面板）在 Stage B。**Stage A 需要一个临时 HTML 实现**，否则这条 MVP 承诺在 Stage A 无法验收。

**建议**：本系统附一个最小 HTML（一个 textarea + 两个按钮），在 Stage A 使用，Stage B 被 25 替换。**待裁定。**

**OQ4 — 本系统的 UI 部分未对 UX 规范核对（AC38 仍是 NOT ASSESSED）。**

`design/ux/return-summary.md` 已于 2026-12-11 写好，但它**不覆盖本系统**——20 的四条失败提示属于另一个界面（启动失败屏）。`design/accessibility-requirements.md` 仍不存在。

**仍需 `/ux-design boot-failure`（或并入模式库）。** 本系统的 UI 比 21 小得多（四句话 + 两个按钮），但「一个失败提示」的屏幕阅读器语义不是可选的。

**OQ5 — `currentSessionId` 的上界是 2³¹−1，但 `lastSeenAt` 是 2⁵³。**

两者精度不同。`currentSessionId` 每会话 +1，2³¹ 次会话 ≈ 每天一次也要 588 万年，**不是问题**。但若未来有人改成「每次启动 +1」，活跃玩家十年约 36,500 次——**仍不是问题**。

**记录以防被当成缺陷**：这不是不一致，是「会话数远少于秒数」的自然结果。

**OQ6 — E5（写到一半关闭）依赖 `localStorage.setItem` 的原子性。**

规范如此，但**没有在三个目标浏览器实测过**。若某个浏览器实现成非原子，会出现半截 JSON，而 `load` 会给 `malformed-envelope`——那会走失败路径（有导出），不是静默损坏。

**风险低，但需在垂直切片时确认一次。** 记为待测。



<!-- ========== state-envelope-and-migrations.md ========== -->
## Summary

`state-envelope-and-migrations` 是存档的外壳而非内容：它持有 `schemaVersion`、每片版本映射、信封形状、片注册表和迁移链，**不持有任何片的字段**。它把"任意旧版本的字节 → 当前状态 或 具名失败"这一个转换做对，并且保证失败时不写入任何东西。它是索引里五个零依赖系统之一，但**唯一拥有跨系统数据契约**——所以它的边界决定了后面每个系统的数据形状能否自由演化。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None`（下游：20 save-persistence、32 fastify-backend）

## Detailed Design

### Core Rules

**C-1. 信封形状。**

存档是单个 JSON 对象，四个顶层键，键名固定：

```json
{
  "schemaVersion": 3,
  "sliceVersions": { "rngCursor": 1, "equipped": 1, "bag": 2 },
  "slices": { "rngCursor": {...}, "equipped": {...}, "bag": [...] },
  "meta": { "savedAt": 1795300000, "gameBuild": "0.4.1" }
}
```

- `schemaVersion` — **单调递增整数**，从 1 开始。不是字符串，不是语义化版本。整数是硬要求（见 C-6）：链条靠整数推进，且 `JSON.stringify(NaN)` 会把它写成 `null`。
- `sliceVersions` — 一张 `{片名 → 整数}` 映射，记录每片**写入时**的版本。这是片级迁移的唯一输入来源；由**信封拥有**（它只存键和整数，不读片内字段）。
- `slices` — 一张扁平表，键是**片名**（属于 C-2 的闭集），值是该系统独占的数据。**信封不认识片里的字段**——它只搬运，不解释。
- `meta` — 存档的元数据，不属于任何系统。`savedAt` 是整数秒的 Unix 时间戳，由**调用方**（系统 20）在 `encode` 前写入；`gameBuild` 是写档时的构建标识，只用于诊断，不参与迁移决策。

**三个"state"名字必须分清，否则接口不可实现：**

| 名字 | 是什么 | 在哪一层 |
|---|---|---|
| `SaveFile` | `{schemaVersion, sliceVersions, slices, meta}` | **只存在于字节边界** |
| `SliceMap` | `slices` 那一张扁平表本身（内存中的游戏状态） | 运行时 |
| `EnvelopeMeta` | `{savedAt, gameBuild}` | 只存在于字节边界与 `encode` 参数 |

`encode(slices: SliceMap, meta: EnvelopeMeta)` 往字节里**盖章** `schemaVersion = CURRENT` 与各片的 `sliceVersions`；`decode`/`load` 返回 `SliceMap`。运行时没有人持有 `SaveFile`——它一读出来就被拆开。

**C-2. 片注册表是唯一的权威。**

每个片在注册表里有一行，**运行时结构**：

```ts
{
  key: "bag",            // 闭集 SLICE_KEYS 之一，必须与 slices 的键逐字相同
  version: 2,            // 该片自己的版本，独立于 schemaVersion
  essential: true,       // 由片主人声明：缺它是否毁掉整个存档
  make: () => [],        // 从无到有的默认值（新增片、freshState、缺席片）
  parse: BagSlice.parse, // (raw: unknown) => T，片内容形状校验
  migrate: { 1: (raw) => ... }, // 键满足 1 ≤ from < version
}
```

- `key` — 片名，**必须属于闭集 `SLICE_KEYS`**（见 C-1 与下表）。闭集是构建期常量，不是"谁写进 slices 就算数"。
- `version` — **该片自己的**版本号，独立于 `schemaVersion`。片可以不跟着全局版本走。
- `essential` — **布尔，由片主人写。** 信封不判断某片重不重要——它只读这个布尔。`true` 表示该片迁移失败会毁掉整个存档；`false` 表示可以从 `make()` 重新开始（见 C-4 的抢救语义）。
- `make` — **必需。** 缺席片、`freshState`、新版本新增片都从这里取默认值。这也是 `unregistered-slice` 与"缺席片"能区分开的根据。
- `parse` — **必需。** `decode` 逐片调用；`{"bag": 42}` 这种"对象但形状错"的片在这里被拒成 `slice-malformed`，而不是让系统 19 到自己的代码里才崩。
- `migrate` — 一张从旧片版本到新片版本的函数表。键满足 `1 ≤ from < version`；**缺席片不走 `migrate`，走 `make`**（见 C-3 阶段 6）。

**为什么是这样而不是 `{key, type, version, migrate}`：** TypeScript 的 `type` 在运行时被擦除，不能作为运行时行的字段。片类型作为**编译期泛型**存在于片的模块里（`export type BagSlice = {...}`），注册表行携带的是它的**运行时构造与校验**（`make`/`parse`/`migrate`）。索引 C-4 的 `type` 一栏据此改写（见 Cross-References）。

**闭集 `SLICE_KEYS`。** 片名是构建期常量，不是"谁写进 `slices` 就算数"。一个系统拥有的**字段**可以很多，但一个系统只登记**一个片**；片内的字段名（如 `rngCursor`、`floor`）由该系统自己定义，**不是**片键：

| 片键（`SLICE_KEYS`） | 片内字段（由拥有者定义） | 拥有者 |
|---|---|---|
| `rng` | `cursor`（即索引的 `rngCursor`） | 2 counter-rng |
| `equip` | `equipped`、`submittedBuild`（8 装配、12 加点、14 姿态共同决定的提交快照） | 8 equipment-and-statblock |
| `bag` | `items[]`、`capacity` | 19 bag-cap（物品形状归 3） |
| `essence` | `value`、`accumulator` | 13 essence-and-dismantle |
| `progression` | `floor`、`consecutiveBossLosses`、`checksThisAbsence`、`cleared` | 16 run-progression |

> **`cleared` 是 2026-12-07 新增的第四字段（系统 16 的 X5）。** 它区分「已打赢 Boss 15、通关」与「到第 15 层、Boss 还没打」——两者在有 `cleared` 之前都是 `{floor: 15, …}`，系统 16 无法把 `floor-cap` 与「停在 15 层等 Boss」分开。它**取代**了原计划给 `lastBossId` 的位置（系统 16 证明 `lastBossId` 可从其余三字段推导，无需持久化，见 16 的 OQ3）。
>
> **对片版本的影响：`progression` 升到 `version: 2`，迁移是 `migrate: { 1: (raw) => ({ ...raw, cleared: false }) }`。** 旧存档（三字段）迁移后 `cleared = false` 是正确的默认——达到第 15 层但未通关与旧存档语义一致。`cleared` 的 `make()` 默认值同样是 `false`。这是片级 `version` 递增的用途本身（C-2：片版本独立于 `schemaVersion`），不需要动 `schemaVersion`，也不需要动 `SLICE_KEYS`（片键不变）。
| `levels` | `level`、`xp`、`unspentPoints` | 7 xp-and-levels / 12 attribute-points |
| `chests` | `queue`、`pending` | 11 chest-system |
| `session` | `lastSeenAt` | 20 save-persistence |

**索引 C-4 的表头据此改写为「片键 / 片内字段 / 拥有者」**，否则 `rngCursor`、`floor` 会被误读成片键，而 C-2 要求片键逐字匹配（Cross-References 记录这次改写）。

`submittedBuild` 是唯一跨三个系统的字段：它的**形状**由 8 定义（gear）+ 12（points）+ 14（stance）组合，但它在 `equip` 片内、由系统 8 组装并写入——**不是一个独立片，也不属于信封**。

**未注册的片名是错误，不是忽略——但检查发生在信封链之后**（见 C-3 阶段 4）。一个片改名后，旧名要靠信封链搬成新名；只有在链跑完后仍不属于闭集的键，才是"有人加了数据却没登记"。

**C-3. 迁移是一条约定的管道，阶段顺序不可调换。**

完整管道：

| 阶段 | 做什么 | 可能的失败 |
|---|---|---|
| 0 parse | `JSON.parse(bytes)` | `malformed-envelope` |
| 1 validate | 四键齐全；`schemaVersion` 是整数 ≥ 1；`sliceVersions` 是 `{string→int ≥ 1}` 且每个**在场**片都有版本；`slices` 是对象；`meta` 是 `{savedAt: 整数 ≥ 0, gameBuild: string}` | `malformed-envelope` |
| 2 版本裁决 | `stored < CURRENT` 继续；`= CURRENT` 跳到阶段 4；`> CURRENT` 拒绝 | `unknown-schema-version` |
| 3 信封链 | 对 `v ∈ [stored, CURRENT)` 调 `ENVELOPE_MIGRATIONS[v](saveFile)` | `envelope-migration-failed` / `migration-chain-incomplete` |
| 4 注册检查 | `slices` 每个键必须属于 `SLICE_KEYS` | `unregistered-slice` |
| 5 片迁移 | 每片按 `sliceVersions[key]` 迁到注册 `version`；`parse` 校验 | `slice-migration-failed` / `slice-future-version` / `slice-malformed` |
| 6 缺席填充 | 注册了但 `slices` 里没有的片 → `make()` | — |

**信封链是一个独立命名的对象，不是片注册表里的 `migrate` 字段：**

```ts
export const ENVELOPE_MIGRATIONS: Readonly<Record<number, (f: SaveFile) => SaveFile>>;
// 完整性不变量（模块加载时校验）：keys(ENVELOPE_MIGRATIONS) ⊇ {1 .. CURRENT-1}
```

两个 `migrate` 不许同名混淆：信封链叫 `ENVELOPE_MIGRATIONS`，每次拿整个 `SaveFile`、返回 `SaveFile`；片迁移是注册表行里的 `migrate`，每次拿**该片的裸数据**、返回新数据。

**信封链能改名、拆片、合并片，但它的作者是片主人，不是信封。** 信封不读片内字段（C-1），所以一个需要看字段的拆片/合片由**相关片的主人**写进 `ENVELOPE_MIGRATIONS`；纯改名（`slices.old` → `slices.new` + `sliceVersions` 同步搬迁）可以由信封按声明式表执行。**信封链的失败归 `envelope-migration-failed`，绝不冒泡成异常。**

**顺序为什么不能颠倒：** 信封链可能改名，先跑片级迁移会在已经改名的片上找不到注册项，于是第一次改名就废掉所有旧档——这正是 Pillar 2 承诺所不能承受的。

**C-4. 结果是一个判别联合：三种成功、一组具名失败，失败**不写入任何东西**。**

```ts
type DecodeResult =
  | { ok: true; kind: "loaded";  state: SliceMap }
  | { ok: true; kind: "fresh";   state: SliceMap }                  // 无字节（首次启动或已被驱逐，二者不可区分）
  | { ok: true; kind: "salvaged"; state: SliceMap;
      recovered: string[]; lost: string[]; raw: string }            // 至少一个非 essential 片丢失，其余完好
  | { ok: false; reason: FailureReason; raw: string; ... };

type FailureReason =
  | { reason: "malformed-envelope";       detail: string }
  | { reason: "unknown-schema-version";   stored: number; current: number }
  | { reason: "envelope-migration-failed"; from: number; to: number }
  | { reason: "migration-chain-incomplete"; from: number; to: number }
  | { reason: "unregistered-slice";       slice: string }
  | { reason: "slice-migration-failed";   slice: string; from: number; to: number }
  | { reason: "slice-future-version";     slice: string; stored: number; registered: number }
  | { reason: "slice-malformed";          slice: string; detail: string };
```

- **不写入**——内存中的状态不被替换，磁盘上的字节不被覆盖。
- 返回**具名失败**，不是异常、不是 `null`（含信封链与片链的每一步）。
- **每个失败都携带原始字节**（`raw: string`）：导出路径的来源。导出与提示属于系统 20，本系统只交出字节与名字。
- **`fresh` 是"无字节"，不是失败。** 它同时覆盖首次启动与**存档被驱逐**——二者从字节上不可区分，本系统无法分辨，必须如实标注为 ambiguous（见 Edge Cases），而不是伪装成 `loaded`。
- **`salvaged` 是 Pillar 1 的实现。** 若某片迁移失败但它是 `essential: false`，该片退回 `make()`，其余片保留，返回 `salvaged` 并列出 `recovered`/`lost`。若失败的是 `essential: true` 片，才返回 `ok: false`——即便如此，`recovered`/`lost` 也随结果返回，让系统 20 能说"背包读不出来，但角色是安全的"而不是笼统的"存档坏了"。
  **MVP 可以全部片 `essential: true`（等价今天的全拒绝）**，但这是**记录在案的取舍**，不是默认：任何想把"角色"与"某片数据"分开的系统，把该片设 `false` 即可。

`unknown-schema-version` 的 `stored > current` 特殊情形：那是**新版本客户端写的档被旧客户端读到**，不是数据坏了。它走同一条失败路径（不写入），系统 20 据此提示"请更新"而不是"存档损坏"。

**部署约束（本系统的常量，别处不拥有）：`CURRENT` 单调不减。** 一次把 `CURRENT` 调低的回滚，会把场上所有旧存档变成"未来版本"并锁死全部玩家。回滚必须前进式发布，或附带一个降版 shim。

**C-5. 往返守门测的是**属性**，不是某个断言函数。**

存档安全要求：**内存中的 `SliceMap` 里，任何对象都必须是普通对象或数组**——原型为 `Object.prototype` / `Array.prototype`，无 symbol 键，无函数值。守卫以三条一起检查（阻断性单元测试，不是运行时）：

```
structuredClone(slices) 不抛                      // 抓闭包、DOM、WeakMap、Symbol 值
JSON.parse(JSON.stringify(slices)) toStrictEqual 等于 slices   // 抓 Map/Set/Date/undefined 键/NaN/-0
所有对象原型为 Object.prototype 或 Array.prototype  // 抓类实例、策略对象
```

**为什么必须第三条——这是实算的，不是惯例。** 一条 `structuredClone` **不抛**、JSON 深等**会过**的路径：类实例。`structuredClone({b: new Boss()})` 成功，但把原型剥成 `Object.prototype`，`b.hit` 变成 `undefined`；`JSON.parse(JSON.stringify(...))` 得到同样的普通对象。若深等用 `toEqual`（它忽略原型），两条断言**全部通过**——而概念文档点名的正是"策略对象/类实例进了 `GameState` 就无声丢方法"（`game-concept.md` line 391）。只有**原型遍历**或 `toStrictEqual` 能抓住它。

三条各自的盲区：

| 内容 | `structuredClone` | `JSON.stringify` | 第三条（原型/严格等） |
|---|---|---|---|
| 函数 | **抛异常** | 静默丢弃 | 抓不到（已在第一条） |
| `Map` / `Set` | 保留类型 | 压成 `{}` | 抓不到（第二条抓） |
| `Date` | 保留类型 | 压成字符串 | 抓不到（第二条抓） |
| 值为 `undefined` 的键 | 保留 | 丢弃该键 | 抓不到（第二条抓） |
| `NaN` / `Infinity` | 保留 | **写成 `null`** | 抓不到（第二条抓） |
| `-0` | 保留 `-0` | 写成 `0` | 第二条 `toStrictEqual` 抓 |
| `RegExp` / typed array | 保留 | `{}` / `{"0":1}` | 抓不到（第二条抓） |
| `BigInt` / 循环引用 | `BigInt` 保留、**循环成功** | **抛异常** | 需 `encode` 返回 Result（见下） |
| **类实例** | **成功，剥原型** | 丢方法 | **只有第三条抓** |

`BigInt` 与循环引用会让 `JSON.stringify` **抛异常**，所以 `encode` 必须返回 `EncodeResult` 而非裸字符串，把抛异常变成 `{ ok: false, reason: "unserializable" }`——否则最糟的时刻（保存中）才炸。`EncodeResult` 另有 `invalid-meta`（`savedAt` 非整数或为负、`gameBuild` 非字符串，C-6）与 `unregistered-slice-key`（`slices` 里有注册表不认识的键——**`encode` 绝不写出自己读不回的档**）。

**C-6. 时长一律整数秒。**

所有与离线相关的时长（`lastSeenAt`、`savedAt`、离线经过时间）是**整数秒**。理由有两条：`JSON.stringify` 把 `NaN`/`Infinity` 写成 `null`，非法时长因此被静默改变；跨设备回放的时长比较不能依赖浮点累加。

### States and Transitions

本系统没有运行时长状态——它是一次调用，不是循环。它的"状态"是**一次迁移调用的结果**：

| 输入状态 | 触发 | 输出状态 | 副作用 |
|---|---|---|---|
| 无存档字节（`null`） | 首次启动 / 已被驱逐 | `{ ok: true, kind: "fresh" }` | 系统 20 写入一份新档；**不得暗示"读到了旧进度"** |
| 字节可解析，版本 = CURRENT | 启动 | `{ ok: true, kind: "loaded" }` | 无 |
| 字节可解析，版本 < CURRENT | 启动 | `{ ok: true, kind: "loaded" }`，经过迁移链 | 下次保存时写新版本 |
| 非 essential 片迁移失败 | 启动 | `{ ok: true, kind: "salvaged", recovered, lost, raw }` | 系统 20 提示"部分数据未能读回" |
| 版本 > CURRENT | 启动 | `{ ok: false, reason: "unknown-schema-version", ... }` | **不写入**；系统 20 提示"请更新" |
| 字节不可解析 | 启动 | `{ ok: false, reason: "malformed-envelope", ... }` | **不写入**；系统 20 提供导出 |
| essential 片迁移失败 | 启动 | `{ ok: false, reason: "slice-migration-failed" / 其它, recovered, lost, ... }` | **不写入**；系统 20 提供导出 |
| 状态含不可序列化之物 | 提交 / 合并 | 阻断性单测失败（构建期） | 不允许合并 |

**关键性质：要么完整成功、要么可抢救成功、要么不改任何东西。** 没有一行会让磁盘和内存不一致。

### Interactions with Other Systems

**上游：无。** 它不读任何系统的数据形状——它只读注册表。

**下游（本系统提供）：**

| 系统 | 它要什么 | 本系统给什么 | 谁拥有接口 |
|---|---|---|---|
| **20 save-persistence** | 把状态变成字节、把字节变回状态；失败时要知道原因和原始字节 | `encode(slices, meta) → EncodeResult`、`load(bytes \| null) → DecodeResult` | **本系统拥有结果形状**；20 拥有何时调用、存到哪里、`meta.savedAt` 何时写 |
| **32 fastify-backend** | 跨设备时两端要能读同一份档 | `schemaVersion` + `sliceVersions` + 片注册表构成跨端契约 | 本系统拥有契约；32 拥有传输 |
| **所有拥有片的系统** | 知道自己那片归谁、版本几号、缺它重不重要 | 注册表里的一行 | 各系统提供 `make`/`parse`/`migrate`/`essential` 与该片的 TS 类型；本系统拥有**注册表的形状**，不拥有任何片的**字段** |

**本系统不做的：**

- 不决定何时保存（系统 20）
- 不写 `localStorage`、不发 HTTP（系统 20 / 32）
- 不定义任何片的字段（各片拥有者）
- 不决定离线怎么推进（系统 18）

**与索引 C-4 契约的关系**：索引说"本系统拥有 envelope、迁移链、slice 注册表、往返断言，**不拥有任何 slice 的类型**"。本节逐条落在那条契约内——注册表存的是所有者提供的 `make`/`parse`/`migrate` 函数与一个 `essential` 布尔，**没有字段定义**；片的 TS 类型在片的模块里。

## Formulas

本系统不参与任何游戏数值，但它定义**三条工程约束**，每条都有可计算的边界。超了任何一条，玩家都会感受到，所以它们属于设计规格。

### 1. 版本裁决（取代旧"步数"公式）

The version_verdict formula is defined as:

`verdict(stored, CURRENT) → kind`（判别联合，不是一个数字）

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `stored` | unknown | — | 存档字节 | 档里的 `schemaVersion`；`null`（无字节）单独表示 |
| `CURRENT` | int | 1–∞ | 构建期常量（测试可注入） | 当前构建的 `schemaVersion` |

**Output:**
| 输入 | 结果 | 判定 |
|---|---|---|
| `stored = null`（无字节） | `{kind:"fresh"}` | ✅ **必须显式判 null**；朴素 `for (v=stored; v<CURRENT)` 在 `null` 上会跑 `migrate[null]` |
| `stored` 不是整数（含 `"3"`、`1.5`、`-1`、`NaN`） | `{kind:"invalid"}` | ✅ **类型检查必须在这里，不能在别处**：`"2" >= 1 && "2" < 3` 为真，数值守卫会放过字符串 |
| `stored = 0`（有字节但版本 0） | `{kind:"invalid"}` | ✅ 版本从 1 起 |
| `stored = CURRENT` | `{kind:"current"}` | ✅ 常态 |
| `stored < CURRENT` | `{kind:"migrate", steps: CURRENT - stored}` | ✅ |
| `stored > CURRENT` | `{kind:"future"}` | ✅ 不能是负数，不能尝试迁移 |

**迁移链永不过期。** `CURRENT = 200` 时一份 `v1` 存档要跑 199 步——**这是可以接受的代价，不是要修的问题。** 但"毫秒级"是一个**必须由契约保证**的说法，不是形容词：迁移跑在刚 parse 出来的对象上，**不得每步 clone、不得每步重新序列化**（实测：浅拷贝每步 ~0.05 ms；每步 `structuredClone` ~220 ms；每步 JSON 往返 ~102 ms）。契约写进 C-3，预算写进 Tuning Knobs。

> **这条曾经写反了。** 初稿安排了"当 `CURRENT` 超过阈值就折叠旧迁移、拒绝过老存档"，理由写的是"三个月后回来正是本系统的核心幻想"——**用一个违背核心幻想的机制去论证它的必要性**。CD-GDD-ALIGN 自查在 2026-11-24 抓到 Section B 与 Section D 直接矛盾，折叠机制已删除。
>
> 若将来链真的长到有性能问题（测量出的问题，不是理论担忧），正确的解法是**压缩迁移**——把 v1→v10 的十步合并成一个在任意入口都能接上的函数（保留每个 `from` 的入口点），而不是丢弃旧存档。**"读得慢"和"读不出来"不是同一类问题。**

### 2. 存档大小对配额的比

The save_quota_ratio formula is defined as:

`ratio = save_chars / QUOTA_CHARS`

`save_chars = encode(slices, meta).bytes.length`（**UTF-16 码元**，不是字节）

`save_chars ≈ bagSize × item_bytes + Σ_其它片 slice_chars`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `bagSize` | int | 0–60 | 系统 19（背包上限） | 背包内物品数；**有硬上限 60** |
| `item_bytes` | int | **~68**（实测，2026-11-24） | calculated | 一件物品序列化后的**码元数**，按概念已选形状 `{baseId, rarity, ilvl, affixSeed}`；见 Open Question 2 |
| `Σ_其它片 slice_chars` | int | **~282**（实测，2026-11-24） | calculated | 除 `bag` 外全部 8 个注册片 + 信封 + `meta`。**不是常数 174**（旧稿只算 4 个片）也**不是 2,600**（那是按 155 码元/件反推的错误值） |
| `QUOTA_CHARS` | int | 5,242,880 | 平台常量（5 MiB **码元**） | 浏览器按 UTF-16 码元计配额；测试可注入小值 |

**Output Range:** 正常游玩 **~0.084%**（全注册表，背包满）。这是设计意图——存档应该小到永远不是问题。

**Example:** `bagSize = 60` → `60 × 68 + 282 = 4,362` 码元，占 5,242,880 的 **0.083%**。**实测 `encode` 输出 4,421 码元**，与公式差 <1.5%，差异来自逐件分隔符。

**边界验算（2026-11-24 由实现实测）：**
| `bagSize` | `save_chars`（实测） | `ratio` | 判定 |
|---|---|---|---|
| 0 | 282 | 0.0054% | ✅ 空背包仍有全注册表固定开销 |
| **60（上限）** | **4,421** | **0.084%** | ✅ 常态上界 |
| 1,000 | ~68,300 | 1.3% | ⚠️ 无上限时仍可写，但设计已偏离意图 |
| 14,774（7 天缺席的实测物品数） | **1,019,687** | **19.45%**（按码元）/ **39%**（若浏览器按字节计） | ❌ 逼近配额，**会写失败** |

**单位纪律：** 若目标浏览器把配额按**字节**（UTF-16 双字节）计，上表所有比值**翻倍**，14,774 行从 19.45% 变成 39%——结论相同（逼近配额），但数字翻倍。**实施前必须在三个目标浏览器各写一次已知大小的字符串实测**，把 `QUOTA_CHARS` 的性质钉死；在那之前，本表按码元陈述。

**这张表是本系统存在的量化理由。** 概念文档记录了 7 天缺席产生 14,774 件物品；若背包无上限，存档会涨到配额的近五分之一，而在同源其它标签页竞争配额时即会写失败——而 `localStorage` 写失败是**未捕获异常**（`setItem` 抛 `QuotaExceededError`，多数代码不 catch），玩家会以为存了、其实没有。

**因此本系统的验收标准里有一条：`bagSize ≤ 60` 时 `ratio < 1%`。** 背包上限（系统 19）是这条约束的执行者；本系统只负责让它可测。

### 3. 往返守门的覆盖

The roundtrip_coverage formula is defined as:

`roundTrip(slices) → { ok: boolean, side: "clone" | "json" | "prototype" | null, error?: string }`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| 三条检查 | bool | true/false | calculated | `structuredClone` 不抛、JSON 往返 `toStrictEqual`、原型遍历全通过 |

**Output:** 判别结果，**不是布尔**——必须能指出哪一侧失败（AC 15 依赖这一点）。`BigInt`/循环会让 JSON 侧抛异常，`roundTrip` 捕获它并返回 `{ ok: false, side: "json" }`，**不向上冒泡**。

**为什么是三条，不是两条**（实测的不对称）：

| 内容 | `structuredClone` | `JSON` | 原型/严格等 | 只跑 sc + `toEqual` 的后果 |
|---|---|---|---|---|
| 函数 | 抛异常 ✅ | 静默丢弃 ❌ | — | 能抓到 |
| `Map` / `Set` | 保留 ✅ | 压成 `{}` ❌ | — | **抓不到，数据已损坏** |
| `Date` | 保留 ✅ | 压成字符串 ❌ | — | **抓不到，类型已丢失** |
| `undefined` 值的键 | 保留 ✅ | 丢弃该键 ❌ | — | **抓不到，键消失** |
| **类实例** | **成功（剥原型）** | 丢方法 | **仅此处 ✅** | **两条全过，静默丢方法** |

一个含 `Map` 的状态能通过 `structuredClone`；一个含类实例的状态能通过 `structuredClone` **和** `toEqual`。**只跑前两条会漏，只跑 `structuredClone` + `toEqual` 会漏掉概念文档点名的那个故障。**

## Dependencies

**上游：无。**

**下游：**

| 系统 | 状态 | 依赖性质 | 接口 | 谁拥有 |
|---|---|---|---|---|
| **20 save-persistence** | 未设计 | **硬** —— 没有本系统就无法把状态变成可存的字节 | `encode(slices, meta) → EncodeResult`<br>`load(bytes \| null) → DecodeResult` | 本系统拥有结果形状；20 拥有调用时机、存储位置、`meta.savedAt` |
| **32 fastify-backend** | 未设计（Beta） | **软** —— 跨端需要同一份契约，但单机游玩不需要 32 | `schemaVersion` + `sliceVersions` + 注册表构成跨端契约 | 本系统拥有契约；32 拥有传输与认证 |
| **所有拥有片的系统**（2, 8, 11, 13, 16, 20 等） | 未设计 | **硬** —— 每个片必须登记 | 注册表一行 `{key, version, essential, make, parse, migrate}` | 各系统提供函数与 TS 类型；本系统拥有注册表的**形状** |

### 本系统明确不依赖的

- **18 offline-simulation** —— 索引 C-3 规定 `20 save-persistence ← 1, 2`，**不是 ← 18**。若本系统依赖 18，持久化就会依赖全项目最难的系统，而导出/导入按钮会被它堵住。
- **19 bag-cap** —— 本系统在 F2 里**引用**背包上限 60，但那是"引用一个已知值以计算配额比"，不是数据依赖。

### 交给系统 20 的义务（写在这里，让 20 继承）

- `encode` + `setItem` ≤ 2 ms p99（背包满时）；**每次玩家决策最多存一次；60 Hz 循环里不保存**。
- 任何 `ok: false` 或 `salvaged`：先提供导出，再提示；启动路径里 `createRegistry` 失败时渲染可见诊断，不让应用黑屏。
- `meta.savedAt` 在 `encode` 前由 20 写入（本系统的 `encode` 是纯函数）。

### 双向一致性待办

`20` 和 `32` 都还没有 GDD，无法在它们那边记录"被 1 依赖"。**这两条在它们的 GDD 写出来时必须补上反向引用**，否则 `/review-all-gdds` 会把它们报成单向依赖。

## Tuning Knobs

这里的旋钮是**工程阈值**，不是游戏设计值。它们的 `Source` 是 `constant` 或测试注入，不是 `data file`——旧稿那条"只有 `Source: data file` 的才是旋钮"的推导规则产出零个旋钮，已改。

| 旋钮 | 默认 | 安全范围 | 太高会怎样 | 太低会怎样 | 谁拥有 |
|---|---|---|---|---|---|
| `save_diagnostic_size_chars` | **1,048,576**（1 MiB 码元） | 262,144–4,194,304 | bug 触发的异常大档不会被发现，直到写失败 | 正常存档（~12K 码元）被误报，噪声 | **本系统**（在 `encode` 返回的 `diagnostics` 里） |
| `decode_migrate_budget_ms` | **10**（p99，中端手机，背包满） | 5–50 | 卡顿被放过 | 正常迁移被误报 | **本系统**（Stage A 实测后定） |
| `bag_cap` | **60** | — | **不是本系统的旋钮** | — | **系统 19 拥有**；本系统只引用它算配额比 |
| `localStorage_quota` | **5,242,880** | — | 不是旋钮 | — | **平台常量**；测试可注入小值验证超配额路径 |

**真正的漂移哨兵不是字节数，是每片条目数。** 1 MB 阈值在 60 件上限下要 ~237 倍才触发；而"背包 61 件"或"某片条目数超过其设计上限"在状态里就有，是早得多的警告。系统 19 / 各片主人应在自己那边报这一条；本系统只在 `encode` 里附带条目数诊断。

**没有交互的旋钮对。** 剩下两个阈值互不影响。若 `bag_cap` 上调到千级，`save_diagnostic_size_chars` 会开始误报——届时在这里记录。

> **本系统没有"设计手感"旋钮。** 它不改变任何玩家能感知的数值、节奏或反馈。

## Cross-References

| 本文引用 | 位置 | 说什么 |
|---|---|---|
| `design/gdd/systems-index.md` | Contracts § **C-4** | 本系统的边界源自该契约："拥有 envelope、迁移链、注册表、往返断言，**不拥有任何 slice 的类型**"。片归属表也在此节（不是 Dependency Map） |
| `design/gdd/systems-index.md` | Contracts § C-3 | `20 save-persistence ← 1, 2`，**不是 ← 18**；启动编排（load → migrate → offline → summary）属于 `src/main.ts` |
| `design/gdd/game-concept.md` | Pillar 1 | "不死，只退，**永远不付出角色**"——本 GDD 的 `salvaged` 与 C-4 是它在错误处理层的具体化 |
| `design/gdd/game-concept.md` | Pillar 2 | "游戏在没有你的时候推进"——Player Fantasy 引用的原文 |
| `design/gdd/game-concept.md` | Technical Considerations | `structuredClone` 往返断言列为 MVP 保险项；整数秒规则；`JSON.stringify` 丢方法的既有风险；**Safari ITP ~7 天驱逐**（Player Fantasy 时长边界的来源） |
| `design/gdd/game-concept.md` | Open Questions § 已定 2026-11-24 | 背包上限 60、7 天 14,774 件物品——F2 的两个输入 |
| `docs/engine-reference/web/breaking-changes.md` | §TS 5→6/7 | TypeScript 7.0 是原生编译器、无 JS API——注册表不得依赖类型层代码生成；注册表完整性用 `satisfies` 在 `src/` 内检查，由 `tsc --noEmit` 覆盖 |
| `.claude/rules/design-docs.md` | — | 本节为必需（Dependencies 命名了其他 GDD） |

**本系统未引用其他 GDD 的公式或数值定义。** 它引用 `bag_cap = 60` 用于配额比计算，权威来源是系统 19（尚未设计），本 GDD 只记录引用关系。

## Acceptance Criteria

全部为 **Logic** 类型（AC 25–26 为 **Integration/契约** 类型），位于 `tests/unit/state-envelope/`（Web 测试根见 `.claude/docs/directory-structure.md`；命名 `[module].test.ts`）。契约测试放 `tests/unit/state-envelope/contract.test.ts`。**本系统没有 Visual 或 UI 验收标准**——它不可见。**任何单测不得碰 `localStorage`**（Vitest 跑在 node，无 jsdom；且存储是系统 20 的边界）。

### 信封与注册表（C-1, C-2）

1. **GIVEN** `codec = createCodec(registry, ENVELOPE_MIGRATIONS, 3)` 且 `state = { rng: { cursor: 1 } }`（片键 `rng`，`rngCursor` 是片内字段）、`meta = { savedAt: 0, gameBuild: "t" }`，**WHEN** `JSON.parse(codec.encode(state, meta).bytes)`，**THEN** 顶层键恰为 `["meta","schemaVersion","sliceVersions","slices"]`，且 `schemaVersion === 3`（整数）。
2. **GIVEN** 注册表恰有 4 行，存档含全部 4 片，**WHEN** `codec.load(bytes)`，**THEN** `result.state` 的键恰为那 4 个；且 `sliceVersions` 在字节里逐片记录了写入版本。
3. **GIVEN** 一份 `slices` 含未登记片 `"newThing"` 的字节 `R`，**WHEN** `codec.load(R)`，**THEN** `result` 匹配 `{ ok:false, reason:"unregistered-slice", slice:"newThing", raw:R }`；**AND** 连调两次结果深度相同（纯函数，替代"磁盘未改"断言）。

### 迁移链（C-3, F1）

4. **GIVEN** `createCodec({ envelopeMigrations:{1:spyA,2:spyB}, current:3 })` 与 `schemaVersion:1` 的字节，**WHEN** `load`，**THEN** `spyA` 调一次、`spyB` 调一次、`spyA` 先于 `spyB`，`result.ok === true`。
5. **GIVEN** 信封链 `1→2` 抛异常，**WHEN** `load`，**THEN** `2→3` 不被调用，返回 `{ ok:false, reason:"envelope-migration-failed", from:1, to:2, raw }`。
6. **GIVEN** 片 `run` 的 `migrate[1]` 抛异常，**WHEN** `load`，**THEN** 返回 `{ ok:false, reason:"slice-migration-failed", slice:"run", from:1, to:2, raw }`。
7. **GIVEN** `CURRENT = 3` 且 `schemaVersion = 2` 的字节，**WHEN** `load`，**THEN** **只**调用 `migrate[2]` 一次，`migrate[1]` 零次。
8. **GIVEN** `schemaVersion = 7`、`CURRENT = 3`，**WHEN** `load`，**THEN** 任何迁移零次，返回 `{ ok:false, reason:"unknown-schema-version", stored:7, current:3, raw }`。
9. **GIVEN** 一个已登记但存档缺失的片，**WHEN** `load`，**THEN** 该片由 `make()` 填充，`migrate` 不被调用，`ok: true`（**不是** `unregistered-slice`）。
10. **GIVEN** 某片 `sliceVersions[key] = 3` 而注册 `version = 2`，**WHEN** `load`，**THEN** 返回 `{ ok:false, reason:"slice-future-version", slice, stored:3, registered:2, raw }`。

### 失败路径与抢救（C-4）

11. **GIVEN** `schemaVersion` 为 `null` 的字节（`NaN` 经 JSON 写出），**WHEN** `load`，**THEN** `malformed-envelope`，**不**当作 v1。
12. **GIVEN** `slices` 是数组、字符串或 `null`，**WHEN** `load`，**THEN** `malformed-envelope`。
13. **GIVEN** `schemaVersion` 为 `"3"`（字符串）、`1.5`、`-1` 或 `0`，**WHEN** `load`，**THEN** `malformed-envelope`。
14. **GIVEN** `slices.bag = 42` 而 `bag` 已登记，**WHEN** `load`，**THEN** `{ ok:false, reason:"slice-malformed", slice:"bag", raw }`。
15. **GIVEN** 任意一条失败路径（3、5、6、8、10–14 中任一），**WHEN** `load(R)`，**THEN** `result.raw === R`（严格字符串相等，空白保留）。
16. **GIVEN** `essential:false` 的片迁移失败，其余片完好，**WHEN** `load`，**THEN** `{ ok:true, kind:"salvaged", lost:[该片], recovered:[其余], raw }`，且该片值等于 `make()`。
17. **GIVEN** `essential:true` 的片迁移失败，**WHEN** `load`，**THEN** `ok:false` 且结果仍带 `recovered`/`lost`。
18. **GIVEN** `createRegistry([A, A])`（重复 key），**WHEN** 调用，**THEN** 返回 `{ ok:false, reason:"duplicate-slice-key", key:"a" }`（**不是**抛异常）。

### 往返守门（C-5, F3）

19. **GIVEN** `slices = { f: () => 1 }`，**WHEN** `roundTrip(slices)`，**THEN** `{ ok:false, side:"clone" }`（不抛）。
20. **GIVEN** `slices = { m: new Map([["a",1]]) }`，**WHEN** `roundTrip`，**THEN** `{ ok:false, side:"json" }`（`structuredClone` 会通过）。
21. **GIVEN** 含 `Date`、含值为 `undefined` 的键、含 `NaN`，**WHEN** `roundTrip`，**THEN** 均 `side:"json"`。
22. **GIVEN** `slices = { b: new Boss() }`（方法在原型上），**WHEN** `roundTrip`，**THEN** `{ ok:false, side:"prototype" }`——这是 `structuredClone` **和** `toEqual` 都会放过的路径。
23. **GIVEN** 含 `BigInt` 或循环引用的状态，**WHEN** `roundTrip`，**THEN** 不抛，返回 `{ ok:false, side:"json", error }`；**AND** `codec.encode` 返回 `{ ok:false, reason:"unserializable" }`。
24. **GIVEN** 合法纯状态（数字/字符串/布尔/数组/普通对象），**WHEN** `roundTrip`，**THEN** `ok:true`。
25. **GIVEN** `freshState` 与每个注册片的 `make()`、以及每个已登记迁移的 `output`，**WHEN** `roundTrip`，**THEN** `ok:true`（这条才是 C-5 真正承诺的保证）。

### 容量（F2）

26. **GIVEN** 由真实注册表 + 60 件实物形状 `{baseId, rarity, ilvl, affixSeed}` 构造的 `slices`，**WHEN** `codec.encode(...).bytes.length / QUOTA_CHARS`，**THEN** `< 0.01`（实测 0.084%，余量 ~12×）。（系统 3 定义最终物品形状后重跑。）
27. **GIVEN** `bagSize = 0`，**WHEN** 计算配额比，**THEN** 比值 `> 0` 且 `< 0.001`（实测 0.0054%，全注册表固定开销 282 码元）。

### 跨系统契约（与 20 save-persistence）

28. **GIVEN** `FailureReason` 联合类型，**WHEN** 写一个穷尽 `switch` 的 stub 消费者，**THEN** 每个成员都可访问 `raw`；`slice-migration-failed`/`slice-future-version`/`slice-malformed` 可访问 `slice`；`unknown-schema-version` 可访问 `stored`/`current`——**无需**知道迁移实现（用 `expectTypeOf`/编译期检查）。
29. **GIVEN** 一个 `FakeStore`（内存 `{getItem,setItem}`）与一份 JSON 安全的 `slices`，**WHEN** `decode(store.getItem("k"))`（其中 `store.setItem("k", encode(slices, meta).bytes)`），**THEN** `result.state` 深等于原 `slices`（`toEqual`，非引用相等）。**不碰真 `localStorage`。**

### 未覆盖项（诚实记录）

- **两条标签页并发**没有独立单测——它依赖真实双标签页环境。**这是一个已知缺口，标记为集成测试**（Playwright 双 page：A 写 v3，B 用 v2 构建 load → 断言 `ok:false` 且 B 全程不写入）。属于 Stage B。
- **Safari ITP 驱逐**无法在单测里模拟；归系统 20 的人工/设备验证。

## Open Questions

| # | 问题 | 影响 | 归属 | 何时解决 |
|---|---|---|---|---|
| 1 | **迁移链永不过期，但链究竟会多长没人知道。** `CURRENT = 3`。若一年 4 版，三年后 `CURRENT ≈ 15`。**真正的问题不是速度，是维护成本**：每版维护所有旧 `migrate` 与其测试。 | 解法是**压缩迁移**（保留每个 `from` 入口点），不是丢弃旧存档；压缩会失去逐版本可测试性，需换成对压缩边界的属性测试。 | 本系统 | **当版本数超过 10 时**重估。不是 Stage A 的问题。 |
| 2 | **`item_bytes = 68` 与 `Σ_其它片 = 282` 是 2026-11-24 用当前实现实测的**，物品形状取概念已选的 `{baseId, rarity, ilvl, affixSeed}`，注册表是 8 个空片的重建（不是真实片内容）。真实片内容（装备 8 槽、宝箱队列、进度历史）会更占空间。 | `save_quota_ratio` 的两个输入都会变；当前结论（<1%）在 12× 余量下对中等偏差稳健，但对"某片无界"不稳健。 | 系统 3 定稿后 | 系统 3 的 GDD 写完后用真实 `sample()` 重算 AC 26。 |
| 3 | **两条标签页并发没有可自动化的验证方式**（见 AC 未覆盖项）。 | 旧版本覆盖新版本数据的路径**未被测试保护**。 | 本系统 + 系统 20 | 需要 Playwright 双 page，属于 Stage B。 |
| 4 | **`meta.gameBuild` 的用途未定。** 目前只写不读。 | 若从不读取，它是死字段；若读取，需要"构建不匹配"处理规则。 | 本系统 | 写系统 20 或 32 时决定。 |
| 5 | ~~注册表校验失败的表现未定义~~ **已定 2026-11-24：`createRegistry` 返回 `{ok:false, reason:"duplicate-slice-key"}`，由 `src/main.ts` 渲染可见诊断。** 模块加载抛异常会黑屏且无法从 `main.ts` 捕获，因此放弃。 | — | 本系统 | 已关闭。 |
| 6 | **`CURRENT` 单调性是部署约束，但没有机制强制。** 一次把 `CURRENT` 调低的回滚会锁死全场玩家。 | 需要发布流程约束（回滚必须前进式或带降版 shim），属于 CI/发布，不属于本系统代码。 | devops + 本系统 | Stage A 写发布流程时落地。 |
| 7 | **`progression` 片升版本（三 → 四字段，`cleared`）已定，但片注册表（`make`/`parse`/`migrate: { 1: … }`）尚未在代码中落地。** 这属于系统 16 的 X5，2026-12-07 由系统 16 复审提出并确认；迁移逻辑简单（补 `cleared: false`），但片注册表代码是系统 1 的实现，需与本系统的其他片一并写。 | 若遗漏，旧存档读到第 15 层会误判通关（`cleared` 缺失时不得按 `floor>=15` 推断）。 | 本系统（实现期） | 写 `progression` 片注册表时一并落地，不早于系统 16 的最终 `Approved`。 |



<!-- ========== vue-panels.md ========== -->
## Summary

**25 hosts every panel in the game**: a Vue 3 DOM overlay above the Phaser canvas,
carrying seven panels — bag, equipment, attributes, stance, essence, loot filter,
settings — and the single snapshot channel between them and the rules.

**It does four things:**

1. **Publish snapshots.** A throttled publisher (`shallowRef` + `markRaw`) hands
   the component tree the new `SliceMap` a pure function returned. **A panel never
   reads `GameState` directly** — it reads a snapshot. This is the system's whole
   architecture, and the enforcement point for "the UI does not own game state".
2. **Collect intent.** A click becomes a call into an upstream pure function
   (`spendPoint` / `respec` / `setStance` / `dismantle` / `tierUp` / the discard
   path / the submit path). **The UI writes no slice.**
3. **Hold the prohibitions.** Every GDD this system serves carries a "forbidden
   UI behaviour" list — no scoring, no recommendations, no better/worse badges,
   no showing the reward for waiting. **25 is the only place those are enforced.**
4. **Build two layouts.** Desktop is complete; **phone is an inbox** (art bible
   §7.3 conflict 2, already ruled) — on phone the player reads the return summary,
   opens chests, reads the diagnosis, and submits **a build already decided on
   desktop**. **The gear comparison column exists on desktop only.**

**It explicitly does not:** compute any game value (all upstream), own the return
summary screen (21), own the diagnosis screen (17), own the boot-failure message
(20), or do any networking.

> **Quick reference** — Layer: `Presentation` · Priority: `Stage B` · Key deps: `equipment-and-statblock, failure-diagnosis, return-summary-panel`

## Detailed Design

### Core Rules

**R1 — A panel does not hold game state; it holds a snapshot reference.**

```ts
publish(snapshot: SliceMap): void   // throttled, at most once per frame
```

Components read from `snapshot`, **never from `GameState`**. A component that
imports the state module is a bug.

**R2 — Intent goes through pure functions; the UI writes no slice.**

| Player action | Interface called | Owner |
|---|---|---|
| Equip / unequip | `equip()` / `unequip()` | 8 |
| Submit build | `submit()` | 8 |
| Attribute `+` | `spendPoint(attr, +1)` | 12 |
| Reset | **`respec()` — one call returns every point** | 12 — **〔BLOCKED〕 signature not pinned** |
| Change stance | `setStance(stance)` | 14 |
| Dismantle one item | `dismantle(item)` | 13 |
| Tier up | `tierUp(spec)` | 13 |
| Discard one item | remove (does **not** go through `admit`) | 19 |
| Change filter | `setFilter(preset)` | 9 |
| Volume / mute | `setVolume(bus, v)` / `setMuted(b)` | 30 (undesigned) |

**R3 — Seven panels; bag and equipment may sit side by side.**
`bag`, `equipment`, `attributes`, `stance`, `essence`, `filter`, `settings`.
**`bag` + `equipment` may be open together** — judging needs the candidates and
the three equipped pieces in view at once.
Every other panel is exclusive: opening one closes the side-by-side pair.

**R4 — Panel open/close is in-memory state and is never saved.**
It does not write the `session` slice. **Reason**: it is not a decision a player
needs to keep across sessions, and adding a field to `session` costs a migration
chain for no gain.

**R5 — Two layouts, chosen by viewport width.**
`>= 768 px` → desktop (side-by-side allowed, comparison column present).
`< 768 px` → phone (single panel, **no comparison column**, full-width buttons).

**R6 — A panel computes no value; it only formats.**
Names, units, alignment and splitting are the panel's job; **every value is read
from the snapshot**. Accumulating essence, re-deriving stats or inferring rarity
inside a panel is forbidden.

**R7 — The prohibitions are enforced here, panel by panel against their source GDD.**

| Prohibition | Source |
|---|---|
| No gear score, no "better / worse" badge, no auto-equip | 8, 9 |
| No "recommended allocation"; no respec confirmation dialog | 12 |
| No "recommended stance"; no auto-switch before a boss | 14 |
| No "which to dismantle"; no showing the reward for waiting | 13 |
| No "loss after 30"; no sorting chest opening by rarity | 11 |
| "Tier-up does not raise armour penetration" must be stated | 13 |
| The unsaved state must be conspicuous | 12 |
| The filter must always show the current band, plus the "band 0 + legendary = never drops" warning | 9 |
| Failure messages never auto-dismiss; no "saved" notices | 20 |
| No prediction of the submit outcome — no "stronger now", no "this should pass", no win rate (the result lives in 15, not here) | Pillar 5 |

### States and Transitions

| State | Enter | Leave |
|---|---|---|
| **world** (no panel) | every panel closed | open any panel |
| **pair** (bag + equipment) | both open | close either → the other stays single; open a third → close both first, then open it |
| **single** (one panel) | open a panel that is not bag/equipment | close → world |
| **phone-single** | open any panel on phone | close → world |

**Invariants**: at most one side-by-side group at a time; **`pair` is unreachable
on phone**; every state has an exit.

### Interactions with Other Systems

| System | Direction | Reads | Writes (via pure functions) |
|---|---|---|---|
| 8 equipment-and-statblock | hard upstream | `currentBuild`, `submittedBuild.block`, `submittedAt` | `equip` / `unequip` / `submit` |
| 9 loot-and-auto-pickup | hard upstream | `filterPresets`, `RARITY_WEIGHTS`, `filteredOut` | `setFilter` |
| 11 chest-system | hard upstream | `queue`, `pending` | "open all" |
| 12 attribute-points-and-respec | hard upstream | `unspentPoints`, `points` | `spendPoint` / `respec` |
| 13 essence-and-dismantle | hard upstream | `essence.value`, item `spec` | `dismantle` / `tierUp` |
| 14 companion-and-stances | hard upstream | `stance`, `STANCE_DEFS` | `setStance` |
| 17 failure-diagnosis | soft upstream | the whole `Diagnosis` (the diagnosis screen's spec lives in 17) | none |
| 19 bag-cap | hard upstream | `bag.items`, `bag.capacity` | discard |
| 20 save-persistence | hard upstream | the four failure messages | none (renders the message) |
| 21 return-summary-panel | hard upstream | 21's `SummaryView` | none |
| 30 audio-state-cues | soft downstream | — | `setVolume` / `setMuted` |

**17 is a soft upstream on purpose**: the diagnosis screen's layout is specified
by system 17, not here. 25 only renders the consumer side inside a panel; it does
not define that screen.

## Formulas

**This system defines no game value.** Every gameplay number lives upstream.
It defines three UI timing/layout rules, because leaving them undefined lets each
implementer invent a different one.

### F1 — Publish throttling

The publish-throttle formula is defined as:

`publishIntervalMs = max(frameMs, MIN_PUBLISH_MS)`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `frameMs` | int | 8–34 | measured from the render loop | current frame interval |
| `MIN_PUBLISH_MS` | int | **16** | constant | one tick at 60 Hz; publishing more often buys nothing |

**Output Range:** 16–34 ms. At most one publish per frame, so a logic loop
running faster than the render loop cannot publish repeatedly.

**Why it is needed:** 18's simulation runs at 60 Hz while the UI only needs to
follow rendered frames. Without throttling, Vue's reactivity invalidates between
logic frames — with 60 items in a bag panel that is a measurable stutter.

### F2 — Layout breakpoint

The layout-breakpoint formula is defined as:

```
layout = 'desktop'  if viewportWidth >= BREAKPOINT_PX
layout = 'phone'    otherwise
```

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `viewportWidth` | int | 320–3840 | `window.innerWidth` | CSS px |
| `BREAKPOINT_PX` | int | **768** | constant | same value as 21's UX spec |

**Output Range:** two discrete values. **Boundary:** exactly 768 → desktop.

**Why 768:** 21's UX spec already uses 768 as the phone/desktop divide
(`return-summary.md`: phone wireframe 380–430 px, desktop ≥768). 25 reuses that
value and **introduces no second breakpoint** — two breakpoints produce a
700 px-wide window that is neither layout.

### F3 — Side-by-side column width

The pair-column formula is defined as:

`pairColumnWidth = (panelContentWidth − GUTTER_PX) / 2`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `panelContentWidth` | int | 768–3840 | measured by the layout | usable panel width |
| `GUTTER_PX` | int | **24** | constant | gap between the two columns |

**Output Range:** 372–1908 px. **Boundary:** at `viewportWidth = 768` each column
is 372 px — **the lowest bound at which side-by-side still works**.

> **This is the section's real finding.** 768 px is both the layout breakpoint
> and the side-by-side floor. At exactly 372 px per column the comparison table
> still fits (art bible §7.3 conflict 2 sized the four fields — label + left
> value + right value + delta — against 380–430 px phone width and ruled that
> layout unworkable *there*); below 372 px it would not. So 768 is the correct
> breakpoint, but it is also the point where the design has **no margin left**.
>
> **A separate unresolved issue applies here**: art bible §7.3 **conflict 1** is
> still undecided — line height and maximum line width for long text (item
> descriptions, diagnosis notes) have never been defined, and a 372 px column of
> item text is exactly where that gap bites. Recorded as design debt in Open
> Questions; it is art bible's to rule, not this GDD's.

**Feasibility assertion.** `pair` is reachable only when the derived column width
is at least `PAIR_MIN_COLUMN_PX`:

```
pairReachable = (pairColumnWidth >= PAIR_MIN_COLUMN_PX)
```

`PAIR_MIN_COLUMN_PX = 372` is the width at which the comparison table's four
fields still fit above the 14 px type floor. With the current knobs the two
bounds coincide exactly (`(2 × 372) + 24 = 768`), so **`pairReachable` and
`layout === 'desktop'` are the same predicate today, and the design has zero
margin between them** — see Tuning Knobs' coupling invariant.

## Dependencies

### Upstream — hard (the system cannot work without it)

| System | Provides | Status |
|---|---|---|
| 8 equipment-and-statblock | `currentBuild`, `submittedBuild`, `equip` / `unequip` / `submit` | ✅ Designed |
| 9 loot-and-auto-pickup | `filterPresets`, `RARITY_WEIGHTS`, `setFilter` | ✅ In Review |
| 11 chest-system | `queue`, `pending`, chest opening | ✅ Designed |
| 12 attribute-points-and-respec | `spendPoint`, **`respec` (〔BLOCKED〕)** | ✅ Designed |
| 13 essence-and-dismantle | `essence.value`, `dismantle`, `tierUp` | ✅ Designed |
| 14 companion-and-stances | `stance`, `setStance` | ✅ Designed |
| 19 bag-cap | `bag.items`, `bag.capacity` | ✅ Designed |
| 20 save-persistence | the four failure messages | ✅ Designed |
| 21 return-summary-panel | `SummaryView` | ✅ In Review |

### Upstream — soft (enhances, does not block)

| System | Provides | Status |
|---|---|---|
| 17 failure-diagnosis | `Diagnosis` (the diagnosis screen's spec lives in 17) | ✅ In Review |
| 30 audio-state-cues | the implementation behind `setVolume` / `setMuted` | ❌ **Undesigned** |

### Downstream

| System | Depends on what | Status |
|---|---|---|
| 31 onboarding | panels as the landing points for guidance | ❌ Undesigned |

### What 25 requires of its upstreams

| Upstream | Obligation | State |
|---|---|---|
| **12** | Export `respec()` so one call returns every point | ❌ **Not pinned** → E3, OQ1 |
| **9** | Define how the three `filterPresets` fields map to the bitmask | ✅ Present |
| **13** | Author the "tier-up does not raise armour penetration" copy; 25 renders, never writes it | ✅ Present (E6) |
| **20** | Author the four failure message semantics; 25 does not write them | ✅ Present |

### What 25 promises its upstreams

| Downstream | Promise |
|---|---|
| 8 / 12 / 14 / 13 | **Always writes through pure functions**, never touches a slice directly |
| 20 | Panels **write no save**; open/close state never enters `session` |
| 21 | Does not re-implement the return summary screen |
| 17 | Does not re-implement the diagnosis screen |

---

### ⚠ Toolchain risks — handed to `technical-director`, not solved here

**None of these is a UI design question, and each can stop 25 from compiling or
from being verified at all:**

| # | Risk | Evidence | Impact |
|---|---|---|---|
| **T1** | **TypeScript 7 has no JavaScript API**, and the Vue SFC toolchain needs one | `docs/engine-reference/web/breaking-changes.md` explicitly recommends installing both 6.0 and 7.0 | 25's build may not start |
| **T2** | **`@vitejs/plugin-vue` is installed but not registered in `vite.config.ts`** | `.claude/docs/technical-preferences.md`: "not yet wired — nothing imports them" | `.vue` files **do not compile today** |
| **T3** | **`tsconfig.json` does not check `.vue`** | `include:["src"]` + `types:["vite/client"]` | A panel's TypeScript errors are invisible to CI |
| **T4** | **No UI engine reference exists** | `docs/engine-reference/web/modules/` **does not exist** | Feasibility never checked against the pinned engine |

**Owner: `technical-director` + `devops-engineer`.** This GDD records and points
at them; it does not decide the fix. **All four must be resolved before 25's
first story can start** — T2 in particular means there is currently no way to
build a panel at all.

## Tuning Knobs

| Knob | Current | Safe range | What it affects | Too high | Too low |
|---|---|---|---|---|---|
| `MIN_PUBLISH_MS` | 16 | **8–34** | Panel refresh rate | Under frame drops, publishing stays at 60 Hz and desyncs from rendering | Publishing several times per frame; stutter with 60 items |
| `BREAKPOINT_PX` | 768 | **700–900** | Desktop/phone switch point | Phone users get the desktop layout and the comparison column will not fit | Desktop users are demoted to the inbox and lose the ability to judge |
| `GUTTER_PX` | 24 | **16–32** | Gap between the two side-by-side columns | Columns too narrow; the comparison table's four fields squeeze | The two columns read as one block |
| `PAIR_MIN_COLUMN_PX` | 372 | **340–420** | Lowest workable column width in `pair` | — | Below 340 the four fields no longer fit above 14 px |

### The coupling invariant (the important part)

**`BREAKPOINT_PX` and `PAIR_MIN_COLUMN_PX` constrain each other:**

```
BREAKPOINT_PX >= (2 × PAIR_MIN_COLUMN_PX) + GUTTER_PX
```

Today: `768 >= (2 × 372) + 24 = 768` — **exactly equal, zero margin.**

**Changing either one alone breaks the inequality:**

- `BREAKPOINT_PX = 800` → `pair` becomes unreachable between 768 and 800, so the
  rule contradicts itself.
- `PAIR_MIN_COLUMN_PX = 380` → requires `BREAKPOINT_PX >= 784`.

**This invariant must be written as an assertion in code, not only in this
document.** A tuning pass that moves one knob without the other produces a layout
whose two rules disagree, and nothing at runtime would report it.

> It also holds only **for now**: F3 already notes that art bible §7.3 conflict 1
> (line height and maximum line width for long text) is undecided. If that ruling
> raises the minimum readable column width, `PAIR_MIN_COLUMN_PX` moves up and this
> equation must be recomputed — together with `BREAKPOINT_PX`.

## Cross-References

| # | Reference | Content |
|---|---|---|
| **X1** | 8 equipment-and-statblock | `submittedBuild` is written only by `submit()`; 25 is its only caller |
| **X2** | 12 attribute-points E7 | The unsaved marker — 25 renders it: "changed without submitting is the same as not changed" |
| **X3** | 12's `respec` | **〔BLOCKED〕** the "one call returns every point" signature is not pinned (E3 / OQ1) |
| **X4** | 13 E6 | "Tier-up does not raise armour penetration" must be stated — 25 renders, never authors it |
| **X5** | 9's two required visible states | The band is always shown; band 0 + legendary filter = never drops |
| **X6** | 11's forbidden UI behaviours | Do not show a "loss after 30"; do not sort chest opening by rarity |
| **X7** | 19's full-bag marker | A continuous state; side-by-side may not hide it (E6) |
| **X8** | 20's "no auto-dismiss" | A failure notice must be dismissed by the player |
| **X9** | 21's `SummaryView` | 25 reads the contract, never `AbsenceOutcome` |
| **X10** | art bible §7.3 conflict 1 | **Undecided**: line height and maximum line width for long text — blocks 25's visual sign-off |
| **X11** | art bible §7.3 conflict 2 | Ruled: phone is the inbox, the comparison column is desktop-only |
| **X12** | 17's diagnosis screen | 25 renders the consumer side; **17 has no UX spec yet** |
| **X13** | 20's boot-failure screen | **No UX spec**; 25 only renders the `failure-message` pattern |
| **X14** | 30 audio-state-cues | **Undesigned**; the two sliders and mute belong to it |

## Acceptance Criteria

**Coverage map**: R1–R7 (seven rules) + F1–F3 (three formulas) + E1/E3/E5 (the
three decision-bearing edge cases). 22 criteria, five groups.

### Publish and state (R1, R2, R4, F1)

1. **GIVEN** a panel component, **WHEN** its import graph is inspected, **THEN**
   it **imports no state module**, only snapshot types. 〔Unit〕
2. **GIVEN** the player clicks "equip", **WHEN** the call is inspected, **THEN**
   only `equip()` was called and **no slice was assigned directly** (read-only
   proxy + spies). 〔Unit〕
3. **GIVEN** simulation advances at 60 Hz while rendering runs at 30 fps,
   **WHEN** observed for one second, **THEN** `publish` is called **no more often
   than one call per frame** (F1). 〔Unit〕
4. **GIVEN** a panel is opened, closed and reopened, **WHEN** the save is
   inspected, **THEN** the `session` slice is **unchanged** (R4). 〔Unit〕

### Layout (R3, R5, F2, F3, E1)

5. **GIVEN** a 1024 px viewport, **WHEN** bag and equipment are both open,
   **THEN** they sit side by side with each column `(1024 − 24) / 2 = 500` wide.
   〔UI〕
6. **GIVEN** the viewport is exactly 768 px, **WHEN** the layout is evaluated,
   **THEN** `layout == 'desktop'` and `pair` is reachable (the bound is
   inclusive). 〔Unit〕
7. **GIVEN** a 767 px viewport, **WHEN** the layout is evaluated, **THEN**
   `layout == 'phone'` and **no comparison-column element exists** (it is not
   merely hidden). 〔UI〕
8. **GIVEN** `pair` is open, **WHEN** the viewport shrinks to 767 px, **THEN**
   the bag closes, equipment stays, and the state becomes `phone-single` (E1).
   〔UI〕
9. **GIVEN** E1 has happened, **WHEN** the viewport returns to 1024 px,
   **THEN** the bag **does not reopen on its own**. 〔UI〕
10. **GIVEN** any combination of the knobs, **WHEN**
    `BREAKPOINT_PX >= 2 × PAIR_MIN_COLUMN_PX + GUTTER_PX` is evaluated,
    **THEN** the assertion holds; **if it fails, the build fails**. 〔Unit〕

### Phone boundary (R5)

11. **GIVEN** the equipment panel on phone, **WHEN** the player attempts to equip
    or unequip, **THEN** the control is unavailable (read-only) and the **submit
    button remains available**. 〔UI〕
12. **GIVEN** the phone layout, **WHEN** the panel list is evaluated, **THEN**
    the other six panels' write actions are **all available**. 〔UI〕

### Prohibitions (R7)

13. **GIVEN** two items with different values in the bag, **WHEN** the comparison
    column renders, **THEN** **no** "better / worse" badge, score, or automatic
    sort appears. 〔UI〕
14. **GIVEN** the attributes panel, **WHEN** `unspentPoints > 0`, **THEN** a `+`
    control exists and **no "recommended allocation"** text appears. 〔UI〕
15. **GIVEN** the attributes panel, **WHEN** reset is clicked, **THEN** **no
    confirmation dialog** appears. 〔UI〕
16. **GIVEN** the stance panel, **WHEN** the current stance is checked,
    **THEN** exactly one is selected and there is **no "none" option**. 〔Unit〕
17. **GIVEN** the essence panel, **WHEN** the tier-up control renders,
    **THEN** its copy states that tier-up **does not raise armour penetration**.
    〔UI〕
18. **GIVEN** the filter panel, **WHEN** it renders, **THEN** the current band is
    **continuously visible**, and when `lootBand == 0` with legendary selected
    the **never-drops warning** is shown. 〔UI〕
19. **GIVEN** the bag at 60/60 while `pair` is open, **WHEN** the full-bag marker
    is checked, **THEN** it is **still visible** (E6). 〔UI〕

### Edge cases (E2, E3, E5)

20. **GIVEN** a panel scrolled to the middle, **WHEN** one snapshot publishes,
    **THEN** `scrollTop` **is unchanged** (E2). 〔Unit〕
21. **GIVEN** system 12 has not yet exported "return every point in one call",
    **WHEN** the reset button renders, **THEN** it is **disabled with a visible
    reason** and **emits no** `spendPoint` call (E3). 〔Unit〕
22. **GIVEN** two identical items in the comparison column, **WHEN** the delta
    cells render, **THEN** each is `—` — **not `0`** and **not blank** (E5).
    〔Unit〕
23. **GIVEN** the player clicks submit, **WHEN** the UI feedback is inspected,
    **THEN** there is **only** a quiet "submitted" acknowledgement — **no**
    outcome prediction, **no** "stronger", **no** win probability (Pillar 5:
    the result lives in 15). 〔UI〕

## Open Questions

| # | Question | Owner | Blocks what |
|---|---|---|---|
| **OQ1** | Does system 12 export `respec()` as "one call returns every point"? | `lead-programmer` + 12 | **The Reset button is unusable** (E3) |
| **OQ2** | Four toolchain items (T1–T4) — TS 7 dual install, Vue plugin registration, tsconfig coverage, no UI engine reference | **`technical-director` + `devops-engineer`** | **25's first story cannot start** |
| **OQ3** | Line height and maximum line width for long text (art bible §7.3 conflict 1) | `art-director` | Visual sign-off on item descriptions and diagnosis notes |
| **OQ4** | Neither 17 nor 20 has a UX spec; 25 can only render their GDD semantics | `ux-designer` | Layout, focus and screen-reader semantics for those two screens |
| **OQ5** | 30 is undesigned, so the two volume sliders and the mute control have no implementer | `audio-director` + 30 | Delivery of the settings panel |
| **OQ6** | `BREAKPOINT_PX = 768` and `PAIR_MIN_COLUMN_PX = 372` have **zero margin**; moving either one alone breaks `pair` | `ui-programmer` | The invariant must be an assertion in code |
| **OQ7** | `PAIR_MIN_COLUMN_PX = 372` is **derived, not measured** — it assumes four fields fit above 14 px | `ux-designer` | Does not hold until measured on real hardware |
| **OQ8** | Does 25 need an English companion? (the project requires bilingual prose) | `ux-designer` | Pre-Production gate |

> **OQ2 is the only true blocker.** T2 means that today **there is no way to
> build a panel at all** — `@vitejs/plugin-vue` is installed but not registered,
> so a `.vue` file will not compile. That is a toolchain problem, not a design
> one, and it belongs to `technical-director`.



<!-- ========== xp-and-levels.md ========== -->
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
