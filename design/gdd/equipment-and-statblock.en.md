# Equipment and StatBlock

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-03
> **Last Verified**: 2026-12-03
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-12-03 — F1's no-rollback reason is now grounded in the anti-pillar; F2's never-submitted case is recorded as a mandatory path for every new save
> **Implements Pillar**: Pillar 5 "the boss is a test of **the build you last submitted**" (primary) + Pillar 4 "your build is the answer, every choice has a cost"

## Summary

This system folds "the three equipped items + allocated points + base" into one **final-attribute** `StatBlock` — one integer per attribute, plus a penetration permille. It is the sole fold point (C-2, 2026-12-25). It also holds two snapshots: what is currently worn, and what was last submitted to a boss. The latter is Pillar 5's entire vehicle.

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `attributes-and-derived-stats` (5), `item-and-affix-model` (3)

## Overview

Concept line 33 says what truly belongs to the player is not execution but **judgement** — "which item to equip, which attribute to allocate, who the companion follows". This system is the executing mechanism for the **first** of those.

It does three things:

1. **Compose.** For each equipped slot it calls system 3's `deriveAffixes`, sums the affixes, **then adds `BASE_ATTRS` and `points × POINT_VALUE`**, producing the final five attributes `flat` and `PEN_permille`. It **does not compute derived values** (`damage`/`atkPeriodMs`/`maxHp`/`DR`) — those belong to system 5.
2. **Hold two snapshots.** `currentBuild` is what the player wears right now; `submittedBuild` is the one frozen the last time they pressed "submit and retry". **The boss tests the latter.** This is Pillar 5's mechanical core: "the auto party fights with **the build you last submitted**; if it loses, **the build is wrong**".
3. **Enforce three invariants.** The three items are all distinct; wearing nothing is a legal state (contributes 0); two compositions of the same input must be deeply equal.

**Why two snapshots are mandatory.** With only one live build, the moment the player swaps gear the boss currently running would swap answers too — that would make the "submit" action meaningless, and Pillar 5's whole hook ("a corrected build must pass within ≤2 attempts", concept line 193) hangs on that action. Freezing makes "the last answer" testable (system 15), diagnosable (system 17), and narratable by the return summary (system 21).

**In the MVP `pct` is always 0.** System 5's F5 has a multiplier term `Σpct`, but percentage affixes are introduced only in Alpha (system 3's Edge Cases state `Σpct = 0` in the MVP). So this system's `StatBlock` **keeps a `pct` field in its shape but it is always 0** — shape complete, implementation simplest, and in the MVP `flat` is directly the final attribute. This is not over-engineering: if the field were not reserved now, introducing percentages in Alpha would change the `equip` slice's shape, and that is a save migration.

**This system does not generate gear (→ 3), does not compute derived values (→ 5), does not drop loot (→ 9), does not handle bag capacity (→ 19), does not judge bosses (→ 15).** It **computes the final attributes** (after C-2), and that is its only expansion of duty.

## Player Fantasy

**Positioning `[A] the player feels it directly`**. `Category: Gameplay`, routed through `/design-system` on the **Character systems (stats, archetypes)** row: primary `game-designer`, supporting `art-director` (visual legibility of builds), `systems-designer` (composition formula). Has passed the `creative-director` lens.

**Fantasy in one line**: **"This is the answer I handed in last time. Now let's see if it was right."**

**Player moment**: back, opening chests, a weapon with different affixes drops. It and the worn one are both "useful" — one has more strength, one is faster. The player works out the hit counts: to fight Boss 10 (which heals) you need DPS, so the faster one is closer; but to fight Boss 5 (unkillable, you only have to last 30 seconds) you need HP, and the strength one is no help. They equip it, press submit, and watch the auto party go in with **the new answer**.

**Why the anchor is "handed it in" rather than "worked it out"**: working it out is just a process, and every idle game has one. **The time gap of "last submitted"** is what is unique here — it turns a gear swap into a **falsifiable judgement**. Without that gap, the player swaps and instantly knows the result; that is not judgement, it is trial and error.

> The `creative-director` lens flagged the candidate "I worked it out" as at risk of sliding toward "farming gear": if "worked out something stronger" only means "higher rarity", the player is not judging, they are picking from a ranking — and Pillar 4 condition 1 explicitly rejects "uniformly bigger". The primary anchor must therefore be "I handed it in", not "I worked it out".

**The three anchors and what was traded away**:

| Anchor | Kept? | Reason |
|---|---|---|
| "I worked it out" | ⚠️ **a means, not the primary anchor** | it is the process of judgement; alone it degenerates into "pick the higher rarity" |
| "I handed it in" | ✅ **primary anchor** | the only moment that makes "judgement" real; the emphasis of concept line 189 |
| "It fell" | ✅ secondary anchor (feedback) | the result, but its presentation belongs to systems 15/21 |

**What the fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| Submission must **freeze** a copy, not timestamp | R2: `submittedBuild` is an independent snapshot |
| Post-submission gear swaps must **not** affect the running boss | R2: only `submit()` changes `submittedBuild` |
| Both snapshots must be **readable** for diagnosis | system 17 reads `submittedBuild`, 25 reads `currentBuild` |
| Empty slots must be legal | otherwise a new player has no build to submit, and the fantasy fails from the first second |

**What this fantasy does not promise**:

> It does **not** promise "swap and win". Pillar 5's design test is "**a corrected** build passes within ≤2 attempts" (concept line 193) — a wrong correction fails too. This system only guarantees **that the tested build is the one you handed in**, not that it was right.

**Reference games**: similar to Darkest Dungeon's party-composition check, but there combat is continuous; similar to an MMO "gear score", but there an objective optimum exists. This game deliberately has **no objective optimum** — that is the whole of Pillar 4 condition 1, and why system 3's budget is constant.

## Detailed Design

### Core Rules

**R1 — `StatBlock` is this system's only output shape, and `flat` is the final attribute value.**

```ts
interface StatBlock {
  flat: { POW: int; SPD: int; RES: int; VIT: int; HP: int };  // final five = base + Σgear + points×POINT_VALUE
  pct:  { POW: int; SPD: int; RES: int; VIT: int; HP: int };  // Σpct permille, always 0 in the MVP
  PEN_permille: int;                                          // 0 … 900
}
```

**`flat` is no longer "the sum of flat affixes", it is the composed final attribute.** This is the C-2 ruling of 2026-12-25: `compose` is the single fold point for **base + gear + points**, because before it **no system performed that addition** — the wall (15) and floor combat (6) each read a different vector, voiding Pillar 5's "the wall tests the build the party actually uses". The field name `flat` is kept so the `equip` slice shape does not change, but its meaning is **final attribute**, not affix sum.

> **Where `base` comes from.** System 5 remains the owner of `BASE_ATTRS = {POW:12, SPD:10, RES:8, VIT:10, HP:10}` (sum 50); this system **reads** it and does not copy it. System 5's F5 from then on only multiplies and clamps: `attr = clamp(1, floor(flat × (1 + pct/1000)), 200)` — it no longer adds base, or base would be added twice.

**All three fields are defined by this system, but only `flat` and `PEN_permille` have non-zero values in the MVP.** `pct` is a shape placeholder (see Overview) and is always 0 in the MVP, so in the MVP `flat` is directly the final attribute.

> **Why `pct` goes into the shape now.** System 5's F5 is `attr = clamp(1, floor(flat × (1 + pct/1000)), 200)`. If percentage affixes were later added in Alpha with a new `StatBlock` field, that would change the `equip` slice's shape → one save migration (envelope C-2). Reserving an always-0 field costs one `int[5]` and saves a migration.

**R2 — Two snapshots; only `submit()` changes the second.**

```ts
interface EquipSlice {
  equipped: { weapon?: Item; armor?: Item; charm?: Item };
  submittedBuild: SubmittedSnapshot | null;   // null = never submitted
}

interface SubmittedSnapshot {
  block: StatBlock;         // the composition result at freeze time
  submittedAt: int;         // Unix seconds (for diagnostics and the summary)
}
```

| Operation | Changes `equipped` | Changes `submittedBuild` |
|---|---|---|
| `equip(slot, item)` | ✅ | ❌ |
| `unequip(slot)` | ✅ | ❌ |
| `submit()` | ❌ | ✅ freezes the current `compose(equipped, points)` |

> **`submittedBuild` stores a `StatBlock`, not an item reference.** If it stored item references, "the submitted build" would follow the player's later swaps, because it points at the same `Item` objects. **Freezing must be a value copy.** That is also why `SubmittedSnapshot` has no `equipped` field.

> **`submittedBuild` stores a `StatBlock`, not derived combat values.** `damage`/`atkPeriodMs`/`maxHp` are computed by system 5 from the `StatBlock`, then consumed by system 15. Freezing at the `StatBlock` layer leaves the risk "the same answer computes differently under different versions of system 5" present but contained — the save locks the reactive **input**, not the **output**.

**R3 — Composition is a pure function, and the single fold point.**

```ts
compose(equipped, points, deriveAffixes) -> StatBlock
```

For each of the three slots it calls `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec)` once, sums the results attribute by attribute, **then adds `base` and `points × POINT_VALUE`**:

```
flat[attr] = BASE_ATTRS[attr]
           + Σ over equipped slots of (derived[attr] ?? 0)
           + points[attr] × POINT_VALUE
pct[attr]  = 0                                  // MVP
PEN_permille = min(900, Σ over equipped slots of (derived.PEN ?? 0))
```

**`points` and `BASE_ATTRS` are the only two non-gear inputs.** `points` comes from `attribute-points-and-respec`'s `submittedBuild.points` shape (`{POW,SPD,RES,VIT}`, HP is not allocatable), `BASE_ATTRS` from system 5. **`POINT_VALUE = 1`** (C-1 ruling, 2026-12-25).

> **The addition can only happen here, once.** System 5's F5 no longer adds `base` and no longer adds `points` — it only does the `pct` multiply and the `[1,200]` clamp. If 5 also added them, `base` or the points would be counted twice (the double-multiply risk recorded in the old draft's OQ3/X3 is now **eliminated by the signature**: `compose` is the only function that holds base, gear and points at once).

**No clock, no RNG, no cache.** System 3's reverse obligation explicitly requires "system 8 must read gear through `deriveAffixes` and must not cache or recompute it itself".

> **`points` is a value, not a reference.** What is passed in is four integers `{POW,SPD,RES,VIT}`, not a reference to the `levels` or `equip` slice — so `compose` is bit-identical under offline replay, and no caller (15 / 6 / 10 / 25) can use it to write back into a slice.

**R4 — The three items are all distinct.**

`equipped` holds three **different** `Item`s. The same item cannot occupy two slots; a slot cannot hold two items.

**Checkpoints**: `equip(slot, item)` rejects if `item` is already in another slot (`item-already-equipped`). `parse` rejects as `slice-malformed` if two slots point at the same item.

> **Why the same item cannot be worn in two slots.** System 3's slot pools differ, so a weapon in the armour slot is meaningless anyway; but **more importantly, the save shape** — if duplicates were allowed, `equipped` would no longer be the simple "three slots, one each" structure, and would need de-duplication and handling of "does removing one also remove the other". Forbidding duplicates keeps the whole slice simple.

**R5 — Empty slots contribute 0, and are legal.**

`equipped` allows any subset to be empty (including all three). An empty slot produces no affixes, and `compose` needs no special case — it iterates over the slots that exist.

**A new game starts with three empty slots**, and `compose({}, {POW:0,SPD:0,RES:0,VIT:0})` returns a `StatBlock` with **only base** (`POW 12 / SPD 10 / RES 8 / VIT 10 / HP 10`) — unlike the old draft's "all 0": `flat` is now the final attribute, and a new player should have base's 50 points from the outset.

> **If empty slots were illegal, a new player would have no build to submit**, Player Fantasy would fail from the first second, and Pillar 5's "an unchanged build must fail 5/5" could not be tested at the start.

**R6 — `PEN_permille` clamps to 900.**

```
PEN_permille = min(900, Σ derived.PEN)
```

**Measured**: system 3's R7 says "the weapon is the only slot that can produce penetration", so in practice `Σ` has one term, at most 960 (legendary 12 points × 80) → clamped to 900.

**But the clamp is still mandatory.** Reason: `PEN_permille`'s upstream is `deriveAffixes`, and that function's return value is decided by system 3. If system 3 ever widens it (say, giving penetration to charms), this system **must not** assume only one item can produce it. The clamp is a shape-level defence, not a patch for the current data.

**R7 — In the MVP `pct` is always all 0.**

System 3's Edge Cases state clearly: the MVP has no percentage affixes. So in the MVP this system's `pct` is always `{0,0,0,0,0}`.

**But `pct` still takes part in `StatBlock`'s shape**, and `compose` must **write** it (0), not omit it. Omitting it would leave `parse` unable to distinguish "an MVP save" from "a corrupt save with a missing field".

### States and Transitions

`submittedBuild`'s transitions are **one-way and sparse**:

| From | Event | To |
|---|---|---|
| `null` | `submit()` | `{block, submittedAt}` |
| `{block, ...}` | `submit()` | `{block', submittedAt'}` — **wholesale replacement** |
| `{block, ...}` | `equip` / `unequip` | **unchanged** |
| any | dismantling a worn item | **unchanged** (but it must be unequipped first, see E5) |

`equipped`'s transitions are free: any slot can be swapped or unequipped without affecting `submittedBuild`.

> **There is no "roll back to the last submission" transition.** A player who swaps wrongly can swap back themselves, but the system offers no one-click restore. **The reason is not "swapping has a cost"** — in Pillar 4 swapping is free anyway (no currency, no consumable). The real reason: **a one-click rollback would automate judgement**, letting the player retrieve the old answer without understanding what they changed. This is an extension of the anti-pillar "**no auto-equip, no auto-allocation**" (concept line 221) — a rollback is an automatic decision.

### Interactions with Other Systems

**Upstream (2)**:

| System | Provides | How this system uses it |
|---|---|---|
| **3** item-and-affix-model | `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec?)`; `Item` four required fields + optional `spec` | R3 calls it per slot |
| **5** attributes-and-derived-stats | the `base` five-attribute table | **does not read directly** — `base` is added by system 5 in F5 |

**Downstream (5)**:

| System | What it reads | What this system gives |
|---|---|---|
| **5** | `BASE_ATTRS`, `pct` | this system reads `BASE_ATTRS` and folds it into `flat`; F5 only does the `pct` multiply and clamp |
| **15** boss-build-check | the submitted build | `submittedBuild.block` |
| **17** failure-diagnosis | the submitted build + the current build | both, for comparison |
| **18** offline-simulation | replayable pure functions | `compose` |
| **25** vue-panels | the current build | `equipped` + `compose(equipped, points)` |

**The sole writer of the `equip` slice.** Envelope C-4 puts both `equipped` and `submittedBuild` inside the `equip` slice and assigns it to this system — this system is its only author of `make`/`parse`/`migrate`. The outputs of system 12 (allocation) and 14 (stance) **are not written into this slice**: `submittedBuild.block` contains only the gear contribution, and allocation and stance are separate parameters when system 15 assembles the boss input.

> **This one needs the envelope's wording clarified.** C-4 says `submittedBuild` is "the submission snapshot jointly determined by 8's assembly, 12's allocation and 14's stance", which reads as if this system must store a composition of all three. It does not: this system stores **the gear part** (`StatBlock`), allocation belongs to the `levels` slice (owned by system 7), and stance to system 14's own slice. System 15 assembles the three at test time. **This is X2, not yet landed.**

**The shape change this system proposes**:

> **X1 — closed by C-2.** System 8 now really does produce the "five integers" final attribute + `PEN_permille`; system 5's F5 only does the `pct` multiply and the `[1,200]` clamp, and no longer adds `base`. See X1 in Cross-References below.

## Formulas

### F1 — Composition

The compose formula is defined as:

```
compose(equipped, points, deriveAffixes) -> StatBlock

  flat = {...BASE_ATTRS}          # POW 12 / SPD 10 / RES 8 / VIT 10 / HP 10
  pct  = {POW:0, SPD:0, RES:0, VIT:0, HP:0}
  penSum = 0

  for slot in [weapon, armor, charm]:
      if equipped[slot] is absent: continue
      d = deriveAffixes(item.baseId, item.rarity, item.ilvl, item.affixSeed, item.spec)
      for attr in [POW, SPD, RES, VIT, HP]:
          flat[attr] += d[attr]     ?? 0
          pct[attr]  += d.pct[attr] ?? 0      # MVP: always 0
      penSum += d.PEN ?? 0

  for attr in [POW, SPD, RES, VIT]:           # HP is not allocatable
      flat[attr] += points[attr] * POINT_VALUE

  return { flat, pct, PEN_permille: min(900, penSum) }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `equipped` | `{weapon?, armor?, charm?}` | any subset, including all empty | `equip` slice | current gear in the three slots |
| `points` | `{POW,SPD,RES,VIT}` | each ≥ 0, sum ≤ `level − 1` | `equip` slice (shape owned by 12) | allocated points |
| `BASE_ATTRS[attr]` | int | 12/10/8/10/10 | system 5 | base values; **this system reads, does not copy** |
| `POINT_VALUE` | int | 1 | system 12 (C-1) | value per point |
| `item.{baseId, rarity, ilvl, affixSeed, spec?}` | — | system 3 R1 | system 3 | inputs to `deriveAffixes` |
| `d[attr]` | int | 0 … 24 | `deriveAffixes` | one item's flat bonus in that attribute |
| `d.PEN` | int | 0 … 900 | `deriveAffixes` | one item's penetration permille (already clamped to 900 by system 3) |
| `flat[attr]` | int | 1 … 200 | calculated | **final attribute**, same value as system 5's F5 output |
| `flat[attr]` | int | 0 … 72 | calculated | sum of the five attributes' flat bonuses |
| `pct[attr]` | int | 0 (MVP) | calculated | sum of permilles, always 0 |
| `PEN_permille` | int | 0 … 900 | calculated | penetration, after clamping |

**Output Range:** each `flat` item is `[0, 72]` (three items at 24 points all poured into one attribute; `POW` has all three pools, the other four have two each → max 48). `PEN_permille` `[0, 900]`.

**Example:** weapon `{POW:12, SPD:8, PEN:320}`, armour `{RES:16, VIT:8}`, charm `{HP:24}` → `flat = {POW:12, SPD:8, RES:16, VIT:8, HP:24}`, `PEN_permille = 320`.

**Boundaries (all measured):**

| Input | Result |
|---|---|
| three empty `{}` | all 0, `PEN 0` |
| weapon only `{POW:24}` | `flat.POW = 24` |
| three items each `{POW:24}` | `flat.POW = 72` |
| weapon `{PEN:960}` (legendary max) | `PEN_permille = 900` (clamped) |
| hypothetically two items each `{PEN:500}` | `PEN_permille = 900` (**clamp after summing**, not per-add) |

**Invariants:**

```
flat[attr] ≥ 0           ∀ attr            （system 3 makes no negative affixes）
pct[attr]  = 0           ∀ attr            （MVP）
0 ≤ PEN_permille ≤ 900
same equipped twice → deeply equal
summation independent of slot iteration order
```

> **Why `PEN` must be clamped after summing, not after each add.** If clamped per-add, `500 + 500` would become `min(900, 500) = 500` then + 500 → 900; the correct result is `min(900, 1000) = 900`. **The two numbers happen to be the same, but the semantics differ** — per-add clamping loses the information "by how much the total exceeded" partway through. Currently system 3 only lets one item produce PEN, so both spellings agree; **but the moment a second item can, per-add clamping is wrong.** Rule: sum first, clamp after.

### F2 — Submission

The submit formula is defined as:

```
submit(state, now) -> EquipSlice

  snapshot = {
    block: compose(state.equipped, state.points, deriveAffixes),
    submittedAt: now
  }
  return { equipped: state.equipped, submittedBuild: snapshot }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `state.equipped` | see F1 | — | `equip` slice | what is worn at submit time |
| `now` | int | Unix seconds | caller (system 20) | submit timestamp, for diagnostics and the summary |
| `snapshot.block` | `StatBlock` | — | calculated | **value copy**, shares no reference with `equipped` |

**Output Range:** `submittedBuild` goes from `null` to non-`null`, or is replaced wholesale.
**Example:** three empty slots, zero points, submit → `block.flat` is exactly base (12/10/8/10/10), `submittedAt = now`. This is a **legal** first submission.

**Boundaries:**

| Input | Result |
|---|---|
| first `submit()` (`submittedBuild = null`) | establishes the snapshot |
| another `submit()`, build unchanged | wholesale replacement, same `block`, `submittedAt` updated |
| another `submit()`, build changed | wholesale replacement, `block` changes |
| `equip(...)` after `submit()` | `submittedBuild` **unchanged** |
| `unequip(...)` after `submit()` | `submittedBuild` **unchanged** |

**Invariants:**

```
submittedBuild ≠ null  ⟹  submittedBuild.block is a value snapshot
submittedBuild is assigned only inside submit()
no change to equipped changes submittedBuild
```

> **`now` is the only external input.** It is written only into `submittedAt` and **does not take part** in `compose`. This guarantees `compose` is bit-identical under offline replay (C-3) — if a timestamp entered composition, the same gear would compute different results at different moments.

### F3 — Equip/unequip

The equip formula is defined as:

```
equip(state, slot, item) -> EquipSlice | EquipError
  if slot ∉ {weapon, armor, charm}:            return 'invalid-slot'
  if item is already in another slot:          return 'item-already-equipped'
  return { equipped: {...state.equipped, [slot]: item},
           submittedBuild: state.submittedBuild }        # unchanged

unequip(state, slot) -> EquipSlice | EquipError
  if slot ∉ {weapon, armor, charm}:            return 'invalid-slot'
  return { equipped: without(state.equipped, slot),
           submittedBuild: state.submittedBuild }        # unchanged
```

**Boundaries:**

| Input | Result |
|---|---|
| `equip('weapon', item)` with something already there | replace, the old item returns to the bag (handled by system 19) |
| `equip('weapon', item)` where `item` is already in `armor` | `'item-already-equipped'` |
| `equip('weapon', item)` where `item` is already in `weapon` | **legal**, no-op (idempotent) |
| `unequip` an empty slot | **legal**, no-op (idempotent) |
| `equip('ring', ...)` | `'invalid-slot'` |

> **Re-equipping the same item in the same slot is idempotent**, not an error — a player pressing twice should not see an error. **Cross-slot duplication is the error** (R4).

## Edge Cases

### E1 — Snapshot versus formula-version drift

**If system 5's F5 coefficients change** (say `ARMOR_K` from 50 to 40): the frozen `submittedBuild.block` is unchanged, but **the combat values computed with the new formula have changed**.

**Consequence**: the same "last answer" may produce a different boss result before and after the change. The player feels "I did not change my build, why did the result change".

**Handling**: **this is not a defect in this system, it is the real consequence of "lock the input, not the output"**, and must be accepted and recorded. Reason: if this system froze derived combat values (`damage`/`maxHp`), then after a system 5 change the player would see "the HP my build shows" differ from "the HP actually dealt with" — that would be genuinely worse.

**Operational requirement**: coefficients like `ARMOR_K` / `CC_K` / `HP_PER_POINT` are **versioned constants** (system 5's Tuning Knobs already label them so); changing them requires a version bump and a migration. **This system is not responsible for recomputing old snapshots under the new formula** — that would silently rewrite "the answer last submitted".

### E2 — Dismantling a worn item

**If systems 13/19 dismantle an item currently in `equipped`**: this system **does not notice**, and `equipped` points at an item that no longer exists.

**Handling**: **systems 13/19 must require unequipping first.** This is a reverse obligation already recorded by system 3 (its line 470: "if the player dismantles a worn item: this system does not notice. Systems 8/19 must require unequipping first").

**This system's defence**: `parse` cannot validate "is the item in `equipped` still in the bag" — because `equipped` and `bag` are two slices owned by different systems, and **a worn item is not in the bag anyway**. So this defence can only live on system 19's dismantle path.

> **This is the only integrity constraint this system cannot enforce itself.** Recorded here as an obligation on systems 13/19.

### E3 — Reaching a boss having never submitted

**If `submittedBuild === null` and the player reaches a boss floor**: system 15 must **refuse the test**, not treat `null` as an all-zero build.

**Reason**: an all-zero build computes "base attributes + 0", which is **an answer the player never gave**. Treating it as a failure would pollute Pillar 5's "an unchanged build must fail 5/5" — because that attempt was never submitted.

**Handling**: system 15 returns `no-submitted-build`, and system 16's stall detection **does not count it**.

**This system's duty**: `submit()` is always legal (including a three-empty-slot submission), so "never submitted" can only come from "the player has not pressed that button yet", not from an error in this system.

> **This is not an edge case — it is a mandatory path for every new save (CD-GDD-ALIGN F2, 2026-12-03).** A new player walking from floor 1 to floor 5 may never have pressed submit (the button may be unobtrusive, or the player may not realise what it means). So "reaching a boss with `submittedBuild === null`" **will necessarily happen once**, at the moment the player has the least context. **System 25 must proactively prompt for submission before the first boss**, otherwise the player runs into `no-submitted-build` without knowing what they did wrong — that is not judgement, it is a puzzle.

### E4 — Two completely identical items

**If system 9 drops an item whose four fields are identical to the worn one** (same `baseId`, `rarity`, `ilvl`, `affixSeed`, and the same `spec`): they are **two different item instances**.

**Handling**: they may coexist — one worn, one in the bag. **But not worn at the same time** (R4 forbids cross-slot duplication).

**The basis for "same item" is instance identity, not field equality.** This system's `equip` check must compare instance references (or instance IDs), and **must not** compare the `{baseId, rarity, ilvl, affixSeed}` quadruple — otherwise two genuinely distinct identical items would be misjudged as "already in another slot".

> **This is a real trap.** System 3's R9 says "the same quadruple always derives the same item", which sounds like "they are the same item". But that is **derivation determinism**, not **instance identity**. This system must distinguish them.

### E5 — Downgrading gear is legal

**If the player swaps a better item for a worse one**: legal, no warning.

**Reason**: Pillar 4 — "every choice has a cost", and **the power to judge better or worse belongs to the player**. The system does not compare quality, does not prompt, gives no score. This is "no objective optimum" from Player Fantasy made visible in the UI.

**The one exception is system 17's diagnostic screen** — after a boss loss it compares `submittedBuild` with `currentBuild` and points out the difference. **That is after-the-fact diagnosis, not an up-front warning.**

## Dependencies

**Upstream (2, both have GDDs)**:

| System | Hard/soft | Interface | Mutually consistent? |
|---|---|---|---|
| **3** item-and-affix-model | **hard** | `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec?) -> {POW?,SPD?,RES?,VIT?,HP?,PEN?}`; `Item` four required + optional `spec` | ✅ system 3 already lists this system and restates the obligation |
| **5** attributes-and-derived-stats | **hard** | the `base` five-attribute table (**not read directly**, composed via F5) | ⚠️ **wording conflict, see X1** |

**Downstream (5, all without GDDs)**:

| System | Hard/soft | What it reads | This system's promise |
|---|---|---|---|
| **5** | **hard** | `BASE_ATTRS`, `pct` semantics | `StatBlock` (this system reads the base table) |
| **15** boss-build-check | **hard** | `submittedBuild.block` | the frozen answer |
| **17** failure-diagnosis | **hard** | `submittedBuild` + `currentBuild` | the two are comparable |
| **18** offline-simulation | **hard** | the pure function `compose` | replayable |
| **25** vue-panels | soft | `equipped` + `StatBlock` | display data |

**What this system requires upstream to do (reverse obligations)**:

| Obligation | If unmet |
|---|---|
| system 3's `deriveAffixes` must be pure, uncached | composition not reproducible, the player sees different gear after a save round-trip |
| system 3's `PEN` must be an integer permille, not a float | summing breaks C-3's bit-exactness |
| system 3 makes no negative affixes | `flat[attr] ≥ 0` fails, system 5's F5 may compute an illegal value |
| system 5's `BASE_ATTRS` readable, F5 only multiplies and clamps | `flat` is not the final attribute, or base is added twice |

**What this system requires downstream to do**:

| Obligation | If unmet |
|---|---|
| systems 13/19 must require unequipping before dismantling (E2) | `equipped` points at an item that no longer exists |
| system 15 must refuse the test when `submittedBuild === null` (E3) | a submission that never happened is recorded as a failure, polluting Pillar 5's 5/5 assertion |
| system 15 must read `submittedBuild`, not `compose(equipped, points)` | the boss tests the current build, and Pillar 5's hook fails |
| system 17 must be able to read both snapshots | cannot point out "what you changed" |

**What this system promises them**:

1. `compose` is pure: the same `(equipped, points)` always gives the same `StatBlock`
2. `flat[attr] ≥ 0` always
3. `0 ≤ PEN_permille ≤ 900` always
4. once `submittedBuild` is frozen, only another `submit()` changes it
5. the three `equipped` slots are all distinct

**What this system explicitly does not do**: does not generate gear (→ 3), does not compute derived combat values (→ 5), does not drop loot (→ 9), does not manage the bag (→ 19), does not manage the **ownership** of allocation (→ 12; it reads it once in `compose`), does not manage stance (→ 14), does not judge bosses (→ 15).

**Two wording changes still to land**:

**X1 — closed by C-2 (2026-12-25). System 8 now produces the final five integers, and system 5 only multiplies and clamps.**

The old draft's division was "8 produces `Σflat`, 5 composes `base + Σflat` into the final attribute". C-2 proved that division **unimplementable**: `base`, `gear` and `points` belong to systems 5, 3 and 12, and **no function held all three**, so the wall (15) and floor combat (6) each read a different vector.

**New division**: `compose(equipped, points, deriveAffixes)` is the single fold point, outputting **the final five attributes + `PEN_permille`**; system 5's F5 becomes `attr = clamp(1, floor(flat × (1 + pct/1000)), 200)`, no longer adding `base` or `points`.

> **The cost must be recorded: system 8 now knows `BASE_ATTRS` and `POINT_VALUE`.** It reads system 5's base table and system 12's per-point value, and no longer only adds. That is the coupling bought by "one assembly point", and it is cheaper than "two attribute vectors" — Pillar 5 is the game's hypothesis itself, while reading the base table is one import.

**X2 — envelope C-4 says `submittedBuild` is "jointly determined by 8's assembly, 12's allocation and 14's stance", but this system stores only the gear part.**

Envelope C-4's `equip` slice: `equipped`, `submittedBuild` ("the submission snapshot jointly determined by 8's assembly, 12's allocation and 14's stance"), owner "8 equipment-and-statblock".

**Correct statement (after C-2)**: `submittedBuild.block` is **the final `StatBlock`, already folding in base, allocated points and gear**, owned and frozen by system 8. **Allocation is no longer "assembled in 15"; it is folded into `block` by `compose(equipped, points, …)` at `submit()`.** Stance still does not go into `block`: it is an enum living beside `submittedBuild` in the `equip` slice, written by system 14 and read by system 15.

> **`points` still lives in the `levels` slice (owned by system 7) and does not go into `equip`.** `compose` reads it once at `submit()` and folds the result into `block`; after that `block` is a self-contained value snapshot. **This is not "`equip` spanning three systems"** — `equip` still has exactly one `make`/`parse` author (this system); it merely reads one value from another slice through an argument. The single-author principle in C-4 protects **write rights**, not read rights.

## Tuning Knobs

**This system has no knobs of its own.** It is an assembler: pricing for every number lives elsewhere, and it only adds base, gear and points together.

| Knob | Owner | How this system uses it |
|---|---|---|
| `B = 24` (per-slot budget) | **system 3** (R3) | affects only the gear term's upper bound (72) |
| slot pools (weapon/armor/charm) | **system 3** (R7) | affects only which attribute can appear where |
| rarity caps (k, PEN points) | **system 3** (R4) | affects only the per-item maximum |
| `PEN_RATE = 80` (penetration permille per point) | **system 3** (R3 / F3) | affects only `PEN_permille` |
| `PEN_MAX = 900` | agreed by **system 3** and **system 5** | the clamp value in this system's R6 |
| the `base` five-attribute table (`BASE_ATTRS`) | **system 5** | **reads and folds into `flat`** (after C-2) |
| `POINT_VALUE` | **system 12** (C-1, value 1) | **reads and folds into `flat`** (after C-2) |
| `HP_PER_POINT` and other derivation coefficients | **system 5** | not touched at all (`flat` stops at five attributes; derived values belong to 5) |

**The only "knob" that genuinely belongs to this system is the number of slots (3).**

| Knob | Current value | Source | Safe range | Effect of raising | Effect of lowering |
|---|---|---|---|---|---|
| `EQUIP_SLOTS` | **3** (weapon / armor / charm) | concept line 74 | 3 (fixed) | each added slot raises the gear term bound by +24, and **system 5's F6 non-collapse proof must be re-run** | fewer than 3 and system 3's slot pools cannot fit, and `charm`'s "the only all-rounder" positioning fails |

> **This value is not tunable.** It is bound to three things: system 3's slot-pool definition, system 5's F6 proof, and the concept's MVP declaration on line 74. **Changing it is not tuning, it is redesign.**

**Why this system has no real knob**: its output is entirely determined by its inputs — `compose` is addition plus one multiply. Anything that looks like "this system's number" is really system 3's pricing or system 5's formula. **Recording this matters**: it tells the reader they do not need to open this GDD when tuning balance.

**Knob interactions** (all elsewhere):

- `B` ↔ rarity caps: system 3's territory.
- `PEN_RATE` ↔ `PEN_MAX`: `PEN_MAX = 900` is the clamp, and `PEN_RATE × 12 = 960 > 900`, so legendary's penetration ceiling **is in practice decided by the clamp, not by the point count**. That relationship lives in system 3; this system only enforces the clamp.

## Visual/Audio Requirements

**This system has no direct audiovisual output.** Its visible form is the item card and the build panel, owned by system 25 (vue-panels).

**The one visual requirement that belongs to this system is "the two snapshots must be distinguishable"**: the player must be able to see at a glance "this is what I wear now" versus "this is what I handed in last time", because the whole tension of Player Fantasy lies between them.

**art bible §3.4 "UI shape grammar: deliberately unlike the world" applies**: item cards and snapshot markers belong to the UI layer, using straight-edged geometry, not the world layer's curves.

**Sound**: none. The equip sound belongs to `sound-designer`, triggered from system 25.

## Game Feel

**Not applicable.** `Category: Gameplay`, but this system has no input response, animation or timing — it is one pure-function call after a button press.

The player's "feel" happens elsewhere: the immediate feedback on swapping belongs to system 25, and the boss-resolution punch to system 21.

`/design-system` rule: Game Feel is mandatory for the `Gameplay` category. This section is written as "not applicable + reason" rather than left as a placeholder, to record this judgement: **this system is the data layer, not the playable layer**.

## UI Requirements

**This system provides data, not interfaces.** Four consumers:

| Consumer | What it reads | What it shows |
|---|---|---|
| **25** vue-panels | `equipped` + `compose(equipped, points)` | the current three items + final attributes |
| **25** vue-panels | `submittedBuild.block` + `submittedAt` | "last submitted: N hours ago" |
| **17** failure-diagnosis | the difference between the two `StatBlock`s | "what you changed" |
| **21** return-summary-panel | `submittedAt` | "you have not changed your build since the last submission" |

**Three states that must be distinguishable**:

| State | Condition | Meaning |
|---|---|---|
| never submitted | `submittedBuild === null` | the player has not pressed submit yet (E3) |
| submitted, unchanged | `compose(equipped, points)` deeply equals `submittedBuild.block` | current = the last answer |
| submitted, changed | the two are not equal | the player changed it but has not handed it in |

> **The third state is the most important interface state in this game.** It tells the player "you changed it but have not submitted, so the next boss still faces the old answer". Without this cue the player would assume a swap takes effect immediately — exactly the misunderstanding Pillar 5 exists to prevent.

**Forbidden interface behaviour**: no gear score, no quality comparison, no "this one is better" hint (E5). **The only exception is system 17's after-the-fact diagnosis.**

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `attributes-and-derived-stats.md` downstream table + line 111 + line 420 | **closed (C-2, 2026-12-25)**: 8 now produces the final five integers; 5's F5 does only the `pct` multiply and clamp, **no longer adding `base`** | ✅ closed |
| **X2** | `state-envelope-and-migrations.md` C-4's `equip` slice row | `submittedBuild`'s label changes from "jointly determined by 8's assembly, 12's allocation, 14's stance" to "the gear part (`StatBlock`), frozen by 8; allocation and stance are assembled at test time by system 15" | ✅ **landed 2026-12-28** (envelope C-4 row synced with C-2) |

> **X1 and X2 are both wording conflicts, not numeric ones.** System 5 and this system say the same thing; it was the phrasing of "who calls F5" that made readers think system 8 should compose the final attribute itself, and the envelope's `submittedBuild` description that made readers think the `equip` slice spans three systems. Neither changes any locked number.

### Other documents' values this system references

| Document | Section / line | Referenced content |
|---|---|---|
| `game-concept.md` | 33 | "which item to equip, which attribute to allocate, who the companion follows" — this system is the first of those |
| `game-concept.md` | 74 | "3 equipment slots" |
| `game-concept.md` | 189 | Pillar 5: "the auto party fights with **the build you last submitted**" ← this system's R2 |
| `game-concept.md` | 193 | "a corrected build must pass within ≤2 attempts" |
| `game-concept.md` | 221 | anti-pillar: "no auto-equip, no auto-allocation" |
| `item-and-affix-model.md` | R1 | `Item` four required `{baseId, rarity, ilvl, affixSeed}` + optional `spec` (written by system 13) |
| `item-and-affix-model.md` | R2 | `deriveAffixes` pure function |
| `item-and-affix-model.md` | R3 | `B = 24` constant budget |
| `item-and-affix-model.md` | R4 | rarity → k cap, PEN point cap |
| `item-and-affix-model.md` | R7 | three slot pools; "the weapon is the only slot that can produce penetration" ← this system's R6 |
| `item-and-affix-model.md` | R9 | "the same quadruple always derives the same item" ← **not the same as instance identity**, see E4 |
| `item-and-affix-model.md` | 183 | "system 8 must read gear through `deriveAffixes` and must not cache" ← this system's R3 |
| `item-and-affix-model.md` | 470 | "dismantling a worn item: this system does not notice. Systems 8/19 must require unequipping first" ← E2 |
| `attributes-and-derived-stats.md` | F5 | `attr = clamp(1, floor(flat × (1 + pct/1000)), 200)` ← this system's `flat` is already the final attribute |
| `attributes-and-derived-stats.md` | R7 | percentage addition stacking |
| `attributes-and-derived-stats.md` | R8 | addition before derivation |
| `attributes-and-derived-stats.md` | 420 | "zero upstream is deliberate… system 8 is a caller, not a dependency" ← basis for X1 |
| `state-envelope-and-migrations.md` | C-4 | `equip` slice = `equipped` + `submittedBuild` |

### Three clarifications that must be stated (against misreading)

**① This system is not "the equipment system", it is "the gear → StatBlock converter + the keeper of two snapshots".** How gear is generated, how affixes are rolled, what they are worth — all of that belongs to system 3. This system's entire logic is addition.

**② `submittedBuild` freezes a `StatBlock`, not a gear reference and not combat values.** Storing references would drift with gear swaps; storing combat values would, after a formula change, let the player see a displayed value disagree with the actual one (E1).

**③ No value comparison without interface context.** This system offers no score, ranking or recommendation. Pillar 4 requires every choice to have a cost, and a cost presupposes the player judging for themselves (E5).

### Reverse preconditions: obligations this system imposes on downstream

| Obligation | Consequence if unmet |
|---|---|
| system 15 must read `submittedBuild.block`, and must not read `compose(equipped, points)` | Pillar 5's whole hook fails — the boss tests the current build |
| system 15 must refuse when `submittedBuild === null` (E3) | a submission that never happened is recorded as one of 5 consecutive losses |
| system 17 must be able to read both snapshots at once | cannot point out "what you changed" |
| system 18 must use `compose`, not accumulate itself | offline and online diverge |
| systems 13/19 must require unequipping before dismantling (E2) | `equipped` points at an item that no longer exists |

### Version and status

| Item | Value |
|---|---|
| This system's GDD version | 1 (first draft, 2026-12-03) |
| Pending | X1 (three wordings in system 5 — closed by C-2), X2 (envelope C-4's `submittedBuild` label — landed) |
| This document has not been independently reviewed | yes |

## Acceptance Criteria

Each is independently verifiable by QA. **The A/B/C/D-group literals were re-checked with an executable model on 2026-12-28.** AC2/AC3/AC6 had previously been written as gear-only values (24/72/`{12,8,16,8,24}`), which contradicted R1 after C-2 (`flat` = base + gear + points) and AC1 (an empty build = base); they are now base-inclusive. Any implementation following R1 would have failed the old values.

### Group A — Composition (F1)

| # | Assertion | Verification |
|---|---|---|
| **AC1** | `compose({}, {POW:0,SPD:0,RES:0,VIT:0})` → `flat` exactly base 12/10/8/10/10, `PEN_permille 0` | literal |
| **AC2** | `compose({weapon:{POW:24}})` → `flat.POW === 36` (base 12 + gear 24; `flat` includes base after C-2) | literal |
| **AC3** | three items each `{POW:24}` → `flat.POW === 84` (base 12 + 72) | upper bound |
| **AC4** | `compose({weapon:{PEN:960}})` → `PEN_permille === 900` | clamping |
| **AC5** | two items each `{PEN:500}` → `PEN_permille === 900` | **clamp after summing**, not per-add |
| **AC6** | weapon `{POW:12,SPD:8,PEN:320}` + armour `{RES:16,VIT:8}` + charm `{HP:24}` → `flat = {24,18,24,18,34}` (base `{12,10,8,10,10}` + gear `{12,8,16,8,24}`; `flat` includes base after C-2), `PEN 320` | literal |
| **AC7** | the same `equipped` composed twice → deeply equal | purity |
| **AC8** | summation independent of slot iteration order (`10+20+5 === 35`, any order) | commutativity |
| **AC9** | `Math.random` / `Date.now` / `performance.now` appear 0 times in `compose`'s source | `grep` |
| **AC10** | all five `pct` entries are === 0 under all inputs | MVP constraint (R7) |

### Group B — Snapshots (F2)

| # | Assertion | Verification |
|---|---|---|
| **AC11** | first `submit()` → `submittedBuild !== null` | literal |
| **AC12** | `equip(...)` after `submit()` → `submittedBuild.block` deeply unchanged | **key assertion (Pillar 5)** |
| **AC13** | `unequip(...)` after `submit()` → `submittedBuild.block` deeply unchanged | as above |
| **AC14** | two consecutive `submit()` (build unchanged) → `block` equal, `submittedAt` increasing | wholesale replacement |
| **AC15** | `submittedBuild.block` and `equipped` **share no object reference** (mutating an item object does not affect the snapshot) | value copy |
| **AC16** | a three-empty-slot `submit()` is legal, `block` all 0 | E3 precondition |

### Group C — Equip/unequip (F3, R4)

| # | Assertion | Verification |
|---|---|---|
| **AC17** | `equip('ring', item)` → `'invalid-slot'` | literal |
| **AC18** | `equip('weapon', A)` when `A` is already in `armor` → `'item-already-equipped'` | cross-slot detection |
| **AC19** | `equip('weapon', A)` when `A` is already in `weapon` → legal, idempotent | same-slot idempotence |
| **AC20** | `unequip` an empty slot → legal, no-op | idempotence |
| **AC21** | two items **with identical four fields but different instances** can be worn in two slots at once | **E4 trap**: the comparison must use instance IDs, not the quadruple + `spec` |
| **AC22** | `parse` finds two slots pointing at the same instance → `slice-malformed` | R4's persistence defence |

### Group D — Save and rebuild

| # | Assertion | Verification |
|---|---|---|
| **AC23** | after an `equip` slice round-trip (encode → decode), `equipped` and `submittedBuild` are deeply equal | envelope C-2 |
| **AC24** | `submittedBuild = null` stays `null` after a round-trip, not `{}` | E3 precondition |
| **AC25** | `compose`'s output contains **no** derived value (no `damage`/`atkPeriodMs`/`maxHp`/`DR`/`ccReduction`) | system 5's §Dependencies |

### Explicitly not accepted

| Not done | Reason |
|---|---|
| gear score / recommendation | E5: Pillar 4 requires the player to judge |
| drop generation | belongs to system 9 |
| bag capacity | belongs to system 19 |
| how allocation/stance enter the boss test | belongs to systems 12/14/15 |
| auto-unequip on dismantle | belongs to systems 13/19 (E2) |

> **AC12 is the most important one.** "A gear swap after submission does not change the snapshot" is the entire reason this system exists — it is the only code-level implementation of Pillar 5's "the boss tests the build you last submitted". It must be a blocking test.

## Open Questions

| # | Question | Blocks what | When answerable |
|---|---|---|---|
| **OQ1** | **how does system 12's allocation enter the boss test?** Concept line 555 says 1 point per level, 19/29/39 spendable points, while this system's `submittedBuild.block` contains only gear. System 15 must read system 12's allocation result at assembly — nobody defines that shape yet | system 15's input contract | when system 12 is designed |
| **OQ2** | **how does system 14's stance enter the boss test?** Same as above; stance is the third parameter | system 15's input contract | when system 14 is designed |
| **OQ3** | **is `submittedAt`'s second-level precision enough?** The return summary (system 21) shows "N hours since the last submission", and diagnosis (17) may want "you handed it in yesterday". If finer precision is needed the shape must change — **which is expensive once saves exist** | `SubmittedSnapshot`'s shape | when systems 17/21 are designed |
| **OQ4** | **can `parse` validate "the item in `equipped` is still in the bag"?** It cannot (E2), but if system 19 merged the bag and equipped items into one validatable structure this defence would hold | E2's defence ownership | when system 19 is designed |
| **OQ5** | **when Alpha introduces `pct`, must system 3's budget proof be re-run?** Percentage affixes change the meaning of `B = 24` (24 points becomes a 24-point basis, then multiplied by `1+Σpct`) | system 3/5 revision in Alpha | Alpha |

**Three things that are not open questions** (decided, written down to prevent them being treated as pending):

- **two snapshots, `submittedBuild` freezes a value** — R2, locked.
- **empty slots legal, contribute 0** — R5, locked.
- **cross-slot duplication forbidden** — R4, locked.

> **OQ1 and OQ2 are the same question**: this system's output is only one of the boss test's three inputs. The other two (allocation, stance) have no defined shape yet, and system 15 must hold all three at once. This does not invalidate the GDD, but **it means the claim "`submittedBuild` is the complete submitted answer" holds only on the gear dimension** — the complete submission snapshot must be defined by system 15 once 12 and 14 are written.
