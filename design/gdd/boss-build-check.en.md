# Boss Build Check

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-07
> **Last Verified**: 2026-12-07
> **Creative Director Review (CD-GDD-ALIGN)**: **CONCERNS 2026-12-07** — Phase 5 run in-session. Pillar 5 is served by R1: a two-parameter signature with no `rng` means "the wall is independent of randomness" is enforced by the compiler rather than by every implementer remembering not to use it. Pillar 4 is served by R5: each leg reports `actual` and `threshold`, so "your loadout was wrong" becomes a readable sentence rather than a boolean — and F5's refusal to short-circuit is what keeps the diagnosis honest (a leg the player has headroom on is still shown). Anti-pillars hold: no recommendation of what to change, no rewriting the player's judgement. **The CONCERNS are X1/OQ1 and OQ2.** X1: system 4's own 161-point build table lists `hybrid 44/34/9/58` as passing Boss 15, but F6's formula gives `taken 585` against `maxHp 580` — it fails by 5. OQ2: system 4's 11,329-build three-wall sweep was computed on the single-source model and does not include the companion, whose damage system 14 just raised to 43% of output. **Both attack Pillar 4 condition 2's evidence chain, and neither is this system's to fix.**
> **Implements Pillar**: Pillar 5 "the boss is an exam, and it examines your loadout" — this system is that exam's scoring machine: a pure function, no randomness, judging on the loadout the player last submitted; Pillar 4 "your loadout is the answer" — it turns "the loadout was right" into per-leg readable pass/fail rather than one boolean

## Summary

This system is **the wall's scoring machine**: given a `SubmittedBuild` (gear + points + stance) and one `BossDef` row, it returns "pass or fail" **and the actual value and threshold of every check leg**. It is a pure function, random-free and stateless — the two-parameter `resolveBoss(build, bossDef)` signature is enforced by C-1 (no `rng` in the signature, so "the wall is independent of randomness" is guaranteed by the type system rather than by convention).

**Its only reason to exist is Pillar 5**: if the player had to read prose to learn what is being examined, a wall would just be a numeric gate. The per-leg evidence this system produces is the input to system 17's diagnosis screen — **with no evidence field, 17 can only say "you lost"**.

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `combat-resolution` (6), `equipment-and-statblock` (8), `companion-and-stances` (14), `floor-and-boss-definitions` (4)

## Overview

This system does three things, in dependency order:

1. **Assemble `SubmittedBuild`.** Gear (system 8's `block`) + points (system 12's `points`) + stance (system 14's `stance`) into system 5's final attributes. **These three parameters belonged to three systems, and no one place had ever seen all of them** — this system is the first.
2. **Run the wall's judgement.** Using **system 6's timeline model** (companion and stance included) rather than system 4 F6's single-source formula. Rationale below.
3. **Emit per-leg evidence.** Every check leg returns `{passed, actual, threshold, unit}`, which system 17 quotes directly.

**Why the switch to system 6's timeline model (user ruling 2026-12-07).** System 4 F6's formula is **single-source**:

```
netSwingPermille = playerDamage × 1000 − healPerSec × playerPeriodMs
```

It has no companion and no stance. System 14 has just raised the companion to **43%** of total player output — judge a wall with F6 and **the companion does not exist at the wall, so all three stances are completely inert**, and Pillar 5's "a different best stance per boss" simply does not hold.

**The cost is bounded, and measured.** Replacing F6's single-source formula with system 6's timeline (companion included, no stance) over 5 `POW` × 5 `SPD` × 5 `VIT` × 4 `HP` × 3 walls = **2,250 builds**, the verdict agreement rate is:

| Wall | Agreement |
|---|---|
| Boss 5 (`endurance`) | **100%** |
| Boss 10 (`sustain`) | **96%** |
| Boss 15 (`dual`) | **99%** |

**So the walls' existing values need essentially no change** — this only adds the two things they could not express: the companion and the stance. The divergence is concentrated in `sustain` (4%), because the timeline's damage is uneven in time (the player and companion beat at different frequencies) while `netSwingPermille` flattens it into an average.

> **A finding that must be stated now: in system 4's 161-point build table, the `hybrid` row does not pass under F6's own formula.** `hybrid 44/34/9/58` against Boss 15: `taken(40 s) = 15×19 + 15×20 = 585` vs `maxHp = 580`, **short by 5, a loss**. But system 4's table lists it as a pass. My timeline model recomputes the same 585/580 (F6's single-source net TTK is 21.5 s, the timeline with the companion is 16.5 s; both are shorter than the 40 s window, so the survival leg's accumulated damage is computed over the full 40 s and is unaffected by TTK).
>
> **This is not a difference this system introduced — it is an arithmetic error or an unstated assumption in system 4's table** (perhaps `RES` was meant to be counted, but F6 does not read `RES`). Recorded as OQ1 / X1; **I did not take it upon myself to change system 4's table.**

## Player Fantasy

**Positioning `[C] both`**. `Category: Gameplay`, resolving to the **Combat/damage/health** row: primary `game-designer`, supporting `systems-designer` (formulas), `qa-lead` (testability).

**One-line fantasy**: **"I know which leg I got wrong, and I know by how much."**

**Player moment**: five boss losses in a row, the party stops. The diagnosis screen is not "you lost", it is (a real recomputation of `duel 36/42/9/64` against **Boss 10**):

```
heal      ✗  net output −12916 milli-permille/s   (threshold 0, can never be killed)
ttk       ✗  unkillable (INFINITY / 60000)
survival  ✓  held 600 / 640                       (window falls back to the 60 s timeout)
```

Against Boss 5 (`endurance`, a single leg):

```
survival  ✗  took 667 / ceiling 640   (short by 27)
```

The player sees **how much each leg misses by**, and therefore knows which face to turn. **They are not guessing, they are reading a letter.**

**Why this system's fantasy is "readable" rather than "winning"**: winning is Pillar 5's job. This system's job is to make failure **diagnosable**. Pillar 4 condition 4's diagnosis screen is not UI decoration — it is the measuring instrument for this product's hypothesis. Without it, the player cannot tell "I came back stronger" from "I came back and judged correctly", and the core hypothesis is precisely the latter.

**Trade-offs among the three anchors**:

| Anchor | Kept? | Reason |
|---|---|---|
| "The boss is hard" | ❌ | Difficulty is system 4's numbers, not this system's output |
| **"Failure is readable"** | ✅ **primary** | The one thing that belongs to this system and is what Pillar 4 needs to measure |
| "One look tells you what to change" | ⚠ partial | This system gives evidence, **not advice** — advice would judge for the player |

**What the fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| Every leg must carry **an actual value and a threshold** | the shape of `BossOutcome.checks[]` (user ruling 2026-12-07) |
| The verdict must be **deterministic** | C-1: no `rng` in the signature |
| It must **name which leg** | the vocabulary is fixed to `["survival", "ttk", "heal"]` (system 4 R6) |
| It must not **recommend on the player's behalf** | forbidden in UI Requirements |

**What this fantasy does not promise**: it does **not** promise "change what the screen says and you will pass". The player can still pick the wrong gear shape. This system promises only to **state the failure clearly**.

> **An honest limitation.** Measured, a stance changes the verdict in only **20% / 2% / 7%** of builds (see OQ3). Which means: the diagnosis screen saying "a stance change will not save this wall" is right most of the time. That does not weaken this system — it makes its evidence more valuable, because **it can stop the player wasting time on a knob that does nothing**.

## Detailed Design

### Core Rules

**R1 — The signature has exactly two parameters, and no rng.**

```
resolveBoss(build: SubmittedBuild, bossDef: BossDef) -> BossOutcome
```

`resolveBoss.length === 2`. There is no `rng` in the signature, so C-1 ("the wall is independent of randomness") is enforced by **the type system**, not by every implementer remembering not to use it.

> **This is a correction to the index contract.** `systems-index.md` writes `resolveBoss(build, bossDef, rng) → outcome`, and the same sentence says "`rng` must never affect the outcome". Leaving a parameter that can never be used in the signature means relying on convention. System 2's R6 already proposed the two-parameter form (its X1); **this system is written as two parameters**.

**R2 — `SubmittedBuild` is three blocks, but assembly already happened outside this system (C-2).**

```
SubmittedBuild = {
  block:  StatBlock,                  # system 8: base + gear + points, the already-folded final attributes
  points: { POW, SPD, RES, VIT },     # system 12: points (+POINT_VALUE each), for validation and display only
  stance: 'guard'|'burst'|'disrupt',  # system 14
}
```

**This system does not own the type** (systems-index line 31: it lives in system 1's envelope as a named type, owned by no game system). This system only **reads** it and **does no addition**.

> **C-2 removed this system's assembly duty (2026-12-25).** The old R2 wrote `final.POW = block.POW + points.POW × POINT_VALUE` here and called it "validation, not addition" in R3. That self-description was wrong: if `block` already includes the points, adding them double-counts; if it does not, not adding them loses them — **both readings are self-consistent, so both implementations would get written**. And the `block.POW` it read **does not exist on system 8's type** (8 is `block.flat.POW`). The only fold point now is 8's `compose(equipped, points, deriveAffixes)`; this system uses whatever it reads.

**The final attributes are `block.flat`**:

```
final.POW = block.flat.POW      # already includes base 12 + gear + points × 1
final.SPD = block.flat.SPD
final.RES = block.flat.RES
final.VIT = block.flat.VIT
final.HP  = block.flat.HP       # HP cannot be allocated, see system 12
PEN       = block.PEN_permille  # integer permille, the system 3/8 convention
```

> **`HP` has no point term, and that is system 12's existing decision.** System 12's `points` has only four keys (`POW/SPD/RES/VIT`); `HP` is not one of them — this answered system 8's OQ1. **Do not "helpfully" add an `HP` point term**; that would change system 12's conservation law `unspentPoints + Σpoints = level − 1`.

**R3 — This system does **identity** validation, not addition.**

```
require block.flat is a complete StatBlock            # five attrs + pct + PEN_permille all present
require every flat[attr] >= 1                          # system 5's lower clamp; 0 would divide by zero in F2
require block.PEN_permille ∈ [0, 900]                  # system 3/8's clamp
```

**All three are identity checks: if one fails, throw `BuildError` — no patching, no adding, no clamping.**

> **Why this system is no longer the "cross-slice checkpoint".** System 12's OQ4 had hoped to do `unspentPoints + Σpoints = level − 1` here. **After C-2 this system cannot receive `level`** (it is not in `SubmittedBuild`, and should not be — that would make the wall depend on the shape of the level slice). So **that conservation law is still homeless**, and this system no longer impersonates its home. **OQ4 stays open**; the right place is the envelope layer or a shared check between systems 7 and 12 — see system 12's X2.

**R4 — The judgement uses system 6's timeline model, not system 4 F6's single-source formula.**

```
playerPeriodMs = clamp(ceil(10000 / SPD), 200, 2000)              ← system 5 F2
playerDamage   = max(1, POW − bossArmor)                           ← system 5 F1, PEN = 0
playerMaxHp    = HP × 10                                           ← system 5 F4

stance         = stanceModifiers(build.stance)                     ← system 14 F1
localHit       = max(1, ceil(hitTaken × (1000 − interceptPermille) / 1000))
enemyPeriod    = max(1, ceil(bossPeriodMs × enemyPeriodPermille / 1000))
companionDmg   = COMPANION_DAMAGE × companionDamagePermille / 1000

dealt(T) = floor(T / playerPeriodMs) × playerDamage
         + floor(T / COMPANION_PERIOD) × companionDmg
taken(T) = floor(T / enemyPeriod) × localHit
```

**The smallest `T` with `dealt(T) ≥ bossHp` is `netTTKms`.** Solve by bisection, never with floats. (Convergence proof and boundaries in F2.)

> **Why this is right, not merely "more complete".** System 4 F6's `netTTKms = ceil(bossHp × 1000 / netSwingPermille) × playerPeriodMs` flattens damage into an **average**. When there is one damage source and its beat aligns with the boss's judgement window, the average and the timeline give the same answer — **which is why B5 measures 100% and B15 99%**. The moment there are two out-of-phase sources (the player's `periodMs` and the companion's `COMPANION_PERIOD`), flattening drifts. All 4% of the `sustain` divergence comes from here.
>
> **`PEN = 0` is still kept.** System 4 F6 says "every witness build carries no penetration affix — this is the conservative reading". This system follows: `playerDamage = max(1, POW − bossArmor)`, **it does not read `PEN`**. The reason is unchanged — band 0–1 players have no PEN gear, and a wall must be clearable within their own band.

**R5 — The three check legs, each bringing back its actual value.**

```
checks: [
  { leg: 'survival', passed, actual, threshold, unit },
  { leg: 'ttk',      passed, actual, threshold, unit },
  { leg: 'heal',     passed, actual, threshold, unit },
]
```

`axis` decides which legs are present (system 4 R6's mapping): `endurance → ['survival']`; `sustain → ['heal','ttk','survival']`; `dual → ['heal','ttk','survival']`.

| Leg | `actual` | `threshold` | `unit` | Test |
|---|---|---|---|---|
| `survival` | `taken(window)` | `playerMaxHp` | `'damage'` | `actual < threshold` |
| `ttk` | `netTTKms` (or `'INFINITY'`) | `resolveTimeoutSec × 1000` | `'ms'` | `actual ≤ threshold` |
| `heal` | `netDpsMilli` (net output, may be negative) | `0` | `'milli‰/s'` | `actual > threshold` |

**`unit` is a machine code, not a Chinese label (C-8, 2026-12-25).** The three values are the closed set `'damage' | 'ms' | 'milli‰/s'`, defined by system 17's `export type Unit` **with the same names and values**. System 15 is the **producer**, 17 the **consumer**, and both must emit the same strings — the old draft emitted Chinese here (`伤害`/`毫秒`/`毫‰/秒`), while 17's R10 bit-exact cross-check, AC39 and 21's formatter were all built on the machine codes, so the three could never meet. **Chinese lives only in prose, never in data.**

> **`heal`'s `actual` is `netDpsMilli`, not a sign (C-8).** The old draft wrote the sign of `bossHp × 1000 / netDpsPermille` and left `unit` blank — but this file's F3, AC14–17 and 17's AC12 (`heal.actual === -12916`) all use `netDpsMilli`. A sign can neither be rendered as the diagnosis screen's "actual value" nor cross-checked bit-exactly against 17. **Keep the signed milli-per-mille-per-second integer, unit `'milli‰/s'`.**

**Every leg must give both `actual` and `threshold`** (user ruling 2026-12-07). This is systems-index line 29's hard requirement: **if 15's signature has no evidence field, 17 does not exist**.

> **`survival`'s `actual` is damage, not milliseconds.** System 4 F6 already hit this trap (`takenMs` renamed `damageTaken`). **This system keeps the damage unit**, and hard-codes the unit field to `'damage'` so an implementer cannot put it into a millisecond variable.

**R6 — The judgement window is chosen by `axis`; two different windows is not a typo.**

| `axis` | `survival` window |
|---|---|
| `endurance` | `resolveTimeoutSec × 1000` (survive the whole fight) |
| `sustain` | `netTTKms` (the moment of the kill) |
| `dual` | `resolveTimeoutSec × 1000`, **corrosion included** |

This is system 4 F6's existing ruling, **inherited unchanged**. `dual`'s corrosion: `effArmor` is halved and `DR` recomputed from `CORROSION_ONSET_SEC` onward.

> **A case system 4 F6 did not answer: on a `sustain` wall, what is `survival`'s window when the boss cannot be killed?** F6 says `sustain`'s window is `netTTKms` — but `netTTKms` can be infinite (healing outpaces output). **This system adds one rule: when `killable = false`, `survival`'s window falls back to `resolveTimeoutSec × 1000`.** Reason: unkillable means the fight drags to the timeout, so the player really does eat the whole fight. Falling back to `0` would let the survival leg pass for free while the player is dead in the actual game.
>
> **This rule affects `sustain` only** — `endurance`'s window is already the timeout, and `dual`'s is the timeout (because `dual` requires surviving the whole fight). **Measured impact**: `duel 36/42/9/64` against Boss 10, `taken(60 s) = 50 × 12 = 600 < 640`, the survival leg passes — yet the player still cannot clear the wall (`heal` and `ttk` both fail). Which is exactly what the diagnosis screen should say: **"you are not failing to survive, you are failing to kill it."**

**R7 — This system is a pure function: no state, no randomness, no clock.**

| Forbidden | Reason |
|---|---|
| `Math.random` / RNG | C-1 |
| `Date.now` / clock | offline and online must give the same result |
| writing `GameState` | it is a scorer, not a recorder |
| mutating `build` or `bossDef` | inputs are read-only |

**R8 — This system does not own the loss counter.**

Consecutive losses, `checksThisAbsence` and the end-state judgement belong to system 16. **If this system grew its own `consecutiveBossLosses`, online and offline would give different results** (systems-index line 30).

### States and Transitions

**This system has no state.** It is a pure function, independent on every call.

| Input | Output |
|---|---|
| the same `(build, bossDef)` | always the same `BossOutcome` |
| a different `build.stance`, everything else equal | possibly a different `BossOutcome` (measured: different in only 20%/2%/7% of builds, see OQ3) |

**The only "state" is held by the caller**: system 16's loss counter, system 18's simulation cursor. **This system neither reads nor writes them.**

### Interactions with Other Systems

**Upstream (4)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **4** floor-and-boss-definitions | **hard** | the whole `BossDef` row (`axis`/`hp`/`damage`/`periodMs`/`armor`/`incomingPEN`/`healPerSec`/`resolveTimeoutSec`) | ✅ system 4 line 481 already lists this system |
| **6** combat-resolution | **hard** | the timeline model (`dealt`/`taken`), `hitTaken`, `effArmor` | ⚠ system 6 line 542 **explicitly does not list this system** (the two are parallel; the C-3 chain is execution order, not data dependency). This system is the **only** place its model is applied to a wall — recorded as X4 |
| **8** equipment-and-statblock | **hard** | `build.block` | ⚠ system 8 defines `submittedBuild`'s freeze semantics (lines 23 / 105 / 107) but its **downstream table has no such system** — its X2 only discusses `submittedBuild` ownership. Recorded as X3 |
| **14** companion-and-stances | **hard** | `build.stance`, the four multipliers | ✅ system 14's R4 and Dependencies already list this system as the third input |

**Downstream (3, all without a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **16** run-progression-stall-and-band-gate | **hard** | `outcome.passed` (the loss counter) |
| **17** failure-diagnosis | **hard** | `outcome.checks[]`'s `actual`/`threshold` |
| **18** offline-simulation | **hard** | called in the C-3 chain (`6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`) |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unfulfilled |
|---|---|
| system 4's `checks[]` must agree with `axis` | the diagnosis screen names a leg that does not exist (system 4 R6 already validates this) |
| system 8's `block` must already include the points | this system's R3 check rejects it, or double-counts |
| system 14's `stance` must be mandatory, with no empty value | assembly fails |
| system 6's `taken` and `dealt` must match system 6 exactly | offline and online diverge |

**What this system requires of downstream**:

| Obligation | If unfulfilled |
|---|---|
| system 16 reads only `passed`, does not judge for itself | two verdicts diverge |
| system 17 uses only `checks[]`, does not recompute | diagnosis and verdict diverge |
| system 18 calls it exactly once (inside the C-3 chain) | double-counting |

**What this system explicitly does not do**: count losses (→ 16), name recommendations (→ 17), advance time (→ 18), roll randomness (→ 2), define the wall's numbers (→ 4), implement ordinary combat (→ 6).

## Formulas

### F1 — Read the final attributes (identity, no assembly, no addition)

The `readFinal` step is defined as:

```
readFinal(build) -> final
  final.POW = build.block.flat.POW
  final.SPD = build.block.flat.SPD
  final.RES = build.block.flat.RES
  final.VIT = build.block.flat.VIT
  final.HP  = build.block.flat.HP
  PEN       = build.block.PEN_permille
```

**This system does no assembly and no attribute addition.** `block.flat` is already the **final attribute set** that system 8's `compose(equipped, points, deriveAffixes)` folded from base + gear + points (C-2). **All five equalities above are identities.**

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `block` | `StatBlock` | see system 8 | system 8 | `flat` is the final attributes; `PEN_permille` is integer permille |
| `points` | `{POW,SPD,RES,VIT}` | each ≥ 0 | system 12 | points, **this system no longer validates with them** (it has no `level`, see R3) |
| `stance` | enum | three values | system 14 | stance |

**Output Range:** always equal to `block.flat`'s five fields, plus `PEN_permille`.

**Example:** `block.flat = {POW 52, SPD 34, RES 10, VIT 20, HP 75}`, `PEN_permille = 480`:

```
final = {52, 34, 10, 20, 75}, PEN = 0.480
```

**Boundaries:**

| Input | Result |
|---|---|
| all five `flat` fields present and ≥ 1 | passes |
| any `flat[attr] = 0` | **reject** `build-inconsistent` (system 5's lower clamp was bypassed) |
| `PEN_permille` outside `[0,900]` | **reject** `build-inconsistent` |
| `points` containing an `HP` key | **reject** `hp-not-allocatable` (a shape error system 12 should already have caught when assembling) |

**Invariants:** `final` and `block.flat` are identical field by field. **This system never changes an attribute value** — it only reads.

### F2 — Net TTK (timeline model, solved by bisection)

The `netTTK` formula is defined as:

```
netTTK(final, bossDef, stance) -> { ttkMs, killable }

playerPeriodMs = clamp(ceil(10000 / final.SPD), 200, 2000)      ← system 5 F2
playerDamage   = max(1, final.POW − bossDef.armor)               ← system 5 F1, PEN = 0
sm             = stanceModifiers(stance)                          ← system 14 F1
companionDmg   = floor(COMPANION_DAMAGE × sm.companionDamage / 1000)

dealt(T) = floor(T / playerPeriodMs) × playerDamage
         + floor(T / COMPANION_PERIOD) × companionDmg

netTTK = min { T ≥ 0 : dealt(T) − floor(bossDef.healPerSec × T / 1000) ≥ bossDef.hp }
```

**Solved by bisection over `[0, resolveTimeoutMs × 2]`.** 21 iterations cover 2,000,000 ms. **Not expanded into a closed form, no floating point** — `dealt(T)` is a step function, its crossing lies on a step, and a closed form misses by one swing at a beat boundary.

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `final.SPD` | int | 1–∞ | system 5 | speed, sets the player's beat |
| `final.POW` | int | 1–∞ | system 5 | power, sets damage per swing |
| `bossDef.armor` | int | 0–30 | system 4 | boss armour |
| `bossDef.hp` | int | 1–9999 | system 4 | boss HP (`endurance` walls are 0 and do not use this formula) |
| `bossDef.healPerSec` | int | 0–999 | system 4 | boss healing per second (integer) |
| `COMPANION_DAMAGE` | int | 10 | system 14 | companion damage per hit |
| `COMPANION_PERIOD` | int | 1500 | system 14 | companion attack interval |
| `playerPeriodMs` | int | 200–2000 | calculated | the player's beat (same clamp as system 5 F2) |

**Output Range:** `[0, ∞)`; when unkillable, `killable = false` and `ttkMs = INFINITY`.

**Example:** `POW 24, armor 12, SPD 12` → `playerDamage = 12`, `playerPeriodMs = ceil(10000/12) = 834`. Companion `floor(10 × 1000/1000) = 10`, interval 1500 ms:

```
dealt(834)  = 1×12 + 0×10 = 12
dealt(1500) = 1×12 + 1×10 = 22
dealt(1668) = 2×12 + 1×10 = 34
dealt(3000) = 3×12 + 2×10 = 56
```

The longer the window, the closer it gets to the flattened value — it is not equal from the start:

| Window `T` | `dealt(T)` | equivalent DPS |
|---|---|---|
| 3,000 ms | 56 | **18.67/s** |
| 6,000 ms | 124 | 20.67/s |
| 30,000 ms | 620 | 20.67/s |
| 600,000 ms | 12,628 | 21.05/s |
| flattened limit | — | `12/0.834 + 10/1.5 = 21.06/s` |

**All 4% of the `sustain` divergence comes from the first row of this table.** Boss 10's net TTK is on a scale of a few seconds, the timeline has not yet converged to the flattened value, and `netSwingPermille` uses the limit directly. `endurance`'s window is the whole fight timeout (30 s+), already converged, hence 100%; `dual`'s window is 40 s, also essentially converged, hence 99%.

**A pure negative case (tank vs Boss 10)**: `final.POW 24 − armor 12 = 12` per swing, `playerDps = 12000/834 = 14388 milli-permille/s`, companion `6666`, total `21054`; but `healPerSec 120` = `120000` milli-permille/s. **Net output −98946, never positive**, the bisection reaches the cap without meeting it → `killable = false`.

**Boundaries:**

| Input | Result |
|---|---|
| `dealt(0) ≥ hp` (`hp = 0`) | `ttkMs = 0` (`endurance` does not use this formula, see R6) |
| net output ≤ 0 | `killable = false`, `ttkMs = INFINITY` |
| `SPD = 1` | `playerPeriodMs = 2000` (upper clamp) |
| `SPD = 50` | `ceil(10000/50) = 200`, exactly at the lower bound |
| bisection cap not met | `INFINITY`, **not the cap value** |

**Invariants:** `dealt(T)` is non-decreasing → bisection is legal; when `killable = false`, `ttkMs` must be the sentinel `INFINITY`, **never a very large number** (that would let downstream think "it can be killed, just slowly").

### F3 — The heal leg (the boss's net recovery)

The `healLeg` formula is defined as:

```
playerDpsMilli = playerDamage × 1000000 / playerPeriodMs
companionDpsMilli = COMPANION_DAMAGE × 1000000 / COMPANION_PERIOD
netDpsMilli    = playerDpsMilli + companionDpsMilli − bossDef.healPerSec × 1000

passed = netDpsMilli > 0
```

**This leg asks "can it be killed at all", not "how fast".** It is the precondition for `sustain` and `dual` walls: when net output is not positive, `ttkMs` is infinite and the other two legs are meaningless.

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `playerDpsMilli` | int | 1–∞ | calculated | player damage per second (milli units) |
| `companionDpsMilli` | int | 0–∞ | calculated | companion damage per second (milli units) |
| `bossDef.healPerSec` | int | 0–999 | system 4 | boss healing per second |
| `netDpsMilli` | int | negative–positive | calculated | net value |

**Output Range:** `actual = netDpsMilli`, `threshold = 0`, `unit = 'milli‰/s'`.

**Example:** `glass` vs Boss 10 (`POW 70, SPD 50, armor 12, healPerSec 120`):

```
playerPeriodMs = 200, playerDamage = 58 → playerDpsMilli = 290000
companionDpsMilli = 10 × 1000000 / 1500 = 6666
netDpsMilli = 290000 + 6666 − 120000 = 176666    ✅ pass
```

**Boundaries:**

| Configuration | `netDpsMilli` | Verdict |
|---|---|---|
| tank @B10 (POW 24 / SPD 12) | **−98946** | fail |
| duel @B15 (POW 36 / SPD 42, heal 100) | **+19636** | pass |
| `healPerSec = 0` (Boss 5) | always positive | pass (but an `endurance` wall does not emit this leg) |
| exactly `netDpsMilli = 0` | **0** | **fail** (the test is `> 0`, not `≥ 0`) |

**Invariants:** the player's `playerDamage = max(1, …)` guarantees `playerDpsMilli > 0`; so the only way this leg fails is **the boss out-healing the player's output**, never "the player's damage computed to 0".

### F4 — The survival leg (accumulated damage vs the health ceiling)

The `survivalLeg` formula is defined as:

```
final.SPD → enemyPeriodMs = bossDef.periodMs (base)
sm        = stanceModifiers(stance)
localHit  = max(1, ceil(hitTaken × (1000 − sm.interceptPermille) / 1000))
enemyPeriod = max(1, ceil(bossDef.periodMs × sm.enemyPeriodPermille / 1000))
maxHp     = final.HP × 10

takenUntil(ms) = floor(ms / enemyPeriod) × localHit          # no corrosion
passed = takenUntil(window) < maxHp
```

`hitTaken` comes from system 6 F3 (`effArmor` → `DRpermille` → `hitTaken`). `window` is taken from R6's `axis` table.

**Corrosion (`dual` only)**: `effArmor` is halved after `CORROSION_ONSET_SEC`, and `hitTaken` is recomputed:

```
takenUntil(ms) = pre × localHit + post × localHitCorroded
  where total = floor(ms / enemyPeriod)
        pre   = min(total, floor(onsetMs / enemyPeriod))
        post  = total − pre
        onsetMs = CORROSION_ONSET_SEC × 1000 = 20000
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `final.VIT` | int | 1–∞ | system 5 | sets `effArmor` |
| `final.HP` | int | 1–∞ | system 5 | `maxHp = HP × 10` |
| `bossDef.damage` | int | 1–60 | system 4 | boss damage per hit |
| `bossDef.incomingPEN` | int | 0–1000 | system 4 | boss penetration (permille) |
| `bossDef.periodMs` | int | 2100–2400 | system 4 | boss attack interval |
| `window` | int (ms) | see R6 | calculated | judgement window |

**Output Range:** `actual = takenUntil(window)` ≥ 0; `threshold = maxHp`.

**Example:** `hybrid 44/34/9/58` vs Boss 15, window 40 s (`dual` uses the timeout):

```
effArmor = floor(9 × (1000 − 400) / 1000) = 5
DRpermille = min(750, floor(1000 × 5 / (5 + 50))) = 90
hitTaken = max(1, ceil(20 × (1000 − 90) / 1000)) = ceil(18.2) = 19
corroded: effArmor 5/2 = 2 → DR 38 → hitTakenCorroded = ceil(20 × 962/1000) = 20
```

**Exact recomputation (verified in Python):** `taken(40 s) = 15 × 19 + 15 × 20 = 585`, `maxHp = 58 × 10 = 580`, **585 ≥ 580 → fail**.

**This reproduces the contradiction in system 4's table's `hybrid` row** (recorded in the Overview): system 4's table lists it as a pass, but under F6's own formula (and this system's timeline) it is short by 5. **This system treats `585 < 580` as false, i.e. a loss.**

**Boundaries:**

| Input | Result |
|---|---|
| `final.VIT = 0` | `effArmor = 0` → `DR = 0` → `hitTaken = bossDamage` |
| `final.HP = 1` | `maxHp = 10`, almost certainly a loss (should not occur in design) |
| corrosion | on `dual` with `window > 20 s`, two segments must be computed |
| `sm.interceptPermille = 400`, `hitTaken = 1` | `max(1, ceil(0.6)) = 1`, **guard has no effect** (system 14 E1) |

**Invariants:** `takenUntil` is non-decreasing; `max(1, …)` guarantees at least 1 damage per hit, **never immune** (the same principle as system 6 F3).

### F5 — Aggregation: `passed` and `checks[]`

```
for each leg in legsFor(bossDef.axis):
    leg.passed = legAlgorithm(leg)
passed = AND over all legs
```

```
legsFor('endurance') = ['survival']
legsFor('sustain')   = ['heal', 'ttk', 'survival']
legsFor('dual')      = ['heal', 'ttk', 'survival']
```

**All three legs are computed before short-circuiting** — which is to say, there is no short-circuit. **The diagnosis screen must see the actual value of all three legs** — short-circuiting would show the player only the first failing leg, and they would think fixing it is enough.

**Output Range:** `checks[]`'s length always equals `legsFor(axis).length` (1 or 3).
**Invariants:** `passed === checks.every(c => c.passed)`; **no leg is skipped**.

## Edge Cases

### E1 — Boss HP is 0 (an `endurance` wall)

**If `bossDef.hp = 0`** (Boss 5): there is no "killing it", **only one leg** — surviving `resolveTimeoutSec`.

**Handling**: `legsFor('endurance') = ['survival']`, `ttk` and `heal` are both absent. **Do not let F2 solve an equation with `hp = 0`** — it would immediately return `ttkMs = 0`, and the diagnosis screen would show "0-second kill", the exact opposite of what this wall means. `axis` must branch before F2 is called.

### E2 — Net output exactly 0

**If `netDpsMilli = 0`** (boss healing exactly equals player output): judged a **loss** (F3 requires `> 0`, not `≥ 0`).

**Handling**: this is not floating-point error, it is an exact integer boundary. Judging it a "tie" would mark a boss that can never be finished as a pass, and the player would then fail to finish it in the actual game. **A tie goes to the wall.**

### E3 — `ttk` exactly equal to the timeout

**If `netTTKms = resolveTimeoutMs`** (exactly at the timeout millisecond): per R5, `ttk`'s test is `actual ≤ threshold`, **judged a pass**.

**Handling**: pass. The opposite direction to E2, deliberately: if it can be killed in time, it is killed; only "cannot reach it" is a loss. Two boundaries, one "tie to the wall" and one "tie to the player", because they are **different tests** — `heal` asks "can it be killed at all", `ttk` asks "is there time".

### E4 — `HP` is 0 or extremely small

**If `final.HP = 0`**: `maxHp = 0`, `takenUntil(...) < 0` is always false, **the survival leg always fails**.

**Handling**: legal but should not occur — system 5's base-value lower bound guarantees `HP ≥ 1`. This system **does not impose a `maxHp` floor** (a floor would mask an out-of-range system 5); if it shows up in practice it is an upstream defect in system 5 or 8, and it is recorded as diagnostic information rather than silently corrected.

### E5 — `block` is missing (no loadout ever submitted)

**If `submittedBuild = null`** (system 8 line 90: `null` = never submitted): this system **is not called**.

**Handling**: this is the caller's responsibility (system 16 / 18). `resolveBoss`'s input types cannot be nullable — **`null` should be rejected at the type layer**, not returned as a "fake failure" inside the function body. A fake failure would increment the loss counter when the player did nothing at all.

### E6 — `block.flat` shape incomplete or value out of range

**If any `flat[attr] < 1`, `flat` is missing a key, or `PEN_permille` is outside `[0,900]`** (e.g. a save migration lost a field): **reject**, throw `build-inconsistent` — neither a pass nor a fail.

**Handling**: **this is not a loss**, it is an error. A fail would make the player think the loadout is wrong; a pass would hide the error. See E7 for how this system separates errors from verdicts.

> **The old text here was `block.POW < points.POW × POINT_VALUE → points-not-folded`, removed (C-2).** That check demanded this system hold `level` (to compute the conservation upper bound) and a `block` **that already includes the points** while recomputing the points — it has no `level`, and recomputing double-counts. Shape validation is all it can honestly do.

### E7 — Errors and failures are distinct

`BossOutcome` has two kinds of "not passing", and **they must never be conflated**:

| Case | Return | Loss counter | Diagnosis screen |
|---|---|---|---|
| loadout self-consistent but cannot clear | `{ passed: false, checks: [...] }` | **+1** | shows the three legs' actual values |
| loadout itself inconsistent | **throws `BuildError`**, does not return `BossOutcome` | **unchanged** | shows the error, no legs |

**Handling**: an error must **throw**, never masquerade as a failing `BossOutcome`. Otherwise system 16 records a save defect as a defeat, and the player sees "you have lost six times in a row" when three of those were bugs.

### E8 — Illegal `stance`

**If `build.stance` is not in `['guard','burst','disrupt']`**: throw `invalid-stance` (system 14 R1's E5 already intercepts at submission; this system is the second gate).

**Handling**: throw. **Do not default to `guard`** — that would make a defect look like a legitimate verdict.

### E9 — Corrosion window shorter than `CORROSION_ONSET_SEC`

**If a `dual` wall's `window < 20000 ms`** (Boss 15's timeout is 40 s, so this should not occur normally): `pre = total`, `post = 0`, everything counts as uncorroded.

**Handling**: F4's segmented formula degenerates naturally to the uncorroded case, **no special case needed**. This is the segment's correctness, not a coincidence — `min(total, floor(onset/enemyPeriod))` equals `total` when `total` is smaller.

### E10 — Companion damage is 0

**If `COMPANION_DAMAGE = 0`** (system 14's E7, occurring only when system 6 runs standalone): `companionDmg = 0`, `dealt(T)` degenerates to a single source.

**Handling**: **no special case**. `floor(T / COMPANION_PERIOD) × 0 = 0` and the formula holds naturally. F3's `companionDpsMilli` is 0 as well. **This guarantees this system can be tested on its own before system 14 is wired in.**

### E11 — The survival window on an unkillable `sustain` wall

**If `killable = false` and `axis = 'sustain'`**: `netTTKms = INFINITY`, while F6 defines `sustain`'s survival window as `netTTKms`.

**Handling**: the window **falls back to `resolveTimeoutSec × 1000`** (R6's supplementary rule). Unkillable = dragged to the timeout, the player eats the whole fight. **It must not fall back to `0`** — that would let the survival leg pass unconditionally while the player is dead in the actual game. **It must not return an error** — unkillable is a legitimate verdict (a close relative of E2), not an inconsistent loadout.

### E12 — Numeric overflow

**If `bossDef.hp` is very large, `playerDamage` is 1, and `playerPeriodMs` is 2000**: `netTTK` may exceed the `resolveTimeoutMs × 2` range.

**Handling**: the bisection upper bound is **fixed at `resolveTimeoutMs × 2`**. If the cap is still not met, return `INFINITY`, **not the cap value** (F2's boundary table). This keeps "cannot be killed" and "kills very slowly" distinguishable in data forever.

## Dependencies

**Upstream (4, all with GDDs)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **4** floor-and-boss-definitions | **hard** | the whole `BossDef` row; `axis` / `checks[]` vocabulary | ✅ system 4 line 481 already lists this system as downstream |
| **6** combat-resolution | **hard** | the `dealt(T)` / `taken(T)` / `hitTaken` / `effArmor` model | ⚠ system 6 line 542 **explicitly does not list this system** (the two are parallel; C-3 is execution order, not data dependency) — see X4 |
| **8** equipment-and-statblock | **hard** | `submittedBuild.block`'s freeze semantics | ⚠ system 8 defines `submittedBuild` (lines 23/105/107) but its downstream table **has no such system** — see X3 |
| **14** companion-and-stances | **hard** | `build.stance`, `stanceModifiers()`'s four multipliers, `COMPANION_DAMAGE` / `COMPANION_PERIOD` | ✅ system 14's R4 / Dependencies already list this system as the third input |

**Downstream (3, all without a GDD)**:

| System | Hard/soft | What it reads | If implemented otherwise |
|---|---|---|---|
| **16** run-progression-stall-and-band-gate | **hard** | only `outcome.passed` | if 16 recomputes the verdict, online and offline diverge |
| **17** failure-diagnosis | **hard** | `outcome.checks[]`'s `actual` / `threshold` / `leg` | if 17 recomputes instead of quoting, diagnosis and verdict report different numbers |
| **18** offline-simulation | **hard** | called once at position five of the C-3 chain | calling it twice double-counts the loss counter |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unfulfilled |
|---|---|
| system 4's `checks[]` must agree with `axis` | the diagnosis screen names a leg that does not exist (system 4 R6 validates; this system asserts again) |
| system 8's `block` must already include the points | R3 / F1's check rejects it, or double-counts |
| system 14's `stance` must be mandatory, with no empty value | E8 throws |
| system 6's `dealt` / `taken` must match system 6 exactly | offline and online diverge |
| system 4's `axis` must decide the leg set | E1's `hp = 0` must branch |

**What this system requires of downstream**:

| Obligation | If unfulfilled |
|---|---|
| system 16 reads only `passed`, does not judge for itself | two verdicts diverge |
| system 17 uses only `checks[]`, does not recompute | diagnosis and verdict diverge |
| system 18 calls it exactly once (inside the C-3 chain) | double-counting |
| every caller handles `BuildError` separately from `passed: false` | a save defect is recorded as a defeat (E7) |

**What this system explicitly does not do**: count losses (→ 16), name recommendations (→ 17), advance the clock (→ 18), roll randomness (→ 2), define the wall's numbers (→ 4), implement ordinary combat (→ 6), assemble `StatBlock` (→ 8), define stances (→ 14), write saves (→ 1 / 20).

## Tuning Knobs

**This system has 1 knob; everything else is an inherited constant.**

| Knob | Current | Source | Safe range | If raised | If lowered |
|---|---|---|---|---|---|
| **`TTK_SEARCH_CAP_PERMILLE`** | 2000 | this system | 1500–4000 | the bisection range widens, expressing slower kills; **but above 4000 `INFINITY` and "very slow" start to be hard to distinguish** | below 1500, legitimately slow-but-valid builds get misreported as `INFINITY` |

**Values that are not knobs (inherited; changing one means changing upstream)**:

| Value | Owner | Why this system cannot tune it |
|---|---|---|
| `playerPeriodMs`'s `[200, 2000]` clamp | system 5 F2 | changing it would put the player's beat out of sync with system 6 |
| `maxHp = HP × 10` | system 5 F4 | same |
| `DRpermille`'s `750` ceiling | system 6 F3 | changing it would make the player permanently immune (that ceiling's whole purpose is "never immune") |
| `CORROSION_ONSET_SEC = 20` | system 4 | a wall value |
| `COMPANION_DAMAGE` / `COMPANION_PERIOD` | system 14 | companion values |
| `POINT_VALUE = 1` | system 12 (C-1) | a points value (folded into `block.flat`; this system does not read it) |
| the three legs' test directions (`<` / `≤` / `>`) | this system, but **not exposed** | see E2 / E3: the directions are design decisions, not tuning |

**Knob interactions**:

| Pair | Interaction |
|---|---|
| `TTK_SEARCH_CAP_PERMILLE` ↔ E12 | the narrower the range, the more often `INFINITY` is the fallback. **This is the only knob that can confuse "cannot be killed" with "kills very slowly"** |
| `TTK_SEARCH_CAP_PERMILLE` ↔ system 4's `resolveTimeoutSec` | the range should be 1.5–4× the timeout. Outside that multiplier the bisected `ttk` loses meaning on a diagnosis screen ("it would kill in 1,400 seconds" reads as noise) |

**Verification table** (re-run this after changing any inherited constant):

| Configuration | Result | Verdict |
|---|---|---|
| system 4 F6 single-source vs this system's timeline (2,250 builds) | B5 100% / B10 96% / B15 99% | ✅ the wall values need no change |
| `COMPANION_DAMAGE = 3` (system 6's old placeholder) | stance decisiveness stays 20%/2%/7%, but B10's `heal` leg fails far more often | ⚠ not re-measured, see OQ3 |
| `hybrid 44/34/9/58 @ B15` | 585 / 580 → **fail** | ⚠ contradicts system 4's table, see OQ1 |

## Visual/Audio Requirements

**Not applicable.** This system is a pure function and renders nothing.

Its only visual relevance is **the data shape the diagnosis screen needs** (see UI Requirements), and that is system 17 / 25's job. This system draws no lines, plays no sound, produces no particles.

> **One constraint for art (not a requirement).** The diagnosis screen shows three legs' "actual / threshold" at once, so this system's `checks[]` **must carry a `unit` field** (machine codes `'damage'` / `'ms'` / `'milli‰/s'`; Chinese lives only in prose). This exists so the UI layer does not have to guess units — a screen that renders both 585 and 580 as "585" is useless.

## Game Feel

**Not applicable.** This system runs where the player cannot see — it is one judgement after one submission, not a perceptible moment.

"Feel" belongs to system 17 (the moment the diagnosis screen appears) and system 21 (the return summary). **This system only guarantees it computes within 16 ms** — generous against a frame budget, because it is 21 bisection steps and three legs with no I/O.

> **Performance ceiling (for the implementer).** A single `resolveBoss` is at most 21 `dealt()` evaluations plus three leg computations. Even at 300 judgements a day in offline simulation, the total is within 20,000 arithmetic operations, far below any budget.

## UI Requirements

| Consumer | Reads | Displays |
|---|---|---|
| **17** failure-diagnosis | `checks[]` (`leg` / `actual` / `threshold` / `unit` / `passed`) | per-leg "actual / threshold" |
| **21** return-summary-panel | `passed` | pass or fail (**no legs** — the summary is a scalar screen) |
| **25** vue-panels | `checks[]` | the diagnosis table |

**Required UI behaviour**:

1. **Show all three legs, failing ones first, but never hide the passing ones** — showing only failures leaves the player not knowing which leg has headroom
2. **Show both `actual` and `threshold`**, not just a "short by 27"
3. **Show the unit** (mapped from the `unit` machine code to localized text) — the three legs have different units, and mixing them misleads
4. **`INFINITY` must render as "cannot be killed", not a large number**

**Forbidden UI behaviour**:

1. **Must not suggest what to change** — that judges for the player (Pillar 4)
2. **Must not show only one leg** (short-circuit display)
3. **Must not render `BuildError` as a defeat** (E7)
4. **Must not show `INFINITY`'s raw value**

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `floor-and-boss-definitions.md` F6's 161-point build table | `hybrid 44/34/9/58` is marked a pass, but F6's own formula gives `585 / 580` → **fail**. The table needs to be re-run and corrected, or an explanation given for why `RES` does not participate | ❌ **not landed**, see OQ1 |
| **X2** | `state-envelope-and-migrations.md` lines 115 / 125 | `submittedBuild`'s three-block ownership: `block` ← 8, `points` ← 12, `stance` ← 14. **This system only reads, never writes**; system 14's X1 already proposes the same change | ❌ **not landed** |
| **X3** | `equipment-and-statblock.md`'s downstream table | **15 boss-build-check** should be listed as downstream (system 8 defines `submittedBuild`'s freeze semantics and this system consumes it). System 8's X2 only discusses type ownership, not who reads it | ❌ **not landed** |
| **X4** | `combat-resolution.md` line 542 | the "does not list 15" conclusion should **stand** (the two really are parallel), but one sentence must be added: **system 15 is the only place system 6's timeline model is applied to a wall**, so any change to system 6's `dealt` / `taken` affects walls and must be reported to system 15 | ❌ **not landed** |
| **X5** | `systems-index.md` contract C-1's literal form (line 219) | `resolveBoss(build, bossDef, rng)` → `resolveBoss(build, bossDef)`. **System 2's R6 / X1 already proposes this; this system is implemented as two parameters** | ⚠ noted by system 2, index unchanged |
| **X6** | `systems-index.md` line 29, "if 15's signature has no evidence field, 17 does not exist" | this system **now provides the evidence field** (R5's `checks[]`). The sentence can become "landed by 15's R5" | ❌ **not landed** |
| **X7** | `combat-resolution.md`'s `taken(T)` unit | system 6 and system 4 F6 once described "damage taken" in different units (damage vs milliseconds). This system **uses damage uniformly** and hard-codes it in the `unit` field | ✅ this file is the definition site |

### Values this system cites from other documents

| Document | Section / line | Cited content |
|---|---|---|
| `counter-rng.md` | R6 / 145 | the two-parameter `resolveBoss(build, bossDef)` ← R1 |
| `counter-rng.md` | 198 | the index's literal C-1 wording needs correcting ← X5 |
| `systems-index.md` | 29 | "15 must have an evidence field, or 17 does not exist" ← R5 |
| `systems-index.md` | 31 | `SubmittedBuild` lives in the envelope, owned by no system ← R2 |
| `systems-index.md` | 30 | the loss counter belongs to 16, not 15 ← R8 |
| `floor-and-boss-definitions.md` | R6 / F6 | the `checks[]` vocabulary `["survival","ttk","heal"]`, the three walls' `axis` ← R5 / R6 |
| `floor-and-boss-definitions.md` | 481 | system 4 already lists this system as downstream ← Dependencies |
| `floor-and-boss-definitions.md` | F6 | `ENEMY_PEN_PROFILE`, `CORROSION_ONSET_SEC = 20` ← F4 |
| `combat-resolution.md` | 542 | system 6 deliberately does not list this system (parallel) ← X4 |
| `combat-resolution.md` | R2 / F4 | `companion: {DAMAGE, PERIOD}` ← F2 |
| `equipment-and-statblock.md` | 23 / 105 / 107 | `submittedBuild`'s freeze semantics ← R2 / E5 |
| `companion-and-stances.md` | R4 | `stance` is the third input ← R2 |
| `companion-and-stances.md` | R5 / F1 | `STANCE_DEFS` and `stanceModifiers()` ← F2 / F4 |
| `attributes-and-derived-stats.md` | 289 | `Σflat` already folds in the points ← F1 / R3 |
| `attribute-points-and-respec.md` | conservation law | `unspentPoints + Σpoints = level − 1` ← R3 |

### Four clarifications that must be stated

**① This system does not own `SubmittedBuild`, it only reads it.** The type is defined in the envelope (system 1). System 14 writes `stance`, system 8 writes `block`, system 12 writes `points`. **This system writes no field at all.**

**② This system uses system 6's timeline model, not system 4 F6's single-source formula.** A user ruling, 2026-12-07. Reason: F6 has no companion and no stance, and judging a wall with it would make all three of system 14's stances inert in the most important scene. Measured agreement 100%/96%/99%, **so the wall values need no change**.

**③ An error is not a failure.** `BuildError` is thrown; `passed: false` is a legitimate verdict. **Callers must handle them separately**, or a save defect is recorded as a defeat (E7).

**④ All three legs are computed, with no short-circuit.** The diagnosis screen needs every actual value; short-circuiting would make the player think fixing the first is enough (F5).

## Acceptance Criteria

**Every literal below was computed in Python on 2026-12-07.**

### Group A — Assembly and validation (F1, R2, R3)

| # | Assertion | How verified |
|---|---|---|
| **AC1** | `resolveBoss.length === 2` | literal |
| **AC2** | `final` is identical to `block.flat` field by field (this system changes no attribute) | literal |
| **AC3** | `block.flat.POW = 0` → throws `build-inconsistent` | literal |
| **AC4** | `block.PEN_permille = 1000` → throws `build-inconsistent` (outside `[0,900]`) | boundary |
| **AC5** | `points` containing an `HP` key → throws `hp-not-allocatable` | literal |
| **AC6** | `block.flat = {52,34,10,20,75}`, `PEN_permille = 480` → `final` identical, `PEN = 0.480` | literal |

### Group B — Net TTK (F2)

| # | Assertion | How verified |
|---|---|---|
| **AC7** | `POW 24, armor 12, SPD 12` → `playerDamage 12`, `playerPeriodMs 834` | literal |
| **AC8** | same → `dealt(834) = 12`, `dealt(1500) = 22`, `dealt(1668) = 34`, `dealt(3000) = 56` | literal |
| **AC9** | `tank @ B10` (net output −98946) → `killable = false`, `ttkMs = INFINITY` | literal |
| **AC10** | `glass @ B10` (POW 70 / SPD 50) → `netTTK = 8600 ms` (8.6 s) | literal |
| **AC11** | `killable = false` → `ttkMs` is the sentinel `INFINITY`, **not the bisection cap value** | boundary (E12) |
| **AC12** | bisection cap = `resolveTimeoutMs × TTK_SEARCH_CAP_PERMILLE / 1000` | structural |
| **AC13** | `dealt(T)` is non-decreasing (bisection legality) | invariant |

### Group C — The heal leg (F3)

| # | Assertion | How verified |
|---|---|---|
| **AC14** | `glass @ B10` → `netDpsMilli = 176666`, passes | literal |
| **AC15** | `tank @ B10` → `netDpsMilli = −98946`, fails | literal |
| **AC16** | `duel @ B15` (POW 36 / SPD 42, heal 100) → `netDpsMilli = 19636`, passes | literal |
| **AC17** | `netDpsMilli = 0` → **fails** (requires `> 0`) | boundary (E2) |

### Group D — The survival leg (F4)

| # | Assertion | How verified |
|---|---|---|
| **AC18** | `hybrid 44/34/9/58 @ B15`: `effArmor 5`, `DR 90`, `hitTaken 19`, corroded `hitTaken 20` | literal |
| **AC19** | same: `taken(40 s) = 15×19 + 15×20 = 585`, `maxHp = 580` → **fails** | literal |
| **AC20** | `guard`, `hitTaken 1` → `localHit = max(1, ceil(0.6)) = 1` | boundary (system 14 E1) |
| **AC21** | `dual` wall with `window < 20000 ms` → everything uncorroded (the segment degenerates naturally) | boundary (E9) |
| **AC21b** | `sustain` wall with `killable = false` → `survival`'s window falls back to `resolveTimeoutMs`, **not 0** | boundary (E11) |
| **AC22** | `takenUntil` is non-decreasing | invariant |

### Group E — Verdict aggregation (F5, R5)

| # | Assertion | How verified |
|---|---|---|
| **AC23** | `endurance` → `checks.length === 1`, `survival` only | literal (E1) |
| **AC24** | `sustain` / `dual` → `checks.length === 3` | literal |
| **AC25** | all three legs are **computed**, no short-circuit at the first failure | structural (F5) |
| **AC26** | `passed === checks.every(c => c.passed)` | invariant |
| **AC27** | every `check` carries all four fields `actual` / `threshold` / `unit` / `leg` | structural (R5) |

### Group F — Pure-function constraints (R7, R8)

| # | Assertion | How verified |
|---|---|---|
| **AC28** | this system calls no `Math.random` | `grep` |
| **AC29** | this system calls no `Date.now` / `performance.now` | `grep` |
| **AC30** | this system does not write `GameState`; inputs are read-only | `grep` + review |
| **AC31** | this system contains no `consecutiveBossLosses` and no loss counter of any kind | `grep` |
| **AC32** | two calls with the same `(build, bossDef)` return deeply equal `BossOutcome`s | determinism test |

### Group G — Error/failure separation (E7, E8)

| # | Assertion | How verified |
|---|---|---|
| **AC33** | an inconsistent loadout **throws `BuildError`** and does not return a `BossOutcome` | literal |
| **AC34** | `submittedBuild = null` → not called (rejected at the type layer) | type (E5) |
| **AC35** | an illegal `stance` → throws `invalid-stance`, does not default to `guard` | literal (E8) |

### Explicitly not acceptance-tested

| Not done | Reason |
|---|---|
| whether the wall's numbers are balanced | belongs to system 4 |
| how the diagnosis screen is laid out | belongs to system 17 / 25 |
| how losses are counted | belongs to system 16 |
| how offline advances | belongs to system 18 |
| stance coverage | belongs to system 14's F3 |

> **AC19 is the most important criterion in this GDD.** It asserts that `hybrid` **fails** Boss 15, the opposite of system 4's table. If it "passes" after implementation, the implementer used system 4's F6 rather than this system's timeline (or changed an inherited constant). **This AC validates both the model choice and the handling of the documented contradiction.**

## Open Questions

| # | Question | Blocks | Answerable when |
|---|---|---|---|
| **OQ1** | **Is the `hybrid` row in system 4's 161-point build table an arithmetic error?** By F6's own formula it gives `585 / 580`, a fail, yet the table says pass. If the table is wrong it must be corrected; if the table is right, F6 has an unstated assumption (e.g. `RES` was supposed to participate). **Until this is clarified, system 4's "three-wall exclusivity" evidence has a known arithmetic gap.** | system 4's evidence chain | at system 4's re-review (**high priority**) |
| **OQ2** | **Does system 4's F6 three-wall sweep (11,329 builds) count the companion?** System 14's X3/OQ1 already raises the same question: `COMPANION_DAMAGE = 10` raises player DPS by 74%. This system uses the timeline model, but **the sweep's conclusion was derived on the old model**. Does it need re-running under the new one? | Pillar 4 condition 2's evidence | at system 4's re-review (**high priority**) |
| **OQ3** | **A stance changes the verdict in only 20% / 2% / 7% of builds (B10 only 2%).** That makes "a different best stance per boss" numerically very weak. Is this system's evidence too honest, or was system 4's B10 survival leg never binding in the first place (system 14 already recorded B10's clear defect: `glass` passes with no stance at all)? | Pillar 5's stance judgement surface | Stage A |
| **OQ4** | **Is `TTK_SEARCH_CAP_PERMILLE = 2000` enough?** If a legitimate build's net TTK exceeds twice the timeout it is reported as `INFINITY` (unkillable) when it is merely slow. The slowest legitimate build needs measuring. | E12's correctness | Stage A |
| **OQ5** | ~~Who catches `BuildError`?~~ **✅ Ruled 2026-12-25 (C-9): `BuildError` is caught by `src/main.ts`'s startup path, not 18.** On the offline path `resolveBoss` is only called inside 10's `advanceOneSecond`; 18 validates the build **before** the absence loop and throws `BuildError` immediately if invalid (same category as its corrupt-save handling: invalid input, not an absence outcome — see 18's E series). `main.ts`'s startup path catches it and hands the message to 25 to show "the build in the save contradicts itself, please resubmit". The online submit path is caught by the same `main.ts` submit handler. **16 and 21 do not catch it** — what they receive is always an already-judged or already-named result. **No seventh `stopReason`** — that would conflict with 21's AC19 and E2, and 18 already argues a corrupt save should not be an absence outcome. | error-handling consistency | ✅ closed |
| **OQ6** | **Should the `points` legality check live here?** R3 says this system is the only pure function that sees both `block` and `points`, but system 12's OQ4 points out the conservation law spans two slices and the real checkpoint belongs in the envelope's `parse`. This system's check is a **runtime backstop**, not the authority. Who owns the authority? | system 12's OQ4 | when the envelope is designed |

**Three things that are not open questions**:

- **Judging walls with system 6's timeline model** — user ruling 2026-12-07.
- **Per-leg `actual` / `threshold`** — user ruling 2026-12-07.
- **Recording stance decisiveness at 20%/2%/7% as an OQ rather than repairing it** — user ruling 2026-12-07.
