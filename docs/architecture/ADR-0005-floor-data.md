# ADR-0005: Floor data — two frozen tables and the three-wall construction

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

Floors and bosses must be **data the wall can be constructed from**, not code
tuned by feel, or Pillar 5's "the boss tests your build" is unmeasurable. This ADR
fixes two read-only JSON tables — `FloorDefinition` (15 rows) and `BossDef`
(3 rows) — with `EnemyRow` carrying **direct integers, no five attributes**, and
`BossDef.axis ∈ {endurance, sustain, dual}` whose `checks[]` must be derivable
from the axis, rejected at load if not.

> **Implementation status.** No floor data exists in `src/` yet. This ADR records
> the shape and the load-time checks the first data-loading story implements.

## Engine Compatibility

| Field | Value |
|-------|-------|
| **Engine** | Web — Vite 8.3.4 / TypeScript 7.0.2 |
| **Domain** | Core (data) |
| **Layer** | Foundation |
| **Knowledge Risk** | LOW — plain JSON validated by integer checks. No engine API. |
| **References Consulted** | `docs/engine-reference/web/VERSION.md` |
| **Post-Cutoff APIs Used** | None. |
| **Verification Required** | The three-wall sweep (exhaustive over builds) reproduces `hybrid` at 540/580 — system 15's AC19, now consistent with system 4's table (W-4 closed 2026-12-29). |

## ADR Dependencies

| Field | Value |
|-------|-------|
| **Depends On** | `ADR-0004` — the wall's legs are the derived-stat functions |
| **Enables** | systems 6 (combat reads `EnemyRow`), 16 (`bandIndex`/`BOSS_FLOORS`), 10 (families/encounter weights), 23/24 (light-pool positions). No further ADR is written yet. |
| **Blocks** | System 6, 10, 15, 16, 23, 24 |
| **Ordering Note** | Rows store **evaluated integers**, never template indices: a template change must regenerate the data and bump the save version, or C-3 replay of an old save reads a changed table. |

## Context

### Problem Statement

Pillar 4 condition 2 needs "one build cannot win two walls", proven in data. If
floors and bosses were code, that property would depend on hand-tuning and be
unmeasurable. If enemies carried the five attributes, the wall's numbers could be
tuned to let a build through, voiding "an unchanged build must fail 5/5".

### Current State

No floor/boss data exists. The specification is complete in
`floor-and-boss-definitions.md` (R1–R12, F1–F6), with the three-wall
non-overlap verified by exhaustive sweep.

### Constraints

- Two tables, pure JSON, no functions/class instances in rows (R5).
- `EnemyRow` carries direct `armor/hp/damage/periodMs/incomingPEN/stunMsBase/xpReward`, no five attributes.
- Every 5th floor has a boss, and only those floors do (load-time checked).
- `axis` must be one of three values; `checks[]` only `["survival","ttk","heal"]`.

### Requirements

- `levelCap` per `bandIndex`, enforced floor by floor (owned by system 7's tax).
- `lootBand` indexes system 3's affix pools, not a copy.
- All durations integer seconds or milliseconds.
- Load-time rejection of any inconsistent row, named.

## Decision

Two read-only tables, `FloorDefinition` (15 rows) and `BossDef` (3 rows), plus
`EnemyRow` inside a floor:

- **`EnemyRow`** = direct integers: `enemyId, family, slot, armor, hp, damage,
  periodMs, incomingPEN, stunMsBase, xpReward`. **No five attributes.**
- **`FloorDefinition`** = layout + `enemies[]` + `bandIndex` (derived,
  `floor((floor-1)/5)`, recomputed and re-checked at load) + `bossId` on every
  5th floor.
- **`BossDef`** = `{bossId, axis, hp, damage, periodMs, armor, incomingPEN,
  healPerSec, resolveTimeoutSec, checks[], presentKey}`; **`axis` must be
  `endurance | sustain | dual`**; `checks[]` derived from `axis`.
- **Load-time checks (named rejection)**: `damage ≥ 1`, `xpReward ≥ 1`,
  `hp ≥ 1` for ordinary enemies, `stunMs_base < periodMs`, every 5th floor has a
  boss and no other floor does, `axis ∈ {endurance,sustain,dual}`,
  `endurance ⇒ hp = 0`, `sustain|dual ⇒ hp ≠ 0 and healPerSec > 0`,
  `resolveTimeoutSec > 0`, `checks[] ⊆ {survival,ttk,heal}`.

### Architecture Diagram

```
FloorDefinition[1..15] ──► EnemyRow[] ──► system 6 (combat), 10 (encounters), 7 (xp)
      │ bandIndex ──► system 16 (run progression)
      │ bossId (every 5th) ──► BossDef[3] ──► system 15 (wall legs via ADR-0004)
      │ poolLayout ──► systems 23/24 (rendering only)
```

### Key Interfaces

```ts
interface EnemyRow { enemyId: string; family: 'brute'|'stalker'|'swarm'; slot: 'front'|'flank'|'rear';
  armor: number; hp: number; damage: number; periodMs: number; incomingPEN: number;
  stunMsBase: number; xpReward: number; }

type Axis = 'endurance' | 'sustain' | 'dual';
interface BossDef { bossId: string; axis: Axis; hp: number; damage: number; periodMs: number;
  armor: number; incomingPEN: number; healPerSec: number; resolveTimeoutSec: number;
  checks: ('survival'|'ttk'|'heal')[]; presentKey: string; }

// Load-time validation; returns a named failure, never a silent accept.
function validateFloorData(floors: FloorDefinition[], bosses: BossDef[]): { ok: true } | { ok: false; reason: string; row?: unknown };
```

### Implementation Guidelines

- **Must** keep rows as frozen evaluated integers — **never** a template index or
  family reference the loader resolves at runtime.
- **Must never** put a function, class instance or strategy object in a row (R5).
- **Must** reject, at load, every inconsistent row the checks list names, with a
  named reason and the offending row — never a silent default.
- **Must** derive and re-check `bandIndex`; a row whose stored value disagrees is invalid.
- **Must** keep `axis` and `checks[]` consistent; a `checks` entry outside the
  vocabulary is rejected with all unknown entries listed.
- **Must never** let enemies carry the five attributes — that would make the wall
  tunable and break "an unchanged build must fail 5/5".

## Alternatives Considered

### Alternative 1: Floors and bosses as code
- **Description**: construct `BossDef` in TypeScript.
- **Pros**: flexible.
- **Cons**: the wall becomes hand-tuned and unmeasurable; the sweep cannot run.
- **Rejection Reason**: Pillar 5 requires the wall to be constructible.

### Alternative 2: Enemies carry the five attributes
- **Description**: `EnemyRow` uses `POW/SPD/RES/VIT/HP` like the player.
- **Pros**: one model.
- **Cons**: the wall's numbers become tunable, so a build can be made to pass.
- **Rejection Reason**: breaks "an unchanged build must fail 5/5".

### Alternative 3: Store template indices, resolve at load
- **Description**: rows hold `{family, templateId}`, resolved to integers at load.
- **Pros**: small rows.
- **Cons**: changing a template silently changes all 15 floors; C-3 replay of an
  old save reads a changed table.
- **Rejection Reason**: the row must be a frozen product; template changes
  regenerate data and bump the save version.

## Consequences

### Positive
- The three-wall non-overlap is provable by exhaustively enumerating builds.
- The wall and floor combat read one data source; no drift.
- Data errors fail at load, named, not as a silent wrong fight.

### Negative
- Template changes require data regeneration plus a save-version bump.
- The load-time check set is large and must stay in sync with the GDD.

### Neutral
- `bandIndex` stored for readability but recomputed; a disagreement is rejected.

## Risks

- **Wall sweep count reproducibility**: an earlier published count table could not
  be reproduced; the exclusivity property holds, the counts are not cited as
  evidence (D-4).
- **Load-time checks drift from the GDD**: mitigated by citing each check to its
  rule (§R3, §F6, §Edge Cases).

## GDD Requirements Addressed

| GDD System | Requirement | How This ADR Addresses It |
|------------|-------------|--------------------------|
| `floor-and-boss-definitions.md` (4) | `FloorDefinition` + `BossDef` two read-only tables | Decision |
| `floor-and-boss-definitions.md` (4) | `EnemyRow` direct integers, no five attributes | Alternative 2's rejection |
| `floor-and-boss-definitions.md` (4) | `axis ∈ {endurance,sustain,dual}`, `checks[]` consistent | Decision + Guidelines |
| `floor-and-boss-definitions.md` (4) | `levelCap` per `bandIndex`; every 5th floor a boss | Load-time checks |
| `floor-and-boss-definitions.md` (4) | rows frozen; template changes regenerate + bump version | Alternative 3's rejection |
| `floor-and-boss-definitions.md` (4) | `xpReward ≥ 1` as the sole XP source | Load-time checks |
| `attributes-and-derived-stats.md` (5) | wall legs use ADR-0004's functions | Dependency on ADR-0004 |

## Performance Implications
- **CPU**: load-time validation only, once; no per-frame cost.
- **Memory**: 15 floor rows + 3 boss rows; trivial.
- **Load Time**: validation is O(rows), microseconds.
- **Network**: none.

## Migration Plan
Author the data (15 floors, 3 bosses), add `validateFloorData` at the load seam.
No save data depends on it yet.

**Rollback plan**: removing the data leaves systems 6/15 without enemies or walls
(the pre-implementation state).

## Validation Criteria
- Every load-time check has a failing fixture (rejected, named).
- The three-wall sweep reproduces the exclusivity property (pairwise intersections 0).
- `hybrid 44/34/9/16/58 @ B15` passes at 540/580 (W-4 closed).

## Related
- `design/gdd/floor-and-boss-definitions.md`
- `docs/architecture/ADR-0004-derived-stats.md` (the wall's legs)
- `design/gdd/reviews/failure-diagnosis-review-log.md` (the W-4 finding)
