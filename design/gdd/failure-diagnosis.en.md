# Failure Diagnosis

> **Status**: In Review
> **Author**: user + Claude (design-system)
> **Last Updated**: 2026-12-11
> **Last Verified**: 2026-12-11
> **Implements Pillar**: Pillar 5 (Bosses are exams; they test your build) — primary; Pillar 4 (your build is the answer; every choice costs something) — secondary; Pillar 2 (the road walks itself) — the offline path must produce axes with no screen
>
> **Design Review 2026-12-11**: MAJOR REVISION NEEDED (full review, 5 specialists + creative-director). The leg-readout layer (R5/R6, units, no short-circuit) and the R10 cross-check intent are sound and kept. This revision fixes: the `hybrid` literal was a tuple misread (VIT 16, not 9 — `hybrid` PASSES Boss 15 at 540/580, so the "585/580 contradiction" is retired); `ttk` now subtracts boss healing; the heal leg uses the raw companion per system 15 F3 while `ttk` uses the stance companion per 15 F2 (mirroring their asymmetry bit-for-bit); assembly is identity, not a point re-add; the output contract is defined in `## Types`; the scalar reports one axis's own gap with its unit; the note reports **individually-sufficient causes** with a co-fault count; R11 is split into R11a/R11b; the unproducible stance sentence is retired. **`kind='run'` is deferred (OQ4)** — no shipped caller exists and its formulas do not match system 6. **Upstream changes this review requires** (not absorbed here): system 15's truncated build literals and F2/F3 stance asymmetry, system 6's missing `CombatInput`/per-leg echo, system 8's comparison promise, and the withdrawal of the stance sentence from concept 183 / system 14 / system 21.

## Summary

This system translates a **boss failure** into a **readable shortfall**: it reads system 15's per-leg evidence (`BossOutcome.checks[]`) and outputs "which leg is short, by how much, and which mechanism is widening the gap". It **does not judge, recommend, hold history, use RNG, or read a clock**, so the offline path produces axes without needing a screen.

It exists for **Pillar 5**: the concept's success threshold 3 requires **≥60% of testers to state the failed axis unaided**. It **attributes only, never recommends**: it will say "penetration cut effective armour 12 to 7", never "swap that piece".

> **Quick reference** — Layer: `Feature` (topologically Core; design order after 15) · Priority: `MVP` · Key deps: `boss-build-check` (15), `combat-resolution` (6), `equipment-and-statblock` (8)

## Overview

This system translates one boss failure into a **readable shortfall**. It does not decide win/loss, rewrite any number, or evaluate another build — it reads the evidence system 15 already computed and breaks "how short" down to the layer the player can act on.

It does three things:

1. **One interface, one set of legs.** Boss walls produce `BossOutcome.checks[]` (per-leg `actual / threshold / unit`). This system normalises it into `Diagnosis`, so system 21's return panel needs only one scalar.

2. **Mechanism attribution, without re-judging.** `checks[]` gives each leg's actual value, not "why". To say "penetration pierced your defence" without deciding for the player, this system re-derives each leg with the **same pure functions** from systems 5 / 6 / 14, then **cross-checks** the re-derived value against 15's `checks[].actual`. On any mismatch it throws `DiagnosisMismatch` and **emits no diagnosis** — that means the evidence chain broke, and the fault is not the player's build. `passed` is always quoted from 15.

3. **Every leg is reported, never short-circuited.** Same principle as 15's "compute all three legs": reporting only the failed axis is **a lie of omission**. On a `dual` wall the `survival ✓` is the most useful character on the screen — it tells the player "you're surviving, stop stacking HP".

> **① Concept line 183's third example is retired, and not replaced.** "Minions overwhelmed your companion" is **unimplementable** in the MVP (single-enemy bosses, no-HP companion). The proposed replacement, "the stance you chose did not answer this wall", is also retired: every stance mechanism this system can attribute (`stanceIntercept` / `stancePeriod`) neutralises toward *worse*, so its contribution is always ≤ 0, while R7 reports only positive contributions — the sentence is **structurally unproducible**, and false on ~93–98% of builds. Concept 183, system 14, and system 21's identical promise must be withdrawn together (see X4).

> **② The penetration sentence is measurable, and more than decoration.** `duel 36/42/9/10/64` vs Boss 5: with `incomingPEN = 700`, `armor 10 → effArmor 3 → DR‰ 166→56 → hitTaken 26→29`, so `23 × 29 = 667 ≥ 640` fails; **the same build without penetration, `23 × 26 = 598 < 640`, passes**. Penetration **flips the verdict** here.

> **③ This system does not recommend, only attributes.** "Swap VIT for HP and you'd pass" is **counterfactual simulation**, i.e. an automatic optimiser — explicitly forbidden by the anti-pillar. This system answers "how much DR did your VIT contribute, how much did penetration take away", never "would swapping it pass". **R11b's read-only diff of two submitted snapshots is not counterfactual**: it compares facts that already happened, without re-running the judgement.

**It is the measuring instrument for that success threshold.** Concept line 623: **"≥60% of testers can state the failed axis unaided"**. Without this system, that threshold is unmeasurable.

## Player Fantasy

**One-line fantasy**: **"It didn't comfort me — it gave me the readings."**

**Player moment**: Boss 15, fifth failure. The party stops; the world freezes completely — art bible state 4, the game's only zero-motion state. Three reading lines, one failed and two passed:

```
✕ survival   525 taken / 520 limit      short 5 (damage)
             penetration 400‰: 17 per hit (15 without it), 18 after corrosion
             1 more mechanism alone would also pass this leg
✓ heal       net 11.7 / s (needs > 0)
✓ ttk        19,500 ms / 40,000 ms limit
```

The player reads `525 / 520`, not "so close". They see that penetration and corrosion **each** would let them pass — next time they know whether to add HP or armour.

**Why the headline is "instruments are not angry", not "I know what to change"**: the latter is this system's *result*, not its *duty*. Pillar 5 says "**if you can't beat it, this answer is wrong — not that the party fought badly**"; for that to hold, failure must be **attributable**, not **comfortable**. Art bible §2.3 state 4 writes the same thing as an art rule: "**the diagnosis screen is a measuring instrument — instruments are not angry.**"

**Four requirements this fantasy places on the design**:

| Requirement | Where it lands |
|---|---|
| The screen must **read like an instrument**: monospaced digits, row-aligned, no full-screen red, no shake, no sound over text | Visual/Audio (art bible §2.3 state 4, §4.6 colour-blind table) |
| **Passing legs are shown too**, not just failures | Core Rules R6, UI Requirements #1 |
| Must carry **units and absolute values**, not adjectives | Core Rules R5, UI Requirements #2–3 |
| Mechanism attribution must reach a **concrete stat** (how much DR penetration took) | Core Rules R3–R4 (re-derive + cross-check) |

**What this fantasy does not promise**:

1. **Not "change this and you'll definitely pass".** It does not say which item to swap.
2. **No comfort.** No "so close!" Instruments do not pat backs.
3. **Not read in one breath.** A `dual` wall will show several legs at once — the player reads them. **Giving one line for readability would be a lie.**

> **An honest limitation.** Stance changes the verdict on only **20% / 2% / 7%** of builds (system 15 OQ3, ⚠ measured under the old `COMPANION_DAMAGE = 3`, not re-run). So the screen usually **will not** say "change stance" — and that is good: it stops the player wasting time on a useless knob. This system therefore **emits no stance note** (see R4 and X4).

## Types

**The public types this system exports. Implementations must not invent fields.** System 18 requires a public `Leg`; system 21 requires `DiagnosisScalar`.

```ts
export type Leg = 'survival' | 'ttk' | 'heal';
export type Mechanism =
  | 'enemyPen' | 'corrosion' | 'stanceIntercept' | 'stancePeriod'
  | 'bossHeal' | 'companion';
export type Unit = 'damage' | 'ms' | 'milli‰/s';

/** On-the-wire representation of INFINITY. Not JS `Infinity`: it fails JSON
 *  (becomes null) and `Infinity - Infinity` is NaN, not 0. */
export type Measure = number | 'INFINITY';

/** The machine-readable note payload. The UI reads it; it never recomputes. */
export type NoteDetail =
  | { mechanism: 'enemyPen'; incomingPEN: number; effArmorBefore: number; effArmorAfter: number; drBefore: number; drAfter: number; hitBefore: number; hitAfter: number }
  | { mechanism: 'corrosion'; onsetMs: number; hitBefore: number; hitAfter: number; hitsAfterOnset: number }
  | { mechanism: 'stanceIntercept'; interceptPermille: number; localHitBefore: number; localHitAfter: number }
  | { mechanism: 'stancePeriod'; periodBefore: number; periodAfter: number }
  | { mechanism: 'bossHeal'; healPerSec: number; netDpsBefore: number; netDpsAfter: number }
  | { mechanism: 'companion'; companionDamageBefore: number; companionDamageAfter: number };

export interface DiagnosisNote {
  mechanism: Mechanism;
  contribution: Measure;
  detail: NoteDetail;
  /** N other mechanisms would also each pass this leg on their own. 0 = sole sufficient cause. */
  coFaultCount: number;
}

export interface LegDiagnosis {
  leg: Leg;
  passed: boolean;
  actual: Measure;
  threshold: Measure;
  unit: Unit;
  note: DiagnosisNote | null;
}

export interface Diagnosis {
  kind: 'boss';
  legs: LegDiagnosis[];
}

export interface DiagnosisScalar {
  kind: 'boss';
  axes: Leg[];          // failed legs, in legsFor(axis) order
  axis: Leg | null;     // primary axis = axes[0]
  gap: Measure;         // the primary axis's own gap (not a cross-unit maximum)
  unit: Unit;
}

export interface DiagnosisTuning {
  readonly noteCountPerLeg: 1;
  readonly attributionTolerance: 0;
  readonly effectivePenInWall: false;
  readonly ttkSearchCapPermille: number;   // must equal system 15's value (2000)
  readonly corrosionOnsetSec: number;      // 20, must equal systems 4/6
}

export interface BossDiagnosisInput {
  kind: 'boss';
  build: SubmittedBuild;   // system 15's three blocks: block + points + stance
  bossDef: BossDef;
  outcome: BossOutcome;    // already judged elsewhere, passed in as-is
  tuning: DiagnosisTuning;
}
export type DiagnosisInput = BossDiagnosisInput;   // boss only for now (OQ4)

export function diagnose(input: DiagnosisInput): Diagnosis | null;    // pass → null (E1)
export function toScalar(d: Diagnosis | null): DiagnosisScalar | null;
export function legGap(d: Diagnosis, leg: Leg): Measure;              // signed shortfall
/** Public pure function for tests and UI: re-derive a leg with one mechanism neutralised. */
export function rederiveLeg(input: DiagnosisInput, leg: Leg, neutralise?: Mechanism): { actual: Measure; threshold: Measure; passed: boolean };
export function legContribution(input: DiagnosisInput, leg: Leg, m: Mechanism): Measure;

/** Errors. BuildError belongs to system 15; this system does not own it. */
export class DiagnosisMismatch extends Error { leg: Leg; upstream: Measure; rederived: Measure; }
export class StanceError extends Error { code: 'invalid-stance'; stance: unknown; }
```

## Detailed Design

### Core Rules

**R1 — This system is a pure function: no clock, no RNG, no state, no `GameState` writes.**

```ts
diagnose(input: DiagnosisInput) -> Diagnosis | null
```

It does not read `Date.now`, roll randomness, or read a save field. **The offline path must be able to call it and get the axes.** The screen is a consumer, not the system.

**R2 — One boss entry point (`kind='run'` deferred, see OQ4).**

The input is `BossOutcome.checks[]`. `Diagnosis` is emitted per leg. **The full `kind='run'` diagnosis is out of scope this round**: system 18 calls `diagnose` only on boss defeats, and system 10 never pauses on a general-floor failure — **there is no production caller**, and its formulas cannot be aligned bit-for-bit with system 6. The `kind` field is retained for future extension, but the current contract accepts only `'boss'`.

**R3 — `passed` is always quoted, never recomputed.**

```ts
leg.passed = checks[i].passed       # passed through as-is
```

System 15 line 260: *"system 17 uses only `checks[]`, never recomputes"*. **If it recomputes, the diagnosis and the verdict diverge.** This system's re-derivation is only for **mechanism shares** (R4), and must match upstream bit-for-bit (R10) — an explicit qualification of 15's sentence: quote `passed`, re-derive `actual` only for self-check and attribution, never to rewrite `passed`.

> **This document earlier attributed that sentence to system 6 line 636.** System 6 line 636 is a row in a UI table that promises only `outcome`. **"Never recompute" comes only from system 15.** Corrected.

**R4 — Attribution re-derives, but only "mechanism shares", never the verdict.**

Mechanism shares are re-derived with the **same pure functions** upstream allows only **per-mechanism additive decomposition**. A mechanism's **share** is how much the leg's shortfall shrinks when that mechanism alone is neutralised and everything else is held fixed:

| Mechanism | Neutralised value | Applicable legs |
|---|---|---|
| `enemyPen` | `incomingPEN = 0` | `survival` |
| `corrosion` | `corrosionOnset = null` | `survival` (`dual`) |
| `stanceIntercept` | `interceptPermille = 0` | `survival` |
| `stancePeriod` | `enemyPeriodPermille = 1000` | `survival` |
| `bossHeal` | `healPerSec = 0` | `heal`, `ttk` |
| `companion` | `COMPANION_DAMAGE = 0` | `heal`, `ttk` |

**This is the line between "attribution" and "counterfactual".** Neutralising one mechanism and recomputing **the same leg** asks "how much is this mechanism contributing right now"; it does **not** produce another build, and never asks "would a different build pass". The anti-pillar (**NOT an automatic build optimiser**) constrains the latter.

> **Neither stance mechanism can ever be reported.** `interceptPermille→0` removes defence; `enemyPeriodPermille→1000` makes the enemy attack more often — neutralising either makes the leg *worse*, so `contribution(stance*)` is always ≤ 0, while R7 reports only positive contributions. The one stance mechanism that can hurt (disrupt's `enemyPenReduction`) is not consumed by system 15 yet (X1). **So this system says nothing about stance** (X4).

> **Why shares are not additive.** `hitTaken` is a `ceil` result; mechanisms are not independent. **When two mechanisms are present, shares cannot be summed directly** (it is not a linear system). So this system neutralises each mechanism separately and **never does "penetration 45 + corrosion 15 = 60"**.

**R5 — Every leg carries actual value, threshold, unit; the unit is a property of the leg, not a rendering decision.**

| `leg` | `actual` | `threshold` | `unit` | Pass test |
|---|---|---|---|---|
| `survival` | cumulative damage taken | `maxHp` | `damage` | `actual < threshold` |
| `ttk` | ms to kill (`INFINITY` = unkillable) | `resolveTimeoutSec × 1000` | `ms` | `actual ≤ threshold` |
| `heal` | `netDpsMilli` | `0` | `milli‰/s` | `actual > 0` |

**The unit must come from this system, not from the UI guessing.** System 15 R5 already writes `unit` into `checks[]`; this system passes through the same strings (`'damage'` / `'ms'` / `'milli‰/s'`). Display formatting (ratios→percent, ms→seconds) belongs to 25 / UX, but **the contract's units are these machine codes**.

> **`survival`'s `actual` is damage, not milliseconds.** System 4 F6 once called this quantity `takenMs`; the rename to `damageTaken` exists to prevent exactly this mistake.

**R6 — Every leg is computed and emitted, never short-circuited.**

`checks[]` is already complete (15 F5); this system **keeps it complete**, including **passing legs**.

> **Reporting only failed legs is a lie of omission.** On a `dual` wall, `survival ✓` tells the player "you're surviving, stop stacking HP". Erase it and they'll change a knob that isn't broken.

**R7 — Every **failed** leg: report the mechanism(s) that alone would pass it; if more than one, note the co-fault.**

```
failedLegs = legs.filter(!l.passed)
for l in failedLegs:
    sufficient = activeMechanisms(l).filter(m => rederiveLeg(l, neutralise=m).passed)
    if sufficient non-empty:
        note = sufficient.maxBy(contribution)        # single headline mechanism
        coFaultCount = sufficient.length - 1          # N more would also pass
    else:
        positive = activeMechanisms(l).filter(m => contribution(l,m) > 0)
        note = positive.isEmpty ? null : positive.maxBy(contribution)
        coFaultCount = 0
```

- **Only on `passed === false` legs**; passing legs have no note.
- **`NOTE_COUNT_PER_LEG = 1`** means **one headline mechanism**; `coFaultCount` is a text suffix on the same line ("N more alone would also pass this leg"), not an extra note object.
- **May be absent.** If no mechanism flips the leg and none has positive contribution (the player is simply **short on raw stats**), `note` is null and the leg reports only its readings — an honest result, not a failure.
- Mechanisms with **negative** contribution (helping) are **never reported**.

> **The old "occupying 45 of the 5-point gap" was wrong**: a 45-point share against a 5-point gap treats shares as a partition. They aren't. The correct reading is "remove penetration: 585→540, pass; remove corrosion: 585→570, pass" — **each alone** flips it. R7's new rule says exactly this.

**R8 — `kind='run'` deferred (out of scope this round, see OQ4).**

The original general-floor leg mapping (`retreat`/`timeout`/`win`/`permastunned`) is kept in §Deferred for reference, but **the current `diagnose` does not accept run input**. `permastunned` (system 6 E6's data error) therefore does not reach the player panel in the MVP; it should be rejected at system 4's load time.

**R9 — This system does not recommend, suggest, or compare builds.**

| Forbidden | Reason |
|---|---|
| Producing "swap X and you'd pass" | Counterfactual simulation = auto-optimiser (anti-pillar) |
| **Mutating** input `build` / `bossDef` / `outcome` | Caller objects are read-only; neutralisation works on **local copies** |
| Judging `passed` itself | R3 |
| Emitting legs on `BuildError` | That's an error, not a failure (system 15 E7) |

> **"Don't mutate inputs" and F2's neutralisation don't conflict**: neutralisation clones `bossDef`/`CombatInput` into local copies, and **not one byte of the caller's object changes**. R9 forbids mutating the caller's object, not forbids computing.

**`BuildError` and `DiagnosisMismatch` are thrown, never returned as an "empty diagnosis".** An empty diagnosis on screen means "you lost, no reason", which is worse than an error.

**R10 — Cross-check: every re-derived leg must equal upstream bit-for-bit, else throw `DiagnosisMismatch`.**

```
for each leg in checks:  rederive(leg).actual === check.actual
if any differs → throw DiagnosisMismatch { leg, upstream, rederived }
```

**This is the only way the system proves "I didn't lie".** If `block` is missing an allocation, or allocations are double-counted, `final` is wrong, and the re-derived leg won't match 15's `checks[].actual` — **a build defect that would not crash, only silently produce a wrong verdict**.

> **Stop on mismatch, do not bend to it.** Bending to upstream would build the mechanism note on a wrong `final`; overwriting upstream with the re-derived value is the recompute R3 forbids. Both are wrong, so **throw**.

**R11 — No history; read-only diff of submitted snapshots allowed.**

**R11a — No cross-attempt diagnosis history.** Each diagnosis sees **only this failure's** input. It **does not know** the previously submitted build, so it **cannot** say "you changed it, but the same leg is still short". That needs the envelope to store the previous diagnosis (OQ1).

**R11b — A read-only diff of two submitted snapshots is allowed.** This system may accept an optional `currentBuild` and do a **pure structural diff** against `build.block`, answering "what did you change". This is system 8's existing promise (it names 17 the **sole exception** to "never compare equipment"), and it is **not counterfactual**: it compares two already-existing values, re-runs no judgement, produces no alternative build. The diff **does not enter** `Diagnosis`'s per-leg readings; it is an optional side note only.

**R12 — Closed vocabulary, identical to system 4's axes.**

`leg ∈ {'survival', 'ttk', 'heal'}`, **exactly three values**, identical to system 4 R6's vocabulary and system 15 R5's `checks[]`.

**No fourth axis may be added.** System 4's silhouette principle (art bible principle 2) is "the boss's silhouette is the exam question"; a screen that names an axis the silhouette never expressed isn't extra information, it **fights the silhouette**.

> **Concept line 183's third example is not in this vocabulary and is unimplementable; its replacement is retired too.** "Minions overwhelmed your companion" needs minions that can die (the companion **has no HP, is never attacked, cannot die**); "the stance you chose did not answer this wall" needs a positive stance contribution (it is always ≤ 0, see R4). Neither can be produced by this system.

### States and Transitions

**This system has no state.** It is one call, one transformation, independent each time.

**The only "state" is the shape of `Diagnosis`**, determined directly by the input, with no transitions between them:

| Input | Result | Legs | Consumed by |
|---|---|---|---|
| `BossOutcome.passed = false` | `Diagnosis`, per leg | 1 (`endurance`) or 3 (`sustain`/`dual`) | 17 screen, 25 vue-panels, 21 scalar |
| `BossOutcome.passed = true` | **`null`** (E1) | 0 | — |
| upstream `BuildError` | **thrown** (owned by system 15) | — | error channel |
| cross-check mismatch | **throw `DiagnosisMismatch`** | — | error channel (degrade, see OQ6) |
| `kind='run'` | **deferred** (OQ4) | — | — |

**Invariants**: `legs.length === legsFor(axis)` (boss); `legs.every(l => l.actual ≠ undefined ∧ l.unit ≠ undefined)`; `notes ≤ failed leg count` (at most one `note` object per leg); `passed` matches upstream bit-for-bit (R10).

### Interactions with Other Systems

**Upstream (3, all with GDDs)**:

| System | Hard/soft | What this system reads | Bidirectional? |
|---|---|---|---|
| **15** boss-build-check | **Hard** | `BossOutcome.checks[]` (`leg/passed/actual/threshold/unit`) + `BossDef` | ✅ system 15 line 605 lists this system as downstream |
| **6** combat-resolution | **Hard** | `CombatOutcome.outcome` (to separate causes); `CombatInput` (for attribution, X2) | ⚠ system 6 line 536 promises only `outcome` + two totals — this system needs `CombatInput`. Recorded as **X2** |
| **8** equipment-and-statblock | **Hard** | `SubmittedBuild.block`; `compose()` semantics (`block` already includes points, see system 5 line 289); optional `currentBuild` (R11b) | ✅ system 8 lines 187/402 list this system as downstream |

**Upstream (borrowed pure functions, not data dependencies)**:

| System | Borrows | Why it is not a dependency |
|---|---|---|
| **5** attributes-and-derived-stats | F1 damage, F3 `effArmor`/`DR‰`/`hitTaken`, F4 `maxHp` | This system **composes no stats and changes no formula**, only calls them |
| **14** companion-and-stances | `stanceModifiers(stance)` → four multipliers | Held indirectly via 15's `SubmittedBuild.stance` |

**Downstream (no complete consumer yet)**:

| System | Hard/soft | Reads | Status |
|---|---|---|---|
| **18** offline-simulation | **Hard** | calls `diagnose()` with no screen, carries the scalar into `AbsenceOutcome.failedAxes` | ✅ GDD exists |
| **21** return-summary-panel | **Hard** | **scalar**: primary axis + gap + unit — **does not read the mechanism note** | ✅ GDD and `design/ux/return-summary.md` exist |
| **25** vue-panels | **Hard** | full `Diagnosis` (per leg + note + unit) | ✗ not designed |
| **30** audio-state-cues | **Soft** | the boolean "state 4 entered" | ✗ not designed |

**What this system requires of upstream (reverse obligations)**: 15's `unit` must exist and be correct; 15 must compute all legs, no short-circuit; 15 must throw `BuildError`, not disguise it as `passed:false`; 6's `CombatOutcome` totals must match the timeline; 8's `block` must already include points; 5's `hitTaken`/`effArmor` must have a single implementation.

**What this system requires of downstream**: 21 reads only the scalar (primary axis + gap + unit), not the note; 25 recomputes no leg value and renders `note.detail` only; 18 must call this system rather than judging the axis itself.

**This system explicitly does not**: decide win/loss (→ 15/6), compose stats (→ 5/8/12), alter wall numbers (→ 4), track loss streaks (→ 16), advance progression (→ 18), recommend equipment (→ anti-pillar), render (→ 25/30), hold cross-attempt history (R11a; R11b read-only diff allowed).

## Formulas

**All literals recomputed in Python (2026-12-11), integer-exact.**

### F1 — Boss leg derivation

The leg derivation formula is defined as:

```
# shared (integer arithmetic; floorDiv/ceilDiv below)
final       = build.block                                   # identity: block already includes points (15 F1)
playerPeriodMs = clamp(ceilDiv(10000, final.SPD), 200, 2000)          # system 5 F2
playerDamage   = max(1, final.POW − floorDiv(bossArmor × (1000 − clamp(PEN,0,900)), 1000))
                                                              # boss PEN = 0 (15 R4) → max(1, POW − bossArmor)
maxHp       = final.HP × 10                                 # system 5 F4
sm          = stanceModifiers(build.stance)                 # system 14 F1

# survival leg
effArmor    = max(0, floorDiv(final.VIT × (1000 − effectiveIncomingPEN), 1000))   # system 5 F3
DR          = min(750, floorDiv(1000 × effArmor, effArmor + 50))
hitTaken    = max(1, ceilDiv(bossDamage × (1000 − DR), 1000))                     # system 6 F3
localHit    = max(1, ceilDiv(hitTaken × (1000 − sm.interceptPermille), 1000))
enemyPeriod = max(1, ceilDiv(bossPeriodMs × sm.enemyPeriodPermille, 1000))
# dual only:
effArmorC   = floorDiv(effArmor, 2)
DRc         = min(750, floorDiv(1000 × effArmorC, effArmorC + 50))
hitTakenC   = max(1, ceilDiv(bossDamage × (1000 − DRc), 1000))
localHitC   = max(1, ceilDiv(hitTakenC × (1000 − sm.interceptPermille), 1000))

W           = window(axis)                                  # see table below
total       = floorDiv(W, enemyPeriod)
onsetMs     = (axis === 'dual' ? tuning.corrosionOnsetSec × 1000 : null)
pre         = onsetMs == null ? total : min(total, floorDiv(onsetMs, enemyPeriod))
post        = total − pre
survival.actual    = pre × localHit + (onsetMs == null ? 0 : post × localHitC)
survival.threshold = maxHp
survival.passed    = survival.actual < maxHp

# heal leg (boss only; RAW companion, per 15 F3)
playerDpsMilli    = floorDiv(playerDamage × 1000000, playerPeriodMs)
companionDpsMilli = floorDiv(COMPANION_DAMAGE × 1000000, COMPANION_PERIOD)   # no stance multiplier
netDpsMilli = playerDpsMilli + companionDpsMilli − healPerSec × 1000
heal.actual = netDpsMilli; threshold = 0; passed = netDpsMilli > 0

# ttk leg (stance companion, per 15 F2)
companionDmg = floorDiv(COMPANION_DAMAGE × sm.companionDamagePermille, 1000)
net(T)  = floorDiv(T, playerPeriodMs) × playerDamage
        + floorDiv(T, COMPANION_PERIOD) × companionDmg
        − floorDiv(healPerSec × T, 1000)                    # ← must subtract healing
cap     = floorDiv(resolveTimeoutMs × tuning.ttkSearchCapPermille, 1000)   # = 60,000 ms
ttk.actual = min{ T ∈ [0, cap] : net(T) ≥ bossHp }, else INFINITY
ttk.threshold = resolveTimeoutMs
ttk.passed = (ttk.actual === 'INFINITY') ? false : ttk.actual ≤ resolveTimeoutMs
```

**Integer convention**: every `/` in F1 is integer division; `floorDiv(a,b) = Math.floor(a/b)`, `ceilDiv(a,b) = Math.ceil(a/b)` (a,b ≥ 0). **No `Math.round`, no floating accumulation.**

**`Measure` arithmetic** (treating `'INFINITY'` as an extended integer domain):
```
sub(a,b) = a===INF ∧ b===INF ? 0 : a===INF ? INF : b===INF ? -INF : a − b
cmp(a,b) = a===INF ? (b===INF ? 0 : +1) : (b===INF ? -1 : a − b)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `final` | StatBlock | 1–200 per stat | system 5 F5 | identical to `block` (includes points) |
| `playerPeriodMs` | int | 200–2000 | calculated | player attack interval |
| `playerDamage` | int | ≥ 1 | calculated | per-hit damage (boss: PEN=0) |
| `maxHp` | int | ≥ 10 | calculated | max health |
| `sm.interceptPermille` | int | 0 / 400 | system 14 | companion block ratio |
| `sm.enemyPeriodPermille` | int | 1000 / 1600 | system 14 | enemy interval multiplier |
| `sm.companionDamagePermille` | int | 800 / 1000 / 2500 | system 14 | companion output multiplier (**ttk leg only**) |
| `effectiveIncomingPEN` | int | 0–900 | system 4 (if X1 resolves) | currently = `incomingPEN` (`EFFECTIVE_PEN_IN_WALL=false`) |
| `effArmor` / `effArmorC` | int | 0–200 | calculated | post-penetration / post-corrosion armour |
| `DR` / `DRc` | int | 0–750 | calculated | damage reduction permille |
| `hitTaken` / `hitTakenC` | int | ≥ 1 | system 6 F3 | per-hit damage taken / after corrosion |
| `localHit` / `localHitC` | int | ≥ 1 | calculated | with stance block |
| `enemyPeriod` | int | ≥ 200 | calculated | enemy interval with stance |
| `W` | int (ms) | see window table | calculated | judgement window |
| `total` / `pre` / `post` | int | ≥ 0 | calculated | total hits / pre-corrosion / post-corrosion |
| `hpTarget` | int | ≥ 0 | `bossDef.hp` | kill target (endurance = 0) |
| `netDpsMilli` | int | −999000 – 1016666 | calculated | net output (thousandths of damage/s) |
| `companionDmg` | int | 0–25 | calculated | per-hit companion damage (with stance) |
| `COMPANION_DAMAGE` | int | 10 | system 14 | companion damage per hit |
| `COMPANION_PERIOD` | int | 1500 | system 14 | companion attack interval |
| `healPerSec` | int | 0–120 | system 4 `BossDef` | boss healing per second |

**Window `W` (inherited from system 15 R6):**

| Wall | `survival`'s `W` |
|---|---|
| `endurance` | `resolveTimeoutSec × 1000` |
| `sustain` | `netTTKms`; if `killable = false`, falls back to `resolveTimeoutSec × 1000` |
| `dual` | `resolveTimeoutSec × 1000`, with corrosion |

**Example (`duel 36/42/9/10/64` vs Boss 5, `burst`):**

```
final = block: VIT 10, HP 64, SPD 42, POW 36
effArmor = floor(10 × 300/1000) = 3; DR = floor(3000/53) = 56
hitTaken = ceil(30 × 944/1000) = 29
W = 30,000; enemyPeriod 1300; total = 23
survival = 23 × 29 = 667 ≥ 640   ✗ (short 27)
PEN neutralised: effArmor 10 → DR 166 → hitTaken 26 → 23×26 = 598 < 640 ✅
```

**Example (`duel 36/42/9/10/64` vs Boss 10, `burst`):**

```
playerDamage = max(1, 36−12) = 24; playerPeriodMs = 239
heal: playerDps 100418 + companion 6666 − 120000 = −12916   ✗ heal (threshold 0)
ttk: companionDmg = floor(10×2500/1000) = 25; net rate = 24/239 + 25/1500 − 0.12 < 0
     → net(cap) < 1500 → ttk = INFINITY                     ✗ ttk
survival: hitTaken 12; W = 60,000 (killable=false) → 50 hits; 50 × 12 = 600 < 640 ✅
```

**Example (`hybrid 44/34/9/16/58` — 5-tuple, VIT 16 — vs Boss 15, `burst`):**

```
effArmor = floor(16 × 600/1000) = 9; DR = floor(9000/59) = 152
hitTaken = ceil(20 × 848/1000) = 17; corroded effArmor 4 → DR 74 → hitTakenC 19
W = 40,000; total 30; pre 15; post 15
survival = 15×17 + 15×19 = 540 < 580   ✅ passes
```

> **Read correctly, `hybrid` PASSES Boss 15 at 540/580, consistent with system 4's table.** The old text wrote `hybrid 44/34/9/58` (dropping the VIT dimension, reading VIT 9), which produced 585/580 failing — that is a tuple misread, not a system-4 arithmetic error, and not a usable example of a real failure. **Any citation of this build must list all five components.**

**Example (`hybrid 44/34/9/16/58` vs Boss 5, `burst`):**

```
effArmor = floor(16 × 300/1000) = 4; DR = floor(4000/54) = 74
hitTaken = ceil(30 × 926/1000) = 28; 23 × 28 = 644 ≥ 580   ✗ (short 64)
PEN neutralised: effArmor 16 → DR 242 → hitTaken 23 → 23×23 = 529 < 580 ✅
contribution(enemyPen) = (644−580) − (529−580) = 64 − (−51) = 115
```

**Example (dual-wall witness `30/50/8/21/52` — POW/SPD/RES/VIT/HP, 161 points — vs Boss 15, `burst`):**

```
playerPeriodMs = 200; playerDamage = max(1, 30−9) = 21
survival: effArmor 12 → DR 193 → hitTaken 17; corroded effArmor 6 → DR 107 → hitTakenC 18
          total 30 / pre 15 / post 15 → 15×17 + 15×18 = 525 ≥ 520   ✗ (short 5)
heal: 105000 + 6666 − 100000 = 11666 > 0           ✅
ttk: companionDmg 25; solving net(T) ≥ 400 → 19,500 ≤ 40,000 ms   ✅
```

**This leg is widened by penetration and corrosion at once** (F2 measures 45 / 15), and **each alone would let you pass** — the correct carrier for OQ3's "two mechanisms are both hurting you" lesson. The old version used `hybrid`, but `hybrid` passes this wall, so it cannot carry it.

### F2 — Mechanism shares (neutralised recomputation, measured on **gap**)

The mechanism contribution formula is defined as:

```
legGap(leg)          = direction-normalised shortfall, positive in the failure direction
legContribution(leg,m) = legGap(leg | m as submitted) − legGap(leg | m neutralised)
```

`legGap` (signed; > 0 means the leg is short by this much in the failing direction):
```
survival:  actual − threshold            (damage)
heal:      threshold − actual = −netDpsMilli   (milli‰/s)
ttk:       actual − threshold            (ms); INFINITY when unkillable
```

**Shares are measured on gap, not on `actual`.** The reason is sign: `survival`'s `actual` is **smaller-is-better**, `ttk`'s is **larger-is-worse**. Using the gap difference makes `contribution > 0` **uniformly mean "this mechanism widens the gap"** on every leg.

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `leg` | enum | `survival`/`ttk`/`heal` | this system | leg being attributed |
| `m` | enum | see R4 table | this system | mechanism being neutralised |
| `legGap` | Measure | −∞ – ∞ | F4 | signed shortfall of the leg |
| `contribution` | Measure | −2×10⁷ – 2×10⁷ | calculated | gap occupied by this mechanism |

**Output Range:** one signed value per `(leg, m)`; all `contribution`s on one leg **are not additive** (R4's argument).

**Example (dual witness `30/50/8/21/52` vs Boss 15, `survival`, recomputed in Python):**

```
as submitted (PEN 400, corrosion)   525   gap = +5
enemyPen neutralised (PEN 0)         480   gap = −40      → contribution(enemyPen) = 5 − (−40) = +45
corrosion neutralised                510   gap = −10      → contribution(corrosion) = 5 − (−10) = +15
```

**Each alone flips it** (post-neutralisation 480 < 520 and 510 < 520 both pass). R7 reports headline = `enemyPen` (45 > 15), `coFaultCount = 1`, and the screen says "1 more mechanism alone would also pass this leg".

> **A contribution larger than the gap itself is a correct reading.** The old text saw a 27-point gap and 69 points for penetration on `duel` vs Boss 5 — because other mechanisms counter-contribute. The headline choice is unaffected.

**Example (genuinely no note: `40/40/20/1/60` vs Boss 5, `burst`):**

```
VIT 1 → effArmor 0 → hitTaken 30; W 30,000 → 23 hits → 690 ≥ 600   ✗ (short 90)
every mechanism neutralised still gives 690 (VIT 1 has no armour, penetration does nothing) → positive = ∅ → note = null
```

The screen shows one line: **"short 90 taken"**, no note. That is honest: **no mechanism is hurting you, you are simply short on raw HP.** The player should add `HP` or `VIT`.

### F3 — Note selection

The note selection formula is defined as:

```
for l in failedLegs:
    sufficient = activeMechanisms(l).filter(m => rederiveLeg(l, m).passed)
    if sufficient non-empty:
        l.note = sufficient.maxBy(contribution); l.note.coFaultCount = sufficient.length − 1
    else:
        positive = activeMechanisms(l).filter(m => contribution(l,m) > 0)
        l.note = positive.isEmpty ? null : { maxBy: positive, coFaultCount: 0 }
```

**Invariants**: a note **never appears on a passing leg**; `note.contribution` is **always > 0**; at most one `note` object per leg (`NOTE_COUNT_PER_LEG = 1`), with co-fault expressed by `coFaultCount`. Ties are broken by the **fixed mechanism order** in R4 (deterministic).

### F4 — Scalar projection (for system 21)

The scalar projection formula is defined as:

```
scalar = {
  kind: 'boss',
  axes: failedLegs.map(l => l.leg),   # ordered by legsFor(axis)
  axis: axes[0] ?? null,              # primary axis = first failed leg
  gap:  axes.isEmpty ? 0 : legGap(axes[0]),   # the primary axis's own gap, not a cross-unit maximum
  unit: axes.isEmpty ? null : unitOf(axes[0])
}
```

> **The old `gap = max over failedLegs |actual − threshold|` was wrong**: it put `damage`, `ms`, and `milli‰/s` into one `max`, so it could "name one axis, print another axis's number". The correct form is **primary axis + its own gap + its unit** — the number always belongs to the axis named.

**Direction normalisation** (`legGap`, restated):

| Leg | Gap |
|---|---|
| `survival` | `actual − threshold` (damage) |
| `heal` | `threshold − actual = −netDpsMilli` (milli‰/s); at `netDpsMilli = 0` the gap is 0 but **still a loss** (15 E2, ties go to the wall) |
| `ttk` | `actual − threshold` (ms); `INFINITY` when unkillable |

**Example:** `duel` vs Boss 10 → `axes = ['heal','ttk']`, `axis = 'heal'`, `gap = 12916`, `unit = 'milli‰/s'`. `survival` is not in `axes` — the data form of "you're not failing to survive".

> **21 reads only `axes` / `axis` / `gap` / `unit`, not `notes`.** The return panel must be a **scalar**; per-leg mechanism notes are 25's table. When the gap is consumed it **must carry `unit`**.

### F5 — Cross-check

The cross-check formula is defined as:

```
for each leg in checks:
    if rederive(leg).actual !== check.actual:
        throw DiagnosisMismatch { leg, upstream: check.actual, rederived: rederive(leg).actual }
```

**Example:** if system 8's `block` is missing an allocation, `final.SPD` is too low → `playerPeriodMs` too high → `ttk.actual` mismatches upstream → throw `DiagnosisMismatch { leg: 'ttk', upstream: 12000, rederived: 13500 }`.

> **Integer equality, bit-for-bit, no float tolerance.** Every formula is integer arithmetic (system 4 F6's ruling), so "bit-for-bit" is achievable.

**Invariants:** the check completes **before any output is produced**; on throw no `Diagnosis` is returned (R9). The check covers boss legs only (run deferred, OQ4).

## Edge Cases

### E1 — A win produces no diagnosis
**If `BossOutcome.passed === true`**: return `null`, not an empty `Diagnosis`. Success has no "shortfall" to report (art bible state 4 is a **failure** state).

### E2 — Every mechanism is helping, and it still fails
**If every failed leg's `positive` set is empty**: `note = null`, report only `actual / threshold`. This is the **most common honest result** (`40/40/20/1/60` vs Boss 5, computed in F2).

### E3 — `INFINITY` legs in `gap` and `note`
**If `ttk.actual === INFINITY`**: `gap = INFINITY`. The `ttk` mechanism set is `{bossHeal, companion}`. If neutralising `bossHeal` makes it finite, `contribution = INFINITY` (`sub(INF, finite) = INF`) and it becomes the headline; otherwise `companion`. Either `INFINITY − INFINITY` is defined as 0 and excluded from `maxBy`.

### E4 — `permastunned` is a data error (run deferred)
**If `kind='run'` is restored later**: `outcome === 'permastunned'` returns `{kind:'config-error', legs:[]}`, with no legs and no entry into 21's scalar. System 6 E6 says it is a data error; **no build can fix it**. With run deferred today, this path is not called in the MVP; system 4's load time should reject any enemy row with `stunMs_base ≥ periodMs`.

### E5 — Zero-damage boundary
**If `playerDamage === 1` and `bossArmor` is very high**: `ttk` is still computable (`max(1, …)` guarantees ≥ 1 per hit), no divide-by-zero. **If `COMPANION_DAMAGE === 0`**: the `companion` mechanism is absent; `activeMechanisms` excludes it.

### E6 — Two legs fail at once; notes still at most one each
**If `heal` and `ttk` both fail** (e.g. `24/10/54/21/52` vs Boss 15: heal −68334, ttk INFINITY): the two legs **each** pick their own note (one `note` object per leg), not one per diagnosis.

### E7 — Cross-check off by 1 at a threshold boundary
**If re-derived differs from upstream by 1**: **still throw `DiagnosisMismatch`**, no tolerance. System 4 F6's ruling is "all integer arithmetic, boundaries pinned", so a difference of 1 is **two inconsistent implementations**.

### E8 — Judgement window is 0
**If `resolveTimeoutSec = 0`**: `W = 0`, `total = 0`, `survival.actual = 0`, the leg always passes. This is a data error (system 4's `BossDef` load time should reject it); this system **does not clamp** — clamping would hide the defect.

### E9 — Stance undefined
**If `build.stance` is not in `['guard','burst','disrupt']`**: throw `StanceError { code:'invalid-stance' }`. System 14 R1 and system 15 E8 each already block it; this system is the third gate. **Never default to `guard`.**

### E10 — Corrosion window shorter than `onset`
**If `W < onsetMs`**: `pre = total`, `post = 0`, and the `corrosion` mechanism is absent. General-floor band-2 short fights are the same (run deferred).

### E11 — Enemy hp ≤ 0 (run deferred)
In boss walls, `hp = 0` means `endurance` (unkillable), routed by `axis`, never through `ttk` (15 E1). General-floor `enemy.hp ≤ 0` is deferred with run.

### E12 — Same input called twice
**If the same `DiagnosisInput` is called twice**: return a **deep-equal** `Diagnosis`. No cache, no state, no clock.

### E13 — General-floor `retreat` where `ttk` also fails (run deferred)
Deferred with run; the rule is kept: `retreat` only says "you died first"; the `ttk` leg is still computed, and on a double failure both legs are reported.

### E14 — A mechanism flip turns the leg from fail to pass
**If neutralising a mechanism makes the leg's `gap < 0`**: common (`duel` vs Boss 5 without penetration is 598 < 640). It means **this one mechanism accounts for the whole gap**, and `contribution` can exceed the original gap. A correct reading, not an error: other mechanisms counter-contribute. The headline choice is unaffected.

## Dependencies

### Upstream

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **15** boss-build-check | **Hard** | `BossOutcome.checks[]` (`leg/passed/actual/threshold/unit`), `BossDef` | ✅ system 15 line 605 lists this system as downstream |
| **6** combat-resolution | **Hard** | `CombatOutcome.outcome` (separates causes); `CombatInput` (for attribution) | ⚠ system 6 line 536 promises only `outcome` + two totals. Recorded as **X2** |
| **8** equipment-and-statblock | **Hard** | `SubmittedBuild.block` (includes points); optional `currentBuild` | ✅ system 8 lines 187/402 list this system as downstream |
| **5** attributes-and-derived-stats | Borrowed (not a data dependency) | F1 / F3 / F4 pure functions | ✅ public pure functions |
| **14** companion-and-stances | Borrowed (via 15's `SubmittedBuild.stance`) | `stanceModifiers()` four multipliers | ⚠ system 14's `enemyPenReduction` not consumed by system 15. Recorded as **X1** |

### Downstream

| System | Hard/soft | Reads | This system's reverse obligation |
|---|---|---|---|
| **18** offline-simulation | **Hard** | calls `diagnose()` with no screen | `Diagnosis` must be serialisable, no DOM dependency |
| **21** return-summary-panel | **Hard** | only `axes` / `axis` / `gap` / `unit` (F4) | stable scalar shape, with unit |
| **25** vue-panels | **Hard** | full `Diagnosis` | legs ordered, note carries `detail` payload |
| **30** audio-state-cues | **Soft** | the boolean "state 4 entered" | no per-leg audio trigger |

### Obligations this system places on upstream

| Obligation | If unmet |
|---|---|
| 15: `checks[].unit` exists and is correct | this system cannot emit units |
| 15: all legs, no short-circuit | R6 fails |
| 15: `BuildError` thrown, not disguised as `passed:false` | a save defect is diagnosed as a failure |
| 6: `CombatOutcome` totals match the timeline | `ttk` attribution is built on a wrong total; R10 throws |
| 8: `block` already includes points | R10 throws `DiagnosisMismatch` (**as it should**) |
| 14: single `stanceModifiers` implementation | two implementations → two attributions → diagnosis and verdict diverge |

### This system explicitly does not

Decide win/loss (→ 15/6), compose stats (→ 5/8/12), alter wall numbers (→ 4), track loss streaks (→ 16), advance progression (→ 18), recommend equipment or stance (→ anti-pillar), render (→ 25/30), hold cross-attempt history (R11a; R11b read-only diff allowed).

## Tuning Knobs

**This system owns almost no knobs — that is its nature as a "measuring instrument".** Everything that affects numbers lives upstream; the only thing this system can tune is **how attribution is presented**, and none of it changes any verdict.

| Knob | Current | Source | Safe range | Effect of change |
|---|---|---|---|---|
| `NOTE_COUNT_PER_LEG` | **1** | constant | **must be 1** | one headline mechanism per leg; co-fault is a one-line text suffix (`coFaultCount`), not an extra note object |
| `ATTRIBUTION_TOLERANCE` | **0** | constant | **must be 0** | a tolerance > 0 would pass two inconsistent implementations, voiding R10 |
| `EFFECTIVE_PEN_IN_WALL` | **false** | constant (pending ruling, see X1) | `false` / `true` | if `true`, this system reduces penetration per system 14 R3, **inconsistent with system 15's current implementation**; every disrupt attempt at a PEN wall would throw `DiagnosisMismatch` |

**Why `NOTE_COUNT_PER_LEG` and `ATTRIBUTION_TOLERANCE` are hard constants, not "tunable parameters"**: they are **this system's definition**, not balance values.

**Knobs owned elsewhere (pointed to, not copied)**: `POINT_VALUE`, `STANCE_DEFS`, `COMPANION_DAMAGE`, `COMPANION_PERIOD` (systems 12/14); `ARMOR_K`, `ARMOR_CAP`, `HP_PER_POINT`, `PEN_CAP` (system 5); `incomingPEN`, `healPerSec`, `resolveTimeoutSec`, `axis` (system 4); `TTK_SEARCH_CAP_PERMILLE` (system 15, must equal `tuning.ttkSearchCapPermille`); `CORROSION_ONSET_SEC` (systems 4/6, must equal `tuning.corrosionOnsetSec`).

> **`EFFECTIVE_PEN_IN_WALL` is the only knob in this GDD that is "waiting on someone else to fix".** Until then it must stay `false` (following 15's status quo), or R10 will throw every day. See X1.

## Visual/Audio Requirements

**This system renders nothing** — it is a pure function. But it is the data source for art bible **state 4**, so this section lists **constraints for 25**.

**Art bible principle 2**: every axis on screen must already have been expressed by the silhouette — this system emits exactly three values, **no fourth axis** (R12).

**Art bible §2.3 state 4**: the world is fully static, with a **non-colour marker in front**. Therefore:

| Visual requirement | Source |
|---|---|
| One row per axis, readings and thresholds **monospaced, right-aligned** | §2.3 state 4 "reads like an instrument" |
| Failure marker **`✕`**, pass marker **`✓`**, both present (not only failures marked) | §4.6 colour-blind table (`✕`/`✓` + grouping) |
| Marker is **leading** (`✕ survival …`), not trailing | §2.3 state 4 |
| **Group failed and passing legs** (`failed` group first, `passed` after), not a bare sort | §4.6 "failed axes always sit in the failed group" |
| Mechanism note in **one size smaller body colour** (≥14px), not accent colour | §4.2 colour-palette split, §7.1 type sizes |
| **Forbidden**: full-screen red, shake, scan lines, breathing, particles, per-leg reveal | §1 "three rejected things" + §2.1 |

**Audio**: state 4 is a zero-motion state. System 30 gives **one state cue** meaning "entered the diagnosis screen with a failed axis"; art bible §4.6 calls for a **non-visual receipt** for "boss failure axis", so whether that cue also encodes *which* axis is `audio-director`'s call. **No per-leg impact sounds.**

> **A constraint for art.** A mechanism note should fit ≤ 1 line at a 1280px basis; on a 380px phone it may wrap to 2 lines, with a hanging indent preserving the leg-note association. **If a note runs long, shorten the copy — it is not that `argmax` chose wrong.**

## Game Feel

**`Gameplay` requires this section, but here its content is "anti-game-feel".**

**The only perceptible timing property**: `diagnose()` must finish within **one frame (16 ms)**. Worst case roughly: 3 legs × 6 mechanisms × one bisection (~21 `net()` evaluations) ≈ **1,500–2,500 integer operations** — far below a frame budget. The real algorithmic risk is not the count but the **solver cap** (F1's `cap` and `TTK_SEARCH_CAP_PERMILLE` must exist, or the bisection never terminates when healing exceeds output).

**Three "feels" to avoid**: delayed appearance (readings must appear with the screen), number-rolling/count-up animation, per-leg reveal (which turns "read three lines at once" into a ritual).

> **Zero motion means zero motion.** State 4 is this game's only state that stops **functional** motion too. So this system provides no "lighting up in sequence".

## UI Requirements

| Consumer | Reads | Shows |
|---|---|---|
| **25** vue-panels | full `Diagnosis` | per-leg readings + note (reads `note.detail`, never recomputes) |
| **21** return-summary-panel | `axes` / `axis` / `gap` / `unit` | **one scalar**: primary axis + its own gap + unit |
| **30** audio-state-cues | "state 4 entered" | one state cue (§4.6 receipt) |

**Must do**:

1. **Show both failed and passing legs** (grouped, failed group first), never hide passing legs.
2. **Show `actual` and `threshold` together**, not just the difference.
3. **Show units**; the three legs have different units (`damage` / `ms` / `milli‰/s`). Display formatting (ratio→percent, ms→seconds) is UX's, but dimensionality must not be lost.
4. **Show `INFINITY` as "unkillable"**, not a large number.
5. **Use player-facing labels** (Defence / Output / Sustain), **not the enum tokens** `survival/ttk/heal`. The label map belongs to 25 and must match `return-summary.md`.

**Forbidden**:

1. **Must not suggest "change this"**.
2. **Must not show only one leg** (short-circuit display).
3. **Must not render `BuildError` / `DiagnosisMismatch` as a defeat** (degrade, see OQ6).
4. **Must not show the raw `consecutiveBossLosses` number** (that is system 16).

> **The note is description, not advice.** "Penetration 400‰ cut effective armour 12 to 7" is description; "swap in a piece with penetration resistance" is advice — this system never produces the latter.

> **📌 UX Flag — failure-diagnosis**: This system drives art bible state 4. Before writing epics, produce/confirm a UX spec for the diagnosis screen: leg labels, per-mechanism note templates, display formatters (percent, seconds), the error/degrade states, the exit action (one button / Esc), and the accessibility floor (14px minimum, 200% zoom, DOM order = visual order, `aria-label` on `✕`/`✓`). Stories touching this UI cite `design/ux/[screen].md`, not this GDD directly.

## Cross-References

### Changes this design proposes to existing docs

| # | Doc | Change | Status |
|---|---|---|---|
| **X1** | `companion-and-stances.md` R3 **and** `boss-build-check.md` F4 | Disrupt's `enemyPenReduction = 900` is not consumed by the wall's judgement. System 15 must rule: consume it, or make 14's R3 stop claiming it affects the wall | ❌ **not landed** |
| **X2** | `combat-resolution.md` line 536 downstream promise | System 6 promises only `outcome` + `damageDealt`/`damageTaken`; attribution also needs **`CombatInput` to be reconstructable**. One sentence to add | ❌ **not landed** |
| **X3** | `boss-build-check.md` lines 54 / 466 | **The `hybrid` build is written as the 4-tuple `44/34/9/58`, dropping VIT** (should be `44/34/9/16/58`). Its X1/OQ1 then treat "585/580" as a system-4 arithmetic error — actually a tuple misread; `hybrid` passes Boss 15 at 540/580. System 15 must fix the literal and withdraw OQ1/X1 | ❌ **not landed** |
| **X4** | `game-concept.md` line 183, `companion-and-stances.md`, `return-summary-panel.md` | The third example "minions overwhelmed your companion" is **unimplementable**; the proposed replacement "the stance you chose did not answer this wall" is **structurally unproducible** (stance contribution is always ≤ 0). Both retired; all three promises withdrawn together | ❌ **not landed** |
| **X5** | `combat-resolution.md` AC24 / AC25 | `COMPANION_DAMAGE 3 → 10` invalidates these ACs (found while recomputing here) | ❌ **not landed** |
| **X6** | `combat-resolution.md` R3 | `CombatOutcome` has no `hits` field (it is `playerHits`/`companionHits`/`enemyHits`); this system's early citation was wrong, now corrected | ✅ fixed here |
| **X7** | `boss-build-check.md` F2 / F3 | **15 is internally inconsistent**: F2 (`netTTK`) applies the stance to the companion, F3 (`healLeg`) does not. This system must **mirror that asymmetry per leg** to pass R10. Root fix needs 15 to rule, or 14 to stop feeding stance into the heal leg | ❌ **not landed** |
| **X8** | `equipment-and-statblock.md` lines 187/402/511/524 | System 8 promises 17 compares `submittedBuild` and `currentBuild` — R11b now allows it (read-only diff). System 8 should confirm the wording matches | ⚠ partial |
| **X9** | `systems-index.md` lines 61 / 301 | 17's Status changed to `In Review` (this review's outcome) | ✅ **landed** 2026-12-11 |

### Values this system cites from other docs

| Doc | Section / line | Cited content |
|---|---|---|
| `boss-build-check.md` | R5 / F5 | `checks[]` shape and three-leg set ← R2 / R3 / R5 |
| `boss-build-check.md` | R6 / F4 | `survival` window by `axis` ← F1 |
| `boss-build-check.md` | 605 | 15 lists 17 as downstream ← Dependencies |
| `boss-build-check.md` | 260 | "17 uses only `checks[]`, never recomputes" ← R3 |
| `boss-build-check.md` | 433–434 | wall `survival` uses only intercept and period ← X1 |
| `combat-resolution.md` | R3 / R5 | `CombatOutcome` four values ← R8 (run deferred) |
| `combat-resolution.md` | 536 | 6 lists 17 as downstream (only two totals) ← X2 |
| `combat-resolution.md` | E6 | `permastunned` is a data error ← E4 |
| `attributes-and-derived-stats.md` | F1 / F3 / F4 | `playerDamage`, `effArmor`/`DR‰`/`hitTaken`, `maxHp` ← F1 |
| `attributes-and-derived-stats.md` | 289 | `Σflat` already folds in points ← R10 / F1 |
| `attribute-points-and-respec.md` | `POINT_VALUE = 1` | point value (diagnostic display only; already folded into `block.flat`) ← F1 |
| `companion-and-stances.md` | R2 / R3 / F1 | `STANCE_DEFS`, `enemyPenReduction` ← F1 / X1 |
| `equipment-and-statblock.md` | 105 / 107 | `submittedBuild` freeze semantics ← R2 / R11b |
| `floor-and-boss-definitions.md` | R6 / R7 | `axis` ↔ `checks[]` mapping ← R12 / F1 |
| `floor-and-boss-definitions.md` | 390–395 | 161-point build table (5-tuple, `hybrid` = 44/34/9/16/58) ← F1 / X3 |
| `game-concept.md` | 183 | the three example sentences (third retired) ← X4 |
| `game-concept.md` | 588 | return panel must give a scalar ← F4 |
| `game-concept.md` | 623 | success threshold 3 ← Overview |
| `design/art/art-bible.md` | §2.3 state 4 | "the diagnosis screen is a measuring instrument — instruments are not angry" ← Visual/Audio |
| `design/art/art-bible.md` | §1 principle 2 | silhouette = question; no axis it did not express ← R12 |
| `design/art/art-bible.md` | §4.6 | `✕`/`✓` + grouping; failure axis needs a sound receipt ← Visual/Audio / UI |
| `design/ux/return-summary.md` | scalar line | the return panel's scalar wording ← F4 / 21 |

### Four clarifications that must be explicit

**① This system does not judge, only reads.** `passed` is quoted from upstream (R3); re-derivation is only for mechanism shares and self-check, and must match upstream bit-for-bit (R10).

**② The line between "attribution" and "counterfactual"**: neutralising **one mechanism inside one leg** and recomputing that leg is attribution; swapping the **build** and recomputing win/loss is counterfactual (forbidden by the anti-pillar). R11b's read-only diff compares two **already-existing** builds and is not counterfactual.

**③ Mechanism shares are not additive.** `hitTaken` is a `ceil` result; mechanisms are non-linear. This system reports one headline mechanism per leg (+ a co-fault count) and never sums.

**④ This system holds no cross-attempt history.** It does not know the previously submitted build, so it cannot say "you changed it but the same leg is still short". That needs the envelope to store the previous diagnosis (OQ1). R11b only compares two current in-memory snapshots; it gives no cross-attempt memory.

## Acceptance Criteria

Every AC is independently verifiable: given input, assert output. **All literals recomputed in Python (2026-12-11).**

### Group A — purity and contract (R1, R3, R9)

| # | Assertion | Verification |
|---|---|---|
| **AC1** | `Math.random` appears 0 times under `src/**/failure-diagnosis/**` | `grep -R 'Math\.random'` |
| **AC2** | Same, for `Date.now` / `performance.now` / `new Date(` | `grep` |
| **AC3** | Same `DiagnosisInput` called twice returns a deep-equal `Diagnosis`, and the input object is unmutated | purity + `toEqual` |
| **AC4** | The diagnosis module **does not import** `resolveBoss`; during `diagnose` a `resolveBoss` stub records zero calls | import graph + stub |
| **AC5** | `diagnosis.legs[i].passed === outcome.checks[i].passed` (bit-for-bit) | compare |
| **AC6** | Source contains no read or write of `consecutiveBossLosses` | `grep` |

### Group B — Boss 5 (F1)

| # | Assertion | Verification |
|---|---|---|
| **AC7** | `duel 36/42/9/10/64` (`burst`) vs Boss 5 → `survival.actual === 667` | literal |
| **AC8** | Same → `survival.threshold === 640`, `passed === false` | literal |
| **AC9** | Same, via `rederiveLeg(input,'survival','enemyPen')` → `actual === 598`, `passed === true` | public pure function |
| **AC10** | Same → `diagnosis.legs.length === 1` | count |
| **AC11** | Boss 5's diagnosis contains no `ttk` or `heal` leg | set |

### Group C — Boss 10 (F1)

| # | Assertion | Verification |
|---|---|---|
| **AC12** | `duel 36/42/9/10/64` (`burst`) vs Boss 10 → `heal.actual === -12916` | literal (heal leg uses raw companion, matching 15 F3) |
| **AC13** | Same → `ttk.actual === 'INFINITY'` | sentinel |
| **AC14** | Same → `survival.actual === 600`, `passed === true` | literal |
| **AC15** | Same → `axes === ['heal','ttk']` (`survival` absent) | literal (`legsFor` order) |

### Group D — Boss 15 / dual-wall mechanism shares (F1, F2)

| # | Assertion | Verification |
|---|---|---|
| **AC16** | `hybrid 44/34/9/16/58` (`burst`) vs Boss 15 → `survival.actual === 540`, `threshold === 580`, `passed === true` → `diagnose` returns `null` | literal (5-tuple; the old 585/580 was a tuple misread) |
| **AC17** | witness `30/50/8/21/52` (`burst`) vs Boss 15 → `survival.actual === 525`, `threshold === 520`, `passed === false` | literal |
| **AC18** | Same, `rederiveLeg(...,'enemyPen')` → `actual === 480`; `rederiveLeg(...,'corrosion')` → `actual === 510` | public pure function |
| **AC19** | Same → `legContribution('enemyPen') === 45`, `legContribution('corrosion') === 15` | literal |
| **AC20** | Same → note headline is `enemyPen` (45 > 15), `coFaultCount === 1`; `detail` has `effArmorBefore === 12`, `effArmorAfter === 21`, `drBefore === 193`, `drAfter === 295`, `hitBefore === 17`, `hitAfter === 15` | literal (read `note.detail`) |
| **AC21** | `duel` (`burst`) vs Boss 5 → `legContribution('stanceIntercept') === 0` | literal (contribution relative to the **submitted input**) |
| **AC21b** | Same build submitting `guard`, calling `legContribution` directly → `legContribution('stanceIntercept') === -253` (−226 − 27) | public pure function (not via `diagnose`, since guard makes Boss 5 pass) |

### Group E — note selection (F3)

| # | Assertion | Verification |
|---|---|---|
| **AC22** | `40/40/20/1/60` (`burst`) vs Boss 5 → `survival.actual === 690`, `note === null` (no mechanism hurting) | literal |
| **AC23** | Notes never appear on passing legs: `legs.filter(l => l.passed).every(l => l.note === null)` | invariant |
| **AC24** | Every `note.contribution` is always > 0 | invariant |
| **AC25** | At most one `note` object per leg: `legs.filter(l => l.note).length <= failedCount` and `legs.every(l => l.note === null || typeof l.note === 'object')` | count |
| **AC26** | `24/10/54/21/52` (`burst`) vs Boss 15 → `heal` and `ttk` both fail, each picking its own note: `heal.note.mechanism === 'bossHeal'` (neutralised 21666 > 0, flips); `ttk.note.mechanism === 'bossHeal'` (neutralised 13,500 ms ≤ 40,000) | constructed case (E6) |

### Group F — run deferred (OQ4)

| # | Assertion | Verification |
|---|---|---|
| **AC27** | `DiagnosisInput` currently accepts only `kind:'boss'`; passing `kind:'run'` is a type error | type check (`@ts-expect-error`) |
| **AC28** | `toScalar(null) === null`; `toScalar(configError)` is not constructible in this version (run deferred), rule kept in E4 | literal |
| **AC29** | *(Deferred)* general-floor `retreat` per-leg diagnosis — literals to be filled when run is restored | pending OQ4 |
| **AC30** | *(Deferred)* general-floor double-fail `axes` order — when run is restored | pending OQ4 |
| **AC31** | Boss pass (`hybrid`@B15 or any passing wall) → `diagnose` returns `null`, not an empty `Diagnosis` | literal (E1) |

### Group G — scalar projection (F4)

| # | Assertion | Verification |
|---|---|---|
| **AC32** | `duel` vs Boss 10 → `scalar.axes === ['heal','ttk']`, `scalar.axis === 'heal'`, `scalar.gap === 12916`, `scalar.unit === 'milli‰/s'` | literal (primary axis + its own gap) |
| **AC33** | `duel` vs Boss 5 → `scalar.axis === 'survival'`, `scalar.gap === 27`, `scalar.unit === 'damage'` | literal |
| **AC34** | `scalar` contains no mechanism names (notes don't reach 21), and `gap` always carries `unit` | structural |

### Group H — cross-check (R10, F5)

| # | Assertion | Verification |
|---|---|---|
| **AC35** | Inject a build with `block.flat.POW = 0` → throw `DiagnosisMismatch` with `{leg, upstream, rederived}` | injection |
| **AC36** | Re-derived differs from upstream by 1 → **still throws** (tolerance 0) | injection |
| **AC37** | `expect(() => diagnose(bad)).toThrow(DiagnosisMismatch)`, no partial object escapes, no `GameState` mutation | assertion |
| **AC38** | `BuildError` is thrown by system 15; this system does not catch or translate it (tested at the call layer, not via `diagnose`) | call-layer test |

### Group I — presentation and architecture (UI, Visual/Audio)

| # | Assertion | Verification |
|---|---|---|
| **AC39** | Every leg carries a `unit` ∈ `{'damage','ms','milli‰/s'}` | set |
| **AC40** | Leg order always matches system 15 `legsFor(axis)`: `endurance → [survival]`, `sustain`/`dual` → `[heal, ttk, survival]` | order |
| **AC41** | Source imports no DOM / Phaser / Vue | import graph |
| **AC42** | `diagnose()` single-call time < 16 ms on 4 worst-case inputs (recorded benchmark, non-blocking) | perf |

### Explicitly not covered by ACs

| Not done | Reason |
|---|---|
| Deciding win/loss | belongs to 15 / 6 (R3) |
| Wall numbers | belongs to 4 |
| Stance parameters / stance diagnosis | belongs to 14; stance contribution is always ≤ 0 (R4) |
| Loss streak | belongs to 16 |
| Cross-attempt history | R11a, OQ1 |
| Counterfactual "would a swap pass" | anti-pillar, R9 |
| General-floor per-leg diagnosis | run deferred (OQ4) |

> **AC7–AC9 and AC17–AC20 are the two most important groups.** The first is "readings are correct + penetration flips the verdict"; the second is "two mechanisms each sufficient, and the co-fault is reported honestly".

## Open Questions

| # | Question | Blocks | Answered when |
|---|---|---|---|
| **OQ1** | **The diagnosis does not know the previously submitted build** (R11a). So it cannot say "you changed it, but the same leg is still short by 27". That needs the envelope to store the previous diagnosis, owned by systems 8 / 1. **R11b already resolves the "what did you change" half** (read-only diff), but "the same leg is still short" still needs history. | persuasiveness of stall-period diagnosis | next revision of system 8 or 1 |
| **OQ2** | **Whether disrupt's `enemyPenReduction` counts on the wall** (X1). If ruled "yes", `EFFECTIVE_PEN_IN_WALL` becomes `true`, and 15's wall verdict and 14's coverage table must be recomputed. | stance attribution (this system emits no stance note regardless, so the impact is numeric) | when system 15 is re-reviewed |
| **OQ3** | **Whether `NOTE_COUNT_PER_LEG = 1` is enough** (user ruling 2026-12-10, changed this round to "sufficient causes + `coFaultCount`"). The witness `30/50/8/21/52` is widened by penetration (45) and corrosion (15); the headline reports penetration and honestly says "1 more alone would also pass". Stage A must verify testers can say "both mechanisms are hurting me" from that. | note density | Stage A |
| **OQ4** | **Whether `kind='run'` is restored.** It currently has **no production caller** (system 18 calls only on boss defeats; system 10 never pauses on a general-floor failure), and its formulas cannot be aligned bit-for-bit with system 6 (no stance, needs `effAtkPeriod`, no per-leg `actual`, window undefined). Either wire a consumer (25 on repeated floor failures) or keep scalar-only permanently. | half the code surface | when systems 10 / 18 / 25 are designed |
| **OQ5** | **`INFINITY` ordering and wire representation.** F4 uses the string `'INFINITY'` (JSON-safe, `sub(INF,INF)=0`). If multiple unkillable legs exist, the primary axis is chosen by `legsFor` order, not by comparing sizes — avoiding cross-infinity comparisons. | 21's sort stability | validate alongside 21 |
| **OQ6** | **Player visibility of `DiagnosisMismatch`** (split into three classes): `DiagnosisMismatch` is an evidence defect → degrade to the E2 shape (readings, no notes) + telemetry, don't throw at the player; `permastunned` is a content defect → don't consume the run, flag at load, no screen; `BuildError` is an input defect → system 15's submit flow. **Never show "please export your save".** | screen error-state design | when designed with 25, or Stage A |

**Five things that are not open questions** (decided):

- **Attribution via re-derivation + cross-check** — user ruling 2026-12-10.
- **Boss-axis diagnosis** (general floors deferred) — user ruling 2026-12-11.
- **At most one note per leg + co-fault count** — user ruling 2026-12-11 (restructures OQ3).
- **Look only at the most recent failure; read-only diff of submitted snapshots allowed** — user ruling 2026-12-11 (R11a / R11b).
- **Retire the third example and its replacement** — user ruling 2026-12-11.

## Deferred — `kind='run'` rules (for reference, not implemented now)

> The following rules are kept for when OQ4 restores run; **the current `diagnose` does not accept run input**.

General-floor legs are decided by `CombatOutcome`:

| `CombatOutcome.outcome` | `survival` | `ttk` | Meaning |
|---|---|---|---|
| `retreat` | ✗ (`damageTaken ≥ maxHp`) | computed | you died first; whether the enemy is also far from dead is the `ttk` leg's business |
| `timeout` | ✓ or ✗ (by `damageTaken`) | ✗ (`damageDealt < enemy.hp`) | you didn't clear it |
| `win` | — | — | no diagnosis (E1) |
| `permastunned` | no legs | no legs | data error (E4) |

**Must be resolved before restoring**: `CombatInput` has no `stance` (use `effAtkPeriod` including stun, window `W = outcome.tMs`, raw companion); system 6 must echo a normalised `CombatInput` or per-leg `actual`; and the `ttk` solver cap must align with system 6.
