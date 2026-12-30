
<!-- ========== attribute-points-and-respec.md ========== -->
## Summary

本系统把系统 7 的 `unspentPoints` 变成一份**可撤销的属性分配**，并定义系统 8 的 `submittedBuild.points` 那个「没人定义的形状」。它只做三件事：花点、退回、把结果交给系统 8 组装。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `attributes-and-derived-stats`（5）、`xp-and-levels`（7）、`equipment-and-statblock`（8）

## Overview

系统 7 数等级、发点数，但**不决定点数花在哪**。本系统接管那一半：玩家把 `unspentPoints` 分配到四个属性上，随时可以**全部退回**重分（免费 respec，概念第 182 行），分配结果作为 `submittedBuild.points` 交给系统 8 与装备一起合成 `StatBlock`。

它有三个职责，每一个都对应别人的一个空洞：

1. **花点。** 每点给对应属性 **+2**（用户裁定 2026-12-04）。分配结果存在 `equip` 片内 —— 但那片归系统 8，所以本系统**通过 `spendPoint` / `respec` 接口写入，不直接写片**（同系统 7 的 `spendPoint` 模式）。
2. **退回。** respec 把**全部**已花点数退回 `unspentPoints`，一次重分。**不降等级、不收费、不限次数**（概念第 182 行：单机、无货币、无死亡，永久软锁没有出口就是软锁）。
3. **交出形状。** 系统 8 的 OQ1 明确写着「系统 12 的加点如何进入 Boss 检验？那个形状现在没人定义」。本系统就是那个定义：`submittedBuild.points = {POW, SPD, RES, VIT}`，每项是该属性**从加点得到的点数**（不是最终值）。

**它明确不拥有**：等级与 XP（→ 7）、属性如何合成 `StatBlock`（→ 5）、装备的形状（→ 3）、`submittedBuild` 的组装与写入（→ 8）、Boss 检验（→ 15）。

**三条要记住的边界。**

- **每点 +2 的代价必须记下。** 它让 band 2 的 39 点等于 **78 点属性**，加上基值 40 与装备 54 共 **172**——**超过系统 4 验证过的墙基线（141/151/161）**，且让等级占强度的 45%、装备只占 31%。这不是错误，是一个**已记录的风险**（OQ2）：它意味着后期等级压过配装，与 Pillar 4 的取向相反。若 Stage A 实测发现「堆一个属性」能过墙，第一个要调的就是这个 2。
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

**镜头备注（game-designer / systems-designer）**：game-designer 指出，若 respec 有一小时冷却或一次费用，玩家会在「先查攻略」与「先试试」之间选前者，而整个 Pillar 4 要测的正是后者。systems-designer 指出，**每点 +2 会让 band 2 的总属性点超出系统 4 的验证范围**，所以这个数必须在 Stage A 重新过一遍墙的穷举，不能按「感觉合适」定下来。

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



<!-- ========== attributes-and-derived-stats.md ========== -->
## Summary

`attributes-and-derived-stats` 是五个原始属性（力 POW / 速 SPD / 韧 RES / 体 VIT / 生命 HP）与它们派生出的战斗数值之间的**唯一换算处**。它不持有装备、不结算战斗、不做 Boss 判定——它只回答一个问题：**给定五个数字，伤害、攻速、护甲减伤、最大生命、减控各是多少。**

它是索引里五个零依赖系统之一，也是**唯一同时被攻击侧和防御侧消费的系统**：系统 6（战斗结算）读它算伤害与挨打次数，系统 8（配装）写它，系统 15（Boss 检验）用它构造墙。三个系统读同一份派生值，所以这里定错一个系数，三条路径一起错。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: None (zero upstream)

## Overview

五个数字，五个问题：

| 属性 | 它改什么 | 它不改什么 |
|---|---|---|
| **力 POW** | 每一刀的伤害 | 攻击多快 |
| **速 SPD** | 两次攻击的间隔 | 每刀多痛 |
| **韧 RES** | 被控制的时间 | 护甲、血量 |
| **体 VIT** | 护甲（进而减伤） | 血量、减控 |
| **生命 HP** | 最大生命 | 减伤、减控 |

伤害结算只有一条式子：`damage = max(1, POW − 敌人护甲 × (1 − 破甲))`。**攻速不进这条式子**——它是另一个乘数，作用在"多久打一次"上。这个分离是本系统的核心决定，理由在 §Formulas 与 §Detailed Design 里：如果攻速也参与伤害，力与速 就退化成同一个属性的两个名字，而 Pillar 4 需要五个属性各有失效情境。

系统对外只暴露一组纯函数：给进五个整数，回来五个派生值（每击伤害基底、攻击间隔毫秒、护甲减伤比例、最大生命、减控比例）。**它不做随机、不读时钟、不碰装备**——那些分别是系统 2、20、8 的事。它必须是纯函数且全整数运算，因为系统 18（离线模拟）会用 1 秒 tick 重放它，任何浮点累积都会让"离线 8 小时"与"在线看 8 小时"对不上（C-3）。

**它明确不拥有的东西**：装备词条怎么生成（系统 3）、配装怎么合成一个 `StatBlock`（系统 8）、敌人护甲/来袭破甲/控制技能是多少（系统 4 的楼层数据）、破甲词条怎么出现（系统 3 的词条池）。本系统只规定**它们进入公式时的位置与单位**。

## Player Fantasy

**玩家不该感觉到"系统 5"。** 他感觉到的是三件具体的事：

1. **换一件装备，刀数变了。** 概念文档第 103 行定了这条：「换装后立刻看到击杀所需刀数变化（阈值反馈，不是百分比）」。属性系统的全部玩家可见输出就是这句话——不是"+12 力"，是"这只怪从 6 刀变 5 刀"。
2. **同一个 Boss，换个形状就过了。** Pillar 4：「两边都有对的时候，否则不是选择，是明显的错误答案」。玩家该有的体验是"我上次堆速打不动它，这次换成力/破甲就过了"，而不是"我数字变大了所以过了"。
3. **死的时候知道自己死于哪条轴。** Pillar 4 条 4 的败因诊断屏要能说"Boss 的破甲穿透了你的防御"——那句话成立的前提是**护甲被来袭破甲削掉时，减伤确实掉了一个可辨的数字**（本改版新增 `incomingPEN` 字段，让这句话成为真机制，而不是笼统地扣血）。同理，"你被控到死"要能追到韧不足、"一刀被秒"要能追到生命不足。

**反幻想**：玩家**不**该在这里做算术。如果玩家开始拿计算器比 `POW 23 vs SPD 22` 哪个好，说明形状差异没做出来，数值差异顶替了判断——那是 Pillar 4 失败的症状，不是成功的标志。

> **这条支柱此前只有宣言，没有机制。** 四处修改让它成立（见 Pillar 4）：词条是形状不是大小、Boss 检验互逆、有 respec、败因诊断。系统 5 是"词条是形状"这条在数学上成立的地方：**每个属性的边际价值必须落在同一量级**，否则"随机分配形状"就会退化成"随机分配强弱"。改版前韧与体完全等价（塌缩成三属性），改版后用三条独立通道（减控 / 护甲 / 生命）恢复五个可辨的选择轴——见 F6 的边际价值论证。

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



<!-- ========== auto-explore-and-encounters.md ========== -->
## Summary

本系统把一层拆成 20 个房间和 10 场遭遇，让时钟自动走完它们，并实现三条地形危害。它是「路自己会走」在时间维度上的执行者：一层约 40 分钟，所以 8 小时缺席恰好跨过 10–13 层、2–3 面墙，不多不少。它也是系统 7 的等级上限能被玩家看到的速率前提——每层 10 场遭遇决定了每级要打多少场。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions`（4）、`counter-rng`（2）

## Overview

此系统把一层拆成 **20 个房间**和 **10 场遭遇**，并让时钟自动走完它们。它是「路自己会走」这条 Pillar 在**时间维度**上的唯一执行者：没有它，离线模拟无从推进；有了它，8 小时的缺席恰好跨越 10–13 层、2–3 面墙，这正是 Pillar 2 的缺席契约所要求的。

它有三个不可交换的职责：

1. **层的解剖。** 房间数与每房间行走时长决定一层要多久走完。锚点 **20 房 × 110 s + 10 遭遇 × 20 s = 40.0 分钟/层**。这个数不是品味，是从 Pillar 2 反推的：缺席只能推进 2–3 次 Boss 检验，Boss 在 5/10/15 层，所以 8 小时必须落在 10–15 层，即每层 **≤ 48 分钟**。**行走本身已占 36.7 分钟**，所以可行区间是 **36.7–48 分钟**（不是 32–48——低于 36.7 在本锚点下不可能达到），对应每场战斗平均 **0–68 秒**。
2. **遭遇的抽取。** 每场遭遇用系统 2 的计数器 RNG 决定排哪套阵容（`slot` × `family`），由 `encounterWeights` 加权。抽取只选**该层 `enemies[]` 里已有的一行**，绝不生成新敌人数值。
3. **地形危害的执行。** 系统 4 只声明「哪层带哪条 hazard」；本系统是**唯一**实现规则的地方——band 1 的狭窄（同一时刻只有一个随从姿态生效）、band 2 的腐蚀（`CORROSION_ONSET_SEC = 20` 秒后护甲减伤减半）。离线与在线调用同一个函数。

**它明确不拥有**：敌人数值（→ 4）、战斗结算（→ 6）、掉落（→ 9）、宝箱触发（→ 11）、楼层推进与停滞探测（→ 16）、`levelCap` 怎么长（→ 7）、随从姿态怎么选（→ 14）。

**两个必须承认的连带后果。**

- 锚点 A 给出每层约 **1.1 个宝箱**（40 min ÷ 36 min/chest），所以「宝箱 30 上限」在 18 小时缺席时刚好封顶——这是概念第 509 行的意图，本系统只负责不破坏它。
- 锚点 A 的 10 场遭遇让 **`level_cap` 的校准有了明确数值**：band 0 从 1 级到 20 级需累计 7,600 XP，若希望正常通关一个 band 时等级落在上限的 80%，则每层需 1,216 XP，即每场遭遇平均 **122 XP**。这个数**归系统 4 的 `EnemyRow.xpReward`**，本系统只把它写成约束（见 §Formulas 与 §Open Questions）。若 `xpReward` 按系统 7 的「40 XP = 一级」字面取 40，band 0 只能到上限的 26%，撞顶永不发生——那正是系统 7 的首要风险。

## Player Fantasy

**定位 `[C] 两者兼有`**。`Category: Gameplay`，按 `/design-system` 路由表走 **Level/world systems** 行：主 `game-designer`，辅 `level-designer`（空间）、`world-builder`（lore）。已过 `creative-director` 镜片。

**幻想一句话**：**「它一直在走。我回来时，它已经站到了走不下去的地方。」**

**玩家时刻**：离开 8 小时。回来打开游戏，队伍停在第 12 层的 Boss 前，背包多了约 442 件东西（过滤后），经验条到了 80%，宝箱 13 个。玩家没有看到任何一场战斗发生——他看到的是一段**已经走完的路**。真正属于他的动作只有一个：判断这 8 小时走出的东西够不够，然后决定改不改配装。

**为什么锚在「走」而不是「打」**：本作的战斗是自动的，也可以离线结算；如果幻想写成「打得很爽」，那就把用户拉回了手动战斗，与 Anti-pillar「无实时操作技能轴」冲突。**「走」是唯一一个既属于离线、又属于玩家掌控的动词**——玩家决定路线（哪层）、节奏（回来多频繁）、以及什么时候停在墙前。

**三个锚点的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「它打得很好看」 | ❌ | 战斗是表现层，不是技能轴；本系统不拥有战斗表现 |
| **「它一直在走，停在墙前」** | ✅ **主锚点** | 唯一同时属于离线模拟与玩家判断的动词 |
| 「这里的地形在惩罚我堆的东西」 | ✅ 次锚点 | 三条 hazard 是 Pillar 4「每个选择都有代价」在环境层的声音 |

**幻想对设计的要求**：

| 要求 | 落点 |
|---|---|
| 走的节奏必须**可预测** | F1：40.0 分钟/层是确定的，不是随机的 |
| 停下的地方必须是**墙**，不是「累了」 | R5：只有 Boss 检验会阻塞；其余延后处理 |
| 地形危害必须**改变配装判断**，不是装饰 | R7：狭窄与腐蚀各削掉一个轴，且离线与在线同一条规则 |
| 离线与在线必须**走同一条路** | C-3：同一个 `stepFloor()`，同一个调用顺序 |

**这个幻想不承诺什么**：它**不**承诺「走得越久越强」。Pillar 6 明令：在卡住的层，走多久边际强度都为零。本系统保证的是一段**可读的进度**，不是一段可兑换的强度。

**镜片点（level-designer / ai-programmer）**：level-designer 指出，「20 个房间」如果全是同一种房间，玩家第 3 层就会停止阅读它——所以 `corridorRoomPermille` 必须真的改变房间的**类型比例**，而不只改变房间的**数量**。ai-programmer 指出，`encounterWeights` 必须能表达「这一层偏重某一 slot」，否则 band 2 的 `flank`（唯一带来袭破甲的敌人）在加权后可能被稀释到读不出来。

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



<!-- ========== bag-cap.md ========== -->
## Summary

`bag-cap` 拥有 60 格背包的容量、进包判定、满包溢出与每件物品的 `pickedAt`。满包时**不淘汰任何东西**——新物品直接走溢出，由系统 13 按 0.005/件折成 essence。它存在是为了让存档有界（系统 1 的配额门限），并让「挂机变强」在物理上不可能（Pillar 6）。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `13 essence-and-dismantle`, `3 item-and-affix-model`, `1 state-envelope`, `20 save-persistence`（未设计）; 下游 `9 loot`, `11 chest`, `8 equipment`, `18 offline-simulation`

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `13 essence-and-dismantle`, `3 item-and-affix-model`; 下游 `9 loot-and-auto-pickup`, `11 chest-system`, `18 offline-simulation`

## Overview

**19 背包上限与溢出（bag-cap）** 拥有「东西进背包」这件事本身：60 格容量、进包判定、满包后的溢出处理，以及每件物品的 `pickedAt`（出处）。

它**不做**内容判定——掉什么由系统 9 决定、箱里有什么由系统 11 决定、物品长什么样由系统 3 决定、溢出值多少由系统 13 决定。它只回答三个问题：**还能不能放进去**、**放不进去的怎么办**、**这件是什么时候拾取的**。

它存在是因为两个否则会崩的东西。

**其一（工程）。** 背包无界时，7 天缺席产生 14,774 件物品，存档涨到配额的 19.45%（按 UTF-16 码元；若浏览器按字节计则 39%）——而 `localStorage` 写失败在多数代码里是未捕获异常（`QuotaExceededError`），玩家会以为存了其实没存。系统 1 的 `save_quota_ratio` 量化了这一点，并明确写明「背包上限（系统 19）是这条约束的执行者；本系统只负责让它可测」。

**其二（设计）。** 60 上限制造了一个**只与流逝时间有关**的纯流量——每天约 2,050 件溢出，与玩家是否在玩无关。任何正的溢出产出都会让「挂机变强」回来，而 Pillar 6 明令禁止。所以溢出不是删除，而是**换能**：按 0.005/件进入系统 13 的整数累加器（每 200 件记 1，余数跨会话保留），效率比主动拆解低一个数量级。

第三件事是它必须**明确不做的**：淘汰顺序**不得与形状有关**。系统 3 的全部论点就是「没有一个全局的形状排名」。若本系统按「最差形状」淘汰，会系统性地删掉 Pillar 4 最看重的物品——band 0 那件 k=1 全 HP 的普通装，恰好是 Boss 5 生存墙的答案（`item-and-affix-model.md:477`：极端护甲目标上普通胜传奇，成立且有意）。

> **估算修正**：索引把本系统标为 **S**。实际它要同时落地 X6（`bag` 片升 v3 并容纳 `filterPresets` 的五个整数字段）、X13（淘汰顺序）、系统 13 的 OQ2（字节预算含 `spec`）、去重归属（系统 3 第 487 行明确交给本系统），以及 `provenance` 的判定边界——**按 M 处理**。写完回填索引。

## Player Fantasy

**主时刻。** 一次遍历打到一半，背包 60 格满了。接下来还有一批掉落没进去。遍历结束时玩家看到的不是「你损失了 37 件」，而是「溢出 127 件 → +0.64 essence」。**没有一件东西静默消失。**

**这个幻想承诺什么**：任何被判定「进不了包」的东西，都换成了某种东西回来——可能少，但**永远是正的**。玩家不必在遭遇途中分神去清包，也不必为了不错过什么而中断行走。系统替他把门关上，但**没有把东西吞掉**。

**这个幻想不承诺什么**：

- 它**不**承诺「你会得到所有东西」。60 就是 60；溢出效率低一个数量级是**故意的**（Pillar 6）。
- 它**不**承诺「背包会替你做选择」。系统 9 的 Player Fantasy 已经把判断权落在**过滤器**上（「哪些进我眼里是我的事」，`loot-and-auto-pickup.md`）。若本系统再引入一层「哪 60 件值得带回来」的逐件判断，就是把系统 9 刚刚拒绝的那套判断重新邀请回来——而且它发生在玩家**最没有信息**的时刻（遭遇途中）。
- 它**不**承诺「满包是无害的」。玩家该知道满包有代价——**代价是效率，不是丢失**。

**引用的 pillar**：Pillar 1「不死，只退」。概念文档的表述是：失败带来的是**退**，不是**扣**。本系统把它延伸到最平凡的一处：**满了也不是丢失**。

**这条幻想对设计其余部分的诉求**（三条，缺一条就落空）：

1. **溢出必须永远折价、永不静默丢弃。** 一旦有一条路径在满包时直接 `splice` 掉物品且不记账，这个幻想就是假的。这是验收标准里最该被守住的一条。
2. **溢出效率必须低但非零。** 归零则背包退化成纯防爆阀门（概念第 517 行明确否决了这个读法）；太高则挂机变强。
3. **进包判定必须对玩家不可见地一致。** 同一个 `seed`、同一批掉落、同一个过滤器，第二次跑进包的东西必须逐件相同——否则「没丢」变成了「这次没丢，下次不一定」。

**与 Pillar 4 的相邻性（必须写进规则，否则会被实现者默认加一层）**：Pillar 4「你的配装是答案，每个选择都有代价」与本幻想都在谈「选择」。边界是：Pillar 4 的选择是**穿什么**，本系统的「选择」是**哪些进包**，而后者已经由系统 9 的过滤器承担。**本系统不再加一层判断。**

**语气核对**：本作（「地牢行者」）基调克制、无爽感包装。所以主时刻写的是「没有一件东西静默消失」，而不是「你的冒险永不浪费」——后者是错的调子。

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



<!-- ========== boss-build-check.md ========== -->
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

**代价可控，已实测。** 把 F6 的单源公式换成系统 6 的时间线（含随从、无姿态），在 5 个 `POW` × 5 个 `SPD` × 5 个 `VIT` × 4 个 `HP` × 3 面墙 = **2,250 组配装**上，判定一致率是：

| 墙 | 一致率 |
|---|---|
| Boss 5（`endurance`） | **100%** |
| Boss 10（`sustain`） | **96%** |
| Boss 15（`dual`） | **99%** |

**所以墙的现有数值基本不用改**，只是补上它表达不了的两件事：随从与姿态。差异集中在 `sustain`（4%），原因是时间线的伤害在时间上不均匀（玩家和随从的节拍不同频），而 `netSwingPermille` 是把它摊平成一个平均值。

> **一个必须现在讲清的发现：系统 4 的 161 点配装表里 `hybrid` 那一行，按 F6 自己的公式算不过。** `hybrid 44/34/9/58` 打 Boss 15：`taken(40 s) = 15×19 + 15×20 = 585` vs `maxHp = 580`，**差 5 点，判败**。但系统 4 的表格把它列为「过」。我的时间线模型复算得出同一个 585/580（F6 单源净 TTK 21.5 s，时间线含随从 16.5 s；两者都短于 40 s 窗口，所以存活腿的累计伤害按整场 40 s 算，不受 TTK 影响）。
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



<!-- ========== chest-system.md ========== -->
## Summary

本系统**排程、累积、封顶并开启宝箱**，但**不滚内容**——内容由系统 9 的 `dropOne` 产出，本系统只决定「开几次」。它是「回来时有东西可开」这条承诺的执行者：每 36 分钟累积一个箱，30 个封顶，18 小时触及。Boss 箱不占这 30 个名额，每层一次，失败只是延迟。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `loot-and-auto-pickup`（9）、`counter-rng`（2）、`floor-and-boss-definitions`（4）

## Overview

本系统只做四件事：**排程**（每 36 分钟一个箱）、**累积**（存进 `chests.queue`）、**封顶**（30 个）、**开启**（每个箱调用系统 9 的 `dropOne` 若干次）。它**不滚内容**：稀有度、部位、词条全部由系统 9 决定，本系统只决定「开几次」。

它有三个不可交换的职责：

1. **时间 → 箱数。** 36 分钟一个，30 个封顶，所以 8 小时回来有 13 个箱、18 小时恰好 30 个、24 小时与 72 小时一样是 30 个。这个上限不是惩罚（概念第 226 行「不丢不扣」），而是**有意的饱和**：宝箱是「回来时有东西可开」的保证，不是深度奖励（概念第 511 行）。
2. **队伍停住时箱子照累。** 队伍卡在 Boss 前、离线时钟仍在流逝，宝箱继续累积。**这不是漏洞**：宝箱内容受 `lootBand` 限制，同 band 刷箱不产生新强度，Pillar 6 仍成立；而「停下来就没有箱子」会把宝箱变成缺席惩罚，与概念第 226 行直接冲突。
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

**这个幻想不承诺什么**：它**不**承诺「箱子越久越好」。18 小时后 24 小时与 72 小时一样是 30 个（R5），这是有意的饱和——深度奖励由层数与 Boss 箱承担（概念 511）。

**镜头备注（economy-designer / systems-designer）**：economy-designer 指出，若 Boss 箱「保证顶级」按绝对稀有度实现，band 0 会直接产出传奇，与系统 3 OQ1（band 0 不出破甲装备）冲突，所以必须改成**相对本 band 的最高可得**。systems-designer 指出，`dropOne` 每次推进 `cursor`，所以一个三件档的箱子会推进 3 次——**开箱顺序会改变后续所有掉落**，必须把开箱排进 C-3 的固定链里，不能由 UI 的点击顺序决定。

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



<!-- ========== combat-resolution.md ========== -->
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



<!-- ========== companion-and-stances.md ========== -->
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



<!-- ========== counter-rng.md ========== -->
## Summary

游戏里每一个「运气」决定（掉什么、遇什么、开几个箱子、掷哪几条词条）都来自本系统，而它的全部状态只有一个整数 `cursor`。它把随机数从「会推进的流」改成「由 `(seed, domain, subject, index)` 四个整数唯一确定的点」，因此存档读档、换台机器、跳过某个分支都不改变结果。

对玩家来说，它保证的是**「我这批东西，是早就定下的」**——隔三天回来看到的掉落，和当时不在场时看到的完全一样。这是 Pillar 6「等更久必须无效」在随机维度上的执行器：如果掉落靠闭包在读取时掷骰，挂机就会通过随机性绕过那条支柱。

它在 MVP 里零依赖，被 6 个系统依赖（3、9、10、11、18、20），并且是**唯一一处**改动会静默影响所有既有存档的地方——推进链或域表一变，全世界的掉落都变。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None`

## Overview

游戏里每一个「运气」决定——掉什么、遇什么、宝箱开几个、词条是哪几条——都来自本系统，而本系统**没有内部状态**。给定 `(seed, domain, subject, index)` 四个整数，输出是固定的 uint32；同一个四元组永远给同一个值，且**与求值顺序无关**。

这不是风格选择，是三条硬性要求共同逼出来的唯一解：

1. **存档读档不能改变结果。** 现在的 `makeRng(seed)` 返回一个闭包，它的游标在闭包内部，既不可读、也不可写回存档。玩家存盘、退出、再进来，闭包从头开始——同一个种子给出**不同**的掉落。
2. **服务端必须能重算离线时段。** 部署模型是服务端权威（裁决 2026-12-01 记录于 `production/session-state/active.md`），离线函数必须是 `(savedState, elapsedSeconds, rngCursor)` 的纯函数。闭包无法被服务端持有或恢复。
3. **调用顺序不能改变结果。** 系统 18 按 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` 调用同一批纯函数。若随机数靠「抽一次 +1」推进，那么一次重试、一个被跳过的分支、一次顺序调整，都会让后面**所有**值错位。实测对比：同一件装备的 `affixSeed` 会因为前面多抽了一次，从 `2266099036` 变成 `1508321999`。

域分隔解决前两条和第三条的**顺序**部分。它**不**解决事件数量差异——这是为什么要单独存档 `tickHz`：如果两次执行的逻辑推进频率不同，「发生过哪些事件」本身就不同，任何抽样模型都救不了。这一点在 Detailed Design 里作为显式拒绝处理，而不是假装可复现。

玩家从不直接接触本系统。它的可见效果是：**同一个存档，重开电脑、换台机器、隔一周回来，看到的掉落还是那批掉落**——这正是 Pillar 1「不死，只退」在随机维度上的字面含义。

> **幻想的写法**：本系统没有可感知的**表现层**（无按钮、无面板、无音效），但**有**一个可陈述的幻想——「我这批东西，是早就定下的」。`creative-director` 镜片指出：写成「这个世界是稳定的」会与 Pillar 6 冲突，因为「稳定」听起来像「稳定地变强」，而 Pillar 6 要求等更久无效。必须写成「**注定的**」。详见 Player Fantasy 节。

## Player Fantasy

**定位 `[B] 间接`** — 基础设施，玩家体验的是效果而非系统本身。`Category: Core` + `Layer: Foundation`，按 `/design-system` 路由表两个维度都指向内部系统；本系统也确实没有任何按钮、面板或可操作对象。写成 `[A] 直接` 会凭空造出一个不存在的交互层；`[B] 间接` 说的是**幻想如何到达玩家**，不是**有没有幻想**。`creative-director` 镜片已按 `full` 档要求应用。

**幻想一句话**：**「我这批东西，是早就定下的。」**

**玩家时刻**：隔了三天回来，打开掉落清单。他看到的不是「系统给我发了奖励」，而是「这些是那三天里本来就会发生的事，我只是现在才看到」。

**为什么这个幻想必须存在**：它是 Pillar 6 在随机维度上的执行器。Pillar 6 说「再挂一天不产生任何新强度」——这条只有在**掉落是种子的确定函数**时才成立。如果掉落靠闭包在读取时掷骰，那么「挂得更久」确实会改变你看到什么（每次读档重掷），Pillar 6 就被随机性绕过了。

> 引用 Pillar 6：「**"等更久"必须无效，否则天花板是回归频率的函数，不是判断的函数。**」

**措辞红线** — 必须写成「**注定的**」而不是「**稳定的**」。`creative-director` 镜片指出：如果幻想写成「稳定」，它会与 Pillar 6 冲突——Pillar 6 要求等更久无效，而「稳定」听起来像「稳定地变强」。注定的是*结果*，不是*收益*。

**这个幻想对设计提出的要求**：

| 要求 | 落点 |
|---|---|
| 同一份 `(seed, domain, subject, index)` 永远同值 | `§ Formulas` 的哈希定义 |
| 与求值顺序无关 | 域分隔，而非顺序游标 |
| 跨机器可复现 | 只用 `Math.imul` 与 `>>>` 整数运算；禁用 `Math.random`、`Date.now`、浮点累加 |
| 存档携带全部所需状态 | 只有 `rngCursor` 一个数 |

**这个幻想不承诺什么**（必须写明，否则是空头支票）：

> 它**不**承诺「同样长的缺席给同样的收益」。收益由禁交次数与掉落表决定，那些是系统 9/10/11 的事。本系统只承诺**同样的状态给同样的结果**。两者常被混为一谈，而混为一谈会让 Pillar 6 的验收变成「挂机不划算」（那是系统 9 的事），而不是「挂机不产生新强度」。

**参照游戏**：无。本系统属工程基础设施，参照物是确定性重放（如锁步网络、可复现的构建系统），不是游戏。

**未选的两个锚点，及理由**：锚在「离开」会让幻想变成关于*未知*的叙述，而本系统的承诺恰恰是把未知变成已知的确定性——方向反了。锚在「对照」（导出存档贴到另一台机器）是真实能力，但依赖系统 20 的导出功能，写成玩家时刻会把系统 20 的功劳记到本系统名下；它作为验收条款留在 `§ Acceptance Criteria`。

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



<!-- ========== debug-time-skip.md ========== -->
## Summary

**一个只给开发者用的时间跳**：给定存档与时长（`8h`、`3d`），它调系统 18 的 `simulate` 跑完这段缺席、经系统 20 的 `save()` 落盘，并把结果与完整诊断显示在一块面板上。它自己不含任何游戏规则——**它不模拟，它只注入时间**。它存在的理由是两条设计承诺各需要一个仪器：`level_cap` 曲线必须实测（Pillar 6），离线与在线的逐位一致必须可探针（Pillar 2）。玩家永不遇见它；生产构建里只有 `?debug=1` 能打开。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `offline-simulation, save-persistence`

## Overview

**一句话**：给定一份存档与一个时长（`8h`、`3d`），它调用系统 18 的 `simulate` 跑完这段缺席，再经系统 20 的 `save()` 落盘——**它不模拟，它只注入时间**。

**生产构建里玩家永远碰不到它**（`?cheat=1` 只在 DEV 构建生效，见 R7/R8）。它存在是因为两条设计承诺各需要一个仪器：

1. **`level_cap` 曲线要实测，不能靠估**（概念 563）：「正常打完一个 band 需要多久 vs 自然到顶需要多久」这个判据，只有跳时间才能在一分钟内量出来。曲线太松则 Pillar 6（练不到答案）失效，太紧则上限本身变成墙——**两者都是设计失败，而失败的方式无法从纸面看出**。
2. **离线与在线必须逐位一致**（概念 589、索引 C-3）：tick 驱动的缺席与玩家盯着看的 8 小时，如果有任何一处偏差，它就是 C-3 存在的理由本身。没有可重复的跳时间，「偏差」无法被探针。

**它为什么不是玩家功能**：跳时间会同时绕过 Pillar 5（5 连败）与 Pillar 6（band-cap）——前者靠真实缺席累积，后者靠 band 内掉落上限。`design/ux/return-summary.md:105` 已就此定调：**重看缺席摘要是开发工具，不是玩家功能**。

**它在 C-3 里的位置**：不在链上。它是一个**调用方**，与启动路径（系统 20 的 R13 第 3 步）并列，走**同一个** `simulate`。这是本系统唯一的架构贡献：**证明 18 的入参契约足够完整，不只服务启动路径。**

## Player Fantasy

**本系统没有玩家的 Player Fantasy。** `Meta` / `Feature` 层，玩家不会遇见它。

**但开发者有一个，而且它就是本系统的验收标准**：*「我能在三十秒内回答『这个 band 的 cap 是松还是紧』，而且我的答案与玩家真睡一晚得到的结果相同。」*

引用 Pillar 6 原文：**「"等更久"必须无效，否则天花板是回归频率的函数，不是判断的函数。」** 要证明这句话成立，必须能把回归频率调到任意值——**跳时间就是那个旋钮**。

引用 Pillar 2 原文：**「游戏在没有你的时候推进，只在必须你出现的地方停。」** 「没有你的时候」是一个无法直接观察的量；跳时间是它唯一可重复的替身。

> **这条幻想有一个必须承认的代价**：一旦跳时间与真实缺席**不完全等价**，上面两句引用就同时变成假的——工具会继续产出数字，但那些数字不描述玩家的游戏。**因此本系统的核心规则不是「怎么跳」，而是「跳的每一步都必须与真实缺席走同一段代码」**（R2/R3/R5）。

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



<!-- ========== equipment-and-statblock.md ========== -->
## Summary

本系统把「穿在身上的三件装备」变成一个可被系统 5 消费的 `StatBlock`——五个属性的平加之和 `Σflat`，加一个破甲千分比。它同时持有两份快照：当前穿着的，和上次提交给 Boss 的。后者是 Pillar 5 的全部载体。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `attributes-and-derived-stats`（5）、`item-and-affix-model`（3）

## Overview

概念文档第 33 行说，真正属于玩家的不是操作，是**判断**——「配哪件装备、点哪个属性、让随从跟谁」。本系统是那句话里**第一项**的执行机构。

它做三件事：

1. **合成。** 对每个已穿部位调用系统 3 的 `deriveAffixes`，把结果累加成 `Σflat`（五属性各一个整数）与 `PEN_permille`。它**不算最终属性**——那归系统 5 的 F5（`attr = max(1, floor((base + Σflat) × (1 + Σpct)))`），也不算派生值。
2. **保存两份快照。** `currentBuild` 是玩家此刻穿着的；`submittedBuild` 是上次点「提交并重试」时冻结的那份。**Boss 检验的是后者。** 这是 Pillar 5 的机制核心：「自动队用你**上次提交的配装**打，打不过说明**配装错了**」。
3. **守住三条不变量。** 三件装备互不相同；一件都没穿是合法状态（贡献 0）；两次相同输入的合成必须深度相等。

**为什么必须有两份快照。** 如果只有一个实时配装，玩家换装的瞬间正在跑的 Boss 就换了答案——那会让「提交」这个动作失去意义，而 Pillar 5 的整个钩子（「改对的配装必须 ≤2 次尝试内通过」，概念第 193 行）就挂在那个动作上。冻结让「上次的答案」可被检验（系统 15）、可被诊断（系统 17）、可被返程摘要讲述（系统 21）。

**MVP 只做 `Σflat`。** 系统 5 的 F5 有乘算项 `Σpct`，但百分比词条是 Alpha 才引入的（系统 3 的 Edge Cases 明说 MVP 内 `Σpct = 0`）。所以本系统的 `StatBlock` **形状里保留 `Σpct` 字段但恒为 0**——形状完整，实现最简。这不是过度设计：若现在不预留字段，Alpha 引入百分比时要改 `equip` 片的形状，而那是一次存档迁移。

**本系统不生成装备（→ 3）、不算最终属性（→ 5）、不算派生值（→ 5）、不掉落（→ 9）、不管背包容量（→ 19）、不判 Boss（→ 15）。**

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



<!-- ========== essence-and-dismantle.md ========== -->
## Summary

本系统是 essence 的**唯一写者**：它把溢出与手动拆解变成 essence，并用固定价目表把它换成装备上的确定性改动。它是 Pillar 6 的执行者——溢出的产出被压到每 200 件 1 essence，使「挂更久」比「主动玩」低一个数量级。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `item-and-affix-model`（3）、`loot-and-auto-pickup`（9）

## Overview

本系统有两个不可交换的职责，它们的方向相反：

1. **水龙头（faucet）—— 把物品变成 essence。** 两条通道：**溢出自动拆解**每 200 件记 1（整数累加器），**手动拆解**一件给 1——但**只限本会话新拾取的物品**。跨回归留在背包里的物品按溢出价计。这条「按出处定价」是 Pillar 6 的机制核心：只区分「手动 vs 溢出」不够，因为挂机产出的物品也能手动拆（系统 3 第 142 行）。
2. **水槽（sink）—— 把 essence 变成确定性改动。** **升档**（提升 `k` 上限与词条池层级）与**定向买词条**（玩家指定属性与点数）。两条都**不抽奖**（概念第 585 行明确「不做随机 reroll」）。

**它是 `essence` 片的唯一写者。** 系统 3 的 `overflowYield(acc, n)` 是纯函数，只返回增量与余数；**只有本系统写 `essence.value` 与 `essence.accumulator`**（系统 3 第 410 行的裁决）。任何其它系统只能读。

**它明确不拥有**：等级与 XP（→ 7）、属性合成（→ 5）、物品形状与派生（→ 3）、掉落概率（→ 9）、背包上限（→ 19）、拆解价值的**形状**（→ 3 的 F5 冻结；本系统只持有**最终数值**）。

**四条要记住的边界。**

- **溢出是 0.005/件，不是 1/200 的另一种写法。** 它是整数累加器：每 200 件记 1，余数跨会话保留。稳态日流量 2,110 件 → **10.55 essence/天** → 一次 120 的采购要 **11.4 天**。主动游玩 2 小时约 20 件本会话物品 → **20 essence/会话** → 6 个会话。**主动 ≈ 等待的 23 倍**。
- **「按出处定价」不是优化，是 Pillar 6 的支柱。** 若跨回归物品也能按 1.0 拆，日回归玩家约 70.5 essence/天，120 采购只需 **1.7 天**——那个洞比 11.4 天大一个数量级（系统 3 第 142 行已量化）。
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
| 价格必须**让人犹豫** | F1 校准：120 对应 11.4 天被动或 6 个主动会话 |
| 等待必须**明显低效** | F2：按出处定价，使主动 ≈ 23× 等待 |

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



<!-- ========== failure-diagnosis.md ========== -->
## Summary

本系统把一次 **Boss 失败**翻译成**可读的缺口**：它读系统 15 的逐腿证据（`BossOutcome.checks[]`），输出「哪条腿不够、差多少、哪个机制在扩大这个差」。它**不判、不推荐、不持历史、无 RNG、无时钟**，所以离线路径不必有屏就能产出失败的轴。

它存在的理由是 **Pillar 5**：概念的成功阈值 3 要求 **≥60% 的测试者能不看提示、自己说出失败的轴**。它**只归因、不推荐**：会说「破甲把有效护甲 12 削到 7」，不会说「换哪件」。

> **Quick reference** — Layer: `Feature`（拓扑上是 Core；设计顺序排在 15 之后） · Priority: `MVP` · Key deps: `boss-build-check`（15）、`combat-resolution`（6）、`equipment-and-statblock`（8）

## Overview

本系统把一次 Boss 失败翻译成一个**可读的缺口**。它不判定胜负、不改写数值、不评估别的配装——它读系统 15 已经算好的证据，把「差多少」拆到玩家能动手的那一层。

它做三件事：

1. **一种接口，一套腿。** Boss 墙产出 `BossOutcome.checks[]`（逐腿 `actual / threshold / unit`）。本系统把它规范成 `Diagnosis`，让系统 21 的结算面板只需要一种标量。

2. **机制归因，但不重算判定。** `checks[]` 只给每条腿的实际值，不给「为什么」。本系统用系统 5 / 6 / 14 的**同一批纯函数**重推导每条腿，再拿重推导值与 15 的 `checks[].actual` **交叉校验**。对不上就抛 `DiagnosisMismatch`，**不输出诊断**——那说明证据链断了，错不在玩家的配装。`passed` 一律引用 15。

3. **所有腿都报，不短路。** 与 15 的「三条腿全部算完」同一原则：只报失败轴是**省略的谎言**。`dual` 墙的 `survival ✓` 是整张屏最有用的一个字——它告诉玩家「你站得住，别再去堆血」。

> **① 概念第 183 行的第三句例句退役，且不替换。** 「杂兵淹没了你的随从」在 MVP 里**不可实现**（Boss 战单体、随从无 HP）。原拟的替换句「你选的姿态没有回答这面墙」也被退役：本系统能归因的姿态机制（`stanceIntercept` / `stancePeriod`）中性化后只会让腿更差，贡献恒 ≤ 0，而 R7 只报正贡献——这句话**结构上无法产生**，且在约 93–98% 的配装上为假。概念 183、系统 14、系统 21 的同一承诺需一并撤回（见 X4）。

> **② 破甲那句话可测，且强于修饰。** `duel 36/42/9/10/64` 打 Boss 5：带 `incomingPEN = 700` 时 `armor 10 → effArmor 3 → DR‰ 166→56 → hitTaken 26→29`，`23 × 29 = 667 ≥ 640` 判败；**同一份配装若无破甲，`23 × 26 = 598 < 640` 是过的**。破甲在这里**翻转判定**。

> **③ 本系统不推荐，只归因。** 「把 VIT 换成 HP 会过」是**反事实模拟**，等于自动优化器——anti-pillar 明令禁止。本系统只回答「你现在的 VIT 贡献了多少减伤、破甲拿走了多少」，不回答「换掉它会不会过」。**R11b 允许的「两份已提交快照的只读差异」不是反事实**：它比较的是已经发生的事实，不重跑判定。

**它是那条成功阈值的测量仪器。** 概念第 623 行：**「≥60% 的测试者能不看提示、自己说出失败的轴」**。没有本系统，这条阈值不可测。

## Player Fantasy

**一句话幻想**：**「它没有安慰我，它把读数给我了。」**

**玩家时刻**：Boss 15 第五次失败。队伍停步，世界完全静止——art bible 状态 4，全游戏唯一零运动的状态。屏上是三行读数，一行判败、两行判过：

```
✕ survival   承受 525 / 上限 520      差 5（伤害）
             破甲 400‰：每击承伤 17（无破甲 15），腐蚀后 18
             另有 1 项也足以让此腿通过
✓ heal       净输出 11.7 / 秒（需要 > 0）
✓ ttk        19 500 ms / 上限 40 000 ms
```

玩家读到的是 `525 / 520`，不是「差一点」。他看见破甲与腐蚀**各自**都能让他通过——下一次他知道该加血还是加护甲。

**为什么主句是「仪器不愤怒」而不是「我知道该改什么」**：后者是本系统的**结果**，不是它的**义务**。Pillar 5 原文是「**打不过，说明这份答案是错的——不是队伍打得差**」；这句话要成立，失败就必须**可归因**，而不是**可安慰**。art bible §2.3 状态 4 把同一条写成了美术规则：「**诊断屏是测量仪器——仪器不愤怒。**」

**这个幻想对设计提出的四条要求**：

| 要求 | 落在哪 |
|---|---|
| 屏必须**像读数**：等宽数字、逐行对齐、无满屏红、无抖动、无音效盖住文字 | Visual/Audio 章（art bible §2.3 状态 4、§4.6 色盲表） |
| **通过的腿也要显示**，不只是失败的 | Core Rules R6、UI Requirements 第 1 条 |
| 必须**带单位与绝对值**，不是形容词 | Core Rules R5、UI Requirements 第 2–3 条 |
| 机制归因必须能追到**具体属性**（破甲拿走了多少减伤） | Core Rules R3–R4（重推导 + 交叉校验） |

**这个幻想不承诺什么**：

1. **不承诺「照着改就一定能过」。** 它不说换哪件装备。
2. **不承诺安慰。** 没有「差一点！」仪器不拍肩膀。
3. **不承诺一次读完。** `dual` 墙会同时给出多条腿——玩家要自己读。**为了好读而只给一行，就是撒谎。**

> **一个诚实的限制。** 姿态只在 **20% / 2% / 7%** 的配装上改变判定结果（系统 15 OQ3，⚠ 该数字在旧 `COMPANION_DAMAGE = 3` 下测得、未重测）。所以诊断屏大多数时候**不会**说「换姿态」——而这是好事：它让玩家停止浪费时间试一个没用的旋钮。本系统因此**不产出姿态注脚**（见 R4 与 X4）。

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



<!-- ========== floor-and-boss-definitions.md ========== -->
## Summary

`floor-and-boss-definitions` 是**两张只读数据表**：`FloorDefinition`（15 行，每层一行）与 `BossDef`（3 行，每面墙一行）。它没有任何上游、没有任何写入路径、没有随机、没有时钟——它是规则的目录，不是一段玩法代码。

它是系统 3 与系统 5 点名阻塞的那张表的**唯一所有者**：敌人护甲按 band 的分布（决定系统 3 的破甲交叉点是否真的落在情境性区间）、来袭破甲 `incomingPEN`（让「Boss 的破甲穿透了你的防御」从一句话变成真机制）、控制敌人的分布（让韧从第一层起就不是死属性）、以及 `levelCap = 20 + 10 × bandIndex`（Pillar 6 的落地之一）。它还拥有三面墙的轴：Boss 5 考**耐力**（撑住）、Boss 10 考**续航**（压过回血）、Boss 15 **两者都考**。

**它只被读，不被写。** 上游为零；下游七个（6、7、10、15、16、23、24），全部尚未落笔——因此本 GDD 的跨系统契约都是**临时的**，§Dependencies 逐条记了欠账。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None` (zero upstream)

## Overview

系统 4 是**两层数据表**，不是一段玩法代码：`FloorDefinition` 一行管一层，`BossDef` 一行管一面墙。它回答三个问题——这一层长什么样（怪物家族、走廊/房间比、光池位置）、这一层的怪有多硬（`armor / hp / damage / periodMs / incomingPEN / stunMsBase`）、这一层末尾那面墙考什么轴（`axis`、`healPerSec`、`resolveTimeoutSec`、`checks`）。

它没有一个上游。它的所有输入是"这个游戏要 15 层、三个 band、三面墙"这条范围决定；它的所有输出是**别人要读的常量**：系统 6 读怪的 `armor/hp/damage/periodMs`，系统 15 读 `BossDef` 整行，系统 16 读 `bandIndex`、`BOSS_FLOORS`、`FLOOR_COUNT`（**不读 `levelCap`**——系统 16 不读等级，Boss 是门、`levelCap` 完全由系统 7 征税），系统 10 读家族与遭遇权重，系统 23/24 读光池位置。**它自己不算任何东西**——没有随机、没有时钟、没有战斗。它是规则的目录。

它存在的理由是一个反例：如果楼层与 Boss 不是数据而是代码，"换一个形状就过了"这件事就无法在 Stage A 被测量——每面墙都会长成写它的那个人手边最方便的样子。做成数据行，是为了让 Pillar 5 的墙可以被**照着公式构造**，而不是被手感调出来。玩家看不到这张表；玩家看到的是第二层那面实心厚块压过来、第十五层那面环状的东西在回血——**表是我们的，像素是 23/24 的。**

**它明确不拥有**：怪物在哪里、什么时候生成（→ 10 的遭遇调度）、每个 band 的 hazard 规则具体做什么（→ 10；本系统只声明**哪一层带哪条 hazard**）、掉落概率（→ 9）、词条池内容（→ 3；本系统只按 band 引用）、`levelCap` 的等级怎么长（→ 7；本系统只执行上限）、战斗怎么结算（→ 6）。

## Player Fantasy

**玩家该体验到的时刻：镜头收窄，那面墙压进来，在诊断屏写出任何一行字之前，你已经知道它在考耐力还是续航。**

锚点是 Pillar 5 的原话：「**Boss 是对你上次提交的配装的检验。自动队用那份配装打；打不过，说明这份答案是错的——不是队伍打得差。**」如果玩家要先读文字才知道考什么，那么剪影只是一个装饰，而装饰不能先说题意。art bible 原则二把这条写成了美术规则（实心厚块 = 耐力／防御型；高软环状 = 续航型）；**本系统是这条美术规则在数据一侧的对应物**——`BossDef.axis` 必须先存在，剪影才有东西可以表达。

**这条幻想对设计提出的要求（其中三条落在本系统之外，必须写下来，否则幻想落空）：**

1. **墙必须真的按它声称的轴构造。** 剪影说"我考耐力"，而玩家实际死在"输出不够"上，剪影就是在撒谎；这比没有剪影更坏，因为玩家据此换装后会第二次失败。本系统负责让 `axis` 与 `checks` 在数据上一致（§R6–R7），系统 15 负责让计算真的照它结算。
2. **两种墙必须互逆，且两种"对"的形状必须不同。** Pillar 4 条 2 要求"同一个配装不可能同时赢两个"。**装备形状是答案的第一半**（系统 3），**墙是第二半**：耐力墙的正确答案是"血量 + 最低输出"，续航墙是"高输出"，双轴墙是两者兼顾。**本系统负责让这三面墙的可行区互不相交（F6 的穷举），系统 15 负责检验。**
3. **诊断屏能点名失败轴。** Pillar 4 条 4 那句「Boss 的破甲穿透了你的防御」成立的前提，是 `incomingPEN` 真的削掉了可辨的减伤。**这是系统 5 对本系统的硬请求**，见 §Dependencies。

**反幻想：** 玩家**不应**意识到"楼层是一张表"。如果玩家开始寻找"第 15 层的怪护甲是多少"这种逐层数据，说明 band 内的变化没有被压成章节、而被读成了 15 个独立关卡——那是 §Formulas F4（band 内收敛）失败的症状。

**本系统只拥有数据，不拥有像素。** 剪影的拓扑、光阵的失败、镜头的收窄都归系统 23（提灯渲染）、24（等距场景）与 art bible。本系统提供 `axis` 这个**三值枚举**（`endurance` / `sustain` / `dual`），让 23/24 能无歧义地选拓扑。**如果 23/24 需要第四种剪影，那要先改 §R7 的轴集合——不允许美术在数据之外自创一种 `axis` 看不见的墙。**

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



<!-- ========== item-and-affix-model.md ========== -->
## Summary

`item-and-affix-model` 定义一件装备**是什么**、词条**怎么生成**、以及为什么"换一件装备"能改变结果而不只是改变数字。它是索引里依赖者最多的系统（8 个），因为掉落（9）、宝箱（11）、拆解（13）、背包（19）、耐久（27）、crafting（28）、ilvl（29）全都要读同一个物品形状。

**它不拥有属性数值**——力/速/韧/体/破甲的公式属于系统 5。本系统只决定：这些属性的**点数从哪来、怎么分配、什么形状能出现**。两者的边界是「系统 5 算数，系统 3 决定喂进去什么数」。

核心存储形状由概念文档定义：`{ baseId, rarity, ilvl, affixSeed }`，另有**可选的第五字段 `spec`**（2026-12-07 加入，只由系统 13 的水槽写入）。**词条不存**，读取时由 `affixSeed` 派生。这让 60 格背包在存档里只有约 4.3 KB（**加上 `spec:null` 后约 4.7 KB**），且装备表成为词条池的唯一真相来源。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: attributes-and-derived-stats

## Overview

一件装备在数据里是四个必填字段加一个可选字段，不是一张词条列表：

```
{ baseId, rarity, ilvl, affixSeed, spec? }
```

- `baseId` 指向装备表里的一行（3 个部位 × 若干基础型）
- `rarity` 是四档之一，**它决定词条池深度上限，不决定总预算**
- `ilvl` 现在存、Alpha 才用（概念已定：按 band 解锁新词条池）
- `affixSeed` 是一个整数，配合 `(baseId, ilvl, rarity)` 决定这件装备**具体掷出哪些属性、各多少点**
- `spec` **可选**，只由系统 13 的水槽写入：`alloc` 覆盖分配（哪些属性、各多少点，不改变总预算），`kBoost` 放宽 `k` 上限（升档）

**总预算恒定**：每个部位的每件装备，无论稀有度，花掉同样多的属性点。稀有度只放宽"最多能掷几个属性"和"能掷进多深的池子"。

这个决定不是风格选择。若预算随稀有度增长（传奇 30 点 vs 普通 12 点），传奇在**每一个场景**都更强——在高护甲目标上反超普通，在低护甲目标上也更快。那就是概念文档第 179 行明确拒绝的「统一更大」。

恒定预算下，形状才成为真选择。但**"形状是选择"的来源不是预算恒定本身，而是最优解随目标移动**：单独看任何一个指标，都存在一个单调最优的形状——

- **纯伤害（TTK）**：k=2（力/速均衡）在几乎所有护甲下最优；k=1 只在极高护甲下反超。
- **纯生存（EHP，`maxHp/(1−DR)`）**：**k=1 全投 HP 反而最强**（408），k=4 的**最优**形状（378）反而更弱。注意这是**每个 k 取最优**的比较（408 > 402.6 > 390.4 > 378.2），不是典型 k=4——均匀分布下典型 k=4 只有约 211 EHP。

真正让形状成为判断的，是玩家实际面对的指标是「**先杀死对手 / 别先死**」（DPS×EHP 的胜负裕度），而它的最优解**随目标变化**：

| 目标原型 | 最优形状偏向 | 机制 |
|---|---|---|
| 高护甲墙 | 破甲（PEN） | `floor(enemyArmor×(1−PEN))` 吃掉敌方护甲 |
| 高频控制 | 韧（RES） | 缩短被控时间，把死亡时间往后推 |
| 高 DPS / 长战 | 生命（HP） | 血条走分子，撑过爆发 |
| 均衡、无特殊 | 力/速（POW/SPD） | 最快的击杀通道 |

**这就是 Pillar 4 在装备层成立的形式：没有哪一个 k 永远最优——因为没有一个目标永远在场。** 单轴比较必然误导；只有"这个目标下"的比较才有答案。§Player Fantasy 与 §Formulas F4 给出这套移动最优的实测支撑。

> **本节数字的诚实性（2026-11-30 修订）。** 所有 TTK 数字都基于**同一个公开 fixture**：`enemyHp = 520`、基础 `POW 12 / SPD 10`、`atkPeriodMs = clamp(ceil(10000/SPD),200,2000)`、单件装备（单部位）。任何一处 TTK 都可用这组输入手算复现；未写 fixture 的旧数字（18259/23000/12958/17000、EHP 330/180）已删除，因为它们不是同一个实验——EHP 330 在 12 点预算上不可达（12 点最大 264），180 是 30 点全投 VIT 的形状，两者预算不同，不能并列为"普通 vs 传奇"。
>
> **本节的"生存最优是 k=1"只在护甲/饰品槽成立，且受系统 5 的已知缺陷拖累。** 武器池无 HP，所以武器 k=1 不可能全投 HP。更严重的是：系统 5 的 `EHP = 10·HP·(VIT+50)/50` 使 **VIT 被 HP 严格支配**（基础值处边际 EHP：+1 HP = +12，+1 VIT = +2，6:1），因此护甲槽里分给 VIT 的点是"税"。**这是系统 5 的公式缺陷，不是本系统的**；已升级为联合发现（目标：VIT 的边际 EHP 进入 HP 的 2 倍以内），**在系统 5 修复前，本系统不宣称"护甲槽形状选择已被证明"**。完整 DPS×EHP 证明仍依赖系统 4 的敌方分布与系统 15 的墙构造，两者尚未落笔。

## Player Fantasy

**玩家读的是刀数，不是 +12 力。** 概念文档第 103 行：「换装后立刻看到击杀所需刀数变化（阈值反馈，不是百分比）」。所以本系统的全部意义，是让那个数字**因为形状变了而变**，不是因为数字变大了。

三件该发生的事：

1. **"这件比我身上的弱，但打这个 Boss 更强。"** 一件 k=1 的普通武器 `{POW:24}`（POW 36）在一段高护甲窗口上打败一件 k=2 的传奇——因为传奇把点摊给了速，高护甲下速的边际收益塌了。该窗口在 fixture（enemyHp 520）下是**护甲 17–33**：护甲 16 打平（26 000 = 26 000 ms），护甲 17 起普通领先（28 000 vs 29 000 ms），护甲 20 时差距拉大（33 000 vs 43 500 ms）；护甲 34 双方都落到 `max(1,·)` 地板（各 260 000 ms），再往上比较退化。玩家该有"留着这件破烂"的时刻。
   > 注意：这**仅对不带破甲的传奇成立**。若那件传奇带破甲（`{POW:10,SPD:10,PEN:4}`），窗口收窄到**护甲 25–33**——护甲 22 时破甲传奇 32 500 ms 反而快过普通 38 000 ms，因为破甲正是高护甲的解（第 3 点）。所以"留着破烂"是**对形状**的判断，不是"低稀有度必胜"。旧文写"护甲 22"且未限定破甲，已修正。
2. **"我一直以为是装备问题，其实是形状问题。"** 同一个部位，**典型** k=4（均匀分布，如 `{POW:6,SPD:6,…}`）与 k=2 最优（`{POW:14,SPD:10}`）在 fixture 下 TTK 是 **18 125 ms 对 10 000 ms**——击杀时长**慢 81%**，等价于持续伤害**低约 45%**（旧文把 DPS 的 45% 直接贴到 TTK 证据上；现两者都写清），也不是旧文说的 11%（11% 是最优 k=4 与 k=2 的差，不是典型差）。生存轴上，**每个 k 取最优时 k=1 全 HP 最强**（408）而 k=4 只有 378，但这是 max-vs-max，且护甲槽受系统 5 的 VIT 支配所累（见 §Overview）。玩家该发现自己在换错维度——**在伤害轴上这一点最干净**。
3. **"我终于有一件能破它的甲。"** 破甲只出现在史诗以上，且它**吃掉预算**——带破甲的传奇在无甲目标上比同稀有度不带破甲的更差。这该是一个需要判断的选择，不是一个白送的升级。

**反幻想**：玩家**不**该做"哪个稀有度更好"的算术。四档稀有度的总预算完全相同，任何"传奇一定比稀有强"的直觉都是错的，且这个错误会让他错过正确的装备。

> **2026-11-30 修订说明。** 三处修正：(a) 第 1 点原写"护甲 22"，但按 fixture 与现行公式，护甲 22 上**带破甲的传奇反而更快**（32 500 vs 38 000 ms）——该数字只在"不带破甲的传奇"下成立；真实窗口是 17–33（不带破甲）与 25–33（带破甲），均为实测而非估计。(b) 第 2 点的 11% 是**最优** k=4 的差，不是典型差；F4a 规定均匀分布，典型 k=4 的惩罚约 45%，旧数字严重低估了"玩家觉得被坑"的风险。(c) 生存轴改为 max-per-k 表述，并标注护甲槽的 VIT 支配缺陷来自系统 5。完整 DPS×EHP 胜负裕度仍阻塞于系统 4/15。

> **传奇 EV 警告（2026-11-30 记录，D1）。** 按 `K_WEIGHTS` 切片后，**稀有掷出伤害最优 k=2 的概率是 80%，传奇只有 44%**——所以传奇作为"通用伤害件"的期望**略差于**稀有，它换来的是破甲解与形状宽度。这不是 bug，是"最优解随目标移动"的代价，但**必须在 UI/教学里说清**（传奇买的是"另一个答案"，不是"更大数字"），且依赖系统 4 提供足够的高护甲目标。若 Stage A 实测传奇在**主模目标**上 EV 低于稀有，奖励循环会惩罚玩家，届时必须改机制而非调数字。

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



<!-- ========== loot-and-auto-pickup.md ========== -->
## Summary

本系统把「杀死一只怪」变成「背包里多一件装备」。它抽稀有度、从该层 `lootBand` 的 base 表取一件底材、生成 `affixSeed`，然后交给系统 3 造出物品。拾取由一个三层位掩码过滤决定，而过滤是本系统唯一让玩家参与判断的地方。

> **Quick reference** — Layer: `Economy` · Priority: `MVP` · Key deps: `counter-rng`（2）、`item-and-affix-model`（3）、`floor-and-boss-definitions`（4）

## Overview

Pillar 6 说「刷一个卡住的层，边际强度为零」。它有两个执行点：等级上限（系统 7）与**掉落按 band 封顶**（本系统）。系统 4 的 R10 把 `lootBand` 定为「指向系统 3 词条池的索引」；本系统是**唯一读它来决定掉什么**的地方。少了本系统，`lootBand` 只是一个没人用的字段。

本系统做四件事：

1. **触发。** 每场 `outcome ∈ {win, retreat}` 的战斗掉一次。离线由系统 18 重放同样的调用——在线与离线**按构造一致**，不是靠两套代码对账。
2. **抽稀有度。** 每个物品用一个事件序号（`allocEvent` 一次），三处取样（`index = 0/1/2`）。**一次抽取决定稀有度，之后的词条完全确定**——这就是系统 3 把 `affixSeed` 设计成 uint32 的原因。
3. **按 band 缩放频率。** 每个 band 有一个相对倍率，让「深层的怪掉得更多」成为数据而不是代码。
4. **决定捡不捡。** 三层位掩码过滤（稀有度阈值、部位、属性），**按 band 三份预设**随当前层自动切换。**过滤只读单件自身可派生的事实**，绝不与当前装备比较。

**先承认一个数值事实。** 按系统 10 的节奏：20 房间 × 110 s + 10 遭遇 × 20 s = **40.0 分钟/层**。但**一次遍历只有 15 层**（系统 16 的 `canWalk = floor < FLOOR_COUNT`，`floor` 单调不减，`cleared` 是终态）——所以本作一次通关 = **15 层 × 10 场 = 150 场战斗 = 10 行走小时**，产出 **50×1.0 + 50×1.25 + 50×1.5 = 187.5 件**（**18.75 件/小时**）。背包上限 60。若全部进包，**背包 3.2 小时满，且一次遍历内 68% 的掉落从未被看见**。所以过滤不是便利功能，而是**背包上限能够存在的唯一前提**——没有过滤，玩家的每一次回归都在清包。

> **v3 把「/天」全部删掉，改以「每次遍历 / 每行走小时」计价。** v2 的 360 场/天假设世界无限重跑；系统 16 不允许。**逐日经济是否存在归系统 16/18 与概念裁定**（X12）。本文只报告一次遍历与每小时的可核实数字。若将来重跑与否被裁定为「可以重跑」，把表里的「/遍历」按 15 层/次换算即可，公式不变。

> **187.5 件/遍历 / 68% 是「不过滤」的情形。** 深 band 建议值 `minRarity = 'rare'` 下通过过滤的是 **97.5 件/遍历**（约 6.2 行走小时满）。三个数要分清：**68.0%** = 全通过时（187.5−60)/187.5 从未进包；**48.0%** = rare+ 时被过滤掉的份额 (187.5−97.5)/187.5（这部分从未进包，另有「通过但包满溢出」的 37.5 件也未进包，故实际未见 = (187.5−60)/187.5 = 68.0%）。报「从未被看见」一律用 68.0%，不要用 48.0%（那是「被过滤」）。**默认值（2026-12-09 裁定）：band 0 全通过、band 1/2 为 rare+**，见 R5。

但过滤也有代价：若只捡 epic 以上（**32.25 件/遍历**），背包要 **18.6 小时**才填满一次——比一次完整遍历（10 小时）还长，也就是 **epic 过滤器下一次遍历根本填不满包**。而 rare+（**97.5 件/遍历**）恰恰是「两件都有用、要挑一件」这个判断最常发生的稀有度。**这个张力没有完美解**，Tuning Knobs 给一个建议值并说明它牺牲了什么。

> **「各 band 50 场/遍历」是计算约定。** 一次遍历 15 层，5 层一个 band，所以每 band 5 层 × 10 场 = 50 场。实际每层遇敌数由系统 10 决定；按 50 场均分是最直接的模型。

**本系统不决定穿什么（→ 8）、不算属性（→ 5）、不管背包容量与溢出（→ 19）、不管宝箱（→ 11）、不管拆解（→ 13）。**

## Player Fantasy

**定位 `[C] 两者兼有`**。`Category: Economy`，按 `/design-system` 路由表走 **Economy / loot / crafting** 行：主 `economy-designer`，辅 `systems-designer`（曲线）、`game-designer`（循环）。已过 `creative-director` 镜片。

**幻想一句话**：**「这些东西在落下来。哪些进我眼里，我说了算。」**

> **主锚点是「进我眼里」（2026-12-08 裁定，取代 v2 的「哪些值得留」）。** 「留」是装备（8）、拆解（13）、背包（19）的动词，本系统第 44 行已明确不做——v2 把别人的动词写进主句，是错位。本系统真正拥有的动词是**「什么能到我眼前」**：过滤是玩家预先设的判断标准，辨别是掉进口袋那 30–70 件里的当下判断。这两步都在本系统内。

**玩家时刻**：一次遍历结束，通过 `rare+` 预设的约 97 件里有 **60 件进了包**（其余 37.5 件因包满溢出，见 E2）。玩家快速扫过——一件武器的 POW 比身上的高但没了 SPD，一件饰品的形状全错。他跳过、跳过、**停住**：一件稀有武器，形状是 `{SPD 16, POW 8}`（旁边那件史诗形状全错，他没要）。SPD 正是对付 Boss 10 回血的那条轴（`atkPeriodMs = clamp(ceil(10000/SPD),200,2000)`，Boss 10 每秒回血 120，净输出需 > 0）——**他在系统 17 的诊断屏上见过「Boss 10 回血 120/s，净输出需 > 0」这条**。他把这件记下来，回到背包换上去（换装归系统 8；本系统只负责让这件东西**进到他眼里**）。

> **v4 修（2026-12-09）：三个数字曾不可达。** (a) v3 写「背包里有约 97 件」——但包上限是 60，97 件里只有 60 件进包，其余溢出（E2），已改为「60 件进包」。(b) v3 写「约 22 件值得再看一眼」——这没有任何推导，且违反 AC 前言「不使用无样本量的统计」，已删；量级由「60 件进包」承载。(c) v3 写「净输出需 > 120/s」——错：系统 15 的 heal 腿阈值是 **0**（「净输出 > 0」，`boss-build-check.md:183`），120 是 Boss 10 的 `healPerSec`（boss-build-check.md:341/368）。把 Boss 的一个属性当成了玩家的要求，且系统 17 永远不显示这样一行。同时把示例从 `{POW 16, SPD 8}` 改为 `{SPD 16, POW 8}`——DPS 随 SPD 缩放，波动优先才是回血战的答案，POW 优先与 sustain 墙反协同。

> **v2 的玩家时刻不可达，这是它最实的问题。** 它写「过滤只留 epic 以上，这 60 件是过去几小时最像样的」——但 epic+ 一次遍历只有 **32.25 件**、要 18.6 小时才填满（> 一次遍历 10 小时），所以「60 件 epic+」在 MVP 里凑不齐。且它依赖「打 Boss 10 需要的 DPS 形状」，而那条知识归系统 15/17，v2 的依赖表里根本没有它们。v3 把时刻改到 `rare+`（一次遍历 ~97 件通过、~22 件值得看，60 格背包可达）、并补上系统 17 这个知识的来源。

**为什么锚在「看」而不是「得」**：掉落的快感来自**得到**，而本作的快感来自**辨别**。若把重心放在「出货了」，那本作就是老虎机加了个配装外壳——而老虎机与判断互斥：玩家一旦开始追求「下一件」，就不再评估「这一件」。

> `creative-director` 镜片点出：单纯的掉落数量本身就是老虎机的物理基础。**数量不产生判断，只看数量产生疲劳。** 所以本系统的主锚点必须是**过滤后的稀缺**——玩家看到的应该是「值得看的那些」，不是「所有的那些」。一次遍历 187.5 件比旧稿的 2,110 件/天更接近这条，但仍然远超一次能看的量；过滤仍是必需的。

**三个锚点的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「我抽到了」 | ❌ | 老虎机幻想，与判断互斥——镜片指出的危险写法 |
| 「哪些**进我眼里**，我说了算」 | ✅ **主锚点** | 过滤是玩家预先设的标准，辨别是掉进口袋那几十件里的当下判断——两步都在本系统 |
| 「我换上去，刀数变了」 | ✅ 次锚点 | 但**归系统 8 / 25 呈现**，不是本系统的动词（v2 把「留」误当主锚点，见上） |

**幻想对设计的要求**：

| 要求 | 落点 |
|---|---|
| 掉落量必须**可被玩家缩减到能看** | R5：三层过滤是必需的，不是便利 |
| 过滤规则必须**只读单件自身** | R6：禁止比较，否则就是自动装备 |
| 过滤规则必须**可随时改** | R7：玩家的判断标准会变 |
| 未通过过滤的东西**不得凭空消失** | R8：它们的件数作为返回值交给调用方，折算成 essence（系统 13），否则玩家会感到「我可能漏掉了什么」——那正是老虎机心理 |

**这个幻想不承诺什么**：

> 它**不**承诺「总会掉到更好的」。Pillar 6 明令：卡关时刷同一层，边际强度为零。本系统保证**你看到的是这一层能给的东西**，不保证那些东西能让你过关。**band 0 不会给你 band 2 的强度**——band 0 只出普通/稀有（R3），这是 `lootBand` 与 `levelCap` 一起封顶的意义。**但「不会更强」不等于「没用」：Boss 5 生存墙的答案恰恰是一件 k=1 全 HP 的普通装（系统 3 第 477 行：极端护甲目标上普通胜传奇，成立且有意）。所以 band 0 的过滤器预设默认保留普通装**（R5），否则玩家会站在墙前却看不到自己的答案。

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



<!-- ========== offline-simulation.md ========== -->
## Summary

本系统是**缺席的段驱动器**：给定整数秒的缺席时长与一份存档，它按写死的 C-3 顺序调用上游的纯函数，把「你不在的 8 小时」跑成一条可交给系统 21 的扁平结果（`AbsenceOutcome`）。它自己不读时钟、不掷随机、不写任何存档字段、不做任何判定——这是「离线 8 小时」与「在线看 8 小时」能得到逐位相同结果的全部来源。它用**六种停法**：`stalled` / `check-budget` / `floor-cap` / `boss-lost` / `no-submitted-build`（由上游决定），以及 `time-expired`（由自己的时钟决定）。**它最重要的性质是一个可证明的循环上界：整局最多 42,000 模拟秒（11.67 h，`TIMEOUT_SEC = 60`；120 s 时为 51,000），与缺席长短无关**——一次 168 h 的缺席在 11.67 h 后就已是死时间，写错的实现会慢 14 倍却不被任何正确性测试抓到。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `combat-resolution, auto-explore-and-encounters, boss-build-check, run-progression-stall-and-band-gate, loot-and-auto-pickup, chest-system, bag-cap, essence-and-dismantle, xp-and-levels, failure-diagnosis, counter-rng, equipment-and-statblock`

## Overview

本系统是**缺席的段驱动器**。给定一段流逝的整秒数、一份存档，它按一个**写死的顺序**调用同一批纯函数，把「你不在的这 8 小时」跑成「走到第几层、丢了几次、拿到什么」，然后把结果交给系统 21。

它做四件事：

1. **拥有缺席的时钟，而不读时钟。** `simulate(state, elapsedSeconds, tuning)` 收一个**整数秒**，自己按 tick 推进；它从不读 `Date.now`（那是启动路径的事，系统 20）。这就是「离线 8 小时」与「在线看 8 小时」能是同一个结果的全部来源。

2. **按 C-3 的规范顺序调用。** 索引写死的链是 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`。本系统是**唯一**按这个顺序驱动它们的地方；它自己**不做任何判定**——不判 Boss、不记连败、不掷掉落、不算容量。

3. **在五个地方停，且每种停都说得出来。** 系统 16 的 `canWalk` 说停（`stalled` / `check-budget` / `floor-cap`）、战斗打输说停（`boss-lost`）、**时间用完**由本系统自己说（`time-expired`，因为 16 不读时钟）、**从未提交配装**说停（`no-submitted-build`）。**五类事件、六条停法**，一条 `AbsenceOutcome`。

4. **一次缺席产出一个 `AbsenceOutcome`。** 它带层数、房间进度、停机理由、失败的轴（系统 17 的完整 `DiagnosisScalar`，本次缺席至多一次判败）、连败计数、essence 与背包增量。**面板要的是标量**（概念 588），所以它是一个扁平的记录，不是一棵树。

**它不做的事，同样重要**：它不写任何存档字段（系统 16 是 `progression` 的唯一写者，系统 9/11/19/13/7 各写各的片），不判定，不掷随机，不实现战斗，不打开 UI。**「段驱动器只驱动」**——若本系统自己实现一次腐蚀或一个连败计数器，离线与在线就会给出两个不同的游戏，而那是这个概念最先点名的问题（索引 C-3）。

> **① 缺席的长度不决定循环的长度，**这是设计时复算出来的第一件事，也是本系统唯一真正的性能结论。**标称 40 min/层 → 15 层 × 40 min = 10.0 h**（以 8 h 锚点用的 2,400 s/层计）到**最坏 60 s/场 → 42,000 s = 11.67 h**（10 场全打满超时，F4）。一次 168 小时的缺席**在 11.67 小时后就已经停在 `floor-cap`**，剩下的 156 小时不产生任何 tick。所以 tick 循环有一个**可证明的上界**（最多 42,000 次，见 F4），与缺席长短无关。缺席的长短只决定**能不能**碰到 `time-expired` 这个停法——它是 `min(缺席时间, 整局剩余时间)` 的函数。**标称 10.0 h 与最坏 11.67 h 不矛盾：前者是 40 min/层的锚点，后者是 F4 在 `TIMEOUT_SEC = 60` 下证明的上界**（`TIMEOUT_SEC` 是 data file，安全范围 20–120；120 s 时上界为 51,000 s = 14.17 h，AC29 断言的是公式而非常数）。

> **② 三个锚点已在 Python 中复算（2026-12-10）。** 8 h ÷ 40 min = **恰好 12 层**，Boss 5 与 Boss 10 各一次，停在第 13 层（`time-expired`）；12 h = 18 层的预算但 `FLOOR_COUNT = 15` 先封顶 → **`floor-cap`**；**60 s/场（全打满超时）的最坏情形下 8 h 只走 10 层 → 第 11 层**。三条都与系统 16 的缺席表逐位一致。

> **③ 批量调用与逐次调用必须同结果，但只有一半是免费的。** 13 的 `applyOverflow`（内部 `overflowYield`）与 16 的 `recordOfflineCheck`（计数器部分）天然可批（整数累加器 / 钳制）；**7 的 `grantXP` 对 `gain ≥ 0` 无条件可批**——它是累计总 XP 上的单调函数，加总数与分次加在同一 `T` 上等价（旧文说「只从可达状态可批」是错的，见 F2 的修正）。而 9 的 `onCombatResult` **不可批也不许批**（它推进 `cursor`）。这是本系统必须显式规定的等价性条件，不能假设。

> **④ 开箱不归本系统（2026-12-10 改）。** 缺席期只通过 11 的 `accumulateChests` 累积 `chests.queue`（X14）；逐箱开箱与点亮序列归 **21**，因为 art bible §2.3 状态 5 的承载元素就是那个顺序。这个改动 **RNG 中性**（11 的 `eventId` 在累积时分配，`openChest` 用纯函数 `nextUint32`），所以 `AbsenceOutcome` 不需要逐箱字段。

## Player Fantasy

**定位 `[B] indirect`**。`Category: Persistence` → **Foundation/Infrastructure** 行：主 `systems-designer`，辅 `gameplay-programmer`（可行性）、`engine-programmer`（启动集成）。玩家从不直接操作本系统——但玩家**每个早上**读它的产出，所以它的幻想是**间接而准时**的。

**一句话幻想**：**「我睡着的时候，路没有停。」**

> **2026-12-11 评审修正（模式化早上）。** 旧文把「玩家时刻」写成「走到了第 13 层，失败于输出」。**这个早上不可能发生**：Boss 层是 5/10/15，第 13 层不是 Boss 层；从第 1 层起的一次 8 h 缺席以 `time-expired` 结束，且 `failedAxes = null`（F1、AC9）。**真实的模式化早上由配装是否已经解得开当前那面墙决定**，下面两个都要写。

**玩家时刻 — 两种，而第二种是常态**：

| 情形 | 面板说 | 玩家感到 |
|---|---|---|
| **配装解开了墙**（如 8 h 通过 Boss 5、Boss 10 → 第 13 层，`time-expired`） | 「走到了第 13 层」＋中途若输过一次，那一次判败的轴 | 路真的在走，且走得比我在时还远 |
| **配装没解开墙**（模式化常态） | 「走到了第 5 层，**失败于续航**，停在那里」 | 路把我送到了必须我自己判断的地方——**这正是 Pillar 2** |

**第二种就是 Pillar 2 的原话**：「**游戏在没有你的时候推进，只在必须你出现的地方停。**」一次缺席**最多一次判败**（16 R3：失败即结束本次缺席），所以「停」在大多夜里就是「撞上墙、输一次、停」。连续五晚都这样 → `stalled`，队伍**不再自动往前走**，直到玩家改配对、手动提交并打赢一次（16 R4 清零）。**「五晚之后不走了」不是失败模式，它是 Pillar 2 在履行承诺**——探测器让路停下等玩家的判断，而不是让队伍无限撞墙。

**为什么是 `indirect` 而不是 `direct`**：玩家不理解「段驱动器」是什么，也不该理解。他感受到的不是本系统，而是**本系统缺席时会失去的东西**——如果离线不跑，「回来」这件事就只剩一个时间戳；Pillar 2 的整个契约会变成一次登录奖励。

**这个幻想对设计提出的三条要求**：

| 要求 | 落在哪 |
|---|---|
| 结果必须**与在线 8 小时逐位相同** | R1 / R2 的纯度与 C-3 顺序；AC1–AC4 |
| 停机理由必须**说得出来**（六值各一句话） | R7 / F3 的 `stopReason` 合成 |
| 缺席**不得**买来强度 | R8（它只调纯函数，不自己发东西）；Pillar 6 的封顶在上游（4/9/16） |

**这个幻想不承诺什么**：

1. **不承诺「离线你在变强」。** 它不承诺任何强度——Pillar 6 的原话是「**练不到答案**」，而本系统只是执行它：调 9 的掉落、调 7 的 XP，两者的封顶都在上游。**一次 8 h 缺席通常拿不到 1 essence**（F5：被过滤掉才进 0.005 通道，且需累加器已有约 118 的余量），面板会如实显示「essence +0」，那是机制在如实回答，不是 bug。
2. **不承诺「永远能走」。** `stalled` 一出现，`canWalk` 就假，本系统立刻停。Pillar 2 说「只在必须你出现的地方停」，本系统就是那个「停」的执行者。**5 连败之后，每个早上都是「卡住了、零推进」，直到你改配装。**
3. **不承诺一次读完整个缺席。** 时间在房间 k 用尽就是房间 k，不补完本层——因为补完就是替玩家多给了 60 秒。

> **一个诚实的限制。** 本系统是整份设计里**最难验证**的一块：它没有屏、没有动画，玩家也无法直接看到它是否错了。它唯一能被检验的方式就是**重放一致性**（AC1–AC4）与**缺席基准表**（AC9–AC13）。这也是它的验收费高于其他系统一个档次的理由。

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



<!-- ========== return-summary-panel.md ========== -->
## Summary

本系统是**回归的第一屏**：玩家离开 8–24 小时后打开游戏，它用一次读得完的摘要说出「路走到哪、你不在时发生了什么、下一步该改什么」，然后**把宝箱逐箱点亮**。它是 Pillar 2 的证据屏——如果玩家看不出昨晚真的有人在走，整个「路自己会走」的契约就退化成一次登录奖励。

它只做三件事：**读**（18 的 `AbsenceOutcome`，含其中的 17 标量 `failedAxes`）、**说**（每个 `stopReason` 一句话、失败轴一句话带单位、essence 与层数两个数）、**开**（调 11 的 `openChest` 逐箱开，按 art bible 状态 5 的顺序逐池点亮，结束时给一行收尾标量）。

它**不**做：不算任何值（全部读上游）、不排版逐腿的机制注脚（那是 25 的表格）、不做物品列表（概念 625：面板给标量，不给列表）、不优化配装（anti-pillar）。

**它有一条贯穿全系统的硬约束：面板是仪表，不是奖状。** 概念 625 把「面板给标量」写成可测阈值 5；art bible 状态 5 把它写成「被记得」而不是「被奖励」。所以本系统**不能说「你变强了」**——它只能说「你走到了第几层、差多少、该改哪条轴」。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `offline-simulation, save-persistence, essence-and-dismantle, failure-diagnosis, chest-system, loot-and-auto-pickup, bag-cap`

## Overview

**一段缺席，两块屏，中间一次点击。**

```
启动 → 18.simulate() → [屏 1: 摘要] → 玩家点「开箱」 → [屏 2: 逐箱点亮序列] → 世界层（状态 1）
```

**屏 1（摘要）** 回答三个问题，每个一行：

| 问题 | 数据 | 来源 |
|---|---|---|
| **路走到哪了?** | 层数（`floor` / `floorsAdvanced`）、停法（`stopReason` 的一句话）、离开时长（`elapsedUsed`） | 18 的 `AbsenceOutcome` |
| **你不在时出了什么?** | essence 增量、背包增量 | 13 / 19（经 18 聚合） |
| **下一步该改什么?** | 失败的轴 + 带单位的差距（`axes` + `gap` + `unit`） | 18 的 `failedAxes`（17 的标量） |

**屏 2（序列）** 是 art bible 状态 5 的落地：`chests.queue` 逐箱调 `openChest`，每箱一个光池，**从旧到新逐一点亮**，结束时一行收尾标量回答「换来了什么」。这是全游戏**唯一允许光量累积**的状态。

> **尊重 art bible 状态 5 的字面「最稀有的最后」是有保留的（OQ1）。** 本系统按**数组序**（即创建序）点亮，「最稀有的最后」于是**概率成立、不保证**——因为 `tier` 在累积时随机、与时间无关。已如实记为 OQ1。

**为什么必须拆成两块**（用户裁定 2026-12-10）：状态 4 的性格是「静止 · 冷 · 被判定」，状态 5 的性格是「归来 · 清点 · 暖 · 累积」。**把两者合在一屏，等于让仪表同时表达判决与奖赏**——art bible 第 2 节明确说「诊断屏是测量仪器——仪器不愤怒」，而一屏既判又说「你真棒」的界面，两件事都做不干净。

**它不拥有判定，只拥有措辞。** `stopReason` 的语义归 16/18，轴与差距的语义归 17，essence 的语义归 13。**本系统唯一原创的东西是句子**——而句子是这个系统全部的难度。

> **⚠ 设计前置（2026-12-14 复核，如实记录）。** 本系统是 MVP 里**唯一先设计、后补 UX/无障碍**的 UI 系统。2026-12-11 `design/ux/return-summary.md` 已写好（字号阶、焦点顺序、触屏尺寸、屏幕阅读器语义），**2026-12-21 复核**：该规范已推进到 `In Review`（B1–B6 已修），`design/ux/interaction-patterns.md` **已建立**（2026-12-16）；但 `design/accessibility-requirements.md` **被删除**（2026-12-21 用户裁定），所以 **B2、B4 仍未清**——21 不得标记 Done。`docs/engine-reference/web/modules/` 的不存在对 DOM 面板无实质影响（见「缺失的前置」）。

## Player Fantasy

**定位 `[B] indirect`**。`Category: UI` → **UI systems** 行：主 `ux-designer`，辅 `game-designer`（信息优先级）、`ui-programmer`（可行性）、`art-director`（视觉方向）、`technical-artist`（渲染约束）。玩家不「操作」本系统，他**读**它——但读的那 15 秒决定了整个核心假设是否成立。

**一句话幻想**：**「我记得你在哪，我告诉你为什么。」**

**玩家时刻**（早上，5 分钟日常回归）——**两种，而第二种是常态**（与 18 的两种真实早晨一一对应，18:45–56）：

**早晨 A — 配装解开了墙**（少数）：

> 面板说：**第 13 层。时间用完了，路还在走。**
> essence +12。
> 「开箱 · 13」→ 13 个光池从左到右亮起，收尾一行「3 件入包 · 10 件溢出 · +5 essence」。

**早晨 B — 配装没解开墙**（模式化常态，8 h 撞上第一面墙就输）：

> 面板说：**第 5 层。停在 Boss 前。**
> essence +3。
> **✕ 未通过：续航 —— 差 27**（此行仅在 boss-loss 早晨出现）
> 「开箱 · 8」→ 序列 + 收尾标量。

玩家读完，知道两件事：**昨晚走到哪**（层数是真的走了），**现在该做什么**（改续航，不是再挂一天）。**这就是全部。**

> **一个必须正视的结构事实。** 8 h 缺席从第 1 层起跑、配装已解开墙时，**以 `time-expired` 结束、`failedAxes = null`**（18 的 AC9/AC46）——那是最常见的「路走顺了」的早晨，它**没有诊断行**，屏 1 只有两行。幻想「我告诉你为什么」在这种早晨兑现为「路还在走，没停」；只有在 **boss-loss** 早晨它才兑现为「哪条轴错了」。**旧稿把 boss-loss 早晨写成唯一例子（且写成第 13 层失败于 Boss 15，一个不可能发生的情景），那是错的。** 可测阈值 3（≥60% 说出失败的轴）**只能在 boss-loss 早晨测**，见 OQ2。

**为什么这件事是 Pillar 5 而不是 Pillar 2 的延伸**：Pillar 2 说「路自己会走」，但**玩家必须能验证这句话**。面板是那句「我信」的唯一凭据——它给出可核对的数字（层数、essence、差距），而不是一个「欢迎回来！」。**没有它，Pillar 2 是一个玩家无法证伪的声明。**

**这个幻想对设计提出的四条要求**：

| 要求 | 落在哪 |
|---|---|
| **列出可核对的数字**，不是形容词 | R2（每个字段都是上游的整数，无四舍五入） |
| **说清该改哪条轴**，不说「你变强了」 | R3（轴 + 差距，不比较上次） |
| **开箱是一个可见的序列**，不是既成事实 | R5（21 开箱，逐箱点亮） |
| **安静**，不动画、不音效冲击 | R8（状态 4 的零运动；序列只在屏 2） |

**这个幻想不承诺什么**：

1. **不承诺「你回来就更强」。** 面板**从不比较上一次缺席**。Pillar 6 说「练不到答案」——一个说「比昨天多 3 层！」的面板会把它变成「等待有回报」。**它只陈述这一次，永远不排名。**
2. **不承诺「奖励」。** 没有满屏金光、没有「恭喜」、没有成就音。状态 5 的暖是**光量**，不是情绪。
3. **不承诺「替你决定」。** 它给轴与差距，**不给建议**。anti-pillar 原文：「队伍可以自己战斗，不能自己决定。」

> **一个诚实的限制。** 本系统的成败一半取决于**句子**，而句子无法单元测试。AC 只能钉住「哪些词必须出现、哪些词禁止出现」，钉不住「这句话读起来像不像仪器」。**这需要一次真人可读性测试**（阈值 3：≥60% 的测试者能自己说出失败的轴）——见 OQ2。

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



<!-- ========== run-progression-stall-and-band-gate.md ========== -->
## Summary

本系统是**那条路的停止规则**。它不推进时钟、不结算战斗，只回答三个问题：**还能往前吗、该停下来吗、已经到哪了。**

三件事，按发生顺序：

1. **推进上限**：一次缺席最多 3 次 Boss 检验（Pillar 2 的六行契约之一）。
2. **停滞探测**：同一个 Boss 连续 5 次失败 → **阻塞型停止**，等玩家接手。
3. **band 门**：Boss 是进下一 band 的**唯一门槛**；`level_cap` 只封 XP，不阻推进。

它拥有 `progression` 片的四个字段（`floor`、`consecutiveBossLosses`、`checksThisAbsence`、`cleared`），**且是它们唯一的写者**。线上循环和离线模拟（18）都调它——**如果各自长一个连败计数器，两条路会给出不同结果**。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions`（4）、`boss-build-check`（15）、`xp-and-levels`（7，反向义务）、`offline-simulation`（18，下游）

## Overview

**"路自己会走"不是"路无限地走"。** 走多快、走到哪停、停下来等谁——这三件事如果没写在同一个地方，就会散成三处互相矛盾的默认值。

**最重要的一个发现，先说**：**MVP 里 `N = 3` 是一个死规则。**

MVP 是 15 层、Boss 在 5 / 10 / 15——**整局恰好只有 3 次检验**。所以「一次缺席最多 3 次检验」在 MVP 里**永远不会约束任何东西**：打赢了就走到底（第 15 层是终点），打输了缺席就结束（见 R3）。

| 场景（全胜，从第 1 层起） | 缺席时长 | 到达层（N=3） | 检验次数 | 停止原因 |
|---|---|---|---|---|
| | 8 h | 13 | 2 | 时间耗尽 |
| | 12 h | 15 | 3 | 通关（`floor-cap`） |
| | 24 h | 15 | 3 | 通关（`floor-cap`） |
| | 72 h | 15 | 3 | 通关（`floor-cap`） |
| | 168 h | 15 | 3 | 通关（`floor-cap`） |

**这个上限不是为 MVP 写的，是为 Alpha 的 100 层写的。** 在 100 层（Boss 每 5 层、共 20 个）里，24 小时缺席能跑 36 层 = 7 次检验，**`N = 3` 立刻变成唯一的刹车**。

> **诚实地记下这一点，而不是假装这个数是校准过的。** 概念文档写「N = 2–3 次 Boss 检验/缺席」时，指的是 100 层的形状。在 MVP 的 15 层里它**无法被测试**——没有一种 MVP 情境能让它生效。**`N = 2` 会生效**（全胜的缺席赢下 Boss 10 后停在「预算用完」），所以如果 Stage A 想验证这个旋钮，只能用 `N = 2`。见 OQ1。

**第二个发现**：**停滞探测在单次缺席里也几乎不可能触发。** 因为一次失败就结束本次缺席（R3），一次缺席最多产生 1 次失败。所以 5 连败至少横跨 **5 次缺席**。这不是缺陷——概念文档说它是「探测器，不是长度调节器」，5 次缺席正好是「玩家五次回来都没改对答案」的合理尺度。

| 连败次数 | 需要几次缺席 | 含义 |
|---|---|---|
| 1–2 | 1–2 | 正常反复试 |
| 5 | **5** | 五次回来都没改对 → 停下等玩家 |

## Player Fantasy

**定位 `[C] both`**。`Category: Core`，落到 **Foundation/Infrastructure** 行：主 `systems-designer`，辅 `gameplay-programmer`（可行性）、`engine-programmer`（离线集成）。

**一句话幻想**：**「我不在的时候，它替我走到了我配装能走到的最远处，然后停下等我。」**

**玩家时刻**：早上打开游戏，看到的是：

```
昨晚走到了第 13 层，打赢了 2 个 Boss，时间用完了，停在那里。
```

而不是「昨晚走了多少我完全不知道」或「你已经被卡住 6 次了」。**停下的位置本身就是一条信息**——它告诉玩家「你的答案能走这么远」。

> **这句话里「时间用完了」是本修订补上的。** 8 小时缺席从第 1 层起推进 12 次、**到达第 13 层**（打赢 Boss 5 和 Boss 10，第三个 Boss 在第 15 层、还没到），它停下的原因是**时钟**，不是墙、不是连败。旧的 `stopReason` 五值枚举没有这一项，只能报 `'none'`（=「还在推进」），于是这句晨报根本无法生成。**`'time-expired'` 归系统 18 的 outcome（见 R5 与 18 的接口），不归本系统的无时钟纯函数**——本系统仍是纯整数/布尔字段、不读时钟。

**为什么本系统的幻想是「停得对」而不是「走得快」**：走得快是系统 10 的（每层 40 分钟）和系统 18 的（怎么推进）。本系统唯一的表达是**停在哪里，以及为什么停**。

**三个锚点之间的取舍**：

| 锚点 | 保留？ | 理由 |
|---|---|---|
| 「它走得很远」 | ❌ | 距离是系统 10 的预算决定的 |
| **「它停得对，而且我知道为什么」** | ✅ **首要** | 唯一属于本系统、且是 Pillar 2 要测的那件事 |
| 「它永远不停」 | ❌ | Pillar 2 明说只有 Boss 连败是阻塞型；但「永远不停」会让等待成为最优解，撞 Pillar 6 |

**幻想对设计提出的要求**：

| 要求 | 落在哪 |
|---|---|
| 停机理由必须**能说清楚** | R5 的 `StopReason` 枚举 |
| 上限必须是**安全网**，不是惩罚 | 延后型：只停本次缺席（用户裁定 2026-12-07） |
| 停滞必须是**阻塞型** | 5 连败 → 必须玩家接手，否则玩家永远看不到自己的答案错了 |
| `level_cap` 不得替代 Boss 成为墙 | 用户裁定 2026-12-07：Boss 是门，等级只是背景 |

**这个幻想不承诺什么**：它**不**承诺「睡一觉就能过墙」。Pillar 5 保证墙只认配装。本系统承诺的是**「不走冤枉路，也不假装在走」**。

> **一个诚实的限制。** 「停得对」在 MVP 里能表达的有四种：**到第 15 层且打完了**（通关）、**连败 5 次了**（卡住）、**输了一面墙**（`boss-lost`）、**时间用完了**（走到一半时钟结束，最常见）。第五种「本次缺席的检验用完了」（`check-budget`）**从不作为一次缺席的结局出现**——它不是不可达（`{floor 15, losses 1, checks 3}` 状态下 F2 会派生它），而是只要它可达，R3 就已经用 `'boss-lost'`/`'stalled'` 结束了那次缺席。所以 MVP 的诊断是**四种**：你过了、你卡住了、你输给了某面带名的墙、时间到了。Alpha 的 20 面墙会让连败轴真正忙起来，但「时间到了」从第一天起就会是最频繁的那个。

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

## Overview

**本系统是两条边界之间的一层薄调用方：一边是 `localStorage`，一边是纯函数。**

```
写：玩家决策 → makeMeta(savedAt) → encode(slices, meta) → setItem(key, bytes)
读：启动 → getItem(key) → load(bytes) → {loaded | fresh | salvaged | false}
```

**它回答四个别人在等的接口**——这是本系统存在的一半理由：

| 消费方 | 它在等 | 本系统怎么给 |
|---|---|---|
| **19** bag-cap | `currentSessionId` | `session` 片的第二个字段；由**缺席边界**推进（R4） |
| **18** offline-simulation | `lastSeenAt`、钳制后的缺席秒数 | `session.lastSeenAt`；`clamp(elapsed, MAX_ABSENCE_SEC)` |
| **21** return-summary-panel | 「本次缺席已结算」标记 | `session.absenceSettled` |
| **21** return-summary-panel | 自动开箱开关 | `session.autoOpenChests` |

**它不给的东西同样重要**：它**不**组装 `load → migrate → offline → summary` 的顺序。索引明文写着「Boot composition belongs in `src/main.ts` / a bootstrap module, specified as a contract in 17's and 20's GDDs」——**本 GDD 就是那个契约**，而实现在 `main.ts`。让 20 拥有 `bootstrap()` 会使 20 依赖 18，而索引禁止（「20 ← 1, 2 — not ← 18」）。

> **① 会话标识是本系统唯一真正的设计决定。** 它不能是 `savedAt`（19 已否决：刷新页面 = 新会话，玩家重进一次就能把 60 件按 1.0 拆，Pillar 6 的 1.7 天洞原样重开）。它必须是**持久化的、单调递增的整数**，且**只在真正的缺席边界推进**。用户裁定（2026-12-10）：**离开超过 `ABSENCE_THRESHOLD_SEC = 60` 秒后回来 = 新会话**。这个阈值同时是 `18` 的「要不要跑离线」的判据——**一个数，两个用途，且必须同一个数**，否则会出现「是新会话但没跑离线」（物品按 1.0 拆，但时间没推进）这种自相矛盾的状态。

> **② 存储介质是 `localStorage`，且它的两个失败模式都被显式处理。** 配额（`QuotaExceededError`，多数代码不 catch，玩家会以为存了）与驱逐（Safari ITP 约 7 天，浏览器压力下也可能）。前者是**同步抛异常**，本系统必须 catch 并转入导出路径；后者**无法被检测**（`getItem` 返回 `null`，与首次启动不可区分——系统 1 的 `fresh` 已如实标注这个歧义）。

> **③ 本系统的验收费几乎全在「失败路径」上。** 快乐路径是 20 行代码；难的是 quota 满了、迁移链断了、片畸形了、ITP 把档删了——**每一条都必须给玩家一条出路，而不是一个白屏**。系统 1 的 `salvaged` 与「先导出再提示」就是为这准备的，但它只有在 20 真的实现了那条路径时才成立。

## Player Fantasy

**定位 `[B] indirect`**。`Category: Persistence` → **Foundation/Infrastructure** 行：主 `systems-designer`，辅 `gameplay-programmer`（可行性）、`engine-programmer`（启动集成）。玩家从不「使用」本系统——他只在**它失败时**才意识到它存在。

**一句话幻想**：**「我不在的时候，我没丢东西。」**

**玩家时刻**：三天后打开游戏。**面板说第 13 层，背包里还在，essence 还在。** 他没想过存储——这正是成功的样子。

**为什么是 `indirect` 而不是无幻想**：一个纯基础设施也有它的幻想，而它的幻想是**否定的**——「没有意外」。本系统**成功地不存在**，这本身就是玩家体验的一部分（Pillar 1 的「不死，只退」在存储层的落地：**任何存档路径都不得让玩家付出角色**）。

**这个幻想对设计提出的三条要求**：

| 要求 | 落在哪 |
|---|---|
| 存档**永不静默失败** | R6 / R9：`setItem` 抛异常必须被 catch 且转入导出 |
| 存档**永不被悄悄降级** | R7：`salvaged` 必须让玩家看见「哪部分没读回来」 |
| 玩家**永远有出路** | R8：任何失败路径都给导出按钮 |

**这个幻想不承诺什么**：

1. **不承诺「永不丢档」。** Safari ITP 会在约 7 天后删除 localStorage，浏览器可能因压力驱逐。**这些本系统检测不到、也阻止不了。** 它只承诺：**在你还能操作的时候，给你一条拿回数据的路**（导出/导入）。
2. **不承诺「跨设备同步」。** 那是系统 32（Beta）。MVP 只有导出/导入这份手动备份。
3. **不承诺「自动保存你的每一步」。** 它在**决策点**存（用户裁定 2026-12-10）——自动战斗的中间态不落盘。**代价**：崩溃会丢失当前层的进度，从层起点重来。**这是有意的**：层是最小存档粒度（系统 10 的 E8），而 60 Hz 里存档会让主线程卡死。

> **一个诚实的限制。** 本系统最坏的失败模式是**玩家以为存了，其实没存**（`setItem` 抛 `QuotaExceededError` 而没人 catch）。这个概念在第 558 行已经点过。所以本系统最重要的 AC 不是「能存」，而是 **AC-X：配额满时必须转入导出路径，且玩家看见了一条提示**。这条只在配额真的满时才运行——**必须在测试里注入一个小的假配额来强制它运行**（系统 1 的 F2 已写明「测试可注入小值」）。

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



<!-- ========== state-envelope-and-migrations.md ========== -->
## Summary

`state-envelope-and-migrations` 是存档的外壳而非内容：它持有 `schemaVersion`、每片版本映射、信封形状、片注册表和迁移链，**不持有任何片的字段**。它把"任意旧版本的字节 → 当前状态 或 具名失败"这一个转换做对，并且保证失败时不写入任何东西。它是索引里五个零依赖系统之一，但**唯一拥有跨系统数据契约**——所以它的边界决定了后面每个系统的数据形状能否自由演化。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None`（下游：20 save-persistence、32 fastify-backend）

## Overview

`state-envelope-and-migrations` 是存档的**外壳，不是内容**。它定义四件事：一个版本号（`schemaVersion`）、一张记录每片**写入时版本**的映射（`sliceVersions`）、一张记录每个数据片段归属与版本的**注册表**（slice registry）、以及把旧数据搬到新格式的**迁移链**。它**不定义任何游戏数据本身**——`rngCursor` 归系统 2，`equipped` 归系统 8，`floor`/`consecutiveBossLosses` 归系统 16，`lastSeenAt` 归系统 20。

**这条边界是这个系统存在的理由。** 若外壳拥有数据，它就是形式的倒置：一个零依赖的 Foundation 系统在实质上依赖全部 31 个系统，而且它是最先写的——于是它会在任何其他系统被设计之前固定每一个系统的数据形状。TD-SYSTEM-BOUNDARY 在 2026-11-24 正是这样判定它的，本 GDD 按那个裁定收窄。

对玩家而言，这个系统**完全不可见**。玩家感知到的是它的失败：存档打不开、进度消失、手机上看到的和桌面上不一样。它成功时没有声音、没有动画、没有任何提示——它唯一一次可能出现在屏幕上，是它**没能**恢复存档的时候。

**它防的是三种具体故障，不是抽象的"整洁"：**

1. **第一次改 schema 就废掉所有存档。** 玩家关浏览器三个月回来，存档打不开。对挂机游戏这是致命的——"关掉浏览器，冒险也不会停止"是 Pillar 2 的全部承诺，而承诺的兑现依赖旧字节今天仍然可读。
2. **`JSON.stringify` 无声丢掉方法。** 若状态里有闭包或类实例（当前 `src/game/rules.ts` 的 `makeRng` 返回闭包），序列化会静默丢字段或**静默丢原型**，读回来是个不同的游戏，而**没有任何地方报错**。这不是理论风险：仓库里现在还没有存档代码，但这个系统一旦落地，第一个被序列化的状态就会踩到它。
3. **新旧客户端互相覆盖。** 手机端旧、桌面端新时，旧端读到不认识的字段会丢弃，然后把删过的状态写回去。系统 32（后端跨设备）一旦上线，这是数据丢失的标准路径，而它发生在**用户什么都没做错**的情况下。

**它不是什么。** 它不是存档格式的发明者——存档格式就是 JSON；它不是存储后端的封装——`localStorage` 由系统 20 调用；它不决定什么时候存、存多频繁、存到哪里，那些是系统 20 的事。本系统只回答一个问题：**给定任意一个旧版本的字节，如何确定地得到一个当前版本的状态，或者确定地拒绝它。**

## Player Fantasy

**玩家不体验这个系统；玩家体验它的缺席。**

具体时刻：你关掉浏览器。过了一段时间（浏览器的耐心之内——见下），你重新打开网址——屏幕上还是那个提灯的人，等级、装备、打到的第几层，全都还在。你没有按过保存，没有写下一个数字，也不记得上次停在哪一层。

> 支柱 2：**"游戏在没有你的时候推进，只在必须你出现的地方停。"**

这个幻想是**间接的**：它不在任何一个界面上，它在"离开多久还能回来"这个时长上。它要求设计做到一件在结构上很容易做不到的事——**迁移链必须在任意旧版本上工作，而不只是在"上一个版本"上**。如果它只在相邻版本间工作，那么一个久不回来的人，和一个一周不回来的人，得到的是两种不同的待遇，而玩家无法知道这一点，直到它已经发生。

它同时把一条技术约束变成了情绪承诺：**"随时回来继续"不是一句文案，是字节层面的可读性。**

### 时长的诚实边界

**"三个月"不是本系统能保证的，也不该由它承诺。** 概念文档记录（`game-concept.md` §Technical Considerations）：Safari 的 ITP 在约 **7 天**无站点交互后删除 script-writable storage（`localStorage`、IndexedDB），浏览器也可能在压力下驱逐。这个半年尺度是平台给的，不是迁移链给的。

所以本系统的幻想拆成两段，各有明确的负责方：

- **不中断（被动，天级）** — 同一浏览器、同一设备，在平台保留期内，系统 20 自动保存，玩家零操作。失败模式是**驱逐**，其防御是系统 20 调用 `navigator.storage.persist()` 并显示授权结果。
- **有保险（主动，任意久）** — 导出/导入存档文件（概念列为 MVP 保险项，`game-concept.md` line 605）。这是玩家必须**被教会并提醒**的动作，属于系统 20 与 onboarding 的义务，不属于本系统。

**本系统的承诺是机制，不是时长：**任意旧版本的字节，只要它还在，就能读成当前状态。"随时回来继续"在**字节层面**成立；字节还在不在，是存储层的事。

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

## Overview

**25 is the layer between the canvas and the rules, and the only place the player
can act.**

The game's body is automatic: the road walks itself, combat resolves itself,
chests open themselves. The one thing the player does is **judge** — and judging
needs somewhere to look, to change, and to submit. This system is that place. It
produces no rule; it lays out what the rules produced and carries the player's
intent back.

**Architecturally it is one line: snapshots in, intent out.**

```
upstream pure functions (8/9/11/12/13/14/17/19/21)
        │  return a new SliceMap
        ▼
  throttled publisher (shallowRef + markRaw)
        │  publish(snapshot)
        ▼
  Vue panel components (seven)
        │  player clicks
        ▼
  intent → upstream pure function → new SliceMap → back to the top
```

**A panel does not hold game state.** It holds a reference to a snapshot. That is
not a code-style preference, it is a **rule**: if any panel could write `bag` or
`equipped` directly, online and offline would start to diverge, and that is the
exact bug system 18 spends a whole GDD preventing.

**It is two layouts, not two systems.** Desktop is the full judgement surface
(comparison column, previews, every control). Phone is **the desktop game's
pocket inbox** — see what happened on return, open chests, read the diagnosis,
submit the build decided on desktop. That is not a "smaller version"; it is a
demotion the art bible ruled on explicitly, and it records the cost: on phone,
"equipping" drops from *judging* to *confirming*.

**Why it cannot be absent:** without a place to submit, Pillar 4 ("your build is
the answer") has no answer. System 15's boss check reads `submittedBuild`, and
`submittedBuild` is written only by this system.

## Player Fantasy

### The centre: reading the answer out yourself

**The moment.** The player lost the floor-5 boss and is back at the panel. In the
comparison column two chest pieces sit side by side, and the same affix —
"armour penetration" — lands on the same y axis. The left has 40 more of it; the
right has only 12 more but adds a "resilience" line. **There is no badge, no
score, no arrow** — just two numbers and one axis. The player works out the
answer themselves.

> **Pillar 4**: 「你的配装是答案，每个选择都有代价。」 — your build is the answer,
> and every choice has a cost.

**What this moment demands of the design.** The comparison column must **show
facts only**. Any automatic "better / worse" marker steals the moment from "I
read it out" and replaces it with "the system told me". That is exactly art bible
state 6's instrument character: **flat, precise, quiet, readable, dense** —
energy 1/10, and the only state in the whole game with **no warm colour at all**.

**Desktop**: density is part of this moment — two items, three affixes, two
thresholds all in view at once, read in one pass.
**Phone**: density does not apply. Phone is the inbox; the player **confirms** a
judgement already made on desktop, they do not make it there.

### The guard underneath: order without clutter

**The moment.** The bag is full — 60 items — and the filter is set to "epic and
above". The panel says "47 filtered out; this floor: 12% epic or better". The
player nudges the band setting, and next absence the bag comes back clean.

> **Pillar 6**: 「练不到答案。」 — practice cannot buy the answer.

**What this moment demands.** The filter must **always show the current band**,
and must warn that **band 0 + a legendary filter = never drops anything**. This
serves Pillar 6's "waiting must not pay" by making the player's own settings
legible — but it is a **guard, not the fantasy**. It is written second, and it
must never grow into a management game: the moment the panel offers advice about
what to keep, it has become the second judgement system the anti-pillar forbids
("the party can fight for itself, it cannot decide for itself").

### What is deliberately not the fantasy

**"Handing in the exam."** The submit moment belongs to system 15's boss check —
25 only carries the press of the button, not the grading that follows. Writing
the fantasy there would promise a payoff this system cannot deliver.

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



<!-- ========== xp-and-levels.md ========== -->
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
