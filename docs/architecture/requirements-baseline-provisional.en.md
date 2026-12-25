# Technical Requirements Baseline (Provisional)

> **Status**: PROVISIONAL · **Created**: 2026-12-24 · **Engine**: Web (Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1 / Vue 3.5.46)
> **Written by**: `/create-architecture` Phase 0b (context load), stopped before Phase 1.
> **Bilingual pair**: `requirements-baseline-provisional.md` (Chinese)

---

## §0 Document Status

| Field | Value |
|---|---|
| **Run that produced this** | `/create-architecture` 2026-12-24, stopped after Phase 0 |
| **Why it stopped** | `design/gdd/gdd-cross-review-2026-12-24.md` returned **FAIL** (14 blockers) and states verbatim: "**must not enter `/create-architecture`**" |
| **User ruling** | 2026-12-24: "write nothing, fix the design first" |
| **Does `architecture.md` exist?** | **No.** This file is not an architecture document and does not replace one |
| **TR registry state** | `docs/architecture/tr-registry.yaml` has `requirements: []` — **all 452 IDs below are provisional**; `/architecture-review` issues the permanent ones |
| **ID stability** | IDs were numbered by this run as `<system-filename-stem>-NNN`. A re-run **renumbers them**, so stories must not cite them as permanent |

**What this file is**: a flat table of the architecture-driving requirements across the 23 MVP GDDs, plus a register of where they fail to meet. Its purpose is to let whoever fixes C-2 see which TRs their change consumes. It is Phase 0b's output; it just never reached Phase 1.

**What this file is not**: no layers, no module ownership, no interface shapes, no ADR audit. Those four are exactly what the FAIL blocked.

---

## §1 Extraction Method

From each of the 23 MVP GDDs, only five sections were read: `## Summary`, `## Detailed Design`/`## Detailed Rules`, `## Formulas`, `## Dependencies`, `## Tuning Knobs`. **Never in full** — together these files are about 1 MB, and a full read drowns "what is architectural" in balance prose.

**Inclusion test (strict)**: a type another module must consume or produce; a function signature or call contract (including "pure", "no RNG", "must not be called by X"); ownership of mutable state ("sole writer of slice Z"); a save-format obligation; a determinism / ordering / timing constraint; a performance constraint; a required engine capability; state that must survive save/load.

**Excluded**: narrative intent, player fantasy, balance rationale, "should feel X", acceptance criteria that only assert a number.

**Not covered**: systems 23–24 (lantern-rendering, isometric-scene) and 26–32 are **undesigned** — no GDD to extract from. They are outside the 452 and outside this baseline's scope. 25 is designed and is covered.

---

## §2 The Baseline — 452 Requirements Across 23 Systems

> Evidence is `file:line`. Extraction date: 2026-12-24.

### System 1 — `state-envelope-and-migrations` (27)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-state-envelope-and-migrations-001 | The save is a single JSON object `SaveFile = {schemaVersion, sliceVersions, slices, meta}` with exactly these four top-level keys; `schemaVersion` is a monotonically increasing integer starting at 1 | Save/Load | state-envelope-and-migrations.md:62 |
| TR-state-envelope-and-migrations-002 | `SliceMap` (the `slices` table) is the runtime state; no runtime holder keeps a `SaveFile` — `decode` splits it on read | Save/Load | :80 |
| TR-state-envelope-and-migrations-003 | `encode(slices, meta)` is pure, stamps `schemaVersion = CURRENT` and each slice's `sliceVersions` entry, and returns `EncodeResult`, never a bare string | Save/Load | :84 |
| TR-state-envelope-and-migrations-004 | `load(bytes \| null) -> DecodeResult` is the only read entry point and returns a `SliceMap`, not a `SaveFile` | Save/Load | :84 |
| TR-state-envelope-and-migrations-005 | A slice registry row is `{key, version, essential, make, parse, migrate}`; `make`/`parse` are mandatory, `essential` is the owner's declaration, `migrate` keys satisfy `1 ≤ from < version` | Save/Load | :91 |
| TR-state-envelope-and-migrations-006 | A slice's `version` is independent of `schemaVersion`; bumping one slice needs no envelope bump | Save/Load | :102 |
| TR-state-envelope-and-migrations-007 | `decode` calls each row's `parse(raw) -> T` and maps a shape violation to `slice-malformed`; a slice may not defer shape validation to its consumer | Save/Load | :105 |
| TR-state-envelope-and-migrations-008 | Slice keys are a build-time closed set `SLICE_KEYS` = `{rng, equip, bag, essence, progression, levels, chests, session}`; one system per slice; field names inside a slice are not slice keys | Save/Load | :112 |
| TR-state-envelope-and-migrations-009 | Ownership is fixed: `rng`→2, `equip`→8, `bag`→19 (item shape by 3), `essence`→13, `progression`→16, `levels`→7/12, `chests`→11, `session`→20; each owner supplies `make`/`parse`/`migrate`/`essential` | Persistence | :114 |
| TR-state-envelope-and-migrations-010 | The envelope must not read or interpret any slice's internal fields; it only transports them | Save/Load | :73 |
| TR-state-envelope-and-migrations-011 | `decode` runs a fixed six-stage pipeline — parse → validate → version verdict → envelope chain → slice-key registry check → slice migration plus absent-slice `make()` — and the order may not change | Save/Load | :136 |
| TR-state-envelope-and-migrations-012 | `ENVELOPE_MIGRATIONS: Readonly<Record<number,(f: SaveFile)=>SaveFile>>` is a name distinct from a slice's `migrate`; at module load its keys must cover `{1..CURRENT-1}` or the module fails `migration-chain-incomplete` | Save/Load | :150 |
| TR-state-envelope-and-migrations-013 | `DecodeResult` is a discriminated union: three success kinds `loaded`/`fresh`/`salvaged` (carrying `recovered`/`lost`/`raw`), or `{ok:false, reason, raw}` | Save/Load | :163 |
| TR-state-envelope-and-migrations-014 | `FailureReason` is a closed set of eight: `malformed-envelope`, `unknown-schema-version`, `envelope-migration-failed`, `migration-chain-incomplete`, `unregistered-slice`, `slice-migration-failed`, `slice-future-version`, `slice-malformed`; every failure carries the original `raw` | Save/Load | :170 |
| TR-state-envelope-and-migrations-015 | On any `ok:false` the system **writes nothing**: neither the in-memory `SliceMap` nor the stored bytes may be replaced, and no migration step may throw out | Save/Load | :181 |
| TR-state-envelope-and-migrations-016 | An `essential:false` slice that fails migration falls back to `make()` and the result is `salvaged`; an `essential:true` failure means `ok:false` while still reporting `recovered`/`lost` | Save/Load | :185 |
| TR-state-envelope-and-migrations-017 | `stored > current` takes the same non-writing failure path and must be distinguishable from corruption, so 20 can say "please update" rather than "save damaged" | Save/Load | :188 |
| TR-state-envelope-and-migrations-018 | Deployment constraint: `CURRENT` never decreases; a rollback that lowers it turns every live save into a future version and is forbidden without a downgrade shim | Save/Load | :190 |
| TR-state-envelope-and-migrations-019 | A blocking unit test must assert three round-trip properties: `structuredClone` does not throw, `JSON.parse(JSON.stringify())` is `toStrictEqual`, and every prototype is `Object.prototype` or `Array.prototype`; all three | Core | :196 |
| TR-state-envelope-and-migrations-020 | `encode` returns `EncodeResult` with named reasons `unserializable` (BigInt/cycles), `invalid-meta`, `unregistered-slice-key`; it never emits a file it could not read back | Save/Load | :218 |
| TR-state-envelope-and-migrations-021 | All durations (`lastSeenAt`/`savedAt`/offline elapsed) are integer seconds; `NaN`/`Infinity`/`-0` must not reach the envelope | Save/Load | :220 |
| TR-state-envelope-and-migrations-022 | `verdict(stored, CURRENT)` is pure, returning `fresh`/`invalid`/`current`/`migrate{steps}`/`future`; the integer type check happens only here | Save/Load | :270 |
| TR-state-envelope-and-migrations-023 | The migration chain runs in place on the parsed object (no per-step clone, no per-step re-serialisation), p99 budget 10 ms on a mid-range phone with a full bag | Save/Load | :288 |
| TR-state-envelope-and-migrations-024 | Save size must satisfy `save_chars / QUOTA_CHARS < 1%` at `bagSize ≤ 60`, with `QUOTA_CHARS = 5,242,880` UTF-16 code units and `save_diagnostic_size_chars = 1,048,576` emitted in `encode.diagnostics` | Save/Load | :310 |
| TR-state-envelope-and-migrations-025 | `roundTrip(slices) -> {ok, side: "clone"\|"json"\|"prototype"\|null, error?}` names the failing side and catches the JSON exception rather than propagating it | Core | :334 |
| TR-state-envelope-and-migrations-026 | The `progression` slice is `version: 2` with `migrate: {1: raw => ({...raw, cleared: false})}`; `cleared` must never be inferred from `floor >= 15` when absent | Save/Load | :122 |
| TR-state-envelope-and-migrations-027 | Obligations on system 20: `encode` + `setItem` p99 ≤ 2 ms with a full bag; at most one save per player decision; never save inside a 60 Hz loop; `meta.savedAt` is written by the caller before `encode` | Persistence | :418 |

### System 2 — `counter-rng` (19)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-counter-rng-001 | `hash32(seed, domain, subject, index) -> uint32` is pure: no internal state, no globals, no `this`; all four inputs are uint32 | Core | counter-rng.md:74 |
| TR-counter-rng-002 | The only mutable state is the `rng` slice `{cursor: uint32}`; `nextUint32`/`nextFloat` must not advance it | Save/Load | :84 |
| TR-counter-rng-003 | `allocEvent(cursor) -> {eventId, nextCursor}` allocates a never-reused sequence number (one per logical event, not per draw) and throws `rng-cursor-exhausted` at `cursor = 0xFFFFFFFF` without wrapping | Core | :382 |
| TR-counter-rng-004 | `nextUint32(ctx) -> uint32` and `nextFloat(ctx) -> number` are two views of one hash; `nextFloat = nextUint32 / 4294967296`, half-open `[0,1)` | Core | :117 |
| TR-counter-rng-005 | `RNG_DOMAIN = {GENERIC:0, LOOT:1, ENCOUNTER:2, CHEST:3}` is a build-time closed constant; an unlisted domain at runtime is rejected as `unknown-rng-domain`; the table is never persisted | Core | :99 |
| TR-counter-rng-006 | Adding a domain requires editing `RNG_DOMAIN` and bumping the `rng` slice `version`; adding one without the bump is a contract violation | Save/Load | :109 |
| TR-counter-rng-007 | `makeRng(seed)` (mulberry32 closure) stays an internal non-public helper that never reads or writes `rngCursor`; system 3's `deriveAffixes` calls it, not `nextUint32` | Core | :123 |
| TR-counter-rng-008 | `resolveBoss(build, bossDef) -> BossOutcome` has **no rng parameter**, so "walls are RNG-independent" is enforced by the type system | Core | :144 |
| TR-counter-rng-009 | `rangeDraw(h, lo, hi) -> int` is pure integer arithmetic; `lo > hi` throws `RangeError('range-empty')`; callers keep `span ≤ 10^5` | Core | :154 |
| TR-counter-rng-010 | `weightedPick(h, weights) -> int` is pure integer arithmetic with a fixed validation order (empty table → per-item positive integer → sum); named errors `weights-empty`/`weights-invalid`/`weights-too-large`; every weight ≥ 1 and the sum ≤ `0xFFFFFFFF` | Core | :329 |
| TR-counter-rng-011 | Every hash input passes `isUint32` at entry or throws `RangeError('rng-input-not-uint32')`; negatives are a correctness error because JS XOR sign-extends via ToInt32 | Core | :250 |
| TR-counter-rng-012 | The `rng` slice's `parse` rejects floats, `NaN`, `Infinity`, ≥ 2^32, strings and null as `slice-malformed`, and normalises `-0` to `0` | Save/Load | :476 |
| TR-counter-rng-013 | Any future migration of the `rng` slice must preserve the numeric `cursor` unchanged; a semantic change (event index → draw count) may only ship as a new slice with dual writes | Save/Load | :433 |
| TR-counter-rng-014 | Event sequence numbers are assigned in 18's fixed chain order `6→8→10→11→15→16→9→19`; sorting by `itemId`/`baseId`/any container iteration order is forbidden | Core | :413 |
| TR-counter-rng-015 | When the executor's logic tick rate differs from the stored `tickHz`, replay is refused with `RangeError('tick-hz-mismatch')` reporting `{stored, current}`; no best-effort or rounding replay | Core | :421 |
| TR-counter-rng-016 | `tickHz` and the world `seed` are persisted per save (this system puts them in the envelope `meta`, not the `rng` slice); `seed` is a uint32 that fully determines the world's random stream | Save/Load | :425 |
| TR-counter-rng-017 | Downstream 9/10/11 obtain sequence numbers only via `allocEvent` and keep no counters of their own or reuse ids; 18 must not reorder events within a tick | Core | :524 |
| TR-counter-rng-018 | The `RNG_DOMAIN` numbers and the avalanche constants (`0x9E3779B9`/`0x7FEB352D`/`0x846CA68B`) are build-time algorithm constants, not tuning knobs; changing either rewrites every save's loot and is a major-version event | Core | :537 |
| TR-counter-rng-019 | The same `rules.ts` must run in browser and server and produce **byte-identical** results for the same `(seed, domain, subject, index)` | Core | :767 |

### System 3 — `item-and-affix-model` (22)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-item-and-affix-model-001 | An item is `{baseId: string, rarity: enum, ilvl: int, affixSeed: uint32, spec?: Spec}`; affixes are never stored; `affixSeed` is a uint32 in `0..0xFFFFFFFF` | Core | item-and-affix-model.md:81 |
| TR-item-and-affix-model-002 | `Spec = {alloc: {POW?,SPD?,RES?,VIT?,HP?,PEN?: int}, kBoost?: int}` is the only optional fifth field and is written solely by system 13 | Core | :89 |
| TR-item-and-affix-model-003 | `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec?) -> {...}` is pure and deterministic: no clock, no global RNG cursor, no player state | Core | :104 |
| TR-item-and-affix-model-004 | `spec` must not enter the hash; it overrides the allocation without increasing total points; `kBoost` widens `k_max` and pool tier but never the `PEN` cap | Core | :112 |
| TR-item-and-affix-model-005 | `PEN` is returned as integer permille via `PEN_permille = min(900, points × 80)`; the caller divides by 1000 once; no float PEN is ever summed | Core | :115 |
| TR-item-and-affix-model-006 | The per-slot budget is `B = 24` regardless of rarity; rarity only widens `k_max` and the pool tier | Core | :120 |
| TR-item-and-affix-model-007 | Rarity caps are `k_max = [1,2,3,4]` and `PEN_MAX_POINTS = [0,0,6,12]` (common/rare/epic/legendary); rarity comparison is by integer rank, never string comparison | Core | :127 |
| TR-item-and-affix-model-008 | The allocation invariant is "allocated points sum exactly to `B = 24`", checked before conversion; over-cap `PEN` points must be reallocated, never dropped; `k = 1` removes `PEN` from the pool | Core | :139 |
| TR-item-and-affix-model-009 | Slot pools are fixed data: weapon `[POW,SPD,PEN]`, armor `[RES,VIT,HP,POW]`, charm all five; only the weapon can roll `PEN`; the slot is derived from the `baseId` prefix | Core | :151 |
| TR-item-and-affix-model-010 | The derivation hash is FNV-1a over `[baseId, rarity, str(ilvl), str(affixSeed)]` with a `0xFF` separator byte and `Math.imul(...) >>> 0`; plain multiplication or a missing separator is invalid | Core | :312 |
| TR-item-and-affix-model-011 | `deriveAffixes` constructs a fresh `makeRng(h)` per call and must not call system 2's stateful cursor; `affixSeed` is produced upstream by system 9 | Core | :321 |
| TR-item-and-affix-model-012 | The entry validator is `isUint32(x) = Number.isInteger(x) && x >= 0 && x <= 0xFFFFFFFF && !Object.is(x, -0)`; the last clause is required so `-0` throws `RangeError` | Core | :355 |
| TR-item-and-affix-model-013 | `randomComposition(rng, B, k, cap)` samples uniformly over the enumerated "each part ≥ 1, sum = B" compositions (stars and bars plus a fixed lexicographic enumeration), never by cutting points or clamping after sampling | Core | :383 |
| TR-item-and-affix-model-014 | When the feasible set is empty, `randomComposition` must assert `\|S\| > 0` and throw a named `RangeError` rather than return `undefined` | Core | :395 |
| TR-item-and-affix-model-015 | `chooseK` must return attributes in pool declaration order, because that order decides which points go to which attribute; returning a Set or hash order breaks cross-engine reproducibility | Core | :399 |
| TR-item-and-affix-model-016 | Dismantle value is `manualDismantleValue(provenance) = provenance === 'thisSession' ? 1 : 0.005`, flat in rarity and shape; `provenance` is derived from the item's `pickedAt`, owned by system 19 | Core | :419 |
| TR-item-and-affix-model-017 | `overflowYield(acc, n) -> {essence, remainder}` is pure and returns only a delta; system 13 is the sole writer of `essence.value` and `essence.accumulator`, writing once per overflow event | Persistence | :436 |
| TR-item-and-affix-model-018 | The affix algorithm version (`affixAlgoVersion`) must live above any slice, beside `schemaVersion`, so `bag` and `equipped` read one number; **the owner of that field is not stated** | Save/Load | :407 |
| TR-item-and-affix-model-019 | On an algorithm or table change, migration is one-shot and explicit: recompute all stored item shapes, register the count in the return summary, never leave old-rule and new-rule items mixed; `spec` allocations must survive recomputation | Save/Load | :409 |
| TR-item-and-affix-model-020 | The item shape must stay compact for the `bag` slice (about 74 UTF-16 code units per item, about 108 with `spec`), because system 19 stores `bag.items[]` as an array of this shape | Save/Load | :521 |
| TR-item-and-affix-model-021 | `ilvl` is stored and is a hash input, but must not affect item strength in the MVP; using it for strength later requires the F4b version migration | Core | :456 |
| TR-item-and-affix-model-022 | All data-file knobs (`slot_budget`/`pen_rate_permille`/`overflow_yield`/`k_weights`/`pen_max_points`/the three slot pools) must be externalised as `{value,min,max,step}` (scalars) or `{value:[...]}` (arrays); **none exist yet in `data/config.json`** | Core | :574 |

### System 4 — `floor-and-boss-definitions` (24)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-floor-and-boss-definitions-001 | `FloorDefinition = {floor, bandIndex, monsterFamilies[], encounterWeights, rooms, corridorRoomPermille, poolLayout, hazard, levelCap, lootBand, bossId, enemies[]}` is pure JSON, one row per floor | Persistence | floor-and-boss-definitions.md:56 |
| TR-floor-and-boss-definitions-002 | `bandIndex` is derived (`floor((floor-1)/5)`); the loader must recompute it and reject any row whose stored value disagrees | Persistence | :59 |
| TR-floor-and-boss-definitions-003 | `EnemyRow = {enemyId, family, slot, armor, hp, damage, periodMs, incomingPEN, stunMsBase}`; three strings, six integers; enemies never hold `POW/SPD/RES/VIT/HP` | Persistence | :63 |
| TR-floor-and-boss-definitions-004 | `EnemyRow` stores **the evaluated final integers**, not template references; changing a template requires regenerating the data and bumping the version through system 1's migration chain | Persistence | :74 |
| TR-floor-and-boss-definitions-005 | No floor or boss row may contain a function, class instance or strategy object; only string keys (e.g. `presentKey: "boss-ring"`) may reference code-side strategies | Persistence | :77 |
| TR-floor-and-boss-definitions-006 | `BossDef = {bossId, axis, hp, damage, periodMs, armor, incomingPEN, healPerSec, resolveTimeoutSec, checks[], presentKey}`, with `axis ∈ {endurance, sustain, dual}` | Persistence | :81 |
| TR-floor-and-boss-definitions-007 | Load-time validation must reject a `BossDef` whose `checks[]` disagrees with its `axis`, or contains a value outside the vocabulary `["survival","ttk","heal"]` | Persistence | :84 |
| TR-floor-and-boss-definitions-008 | The `axis`→`checks` mapping is fixed: `endurance -> ["survival"]`, `sustain`/`dual` -> `["heal","ttk","survival"]`; system 17 consumes exactly those three booleans | Core | :360 |
| TR-floor-and-boss-definitions-009 | Boss 5 is `endurance` with `hp = 0` (unkillable sentinel), Boss 10 is `sustain`, Boss 15 is `dual`; an `endurance` row with `hp != 0`, or a `sustain`/`dual` row with `healPerSec = 0`, is invalid data | Core | :87 |
| TR-floor-and-boss-definitions-010 | `levelCap(bandIndex) = LEVEL_CAP_BASE + LEVEL_CAP_STEP × bandIndex` = 20/30/40; system 7 must stop levelling there and must not read it from anywhere else | Core | :289 |
| TR-floor-and-boss-definitions-011 | `hazard ∈ {none, narrow, corrosion}` is a floor-level declaration only; the rules live in 10/6, which must read this system's `CORROSION_ONSET_SEC = 20` and halving factor rather than redefining them | Core | :97 |
| TR-floor-and-boss-definitions-012 | `lootBand` is an index into system 3's affix pools, not a copy of them; system 9 is its only reader | Core | :100 |
| TR-floor-and-boss-definitions-013 | `poolLayout = {corridorSegments, poolsPerScreen, spacingMultiplier}` is an abstract description; floor data must contain no pixel values and the module must import no engine/DOM code | Rendering | :103 |
| TR-floor-and-boss-definitions-014 | All durations are integer seconds or integer milliseconds (`periodMs`/`stunMsBase`/`resolveTimeoutSec`/`healPerSec`); `periodMs` is monotonically non-increasing across the 15 floors | Core | :106 |
| TR-floor-and-boss-definitions-015 | Every row is parsed and validated on load; any invalid row fails startup with a named error rather than starting the game | Core | :114 |
| TR-floor-and-boss-definitions-016 | Only one floor is resident at a time via `setFloor(id)`; the system holds no cross-floor state and never reads or writes a save slice | Core | :115 |
| TR-floor-and-boss-definitions-017 | `setFloor` on an absent floor throws a named `UnknownFloorError(floor)`, never clamps to the last row, and is never mapped into system 1's `FailureReason` | Save/Load | :437 |
| TR-floor-and-boss-definitions-018 | Enemy armour comes from `ARMOR_MIN/ARMOR_STEP/ARMOR_MAX` plus `FAMILY_ARMOR` (non-increasing, floor 2), bounded by system 5's safety table; this system provides no runtime guard against out-of-range data | Core | :136 |
| TR-floor-and-boss-definitions-019 | `incomingPEN` is integer permille from `ENEMY_PEN_PROFILE[bandIndex][slot]` and `BOSS_PEN[bossId]`; this system must never emit a value above 900 | Core | :172 |
| TR-floor-and-boss-definitions-020 | `stunMsBase` comes from `STUN_PROFILE[bandIndex][slot]` in integer milliseconds, and every band (band 0 included) must yield at least one controlling enemy so `RES` is never a dead attribute | Core | :204 |
| TR-floor-and-boss-definitions-021 | The band stat template generator rounds half-up (`Math.floor(x + 0.5)`), not banker's rounding, because acceptance tests assert individual values such as 1313 vs 1312 ms | Core | :252 |
| TR-floor-and-boss-definitions-022 | The F6 wall check is integer-only (integer division plus `ceil`/`floor`) with `damageTaken` measured in damage points, not milliseconds, and `hitsIn` rounded down | Core | :320 |
| TR-floor-and-boss-definitions-023 | `FLOOR_COUNT` and `BOSS_FLOORS` must be derived from this system's floor table for system 16; hardcoding 15 or `[5,10,15]` downstream is forbidden, and system 16 must not read `levelCap` | Core | :497 |
| TR-floor-and-boss-definitions-024 | System 6 must read all enemy numbers from `EnemyRow` and hardcode no monster constants; system 10 must treat a floor's 2–3 `EnemyRow`s as encounter **types**, one enemy on screen at a time | Core | :488 |

### System 5 — `attributes-and-derived-stats` (21)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-attributes-and-derived-stats-001 | The attribute set is exactly five integers `{POW, SPD, RES, VIT, HP}`, each ≥ 1; `PEN` is not an attribute and no sixth may be introduced | Core | attributes-and-derived-stats.md:52 |
| TR-attributes-and-derived-stats-002 | `damage(POW, enemyArmor, PEN) = max(1, POW - floor(enemyArmor * (1 - clamp(PEN, 0, PEN_CAP))))`, `PEN_CAP = 0.90`, returning an integer in 1..POW | Core | :165 |
| TR-attributes-and-derived-stats-003 | `atkPeriodMs(SPD) = clamp(ceil(10000 / SPD), 200, 2000)` returns integer milliseconds and is the only consumer of `SPD` | Core | :197 |
| TR-attributes-and-derived-stats-004 | `armor = VIT × ARMOR_PER_VIT`, then `effArmor = max(0, floor(armor × (1 − incomingPEN)))`, then `DR = min(ARMOR_CAP, effArmor/(effArmor+ARMOR_K))`; the floor is applied exactly once, before `DR` | Core | :222 |
| TR-attributes-and-derived-stats-005 | `maxHp(HP) = HP × HP_PER_POINT`, an integer; the former `regenPerS` channel does not exist | Core | :93 |
| TR-attributes-and-derived-stats-006 | `stunMs_eff` uses the integer-safe form `max(ceil(stunMs_base × (100−CC_CAP_PCT)/100), ceil(stunMs_base × CC_K/(RES+CC_K)))`, which keeps the 20% floor valid above `RES = 160` | Core | :345 |
| TR-attributes-and-derived-stats-007 | Attribute composition is `attr = clamp(1, floor((base + Σflat) × (1 + Σpct)), 200)`; percentages add, never multiply; flat and pct are merged before any derivation runs | Core | :282 |
| TR-attributes-and-derived-stats-008 | Percentages are stored and summed as integer permille (`PCT_STORAGE_SCALE = 1000`); no floating-point percentage may enter composition | Core | :474 |
| TR-attributes-and-derived-stats-009 | The whole module is pure: inputs are five integers plus enemy `armor`/`incomingPEN`/`stunMs_base`, outputs are derived values; no RNG, no clock, no DOM, no equipment array, no external read | Core | :110 |
| TR-attributes-and-derived-stats-010 | All derived quantities are integers or exact rationals (numerator/denominator or fixed point); floating point exists only at the UI formatting layer | Core | :107 |
| TR-attributes-and-derived-stats-011 | System 8 must emit `{POW,SPD,RES,VIT,HP}` integers plus a rational `PEN`, and must not emit derived values or add flat bonuses directly to derived quantities | Core | :427 |
| TR-attributes-and-derived-stats-012 | System 6 must consume `damage`/`atkPeriodMs`/`maxHp`/`DR`/`ccReduction`/`stunMs_eff` and must apply no coefficient of its own | Core | :150 |
| TR-attributes-and-derived-stats-013 | Enemies and bosses never carry the five attributes; system 4 supplies `armor`/`hp`/`damage`/`period`/`incomingPEN`/`stun` directly | Core | :134 |
| TR-attributes-and-derived-stats-014 | System 3 must guarantee `PEN` is a percentage, additively stacked, capped below 100%, stored as integer permille; otherwise `effArmor` can go negative | Core | :157 |
| TR-attributes-and-derived-stats-015 | System 4 must supply `incomingPEN ∈ [0, 0.90]` for every enemy that has one | Core | :438 |
| TR-attributes-and-derived-stats-016 | System 4 must define at least one stunning enemy per band with a `stunMs_base` (bands 2–3 mandatory), or `RES` is a dead attribute | Core | :439 |
| TR-attributes-and-derived-stats-017 | System 4's `enemyArmor` must stay within the safety table (about 20/30/40 for point pools 41/51/61); this system clamps nothing at runtime and treats out-of-range data as a data error | Core | :486 |
| TR-attributes-and-derived-stats-018 | System 6 must impose a battle duration cap or boss escalating damage, so a high-armour low-DPS build cannot survive forever | Core | :440 |
| TR-attributes-and-derived-stats-019 | System 14's companions compute their own attributes independently and must not inherit the player's `Σpct` | Core | :441 |
| TR-attributes-and-derived-stats-020 | `ARMOR_PER_VIT`/`HP_PER_POINT`/`ARMOR_K`/`ARMOR_CAP`/`CC_K`/`CC_CAP`/`PEN_CAP` are owned by this system; changing any requires re-running the F6 non-collapse proof | Core | :464 |
| TR-attributes-and-derived-stats-021 | No damage variance term may exist: the combat maths contains no random multiplier, so the same build always produces the same hit count | Core | :501 |

### System 6 — `combat-resolution` (21)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-combat-resolution-001 | `resolveFloorCombat(input: CombatInput) -> CombatOutcome` is pure: no clock, no RNG parameter, no internal state, no DOM | Core | combat-resolution.md:69 |
| TR-combat-resolution-002 | `CombatInput.player` is exactly `{POW,SPD,VIT,HP,RES,PEN: int}`, all six at **top level** (not nested under `flat`); `PEN` is integer permille 0–900 | Core | :78 |
| TR-combat-resolution-003 | `CombatInput.companion` is exactly `{DAMAGE: int, PERIOD: int}`, supplied by system 14 (this system does not choose it) | Core | :83 |
| TR-combat-resolution-004 | `CombatInput.enemy` is an `EnemyRow` consumed unchanged from system 4; the resolver must not read `family` or `slot` | Core | :87 |
| TR-combat-resolution-005 | `CombatInput` carries both `timeoutSec: int` and `corrosionOnsetSec: int \| null` (band 2 passes 20, other bands null) | Core | :88 |
| TR-combat-resolution-006 | `CombatOutcome` has exactly nine fields: `outcome, tMs, playerHpLeft, enemyHpLeft, damageDealt, damageTaken, playerHits, companionHits, enemyHits, events` | Core | :98 |
| TR-combat-resolution-007 | `CombatOutcome.outcome` is a four-value closed enum `"win"\|"retreat"\|"timeout"\|"permastunned"` (not a boolean), consumed by 7/16/17 | Core | :99 |
| TR-combat-resolution-008 | `playerHpLeft` and `enemyHpLeft` may be negative and must not be clamped by this system | Core | :127 |
| TR-combat-resolution-009 | When `stunMs_eff >= enemy.periodMs` the resolver returns `"permastunned"` immediately (a terminal state, before timeout), signalling a data error to system 17 | Core | :123 |
| TR-combat-resolution-010 | `events[]` is sorted by `t` ascending with a fixed intra-`t` order: `playerHit → companionHit → enemyHit` | Rendering | :397 |
| TR-combat-resolution-011 | `events[]` is materialised as a single allocated array (worst case about 1257 entries), not a lazy stream; this system does not truncate — truncation is the renderer's job | Rendering | :414 |
| TR-combat-resolution-012 | `ttk`/`ttd` are the minimal solutions of monotone staircase functions found by binary search in `O(log timeoutMs)`; no per-tick or per-hit simulation loop is permitted | Core | :332 |
| TR-combat-resolution-013 | `PEN` is clamped to `[0, 900]` inside F1 before use, regardless of the upstream value | Core | :93 |
| TR-combat-resolution-014 | Verdict ordering is normative: `ttk === ttd` (and ties) resolve to `"retreat"`; `retreat` takes priority over `win` | Core | :125 |
| TR-combat-resolution-015 | When `corrosionOnsetSec` is non-null, `effArmor` is halved by integer division from that instant and `DR`/`hitTaken` recomputed for subsequent hits (the boundary belongs to the pre-corrosion hit) | Core | :145 |
| TR-combat-resolution-016 | This system requires system 4 to validate at load `damage >= 1`, `stunMs_base < periodMs`, `hp >= 1`; and system 5 to guarantee `POW/SPD/VIT/HP >= 1` | Core | :544 |
| TR-combat-resolution-017 | The resolver is a **sibling** of `boss-build-check`, not its upstream: it exposes no interface to system 15 and its signature contains no `rng` parameter (type-level guarantee) | Core | :141 |
| TR-combat-resolution-018 | The resolver must not touch the DOM and must not read the clock; all timing inputs arrive as arguments | Core | :569 |
| TR-combat-resolution-019 | Attribute composition is delegated: the resolver consumes system 5's five pure functions and performs none itself | Core | :170 |
| TR-combat-resolution-020 | `companion.PERIOD >= 200` is a hard precondition on system 14's output; below it companion DPS dominates | Core | :552 |
| TR-combat-resolution-021 | The closed-form result must be bit-identical between a 1 Hz server replay and a 60 Hz browser tick (tick-rate independence) | Core | :24 |

### System 7 — `xp-and-levels` (18)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-xp-and-levels-001 | `LevelsSlice` is exactly `{level: int, xp: int, unspentPoints: int}` — the whole `levels` slice | Save/Load | xp-and-levels.md:91 |
| TR-xp-and-levels-002 | This system is the sole writer of the `levels` slice (including `unspentPoints`); system 12 must not write it directly | Persistence | :89 |
| TR-xp-and-levels-003 | `grantXP` is a pure function returning a new `LevelsSlice` (no mutation, no RNG, no clock) so system 18 can replay it | Core | :106 |
| TR-xp-and-levels-004 | XP is granted only when `CombatOutcome.outcome ∈ {"win","retreat"}`; `timeout`/`permastunned` grant zero | Core | :109 |
| TR-xp-and-levels-005 | At `level === levelCap` incoming XP is discarded and `xp` forced to 0 — overflow is never retained | Core | :124 |
| TR-xp-and-levels-006 | `level` is monotonically non-decreasing; respec (system 12) never lowers it | Core | :134 |
| TR-xp-and-levels-007 | `unspentPoints` decreases only through the `spendPoint` entry point, never by system 12 writing the slice directly | Persistence | :99 |
| TR-xp-and-levels-008 | `parse` must enforce `1 ≤ level ≤ levelCap`, `unspentPoints ≤ level − 1`, `0 ≤ xp < xpToNext(level)`, and `xp == 0` at cap | Save/Load | :284 |
| TR-xp-and-levels-009 | `level > levelCap` must be rejected by `parse` as `slice-malformed`, never silently accepted or clamped | Save/Load | :313 |
| TR-xp-and-levels-010 | A `gain` that is not a non-negative integer throws `RangeError('gain-invalid')`; no silent clamping | Core | :317 |
| TR-xp-and-levels-011 | `xpToNext(L) = XP_BASE × L` is the single tunable curve shape; `XP_BASE = 0` is rejected at load | Core | :183 |
| TR-xp-and-levels-012 | `levelCap` is read per `bandIndex` from system 4; a `bandIndex` change re-enables levelling with no XP carried over | Core | :148 |
| TR-xp-and-levels-013 | `EnemyRow.xpReward: int` is the sole XP source and must be a non-negative integer field owned by system 4 | Core | :160 |
| TR-xp-and-levels-014 | The `levels` slice must survive save/load round-trip with all three fields and pass `parse` on decode | Save/Load | :91 |
| TR-xp-and-levels-015 | `grantXP` must be replayable by system 18's offline batch with an accumulated gain value | Core | :170 |
| TR-xp-and-levels-016 | The system contains no RNG and no clock reads; all inputs are arguments | Core | :418 |
| TR-xp-and-levels-017 | System 16 must not read `level` and must not call `isCapped`; the only dependency is the fact that overflow XP is truly discarded | Core | :169 |
| TR-xp-and-levels-018 | There is no automatic point allocation: `unspentPoints` persists until system 12 spends it | Persistence | :76 |

### System 8 — `equipment-and-statblock` (21)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-equipment-and-statblock-001 | The sole output type is `StatBlock = {flat: {POW,SPD,RES,VIT,HP}, pct: {...}, PEN_permille: int}` — all five attributes nested under `flat`/`pct`, **with no top-level `POW`** | Core | equipment-and-statblock.md:71 |
| TR-equipment-and-statblock-002 | Every `flat[attr] >= 0` (no negative affixes are permitted upstream) | Core | :251 |
| TR-equipment-and-statblock-003 | `pct` is always present and explicitly written as zero in the MVP; omitting it is forbidden so `parse` can tell MVP saves from corrupt ones | Save/Load | :151 |
| TR-equipment-and-statblock-004 | `PEN_permille = min(900, Σ derived.PEN)` — sum first, clamp once, never clamp per item | Core | :141 |
| TR-equipment-and-statblock-005 | `compose(equipped, deriveAffixes) -> StatBlock` is pure: no clock, no RNG, no player state, no caching | Core | :109 |
| TR-equipment-and-statblock-006 | All per-item affix values must come from system 3's `deriveAffixes`; this system may not cache or derive affixes itself | Core | :115 |
| TR-equipment-and-statblock-007 | `EquipSlice` is exactly `{equipped: {weapon?, armor?, charm?}, submittedBuild: SubmittedSnapshot \| null}`; `SubmittedSnapshot = {block: StatBlock, submittedAt: int}` | Save/Load | :88 |
| TR-equipment-and-statblock-008 | `submittedBuild.block` is a deep value copy of the composed `StatBlock`, never a reference to `Item` objects | Persistence | :105 |
| TR-equipment-and-statblock-009 | `submittedBuild` is assigned only inside `submit()`; `equip`/`unequip` leave it untouched | Persistence | :99 |
| TR-equipment-and-statblock-010 | `submit(state, now)` freezes `compose(state.equipped)` and writes `now` (Unix seconds) only into `submittedAt`; `now` must not enter `compose` | Core | :266 |
| TR-equipment-and-statblock-011 | The three equipped slots must hold distinct items; `equip` rejects `item-already-equipped` and `parse` rejects duplicates as `slice-malformed` | Save/Load | :125 |
| TR-equipment-and-statblock-012 | Any subset of empty slots is legal; `compose({})` returns an all-zero `StatBlock` | Core | :133 |
| TR-equipment-and-statblock-013 | This system is the sole `make`/`parse`/`migrate` author of the `equip` slice | Persistence | :191 |
| TR-equipment-and-statblock-014 | `submittedBuild === null` means "never submitted"; system 15 must refuse a boss check in that state rather than treating it as a loss | Core | :90 |
| TR-equipment-and-statblock-015 | System 5's F5 must accept `Σflat` and `Σpct` and perform the final composition; system 8 must not call F5 or emit derived combat values | Core | :22 |
| TR-equipment-and-statblock-016 | System 3's `deriveAffixes` must be pure/uncached, return `PEN` as integer permille (not float), and never emit negative affixes | Core | :408 |
| TR-equipment-and-statblock-017 | There is deliberately no "roll back to last submitted" transition; the UI must not expose one | UI | :170 |
| TR-equipment-and-statblock-018 | `StatBlock` must contain no derived values (`damage`/`atkPeriodMs`/`maxHp`/`DR`/`ccReduction`) | Core | :22 |
| TR-equipment-and-statblock-019 | The `equip` slice (equipped items plus the frozen `submittedBuild`) persists in the envelope and migrates as equipment only | Save/Load | :191 |
| TR-equipment-and-statblock-020 | The system performs no auto-equip; equipment changes are player-driven only | Core | :170 |
| TR-equipment-and-statblock-021 | `compose` iterates slots in a fixed order and is invariant to iteration order (the same `equipped` yields a deep-equal `StatBlock`) | Core | :251 |

### System 9 — `loot-and-auto-pickup` (18)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-loot-and-auto-pickup-001 | `onCombatResult(seed, outcome, floorIndex, lootBand, cursor, filter)` must be a pure function of all six arguments with no module-level state | Core | loot-and-auto-pickup.md:92 |
| TR-loot-and-auto-pickup-002 | `allocEvent(cursor)` returns `{eventId, nextCursor}`; callers destructure `eventId` and never do `cursor + n` themselves | Core | :112 |
| TR-loot-and-auto-pickup-003 | Each generated item consumes exactly one `allocEvent` and samples only `hash32(seed, RNG_DOMAIN.LOOT, eventId, index)` at index 0/1/2, in that fixed order | Core | :113 |
| TR-loot-and-auto-pickup-004 | The sample order is a save-compatibility contract: reordering the three samples invalidates every existing save's drop sequence | Save/Load | :117 |
| TR-loot-and-auto-pickup-005 | `RNG_DOMAIN.LOOT` is the constant `1` and must be passed as the domain to every `hash32` call in this system | Core | :267 |
| TR-loot-and-auto-pickup-006 | `dropCount(thr, mult)` implements `1 + (thr < (mult − 1.0) × 1000)`, with `thr = hash32(..., e0, 3) mod 1000` read only by the caller — `dropOne` never reads index 3 | Core | :377 |
| TR-loot-and-auto-pickup-007 | `LOOT_BY_BAND[band].dropMultiplier` is owned by system 9 with exactly three rows and the exact accepted set `{1.0, 1.25, 1.5}`, rejected at load otherwise | Core | :150 |
| TR-loot-and-auto-pickup-008 | `dropOne(seed, eventId, lootBand, floorIndex) -> Item` must not advance any cursor and must satisfy `item.ilvl === floorIndex` | Core | :320 |
| TR-loot-and-auto-pickup-009 | `seed: uint32` must be an explicit parameter sourced from the save `meta`, never a module global, or the system is not replayable | Persistence | :365 |
| TR-loot-and-auto-pickup-010 | `RARITY_WEIGHTS[lootBand]` must be a per-band prefix of `RARITY`, each weight ≥ 1, length 2 or 4, summing to exactly 1,000,000, validated by `validateLootConfig(tables)` | Core | :132 |
| TR-loot-and-auto-pickup-011 | `FilterPreset` is `{minRarity, slots, attrs, minAttr, minValue}` — five integers, bitmasks not `Set`s, because the envelope round-trip guard rejects non-plain builtins | Persistence | :162 |
| TR-loot-and-auto-pickup-012 | `filterPresets: FilterPreset[3]` is indexed by `lootBand` and persists inside system 19's `bag` slice at version 3; system 9 owns no save field of its own | Save/Load | :170 |
| TR-loot-and-auto-pickup-013 | `passesFilter(item, filter) -> bool` must be total: it never throws, catches any `deriveAffixes`/`slot()` error, and fails closed on an unknown `rarity` | Core | :436 |
| TR-loot-and-auto-pickup-014 | `passesFilter` must pass `item.spec` into `deriveAffixes`, or a forge-specified item is filtered on its pre-purchase shape | Core | :507 |
| TR-loot-and-auto-pickup-015 | `passesFilter` may read only the item's own fields plus `slot()`/`deriveAffixes` output; it never reads `equipped`, combat results, or the clock | Core | :193 |
| TR-loot-and-auto-pickup-016 | `onCombatResult` returns exactly `{drops, filteredOut, cursor}` and writes no slice field; `filteredOut` is a count, not a list | Core | :223 |
| TR-loot-and-auto-pickup-017 | Items that pass the filter but hit a full bag must **not** be counted in `filteredOut` — the two channels are disjoint so 13's accumulator records each item at most once | Core | :230 |
| TR-loot-and-auto-pickup-018 | The `bag` slice's `migrate[2]` must emit `filterPresets` with band 0 all-pass and band 1/2 `minRarity: 1` | Save/Load | :246 |

### System 10 — `auto-explore-and-encounters` (21)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-auto-explore-and-encounters-001 | `stepFloor(input: FloorInput) -> FloorResult` is pure: no `Math.random`, no `Date.now`; the clock is held by the caller | Core | auto-explore-and-encounters.md:132 |
| TR-auto-explore-and-encounters-002 | `FloorInput` must carry the current floor, `cursor`, the player's `StatBlock`, the active stance, and `roomsDone ∈ [0,20]` | Core | :138 |
| TR-auto-explore-and-encounters-003 | `FloorResult` must return the new `cursor`, each encounter's `CombatOutcome`, `cleared`, `blocked`/boss-reached, and elapsed integer seconds | Core | :138 |
| TR-auto-explore-and-encounters-004 | `rooms` is `{count: 20, types: int[20]}` with `types[i] ∈ {0,1}`; no pixel or light-pool coordinates appear in this system's output | Rendering | :124 |
| TR-auto-explore-and-encounters-005 | `drawEncounter(h, floor)` returns a member of `floor.enemies[]` and is forbidden from constructing a new `EnemyRow` | Core | :81 |
| TR-auto-explore-and-encounters-006 | Each encounter consumes exactly one `allocEvent(cursor)` with `index = 0` only; no second draw within one encounter | Core | :94 |
| TR-auto-explore-and-encounters-007 | Encounter sampling uses `nextUint32(seed, RNG_DOMAIN.ENCOUNTER, eventId, 0)` and `weightedPick(h, weights)`; `rangeDraw` is forbidden | Core | :92 |
| TR-auto-explore-and-encounters-008 | `floorTimeSec = ROOM_COUNT × ROOM_S + Σ ceil(battle.tMs / 1000)`, yielding integer seconds | Core | :73 |
| TR-auto-explore-and-encounters-009 | Battle durations are rounded with `ceil`, never `round`, so offline cannot outrun online | Core | :221 |
| TR-auto-explore-and-encounters-010 | Hazard rules have exactly one implementation in this system; offline and online must call the same `stepFloor` | Core | :110 |
| TR-auto-explore-and-encounters-011 | For `corrosion`, this system only passes `corrosionOnsetSec = CORROSION_ONSET_SEC` into `resolveFloorCombat` and must not implement the halving formula | Core | :116 |
| TR-auto-explore-and-encounters-012 | For `narrow`, this system declares to system 14 that only one stance is active this encounter, and does not choose which | Core | :115 |
| TR-auto-explore-and-encounters-013 | The room-type arrangement is derived deterministically from the floor number plus `corridorRoomPermille`, never from RNG, so a reload cannot move corridors | Rendering | :130 |
| TR-auto-explore-and-encounters-014 | `corridorCount = round(corridorRoomPermille × 20 / 1000)` using half-up rounding; out-of-range or non-integer values are rejected at load | Core | :285 |
| TR-auto-explore-and-encounters-015 | This system owns no save fields; `roomsDone` lives only in `FloorInput`/memory and the floor is the minimum save granularity | Save/Load | :142 |
| TR-auto-explore-and-encounters-016 | Only a boss check blocks progression; `win`/`retreat`/`timeout`/`permastunned` all continue within the floor | Core | :104 |
| TR-auto-explore-and-encounters-017 | On a boss floor it calls `resolveBoss(build, bossDef)` (two parameters, no rng) and reports `pass`/`fail`; it records no consecutive losses | Core | :106 |
| TR-auto-explore-and-encounters-018 | `floor.encounterWeights` must be a `number[]` of the same length and order as `floor.enemies[]`, every entry ≥ 1, the sum ≤ 2^32−1 | Core | :264 |
| TR-auto-explore-and-encounters-019 | `hazard` is a closed enum `{none, narrow, corrosion}` supplied per floor by system 4 | Core | :403 |
| TR-auto-explore-and-encounters-020 | System 18 must replay `stepFloor` rather than computing encounters itself; system 16 must own the consecutive-loss counter | Core | :409 |
| TR-auto-explore-and-encounters-021 | The three pacing constants (`ROOM_COUNT=20`, `ROOM_S=110`, `ENCOUNTER_COUNT=10`) are project-wide constants, not per-floor fields | Core | :68 |

### System 11 — `chest-system` (17)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-chest-system-001 | The `chests` slice is exactly `{queue: Chest[], pending: Chest\|null}` with `Chest = {eventId: uint32, tier: 1\|2\|3}` | Save/Load | chest-system.md:152 |
| TR-chest-system-002 | `chest.eventId` is allocated by `allocEvent` **at accumulation time**, never at open time, so open order cannot alter the cursor | Core | :159 |
| TR-chest-system-003 | `openChest` must leave `cursor` unchanged; opening is read-only with respect to RNG state | Core | :321 |
| TR-chest-system-004 | A chest discarded because the queue is at cap must **not** allocate an `eventId`, so idle time does not inflate `cursor` | Persistence | :406 |
| TR-chest-system-005 | `scheduledChests(elapsedSec, alreadyHeld)` is pure, reads integer elapsed seconds only (never `Date.now()`), and clamps to `CHEST_CAP − alreadyHeld`, not `CHEST_CAP` | Core | :224 |
| TR-chest-system-006 | `CHEST_INTERVAL_S = 2160` and `CHEST_CAP = 30` are owned by system 11 and together define the 18 h saturation point | Core | :73 |
| TR-chest-system-007 | `chestSize(h)` uses `weightedPick(h, CHEST_TIER_WEIGHTS)` with `[60,30,10]`; load rejects when `CHEST_TIER_ITEMS.length ≠ CHEST_TIER_WEIGHTS.length` | Core | :262 |
| TR-chest-system-008 | `openChest` samples via the pure `nextUint32(seed, CHEST, chest.eventId, i)` for `i ∈ 0…t−1`, producing exactly `t = CHEST_TIER_ITEMS[tier]` items | Core | :290 |
| TR-chest-system-009 | `RNG_DOMAIN.CHEST` is the constant `3`, distinct from `RNG_DOMAIN.LOOT = 1` | Core | :184 |
| TR-chest-system-010 | `BOSS_CHEST_RARITY = {0:'rare', 1:'epic', 2:'legendary'}` must be an explicit table with no RNG, rejecting `lootBand > 2` at load | Core | :330 |
| TR-chest-system-011 | `queue` and `pending` are independent collections: `CHEST_CAP` applies to `queue` only, and boss chests never consume a queue slot | Core | :140 |
| TR-chest-system-012 | `pending` must survive a floor change unopened; "one per floor" is an output constraint, not a holding constraint | Save/Load | :392 |
| TR-chest-system-013 | `stepChests` must be invoked at position 4 of the C-3 chain (`6→8→10→11→15→16→9→19`), before the combat and loot systems | Core | :140 |
| TR-chest-system-014 | Manual and auto open modes must produce identical content; the mode selects only the trigger, since `eventId` is fixed at accumulation | Core | :402 |
| TR-chest-system-015 | System 11 must not read system 16's stall state; it reads elapsed seconds only and holds no "am I stuck" flag | Core | :384 |
| TR-chest-system-016 | Chest output must be handed to system 19's `admit` and overflowed per 19's rules; system 11 must not write `bag` or `essence` | Core | :211 |
| TR-chest-system-017 | System 11 must not own rarity weights or affix derivation — `dropOne` is the sole content entry point | Core | :91 |

### System 12 — `attribute-points-and-respec` (14)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-attribute-points-and-respec-001 | `points = {POW: int, SPD: int, RES: int, VIT: int}` stores points **spent** per attribute, never the derived attribute value | Core | attribute-points-and-respec.md:82 |
| TR-attribute-points-and-respec-002 | `submittedBuild.points` must be exactly `{POW,SPD,RES,VIT}` non-negative integers, answering system 8's OQ1 | Core | :120 |
| TR-attribute-points-and-respec-003 | `spendPoint(state, attr) -> state'` rejects `unspentPoints = 0` as `no-points-to-spend` and unknown attribute names as `unknown-attribute` | Core | :96 |
| TR-attribute-points-and-respec-004 | `respec(state)` refunds `Σ points[X]` to `unspentPoints` and zeroes `points`, with no cost, no level drop and no attempt limit | Core | :109 |
| TR-attribute-points-and-respec-005 | `pointBonus(points, attr) = points[attr] × POINT_VALUE` with `POINT_VALUE = 2`, injected rather than inlined at each site | Core | :213 |
| TR-attribute-points-and-respec-006 | The cross-slice invariant `unspentPoints + Σ points[X] = level − 1` is validated as an equality, not an upper bound | Persistence | :267 |
| TR-attribute-points-and-respec-007 | A save violating the conservation equation is rejected as `slice-malformed` in both directions, never silently repaired | Save/Load | :142 |
| TR-attribute-points-and-respec-008 | Allocation must not change the live `StatBlock`; it takes effect only at the next `submittedBuild` submission | Core | :122 |
| TR-attribute-points-and-respec-009 | System 12 owns no slice: `unspentPoints` stays in `levels` (7) and `points` in `equip` (8) | Save/Load | :133 |
| TR-attribute-points-and-respec-010 | System 12 never computes `attr` — system 5 owns the synthesis formula that consumes `points × POINT_VALUE` | Core | :104 |
| TR-attribute-points-and-respec-011 | System 8 must merge `points` verbatim into `submittedBuild` with no additional scaling, avoiding a double application of `POINT_VALUE` | Core | :383 |
| TR-attribute-points-and-respec-012 | System 15 must read `submittedBuild.points` and must not recompute attributes independently | Core | :193 |
| TR-attribute-points-and-respec-013 | `points` initialises to `{0,0,0,0}` on a new save and migrations emit the same shape | Save/Load | :152 |
| TR-attribute-points-and-respec-014 | `respec` with `Σ points = 0` is a legal no-op, not an error | Core | :109 |

### System 13 — `essence-and-dismantle` (16)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-essence-and-dismantle-001 | The `essence` slice is exactly `{value: int, accumulator: int}` with `accumulator ∈ [0,199]` and `value ≥ 0` | Save/Load | essence-and-dismantle.md:149 |
| TR-essence-and-dismantle-002 | System 13 is the sole writer of `essence.value` and `essence.accumulator`; every other system reads `value` only | Persistence | :146 |
| TR-essence-and-dismantle-003 | `overflowYield(acc, n) = {essence: floor((acc+n)/200), remainder: (acc+n) mod 200}` remains a pure function owned by system 3's F5; 13 calls it and writes back its result | Core | :235 |
| TR-essence-and-dismantle-004 | The overflow accumulator must be an integer — a float `0.005/item` rate would break `structuredClone` round-trip determinism | Save/Load | :89 |
| TR-essence-and-dismantle-005 | The overflow channel is applied once per batch event, not once per item (`overflowYield(acc, n)` with an aggregated `n`) | Core | :89 |
| TR-essence-and-dismantle-006 | Manual dismantle pricing is gated on `provenance`: `thisSession` adds `n × 1` straight to `value` without touching `accumulator` | Core | :170 |
| TR-essence-and-dismantle-007 | `carriedOver` items dismantled manually must feed the same `overflowYield` accumulator at the overflow rate, not the 1.0 rate | Core | :171 |
| TR-essence-and-dismantle-008 | `accumulator` changes only on overflow-channel events; the integer 1.0 path must leave it untouched | Core | :176 |
| TR-essence-and-dismantle-009 | `FORGE_UPGRADE_COST = 120` and `FORGE_SPEC_COST = 120` are owned by 13; an insufficient balance rejects with `insufficient-essence` and no state change | Core | :102 |
| TR-essence-and-dismantle-010 | `forgeSpec(item, alloc) -> item'` is deterministic with no RNG call, requiring `Σalloc = B = 24`, `\|alloc\| ≤ k_max + spec.kBoost`, `alloc.PEN ≤ PEN_MAX_POINTS[rarity]` | Core | :124 |
| TR-essence-and-dismantle-011 | Upgrading writes `item.spec.kBoost += 1` capped at 3, rejecting with `kboost-capped` **before** charging | Core | :379 |
| TR-essence-and-dismantle-012 | `effectiveKMax(item) = min(4, K_MAX[rarity] + (spec?.kBoost ?? 0))` is the only channel through which `kBoost` adds power; it never raises `PEN_MAX_POINTS` | Core | :303 |
| TR-essence-and-dismantle-013 | Upgrade and forge must never modify `rarity` or `affixSeed`; `spec` must stay outside the item hash | Core | :105 |
| TR-essence-and-dismantle-014 | System 13 must not construct new `Item`s — the sink applies only to items already in the bag or equipped | Core | :144 |
| TR-essence-and-dismantle-015 | System 13 is the sole writer of `Item.spec`, and this phase adds no new `essence` slice field | Persistence | :155 |
| TR-essence-and-dismantle-016 | The `filteredOut` batch count arriving from 9 via 18/19 must be accepted as an input `n`; 13 must not compute it | Core | :413 |

### System 14 — `companion-and-stances` (19)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-companion-and-stances-001 | `STANCES = ['guard','burst','disrupt']` is a closed set; `activeStance` has exactly one value at all times and no null/undefined state exists | Core | companion-and-stances.md:73 |
| TR-companion-and-stances-002 | `stanceModifiers(stance) -> {interceptPermille, companionDamage, enemyPenReduction, enemyPeriod}` is a pure table lookup returning four integers and no other output | Core | :210 |
| TR-companion-and-stances-003 | `STANCE_DEFS` is the cross-system contract: guard `{400,1000,0,1000}`, burst `{0,2500,0,1000}`, disrupt `{0,800,900,1600}`; system 6 and the renderer read this table | Core | :135 |
| TR-companion-and-stances-004 | `submittedBuild.stance` is a single enum value (not an array or set) and is one of the three inputs system 15 assembles for a boss check | Core | :78 |
| TR-companion-and-stances-005 | This system writes the `stance` field; systems 8 and 12 must not write it | Persistence | :130 |
| TR-companion-and-stances-006 | System 6 must accept the four stance multipliers and apply `companionDamage` to both `dealt(T)` and F4's `companionDpsMilli`; otherwise the stance cannot change TTK | Core | :92 |
| TR-companion-and-stances-007 | `COMPANION_DAMAGE` must be `10` (about 43% of player DPS); at 3 burst loses its leverage and guard dominates ≥99% | Core | :20 |
| TR-companion-and-stances-008 | `localHit = max(1, ceil(hitTaken × (1000 − interceptPermille)/1000))`; no stance may reduce incoming damage to 0 | Core | :94 |
| TR-companion-and-stances-009 | `enemyPeriod = max(1, ceil(enemy.periodMs × enemyPeriodPermille/1000))`; no stance may shrink the enemy period to 0 | Core | :96 |
| TR-companion-and-stances-010 | `disrupt` reduces the enemy's `incomingPEN` (not enemy armour): `enemyPEN_eff = floor(enemy.incomingPEN × 100/1000)` | Core | :108 |
| TR-companion-and-stances-011 | Stance never auto-switches on entering a floor or encounter; it changes only by explicit player action (and needs resubmission to affect a boss check) | Core | :160 |
| TR-companion-and-stances-012 | Setting the stance to null/undefined is rejected as `invalid-stance` with no state change; unknown values to `stanceModifiers` are likewise rejected | Core | :163 |
| TR-companion-and-stances-013 | The system is pure data: it performs no combat resolution, no animation decisions and no RNG | Core | :132 |
| TR-companion-and-stances-014 | System 10's `narrow` declaration is degenerate here (one stance is always active); system 10's `getActiveStance(hazard, stances)` is not required | Core | :144 |
| TR-companion-and-stances-015 | The visual layer (23/24) must read the same `STANCE_DEFS` table to select distinct animation/projectile/positioning per stance | Animation | :142 |
| TR-companion-and-stances-016 | The `stance` value persists across save/load in the slice that owns it; a missing stance is invalid, never defaulted | Save/Load | :130 |
| TR-companion-and-stances-017 | System 15 must consume `submittedBuild.stance` as its third input; system 17 must be able to name the failing axis (`survival`/`ttk`/`heal`) | Core | :185 |
| TR-companion-and-stances-018 | `COMPANION_PERIOD = 1500` is supplied by this system (system 6's F4 reads it) and must lie in 1000–2500 | Core | :399 |
| TR-companion-and-stances-019 | The stance-to-check-leg mapping (`guard→survival`, `burst→ttk`, `disrupt→heal`) is structural and must not be altered by tuning | Core | :84 |

### System 15 — `boss-build-check` (19)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-boss-build-check-001 | `resolveBoss(build: SubmittedBuild, bossDef: BossDef) -> BossOutcome` must have exactly two parameters and no `rng` (`resolveBoss.length === 2`), replacing the index's three-argument form | Core | boss-build-check.md:100 |
| TR-boss-build-check-002 | `SubmittedBuild` is `{block: StatBlock, points: {POW,SPD,RES,VIT}, stance}`; 15 reads it read-only and does not own the type (the envelope does) | Core | :110 |
| TR-boss-build-check-003 | `assembleBuild` must **validate rather than add**: `block.POW ≥ points.POW × POINT_VALUE`, `Σpoints ≤ level − 1`, raising `points-not-folded`/`points-over-budget`/`hp-not-allocatable` | Core | :136 |
| TR-boss-build-check-004 | `BossOutcome.checks[]` entries have exactly the shape `{leg, passed, actual, threshold, unit}`, and `checks.length` is 1 or 3 per `legsFor(axis)` | Core | :170 |
| TR-boss-build-check-005 | The leg vocabulary is closed: `legsFor('endurance')=['survival']`, `sustain`/`dual` -> `['heal','ttk','survival']`; there is no fourth leg | Core | :177 |
| TR-boss-build-check-006 | Every check carries `actual`/`threshold`/`unit`; the `survival` leg's `actual` is damage (not milliseconds) and its `unit` is fixed in the data, not chosen by the UI | Core | :185 |
| TR-boss-build-check-007 | `resolveBoss` is pure: no `Math.random`, no `Date.now`, no `GameState` write, no mutation of `build` or `bossDef` | Core | :203 |
| TR-boss-build-check-008 | Determinism: the same `(build, bossDef)` yields a deeply equal `BossOutcome` on every call | Core | :222 |
| TR-boss-build-check-009 | Unkillable bosses return the sentinel `INFINITY` for `ttk`, never the binary-search upper bound | Core | :380 |
| TR-boss-build-check-010 | The TTK binary-search bound is `resolveTimeoutMs × TTK_SEARCH_CAP_PERMILLE / 1000` with `TTK_SEARCH_CAP_PERMILLE = 2000` (safe range 1500–4000) | Core | :635 |
| TR-boss-build-check-011 | All legs are computed and returned — no short-circuit on the first failure | Core | :504 |
| TR-boss-build-check-012 | A self-inconsistent build throws `BuildError` rather than returning a failed `BossOutcome`; `passed:false` and `BuildError` are outcomes callers must handle separately | Core | :555 |
| TR-boss-build-check-013 | The `survival` window depends on `axis`; when `killable = false` on a `sustain` wall it falls back to `resolveTimeoutSec × 1000` (never 0, never an error) | Core | :189 |
| TR-boss-build-check-014 | 15 consumes system 6's `dealt(T)`/`taken(T)`/`hitTaken`/`effArmor` timeline model verbatim; any change there must propagate to 15 | Core | :234 |
| TR-boss-build-check-015 | `BossDef` is read whole: `axis`/`hp`/`damage`/`periodMs`/`armor`/`incomingPEN`/`healPerSec`/`resolveTimeoutSec` | Core | :233 |
| TR-boss-build-check-016 | An illegal `stance` (outside `guard\|burst\|disrupt`) throws `invalid-stance`; it is never defaulted | Core | :561 |
| TR-boss-build-check-017 | When `submittedBuild` is `null` the function must not be called at all — `null` is rejected at the type level, not turned into a fake failure | Core | :538 |
| TR-boss-build-check-018 | 15 holds no `consecutiveBossLosses` or any other counter; streak, `checksThisAbsence` and terminal judgement belong to 16 | Core | :212 |
| TR-boss-build-check-019 | Downstream contract: 16 reads only `outcome.passed`, 17 reads only `checks[]`, and 18 calls `resolveBoss` at most once per absence (position 5 of the C-3 chain) | Core | :243 |

### System 16 — `run-progression-stall-and-band-gate` (19)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-run-progression-stall-and-band-gate-001 | The `progression` slice is exactly four fields: `floor`, `consecutiveBossLosses`, `checksThisAbsence`, `cleared` | Save/Load | run-progression-stall-and-band-gate.md:99 |
| TR-run-progression-stall-and-band-gate-002 | System 16 is the sole writer of all four `progression` fields; no other module may define a parallel loss counter | Persistence | :107 |
| TR-run-progression-stall-and-band-gate-003 | `createProgressionRules(floorTable, tuning)` is a factory whose `floorCount` and `bossFloors` are derived from the floor table, never hardcoded to 15 | Core | :228 |
| TR-run-progression-stall-and-band-gate-004 | `tuning = {maxBossChecksPerAbsence: 3, stallThreshold: 5}` is injected from `data/config.json` so tests can vary it without patching source | Core | :241 |
| TR-run-progression-stall-and-band-gate-005 | `walkStep(progression) -> progression'` is the only primitive that advances a non-boss floor, returning the input unchanged on a boss floor or when `cleared` | Core | :232 |
| TR-run-progression-stall-and-band-gate-006 | `recordOfflineCheck(p, passed) -> {progression', stopReason}` clamps `checks = min(checks+1, N)` inside the function | Core | :233 |
| TR-run-progression-stall-and-band-gate-007 | `recordManualAttempt(p, passed)` must leave `checksThisAbsence` unchanged while applying identical floor/`cleared`/loss semantics to the offline entry | Core | :234 |
| TR-run-progression-stall-and-band-gate-008 | `canWalk(p)` is a four-term predicate ending in `floor <= FLOOR_COUNT` (not `<`), so floor 15 stays walkable for the Boss 15 check | Core | :360 |
| TR-run-progression-stall-and-band-gate-009 | `maySubmit(p)` is a separate predicate from `canWalk`, requiring `!cleared`, `isBossFloor(p.floor)` and `!isBossCleared(p.floor)` | Core | :277 |
| TR-run-progression-stall-and-band-gate-010 | `resetAbsence(p)` zeroes `checksThisAbsence` only; it must not clear `consecutiveBossLosses` | Core | :237 |
| TR-run-progression-stall-and-band-gate-011 | `stopReason(p)` applies the priority `stalled > floor-cap > check-budget > none` and must never emit `boss-lost` or `time-expired` | Core | :406 |
| TR-run-progression-stall-and-band-gate-012 | `StopReason` is a closed five-value enum `'none'\|'boss-lost'\|'check-budget'\|'floor-cap'\|'stalled'` | Core | :164 |
| TR-run-progression-stall-and-band-gate-013 | `consecutiveBossLosses` is clamped to `STALL_THRESHOLD` inside `recordOfflineCheck`, since a pure function cannot rely on callers not calling again | Core | :124 |
| TR-run-progression-stall-and-band-gate-014 | Invariants: `floor` monotone non-decreasing and never above `FLOOR_COUNT`; `cleared` never returns to false; `cleared ⇒ floor = floorCount ∧ losses = 0` | Save/Load | :313 |
| TR-run-progression-stall-and-band-gate-015 | The system must not read the clock, call RNG, or write `levels`/`equip`/`bag` | Core | :253 |
| TR-run-progression-stall-and-band-gate-016 | System 16 must not read `level` or `levelCap`; `level_cap` behaviour belongs entirely to system 7's `isCapped` | Core | :611 |
| TR-run-progression-stall-and-band-gate-017 | System 15's input contract is `BossOutcome.passed` as a single pure boolean, with no "nearly passed" grading | Core | :611 |
| TR-run-progression-stall-and-band-gate-018 | System 18 must call `resetAbsence` at each absence start, `canWalk` each step, and `walkStep` to advance rather than writing `p.floor` | Core | :350 |
| TR-run-progression-stall-and-band-gate-019 | Adding `cleared` is a slice-field addition requiring system 1's migration-chain approval (recorded as X5) | Save/Load | :99 |

### System 17 — `failure-diagnosis` (19)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-failure-diagnosis-001 | 17 exports `Leg = 'survival'\|'ttk'\|'heal'`, `Mechanism` (six values), and `Unit = 'damage'\|'ms'\|'milli‰/s'` — machine codes, not display labels | Core | failure-diagnosis.md:79 |
| TR-failure-diagnosis-002 | `Measure = number \| 'INFINITY'` is the on-the-wire representation of infinity (JS `Infinity` fails JSON, and `INFINITY − INFINITY = NaN`) | Core | :85 |
| TR-failure-diagnosis-003 | The public data types are fixed and no implementer may add fields: `DiagnosisNote`, `LegDiagnosis`, `Diagnosis {kind:'boss'; legs}`, `DiagnosisScalar {kind, axes, axis, gap, unit}` | Core | :90 |
| TR-failure-diagnosis-004 | `BossDiagnosisInput = {kind:'boss', build, bossDef, outcome, tuning}`; `DiagnosisInput = BossDiagnosisInput` for now | Core | :136 |
| TR-failure-diagnosis-005 | `diagnose(input): Diagnosis \| null` is pure: no clock, no RNG, no state, no `GameState` write, and callable with no DOM/UI present (the offline path) | Core | :164 |
| TR-failure-diagnosis-006 | A passing boss outcome returns `null`, not an empty `Diagnosis` | Core | :145 |
| TR-failure-diagnosis-007 | `leg.passed` is copied from `checks[i].passed` and never recomputed; only `actual` may be re-derived, and only for attribution/self-check | Core | :175 |
| TR-failure-diagnosis-008 | Every leg is emitted, passing ones included, with `actual`/`threshold`/`unit` present (invariant `legs.length === legsFor(axis)`) | Core | :216 |
| TR-failure-diagnosis-009 | At most one `note` per failed leg; "N other mechanisms would also suffice" is carried by `coFaultCount` rather than extra note objects (`NOTE_COUNT_PER_LEG = 1`) | Core | :222 |
| TR-failure-diagnosis-010 | Cross-check obligation: `rederiveLeg(...).actual` must equal the upstream `checks[i].actual` bit-for-bit, otherwise throw `DiagnosisMismatch {leg, upstream, rederived}` (`ATTRIBUTION_TOLERANCE = 0`) | Core | :259 |
| TR-failure-diagnosis-011 | `BuildError` and `DiagnosisMismatch` are thrown and never converted into an empty `Diagnosis` or a failed leg | Core | :257 |
| TR-failure-diagnosis-012 | Caller objects (`build`/`bossDef`/`outcome`) are read-only; mechanism neutralisation happens on a local clone | Core | :251 |
| TR-failure-diagnosis-013 | Mechanism neutralisation is a fixed table (`enemyPen→incomingPEN=0`, `corrosion→onset=null`, `stanceIntercept→0`, `stancePeriod→1000`, `bossHeal→0`, `companion→COMPANION_DAMAGE=0`), and contributions are never summed | Core | :187 |
| TR-failure-diagnosis-014 | `DiagnosisScalar.gap` is the **primary** axis's own signed gap and `unit` is that axis's unit — never a cross-unit maximum; `axes` is ordered by `legsFor(axis)` | Core | :120 |
| TR-failure-diagnosis-015 | `DiagnosisTuning` is injected and carries `ttkSearchCapPermille` (must equal 15's) and `corrosionOnsetSec` (must equal 4/6's) | Core | :128 |
| TR-failure-diagnosis-016 | `Diagnosis` is plain serialisable data with no DOM dependency (18 calls it head-less and ships the scalar in `AbsenceOutcome.failedAxes`) | Core | :321 |
| TR-failure-diagnosis-017 | Only `kind: 'boss'` is accepted; `kind: 'run'` is deferred; `permastunned` must never reach a player panel | Core | :143 |
| TR-failure-diagnosis-018 | Downstream: 21 reads only `axes/axis/gap/unit`, 25 renders `note.detail` without recomputing, 18 must call `diagnose` rather than deciding axes itself | Core | :321 |
| TR-failure-diagnosis-019 | No cross-diagnosis history is held; an optional read-only `currentBuild` diff (R11b) is allowed but must not enter per-leg readings | Core | :270 |

### System 18 — `offline-simulation` (22)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-offline-simulation-001 | `simulate(state, elapsedSeconds: int, tuning) -> {state', outcome: AbsenceOutcome, diagnoses: Diagnosis[]}`, with `diagnoses.length ∈ [0,1]` returned separately from `outcome` | Core | offline-simulation.md:81 |
| TR-offline-simulation-002 | `elapsedSeconds` is integer seconds supplied by the caller; 18 never reads `Date.now` and never calls `Math.random` (`cursor` advances only through system 2's `allocEvent`) | Core | :85 |
| TR-offline-simulation-003 | 18 returns `state'` but owns no slice — each slice is produced by its owner's writer function (`progression`←16, `levels`←7, `bag`←19/9, `chests`←11, `essence`←13, `equip`←8) | Core | :87 |
| TR-offline-simulation-004 | The call order is written once and cannot be reordered: resetAbsence → accumulateChests → `advanceOneSecond` (which internally invokes 6 and 15) → 9 → 19 → 13 → 7 → `walkStep` → 17 → `recordOfflineCheck`, matching the index chain `6→8→10→11→15→16→9→19` with 17 and 7 inserted | Core | :95 |
| TR-offline-simulation-005 | The chest `elapsedSec` origin is the cumulative absence seconds stored in the `session` slice (owned by 20), not a local tick counter; 18 only reads it | Core | :125 |
| TR-offline-simulation-006 | A chest boundary falling inside an encounter must schedule `accumulateChests` before that encounter's first `allocEvent`; the online loop obeys the same rule | Core | :126 |
| TR-offline-simulation-007 | The post-stop chest "tail" runs unconditionally whenever `elapsedSeconds > 0`, regardless of `stopReason` | Core | :129 |
| TR-offline-simulation-008 | 18 must not assemble `SubmittedBuild` or call `resolveBoss` itself: system 10's `advanceOneSecond` owns that call and returns `{floorInput', events[], elapsedSec, blocked, bossDiagnosisInput}` | Core | :135 |
| TR-offline-simulation-009 | `AbsenceOutcome` is a flat record with exactly ten fields: `floorsAdvanced, floor, roomsDone, stopReason, failedAxes, lossesAtStop, essenceGained, bagDelta, overflowCount, elapsedUsed` | Core | :208 |
| TR-offline-simulation-010 | `stopReason` is a closed six-value union `'boss-lost'\|'check-budget'\|'floor-cap'\|'stalled'\|'time-expired'\|'no-submitted-build'`; a corrupt save throws rather than adding a seventh value | Core | :212 |
| TR-offline-simulation-011 | `stopReason` is composed by the fixed priority in F3 (no-submitted-build → floor-cap → stalled → boss-lost → check-budget → time-expired), not by a pure field function | Core | :414 |
| TR-offline-simulation-012 | `AbsenceOutcome.failedAxes` is the full `DiagnosisScalar` (with `axis` and `unit`), sourced from this absence's loss or, when `stalled`, from 16's persisted `lastFailureAxes` | Core | :214 |
| TR-offline-simulation-013 | 18 requires system 16 to add `progression.lastFailureAxes: DiagnosisScalar \| null`, written on `recordOfflineCheck(false)` and cleared on `true`; 18 only reads it | Core | :241 |
| TR-offline-simulation-014 | An absence produces at most one boss loss; `blockedThisAbsence` is local loop bookkeeping (never saved) and `diagnose` is called at most once | Core | :188 |
| TR-offline-simulation-015 | Loop budget: `maxSimSec = (FLOOR_COUNT − floor + 1) × (ROOM_COUNT×ROOM_S + ENCOUNTER_COUNT×TIMEOUT_SEC)` (42,000 s at `TIMEOUT_SEC=60`, 51,000 at 120), with ≤450 `advanceOneSecond` calls | Core | :456 |
| TR-offline-simulation-016 | Performance shape: purity is observable behaviour only — one local mutable draft and one new `state'` at return; per-tick `structuredClone` of `GameState` is forbidden | Core | :160 |
| TR-offline-simulation-017 | 18 never opens chests: it only accumulates `chests.queue` (with `eventId` allocated at accumulation time); opening belongs to 21 via `openChest`/`nextUint32` | Core | :247 |
| TR-offline-simulation-018 | Input guards: `elapsedSeconds < 0` throws `TypeError('absence-seconds-negative')`, `floor ∉ [1, FLOOR_COUNT]` throws `RangeError('save-floor-out-of-range')`, and an `rng-cursor-exhausted` `RangeError` bubbles without retry or wrap | Core | :580 |
| TR-offline-simulation-019 | `elapsedSeconds = 0` must produce zero progression, must not call `resetAbsence`, and must return an empty-shaped `AbsenceOutcome` | Core | :164 |
| TR-offline-simulation-020 | New upstream writers are required: 10's `advanceOneSecond`, 11's `accumulateChests(chests, cursor, dueCount)`, 13's `applyOverflow(essence, n, provenance)` — 18 writes none of those slices | Core | :324 |
| TR-offline-simulation-021 | Caller contract with 20: `elapsedFor18 = min(absent, MAX_ABSENCE_SEC)` and the `absent > ABSENCE_THRESHOLD_SEC` gate are 20's; 18 declares only the bound | Core | :316 |
| TR-offline-simulation-022 | 18 must run with no DOM and no tick rate, and be pure enough to run in Node for server-side recalculation | Core | :269 |

### System 19 — `bag-cap` (16)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-bag-cap-001 | The `bag` slice is a plain object `{items: Item[], capacity: 60, filterPresets: [FP,FP,FP]}` — not an array carrying a `capacity` property | Save/Load | bag-cap.md:111 |
| TR-bag-cap-002 | System 19 is the sole writer of `bag.items`, `bag.capacity` and `bag.filterPresets` | Persistence | :276 |
| TR-bag-cap-003 | `admit(bag, item) -> {bag', admitted: 0\|1, overflowed: 0\|1}` is pure and O(1), with `admitted` and `overflowed` exactly one of the two set | Core | :158 |
| TR-bag-cap-004 | On the overflow path `admit` returns the **same** `bag` reference; on the admit path it returns a new object with `item` stamped | Core | :161 |
| TR-bag-cap-005 | `capacity` is read from the slice, never hardcoded at the call site, so a migration can change it | Core | :174 |
| TR-bag-cap-006 | `stamp(item) = {...item, pickedAt: currentSessionId}` — `pickedAt` is written by 19 on admit only | Core | :165 |
| TR-bag-cap-007 | `provenance(item, currentSessionId)` uses strict `===` and treats an absent `pickedAt` as `carriedOver` (fail-closed) | Core | :228 |
| TR-bag-cap-008 | When `currentSessionId` is unavailable the system degrades to `carriedOver` for every item rather than approximating with `meta.savedAt` | Save/Load | :102 |
| TR-bag-cap-009 | Overflow returns a **count** `overflowed`; the caller passes `n` plus `provenance` to 13 exactly once per batch | Core | :79 |
| TR-bag-cap-010 | System 19 must not write `essence` and must call no RNG (`allocEvent`/`hash32`); it occupies the final C-3 chain position | Core | :104 |
| TR-bag-cap-011 | `migrate[2]` must accept the v2 raw array form and wrap it as `{items: raw, capacity: 60, filterPresets: [...]}` | Save/Load | :120 |
| TR-bag-cap-012 | Load must reject `capacity ≤ 0`, `items.length > capacity`, and `filterPresets.length ≠ 3` as `bag-malformed` | Save/Load | :260 |
| TR-bag-cap-013 | Wear and swap are net-zero against capacity: equipping decrements once and returns the replaced item, so no capacity check is needed on equip | Core | :132 |
| TR-bag-cap-014 | The system performs no eviction and no de-duplication; two byte-identical items occupy two slots | Core | :85 |
| TR-bag-cap-015 | `bag.items` never exceeds 60, keeping `save_quota_ratio` well under the 1% acceptance threshold | Save/Load | :200 |
| TR-bag-cap-016 | `currentSessionId` is an external dependency on system 20 (undesigned at the time); 19 declares the interface but must not invent a session concept | Persistence | :102 |

### System 20 — `save-persistence` (18)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-save-persistence-001 | `save(slices: SliceMap, savedAt: int): SaveResult` and `load(): LoadResult` are the entire public surface; 20 never builds a `SaveFile`, parses JSON, migrates, or validates slice shapes | Save/Load | save-persistence.md:84 |
| TR-save-persistence-002 | `savedAt` is integer seconds from `Math.floor(Date.now()/1000)`, validated (`invalid-savedAt`) and written into `meta` **before** calling system 1's pure `encode` | Save/Load | :95 |
| TR-save-persistence-003 | Writes happen only at the enumerated decision points (submit, equip, stance, points, dismantle/tier-up, screen-2 end, chest-sequence end, `visibilitychange`), never inside a tick or a 60 Hz loop, deduplicated per decision without internal throttling | Persistence | :112 |
| TR-save-persistence-004 | `SessionSlice = {currentSessionId: int, lastSeenAt: int, absenceSettled: boolean, autoOpenChests: boolean}` is slice version 2 with a `migrate: {1: …}` entry defaulting `absenceSettled: true`, `autoOpenChests: true`, `currentSessionId: 1` | Save/Load | :209 |
| TR-save-persistence-005 | 20 declares itself the sole writer of the `session` slice | Persistence | :207 |
| TR-save-persistence-006 | `absenceSettled` is set true only after 21's screen 2 completes, then saved | Persistence | :226 |
| TR-save-persistence-007 | Absence is `(lastSeen===0) ? 0 : max(0, now−lastSeen)`; `lastSeenAt' = max(lastSeenAt, now)` is a monotonic high-water mark; `currentSessionId` advances by 1 only when `absent > ABSENCE_THRESHOLD_SEC` | Save/Load | :133 |
| TR-save-persistence-008 | `elapsedFor18 = min(absent, MAX_ABSENCE_SEC)` with `MAX_ABSENCE_SEC = 604800`; clamping rather than erroring is 20's responsibility | Save/Load | :156 |
| TR-save-persistence-009 | `setItem` exceptions are caught and split into `quota-exceeded` and `storage-unavailable`, both carrying the already-encoded `raw` bytes | Persistence | :161 |
| TR-save-persistence-010 | `load()` has four outcomes (`loaded`/`fresh`/`salvaged`/`ok:false`) each with fixed behaviour; `salvaged` must name the lost slices in human-readable form | Save/Load | :177 |
| TR-save-persistence-011 | On any failure or salvage, export (`raw`) is offered **before** the message | Persistence | :188 |
| TR-save-persistence-012 | `raw: string` is handed to 25 for the download/paste UI; 20 owns the bytes, not the interface | UI | :237 |
| TR-save-persistence-013 | The boot order is a contract implemented by `src/main.ts` (load → absent/session → `18.simulate` → `21.present` → world), not a `bootstrap()` function inside 20; 20 must not depend on 18 | Core | :243 |
| TR-save-persistence-014 | `save()` returning `{ok:true}` means durable immediately — no deferred or batched write | Persistence | :259 |
| TR-save-persistence-015 | Commitments to downstream: `currentSessionId ∈ [1, 2³¹−1]` monotonic and advanced only at an absence boundary; `elapsedFor18 ∈ [0, 604800]` integer and pre-clamped; every failure path yields a `raw` string | Save/Load | :301 |
| TR-save-persistence-016 | `ABSENCE_THRESHOLD_SEC = 60` is one constant shared by the new-session test and the "run offline" test, and is consumed by 18's gate | Core | :329 |
| TR-save-persistence-017 | `fresh` is indistinguishable from a storage eviction and must not raise a "your save may be lost" message | Save/Load | :198 |
| TR-save-persistence-018 | `STORAGE_KEY` is `'parrotknight.save.v1'`, and the save must fit the ≤2 ms p99 / 4,421-code-unit budget reported by system 1's F2 | Persistence | :353 |

### System 21 — `return-summary-panel` (21)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-return-summary-panel-001 | `present(outcome: AbsenceOutcome \| null, queue: Chest[]) -> SummaryView` — exactly two parameters; the diagnosis scalar is read from `outcome.failedAxes`, never passed separately | UI | return-summary-panel.md:99 |
| TR-return-summary-panel-002 | `SummaryView` is the only public contract for 25 and must contain `floor, floorUnitLabel, stopSentence, elapsedLabel, essenceGained, bagDelta, bagRowVisible, diagnosisRow, primaryButton, closeButton, sequence, closingScalar` | UI | :114 |
| TR-return-summary-panel-003 | `SummaryView.diagnosisRow` must carry `axes: Leg[]`, `axis`, `gap: int\|'INFINITY'`, `unit: Unit`, `fromLastAbsence: boolean` and `renderedText` | UI | :122 |
| TR-return-summary-panel-004 | 21 computes no upstream value: `floor`/`essenceGained`/`gap`/`unit`/drop counts are read from `outcome` or `openChest` results, never recomputed | UI | :104 |
| TR-return-summary-panel-005 | The gap is always rendered with its unit (`damage` integer, `ms` → seconds 1dp, `milli‰/s` → ‰/s 1dp); with more than one axis only the axis names are printed, never a number | UI | :168 |
| TR-return-summary-panel-006 | `stopReason` maps to six pairwise-distinct sentences, and `STALL_THRESHOLD` is an injected display value (3–8), not the literal "five" | UI | :197 |
| TR-return-summary-panel-007 | Screen 1 is at most three information rows: position (with `lossesAtStop` and `roomsDone` folded in), output (`essenceGained` always, `bagDelta` only when >0), diagnosis (absent when `failedAxes` is null) | UI | :152 |
| TR-return-summary-panel-008 | Screen 2 opens the queue oldest→newest by array order, calling 11's `openChest(chest, chest.lootBand, floor)`, then 19's `admit` per item and 13's `applyOverflow` once per overflow event | UI | :216 |
| TR-return-summary-panel-009 | Chest ordering is the raw `chests.queue` array index; no `createdAtSec`/`chestIndex` sort key exists or may be assumed | UI | :441 |
| TR-return-summary-panel-010 | `closingScalar = {openedCount, admittedCount, overflowedCount, essenceFromChests, renderedText}` is a separate accumulator from `outcome.essenceGained`, and the two are never merged | UI | :137 |
| TR-return-summary-panel-011 | Sequence timing `sequenceMs(n) = min(n × PER_CHEST_MS, SEQUENCE_CAP_MS)` with `PER_CHEST_MS = 450`, `SEQUENCE_CAP_MS = 6000`; `perChestMs = floor(sequenceMs/n)`, remainder folded into `lastChestMs` | UI | :393 |
| TR-return-summary-panel-012 | Acceleration state machine: the first tap halves the remaining time (not a full recompute); the second switches to `phase:'instant'` lighting one pool per frame, still in order; already-lit pools never change | UI | :300 |
| TR-return-summary-panel-013 | Chest opening is never rolled back: on an exception the opened chests stay, the queue is truncated to the unopened prefix, and an incompletely admitted chest stays in the queue | UI | :258 |
| TR-return-summary-panel-014 | Exit rules: screen 1 close → screen 2 when the queue is non-empty, world plus `absenceSettled = true` when empty; screen 2's Esc does nothing; the close control always exists | UI | :266 |
| TR-return-summary-panel-015 | 21 writes no `GameState` field directly — all mutation flows through 11's `consumeChests`, 19's `admit` and 13's `applyOverflow` return values | UI | :315 |
| TR-return-summary-panel-016 | The panel appears at most once per absence; `absenceSettled` is set only at screen-2 end (or empty-queue close) and needs a reset hook owned by 20 | UI | :323 |
| TR-return-summary-panel-017 | No item list is rendered — only counts and order | UI | :331 |
| TR-return-summary-panel-018 | `prefers-reduced-motion` keeps the lighting sequence but replaces the brightness fade with a 120 ms hard switch | UI | :279 |
| TR-return-summary-panel-019 | 21 requires 18 to add `axesFromLastAbsence: boolean` to `AbsenceOutcome` so a zero-check morning is not printed as a failure | UI | :148 |
| TR-return-summary-panel-020 | 21 requires 11 to expose `consumeChests(chests, n)` and to store `lootBand` (and a creation-session stamp) on `Chest`; neither exists today | UI | :231 |
| TR-return-summary-panel-021 | When `outcome === null` (offline progression disabled) 21 is not invoked and no panel is shown | UI | :346 |

### System 22 — `debug-time-skip` (18)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-debug-time-skip-001 | `skipAbsence(state, seconds: int, tuning, session: SessionSlice) -> SkipResult` | Core | debug-time-skip.md:48 |
| TR-debug-time-skip-002 | `SkipResult = {state', outcome, diagnoses, saved: boolean, refused: RefusalReason \| null}`, with `RefusalReason ∈ {'self-check-failed','save-failed'}` | Core | :56 |
| TR-debug-time-skip-003 | 22 calls 18's `simulate(state, elapsedSeconds, tuning)` and must contain no second advancement loop or owned game rule | Core | :58 |
| TR-debug-time-skip-004 | `elapsedSeconds = clamp(seconds, 0, MAX_ABSENCE_SEC)`, clamped by 22 before `simulate` is called | Core | :68 |
| TR-debug-time-skip-005 | 22 advances the `session` slice as a real absence would: `lastSeenAt' = lastSeenAt + elapsedSeconds`, and `currentSessionId += 1` iff `absent > ABSENCE_THRESHOLD_SEC` | Core | :82 |
| TR-debug-time-skip-006 | 22 never touches `localStorage`; persistence goes only through 20's `save(state')`, whose `{ok:true}` is treated as durable | Persistence | :96 |
| TR-debug-time-skip-007 | Self-check: re-run `simulate(state0, elapsedSeconds, tuning)` on a copy and require the two `state'` and `outcome` to be deeply equal, otherwise `refused = 'self-check-failed'` and nothing is saved | Core | :105 |
| TR-debug-time-skip-008 | The tool is gated at runtime by `?debug=1`, exposing `window.game.skip(n, unit)` and the panel; without it `window.game.skip` is `undefined` and no panel mounts | Input | :121 |
| TR-debug-time-skip-009 | `?cheat=1` is honoured only when `import.meta.env.DEV` is true — the only `import.meta.env.DEV` in the system — and the build output must be verified to eliminate that branch | Core | :129 |
| TR-debug-time-skip-010 | `skipSeconds(n, unit) = clamp(unitSeconds(unit) × n, 0, MAX_ABSENCE_SEC)` for `unit ∈ {'s','m','h','d'}`, returning `clamped: true` when the value was cut | Core | :220 |
| TR-debug-time-skip-011 | `skip(n ≤ 0)` performs zero progression: no `simulate`, no session advance, no save | Core | :159 |
| TR-debug-time-skip-012 | 22 never reads `Date.now`; the anchor is the persisted `session.lastSeenAt` | Core | :170 |
| TR-debug-time-skip-013 | Only time is injected: 22 must not open chests, submit builds, allocate points or change stances, and must expose no `setFloor`/`giveEssence`/`resetSave` | Core | :139 |
| TR-debug-time-skip-014 | A `refused` or `save-failed` run must leave the persisted save byte-identical to before the skip | Persistence | :173 |
| TR-debug-time-skip-015 | The panel must display `skipSeconds` and `simulatedSeconds` separately, plus `clamped`, `rng.cursor`/`seed`, and `diagnoses[0]` | UI | :323 |
| TR-debug-time-skip-016 | `simulatedSeconds = min(skipSeconds, (FLOOR_COUNT − floor + 1) × floorTimeSecMax)` with `primitiveCalls ≤ 30 × (FLOOR_COUNT − floor + 1) ≤ 450` | Core | :296 |
| TR-debug-time-skip-017 | 22 has no downstream: nothing in the production data flow depends on it, and it must not be wired into the boot sequence or 21's panel | Core | :180 |
| TR-debug-time-skip-018 | 22 requires 20 to expose the `session` slice fields as readable and constructible, and to return `{ok:true}` meaning durable | Persistence | :189 |

### System 25 — `vue-panels` (22)

| ID | Requirement | Domain | Evidence |
|---|---|---|---|
| TR-vue-panels-001 | `publish(snapshot: SliceMap): void` is the only downward channel; a panel reads the snapshot and never `GameState`, and importing `src/game/state/` from a component is a bug | UI | vue-panels.md:141 |
| TR-vue-panels-002 | Unchanged slices must arrive with the same object identity between publishes (a rebuilt-but-deep-equal `SliceMap` is a bug), because `shallowRef` tracks by `===` | UI | :148 |
| TR-vue-panels-003 | Every player action must call a verified upstream pure function from the R2 table; a 〔BLOCKED〕 row renders absent or disabled with a visible reason and never falls back to looping another function | UI | :160 |
| TR-vue-panels-004 | Exactly seven panels exist (`bag, equipment, attributes, stance, essence, filter, settings`); only `bag`+`equipment` may be open together, every other panel is exclusive | UI | :189 |
| TR-vue-panels-005 | Panel open/close state is in-memory and must never be written to the `session` slice | UI | :195 |
| TR-vue-panels-006 | `layout = viewportWidth >= BREAKPOINT_PX ? 'desktop' : 'phone'` with `BREAKPOINT_PX = 800`, evaluated once by a `min-width` media query or `matchMedia` on a floored CSS-px width | UI | :404 |
| TR-vue-panels-007 | Pair columns are `(panelContentWidth − GUTTER_PX)/2` with `OVERLAY_PAD_PX = 0` and `SCROLLBAR_PX = 0`, and the joint invariant `BREAKPOINT_PX − 2·OVERLAY_PAD_PX − SCROLLBAR_PX ≥ 2·PAIR_MIN_COLUMN_PX + GUTTER_PX` must be asserted at config load | UI | :437 |
| TR-vue-panels-008 | On the phone layout every panel renders read-only and `submit` is the only write action; equip, unequip, allocate, respec, stance, dismantle, tier-up, directed purchase, discard and filter controls are absent from the DOM | UI | :237 |
| TR-vue-panels-009 | First-submit prompt: when `submittedBuild === null` and `isBossFloor(progression.floor)`, a quiet persistent non-modal bar appears and disappears only when `submittedBuild` becomes non-null | UI | :256 |
| TR-vue-panels-010 | `uiCapture` routing: while any panel or prompt is open the panel receives keyboard input first, Esc closes the current panel (bag in `pair`), and world shortcuts are suspended | Input | :276 |
| TR-vue-panels-011 | `src/main.ts` must stop `preventDefault()`-ing Space/arrows and stop mapping Escape to pause at the window, so panel controls receive those keys (T5) | Input | :288 |
| TR-vue-panels-012 | While 21's two screens, 17's diagnosis screen or 20's failure screen is up, 25's panels are force-closed, their openers disabled, and nothing reopens on dismissal | UI | :318 |
| TR-vue-panels-013 | Publish throttling is a latch: `publishNow = (now − lastPublishAt) ≥ MIN_PUBLISH_MS` with `MIN_PUBLISH_MS = 16`, driven by one rAF callback per frame | UI | :370 |
| TR-vue-panels-014 | Publishing replaces a reference only and must never remount the panel root or scroll container (`v-if`/`:key` on publish, `scrollTop` resets and unstable `v-for` keys are forbidden) | UI | :489 |
| TR-vue-panels-015 | A panel computes no value — only formatting; the forge preview must come from a named pure upstream function (`previewForge`) and render disabled until it exists | UI | :204 |
| TR-vue-panels-016 | The per-panel prohibition table (no gear score/badges, no recommended allocation/stance, no wait-reward, no submit-outcome prediction, etc.) is enforced here and each row is covered by an acceptance criterion | UI | :215 |
| TR-vue-panels-017 | 25 requires five upstream exports that do not exist: `setStance(stance)`, a dismantle path, `remove(bag,item)`, a `filterPresets` writer, and `previewForge(item,alloc)` | UI | :605 |
| TR-vue-panels-018 | `BREAKPOINT_PX = 800` is one shared constant; system 21's UX spec currently uses 768 and must adopt 800 | UI | :424 |
| TR-vue-panels-019 | The build toolchain must be fixed before the first story: register `@vitejs/plugin-vue` in `vite.config.ts`, add `src/shims-vue.d.ts` rather than putting `.vue` in the tsconfig `include`, and do not depend on a TypeScript JS API | Rendering | :630 |
| TR-vue-panels-020 | 25 renders 17's `Diagnosis` inside a panel but does not own the diagnosis screen's layout (no system owns it), and renders 21's `SummaryView` without defining it | UI | :354 |
| TR-vue-panels-021 | The filter panel must expose all five `FilterPreset` fields (`minRarity, slots, attrs, minAttr, minValue`), always show the current band, and show the "band 0 + legendary = never drops" warning | UI | :792 |
| TR-vue-panels-022 | The rendering architecture is a DOM layer above the Phaser canvas: Phaser canvas plus a Vue DOM layer, with canvas↔DOM focus flagged NOT SOURCEABLE and requiring a measurement spike | Rendering | :12 |

---

## §3 Interface Gap Register — 67 Items

> Three classes: **A.** already recorded by the cross-GDD review and confirmed still live (14), **B.** newly found by this run (19), **C.** lighter local inconsistencies (34).
> **Severity**: 🔴 would enter the architecture and lock a shape / 🟠 makes a path unimplementable / 🟡 documentation sync.

### A. The cross-review's 14 — all confirmed still live (re-checked 2026-12-24)

| # | Severity | Conflict | Evidence | Verified by me |
|---|---|---|---|---|
| C-1 | 🔴 | Gear budget 54→72, total points 172→200; the three-wall sweep ran at `POINT_VALUE = 1` | `attribute-points-and-respec.md:285-286` | Yes (grepped 172/54) |
| C-2 | 🔴 | `StatBlock` shape vs what 15 consumes; `compose()` takes no `points` | `equipment-and-statblock.md:74` vs 15's nine `block.POW` uses | Yes (grepped myself) |
| C-3 | 🔴 | `applyOverflow` does not exist in system 13 | grep in 13 = 0 | Yes (grepped myself) |
| C-4 | 🔴 | The `filteredOut` channel has no home in 13 | grep in 13 = 0 | Yes (grepped myself) |
| C-5 | 🔴 | Chest RNG ordinals: 9 says one per item, 11 says one per chest | 9:639 vs 11:161 | From extraction pass |
| C-6 | 🔴 | `bag` v2→v3 migration defaults disagree in three places | 9:249 vs 9:258/AC37/19 R7 | From extraction pass |
| C-7 | 🔴 | `affixAlgoVersion` has no home | 3:403-407; grep in envelope = 0 | Yes (grepped myself) |
| C-8 | 🔴 | `checks[].unit` has two vocabularies | 15 emits Chinese labels vs `failure-diagnosis.md:83` | Yes (grepped myself) |
| C-9 | 🔴 | Nobody catches `BuildError` on the offline path | 18 mentions it 0 times | From extraction pass |
| C-10 | 🔴 | Auto-open-chests has no UI owner; 21's screen 2 is unreachable for every player | 25's settings has only volume + mute | From extraction pass |
| C-11 | 🔴 | The C-4 contract table is stale and would drop `cleared` and `pending` | `systems-index.md:255-256` | Yes (read myself) |
| C-12 | 🔴 | PEN is read by no wall (design theory) | 15 hardcodes `PEN = 0` | From the cross-review |
| C-13 | 🔴 | Pillar 6 cannot be enforced by any ceiling (design theory) | Nothing caps "number of draws" | From the cross-review |
| C-14 | 🔴 | The MVP thresholds cannot falsify the hypothesis (design theory) | The whole run is about 10 walking hours | From the cross-review |

### B. Newly found by this run (19)

| # | Severity | Conflict | Evidence | Consequence |
|---|---|---|---|---|
| **N-1** | 🔴 | `incomingPEN` is one name with two units | 5:236 says rational `0.00–0.90`; 4:172 emits integer permille `0–900` | Passing 700 into `armor × (1 − incomingPEN)` yields `effArmor = 0` — armour is void |
| **N-2** | 🔴 | `meta` is validated as exactly two keys, but three fields need to live there | envelope :67/:140 fixes `{savedAt, gameBuild}`; 2:425 needs `tickHz`+`seed`; 3:407 needs `affixAlgoVersion` | Save-format deadlock: three fields are required and forbidden at once |
| **N-3** | 🔴 | `CombatInput` has no stance channel | 14:92-100 requires 6 to take four multipliers; 6:78-90's `CombatInput` has only `player/companion/enemy/timeout/corrosion` | Stance is inert in ordinary combat and works only at walls |
| **N-4** | 🔴 | `EnemyRow.xpReward` is not in the schema | 7:172 and 10:449 both read it; 4:478 calls it a "new field" but R3's nine fields (4:62) omit it | XP has no source |
| **N-5** | 🟠 | Three functions in 18's chain do not exist | `advanceOneSecond` 0× in 10; `accumulateChests` 0× in 11 (11 has `stepChests`, 4×); `applyOverflow` 0× in 13 | The offline path cannot be assembled |
| **N-6** | 🟠 | 20's boot contract has wrong arity and drops the returned `state'` | `save-persistence.md:249` `simulate(state, elapsedFor18)` (18 takes three); `:251` `present(outcome, queue, diag)` (21 explicitly deleted the third) | The boot path is unimplementable |
| **N-7** | 🟠 | `uiCapture` swallows `KeyP` — **a real bug in the code** | `src/main.ts:30`'s `if (uiCapture) return;` precedes all handling; the `KeyP`/`Escape` checks are at `:69` | Pause becomes unreachable while a panel is open, violating 25's R10 and ADR-0001:147 |
| **N-8** | 🟠 | Nobody owns the snapshot assembler | 25:141 requires per-slice identity; no GDD names who builds `SliceMap` from `GameState` | R1's identity rule has no implementation site |
| **N-9** | 🟠 | Two mutually exclusive `grantXP` signatures | `xp-and-levels.md:106` three-arg vs `:228` five-arg returning five fields | 18 cannot know which to implement |
| **N-10** | 🟠 | `ilvl`/`floorIndex` have three domains | 9:361 uses 1–15; 4's `floorIndex` is band-local 0–4; 3's `ilvl` is 1–100 | One field name, three ranges |
| **N-11** | 🟠 | `BossDef` lacks `stun` and `requiresAxis` | 4:81's field list omits both; 5:428 says 15 receives `{…, stun, requiresAxis}`; `requiresAxis` is 0× in 4 | An input 5 declares has no producer |
| **N-12** | 🟠 | Enemy field names `periodMs`/`stunMsBase` vs `period`/`stun` | 4:63 emits the former; 5:134/:426 uses the latter | 6 can only guess; no aliasing rule |
| **N-13** | 🟠 | `CombatEvent` is never defined | 6:108 declares `events: CombatEvent[]`; the shape exists only in F7 prose | 23/24 have no type to implement against |
| **N-14** | 🟠 | `timeoutSec` is unowned and takes two values | 6:577 `TIMEOUT_SEC = 60` (normal floors) vs 4's boss `resolveTimeoutSec` 30/60/40 | 6's OQ1 is unresolved |
| **N-15** | 🟠 | `XP_BASE` 40 vs 122 | 7:28/:192 anchors 40; 10:31/:449 computes 122 to reach 80% of band 0's cap | Both are unresolved OQs; 4 owns `xpReward` but has no rule |
| **N-16** | 🟠 | `DiagnosisMismatch` has no handler | 17:259 throws; 18:109 calls `diagnose` inside the absence loop; 21/25 have no error state | The offline path turns a save inconsistency into a mid-absence exception |
| **N-17** | 🟠 | `TTK_SEARCH_CAP_PERMILLE` / `CORROSION_ONSET_SEC` are duplicated constants | 15:635 owns the former; 17:132 demands it "must equal 15's"; `CORROSION_ONSET_SEC` is spread across 4/6/17 | Changing one silently trips 17's bit-exact `DiagnosisMismatch` |
| **N-18** | 🟡 | `maySubmit` depends on an unexported `isBossCleared` | 16:228-238 exports `isBossFloor` but not `isBossCleared`; `:277` uses it | A caller cannot evaluate `maySubmit`'s third term |
| **N-19** | 🟡 | `SkipResult` cannot carry what its own formulas require | 22:56's type vs `:237/:323` needing `clamped`/`skipSeconds`/`simulatedSeconds` | The panel cannot show the clamp or the simulated duration |

### C. Lighter local inconsistencies (34)

| Group | Item | Evidence |
|---|---|---|
| **Save** | `equipped` is called a slice in one place and a field of `equip` in another | 3:407 vs envelope:115 |
| | `affixSeed` and `eventId` are never equated | 2:91 vs 3:169; no document defines `itemId` |
| | `spec`'s writer is not the slice's writer | 3:89 (13 writes) vs envelope:116 (19 owns `bag`) |
| | `bag` write ownership is claimed three ways (dismantle, discard, 13 mutating `spec`) | 19:129/:130/:276 vs 13:124 |
| | `currentSessionId`/`createdAtSession` are unowned | 19:102; 18:333 |
| | The save-size budget uses two item sizes (68 vs 74/108) | envelope:308 vs 3:521 |
| **RNG** | `dropOne`'s signature differs between 9 and 11 | 11:101/:294 vs 9:320 |
| | `FilterPreset` is 5 fields in one place and 3 in another (same file) | 9:162 vs 9:191 |
| | Chest items never pass `passesFilter` | 9:640 vs 11:531 |
| | The boss-chest rarity table cannot fit through the sole content entry point `dropOne` | 11:330 vs 9:322 |
| | The boss chest's item count is undefined | 11:683 |
| **Attributes/combat** | `PEN` units disagree across three systems (8 permille / 6 permille / 5 rational) | 8:77, 6:81 vs 5:175 |
| | `Σpct` units disagree (8 permille / 5 rational 0–3.0) | 8:76 vs 5:290 |
| | `FloorInput` is typed as `StatBlock`, which cannot feed `CombatInput` | 10:138 vs 6:78 |
| | Who assembles `CombatInput.player` is unnamed on the floor path | 6:93 vs 5:282 |
| | `COMPANION_DAMAGE` 3 vs 10 with no ownership transfer | 6:578 vs 14:194 |
| | 15's F2 multiplies by stance, F3 does not; 17 must mirror the asymmetry bit-for-bit | 15:322 vs 15:388; 17:760 |
| | `submittedBuild` has three mutually exclusive ownership claims | envelope:115, 8:193, 14:121, 15:117 |
| **Progression/gate** | `grantXP` semantics: reject `level > levelCap` vs discard | 7:313 vs 7:124 |
| | System 7 says 16 both needs and must not use `isCapped` | 7:308 vs 7:399 |
| | `stopReason` closed set: five values vs six (does `boss-lost` belong to 16 or 18?) | 16:164 vs 18:212 |
| | `resetAbsence` on a zero-length absence: 16 AC31 wants exactly one, 18 E1 forbids | 16 vs 18:164 |
| | `cleared` means two things (10: floor finished; 16: run completed) | 10:148 vs 16:107 |
| | `lastFailureAxes` is 0× in 16 | 18:241 vs all of 16 |
| | The 48 min/floor ceiling is unreachable at `TIMEOUT_SEC = 60` (true cap 2,800 s) | 10:216 vs 6:577 |
| **Panels/UI** | `absenceSettled` is never reset | 21:329/749 vs 20:133 |
| | 21 hard-reads `STALL_THRESHOLD` but has no 16 row in §Interactions | 21:208 vs 21:578 |
| | `AbsenceOutcome` lacks the `fromLastAbsence` 21 needs | 21:127 vs 18:208 |
| | `SliceMap` is referenced in 25 but defined nowhere | 25:141 vs envelope:81 |
| | The diagnosis screen has no owner | 17:167, 21:16, 25:354 |
| | The `minRarity` migration default conflicts with R5 | 9:249 vs 9:258 |
| **Data** | The pool `lootBand` indexes does not exist in system 3 | 4:100 vs 3:127/754 |
| | `encounterWeights` zero weights: 10 forbids vs 4 warns | 10:273 vs 4:449 |
| | 4's floor field names do not match what 10 consumes (`rooms`/`corridorRoomPermille`) | 4:56 vs 10:161 |
| | Three load-time validations (`damage≥1`, `stun<period`, `hp≥1`) are owned by neither side | 4:489 vs 6:544 |
| | Three incompatible item-flow models (187.5/traversal, 142.5/8h, 703/8h) | 9, 13, 18, 19 across the board |

---

## §4 Engine Knowledge Gap Inventory

**Engine**: Web — Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1 / Vue 3.5.46 / Vitest 5.0.5 / Playwright 1.64.1
**Model training covers about**: Vite 6.3, TypeScript 5.8, Vitest 3.1, Playwright 1.52, Phaser 3.88. **Vue has no reference page with a version anchor.**

| Risk | Domain | Key change |
|---|---|---|
| **HIGH** | Build (Vite 8) | Rolldown and Oxc replace Rollup and esbuild; `build.rollupOptions`→`rolldownOptions`, `esbuild`→`oxc`, `manualChunks`→`codeSplitting`, `transformWithEsbuild`→`transformWithOxc` |
| **HIGH** | Type system (TS 7) | Native compiler with **no tsserver and no JS API**; `types: []` and `rootDir: ./` are new defaults; `moduleResolution: node`/`baseUrl`/`import asserts` are hard errors |
| **HIGH** | Rendering (Phaser 4) | Renderer rewritten: pipelines/`setPipeline` removed → render node; `preFX/postFX` → `filters`; `BitmapMask` → `filters.internal.addMask`; `DynamicTexture` buffers commands and needs `render()`; `TAU` is now 2π |
| **HIGH** | Vue + DOM-over-canvas | `docs/engine-reference/web/vue.md` is new; **canvas↔DOM focus behaviour is NOT SOURCEABLE** and must be measured on real hardware |
| **MEDIUM** | Testing (Vitest 5) | `clearMocks` defaults to `true`; un-awaited `.resolves`/`.rejects` fail; reports land in `.vitest/`; `vite` is a peer dependency |
| **LOW** | Testing (Playwright 1.53→1.64) | Mostly additive; `page.accessibility` removed; 1.64 device descriptors set `screen` |

**Systems touching HIGH/MEDIUM**: 23, 24 (Phaser 4, both **undesigned**), 25 (Vue + Vite 8 + TS 7), 1/2/18/20/22 (the build gate — every script starts with `tsc --noEmit`), 21 (UI).

⚠ **`docs/engine-reference/web/modules/` does not exist.** Phase 0a step 5 requires globbing it and reading the modules matching each domain — the directory is empty, so **there are no per-domain engine module documents at all**, only library pages (`phaser.md`/`vue.md`/`threejs.md`/`pixijs.md`). This is **NOT SOURCEABLE**, not "no constraints". 25's T4 records the same thing.

---

## §5 Why `/create-architecture` Stopped Here

Three independent pieces of evidence point the same way:

1. **The cross-GDD review**: `design/gdd/gdd-cross-review-2026-12-24.md:14-18` returns **FAIL** with 14 blockers and states verbatim: "**must not enter `/create-architecture`**: the architecture would inherit C-2's shape error and C-7's unregistered save contract as written."
2. **The technical-setup gate**: `production/gate-checks/gate-technical-setup-2026-12-23.md` returns **FAIL** and lists `/create-architecture` as the step **after** `/review-all-gdds` passes.
3. **The index itself**: of the 23 MVP GDDs, **16 are `Needs Revision`**, 5 `Designed`, 2 `In Review`, **0 Approved**.

**Whatever shape the architecture is built on is the shape ADRs and the control manifest inherit.** If C-2 were written into API Boundaries today, the top-level-vs-nested `StatBlock` dispute would become a committed design decision; if C-7 were written into Module Ownership, `affixAlgoVersion` would gain an architectural "home" while still having no owner in the GDDs.

---

## §5b Repair Progress (2026-12-24/25)

Repairs landed after the user ruled "start fixing". **Each was synced across the Chinese and English twins and the code, and tested.**

| # | Item | What was done | Verified by |
|---|---|---|---|
| **N-7** | `uiCapture` swallowed `KeyP` | `src/main.ts` gained `ALWAYS_WORLD = new Set(['KeyP'])` + `worldTakes()`, consistently at `keydown`/`keyup`/hook's `press`/`hold`. Escape still belongs to the panel | **The regression test was watched failing first** (`Expected "pause", Received "play"`); 5/5 e2e pass after |
| **C-1** | `POINT_VALUE` | Ruled **1**. The three bands land at **141/151/161** (base 50 + 19/29/39 points + gear 72) = system 4's verified sweep points, so the wall sweep **needs no re-run**. Changed system 12's Overview/F1/F3/calibration/knobs/OQ1/X4/AC2 and three registry entities | registry validates (0 errors) |
| **C-2** | The `StatBlock` fold point | **8's `compose(equipped, points, deriveAffixes)` is the only fold point**; `flat` is the final attribute (base + gear + points). System 5's F5 only does the `pct` multiply and the `[1,200]` clamp, and **no longer adds base**. Changed 8/5/15/10 + registry | grep confirms no bare `block.POW` left |
| **N-1** | `incomingPEN` had two units | Unified to **integer permille 0–900** (4, 6, 8 already used it; only 5 was rational and was changed). Changed system 5's F1/F3/R9/boundaries/AC/knobs + one line in system 3 | grep confirms no rational PEN |
| **N-2/C-7** | The `meta` deadlock | `meta` widened from 2 to **5 fields** (`savedAt`/`gameBuild`/`tickHz`/`seed`/`affixAlgoVersion`), system 1 owns the schema. Synced the `EnvelopeMeta` interface, codec validation and test fixtures | 66/66 unit pass; `yarn build` passes |
| **C-11** | Stale slice contract table | Both the index and envelope tables now carry `pending`, `cleared`, `filterPresets`, `absenceSettled`, `autoOpenChests`, `currentSessionId` | The two tables agree |
| **N-3** | `CombatInput` had no stance channel | Added the `stance: StanceModifiers` four-multiplier field + `R2b`; F4/F5/F7 use `companionDmg` (stance applied); `FloorInput` changed from "a `StatBlock`" to explicit top-level five attributes + PEN + stance | grep confirms no bare `companion.DAMAGE` in the maths |
| **N-4** | `EnemyRow.xpReward` missing | Added as R3's 10th field, with an `xpReward >= 1` check | — |
| **N-6** | Boot contract wrong arity | Now `simulate(state, elapsed, tuning)` (three args), the returned `state'` is kept, `present(outcome, queue)` (two args) | — |
| **W-1** | `COMPANION_DAMAGE` 3 vs 10 | System 6's knob table now says **10** (system 14 already ruled it), no longer "temporary" | — |

**Second repair round (2026-12-25, after the user's rulings)**:

| # | Item | What was done |
|---|---|---|
| **C-8** | `checks[].unit` had two vocabularies | System 15 now emits machine codes `'damage'/'ms'/'milli‰/s'` (17 already defined them), and `heal.actual` changed from "a sign" to `netDpsMilli`. Chinese stays in prose only |
| **N-9** | Two `grantXP` signatures | Unified on the five-argument form (7's F2); the three-argument shorthand is deleted |
| **N-10** | `ilvl`/`floorIndex`, three domains | System 9's parameter renamed `floorIndex` → `floor` (global floor 1–15), no longer colliding with system 4's band-local 0–4; system 3 gained the `ilvl ∈ [1,100]` check so AC12's second half is executable |
| **N-11** | `BossDef` lacked `stun`/`requiresAxis` | System 5's consumption list now reads the whole `BossDef` row; `requiresAxis` was a name that does not exist — `axis` carries it |
| **N-5** | Three writer functions did not exist | Added `advanceOneSecond`(10), `accumulateChests`(11), `applyOverflow`(13) as named pure functions |
| **C-9** | `BuildError` had no catcher | Ruled: caught by **`src/main.ts`'s startup path**; 18 validates and throws **before** the absence loop. **No seventh `stopReason`** — that would conflict with 21's AC19/E2, as 18 itself argued |
| **C-10** | Auto-open chests had no UI owner | The toggle moved into **25's settings panel** → 20's `setAutoOpenChests` → 11 reads it. Also added three `session` writers to 20 (`settleAbsence`/`setAutoOpenChests`/`advanceSession`) so 21/22/25 stop assigning directly (W-6) |
| **N-8** | No snapshot assembler | Named `snapshot(state, prev)` in 25's R1b, explicitly a **seam function** not a system, living in `src/game/snapshot.ts`, owned by `main.ts` |
| **C-13/D-2** | Pillar 6 had no enforceable cap | **Mechanic changed**: 9's new R3b — once `canWalk = false` there are no new fights, hence no new draws. It does **not** conflict with "defeat also drops" (concept 161): defeat drops before the stall still land; R3b closes only the draws after it |
| **D-3** | MVP thresholds could not falsify | **Idle gain capped at 6 hours** (`IDLE_GAIN_CAP_SEC = 21600`, system 20). ≈9 floors, reaching Boss 10 but not Boss 15, so one return cannot finish the content → sample of ≥ 2 returns |

**Still not done**:
- **N-12** (enemy field names `periodMs` vs `period`), **N-13** (`CombatEvent` undefined), **N-14** (`timeoutSec` unowned), **N-15** (`XP_BASE` 40 vs 122), **N-16** (`DiagnosisMismatch` unhandled), **N-17** (two duplicated constants) — each needs cross-system negotiation.
- **C-3** (`applyOverflow` added, but the `filteredOut` channel still has no home), **C-4**, **C-5** (chest RNG ordinals), **C-6** (bag migration defaults).
- **`.en.md`**: `game-concept`, `save-persistence`, `xp-and-levels`, `vue-panels`, `equipment-and-statblock`, `attributes-and-derived-stats`, `combat-resolution`, `state-envelope`, `counter-rng` have **no English version**.

## §6 Recommended Repair Order

The cross-review's order is right; this run's findings are slotted in:

| Batch | Content | Why this batch | Who alone can decide |
|---|---|---|---|
| **1** | **C-1**: rule on `POINT_VALUE` | It sets C-2's verification base and whether the wall sweep must re-run. Undecided, everything else gets redone | **User** |
| **2** | **C-2**: name the single assembler (8's `compose` gains a `points` parameter, or 15's `assembleBuild` becomes the only fold point), then synchronise 5/8/10/12/15 — **which also settles N-3 and N-8** | The assembler should also be where the snapshot comes from | User + `technical-director` |
| **3** | **N-2 + C-7**: rule once on how `meta` is opened, and home `tickHz`/`seed`/`affixAlgoVersion` together | Three fields are required and forbidden at once | User + `technical-director` |
| **4** | **N-1 (PEN unit) + C-8 (unit vocabulary)**: pick one encoding each, then change 4/5/6/8/15/17 | Until the units agree, every interface can only guess | `systems-designer` |
| **5** | **C-3/C-4/C-5/N-5**: the writer functions and RNG ordinals, completing 18's chain in one pass | The offline path is the correctness core | `lead-programmer` |
| **6** | **C-9 + N-6 + N-16**: error exits and the boot contract | Exceptions and contracts are the same class | `lead-programmer` |
| **7** | **N-7**: `uiCapture` swallowing `KeyP` | **Code-level, independent of design, fixable now** | `lead-programmer` |
| **8** | **D-2/D-3 (= C-13/C-14)**: change the mechanic or change the pillar text | Cannot be solved by document sync | **User + `creative-director`** |
| **9** | The remaining W-* items and §3-C's 34 | Local sync | `systems-designer` |

**Batches 1, 2 and 8 are hard serial** — batch 2 is wasted without batch 1, and batch 8 needs your ruling on the mechanic.

---

## §7 NOT SOURCEABLE

The following facts **cannot be established from any source in this project**, and must not be filled from training data:

| Item | Why it cannot be established |
|---|---|
| Canvas↔DOM focus ownership | No page in `docs/engine-reference/web/`; `interaction-patterns.md:726` already marks it NOT SOURCEABLE |
| `PAIR_MIN_COLUMN_PX = 372` | Unmeasured; assumes four fields fit at 14 px (25's OQ7) |
| The real offline-simulation time budget | The concept document admits it is unmeasured on real hardware; only a toy tick was measured on desktop V8 |
| WebGPU behaviour in headless Chrome | The engine reference marks it unverified |
| Whether two same-seed Phaser 4 runs are bit-identical | The engine reference marks it unverified — "show two same-seed runs match before calling a replay exact" |
| Per-domain engine module constraints | `docs/engine-reference/web/modules/` does not exist |

---

## §8 What This Run Did Not Do

By the skill's definition, `/create-architecture` has eight Phases. **Only Phase 0 (partly) ran:**

| Phase | Status |
|---|---|
| 0a Engine context | ✅ Read VERSION/breaking-changes/deprecated-apis/current-best-practices/vue/phaser; **`modules/` does not exist** |
| 0b Design context + TR extraction | ✅ This document |
| 0c Existing ADR scan | ⚠ Only one ADR (`ADR-0001`), status `Proposed`; the formal audit belongs to Phase 5 and **was not done** |
| 0d Knowledge gap inventory | ✅ §4 |
| 0e Existing architecture document | ✅ Does not exist, so this is not an update |
| **1 Layer mapping** | ❌ **Skipped** — blocked by the FAIL |
| **2 Module ownership** | ❌ **Skipped** |
| **3 Data flow** | ❌ **Skipped** |
| **4 API boundaries** | ❌ **Skipped** — this is the section that would lock C-2 |
| **5 ADR audit + traceability** | ❌ **Skipped** |
| **6 Missing ADR list** | ❌ **Skipped** (§3 is effectively its input) |
| **7 Write + 7b sign-off** | ❌ **Skipped** — no document to sign |
| **8 Handoff** | ⚠ Only this baseline handed over |

**The skip is explicit, not silent**: no layer diagram, no module ownership, no interface shapes, no ADR list, and no TD-ARCHITECTURE / LP-FEASIBILITY sign-off — because those two sign the document Phase 7 would have written, and no such section was produced.

---

## §9 Next Steps

1. Repair the design per §6 batches 1–8 (batches 1 and 8 need your ruling)
2. Re-run `/review-all-gdds` — its verdict is the precondition for entering architecture
3. Re-run `/create-architecture` afterwards; only then does `docs.density: thorough`'s full walkthrough mean anything
4. `/test-setup` and `/ux-design` can run in parallel with the repair (they do not depend on the architecture's shape)
5. `/gate-check pre-production` waits for the architecture and ADRs

**This baseline will be re-extracted by the next `/create-architecture` run.** Its value now is that whoever fixes C-2 sees which 21 TR-8 rows and which 19 TR-15 rows their change consumes, instead of guessing.
