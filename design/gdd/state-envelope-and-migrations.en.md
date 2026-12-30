# State Envelope & Migrations

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-11-24
> **Last Verified**: 2026-11-24
> **Implements Pillar**: Pillar 2 "the road walks itself" (precondition) + Pillar 1 "death is not the cost, retreat is" (failure path)

## Summary

`state-envelope-and-migrations` is the shell of the save, not its content: it holds `schemaVersion`, the per-slice version map, the envelope shape, the slice registry and the migration chain, and **holds no slice's fields**. It gets one conversion right — "bytes of any old version → current state, or a named failure" — and guarantees that nothing is written on failure. It is one of the five zero-dependency systems in the index, but it is the **only one that owns a cross-system data contract** — so its boundary decides whether every later system's data shape can evolve freely.

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None` (downstream: 20 save-persistence, 32 fastify-backend)

## Overview

`state-envelope-and-migrations` is the save's **shell, not its content**. It defines four things: a version number (`schemaVersion`), a map recording each slice's **write-time version** (`sliceVersions`), a **registry** recording each data slice's owner and version (the slice registry), and a **migration chain** that moves old data into the new format. It **defines no game data itself** — `rngCursor` belongs to system 2, `equipped` to system 8, `floor`/`consecutiveBossLosses` to system 16, `lastSeenAt` to system 20.

**This boundary is the reason this system exists.** If the shell owned data, it would be an inversion of form: a zero-dependency Foundation system that effectively depends on all 31 systems, written first — so it would fix every system's data shape before any of them were designed. TD-SYSTEM-BOUNDARY ruled exactly this on 2026-11-24, and this GDD is narrowed to that ruling.

To the player this system is **completely invisible**. What the player perceives is its failure: the save will not open, progress vanishes, phone and desktop show different things. When it succeeds there is no sound, no animation, no hint — the only time it can appear on screen is when it **failed** to restore the save.

**It guards against three concrete failures, not abstract "tidiness":**

1. **The first schema change bricks every save.** The player closes the browser, comes back three months later, and the save will not open. For an idle game this is fatal — "close the browser and the adventure does not stop" is Pillar 2's whole promise, and keeping that promise depends on old bytes still being readable today.
2. **`JSON.stringify` silently drops methods.** If the state holds closures or class instances (currently `src/game/rules.ts`'s `makeRng` returns a closure), serialisation will silently drop fields or **silently drop prototypes**, and what is read back is a different game — **with nothing reporting an error**. This is not a theoretical risk: the repo has no save code yet, but the moment this system lands, the first state to be serialised will hit it.
3. **Old and new clients overwrite each other.** When the phone is old and the desktop is new, the old client discards fields it does not recognise and then writes the stripped state back. Once system 32 (cross-device backend) is live this is the standard data-loss path, and it happens **with the user doing nothing wrong**.

**What it is not.** It is not the inventor of the save format — the format is JSON; it is not a storage-backend wrapper — `localStorage` is called by system 20; it does not decide when to save, how often, or where — that is system 20. This system answers one question: **given the bytes of any old version, how do you deterministically obtain a current-version state, or deterministically reject it.**

## Player Fantasy

**The player does not experience this system; the player experiences its absence.**

A concrete moment: you close the browser. Some time passes (within the browser's patience — see below), you reopen the URL — and the lantern-bearer is still there, with level, gear and floor all intact. You never pressed save, never wrote a number down, and do not remember which floor you stopped on.

> Pillar 2: **"The game advances while you are away, and stops only where you must appear."**

This fantasy is **indirect**: it lives on no interface, it lives on the duration "how long you can be away and still come back". It demands the design do something structurally easy to get wrong — **the migration chain must work on any old version, not just "the previous version"**. If it only worked between adjacent versions, someone returning after months and someone returning after a week would get two different treatments, and the player would not know until it had already happened.

It also turns a technical constraint into an emotional promise: **"come back and continue any time" is not a line of copy, it is byte-level readability.**

### The honest limit of the duration

**"Three months" is not something this system can guarantee, and it should not promise it.** The concept records (`game-concept.md` §Technical Considerations): Safari's ITP deletes script-writable storage (`localStorage`, IndexedDB) after about **7 days** without site interaction, and browsers may evict under pressure. That half-year scale is given by the platform, not by the migration chain.

So this system's fantasy splits into two parts, each with a clear owner:

- **Uninterrupted (passive, day-scale)** — same browser, same device, within the platform's retention, system 20 auto-saves with zero player action. The failure mode is **eviction**, defended by system 20 calling `navigator.storage.persist()` and showing the grant result.
- **Insured (active, any duration)** — export/import a save file (the concept lists it as an MVP insurance item, `game-concept.md` line 605). This is an action the player must **be taught and reminded** to take; it belongs to system 20 and onboarding, not to this system.

**This system's promise is the mechanism, not the duration:** the bytes of any old version, as long as they still exist, can be read into the current state. "Come back and continue any time" holds **at the byte level**; whether the bytes still exist is the storage layer's business.

## Detailed Design

### Core Rules

**C-1. The envelope shape.**

The save is a single JSON object with four top-level keys, names fixed:

```json
{
  "schemaVersion": 3,
  "sliceVersions": { "rng": 1, "equip": 1, "bag": 2 },
  "slices": { "rng": { "cursor": 0 }, "equip": { "equipped": {}, "submittedBuild": null },
              "bag": { "items": [], "capacity": 60, "filterPresets": [] } },
  "meta": { "savedAt": 1795300000, "gameBuild": "0.4.1",
            "tickHz": 1, "seed": 12345, "affixAlgoVersion": 1 }
}
```

> **The slice keys are `rng`/`equip`/`bag`, not `rngCursor`/`equipped`.** `rngCursor` and `equipped` are **fields inside** a slice (the C-2 table); a slice key must equal a `SLICE_KEYS` member verbatim. The `bag` slice is an **object** (`items[]`/`capacity`/`filterPresets`), not an array. The old example used field names as slice keys and wrote `bag` as an array — run through this pipeline it fails stage 4 as `unregistered-slice` and stage 5 as `slice-malformed` (corrected 2026-12-29, review B-4). `tickHz` is **`1`** — `30`/`60` are legal in the validation set but the MVP never writes them (see the meta table).

- `schemaVersion` — a **monotonically increasing integer**, starting at 1. Not a string, not semver. Integer is a hard requirement (see C-6): the chain advances by integer, and `JSON.stringify(NaN)` writes it as `null`.
- `sliceVersions` — a `{slice name → integer}` map recording each slice's **write-time** version. This is the only input source for per-slice migration; **owned by the envelope** (it stores only keys and integers, and reads no slice fields).
- `slices` — a flat table whose keys are **slice names** (in the C-2 closed set) and whose values are the data each system alone owns. **The envelope does not know the fields inside a slice** — it moves them, it does not interpret them.
- `meta` — the save's metadata. **Five fields, all required, all integers.** `savedAt` is written by the **caller** (system 20) before `encode`; `gameBuild` is the build identifier at write time, for diagnostics only and not used in migration decisions; `tickHz` and `seed` belong to system 2 (world tick rate and random seed — replay rejection and bit-exact reproduction both need them); `affixAlgoVersion` belongs to system 3 (affix derivation algorithm version).

> **`meta` went from two fields to five (2026-12-25, N-2/C-7).** An earlier draft pinned `meta` to `{savedAt, gameBuild}` and had C-3 stage 1 validate "exactly two keys", but **three places already required writing into it**: system 2's `tickHz` and `seed` (its X3/`counter-rng.md:425`), and system 3's `affixAlgoVersion` (its F4b/`item-and-affix-model.md:407`). All three were "required to exist and forbidden to exist" — a save-format deadlock. **Per C-7 the landing site is `meta`, owned by system 1's schema**: these are **global parameters independent of any slice**, and putting them in a slice would make that slice's owner manage someone else's fields, which is exactly what C-4 forbids.

| `meta` field | Type | Producer | Why `meta` and not a slice |
|---|---|---|---|
| `savedAt` | int (Unix seconds) | 20 | save moment, not meaningful to any slice |
| `gameBuild` | string | 20 / 32 | diagnostics, not used in migration |
| `tickHz` | int (30 or 60) | 2 | world parameter, must be readable before any slice's `parse` (replay rejection happens at stage 2) |
| `seed` | uint32 | 2 | root of the world random stream, same as above; putting it in the `rng` slice would couple "reject a future-version slice" with "read the seed" |
| `affixAlgoVersion` | int ≥ 1 | 3 | item derivation rule version, read by **both** `bag` and `equip`, so either slice would create cross-slice coupling |

**Three "state" names must be distinguished, or the interface is unimplementable:**

| Name | What it is | Which layer |
|---|---|---|
| `SaveFile` | `{schemaVersion, sliceVersions, slices, meta}` | **exists only at the byte boundary** |
| `SliceMap` | the flat `slices` table itself (in-memory game state) | runtime |
| `EnvelopeMeta` | `{savedAt, gameBuild, tickHz, seed, affixAlgoVersion}` | exists only at the byte boundary and in `encode`'s args |

`encode(slices: SliceMap, meta: EnvelopeMeta) → EncodeResult` **stamps** `schemaVersion = CURRENT` and each slice's `sliceVersions` into the bytes; **`load(bytes: string | null) → DecodeResult`** is the only reverse entry point (**there is no `decode` export** — wherever this document says `decode` it means `load`, unified 2026-12-29, review B-2). At runtime nobody holds a `SaveFile` — it is taken apart the moment it is read.

**C-2. The slice registry is the single authority.**

Each slice has one row in the registry; the **runtime structure**:

```ts
{
  key: "bag",            // one of the closed set SLICE_KEYS, must match the slices key verbatim
  version: 2,            // this slice's own version, independent of schemaVersion
  essential: true,       // declared by the slice owner: does its absence destroy the whole save
  make: () => [],        // default value from nothing (new slice, freshState, missing slice)
  parse: BagSlice.parse, // (raw: unknown) => T, slice content shape validation
  migrate: { 1: (raw) => ... }, // keys satisfy 1 ≤ from < version
}
```

- `key` — the slice name, which **must belong to the closed set `SLICE_KEYS`** (see C-1 and the table below). The closed set is a build-time constant, not "whatever anyone writes into slices".
- `version` — **this slice's own** version number, independent of `schemaVersion`. A slice need not follow the global version.
- `essential` — a **boolean, written by the slice owner.** The envelope does not judge whether a slice matters — it only reads this boolean. `true` means that slice's migration failure destroys the whole save; `false` means it can restart from `make()` (see C-4's salvage semantics).
- `make` — **required.** Missing slices, `freshState`, and new slices added in a new version all take the default from here. This is also what distinguishes `unregistered-slice` from "missing slice".
- `parse` — **required.** `load` calls it per slice in stage 5; a slice like `{"bag": 42}` that is "an object but the wrong shape" is rejected here as `slice-malformed`, rather than letting system 19 crash in its own code.
- `migrate` — a table of functions from an old slice version to a new one. Keys satisfy `1 ≤ from < version`; **a missing slice does not run `migrate`, it runs `make`** (see C-3 stage 6).

**Why this rather than `{key, type, version, migrate}`:** TypeScript's `type` is erased at runtime and cannot be a field of a runtime row. The slice type lives as a **compile-time generic** in the slice's module (`export type BagSlice = {...}`), and the registry row carries its **runtime constructors and validators** (`make`/`parse`/`migrate`). The index's C-4 `type` column is rewritten accordingly (see Cross-References).

**The closed set `SLICE_KEYS`.** Slice names are build-time constants, not "whatever anyone writes into `slices`". A system may own many **fields**, but a system registers exactly **one slice**; field names inside a slice (such as `rngCursor`, `floor`) are defined by that system and are **not** slice keys:

| Slice key (`SLICE_KEYS`) | Fields inside (owner-defined) | Owner |
|---|---|---|
| `rng` | `cursor` (the index's `rngCursor`) | 2 counter-rng |
| `equip` | `equipped`, `submittedBuild` (`block` already folds base+gear+points, C-2; `points` copied in by 12 at submit; `stance` written by 14) | 8 equipment-and-statblock |
| `bag` | `items[]`, `capacity`, `filterPresets` | 19 bag-cap (item shape: 3) |
| `essence` | `value`, `accumulator` | 13 essence-and-dismantle |
| `progression` | `floor`, `consecutiveBossLosses`, `checksThisAbsence`, `cleared`, `lastFailureAxes` | 16 run-progression |
| `levels` | `level`, `xp`, `unspentPoints` | 7 xp-and-levels / 12 attribute-points |
| `chests` | `queue`, `pending` | 11 chest-system |
| `session` | `currentSessionId`, `lastSeenAt`, `absenceSettled`, `autoOpenChests` | 20 save-persistence |

> **`cleared` is the fourth field added 2026-12-07 (system 16's X5).** It distinguishes "won Boss 15, cleared" from "reached floor 15, boss not yet fought" — both were `{floor: 15, …}` before `cleared` existed, and system 16 could not separate `floor-cap` from "stopped on floor 15 waiting for the boss". It **replaces** the slot originally planned for `lastBossId` (system 16 proved `lastBossId` is derivable from the other three fields and needs no persistence, see 16's OQ3).
>
> **Effect on the slice version: `progression` goes to `version: 2`, and the migration is `migrate: { 1: (raw) => ({ ...raw, cleared: false }) }`.** An old save (three fields) migrates to `cleared = false`, which is the correct default — reaching floor 15 without clearing matches the old save's semantics. `cleared`'s `make()` default is likewise `false`. This is exactly what per-slice `version` is for (C-2: slice versions are independent of `schemaVersion`); neither `schemaVersion` nor `SLICE_KEYS` (slice keys unchanged) needs to move.

**The index's C-4 table header is rewritten to "slice key / fields inside / owner"**, otherwise `rngCursor` and `floor` would be misread as slice keys, while C-2 requires slice keys to match verbatim (Cross-References records this rewrite).

`submittedBuild` is the only field spanning three systems: its `block` is folded by 8's `compose` (**already includes base + gear + points**, C-2), `points` is copied from 12 at submit, `stance` is written by 14. It lives inside the `equip` slice, assembled and written by system 8 — **it is not a separate slice, and does not belong to the envelope**.

**An unregistered slice name is an error, not an omission — but the check happens after the envelope chain** (see C-3 stage 4). After a slice is renamed, the old name is moved to the new name by the envelope chain; only a key still outside the closed set after the chain has run is "someone added data without registering it".

**C-3. Migration is an agreed pipeline whose stage order cannot be swapped.**

The full pipeline:

| Stage | What it does | Possible failure |
|---|---|---|
| 0 parse | `JSON.parse(bytes)` | `malformed-envelope` |
| 1 validate | four keys present; `schemaVersion` an integer ≥ 1; `sliceVersions` a `{string→int ≥ 1}` with a version for every **present** slice; `slices` an object; `meta` a five-field object (`savedAt` integer ≥ 0, `gameBuild` string, `tickHz ∈ {1,30,60}`, `seed` a uint32, `affixAlgoVersion` an integer ≥ 1) | `malformed-envelope` |
| 2 version verdict | `stored < CURRENT` continue; `= CURRENT` jump to stage 4; `> CURRENT` reject | `unknown-schema-version` |
| 3 envelope chain | for `v ∈ [stored, CURRENT)` call `ENVELOPE_MIGRATIONS[v](saveFile)` | `envelope-migration-failed` / `migration-chain-incomplete` |
| 4 registry check | every key in `slices` must belong to `SLICE_KEYS` | `unregistered-slice` |
| 5 slice migration | each slice migrated by `sliceVersions[key]` to its registered `version`; `parse` validates | `slice-migration-failed` / `slice-future-version` / `slice-malformed` |
| 6 missing-slice fill | registered but absent from `slices` → `make()` | — |

**The envelope chain is a separately named object, not a `migrate` field in the slice registry:**

```ts
export const ENVELOPE_MIGRATIONS: Readonly<Record<number, (f: SaveFile) => SaveFile>>;
// completeness invariant (checked **on the load path**): keys(ENVELOPE_MIGRATIONS) ⊇ {1 .. CURRENT-1}
```

> **This invariant is a runtime check, not a type-layer one (corrected 2026-12-29, review B-9).** The old draft said it was "checked at module load", and Cross-References said it was "covered with `satisfies` + `tsc --noEmit`" — **both are false**: TypeScript cannot express "a `Record<number, F>` covers a numeric range", and `CURRENT` is injected (AC4 and F1 both say injectable), so a static check is impossible by construction. **The right place is the load path**: when the chain has a hole, `load` returns `{ ok:false, reason:"migration-chain-incomplete", from, to }` — the behaviour already implemented at `codec.ts:206`, and the same reason OQ5 rejected a module-load throw (it black-screens and `main.ts` cannot catch it). **Do not write it as a module-load assertion.**

The two `migrate`s must not be confused by name: the envelope chain is `ENVELOPE_MIGRATIONS`, which takes the whole `SaveFile` and returns a `SaveFile`; slice migration is the `migrate` in a registry row, which takes **that slice's raw data** and returns new data.

**The envelope chain can rename, split and merge slices, but its author is the slice owner, not the envelope.** The envelope does not read slice fields (C-1), so a split/merge that needs to look at fields is written into `ENVELOPE_MIGRATIONS` by **the relevant slice's owner**; a pure rename (`slices.old` → `slices.new` plus a matching `sliceVersions` move) can be executed by the envelope from a declarative table. **An envelope-chain failure maps to `envelope-migration-failed` and never bubbles up as an exception.**

**Why the order cannot be reversed:** the envelope chain may rename, so running slice migration first would fail to find a registry entry for an already-renamed slice — the first rename would then brick every old save, which Pillar 2's promise cannot bear.

**C-4. The result is a discriminated union: three successes, a set of named failures, and a failure **writes nothing**.**

```ts
type DecodeResult =
  | { ok: true; kind: "loaded";  state: SliceMap }
  | { ok: true; kind: "fresh";   state: SliceMap }                  // no bytes (first launch or already evicted — indistinguishable)
  | { ok: true; kind: "salvaged"; state: SliceMap;
      recovered: string[]; lost: string[]; raw: string }            // at least one non-essential slice lost, the rest intact
  | { ok: false; reason: FailureReason; raw: string; ... };

type FailureReason =
  | { reason: "malformed-envelope";       detail: string }
  | { reason: "unknown-schema-version";   stored: number; current: number }
  | { reason: "envelope-migration-failed"; from: number; to: number }
  | { reason: "migration-chain-incomplete"; from: number; to: number }
  | { reason: "unregistered-slice";       slice: string }
  | { reason: "slice-migration-failed";   slice: string; from: number; to: number }
  | { reason: "slice-future-version";     slice: string; stored: number; registered: number }
  | { reason: "slice-malformed";          slice: string; detail: string };

// Every failure carries the original bytes, and may carry the salvage list (AC17 depends on the latter; corrected 2026-12-29, review B-6):
type DecodeFailure = { ok: false; raw: string; recovered?: string[]; lost?: string[] } & FailureReason;
```

- **Writes nothing** — the in-memory state is not replaced, the on-disk bytes are not overwritten.
- Returns a **named failure**, not an exception and not `null` (including every step of the envelope and slice chains).
- **Every failure carries the original bytes** (`raw: string`): the source for the export path. Export and prompting belong to system 20; this system only hands over bytes and a name.
- **`fresh` is "no bytes", not a failure.** It covers both first launch and **an evicted save** — the two are indistinguishable from the bytes, this system cannot tell them apart, and must honestly label it ambiguous (see Edge Cases) rather than pretending it is `loaded`.
- **`salvaged` is Pillar 1's implementation.** If a slice's migration fails but it is `essential: false`, that slice falls back to `make()`, the rest are kept, and it returns `salvaged` listing `recovered`/`lost`. Only if the failed slice is `essential: true` does it return `ok: false` — and even then `recovered`/`lost` come back with the result, so system 20 can say "the bag could not be read, but the character is safe" rather than a blanket "the save is corrupt".
  **All eight MVP slices are `essential: true` (settled 2026-12-29).** That means `salvaged` **never occurs on a real save in the MVP** — any broken slice is `ok:false`. This is not an omission but a recorded trade-off: the eight Stage A slices are causally coupled (losing `progression` while keeping `equip` yields a half-state that can fight but has no progress), and salvage only earns its keep in system 32's multi-device merge. **AC16 (salvage of a non-essential slice) is a contract test for a *future* slice, not a test of the MVP eight**; to exercise it you must fabricate an `essential:false` test slice. Any system that wants to separate "the character" from "some slice's data" sets that slice `false` — and only then does `salvaged` enter the production path.

The special case of `unknown-schema-version` with `stored > current`: that is **a new-version client's save being read by an old client**, not corrupt data. It takes the same failure path (writes nothing), and system 20 uses it to say "please update" rather than "save corrupt".

**Deployment constraint (this system's constant, owned nowhere else): `CURRENT` is monotonically non-decreasing.** A rollback that lowers `CURRENT` turns every live save into a "future version" and locks out all players. A rollback must ship forward, or come with a down-version shim.

**C-5. The round-trip guard tests **properties**, not some assertion function.**

Save safety requires: **in the in-memory `SliceMap`, every object must be a plain object or an array** — prototype `Object.prototype` / `Array.prototype`, no symbol keys, no function values. The guard checks three things together (a blocking unit test, not runtime):

```
structuredClone(slices) does not throw                    // catches closures, DOM, WeakMap, Symbol values
JSON.parse(JSON.stringify(slices)) toStrictEqual equals slices   // catches Map/Set/Date/undefined keys/NaN/-0
all object prototypes are Object.prototype or Array.prototype  // catches class instances, strategy objects
// NOTE: the recursive walk must **check for null first** — Object.getPrototypeOf(null) throws,
// and a nested null inside a legal pure state is common (corrected 2026-12-29, review SD)
```

**The check order is part of the contract, not an implementation detail.** `roundTrip` runs `clone → json → prototype`, **returning the first failing `side`**: a class instance that holds a `Map` returns `side:"json"` (the second check fails first), not `"prototype"`; a `BigInt` inside a class instance is likewise `json`. AC22's reproducibility depends on this order, so it is written here rather than left to the implementation (corrected 2026-12-29, review SD).

**Why the third is mandatory — this is measured, not convention.** A path where `structuredClone` **does not throw** and JSON deep-equality **passes**: class instances. `structuredClone({b: new Boss()})` succeeds, but strips the prototype to `Object.prototype`, turning `b.hit` into `undefined`; `JSON.parse(JSON.stringify(...))` yields the same plain object. If deep-equality uses `toEqual` (which ignores prototypes), **both assertions pass** — and it is exactly "a strategy object / class instance in `GameState` silently loses its methods" that the concept names (`game-concept.md` line 391). Only a **prototype walk** or `toStrictEqual` catches it.

Each of the three has blind spots:

| Content | `structuredClone` | `JSON.stringify` | third (prototype/strict equal) |
|---|---|---|---|
| function | **throws** | silently dropped | misses it (caught by the first) |
| `Map` / `Set` | keeps type | flattened to `{}` | misses it (the second catches) |
| `Date` | keeps type | flattened to a string | misses it (the second catches) |
| key with `undefined` value | kept | key dropped | misses it (the second catches) |
| `NaN` / `Infinity` | kept | **written as `null`** | misses it (the second catches) |
| `-0` | keeps `-0` | written as `0` | the second's `toStrictEqual` catches it |
| `RegExp` / typed array | kept | `{}` / `{"0":1}` | misses it (the second catches) |
| `BigInt` / circular reference | `BigInt` kept, **circular succeeds** | **throws** | needs `encode` to return a Result (see below) |
| **class instance** | **succeeds, strips prototype** | drops methods | **only the third catches** |

`BigInt` and circular references make `JSON.stringify` **throw**, so `encode` must return an `EncodeResult` rather than a bare string, turning the throw into `{ ok: false, reason: "unserializable" }` — otherwise it blows up at the worst moment (mid-save). `EncodeResult` also carries `invalid-meta` (`savedAt` not a non-negative integer, `gameBuild` not a string, `tickHz` not in `{1,30,60}`, `seed` not a uint32, `affixAlgoVersion` not an integer ≥ 1, C-6) and `unregistered-slice-key` (`slices` holds a key the registry does not know — **`encode` never writes a save it cannot read back**).

**C-6. Durations are always integer seconds.**

Every duration related to offline (`lastSeenAt`, `savedAt`, elapsed offline time) is an **integer number of seconds**. Two reasons: `JSON.stringify` writes `NaN`/`Infinity` as `null`, so an illegal duration is silently changed; and cross-device replay cannot rely on floating-point accumulation.

### States and Transitions

This system has no long-running state — it is a single call, not a loop. Its "state" is **the result of one migration call**:

| Input state | Trigger | Output state | Side effect |
|---|---|---|---|
| no save bytes (`null`) | first launch / already evicted | `{ ok: true, kind: "fresh" }` | system 20 writes a new save; **must not hint "old progress was read"** |
| bytes parseable, version = CURRENT | launch | `{ ok: true, kind: "loaded" }` | none |
| bytes parseable, version < CURRENT | launch | `{ ok: true, kind: "loaded" }`, through the migration chain | new version written on next save |
| non-essential slice migration fails | launch | `{ ok: true, kind: "salvaged", recovered, lost, raw }` | system 20 says "some data could not be read back" |
| version > CURRENT | launch | `{ ok: false, reason: "unknown-schema-version", ... }` | **writes nothing**; system 20 says "please update" |
| bytes unparseable | launch | `{ ok: false, reason: "malformed-envelope", ... }` | **writes nothing**; system 20 offers an export |
| essential slice migration fails | launch | `{ ok: false, reason: "slice-migration-failed" / other, recovered, lost, ... }` | **writes nothing**; system 20 offers an export |
| state contains something unserialisable | commit / merge | blocking unit test fails (build time) | merge not allowed |

**Key property: either a complete success, or a salvageable success, or nothing changed at all.** No line leaves disk and memory inconsistent.

### Interactions with Other Systems

**Upstream: none.** It reads no system's data shape — it reads only the registry.

**Downstream (this system provides):**

| System | What it wants | What this system gives | Who owns the interface |
|---|---|---|---|
| **20 save-persistence** | turn state into bytes and bytes back into state; on failure know the reason and the original bytes | `encode(slices, meta) → EncodeResult`, `load(bytes \| null) → DecodeResult` | **this system owns the result shape**; 20 owns when to call, where to store, when `meta.savedAt` is written |
| **32 fastify-backend** | for cross-device, both ends must read the same save | `schemaVersion` + `sliceVersions` + the slice registry form the cross-end contract | this system owns the contract; 32 owns transport |
| **every system that owns a slice** | know which slice is theirs, its version, whether its absence matters | one row in the registry | each system supplies `make`/`parse`/`migrate`/`essential` and the slice's TS type; this system owns the **registry shape**, not any slice's **fields** |

**What this system does not do:**

- does not decide when to save (system 20)
- does not write `localStorage` or send HTTP (systems 20 / 32)
- does not define any slice's fields (each slice's owner)
- does not decide how offline advances (system 18)

**Relationship to the index C-4 contract**: the index says "this system owns the envelope, migration chain, slice registry and round-trip assertions, and **owns no slice's type**". This section lands inside that contract point by point — the registry stores the owner-supplied `make`/`parse`/`migrate` functions and an `essential` boolean, **with no field definitions**; slice TS types live in the slices' modules.

## Formulas

This system takes part in no game numbers, but it defines **three engineering constraints**, each with a computable boundary. Exceeding any of them is something the player feels, so they belong in the design spec.

### 1. Version verdict (replacing the old "step count" formula)

The version_verdict formula is defined as:

`verdict(stored, CURRENT) → kind` (a discriminated union, not a number)

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `stored` | unknown | — | save bytes | the save's `schemaVersion`; `null` (no bytes) is represented separately |
| `CURRENT` | int | 1–∞ | build-time constant (injectable in tests) | the current build's `schemaVersion` |

**Output:**
| Input | Result | Judgement |
|---|---|---|
| `stored = null` (no bytes) | `{kind:"fresh"}` | ✅ **null must be checked explicitly**; a naive `for (v=stored; v<CURRENT)` would run `migrate[null]` on `null` |
| `stored` not an integer (incl. `"3"`, `1.5`, `-1`, `NaN`) | `{kind:"malformed"}` | ✅ **the type check must be here, not elsewhere**: `"2" >= 1 && "2" < 3` is true, so a numeric guard would let a string through |
| `stored = 0` (bytes but version 0) | `{kind:"malformed"}` | ✅ versions start at 1 |
| `stored = CURRENT` | `{kind:"current"}` | ✅ normal case |
| `stored < CURRENT` | `{kind:"migrate", steps: CURRENT - stored}` | ✅ |
| `stored > CURRENT` | `{kind:"future"}` | ✅ cannot be negative, must not attempt migration |

> **`kind:"malformed"` IS C-3 stage 1's `reason:"malformed-envelope"`, not a second value (corrected 2026-12-29, review B-7).** The old draft said `kind:"invalid"`, but `invalid` is not a `FailureReason` member — F1 produced a verdict with no exit, while C-3 stage 1 and the Edge Cases write `malformed-envelope` for **the same inputs** (`"3"`, `1.5`, `-1`, `0`). They must be the same name and meaning: `verdict`'s `malformed` is mapped by the caller to `{reason:"malformed-envelope"}`, one to one.
>
> **`JSON.parse("null")` is `malformed`, not `fresh` (added by review SD).** The first row only guards JS `null` (no bytes = caller passes `null`), but the byte string `"null"` also parses to `null` — that is **bytes present, but the bytes are not an object**, so it is `malformed-envelope`. The test must be "the `bytes` the caller passed in is `null`" → `fresh`, not "the parse result is `null`" → `fresh`.

**The migration chain never expires.** With `CURRENT = 200`, a `v1` save runs 199 steps — **that is an acceptable cost, not a problem to fix.** But "millisecond-scale" is a claim **the contract must guarantee**, not an adjective: migration runs on the just-parsed object, **must not clone per step, must not re-serialise per step** (measured: shallow-copy per step ~0.05 ms; `structuredClone` per step ~220 ms; JSON round-trip per step ~102 ms). The contract is written into C-3, the budget into Tuning Knobs.

> **This was once written backwards.** The first draft scheduled "collapse old migrations once `CURRENT` passes a threshold, and reject overly old saves", reasoning "coming back after three months is this system's core fantasy" — **arguing for its own necessity with a mechanism that violates its core fantasy**. The CD-GDD-ALIGN self-check caught Section B and Section D contradicting each other on 2026-11-24; the collapse mechanism was deleted.
>
> If the chain ever does grow into a performance problem (a measured problem, not a theoretical worry), the right fix is **compressed migrations** — merging ten steps v1→v10 into one function that can join at any entry point (keeping every `from` entry point), rather than discarding old saves. **"Slow to read" and "cannot be read" are not the same class of problem.**

### 2. Save size as a fraction of the quota

The save_quota_ratio formula is defined as:

`ratio = save_chars / QUOTA_CHARS`

`save_chars = encode(slices, meta).bytes.length` (**UTF-16 code units**, not bytes)

`save_chars ≈ bagSize × item_bytes + Σ_other slices slice_chars`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `bagSize` | int | 0–60 | system 19 (bag cap) | number of items in the bag; **hard cap 60** |
| `item_bytes` | int | **~68** (no `spec`) / **~74** (`spec:null`) / **~124** (specified `spec`) | calculated (measured by system 19, `bag-cap.md:211`) | **code units** of one serialised item, shape `{baseId, rarity, ilvl, affixSeed, spec?}` — **the fifth field `spec` was added 2026-12-07** (system 13's sink writes `spec.kBoost`/`spec.alloc`, `item-and-affix-model.md:96`). The old draft wrote only 68, **omitting `spec`** (corrected 2026-12-29, review R-1); see Open Question 2 |
| `Σ_other slices slice_chars` | int | **~282** (measured 2026-11-24) | calculated | the **other 7** registered slices + envelope + `meta` (8 registered total, minus `bag` = 7). **Not the constant 174** (an old draft counted only 4 slices) and **not 2,600** (an erroneous value back-derived from 155 code units/item). The old draft said "all 8" — a miscount: 8 is the registry total, minus `bag` is 7 (corrected 2026-12-29, review SD) |
| `QUOTA_CHARS` | int | 5,242,880 | platform constant (5 MiB **code units**) | browsers count the quota in UTF-16 code units; tests may inject a smaller value |

**Output Range:** normal play **~0.090%** (full registry, bag full, `spec:null`; ~0.095% if every `spec` is specified; system 19's measured worst case is **0.147%**). This is the design intent — a save should be small enough never to be a problem.

**Example:** `bagSize = 60` → `60 × 68 + 282 = 4,362` code units (no `spec`); with `spec:null`, `60 × 74 + 282 = 4,722` code units = **0.090%** of 5,242,880. **Measured `encode` output is 4,421 code units** (the no-`spec` form, within 1.5% of the formula; the difference is the per-item separators).

**Boundary checks (measured by the implementation on 2026-11-24; `spec` forms added 2026-12-29):**
| `bagSize` | `save_chars` (measured) | `ratio` | Judgement |
|---|---|---|---|
| 0 | 282 | 0.0054% | ✅ an empty bag still pays the full-registry fixed overhead |
| **60 (cap, no `spec`)** | **4,421** | **0.084%** | ✅ normal-case lower bound |
| **60 (cap, `spec:null`)** | **~4,722** | **0.090%** | ✅ normal case (every item carries the optional field) |
| **60 (cap, worst: every `spec` specified)** | **~7,722** | **0.147%** | ✅ system 19's measured upper bound (`bag-cap.md:211`) |
| 1,000 | ~68,300 | 1.3% | ⚠️ still writable without a cap, but the design has drifted from intent |
| 14,774 (measured item count for a 7-day absence) | **1,019,687** | **19.45%** (by code unit) / **39%** (if the browser counts bytes) | ❌ near the quota, **the write will fail** |

> **"Normal-case upper bound" means the worst form, not the best (corrected 2026-12-29, review R-1).** The old table listed only 0.084% (no `spec`), treating a **lower** bound as the normal upper bound; system 19 has measured the worst case at 0.147% (all 60 items with a specified `spec`). The conclusion is unchanged (all well under the 1% gate), but "normal play ~0.084%" only holds if no item ever carries `spec` — and `spec:null` is present on **every** item. AC26's gate therefore stays `< 0.01`, but the baseline it should be judged against is 0.147%.

**Unit discipline:** if a target browser counts the quota in **bytes** (two bytes per UTF-16 unit), every ratio in the table **doubles** and the 14,774 row goes from 19.45% to 39% — the conclusion is the same (near the quota) but the numbers double. **Before implementation, write a string of known size in each of the three target browsers and pin down the nature of `QUOTA_CHARS`**; until then the table is stated in code units.

**This table is the quantified reason this system exists.** The concept records that a 7-day absence produces 14,774 items; with an uncapped bag the save would grow to nearly a fifth of the quota, and would fail once other same-origin tabs compete for it — and a `localStorage` write failure is **an uncaught exception** (`setItem` throws `QuotaExceededError`, which most code does not catch), so the player thinks it saved when it did not.

**So this system has an acceptance criterion: `ratio < 1%` when `bagSize ≤ 60`.** The bag cap (system 19) is the enforcer of that constraint; this system only makes it testable.

### 3. Round-trip guard coverage

The roundtrip_coverage formula is defined as:

`roundTrip(slices) → { ok: boolean, side: "clone" | "json" | "prototype" | null, error?: string }`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| the three checks | bool | true/false | calculated | `structuredClone` does not throw, JSON round-trip `toStrictEqual`, prototype walk all pass |

**Output:** a discriminated result, **not a boolean** — it must be able to say which side failed (AC 15 depends on this). `BigInt`/circular makes the JSON side throw; `roundTrip` catches it and returns `{ ok: false, side: "json" }`, **without bubbling up**.

**Why three, not two** (a measured asymmetry):

| Content | `structuredClone` | `JSON` | prototype/strict equal | consequence of running only sc + `toEqual` |
|---|---|---|---|---|
| function | throws ✅ | silently dropped ❌ | — | caught |
| `Map` / `Set` | kept ✅ | flattened to `{}` ❌ | — | **not caught, data already corrupted** |
| `Date` | kept ✅ | flattened to a string ❌ | — | **not caught, type already lost** |
| key with `undefined` value | kept ✅ | key dropped ❌ | — | **not caught, key vanishes** |
| **class instance** | **succeeds (strips prototype)** | drops methods | **only here ✅** | **both pass, methods silently lost** |

A state holding a `Map` passes `structuredClone`; a state holding a class instance passes `structuredClone` **and** `toEqual`. **Running only the first two misses it, and running only `structuredClone` + `toEqual` misses exactly the failure the concept names.**

## Edge Cases

**Validation order (a direct consequence of the C-3 pipeline)**

- **If `stored > CURRENT` and `slices` is also malformed**: **version first, shape after** (stage 2 precedes stages 4/5). The player gets "please update" rather than "save corrupt" — the two sentences mean the opposite, so the order must be fixed.
- **If `schemaVersion` is missing, negative, fractional, a string, or `0`**: `malformed-envelope`. No fallback to "assume the oldest version" — that would migrate a corrupt save as v1 and produce a plausible-looking wrong state. **`"3"` is a string, not an integer**, and must be rejected at this stage.
- **If `schemaVersion` is `NaN`**: `JSON.stringify(NaN)` writes `null`, which reads back as `null` and goes down `malformed-envelope`. **Tests must cover it explicitly**; it is the JSON layer's silent conversion.
- **If the save envelope has a top-level key other than the fourth** (a future client's `revision`): `malformed-envelope`. The envelope accepts only C-1's four keys.

**Save and launch**

- **If there is no key at all in `localStorage`**: `{ ok: true, kind: "fresh", state: make all slices }`, **not treated as "migrating v0"**. **This is the shared path for first launch and eviction, which are indistinguishable from the bytes** — this system cannot tell them apart and honestly returns `fresh`. System 20 **must not** say anything on `fresh` like "welcome back" that implies restored progress.
- **If the save was evicted by the browser (Safari ITP ~7 days / pressure eviction)**: identical to the previous case (no bytes → `fresh`). **This system is not responsible for detecting it** — detection can only come from the storage layer (`navigator.storage.persist()`, export reminders), i.e. systems 20/32.
- **If `stored > CURRENT`**: `unknown-schema-version`, **writes nothing**. System 20 says "please update the client". **The export must come before "please update"**: a future-version save is the newest and most valuable save in the field, and a single deployment rollback could make it unreadable forever.

**Slices and the registry**

- **If a key in `slices` is still outside the closed set after the envelope chain**: `unregistered-slice`, **rejected wholesale**. Not ignored, not dropped, and **not salvaged** — an unregistered key has no `essential` declaration, and it is almost always the developer error "someone added data without registering it", not discardable gameplay data.
- **If a registered slice is absent from `slices`**: `make()` generates it — not an error. When a new version adds a slice, old saves naturally lack it.
- **If `slices` or `sliceVersions` is an array, a string or `null`**: `malformed-envelope`.
- **If some slice's `sliceVersions[key] > registered version`**: `slice-future-version`, **rejected wholesale whether or not that slice is `essential`** — salvaging it would let system 20 overwrite newer data on the next save, which is exactly the path C-4's "writes nothing" exists to prevent.
- **If a slice's content has the wrong shape (e.g. `slices.bag = 42`)**: `parse` rejects it as `slice-malformed`, rather than letting system 19 crash in its own code.
- **If two slices register the same `key`**: `createRegistry(defs)` returns `{ ok: false, reason: "duplicate-slice-key", key }` — **not a module-load throw** (Open Question 5 is settled).
- **If the registry rejects a key or a migration table**: `createRegistry` returns a named failure, of three kinds: `duplicate-slice-key`, `invalid-slice-key` (an empty key, or one of `__proto__`/`constructor`/`prototype` that would pollute a plain object's prototype), `invalid-migration-key` (`migrate`'s keys do not satisfy `1 ≤ from < version`, or the slice's `version < 1`). All at build time, not on the load path.
- **If a registered slice is absent from `slices`**: `make()` generates it — **that slice counts as "default fill", not as `recovered`** (nothing was recovered). If `make()` throws: an `essential` slice → `slice-malformed`; a non-essential slice → recorded as `lost`, not placed in `state`.

**Migration execution**

- **If an envelope-chain or slice migration function throws**: catch it and wrap it as `envelope-migration-failed` / `slice-migration-failed`. **Do not bubble the exception up** — an uncaught exception on `src/main.ts`'s startup path becomes a black screen (`index.html` background `#000`), and the player sees only "the game is broken".
- **If the chain produces an intermediate state missing a required slice**: validate no intermediate state, only the **final state**. An intermediate state is an implementation detail of migration.
- **If a chain step is the identity function**: allowed, but not registered. `migrate[n]`'s keys must satisfy `1 ≤ n < version`.
- **If a state passes migration but fails the round-trip guard**: **a build-time failure**, not runtime. The guard exists as a blocking unit test, and **must run over each registered slice's `make()` and `freshState`**, otherwise "a registered slice cannot contain anything unserialisable" is an assertion, not a guarantee.
- **If a migration function's output contains something unserialisable**: the unit tests' fixtures cannot constrain a migration's **output**. So an **explicit migration fixture table** is needed (each migration registered as `{input → expectedOutput}`), running `roundTrip` on each `expectedOutput`. **The old draft's "run `roundTrip(output)` over every registered migration function" is unimplementable** — a migration takes `unknown`/`SaveFile` and declares no input domain, so a test cannot enumerate its outputs. The fixture table is that domain and must be registered explicitly (corrected 2026-12-29, review B-5).

**Concurrency and repetition**

- **If two tabs open an old and a new version of the game at once**: the new version writes `stored > CURRENT`, and the old version rejects it on read and writes nothing. **This system's guarantee is "writes nothing"**; "the old version cannot be played until the player updates" is the **caller's UX choice** (`src/main.ts` / system 20 may switch to a read-only session plus an export first), not this system's trade-off. For a web deployment, "update" is usually a refresh; the genuinely expensive case is **rollback** (see C-4's deployment constraint).
- **If the page closes while a save is being written**: a single-key `setItem` is atomic (an implementation guarantee, not a standard transaction). **This is one reason JSON is a single one-shot quantity** — cross-key writes are no longer atomic.

**Capacity**

- **If `setItem` throws `QuotaExceededError`**: system 20's failure path. This system's F2 gives it a testable precondition: **0.147% (worst form, every `spec` specified)**, normal 0.084–0.090% at `bagSize ≤ 60`. **The old draft said "~0.23%", which matches neither F2's 0.084%, nor AC26's 0.084%, nor `bag-cap.md`'s 0.147% — a leftover typo (corrected 2026-12-29, review R-2).** **The quota is shared per origin**: other keys and tabs of the same site compete, **other sites do not** (different origin). Safari private browsing / storage disabled throws on the first `setItem` (effective quota ≈ 0); that is a separate Edge Case owned by system 20.
- **If the save exceeds 1 MB**: record one diagnostic. At the 60-item cap, 1 MB is about **237×** the headroom (measured full save 4,421 code units; it would take 15,000+ items to reach 1 MB), so it **can only be triggered by a bug** (someone added an unbounded array), not an early signal of "design drift". **The real drift sentinel is per-slice entry count** (report when bag hits 61) — see Tuning Knobs.

## Dependencies

**Upstream: none.**

**Downstream:**

| System | Status | Dependency nature | Interface | Who owns |
|---|---|---|---|---|
| **20 save-persistence** | **designed** (`save-persistence.md`) | **hard** — without this system there is no way to turn state into storable bytes | `encode(slices, meta) → EncodeResult`<br>`load(bytes \| null) → DecodeResult` | this system owns the result shape; 20 owns call timing, storage location, `meta.savedAt`. 20 already lists 1 as a hard upstream (`save-persistence.md:11`) |
| **32 fastify-backend** | undesigned (Beta) | **soft** — cross-device needs the same contract, but single-machine play does not need 32 | `schemaVersion` + `sliceVersions` + the registry form the cross-end contract | this system owns the contract; 32 owns transport and auth |
| **every system that owns a slice** (2, 8, 11, 13, 16, 20) | **designed** | **hard** — every slice must be registered | one registry row `{key, version, essential, make, parse, migrate}` | each system supplies functions and TS types; this system owns the registry's **shape** |

### What this system explicitly does not depend on

- **18 offline-simulation** — index C-3 specifies `20 save-persistence ← 1, 2`, **not ← 18**. If this system depended on 18, persistence would depend on the hardest system in the whole project, and the export/import button would be blocked by it.
- **19 bag-cap** — this system **references** the bag cap 60 in F2, but that is "referencing a known value to compute the quota ratio", not a data dependency.

### Obligations handed to system 20 (written here so 20 inherits them)

- `encode` + `setItem` ≤ 2 ms p99 (bag full); **at most one save per player decision; no saving inside the 60 Hz loop**.
- On any `ok: false` or `salvaged`: offer the export first, then prompt; if `createRegistry` fails on the startup path, render a visible diagnostic rather than letting the app go black.
- `meta.savedAt` is written by 20 before `encode` (this system's `encode` is a pure function).

### Bidirectional-consistency to-do

**32 has no GDD yet, so "depended on by 1" cannot be recorded on its side; 20 is designed and already lists 1 as a hard upstream (`save-persistence.md:11`).** 32's back-reference must be written when its GDD lands, otherwise `/review-all-gdds` will report it as one-directional. **2026-12-29: the old draft named both 20 and 32 as missing; 20's back-reference already exists, so this section is corrected to the actual state (review R-3).**

## Tuning Knobs

The knobs here are **engineering thresholds**, not game design values. Their `Source` is `constant` or a test injection, not `data file` — the old draft's rule "only `Source: data file` counts as a knob" produced zero knobs and has been changed.

| Knob | Default | Safe range | If too high | If too low | Owner |
|---|---|---|---|---|---|
| `save_diagnostic_size_chars` | **1,048,576** (1 MiB code units) | 262,144–4,194,304 | a bug-triggered oversized save goes unnoticed until the write fails | a normal save (~12K code units) is falsely reported, noise | **this system** (in `encode`'s returned `diagnostics`) |
| `decode_migrate_budget_ms` | **10** (p99, mid-range phone, bag full) | 5–50 | stutter is let through | a normal migration is falsely reported | **this system** (set after Stage A measurement) |
| `bag_cap` | **60** | — | **not this system's knob** | — | **owned by system 19**; this system only references it for the quota ratio |
| `localStorage_quota` | **5,242,880** | — | not a knob | — | **platform constant**; tests may inject a small value to exercise the over-quota path |

**The real drift sentinel is not the byte count, it is per-slice entry count.** At the 60-item cap the 1 MB threshold takes ~237× to trigger; whereas "bag has 61 items" or "some slice's entry count exceeds its design cap" is already in the state and is a far earlier warning. System 19 / each slice's owner should report that on their side; this system only attaches entry-count diagnostics in `encode`.

**No interacting knob pairs.** The remaining two thresholds do not affect each other. If `bag_cap` is raised to the thousands, `save_diagnostic_size_chars` will start false-reporting — record it here when that happens.

> **This system has no "design feel" knobs.** It changes no player-perceptible number, pacing or feedback.

## Visual/Audio Requirements

**None.** This system produces no visual or audio output during normal operation.

The only time it can appear on screen is **when it fails** — and then what the player sees is **system 20's** prompt interface, not this system's. This system hands `kind`/`reason`/`raw` to 20.

"None visually" is not an omission, it is a constraint: **if this system ever starts producing anything, the boundary has been crossed.**

## Game Feel

**None.** This system has no feel to speak of — it is not something the player operates, and it takes part in no real-time loop.

**The main term of launch wait is not migration.** Launch is `load → migrate → offline → summary` (index C-3); this system contributes only `load+migrate`, measured at about 0.5 ms with the bag full (parse ~0.43 + migration ~0.05), **not the wait the player feels**. That stretch belongs to system 18's offline simulation (concept measured 200–800 ms). This system's obligation is **not to make that wait longer**; the budget is in Tuning Knobs.

## UI Requirements

**None.** No interface. See Visual/Audio and Dependencies' "what this system does not do".

**📌 UX Flag** not applicable — this system contributes no screen or HUD element.

## Cross-References

| Cited here | Location | What it says |
|---|---|---|
| `design/gdd/systems-index.md` | Contracts § **C-4** | this system's boundary comes from that contract: "owns the envelope, migration chain, registry, round-trip assertions, and **owns no slice's type**". The slice-ownership table is also in that section (not the Dependency Map) |
| `design/gdd/systems-index.md` | Contracts § C-3 | `20 save-persistence ← 1, 2`, **not ← 18**; launch orchestration (load → migrate → offline → summary) belongs to `src/main.ts` |
| `design/gdd/game-concept.md` | Pillar 1 | "death is not the cost, retreat is, **and it never costs the character**" — this GDD's `salvaged` and C-4 are its concrete form at the error-handling layer |
| `design/gdd/game-concept.md` | Pillar 2 | "the game advances while you are away" — the text Player Fantasy quotes |
| `design/gdd/game-concept.md` | Technical Considerations | the `structuredClone` round-trip assertion is listed as an MVP insurance item; the integer-seconds rule; the existing risk of `JSON.stringify` dropping methods; **Safari ITP ~7-day eviction** (the source of Player Fantasy's duration limit) |
| `design/gdd/game-concept.md` | Open Questions § settled 2026-11-24 | bag cap 60, 14,774 items in 7 days — F2's two inputs |
| `docs/engine-reference/web/breaking-changes.md` | §TS 5→6/7 | TypeScript 7.0 is a native compiler with no JS API — the registry must not rely on type-layer code generation. **The registry row's shape** (`{key, version, essential, make, parse, migrate}`) can be checked with `satisfies` inside `src/`, covered by `tsc --noEmit`; **but chain completeness `keys ⊇ {1..CURRENT-1}` is not expressible in the type layer** (`CURRENT` is injected, it is a numeric range) — it is a runtime check returning `migration-chain-incomplete` on the load path (see C-3). |
| `.claude/rules/design-docs.md` | — | this section is required (Dependencies names other GDDs) |

**This system cites no other GDD's formula or numeric definition.** It cites `bag_cap = 60` (and `bag-cap.md`'s measured item code units 68/74/124) for the quota-ratio computation, whose authoritative source is system 19 (**designed**: `bag-cap.md`, whose `BAG_CAPACITY` entry in the registry references this system); this GDD records only the reference.

## Acceptance Criteria

All are **Logic** type (AC 25–26 are **Integration/contract** type), located in `tests/unit/state-envelope/` (Web test root per `.claude/docs/directory-structure.md`; named `[module].test.ts`). Contract tests go in `tests/unit/state-envelope/contract.test.ts`. AC28 is a **compile-time type test**, covered by `yarn test:typecheck`, not by `vitest run`. **This system has no Visual or UI acceptance criteria** — it is invisible. **No unit test may touch `localStorage`** (Vitest runs in node, no jsdom; and storage is system 20's boundary).

### Envelope and registry (C-1, C-2)

1. **GIVEN** `codec = createCodec({ registry, envelopeChain: ENVELOPE_MIGRATIONS, current: 3 })` (**the single constructor signature**: object argument, field `envelopeChain`, matching `src/game/save/codec.ts:54`) and `state = { rng: { cursor: 1 } }` (slice key `rng`, `rngCursor` is a field inside it), `meta = { savedAt: 0, gameBuild: "t", tickHz: 1, seed: 12345, affixAlgoVersion: 1 }` (**five fields, required after C-7**), **WHEN** `const r = codec.encode(state, meta); if (!r.ok) throw new Error(r.reason); JSON.parse(r.bytes)` (**narrow the union before reading `.bytes`** — `EncodeResult` is a discriminated union, see C-5), **THEN** the top-level keys are exactly `["meta","schemaVersion","sliceVersions","slices"]` and `schemaVersion === 3` (integer). **The old fixture had three errors: `createCodec(registry, ENVELOPE_MIGRATIONS, 3)` is positional (the code takes an object), `tickHz: 60` (the MVP writes `1`, see the meta table and architecture line 395), and it read `.bytes` off a non-narrowed union (corrected 2026-12-29, review B-1/B-3/R-4).**
2. **GIVEN** a **real registry** (row count = the 8 `SLICE_KEYS` members) and `bytes = codec.encode(freshState(), meta)`, **WHEN** `codec.load(bytes)`, **THEN** `Object.keys(result.state).sort()` deeply equals the sorted 8 `SLICE_KEYS`; **AND** `JSON.parse(bytes).sliceVersions` deeply equals `{ each key: that row's registered version }`. **The old draft said "a registry with exactly 4 rows" — the closed set is 8, the C-1 example is 3, so the fixture contradicted itself and was not bound to `SLICE_KEYS` (corrected 2026-12-29, QA review).**
3. **GIVEN** bytes `R` whose `slices` contains an unregistered slice `"newThing"`, **WHEN** `codec.load(R)`, **THEN** `result` matches `{ ok:false, reason:"unregistered-slice", slice:"newThing", raw:R }`; **AND** two consecutive calls return deeply equal results (a pure function, standing in for "disk unchanged").

### Migration chain (C-3, F1)

4. **GIVEN** `createCodec({ registry, envelopeChain: {1:spyA, 2:spyB}, current: 3 })` (object argument; **the field is `envelopeChain`, not `envelopeMigrations`**) and bytes with `schemaVersion:1`, **WHEN** `load`, **THEN** `spyA` is called once, `spyB` once, `spyA` before `spyB`, and `result.ok === true` (corrected 2026-12-29, review B-1).
5. **GIVEN** an envelope chain `1→2` that throws, **WHEN** `load`, **THEN** `2→3` is not called, and it returns `{ ok:false, reason:"envelope-migration-failed", from:1, to:2, raw }`.
6. **GIVEN** slice `run`'s `migrate[1]` throws, **WHEN** `load`, **THEN** it returns `{ ok:false, reason:"slice-migration-failed", slice:"run", from:1, to:2, raw }`.
7. **GIVEN** bytes with `CURRENT = 3` and `schemaVersion = 2`, **WHEN** `load`, **THEN** **only** `ENVELOPE_MIGRATIONS[2]` is called, once, and `ENVELOPE_MIGRATIONS[1]` zero times (**name the envelope chain** so it is not confused with the slice `migrate[2]`; corrected 2026-12-29, QA review).
8. **GIVEN** `schemaVersion = 7`, `CURRENT = 3`, **WHEN** `load`, **THEN** no migration runs, and it returns `{ ok:false, reason:"unknown-schema-version", stored:7, current:3, raw }`.
9. **GIVEN** a registered slice missing from the save, **WHEN** `load`, **THEN** that slice is filled by `make()`, `migrate` is not called, and `ok: true` (**not** `unregistered-slice`).
10. **GIVEN** some slice's `sliceVersions[key] = 3` while its registered `version = 2`, **WHEN** `load`, **THEN** it returns `{ ok:false, reason:"slice-future-version", slice, stored:3, registered:2, raw }`.

### Failure paths and salvage (C-4)

11. **GIVEN** bytes with `schemaVersion` = `null` (a `NaN` written by JSON), **WHEN** `load`, **THEN** `malformed-envelope`, and **not** treated as v1.
12. **GIVEN** `slices` is an array, a string or `null`, **WHEN** `load`, **THEN** `malformed-envelope`.
13. **GIVEN** `schemaVersion` is `"3"` (string), `1.5`, `-1` or `0`, **WHEN** `load`, **THEN** `malformed-envelope`.
14. **GIVEN** `slices.bag = 42` while `bag` is registered, **WHEN** `load`, **THEN** `{ ok:false, reason:"slice-malformed", slice:"bag", raw }`.
15. **GIVEN** any failure path (any of 3, 5, 6, 8, 10–14), **WHEN** `load(R)`, **THEN** `result.raw === R` (strict string equality, whitespace preserved).
16. **GIVEN** an `essential:false` slice's migration fails and the others are intact, **WHEN** `load`, **THEN** `{ ok:true, kind:"salvaged", lost:[that slice], recovered:[the rest], raw }`, and that slice's value equals `make()`.
17. **GIVEN** an `essential:true` slice's migration fails, **WHEN** `load`, **THEN** `ok:false` and the result still carries `recovered`/`lost`.
18. **GIVEN** `createRegistry([A, A])` (duplicate key), **WHEN** called, **THEN** it returns `{ ok:false, reason:"duplicate-slice-key", key:"a" }` (**not** an exception).

### Round-trip guard (C-5, F3)

19. **GIVEN** `slices = { f: () => 1 }`, **WHEN** `roundTrip(slices)`, **THEN** `{ ok:false, side:"clone" }` (no throw).
20. **GIVEN** `slices = { m: new Map([["a",1]]) }`, **WHEN** `roundTrip`, **THEN** `{ ok:false, side:"json" }` (`structuredClone` would pass).
21. **GIVEN** something containing a `Date`, a key with an `undefined` value, and a `NaN`, **WHEN** `roundTrip`, **THEN** all give `side:"json"`.
22. **GIVEN** `slices = { b: new Boss() }` (method on the prototype), **WHEN** `roundTrip`, **THEN** `{ ok:false, side:"prototype" }` — the path that both `structuredClone` **and** `toEqual` would let through.
23. **GIVEN** a state containing a `BigInt` or a circular reference, **WHEN** `roundTrip`, **THEN** it does not throw and returns `{ ok:false, side:"json", error }`; **AND** `codec.encode` returns `{ ok:false, reason:"unserializable" }`.
24. **GIVEN** a legal pure state (numbers/strings/booleans/arrays/plain objects), **WHEN** `roundTrip`, **THEN** `ok:true`.
25. **GIVEN** `freshState()` and **every registered slice's** `make()`, **every envelope migration** `ENVELOPE_MIGRATIONS[v](validFile(v))` (v ∈ [1, CURRENT)), and **every slice migration** `def.migrate[f]`'s output, **WHEN** `roundTrip(...)`, **THEN** all `ok:true`. **The non-vacuity guard is half of this**: first assert `registeredKeys(realRegistry).length === 8` and `Object.keys(ENVELOPE_MIGRATIONS).length === CURRENT - 1` — otherwise on a 3-row stub this **passes vacuously** (the state of `codec.test.ts:429`) (corrected 2026-12-29, QA review).

### Capacity (F2)

26. **GIVEN** `slices` built from the real registry plus 60 real-shaped items `{baseId, rarity, ilvl, affixSeed, spec?}` (**test both `spec` forms: all `spec:null` and all specified**), **WHEN** `const r = codec.encode(...); if (!r.ok) throw; r.bytes.length / QUOTA_CHARS`, **THEN** `< 0.01` (**worst form 0.147%, 6.8× gate headroom** — not the 12× the old draft claimed, which used 0.084%). **The 1% gate is a drift floor, not a target**: the target is `< 0.002` (≤10,486 code units, about 2.3× measured), which catches a 2× regression. (Re-run once system 3 fixes the item shape; corrected 2026-12-29, review R-1 + QA review.)
27. **GIVEN** `bagSize = 0`, **WHEN** computing the quota ratio, **THEN** the ratio is `> 0` and `< 0.001` (measured 0.0054%, the full-registry fixed overhead of 282 code units).

### Cross-system contract (with 20 save-persistence)

28. **GIVEN** the `FailureReason` union, **WHEN** writing a stub consumer with an exhaustive `switch`, **THEN** every member exposes `raw`; `slice-migration-failed`/`slice-future-version`/`slice-malformed` expose `slice`; `unknown-schema-version` exposes `stored`/`current` — **without** knowing the migration implementation. **This is a compile-time type test, not a Vitest runtime test**: `expectTypeOf` is a runtime no-op under `vitest run`, and `test:unit` does not typecheck. It is covered by the `yarn test:typecheck` (`tsc --noEmit -p tsconfig.test.json`) gate and must be **named as a check item of that command** (corrected 2026-12-29, QA review).
29. **GIVEN** a `FakeStore` (in-memory `{getItem,setItem}`) and a JSON-safe `slices` with a five-field `meta`, **WHEN** `store.setItem("k", r.bytes)` (`r = codec.encode(slices, meta); if (!r.ok) throw`) then `codec.load(store.getItem("k"))` (**the API is `load`; no `decode` exists in this code**), **THEN** `result.ok === true` **and** `result.state` is deeply equal to the original `slices` (`toEqual`, not reference equality). **Does not touch real `localStorage`.** (Corrected 2026-12-29, review B-2 + QA review.)

### Pipeline order and chain completeness (C-3, added 2026-12-29)

30. **GIVEN** bytes `R` that **both** have `schemaVersion = 7` (> `CURRENT = 3`) **and** an array for `slices` (malformed shape), **WHEN** `codec.load(R)`, **THEN** it returns `{ ok:false, reason:"unknown-schema-version", stored:7, current:3, raw:R }` — **not** `malformed-envelope`. The version verdict (stage 2) runs before shape validation (stages 4/5); the player must see "please update", not "save corrupted" (the Edge Cases already wrote this rule, but the old draft had no AC for it).
31. **GIVEN** `CURRENT = 3` and `ENVELOPE_MIGRATIONS` missing `2→3` (only `1→2`), **WHEN** `load` bytes with `schemaVersion:1`, **THEN** it returns `{ ok:false, reason:"migration-chain-incomplete", from:2, to:3, raw }`, and `1→2` has already run (the chain stops at the hole, it does not skip). **This is the real test of C-3's completeness invariant** — tested on the load path, not by a module-load assertion (B-9).
32. **GIVEN** `CURRENT = 3` and `createRegistry` receives a row whose `migrate` key is `0`, **WHEN** `createRegistry` is called, **THEN** it returns `{ ok:false, reason:"invalid-migration-key" }` — covering this one of the three registry rejections the Edge Cases list (the old draft only had AC18 testing `duplicate-slice-key`).

### Uncovered (recorded honestly)

- **Two-tab concurrency** has no standalone unit test — it depends on a real two-tab environment. **This is a known gap, marked as an integration test** (Playwright two pages: A writes v3, B built at v2 loads → assert `ok:false` and B never writes throughout). Stage B.
- **Safari ITP eviction** cannot be simulated in a unit test; belongs to system 20's manual/device verification.

## Open Questions

| # | Question | Impact | Owner | When resolved |
|---|---|---|---|---|
| 1 | **the migration chain never expires, but nobody knows how long it will get.** `CURRENT = 3`. At 4 versions a year, in three years `CURRENT ≈ 15`. **The real problem is not speed but maintenance cost**: every version maintains all old `migrate`s and their tests. | the fix is **compressed migrations** (keeping every `from` entry point), not discarding old saves; compression loses per-version testability and needs property tests on the compression boundary instead. | this system | re-estimate **when the version count exceeds 10**. Not a Stage A problem. |
| 2 | **`item_bytes` and `Σ_other slices = 282` were measured on the current implementation on 2026-11-24**, with the item shape `{baseId, rarity, ilvl, affixSeed, spec?}`, and the registry rebuilt from 8 empty slices (not real slice content). **2026-12-29: `spec` is now in F2's variable table** (68 / 74 / 124 forms, measured by system 19), but `Σ_other slices = 282` is still the empty-slice rebuild — real slice content (8 equip slots, chest queue, progression history) takes more space. | both inputs to `save_quota_ratio` will change; the current conclusion (worst 0.147%, <1% gate) is robust to moderate deviation with 6.8× headroom, but not to "some slice is unbounded". | after system 3 is finalised | recompute AC 26 with a real `sample()` once system 3's GDD is written. |
| 3 | **two-tab concurrency has no automatable verification** (see the AC uncovered items). | the old-version-overwrites-new-version path **is not protected by a test**. | this system + system 20 | needs Playwright two pages, Stage B. |
| 4 | **`meta.gameBuild`'s purpose is undecided.** Currently written but never read. | if never read it is a dead field; if read it needs a "build mismatch" rule. | this system | decide when writing system 20 or 32. |
| 5 | ~~registry-validation failure behaviour undefined~~ **settled 2026-11-24: `createRegistry` returns `{ok:false, reason:"duplicate-slice-key"}`, rendered as a visible diagnostic by `src/main.ts`.** A module-load throw would black-screen and could not be caught from `main.ts`, so it was dropped. | — | this system | closed. |
| 6 | **`CURRENT` monotonicity is a deployment constraint with no mechanism to enforce it.** A rollback that lowers `CURRENT` locks out every player. | needs a release-process constraint (rollback must ship forward or carry a down-version shim); CI/release, not this system's code. | devops + this system | land it when the Stage A release process is written. |
| 7 | **the `progression` slice's version bump (three → four fields, `cleared`) is decided, but the slice registry (`make`/`parse`/`migrate: { 1: … }`) has not yet landed in code.** This is system 16's X5, raised and confirmed by system 16's re-review on 2026-12-07; the migration logic is simple (add `cleared: false`), but the slice-registry code is system 1's implementation and must be written together with this system's other slices. | if omitted, an old save reading floor 15 would misjudge it as cleared (`cleared` must never be inferred from `floor>=15` when absent). | this system (implementation phase) | land it with the `progression` slice registry, no earlier than system 16's final `Approved`. |
