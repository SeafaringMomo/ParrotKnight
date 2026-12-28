# Loot and Auto-Pickup

> **Status**: Revised (v4 review findings applied) — **NOT yet re-reviewed**
> **Author**: parakeet + Claude Code (design-system)
> **Version**: 4（2026-12-09，修签名/E2/AC/玩家时刻 + 加数值阈值过滤器 + band 1/2 默认 rare+）
> **Last Updated**: 2026-12-09
> **Implements Pillar**: Pillar 6「练不到答案」（首要）——`lootBand` 是等级上限之外的第二条封顶；Pillar 4「你的配装是答案」——掉落是判断的输入
> **独立复审**：2026-12-09 `/design-review`（full、guided，5 个专家：systems-designer / qa-lead / game-designer / economy-designer / creative-director）对 v3 的结论是 **NEEDS REVISION**（10 项本文内阻塞 + 3 项跨文档阻塞）。v4 逐项落地本文件能改的部分；跨系统项（X6 信封、X7 registry、X11 `BASE_TABLE`、X12 稳态、X13 淘汰顺序、X14 counter-rng 签名）列为 §Cross-References 的 X 项，**不在本文静默改写**。仍需**再跑一次** `/design-review` 才能改判。**用户两项裁定（2026-12-09）：过滤器加数值阈值；band 1/2 默认 rare+。**

> **v3 改变了什么（相对 v2）。** 三个根因：
> 1. **计价基准从「/天」改为「每次遍历 / 每行走小时」。** v2 的 360 场/天假设世界会无限重跑，但系统 16 的 `canWalk = floor < FLOOR_COUNT` 且 `floor` 单调不减——一次遍历 15 层后路永久结束（`cleared`）。「36 层/天」是 MVP 全部内容的 2.4 倍，不可能。所以**本文所有「/天」数字作废**，改用一次遍历 = 150 场 = **187.5 件**（10 行走小时，**18.75 件/小时**）。逐日经济不存在的裁定见 X12，归系统 16/18 与概念。
> 2. **过滤器改为「按 band 三份预设」**（玩家裁定 2026-12-08），随当前 `lootBand` 自动切换。这解决三件事：band 0 的预设可保留普通装（Boss 5 的 k=1 全 HP 普通装正是答案）、换 band 不互相破坏（系统 4 明确允许换 band）、过滤成为每次换 band 的一次真实判断而非一次性设定。
> 3. **契约重写**：`allocEvent` 返回对象 `{eventId, nextCursor}`（v2 把它当整数用）；`seed` 与 `filter` 进 `onCombatResult` 签名（v2 声称必为显式参数却漏掉）；F3 补上遗漏的过滤循环并加 cursor 耗尽守卫；AC 由 41 条重写为可执行集。
>
> 同时保留 v2 已修好的部分：band 0 只出普通/稀有（D7）、败北 `retreat` 也掉落（D6）、位掩码过滤、`filteredOut` 为返回值。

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
onCombatResult(seed, outcome, floor, lootBand, cursor, filter, stalled)
    -> { drops[], filteredOut, cursor }
```

- `stalled = true`（系统 16 的 `isStalled`）：**不掉落、`cursor` 不动**（R3b，C-13/N-B）。
- `outcome ∈ {win, retreat}`：走完整掉落流程（R2–R8）。
- `outcome ∈ {timeout, permastunned}`：**不掉落**，`cursor` 不动，`filteredOut = 0`。

> **签名补上 `seed` 与 `filter`（2026-12-08 v3 修）。** v2 的签名漏了这两个参数，却说 `seed` 「必须是显式参数…否则本系统不是纯函数」（第 317 行）——自相矛盾。v3 把 `seed: uint32` 与 `filter` 放进签名，`onCombatResult` 才是真纯函数。返回值键统一为 `cursor`（v2 的 `cursor'` 与 F3 的 `cursor` 不一致，调用方解构 `cursor'` 会在无掉落路径拿到 `undefined`）。

> **`filter` 是「按 band 三份预设」中的**当前 band** 那一份**（R5）。调用方按 `lootBand` 取对应预设传入；本系统不自己切换。

> **为什么败北也掉（2026-12-08 改）。** 概念第 161 行锁定「败北是否给 XP/掉落 → **给**（按本层普通怪速率）」，理由是不这么做的话卡关时玩家连「练一点」都做不到，而 Pillar 1 说「不死只退」。旧稿 R1 只在 `win` 时掉落，还错误地声称与系统 7 一致——系统 7 在 `win` **和** `retreat` 都给 XP，`timeout` 与 `permastunned` 才不给。本系统现在与系统 7 的判据逐字对齐：**`retreat` 是「打了但没清掉」，有产出；`timeout`/`permastunned` 是「没打」，无产出。**

> **`retreat` 的产出不是 Pillar 6 的漏洞。** Pillar 6 的封顶由 `lootBand` 与 `levelCap` 执行，不由「败北扣光」执行。让失败有产出而强度仍有天花板，才是 Pillar 1 + 6 同时成立的形式。

> **✅ 稳态下 `retreat` 产出为空，现在是设计意图而非缺陷（X12 于 C-13 转正）。** 当 `isStalled` 为真（16 的 5 连败）时离线不再战斗、也就没有 `retreat`——**这正是 R3b 要的**：卡住之后不再有新抽取。旧稿把它记成待修的稳态问题；C-13/D-2 裁定后它是 Pillar 6 的执行机制。玩家「练一点」的通道在**卡住之前**一直开着（R1 保留），卡住之后由 respec 与 Boss 箱承担。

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

**R3b — 停滞之后不再产生新的战斗，因此不再有新的抽取（C-13/D-2，2026-12-25）。**

```
onCombatResult(seed, outcome, floor, lootBand, cursor, filter, stalled):   # stalled: boolean（见 N-B）
    if stalled:                          # 系统 16：isStalled(p) = consecutiveBossLosses >= STALL_THRESHOLD
        return { drops: [], filteredOut: 0, cursor }   # 不抽、不推进 cursor
    ... 正常掉落（R1 的 win/retreat 判据不变）...
```

**队伍卡在墙前（停滞 = 5 连败）之后，本系统不再产生新的战斗掉落。** 不是降低概率，是**零新增抽取**。

> **门是 `isStalled`，不是 `canWalk`（N-B，2026-12-25 修正）。** 旧稿写 `if not canWalk(progression)`。**`canWalk` 在四种情形下都为假**：`floor > FLOOR_COUNT`、连败 5、**一次缺席内第 3 次检验（`check-budget`）**、以及**已通关（`floor-cap`）**。后两种**不是停滞**——用一个混合谓词关门，会让一个还没卡住、只是本次缺席检验次数用尽（或已通关还想继续玩）的玩家**完全停止掉落**，而 9 的「败北也掉 / 练一点」保护的正是这种非停滞情形。所以门只认停滞（5 连败）。这也让签名多了一个显式 `stalled: boolean`：旧签名 `(seed, outcome, floor, lootBand, cursor, filter)` 里**根本没有** `progression`，R3b 调不到判定函数，按字面不可实现。

> **`stalled` 由调用方（18 / 在线循环）从 16 的 `isStalled(progression)` 求值后传入。** 本系统不收 `progression` 整片——它只需要一个布尔，不持有、不判推进。

> **这条与「败北也掉」不冲突，而必须分清（R1 / 概念 161）。** 概念 161 要求「败北给 XP/掉落，按本层普通怪速率」，理由是不这么做卡关时玩家连「练一点」都做不到。**R3b 保留那一条**：卡住之前打得过的每一场（含 `retreat`）照常掉落，那正是玩家「练一点」的来源。R3b 关掉的是**卡住之后的**：`isStalled = true` 时离线不再推进、不再发生战斗，所以也就没有新的 `onCombatResult` 调用——**它不是把已有的败北掉落扣光，而是让「不再有新战斗」这件事在掉落侧保持一致**。
>
> 换句话说：R1 管「一场已经发生的战斗掉不掉」，R3b 管「卡住之后还发不发生战斗」。**两条各管一层，不重叠。** 这也让 §X12 记的稳态边界成为正式规则（旧稿把它记成「已知的坏边界」，现在是设计意图）。

| 状态 | 常规掉落 | Boss 箱 | 含义 |
|---|---|---|---|
| 还在走（`isStalled = false`） | 正常 | 到达 Boss 层时 | 判断的素材来自进度 |
| 卡在墙前（`isStalled = true`，连败 5） | **不再有新战斗** → 无新掉落（已发生的败北掉落照给） | 每次提交都能拿（`maySubmit` 不受限） | 唯一的新形状来自你的判断 |
| 已通关（`cleared = true`） | 零 | — | 内容结束 |

> **这是 Pillar 6「练不到答案」真正的落点（C-13）。** 此前所有封顶——`level_cap` 封 XP、`lootBand` 封可得形状的**分布**、`CHEST_CAP` 封宝箱——**封的都是速率，不是累积概率**。而墙要的是**特定形状**（设计自己的证人是 Boss 5 的 k=1 全 HP 普通装），每抽独立同分布，`P(拿到答案)` 严格随**抽取次数**单调。三天的缺席抽约三倍次数，分布不变，于是**回归越晚严格越好，直到拿到那件形状**。没有任何频率上限能修这个，因为频率上限只改变「每秒多少次」，不改变「抽到为止的总次数上界」。
>
> **「零」是唯一能修的数值。** 一旦卡住就完全不抽，「多挂一天」能买到的额外抽取次数**恰好是 0**。这让 Pillar 6 从「等更久收益更低」变成「等更久**在决定墙的那个维度上收益为零**」——后一句才是概念要的。
>
> **代价与它的正当性。** 卡住时玩家没有常规战利品，只有 XP（13 的溢出通道也随之停，因为溢出由掉落触发）。这是**有意的**：Pillar 1 说失败只付出时间与战利品，而这里付出的是「不再有白给的战利品」。玩家仍有两条路——免费 respec 改配装、Boss 箱给的新形状——两条都要求判断。

> **为什么用 `isStalled` 而不是计一个「本 band 抽了多少次」。** 计数需要新存档字段，且「N 次」是个猜出来的数；而 `isStalled` 是系统 16 已有的判据（连败 5 次），它**本身就是「这个答案错了」的信号**。用已有的信号做门，比引入一个新计数器更不容易与 16 的连败语义冲突。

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

`filteredOut` 只统计**被过滤规则拒绝**的物品件数。**调用 `onCombatResult` 的那一方**（18 的离线循环，或在线循环）把它与同一事件的进包溢出相加，**一次调用**交给系统 13 的 `applyOverflow(essence, n, 'carriedOver')`，按 0.005/件折算（C-4：19 不调本系统，只处理进包溢出；两者在 13 的累加器里相加）。

> **为什么是返回值而不是字段（2026-12-08 改）。** 旧稿的 `filteredOutCount += 1` 有三处问题：(a) 它让本系统变成有状态的写入者，与同节「本系统不拥有任何存档字段」直接矛盾；(b) 信封里没有这个字段的宿主片（`essence` 片只登记 `value, accumulator`）——**C-4 之后 13 已承认它是溢出通道的一个来源**（与进包溢出相加，不进片、只进累加器），所以这一条已由「13 承认来源」解决，不再依赖字段；(c) 它和系统 19 的「满包溢出」会重复计同一个物品。返回值让本系统保持无状态、免去新片、并让计数只发生一次。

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
| **4** floor-and-boss-definitions | `lootBand` | R3 权重表；F2 的 `ilvl` 用全局 `floor`，**不读系统 4 的 band 内 `floorIndex`** |
| **16** run-progression-stall-and-band-gate | `isStalled(progression)`（= `consecutiveBossLosses >= STALL_THRESHOLD`） | R3b 的停滞门（C-13/N-B）：停滞时常规掉落为零。**不是 `canWalk`**——那还含 `check-budget` 与 `floor-cap` |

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
dropOne(seed, subject, lootBand, floor) -> Item

  rarity    = rollRarity(hash32(seed, RNG_DOMAIN.LOOT, subject, 0), lootBand)
  slot      = SLOT[hash32(seed, RNG_DOMAIN.LOOT, subject, 1) mod 3]     # ['weapon','armor','charm']
  affixSeed = hash32(seed, RNG_DOMAIN.LOOT, subject, 2)

  basePool = BASE_TABLE[lootBand][slot]                  # 系统 3 的数据
  baseId   = basePool[affixSeed mod basePool.length]
  return makeItem(baseId, rarity, floor, affixSeed)  # spec 省略 = 按 seed 派生
```

> **第二个参数是 `subject`，不是「必须是 cursor 序号」（C-5，2026-12-25）。** 战斗掉落传的是 `allocEvent` 给出的 `eventId`；宝箱传的是它自己派生的 `h_i = hash32(seed, CHEST, chestEventId, i)`（系统 11 的 F3）。两者都只是**互不相同的 32 位抽样 subject**——`dropOne` 只要求它唯一，不关心它从哪来。这样系统 11 保持「一箱一序号」（`cursor` 每箱只推进一次），且三件档的三件互不相同。旧名 `eventId` 让 11 误以为必须每件分配一个序号，从而与「一箱一序号」冲突。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `seed` | uint32 | 0 … 2³²−1 | 存档 `meta` | 全部掉落采样的根（见「`seed` 的来历」） |
| `eventId` | uint32 | 0 … 2³²−1 | 调用方 | 抽取的 `subject`：战斗掉落是 `allocEvent` 的 `eventId`；宝箱是 11 派生的 `h_i`。只要求唯一（C-5） |
| `lootBand` | int | 0 / 1 / 2 | 系统 4 | 决定权重与 base 池 |
| `floor` | int | 1 … 15 | 调用方（全局层号） | 写进 `ilvl`（N-10 已定：**全局层号**，不是系统 4 的 band 内 `floorIndex`） |
| `basePool` | `baseId[]` | 每 band 每部位非空 | 系统 3 | 该 band 该部位可用的 base 列表 |
| `affixSeed` | uint32 | 0 … 2³²−1 | calculated | 系统 3 R9 要求的域 |
| `Item` | — | — | `makeItem` | `{baseId, rarity, ilvl, affixSeed, spec?}` |

**Output Range:** 一件合法 `Item`（无 `spec`）。
**Example:** band 0、`floor 3`、`affixSeed = 123456789`、`slot = 'weapon'`、`BASE_TABLE[0].weapon.length = 6` → `baseId = basePool[123456789 mod 6] = basePool[3]`。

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
item.ilvl === floor          # floor 是全局层号 1–15，不是系统 4 的 band 内 floorIndex
同 (seed, eventId, lootBand, floor) → 同 item（逐位）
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

onCombatResult(seed, outcome, floor, lootBand, cursor, filter, stalled)

  if stalled:                                           # N-B: 门是停滞，不是 canWalk
      return { drops: [], filteredOut: 0, cursor }
  if outcome ∉ {win, retreat}:  return { drops: [], filteredOut: 0, cursor }
  mult = LOOT_BY_BAND[lootBand].dropMultiplier          # {1.0, 1.25, 1.5}
  { eventId: e0, nextCursor: c1 } = allocEvent(cursor)  # 返回对象
  thr  = hash32(seed, RNG_DOMAIN.LOOT, e0, 3) mod 1000
  n    = dropCount(thr, mult)                            # 1 或 2

  drops = []; filteredOut = 0; c = c1                   # c 是下一次可用的 cursor
  for i in 0..n−1:
      if i > 0: { eventId: e, nextCursor: c } = allocEvent(c)   # 第二件再分配一次
      else:     e = e0
      x = dropOne(seed, e, lootBand, floor)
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

## Edge Cases

### E1 — 传奇在 band 2 是常规品

**期望产量**（一次遍历：每 band 50 场，倍率按 R4 的 1.0/1.25/1.5）：band 0 **0 件**、band 1 **0.625 件/遍历**、band 2 **3.75 件/遍历**。**按 band 内行走时长换算**：每 band 占遍历的 1/3（约 3.33 小时），所以 band 2 约每 **3.33/3.75 ≈ 0.89 小时**一件传奇、band 1 约每 **3.33/0.625 ≈ 5.3 小时**一件。

> **v3 的「2.7 小时 / 16 小时」错 3 倍（2026-12-09 修）。** 它用「整遍历 10 小时 ÷ 该 band 的传奇数」，把 10 小时摊到只占 1/3 时长的 band 上。正确是「该 band 的 3.33 小时 ÷ 该 band 的传奇数」。这个错数会经 X1 抄进系统 3，所以一并修正。

> **v2 的「6.0 件/天」错两次。** 它用倍率 1.0 算 band 2（实际 1.5），且把「整天刷同一个 band」当 120 场（实际一次遍历该 band 只有 50 场；「整天」在 MVP 里根本不存在，见 X12）。按 v2 自己的均分约定，band 2 传奇 = `50 × 1.5 × 5% = 3.75/遍历`。若将来允许重跑同一 band，才谈得上「每天」。

**结论**：**传奇在 band 2 是常规品，在 band 0 不存在。** 系统 3 的 R4 说传奇是「深破甲的唯一路径」——那措辞会被读成「稀有」，而实际是「唯一能出深破甲的稀有度」。band 0 没有传奇，所以 band 0 的破甲教学（系统 4 第 160 行要的「有些目标破甲真的没用」）靠 rare 档的破甲不在池里来完成，而不是靠传奇。

**X1（欠系统 3）**：系统 3 的 R4 措辞「深破甲的唯一路径」应改为「唯一能出深破甲的稀有度」，并附实际产量（band 2 = **3.75 件/遍历**，约 **0.89** band 内小时一件）。**这是措辞修正，不改任何数值。**

### E2 — band 1/2 默认 rare+ 过滤掉约 48% 的掉落是正常的

**band 1/2 默认 `minRarity = 1`（rare+，2026-12-09 裁定）**：一次遍历 187.5 件里，约 **97.5 件**通过（10 + 31.25 + 56.25）；**90 件被过滤**（占 48.0%）。若玩家收紧到 `epic+`：约 **32.25 件**通过（7.5 + 24.75），**155.25 件被过滤**（82.8%）。band 0 默认全通过（保 Boss 5 的普通装答案）。

**这不是 bug。** 过滤的全部意义就是把「看不过来的量」变成「能看的量」。

**但必须记录代价，而且要记录得准确。** 旧稿说「`filteredOutCount` 每天约 2,000 件 → 10 essence/天，所以过滤阈值决定 essence 日流量」。**这句话在背包已满的稳态下不成立**，因为通过过滤的物品也会因包满而溢出。

**下面的表只算「溢出 + 被过滤」这条 0.005/件的通道，且是「冷包（从空开始）」的情形。它不含手动拆解通道——见紧随其后的警告。**

```
一次遍历，背包从空开始（60 格），只算 0.005 通道：
  全通过（187.5 件）：60 进包 + 127.5 溢出 → essence = 127.5 × 0.005 = 0.6375/遍历
  rare+ （187.5 生成 → 97.5 通过，其中 60 进包、37.5 溢出，90 被过滤）
       溢出 37.5 + 被过滤 90 = 127.5 件 × 0.005 = 0.6375/遍历
  epic+ （187.5 生成 → 32.25 通过，全部进包（<60），155.25 被过滤）
       = 155.25 × 0.005 = 0.77625/遍历
```

> **v4 修（2026-12-09）：v3 的 0.9375 是错的。** v3 写「全通过 … essence = 187.5 × 0.005 = 0.9375」，但标题是「背包从空开始」——只有 **127.5** 件溢出，60 件在包里，不能算进 0.005 通道。把 60 件同时算成「进包」又算成「essence」，是二次计数。正确是 `127.5 × 0.005 = 0.6375`。**背包从空开始**的区间是 **0.6375–0.77625**（最大值是 epic+：只通过 32.25 件、全部进包，其余 155.25 全走 0.005）。**但这不覆盖「背包进入遍历时已满」的情形**——那时 187.5 件全部走 0.005，得 **0.9375**（系统 19 的 E11）。所以 **0.005 通道的真实区间是 0.6375–0.9375**（19 的 X4 已记，本行同步）。v3 的「0.64–0.94」数值对但记账错（它把 60 件同时算进包和 essence）。

> **⚠ 0.005 通道不是主水龙头——别据此算购买次数（2026-12-09 修，交系统 13）。** 本系统只报 `filteredOut` 件数与这 0.005/件的溢出分量。**真正的 essence 主通道是系统 13 的手动拆解**：本会话拾取、本会话拆解的物品按 **1.0/件**（`essence-and-dismantle.md:20/74/95/170/339`）。一次遍历进包的 60 件若是本会话物品，手动拆就值 **60 essence**，是 0.005 通道（0.64）的约 94 倍。所以：**「一次 120 essence 的购买需要约 128 次遍历」「forge 在 MVP 内不可达」这两句在 v3 里是错的，已删除。** 一次购买的真实成本（含手动通道）≈ **2 次遍历**，且这与 X12（单次遍历即终结）的组合是「一生至多一次 forge」还是「重跑后约 2 次遍历」，**归系统 13 与系统 16/18 裁定（X5、X12）**，本系统不替它们回答。

> **「放宽过滤器 → 更少 essence」在 0.005 通道内方向正确，但含手动通道时反转。** 冷包里 epic+ 的 0.77625 > rare+ 的 0.6375（窄过滤把更多物品推去 0.005，反而多出 essence）；但一旦把「进包的 60 件可 1.0/件手动拆」算进来，**窄过滤让进包件数减半，essence 大降**。所以 v3 的「稳态近似下 filter 不增减 essence，只决定你看什么」**这句删除**——它在两条通道上都站不住。本系统只保证：`filteredOut` 是件数、进包件数归系统 19、定价归系统 13。

### E3 — 过滤器全空 = 全捡

**若玩家把过滤器清空**（`minRarity/slots/attrs/minAttr` 全 0）：**全部通过过滤**。

**但「全捡」不等于「全得」**：60 格背包约 3.2 行走小时就满（一次遍历 187.5 件），之后的约 **127.5 件走溢出**（0.005/件）。这是**玩家自己的选择**，不是错误。

**处置**：不警告、不阻止。但系统 25 应显示「当前 band 的过滤：全部」。理由与系统 8 的 E5（降级装备）一致：**玩家的判断权不受系统保护**。

### E4 — `affixSeed mod basePool.length` 的相关性

**同一个 `affixSeed` 永远配同一个 `baseId`**，因为 F2 用取模派生。

**这不构成问题**：玩家看到的是装备，不是 seed。而 `deriveAffixes` 把 `baseId` 当输入之一，所以相关性不减少形状多样性。

**一处需要注意**：若 `basePool.length` 恰好是 2 的幂（如 8），`affixSeed mod 8` 只取低 3 位——系统 2 的 `lowbias32` 已保证低位质量与高位相同，所以仍然均匀。`length ∈ {1, 6, 8}` 三种都要有用例（**AC15b**，v2 误写为 AC33）。

### E5 — `dropMultiplier` 的上界是 1.5

**期望产量**（一次遍历，50 场/band，背包 60）：

| 配置 | 件/遍历 | 全通过时背包满 | 从未被看见 |
|---|---|---|---|
| **现行混合 1.0 / 1.25 / 1.5** | **187.5** | **3.2 h** | **68.0%** |
| 三个 band 全取 1.5（合法上界） | 225 | 2.7 h | 73.3% |
| 三个 band 全取 3.0（被拒） | 450 | 1.3 h | **86.7%** |

**判据**：上界是「**一次遍历里，留在地上、从未进包的掉落不得超过 80%**」。现行混合 68.0%、合法上界 73.3%，都通过；3.0 给出 86.7%，越过。判据必须落在 73.3% 与 86.7% 之间才真正判断，所以取 80%。

> **v2 的判据表整张作废。** v2 用「360/450/540 件/天」当三档，把「360」当成一个真实配置——但 360 是「倍率全 1.0」的假设，450 是混合，「540」是「全 1.5」。在 MVP 里它们不是三种可发生配置（遍历只有一次）。v3 改以一次遍历的真实混合算：187.5 件、68% 未见。

> **v3 自查修正（重要）**：重基到「/遍历」后，原判据「< 90%」不再有判别力——合法上界 73.3% 与非法 3.0 的 86.7% **都**小于 90%。所以判据改成 **80%**，落在两者之间。这条是重算时被发现的，不是原判据。

**处置**：上界 **1.5**，取值 `{1.0, 1.25, 1.5}`（精确集合）。改它必须重算上表与 essence 流量。

### E6 — 掉落在背包满时仍发生，但不算作 `filteredOut`

**若背包已满**（60 件）：通过过滤的物品**仍然被生成**，然后交给系统 19 的溢出队列。

**为什么不提前停止掉落**：那会让「背包满」变成一个**负面状态**（掉落停止），而 Pillar 6 要求「挂机不产生新强度」——掉落停止也是「不产生」，但它让玩家觉得「我亏了」。**溢出转 essence 让满包保持中性。**

> **这些物品不计入本系统的 `filteredOut`（2026-12-08 改）。** 它们通过了过滤；只是装不下。若两条出口都计，同一件物品会被折两次 essence（系统 13 的 0.005 走两遍）。

### E7 — 离线一次传入大量掉落

**若系统 18 重放一次遍历（10 行走小时 = 15 层）**：15 层 × 10 场 = **150 次 `onCombatResult`**，每次 **1 或 2 个 `allocEvent`**（F3），合计 150–300 个序号。

**要求**：与系统 7 的 E2 同构——**不得设「每批掉落上限」**。限制它就等于让离线比在线少掉，那是 C-3 要防的分叉。**这条义务落在系统 18 的批处理上，不在 `onCombatResult` 上**——单次调用最多 2 件，谈不上被截断（旧 AC32 因此是空的）。

## Dependencies

**上游（3 个，都有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **2** counter-rng | **硬** | `allocEvent`（返回 `{eventId, nextCursor}`）、`nextUint32(ctx)`、`weightedPick(h, w)`；`RNG_DOMAIN.LOOT = 1` | ✅ 系统 2 第 101 / 190 / 526 / 546 行已列本系统 |
| **3** item-and-affix-model | **硬** | `makeItem`、`deriveAffixes`、`slot(baseId)`、`RARITY_RANK`、`BASE_TABLE` | ⚠ **部分** — 系统 3 已列本系统，但 `BASE_TABLE` 与它内部的 `TABLE` 均未定义（X11） |
| **4** floor-and-boss-definitions | **硬** | `lootBand`、`FLOOR_COUNT`/`BOSS_FLOORS` | ⚠ **部分** — 中文稿下游表仍写已被取代的 `lootTable.dropMultiplier`；英文稿下游表**缺本系统行**（X9） |
| **16** run-progression-stall-and-band-gate | **硬**（C-13 新增，N-B 收窄） | `isStalled(progression)` 一个纯谓词（**不是 `canWalk`**） | ✅ 单向读取，16 不需要知道 9 存在 |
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
| 系统 11 必须复用 `dropOne`，**每件派生一个互不相同的 `subject`，整箱只分配一个 `allocEvent`**（C-5） | 宝箱与结算两套掉落逻辑会漂移；若每件一个序号则与「一箱一序号」冲突 |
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

## Visual/Audio Requirements

**本系统无直接视听输出。** 掉落的可见表现（物品飞入背包、稀有度揭示）归系统 25（vue-panels）与 `sound-designer`。

**唯一属于本系统的视觉要求是「过滤器的当前状态必须常驻可见」**：玩家必须随时知道「我现在在捡什么档次的」，因为过滤决定了他看到什么，而看不到的东西不会提醒他自己被过滤了（E3）。

**art bible §3.4「UI 形状语法：刻意不像世界」适用**：过滤器面板属于 UI 层。

**声音**：无。稀有度揭示音由 `sound-designer` 设计，本系统只提供 `rarity` 字段。

> **稀有度提示音必须服务于「分类」而非「中奖」（v3）。** 本节拒绝「我抽到了」的老虎机幻想，而一个按稀有度升级的庆祝音就是老虎机的奖励通道。requirement：揭示音只用来让玩家**认出**这件东西是什么档（分类），**禁止**对 legendry 做额外的庆祝花腔/金光暗示。这条边界写给 `sound-designer`，否则声音设计会默认做成老虎机版。

## Game Feel

**不适用。** `Category: Economy`，本系统没有输入响应、动画或时机——它是结算后的一次纯函数调用。

「手感」发生在别处：掉落飞出与揭示归系统 25，返程摘要的累积感归系统 21。

`/design-system` 规则：Game Feel 对 `Economy` 类别是可选的。本节写成「不适用 + 理由」而不是留占位符，是记录这个判断。

## UI Requirements

**本系统提供数据，不做界面。** 三处消费：

| 消费方 | 读什么 | 显示什么 |
|---|---|---|
| **25** vue-panels | 当前 band 的 `filterPresets[lootBand]` 三字段 | 过滤器面板（三个控件映射到位掩码），标明「当前 band N」；**必须常驻显示当前档位**；换 band 时提示该 band 的预设值 |
| **25** vue-panels | 三个 band 的 `filterPresets` | （可选）band 切换时提示「band 2 掉落 28% 史诗；你的预设仍是 rare」 |
| **25** vue-panels | `RARITY_WEIGHTS[lootBand]` | （可选）「本层掉落：史诗以上 12%」（band 1：epic 11% + legendary 1%；band 2：epic 28% + legendary 5% = 33%） |
| **21** return-summary-panel | 会话内累加的 `filteredOut` | 「过滤掉了 N 件」（按稀有度拆分）；**摘要只说件数**，不要暗示玩家调过滤能多拿。0.005 通道一次遍历约 0.64–0.78，但含手动拆解（1.0/件）时方向反转（E2），所以 essence 口径归系统 13，摘要不报 essence |

**两个必须可见的状态**：

| 状态 | 条件 | 含义 |
|---|---|---|
| 当前 band 过滤全开 | `minRarity === 0 && slots === 0 && attrs === 0` | 背包会 3.2 小时满（E3） |
| 当前 band 过滤很严 | `minRarity === 3` 且 `lootBand === 0` | **永远不会有掉落**（band 0 无传奇） |

> **第二个状态是 2026-12-08 才出现的**：band 0 收窄后，「传奇过滤器 + band 0」不是「约一周一件」，而是**恒为空**。UI 必须提示这一点，否则玩家会以为系统坏了。

> **第一个状态需要提示但不阻止。** 玩家有权全捡；但他应该知道后果。

**禁止的界面行为**：不给「这件比身上好/差」的自动徽章、不做装备评分、不默认按推断质量排序（R6 的边界延伸到 UI）。

> **区分「呈现事实」与「替玩家排序」（v3）。** R6 禁止的是系统**替玩家判断**；它**不**禁止 UI 把判断所需的事实摆在眼前。所以：**允许**并排显示当前装备的同一部位形状、目标 Boss 的护甲/回血、该件的形状与总 24 点、玩家主动选择两件对比、中性的排序（部位→稀有度→baseId）；**禁止**自动「更好/更差」徽章、自动装备、按推断质量默认排序。否则 60 件 × 与身上对比 × 与 Boss 对比会变成 `creative-director` 镜片警告的「只看数量产生疲劳」——而疲劳是被禁掉的辅助造成的，不是数量造成的。这条是给系统 25 的义务。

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
| **X10** | `chest-system.md` R4 / F3 | `dropOne(rngState, lootBand, floor)` → `dropOne(seed, subject, lootBand, floor)`；**整箱一个 `allocEvent`、每件派生一个 `subject`**（C-5）；宝箱产出必须过 `passesFilter` | ✅ **已落地 2026-12-25（C-5）**：11 的 F3 已改为 `dropOne(seed, h_i, …)`，R4 重复体已删 |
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
| **AC12** | `for floor ∈ {1,15}: item.ilvl === floor`（`floor` 是全局层号，N-10 已改名）。**仍需系统 3 补 `ilvl ∈ [1,100]` 的 `RangeError` 校验**（其当前只校验 `affixSeed`）——那是系统 3 的欠账，不是本系统的 | 字面量 + 跨系统 |
| **AC13** | **⛔ BLOCKED（X11）**：`validateBaseTable()` 与错误码 `base-table-empty(band,slot)` 都**不存在**，`BASE_TABLE` 本身在系统 3 未定义。落地时：任一 `(band,slot)` 为空 → 抛该错，九对全测；每个 id 前缀 ∈ `^(weapon\|armor\|charm)\.`（防 charm 池混入 weapon id） | 配置校验（blocked: X11） |
| **AC14** | 同 `(seed, eventId, lootBand, floor)` 两次 → `toStrictEqual`（含 `spec` 为 `undefined`） | 纯度 |
| **AC15** | 固定 `(seed, lootBand, floor)`，对 `eventId ∈ 0..99` 生成，断言 `affixSeed` 的去重数 ≥ 90（**样本量 100 已写明**） | 统计（有样本量） |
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
| **AC22** | 固定 `seed, floor, lootBand, cursor, filter`（**注意：`onCombatResult` 没有 `eventId` 参数**，签名见 R1/F3）：`onCombatResult(seed, 'win', floor, lootBand, cursor, filter)` 与 `…'retreat'…` 的 `drops` 与 `cursor` **逐位 `toStrictEqual`**（两者都走完整掉落流程） | 字面量（输入已钉死） |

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
| **AC41** | `onCombatResult(…, stalled = true)` → `{drops: [], filteredOut: 0, cursor}` 且 **`cursor` 逐位等于入参**；同一份输入令 `stalled = false` → 正常产出。**并断言门只认 `stalled`**：在非停滞下（含 `check-budget`、`floor-cap` 的等价 `stalled = false`）掉落照常，防止实现回退成 `if (!canWalk(p))` | 行为（N-B） |
| **AC42** | `dropOne(seed, subject, …)` 对**两个不同 `subject`** 产出不同物品的三处取样；同一 `subject` 两次调用逐位相同。**宝箱三件档**：`chest.eventId = E`、`t = 3` → 三件的 `subject` 为互不相同的 `hash32(seed, CHEST, E, 0/1/2)`，三件不全等（C-5 的撞车守卫） | 行为 + 注入 `hash32` 替身 |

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
| **D1** | RNG 契约与系统 2 冲突（`advance()` 不存在） | 已改：一个物品一个 `allocEvent`，`index 0/1/2`；件数判定用首事件的 `index 3`（R2 / F2 / F3）。**C-5（2026-12-25）补充**：`dropOne` 的第二参数是广义 `subject`——战斗掉落传 `allocEvent` 的 `eventId`，**宝箱传 11 派生的 `h_i`、整箱只分配一个序号**。所以「一次掉落一个 `allocEvent`」只约束战斗路径，不约束宝箱 |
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
| **OQ3** | ~~`ilvl` 写 `floorIndex` 对不对？~~ **✅ 已闭合 2026-12-25（N-10）：参数改名为 `floor`（全局层号 1–15），`item.ilvl = floor`。** 与系统 4 的 band 内 `floorIndex`（0–4）不再同名；系统 3 的 `ilvl` 域是 1–100，MVP 只用到 1–15，是其子集 | F2 的字面量 / AC12 | ✅ 已闭合 |
| **OQ4** | ~~**过滤器能否按「属性数值 ≥ N」过滤？**~~ **已解决（2026-12-09 裁定）**：R5 的 `FilterPreset` 增 `minAttr`（单属性位）+ `minValue`（阈值），F4 增第 4 条判定分支，AC26b 验收。用户裁定加数值阈值到 MVP——它是唯一能编码**形状假设**的过滤器，也是幻想「我说了算」真正要的工具（系统 3 第 68 行把「哪个稀有度更好」称作反幻想）。代价：多一字段对、bag 迁移多两字段、系统 25 UI 多数值输入 | — | 已裁决 |
| **OQ6** | **band 1 是否出 epic？** 系统 3 的 OQ1 建议 band 1 只出普通/稀有；系统 4 第 162 行引用它时写成了 band 0。本稿保留 band 1 的 11% epic（PEN 在 band 1 有赚有亏），但这是**替系统 3 做的选择**，必须由系统 3 确认 | R3 的 band 1 表 | 系统 3 复审 |
| **OQ7** | **逐日经济是否存在？** 「一次遍历后能否重走旧层刷本 band」= X12。本文件所有数字都改成「/遍历」，但如果将来允许重跑，需要重新定义 /天 与 essence 定价 | 全部 /天 口径、系统 13 定价 | 系统 16/18 + 概念（**最高优先级**） |

**不构成 open question 的三件事**（已定，写下来防止被当成待决）：

- **过滤只读单件、禁止比较** —— R6，已锁定，AC29/AC30 机器化。
- **`dropMultiplier` 上界 1.5** —— F3 / E5，判据是「看不见的份额 < 80%」。
- **未通过过滤转 essence** —— R8，已锁定（件数随返回值交给系统 13）。

> **OQ6 是本稿最需要外部裁定的缺口。** band 0 已经收窄，但 band 1 是否出 epic 直接决定「band 1 能否出 PEN」。系统 3 自己倾向「不出」，系统 4 的交叉点论证倾向「出」，本稿选择了「出」并把它标注出来，而不是把一个跨系统的裁定藏在本系统里。
