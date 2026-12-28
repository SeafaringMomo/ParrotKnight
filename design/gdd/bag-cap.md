# 19 背包上限与溢出（bag-cap）

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: user + economy-designer（镜头）/ systems-designer（镜头）
> **Last Updated**: 2026-12-09
> **Last Verified**: 2026-12-09
> **Implements Pillar**: Pillar 6（练不到答案）、Pillar 4（你的配装是答案）、Pillar 1（不死，只退）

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

> **代价必须写明（economy-designer）。** 不淘汰意味着溢出量是 `max(0, 通过数 − 60)`，一次遍历约 **127.5 件**。若改成「进包并挤掉最旧」，溢出量接近 187.5，**系统 13 的主动/被动比会从 94× 掉到约 50×**（被动翻倍 → 比值腰斩），Pillar 6 在实践上松掉一半。R2 的这个选择是 Pillar 6 数值成立的前提，不是实现细节。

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

> **⚠ 本系统拿不到 `currentSessionId`（X2）。** 信封的 `session` 片（`lastSeenAt`）归**系统 20**（`state-envelope-and-migrations.md:125`），而系统 20 未设计。本文件只**声明接口**，不自己造会话概念——信封的原则是「一个概念一个来源」。在它落地前**降级为全部 `carriedOver`**（F4），不用 `meta.savedAt` 近似：那会让「刷新页面 = 新会话」，玩家重进一次就能把手里 60 件按 1.0 拆，**Pillar 6 的洞原样重开**（系统 13 已量化：被动收入被放大 ~94 倍）。降级状态下主动通道暂时失效，游戏仍可玩——这是有意的取舍，不是疏忽。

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

> **为什么这个数字是 Pillar 6 的开关。** `OVERFLOW_BATCH` 是唯一能改变主动/被动比值的旋钮（系统 13，W-24 重算；本系统口径 94×：400→188×、200→94×、100→47×、50→24×），而它的**输入 `n` 由本系统产生**。R2 若改成「挤掉最旧」，`n` 接近 187.5，比值掉到约 12×。**本系统的规则决定了那个 94×（13 口径 157×）是真的还是假的。**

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

## Edge Cases

| # | 情形 | 结果 |
|---|---|---|
| **E1** | 一批掉落里第 61 件之后的全溢出 | 逐件 `admit`，`overflowed` 累加；**整批只调一次** `overflowYield(acc, n)` |
| **E2** | 包满时开箱，10 件产物 | 10 件全溢出，一次记账；箱子**不算白开** |
| **E3** | 穿装备时包满 | 净额不变式：替换 = 净 0，空槽 = 净 −1。**永不触发溢出** |
| **E4** | 拆解一件已穿戴的装备 | 系统 8 的 R4 先拒绝；本系统不感知 |
| **E5** | 同一件物品被 `admit` 两次 | 调用方 bug。本系统不检测（无唯一 id），但 `items.length` 仍会增长，容量记账正确 |
| **E6** | 旧档 v2（数组）迁移 | `migrate[2]` 把数组包成 `{items: raw, capacity: 60, filterPresets: [ALL,ALL,ALL]}`；`pickedAt` 缺失 → `carriedOver`（F4 fail-closed） |
| **E7** | `capacity` 被改成非正整数，或 `items.length > capacity` | **加载期拒绝** `bag-malformed`——不是运行时才崩 |
| **E8** | `filterPresets` 少于或多于 3 个 | **加载期拒绝** `bag-malformed`——系统 9 R5 按 `lootBand` 索引 |
| **E9** | 满包时玩家丢弃一件 | UI（25）先移除，包降到 59；下一次 `admit` 就能进 |
| **E10** | 溢出事件发生在离线模拟中（18） | C-3 链按序调；本系统不区分在线/离线，`sessionId` 在两处相同 |
| **E11** | 一次遍历结束，包仍是满的（玩家没拆任何东西） | **正常状态，不是错误**。下一次遍历的掉落**全部溢出**，`n = 187.5` 而非 127.5——见下方警告 |

> **E1 的记账纪律是最容易被实现错的一处。** 系统 13 反复写「每次溢出事件只写一次」。一次遍历 127.5 件若逐件调 `overflowYield`，整数累加器仍会给出正确总值（它是可加的），但会产生 **127 次片写入**——存档在遍历中被写 127 次。正确做法是**收集件数，最后一次调**。

> **E11 不是漏洞，但它改变了 F2 的数值。** F2 假设包从空开始（有 60 件进包），一次遍历溢出 **127.5** 件 → `0.6375 essence`。若玩家跨遍历不清包，下一次遍历**全部** 187.5 件溢出 → **`0.9375 essence`**。这个 `0.9375` 是**正确**的，不是系统 9 v4 修掉的那个二次计数——系统 9 的错误是把从空包开始的 60 件既算进包又算成 essence；E11 这里**没有 60 件进包**，187.5 件全在 0.005 通道上，不构成重复。
>
> 但它意味着系统 13 的重算必须用**区间 `0.6375–0.9375`**，而不是系统 9 E2 写下的单一区间 `0.6375–0.77625`——那个区间的上界 0.77625 是「epic+ 只通过 32.25 件」的情形，**不包括 E11 的全溢出情形**。**记为 X4**（欠系统 13 与系统 9）。

> **E7/E8 是加载期校验，不是运行时。** 与系统 9 的 `validateLootConfig` 同一模式：坏数据在 `parse` 时拒绝，而不是等玩家背包满了才崩。信封的 `parse` 逐片调用（`state-envelope-and-migrations.md:105`：`{"bag": 42}` 这种「对象但形状错」的片在这里被拒成 `slice-malformed`，而不是让系统 19 到自己的代码里才崩）。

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

## Visual/Audio Requirements

**本系统不拥有任何视觉或音频资产。** 背包界面、图标、音效都归系统 25（vue-panels）。本系统只产生三个**值得被表现的事件**，在此声明，由 25 实现：

| 事件 | 时机 | 给 25 的要求 |
|---|---|---|
| **进包** | 一次 `admit` 成功 | **无独立音效**（一次遍历 60 次，逐件反馈会变成噪音）。静默。 |
| **溢出** | 一次遍历结束、`overflowed > 0` | 在结算界面**一次性**呈现件数与 essence 增量，**不在途中弹窗** |
| **满包** | 遍历内第一次 `admitted: 0` | 一个**持续状态**，不是一次性提示——见 UI Requirements |

**为什么进包静默**：Pillar 2 是「路自己会走」。一次遍历 60 次进包音效会把自动行走变成老虎机反馈，直接与那条幻想冲突。

## Game Feel

**唯一的 feel 决策：溢出是批量的，不是即时的。**

玩家在遭遇途中不该被「包满了」打断。理由有三：

1. **它是自动行走游戏。** Pillar 2「路自己会走」。途中弹窗等于要求玩家在场，那是这条 pillar 的反面。
2. **玩家在那一刻没有信息做判断。** 系统 9 已经把判断权放在**过滤器**上（出发前选，信息充分）。在途中问「要丢掉哪件」是把判断移到玩家最无知的时刻—— Player Fantasy 已明确拒绝这个读法。
3. **批量的溢出计数让代价可读。**「溢出 127 件 → +0.64」是一个可理解的句子；127 次「+0.005」是噪音。

**满包必须可感知但不打断**：一次遍历内第一次撞到满包给一个安静的持续标记（不是 modal），并在结算时并入。

## UI Requirements

全部由系统 25 实现；本系统只声明数据契约。

| 要求 | 数据来源 | 说明 |
|---|---|---|
| 「N / 60」容量显示 | `bag.items.length` / `bag.capacity` | `capacity` **从片里读**，不硬编码（AC3） |
| 满包标记 | `items.length === capacity` | 持续状态，非一次性提示 |
| 本遍历溢出件数与 essence 增量 | 调用方累计的 `overflowed` + 系统 13 的产出 | **不在 UI 里重算** |
| 丢弃一件 | 移除后 `items.length − 1` | 丢弃**不经过** `admit`，不产生溢出 |
| 按 `pickedAt` 区分来源 | `provenance(item, currentSessionId)` | 跨回归物品建议视觉区分——拆解价值差 200 倍 |

**UI 不得自己计算 essence。** 系统 13 是 `essence` 片的唯一写者；UI 读 `value`，不累加。

## Cross-References

| X | 文件 | 内容 | 状态 |
|---|---|---|---|
| **X1** | `item-and-affix-model.md:487` | 「两件…仍占两个背包格——本系统不负责去重（那是 19 的事）」应改为「19 **明确不去重**」（R4） | ❌ 未落地 |
| **X2** | `state-envelope-and-migrations.md:125` / 系统 20 | 本系统需要 `currentSessionId`（R5）；`session` 片 `{lastSeenAt}` 归系统 20，而系统 20 未设计 | ❌ 未落地（阻塞 R5 与 AC10） |
| **X3** | `state-envelope-and-migrations.md:65/93/116` | `bag` 片 `version: 2 → 3`，形状从 `{items[], capacity}` 改为普通对象 `{items, capacity, filterPresets}`；`migrate[2]` 接收 v2 的裸数组 | ❌ 未落地（= 系统 9 的 X6） |
| **X4** | `essence-and-dismantle.md` / `loot-and-auto-pickup.md` E2 | 0.005 通道 essence 的区间应为 **0.6375–0.9375**（含 E11 全溢出情形）；系统 9 E2 的上界 0.77625 未覆盖它 | ✅ **已落地 2026-12-28（W-23/24）**：9 的 E2 已改为「真实区间 0.6375–0.9375」并指向本行 |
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
- **AC9 / AC10 是 Pillar 6 的守门员**：`undefined` 一律 `carriedOver`、`currentSessionId` 缺失时全量降级——两条都是「宁可少给」。它们是防止「被动 ×94」洞重开的仅有两道防线。
- **AC20–AC22 用导入图而非行为**：系统 9 的 v4 已证明，行为测试会漏掉「重进了 RNG」这一类错误。

**本节刻意不包含**：「背包 UI 显示正确」（系统 25，需截图证据）、「掉落内容正确」（系统 9）、「essence 数值正确」（系统 13）。系统 9 的 AC36/AC37 移到本系统的部分由 AC13 / AC14 / AC18 接住。

## Open Questions

| # | 问题 | 影响 | 归属 |
|---|---|---|---|
| **OQ1** | **`currentSessionId` 由谁递增、何时递增？** 本系统只声明需要它。若系统 20 定义「每次页面加载递增」，Pillar 6 的 **94 倍被动洞**原样重开；若定义「每次新遍历」，语义最接近「本会话」，但需确认在线/离线模拟共享同一个值 | R5 / AC10 / Pillar 6 | 系统 20 设计时 |
| **OQ2** | **`capacity` 是否应随 band 变化？** 当前固定 60。若 band 2 给 90 格，深层遍历溢出减少、被动收入下降——方向对 Pillar 6 有利，但会让容量成为第二个 band 参数，且系统 1 的配额表只按 60 验证过 | Tuning Knobs | 待决 |
| **OQ3** | **玩家能否主动「全部溢出」？** 一次遍历结束时若包满，下一遍历全溢出（E11）。一个「清空背包」按钮会让玩家跳过手动拆解——那是 60 essence，是主动通道的全部价值。当前设计**不提供**该按钮；需确认这是有意的 | Pillar 6 / 系统 25 | 待决 |
| **OQ4** | **`items.length > capacity` 的存档应修复还是拒绝？** AC16 选择**拒绝**（`bag-malformed`）。但一封旧档若因更早的 bug 超限，玩家会丢失整份存档。备选：「截断到 60，其余按溢出记账」 | AC15–AC17 | 待决 |
