# ADR-0004: Derived stats — five pure integer functions and the single fold point

## Status

Accepted

> **Who may move this to `Accepted`: the user, or `technical-director` on the
> user's explicit confirmation. No other agent, and no skill on its own.**

## Date

2026-12-29

## Last Verified

2026-12-29

## Decision Makers

parakeet + Claude Code (design-system)

## Summary

Five raw attributes must yield combat numbers (damage, attack interval, armour
reduction, max health, CC reduction) by one conversion, replayable bit-for-bit
offline. This ADR fixes that conversion as **five pure integer functions** over a
`StatBlock` that system 8 alone composes — base + gear + points folded once — so
the wall (15) and floor combat (6) read the **same** vector.

> **Implementation status.** Nothing of this exists in `src/` yet. `src/game/`
> holds only `rules.ts` (a placeholder `makeRng`) and the save codec. This ADR is
> the contract the first gameplay story implements; it names no file that exists.

## Engine Compatibility

| Field | Value |
|-------|-------|
| **Engine** | Web — Vite 8.3.4 / TypeScript 7.0.2 |
| **Domain** | Core |
| **Layer** | Foundation |
| **Knowledge Risk** | LOW — plain integer arithmetic (`Math.floor`, `Math.ceil`, `Math.max`). No engine API, no post-cutoff dependency. |
| **References Consulted** | `docs/engine-reference/web/VERSION.md`, `breaking-changes.md` (TS 7 integer/`Math.*` behaviour unchanged) |
| **Post-Cutoff APIs Used** | None. |
| **Verification Required** | Bit-identical results browser vs Node for the same `StatBlock` — covered by the future offline-simulation ADR's parity test. |

## ADR Dependencies

| Field | Value |
|-------|-------|
| **Depends On** | None — system 5 is zero-upstream by design (the other deepest Foundation decision is the counter RNG, which this does not read) |
| **Enables** | `ADR-0005` (floor data and the wall sweep reads these functions). A future **combat-resolution** ADR (system 6) calls them. |
| **Blocks** | System 6 (combat), 8 (compose output), 15 (wall legs), 17 (diagnosis units), 18 (offline replay), 25 (comparison column) |
| **Ordering Note** | System 8's `compose` must produce `flat` **already folded** (base + gear + points) *before* these functions run — otherwise base or points are counted twice. |

## Context

### Problem Statement

Before C-2, `base`, gear and allocated points lived in three systems (5, 3, 12)
and **no function held all three**. The wall (15) and floor combat (6) each read a
different vector, voiding Pillar 5's "the wall tests the build the party actually
uses". Separately, `RES` and `VIT` were fully equivalent (`EHP = 10×(VIT+RES)`),
collapsing five attributes into three and breaking Pillar 4's "every choice has a
cost".

### Current State

No derived-stat code exists. The rules are fully specified in the GDD
(`attributes-and-derived-stats.md`) and verified by a Python model (all
literals), but have never been implemented in `src/`.

### Constraints

- Must be pure: no clock, no RNG, no gear arrays, no DOM.
- Must be all-integer, so offline replay is bit-identical (C-3).
- Must not add `base` or points (system 8's `compose` already did).
- Every attribute must act on a distinct axis (F6 non-collapse proof).

### Requirements

- Five attributes, no sixth; penetration is a gear affix, not an attribute.
- Damage reduction and CC reduction are asymptotic with hard caps (75%, 80%).
- Damage floor of 1: no full immunity (Pillar 1).
- Percentages stack additively, stored as integer permille.

## Decision

Implement five pure functions and the `StatBlock` they read:

```
damage(POW, enemyArmor, PEN)                 = max(1, POW − floor(enemyArmor×(1000−clamp(PEN,0,900))/1000))
atkPeriodMs(SPD)                             = clamp(ceil(10000/SPD), 200, 2000)
maxHp(HP)                                    = HP × 10
DR(VIT, incomingPEN)                         = min(750, floor(1000×effArmor/(effArmor+50))), effArmor = max(0, floor(VIT×(1000−incomingPEN)/1000))
CC_reduction(RES) / stunMs_eff(RES, base)    = the F7 integer-safe max(...) form
composePct(flat, pct)                        = clamp(1, floor(flat×(1+pct/1000)), 200)   // MVP: pct = 0
```

`StatBlock = { flat: {POW,SPD,RES,VIT,HP}, pct: {...}, PEN_permille }`, where
`flat` **already contains base + gear + points** (C-2). This ADR owns the
formulas; system 8 owns `compose`, which produces `flat`.

### Architecture Diagram

```
base (5, BASE_ATTRS) ─┐
gear (3 → deriveAffixes) ─┼──► compose (system 8) ──► StatBlock.flat ──► these five functions ──► 6 / 15 / 17 / 18 / 25
points (12 → POINT_VALUE) ─┘                            (already folded)
```

### Key Interfaces

```ts
// Pure, all integers, no external state. PEN and percentages are integer permille.
export function damage(POW: number, enemyArmor: number, PEN: number): number;
export function atkPeriodMs(SPD: number): number;
export function maxHp(HP: number): number;
export function DR(VIT: number, incomingPEN: number): number;   // returns permille, 0..750
export function stunMsEff(RES: number, stunMsBase: number): number;
export function composePct(flat: number, pct: number): number;
```

### Implementation Guidelines

- **Must** be pure integer arithmetic; `floor` once, at the point the formula
  names (`effArmor` floored before `DR`; `damage` floored once).
- **Must never** add `base` or `points` — they are already in `flat`.
- **Must** clamp `PEN` to `[0, 900]` before use; `effArmor` floored and never negative.
- **Must** keep `DR ≤ 750` permille and CC reduction ≤ 80% (never 100%); a damage
  floor of 1 always holds.
- **Must** store percentages as integer permille (never a float), or the
  round-trip guard's `toStrictEqual` fails.
- **Must** implement `stunMs_eff` as the F7 `max(floor-term, cap-term)` integer
  form — a bare `ceil(base × K/(RES+K))` breaks the 20% floor above `RES 160`.

## Alternatives Considered

### Alternative 1: `DR = RES/(VIT+RES)` (the old model)
- **Description**: effective health from one combined term.
- **Pros**: simple.
- **Cons**: makes `EHP = 10×(VIT+RES)`, so resolve and vitality are fully
  equivalent — five attributes collapse to three.
- **Rejection Reason**: breaks Pillar 4's "each choice has a cost".

### Alternative 2: Pure-subtraction armour
- **Description**: `damage taken = enemy attack − armour`.
- **Pros**: intuitive.
- **Cons**: full immunity when armour ≥ attack (Pillar 1 violation), and value
  swings 8× with enemy strength.
- **Rejection Reason**: asymptotic percentage + cap keeps armour useful at every
  value and never maxed.

### Alternative 3: Fold base and points inside these functions
- **Description**: each derived function also adds `base` and allocated points.
- **Pros**: one call site.
- **Cons**: base/points counted twice once system 8's `compose` also folds them.
- **Rejection Reason**: C-2 made `compose` the single fold point; the signature
  must not carry the same inputs.

## Consequences

### Positive
- One conversion; the wall and floor combat read an identical vector.
- Five distinguishable axes; F6's non-collapse is testable.
- Pure and integer → offline replay is bit-identical.

### Negative
- Depends on `compose` having folded correctly; a missed fold is a silent
  double-count.
- Coefficient changes (`ARMOR_K`, `CC_K`, …) are versioned constants needing a
  migration.

### Neutral
- `pct` is 0 in the MVP; the field is reserved so Alpha needs no save migration.

## Risks

- **Resolve is a dead attribute if no controlling enemy exists**: mitigated by a
  hard load-time obligation on system 4 (at least one controlling enemy per band).
- **`ceil` produces step artefacts in attack speed**: accepted for integer
  determinism; tune per integer point, never by differentiating.

## GDD Requirements Addressed

| GDD System | Requirement | How This ADR Addresses It |
|------------|-------------|--------------------------|
| `attributes-and-derived-stats.md` (5) | five attributes, no sixth; PEN is an affix | Decision's function set |
| `attributes-and-derived-stats.md` (5) | F1–F7 formulas, integer-only | Implementation Guidelines |
| `attributes-and-derived-stats.md` (5) | F6 five axes do not collapse | Alternative 1's rejection + the separate formulas |
| `attributes-and-derived-stats.md` (5) | DR ≤ 75%, CC ≤ 80%, damage floor 1 | Decision + Guidelines |
| `attributes-and-derived-stats.md` (5) | `BASE_ATTRS` read by system 8 | Dependency note |
| `floor-and-boss-definitions.md` (4) | wall legs read the same derived functions | Enables ADR-0005 |
| `combat-resolution.md` (6) | calls only these functions, multiplies nothing itself | Downstream obligation |

## Performance Implications
- **CPU**: a handful of integer ops per call; none is hot on its own.
- **Memory**: no state.
- **Load Time**: none.
- **Network**: none.

## Migration Plan
Implement in a pure module (e.g. `src/game/stats.ts`), imported by 6/15/18. No
save data exists yet, so no migration is needed.

**Rollback plan**: the module is standalone; removing it leaves 6/15 with no
derived stats (they cannot run), which is the pre-implementation state.

## Validation Criteria
- System 5's AC1–AC25 (formula literals, non-collapse, integer-only).
- The future offline-simulation ADR's parity test confirms identical results across environments.

## Related
- `design/gdd/attributes-and-derived-stats.md`
- `docs/architecture/ADR-0002-counter-based-rng.md`, `ADR-0003-state-envelope-and-migrations.md`
- Enables ADR-0005 (floor data)
