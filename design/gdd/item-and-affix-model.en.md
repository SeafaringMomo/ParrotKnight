# Item & Affix Model

> **English companion** to `item-and-affix-model.md` (the canonical Chinese GDD).
> Both files are kept in sync; the Chinese file is the source of record. Translated 2026-11-27.
>
> **Status**: Designed (header normalised 2026-12-21)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-11-27
> **Last Verified**: 2026-11-27
> **Implements Pillar**: Pillar 4「Your build is the answer; every choice has a cost」(primary) + Pillar 6「You can't grind your way to the answer」

## Summary

`item-and-affix-model` defines **what a piece of gear is**, **how affixes are rolled**, and why "swapping one item" can change the outcome rather than just the number. It is the most-depended-on system in the index (8 dependents), because loot (9), chests (11), dismantle (13), bag (19), durability (27), crafting (28) and ilvl (29) all read the same item shape.

**It does not own attribute values** — the formulas for POW/SPD/RES/VIT/PEN belong to system 5. This system decides only: **where those attributes' points come from, how they are allocated, and what shapes can appear**. The boundary is "system 5 does the math, system 3 decides what numbers are fed in".

The core storage shape is defined by the concept doc: `{ baseId, rarity, ilvl, affixSeed }`, plus an **optional fifth field `spec`** (added 2026-12-07, written only by system 13's sink). **Affixes are not stored**; they are derived from `affixSeed` at read time. This keeps a 60-slot bag at roughly 4.3 KB in the save (**~4.7 KB once `spec:null` is present**), and makes the item table the single source of truth for affix pools.

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: attributes-and-derived-stats

## Overview

An item in data is four required fields plus one optional overlay field (`spec`), not an affix array:

```
{ baseId, rarity, ilvl, affixSeed, spec? }
```

- `baseId` points to a row in the item table (3 slots × several base types)
- `rarity` is one of four tiers; **it sets the affix-pool depth cap, not the total budget**
- `ilvl` is stored now, used only in Alpha (concept: unlock new affix pools by band)
- `affixSeed` is an integer that, together with `(baseId, ilvl, rarity)`, determines **which attributes this item rolls and how many points each**

**Total budget is constant**: every item in every slot spends the same number of attribute points regardless of rarity. Rarity only widens "how many attributes can be rolled" and "how deep a pool you can roll from".

This is not a stylistic choice. If the budget grew with rarity (legendary 30 points vs common 12), legendary would be stronger in **every** scenario — faster at high armor and faster at low armor. That is exactly the "uniformly bigger" the concept doc rejects on line 179.

Under a constant budget, shape becomes a real choice. But **the source of "shape is a choice" is not the constant budget itself — it is that the optimum moves with the target**. Looking at any single metric alone, there is a monotone best shape:

- **Pure damage (TTK)**: k=2 (balanced POW/SPD) is best at almost every armor value; k=1 overtakes only at very high armor.
- **Pure survival (EHP, `maxHp/(1−DR)`)**: **k=1 all-in HP is the strongest** (408), and even the **best** k=4 (378) is weaker. Note this compares the **best shape per k** (408 > 402.6 > 390.4 > 378.2), not a typical k=4 — a uniformly distributed k=4 is only about 211 EHP.

What actually makes shape a decision is that the player's real metric is "**kill the target / don't die first**" (the win margin of DPS×EHP), and its optimum **moves with the target**:

| Target archetype | Optimal shape leans toward | Mechanism |
|---|---|---|
| High-armor wall | PEN (penetration) | `floor(enemyArmor×(1−PEN))` strips enemy armor |
| Frequent CC | RES (resilience) | shortens stun time, pushes the death time back |
| High DPS / long fight | HP | the health bar is in the numerator; survive the burst |
| Balanced, no gimmick | POW/SPD | the fastest kill channel |

**This is how Pillar 4 holds at the gear layer: no single k is always best — because no single target is always present.** Single-axis comparison is always misleading; only "for this target" has an answer. §Player Fantasy and §Formulas F4 give the measured support for this moving optimum.

> **Honesty note on this section's numbers (2026-11-30 revision).** Every TTK number uses **one public fixture**: `enemyHp = 520`, base `POW 12 / SPD 10`, `atkPeriodMs = clamp(ceil(10000/SPD),200,2000)`, one item (single slot). Any TTK can be hand-reproduced from these inputs; the old figures with no stated fixture (18259/23000/12958/17000, EHP 330/180) are deleted because they are not one experiment — EHP 330 is unreachable on a 12-point budget (max 264), and 180 is a 30-point all-VIT shape, so they cannot be stated as "common vs legendary".
>
> **"Survival-best is k=1" holds only on the armor/charm slot, and is dragged down by a known system-5 defect.** The weapon pool has no HP, so a weapon k=1 cannot go all-HP. More seriously: system 5's `EHP = 10·HP·(VIT+50)/50` makes **VIT strictly dominated by HP** (marginal EHP at base: +1 HP = +12, +1 VIT = +2, 6:1), so VIT points in the armor slot are a tax. **This is a system-5 formula defect, not this system's**; it is escalated as a joint finding (target: VIT's marginal EHP within 2× of HP's), and **until system 5 fixes it, this system does not claim "armor-slot shape choice is proven".** The full DPS×EHP proof still depends on system 4's distributions and system 15's walls, neither written yet.

## Player Fantasy

**The player reads hits-to-kill, not +12 POW.** Concept doc line 103: "after a swap, immediately see the change in hits needed to kill (threshold feedback, not a percentage)". So the entire point of this system is to make that number change **because the shape changed**, not because the number got bigger.

Three things that should happen:

1. **"This one is weaker than mine, but stronger against this Boss."** A k=1 common weapon `{POW:24}` (POW 36) beats a k=2 legendary across a high-armor window — because the legendary spent points on SPD, whose marginal value collapses at high armor. Under the fixture (enemyHp 520) that window is **armor 17–33**: tie at 16 (26,000 = 26,000 ms), common ahead from 17 (28,000 vs 29,000 ms) and at 20 by a wide margin (33,000 vs 43,500 ms); at 34 both sit on the `max(1,·)` floor (260,000 ms each) and past it the comparison degenerates. The player should have a "keep this junk" moment.
   > This holds **only against a legendary without PEN**. If that legendary has PEN (`{POW:10,SPD:10,PEN:4}`), the window narrows to **armor 25–33** — at armor 22 the PEN legendary is actually faster (32,500 ms) than the common (38,000 ms), because PEN is the high-armor answer (point 3). So "keep junk" is a judgment **about shape**, not "low rarity always wins". The old text said "armor 22" without the PEN qualifier; fixed.
2. **"I thought it was a gear problem, but it was a shape problem."** In the same slot, a **typical** k=4 (uniform, e.g. `{POW:6,SPD:6,…}`) vs the best k=2 (`{POW:14,SPD:10}`) takes **18,125 ms vs 10,000 ms** under the fixture — **81% slower** in time-to-kill, the same thing as **45% lower** sustained damage (the old "45%" quoted a DPS number against TTK evidence; both stated now, not the old 11%, which is the *best* k=4's gap). On survival, **best-per-k** k=1 all-HP is strongest (408) and k=4 only 378, but that is max-vs-max, and the armor slot is dragged down by system 5's VIT dominance (see §Overview). The player should discover they are swapping on the wrong dimension — **clearest on the damage axis**.
3. **"I finally have something that breaks its armor."** Penetration appears only on epic and above, and it **eats budget** — a PEN legendary is worse than a same-rarity item without PEN against unarmored targets. This should be a judgment call, not a free upgrade.

**Anti-fantasy**: the player **should not** do "which rarity is better" arithmetic. All four rarities have identical total budget; any intuition that "legendary is always stronger than rare" is wrong, and that error will cost them the correct item.

> **2026-11-30 revision note.** Three fixes: (a) point 1 originally said "armor 22", but under the fixture and live formulas, at armor 22 a **PEN legendary is faster** (32,500 vs 38,000 ms) — it holds only against a **non-PEN** legendary; the real windows are 17–33 (non-PEN) and 25–33 (PEN), measured, not estimated. (b) point 2's 11% is the **best** k=4 gap, not the typical one; F4a mandates a uniform distribution, so the typical k=4 penalty is ~45%, and the old number badly understated the "player feels cheated" risk. (c) the survival axis is restated as max-per-k and the armor slot's VIT dominance flagged as system-5's. Full DPS×EHP win margin still blocked on systems 4/15.

> **Legendary EV warning (2026-11-30, D1).** After slicing `K_WEIGHTS`, **rare rolls the damage-optimal k=2 with 80% probability, legendary only 44%** — so legendary's expected value as a "generic damage piece" is **slightly worse** than rare; what it buys is the PEN answer and shape breadth. Not a bug, it is the price of "the optimum moves with the target", but it **must be made explicit in UI/tutorial** (legendary buys "another answer", not "a bigger number"), and it depends on system 4 providing enough high-armor targets. If Stage A measures legendary EV below rare at the **modal** target, the reward loop punishes the player and the mechanic must change, not the numbers.

## Detailed Design

### Core Rules

**R1 — An item is five fields; affixes are still not stored.**
```
{ baseId, rarity, ilvl, affixSeed, spec? }
```
`affixSeed` is a non-negative integer (`0 ≤ seed ≤ 0xFFFFFFFF`). **Affixes are derived at read time**, not saved. `spec` is an **optional fifth field**, written only by system 13's sink; `undefined` or `null` means "derive from `affixSeed`", which is the overwhelming majority of items.

`spec` is an object:

```
spec = { alloc: { POW?, SPD?, RES?, VIT?, HP?, PEN?: int }, kBoost?: int }
```

- `alloc` — the allocation the player specified (which attributes, how many points each), subject to R3's budget, R4's caps, and R5's "must be fully spent"
- `kBoost` — the `k`-cap increment contributed by an upgrade (written by system 13), default 0

> **The fifth field is a 2026-12-07 decision that overturns the old hard four-field constraint.** Concept line 389 and the previous version of this file both fixed four fields, for byte-budget and "affixes are not stored" reasons. System 13's sink requires the player to **specify** a shape rather than roll one — and the specification has to be stored somewhere. An optional field is the cheapest place: **an unpurchased item costs 12 more bytes (`"spec":null,`) and a purchased one ~55 more**; a 60-slot bag goes from ~4.3 KB to ~4.7 KB (all unspecified). Essence purchases are price-gated, so a single 15-floor clear produces roughly 1–5 items with `spec`, keeping real size near 4.7 KB. **Affixes are still not stored** — `spec` holds "which shape the player wants", not the derived attribute values.
>
> **Why an upgrade cannot simply change `rarity` (2026-12-07, critical).** `rarity` is one of F4's hash inputs, so **changing it re-rolls the whole item into a different shape** — precisely the "random reroll" concept line 585 forbids, and the player would pay and receive something unpredictable. So the upgrade is written as `spec.kBoost` (an overlay increment) and `rarity` keeps its original value. `kBoost` widens only the `k` cap and pool tier, **never the `PEN` cap** (system 13 R4).
>
> **`spec` cannot replace `affixSeed`.** An item with `spec` still has its `affixSeed`, and that seed still participates in the hash. That keeps "the same item" identified by the four-tuple, with `spec` as an overlay.

**R2 — Derivation is a pure function of these five fields only.**
```
deriveAffixes(baseId, rarity, ilvl, affixSeed, spec?) -> { POW?, SPD?, RES?, VIT?, HP?, PEN?: int }
```
When `spec` is `undefined`/`null`, behaviour is **bit-identical** to the previous version (the precondition for migration safety: every existing save lacks this field and derives unchanged). When `spec` is present:

- `spec.alloc` **overrides the allocation** (which attributes, how many points each), still obeying R3's fixed budget, R4's rarity caps and R5's "must be fully spent" — **`spec` cannot conjure extra points**;
- `spec.kBoost` **widens** `k_max` and the pool tier, but never `PEN_MAX_POINTS`.

**`spec` does not enter the hash**: it is an overlay that does not decide "what gets rolled", only overrides the result.
The same input always yields the same output. It reads no clock, no global RNG cursor, no player state. **This is the precondition for reproducibility**: without it, the player would see different gear after a save round-trip.

> **PEN is returned as an integer permille, not a float.** `PEN_permille = min(900, points_to_PEN × 80)`; the caller divides by 1000 to get 0.0–0.90. This matches system 5's `PCT_STORAGE_SCALE=1000` contract and avoids float-summing across multiple items breaking bit-exact replay (C-3). R10 also requires percentages stored as integer permille.
>
> **Purity requires `deriveAffixes` to build a one-shot seeded PRNG internally**, never to call system 2's stateful cursor (`rngCursor`). See the F4 spec. `affixSeed` is drawn by system 9 from the counter RNG at generation time and written into the item — that is a **one-time state advance upstream**, not this function reading state.

**R3 — Total budget is constant, independent of rarity.**
Every item in every slot spends the same budget `B = 24`. Rarity decides only two things: **the max number of attributes `k`** and **which pool tier you can roll from**.

> **This is the single most important decision in the system.** If budget grew with rarity (common 12, legendary 30), legendary would be stronger everywhere. Under one fixture (enemyHp 520, armor 0), best damage shape per tier: 12 points = 18,125 ms, 24 points = 10,000 ms, 30 points = 7,700 ms — every tier up only kills faster, no scenario reverses. Under a constant budget each single axis has a monotone optimum (damage k=2, pure survival k=1), but **the win-margin optimum moves with the target** — **no single shape is best against all targets**.
>
> **Budget changed from 18 to 24 (2026-11-27 revision).** Every original table in this file was balanced at 24 points; 18 was a later safety tweak that shrank the shape spread from ~29% to ~18%, weakening the keystone's ability to change outcomes. Reverted to 24, with all tables recomputed at 24 (see §Formulas).

**R4 — Rarity widens caps, never narrows them.**
| Rarity | `k` cap | Pool tier | `PEN` point cap | Exclusive |
|---|---|---|---|---|
| common | 1 | 1 | 0 | — |
| rare | 2 | 2 | 0 | — |
| epic | 3 | 3 | 6 (≈48% PEN) | PEN (shallow) |
| legendary | 4 | 4 | 12 (=90% PEN, capped) | PEN (deep) |

**A legendary can roll exactly the same k=2 shape as a rare** — measured TTK is identical (10000ms), no power creep. What it adds is **options**: it can roll k=3/k=4, and can roll deeper PEN.

> **"Shallow/deep PEN" now has a formula (2026-11-27 revision).** The old R4 wrote "PEN (shallow)/(deep)" with no implementation — F3 had a single `PEN_RATE` and both were identical. Now: epic `PEN` point cap **6** (→ 48%), legendary **12** (→ 90% capped). `PEN` points are a **per-rarity allocation cap**, not a separate rate. This also resolves the old `points_to_PEN` domain contradiction (old table 1–11, AC13 used 12, reachable max was 24). **Legendary's PEN cap of 12 × 0.08 = 0.96 → clamped to 0.90**, the only path to 0.90; epic can never reach it.

**R5 — Total budget must be fully spent.**
The sum of **allocated points** is **exactly `B = 24`**. Note: once PEN is clamped to 0.90 it **cannot be inverted back to points** (`0.90/0.08 = 11.25`, not an integer), so this invariant holds only on the **pre-conversion allocation value**, never on converted attribute values. Points beyond that rarity's PEN cap (R4) are **reallocated to the other attributes** and must not vanish — otherwise "rolled badly so fewer points" would reintroduce randomness into the budget.

> **Revision (2026-11-27).** Old AC5 said "points sum (with PEN converted per F3) is exactly 18", which fails for any item with PEN ≥ 12 (converted it is 11.25 points). Now explicit: sum = 24 is the **allocated** invariant; converted PEN is checked separately (see AC5 split).

**R6 — PEN consumes budget, and only appears on epic and above.**
`PEN` is not a free add-on. Each point of budget converts to a fixed percentage of penetration (§F3). So a PEN legendary necessarily has fewer flat attribute points than a same-rarity item without PEN. **The common and rare pools do not contain `PEN` at all** (see R4 and F4's pool filter) — not "can't roll it", but "it isn't in the pool".

> **This is the entire basis for PEN being a "situational affix".** Measured (fixture `enemyHp 520`; `{POW:10,SPD:10,PEN:4}` 32% PEN vs `{POW:14,SPD:10}` no PEN, both 24 points, equal SPD): at armor 0 a PEN legendary is **slower** (12,000 vs 10,000 ms — flat points eaten); **armor 10–12 is a tie** (16,500 / 17,500 / 19,000 ms, both sides equal); from armor 13 the PEN item **pulls ahead** (19,000 vs 20,000 ms) and at armor 20 it is 29,000 vs 43,500 ms. If PEN did not cost budget, it would be an unconditional multiplier and legendary would always be stronger. Exact crossover in §F3.

**R7 — The three slots have distinct pools.**
| Slot | Pool | Rationale |
|---|---|---|
| weapon | `POW`, `SPD`, `PEN` (PEN epic+ only, R6) | attack / penetration (the only slot that can roll PEN) |
| armor | `RES`, `VIT`, `HP`, `POW` | defence (a little POW so pure-defence gear isn't useless) |
| charm | all five (`POW/SPD/RES/VIT/HP`) | **the only slot that can roll speed AND assemble any shape** |

The slot does **not change the budget `B`**, only what can appear. This makes `3 slots × shape` a legible loot space without tuning a budget per slot.

> **Revision (2026-11-27).** After the five-attribute change, the armor pool also grew to 4 attributes, so **both armor and charm can roll all 4 attributes at k=4** — charm no longer wins on "more attributes", but on "can roll SPD and combine freely" (weapon has PEN but no RES/VIT/HP; armor has no SPD/PEN). The old "only all-round slot" wording is corrected. **Weapon is the only slot that can roll PEN**, so PEN shapes can only appear on weapons.

**R8 — Dismantle value depends on source, not shape; flat in MVP.**
How much essence an item dismantles into does **not depend on the rolled shape**. Reason: if it were priced by shape, players would start appraising "is this worth dismantling", turning dismantling into a second judgment — whereas Pillar 4's judgment should be only about **what to wear**, not **counting coins**.

> **Flat pricing, systems-index is authoritative (2026-11-27 revision).** The old F5 gave a rarity ladder `{1,3,8,20}`, in direct conflict with `systems-index.md` line 134 and `game-concept.md` line 512's **flat** contract (manual 1.0/item, overflow 0.005/item, integer accumulator, purchase price 120). A rarity ladder would make 2,050 items/day of overflow yield ~5,000 essence/day against a calibrated 10.25 — a **200–500× hole that destroys Pillar 6**. Ruling: **systems-index wins**; F5 states only the flat contract, and "rarity ladder" is recorded as a rejected alternative with reasons. Final essence pricing belongs to system 13.

**R9 — The same `(baseId, rarity, ilvl, affixSeed)` always derives the same item.**
`affixSeed` must be a deterministic integer in **`0 ≤ seed ≤ 0xFFFFFFFF`**, never `Math.random()`. System 9 (loot) draws a uint32 from the counter RNG at generation and writes it.

> **Why uint32, not any integer (2026-11-27 revision).** `Number.isInteger` is true for `2**53` and `1e21`, but a 32-bit hash folds `4294967296` back to 0 and turns `4294967295` into −1, so different seeds collide to the same shape; `-0` also passes the check yet serializes as `0`. Locking the domain to uint32 also caps JSON bytes (≤ 10 digits).

**R10 — Affixes must not break system 5's guarantees.**
Affixes produced here must satisfy system 5 §Dependencies' five obligations: PEN additive cap 0.90; percentages add, not multiply; percentages stored as integer permille; no +% and −% on the same attribute of one item; the five raw attributes minimum 1.

### States and Transitions

An item passes through these states over its life. **This system owns only the first three**; the rest belong to other systems.

| State | Owner | This system's responsibility |
|---|---|---|
| **Generated (raw data)** | 9 loot / 11 chests | provide `makeItem(baseId, rarity, ilvl, affixSeed)` |
| **In the bag** | 19 bag | none — the four required fields (+ optional `spec`) are all |
| **Derived (read/displayed)** | this system | `deriveAffixes(...)` pure function |
| **Equipped** | 8 loadout | derives `Σflat` / `Σpct` for system 5 |
| **Dismantled** | 13 essence | provides flat `dismantleValue()` |
| **Replaced/discarded** | 19 bag | none |

> **There is no "identify" state.** Deliberate: the moment `affixSeed` is stored, the affixes are determined, just not yet computed. The player doesn't need a "click to reveal" action, because in an idle game that becomes 60 clicks. The UI displays the derived result directly.
>
> **Correction (2026-11-27):** the old table mistyped the bag state as "in the bag (unidentified)" — self-contradicting "no identify state". Removed "(unidentified)". **"When the player first sees the shape" is still an open UX question**: if ground loot shows derived stats directly there is no reveal beat; if it shows only a glow, pickup is the reveal. Recorded in §Open Questions (OQ6).

### Interactions with Other Systems

| System | Direction | Interface |
|---|---|---|
| **5 attributes-and-derived-stats** | this → 5 | derived `{POW, SPD, RES, VIT, HP}` + `PEN` (integer permille, not an attribute). 5 only computes, not sources |
| **8 equipment-and-statblock** | 8 ← this | 8 calls `deriveAffixes` for each equipped item, summing all flat/percent |
| **9 loot-and-auto-pickup** | 9 ← this | 9 generates `affixSeed`, calls `makeItem`. **9 does no affix logic** |
| **11 chest-system** | 11 ← 9 | see index: 11 only schedules/accumulates; 9 rolls contents. This system is unaware of chests |
| **13 essence-and-dismantle** | 13 ← this | `manualDismantleValue()` / `overflowYield(n)` (flat pricing, see F5) |
| **19 bag-cap** | 19 ← this | the bag stores an array of four-field items; `bag.items[]` shape defined here |
| **27 durability / 28 crafting / 29 ilvl** | Alpha | the shape defined now must be able to host them (see §Open Questions) |

**Reverse obligations (what this system requires of them):**
- **System 9 must** draw `affixSeed` from the counter RNG as a uint32, never `Math.random()`.
- **System 8 must** read items through `deriveAffixes`, not cache or recompute.
- **System 4 must** keep `enemyArmor` within the safety cap system 5 provides, or PEN's balance premise fails.
- **System 19 must** store `affixSeed` as an opaque integer, never truncate or normalize it.

## Formulas

### F1 — Per-slot total budget

The per-slot budget is defined as:

`B = 24` (attribute points, same for all rarities)

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `B` | int | 18–30 | data file | total attribute points allocatable per item |
| `slotCount` | int | 3 (MVP) | constant | number of equipment slots |
| `totalGearPoints` | int | `B × slotCount` = 72 | calculated | total points from full gear |

**Output Range:** three items give 72 points. Against the current **five-attribute base pool of 50** (`BASE_POW 12 + BASE_SPD 10 + BASE_RES 8 + BASE_VIT 10 + BASE_HP 10`) that is **144%**. This is the intended magnitude — gear should significantly change outcomes but not dominate (otherwise point allocation and judgment are drowned out).

> **Revision (2026-11-27).** Old text said "135% against a 40-point base pool" — both wrong: 40 is the **four-attribute pool marked deprecated by system 5** (its Tuning Knobs say so); the current five-attribute base is **50**; and the budget reverted from 18 to 24, so 72/50 = **144%**, not 135%. Note that counting level points (band 1 ~19) drops the share to ~104% — **gear share decreases per band**, by design (gear is stronger early, yields to levels later). Changing `B` requires recomputing system 5's armor safety caps.

**Example:** a k=2 rare weapon, `B=24` split POW 14 / SPD 10. Player `POW 12 + 14 = 26`, `SPD 10 + 10 = 20`.

### F2 — Rarity to shape cap

The rarity cap formula is defined as:

`k_max(rarity) = { common: 1, rare: 2, epic: 3, legendary: 4 }`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `rarity` | enum | 4 tiers | data file | item rarity |
| `k_max` | int | 1–4 | calculated | max number of attributes this rarity can roll |
| `k_actual` | int | 1–`k_max` | calculated (RNG) | actual count rolled, weighted toward the middle |

**Output Range:** 1–4. **Legendary is not forced to k=4** — it can roll k=1 (a common shape) with identical strength.

**Example:** a legendary rolls `k_actual=2`, shape `{POW:14, SPD:10}`. Bit-identical to a rare that rolled the same result — measured TTK identical (10000ms), no power creep.

> **Revision (2026-11-27).** The old example wrote `{POW:14, SPD:4}` "TTK 10000ms" — at B=24 that is actually **14300ms**; 10000ms corresponds to the 24-point optimum `{POW:14, SPD:10}` (POW 26 / SPD 20 / 20 hits × 500ms). Corrected to the true value.

> **`k_actual`'s weighted distribution must lean toward the middle, not be uniform.** If uniform, legendary has a large chance of rolling the "bad shape" k=4 (11% lower damage than k=2), and the player feels cheated. Suggested weights `[1,4,3,1]` (k=1..4) so k=2 is most common.

> **The weight-table slice must be fixed (2026-11-27 revision).** For rare (`k_max=2`), whether `[1,4,3,1]` is sliced to `[1,4]` (k=2 at 80%) or kept whole then clamped (k=2 at 89%) gives different rarity distributions. Rule: **`weights = rarityWeights.slice(0, k_max)`, then normalize**.

### F3 — Penetration conversion

The penetration conversion formula is defined as:

`PEN_permille = min(900, points_to_PEN × 80)`
`PEN = PEN_permille / 1000`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `points_to_PEN` | int | 1–12 | calculated (allocated from `B`, cap per R4) | budget points routed to PEN |
| `PEN_RATE` | int | 80 (i.e. 0.08) | data file (`pen_rate_permille`) | PEN permille per budget point |
| `PEN_CAP` | int | 900 (i.e. 0.90) | constant (inherited from 5) | PEN permille cap |
| `PEN_permille` | int | 0–900 | calculated | final PEN (integer permille; store and sum with this) |
| `PEN` | int | 0–900 | calculated (i.e. `PEN_permille`) | integer permille, never expanded to float (N-1 unifies the unit; system 5's formula works in permille) |

**Output Range:** 8% (1 point) to **90%** (12 points, capped); 11 points is 88%, and the 12th point only lifts 880‰ to 900‰ (**marginal value only 25% of the rest, see below**). PEN point cap per rarity (R4): epic ≤ 6, legendary ≤ 12.

> **Why integer permille (2026-11-27; counts corrected 2026-11-30).** The old version returned PEN as a float `min(0.90, pts×0.08)`; summing three items' PEN as floats (each 1–11 points) deviates from the exact integer-permille value in **37 of 1331** combinations (e.g. `{1,1,7}` gives `0.7200000000000001`), and `floor(enemyArmor×(1−PEN))` then differs for some armor in **27 of 1331** combinations. The old text claimed 1286/1331 and 308 — an overstatement by ~35×; the defect is real but rarer than stated. It still breaks bit-exact replay (C-3), just on a smaller set of builds. With integer permille, summing is integer addition and you divide by 1000 once at the end.

**Example:** `points_to_PEN = 4` → `PEN_permille = 320` → `PEN = 0.32` (32%). The remaining `24 − 4 = 20` points go to other attributes.

> **`PEN_RATE = 0.08` is the balance pivot of the whole system, not an arbitrary value.**
>
> **Crossover identity:** for a pure swap of `p` points of `POW` for `p` points of `PEN`, **all other attributes held fixed**, the enemy armor at which they tie is **`A* = 1 / PEN_RATE`** — independent of `B` and of the investment. `PEN_RATE = 0.08` → crossover **armor 12.5** (per-hit derivation: `0.08·A = 1`; the `floor` does not change the result at `A=12.5`; it only breaks when p=12 hits the 0.90 cap).
>
> **⚠️ This identity has a precondition; do not apply it to all comparisons.** It holds only for a pure `POW ↔ PEN` swap with **every other attribute identical**. The §R6/AC14/15 fixture `{POW:10,SPD:10,PEN:4}` vs `{POW:14,SPD:10}` has **equal SPD (10 vs 10)**, so it *is* a pure swap and the identity applies — measured TTK ties at **armor 12** (19,000 = 19,000 ms), PEN wins from armor 13 (19,000 vs 20,000), and rare wins at armor 0 (10,000 vs 12,000). But **AC12's** fixture `{POW:12,SPD:8,PEN:4}` vs `{POW:14,SPD:10}` moves SPD (8 → 10), so `A*=12.5` does **not** apply there; its measured crossover is **armor ~10** (16,124 vs 16,500 ms), earlier than the identity predicts.
>
> | `PEN_RATE` | Crossover `A* = 1/PEN_RATE` | Assessment |
> |---|---|---|
> | 0.04 | **25** | crossover falls outside system 4's safety zone (band 2–3 armor ~12–20); PEN is almost always useless |
> | **0.08** | **12.5** | crossover at the low edge of band 2 armor; PEN is a situational choice |
> | 0.12 | **8.33** | crossover moves earlier; PEN pays back by band 1–2 and becomes a general answer |
>
> **The rates that put the crossover inside band 2–3 (armor 12–20) form the interval `0.050–0.083`, not the single point 0.08.** `0.08` sits at the interval's low edge, so the crossover is at the bottom of band 2, not its middle; if system 4's typical armor is higher, raise `PEN_RATE` to push the crossover toward mid-band (the old "0.08 is the only rate" was wrong).
>
> **Revision (2026-11-30).** The old sensitivity numbers were wrong: "0.12 → crossover 6" (actually **8.33**) and "0.04 → 26" (actually **25**). And the old "25% slower" and "32% PEN" were mutually inconsistent — 32% PEN costs only 4 points, ~15% slower at armor 0; to be 25% slower you must spend 6 points. Now stated via the crossover identity, with the precondition and rate interval added.
>
> **High-armor saturation boundary (2026-11-30 revision).** `damage = max(1, POW − floor(armor×(1−PEN)))`. Distinguish two claims:
> - **"the current build's damage bottoms at 1"**: for POW 26 / PEN 0.32, `floor(armor×0.68)` first reaches ≥26 at **armor 37** → damage 1. But this does **not** mean PEN is dead — at the same armor, PEN 0.90 gives `floor(37×0.10)=3`, damage 23.
> - **"even max PEN cannot help"** (the true dead zone): needs `floor(armor×(1−PEN_CAP)) ≥ POW`, i.e. `floor(armor×0.10) ≥ 26` → **armor ≥ 260** (damage is pinned at 1–2 from armor 250).
>
> The old text wrote the first claim as "damage is 1 regardless of PEN", contradicting its own premise (LHS falls as PEN rises). System 4 should keep armor **well below 250**; the `enemyArmor` cap follows system 5's safety table (band 1 ~20).

### F4 — Derivation algorithm

The derivation procedure is defined as:

```
# ── 0. entry and purity ─────────────────────────────────────────
deriveAffixes(baseId, rarity, ilvl, affixSeed):
    if rarity not in RARITY or baseId not in TABLE: return null   # unknown input, see Edge Cases
    if not isUint32(affixSeed): throw RangeError                  # see isUint32 below
    if not (Number.isInteger(ilvl) and 1 <= ilvl and ilvl <= 100):
        throw RangeError('ilvl-out-of-range')                     # N-10: domain 1–100, see F1's variable table

# ── 1. deterministic hash (FNV-1a 32-bit, Math.imul) ────────────
    h = 0x811C9DC5
    for i, token in enumerate([baseId, rarity, str(ilvl), str(affixSeed)]):
        if i > 0: h = fnvStep(h, 0xFF)        # separator byte, prevents concat ambiguity
        for byte in utf8(token):
            h = fnvStep(h, byte)
    # fnvStep(h,b) = Math.imul(h XOR b, 0x01000193) >>> 0
    # MUST use Math.imul + >>> 0: (h^b)*0x01000193 overflows float precision to a NEGATIVE number

# ── 2. one-shot seeded PRNG (makeRng, see src/game/rules.ts:29) ──
    rng = makeRng(h)              # created per call; never reads system 2's rngCursor
    # the JS export is makeRng, not mulberry32; it does seed|0 (accepts any uint32)

# ── 3. pick k (weights sliced by rarity, middle-leaning) ─────────
    k_max = K_MAX[rarity]                         # common1 rare2 epic3 legendary4
    w     = K_WEIGHTS.slice(0, k_max)             # [1,4,3,1] sliced then normalized
    k_roll= weightedPick(rng, w) + 1              # 1..k_max (one rng draw, cumulative subtract)

# ── 4. build the slot+rarity pool (PEN rarity gate + k=1 gate) ──
    pool = SLOT_POOL[slot(baseId)]                # R7's three pools
    pool = [a for a in pool if (a != 'PEN' or RARITY_RANK[rarity] >= RARITY_RANK['epic'])]
    if k_roll == 1:                               # drop PEN at k=1 (R5/F4a: else feasible set is empty)
        pool = [a for a in pool if a != 'PEN']
    k_eff = min(k_roll, len(pool))                # clamp if pool is smaller (e.g. legendary weapon, 3 attrs)

# ── 5. choose attributes without replacement, in pool-declaration order ──
    attrs = chooseK(rng, pool, k_eff)             # Fisher–Yates over a pool-order copy, take first k_eff, re-sort to pool order

# ── 6. allocate points: each ≥1, sum exactly B, PEN capped per rarity ──
    pen_max = PEN_MAX_POINTS[rarity]              # common/rare 0, epic 6, legendary 12
    split = randomComposition(rng, B, k_eff, cap=(indexOf('PEN', attrs), pen_max))
    # cap applies only if attrs contains PEN; uniform stars-and-bars + named sampler (see F4a);
    # assert |S| > 0 first, else throw RangeError (never return undefined)

# ── 7. fold to result (PEN to integer permille; surplus reallocated in step 6) ──
    result = {}
    for i, attr in enumerate(attrs):
        pts = split[i]
        if attr == 'PEN': result.PEN = min(900, pts * PEN_RATE)   # PEN_RATE=80
        else:             result[attr] = pts
    return result
```

> **The `ilvl` domain check was added by N-10 (2026-12-25).** System 9's AC12 always required `makeItem(…, ilvl=0/101)` to throw `RangeError`, but this system only validated `affixSeed`, so that half of the AC was permanently blocked. With `ilvl ∈ [1,100]` added (the domain F1's variable table already declares), AC12's second half is executable. **MVP only uses 1–15** (global floor numbers); 1–100 is headroom for Alpha's 100 floors.

> **`isUint32` must explicitly reject `-0`.** Definition: `isUint32(x) = Number.isInteger(x) && x >= 0 && x <= 0xFFFFFFFF && !Object.is(x, -0)`. The bare `Number.isInteger(x) && 0 ≤ x ≤ 0xFFFFFFFF` **accepts `-0`** (`Number.isInteger(-0)===true`, `-0>=0===true`), so AC4's required `RangeError` could not hold.

> **The hash must use a separator and `Math.imul`.** (a) **Separator**: token concatenation without a separator collides — `[baseId,'rare','1','8841']` and `[baseId,'rare','18','841']` yield the same byte stream and the same hash (measured both give `891961850`). Inserting a `0xFF` byte between tokens (a lone `0xFF` never occurs in valid UTF-8) separates them. (b) **`Math.imul`**: `((h XOR b) * 0x01000193)` exceeds `Number.MAX_SAFE_INTEGER`; JS degrades to float and yields a **negative** value (measured `-468965076`), so use `Math.imul(h^b, 0x01000193) >>> 0` to stay 32-bit non-negative.

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `hash(...)` | uint32 | `0..2^32−1` | calculated (FNV-1a) | deterministic mix of the four fields, **non-negative** (`spec` does **not** enter the hash — it is an overlay, see R1/R2) |
| `K_WEIGHTS` | int[4] | `[1,4,3,1]` | data file | draw weights for k=1..4, sliced by `k_max` then normalized |
| `K_MAX` | int[4] | `[1,2,3,4]` | constant | rarity → k cap |
| `RARITY_RANK` | int map | common 0 / rare 1 / epic 2 / legendary 3 | constant | **the rarity gate must use integer compare**; `'rare' >= 'epic'` is a JS string compare and is `true`, which would let rare weapons roll PEN |
| `PEN_MAX_POINTS` | int[4] | `[0,0,6,12]` | data file | rarity → PEN point cap (R4) |
| `slot` | enum | weapon/armor/charm | calculated (`baseId` prefix) | equipment slot |
| `k_eff` | int | 1–`min(k_max, |pool|)` | calculated | actual attribute count |
| `split` | int[] | each ≥1, sum = `B` | calculated | points per attribute (**allocation values, not converted**) |

**Output Range:** exactly `k_eff` keys, **allocated points sum exactly to `B = 24`** (PEN's allocated points included; converted separately).

**Example (golden vector):** `baseId='weapon.01'`, `rarity='rare'`, `ilvl=1`, `affixSeed=8841` → the concrete shape **must be locked by a golden-vector test at implementation time** (see AC25), not hand-computed, because the hash and PRNG concrete output depend on implementation parameters.

> **`split` must be an "integer composition, each part ≥1", never "roll point by point".** Rolling point by point can produce "some attribute has 0 points", making effective k smaller while budget isn't full — violating R5. Mathematically this is splitting `B` into `k` positive integers, with `C(B−1, k−1)` compositions: `B=24, k=2` → 23; `k=4` → 1771.

#### F4a — `randomComposition` distribution (previously undefined; OQ5 resolved here)

**Rule: uniform over all "each part ≥1, sum = B" compositions (uniform stars-and-bars).** Sampling uses **stars-and-bars counting + a fixed enumeration order** for reproducibility:

```
randomComposition(rng, B, k, cap):
    # cap = (index, max) only when attrs[index] is PEN; else None
    S = enumerateCompositions(B, k, cap)     # each part >=1, sum = B, part[index] <= max
    assert |S| > 0, "empty feasible set"     # see below; NEVER return undefined
    return S[floor(rng() * |S|)]             # rng() < 1, so index is always in [0,|S|)
    # NEVER "sample then clamp" - that consumes budget (violates R5)

enumerateCompositions(B, k, cap):
    # generate (p1,...,pk), p1 outermost, each coordinate ascending (lexicographic), parts >=1, sum = B
    # index of (p1,...,pk) = its position in this enumeration; deterministic for a given B, k, cap
```

> **`|S| = 0` must be caught by the `assert` (2026-11-30 revision).** The old version, at `k_eff=1` with `attrs=[PEN]`, crammed 24 points into one part capped at 6/12 — the legal set is empty, `S[floor(rng()*0)] = S[0] = undefined`, `split` becomes NaN, silently breaking R5. With `k_eff=1` PEN is dropped in step 4, so the normal path never triggers it; but a data-file typo setting `PEN_MAX_POINTS=0` while PEN is still in the pool can still reach it, so the `|S|>0` assert is required, and it must throw a named `RangeError`, never return `undefined`.

> **Why uniform, not "balanced-leaning" (2026-11-27 decision).** Uniform makes `{23,1}` and `{12,12}` equally likely at k=2 (1/23 each). Balanced-leaning weakens the value of extreme shapes and blurs "shape is a choice". The uniform distribution is explicit and testable, verifyable by histogram over a fixed seed list. **"Uniform" means uniform over compositions, not uniform over k−1 cut points** — the latter concentrates mass near `{B/k,…}`, a different distribution, so implementations must index by composition count, never use the cut-point method. **PEN's rarity cap is implemented by "enumerate within cap then sample", not post-truncation** — the latter lets over-cap points vanish, breaking R5.

> **`chooseK` must return in pool-declaration order.** `zip(attrs, split)` assigns points by attribute **order**: `['POW','SPD']+[14,10]` is `{POW:14,SPD:10}`, `['SPD','POW']+[14,10]` is `{SPD:14,POW:10}`. Rule: `chooseK = Fisher–Yates(rng, copy of pool) take first k_eff, then re-sort to pool order and return` — if it returns a Set or hash order, the same seed gives different items across engines, violating R2/R9.

> **A full-PEN empty item must never appear (2026-11-30 revision).** The old text said "about 1/9 of legendary weapons are junk". The real rate is `P(k=1) × P(PEN|k=1) = 1/9 × 1/3 ≈ 1/27`, and the current rule drops PEN from the pool at `k=1` (step 4), so the case **no longer arises at all**; the `PEN_MAX_POINTS` cap and F4a's `|S|>0` assert are the second line of defense. At k≥2 a legendary's PEN is at most 12 points; points above the cap are reallocated per R5.

#### F4b — Versioning and migration (2026-11-30 rewrite)

Derivation reads three **unversioned** inputs: the item table (`slot`/pools), `PEN_MAX_POINTS`/`K_WEIGHTS`, and the algorithm itself. Changing any silently rewrites every stored item's shape on load — exactly the silent data error the state-envelope bans.

**Ruling (C-7's landing site settled, 2026-12-25): the algorithm version lives at `meta.affixAlgoVersion` in the envelope, not in the `bag` slice.** Reason: the same item can appear in `bag` and in the `equip` slice's `equipped` at once; a version inside the `bag` slice cannot protect equipped items. The version must sit **above every slice** so both slices read the same number.

**Contract change registered (following the X3 precedent system 2 set for `tickHz`):**

| Item | Value |
|---|---|
| Field | `meta.affixAlgoVersion: int` (≥ 1) |
| Owner | **system 1** (envelope schema and validation); this system only produces the value |
| Writer | system 20 (the same place as `savedAt`, `tickHz`, `seed`) |
| Validation | stage 1 rejects a non-≥1 integer as `malformed-envelope`; `encode` rejects it as `invalid-meta` |
| Status | ✅ **landed** (`state-envelope-and-migrations.md`'s `EnvelopeMeta` already carries it) |

> **The old draft's two errors, both fixed here.** (a) It said the version lived "beside `schemaVersion`", but there is no fifth top-level key for it — `SaveFile` has exactly four keys, so that location does not exist; the right home is the existing `meta` object (N-2). (b) It called `equipped` a "separate slice", but `equipped` is a **field** of the `equip` slice (envelope C-4 table, owned by system 8). Both are corrected; the reasoning (one number read across slices) is unchanged.

**Migration can only be "recompute + tell the player", never "mixed versions inside the bag".** Since `deriveAffixes` is pure (R2), it has no "old algorithm" to call — once the algorithm changes, the old items' shape definition changes. Two paths cannot both be taken: (a) **snapshot** derived results = breaks the four-field shape (R1) and the byte budget; (b) **silent recompute** = changes stats of gear the player is wearing without their knowledge. Chosen: (b) recompute, **but the migration must be one-shot, explicit, and tell the player in the return summary (system 21) that "gear stats were recomputed by a rules update"** — turning "silent" into "visible". This is consistent with state-envelope's "fail without writing": compute old and new shapes in memory first; if the player rejects, abandon the whole update (roll back), never half-write.

> **AC (new, see AC28):** after writing a vN item and bumping the algorithm/table to vN+1, `load` must (a) recompute a deterministic new shape and (b) register "K items recomputed" in the return summary. No "some items on old rules, some on new" mixed state.

### F5 — Dismantle value

The dismantle value is **flat in MVP** (not by rarity, not by shape — but by **provenance**):

`manualDismantleValue(provenance) = provenance == 'thisSession' ? 1 : 0.005` (this-session pickup 1/item; items carried across a return use the overflow rate)
`overflowYield(acc, n) = { essence: floor((acc + n) / 200), remainder: (acc + n) mod 200 }` (integer accumulator, 0.005/item)

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `manualDismantleValue` | rational | 1 or 0.005 | data file (**system 13 owns final value**) | essence for manually dismantling one item; priced by `provenance` |
| `provenance` | enum | thisSession / carriedOver | calculated (item's `pickedAt`, owned by 19) | this-session pickup vs carried across a return |
| `n` | int | ≥0 | calculated (overflow count) | items auto-dismantled by overflow this time |
| `acc` | int | 0–199 | **parameter** (`essence.accumulator`, passed by caller) | overflow accumulator remainder, kept across sessions |
| `overflowYield` | pure `(acc,n)→{int,int}` | — | calculated | integer accumulator: 1 essence per 200 items, remainder returned to the caller to **write back** to state |

**Output Range:** this-session manual **1** per item; carried-over manual **0.005** per item; overflow **1** per **200** items (i.e. 0.005/item). **Depends only on source and provenance, not rarity, not shape** (R8).

**Example:** dismantling a this-session legendary gives 1 essence; dismantling a legendary left in the bag from an overnight absence gives 0.005 (via the accumulator). With the bag full, 2,050 overflow items yield `floor(2050/200) = 10` essence + remainder 50.

> **`overflowYield` must be pure with a single writer (2026-11-30 revision).** The old signature took only `n` but read `essence.accumulator` in its body — violating R2 purity and letting system 18 (offline replay) and system 13 (return settlement) each call it on the same batch `n`, crediting twice. Ruling: `overflowYield(acc, n)` is **pure**, returns the delta and remainder only; **system 13 is the sole writer** of `essence.accumulator` and `essence.value`, writing once per overflow event: `{e, r} = overflowYield(acc, n); value += e; accumulator = r`. Any other caller may read only, never write.

> **`acc` boundaries must be tested:** `n=0` (no change); `n=199` (acc→199, 0 essence); `n=200` (acc→0, 1 essence); two `n=30` at `acc=150` (first 0, acc→180; second 1, acc→10; total 1, not 2).

> **Provenance pricing is the mechanical part of R8 (2026-11-30, see R8).** this-session 1.0 vs carried-over 0.005 makes "active > absent" hold; "manual vs overflow" alone is insufficient, because the 60 items absence produced can also be manually dismantled.

> **Ruling: flat, systems-index authoritative (2026-11-27).** The old version used a rarity ladder `{1,3,8,20}`, in three-way conflict with this file's own "overflow same price" and `systems-index.md` line 134 (manual 1.0 / overflow 0.005 / purchase 120). A rarity ladder would make 2,050 items/day of overflow yield ~5,000–6,000 essence/day (≈4,800/day at a 70/20/8/2 rarity mix — **that mix is an assumption, 9's drop table is unwritten**) against the calibrated **10.25** — a >100× hole that destroys Pillar 6. **Rejected alternative:** the rarity ladder. If ever reintroduced, it **must** first recompute the 120 purchase price and the 23× active/offline ratio.

> **The steady-state daily flow is 2,110, not 2,050 (2026-11-30 revision).** 2,050 = 2,110 − 60 is only **day 0** (the first full bag absorbing 60). At steady state the bag is already full, so overflow ≈ 2,110/day → 10.55 essence/day → 11.4 days/purchase. The old 10.25 and 11.7 are day-0 figures, now labeled "day 0".

### F6 — ilvl (stored, not used for power)

`ilvl` in MVP is **stored but does not participate in any strength calculation**.

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `ilvl` | int | 1–100 | data file (floor band) | item level |

**Output Range:** in MVP `deriveAffixes` **does not read `ilvl` to decide strength** (it is only a `hash` input, so that two items with the same `affixSeed` but different ilvl roll different shapes).

**Example:** two items with the same `affixSeed` but ilvl 1 and 15 have **different** shapes — because `ilvl` is in the hash — but **equal strength** (both budget 24).

> **ilvl in MVP is only a "shape perturbator", not a progression axis (2026-11-27 clarification).** It is in the hash but changes no item's strength, so §Dependencies' obligation "system 29 must make ilvl actually participate in derivation" is **unmet in MVP** — system 29 cannot claim it is implemented. This is intentional: MVP's three bands are already differentiated by rarity, and layering ilvl within 15 floors would make the variation too dense.
>
> **Alpha is when ilvl unlocks affix pools (numeric or pool depth).** Concept doc: "ilvl must unlock new affix pools by band, or it is just the 'number goes up' treadmill". Note: **deepening points breaks the constant budget** (R3), so Alpha's ilvl growth axis may only go "unlock new affixes/attributes" or "higher rarity cap", not "more points". And once ilvl participates in derivation it must follow F4b's `affixAlgoVersion` migration. Recorded in §Open Questions (OQ2).

## Edge Cases

**Shape degeneracy**
- **If `k > |pool|`** (e.g. weapon pool has only 3 attributes, legendary k_max=4): `k` clamps to `|pool| = 3`. A legendary weapon has at most 3 attributes. **This is a slot difference, not a bug.**
  > **2026-11-27 change impact**: attributes expanded from four to five (added `HP`), so the armor pool is `[RES,VIT,HP,POW]` (4) and charm is all five (5). Therefore **both armor and charm can roll 4 attributes at k_max=4** — the "only all-round" wording is no longer accurate; charm now wins on "can roll SPD and any combination", not "more attributes". Weapon still caps at 3.
- **If `B < k`** (budget insufficient for ≥1 per attribute): impossible. `B=24` and `k_max=4`, minimum 4 < 24. If `B` is ever changed, `B ≥ k_max` must hold.
- **If `randomComposition` rolls 0 for some attribute**: impossible — the algorithm requires each part ≥1. If an implementation allowed 0, effective k would shrink while budget isn't full, violating R5.
- **If PEN allocated points exceed the rarity cap** (epic > 6, legendary > 12): F4a requires **enumerating within the cap then sampling**; over-cap points never enter the split and go straight to other attributes — not post-truncation. If mistakenly truncated afterwards, surplus points vanish, breaking R5.

**Rarity and strength**
- **If the player thinks "legendary is always stronger"**: that is the intended misconception, not a bug. All four budgets are identical. The UI must **show total points**, so the player can discover legendary and rare share a budget.
- **If a legendary rolls k=4 when the player only wants k=2**: a **typical** k=4 (uniform, e.g. `{POW:6,SPD:6,…}`) is 18,125 ms under the fixture vs the best k=2's 10,000 ms — **81% slower TTK / ~45% less sustained damage**; only the **best** k=4 (`{POW:14,SPD:8,…}`) narrows it to 11% (11,120 vs 10,000 ms). The old text treated 11% as the general k=4 gap and understated the risk. **This is intended** — legendary gives options, not a guarantee. The player can choose not to wear it.
- **If a legendary rolls k=1 (same shape as common)**: about 1/9 chance, and **bit-identical to a same-shape common** (only when k=1 rolled no PEN; k=1 drops PEN, see F4 step 4). This is the extreme case of "legendary gives options, not guarantees". **The UI must make it look like a common** (k=1 has only one row), not disguise it as strong — otherwise it is the source of "feels cheated".
- **If a common (k=1) item beats a legendary against a high-armor target**: holds and is intended — but **only in the armor 17–33 window, and only against a non-PEN legendary** (against a PEN legendary the window narrows to 25–33; details and ms in §Player Fantasy point 1). **This is the source of "keep the junk"**, exactly what Pillar 4 wants.
  > **Revision (2026-11-27):** old text said "at armor 26, k=1 is 40000ms vs k=4's 52780ms" — these are old B=24 hand-computed values not re-checked against the live five-attribute formulas; removed the concrete ms and switched to a directional statement. Exact crossover in §F3's `A* = 1/PEN_RATE`.

**Penetration**
- **If `points_to_PEN × 0.08 ≥ 0.90`**: clamp to 0.90. Needs 12 points (`12×80 = 960‰`), **only legendary can reach it** (R4 cap 12); epic caps at 6 points (48%) and never can. Intended — 0.90 is legendary-exclusive top-end.
- **If a PEN item is against an `enemyArmor = 0` target**: `PEN` is completely useless (system 5's F1 guarantees this), and it also ate budget. **The player feels this item is "wasted" — the correct feedback**; the UI should hint PEN yields zero against unarmored targets (see §UI).
- **If one item rolls PEN more than once**: impossible — `chooseK` is without replacement, `PEN` appears at most once per shape.
- **If enemy armor enters the saturation zone**: distinguish two claims (see §F3). (a) **The current build** (POW 26 / PEN 0.32) bottoms at damage 1 from **armor 37** — but that does not mean PEN is dead; at the same armor PEN 0.90 still gives 23. (b) **"even max PEN cannot help"** (`floor(armor×0.10) ≥ POW`) needs **armor ≥ 260**; the `enemyArmor` cap follows system 5's safety table (band 1 ~20), far below that.

**Budget and save**
- **If `affixSeed` is negative, non-integer, `> 0xFFFFFFFF`, or `-0`**: reject construction and throw `RangeError`. Legal domain is `isUint32(x) = Number.isInteger(x) && x >= 0 && x <= 0xFFFFFFFF && !Object.is(x, -0)` (**the bare `0 ≤ x` lets `-0` through**, see F4 step 0). System 9 must guarantee it.
- **If two items have all four required fields identical and the same `spec`**: derived results are identical. This is R9's requirement, the "same seed, same item" reproducibility. **But they still occupy two bag slots** — this system does not de-duplicate (that's 19's job).
- **If `rarity` or `baseId` is not in the table**: derivation returns `null`; the caller must handle it. Do not silently fall back to a default rarity — that would turn a data error invisible. **(F4 entry specifies: unknown input returns `null`, illegal seed throws `RangeError` — two different error contracts; the caller handles each separately.)**

**Contract with system 5**
- **If some item pushes an attribute to 0 or below**: impossible — all `split` parts are ≥1, and only add. System 5's `max(1,...)` is a second line of defence, not this system's dependency.
- **If percent and flat affixes coexist** (Alpha's ilvl pool may introduce this): this system must emit `Σpct` as integer permille, and ensure the same attribute does not have both +% and −% on one item.

**Dismantle**
- **If the player dismantles a worn item**: this system is unaware. Systems 8/19 must require unequipping before dismantling.
- **If the bag is full and triggers overflow auto-dismantle**: **priced by provenance and source** — carried-over items 0.005/item (integer accumulator), this-session manual dismantle 1.0/item, deliberately different prices (R8/F5). System 19 decides which item: **the deletion order must be shape-independent** (suggested: lowest rarity, then smallest `affixSeed`, then oldest), because this system's whole thesis is "there is no global shape ranking" — letting 19 delete by "worst shape" would destroy the item Pillar 4 prizes most (k=1 all-HP is best on the survival axis). This system only provides pricing.
  > **Revision (2026-11-27):** old text said "priced by rarity (F5), same as manual" — **both wrong**. F5 is now flat; and overflow (0.005) and manual (1.0) are **deliberately different prices**, which is exactly Pillar 6's mechanism (active play far better than absence). Same price would let 2,050 items/day of overflow blow up the economy. See §F5 and systems-index line 134.

## Dependencies

**Upstream:**

| System | Hard/soft | What this system needs |
|---|---|---|
| **5 attributes-and-derived-stats** | **hard** | the five attributes' names and semantics (POW/SPD/RES/VIT/HP), PEN's place (F1's `PEN`), PEN cap 0.90, and `enemyArmor`'s safety cap (determines `PEN_RATE` calibration) |
| **2 counter-rng** | hard (held by 9) | a reproducible uint32 integer source for `affixSeed`. This system calls no RNG itself |

> **Only two upstream, both designed.** System 5 has a finished GDD; system 2 is a pure technical system (`rngCursor` in the envelope); this system does not need its GDD details, only the "`affixSeed` is a uint32 from the counter RNG" convention.
>
> **Index to update:** `systems-index.md` system 3's Depends On column currently lists only `attributes-and-derived-stats`, **missing counter-rng (2)**. This GDD depends on it hard (seed source); update the index.

**Downstream (8, the most in the index):**

| System | What it reads from this system | This system's obligation |
|---|---|---|
| **8 equipment-and-statblock** | `deriveAffixes(...)` | pure function, no cache |
| **9 loot-and-auto-pickup** | `makeItem(baseId, rarity, ilvl, seed)` | doesn't do loot probability for 9 |
| **11 chest-system** | indirect (via 9) | none — 11 is unaware of shape |
| **13 essence-and-dismantle** | `manualDismantleValue()` / `overflowYield(n)` | flat pricing (R8/F5), not multiplied by rarity |
| **19 bag-cap** | four-field item shape | shape must be compact (~68 code units/item) |
| **27 durability** (Alpha) | the item table row `baseId` points to | table rows must host a durability field |
| **28 crafting** (Alpha) | `deriveAffixes` determinism | must be able to "reroll" (swap seed) without changing shape rules |
| **29 ilvl** (Alpha) | `ilvl` field | **MVP only perturbs shape via hash, no strength change**; Alpha must actually participate (F6) |

**What this system explicitly does not do:**
- doesn't decide loot probability (→ 9)
- doesn't compute attribute values (→ 5)
- doesn't manage bag capacity (→ 19)
- doesn't price essence (→ 13 overrides F5's numbers; this system only freezes the "flat + by source" shape)
- doesn't save (→ 1's `bag` slice is written by 19, shape defined here)

**Bidirectional consistency TODO:**
- Systems 8, 9, 13, 19 must point back here when written, and restate the `deriveAffixes`, `makeItem`, `manualDismantleValue`/`overflowYield` signatures.
- **System 4 must fill in `enemyArmor`'s actual band distribution** — F3's `PEN_RATE=0.08` is calibrated to "band 2–3 armor in 12–20" (pure-swap crossover `A*=1/PEN_RATE=12.5`; AC14/15's equal-SPD pair measures a tie at armor 12, consistent with the identity). If system 4 sets a different distribution, `PEN_RATE` must be recomputed; the armor cap follows system 5's safety table (band 1 ~20), and the true dead zone is armor ≥ 260, far unreachable. **This is the precondition for the full DPS×EHP proof — until systems 4/15 are written, this system's optimum argument is mechanical direction, not final calibration.**
- **VIT dominance is a system-5 defect (2026-11-30 joint finding, D2).** System 5's `EHP = 10·HP·(VIT+50)/50` makes VIT strictly dominated by HP (at base +1 HP = +12 EHP, +1 VIT = +2, 6:1); VIT points in the armor slot are a tax. Target: VIT's marginal EHP within 2× of HP's. **Until system 5 fixes it, this system does not claim "armor-slot shape choice is proven".**
- **The systems-index todo is resolved (2026-11-30):** `systems-index.md` system 3's Depends On column **already includes** `counter-rng`; the old todo is stale and removed.
- **System 5's OQ4 is answered by this system**: can band 1 roll PEN? **Yes/no depends on system 9's rarity drop table.** This system has fixed: `PEN` appears only on epic and above (R4/R6), so if band 1 has no epic, band 1 has no PEN. System 5's OQ4 actually wants "typical PEN value" to calibrate armor caps — this system can provide: band 2–3's typical PEN is epic ≤48%, legendary ≤90%, crossover in F3.
  > **Revision (2026-11-27):** old text misquoted system 5's OQ4 as "can band 1 roll PEN" and, on that basis, said "band 1 armor safety cap is 3" — **both wrong**. System 5's OQ4 text is "PEN affix frequency/typical PEN value", not "can it appear". And band 1's armor safety cap per system 5's Tuning Knobs is **~20** (pool 41, 49%), not 3. The 3's origin is unknown; removed.

## Tuning Knobs

| Knob | Current | Source | Safe range | Higher consequence | Lower consequence |
|---|---|---|---|---|---|
| `SLOT_BUDGET` | 24 | data file | 18–30 | gear dominates the game, allocation and judgment drowned out | gear is irrelevant, Pillar 4 loses its carrier |
| `PEN_RATE` | 80‰ (0.08/point) | data file | **60–100‰** | crossover `A*=1/PEN_RATE` moves earlier, PEN pays back too easily, becomes a general answer | crossover moves out of the safety zone, PEN is always useless |
| `PEN_CAP` | 900‰ (0.90) | constant (inherited from 5) | 800–950‰ | near 1, armor design fails | in high-armor scenes you can only stack POW |
| `K_WEIGHTS` | `[1,4,3,1]` | data file | middle weight ≥ both sides | legendary often rolls good shapes, rare loses meaning | legendary often rolls bad shapes, player feels cheated |
| `PEN_MAX_POINTS` | `[0,0,6,12]` | data file | epic 3–8, legendary 10–16 | PEN stronger at high rarity, situationality weakens | PEN can't reach the high-armor zone, becomes a dead affix |
| `SLOT_POOL_WEAPON` | `[POW,SPD,PEN]` | data file | 3–4 | — | — |
| `SLOT_POOL_ARMOR` | `[RES,VIT,HP,POW]` | data file | 3–5 | — | — |
| `SLOT_POOL_CHARM` | all 5 | data file | must be 5 | — | charm loses its "only all-round" standing |
| `MANUAL_DISMANTLE` | 1 | data file (**system 13 owns**) | — | dismantle yield too high, random loot becomes a resource farm | dismantle meaningless, bag cap only prevents overflow |
| `OVERFLOW_YIELD` | 0.005 (1/200 accumulator) | data file (**system 13 owns**) | 0–0.0049 | absence can farm, Pillar 6 fails | overflow yields nothing, bag becomes pure deletion sooner |

> **Key changes (2026-11-27 revision):**
> - `SLOT_BUDGET` 18 → **24** (all tables recomputed at 24; see §Formulas).
> - `PEN_RATE`/`PEN_CAP` changed to integer permille (see F3), no longer floats.
> - **New `PEN_MAX_POINTS`** (R4's "shallow/deep PEN" finally implemented).
> - `DISMANTLE_VALUES [1,3,8,20]` **removed**, replaced by flat `MANUAL_DISMANTLE`=1 and `OVERFLOW_YIELD`=0.005, owned by system 13 (see F5, consistent with systems-index).

### Knob interactions

1. **`PEN_RATE` is tightly coupled to system 4's `enemyArmor` distribution.** The crossover identity is `A* = 1/PEN_RATE`, independent of `B` and investment. Current `PEN_RATE = 0.08` → crossover **armor 12.5**, relying on "band 1's armor range 8–16 putting it in the middle" (band 0 is wholly below 12.5, so PEN is always a negative asset there). If system 4 lowers armor globally by 30% (`brute` medians become 3.5/8.4/12.6), `PEN_RATE` must be **raised** to about `1/8.4 ≈ 0.119` (keeping the crossover at the new range's midpoint). **The old text's `0.056` is an arithmetic error with the direction reversed** — lowering armor requires a larger `PEN_RATE`, not a smaller one. **Watch the saturation zone**: at very high armor `floor(armor×(1−PEN)) ≥ POW`, PEN's value collapses to zero.

2. **`SLOT_BUDGET` is coupled to system 5's attribute pool.** Budget 24 × 3 slots = 72, which is **144%** of the five-attribute base pool of **50** (counting band-1 level points 19, about 104%). If `SLOT_BUDGET` rises to 30 (total 90 = 180%), system 5's `enemyArmor` safety cap must rise too — otherwise armor weakens relative to gear and `PEN`'s value drops.

3. **`K_WEIGHTS` is coupled to rarity perception.** If players complain "legendary worse than rare", first check whether weights lean too far to k=4. `[1,4,3,1]` makes k=2 44%, matching the "damage-optimal shape". **This assertion is now verified by AC26** (previously uncovered).

4. **`PEN_MAX_POINTS`, `PEN_RATE`, `PEN_CAP` together set the PEN ceiling.** Legendary 12 points × 0.08 = 0.96 → clamp 0.90; if `PEN_RATE` drops to 0.06, 12 points is only 0.72, and `PEN_MAX_POINTS` must rise to reach 0.90. Tune all three together.

> **No "affix value random jitter".** The same `(baseId, rarity, ilvl, affixSeed)` gives deterministic integer points. Reason: jitter makes "how many points is this item" incomparable, and the player's core judgment is shape comparison. The concept's "affixes are shape, not size" requires readable shapes; jitter breaks readability.

> **⚠️ External data pending (2026-11-30 revision).** Every knob marked `data file` here **does not yet exist in any data file** — `data/config.json` has only `seed/volume/speed`. Per `data-files.md`'s "no orphaned data entries" rule, they should not be pre-written before code references them. **The first affix code story must** add these keys to `data/config.json`. **Scalars use `{value,min,max,step}`; arrays use `{value:[…]}` (no min/step)** — the old "each value shaped `{value,min,max,step}`" cannot represent arrays:
> - Scalars: `slot_budget`=24, `pen_rate_permille`=80, `overflow_yield`=0.005
> - Arrays: `k_weights`=[1,4,3,1], `pen_max_points`=[0,0,6,12]
> - Pools (string arrays): `slot_pool_weapon`=["POW","SPD","PEN"], `slot_pool_armor`=["RES","VIT","HP","POW"], `slot_pool_charm`=["POW","SPD","RES","VIT","HP"]
>
> Until then, the Source column reads "**should come from a data file**". `PEN_CAP` is a `constant` inherited from system 5; it does not go in this file. The existing `seed: 1` is a bare number, inconsistent with the new shape; **on migration** make it `{value:1}` or treat it as legacy, decided by the implementation story.

## Visual/Audio Requirements

**This system produces data, not visuals.** But it determines **how loot looks on the ground**, because rarity is the only saturated self-luminous pigment in the world (art-bible §1).

| Visible | Owner | This system's responsibility |
|---|---|---|
| Ground light pool (radius/column/particles) | art-bible §1 + system 23 | provide `rarity` (one physical parameter set per tier) |
| Panel frame (flat/single-bevel/double-bevel/crowned) | art-bible §2 + system 25 | provide `rarity` |
| Affix text and values | system 25 | provide `deriveAffixes` output |
| Comparison-column alignment | art-bible §2 state 6 | provide a **comparable quantity** (points, not percent) |

**Two parallel rule sets already fixed by the art bible** (this system must satisfy both):
- **Ground uses physical channel**: common/rare/epic/legendary = light radius **9/12/15/18** px, column height **0/6/12/18** px, particles **2/3/5/7** (§1)
- **Panel uses geometric channel**: flat / single bevel / double bevel / crowned (§2)
- **Colour never as text colour** (§4.2) — rarity colour only for frame and glow

> **Revision (2026-11-27):** the old text miscopied the art-bible §1 values — writing "column height 3/6/12/18, particles 0/3/5/7", actually **column height 0/6/12/18, particles 2/3/5/7**. Common was wrongly given a 3px column and 0 particles; the art-bible's common is the "9/0/2 minimum physical tier" (column height 0 = ground pool only, particles 2), which is common's "ground-only" identity in the dark; miscopying would render common as a pillar.

> **PEN needs a non-colour, non-bevel marker (2026-11-30 revision, concrete glyph added).**
> - art-bible §1 explicitly mandates ground and panel are "parallel, not shared", and §4.6 makes **bevel count (single/double)** the colourblind backup channel for rare vs epic. So the PEN marker **must never reuse bevel language**.
> - **Rule (choose one, `/ux-design` finalizes, must not leave blank):** (i) **unit-gutter approach (recommended)** — every row has a fixed-width **unit gutter**; point rows leave it blank, the PEN row writes `%`; `%` is a natural non-colour non-bevel marker, needs no extra glyph, and keeps values right-aligned without shifting. (ii) **glyph approach** — an independent right-angle glyph (art-bible §7.1, not in the `✕/✓/!` set), 1px stroke, fixed size, from the closed palette; must reserve a placeholder on every slot's **locked grey row**. (iii) both.
> - Either way, **the value column must be monospaced and right-aligned** (`tabular-nums`), with PEN's `%` in its own unit sub-column, so `90%` and `14` don't break the column's y-axis alignment (the old text gave only a "candidate symbol" with no width or alignment).
> - **Introduce no new hue** (art-bible palette is closed). The marker carries "this row is PEN" by shape/position/unit only. **(i) and (ii) are mutually exclusive candidates, so `%` and a glyph don't both express the same thing.**

**📌 Asset Spec** — Visual/Audio requirements defined. After the art bible is approved, run `/asset-spec system:item-and-affix-model` to produce per-base-item visual descriptions and generation prompts.

## Game Feel

**This system has no feel.** It responds to no input, plays no animation. Feel belongs to 9 (loot pickup) and 25 (panel swaps).

The only "feel" belonging to this system is **legibility**:

> **The player must be able to read an item's shape from the panel within ~1 second.** ("1 second" is a design target, **not** the art-bible's ≤9-element counting discipline — that applies only to the **world layer** (art-bible §6.3.1: 1 lantern + 1 light-pool chain + ≤3 bodies + ≤4 drops). A single panel card already has 5 rows × (marker+label+value) ≈ 15 cells, two ≈ 30 — far over 9; citing ≤9 here is a category error, removed. Panel legibility rests on **fixed grid + alignment**, not element count.)
>
> Criterion: compare **within the same slot**, e.g. **two weapons** `{POW:24}` (k=1, pure attack) and `{POW:12, PEN:12}` (k=2, wall-break; PEN 12 ≤ legendary cap, sums 24), both spending 24 points, but the first is high damage and the second is PEN. The player should see **at a glance** "this is attack" or "this is wall-breaking", without reading each number. The weapon is the **only** slot that can roll both attack and PEN (R7), so the attack-vs-wall-break contrast can only be done on the weapon slot.
>
> **Revision (2026-11-30, two fixes):** the old criterion `{PEN:12, VIT:6}` was called "two charms" — **it is illegal in every slot** (charm has no PEN; weapon has no VIT) and sums to only 18 points, violating R5. The first version (`{POW:14,SPD:4}` vs `{RES:10,VIT:8}`), though legal, tested "different slot". Now unified to **same weapon slot, each full 24 points**.

Two design constraints follow, and **they must both hold, so the affix area uses "fixed grid + fill" rather than a "compressed list"**:

1. **Affix rows in fixed attribute order** (POW → SPD → RES → VIT → HP → PEN), not by point size. Each slot uses its pool's **fixed sub-grid**: **weapon 3 rows (POW/SPD/PEN), armor 4 (POW/RES/VIT/HP), charm 5 (POW/SPD/RES/VIT/HP)**. **Charm and armor have no PEN row** (R7: PEN is weapon-only) — the old "charm 5 rows + PEN" contradicted this, removed. In-pool but unrolled attributes **leave an empty row** (PEN blocked by the rarity gate shows as a **locked grey row** on a rare weapon). This puts the same attribute of two **same-slot** items on the **same y-axis**.
2. **k is "filled-row count"**: 1/2/3/4 rows have numbers. Counting **filled** rows tells the player how many attributes this item rolled.
   > **Revision (2026-11-30) — resolving a real contradiction and fixing a wording error:** fixed grid makes k = filled-row count and alignment = fixed grid, no longer in conflict. But the old next sentence "**k represents only shape**" is wrong: k is **arity**, not shape — k=2 covers `{POW,SPD}` attack, `{RES,VIT}` defence, `{POW,HP}`, etc. **Shape = which rows are filled + their values**; the row count only gives "how many attributes". One weapon special case: its pool has only 3 attributes and PEN is one, so "weapon k=3 ⟺ has PEN" is a real wall-break signature — but **weapon only**, not generalizable to armor/charm.
3. **Rarity has a qualitative signal on the grid: locked rows.** A rare weapon's PEN row shows as a **grey locked row** (no PEN in that rarity's pool); a legendary shows it as fillable. This makes "legendary unlocks shape, not a bigger number" visible **without reading numbers** — exactly anti-fantasy — with no extra cells (the rows already exist).

## UI Requirements

**This system produces no screen, but produces all the contents of the loadout panel.** Display lives in Stage B's 25 `vue-panels`:

- Per item: rarity frame + fixed-grid affix rows (fixed in-pool rows, unrolled blank; PEN blocked by the rarity gate shows as a locked grey row) + **total points**
- **Total points**: **every card shows 24 in a fixed place**, but it is a **panel-level one-time note**, not a per-card comparison signal — R5 guarantees every item is exactly 24, so repeating 24 on each card is just wallpaper. Approach: the panel header states "each item's budget: 24 points" once; **only PEN cards** additionally label "24 points (PEN 12 → 90%)", because PEN displays as a clamped percentage so the rows no longer sum to 24 and need explaining. Non-PEN cards' visible rows already sum to 24, so no repeated field. Total points = `Σ split` (pre-conversion), see AC5.
- Comparison column: two **same-slot** items' same affix on the same y-axis (art-bible §2 state 6); PEN's delta uses a separate unit sub-column (`%`), missing rows show `—` not `0`.
- PEN-row zero-yield hint (against unarmored targets) — see the data-path note below.

**Stage A needs only a text dump**: `baseId/rarity/point allocation`.

> **⚠️ Unresolved data path (2026-11-27 review finding, third option added 2026-11-30):** the "PEN zero-yield hint" needs `enemyArmor`, but the loadout panel (system 25) **declares no dependency on system 4 (floor definitions) or 6 (combat resolution)**, the only systems holding `enemyArmor`. So this hint **cannot currently be computed**.
>
> Resolution direction (to be settled in the UX stage): (a) key the hint to "the Boss that produced the last failure diagnosis" (state 6 is entered from state 4/5) and add system 25's dependency on system 4; or (b) the panel shows shape only and PEN's value is judged at encounter; **or (c) cheapest and needs no `enemyArmor` — a static rule sentence in the panel: "PEN only helps armored targets: `damage = max(1, POW − armor×(1−PEN))`"**. Zero yield at armor 0 is a **rule**, not a per-target computation, so (c) needs no target data and is the recommended default. **The "hits-to-kill changes after a swap" headline feedback** (concept line 103) genuinely needs system 6 — that is a **separate** gap and should be split from this hint in OQ7.
>
> The old text cited art-bible §2 state 6's "no lantern, no live target" — **"no live target" does not exist in the art bible** (that section only says "the world recedes to a static background"), and the panel is a UI layer, so a static rule sentence violates nothing in state 6; the misquote is removed.
>
> **📌 UX Flag — Item & Affix Model**: this system has UI needs (loadout panel item cards, comparison column, PEN hint data path). In Pre-Production run `/ux-design` to produce `design/ux/equipment-panel.md`.

## Cross-References

| Site | Reference | What is cited |
|---|---|---|
| §Overview constant budget | `game-concept.md` line 179 Pillar 4 item 1 | "each slot has a fixed attribute budget, affixes randomly allocated within it" |
| §Overview thesis | this file §Player Fantasy + §Formulas F3 | "the optimum moves with the target" — **the concept doc lacks this argument; this file supplies it** |
| R1 storage shape | `game-concept.md` line 389 | `{baseId, rarity, ilvl, affixSeed}` verbatim |
| R3/R4 rarity model | `game-concept.md` line 179 | "legendary is a different shape, not uniformly bigger" |
| F3 penetration conversion | `design/gdd/attributes-and-derived-stats.md` F1 | `damage = max(1, POW − armor×(1−PEN))` |
| F3 `PEN_CAP` | `design/gdd/attributes-and-derived-stats.md` R4 | PEN additive cap 0.90 |
| F3 crossover calibration | `design/gdd/attributes-and-derived-stats.md` Tuning Knobs | `enemyArmor` safety cap table (band 1 ~20, not 3) |
| R10 five obligations | `design/gdd/attributes-and-derived-stats.md` §Dependencies | the contract system 3 must fulfil |
| R8 / F5 dismantle pricing | `systems-index.md` line 134 | "manual 1.0/item, overflow 0.005/item, purchase 120" — **flat, not a rarity ladder** |
| §Visual light-pool params | `design/art/art-bible.md` §1 | radius 9/12/15/18 px, column **0/6/12/18**, particles **2/3/5/7** |
| §Visual panel frame | `design/art/art-bible.md` §2 state 6 | flat/single/double/crowned (**parallel, not shared with ground**) |
| §Visual colour ban | `design/art/art-bible.md` §4.2 | colour never as text colour |
| §Visual PEN marker | `design/art/art-bible.md` §7.1 + §4.6 | right-angle glyph, not in `✕/✓/!` set, fixed gutter, no bevel |
| F6 ilvl stored-not-used | `game-concept.md` line 669 | "ilvl must unlock new affix pools by band" |
| §Game Feel ~1s readable | `design/art/art-bible.md` §2 state 6 + §1 counting discipline | comparison alignment; ≤9 elements per screen countable in 1s |

> **Concept doc checked (2026-11-30):** `game-concept.md` line 124 now says "gear unlocks affix **options** with rarity (shape, not bigger points)" — consistent with R3; the old todo "correct line 124" is resolved.

## Acceptance Criteria

### Storage and derivation (R1, R2, R9)

1. **GIVEN** an item `{baseId:'weapon.01', rarity:'rare', ilvl:1, affixSeed:8841}`, **WHEN** `deriveAffixes` is called twice, **THEN** both results are bit-identical. (Logic, `tests/unit/item-and-affix-model/`)
2. **GIVEN** the above item, **WHEN** it goes through a `structuredClone` round-trip and is derived again, **THEN** the result is bit-identical to before the round-trip.
3. **GIVEN** an item, **WHEN** its storage object is inspected, **THEN** it has **four required fields** (`baseId`/`rarity`/`ilvl`/`affixSeed`) and **one optional field `spec`**, and **no affix array**. **AND** an item with no specified shape has `spec` `undefined` or `null`; **AND** an item carrying `spec` still has **no** affix array — `spec` stores allocation intent, not derived values.
4. **GIVEN** `affixSeed` is `-1`, `1.5`, `2**32`, `2**53`, `1e21`, `NaN`, `Infinity`, or **`-0`**, **WHEN** constructing the item, **THEN** it throws `RangeError`, no default produced (`-0` must be rejected by `isUint32`'s `!Object.is(x,-0)`; the bare `0 ≤ x` lets it through); **AND** `rarity` or `baseId` not in table makes `deriveAffixes` return `null` (two different error contracts, asserted separately). (Logic)

### Budget invariance (R3, R5)

5. **GIVEN** the fixed sweep `affixSeed ∈ [0, 4095]` × `{weapon,armor,charm}` × `{common,rare,epic,legendary}`, **WHEN** derived, **THEN** **allocated points (`Σ split`, pre-conversion) are exactly 24**; **AND** if the shape includes PEN, `PEN_permille == min(900, penPoints × 80)` is a **separate independent assertion**. **Must not** back-infer points from converted PEN (`900/80=11.25`, non-integer). [`split` is not in the public output: the implementation needs `deriveAffixesDebug` or a `randomComposition` unit test, see AC7.]
6. **GIVEN** a legendary rolling k=2, **WHEN** compared to a rare rolling the same `{POW:14,SPD:10}`, **THEN** the two derived results are **bit-identical** — no legendary power creep. (Needs a fixed seed pair; see AC25.)
7. **GIVEN** any item, **WHEN** derived, **THEN** no attribute has 0 points (`split` each ≥1). **AND** directly unit-test `randomComposition`: for every output with `B=24, k∈1..4`, each part ≥1 and sum is 24.
   > **New: the distribution must be uniform, not merely legal.** Only asserting "each ≥1, sum = 24" cannot distinguish uniform from cut-point (cut-point also passes). Add: **over fixed seeds `[0,9999]` at k=2, the 23 compositions each appear ~10000/23 ≈ 435 times (χ² passes at α=0.01), and `{23,1}` and `{12,12}` counts are within 2× of each other** — the premise of "shape is a choice", previously untested.

### Rarity caps (R4)

8. **GIVEN** a common item (`k_max=1`), **WHEN** exhaustively derived over a fixed seed set `affixSeed ∈ [0, 4095]`, **THEN** every result has **exactly 1 attribute key**. (Do not use random seeds — violates the determinism rule.)
9. **GIVEN** a legendary weapon (pool of only 3 attributes), **WHEN** exhaustively over the fixed seed set `[0,4095]`, **THEN** **never** 4 attribute keys; **AND** to observe the `k_eff = min(k_roll, |pool|)` clamp, unit-test the exported picker (the public API does not return `k_roll`).
10. **GIVEN** a legendary charm (pool 5, k_max=4), **WHEN** exhaustively over the fixed seed set, **THEN** (a) a seed **exists** with exactly 4 keys; (b) **no** seed has 5 keys.

### Penetration (R6, F3)

11. **GIVEN** a common or rare item, **WHEN** exhaustively over the fixed seed set, **THEN** **never** a `PEN` key (pool filter, not probability).
12. **GIVEN** a PEN item, **WHEN** compared to a same-rarity, same-budget, non-PEN item **with the other attributes also equal**, **THEN** its flat attribute points are **necessarily fewer** (PEN eats budget). E.g. legendary weapon `{POW:12,SPD:8,PEN:4}` (flat 20, total 24) < `{POW:14,SPD:10}` (flat 24, total 24). **Both must total 24** (R5); the old `{POW:10,SPD:4,PEN:4}` totals only 18, corrected.
13. **GIVEN** legendary `points_to_PEN = 12`, **WHEN** derived, **THEN** `PEN_permille == 900` (`12×80=960 → clamp 900`), not 960. (Epic `points_to_PEN` cap is 6, impossible to reach 900.)
14. **GIVEN** the fixture pair — legendary `{POW:10,SPD:10,PEN:4}` (32% PEN) vs rare `{POW:14,SPD:10}`, both 24 points, **fixture `enemyHp=520`, base `POW 12/SPD 10`, armor 0** — **WHEN** comparing TTK, **THEN** rare is faster: **10,000 vs 12,000 ms** (PEN is a liability when there is no armor to cut). [Integration, depends on system 5 F1/F2 + system 4 armor target]
15. **GIVEN** the same two, **WHEN** comparing at `enemyArmor = 20`, **THEN** legendary is faster: **29,000 vs 43,500 ms** (PEN pays back). At `enemyArmor = 12` the two tie (19,000 ms), matching the pure-swap identity `A*=1/PEN_RATE=12.5`. [Integration, same as above]

### Slot pools (R7)

16. **GIVEN** a weapon, **WHEN** exhaustively over the fixed seed set, **THEN** attribute keys are only a subset of `POW`/`SPD`/`PEN` (common/rare exclude PEN).
17. **GIVEN** an armor, **WHEN** exhaustively over the fixed seed set, **THEN** attribute keys are only a subset of `RES`/`VIT`/`HP`/`POW`, and **never PEN**.
18. **GIVEN** a charm, **WHEN** exhaustively over the fixed seed set, **THEN** every key ∈ `{POW,SPD,RES,VIT,HP}`; **AND** sizes 1–4 all appear, **size 5 never appears** (`k_max=4`), and **no PEN**. (Old "any subset" literally included the impossible size-5; corrected.)

### Dismantle (R8)

19. **GIVEN** `manualDismantleValue(provenance)`, **WHEN** called with `'thisSession'` and `'carriedOver'`, **THEN** returns 1 and 0.005; **AND** the function **accepts no item/rarity/shape argument** (type-level assertion: flat static pricing ignores shape, R8). Replaces the old "two different shapes return the same value" — meaningless for a nullary function.
20. **GIVEN** overflow count `n` and accumulator `acc`, **WHEN** computing `overflowYield(acc, n)`, **THEN** 1 essence per 200 items, remainder returned to the caller to write back; `overflowYield(0, 2050)` → `{essence:10, remainder:50}`; `overflowYield(0,199)` → `{0,199}`; `overflowYield(0,200)` → `{1,0}`; **AND** two `n=30` at `acc=150`: first `{0,180}`, second `{1,10}`, total **1** (not 2 — proving single-writer, no double credit). And **manual 1.0 ≠ overflow 0.005**, deliberately different prices.

### Contract with system 5

21. **GIVEN** any derived `PEN_permille`, **THEN** it ∈ `[0, 900]`; **AND** system 5's F1 again clamps `clamp(PEN,0,0.90)`, so `damage = max(1, POW − floor(enemyArmor×(1−clamp(PEN,0,0.90))))`. [Integration, depends on system 5]
22. **GIVEN** any derived attribute points, **WHEN** passed into system 5's F5 composition, **THEN** final attributes ≥ 1 (no 0 or negative). [Integration, depends on system 5]

### Contract with system 9

23. **GIVEN** `makeItem(baseId, rarity, ilvl, affixSeed, spec?)` is a **pure assembly function** (validates and returns the fields; does no loot probability, calls no RNG), **WHEN** asserting its signature has only these data parameters, **THEN** it cannot reach the counter-RNG. **Ownership**: `makeItem` is **provided by system 3**, called by system 9 (see §States); the old AC23's "inject a counter-RNG stub into makeItem" is impossible on a pure-parameter signature; corrected. If you need to test "9 does not generate seed for 3", that is **system 9's AC**. **AND** omitting `spec` yields a result **bit-identical** to the pre-2026-12-07 four-field version (migration safety).
24. **GIVEN** the fixed fixture pair `(weapon.01, weapon.02)`, **both rarity='rare', ilvl=1, affixSeed=8841 identical**, **WHEN** derived, **THEN** the two shapes differ (`baseId` is in the hash). **This is a deterministic fixture, not a universal claim "any two baseIds must give different shapes"** — two distinct hashes can map to the same shape; that is probability, not entailment.

### Derivation determinism (F4 — new)

25. **Golden vector**: **GIVEN** an **explicitly enumerated** set of `(baseId, rarity, ilvl, affixSeed)` tuples (≥8, covering four rarities, three slots, with and without PEN), **WHEN** `deriveAffixes` is called, **THEN** output is **bit-identical to the locked values**. **The locked values must come from an independent F4-spec recompute, not "copy the first run's output"** — a first-run-frozen vector only catches future drift, not a first implementation that diverges from the spec; so at least 1 tuple must be a hand-derivable pure POW/SPD shape (where chooseK order and sliced weights make the shape analytically determined), to check "spec vs implementation". The rest may be frozen from the first run as a regression lock.
26. **`K_WEIGHTS` distribution**: (a) **GIVEN** `K_WEIGHTS=[1,4,3,1]` sliced to `k_max`, **WHEN** unit-testing `weightedPick`, **THEN** k=2's weight share per rarity is **rare 4/5=80%, epic 4/8=50%, legendary 4/9≈44%** (not a global 4/9 — the old "4/9 when k_max≥2" is wrong for rare/epic); (b) **GIVEN** the fixed seed set `[0, 9999]`, **a fixed legendary charm** (pool 5, k_eff=k_roll), **WHEN** counting the k distribution, **THEN** k=2 share is within 44% ± 3%, cross-checked against step (a)'s three-tier ratios.

### Reading and display (Game Feel / UI — new)

27. **GIVEN** **the same two weapons** `{POW:24}` (k=1) and `{POW:12,PEN:12}` (k=2, total 24), **WHEN** shown side by side, **THEN** the same attribute in the fixed grid is on the same y-axis; **AND** k = filled-row count (1 row vs 2 rows); **AND** both cards show "24 points" in a fixed place; **AND** the PEN card's `%` uses its own unit sub-column and its value is right-aligned without shifting. [UI, depends on system 25. **Evidence**: a screenshot of both cards side by side must be saved to `production/qa/evidence/`; a UI story gates on a retained screenshot, not a code assertion.]

### Versioning and ilvl (F4b / F6 — new)

28. **GIVEN** an equipped + a bagged item written under algorithm vN, **WHEN** the algorithm/table is bumped to vN+1 and `load` runs, **THEN** all items are **recomputed** under the new rules (no mixed old/new state), and the return summary (system 21) registers "K items recomputed". [Integration, depends on systems 1/8/21; this is where state-envelope's "no silent data error" lands.]
29. **GIVEN** two items with the same `affixSeed`, `ilvl` 1 and 15 respectively, otherwise identical, **WHEN** derived, **THEN** the shapes **differ** (`ilvl` is in the hash) **but total points are the same (both 24)** — F6's "ilvl stored, only perturbs shape, not power" must be asserted, or system 29 may wrongly assume MVP already implements the ilvl power axis.

### Integration prerequisites

> AC14/15/21/22/23/27/28 depend on systems not yet written (5 designed but no code; 4/6/9/25/1/8/21 Not Started). They **cannot run now** and must be executed as integration tests after those land. System 3's pure-function ACs (1–13, 16–20, 24–26, 29) can run independently in `tests/unit/item-and-affix-model/`.

### Known risks not yet passing (honest record)

- **AC 14/15's crossover is a derived value under a precondition, not a measured theorem.** The pure-swap identity `A*=1/PEN_RATE=12.5` holds only when the other attributes are equal; AC14/15's fixture has **equal SPD (10 vs 10)**, so it *is* a pure swap — measured tie at **armor 12** (19,000 = 19,000 ms), PEN clearly winning at armor 20 (29,000 vs 43,500 ms), consistent with the identity. The pair that deviates is **AC12**'s (SPD 8 vs 10, measured crossover ~armor 10). **The full DPS×EHP win-margin proof is blocked on systems 4/15.**
- **`K_WEIGHTS=[1,4,3,1]` is unverified by playtest.** It assumes the player prefers the "damage-optimal shape" (k=2). If playtest shows players prefer k=4, raise the k=4 weight or change the UI education. (Now locked by AC26 but still pending playtest calibration.)
- **Unequal slot-pool sizes (3/4/5) make charm naturally more "interesting".** This may be good, or bad (players only swap charms). Stage A playtest should observe per-slot swap frequency.
- **The pure-survival optimum is k=1, not k=4** (the old assertion was reversed; corrected). This means when "stacking survival", lower rarity is actually better — **if the player only wants survival, legendary isn't worth wearing**. Whether intended or a problem, observe in Stage A.
- **Armor-slot shape choice rests on VIT dominance, a system-5 defect (2026-11-30, D2).** With `EHP=10·HP·(VIT+50)/50`, +1 HP = +12 EHP vs +1 VIT = +2 (6:1), so VIT in the armor slot is a tax and the armor slot has no real shape choice. **Escalated to system 5, not blockable here**; until system 5 fixes VIT, do not claim "armor-slot shape is proven" — the load-bearing proof in this GDD is the **weapon slot** (PEN vs POW) and the **max-per-k EHP bound**. [joint game-designer + systems-designer finding]
- **The D1 legendary-EV reversal is documented, not fixed.** For the damage-optimal shape (k=2), legendary (44%) is *worse* than rare (80%) at rolling it — rarity widens options, it does not raise the odds of any one optimal shape. This is consistent with the anti-fantasy but collides with a player's "higher rarity = better for me" instinct; watch it in Stage A, no rule change proposed.

## Open Questions

| # | Question | Owner | Target resolution |
|---|---|---|---|
| OQ1 | **Does band 1 drop epic?** If so, band 1 has PEN. But note: band 1's armor safety cap per system 5 is **~20** (not the old mis-written 3), so if band 1 armor is low, PEN's value is indeed limited. **Suggest band 1 drops only common/rare.** | system 9 / 11 | system 9 GDD |
| OQ2 | **How does ilvl unlock affix pools in Alpha?** MVP's three bands are already differentiated by rarity. Alpha with 100 floors needs `ilvl` as a second growth axis. Candidates: layer new attributes by ilvl, or deepen the existing pool. **Deepening points breaks the constant budget (R3), so must take the "unlock new affixes/attributes" path.** And once ilvl participates in derivation it must follow F4b versioning. | system 29 | Alpha design phase |
| OQ3 | **Do all three slots share one `B`?** Currently shared (24/24/24). If gear dominance needs finer control, weapon `B` could be higher. But that makes "swap weapon" more important, weakening inter-slot balance. **If changed, the whole §Formulas table set must be recomputed.** | this system | Stage A balance phase |
| OQ4 | **Can durability (27) and crafting (28) be implemented without changing this system?** Durability needs a mutable "current durability" field. ~~But R1 mandates only four fields.~~ **Partially resolved (2026-12-07)**: R1 now includes an optional fifth field `spec` (written by system 13), so that breaking change **has already happened**. Durability and crafting may now be added the same way — but each must use a **distinct field name**, and must not widen `deriveAffixes`'s input domain again (every widening costs a migration). | system 27/28 | Alpha design phase |
| OQ5 | **`randomComposition` distribution** — **resolved 2026-11-30**: uniform over compositions (not cut-points), see F4a; `|S|>0` assert added. Kept to record the decision. | this system | resolved |
| OQ6 | **When does the player first see an item's shape?** If ground loot shows derived stats directly, there's no reveal beat (Discovery threatened); if it shows only a glow, pickup is the reveal, and that should be stated. | this system + system 25 | Pre-Production UX |
| OQ7 | **Data path for the PEN zero-yield hint / hits-to-kill feedback.** **Split 2026-11-30:** (a) the PEN hint needs only a **static rule sentence**, not `enemyArmor`, so option (c) in §UI removes the data dependency entirely and is the recommended default; (b) the "hits-to-kill changes after a swap" headline (concept line 103) genuinely needs system 6 and remains open. | system 25 + system 6 | /ux-design |
