# ADR-0003: The save state envelope — versioned shell, closed slice set, six-stage decode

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

The save must survive schema changes without bricking old saves, and must let
each system own its own data shape without the shell depending on all 31 systems.
This ADR adopts a **versioned envelope**: a fixed four-key JSON shell
(`schemaVersion`, `sliceVersions`, `slices`, `meta`) holding a closed set of
per-system **slices**, decoded through a **six-stage pipeline** that either fully
succeeds, salvages non-essential slices, or writes nothing and returns a named
failure.

> **Implementation status.** The codec is **implemented and tested**:
> `src/game/save/{types,registry,codec,roundtrip}.ts` (≈940 lines) with
> `tests/unit/state-envelope/{codec,contract}.test.ts` (64 tests). **No production
> slice is registered yet** — `createRegistry` is called only in tests; the nine
> real slice definitions land with their owning systems.

## Engine Compatibility

| Field | Value |
|-------|-------|
| **Engine** | Web — Vite 8.3.4, TypeScript 7.0.2 |
| **Domain** | Core |
| **Layer** | Foundation |
| **Knowledge Risk** | LOW for the pipeline itself (plain JS data); **MEDIUM** for the round-trip guard, which depends on `structuredClone` and JSON semantics (stable, but with `-0`/prototype edge cases documented in system 1 C-5). |
| **References Consulted** | `docs/engine-reference/web/VERSION.md`, `breaking-changes.md` (TS 7 has no JS API — the registry does not rely on type-layer codegen), `docs/engine-reference/web/deprecated-apis.md` |
| **Post-Cutoff APIs Used** | None; `structuredClone` is long-stable. |
| **Verification Required** | `localStorage` quota measured in code units vs bytes in the three target browsers (system 1 F2's unit discipline). |

## ADR Dependencies

| Field | Value |
|-------|-------|
| **Depends On** | `ADR-0002` — the `rng` slice holds `{cursor}`; `meta` holds `seed` and `tickHz` |
| **Enables** | A future **save-persistence** ADR (system 20) and a future **drop-determinism** ADR (needs `meta.seed`). Neither is written yet, so neither carries a number. |
| **Blocks** | Every system that owns a slice (2, 8, 11, 13, 16, 19, 20); system 20's save path |
| **Ordering Note** | The envelope chain may **rename** slices, so it must run **before** the registry check; reversing the order would brick every save on the first slice rename. |

## Context

### Problem Statement

A long-lived game's save format changes. If the shell owned the data shapes, it
would depend on all 31 systems and fix every shape before any system was designed.
If migrations only worked between adjacent versions, a player returning after
months would be treated differently from one returning after a week.

### Current State

`src/game/save/codec.ts` implements `createCodec` with `encode`/`load`/`freshState`;
`registry.ts` implements `createRegistry`; `roundtrip.ts` implements the guard;
`types.ts` defines `SaveFile`, `EnvelopeMeta`, `SliceDef`, `DecodeResult`,
`FailureReason`. Tests cover the codec (59) and the contract (5). No real slice
is registered outside tests.

### Constraints

- The shell **must not read any slice's fields** — it moves data, not interprets it.
- Decode failure **must write nothing** (memory and disk unchanged).
- Migrations must work from **any** old version, not just the previous one.
- The round-trip guard must catch class instances (the failure `toEqual` misses).
- `meta` must carry global parameters (`tickHz`, `seed`, `affixAlgoVersion`) that
  no single slice should own.

### Requirements

- Envelope: exactly four top-level keys; `schemaVersion` a monotone int.
- Slice keys a **closed** build-time set (`SLICE_KEYS`).
- A named failure for every failure reason; never an uncaught throw on the boot path.
- `fresh` must not imply recovered progress (it is indistinguishable from eviction).

## Decision

System 1's contract, implemented in `src/game/save/`:

- **Envelope**: `{schemaVersion, sliceVersions, slices, meta}`, four keys.
  `meta = {savedAt, gameBuild, tickHz, seed, affixAlgoVersion}` — five fields (N-2/C-7).
- **`SLICE_KEYS`** closed set: `rng, equip, bag, essence, progression, levels,
  chests, session` — one slice per system; field names inside a slice are not keys.
- **Registry row** `{key, version, essential, make, parse, migrate}`; `createRegistry`
  returns `{ok:false, reason}` for `duplicate-slice-key` / `invalid-slice-key` /
  `invalid-migration-key` rather than throwing at module load.
- **Six-stage pipeline** (order fixed): parse → validate → version verdict →
  envelope chain (`ENVELOPE_MIGRATIONS`) → registry check → slice migrate +
  absent `make()`.
- **Result union**: `loaded | fresh | salvaged(+recovered/lost/raw) |
  {ok:false, reason, raw}`; **any failure writes nothing**.
- **Round-trip guard** (blocking unit test): `structuredClone` does not throw,
  JSON `toStrictEqual` round-trips, and a **prototype walk** confirms plain
  objects/arrays only.

### Architecture Diagram

```
bytes ──► JSON.parse ──► validate ──► version verdict ──► ENVELOPE_MIGRATIONS ──► registry check ──► slice migrate ──► SliceMap
             │              │              │                    │                       │                  │
        malformed      malformed     unknown-schema      envelope-migration-      unregistered-      slice-migration-
        -envelope      -envelope     -version            failed / chain-           slice              failed / future /
                                                          incomplete                                   malformed
```

### Key Interfaces

```ts
export interface SliceDef<T = unknown> {
  key: string; version: number; essential: boolean;
  make: () => T; parse: (raw: unknown) => T;
  migrate?: Record<number, (raw: unknown) => unknown>;
}
export interface Codec {
  encode: (slices: SliceMap, meta: EnvelopeMeta) => EncodeResult;
  load: (bytes: string | null) => DecodeResult;
  freshState: () => SliceMap;
}
export function createRegistry(defs: readonly SliceDef[]): RegistryResult;
```

### Implementation Guidelines

- **Must never** let the envelope read or write a slice's internal fields.
- **Must** run the envelope chain **before** the registry check (rename support).
- **Must** keep every failure reason a named value carrying `raw`; no exception escapes.
- **Must never** persist `-0` (normalise in slice `parse`), or the `toStrictEqual`
  guard fails.
- **Must** treat an absent `meta` field as invalid, never as a lax default.
- **Must** keep `CURRENT` monotone non-decreasing; a rollback that lowers it locks
  out every player.

## Alternatives Considered

### Alternative 1: A flat save object owning every field
- **Description**: one flat `{POWER, bag, floor, ...}`.
- **Pros**: Simple to read.
- **Cons**: The shell depends on all 31 systems; every shape fixed before design.
- **Rejection Reason**: Inverts dependency direction (a zero-dependency Foundation
  system that effectively depends on everything).

### Alternative 2: Adjacent-version-only migrations
- **Description**: migrate v(N-1) → vN only.
- **Pros**: Small table.
- **Cons**: A months-old save cannot be read; the core fantasy ("come back any
  time") fails.
- **Rejection Reason**: Contradicts Pillar 2's byte-level reproducibility.

### Alternative 3: Serialise class instances with a custom replacer
- **Description**: teach JSON to keep prototypes.
- **Pros**: Keeps OO state.
- **Cons**: Fragile; the guard exists precisely because this silently loses data.
- **Rejection Reason**: The round-trip guard is the cheaper, safer answer.

## Consequences

### Positive
- Old saves keep loading; slices evolve independently via per-slice versions.
- A bad save salvages what it can and never writes garbage back.
- The shell can be tested with fake slices (it is).

### Negative
- One migration chain to maintain (compressed migrations, not deletion, is the fix).
- The round-trip guard is a real constraint on state shape (plain data only).

### Neutral
- `meta` grew from two to five fields; the codec already validates the five.

## Risks

- **Migration chain growth**: mitigated by compressed migrations (system 1 OQ1),
  never discarding old saves.
- **Quota counted in bytes vs code units**: different browsers may double ratios;
  must be measured (system 1 F2).
- **Rollback lowering `CURRENT`**: a deployment-process constraint, not code.

## GDD Requirements Addressed

| GDD System | Requirement | How This ADR Addresses It |
|------------|-------------|--------------------------|
| `state-envelope-and-migrations.md` (1) | four-key envelope, five-field `meta` | C-1 |
| `state-envelope-and-migrations.md` (1) | closed `SLICE_KEYS` | C-1 / R4 |
| `state-envelope-and-migrations.md` (1) | six-stage pipeline, fixed order | C-3 |
| `state-envelope-and-migrations.md` (1) | `loaded/fresh/salvaged/failure`, writes nothing | C-4 |
| `state-envelope-and-migrations.md` (1) | three-part round-trip guard | C-5 |
| `counter-rng.md` (2) | `rng` slice = `{cursor}`; `meta.seed`/`tickHz` | slice registry + `meta` |
| `save-persistence.md` (20) | `encode`/`load` called by 20; 20 writes `meta.savedAt` | `Codec` interface |
| `loot-and-auto-pickup.md` (9), `bag-cap.md` (19), `chest-system.md` (11), `essence-and-dismantle.md` (13), `run-progression-stall-and-band-gate.md` (16), `equipment-and-statblock.md` (8) | own one slice each, supply `make`/`parse`/`migrate`/`essential` | registry shape |

## Performance Implications
- **CPU**: encode + setItem ≤ 2 ms p99 at bag full (system 1 F2).
- **Memory**: save ≈ 4,421 code units at bag full (0.084% of quota).
- **Load Time**: parse ≈ 0.43 ms + migrate ≈ 0.05 ms, full bag.
- **Network**: none.

## Migration Plan
Wire the nine slice definitions from their owning systems into `createRegistry`
as each lands. No data migration is needed yet (no production saves exist).

**Rollback plan**: the codec is isolated in `src/game/save/`; reverting removes
save persistence until re-implemented.

## Validation Criteria
- Codec tests (59) + contract tests (5) pass.
- AC1–AC29 of system 1.
- Round-trip guard runs over every registered `make()` and migration output.

## Related
- `design/gdd/state-envelope-and-migrations.md`
- `docs/architecture/ADR-0002-counter-based-rng.md` (rng slice + meta)
- `src/game/save/` (implemented codec)
