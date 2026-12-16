# Companion and Stances

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-07
> **Last Verified**: 2026-12-07
> **Creative Director Review (CD-GDD-ALIGN)**: **CONCERNS 2026-12-07** — Phase 5 run in-session. Pillar 4 is served by R1: exactly one stance is active, so "which one" necessarily means "not the other two" — I verified that the stacking alternative is not merely untuned but structurally impossible (4 parameter sweeps, 504 configurations: every one either loses the judgement or lets a combination win where no single stance can). Pillar 5 is served by R2: the three stances map one-to-one onto system 4's `checks[]` vocabulary `["survival","ttk","heal"]`, and measured coverage is 24%/46%/30%, so no stance is a trap. Anti-pillars hold: the system is pure data (R5), calls no RNG, and the UI section forbids recommending a stance. **The CONCERN is X3/OQ1**: `COMPANION_DAMAGE = 10` raises player DPS by **74%**, and system 4's 11,329-build three-wall exclusivity proof does not include the companion — if that proof breaks, Pillar 4 condition 2's entire evidence base breaks with it. That must be re-run before this system can be called settled.
> **Implements Pillar**: Pillar 4 "your loadout is the answer, every choice costs something" — a stance is the third judgement surface alongside gear and points, and **only one is active at a time**, so choosing one is a real trade; Pillar 5 "the boss is an exam" — the three stances each feed one of system 4's three check legs (`survival` / `ttk` / `heal`), so each boss has a different best stance

## Summary

This system defines the **companion** and the **stances**: the companion is the party's second damage source, and a stance is one instruction the player gives it. **Exactly one stance is active at any moment**, so "which stance to bring" is a trade-off, not a stacking buff. The three stances each feed one of system 4's `checks[]` vocabulary legs — `survival` (guard), `ttk` (burst), `heal` (disrupt) — so each boss has a different best stance, which is exactly what Pillar 5 wants.

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `combat-resolution` (6), `auto-explore-and-encounters` (10)

## Overview

This system has two responsibilities:

1. **The companion is a real second damage source.** Not "18% of the player" — base damage is raised to roughly **43%** of player output (`COMPANION_DAMAGE = 10`, `COMPANION_PERIOD = 1500`, against a player at 9 dps). That number is not a preference, it is the **precondition for stance mattering**: at 18%, "burst" multiplying the companion 2.5× raises total DPS only **27%**, while "guard" halving incoming damage is effective HP **×2** — the defence leg outweighs the offence leg by an **order of magnitude**, so the best choice is always guard and the stance collapses into a single option (measured 124:2).
2. **A stance is a choice of three, not a stack.** The player carries **the currently active stance** on submission, and it enters system 15's boss check as part of `submittedBuild`.

**"Only one is active" is a verified result, not a simplification.** On 2026-12-07, four sweeps tested the "stack them normally" route:

| Stacking model | Parameter sets | Violates "no free power" | Single-stance dominance |
|---|---|---|---|
| Effects split by 1/k | 144 | 34 sets clean | every clean set: guard is best ≥99% |
| Absorb a fixed N hits | 120 | **0 sets** | — |
| Companion at 43% + split | 144 | 16 sets clean | every clean set: guard 100% |
| Guard capped at 40% + split | 96 | **0 sets** | — |

**The root cause is two inequalities, not tuning.** A fight resolves by `ttk ≤ ttd`; `ttk` falls monotonically with output, `ttd` rises monotonically with effective HP. Under a split model there are only two outcomes: either stacking never beats the best single stance (the judgement disappears), or stacking wins where every single stance loses (free power, Pillar 4 broken). **There is no third outcome.**

> **Recording a version I would otherwise have written wrong.** My first pass defined the stances by the concept's **targets** — guard the master / chase the mobs / focus the same target. System 6 is "1 player + 1 companion vs **1 enemy**", the enemy **only attacks the player**, and the companion **has no HP** (`taken(T)` counts the player only). So "chase the mobs" has no mobs to chase, "focus the same target" is the only possible behaviour (zero choice), and "guard the master" has nothing to guard. Concept line 183's diagnosis example, "the mobs drowned your companion", is likewise unrepresentable in the current model. **The stances were redesigned by effect three times — that is a redesign, not a rename.**

## Player Fantasy

**Positioning `[C] both`**. `Category: Gameplay`, resolving under `/design-system` to the **Combat/damage/health** row: primary `game-designer`, supporting `systems-designer` (formulas) and `ai-programmer` (behaviour). Already passed through the `creative-director` lens.

**One-line fantasy**: **"I know what this wall needs, and I tell the companion to do that."**

**Player moment**: the diagnostic screen says "the boss's regen is outrunning your DPS". The player checks the bag: gear and points are already swapped into place. They change the companion from "burst" to "disrupt" — it stops hammering and instead slows the boss and strips its regen window. Submit, retry, clear. **What they changed was not a number, it was an instruction.**

**Why the fantasy is "give an order" rather than "tune a number"**: Pillar 4 requires every choice to take something away. If stances stacked there would be nothing taken away — bring them all. **Only one active** is what makes "bring which one" mean "leave which two behind".

**Trade-offs among the three anchors**:

| Anchor | Kept? | Reason |
|---|---|---|
| "The companion is my partner" (concept line 90, Relatedness Minimal) | ⚠ partial | The companion **has no HP and never dies** — a settled fact of system 6, not something this system can change. Partner-feel can only come from **its behaviour changing** (different actions per stance), never from "protecting it" |
| **"I give an order, the companion executes"** | ✅ **primary** | The only verb belonging to both player judgement and Pillar 4 |
| "The companion is a unit I develop" | ❌ | MVP has one companion and no growth axis; growth is Alpha |

**What the fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| The companion must have **enough leverage** for an order to matter | `COMPANION_DAMAGE = 10` (43% of output), not 3 |
| A stance must be **one of three** | R1: exactly one at any moment |
| The three stances must **each answer one threat** | R2/R3/R4: `survival` / `ttk` / `heal` |
| Changing stance must **be visible** | Visual/Audio: different action, projectile, position |

**What this fantasy does not promise**: it does **not** promise the companion can be hit, can die, or can grow. It promises only that "the order you give changes the fight's outcome, and it is not free power".

> **The honest note on downgrading Relatedness below Minimal.** Concept line 90 lists "the companion is the only partnership" as a Minimal requirement. But in system 6 the companion has no HP, is never attacked, and cannot die — **nothing can be lost, so nothing attaches**. Writing it as a "partner" would be a promise the mechanics never cash. What this system keeps is only "its behaviour responds to your judgement".

## Detailed Design

### Core Rules

**R1 — Exactly one stance is active at any moment.**

```
STANCES = ['guard', 'burst', 'disrupt']
activeStance ∈ STANCES        # exactly one; there is no "no stance" state
```

`submittedBuild.stance` is **a single enum value**, not an array, not a set. The player picks it when submitting a build; system 15 uses it in the boss check.

> **There is deliberately no "no stance" state.** If "bring no stance" were allowed, players would treat it as a legal optimum (skipping the cost), and a stance would become an option to think about later. **Forcing one** is what makes "bring which one" equal "leave which two behind".

**R2 — Each stance reads one check leg.**

System 4's `checks[]` vocabulary happens to be exactly three (`["survival", "ttk", "heal"]`) and there are exactly three stances, one-to-one:

| Stance | Feeds | Change to system 6 | Cost |
|---|---|---|---|
| **guard** | `survival` | `interceptPermille = 400`: the companion eats **40%** of incoming damage for the player | companion output **unchanged** (×1.0) — see below |
| **burst** | `ttk` | `companionDamagePermille = 2500`: companion output **×2.5** | no defensive benefit at all |
| **disrupt** | `heal` | `enemyPenReductionPermille = 900`, `enemyPeriodPermille = 1600`: strips **90%** of the enemy's incoming penetration and stretches its attack interval by **60%** | companion output ×0.8 |

**All three effects are multipliers inside system 6's closed form; none changes its structure.** System 6's `taken(T)` goes from `(T / periodMs) × hitTaken` to:

```
localHit    = max(1, ceil(hitTaken × (1000 − interceptPermille) / 1000))
enemyPeriod = max(1, ceil(enemy.periodMs × enemyPeriodPermille / 1000))
taken(T)    = floor(T / enemyPeriod) × localHit
```

This is still an integer closed form — **no loop, no randomness, no floats**.

> **Guard's cost is not "less output", it is "two fewer legs".** Measured: also cutting guard's companion output to 70% leaves it best in only 12 grid cells; leaving it uncut gives 36. **Only one active** is itself the cost — picking guard forfeits burst's `ttk` leg and disrupt's `heal` leg. Piling an output penalty on top makes it an option nobody picks.

> **`interceptPermille = 400` rather than 900 is a measured result.** My first pass gave guard `intercept = 900` (eats 90%), and it measured **best in 99–100% of winnable cells** — once the defence leg's leverage is too large it steamrolls everything. Capping at 40% is what balances the three (measured on a 300-cell grid with 152 winnable: **guard 36 / burst 70 / disrupt 46**, the weakest at 24%).
>
> **All three stances must have cells to win or "one of three" is fake.** Under early parameters the weakest held 0–1%. The 24% at the current `cD10 / VIT10` baseline is a tuned floor — it is determined jointly by `interceptPermille 400`, `companionDamagePermille {1000, 2500, 800}`, `enemyPenReduction 900` and `enemyPeriod 1600`, and changing any one requires re-running that table.

**R3 — Disrupt strips the enemy's incoming penetration, not its armour.**

```
enemyPEN_eff = floor(enemy.incomingPEN × (1000 − 900) / 1000)
```

This feeds directly into system 6 F3's `effArmor`: `effArmor = max(0, floor(VIT × (1000 − enemyPEN_eff) / 1000))`. So disrupt is worth most against enemies with **high `incomingPEN`** (band 1's `flank` at 100‰, band 2's `flank` at 300‰), and against `incomingPEN = 0` enemies it works only through the stretched interval.

> **Why strip incoming penetration rather than enemy armour.** Stripping enemy armour is equivalent to raising player output — that is **burst**'s leg. Two stances reading the same leg would make them substitutes instead of each doing its own job. Incoming penetration sits on the `survival`/`heal` side and does not overlap with burst.

**R4 — The stance must enter `submittedBuild`; it is system 15's third input.**

```
submittedBuild = {
  block:  StatBlock,                 # gear portion, written by system 8
  points: { POW, SPD, RES, VIT },    # points, written by system 12
  stance: 'guard'|'burst'|'disrupt'  # stance, written by this system
}
```

This is the **third parameter** system 8's OQ2 and system 12's OQ1 both point at. System 15 assembles all three when checking a boss.

> **The envelope's `submittedBuild` wording needs changing (X1).** `state-envelope-and-migrations.md` lines 115/125 say `submittedBuild` is "decided jointly by 8 gear, 12 points, 14 stance" and "assembled and written by system 8". But **this system writes the `stance` field itself** — that conflicts with "8 is the sole writer". Correct statement: `stance` lives in this system's own slice and is written by this system; system 8 writes only `block`, system 12 only `points`.

**R5 — A stance is pure data, containing no behaviour.**

```
STANCE_DEFS = {
  guard:   { interceptPermille: 400, companionDamagePermille: 1000, enemyPenReductionPermille: 0,   enemyPeriodPermille: 1000 },
  burst:   { interceptPermille: 0,   companionDamagePermille: 2500, enemyPenReductionPermille: 0,   enemyPeriodPermille: 1000 },
  disrupt: { interceptPermille: 0,   companionDamagePermille: 800,  enemyPenReductionPermille: 900, enemyPeriodPermille: 1600 },
}
```

**This system does not implement combat, make animation decisions, or call RNG.** It supplies four integer multipliers; system 6 substitutes them into its closed form. The visual layer (23/24) reads the same table to choose actions.

**R6 — `narrow` no longer needs a rule of its own.**

System 10's R6 declares at band 1 that "only one companion stance may be active at a time". **That is the normal state in this system**, so the declaration degenerates to a tautology.

> **This strips system 10's R6/AC24 of meaning (X2).** Their intent was "stackable normally, only one under narrow". Since only one is ever active, band 1's narrow must be carried by **something else** (or downgraded to pure presentation). System 10's OQ3 should close. **I have not touched system 10's body; this is recorded only.**

### States and Transitions

**This system owns one field: `stance`.**

```
stance ∈ { 'guard', 'burst', 'disrupt' }      # no empty value, no "none"
```

| From | Event | To | Side effect |
|---|---|---|---|
| any | player picks a new stance | new stance | if entering a boss check, it takes effect only on **re-submission** |
| any | entering a floor / an encounter | unchanged | **the stance never switches automatically** |
| any | player submits no change | unchanged | — |
| any | attempt to set `null` / `undefined` | **reject** | `invalid-stance`, state unchanged |

**The stance does not change with floor or enemy.** This is deliberate: automatic switching would make choosing the system's job, and the player would only see the result.

| State | When |
|---|---|
| one of three, always has a value | always |
| independent of `room`/`floor` | always |

### Interactions with Other Systems

**Upstream (2)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **6** combat-resolution | **hard** | supplies `companion: {DAMAGE, PERIOD}` and the four multipliers; this system reads its `hitTaken` / `periodMs` | ✅ system 6 lines 178/536 already list this system and note "14 determines the companion parameter block in reverse" |
| **10** auto-explore-and-encounters | **soft** | the `narrow` declaration | ⚠ system 10's interface is `getActiveStance(hazard, stances)` — this system **does not need it** (always one) |

**Downstream (3, none with a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **15** boss-build-check | **hard** | `submittedBuild.stance` (third input) |
| **17** failure-diagnosis | **soft** | the failed leg (`survival`/`ttk`/`heal`) |
| **25** vue-panels | **soft** | the stance selection UI |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unfulfilled |
|---|---|
| system 6 must accept the four multipliers | a stance cannot affect combat |
| system 6's `COMPANION_DAMAGE` must be 10 (~43% of output) | burst has no leverage and guard dominates again |
| system 10's `narrow` declaration must become "tautological" | the two GDDs contradict each other |

**What this system requires of downstream**:

| Obligation | If unfulfilled |
|---|---|
| system 15 must treat `stance` as its third input | the player picks a stance and the wall ignores it |
| system 25 must state "only one active at a time" | players assume they stack |

**What this system explicitly does not do**: implement combat (→ 6), roll randomness (→ 2), judge walls (→ 15), draw actions (→ 23/24).

## Formulas

### F1 — Composing the stance multipliers

The `stanceModifiers` formula is defined as:

```
stanceModifiers(stance) -> { interceptPermille, companionDamage, enemyPenReduction, enemyPeriod }
```

**This system only performs a lookup; no arithmetic.** System 6 substitutes the four values into its own closed form. This is the system's only outward-facing formula.

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `stance` | enum | `guard` / `burst` / `disrupt` | `submittedBuild.stance` | the active stance |
| `interceptPermille` | int | 0 / 400 | `STANCE_DEFS` | fraction of damage the companion eats for the player |
| `companionDamage` | int | 800 / 1000 / 2500 | `STANCE_DEFS` | companion output multiplier (permille) |
| `enemyPenReduction` | int | 0 / 900 | `STANCE_DEFS` | fraction of incoming penetration stripped (permille) |
| `enemyPeriod` | int | 1000 / 1600 | `STANCE_DEFS` | enemy attack-interval multiplier (permille) |

**Output Range:** every field is always one row of the table.
**Example:** `stanceModifiers('guard')` → `{400, 1000, 0, 1000}`.

**Boundaries:**

| Input | Result |
|---|---|
| `'guard'` | `{400, 1000, 0, 1000}` |
| `'burst'` | `{0, 2500, 0, 1000}` |
| `'disrupt'` | `{0, 800, 900, 1600}` |
| anything else | **reject** (R1's `invalid-stance`) |

**Invariants:** the four multipliers **always come from exactly one row** — no path mixes two.

### F2 — The stance's effect on the fight (borrowing system 6's expressions)

The effective combat quantities are defined as:

```
localHit    = max(1, ceil(hitTaken × (1000 − interceptPermille) / 1000))
enemyPeriod = max(1, ceil(enemy.periodMs × enemyPeriodPermille / 1000))
localDamage = companion.DAMAGE × companionDamage / 1000     # companion per hit
taken(T)    = floor(T / enemyPeriod) × localHit
```

**This is not a new formula of this system** — it is system 6's `taken(T)` with the four multipliers substituted in. **It is written here so that "what a stance actually changes" does not depend on the reader deriving it.**

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `hitTaken` | int | 1–60 | system 6 F3 | damage per hit without a stance |
| `enemy.periodMs` | int | 2100–2400 | system 4 R3 | the enemy's original attack interval |
| `companion.DAMAGE` | int | 0–50 | this system (`COMPANION_DAMAGE = 10`) | companion per hit |
| `localHit` | int | 1–60 | calculated | damage per hit after the stance |
| `enemyPeriod` | int | 1–3840 | calculated | attack interval after the stance |

**Output Range:** `localHit ∈ [1, hitTaken]`; `enemyPeriod ∈ [periodMs, 1.6 × periodMs]`.
**Example:** `hitTaken 22, guard` → `localHit = max(1, ceil(22 × 600 / 1000)) = max(1, ceil(13.2)) = 14`.

**Boundaries:**

| Input | Result |
|---|---|
| `guard`, `hitTaken = 1` | `max(1, ceil(0.6)) = 1` (**never 0**) |
| `guard`, `hitTaken = 60` | `36` |
| `disrupt`, `periodMs = 2400` | `3840` |
| `burst`, any `hitTaken` | unchanged (`interceptPermille = 0`) |

**Invariants:** none of the three can drive damage taken to 0 (`max(1, …)`), and none can drive the attack interval to 0 (`max(1, …)`). This is the same principle as system 6 F3's "never fully immune".

### F3 — Stance coverage (a design check, not a runtime formula)

The `stanceCoverage` check is defined as:

```
coverage(s) = times stance s is best in the (enemy type × numbers) grid / total winnable cells
require min(coverage) >= 0.15
```

**This runs during tuning, not in the game.** It exists because a stance that is never optimal turns "one of three" into **one of two plus a trap**.

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| grid | — | 5 `hp` × 5 `damage` × 4 `incomingPEN` × 3 `armor` = 300 cells | check script | covers four threat classes |
| `coverage(s)` | float | 0–1 | calculated | share of cells where this stance is best |
| `threshold` | float | 0.15 | this system | lower bound |

**Output Range:** at the current parameters and `cD10 / VIT10`: **guard 36 / burst 70 / disrupt 46** (300-cell grid, 152 winnable), weakest **24%** ≥ 15% ✅.
**Example:** dropping guard's `companionDamagePermille` from 1000 to 700 takes guard from 36 cells to 12 (5%), **check fails**.

**Boundaries:**

| Parameter change | Result |
|---|---|
| `interceptPermille 900` | guard ≥99% → **fail (dominance)** |
| `companionDamagePermille(guard) = 700` | guard 5% → **fail (trap)** |
| `enemyPeriodPermille 2000` | disrupt monopolises → **fail (dominance)** |
| current values | guard 24% / burst 46% / disrupt 30% → **pass** |

**Invariant:** any tuning change requires re-running this table; **no change can push all three above 33%** (that would mean no true optimum exists).

## Edge Cases

### E1 — Guard after damage is already 1

**If `hitTaken = 1` and the stance is `guard`**: `max(1, ceil(1 × 600 / 1000)) = max(1, 1) = 1`.

**Handling**: guard **has no effect**. This is legal, not a bug — if the hit is already minimal, lowering it further is meaningless. **Do not** drop the `max(1, …)` to make guard "always useful"; that would make it invincible.

### E2 — `disrupt` against an enemy with `incomingPEN = 0`

**If the enemy has `incomingPEN = 0`** (all of band 0, band 2's front row): stripping penetration **has nothing to do**, and disrupt is left with only the "stretch the interval by 60%" half.

**Handling**: legal and intentional. Band 0 enemies have zero penetration (system 4 F2's `ENEMY_PEN_PROFILE[0] = [0,0,0]`), so disrupt works mainly by delay in band 0. **Its full value is cashed only on band 1/2's `flank`/`rear`.**

### E3 — An enemy whose interval is already large

**If `enemy.periodMs` is already large**: `enemyPeriod = ceil(periodMs × 1.6)` still applies, so disrupt always means "slower".

**Handling**: legal. System 4's `periodMs ∈ [2100, 2400]`, so disrupt makes it `[3360, 3840]`. **There is no upper-bound problem** — it is a multiplier, not an addend.

### E4 — The player sets a stance but does not enter a boss check

**If the player changes stance but keeps auto-exploring**: the stance **changes nothing beyond ordinary combat resolution** — it does affect ordinary combat (system 6 uses the same multipliers), but it **triggers no re-evaluation**.

**Handling**: legal. Stances use **the same multipliers** for ordinary combat and boss checks, so the player can observe the effect on normal floors without waiting for a boss.

### E5 — Attempting to submit an empty stance

**If `stance` is `null` / `undefined` / `''`**: **reject** (`invalid-stance`), submission fails.

**Handling**: R1's "must pick one" is enforced at submission. **No default value is supplied** — silently filling in `guard` would let players believe they chose.

### E6 — The `narrow` declaration (system 10's band 1 hazard)

**If system 10 declares `narrow`**: **nothing happens** — this system already only ever has one active.

**Handling**: this is X2's content. System 10's R6/AC24 assume "stackable normally", which does not hold here. **Band 1's narrow must be carried by something else, or downgraded to pure presentation.**

### E7 — Companion damage is 0

**If `COMPANION_DAMAGE = 0`** (a legal configuration per system 6 E9): among the three stances **burst is entirely inert** (2.5 × 0 is still 0), while guard and disrupt still work.

**Handling**: legal but degraded. **This system fixes `COMPANION_DAMAGE = 10`**, so this is not a normal state — it appears only when system 6 runs standalone (before this system is wired in).

## Dependencies

**Upstream (2)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **6** combat-resolution | **hard** | `companion: {DAMAGE, PERIOD}`, `hitTaken`, `enemy.periodMs`; this system returns the four multipliers | ✅ system 6 lines 178/536 already list this system and note "14 determines the companion parameter block in reverse" |
| **10** auto-explore-and-encounters | **soft** | the `narrow` declaration | ⚠ system 10's `getActiveStance(hazard, stances)` is **not needed** by this system |

**Downstream (3, none with a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **15** boss-build-check | **hard** | `submittedBuild.stance` |
| **17** failure-diagnosis | **soft** | the failed leg (`survival`/`ttk`/`heal`) |
| **25** vue-panels | **soft** | the stance selection UI |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unfulfilled |
|---|---|
| system 6 must accept the four multipliers | a stance cannot affect combat |
| system 6's `companion.DAMAGE` must be **10** | burst has no leverage and guard dominates again (measured 18% → ≥99%) |
| system 6 F4's `companionDpsMilli` must use the multiplied value | an output stance would not change TTK |
| system 10's `narrow` declaration must become "tautological" | the two GDDs contradict |

**What this system requires of downstream**:

| Obligation | If unfulfilled |
|---|---|
| system 15 must treat `stance` as the third input | the player picks a stance and the wall ignores it |
| system 25 must state "only one at a time" | players assume they stack |
| system 17 must be able to say "you picked the wrong stance" | the diagnostic can only say "you lost" |

**What this system explicitly does not do**: implement combat (→ 6), roll randomness (→ 2), judge walls (→ 15), draw actions (→ 23/24), manage points (→ 12), manage gear (→ 8).

## Tuning Knobs

**This system has 7 knobs, and 2 of them must be tuned correctly together first.**

| Knob | Current | Source | Safe range | If raised | If lowered |
|---|---|---|---|---|---|
| **`COMPANION_DAMAGE`** | **10** | this system (system 6's placeholder was 3) | **10–22** | the companion dominates combat, player attributes devalue and Pillar 4's gear judgement is washed out | **below 10, burst has no leverage and guard dominates ≥99% — measured failure** |
| `COMPANION_PERIOD` | 1500 | system 6 | 1000–2500 | companion DPS falls, equivalent to lowering `COMPANION_DAMAGE` | companion DPS rises; system 6's floor is 200 |
| **`interceptPermille(guard)`** | **400** | this system | **300–450** | above 500 guard dominates (measured: 900 → ≥99%) | below 300 guard is nearly useless (measured: with the 70% output penalty it keeps only 12 cells) |
| `companionDamage(burst)` | 2500 | this system | 2000–3000 | burst dominates | burst stops functioning |
| `companionDamage(disrupt)` | 800 | this system | 700–1000 | disrupt gets stronger | disrupt relies only on its signatures (penetration/interval), but remains the only answer to penetration |
| `enemyPenReduction(disrupt)` | 900 | this system | 600–900 | — | disrupt loses decisiveness on band 2's `flank` |
| `enemyPeriod(disrupt)` | 1600 | this system | 1300–2000 | above 2000 disrupt dominates | below 1300 disrupt is only penetration-stripping |

**Values that are not knobs**:

| Value | Attribute | Why not a knob |
|---|---|---|
| "only one active" | user ruling, 2026-12-07 | four sweeps proved stacking has only two outcomes mathematically, both unacceptable |
| the three-stances-to-three-legs mapping | structure | the one-to-one mapping is Pillar 5's entire share |
| stances contain no behaviour | contract | behaviour in system 6, visuals in 23/24 |
| stance mandatory, no "none" state | R1 | allowing an empty value turns a stance into a skippable option |

**Knob interactions**:

| Pair | Interaction |
|---|---|
| **`COMPANION_DAMAGE` ↔ `interceptPermille(guard)`** | The **only pair that must be tuned correctly together first**. At an 18% companion share (`DAMAGE 3`), even `intercept = 400` leaves guard at ≥99%; at 43% (`DAMAGE 10`), 400 balances. **Fix companion damage first, then the interception.** |
| **`COMPANION_DAMAGE` ↔ system 4's three-wall sweep** | Companion damage enters system 6's DPS, and system 4's 11,329-build sweep was computed on the old value. **Changing this value requires re-running system 4's sweep** (X3). |
| **`enemyPeriod(disrupt)` ↔ band 2 corrosion** | Stretching the interval makes crossing `CORROSION_ONSET_SEC = 20 s` more likely — disrupt **backfires** in band 2. This is intentional but must be measured. |
| **`interceptPermille(guard)` ↔ system 6's `max(1, …)`** | Damage taken is never 0, so guard **overflows into uselessness** on extreme defensive builds (E1). |

**Verification table** (re-run F3 after changing any knob):

| Configuration | guard / burst / disrupt | Verdict |
|---|---|---|
| `COMPANION_DAMAGE = 3` (system 6's old placeholder) | ≥99% / — / — | ❌ dominance |
| `DAMAGE 10`, `intercept 900` | ≥99% / — / — | ❌ dominance |
| `DAMAGE 10`, `intercept 400`, `guard output 700%` | 5% / 60% / 35% | ❌ guard becomes a trap |
| **`DAMAGE 10`, `intercept 400`, `guard output 1000%`** | **24% / 46% / 30%** | ✅ **current** |
| `DAMAGE 22`, `intercept 400` | 32% / 33% / 35% | ✅ more even, but the companion is too strong |
| `enemyPeriod 2000` | — / — / dominant | ❌ |

## Visual/Audio Requirements

**A stance must be visible on screen, or the player cannot tell "I got it right" from "I got it wrong".**

| Stance | Action | Projectile/colour | Position |
|---|---|---|---|
| **guard** | the companion moves between player and enemy, body splayed | no projectile (it does not attack) — **must look obviously different from the other two** | **in front of** the player |
| **burst** | fast small motions, quick strikes | brighter, denser projectiles | **beside** the player |
| **disrupt** | circling, weaving | disruption/slow effects (not damage-type) | **behind and to the side of** the enemy |

**Ownership**: actions and effects belong to systems 23 (lantern rendering) / 24 (isometric scene) and `art-director`; this system supplies only the three-value enum.

**Forbidden**: **the three stances must not share one projectile colour.** A stance is a judgement surface; if the visuals cannot distinguish them, players can only judge by reading numbers — which collapses it into system 12's point allocation.

**Sound**: one SFX per stance (`sound-designer`), plus a short confirmation on switching.

## Game Feel

**Partially applicable.** `Category: Gameplay`, but the companion is **automatic** — the player does not control it, only gives it orders.

"Feel" here means **the visible consequence of an order**: after switching stance, the very next fight should show the companion behaving differently. If it takes three screens to notice, the system is unusable.

**Not applicable**: no real-time input, no failure moment. The cost of "a wrong order" is the next fight, not this instant.

## UI Requirements

| Consumer | Reads | Displays |
|---|---|---|
| **25** vue-panels | `stance`, `STANCE_DEFS` | the three-way selector, the current stance |
| **21** return-summary-panel | the failed leg | "the companion's stance could not answer this wall" |
| **17** failure-diagnosis | `checks[]` true/false | names the failed leg |

**Required UI behaviour**:

1. **Three-way, with exactly one always selected** (R1 — there must be no "none" option)
2. **State plainly that only one is active at a time** (otherwise players assume stacking)
3. **Label which leg each stance feeds** (guard→survival, burst→output, disrupt→regen/penetration)
4. **Visible immediately in ordinary combat after switching** (E4)

**Forbidden UI behaviour**:

1. **Must not show a "recommended stance"** — that makes Pillar 4's judgement for the player
2. **Must not auto-switch before a boss** — auto-switching makes the stance the system's decision
3. **Must not present stances as a list of "bonuses"** (implying they stack)

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `state-envelope-and-migrations.md` lines 115 / 125 | `submittedBuild` wording: `stance` is **written by this system itself**, not "assembled by system 8". System 8 writes only `block`, system 12 only `points` | ❌ **not landed** |
| **X2** | `auto-explore-and-encounters.md` R6 / AC24 / OQ3 | band 1's `narrow` is **tautological** here and loses its meaning. R6/AC24 must be rewritten or downgraded to presentation, and OQ3 closed | ❌ **not landed** |
| **X3** | `floor-and-boss-definitions.md` F6's three-wall sweep | the sweep's DPS **excludes the companion** (or includes the old `DAMAGE 3`). `COMPANION_DAMAGE = 10` raises player DPS by **74%** (9.0 → 15.67/s at `POW 12 / armor 3`), so the 11,329-build three-wall exclusivity result **very likely changes** | ❌ **not landed, must re-run** |
| **X4** | `combat-resolution.md` R2 / F4 | the `companion` block must accept the four multipliers; `companionDpsMilli` must use the multiplied `DAMAGE`; the `COMPANION_DAMAGE` placeholder of 3 becomes 10 | ❌ **not landed** |
| **X5** | `equipment-and-statblock.md` OQ2 | the stance is the boss check's third input, and its shape is now fixed: `submittedBuild.stance ∈ {guard,burst,disrupt}` | ✅ this file is the definition site |

### Values this system cites from other documents

| Document | Section / line | Cited content |
|---|---|---|
| `game-concept.md` | 33 / 173 | "who the companion follows" is part of judgement ← fantasy |
| `game-concept.md` | 55 / 88 | companion stances are Expression / Autonomy ← positioning |
| `game-concept.md` | 90 | Relatedness Minimal — this file downgrades it; see Player Fantasy |
| `game-concept.md` | 540 | band 2's narrow — this system makes it tautological (X2) |
| `game-concept.md` | 590 | one companion + 2–3 stances, a different best stance per boss ← this system's scope |
| `combat-resolution.md` | R2 / 83 | `companion: {DAMAGE, PERIOD}` ← the object this system modifies |
| `combat-resolution.md` | F4 / 305 | `companionDpsMilli` ← where burst acts |
| `combat-resolution.md` | F3 | `hitTaken` ← where guard acts |
| `combat-resolution.md` | F2 | `enemy.periodMs` ← where disrupt acts |
| `combat-resolution.md` | E9 / 502 | `companion.DAMAGE = 0` is legal ← E7 |
| `floor-and-boss-definitions.md` | R6 / F6 | `checks[]` vocabulary `["survival","ttk","heal"]` ← the stances' mapping targets |
| `floor-and-boss-definitions.md` | F2 | `ENEMY_PEN_PROFILE = [[0,0,0],[0,100,200],[0,300,0]]` ← disrupt's value distribution |
| `auto-explore-and-encounters.md` | 168 / 392 | `getActiveStance(hazard, stances)` ← not needed by this system |
| `systems-index.md` | 31 | stances stay independent of 8 (user ruling, 2026-11-24) ← this system's reason to exist |

### Four clarifications that must be stated (to prevent misreading)

**① "Only one active" is a verified conclusion, not a simplification.** Four sweeps (504 configurations) proved stacking has only two outcomes: the judgement disappears, or free power. **Do not "helpfully" change it to stacking.**

**② Companion damage must be raised to 10 first.** Keeping system 6's placeholder of 3 (18% of output) makes guard dominate again (≥99%). **This is the system's first precondition.**

**③ The three stances map to system 4's three check legs, not three "attributes".** guard feeds `survival`, burst feeds `ttk`, disrupt feeds `heal`. **A stance is not a second point-allocation system** — it changes no attribute value.

**④ `narrow` is tautological.** band 1's narrow has no extra effect in this system; system 10 must handle it (X2).

### Reverse premises: obligations this system imposes on downstream

| Obligation | Consequence if unfulfilled |
|---|---|
| system 6 accepts the four multipliers | a stance cannot affect combat |
| system 15 treats `stance` as the third input | the player picks a stance and the wall ignores it |
| system 17 can say "wrong stance" | the diagnostic can only say "you lost" |
| system 25 must not recommend a stance | it makes the judgement for the player |

## Acceptance Criteria

**The literals below were computed in Python on 2026-12-07.**

### Group A — Stance table and multipliers (F1, R2)

| # | Assertion | How verified |
|---|---|---|
| **AC1** | `stanceModifiers('guard')` → `{400, 1000, 0, 1000}` | literal |
| **AC2** | `stanceModifiers('burst')` → `{0, 2500, 0, 1000}` | literal |
| **AC3** | `stanceModifiers('disrupt')` → `{0, 800, 900, 1600}` | literal |
| **AC4** | the four multipliers **always come from one row**, no mixed path | structural |
| **AC5** | `stance` as `null`/`''`/other → reject `invalid-stance` | validation |

### Group B — Combat effect (F2)

| # | Assertion | How verified |
|---|---|---|
| **AC6** | `hitTaken 22, guard` → `localHit = 14` | literal |
| **AC7** | `hitTaken 1, guard` → `localHit = 1` (**never 0**) | boundary (E1) |
| **AC8** | `periodMs 2400, disrupt` → `enemyPeriod = 3840` | literal |
| **AC9** | under `burst`, `hitTaken` is unchanged | literal |
| **AC10** | under `burst`, `companionDpsMilli` is **2.5×** the baseline | literal |
| **AC11** | under `disrupt`, `effArmor` is computed with `enemyPEN × 0.1` | literal |
| **AC12** | none of the three stances can drive damage taken to 0 | invariant |
| **AC13** | none of the three stances can drive the attack interval to 0 | invariant |

### Group C — Coverage (F3, a design check)

| # | Assertion | How verified |
|---|---|---|
| **AC14** | at current parameters each stance's coverage is ≥ 15% (measured 24%/46%/30%) | script |
| **AC15** | with `interceptPermille = 900`, guard's coverage is ≥ 99% (**proving that is a dominant configuration, unusable**) | script |
| **AC16** | with `COMPANION_DAMAGE = 3`, guard's coverage is ≥ 99% (**proving companion damage is a precondition**) | script |

### Group D — Contract and purity

| # | Assertion | How verified |
|---|---|---|
| **AC17** | this system calls no `Math.random` / `Date.now` / RNG | `grep` |
| **AC18** | this system implements no combat loop and simulates no frames | `grep` + review |
| **AC19** | this system writes neither `block` nor `points` | `grep` |
| **AC20** | `stance` always has a value; no `null` state exists | type |
| **AC21** | the stance never changes automatically with floor/enemy | review |

### Group E — The seam with system 6

| # | Assertion | How verified |
|---|---|---|
| **AC22** | system 6's `COMPANION_DAMAGE` constant is **10** | `grep` |
| **AC23** | system 6's `taken(T)` uses `localHit`, not `hitTaken` | review |
| **AC24** | system 6 F4's `companionDpsMilli` uses the multiplied damage | review |
| **AC25** | system 6's 46 ACs **still all pass** with every multiplier at its default | regression |

### Explicitly not acceptance-tested

| Not done | Reason |
|---|---|
| the boss check itself | owned by system 15 |
| combat resolution | owned by system 6 |
| animation and effects | owned by 23/24 |
| attribute values | owned by system 5 |
| point allocation | owned by system 12 |

> **AC14/AC15/AC16 are this system's three most important criteria.** They turn "a stance is a judgement" into a testable number. AC15/AC16 are **anti-tests** — they assert "this configuration becomes dominant", guarding against someone "helpfully" restoring the companion damage or raising the interception.

## Open Questions

| # | Question | Blocks | Answerable when |
|---|---|---|---|
| **OQ1** | **Does `COMPANION_DAMAGE = 10` invalidate system 4's three-wall exclusivity conclusion?** With the companion in DPS, total player output rises **74%** (9.0 → 15.67/s), and system 4's 11,329-build sweep excludes the companion. If exclusivity breaks, Pillar 4 condition 2's evidence chain snaps. | **all of Pillar 4** | X3 re-run (**top priority**) |
| **OQ2** | **Does band 2's corrosion turn disrupt into self-harm?** Stretching the attack interval lengthens the fight and makes crossing the 20 s corrosion onset more likely. The current model does not compute corrosion × disrupt. | band 2 playability | Stage A |
| **OQ3** | **Is guard's "no output penalty" too generous?** Currently guard's output is ×1.0. Its cost is "two fewer legs", but if a player only fights ordinary floors (never judges a wall), guard may be a thoughtless optimum. | whether judgement exists on normal floors | Stage A |
| **OQ4** | **Are three stances enough to sustain "a different best stance per boss"?** With only three walls (5/10/15) and three stances it may degenerate into a one-to-one mapping that can be memorised. Does it need a second layer from environment combinations (e.g. band 2's penetration)? | Pillar 5's replayability | Stage A |
| **OQ5** | **Should `COMPANION_PERIOD = 1500` scale with band?** It is currently constant, meaning the companion has the same strength across all 15 floors. As player attributes grow, the companion's share falls and burst's leverage decays with it. | whether stances still matter on later floors | Stage A |

**Three things that are not open questions**:

- **Exactly one stance active at any moment** — user ruling, 2026-12-07 (the conclusion after four sweeps).
- **Stances defined by effect rather than target** — user ruling, 2026-12-07 (system 6 is a single-enemy model).
- **The companion is a second damage source** — user ruling, 2026-12-07.
