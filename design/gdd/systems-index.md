# Systems Index: 地牢行者 (Dungeon Walker)

> **Status**: Under Review — TD-SYSTEM-BOUNDARY CONCERNS (accepted, recorded below); PR-SCOPE OPTIMISTIC (accepted, budgets corrected in the concept 2026-11-24)
> **Created**: 2026-11-24
> **Last Updated**: 2026-12-29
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
| 1 | state-envelope-and-migrations | Persistence | MVP | In Review | [state-envelope-and-migrations.md](state-envelope-and-migrations.md) | — |
| 2 | counter-rng | Core | MVP | In Review | design/gdd/counter-rng.md | — |
| 3 | item-and-affix-model | Economy | MVP | Needs Revision | design/gdd/item-and-affix-model.md | attributes-and-derived-stats, counter-rng |
| 4 | floor-and-boss-definitions | Core | MVP | Needs Revision | design/gdd/floor-and-boss-definitions.md | — |
| 5 | attributes-and-derived-stats | Progression | MVP | Needs Revision | [attributes-and-derived-stats.md](attributes-and-derived-stats.md) | — |
| 6 | combat-resolution | Gameplay | MVP | Needs Revision | design/gdd/combat-resolution.md | attributes-and-derived-stats, floor-and-boss-definitions |
| 7 | xp-and-levels | Progression | MVP | Designed | [xp-and-levels.md](xp-and-levels.md) | combat-resolution, floor-and-boss-definitions |
| 8 | equipment-and-statblock | Gameplay | MVP | Needs Revision | [equipment-and-statblock.md](equipment-and-statblock.md) | attributes-and-derived-stats, item-and-affix-model |
| 9 | loot-and-auto-pickup | Economy | MVP | Needs Revision | [loot-and-auto-pickup.md](loot-and-auto-pickup.md) | counter-rng, item-and-affix-model, floor-and-boss-definitions |
| 10 | auto-explore-and-encounters | Gameplay | MVP | Needs Revision | [auto-explore-and-encounters.md](auto-explore-and-encounters.md) | counter-rng, floor-and-boss-definitions |
| 11 | chest-system | Economy | MVP | Needs Revision | [chest-system.md](chest-system.md) | counter-rng, item-and-affix-model, loot-and-auto-pickup |
| 12 | attribute-points-and-respec | Progression | MVP | Needs Revision | [attribute-points-and-respec.md](attribute-points-and-respec.md) | attributes-and-derived-stats, xp-and-levels, equipment-and-statblock |
| 13 | essence-and-dismantle | Economy | MVP | Needs Revision | [essence-and-dismantle.md](essence-and-dismantle.md) | item-and-affix-model, loot-and-auto-pickup |
| 14 | companion-and-stances | Gameplay | MVP | Needs Revision | [companion-and-stances.md](companion-and-stances.md) | auto-explore-and-encounters, combat-resolution |
| 15 | boss-build-check | Gameplay | MVP | Needs Revision | [boss-build-check.md](boss-build-check.md) | combat-resolution, companion-and-stances, equipment-and-statblock, floor-and-boss-definitions |
| 16 | run-progression-stall-and-band-gate | Core | MVP | Needs Revision | [run-progression-stall-and-band-gate.md](run-progression-stall-and-band-gate.md) | boss-build-check, floor-and-boss-definitions, xp-and-levels (reverse obligation only — no `isCapped` call) |
| 17 | failure-diagnosis | Gameplay | MVP | Needs Revision | [failure-diagnosis.md](failure-diagnosis.md) | boss-build-check, combat-resolution, equipment-and-statblock |
| 18 | offline-simulation | Persistence | MVP | In Review | [offline-simulation.md](offline-simulation.md) | bag-cap, boss-build-check, chest-system, combat-resolution, counter-rng, equipment-and-statblock, failure-diagnosis, loot-and-auto-pickup, run-progression-stall-and-band-gate |
| 19 | bag-cap | Economy | MVP | Needs Revision | [bag-cap.md](bag-cap.md) | essence-and-dismantle, item-and-affix-model, state-envelope-and-migrations, save-persistence |
| 20 | save-persistence | Persistence | MVP | Needs Revision | [save-persistence.md](save-persistence.md) | counter-rng, state-envelope-and-migrations |
| 21 | return-summary-panel | UI | MVP | Needs Revision | [return-summary-panel.md](return-summary-panel.md) | essence-and-dismantle, failure-diagnosis, offline-simulation, chest-system, loot-and-auto-pickup, bag-cap, save-persistence |
| 22 | debug-time-skip | Meta | MVP | Needs Revision | [debug-time-skip.md](debug-time-skip.md) | offline-simulation, save-persistence |
| 23 | lantern-rendering | Core | Stage B | Not Started | — | floor-and-boss-definitions |
| 24 | isometric-scene | Core | Stage B | Not Started | — | floor-and-boss-definitions, lantern-rendering |
| 25 | vue-panels | UI | Stage B | In Review | [vue-panels.md](vue-panels.md) | equipment-and-statblock, loot-and-auto-pickup, chest-system, attribute-points-and-respec, essence-and-dismantle, companion-and-stances, run-progression-stall-and-band-gate, bag-cap, save-persistence, return-summary-panel |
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
4. **4 floor-and-boss-definitions** — floors are data rows; `levelCap` lives here (Pillar 6) with the initial curve `20 + 10 × bandIndex` (20/30/40 for the three bands, **raised 2026-11-27** from 14/22/30 when five attributes made the old point budget too sparse); boss silhouette tells have an art-bible spec (§1 原则二). **Variety for MVP's 15 floors is data axes only** (2–3 monster families, affix pools by band, corridor/room ratio) **plus one hazard rule per band**, not per floor. **Also owns `incomingPEN` and `stun` per enemy** — the two fields system 5 needs (`incomingPEN` for the "破甲穿透防御" diagnosis, `stun` for 韧/减控 to be a live axis).
   > **Written as a FULL 8-section GDD 2026-11-30** (design/gdd/floor-and-boss-definitions.md), overriding the concept's quick-spec assignment for this system. Reason: it defines `BossDef`'s shape, and system 15 (one of the six full GDDs) reads it directly — an under-specified floor/boss table makes 15 invent the wall's data, the same failure shape C-2 exists to prevent. **The concept's six-full-GDD list is now stale** (system 4 is a seventh); recorded as an owed revision, not silently changed. It is also the system that unblocked 3 and 5: it delivered the `enemyArmor` band distribution (**brute medians 5/12/18**, with `12.5` straddling **band 1** so PEN is situational there and always negative in band 0), the typical `incomingPEN` values, and the stun enemies per band (**1/2/3** control units in bands 0/1/2).
   > **Revised 2026-12-01 in response to the 2026-11-30 design review (19 blocking items).** Three structural changes: (a) **the walls' axes are now `endurance` / `sustain` / `dual`** — Boss 5 is an unkillable wall (`hp = 0`) that reads only survival, because the review proved any killable wall ranks builds by one product "output × EHP" and can never reward defence (concept Pillar 4 condition 2 rewritten in step); (b) **F6 is integer-only** with a net-TTK model and piecewise corrosion (`CORROSION_ONSET_SEC = 20`), replacing the float `survivalMs` that had two incompatible spellings; (c) **F1/F4 gained a `family` parameter** (`brute`/`stalker`/`swarm` × `front`/`flank`/`rear` slots) and all 15 floor rows are filled, so the table is no longer a template with three example rows. The three walls' feasible regions are **pairwise disjoint** over an 11 329-build sweep at 161 points.
5. **5 attributes-and-derived-stats** — five attributes (POW/SPD/RES/VIT/HP) + allocated points only. **Must be designable without knowing any boss mechanic.** *(v2, 2026-11-27: 4→5 attributes; RES→减控, VIT→护甲, new HP→生命, regen deleted; DR form changed from `RES/(VIT+RES)` to capped armour curve.)*

### Core Layer (depends on foundation)

1. **6 combat-resolution** — ← 5. A pure function over a `StatBlock`; it never reads gear directly (8 assembles the block).
2. **7 xp-and-levels** — ← 6, 4. **Row added 2026-11-24.** Nothing owned level accrual: Stage A item 3 says "每级一点" and 12 only *spends* points; Pillar 6's `level_cap` needs a level source; the concept names offline XP as a first-class quantity. **Corrected 2026-12-02: system 5 is not an upstream.** The chain is 7 → level → 12 → points → 5; system 5 sits two hops downstream.
3. **8 equipment-and-statblock** — ← 5, 3. Assembles base + gear into the effective `StatBlock` that 6 consumes.
4. **9 loot-and-auto-pickup** — ← 2, 3, 4. **Owns the drop lifecycle end to end** (spawn → pickup → bag) and cannot fail, so auto-pickup is not a separate system. **Also owns `LOOT_BY_BAND`** (the per-band `dropMultiplier`, `{1.0,1.25,1.5}`) since 2026-12-04: the concept put `lootTable` on `FloorDefinition`, but system 4's 12-field schema and its AC45 leave no room for it, so the drop-rate scalar lives with the system that reads it. **`Designed` is not `implementable`**: Phase 5 (2026-12-04) recorded **eight blocking defects** — D1 RNG contract vs system 2, D2 `weightedPick` arity, D3 missing `BASE_TABLE` (system 3 owes it), D4/D5 `lootTable` ownership + four-way range conflict, D6 defeat-drops vs concept line 161, D7 band-0 legendary vs system 3 OQ1 / system 4 F1, D8 `filter`/`filteredOutCount` have no envelope slice. See the GDD's §Open Questions.
5. **10 auto-explore-and-encounters** — ← 2, 4. **Owns floor population and the floor's time budget.** **Anchors (decided 2026-12-04): 20 rooms × 110 s + 10 encounters × 20 s = 40.0 min/floor**, giving ~12 floors per 8 h absence — inside Pillar 2's 2–3-boss-checks cap. Walk alone is 36.7 min, so the feasible band is **36.7–48 min** (48 min = 68 s average battle). Also owns the three per-band hazards' **implementation** (system 4 only declares which floor has which): band 0 none, band 1 狭窄 (**declares** one stance is active; system 14 chooses which), band 2 腐蚀 (passes `CORROSION_ONSET_SEC = 20` to system 6, which implements the halving). **It also defines the semantics of `rooms` (`{count:20, types:int[20]}`) and `corridorRoomPermille`**, which system 4 lists but never typed. **Carries the `level_cap` calibration constraint**: band 0 needs 1,216 XP/floor = 122 XP/encounter to hit 80% of its cap — this is what makes system 7's cap visible in play. Chest rate 36 min/chest → ~1.1 chests/floor.
6. **11 chest-system** — ← 2, 3, 9. **Schedules, accumulates and caps; does not roll contents** — 9 rolls them, the caller composes. Otherwise affix logic is duplicated three times plus the boss chest. **Decided 2026-12-04:** 36 min/chest (`CHEST_INTERVAL_S = 2160`), 30 cap (`CHEST_CAP`), which saturates at exactly 18 h and reproduces the concept's five-row table (1/4/8/12/18 h → 1/6/13/20/30). **「宝箱三档」 is defined here for the first time: item counts 1/2/3 at weights `[60,30,10]`** (mean 1.5 items), *not* rarity floors — a rarity-floor reading would make chests a second strength source bypassing system 3's budget. **Boss chests do not consume the 30**: they live in `chests.pending` while accumulated ones live in `chests.queue`. **`BOSS_CHEST_RARITY` is an explicit table (rare/epic/legendary for bands 0/1/2)**, because deriving it as "max rarity with non-zero weight" collapses to legendary in every band (system 9 carries a non-zero band-0 legendary weight of 68/1,000,068) — that derivation is system 9's D7 defect in a new costume. Chests accumulate **even while the party is stalled at a boss**, since the cap is a guarantee not an absence penalty (concept line 226).
7. **12 attribute-points-and-respec** — ← 5, 7, 8. Spends points 7 accrues; respec is free (Pillar 4). **It also defines the shape system 8's OQ1 asked for**: `submittedBuild.points = {POW, SPD, RES, VIT}`. **Decided 2026-12-25 (C-1): `POINT_VALUE = 1`, respec refunds ALL points, no per-attribute cap.** With the corrected `BASE_SUM 50` + `GEAR_TOTAL 72` the three bands total **141/151/161** — exactly system 4's verified wall sweep, so the walls' mutual-exclusivity proof needs no re-run. Level is a 13–24% strength share against gear's 51–45%. (The old `POINT_VALUE = 2` gave band 2 = 200 and band 0 = 160, past the verified band-2 ceiling.) Carries a conservation law `unspentPoints + Σpoints = level − 1` that system 7 **cannot** check (spentPoints is outside its slice), so the equality needs a cross-slice checkpoint that currently does not exist.
8. **13 essence-and-dismantle** — ← 3, 9. **Designed 2026-12-07.** The single fungible resource; deterministic spends only (no random reroll). **Faucet is time-linear and had to be neutered:** overflow dismantle yields **0.005/item** (integer accumulator — 1 essence per 200 items, remainder kept in state), and manual dismantle yields **1.0 only for items picked up in the current session** — carried-over items go through the accumulator at 0.005 even when manually dismantled, since paying 1.0 for them inflates passive income ~94×, an order-of-magnitude hole in Pillar 6. **W-24 recompute (2026-12-28): per traversal, not per day.** One traversal is 187.5 items / 10 walking hours; 127.5 reach the 0.005 channel → **0.6375 essence/traversal = 0.0638/h**, so one 120-essence purchase costs **188 traversals of waiting or 6 active sessions** — active play is **157×** more efficient (19's per-traversal-bag basis gives 94×; same formula, different active assumption, resolved at Stage A by OQ1), which is what keeps Pillar 6 true in practice. Only `OVERFLOW_BATCH` moves that ratio (400→314×, 100→78×, 50→39×); `PURCHASE_COST` scales both sides and changes it not at all. The **2,110/day** figure survives only as the toy-run measurement behind the quota argument (`game-concept.md:403/468`), not as an economic basis. **The sink deliberately does not buy the deepest shape:** 升档 writes `spec.kBoost` (widens `k` cap and pool tier) and **never** raises `PEN_MAX_POINTS`, so 90% penetration stays drop-only — it also cannot touch `rarity`, which is a hash input and would re-roll the item. 定向 buys a player-specified `alloc` (deterministic, rewards judgement not luck).
9. **14 companion-and-stances** — ← 6, 10. **Designed 2026-12-07.** The companion is the second damage source and a stance is one instruction to it. **Exactly one stance is active at all times** — this is a verified result, not a simplification: four parameter sweeps over 504 configurations showed that any stacking model either abandons the judgement (the best combination never beats the best single stance) or grants free power (a combination wins where every single stance loses); there is no third outcome, because the fight is decided by `ttk <= ttd` and both sides are monotone. The three stances map one-to-one onto system 4's `checks[]` vocabulary — guard→`survival`, burst→`ttk`, disrupt→`heal` — with measured coverage 24%/46%/30%, so none is a trap. **PRECONDITION: `COMPANION_DAMAGE` rises 3 → 10** (18% → 43% of player output); at the placeholder of 3 guard wins 124 of 126 decisive cells and the choice is fake. **⚠ The cost is that total player DPS rises 74%, and system 4's 11,329-build three-wall exclusivity proof does not include the companion — that proof must be re-run (X3/OQ1) or Pillar 4 condition 2's evidence base is void.**
10. **15 boss-build-check** — ← 6, 8, 14, 4. **Designed 2026-12-07.** The wall's scoring machine: `resolveBoss(build, bossDef)` — **exactly two parameters and no `rng`**, so C-1 is enforced by the type system. Pure: no RNG, no clock, no writes, no loss counter (that is 16's, or online and offline diverge). **It judges with system 6's timeline model, not system 4 F6's single-source `netSwingPermille`** — F6 has no companion and no stance, and `COMPANION_DAMAGE` is now 43% of player output, so judging a wall with F6 would make all three of system 14's stances inert in the one place they matter most. **Measured agreement between the two models over 2,250 builds: B5 100%, B10 96%, B15 99%** — the wall values need no change; the 4% gap on `sustain` is the timeline not yet converging from its first seconds to the flattened average. `checks[]` carries `{leg, passed, actual, threshold, unit}` per leg; **all legs are computed, never short-circuited**, because a diagnosis screen that hides the legs with headroom is a lie of omission. **⚠ Two findings attack Pillar 4's evidence chain, neither fixable here: system 4's own table lists `hybrid 44/34/9/58` as passing Boss 15 while F6's formula gives 585 vs 580 (a 5-point loss), and system 4's three-wall sweep predates the 43% companion.**"
11. **16 run-progression-stall-and-band-gate** — ← 4, 15, and 7 (reverse obligation only: no `isCapped` call). **Designed 2026-12-07; revised 2026-12-07 after a full review.** The road's stop rules, and the sole writer of `progression`'s **five** fields (`floor`, `consecutiveBossLosses`, `checksThisAbsence`, `cleared`, `lastFailureAxes`) — a second loss counter anywhere makes online and offline diverge. **`N = 3` boss checks per absence is a DEAD RULE IN THE MVP**: the run has exactly three checks (floors 5/10/15), so the cap never binds; it is written for Alpha's 100 floors, where a 24 h absence already yields 7. **`N = 2` is the only value observable in the MVP** (an all-win absence stops on floor 11 with the budget spent), so Stage A cannot validate the knob otherwise. One failed check **ends the absence** (Pillar 5: walking on only carries a wrong answer into the next wall), which is why 5 consecutive losses span 5 absences — the stall is a detector, not a length regulator, and it can never fire inside one absence. Every stop carries a statable `StopReason` (`none`/`boss-lost`/`check-budget`/`floor-cap`/`stalled`); `'time-expired'` is composed by system 18, not this enum. **`stalled` blocks the offline auto-walk only** (`canWalk`); manual submission (`maySubmit = not cleared`) is always open, so a win clears the streak and the player is never soft-locked. The cap is **deferred, not blocking** (concept line 150) — no stamina, no countdown, no absence punishment. **`level_cap` caps XP only and does not block progression**: XP past the cap is discarded, so waiting already cannot buy levels, and blocking on level would create "you can beat it but may not try". **⚠ Pillar 6's strength ceiling is unowned (X1/OQ2):** `lootBand` tunes drop *frequency*, not item *shape* — band 0 legendaries have `k_max=4`/PEN 90%, identical to band 2 — and system 3's budget `B=24` is band-independent, so no system currently caps gear *strength* by band. Filed to systems 3/4/9 (see this system's OQ2).

### Feature Layer

1. **17 failure-diagnosis** — ← 15, 6, 8. Depends only on Core, so by topological depth it is Core; it sits here because its design is downstream of 15's evidence shape. **Designed 2026-12-10; design review 2026-12-11 MAJOR REVISION NEEDED, revised boss-only — now In Review.** **Pure** — the offline path must produce axes with no screen (R1), so the screen is a consumer, never the system. **Boss only:** `kind='boss'` reads `BossOutcome.checks[]` and normalises to one `Diagnosis` because system 21's panel needs the failed axes as a **scalar** (concept 588, F4); `kind='run'` is **deferred** (OQ4) — there is no production caller and its formulas cannot be aligned with system 6. **`passed` is referenced, never recomputed** (R3) — **system 15 line 260** forbids it; the earlier attribution to system 6 line 636 was wrong (that line is a UI-table row). **Mechanism attribution is not counterfactual:** it neutralises **one** mechanism inside **one** leg and recomputes that leg, never building an alternative `SubmittedBuild` (the "automatic build optimiser" anti-pillar); shares are measured on **gap**, not on `actual`, because `survival` is smaller-is-better and `ttk` larger-is-worse and `actual` flips the sign. **One headline note per failed leg**, reporting the **individually-sufficient** cause(s) with a `coFaultCount` — the dual-wall witness `30/50/8/21/52` vs Boss 15 fails by 5 with penetration (+45) and corrosion (+15) each alone enough, so the screen shows "penetration ... 1 more alone would also pass". **R10 cross-check** re-derives every leg and requires bit-exact equality with 15 — the only self-proof that the mechanism shares rest on the right `final`, and the concrete landing point for system 12's OQ4 cross-slice checkpoint. **⚠ X1 blocks stance attribution:** system 14's R3 says `disrupt` cuts `incomingPEN` by 900‰ but system 15's F4 never consumes it (duel vs Boss 5: 406 as 15 does, 364 as 14 reads, 42 apart), so this system implements the wall as 15 does and records the flip as a consequence of 15's ruling (OQ2). **⚠ Corrections:** `hybrid` is a **5-tuple** `44/34/9/16/58` and **passes** Boss 15 at 540/580 — the old `44/34/9/58`/585-580 was a VIT-druncation misread (X3); **X5, found while recomputing:** `COMPANION_DAMAGE 3→10` breaks system 6's AC24 and **flips AC25**. **43 AC-equivalent assertions** (AC1–AC42 incl. AC21b); concept 183's third line ("杂兵淹没了你的随从") is retired as unbuildable and its proposed replacement ("你选的姿态没有回答这面墙") is **also retired** — every stance mechanism this system can attribute neutralises toward worse, so the sentence is structurally unproducible (X4).
2. **18 offline-simulation** — ← 6, 8, 9, 11, 15, 16, 17, 19, 2 (13 upstreams, the most of any system). **The hardest piece. A segment driver only** — it owns the absence clock and the `AbsenceOutcome`, not the streak (16), the push cap (16), resolution (15/6), drops (9), chests (11) or capacity (19). **Designed 2026-12-10.** Driver ticks integer seconds (`TICK_GRANULARITY_SEC = 1`, fixed — system 11's 2160 s chest boundary only guarantees whole seconds) and calls the C-3 chain in order, adding **17 after 15's failure** and **7 per encounter** (neither is in C-3's literal list; that position is this GDD's definition, X1). **`'time-expired'` is composed here**, not in 16 — 16 reads no clock, so a still-advancing time-limited absence could only report `'none'`, a false report (16 R5/X5). **The single most important property is a provable loop bound:** the run is at most 15 × 2800 s = **42,000 simulated seconds (11.67 h; 51,000 at `TIMEOUT_SEC = 120`)**, so a 168 h absence is dead time after 11.67 h — `while (tick--)` over 604,800 s is **answer-correct but 14× slower and no correctness test can catch it** (F4). Anchors re-run in Python 2026-12-10: 8 h ÷ 2400 s = **exactly 12 floors** → floor 13, Boss 5 and Boss 10 each once; 12 h → `floor-cap`; 60 s/floor battles → floor 11 with `roomsDone 6`. **`elapsedSeconds = 0` must not call `resetAbsence`** — doing so on every same-second relaunch would zero `checksThisAbsence` and grant unlimited boss checks, bypassing Pillar 5 (E1). **⚠ X9 blocks the stalled second night:** after 5 losses the next absence stalls on tick 1 with zero failed checks this absence, so it would report "stuck" with no reason; user ruled 2026-12-10 that **16 persists `progression.lastFailureAxes`** and 18 reads it (R7a) — 16's GDD does not have that field yet. **⚠ X7:** anchors move if system 6's `COMPANION_DAMAGE` fix changes battle times. **58 ACs**; OQ4 (42,000 simulated seconds under 100 ms on the main thread) is the largest unverified performance risk, and OQ1 notes AC4's two-4h-equals-one-8h claim fails once `resetAbsence` re-arms the check budget.
3. **19 bag-cap** — ← 3, 13, 1, 20. **Designed 2026-12-09.** The fix for the 7-day / 14,774-item failure, and the physical implementation of Pillar 6. Assumes chests are capped at 30 in 11; the bag is not. **The head decision is NO EVICTION**: a full bag never displaces an existing item, so `admit` returns a count and the item goes straight to system 13's overflow channel. That closes system 9's **X13** outright — system 3's suggested rarity→affixSeed→oldest order would have systematically deleted the band-0 k=1 all-HP common, which is the Boss 5 answer (system 3 line 477). **It also declines DEDUPE**, explicitly returning the duty system 3 line 487 had handed it: merging two bit-identical items halves their dismantle value, which contradicts the system's one player-facing promise, "nothing silently disappears" (Pillar 1). **The capacity of 60 is triply constrained and the quota is the weakest of the three arguments**: system 1's own acceptance criterion says `bagSize ≤ 60 → ratio < 1%`, but at capacity 120 the worst-case save is still only 0.289% of quota, so the save format cannot bound the value. The real bound is behavioural — raising capacity halves the passive channel while manual dismantle stays at 60, pushing "never dismantle, keep the bag full" into being correct. **It owns the `bag` slice's v3 shape** (`{items, capacity, filterPresets}`, a plain object — the roundtrip guard rejects an array carrying `capacity`), which is where system 9's X6 lands. **⚠ Two blockers it cannot resolve:** the `provenance` decision needs a `currentSessionId` that belongs to the undesigned **system 20** (X2 — until it lands, ALL items degrade to `carriedOver`, which keeps the game playable but switches the active essence channel off), and the 0.005 channel's true range is **0.6375–0.9375**, not the 0.6375–0.77625 system 9's E2 wrote, because a bag carried across traversals still full overflows all 187.5 items (X4). **One inherited question it answers**: system 13's OQ2 (byte budget with `spec`) closes — 60 slots cost at most 0.147% of quota in the worst case where every item carries `spec`. **Effort corrected S → M.**
4. **20 save-persistence** — ← 1, 2. **Not ← 18.** See Contracts — persistence must not depend on the hardest system. **Designed 2026-12-10.** A thin caller: system 1 owns the envelope and every byte, so this system does only the four things 1 cannot — **read the clock, touch `localStorage`, catch exceptions, choose the message**. It answers four interfaces other systems were blocked on: `currentSessionId` (19's X2), `lastSeenAt` + clamped `elapsedFor18` (18's E13), `absenceSettled` and `autoOpenChests` (21's X2/X7), which grows the `session` slice from one field to four and bumps it to v2. **The one real design decision is the session boundary:** a session advances only when the absence exceeds `ABSENCE_THRESHOLD_SEC = 60`, because 19 already ruled out `savedAt` (a refresh would be a new session, reopening the quantified 1.7-day Pillar 6 hole). That 60 is **one number doing two jobs** — new session *and* run-offline — and they must match or the game reaches "session advanced but offline did not run". **Python caught a fabricated absence:** the first draft wrote `lastSeenAt = now`, so a 100,000 s clock rollback plus 61 real seconds produced a phantom 61-second absence; it is now a high-water mark (`max(old, now)`), so winding the clock back yields nothing. **R13 is a contract, not a function** — no `bootstrap()` here, because the index forbids 20 ← 18 and a 20-line bootstrap would turn a 2-system test radius into 14. **⚠ X7: the export/import button concept promotes into MVP (Safari ITP ~7 days) has no landing point in Stage A** — this system guarantees the `raw` bytes on every failure path but the UI belongs to 25, so a minimal temporary HTML is needed. **⚠ AC38 NOT ASSESSED** (no `design/ux/`, no accessibility requirements, no engine module reference). **38 ACs.**
5. **21 return-summary-panel** — ← 18, 20, 17, 11, 9, 19, 13 (hard) + 1 (soft). Must emit **scalars**: essence, floors, failed axes (concept 625 = success threshold 5). **Designed 2026-12-10.** Two screens, never one: **screen 1 is the instrument** (three rows, zero motion, art bible state 4 — no advice, no comparison with last time, no "you got stronger"), **screen 2 is the sequence** (art bible state 5 — the only state allowed to accumulate light). **It opens the chests itself:** user ruled 2026-12-10 that 18 only accumulates, because if 18 opened them at absence end the per-pool lighting order — state 5's *sole* carrying element — would be gone before the panel appeared. That transfer is **RNG-neutral** (system 11 assigns `eventId` at accumulation and `openChest` is a pure `nextUint32`), so no per-chest field had to be added to `AbsenceOutcome`. **The normal morning is 6 h → 10 chests** (D-3 clamps the absence; `21600/2160 = 10`), and `10 × 450 ms = 4,500 ms` sits under the 6,000 ms cap, so the normal case is never compressed; the old "8 h → 13 chests" anchor is unreachable after D-3. **⚠ X5 is a Pillar 6 hole in system 11:** `Chest = {eventId, tier}` records no `lootBand`, so a chest accumulated on floor 3 (band 0) and opened after walking to floor 13 would roll band-2 loot — 11's own defence assumes the band was fixed at accumulation. E12 therefore describes correct behaviour this system cannot implement. **✓ X3 closed by C-5 (2026-12-25):** 11 now has one RNG path — `dropOne(seed, subject, lootBand, floor)` with `subject = hash32(seed, CHEST, eventId, i)`; the stale three-arg `dropOne(rngState,…)` is deleted (`chest-system.md:110`). **⚠ AC38 is NOT ASSESSED:** this is the only MVP UI system designed with no `design/ux/`, no `design/accessibility-requirements.md` and no engine module reference, so focus order, keyboard reachability, screen-reader semantics and 200% zoom are unverified — `/ux-design` must run before this can be marked Done. **42 ACs.**
6. **22 debug-time-skip** — ← 18. **A dev tool, not player-facing.** It must exist in a stage that has no Vue and no Phaser.

### Presentation Layer

1. **23 lantern-rendering** — ← 4.
2. **24 isometric-scene** — ← 4, 23.
3. **25 vue-panels** — ← 8, 9, 11, 12, 13, 14, 16, 19, 20, 21 (hard) + 17 (soft). Also owns the **throttled snapshot publisher** (`shallowRef`/`markRaw`), or that gets invented twice. **The table row and this line were out of sync with `vue-panels.md`'s own §Dependencies (4 vs 10 hard upstreams) until B-4 of `gate-technical-setup-2026-12-29.md`** — the GDD is the source; the index now mirrors it.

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
| 2 | 5 attributes-and-derived-stats | MVP | Foundation | systems-designer | M |
| 3 | 3 item-and-affix-model | MVP | Foundation | systems-designer + economy-designer | L |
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
| 15 | 19 bag-cap | MVP | Core *(drawn early: 18 depends on it)* | economy-designer | **M** *(was S — see note)* |
| 16 | 10 auto-explore-and-encounters | MVP | Core | level-designer + ai-programmer | M |
| 17 | 11 chest-system | MVP | Core | economy-designer | S |
| 18 | 16 run-progression-stall-and-band-gate | MVP | Core | game-designer | M |
| 19 | 18 offline-simulation | MVP | Feature | lead-programmer + technical-director | **L** *(In Review 2026-12-12 — revised after full review; 58 ACs, 13 upstreams)* |
| 20 | 20 save-persistence | MVP | Feature | lead-programmer | M *(Designed 2026-12-10 — the session boundary is the only real decision)* |
| 21 | 21 return-summary-panel | MVP | Feature | ux-designer | M *(In Review 2026-12-14 — full review NEEDS REVISION, revised: 43 ACs + 4 blocked criteria, closing scalar, SummaryView published)* |
| 22 | 22 debug-time-skip | MVP | Feature | tools-programmer | S *(Designed 2026-12-12 — it injects time, it never simulates; runtime `?debug=1`, not compile-time stripping)* |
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
| `equip` | `equipped`, `submittedBuild` (a folded `block` 8 + `points` 12 + `stance` 14) | 8 |
| `chests` | `queue`, `pending` | 11 |
| `progression` | `floor`, `consecutiveBossLosses`, `checksThisAbsence`, `cleared`, `lastFailureAxes` | 16 |
| `essence` | `value`, `accumulator` | 13 |
| `levels` | `unspentPoints`, `level`, `xp` | **7**（整片三个字段的唯一写者；12 经 7 的 `spendPoint` 改 `unspentPoints`，不直接写片 —— `xp-and-levels.md:89` R1） |
| `bag` | `items[]`, `capacity`, `filterPresets` | 19 (item shape: 3) |
| `session` | `currentSessionId`, `lastSeenAt`, `absenceSettled`, `autoOpenChests` | 20 |

> **C-11 closed here (2026-12-24).** This table previously listed `chests` as `queue` only (missing `pending`, which 11's R5 boss chest uses), `progression` as three fields (missing `cleared`, which 16's `floor-cap` reads), `bag` without `filterPresets`, and `session` as `lastSeenAt` alone. Building a registry from the old version would have silently dropped all four. The envelope's own table (`state-envelope-and-migrations.md`) is the authority; this one now agrees with it.

`submittedBuild` is **not** its own slice: it lives inside `equip` and is written by 8. Its `block` is a **folded final `StatBlock`** (base + gear + points, C-2), `points` is copied from system 12 at submit time, and `stance` is the enum system 15 reads. Only 8 writes the field; the values come from three systems.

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
| 7 xp-and-levels | Design | Row added 2026-11-24; nothing owned the level curve. `level_cap = 20 + 10 × bandIndex` (19/29/39 points; raised 2026-11-27 for five attributes) is set but **unvalidated** — it needs a debug-time-skip measurement of "how long does clearing a band take vs. hitting the cap naturally". Too loose and waiting works (Pillar 6 fails); too tight and the cap is the wall. | Design with 4's floor bands, not independently; measure in Stage A |
| 13 essence-and-dismantle | Design + Economy | **Overflow is 2,050 items/day and is a pure function of elapsed time.** Any positive yield lets waiting buy strength, which Pillar 6 forbids. | Yield set to 0.005/item with an integer accumulator; manual dismantle 1.0/item; purchases priced 120. **Must be re-measured** once real item flow is known |

---

## Progress Tracker

| Metric | Count |
|--------|-------|
| Total systems identified | 32 |
| Design docs started | 22 |
| Design docs reviewed | 7 |
| Design docs approved | 0 |
| MVP systems designed | 22 / 22 |
| Stage B systems designed | 1 / 3 |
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
