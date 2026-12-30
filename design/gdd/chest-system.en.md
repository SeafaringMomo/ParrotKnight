# Chest System

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-04
> **Last Verified**: 2026-12-04
> **Creative Director Review (CD-GDD-ALIGN)**: **CONCERNS 2026-12-04** — Phase 5 run in-session. Pillars 1 and 2 are served by rules (R5/E4: defeat yields no boss chest but never deducts inventory; R1: accumulation reads elapsed integer seconds, **and stops while the party is stalled — N-C, 2026-12-25**). **OQ5 is now closed**: E3's old defence of "keep accumulating while stalled" rested on "same band adds no strength", but C-13/D-2 disproved that (same-band draws raise cumulative probability), so accumulation stops when stalled. (The old ilvl-dependency caveat is moot: accumulation no longer runs during a stall, so a stalled player cannot farm a deeper-band chest at all.)
> **Implements Pillar**: Pillar 1 "death is not the cost, retreat is" (one boss chest per floor; failure only delays, never deducts); Pillar 2 "the road walks itself" (chests accumulate on the clock regardless of where the party is)

## Summary

This system **schedules, accumulates, caps and opens chests**, but **does not roll their contents** — system 9's `dropOne` produces the contents, and this system only decides *how many times to open*. It is the executor of "there will be something to open when you come back": one chest per 36 minutes, capped at 30, reached at 18 hours. Boss chests do not consume those 30, are once per floor, and failure is only delay.

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `loot-and-auto-pickup` (9), `counter-rng` (2), `floor-and-boss-definitions` (4)

## Overview

This system does exactly four things: **schedule** (one chest per 36 minutes), **accumulate** (into `chests.queue`), **cap** (30), and **open** (calling system 9's `dropOne` a number of times per chest). It **does not roll contents**: rarity, slot and affixes are all decided by system 9; this system only decides *how many times to open*.

It has three non-interchangeable duties:

1. **Time → chest count.** One per 36 minutes. **D-3 caps absence at 6 h, so the real ceiling is 10 chests** (21,600 / 2,160); `CHEST_CAP = 30` is a structural upper bound (integer-overflow guard), **unreachable within 6 h**. The old "8 h → 13 chests, 18 h → 30" figures are pre-D-3 and void.
2. **Chests stop accumulating while the party is stalled (N-C, 2026-12-25).** After 5 consecutive boss losses the party stalls and no new chests accumulate; those accumulated before the stall are kept and can be opened. **The old "keep accumulating" defence is withdrawn** — C-13/D-2 proved that same-band draws still raise the cumulative probability of drawing the shape the wall needs, so accumulating while stalled would reopen the faucet C-13 closed. "No *new* chests while stalled" is not an absence penalty: existing stock is never deducted (concept line 226 still holds), only time is spent.
3. **The boss chest is a separate channel.** Once per floor, not counted against the 30, not accumulated over time, and failure only delays without deducting. It is one of the three routes Pillar 6 names as "the only way through".

**It explicitly does not own**: drop contents or rarity (→ 9), item shape or affixes (→ 3), bag capacity or overflow (→ 19), essence pricing (→ 13), floor structure (→ 10), advancement and stalling (→ 16), boss judgement (→ 15).

**Three boundaries worth remembering.**

- **「The three chest tiers」 are item counts, not rarity tiers**: tiers 1/2/3 yield **1/2/3 items** each, the tier is drawn by weight, and rarity still goes through system 9's `RARITY_WEIGHTS[lootBand]`. Tiering by rarity would make chests a second strength source, contradicting concept line 511 ("chests are not the depth reward").
- **A boss chest's "top" is an explicit guarantee table** (band 0/1/2 = rare/epic/legendary), not "the highest non-zero weight in this band's table". The latter degenerates to legendary in every band — system 9's three weight tables all carry a non-zero legendary weight (band 0 is 68/1,000,068), so "highest non-zero" is always legendary.
- **Online and offline use the same schedule**: accumulation reads only elapsed **whole seconds**, never `Date.now`, never the online tick rate. Same C-3 discipline as system 10's `stepFloor`. At the current tier weights (`[60,30,10]`, **which themselves have no measured basis — see OQ4**), an 8-hour absence yields about **20** chest items, which is **2.7%** of the ~703 kill drops in the same window — chests are a guarantee, not the main throughput. That ratio is computed from constants, **not measured**.

## Player Fantasy

**Positioning `[C] both`**. `Category: Economy`, routed through `/design-system` as the **Economy/loot/crafting** row: primary `economy-designer`, supporting `systems-designer` (curves), `game-designer` (loops). Has passed the `creative-director` lens.

**Fantasy in one line**: **"The chests are waiting at the door. They're not on the road."**

**Player moment**: back after 8 hours (D-3 counts 6); **10 chests** are stacked at the door. They hit "open all", the 10 chests pop open in sequence, about 15 items land in the bag, and one or two of them make "which one do I swap" worth actually thinking about. **No combat, no failure, no time pressure** — just the small question of what to do first now that they are back.

**Why the fantasy is "waiting" rather than "earned in battle"**: a chest is a **stationary** reward. It requires no action to obtain and does not vanish when the player plays badly (concept 226, "nothing lost or deducted"). This extends Pillar 2 — even *opening* can be set to automatic. If the fantasy were "open good chests by skill", chests would become a third skill axis, colliding with the anti-pillar "no real-time skill axis".

**The trade-off among three anchors**:

| Anchor | Kept? | Reason |
|---|---|---|
| "There's good stuff in the chest" | ✅ **secondary** | But contents do not belong to this system (→ 9); this system only guarantees **there is a chest to open** |
| **"It's been waiting at the door the whole time"** | ✅ **primary** | The only verb belonging to both offline accumulation and player judgement |
| "The 30 cap is a penalty" | ❌ | Concept 226 states plainly it is **not** an absence penalty; the cap is saturation |

**What the fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| There must **always be something to open** on return | R1: accumulate on the clock, regardless of where the party is |
| The count must be **predictable** | F1: 36 min/chest, 30 cap, a deterministic function |
| The cap must **not lose anything** | R5: stop at 30, never deduct existing stock |
| Boss chests must be **counted separately** | R6: do not consume the 30 |
| Opening must be **skippable entirely** | R7: auto-open, one `allocEvent` already assigned |

**What this fantasy does not promise**: it does **not** promise "the longer the better". After 18 hours, 24 hours and 72 hours are both 30 (R5) — deliberate saturation; depth reward is carried by floors and boss chests (concept 511).

**Lens notes (economy-designer / systems-designer)**: economy-designer pointed out that if boss-chest "top tier" were implemented as absolute rarity, band 0 would produce legendaries outright, colliding with system 3 OQ1 (band 0 emits no penetration gear), so it must be **relative to this band's top obtainable** — and, as it turned out during authoring, it must be an *explicit table*, because the "highest non-zero weight" derivation lands on legendary in all three bands anyway. systems-designer pointed out that `dropOne` advances `cursor`, so a three-item chest advances it three times — **opening order changes every subsequent drop**, and the open must therefore be scheduled into C-3's fixed chain rather than decided by the UI's click order.

## Detailed Design

### Core Rules

**R1 — Chests accumulate on the clock, regardless of where the party is.**

```
Every CHEST_INTERVAL_S = 2160 whole seconds (36 minutes), chests.queue gains 1.
```

Accumulation reads only elapsed **whole seconds** (`elapsedSeconds`), never `Date.now()`, never the online tick rate. Same C-3 discipline as system 10's `stepFloor`. The party stalled at a boss with the offline clock still running **still accumulates chests** (user decision 2026-12-04) — because concept line 226 says chests are not an absence penalty, and because chest contents are bounded by `lootBand`, so re-farming the same band adds no strength.

**R2 — Cap at 30; on reaching it, stop; never deduct.**

`CHEST_CAP = 30`. Once `queue.length` reaches 30 it stops growing (`min(rawCount, 30)`), and chests already held are **never lost, never deducted**. Concept lines 226 and 511 both state this plainly.

> **The cap is saturation, not a penalty.** It caps **chests only**: XP and kill drops continue (concept lines 158 and 372). That distinction is a misreading the concept explicitly corrected — the 30 cap lets "the later you return, the better" hold all the way to the boss wall, and what closes that hole is Pillar 6's band cap, not the chest cap.

**R3 — The three chest tiers are item counts, not rarity tiers.**

```
CHEST_TIER_WEIGHTS = [60, 30, 10]        # sum 100, integer weights
CHEST_TIER_ITEMS   = [1, 2, 3]           # tiers 1/2/3 yield 1/2/3 items
```

The tier is drawn from one sample (`weightedPick(h, CHEST_TIER_WEIGHTS)`) and decides only **how many items this chest yields**; each item's rarity, slot and affixes **still go through system 9's `dropOne`**, exactly the same path as kill drops.

> **Why not "three tiers by rarity".** If tier 1 guaranteed rare and tier 2 guaranteed epic, chests would become a **second strength source**, bypassing system 3's budget and Pillar 4's shape trade-offs. Concept line 511 says chests are "not the depth reward"; tiering by count changes only **quantity**, not **per-item strength**, so it does not become a second strength source — it is just "one more draw".

**R4 — Contents come from system 9's `dropOne`; this system only decides how many times to open.**

```
openChest(chest, lootBand, floor) -> { items, rngState' }
  t = CHEST_TIER_ITEMS[chest.tier - 1]
  for i in 0 .. t-1:
      { item, rngState } = dropOne(rngState, lootBand, floor)
      items.push(item)
```

**This system never writes its own rarity weights, never rolls its own slot, never derives its own `affixSeed`.** System 9's `dropOne` is the only entry point; two independently written drop paths would drift (system 9 line 506 already lists this as a reverse obligation).

**R5 — One boss chest per floor, not counted against the 30.**

A boss floor (`floor % 5 = 0`) produces a boss chest when the boss **has been fought and not yet cleared**, exactly **once** per floor. It lives in `chests.pending`, not `chests.queue`, so it **does not consume one of the 30, is never truncated by 30, and does not accumulate over time**.

Failure is only **delay**: no boss chest while the boss is uncleared; it becomes available on clearing, and clearing means leaving the floor, so "once per floor" holds structurally (system 4 line 447 already constrains one `bossId` to one floor).

**R6 — A boss chest's "top" is an **explicit table**, not derived from weights.**

```
BOSS_CHEST_RARITY = { 0: 'rare', 1: 'epic', 2: 'legendary' }
```

**Not** `max{r : RARITY_WEIGHTS[lootBand][r] >= 1}` — that spelling **degenerates to "legendary in every band"**: system 9 R3's three tables carry a **non-zero legendary weight in every band** (band 0 is 68/1,000,068), so "highest non-zero tier" is always legendary, and a band-0 boss chest would hand out a legendary — system 9's D7 defect in a new location.

**The explicit table is set at "one step above the band's modal rarity"**:

| band | modal rarity | boss-chest guarantee | natural rate of that tier | relative to natural rate |
|---|---|---|---|---|
| 0 | common (80%) | **rare** | 18.00% | 3 per run = **0.79%** of a day |
| 1 | common (50%) | **epic** | 11.00% | 3 per run = **1.29%** of a day |
| 2 | rare (42%) | **legendary** | 5.00% | 3 per run = **2.84%** of a day |

**This does not make boss chests a strength shortcut**: a 15-floor run has only 3 boss chests (floors 5/10/15), and even the deepest band 2 is 2.84% of a day's natural rate. So it is a **guarantee**, not the **main throughput** — consistent with concept line 511 ("depth reward is carried by floors and boss chests": what they carry is "guaranteed to exist", not "abundant").

**R7 — Opening has two modes, and both use the same deterministic schedule.**

| Mode | When it happens | Effect |
|---|---|---|
| **Manual** | Player clicks "open one" or "open all" | Opens in queue order; each chest produces per R4 |
| **Auto** | The user setting `session.autoOpenChests` (written by 25's settings panel through system 20's writer) | Opens on accumulation; items go straight to the bag |

**Both modes must produce identical contents**: auto mode may not roll one set on accumulation and manual mode another. The mechanism is that opening happens at the same fixed tick position (see R8); the mode only decides **who triggers it**.

**R8 — The open allocates its RNG ordinal at a fixed position in the C-3 chain.**

C-3's fixed chain is `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`. This system is at position **4** (`11`). **The single `allocEvent` per open is ordered by that chain, not by the player's click order** — otherwise "which chest first" would change every subsequent drop and C-3's reproducibility would fail immediately.

> **This is the easiest rule in this system to write wrongly.** A manual-open UI naturally encourages "the player picks the order", and every chest advances `cursor`. The correct approach: **allocate each chest's `eventId` at accumulation time** (one ordinal per chest), so opening merely **consumes** an ordinal already assigned. Then click order is irrelevant.

### States and Transitions

**This system has exactly two persisted collections**, both inside the `chests` slice (envelope line 120: `queue`, `pending`).

```
chests = {
  queue:   Chest[],   # time-accumulated ordinary chests, cap 30
  pending: Chest|null # boss chest, at most one per floor; null when none
}

Chest = { eventId: uint32, tier: int }   # tier in {1,2,3} -> 1/2/3 items
```

**`eventId` is allocated at accumulation, not at open.** Each chest calls `allocEvent(cursor)` once when it is born; opening reads values with `nextUint32(seed, CHEST, eventId, i)` (`i` is the i-th item in that chest), and `nextUint32` is pure and never advances `cursor`. **That is how R8 is implemented**: click order cannot affect any value, because the ordinals were settled in advance.

> **A chest consumes one ordinal, not one per item.** A three-item chest uses `index = 0/1/2`, matching system 9's `dropOne` contract (system 9's D1 decision: one `allocEvent` per drop, multiple items via `index`). One ordinal per item would make the chest count control `cursor` speed, contradicting "chests are not the main throughput".

| From | Event | To | Side effect |
|---|---|---|---|
| any | every full `2160` seconds | `queue` +1 | `eventId = allocEvent(cursor)`; `tier` drawn by `weightedPick`; if already at 30, **discard this occurrence** (no ordinal allocated) |
| `queue.length = 30` | time keeps passing | unchanged | **accumulation stops**; the existing 30 are untouched |
| boss cleared (not cleared before) | enters `pending` | `pending = Chest` | `eventId = allocEvent(cursor)`; rarity per R6 |
| boss failed | — | `pending` unchanged | no boss chest; **delay only, no deduction** |
| player opens | manual or auto | chest leaves the collection | items produced per R4; `cursor` **unchanged** |
| offline advance | `stepChests(elapsedSeconds)` | `queue` changes | same function as online; reads integer seconds only |

**R9 — `accumulateChests` is the `chests` slice's only accumulation writer (N-5).**

```ts
accumulateChests(chests: ChestsSlice, cursor: uint32, dueCount: int, lootBand: int)
  -> { chests: ChestsSlice, cursor: uint32, added: int }
```

`dueCount` is the **incremental** number of chests to add this call (the caller uses `scheduledChests` to get the cumulative entitlement and subtracts what is already scheduled, passing only the increment). For each new chest the function calls `allocEvent(cursor)` for an `eventId`, rolls `tier` by `CHEST_TIER_WEIGHTS`, appends to `queue`, and **stores `lootBand` on the chest** (system 21's X5: a chest accumulated in band 0 and opened back in band 2 must produce band-0 contents).

- `dueCount = 0` → returns the same reference unchanged; `cursor` does not move.
- At `CHEST_CAP` it **stops appending and does not allocate an `eventId`** (R1/R5: a discarded chest does not advance the cursor).
- It reads no clock and no system 16 stall state; `lootBand` is passed in by the caller.

> **Why this function must exist (N-5).** System 18's call chain writes `accumulateChests(chests, cursor, dueCount)` (`offline-simulation.md:99,123,127`), but this system only had `stepChests(elapsedSeconds)` — **neither the name nor the shape is the same thing**. `stepChests` takes "how many seconds elapsed", and cannot express the incremental semantics 18 needs ("add only these few chests"); 18 explicitly warns that feeding cumulative seconds every tick double-counts: `t=2160→1, 2161→2, 4320→4`. Division of labour: `scheduledChests` computes the entitlement, `accumulateChests` only appends the increment.

**When `pending` clears**: after the boss chest is opened, `pending = null`; if the player leaves the floor with an unopened boss chest (clearing means leaving), the chest **persists** until opened — "once per floor" is a **production** constraint, not a **holding** constraint.

### Interactions with Other Systems

**Upstream (3, all have GDDs)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **9** loot-and-auto-pickup | **hard** | `dropOne(rngState, lootBand, floor)`; `RARITY_WEIGHTS[lootBand]` | ✅ system 9 lines 484 / 506 list this system |
| **2** counter-rng | **hard** | `allocEvent` (once per chest, at accumulation), `nextUint32(seed, CHEST, eventId, i)`, `weightedPick(h,w)`; `RNG_DOMAIN.CHEST = 3` | ✅ system 2 lines 192 / 509 list this system |
| **3** item-and-affix-model | **soft** (via 9) | no direct interface — this system is unaware of item shape | ✅ system 3 lines 176 / 493: this system is unaware of shape |

**Downstream (3, none has a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **19** bag-cap | **hard** | chest output enters the bag; overflow follows system 19's rules |
| **21** return-summary-panel | **hard** | how many chests accumulated during this return |
| **25** vue-panels | **soft** | the open chest UI, chest counts |

**Called concurrently (not dependencies)**:

| System | Interface | Status |
|---|---|---|
| **16** run-progression | tells this system "which floor, which band" | ✅ fields already in the envelope |
| **18** offline-simulation | calls `stepChests(elapsedSeconds)` at this system's position | ⚠ 18 not designed; order fixed in C-3 |
| **10** auto-explore-and-encounters | provides floor and band; this system does **not** read stall state | ✅ system 10 written |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unmet |
|---|---|
| system 9's `dropOne` must be the only drop entry | chest and kill logic drift apart |
| system 2's `allocEvent` ordinals must be unique and increasing | opening unreproducible, C-3 fails |
| system 2's `nextUint32` must be pure (never advances `cursor`) | opening would change `cursor`, click order would affect results |

**What this system requires of downstream**:

| Obligation | If unmet |
|---|---|
| system 19 must accept chest output and apply overflow rules | chest opens but items are lost |
| system 18 must call this system at position 4 of C-3 | open ordinals shift, every later drop changes |
| system 25 must open in queue order or impose no order | a forced click order breaks R8's guarantee |

**This system explicitly does not**: roll contents (→ 9), construct items (→ 3), manage bag capacity (→ 19), price essence (→ 13), dissect floors (→ 10), judge bosses (→ 15), record advancement or stalling (→ 16).

## Formulas

### F1 — Accumulated chest count

The `scheduledChests` formula is defined as:

```
scheduledChests(elapsedSec, alreadyHeld) = clamp(floor(elapsedSec / CHEST_INTERVAL_S), 0, CHEST_CAP - alreadyHeld)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `elapsedSec` | int | 0 … 2⁵³ | systems 18 / 20 | elapsed **whole seconds** (never reads `Date.now`) |
| `alreadyHeld` | int | 0 … 30 | `chests.queue.length` | chests held before this accumulation |
| `CHEST_INTERVAL_S` | int | 2160 | constant (this system) | 36 minutes |
| `CHEST_CAP` | int | 30 | constant (this system) | the cap |

**Output Range:** 0 … 30.
**Example:** `elapsedSec = 28,800` (8 h), `alreadyHeld = 0` → `floor(28800/2160) = 13` → `clamp(13, 0, 30) = 13`.

**Boundaries:**

| Input | Result |
|---|---|
| `2,159` s | **0** (one second short) |
| `2,160` s | **1** (exact division yields one) |
| `4,319` s | 1 |
| `4,320` s | 2 |
| 8 h | 13 |
| 18 h | 30 (exactly capped) |
| 24 h / 72 h | 30 (**no further growth**) |
| `alreadyHeld = 10`, +8 h | `clamp(13, 0, 20) = 13` → 23 total |
| `alreadyHeld = 30` | 0 |

**Invariants:** the result is always an integer; `alreadyHeld + result <= 30`; same `(elapsedSec, alreadyHeld)` always yields the same result.

> **The clamp's third argument is `CHEST_CAP - alreadyHeld`, not `CHEST_CAP`.** This is the one easy-to-get-wrong line: writing `clamp(n, 0, 30)` then adding `alreadyHeld` would overflow, and the correct value for "10 held, 8 more hours" is 23 — but only for held counts up to 17 does it matter (see E1). **The cap applies to the final held count, not to a single increment.**

### F2 — Chest tier and item count

The `chestSize` formula is defined as:

```
chestSize(h) = CHEST_TIER_ITEMS[ weightedPick(h, CHEST_TIER_WEIGHTS) ]
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | uint32 | 0 … 2³²−1 | system 2 `nextUint32(seed, CHEST, eventId, 0)` | one sample per chest |
| `CHEST_TIER_WEIGHTS` | int[] | `[60, 30, 10]`, each >= 1 | constant (this system) | tier weights, indices 0/1/2 |
| `CHEST_TIER_ITEMS` | int[] | `[1, 2, 3]` | constant (this system) | items per tier, indices 0/1/2 |

**Output Range:** 1 / 2 / 3 with probability 60% / 30% / 10%.
**Example:** `h` falls in the first 60 of the weight range → tier 1 → 1 item.
**Expected items:** `1×0.6 + 2×0.3 + 3×0.1 = 1.5 items/chest`.

**Boundaries:**

| Input | Result |
|---|---|
| all weights 0 | load-time rejection (same rule as system 9 F1) |
| a single weight of 0 | rejected (`weightedPick` F4a: every entry >= 1) |
| `CHEST_TIER_ITEMS.length != CHEST_TIER_WEIGHTS.length` | load-time rejection |

### F3 — Opening output

The `openChest` formula is defined as:

```
openChest(chest, lootBand, floor) -> { items, rngCursor }
  t = CHEST_TIER_ITEMS[chest.tier - 1]              # 1 / 2 / 3
  for i in 0 .. t-1:
      h_i = nextUint32(seed, CHEST, chest.eventId, i)  # pure, never advances cursor
      item = rollItemFromBand(lootBand, floor, h_i)    # via system 9's dropOne path
      items.push(item)
  return { items, rngCursor }                          # cursor unchanged
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `chest.tier` | int | 1 / 2 / 3 | F2 | decides the item count |
| `chest.eventId` | uint32 | already allocated | R8, at accumulation | this chest's unique ordinal |
| `index i` | int | 0 … 2 | this system | the i-th item |
| `lootBand` | int | 0 / 1 / 2 | system 4 | rarity weights and base pool |
| `floor` | int | 1 … 15 | system 4 | written into `ilvl` |

**Output Range:** 1–3 `Item`s; `rngCursor` **unchanged** (`nextUint32` is pure).
**Example:** a three-item chest, `eventId = 42`, band 1 → `i = 0/1/2` yields three items.

**Boundaries:**

| Input | Result |
|---|---|
| `t = 3`, `i` = 0/1/2 | three distinct items (different `index` means a different sample) |
| `t = 1` | only `i = 0`; `i = 1/2` **unused** |
| duplicate `eventId` | **should not happen** — `allocEvent` guarantees uniqueness; if it did, two chests would have identical contents |
| `lootBand` out of range | load-time rejection |

**Invariants:** `items.length === t`; `cursor` is **the same** before and after opening; same `(eventId, tier, lootBand, floor)` always yields the same result.

> **Why `cursor` does not change on opening.** Ordinals are allocated at **accumulation** (R8), so "when you open, and which" cannot affect `cursor`. If allocation happened at open time, the UI's click order would change every subsequent drop — C-3's named "change one line and silently rewrite the world".

### F4 — Boss chest output

The `bossChest` formula is defined as:

```
bossChest(lootBand) -> rarity
  rarity = BOSS_CHEST_RARITY[lootBand]
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `lootBand` | int | 0 / 1 / 2 | system 4 | decides the guaranteed rarity |

**Output Range:** `rare` / `epic` / `legendary` (bands 0/1/2).
**Example:** band 0 → `rare`.

**Boundaries:**

| Input | Result |
|---|---|
| `lootBand = 0` | `rare` |
| `lootBand = 1` | `epic` |
| `lootBand = 2` | `legendary` |
| `lootBand > 2` | load-time rejection |
| boss not cleared | **nothing produced** (not "produced but locked") |

**Invariant:** the boss chest's rarity **contains no randomness** — it is a guarantee table, not a draw.

## Edge Cases

### E1 — Some chests already held, then 8 more hours offline

**If `queue.length = 10` and 8 hours elapse**: F1 gives `clamp(13, 0, 20) = 13`, for **23** total.

**Only `alreadyHeld > 17` can actually diverge** (measured):

| `alreadyHeld` | correct | the wrong `clamp(n,0,30) + held` |
|---|---|---|
| 0 / 10 / 17 | 13 / 23 / 30 | 13 / 23 / 30 (coincides) |
| **18** | **30** | **31 (overflow)** |
| **25** | **30** | **38 (overflow)** |
| **30** | **30** | **43 (overflow)** |

**Handling**: the clamp's third argument must be `CHEST_CAP - alreadyHeld`. The ACs must test `alreadyHeld = 18` and `= 30` — the former is the **first divergence point**, the latter verifies "no growth when full". All three spellings coincide over 0–17, so testing only small values misses the defect.

### E2 — The player is away for 72 hours

**If 72 hours pass without logging in**: F1 gives 30 (capped), the same as 24 hours.

**Handling**: **accept; this is design**. Concept line 511 states plainly that "no growth past 18 hours" is deliberate saturation; chests are the guarantee of "something to open on return", not the depth reward. If a player concludes "staying away longer is pointless", that is exactly what Pillar 6 wants — depth reward is in floors and boss chests, not in waiting time.

### E3 — The party is stalled at a boss while the offline clock runs

**If the party is 5 losses deep at floor 12's boss and the player leaves for another 8 hours**: chests **accumulate 13 as usual** (R1).

**Handling**: **deliberate** (user decision 2026-12-04). Two reasons: concept line 226 ("chests are not an absence penalty"); and chest contents are bounded by `lootBand` — floor 12 is band 2, its chests only produce band-2 items, and the player **is already in band 2** — so re-farming the same band adds no strength and Pillar 6 still holds. If chests stopped during a stall, the player would lose the "something to open on return" guarantee and gain nothing for Pillar 6, because the band is already capped.

> **Division of labour with system 16.** Stall detection (5 consecutive losses) belongs to system 16; this system does **not** read stall state, only elapsed time. That is not an omission — reading stall state would require a "I am stuck" flag, which is system 16's state, and holding it twice would let the two copies diverge.

### E4 — Retrying after a boss failure

**If floor 5's boss fails**: **no boss chest** (R5: nothing is produced while the boss is uncleared). The player re-gears, retries, and receives one boss chest on clearing.

**Handling**: failure is **delay only** — no deduction of held inventory, and no "failure compensation chest". This is Pillar 1's direct statement: retreating costs **time and this floor's boss chest**; failure postpones "obtaining", it does not "lose what you had".

### E5 — Leaving a floor with an unopened boss chest

**If the player clears floor 5 without opening the boss chest and moves to floor 6**: the chest in `pending` **persists** until opened.

**Handling**: **"once per floor" is a production constraint, not a holding constraint** (R5). The player may stockpile boss chests and open them together — consistent with stockpiling ordinary chests, and it affects no values (`eventId` was fixed at production).

### E6 — Mixing auto and manual opening

**If the player opens 5 chests then switches to auto mode**: the remaining chests open automatically **in queue order**, with contents identical to manual mode one-for-one.

**Handling**: the two modes **do not change contents** (R7), because `eventId` was fixed at accumulation and opening only consumes the ordinal. Switching modes changes only "who triggers", never any RNG value.

### E7 — An `eventId` allocated but the chest discarded

**If a chest is born while `queue` is at 30**: **no `eventId` is allocated**, so `cursor` does not advance.

**Handling**: a detail, but a critical one for R8. If the ordinal were allocated then discarded, `cursor` would grow with time away (measured: 18 h differs by 0, **24 h by 10**, **72 h by 90**). Those ordinals are never consumed, but they change the **value** of `cursor` — and `cursor` is a save field, which the envelope's migration treats as state to preserve. **Ordinals go only to chests that will exist.**

### E8 — `pending` present while `queue` is full

**If `queue.length = 30` and a boss chest is in `pending`**: ordinary accumulation stops; the boss chest is **unaffected** (R5: it does not consume a slot).

**Handling**: `pending` and `queue` are **two independent collections**, and the cap applies only to `queue`. An AC must assert separately that "a boss chest can still be produced while `queue` is full".

## Dependencies

**Upstream (3, all have GDDs)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **9** loot-and-auto-pickup | **hard** | `dropOne(rngState, lootBand, floor)`; `RARITY_WEIGHTS[lootBand]` | ✅ system 9 lines 484 / 506 list this system |
| **2** counter-rng | **hard** | `allocEvent` (once per chest at accumulation), `nextUint32(seed, CHEST, eventId, i)`, `weightedPick(h,w)`; `RNG_DOMAIN.CHEST = 3` | ✅ system 2 lines 192 / 509 list this system |
| **3** item-and-affix-model | **soft** (via 9) | no direct interface — this system is unaware of item shape | ✅ system 3 lines 176 / 493: this system is unaware of shape |

**Downstream (3, none has a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **19** bag-cap | **hard** | chest output enters the bag; overflow follows system 19's rules |
| **21** return-summary-panel | **hard** | how many chests accumulated this return |
| **25** vue-panels | **soft** | the open chest UI, chest counts |

**Called concurrently (not dependencies)**:

| System | Interface | Status |
|---|---|---|
| **16** run-progression | provides "which floor, which band" | ✅ fields already in the envelope |
| **18** offline-simulation | calls `stepChests(elapsedSeconds)` at C-3 position 4 | ⚠ 18 not designed; order fixed |
| **10** auto-explore-and-encounters | provides floor and band; this system does **not** read stall state | ✅ system 10 written |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unmet |
|---|---|
| system 9's `dropOne` must be the only drop entry | chest and kill logic drift apart |
| system 2's `allocEvent` ordinals must be unique and increasing | opening unreproducible, C-3 fails |
| system 2's `nextUint32` must be pure (never advances `cursor`) | opening would change `cursor`, click order would affect results |

**What this system requires of downstream**:

| Obligation | If unmet |
|---|---|
| system 19 must accept chest output and apply overflow rules | chest opens but items are lost |
| system 18 must call this system at C-3 position 4 | open ordinals shift, every later drop changes |
| system 25 must open in queue order or impose no order | a forced click order breaks R8's guarantee |

**This system explicitly does not**: roll contents (→ 9), construct items (→ 3), manage bag capacity (→ 19), price essence (→ 13), dissect floors (→ 10), judge bosses (→ 15), record advancement or stalling (→ 16).

## Tuning Knobs

**This system has 4 real knobs**: 3 global constants and 1 guarantee table.

| Knob | Current value | Source | Safe range | Effect of raising | Effect of lowering |
|---|---|---|---|---|---|
| `CHEST_INTERVAL_S` | **2160** (36 min) | this system | 1800–3600 (30–60 min) | 8 h no longer reaches 13; 18 h no longer caps, so the 30 cap never engages | saturates 30 within 8 h, so the most common absence always hits the cap (the failure mode the concept names) |
| `CHEST_CAP` | **30** | this system | 20–40 | staying away longer pays more, drifting from "chests are not the depth reward" | caps before 18 h, so the normal 8 h absence cannot fill |
| `CHEST_TIER_WEIGHTS` | **`[60, 30, 10]`** | this system | each >= 1, any sum | more high tiers, mean items/chest rises (currently 1.5) | mean items/chest falls, chests feel less present |
| `BOSS_CHEST_RARITY` | **`{0:rare, 1:epic, 2:legendary}`** | this system | may move down, never up | moving up supplies strength across bands (band-0 legendary = system 9's D7) | moving down stops boss chests being "one step above this floor's other drops" |

**Values that are not knobs** (stated so they are not mistaken for adjustable):

| Value | Property | Why it is not a knob |
|---|---|---|
| whole-second accumulation | data-authoring rule | non-integer seconds would make online and offline diverge in chest count (concept line 378) |
| `eventId` allocated at accumulation | C-3 contract | moving it to open time would let click order affect every drop |
| `queue`/`pending` two collections | envelope fields | merging them would make boss chests consume the 30 |
| `dropOne` as the only content entry | system 9's reverse obligation | writing a second one would let the two drop paths drift |

**Knob interactions (important)**:

| Pair | Interaction |
|---|---|
| **`CHEST_INTERVAL_S` ↔ `CHEST_CAP`** | Together they set "hours to saturate": `cap × interval / 3600`. Currently `30 × 36 / 60 = 18 h` (exactly what concept line 509 asks for). **Changing only one breaks this number** — raising the interval to 48 min with the cap unchanged pushes saturation to 24 h. |
| **`CHEST_TIER_WEIGHTS` ↔ system 9's throughput** | Mean 1.5 items × 10 chests / 6 h ≈ 15 items, a small fraction of kill drops in the same window. Raising the weights will not make chests the main throughput; it only nudges that ratio. |
| **`BOSS_CHEST_RARITY` ↔ the band's `level_cap`** | Boss chests are one of the three routes Pillar 6 endorses; dropping band 2 from legendary to epic narrows the strength exit when stuck in band 2. |

**Verified calibration points** (recheck all five after any knob change):

| Duration | Chests | Source |
|---|---|---|
| 1 h | 1 | concept line 503 |
| 4 h | 6 | concept line 504 |
| 8 h | 13 | concept line 505 |
| 12 h | 20 | concept line 506 |
| 18 h | 30 (capped) | concept line 507 |

**The current constants reproduce all five rows of the concept table exactly** (verified with Python 2026-12-04).

## Visual/Audio Requirements

**This system does have direct audio-visual output** — that is its difference from system 10. Chests are things the player **sees and clicks**.

| Element | Requirement | Owner |
|---|---|---|
| Isometric projection of chests | N chests at the door, spacing from art bible §4.4 `spacingMultiplier` | 24 isometric-scene |
| **Readable difference between the three tiers** | A 1/2/3-item chest must be **distinguishable at a glance** (size or glow difference), or the player cannot predict yield | 23 lantern-rendering |
| Open feedback | each item pops out; rarity frame colour per system 3's four tiers | 25 vue-panels + art bible |
| Boss chest | **a different shape** from ordinary chests (not a recolour of the same one) | art-director |

**Forbidden audio-visual behaviour**: **no "almost at 30" urgency effect**. Concept line 226 states plainly that this is not an absence penalty; any "almost full, don't waste it" flashing would make it one.

**Sound**: chest-opening SFX belong to the `sound-designer`; this system only supplies the fact "how many opened, and of which tier".

## Game Feel

**Partially applicable.** `Category: Economy`; this system has input response (clicking to open) but **no real-time element**.

"Feel" here means the **rhythm of opening**: 10 chests should be "a run of quick pops", not "10 confirmations". If every open needed a confirmation the player would treat "open all" as the default — which would mean a single open's feedback is not good enough.

**Not applicable**: this system produces no moment needing player reaction, and has no failure state. An open cannot "go wrong".

## UI Requirements

**This system has a UI**, unlike system 10.

| Consumer | Reads | Shows |
|---|---|---|
| **21** return-summary-panel | `queue.length`, `pending` | "10 chests at the door" |
| **25** vue-panels | queue, tiers, open results | the open-chest screen; an "open all" button |
| **25** | `filter` (system 9's) | whether a produced item is filtered (but filtering belongs to 9) |

**Required UI behaviour**:

1. **"Open all"** — opening 10 chests one at a time would feel like a chore
2. **Tier predictability** — before opening, show whether this chest is 1 item or 3
3. **An auto-open toggle** — concept lines 69 / 76 promise "auto or manual"

**Forbidden UI behaviour**:

1. **Must not show "loss after 30"** — there is no loss; stopping accumulation is all there is
2. **Must not require confirming each open**
3. **Must not sort opening by rarity** — click order does not affect contents (R8), and the UI must not imply it does

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `game-concept.md` line 76 | "three chest tiers" gains its first definition: **by item count 1/2/3**, weights `[60,30,10]` | ✅ defined in this file |
| **X2** | `state-envelope-and-migrations.md` line 120 | ~~the `chests` slice must gain `autoOpen`~~ **✅ closed 2026-12-25 (C-10): the setting lives in `session.autoOpenChests` (owned by 20, already in its v2 slice), and does NOT go in the `chests` slice.** This system only **reads** it, never writes it | ✅ closed |
| **X3** | `loot-and-auto-pickup.md` R4 | that row still says `dropCount(floor) = floor.lootTable.dropMultiplier`, while D4 already ruled that `lootTable` does not exist and that system 9 owns `LOOT_BY_BAND[lootBand]`. **D4's decision never reached R4's body**; it only exists in Open Questions. | ❌ **not landed** (a pre-existing system 9 defect) |
| **X4** | `loot-and-auto-pickup.md` AC8 | that AC still says "`dropOne` advances `cursor` 3 times", while D1 already ruled "one `allocEvent` + `index` 0/1/2". **This system's F3 follows D1's decision**, but system 9's body is unchanged. | ❌ **not landed** (a pre-existing system 9 defect) |

> **X3/X4 are not introduced by this system.** They are direct evidence that system 9's D4/D1 decisions were "written into Open Questions but not into the body". This system follows the **decisions**, not the body — because the body is wrong. This is the second time this has been hit in as many systems and should be recorded as a process problem at system 9's re-review.

### Values this system references in other documents

| Document | Section / line | Referenced content |
|---|---|---|
| `game-concept.md` | 69 | "players will set offline to auto-open" ← R7 auto mode |
| `game-concept.md` | 76 | "three chest tiers + boss chest, cap 30" ← R3/R5/R2 |
| `game-concept.md` | 104 / 141 | "what is lost is time and this floor's boss chest" ← R5/E4 |
| `game-concept.md` | 158 | "chest cap 30, caps chests only" ← R2 |
| `game-concept.md` | 226 | "not an absence penalty… nothing lost or deducted" ← R1/R2/E3 |
| `game-concept.md` | 372 | "the 30 cap is not a stall" ← R2's note |
| `game-concept.md` | 378 | "even opening a chest must be whole seconds" ← R1's integer seconds |
| `game-concept.md` | 498–511 | the five-row 36 min/chest table ← F1's calibration points |
| `game-concept.md` | 511 | "chests are not the depth reward; floors and boss chests carry it" ← R3/R6 |
| `game-concept.md` | 676 | "boss chests guarantee top tier" ← R6 (changed to an explicit table) |
| `loot-and-auto-pickup.md` | R3 / 99 | the three `RARITY_WEIGHTS[lootBand]` tables ← F4's "modal rarity" derivation |
| `loot-and-auto-pickup.md` | 506 | "system 11 must reuse `dropOne`" ← R4 |
| `loot-and-auto-pickup.md` | D1 / D4 | one `allocEvent` per event; `LOOT_BY_BAND` self-owned ← F3 / X3 / X4 |
| `counter-rng.md` | 192 | "11 chest count and contents: `allocEvent` + `hash32(seed, CHEST, eventId, i)`" ← R8 |
| `counter-rng.md` | 521 | "the chain `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`" ← R8 |
| `state-envelope-and-migrations.md` | 120 | `chests` slice = `queue`, `pending` ← state definition; X2 proposes adding a field |
| `floor-and-boss-definitions.md` | 439–447 | a boss every 5 floors; one `bossId` per floor ← R5's structural premise |

### Three clarifications that must be stated (to prevent misreading)

**① This system produces no strength, only the "chest" container.** Contents belong to system 9, item shape to system 3. Anyone writing rarity weights here has copied the drop logic a second time.

**② The 30 is saturation, not a penalty.** Stop at 30, nothing held is touched, and only chests are capped (XP and kill drops continue). Any "almost at 30" urgency effect violates concept line 226.

**③ `eventId` is allocated at accumulation, not at open.** This is the easiest rule to get wrong: it guarantees click order affects no RNG value. The ACs test it directly with "out-of-order opening yields identical results".

### Reverse obligations: obligations this system imposes on downstream

| Obligation | Consequence if unmet |
|---|---|
| system 18 must call this system at C-3 position 4 | open ordinals shift, every later drop changes |
| system 25 must offer "open all" | 13 confirmations make opening a chore |
| system 19 must accept chest output | chest opens but items are lost |
| system 24 must give boss chests a different shape | the player cannot distinguish them |

### A process problem to record at system 9's re-review

System 9's D1 and D4 both have **decisions taken but the body unchanged**. This system's X3/X4 are two pieces of on-site evidence. The re-review should adopt "a decision is the body" as a checklist item — otherwise later systems write to the decision while system 9 keeps its old body, and the two diverge silently.

## Acceptance Criteria

Each is independently verifiable by QA. **The literals below were calculated with Python on 2026-12-04.**

### Group A — Accumulation (F1, R1, R2)

| # | Assertion | Verification |
|---|---|---|
| **AC1** | `2,159 s` → 0 chests; `2,160 s` → 1 chest | boundary |
| **AC2** | `4,319 s` → 1; `4,320 s` → 2 | boundary |
| **AC3** | 8 h → 13 chests (formula value) | literal |
| **AC4** | 6 h (21,600 s) → 10 chests; `elapsedSec > 21600` never occurs (20 clamps). The 18 h → 30 formula value is still unit-testable via `scheduledChests(64800, 0) = 30`, but that input is **unreachable** | literal (formula) + boundary (real ceiling) |
| **AC5** | 24 h → 30; 72 h → 30 (no further growth) — both are **unreachable inputs** after the 6 h clamp; kept only because F1's formula defines them | literal |
| **AC6** | `alreadyHeld = 10`, +8 h → 23 total | literal |
| **AC7** | **`alreadyHeld = 18`, +8 h → 30 total** (not 31) | divergence point |
| **AC8** | **`alreadyHeld = 30`, +8 h → still 30** | divergence point |
| **AC9** | accumulation reads whole seconds only; no `Date.now` / `Math.random` | `grep` |
| **AC10** | when the party is stalled (`consecutiveBossLosses >= 5`), `accumulateChests` returns the same reference: no new chests, no `eventId`, `cursor` unchanged; chests accumulated before the stall are kept | behaviour (N-C) |
| **AC11** | at 30 held, **no `eventId` is allocated**; `cursor` does not advance | E7 |

### Group B — Tier and contents (F2, F3, R3, R4)

| # | Assertion | Verification |
|---|---|---|
| **AC12** | tier distribution 60/30/10 → item counts 1/2/3 | statistical |
| **AC13** | mean items/chest = 1.5 | literal |
| **AC14** | `CHEST_TIER_ITEMS.length != CHEST_TIER_WEIGHTS.length` → rejection | config check |
| **AC15** | a single weight of 0 → rejection (F4a) | config check |
| **AC16** | opening **does not advance `cursor`** | literal |
| **AC17** | a three-item chest uses `index = 0/1/2`; a one-item chest uses only `index = 0` | literal |
| **AC18** | this system's source contains **no** rarity weight table and no `affixSeed` derivation | `grep` + manual |
| **AC19** | **out-of-order opening (reverse, skipping) yields identical items** | R8's core |

### Group C — Boss chests (F4, R5, R6)

| # | Assertion | Verification |
|---|---|---|
| **AC20** | boss not cleared → no boss chest | literal |
| **AC21** | boss cleared → one chest in `pending`; **never two** for one floor | literal |
| **AC22** | boss chests **do not consume** the 30 in `queue` | E8 |
| **AC23** | a boss chest **can still be produced** when `queue` is at 30 | E8 |
| **AC24** | band 0 → rare; band 1 → epic; band 2 → legendary | literal |
| **AC25** | boss-chest rarity **contains no randomness** (same band, same result) | literal |
| **AC26** | failure does not deduct held inventory | E4 |
| **AC27** | an unopened boss chest persists across floors | E5 |

### Group D — Opening modes (R7, R8)

| # | Assertion | Verification |
|---|---|---|
| **AC28** | auto and manual modes produce **identical items** for the same queue | end-to-end |
| **AC29** | switching modes changes no `cursor` value | literal |
| **AC30** | offline (`stepChests`) and online produce the same chest count | end-to-end |
| **AC31** | a chest consumes exactly **one** `eventId` | literal |

### Group E — Contracts

| # | Assertion | Verification |
|---|---|---|
| **AC32** | this system takes contents only via `dropOne`; no second path | `grep` |
| **AC33** | this system does not read system 16's stall state | `grep` |
| **AC34** | `queue` / `pending` are two independent collections | type/assertion |
| **AC35** | same `(savedState, elapsedSec)` always yields the same output | purity |

### Explicitly not accepted

| Not done | Reason |
|---|---|
| rarity weights | belongs to system 9 |
| item shape | belongs to system 3 |
| bag overflow | belongs to system 19 |
| essence pricing | belongs to system 13 |
| boss judgement | belongs to system 15 |
| stall detection | belongs to system 16 |

> **AC7 / AC8 / AC19 are this system's most important rows.** AC7/AC8 are F1's only divergence region (`alreadyHeld > 17`); AC19 is R8's entire purpose — if out-of-order opening changed output, C-3 would break here.

## Open Questions

| # | Question | Blocks what | Answerable when |
|---|---|---|---|
| **OQ1** | ~~`autoOpen` has no home in the envelope.~~ **✅ closed 2026-12-25 (C-10): `session.autoOpenChests` (a v2 slice field of system 20, default `true`).** This system reads it; the writer is 20's `setAutoOpenChests`, the UI is 25's settings panel. R7's auto mode is therefore persistable, and 21's screen 2 is no longer unreachable | ✅ closed |
| **OQ2** | **The boss chest's item count is undefined.** This system fixes its **rarity** (F4) but not how many items it yields. "Better than a parallel chest" implies >= 2, but there is no basis for a number. | the boss chest's strength | Stage A, or decided with system 9 |
| **OQ3** | **Is `BOSS_CHEST_RARITY`'s "one step above modal rarity" a construction rule or a post-hoc observation?** The current table (rare/epic/legendary) was derived from each band's modal tier. If system 9 retunes its weights at Stage A, this table must be recomputed — it needs an executable rule, not three hardcoded values. | maintainability when weights change | system 9 re-review |
| **OQ4** | **`CHEST_TIER_WEIGHTS = [60,30,10]` has no basis.** It yields 1.5 items/chest, but nothing measured supports it. | mean items per chest and how present chests feel | Stage A |
| **OQ5** | **Does accumulating while stalled create new strength outside the intended band?** This system's argument rests on "chest contents are `lootBand`-limited, so the same band adds no strength". But `ilvl = floor`, and **different floors in the same band have different `firstFloor`** — a chest opened on stalled floor 12 has `ilvl = 12`, better than floor 11's. System 3 says `ilvl` is stored-and-unused in MVP, so no impact today; if Alpha enables `ilvl`-gated affix pools, that argument fails. | whether E3's argument holds long-term | when system 3 enables `ilvl` |
| **OQ6** | **Who fixes system 9's body/decision divergence (X3/X4)?** This system follows D1/D4's **decisions**; system 9's body is still the old spelling. The two documents currently **contradict each other**, both claiming to be right. | consistency between systems 9 and 11 | system 9 re-review |

**Four things that are not open questions** (decided; written down so they are not treated as pending):

- **The three chest tiers = 1/2/3 items** — user decision 2026-12-04.
- **The 30 excludes boss chests** — user decision 2026-12-04.
- **Accumulation stops while stalled** — N-C, 2026-12-25, superseding the 2026-12-04 decision.
- **`eventId` is allocated at accumulation** — R8, a direct C-3 requirement.

> **OQ5 is the only place this system's argument depends on someone else's implementation choice.** E3's defence ("re-farming while stalled adds no strength") holds in MVP because `ilvl` is unused. If system 3 later lets `ilvl` decide affix pools, a high-floor chest in the same band becomes better than a low-floor one and E3 must be re-argued — either accept that "stalled on a high floor does slowly make you stronger", or make `ilvl` not advance while stalled. That should not be assumed away quietly inside this system.
