<!-- loot-and-auto-pickup.md -->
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



<!-- chest-system.md -->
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



<!-- essence-and-dismantle.md -->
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



<!-- bag-cap.md -->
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

