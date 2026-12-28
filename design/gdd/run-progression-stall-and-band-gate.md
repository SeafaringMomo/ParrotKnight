# Run Progression, Stall and Band Gate

> **Status**: Designed (revised per review 2026-12-07; revised again 2026-12-10)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-10
> **Last Verified**: 2026-12-10
> **Design Review 2026-12-07**: **MAJOR REVISION NEEDED**（5 名专家 + creative-director）。五项阻塞结构缺陷已在本修订中全部处理：缺「时间耗尽」停机理由、`stalled` 吸收态无出口、第 15 层循环次序未定、Pillar 6 声明无依据、online/offline 检验计数无模式参数。复审时另发现并修正两处**数值错误**：`absenceDepth` 加 `startFloor` 后所有到达层应 +1（8 h 为第 13 层，非 12）、状态表重复的「Boss 15 赢」行。X2/X6/X7 的上游改动已于 2026-12-07 落地；X1（Pillar 6 强度天花板）已立案给系统 3/4/9（OQ8）。核心意图（可陈述的停机理由、探测器而非长度调节器、Boss 是门而等级是背景）经修复后成立。
> **Design Review 2026-12-10**: **NEEDS REVISION → 已修订**（5 名专家 + creative-director，`full` 模式）。六条阻塞全部处理：F1 的 `floor < FLOOR_COUNT` 改为 `<=`（否则离线在第 15 层前停下、Boss 15 永不检验、离线不可通关，且注册表同错）；手动赢与离线赢完全对等（推进 `floor`、置 `cleared`，仅 `checks` 记账不同）；R3 第 5 次失败返回 `'stalled'` 而非 `'boss-lost'`；新增 `walkStep()` 与常数注入（补上非 Boss 层的推进原语）；AC16 删去「`check-budget` 不可达」的过度断言；AC23/24/26 的 grep `\|` 改为 `|`（旧写法是字面竖线、门禁永不失败）。推荐项亦改：F3 `bossChecks` 穿入 `startFloor`、`checks` 钳制、X1 的 band-0 引用更新为 2026-12-08 事实、调参表两列互换、新增 AC34/AC35 与 OQ7（停滞窗口掉落农场）。**核心意图未变，仍成立。**
> **Creative Director Review (CD-GDD-ALIGN)**: **CONCERNS 2026-12-07**（Phase 5）——Pillar 2 由 R3 与 R5 服务；`N = 3` 在 MVP 里是死规则（OQ1，保留 N=3）；`lootBand` 曾被认为是 Pillar 6 的唯一支柱（OQ2，本次已证伪，见下）。
> **Implements Pillar**: **只声明 Pillar 2**「路自己会走」——本系统拥有那条路的**停止规则**：什么时候走、什么时候停、停在哪。**本系统不声明 Pillar 6**：它执行「Boss 是门、`level_cap` 只封 XP」这条用户裁定，但 Pillar 6「练不到答案」所需的**装备强度 band 上限不归本系统**——`lootBand` 只调掉落**频率**、不调形状（band 1/2 的传奇 `k_max=4`、PEN 90%，两者同形；band 0 已于 2026-12-08 收窄为普通/稀有，见下），强度上限归系统 3/4/9，记为 **X1 门禁**。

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

| 场景（全胜，从第 1 层起） | 缺席时长 | 实际计入（D-3） | 到达层（N=3） | 检验次数 | 停止原因 |
|---|---|---|---|---|---|
| | 8 / 12 / 24 / 72 / 168 h | **6 h** | **10** | 2 | 时间耗尽（钳制在 6 h） |

> **D-3 之后，这一列全塌成一行。** 6 h 上限让任何缺席都推进 9 层到第 10 层（标称 40 min/层），所以**单次缺席永远到不了 `floor-cap`**——旧表那种「12 h 以上一夜通关」在 D-3 后不可能。`floor-cap` 只在**第二次缺席**（从第 11 层起）才能触达。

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
昨晚走到了第 10 层，打赢了 2 个 Boss，时间用完了，停在那里。
```

而不是「昨晚走了多少我完全不知道」或「你已经被卡住 6 次了」。**停下的位置本身就是一条信息**——它告诉玩家「你的答案能走这么远」。

> **这句话里「时间用完了」是本修订补上的。** 一次 6 h 缺席（D-3 钳制后）从第 1 层起推进 9 次、**到达第 10 层**（打赢 Boss 5 和 Boss 10，第三个 Boss 在第 15 层、还没到），它停下的原因是**时钟**，不是墙、不是连败。旧的 `stopReason` 五值枚举没有这一项，只能报 `'none'`（=「还在推进」），于是这句晨报根本无法生成。**`'time-expired'` 归系统 18 的 outcome（见 R5 与 18 的接口），不归本系统的无时钟纯函数**——本系统仍是纯整数/布尔字段、不读时钟。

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
  lastFailureAxes: DiagnosisScalar | null,      # W-14：上一次判败的诊断标量，供 21 在 stalled 早晨报「差多少」
}
```

`FLOOR_COUNT = 15`（系统 4，**派生自楼层表行数**，不是独立常量）。**线上循环与离线模拟（18）都只调本系统写这五个字段**；任何地方再出现一个 `losses` 计数器都是缺陷。

> **`lastFailureAxes` 是本轮新增的第五个字段（W-14，2026-12-25）。** 18 的 X9 与 21 的 `fromLastAbsence` 都读它，但**旧稿的 `progression` 只有四个字段**——两处消费、零处产出。它是 `progression` 的字段，所以本系统（唯一写者）必须持有它：`recordOfflineCheck(passed=false)` 时写入该次的 `DiagnosisScalar`，`passed=true` 时清空，`resetAbsence` 不动它（它描述的是「上一次判败」，跨缺席保留）。**这是存档字段新增，走系统 1 的迁移链**（与 `cleared` 的 X5 同一类）。避免 18 在 `stalled` 早晨从无处取 `failedAxes`。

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

> **`'time-expired'` 不在这个枚举里——它归系统 18。** 6 h 缺席走到第 10 层后因时钟耗尽而停，`stopReason` 五值枚举没有一个能表达它（`'none'` 意为「还在推进」，是谎报）。**但本系统不读时钟（AC24），一个不读时钟的纯函数不可能知道时间用完。** 因此正确的位置是**缺席的拥有者系统 18**：18 在自己每一步问 `canWalk()`，遇到 `'none'` 但时间已到时，自行产出 `'time-expired'`，并把 `{progression, stopReason | 'time-expired'}` 作为 `AbsenceOutcome` 交给系统 21。**本系统仍是纯函数、仍无时钟；21 读的是 18 的 outcome，不是本系统的 `stopReason`。** 见 R8 与 Cross-References X5。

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
  canWalk(progression)   -> boolean    # 离线自动推进是否继续（受 stalled + check-budget + cleared 约束）
  isStalled(progression) -> boolean    # 只回答「是否 5 连败停滞」：consecutiveBossLosses >= stallThreshold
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

**下游（3 个）**：

| 系统 | 硬/软 | 读什么 |
|---|---|---|
| **18** offline-simulation | **硬** | `canWalk()` / `walkStep()` / `recordOfflineCheck()` / `resetAbsence()`；并把 `stopReason` 与本系统 `'time-expired'` 合成 `AbsenceOutcome` 给 21 |
| **21** return-summary-panel | **软** | 18 给的 `AbsenceOutcome`（`stopReason` 或 `'time-expired'`）、`floor` |
| **9** loot-and-auto-pickup | **硬**（C-13 新增，N-B 收窄） | `isStalled()` 纯谓词：`true`（5 连败）时常规掉落为零。**不是 `canWalk`** |
| **11** chest-system | **硬**（N-C 新增） | `isStalled()` 纯谓词：`true` 时宝箱停止累积 |

> **`isStalled` 现在是 Pillar 6 的执行点，不只是离线的门（C-13 + N-C，2026-12-25）。** 旧稿说「9 读 `canWalk`」，**但 `canWalk` 混了 `check-budget` 与 `floor-cap`**：用它当掉落门会让未停滞的玩家在检验预算用尽时断掉落、让通关玩家也断掉落。现在 9（战斗掉落）与 11（宝箱累积）都只读更窄的 `isStalled`，于是**卡在墙前时两条水龙头一起关，只有 Boss 箱能带来新形状**——这才是「等更久在决定墙的那个维度上收益为零」的完整实现。**本系统不需要知道 9/11 存在**：被两个下游读一个纯谓词，`consecutiveBossLosses` 的语义一字未改。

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

> **`isStalled` 是 9 与 11 的共享门，且它 ≠ `canWalk`（N-B / N-C，2026-12-25）。** `canWalk` 把「停滞」与「本次缺席检验用尽（`check-budget`）」「已通关（`floor-cap`）」混在一个谓词里；9 的掉落门（R3b）与 11 的宝箱累积门（R1）只该认**停滞**。所以本系统额外暴露 `isStalled(p) = p.consecutiveBossLosses >= stallThreshold` 这个更窄的纯谓词。用它而非 `canWalk` 是两条下游规则的**唯一正确门**——用 `canWalk` 会让未停滞但预算用尽的玩家、以及通关后想继续玩的玩家意外断掉落/断箱。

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

> **`FLOOR_MINUTES = 40.0` 是标称值，不是常量。** 系统 10 的 `floorTimeSec` 在 36.7–48.0 min 间随战斗时长浮动。6 h 缺席从第 1 层起：48 min/层 → **第 8 层**、40 标称 → **第 10 层**、36.7 min/层 → **第 10 层**——「第 10 层」是 40 标称值，标注为标称；AC 的验证列写「重算 F3」而非「字面」。
>
> **层数是「到达的层号」（`startFloor + 推进次数`），不是「推进了几层」。** 下表所有「层」都是到达的层号。**D-3 之后「时间可走」被 6 h 钳制封顶**，所以不再有「未钳制的标称深度」这一列——见下方合并后的表。

**The table that matters** (all-pass, MVP 15 floors, **从第 1 层起**):

> **D-3（6 h 上限）改变了本表的读法：任何缺席都先被系统 20 钳到 `IDLE_GAIN_CAP_SEC = 21600`。** 所以 8 h / 12 h / 24 h / 72 h / 168 h **全部等价于 6 h**，下表合并为一行。旧表用未钳制的时长算「时间可走」，在 D-3 之后是**玩家永远到不了的**行。

| 缺席 | 实际计入 | 推进次数（标称 40 min/层） | 实际到层（N=3） | 检验 | `N=3` | `N=2` |
|---|---|---|---|---|---|---|
| **任意 ≥ 6 h**（8/12/24/72/168 h） | **6 h（21600 s）** | 9 | **10** | 2（B5、B10） | 停在第 **10** 层（`time-expired`） | **停在第 11 层**（赢下 B10 后 `check-budget`） |

> **层数随层时长浮动（标称值不稳健）。** 6 h = 21600 s：**36.7 min/层 → 9 次 → 第 10 层**；**40.0 min（标称）→ 9 次 → 第 10 层**；**48.0 min/层 → 7 次 → 第 8 层（只到 B5 一次检验）**。所以「第 10 层」是标称值，AC 的验证列写「重算 F3」。

**结论：`N = 3` 在 MVP 里永不生效；`N = 2` 在第一次缺席就生效。** 见 Overview 与 OQ1。**一次 6 h 缺席到第 10 层（N=3）或第 11 层（N=2）；第二次缺席从第 11 层起，再过 9 次推过第 15 层并打 Boss 15** —— 所以「两次回归才能摸到 Boss 15」正是 D-3 要的样本量（≥ 2 次回归），而**离线仍然打得到 Boss 15**（Pillar 2 的「离线能打完 Boss 时允许」成立）。这与旧表的「12 h 以上一夜通关」不同：现在任何单次缺席都到不了 Boss 15。

**D-3 之前**（旧表，已作废，留作对照）：未钳制时 8 h → 第 13 层、12 h 以上 → 一夜跑完 15 层。**那是一夜通关，样本量 = 1，正是 D-3 要消除的局面。**

**Alpha 的形状**（100 层，Boss 每 5 层，共 20 个）：

| 缺席 | 时间可走 | 检验（未截） | `N=3` 把队伍停在哪 |
|---|---|---|---|
| 6 h（任意 ≥6h） | 10 | 2 | 不触发（时间耗尽，第 10 层） |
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

## Edge Cases

### E1 — 玩家在同一个 Boss 上反复输，但每次都改了配装

**若玩家每次缺席都在 Boss 10 输一次，但每次回来都把装备换了个遍**：仍然是 5 连败 → `stalled`。

**处置**：**合法，且这是有意的。** 停滞探测问的是「这个答案错了吗」，不是「你有没有在试」。改了配装仍然输，说明改的东西不对——**那正是玩家最需要被停下的时候**。若按配装指纹计（本系统没这么做，用户裁定 2026-12-07），玩家会陷入「改 1 点就重置计数」的无限循环。

### E2 — 一次缺席里 Boss 赢了但下一次检验失败

**若 24 h 缺席中：赢 Boss 5 → 输 Boss 10**：`losses` 从 0 变 1，`stopReason = 'boss-lost'`，缺席结束。

**处置**：合法。玩家回来看到的是「走到第 10 层，卡在 Boss 10」，连败 1 次（没到停滞）。

### E3 — `checksThisAbsence` 在上次缺席中途被存档

**若存档写入时 `checksThisAbsence = 2`，玩家关掉游戏，第二天回来**：**必须归零**，否则新缺席只能用 1 次检验。

**处置**：`resetAbsence()` 必须在**每次缺席开始时**调用一次，而且是在玩家离线进入第一次推进之前。**这条如果漏了会静默地让第二次缺席几乎无法推进**——记录为 AC31。系统 18 负责调用它，本系统提供它。

> **为什么本系统不自己在存档加载时归零。** 因为「缺席开始」这个事件只有系统 18 / 20 知道（`lastSeenAt` 在 `session` 片）。本系统如果自己去比较时间，就跨片了。

### E4 — 玩家在同一层手动反复提交

**若玩家在线、在 Boss 10 前连续提交 5 次，每次都输**：`consecutiveBossLosses` 涨到 5 → `stalled`。

**处置**：**合法且必须如此。** 概念文档第 160 行：「手动/提交重试的败北**计入** 5 连败，否则玩家可以靠反复重试绕过停滞探测」。**但注意两点**：

1. **在线提交不消耗 `checksThisAbsence`。** 在线提交走 `recordManualAttempt`（R8），`checks` 不变；只有离线的 `recordOfflineCheck` 才 `checks += 1`。**这是在线与离线的一个真实差别，必须写清**：`MAX_BOSS_CHECKS_PER_ABSENCE` 只约束**离线推进**；在线手动提交不受它约束。否则玩家一天只能试 3 次，那是惩罚。
2. **`stalled` 不阻止在线提交。** 即使 `losses = 5`、`canWalk = false`，`maySubmit = not cleared = true`——玩家**始终可以**手动提交，打赢即清零（R4）解除停滞。**旧文「在线提交受 `stalled` 约束」是错的，会造成永久软锁。** 正确的读法是：`stalled` 只封自动离线推进，手动进攻永远开着。

### E5 — 到达第 15 层之后

**若 `floor = 15` 且 Boss 15 打赢**：`cleared = true`，`stopReason = 'floor-cap'`，`floor` 保持 15，**不再增长**。

**处置**：终局。系统 4 的 `FLOOR_COUNT = 15` 是硬边界（R7）。玩家仍可以继续在 15 层刷、拆解、升级——**只是不再往前走**。`maySubmit(cleared=true) = false`：通关后不再有 Boss 可提交。

### E6 — 楼层超出数据表

**若存档的 `floor = 40`（来自 Alpha 的档读进 MVP）**：**这不是本系统该修的**。

**处置**：系统 4 第 437 行明确拒绝加载（`UnknownFloorError(floor)`），不夹紧。**本系统在写 `floor` 时保证不越界**（R7），所以这个状态只可能来自跨版本存档，那是系统 1 迁移链的职责。

### E7 — `N = 3` 与停滞同时触发

**若 `losses = 5` 且 `checks = 3`**：按 F2 的优先级报 **`stalled`**。

**处置**：`stalled` 是阻塞型，必须盖过延后型的预算耗尽。玩家需要知道的是「你的答案错了」，而不是「今天的额度用完了」。

### E8 — 玩家打赢 Boss 后立刻又输同一个 Boss

**若：在 Boss 10 连输 4 次 → 第 5 次打赢 Boss 10（`losses` 清零、进入第 11 层）→ 之后又在某个后续 Boss 输**：`losses` 在赢的那一刻已清零（R4），所以后续那次是 **1 连败**，不是 5。

**处置**：合法。赢过就等于「答案对过」，之后的失败重新计数。

> **旧文这里有一个虚构场景，本修订删除。** 旧文假设「在第 11 层被普通怪打回第 10 层、再打 Boss 10」——但**这个退层在 MVP 里不存在**：系统 10 第 108 行明确「`timeout` 与 `retreat` 不清层」，F1 的「`floor` 单调不减」也不允许退层，旧文自己下一句也承认「玩家不会掉回任何地方」。四字段状态里根本到不了「在同一个 Boss 层连输又打赢又再输」的序列。**真正需要 AC20 测试的序列就是上面这条：连输 4 → 赢 1 → 后续再输 1。**

> **`floor` 是否会被普通怪打退，不在本系统的管辖内。** 系统 6 / 10 决定一次失败是否让队伍退回上一层；本系统只处理 **Boss 检验**的结果，而 Boss 检验失败时 `floor` 不变。若将来引入「普通层失败退回」，`onFloorRetreat()` 需要是本系统的第五个函数，且 `floor` 的单调性不变量（F1）要改写。**记录，不在 MVP 实现。**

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

## Visual/Audio Requirements

**不适用。** 本系统不渲染任何东西、不播声音。它是四个字段（三整数 + 一布尔）和一个枚举。

它唯一的视觉接口是**给系统 21 的停机理由**：`stopReason` 的五个值各对应一句话（见 R5 的表），外加系统 18 合成的 `'time-expired'` 一句。**那句话的视觉呈现归 21 / 25。**

## Game Feel

**不适用。** 本系统在玩家不在场时运行。

「感觉」发生在玩家打开游戏、看到摘要的那一刻（系统 21）。本系统只保证那个摘要**有东西可说**——一个有五个取值的 `StopReason`（外加 18 的 `'time-expired'`）而不是一个布尔。

> **性能上界。** 每次缺席调用数个纯函数、每层一次 `canWalk()`（最多 15 次）。总计几十次整数比较，无 I/O、无分配。

## UI Requirements

| 消费者 | 读什么 | 显示什么 |
|---|---|---|
| **21** return-summary-panel | 18 的 `AbsenceOutcome`（`stopReason` 或 `'time-expired'`）、`floor` | 「走到第 N 层」+ 停机理由 |
| **25** vue-panels | `consecutiveBossLosses`、`stopReason` | 停滞提示 |

**必须做到的 UI 行为**：

1. **必须显示停机理由**，五个值各一句话（R5 的表），外加 `'time-expired'` 的「时间用完了」
2. **`stalled` 必须给出行动指引**（「去改配装」或直接提交），因为它是唯一必须行动的停机；**但它不能真的阻止提交**
3. **`floor-cap` 必须显示为「已通关」**，且只在 `cleared = true` 时显示——**到达第 15 层但 Boss 未打赢时不得显示「已通关」**
4. **`check-budget` 必须说明「本次推进到此为止」，而不是「你今天不能玩了」**——前者是延后型，后者是惩罚

**禁止的 UI 行为**：

1. **不得把 `check-budget` 说成惩罚**（倒计时、体力、恢复时间都是 Anti-pillar）
2. **不得隐藏 `stalled`**——它是玩家唯一必须行动的停机
3. **不得在 `boss-lost` 时暗示「再等等就好」**——Pillar 5：墙只认配装
4. **不得显示 `consecutiveBossLosses` 的裸数字**而不给上下文（「4/5」）。应显示「最近 5 次打 Boss 10 输了 4 次」这种带上下文的形式——它正是「我停得对」该传达的信息。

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
| **AC5b** | `isStalled` **只**看连败：`{losses 4, checks 3}` → `isStalled = false`（虽 `canWalk = false`）；`{losses 5, checks 0}` → `true`；`{losses 0, cleared true}` → `false`（虽 `canWalk = false`）。证明 9/11 的共享门与 `canWalk` 在至少三处不同 | 边界（N-B/N-C） |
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
| **AC33** | **（系统 18 集成，标 DEFERRED-18）** 6 h 缺席（21,600 s，D-3 钳制后）从第 1 层走到第 10 层（`floorTimeSec=2400` 时；2200–2880 时为第 8–10 层，故稳定断言是「`stopReason(p)` 全程 `'none'`、`AbsenceOutcome='time-expired'`」而非具体楼层），时间用尽时 18 的 `AbsenceOutcome` 为 `'time-expired'`（不是 `'none'`，本系统枚举不扩） | 集成（18） |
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
