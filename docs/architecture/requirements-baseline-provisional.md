# 技术需求基线（暂定）— Technical Requirements Baseline (Provisional)

> **Status**: PROVISIONAL · **Created**: 2026-12-24 · **Engine**: Web (Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1 / Vue 3.5.46)
> **Written by**: `/create-architecture` Phase 0b (context load), stopped before Phase 1.
> **Bilingual pair**: `requirements-baseline-provisional.en.md`

---

## §0 文档状态

| 字段 | 值 |
|---|---|
| **产出它的运行** | `/create-architecture` 2026-12-24，在 Phase 0 之后停止 |
| **为什么停** | `design/gdd/gdd-cross-review-2026-12-24.md` 判定 **FAIL**（14 项阻塞），并明文写「**不得进入 `/create-architecture`**」 |
| **用户裁定** | 2026-12-24：「先不写，改设计」 |
| **`architecture.md` 是否存在** | **否**。本文件不是架构文档，不取代它 |
| **TR registry 状态** | `docs/architecture/tr-registry.yaml` 的 `requirements: []` 为空 —— **下列 452 个 ID 全部是暂定（provisional）**，`/architecture-review` 才会发永久 ID |
| **ID 稳定性** | 现在的 ID 由本次运行按 `<系统文件名主干>-NNN` 编号。重跑会**重新编号**，所以故事不得引用它们作永久 ID |

**本文件做什么**：把 23 个 MVP GDD 里的架构级需求抽成一张平表，并登记它们之间对不上的地方。它的用途是让修 C-2 的人知道自己的改动会碰掉哪几条 TR —— 这是 `/create-architecture` Phase 0b 的产出，只是没有进入 Phase 1。

**本文件不做什么**：不定层、不分配模块所有权、不写接口形状、不做 ADR 审计。那四件事正是被 FAIL 挡住的。

---

## §1 抽取方法

从 23 个 MVP GDD 中只读五节：`## Summary`、`## Detailed Design`/`## Detailed Rules`、`## Formulas`、`## Dependencies`、`## Tuning Knobs`。**不整份读** —— 这些文件合计约 1 MB，整份读会把「哪些是架构级」淹没在平衡散文里。

**收录标准（严格）**：另一个模块必须消费或产出的类型；函数签名或调用契约（含「纯」「无 RNG」「不得被 X 调用」）；可变状态的归属（「Z 片的唯一写者」）；存档格式义务；确定性/顺序/时序约束；性能约束；引擎能力要求；必须跨存续的状态。

**不收录**：叙事意图、玩家幻想、平衡理由、「应该感觉 X」、只断言一个数字的 AC。

**哪些系统没覆盖**：23–24（lantern-rendering、isometric-scene）、26–32 **未设计**，无 GDD 可抽。它们不在 452 条之内，也不在本基线范围。25 已设计，已覆盖。

---

## §2 技术需求基线 — 452 条，23 个系统

> 证据列是 `文件:行号`。抽取时点：2026-12-24。

### 系统 1 — `state-envelope-and-migrations`（27 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-state-envelope-and-migrations-001 | 存档是单个 JSON 对象 `SaveFile = {schemaVersion, sliceVersions, slices, meta}`，顶层恰四键；`schemaVersion` 是自 1 起的单调递增整数 | Save/Load | state-envelope-and-migrations.md:62 |
| TR-state-envelope-and-migrations-002 | `SliceMap`（`slices` 平表）是运行时状态；运行时无人持有 `SaveFile`，`decode` 读出即拆 | Save/Load | :80 |
| TR-state-envelope-and-migrations-003 | `encode(slices, meta)` 纯函数，盖章 `schemaVersion = CURRENT` 与各片 `sliceVersions`，返回 `EncodeResult` 而非裸字符串 | Save/Load | :84 |
| TR-state-envelope-and-migrations-004 | `load(bytes \| null) -> DecodeResult` 是唯一读入口，成功返回 `SliceMap` 而非 `SaveFile` | Save/Load | :84 |
| TR-state-envelope-and-migrations-005 | 片注册行是 `{key, version, essential, make, parse, migrate}`；`make`/`parse` 必需，`essential` 由片主人声明，`migrate` 键满足 `1 ≤ from < version` | Save/Load | :91 |
| TR-state-envelope-and-migrations-006 | 片的 `version` 独立于 `schemaVersion`；升一个片不必升信封版本 | Save/Load | :102 |
| TR-state-envelope-and-migrations-007 | `decode` 逐片调 `parse(raw) -> T`，形状违规映射成 `slice-malformed`；片不得把形状校验推迟给自己的消费方 | Save/Load | :105 |
| TR-state-envelope-and-migrations-008 | 片键是构建期闭集 `SLICE_KEYS` = `{rng, equip, bag, essence, progression, levels, chests, session}`；一系统一片，片内字段名不是片键 | Save/Load | :112 |
| TR-state-envelope-and-migrations-009 | 片归属固定：`rng`→2、`equip`→8、`bag`→19（物品形状归 3）、`essence`→13、`progression`→16、`levels`→7/12、`chests`→11、`session`→20；各主人供 `make`/`parse`/`migrate`/`essential` | Persistence | :114 |
| TR-state-envelope-and-migrations-010 | 信封不得读或解释任何片的内部字段，只搬运 | Save/Load | :73 |
| TR-state-envelope-and-migrations-011 | `decode` 走固定六阶段：parse → validate → 版本裁决 → 信封链 → 片键注册检查 → 片迁移 + 缺席 `make()`；顺序不可换 | Save/Load | :136 |
| TR-state-envelope-and-migrations-012 | `ENVELOPE_MIGRATIONS: Readonly<Record<number,(f: SaveFile)=>SaveFile>>` 与片 `migrate` 是两个名字；模块加载时其键必须覆盖 `{1..CURRENT-1}`，否则 `migration-chain-incomplete` | Save/Load | :150 |
| TR-state-envelope-and-migrations-013 | `DecodeResult` 是判别联合，成功三型 `loaded`/`fresh`/`salvaged`（带 `recovered`/`lost`/`raw`），失败 `{ok:false, reason, raw}` | Save/Load | :163 |
| TR-state-envelope-and-migrations-014 | `FailureReason` 是八值闭集：`malformed-envelope`、`unknown-schema-version`、`envelope-migration-failed`、`migration-chain-incomplete`、`unregistered-slice`、`slice-migration-failed`、`slice-future-version`、`slice-malformed`；每次失败都带原始 `raw` | Save/Load | :170 |
| TR-state-envelope-and-migrations-015 | 任何 `ok:false` 下**不写任何东西**：内存 `SliceMap` 与已存字节都不得被替换，迁移步骤不得抛异常逃逸 | Save/Load | :181 |
| TR-state-envelope-and-migrations-016 | `essential:false` 片迁移失败 → 回落 `make()`，结果 `salvaged`；`essential:true` 片失败 → `ok:false` 但仍报 `recovered`/`lost` | Save/Load | :185 |
| TR-state-envelope-and-migrations-017 | `stored > current` 走同一条不写入的失败路径，且必须与「存档损坏」可区分，好让 20 说「请更新」而不是「存档坏了」 | Save/Load | :188 |
| TR-state-envelope-and-migrations-018 | 部署约束：`CURRENT` 单调不降；回滚版降低它会把所有线上存档变成未来版本，没有降级垫片时禁止 | Save/Load | :190 |
| TR-state-envelope-and-migrations-019 | 阻塞性单测必须断言三条往返性质：`structuredClone` 不抛、`JSON.parse(JSON.stringify())` `toStrictEqual`、每个原型是 `Object.prototype` 或 `Array.prototype`；三条全要 | Core | :196 |
| TR-state-envelope-and-migrations-020 | `encode` 返回具名原因的 `EncodeResult`：`unserializable`（BigInt/环）、`invalid-meta`、`unregistered-slice-key`；永不产出自己读不回来的文件 | Save/Load | :218 |
| TR-state-envelope-and-migrations-021 | 所有时长（`lastSeenAt`/`savedAt`/离线时长）是整数秒；`NaN`/`Infinity`/`-0` 不得进信封 | Save/Load | :220 |
| TR-state-envelope-and-migrations-022 | `verdict(stored, CURRENT)` 纯函数，返回 `fresh`/`invalid`/`current`/`migrate{steps}`/`future`；整数类型检查只在这里做 | Save/Load | :270 |
| TR-state-envelope-and-migrations-023 | 迁移链在原对象上原地跑（不逐步克隆、不逐步重序列化），p99 预算 10 ms（中端手机、满包） | Save/Load | :288 |
| TR-state-envelope-and-migrations-024 | 存档大小须满足 `save_chars / QUOTA_CHARS < 1%`（`bagSize ≤ 60`），`QUOTA_CHARS = 5,242,880` UTF-16 码元，`save_diagnostic_size_chars = 1,048,576` 写进 `encode.diagnostics` | Save/Load | :310 |
| TR-state-envelope-and-migrations-025 | `roundTrip(slices) -> {ok, side: "clone"\|"json"\|"prototype"\|null, error?}`，返回具名失败侧，捕获 JSON 异常而不是向外抛 | Core | :334 |
| TR-state-envelope-and-migrations-026 | `progression` 片 `version: 2`，`migrate: {1: raw => ({...raw, cleared: false})}`；字段缺失时不得由 `floor >= 15` 推断 `cleared` | Save/Load | :122 |
| TR-state-envelope-and-migrations-027 | 对系统 20 的义务：`encode` + `setItem` p99 ≤ 2 ms（满包）；每个玩家决策至多存一次；不在 60 Hz 循环里存；`meta.savedAt` 由调用方在 `encode` 前写 | Persistence | :418 |

### 系统 2 — `counter-rng`（19 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-counter-rng-001 | `hash32(seed, domain, subject, index) -> uint32` 纯、无内部状态、无全局、无 `this`；四个入参都是 uint32 | Core | counter-rng.md:74 |
| TR-counter-rng-002 | 唯一可变状态是 `rng` 片 `{cursor: uint32}`；`nextUint32`/`nextFloat` 不得推进它 | Save/Load | :84 |
| TR-counter-rng-003 | `allocEvent(cursor) -> {eventId, nextCursor}` 分配永不复用的序号（每个逻辑事件一个，不是每次抽取一个）；`cursor = 0xFFFFFFFF` 时抛 `rng-cursor-exhausted`，不回绕 | Core | :382 |
| TR-counter-rng-004 | `nextUint32(ctx) -> uint32` 与 `nextFloat(ctx) -> number` 是同一哈希的两个视图；`nextFloat = nextUint32 / 4294967296`，半开 `[0,1)` | Core | :117 |
| TR-counter-rng-005 | `RNG_DOMAIN = {GENERIC:0, LOOT:1, ENCOUNTER:2, CHEST:3}` 是构建期闭常量；运行期传未列域要拒成 `unknown-rng-domain`；该表永不持久化 | Core | :99 |
| TR-counter-rng-006 | 加一个域必须改 `RNG_DOMAIN` 并升 `rng` 片 `version`；只加域不升版本是契约违规 | Save/Load | :109 |
| TR-counter-rng-007 | `makeRng(seed)`（mulberry32 闭包）保留为内部非公开助手，永不读写 `rngCursor`；系统 3 的 `deriveAffixes` 调它，不调 `nextUint32` | Core | :123 |
| TR-counter-rng-008 | `resolveBoss(build, bossDef) -> BossOutcome` 签名里**没有 rng 参数**，使「墙与 RNG 无关」由类型系统保证 | Core | :144 |
| TR-counter-rng-009 | `rangeDraw(h, lo, hi) -> int` 纯整数算术；`lo > hi` 抛 `RangeError('range-empty')`；调用方须保持 `span ≤ 10^5` | Core | :154 |
| TR-counter-rng-010 | `weightedPick(h, weights) -> int` 纯整数算术，校验顺序固定（空表 → 逐项正整数 → 求和）；具名错误 `weights-empty`/`weights-invalid`/`weights-too-large`；每权重 ≥ 1 且和 ≤ `0xFFFFFFFF` | Core | :329 |
| TR-counter-rng-011 | 每个哈希入参入口须过 `isUint32`，否则抛 `RangeError('rng-input-not-uint32')`；负值是正确性错误，因 JS XOR 经 ToInt32 做符号扩展 | Core | :250 |
| TR-counter-rng-012 | `rng` 片的 `parse` 须把浮点、`NaN`、`Infinity`、≥ 2^32、字符串、null 拒成 `slice-malformed`，并把 `-0` 归一成 `0` | Save/Load | :476 |
| TR-counter-rng-013 | `rng` 片未来的迁移必须原样保留数值 `cursor`；语义变化（事件序号 → 抽取次数）只能作为新片双写，永不作为字段语义迁移 | Save/Load | :433 |
| TR-counter-rng-014 | 事件序号按 18 的固定链 `6→8→10→11→15→16→9→19` 顺序分配；禁止按 `itemId`/`baseId`/任何容器迭代序排序 | Core | :413 |
| TR-counter-rng-015 | 执行方逻辑 tick 率与存档 `tickHz` 不符时，重放须拒成 `RangeError('tick-hz-mismatch')` 并报 `{stored, current}`；不做尽力而为或取整重放 | Core | :421 |
| TR-counter-rng-016 | `tickHz` 与世界 `seed` 必须按存档持久化（本系统把它们放在信封 `meta`，不在 `rng` 片）；`seed` 是 uint32，完全决定世界的随机流 | Save/Load | :425 |
| TR-counter-rng-017 | 下游 9/10/11 只能经 `allocEvent` 取得序号，不得自带计数器或复用 id；18 不得重排一个 tick 内的事件 | Core | :524 |
| TR-counter-rng-018 | `RNG_DOMAIN` 的数值与雪崩常数（`0x9E3779B9`/`0x7FEB352D`/`0x846CA68B`）是构建期算法常量，不是调参；改任一个会重写所有存档的掉落，是大版本事件 | Core | :537 |
| TR-counter-rng-019 | 同一份 `rules.ts` 必须在浏览器与服务端都跑出**逐字节相同**的结果（同一 `(seed, domain, subject, index)`） | Core | :767 |

### 系统 3 — `item-and-affix-model`（22 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-item-and-affix-model-001 | 物品是 `{baseId: string, rarity: enum, ilvl: int, affixSeed: uint32, spec?: Spec}`；词条永不存储；`affixSeed` 是 `0..0xFFFFFFFF` 的 uint32 | Core | item-and-affix-model.md:81 |
| TR-item-and-affix-model-002 | `Spec = {alloc: {POW?,SPD?,RES?,VIT?,HP?,PEN?: int}, kBoost?: int}` 是唯一可选第五字段，只由系统 13 写 | Core | :89 |
| TR-item-and-affix-model-003 | `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec?) -> {...}` 纯且确定：无时钟、无全局 RNG 游标、无玩家状态 | Core | :104 |
| TR-item-and-affix-model-004 | `spec` 不得进哈希；它覆盖分配但不增加总点数；`kBoost` 拓宽 `k_max` 与池档，但永不抬 `PEN` 上限 | Core | :112 |
| TR-item-and-affix-model-005 | `PEN` 以整数千分比返回 `PEN_permille = min(900, points × 80)`；调用方除以 1000 一次；永不加总浮点 PEN | Core | :115 |
| TR-item-and-affix-model-006 | 每部位预算 `B = 24`，与稀有度无关；稀有度只拓 `k_max` 与池档 | Core | :120 |
| TR-item-and-affix-model-007 | 稀有度上限 `k_max = [1,2,3,4]`、`PEN_MAX_POINTS = [0,0,6,12]`（common/rare/epic/legendary）；稀有度比较用整数序，不用字符串比较 | Core | :127 |
| TR-item-and-affix-model-008 | 分配不变量「分配点数恰好等于 `B = 24`」，在换算前检查；超上限的 `PEN` 点须重分配、永不丢弃；`k = 1` 从池中移除 `PEN` | Core | :139 |
| TR-item-and-affix-model-009 | 槽位池是固定数据：weapon `[POW,SPD,PEN]`、armor `[RES,VIT,HP,POW]`、charm 五属性全有；只有 weapon 能出 `PEN`；槽位由 `baseId` 前缀导出 | Core | :151 |
| TR-item-and-affix-model-010 | 派生哈希是 FNV-1a over `[baseId, rarity, str(ilvl), str(affixSeed)]`，用 `0xFF` 分隔字节与 `Math.imul(...) >>> 0`；普通乘法或漏分隔字节都无效 | Core | :312 |
| TR-item-and-affix-model-011 | `deriveAffixes` 每次调用新建 `makeRng(h)`，不得调系统 2 的有状态游标；`affixSeed` 由上游系统 9 产生 | Core | :321 |
| TR-item-and-affix-model-012 | 入口校验 `isUint32(x) = Number.isInteger(x) && x >= 0 && x <= 0xFFFFFFFF && !Object.is(x, -0)`；最后一项是必需的，好让 `-0` 抛 `RangeError` | Core | :355 |
| TR-item-and-affix-model-013 | `randomComposition(rng, B, k, cap)` 须在「每份 ≥ 1、和为 B」的枚举上均匀采样（星杠 + 固定字典序枚举），不得用切点或采样后钳制 | Core | :383 |
| TR-item-and-affix-model-014 | 可行集为空时 `randomComposition` 须断言 `\|S\| > 0` 并抛具名 `RangeError`，不得返回 `undefined` | Core | :395 |
| TR-item-and-affix-model-015 | `chooseK` 须按池声明顺序返回属性，因为该顺序决定点数落到哪个属性；返回 Set 或哈希序会破坏跨引擎可复现 | Core | :399 |
| TR-item-and-affix-model-016 | 拆解价 `manualDismantleValue(provenance) = provenance === 'thisSession' ? 1 : 0.005`，与稀有度和形状无关；`provenance` 由物品的 `pickedAt` 导出，归系统 19 | Core | :419 |
| TR-item-and-affix-model-017 | `overflowYield(acc, n) -> {essence, remainder}` 纯，只返回增量；系统 13 是 `essence.value` 与 `essence.accumulator` 的唯一写者，每个溢出事件写一次 | Persistence | :436 |
| TR-item-and-affix-model-018 | 词条算法版本（`affixAlgoVersion`）必须在任何片之上、`schemaVersion` 旁，使 `bag` 与 `equipped` 读同一个数；**该字段的主人未声明** | Save/Load | :407 |
| TR-item-and-affix-model-019 | 算法或表变更时迁移须一次性且显式：重算所有已存物品形状、在回归摘要里登记数量、永不留下旧规则/新规则混存；`spec` 分配须在重算后存活 | Save/Load | :409 |
| TR-item-and-affix-model-020 | 物品形状须为 `bag` 片保持紧凑（约 74 UTF-16 码元/件，带 `spec` 约 108），因系统 19 以该形状数组存 `bag.items[]` | Save/Load | :521 |
| TR-item-and-affix-model-021 | `ilvl` 被存储且是哈希输入，但 MVP 里不得影响物品强度；日后用它加强度须走 F4b 版本迁移 | Core | :456 |
| TR-item-and-affix-model-022 | 所有数据文件旋钮（`slot_budget`/`pen_rate_permille`/`overflow_yield`/`k_weights`/`pen_max_points`/三个槽位池）须外置为 `{value,min,max,step}`（标量）或 `{value:[...]}`（数组）；**`data/config.json` 里目前一个都没有** | Core | :574 |

### 系统 4 — `floor-and-boss-definitions`（24 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-floor-and-boss-definitions-001 | `FloorDefinition = {floor, bandIndex, monsterFamilies[], encounterWeights, rooms, corridorRoomPermille, poolLayout, hazard, levelCap, lootBand, bossId, enemies[]}`，纯 JSON，一层一行 | Persistence | floor-and-boss-definitions.md:56 |
| TR-floor-and-boss-definitions-002 | `bandIndex` 是派生字段 `floor((floor-1)/5)`；加载器须重算并拒绝不一致的行 | Persistence | :59 |
| TR-floor-and-boss-definitions-003 | `EnemyRow = {enemyId, family, slot, armor, hp, damage, periodMs, incomingPEN, stunMsBase}`；三个字符串、六个整数；敌人永不持有 `POW/SPD/RES/VIT/HP` | Persistence | :63 |
| TR-floor-and-boss-definitions-004 | `EnemyRow` 存**求值后的最终整数**，不是模板引用；改模板须重生成数据并经系统 1 迁移链升版本 | Persistence | :74 |
| TR-floor-and-boss-definitions-005 | 任何楼层或 Boss 行不得含函数、类实例或策略对象；只能靠字符串键（如 `presentKey: "boss-ring"`）引用代码侧策略 | Persistence | :77 |
| TR-floor-and-boss-definitions-006 | `BossDef = {bossId, axis, hp, damage, periodMs, armor, incomingPEN, healPerSec, resolveTimeoutSec, checks[], presentKey}`，`axis ∈ {endurance, sustain, dual}` | Persistence | :81 |
| TR-floor-and-boss-definitions-007 | 加载期须拒绝 `checks[]` 与 `axis` 不一致、或含词汇表 `["survival","ttk","heal"]` 以外值的 `BossDef` | Persistence | :84 |
| TR-floor-and-boss-definitions-008 | `axis`→`checks` 映射固定：`endurance -> ["survival"]`，`sustain`/`dual` -> `["heal","ttk","survival"]`；系统 17 消费恰这三个布尔 | Core | :360 |
| TR-floor-and-boss-definitions-009 | Boss 5 是 `endurance` 且 `hp = 0`（打不死哨兵），Boss 10 是 `sustain`，Boss 15 是 `dual`；`endurance` 行 `hp != 0`、或 `sustain`/`dual` 行 `healPerSec = 0` 都是无效数据 | Core | :87 |
| TR-floor-and-boss-definitions-010 | `levelCap(bandIndex) = LEVEL_CAP_BASE + LEVEL_CAP_STEP × bandIndex` = 20/30/40；系统 7 须在此停级，且不得从别处读它 | Core | :289 |
| TR-floor-and-boss-definitions-011 | `hazard ∈ {none, narrow, corrosion}` 只是楼层级声明；规则在 10/6，二者须读本系统的 `CORROSION_ONSET_SEC = 20` 与减半系数，不得重定义 | Core | :97 |
| TR-floor-and-boss-definitions-012 | `lootBand` 是系统 3 词条池的索引，不是池的副本；系统 9 是唯一读者 | Core | :100 |
| TR-floor-and-boss-definitions-013 | `poolLayout = {corridorSegments, poolsPerScreen, spacingMultiplier}` 是抽象描述；楼层数据不得含像素值，该模块不得导入引擎/DOM 代码 | Rendering | :103 |
| TR-floor-and-boss-definitions-014 | 所有时长是整数秒或整数毫秒（`periodMs`/`stunMsBase`/`resolveTimeoutSec`/`healPerSec`）；`periodMs` 在 15 层间须单调不增 | Core | :106 |
| TR-floor-and-boss-definitions-015 | 每行在加载时解析并校验；任何无效行须以具名错误让启动失败，而不是启动游戏 | Core | :114 |
| TR-floor-and-boss-definitions-016 | 同时只驻留一层，经 `setFloor(id)`；本系统不持跨层状态，永不读写存档片 | Core | :115 |
| TR-floor-and-boss-definitions-017 | `setFloor` 遇表中不存在的层须抛具名 `UnknownFloorError(floor)`，永不钳到末行，也不映射进系统 1 的 `FailureReason` | Save/Load | :437 |
| TR-floor-and-boss-definitions-018 | 敌人护甲来自 `ARMOR_MIN/ARMOR_STEP/ARMOR_MAX` 加 `FAMILY_ARMOR`（单调不增、下限 2），受系统 5 安全表约束；本系统不提供运行期越界保护 | Core | :136 |
| TR-floor-and-boss-definitions-019 | `incomingPEN` 是来自 `ENEMY_PEN_PROFILE[bandIndex][slot]` 与 `BOSS_PEN[bossId]` 的整数千分比；本系统永不产出 > 900 的值 | Core | :172 |
| TR-floor-and-boss-definitions-020 | `stunMsBase` 来自 `STUN_PROFILE[bandIndex][slot]`，整数毫秒；每个 band（含 band 0）须至少一只控制型敌人，使 `RES` 永不成为死属性 | Core | :204 |
| TR-floor-and-boss-definitions-021 | band 数值模板生成器须四舍五入为 `Math.floor(x + 0.5)`（round half up），不能用银行家舍入，因 AC 断言 1313 对 1312 ms 这类单值 | Core | :252 |
| TR-floor-and-boss-definitions-022 | F6 的墙判定须纯整数（整数除 + `ceil`/`floor`），`damageTaken` 以伤害点计而非毫秒，`hitsIn` 向下取整 | Core | :320 |
| TR-floor-and-boss-definitions-023 | `FLOOR_COUNT` 与 `BOSS_FLOORS` 须由本系统的楼层表导出给系统 16；下游硬编码 15 或 `[5,10,15]` 是禁止的；系统 16 不得读 `levelCap` | Core | :497 |
| TR-floor-and-boss-definitions-024 | 系统 6 须从 `EnemyRow` 读全部敌人数值、不得硬编码怪物常数；系统 10 须把一层的 2–3 个 `EnemyRow` 当作遭遇**种类**，同屏一次一只 | Core | :488 |

### 系统 5 — `attributes-and-derived-stats`（21 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-attributes-and-derived-stats-001 | 属性集恰五个整数 `{POW, SPD, RES, VIT, HP}`，各 ≥ 1；`PEN` 不是属性，不得引入第六个 | Core | attributes-and-derived-stats.md:52 |
| TR-attributes-and-derived-stats-002 | `damage(POW, enemyArmor, PEN) = max(1, POW - floor(enemyArmor * (1 - clamp(PEN, 0, PEN_CAP))))`，`PEN_CAP = 0.90`，返回 1..POW 的整数 | Core | :165 |
| TR-attributes-and-derived-stats-003 | `atkPeriodMs(SPD) = clamp(ceil(10000 / SPD), 200, 2000)`，整数毫秒，是 `SPD` 的唯一消费者 | Core | :197 |
| TR-attributes-and-derived-stats-004 | `armor = VIT × ARMOR_PER_VIT`，然后 `effArmor = max(0, floor(armor × (1 − incomingPEN)))`，再 `DR = min(ARMOR_CAP, effArmor/(effArmor+ARMOR_K))`；floor 恰做一次，在 `DR` 前 | Core | :222 |
| TR-attributes-and-derived-stats-005 | `maxHp(HP) = HP × HP_PER_POINT`，整数；旧的 `regenPerS` 通道不存在 | Core | :93 |
| TR-attributes-and-derived-stats-006 | `stunMs_eff` 须用整数安全式 `max(ceil(stunMs_base × (100−CC_CAP_PCT)/100), ceil(stunMs_base × CC_K/(RES+CC_K)))`，使 20% 下限在 `RES = 160` 之上仍成立 | Core | :345 |
| TR-attributes-and-derived-stats-007 | 属性合成 `attr = clamp(1, floor((base + Σflat) × (1 + Σpct)), 200)`；百分比相加不相乘；flat/pct 在任何派生运行前合并 | Core | :282 |
| TR-attributes-and-derived-stats-008 | 百分比以整数千分比存储与求和（`PCT_STORAGE_SCALE = 1000`）；不得有浮点百分比进合成 | Core | :474 |
| TR-attributes-and-derived-stats-009 | 整个模块纯：入参是五个整数加敌人 `armor`/`incomingPEN`/`stunMs_base`，出参是派生值；无 RNG、无时钟、无 DOM、无装备数组、无外部读 | Core | :110 |
| TR-attributes-and-derived-stats-010 | 所有派生量是整数或精确有理数（分子/分母或定点）；浮点只存在于 UI 格式化层 | Core | :107 |
| TR-attributes-and-derived-stats-011 | 系统 8 须输出 `{POW,SPD,RES,VIT,HP}` 整数加有理 `PEN`，且不得输出派生值、不得把 flat 加成直接加到派生量上 | Core | :427 |
| TR-attributes-and-derived-stats-012 | 系统 6 须消费 `damage`/`atkPeriodMs`/`maxHp`/`DR`/`ccReduction`/`stunMs_eff`，且不得自带任何系数 | Core | :150 |
| TR-attributes-and-derived-stats-013 | 敌人与 Boss 永不携带五属性；系统 4 直接给 `armor`/`hp`/`damage`/`period`/`incomingPEN`/`stun` | Core | :134 |
| TR-attributes-and-derived-stats-014 | 系统 3 须保证 `PEN` 是百分比、可加叠加、封顶低于 100%、存为整数千分比；否则 `effArmor` 会变负 | Core | :157 |
| TR-attributes-and-derived-stats-015 | 系统 4 须为每个带破甲的敌人给 `incomingPEN ∈ [0, 0.90]` | Core | :438 |
| TR-attributes-and-derived-stats-016 | 系统 4 须每 band 定义至少一只带 `stunMs_base` 的控制型敌人（band 2–3 强制），否则 `RES` 是死属性 | Core | :439 |
| TR-attributes-and-derived-stats-017 | 系统 4 的 `enemyArmor` 须留在安全表内（点池 41/51/61 时约 20/30/40）；本系统不提供运行期钳制，视越界为数据错误 | Core | :486 |
| TR-attributes-and-derived-stats-018 | 系统 6 须设战斗时长上限或 Boss 递增伤害，使高护甲低 DPS 的配装不能永远存活 | Core | :440 |
| TR-attributes-and-derived-stats-019 | 系统 14 的随从须独立算自己的属性，不得继承玩家的 `Σpct` | Core | :441 |
| TR-attributes-and-derived-stats-020 | `ARMOR_PER_VIT`/`HP_PER_POINT`/`ARMOR_K`/`ARMOR_CAP`/`CC_K`/`CC_CAP`/`PEN_CAP` 归本系统；改任一个须重跑 F6 非塌缩证明 | Core | :464 |
| TR-attributes-and-derived-stats-021 | 不得存在伤害浮动项：战斗数学里没有随机乘数，同一配装永远产出同一命中数 | Core | :501 |

### 系统 6 — `combat-resolution`（21 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-combat-resolution-001 | `resolveFloorCombat(input: CombatInput) -> CombatOutcome` 纯：无时钟、无 RNG 参数、无内部状态、无 DOM | Core | combat-resolution.md:69 |
| TR-combat-resolution-002 | `CombatInput.player` 恰为 `{POW,SPD,VIT,HP,RES,PEN: int}`，六个都在**顶层**（不嵌套在 `flat` 下）；`PEN` 是 0–900 整数千分比 | Core | :78 |
| TR-combat-resolution-003 | `CombatInput.companion` 恰为 `{DAMAGE: int, PERIOD: int}`，由系统 14 提供（本系统不选） | Core | :83 |
| TR-combat-resolution-004 | `CombatInput.enemy` 是系统 4 原样传入的 `EnemyRow`；解算器不得读 `family` 或 `slot` | Core | :87 |
| TR-combat-resolution-005 | `CombatInput` 同时带 `timeoutSec: int` 与 `corrosionOnsetSec: int \| null`（band 2 传 20，其余 null） | Core | :88 |
| TR-combat-resolution-006 | `CombatOutcome` 恰九个字段：`outcome, tMs, playerHpLeft, enemyHpLeft, damageDealt, damageTaken, playerHits, companionHits, enemyHits, events` | Core | :98 |
| TR-combat-resolution-007 | `CombatOutcome.outcome` 是四值闭枚举 `"win"\|"retreat"\|"timeout"\|"permastunned"`（不是布尔），由 7/16/17 消费 | Core | :99 |
| TR-combat-resolution-008 | `playerHpLeft` 与 `enemyHpLeft` 可为负，本系统不得钳制 | Core | :127 |
| TR-combat-resolution-009 | `stunMs_eff >= enemy.periodMs` 时立即返回 `"permastunned"`（终态，早于超时），作为数据错误信号给系统 17 | Core | :123 |
| TR-combat-resolution-010 | `events[]` 须按 `t` 升序，同 `t` 内固定顺序 `playerHit → companionHit → enemyHit` | Rendering | :397 |
| TR-combat-resolution-011 | `events[]` 物化为单个已分配数组（最坏约 1257 项），不是惰性流；本系统不截断，截断是渲染方的事 | Rendering | :414 |
| TR-combat-resolution-012 | `ttk`/`ttd` 是单调阶梯函数的最小解，用 `O(log timeoutMs)` 二分；禁止逐 tick 或逐击模拟循环 | Core | :332 |
| TR-combat-resolution-013 | `PEN` 在 F1 内被钳到 `[0, 900]`，无视上游值 | Core | :93 |
| TR-combat-resolution-014 | 判定顺序是规范的：`ttk === ttd`（及并列）判 `"retreat"`；`retreat` 优先于 `win` | Core | :125 |
| TR-combat-resolution-015 | `corrosionOnsetSec` 非 null 时，从该时刻起 `effArmor` 整数除法减半并重算 `DR`/`hitTaken`（分界点归腐蚀前那一击） | Core | :145 |
| TR-combat-resolution-016 | 本系统要求系统 4 在加载期校验 `damage >= 1`、`stunMs_base < periodMs`、`hp >= 1`；要求系统 5 保证 `POW/SPD/VIT/HP >= 1` | Core | :544 |
| TR-combat-resolution-017 | 解算器是 `boss-build-check` 的**兄弟**而非其上游：不得向系统 15 暴露接口，签名里不得有 `rng` 参数（类型级保证） | Core | :141 |
| TR-combat-resolution-018 | 解算器不得触 DOM、不得读时钟；所有时序入参以参数到达 | Core | :569 |
| TR-combat-resolution-019 | 属性合成委托出去：解算器消费系统 5 的五个纯函数，自己一个也不做 | Core | :170 |
| TR-combat-resolution-020 | `companion.PERIOD >= 200` 是对系统 14 输出的硬前置；低于它会令随从 DPS 主导 | Core | :552 |
| TR-combat-resolution-021 | 闭式结果在 1 Hz 服务端重放与 60 Hz 浏览器 tick 之间须逐位相同（tick 率无关） | Core | :24 |

### 系统 7 — `xp-and-levels`（18 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-xp-and-levels-001 | `LevelsSlice` 恰为 `{level: int, xp: int, unspentPoints: int}`，即整个 `levels` 片 | Save/Load | xp-and-levels.md:91 |
| TR-xp-and-levels-002 | 本系统是 `levels` 片（含 `unspentPoints`）的唯一写者；系统 12 不得直接写该片 | Persistence | :89 |
| TR-xp-and-levels-003 | `grantXP` 纯函数，返回新 `LevelsSlice`（不改原对象、无 RNG、无时钟），好让 18 重放 | Core | :106 |
| TR-xp-and-levels-004 | 只有 `CombatOutcome.outcome ∈ {"win","retreat"}` 时给 XP；`timeout`/`permastunned` 给零 | Core | :109 |
| TR-xp-and-levels-005 | `level === levelCap` 时丢弃来 XP 并把 `xp` 置 0 —— 溢出永不保留 | Core | :124 |
| TR-xp-and-levels-006 | `level` 单调不减；respec（系统 12）永不降它 | Core | :134 |
| TR-xp-and-levels-007 | `unspentPoints` 只能经 `spendPoint` 入口减少，不得被系统 12 直接写片扣除 | Persistence | :99 |
| TR-xp-and-levels-008 | `parse` 须强制：`1 ≤ level ≤ levelCap`、`unspentPoints ≤ level − 1`、`0 ≤ xp < xpToNext(level)`、且在 cap 时 `xp == 0` | Save/Load | :284 |
| TR-xp-and-levels-009 | `level > levelCap` 须被 `parse` 拒成 `slice-malformed`，永不静默接受或钳制 | Save/Load | :313 |
| TR-xp-and-levels-010 | 非「非负整数」的 `gain` 须抛 `RangeError('gain-invalid')`；不得静默钳制 | Core | :317 |
| TR-xp-and-levels-011 | `xpToNext(L) = XP_BASE × L` 是唯一曲线形状旋钮；`XP_BASE = 0` 须在加载期拒绝 | Core | :183 |
| TR-xp-and-levels-012 | `levelCap` 按 `bandIndex` 从系统 4 读；`bandIndex` 变化会重新开放升级且不结转 XP | Core | :148 |
| TR-xp-and-levels-013 | `EnemyRow.xpReward: int` 是唯一 XP 来源，须是系统 4 拥有的非负整数字段 | Core | :160 |
| TR-xp-and-levels-014 | `levels` 片须带全部三字段通过存/读往返，并在 decode 时通过 `parse` | Save/Load | :91 |
| TR-xp-and-levels-015 | `grantXP` 须能被 18 的离线批处理用累积 gain 重放 | Core | :170 |
| TR-xp-and-levels-016 | 本系统无 RNG、无时钟读；所有输入是参数 | Core | :418 |
| TR-xp-and-levels-017 | 系统 16 不得读 `level`、不得调 `isCapped`；唯一依赖是「溢出 XP 确实被丢弃」这一事实 | Core | :169 |
| TR-xp-and-levels-018 | 不得有自动加点：`unspentPoints` 一直存着，直到系统 12 花掉 | Persistence | :76 |

### 系统 8 — `equipment-and-statblock`（21 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-equipment-and-statblock-001 | 唯一输出类型是 `StatBlock = {flat: {POW,SPD,RES,VIT,HP}, pct: {...}, PEN_permille: int}` —— 五个属性嵌在 `flat`/`pct` 下，**没有顶层 `POW`** | Core | equipment-and-statblock.md:71 |
| TR-equipment-and-statblock-002 | 每个 `flat[attr] >= 0`（上游不允许负词条） | Core | :251 |
| TR-equipment-and-statblock-003 | `pct` 必须始终在场并在 MVP 显式写零；省略该字段是禁止的，好让 `parse` 区分 MVP 存档与损坏存档 | Save/Load | :151 |
| TR-equipment-and-statblock-004 | `PEN_permille = min(900, Σ derived.PEN)` —— 先求和、再钳一次，永不逐件钳 | Core | :141 |
| TR-equipment-and-statblock-005 | `compose(equipped, deriveAffixes) -> StatBlock` 纯：无时钟、无 RNG、无玩家状态、无缓存 | Core | :109 |
| TR-equipment-and-statblock-006 | 所有逐件词条值须来自系统 3 的 `deriveAffixes`；本系统不得缓存或自行派生 | Core | :115 |
| TR-equipment-and-statblock-007 | `EquipSlice` 恰为 `{equipped: {weapon?, armor?, charm?}, submittedBuild: SubmittedSnapshot \| null}`；`SubmittedSnapshot = {block: StatBlock, submittedAt: int}` | Save/Load | :88 |
| TR-equipment-and-statblock-008 | `submittedBuild.block` 是合成后 `StatBlock` 的深值拷贝，永不是 `Item` 对象的引用 | Persistence | :105 |
| TR-equipment-and-statblock-009 | `submittedBuild` 只在 `submit()` 内赋值；`equip`/`unequip` 须不动它 | Persistence | :99 |
| TR-equipment-and-statblock-010 | `submit(state, now)` 冻结 `compose(state.equipped)`，并把 `now`（Unix 秒）只写进 `submittedAt`；`now` 不得进 `compose` | Core | :266 |
| TR-equipment-and-statblock-011 | 三个装备位须持不同物品；`equip` 拒 `item-already-equipped`，`parse` 把重复拒成 `slice-malformed` | Save/Load | :125 |
| TR-equipment-and-statblock-012 | 任意空位子集合法；`compose({})` 返回全零 `StatBlock` | Core | :133 |
| TR-equipment-and-statblock-013 | 本系统是 `equip` 片的 `make`/`parse`/`migrate` 唯一作者 | Persistence | :191 |
| TR-equipment-and-statblock-014 | `submittedBuild === null` 意为「从未提交」；系统 15 须在该状态拒绝一次 Boss 检查，而不是当成失败 | Core | :90 |
| TR-equipment-and-statblock-015 | 系统 5 的 F5 须接收 `Σflat` 与 `Σpct` 做最终属性合成；系统 8 不得调 F5、不得输出派生战斗值 | Core | :22 |
| TR-equipment-and-statblock-016 | 系统 3 的 `deriveAffixes` 须纯/无缓存、`PEN` 以整数千分比返回（非浮点）、永不产出负词条 | Core | :408 |
| TR-equipment-and-statblock-017 | 刻意没有「回滚到上次提交」的转换；UI 不得暴露它 | UI | :170 |
| TR-equipment-and-statblock-018 | `StatBlock` 不得含派生值（`damage`/`atkPeriodMs`/`maxHp`/`DR`/`ccReduction`） | Core | :22 |
| TR-equipment-and-statblock-019 | `equip` 片（装备加冻结的 `submittedBuild`）持久化在信封里，且只按装备迁移 | Save/Load | :191 |
| TR-equipment-and-statblock-020 | 本系统不做自动装备；装备变化只由玩家驱动 | Core | :170 |
| TR-equipment-and-statblock-021 | `compose` 须按固定槽位顺序迭代，且与迭代顺序无关（同一 `equipped` → 深等 `StatBlock`） | Core | :251 |

### 系统 9 — `loot-and-auto-pickup`（18 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-loot-and-auto-pickup-001 | `onCombatResult(seed, outcome, floorIndex, lootBand, cursor, filter)` 须是六个参数的纯函数，无模块级状态 | Core | loot-and-auto-pickup.md:92 |
| TR-loot-and-auto-pickup-002 | `allocEvent(cursor)` 返回 `{eventId, nextCursor}`；调用方须解构 `eventId`，永不自己做 `cursor + n` | Core | :112 |
| TR-loot-and-auto-pickup-003 | 每件生成的物品恰消费一个 `allocEvent`，且只在 index 0/1/2 按该固定顺序采样 `hash32(seed, RNG_DOMAIN.LOOT, eventId, index)` | Core | :113 |
| TR-loot-and-auto-pickup-004 | 采样顺序是存档兼容契约：重排三次采样会作废所有既有存档的掉落序列 | Save/Load | :117 |
| TR-loot-and-auto-pickup-005 | `RNG_DOMAIN.LOOT` 是常量 `1`，须作为域参数传给本系统每次 `hash32` | Core | :267 |
| TR-loot-and-auto-pickup-006 | `dropCount(thr, mult)` 须实现 `1 + (thr < (mult − 1.0) × 1000)`，`thr = hash32(..., e0, 3) mod 1000` 只由调用方读；`dropOne` 永不读 index 3 | Core | :377 |
| TR-loot-and-auto-pickup-007 | `LOOT_BY_BAND[band].dropMultiplier` 归系统 9，恰三行，接受集恰为 `{1.0, 1.25, 1.5}`，否则加载期拒绝 | Core | :150 |
| TR-loot-and-auto-pickup-008 | `dropOne(seed, eventId, lootBand, floorIndex) -> Item` 不得推进任何游标，且须满足 `item.ilvl === floorIndex` | Core | :320 |
| TR-loot-and-auto-pickup-009 | `seed: uint32` 须是显式参数，来自存档 `meta`，永不是模块全局量，否则系统不可重放 | Persistence | :365 |
| TR-loot-and-auto-pickup-010 | `RARITY_WEIGHTS[lootBand]` 须是 `RARITY` 的按 band 前缀，每权重 ≥ 1，长度 2 或 4，和恰为 1,000,000，由 `validateLootConfig(tables)` 校验 | Core | :132 |
| TR-loot-and-auto-pickup-011 | `FilterPreset` 是 `{minRarity, slots, attrs, minAttr, minValue}` —— 五个整数、位掩码而非 `Set`，因信封往返守卫拒绝非朴素内建 | Persistence | :162 |
| TR-loot-and-auto-pickup-012 | `filterPresets: FilterPreset[3]` 按 `lootBand` 索引，持久化在系统 19 的 `bag` 片 version 3 里；系统 9 自己不拥有任何存档字段 | Save/Load | :170 |
| TR-loot-and-auto-pickup-013 | `passesFilter(item, filter) -> bool` 须是全函数：永不抛，捕获 `deriveAffixes`/`slot()` 的任何错误，遇未知 `rarity` 失败关闭 | Core | :436 |
| TR-loot-and-auto-pickup-014 | `passesFilter` 须把 `item.spec` 传进 `deriveAffixes`，否则定向购买的物品会按其购买前形状被过滤 | Core | :507 |
| TR-loot-and-auto-pickup-015 | `passesFilter` 只可读物品自身字段加 `slot()`/`deriveAffixes` 输出；永不读 `equipped`、战斗结果或时钟 | Core | :193 |
| TR-loot-and-auto-pickup-016 | `onCombatResult` 恰返回 `{drops, filteredOut, cursor}`，不写任何片字段；`filteredOut` 是计数不是列表 | Core | :223 |
| TR-loot-and-auto-pickup-017 | 通过过滤但撞上满包的物品**不得**计入 `filteredOut` —— 两通道互斥，好让 13 的累加器每件最多记一次 | Core | :230 |
| TR-loot-and-auto-pickup-018 | `bag` 片的 `migrate[2]` 须产出 `filterPresets`，band 0 全通过、band 1/2 `minRarity: 1` | Save/Load | :246 |

### 系统 10 — `auto-explore-and-encounters`（21 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-auto-explore-and-encounters-001 | `stepFloor(input: FloorInput) -> FloorResult` 纯，无 `Math.random`、无 `Date.now`；时钟由调用方持有 | Core | auto-explore-and-encounters.md:132 |
| TR-auto-explore-and-encounters-002 | `FloorInput` 须带：当前楼层、`cursor`、玩家 `StatBlock`、当前姿态、`roomsDone ∈ [0,20]` | Core | :138 |
| TR-auto-explore-and-encounters-003 | `FloorResult` 须返回：新 `cursor`、每次遭遇的 `CombatOutcome`、`cleared`、`blocked`/boss-reached、整数秒耗时 | Core | :138 |
| TR-auto-explore-and-encounters-004 | `rooms` 是 `{count: 20, types: int[20]}`，`types[i] ∈ {0,1}`；本系统输出里不出现像素或光池坐标 | Rendering | :124 |
| TR-auto-explore-and-encounters-005 | `drawEncounter(h, floor)` 须返回 `floor.enemies[]` 的一个成员，禁止构造新 `EnemyRow` | Core | :81 |
| TR-auto-explore-and-encounters-006 | 每次遭遇恰消费一个 `allocEvent(cursor)`，只用 `index = 0`；一次遭遇内无第二次抽取 | Core | :94 |
| TR-auto-explore-and-encounters-007 | 遭遇采样用 `nextUint32(seed, RNG_DOMAIN.ENCOUNTER, eventId, 0)` 与 `weightedPick(h, weights)`；禁止 `rangeDraw` | Core | :92 |
| TR-auto-explore-and-encounters-008 | `floorTimeSec = ROOM_COUNT × ROOM_S + Σ ceil(battle.tMs / 1000)`，产出整数秒 | Core | :73 |
| TR-auto-explore-and-encounters-009 | 战斗时长用 `ceil` 取整，永不用 `round`，使离线下能跑赢在线 | Core | :221 |
| TR-auto-explore-and-encounters-010 | 危害规则在本系统只有一份实现；离线与在线须调同一个 `stepFloor` | Core | :110 |
| TR-auto-explore-and-encounters-011 | 对 `corrosion`，本系统只把 `corrosionOnsetSec = CORROSION_ONSET_SEC` 传进 `resolveFloorCombat`，不得自行实现减半公式 | Core | :116 |
| TR-auto-explore-and-encounters-012 | 对 `narrow`，本系统只向系统 14 声明「本次遭遇只一个姿态生效」，不选是哪个 | Core | :115 |
| TR-auto-explore-and-encounters-013 | 房间类型排布须由楼层号加 `corridorRoomPermille` 确定性导出，永不用 RNG，使重载不会移动走廊 | Rendering | :130 |
| TR-auto-explore-and-encounters-014 | `corridorCount = round(corridorRoomPermille × 20 / 1000)` 用 half-up；越界或非整数在加载期拒绝 | Core | :285 |
| TR-auto-explore-and-encounters-015 | 本系统不拥有任何存档字段；`roomsDone` 只在 `FloorInput`/内存里，楼层是存档的最细粒度 | Save/Load | :142 |
| TR-auto-explore-and-encounters-016 | 只有 Boss 检查阻塞推进；`win`/`retreat`/`timeout`/`permastunned` 在本层内都继续 | Core | :104 |
| TR-auto-explore-and-encounters-017 | 在 Boss 层调 `resolveBoss(build, bossDef)`（两参、无 rng）并报 `pass`/`fail`；不记录连败 | Core | :106 |
| TR-auto-explore-and-encounters-018 | `floor.encounterWeights` 须是与 `floor.enemies[]` 等长同序的 `number[]`，每项 ≥ 1，和 ≤ 2^32−1 | Core | :264 |
| TR-auto-explore-and-encounters-019 | `hazard` 是系统 4 按层给的闭枚举 `{none, narrow, corrosion}` | Core | :403 |
| TR-auto-explore-and-encounters-020 | 系统 18 须重放 `stepFloor` 而非自行算遭遇；系统 16 须拥有连败计数器 | Core | :409 |
| TR-auto-explore-and-encounters-021 | 三个节奏常量（`ROOM_COUNT=20`、`ROOM_S=110`、`ENCOUNTER_COUNT=10`）是全项目常量，不是按层字段 | Core | :68 |

### 系统 11 — `chest-system`（17 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-chest-system-001 | `chests` 片恰为 `{queue: Chest[], pending: Chest\|null}`，`Chest = {eventId: uint32, tier: 1\|2\|3}` | Save/Load | chest-system.md:152 |
| TR-chest-system-002 | `chest.eventId` 须在**累积时**由 `allocEvent` 分配，永不在开箱时，使开箱顺序不能改变游标 | Core | :159 |
| TR-chest-system-003 | `openChest` 须让 `cursor` 不变；开箱对 RNG 状态只读 | Core | :321 |
| TR-chest-system-004 | 因队列到上限而被丢弃的宝箱**不得**分配 `eventId`，使空等不会膨胀 `cursor` | Persistence | :406 |
| TR-chest-system-005 | `scheduledChests(elapsedSec, alreadyHeld)` 纯，只读整数秒（永不 `Date.now()`），且钳到 `CHEST_CAP − alreadyHeld` 而非 `CHEST_CAP` | Core | :224 |
| TR-chest-system-006 | `CHEST_INTERVAL_S = 2160` 与 `CHEST_CAP = 30` 归系统 11，二者共同定义 18 h 饱和点 | Core | :73 |
| TR-chest-system-007 | `chestSize(h)` 用 `weightedPick(h, CHEST_TIER_WEIGHTS)` 权重 `[60,30,10]`；`CHEST_TIER_ITEMS.length ≠ CHEST_TIER_WEIGHTS.length` 时加载期拒绝 | Core | :262 |
| TR-chest-system-008 | `openChest` 须经纯 `nextUint32(seed, CHEST, chest.eventId, i)` 对 `i ∈ 0…t−1` 采样，产出恰 `t = CHEST_TIER_ITEMS[tier]` 件 | Core | :290 |
| TR-chest-system-009 | `RNG_DOMAIN.CHEST` 是常量 `3`，与 `RNG_DOMAIN.LOOT = 1` 区分 | Core | :184 |
| TR-chest-system-010 | `BOSS_CHEST_RARITY = {0:'rare', 1:'epic', 2:'legendary'}` 须是显式表、无 RNG，`lootBand > 2` 加载期拒绝 | Core | :330 |
| TR-chest-system-011 | `queue` 与 `pending` 是独立集合：`CHEST_CAP` 只作用于 `queue`，Boss 箱永不占队列位 | Core | :140 |
| TR-chest-system-012 | `pending` 须在换层后仍未开地存活；「每层一次」是产出约束、不是持有限制 | Save/Load | :392 |
| TR-chest-system-013 | `stepChests` 须在 C-3 链第 4 位被调（`6→8→10→11→15→16→9→19`），在战斗/掉落系统之前 | Core | :140 |
| TR-chest-system-014 | 手动与自动开箱模式须产出相同内容；模式只选择触发时机，因 `eventId` 在累积时已固定 | Core | :402 |
| TR-chest-system-015 | 系统 11 不得读系统 16 的停滞状态；它只读经过秒数，不持「我卡住了」标志 | Core | :384 |
| TR-chest-system-016 | 宝箱产出须交给系统 19 的 `admit` 并按 19 的规则溢出；系统 11 不得写 `bag` 或 `essence` | Core | :211 |
| TR-chest-system-017 | 系统 11 不得拥有稀有度权重或词条派生 —— `dropOne` 是唯一的内容入口 | Core | :91 |

### 系统 12 — `attribute-points-and-respec`（14 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-attribute-points-and-respec-001 | `points = {POW: int, SPD: int, RES: int, VIT: int}` 存**已加点数**，永不存派生属性值 | Core | attribute-points-and-respec.md:82 |
| TR-attribute-points-and-respec-002 | `submittedBuild.points` 须恰为 `{POW,SPD,RES,VIT}` 非负整数，回答系统 8 的 OQ1 | Core | :120 |
| TR-attribute-points-and-respec-003 | `spendPoint(state, attr) -> state'` 须把 `unspentPoints = 0` 拒成 `no-points-to-spend`，未知属性名拒成 `unknown-attribute` | Core | :96 |
| TR-attribute-points-and-respec-004 | `respec(state)` 把 `Σ points[X]` 退给 `unspentPoints` 并把 `points` 归零，无代价、不降级、不限次数 | Core | :109 |
| TR-attribute-points-and-respec-005 | `pointBonus(points, attr) = points[attr] × POINT_VALUE`，`POINT_VALUE = 2`，注入而非每处内联 | Core | :213 |
| TR-attribute-points-and-respec-006 | 跨片不变量 `unspentPoints + Σ points[X] = level − 1` 须按等式校验，不是上界 | Persistence | :267 |
| TR-attribute-points-and-respec-007 | 违反守恒式的存档须双向拒成 `slice-malformed`，永不静默修复 | Save/Load | :142 |
| TR-attribute-points-and-respec-008 | 加点不得改变活着的 `StatBlock`；只在下次 `submittedBuild` 提交时生效 | Core | :122 |
| TR-attribute-points-and-respec-009 | 系统 12 不拥有任何片：`unspentPoints` 在 `levels`（7），`points` 在 `equip`（8） | Save/Load | :133 |
| TR-attribute-points-and-respec-010 | 系统 12 永不算 `attr` —— 系统 5 拥有消费 `points × POINT_VALUE` 的合成公式 | Core | :104 |
| TR-attribute-points-and-respec-011 | 系统 8 须把 `points` 原样并进 `submittedBuild`、无额外缩放，避免重复施加 `POINT_VALUE` | Core | :383 |
| TR-attribute-points-and-respec-012 | 系统 15 须读 `submittedBuild.points`，不得独立重算属性 | Core | :193 |
| TR-attribute-points-and-respec-013 | `points` 在新档初始化为 `{0,0,0,0}`，迁移也须产同形状 | Save/Load | :152 |
| TR-attribute-points-and-respec-014 | `Σ points = 0` 时的 `respec` 是合法空操作，不是错误 | Core | :109 |

### 系统 13 — `essence-and-dismantle`（16 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-essence-and-dismantle-001 | `essence` 片恰为 `{value: int, accumulator: int}`，`accumulator ∈ [0,199]`、`value ≥ 0` | Save/Load | essence-and-dismantle.md:149 |
| TR-essence-and-dismantle-002 | 系统 13 是 `essence.value` 与 `essence.accumulator` 的唯一写者；其他系统只读 `value` | Persistence | :146 |
| TR-essence-and-dismantle-003 | `overflowYield(acc, n) = {essence: floor((acc+n)/200), remainder: (acc+n) mod 200}` 是归系统 3 F5 的纯函数；13 只调用并写回其结果 | Core | :235 |
| TR-essence-and-dismantle-004 | 溢出累加器须是整数 —— 浮点 `0.005/件` 会破坏 `structuredClone` 往返确定性 | Save/Load | :89 |
| TR-essence-and-dismantle-005 | 溢出通道须每批事件施加一次，不是每件一次（`overflowYield(acc, n)`，`n` 为聚合值） | Core | :89 |
| TR-essence-and-dismantle-006 | 手动拆解定价受 `provenance` 门控：`thisSession` 直接把 `n × 1` 加到 `value`，不动 `accumulator` | Core | :170 |
| TR-essence-and-dismantle-007 | 手动拆解的 `carriedOver` 物品须进同一个 `overflowYield` 累加器并按溢出费率计价，不是 1.0 | Core | :171 |
| TR-essence-and-dismantle-008 | `accumulator` 只在溢出通道事件变化；整数 1.0 路径须不动它 | Core | :176 |
| TR-essence-and-dismantle-009 | `FORGE_UPGRADE_COST = 120` 与 `FORGE_SPEC_COST = 120` 归 13；余额不足拒成 `insufficient-essence` 且不改状态 | Core | :102 |
| TR-essence-and-dismantle-010 | `forgeSpec(item, alloc) -> item'` 确定性、无 RNG；要求 `Σalloc = B = 24`、`\|alloc\| ≤ k_max + spec.kBoost`、`alloc.PEN ≤ PEN_MAX_POINTS[rarity]` | Core | :124 |
| TR-essence-and-dismantle-011 | 升档写 `item.spec.kBoost += 1` 封顶 3，在**扣费前**拒成 `kboost-capped` | Core | :379 |
| TR-essence-and-dismantle-012 | `effectiveKMax(item) = min(4, K_MAX[rarity] + (spec?.kBoost ?? 0))` 是 `kBoost` 增力的唯一通道；它永不抬 `PEN_MAX_POINTS` | Core | :303 |
| TR-essence-and-dismantle-013 | 升档与定向购买永不得改 `rarity` 或 `affixSeed`；`spec` 须留在物品哈希之外 | Core | :105 |
| TR-essence-and-dismantle-014 | 系统 13 不得构造新 `Item` —— 沉没只作用于已在包内或已装备的物品 | Core | :144 |
| TR-essence-and-dismantle-015 | 系统 13 是 `Item.spec` 的唯一写者，且本阶段不新增 `essence` 片字段 | Persistence | :155 |
| TR-essence-and-dismantle-016 | 经 18/19 从 9 到达的 `filteredOut` 批量计数须作为入参 `n` 接受；13 不得自行计算它 | Core | :413 |

### 系统 14 — `companion-and-stances`（19 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-companion-and-stances-001 | `STANCES = ['guard','burst','disrupt']` 是闭集；`activeStance` 任何时刻恰有一个值，不存在 null/undefined 态 | Core | companion-and-stances.md:73 |
| TR-companion-and-stances-002 | `stanceModifiers(stance) -> {interceptPermille, companionDamage, enemyPenReduction, enemyPeriod}` 是纯表查，返回四个整数、无其他输出 | Core | :210 |
| TR-companion-and-stances-003 | `STANCE_DEFS` 是跨系统契约：guard `{400,1000,0,1000}`、burst `{0,2500,0,1000}`、disrupt `{0,800,900,1600}`；系统 6 与渲染方读该表 | Core | :135 |
| TR-companion-and-stances-004 | `submittedBuild.stance` 是单枚举值（不是数组/集合），是系统 15 组装 Boss 检查的三输入之一 | Core | :78 |
| TR-companion-and-stances-005 | 本系统写 `stance` 字段；系统 8 与 12 不得写它 | Persistence | :130 |
| TR-companion-and-stances-006 | 系统 6 须接受四个姿态乘数，并把 `companionDamage` 同时施加到 `dealt(T)` 与 F4 的 `companionDpsMilli`；否则姿态改变不了 TTK | Core | :92 |
| TR-companion-and-stances-007 | `COMPANION_DAMAGE` 须为 `10`（约玩家 DPS 的 43%）；为 3 时 burst 失去杠杆、guard 统治 ≥99% | Core | :20 |
| TR-companion-and-stances-008 | `localHit = max(1, ceil(hitTaken × (1000 − interceptPermille)/1000))`；任何姿态不得把进伤降到 0 | Core | :94 |
| TR-companion-and-stances-009 | `enemyPeriod = max(1, ceil(enemy.periodMs × enemyPeriodPermille/1000))`；任何姿态不得把敌人周期压到 0 | Core | :96 |
| TR-companion-and-stances-010 | `disrupt` 削的是敌人的 `incomingPEN`（不是敌人护甲）：`enemyPEN_eff = floor(enemy.incomingPEN × 100/1000)` | Core | :108 |
| TR-companion-and-stances-011 | 姿态永不因进层或进遭遇自动切换；只由玩家显式动作改变（且要重新提交才影响 Boss 检查） | Core | :160 |
| TR-companion-and-stances-012 | 把姿态置为 null/undefined 须拒成 `invalid-stance` 且不改状态；`stanceModifiers` 遇未知值同样拒绝 | Core | :163 |
| TR-companion-and-stances-013 | 本系统是纯数据：不做战斗解算、不做动画决策、无 RNG | Core | :132 |
| TR-companion-and-stances-014 | 系统 10 的 `narrow` 声明在此退化为恒真（总是一个姿态生效）；系统 10 的 `getActiveStance(hazard, stances)` 不必要 | Core | :144 |
| TR-companion-and-stances-015 | 视觉层（23/24）须读同一张 `STANCE_DEFS` 表，为每个姿态选不同动画/弹道/站位 | Animation | :142 |
| TR-companion-and-stances-016 | `stance` 值须在拥有它的片里跨存/读持久化；姿态缺失是无效，永不取默认 | Save/Load | :130 |
| TR-companion-and-stances-017 | 系统 15 须把 `submittedBuild.stance` 当作第三输入消费；系统 17 须能点名失败轴（`survival`/`ttk`/`heal`） | Core | :185 |
| TR-companion-and-stances-018 | `COMPANION_PERIOD = 1500` 由本系统提供（系统 6 的 F4 读它），须在 1000–2500 | Core | :399 |
| TR-companion-and-stances-019 | 姿态到检查腿的映射（`guard→survival`、`burst→ttk`、`disrupt→heal`）是结构性的，调参不得改变它 | Core | :84 |

### 系统 15 — `boss-build-check`（19 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-boss-build-check-001 | `resolveBoss(build: SubmittedBuild, bossDef: BossDef) -> BossOutcome` 须恰两参、无 `rng`（`resolveBoss.length === 2`），取代索引里的三参形式 | Core | boss-build-check.md:100 |
| TR-boss-build-check-002 | `SubmittedBuild` 是 `{block: StatBlock, points: {POW,SPD,RES,VIT}, stance}`；15 只读它、不拥有该类型（信封拥有） | Core | :110 |
| TR-boss-build-check-003 | `assembleBuild` 须**校验而非相加**：`block.POW ≥ points.POW × POINT_VALUE`、`Σpoints ≤ level − 1`，抛 `points-not-folded`/`points-over-budget`/`hp-not-allocatable` | Core | :136 |
| TR-boss-build-check-004 | `BossOutcome.checks[]` 条目形状恰为 `{leg, passed, actual, threshold, unit}`，`checks.length` 按 `legsFor(axis)` 为 1 或 3 | Core | :170 |
| TR-boss-build-check-005 | 腿词汇是闭集：`legsFor('endurance')=['survival']`，`sustain`/`dual` -> `['heal','ttk','survival']`；无第四条腿 | Core | :177 |
| TR-boss-build-check-006 | 每个检查都带 `actual`/`threshold`/`unit`；`survival` 腿的 `actual` 是伤害（非毫秒），其 `unit` 在数据里固定、不由 UI 选 | Core | :185 |
| TR-boss-build-check-007 | `resolveBoss` 纯：无 `Math.random`、无 `Date.now`、不写 `GameState`、不改 `build` 或 `bossDef` | Core | :203 |
| TR-boss-build-check-008 | 确定性：同一 `(build, bossDef)` 每次调用须产出深等的 `BossOutcome` | Core | :222 |
| TR-boss-build-check-009 | 打不死的 Boss 对 `ttk` 返回哨兵 `INFINITY`，永不返回二分上界 | Core | :380 |
| TR-boss-build-check-010 | TTK 二分的边界是 `resolveTimeoutMs × TTK_SEARCH_CAP_PERMILLE / 1000`，`TTK_SEARCH_CAP_PERMILLE = 2000`（安全区 1500–4000） | Core | :635 |
| TR-boss-build-check-011 | 所有腿都算并返回 —— 不在首个失败处短路 | Core | :504 |
| TR-boss-build-check-012 | 自相矛盾的配装抛 `BuildError` 而非返回失败的 `BossOutcome`；`passed:false` 与 `BuildError` 是调用方须分开处理的两种结果 | Core | :555 |
| TR-boss-build-check-013 | `survival` 窗口取决于 `axis`；`sustain` 墙上 `killable = false` 时回落到 `resolveTimeoutSec × 1000`（永不 0、永不错误） | Core | :189 |
| TR-boss-build-check-014 | 15 逐字消费系统 6 的 `dealt(T)`/`taken(T)`/`hitTaken`/`effArmor` 时间线模型；6 里任何改动须传播到 15 | Core | :234 |
| TR-boss-build-check-015 | `BossDef` 整行读取：`axis`/`hp`/`damage`/`periodMs`/`armor`/`incomingPEN`/`healPerSec`/`resolveTimeoutSec` | Core | :233 |
| TR-boss-build-check-016 | 非法 `stance`（不在 `guard\|burst\|disrupt`）抛 `invalid-stance`；永不取默认 | Core | :561 |
| TR-boss-build-check-017 | `submittedBuild` 为 `null` 时函数根本不得被调用 —— `null` 在类型层被拒，不是造一个假失败 | Core | :538 |
| TR-boss-build-check-018 | 15 不持 `consecutiveBossLosses` 或任何计数器；连败、`checksThisAbsence` 与终局判定归 16 | Core | :212 |
| TR-boss-build-check-019 | 下游契约：16 只读 `outcome.passed`，17 只读 `checks[]`，18 每次缺席至多调一次 `resolveBoss`（C-3 链第 5 位） | Core | :243 |

### 系统 16 — `run-progression-stall-and-band-gate`（19 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-run-progression-stall-and-band-gate-001 | `progression` 片恰四字段：`floor`、`consecutiveBossLosses`、`checksThisAbsence`、`cleared` | Save/Load | run-progression-stall-and-band-gate.md:99 |
| TR-run-progression-stall-and-band-gate-002 | 系统 16 是四个 `progression` 字段的唯一写者；其他模块不得定义平行连败计数器 | Persistence | :107 |
| TR-run-progression-stall-and-band-gate-003 | `createProgressionRules(floorTable, tuning)` 须是工厂，`floorCount` 与 `bossFloors` 由楼层表导出，永不硬编码 15 | Core | :228 |
| TR-run-progression-stall-and-band-gate-004 | `tuning = {maxBossChecksPerAbsence: 3, stallThreshold: 5}` 须从 `data/config.json` 注入，好让测试不改源码就能变 | Core | :241 |
| TR-run-progression-stall-and-band-gate-005 | `walkStep(progression) -> progression'` 是推进非 Boss 层的唯一原语；Boss 层或 `cleared` 时原样返回入参 | Core | :232 |
| TR-run-progression-stall-and-band-gate-006 | `recordOfflineCheck(p, passed) -> {progression', stopReason}` 在函数内钳 `checks = min(checks+1, N)` | Core | :233 |
| TR-run-progression-stall-and-band-gate-007 | `recordManualAttempt(p, passed)` 须不动 `checksThisAbsence`，其余楼层/`cleared`/连败语义与离线入口一致 | Core | :234 |
| TR-run-progression-stall-and-band-gate-008 | `canWalk(p)` 须是四项谓词且以 `floor <= FLOOR_COUNT` 结尾（不是 `<`），使 15 层对 Boss 15 检查仍可走 | Core | :360 |
| TR-run-progression-stall-and-band-gate-009 | `maySubmit(p)` 须是与 `canWalk` 分开的谓词，要求 `!cleared`、`isBossFloor(p.floor)`、`!isBossCleared(p.floor)` | Core | :277 |
| TR-run-progression-stall-and-band-gate-010 | `resetAbsence(p)` 只清零 `checksThisAbsence`；不得清 `consecutiveBossLosses` | Core | :237 |
| TR-run-progression-stall-and-band-gate-011 | `stopReason(p)` 须按优先级 `stalled > floor-cap > check-budget > none`，永不产出 `boss-lost` 或 `time-expired` | Core | :406 |
| TR-run-progression-stall-and-band-gate-012 | `StopReason` 是五值闭枚举 `'none'\|'boss-lost'\|'check-budget'\|'floor-cap'\|'stalled'` | Core | :164 |
| TR-run-progression-stall-and-band-gate-013 | `consecutiveBossLosses` 须在 `recordOfflineCheck` 内钳到 `STALL_THRESHOLD`，因纯函数不能指望调用方不再调 | Core | :124 |
| TR-run-progression-stall-and-band-gate-014 | 不变量：`floor` 单调不减且不超 `FLOOR_COUNT`；`cleared` 永不回 false；`cleared ⇒ floor = floorCount ∧ losses = 0` | Save/Load | :313 |
| TR-run-progression-stall-and-band-gate-015 | 本系统不得读时钟、不得调 RNG、不得写 `levels`/`equip`/`bag` | Core | :253 |
| TR-run-progression-stall-and-band-gate-016 | 系统 16 不得读 `level` 或 `levelCap`；`level_cap` 行为完全归系统 7 的 `isCapped` | Core | :611 |
| TR-run-progression-stall-and-band-gate-017 | 系统 15 的输入契约是 `BossOutcome.passed` 单个纯布尔，没有「差一点通过」这种分级 | Core | :611 |
| TR-run-progression-stall-and-band-gate-018 | 系统 18 须在每次缺席开始调 `resetAbsence`、每步调 `canWalk`、用 `walkStep` 推进而非直接写 `p.floor` | Core | :350 |
| TR-run-progression-stall-and-band-gate-019 | 加 `cleared` 是片字段新增，须经系统 1 的迁移链批准（记为 X5） | Save/Load | :99 |

### 系统 17 — `failure-diagnosis`（19 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-failure-diagnosis-001 | 17 导出 `Leg = 'survival'\|'ttk'\|'heal'`、`Mechanism`（六值）、`Unit = 'damage'\|'ms'\|'milli‰/s'` —— 机器码，不是显示标签 | Core | failure-diagnosis.md:79 |
| TR-failure-diagnosis-002 | `Measure = number \| 'INFINITY'` 是无穷的线上表示（JS `Infinity` 过不了 JSON，且 `INFINITY − INFINITY = NaN`） | Core | :85 |
| TR-failure-diagnosis-003 | 公开数据类型固定，实现者不得加字段：`DiagnosisNote`、`LegDiagnosis`、`Diagnosis {kind:'boss'; legs}`、`DiagnosisScalar {kind, axes, axis, gap, unit}` | Core | :90 |
| TR-failure-diagnosis-004 | `BossDiagnosisInput = {kind:'boss', build, bossDef, outcome, tuning}`；`DiagnosisInput = BossDiagnosisInput`（目前） | Core | :136 |
| TR-failure-diagnosis-005 | `diagnose(input): Diagnosis \| null` 须纯：无时钟、无 RNG、无状态、不写 `GameState`，且能在无 DOM/UI 下调用（离线路径） | Core | :164 |
| TR-failure-diagnosis-006 | 通过的 Boss 结果返回 `null`，不是空 `Diagnosis` | Core | :145 |
| TR-failure-diagnosis-007 | `leg.passed` 从 `checks[i].passed` 拷贝、永不重算；只有 `actual` 可被重新导出，且只为归因/自检 | Core | :175 |
| TR-failure-diagnosis-008 | 每条腿都产出（含通过的），带 `actual`/`threshold`/`unit`（不变量 `legs.length === legsFor(axis)`） | Core | :216 |
| TR-failure-diagnosis-009 | 每条失败腿至多一条 `note`；「另有 N 个机制也足够」由 `coFaultCount` 承载，而不是更多 note 对象（`NOTE_COUNT_PER_LEG = 1`） | Core | :222 |
| TR-failure-diagnosis-010 | 交叉核对义务：`rederiveLeg(...).actual` 须与上游 `checks[i].actual` 逐位相等，否则抛 `DiagnosisMismatch {leg, upstream, rederived}`（`ATTRIBUTION_TOLERANCE = 0`） | Core | :259 |
| TR-failure-diagnosis-011 | `BuildError` 与 `DiagnosisMismatch` 被抛出，永不转成空 `Diagnosis` 或失败腿 | Core | :257 |
| TR-failure-diagnosis-012 | 调用方对象（`build`/`bossDef`/`outcome`）只读；机制中和在本地克隆上做 | Core | :251 |
| TR-failure-diagnosis-013 | 机制中和是固定表（`enemyPen→incomingPEN=0`、`corrosion→onset=null`、`stanceIntercept→0`、`stancePeriod→1000`、`bossHeal→0`、`companion→COMPANION_DAMAGE=0`），贡献值永不相加 | Core | :187 |
| TR-failure-diagnosis-014 | `DiagnosisScalar.gap` 是**主轴自身**的带符号差距、`unit` 是该轴的单位 —— 永不是跨单位最大值；`axes` 按 `legsFor(axis)` 排序 | Core | :120 |
| TR-failure-diagnosis-015 | `DiagnosisTuning` 注入，带 `ttkSearchCapPermille`（须等于 15 的）与 `corrosionOnsetSec`（须等于 4/6 的） | Core | :128 |
| TR-failure-diagnosis-016 | `Diagnosis` 是朴素可序列化数据、无 DOM 依赖（18 无头调用它，并把标量放进 `AbsenceOutcome.failedAxes`） | Core | :321 |
| TR-failure-diagnosis-017 | 只接受 `kind: 'boss'`；`kind: 'run'` 推迟；`permastunned` 永不抵达玩家面板 | Core | :143 |
| TR-failure-diagnosis-018 | 下游：21 只读 `axes/axis/gap/unit`，25 渲染 `note.detail` 而不重算，18 须调 `diagnose` 而非自判轴 | Core | :321 |
| TR-failure-diagnosis-019 | 不持跨诊断历史；可选的只读 `currentBuild` diff（R11b）允许，但不得进逐腿读数 | Core | :270 |

### 系统 18 — `offline-simulation`（22 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-offline-simulation-001 | `simulate(state, elapsedSeconds: int, tuning) -> {state', outcome: AbsenceOutcome, diagnoses: Diagnosis[]}`，`diagnoses.length ∈ [0,1]`，与 `outcome` 分开返回 | Core | offline-simulation.md:81 |
| TR-offline-simulation-002 | `elapsedSeconds` 是调用方给的整数秒；18 永不读 `Date.now`、永不调 `Math.random`（`cursor` 只经系统 2 的 `allocEvent` 推进） | Core | :85 |
| TR-offline-simulation-003 | 18 返回 `state'` 但不拥有任何片 —— 每片由其主人的写者函数产出（`progression`←16、`levels`←7、`bag`←19/9、`chests`←11、`essence`←13、`equip`←8） | Core | :87 |
| TR-offline-simulation-004 | 调用顺序只写一次、不可重排：resetAbsence → accumulateChests → `advanceOneSecond`（内部调 6 与 15）→ 9 → 19 → 13 → 7 → `walkStep` → 17 → `recordOfflineCheck`，对应索引链 `6→8→10→11→15→16→9→19` 加插 17 与 7 | Core | :95 |
| TR-offline-simulation-005 | 宝箱 `elapsedSec` 的原点是 `session` 片（归 20）累积的缺席秒数，不是本地 tick 计数器；18 只读它 | Core | :125 |
| TR-offline-simulation-006 | 落在遭遇内的宝箱边界须在该遭遇首次 `allocEvent` 之前排 `accumulateChests`；在线循环须遵守同一规则 | Core | :126 |
| TR-offline-simulation-007 | 停后宝箱「尾巴」只要 `elapsedSeconds > 0` 就无条件跑，与 `stopReason` 无关 | Core | :129 |
| TR-offline-simulation-008 | 18 不得自行组装 `SubmittedBuild` 或调 `resolveBoss`：系统 10 的 `advanceOneSecond` 拥有该调用，返回 `{floorInput', events[], elapsedSec, blocked, bossDiagnosisInput}` | Core | :135 |
| TR-offline-simulation-009 | `AbsenceOutcome` 是恰十字段的平记录：`floorsAdvanced, floor, roomsDone, stopReason, failedAxes, lossesAtStop, essenceGained, bagDelta, overflowCount, elapsedUsed` | Core | :208 |
| TR-offline-simulation-010 | `stopReason` 是六值闭联合 `'boss-lost'\|'check-budget'\|'floor-cap'\|'stalled'\|'time-expired'\|'no-submitted-build'`；损坏存档抛异常而不是加第七个值 | Core | :212 |
| TR-offline-simulation-011 | `stopReason` 由 F3 的固定优先级合成（no-submitted-build → floor-cap → stalled → boss-lost → check-budget → time-expired），不是纯字段函数 | Core | :414 |
| TR-offline-simulation-012 | `AbsenceOutcome.failedAxes` 是完整 `DiagnosisScalar`（带 `axis` 与 `unit`），取自本次缺席的失败，或在 `stalled` 时取自 16 持久化的 `lastFailureAxes` | Core | :214 |
| TR-offline-simulation-013 | 18 要求系统 16 新增 `progression.lastFailureAxes: DiagnosisScalar \| null`，在 `recordOfflineCheck(false)` 时写、`true` 时清；18 只读它 | Core | :241 |
| TR-offline-simulation-014 | 一次缺席至多一次 Boss 失败；`blockedThisAbsence` 是本地循环簿记（永不存盘），`diagnose` 至多调一次 | Core | :188 |
| TR-offline-simulation-015 | 循环预算：`maxSimSec = (FLOOR_COUNT − floor + 1) × (ROOM_COUNT×ROOM_S + ENCOUNTER_COUNT×TIMEOUT_SEC)`（`TIMEOUT_SEC=60` 时 42,000 s，120 时 51,000），`advanceOneSecond` 调用 ≤ 450 次 | Core | :456 |
| TR-offline-simulation-016 | 性能形状：纯度是可观测行为 —— 一个本地可变草稿、返回时一个新 `state'`；每 tick `structuredClone` 整个 `GameState` 是禁止的 | Core | :160 |
| TR-offline-simulation-017 | 18 永不开箱：只累积 `chests.queue`（`eventId` 在累积时分配）；开箱归 21，经 `openChest`/`nextUint32` | Core | :247 |
| TR-offline-simulation-018 | 入口守卫：`elapsedSeconds < 0` 抛 `TypeError('absence-seconds-negative')`，`floor ∉ [1, FLOOR_COUNT]` 抛 `RangeError('save-floor-out-of-range')`，`rng-cursor-exhausted` 的 `RangeError` 冒泡、不重试不回绕 | Core | :580 |
| TR-offline-simulation-019 | `elapsedSeconds = 0` 须产出零推进、不得调 `resetAbsence`、须返回空形状的 `AbsenceOutcome` | Core | :164 |
| TR-offline-simulation-020 | 需要新的上游写者：10 的 `advanceOneSecond`、11 的 `accumulateChests(chests, cursor, dueCount)`、13 的 `applyOverflow(essence, n, provenance)` —— 18 不写这些片 | Core | :324 |
| TR-offline-simulation-021 | 与 20 的调用方契约：`elapsedFor18 = min(absent, MAX_ABSENCE_SEC)` 与 `absent > ABSENCE_THRESHOLD_SEC` 门控归 20；18 只声明上界 | Core | :316 |
| TR-offline-simulation-022 | 18 须在无 DOM、无 tick 率下运行，且足够纯以在 Node 里跑服务端重算 | Core | :269 |

### 系统 19 — `bag-cap`（16 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-bag-cap-001 | `bag` 片是朴素对象 `{items: Item[], capacity: 60, filterPresets: [FP,FP,FP]}` —— 不是挂了 `capacity` 属性的数组 | Save/Load | bag-cap.md:111 |
| TR-bag-cap-002 | 系统 19 是 `bag.items`/`bag.capacity`/`bag.filterPresets` 的唯一写者 | Persistence | :276 |
| TR-bag-cap-003 | `admit(bag, item) -> {bag', admitted: 0\|1, overflowed: 0\|1}` 纯且 O(1)，`admitted` 与 `overflowed` 恰有一个置位 | Core | :158 |
| TR-bag-cap-004 | 溢出路径上 `admit` 须返回**同一个** `bag` 引用；接纳路径返回新对象且 `item` 已盖戳 | Core | :161 |
| TR-bag-cap-005 | `capacity` 须从片读，永不在调用点硬编码，使迁移能改它 | Core | :174 |
| TR-bag-cap-006 | `stamp(item) = {...item, pickedAt: currentSessionId}` —— `pickedAt` 只由 19 在 admit 时写 | Core | :165 |
| TR-bag-cap-007 | `provenance(item, currentSessionId)` 须用严格 `===`，并把缺席的 `pickedAt` 视为 `carriedOver`（失败关闭） | Core | :228 |
| TR-bag-cap-008 | `currentSessionId` 不可得时，系统须对每件降级为 `carriedOver`，而不是用 `meta.savedAt` 近似 | Save/Load | :102 |
| TR-bag-cap-009 | 溢出返回**计数** `overflowed`；调用方把 `n` 加 `provenance` 每批恰一次传给 13 | Core | :79 |
| TR-bag-cap-010 | 系统 19 不得写 `essence`、不得调 RNG（`allocEvent`/`hash32`）；它占 C-3 链末位 | Core | :104 |
| TR-bag-cap-011 | `migrate[2]` 须接受 v2 的裸数组形式，并包成 `{items: raw, capacity: 60, filterPresets: [...]}` | Save/Load | :120 |
| TR-bag-cap-012 | 加载期须把 `capacity ≤ 0`、`items.length > capacity`、`filterPresets.length ≠ 3` 拒成 `bag-malformed` | Save/Load | :260 |
| TR-bag-cap-013 | 穿戴/替换对容量须净零：装备减一次并归还被替换件，故装备无需容量检查 | Core | :132 |
| TR-bag-cap-014 | 本系统不淘汰、不去重；两件逐字节相同的物品占两个槽 | Core | :85 |
| TR-bag-cap-015 | `bag.items` 永不超过 60，使 `save_quota_ratio` 远低于 1% 验收阈值 | Save/Load | :200 |
| TR-bag-cap-016 | `currentSessionId` 是对系统 20（当时未设计）的外部依赖；19 声明该接口，但不得自己发明会话概念 | Persistence | :102 |

### 系统 20 — `save-persistence`（18 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-save-persistence-001 | `save(slices: SliceMap, savedAt: int): SaveResult` 与 `load(): LoadResult` 是全部公开面；20 永不构造 `SaveFile`、不解析 JSON、不迁移、不校验片形状 | Save/Load | save-persistence.md:84 |
| TR-save-persistence-002 | `savedAt` 是 `Math.floor(Date.now()/1000)` 的整数秒，先校验（`invalid-savedAt`）再写进 `meta`，然后调系统 1 的纯 `encode` | Save/Load | :95 |
| TR-save-persistence-003 | 只在枚举的决策点写（提交、装备、姿态、加点、拆解/升档、屏 2 结束、开箱序列结束、`visibilitychange`），永不进 tick 或 60 Hz 循环，每决策去重、不做内部节流 | Persistence | :112 |
| TR-save-persistence-004 | `SessionSlice = {currentSessionId: int, lastSeenAt: int, absenceSettled: boolean, autoOpenChests: boolean}` 是片 version 2，带 `migrate: {1: …}`，默认 `absenceSettled: true`、`autoOpenChests: true`、`currentSessionId: 1` | Save/Load | :209 |
| TR-save-persistence-005 | 20 声明自己是 `session` 片的唯一写者 | Persistence | :207 |
| TR-save-persistence-006 | `absenceSettled` 只在 21 的屏 2 完成后置真，然后存档 | Persistence | :226 |
| TR-save-persistence-007 | 缺席 = `(lastSeen===0) ? 0 : max(0, now−lastSeen)`；`lastSeenAt' = max(lastSeenAt, now)` 是单调高水位；`currentSessionId` 只在 `absent > ABSENCE_THRESHOLD_SEC` 时加 1 | Save/Load | :133 |
| TR-save-persistence-008 | `elapsedFor18 = min(absent, MAX_ABSENCE_SEC)`，`MAX_ABSENCE_SEC = 604800`；钳制而非报错是 20 的责任 | Save/Load | :156 |
| TR-save-persistence-009 | `setItem` 异常被捕获并分成 `quota-exceeded` 与 `storage-unavailable`，两者都携带已编码的 `raw` 字节 | Persistence | :161 |
| TR-save-persistence-010 | `load()` 有四种结果（`loaded`/`fresh`/`salvaged`/`ok:false`），每种固定行为；`salvaged` 须用人可读形式点名丢失的片 | Save/Load | :177 |
| TR-save-persistence-011 | 任何失败或抢救下，导出（`raw`）在提示**之前**提供 | Persistence | :188 |
| TR-save-persistence-012 | `raw: string` 交给 25 做下载/粘贴 UI；20 拥有字节，不拥有界面 | UI | :237 |
| TR-save-persistence-013 | 启动顺序是 `src/main.ts` 实现的契约（load → absent/session → `18.simulate` → `21.present` → world），不是 20 里的 `bootstrap()`；20 不得依赖 18 | Core | :243 |
| TR-save-persistence-014 | `save()` 返回 `{ok:true}` 意为**立即持久** —— 无延迟/批写 | Persistence | :259 |
| TR-save-persistence-015 | 对下游的承诺：`currentSessionId ∈ [1, 2³¹−1]` 单调且只在缺席边界推进；`elapsedFor18 ∈ [0, 604800]` 整数且预钳；每个失败路径都产出 `raw` 字符串 | Save/Load | :301 |
| TR-save-persistence-016 | `ABSENCE_THRESHOLD_SEC = 60` 由「新会话判断」与「跑离线判断」共用一个常量，且被 18 的门控消费 | Core | :329 |
| TR-save-persistence-017 | `fresh` 与存储被驱逐不可区分，不得弹出「你的存档可能丢失」 | Save/Load | :198 |
| TR-save-persistence-018 | `STORAGE_KEY` 是 `'parrotknight.save.v1'`，存档须满足系统 1 F2 报的 p99 ≤ 2 ms / 4,421 码元预算 | Persistence | :353 |

### 系统 21 — `return-summary-panel`（21 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-return-summary-panel-001 | `present(outcome: AbsenceOutcome \| null, queue: Chest[]) -> SummaryView` —— 恰两参；诊断标量从 `outcome.failedAxes` 读，永不单独传入 | UI | return-summary-panel.md:99 |
| TR-return-summary-panel-002 | `SummaryView` 是给 25 的唯一公开契约，须含 `floor, floorUnitLabel, stopSentence, elapsedLabel, essenceGained, bagDelta, bagRowVisible, diagnosisRow, primaryButton, closeButton, sequence, closingScalar` | UI | :114 |
| TR-return-summary-panel-003 | `SummaryView.diagnosisRow` 须带 `axes: Leg[]`、`axis`、`gap: int\|'INFINITY'`、`unit: Unit`、`fromLastAbsence: boolean`、`renderedText` | UI | :122 |
| TR-return-summary-panel-004 | 21 不算任何上游值：`floor`/`essenceGained`/`gap`/`unit`/掉落计数从 `outcome` 或 `openChest` 结果读，永不重算 | UI | :104 |
| TR-return-summary-panel-005 | 差距永远带单位渲染（`damage` 整数、`ms` → 秒 1 位小数、`milli‰/s` → ‰/s 1 位小数）；多于一根轴时只印轴名，不印数字 | UI | :168 |
| TR-return-summary-panel-006 | `stopReason` 映射到六句两两不同的句子；`STALL_THRESHOLD` 是注入的显示值（3–8），不是字面「五」 | UI | :197 |
| TR-return-summary-panel-007 | 屏 1 至多三行信息：位置（折入 `lossesAtStop` 与 `roomsDone`）、产出（恒有 `essenceGained`，`bagDelta` 仅在 >0 时）、诊断（`failedAxes` 为 null 时缺席） | UI | :152 |
| TR-return-summary-panel-008 | 屏 2 按数组序从旧到新开队列，调 11 的 `openChest(chest, chest.lootBand, floor)`，然后逐件 19 的 `admit`、每个溢出事件一次 13 的 `applyOverflow` | UI | :216 |
| TR-return-summary-panel-009 | 宝箱顺序是 `chests.queue` 的原始数组下标；不存在也不得假设 `createdAtSec`/`chestIndex` 排序键 | UI | :441 |
| TR-return-summary-panel-010 | `closingScalar = {openedCount, admittedCount, overflowedCount, essenceFromChests, renderedText}` 是与 `outcome.essenceGained` 分开的累加器，两者永不合并 | UI | :137 |
| TR-return-summary-panel-011 | 序列时长 `sequenceMs(n) = min(n × PER_CHEST_MS, SEQUENCE_CAP_MS)`，`PER_CHEST_MS = 450`、`SEQUENCE_CAP_MS = 6000`；`perChestMs = floor(sequenceMs/n)`，余数折进 `lastChestMs` | UI | :393 |
| TR-return-summary-panel-012 | 加速状态机：第一次点击把剩余时间减半（不是全量重算），第二次切到 `phase:'instant'` 每帧点亮一个池、仍按序；已点亮的光池永不改变 | UI | :300 |
| TR-return-summary-panel-013 | 开箱永不回滚：异常时已开箱保留，队列截断到未开前缀，未完全接纳的箱留在队列 | UI | :258 |
| TR-return-summary-panel-014 | 退出规则：屏 1 关闭 → 队列非空则去屏 2，为空则回世界并置 `absenceSettled = true`；屏 2 的 Esc 什么都不做；关闭控件永远存在 | UI | :266 |
| TR-return-summary-panel-015 | 21 不直接写任何 `GameState` 字段 —— 所有变更经 11 的 `consumeChests`、19 的 `admit`、13 的 `applyOverflow` 的返回值流动 | UI | :315 |
| TR-return-summary-panel-016 | 面板每次缺席至多出现一次；`absenceSettled` 只在屏 2 结束（或空队列关闭）时置位，需要一个归 20 的复位钩子 | UI | :323 |
| TR-return-summary-panel-017 | 不渲染物品列表 —— 只有计数与顺序 | UI | :331 |
| TR-return-summary-panel-018 | `prefers-reduced-motion` 保留点亮序列，但把亮度渐变换成 120 ms 硬切 | UI | :279 |
| TR-return-summary-panel-019 | 21 要求 18 给 `AbsenceOutcome` 加 `axesFromLastAbsence: boolean`，使「零检验的早晨」不被印成失败 | UI | :148 |
| TR-return-summary-panel-020 | 21 要求 11 暴露 `consumeChests(chests, n)` 并在 `Chest` 上存 `lootBand`（与会话戳）；两者今天都不存在 | UI | :231 |
| TR-return-summary-panel-021 | `outcome === null`（离线推进关闭）时 21 不被调用、不显示面板 | UI | :346 |

### 系统 22 — `debug-time-skip`（18 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-debug-time-skip-001 | `skipAbsence(state, seconds: int, tuning, session: SessionSlice) -> SkipResult` | Core | debug-time-skip.md:48 |
| TR-debug-time-skip-002 | `SkipResult = {state', outcome, diagnoses, saved: boolean, refused: RefusalReason \| null}`，`RefusalReason ∈ {'self-check-failed','save-failed'}` | Core | :56 |
| TR-debug-time-skip-003 | 22 调 18 的 `simulate(state, elapsedSeconds, tuning)`，不得含任何第二套推进循环或自有游戏规则 | Core | :58 |
| TR-debug-time-skip-004 | `elapsedSeconds = clamp(seconds, 0, MAX_ABSENCE_SEC)`，由 22 在调 `simulate` 前钳 | Core | :68 |
| TR-debug-time-skip-005 | 22 等价于真实缺席地推进 `session` 片：`lastSeenAt' = lastSeenAt + elapsedSeconds`，且仅当 `absent > ABSENCE_THRESHOLD_SEC` 时 `currentSessionId += 1` | Core | :82 |
| TR-debug-time-skip-006 | 22 永不触 `localStorage`；持久化只经 20 的 `save(state')`，其 `{ok:true}` 视为持久 | Persistence | :96 |
| TR-debug-time-skip-007 | 自检：在副本上重跑 `simulate(state0, elapsedSeconds, tuning)`，要求两个 `state'` 与 `outcome` 深等，否则 `refused = 'self-check-failed'` 且不存档 | Core | :105 |
| TR-debug-time-skip-008 | 工具在运行期由 `?debug=1` 门控，暴露 `window.game.skip(n, unit)` 与面板；无该参数时 `window.game.skip` 为 `undefined`、不挂载面板 | Input | :121 |
| TR-debug-time-skip-009 | `?cheat=1` 仅在 `import.meta.env.DEV` 为真时生效 —— 这是系统内唯一的 `import.meta.env.DEV`，且构建产物须被验证已消除该分支 | Core | :129 |
| TR-debug-time-skip-010 | `skipSeconds(n, unit) = clamp(unitSeconds(unit) × n, 0, MAX_ABSENCE_SEC)`，`unit ∈ {'s','m','h','d'}`，被截时返回 `clamped: true` | Core | :220 |
| TR-debug-time-skip-011 | `skip(n ≤ 0)` 零推进：不调 `simulate`、不推进会话、不存档 | Core | :159 |
| TR-debug-time-skip-012 | 22 永不读 `Date.now`；锚点是持久化的 `session.lastSeenAt` | Core | :170 |
| TR-debug-time-skip-013 | 只注入时间：22 不得开箱、提交配装、分配点数或换姿态，且不得暴露 `setFloor`/`giveEssence`/`resetSave` | Core | :139 |
| TR-debug-time-skip-014 | `refused` 或 `save-failed` 的运行须让已持久存档与跳过前逐字节相同 | Persistence | :173 |
| TR-debug-time-skip-015 | 面板须分别显示 `skipSeconds` 与 `simulatedSeconds`，外加 `clamped`、`rng.cursor`/`seed`、`diagnoses[0]` | UI | :323 |
| TR-debug-time-skip-016 | `simulatedSeconds = min(skipSeconds, (FLOOR_COUNT − floor + 1) × floorTimeSecMax)`，`primitiveCalls ≤ 30 × (FLOOR_COUNT − floor + 1) ≤ 450` | Core | :296 |
| TR-debug-time-skip-017 | 22 无下游：生产数据流里无人依赖它，且不得把它接进启动序列或 21 的面板 | Core | :180 |
| TR-debug-time-skip-018 | 22 要求 20 把 `session` 片字段暴露为可读且可构造，并让 `{ok:true}` 意为持久 | Persistence | :189 |

### 系统 25 — `vue-panels`（22 条）

| ID | 需求 | 域 | 证据 |
|---|---|---|---|
| TR-vue-panels-001 | `publish(snapshot: SliceMap): void` 是唯一下行通道；面板读快照、永不读 `GameState`，组件里 import `src/game/state/` 是 bug | UI | vue-panels.md:141 |
| TR-vue-panels-002 | 未变的片在两次发布之间须保持同一对象引用（重建但深等的 `SliceMap` 是 bug），因 `shallowRef` 按 `===` 追踪 | UI | :148 |
| TR-vue-panels-003 | 每个玩家动作须调 R2 表里已验证的上游纯函数；〔BLOCKED〕行渲染为缺席或禁用并给出可见原因，永不回落到循环调用另一个函数 | UI | :160 |
| TR-vue-panels-004 | 恰七个面板（`bag, equipment, attributes, stance, essence, filter, settings`）；只有 `bag`+`equipment` 可并排，其余互斥 | UI | :189 |
| TR-vue-panels-005 | 面板开合状态在内存里，永不写进 `session` 片 | UI | :195 |
| TR-vue-panels-006 | `layout = viewportWidth >= BREAKPOINT_PX ? 'desktop' : 'phone'`，`BREAKPOINT_PX = 800`，由 `min-width` 媒体查询或 `matchMedia` 在对齐取整的 CSS px 宽度上求值一次 | UI | :404 |
| TR-vue-panels-007 | 并排列宽是 `(panelContentWidth − GUTTER_PX)/2`，`OVERLAY_PAD_PX = 0`、`SCROLLBAR_PX = 0`，且联合不变量 `BREAKPOINT_PX − 2·OVERLAY_PAD_PX − SCROLLBAR_PX ≥ 2·PAIR_MIN_COLUMN_PX + GUTTER_PX` 须在配置加载期断言 | UI | :437 |
| TR-vue-panels-008 | 手机布局下每个面板只读渲染，`submit` 是唯一写动作；equip/unequip/allocate/respec/stance/dismantle/tier-up/directed purchase/discard/filter 控件不出现在 DOM 里 | UI | :237 |
| TR-vue-panels-009 | 首次提交提示：`submittedBuild === null` 且 `isBossFloor(progression.floor)` 时，出现一条安静、常驻、非模态的横条，只在 `submittedBuild` 变非 null 时消失 | UI | :256 |
| TR-vue-panels-010 | `uiCapture` 路由：任何面板或提示打开时，面板先收键盘；Esc 关闭当前面板（`pair` 里是背包）；世界快捷键挂起 | Input | :276 |
| TR-vue-panels-011 | `src/main.ts` 须停止 `preventDefault()` Space/箭头、停止在 window 上把 Escape 映射到暂停，好让面板控件收到这些键（T5） | Input | :288 |
| TR-vue-panels-012 | 21 的两屏、17 的诊断屏或 20 的失败屏在上时，25 的面板被强制关闭、开合器禁用，关闭后不自动重开 | UI | :318 |
| TR-vue-panels-013 | 发布节流是闩锁：`publishNow = (now − lastPublishAt) ≥ MIN_PUBLISH_MS`，`MIN_PUBLISH_MS = 16`，由每帧一个 rAF 回调驱动 | UI | :370 |
| TR-vue-panels-014 | 发布只替换引用，永不得重挂面板根或滚动容器（禁止发布时 `v-if`/`:key`、`scrollTop` 复位、不稳定的 `v-for` 键） | UI | :489 |
| TR-vue-panels-015 | 面板不算任何值 —— 只做格式化；锻造预览须来自具名上游纯函数 `previewForge`，在它存在前渲染为禁用 | UI | :204 |
| TR-vue-panels-016 | 逐面板禁止表（无装备评分/徽章、无推荐加点/姿态、无等待奖励、无提交结果预测等）在此执行，每行由一条 AC 覆盖 | UI | :215 |
| TR-vue-panels-017 | 25 要求五个不存在的上游导出：`setStance(stance)`、拆解路径、`remove(bag,item)`、`filterPresets` 写者、`previewForge(item,alloc)` | UI | :605 |
| TR-vue-panels-018 | `BREAKPOINT_PX = 800` 是单一共享常量；系统 21 的 UX 规范当前用 768，须采用 800 | UI | :424 |
| TR-vue-panels-019 | 工具链须在第一条故事前修好：在 `vite.config.ts` 注册 `@vitejs/plugin-vue`，用 `src/shims-vue.d.ts` 而不是把 `.vue` 放进 tsconfig 的 `include`，且不依赖 TypeScript 的 JS API | Rendering | :630 |
| TR-vue-panels-020 | 25 在面板里渲染 17 的 `Diagnosis`，但不拥有诊断屏布局（无系统拥有它），并渲染 21 的 `SummaryView` 而不定义它 | UI | :354 |
| TR-vue-panels-021 | 过滤面板须暴露全部五个 `FilterPreset` 字段（`minRarity, slots, attrs, minAttr, minValue`），恒显当前 band，并显示「band 0 + 传奇 = 永不掉落」警告 | UI | :792 |
| TR-vue-panels-022 | 渲染架构是 Phaser 画布之上一层 DOM：Phaser canvas 加 Vue DOM 层；画布↔DOM 焦点交互标记为 NOT SOURCEABLE，须一次测量 spike | Rendering | :12 |

---

## §3 接口缺口登记册 — 67 项

> 分三类：**A. 跨 GDD 评审已记录且确认仍活着**（14 项）、**B. 本次新发现**（19 项）、**C. 较轻的局部不一致**（34 项）。
> **严重度**：🔴 会进架构并锁死 / 🟠 使某条路径不可实现 / 🟡 文档同步问题。

### A. 跨 GDD 评审的 14 项 — 全部确认仍活着（2026-12-24 复核）

| # | 严重度 | 冲突 | 证据 | 我是否亲自复核 |
|---|---|---|---|---|
| C-1 | 🔴 | 装备预算 54→72、总属性点 172→200；三墙穷举跑在 `POINT_VALUE = 1` 下 | `attribute-points-and-respec.md:285-286` | 是（grep 到 172/54） |
| C-2 | 🔴 | `StatBlock` 形状 vs 系统 15 消费的形状；`compose()` 不收 `points` | `equipment-and-statblock.md:74` vs `boss-build-check.md` 9 处 `block.POW` | 是（亲自 grep） |
| C-3 | 🔴 | `applyOverflow` 在系统 13 不存在 | 13 里 grep = 0 | 是（亲自 grep） |
| C-4 | 🔴 | `filteredOut` 通道在 13 无家 | 13 里 grep = 0 | 是（亲自 grep） |
| C-5 | 🔴 | 宝箱 RNG 序数：9 说每件一个，11 说每箱一个 | 9:639 vs 11:161 | 来自抽取 pass |
| C-6 | 🔴 | `bag` v2→v3 迁移默认三处不一致 | 9:249 vs 9:258/AC37/19 R7 | 来自抽取 pass |
| C-7 | 🔴 | `affixAlgoVersion` 无家 | 3:403-407；信封里 grep = 0 | 是（亲自 grep） |
| C-8 | 🔴 | `checks[].unit` 两套词表 | 15 发中文标签 vs `failure-diagnosis.md:83` | 是（亲自 grep） |
| C-9 | 🔴 | `BuildError` 在离线路径无人捕获 | 18 全文 0 次 | 来自抽取 pass |
| C-10 | 🔴 | 自动开箱无 UI owner，21 的屏 2 对任何玩家都不到达 | 25 的 settings 只有音量+静音 | 来自抽取 pass |
| C-11 | 🔴 | C-4 契约表过期，会丢 `cleared` 与 `pending` | `systems-index.md:255-256` | 是（亲自读） |
| C-12 | 🔴 | PEN 不被任何墙读取（设计理论） | 15 硬编码 `PEN = 0` | 来自交叉评审 |
| C-13 | 🔴 | Pillar 6 无法由任何上限落实（设计理论） | 无物封「抽取次数」 | 来自交叉评审 |
| C-14 | 🔴 | MVP 阈值无法证伪假设（设计理论） | 整局约 10 行走小时 | 来自交叉评审 |

### B. 本次新发现（19 项）

| # | 严重度 | 冲突 | 证据 | 后果 |
|---|---|---|---|---|
| **N-1** | 🔴 | `incomingPEN` 一个名字两个单位 | 5:236 说 rational `0.00–0.90`；4:172 发整数千分比 `0–900` | 把 700 代进 `armor × (1 − incomingPEN)` 得 `effArmor = 0` —— 护甲全废 |
| **N-2** | 🔴 | `meta` 被校验为恰两键，但三处要住进去 | 信封 :67/:140 钉死 `{savedAt, gameBuild}`；2:425 要 `tickHz`+`seed`；3:407 要 `affixAlgoVersion` | 存档格式阻塞：三字段要求存在且禁止存在 |
| **N-3** | 🔴 | `CombatInput` 没有姿态通道 | 14:92-100 要求 6 收四乘数；6:78-90 `CombatInput` 只有 `player/companion/enemy/timeout/corrosion` | 姿态在普通战斗里完全失效，只在墙上起作用 |
| **N-4** | 🔴 | `EnemyRow.xpReward` 不在 schema 里 | 7:172 与 10:449 都读；4:478 写「新增字段」但 R3 九字段（4:62）没有它 | XP 没有来源 |
| **N-5** | 🟠 | 18 的调用链里有三个不存在的函数 | `advanceOneSecond` 在 10 里 0 次；`accumulateChests` 在 11 里 0 次（11 是 `stepChests`，4 次）；`applyOverflow` 在 13 里 0 次 | 离线路径拼不起来 |
| **N-6** | 🟠 | 20 的启动契约参个数错且丢掉返回的 `state'` | `save-persistence.md:249` `simulate(state, elapsedFor18)`（18 是三参）；`:251` `present(outcome, queue, diag)`（21 明写已删第三参） | 启动路径不可实现 |
| **N-7** | 🟠 | `uiCapture` 吃掉 `KeyP` —— **代码里的真 bug** | `src/main.ts:30` 的 `if (uiCapture) return;` 在所有处理之前；`KeyP`/`Escape` 判断在 `:69` | 面板一开，暂停不可达，违反 25 R10 与 ADR-0001:147 |
| **N-8** | 🟠 | 快照组装者无人拥有 | 25:141 要求逐片引用一致；无 GDD 点名谁把 `GameState` 组装成 `SliceMap` | R1 的引用一致规则没有落点 |
| **N-9** | 🟠 | `grantXP` 两个互斥签名 | `xp-and-levels.md:106` 三参 vs `:228` 五参返回五字段 | 18 不知该实现哪个 |
| **N-10** | 🟠 | `ilvl`/`floorIndex` 三个域 | 9:361 用 1–15；4 的 `floorIndex` 是 band 内 0–4；3 的 `ilvl` 是 1–100 | 同一字段名三个范围 |
| **N-11** | 🟠 | `BossDef` 缺 `stun` 与 `requiresAxis` | 4:81 字段表无这两项；5:428 说 15 收 `{…, stun, requiresAxis}`；`requiresAxis` 在 4 里 0 次 | 5 声明的输入没人产出 |
| **N-12** | 🟠 | 敌字段名 `periodMs`/`stunMsBase` vs `period`/`stun` | 4:63 发前者；5:134/:426 用后者 | 6 只能猜；无别名规则 |
| **N-13** | 🟠 | `CombatEvent` 从未定义 | 6:108 声明 `events: CombatEvent[]`；形状只在 F7 散文里 | 23/24 无类型可实现 |
| **N-14** | 🟠 | `timeoutSec` 无主，两处取值不同 | 6:577 `TIMEOUT_SEC = 60`（普通层）vs 4 的 Boss `resolveTimeoutSec` 30/60/40 | 6 的 OQ1 未决 |
| **N-15** | 🟠 | `XP_BASE` 40 vs 122 | 7:28/:192 锚 40；10:31/:449 算 122 才到 band 0 的 80% | 两者都是未决 OQ，4 是 `xpReward` 主人却无规则 |
| **N-16** | 🟠 | `DiagnosisMismatch` 无处理器 | 17:259 抛；18:109 在缺席循环里调 `diagnose`；21/25 无错误态 | 离线路径把存档不一致变成中途异常 |
| **N-17** | 🟠 | `TTK_SEARCH_CAP_PERMILLE` / `CORROSION_ONSET_SEC` 双份常量 | 15:635 拥有前者；17:132 要求「必须等于 15 的」；`CORROSION_ONSET_SEC` 散在 4/6/17 | 改一处静默触发 17 的逐位 `DiagnosisMismatch` |
| **N-18** | 🟡 | `maySubmit` 依赖未导出的 `isBossCleared` | 16:228-238 导出 `isBossFloor` 但不导出 `isBossCleared`；`:277` 用了它 | 调用方算不出 `maySubmit` 第三项 |
| **N-19** | 🟡 | `SkipResult` 装不下它自己的公式要的东西 | 22:56 类型 vs `:237/:323` 需要 `clamped`/`skipSeconds`/`simulatedSeconds` | 面板显示不出钳制与模拟时长 |

### C. 较轻的局部不一致（34 项）

| 组 | 项 | 证据 |
|---|---|---|
| **存档** | `equipped` 在一处叫「独立片」、另一处是 `equip` 片字段 | 3:407 vs 信封:115 |
| | `affixSeed` 与 `eventId` 从未等同 | 2:91 vs 3:169；无文档定义 `itemId` |
| | `spec` 的写者不是片的写者 | 3:89（13 写）vs 信封:116（19 写 `bag`） |
| | `bag` 片写权三方并存（拆解、丢弃、13 改 `spec`） | 19:129/:130/:276 vs 13:124 |
| | `currentSessionId`/`createdAtSession` 无主 | 19:102；18:333 |
| | 存档大小预算两套物品尺寸（68 vs 74/108） | 信封:308 vs 3:521 |
| **RNG** | `dropOne` 签名在 9 与 11 不一致 | 11:101/:294 vs 9:320 |
| | `FilterPreset` 5 字段 vs 3 字段（同文件内） | 9:162 vs 9:191 |
| | 宝箱物品不过 `passesFilter` | 9:640 vs 11:531 |
| | Boss 箱的稀有度表塞不进唯一内容入口 `dropOne` | 11:330 vs 9:322 |
| | Boss 箱的物品数量未定义 | 11:683 |
| **属性/战斗** | `PEN` 单位三方不一致（8 千分比 / 6 千分比 / 5 有理数） | 8:77、6:81 vs 5:175 |
| | `Σpct` 单位不一致（8 千分比 / 5 有理数 0–3.0） | 8:76 vs 5:290 |
| | `FloorInput` 被写成 `StatBlock`，喂不了 `CombatInput` | 10:138 vs 6:78 |
| | `CombatInput.player` 谁组装没点名（地面战路径无人做） | 6:93 vs 5:282 |
| | `COMPANION_DAMAGE` 3 vs 10，无所有权移交 | 6:578 vs 14:194 |
| | 15 的 F2 乘姿态、F3 不乘，17 须逐位照抄这个不对称 | 15:322 vs 15:388；17:760 |
| | `submittedBuild` 三方互斥所有权声明 | 信封:115、8:193、14:121、15:117 |
| **进度/门** | `grantXP` 语义：`level > levelCap` 拒绝 vs 丢弃 | 7:313 vs 7:124 |
| | 系统 7 说 16 既要又要 `isCapped` | 7:308 vs 7:399 |
| | `stopReason` 闭集五值 vs 六值（`boss-lost` 归 16 还是 18） | 16:164 vs 18:212 |
| | `ResetAbsence` 零长缺席：16 AC31 要一次，18 E1 禁止 | 16 vs 18:164 |
| | `cleared` 一名两义（10 指走完本层，16 指通关） | 10:148 vs 16:107 |
| | `lastFailureAxes` 在 16 里 0 次 | 18:241 vs 16 全文 |
| | 48 min/层上限在 `TIMEOUT_SEC = 60` 下不可达（真上限 2,800 s） | 10:216 vs 6:577 |
| **面板/UI** | `absenceSettled` 从不复位 | 21:329/749 vs 20:133 |
| | 21 硬读 `STALL_THRESHOLD` 但 §Interactions 无 16 行 | 21:208 vs 21:578 |
| | `AbsenceOutcome` 缺 21 要的 `fromLastAbsence` | 21:127 vs 18:208 |
| | `SliceMap` 在 25 里被引用但无定义 | 25:141 vs 信封:81 |
| | 诊断屏无主人 | 17:167、21:16、25:354 |
| | `minRarity` 迁移默认与 R5 冲突 | 9:249 vs 9:258 |
| **数据** | `lootBand` 索引的池在系统 3 不存在 | 4:100 vs 3:127/754 |
| | `encounterWeights` 零权重：10 禁 vs 4 警告 | 10:273 vs 4:449 |
| | 4 的楼层字段名与 10 消费的不符（`rooms`/`corridorRoomPermille`） | 4:56 vs 10:161 |
| | 三处加载期校验（`damage≥1`、`stun<period`、`hp≥1`）双方都不拥有 | 4:489 vs 6:544 |
| | 三套互不相容的物品流模型（187.5/遍历、142.5/8h、703/8h） | 9、13、18、19 各处 |

---

## §4 引擎知识空缺清单

**引擎**：Web — Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1 / Vue 3.5.46 / Vitest 5.0.5 / Playwright 1.64.1
**模型训练覆盖到约**：Vite 6.3、TypeScript 5.8、Vitest 3.1、Playwright 1.52、Phaser 3.88。**Vue 无对应参考页的版本锚点。**

| 风险 | 域 | 关键变更 |
|---|---|---|
| **HIGH** | 构建（Vite 8） | Rolldown 与 Oxc 取代 Rollup 与 esbuild；`build.rollupOptions`→`rolldownOptions`、`esbuild`→`oxc`、`manualChunks`→`codeSplitting`、`transformWithEsbuild`→`transformWithOxc` |
| **HIGH** | 类型系统（TS 7） | 原生编译器，**无 tsserver、无 JS API**；`types: []` 默认、`rootDir: ./` 默认；`moduleResolution: node`/`baseUrl`/`import asserts` 是硬错误 |
| **HIGH** | 渲染（Phaser 4） | 渲染器重写：pipelines/`setPipeline` 移除 → render node；`preFX/postFX` → `filters`；`BitmapMask` → `filters.internal.addMask`；`DynamicTexture` 命令缓冲须 `render()`；`TAU` 现在是 2π |
| **HIGH** | Vue + DOM-over-canvas | `docs/engine-reference/web/vue.md` 是新建的；**画布↔DOM 焦点行为 NOT SOURCEABLE**，须真机测量 |
| **MEDIUM** | 测试（Vitest 5） | `clearMocks` 默认 `true`；未 await 的 `.resolves`/`.rejects` 失败；报告落 `.vitest/`；`vite` 成 peer 依赖 |
| **LOW** | 测试（Playwright 1.53→1.64） | 基本是加法；`page.accessibility` 移除、1.64 设备描述符设 `screen` |

**命中 HIGH/MEDIUM 的系统**：23、24（Phaser 4，均**未设计**）、25（Vue+Vite 8+TS 7）、1/2/18/20/22（构建门 —— 所有脚本以 `tsc --noEmit` 开头）、21（UI）。

⚠ **`docs/engine-reference/web/modules/` 不存在。** Phase 0a 第 5 步要求 glob 它并按域读模块文档 —— 目录为空，所以**没有任何按域的引擎模块文档可查**，只有库级页面（`phaser.md`/`vue.md`/`threejs.md`/`pixijs.md`）。这是 **NOT SOURCEABLE**，不是「无约束」。25 的 T4 已记同一件事。

---

## §5 为什么 `/create-architecture` 停在这里

三条独立证据指向同一结论：

1. **跨 GDD 评审**：`design/gdd/gdd-cross-review-2026-12-24.md:14-18` 判 **FAIL**，14 项阻塞，并明文「**不得进入 `/create-architecture`**：架构会把 C-2 的形状错误与 C-7 的未登记存档契约原样继承。」
2. **技术设定门**：`production/gate-checks/gate-technical-setup-2026-12-23.md` 判 **FAIL**，并把 `/create-architecture` 列为 `/review-all-gdds` 通过**之后**的步骤。
3. **索引自身**：23 个 MVP GDD 里 **16 个 `Needs Revision`**、5 个 `Designed`、2 个 `In Review`、**0 个 Approved**。

**架构建在哪个形状上，ADR 和 control manifest 就继承哪个形状。** C-2 若今天写进 API Boundaries 一节，`StatBlock` 的顶层/嵌套之争就变成已提交的设计决定；C-7 若今天写进 Module Ownership，`affixAlgoVersion` 就会有一个架构层的「家」而 GDD 里仍无主。

---

## §5b 修复进度（2026-12-24/25）

用户裁定「开始修」后，已落地的修复。**每条都在中英双版与代码里同步改过，并跑过测试。**

| # | 项 | 做了什么 | 验证 |
|---|---|---|---|
| **N-7** | `uiCapture` 吃掉 `KeyP` | `src/main.ts` 加 `ALWAYS_WORLD = new Set(['KeyP'])` + `worldTakes()`，`keydown`/`keyup`/hook 的 `press`/`hold` 四处一致。Escape 仍归面板 | **回归测试先看它失败**（`Expected "pause", Received "play"`），修复后 5/5 e2e 通过 |
| **C-1** | `POINT_VALUE` | 裁定 **1**。三个 band 落在 **141/151/161**（基值 50 + 加 19/29/39 + 装备 72）= 系统 4 的验证采样点，墙穷举**无需重跑**。改了系统 12 的 Overview/F1/F3/校准表/旋钮/OQ1/X4/AC2、registry 三个实体 | registry 校验通过（0 错） |
| **C-2** | `StatBlock` 折点 | **8 的 `compose(equipped, points, deriveAffixes)` 成唯一折点**，`flat` 是最终属性（含 base + gear + points）。系统 5 的 F5 只做 `pct` 乘算与 `[1,200]` 钳制，**不再加 base**。改了 8/5/15/10 四份 + registry | grep 确认无 `block.POW`（非 flat）残留 |
| **N-1** | `incomingPEN` 两个单位 | 统一为**整数千分比 0–900**（4、6、8 本来就用这个；只有 5 是有理数，已改）。改了系统 5 的 F1/F3/R9/边界/AC/旋钮 + 系统 3 的一处 | grep 确认无 `0.00–0.90` 的 PEN |
| **N-2/C-7** | `meta` 死锁 | `meta` 从 2 字段扩到 **5 字段**（`savedAt`/`gameBuild`/`tickHz`/`seed`/`affixAlgoVersion`），系统 1 拥有 schema。同步改了 `EnvelopeMeta` 接口 + codec 校验 + 测试夹具 | 66/66 单测通过；`yarn build` 通过 |
| **C-11** | 片契约表过期 | index 与信封两处表都补上 `pending`、`cleared`、`filterPresets`、`absenceSettled`、`autoOpenChests`、`currentSessionId` | 两表已一致 |
| **N-3** | `CombatInput` 无姿态通道 | 加 `stance: StanceModifiers` 四乘子字段 + `R2b`，F4/F5/F7 用 `companionDmg`（乘过姿态）；`FloorInput` 从「`StatBlock`」改成显式顶层五属性 + PEN + stance | grep 确认无裸 `companion.DAMAGE` 参与运算 |
| **N-4** | `EnemyRow.xpReward` 缺失 | 加进 R3（第 10 字段），带 `xpReward >= 1` 校验 | — |
| **N-6** | 启动契约参数错 | 改成 `simulate(state, elapsed, tuning)` 三参、接住返回的 `state'`、`present(outcome, queue)` 两参 | — |
| **W-1** | `COMPANION_DAMAGE` 3 vs 10 | 系统 6 的旋钮表改成 **10**（系统 14 已裁定），不再是「临时值」 | — |

**第二轮修复（2026-12-25，用户裁定后）**：

| # | 项 | 做了什么 |
|---|---|---|
| **C-8** | `checks[].unit` 两套词表 | 系统 15 改发机器码 `'damage'/'ms'/'milli‰/s'`（17 已定义），并把 `heal.actual` 从一个「符号」改成 `netDpsMilli`。中文只留在散文里 |
| **N-9** | `grantXP` 两套签名 | 统一为五参形式（7 的 F2），删掉三参简写 |
| **N-10** | `ilvl`/`floorIndex` 三个域 | 系统 9 的参数从 `floorIndex` 改名 `floor`（全局层号 1–15），与系统 4 的 band 内 0–4 不再同名；系统 3 补 `ilvl ∈ [1,100]` 校验，AC12 的第二半可执行 |
| **N-11** | `BossDef` 缺 `stun`/`requiresAxis` | 系统 5 的消费清单改成读整行 `BossDef`；`requiresAxis` 是不存在的名字，由 `axis` 承担 |
| **N-5** | 三个写者函数不存在 | 补 `advanceOneSecond`(10)、`accumulateChests`(11)、`applyOverflow`(13) 三个具名纯函数 |
| **C-9** | `BuildError` 无人捕获 | 裁定由 **`src/main.ts` 启动路径**捕获；18 在缺席循环**之前**校验并抛，**不引入第七个 `stopReason`**（那会与 21 的 AC19/E2 冲突，18 自己也论证过） |
| **C-10** | 自动开箱无 UI owner | 开关进 **25 的 settings 面板** → 20 的 `setAutoOpenChests` → 11 读取。同时补 20 的三条 `session` 写者（`settleAbsence`/`setAutoOpenChests`/`advanceSession`），让 21/22/25 不再直接赋值（W-6） |
| **N-8** | 快照组装者无主 | 在 25 的 R1b 具名 `snapshot(state, prev)`，明确它是**接缝函数**不是系统，住在 `src/game/snapshot.ts`，归 `main.ts` |
| **C-13/D-2** | Pillar 6 无上限可落实 | **改机制**：系统 9 的 R3b——`canWalk = false` 后不再有新战斗，因此不再有新抽取。与「败北也掉」(概念 161) **不冲突**：卡住之前的败北掉落照给，R3b 关的是卡住之后的新抽取 |
| **D-3** | MVP 阈值无法证伪 | **离线收益封顶 6 小时**（`IDLE_GAIN_CAP_SEC = 21600`，系统 20）。≈9 层，到得了 Boss 10 但到不了 Boss 15，所以一次回归走不完全部内容 → 样本量 ≥ 2 次回归 |

**仍未做**：
- **N-12**（敌字段名 `periodMs` vs `period`）、**N-13**（`CombatEvent` 未定义）、**N-14**（`timeoutSec` 无主）、**N-15**（`XP_BASE` 40 vs 122）、**N-16**（`DiagnosisMismatch` 无处理器）、**N-17**（两个常量双份）—— 都还需要系统间协商。
- **C-3**（`applyOverflow` 已补，但 `filteredOut` 通道仍无家）、**C-4**、**C-5**（宝箱 RNG 序数）、**C-6**（bag 迁移默认）。
- **`.en.md`**：`game-concept`、`save-persistence`、`xp-and-levels`、`vue-panels`、`equipment-and-statblock`、`attributes-and-derived-stats`、`combat-resolution`、`state-envelope`、`counter-rng` 都**没有英文版**。

## §6 建议修复次序

跨评审的次序是对的，我把新发现插进去：

| 批 | 内容 | 为什么在这一批 | 只能由谁裁 |
|---|---|---|---|
| **1** | **C-1** 裁 `POINT_VALUE` | 决定 C-2 的验算基数、墙穷举要不要重跑。不定这条，改完会返工 | **用户** |
| **2** | **C-2** 定唯一组装者（8 的 `compose` 加 `points` 入参，或 15 的 `assembleBuild` 成唯一折点），然后 5/8/10/12/15 同步 —— **顺带解 N-3、N-8** | 组装者同时该是快照片的来源 | 用户 + `technical-director` |
| **3** | **N-2 + C-7** 一次裁定 `meta` 的开放方式，`tickHz`/`seed`/`affixAlgoVersion` 一起安置 | 三处要求存在且禁止存在 | 用户 + `technical-director` |
| **4** | **N-1（PEN 单位）+ C-8（unit 词表）** 各定一个编码，改 4/5/6/8/15/17 | 两个单位不统一，任何接口都只能猜 | `systems-designer` |
| **5** | **C-3/C-4/C-5/N-5** 写者函数与 RNG 序数，一次性把 18 的链补全 | 离线路径是正确性核心 | `lead-programmer` |
| **6** | **C-9 + N-6 + N-16** 错误出口与启动契约 | 异常与契约同类 | `lead-programmer` |
| **7** | **N-7** `uiCapture` 吃掉 `KeyP` | **代码级，独立于设计，可以现在就修** | `lead-programmer` |
| **8** | **D-2/D-3（= C-13/C-14）** 改机制还是改支柱文字 | 不能由文档同步解决 | **用户 + `creative-director`** |
| **9** | 其余 W-* 与 §3-C 的 34 项一轮清完 | 局部同步 | `systems-designer` |

**批 1、2、8 是硬串行** —— 批 1 不定，批 2 白改；批 8 要你裁机制。

---

## §7 NOT SOURCEABLE

本基线里，下列事实**无法从项目内来源确定**，不得用训练数据补：

| 项 | 为什么无法确定 |
|---|---|
| 画布↔DOM 焦点归属 | `docs/engine-reference/web/` 无对应页；`interaction-patterns.md:726` 已标 NOT SOURCEABLE |
| `PAIR_MIN_COLUMN_PX = 372` | 未测量；假设四个字段在 14 px 下装得下（25 的 OQ7） |
| 离线模拟的真实耗时预算 | 概念文档自认「在真机上未测量」；只在桌面 V8 上测过玩具 tick |
| WebGPU 在无头 Chrome 里的行为 | 引擎参考自认「未验证」 |
| Phaser 4 的同种子两次运行是否逐位一致 | 引擎参考自认「未验证 — 在称一次重放为精确之前，先显示两次同种子运行相同」 |
| 按域的引擎模块约束 | `docs/engine-reference/web/modules/` 目录不存在 |

---

## §8 本次运行没有做的事

按 skill 定义，`/create-architecture` 的八个 Phase **只跑了 Phase 0（一部分）**：

| Phase | 状态 |
|---|---|
| 0a 引擎上下文 | ✅ 读了 VERSION/breaking-changes/deprecated-apis/current-best-practices/vue/phaser；**`modules/` 不存在** |
| 0b 设计上下文 + TR 抽取 | ✅ 本文件 |
| 0c 现有 ADR 扫描 | ⚠ 只有 1 个 ADR（`ADR-0001`），状态 `Proposed`；正式审计留到 Phase 5，**未做** |
| 0d 知识空缺清单 | ✅ §4 |
| 0e 现有架构文档 | ✅ 不存在，所以不是 update |
| **1 层映射** | ❌ **跳过** —— 被 FAIL 挡住 |
| **2 模块所有权** | ❌ **跳过** |
| **3 数据流** | ❌ **跳过** |
| **4 API 边界** | ❌ **跳过** —— 这一节正是会锁死 C-2 的地方 |
| **5 ADR 审计 + 追溯** | ❌ **跳过** |
| **6 缺失 ADR 清单** | ❌ **跳过**（但 §3 实质上是它的输入） |
| **7 写文档 + 7b 签核** | ❌ **跳过** —— 无文档可签 |
| **8 交接** | ⚠ 只交接这份基线 |

**这个跳过是明示的，不是静默的**：没有层图、没有模块所有权、没有接口形状、没有 ADR 清单，也没有 TD-ARCHITECTURE / LP-FEASIBILITY 签核 —— 因为那两项签的是 Phase 7 写出的文档，而那一节没有产出。

---

## §9 下一步

1. 按 §6 批 1–8 修设计（批 1 与批 8 要你裁）
2. 重跑 `/review-all-gdds` —— 它的判定是进入架构的前置
3. 修完后**重跑 `/create-architecture`**，届时 `docs.density: thorough` 的 full 走法才有意义
4. `/test-setup` 与 `/ux-design` 可与修设计并行（它们不依赖架构形状）
5. `/gate-check pre-production` 要等架构与 ADR 落地

**这份基线在新一轮 `/create-architecture` 里会被重新抽取。** 它现在的价值是：让修 C-2 的人知道动了哪 21 条 TR-8 与哪 19 条 TR-15，而不是靠猜。
