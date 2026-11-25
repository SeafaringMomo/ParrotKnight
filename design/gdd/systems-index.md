# Systems Index: 地牢行者 (Dungeon Walker)

> **Status**: Under Review — TD-SYSTEM-BOUNDARY CONCERNS (accepted, recorded below); PR-SCOPE OPTIMISTIC (accepted, budgets corrected in the concept 2026-11-24)
> **Created**: 2026-11-24
> **Last Updated**: 2026-11-24
> **Source Concept**: design/gdd/game-concept.md

---

## Overview

《地牢行者》的机械范围由一句宣言决定：**Boss 是对你上次提交的配装的检验。** 自动队用那份配装打；打不过，说明这份答案是错的——不是队伍打得差。这句话把游戏拆成了三个不可交换的部分，而 32 个系统就是按这三部分组织起来的。

**第一部分是判断的载体。** 物品与词条模型（3）、属性与派生数值（5）、装备与 StatBlock 组装（8）、属性点与 respec（12）、随从与姿态（14）——这五个系统合起来定义"玩家能做出什么决定"。它们必须让**词条形状**（不是数值大小）成为判断的依据，否则 Pillar 4 的"每个选择都有代价"就退化成"穿更高那个"。

**第二部分是检验。** 战斗结算（6）、Boss 配装检查（15）、败因诊断（17）——这三个系统是 Pillar 5 的测量仪器。15 必须是**纯函数**且**与 RNG 无关**（墙前不改配装 5/5 必败是构造性的，不是概率的），17 必须能**说出失败的轴**，否则"≥60% 的测试者能自己说出失败的轴"这条阈值不可测。

**第三部分是缺席。** 离线推进模拟（18）、推进与停滞探测（16）、回归结算（19 的输入）、存档持久化（20）、背包上限（19）——这是全片最难的块，也是概念自己点名的第一成本驱动。**它是正确性问题，不是功能问题**：离线 8 小时和在线看 8 小时必须产出同一个结果，否则整套设计建立在两个不同的游戏上。

**其余系统服务这三部分。** 1（状态信封）、2（计数器 RNG）、4（楼层定义）是地基；9（掉落）、10（探索）、11（宝箱）、13（essence）是输入；7（经验）是第二条进度轴；21–22 是读取与调试；23–25 是把规则包上画面；26–32 是 Alpha 之后。

### 关系分析

**物品与词条模型（3）不是"一个数据模型"，它是这个项目的基石。** 它有 8 个依赖者——比任何系统都多，包括战斗结算。这个事实改变了设计顺序：3 必须在 6 之前定稿，因为词条形状决定了战斗力能不能被"换一个形状"改变，而这正是整个游戏存在的前提。TD-SYSTEM-BOUNDARY 2026-11-24 指出我先前把 6 当成最高瓶颈是错的，复核确认 3 = 8、6 = 5。**先写 3 的 GDD。**

**三处环形依赖，两处是真环、一处不是。**
- **18 ↔ 15**（离线模拟 ↔ Boss 检查）：离线必须调 Boss 检查才能推进，Boss 检查需要"提交的配装"。**解法：15 是纯函数 `resolveBoss(build, bossDef, rng) → outcome`，不持有状态。** 契约由 1 的信封定义。
- **13 ↔ 28**（essence ↔ 打造）：拆解产出 essence，打造消耗它，打造产物可再拆解。**这不是代码环——28 在 Alpha 才存在，而 MVP 的 13 只花在升档和定向买词条上。** 它是**经济循环**，是设计意图，不是缺陷。措辞已按 TD 的意见改正。
- **17 ← 15 且 15 需要诊断证据**：这是单向的，但要求 15 的返回类型**携带逐机制的证据**（穿透 vs 防御、回复 vs DPS、小怪 vs 随从），否则 17 只能给出"你输了"。**15 签名里没有证据字段，17 就不存在。**

**随从姿态（14）保持独立，不并入 8。** 用户裁定 2026-11-24。理由：「每个 Boss 的正确姿态不同」是一个独立的判断面，并进配装会被装备淹没。代价是 15 需要一个 `SubmittedBuild` 聚合类型（装备 + 加点 + 姿态），而**没有系统拥有它**——因此它进 1 的信封，作为具名类型定义，不归任何游戏系统所有。

**属性模型（5）保持零依赖，不依赖 3。** 用户裁定 2026-11-24。分工：5 只算基础值与加点；8 组装基础 + 装备的最终 `StatBlock`；6 是 `StatBlock` 上的纯函数。这样 5 可以**在不了解任何 Boss 机制的情况下被设计和平**——这是它的验收测试。若 5 知道"穿透轴"是什么，Foundation 就在承载 Feature 的设计，分层错了。

**推进与停滞探测（16）承载概念 Pillar 2 的六行缺席契约。** 用户裁定 2026-11-24。它拥有 `consecutiveBossLosses`、`checksThisAbsence`、终局态判定与"败北计入"规则。**离线（18）与在线循环都必须调它**——如果 15 或 18 各自长出一个连败计数器，在线和离线会给出不同结果。

**离线推进模拟（18）只是段驱动器，不是决策器。** 它还拥有停条件、掉落规则、Boss 结算——它按整数秒推进时钟，**按一个规范顺序**调用同一批纯函数。这个顺序必须写死一次：`6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`。计数器式 RNG 在**调用顺序**上不可复现，不只是 tick 率上。

---

## Systems Enumeration

| # | System Name | Category | Priority | Status | Design Doc | Depends On |
|---|-------------|----------|----------|--------|------------|------------|
| 1 | state-envelope-and-migrations | Persistence | MVP | Not Started | — | — |
| 2 | counter-rng | Core | MVP | Not Started | — | — |
| 3 | item-and-affix-model | Economy | MVP | Not Started | — | — |
| 4 | floor-and-boss-definitions | Core | MVP | Not Started | — | — |
| 5 | attributes-and-derived-stats | Progression | MVP | Not Started | — | — |
| 6 | combat-resolution | Gameplay | MVP | Not Started | — | attributes-and-derived-stats |
| 7 | xp-and-levels (inferred) | Progression | MVP | Not Started | — | attributes-and-derived-stats, combat-resolution, floor-and-boss-definitions |
| 8 | equipment-and-statblock | Gameplay | MVP | Not Started | — | attributes-and-derived-stats, item-and-affix-model |
| 9 | loot-and-auto-pickup | Economy | MVP | Not Started | — | counter-rng, item-and-affix-model |
| 10 | auto-explore-and-encounters | Gameplay | MVP | Not Started | — | counter-rng, floor-and-boss-definitions |
| 11 | chest-system | Economy | MVP | Not Started | — | counter-rng, item-and-affix-model, loot-and-auto-pickup |
| 12 | attribute-points-and-respec | Progression | MVP | Not Started | — | attributes-and-derived-stats |
| 13 | essence-and-dismantle | Economy | MVP | Not Started | — | item-and-affix-model, loot-and-auto-pickup |
| 14 | companion-and-stances | Gameplay | MVP | Not Started | — | auto-explore-and-encounters, combat-resolution |
| 15 | boss-build-check | Gameplay | MVP | Not Started | — | combat-resolution, companion-and-stances, equipment-and-statblock, floor-and-boss-definitions |
| 16 | run-progression-stall-and-band-gate | Core | MVP | Not Started | — | attributes-and-derived-stats, boss-build-check, combat-resolution, floor-and-boss-definitions |
| 17 | failure-diagnosis | Gameplay | MVP | Not Started | — | boss-build-check, combat-resolution, equipment-and-statblock |
| 18 | offline-simulation | Persistence | MVP | Not Started | — | bag-cap, boss-build-check, chest-system, combat-resolution, counter-rng, equipment-and-statblock, failure-diagnosis, loot-and-auto-pickup, run-progression-stall-and-band-gate |
| 19 | bag-cap | Economy | MVP | Not Started | — | essence-and-dismantle, item-and-affix-model |
| 20 | save-persistence | Persistence | MVP | Not Started | — | counter-rng, state-envelope-and-migrations |
| 21 | return-summary-panel | UI | MVP | Not Started | — | essence-and-dismantle, failure-diagnosis, offline-simulation |
| 22 | debug-time-skip | Meta | MVP | Not Started | — | offline-simulation |
| 23 | lantern-rendering | Core | Stage B | Not Started | — | floor-and-boss-definitions |
| 24 | isometric-scene | Core | Stage B | Not Started | — | floor-and-boss-definitions, lantern-rendering |
| 25 | vue-panels | UI | Stage B | Not Started | — | equipment-and-statblock, failure-diagnosis, return-summary-panel |
| 26 | skill-tree | Progression | Alpha | Not Started | — | attribute-points-and-respec |
| 27 | durability | Economy | Alpha | Not Started | — | essence-and-dismantle, item-and-affix-model |
| 28 | crafting | Economy | Alpha | Not Started | — | durability, essence-and-dismantle, item-and-affix-model |
| 29 | ilvl (model in MVP) | Economy | Alpha | Not Started | — | item-and-affix-model, loot-and-auto-pickup |
| 30 | audio-state-cues (inferred) | Audio | Vertical Slice | Not Started | — | boss-build-check, failure-diagnosis, loot-and-auto-pickup |
| 31 | onboarding (inferred) | Meta | Vertical Slice | Not Started | — | return-summary-panel, vue-panels |
| 32 | fastify-backend | Persistence | Beta | Not Started | — | offline-simulation, save-persistence, state-envelope-and-migrations |

---

## Categories

| Category | Description | Systems here |
|----------|-------------|--------------|
| **Core** | Foundation everything depends on | 2, 4, 16, 23, 24 |
| **Gameplay** | The systems that make the game fun | 6, 8, 10, 14, 15, 17 |
| **Progression** | How the player grows over time | 5, 7, 12, 26 |
| **Economy** | Resource creation and consumption | 3, 9, 11, 13, 19, 27, 28, 29 |
| **Persistence** | Save state and continuity | 1, 18, 20, 32 |
| **UI** | Player-facing information displays | 21, 25 |
| **Audio** | Sound and music systems | 30 |
| **Meta** | Systems outside the core loop | 22, 31 |

No **Narrative** category: 本作没有叙事系统。概念文档没有故事、对话、任务或 lore 需求，art bible 也把"所有线索都在诊断屏上，不在墙上"写成规则。加一个空的 Narrative 分类只会让人去找不存在的叙事设计。

---

## Priority Tiers

| Tier | Definition | Target Milestone | Design Urgency |
|------|------------|------------------|----------------|
| **MVP** | Required for the core loop to function. Without these, you can't test "is this fun?" | Stage A (rules prototype, 1–22) | Design FIRST |
| **Stage B** | The visual layer over the same hypothesis — same systems, wrapped in Phaser + Vue | Stage B / MVP 1.0 (23–25) | Design SECOND |
| **Vertical Slice** | A complete, polished experience in one area | Post-1.0 | Design THIRD |
| **Alpha** | All features present in rough form | Alpha milestone | Design FOURTH |
| **Beta** | Server, auth, cross-device | Separate product decision — unpriced | As needed |

> **`Stage B` is not a standard tier; it is this project's second half of the same hypothesis.** 23–25 are listed under MVP in the concept's own stage split (Stage A 是规则原型，Stage B 包上画面），but they are physically separate from the 22 rules systems. Keeping them as their own row means the index shows *what Stage A can ship without* — which is the whole point of splitting the MVP.

> **Creative Director Note** — not recorded. CD-SYSTEMS was not run: `automation: guided` writes the index on user approval of this summary rather than after the gate. See "Gates" below.

---

## Dependency Map

Layers here are **topological depth** (what must exist first). The **Layer** column in Recommended Design Order is **design order**, which is not the same thing — see the note under that table.

### Foundation Layer (no dependencies)

1. **1 state-envelope-and-migrations** — owns the schema envelope, the migration chain, and the slice registry. **Does not own any slice's type** (see TD finding F1).
2. **2 counter-rng** — `rngCursor` is a plain number in the envelope. Currently `makeRng` returns a closure; this is a **refactor of working code**, not greenfield.
3. **3 item-and-affix-model** — **the keystone: 8 dependents.** `{baseId, rarity, ilvl, affixSeed}`; affix derivation lives here and decides how much 9, 13, 29, 27, 28 duplicate.
4. **4 floor-and-boss-definitions** — floors are data rows; `levelCap` lives here (Pillar 6) with the initial curve `14 + 8 × bandIndex` (14/22/30 for the three bands); boss silhouette tells have an art-bible spec (§1 原则二). **Variety for MVP's 15 floors is data axes only** (2–3 monster families, affix pools by band, corridor/room ratio) **plus one hazard rule per band**, not per floor.
5. **5 attributes-and-derived-stats** — base values + allocated points only. **Must be designable without knowing any boss mechanic.**

### Core Layer (depends on foundation)

1. **6 combat-resolution** — ← 5. A pure function over a `StatBlock`; it never reads gear directly (8 assembles the block).
2. **7 xp-and-levels** — ← 5, 6, 4. **Row added 2026-11-24.** Nothing owned level accrual: Stage A item 3 says "每级一点" and 12 only *spends* points; Pillar 6's `level_cap` needs a level source; the concept names offline XP as a first-class quantity.
3. **8 equipment-and-statblock** — ← 5, 3. Assembles base + gear into the effective `StatBlock` that 6 consumes.
4. **9 loot-and-auto-pickup** — ← 2, 3. **Owns the drop lifecycle end to end** (spawn → pickup → bag) and cannot fail, so auto-pickup is not a separate system.
5. **10 auto-explore-and-encounters** — ← 2, 4. **Owns floor population.** Chest rate is now **36 min/chest** (caps at 18 h), so 11's cap of 30 is testable. Also owns the three per-band hazards: band 1 none, band 2 狭窄 (one stance at a time), band 3 腐蚀 (regen halves after N seconds).
6. **11 chest-system** — ← 2, 3, 9. **Schedules, accumulates and caps; does not roll contents** — 9 rolls them, the caller composes. Otherwise affix logic is duplicated three times plus the boss chest.
7. **12 attribute-points-and-respec** — ← 5. Spends points 7 accrues; respec is free (Pillar 4).
8. **13 essence-and-dismantle** — ← 3, 9. The single fungible resource; deterministic spends only (no random reroll). **Faucet is time-linear and had to be neutered:** overflow dismantle yields **0.005/item** (integer accumulator — 1 essence per 200 items, remainder kept in state), manual dismantle of a chosen item yields **1.0**. At 2,050 overflow items/day that is ~10 essence/day of absence vs ~20 per 2 h active session, so one 120-essence purchase costs **11.7 days of waiting or 6 active sessions** — active play is 23× more efficient, which is what keeps Pillar 6 true in practice.
9. **14 companion-and-stances** — ← 6, 10.
10. **15 boss-build-check** — ← 6, 8, 14, 4. **Pure function, RNG-independent at a wall, evidence-emitting.** See Contracts.
11. **16 run-progression-stall-and-band-gate** — ← 4, 5, 6, 15. **Owns Pillar 2's six-row absence contract** and Pillar 6's `level_cap` enforcement. Both 18 and the live loop call it.

### Feature Layer

1. **17 failure-diagnosis** — ← 15, 6, 8. Depends only on Core, so by topological depth it is Core; it sits here because its design is downstream of 15's evidence shape. **Pure** — the offline path must produce axes with no screen.
2. **18 offline-simulation** — ← 6, 8, 9, 11, 15, 16, 17, 19, 2. **The hardest piece.** A segment driver only.
3. **19 bag-cap** — ← 3, 13. **The fix for the 7-day / 14,774-item failure.** Assumes chests are capped at 30 in 11; the bag is not (2,110 items per 24h).
4. **20 save-persistence** — ← 1, 2. **Not ← 18.** See Contracts — persistence must not depend on the hardest system.
5. **21 return-summary-panel** — ← 18, 13, 17. Must emit **scalars**: essence, floors, failed axes.

### Presentation Layer

1. **22 debug-time-skip** — ← 18. **A dev tool, not player-facing.** It must exist in a stage that has no Vue and no Phaser.
2. **23 lantern-rendering** — ← 4.
3. **24 isometric-scene** — ← 4, 23.
4. **25 vue-panels** — ← 8, 17, 21. Also owns the **throttled snapshot publisher** (`shallowRef`/`markRaw`), or that gets invented twice.

### Polish / Later Layers

1. **26 skill-tree** — ← 12. Alpha.
2. **27 durability** — ← 3, 13. Alpha.
3. **28 crafting** — ← 3, 13, 27. Alpha. Forms the intended economic loop with 13.
4. **29 ilvl** — ← 3, 9. **Data model in Stage A; the feature in Alpha.** Carrying `ilvl: 1` from day one saves a system-1 migration later.
5. **30 audio-state-cues** — ← 9, 15, 17. The art bible bans hit-pause, shake, floating numbers and full-screen particles, so audio can only be **state** cues.
6. **31 onboarding** — ← 21, 25. Holds up success threshold 3.
7. **32 fastify-backend** — ← 1, 20, 18. **Cross-device is only correct if the server recomputes the absence** (concept line 393).

---

## Recommended Design Order

Design order is **dependency order within a tier, difficulty-ascending within a layer**. The **Layer** column below is design order; it does **not** match the topological layers above in two places, noted explicitly.

| Order | System | Priority | Layer | Agent(s) | Est. Effort |
|-------|--------|----------|-------|----------|-------------|
| 1 | 1 state-envelope-and-migrations | MVP | Foundation | systems-designer + lead-programmer | L |
| 2 | 3 item-and-affix-model | MVP | Foundation | systems-designer + economy-designer | L |
| 3 | 5 attributes-and-derived-stats | MVP | Foundation | systems-designer | M |
| 4 | 4 floor-and-boss-definitions | MVP | Foundation | systems-designer | M |
| 5 | 2 counter-rng | MVP | Foundation | lead-programmer | S |
| 6 | 6 combat-resolution | MVP | Core | game-designer + systems-designer | L |
| 7 | 8 equipment-and-statblock | MVP | Core | game-designer | M |
| 8 | 9 loot-and-auto-pickup | MVP | Core | economy-designer | M |
| 9 | 7 xp-and-levels | MVP | Core | systems-designer | M |
| 10 | 15 boss-build-check | MVP | Core | game-designer + systems-designer | **L** |
| 11 | 17 failure-diagnosis | MVP | Core *(topologically Core; design order here)* | ux-designer + game-designer | M |
| 12 | 14 companion-and-stances | MVP | Core | game-designer + ai-programmer | M |
| 13 | 12 attribute-points-and-respec | MVP | Core | game-designer | S |
| 14 | 13 essence-and-dismantle | MVP | Core | economy-designer | M |
| 15 | 19 bag-cap | MVP | Core *(drawn early: 18 depends on it)* | economy-designer | S |
| 16 | 10 auto-explore-and-encounters | MVP | Core | level-designer + ai-programmer | M |
| 17 | 11 chest-system | MVP | Core | economy-designer | S |
| 18 | 16 run-progression-stall-and-band-gate | MVP | Core | game-designer | M |
| 19 | 18 offline-simulation | MVP | Feature | lead-programmer + technical-director | **L** |
| 20 | 20 save-persistence | MVP | Feature | lead-programmer | M |
| 21 | 21 return-summary-panel | MVP | Feature | ux-designer | M |
| 22 | 22 debug-time-skip | MVP | Feature | tools-programmer | S |
| 23 | 29 ilvl *(data model only)* | Alpha-model-now | Foundation | systems-designer | S |
| 24 | 23 lantern-rendering | Stage B | Presentation | technical-artist + engine-programmer | L |
| 25 | 24 isometric-scene | Stage B | Presentation | lead-programmer | L |
| 26 | 25 vue-panels | Stage B | Presentation | ui-programmer + ux-designer | L |
| 27 | 30 audio-state-cues | Vertical Slice | Polish | audio-director + sound-designer | M |
| 28 | 31 onboarding | Vertical Slice | Polish | ux-designer | M |
| 29 | 26 skill-tree | Alpha | Polish | game-designer | M |
| 30 | 27 durability | Alpha | Polish | systems-designer | S |
| 31 | 28 crafting | Alpha | Polish | systems-designer | M |
| 32 | 32 fastify-backend | Beta | Polish | lead-programmer + devops-engineer | L |

**The six full GDDs** (chosen 2026-11-24 to cut `rigor: full` ceremony from 176 section-slots to 48) are orders **1, 2, 3, 6, 10, 19** — systems 1, 3, 5, 6, 15, 18. Every other MVP system gets a `/quick-design` spec.

**Design order ≠ topological layer in two places.** #11 failure-diagnosis and #15 bag-cap are topologically Core (they depend only on Foundation/Core), but they are drawn after 15 boss-build-check because their *design* is downstream of its evidence shape. This is recorded rather than silently reordered, because `/design-system` reads the Layer column.

---

## Contracts

Three contracts TD-SYSTEM-BOUNDARY established 2026-11-24. They belong to no single system's GDD and must be restated in each affected one.

### C-1 — Boss walls are RNG-independent

`resolveBoss(build, bossDef, rng) → outcome`. At a **designed wall**, `rng` may affect only presentation-level numbers (hit count, damage spread) — **never win/lose**. Otherwise "提交未改的配装，在墙前 5/5 失败" is not by construction, and success threshold 1 is untestable.

### C-2 — `outcome` carries per-axis evidence

The signature is not sufficient as written. `outcome` must carry per-mechanism components (penetration vs DEF, regen vs DPS, adds vs companion), because 17 cannot name an axis that 15 does not emit. **If `outcome` stays pass/fail, system 17 does not exist** and the CONCERNS item becomes blocking.

### C-3 — One canonical call order for the rules pipeline

18 offline simulation and the live 60 Hz loop must call the pure systems in **one** documented order, or counter-based RNG diverges — it is not reproducible across **call order**, not just tick rate:

```
6 combat → 8 statblock → 10 encounters → 11 chests → 15 boss → 16 progression → 9 loot → 19 bag
```

18 is a **segment driver**: advance the clock in integer-second ticks and call these same functions in this order. It must not own the streak, the push cap, or resolution — if it does, an 8-hour absence behaves differently from 8 hours watched.

**Related: 20 save-persistence is ← 1, 2 — not ← 18.** Boot composition (load → migrate → offline → summary) belongs in `src/main.ts` / a bootstrap module, specified as a contract in 17's and 20's GDDs. Making persistence depend on the hardest system in the project both blocks the export/import button the concept promotes into MVP as cheap insurance, and hides boot order inside a system.

### C-4 — System 1 owns the envelope, not the slices

`1 state-envelope-and-migrations` owns: `schemaVersion`, `sliceVersions` (the per-slice write-time version map), the envelope, the slice registry, the envelope migration chain (`ENVELOPE_MIGRATIONS`), and the round-trip guard (a **blocking unit test**).

The registry row is a **runtime** structure. A TypeScript `type` is erased and cannot be a field of it, so the slice's type is a compile-time generic exported by its owner, and the row carries the runtime construct and checks:

```ts
{ key, version, essential, make, parse, migrate }
```

`make` builds the slice from nothing (absent slice, `freshState`); `parse` validates slice content; `essential` is the owner's declaration of whether losing this slice destroys the save.

Each system owns its own slice's **fields** and is its sole writer. A slice is the unit of registration; the fields inside it are not slice keys:

| Slice key (`SLICE_KEYS`) | Fields inside (owner-defined) | Owner |
|---|---|---|
| `rng` | `cursor` (`rngCursor`) | 2 |
| `equip` | `equipped`, `submittedBuild` (gear 8 + points 12 + stance 14) | 8 |
| `chests` | `queue` | 11 |
| `progression` | `floor`, `consecutiveBossLosses`, `checksThisAbsence` | 16 |
| `essence` | `value`, `accumulator` | 13 |
| `levels` | `unspentPoints`, `level`, `xp` | 7 / 12 |
| `bag` | `items[]`, `capacity` | 19 (item shape: 3) |
| `session` | `lastSeenAt` | 20 |

`submittedBuild` is **not** its own slice: its shape is composed from gear (8) + points (12) + stance (14), but it lives inside `equip` and is written by 8.

The DOM-free rule ("no `phaser`/`vue`/DOM imports in the rules module") is **an ADR plus an enforced dependency test, not a system**.

---

## Circular Dependencies

- **18 offline-simulation ↔ 15 boss-build-check** — resolved by making 15 a pure function holding no state (C-1, C-2). Not a live cycle.
- **13 essence ↔ 28 crafting** — **an intended economic loop, not a code cycle.** 28 does not exist in MVP; MVP's 13 only spends on tier-up and targeted affix purchase. Corrected from "deferred cycle" to "economic loop" per TD 2026-11-24.
- **17 failure-diagnosis ← 15 and 15 needing diagnosis evidence** — one-directional, but only well-defined if 15 emits evidence (C-2).

**No surviving cycle.** Verified by traversal over the full edge list 2026-11-24.

---

## High-Risk Systems

| System | Risk Type | Risk Description | Mitigation |
|--------|-----------|-----------------|------------|
| 18 offline-simulation | Technical | The concept's own "hardest piece". Offline/online divergence is a correctness bug under every later system, and it is invisible until someone compares an 8-hour absence to 8 watched hours. | One canonical call order (C-3); integer-second durations; `structuredClone` round-trip assertion; build the online path first, then prove 18 reproduces it |
| 15 boss-build-check | Design | **Balance-bound, unbounded in calendar time** (concept's #2 cost driver). "5/5 fail unchanged" may be unreachable within any budget. | Timebox at 15% of Stage A; if threshold 1 is unmet within it, the *wall construction* is wrong, not the numbers |
| 3 item-and-affix-model | Design + Scope | 8 dependents. If affix **shape** is not what changes outcomes, Pillar 4 collapses into "wear the higher number" and the game has no hypothesis. | Written 2nd (order 2), before combat; affix budget is fixed-per-item and shape-allocated |
| 1 state-envelope-and-migrations | Scope | Written first, so it fixes every later system's data shape before those systems are designed — the one structural risk. | Narrowed 2026-11-24: owns envelope + migrations only, never slices (C-4) |
| 23 lantern-rendering | Technical | Two **silent** failure modes verified from Phaser source: `addDynamicTexture` returns `null` on an existing key (every floor after the first), and a blank darkness texture after `RESTORE_WEBGL`. Both cost days. | 2–3 day spike rendering one DynamicTexture darkness layer + one ADD pool + a restore handler, **on a phone**, before any Stage B date is committed |
| 25 vue-panels | Scope | ~1.5 systems: the art bible ruled gear comparison desktop-only with mobile as "inbox", so this is two layouts or one plus a subset. | Price 60–110 h, not 40–80 |
| 7 xp-and-levels | Design | Row added 2026-11-24; nothing owned the level curve. `level_cap = 14 + 8 × bandIndex` is set but **unvalidated** — it needs a debug-time-skip measurement of "how long does clearing a band take vs. hitting the cap naturally". Too loose and waiting works (Pillar 6 fails); too tight and the cap is the wall. | Design with 4's floor bands, not independently; measure in Stage A |
| 13 essence-and-dismantle | Design + Economy | **Overflow is 2,050 items/day and is a pure function of elapsed time.** Any positive yield lets waiting buy strength, which Pillar 6 forbids. | Yield set to 0.005/item with an integer accumulator; manual dismantle 1.0/item; purchases priced 120. **Must be re-measured** once real item flow is known |

---

## Progress Tracker

| Metric | Count |
|--------|-------|
| Total systems identified | 32 |
| Design docs started | 0 |
| Design docs reviewed | 0 |
| Design docs approved | 0 |
| MVP systems designed | 0 / 22 |
| Stage B systems designed | 0 / 3 |
| Vertical Slice systems designed | 0 / 2 |
| Alpha systems designed | 0 / 4 |
| Beta systems designed | 0 / 1 |

---

## Gates

**TD-SYSTEM-BOUNDARY: CONCERNS** (2026-11-24, accepted). Eight findings; all applied above: system 1 narrowed to envelope-and-migrations with a slice-ownership table (F1); dependent counts corrected — 3 has 8, not 6, and 6 has 5, not 6, so **the item model is the keystone, not combat** (F2); eight missing edges added (F3); the Layer column declared to be design order, not topological depth (F4); XP row added, stall detection and floor population assigned owners (F5); walls declared RNG-independent (F6). Code claims verified independently: `src/game/rules.ts` has zero imports and no `Math.random`/`Date.now`; `makeRng` is still a closure; `State` has no `rngCursor`/`schemaVersion`/`lastSeenAt`; `src/main.ts:104`'s clamp is correct and must stay.

**PR-SCOPE: OPTIMISTIC** (2026-11-24, accepted). The concept's budget table was recomputed because its "Real (15–25 h/wk)" column was computed at 20–25 — every low bound 25% short — and Alpha's upper bound equalled the project total, leaving Beta about one hour. Stage A re-priced bottom-up at **188–398 h (expected ~290)**, not 30–100. Two corrections applied to the concept: the table now prints 15/20/25 h/wk as separate columns, Beta and Full Vision are **unpriced** until Alpha closes, and Stage A writes **6 full GDDs instead of 22**.

**CD-SYSTEMS: NOT RUN.** `automation: guided` writes the index on user approval of the summary rather than after the creative-director gate. Recording it as not-run rather than as passed.

---

## Next Steps

- [ ] Review and approve this systems enumeration
- [ ] Design MVP-tier systems in order, starting with `1 state-envelope-and-migrations`
- [ ] Run `/design-review` on each of the six full GDDs
- [ ] Run `/gate-check technical-setup` when MVP GDDs are complete
