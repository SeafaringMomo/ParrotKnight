# Attribute Points and Respec

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-04
> **Last Verified**: 2026-12-04
> **Creative Director Review (CD-GDD-ALIGN)**: **CONCERNS 2026-12-04** — Phase 5 run in-session. Pillar 4 is served by R4 (free, unlimited, total respec removes the irreversible-bet failure mode that concept line 182 names), Pillar 3 by R6 (allocation lands in `submittedBuild`, so it changes the next boss check), Pillar 6 by E5 (at `level_cap`, XP stops but judgement does not — respec still works). Anti-pillars hold: no auto-allocation, and no respec confirmation dialog, which would imply a cost that does not exist. **One concern, recorded as OQ1/X4**: `POINT_VALUE = 2` (user decision) drives band 2 to **172** total attribute points, past system 4's verified 141/151/161, and makes level a **45%** strength share against gear's **31%** — the axis inverts against Pillar 4. Implemented as decided; flagged for Stage A rather than silently softened.
> **Implements Pillar**: Pillar 4 "your build is the answer" — an allocation is a reversible choice, not a one-shot bet; Pillar 3 "getting stronger must change the outcome" — every point must land on an attribute that changes the result

## Summary

This system turns system 7's `unspentPoints` into a **reversible attribute allocation**, and defines the `submittedBuild.points` shape that nobody had defined. It does three things only: spend points, refund them, and hand the result to system 8 for assembly.

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `attributes-and-derived-stats` (5), `xp-and-levels` (7), `equipment-and-statblock` (8)

## Overview

System 7 counts levels and grants points but **does not decide where they go**. This system takes that half: the player distributes `unspentPoints` across four attributes, may **refund all of them** at any time (free respec, concept line 182), and the allocation is handed to system 8 as `submittedBuild.points` to be combined with gear into a `StatBlock`.

It has three duties, each filling a hole in someone else:

1. **Spend.** Each point gives its attribute **+2** (user decision 2026-12-04). The allocation lives inside the `equip` slice — but that slice belongs to system 8, so this system **writes through `spendPoint` / `respec` interfaces, never directly to the slice** (the same pattern as system 7's `spendPoint`).
2. **Refund.** Respec returns **all** spent points to `unspentPoints` for one reallocation. **It does not lower level, does not charge, and has no usage limit** (concept line 182: single-player, no currency, no death; an irreversible misallocation with no exit is a soft-lock).
3. **Hand over the shape.** System 8's OQ1 says explicitly "how does system 12's allocation enter the boss check? that shape is currently undefined". This system is that definition: `submittedBuild.points = {POW, SPD, RES, VIT}`, each being the **points allocated** to that attribute (not the final value).

**It explicitly does not own**: level and XP (→ 7), how attributes compose into a `StatBlock` (→ 5), gear shape (→ 3), assembly and writing of `submittedBuild` (→ 8), the boss check (→ 15).

**Three boundaries worth remembering.**

- **The cost of +2 per point must be recorded.** It makes band 2's 39 points equal **78 attribute points**, which with base 40 and gear 54 totals **172** — **past the wall baselines system 4 verified (141/151/161)** — and makes level a 45% strength share against gear's 31%. This is not an error but a **recorded risk** (OQ1): it means late-game level outweighs build, opposite to Pillar 4's intent. If Stage A finds that "stack one attribute" clears a wall, this 2 is the first thing to change.
- **No per-attribute cap.** User decision 2026-12-04. The cost is that putting all 19 points into POW multiplies damage **5–10×** over base (depending on enemy armour) while the other three attributes become vestigial — directly at odds with system 5 F6's "five distinguishable choice axes". Also a **recorded risk** (OQ2), not an overlooked detail.
- **Respec is free with no usage limit**, so "I chose wrong" does not exist. That is Pillar 4's mechanism, not a convenience feature.

## Player Fantasy

**Positioning `[C] both`**. `Category: Progression`, routed through `/design-system` as the **Progression/XP/skills** row: primary `game-designer`, supporting `systems-designer` (curves), `economy-designer` (sinks). Has passed the `creative-director` lens.

**Fantasy in one line**: **"I can change my mind."**

**Player moment**: stuck before boss 10. The diagnosis screen says "the boss's regen outpaced your DPS". The player hits respec, all 29 points come back, pulls POW from 40 to 90, closes the screen, and resubmits. **No penalty, and no confirmation dialog asking "are you sure".**

**Why the fantasy is "changing your mind" rather than "raising a character"**: this project has no PvP, no currency, no death. An irreversible allocation in that setting **only creates soft-locks**, and it pollutes symptom diagnosis — the player cannot tell whether the gear or the allocation is wrong (concept line 182). So the fantasy is not "I raised a character" but **"my judgement is allowed to be wrong"**. That is the complement of Pillar 4: **the cost of a choice is in its result, not in its irreversibility.**

**The trade-off among three anchors**:

| Anchor | Kept? | Reason |
|---|---|---|
| "I am raising a character" | ❌ | Irreversible raising creates soft-locks and pollutes diagnosis |
| **"My judgement is allowed to be wrong"** | ✅ **primary** | The only verb belonging to both player judgement and Pillar 4 |
| "Points are precious" | ❌ | Preciousness pushes players to look up guides instead of judging |

**What the fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| Respec must be **free and unlimited** | R4: no charge, no limit, no level loss |
| Allocation must be **immediately verifiable** | R6: allocation enters `submittedBuild`, effective on the next submission |
| "Choosing wrong" must have **no permanent consequence** | R4: full refund |
| The result must be **readable by system 15** | R5: defines OQ1's shape |

**What this fantasy does not promise**: it does **not** promise "more points means you will pass". Levels grant attributes, attribute effects are decided by system 5, and whether a wall falls is decided by systems 6/15 (system 7 line 81 makes the same disclaimer). System 6's E1 already shows that defensive attributes cannot save you when output is insufficient.

**Lens notes (game-designer / systems-designer)**: game-designer pointed out that if respec had an hour-long cooldown or a fee, players would choose "look up a guide first" over "try it first" — and what Pillar 4 needs to measure is precisely the latter. systems-designer pointed out that **+2 per point pushes band 2's total attribute points outside system 4's verified range**, so that number must be re-swept against the walls at Stage A rather than settled by feel.

## Detailed Design

### Core Rules

**R1 — Each point gives its attribute +2.**

```
POINT_VALUE = 2
```

One `unspentPoints` invested in an attribute adds `2` to it from allocation. The four attributes are `POW / SPD / RES / VIT` (system 5's four).

> **This 2 is a recorded risk, not a proven value.** See Overview and OQ1: it takes band 2's total attribute points to 172, past system 4's verified 141/151/161.

**R2 — The allocation is a four-tuple holding points allocated, not final values.**

```
points = { POW: int, SPD: int, RES: int, VIT: int }
```

`points[X]` is the **points gained from allocation** (whether or not `POINT_VALUE` has been applied — see F1), **not** the final attribute value. Final composition belongs to system 5:

```
attr[X] = max(1, floor((base[X] + gear[X] + points[X] × POINT_VALUE) × (1 + pct[X])))
```

This system **supplies `points` only** and never computes `attr` — that is system 5's F group.

**R3 — Spending must go through an interface, never directly to the slice.**

```
spendPoint(state, attr) -> state'
  require attr ∈ {POW, SPD, RES, VIT}
  require state.unspentPoints ≥ 1
  state.unspentPoints -= 1
  state.points[attr] += 1
  return state'
```

`unspentPoints` lives in the `levels` slice (owned by system 7) and `points` in the `equip` slice (owned by system 8). **This system writes neither slice directly**: it invokes system 7's `spendPoint` semantics, and system 8 assembles `points` into `submittedBuild`. This matches system 7's line 99 pattern ("system 12 modifies `unspentPoints` by calling `spendPoint(state)`, without writing the slice").

**R4 — Respec is free, unlimited, total, and does not lower level.**

```
respec(state) -> state'
  totalSpent = Σ points[X]
  state.unspentPoints += totalSpent
  state.points = {POW:0, SPD:0, RES:0, VIT:0}
  return state'
```

**No charge** (this project has no currency), **no usage limit**, **no level loss** (system 7 line 136: respec refunds points but does not lower level).

**R5 — The allocation must be handed over in `submittedBuild.points` shape.**

System 8's OQ1 requires this shape. This system defines it as: `submittedBuild.points = {POW, SPD, RES, VIT}`, all four **non-negative integers**, semantics as in R2.

**R6 — The allocation does not take effect until the build is submitted.**

`spendPoint` and `respec` change only `points` and `unspentPoints`, **not the current `StatBlock`**. The new allocation takes effect at the next `submittedBuild` submission.

> **Why this must be stated explicitly.** System 8's `submittedBuild` is a **submission snapshot** — it exists precisely to separate "I changed my gear/points" from "the party retries with the new build". If allocation took effect immediately the player could change attributes mid-fight, and offline advancement does not allow that.

**R7 — Allocation state has two homes in the envelope, and this system adds no slice.**

| Data | Slice | Owner | How this system writes it |
|---|---|---|---|
| `unspentPoints` | `levels` (system 7) | 7 | via `spendPoint` semantics |
| `points` | `equip` (system 8) | 8 | via system 8 assembling `submittedBuild` |

**This system owns no slice.** That is deliberate: system 7 line 101 already ruled the whole slice belongs to 7, because an invariant spanning slices has no one to validate it — and the same reasoning holds here. The sum of `points` and `unspentPoints` must be conserved, and if each had its own slice that invariant would span two `parse` calls.

### States and Transitions

**This system owns no slice, but it maintains one conservation law spanning two.**

```
unspentPoints + Σ points[X] = level − 1
```

| Event | `unspentPoints` | `Σ points` | Law |
|---|---|---|---|
| level up (system 7) | +1 | unchanged | ✅ both sides rise |
| `spendPoint(a)` | −1 | +1 | ✅ sum unchanged |
| `respec()` | +Σpoints | → 0 | ✅ sum unchanged |
| load | unchanged | unchanged | must hold, else reject |

**Initial value of `points`**: `{0,0,0,0}` for a new save; migrations must produce the same shape.

> **The conservation law is the only verifiable thing this system has, and it spans two slices.** System 7's `parse` can only check `unspentPoints ≤ level − 1` (the upper bound); this system's `parse` (or system 8's assembly validation) must check the **equality**. Checking only the bound lets an aborted respec (refund applied but `points` not zeroed) silently grant extra points — this system's most dangerous failure mode.

| From | Event | To | Side effect |
|---|---|---|---|
| any | `spendPoint(a)` with `unspentPoints ≥ 1` | point spent | `unspentPoints −1`, `points[a] +1` |
| any | `spendPoint(a)` with `unspentPoints = 0` | unchanged | **reject** (`no-points-to-spend`) |
| any | `spendPoint` with an invalid attribute name | unchanged | reject (`unknown-attribute`) |
| any | `respec()` | all refunded | `unspentPoints += Σpoints`, `points = 0` |
| any | `respec()` with `Σpoints = 0` | unchanged | legal no-op, no error |
| build submitted | system 8 reads `points` | `submittedBuild` | this system does not participate in the write |

### Interactions with Other Systems

**Upstream (3, all have GDDs)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **7** xp-and-levels | **hard** | `unspentPoints`, `spendPoint` semantics; `unspentPoints ≤ level − 1` | ✅ system 7 lines 167 / 398 list this system |
| **5** attributes-and-derived-stats | **hard** | the four attribute names `POW/SPD/RES/VIT`; `POINT_VALUE` entering the `attr` composition | ✅ system 5 line 45 names respec as one of Pillar 4's mechanisms |
| **8** equipment-and-statblock | **hard** | `submittedBuild.points` shape (answering its OQ1); `equip` slice assembly rights | ✅ system 8 line 651 explicitly assigns OQ1 to this system |

**Downstream (2, none has a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **15** boss-build-check | **hard** | `submittedBuild.points` (assembled by 8) |
| **17** failure-diagnosis | **soft** | the player's current allocation, for "what you lack" phrasing |

**Called concurrently (not dependencies)**:

| System | Interface | Status |
|---|---|---|
| **16** run-progression | submitting a build is the precondition for retrying | ✅ fields already in the envelope |
| **25** vue-panels | the allocation UI | ⚠ not designed |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unmet |
|---|---|
| system 7's `spendPoint` must reject calls with `unspentPoints = 0` | points can go negative and the law fails |
| system 5 must accept `points × POINT_VALUE` as a term of `attr` composition | allocation has nowhere to take effect |
| system 8 must fold `points` into `submittedBuild` as-is, without rescaling | the same 2 gets applied twice |

**What this system requires of downstream**:

| Obligation | If unmet |
|---|---|
| system 15 must read `submittedBuild.points`, never recompute attributes itself | two attribute calculations diverge |
| system 8 must validate the conservation law (equality, not bound) | an aborted respec silently grants extra points |

**This system explicitly does not**: count levels (→ 7), compose attributes (→ 5), assemble `submittedBuild` (→ 8), judge bosses (→ 15), own any slice.

## Formulas

### F1 — Attribute bonus from points

The `pointBonus` formula is defined as:

```
pointBonus(points, attr) = points[attr] × POINT_VALUE
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `points[attr]` | int | 0 … `level − 1` | `equip` slice (system 8) | points spent on that attribute |
| `POINT_VALUE` | int | 2 | constant (this system) | bonus per point |

**Output Range:** 0 … `(level − 1) × 2` (band 2 cap 78).
**Example:** band 1, `points.POW = 29` → `29 × 2 = 58` POW points.

**Boundaries:**

| Input | Result |
|---|---|
| `points[attr] = 0` | 0 (attribute has only base and gear) |
| all 39 points into POW (band 2) | 78 → total POW `12 + 78 + gear`, see OQ2 |
| invalid attribute name | reject (`unknown-attribute`) |

### F2 — Spent points and respec

The `spentPoints` / `respec` formulas are defined as:

```
spentPoints(points) = Σ_{X ∈ {POW,SPD,RES,VIT}} points[X]

respec(unspentPoints, points) -> { unspentPoints', points' }
  unspentPoints' = unspentPoints + spentPoints(points)
  points'        = { POW:0, SPD:0, RES:0, VIT:0 }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `unspentPoints` | int | 0 … `level − 1` | `levels` slice (system 7) | unspent points |
| `points` | map | each ≥ 0 | `equip` slice (system 8) | spent points |

**Output Range:** `unspentPoints' = level − 1` (necessarily full after refund); `points'` all zero.
**Example:** `unspentPoints = 5`, `points = {POW:10, SPD:4, RES:0, VIT:0}` → `unspentPoints' = 19`, all zero.

**Boundaries:**

| Input | Result |
|---|---|
| `Σpoints = 0` | `unspentPoints` unchanged; legal no-op |
| `unspentPoints + Σpoints = level − 1` | always holds (the law) |
| law violated | **reject** (`slice-malformed`), never silently repair |

**Invariant:**

```
unspentPoints + spentPoints(points) = level − 1
```

> **This equality is the whole system.** System 7 can only check `unspentPoints ≤ level − 1` (the upper bound), because `spentPoints` is not in its slice. **The lower bound and the equality must be checked by this system or by system 8's assembly** — otherwise an aborted respec silently grants extra points, and the player never sees the bug, only feels "I seem to have more points than I should".

### F3 — Level's strength share (diagnostic, not a game rule)

The `levelShare` formula is defined as:

```
levelShare(band) = (POINT_TOTAL[band] × POINT_VALUE) / (BASE_SUM + POINT_TOTAL[band] × POINT_VALUE + GEAR_TOTAL)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `POINT_TOTAL[band]` | int | 19 / 29 / 39 | concept line 555 | spendable points in that band |
| `BASE_SUM` | int | 40 | system 5 (12+10+8+10) | sum of base values |
| `GEAR_TOTAL` | int | 54 | system 3 (18 × 3 slots) | total gear budget |

**Output Range:** 17% … 29% (if `POINT_VALUE = 1`); **29% … 45% (current `POINT_VALUE = 2`)**.
**Example:** band 2, `POINT_VALUE = 2` → `78 / 172 = 45%`.

**Boundaries:**

| Input | Result |
|---|---|
| band 0, `POINT_VALUE = 1` | 19 / 113 = **17%** |
| band 0, `POINT_VALUE = 2` | 38 / 132 = **29%** |
| band 2, `POINT_VALUE = 2` | 78 / 172 = **45%** |
| band 2, `POINT_VALUE = 1` | 39 / 133 = **29%** |

> **This formula is a diagnostic, not a game rule.** Its only purpose is to make OQ1 visible: at `POINT_VALUE = 2`, band 2's level contributes 45% while gear contributes only 31% (`54/172`) — **late game level outweighs build**, opposite to Pillar 4. That number belongs in Stage A's calibration table, not in the player discovering "I can ignore gear and just stack attributes".

## Edge Cases

### E1 — `spendPoint` with `unspentPoints = 0`

**If the player has spent every point and clicks "+"** : **reject** (`no-points-to-spend`), state unchanged.

**Handling**: not a silent ignore and not an automatic respec. The UI should grey out "+", but even if the UI is wrong the rules layer must refuse — **points are strength, and a counter that can go negative breaks the entire conservation law**.

### E2 — The player has never spent a point

**If `unspentPoints = level − 1` and `points` all zero**: a legal state; the law holds (`19 + 0 = 20 − 1`).

**Handling**: system 7's E5 already rules this legal ("the player chose not to spend"). This system does not nag and does not auto-allocate (anti-pillar: no auto-allocation). The only cost is "you cannot wear better gear right now", and respec is free (Pillar 4), so nothing is wasted.

### E3 — Respec then immediately reallocate

**If the player respecs and puts all 19 points into VIT**: legal. `unspentPoints` drops 19 → 0, `points.VIT = 19`.

**Handling**: **allowed, unlimited**. This is Pillar 4's mechanism. System 5 F6's "five distinguishable choice axes" is a **design intent**, not a rule constraint — this system imposes no per-attribute cap (user decision 2026-12-04). If this extreme allocation clears a wall, that is the risk OQ2 records, not something to quietly patch with a rule here.

### E4 — Loading a save that violates the conservation law

**If `unspentPoints + Σpoints ≠ level − 1`**: **reject as `slice-malformed`**, never silently repair.

**Handling**: both directions must be rejected.

| Deviation | Meaning | Why reject |
|---|---|---|
| left side **smaller** | `spentPoints` not recorded (aborted respec, or hand-edited save) | the player "lost" points, but the game does not know where |
| left side **larger** | `points` zeroed but `unspentPoints` refunded | **extra points granted** — the player is permanently stronger, invisibly |

> **"Left side larger" is this system's most dangerous failure mode.** It is not a crash, it is **silent strengthening**. System 7's `parse` checks the upper bound (`unspentPoints ≤ level − 1`), and **cannot** catch this case — `unspentPoints` is entirely legal, only `points` was zeroed. So the equality check must be carried by this system or by system 8's assembly, not left to 7.

### E5 — Respec at the level cap

**If `level = levelCap` (band 0's 20) with 19 points spent, and the player respecs**: `unspentPoints` returns to 19, `points` zeroed.

**Handling**: legal. After the cap, XP stops accruing (system 7 R4), but **existing points may be freely reallocated**. This is exactly Pillar 6's requirement: when stuck, the level route is closed, but the **judgement route is not** — the player can still change the allocation to test a different wall.

### E6 — Allocation changed mid-advance

**If the player opens the allocation UI and spends points while the party is advancing**: `points` and `unspentPoints` change immediately, **but the current `StatBlock` does not** (R6).

**Handling**: the new allocation takes effect at the next build submission. This prevents "changing attributes mid-fight" — offline advancement requires the build to be constant during advancement, otherwise two battles in one tick use different attributes and C-3's reproducibility fails.

### E7 — Points changed but the build never resubmitted

**If the player changes the allocation but does not press "submit"**: `submittedBuild.points` remains the old one, and the party continues under the old allocation.

**Handling**: **this is design**. `submittedBuild` is a snapshot, not a live view. The UI must show "unsubmitted changes", otherwise the player will believe a change took effect (system 8's `submittedBuild` exists precisely for this distinction).

## Dependencies

**Upstream (3, all have GDDs)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **7** xp-and-levels | **hard** | `unspentPoints`, `spendPoint` semantics; upper bound `level − 1` | ✅ system 7 lines 167 / 398 list this system |
| **5** attributes-and-derived-stats | **hard** | the four attribute names; an input term of the `attr` composition | ✅ system 5 line 45 names respec |
| **8** equipment-and-statblock | **hard** | `submittedBuild.points` shape (answers its OQ1); `equip` slice assembly rights | ✅ system 8 line 651 assigns OQ1 to this system |

**Downstream (2, none has a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **15** boss-build-check | **hard** | `submittedBuild.points` (assembled by 8) |
| **17** failure-diagnosis | **soft** | current allocation, for diagnostic phrasing |

**Called concurrently (not dependencies)**:

| System | Interface | Status |
|---|---|---|
| **16** run-progression | submitting a build is the precondition for retrying | ✅ fields already in the envelope |
| **25** vue-panels | the allocation UI | ⚠ not designed |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unmet |
|---|---|
| system 7's `spendPoint` must reject `unspentPoints = 0` | points can go negative and the law fails |
| system 5 must accept `points × POINT_VALUE` as a term of `attr` | allocation has nowhere to take effect |
| system 8 must fold `points` in as-is, without rescaling | the same 2 is multiplied twice |

**What this system requires of downstream**:

| Obligation | If unmet |
|---|---|
| system 15 must read `submittedBuild.points`, never recompute attributes | two attribute calculations diverge |
| system 8 must validate the conservation law (equality, not bound) | an aborted respec silently grants extra points |

**This system explicitly does not**: count levels (→ 7), compose attributes (→ 5), assemble `submittedBuild` (→ 8), judge bosses (→ 15), **own any slice**.

## Tuning Knobs

**This system has exactly 1 real knob.**

| Knob | Current value | Source | Safe range | Effect of raising | Effect of lowering |
|---|---|---|---|---|---|
| `POINT_VALUE` | **2** | this system (user decision 2026-12-04) | **1 … 2** | higher pushes band 2 far past 172 and lets level fully outweigh build | 1 puts band 2 at 133 points, near system 4's verified 141 |

**Values that are not knobs**:

| Value | Property | Why it is not a knob |
|---|---|---|
| free respec | Pillar 4 mechanism | charging creates soft-locks and pollutes diagnosis (concept 182) |
| total refund | user decision | per-point refund would need a record of which points were already refunded, and the envelope has no home for it |
| no per-attribute cap | user decision | but see OQ2 — it is a risk, not an exemption from checking |
| the conservation law | invariant | states violating it must be rejected, never tuned |

**Knob interactions**:

| Pair | Interaction |
|---|---|
| **`POINT_VALUE` ↔ system 4's wall sweep** | system 4 verified three mutually exclusive walls at 141/151/161 total attribute points. `POINT_VALUE = 2` takes band 2 to **172**, **outside the verified range**. Changing this value requires re-running the sweep. |
| **`POINT_VALUE` ↔ system 3's gear budget** | the gear total budget 54 is fixed. `POINT_VALUE = 2` makes level's contribution (78) exceed gear's (54), opposite to Pillar 4. |
| **`POINT_VALUE` ↔ system 7's `XP_BASE`** | lowering `POINT_VALUE` weakens level's strength, so players lean more on "one more day" of XP — but that hits `level_cap`, so the practical effect is leaning more on gear and essence. |

**Calibration table** (recheck on any `POINT_VALUE` change):

| band | points | +1 attribute points | +2 attribute points | +2 total attribute points | +2 level share |
|---|---|---|---|---|---|
| 0 | 19 | 19 | 38 | 132 | 29% |
| 1 | 29 | 29 | 58 | 152 | 38% |
| 2 | 39 | 39 | 78 | **172** | **45%** |

> **At `+2`, band 2's 172 exceeds system 4's verified 161 — the system's most important unresolved risk (OQ1).** It does not affect this system's own correctness, but it affects "are the three walls still mutually exclusive" — system 4's core conclusion.

## Visual/Audio Requirements

**This system has no direct audio-visual output.** Attribute points are numbers; allocation is a rules-layer fact. The allocation UI's presentation belongs to system 25 and system 17.

**The only visual requirement belonging to this system is "respec must be zero-friction"**: concept line 182 makes free respec a Pillar 4 mechanism, so in the UI it must have **no confirmation dialog, no cooldown animation, no cost warning**. Any "are you sure you want to reset?" implies the operation has a cost, and it does not.

**Sound**: none. Allocation SFX belong to the `sound-designer`.

## Game Feel

**Partially applicable.** `Category: Progression`; this system has input response (clicking "+") but **no real-time element**.

"Feel" here means the **fluency of trial and error**: from "the diagnosis screen says DPS is too low" to "I reallocated and resubmitted" should be a few clicks with no waiting. If respec required a scrollable confirmation, a second verification, or a cooldown, players would go look up a guide instead — and what Pillar 4 needs to measure is player judgement.

**Not applicable**: this system produces no moment needing reaction, and has no failure state. An allocation cannot be "wrong" — because it can be redone.

## UI Requirements

**This system has a UI**, consumed mainly by system 25.

| Consumer | Reads | Shows |
|---|---|---|
| **25** vue-panels | `unspentPoints`, `points` | "+" buttons and spent points for the four attributes |
| **25** | unsubmitted flag | "there are unsubmitted changes" (E7) |
| **17** failure-diagnosis | current allocation | diagnostic phrasing ("your VIT is low") |

**Required UI behaviour**:

1. **A "reset" button** that refunds everything in one press — not per-point undo
2. **`unspentPoints` always visible** — the player must know how many remain
3. **`POINT_VALUE` visible** — "each point +2" must appear on screen, or the player cannot estimate the effect
4. **Unsubmitted state must be prominent** — changing without submitting is the same as not changing (E7)

**Forbidden UI behaviour**:

1. **No respec confirmation dialog** — it is free and unlimited; a confirmation implies a cost
2. **No "recommended allocation"** — anti-pillar "no auto-allocation"; any "recommendation" judges on the player's behalf
3. **No "which boss could you beat" preview while allocating** — that does the very thing Pillar 4 asks the player to do

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `equipment-and-statblock.md` line 651 (OQ1) | **answered**: `submittedBuild.points = {POW, SPD, RES, VIT}`, each being points gained from allocation (R2/R5) | ✅ this file is the answer; OQ1 can close |
| **X2** | `equipment-and-statblock.md` | `equip` slice assembly validation must include the **conservation equality**: `unspentPoints + Σpoints = level − 1`. System 8's current `submittedBuild` definition lacks this. | ❌ **not landed** |
| **X3** | `attributes-and-derived-stats.md` F5 (line 282) | **no change needed — verified.** System 5's `attr = max(1, floor((base + Σflat) × (1 + Σpct)))` has a `Σflat` variable table that already reads "**upgrade points** + gear flat affixes" (line 289). So allocation enters via `Σflat` and system 5 needs no new term. **What actually needs settling is who computes `Σflat`**: system 8's X1 already ruled 8 emits `Σflat`, so `points × POINT_VALUE` must be added in **that one place**, exactly once. | ✅ verified; ⚠ double-count risk sits in system 8 |
| **X4** | `floor-and-boss-definitions.md` | If `POINT_VALUE = 2` stands, the wall sweep must extend to **172** total attribute points (original verified range 141/151/161) | ❌ **not landed** (OQ1) |

### Values this system references in other documents

| Document | Section / line | Referenced content |
|---|---|---|
| `game-concept.md` | 182 | "there is respec", "free respec is right for this project" ← R4 |
| `game-concept.md` | 178 | "affixes are shape, not size" ← Pillar 4's premise |
| `game-concept.md` | 555 | spendable points per band, 19 / 29 / 39 ← F3's calibration table |
| `game-concept.md` | 439 | "Pillar 4 unimplemented" — respec is one of the four missing ← this system's justification |
| `xp-and-levels.md` | 95–101 | `unspentPoints` lives in the `levels` slice, owned by 7, written by 12 via `spendPoint` ← R3/R7 |
| `xp-and-levels.md` | 136 | "respec refunds points but does not lower level" ← R4 |
| `xp-and-levels.md` | 285–291 | upper bound `unspentPoints ≤ level − 1`; the lower bound cannot be checked by 7 ← origin of the law |
| `xp-and-levels.md` | 363–367 | E5: `unspentPoints = level − 1` is legal ← this system's E2 |
| `equipment-and-statblock.md` | 651 | OQ1: system 12's allocation shape is assigned to this system ← R5's entire reason |
| `state-envelope-and-migrations.md` | 115 | `equip` slice = `equipped`, `submittedBuild`, owned by 8 ← R7 |
| `state-envelope-and-migrations.md` | 125 | `submittedBuild`'s shape composed by 8 + 12 + 14 ← R5 |
| `attributes-and-derived-stats.md` | 282 | `attr = max(1, floor((base + Σflat) × (1 + Σpct)))`; `Σflat` already includes upgrade points ← X3 verified |
| `attributes-and-derived-stats.md` | 289 | `Σflat`'s source reads "upgrade points + gear flat affixes" ← allocation enters here, **no new formula term** |
| `attributes-and-derived-stats.md` | 45 | five distinguishable choice axes; respec is one of four mechanisms ← E3 / OQ2 |

### Three clarifications that must be stated (to prevent misreading)

**① This system owns no slice.** `unspentPoints` belongs to 7, `points` to 8. This system is **rules**, not **storage**. Any idea to create a `points` slice here would spread the conservation law across three `parse` calls.

**② The conservation law is an equality, not a bound.** System 7 can only check the bound (`spentPoints` is not in its slice). **"Left side larger" means the player silently gets stronger**, and must be rejected by this system or system 8's assembly — it cannot be left to 7.

**③ `POINT_VALUE = 2` is a user decision, but it is outside the verified range.** Band 2 therefore reaches 172 total attribute points, while system 4's three walls were only verified at 141/151/161. This is not "wrong", it is "unverified" — OQ1 records it, and Stage A must re-run the sweep.

### Reverse obligations: obligations this system imposes on downstream

| Obligation | Consequence if unmet |
|---|---|
| system 8 must validate the conservation equality | an aborted respec silently grants extra points |
| system 15 must read `submittedBuild.points` | two attribute calculations diverge |
| system 25 must not offer a recommended allocation | anti-pillar "no auto-allocation" |
| system 25 must not confirm respec | implies a cost that does not exist |

## Acceptance Criteria

Each is independently verifiable by QA. **The literals below were calculated with Python on 2026-12-04.**

### Group A — Spending (R1, R3, F1)

| # | Assertion | Verification |
|---|---|---|
| **AC1** | `spendPoint('POW')` → `unspentPoints −1`, `points.POW +1` | literal |
| **AC2** | `points.POW = 3` → `pointBonus = 6` (`POINT_VALUE = 2`) | literal |
| **AC3** | `spendPoint` with `unspentPoints = 0` → reject (`no-points-to-spend`), state unchanged | boundary |
| **AC4** | `spendPoint('HP')` → reject (`unknown-attribute`) | boundary |
| **AC5** | the four attribute names are exactly `POW/SPD/RES/VIT` | type |

### Group B — Respec (R4, F2)

| # | Assertion | Verification |
|---|---|---|
| **AC6** | after `respec()`, `unspentPoints = level − 1` and `points` all zero | literal |
| **AC7** | respec **does not change `level`** | literal |
| **AC8** | respec is **unlimited** (10 consecutive calls give the same result) | literal |
| **AC9** | `Σpoints = 0` → respec is a legal no-op, no error | boundary |
| **AC10** | respec charges nothing (no resource field changes) | assertion |

### Group C — Conservation law (states, E4)

| # | Assertion | Verification |
|---|---|---|
| **AC11** | `unspentPoints + Σpoints = level − 1` holds after spending | literal |
| **AC12** | the law holds after respec | literal |
| **AC13** | the law holds after a level-up (`unspentPoints` and the right side both +1) | literal |
| **AC14** | left side **smaller** (lost points) → reject `slice-malformed` | boundary |
| **AC15** | left side **larger** (extra points) → reject `slice-malformed` | boundary |
| **AC16** | the law check uses **equality**, not `≤` | `grep` + manual |

### Group D — Submission and effect (R5, R6)

| # | Assertion | Verification |
|---|---|---|
| **AC17** | `submittedBuild.points` contains exactly four keys | literal |
| **AC18** | changing the allocation does **not immediately** change the current `StatBlock` | literal |
| **AC19** | after submitting, `StatBlock` reflects the new allocation | end-to-end |
| **AC20** | system 8's assembly does **not** multiply by `POINT_VALUE` again | `grep` (anti double-count) |

### Group E — Boundaries and contracts

| # | Assertion | Verification |
|---|---|---|
| **AC21** | respec is still allowed at `level = levelCap` | E5 |
| **AC22** | this system **owns no slice** (source contains no slice reads/writes) | `grep` |
| **AC23** | this system does not compute the final `attr` | `grep` |
| **AC24** | this system contains no `Math.random` / `Date.now` | `grep` |
| **AC25** | same input always yields same output | purity |

### Explicitly not accepted

| Not done | Reason |
|---|---|
| level and XP | belongs to system 7 |
| attribute composition | belongs to system 5 |
| gear shape | belongs to system 3 |
| assembling `submittedBuild` | belongs to system 8 |
| whether the walls remain mutually exclusive | belongs to system 4 (OQ1 is its re-run task) |

> **AC16 is this system's most important row.** Every other AC tests "is the feature correct"; only AC16 tests **"will the dangerous bug happen"** — `≤` versus `=` is one character, and the gap is a hole where a player silently becomes stronger, with no crash, no error, and nothing visible.

## Open Questions

| # | Question | Blocks what | Answerable when |
|---|---|---|---|
| **OQ1** | **Is `POINT_VALUE = 2` a user decision, or can system 4's sweep overturn it?** Band 2 therefore reaches 172 total attribute points, past the verified 161. If Stage A shows the three walls are no longer mutually exclusive at 172 (or that "stack one attribute" clears a wall), this 2 must drop to 1. | whether late-game level outweighs build | Stage A (requires re-running system 4's sweep) |
| **OQ2** | **How costly is having no per-attribute cap?** All 19 points into POW multiplies damage 5–10× over base (depending on enemy armour), leaving the other three attributes vestigial. The user decided against a cap, but system 5 F6's "five distinguishable choice axes" needs a lower-bound safeguard. | whether extreme allocation degenerates into one axis | Stage A; or answered by system 5's marginal-value argument |
| **OQ3** | **Who adds `points × POINT_VALUE` into `Σflat`, and can it be added twice?** System 5's `Σflat` is already defined to include "upgrade points", and system 8's X1 already ruled that 8 emits `Σflat`. If 8 adds it once and 5 adds it again, `POINT_VALUE` is effectively 4. This is a **double-count risk**, not tuning. | whether F1 is counted twice | confirm at system 8's re-review |
| **OQ4** | **Who owns the conservation equality check: this system or system 8?** This system owns no slice and cannot check in `parse`; system 8 owns the `equip` slice but does not know `unspentPoints`. Neither is complete. A cross-slice checkpoint is needed. | whether E4's rejection can actually land | system 8 re-review, or an envelope extension |
| **OQ5** | **Should `POINT_VALUE` step down by band?** If band 2's 78 points are too strong, it could become 2/1.5/1 — but points must be integers, so it becomes a 2/2/1 style step. | the late-game strength curve | Stage A |

**Three things that are not open questions** (decided):

- **+2 per point** — user decision 2026-12-04 (OQ1 records its unverified status without changing the decision).
- **Respec refunds everything** — user decision 2026-12-04.
- **No per-attribute cap** — user decision 2026-12-04 (OQ2 records the cost).

> **OQ4 is a structural problem, not tuning.** The conservation law spans two slices, and each slice's `parse` sees only half. Without a checkpoint that can read both `levels.unspentPoints` and `equip.submittedBuild.points`, E4's rejection has **nowhere to execute** — which would mean this system's most important invariant is actually unguarded. That should not be treated as "later".
