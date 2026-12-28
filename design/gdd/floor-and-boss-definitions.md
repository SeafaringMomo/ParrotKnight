# Floor & Boss Definitions

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-01
> **Last Verified**: 2026-12-01
> **Implements Pillar**: Pillar 5「Boss 是考试，考的是你的配装」（首要）+ Pillar 4 条 2「Boss 检验必须互逆」+ Pillar 6「练不到答案」（`level_cap` 在此）
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-11-30 — (1) Pillar 4 的「两边都有对」在非墙层没有机制支撑：`hpOnly` 三面全败，说明"只堆一种"被全局惩罚，唯一正确形状是 `hybrid`；修正需要数值平衡（`BOSS_HEAL`/`ARMOR_MAX`），归系统 15 与 Stage A，不在本 GDD 内可解。(2) Pillar 6 只由 `levelCap` 一个未校准的数承载（OQ2），修复即 Stage A 的 debug 时间跳实测。
> **Design Review 2026-11-30 — MAJOR REVISION NEEDED（19 项阻塞）**: 2026-12-01 已逐项修订，见 §Open Questions 与 review log。**关键变更**：Boss 5 由 `penetration` 改为 `endurance`（概念 Pillar 4 条 2 同步改写）；F6 改为整数毫秒 + 净 TTK + 分段腐蚀；F1/F4 增加 `family` 参数并填满 15 行；`band` 统一为 0 基 `bandIndex`；`1/8.4 ≈ 0.056` 改为 `0.119`。CD 的两条 CONCERNS 中，(1) 已由 `endurance` 轴解决（穷举证明三墙可行区两两不相交），(2) 仍待 OQ2。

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
{ enemyId, family, slot, armor, hp, damage, periodMs, incomingPEN, stunMsBase, xpReward }
```
`enemyId`、`family`（`brute`/`stalker`/`swarm`）、`slot`（`front`/`flank`/`rear`）是字符串，**其余七个是整数**。`family` 决定护甲与数值缩放（F1、F4），`slot` 是 `ENEMY_PEN_PROFILE` 与 `STUN_PROFILE` 的列索引（F2、F3）。**敌人与 Boss 永远不持有 `POW/SPD/RES/VIT/HP`。** 这是系统 5 的消费约定，理由必须在这里复述一次：Pillar 5 要求墙是**构造性**的——如果 Boss 也有一套属性，调 Boss 的属性就能让玩家过关，"提交未改的配装 5/5 必败"就变成概率事件而不是构造。**属性是玩家的语言，数值是敌人的语言，两者不互通。**

`incomingPEN` 是**整数千分比**（`0–900`），与系统 3 的 `PEN_permille` 同单位、同理由：浮点相加会让离线重放逐位不一致（C-3）。`stunMsBase` 是整数毫秒。

**`xpReward` 是正整数，单位是 XP 点（N-4，2026-12-24 补入）。** 它是系统 7 的唯一 XP 来源（`xp-and-levels.md:160`：「`EnemyRow.xpReward: int` 是唯一 XP 来源」），系统 10 也读它；而旧稿的 R3 九字段**没有它**——两处消费、零处产出，XP 因此在 schema 里没有来源。它现在进 R3，并受同一套加载期校验（`xpReward >= 1`，与 `damage >= 1` 同一条）。

> **数值还需系统 10 的节奏锚点定。** 系统 10 算出「band 0 达到 `level_cap` 的 80% 需要每遭遇约 122 XP」（`auto-explore-and-encounters.md:31`），而系统 7 锚的是 `XP_BASE = 40`（一怪一级）。两者不一致，且都是未决 OQ（N-15）。**`xpReward` 是这张表的字段，但填什么值仍等那两个系统对齐** —— 本系统只负责让它存在且被校验。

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

**为什么 `PEN = 0`（D-1，2026-12-28 更正）。** 旧稿说「带破甲只会提高 `playerDamage`，所以这是保守读法」——**那句话是反的**。三面墙护甲 **0 / 12 / 9 全部 ≤ 交叉点 `A* = 12.5`**；按系统 5 F1，破甲在 `enemyArmor ≤ A*` 时净亏，所以带破甲只会**降低** `playerDamage`，让「过」更难。因此 `PEN = 0` 不是保守假设，是**给玩家最有利的读法**：它不假装破甲是墙的答案，也不惩罚带破甲的配装。**破甲的价值在普通遭遇（band 1/2 高护甲怪），不在墙上**——见系统 3 fantasy #3 的 D-1 裁定。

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

**⚠ D-4 复核（2026-12-25）：上表的数字无法被任何网格复现，证据基础须重立。**

按系统 5 的公式（F1–F4）逐字实现后：**五个手挑配装的判定逐个复现无误**（tank P/F/F、glass F/P/F、duel F/F/P、hybrid F/F/P、balanced F/F/F），**所以公式与墙的数值是对的**。但**上面那张 269/654/1351 · 0/4/0 · 0/92/0 · 0/385/28 的表，在 288 种步长/上限组合下无一被复现**（总配装数 11,329 也复现不出：同样网格算出 4,772–34,626）。尤其 **B15 的「28 个可行点」在任何网格下都只有 0–6 个**。结论：**互斥性（交集为 0）可以确认，但那三列计数与「28」不可复现，不能作为证据引用。** 详见 `gdd-cross-review-2026-12-25.md` 的 D-4 节与复现脚本。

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

## Edge Cases

- **如果 `floor` 不在任何 `FloorDefinition` 行里**（存档里的楼层大于数据表长度，例如 Beta 的 100 层存档读到 15 层版本）：**拒绝加载，具名报错 `UnknownFloorError(floor)`，不夹紧到最后一层。** 夹紧会让玩家"被传送回第 15 层"而看不出原因；系统 1 的迁移链才是处理跨版本楼层数的地方，本系统不替它兜底。**这条与 Pillar 1 不冲突**——Pillar 1 保护的是角色与库存，不是"任何存档都能开"。
  > **这个错误不属于系统 1 的 `DecodeResult`。** 它是**楼层数据的加载期校验**，在"存档已解码之后"运行，不经过信封的六个阶段。步错（`floor = 99`）与数据错（`UnknownFloorError`）是两件事：前者由系统 20 交给系统 1 的迁移链，后者由本系统在 `setFloor` 时具名抛出。**不要把它塞进 `FailureReason`**——那会把一段纯数据错误伪装成存档损坏，让系统 20 提示"存档坏了"而后备能修的却是一张表。
- **如果某一层没有 `bossId` 但 `floor % 5 = 0`**（例如第 10 层忘了配 Boss）：**加载期校验拒绝。** 每 5 层一个 Boss 是概念的结构承诺；漏配是数据错误，不是可选设计。
- **如果某一层有 `bossId` 但 `floor % 5 ≠ 0`**：**加载期校验拒绝。** 墙出现在非 5 的倍数上会让"每 5 层一考"的节奏失效，也会让离线推进上限（N=2–3 次检验/缺席）的估算错位。
- **如果 `axis ∈ {sustain, dual}` 而 `healPerSec = 0`**：**加载期拒绝。** 见 F6 边界；没有回血的"续航墙"退化成普通墙，诊断屏会点名一条不存在的轴。
- **如果 `axis = endurance` 而 `bossHp ≠ 0`**：**加载期拒绝。** 耐力墙必须不可击杀（否则它退化成"打得慢的普通墙"，纯输出也能过），这是 `endurance` 存在的唯一理由。
- **如果 `axis ∈ {sustain, dual}` 而 `bossHp = 0`**：**加载期拒绝。** 不可击杀的墙无法有净 TTK，`ttk` 腿永远 false——数据自相矛盾。
- **如果 `checks[]` 含词汇表以外的字符串**（如 `"penetration"`）：**加载期拒绝并列出全部未知项。** 诊断屏（17）只能翻译 `survival` / `ttk` / `heal` 三项，第四个词只会得到一个空话。
- **如果同一 band 内两种敌人的 `armor` 差距超过 2 倍**：**允许，但记入 §Open Questions OQ5。** 它会让"换目标"本身成为策略（打低甲怪绕过高甲怪），而本作的队伍是自动选目标的（系统 10）——玩家没有这个操作面，所以实际后果取决于遭遇权重，而不是玩家的选择。**当前 `FAMILY_ARMOR` 的最大层内比恰为 2.00**；再宽就要由系统 10 的权重保证高甲怪真的会出现，否则破甲词条在该 band 变死值。
- **如果 `levelCap` 被外部（系统 7）判定为已撞顶而玩家仍在 band 内**：**上限照常执行，不加等级。** 本系统不管"撞顶后 XP 去哪"——那是系统 7 的职责（它必须定义 XP 在封顶时的去向，否则玩家看到经验条涨而等级不动）。**本系统只保证 `levelCap` 这个数存在且被读到。**
- **如果两层引用同一个 `bossId`**（数据复制粘贴错误）：**加载期拒绝。** 一个 Boss 行只能被一层引用；重复引用会让"这面墙考什么"在两层之间摇摆，也让 Boss 箱的"每层一次"规则（Pillar 1）失效。
- **如果 `poolLayout` 的 `poolsPerScreen` 超出 art bible §6.3.1 的每屏元素上限**（1 灯 + 1 光池链 + ≤3 角色 + ≤4 掉落 = ≤9）：**加载期只警告，不拒绝。** 这是视觉预算问题，不是规则问题；系统 24 投影时必须裁到上限，但数据可以记录"设计意图"。**警告必须具名输出，不能静默。**
  > **与 art bible §4.4 的上界必须一起读。** §6.3.1 给的是**每屏元素数**上限 9（1 灯 + 1 光池链 + ≤3 角色 + ≤4 掉落），而 §4.4 给的是**每屏光池数**（浅层 8–10、深层 2–3）——后者是"一条光池链里有多少个池"，不是元素数。两者不冲突，但 `poolsPerScreen` 必须按 §4.4 的每带区间取值（band 0：8–10、band 1：7–9、band 2：6–8），**并在加载期同时校验两个界**：低于 §4.4 下界 → 警告（光池太少，链读不出来）；超出 §4.4 上界 → 警告。
- **如果 `encounterWeights` 全为 0**：**加载期拒绝。** 该层不会有任何遭遇，等于空层；而空层会让离线推进在该层无限循环。
- **如果 `encounterWeights` 让某一 `slot` 的权重为 0**：**允许，但加载期警告。** `front`/`flank`/`rear` 各自承担不同的 `incomingPEN` 与 `stunMsBase`（F2/F3），把某个 slot 删空等于删掉一条机制（例如删掉 band 2 的 `flank` 就删掉了 band 2 全部的来袭破甲）。**这是 OQ5 的加载期版本。**
- **如果玩家在两面墙之间来回**（打不过 Boss 10，退回 band 0 刷）：**允许，且不产生新强度。** `lootBand` 与 `levelCap` 在 band 0 封顶，所以退回 band 0 只能拿到 band 0 的装备与等级。**这是 Pillar 6 在数据层的落地**——不是靠"禁止回退"实现的，是靠"回退不给东西"实现的。
- **如果数据表在运行时被热更新**（开发期）：**不支持。** 表在 `Loaded` 时冻结；改表必须重启。理由：运行时改表会让离线重放的起点与终点用两份数据，C-3 的逐位一致无法保证。

**退化策略扫描（systems-designer 的 Section E 检查）：**

| 可能的退化 | 本系统的防线 | 剩余风险 |
|---|---|---|
| 一装配通吃所有墙 | 三墙可行区两两不相交（161 点穷举 11 329 个配装，交集为 0） | 抽样网格，非连续空间；Stage A 须重跑（OQ1） |
| 堆一种属性过关 | `dual` 墙要求净输出与存活同时成立 | 可行区窄（161 点下只剩 28 个网格点） |
| 纯输出通吃 | `endurance` 墙不读输出腿，纯输出配装只撑 7.2 s < 30 s | 若 `bossDamage` 被调低，`endurance` 会退化成"随便谁都能撑" |
| 纯防御通吃 | `sustain` 墙要求净输出为正，纯防御配装净输出为负 | 若 `healPerSec` 被调低，`sustain` 会退化成"打得动就行" |
| 等待变强 | `levelCap` + `lootBand` 双封顶 | `levelCap` 曲线未验证（OQ2） |
| 回退刷低级 | band 封顶使回退无产出 | 无 |
| 只打低甲怪绕过高甲 | 自动选目标（系统 10），玩家无操作面 | 遭遇权重若让高甲怪永不出现，破甲词条变死值 |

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

## Visual/Audio Requirements

**本系统不出像素，出的是让像素有意义的语义。** art-director 视角的落点只有一个字段：`axis`。

| 可见物 | 归属 | 本系统的责任 |
|---|---|---|
| Boss 剪影拓扑 | 23/24 + art bible 原则二 | 提供 `axis`，且**只有三种取值** |
| Boss 光阵（层间唯一差异） | 23 + art bible 原则三 | 提供"哪一层是 Boss 层"（`bossId` 的缺省与否） |
| 深度带色温 | 24 + art bible §4.4 | 提供 `bandIndex`（每 bandIndex 对应多个色温带，映射归 24） |
| 光池排布 | 24 + art bible 原则三 | 提供 `poolLayout` 的抽象值 |
| 地形危害的可读信号 | 10/23 | 只提供 `hazard` 的枚举值 |

**art bible 原则二与本系统的映射（这是本节唯一有裁量权的地方）：**

| `axis` | 剪影语汇 | 比例 | 读法 |
|---|---|---|---|
| `endurance` | 实心厚块（原则二的防御型语汇） | **宽、矮、横向占比最大** | "一堵墙，打不穿" —— 我考你撑不撑得住 |
| `sustain` | 高、软、环状重复、重心高、负空间大 | 原则二原比例 | "你打不动它，它在回" —— 我考你的输出 |
| `dual` | **两种语汇同时在场**：实心厚块 + 外围环 | 叠加，块体取 `endurance` 的宽度减半 | "最后一道题，两种都考" |

> **`dual` 不引入第三种形状语言。** 它是已有两件语汇的叠加（见 §R7 的裁定）。**如果美术实现时认为叠加不可读，改的是 art bible 原则二，不是这里的表**——把 `dual` 降为两者之一会让 Pillar 4 条 2 的"互逆"在第三面墙上失效。

**三条本系统强加给美术的禁令：**

1. **剪影不得靠颜色区分。** art bible §4.2.1 规定世界层没有红色，且色盲表要求"标记不用颜色单独承载信息"。**`axis` 必须投影成拓扑差异，不能投影成色相差异**——否则色盲玩家与调暗屏幕的玩家会失去"题干"。
2. **Boss 层的光阵不随深度带数量变化。** 光阵是"这是 Boss 层"的单一信号（§6.3 道具密度：Boss 层恰好 1 个光阵）；若某层多一个光阵，玩家会把它读成"这里另有东西"。
3. **`hazard` 不得有独立的视觉特效。** band 1 的狭窄、band 2 的腐蚀，其可读性由**光池间距的变化**（art bible §4.4 的 `spacingMultiplier`）承载，不新增粒子或屏幕效果——art bible 原则一规定世界层亮度上限与元素计数。**`spacingMultiplier` 是 art bible §4.4 的字段，不在这里重复定义**；`poolLayout.spacingMultiplier` 只是把它引用到行上（旧文两处各写一份，已删）。

**Audio**：本系统不产生音效。Boss 检验、失败、突破三处的声音回执归系统 30（audio-state-cues），触发条件是 `BossChecking`/`BossFailed`/`BossPassed` 三个状态——**那是系统 15/16 的状态，不是本系统的**。

## Game Feel

**`Core` 类系统不强制本节；本系统也确实没有手感。** 它没有输入、没有计时、没有反馈时机。手感属于系统 6（战斗节奏）与 15（交卷那一刻）。

唯一与"感觉"相关的是**跨层的节奏**：`levelCap` 在 band 间的跃升 + F4 的数值跳变，共同决定玩家跨过第 6 层与第 11 层时是否感到"进了一章"。**判据是感知性的、不可自动测**：跨层后第一次遭遇的怪物，玩家应能在 3 秒内说出"它们更硬了"，而不是"我好像到哪了"。**这条只能由 Stage A 试玩判断，写成 §Open Questions 的试玩项。**

## UI Requirements

**本系统没有玩家界面。** 它不渲染任何屏幕；它对 UI 的唯一影响是数据供给：

| UI 元素 | 归属 | 本系统供什么 |
|---|---|---|
| 诊断屏的"失败的轴" | 17 + 25 | `axis` 与 `checks[]` 的失败项——**17 把失败项翻译成文字，本系统不给文案** |
| 深度显示（"第 N 层"） | 21 + 25 | 当前楼层（由 16/20 持有，本系统只提供 15 层的合法性） |
| 回归面板的层数标量 | 21 | 层数；**本系统只保证"层"这个单位有 15 个合法值** |
| 装备面板的"破甲零收益"提示 | 25 | **无**——系统 3 OQ7 已裁定该提示走静态规则说明，不需要逐目标的 `enemyArmor` |

> **诊断屏的文案不归本系统。** 本系统给出的是 `checks[]` 里**哪一项 false**（`survival` / `ttk` / `heal` 三项之一或多项），17 负责把它变成"Boss 的破甲穿透了你的防御"或"它回血太快，你压不住"。**这是 C-2 的证据字段落地处：若本系统不给 `checks[]` 的逐项结果，17 只能输出"你输了"。**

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
| OQ1 | **F6 的三组墙初始值（`endurance` 0/30/1300、`sustain` 1500/14/1200/heal120、`dual` 400/20/1300/heal100）是脚本在 161 点抽样网格上枚举出来的，未在真实数值下验证。** 网格是 4/6/8 步长、`RES ∈ [8,60]` 的抽样，不是连续空间；`PEN = 0` 是对玩家最有利的读法（三墙护甲 ≤ 12.5，见 F6）。Stage A 的任何参数漂移都可能让某条结论翻转。 | 系统 15 + 本系统 | Stage A 平衡期，debug 时间跳逐面墙 |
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
- **`PEN = 0` 是对玩家最有利的读法（D-1，2026-12-28）。** 三墙护甲 ≤ 12.5 的交叉点，所以带破甲只会降低 `playerDamage`。AC31–34 不带 PEN，等于给了「过」最好的条件；**带 PEN 的配装只会更难通过墙**，所以互斥性不受影响（只会更宽）。这与旧稿「带 PEN 会提高伤害、所以要保守」的推断方向相反。
- **AC30、AC37 无法在 GDD 阶段关闭**，必须靠 Stage A 的 debug 时间跳。
- **`axis` 只有三个取值，art bible 只定义两种剪影语汇。** `endurance` 靠比例、`dual` 靠叠加，两者都不新增语汇但都是新读法。若 23/24 实现时判定不可读，必须回到 §R7 的裁定，而不是在美术层私自加第三种形状——那会让 `axis` 与剪影失去一一对应。
- **`endurance` 墙的"打不死"是数据哨兵（`hp = 0`），不是引擎特性。** 若系统 15 或 6 把 `hp = 0` 解读成"零血目标 = 立即击杀"，测试会看到这面墙"秒过"。**加载期校验（AC8）是唯一的防线，必须在实现时第一条写。**
