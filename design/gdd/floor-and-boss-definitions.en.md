# Floor & Boss Definitions

> **English companion** to `floor-and-boss-definitions.md` (the canonical Chinese GDD).
> Both files are kept in sync; the Chinese file is the source of record. Translated 2026-11-30; revised in step with the Chinese file on 2026-12-01.
>
> **Status**: Designed (header normalised 2026-12-21)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-01
> **Last Verified**: 2026-12-01
> **Implements Pillar**: Pillar 5「Bosses are the exam; they test your build」(primary) + Pillar 4 condition 2「the two boss checks must be mutually inverse」+ Pillar 6「you can't grind your way to the answer」(`level_cap` lives here)
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-11-30 — (1) Pillar 4's "both sides are right" has no mechanism on non-wall floors: `hpOnly` fails all three walls, so "stack one thing" is globally punished and the only correct shape is `hybrid`. Fixing it needs balance work (`BOSS_HEAL`/`ARMOR_MAX`) owned by system 15 and Stage A, not solvable inside this GDD. (2) Pillar 6 rests on a single uncalibrated number, `levelCap` (OQ2); the fix is Stage A's debug-time-skip measurement.
> **Design Review 2026-11-30 — MAJOR REVISION NEEDED (19 blocking)**: all 19 were revised on 2026-12-01; see §Open Questions and the review log. **Key changes**: Boss 5 moved from `penetration` to `endurance` (concept Pillar 4 condition 2 rewritten in step); F6 became integer-millisecond + net TTK + piecewise corrosion; F1/F4 gained a `family` parameter and all 15 data rows are filled; `band` is unified as 0-based `bandIndex`; `1/8.4 ≈ 0.056` corrected to `0.119`. Of the CD's two CONCERNS, (1) is resolved by the `endurance` axis (the sweep proves the three feasible regions pairwise disjoint); (2) still awaits OQ2.

## Summary

`floor-and-boss-definitions` is **two read-only data tables**: `FloorDefinition` (15 rows, one per floor) and `BossDef` (3 rows, one per wall). It has no upstream, no write path, no randomness and no clock — it is a catalogue of rules, not a piece of gameplay code.

It is the sole owner of the table that systems 3 and 5 named as blocking them: the enemy-armour distribution by band (which decides whether system 3's penetration crossover really lands in a situational range), `incomingPEN` (which turns "the boss's penetration went through your armor" from a sentence into a real mechanic), the distribution of stun-capable enemies (so RES is not a dead stat from floor 1), and `levelCap = 20 + 10 × bandIndex` (one of Pillar 6's two landing points; `lootBand` is the other). It also owns the three walls' axes: Boss 5 tests **endurance** (hold on), Boss 10 tests **sustain** (out-pace the regen), Boss 15 **tests both**.

**It is only read, never written.** Zero upstream; seven downstreams (6, 7, 10, 15, 16, 23, 24), none of them written yet — so every cross-system contract in this GDD is **provisional**, and §Dependencies lists each debt.

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None` (zero upstream)

## Overview

System 4 is **two layers of data tables**, not a piece of gameplay code: one `FloorDefinition` row per floor, one `BossDef` row per wall. It answers three questions — what this floor looks like (monster families, corridor/room ratio, light-pool layout), how tough the floor's monsters are (`armor / hp / damage / periodMs / incomingPEN / stunMsBase`), and what axis the wall at its end tests (`axis`, `healPerSec`, `resolveTimeoutSec`, `checks`).

It has no upstream. Its entire input is the scope decision "this game has 15 floors, three bands, three walls"; its entire output is **constants other systems read**: system 6 reads the monsters' `armor/hp/damage/periodMs`, system 15 reads the whole `BossDef` row, system 16 reads `bandIndex`, `BOSS_FLOORS` and `FLOOR_COUNT` (**not `levelCap`** — system 16 does not read level; the boss is the gate and `levelCap` is taxed entirely by system 7), system 10 reads the families and encounter weights, 23/24 read the light-pool layout. **It computes nothing** — no randomness, no clock, no combat. It is a catalogue of rules.

It exists to prevent a counter-example: if floors and bosses were code rather than data, "changing the shape makes it pass" could not be measured in Stage A — every wall would grow into whatever shape was handiest to whoever wrote it. Making them data rows is what lets Pillar 5's walls be **constructed from a formula** rather than tuned by feel. Players never see the table; they see the solid thick block pressing in on floor 2 and the ring-shaped thing regenerating on floor 15 — **the table is ours, the pixels belong to 23/24.**

**It explicitly does not own**: where monsters are and when they spawn (→ 10's encounter scheduling), what each band's hazard rule actually does (→ 10; this system only declares **which floors carry which hazard**), drop probability (→ 9), affix-pool contents (→ 3; this system only references by band), how levels accrue (→ 7; this system only enforces the cap), or how combat resolves (→ 6).

## Player Fantasy

**The moment the player should have: the camera narrows, the wall presses in, and before the diagnosis screen has written a single line, you already know whether it is testing your endurance or your sustain.**

The anchor is Pillar 5 verbatim: 「**A boss is a check of the build you last submitted. The auto-party fights with that build; if it loses, the build is the wrong answer — not the party playing badly.**」 If the player has to read text to learn what is being tested, the silhouette is decoration, and decoration cannot state the question first. Art-bible principle two writes this as an art rule (solid thick block = the defensive type; tall soft ring = the sustain type); **this system is the data-side counterpart of that art rule** — `BossDef.axis` must exist before the silhouette has anything to express.

**What this fantasy demands of the design (three of these lie outside this system and must be written down, or the fantasy fails):**

1. **The wall must really be built along the axis it claims.** If the silhouette says "I test endurance" and the player actually dies to "not enough output", the silhouette lies — worse than no silhouette, because the player re-gears on that belief and loses twice. This system makes `axis` and `checks` agree in the data (§Core Rules R6–R7); system 15 makes the calculation actually resolve along it.
2. **The three walls must be pairwise mutually inverse, and each "right" shape must be different.** Pillar 4 condition 2 requires "the same build cannot win two". **Gear shape is half the answer** (system 3); **the wall is the other half**: the endurance wall's right answer is "health plus minimum output", the sustain wall's is "high output", the dual wall's is both. **This system makes the three feasible regions pairwise disjoint (F6's sweep); system 15 runs the check.**
3. **The diagnosis screen can name the failed axis.** Pillar 4 condition 4's line 「the boss's penetration went through your defence」 only holds if `incomingPEN` really shaves off a distinguishable amount of mitigation. **That is system 5's hard request of this system** — see §Dependencies.

**Anti-fantasy:** the player **should not** realise "the floors are a table". If they start hunting for "how much armour does the floor-15 monster have", it means the within-band variation was not compressed into chapters and reads as 15 separate levels — the symptom of §Formulas F4 (within-band convergence) failing.

**This system owns the data, not the pixels.** Silhouette topology, the light-array failure, the narrowing camera all belong to systems 23 (lantern rendering), 24 (isometric scene) and the art bible. This system supplies `axis` as a **three-value enum** (`endurance` / `sustain` / `dual`) so 23/24 can pick a topology without ambiguity. **If 23/24 need a fourth silhouette, §R7's axis set changes first — art is never allowed to invent a wall that the data's `axis` cannot see.**

## Detailed Design

### Core Rules

**R1 — Two tables, not a piece of code.**
One `FloorDefinition` row per floor, one `BossDef` row per wall. Both are pure JSON data. Pillar 5's walls must be **constructible from a formula**; once floors and bosses are code, "changing the shape makes it pass" can only be tuned by feel, and a feel-tuned wall is unmeasurable.

**R2 — The `FloorDefinition` field set.**
```
{ floor, bandIndex, monsterFamilies[], encounterWeights, rooms, corridorRoomPermille,
  poolLayout, hazard, levelCap, lootBand, bossId, enemies[] }
```
`enemies[]` holds `EnemyRow`s (R3); `bandIndex` is **derived** (`floor((floor−1)/5)`) and carried in the row only for readability — the loader recomputes it and rejects a mismatch. The rest are layout and indices. **The concept's `FloorDefinition` mixed layout and numbers in one row** (`{rooms, poolPositions, monsterFamilies, bossId, lootTable, levelCap}`); this system separates them: layout is read by systems 10 and 24, numbers by system 6, and the two change at different rates (numbers move every balance pass, layout almost never). Mixed into one table, every number change would touch render structure.

**R3 — `EnemyRow` is plain integers; enemies do not carry the five attributes.**
```
{ enemyId, family, slot, armor, hp, damage, periodMs, incomingPEN, stunMsBase }
```
`enemyId`, `family` (`brute`/`stalker`/`swarm`) and `slot` (`front`/`flank`/`rear`) are strings; **the other six are integers**. `family` decides armour and stat scaling (F1, F4); `slot` is the index into `ENEMY_PEN_PROFILE` and `STUN_PROFILE` (F2, F3). **Enemies and bosses never hold `POW/SPD/RES/VIT/HP`.** This is system 5's consumption contract, and the reason must be restated here: Pillar 5 requires the wall to be **constructive** — if the boss had attributes too, tuning the boss's attributes would let the player pass, and "submit the unchanged build, fail 5/5" would become a probability rather than a construction. **Attributes are the player's language; numbers are the enemy's. They do not interoperate.**

`incomingPEN` is an **integer per-mille** (`0–900`), the same unit and same reason as system 3's `PEN_permille`: float addition breaks bit-exact offline replay (C-3). `stunMsBase` is integer milliseconds.

**R4 — The band is the unit of balance; the floor is a data row.**
Each band defines a **template** (family set, base encounter weights, the `armor/hp/damage` ranges, `levelCap`), and each floor supplies a **small delta** on top (deeper floors interpolate within the band). **15 independently hand-tuned stat rows are not allowed.** Two reasons: 45 independent number rows cannot be reviewed by one person and one balance change touches 45 places; and the band is the chapter the player can perceive — `levelCap` caps within a band and jumps between bands, so if the numbers don't follow the band, the chapter only exists in the cap.

> **What sits in a row is the evaluated value, not the evaluation formula.** `EnemyRow`'s `armor/hp/damage/periodMs` store the **final integers** F1/F4 produce (floor 15's `brute` row literally says `hp: 224`); `FAMILY_STAT`/`FAMILY_ARMOR` run once, when the data is generated. Reason: if a row stored a template index plus a family, changing one template constant would silently change all 15 floors, while C-3's replay requires that 「the table this save was played against」 be reproducible bit for bit — change the table and an old save no longer replays to the old result. **So the template is the author's input and the row is the frozen product; changing a template requires regenerating the data and bumping the version (system 1's migration chain owns that).**

**R5 — No functions, class instances or strategy objects in a data row.**
A row may carry a **string key** (`presentKey: "boss-ring"`); the strategy lives in code. This is the concept's own named trap, moved one layer earlier: `JSON.stringify` silently drops function-valued properties, and the failure surfaces **on the next load**. Saves have a `structuredClone` round-trip assertion; **the floor table gets the cheaper rule** — never let a function in at all.

**R6 — `BossDef` must declare an axis, and `checks[]` must agree with it.**
```
BossDef { bossId, axis, hp, damage, periodMs, armor, incomingPEN,
          healPerSec, resolveTimeoutSec, checks[], presentKey }
```
`axis ∈ { endurance, sustain, dual }`. `checks[]` must be constructible from `axis` and drawn **only** from the vocabulary `["survival", "ttk", "heal"]`; **a `BossDef` row whose `checks` disagree with its `axis` is invalid data, rejected at load with a named error.** Reason: a silhouette that says "I test endurance" while the player actually dies to "not enough output" is worse than no silhouette — the player re-gears on it and loses twice, and the Pillar 4 condition 4 diagnosis screen names an axis that contradicts the silhouette.

**R7 — The three walls' axes: Boss 5 = `endurance`, Boss 10 = `sustain`, Boss 15 = `dual`.**
The endurance wall is **unkillable** (`hp = 0` sentinel) and reads only survival; the sustain wall demands positive net output plus survival to the kill; the dual wall demands both. That is the "change a second time" the concept demands, without introducing a third axis.

> **Why the penetration axis was replaced by endurance (2026-12-01, must be recorded).** The old R7 made Boss 5 a `penetration` wall (a killable wall with high `incomingPEN`). This review proved by exhaustive sweep that **any killable wall ranks builds by one product "output × effective health", so offence and defence are perfectly substitutable**, and therefore a penetration-type wall can never reward defence (see F6's structural argument). To make Pillar 4's "both sides are right" hold on the wall side, Boss 5 became an endurance wall that never reads the output leg. **The penetration mechanic does not disappear** — `incomingPEN = 700` remains; its job shifts from "you can't hurt it" to "your armour is worth little, so put points into health". **The concept's Pillar 4 condition 2 has been rewritten in step.**
>
> **Ruling against the art bible (must be recorded, never quietly bypassed).** Art-bible principle two defines only **two** silhouette vocabularies: the sustain type = tall, soft, ring-repeating, high centre of gravity, large negative space; the defensive type = solid thick block, low centre of gravity, almost no negative space. **`endurance` and the old `penetration` share the "solid thick block" vocabulary**, distinguished by **proportion**: the `endurance` block is wider and lower with a larger horizontal proportion, reading as "a wall", while the narrow thick block read as "pressing in". **This introduces no third shape language**, only one proportion rule. Boss 15's `dual` is **both vocabularies present at once** — solid thick block plus an outer ring — read as "the last question, both are tested". If art finds the overlay unreadable, **art-bible principle two changes, not R7 here**: demoting the third wall to one of the two would break Pillar 4 condition 2's mutual inverse on the third wall, and that is the real loss.

**R8 — `levelCap` is fixed per bandIndex and enforced per floor.**
`levelCap = 20 + 10 × bandIndex`, bandIndex = 0/1/2 → **20 / 30 / 40**. The cap is Pillar 6's landing: without it, "hang on for another day" always yields new strength. **The cap must be naturally reachable by "normally clearing this band"** — too loose and waiting still works, too tight and the cap itself becomes a wall (and walls belong only at bosses). These are **unvalidated initial values**; see §Open Questions.

**R9 — `hazard` is a floor-level declaration; the rule belongs to system 10.**
`hazard ∈ { none, narrow, corrosion }`. Band 0 is all `none`; band 1 all `narrow` (only one companion stance active at a time); band 2 all `corrosion` (after `CORROSION_ONSET_SEC = 20` seconds of combat, armour mitigation is computed on `effArmor / 2`). **System 4 only says which floors carry which hazard; how a hazard affects combat belongs to systems 10 and 6.** The boundary exists so offline (18) and the live loop call one rule, not two copies. **`CORROSION_ONSET_SEC` and the halving are constants that live in F6**, because the `dual` wall's survival leg cannot be statically reviewed without them; system 10 only executes the same constants.

**R10 — `lootBand` is an index into system 3's affix pools, not a copy.**
The three bands map to three `lootBand`s (0/1/2). This system only references; **it does not copy the pool contents**. A copy guarantees drift; a reference leaves system 3 nowhere to get out of sync.

**R11 — `poolLayout` is an abstract descriptor, not screen coordinates.**
Something like `{ corridorSegments, poolsPerScreen, spacingMultiplier }`, projected into isometric coordinates by system 24. **No pixel values in the floor data.** Otherwise the pure-rules module is coupled to Phaser, violating the "zero DOM/engine imports" pre-code decision.

**R12 — Every offline-relevant duration is an integer number of seconds or milliseconds.**
`periodMs`, `stunMsBase`, `resolveTimeoutSec`, `healPerSec` are all integers. The concept's data-authoring rule: under a 1-second tick, "walk a room / kill a monster / cross a floor / open a chest" must each be a whole number of seconds, or the error compounds per monster and the offline run may never reach the boss.

### States and Transitions

This system **has no gameplay state machine**. It has two lifecycles: data loading, and one wall's check.

| State | Entered by | Exits to | Note |
|---|---|---|---|
| `Unloaded` | boot | `Loaded` | every row is parsed and validated here; any invalid row → **fail loudly at boot**, never enter the game |
| `Loaded(floorId)` | `setFloor(id)` | `Loaded(other)` | **exactly one floor resident at a time** (concept decision 3); destroy or pool on transition |
| `BossIdle` | reaching a floor with a `bossId` | `BossChecking` | floors 1–4, 6–9, 11–14 have no boss and never rest in this state |
| `BossChecking` | party reaches the wall | `BossPassed` / `BossFailed` | **resolution belongs to system 15**; this system only supplies that row |
| `BossFailed` | check returns failure | `BossIdle` (after a new build is submitted) or stall | **the loss streak belongs to system 16**; this system does not hold it |

> **This system holds no cross-floor state.** `consecutiveBossLosses` and `checksThisAbsence` live in system 16's `progression` slice; the current floor lives in 16's or 20's slice (see the systems-index C-4 slice table). **System 4 is read-only** — it has no write path, hence no migration, no version, no "last floor definition". That is the direct consequence of zero upstream; the moment someone adds a mutable field here, it stops being a catalogue and becomes state, and state needs an owner and a migration.

### Interactions with Other Systems

The per-system interface matrix is in §Dependencies (that section is the sole authority on bidirectional consistency). One boundary only, here: **this system is only read, never written**. Zero upstream; seven downstreams (6, 7, 10, 15, 16, 23, 24), none written yet, so every cross-system contract in this section is **provisional** — see §Dependencies' "bidirectional consistency debts".

## Formulas

Six formulas, in the order they are read. **F1–F3 are the two tables systems 3 and 5 named as blocking them**; F4 is the stat template, F5 is `levelCap`, F6 is the wall construction (three check families, integer-only). All values are **initial values pending Stage A calibration**, not conclusions.

> **The provenance of these numbers must be recorded honestly.** They were worked out from system 5's derived-stat formulas and the new `levelCap` curve using **scripts written for this review**, not the game itself; there is no floor or combat implementation on this machine (`src/game/` has only `rules.ts` and `save/`). Anything labelled "measured" has not been measured. The "known risks" at the end of §Acceptance Criteria restates this point by point.

### F1 — Enemy armour distribution (answers system 5's OQ1 and system 3's `PEN_RATE` premise)

The `enemyArmor` distribution formula is defined as:

`baseArmor(bandIndex, floorIndex) = clamp(ARMOR_MIN[bandIndex] + ARMOR_STEP[bandIndex] × floorIndex, ARMOR_MIN[bandIndex], ARMOR_MAX[bandIndex])`

`armor(floor, family) = FAMILY_ARMOR[family](baseArmor(bandIndex(floor), floorIndex(floor)))`

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `bandIndex` | int | 0–2 | calculated from `floor`: `floor((floor−1)/5)` | floor band, **0-based**; the old text's `band` |
| `floorIndex` | int | 0–4 | calculated: `floor − 1 − 5 × bandIndex` | index within the band (floor 1 → 0, floor 5 → 4) |
| `ARMOR_MIN` | int[] | `[3, 8, 14]` | data file | per-band base lower bound |
| `ARMOR_STEP` | int[] | `[1, 2, 2]` | data file | per-floor increment within a band |
| `ARMOR_MAX` | int[] | `[8, 16, 20]` | data file | per-band base upper bound |
| `family` | enum | `brute` / `stalker` / `swarm` | data file (`EnemyRow.family`) | monster family; scales armour |
| `FAMILY_ARMOR[brute]` | fn | `a → a` | constant | base value |
| `FAMILY_ARMOR[stalker]` | fn | `a → max(2, floor(a × 4 / 5))` | constant | fast, softer by a fifth |
| `FAMILY_ARMOR[swarm]` | fn | `a → max(2, floor((a + 1) / 2))` | constant | swarm, armour halved (rounding up) |

**Output Range:** `2` to `20`. **Main-monster (`brute`) medians: band 0 = 5, band 1 = 12, band 2 = 18** (per floor: 3,4,5,6,7 / 8,10,12,14,16 / 14,16,18,20,20). **`FAMILY_ARMOR`'s test is that the highest-to-lowest armour ratio within one floor stays ≤ 2.0** — past 2× "kill the low-armour one, skip the high-armour one" becomes a meaningful choice, and this game's party picks targets automatically (system 10), so the player has no such control surface (see §Edge Cases and OQ5). The widest current case is exactly 2.00 (band 1 and band 2, e.g. floor 10 `brute` 16 vs `swarm` 8); it must not widen further.

**Example:** band 1, floor 8 (`floorIndex = 2`) → `baseArmor = clamp(8 + 2×2, 8, 16) = 12`; that floor's `stalker` → `max(2, 12×4/5) = 9`, `swarm` → `max(2, (12+1)/2) = 6`.

**Boundary and consequences (the systems-designer boundary run, done item by item):**
- `floorIndex = 0` → takes `ARMOR_MIN`, **not 0** — armour 0 makes `PEN` exactly zero-value, and band 0 does not drop PEN gear anyway (system 3 OQ1); the two agree.
- `floorIndex = 4` → takes the upper bound; band 2's 20 is **half** of system 5's safe cap of 40 on pool 61 (pools 41/51/61 → caps ≈ 20/30/40), so the toughest floor-15 monster still has 2× headroom. If `ARMOR_MAX` is raised to system 5's safe cap itself (20/30/40), **the optimal build flips at the boundary** (system 5's OQ1) — **that is a data-author forbidden zone, not something the runtime protects against**. System 5 says outright "no runtime protection (it would mask data errors)"; this system inherits that ruling.
- `swarm` and `stalker` hit the floor of 2 on low-armour floors: floor 1's `swarm` 2 vs `brute` 3 is a 1.5 ratio, floor 2's is 2.0. **The floor of 2 is deliberate** — armour 1 would make penetration exactly zero-value on that target, and band 0's penetration lesson needs both poles: "on some targets it really does nothing", "on others it does a little".

> **Alignment with system 3's crossover (this formula's most important output).** System 3's pure-swap crossover is `A* = 1/PEN_RATE = 12.5` (armour). **Band 1's range 8–16 puts 12.5 right in its middle** — on band-1 floors 1–2 penetration is a **negative asset**, on floors 3–5 it is a **gain**. That is exactly the "situational, not a free multiplier" property system 3 needs. Note that `stalker` and `swarm` spread a single floor's effective armour across 6–16, so **penetration already wins and loses within one band-1 encounter**, not only across floors. Band 0's whole range `2–7 < 12.5`, so penetration always loses in band 0 — **corroborating system 3's OQ1 "band 0 drops common/rare only", which is not a coincidence**. Band 2's `brute` range `14–20 > 12.5`, so penetration is reliably positive there, but **not yet in the saturation zone** (the true dead zone needs armour ≥ 260).
>
> **Reverse dependency, stated for system 3:** if both tables are scaled down 30% (brute medians 3.5 / 8.4 / 12.6), `PEN_RATE` must be **raised** to about `1/8.4 ≈ 0.119` to keep the crossover in the middle of the new band-1 range. **The old text's `1/8.4 ≈ 0.056` is an arithmetic error with the direction reversed** (lowering armour requires a *larger* `PEN_RATE`, not a smaller one). **This is the feedback system 3's Tuning Knobs item 1 asks for; system 3 has been corrected in the same revision.**

### F2 — Enemy incoming-penetration distribution (answers the latter half of system 5's OQ4)

The `incomingPEN` distribution formula is defined as:

`incomingPEN(enemy) = ENEMY_PEN_PROFILE[bandIndex][enemy.slot]`, bosses use `BOSS_PEN[bossId]`

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `bandIndex` | int | 0–2 | calculated (`floor((floor−1)/5)`) | floor band, 0-based |
| `slot` | enum | `front` / `flank` / `rear` | data file (`EnemyRow.slot`) | the enemy's position in an encounter; **system 10 only projects it into a standing position** |
| `ENEMY_PEN_PROFILE` | int[][] | `[[0,0,0], [0,100,200], [0,300,0]]` | data file | per-mille; column order = `front / flank / rear` |
| `BOSS_PEN` | int[] | `[700, 0, 400]` | data file | for Boss 5 / 10 / 15 |

**Output Range:** `0` to `900` (per-mille); actual values `0–700`.

| bandIndex | `front` | `flank` | `rear` | boss |
|---|---|---|---|---|
| 0 | 0 | 0 | 0 | Boss 5 = **700** (70%) |
| 1 | 0 | 100 | 200 | Boss 10 = **0** |
| 2 | 0 | 300 | 0 | Boss 15 = **400** (40%) |

**Example:** player `VIT 10` → armour 10. Against Boss 5 (`incomingPEN = 700`) → `effArmor = floor(10 × 300 / 1000) = 3` → `DRpermille = floor(1000 × 3 / 53) = 56` (was `floor(1000 × 10 / 60) = 166`). **Mitigation drops 110 per-mille (11 percentage points) — this is where 「the boss's penetration went through your defence」 becomes numerically true.**

**Boundaries:**
- `incomingPEN = 0` → `effArmor = armor`, no change. Boss 10 using 0 is **deliberate**: a sustain wall should not also shave defence, or it becomes dual-axis, and R7 reserves dual for Boss 15.
- `incomingPEN = 1000` → system 5's `max(0, ...)` clamps to 0; DR goes to zero but **never negative**. This system forbids emitting `> 900` (R3 and system 5's `[0, 0.90]` obligation), so `1000` is unreachable.
- **Band 0's regular enemies are all 0; only Boss 5 has 700**: this makes incoming penetration appear in band 0 **only as a boss mechanic**, not consumed in everyday fights. "I saw my mitigation drop" stays bound to "I am fighting that wall", which keeps the diagnosis clean.
- **In band 2, `rear` is 0 and `flank` is 300**: penetration comes only from the flank there. This is deliberate — band 2's `brute` is `front` (0 penetration), so a player who watches only it will not read the penetration face; flank and rear units make the band-2 defensive decision non-singular. **System 10's encounter weights must guarantee the `flank` unit actually appears** (OQ5).

### F3 — Stun-capable enemy distribution (answers system 5's OQ2)

The stun distribution formula is defined as:

`stunMsBase(enemy) = STUN_PROFILE[bandIndex][enemy.slot]`, `0` means the enemy does not control

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `STUN_PROFILE` | int[][] | `[[0,600,0], [0,800,800], [400,800,1200]]` | data file | integer milliseconds; column order = `front / flank / rear` |

**Output Range:** `0` to `1200` ms.

| bandIndex | stun-capable enemies | duration | system 5's requirement |
|---|---|---|---|
| 0 | **1** (`flank`) | 600 ms | system 5 requires only band 1–2; **band 0 is supplied too** |
| 1 | 2 (`flank`, `rear`) | 800 ms | ✅ |
| 2 | 3 (all) | 400 / 800 / 1200 ms | ✅ |

**Example:** player `RES 8` → `ccReduction = 8/(8+40) = 16.7%` → `stunMs_eff = max(ceil(600×20/100), ceil(600×40/(8+40))) = max(120, 500) = 500 ms`. Raising `RES` from 8 to 20 → `max(120, ceil(24000/60)) = 400 ms`, **100 ms less control**. (Integer-safe form: system 5's F7.)

> **Giving band 0 a stun enemy deliberately exceeds system 5's OQ2.** System 5's text requires only "at least band 1–2", and admits "if band 0 has no stunning enemy, RES is a dead point in the first five floors". **This system chooses to put one in band 0 too**: 600 ms, low frequency — it does not make the opening harder, but it makes `RES` a perceivable attribute from floor 1 instead of "suddenly useful at floor 6". **The cost is one more combat rule in band 0; the gain is all five attributes being alive from the first floor.**
>
> **Band 2's `front` stun is only 400 ms**: band 2's front monster is the `brute` (thick armour, slow, low control); control pressure comes from flank and rear. If band 2's front also carried 800 ms, the front monster would be both "the toughest" and "controls longest", and focus-fire would collapse into a single-value decision.

### F4 — Regular-monster stat template (the band is the unit of balance)

The enemy stat template formula is defined as:

`baseStat(bandIndex, floorIndex) = STAT_MIN[bandIndex] + round((STAT_MAX[bandIndex] − STAT_MIN[bandIndex]) × floorIndex / 4)`

`stat(floor, family) = FAMILY_STAT[family](baseStat(bandIndex(floor), floorIndex(floor)))`

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `STAT_MIN` | `{hp,damage,periodMs}[]` | see below | data file | band first-floor base values (`brute` values) |
| `STAT_MAX` | `{hp,damage,periodMs}[]` | see below | data file | band last-floor base values (`brute` values) |
| `FAMILY_STAT[brute]` | fn | identity | constant | `(a,h,d,p) → (a,h,d,p)` |
| `FAMILY_STAT[stalker]` | fn | `armor×4/5`, `hp×3/4`, `damage×1`, `periodMs×3/4` | constant | fast, soft, same damage |
| `FAMILY_STAT[swarm]` | fn | `armor×1/2`, `hp×1/2`, `damage×1/2`, `periodMs×1/2` | constant | many, fragile, fast, low damage |

**Band template (`brute` base values):**

| bandIndex | `hp` | `damage` | `periodMs` |
|---|---|---|---|
| 0 | 30 → 42 | 5 → 7 | 2000 → 1750 |
| 1 | 70 → 98 | 10 → 14 | 1750 → 1500 |
| 2 | 160 → 224 | 20 → 28 | 1500 → 1250 |

> **`round` means half-up (`.5` carries), not Python's banker's rounding and not any other convention.** The two diverge in this table: band 2's first-floor `periodMs` is `1500 − 250×3/4 = 1312.5`, which half-up makes `1313` and banker's rounding makes `1312`. **AC25/AC26 assert per-value, so this must be pinned.** The generator uses `Math.floor(x + 0.5)`.

**All 15 floors' `brute` values (evaluated from the template, not hand-filled):**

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

**Output Range:** `hp 30–224`, `damage 5–28`, `periodMs 1250–2000` (all integer milliseconds; `hp` and `damage` are integers).

**Example:** floor 8 (bandIndex 1, floorIndex 2) → `hp = 70 + round(28×2/4) = 84`, `damage = 10 + round(4×2/4) = 12`, `periodMs = 1750 + round(−250×2/4) = 1625`. That floor's `stalker` → `armor 9 / hp 63 / damage 12 / periodMs 1218`.

**Boundaries and the "perceivable" criterion (from system 5's perceptibility table):**
- **`.periodMs` must be whole milliseconds; "1.5 seconds" may not be written 1500.5** — R12's data-authoring rule. **It must also be monotonically non-increasing across all 15 floors**: floor 5's 1750 → floor 6's 1750 and floor 10's 1500 → floor 11's 1500 are equal (allowed), but **any "deeper yet slower" is a data error**, because the player reads it as "this chapter's monsters got slower".
- **There must be a discontinuous jump between bands and smoothness within a band.** `hp`: within-band +40.0%, band 0 end 42 → band 1 start 70 is `+66.7%`, band 1 end 98 → band 2 start 160 is `+63.3%`. `damage`: within-band +40.0%, between bands `+42.9%`. **Every between-band jump is strictly larger than the within-band change** — the old text's flaw was the opposite (old data's `hp` between-band `+56%` was smaller than within-band `+57%`, reading as no chapters at all). `periodMs` is the sole exception: the between-band jump is 0%, because "moving faster" would be confused with the player's own SPD; **depth is carried by `hp`/`damage`, not by attack speed**.
- **The relationship between `damage` and player `maxHp` is the "how many hits can I take" criterion.** Each band's representative `maxHp` (`HP` base 10 → 100; band 1 representative `HP 20` → 200; band 2 representative `HP 30` → 300), with within-band `damage` from low to high giving **11–20 hits** (band 0: 100/7 = 15 to 100/5 = 20; band 1: 200/14 = 15 to 200/10 = 20; band 2: 300/28 = 11 to 300/20 = 15). **Both ends land inside system 5's "countable" window.** This **requires the player's `HP` to rise with the band** — if it doesn't, band 2's 28 damage against 100 HP is 4 hits and `maxHp`'s marginal value jumps (OQ6).

### F5 — `levelCap`

The `levelCap` formula is defined as:

`levelCap(bandIndex) = LEVEL_CAP_BASE + LEVEL_CAP_STEP × bandIndex`

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `LEVEL_CAP_BASE` | int | 20 | constant | band 0 cap |
| `LEVEL_CAP_STEP` | int | 10 | constant | increment per band |
| `bandIndex` | int | 0–2 | calculated | floor band, 0-based |

**Output Range:** `20 / 30 / 40`.

| bandIndex | floors | `levelCap` | spendable points (1 per level, starting at level 1) |
|---|---|---|---|
| 0 | 1–5 | 20 | 19 |
| 1 | 6–10 | 30 | 29 |
| 2 | 11–15 | 40 | 39 |

**Example:** bandIndex 2 → `20 + 10 × 2 = 40`, 39 points to allocate.

**Boundaries:**
- **`levelCap` is "reachable", not "always reached".** Normally clearing a band should land at **70–90%** of the cap, not hit it. Below 60% → the curve is too loose and waiting still works (Pillar 6 fails); hitting the cap → the cap itself becomes a wall (both Pillar 1 and Pillar 5 are threatened: walls belong only at bosses). **This is the core unvalidated number; see §Open Questions OQ2.**
- **`bandIndex` must use `floor((floor − 1) / 5)`.** Any other derivation (e.g. back-solving from `levelCap`) makes floors 5 and 6 swing across the boundary.
- **`levelCap` is not Pillar 6's only landing point.** It caps levels; `lootBand` (R10) caps gear. **Both must be present** — capping only levels lets the player farm lower floors for stronger affix shapes; capping only gear lets waiting still max out all five attributes. The old text rested all of Pillar 6 on one uncalibrated number, which was an over-claim (corrected in this review).

### F6 — The wall's three check families (Pillar 5's mathematical form)

The wall check formula is defined as:

```
playerPeriodMs   = clamp(ceil(10000 / SPD), 200, 2000)          ← system 5 F2
playerDamage     = max(1, POW − bossArmor)                      ← system 5 F1, PEN = 0 (see below)
playerMaxHp      = HP × 10                                      ← system 5 F4
effArmor         = max(0, floor(VIT × (1000 − incomingPEN) / 1000))   ← system 5 F3, integer per-mille
DRpermille       = min(750, floor(1000 × effArmor / (effArmor + 50)))
hitTaken         = max(1, ceil(bossDamage × (1000 − DRpermille) / 1000))   ← damage per hit, integer
netSwingPermille = playerDamage × 1000 − healPerSec × playerPeriodMs       ← net damage per swing (×1000)
netTTKms         = ceil(bossHp × 1000 / netSwingPermille) × playerPeriodMs (only when netSwingPermille > 0)
hitsIn(ms)       = ms / bossPeriodMs                            ← integer division, floored
damageTaken(ms)  = hitsIn(ms) × hitTaken                        ← cumulative damage taken in the window (not milliseconds)
```

> **`damageTaken` is measured in damage, not milliseconds.** The old text wrote it `takenMs` and compared it against milliseconds in one place, which reads as "how long you lasted" — **every comparison is actually "cumulative damage vs `playerMaxHp`"**. The rename exists so an implementer cannot put it in a milliseconds variable (that would move the survival test by three orders of magnitude).

**Corrosion (band 2's only hazard, R9) on the `dual` wall, exact form:**

```
effArmorCorroded = effArmor / 2                                 ← integer division
DRcorroded       = min(750, floor(1000 × effArmorCorroded / (effArmorCorroded + 50)))
hitTakenCorroded = max(1, ceil(bossDamage × (1000 − DRcorroded) / 1000))

damageTaken(ms, onsetMs = CORROSION_ONSET_SEC × 1000) =
    let total = ms / bossPeriodMs
        pre   = min(total, onsetMs / bossPeriodMs)
        post  = total − pre
    in  pre × hitTaken + post × hitTakenCorroded
```

> **Where the corrosion boundary falls.** Hit number `onsetMs / bossPeriodMs` (the one landing exactly on 20 000 ms) still uses **uncorroded** mitigation; corrosion starts from the next hit. This must be fixed before implementation: the alternative ("corrosion applies when the hit instant ≥ onsetMs") shifts one hit either way (`duel` on Boss 15 differs by 18 damage — it does not change any verdict, but it does break the per-value acceptance assertions). **`hitsIn` floors and the boundary belongs to `pre` — both are locked together.**

**The three check families (`checks[]` is constructed from `axis`, R6):**

| `axis` | check expression | reading |
|---|---|---|
| `endurance` | `bossHp = 0` (unkillable sentinel) **AND** `damageTaken(resolveTimeoutSec × 1000) < playerMaxHp` | hold on, don't kill it — it cannot be killed |
| `sustain` | `netSwingPermille > 0` **AND** `netTTKms ≤ resolveTimeoutSec × 1000` **AND** `damageTaken(netTTKms) < playerMaxHp` | out-pace the regen, finish within the timeout, and live to finish |
| `dual` | `netSwingPermille > 0` **AND** `netTTKms ≤ resolveTimeoutSec × 1000` **AND** `damageTaken(resolveTimeoutSec × 1000, corroded) < playerMaxHp` | do both: land net output, and hold the whole window after corrosion shaves defence |

> **`sustain`'s survival leg uses `netTTKms`, `dual`'s uses the whole window — this is not a typo.** A sustain wall asks "are you alive when you finish", so only that instant matters. A dual wall asks "hold the whole exam period": its `hp` is higher and its `timeoutSec` shorter, so a build that cannot finish still has to survive it. The old text used `survivalMs ≥ TTK` for both, which made `dual`'s survival leg vacuous (TTK 31 s < window 40 s, so the remaining 9 s were free).

The **only legal vocabulary for `checks[]` is `["survival", "ttk", "heal"]`** (R6's load-time validation uses it). Family-to-vocabulary mapping: `endurance → ["survival"]`; `sustain → ["heal", "ttk", "survival"]`; `dual → ["heal", "ttk", "survival"]`. **That is exactly what the diagnosis screen (17) receives: a true/false for each of the three.**

**Variables:**
| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `bossHp` / `bossDamage` / `bossPeriodMs` | int | see `BossDef` | data file | the wall's numbers; `bossHp = 0` means unkillable |
| `bossArmor` | int | 0–20 | data file | the wall's armour (shaves our `playerDamage`) |
| `incomingPEN` | int | 0–900 | data file | per-mille; shaves our `effArmor` |
| `healPerSec` | int | 0–200 | data file | regen per second (integer) |
| `resolveTimeoutSec` | int | 1–120 | data file | the exam window (integer seconds) |
| `CORROSION_ONSET_SEC` | int | 20 | constant | band 2 corrosion onset in seconds (R9) |
| `playerDmg` | int | 1–200 | calculated (system 5 F1, PEN=0) | damage per hit, after `bossArmor` |
| `playerPeriodMs` | int | 200–2000 | calculated (system 5 F2) | attack interval |
| `playerMaxHp` | int | 10–2000 | calculated (system 5 F4) | max health |
| `DRpermille` | int | 0–750 | calculated (system 5 F3) | mitigation, per-mille |

**Why `PEN = 0`.** The witness builds carry no penetration affix — a **conservative** reading: penetration only raises `playerDamage`, making "pass" easier and "fail" harder. **The walls must hold without relying on penetration**, or players in bands 0–1 (no PEN gear) would be stuck at their own band's wall.

**Output Range:** `checks[]` non-empty and all `true` → pass; any `false` → fail. C-1 requires the wall to be RNG-independent: **every quantity is integer arithmetic (integer division plus `ceil`/`floor`), with no random term and no floating-point accumulation.**

**The walls' initial values (recomputed item by item with an enumeration script over the 161-point equal-budget space on 2026-12-01):**

| wall | `axis` | `hp` | `damage` | `periodMs` | `armor` | `incomingPEN` | `healPerSec` | `timeoutSec` |
|---|---|---|---|---|---|---|---|---|
| Boss 5 | `endurance` | **0** (unkillable) | 30 | 1300 | 0 | 700 | 0 | 30 |
| Boss 10 | `sustain` | 1500 | 14 | 1200 | 12 | 0 | 120 | 60 |
| Boss 15 | `dual` | 400 | 20 | 1300 | 9 | 400 | 100 | 40 |

**Per-build recomputation (161 points = base 50 + allocations 39 + gear 72; this table is the actual evidence for Pillar 4 condition 2):**

| build (POW/SPD/RES/VIT/HP) | point sum | Boss 5 | Boss 10 | Boss 15 | reading |
|---|---|---|---|---|---|
| `tank` 24/12/20/30/75 | 161 | **pass** (598 damage over 30 s vs `maxHp` 750) | fail (net output negative) | fail (net output negative) | defence alone holds the endurance wall |
| `glass` 70/50/15/10/16 | 161 | fail (667 over 30 s vs `maxHp` 160) | **pass** (net TTK 9.0 s, taking only 84) | fail (TTK 2.0 s is fine, but corrosion kills it at 11.7 s) | output alone beats the sustain wall |
| `duel` 36/42/9/10/64 | 161 | fail (667 vs 640) | fail (net output negative) | **pass** (net TTK 31.1 s, holds the whole window) | needs both output and health |
| `hybrid` 44/34/9/16/58 | 161 | fail (644 vs 580) | fail (net output negative) | **pass** (net TTK 21.5 s) | same, a second feasible shape |
| `balanced` 40/30/24/30/37 | 161 | fail | fail | fail | **spending evenly fails all three** |

**What this table proves, and what it does not.**

**It proves the three walls are strictly mutually exclusive inside the 161-point budget.** An exhaustive sweep over `POW ∈ [12,120]`, `SPD ∈ {10…50}`, `VIT ∈ [10,108]`, `HP ∈ [10,150]`, `RES` filling the remainder (`RES ∈ [8,60]`) — 31 grid layers, **11 329 builds** in all:

| budget | pass B5 | pass B10 | pass B15 | B5∩B10 | B5∩B15 | B10∩B15 | all three |
|---|---|---|---|---|---|---|---|
| 141 (band 0) | 269 | 4 | 0 | **0** | **0** | **0** | **0** |
| 151 (band 1) | 654 | 92 | 0 | **0** | **0** | **0** | **0** |
| 161 (band 2) | 1351 | 385 | 28 | **0** | **0** | **0** | **0** |

**The three feasible regions are pairwise disjoint and their triple intersection is empty.** That is data evidence for Pillar 4 condition 2「the same build cannot win two」, not a coincidence of four hand-picked builds.

**What it does not prove:** the grid is sampled at steps of 4/6/8, not continuous; `RES` is pinned to `[8,60]`, so extreme builds are uncovered; the numbers are **recomputed by a hand-written script following system 5's formulas**, not imported from system 5's implementation. **These are "disjoint on a sampled grid", not "disjoint over the whole reachable space"** — Stage A must re-run it on real numbers (OQ1).

**Why the `endurance` axis has to exist (the structural argument added 2026-12-01).**

For a **killable** wall, the two inequalities `TTK ≤ TO` and `survivalMs ≥ TTK` jointly reduce to

`DPS × EHP ≥ K(boss)`, with `K` independent of the build.

That is, **a kill-type wall ranks builds by the single product "output × effective health", so offence and defence are perfectly substitutable**. The sweep confirms it: at 161 points a pure-offence build carries a product of 66 850 against a pure-defence build's 27 290 — **no choice of `hp/damage/periodMs/timeout` can make a pure-defence build clear a killable wall while a pure-offence build fails it** (I swept 20 000+ `BossDef` grids for that; zero solutions). So "a wall that rewards defence" is unachievable inside the kill family; the only way to make defence the right answer is a check that **does not read the output leg** — `endurance`. That is the entire reason for the axis, not taste.

**Boundaries:**
- `playerDmg = 1` (damage floored) → `netSwingPermille` is small but finite → fail. **No division by zero**, because system 5 guarantees `damage ≥ 1`.
- `healPerSec = 0` with `axis ∈ {sustain, dual}` → `netSwingPermille = playerDamage × 1000 > 0` always holds and the `ttk` leg degenerates to "just hurt it". **That is invalid data**; R6's load-time validation must reject it (those axes require `healPerSec > 0`).
- `bossHp ≠ 0` with `axis = endurance` → **reject at load.** An endurance wall must be unkillable, or it degenerates into "a wall that takes a while", pure output clears it, and `endurance` loses its only purpose.
- `DRpermille = 750` (capped) → at least 25% of damage still gets through `hitTaken`. **The cap makes "stack armour to invincibility" impossible** (system 5's Pillar 1 landing). Note that Boss 5's `incomingPEN = 700` cuts `VIT`'s marginal value to 30% — **that is precisely the mechanism by which the endurance wall forces `HP` over `VIT`** (the `tank` build is that shape).
- `resolveTimeoutSec ≤ 0` → the exam window is empty and the wall can never be passed. **Forbidden; load-time validation.**
- **The `dual` feasible region is very narrow (28 grid points at 161).** If Stage A drift empties it, **that is the wall's design error, not the player's** — what must be relaxed is `healPerSec` or `timeoutSec`, not "go train a bit more". §Acceptance Criteria records the non-emptiness check as a blocking item.
- **`hitsIn` floors; rounding the other way makes the wall harder, not softer.** `hitsIn(31000 ms / 1300) = 23` hits, not 24. **Under-counting one hit makes the wall softer** — that is the conservative direction; over-counting would judge a build that "just barely held" as failing, contradicting the diagnosis screen's "so close". **Floor uniformly, and lock it in the acceptance criteria.**
- **`survivalMs` has been deleted from the formulas.** Its definition (`floor(maxHp × bossPeriod / hit)`) is equivalent to `damageTaken` for "how long you last", but **two parallel spellings guarantee two implementations** (the old text had exactly that, one in milliseconds and one in seconds). **This system keeps only `damageTaken`, in units of damage; when "how long" is needed, system 15 derives it from the first hit at which `damageTaken ≥ playerMaxHp` — that is presentation, not a quantity of this system.**

**Feedback loops:**
- **Positive loop (intended):** deeper → more gear and levels → clear deeper walls. Capped simultaneously by `levelCap` and `lootBand`, so it is not unbounded.
- **Positive loop (harmful, closed):** stuck → idle longer → stronger. Closed by `levelCap` (F5) and system 13's essence pricing; this system is only responsible for the former existing.
- **Negative loop (none):** this system has no negative feedback; it is a static table. **This is deliberate** — if a wall softened "because you lost", Pillar 5's exam would cease to exist.

## Edge Cases

- **If `floor` matches no `FloorDefinition` row** (a save's floor exceeds the table length, e.g. a Beta 100-floor save read by a 15-floor build): **reject the load with a named `UnknownFloorError(floor)`; do not clamp to the last floor.** Clamping would teleport the player to floor 15 with no visible reason; system 1's migration chain is where cross-version floor counts belong, and this system does not blanket-cover for it. **This does not conflict with Pillar 1** — Pillar 1 protects the character and inventory, not "any save must open".
  > **This error is not part of system 1's `DecodeResult`.** It is **load-time validation of the floor data**, running *after* the save has been decoded, and it does not pass through the envelope's six stages. A bad floor number (`floor = 99`) and bad data (`UnknownFloorError`) are different things: the former goes through system 20 into system 1's migration chain; the latter is raised by name by this system at `setFloor`. **Do not put it in `FailureReason`** — that would disguise a pure data error as a corrupted save, so system 20 tells the player "your save is broken" when what needs fixing is a table.
- **If a floor has no `bossId` but `floor % 5 = 0`** (e.g. floor 10 forgot its boss): **reject at load.** One boss every five floors is a structural promise of the concept; a missing one is a data error, not an optional design.
- **If a floor has a `bossId` but `floor % 5 ≠ 0`**: **reject at load.** A wall on a non-multiple of 5 breaks the "an exam every five floors" rhythm and misaligns the offline advancement cap (N = 2–3 checks per absence).
- **If `axis ∈ {sustain, dual}` while `healPerSec = 0`**: **reject at load.** See the F6 boundary; a "sustain wall" with no regen degenerates into a normal wall, and the diagnosis screen would name an axis that does not exist.
- **If `axis = endurance` while `bossHp ≠ 0`**: **reject at load.** An endurance wall must be unkillable (otherwise it degenerates into "a slow wall" that pure output clears), and that is the only reason `endurance` exists.
- **If `axis ∈ {sustain, dual}` while `bossHp = 0`**: **reject at load.** An unkillable wall has no finite net TTK, so the `ttk` leg can never be true — the data contradicts itself.
- **If `checks[]` contains a string outside the vocabulary** (e.g. `"penetration"`): **reject at load and list every unknown entry.** The diagnosis screen (17) can only translate `survival` / `ttk` / `heal`; a fourth word produces an empty sentence.
- **If two enemies in the same band differ in `armor` by more than 2×**: **allowed, but recorded in §Open Questions OQ5.** It would make "switch targets" a strategy (kill the low-armour enemies, skip the armoured ones), and this game's party picks targets automatically (system 10) — the player has no control surface for it. **`FAMILY_ARMOR`'s widest within-floor ratio is exactly 2.00**; any wider and system 10's weights must guarantee the armoured enemies actually appear, or the penetration affix becomes a dead stat in that band.
- **If `levelCap` is judged by an external system (7) as hit while the player is still in the band**: **the cap still applies; no level is granted.** This system does not decide "where XP goes after the cap" — that is system 7's job (it must define XP behaviour at the cap, or the player sees the bar fill while the level stays put). **This system only guarantees that the number `levelCap` exists and is read.**
- **If two floors reference the same `bossId`** (copy-paste error): **reject at load.** A boss row may be referenced by one floor only; a duplicate makes "what this wall tests" swing between floors and breaks the boss-chest "once per floor" rule (Pillar 1).
- **If `poolLayout.poolsPerScreen` exceeds the art bible §6.3.1 per-screen element cap** (1 lantern + 1 light-pool chain + ≤3 character blocks + ≤4 drops = ≤9): **warn at load, do not reject.** This is a visual-budget problem, not a rules problem; system 24 must clamp to the cap when projecting, but the data may record the design intent. **The warning must be named, never silent.**
  > **Read this together with art bible §4.4's bounds.** §6.3.1 gives the **per-screen element count** cap of 9; §4.4 gives the **per-screen count of light pools** (shallow 8–10, deep 2–3) — the latter is "how many pools in one chain", not an element count. They do not conflict, but `poolsPerScreen` must be taken from §4.4's per-band ranges (band 0: 8–10, band 1: 7–9, band 2: 6–8) **and validated against both bounds at load**: below §4.4's lower bound → warn (too few pools, the chain does not read); above §4.4's upper bound → warn.
- **If `encounterWeights` are all 0**: **reject at load.** That floor would have no encounters at all — an empty floor, and an empty floor makes offline advancement loop forever on it.
- **If `encounterWeights` zero out one `slot`**: **allowed, but warn at load.** `front` / `flank` / `rear` each carry different `incomingPEN` and `stunMsBase` (F2/F3), so emptying a slot deletes a mechanic (e.g. emptying band 2's `flank` deletes all of band 2's incoming penetration). **This is the load-time version of OQ5.**
- **If the player bounces between two walls** (fails Boss 10, retreats to band 0 to farm): **allowed, and it yields no new strength.** `lootBand` and `levelCap` cap in band 0, so retreating only earns band-0 gear and levels. **This is Pillar 6 landing in the data layer** — not by forbidding retreat, but by making retreat give nothing.
- **If the data table is hot-reloaded at runtime** (during development): **not supported.** The table is frozen at `Loaded`; changing it requires a restart. Reason: a runtime table change would make offline replay use two datasets for its start and end, and C-3's bit-exactness cannot hold.

**Degenerate-strategy scan (systems-designer's Section E check):**

| possible degenerate | this system's defence | residual risk |
|---|---|---|
| one build clears every wall | three feasible regions pairwise disjoint (161-point sweep of 11 329 builds; all intersections 0) | sampled grid, not continuous; Stage A must re-run (OQ1) |
| stacking one attribute wins | the `dual` wall requires net output and survival together | feasible region narrow (28 grid points at 161) |
| pure output clears everything | the `endurance` wall never reads the output leg; `glass` lasts 7.8 s of 30 | if `bossDamage` were lowered, `endurance` degenerates to "anyone holds" |
| pure defence clears everything | the `sustain` wall needs positive net output; `tank`'s is negative | if `healPerSec` were lowered, `sustain` degenerates to "can hurt it" |
| waiting makes you stronger | `levelCap` + `lootBand` double cap | the `levelCap` curve is unvalidated (OQ2) |
| farm lower floors | band caps make retreat yield nothing | none |
| only fight low-armour enemies to dodge armour | automatic targeting (system 10); no player control surface | if encounter weights never spawn armoured enemies, the penetration affix becomes a dead value |

## Dependencies

**Upstream: none.** This system is one of the index's five zero-dependency systems (the other four: 1 state envelope, 2 counter RNG, 3 item affixes, 5 attributes). Its entire input is the concept's scope decision (15 floors, 3 bands, 3 walls) and the art bible's silhouette rule; it reads data from no system.

> **Zero upstream is structural, not lazy.** If floor and boss definitions depended on any system (e.g. "needs system 5 to compute enemy numbers"), it would stop being a catalogue and become a computation — and a computation needs a runtime, a random source and version migrations. **Keeping it a constant table is the precondition for letting Pillar 5's walls be statically reviewed**: anyone can open the data file and verify with a pencil whether "this wall really tests this axis", without running anything.

**Downstream (this system → them):**

| system | hard/soft | data interface | status |
|---|---|---|---|
| **6 combat-resolution** | **hard** — no enemy numbers, no combat | in: `EnemyRow`'s `armor/hp/damage/periodMs` | unwritten |
| **7 xp-and-levels** | **hard** — the level cap lives here | in: `levelCap`; **7 must stop granting levels at this system's `levelCap`** | unwritten |
| **10 auto-explore-and-encounters** | **hard** — no floor, no encounters | in: `monsterFamilies`, `encounterWeights`, `hazard`, `rooms`; **hazard-rule implementation belongs to 10** | unwritten |
| **15 boss-build-check** | **hard** — the wall's data is the check's input | in: the whole `BossDef` row (incl. `axis`/`checks`/`healPerSec`) | unwritten |
| **16 run-progression-stall-and-band-gate** | **hard** — band gating and the stall detector | in: `bandIndex`, `BOSS_FLOORS` (= floors with a `bossId`), `FLOOR_COUNT` (= floor-table rows); **not `levelCap`**; **16 detects stalls by consecutive losses to the same boss, not by floor count** | unwritten |
| **23 lantern-rendering** (Stage B) | soft — light-pool layout | in: `poolLayout` (abstract; projected by 24) | unwritten |
| **24 isometric-scene** (Stage B) | soft — scene layout | in: `rooms`, `poolLayout` | unwritten |

**Reverse obligations (this system requires downstreams to do):**

- **System 6 must guarantee**: enemy numbers are read only from this system's `EnemyRow`; no monster constant is hardcoded in combat code.
- **System 7 must define where XP goes after `levelCap`** — this system supplies the cap, not "what happens at the cap". **If 7 does not answer, the player sees the bar fill while the level stays put.**
- **System 10 must guarantee**: the hazard rules are implemented in 10 and in exactly one place, and offline (18) and the live loop call the same function; `CORROSION_ONSET_SEC` and the halving factor are read from this system's F6, not redefined. **This system only declares which floor carries which hazard.**
- **System 10 must also guarantee**: a floor's 2–3 `EnemyRow`s are **encounter compositions**, and one encounter spawns one set. **At most one enemy is on screen** (art bible §6.3.1's ≤3 character blocks = protagonist + companion + the nearest one); laying out all three at once breaks both §6.3.1 and `slot`'s meaning.
- **System 15 must guarantee**: `checks[]` and `axis` agree (this system validates the data at load, but "the calculation really follows `checks`" is 15's obligation).
- **System 16 must guarantee**: it derives `FLOOR_COUNT` and `BOSS_FLOORS` from this system's floor table and does not hardcode 15 or `[5,10,15]`; it reads no `levelCap` and runs no `levelCap` enforcement of its own (that is system 7's alone).

**What this system explicitly does not do:**
- spawn enemies or schedule encounters (→ 10)
- resolve combat (→ 6)
- hold the loss streak or the current floor (→ 16 / 20)
- decide drop probability (→ 9)
- define affix-pool contents (→ 3)
- save anything (this system is read-only and has no slice)

**Bidirectional consistency debts (all seven downstreams are unwritten, so every item below is a debt, not a completed item):**
- When 6, 7, 10, 15 and 16 are written, each must point back to this system in its Dependencies and restate the interfaces above.
- **If any of them introduces an enemy field outside this system** (e.g. 6 wants a `critChance`), it must come back here to change `EnemyRow`, not add it in combat code.
- **Systems 3 and 5's debts run the other way**: this system has already back-filled what they asked for — the `enemyArmor` distribution (F1), typical `incomingPEN` (F2), and the stun-enemy distribution (F3). **See the next section, Cross-References; those three are "delivered", not pending.**

## Tuning Knobs

Every value is an **initial value pending Stage A calibration**. Values marked `data file` must be externalised; those marked `constant` are deliberate exceptions.

| knob | current value | source | safe range | too high | too low |
|---|---|---|---|---|---|
| `ARMOR_MIN` | `[3,8,14]` | data file | band 0 2–10, band 1 5–18, band 2 10–25 | penetration pays off in band 0 too; band 0's "penetration is useless" teaching fails | armoured targets disappear; the penetration affix becomes a dead value |
| `ARMOR_STEP` | `[1,2,2]` | data file | 1–3 | within-band climb too steep; floors in one band feel like different chapters | no within-band change; floors read as repeats |
| `ARMOR_MAX` | `[8,16,20]` | data file | see system 5's safe table (20/30/40) | **enters system 5's forbidden zone**: the optimal build flips to "SPD → 0" | penetration and POW too strong; defence builds meaningless |
| `FAMILY_ARMOR` | `brute ×1`, `stalker ×4/5`, `swarm ×1/2` (result floored at 2) | constant | within-floor max/min ratio ≤ 2.0 | `swarm` armour too high → ratio passes 2, "switch targets" becomes a strategy the player has no control surface for | `stalker`/`swarm` hit the floor of 2 → penetration is a guaranteed zero on small mobs |
| `ENEMY_PEN_PROFILE` | `[[0,0,0],[0,100,200],[0,300,0]]` (column order front/flank/rear) | data file | each 0–400 | everyday fights also shave defence; the "boss penetration" line stops standing out | bands 1–2's defence axis is monotone; the "penetration" variation is lost |
| `BOSS_PEN` | `[700,0,400]` | data file | Boss 5: 500–800; Boss 10 fixed 0; Boss 15: 200–600 | Boss 5 makes armour nearly useless and pushes the player wholesale into HP (**that is the endurance wall's purpose, not a side effect**) | `VIT` is useful again on Boss 5; the endurance wall degenerates to "a defence build gets through too" |
| `STUN_PROFILE` | `[[0,600,0],[0,800,800],[400,800,1200]]` (column order front/flank/rear) | data file | 400–1500 ms | RES's marginal value too high; control becomes the main threat | RES becomes a dead stat again (system 5's OQ2 returns) |
| `STAT_MIN`/`STAT_MAX` | see F4 | data file | between-band `hp`/`damage` jump > within-band change (currently 66.7%/63.3% vs 40%); `periodMs` monotonically non-increasing | no chapter feeling between bands; or within-band jump too large | — |
| `LEVEL_CAP_BASE` | 20 | constant | 14–26 | too many band-0 points; build differences drown | too few band-0 points; 2 points per attribute across five is imperceptible |
| `LEVEL_CAP_STEP` | 10 | constant | 6–14 | too many band-2 points; the `dual` wall's feasible region widens (one build clears all) | too few band-2 points; the `dual` wall's feasible region may be empty |
| `BOSS_TO` | `[30,60,40]` s | data file | Boss 5: 20–45; Boss 10: 45–120; Boss 15: 30–60 | more builds survive the endurance wall (it stops discriminating); `dual`'s feasible region widens | the endurance wall needs a thicker health pool; `dual`'s feasible region may be empty |
| `CORROSION_ONSET_SEC` | 20 | constant | 10–40 | corrosion starts too late to be read in a band-2 boss fight | corrosion starts too early; `dual`'s survival leg is near-impossible for a `VIT` build |
| `BOSS_HEAL` | `[0,120,100]` per second | data file | Boss 10: 100–150; Boss 15: 80–130 | the sustain wall becomes unpassable | the sustain wall degenerates into a normal wall (a pure-defence build gets through) |
| `BOSS_HP/DMG/PER` | see the F6 table | data file | per wall | `endurance`: `damage` too high and nobody holds; `sustain`: `hp` too high and TTK exceeds the timeout; `dual`: both legs tighten at once | `endurance`: `damage` too low and anyone holds; `sustain`: `hp` too low and TTK never expires; `dual`: the feasible region explodes |
| `BOSS_ARMOR` | `[0,12,9]` | data file | per wall, 0–20 | shaves `playerDamage`; the `sustain`/`dual` net-output legs tighten | the net-output legs loosen and both walls drift towards "can hurt it, done" |

### Knobs that interact

1. **`ARMOR_MAX`, system 5's safe table and system 3's `PEN_RATE` are mutually locked.** Raising `ARMOR_MAX` can flip system 5's optimal build (forbidden zone); if `PEN_RATE` does not rise with it, penetration only pays off at the high end. **Changing one requires re-running F1's crossover alignment and system 5's F6 non-collapse proof.**

2. **`LEVEL_CAP_STEP` and `BOSS_HEAL` are mutually locked.** A higher cap → higher player DPS → the sustain wall needs more regen to keep "a pure-defence build can't pass". **This is the price of the strict inverse: the point budget and the walls' margins pull on each other.** If Stage A finds band-2 points can actually clear 120 regen, raise `BOSS_HEAL` first — do not lower `LEVEL_CAP_STEP` (lowering it tightens Pillar 6's cap).

3. **`ARMOR_MIN/STEP` and `ENEMY_PEN_PROFILE` push defence in opposite directions.** High-armour monsters + high incoming penetration = double shave, and the player feels "defence is completely useless". **Band 2's `flank` already carries 300 incoming penetration; if `ARMOR_MAX` rises too, band 2 becomes "only HP matters".**

4. **`BOSS_PEN` and `BOSS_TO` are mutually locked.** For **Boss 5** this is the tightest link: higher penetration → larger `hitTaken` → more `maxHp` needed to survive `timeoutSec`. **Boss 5's 700 with a 30-second window is a verified combination (`tank` takes 598 of 750, 25% margin); changing either requires re-running F6's three witnesses.**

5. **`STUN_PROFILE` and system 5's `CC_K/CC_CAP` are mutually locked.** This system decides "is there control, and how long"; system 5 decides "how much RES shaves". **This system does not tune `CC_K/CAP`** — those are system 5's knobs, pointed to here.

6. **`CORROSION_ONSET_SEC` and `BOSS_HEAL` are mutually locked on the `dual` wall.** Earlier corrosion → shorter effective survival → either lower `healPerSec` (loosen the output leg) or lower `bossDamage` (loosen the survival leg). **Boss 15's 20 s / 100 regen / `damage` 20 is a verified combination (`duel` net TTK 31.1 s, holds the full 40 s); changing either requires re-running F6.**

> **Independence from the art bible's knobs.** Silhouette topology (principle two) changes with no numeric knob — only with `axis`, and `axis` is a **structural field**, not a knob. **This is deliberate: if a silhouette could change with a rebalance, the "I test endurance" the player read would become a lie after one tuning pass.**

## Visual/Audio Requirements

**This system emits no pixels; it emits the semantics that make pixels mean something.** The art-director view has exactly one landing point: `axis`.

| visible thing | owner | this system's responsibility |
|---|---|---|
| Boss silhouette topology | 23/24 + art-bible principle two | supply `axis`, which has **exactly three values** |
| Boss light array (the only inter-floor difference) | 23 + art-bible principle three | supply "which floor is a boss floor" (presence/absence of `bossId`) |
| Depth-band colour temperature | 24 + art-bible §4.4 | supply `bandIndex` (each band maps to several temperature bands; the mapping belongs to 24) |
| Light-pool layout | 24 + art-bible principle three | supply `poolLayout`'s abstract values |
| Terrain-hazard readable signal | 10/23 | supply only `hazard`'s enum value |

**Art-bible principle two mapped to this system (this section's only discretion):**

| `axis` | silhouette vocabulary | proportion | reading |
|---|---|---|---|
| `endurance` | solid thick block (principle two's defensive vocabulary) | **wide, low, the largest horizontal proportion** | "a wall you cannot punch through" — I test whether you hold |
| `sustain` | tall, soft, ring-repeating, high centre of gravity, large negative space | principle two's original proportion | "you can't hurt it, it's regenerating" — I test your output |
| `dual` | **both vocabularies present at once**: solid thick block + outer ring | overlaid, block width halved relative to `endurance` | "the last question, both are tested" |

> **`endurance` and `dual` introduce no third shape language.** `endurance` reuses principle two's defensive block, distinguished by **proportion** (wider, lower); `dual` is an overlay of the two existing vocabularies (see §R7's ruling). **If art finds either unreadable in implementation, art-bible principle two changes, not this table** — demoting `dual` to one of the two would break Pillar 4 condition 2's mutual inverse on the third wall, and giving `endurance` a new shape would break the `axis` ↔ silhouette one-to-one.

**Three prohibitions this system places on art:**

1. **The silhouette must not be distinguished by colour.** Art-bible §4.2.1 forbids red in the world layer, and the colour-blind table requires "no marker carried by colour alone". **`axis` must project as a topological difference, never a hue difference** — otherwise colour-blind players and players on a dimmed screen lose the question.
2. **A boss floor's light array does not vary in count by depth band.** The light array is the single "this is a boss floor" signal (§6.3 prop density: exactly one array on a boss floor); one extra array would read as "there is something else here".
3. **`hazard` gets no independent visual effect.** Band 1's narrowness and band 2's corrosion are made readable by **the change in light-pool spacing** (art-bible §4.4's `spacingMultiplier`), with no new particles or screen effects — art-bible principle one sets the world-layer brightness ceiling and the element count. **`spacingMultiplier` is art-bible §4.4's field and is not redefined here**; `poolLayout.spacingMultiplier` merely references it on a row (the old text defined it in two places; the duplicate is deleted).

**Audio**: this system produces no sound. The sound acknowledgements at the boss check, failure and breakthrough belong to system 30 (audio-state-cues), triggered by the `BossChecking`/`BossFailed`/`BossPassed` states — **those are systems 15/16's states, not this system's.**

## Game Feel

**`Core`-category systems are not required to have this section, and this system genuinely has no feel.** No input, no timing, no feedback moment. Feel belongs to system 6 (combat rhythm) and 15 (the moment of submitting).

The one feel-adjacent thing is **the pacing across floors**: `levelCap`'s jumps between bands plus F4's numeric jump together decide whether crossing floor 6 and floor 11 feels like "entering a chapter". **The criterion is perceptual and cannot be automated**: after crossing, at the first encounter, the player should be able to say "they're tougher" within 3 seconds, rather than "where am I now". **Only Stage A playtesting can judge this; it is recorded as a playtest item in §Open Questions.**

## UI Requirements

**This system has no player-facing interface.** It renders no screen; its only effect on UI is data supply:

| UI element | owner | what this system supplies |
|---|---|---|
| The diagnosis screen's "failed axis" | 17 + 25 | `axis` and which entry of `checks[]` failed — **17 translates that into text; this system supplies no copy** |
| Depth display ("Floor N") | 21 + 25 | the current floor (held by 16/20; this system only supplies the 15 floors' legality) |
| The return panel's floor scalar | 21 | the floor count; **this system only guarantees "floor" has 15 legal values** |
| The gear panel's "penetration yields nothing" hint | 25 | **none** — system 3's OQ7 already ruled that hint a static rule statement that needs no per-target `enemyArmor` |

> **The diagnosis screen's copy does not belong to this system.** What this system provides is **which entry of `checks[]` is false** (`survival` / `ttk` / `heal`, one or more); 17 turns that into "the boss's penetration went through your defence" or "it regenerates faster than you can press". **This is where C-2's evidence field lands: without the per-check results from this system, 17 can only output "you lost".**

## Cross-References

| reference | to whom | specifically what |
|---|---|---|
| F1 armour distribution | `design/gdd/attributes-and-derived-stats.md` Tuning Knobs §5 | lands its safe caps (20/30/40) and OQ1 |
| F2 `incomingPEN` | `design/gdd/attributes-and-derived-stats.md` §R5 / §Dependencies | lands its `[0,0.90]` obligation and the latter half of OQ4 |
| F3 stun enemies | `design/gdd/attributes-and-derived-stats.md` §OQ2 / §Dependencies | lands "at least one control enemy per band", and exceeds it in band 0 |
| F1 ↔ `PEN_RATE` | `design/gdd/item-and-affix-model.md` §F3 / Tuning Knobs item 1 | crossover `A* = 12.5` lands in the middle of band 1's range; **the `0.056` error is corrected to `0.119`** |
| F5 `levelCap` | `design/gdd/game-concept.md` §settled 2026-11-24 item 4; `systems-index.md` system 4 row | `20 + 10 × bandIndex` |
| R7 the three walls' axes | `design/gdd/game-concept.md` Pillar 4 condition 2 (**rewritten 2026-12-01 to three axes**) / Pillar 5; `design/art/art-bible.md` principle two | endurance vs sustain inverse + a dual third wall |
| R9 hazard ownership | `design/gdd/game-concept.md` §settled 2026-11-24 item 3 | band 0 none / band 1 narrow / band 2 corrosion (armour-shaving) |
| R10 `lootBand` | `design/gdd/item-and-affix-model.md` §F2 | rarity and pool depth by band |
| R3 enemies never use the five attributes | `design/gdd/attributes-and-derived-stats.md` §Detailed Design consumption table | the wall's constructive check |
| unreadable-silhouette risk | `design/art/art-bible.md` §1 principle two, §3.2 | `endurance`'s wide-low proportion and `dual`'s overlay awaiting art confirmation |
| `UnknownFloorError` ownership | `design/gdd/state-envelope-and-migrations.md` C-4 `DecodeResult` | it is a **data-load error and does not enter `FailureReason`**; see §Edge Cases |

## Open Questions

| # | question | owner | target |
|---|---|---|---|
| OQ1 | **F6's three wall value sets (`endurance` 0/30/1300, `sustain` 1500/14/1200/heal120, `dual` 400/20/1300/heal100) were found by script enumeration over a 161-point sampled grid and are unverified under real numbers.** The grid is sampled at steps of 4/6/8 with `RES ∈ [8,60]`, not continuous; `PEN = 0` is a conservative assumption. Any Stage A parameter drift could flip a conclusion. | systems 15 + this one | Stage A balance pass, debug time-skip wall by wall |
| OQ2 | **Is the `levelCap` curve (20/30/40) too loose or too tight?** The criterion is "normally clearing a band lands at 70–90% of the cap". Too loose → waiting still works (Pillar 6 fails); hitting the cap → the cap itself is a wall. | systems 7 + this one | Stage A, debug time-skip |
| OQ3 | **Are the `dual` overlay (solid block + outer ring) and `endurance`'s wide-low proportion readable at 48–72 px as two different walls, rather than "three fat blobs"?** Art-bible principle two defines two vocabularies; `endurance` uses proportion, `dual` uses overlay, and both are new readings. **Also: `design/art/art-bible.md` lines 53 and 194 still call this vocabulary 「破甲型」 (penetration type) — the name no longer matches the data (there is no penetration wall). That file was outside this change's approved scope, so it is untouched; art-director must rename it during the silhouette spike (suggested 「耐力型／防御型」), or the art document and the `axis` enum will speak different languages.** | 23/24 + art-director | silhouette spike before Stage B (including the two art-bible renames) |
| OQ4 | **Is `axis` limited to three values?** If Alpha's 100 floors need more wall types (e.g. a "control" type), that introduces a fourth axis and a third silhouette. | this system + the concept | Alpha design (100-floor extension) |
| OQ5 | **Do `encounterWeights` guarantee every band's every `slot` is actually met?** If band 2's `flank` weight is 0, all of band 2's incoming penetration disappears; if band 1's `rear` is 0, its 200‰ penetration never appears. | system 10 | when system 10's GDD is written |
| OQ6 | **Does F4's stat template require `HP` to be maxed between bands?** F4's boundary analysis asserts "if the player's HP doesn't rise with the band, band 2's 28 damage against 100 HP is 4 hits". That places an implicit requirement on system 3's gear budget and system 12's point distribution and needs back-filling. | systems 3 / 12 / 5 | when system 12's GDD is written |
| OQ7 | **This system was made a full GDD (user decision 2026-11-30), overriding the concept doc's line 645 "system 4 gets only a quick-spec".** The concept's Stage A six-GDD list needs back-writing, or the next reader will act on the old list. | the concept doc | next concept revision |
| OQ8 | **`data/config.json` currently has only `seed/volume/speed`, and `seed` is a bare number, not the `{value,...}` shape this file requires.** All of this system's `data file` knobs **currently exist in no data file** — under `data-files.md`'s "no orphan data entries" rule, the first floor-code story must land them (including `FAMILY_ARMOR`, `FAMILY_STAT`, `CORROSION_ONSET_SEC`). | the implementation story | first floor story |
| OQ9 | **Cross-floor perception ("crossing floor 6 feels like a new chapter") cannot be automated.** It depends on F4's numeric jump + `levelCap`'s jump + the colour-temperature bands; whether the three together are perceptible can only be answered by playtesting. **The third of those does not currently exist**: art bible §4.4's temperature bands span 10 floors each, so floor 6 has no colour shift — only floor 11 does. **Floor 6's chapter has no visual carrier at all** (a [RECOMMENDED] from this review, unresolved). Two ways out: change §4.4 to 5-floor bands (art-director's call, outside this system's authority), or accept that floor 6 leans on the numeric jump and `levelCap` alone and recalibrate the 70–90% criterion. | UX / art-director / this system | first 30 minutes of Stage A playtesting |
| OQ10 | **The `endurance` wall has no counterpart sentence in the concept's original Pillar 4 condition 2.** The verified concept read 「penetration type (DEF useless) vs sustain type (DPS cannot beat the regen)」; this GDD changes it to 「endurance type (hold on) vs sustain type (out-pace the regen)」. **Pillar 4 condition 2 was rewritten in step on 2026-12-01**, but that rewrite's consequence — "penetration drops from a wall mechanic to a band-2 everyday threat" — needs `/consistency-check` to confirm it does not weaken the diagnosis screen's 「penetration went through your defence」 narrative. | the concept / system 17 | next consistency check |
| OQ11 | **The `endurance` wall turns Boss 5 into "a wall you cannot kill", which a player may read as "this wall has no output requirement".** In fact it requires surviving `timeoutSec` — pure output (`glass`) dies in 7.8 s of 30. **Whether that reading makes players think "unkillable = impassable"** must be confirmed in Stage A with debug tools that the player can recognise "hold on and you win". | UX / system 15 | Stage A playtest |

## Acceptance Criteria

**Each of the 12 rules (R1–R12) and 6 formulas (F1–F6) has at least one criterion.** Marked 〔Unit〕 can be closed by this system's unit tests; 〔Integration〕 depends on unwritten downstreams and **cannot be closed by this system**; 〔Stage A〕 needs real numbers or playtesting and **can only be recorded as pending at the GDD stage, never claimed as passing**.

### Data structure and loading (R1–R5, R11, R12)

1. **GIVEN** a legal 15-row `FloorDefinition` and 3-row `BossDef`, **WHEN** loaded, **THEN** 15 floor objects and 3 boss objects result, with exactly one floor resident at a time. 〔Unit〕
2. **GIVEN** a floor table (which by R5 contains no functions), **WHEN** deep-copied with `structuredClone`, **THEN** the JSON serialisation is byte-identical before and after. 〔Unit〕
3. **GIVEN** any `EnemyRow`, **WHEN** checking its types, **THEN** all 9 fields pass (`enemyId`, `family`, `slot` strings; the other 6 integers), with `incomingPEN ∈ [0,900]`, `armor ≥ 2`, `hp ≥ 1`, `damage ≥ 1`, and `periodMs`/`stunMsBase` non-negative integer milliseconds. 〔Unit〕
4. **GIVEN** the 30-ish `EnemyRow`s (2–3 per floor), **WHEN** checking every `family` and `slot`, **THEN** `family ∈ {brute, stalker, swarm}` and `slot ∈ {front, flank, rear}`. 〔Unit〕
5. **GIVEN** any `EnemyRow`, **WHEN** checking its key set, **THEN** it contains **none** of `POW/SPD/RES/VIT/HP` (none of the five attribute names appears in an enemy row). 〔Unit〕
6. **GIVEN** any floor's data row, **WHEN** checking `poolLayout`, **THEN** it contains no pixel field (no `x`/`y`/`px`/`screenX`). 〔Unit〕
7. **GIVEN** any offline-relevant field, **WHEN** checking its units, **THEN** `periodMs`, `stunMsBase`, `healPerSec`, `resolveTimeoutSec` are all integers (no floats, no fractional seconds). 〔Unit〕

### Boss axis and check agreement (R6, R7, F6)

8. **GIVEN** a `BossDef`, **WHEN** `axis = endurance` and `hp ≠ 0`, **THEN** the load is rejected with a named error. 〔Unit〕
9. **GIVEN** a `BossDef`, **WHEN** `axis ∈ {sustain, dual}` and `healPerSec = 0`, **THEN** the load is rejected with a named error. 〔Unit〕
10. **GIVEN** a `BossDef`, **WHEN** `axis ∈ {sustain, dual}` and `hp = 0`, **THEN** the load is rejected with a named error. 〔Unit〕
11. **GIVEN** a `BossDef`, **WHEN** `checks[]` disagrees with the family constructed from `axis`, **THEN** the load is rejected and the error names both `axis` and `checks`. 〔Unit〕
12. **GIVEN** a `BossDef`, **WHEN** `checks[]` contains a string outside `survival`/`ttk`/`heal`, **THEN** the load is rejected and every unknown entry is listed. 〔Unit〕
13. **GIVEN** Bosses 5/10/15, **WHEN** reading `axis`, **THEN** they are `endurance` / `sustain` / `dual` respectively. 〔Unit〕
14. **GIVEN** Boss 15, **WHEN** evaluating `checks[]`, **THEN** `heal`/`ttk`/`survival` must all be true to pass (any false is a fail). 〔Unit, integrated in 15〕

### `enemyArmor` distribution (F1 — answers system 5's OQ1 and system 3's premise)

15. **GIVEN** F1's parameters, **WHEN** evaluating `brute` armour per floor, **THEN** band 0 falls in `[3,7]`, band 1 in `[8,16]`, band 2 in `[14,20]`, with medians **`5/12/18`**. 〔Unit〕
16. **GIVEN** any floor's full set of `family` values, **WHEN** comparing its highest and lowest armour, **THEN** the ratio is **≤ 2.0**. 〔Unit〕
17. **GIVEN** system 3's `PEN_RATE = 0.08`, **WHEN** computing the crossover `A* = 1/0.08 = 12.5`, **THEN** `A*` falls inside band 1's `brute` range (`8 < 12.5 < 16`), i.e. penetration in band 1 both loses and gains. 〔Unit〕
18. **GIVEN** every armour value in band 0, **WHEN** compared with `A* = 12.5`, **THEN** all are below `A*` (penetration is a negative asset in band 0). 〔Unit〕
19. **GIVEN** any floor in F1, **WHEN** its armour is compared with system 5's safe caps, **THEN** it does not exceed the cap (20/30/40). 〔Unit〕
20. **GIVEN** `ARMOR_MAX` raised to system 5's safe cap, **WHEN** system 5's F6 is re-run, **THEN** the optimal build flips between the two boundaries — **this item can only be closed by system 5**. 〔Integration〕

### Incoming penetration and stun enemies (F2, F3 — answer system 5's OQ4/OQ2)

21. **GIVEN** F2's parameters, **WHEN** checked item by item, **THEN** all `incomingPEN ∈ [0,900]`, with Boss 10 at 0, Boss 5 at 700 and Boss 15 at 400. 〔Unit〕
22. **GIVEN** a player with `VIT 10` meeting Boss 5, **WHEN** computing `DRpermille`, **THEN** it drops from `166` (`10/60`) to `56` (`3/53`), a gap of **≥ 100 per-mille**. 〔Unit〕
23. **GIVEN** bands 0/1/2, **WHEN** counting entries `> 0` in `STUN_PROFILE`, **THEN** they are **1/2/3**, and the matching `stunMsBase > 0`. 〔Unit〕
24. **GIVEN** a player's `RES` raised from 8 to 20 against a 600 ms stun, **WHEN** `stunMs_eff` is computed with system 5's F7 integer-safe form, **THEN** it drops from `500 ms` to `400 ms` (a 100 ms gap). 〔Unit, depends on system 5's F7〕

### Stat template and `levelCap` (F4, F5, R4, R8)

25. **GIVEN** F4's parameters, **WHEN** evaluating `brute` `hp`/`damage` per floor, **THEN** both are monotonically non-decreasing and the within-band change is **+40.0%**. 〔Unit〕
26. **GIVEN** any band boundary, **WHEN** comparing the band's last floor with the next band's first, **THEN** the `hp` and `damage` jumps are **strictly larger** than the within-band change (`hp` +66.7%/+63.3%, `damage` +42.9%/+42.9% vs +40.0%). 〔Unit〕
27. **GIVEN** all 15 floors' `periodMs`, **WHEN** compared floor by floor, **THEN** it is monotonically non-increasing (equality allowed). 〔Unit〕
28. **GIVEN** a `floor`, **WHEN** computing `bandIndex`, **THEN** `bandIndex = floor((floor−1)/5)`, floor 5 belongs to band 0 and floor 6 to band 1, with no boundary swing. 〔Unit〕
29. **GIVEN** bandIndex 0/1/2, **WHEN** computing `levelCap`, **THEN** they are 20/30/40 with 19/29/39 spendable points. 〔Unit〕
30. **GIVEN** a band normally cleared, **WHEN** the player's level is recorded, **THEN** it falls at **70–90%** of `levelCap` — **this item can only be closed by Stage A's debug time-skip**. 〔Stage A〕

### The three walls' strict inverse (F6)

31. **GIVEN** `tank` (24/12/20/30/75, 161 points) against all three walls, **WHEN** evaluated, **THEN** it passes Boss 5 (598 damage over 30 s vs `maxHp` 750) and fails Boss 10 and Boss 15 (net output negative on both). 〔Unit·depends on system 5's formulas〕
32. **GIVEN** `glass` (70/50/15/10/16, 161 points) against all three walls, **WHEN** evaluated, **THEN** it passes Boss 10 (net TTK 9.0 s ≤ 60 s, taking 84 < 160) and fails Boss 5 (667 > 160) and Boss 15 (corrosion kills it at 11.7 s, failing the `survival` leg). 〔Unit·depends on system 5's formulas〕
33. **GIVEN** `duel` (36/42/9/10/64, 161 points) against all three walls, **WHEN** evaluated, **THEN** it passes Boss 15 (net TTK 31.1 s ≤ 40 s, holding the whole window) and fails Boss 5 and Boss 10. 〔Unit·depends on system 5's formulas〕
34. **GIVEN** `balanced` (40/30/24/30/37, 161 points), **WHEN** evaluated against all three walls, **THEN** all three fail — **spending points evenly is not any wall's answer**. 〔Unit·depends on system 5's formulas〕
35. **GIVEN** the 161-point build grid (`POW` 12–120 step 4, `SPD` 10–50, `VIT` 10–108 step 6, `HP` 10–150 step 6, `RES` filling the remainder within `[8,60]`, ≥ 11 000 builds), **WHEN** evaluating all three walls by F6, **THEN** the sets passing B5, B10 and B15 are **pairwise disjoint**, and the triple intersection is empty. 〔Unit·depends on system 5's formulas〕
36. **GIVEN** Boss 15's feasible region (≥ 20 grid points at 161), **WHEN** enumerating it, **THEN** it contains **no** purely offensive or purely defensive build (i.e. none with `POW+SPD ≥ 140` or `VIT+HP ≥ 140`) — **if it did, "dual" would be a misnomer**. 〔Unit·depends on system 5's formulas〕
37. **GIVEN** any of the three walls' parameters drifting ±10% towards the safe range's edge, **WHEN** AC31–34 are re-run, **THEN** the inverse still holds — **this item can only be closed by Stage A under real numbers**. 〔Stage A〕

### Load-time validation and failure paths (R6, Edge Cases)

38. **GIVEN** a save floor larger than the table length, **WHEN** `setFloor` runs, **THEN** a named `UnknownFloorError(floor)` is thrown, not clamped to the last floor; **and the error does not enter system 1's `DecodeResult`**. 〔Unit〕
39. **GIVEN** `floor % 5 = 0` with no `bossId`, or `floor % 5 ≠ 0` with a `bossId`, **WHEN** loaded, **THEN** rejected with a named error. 〔Unit〕
40. **GIVEN** two floors referencing the same `bossId`, **WHEN** loaded, **THEN** rejected and both floor numbers reported. 〔Unit〕
41. **GIVEN** a floor with all-zero `encounterWeights`, **WHEN** loaded, **THEN** rejected and the floor number reported. 〔Unit〕
42. **GIVEN** a floor's `slot` weight set to 0 (e.g. band 2's `flank`), **WHEN** loaded, **THEN** a **named warning** is emitted (with floor number and slot) but the load **is not rejected**. 〔Unit〕
43. **GIVEN** `poolLayout.poolsPerScreen` outside art bible §4.4's per-band range (band 0: 8–10, band 1: 7–9, band 2: 6–8) or above §6.3.1's 9-element cap, **WHEN** loaded, **THEN** a **named warning** is emitted (with floor number, actual value and both bounds) but the load **is not rejected**. 〔Unit〕
44. **GIVEN** an attempt to hot-modify the table after `Loaded`, **WHEN** written, **THEN** rejected by the freeze (changing the table requires a restart). 〔Unit〕
45. **GIVEN** any `FloorDefinition` row, **WHEN** checking its field set, **THEN** it has exactly the 12 fields R2 lists and no extra keys. 〔Unit〕

### Cross-system contracts (Integration)

46. **GIVEN** system 6 written, **WHEN** its combat code is checked, **THEN** enemy numbers are read only from `EnemyRow`, with no hardcoded monster constants. 〔Integration〕
47. **GIVEN** system 7 written, **WHEN** its level code is checked, **THEN** levels stop at this system's `levelCap`, and the post-cap XP destination is defined. 〔Integration〕
48. **GIVEN** system 10 written, **WHEN** its hazard implementation is checked, **THEN** there is exactly one implementation, and offline (18) and the live loop call the same function; `CORROSION_ONSET_SEC` and the halving factor are read from F6, not redefined. 〔Integration〕
49. **GIVEN** system 15 written, **WHEN** `resolveBoss` is checked, **THEN** it evaluates `checks[]` rather than inventing check expressions, and its rounding matches F6 (`hitsIn` floors; the corrosion boundary belongs to `pre`). 〔Integration〕
50. **GIVEN** system 17 written, **WHEN** its diagnosis screen is checked, **THEN** it translates `survival`/`ttk`/`heal` into three readable sentences and depends on no check name outside that vocabulary. 〔Integration〕

### Known risks (recorded honestly)

- **AC31–36 are the result of scripts written for this review following system 5's formulas, not a running game.** `src/game/` currently has only `rules.ts` and `save/`, with no player derived-stat code — the "player damage / attack speed / mitigation" in these checks were rewritten in the script from system 5's formulas, **not imported from system 5's implementation**. If the two diverge, AC31–34's conclusions follow.
- **AC35's grid is sampled** (steps of 4/6/8, `RES ∈ [8,60]`), **not continuous**. "Empty intersections" holds on those 11 000 points, not as a theorem.
- **`PEN = 0` is a conservative assumption.** Builds with a penetration affix raise `playerDamage`; AC31–34 carry no PEN, so their "pass" conclusions are conservative and their "fail" conclusions are loose. **With PEN in real play the inverse margin may be narrower**, and Stage A must re-run with PEN.
- **AC30 and AC37 cannot be closed at the GDD stage**; they need Stage A's debug time-skip.
- **`axis` has three values while the art bible defines two silhouette vocabularies.** `endurance` uses proportion and `dual` uses overlay; neither adds a vocabulary, but both are new readings. If 23/24 judge them unreadable in implementation, the answer is to return to §R7's ruling, not for art to privately add a third shape — that would break the one-to-one mapping between `axis` and silhouette.
- **The `endurance` wall's "cannot be killed" is a data sentinel (`hp = 0`), not an engine feature.** If system 15 or 6 reads `hp = 0` as "zero-health target = instant kill", the test will see this wall "pass in a flash". **The load-time validation (AC8) is the only defence and must be the first thing implemented.**
