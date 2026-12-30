# Counter-Based RNG

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-01
> **Last Verified**: 2026-12-01
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-12-01 — 无支柱违反；一处记录在案的取舍：可复现性（E5）意味着读到 `seed` 的玩家能推算出后续掉落。补救方案均比问题更糟（见 §Open Questions OQ9），处置为「服务端权威部署下 player 拿不到 seed，MVP 的单机开发态接受」。`art-director` 步骤已跑（Visual/Audio）。
> **Implements Pillar**: Pillar 1（不死，只退——「离线期间发生了什么」必须可被重算）；Pillar 6（练不到答案——「再挂一天」的收益必须可复现地被封顶）。间接支撑 Pillar 5 的契约 C-1：墙与随机无关，靠的是 `resolveBoss` **签名里根本没有 rng 参数**。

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
1. 每个**需要随机数的逻辑事件**在开始前向分配器请求一个新序号：`const { eventId, nextCursor } = allocEvent(cursor)`，然后把 `cursor` 写回为 `nextCursor`。**`allocEvent` 是纯函数**（F5），返回 `{eventId, nextCursor}` 而不是就地自增——旧稿这里写成 `const eventId = allocEvent(cursor)`，把返回值当成标量，与 F5 的两字段返回和 E2 表里的「就地自增」形成**三种描述**（2026-12-30 修正，评审 R-3）。就地自增的封装由调用方（系统 18 / 在线循环）负责。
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

**R5 — 已实现的派生函数 `makeRng(seed)` 保留，作为**导出的辅助函数**（不是counter-based 接口的一部分）。**

`makeRng` 是 mulberry32 闭包，返回 `() => number`（float）。它**继续存在**，用于「给定一个种子，需要一连串有状态随机数」的场景——具体是系统 3 的 `deriveAffixes`，它的 Fisher–Yates 与星棒采样必须连续抽。

规则：
1. `makeRng` **不是** counter-based 随机接口的一部分（那个接口是 `nextUint32`/`nextFloat`/`allocEvent`），但它是本系统**导出的**函数，系统 3 会 `import` 它。它不读、不写 `rngCursor`。
2. `makeRng` 的种子来自本系统的 `nextUint32`，由调用方传入。
3. `makeRng` 与本系统的关系是**并列**，不是「旧的被新的取代」。
4. **模块位置归 `src/game/rng/`**（`architecture.md:140`）。今天的 `src/game/rules.ts` 是脚手架，系统 2 落地时 `makeRng` **迁入 `rng/`**，`rules.ts` 的其余内容（`State`/`STEP`/`update`/`FIELD`）删除（`architecture.md:145`）。因此 AC49/AC50/AC52/AC53 的路径是 `rng/`，不是 `rules.ts`（2026-12-30 修正，评审 B-1/B-2）。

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
| **3** item-and-affix-model | 一次性种子 PRNG | `makeRng`（**导出的辅助函数**，不是 counter-based 接口的一部分）；`affixSeed` 由 9 传入 | 3 拥有 `deriveAffixes` 的纯度契约；本系统拥有 `makeRng` 的实现 |
| **9** loot-and-auto-pickup | 掉落稀有度、基础、`affixSeed` | `allocEvent` + `nextUint32(hash32(seed, LOOT, itemId, i))` | 9 拥有掉落表；本系统拥有抽样 |
| **10** auto-explore-and-encounters | 遭遇抽取 | `allocEvent` + `hash32(seed, ENCOUNTER, eventId, i)` | 10 拥有遭遇权重；本系统拥有抽样 |
| **11** chest-system | 开箱数与内容 | `allocEvent` **一箱一次**（累积时）+ 每件派生 `hash32(seed, CHEST, eventId, i)` 作 subject 喂 9 的 `dropOne`（C-5） | 11 拥有宝箱表；本系统拥有抽样 |
| **18** offline-simulation | 纯函数 `(savedState, elapsedSeconds, rngCursor)` | `{cursor}` 是切片之一 | 18 拥有推进顺序 `6→8→10→11→15→16→9→19` |
| **20** save-persistence | `rng` 片的读写 | `{cursor}` 的 `make`/`parse` | 20 拥有何时写；本系统拥有字段与 `parse` |

**契约改动（见 Cross-References 记录）**：

1. **索引 C-1 的 `resolveBoss(build, bossDef, rng)` → `resolveBoss(build, bossDef)`**（见 R6）。
2. **索引 C-4 与概念第 380 行的 `rngCursor`** — 概念说「`rngCursor`，每次抽样推进」。改为**事件序号**（R2）。字段名仍为 `cursor`（信封已定），语义变了。
3. **系统 3 F4 的 `makeRng(h)` 保持不变**——R5 确认它是并列兵种，不是待删的旧接口。

## Formulas

### F1 — `hash32`

The hash32 formula is defined as:

```
hash32(seed, domain, subject, index) =
    finalize( finalize( finalize( finalize(seed XOR 0x9E3779B9) XOR domain ) XOR subject ) XOR index )
```

where `finalize(h)` is the 32-bit avalanche:

```
finalize(h):
  h = h XOR (h >>> 16)
  h = (h * 0x7FEB352D) mod 2^32      # Math.imul
  h = h XOR (h >>> 15)
  h = (h * 0x846CA68B) mod 2^32      # Math.imul
  h = h XOR (h >>> 16)
  return h
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `seed` | int | 0 … 4294967295 | data file（存档 `meta`，非 `rng` 片） | 世界种子 |
| `domain` | int | 0 … 3（闭集 `RNG_DOMAIN`） | constant | 随机流分隔符 |
| `subject` | int | 0 … 4294967295 | calculated（`rngCursor` 分配的事件序号） | 事件身份 |
| `index` | int | 0 … 4294967295 | calculated | 同一事件内的样本序号 |
| `0x9E3779B9` | int | — | constant | 黄金比例常数，防空种子 |
| `0x7FEB352D` / `0x846CA68B` | int | — | constant | avalanche 混合常数（lowbias32） |

**Output Range:** 0 to 4294967295，均匀覆盖（实测 10⁶ 次抽样 0 碰撞；2²⁰ 次高四位分布最大偏差 0.033 个百分点）。
**Example:** `hash32(7, LOOT, 42, 0) = 1002313092`；`hash32(7, LOOT, 42, 1) = 2346881634`；`hash32(7, LOOT, 42, 2) = 3617159194`。

**边界（镜片要求，逐个变量；除标注外其余字段为 0）:**

> **2026-12-28 修正。** `seed = 4294967295` 与 `subject = 4294967295` 两行原先都写着 `838040544`——那是 **AC5** 的值（`hash32(0xDEADBEEF, 1, 0xFFFFFFFF, 0)`），不是这两组输入的。按 F1 定义实算得 `4209281346` 与 `465945511`。「不退化」的判定（✅）未变，错的是数值。

| 输入 | 结果 | 可用？ |
|---|---|---|
| `seed = 0` | `1106484830`（`domain=subject=index=0`） | ✅ `0x9E3779B9` 保证非退化 |
| `seed = 4294967295` | `4209281346`（其余字段为 0，与首行同基准） | ✅ |
| `seed = -0` | 与 `0` 同值 | ⚠️ 见 Edge Cases：`-0` 必须被 `parse` 归一为 `0` |
| `seed < 0`（如 `-1`） | JS 的 `XOR` 先做 ToInt32 符号扩展 → **静默不同值** | ❌ **必须在入口拒绝**，见 F1a |
| `subject = 4294967295` | `465945511`（其余字段为 0，与首行同基准） | ✅ |
| `index` 翻转任意单比特 | 输出平均翻转 15.81 位（理想 16） | ✅ |

**F1a — 输入域校验。** 四个输入必须逐个通过 `isUint32`（`Number.isInteger(x) && x >= 0 && x <= 0xFFFFFFFF`），否则抛 `RangeError('rng-input-not-uint32')`；**`domain` 还必须属于 `RNG_DOMAIN` 闭集，否则抛 `RangeError('unknown-rng-domain')`**（R3 第 2 条——旧稿只查 `isUint32`，所以 `hash32(7, 4, …)` 会被静默接受，2026-12-30 修正，评审 R-1 / AC56）。**这不是防御性编程，是正确性要求**：JS 的 `XOR` 在遇到负数时先做 ToInt32（符号扩展），`hash32(-1, …)` 与 `hash32(4294967295, …)` 给出**不同**结果，而两者是同一个位模式。不拒绝就会出现「服务端算出 A、浏览器算出 B」。

> `Number.isInteger(-0)` 为 `true` 且 `-0 >= 0` 为 `true`，所以 `-0` 会通过 F1a。它的处理不在这里，在 `parse`（Edge Cases）——入口只保证「不是明显错的」，归一化是存档层的职责。

### F2 — `nextUint32` / `nextFloat`

The nextUint32 formula is defined as:

```
nextUint32(ctx) = hash32(ctx.seed, ctx.domain, ctx.subject, ctx.index)
```

The nextFloat formula is defined as:

```
nextFloat(ctx) = nextUint32(ctx) / 4294967296
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `ctx` | object | 四个 uint32，见 F1 | calculated | 四元组 |

**Output Range:** `nextUint32` → 0 … 4294967295；`nextFloat` → 0 … 0.9999999997671694（**严格小于 1**）。
**Example:** `nextFloat({seed:7, domain:1, subject:42, index:0}) = 0.23336920235306025`。

**边界:**

| 输入 | 结果 | 说明 |
|---|---|---|
| `nextUint32 = 0` | `nextFloat = 0` | 合法，调用方须能处理 0 |
| `nextUint32 = 4294967295` | `0.9999999997671694` | **永远到不了 1.0** |
| 任意 v | `v / 2^32 * 2^32 === v` | 实测 10 万次全部精确往返（分母是 2 的幂） |

> **为什么不用 `v / (2^32 − 1)`。** 那会让最大值映射到**恰好 1.0**，而 `[0,1)` 的调用方（如 `Math.floor(f * n)`）在 `f = 1.0` 时越界。除以 2³² 保证半开区间。

### F3 — `rangeDraw`

The rangeDraw formula is defined as:

```
rangeDraw(h, lo, hi) = lo + (h mod (hi − lo + 1))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | int | 0 … 4294967295 | calculated（`nextUint32`） | 随机值。**必须在本函数入口校验为 uint32**，否则抛 `RangeError('h-not-uint32')`——`-1 % 5 === -1` 在 JS 里成立，不校验会返回低于 `lo` 的值（2026-12-30 修正，评审 R-2 / AC57） |
| `lo` | int | −2³¹ … 2³²−1 | data file | 闭区间下界 |
| `hi` | int | −2³¹ … 2³²−1 | data file | 闭区间上界，`hi ≥ lo`。**旧稿把上界写成 2³¹−1，但 AC19 用 `hi = 0xFFFFFFFF = 4,294,967,295`——那是 2³²−1，超出旧声明**（2026-12-30 修正，评审 SD + QA）。两个端点都取整值域，`span = hi − lo + 1 ≤ 2³²` 与公式一致 |
| `span` | int | 1 … 2³² | calculated | `hi − lo + 1`。**旧稿从未把它列为变量**，但下方的偏量表与安全范围都以它为主键（2026-12-30 修正，评审 R-7） |

**Output Range:** `lo` to `hi`（含两端）。
**Example:** `rangeDraw(1002313092, 1, 4) = 1 + (1002313092 mod 4) = 1 + 0 = 1`。

**边界:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| `lo = hi` | 恒等于 `lo` | ✅ 合法（单元素） |
| `lo > hi` | **抛 `RangeError('range-empty')`** | ❌ 程序错误 |
| `lo = 0, hi = 4294967295` | `h` 原样返回（span = 2³²，`h mod 2^32 = h`） | ✅ |
| `lo = −10, hi = 10` | `−7`（实测 `h = 3`） | ✅ 允许负下界 |
| `span` 非 2 的幂 | 前 `2^32 mod span` 个桶相对过采 `1/floor(2^32/span)` | ⚠️ **有意识的接受**，见下 |

**取模偏的定量与决定:**

| `span` | 相对过采 | 本游戏是否出现 |
|---|---|---|
| 3（三种稀有度档） | **7.0×10⁻⁸ %** | 是 → 无影响 |
| 100（掉落条目） | 2.3×10⁻⁶ % | 是 → 无影响 |
| 10⁶ | 0.023 % | 否 |
| 10⁹ | 25 % | 否 |

**决定：接受取模偏，不加拒绝采样。** 理由：本系统的 `span` 都在 100 以内（掉落表条目、遭遇种类、宝箱数量），过采量级在 **10⁻⁷ 以下**（`span=3` 是最大的一个，7.0×10⁻⁸ %；`span≥100` 更小）。拒绝采样需要「样本不合格就换 `index` 重抽」，而这会让 `rangeDraw` 反过来推进 `index`，破坏 R2 中「同一事件内 `index` 由调用方决定」的规则，并使 `index → uint32` 的双射失效。**用 10⁻⁷ 的偏换掉一个结构保证，是坏交易。**

> **修正（2026-12-30，评审 B-4）：本条原写「10⁻⁸ 以下」，且 `span=3` 行写 `6.4×10⁻⁹ %`。两者都错了。** 实算 `1/floor(2³²/3) = 6.98×10⁻⁸ %`，是原值的 **10.9 倍**，所以「10⁻⁸ 以下」对 `span=3` 不成立。`span=100`（2.3×10⁻⁶ %）、`10⁶`（0.023 %）、`10⁹`（25 %）三行原本就是对的。结论（接受偏差）不变——量级仍是可忽略的——但被引用的那个数必须是对的。

> 这是显式记录的决定，不是疏漏。若将来出现 `span > 10⁵` 的用法，届时重新评估——那时的正确答案是在**该调用点**做拒绝采样，而不是改 `rangeDraw` 的语义。

### F4 — `weightedPick`

The weightedPick formula is defined as:

```
weightedPick(h, weights):
  if len(weights) == 0: throw RangeError('weights-empty')
  for i in 0 .. len(weights)-1:                 # 逐项校验先于求和
    if not (isInteger(weights[i]) and weights[i] >= 1): throw RangeError('weights-invalid')
  W = SUM(weights[i])
  if W > 0x7FFFFFFF: throw RangeError('weights-too-large')   # 2^31, 不是 2^32 — 见 F4a 第 2 条
  r = h mod W
  for i in 0 .. len(weights)-1:
    if r < weights[i]: return i
    r = r - weights[i]
  throw new Error('unreachable')                # 见 F4a 第 3 条
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | int | 0 … 4294967295 | calculated | 随机值。**入口须校验为 uint32**，否则抛 `RangeError('h-not-uint32')`——`weightedPick(-1, [1,4,3,1])` 会因 `r = -1 < 1` 静默返回下标 0（2026-12-30 修正，评审 R-2 / AC57） |
| `weights` | int[] | 每项 **≥ 1**，`W ≤ 2147483647`（2³¹−1） | data file | 各项权重 |

**Output Range:** 0 to `len(weights) − 1`，概率 `weights[i] / W`。
**Example:** 权重 `[1,4,3,1]`，`h = 1002313092` → `W = 9`，`r = 1002313092 mod 9 = 3`；`3 < 1`? 否，`r = 2`；`2 < 4`? 是 → **返回 1**。

**边界（镜片要求的三个值）:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| **单项** `[1]` | 恒返回 0（实测 `h = 0` 与 `h = 0xFFFFFFFF` 都是 0） | ✅ |
| **空数组** `[]` | **抛 `RangeError('weights-empty')`** | ✅ 具名拒绝 |
| **全零** `[0,0]` | **抛 `RangeError('weights-invalid')`**（不是 `weights-empty`） | ✅ 具名拒绝，见 F4a 第 1 条 |
| **最大权重** `[2^31, 2^31]` | `W = 2^32` 超限 → **抛 `weights-too-large`** | ✅ 具名拒绝 |
| **`W` 刚过 2³¹** `[2^31, 1]` | `W = 2³¹+1` 超新界限 → **抛 `weights-too-large`**（旧界会放行并产生 **2× 偏**，见 F4a 第 2 条 / AC55） | ✅ 具名拒绝 |
| **负权重** `[-4,10]` | **索引 0 静默不可达**（实测三个 `h` 全返回 1） | ❌ **必须拒绝**，见 F4a |
| **非整数权重** `[0.5,1.5]` | `h mod 2` 结果与意图不符（实测 `h=1` 返回 1，`h=0` 返回 0，看似正常但 `W` 是浮点和） | ❌ **必须拒绝**，见 F4a |
| **单零项** `[0,1]` | 索引 0 不可达，索引 1 恒选 | ❌ **拒绝**，理由见下 |

**F4a — 权重校验（三条），全部是具名拒绝而非静默修正：**

1. **先查空表，再逐项查值，最后查和。** 这个顺序是规范的一部分：`[]` → `weights-empty`；`[0,0]` → `weights-invalid`（不是 `weights-empty`）。两条规则同时可能命中时，**逐项校验优先**——空表是"没有可选项"，零权重是"表里有不合法的项"，两者的病因不同，混成一个错误码会让调用方改错地方。

   `weights` 长度 ≥ 1，且**每项是正整数**（`Number.isInteger(w) && w >= 1`），否则 `weights-invalid`。负权重让前面的项不可达（已实测）；非整数让取模语义失真（`0.1 × 10` 的浮点和是 `0.9999999999999999`）；**零项同样拒绝**——零本身语义清晰（不可达），但它唯一的实际用途是「临时关掉一个选项」，而运行时开关应该**换表**，不是在表里塞 0：塞 0 会改变 `W`，从而改变所有其它项的概率，这几乎从不是调用方想要的。
2. **`W ≤ 2³¹−1`（`0x7FFFFFFF`），否则 `weights-too-large`。**
   **旧稿的上界写成 `0xFFFFFFFF`（2³²−1），那会放行一段 2× 有偏的区间（2026-12-30 修正，评审 B-3）。** 实测：`W ∈ (2³¹, 2³²]` 时 `floor(2³²/W) = 1`，于是 `r < 2³²−W` 的那些下标拿到 `2/2³²` 的概率，其余拿到 `1/2³²`——**最大值是最小值的整 2 倍**。`W = 2³¹+1`、`W = 3×10⁹`、`W = 2³²−1` 三种取值都复算过，`max/min = 2.000×`。把上界压到 `2³¹−1` 后 `floor(2³²/W) ≥ 2`，偏差回落到 `1/floor(2³²/W) ≤ 50%` 的量级，且本游戏的 `W` 实际只有几百（掉落表条目数），实际偏差是 `10⁻⁷` 级。
   **旧文的论证也是错的**：它说「`W > 2^32` 时 `h mod W` 恒等于 `h`」——那是真的，但那个区间已被守卫拒绝，**守卫真正放行的是它没讨论的 `(2³¹, 2³²]`**。AC28 只测了 `W = 2³²`（恰好被拒的那个无害值），没有一条 AC 覆盖这个区间；已补 AC55。
3. 循环末尾的 `throw new Error('unreachable')` **不可达**——它是给编译器看的穷尽分支，且**故意用裸 `Error` 而非 `RangeError`**：若它被执行，说明上面的校验被绕过，那是实现 bug 不是输入错误，错误类型必须能让调用方区分。

### F5 — `allocEvent`

The allocEvent formula is defined as:

```
allocEvent(cursor) = { eventId: cursor, nextCursor: cursor + 1 }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `cursor` | int | 0 … 4294967295 | data file（`rng` 片的 `cursor`） | 下一个可用事件序号 |

**Output Range:** `eventId` 0 … 4294967295；`nextCursor` 1 … 4294967295。
**Example:** `cursor = 0` → `{eventId: 0, nextCursor: 1}`。
**边界:** `cursor = 0xFFFFFFFF` → **抛 `RangeError('rng-cursor-exhausted')`，`cursor` 不变**（不是回绕到 0）。

### F6 — 分布质量（验收依据）

| 检验 | 实测值 | 理想值 | 判定 |
|---|---|---|---|
| 高四位分布（2²⁰ 抽样） | 最大偏差 0.033 pp | 0 | ✅ |
| 单比特翻转 `seed`（32 位 × 500 subject） | 均值 15.98 | 16 | ✅ |
| 单比特翻转 `index` | 均值 16.01 | 16 | ✅ |
| `domain` 1 vs 2 逐 subject 差 | 均值 16.00 | 16 | ✅ |
| 10⁶ 次抽样碰撞 | 0 | ≈ 116（生日界） | ✅ |
| 固定 `(seed,domain,subject)` 的 `index` 双射（30 万） | 0 重复 | 0 | ✅ |
| `weightedPick([1,4,3,1])` 20 万样本 | 10.95/44.63/33.22/11.20 % | 11.11/44.44/33.33/11.11 | ✅ |

> **三种哈希构造的对比。** 测了 A（顺序 mix）、B（先乘再加常数）、C（A + 末段加常数）。三者均值都在 15.98–16.03，无实质差异。选 A 因为最短且实现歧义最少。**单次抽样可能给出 11 位这样的低值——那是噪声，不是缺陷**；判定只看大样本均值。

## Edge Cases

### E1 — 事件序号分配顺序

**如果同一逻辑 tick 内多个事件申请序号**：顺序由系统 18 的固定链 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` 决定，**且只由它决定**。

**不得按 `itemId`、`baseId` 或任何数据结构遍历顺序排序。** 理由：`bag` 数组的遍历顺序、`Object.keys` 的顺序、`Map` 的插入顺序都不是稳定的跨引擎保证。按 id 排序看似更"确定"，实际引入了第二个排序依据，而两个依据冲突时没有任何仲裁规则。

> 这是本系统对系统 18 的**硬要求**：那条链写在索引第 37 行，本系统依赖它，但**不拥有它**。链一改，所有既有存档的掉落都会变——这是唯一一处「改一行代码静默改掉全世界」的地方。

### E2 — `tickHz` 不匹配

**如果执行器的逻辑推进频率与存档记录的 `tickHz` 不同**：**拒绝重放**，抛 `RangeError('tick-hz-mismatch')`，并回报 `{stored, current}` 两个值。

**不得**「尽力重放」或「四舍五入到最接近的频率」。理由：频率不同意味着**事件数量**不同，而域分隔只保证「同一事件同一值」，不保证「事件集合相同」。一个 1 Hz 的执行器重放 60 Hz 的存档，会漏掉 59/60 的事件——结果不是"稍微不同"，是**另一段历史**。

> **`tickHz` 存在存档哪一层**：不在 `rng` 片里，在信封的 `meta`（与 `savedAt`、`gameBuild` 同级）。理由：它不是本系统的数据，是**执行环境**的描述，而本系统不拥有执行环境。索引 C-4 的 `rng` 行只有 `cursor`，这一点不改。

### E3 — `rng` 片向未来版本

**如果存档的 `rng` 片 version 高于代码注册的 version**：走信封既有的 `slice-future-version`，**整体拒绝**，不迁移、不降级、不清空。

**如果 `rng` 片 version 低于注册 version**：走片迁移链。**MVP 只有 version 1，没有迁移。**

> **本系统的额外要求**：将来若发生 `rng` 片迁移（例如 `cursor` 改名或语义变化），迁移**必须保持 `cursor` 数值不变**。把「事件序号」改成「抽样次数」不是迁移，是换算法——那会让所有既有存档的掉落全变。真正的语义变更只能通过**新增片**（`rng2`）并双写实现，不能靠迁移改字段含义。

### E4 — 序号重用 / 回滚

**如果同一个 `eventId` 被用两次**（服务端回滚、重试、双重提交、两份存档 fork 后合并）：本系统**不检测、不阻止、也不报错**。

理由：`hash32` 是纯函数，同一个 `(seed, domain, eventId, index)` 永远给同一个值。两个事件用了同一个 `eventId` 会得到**完全相同的随机数**——对于掉落这意味着两件完全一样的装备。这不是本系统的缺陷，是**调用方违反了 R2「序号永不重用」**。

**本系统明确不提供的能力**：
- 不检测重复（没有「已用序号集合」，那会是无界状态，毁掉 O(1) 存档）
- 不提供幂等性（不存 `prevCursor` 或 `appliedTick`）
- 不回滚 `cursor`

> **幂等性归系统 20/32。** 服务端要知道「这个请求是否已处理」，需要的是请求序号或服务端时间戳，不是一个单调递增的事件计数器。把幂等性压在 `cursor` 上会得出错误结论：`cursor` 相同只说明**下一个事件序号相同**，不说明**当前状态相同**。

### E5 — 两个存档共享同一个 `seed`

**如果两个存档有相同的 `seed` 且都在 `cursor` 从 0 开始时运行**：它们的前 N 个事件**逐位相同**。

**这是定义，不是漏洞。** `seed` 就是「这个世界是哪一个」的身份。同一 `seed` 的两个存档是同一个世界在分叉前的两段相同历史。

**玩家能观察到的后果**：重开新档、输入旧 `seed`，会看到一模一样的掉落序列。MVP 不做任何掩盖（不自动加盐、不生成随机 seed）——自动加盐会让「输入 seed 复现」这个调试能力失效，而调试能力是 C-3 验收的前提。

> 若要「不同玩家不同世界」，做法是**不同 `seed`**，不是「同 seed 加隐藏偏移」。后者会让 seed 的含义变成"世界的近似标识"，而系统 20 的导出功能依赖它精确。

**试 `seed` 的破口不在本系统，但本系统让它可见。** 既然「输入旧 `seed` 会看到一模一样的序列」，一个玩家会自然推出「试 100 个 seed 找个好开局」。这不是本系统能禁止的——不加盐、不改哈希，也不该禁止，因为那会毁掉 E5 的复现能力（C-3 验收的前提）。

真正的防线在别处，且只能在那里：**重掷 seed 的收益上限必须为零。** 具体由两条已定的规则保证——

- 系统 4 的 `level_cap = 20 + 10 × bandIndex`：开局再好也推不过当前 band 的天花板；
- 掉落按 `lootBand` 锁在同一 band 内（系统 4 §R2）：不会有「某个 seed 直接掉出超越层数的装备」。

**因此这条是义务而不是缺陷**：系统 4 的这两条规则**不得**被放宽，否则 Pillar 6 会被随机性而非挂机突破。本系统在此登记该依赖，不承担实现。

### E6 — `-0`

**如果 `cursor` 或任何哈希输入是 `-0`**：
- `JSON.stringify(-0)` → `"0"`，读回是 `+0`。**存档边界上 `-0` 自动消失。**
- `structuredClone(-0)` → `-0`，**内存中保留**。
- `hash32(-0, …) === hash32(0, …)`，因为 `XOR` 先做 ToInt32，`-0` 变成 `0`。

**结论**：`-0` 对随机结果**无影响**，但会让信封的往返断言（`JSON.parse(JSON.stringify(slices)) toStrictEqual slices`）**失败**，因为 `toStrictEqual` 区分 `-0` 与 `+0`。实测：`JSON.stringify({cursor:-0})` 得 `{"cursor":0}`，`structuredClone({cursor:-0}).cursor` 仍是 `-0`。

**处理**：`rng` 片的 `parse` 必须把 `-0` 归一为 `0`。**这不是本系统的特殊规则**，是信封 C-5 三条断言的直接推论——任何片只要可能拿到 `-0` 都必须归一。写在 `parse` 里而不是入口，因为入口（F1a）无法区分 `-0`（`Number.isInteger(-0) && -0 >= 0` 都为真）。

> **为什么不在 `hash32` 里加 `| 0` 做归一。** 因为那会**同时**把 `2^32` 归成 `0`，而 `2^32` 是一个明确越界的输入（应被 F1a 拒绝），不是一个应被接受的同义值。实测 `(4294967296) >>> 0` 得 `0`。把「归一 `-0`」和「吞掉越界」混在同一个操作里，等于用静默修正换掉一个真实错误。

### E7 — `cursor` 接近耗尽

**如果 `cursor = 0xFFFFFFFE`**：还能分配**一个**事件（`eventId = 0xFFFFFFFE`，`nextCursor = 0xFFFFFFFF`）。

**如果 `cursor = 0xFFFFFFFF`**：**拒绝**，抛 `rng-cursor-exhausted`，存档不变。

**为什么不回绕**：回绕到 0 会让整个世界的事件序号重新开始，而**玩家不会看到任何错误**——掉落会突然变成开局的掉落，看起来像"运气变差了"。具名拒绝至少让系统 20 有机会说"这个世界太老了，请开新档"。

> 量化一下有多远：服务端每秒分配 100 个事件，需要 **497 天**耗尽；每秒 10 个，需要 **13.6 年**。所以这不是紧迫问题，但它必须是**具名错误而不是静默行为**——因为它的失效方式太像正常游戏。

### E8 — 浮点数不得进入 `rng` 片

**如果 `cursor` 是浮点**（如 `1.5` 或 `1e-7`）：`parse` 拒绝为 `slice-malformed`。

**理由**：`slice-malformed` 是信封已有的错误码，本系统不新增。但必须显式写在 `rng` 片的 `parse` 规格里，因为 `{cursor: 1.5}` 在 JS 里完全"看起来像个数"，而 `allocEvent` 拿到它之后会产出 `eventId = 1.5`，再传给 `hash32`，被 F1a 拒绝——**错误出现在离病因很远的地方**，诊断成本高。

**另需拒绝的相邻输入**：`NaN`、`Infinity`、`2^32` 及以上的整数、字符串 `"5"`、`null`。全部归 `slice-malformed`。

## Dependencies

**上游：无。** 本系统零依赖。仓库实测（剔除注释后）：`src/game/rules.ts` 零 import，无 `Math.random`、无 `Date.now`、无 DOM 引用。

**下游：6 个 MVP 系统**（全部为**硬依赖**——没有本系统它们无法可复现地产生随机数）。

| 系统 | 方向 | 性质 | 接口 | 双向一致？ |
|---|---|---|---|---|
| **3** item-and-affix-model | 3 ← 2 | 硬（由 9 代持） | 系统 3 §Dependencies 第 481 行已写「`2 counter-rng` · 硬（由 9 代持）· 一个可复现的 uint32 整数源」 | ✅ 一致 |
| **9** loot-and-auto-pickup | 9 ← 2 | 硬 | 索引第 53 行已列 | ✅ 一致 |
| **10** auto-explore-and-encounters | 10 ← 2 | 硬 | 索引第 54 行已列 | ✅ 一致 |
| **11** chest-system | 11 ← 2 | 硬 | 索引第 55 行已列 | ✅ 一致 |
| **18** offline-simulation | 18 ← 2 | 硬 | 索引第 62 行已列 | ✅ 一致 |
| **20** save-persistence | 20 ← 2 | 硬 | 索引第 64 行已列 | ✅ 一致 |

**双向检查结果**：六个下游全部在索引的「Depends on」列中列出了本系统，无需修正。系统 3 与信封的 GDD 也各自在自己的 Dependencies 节列出了本系统（系统 3 第 481 行、信封第 114 行）。

**软依赖（本系统依赖别人，但可降级运行）**：无。

**本系统被依赖但**不拥有**的两个契约**：

| 契约 | 拥有者 | 本系统如何使用它 | 若它变了 |
|---|---|---|---|
| 推进链 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` | 系统 18（索引第 37 行） | 决定同一 tick 内事件序号的分配顺序（E1） | **所有既有存档的掉落全变**。这是唯一一处「改一行代码静默改掉全世界」 |
| `rng` 片键与 `cursor` 字段名 | 系统 1 信封（`SLICE_KEYS`） | 本系统是它的唯一写者 | 片键改名走信封的声明式迁移；语义变更不能走迁移（E3） |

**本系统反向施加给下游的约束**（下游必须遵守，本系统无法强制）：

1. **系统 9/10/11** 必须通过 `allocEvent` 取序号，**不得**自己维护计数器或复用序号（E4）。
2. **系统 18** 必须在分配的每个 tick 上推进 `cursor` 时不重排序（E1）。
3. **系统 20** 必须在存档 `meta` 里记 `tickHz`，并在读档时比对（E2）。
4. **系统 3** 必须用 `makeRng` 而非 `nextUint32` 做词条推导（R5）——`deriveAffixes` 需要的是**流**，不是点。

## Tuning Knobs

**本系统没有游戏性调参旋钮。** 随机源的正确性不随难度调整，调它只会让存档失效。

但有两个值**看起来像旋钮，实际不是**，必须写明它们的真实属性：

| 值 | 属性 | 为什么不是旋钮 | 谁能改 |
|---|---|---|---|
| `RNG_DOMAIN` 表（4 个域号） | **构建期常量** | 改它会让所有既有存档的掉落全变。它不是「调随机性」，是「换世界」 | 只能在新版本发布时改，并同步升 `rng` 片 version |
| avalanche 常数 `0x7FEB352D` / `0x846CA68B` / `0x9E3779B9` | **算法常量** | 同上。换常数 = 换哈希 = 所有存档的随机流重排 | 永不。若必须换（发现分布缺陷），那是重大版本，需存档迁移策略 |

**真正的旋钮在下游**（本系统故意不碰）：

| 旋钮 | 拥有者 | 说明 |
|---|---|---|
| 掉落表权重 | 系统 9 | 通过 `weightedPick(h, weights)` 的 `weights` 传入 |
| 遭遇权重 | 系统 10 | 同上 |
| 宝箱开出数范围 | 系统 11 | 通过 `rangeDraw(h, lo, hi)` 的 `lo`/`hi` 传入 |
| `seed` | 系统 20（新开档时） | 存档身份，不是难度参数 |

> **为什么本系统刻意不暴露「随机性强度」这类旋钮。** 「让运气更重要/更不重要」的正确做法是改**权重分布**（下游拥有），不是改随机源。把随机源参数化会造出一个玩家看不见、设计师也说不清效果的旋钮，而它的失效方式是"某些存档的掉落开始重复"。

**安全范围**（对下游传参的约束，见 F3/F4）：

| 参数 | 安全范围 | 越界的后果 |
|---|---|---|
| `rangeDraw` 的 `span = hi−lo+1` | 1 … 10⁵ | 超过 10⁵ 取模偏 > 0.02%，需在该调用点改拒绝采样 |
| `weightedPick` 的每项权重 | 1 … 2³¹−1，且和 `W ≤ 2³¹−1` | 0 或负 → 抛错；和为 0 → 抛错；和 > 2³¹−1 → `weights-too-large`（**旧界是 2³²，会放行 2× 有偏区间**，见 F4a 第 2 条） |
| 权重表长度 | 1 … 数百 | 无硬上限，但 `W` 必须 ≤ 2³²−1 |

## Visual/Audio Requirements

**本系统没有直接的视觉或听觉输出。** 它不渲染、不发声、不产生粒子。玩家能看到的每一个像素都由下游系统（9 掉落、11 宝箱、23–25 表现层）负责。

但本系统**决定了下游表现的一个属性**，art bible 已有对应规则：

| 本系统的输出 | 下游表现 | art bible 规则 | 引用 |
|---|---|---|---|
| `rangeDraw(h, 0, 3)` 选出的稀有度 | 物品掉落时的稀有度光池 | **颜色只做边框与光晕，永不做文字色**；面板用倒角、地面用光池物理，两套并行不共用 | §4.3「稀有度语义」 |
| `weightedPick` 选出的遭遇种类 | 怪物从提灯边缘进出 | 受击反馈用提灯琥珀的**两帧色相偏移**，绝不用闪白 | §2.3「状态 2 · 遭遇」 |
| `rangeDraw` 选出的宝箱开出数 | 开箱动画的循环次数 | 无对应规则 → **需 art-director 补**（见 Open Questions） |

> **§4.3 已明确指出「亮度是排序线索，不是辨识线索」**：相邻稀有度档亮度比只有 1.22–1.33:1，传奇与史诗仅差 1.22:1，在色盲或劣质屏上几乎不可分。本系统选出的稀有度**不能**依赖颜色承载信息——这不是本系统的约束，是下游必须遵守的。本系统在此只做**记录与指向**，不重新定义。

**声音**：无。本系统不产生声音事件。稀有度揭示音、宝箱开启音归 sound-designer，触发点在系统 9/11。

**这项节约是真实的**：本系统是 22 个 MVP 系统里少数**零表现层**的系统，不占 draw call、不占音频通道、不占 UI 布局预算。

> `art-director` 镜片在此节的结论：无新增美术要求。唯一发现是「宝箱开出数没有对应的视觉承载规则」——那是系统 11 的欠账，不是本系统的，已记入 Open Questions。

## Game Feel

**不适用。** `Category: Core`，本系统没有玩家可操作的界面，因此没有响应性、重量或打击感的设计目标。

`/design-system` 的规则是 Game Feel 仅对 `Gameplay` 与 `UI` 类别强制；`Core` 可选。本节写成"不适用"而不是留占位符，理由是**明确记录这个判断**：读者看到空占位符会以为忘了写，看到"不适用 + 理由"才知道是判断过的。

本系统唯一与"手感"间接相关的属性是 `nextFloat` 严格小于 1.0（F2）——若某天有代码把 `nextFloat` 当百分比传给动画进度，`1.0` 会让进度条溢出。那是防御性细节，不是手感设计。

## UI Requirements

**不适用。** 本系统没有任何 UI。

| 问题 | 答案 |
|---|---|
| 有没有面板、按钮、HUD 元素？ | 没有 |
| 玩家能看到 `cursor` 吗？ | 不能 |
| 玩家能设 `seed` 吗？ | **能，但不在本系统**——由系统 20 的新开档流程与导出/导入功能负责 |
| 有没有调试面板显示随机状态？ | **应当有，归系统 22**（调试与作弊）。本系统只需保证它的字段可读 |

> **一个真实的 UI 依赖要注意**：玩家的「输入 seed 复现」能力（E5）依赖系统 20 把 `seed` 暴露在导出文件里。本系统保证 `seed` 精确决定一切，但**不保证玩家看得见它**——那是系统 20 的 UI。若系统 20 将来把它藏起来，本系统的可调试性会静默退化，而这里的功能一个都没少。因此这一条必须是**系统 20 的义务**，写进 Cross-References。

## Cross-References

本系统引用了其他 GDD 的机制或值，因此本节必需。

### 本系统对既有文档提出的三处契约改动（**未获批准，需在 Phase 5 处理**）

| # | 文档 | 现文 | 改为 | 理由 | 谁批准 |
|---|---|---|---|---|---|
| **X1** | `systems-index.md` 第 219 行（契约 C-1） | `resolveBoss(build, bossDef, rng) → outcome` | `resolveBoss(build, bossDef) → outcome` | 签名里留一个永远不能用的参数，等于靠约定而非类型系统强制 C-1。改为不出现后，"墙与随机无关"由编译器保证（本系统 R6） | **⚠ 待批，但已事实上落地一半**：索引第 138 行（系统 15 行）与 `boss-build-check.md:100` 都已是 2 参，只有第 219 行还是 3 参。见下方 X1 注 |
| **X2** | `game-concept.md` 第 380 行 | 「`rngCursor`，**每次抽样推进**」 | 「`rngCursor`，**每次事件推进**」 | 「每次抽样推进」会让一次多抽/少抽/重试全体错位。实测同一装备的 `affixSeed` 从 `2266099036` 变成 `1508321999`（本系统 R2） | 待批 |
| **X3** | `systems-index.md` 第 37 行 + `state-envelope-and-migrations.md` `meta` 规格 | **✅ 已落地（2026-12-25，N-2）**：信封 `meta` 已从 `{savedAt, gameBuild}` 扩到五字段，含 `tickHz` 与 `seed` | 推进链**不改**；`meta` 现有 `tickHz: int` 与 `seed: uint32` | 服务端自定推进粒度（2026-12-01 裁决），但重放必须能验证频率一致。`tickHz` 属执行环境描述，不属 `rng` 片（本系统 E2） | ✅ 已闭合 |

> **X2 的措辞要小心**：不能只说「改成事件推进」就完事——概念文档同一段还写着「seeded from `hash(baseSeed, cursor)`」，那是**两输入**哈希，而本系统是**四输入** `hash(seed, domain, subject, index)`。所以 X2 实际是两处：`rngCursor` 的语义 + 哈希签名。**建议整段重写而不是替换短语**，否则改完仍然自相矛盾。

> **⚠ X1 的矛盾是**文档内部**的，不是与本系统的**（2026-12-30 记录，评审 B-6）。`systems-index.md` 对同一份契约给了两种签名：第 219 行写 `resolveBoss(build, bossDef, rng)`，第 138 行写 `resolveBoss(build, bossDef)`；系统 15 的 GDD（`boss-build-check.md:100`）已按 2 参实现，并在 `:103` 断言 `resolveBoss.length === 2`。**所以 X1 不是「本系统请求一个改动」，而是「索引自相矛盾，且下游已经按新说法写了」。** 在用户裁定前，本系统不做任何编辑：AC51 标记为「X1 批准前不可测」，而不是伪造成已通过。两条出路——(a) 批准 X1，把索引第 219 行改成 2 参（那 15 就是对的）；(b) 不批准，那 15 的 2 参签名与它的 `length === 2` 断言必须先回退。**这是一个需要用户裁定的契约问题，不是文档笔误。**

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 | 本系统如何使用 |
|---|---|---|---|
| `systems-index.md` | 第 37 行 | 推进链 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` | E1：事件序号的唯一排序依据。**本系统不拥有它** |
| `systems-index.md` | 第 253 行 | C-4 表：`rng` 片 → 字段 `cursor` | R2：本系统是 `rng` 片的唯一写者 |
| `state-envelope-and-migrations.md` | §R4 + C-4 表 | `SLICE_KEYS` 闭集；`rng` 片只有 `cursor` | R3 的域号闭集与它同构；本系统据此确定片内容只有 `cursor` |
| `state-envelope-and-migrations.md` | C-5 | 三条往返断言，其中 `toStrictEqual` 区分 `-0` | E6：`-0` 必须在 `parse` 归一，否则断言失败 |
| `state-envelope-and-migrations.md` | C-5 / `meta` | **✅ 已闭合**：`meta = {savedAt, gameBuild, tickHz, seed, affixAlgoVersion}` | X3 已落地 |
| `item-and-affix-model.md` | 第 93、298 行 | `deriveAffixes` 内部构造一次性种子 PRNG，绝不读 `rngCursor` | R5：`makeRng` 保留为并列兵种，不是待删的旧接口 |
| `item-and-affix-model.md` | 第 147 行 | `affixSeed` 必须是 uint32，且 `makeRng` 必须原样接受 `0xFFFFFFFF` | F1a / R5：`makeRng` 的 `seed \| 0` 接受任意 uint32，与 `hash32` 的 uint32 域一致 |
| `item-and-affix-model.md` | 第 481 行 | 「`2 counter-rng` · 硬（由 9 代持）」 | Dependencies：双向一致已确认 |
| `art/art-bible.md` | §4.3 | 「亮度是排序线索，不是辨识线索」；颜色只做边框与光晕 | Visual/Audio：稀有度不得靠颜色承载信息 |
| `art/art-bible.md` | §2.3 状态 2 | 受击反馈用提灯琥珀两帧色相偏移，绝不用闪白 | Visual/Audio：遭遇表现约束 |
| `game-concept.md` | Pillar 6（第 209 行） | 「等更久必须无效，否则天花板是回归频率的函数」 | Player Fantasy：本系统是该支柱在随机维度的执行器 |
| `game-concept.md` | 第 382 行 | 「计数器式 RNG 不能跨 tick 率复现」 | E2：`tickHz` 显式拒绝是该问题的答案 |
| `game-concept.md` | 第 368 行 | 离线函数必须是 `(savedState, elapsedSeconds, rngCursor)` 的纯函数 | Overview 第 2 条；E2 |

### 反向前提：本系统施加给系统 20 的义务

| 义务 | 理由 | 若未履行的后果 |
|---|---|---|
| 导出文件必须包含 `seed` | E5 的「输入 seed 复现」依赖它 | 本系统功能完好，但可调试性静默消失 |
| `meta` 必须含 `tickHz` | E2 的重放校验依赖它 | 跨频率重放给出"看着对"的错误结果 |
| `parse` 必须把 `-0` 归一为 `0` | 信封 C-5 的 `toStrictEqual` | 往返断言失败，存档被判损坏 |

### 版本与状态

| 项 | 值 |
|---|---|
| 本系统 GDD 版本 | 1（初稿，2026-12-01） |
| `rng` 片 version | 1（MVP 只有 1，无迁移） |
| 待处理契约改动 | X1、X2、X3（Phase 5） |
| 本文档尚未独立审阅 | 是——按 `.claude/docs/automation-modes.md`，设计者不得在自己的会话内提供 `/design-review` |

## Acceptance Criteria

每个条目都可被 QA 独立验证：给定输入，断言输出。**没有任何一条要求"看起来对"。**

### A 组 — 哈希正确性（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `hash32(7, 1, 42, 0) === 1002313092` | 单元测试，字面量断言 |
| **AC2** | `hash32(7, 1, 42, 1) === 2346881634` | 单元测试 |
| **AC3** | `hash32(7, 1, 42, 2) === 3617159194` | 单元测试 |
| **AC4** | `hash32(0, 0, 0, 0) === 1106484830` | 单元测试；断言种子 0 不退化 |
| **AC5** | `hash32(0xDEADBEEF, 1, 0xFFFFFFFF, 0) === 838040544` | 单元测试；断言 uint32 上界 |
| **AC6** | 同一四元组调用两次，返回值 `===` | 纯函数性 |
| **AC7** | 对 `seed` 的 32 个单比特位置逐一翻转（每位置固定 500 个 subject），**每个位置的均值**单独落在 [15.7, 16.3]，无任何一个位置低于 14.5 | 统计测试。**旧容差 [15,17] 太松：实测「有一个 bit 完全失效」均值为 15.485，仍会通过**（2026-12-30 修正，QA 评审）。同时把 F1 边界表里的 15.81 与 F6 的 15.98/16.01 统一说明为不同抽样，避免读者以为矛盾 |
| **AC8** | 固定 `(seed=7, domain=1, subject=42)`，`index` 取 **0…299999 逐一枚举**，300000 个输出**无重复** | 双射性。2³² 上 30 万抽样按生日界应出现约 10.5 次碰撞，所以「0 次」是真结果，不是重言式 |
| **AC9** | `hash32(-1, 0, 0, 0)` 抛 `RangeError('rng-input-not-uint32')` | F1a；**不得**静默当成 `0xFFFFFFFF` |
| **AC10** | `hash32(4294967296, 0, 0, 0)` 抛 `RangeError('rng-input-not-uint32')` | F1a；`2^32` 越界 |
| **AC11** | `hash32(1.5, 0, 0, 0)` 抛 `RangeError('rng-input-not-uint32')` | F1a |
| **AC12** | 四个输入的任意一个是 `NaN` 或 `Infinity`，抛 `RangeError` | F1a |

### B 组 — 输出视图（F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC13** | `nextFloat({seed:7,domain:1,subject:42,index:0}) === 0.23336920235306025` | 字面量断言 |
| **AC14** | 对 `index = 0…99999`（枚举**写死**，`seed=7,domain=1,subject=42`），`nextFloat` 全部 ⊆ [0, 1) 且**无一个 === 1** | 半开区间。**旧稿未写枚举方式**，测试者无法复现同一批样本（2026-12-30 修正，QA 评审） |
| **AC15** | `nextUint32 === 0xFFFFFFFF` 时 `nextFloat === 0.9999999997671694` | 上界。**这条覆盖了 AC14/AC16 的实质**——对 `v < 2³²` 的整数，`v/2³² < 1` 与 `v/2³²*2³² === v` 都是 IEEE-754 的恒等式，单独成 AC 没有回归能力 |
| **AC16** | 对 `index = 0…99999`（同上枚举），`nextFloat` 由 `nextUint32` 除得且 `nextFloat * 2^32 === nextUint32` 精确成立 | 精确往返。**枚举已写死**；并说明它只在分母是 2 的幂时成立，不是一般浮点性质 |

### C 组 — 取值操作（F3、F4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC17** | `rangeDraw(1002313092, 1, 4) === 1` | 字面量 |
| **AC18** | `rangeDraw(h, 5, 5) === 5`，对任意 `h` | 单元素区间 |
| **AC19** | `rangeDraw(0, 0, 0xFFFFFFFF) === 0` | 满域（`span = 2³²`）。**注意这与 Tuning Knobs 的「安全范围 span 1…10⁵」不同层**：安全范围是**给下游的调用建议**，`rangeDraw` 本身在 `span = 2³²` 时仍按公式返回（`h mod 2³² = h`）。两处不矛盾，但旧稿没说明区别（2026-12-30 记录，QA 评审） |
| **AC19a** | `rangeDraw(3, -10, 10) === -7` | 负下界。F3 边界表写了 `−7`，但旧稿没有任何 AC 断言它（2026-12-30 补，评审 R-2） |
| **AC20** | `rangeDraw(h, 10, 5)` 抛 `RangeError('range-empty')` | `lo > hi` |
| **AC21** | `weightedPick(1002313092, [1,4,3,1]) === 1` | 字面量；`W=9, r=3` |
| **AC22** | 权重 `[1,4,3,1]`，对 `h = hash32(7, 1, i, 0)`（`i = 0…199999` **枚举写死**）20 万样本，各索引占比与 `11.11/44.44/33.33/11.11` 相差 < **0.4** pp | 分布。**旧的「20 万样本」没写 `h` 怎么来，且 1.0 pp 在 n=200k 下约 14σ，太松；0.4 pp 约 5σ**（2026-12-30 修正，QA 评审） |
| **AC23** | `weightedPick(h, [])` 抛 `RangeError('weights-empty')` | 空表 |
| **AC24** | `weightedPick(h, [0,0])` 抛 `RangeError('weights-invalid')`——**不是** `weights-empty` | 全零；F4a 第 1 条的校验顺序 |
| **AC25** | `weightedPick(h, [0,1])` 抛 `RangeError('weights-invalid')` | 零项拒绝（F4a） |
| **AC26** | `weightedPick(h, [-4,10])` 抛 `RangeError('weights-invalid')` | 负权重；**不得**静默让索引 0 不可达 |
| **AC27** | `weightedPick(h, [0.5,1.5])` 抛 `RangeError('weights-invalid')` | 非整数 |
| **AC28** | `weightedPick(h, [2**31, 2**31])` 抛 `RangeError('weights-too-large')` | `W > 2^32−1` |
| **AC29** | `weightedPick(h, [1]) === 0`，对 `h=0` 与 `h=0xFFFFFFFF` | 单项 |

### D 组 — 事件序号（F5、R2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC30** | `allocEvent(0)` 返回 `{eventId: 0, nextCursor: 1}` | 字面量 |
| **AC31** | `allocEvent(0xFFFFFFFE)` 返回 `{eventId: 0xFFFFFFFE, nextCursor: 0xFFFFFFFF}` | 边界 |
| **AC32** | `allocEvent(0xFFFFFFFF)` 抛 `RangeError('rng-cursor-exhausted')`，**且返回值未被产生**（纯函数：标量入参无法被修改，「不修改 cursor」是重言式，故改为断言「不返回 `nextCursor`」） | 边界；不得回绕（2026-12-30 修正，QA 评审：旧表述是重言式） |
| **AC33** | 循环 300 次取 `{eventId, nextCursor}` 并**把 `nextCursor` 写回**，300 个 `eventId` 严格递增且**无重复** | 永不重用。**必须写明「写回」**——F5 是纯函数，不写回则每次调用入参都是 0（2026-12-30 修正，QA 评审） |
| **AC34** | 调 `nextUint32` 100 次，**不调用 `allocEvent`**；随后 `allocEvent(cursor)` 返回的 `eventId` 仍是原 `cursor` | R2：纯函数不推进。**`nextUint32` 根本收不到 `cursor`（它的入参是 `{seed,domain,subject,index}`）**，所以旧表述「`rng.cursor` 不变」无法表达（2026-12-30 修正，QA 评审） |
| **AC35** | 同一事件内 `index` 取 0…4 得 5 个互不相同的 `nextUint32` 值 | R2 第 4 条。同样不涉及 `cursor` |

### E 组 — 顺序无关性（R1、E1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC36** | 事件序列 `[A, B, C]` 与 `[C, A, B]` 求值，**每个事件得到的 uint32 相同** | 交换律；`hash32` 无隐藏状态 |
| **AC37** | 若 B 被跳过、只跑 `[A, C]`，A 与 C 的值与 `[A, B, C]` 中**完全相同** | 跳过一个事件不影响其他事件 |
| **AC38** | 同一事件多抽一次（`index` 0…2 而不是 0…1），下一个事件的 `index` 0 值**不变** | 对照 E7 的错误模型 |

### F 组 — 存档往返（R2、E6、E8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC39** | `structuredClone({cursor: 12345})` 与 `JSON.parse(JSON.stringify(...))` 都得到 `{cursor: 12345}` | 信封 C-5 前两条 |
| **AC40** | `parse({cursor: -0})` 返回 `{cursor: 0}` 且 `Object.is(result.cursor, -0) === false` | E6；信封 C-5 第三条 |
| **AC41** | `parse({cursor: 1.5})` 返回 `slice-malformed` | E8 |
| **AC42** | `parse({cursor: NaN})`、`parse({cursor: Infinity})`、`parse({cursor: "5"})`、`parse({cursor: null})` 全部返回 `slice-malformed` | E8 相邻输入 |
| **AC43** | `parse({cursor: 4294967296})` 返回 `slice-malformed` | E8 上界 |
| **AC44** | `parse({cursor: 0})` 与 `parse({cursor: 0xFFFFFFFF})` 均成功 | 合法边界。**注意 `0xFFFFFFFF` 是一个「可读入但无法再分配」的终态存档**：`parse` 必须接受它（它是合法状态），但下一次 `allocEvent` 会抛 `rng-cursor-exhausted`（E7）。**这个终态的调用方行为没有规定**——归系统 20，见 OQ6（2026-12-30 记录，评审 R-4） |

### G 组 — 部署与重放（E2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC45** | 存档 `meta.tickHz = 60`，执行器 `tickHz = 1` → 重放抛 `RangeError('tick-hz-mismatch')` 并回报 `{stored: 60, current: 1}` | E2。**旧稿用 `stored = 10`，那个值过不了系统 1 的阶段 1 校验**（`tickHz ∈ {1,30,60}`），根本到不了 E2 的比较——见 AC45a |
| **AC46** | 存档 `meta.tickHz = 1`，执行器 `tickHz = 1` → 重放成功 | 一致时放行。**两个值都必须是 MVP 实际写的 `1`**（架构裁定 2026-12-29，`state-envelope-and-migrations.md:87`） |
| **AC45a** | 直接构造 `meta = {..., tickHz: 10}` 并交给 `codec.encode` → 返回 `{ok:false, reason:'invalid-meta'}`（**不是** E2 的 `tick-hz-mismatch`） | **这条把两个错误分开**：`10` 是信封阶段的非法元数据（`state-envelope-and-migrations.md:155`、`codec.ts:82`），不是重放阶段的不匹配。旧稿的 AC45/AC46 用了 `10`，等于让 E2 永远测不到（2026-12-30 修正，评审 B-5） |
| **AC47** | 存档缺少 `meta.tickHz` → **信封阶段**拒绝为 `malformed-envelope`（不是重放默认放行） | **缺席不得默认为宽松值**——但拒绝发生在信封，不在 E2（同样见 B-5） |
| **AC48** | 同一存档、两个不同进程（浏览器与 Node）跑同一事件序列 → `cursor` 序列与全部 uint32 **逐字节相同** | 跨环境一致性；`src/game/rng/` 零 import 是前提。**测试类别是 Integration（需 Node + 浏览器两个运行时），不进 `tests/unit/`** |

### H 组 — 契约与文档一致性

| # | 断言 | 验证方式 |
|---|---|---|
| **AC49** | `src/game/rng/` 的 import 语句数 === 0 | 零依赖；`grep -c '^import' src/game/rng/*.ts`。**路径是 `rng/`，不是 `rules.ts`**——后者是脚手架，系统 2 落地时其内容迁入 `rng/` 并删除（`architecture.md:145`，评审 B-1） |
| **AC50** | `src/game/rng/` 的代码中 `Math.random` 与 `Date.now` 出现次数 === 0，**由 ESLint 的 `no-restricted-properties` 强制** | 确定性。**类别是 lint，不是 unit**（2026-12-30 修正，QA 评审）：grep「剔除注释」没有可复现的实现（TS 7 无 JS API，且 grep 看不见字符串里的 `//`）；`rules.ts` 的 JSDoc 里恰好有一处 `Math.random`，普通 grep 会假失败 |
| **AC51** | `resolveBoss.length === 2` | **〔BLOCKED：X1〕** 不是当下的 AC，是一条待批准后的断言：`resolveBoss` 尚未实现，且 OQ1 仍把 X1 标为未批准（2026-12-30 修正，QA 评审）。系统 15 已按 2 参写（`boss-build-check.md:100`），所以这个「未批准」本身是 B-6 的矛盾点 |
| **AC52** | `makeRng` 可从 `src/game/rng/` 导入（**不是 `rules.ts`**），`makeRng(0xFFFFFFFF)()` **恰好等于 `0.8964226141106337`**（不是「∈ [0,1)」——那个断言在 ToInt32 静默回绕时也会通过）。**且越界种子必须拒绝**：`makeRng(-1)` 与 `makeRng(2**32)` 抛 `RangeError('rng-input-not-uint32')`；今天的 `rules.ts:30` 写 `seed \| 0`，所以 `makeRng(-1) === makeRng(0xFFFFFFFF)`（2026-12-30 修正，QA 评审） | R5；系统 3 第 147 行要求原样接受 uint32 |
| **AC53** | `src/game/rng/` 的代码中不出现 `cursor` / `rngCursor` 字样 | R5 第 1 条：不读不写游标（`rules.ts` 实测 0 处） |
| **AC54** | `RNG_DOMAIN` 的值是 `{0,1,2,3}` 且连续无重复 | R3。**`as const` 对象形式无法让构建失败**（类型不检查连续性）；要构建期强制，须改成冻结 `as const` 元组 + `IndexOf` 映射类型，字面量即其位置（OQ8、评审 R-6） |

### I 组 — 输入域与偏（2026-12-30 补，评审 R-1/R-2/B-3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC55** | `weightedPick(h, [2**31, 1])`（`W = 2³¹+1`）抛 `RangeError('weights-too-large')` | **新界限 2³¹−1 的验收**；旧界会放行并产生 2× 偏（F4a 第 2 条）。同时断言 `weightedPick(h, [2**30, 2**30])`（`W = 2³¹`）**不抛** |
| **AC56** | `hash32(7, 4, 0, 0)`（域号 4，不在 `RNG_DOMAIN` 闭集内）抛 `RangeError('unknown-rng-domain')` | R3 第 2 条。**旧稿只在散文里要求，F1a 只查 `isUint32`，所以域号 4 会被静默接受**（评审 R-1）；`architecture.md:454` 期望这个抛出 |
| **AC57** | `rangeDraw(-1, 2, 6)` 与 `weightedPick(-1, [1,4,3,1])` 均抛 `RangeError('h-not-uint32')` | F3/F4 不重新校验 `h`，而 JS 的 `-1 % 5 === -1`：前者会返回低于 `lo` 的 `1`，后者会静默返回下标 0（评审 R-2） |

### 明确不被验收的东西（记录以免被误当成遗漏）

| 不做 | 理由 |
|---|---|
| 密码学强度 | 这是游戏掉落，不是密钥生成。`hash32` 是统计均匀的，不是抗预像的 |
| 跨平台浮点一致性 | `nextFloat` 只做一次除法，IEEE-754 保证 `/ 2^32` 精确；不做累加 |
| 抗预测性（玩家猜不到下一个掉落） | **不要求**。单人游戏，且 E5 明确「同 seed 同历史」是可观察的、按设计如此 |
| 取模偏的消除 | F3 显式接受，理由已量化 |

> **AC47 是最重要的一条。** 一个缺席字段默认为「放行」会让 E2 的整个设计失效——而失效方式是静默的：重放成功，结果是另一段历史。这是 `.claude/rules/skill-authoring.md` 义务 2 在游戏数据上的同构形态。

## Open Questions

| # | 问题 | 谁回答 | 何时 | 阻塞什么 |
|---|---|---|---|---|
| **OQ1** | **X1/X2/X3 三处契约改动是否批准？** 尤其 X2 需要整段重写概念第 380 行（不只是替换短语——同一段还写着两输入哈希 `hash(baseSeed, cursor)`，与本系统的四输入不相容） | 用户 | Phase 5 | 概念文档与索引现在与本文档**互相矛盾**。AC51 无法验证 |
| **OQ2** | ~~`seed` 存哪层~~ **✅ 已闭合 2026-12-25（N-2）：`meta.seed`，归系统 1 拥有 schema、系统 2 生产、系统 20 写入。** | — | ✅ 已闭合 | F1 的 `seed` 来源；E5 的复现能力 |
| **OQ3** | **域表将来如何扩展？** 现在 4 个域覆盖 MVP 的 6 个下游。Alpha 增加系统 27–32 时，是继续加域号（升片 version），还是改为「调用方自带域号但需注册」？ | 用户 | Alpha 设计期 | 不是 MVP 阻塞项 |
| **OQ4** | **服务端是否与客户端共用同一份 `rules.ts`？** 2026-12-01 裁决为「只设计服务端」，但同时批准「开发态允许浏览器当执行器」。这意味着**同一份代码在两处跑**，而 AC48 断言它们逐字节相同。服务端用的是 Node 还是别的运行时？ | technical-director | `/create-architecture` | AC48 的验证环境 |
| **OQ5** | ~~`tickHz` 取什么值？~~ **✅ 已闭合 2026-12-29（架构裁定）：`tickHz = 1`**——所有规则已是整数秒，在线循环与 18 的段驱动同频（`architecture.md:395`）。`30`/`60` 只在信封的合法集合里为将来的亚秒规则保留，MVP 从不写。旧稿的「候选：1、10、60」作废：**`10` 根本不在信封的合法集合 `{1,30,60}` 里**，AC45/AC46 因此曾不可达（2026-12-30 修正，评审 B-5） | — | ✅ 已闭合 | — |
| **OQ6** | **游标耗尽的玩家体验是什么？** E7 说「系统 20 有机会说『这个世界太老了』」，但没说具体文案或流程 | 用户 + writer | 系统 20 设计时 | 不是 MVP 阻塞项（497 天 @ 100 事件/秒） |
| **OQ7** | **宝箱开出数没有视觉承载规则**（art-bible §2.3 没有对应状态） | art-director | 系统 11 设计时 | 系统 11 的 Visual/Audio 节 |
| **OQ8** | **`RNG_DOMAIN` 是否要拒绝跳号？** R3 说「必须唯一且连续从 0 起」，但没说不连续时是编译错误还是运行时错误。**旧文说「TypeScript 无法表达值域恰好 0..N，只能靠单元测试」——这不准确**（2026-12-30 修正，评审 R-6）：把表定义成**冻结的 `as const` 元组**并用 `IndexOf` 映射类型取位置，每个字面量就是它的元组下标，连续性与唯一性都变成结构性的。TS 做不到的是**检查一个手写对象字面量**的连续性，不是做不到这件事本身。所以正确的问题是「要不要改声明形式」，而不是「能不能构建期检查」。 | gameplay-programmer | 实现期 | AC54 的形式 |
| **OQ9** | **「读到 `seed` 就能推算后续掉落」是可接受的取舍吗？** CD-GDD-ALIGN 判为 CONCERNS（已接受）：三条补救都比问题更糟——① 加盐/隐藏 seed 破坏 E5 的复现能力，而 C-3 验收依赖它；② 服务端不暴露 seed 属系统 20 的 UI 决定；③ 加密推送超出 MVP 且违背概念第 394 行「单人游戏不做反作弊」。**处置**：服务端权威部署下玩家本来拿不到 seed；MVP 的单机开发态接受此性质 | 用户 | 系统 20 设计时 | 不阻塞本系统 |

### 已被本次设计关闭的旧问题

| 旧问题 | 关闭方式 |
|---|---|
| 「计数器式 RNG 不能跨 tick 率复现」（概念第 382 行） | **不是被解决，是被显式拒绝**（E2）：频率不同就拒绝重放，而不是给出"看着对"的结果 |
| 「RNG 必须可序列化」 | R2：唯一状态是 `cursor` 一个整数 |
| 「调用顺序不可复现」（索引第 37 行） | 域分隔 + 事件序号（R1/R2）；AC36–AC38 验证 |
| 「`makeRng` 闭包游标不可达」 | R5：不改成无状态，而是明确它是**并列兵种**，只用于一次性种子推导；系统 3 的 `deriveAffixes` 需要的是流，不是点 |
| 「C-1 靠约定强制」 | R6：`resolveBoss` 签名里不出现 rng（待 X1 批准） |

### 本文档自身的状态

| 项 | 值 |
|---|---|
| 八节完成度 | 8/8（+ Summary 与 5 个可选节） |
| 已独立审阅 | **否**。按 `.claude/docs/automation-modes.md` 与设计系统 §5c，设计者不得在自己的会话内提供 `/design-review`——审阅者会继承本会话的设计历史，从而无法独立判断 |
| 下一步 | Phase 5（注册表、systems-index 状态、`active.md`），然后在**新会话**里跑 `/design-review design/gdd/counter-rng.md` |
