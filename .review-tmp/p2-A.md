<!-- state-envelope-and-migrations.md -->
## Summary

`state-envelope-and-migrations` 是存档的外壳而非内容：它持有 `schemaVersion`、每片版本映射、信封形状、片注册表和迁移链，**不持有任何片的字段**。它把"任意旧版本的字节 → 当前状态 或 具名失败"这一个转换做对，并且保证失败时不写入任何东西。它是索引里五个零依赖系统之一，但**唯一拥有跨系统数据契约**——所以它的边界决定了后面每个系统的数据形状能否自由演化。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None`（下游：20 save-persistence、32 fastify-backend）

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

## Formulas

本系统不参与任何游戏数值，但它定义**三条工程约束**，每条都有可计算的边界。超了任何一条，玩家都会感受到，所以它们属于设计规格。

### 1. 版本裁决（取代旧"步数"公式）

The version_verdict formula is defined as:

`verdict(stored, CURRENT) → kind`（判别联合，不是一个数字）

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `stored` | unknown | — | 存档字节 | 档里的 `schemaVersion`；`null`（无字节）单独表示 |
| `CURRENT` | int | 1–∞ | 构建期常量（测试可注入） | 当前构建的 `schemaVersion` |

**Output:**
| 输入 | 结果 | 判定 |
|---|---|---|
| `stored = null`（无字节） | `{kind:"fresh"}` | ✅ **必须显式判 null**；朴素 `for (v=stored; v<CURRENT)` 在 `null` 上会跑 `migrate[null]` |
| `stored` 不是整数（含 `"3"`、`1.5`、`-1`、`NaN`） | `{kind:"invalid"}` | ✅ **类型检查必须在这里，不能在别处**：`"2" >= 1 && "2" < 3` 为真，数值守卫会放过字符串 |
| `stored = 0`（有字节但版本 0） | `{kind:"invalid"}` | ✅ 版本从 1 起 |
| `stored = CURRENT` | `{kind:"current"}` | ✅ 常态 |
| `stored < CURRENT` | `{kind:"migrate", steps: CURRENT - stored}` | ✅ |
| `stored > CURRENT` | `{kind:"future"}` | ✅ 不能是负数，不能尝试迁移 |

**迁移链永不过期。** `CURRENT = 200` 时一份 `v1` 存档要跑 199 步——**这是可以接受的代价，不是要修的问题。** 但"毫秒级"是一个**必须由契约保证**的说法，不是形容词：迁移跑在刚 parse 出来的对象上，**不得每步 clone、不得每步重新序列化**（实测：浅拷贝每步 ~0.05 ms；每步 `structuredClone` ~220 ms；每步 JSON 往返 ~102 ms）。契约写进 C-3，预算写进 Tuning Knobs。

> **这条曾经写反了。** 初稿安排了"当 `CURRENT` 超过阈值就折叠旧迁移、拒绝过老存档"，理由写的是"三个月后回来正是本系统的核心幻想"——**用一个违背核心幻想的机制去论证它的必要性**。CD-GDD-ALIGN 自查在 2026-11-24 抓到 Section B 与 Section D 直接矛盾，折叠机制已删除。
>
> 若将来链真的长到有性能问题（测量出的问题，不是理论担忧），正确的解法是**压缩迁移**——把 v1→v10 的十步合并成一个在任意入口都能接上的函数（保留每个 `from` 的入口点），而不是丢弃旧存档。**"读得慢"和"读不出来"不是同一类问题。**

### 2. 存档大小对配额的比

The save_quota_ratio formula is defined as:

`ratio = save_chars / QUOTA_CHARS`

`save_chars = encode(slices, meta).bytes.length`（**UTF-16 码元**，不是字节）

`save_chars ≈ bagSize × item_bytes + Σ_其它片 slice_chars`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `bagSize` | int | 0–60 | 系统 19（背包上限） | 背包内物品数；**有硬上限 60** |
| `item_bytes` | int | **~68**（实测，2026-11-24） | calculated | 一件物品序列化后的**码元数**，按概念已选形状 `{baseId, rarity, ilvl, affixSeed}`；见 Open Question 2 |
| `Σ_其它片 slice_chars` | int | **~282**（实测，2026-11-24） | calculated | 除 `bag` 外全部 8 个注册片 + 信封 + `meta`。**不是常数 174**（旧稿只算 4 个片）也**不是 2,600**（那是按 155 码元/件反推的错误值） |
| `QUOTA_CHARS` | int | 5,242,880 | 平台常量（5 MiB **码元**） | 浏览器按 UTF-16 码元计配额；测试可注入小值 |

**Output Range:** 正常游玩 **~0.084%**（全注册表，背包满）。这是设计意图——存档应该小到永远不是问题。

**Example:** `bagSize = 60` → `60 × 68 + 282 = 4,362` 码元，占 5,242,880 的 **0.083%**。**实测 `encode` 输出 4,421 码元**，与公式差 <1.5%，差异来自逐件分隔符。

**边界验算（2026-11-24 由实现实测）：**
| `bagSize` | `save_chars`（实测） | `ratio` | 判定 |
|---|---|---|---|
| 0 | 282 | 0.0054% | ✅ 空背包仍有全注册表固定开销 |
| **60（上限）** | **4,421** | **0.084%** | ✅ 常态上界 |
| 1,000 | ~68,300 | 1.3% | ⚠️ 无上限时仍可写，但设计已偏离意图 |
| 14,774（7 天缺席的实测物品数） | **1,019,687** | **19.45%**（按码元）/ **39%**（若浏览器按字节计） | ❌ 逼近配额，**会写失败** |

**单位纪律：** 若目标浏览器把配额按**字节**（UTF-16 双字节）计，上表所有比值**翻倍**，14,774 行从 19.45% 变成 39%——结论相同（逼近配额），但数字翻倍。**实施前必须在三个目标浏览器各写一次已知大小的字符串实测**，把 `QUOTA_CHARS` 的性质钉死；在那之前，本表按码元陈述。

**这张表是本系统存在的量化理由。** 概念文档记录了 7 天缺席产生 14,774 件物品；若背包无上限，存档会涨到配额的近五分之一，而在同源其它标签页竞争配额时即会写失败——而 `localStorage` 写失败是**未捕获异常**（`setItem` 抛 `QuotaExceededError`，多数代码不 catch），玩家会以为存了、其实没有。

**因此本系统的验收标准里有一条：`bagSize ≤ 60` 时 `ratio < 1%`。** 背包上限（系统 19）是这条约束的执行者；本系统只负责让它可测。

### 3. 往返守门的覆盖

The roundtrip_coverage formula is defined as:

`roundTrip(slices) → { ok: boolean, side: "clone" | "json" | "prototype" | null, error?: string }`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| 三条检查 | bool | true/false | calculated | `structuredClone` 不抛、JSON 往返 `toStrictEqual`、原型遍历全通过 |

**Output:** 判别结果，**不是布尔**——必须能指出哪一侧失败（AC 15 依赖这一点）。`BigInt`/循环会让 JSON 侧抛异常，`roundTrip` 捕获它并返回 `{ ok: false, side: "json" }`，**不向上冒泡**。

**为什么是三条，不是两条**（实测的不对称）：

| 内容 | `structuredClone` | `JSON` | 原型/严格等 | 只跑 sc + `toEqual` 的后果 |
|---|---|---|---|---|
| 函数 | 抛异常 ✅ | 静默丢弃 ❌ | — | 能抓到 |
| `Map` / `Set` | 保留 ✅ | 压成 `{}` ❌ | — | **抓不到，数据已损坏** |
| `Date` | 保留 ✅ | 压成字符串 ❌ | — | **抓不到，类型已丢失** |
| `undefined` 值的键 | 保留 ✅ | 丢弃该键 ❌ | — | **抓不到，键消失** |
| **类实例** | **成功（剥原型）** | 丢方法 | **仅此处 ✅** | **两条全过，静默丢方法** |

一个含 `Map` 的状态能通过 `structuredClone`；一个含类实例的状态能通过 `structuredClone` **和** `toEqual`。**只跑前两条会漏，只跑 `structuredClone` + `toEqual` 会漏掉概念文档点名的那个故障。**

## Dependencies

**上游：无。**

**下游：**

| 系统 | 状态 | 依赖性质 | 接口 | 谁拥有 |
|---|---|---|---|---|
| **20 save-persistence** | 未设计 | **硬** —— 没有本系统就无法把状态变成可存的字节 | `encode(slices, meta) → EncodeResult`<br>`load(bytes \| null) → DecodeResult` | 本系统拥有结果形状；20 拥有调用时机、存储位置、`meta.savedAt` |
| **32 fastify-backend** | 未设计（Beta） | **软** —— 跨端需要同一份契约，但单机游玩不需要 32 | `schemaVersion` + `sliceVersions` + 注册表构成跨端契约 | 本系统拥有契约；32 拥有传输与认证 |
| **所有拥有片的系统**（2, 8, 11, 13, 16, 20 等） | 未设计 | **硬** —— 每个片必须登记 | 注册表一行 `{key, version, essential, make, parse, migrate}` | 各系统提供函数与 TS 类型；本系统拥有注册表的**形状** |

### 本系统明确不依赖的

- **18 offline-simulation** —— 索引 C-3 规定 `20 save-persistence ← 1, 2`，**不是 ← 18**。若本系统依赖 18，持久化就会依赖全项目最难的系统，而导出/导入按钮会被它堵住。
- **19 bag-cap** —— 本系统在 F2 里**引用**背包上限 60，但那是"引用一个已知值以计算配额比"，不是数据依赖。

### 交给系统 20 的义务（写在这里，让 20 继承）

- `encode` + `setItem` ≤ 2 ms p99（背包满时）；**每次玩家决策最多存一次；60 Hz 循环里不保存**。
- 任何 `ok: false` 或 `salvaged`：先提供导出，再提示；启动路径里 `createRegistry` 失败时渲染可见诊断，不让应用黑屏。
- `meta.savedAt` 在 `encode` 前由 20 写入（本系统的 `encode` 是纯函数）。

### 双向一致性待办

`20` 和 `32` 都还没有 GDD，无法在它们那边记录"被 1 依赖"。**这两条在它们的 GDD 写出来时必须补上反向引用**，否则 `/review-all-gdds` 会把它们报成单向依赖。

## Tuning Knobs

这里的旋钮是**工程阈值**，不是游戏设计值。它们的 `Source` 是 `constant` 或测试注入，不是 `data file`——旧稿那条"只有 `Source: data file` 的才是旋钮"的推导规则产出零个旋钮，已改。

| 旋钮 | 默认 | 安全范围 | 太高会怎样 | 太低会怎样 | 谁拥有 |
|---|---|---|---|---|---|
| `save_diagnostic_size_chars` | **1,048,576**（1 MiB 码元） | 262,144–4,194,304 | bug 触发的异常大档不会被发现，直到写失败 | 正常存档（~12K 码元）被误报，噪声 | **本系统**（在 `encode` 返回的 `diagnostics` 里） |
| `decode_migrate_budget_ms` | **10**（p99，中端手机，背包满） | 5–50 | 卡顿被放过 | 正常迁移被误报 | **本系统**（Stage A 实测后定） |
| `bag_cap` | **60** | — | **不是本系统的旋钮** | — | **系统 19 拥有**；本系统只引用它算配额比 |
| `localStorage_quota` | **5,242,880** | — | 不是旋钮 | — | **平台常量**；测试可注入小值验证超配额路径 |

**真正的漂移哨兵不是字节数，是每片条目数。** 1 MB 阈值在 60 件上限下要 ~237 倍才触发；而"背包 61 件"或"某片条目数超过其设计上限"在状态里就有，是早得多的警告。系统 19 / 各片主人应在自己那边报这一条；本系统只在 `encode` 里附带条目数诊断。

**没有交互的旋钮对。** 剩下两个阈值互不影响。若 `bag_cap` 上调到千级，`save_diagnostic_size_chars` 会开始误报——届时在这里记录。

> **本系统没有"设计手感"旋钮。** 它不改变任何玩家能感知的数值、节奏或反馈。

## Cross-References

| 本文引用 | 位置 | 说什么 |
|---|---|---|
| `design/gdd/systems-index.md` | Contracts § **C-4** | 本系统的边界源自该契约："拥有 envelope、迁移链、注册表、往返断言，**不拥有任何 slice 的类型**"。片归属表也在此节（不是 Dependency Map） |
| `design/gdd/systems-index.md` | Contracts § C-3 | `20 save-persistence ← 1, 2`，**不是 ← 18**；启动编排（load → migrate → offline → summary）属于 `src/main.ts` |
| `design/gdd/game-concept.md` | Pillar 1 | "不死，只退，**永远不付出角色**"——本 GDD 的 `salvaged` 与 C-4 是它在错误处理层的具体化 |
| `design/gdd/game-concept.md` | Pillar 2 | "游戏在没有你的时候推进"——Player Fantasy 引用的原文 |
| `design/gdd/game-concept.md` | Technical Considerations | `structuredClone` 往返断言列为 MVP 保险项；整数秒规则；`JSON.stringify` 丢方法的既有风险；**Safari ITP ~7 天驱逐**（Player Fantasy 时长边界的来源） |
| `design/gdd/game-concept.md` | Open Questions § 已定 2026-11-24 | 背包上限 60、7 天 14,774 件物品——F2 的两个输入 |
| `docs/engine-reference/web/breaking-changes.md` | §TS 5→6/7 | TypeScript 7.0 是原生编译器、无 JS API——注册表不得依赖类型层代码生成；注册表完整性用 `satisfies` 在 `src/` 内检查，由 `tsc --noEmit` 覆盖 |
| `.claude/rules/design-docs.md` | — | 本节为必需（Dependencies 命名了其他 GDD） |

**本系统未引用其他 GDD 的公式或数值定义。** 它引用 `bag_cap = 60` 用于配额比计算，权威来源是系统 19（尚未设计），本 GDD 只记录引用关系。

## Acceptance Criteria

全部为 **Logic** 类型（AC 25–26 为 **Integration/契约** 类型），位于 `tests/unit/state-envelope/`（Web 测试根见 `.claude/docs/directory-structure.md`；命名 `[module].test.ts`）。契约测试放 `tests/unit/state-envelope/contract.test.ts`。**本系统没有 Visual 或 UI 验收标准**——它不可见。**任何单测不得碰 `localStorage`**（Vitest 跑在 node，无 jsdom；且存储是系统 20 的边界）。

### 信封与注册表（C-1, C-2）

1. **GIVEN** `codec = createCodec(registry, ENVELOPE_MIGRATIONS, 3)` 且 `state = { rng: { cursor: 1 } }`（片键 `rng`，`rngCursor` 是片内字段）、`meta = { savedAt: 0, gameBuild: "t" }`，**WHEN** `JSON.parse(codec.encode(state, meta).bytes)`，**THEN** 顶层键恰为 `["meta","schemaVersion","sliceVersions","slices"]`，且 `schemaVersion === 3`（整数）。
2. **GIVEN** 注册表恰有 4 行，存档含全部 4 片，**WHEN** `codec.load(bytes)`，**THEN** `result.state` 的键恰为那 4 个；且 `sliceVersions` 在字节里逐片记录了写入版本。
3. **GIVEN** 一份 `slices` 含未登记片 `"newThing"` 的字节 `R`，**WHEN** `codec.load(R)`，**THEN** `result` 匹配 `{ ok:false, reason:"unregistered-slice", slice:"newThing", raw:R }`；**AND** 连调两次结果深度相同（纯函数，替代"磁盘未改"断言）。

### 迁移链（C-3, F1）

4. **GIVEN** `createCodec({ envelopeMigrations:{1:spyA,2:spyB}, current:3 })` 与 `schemaVersion:1` 的字节，**WHEN** `load`，**THEN** `spyA` 调一次、`spyB` 调一次、`spyA` 先于 `spyB`，`result.ok === true`。
5. **GIVEN** 信封链 `1→2` 抛异常，**WHEN** `load`，**THEN** `2→3` 不被调用，返回 `{ ok:false, reason:"envelope-migration-failed", from:1, to:2, raw }`。
6. **GIVEN** 片 `run` 的 `migrate[1]` 抛异常，**WHEN** `load`，**THEN** 返回 `{ ok:false, reason:"slice-migration-failed", slice:"run", from:1, to:2, raw }`。
7. **GIVEN** `CURRENT = 3` 且 `schemaVersion = 2` 的字节，**WHEN** `load`，**THEN** **只**调用 `migrate[2]` 一次，`migrate[1]` 零次。
8. **GIVEN** `schemaVersion = 7`、`CURRENT = 3`，**WHEN** `load`，**THEN** 任何迁移零次，返回 `{ ok:false, reason:"unknown-schema-version", stored:7, current:3, raw }`。
9. **GIVEN** 一个已登记但存档缺失的片，**WHEN** `load`，**THEN** 该片由 `make()` 填充，`migrate` 不被调用，`ok: true`（**不是** `unregistered-slice`）。
10. **GIVEN** 某片 `sliceVersions[key] = 3` 而注册 `version = 2`，**WHEN** `load`，**THEN** 返回 `{ ok:false, reason:"slice-future-version", slice, stored:3, registered:2, raw }`。

### 失败路径与抢救（C-4）

11. **GIVEN** `schemaVersion` 为 `null` 的字节（`NaN` 经 JSON 写出），**WHEN** `load`，**THEN** `malformed-envelope`，**不**当作 v1。
12. **GIVEN** `slices` 是数组、字符串或 `null`，**WHEN** `load`，**THEN** `malformed-envelope`。
13. **GIVEN** `schemaVersion` 为 `"3"`（字符串）、`1.5`、`-1` 或 `0`，**WHEN** `load`，**THEN** `malformed-envelope`。
14. **GIVEN** `slices.bag = 42` 而 `bag` 已登记，**WHEN** `load`，**THEN** `{ ok:false, reason:"slice-malformed", slice:"bag", raw }`。
15. **GIVEN** 任意一条失败路径（3、5、6、8、10–14 中任一），**WHEN** `load(R)`，**THEN** `result.raw === R`（严格字符串相等，空白保留）。
16. **GIVEN** `essential:false` 的片迁移失败，其余片完好，**WHEN** `load`，**THEN** `{ ok:true, kind:"salvaged", lost:[该片], recovered:[其余], raw }`，且该片值等于 `make()`。
17. **GIVEN** `essential:true` 的片迁移失败，**WHEN** `load`，**THEN** `ok:false` 且结果仍带 `recovered`/`lost`。
18. **GIVEN** `createRegistry([A, A])`（重复 key），**WHEN** 调用，**THEN** 返回 `{ ok:false, reason:"duplicate-slice-key", key:"a" }`（**不是**抛异常）。

### 往返守门（C-5, F3）

19. **GIVEN** `slices = { f: () => 1 }`，**WHEN** `roundTrip(slices)`，**THEN** `{ ok:false, side:"clone" }`（不抛）。
20. **GIVEN** `slices = { m: new Map([["a",1]]) }`，**WHEN** `roundTrip`，**THEN** `{ ok:false, side:"json" }`（`structuredClone` 会通过）。
21. **GIVEN** 含 `Date`、含值为 `undefined` 的键、含 `NaN`，**WHEN** `roundTrip`，**THEN** 均 `side:"json"`。
22. **GIVEN** `slices = { b: new Boss() }`（方法在原型上），**WHEN** `roundTrip`，**THEN** `{ ok:false, side:"prototype" }`——这是 `structuredClone` **和** `toEqual` 都会放过的路径。
23. **GIVEN** 含 `BigInt` 或循环引用的状态，**WHEN** `roundTrip`，**THEN** 不抛，返回 `{ ok:false, side:"json", error }`；**AND** `codec.encode` 返回 `{ ok:false, reason:"unserializable" }`。
24. **GIVEN** 合法纯状态（数字/字符串/布尔/数组/普通对象），**WHEN** `roundTrip`，**THEN** `ok:true`。
25. **GIVEN** `freshState` 与每个注册片的 `make()`、以及每个已登记迁移的 `output`，**WHEN** `roundTrip`，**THEN** `ok:true`（这条才是 C-5 真正承诺的保证）。

### 容量（F2）

26. **GIVEN** 由真实注册表 + 60 件实物形状 `{baseId, rarity, ilvl, affixSeed}` 构造的 `slices`，**WHEN** `codec.encode(...).bytes.length / QUOTA_CHARS`，**THEN** `< 0.01`（实测 0.084%，余量 ~12×）。（系统 3 定义最终物品形状后重跑。）
27. **GIVEN** `bagSize = 0`，**WHEN** 计算配额比，**THEN** 比值 `> 0` 且 `< 0.001`（实测 0.0054%，全注册表固定开销 282 码元）。

### 跨系统契约（与 20 save-persistence）

28. **GIVEN** `FailureReason` 联合类型，**WHEN** 写一个穷尽 `switch` 的 stub 消费者，**THEN** 每个成员都可访问 `raw`；`slice-migration-failed`/`slice-future-version`/`slice-malformed` 可访问 `slice`；`unknown-schema-version` 可访问 `stored`/`current`——**无需**知道迁移实现（用 `expectTypeOf`/编译期检查）。
29. **GIVEN** 一个 `FakeStore`（内存 `{getItem,setItem}`）与一份 JSON 安全的 `slices`，**WHEN** `decode(store.getItem("k"))`（其中 `store.setItem("k", encode(slices, meta).bytes)`），**THEN** `result.state` 深等于原 `slices`（`toEqual`，非引用相等）。**不碰真 `localStorage`。**

### 未覆盖项（诚实记录）

- **两条标签页并发**没有独立单测——它依赖真实双标签页环境。**这是一个已知缺口，标记为集成测试**（Playwright 双 page：A 写 v3，B 用 v2 构建 load → 断言 `ok:false` 且 B 全程不写入）。属于 Stage B。
- **Safari ITP 驱逐**无法在单测里模拟；归系统 20 的人工/设备验证。



<!-- counter-rng.md -->
## Summary

游戏里每一个「运气」决定（掉什么、遇什么、开几个箱子、掷哪几条词条）都来自本系统，而它的全部状态只有一个整数 `cursor`。它把随机数从「会推进的流」改成「由 `(seed, domain, subject, index)` 四个整数唯一确定的点」，因此存档读档、换台机器、跳过某个分支都不改变结果。

对玩家来说，它保证的是**「我这批东西，是早就定下的」**——隔三天回来看到的掉落，和当时不在场时看到的完全一样。这是 Pillar 6「等更久必须无效」在随机维度上的执行器：如果掉落靠闭包在读取时掷骰，挂机就会通过随机性绕过那条支柱。

它在 MVP 里零依赖，被 6 个系统依赖（3、9、10、11、18、20），并且是**唯一一处**改动会静默影响所有既有存档的地方——推进链或域表一变，全世界的掉落都变。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None`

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

**边界（镜片要求，逐个变量）:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| `seed = 0` | `1106484830`（`domain=subject=index=0`） | ✅ `0x9E3779B9` 保证非退化 |
| `seed = 4294967295` | `838040544` | ✅ |
| `seed = -0` | 与 `0` 同值 | ⚠️ 见 Edge Cases：`-0` 必须被 `parse` 归一为 `0` |
| `seed < 0`（如 `-1`） | JS 的 `XOR` 先做 ToInt32 符号扩展 → **静默不同值** | ❌ **必须在入口拒绝**，见 F1a |
| `subject = 4294967295` | `838040544` | ✅ |
| `index` 翻转任意单比特 | 输出平均翻转 15.81 位（理想 16） | ✅ |

**F1a — 输入域校验。** 四个输入必须逐个通过 `isUint32`（`Number.isInteger(x) && x >= 0 && x <= 0xFFFFFFFF`），否则抛 `RangeError('rng-input-not-uint32')`。**这不是防御性编程，是正确性要求**：JS 的 `XOR` 在遇到负数时先做 ToInt32（符号扩展），`hash32(-1, …)` 与 `hash32(4294967295, …)` 给出**不同**结果，而两者是同一个位模式。不拒绝就会出现「服务端算出 A、浏览器算出 B」。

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
| `h` | int | 0 … 4294967295 | calculated（`nextUint32`） | 随机值 |
| `lo` | int | −2³¹ … 2³¹−1 | data file | 闭区间下界 |
| `hi` | int | −2³¹ … 2³¹−1 | data file | 闭区间上界，`hi ≥ lo` |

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
| 3（三种稀有度档） | 6.4×10⁻⁹ % | 是 → 无影响 |
| 100（掉落条目） | 2.3×10⁻⁶ % | 是 → 无影响 |
| 10⁶ | 0.023 % | 否 |
| 10⁹ | 25 % | 否 |

**决定：接受取模偏，不加拒绝采样。** 理由：本系统的 `span` 都在 100 以内（掉落表条目、遭遇种类、宝箱数量），过采量级在 10⁻⁸ 以下。拒绝采样需要「样本不合格就换 `index` 重抽」，而这会让 `rangeDraw` 反过来推进 `index`，破坏 R2 中「同一事件内 `index` 由调用方决定」的规则，并使 `index → uint32` 的双射失效。**用 10⁻⁸ 的偏换掉一个结构保证，是坏交易。**

> 这是显式记录的决定，不是疏漏。若将来出现 `span > 10⁵` 的用法，届时重新评估——那时的正确答案是在**该调用点**做拒绝采样，而不是改 `rangeDraw` 的语义。

### F4 — `weightedPick`

The weightedPick formula is defined as:

```
weightedPick(h, weights):
  if len(weights) == 0: throw RangeError('weights-empty')
  for i in 0 .. len(weights)-1:                 # 逐项校验先于求和
    if not (isInteger(weights[i]) and weights[i] >= 1): throw RangeError('weights-invalid')
  W = SUM(weights[i])
  if W > 0xFFFFFFFF: throw RangeError('weights-too-large')
  r = h mod W
  for i in 0 .. len(weights)-1:
    if r < weights[i]: return i
    r = r - weights[i]
  throw new Error('unreachable')                # 见 F4a 第 3 条
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | int | 0 … 4294967295 | calculated | 随机值 |
| `weights` | int[] | 每项 **≥ 1**，`W ≤ 4294967295` | data file | 各项权重 |

**Output Range:** 0 to `len(weights) − 1`，概率 `weights[i] / W`。
**Example:** 权重 `[1,4,3,1]`，`h = 1002313092` → `W = 9`，`r = 1002313092 mod 9 = 3`；`3 < 1`? 否，`r = 2`；`2 < 4`? 是 → **返回 1**。

**边界（镜片要求的三个值）:**

| 输入 | 结果 | 可用？ |
|---|---|---|
| **单项** `[1]` | 恒返回 0（实测 `h = 0` 与 `h = 0xFFFFFFFF` 都是 0） | ✅ |
| **空数组** `[]` | **抛 `RangeError('weights-empty')`** | ✅ 具名拒绝 |
| **全零** `[0,0]` | **抛 `RangeError('weights-invalid')`**（不是 `weights-empty`） | ✅ 具名拒绝，见 F4a 第 1 条 |
| **最大权重** `[2^31, 2^31]` | `W = 2^32` 超限 → **抛 `weights-too-large`** | ✅ 具名拒绝 |
| **负权重** `[-4,10]` | **索引 0 静默不可达**（实测三个 `h` 全返回 1） | ❌ **必须拒绝**，见 F4a |
| **非整数权重** `[0.5,1.5]` | `h mod 2` 结果与意图不符（实测 `h=1` 返回 1，`h=0` 返回 0，看似正常但 `W` 是浮点和） | ❌ **必须拒绝**，见 F4a |
| **单零项** `[0,1]` | 索引 0 不可达，索引 1 恒选 | ❌ **拒绝**，理由见下 |

**F4a — 权重校验（三条），全部是具名拒绝而非静默修正：**

1. **先查空表，再逐项查值，最后查和。** 这个顺序是规范的一部分：`[]` → `weights-empty`；`[0,0]` → `weights-invalid`（不是 `weights-empty`）。两条规则同时可能命中时，**逐项校验优先**——空表是"没有可选项"，零权重是"表里有不合法的项"，两者的病因不同，混成一个错误码会让调用方改错地方。

   `weights` 长度 ≥ 1，且**每项是正整数**（`Number.isInteger(w) && w >= 1`），否则 `weights-invalid`。负权重让前面的项不可达（已实测）；非整数让取模语义失真（`0.1 × 10` 的浮点和是 `0.9999999999999999`）；**零项同样拒绝**——零本身语义清晰（不可达），但它唯一的实际用途是「临时关掉一个选项」，而运行时开关应该**换表**，不是在表里塞 0：塞 0 会改变 `W`，从而改变所有其它项的概率，这几乎从不是调用方想要的。
2. `W ≤ 0xFFFFFFFF`，否则 `weights-too-large`。`W > 2^32` 时 `h mod W` 恒等于 `h`（因为 `h < 2^32`），后段权重永远抽不到，且不报错。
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
| `weightedPick` 的每项权重 | 1 … 2³²−1 | 0 或负 → 抛错；和为 0 → 抛错；和 > 2³² → 抛错 |
| 权重表长度 | 1 … 数百 | 无硬上限，但 `W` 必须 ≤ 2³²−1 |

## Cross-References

本系统引用了其他 GDD 的机制或值，因此本节必需。

### 本系统对既有文档提出的三处契约改动（**未获批准，需在 Phase 5 处理**）

| # | 文档 | 现文 | 改为 | 理由 | 谁批准 |
|---|---|---|---|---|---|
| **X1** | `systems-index.md` 第 219 行（契约 C-1） | `resolveBoss(build, bossDef, rng) → outcome` | `resolveBoss(build, bossDef) → outcome` | 签名里留一个永远不能用的参数，等于靠约定而非类型系统强制 C-1。改为不出现后，"墙与随机无关"由编译器保证（本系统 R6） | 待批 |
| **X2** | `game-concept.md` 第 380 行 | 「`rngCursor`，**每次抽样推进**」 | 「`rngCursor`，**每次事件推进**」 | 「每次抽样推进」会让一次多抽/少抽/重试全体错位。实测同一装备的 `affixSeed` 从 `2266099036` 变成 `1508321999`（本系统 R2） | 待批 |
| **X3** | `systems-index.md` 第 37 行 + `state-envelope-and-migrations.md` `meta` 规格 | 推进链已存在；`meta` 为 `{savedAt, gameBuild}` | 推进链**不改**；`meta` 增加 `tickHz: int` | 服务端自定推进粒度（2026-12-01 裁决），但重放必须能验证频率一致。`tickHz` 属执行环境描述，不属 `rng` 片（本系统 E2） | 待批 |

> **X2 的措辞要小心**：不能只说「改成事件推进」就完事——概念文档同一段还写着「seeded from `hash(baseSeed, cursor)`」，那是**两输入**哈希，而本系统是**四输入** `hash(seed, domain, subject, index)`。所以 X2 实际是两处：`rngCursor` 的语义 + 哈希签名。**建议整段重写而不是替换短语**，否则改完仍然自相矛盾。

### 本系统引用的其他文档值

| 文档 | 节 / 行 | 引用内容 | 本系统如何使用 |
|---|---|---|---|
| `systems-index.md` | 第 37 行 | 推进链 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` | E1：事件序号的唯一排序依据。**本系统不拥有它** |
| `systems-index.md` | 第 253 行 | C-4 表：`rng` 片 → 字段 `cursor` | R2：本系统是 `rng` 片的唯一写者 |
| `state-envelope-and-migrations.md` | §R4 + C-4 表 | `SLICE_KEYS` 闭集；`rng` 片只有 `cursor` | R3 的域号闭集与它同构；本系统据此确定片内容只有 `cursor` |
| `state-envelope-and-migrations.md` | C-5 | 三条往返断言，其中 `toStrictEqual` 区分 `-0` | E6：`-0` 必须在 `parse` 归一，否则断言失败 |
| `state-envelope-and-migrations.md` | C-5 / `meta` | `meta = {savedAt, gameBuild}` | X3：需增加 `tickHz` |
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
| **AC7** | 对 `seed` 任意单比特翻转（32 个位置），输出与原值不同的位数均值 ∈ [15, 17] | 统计测试，32 × 500 个 subject |
| **AC8** | 固定 `(seed=7, domain=1, subject=42)`，`index` 取 0…299999，300000 个输出**无重复** | 双射性 |
| **AC9** | `hash32(-1, 0, 0, 0)` 抛 `RangeError('rng-input-not-uint32')` | F1a；**不得**静默当成 `0xFFFFFFFF` |
| **AC10** | `hash32(4294967296, 0, 0, 0)` 抛 `RangeError('rng-input-not-uint32')` | F1a；`2^32` 越界 |
| **AC11** | `hash32(1.5, 0, 0, 0)` 抛 `RangeError('rng-input-not-uint32')` | F1a |
| **AC12** | 四个输入的任意一个是 `NaN` 或 `Infinity`，抛 `RangeError` | F1a |

### B 组 — 输出视图（F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC13** | `nextFloat({seed:7,domain:1,subject:42,index:0}) === 0.23336920235306025` | 字面量断言 |
| **AC14** | 10 万次抽样，`nextFloat` 的值域 ⊆ [0, 1)，**无一个 === 1** | 半开区间 |
| **AC15** | `nextUint32 === 0xFFFFFFFF` 时 `nextFloat === 0.9999999997671694` | 上界 |
| **AC16** | 10 万次抽样，`v / 2^32 * 2^32 === v` 全部成立 | 精确往返 |

### C 组 — 取值操作（F3、F4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC17** | `rangeDraw(1002313092, 1, 4) === 1` | 字面量 |
| **AC18** | `rangeDraw(h, 5, 5) === 5`，对任意 `h` | 单元素区间 |
| **AC19** | `rangeDraw(0, 0, 0xFFFFFFFF) === 0` | 满域 |
| **AC20** | `rangeDraw(h, 10, 5)` 抛 `RangeError('range-empty')` | `lo > hi` |
| **AC21** | `weightedPick(1002313092, [1,4,3,1]) === 1` | 字面量；`W=9, r=3` |
| **AC22** | 权重 `[1,4,3,1]` 20 万样本，各索引占比与 `11.11/44.44/33.33/11.11` 相差 < 1.0 pp | 分布 |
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
| **AC32** | `allocEvent(0xFFFFFFFF)` 抛 `RangeError('rng-cursor-exhausted')` 且**不修改** `cursor` | 边界；不得回绕 |
| **AC33** | 调用 `allocEvent` 300 次，`eventId` 序列严格递增且**无重复** | 永不重用 |
| **AC34** | 调用 `nextUint32` 100 次，`rng.cursor` **不变** | R2：纯函数不推进 |
| **AC35** | 同一事件内 `index` 取 0…4 得 5 个不同值，且 `cursor` **不变** | R2 第 4 条 |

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
| **AC44** | `parse({cursor: 0})` 与 `parse({cursor: 0xFFFFFFFF})` 均成功 | 合法边界 |

### G 组 — 部署与重放（E2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC45** | 存档 `meta.tickHz = 10`，执行器 `tickHz = 60` → 重放抛 `RangeError('tick-hz-mismatch')` 并回报 `{stored: 10, current: 60}` | E2 |
| **AC46** | 存档 `meta.tickHz = 10`，执行器 `tickHz = 10` → 重放成功 | 一致时放行 |
| **AC47** | 存档缺少 `meta.tickHz` → 重放拒绝（不是默认放行） | **缺席不得默认为宽松值** |
| **AC48** | 同一存档、两个不同进程（浏览器与 Node）跑同一事件序列 → `cursor` 序列与全部 uint32 **逐字节相同** | 跨环境一致性；`rules.ts` 零 import 是前提 |

### H 组 — 契约与文档一致性

| # | 断言 | 验证方式 |
|---|---|---|
| **AC49** | `src/game/rules.ts` 的 import 语句数 === 0 | 零依赖；`grep -c '^import'` |
| **AC50** | `src/game/rules.ts` 的**代码**（剔除注释后）中 `Math.random` 与 `Date.now` 出现次数 === 0 | 确定性。**必须剔除注释**——第 27 行的文档注释里写着「never Math.random」，直接 grep 会数到它并假失败 |
| **AC51** | `resolveBoss` 的 TypeScript 签名**参数个数 === 2** | X1 落地后 |
| **AC52** | `makeRng` 仍可从 `src/game/rules.ts` 导入，且 `makeRng(0xFFFFFFFF)()` 的值 ∈ [0,1) | R5；系统 3 第 147 行要求原样接受 uint32。实测首值 `0.8964226141106337` |
| **AC53** | `src/game/rules.ts` 的代码中不出现 `cursor` / `rngCursor` 字样 | R5 第 1 条：不读不写游标（实测代码中 0 处） |
| **AC54** | `RNG_DOMAIN` 的值是 `{0,1,2,3}` 且连续无重复 | R3；构建期检查 |

### 明确不被验收的东西（记录以免被误当成遗漏）

| 不做 | 理由 |
|---|---|
| 密码学强度 | 这是游戏掉落，不是密钥生成。`hash32` 是统计均匀的，不是抗预像的 |
| 跨平台浮点一致性 | `nextFloat` 只做一次除法，IEEE-754 保证 `/ 2^32` 精确；不做累加 |
| 抗预测性（玩家猜不到下一个掉落） | **不要求**。单人游戏，且 E5 明确「同 seed 同历史」是可观察的、按设计如此 |
| 取模偏的消除 | F3 显式接受，理由已量化 |

> **AC47 是最重要的一条。** 一个缺席字段默认为「放行」会让 E2 的整个设计失效——而失效方式是静默的：重放成功，结果是另一段历史。这是 `.claude/rules/skill-authoring.md` 义务 2 在游戏数据上的同构形态。



<!-- item-and-affix-model.md -->
## Summary

`item-and-affix-model` 定义一件装备**是什么**、词条**怎么生成**、以及为什么"换一件装备"能改变结果而不只是改变数字。它是索引里依赖者最多的系统（8 个），因为掉落（9）、宝箱（11）、拆解（13）、背包（19）、耐久（27）、crafting（28）、ilvl（29）全都要读同一个物品形状。

**它不拥有属性数值**——力/速/韧/体/破甲的公式属于系统 5。本系统只决定：这些属性的**点数从哪来、怎么分配、什么形状能出现**。两者的边界是「系统 5 算数，系统 3 决定喂进去什么数」。

核心存储形状由概念文档定义：`{ baseId, rarity, ilvl, affixSeed }`，另有**可选的第五字段 `spec`**（2026-12-07 加入，只由系统 13 的水槽写入）。**词条不存**，读取时由 `affixSeed` 派生。这让 60 格背包在存档里只有约 4.3 KB（**加上 `spec:null` 后约 4.7 KB**），且装备表成为词条池的唯一真相来源。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: attributes-and-derived-stats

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

## Formulas

### F1 — 每部位总预算

The per-slot budget is defined as:

`B = 24` （属性点，所有稀有度相同）

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `B` | int | 18–30 | data file | 每件装备可分配的总属性点 |
| `slotCount` | int | 3（MVP） | constant | 装备部位数 |
| `totalGearPoints` | int | `B × slotCount` = 72 | calculated | 全身装备提供的总点数 |

**Output Range:** 三件装备共 72 点。对当前**五属性基础池 50 点**（`BASE_POW 12 + BASE_SPD 10 + BASE_RES 8 + BASE_VIT 10 + BASE_HP 10`）是 **144%**。这是刻意的量级——装备该能显著改变结果，但不该主导（否则加点与判断被淹没）。

> **修订（2026-11-27）。** 旧文本写"对基础池 40 点是 135%"——两处都错：40 是**已被系统 5 废弃的四属性池**（其 Tuning Knobs 明确标注废弃），当前五属性基础是 **50**；且预算已从 18 改回 24，所以 72/50 = **144%**，不是 135%。注意若把升级点（band 1 约 19 点）也计入，占比会降到约 104%——**装备占比随 band 递减**，这是设计意图（装备在早期更强、后期让位给加点）。调 `B` 时必须重算系统 5 的护甲安全上限。

**Example:** 一件 k=2 的稀有武器，`B=24` 分成力 14 / 速 10。玩家 `POW 12 + 14 = 26`、`SPD 10 + 10 = 20`。

### F2 — 稀有度到形状上限

The rarity cap formula is defined as:

`k_max(rarity) = { common: 1, rare: 2, epic: 3, legendary: 4 }`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `rarity` | enum | 4 档 | data file | 装备稀有度 |
| `k_max` | int | 1–4 | calculated | 该稀有度最多能掷出的属性个数 |
| `k_actual` | int | 1–`k_max` | calculated（RNG 决定） | 实际掷出的个数，加权偏向中值 |

**Output Range:** 1–4。**传奇不强制 k=4**——它可以掷出 k=1（普通形状）且强度完全相同。

**Example:** 传奇装备掷出 `k_actual=2`，形状 `{POW:14, SPD:10}`。与一件掷出同样结果的稀有装备**逐位等价**——实测 TTK 相同（10000ms），无强度膨胀。

> **修订（2026-11-27）。** 旧例写 `{POW:14, SPD:4}`"TTK 10000ms"——那在 B=24 下实际是 **14300ms**，10000ms 对应的是 24 点最优形状 `{POW:14, SPD:10}`（POW 26 / SPD 20 / 20 刀 × 500ms）。已更正为真值。

> **`k_actual` 的加权分布必须偏向中值，不是均匀。** 若 k 均匀分布，传奇有较高概率掷出 k=4 的"坏形状"（伤害比 k=2 低 11%），玩家会觉得传奇在坑他。建议权重 `[1,4,3,1]`（k=1..4），让 k=2 最常见。

> **加权表的分片必须固定（2026-11-27 修订）。** 对稀有（`k_max=2`）而言，`[1,4,3,1]` 是切片到 `[1,4]`（k=2 占 80%）还是保留整表再钳位（k=2 占 89%），会给出不同的稀有度分布。规定：**`weights = rarityWeights.slice(0, k_max)` 后归一化**。

### F3 — 破甲折算

The penetration conversion formula is defined as:

`PEN_permille = min(900, points_to_PEN × 80)`
`PEN = PEN_permille / 1000`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `points_to_PEN` | int | 1–12 | calculated（从 `B` 里分配，上限见 R4） | 分给破甲的预算点数 |
| `PEN_RATE` | int | 80（即 0.08） | data file（`pen_rate_permille`） | 每点预算换来的破甲千分比 |
| `PEN_CAP` | int | 900（即 0.90） | constant（继承系统 5） | 破甲上限千分比 |
| `PEN_permille` | int | 0–900 | calculated | 最终破甲（整数千分比，存储与相加都用它） |
| `PEN` | rational | 0–0.90 | calculated（= `PEN_permille/1000`） | 仅在交给系统 5 公式时一次性展开 |

**Output Range:** 8%（1 点）到 **90%**（12 点封顶）；11 点为 88%，第 12 点只把 880‰ 抬到 900‰（**边际值仅为其余点的 25%，见下**）。PEN 点数上限按稀有度（R4）：史诗 ≤ 6，传奇 ≤ 12。

> **为什么是整数千分比（2026-11-27 修订，计数于 2026-11-30 更正）。** 旧版把 PEN 当浮点 `min(0.90, pts×0.08)` 返回；三件装备（各 1–11 点）的破甲浮点相加，在 **1331 种组合中有 37 种**偏离精确的整数千分比值（如 `{1,1,7}` 得 `0.7200000000000001`），且 `floor(enemyArmor×(1−PEN))` 随之在其中 **27 种**组合的某些护甲值上翻一位。旧文写的是 1286/1331 与 308——高估了约 35 倍；缺陷是真的，但比旧文所说罕见得多，仍会击穿逐位一致重放（C-3），只是涉及的配装更少。改成整数千分比后，相加是整数加法，只在最后除以 1000 一次。

**Example:** `points_to_PEN = 4` → `PEN_permille = 320` → `PEN = 0.32`（32%）。此时剩余 `24 − 4 = 20` 点分给其他属性。

> **`PEN_RATE = 0.08` 是整个系统的平衡支点，不是随手取的值。**
>
> **交叉点身份：** 纯 `p` 点 `POW` 与 `p` 点 `PEN` 互换、**其余属性全部固定**时，两者打平所需的敌方护甲是 **`A* = 1 / PEN_RATE`**——与 `B`、与投入点数无关。`PEN_RATE = 0.08` → 交叉点 **护甲 12.5**（逐位推导：`0.08·A = 1`，`floor` 在 `A=12.5` 处不改变结果；只有 p=12 撞 0.90 封顶时才失效）。
>
> **⚠️ 这条身份有前置条件，不能套到所有比较上。** 它只对**纯粹的 `POW ↔ PEN` 互换、其余属性完全相同**成立。§R6/AC14/15 的 fixture `{POW:10,SPD:10,PEN:4}` vs `{POW:14,SPD:10}` **SPD 相等（10 vs 10）**，正是纯换，身份适用——实测 TTK 在**护甲 12** 打平（19,000 = 19,000 ms），护甲 13 起 PEN 胜（19,000 vs 20,000），护甲 0 时稀有胜（10,000 vs 12,000）。但 **AC12** 的 fixture `{POW:12,SPD:8,PEN:4}` vs `{POW:14,SPD:10}` 动了 SPD（8 → 10），`A*=12.5` 在那里**不**适用，实测交叉点在**护甲约 10**（16,124 vs 16,500 ms），比身份预测得更早。
>
> | `PEN_RATE` | 交叉点 `A* = 1/PEN_RATE` | 评价 |
> |---|---|---|
> | 0.04 | **25** | 交叉点落在系统 4 安全区（band 2–3 护甲约 12–20）之外，破甲几乎永远无用 |
> | **0.08** | **12.5** | 交叉点在 band 2 护甲区间下缘，破甲是情境性选择 |
> | 0.12 | **8.33** | 交叉点前移，破甲在 band 1–2 就回本，成为通用解 |
>
> **让交叉点落在 band 2–3（护甲 12–20）的费率是区间 `0.050–0.083`，不是单点 0.08。** `0.08` 落在区间下缘，所以交叉点在 band 2 的底部而非中部；若系统 4 的典型护甲偏高，可上调 `PEN_RATE` 把交叉点推进 band 中部（旧文"0.08 是唯一"是错的）。
>
> **修订（2026-11-30）。** 旧文本的敏感度数字是错的：写"0.12 → 交叉点 6"（实为 **8.33**）、"0.04 → 26"（实为 **25**）。且旧版"25% 慢"与"32% 破甲"两个数不自洽——32% 破甲只花 4 点，对应平加少 4 点，无甲时应慢约 15%；要慢 25% 须花 6 点（48% 破甲）。现已改用交叉点身份表述，并补上前置条件与费率区间。
>
> **高护甲饱和边界（2026-11-30 改）。** `damage = max(1, POW − floor(armor×(1−PEN)))`。要区分两个不同的说法：
> - **"当前配装的伤害先触底 1"**：对 POW 26 / PEN 0.32，`floor(armor×0.68)` 在 **护甲 37** 时首次 ≥ 26 → 伤害 1。但这**不代表 PEN 失效**——同一护甲下把 PEN 提到 0.90 得 `floor(37×0.10)=3`，伤害 23。
> - **"PEN 再高也救不了"**（真正的死区）：需要 `floor(armor×(1−PEN_CAP)) ≥ POW`，即 `floor(armor×0.10) ≥ 26` → **护甲 ≥ 260**（且从护甲 250 起伤害已钉在 1–2）。
>
> 旧文把第一个说法写成"无论 PEN 多高伤害都是 1"，与自身前提（PEN 升高时 LHS 下降）矛盾。系统 4 应把护甲约束在**远低于 250** 的区间；`enemyArmor` 上限以系统 5 的安全表为准（band 1 约 20）。

### F4 — 派生算法

The derivation procedure is defined as:

```
# ── 0. 入口与纯性 ─────────────────────────────────────────────
deriveAffixes(baseId, rarity, ilvl, affixSeed):
    if rarity not in RARITY or baseId not in TABLE: return null   # 未知输入，见 Edge Cases
    if not isUint32(affixSeed): throw RangeError                 # 见下方 isUint32 定义

# ── 1. 确定性哈希（FNV-1a 32-bit，全整数运算，Math.imul）────
    h = 0x811C9DC5
    for i, token in enumerate([baseId, rarity, str(ilvl), str(affixSeed)]):
        if i > 0: h = fnvStep(h, 0xFF)          # 分隔字节，防拼接歧义（见下）
        for byte in utf8(token):
            h = fnvStep(h, byte)
    # fnvStep(h,b) = Math.imul(h XOR b, 0x01000193) >>> 0
    # 必须用 Math.imul + >>> 0：直接 (h^b)*0x01000193 会溢出浮点精度变负数

# ── 2. 一次性种子化 PRNG（makeRng，见 src/game/rules.ts:29）───
    rng = makeRng(h)              # 每次调用新建，绝不读系统 2 的 rngCursor
    # mulberry32 的 JS 导出名是 makeRng，不是 mulberry32；它做 seed|0（接受任意 uint32）

# ── 3. 选取 k（按稀有度切片后的权重，中值优先）────────────────
    k_max = K_MAX[rarity]                         # common1 rare2 epic3 legendary4
    w     = K_WEIGHTS.slice(0, k_max)             # [1,4,3,1] 切片后归一化
    k_roll= weightedPick(rng, w) + 1              # 1..k_max（一次 rng 抽取，累积减）

# ── 4. 构建该部位 + 稀有度的词条池（含 PEN 稀有度门与 k=1 门）──
    pool = SLOT_POOL[slot(baseId)]                # R7 的三张池子
    pool = [a for a in pool if (a != 'PEN' or RARITY_RANK[rarity] >= RARITY_RANK['epic'])]
    if k_roll == 1:                               # k=1 时剔除 PEN（R5/F4a：否则拆分集合为空）
        pool = [a for a in pool if a != 'PEN']
    k_eff = min(k_roll, len(pool))                # 池不足则钳位（如传奇武器 3 属性）

# ── 5. 无放回选属性，按池声明序返回（顺序决定点数归属！）──────
    attrs = chooseK(rng, pool, k_eff)             # Fisher–Yates 于池序副本，取前 k_eff，再按池序回排

# ── 6. 分配点数：每份 ≥1 且和恰为 B，PEN 受稀有度上限 ────────
    pen_max = PEN_MAX_POINTS[rarity]              # common/rare 0, epic 6, legendary 12
    split = randomComposition(rng, B, k_eff, cap=(indexOf('PEN', attrs), pen_max))
    # cap 只在 attrs 含 PEN 时生效；均匀星棒 + 具名采样（见 F4a）；
    # 先断言合法集合 |S| > 0，否则抛 RangeError（不得返回 undefined）

# ── 7. 折叠为结果（PEN 转整数千分比，余点已在 step 6 重分配）──
    result = {}
    for i, attr in enumerate(attrs):
        pts = split[i]
        if attr == 'PEN': result.PEN = min(900, pts * PEN_RATE)   # PEN_RATE=80
        else:             result[attr] = pts
    return result
```

> **`isUint32` 必须显式排除 `-0`。** 定义：`isUint32(x) = Number.isInteger(x) && x >= 0 && x <= 0xFFFFFFFF && !Object.is(x, -0)`。裸的 `Number.isInteger(x) && 0 ≤ x ≤ 0xFFFFFFFF` **会接受 `-0`**（`Number.isInteger(-0)===true`、`-0>=0===true`），使 AC4 要求的 `RangeError` 无法成立。

> **哈希必须带分隔符、且必须用 `Math.imul`。** (a) **分隔符**：无分隔的 token 拼接会碰撞——`[baseId,'rare','1','8841']` 与 `[baseId,'rare','18','841']` 产生同一字节流、同一哈希（实测均得 `891961850`）。在 token 间插入 `0xFF` 字节（合法 UTF-8 不会出现单独的 `0xFF`）即可区分。(b) **`Math.imul`**：`((h XOR b) * 0x01000193)` 的中间积超出 `Number.MAX_SAFE_INTEGER`，JS 会退化为浮点并给出**负数**（实测 `-468965076`），必须 `Math.imul(h^b, 0x01000193) >>> 0` 保持 32 位非负。

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `hash(...)` | uint32 | `0..2^32−1` | calculated（FNV-1a） | 四字段的确定性混合，**非负**（`spec` **不进入**哈希——它是叠加层，见 R1/R2） |
| `K_WEIGHTS` | int[4] | `[1,4,3,1]` | data file | k=1..4 的抽取权重，按 `k_max` 切片后归一化 |
| `K_MAX` | int[4] | `[1,2,3,4]` | constant | 稀有度 → k 上限 |
| `RARITY_RANK` | int map | common 0 / rare 1 / epic 2 / legendary 3 | constant | **稀有度门必须用整数比较**；`'rare' >= 'epic'` 在 JS 里是字符串比较且为 `true`，会让稀有武器掷出 PEN |
| `PEN_MAX_POINTS` | int[4] | `[0,0,6,12]` | data file | 稀有度 → PEN 分配点上限（R4） |
| `slot` | enum | weapon/armor/charm | calculated（`baseId` 前缀） | 装备部位 |
| `k_eff` | int | 1–`min(k_max, |pool|)` | calculated | 实际属性个数 |
| `split` | int[] | 每份 ≥1，和 = `B` | calculated | 每个属性分到的点数（**分配值，非折算值**） |

**Output Range:** 恰好 `k_eff` 个键，**分配点数之和恰为 `B = 24`**（PEN 的分配点计入，折算后另算）。

**Example（黄金向量）：** `baseId='weapon.01'`、`rarity='rare'`、`ilvl=1`、`affixSeed=8841` → 具体形状**必须在实现时用 golden-vector 锁定**（见 §Acceptance Criteria 的 AC25），不得手算，因为哈希与 PRNG 的具体输出取决于实现参数。

> **`split` 必须是"每份 ≥1 的整数组合"，不能是"逐个掷点"。** 逐个掷点会让某些掷法产生"某属性 0 点"，等于实际 k 变小但预算没满——违反 R5。数学上这是把 `B` 分给 `k` 个正整数，方案数 `C(B−1, k−1)`：`B=24, k=2` → 23 种，`k=4` → 1771 种。

#### F4a — `randomComposition` 的分布（此前未定，OQ5 在此解决）

**规定：均匀分布在所有"每份 ≥1、和 = B"的组合上（均匀星棒）。** 采样用**星棒计数 + 固定枚举序**，保证可复现：

```
randomComposition(rng, B, k, cap):
    # cap = (index, max) 仅在 attrs[index] 是 PEN 时传入；否则 None
    S = enumerateCompositions(B, k, cap)     # 每份 ≥1，和 = B，且第 index 份 ≤ max
    assert |S| > 0, "empty feasible set"     # 见下；绝不返回 undefined
    return S[floor(rng() * |S|)]             # rng() < 1，故索引必 ∈ [0,|S|)
    # 绝不"采样后再钳位"——那会消耗预算（违反 R5）

enumerateCompositions(B, k, cap):
    # 生成 (p1,…,pk)，p1 最外层、逐坐标升序（字典序），每份 ≥1，和 = B
    # (p1,…,pk) 的索引 = 该枚举序中的位置；同一 B、k、cap 下枚举结果确定
```

> **`|S| = 0` 必须被 `assert` 拦住（2026-11-30 修订）。** 旧版在 `k_eff=1` 且 `attrs=[PEN]` 时，把 24 点全压进一个受 6/12 上限约束的份——合法集合为空，`S[floor(rng()*0)] = S[0] = undefined`，`split` 变 NaN，静默击穿 R5。`k_eff=1` 时 PEN 已在 step 4 被剔除，正常路径不会触发；但数据文件把 `PEN_MAX_POINTS` 误设为 0（而 PEN 仍在池中）等情形仍会走到这里，所以 `|S|>0` 断言是必需的，且必须抛具名 `RangeError` 而非返回 `undefined`。

> **为什么是均匀而非"偏向均衡"（2026-11-27 决策）。** 均匀让 `{23,1}` 与 `{12,12}` 在 k=2 时等概率（各 1/23）。偏向均衡会削弱极端形状的价值，且让"形状是选择"变模糊。均匀分布明确、可测，AC 可用固定 seed 列表验证直方图。**注意"均匀"指"在组合上均匀"，不是"在 k−1 个均匀切点"上均匀**——后者的质量集中在 `{B/k,…}` 附近，是另一种分布，实现时必须用组合计数索引，不得用切点法。**PEN 的稀有度上限通过"在 cap 内枚举后再采样"实现，不是采样后截断**——后者会让超限点数蒸发，击穿 R5。

> **`chooseK` 必须按池声明序返回。** `zip(attrs, split)` 用属性**顺序**决定点数归属：`['POW','SPD']+[14,10]` 是 `{POW:14,SPD:10}`，`['SPD','POW']+[14,10]` 则是 `{SPD:14,POW:10}`。规范：`chooseK = Fisher–Yates(rng, pool 的副本) 取前 k_eff，再按池原序回排返回`——若返回 Set 或哈希序，同一 seed 在不同引擎会给出不同装备，违反 R2/R9。

> **全 PEN 空装不可出现（2026-11-30 修订）。** 旧文说"k=1 传奇武器约 1/9 是废品"。实际比例是 `P(k=1) × P(PEN|k=1) = 1/9 × 1/3 ≈ 1/27`，且现行规则在 `k=1` 时把 PEN 从池中剔除（step 4），所以该情形**根本不再产生**；`PEN_MAX_POINTS` 的 cap 与 F4a 的 `|S|>0` 断言是第二道防线。k≥2 时，传奇 PEN 至多 12 点，超过上限的点按 R5 重分配给其余属性。

#### F4b — 版本与迁移（2026-11-30 重写）

派生读取三样**非版本化**输入：物品表（`slot`/池）、`PEN_MAX_POINTS`/`K_WEIGHTS`、算法本身。任一改动会静默改写所有已存装备的形状——这正是 state-envelope 禁止的静默数据错。

**裁决：算法版本存于信封层（`schemaVersion` 旁），不是 `bag` 片。** 理由：`equipped` 是**独立片**（state-envelope `equipped` 归系统 8），装备的同一件物品也可能同时出现在 `bag` 与 `equipped`；把版本塞进 `bag` 片保护不到已穿装备。版本必须在**比任何片都高的层**，让 `bag` 与 `equipped` 共读同一数字。

**迁移只能是"重算 + 明确告知"，不能"大包内混版本"。** 由于 `deriveAffixes` 是纯函数（R2），它没有"旧算法"可调——一旦算法变，旧物品的形状定义就变了。两条不可兼得的路：(a) **快照**派生结果 = 把词条数组塞进存档，与 R1「词条不存」及字节预算冲突；(b) **静默重算** = 改变玩家已穿的属性而玩家不知情。选定：(b) 重算，**但迁移必须是一次性、显式的，并在回归摘要（系统 21）里告诉玩家"装备属性因规则更新重算"**——把"静默"变成"可见"。这与 state-envelope 的"失败不写"一致：迁移前先在内存里算出新旧形状，若玩家拒绝则整体放弃本次更新（回滚），绝不半写。

> **注意 `spec` 不参与这条迁移叙事。** `spec` 是玩家显式购买的形状，**重算不得覆盖它**——若算法更新改变了派生规则，带 `spec` 的物品仍按玩家的指定分配，只是其派生值随新规则重算。否则一次算法更新会静默抹掉玩家花 essence 买的东西。

> **AC（新增，见 AC28）：** 给一件 vN 装备写入 vN+1 的算法/表后，`load` 必须(a) 重算出确定的新形状，(b) 在回归摘要里登记"本次有 K 件装备重算"。不得出现"部分装备用旧规则、部分用新规则"的混合状态。

### F5 — 拆解价值

The dismantle value is **flat in MVP**（不按稀有度、不按形状，但按**出处**）:

`manualDismantleValue(provenance) = provenance == 'thisSession' ? 1 : 0.005` （本会话新拾取 1/件；跨回归背包物品按溢出价）
`overflowYield(acc, n) = { essence: floor((acc + n) / 200), remainder: (acc + n) mod 200 }` （整数累加器，0.005/件）

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `manualDismantleValue` | rational | 1 或 0.005 | data file（**系统 13 拥有最终值**） | 手动拆解一件的 essence；按 `provenance` 定价 |
| `provenance` | enum | thisSession / carriedOver | calculated（物品的 `pickedAt`，19 拥有） | 本会话新拾取 vs 跨回归留存 |
| `n` | int | ≥0 | calculated（溢出件数） | 本次溢出自动拆解的件数 |
| `acc` | int | 0–199 | **入参**（`essence.accumulator`，由调用方传入） | 溢出累加器余数，跨会话保留 |
| `overflowYield` | pure `(acc,n)→{int,int}` | — | calculated | 整数累加器：每 200 件记 1 essence，余数返回给调用方**写回**状态 |

**Output Range:** 本会话手动每件 **1**；跨回归手动每件 **0.005**；溢出每 **200** 件 **1**（即 0.005/件）。**只看来源与出处，不看稀有度、不看形状**（R8）。

**Example:** 拆解一件本会话传奇得 1 essence；拆解一件昨夜挂机留在背包里的传奇得 0.005（走累加器）。背包满时 2,050 件溢出产出 `floor(2050/200) = 10` essence + 余数 50。

> **`overflowYield` 必须是纯函数、单写者（2026-11-30 修订）。** 旧版签名只收 `n` 却在体内读 `essence.accumulator`——既违反 R2 纯度，又允许系统 18（离线重放）与系统 13（回归结算）各调一次、把同一批 `n` 记两遍。裁决：`overflowYield(acc, n)` 是**纯的**，只返回增量与余数；**系统 13 是 `essence.accumulator` 与 `essence.value` 的唯一写者**，每次溢出事件写一次：`{e, r} = overflowYield(acc, n); value += e; accumulator = r`。任一其它调用方只能读，不能写。

> **`acc` 的边界必须测：** `n=0`（无变化）；`n=199`（acc→199，得 0 essence）；`n=200`（acc→0，得 1）；两次 `n=30` 于 `acc=150`（第一次得 0、acc→180，第二次得 1、acc→10，合计 1，不是 2）。

> **出处定价是 R8 的机制部分（2026-11-30，见 R8）。** 本会话 1.0、跨回归 0.005 使"主动 > 缺席"成立；单靠"手动 vs 溢出"不够，因为挂机产出的 60 件也能手动拆。

> **裁决：扁平，以 systems-index 为准（2026-11-27）。** 旧版用稀有度阶梯 `{1,3,8,20}`，与本文件自身"溢出同价"及 `systems-index.md` 第 134 行（手动 1.0 / 溢出 0.005 / 采购 120）**三方矛盾**。稀有度阶梯会让 2,050 件/日的溢出产出约 5,000–6,000 essence/日（按 70/20/8/2 稀有度混合估算约 4,800/日——**该混合是假设，9 的掉落表未落笔**），而校准值是 **10.25**——一个 100× 以上的漏洞，直接摧毁 Pillar 6（"等更久必须无效"）。**被否决的方案：** 稀有度阶梯 `{1,3,8,20}`。若未来要重新引入，**必须**先重算 120 采购定价与 23× 主动/离线比值，并同步改本行、§Edge Cases 与 systems-index。

> **稳态日流量是 2,110，不是 2,050（2026-11-30 修订）。** 2,050 = 2,110 − 60 只是**第 0 天**（背包首次装满吸收 60 件）。稳态背包已满，溢出 ≈ 2,110/天 → 10.55 essence/天 → 11.4 天/采购。旧文 10.25 与 11.7 是首日数，已标为"day 0"。

### F6 — ilvl（存而不用）

`ilvl` 在 MVP **只被存储，不参与任何计算**。

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `ilvl` | int | 1–100 | data file（楼层 band） | 物品等级 |

**Output Range:** MVP 中 `deriveAffixes` **不读 `ilvl` 决定强度**（它只作为 `hash` 的输入，以防两件同 `affixSeed` 的不同 ilvl 装备掷出相同形状）。

**Example:** 两件 `affixSeed` 相同但 `ilvl` 为 1 与 15 的装备，形状**不同**——因为 `ilvl` 进了 hash——但**强度相同**（预算都是 24）。

> **ilvl 在 MVP 只是"形状扰动器"，不是进度轴（2026-11-27 澄清）。** 它进了 hash 却没有改变任何装备的强度，所以 §Dependencies 里"系统 29 必须让 ilvl 真的参与派生"这条义务 **在 MVP 未满足**——系统 29 不能宣称它已实现。这是有意的：MVP 三个 band 的词条池已由稀有度区分，再叠 ilvl 会让 15 层内的变化过密。
>
> **Alpha 才让 ilvl 解锁词条池（数字或池深）。** 概念文档：「ilvl 必须按 band 解锁新词条池，否则它只是'数字变大'的跑步机」。注意：**加深点数会破坏恒定预算**（R3），所以 Alpha 的 ilvl 增长轴只能走"解锁新词条/新属性"或"更高稀有度上限"，不能走"更多点数"。且 ilvl 一旦参与派生，就必须遵守 F4b 的 `affixAlgoVersion` 迁移。记入 §Open Questions（OQ2）。

## Dependencies

**上游：**

| 系统 | 硬/软 | 本系统要什么 |
|---|---|---|
| **5 attributes-and-derived-stats** | **硬** | 五个属性的名字与语义（POW/SPD/RES/VIT/HP）、破甲的位置（F1 的 `PEN`）、破甲上限 0.90、以及 `enemyArmor` 的安全上限（决定 `PEN_RATE` 的校准） |
| **2 counter-rng** | 硬（由 9 代持） | 一个可复现的 uint32 整数源，用于 `affixSeed`。本系统自己不调 RNG |

> **上游只有两个，且都已被设计。** 系统 5 已完成 GDD；系统 2 是纯技术系统（`rngCursor` 在信封里），本系统不需要它的 GDD 细节，只需要"`affixSeed` 从计数器 RNG 取一个 uint32"这条约定。
>
> **索引待补：** `systems-index.md` 系统 3 的 Depends On 列当前只列了 `attributes-and-derived-stats`，**漏了 counter-rng（2）**。本 GDD 依赖它是硬的（seed 来源），需回填索引。

**下游（8 个，索引里最多的）：**

| 系统 | 它读本系统的什么 | 本系统对它的义务 |
|---|---|---|
| **8 equipment-and-statblock** | `deriveAffixes(...)` | 纯函数，无缓存 |
| **9 loot-and-auto-pickup** | `makeItem(baseId, rarity, ilvl, seed)` | 不替 9 做掉落概率 |
| **11 chest-system** | 间接（经 9） | 无——11 不感知形状 |
| **13 essence-and-dismantle** | `manualDismantleValue(provenance)` / `overflowYield(acc, n)` | 扁平 + 按出处计价（R8/F5），不相乘稀有度 |
| **19 bag-cap** | 物品形状 | 形状必须紧凑（约 74 码元/件；带 `spec` 约 108 码元） |
| **27 durability**（Alpha） | `baseId` 指向的装备表行 | 表行必须能容纳耐久字段 |
| **28 crafting**（Alpha） | `deriveAffixes` 的确定性 | 必须能"重掷"（换 seed）而不改形状规则 |
| **29 ilvl**（Alpha） | `ilvl` 字段 | **MVP 只进 hash 扰动形状，不改强度**；Alpha 才必须真的参与派生（F6） |

**本系统明确不做的事：**
- 不决定掉落概率（→ 9）
- 不算属性值（→ 5）
- 不管背包容量（→ 19）
- 不管 essence 定价（→ 13 覆盖 F5 的数值，本系统只冻结"扁平 + 按来源"的形状）
- 不存盘（→ 1 的 `bag` 片由 19 写，形状由本系统定）

**双向一致性待办：**
- 系统 8、9、13、19 落笔时必须回指本系统，并复述 `deriveAffixes`、`makeItem`、`manualDismantleValue`/`overflowYield` 的签名。
- **系统 4 必须回填 `enemyArmor` 的实际 band 分布**——F3 的 `PEN_RATE=0.08` 是按"band 2–3 护甲落在 12–20"校准的（纯换交叉点 `A*=1/PEN_RATE=12.5`；AC14/15 那对 SPD 相等、实测打平在护甲 12，与身份一致）。若系统 4 定出别的分布，`PEN_RATE` 必须重算；护甲上限以系统 5 安全表为准（band 1 约 20），真死区在护甲 ≥ 260，远不可达。**这是完整 DPS×EHP 证明的前置——在系统 4/15 落笔前，本系统的最优解论证只是机制方向，不是最终校准。**
- **系统 5 的 OQ4 由本系统回答**：系统 5 的 OQ4 原文是"破甲词条的出现频率 / 典型 PEN 值"（不是"能否出"）。本系统已定：`PEN` 只在史诗以上出现（R4/R6），且只在武器槽。可提供的典型值：史诗 ≤ 48%（6 点）、传奇 ≤ 90%（12 点封顶）；纯换交叉点见 F3。
  > **修订（2026-11-30）：** 旧文把系统 5 的 OQ4 误述为"band 1 能出破甲吗"，并据此说"band 1 护甲安全上限 3"——**两处都错**。系统 5 的 OQ4 原文是"破甲词条的出现频率/典型 PEN 值"；band 1 的护甲安全上限按系统 5 的 Tuning Knobs 是**约 20**（属性池 41，49%），不是 3。
- **VIT 支配是系统 5 的缺陷（2026-11-30 联合发现，D2）。** 系统 5 的 `EHP = 10·HP·(VIT+50)/50` 使 VIT 被 HP 严格支配（基础值处 +1 HP = +12 EHP、+1 VIT = +2，6:1），护甲槽分给 VIT 的点是"税"。目标：VIT 的边际 EHP 进入 HP 的 2 倍以内。**在系统 5 修复前，本系统不宣称护甲槽"形状选择已被证明"。**
- **索引待办已解决（2026-11-30 核对）：** `systems-index.md` 系统 3 的 Depends On 列**已包含** `counter-rng`，本条旧待办已过时，删除。

## Tuning Knobs

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `SLOT_BUDGET` | 24 | data file | 18–30 | 装备主导游戏，加点与判断被淹没 | 装备无关紧要，Pillar 4 失去载体 |
| `PEN_RATE` | 80‰（0.08/点） | data file | **60–100‰** | 交叉点 `A*=1/PEN_RATE` 前移，破甲过易回本，成为通用解 | 交叉点后移出安全区，破甲永远无用 |
| `PEN_CAP` | 900‰（0.90） | constant（继承 5） | 800–950‰ | 接近 1 时护甲设计失效 | 高甲场景只能堆力 |
| `K_WEIGHTS` | `[1,4,3,1]` | data file | 中值权重 ≥ 两侧 | 传奇常见好形状，稀有失去意义 | 传奇常出坏形状，玩家觉得被坑 |
| `PEN_MAX_POINTS` | `[0,0,6,12]` | data file | 史诗 3–8、传奇 10–16 | 高稀有度破甲更强，情境性减弱 | 破甲到不了高甲区间，成死词条 |
| `SLOT_POOL_WEAPON` | `[POW,SPD,PEN]` | data file | 3–4 个 | — | — |
| `SLOT_POOL_ARMOR` | `[RES,VIT,HP,POW]` | data file | 3–5 个 | — | — |
| `SLOT_POOL_CHARM` | 全 5 属性 | data file | 必须 5 个 | — | 饰品失去"唯一全能"的地位 |
| `MANUAL_DISMANTLE` | 1 | data file（**系统 13 拥有**） | — | 拆解收益过高，随机掉落变成资源农场 | 拆解无意义，背包上限只剩防爆 |
| `OVERFLOW_YIELD` | 0.005（1/200 累加器） | data file（**系统 13 拥有**） | 0–0.0049 | 缺席可刷，Pillar 6 失效 | 溢出无收益，背包更早变成纯删除 |

> **修订（2026-11-27）关键改动：**
> - `SLOT_BUDGET` 18 → **24**（所有表格按 24 重算；见 §Formulas）。
> - `PEN_RATE`/`PEN_CAP` 改为整数千分比（见 F3），不再是浮点。
> - **新增 `PEN_MAX_POINTS`**（R4 的"浅/深破甲"终于有实现）。
> - `DISMANTLE_VALUES [1,3,8,20]` **删除**，改为扁平的 `MANUAL_DISMANTLE`=1 与 `OVERFLOW_YIELD`=0.005，归系统 13 拥有（见 F5，与 systems-index 一致）。

### 旋钮间的相互作用

1. **`PEN_RATE` 与系统 4 的 `enemyArmor` 分布强耦合。** 交叉点身份 `A* = 1/PEN_RATE`，与 `B` 和投入点数都无关。当前 `PEN_RATE = 0.08` → 交叉点 **护甲 12.5**，依赖"band 1 的护甲区间 8–16 把它装在中部"（band 0 全区间 < 12.5，破甲在那里恒为负资产）。若系统 4 把护甲整体压低 30%（`brute` 中位数变成 3.5/8.4/12.6），`PEN_RATE` 必须**上调**到约 `1/8.4 ≈ 0.119`（交叉点仍落在新区间中点）。**旧文写的 `0.056` 是算术错误，方向也写反了**——压低护甲需要更大的 `PEN_RATE`，不是更小的。**注意饱和区**：护甲过高时 `floor(armor×(1−PEN)) ≥ POW`，破甲价值反而归零。

2. **`SLOT_BUDGET` 与系统 5 的属性池耦合。** 预算 24 × 3 部位 = 72，对五属性基础池 **50** 点是 **144%**（若计入 band 1 升级点 19，则约 104%）。若 `SLOT_BUDGET` 提到 30（总 90 = 180%），系统 5 的 `enemyArmor` 安全上限也要跟着涨——否则护甲相对装备变弱，`PEN` 的价值下降。

3. **`K_WEIGHTS` 与稀有度感知耦合。** 若玩家抱怨"传奇不如稀有"，先查权重是否过于偏向 k=4。`[1,4,3,1]` 切片后 **k=2 在每档都是众数：稀有 80%、史诗 50%、传奇 44%**（不是全局 44%）。k=2 正是"伤害最优形状"。**此断言由 AC26 按稀分别验证**（旧文"k=2 占 44%"只对传奇成立）。

4. **`PEN_MAX_POINTS` 与 `PEN_RATE`、`PEN_CAP` 三者共同决定破甲天花板。** 传奇 12 点 × 0.08 = 0.96 → 钳 0.90；若把 `PEN_RATE` 降到 0.06，12 点只有 0.72，得抬 `PEN_MAX_POINTS` 才能重到 0.90。三者要一起调。

> **没有"词条数值随机浮动"。** 同一 `(baseId, rarity, ilvl, affixSeed)` 的点数是确定的整数。理由：浮动会让"这件装备多少点"不可比较，而玩家的核心判断是形状比较。概念的"词条是形状不是大小"要求形状可读，浮动会破坏可读性。

> **⚠️ 外置数据待落盘（2026-11-30 修订）。** 本表所有标 `data file` 的旋钮**当前不存在于任何数据文件**——`data/config.json` 只有 `seed/volume/speed`。按 `data-files.md` 的"无孤儿数据条目"规则，不应在代码引用它们之前预先写入。**第一个词条代码故事必须**把下列键加入 `data/config.json`。**标量用 `{value,min,max,step}`；数组用 `{value:[…]}`（无 min/step）**——旧文说"每个值形如 `{value,min,max,step}`"无法表示数组：
> - 标量：`slot_budget`=24、`pen_rate_permille`=80、`overflow_yield`=0.005
> - 数组：`k_weights`=[1,4,3,1]、`pen_max_points`=[0,0,6,12]
> - 池（字符串数组）：`slot_pool_weapon`=["POW","SPD","PEN"]、`slot_pool_armor`=["RES","VIT","HP","POW"]、`slot_pool_charm`=["POW","SPD","RES","VIT","HP"]
>
> 在此之前，本表的"来源"列应读作"**应来自数据文件**"。`PEN_CAP` 是继承系统 5 的 `constant`，不进本文件。现有 `seed: 1` 是裸数字，与新形状不符；**迁移时**把它改成 `{value:1}` 或视为历史遗留，由实现故事决定（记入 OQ4 同类待办）。

## Cross-References

| 引用处 | 引用对象 | 引用了什么 |
|---|---|---|
| §Overview 恒定预算 | `game-concept.md` 第 179 行 Pillar 4 条 1 | 「每部位有固定的属性预算，词条在预算内随机分配形状」 |
| §Overview 论点 | 本文件 §Player Fantasy + §Formulas F3 | 「最优解随目标移动」——**概念文档未含此论证，本文件补足** |
| R1 存储形状 | `game-concept.md` 第 389 行 | `{baseId, rarity, ilvl, affixSeed}` 原文 |
| R3/R4 稀有度模型 | `game-concept.md` 第 179 行 | 「传奇是形状不同，不是统一更大」 |
| F3 破甲折算 | `design/gdd/attributes-and-derived-stats.md` F1 | `damage = max(1, POW − armor×(1−PEN))` |
| F3 `PEN_CAP` | `design/gdd/attributes-and-derived-stats.md` R4 | 破甲加算上限 0.90 |
| F3 交叉点校准 | `design/gdd/attributes-and-derived-stats.md` Tuning Knobs | `enemyArmor` 安全上限表（band 1 约 20，非 3） |
| R10 五条义务 | `design/gdd/attributes-and-derived-stats.md` §Dependencies | 系统 3 必须履行的契约 |
| R8 / F5 拆解计价 | `systems-index.md` 第 134 行 | 「手动拆解 1.0/件，溢出 0.005/件，采购 120」——**扁平，非稀有度阶梯** |
| §Visual 光池参数 | `design/art/art-bible.md` §1 | 半径 9/12/15/18 px、柱高 **0/6/12/18**、粒子 **2/3/5/7** |
| §Visual 面板边框 | `design/art/art-bible.md` §2 状态 6 | 平/单/双/带冠（**与地面并行不共用**） |
| §Visual 颜色禁令 | `design/art/art-bible.md` §4.2 | 颜色永不作文字色 |
| §Visual 破甲标记 | `design/art/art-bible.md` §7.1 + §4.6 | 直角族字形、不在 `✕/✓/!` 集合、固定槽位、不倒角 |
| F6 ilvl 存而不用 | `game-concept.md` 第 669 行 | 「ilvl 必须按 band 解锁新词条池」 |
| §Game Feel 约 1 秒可读 | `design/art/art-bible.md` §2 状态 6 + §1 计数纪律 | 比较列对齐规则；每屏 ≤9 元素 1 秒数清 |

> **概念文档核对（2026-11-30）：** `game-concept.md` 第 124 行现已写「装备随稀有度解锁词条**选项**（形状，不是点数变大）」——与 R3 一致，旧待办"需订正第 124 行"已解决。

## Acceptance Criteria

### 存储与派生（R1, R2, R9）

1. **GIVEN** 一件装备 `{baseId:'weapon.01', rarity:'rare', ilvl:1, affixSeed:8841}`，**WHEN** 调用 `deriveAffixes` 两次，**THEN** 两次结果逐位相同。（Logic，`tests/unit/item-and-affix-model/`）
2. **GIVEN** 上述装备，**WHEN** 经过 `structuredClone` 往返后再派生，**THEN** 结果与往返前逐位相同。
3. **GIVEN** 一件装备，**WHEN** 检查其存储对象，**THEN** 它有**四个必填字段**（`baseId`/`rarity`/`ilvl`/`affixSeed`）与**一个可选字段 `spec`**，**没有词条数组**。（Logic）**AND** 未指定形状的物品 `spec` 为 `undefined` 或 `null`；**AND** 带 `spec` 的物品仍然**没有**词条数组——`spec` 存的是分配意图，不是派生值。
4. **GIVEN** `affixSeed` 为 `-1`、`1.5`、`2**32`、`2**53`、`1e21`、`NaN`、`Infinity`、或 **`-0`**，**WHEN** 构造装备，**THEN** 抛 `RangeError`，不产生默认值（`-0` 需由 `isUint32` 的 `!Object.is(x,-0)` 显式拒绝，裸的 `0 ≤ x` 会放过它）；**AND** `rarity` 或 `baseId` 不在表里时 `deriveAffixes` 返回 `null`（两种错误契约不同，分别断言）。（Logic）

### 预算恒定（R3, R5）

5. **GIVEN** 固定扫描 `affixSeed ∈ [0, 4095]` × `{weapon,armor,charm}` × `{common,rare,epic,legendary}`，**WHEN** 派生，**THEN** **分配点（`Σ split`，折算前）恰为 24**；**AND** 若形状含 PEN，`PEN_permille == min(900, penPoints × 80)` 是**另一条独立断言**。**不得**用折算后的 PEN 反推点数（`900/80=11.25` 非整数）。〔`split` 不在公开输出里：实现需提供 `deriveAffixesDebug` 或对 `randomComposition` 单测，见 AC7〕
6. **GIVEN** 一件传奇掷出 k=2，**WHEN** 与一件掷出相同 `{POW:14,SPD:10}` 的稀有装备比较，**THEN** 两者派生结果**逐位相同**——传奇无强度膨胀。（需用固定一对 seed 构造，见 AC25）
7. **GIVEN** 任意装备，**WHEN** 派生，**THEN** 没有任何属性点数为 0（`split` 每份 ≥1）。**AND** 直接单测 `randomComposition`：对 `B=24, k∈1..4` 的每个输出，每份 ≥1 且和为 24。
   > **新增：分布必须均匀，不只是合法。** 仅断言"每份 ≥1、和 = 24"无法区分均匀与切点法（切点法也满足）。加一条：**固定 `[0,9999]` seed 集、k=2 时，23 种拆分各出现约 10000/23 ≈ 435 次（χ² 在 α=0.01 通过），且 `{23,1}` 与 `{12,12}` 的次数相差不超过 2 倍**——这是"形状是选择"的前提，此前无任何 AC。

### 稀有度上限（R4）

8. **GIVEN** 一件普通装备（`k_max=1`），**WHEN** 在固定 seed 集 `affixSeed ∈ [0, 4095]` 上穷举派生，**THEN** 每次结果**恰好 1 个属性键**。（不得用随机 seed——违反 determinism 规则）
9. **GIVEN** 一件传奇武器（池 3 个属性），**WHEN** 在固定 seed 集 `[0,4095]` 上穷举，**THEN** **从不**出现 4 个属性键；**AND** 若观察 `k_eff = min(k_roll, |pool|)` 的钳位，须用导出的 picker 单测（公开 API 不返回 `k_roll`）。
10. **GIVEN** 一件传奇饰品（池 5 个属性、k_max=4），**WHEN** 在固定 seed 集上穷举，**THEN** (a) **存在**恰好 4 个键的 seed；(b) **没有** 5 个键的 seed。

### 破甲（R6, F3）

11. **GIVEN** 一件普通或稀有装备，**WHEN** 在固定 seed 集上穷举，**THEN** **从不出现** `PEN` 键（池过滤，非概率）。
12. **GIVEN** 一件带破甲的装备，**WHEN** 与同稀有度、同预算、不带破甲且**其余属性也相同**的装备比较，**THEN** 其平加属性点数**必然更少**（破甲吃预算）。例：传奇武器 `{POW:12,SPD:8,PEN:4}`（平加 20，合计 24）< `{POW:14,SPD:10}`（平加 24，合计 24）。**两件都必须满 24 点**（R5）；旧例 `{POW:10,SPD:4,PEN:4}` 合计仅 18，已修正。
13. **GIVEN** 传奇 `points_to_PEN = 12`，**WHEN** 派生，**THEN** `PEN_permille == 900`（`12×80=960 → 钳 900`），不是 960。（史诗 `points_to_PEN` 上限 6，不可能到 900）
14. **GIVEN** 一件 32% 破甲的传奇与一件无破甲的稀有，**WHEN** 在 `enemyArmor = 0` 目标上比较 TTK，**THEN** **稀有更快**（破甲是负资产）。〔Integration，依赖系统 5 F1/F2 + 系统 4 护甲目标；见 AC28 的 fixture〕
15. **GIVEN** 同样的两件，**WHEN** 在 `enemyArmor = 20` 目标上比较，**THEN** **传奇更快**（破甲回本）。〔Integration，同上〕

### 部位池（R7）

16. **GIVEN** 一件武器，**WHEN** 在固定 seed 集上穷举，**THEN** 属性键只能是 `POW`/`SPD`/`PEN` 的子集（普通/稀有排除 PEN）。
17. **GIVEN** 一件护甲，**WHEN** 在固定 seed 集上穷举，**THEN** 属性键只能是 `RES`/`VIT`/`HP`/`POW` 的子集，且**从不出现 PEN**。
18. **GIVEN** 一件饰品，**WHEN** 在固定 seed 集上穷举，**THEN** 每个键 ∈ `{POW,SPD,RES,VIT,HP}`；**AND** 大小 1–4 都出现，**大小 5 从不出现**（`k_max=4`），且**无 PEN**。（旧版"任意子集"字面包含不可能的 size-5，已改）

### 拆解（R8）

19. **GIVEN** `manualDismantleValue(provenance)`，**WHEN** 分别以 `'thisSession'` 与 `'carriedOver'` 调用，**THEN** 返回 1 与 0.005；**AND** 该函数**不接受 item/rarity/shape 参数**（类型层断言：扁平静态定价不看形状，R8）。替换旧版"两件不同形状返回相同值"——旧版对一个零参函数是无意义的。
20. **GIVEN** 溢出件数 `n` 与累加器 `acc`，**WHEN** 求 `overflowYield(acc, n)`，**THEN** 每 200 件产 1 essence、余数返回给调用方写回；`overflowYield(0, 2050)` → `{essence:10, remainder:50}`；`overflowYield(0,199)` → `{0,199}`；`overflowYield(0,200)` → `{1,0}`；**AND** 两次 `n=30` 于 `acc=150`：第一次 `{0,180}`、第二次 `{1,10}`，合计 **1**（不是 2——验证单写者、不双记）。且**手动 1.0 ≠ 溢出 0.005**，故意不同价。

### 与系统 5 的契约

21. **GIVEN** 任意派生的 `PEN_permille`，**THEN** 它 ∈ `[0, 900]`；**AND** 系统 5 的 F1 再次钳 `clamp(PEN,0,0.90)`，使 `damage = max(1, POW − floor(enemyArmor×(1−clamp(PEN,0,0.90))))`。〔Integration，依赖系统 5〕
22. **GIVEN** 任意派生的属性点数，**WHEN** 传入系统 5 的 F5 合成，**THEN** 最终属性 ≥ 1（不出现 0 或负）。〔Integration，依赖系统 5〕

### 与系统 9 的契约

23. **GIVEN** `makeItem(baseId, rarity, ilvl, affixSeed, spec?)` 是一个**纯装配函数**（校验并返回五字段，不做掉落概率、不调 RNG），**WHEN** 断言其签名只有这些数据参数，**THEN** 它无法访问 counter-RNG。**归属**：`makeItem` 由**系统 3 提供**、系统 9 调用（见 §States）；旧 AC23 说"给 makeItem 注入 counter-RNG stub"在纯参数签名下不可能，已改。若需要测"9 不替 3 生成 seed"，那是**系统 9 的 AC**。**AND** `spec` 省略时结果与 2026-12-07 之前的四字段版本**逐位相同**（迁移安全）。
24. **GIVEN** 固定 fixture 对 `(weapon.01, weapon.02)`，**两者 rarity='rare'、ilvl=1、affixSeed=8841 完全相同**，**WHEN** 派生，**THEN** 两者形状不同（`baseId` 进 hash）。**这是确定性 fixture，不是"任意 baseId 必有不同形状"的普遍断言**——两个不同 hash 可能映到同一形状，那是概率不是必然。

### 派生确定性（F4 — 新增）

25. **金色向量（golden vector）**：**GIVEN** 一组**逐一列出**的 `(baseId, rarity, ilvl, affixSeed)` 元组（≥8 个，覆盖四稀有度、三部位、PEN 与无 PEN），**WHEN** 调用 `deriveAffixes`，**THEN** 输出**逐位等于**锁定值。**锁值必须来自 F4 规格的独立复算，不是"首跑输出直接抄"**——首跑固化的向量只能防未来漂移，不能证明首跑本身符合规格；因此至少 1 个元组须是可手推的纯 POW/SPD 形状（chooseK 顺序与切片权重确定时形状可解析推导），用它校验"规格 vs 实现"。其余向量可首跑固化作回归锁。
26. **`K_WEIGHTS` 分布**：(a) **GIVEN** `K_WEIGHTS=[1,4,3,1]` 切片到 `k_max`，**WHEN** 单测 `weightedPick`，**THEN** k=2 的权重占比按稀有度分别为 **稀有 4/5=80%、史诗 4/8=50%、传奇 4/9≈44%**（不是全局 4/9——旧文"k_max≥2 时 4/9"对稀有/史诗是错的）；(b) **GIVEN** 固定 seed 集 `[0, 9999]`、**固定的传奇饰品**（池 5，k_eff=k_roll），**WHEN** 统计 k 分布，**THEN** k=2 占比 44% ± 3%，并用 step (a) 的三档比值复核。

### 阅读与展示（Game Feel / UI — 新增）

27. **GIVEN** **同两把武器** `{POW:24}`（k=1）与 `{POW:12,PEN:12}`（k=2，合计 24），**WHEN** 并排展示，**THEN** 固定网格中同一属性同 y 轴对齐；**AND** k = 已填充行数（1 行 vs 2 行）；**AND** 两卡在固定位置都标"24 点"；**AND** 破甲卡的 `%` 用独立单位子列、数值右对齐不位移。〔UI，依赖系统 25。**证据**：两张卡并排的截图须存入 `production/qa/evidence/`，UI 故事的门禁是留存截图，不是代码断言。〕

### 版本迁移与 ilvl（F4b / F6 — 新增）

28. **GIVEN** 一件按算法 vN 写入的已穿 + 在包装备，**WHEN** 把算法/表升到 vN+1 后 `load`，**THEN** 全部装备按新规则**重算**（不出现新旧规则混用），且回归摘要（系统 21）登记"本次有 K 件装备重算"。〔Integration，依赖系统 1/8/21；这是 state-envelope "禁止静默数据错"的落地点。〕
29. **GIVEN** 两件装备 `affixSeed` 相同、`ilvl` 分别为 1 与 15、其余相同，**WHEN** 派生，**THEN** 形状**不同**（`ilvl` 进了 hash）**但总点数相同（都是 24）**——F6 的"ilvl 存而不用、只扰动形状不改强度"必须被断言，否则系统 29 可能误以为 MVP 已实现 ilvl 强度轴。

### Integration 前置说明

> AC14/15/21/22/27/28 依赖尚未落笔的系统（5 已设计但无代码；1/4/6/21/25 Not Started）。它们**现在无法运行**，必须在相应系统落地后作为集成测试执行。系统 3 的纯函数 AC（1–13、16–20、23–26、29）可在 `tests/unit/item-and-affix-model/` 独立运行。**AC5/AC9 需 `deriveAffixesDebug` 或直接单测 `randomComposition`/`chooseK` 才能观察内部 `split`/`k_eff`**，否则不可运行。

### 已测未通过的已知风险（诚实记录）

- **AC 14/15 的交叉点**：`A*=1/PEN_RATE=12.5` 只对**纯 POW↔PEN 互换**成立；AC14/15 的 fixture SPD 相等（10 vs 10），正是纯换——实测打平在**护甲 12**（19,000 = 19,000 ms），护甲 20 时 PEN 明显胜（29,000 vs 43,500 ms），与身份一致。会偏离身份的是 **AC12** 那对（SPD 8 vs 10，实测交叉点在护甲约 10）。真死区（PEN 再高也救不了）需护甲 ≥ 260。**完整 DPS×EHP 胜负裕度证明阻塞于系统 4/15。**
- **`K_WEIGHTS=[1,4,3,1]` 未经试玩验证，且存在 EV 反转。** 稀有掷出伤害最优 k=2 的概率 80%、传奇仅 44%（见 §Player Fantasy 的 D1 警告）——传奇作为通用伤害件的 EV 略差，换来的是破甲解与形状宽度。若 Stage A 实测传奇在主模目标上 EV 低于稀有，奖励循环会惩罚玩家，届时必须改机制。（现由 AC26 锁定分布）
- **部位池的属性数不等（3/4/5）会让饰品天然更"有趣"。** Stage A 试玩需观察三部位的换装频率。
- **纯生存轴的最优是 k=1（max-per-k），且受系统 5 的 VIT 支配所累。** "堆生存"时低稀有度反而更好；护甲槽里 VIT 是税（+1 VIT = +2 EHP，+1 HP = +12）——这是**系统 5** 的缺陷，已升级为联合发现，本系统不宣称护甲槽形状选择已证明。需 Stage A 观察。



<!-- floor-and-boss-definitions.md -->
## Summary

`floor-and-boss-definitions` 是**两张只读数据表**：`FloorDefinition`（15 行，每层一行）与 `BossDef`（3 行，每面墙一行）。它没有任何上游、没有任何写入路径、没有随机、没有时钟——它是规则的目录，不是一段玩法代码。

它是系统 3 与系统 5 点名阻塞的那张表的**唯一所有者**：敌人护甲按 band 的分布（决定系统 3 的破甲交叉点是否真的落在情境性区间）、来袭破甲 `incomingPEN`（让「Boss 的破甲穿透了你的防御」从一句话变成真机制）、控制敌人的分布（让韧从第一层起就不是死属性）、以及 `levelCap = 20 + 10 × bandIndex`（Pillar 6 的落地之一）。它还拥有三面墙的轴：Boss 5 考**耐力**（撑住）、Boss 10 考**续航**（压过回血）、Boss 15 **两者都考**。

**它只被读，不被写。** 上游为零；下游七个（6、7、10、15、16、23、24），全部尚未落笔——因此本 GDD 的跨系统契约都是**临时的**，§Dependencies 逐条记了欠账。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None` (zero upstream)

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

**为什么 `PEN = 0`。** 见证配装全部不带破甲词条——这是**保守**读法：带破甲只会提高 `playerDamage`，让"过"更容易、"败"更难。**墙的设计必须在不依赖破甲的前提下成立**，否则 band 0–1（不出 PEN 装）的玩家会在自己的 band 墙前无解。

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
- **`PEN = 0` 是保守假设。** 带破甲词条的配装会提高 `playerDamage`；AC31–34 不带 PEN，所以"过"的结论偏保守、"败"的结论偏宽松。**真实配装带 PEN 时互逆余量可能更窄**（非 PEN 方向的组合空间更大），Stage A 必须带 PEN 重跑。
- **AC30、AC37 无法在 GDD 阶段关闭**，必须靠 Stage A 的 debug 时间跳。
- **`axis` 只有三个取值，art bible 只定义两种剪影语汇。** `endurance` 靠比例、`dual` 靠叠加，两者都不新增语汇但都是新读法。若 23/24 实现时判定不可读，必须回到 §R7 的裁定，而不是在美术层私自加第三种形状——那会让 `axis` 与剪影失去一一对应。
- **`endurance` 墙的"打不死"是数据哨兵（`hp = 0`），不是引擎特性。** 若系统 15 或 6 把 `hp = 0` 解读成"零血目标 = 立即击杀"，测试会看到这面墙"秒过"。**加载期校验（AC8）是唯一的防线，必须在实现时第一条写。**


<!-- attributes-and-derived-stats.md -->
## Summary

`attributes-and-derived-stats` 是五个原始属性（力 POW / 速 SPD / 韧 RES / 体 VIT / 生命 HP）与它们派生出的战斗数值之间的**唯一换算处**。它不持有装备、不结算战斗、不做 Boss 判定——它只回答一个问题：**给定五个数字，伤害、攻速、护甲减伤、最大生命、减控各是多少。**

它是索引里五个零依赖系统之一，也是**唯一同时被攻击侧和防御侧消费的系统**：系统 6（战斗结算）读它算伤害与挨打次数，系统 8（配装）写它，系统 15（Boss 检验）用它构造墙。三个系统读同一份派生值，所以这里定错一个系数，三条路径一起错。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: None (zero upstream)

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

## Formulas

### F1 — 每击伤害（含护甲与破甲）

The per-hit damage formula is defined as:

`damage = max(1, POW − floor(enemyArmor × (1 − clamp(PEN, 0, PEN_CAP))))`

其中 `PEN_CAP = 0.90`（见 §Tuning Knobs）。`PEN` 先钳到 `[0, 0.90]` 再参与运算——这条钳制是 AC5 的核心（未钳时 `PEN=1.0` 与 `PEN=2.0` 会给出不同结果）。`floor` 只作用在 `enemyArmor × (1 − PEN)` 上，保证 `damage` 恒为整数（R9 / C-3）。

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `POW` | int | 1–200 | calculated（基础 + 加点 + 装备，见 F5） | 玩家当前力值 |
| `enemyArmor` | int | 0–60 | data file（`FloorDefinition` 的怪行） | 该敌人的护甲值 |
| `PEN` | rational | 0.00–0.90 | calculated（装备破甲词条之和，加算） | 破甲百分比 |
| `damage` | int | 1–200 | calculated | 每击造成的伤害 |

**Output Range:** 1 到 `POW`。`PEN=0` 且 `enemyArmor=0` 时取上界；`POW ≤ enemyArmor×(1−PEN)` 时取下界 1。

**Example:** `POW 12`、`enemyArmor 4`、`PEN 0` → `max(1, 12 − floor(4)) = 8`。同一目标换上 `PEN 50%` 的装备 → `max(1, 12 − floor(4×0.5)) = max(1, 12 − 2) = 10`，**伤害 +25%**。

> **为什么破甲用「护甲 ×(1−PEN)」而不是「伤害 ×(1+PEN)」。** 后者会让破甲对**无甲目标**也有效，于是它是一个无条件的乘数——那是"更大的数字"，不是形状。前者在 `enemyArmor=0` 时**精确地零收益**（实测：护甲 0 时破甲 0% 与 90% 的 TTK 完全相同）。这条性质是破甲作为 Pillar 4 情境性词条成立的全部依据。

**破甲的情境价值（实测，`POW 12 / SPD 10`，400 HP 目标）：**

| 敌人护甲 | 破甲 0% | 破甲 50% | 收益 |
|---|---|---|---|
| **0** | 34,000 ms | 34,000 ms | **0.0%** ← 完全死值 |
| 2 | 40,000 ms | 37,000 ms | 7.5% |
| 6 | 67,000 ms | 45,000 ms | 32.8% |
| 12 | 400,000 ms | 67,000 ms | **83.2%** |

### F2 — 攻击间隔

The attack period formula is defined as:

`atkPeriodMs = clamp(ceil(10000 / SPD), 200, 2000)`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `SPD` | int | 1–200 | calculated（见 F5） | 玩家当前速值 |
| `atkPeriodMs` | int | 200–2000 | calculated | 两次攻击之间的毫秒数，恒为整数 |

**Output Range:** 200 ms（`SPD ≥ 50`，每秒 5 刀，上限）到 2000 ms（`SPD ≤ 5`，每秒 0.5 刀，下限）。

**Example:** `SPD 10` → `ceil(10000/10) = 1000 ms` = 1.00 刀/秒。`SPD 12` → `834 ms` = 1.20 刀/秒。

> **为什么是 `10000/SPD` 而不是 `1000/SPD` 秒。** 整数毫秒让「10 秒内打了几刀」是一个整数计数，不需要浮点累加。系统 18 用 1 秒 tick 重放时，累积毫秒是精确整数运算——这是 C-3（离线/在线一致）的直接要求。`SPD=10` 给出 1000 ms，让基准值 10 对应"每秒一刀"这个直觉锚点。

**为什么上下限是 200 / 2000：**
- **200 ms 上限**：`SPD 50` 之后每 1 点速只缩短不到 4 ms，收益趋零。不设上限则速 在后期变成"无限 DPS"，且 60 fps 下单帧内多刀会让动画失去意义。
- **2000 ms 下限**：防止 `SPD=1` 时 `10000/1 = 10000 ms`（10 秒一刀），让极端配装不至于完全不可玩。

> **`ceil` 的副作用与它是故意的。** `SPD 23` → 435 ms 而非 434.78——取整让速 在高值区间出现"1 点换 0 ms"的阶梯。这是可接受的（比浮点累积便宜得多），但它意味着**速 的边际收益不是光滑的**，调参时必须按整数点测量而非按公式微分。记入 §Edge Cases。

### F3 — 护甲减伤与有效生命（含来袭破甲）

The damage reduction formula is defined as:

```
armor    = VIT × ARMOR_PER_VIT                 (默认 1)
effArmor = max(0, floor(armor × (1 − incomingPEN)))
DR       = min(ARMOR_CAP, effArmor / (effArmor + ARMOR_K))   (默认 K=50, CAP=0.75)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `VIT` | int | 1–200 | calculated（见 F5） | 玩家当前体值 |
| `ARMOR_PER_VIT` | int | 1 | constant | 每点体提供的护甲 |
| `armor` | int | 1–200 | calculated | 玩家护甲值 |
| `incomingPEN` | rational | 0.00–0.90 | data file（系统 4 的怪行） | 敌方破甲百分比 |
| `effArmor` | int | 0–200 | calculated | 破甲后的有效护甲（**先 floor，保证整数**，见 R9） |
| `ARMOR_K` | int | 50 | constant | 递减曲线的半衰常数 |
| `ARMOR_CAP` | rational | 0.75 | constant | 减伤硬封顶 |
| `DR` | rational | [0, 0.75] | calculated | 减伤比例，**永不超过 75%** |

**Output Range:** `[0, 0.75]`。`effArmor=0` → 0%；`effArmor=50` → 50%；`effArmor=150` → 75%（封顶）。**数学上永不到达 100%**，所以不存在"护甲堆到等于怪物攻击就无敌"的退化解。

**Example:** `VIT 10` → `armor 10`；`incomingPEN 0` → `effArmor 10` → `DR = 10/60 = 16.7%`。同一玩家遇破甲 50% 的 Boss → `effArmor 5` → `DR = 5/55 = 9.1%`。

**由此得到的有效生命：**

`EHP = maxHp / (1 − DR) = (HP × HP_PER_POINT) / (1 − DR)`

> **为什么护甲用递减百分比而非纯减法。**
>
> 纯减法 `受伤 = 怪物攻击 − 护甲` 会在 `护甲 ≥ 怪物攻击` 时受伤归零——**完全免疫**，与 Pillar 1「不死，只退」直接冲突（实测：生命100、怪攻20，护甲19 能扛 100 击、护甲20 变 ∞）。且同一个护甲值对弱怪是神、对强怪是废，价值随敌人波动 8 倍。
>
> 递减百分比 + 封顶让护甲对任何敌人都有效、且永不到顶：护甲 100 → 67%，护甲 150 → 75%，再高也只到 75%。「护甲越高收益越小」的自然曲线保留了，但不再有悬崖。
>
> **改版删除了原 F3 的 `DR = RES/(VIT+RES)`。** 那个式子让 `EHP = 10×(VIT+RES)`，韧与体只取决于和、**完全等价**（原文件的致命缺陷）。现在韧走减控（F7/R11）、体走护甲（F3）、生命走血量（F4），三条独立通道互不塌缩。

### F4 — 最大生命

The vitals formula is defined as:

`maxHp = HP × HP_PER_POINT`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `HP` | int | 1–200 | calculated（见 F5） | 玩家当前生命值属性 |
| `HP_PER_POINT` | int | 10 | constant | 每点生命提供的最大生命 |
| `maxHp` | int | 10–2000 | calculated | 最大生命 |

**Output Range:** 见上表。

**Example:** `HP 10` → `maxHp 100`。`HP 30` → `maxHp 300`。

> **本改版删除了每秒回复（`regenPerS`）。** 原设计里体同时给生命和回复，导致体在长战永远强于韧、且 band 3 腐蚀（回复减半）专门惩罚体——这条塌缩正是改版要修的。现在生命只给血条，单位时间内的生存就看「血条 ÷ 每击受伤」；「回血快」这条捷径没有了，防御决策回到「我该堆护甲还是堆血」。


### F5 — 属性合成（含百分比加算）

The attribute composition formula is defined as:

`attr = max(1, floor((base + Σflat) × (1 + Σpct)))`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `base` | int | 8–30 | data file（初始属性表） | 该属性的基础值 |
| `Σflat` | int | 0–200 | calculated（升级点 + 装备平加词条） | 所有平加之和（**≥ 0**：本作不做负词条，见 §Edge Cases） |
| `Σpct` | rational | 0–3.0 | calculated（装备百分比词条之和，**加算**） | 所有百分比之和（**≥ 0**：百分比词条 Alpha 才引入，见 §Edge Cases） |
| `attr` | int | 1–200 | calculated | 最终属性值，进入 F1–F4/F7 |

**Output Range:** 1 到约 200（在 MVP 数值范围内）。`max(1, ...)` 保证属性永不为 0 或负（否则 F2 除零、F3 的 `VIT+` 派生无意义）。**实现必须再加一道上钳 `min(200, ...)`**——`max(1, floor((base+Σflat)×(1+Σpct)))` 本身没有上界（理论最大 `(30+200)×4=920`），钳到 200 才能守住 R9 与 F1/F2 声明的 1–200。MVP 内 `Σpct=0`，实际上界为 `30+200=230`，仍略超 200，所以上钳是必要的而非装饰。

**Example:** 基础力 `12`、装备 `+3 力`、10 条 `+5% 力` → `floor((12+3) × (1+0.50)) = floor(22.5) = 22`。

> **加算 vs 乘算：同一组词条的差距。** 上例加算得 22。若乘算（`1.05^10`）则得 `floor(15 × 1.629) = 24`。差距随词条数指数拉开：20 条 +5% 时加算 `15×2.0=30`、乘算 `15×2.65=39`。**乘算会让"多穿词条"本身成为强度来源**，稀有度越高的装备自动越强——那正是 Pillar 4 拒绝的"统一更大"。

**`floor` 而非 `round`**：向下取整让玩家不会因为"差 0.4 点"而白高兴。且它让 `Σpct` 的效果在整数边界上可预测（`+5%` 在 `POW 20` 时精确给出 +1，在 `POW 19` 时给 0）。

### F6 — 五个属性的边际价值（互不塌缩的证明）

这是本系统成立的**验收式**——若某些属性可互相替代，Pillar 4 在数学上就失败了。

| 投入 1 点 | 主要增益 | 作用于 |
|---|---|---|
| **力 POW** | 每击伤害 `+1`（→ DPS ∝ `+1/period`） | 攻击侧 |
| **速 SPD** | 攻击周期变短（DPS ∝ `POW × Δ(1/period)`） | 攻击侧 |
| **韧 RES** | 减控 `+Δcc`（缩短被控时长） | 防御·减控 |
| **体 VIT** | 护甲 `+ARMOR_PER_VIT` → 减伤 `+ΔDR` | 防御·护甲 |
| **生命 HP** | 最大生命 `+HP_PER_POINT` | 防御·血量 |

**边际增量的量级（基础 `POW12/SPD10/RES8/VIT10/HP10`，各 +1，参考敌人 攻20/护甲4）：**

```
+1 力:   每击伤害 8 → 9               (存活/输出曲线随怪护甲移动)
+1 速:   攻击间隔 1000 → 910 ms
+1 韧:   减控 16.7% → 18.4%           (对 3 秒眩晕：2500 → 2449 ms)
+1 体:   护甲 10 → 11，减伤 16.7% → 18.0%（存活时间 +1.67%）
+1 生命: 最大生命 100 → 110（存活时间 +10%）
```

**三条防御轴互不塌缩的证明：**

存活时间 `T = maxHp / (怪物攻击 × (1 − DR))`。

- **生命是分子**（线性：`+10 HP` → `+10%` 血条 → `+10%` 存活时间，与护甲无关）。
- **护甲在分母的非线性处**（`DR = A/(A+50)`：护甲 10→11 只把减伤从 16.7% 抬到 18.0%，**存活时间仅 +1.67%**；护甲 100→110 也只 +6.67%）。
- **减控是独立的时间轴**（只影响被控期间，不影响挨打间隔的生存）。

三者不能互换：把「+1 体」和「+1 生命」对调，存活时间不同；把「+1 韧」换成任何别的点，被控时长不变。**这就是改版前缺的东西**——改版前 `EHP=10×(VIT+RES)`，韧与体任何组合只要和相同就完全等价。

**攻击侧与防御侧不宣称"数值相等"**（那是单位错误：DPS 与 EHP 不可比）。本系统只保证：**每条轴对其面对的情境是有效且唯一的**，具体权重由 Stage A 的敌人分布校准。原文件那句「每点 +10 EHP 或 +1 DPS」已删——它把不可比的单位并列，是错的。

> **已知的感知风险（诚实记录）**：韧（减控）的高度依赖系统 4 是否定义控制敌人。若 band 1 没有会眩晕的怪，韧在前 5 层就是死点——这与原 OQ2 同性质，已记入 §Open Questions，必须由 Stage A 实测。

### F7 — 减控（韧的唯一职责）

The crowd-control reduction formula is defined as:

```
ccReduction  = min(CC_CAP, RES / (RES + CC_K))              (默认 K=40, CAP=0.80)
stunMs_eff   = ceil(stunMs_base × (1 − ccReduction))         ← 展示/参考式

实现用整数安全式（与之等价，且守住封顶）：
CC_CAP_PCT   = 80                                            (整数百分比 = CC_CAP×100)
stunMs_eff   = max( ceil(stunMs_base × (100 − CC_CAP_PCT) / 100),
                    ceil(stunMs_base × CC_K / (RES + CC_K)) )
```

> **为什么必须带 `max(...)`、不能只写 `ceil(stunMs_base × CC_K / (RES + CC_K))`。** 后者在 `RES > 160`（封顶生效后）会继续下降：`RES 200` 给 500ms、`RES 400` 给 273ms——**击穿 20% 地板、违反"永不完全免控"**。`max` 的第一项就是地板 `stunMs_base × (1 − CC_CAP)`，用整数 `×20/100` 算，避开 `1 − 0.8 = 0.1999...` 的浮点残差。`ccReduction` 仅用于展示（"减控 33%"）。

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `RES` | int | 1–200 | calculated（见 F5） | 玩家当前韧值 |
| `CC_K` | int | 40 | constant | 递减曲线的半衰常数 |
| `CC_CAP` | rational | 0.80 | constant | 减控硬封顶 |
| `stunMs_base` | int | — | data file（系统 4 的怪行） | 敌方控制的原始时长（整数毫秒） |
| `ccReduction` | rational | [0, 0.80] | calculated | 减控比例 |
| `stunMs_eff` | int | — | calculated | 实际被控时长（整数毫秒） |

**Output Range:** `ccReduction ∈ [0, 0.80]`，`stunMs_eff ≥ 20% × stunMs_base`。**韧永不完全免控**，所以控场始终是威胁。

**Example:** 3 秒眩晕（`stunMs_base=3000`）、`RES 20` → `ccReduction = 20/60 = 33%` → `stunMs_eff = 2000 ms`。`RES 80` → 67% → 1000 ms。`RES 160` → 80%（封顶）→ 600 ms。

> **整数毫秒的理由与 F2 相同**：C-3 要求离线与在线逐位一致，眩晕时长若用浮点秒会累积误差。`ceil` 让结果恒为整数。
> **韧的成立前提是"有控制"。** 若系统 4/10 不定义会眩晕的敌人，`RES` 就是死属性——这是本改版最大的待验证风险，见 §Dependencies 与 §Open Questions。

## Dependencies

**上游：无。** 本系统零依赖，是索引里五个零依赖系统之一（其余四个：1 状态信封、2 计数器 RNG、4 楼层定义、3 物品词条）。它的五个输入全部来自数据文件或本系统自己的常量，没有任何一个需要先读另一个系统的输出。

> **零上游是刻意的，不是巧合。** 属性系统若依赖任何系统（例如"依赖装备才能算出属性"），它就无法在 Stage A 的纯规则原型里独立测试，也无法成为系统 6 的稳定地基。系统 8 负责把装备合成五个整数，**那是一个调用方，不是依赖**：本系统可以被调用 100 次、每次用不同的五个数字，它不知道也没必要知道这些数字从哪来。

**下游（本系统 → 他们）：**

| 系统 | 关系的硬/软 | 数据接口 |
|---|---|---|
| **6 combat-resolution** | **硬** — 没有派生值就没有战斗 | 入：`damage(POW, enemyArmor, PEN)`、`atkPeriodMs(SPD)`、`maxHp(HP)`、`DR(VIT, incomingPEN)`、`ccReduction(RES)` 与 `stunMs_eff(RES, stunMs_base)`。出：无（6 消费完就结束） |
| **8 equipment-and-statblock** | **硬** — 8 必须产出本系统能吃的五个整数 | 出：`{POW, SPD, RES, VIT, HP}` 五个整数 + `PEN` 一个有理数。8 **不得**输出派生值 |
| **15 boss-build-check** | **硬** — 墙的构造条件由派生值定义 | 入：玩家的一整套派生值 + Boss 的 `{armor, hp, damage, period, incomingPEN, stun, requiresAxis}` |
| **17 failure-diagnosis** | 软 — 17 读 15 的 evidence，不直接读本系统 | 间接：17 的"失败的轴"必须能映射回五属性之一 |
| **18 offline-simulation** | **硬** — C-3 要求它重放本系统 | 入：同样的纯函数，1 秒 tick。**18 不得自己实现属性数学** |
| **25 vue-panels**（Stage B） | 软 — UI 只展示不计算 | 入：五个派生值 + 五个原始值 |

**反向义务（本系统要求他们做的）：**

- **系统 3（物品词条）必须保证**：破甲是百分比且加算上限 0.90；百分比词条加算不相乘；百分比以整数千分比存储；同一属性上不同时出现正负百分比词条；词条池包含五属性（含 `HP`）。
- **系统 4（楼层定义）必须保证**：
  - 每层敌人的 `armor ≥ 0`，且护甲落在 §Tuning Knobs 的安全表内（否则最优解退化为"速归零"）。
  - 提供 `incomingPEN ∈ [0, 0.90]`（打我方的破甲）——这是「Boss 破甲穿透防御」诊断成立的硬前提。
  - **每个 band（至少 band 2–3）至少定义一个会眩晕的敌人**，并提供其 `stunMs_base`——这是韧（减控）不以死属性存在的硬前提。**缺失则韧在该 band 无意义。**
- **系统 6（战斗结算）必须保证**：设置战斗时长上限，或让 Boss 有递增伤害。否则高防配装可能在低 DPS 下永不落败（见 §Edge Cases）。
- **系统 14（随从）必须保证**：随从的属性独立计算，不继承玩家的 `Σpct`。

**本系统明确不做的事：**

- 不生成装备、不决定词条池（→ 3）
- 不合成 `StatBlock`（→ 8）
- 不结算战斗、不判断胜负、不产生控制效果（→ 6、4）
- 不存盘（→ 1 的 `equip` 片由 8 写）
- 不读时钟、不用随机数

**双向一致性待办：** 系统 6、8、15、17、18 的 GDD 落笔时，必须在各自的 Dependencies 里回指本系统，并复述上表的接口。若任何一方引入本系统之外的第六个原始属性，或改变 `incomingPEN`/`stun` 的归属，必须回到这里改 F1–F7 并重跑 F6 的互不塌缩证明。

## Tuning Knobs

每个值都是**初始值，待 Stage A 实测校准**，不是结论。标注 `data file` 的必须外置到配置，标注 `constant` 的是刻意例外（改动需要重跑本 GDD 的 F6 互不塌缩证明）。

| 旋钮 | 当前值 | 来源 | 安全范围 | 调高的后果 | 调低的后果 |
|---|---|---|---|---|---|
| `BASE_POW` | 12 | data file | 8–16 | 开局偏攻，防御轴的相对价值下降 | 开局打不动有甲怪 |
| `BASE_SPD` | 10 | data file | 8–16 | 开局 DPS 偏高，力 的价值被速 掩盖 | 开局节奏拖沓，1 秒以上一刀 |
| `BASE_RES` | 8 | data file | 6–16 | 开局减控强，控制敌人显得无用 | 开局被控到死，band 1 就卡 |
| `BASE_VIT` | 10 | data file | 8–16 | 开局护甲高，减伤起步快 | 开局护甲低，被秒风险 |
| `BASE_HP` | 10 | data file | 6–16 | 开局血厚，战斗时长拉长 | 开局一刀被秒，Pillar 1 受威胁 |
| `HP_PER_POINT` | 10 | constant | 8–12 | 生命单点价值过高（生命支配护甲） | 血条太短，护甲相对过强 |
| `ARMOR_PER_VIT` | 1 | constant | 1–2 | 体单点护甲过高，减伤起步太快 | 体太弱，生命与护甲失衡 |
| `ARMOR_K` | 50 | constant | 30–80 | 减伤曲线更陡，护甲前几点收益更高 | 减伤更平，需更多护甲才见效 |
| `ARMOR_CAP` | 0.75 | constant | 0.60–0.90 | 接近 1 时护甲接近无敌，Pillar 1 受威胁 | 高护甲不够看，后期堆护甲无意义 |
| `CC_K` | 40 | constant | 25–60 | 减控曲线更陡，韧前几点收益更高 | 减控更平，需更多韧才见效 |
| `CC_CAP` | 0.80 | constant | 0.60–0.90 | 接近 1 时韧接近免控，控场失去威胁 | 减控不够看，堆韧无意义 |
| `ATK_RATE_BASE` | 10000 | constant | 固定 | — | — |
| `ATK_PERIOD_MIN` | 200 ms | data file | 150–400 | 速 上限更高，60 fps 下可能一帧多刀 | 速 太早到顶，后期收益归零 |
| `ATK_PERIOD_MAX` | 2000 ms | data file | 1500–3000 | 极端低配装完全不可玩 | 低配装仍有节奏，速度下限失去保护意义 |
| `PEN_CAP` | 0.90 | constant | 0.80–0.95 | 接近 1.0 时我方护甲穿透过强，系统 4 的护甲设计变成装饰 | 破甲在高甲场景不够力，退化到"只能堆力" |
| `PCT_STORAGE_SCALE` | 1000 | constant | 固定 | — | — |

### 旋钮之间的相互作用（改一个会让另一个失效）

1. **`ARMOR_K` 与 `ARMOR_CAP` 共同定义护甲曲线**。`K` 决定"多快接近封顶"，`CAP` 决定"封顶多高"。二者一起调，不要单独动——单独降 `K` 会让护甲过早撞封顶（等于变相降低上限）。

2. **`HP_PER_POINT` 与 `ARMOR_PER_VIT` 互相牵制生命/护甲的平衡**。存活 `= maxHp/(atk×(1−DR))`：生命走分子、护甲走分母。把 `HP_PER_POINT` 调高会让生命支配护甲、反之亦然。**改一个必须重测 F6 的三轴互不塌缩。**

3. **`CC_K` 与 `CC_CAP` 定义减控曲线**，关系同护甲。韧的"值不值"取决于控制敌人的出现频率（系统 4）——`CC_K/CAP` 只能调曲线，调不了"有没有控制可减"。

4. **`ATK_PERIOD_MIN` 与 `BASE_SPD` 绑定**。`BASE_SPD=10` 时上限 200 ms 对应 `SPD 50`，即 5 倍基础值。若 `BASE_SPD` 提到 16，到达上限只需 3.1 倍，速 的成长空间被压缩。**两者必须同时调。**

5. **`enemyArmor` 的上限受属性池约束**（这是系统 4 的旋钮，但约束来自本系统）。安全上限是"速的边际收益不归零"：

| 属性池（力+速，含基础+加点） | 安全护甲上限 | 占池比例 |
|---|---|---|
| 41（band 1：基础 22 + 19 点） | 约 20 | 49% |
| 51（band 2：基础 22 + 29 点） | 约 30 | 59% |
| 61（band 3：基础 22 + 39 点） | 约 40 | 66% |

   若把装备（54 点）也计入，池变为 95/105/115，退化边界升到约 74/84/94（78%–82%）。

   **超过这个上限，最优解退化为"速归零"**——护甲吃掉每一刀的绝大部分，只有力有意义，速 成为死值。系统 4 必须按上表约束每层敌人的 `armor`，本系统不提供运行时保护（那会掩盖数据错误）。
   > **这张表是 2026-11-27 按实测重算的。** 旧表用 22/29/40 三个互不一致的属性池定义（22=基础力速、29=band3点数、40=四属性基础），已废弃。新表用「基础力速 22 + 可分配点」的统一定义，点数取自新 level_cap 20/30/40（19/29/39 点），并按穷举实测得出退化边界（约池的 49%–66%）。这些是**经验边界，不是定理**，必须由 Stage A 的 debug 时间跳逐层校验。

6. **`PEN_CAP` 与 `enemyArmor` 上限互相牵制**。破甲 90% 意味着 `enemyArmor 20` 实际只算 2——**破甲越强，护甲的设计空间越小**。若后期发现破甲让护甲形同虚设，先降 `PEN_CAP`，不要涨护甲（涨护甲只会让无破甲配装更绝望）。

> **没有 `DAMAGE_VARIANCE`。** 本作**不做伤害浮动**（±10% 随机）。理由：C-1 要求 Boss 墙在 rng 上无关，伤害浮动会让"未改配装 5/5 必败"变成概率事件；且玩家读的是"击杀所需刀数"（概念第 103 行），浮动会让同一个数字对应不同的实际刀数。**这是一处有意的缺失，不是遗漏。**
>
> **没有 `REGEN_DIVISOR`（回复已删除）。** 本改版拿掉了每秒回复，band 3 腐蚀随之改为「削护甲」。见 §Cross-References。

## Cross-References

| 引用处 | 引用对象 | 引用了什么 |
|---|---|---|
| F1、§Core Rules R4 | `game-concept.md` Pillar 1「不死，只退」 | 伤害地板 1 + 减伤封顶 75% —— 没有完全免疫 |
| F1 的破甲设计 | `game-concept.md` Pillar 4 条 1「词条是形状，不是大小」 | 破甲在无甲目标上零收益，是形状而非大小 |
| F3 的护甲公式 | `game-concept.md` Pillar 1「不死，只退」 | 递减百分比 + 封顶 = 无无敌悬崖 |
| F3/R5 的 `incomingPEN` | `game-concept.md` Pillar 4 条 4「败因诊断」 | 「Boss 的破甲穿透了你的防御」的机制来源 |
| F2 的整数毫秒 | `systems-index.md` C-3（离线/在线一致） | 整数毫秒让 1 秒 tick 重放逐位相同 |
| F2/F7 的整数毫秒 | `design/gdd/state-envelope-and-migrations.md` C-5 | 浮点累积会被 `structuredClone` 往返破坏 |
| F5 的千分比存储 | `design/gdd/state-envelope-and-migrations.md` C-5 | 同上 |
| §Detailed Design 消费约定 | `systems-index.md` C-1（墙与 RNG 无关） | 敌人不用五属性，墙才是构造性的 |
| §Tuning Knobs 护甲上限表 | `systems-index.md` 高风险表（系统 3 keystone） | 9 的掉落与 4 的楼层数据必须满足此约束 |
| §Visual/Audio 禁令 | `design/art/art-bible.md` §1（拒绝世界层伤害数字） | 伤害数字归属 UI 层 |
| §Game Feel 的感知单位 | `game-concept.md` 第 103 行 | 「换装后立刻看到击杀所需刀数变化」 |
| §Game Feel 的感知单位 | `game-concept.md` Pillar 3 设计测试 | 「争论 +2% 伤害 vs 少打一刀，选少打一刀」 |
| F3 护甲封顶 / 删回复 | `game-concept.md` band 3 腐蚀（改为削护甲） | 本改版 2026-11-27 同步修改概念文档 |

## Acceptance Criteria

> **2026-11-27 全面重写。** 旧 AC 大量依赖已删除的 `DR = RES/(VIT+RES)` 与 `regenPerS`，整段作废。以下每一条都可独立执行；跨系统条目（系统 6/8/15/18 未落笔）标为 Integration，不能靠本系统单测关闭。

### 伤害公式（F1）

1. **GIVEN** `POW 12`、`enemyArmor 4`、`PEN 0`，**WHEN** 调用 `damage(...)`，**THEN** 返回 `8`。
2. **GIVEN** `POW 12`、`enemyArmor 4`、`PEN 0.50`，**WHEN** 调用，**THEN** 返回 `10`（`effArmor = floor(4×0.5) = 2`）。
3. **GIVEN** `POW 12`、`enemyArmor 20`、`PEN 0`，**WHEN** 调用，**THEN** 返回 `1`（地板），不是 0、不是负数。**AND** 连续调用两次结果相同（纯函数）。
4. **GIVEN** `enemyArmor 0`，**WHEN** `PEN` 从 `0` 变到 `0.90`，**THEN** `damage` **完全不变**（破甲对无甲目标零收益）。破甲作为「形状」成立的关键断言。
5. **GIVEN** `POW 12`、`enemyArmor 10`、`PEN` 分别取 `0.90 / 0.95 / 1.0 / 2.0`，**WHEN** 调用，**THEN** 四者返回**同一值**（PEN 被钳到 0.90），**且该值 ≤ POW**。
   - **这一条必须能失败**：若实现漏了钳制，`PEN=1.0` 会返回 `POW`（12）而 `PEN=2.0` 返回 `POW+10`（22），两者不等，测试红。
   - 旧版写「`damage ≤ POW + 0.9×armor`」是**假阳性**（不钳制也满足），已废弃。

### 攻速公式（F2）

6. **GIVEN** `SPD 10`，**WHEN** 调用 `atkPeriodMs(10)`，**THEN** 返回 `1000`。
7. **GIVEN** `SPD 12`，**WHEN** 调用，**THEN** 返回 `834`（`ceil(10000/12)`），是整数。
8. **GIVEN** `SPD 49`、`SPD 50`、`SPD 50`，**WHEN** 分别调用，**THEN** 返回 `205`、`200`、`200`（上限钳制的两侧，含未钳制的临界）。
9. **GIVEN** `SPD 5`、`SPD 6`、`SPD 1`，**WHEN** 分别调用，**THEN** 返回 `2000`、`1667`、`2000`（下限钳制两侧）。
10. **GIVEN** `SPD = 1..200` 逐点各调用一次，**WHEN** 检查，**THEN** 每个返回值都是整数且落在 `[200, 2000]`。

### 护甲减伤（F3）

11. **GIVEN** `VIT 10`、`incomingPEN 0`，**WHEN** 调用，**THEN** `armor = 10`、`effArmor = 10`、`DR = 10/60 = 0.1667`。
12. **GIVEN** `VIT 10`、`armor 10`、`incomingPEN 0.50`，**WHEN** 调用，**THEN** `effArmor = floor(10×0.5) = 5`、`DR = 5/55 = 0.0909`（比无破甲时**更低**）。
13. **GIVEN** `effArmor = 0`（如 `incomingPEN ≥ 1.0`），**WHEN** 调用，**THEN** `DR = 0`，且 `effArmor` **不为负**。
14. **GIVEN** `VIT 150` 与 `VIT 200`，**WHEN** 分别调用，**THEN** 两者 `DR` 均为 `0.75`（封顶），**严格 < 1**——不存在无敌。
15. **GIVEN** 任意 `armor ∈ [0,200]`、`incomingPEN ∈ [0,0.90]`，**WHEN** 调用，**THEN** `DR ∈ [0, 0.75]` 恒成立，且 `effArmor` 为整数。

### 最大生命（F4）

16. **GIVEN** `HP 10`，**WHEN** 调用，**THEN** `maxHp = 100`。**GIVEN** `HP 30`，**THEN** `maxHp = 300`。
17. **GIVEN** 本改版，**WHEN** 检查派生值集合，**THEN** **不存在** `regenPerS`（回复已删）；调用接口不暴露任何"每秒回复"字段。

### 减控（F7）

 18. **GIVEN** `RES 20`、`stunMs_base = 3000`，**WHEN** 调用，**THEN** `ccReduction = 20/60 = 0.333`、`stunMs_eff = 2000`（整数毫秒）。
        - 实现必须用 F7 的**带 `max` 的整数安全式**：`max(ceil(3000×20/100), ceil(3000×40/60)) = max(600, 2000) = 2000`。**不要**只写 `ceil(3000×40/60)`——它在 `RES>160` 时会击穿 20% 地板（`RES 200` 给 500，应给 600）。
19. **GIVEN** `RES 80` 与 `RES 160`，**WHEN** 调用，**THEN** `stunMs_eff = 1000` 与 `600`（后者封顶 80%）。**AND** 对任意 `RES ∈ [1,200]`，`stunMs_eff ≥ ceil(stunMs_base × 20 / 100)`（永不完全免控）——**特别地 `RES 200` 必须给 600，不是 500**。
20. **GIVEN** `stunMs_base = 0`（无控制敌人），**WHEN** 调用，**THEN** `stunMs_eff = 0`，不报错（该敌人不触发减控轴）。

### 属性合成（F5）

21. **GIVEN** 基础 `12`、`Σflat = 3`、`Σpct = 0.50`，**WHEN** 调用，**THEN** 返回 `22`（`floor(22.5)`）。
22. **GIVEN** 基础 `12`、`Σflat = 3`、`Σpct` 由 10 条 `+5%` 组成（加算 `0.50`），**WHEN** 调用，**THEN** 返回 `22`；**AND** 若误用乘算（`1.05^10`）会得 `24`，测试必须区分二者。
23. **GIVEN** 基础 `12`、`Σflat = 0`、`Σpct = 0`，**WHEN** 调用，**THEN** 返回 `12`（无加成恒等）。**GIVEN** 原始值被压到 0 以下（数据错误），**THEN** 钳到 `1`。
24. **GIVEN** `Σpct` 以整数千分比存储（`50` 表示 5%），**WHEN** 经过 `structuredClone` 往返后再合成，**THEN** 结果**逐位相同**。**AND** 累加器在往返前后都是整数（浮点 `0.05×10` 会得 `0.4999999...`，必须禁止）。
25. **GIVEN** 理论极值 `base 30`、`Σflat 200`、`Σpct 3.0`，**WHEN** 调用，**THEN** 返回 `200`（上钳），**不是** `920`。上钳是本条的核心。

### 五属性互不塌缩（F6 — 本系统的核心验收）

26. **GIVEN** `VIT 10`、`HP 10`、`armor 10`、`maxHp 100`、`enemyAtk 20`，**WHEN** 分别 +1 体 与 +1 生命，**THEN** 两者带来的「存活时间」**不相等**（体通过减伤、生命通过血量，路径不同），且都不为零增益。
27. **GIVEN** 同一初始状态，**WHEN** +1 韧，**THEN** 「存活时间」**不变**（韧不影响挨打间隔），但「被控时长」下降——证明韧是独立轴，不与体/生命塌缩。
28. **GIVEN** `VIT 10` 与 `VIT 20`（护甲 10 与 20），**WHEN** 比较每点体的减伤增量，**THEN** **递减**（护甲 10→11 的 ΔDR > 护甲 20→21 的 ΔDR），且永不为负——护甲无悬崖。
29. **GIVEN** 属性池 41 点（band 1：基础力速 22 + 19 点）、敌人护甲 `0`，**WHEN** 穷举 `POW/SPD` 分配，**THEN** 最优解**不是**全投某一项（速占比 > 池的 25%）。
30. **GIVEN** 同一属性池、敌人护甲 `3`，**WHEN** 穷举，**THEN** 最优解的 `POW − SPD` 差**大于**护甲 0 时——护甲移动了最优点。
31. **GIVEN** 属性池 41/51/61、护甲在 §Tuning Knobs 安全表内，**WHEN** 穷举，**THEN** 最优解始终是**内点**（力速都不低于池的 25%）。

### 跨系统契约（Integration — 依赖系统未落笔，标为集成测试）

32. **[8] GIVEN** 系统 8 产出 `{POW, SPD, RES, VIT, HP}`（整数）+ `PEN`（有理数），**WHEN** 检查，**THEN** 输出**不含**任何派生值（`damage/atkPeriodMs/maxHp/DR/ccReduction`）。
33. **[6] GIVEN** 同一 `StatBlock` 与敌人 `{armor,hp,damage,period,incomingPEN,stun}`，**WHEN** 系统 6 跑 60 秒，**THEN** 它只调用本系统的派生函数、不自行乘系数——用一个只暴露这些函数、其余抛错的接口验证。
34. **[6/15] GIVEN** 两组 `StatBlock` 派生值完全相同、但 `POW/SPD` 拆分不同，**WHEN** 系统 15 对同一 Boss 判定，**THEN** 结论**相同**（墙读派生值，不读属性形状）——这是防止系统 15 偷偷重算属性的那条断言。
35. **[4] GIVEN** 敌人数据 `{armor, hp, damage, period, incomingPEN, stun}`，**WHEN** 检查，**THEN** 敌人**没有** `POW/SPD/RES/VIT/HP` 五键。
36. **[18] GIVEN** 系统 18 以 1 秒 tick、在线以固定步长运行同一段 60 秒战斗，**WHEN** 比较第 k 次攻击的累计整数毫秒，**THEN** 每一个 k 都相同（F2/F7 都用整数毫秒）。

### 已知风险（诚实记录）

- **AC 29–31 的"安全区"是穷举出来的经验边界，不是定理。** 必须在 Stage A 用 debug 时间跳逐层校验；数据作者把护甲设到边界时，玩家会感到"再多 1 点护甲，最优配装突然翻转"。
- **韧（减控）的可感知性未验证。** 若某 band 没有控制敌人，AC 26–27 仍通过（数学上韧是独立轴），但玩家感受不到。**这不是测试能证明的，必须试玩。**
- **本文件此前的 15 处「实测」已全部重标。** 本机无属性实现（`src/` 只有 save/codec，无属性代码），那些数字是**手算**而非实测——且审查发现其中两处算错（韧体等价、`HP_PER_VIT` 的后果）。现文中凡标「实测」者，均为 2026-11-27 用 Node 脚本复算过的；其余标「初始值，待 Stage A 校准」。

