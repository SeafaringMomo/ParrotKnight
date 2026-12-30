# Return Summary Panel

> **Status**: In Review
> **Author**: user + Claude (design-system)
> **Last Updated**: 2026-12-14
> **Last Verified**: 2026-12-14
> **Design Review 2026-12-14**: **NEEDS REVISION**（`full` 模式，5 名专家 + creative-director）。本修订处理 10 项阻塞：`present()` 去掉过时的 `diag` 参数（对齐 18 的 X16）；补 `SummaryView` 契约；屏 2 加收尾标量；常态早晨（`time-expired`、无诊断行）补载荷；F1/F2 六处算术修正（n=0、Σ 不变量、末池时刻、安全上界 461、8.4h/18h）；空队列死屏补退出；统一关闭路径（GDD 为准：关闭→屏 2）；上游缺失（`Chest` 字段、`consumeChests` 写者、`absenceSettled` 复位）标 `〔BLOCKED〕` 而非断言可达；删错的 X4；补 20/1 依赖。**verdict 保留 NEEDS REVISION 的是「待修项已修、待复评」**——见文末变更记录。
> **Implements Pillar**: Pillar 2 (路自己会走) — primary, it is the proof the road walked; Pillar 5 (Boss 是考试) — the failed axis is the panel's payload; Pillar 6 (练不到答案) — the panel must not read as a reward for waiting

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

> 面板说：**第 10 层。时间用完了，路还在走。**（计入 6 小时，D-3）
> essence +12。
> 「开箱 · 10」→ 10 个光池从左到右亮起，收尾一行「合计入包/溢出/essence」。

**早晨 B — 配装没解开墙**（模式化常态，8 h 撞上第一面墙就输）：

> 面板说：**第 5 层。停在 Boss 前。**
> essence +3。
> **✕ 未通过：续航 —— 差 27**（此行仅在 boss-loss 早晨出现）
> 「开箱 · 8」→ 序列 + 收尾标量。

玩家读完，知道两件事：**昨晚走到哪**（层数是真的走了），**现在该做什么**（改续航，不是再挂一天）。**这就是全部。**

> **一个必须正视的结构事实。** 8 h 缺席从第 1 层起跑、配装已解开墙时，**以 `time-expired` 结束、`failedAxes = null`**（18 的 AC9/AC46）——那是最常见的「路走顺了」的早晨，它**没有诊断行**，屏 1 只有两行。幻想「我告诉你为什么」在这种早晨兑现为「路还在走，没停」；只有在 **boss-loss** 早晨它才兑现为「哪条轴错了」。**旧稿把 boss-loss 早晨写成唯一例子（且写成第 13 层失败于 Boss 15，一个不可能发生的情景），那是错的。** 另注意 D-3：8 h 缺席计入 6 h，所以「路走顺了」的早晨现在是**第 10 层 / 10 箱**，不是 13。 可测阈值 3（≥60% 说出失败的轴）**只能在 boss-loss 早晨测**，见 OQ2。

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
  elapsedLabel: string | null;         // 由 outcome.elapsedUsed 换算；null 时整段不出现
  cappedNote: string | null;           // D-3: 缺席超过 IDLE_GAIN_CAP_SEC 时的一行说明，否则 null

> **D-3 的两行分工（2026-12-25）。** 缺席最多只有 6 小时计入进度（系统 20 的 `IDLE_GAIN_CAP_SEC`）。所以当玩家离开 10 小时时，`elapsedLabel` 不能只写「离开 10 小时」——那会让玩家以为后 4 小时算了却没给东西，或者给了却被吞了。`elapsedLabel` 写**实际计入**的时长（「计入 6 小时」），`cappedNote` 写**差额说明**（「你离开了 10 小时；超过 6 小时的部分不计入进度」）。`cappedNote === null` 当且仅当 `absent ≤ IDLE_GAIN_CAP_SEC`。**这两行都不参与诊断行**（诊断行只说失败轴）。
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
    renderedText: string;               // 「10 箱 · 合计入包 / 溢出 / essence」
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
10 箱 · 合计入包 / 溢出 / essence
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

`session.absenceSettled`（**已落地**，系统 20 的 R10/R11 定义了它；**不是旧稿说的「未落地」**）是判据：屏 2 结束（或空队列时屏 1 关闭）后**经 20 的 `settleAbsence(session)`** 置真并落盘（C-10/W-6：21 不直接赋值），下次启动看到真就不显示面板。**否则玩家重开游戏会反复看到同一次缺席的奖励**——而这同时会**重复开箱**：第二次进入屏 2 时队列已空，但若队列有残留（R6 的中断情形），会重复发放。

> **已读标记在屏 2 结束（或空队列直接关闭）时置位，不在屏 1 结束时。** 见 E9：中途关闭会丢掉没开的箱，所以标记不能提前。这与 20 的 R11 一致。

> **✅ X2 已闭合（2026-12-25）。** 20 的 `advanceSession(session, now)`（其 R11b）在检测到新缺席（`absent > ABSENCE_THRESHOLD_SEC`）时把 `absenceSettled` 置回 `false`，并推进 `currentSessionId`。**面板不再「迁移后永不出现」。** 21 经 `settleAbsence(session)` 置真、经 20 的复位置假，两者都走 20 的写者，21 自己不赋值。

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
| **20** save-persistence | **硬** | `session.absenceSettled`（R11）、`session.autoOpenChests`（E11） | ✅ 20 已列本系统为下游；✅ `absenceSettled` 复位钩子由 20 的 `advanceSession` 提供（X2 已闭合 2026-12-25） |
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

> **D-3 之后真实 `n ≤ 10`，压缩永不触发。** 6 h 缺席产 **10 箱**（21,600 / 2,160 = 10 整），10 × 450 = 4,500 ms ≤ `SEQUENCE_CAP_MS` 6,000，所以每箱都是完整 450 ms、无压缩。**F3 的公式本身不变**（它是对 `n ∈ [1,30]` 的通用定义，`n = 13/14/30` 仍是公式点），但**运营点从「8 h → 13 箱」变成「6 h → 10 箱」**：拐点 `n = 14` 与封顶 `n = 30` 现在**都不可达**（6 h 只给 10 箱）。
>
> **`PER_CHEST_MS` 的安全上界现在由 `n = 10` 决定（D-3）。** 首次压缩发生在**第一个**满足 `10 × PER > 6,000` 的值：10 × 600 = 6,000（恰不压缩），10 × 601 = 6,010（压缩）。所以安全范围是 **300–600**。旧稿的 461 是按 `n = 13`（8 h）推的，D-3 之后 8 h 只产 10 箱，故那个界已过时；registry 第 1589 行须同步为 600。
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

## Edge Cases

**E1 — 缺席极短，队列为空。**

分组：`outcome` 非 null（有缺席）但 `chests.queue.length = 0`（不足 36 分钟，或队列本就被上一个会话清空）。

**处置**：屏 1 正常显示，**跳过屏 2**，直接进世界层；`absenceSettled` 置真并落盘（20 的 E9 同义）。**按钮文案变「关闭」，不显示「开箱 · 0」**——一个点了没反应的按钮比没有按钮更糟，而**一个没有按钮的死屏更糟**（旧稿只藏按钮，会让空队列的屏出不去，见 R7）。

**E2 — `stopReason` 出现第七个值。**

**不可能**——18 的 R7 / F3 定义六值闭集，AC14 钉住它。但若上游违约（未来加了值而没同步本系统）：**显示 `stopReason` 的原始字符串**，不崩溃、不猜句子。

**为什么这样处理**：一个显示 `check-budget` 原文的界面，比一个崩溃或显示「未知」的界面更容易被发现和修复（`skill-authoring` 义务 1：不能断言自己不知道的事）。**同时**在 console 打一条 warning。

**E3 — `failedAxes = null` 但 `stopReason = 'boss-lost'`。**

理论矛盾——判败必然产出诊断。**处置**：**只显示停法句，不显示诊断行**，并在 console 记一条 error。

**为什么不补一句「未知原因」**：那会把一个上游缺陷伪装成玩家可见的信息，而玩家会开始猜。**少一行比假一行好。**

**E4 — `outcome = null`（玩家关闭了离线推进）。**

**不进面板**，直接世界层（18 的 E16：`null` 表示未被调用）。**不显示「走了 0 层」**——关闭与零推进必须可区分。

> **⚠ 与 18 的 UI 约束冲突（需裁定）。** 18 的 UI 约束表（offline-simulation.md:770）要求「缺席未被调用（`null`）时显示『路停着』」，而本系统 E4 说「不进面板」。**两者不能同时成立。** 当前按 E4 实现（不进面板），**记为 OQ7**——若要在世界层显示「路停着」，那是 25 的职责，不是 21 的。

**E5 — `outcome.failedAxes.gap = 'INFINITY'`（Boss 不可杀）。**

显示为「**打不死**」或「**无法击杀**」，**不显示 `Infinity`**。

**为什么**：`INFINITY` 是 17 的 `scalar` 里的哨兵值（其 F4），不是给玩家看的字符串。**「打不死」是它的语义**——而语义是本系统唯一拥有的东西（R1）。

**E6 — 开箱中途异常（`RangeError('rng-cursor-exhausted')` 或任何 throw）。**

**已开的箱保留**（物品已进包、essence 已记），**未开的不动**，队列截断到未开位置（R6）。面板显示**已开的数量**，不做动画收尾，直接进世界层。

**为什么不回滚**：回滚会让已「看见」的物品消失，违反 Pillar 1。**为什么不在下次补上**：可以——队列里没开的还在，**下次缺席结束时会一起开**（E1 的「旧箱也是玩家的箱」）。

**E7 — 缺席被钳到 6 h，正常早晨从不会触顶。**

系统 20 在交给 18 前把缺席钳到 `IDLE_GAIN_CAP_SEC = 21600`（6 h，D-3），所以**正常路径的最大 `n` 是 10**（21,600 / 2,160 = 10 整）。`CHEST_CAP = 30` 只在**异常输入**（绕过 20 的钳制）下才触顶，此时**显示队列真实长度，不解释「为什么没有更多」**。

> **D-3 之后「18 h 触顶」不可达，旧稿按它写的算例已成虚构。** `30` 是**结构性上界**（防整数越界），不是设计饱和点（概念第 169 行、2026-12-25 修正）：24 h / 72 h / 168 h 的缺席都被 20 钳到 6 h，产出与 6 h 相同。**面板不解释这一点**——解释「为什么没有更多」会把一个设计决定变成一段教学；**停法或产能行自然显示真实时长**（essence、层数）。

**E8 — 同一秒累积两个箱（极短缺席 + 边界对齐）。**

`CHEST_INTERVAL_S = 2160` 是整秒的整数倍，所以**同一秒不可能累积两个箱**——除非 `stepChests` 被以非常规输入调用。**处置**：按队列下标定序（F2 的不变式），不崩溃。

> **F2 改用数组序后，E8 的「定序」问题消失。** 旧稿担心「同 `createdAtSec` 的箱按 `chestIndex` 定序」——既然 `createdAtSec` 已不是排序键，这个担心随之作废（F2）。**保留本节只为记录「同一秒累积两箱不可能」的论证。**

**E9 — 玩家在屏 2 中途关闭游戏。**

下次启动：`chests.queue` 里是**未开的部分** → 屏 1 重新显示（同一份 `AbsenceOutcome`——**注意 `outcome` 本身不持久**，见 X8；此处指「重新跑出的同一份结果」），屏 2 从剩余箱继续。

**这是 R11 的精确定义**：已读标记在**屏 2 结束**时设置，不是屏 1 结束时。**否则中途关闭会丢掉没开的箱**——而那正是 Pillar 1 禁止的。

> **幂等的唯一保证是 `consumeChests` + `absenceSettled`。** 旧稿把 R6 的中断截断当成保证，但 11 **没有**写者（X5b）——`openChest` 是纯函数、不删箱。**在 11 提供 `consumeChests` 之前，E9 的实现会重复开同一批箱。** 〔BLOCKED：X5b〕

**E10 — `floorsAdvanced = 0` 但有宝箱。**

一次 6 h 缺席若队伍已 `stalled`（16 的 `isStalled`），层数不动，**宝箱也不新增**（11 的 N-C：`dueCount = 0`，2026-12-25 裁定取代 2026-12-04 的「照累」）。**停滞前已累积的箱一个不丢**，照常可开（11 R2/R5）。

**处置**：正常显示「第 N 层。卡住了」+「停滞前累积的 M 个箱子」（M 为停滞时队列长度）。**这两个信息不矛盾**——路停了，新箱也停了，但已有库存不扣。**这才是 Pillar 2 与 Pillar 6 同时成立的说法**：停的是「时间换新形状」，不是「已有物品」。

**E11 — 玩家在设置里关闭了「自动开箱」。**

概念第 69 行：「玩家会给离线设成『自动开箱』，以换取回来时更长的开箱序列」——它预设有一个开关。

**处置（用户裁定 2026-12-14）：语义是「自动 = 累积时即开」，与概念 69 的字面相反，见 X7。** 若 `session.autoOpenChests = true`（默认）：宝箱在**累积时即开**（11 的 R7），`chests.queue` 为空 → 屏 2 不播放，**屏 1 的按钮是「关闭」**。若 `false`：宝箱留在队列里，回来时**由屏 2 逐箱开**——**这才是「回来有更长的开箱序列」**。

> **概念 69 的措辞要撤回。** 原句「设自动开箱，以换取回来时更长的开箱序列」在逻辑上自我矛盾：**自动开箱恰恰让回来时的队列变短、序列消失。** 真正的语义是「关掉自动开箱 → 回来自己开 → 序列更长」。系统 11 的 R7、本系统 E11、系统 20 的 `autoOpenChests` 都按「自动=累积时即开」实现，**概念 69 逐字撤回**（记为 X7）。

> **这个开关存储归系统 20（`session.autoOpenChests`，已落地，默认真）。** 本系统只读，不写。

**E12 — 面板显示时 `lootBand` 与宝箱产出时不一致。**

玩家在缺席期间不能改 `lootBand`（它是楼层派生的），所以理论上不会。但若 **band 在缺席中因推进而变了**（走到更高的 band），**开箱用哪一个?**

**处置**：用**宝箱产出时的 `lootBand`**，即 11 在累积时记在箱上的那个。**不能用当前的**——否则 8 h 前的箱会按 8 h 后的 band 出东西，而 band 是 Pillar 6 的唯一闸门。

> **但 `chest.lootBand` 字段不存在（〔BLOCKED：X5〕）。** 11 的 `Chest = { eventId, tier }` 没存 band。**在 11 修好前，本节是规格描述而非可验证行为**——实现只能退化为「用当前 band」，那正是本节禁止的事。**归属：11 的字段缺失，21 记录并等待。**

## Dependencies

### 上游（9 个，全部已设计）

| 系统 | 硬/软 | 本系统读/调什么 | 状态 |
|---|---|---|---|
| **18** offline-simulation | **硬** | `AbsenceOutcome` 全 **10** 字段；`null` 语义 | ✅；⚠ 缺 `axesFromLastAbsence` 布尔（X10） |
| **17** failure-diagnosis | **硬** | **仅** `axes` / `axis` / `gap` / `unit`（其 F4 明令不读 `notes`） | ✅ 17 第 655 行已声明 |
| **20** save-persistence | **硬** | `session.absenceSettled`、`session.autoOpenChests` | ✅ 已设计；✅ 复位钩子在 20 的 `advanceSession`（X2 已闭合） |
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
| `PER_CHEST_MS` | **450** | **300 – 600** | **601 起 6 h 缺席（10 箱）触顶**（10×601=6,010>6,000），常态缺席开始被压缩 | 低于 300 时 10 箱只用 3.0 s，「顺序」读不出来 |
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

## Visual/Audio Requirements

**本系统的视觉规范全部从 art bible 取，不新增。**

| 项 | 规格 | 来源 |
|---|---|---|
| **屏 1 光照** | **零运动**：无淡入、无数值滚动、无滑动 | art bible §2.3 状态 4 |
| **屏 1 面板** | 冷板岩板，占比 **> 60%**；世界退为背景但**不降低亮度** | §2.3 状态 4（P1：不得让已持有的东西变暗） |
| **屏 1 颜色** | 骨白 `#EDE6D6` 正文 14.29:1；次级 `#A9A291` 6.99:1；失败轴用**判红 `#FF6B5E` 6.36:1** | §4.5 |
| **屏 1 图标** | 失败轴前置 **`✕`**（几何），不靠颜色 | §4.6「判红 ↔ 准绿」的备份通道 |
| **屏 2 光照** | **唯一允许光量累积的状态**；每池遵四档物理表（9/0/2 … 18/18/7） | §2.3 状态 5 |
| **屏 2 池间距** | **池与池并置不重叠** | §2.3 状态 5 原话 |
| **字体** | 等宽数字，无衬线，中性；**不带情绪** | §7 / §2.3 状态 6 |
| **禁止** | 满屏红、抖动、音效掩盖文字、粒子爆发 | §2.3 状态 4（在状态 5 同样适用） |

**声音**：按 §4.6 的「声音回执」要求，**开箱序列需要一条非视觉回执**（第四备份通道）。具体音色归 `audio-director`；本系统只登记**此处需要一条**，并规定**不得**是逐箱音效（30 箱 = 30 声 = 噪声），而应是**一条持续音随光量累积升起**。

## Game Feel

**面板的手感是「被诚实测量」+「被记得」，两者分屏，不能混。**

1. **屏 1 必须在一眼之内读完。** 三行，无滚动、无折叠、无标签页。玩家有 5 分钟，不是 50 秒去翻。
2. **数字必须自洽。** 面板说「第 10 层」，则 `floorsAdvanced`、essence、宝箱数与那 10 层一致。**这是 18 的 Game Feel 2 在显示层的延续**——上游自洽而上游显示走样，玩家照样不信。
3. **屏 2 的节奏是「清点」，不是「开奖」。** 光池逐一点亮，**间隔均等**；不做「越开越快」「最后爆闪」这类赌场节奏。
4. **加速必须仍然看得见顺序。** 2× 是「快一点」，不是「跳过」（R9）。

**为什么 3 是硬规则**：art bible 状态 5 的情绪目标是**「被记得」**，不是「中奖了」。一个加速升温的开奖节奏会把 Pillar 6 的「等待不买强度」变成「等待有惊喜」——**而箱子数量的上限（30）本来就是为了说「更久没有更多」**（概念 511）。

## UI Requirements

**本系统是 UI 系统，以下是它的界面契约（供 25 实现）。**

### 屏 1 — 摘要

```
┌─────────────────────────────────────────┐
│ 第 10 层 · 计入 6 小时                     │
│ 时间用完了，路还在走。                     │
│                                          │
│ essence  +12                             │
│ 背包     +8                              │
│                                          │
│ ✕ 未通过：防御 —— 差 27                   │
│                                          │
│                          [ 开箱 · 10 ]   │
└─────────────────────────────────────────┘
```

**空队列时**（同一个屏，按钮变「关闭」）：

```
┌─────────────────────────────────────────┐
│ 第 10 层 · 计入 6 小时                     │
│ 时间用完了，路还在走。                     │
│                                          │
│ essence  +12                             │
│                                          │
│                              [ 关闭 ]    │
└─────────────────────────────────────────┘
```

| 元素 | 规则 |
|---|---|
| 层数 | 最大字号，等宽；`roomsDone ∈ (0,20)` 时折「第 N 层 · 第 M 间」 |
| 「离开 N 小时」 | 由 `outcome.elapsedUsed` 换算，紧跟层数；`elapsedUsed = 0` 时不出现 |
| `stopReason` 句子 | 次级色，紧跟层数；`boss-lost` 且 `lossesAtStop > 0` 时读「第 N/{STALL_THRESHOLD} 次」 |
| essence | **永远显示**（含 0）；**是战斗掉落，不含宝箱** |
| 背包 | **仅 `bagDelta > 0` 时显示** |
| 诊断行 | **仅 `failedAxes` 非 null 时显示**；`✕` + 轴 + 带 `unit` 的差距 |
| 按钮 | **永远存在**：`queue.length > 0` 时是「开箱 · N」，否则是「关闭」 |
| 最大信息行数 | **3**（层数/停法/时长算一行） |

### 屏 2 — 序列

| 元素 | 规则 |
|---|---|
| 光池 | 每箱一个，从左到右，**不重叠** |
| 点亮顺序 | **数组序**（旧→新；即 `chests.queue` 原序，无 `createdAtSec`） |
| 每箱时长 | `perChestMs(n)`（F1）；末池 `lastChestMs(n)` |
| 总时长 | `≤ 6000 ms` |
| 加速 | 第 1 次点击 → 剩余时长 2×（`remainingMs/2`）；第 2 次 → 每帧 1 池（仍按序） |
| 文本（进行中） | **无物品清单**（R12）；只显示进度「7 / 13」 |
| **文本（收尾，R5a）** | 「10 箱 · 合计入包 / 溢出 / essence」（F3）；只给合计，无物品名 |

### 缺失的前置（必须复核）

**本系统最初在没有 UX 规范的情况下设计**：`design/ux/`、`design/accessibility-requirements.md`、`design/ux/interaction-patterns.md` 曾都不存在；`docs/engine-reference/web/modules/` 也不存在。

**→ 2026-12-11：UX 规范已写好（`design/ux/return-summary.md`）。** 字号阶、焦点顺序、触屏尺寸、屏幕阅读器语义已定义。**关闭路径本 GDD 覆盖了 UX 规范**（用户裁定 2026-12-14：关闭→屏 2，见 R7），其余布局以 UX 规范为准。**2026-12-21：规范已到 In Review，模式库已建立；无障碍文件被删除，B2/B4 仍未清**——21 不得标记 Done。

> **引擎/平台可行性**（旧稿称「未核对」）：DOM/Vue 面板不依赖 `docs/engine-reference/web/modules/`（它不存在，但 DOM 叠层是浏览器事实，不是引擎 API）。**真正的平台风险**是工具链：TypeScript 7 无 JS API，而 Vue SFC 工具链需要它（`docs/engine-reference/web/breaking-changes.md` 建议 6.0/7.0 双装），且 `tsconfig.json` 的 `include:["src"]` / `types:["vite/client"]` 不检查 `.vue`。**这是 25 与 technical-director 的事项，不是 21 的**——21 是纯函数（R1/R10）。

## Cross-References

**X1 — 18 的 R9 已改：开箱从 18 移到 21。**（本会话，2026-12-10）

18 原写「缺席结束一次性自动开箱」，改后「只累积，开箱归 21」。**已同步 18 的 R8/UI 约束/Group F 的 AC24–26/X8/下游表。** ✅ 双向一致。

**X2 — 「本次缺席已结算」标记：已落地，复位钩子也已补齐（2026-12-25 闭合）。**

`session.absenceSettled` 与 `session.autoOpenChests` **都已存在于系统 20**（save-persistence.md 的 R10，S 片 v2，迁移默认 `true`）。**旧稿称「未落地」是错的**——它们落地了。**曾经缺的是复位**：旧稿全仓没有一处在新缺席开始时把 `absenceSettled` 置回 `false`，所以迁移后它恒为 `true`，面板永不出现。

**✅ 修好了（C-10/W-6）。** 系统 20 现在有 **`advanceSession(session, now)`**（其 R11b）：检测到新缺席（`absent > ABSENCE_THRESHOLD_SEC`）时把 `absenceSettled` 置回 `false` 并推进 `currentSessionId`。**21 经 `settleAbsence(session)` 置真、经 20 的 `advanceSession` 复位置假，两个方向的写都走 20 的写者，21 自己不赋值。** 面板不再「迁移后永不出现」。

**X3 — 系统 11 自身有两套矛盾的 RNG 模型（本会话发现）。**

| 位置 | 写法 | 顺序相关? |
|---|---|---|
| 11 R4（第 101 行） | `dropOne(rngState, lootBand, floor)` **推进 cursor** | **是** — 点击顺序改变后续所有掉落 |
| 11 F3（第 293 行） | `nextUint32(seed, CHEST, eventId, i)` **纯函数** | 否 |
| 11 R8（第 140–146 行） | 明文要求「**点击顺序无关紧要**」 | 否 |

**F3 与 R8 一致，R4 是陈旧的。** 11 的下游表（第 180 / 422 行）仍然按 R4 写 `dropOne(rngState, lootBand, floor)`。**本系统按 F3 实现**（否则 R5 的「顺序由时间决定」不成立）。**11 需删 R4 的旧签名。**

> **X4 已撤（2026-12-14）。** 旧稿说「11 的下游表未列 21」——**这是错的**。11 在第 **189 / 431 / 529** 行**都列了** 21；旧稿引的 180 / 422 行是「系统 9 上游行」，不是无 21 的下游表。**X4 删除。**

**X5 — `Chest` 未记录产出时的 `lootBand`（影响 Pillar 6）。**

11 的 `Chest = { eventId, tier }`（第 156 行）**不含 `lootBand` 或 `floor`**。而 18 的缺席可以从第 3 层（band 0）推进到第 10 层（band 1），**中途累积的箱会在缺席结束时按当时的 band 开**——band 0 的时间产出 band 2 的战利品。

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
25. **GIVEN** 6 h 缺席（10 箱）、假时钟按 450 ms/箱推进，**WHEN** 播放，**THEN** 每池间隔**恰 450 ms**，末池在 4,050 ms 点亮、4,500 ms 结束。〔Integration／假时钟〕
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
43. **GIVEN** 一次 24 h 缺席（注入 `absenceSec = 86400`，不读墙钟），**WHEN** 渲染，**THEN** 20 已把它钳到 6 h，因此 `chests.queue.length ≤ 10`——**断言 `n ≤ 10`（不是 30）**，且**不解释**「为什么没有更多」；**GIVEN** 绕过 20 的直接注入使 `n = 30`，**THEN** 显示 30 箱、仍不解释。〔Integration〕（E7）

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

## 变更记录

**2026-12-10 创建。** 由 `/design-system return-summary-panel` 逐节撰写（用户以 `sheji 21` 启动）。

**两个用户在 Phase 2 的裁定**：开箱序列归 **21**（18 改为只累积）；摘要与序列**分两屏**（先摘要，再序列）。

**2026-12-14 全量修订（`/design-review full` → NEEDS REVISION）。** 五名专家 + creative-director 评审，主审逐条对上游核验。**用户四项裁定**：关闭屏 1 且队列非空 → 进屏 2（覆盖 UX 规范的 Esc 直回世界层）；屏 2 加收尾标量；自动开箱 = 累积时即开（概念 69 撤回）；只改 21 + registry。

**10 项阻塞的落点**：
1. `present()` 去掉 `diag` 第三参数，只读 `outcome.failedAxes`（对齐 18 的 X16）。
2. 补 `SummaryView` 契约（R1a）。
3. 屏 2 加收尾标量（R5a / F3）。
4. 常态早晨补载荷：Player Fantasy 改写两种真实早晨；屏 1 折入 `elapsedUsed`（离开 N 小时）、`lossesAtStop`（第 N/5 次）、`roomsDone`（第 M 间）。
5. F1/F2 算术六修：n=0 分支、`(n−1)·perChestMs + lastChestMs` 不变量、末池时刻、`PER_CHEST_MS` 上界 **461**（原误写 500）、压缩起点 **8.4 h**（原误写 12 h）、封顶 **18 h**（原误写 24 h）；F2 删不存在的 `createdAtSec` 排序键。
6. 空队列死屏：按钮永远存在（变「关闭」）。
7. 关闭路径统一（R7 / States）。
8. 上游缺失标 `〔BLOCKED〕`：X5（band）、X5b（`consumeChests` 写者）、X2（`absenceSettled` 复位）、X10（`axesFromLastAbsence`）。
9. **删错误的 X4**（11 其实已列 21）；补 20/1 依赖；修正 9→10 字段、`createdAtSec`→数组序。
10. AC 重写：删源码 grep 型断言、补假时钟/间谍/只读代理、AC38/39 移入「阻断标准」、删不可达的旧 AC18。

**已复算的字面量**（Python，2026-12-25，D-3 后）：6 h = **10 箱**，序列 4,500 ms，无压缩；压缩起点 `n = 14` 与封顶 `n = 30` **不可达**；`PER_CHEST_MS` 安全上界 **600**（10×600=6,000，10×601=6,010）。F3 的通用公式（n=13/14/29/30 各点）不变。

**发现的上游缺陷（本次）**：X2 复位钩子、X5 band、X5b `consumeChests`、X10 `axesFromLastAbsence`；**X4 撤销**（原判断错误）。

**已落地的下游改动**：18 的 R9 改为「只累积，开箱归 21」，并同步其 UI 约束、Group F AC24–26、X8、下游表与 Overview 的第 ④ 条。
