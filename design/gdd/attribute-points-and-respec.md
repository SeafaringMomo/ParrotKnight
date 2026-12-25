# Attribute Points and Respec

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-04
> **Last Verified**: 2026-12-04
> **Creative Director Review (CD-GDD-ALIGN)**: **CONCERNS 2026-12-04** — Phase 5 run in-session. Pillar 4 is served by R4 (free, unlimited, total respec removes the irreversible-bet failure mode that concept line 182 names), Pillar 3 by R6 (allocation lands in `submittedBuild`, so it changes the next boss check), Pillar 6 by E5 (at `level_cap`, XP stops but judgement does not — respec still works). Anti-pillars hold: no auto-allocation, and no respec confirmation dialog, which would imply a cost that does not exist. **One concern, recorded as OQ1/X4**: `POINT_VALUE = 2` (the user decision at the time) would have driven band 2 to **200** total attribute points, past system 4's verified 141/151/161, and made level a **39%** strength share against gear's **36%** — the axis inverts against Pillar 4. **Resolved 2026-12-25 by C-1: `POINT_VALUE = 1`, giving 141/151/161 exactly (50 base + 19/29/39 points + 72 gear), so the wall sweep needs no re-run and gear holds 51%/48%/45%.**
> **Implements Pillar**: Pillar 4「你的配装是答案」——加点是一个可撤销的选择，不是一次性押注；Pillar 3「变强要改变结果」——每一点都必须落到一个会改变结局的属性上

## Summary

本系统把系统 7 的 `unspentPoints` 变成一份**可撤销的属性分配**，并定义系统 8 的 `submittedBuild.points` 那个「没人定义的形状」。它只做三件事：花点、退回、把结果交给系统 8 组装。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `attributes-and-derived-stats`（5）、`xp-and-levels`（7）、`equipment-and-statblock`（8）

## Overview

系统 7 数等级、发点数，但**不决定点数花在哪**。本系统接管那一半：玩家把 `unspentPoints` 分配到四个属性上，随时可以**全部退回**重分（免费 respec，概念第 182 行），分配结果作为 `submittedBuild.points` 交给系统 8 与装备一起合成 `StatBlock`。

它有三个职责，每一个都对应别人的一个空洞：

1. **花点。** 每点给对应属性 **+1**（C-1 裁定 2026-12-25）。分配结果存在 `equip` 片内 —— 但那片归系统 8，所以本系统**通过 `spendPoint` / `respec` 接口写入，不直接写片**（同系统 7 的 `spendPoint` 模式）。
2. **退回。** respec 把**全部**已花点数退回 `unspentPoints`，一次重分。**不降等级、不收费、不限次数**（概念第 182 行：单机、无货币、无死亡，永久软锁没有出口就是软锁）。
3. **交出形状。** 系统 8 的 OQ1 明确写着「系统 12 的加点如何进入 Boss 检验？那个形状现在没人定义」。本系统就是那个定义：`submittedBuild.points = {POW, SPD, RES, VIT}`，每项是该属性**从加点得到的点数**（不是最终值）。

**它明确不拥有**：等级与 XP（→ 7）、属性如何合成 `StatBlock`（→ 5）、装备的形状（→ 3）、`submittedBuild` 的组装与写入（→ 8）、Boss 检验（→ 15）。

**三条要记住的边界。**

- **每点 +1，且这不是随手取的数。** 它让 band 0/1/2 的总属性点恰为 **141/151/161**（基值 50 + 加 19/29/39 + 装备 72）—— **正是系统 4 验证过三墙互逆的那三个采样点**，所以三墙互斥无需重跑。等级占比 13%→24%，装备始终 45%+，与 Pillar 4「配装是答案」一致。旧值 2 会让 band 0 达 160，越过验证过的 band-2 上限 161，三级阶梯塌掉（C-1，2026-12-25 裁定）。
- **不设单属性上限。** 用户裁定 2026-12-04。代价是 19 点全投 POW 会让伤害相对基值涨 **5–10 倍**（视敌人护甲而定），而其余三属性形同虚设——这与系统 5 F6 的「五个可辨选择轴」直接冲突。同样是**已记录的风险**（OQ3），不是被忽略的细节。
- **respec 免费且无次数限制**，所以「选错了」不存在。这是 Pillar 4 的机制，不是便利功能。

## Player Fantasy

**定位 `[C] both`**。`Category: Progression`，按 `/design-system` 落到 **Progression/XP/skills** 行：主 `game-designer`，辅 `systems-designer`（曲线）、`economy-designer`（汇）。已经过 `creative-director` 的镜头。

**一句话幻想**：**「我可以反悔。」**

**玩家时刻**：卡在 Boss 10 前。诊断屏说「Boss 的回血压过了你的 DPS」。玩家点 respec，29 点全部退回，把 POW 从 40 拉到 90，关掉屏幕，重新提交。**没有任何惩罚，没有任何确认对话框在问「你确定吗」。**

**为什么幻想是「反悔」而不是「养成」**：这个项目里没有竞技、没有货币、没有死亡。一个不可撤销的加点在这种环境下**只会制造软锁**，而且会污染症状判断——玩家分不清「是我装备不对还是我点错了」（概念第 182 行）。所以幻想不是「我培养了一个角色」，而是**「我的判断可以试错」**。这正是 Pillar 4「你的配装是答案，每个选择都有代价」的补集：**选择的代价在结果上，不在不可逆上。**

**三个锚点之间的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「我在养成一个角色」 | ❌ | 不可逆的养成会制造软锁，且污染诊断 |
| **「我的判断可以试错」** | ✅ **首要** | 唯一同时属于玩家判断与 Pillar 4 的动词 |
| 「点数很珍贵」 | ❌ | 珍贵会鼓励查攻略而非自己判断 |

**幻想对设计提出的要求**：

| 要求 | 落在哪 |
|---|---|
| respec 必须**免费且无限制** | R4：不收费、不限次数、不降等级 |
| 分配必须**立刻可验证** | R6：分配直接进 `submittedBuild`，下次提交即生效 |
| 「选错」必须**不产生永久后果** | R4：全部退回 |
| 分配结果必须**对系统 15 可读** | R5：定义 OQ1 的形状 |

**这个幻想不承诺什么**：它**不**承诺「点多就一定过关」。等级给的是属性，属性的效果由系统 5 决定，能不能过关由系统 6/15 决定（系统 7 第 81 行已作同样声明）。系统 6 的 E1 已证明：输出不足时防御属性救不了你。

**镜头备注（game-designer / systems-designer）**：game-designer 指出，若 respec 有一小时冷却或一次费用，玩家会在「先查攻略」与「先试试」之间选前者，而整个 Pillar 4 要测的正是后者。systems-designer 指出，**加点每点的价值会把总属性点推出系统 4 的验证范围**，所以这个数不能按「感觉合适」定。**C-1 已裁定为 1，三个 band 落在 141/151/161，在验证范围内。**

## Detailed Design

### Core Rules

**R1 — 每点给对应属性 +1。**

```
POINT_VALUE = 1
```

一点 `unspentPoints` 投入某属性，该属性从加点获得的加值为 `1`。四属性 `POW / SPD / RES / VIT`（系统 5 的四个）。

> **这个 1 是 C-1 的裁定结果（2026-12-25），不是默认值。** 它让 band 0/1/2 的总属性点恰为 **141/151/161** —— 系统 4 验证过三墙互逆的那三个采样点。旧值 2 让 band 2 达 200、band 0 达 160（越过验证过的 band-2 上限 161），三 band 阶梯塌掉。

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
| 系统 8 的 `compose` 是**唯一**折入 `points × POINT_VALUE` 的地方（C-2），系统 5 不再加 | 加点被加两次（`POINT_VALUE` 实际变成平方） |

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
| `POINT_VALUE` | int | 1 | constant（本系统） | 每点加值 |

**Output Range:** 0 … `(level − 1)`（band 2 上限 39）。
**Example:** band 1，`points.POW = 29` → `29 × 1 = 29` 点 POW。

**边界:**

| 输入 | 结果 |
|---|---|
| `points[attr] = 0` | 0（该属性只有基值与装备） |
| 全部 39 点投 POW（band 2） | 39 → 总 POW `12 + 39 + gear`（`POINT_VALUE = 1`），见 OQ3 |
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
| `BASE_SUM` | int | **50** | 系统 5（12+10+8+10+**10**） | 基值总和（含 `BASE_HP`，见 C-1） |
| `GEAR_TOTAL` | int | **72** | 系统 3（**24** × 3 部位） | 装备总预算（24/部位，2026-11-27 修订） |

**Output Range:** 13% … 24%（`POINT_VALUE = 1`）。
**Example:** band 2、`POINT_VALUE = 1` → `39 / 161 = 24%`。

**边界:**

| 输入 | 结果 | 总属性点 |
|---|---|---|
| band 0 | 19 / 141 = **13%** | 141 |
| band 1 | 29 / 151 = **19%** | 151 |
| band 2 | 39 / 161 = **24%** | 161 |

> **三行的总数 141 / 151 / 161 恰好等于系统 4 验证过三墙互逆的那三个采样点。** 这不是巧合，是 `POINT_VALUE = 1` + 正确的基值/装备预算带来的结果 —— 也是 C-1 裁定改回 1 的直接理由。旧稿的 113/133 是拿过期的 `BASE_SUM 40` 与 `GEAR_TOTAL 54` 算的。

> **这条公式不是游戏规则，是诊断。** 它存在的唯一目的是让选值可被看见。旧稿在 `POINT_VALUE = 2` 下算出 band 2 等级占 45%、装备只占 31%，**后期等级压过配装**，与 Pillar 4「你的配装是答案」相反 —— 这个反对意见就是 C-1 裁定改回 1 的依据。**改回 1 后 band 2 为 24% 等级 / 45% 装备**，取向与 Pillar 4 一致。这个数应该出现在 Stage A 的校准表里，而不是等玩家发现「我不用管装备，堆属性就行」。


## Edge Cases

### E1 — `unspentPoints = 0` 时调用 `spendPoint`

**若玩家花光了所有点再点「+」**：**拒绝**（`no-points-to-spend`），状态不变。

**处置**：不是静默忽略，也不是自动 respec。UI 应把「+」置灰；但即使 UI 出错，规则层必须拒绝——**点数是强度，一个可以变成负数的计数器会让整个守恒式失效**。

### E2 — 玩家从没花过点

**若 `unspentPoints = level − 1`、`points` 全零**：合法状态，守恒式成立（`19 + 0 = 20 − 1`）。

**处置**：系统 7 的 E5 已把这种状态定为合法（「玩家选择不花」）。本系统不催促、不自动分配（反支柱：无自动加点）。代价只是「现在穿不了更好的装备」，而 respec 免费（Pillar 4），所以没有浪费。

### E3 — respec 后立刻重分

**若玩家 respec 后把 19 点全投 VIT**：合法。`unspentPoints` 从 19 降到 0，`points.VIT = 19`。

**处置**：**允许，无限次**。这是 Pillar 4 的机制。系统 5 F6 的「五个可辨选择轴」是**设计意图**，不是规则约束——本系统不设单属性上限（用户裁定 2026-12-04）。若这种极端分配能过墙，那是 OQ3 要记录的风险，不是要在这里悄悄加密规则。

### E4 — 读到违反守恒式的存档

**若 `unspentPoints + Σpoints ≠ level − 1`**：**拒绝为 `slice-malformed`**，不静默修正。

**处置**：两个方向都要拒。

| 偏差 | 含义 | 为什么拒绝 |
|---|---|---|
| 左边**更小** | 有 `spentPoints` 没记录（作废的 respec、或直接改档） | 玩家「丢」了点，但游戏不知道丢在哪 |
| 左边**更大** | `points` 被清零但 `unspentPoints` 加回去了 | **多发点数**——玩家永久变强，且看不出来 |

> **「左边更大」是本系统最危险的失效模式。** 它不是崩溃，是**静默变强**。系统 7 的 `parse` 查上界（`unspentPoints ≤ level − 1`），对这种情况**查不出来**——`unspentPoints` 完全合法，只是 `points` 被清零了。所以等号校验必须由本系统或系统 8 的组装承担，不能指望 7。

### E5 — 等级上限处 respec

**若 `level = levelCap`（band 0 的 20 级）且已花 19 点，玩家 respec**：`unspentPoints` 回到 19，`points` 清零。

**处置**：合法。撞顶后 XP 不再累积（系统 7 R4），但**已有点数可以任意重分**。这正是 Pillar 6 的要求：卡关时等级这条路被关掉，但**判断这条路不被关掉**——玩家仍然可以改变分配去试不同的墙。

### E6 — 分配在战斗中途改变

**若玩家在队伍推进中途打开加点界面并花点**：`points` 与 `unspentPoints` 立即改变，**但当前 `StatBlock` 不变**（R6）。

**处置**：新分配在下一次提交配装时生效。这防止「战斗开到一半改属性」——离线推进要求配装在推进过程中恒定，否则同一个 tick 内前后两场战斗用不同属性，C-3 的复现性失效。

### E7 — 提交了配装但没重新提交

**若玩家改了加点但没点「提交」**：`submittedBuild.points` 仍是旧的，队伍按旧分配继续。

**处置**：**这是设计**。`submittedBuild` 是快照，不是实时视图。UI 必须显示「有未提交的改动」，否则玩家会以为改了就生效（系统 8 的 `submittedBuild` 存在正是为这个区分）。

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
| 系统 8 的 `compose` 是**唯一**折入 `points × POINT_VALUE` 的地方（C-2），系统 5 不再加 | 加点被加两次（`POINT_VALUE` 实际变成平方） |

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
| `POINT_VALUE` | **1** | 本系统（用户裁定 2026-12-25，C-1） | **1 … 2** | 2 让 band 2 达 200、band 0 达 160 —— band 0 越过验证过的 band-2 上限 161，三级阶梯塌掉，且必须重跑墙穷举 | 不能低于 1：加点将毫无效果，Pillar 3「变强要改变结果」不成立 |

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
| **`POINT_VALUE` ↔ 系统 4 的墙穷举** | 系统 4 用 141/151/161 总属性点验证过三面墙互逆。`POINT_VALUE = 1`（配合 `BASE_SUM 50` + `GEAR_TOTAL 72`）让三个 band 恰好落在 **141/151/161**，**在验证范围内，无需重跑**。改这个值必须重跑穷举。 |
| **`POINT_VALUE` ↔ 系统 3 的装备预算** | 装备总预算 **72**（24 × 3 部位）是固定的。`POINT_VALUE = 1` 让等级贡献（39）远低于装备（72），与 Pillar 4「配装是答案」一致。 |
| **`POINT_VALUE` ↔ 系统 7 的 `XP_BASE`** | 若 `POINT_VALUE` 调低，等级带来的强度下降，玩家会更依赖「再挂一天」攒等级——但那撞 `level_cap`，所以实际效果是更依赖装备与 essence。 |

**校准表**（改 `POINT_VALUE` 必须复核）：

| band | 点数 | 加点贡献 | 基值 | 装备 | 总属性点 | 等级占比 | 装备占比 |
|---|---|---|---|---|---|---|---|
| 0 | 19 | 19 | 50 | 72 | **141** | 13% | 51% |
| 1 | 29 | 29 | 50 | 72 | **151** | 19% | 48% |
| 2 | 39 | 39 | 50 | 72 | **161** | 24% | 45% |

> **`POINT_VALUE = 1` 时三个 band 的总数 141 / 151 / 161 与系统 4 验证过的墙采样点逐字相同**，所以三墙互斥无需重跑。**改这个值就必须重跑系统 4 的穷举** —— 这是 C-1 的结论，已取代旧稿「+2 时 172 超出验证范围」那条风险。装备占比 51%→45% 仍高于等级，与 Pillar 4「配装是答案」一致。


## Visual/Audio Requirements

**本系统无直接视听输出。** 属性点是数字，分配是规则层事实。加点界面的表现归系统 25 与系统 17。

**唯一属于本系统的视觉要求是「respec 必须是零摩擦的」**：概念第 182 行把免费 respec 定为 Pillar 4 的机制，所以它在界面上必须**没有确认对话框、没有冷却动画、没有代价提示**。任何「你确定要重置吗？」都在暗示这个操作有代价，而它没有。

**声音**：无。加点音效归 `sound-designer`。

## Game Feel

**部分适用。** `Category: Progression`，本系统有输入响应（点「+」），但**没有实时性**。

「手感」在这里指**试错的流畅度**：从「我看到诊断屏说 DPS 不够」到「我重分了点并重新提交」应该只有几次点击，没有等待。若 respec 需要滚动确认、需要二次验证、或需要等待冷却，玩家就会转而去查攻略——而 Pillar 4 要测的正是「玩家自己判断」。

**不适用的是**：本系统不产生需要反应的时刻，也没有失败状态。分配没有「分错了」——因为可以重来。

## UI Requirements

**本系统有界面**，消费方主要是系统 25。

| 消费方 | 读什么 | 显示什么 |
|---|---|---|
| **25** vue-panels | `unspentPoints`、`points` | 四属性的「+」按钮与已投点数 |
| **25** | 未提交标记 | 「有未提交的改动」（E7） |
| **17** failure-diagnosis | 当前分配 | 诊断措辞（「你的 VIT 偏低」） |

**必须有的界面行为**：

1. **一个「重置」按钮**，一键全部退回——不是逐点撤销
2. **`unspentPoints` 始终可见**——玩家要知道还剩几点
3. **`POINT_VALUE` 可见**——「每点 +1」要写在界面上，否则玩家无法估算分配效果
4. **未提交状态必须显眼**——改了不提交等于没改（E7）

**禁止的界面行为**：

1. **不得有 respec 确认对话框**——它免费且无限，确认框会暗示代价
2. **不得显示「推荐分配」**——反支柱「无自动加点」；任何「推荐」都在替玩家判断
3. **不得在分配时预览「你能打过哪个 Boss」**——那替玩家做了 Pillar 4 要他做的那件事

## Cross-References

### 本次设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `equipment-and-statblock.md` 第 651 行（OQ1） | **已回答**：`submittedBuild.points = {POW, SPD, RES, VIT}`，每项为从加点得到的点数（R2/R5） | ✅ 本文件即答案；OQ1 可关闭 |
| **X2** | `equipment-and-statblock.md` | `equip` 片的组装校验必须包含**守恒式等号**：`unspentPoints + Σpoints = level − 1`。系统 8 目前的 `submittedBuild` 定义没有这条 | ❌ **未落地** |
| **X3** | `attributes-and-derived-stats.md` F5（第 282 行） | **无需改动——已核实。** 系统 5 的 `attr = max(1, floor((base + Σflat) × (1 + Σpct)))`，其 `Σflat` 的变量表已写明「**升级点** + 装备平加词条」（第 289 行）。所以加点通过 `Σflat` 进入，系统 5 不需要新增项。**真正需要确认的是谁算 `Σflat`**：系统 8 的 X1 已定由 8 输出 `Σflat`，那么 `points × POINT_VALUE` 必须在**那一次**加进去，且只加一次。 | ✅ 已核实；⚠ 双乘风险在系统 8 |
| **X4** | `floor-and-boss-definitions.md` | **已闭合 2026-12-25（C-1）。** `POINT_VALUE = 1` 让三个 band 落在 141/151/161，与验证范围逐字相同，穷举无需扩 | ✅ 已闭合 |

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

**③ `POINT_VALUE` 已由 C-1 定回 1（2026-12-25）。** 三个 band 的总属性点恰为 141/151/161，落在系统 4 的三墙验证范围内，穷举无需重跑。旧值 2 让 band 0 达 160、band 2 达 200，两级都超出验证范围 —— 那才是「未验证的」状态，已解除。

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
| **AC2** | `points.POW = 3` → `pointBonus = 3`（`POINT_VALUE = 1`） | 字面量 |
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
| **OQ1** | ~~`POINT_VALUE` 该取多少~~ **已裁定 2026-12-25（C-1）：取 1。** 三个 band 落在 141/151/161，在系统 4 的验证范围内。若 Stage A 实测「堆一个属性」能过墙，那是墙构造或数据的问题，不是这个值的问题。 | — | ✅ 已闭合 |
| **OQ2** | **不设单属性上限的代价有多大？** 19 点全投 POW 让伤害相对基值涨 5–10 倍（视敌人护甲），其余三属性形同虚设。用户裁定不设上限，但系统 5 F6 的「五个可辨选择轴」需要一个下限保护。 | 极端分配是否退化成一个轴 | Stage A；或由系统 5 的边际价值论证回答 |
| **OQ3** | ~~**`points × POINT_VALUE` 由谁加进 `Σflat`，会不会被加两次？**~~ **✅ 已闭合 2026-12-25（C-2）：唯一折点是系统 8 的 `compose(equipped, points, deriveAffixes)`，系统 5 的 F5 不再加 base 也不再加 points。** 双乘风险由签名消除，不是靠约定。 | F1 是否被重复计入 | ✅ 已闭合 |
| **OQ4** | **守恒式等号校验的归属：本系统还是系统 8？** 本系统不拥有片，无法在 `parse` 里校验；系统 8 拥有 `equip` 片但不知道 `unspentPoints`。二者都不完整。需要一个跨片校验点。 | E4 的拒绝能否真正落地 | 系统 8 复审或信封扩展时 |
| **OQ5** | **`POINT_VALUE` 是否该按 band 递减？** 若 band 2 的加点贡献过强，可改为按 band 递减（但点数必须是整数，会变成台阶）。**C-1 已定 1，此问在 1 下不成立**——等级占比仅 24%，无递减必要。 | 后期强度的曲线形状 | ✅ 随 C-1 关闭 |

**不构成 open question 的三件事**（已定）：

- **每点 +1** —— C-1 裁定 2026-12-25，三个 band 落在 141/151/161（系统 4 的验证范围）。
- **respec 全部退回** —— 用户裁定 2026-12-04。
- **不设单属性上限** —— 用户裁定 2026-12-04（OQ2 记录其代价）。

> **OQ4 是一个结构性问题，不是调参。** 守恒式跨两个片，而两个片的 `parse` 都只看得到自己那一半。若没有一个能同时读到 `levels.unspentPoints` 与 `equip.submittedBuild.points` 的校验点，E4 的拒绝就**无处执行**——那意味着本系统最重要的不变量实际上无人把关。这不该被当作「以后再说」。
