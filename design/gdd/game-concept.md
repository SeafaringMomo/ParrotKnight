# Game Concept: 地牢行者 (Dungeon Walker)

*Created: 2026-11-23*
*Status: Draft*

---

## Elevator Pitch

> 它是一款自托管的 2.5D 等距挂机地牢游戏：你和一名随从自动寻路、自动战斗、自动开箱，一层层往深处打——直到某个 Boss 连赢你们五次，队伍就停在那里等你回来换装、加点，重新出发。
>
> Test: Can someone who has never heard of this game understand what they'd be doing in 10 seconds? → Yes: you watch a party dive, it gets stuck on a boss, you re-gear and send it back.

---

## Core Identity

| Aspect | Detail |
| ---- | ---- |
| **Genre** | Idle / incremental + 2.5D isometric dungeon crawler（挂机主导节奏，ARPG 主导掉落与装备） |
| **Platform** | Web（浏览器；服务器自托管，跨设备同步为 Beta 目标） |
| **Target Audience** | Achievers + 配装/优化型玩家（主）；低压力玩家（次） |
| **Player Count** | 单人 |
| **Session Length** | 5–15 分钟（**日常回归**：回来开箱、换装、提交新配装）；想深入时 30–120 分钟（**主动游玩**）。离线 8–24 小时为常态 |
| **Monetization** | none（hobby 项目） |
| **Estimated Scope** | Large。**18–24 个月是乐观端**；TD 实测 ~950–1,950 小时（已作废，见 Scope Tiers），按 15–25 小时/周 = **1–2.6 年**。别只看这一格，看 Scope Tiers |
| **Comparable Titles** | Melvor Idle（离线节奏）、Diablo 系（稀有度与词条的读法）、Dredge（黑暗中的光）。销量数据：not researched |

---

## Core Fantasy

你经营一支能自己往下打的队伍。真正属于你的不是操作，是**判断**——配哪件装备、点哪个属性、让随从跟谁。你的判断决定它能走多深，以及哪一个 Boss 它打不过。

*"Which fights it clears" — not "survives": the party never dies (Pillar 1), so survival is not the stake. Depth cleared is.*

---

## Unique Hook

> **它像挂机地牢游戏，而且队伍会一直往下打——直到某个 Boss 连赢它五次，因为**它穿的那套配装打不过。** 然后它停在那里，带着诊断报告等你。**

The "and also" test: idle games usually auto-resolve everything; ARPGs usually demand full manual play. This game hands over **at the point of failure** — and, crucially, **the failure is the build's, not the hands'.**

> **The earlier wording said "然后它在那里等你" for every boss.** That was stale after offline auto-boss was kept: a boss the party *can* beat does not stop, so the sentence described a situation the design no longer contains. It also overstated uniqueness — **every idle game has a wall**; "it stops because it lost" is not the novelty. **The refit answer is.** The hook is that the failure arrives with a diagnosis naming the axis, and the fix is a build decision rather than a reflex.

---

## Player Experience Analysis (MDA Framework)

### Target Aesthetics (What the player FEELS)

| Aesthetic | Priority | How We Deliver It |
| ---- | ---- | ---- |
| **Expression** (self-expression, creativity) | 1 | 装备词条、属性点、随从姿态、essence 花法——怎么配是玩家的事。**技能点属 Alpha**，MVP 不发 |
| **Challenge** (obstacle course, mastery) | 2 | Boss 是配装检查：自动队用你**上次提交的配装**打，打不过说明**配装错了**，不是操作错了 |
| **Fantasy** (make-believe, role-playing) | 3 | 从第 1 层到第 100 层，越深越像传奇 |
| **Submission** (relaxation, comfort zone) | 4 | 离线自动推进、自动开箱的底色 |
| **Discovery** (exploration, secrets) | 5 | 更深的层、更稀的词条、没见过的 Boss |
| **Sensation** (sensory pleasure) | N/A | 不做视听奇观；提灯法则靠静态手段承担氛围 |
| **Narrative** (drama, story arc) | N/A | 不做剧情战役 |
| **Fellowship** (social connection) | N/A | 单人 |

### Key Dynamics (Emergent player behaviors)

- 玩家会在新掉落时停下来，比较两个词条不同但都"有用"的装备
- 玩家会为了一个卡住的 Boss 回去改配装，而不是硬刷
- 玩家会在"现在把 essence 花在眼前这件上"和"攒着给后面更好的那件"之间犹豫
- 玩家会给离线设成"自动开箱"，以换取回来时更长的开箱序列

### Core Mechanics (Systems we build)

1. 自动寻路 + 自动战斗 + 自动拾取（队伍自己打）
2. 四档稀有度装备 + 词条比较 + 换装（**无自动装备**）
3. 属性点分配（**无自动加点**）；技能点在 MVP 不发
4. 宝箱三档 + Boss 箱，离线累积（上限 30，可自动或手动开启）
5. 离线推进 + 每次缺席推进上限 + 5 连败停止（停滞探测）+ **提交配装重试**
6. 拆解掉落 → essence（唯一的可兑换资源）

---

## Player Motivation Profile

### Primary Psychological Needs Served

| Need | How This Game Satisfies It | Strength |
| ---- | ---- | ---- |
| **Autonomy** (freedom, meaningful choice) | 配装、加点、随从姿态、essence 花法、开箱时机（自动/手动可设） | Core |
| **Competence** (mastery, skill growth) | 卡住的 Boss 被新配装打过；诊断屏说得出"我上次错在哪" | Core |
| **Relatedness** (connection, belonging) | 随从是唯一的伙伴关系 | Minimal |

### Player Type Appeal (Bartle Taxonomy)

- [x] **Achievers** (goal completion, collection, progression) — How: 层深记录、稀有度收集、节点推进
- [x] **Explorers** (discovery, understanding systems, finding secrets) — How: 词条组合、更深层的新怪与 Boss
- [ ] **Socializers** (relationships, cooperation, community) — 单人
- [ ] **Killers/Competitors** (domination, PvP, leaderboards) — 明确排除

### Flow State Design

- **Onboarding curve**: 第 1 层自动打完，第一件白装自动进包，提示一次"换上"，并在换装后立刻显示击杀所需刀数的变化
- **Difficulty scaling**: 每 5 层一个 Boss；Boss 血量与伤害按层深曲线增长
- **Feedback clarity**: 换装后立刻看到击杀所需刀数变化（阈值反馈，不是百分比）
- **Recovery from failure**: 退回本层入口，代价是**时间与本层 Boss 箱**（每层一次，失败只是延迟，不扣已有库存）；随时可再试；同一 Boss 5 连败后暂停并**给出败因诊断**

---

## Core Loop

### Moment-to-Moment (30 seconds)
队伍自动寻路、开打、掉落。你在看，不在操作。随从跟随、自动攻击。

### Short-Term (5-15 minutes)
掉落进包 → 比较 → 换上 → 看到"这场少打两下" → 下一波更快。

**这个"数字变成手感"的瞬间是游戏的心跳。** 如果玩家感觉不到换装带来的打法变化，整个 Expression 通道就空了。

### Session-Level (30-120 minutes)
回来 → 开箱（自动或手动）→ 换装 → 加点 → 拆解 → **提交新配装重试 Boss** → 再挂上离线 → 关掉。

> **两种会话并存，不是一个数。** 5–15 分钟是**日常回归**：开箱、换装、把新配装交上去，然后关掉。30–120 分钟是**主动游玩**：想深入时坐下来把 1–15 层重打一遍、试词条组合。Core Identity 那格的 5–15 分钟说的是前者。两者不是矛盾，是两种不同的坐法——但**日常回归那个必须成立**，因为挂机类型的大部分会话都是它。

### Long-Term Progression
1–100 层，深度即分数。每 5 层一个 Boss。技能随等级解锁，装备随稀有度解锁词条**选项**（形状，不是点数变大）。

### Retention Hooks

- **Curiosity**: 更深的层、没见过的 Boss、更稀的词条
- **Investment**: 累积的层数、essence、装备
- **Social**: 无
- **Mastery**: 把卡住的 Boss 用新配装打过去

---

## Game Pillars

### Pillar 1: 不死，只退

失败付出的是**时间**，永远不付出角色，也不收回已有的东西。

*Design test*: 争论永久死亡 vs 退回时，选退回。退层代价：**一次 Boss 失败结束本次缺席**——你不在时它走不了更远，剩下的窗口归零。它**不**付出角色（队伍永不死），**也**不收回战利品：Boss 箱只是**延迟**不丢，败北照给过期那一段的 XP 与普通掉落，重试与 respec 免费。**代价只有时间。**

> **改写（2026-12-28，W-15）。** 原文写「付出时间和战利品」，但同一段的 design test 自己就写「Boss 箱失败只是延迟」——**宣言与测试互斥**。机制侧核实：`16` 的 R3「一次失败的 Boss 检验结束本次缺席」+ `D-3` 的 6 h 上限，使失败的代价是**本次缺席的剩余窗口**（可测：B5 失败损失约 3.3 h 窗口）；而 Boss 箱不丢、`retreat` 照给掉落与 XP、重试与 respec 免费——**「战利品」那半句没有任何机制兑现**，故删除。这一改让支柱与机制逐字对齐，且仍守住核心：**不付出角色**。
>
> **为什么不改成「加一个真实代价」（选项 a）。** 2026-11-23 删 25% 背包损失的结论同样适用：任何「扣东西」的失败代价都会**污染接手测试**——玩家接手是为止血，不是为判断，而 Pillar 5 要测的恰是后者。不要重新引入那个洞。
>
> **已知不均匀点（记 OQ，不并入本支柱）：** 按标称 40 min/层，6 h 缺席恰好在第 10 层用光，所以 **B10 失败几乎不损失窗口**（赢也是立刻到期），而 B5 失败损失约 3.3 h。代价强度随楼层递减——这是平衡问题（`IDLE_GAIN_CAP_SEC` 与层时长的关系），不是支柱表述问题。见 `<game-concept.md>` §Open Questions。

> **The 25% inventory loss was deleted on 2026-11-23.** It failed four separate tests: it was degenerate below 4 items (n=1 → 100% under `ceil`); "25% by value" had no denominator because the MVP has no currency; exempting equipped gear made the optimal play "wear the best thing, carry nothing", turning it into a beginner tax rather than Pillar 4's situational cost; and `0.75⁵` meant five offline losses destroyed **76% of the bag** while the player was asleep. Most decisively, **it contaminated the takeover test**: staying to fight cost one 25% hit, leaving cost up to 76%, so a player took over to *stop the bleeding*, not to *judge* — and the MVP would have measured loss avoidance while reporting it as Pillar 5 passing.

### Pillar 2: 路自己会走

游戏在没有你的时候推进，只在必须你出现的地方停。

*Design test*: 离线能打完 Boss 时允许；离线为一个开箱停下则拒绝。
停止分类：**只有 Boss 5 连败是阻塞型**；开箱、加点、换装、随从姿态都是延后型（排队，回来一起处理）。

**一次缺席的完整契约**（此前六项全部未定义，是本次修订补的规格）：

| 项 | 值 | 备注 |
|---|---|---|
| 推进上限 | **N = 2–3 次 Boss 检验/缺席** | 安全网。没有它，"相邻 Boss 共用一条轴"这类设计错误仍可能一夜推进几十层 |
| 停滞探测 | **同一 Boss 5 连败** | 它是**探测器**（"这个答案错了"），**不是长度调节器**。5 这个数不算弱——它本来就不负责控制长度 |
| 宝箱上限 | **30**（结构性上界） | 只封**宝箱**。**D-3 之后缺席被钳到 6 h，故实际最多 10 箱，30 不可达**——它是结构性上界，不是会被触及的饱和点 |
| 100 层之后 | **终局态**：停止推进，报告"已通关" | 没有终局态时期望胜利数无界，第 100 层是个悬崖 |
| 手动/提交重试的败北 | **计入** 5 连败 | 否则玩家可以靠反复重试绕过停滞探测 |
| 败北是否给 XP/掉落 | **给**（按本层普通怪速率） | 否则卡关时玩家连"练一点"都做不到，而 Pillar 1 说不死只退 |

> **`30` 这个上限不是停滞，而 D-3 之后它也不再可达。** D-3 把缺席钳到 6 h（`IDLE_GAIN_CAP_SEC`），6 h 只产 10 箱，所以「回来越晚越赚」的洞现在**由 6 h 上限堵住，破胶布 —— 这正是 Pillar 6 要的**。上限 `30` 保留为结构性上界（防整数越界），不再是设计上的饱和点。旧文说「由 Pillar 5 的 band-cap 堵住」——那是 D-3 之前的归因，现已由时间上限直接执行。

### Pillar 3: 变强要改变结果

每次升级改变的是"这场能不能赢、能推进几层"，不是百分比。

*Design test*: 争论 +2% 伤害 vs 少打一刀时，选少打一刀。

### Pillar 4: 你的配装是答案，每个选择都有代价

两条通道分开：**获取**（打到更高稀有度）是奖励通道，可以纯升级；**配置**（穿哪件、点哪个属性、随从跟谁）是取舍通道，每个选择换走点什么。

*Design test*: 争论无脑更强 vs 有取舍时，选有取舍。且代价必须是**情境性**的——两边都有对的时候，否则不是选择，是明显的错误答案。

**这条支柱此前只有宣言，没有机制。** 四处修改让它成立：

1. **词条是形状，不是大小。** 每部位有固定的属性**预算**，词条在预算内**随机分配形状**——传奇是**形状不同**，不是**统一更大**。这样"穿更高那个"不再是答案。（`:153` 原句"获取是奖励通道，可以纯升级"已删——那句话本身就是"穿更高数字"的根源。）
2. **Boss 检验必须互逆。** 三面墙、三根轴：**耐力型**（Boss 打不死，考你撑不撑得住 30 秒）vs **续航型**（DPS 压不过回血）vs **双轴型**（两者都要）。同一个配装不可能同时赢两个，所以必须换。
   > **改写（2026-12-01）。** 原文是「破甲型（DEF 无效）vs 续航型」。系统 4 的设计审查证明了**任何可击杀的墙都只给「输出 × 有效生命」一个乘积排序，攻防完全可互换**，所以破甲型墙永远只能奖励更高的乘积，不可能奖励防御（穷举 2 万多个数值网格，零解）。因此第一面墙改为**不读输出腿**的耐力墙。**破甲的机制没有消失**——Boss 5 仍带 70% 来袭破甲，作用从「让你打不动」变成「让你的护甲不值钱，逼你投血量」；破甲作为日常威胁保留在 band 2 的侧翼敌人上。详见 `design/gdd/floor-and-boss-definitions.md` §F6。**注意：本条的诊断屏例句「Boss 的破甲穿透了你的防御」仍然成立**（`incomingPEN = 700` 确实把减伤从 16.6% 削到 5.6%），但它现在点名的失败轴是 `survival`，不是「打不动」。
3. **有 respec。** 单机、无货币、无死亡的环境里，错误加点没有出口就是永久软锁，而且会污染症状判断（分不清是装备错还是配装锁死）。**免费 respec 在本项目里是对的**——这里是单机爱好项目，没有需要保护的竞技公平。
4. **败因诊断屏。** Boss 失败时点名失败的轴："Boss 的破甲穿透了你的防御" / "Boss 的回血压过了你的 DPS" / "杂兵淹没了你的随从"。

> **诊断屏不是 UI 装饰，它是这个假设的测量仪器。** 没有它，玩家分不清"我回来变强了"和"我回来判断对了"，而整个核心假设要测的正是后者。

### Pillar 5: Boss 是考试，考的是你的配装

**Boss 是对你上次提交的配装的检验。自动队用那份配装打；打不过，说明这份答案是错的——不是队伍打得差。**

墙是**构造性检验**：耐力墙对只堆输出者、回血超过你 DPS 的 Boss 对只堆防御者，按下去就必败。（**D-1，2026-12-28：这里不再写「破甲 Boss」**——线的证明已确认没有破甲型墙，破甲是对普通遭遇的词条，不是墙的轴。见 Pillar 4 条的改写注。）**接手 = 现在就交一份新答案**，而不是"打得更好"。

*Design test*: 争论"Boss 能否在我强到一定程度时自动结算" → 可以（离线允许，见 Pillar 2）。但**提交未改的配装必须 5/5 失败**（构造性，不是概率），**改对的配装必须 ≤2 次尝试内通过**。

> **This pillar was rewritten on 2026-11-23, and the reason matters.**
>
> The old text said takeover had "a higher win rate." That is an **execution gap**, and it is unsound for three reasons the review established:
>
> 1. **It contradicts the Core Fantasy's own words** — "真正属于你的不是操作，是判断." A real-time skill axis is exactly the operation the fantasy disclaims.
> 2. **It cannot be tuned.** The old model needs the auto engine to be competent on ~34 non-wall bosses *and* run at 2–5% efficiency at a wall. No engine is both. (CORRECTED: this is an *identity-conditioned* impossibility, not an arithmetic one — a fixed execution discount is buildable. It is fatal because of *which skill axis it installs*, not because the maths fails.)
> 3. **It made the pillar unfalsifiable.** "差距大到玩家能感觉到" has no instrument.
>
> **The axis is now a build check.** This is cheap, coherent, and delivers the fantasy verbatim: judgment decides depth, not reflexes. The 5-loss stop becomes "the exam paper came back marked wrong," not "you got unlucky."
>
> **Realtime manual fighting survives as a presentation layer, not as a skill axis.** The camera cuts to the boss, and there is one button: 提交并重试. The live dungeon view stays; the manual dexterity layer does not.

> **Weak-pillar warning (re-attributed).** The earlier version blamed "keeping offline auto-boss." **That was the wrong attribution** — keeping offline auto-boss is fine. The real cause was the **axis**. This warning now asks: *can the diagnosis screen make a player name the failed axis on their own?* If not, the hook degrades — but it degrades to a puzzle that does not teach, not to a button that does nothing.

### Pillar 6: 练不到答案

刷一个卡住的层，边际强度为零。

`level_cap = f(floor_band)` 写进 `FloorDefinition`，掉落也由每层的 `lootTable` 限定在同一 band。于是"再挂一天"**不产生任何新强度**；唯一过关的路是 Boss 箱里的装备，或用 essence 买的东西。

*Design test*: 争论"该不该让玩家刷过卡点"→ 不该。**"等更久"必须无效，否则天花板是回归频率的函数，不是判断的函数。**

> **两条机制让这条支柱从宣言变成可执行（2026-12-25，C-13 与 D-3 裁定）。** 跨 GDD 评审证明：`level_cap` 封 XP、`lootBand` 封**可得形状的分布**、`CHEST_CAP` 封宝箱——**三者封的都是速率，不是累积概率**。而墙要的是**特定形状**，每抽独立同分布，`P(拿到答案)` 严格随**抽取次数**单调。所以「等三天」严格优于「等一天」，直到拿到那件形状为止。任何频率上限都修不了这一条。
>
> 1. **停滞之后不再有新战斗，因此不再有新抽取**（系统 9 的 R3b）：队伍连败 5 次、`canWalk = false` 之后，离线不再推进、不再发生战斗，所以**不再有任何新的常规掉落**。「多挂一天」在决定墙的那个维度上能买到的额外抽取次数**恰好是 0**。唯一的新形状来自 Boss 箱，而 Boss 箱要求玩家提交一份新答案。**这与「败北也掉」（概念第 161 行）不冲突**：卡住之前打得过的每一场照常掉落，那是「练一点」的来源；R3b 关的是卡住之后的新抽取。
> 2. **离线收益封顶 6 小时**（系统 20 的 `IDLE_GAIN_CAP_SEC = 21600`）：缺席无论多长，最多推进 6 小时的进度（约 9 层，**不含 Boss 15**）。所以「回来得越晚」不再更好——6 小时之后的每一分钟都是死的。
>
> **这两条一起，把「回归频率」从强度的函数里删掉了。** 单靠 app 1，玩家仍可以靠「多抽几次普通掉落」碰运气；单靠 2，卡住之后仍可以靠刷有上限但不为零的掉落慢慢攒。两条都要，Pillar 6 才成立。

> **This pillar exists because the concept was otherwise disproving its own hypothesis.** The party stalls at a boss; the stall is blocking, so the player must return to unpause it; each return brings 8–24 hours of loot and levels. **The player came back stronger whether or not they decided anything.** The ceiling was a function of *return cadence*, not *decision quality* — and an MVP built that way would have measured "players return" and reported it as "players judge." One number per band closes it.

### Anti-Pillars (What This Game Is NOT)

- **NOT 没有你也能赢的 Boss**: 如果提交未改的配装也能过，钩子就是假的
- **NOT 自动优化的配装**: 队伍可以自己战斗，不能自己决定。无自动装备、无自动加点

- **NOT 没有你也能赢的 Boss**: 如果接手不改变结果，钩子就是假的
- **NOT 自动优化的配装**: 队伍可以自己战斗，不能自己决定。无自动装备、无自动加点
- **NOT 缺席惩罚**: 没有体力、连续登录、FOMO 活动；宝箱满 30 只停止累积，不丢不扣
- **NOT 全程手动战斗**: 会推翻离线核心，并把战斗工作量翻倍。**注意：这条现在同时是 Pillar 5 换轴的依据**——实时手动战斗作为技能轴已被移除，只剩表现层
- **NOT 实时操作技能轴**: 核心幻想明说"真正属于你的不是操作，是判断"。任何需要手速或时机才能过的东西都不属于这个游戏
- **NOT 用"等更久"换强度**: 见 Pillar 6。挂机类型的默认答案在这里被明确否决
- **NOT 剧情战役**: 一个人 1–2 年做不完
- **NOT PvP / 排行榜**: 外部比较会让人去抄攻略，毁掉 Expression 通道（理由不是"需要服务器"——Fastify 已在计划里）

---

## Inspiration and References

| Reference | What We Take From It | What We Do Differently | Why It Matters |
| ---- | ---- | ---- | ---- |
| Melvor Idle | 离线也继续的节奏、平静的界面 | 我们是 2.5D 有画面的，不是表格 | 验证挂机受众存在 |
| Diablo 系 | 稀有度配色、词条读法、掉落光束 | 我们不手动跑图打怪 | 验证掉落可读性标准 |
| Dredge | 黑暗中的光、幽暗氛围 | 我们不是恐怖游戏，光在说明"你在哪" | 验证提灯视觉方向 |
| 放置奇兵 / Dungeon Squad | 自动战斗 + 编队 | 我们的 Boss 是**配装检查**，不是自动结算；有实时地牢画面但**没有实时操作轴** | 验证品类可行性 |

**Non-game inspirations**: 矿井头灯（主角那一盏灯的叙事）、中世纪石砌建筑的三面受光。

---

## Visual Identity Anchor: 提灯法则 (Lantern Law)

### The rule

**只有被照亮的才存在——而主角提的那盏灯，是你唯一的光。**

### Supporting principles

**1. 三面三色.** 每块石头恰好三种平涂（顶最亮、左中、右最暗，无渐变），三个多边形就读出体积。

*Design test*: 争论给石块加渐变 vs 保持三色平涂 → 三色平涂。任何渐变都留给光，不留给几何。

**2. 形状对比分开生物与建筑.** 生物（主角、随从、怪物、掉落）是唯一有曲线或不对称的形状。

*Design test*: 争论让一个新的怪物也用方盒子 vs 给它自己的曲线轮廓 → 给它自己的轮廓。每个敌人都有自己的剪影。

**3. 两个光源，一个层级.** **火炬照亮世界，战利品自己发光。** 掉落物是自发光的小灯池。

*Design test*: 争论把一件暗处的传奇调暗以维持"只有灯池是亮的" vs 让它自发光 → 自发光。在黑暗里看不见的战利品不是奖励。

### Colour philosophy

世界是窄而冷的范围（虚空 `#0B0E14` → 板岩 `#2B3240`），由一盏暖色主光照亮（`#FFA23A`）。稀有度是唯一的饱和自发光颜料，并按亮度分级。

**亮度阶梯（2026-11-23 重算，每个值都由 sRGB→CIE L\* 公式实地验算，不是估的）：**

| 档 | 色值 | L\* | 对 `#0C0F16` 对比度 |
|---|---|---|---|
| 普通 | `#6E7884` | **50.0** | 4.27:1 |
| 稀有 | `#4792C8` | **58.0** | 5.67:1 |
| 史诗 | `#BE89F4` | **66.0** | 7.37:1 |
| 传奇 | `#F69790` | **72.0** | 8.90:1 |
| *（提灯）* | `#FFA23A` | *74.4* | 9.56:1 |

**两条硬约束，以后改任何一个值都要重新满足：**

1. **升序。** 越稀有越亮。旧版写的是 `93 / 81 / 60 / 52`（降序），于是**最稀有的掉落是场上最暗的东西**——方向是反的。
2. **全部低于提灯的 74.4。** 旧版普通白装算得 **L\*92**，比主角的灯亮 **18 个 L\***，一片白装会盖过唯一的强调，**提灯法则自己那条"一个强调 = 你在哪"被自己的数值打破了**。

> **旧版的四个数是错的，原因写在下面，留作记录。** 原文写"紫 `#A65CF0` L\*60 / 红 `#F04A3E` L\*52（紫亮 8）"，但用文档自己给的 hex 算出来是**紫 54.1 / 红 55.9——红更亮**。两套事实不可能同时为真。上表是重算后的结果。

**两条铁律：**

1. **火炬照亮世界，战利品自己发光**（above）
2. **颜色只做边框和光晕，永远不做文字色.** 真实的对比度是：史诗 `#BE89F4` 对 `#0C0F16` **7.37:1**，传奇 `#F69790` **8.90:1**——**都高于 WCAG 4.5:1**。所以本规则**不是**因为对比度不足，而是因为：**红绿色盲下这几个色相彼此几乎不可分**，且颜色一旦承载信息、玩家就必须依赖光晕之外的颜色辨识，那就把"能看见"赌在了一个会随屏幕、光照、色觉变化的通道上。物品文字保持高亮度的米白。

> **旧版此处写错了，留作记录。** 原文说"紫色在 `#0C0F16` 上约 3.4:1，红色约 3.2:1，都低于 4.5:1"。实测是 **4.94:1 和 5.25:1（旧 hex）**，**都高于** 4.5:1，而且**红的比紫的高**——原文连顺序都反了。规则本身是对的，**支撑它的论证是错的**，现在换成真正的理由：色盲可辨性，不是对比度。

**非颜色稀有度标记**（项目级规则）：普通平框 / 稀有单倒角 / 史诗双倒角 / 传奇带冠框。稀有度不靠颜色单独成立。

> **这条规则只在面板里成立，在地上的掉落里不成立——必须分成两套。** 倒角是**边框**规则；地面掉落是一个 ~28px 的 ADD 混合光池，**双倒角渲染不到加法混合的精灵上**。所以地面上的稀有度会退回纯色相，正好是这条标记要补的洞。
>
> **地面掉落需要自己的第三通道**（且不能是颜色）：**光池半径、光柱高度、粒子数**。得有一条与面板**不同**、但在同样的亮度阶梯下成立的配方——留给 `/art-bible` 定，但**必须在 art bible 里定**，不能默认"边角规则在地面上也管用"。

**主角那一盏灯**：主角恰好一个暖色强调——提灯。这样"我在哪"在任何细节画出之前就有答案。

> **技术上，这盏灯不能是黑暗贴图上的一个移动洞。** 每次重新 `render()` 都会重建整条 mip 链，逐帧做不起。可行做法是：**移动光 = ADD 精灵**；只有**作者手工摆好的光池**能是贴图上的洞。
>
> 这带来一个**必须由 art bible 回答的设计问题**：主角走在两个光池之间时，黑暗不跟着他——"你在哪"就断了。两种解法：光池沿走廊摆成**连续带**（不留缝），或主角**自带一小圈 ADD 光晕**（不必是洞）。**这是设计层的"黑暗中的人怎么读"问题，不是技术层能定的。**

### Sizing consequence

At ~28–36 px tall on a 1280×720 field, a character is a silhouette plus one accent. Design for that.

---

## Target Player Profile

| Attribute | Detail |
| ---- | ---- |
| **Age range** | 18–40 *(guessed)* |
| **Gaming experience** | Mid-core |
| **Time availability** | 工作日 10–20 分钟看一眼，周末长一些 |
| **Platform preference** | 浏览器；可能手机上瞄一眼 |
| **Current games they play** | Melvor Idle、Diablo 赛季、放置类 |
| **What they're looking for** | 有成长感但不必每分钟操作；配装决策有分量 |
| **What would turn them away** | 需要持续在线的体力机制；纯数值膨胀没有决策 |

---

## Technical Considerations

| Consideration | Assessment |
| ---- | ---- |
| **Recommended Engine** | Web — Phaser 4.2.1（画面与循环）+ Vue 3.5.46（UI 层）+ TypeScript 7.0.2；Fastify 5.12.8（REST 后端，Beta） |
| **Key Technical Challenges** | 离线进度必须是按时段向前的模拟（不是速率公式）；前后端状态同步；四档稀有度在暗背景下的可读性 |
| **Art Style** | 2.5D 等距，提灯法则 + 低多边形石砌 |
| **Art Pipeline Complexity** | Medium（代码绘制矢量/低多边形，无 3D 资产管线） |
| **Audio Needs** | Minimal（开箱、掉落、Boss 战的短音效） |
| **Networking** | Client-Server（Fastify REST，Beta） |
| **Content Volume** | 100 层（FloorDefinition 数据行）、20 个 Boss、4 档稀有度、约 50 件装备 *(guessed)* |
| **Procedural Systems** | 层内怪物与宝箱刷新为随机 |
| **Rendering requirement** | WebGL required. Canvas 2D fallback dropped — see below |

**Engine status on disk**: Web is already configured in `project.yaml` (Vite 8.3.4, TypeScript 7.0.2, Phaser 4.2.1). Vue and Fastify are installed as dependencies but **not yet wired** — nothing imports them. `@vitejs/plugin-vue` 6.0.11 is installed but **not registered in `vite.config.ts`**, so no `.vue` file compiles today.

### Pre-code architecture decisions (TD-FEASIBILITY, 2026-11-23)

These four are cheap now and expensive once the first Vue panel exists. All four were taken.

**1. Shared pure rules module first.** `GameState` plus the pure step and offline functions move into one browser-free module with a versioned schema, before scene or UI work. Hard rule: **zero imports of `phaser`, `vue`, or DOM types** in that module. `src/game/rules.ts` already obeys this.

*The scaffold's architecture is already the right one.* `update(state, input, tuning, dt)` is a pure step function, state is a plain object, and randomness is a seeded generator passed explicitly. It was written for a moving square, but the seam is correct for both offline simulation and the later Fastify backend.

**2. WebGL required; Canvas fallback dropped.** `hasWebGL()` becomes a support check with a clear unsupported-browser message, not a second renderer. Phaser 4's Canvas renderer is deprecated and supports none of the new rendering features. **The honest reason is filters and WebGL masks** — and the earlier wording had this backwards: a plain `GeometryMask` is **Canvas-only** (Phaser's own source says "not supported in WebGL. Create a Mask filter instead"), while the **Filter** system is WebGL-only. Blend modes are *not* the argument either: Canvas maps both `ADD` and `ERASE`. Maintaining two renderers doubles visual QA for no player benefit.
>
> **`hasWebGL()` should mirror the engine, not exceed it.** Phaser 4 requests a WebGL **1** context (`getContext('webgl')`), while the scaffold tests `webgl2` first — stricter than the renderer, so it could reject a browser that would have worked. Either test `webgl` or construct the game and catch the failure.

**3. Floors as data; one parameterised scene.** `FloorDefinition { rooms, poolPositions, monsterFamilies, bossId, lootTable, levelCap }` rows plus `setFloor(floorId)`. Phaser Scenes are a lifecycle and render-layer concept, not a content-organisation concept — splitting *into* per-20-floor scene files would be a refactor to undo. Under this structure, per-20-floor splitting later is a **data** split and the scene does not change. Also: the scene holds exactly one floor's objects at a time (destroy or pool on transition), and floor-specific *code* (boss mechanics) is a strategy object keyed off the definition, never a branch in the scene.

> **One condition the earlier text omitted.** "Per-20-floor splitting later is a data split" holds for **logic only**. A boss that changes camera behaviour, adds a stencil reveal, or swaps the darkness technique is **not a data row**. Define the strategy interface **now** with both `step()` and an optional `present(scene)` hook, or floor 30 is exactly the refactor this decision claims to avoid.

**4. Thin `.vue`, logic in `.ts`.** TypeScript 7.0 ships no JavaScript API (and no `tsserver`), so `vue-tsc` is unavailable on this pin — `yarn build` (`tsc --noEmit && vite build`) **cannot type-check the contents of `.vue` files**. Convention: `.vue` files stay declarative templates; all logic lives in `.ts` files that `tsc` does check, plus an `env.d.ts` shim declaring `*.vue`.

> **The failure mode is narrower than the earlier text claimed.** A malformed template or bad `<script>` syntax **does** fail the build — `vite build` runs the Vue compiler. What slips through is a **type error inside `<script lang="ts">`**, because Oxc/Rolldown strip types without checking them. Also: `env.d.ts` must sit **inside `src/`** (or be added to `"include"`, currently `["src"]`) or `tsc` never loads it; and `declare module '*.vue'` gives a **default export only**, so **no named type exports from SFCs, ever** — shared types live in `.ts`.
>
> And the "no shadow type-checking gap" framing is already aspirational: `tsc --noEmit` today does **not** check `tests/`, `vite.config.ts` or `playwright.config.ts`. The gap exists before Vue is added.

### Offline simulation (the hardest piece)

**Offline progress must be a pure function of `(savedState, elapsedSeconds, rngCursor)`**, where `elapsedSeconds` is *supplied*, never read. In MVP the supplier is local (`Date.now() - lastSeenAt`); when Fastify lands it becomes the server's answer and the client clock is demoted to cosmetics. Same function, different caller.

**It cannot be `elapsed × rate`.** The party stops at a boss after five consecutive losses, so if it stalls at hour 2 of an 8-hour absence, boss progress stops at hour 2. XP and loot have the same problem: they come from fights that may not have happened. The resolver must be a **forward simulation over time segments**.

> **Corrected: the 30-chest cap is NOT a stall.** It is a rate limiter on *chests only* — XP and bag loot continue past it. So the earlier claim that "once the 30 cap is reached, further time creates nothing" is wrong, and the real consequence is the **opposite**: there is no wall between "return tomorrow" and "return in a week", so **returning late is strictly better, forever**, until the boss wall. That is the same hole as "returning alone wins", and Pillar 6's band-cap is what closes it.

**Offline ticks coarser than online.** Online is 1/60 s; 24 hours at that rate is 5.2 million steps and a visible freeze on return. A 1-second offline tick is 86,400 steps. Two tick resolutions share one rules module — a deliberate, documented approximation. Offline results will not be bit-identical to watching it live.

> **The 10–40 ms figure was measured on the wrong workload.** It is credible **for a tick that does almost nothing, on desktop V8**. A measured toy tick (3–8 RNG draws, a weighted loot pick, a bag push) runs 132–344 ns/step ⇒ 11–30 ms for 24 h, 70 ms for 7 d. That says nothing about mobile JIT (realistically 3–10× slower), a **real** tick that resolves a fight and pathfinds, or a 7-day absence — which is the worst realistic case, since Safari ITP allows ~7 days. **Treat the offline budget as unmeasured until it is measured on a phone against the real resolver.**
>
> **Two consequences the earlier text missed.** (a) The synchronous call blocks the page; because the rules module is DOM-free (decision 1), running it in a **Worker** or in 10 ms slices is nearly free — and a 200–800 ms freeze on first paint after a holiday is exactly when the player judges the game. (b) **Every offline-relevant duration must be an integer number of seconds.** At a 1 s tick the divergence is *small* only if walking a room, killing a monster, crossing a floor and opening a chest each take whole seconds. If any takes 0.7 s the error compounds per monster and the boss may not even be reached. **This is a data-authoring rule to fix now, not to discover later.**

**The RNG must be serialisable.** `makeRng(seed)` currently returns a closure whose internal cursor is unreachable — fine online, unusable across save/load and unusable for server-side recomputation. It becomes a **counter-based generator** whose state is a plain number in `GameState` (`rngCursor`, advanced per draw, seeded from `hash(baseSeed, cursor)`). This is non-optional: it is hours of work that prevents unrecoverable loss.

> **But a counter-based RNG is not reproducible across tick rates.** It draws in a different *order* when the number of ticks differs, so a 1 Hz server replay cannot validate a 60 Hz client run. Until that is resolved, "the save is what the server can reproduce" needs the **offline function to be server-only**, or **one shared tick rate**.

**The line that currently breaks it is NOT `src/main.ts:104`.** That clamp, `this.acc += Math.min(delta / 1000, 0.25)`, is **correct and should stay**: without it the loop would spin ~480k steps in one frame. Phaser's `TimeStep` already pauses on hidden and `resetDelta()` on visible, so the clamp is not what discards 8 hours.
>
> **What is actually missing is that no wall-clock anchor is persisted and no offline function is called.** The bug is the absence of `lastSeenAt` in the save and the absence of the offline call on boot. Naming `main.ts:104` sends a reader to change the wrong line — and that change would make things worse.

**Save durability.** Safari's ITP deletes script-writable storage (localStorage, IndexedDB) after roughly 7 days without site interaction, and browsers may evict under pressure. An idle game whose whole loop is "return after days" sits on that fault line. An **export/import save-file button** (download `GameState` as JSON, paste it back) belongs in the MVP, not Beta — a few hours of work against unrecoverable loss.

> **But an unbounded bag makes that button worse, not better.** A measured toy run produced **2,110 items in 24 h** and **14,774 in 7 days**; at ~150 B each that is ~300 KB in a day. The first thing to break is not the quota — it is **`JSON.stringify` on the main thread every save** (300 KB–1 MB, tens of ms, growing without bound), then reading an unbounded array back into a Vue panel. Fixes that belong in the MVP: **bag cap (60) + overflow auto-dismantles to essence**, and store items as **`{ baseId, rarity, ilvl, affixSeed }`** deriving the rolls — which also makes the item table the single source of truth for affix pools.
>
> **A silent-loss trap the schema decision does not yet cover.** `JSON.stringify` drops function-valued properties **without error**. Decision 3 makes boss mechanics "a strategy object keyed off the definition" — if that object or any class instance ever lands in `GameState`, the save loses its methods **silently**, and the failure appears on the **next load**. A `structuredClone` round-trip assertion in a unit test is the cheap guard, and it belongs in the same "hours against unrecoverable loss" bucket as the RNG cursor.

**Clock spoofing is acceptable in MVP**: single-player, no leaderboards, no monetisation (the anti-pillars say so). What changes on migration: the server must recompute from its own `lastSeenAt` (only possible because the rules module is DOM-free); two devices claiming one interval (deferred to Beta); and idempotency (a claim needs a server timestamp/nonce so a retry does not pay twice).

### Phaser 4 + Vue coexistence

The "Phaser canvas + Vue DOM overlay" pattern is correct and needs no reactive store shared between the two — it needs a plain store both read, with strict one-way flow. Pitfalls, in order of how soon they bite:

1. **Pointer events.** The DOM overlay swallows every click meant for the canvas unless the overlay is `pointer-events: none` with `pointer-events: auto` re-enabled on interactive panels. First thing to break, easiest to misdiagnose.
2. **Coordinate spaces diverge.** `scale: { mode: Phaser.Scale.FIT }` scales the canvas only; DOM UI does not follow. Layout UI in CSS and keep it resolution-independent. Anything anchored to a world position (a chest tooltip) must be projected world → camera → CSS pixels manually — keep that list tiny.
3. **Keyboard focus collides.** `src/main.ts` sets `input: { keyboard: false }` and reads `window` keydown directly. The moment a Vue panel has an `<input>` (skill points, save name), typing drives the game. Rule: when a modal is open, suspend game keyboard handling (`uiCapture` flag on the store).
4. **Reactive proxies must not cross the boundary.** Phaser never reads Vue reactive objects; Vue never reads live Phaser objects. The game loop publishes a throttled snapshot (4–10 Hz is enough for panel numbers; pixel art at 60 Hz stays inside Phaser). Use `shallowRef` / `markRaw` for anything large.

Minor: `pixelArt: true` sets `antialias: false` and `roundPixels: true`. On flat-shaded isometric diamonds, disabling AA makes diagonal edges ragged unless everything is axis-aligned. The flag should be set deliberately, not inherited from the scaffold.

### Lantern Law rendering

Achievable in Phaser 4 with static authored lighting: no custom render node, no shader, no 3D pipeline. Verified against the shipped source:

- `Phaser.BlendModes.ADD` is additive — light pools.
- `Phaser.BlendModes.ERASE` produces holes. **Corrected:** it is `destination-out` **on Canvas only** (`GetBlendModes.js`); on WebGL it is `FUNC_REVERSE_SUBTRACT` with `func [ZERO, ONE_MINUS_SRC_ALPHA]` — equivalent for alpha erasure, but not the same thing. The conclusion holds; the stated mechanism did not.
- `DynamicTexture.erase()` exists.

**The technique that must be got right:** do not erase holes in a darkness rectangle drawn over the composited scene — that removes the scene too, and depends on draw order. Build the darkness in a **separate `DynamicTexture`**: fill it black at the chosen alpha, `erase()` circular holes at the authored pool positions, draw it over the scene, then additive pool sprites on top. **Phaser 4 buffers `DynamicTexture` commands — `render()` must be called.** Regenerate on floor change.

**Four traps, verified in the shipped source (`phaser@4.2.1`):**

1. **`addDynamicTexture(key)` returns `null` if the key already exists** (`TextureManager.js:733-761`). A `create()` that calls it gets a **truthy texture on floor 1 and `null` on every floor after** — then draws nothing, silently. The texture lives on the `TextureManager`, so it survives `scene.restart()`. **Create it once and reuse, or `textures.remove()` on `SHUTDOWN`; never create it inside `create()`.**
2. **Every `render()` rebuilds the mip chain** (`needsMipmapRegeneration` after each render). Once per floor: irrelevant. **Once per frame: not.** This is why the hero's lantern cannot be a moving hole — see below.
3. **Draw count is `N+1`, not `2`.** The technique is 1 darkness overlay + **N** additive pool sprites; each authored pool is at least one more display object.
4. **WebGL context loss will happen to an idle game.** The renderer re-creates its GL wrappers on restore but **does not repopulate a `DynamicTexture`'s framebuffer** — on restore the darkness texture is blank and the whole screen goes flat. Needs a `RESTORE_WEBGL` handler that re-renders it. Days-to-discover, because the symptom is the entire screen.

**Do not use `this.lights` / `setLighting(true)`** — WebGL-only, sample-based, expects normal maps. Authored light masks match the concept better and are cheaper.

The colour rule maps directly: rarity is ADD-blended pool sprites carrying the four hues while the world stays in its narrow cold range; the non-colour rarity markers mean the frame geometry carries the information, so the look survives colour-blindness and a dimmed screen.

---

## Risks and Open Questions

### Design Risks

**The earlier framing split these wrongly.** It listed "钩子可能被削弱" as one *balance* risk — implying it could be tuned. It is not: an axis chosen wrong cannot be tuned, only replaced. Split into axis risk and magnitude risk, and add the two specification risks the earlier list omitted entirely.

**Axes (specification — cannot be tuned away):**

- **接手轴的歧义** *(omitted before)*: "接手" could mean a build check or a skill check. If it drifts back toward real-time operation, it contradicts the Core Fantasy's own words and no amount of tuning fixes it. **Resolved 2026-11-23 (Pillar 5 rewrite) — but it is the first thing that will drift back.**
- **Pillar 4 未实现** *(omitted before)*: the pillar had a declaration and no mechanism. Four rarity tiers on one gradient is a dominant strategy; no stat table, no per-boss check, no respec, no diagnosis means "配得更好" collapses to "穿更高那个". **Partially resolved 2026-11-23 (Pillar 4 rewrite); the mechanism still has to be built and proven.**

**Magnitude (balance — genuinely tunable):**

- **钩子幅度**: even with the build-check axis, if a player cannot tell *which* axis failed, the hook reads as noise. Diagnosis-screen legibility is a tuning target, not a constant.
- **挂机与主动的重心漂移**: 最初描述是纯挂机，现在有了配装决策。如果两边都没做好，两头不讨好。
- **1–100 层可能是 100 次重复**: 如果词条和 Boss 设计撑不起层次感，后面 50 层是空转。**This is now the largest unaddressed design risk** — the concept names it and still offers no mechanism. Floor modifiers, depth-gated affix pools and floor themes are candidate answers; none is chosen.

### Technical Risks

- **离线一致性**: 服务器时间与客户端时间、离线期间掉落与经验、跨设备状态同步。这是最难的一块 **（TD-FEASIBILITY: CONCERNS，可解）**。开箱数、经验、掉落都必须是按时段的向前模拟，不是速率公式。
- **存档被浏览器删除**: Safari ITP 在约 7 天无交互后删除 localStorage / IndexedDB。导出/导入存档必须在 MVP 内。
- **前后端状态分歧**: 已由"共享纯规则模块 + 版本化 schema"这条预代码决定回答（见 Technical Considerations）。
- **`lastSeenAt` 缺失**: 真正的集成点**不是** `src/main.ts:104` 的 clamp（那个是对的，必须留），而是**存档里没有墙钟锚点、启动时没有调用离线函数**。见 Technical Considerations 的更正。
- **离线性能未实测**: 10–40 ms 是在"几乎什么都不做的 tick、桌面 V8"上测的。真实 tick + 移动端 3–10× + 7 天缺席 = 未测量。用 Worker 或切片，并在手机上实测。
- **离线/在线胜率一致性**: 1 秒 tick 与 60 Hz 的差异，只有在所有时长都是**整数秒**时才是小差异。这是**现在就要定的数据编排规则**。
- **背包无界**: 24 小时 ~2,110 件、7 天 ~14,774 件。先崩的不是配额，是主线程上的 `JSON.stringify`。背包上限 60 + 溢出自动拆解。
- **`JSON.stringify` 静默丢方法**: 任何类实例或带方法的策略对象进入 `GameState`，存档会无声丢方法，**下次读档才炸**。`structuredClone` 往返断言。
- **WebGL context loss**: 挂机游戏开几天一定会遇到；`DynamicTexture` 的 framebuffer 不会自动重建，整屏变平。需要 `RESTORE_WEBGL` 处理。
- **`addDynamicTexture` 对已存在的 key 返回 `null`**: 写在 `create()` 里会第一层正常、之后每层静默画空。创建一次并复用。
- **`.vue` 不在类型检查范围内**: TypeScript 7 无 JS API，`vue-tsc` 不可用。已由"薄模板 + 逻辑进 `.ts`"这条约定回答——但注意 `tests/` 和两个 config 今天也**不在** `tsc` 范围内。

*(已撤销：Node 26 未安装。TD-FEASIBILITY 裁定这不是风险——Vite 8.3.4、Vitest 5.0.5、Playwright 1.64.1、Fastify 5.12.8 全部支持 Node 24.12.0，参考文档明确说 24 是整套工具链的预期运行时。)*

### Market Risks

Each claim names its source or says "not researched"; never a figure from memory.

- 挂机品类竞争密集（not researched）
- 自托管浏览器游戏获取玩家困难（not researched）

### Scope Risks

**PR-SCOPE verdict: OPTIMISTIC** (producer agent, 2026-11-23). The scope and the tier structure are sound; the calendar numbers are optimistic, and the optimism sits in the MVP line and in the unstated assumption of near-full-time work on a stack the developer has never used.

**TD-FEASIBILITY estimate: ~950–1,950 hours** was the *original* 32-system figure. **It has been retired as a planning number** (2026-11-24): it was derived by dividing a total by 32 systems, and it cannot be reconciled with the tier rows — Alpha's own upper bound equalled it. The per-tier table in Scope Tiers is now the only budget, and **Beta and Full Vision are unpriced** until Alpha closes.

- **At 15–25 hours/week (the user's stated availability): roughly 1–2.6 years.** The 18–24 months written in the tier table below is the *optimistic end* of that band.
- At 10 h/week: 2–4 years. At 20 h/week: 11 months – 2 years.
- The producer's cheapest fix was to move the backend, cross-device sync, webhook and per-20-floor scene splits **outside the 1.0 window**. **The user declined** and kept the backend in 1.0. The cost of that choice is the upper end of the band, and it is a deliberate, recorded decision — not an oversight.
- The user also declined to drop durability + materials, which the producer flagged as high chore-cost, low hypothesis value, and in tension with the "no absence penalty" anti-pillar.

**Tier ordering.** The producer recommends **MVP → Alpha → Beta**, with Vertical Slice as an optional insert, because Vertical Slice adds depth systems (skill tree, durability, materials) and reduces no risk — the biggest unknown after MVP is whether content breadth stays interesting, which Alpha answers. This is a recommendation, not a verdict; the table below keeps the original order and marks the alternative.

**Scope items with the lowest value per hour** (recorded, not cut): cross-device sync and accounts — it does not improve the core hypothesis, is the hardest correctness problem (conflict resolution across devices), and is the most security-sensitive surface. Authentication alone is a week-plus of security surface for none of the fun.

### Open Questions

> **The two "MVP 必须测" items had no measurement method.** For a self-hosted hobby build with no analytics, "measure" was a plan item with no mechanism. The five thresholds at the end of this section replace them.

- 玩家会不会真的为了词条取舍而停？→ **MVP 必须测。** 这是核心假设。见下方可测阈值。
- 100 层如何不变成 100 次重复？→ **最大的未解设计风险。** 层修饰、按深度解锁的词条池、楼层主题都是候选答案。**MVP 的 15 层已定（见下），100 层仍未定——但答案的*形状*已定：数据轴，不是手工层。**
- 30 个宝箱上限对离线 8 小时 / 24 小时够不够？→ **已定：36 分钟一个。见下。**
- 每周真实小时数决定工期区间 → 已知：15–25 小时/周 → 1–2.6 年。

#### Open 2026-12-28：Pillar 1 的失败代价随楼层衰减

**W-15 的改写把 Pillar 1 的代价定为「时间」，但那个代价不均匀。**

一次 Boss 失败结束本次缺席（`16` R3），缺席又被 `D-3` 钳到 6 h。按标称 40 min/层，6 h 恰好走 9 层到第 10 层——所以：

| 失败处 | 已用窗口 | 剩余窗口被没收 | 代价 |
|---|---|---|---|
| B5（第 5 层，约 2.7 h） | ~2.7 h | ~3.3 h | **真实** |
| B10（第 10 层，约 6 h） | ~6 h | ~0 | **几乎为零**（赢也是立刻到期） |

即「卡在越深，失败越不痛」。**这是 `IDLE_GAIN_CAP_SEC`（21600）与 `FLOOR_MINUTES`（40）的比值造成的，不是支柱写错。** 两个候选答案——(a) 把 6 h 调到与第 10 层错开（如 5.5 h 或 6.5 h），让每次失败都留下非零残值；(b) 接受它，理由是「深层的失败本来就该更接近终点」。**未定；Stage A 用 debug 时间跳逐面墙测「失败后玩家是否感到还剩东西可争」时一并回答。**

- 每周真实小时数决定工期区间 → 已知：15–25 小时/周 → 1–2.6 年。

#### 已定 2026-11-24：四个缺失的数字

这四个数字都必须在写对应系统的 GDD 之前落地，否则系统 4（楼层定义）、10（探索与遭遇）、13（essence）、16（推进）、19（背包上限）都无法写出可测的验收标准。

**1. 宝箱速率 = 每 36 分钟一个**（系统 11 的输入，落在系统 10 的 floor definition 里）

> **D-3 之后这张表只是 F1 公式的取值表，不是可运行的缺席输入。** 系统 20 把每一次缺席钳到 6 h，所以**真实产出只有 6 h 行 = 10 箱**；8 h 及以上各行描述的是「若没有上限会得几个」，**永不发生**。`30` 是结构性上界（防整数越界），不是会被触及的饱和点（见本文件第 169 行）。

| 缺席时长 | 宝箱数 |
|---|---|
| 1 h | 1 |
| 4 h | 6 |
| 8 h | 13 |
| 12 h | 20 |
| **18 h** | **30（封顶）** |
| 24 h / 36 h | 30（封顶） |

选 36 而非 48 的理由：它在 8–24 小时这个**常态缺席区间**里线性增长到刚好封顶，两端都有意义。更快的速率（≤16 分钟）会在 8 小时就顶满，让最常见的情况永远撞上限——概念文档自己点名的失效模式。更慢的速率（60 分钟）让 30 这个上限永不生效，等于删掉它。

> **D-3 之后这段论证的依据变了（2026-12-29 修正）。** 旧文按 8–24 h 的常态缺席区间推 36 分钟速率，但 D-3 把缺席钳到 6 h，于是**收益上界由时间上限执行，`30` 不再被触及**（6 h = 10 箱，见本文件第 169 行）。36 分钟保留为**排程常量**：它决定「一次 6 h 缺席给几个箱」，仍是 10；改速率的理由从「线性增长到封顶」改为「6 h 内的可玩箱数」，**不再是饱和点论证**。

**代价要记住：超过 6 小时不再增长。** 24 小时缺席与 72 小时缺席都被钳到 6 小时、拿到同样 10 个箱子（`CHEST_CAP = 30` 是结构性上界，D-3 之后不可达）。这是**有意**的——宝箱是"回来时有东西可开"的保证，不是深度奖励；深度奖励由层数和 Boss 箱承担，时间上限由 Pillar 6 执行。

**2. essence 产出率 = 溢出拆解 0.005 / 件，手动拆解 1.0 / 件**

> **口径（W-24 重算，2026-12-28）：以「一次遍历」计，不以「/天」计。** 一次遍历 15 层 = 187.5 件（系统 9 R3）；下面用这个基准。旧的「2,110 件/天」只是玩具跑实测，不是经济口径（见 §Technical Considerations 的 quota 论证）。

这里有一个**结构性陷阱**，2026-11-24 发现：背包上限 60，一次遍历 187.5 件，所以 **127.5 件**自动走 0.005 通道——**这是一个只与流逝时间有关的纯流量，与你是否在玩无关**。任何正产出都会让"挂机变强"回来，而 Pillar 6 明令禁止这件事。

处理方式不是让它归零（那背包上限就只剩防爆功能），而是让**等待的效率比主动低一个数量级**：

| | 数值 | 一次定向词条购买（120 essence）需要 |
|---|---|---|
| 纯缺席 | 0.005 × 127.5 ≈ **0.6375 essence/遍历** | **188 次遍历**（10 行走小时/次） |
| 主动游玩 | 1.0/件 × ~20 件/2h 会话 ≈ **20 essence/会话** | **6 个会话（~12 小时）** |

**主动效率是等待的 157 倍。** 这样 Pillar 6 在实践上成立，而不需要在字面上禁绝。（19 用「一次遍历拆满一包 60 件」的主动侧假设得 **94×**；同一条公式，差别只在主动侧，Stage A 实测 `ACTIVE_ITEMS_PER_SESSION` 后定。）

`0.005` 必须用**整数累加器**实现（每 200 件溢出记 1 essence，余数保留在状态里），不能用浮点——否则 `structuredClone` 往返会产生不可复现的舍入。

**3. MVP 15 层的层变化轴 = 数据轴 + 每 band 一条地形危害**

| 轴 | 内容 | 成本 |
|---|---|---|
| 怪物家族 | 2–3 个家族 × 15 行 | 数据 |
| 词条池 | 按 3 个 band（1–5 / 6–10 / 11–15）解锁 | 数据 |
| 走廊/房间比 | 每行一个比例 | 数据 |
| **地形危害** | **每个 band 一条规则**（见下） | **规则** |

地形危害是唯一需要新规则的一条。**每个 band 一条，不是每层一条**——15 层只有 3 条规则，三段各一条：

- **band 1（1–5 层）**：无危害。教玩家读诊断屏。
- **band 2（6–10 层）**：**狭窄** —— 同一时刻只能有一个随从姿态生效，让"该带谁"变成判断而不是叠加。
- **band 3（11–15 层）**：**腐蚀** —— 战斗超过 `CORROSION_ONSET_SEC = 20` 秒后，护甲提供的减伤减半（护甲数值不变，但 `DR` 按 `effArmor / 2` 计算，整数除法）。这条直接惩罚"堆护甲/堆体"，与 Boss 15 要求的相反属性剖面同向。

> **band 编号：本节按 1/2/3 数给玩家看，数据字段是 0 基的 `bandIndex = 0/1/2`。** 两者在代码里只差 1，但混用会让"第 6 层归哪个 band"在边界摆动。`FloorDefinition.bandIndex = floor((floor−1)/5)`，`levelCap` 与 `lootBand` 全按这个值取（详见 `design/gdd/floor-and-boss-definitions.md` §F1/§F5）。

> **2026-11-27 改版：腐蚀从「削回复」改为「削护甲」。** 属性系统改版删除了每秒回复，体不再给回复、改为给护甲（详见 `design/gdd/attributes-and-derived-stats.md`）。腐蚀原本专门惩罚"堆回复拖时间"，回复没了，它改为惩罚"堆护甲"，方向一致——都是削掉防御三轴中的一条，逼玩家在 band 3 换配装。

**这三条都与 Pillar 5 的"改配装能改变结果"直接挂钩**，不是装饰。100 层（Alpha）的层变化仍未定，但沿用的将是同一种形状——数据行 + 每 band 一条规则。

**4. `level_cap = f(floor_band)` 的曲线**

```
level_cap(bandIndex) = 20 + 10 × bandIndex        bandIndex = 0,1,2
```

| bandIndex | 层（玩家看到的是 band 1/2/3） | level_cap | 可花属性点（每级 1 点） |
|---|---|---|---|
| 0 | 1–5（band 1） | **20** | 19 |
| 1 | 6–10（band 2） | **30** | 29 |
| 2 | 11–15（band 3） | **40** | 39 |

> **2026-11-27 改版：点数曲线从 `14 + 8×band`（13/21/29 点）提高到 `20 + 10×band`（19/29/39 点）。** 属性从四个扩到五个（新增「生命」），平分到五项时 13 点每项只有 2.6 点、配装差异几乎不可感。提高上限让五项都能点到 4–8 点。**这条曲线仍是待验证的初始值**——它需要在 Stage A 实测「正常打完一个 band 用多久 vs 自然到顶用多久」，若打完只到 60% 上限则太松（等待仍有效），若打完就撞顶则太紧。

**上限必须能被"正常打完这个 band"达到**，否则上限本身就成了墙，而墙只应该出现在 Boss 上。这条曲线是**待验证的初始值**，不是定论——它需要 Stage A 的 debug 时间跳实测（打一个 band 需要多久 vs 自然到顶需要多久）。若正常打完 band 时等级只到 60% 上限，曲线太松（等待有效）；若打完就撞顶，曲线太紧（上限无意义）。

> **记录一下：完全删除上限也是一种选择，而 Pillar 6 需要它。** 没有上限时，"再挂一天"总会有收益，天花板就是回归频率的函数，不是判断的函数。上面这条曲线的唯一职责是让那个天花板存在且不可通过等待绕过。

---

## MVP Definition

**Core hypothesis**: 玩家愿意为了"配得更好"而回来，而不只是为了"看数字涨"。

**The MVP is split into two stages.** Stage A proves the hypothesis; Stage B wraps it in the game. This split was added 2026-11-23 because the previous single-stage MVP **could not test its own hypothesis** (see below), and because Stage A costs roughly a tenth of Stage B.

### Stage A — 纯规则原型（2–4 周）

**No Phaser. No Lantern Law. No Vue. Plain list UI.** This is the cheapest build that can confirm or falsify the core hypothesis.

1. 自动战斗 + 自动寻路 + 自动拾取
2. 3 个装备部位、**5 个属性**（力 / 速 / 韧 / 体 / 生命）、**随机词条形状**（固定预算内分配）
3. 属性点分配（每级一点）——**MVP 不发技能点**（技能树不在 MVP，发了就是无处可花的点数）
4. 1–15 层 + **Boss 在 5 / 10 / 15**，且**跨 Boss 摩擦**：Boss 10 需要的轴由 Boss 5 的战利品开启；Boss 15 需要**相反**的属性剖面，逼你改第二次
5. **构造性配装检查**：提交未改的配装 5/5 必败；改对 ≤2 次通过
6. **败因诊断屏**（点名失败的轴）
7. **essence**：拆解掉落获得，确定性消耗（升档 / 定向买词条），不做随机 reroll
8. 背包上限 60 + 溢出自动拆解
9. `level_cap = f(floor_band)`（Pillar 6）
10. 离线进度推算 + 回来结算面板（面板必须给**标量**：essence、层数、失败的轴）
11. **debug 时间跳控件**（推进 N 小时）——没有它，每次离线测试都要花真实小时，且 tick 与直播的偏差根本无法探针
12. 一个随从 + **2–3 个姿态**（护主 / 追杂兵 / 同目标），且**每个 Boss 的正确姿态不同**

**Stage A 不通过，Stage B 和 100 层一分钱都不该花。**

### Stage B — 包上画面（4–5 个月）

Stage A 全部机制 + 提灯法则 + 2.5D 等距 + Phaser 场景 + 薄 Vue 面板 + 存档导出/导入。

> **Why the old MVP could not test the hypothesis.** 1–5 层 + 1 Boss：队伍几分钟就到第 5 层，5 连败停下，而玩家在睡觉——**一次 24 小时缺席里第 5 分钟之后全是零**。它还会撞上三个混杂变量：没有第二个 Boss，就产不出需要判断的墙；"回来本身就变强"没有 band-cap 挡着；"配得更好"实际是"穿更高那个"。**样本量趋近于零的那个版本，是花三个多月去证明一个已被自己机制提前否证的假设。**

**Explicitly NOT in MVP** (defer to later):

- 技能树面板（先用初始技能）——且 **MVP 不发技能点**
- 耐久、材料修复与升级（**材料留 Alpha**；essence 以更小成本满足同一个 Key Dynamic）
- 16–100 层
- 后端、跨设备、webhook
- 每 20 层独立场景文件
- 物品等级 ilvl（**现在定数据模型，Alpha 再做**）
- 随机 reroll 词条（会让运气顶替判断）

**Promoted into MVP** (non-optional; hours of work against unrecoverable loss):

- 导出/导入存档按钮（下载 `GameState` 为 JSON，粘贴回来）—— Safari ITP 约 7 天后删 localStorage，而这个游戏的核心循环就是"几天后回来"
- 可序列化的计数器式 RNG（`rngCursor` 是 `GameState` 里的普通数字）—— 存档读档和服务器重算都依赖它
- 共享的纯规则模块 + 版本化 schema，零 `phaser` / `vue` / DOM 导入
- **`lastSeenAt` 持久化 + 启动时调用离线函数**（不是 `main.ts:104` 的 clamp——那个是对的）
- **所有离线相关时长必须是整数秒**（数据编排规则）
- **`structuredClone` 往返断言**——`JSON.stringify` 会无声丢掉函数属性

### 可测的成功阈值（写进文档，不要写"玩家感觉有差别"）

1. 提交未改的配装，在墙前 **5/5 失败**（构造性，不是概率）
2. 改对的配装，**≤2 次尝试内通过**
3. **≥60% 的测试者能不看提示、自己说出失败的轴**
4. 中位玩家在整局中做出 **≥1 次"不是换更高数字"的替换**
5. 缺席结算面板给出的是**标量**（essence + 层数 + 失败的轴），不是物品列表

> **A note on the numbers that were proposed for this.** The earlier suggestion "auto p ≤ 0.05" is **not a meaningful metric under the build-check model** — p is 0 or 1 by construction. And if the streak model were kept instead, p = 0.05 gives a **22.6%** clearance chance per absence (`1 − 0.95⁵`), which is far too loose. The five thresholds above replace it.

### Scope Tiers (if budget/time shrinks)

> **This table was rebuilt on 2026-11-24 because its arithmetic did not hold.** The old table had a column headed **"Real (15–25 h/wk)"** whose every cell was computed at **20–25 h/wk**: 2 weeks at 15 h/wk is **30 h**, not the 40 it printed; Stage B's low bound was 260, not 346; Alpha's was 782, not 1,039. Every low bound was **25% short**. It also let Alpha's upper bound (1,949 h) equal the whole project's upper bound (1,950 h), which leaves the Beta row a budget of about one hour. Three rows in that table could not all be true.
>
> **The lesson is not "the numbers were too low".** It is that a column named for a range has to be computed at *both* ends of that range. The replacement below prints 15, 20 and 25 h/wk as separate columns so this specific error cannot recur silently.

Hours are `weeks × hours-per-week`, with every cell computed rather than estimated. Weeks are the planning input (from TD-FEASIBILITY); the hour bands are its consequence.

| Tier | Content | Weeks | **15 h/wk** | **20 h/wk** | **25 h/wk** |
| ---- | ---- | ---- | ---- | ---- | ---- |
| **Stage A**（规则原型） | 1–15 层，Boss 5/10/15，3 部位，4 属性 | 2–4 | 30–60 | 40–80 | 50–100 |
| **Stage B / MVP** | 1–15 层 + 画面 | 17.3–21.7 | 260–326 | 346–434 | 433–543 |
| **Vertical Slice** *(optional)* | + 技能树、耐久、材料 | 21.7–30.3 | 326–455 | 434–606 | 543–758 |
| **Alpha** | 1–50 层，10 Boss，+ 打造/强化 | 52.1–78.1 | 782–1,172 | 1,042–1,562 | 1,303–1,952 |

**Beta and Full Vision are deliberately absent from this table, because they cannot be priced honestly yet.** The old Beta row said "累计 2–3 年" — that is 2,083–3,250 h at 20–25 h/wk, *above* the project total it was supposed to sit inside. Beta carries three unbounded axes (50 more floors with no selected variety mechanism, 10 more silhouette-plus-balance bosses, and the server/auth/cross-device work the concept itself calls the hardest correctness problem). **It gets its own estimate when Alpha closes, from Alpha's measured velocity. Until then its budget is "unknown", not a number that arithmetic contradicts.**

#### Stage A's real cost is not 30–100 hours

The weeks column above is the *old* plan. Two independent bottom-up estimates both reject it:

- **Design ceremony.** `modes.rigor: full` requires 8-section GDDs for all 22 Stage A systems = **176 section-slots**, ~60 design sessions, **120–180 h** before any code. Stage A's entire old budget (including code) was 30–100 h.
- **Build.** Foundation 37–74 · Core 82–165 · Feature 42–85 · debug skip 2–4 · wall/band tuning 15–40 · tester rounds 10–30 = **188–398 h, expected ~290**.

**Stage A is a 3–6 month effort at 15–25 h/wk, not 2–4 weeks.** This is the same optimism the concept criticises elsewhere, applied to itself.

**The fix chosen 2026-11-24: write 6 GDDs, not 22.** Only the key-path systems get a full 8-section GDD; the rest get a quick-spec. That cuts 176 section-slots to 48 and removes the largest single line of ceremony cost.

| Full GDD (8 sections) | Why it earns one |
| ---- | ---- |
| **1 状态信封与迁移** | Written first; every later system's data shape follows it |
| **3 物品与词条模型** | Keystone — 8 dependents, more than any other system |
| **5 属性与派生数值** | Combat's whole formula lives here |
| **6 战斗结算** | 6 dependents; the premise the boss check stands on |
| **15 Boss 配装检查** | The hypothesis itself; balance-bound, unbounded in calendar time |
| **18 离线推进模拟** | The concept's own "hardest piece" |

Everything else — 2, 4, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 20, 21, 22 — gets a `/quick-design` spec: enough to build against, not eight sections of prose. **This is a deliberate relaxation of `rigor: full` for one stage, recorded here rather than left implicit.**

**Recommended order: Stage A → Stage B → Alpha**, with Vertical Slice as an optional insert and Beta as a separate product decision. Vertical Slice adds depth systems and reduces no risk; after MVP the biggest unknown is whether content breadth stays interesting, and Alpha answers that. *(Producer recommendation, 2026-11-23 — now applied for the stage split only; the Vertical-Slice position is still the producer's suggestion, not a decision. Beta was moved out of the 1.0 commitment 2026-11-24: it is unpriced, and pricing it before Alpha closes is what produced the broken row above.)*

**Pre-commit the cut point: Stage B is 1.0.** Stage B is a complete loop with no dead end — it ships as a good short game. It is thin in content (3 slots × 4 rarities = 12 acquisition events against the ~100 the game needs), so **design floor 15 as an explicit ending**, and gate Stage B on floors 10–15 still producing non-obvious swaps. If they don't, the content is exhausted before the floors are.

#### What the estimates are made of

Ranked cost drivers: (1) offline-progression consistency, a correctness problem under every later system; (2) **the build-check axis being legible** — balance iteration, unbounded in calendar time, not a coding task; (3) post-cutoff stack learning (Phaser 4's rewritten renderer, Vite 8/Rolldown, TypeScript 7's native compiler); (4) art drawn in code — "20 bosses" is 6–12 dev-weeks inside a phrase; (5) 100 floors that stay interesting — design-bound, discoverable only by prototyping floor 30 and floor 80.

**The rarity ladder is ~3× too short for 100 floors.** If acquisition should fire ~once per floor, you need ~100 acquisition events; the ceiling available is `4 rarities × 8 slots = 32`. Runs out by floor ~32. And boss chests are guaranteed with 20 bosses: 20 top-tier items ÷ 8 slots ⇒ near-best-in-slot by ~boss 10, with 50 floors left. **The answer is chosen but not yet built:** rarity = frame + luminance band (4 classes); **ilvl = a small numeric badge** set from the floor band; **affixes = the decision content**. ilvl must **unlock new affix pools by band**, or it is just the "number goes up" treadmill this game exists to refuse. *(Deferred to Alpha, but the data model is fixed now.)*

**"One scene file for 100 floors" is no longer a risk** (TD-FEASIBILITY). It was the wrong axis: floors are data rows, not code. Splitting into per-20-floor files later is a data split.

**Content cost is a function of data-model quality, not floor count.** If affix pools, monster families and boss mechanics are data-driven from the start, content cost scales linearly. If they are hardcoded per floor, it scales quadratically and is felt at floor 30.

---

## Next Steps

**Before any game code** (the pre-code decisions, recorded above as taken):

- [ ] 建共享纯规则模块：`GameState` + 纯 step/offline 函数 + 版本化 schema，零浏览器导入
- [ ] `makeRng` 改为计数器式，`rngCursor` 进 `GameState`
- [ ] 存档导出/导入按钮；**`lastSeenAt` 持久化 + 启动时调用离线函数**
- [ ] `@vitejs/plugin-vue` 注册进 `vite.config.ts`；加 `env.d.ts`（**放在 `src/` 内**）
- [ ] `hasWebGL()` 改成支持检查（测 `webgl`，与引擎一致，不是 `webgl2`）
- [ ] `FloorDefinition` 数据模型 + `setFloor()`，**含 `levelCap`、`lootTable`，且策略接口现在就有 `step()` + 可选 `present(scene)`**
- [ ] `structuredClone` 往返断言（防 `JSON.stringify` 静默丢方法）
- [ ] 数据编排规则：**所有离线相关时长是整数秒**

**Then:**

- [ ] `/art-bible` —— 提灯法则落成规范（需要建 `design/art/`）。**它必须回答三个本次审查提出的问题**：地面掉落的第三通道（光池半径/光柱高度/粒子数）、主角在两个光池之间时怎么读、以及重建后的亮度阶梯的落地色值。
- [ ] `/map-systems` —— 拆成系统、排依赖、定优先级
- [ ] `/design-system` —— 每个系统一份 GDD
- [ ] **Stage A 规则原型** —— 纯列表 UI，2–4 周。**这是唯一能以十分之一成本证伪核心假设的东西**
- [ ] `/gate-check` —— Concept → Systems Design 门禁
- [ ] `/create-architecture` → `/architecture-decision` —— 尤其离线一致性、Worker 切片、前后端状态模型
- [ ] Stage A 通过后 → Stage B `/vertical-slice`

> **`/design-review` already ran** (2026-11-23, full mode, four specialists + creative-director: **MAJOR REVISION NEEDED**). Its findings are merged into this document. A re-review is the next step after `/art-bible`, before `/map-systems`.

### Decision log (why this concept says what it says)

- **Boss 手动 → 保留但降级为"更高胜率"** *(superseded — see the next entry)*: 用户最初描述离线自动打 Boss + 5 连败停止，后来一度选择"平时自动、Boss 手动"，最终确认离线仍自动打 Boss、手动接手只是提高胜率。Pillar 5 相应改写。
- **Pillar 5 换轴：执行差 → 配装检查**（2026-11-23，设计审查后）: "更高胜率"是执行差，与核心幻想那句"不是操作，是判断"直接冲突，且无法调参（同一个引擎不可能既在 34 个非墙 Boss 上称职、又在墙前只有 2–5% 效率）。改为**构造性配装检查**：自动队用上次提交的配装打，墙是你没改配装就必败。**实时手动战斗保留为表现层**（镜头切过去 + 一个"提交并重试"按钮），**不作为技能轴**。用户采纳。
- **`25%` 退层损失删除**（2026-11-23）: n<4 时退化、无货币所以"按价值"没分母、豁免已穿戴使最优解变成"啥也别带"、且 `0.75⁵` 意味着五连败毁掉 76% 背包——最要命的是它**污染接手测试**（玩家接手是为止血，不是为判断）。代价改为"时间 + 本层 Boss 箱"。用户采纳。
- **MVP 拆成 Stage A / Stage B**（2026-11-23）: 1–5 层 / 1 Boss 的版本测不了自己的假设——队伍几分钟就卡死，24 小时离线里第 5 分钟后全是零。Stage A 是纯规则原型（2–4 周，无 Phaser/提灯/Vue），先证伪再说。用户采纳。
- **Pillar 6 新增：练不到答案**（2026-11-23）: 没有 band-cap 时"回来本身就赢"——天花板是回归频率的函数，不是判断质量的函数。核心假设会被游戏自己的机制否证。
- **会话时长：两者并存**（2026-11-23）: 5–15 分钟是日常回归，30–120 分钟是主动游玩。两个数字描述两种坐法，不是笔误。用户确认。
- **拆解 → essence**（2026-11-23）: 概念此前没有可兑换资源也没有销毁出口，物品流是单向管道。essence 一个机制同时给出出口、噪声过滤、回归面板标量、失败产出和"材料"的定义。**材料留 Alpha**，不占 MVP。
- **打开"现在花 vs 攒着"的承诺**（2026-11-23）: 这曾是 Key Dynamics 里唯一可流通资源的分配循环，却在 MVP 之外。essence 以远低于"把材料提进 MVP"的成本满足它。
- **宝箱 30 上限不惩罚**: 用户明确"停止累积，不丢东西"。**但审查确认它不是停滞**——只封宝箱，XP 和掉落继续，所以"回来越晚越赚"，由 Pillar 6 堵。
- **不做 PvP 的理由**: 从"需要服务器"改为"外部比较毁掉 Expression 通道"，因为服务器已在计划内。
- **视觉方向**: 美术总监给三个方向，选 A 提灯法则，嫁接 B 的非颜色稀有度标记。
- **亮度阶梯重算**（2026-11-23）: 旧版 `93/81/60/52` 与它自己的 hex 矛盾（紫算得 54.1、红 55.9，红更亮），且方向反了（最稀有的最暗），且白装 L\*92 比提灯 L\*74.4 亮 18 点——提灯法则被自己的数值打破。新阶梯 50/58/66/72，全部低于 74.4，每个值实算。
- **对比度论证改正**（2026-11-23）: 原文"紫 3.4:1、红 3.2:1，都低于 4.5"是错的，实测 4.94 / 5.25，**都高于**。规则保留，理由换成色盲可辨性与饱和度，不再引一个算错的数。
- **范围**: 用户选择坚持 1–100 层 + 后端 + 耐久，即使真实工期是 1–2.6 年（15–25 小时/周）。制作人建议砍后端和耐久，用户两次都拒绝。代价已如实记录在 Scope Risks。**设计层的修订与这个范围决定无关，不重开。**
- **四道预代码决定**（2026-11-23，TD-FEASIBILITY 提出，用户全部采纳）: 共享纯规则模块先行 · 要求 WebGL 并删除 Canvas 回退 · 楼层当数据 + 参数化场景 · `.vue` 薄模板、逻辑进 `.ts`。**结论全部成立；其中三处的支撑论证在审查中被修正**（Canvas 的真实理由是筛子和 WebGL mask，不是混合模式；"per-20-floor 是数据切分"只对逻辑成立；`.vue` 只会漏掉 `<script>` 里的类型错误，模板错误会 fail build）。
- **两道门补跑**: Pillars 和 Visual 两道门在概念写入前跑过；TD-FEASIBILITY 和 PR-SCOPE 在写入后补跑，结果已并入本文档。补跑不是流程本意——顺序本该相反。
- **Node 26 撤销**: 从风险登记删除，理由是工具链全部支持 Node 24.12.0。
