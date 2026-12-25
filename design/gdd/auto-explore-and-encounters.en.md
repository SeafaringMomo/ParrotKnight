# Auto-Explore and Encounters

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-04
> **Last Verified**: 2026-12-04
> **Creative Director Review (CD-GDD-ALIGN)**: **APPROVE 2026-12-04** — Phase 5 run in-session. Each pillar is served by a rule, not only by fantasy text: Pillar 2 by F1's 40 min/floor (the mechanism behind "2–3 boss checks per absence") and R5's "only Boss blocks"; Pillar 6 by the fact that this system grants no strength itself and its 10-encounter anchor is what lets `level_cap` fire at all; Pillar 4 by E1 (a defence-stacked build slows the floor toward the 48-minute ceiling, so "turtle up" has a real cost). Anti-pillars hold: R3 forbids constructing enemy rows; stance and equip choices stay in systems 14/8, and AC24 asserts system 10 does not return a stance.
> **Implements Pillar**: Pillar 2 "the road walks itself" (primary) — this system is offline advancement's pace source; Pillar 6 "you cannot grind your way to the answer" — 10 encounters per floor is the rate at which "one more day" stops producing strength

## Summary

This system splits a floor into 20 rooms and 10 encounters, lets the clock walk them automatically, and implements the three terrain hazards. It is Pillar 2's executor in the time dimension: a floor takes about 40 minutes, so an 8-hour absence crosses exactly 10–13 floors and 2–3 walls, no more and no less. It is also the rate precondition for system 7's level cap to be visible to the player — 10 encounters per floor is what decides how many battles a level costs.

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions` (4), `counter-rng` (2)

## Overview

This system splits a floor into **20 rooms** and **10 encounters**, and lets the clock walk them automatically. It is "the road walks itself" in the **time dimension** — without it the offline simulation has nothing to advance; with it, an 8-hour absence crosses exactly 10–13 floors and 2–3 walls, which is what Pillar 2's absence contract requires.

It has three non-interchangeable duties:

1. **The floor's anatomy.** Room count and per-room walk time decide how long a floor takes. Anchor: **20 rooms × 110 s + 10 encounters × 20 s = 40.0 min/floor**. This is not taste; it is back-derived from Pillar 2: an absence may advance only 2–3 boss checks, bosses sit on floors 5/10/15, so 8 hours must land on 10–15 floors — ≤ 48 min per floor. **Walking alone is already 36.7 minutes**, so the feasible band is **36.7–48 minutes** (not 32–48; anything below 36.7 is unreachable at this anchor), corresponding to 0–68 s average battle time.
2. **Encounter draw.** Each encounter uses system 2's counter RNG to pick which lineup (`slot` × `family`), weighted by `encounterWeights`. The draw only ever selects **a row already in that floor's `enemies[]`**; it never generates new enemy numbers.
3. **Terrain hazard execution.** System 4 only declares "which floor carries which hazard"; this system is the **only** place the rule is implemented — band 1's narrow (only one companion stance active at a time), band 2's corrosion (`CORROSION_ONSET_SEC = 20` s, then armour mitigation halves). Offline and online call the same function.

**It explicitly does not own**: enemy numbers (→ 4), combat resolution (→ 6), drops (→ 9), chest triggers (→ 11), floor advancement and stall detection (→ 16), how `levelCap` grows (→ 7), or stance choice (→ 14).

**Two connected consequences that must be admitted.**

- Anchor A yields about **1.1 chests/floor** (40 min ÷ 36 min/chest), so the "30 chest cap" tops out at exactly 18 hours of absence — the intent of concept line 509. This system only has to not break it.
- Anchor A's 10 encounters give **`level_cap`'s calibration a concrete number**: band 0 needs 7,600 cumulative XP from level 1 to 20; to land at 80% of the cap on a normal band clear, a floor must supply 1,216 XP, i.e. **122 XP per encounter on average**. That number belongs to **system 4's `EnemyRow.xpReward`**; this system only states it as a constraint. If `xpReward` is taken literally at system 7's "40 XP = one level", band 0 reaches only 26% of its cap and the cap never fires — which is exactly system 7's primary risk.

## Player Fantasy

**Positioning `[C] both`**. `Category: Gameplay`, routed through `/design-system` as the **Level/world systems** row: primary `game-designer`, supporting `level-designer` (spatial), `world-builder` (lore). Has passed the `creative-director` lens.

**Fantasy in one line**: **"It keeps walking. When I come back, it has already reached the place it can't get past."**

**Player moment**: away for 8 hours. They open the game; the party is stopped in front of floor 12's boss, the bag holds about 442 more items (after filtering), the XP bar is at 80%, and there are 13 chests. They saw no battle happen — they see **a road already walked**. The only action that is truly theirs is judging whether what these 8 hours produced is enough, and deciding whether to change the build.

**Why the anchor is "walking" rather than "fighting"**: combat here is automatic and can be settled offline; if the fantasy were "it fights well", it would pull the player back toward manual combat, conflicting with the anti-pillar "no real-time skill axis". **"Walking" is the only verb that belongs both to the offline simulation and to the player's control** — the player decides the route (which floor), the cadence (how often to return), and when to stop at a wall.

**The trade-off among three anchors**:

| Anchor | Kept? | Reason |
|---|---|---|
| "It fights beautifully" | ❌ | Combat is a presentation layer, not a skill axis; this system does not own combat presentation |
| **"It keeps walking, and stops at the wall"** | ✅ **primary** | The only verb belonging to both the offline simulation and the player's judgement |
| "The terrain is punishing what I stacked" | ✅ secondary | The three hazards are Pillar 4's "every choice has a cost" speaking at the environment layer |

**What the fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| The pace must be **predictable** | F1: 40.0 min/floor is fixed, not random |
| Where it stops must be a **wall**, not "tiredness" | R5: only the boss check blocks; everything else is deferred |
| Terrain hazards must **change build judgement**, not decorate | R7: narrow and corrosion each remove one axis, and offline/online run the same rule |
| Offline and online must **walk the same road** | C-3: the same `stepFloor()`, the same call order |

**What this fantasy does not promise**: it does **not** promise "the longer it walks, the stronger you get". Pillar 6 is explicit: on a stuck floor, walking longer yields zero marginal strength. This system guarantees a **readable progress**, not convertible strength.

**Lens notes (level-designer / ai-programmer)**: level-designer pointed out that if "20 rooms" are all the same room, the player stops reading it by floor 3 — so `corridorRoomPermille` must genuinely change the **ratio of room types**, not just the **count**. ai-programmer pointed out that `encounterWeights` must be able to express "this floor leans toward a particular slot", or band 2's `flank` (the only enemy bringing incoming penetration) gets diluted below legibility.

## Detailed Design

### Core Rules

**R1 — A floor = 20 rooms + 10 encounters, interleaved.**
`ROOM_COUNT = 20`, `ENCOUNTER_COUNT = 10`. Room walk `ROOM_S = 110` (seconds). Encounters are **evenly inserted** into the room sequence (one at rooms 2, 4, 6 … 20) — not 20 rooms then 10 battles back to back.

**R2 — A floor's total time = walking + fighting, both in whole seconds.**

```
T_floor = ROOM_COUNT × ROOM_S + Σ ceil(battle_i.tMs / 1000)
```

Each battle's `tMs` comes from system 6's `resolveFloorCombat`, **rounded up to whole seconds** before accumulating. A period like 1313 ms, left un-quantised, accumulates ten-plus seconds over 10 battles, and offline may then never reach the boss (system 4 R12 and concept line 378's data-authoring rule).

> **This system's controllability boundary.** This system decides room count and encounter count but **cannot** decide how long a battle takes — that is determined jointly by system 4's enemy numbers and system 5's player output. So `T_floor` is a **joint constraint**: walking is **36.7 min, the floor** (any battle time only adds to it), 40.0 min corresponds to 20 s average per battle, and the 48 min Pillar 2 ceiling is breached at 68 s average. See §Formulas F1.

**R3 — Encounter draw selects only from this floor's `enemies[]`; it never generates numbers.**

```
drawEncounter(h, floor) -> EnemyRow
  w = floor.encounterWeights          # int[], same length and order as enemies[]
  i = weightedPick(h, w)
  return floor.enemies[i]
```

**This system is never allowed** to construct an `EnemyRow` — all enemy numbers come from system 4's rows. The draw only decides "which kind of enemy this floor's encounters field".

> **Why not `rangeDraw`.** `rangeDraw(h, 0, len−1)` is uniform; `encounterWeights` exists precisely to express "this floor leans toward a slot". System 2's `weightedPick(h, weights)` is provided for this, and system 9 already uses it to pick rarity — using the same function in both places means there is only one place for the replay order to go wrong.

**R4 — Each encounter consumes exactly one `allocEvent`.**

```
eventId = allocEvent(cursor)                    # one ordinal per encounter
h       = nextUint32(seed, ENCOUNTER, eventId, 0)
enemy   = drawEncounter(h, floor)
```

Isomorphic with system 9's "one event per drop". `index` is only ever 0 — one encounter needs one sample. **Never** draw twice within one encounter (that would decouple "how many battles were fought" from "how many cursor steps were taken", breaking C-3's replay).

**R5 — Only the boss check blocks advancement.**

Within a floor: rooms walked, encounters fought, and any of the four `outcome` values all **continue**. At a boss floor: call system 15; `pass` → next floor, `fail` → stay. **The loss streak belongs to system 16**; this system does not hold it.

> **`timeout` and `retreat` do not clear the floor.** They leave the party on the same floor **retrying the same encounter**, but do not block in-floor advancement — otherwise one retreat would stall an 8-hour absence at room 3. This matches system 6's four-value `outcome`: the four values distinguish **why it ended**, not **whether advancement continues**.

**R6 — `hazard` is implemented here, and only once.**

| hazard | What this system does | What it does not do |
|---|---|---|
| `none` | nothing | — |
| `narrow` | at each encounter start, declares to system 14 "only 1 stance is active this encounter" | **Does not choose** which one — that is system 14's judgement |
| `corrosion` | passes `corrosionOnsetSec = CORROSION_ONSET_SEC` to system 6's `resolveFloorCombat` | **Does not implement** the halving — system 6's R9 already does; this system only passes the constant |

**Offline and online call the same `stepFloor`; neither writes its own.** This is a direct C-3 requirement: if 18 implements corrosion itself, an 8-hour absence and 8 hours of watching produce different results.

**R7 — `corridorRoomPermille` changes the room-type ratio, not the count.**

`corridorRoomPermille ∈ [0, 1000]` is the **corridor-room** share of the 20 rooms (permille). It does not change `ROOM_COUNT`; it changes the distribution in `rooms.types`, which systems 24/23 then project into light-pool spacing.

**R8 — `rooms` is an abstract description of 20 rooms, not coordinates.**

```
rooms = { count: 20, types: int[20] }   # types[i] ∈ {0 = room, 1 = corridor}
```

`count` must equal `ROOM_COUNT`; `types` is determined by `corridorRoomPermille`: exactly `round(corridorRoomPermille × 20 / 1000)` ones, the rest zero. **No pixel values, no light-pool coordinates** — projection belongs to system 24. The **arrangement** of room types is derived deterministically from the floor number (the same floor always yields the same arrangement), not from RNG — otherwise the corridor layout would change on every reload.

**R9 — This system has no internal state; it is a pure function.**

```
stepFloor(input: FloorInput) -> FloorResult
```

`FloorInput` carries: current floor, `cursor`, the **already-composed `player`** (i.e. system 8 `compose`'s `block.flat` + `PEN_permille`), the `StanceModifiers`, and rooms completed. `FloorResult` returns: new `cursor`, each `CombatOutcome`, whether the floor was cleared, whether the boss was reached, seconds elapsed. **No `Math.random`, no `Date.now`** — the clock is held by the caller (18 or the live loop).

```ts
interface FloorInput {
  floor: int;
  cursor: uint32;
  player: { POW, SPD, VIT, HP, RES, PEN: int };   // = block.flat five attrs + PEN_permille
  stance: StanceModifiers;                        // system 14's four multipliers
  roomsDone: int;                                 // 0..20
}
```

> **N-3/C-2: the old draft wrote this item as "the player's `StatBlock`", and that cannot feed `CombatInput`.** System 6's `CombatInput.player` wants five integers + `PEN` at the **top level**, whereas `StatBlock` is `{flat:{...}, PEN_permille}` — passing it whole is the wrong shape, and picking fields out of it bypasses this system's types. This system now explicitly receives **the already-composed top-level five attributes** (the same two fields of the `StatBlock` that 15 reads), and **carries `stance` through into `resolveFloorCombat`** (R2b's `companion.stance`); without it, stance is inert in ordinary combat. This system still does no attribute composition — it only arranges system 8's output into the shape system 6 wants.

### States and Transitions

**This system holds no cross-call state.** The only "state" is the caller-supplied "rooms completed" (`roomsDone ∈ [0, 20]`), which lets a single `stepFloor` resume from any room — required for offline segmented advancement.

| From | Event | To | Side effect |
|---|---|---|---|
| `roomsDone = n < 20` | walk to room n+1 (`ROOM_S`) | `roomsDone = n+1` | +110 s; if that room has an encounter, go to the encounter table below |
| room has an encounter | draw → `resolveFloorCombat` | `roomsDone` unchanged | +`ceil(tMs/1000)` s; `cursor + 1`; one of four `outcome` values, **all continue** |
| `roomsDone = 20`, no boss | floor done | `cleared = true` | caller moves to the next floor |
| `roomsDone = 20`, has boss | call system 15 | `pass` → `cleared = true`; `fail` → `blocked = true` | this system only reports "blocked", **does not record the streak** (→ 16) |
| `blocked = true` | new build submitted (→ 8) | call `stepFloor` again | restart from the boss check; rooms are not re-walked |

> **Is `roomsDone` part of the `progression` slice?** **No.** This system owns no save fields: offline runs a whole floor in one call and `roomsDone` lives only inside `FloorInput`; the live loop keeps it in memory and restarts from `floor` on load (a floor is the minimum save granularity). This minimisation is deliberate — if "walked to room 13" had to persist, every return would add a migration dimension.

### Interactions with Other Systems

**Upstream (2, both have GDDs)**:

| System | Provides | How this system uses it |
|---|---|---|
| **2** counter-rng | `allocEvent`, `nextUint32`, `weightedPick`; `RNG_DOMAIN.ENCOUNTER = 2` | R3/R4's one draw per encounter |
| **4** floor-and-boss-definitions | `rooms`, `corridorRoomPermille`, `encounterWeights`, `enemies[]`, `hazard`, `bossId` | R1/R7/R8's anatomy; R3's draw source; R6's hazard declaration |

**Called concurrently (not dependencies — partners in the same tick's order)**:

| System | Relationship |
|---|---|
| **6** combat-resolution | this system calls `resolveFloorCombat`; **6 does not depend on 10**. Order fixed as `6 → 8 → 10 → …` (C-3) |
| **14** companion-and-stances | this system declares `narrow` to it; it returns the active stance. **14 is not yet designed**, interface **provisional**: `getActiveStance(hazard, stances) -> Stance` |
| **15** boss-build-check | this system calls it at boss floors; 15 not yet designed, interface provisional: `resolveBoss(build, bossDef)` |

**Downstream (4, none has a GDD)**:

| System | What it reads |
|---|---|
| **11** chest-system | the floor's room/encounter pacing (chests accumulate between rooms) |
| **16** run-progression-stall-and-band-gate | the `blocked` signal; this system reports "stuck", 16 records the streak and judges the stall |
| **18** offline-simulation | `stepFloor` is replayable |
| **23/24** lantern-rendering / isometric-scene | `rooms.types`, `corridorRoomPermille` |

**What this system promises them**:

1. each encounter advances `cursor` exactly **1** (`allocEvent` once, `index = 0`)
2. `drawEncounter` returns only a row of `floor.enemies[]`, never a constructed one
3. `stepFloor` is pure: no `Math.random`, no `Date.now`
4. all durations are whole seconds
5. there is one `hazard` implementation; offline and online call the same `stepFloor`

## Formulas

### F1 — Floor time

The `floorTimeSec` formula is defined as:

```
floorTimeSec(floor, battles) = ROOM_COUNT × ROOM_S + Σ_{i=1..ENCOUNTER_COUNT} ceil(battles[i].tMs / 1000)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `ROOM_COUNT` | int | 20 | constant (this system) | rooms per floor |
| `ROOM_S` | int | 110 | constant (this system) | seconds to walk one room |
| `ENCOUNTER_COUNT` | int | 10 | constant (this system) | encounters per floor |
| `battles[i].tMs` | int | ≥ 0 | system 6 `resolveFloorCombat` | actual battle duration in ms of battle i |

**Output Range:** minimum `20 × 110 = 2,200 s = 36.7 min` (all battles 0 ms, impossible); typical 40.0 min (20 s average); the Pillar 2 ceiling corresponds to a maximum of **48.0 min** (68 s average).
**Example:** battle ms `[12500, 9800, 13000, 11500, 12000, 10400, 9900, 13100, 12700, 11300]` → per-battle ceil `[13,10,13,12,12,11,10,14,13,12]` s, total 120 s → `2200 + 120 = 2320 s = 38.7 min`.

**Boundaries:**

| Input | Result |
|---|---|
| all battles `tMs = 0` | `2,200 s` (a walk-only floor) |
| average `tMs = 20,000` | `2,400 s = 40.0 min` (anchor) |
| average `tMs = 68,000` | `2,880 s = 48.0 min` → **Pillar 2 ceiling** |
| average `tMs > 68,000` | **breaches the Pillar 2 ceiling**: an 8 h absence cannot cover 10 floors |

**Invariants:** `floorTimeSec` is whole seconds; both `ROOM_COUNT × ROOM_S` and each `ceil(tMs/1000)` are integers.

> **Why `ceil` and not `round`.** System 4 R12 requires "walk a room / kill a monster / cross a floor / open a chest" to each be whole seconds, or error compounds per monster. `ceil` is the **conservative** direction: it makes offline slightly slower than online, never faster — offline running faster than watched time would push "8 hours absent" further than 8 hours watched, exactly the divergence direction C-3 exists to prevent.

### F2 — Walk share and controllability

The `walkShare` formula is defined as:

```
walkShare = (ROOM_COUNT × ROOM_S) / floorTimeSec
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `ROOM_COUNT × ROOM_S` | int | 2,200 s (fixed) | constant | total walking time |
| `floorTimeSec` | int | 2,200 … 2,880 s | F1 | total floor time |

**Output Range:** 76.4% (at 48 min) to 100% (zero battle). Typical 91.7% (at 40 min).
**Example:** 40.0 min → `2200 / 2400 = 91.7%`.

**Boundaries:**

| Input | Result |
|---|---|
| very fast battles (10 s avg) | floor 38.3 min → `2200 / 2300 = 95.7%` — **walking dominates**, floor time almost pinned by this system |
| very slow battles (68 s avg) | floor 48.0 min → `2200 / 2880 = 76.4%` — battles begin to dominate, but walking is still three quarters |

> **This ratio is this system's most important self-justification.** It says "how long a floor takes" is **mostly controlled by this system**, not by combat — so Pillar 2's pacing can be calibrated by adjusting `ROOM_S` and `ROOM_COUNT` without touching enemy numbers. Conversely, if `walkShare` ever drops below 50%, combat has overtaken pacing, and the thing to change is system 4's `hp`, not `ROOM_S`.

### F3 — Encounter draw

The `drawEncounter` formula is defined as:

```
drawEncounter(h, floor) = floor.enemies[ weightedPick(h, floor.encounterWeights) ]
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | uint32 | 0 … 2³²−1 | system 2 `nextUint32(seed, ENCOUNTER, eventId, 0)` | one sample per encounter |
| `floor.enemies` | `EnemyRow[]` | 2–3 rows | system 4 | encounter kinds this floor can field |
| `floor.encounterWeights` | int[] | **same length and order as `enemies[]`**, each ≥ 1, sum ≤ 2³²−1 | system 4 | per-row draw weight |

**Output Range:** a row of `floor.enemies[]`, probability `weights[i] / Σweights`.
**Example:** `enemies = [brute, stalker, swarm]`, `weights = [5, 3, 2]` → brute 50%, stalker 30%, swarm 20%.

**Boundaries:**

| Input | Result |
|---|---|
| `weights` all 0 | **load-time rejection** (system 4 already has this rule, line 449) |
| `weights.length ≠ enemies.length` | **load-time rejection** (new in this system) |
| a single weight of 0 | **rejected** — `weightedPick` F4a requires every entry ≥ 1 (same root as system 9's D2) |
| `weights` negative or non-integer | rejected (`weightedPick` F4a) |

**Invariants:** the return value is always a member of `floor.enemies[]`; never a constructed row.

### F4 — Corridor room count

The `corridorCount` formula is defined as:

```
corridorCount(floor) = round(floor.corridorRoomPermille × ROOM_COUNT / 1000)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `corridorRoomPermille` | int | 0 … 1000 | system 4 (this system defines the semantics) | corridor-room share in permille |
| `ROOM_COUNT` | int | 20 | constant | rooms per floor |

**Output Range:** 0 (pure room floor) to 20 (pure corridor floor).
**Example:** `permille = 500` → 10 corridor rooms, 10 room rooms.

**Boundaries:**

| Input | Result |
|---|---|
| `0` | all rooms (0 corridors) |
| `250` | 5 corridors |
| `500` | 10 corridors |
| `1000` | all corridors (20) |
| `< 0` or `> 1000` | load-time rejection |
| non-integer | load-time rejection |

**Invariants:** `corridorCount ∈ [0, 20]`; `round` is half-up (`Math.floor(x + 0.5)`), matching system 4 F4's convention.

## Edge Cases

### E1 — Battle time breaches the Pillar 2 ceiling

**If player output is too low** (e.g. all VIT), each battle may far exceed 68 s. At a 120 s average, floor time is `2200 + 1200 = 3400 s = 56.7 min`, and 8 hours covers only 8.5 floors — **failing to reach floor 10**.

**Handling**: **do not clamp battle time**. How slow combat is comes from system 6's resolution; this system cannot truncate it. The consequence is that "stack defence and slow your advance" becomes a **strategic cost** — precisely the situational trade-off Pillar 4 wants. But if Stage A finds players broadly dragging to a halt, the thing to adjust is system 4's `hp`, not this system's `ROOM_S`.

> **This is the one place this system can "blame others".** Floor time is jointly determined by this system and systems 6/4; this system can only guarantee that its 36.7 walk minutes are certain.

### E2 — `encounterWeights` gives some `slot` a weight of 0

**If a floor sets `flank`'s weight to 0**: band 2's incoming penetration **vanishes entirely** on that floor — because only `flank` has non-zero `incomingPEN`.

**Handling**: **load-time rejection** (stricter than system 4). System 4 line 451 only says "allowed with a warning"; this system upgrades it to **rejection**, because removing a slot removes a mechanic, and the removal is silent — the player only feels "enemies don't hurt much here" and never learns that a mechanic was deleted from the data.

> **The difference from system 4 must be stated.** System 4's warning leaves room for "a data author may want to experiment"; this system is a **consumer**, and consuming data with a mechanic missing is a mechanic missing. If system 4 disagrees, it should be negotiated when this system is written up, not left with two different conventions across layers.

### E3 — A floor has only 2 `enemies[]` rows but draws 10 encounters

**If `enemies = [brute, swarm]`, `weights = [7, 3]`**: about 7 of 10 encounters are brute and 3 are swarm. **There is no "each appears at least once" guarantee** — 10 encounters are all probability.

**Handling**: **accept**. Adding a "each appears at least once" floor would make the draw history-dependent (extra state beyond `encounterWeights`), and state breaks replay purity. If a floor must guarantee an enemy appears, change the **weight disparity**, not add a floor.

### E4 — `rooms.count` disagrees with `ROOM_COUNT`

**If a floor's data says `rooms.count = 24`**: **load-time rejection**, named error.

**Handling**: this system's `ROOM_COUNT` is a **global constant** (20), not a per-floor variable. If per-floor variation is ever wanted, that is promoting `rooms.count` to a per-floor field — a structural change, not tuning.

### E5 — Offline runs 15 floors at once

**If system 18 replays 8 hours**: about 12 floors × 10 = 120 `resolveFloorCombat` calls + 120 `allocEvent` calls.

**Requirement**: `stepFloor` must be repeatable in **constant memory** — no accumulating event list, no caching completed battle results. Each call returns this round's summary; the caller (18) decides whether to keep it.

### E6 — Advancing again after a boss floor `fail`

**If the party fails floor 5's boss**: `blocked = true`, this system returns "blocked". **The next call is still the same floor's boss check**; rooms are not re-walked.

**Handling**: this system **does not remember the loss count** — every failure returns `blocked`, and system 16 accumulates. If 16 counts to 5 and declares a stall, that is 16's decision; this system only provides a pure-function `blocked` signal.

> **This is isomorphic with Pillar 2's "stop after 5 losses"**: stopping is 16's job; this system is only the road that brings the party to the wall.

### E7 — `corridorRoomPermille` is 0 or 1000

**If `permille = 0`**: all 20 rooms are rooms, no corridors. **If `permille = 1000`**: all corridors.

**Handling**: both are **legal**. They are extreme but readable floor designs (pure room floor = continuous encounters; pure corridor floor = long stretch with none). This system does not warn — same principle as E5 (downgrading gear): the data author has the right to express extremes.

### E8 — `stepFloor` is interrupted mid-floor

**If the live loop is interrupted after room 13**: `roomsDone = 13` lives only in memory, **not persisted**. The next load restarts from floor 12.

**Handling**: **accept**. A floor is the minimum save granularity; if "walked to room 13" had to persist, one return would add a migration dimension. The cost is that a live player quitting mid-floor re-walks that floor — but offline players never quit mid-way (they run all 8 hours in one go).

> **This affects online only, not offline.** Offline is segmented advancement, with `roomsDone` walked within a single call; online is real-time, and quitting mid-way is the player's choice.

## Dependencies

**Upstream (2, both have GDDs)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **2** counter-rng | **hard** | `allocEvent`, `nextUint32`, `weightedPick`; `RNG_DOMAIN.ENCOUNTER = 2` | ✅ system 2 lines 191 / 508 list this system |
| **4** floor-and-boss-definitions | **hard** | `rooms`, `corridorRoomPermille`, `encounterWeights`, `enemies[]`, `hazard`, `bossId` | ✅ system 4 line 480 lists this system |

**Downstream (4, none has a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **11** chest-system | **hard** | the floor's room/encounter pacing |
| **16** run-progression-stall-and-band-gate | **hard** | the `blocked` signal |
| **18** offline-simulation | **hard** | `stepFloor` is replayable |
| **23/24** lantern-rendering / isometric-scene | **soft** | `rooms.types`, `corridorRoomPermille` |

**Called concurrently (not dependencies)**:

| System | Interface | Status |
|---|---|---|
| **6** combat-resolution | `resolveFloorCombat` | ✅ written |
| **14** companion-and-stances | `getActiveStance(hazard, stances)` | ⚠ **provisional** — 14 not designed |
| **15** boss-build-check | `resolveBoss(build, bossDef)` | ⚠ **provisional** — 15 not designed |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unmet |
|---|---|
| system 2's `allocEvent` must give a unique, increasing ordinal | encounter sequence unreplayable, C-3 fails |
| system 4's `encounterWeights` must be the same length and order as `enemies[]` | F3's draw out of range |
| system 4's `rooms.count` must equal `ROOM_COUNT` (20) | E4 rejects the load |
| system 4's `hazard` enum must be the closed set `{none, narrow, corrosion}` | R6 cannot be exhaustive |

**What this system requires of downstream**:

| Obligation | If unmet |
|---|---|
| system 18 must replay `stepFloor`, not compute encounters itself | online/offline diverge |
| system 16 must hold the loss count, not let this system record it | state lands in the wrong system |
| system 14 must accept the `narrow` declaration and return a stance | band 1's hazard cannot be implemented |
| system 11 must derive chest timing from the room pacing | chest rate decouples from floor time |

**This system explicitly does not**: generate enemy numbers (→ 4), judge combat (→ 6), decide stance (→ 14), judge the boss (→ 15), record the streak (→ 16), compute drops (→ 9), render (→ 23/24).

## Tuning Knobs

**This system has 3 real knobs**, all **global constants** (not per-floor variables).

| Knob | Current value | Source | Safe range | Effect of raising | Effect of lowering |
|---|---|---|---|---|---|
| `ROOM_COUNT` | **20** | this system | 12–32 | floors take longer, fewer per 8 h; chests/floor rises | floors faster, possibly 5 floors/hour; Pillar 2's 2–3 boss cap bypassed |
| `ROOM_S` | **110 s** | this system | 60–180 | floors take longer (walking dominates, see F2); fewer per 8 h | floors faster; but combat's share rises, pacing becomes more enemy-dependent |
| `ENCOUNTER_COUNT` | **10** | this system | 6–16 | more XP/floor, band reaches `level_cap` faster; combat share rises | less XP/floor, the cap is harder to hit; `level_cap` calibration becomes infeasible |

**Values that are not knobs** (stated so they are not mistaken for adjustable):

| Value | Property | Why it is not a knob |
|---|---|---|
| integer-seconds constraint on `ROOM_MS` | data-authoring rule | non-integer compounds error, offline never reaches the boss (system 4 R12) |
| `encounterWeights` | **per-floor field** (system 4) | it is a floor's design, not global pacing |
| `corridorRoomPermille` | **per-floor field** (system 4) | same |
| `CORROSION_ONSET_SEC = 20` | **system 4's constant** | this system passes it, does not define it |
| `ceil` rather than `round` | direction choice | see F1 — `ceil` is C-3's safe direction |

**Knob interactions (important)**:

| Pair | Interaction |
|---|---|
| **`ROOM_COUNT` ↔ `ENCOUNTER_COUNT`** | Together they set floor time and XP/floor. **`ENCOUNTER_COUNT` is the primary `level_cap` calibration knob** — XP/floor = `ENCOUNTER_COUNT × avg(xpReward)`. |
| **`ROOM_S` ↔ Pillar 2** | Walking is 76–96% of floor time (F2). **Adjusting `ROOM_S` is the most direct lever on Pillar 2's pacing**, cleaner than adjusting enemy `hp`. |
| **`ENCOUNTER_COUNT` ↔ chest rate** | Chests are time-based (36 min/chest), not encounter-based. Changes in floor time change chests/floor, but the 30 cap is always hit at 18 hours regardless of floor time. |

**The `level_cap` calibration constraint (this system's input to system 4)**:

band 0 needs **7,600 cumulative XP** from level 1 to 20. To land at **80%** of the cap on a normal band clear:

```
XP_per_floor = 0.8 × 7600 / 5 = 1,216 XP/floor
avg(xpReward) = 1,216 / ENCOUNTER_COUNT = 1,216 / 10 = 122 XP/battle
```

**This number belongs to system 4's `EnemyRow.xpReward`.** If taken literally at system 7's "40 XP = one level", band 0 reaches only 26% of its cap and the cap never fires — **which is system 7's primary risk**. This system only states the constraint; it does not price.

## Visual/Audio Requirements

**This system has no direct audio-visual output.** Room walking, encounters, floor advancement are rules-layer facts; their visible behaviour belongs to systems 23 (lantern-rendering) and 24 (isometric-scene).

**The only visual requirement that belongs here is "room type must be readable"**: `rooms.types` decides which rooms are corridors and which are rooms. The player must be able to read "what kind of room am I in" from the density of light-pool spacing — otherwise level-designer's "20 rooms" degrades into 20 identical cells.

**art bible §4.4 `spacingMultiplier` is the carrier**: corridor rooms have sparser light pools, room rooms denser. This system provides `rooms.types`; system 24 projects it into spacing — **no new particles or screen effects** (system 4 line 576 already states `hazard` has no independent VFX either).

**Sound**: none. Encounter start/end sound belongs to the `sound-designer`; this system only provides the fact that "an encounter happened".

## Game Feel

**Partially applicable.** `Category: Gameplay`, but this system has no input response — it is automatic, resolved advancement.

"Feel" here means **sense of pace**: on return, the player should feel "the party walked a long way", not "it jumped". That feeling is made of the 40-minute floor and 1.1 chests/floor, not of animation.

**Not applicable**: this system produces no moment that needs player reaction. All judgement happens in systems 14/15/16.

## UI Requirements

**This system provides data, not a UI.** Two consumers:

| Consumer | Reads | Shows |
|---|---|---|
| **21** return-summary-panel | `stepFloor`'s summary | "walked 12 floors, fought 117 battles, opened 13 chests" |
| **25** vue-panels | `rooms.types`, current floor | room/corridor distribution in the isometric scene |

**Forbidden UI behaviour**: do not show a "encounters remaining" progress bar — that would start the player counting "how many left", while this system's pacing should read as "a stretch of road", not "a list of tasks".

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `floor-and-boss-definitions.md` R2 | define `rooms`'s shape `{ count: 20, types: int[20] }`; define `corridorRoomPermille`'s semantics (corridor-room permille, see F4) | ❌ **not landed** |
| **X2** | `floor-and-boss-definitions.md` line 451 | change "`slot` weight 0 → allowed with warning" to "reject", rationale in E2 | ❌ **not landed** (needs system 4's agreement) |
| **X3** | `floor-and-boss-definitions.md` R3 | `encounterWeights` must be `int[]`, same length and order as `enemies[]`, each ≥ 1 (this system's F3 definition) | ❌ **not landed** |
| **X4** | `xp-and-levels.md` OQ2/OQ6 | supply the calibration constraint: `ENCOUNTER_COUNT = 10`, `avg(xpReward) = 122` to land band 0 at 80% of its cap | ❌ **not landed** (constraint given, pricing belongs to system 4) |

> **X1–X3 are all "a field system 4 defines, whose consumer semantics this system supplies".** This is the same pattern as system 9's D4: the field's owner is system 4, but **who reads it and in what shape** is defined by the consumer. The difference is that no field moves this time — `rooms`/`corridorRoomPermille`/`encounterWeights` are already among system 4's 12 fields, just without types.

### Values this system references in other documents

| Document | Section / line | Referenced content |
|---|---|---|
| `game-concept.md` | 24 | "5–15 minute daily return" ← floor-time pacing backdrop |
| `game-concept.md` | 156 | "advance cap N = 2–3 boss checks per absence" ← the source of the 48 min ceiling |
| `game-concept.md` | 378 | "walk a room / kill a monster … must be whole seconds" ← R2's `ceil` |
| `game-concept.md` | 498–509 | chests 36 min each, capped at 18 h ← E2 / Tuning Knobs |
| `game-concept.md` | 537–547 | the three hazards ← R6 |
| `floor-and-boss-definitions.md` | R2 / 56–57 | `FloorDefinition`'s 12 fields ← R1/R3/R7/R8 |
| `floor-and-boss-definitions.md` | R3 | `EnemyRow` is an encounter kind, at most one enemy on screen ← R3 |
| `floor-and-boss-definitions.md` | R9 | `hazard` is a floor declaration, the rule belongs to 10 ← R6 |
| `floor-and-boss-definitions.md` | R12 | all offline durations are whole seconds ← F1 |
| `floor-and-boss-definitions.md` | 449–451 | `encounterWeights`'s existing validation rules ← E2 / F3 |
| `floor-and-boss-definitions.md` | 529 | `CORROSION_ONSET_SEC = 20` ← R6 |
| `combat-resolution.md` | R5 | four-value `outcome` ← R5 |
| `combat-resolution.md` | R9 | corrosion takes effect by time ← R6 |
| `combat-resolution.md` | 680 | "multi-enemy flow belongs to system 10" ← R3 |
| `counter-rng.md` | R2 / 191 | `ENCOUNTER = 2`, `allocEvent` once per event ← R4 |
| `counter-rng.md` | F4 | `weightedPick(h, weights)` 2-arg ← F3 |
| `xp-and-levels.md` | 199–209 | cumulative XP 7,600 / 17,400 / 31,200 ← Tuning Knobs |

### Three clarifications that must be stated (to prevent misreading)

**① This system is Pillar 2's pace source, not the advancement decision-maker.** It walks the party from a floor to the wall; whether to advance or stall belongs to system 16. Without this system, the offline simulation has no "floor" time unit.

**② Floor time is determined jointly by this system and combat; walking is 76–96%.** What this system can pin down is the 36.7 walk minutes; battle time belongs to system 6. So when "floors are too slow", first check whether player output is too low, then consider adjusting `ROOM_S`.

**③ `hazard`'s rule is in this system, its declaration in system 4.** This is the **only** place this system implements a rule from system 4's data; if anyone writes corrosion into system 6's caller, offline and online diverge.

### Reverse obligations: obligations this system imposes on downstream

| Obligation | Consequence if unmet |
|---|---|
| system 18 must replay `stepFloor` | online/offline diverge |
| system 16 must hold the loss count | state lands in the wrong system |
| system 14 must accept the `narrow` declaration | band 1 hazard cannot be implemented |
| system 11 must derive chest timing from room pacing | chest rate decouples from floor time |
| system 24 must project `rooms.types` into spacing | rooms unreadable |

### Version and status

| Item | Value |
|---|---|
| This system's GDD version | 1 (first draft, 2026-12-04) |
| Anchor | 20 rooms × 110 s + 10 encounters × 20 s = 40.0 min/floor |
| Pending | X1–X4 (system 4's `rooms` shape, `slot` zero weight, `encounterWeights` type; system 7's XP calibration constraint) |
| Independently reviewed yet | no |

## Acceptance Criteria

Each is independently verifiable by QA. **The literals below were calculated with Python on 2026-12-04.**

### Group A — Floor time (F1, F2)

| # | Assertion | Verification |
|---|---|---|
| **AC1** | `floorTimeSec` with all battles at 0 ms = `2,200 s` | literal |
| **AC2** | battles `[12500,9800,13000,11500,12000,10400,9900,13100,12700,11300]` → `2,320 s` | literal |
| **AC3** | single `tMs = 999` → **1 s**; `tMs = 1000` → **1 s**; `tMs = 1001` → **2 s** | boundary (ceil) |
| **AC4** | average `tMs = 20000` → floor `2,400 s = 40.0 min` (anchor) | literal |
| **AC5** | average `tMs = 68000` → floor `2,880 s = 48.0 min` | Pillar 2 ceiling |
| **AC6** | `walkShare` at 40 min = `91.7%` | literal |
| **AC7** | `walkShare` at 48 min = `76.4%` | literal |
| **AC8** | `floorTimeSec` result is always an integer | type/assertion |

### Group B — Encounter draw (F3)

| # | Assertion | Verification |
|---|---|---|
| **AC9** | `weights = [5,3,2]`, distribution of `h` → brute 50% / stalker 30% / swarm 20% | statistical |
| **AC10** | `drawEncounter`'s return is always a member of `floor.enemies[]` | exhaust `h` |
| **AC11** | `weights.length ≠ enemies.length` → load-time rejection | config check |
| **AC12** | `weights` all 0 → rejection (`weights-invalid`) | config check |
| **AC13** | a single weight of 0 → rejection (F4a) | config check |
| **AC14** | one encounter calls `allocEvent` exactly **1** time, `index` always 0 | literal |

### Group C — Rooms (F4, R8)

| # | Assertion | Verification |
|---|---|---|
| **AC15** | `corridorRoomPermille = 0` → `corridorCount = 0` | boundary |
| **AC16** | `corridorRoomPermille = 500` → `corridorCount = 10` | literal |
| **AC17** | `corridorRoomPermille = 1000` → `corridorCount = 20` | boundary |
| **AC18** | `corridorRoomPermille = 250` → `corridorCount = 5` | literal |
| **AC19** | `corridorRoomPermille` outside `[0,1000]` or non-integer → rejection | config check |
| **AC20** | `rooms.count ≠ 20` → rejection (E4) | config check |
| **AC21** | number of 1s in `rooms.types` = `corridorCount` | literal |
| **AC22** | same floor twice → same `rooms.types` arrangement | purity (R8's deterministic arrangement) |

### Group D — hazard (R6)

| # | Assertion | Verification |
|---|---|---|
| **AC23** | `hazard = 'corrosion'` → `corrosionOnsetSec = 20` passed to `resolveFloorCombat` | literal |
| **AC24** | `hazard = 'narrow'` → declares "1 stance this encounter" to system 14, and this system returns no concrete stance | literal |
| **AC25** | `hazard = 'none'` → passes no `corrosionOnsetSec`, declares no `narrow` | literal |
| **AC26** | `stepFloor` source contains `Math.random` / `Date.now` zero times | `grep` |
| **AC27** | `stepFloor` source contains only one hazard implementation (no online/offline branch) | `grep` + manual |

### Group E — Advancement (R5)

| # | Assertion | Verification |
|---|---|---|
| **AC28** | any of the four in-floor `outcome` values all continue | literal |
| **AC29** | `roomsDone = 20` and no boss → `cleared = true` | literal |
| **AC30** | boss `pass` → `cleared = true`; boss `fail` → `blocked = true` | literal |
| **AC31** | after `blocked`, the next call starts from the boss check, rooms not re-walked | literal |
| **AC32** | `stepFloor` returns and accumulates no loss count | literal (16's job) |

### Group F — Offline and contracts

| # | Assertion | Verification |
|---|---|---|
| **AC33** | offline replay of 12 floors matches online per-encounter draws encounter-for-encounter | end-to-end |
| **AC34** | one `stepFloor`'s encounter count is not truncated by any cap | E5 |
| **AC35** | 120 encounters → `cursor` advances exactly 120 | literal |

### Explicitly not accepted

| Not done | Reason |
|---|---|
| enemy numbers | belongs to system 4 |
| combat result | belongs to system 6 |
| loss count | belongs to system 16 |
| boss judgement | belongs to system 15 |
| stance choice | belongs to system 14 |
| rendering and coordinates | belongs to systems 23/24 |

> **AC26 + AC27 are this system's most important rows.** They turn C-3's "offline and online walk the same road" from a sentence into a greppable assertion — the moment `Math.random` appears in `stepFloor`, or a second corrosion implementation exists, offline and online diverge.

## Open Questions

| # | Question | Blocks what | Answerable when |
|---|---|---|---|
| **OQ1** | **Can `avg(xpReward) = 122` be achieved?** System 7's literal shape is "40 XP = one level", but this system's anchor demands 122 XP per encounter. If system 4's enemy numbers cannot average 122, then either `ENCOUNTER_COUNT` must rise, or band 0 never reaches its cap (Pillar 6 fails on the level axis). **This is the concrete numeric form of system 7's primary risk.** | whether band 0's `level_cap` is ever hit | Stage A measurement + system 4 pricing |
| **OQ2** | **Do `ROOM_COUNT` / `ROOM_S` / `ENCOUNTER_COUNT` really need to be globally constant?** If some floors need longer walks (e.g. band 2's corrosion floors want a higher combat share), the three constants must become per-floor fields — a structural change, not tuning. | room for floor differentiation | after Stage A |
| **OQ3** | **`narrow` and system 14's interface**: this system declares "only 1 stance active", 14 returns which. If 14's interface is not `getActiveStance(hazard, stances)`, R6's declaration must change. | band 1 hazard's implementability | system 14 design |
| **OQ4** | **`encounterWeights` zero weight**: this system requires rejection (E2), system 4 currently allows with a warning (line 451). Whose convention governs? | whether a data author can delete a slot | system 4 re-review (X2) |
| **OQ5** | **Does the live loop's `roomsDone` really not need persisting?** This system assumes a floor is the minimum save granularity (E8). If UX requires "resume from room 13", a new save field and migration are needed. | save granularity | system 20 / 25 design |

**Three things that are not open questions** (decided; written down to prevent them being treated as pending):

- **one `allocEvent` per encounter, `index = 0`** — R4, locked.
- **`ceil` rather than `round`** — F1, C-3's safe direction.
- **`hazard`'s rule is implemented here, and only once** — R6, mechanised by AC27.
