# State Envelope & Migrations

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-11-24
> **Last Verified**: 2026-11-24
> **Implements Pillar**: Pillar 2「路自己会走」（前置）+ Pillar 1「不死，只退」（失败路径）

## Summary

`state-envelope-and-migrations` 是存档的外壳而非内容：它持有 `schemaVersion`、每片版本映射、信封形状、片注册表和迁移链，**不持有任何片的字段**。它把"任意旧版本的字节 → 当前状态 或 具名失败"这一个转换做对，并且保证失败时不写入任何东西。它是索引里五个零依赖系统之一，但**唯一拥有跨系统数据契约**——所以它的边界决定了后面每个系统的数据形状能否自由演化。

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None`（下游：20 save-persistence、32 fastify-backend）

## Overview

`state-envelope-and-migrations` 是存档的**外壳，不是内容**。它定义四件事：一个版本号（`schemaVersion`）、一张记录每片**写入时版本**的映射（`sliceVersions`）、一张记录每个数据片段归属与版本的**注册表**（slice registry）、以及把旧数据搬到新格式的**迁移链**。它**不定义任何游戏数据本身**——`rngCursor` 归系统 2，`equipped` 归系统 8，`floor`/`consecutiveBossLosses` 归系统 16，`lastSeenAt` 归系统 20。

**这条边界是这个系统存在的理由。** 若外壳拥有数据，它就是形式的倒置：一个零依赖的 Foundation 系统在实质上依赖全部 31 个系统，而且它是最先写的——于是它会在任何其他系统被设计之前固定每一个系统的数据形状。TD-SYSTEM-BOUNDARY 在 2026-11-24 正是这样判定它的，本 GDD 按那个裁定收窄。

对玩家而言，这个系统**完全不可见**。玩家感知到的是它的失败：存档打不开、进度消失、手机上看到的和桌面上不一样。它成功时没有声音、没有动画、没有任何提示——它唯一一次可能出现在屏幕上，是它**没能**恢复存档的时候。

**它防的是三种具体故障，不是抽象的"整洁"：**

1. **第一次改 schema 就废掉所有存档。** 玩家关浏览器三个月回来，存档打不开。对挂机游戏这是致命的——"关掉浏览器，冒险也不会停止"是 Pillar 2 的全部承诺，而承诺的兑现依赖旧字节今天仍然可读。
2. **`JSON.stringify` 无声丢掉方法。** 若状态里有闭包或类实例（当前 `src/game/rules.ts` 的 `makeRng` 返回闭包），序列化会静默丢字段或**静默丢原型**，读回来是个不同的游戏，而**没有任何地方报错**。这不是理论风险：仓库里现在还没有存档代码，但这个系统一旦落地，第一个被序列化的状态就会踩到它。
3. **新旧客户端互相覆盖。** 手机端旧、桌面端新时，旧端读到不认识的字段会丢弃，然后把删过的状态写回去。系统 32（后端跨设备）一旦上线，这是数据丢失的标准路径，而它发生在**用户什么都没做错**的情况下。

**它不是什么。** 它不是存档格式的发明者——存档格式就是 JSON；它不是存储后端的封装——`localStorage` 由系统 20 调用；它不决定什么时候存、存多频繁、存到哪里，那些是系统 20 的事。本系统只回答一个问题：**给定任意一个旧版本的字节，如何确定地得到一个当前版本的状态，或者确定地拒绝它。**

## Player Fantasy

**玩家不体验这个系统；玩家体验它的缺席。**

具体时刻：你关掉浏览器。过了一段时间（浏览器的耐心之内——见下），你重新打开网址——屏幕上还是那个提灯的人，等级、装备、打到的第几层，全都还在。你没有按过保存，没有写下一个数字，也不记得上次停在哪一层。

> 支柱 2：**"游戏在没有你的时候推进，只在必须你出现的地方停。"**

这个幻想是**间接的**：它不在任何一个界面上，它在"离开多久还能回来"这个时长上。它要求设计做到一件在结构上很容易做不到的事——**迁移链必须在任意旧版本上工作，而不只是在"上一个版本"上**。如果它只在相邻版本间工作，那么一个久不回来的人，和一个一周不回来的人，得到的是两种不同的待遇，而玩家无法知道这一点，直到它已经发生。

它同时把一条技术约束变成了情绪承诺：**"随时回来继续"不是一句文案，是字节层面的可读性。**

### 时长的诚实边界

**"三个月"不是本系统能保证的，也不该由它承诺。** 概念文档记录（`game-concept.md` §Technical Considerations）：Safari 的 ITP 在约 **7 天**无站点交互后删除 script-writable storage（`localStorage`、IndexedDB），浏览器也可能在压力下驱逐。这个半年尺度是平台给的，不是迁移链给的。

所以本系统的幻想拆成两段，各有明确的负责方：

- **不中断（被动，天级）** — 同一浏览器、同一设备，在平台保留期内，系统 20 自动保存，玩家零操作。失败模式是**驱逐**，其防御是系统 20 调用 `navigator.storage.persist()` 并显示授权结果。
- **有保险（主动，任意久）** — 导出/导入存档文件（概念列为 MVP 保险项，`game-concept.md` line 605）。这是玩家必须**被教会并提醒**的动作，属于系统 20 与 onboarding 的义务，不属于本系统。

**本系统的承诺是机制，不是时长：**任意旧版本的字节，只要它还在，就能读成当前状态。"随时回来继续"在**字节层面**成立；字节还在不在，是存储层的事。

## Detailed Design

### Core Rules

**C-1. 信封形状。**

存档是单个 JSON 对象，四个顶层键，键名固定：

```json
{
  "schemaVersion": 3,
  "sliceVersions": { "rng": 1, "equip": 1, "bag": 2 },
  "slices": { "rng": { "cursor": 0 }, "equip": { "equipped": {}, "submittedBuild": null },
              "bag": { "items": [], "capacity": 60, "filterPresets": [] } },
  "meta": { "savedAt": 1795300000, "gameBuild": "0.4.1",
            "tickHz": 1, "seed": 12345, "affixAlgoVersion": 1 }
}
```

> **片键是 `rng`/`equip`/`bag`，不是 `rngCursor`/`equipped`。** `rngCursor`、`equipped` 是**片内字段**（C-2 的表），片键必须逐字等于 `SLICE_KEYS` 的成员；`bag` 片是**对象**（`items[]`/`capacity`/`filterPresets`），不是数组。旧示例用了字段名当片键、并把 `bag` 写成数组，按本管道跑会在阶段 4 报 `unregistered-slice`、阶段 5 报 `slice-malformed`（2026-12-29 修正，评审 B-4）。`tickHz` 是 **`1`**——`30`/`60` 只在校验集合里合法，MVP 从不写它们（见 meta 表）。
```

- `schemaVersion` — **单调递增整数**，从 1 开始。不是字符串，不是语义化版本。整数是硬要求（见 C-6）：链条靠整数推进，且 `JSON.stringify(NaN)` 会把它写成 `null`。
- `sliceVersions` — 一张 `{片名 → 整数}` 映射，记录每片**写入时**的版本。这是片级迁移的唯一输入来源；由**信封拥有**（它只存键和整数，不读片内字段）。
- `slices` — 一张扁平表，键是**片名**（属于 C-2 的闭集），值是该系统独占的数据。**信封不认识片里的字段**——它只搬运，不解释。
- `meta` — 存档的元数据。**五个字段，全部必需，全部整数。** `savedAt` 由**调用方**（系统 20）在 `encode` 前写入；`gameBuild` 是写档时的构建标识，只用于诊断，不参与迁移决策；`tickHz` 与 `seed` 归系统 2（世界 tick 率与随机种子，重放拒绝与逐位复现都需要它们）；`affixAlgoVersion` 归系统 3（词条派生算法版本）。

> **`meta` 从两字段扩到五字段（2026-12-25，N-2/C-7）。** 旧稿把 `meta` 钉死为 `{savedAt, gameBuild}` 并在 C-3 阶段 1 校验「恰两键」，但**已有三处要求写进去**：系统 2 的 `tickHz` 与 `seed`（其 X3/`counter-rng.md:425`）、系统 3 的 `affixAlgoVersion`（其 F4b/`item-and-affix-model.md:407`）。三者「要求存在且禁止存在」——存档格式死锁。**落点按 C-7 的处方选 `meta`，由系统 1 拥有 schema**：它们是**与任何切片无关的全局参数**，放进某个片会让该片的主人多管别人的字段，而这正是 C-4 禁止的。

| `meta` 字段 | 类型 | 生产者 | 为什么在 `meta` 而不是某个片 |
|---|---|---|---|
| `savedAt` | int（Unix 秒） | 20 | 存档时刻，不属于任何片的语义 |
| `gameBuild` | string | 20 / 32 | 诊断用，不参与迁移 |
| `tickHz` | int（**1、30 或 60**） | 2 | 世界参数，须在任何片 `parse` 之前可读（重放拒绝发生在阶段 2）。**`1` 是 MVP 的值**（架构裁定 2026-12-29：所有规则已是整数秒，在线与离线同频）；`30`/`60` 为将来的亚秒规则保留 |
| `seed` | uint32 | 2 | 世界随机流的根，同上；放进 `rng` 片会让「拒绝一个未来版本的片」与「读种子」耦合 |
| `affixAlgoVersion` | int ≥ 1 | 3 | 物品派生规则版本，`bag` 与 `equip` **两片**共读，放任何一片都会变成跨片耦合 |

**三个"state"名字必须分清，否则接口不可实现：**

| 名字 | 是什么 | 在哪一层 |
|---|---|---|
| `SaveFile` | `{schemaVersion, sliceVersions, slices, meta}` | **只存在于字节边界** |
| `SliceMap` | `slices` 那一张扁平表本身（内存中的游戏状态） | 运行时 |
| `EnvelopeMeta` | `{savedAt, gameBuild, tickHz, seed, affixAlgoVersion}` | 只存在于字节边界与 `encode` 参数 |

`encode(slices: SliceMap, meta: EnvelopeMeta) → EncodeResult` 往字节里**盖章** `schemaVersion = CURRENT` 与各片的 `sliceVersions`；**`load(bytes: string | null) → DecodeResult`** 是唯一的反向入口（**没有 `decode` 这个导出**——全文档凡写 `decode` 处都指 `load`，2026-12-29 统一，评审 B-2）。运行时没有人持有 `SaveFile`——它一读出来就被拆开。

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
- `parse` — **必需。** `load` 在阶段 5 逐片调用它；`{"bag": 42}` 这种"对象但形状错"的片在这里被拒成 `slice-malformed`，而不是让系统 19 到自己的代码里才崩。
- `migrate` — 一张从旧片版本到新片版本的函数表。键满足 `1 ≤ from < version`；**缺席片不走 `migrate`，走 `make`**（见 C-3 阶段 6）。

**为什么是这样而不是 `{key, type, version, migrate}`：** TypeScript 的 `type` 在运行时被擦除，不能作为运行时行的字段。片类型作为**编译期泛型**存在于片的模块里（`export type BagSlice = {...}`），注册表行携带的是它的**运行时构造与校验**（`make`/`parse`/`migrate`）。索引 C-4 的 `type` 一栏据此改写（见 Cross-References）。

**闭集 `SLICE_KEYS`。** 片名是构建期常量，不是"谁写进 `slices` 就算数"。一个系统拥有的**字段**可以很多，但一个系统只登记**一个片**；片内的字段名（如 `rngCursor`、`floor`）由该系统自己定义，**不是**片键：

| 片键（`SLICE_KEYS`） | 片内字段（由拥有者定义） | 拥有者 |
|---|---|---|
| `rng` | `cursor`（即索引的 `rngCursor`） | 2 counter-rng |
| `equip` | `equipped`、`submittedBuild`（`block` 已折好 base+装备+加点，C-2；`points` 由 12 在提交时拷入；`stance` 由 14 写） | 8 equipment-and-statblock |
| `bag` | `items[]`、`capacity`、`filterPresets` | 19 bag-cap（物品形状归 3） |
| `essence` | `value`、`accumulator` | 13 essence-and-dismantle |
| `progression` | `floor`、`consecutiveBossLosses`、`checksThisAbsence`、`cleared`、`lastFailureAxes` | 16 run-progression |
| `levels` | `level`、`xp`、`unspentPoints` | 7 xp-and-levels / 12 attribute-points |
| `chests` | `queue`、`pending` | 11 chest-system |
| `session` | `currentSessionId`、`lastSeenAt`、`absenceSettled`、`autoOpenChests` | 20 save-persistence |

> **`cleared` 是 2026-12-07 新增的第四字段（系统 16 的 X5）。** 它区分「已打赢 Boss 15、通关」与「到第 15 层、Boss 还没打」——两者在有 `cleared` 之前都是 `{floor: 15, …}`，系统 16 无法把 `floor-cap` 与「停在 15 层等 Boss」分开。它**取代**了原计划给 `lastBossId` 的位置（系统 16 证明 `lastBossId` 可从其余三字段推导，无需持久化，见 16 的 OQ3）。
>
> **对片版本的影响：`progression` 升到 `version: 2`，迁移是 `migrate: { 1: (raw) => ({ ...raw, cleared: false }) }`。** 旧存档（三字段）迁移后 `cleared = false` 是正确的默认——达到第 15 层但未通关与旧存档语义一致。`cleared` 的 `make()` 默认值同样是 `false`。这是片级 `version` 递增的用途本身（C-2：片版本独立于 `schemaVersion`），不需要动 `schemaVersion`，也不需要动 `SLICE_KEYS`（片键不变）。

**索引 C-4 的表头据此改写为「片键 / 片内字段 / 拥有者」**，否则 `rngCursor`、`floor` 会被误读成片键，而 C-2 要求片键逐字匹配（Cross-References 记录这次改写）。

`submittedBuild` 是唯一跨三个系统的字段：它的 `block` 由 8 的 `compose` 折好（**已含 base + 装备 + 加点**，C-2），`points` 在提交时从 12 拷贝，`stance` 由 14 写。它在 `equip` 片内、由系统 8 组装并写入——**不是一个独立片，也不属于信封**。

**未注册的片名是错误，不是忽略——但检查发生在信封链之后**（见 C-3 阶段 4）。一个片改名后，旧名要靠信封链搬成新名；只有在链跑完后仍不属于闭集的键，才是"有人加了数据却没登记"。

**C-3. 迁移是一条约定的管道，阶段顺序不可调换。**

完整管道：

| 阶段 | 做什么 | 可能的失败 |
|---|---|---|
| 0 parse | `JSON.parse(bytes)` | `malformed-envelope` |
| 1 validate | 四键齐全；`schemaVersion` 是整数 ≥ 1；`sliceVersions` 是 `{string→int ≥ 1}` 且每个**在场**片都有版本；`slices` 是对象；`meta` 是五字段对象（`savedAt` 整数 ≥ 0、`gameBuild` 字符串、`tickHz ∈ {1,30,60}`、`seed` 是 uint32、`affixAlgoVersion` 是整数 ≥ 1） | `malformed-envelope` |
| 2 版本裁决 | `stored < CURRENT` 继续；`= CURRENT` 跳到阶段 4；`> CURRENT` 拒绝 | `unknown-schema-version` |
| 3 信封链 | 对 `v ∈ [stored, CURRENT)` 调 `ENVELOPE_MIGRATIONS[v](saveFile)` | `envelope-migration-failed` / `migration-chain-incomplete` |
| 4 注册检查 | `slices` 每个键必须属于 `SLICE_KEYS` | `unregistered-slice` |
| 5 片迁移 | 每片按 `sliceVersions[key]` 迁到注册 `version`；`parse` 校验 | `slice-migration-failed` / `slice-future-version` / `slice-malformed` |
| 6 缺席填充 | 注册了但 `slices` 里没有的片 → `make()` | — |

**信封链是一个独立命名的对象，不是片注册表里的 `migrate` 字段：**

```ts
export const ENVELOPE_MIGRATIONS: Readonly<Record<number, (f: SaveFile) => SaveFile>>;
// 完整性不变量（**读档时**校验）：keys(ENVELOPE_MIGRATIONS) ⊇ {1 .. CURRENT-1}
```

> **这条不变量是运行时的，不是类型层的（2026-12-29 修正，评审 B-9）。** 旧稿说它「模块加载时校验」，Cross-References 又说「用 `satisfies` + `tsc --noEmit` 覆盖」——**两条都不成立**：TypeScript 无法表达「一个 `Record<number, F>` 覆盖一个数值区间」，而 `CURRENT` 是注入的（AC4、F1 都写明「测试可注入」），所以按构造就不可能有静态检查。**正确的位置是读档路径**：链上有洞时，`load` 返回 `{ ok:false, reason:"migration-chain-incomplete", from, to }`——这是 `codec.ts:206` 已经实现的行为，也是 OQ5 拒绝「模块加载抛异常」的同一理由（抛异常会黑屏，且 `main.ts` 捕获不到）。**不要把它写成模块加载断言。**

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

// 每个失败都携带原始字节，且可附带抢救清单（AC17 依赖后者，2026-12-29 修正，评审 B-6）：
type DecodeFailure = { ok: false; raw: string; recovered?: string[]; lost?: string[] } & FailureReason;
```

- **不写入**——内存中的状态不被替换，磁盘上的字节不被覆盖。
- 返回**具名失败**，不是异常、不是 `null`（含信封链与片链的每一步）。
- **每个失败都携带原始字节**（`raw: string`）：导出路径的来源。导出与提示属于系统 20，本系统只交出字节与名字。
- **`fresh` 是"无字节"，不是失败。** 它同时覆盖首次启动与**存档被驱逐**——二者从字节上不可区分，本系统无法分辨，必须如实标注为 ambiguous（见 Edge Cases），而不是伪装成 `loaded`。
- **`salvaged` 是 Pillar 1 的实现。** 若某片迁移失败但它是 `essential: false`，该片退回 `make()`，其余片保留，返回 `salvaged` 并列出 `recovered`/`lost`。若失败的是 `essential: true` 片，才返回 `ok: false`——即便如此，`recovered`/`lost` 也随结果返回，让系统 20 能说"背包读不出来，但角色是安全的"而不是笼统的"存档坏了"。
  **MVP 的八个片全部 `essential: true`（已定，2026-12-29）。** 这意味着 MVP 里 `salvaged` **不会在真实存档上出现**——任何一片坏了就是 `ok:false`。这不是遗漏，是记录在案的取舍：Stage A 的八个片都有因果关联（丢 `progression` 而留下 `equip` 会产出一个能打却没进度的半状态），而救援的价值要在系统 32 的多端合并里才显现。**AC16（非 essential 片的 salvaged）是对**将来**加片的契约测试，不是对 MVP 八片的测试**；想验证它必须自造一个 `essential:false` 的测试片。任何想把"角色"与"某片数据"分开的系统，把该片设 `false` 即可——届时 `salvaged` 才进入生产路径。

`unknown-schema-version` 的 `stored > current` 特殊情形：那是**新版本客户端写的档被旧客户端读到**，不是数据坏了。它走同一条失败路径（不写入），系统 20 据此提示"请更新"而不是"存档损坏"。

**部署约束（本系统的常量，别处不拥有）：`CURRENT` 单调不减。** 一次把 `CURRENT` 调低的回滚，会把场上所有旧存档变成"未来版本"并锁死全部玩家。回滚必须前进式发布，或附带一个降版 shim。

**C-5. 往返守门测的是**属性**，不是某个断言函数。**

存档安全要求：**内存中的 `SliceMap` 里，任何对象都必须是普通对象或数组**——原型为 `Object.prototype` / `Array.prototype`，无 symbol 键，无函数值。守卫以三条一起检查（阻断性单元测试，不是运行时）：

```
structuredClone(slices) 不抛                      // 抓闭包、DOM、WeakMap、Symbol 值
JSON.parse(JSON.stringify(slices)) toStrictEqual 等于 slices   // 抓 Map/Set/Date/undefined 键/NaN/-0
所有对象原型为 Object.prototype 或 Array.prototype  // 抓类实例、策略对象
// 注意：递归遍历必须**先判 null**——Object.getPrototypeOf(null) 抛异常，
// 而合法纯状态里嵌套 null 是常见的（2026-12-29 修正，评审 SD）
```

**检查顺序是契约的一部分，不是实现细节。** `roundTrip` 按 `clone → json → prototype` 的顺序跑，**返回第一个失败的 `side`**：一个持有 `Map` 的类实例返回 `side:"json"`（第二条先挂），而不是 `"prototype"`；`BigInt` 在类实例里同理。AC22 的可复现性依赖这个顺序，所以它写在这里而不是留给实现（2026-12-29 修正，评审 SD）。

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

`BigInt` 与循环引用会让 `JSON.stringify` **抛异常**，所以 `encode` 必须返回 `EncodeResult` 而非裸字符串，把抛异常变成 `{ ok: false, reason: "unserializable" }`——否则最糟的时刻（保存中）才炸。`EncodeResult` 另有 `invalid-meta`（`savedAt` 非整数或为负、`gameBuild` 非字符串、`tickHz` 不在 `{1,30,60}`、`seed` 非 uint32、`affixAlgoVersion` 非 ≥1 的整数，C-6）与 `unregistered-slice-key`（`slices` 里有注册表不认识的键——**`encode` 绝不写出自己读不回的档**）。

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
| `stored` 不是整数（含 `"3"`、`1.5`、`-1`、`NaN`） | `{kind:"malformed"}` | ✅ **类型检查必须在这里，不能在别处**：`"2" >= 1 && "2" < 3` 为真，数值守卫会放过字符串 |
| `stored = 0`（有字节但版本 0） | `{kind:"malformed"}` | ✅ 版本从 1 起 |
| `stored = CURRENT` | `{kind:"current"}` | ✅ 常态 |
| `stored < CURRENT` | `{kind:"migrate", steps: CURRENT - stored}` | ✅ |
| `stored > CURRENT` | `{kind:"future"}` | ✅ 不能是负数，不能尝试迁移 |

> **`kind:"malformed"` 就是 C-3 阶段 1 的 `reason:"malformed-envelope"`，不是第二个值（2026-12-29 修正，评审 B-7）。** 旧稿这里写的是 `kind:"invalid"`，但 `invalid` 不在 `FailureReason` 联合里——F1 产出了一个没有出口的裁决，而 C-3 阶段 1 与 Edge Cases 对**同一组输入**（`"3"`、`1.5`、`-1`、`0`）写的都是 `malformed-envelope`。两处必须同名同义：`verdict` 的 `malformed` 由调用方映射到 `{reason:"malformed-envelope"}`,一一对应。
>
> **`JSON.parse("null")` 也是 `malformed`，不是 `fresh`（评审 SD 补充）。** 线 296 只挡住了 JS 的 `null`（无字节 = 调用方传 `null`），但字节串 `"null"` 解析出来也是 `null`——那是**有字节、但字节不是对象**，属于 `malformed-envelope`。判据必须是「调用方传进来的 `bytes` 是 `null`」→ `fresh`，而不是「解析结果是 `null`」→ `fresh`。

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
| `item_bytes` | int | **~68**（无 `spec`）/ **~74**（`spec:null`）/ **~124**（已指定 `spec`） | calculated（系统 19 实测，`bag-cap.md:211`） | 一件物品序列化后的**码元数**。形状 `{baseId, rarity, ilvl, affixSeed, spec?}`——**第五字段 `spec` 是 2026-12-07 加入的**（系统 13 水槽写 `spec.kBoost`/`spec.alloc`，`item-and-affix-model.md:96`）。旧稿只写 68，**漏了 `spec`**（2026-12-29 修正，评审 R-1）；见 Open Question 2 |
| `Σ_其它片 slice_chars` | int | **~282**（实测，2026-11-24） | calculated | 除 `bag` 外**其余 7 个**注册片 + 信封 + `meta`（总注册 8 片，`bag` 除外 = 7）。**不是常数 174**（旧稿只算 4 个片）也**不是 2,600**（那是按 155 码元/件反推的错误值）。旧稿写「全部 8 个」是数错了——8 是注册总数，减 `bag` 是 7（2026-12-29 修正，评审 SD） |
| `QUOTA_CHARS` | int | 5,242,880 | 平台常量（5 MiB **码元**） | 浏览器按 UTF-16 码元计配额；测试可注入小值 |

**Output Range:** 正常游玩 **~0.090%**（全注册表，背包满，含 `spec:null`；全部 `spec` 已指定时最坏 **~0.095%**，系统 19 的实测上界是 **0.147%**）。这是设计意图——存档应该小到永远不是问题。

**Example:** `bagSize = 60` → `60 × 68 + 282 = 4,362` 码元（无 `spec` 形态）；含 `spec:null` 时 `60 × 74 + 282 = 4,722` 码元，占 5,242,880 的 **0.090%**。**实测 `encode` 输出 4,421 码元**（无 `spec` 形态，与公式差 <1.5%，差异来自逐件分隔符）。

**边界验算（2026-11-24 由实现实测；2026-12-29 补 `spec` 形态）：**
| `bagSize` | `save_chars`（实测） | `ratio` | 判定 |
|---|---|---|---|
| 0 | 282 | 0.0054% | ✅ 空背包仍有全注册表固定开销 |
| **60（上限，无 `spec`）** | **4,421** | **0.084%** | ✅ 常态下界 |
| **60（上限，含 `spec:null`）** | **~4,722** | **0.090%** | ✅ 常态（所有物品都有可选字段） |
| **60（上限，最坏：全部已指定 `spec`）** | **~7,722** | **0.147%** | ✅ 系统 19 的实测上界（`bag-cap.md:211`） |
| 1,000 | ~68,300 | 1.3% | ⚠️ 无上限时仍可写，但设计已偏离意图 |
| 14,774（7 天缺席的实测物品数） | **1,019,687** | **19.45%**（按码元）/ **39%**（若浏览器按字节计） | ❌ 逼近配额，**会写失败** |

> **「常态上界」的正确定义是最坏形态，不是最好形态（2026-12-29 修正，评审 R-1）。** 旧表只列了 0.084%（无 `spec`），把一个**下界**当成了常态上界；系统 19 已实测最坏 0.147%（60 件全部带指定 `spec`）。结论不变（都远低于 1% 门限），但「正常游玩 ~0.084%」这个说法只在未来所有物品都不带 `spec` 时成立，而 `spec:null` 是**每件都有**的。AC26 的门限据此保持 `< 0.01`，但基准值应以 0.147% 为约束。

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

## Edge Cases

**校验顺序（C-3 管道的直接后果）**

- **如果 `stored > CURRENT` 且 `slices` 同时畸形**：**先版本、后形状**（阶段 2 早于阶段 4/5）。玩家得到"请更新"而不是"存档损坏"——这两句话含义完全相反，顺序必须固定。
- **如果 `schemaVersion` 缺失、为负、为小数、为字符串或为 `0`**：`malformed-envelope`。不回退到"假设是最老版本"——那会把损坏的档当 v1 迁移，产出看似正常的错误状态。**`"3"` 是字符串，不是整数**，在本阶段必须拒。
- **如果 `schemaVersion` 是 `NaN`**：`JSON.stringify(NaN)` 写出 `null`，读回是 `null`，走 `malformed-envelope`。**测试显式覆盖**，它是 JSON 层的静默转换。
- **如果存档信封有第四个以外的顶层键**（未来客户端的 `revision`）：`malformed-envelope`。信封只接受 C-1 的四个键。

**存档与启动**

- **如果 `localStorage` 里完全没有键**：`{ ok: true, kind: "fresh", state: make 全片 }`，**不当作"迁移 v0"**。**这是首次启动与驱逐的公共路径，二者从字节上不可区分**——本系统无法分辨，如实返回 `fresh`。系统 20 **不得**在 `fresh` 上说"欢迎回来"之类的暗示恢复的文案。
- **如果存档被浏览器驱逐（Safari ITP ~7 天 / 压力驱逐）**：表现与上一条完全相同（无字节 → `fresh`）。**本系统不负责检出**——检出只能靠存储层（`navigator.storage.persist()`、导出提醒），属于系统 20/32。
- **如果 `stored > CURRENT`**：`unknown-schema-version`，**不写入**。系统 20 提示"请更新客户端"。**导出必须排在"请更新"之前**：一份未来版本的档是场上最新、最宝贵的档，一次部署回滚就可能让它永远读不出来。

**片与注册表**

- **如果 `slices` 里有一个片在信封链之后仍不在闭集**：`unregistered-slice`，**整体拒绝**。不忽略、不丢弃；也**不抢救**——未登记的键没有 `essential` 声明，且它几乎总是"有人加了数据却没登记"的开发者错误，不是可舍弃的玩法数据。
- **如果注册表里有一个片在 `slices` 里不存在**：`make()` 生成——不是错误。新版本新增片时，旧存档当然没有它。
- **如果 `slices` 或 `sliceVersions` 是数组、字符串或 `null`**：`malformed-envelope`。
- **如果 `sliceVersions` 里有一个键对应的片在 `slices` 里不存在**：**容忍并忽略该版本条目**（按 `make()` 填充，同下一条）——它不是错误，只是旧版本写过某片后又把它拆掉的情形。**但这是一处需要显式决定的语义**：旧稿的阶段 1 只要求"每个**在场**片都有版本"，从没说要拒绝"有版本但不在场"的键，于是它是被静默吞掉的。本稿明确：**不拒绝、不报错、忽略**（2026-12-29 修正，评审 SD/R-6）。若要改成拒绝，必须同时给一个新的 `FailureReason` 成员——现在没有，所以选忽略。
- **如果某片 `sliceVersions[key] > 注册 version`**：`slice-future-version`，**无论该片是否 `essential`，一律整体拒绝**——抢救它会让系统 20 下次保存时覆盖新版本数据，正是 C-4"不写入"要防的路径。
- **如果某片内容形状错（如 `slices.bag = 42`）**：`parse` 拒成 `slice-malformed`，不让系统 19 到自己的代码里才崩。
- **如果两个片注册了同一个 `key`**：`createRegistry(defs)` 返回 `{ ok: false, reason: "duplicate-slice-key", key }`——**不是模块加载抛异常**（Open Question 5 已定）。
- **如果注册表拒绝一个键或一个迁移表**：`createRegistry` 返回具名失败，三种：`duplicate-slice-key`、`invalid-slice-key`（空键，或 `__proto__`/`constructor`/`prototype` 这类会污染普通对象原型的键）、`invalid-migration-key`（`migrate` 的键不满足 `1 ≤ from < version`，或片 `version < 1`）。全部在构建期，不到读档路径。
- **如果注册表里有一个片在 `slices` 里不存在**：`make()` 生成——**该片计为"默认填充"，不计入 `recovered`**（没有东西被恢复）。若 `make()` 抛异常：`essential` 片 → `slice-malformed`；非 essential 片 → 记为 `lost`，不放进 `state`。

**迁移执行**

- **如果某个信封链或片迁移函数抛异常**：捕获，包成 `envelope-migration-failed` / `slice-migration-failed`。**不把异常向上冒**——未捕获异常在 `src/main.ts` 的启动路径里会变成黑屏（`index.html` 背景 `#000`），玩家只看到"游戏坏了"。
- **如果迁移链中途产生不含必需片的中间态**：不校验中间态，只校验**最终态**。中间态是迁移实现细节。
- **如果迁移链的某一步是恒等函数**：允许，但不登记。`migrate[n]` 的键必须满足 `1 ≤ n < version`。
- **如果状态通过了迁移但过不了往返守门**：**构建期失败**，不是运行时。守门以阻断性单测存在，且**必须对每个注册片的 `make()` 与 `freshState` 跑一遍**，否则"已登记的片不可能含不可序列化之物"只是断言，不是保证。
- **如果迁移函数的**输出**含不可序列化之物**：单测的 fixture 约束不到迁移的**输出**。因此需要一个**显式的迁移夹具表**（每条迁移登记 `{input → expectedOutput}`），对每条的 `expectedOutput` 跑 `roundTrip`。**旧稿写「对每个已登记的迁移函数跑 `roundTrip(output)`」是**不可实现的**——迁移的入参是 `unknown`/`SaveFile`，没有声明的定义域，测试无法枚举它的输出。夹具表就是那个定义域，必须显式登记（2026-12-29 修正，评审 B-5）。**

**并发与重复**

- **如果两个标签页同时打开游戏的旧版本和新版本**：新版本写的档是 `stored > CURRENT`，旧版本读到时拒绝且不写入。**本系统的保证是"不写入"**；"旧版本在玩家更新前无法游玩"是**调用方的 UX 选择**（`src/main.ts` / 系统 20 可改为只读会话 + 先导出），不是本系统的取舍。对 web 部署，"更新"通常就是刷新；真正昂贵的场景是**回滚**（见 C-4 的部署约束）。
- **如果保存正在写入时页面关闭**：单键 `setItem` 是原子的（实现保证，非标准事务）。**这是选择 JSON 单向量的理由之一**——跨键写入不再原子。

**容量**

- **如果 `setItem` 抛 `QuotaExceededError`**：系统 20 的失败路径。本系统的 F2 给它一个可测前提：`bagSize ≤ 60` 时占 **0.147%（最坏形态，全部带指定 `spec`）**，常态 0.084–0.090%。**旧稿这里写「~0.23%」，那个数对不上 F2 的 0.084%、AC26 的 0.084%、也没有 `bag-cap.md` 的 0.147% 与之对应——是遗留笔误（2026-12-29 修正，评审 R-2）。** 配额是**同源**共享的：同一站点的其它键、其它标签页会竞争，**别的站点不会**（不同源）。Safari 私密浏览 / 存储被禁时首次 `setItem` 即抛（有效配额≈0），这是一条独立的 Edge Case，归系统 20。
- **如果存档超过 1 MB**：记录一条诊断。1 MB 在 60 件上限下约等于 **237 倍**余量（实测满档 4,421 码元；要 15,000+ 件才够 1 MB），所以它**只能被 bug 触发**（有人加了个无界数组），不是"设计漂移"的早期信号。**真正的漂移哨兵是每片条目数**（背包 61 就报）——见 Tuning Knobs。

## Dependencies

**上游：无。**

**下游：**

| 系统 | 状态 | 依赖性质 | 接口 | 谁拥有 |
|---|---|---|---|---|
| **20 save-persistence** | **已设计**（`save-persistence.md`） | **硬** —— 没有本系统就无法把状态变成可存的字节 | `encode(slices, meta) → EncodeResult`<br>`load(bytes \| null) → DecodeResult` | 本系统拥有结果形状；20 拥有调用时机、存储位置、`meta.savedAt`。20 已把 1 列为硬上游（`save-persistence.md:11`） |
| **32 fastify-backend** | 未设计（Beta） | **软** —— 跨端需要同一份契约，但单机游玩不需要 32 | `schemaVersion` + `sliceVersions` + 注册表构成跨端契约 | 本系统拥有契约；32 拥有传输与认证 |
| **所有拥有片的系统**（2, 8, 11, 13, 16, 20） | **已设计** | **硬** —— 每个片必须登记 | 注册表一行 `{key, version, essential, make, parse, migrate}` | 各系统提供函数与 TS 类型；本系统拥有注册表的**形状** |

### 本系统明确不依赖的

- **18 offline-simulation** —— 索引 C-3 规定 `20 save-persistence ← 1, 2`，**不是 ← 18**。若本系统依赖 18，持久化就会依赖全项目最难的系统，而导出/导入按钮会被它堵住。
- **19 bag-cap** —— 本系统在 F2 里**引用**背包上限 60，但那是"引用一个已知值以计算配额比"，不是数据依赖。

### 交给系统 20 的义务（写在这里，让 20 继承）

- `encode` + `setItem` ≤ 2 ms p99（背包满时）；**每次玩家决策最多存一次；60 Hz 循环里不保存**。
- 任何 `ok: false` 或 `salvaged`：先提供导出，再提示；启动路径里 `createRegistry` 失败时渲染可见诊断，不让应用黑屏。
- `meta.savedAt` 在 `encode` 前由 20 写入（本系统的 `encode` 是纯函数）。

### 双向一致性待办

**32 还没有 GDD，无法在它那边记录"被 1 依赖"；20 已设计且已列 1 为硬上游（`save-persistence.md:11`）。** 32 的那条在它的 GDD 写出来时必须补上反向引用，否则 `/review-all-gdds` 会把它报成单向依赖。**2026-12-29：本节旧稿同时点名 20 与 32，但 20 的反向引用已经存在——本节已按其实际状态修正（评审 R-3）。**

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

## Visual/Audio Requirements

**None.** 本系统在正常运行中不产生任何视觉或音频输出。

它唯一可能出现在屏幕上的时刻，是**它失败的时候**——而那时玩家看到的是**系统 20 的**提示界面，不是本系统的。本系统把 `kind`/`reason`/`raw` 交给 20。

“无视觉”这一条不是省略，是约束：**本系统若开始输出任何东西，说明边界被越过了。**

## Game Feel

**None.** 本系统没有手感可言——它不是玩家操作的对象，也不参与任何实时循环。

**启动等待的主项不是迁移。** 启动是 `load → migrate → offline → summary`（索引 C-3）；本系统只贡献 `load+migrate`，在背包满时实测约 0.5 ms（parse ~0.43 + 迁移 ~0.05），**不是玩家感受到的那段等待**。那一段属于系统 18 的离线模拟（概念实测 200–800 ms）。本系统的义务是**不把这段等待变得更长**，预算见 Tuning Knobs。

## UI Requirements

**None.** 无界面。见 Visual/Audio 与 Dependencies 的"本系统不做的"。

**📌 UX Flag** 不适用 —— 本系统不贡献任何屏幕或 HUD 元素。

## Cross-References

| 本文引用 | 位置 | 说什么 |
|---|---|---|
| `design/gdd/systems-index.md` | Contracts § **C-4** | 本系统的边界源自该契约："拥有 envelope、迁移链、注册表、往返断言，**不拥有任何 slice 的类型**"。片归属表也在此节（不是 Dependency Map） |
| `design/gdd/systems-index.md` | Contracts § C-3 | `20 save-persistence ← 1, 2`，**不是 ← 18**；启动编排（load → migrate → offline → summary）属于 `src/main.ts` |
| `design/gdd/game-concept.md` | Pillar 1 | "不死，只退，**永远不付出角色**"——本 GDD 的 `salvaged` 与 C-4 是它在错误处理层的具体化 |
| `design/gdd/game-concept.md` | Pillar 2 | "游戏在没有你的时候推进"——Player Fantasy 引用的原文 |
| `design/gdd/game-concept.md` | Technical Considerations | `structuredClone` 往返断言列为 MVP 保险项；整数秒规则；`JSON.stringify` 丢方法的既有风险；**Safari ITP ~7 天驱逐**（Player Fantasy 时长边界的来源） |
| `design/gdd/game-concept.md` | Open Questions § 已定 2026-11-24 | 背包上限 60、7 天 14,774 件物品——F2 的两个输入 |
| `docs/engine-reference/web/breaking-changes.md` | §TS 5→6/7 | TypeScript 7.0 是原生编译器、无 JS API——注册表不得依赖类型层代码生成。**注册表行的形状**（`{key, version, essential, make, parse, migrate}`）可用 `satisfies` 在 `src/` 内检查，由 `tsc --noEmit` 覆盖；**但链完整性 `keys ⊇ {1..CURRENT-1}` 不是类型层能表达的**（`CURRENT` 注入、数值区间），它是读档时返回 `migration-chain-incomplete` 的运行时检查（见 C-3）。 |
| `.claude/rules/design-docs.md` | — | 本节为必需（Dependencies 命名了其他 GDD） |

**本系统未引用其他 GDD 的公式或数值定义。** 它引用 `bag_cap = 60`（及 `bag-cap.md` 实测的物品码元 68/74/124）用于配额比计算，权威来源是系统 19（**已设计**：`bag-cap.md`，其 `BAG_CAPACITY` 在 registry 里引用本系统），本 GDD 只记录引用关系。

## Acceptance Criteria

全部为 **Logic** 类型（AC 25–26 为 **Integration/契约** 类型），位于 `tests/unit/state-envelope/`（Web 测试根见 `.claude/docs/directory-structure.md`；命名 `[module].test.ts`）。契约测试放 `tests/unit/state-envelope/contract.test.ts`。AC28 是**编译期类型测试**，由 `yarn test:typecheck` 覆盖，不进 `vitest run`。**本系统没有 Visual 或 UI 验收标准**——它不可见。**任何单测不得碰 `localStorage`**（Vitest 跑在 node，无 jsdom；且存储是系统 20 的边界）。

### 信封与注册表（C-1, C-2）

1. **GIVEN** `codec = createCodec({ registry, envelopeChain: ENVELOPE_MIGRATIONS, current: 3 })`（**唯一的构造签名**：对象参数、字段名 `envelopeChain`，与 `src/game/save/codec.ts:54` 一致）且 `state = { rng: { cursor: 1 } }`（片键 `rng`，`rngCursor` 是片内字段）、`meta = { savedAt: 0, gameBuild: "t", tickHz: 1, seed: 12345, affixAlgoVersion: 1 }`（**五字段，C-7 后必需**），**WHEN** `const r = codec.encode(state, meta); if (!r.ok) throw new Error(r.reason); JSON.parse(r.bytes)`（**先窄化联合，再读 `.bytes`**——`EncodeResult` 是判别联合，见 C-5），**THEN** 顶层键恰为 `["meta","schemaVersion","sliceVersions","slices"]`，且 `schemaVersion === 3`（整数）。**旧夹具有三处错：`createCodec(registry, ENVELOPE_MIGRATIONS, 3)` 是位置参数（代码是对象参数）、`tickHz: 60`（MVP 写 `1`，见 meta 表与架构第 395 行）、直接读 `.bytes`（联合未窄化）（2026-12-29 修正，评审 B-1/B-3/R-4）。**
2. **GIVEN** 一份**真实注册表**（行数 = `SLICE_KEYS` 的 8 个成员）与 `bytes = codec.encode(freshState(), meta)`，**WHEN** `codec.load(bytes)`，**THEN** `Object.keys(result.state).sort()` 深等于 `SLICE_KEYS` 排序后的 8 个；**AND** `JSON.parse(bytes).sliceVersions` 深等于 `{ 每个 key: 该行注册 version }`。**旧稿写「注册表恰有 4 行」——闭集是 8，C-1 示例是 3，这个夹具自相矛盾且未绑定 `SLICE_KEYS`（2026-12-29 修正，QA 评审）。**
3. **GIVEN** 一份 `slices` 含未登记片 `"newThing"` 的字节 `R`，**WHEN** `codec.load(R)`，**THEN** `result` 匹配 `{ ok:false, reason:"unregistered-slice", slice:"newThing", raw:R }`；**AND** 连调两次结果深度相同（纯函数，替代"磁盘未改"断言）。

### 迁移链（C-3, F1）

4. **GIVEN** `createCodec({ registry, envelopeChain: {1:spyA, 2:spyB}, current: 3 })`（对象参数；**字段是 `envelopeChain`，不是 `envelopeMigrations`**）与 `schemaVersion:1` 的字节，**WHEN** `load`，**THEN** `spyA` 调一次、`spyB` 调一次、`spyA` 先于 `spyB`，`result.ok === true`（2026-12-29 修正，评审 B-1）。
5. **GIVEN** 信封链 `1→2` 抛异常，**WHEN** `load`，**THEN** `2→3` 不被调用，返回 `{ ok:false, reason:"envelope-migration-failed", from:1, to:2, raw }`。
6. **GIVEN** 片 `run` 的 `migrate[1]` 抛异常，**WHEN** `load`，**THEN** 返回 `{ ok:false, reason:"slice-migration-failed", slice:"run", from:1, to:2, raw }`。
7. **GIVEN** `CURRENT = 3` 且 `schemaVersion = 2` 的字节，**WHEN** `load`，**THEN** **只**调用 **`ENVELOPE_MIGRATIONS[2]`** 一次、`ENVELOPE_MIGRATIONS[1]` 零次（**点名信封链**，避免与片迁移的 `migrate[2]` 混淆，2026-12-29 修正，QA 评审）。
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
25. **GIVEN** `freshState()` 与**每个注册片**的 `make()`、**每个信封迁移** `ENVELOPE_MIGRATIONS[v](validFile(v))`（v ∈ [1, CURRENT)）、以及**每个片迁移** `def.migrate[f]` 的输出，**WHEN** `roundTrip(...)`，**THEN** 均 `ok:true`。**非空性守卫是这条的一半**：先断言 `registeredKeys(realRegistry).length === 8`、`Object.keys(ENVELOPE_MIGRATIONS).length === CURRENT - 1`——否则在 3 行 stub 上这条会**空真通过**（`codec.test.ts:429` 的现状）（2026-12-29 修正，QA 评审）。

### 容量（F2）

26. **GIVEN** 由真实注册表 + 60 件实物形状 `{baseId, rarity, ilvl, affixSeed, spec?}` 构造的 `slices`（**`spec` 两形态都测：全 `spec:null` 与全已指定**），**WHEN** `const r = codec.encode(...); if (!r.ok) throw; r.bytes.length / QUOTA_CHARS`，**THEN** `< 0.01`（**最坏形态 0.147%，门限余量 6.8×**，不是旧稿说的 12×——那个数用 0.084% 算的）。**门限 1% 是防漂移的下限，不是目标**：目标值是 `< 0.002`（≤10,486 码元，约 2.3× 实测值），能抓住 2× 回归。（系统 3 定稿后重跑；2026-12-29 修正，评审 R-1 + QA 评审。）
27. **GIVEN** `bagSize = 0`，**WHEN** 计算配额比，**THEN** 比值 `> 0` 且 `< 0.001`（实测 0.0054%，全注册表固定开销 282 码元）。

### 跨系统契约（与 20 save-persistence）

28. **GIVEN** `FailureReason` 联合类型，**WHEN** 写一个穷尽 `switch` 的 stub 消费者，**THEN** 每个成员都可访问 `raw`；`slice-migration-failed`/`slice-future-version`/`slice-malformed` 可访问 `slice`；`unknown-schema-version` 可访问 `stored`/`current`——**无需**知道迁移实现。**这是编译期类型测试，不是 Vitest 运行时测试**：`expectTypeOf` 在 `vitest run` 里是运行时 no-op，`test:unit` 不做类型检查。它由 `yarn test:typecheck`（`tsc --noEmit -p tsconfig.test.json`）的门禁覆盖，必须**具名登记**为该命令的检查项（2026-12-29 修正，QA 评审）。
29. **GIVEN** 一个 `FakeStore`（内存 `{getItem,setItem}`）与一份 JSON 安全的 `slices` 及五字段 `meta`，**WHEN** `store.setItem("k", r.bytes)`（`r = codec.encode(slices, meta); if (!r.ok) throw`）后 `codec.load(store.getItem("k"))`（**API 是 `load`，本代码不存在 `decode`**），**THEN** `result.ok === true` **且** `result.state` 深等于原 `slices`（`toEqual`，非引用相等）。**不碰真 `localStorage`。**（2026-12-29 修正，评审 B-2 + QA 评审。）

### 管道顺序与链完整性（C-3，2026-12-29 补）

30. **GIVEN** 一份**同时** `schemaVersion = 7`（> `CURRENT = 3`）**且** `slices` 是数组（形状畸形）的字节 `R`，**WHEN** `codec.load(R)`，**THEN** 返回 `{ ok:false, reason:"unknown-schema-version", stored:7, current:3, raw:R }`——**不是** `malformed-envelope`。版本裁决（阶段 2）早于形状校验（阶段 4/5），玩家必须看到"请更新"而不是"存档损坏"（Edge Cases 早写了这条规则，但旧稿没有 AC 测它）。
31. **GIVEN** `CURRENT = 3` 且 `ENVELOPE_MIGRATIONS` 缺 `2→3`（只有 `1→2`），**WHEN** `load` 一份 `schemaVersion:1` 的字节，**THEN** 返回 `{ ok:false, reason:"migration-chain-incomplete", from:2, to:3, raw }`，且 `1→2` 已经跑过（链在洞处停，不跳过）。**这是 C-3 完整性不变量的真正测试**——它按读档路径测，不是按模块加载断言（B-9）。
32. **GIVEN** `CURRENT = 3` 且 `createRegistry` 收到一个 `migrate` 键为 `0` 的行，**WHEN** 调用 `createRegistry`，**THEN** 返回 `{ ok:false, reason:"invalid-migration-key" }`——覆盖 Edge Cases 列出的三种注册表拒绝里的这条（旧稿只有 AC18 测 `duplicate-slice-key`）。

### 未覆盖项（诚实记录）

- **两条标签页并发**没有独立单测——它依赖真实双标签页环境。**这是一个已知缺口，标记为集成测试**（Playwright 双 page：A 写 v3，B 用 v2 构建 load → 断言 `ok:false` 且 B 全程不写入）。属于 Stage B。
- **Safari ITP 驱逐**无法在单测里模拟；归系统 20 的人工/设备验证。

## Open Questions

| # | 问题 | 影响 | 归属 | 何时解决 |
|---|---|---|---|---|
| 1 | **迁移链永不过期，但链究竟会多长没人知道。** `CURRENT = 3`。若一年 4 版，三年后 `CURRENT ≈ 15`。**真正的问题不是速度，是维护成本**：每版维护所有旧 `migrate` 与其测试。 | 解法是**压缩迁移**（保留每个 `from` 入口点），不是丢弃旧存档；压缩会失去逐版本可测试性，需换成对压缩边界的属性测试。 | 本系统 | **当版本数超过 10 时**重估。不是 Stage A 的问题。 |
| 2 | **`item_bytes` 与 `Σ_其它片 = 282` 是 2026-11-24 用当前实现实测的**，物品形状取 `{baseId, rarity, ilvl, affixSeed, spec?}`，注册表是 8 个空片的重建（不是真实片内容）。**2026-12-29：`spec` 已补进 F2 的变量表**（68 / 74 / 124 三形态，系统 19 实测），但 F2 的 `Σ_其它片 = 282` 仍是空片重建值——真实片内容（装备 8 槽、宝箱队列、进度历史）会更占空间。 | `save_quota_ratio` 的两个输入都会变；当前结论（最坏 0.147%，<1% 门限）在 6.8× 余量下对中等偏差稳健，但对"某片无界"不稳健。 | 系统 3 定稿后 | 系统 3 的 GDD 写完后用真实 `sample()` 重算 AC 26。 |
| 3 | **两条标签页并发没有可自动化的验证方式**（见 AC 未覆盖项）。 | 旧版本覆盖新版本数据的路径**未被测试保护**。 | 本系统 + 系统 20 | 需要 Playwright 双 page，属于 Stage B。 |
| 4 | **`meta.gameBuild` 的用途未定。** 目前只写不读。 | 若从不读取，它是死字段；若读取，需要"构建不匹配"处理规则。 | 本系统 | 写系统 20 或 32 时决定。 |
| 5 | ~~注册表校验失败的表现未定义~~ **已定 2026-11-24：`createRegistry` 返回 `{ok:false, reason:"duplicate-slice-key"}`，由 `src/main.ts` 渲染可见诊断。** 模块加载抛异常会黑屏且无法从 `main.ts` 捕获，因此放弃。 | — | 本系统 | 已关闭。 |
| 6 | **`CURRENT` 单调性是部署约束，但没有机制强制。** 一次把 `CURRENT` 调低的回滚会锁死全场玩家。 | 需要发布流程约束（回滚必须前进式或带降版 shim），属于 CI/发布，不属于本系统代码。 | devops + 本系统 | Stage A 写发布流程时落地。 |
| 7 | **`progression` 片升版本（三 → 四字段，`cleared`）已定，但片注册表（`make`/`parse`/`migrate: { 1: … }`）尚未在代码中落地。** 这属于系统 16 的 X5，2026-12-07 由系统 16 复审提出并确认；迁移逻辑简单（补 `cleared: false`），但片注册表代码是系统 1 的实现，需与本系统的其他片一并写。 | 若遗漏，旧存档读到第 15 层会误判通关（`cleared` 缺失时不得按 `floor>=15` 推断）。 | 本系统（实现期） | 写 `progression` 片注册表时一并落地，不早于系统 16 的最终 `Approved`。 |
