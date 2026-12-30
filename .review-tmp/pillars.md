## Game Pillars

### Pillar 1: 不死，只退

失败付出时间和战利品，永远不付出角色。

*Design test*: 争论永久死亡 vs 退回时，选退回。退层代价：退回本层入口，**失去的是时间与本层 Boss 箱**（每层一次，失败只是延迟），不扣已有库存。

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
| 宝箱上限 | **30** | 只封**宝箱**。XP 与背包掉落**继续**——见下方警告 |
| 100 层之后 | **终局态**：停止推进，报告"已通关" | 没有终局态时期望胜利数无界，第 100 层是个悬崖 |
| 手动/提交重试的败北 | **计入** 5 连败 | 否则玩家可以靠反复重试绕过停滞探测 |
| 败北是否给 XP/掉落 | **给**（按本层普通怪速率） | 否则卡关时玩家连"练一点"都做不到，而 Pillar 1 说不死只退 |

> **`30` 这个上限不是停滞。** 它只封宝箱；XP 和背包掉落照常。所以它的真实后果**不是**"到了上限后时间不产生任何东西"，而是**"明天的回归和周后的回归，后者严格更好，永远如此，直到 Boss 墙"**——也就是说，当前设计里**没有"回得太晚"的概念**，只有"回来越晚越赚"。这与"回来本身就变强"是同一个洞的两面，由 Pillar 5 的 band-cap 堵住。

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

墙是**构造性检验**：破甲 Boss 对 DEF 流，或回血超过你 DPS 的 Boss，按下去就必败。**接手 = 现在就交一份新答案**，而不是"打得更好"。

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

