# Dungeon Walker (地牢行者) — Master Architecture

## Document Status

- **Version**: 1.1
- **Last Updated**: 2026-12-29
- **Engine**: Web — Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1 / Vue 3.5.46 / Vitest 5.0.5 / Playwright 1.64.1
- **GDDs Covered**: 23 GDDs (systems 1–22 and 25). Of these, **2 modules exist on disk**, 19 are **planned**, and 3 are seams or undesigned
- **Module counts** (use this table for `/create-epics`; do not count from prose):

| Measure | Count | Excluded |
|---|---|---|
| GDD files | 23 | 23/24 undesigned; 26–32 after Alpha |
| **Existing under `src/game/`** | **2** | `save/` (system 1, implemented) + `rules.ts` (a 59-line scaffold, not a system; see the disposition note in §Module Ownership) |
| **Planned, not yet created** | **19** | 5 Foundation + 11 Core + 3 Feature (17/18/19) |
| Non-pure / I/O modules | **2** | 20 (`localStorage`), 21 (`present` returns a view but sits on the Feature UI face) |
| Seams (not modules) | **4** | 22 `?debug=1` · `snapshot.ts` · `loop.ts` · `main.ts` |

> **The previous version of this table was wrong (fixed 2026-12-29, found by TD-PHASE-GATE).** It said "19 modules built," while `ls src/game/` holds only `rules.ts` and `save/` — 19 was the **planned** count, not the **existing** one. `/create-epics` cuts stories from this table; reading it as current state would cut 18 directories that do not exist.

- **ADRs Referenced**: ADR-0001, ADR-0002, ADR-0003, ADR-0004, ADR-0005 (all five Accepted)
- **TR baseline**: 452 requirements, all with permanent IDs (`docs/architecture/tr-registry.yaml`, 452 `active`, 0 validation errors)
- **TR coverage**: **186 / 452 (41.2%)** — but **not "Foundation fully covered"**; Foundation has **23 gaps**. See the Traceability section, recomputed row by row from `requirements-traceability.md` (2026-12-29)
- **TD-ARCHITECTURE**: 2026-12-29 — **CONCERNS (accepted)**; all four findings fixed in v1.1
- **LP-FEASIBILITY**: 2026-12-29 — **CONCERNS (accepted)**; all twelve findings fixed in v1.1

> **What this document is for.** It translates 23 GDDs into a buildable map: which layer each system sits in, what each module exclusively owns, how data flows, what the interfaces look like, which decisions already have an ADR behind them, and which do not.
>
> **What it is not.** Balance numbers, formula derivations and player fantasy live in `design/gdd/` and are not repeated here. This document cites them with file and line only where a cross-module contract needs them.

---

## Engine Knowledge Gap Summary

**LLM training data ends around 2025-05**, when the latest releases were Vite 6.3, TypeScript 5.8, Vitest 3.1, Playwright 1.52 and Phaser 3.88. Every version this project pins is newer, and four are **new majors with breaking changes**.

Every conclusion below touching those four domains carries a mark:

- **[S]** — confirmed in `docs/engine-reference/web/` or by running this repo
- **[J]** — judgment, unverified
- **NOT SOURCEABLE** — no source inside the project; must not be filled from training data

| Risk | Domain | Key changes | Effect on this document |
|---|---|---|---|
| **HIGH** | Vite 8 | Rolldown + Oxc replace Rollup + esbuild; `rollupOptions`→`rolldownOptions`, `esbuild`→`oxc`, object form of `manualChunks` removed | Touches `vite.config.ts` and build scripts only. **Checked**: the current config uses no old form **[S]** |
| **HIGH** | TypeScript 7.0 | Native compiler; **no `tsserver`, no JavaScript API**; `moduleResolution: node`, `baseUrl`, `outFile` become hard errors | `vue-tsc` is unavailable → type errors inside `.vue` are invisible to CI (§5.2) |
| **HIGH** | Phaser 4 | New renderer; filters replace FX and pipelines; Canvas renderer deprecated; several `DynamicTexture` silent traps | Affects 23/24 and `main.ts` only. **Both systems are undesigned** — see OQ-4 |
| **HIGH** | Vitest 5 | `clearMocks` defaults true; un-awaited `resolves`/`rejects` fail; `vi.mock` at top level only | Affects how `tests/unit/` is written, not the architecture |
| **MEDIUM** | Vue 3.5.46 | Released inside the training window, but this repo measured two real faults (plugin unregistered, `tsc` cannot parse `.vue`) — **both fixed** | 25 and the snapshot publish path |
| **LOW** | Playwright 1.53–1.64 | Mostly additive | None |

### NOT SOURCEABLE list — these must not be filled from training data

| Item | Why it cannot be determined | Decision affected |
|---|---|---|
| **Per-domain engine module constraints** | `docs/engine-reference/web/modules/` **does not exist** | Everything. The "engine reach" table comes from five top-level pages only; there is no Phaser or Vue domain page |
| **Canvas ↔ DOM focus ownership** | No reference page; `design/ux/interaction-patterns.md:726` already marks it NOT SOURCEABLE | **ADR-0001**'s HIGH Knowledge Risk is not covered by its own decision → OQ-1 |
| **Whether two same-seed Phaser 4 runs are bit-identical** | The engine reference records it as unverified | If not reproducible, the render layer may never be an input to any verdict. Already designed that way here: rendering reads only |
| **Real-device offline simulation cost** | Concept §389 records it as unmeasured; only a toy tick on desktop V8 was timed | OQ-2 |
| **WebGPU behaviour in headless Chrome** | The engine reference records it as unverified | This project does not use WebGPU; no effect |
| **`PAIR_MIN_COLUMN_PX = 372`** | 25's OQ7: unmeasured, assumes four fields fit at 14 px | 25's coupling invariant; no architectural effect |

---

## System Layer Map

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ PLATFORM        Browser · Phaser 4.2.1 · Vue 3.5.46 · Vite 8.3.4 · TS 7.0.2  │
│                 No project system here — only the API surface called          │
├──────────────────────────────────────────────────────────────────────────────┤
│ PRESENTATION    23 lantern-rendering · 24 isometric-scene · 25 vue-panels     │
│                 30 audio-state-cues (Vertical Slice)                          │
│                 Seams: src/main.ts (boot + Phaser loop) · src/hook.ts         │
├──────────────────────────────────────────────────────────────────────────────┤
│ FEATURE         17 failure-diagnosis · 18 offline-simulation · 19 bag-cap     │
│                 20 save-persistence · 21 return-summary-panel                 │
│                 Seam: 22 debug-time-skip (?debug=1 entry, no module)          │
├──────────────────────────────────────────────────────────────────────────────┤
│ CORE            6 combat-resolution · 7 xp-and-levels · 8 equipment-and-      │
│                 statblock · 9 loot-and-auto-pickup · 10 auto-explore-and-     │
│                 encounters · 11 chest-system · 12 attribute-points-and-       │
│                 respec · 13 essence-and-dismantle · 14 companion-and-         │
│                 stances · 15 boss-build-check · 16 run-progression-stall-     │
│                 and-band-gate                                                 │
├──────────────────────────────────────────────────────────────────────────────┤
│ FOUNDATION      1 state-envelope-and-migrations · 2 counter-rng ·             │
│                 3 item-and-affix-model · 4 floor-and-boss-definitions ·       │
│                 5 attributes-and-derived-stats                                │
│                 Seams: src/game/snapshot.ts (N-8) · src/game/loop.ts (§3.2)   │
│                 · the DOM-free enforced dependency test                       │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Why this split, rather than copying `systems-index.md`

The `Layer` column in `systems-index.md` is **design order** (it says so itself under §Recommended Design Order), not code layer. This document splits by code layer, with two differences:

| System | index `Layer` | This document | Reason |
|---|---|---|---|
| **22 debug-time-skip** | Presentation | **Feature (seam)** | 22's own premise is that it "must exist in a stage that has no Vue and no Phaser" (`debug-time-skip.md`). Putting it in Presentation would make it depend on rendering, yet it has to run in Stage A. **User ruling 2026-12-29**: it is a seam, not a module — it only calls 20 and 18 |
| **23/24 lantern / isometric** | Stage B (`Priority Tier`), `Core` (`Category`) | **Presentation** | `Priority Tier` is a delivery stage, `Category` is a gameplay classification. At the code layer these are Phaser rendering — **the only layer that directly holds engine objects** |
| The other 20 | — | Per index | No conflict |

> **Sync obligation.** The two layer names in `systems-index.md:67-69` ("22 → Feature, 23/24 → Presentation") need a separate small edit after this document lands, or `/create-epics` will read two sets of values. **This document changes no GDD** — that edit is asked for on its own.

### Engine reach (Phase 1's engine-awareness check)

| Layer | System | Engine surface | Risk | Verified? |
|---|---|---|---|---|
| Presentation | 25 | `@vitejs/plugin-vue` 6.0.11, Vue 3.5.46 reactivity, DOM focus | **MEDIUM** | Plugin and shim **measured working** **[S]** (`vue.md`). Single-file build with an SFC passed, 63.8 kB. **Focus NOT SOURCEABLE** |
| Presentation | 23 | Phaser 4 `DynamicTexture`, `BlendModes.ADD/ERASE`, `erase()`, `render()`, `RESTORE_WEBGL` | **HIGH** | ⚠ Comes only from the concept's citations of shipped source. **`modules/` does not exist**; no Phaser domain page. Two silent failures (`addDynamicTexture` returning `null`, blank after context restore) need a 2–3 day spike **[J]** |
| Presentation | 24 | Phaser 4 Scene, `Scale.FIT`, camera, `pixelArt` | **HIGH** | ⚠ As above, NOT SOURCEABLE |
| Presentation | `main.ts` | Vite 8 build, TS 7 type stripping, DOM events | **HIGH** (build) / LOW (runtime) | Vite/TS part **[S]**: config uses no old API; `tsc --noEmit` is already the build gate |
| Foundation / Core | **all of 1–22** | **None** | **LOW** | ✅ Plain TypeScript. Concept §361 decision 1 and index C-4's "DOM-free rules = an ADR plus a dependency test" |

**The most important row above is the last one.** Taking the 19 pure rule modules from the count table: zero engine calls. The three HIGH RISK engine domains (Vite build, Phaser rendering, TS compiler) land on **2 undesigned systems (23/24) + 25 + 3 seams**; the other 19 modules carry syntax-level TypeScript risk only, not API-level.

---

## Module Ownership

**Directories are cut per GDD system number, one module per system.** The interfaces between GDDs are already written in system numbers (`isStalled(progression)`, `compose(equipped, points, deriveAffixes)`), so cutting by number makes "which GDD owns this file" answerable at a glance. Cutting by technical concern (`combat/`, `economy/`) runs straight into whether system 6 is combat or gameplay.

### Foundation layer

| Module | Owns (sole writer) | Exposes | Consumes | Engine API |
|---|---|---|---|---|
| **`src/game/contracts/` (new; no system owns it)** | **Shared types only, zero behaviour**: `Stance`, `StanceModifiers`, `Attribute`, `PointAlloc`, `BaseStats`, `GameState`, `FloorInput`, `CombatInput` | `export type` / `export interface` only | **None** — not even `rng` | None |
| `src/game/save/` **exists** | `schemaVersion`, `sliceVersions`, `SaveFile`, the slice registry, the round-trip guard. **`ENVELOPE_MIGRATIONS` is not a constant of this module** — it is a `CodecDeps` argument to `createCodec` (`src/game/save/codec.ts:29-40`); the constant to create lives in the **caller** (`main.ts`'s boot path), shaped by system 1's types | `load`, `encode`, **`createCodec`**, `createRegistry` (→ `RegistryResult`), `roundtrip` | **None** (never reads a slice's own fields) | None |
| `src/game/rng/` | `rng.cursor`, `RNG_DOMAIN` | `hash32`, `allocEvent`, `nextUint32`, `makeRng` (migrated from the scaffold `rules.ts`, see below) | None | None |
| `src/game/item/` | `Item` shape, `BASE_TABLE`, `RARITY_RANK`, row semantics of `RARITY_WEIGHTS` | `makeItem`, `deriveAffixes`, `slot`, `BASE_TABLE` | `rng.makeRng`, `rng.hash32` | None |
| `src/game/floors/` | all 15 `FloorDefinition` rows, `BossDef`, `levelCap`, `incomingPEN`/`stun`, **declaring** `hazard` | `FLOORS`, `FLOOR_COUNT`, load-time validation | None | None |
| `src/game/stats/` | five attributes, `BASE_SUM = 50`, `POINT_VALUE = 1`, F1–F5 | `derive(points)` | **None** | None |

> **`src/game/rules.ts` is the existing scaffold, and this document owns it.** It is 59 lines of moving square (`State`, `STEP`, `makeRng`, `update`), imported by `src/main.ts:7` and `tests/unit/rules.test.ts:4`. **It appears in none of the rows above because it is temporary code, not a system.** Disposition: `makeRng` moves into `rng/`; `State`/`STEP`/`update`/`FIELD` are deleted when systems 2 and 10 land, with `main.ts` and `rules.test.ts` changed in the same batch. **Without this sentence the deletion is a story nobody writes.**

> **The `.vue` type-checking gap — this document narrows it; it does not close it.** `src/shims-vue.d.ts:11-16` declares every SFC as `DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>`: **module shape only**. Moving `21.present` into `.ts` checks the **producer**, but cannot check whether a panel's `defineProps<{ view: SummaryView }>()` matches it — `Record<string, unknown>` erases both ends, and that is precisely the 21→25 contract this document cares about. **The honest statement is that the convention narrows the gap, not closes it.** Fix: export a plain-TS `PanelProps` per panel and assert it at runtime in dev builds; leave the visual half to the mandatory per-panel screenshot AC; keep `vue-tsc`-on-TS-6 as a named open question rather than an implied closure.

> **Why `contracts/` exists: it breaks Core's two cycles.** As the GDDs are bidirectionally written, `6 ↔ 14` (6 reads stance multipliers; 14 depends on 6 and 10) and `8 ↔ 12` (8 reads `points`; 12 depends on 5/7/8) are two **real module-level cycles**. ESM tolerates cycles, but **load-time TDZ explodes them**, and system 4 is explicitly a load-time validator (see below) — a TDZ throw at module load cannot be caught by `main.ts` (`src/game/save/registry.ts:4-7` records this already-fixed bug).
>
> The fix: **types go to `contracts/`, values stay with their owner.** What 6 needs from 14 is the **shape** of `StanceModifiers` — a type, and `import type` is erased at compile time, creating no runtime edge. What 6 needs of the multipliers is their **values** — folded by the caller (10's `toFloorInput`) and passed in, so 6 imports nothing from `companion/`. Likewise 8 needs `PointAlloc`'s shape (a type) and the actual numbers (an argument). **The enforced dependency test must add a DFS cycle check**, or both cycles come back on the first refactor.

> **System 5's zero dependencies are an acceptance test, not a style.** The index says it plainly: "5 must be designable without knowing any boss mechanic." If `stats/` ever imports from `floors/` — even just a type — Foundation is carrying Feature's design. ADR-0004's enforced dependency test should cover this.

> **System 4 is the only module in the project with load-time assertions.** Its GDD requires `stunMs_base < periodMs`, the per-band `enemyArmor` distribution and the 15-row band coverage to be checked **at load** (throwing, never entering the game). Deliberate: if the wall's data is wrong the wall's verdict is meaningless, and the wall's verdict is all of Pillar 5.

### Core layer

| Module | Owns | Exposes | Consumes |
|---|---|---|---|
| 6 `combat/` | `resolveFloorCombat`, the closed-form timeline, armour/corrosion/CC | `resolveFloorCombat`, `CombatOutcome` | `stats`' folded attributes, `floors`' `EnemyRow`, `companion`' multipliers |
| 7 `xp/` | **all three fields of the `levels` slice** (`level`/`xp`/`unspentPoints`) — sole writer | `grantXP` (five args), `spendPoint`, `isCapped` | 6 |
| 8 `equip/` | **the single fold point**, every `equip` slice field (incl. `submittedBuild`) | `compose`, `readFinal` | 3, 5, 12 (`points` values), 14 (`Stance` type, `import type` only) |
| 9 `loot/` | `LOOT_BY_BAND`, the drop lifecycle, `passesFilter`, `filteredOut` count | `dropOne`, `onCombatResult`, `passesFilter` | 2, 3, 4, 16 (`isStalled`'s boolean) |
| 10 `explore/` | `rooms` semantics, encounter timing, hazard **implementation**, `advanceOneSecond`, **`toFloorInput`** | `advanceOneSecond`, `stepFloor`, `toFloorInput` | 2, 4, 6, 14 (`StanceModifiers` values) |
| 11 `chest/` | `chests.queue` / `chests.pending`, `CHEST_CAP`, `BOSS_CHEST_RARITY` | `scheduledChests`, `accumulateChests`, `openChest`, `consumeChests` | 2, 3, 9, 16 (boolean) |
| 12 `points/` | **owns only `equip.points`**, and the conservation law's check | `allocate`, `respec` | 5, 7 (`spendPoint`), 8 |
| 13 `essence/` | `essence.value` / `essence.accumulator` | `applyOverflow`, `dismantle`, purchases | 3, 9 |
| 14 `companion/` | the three `Stance` values, `StanceModifiers`, `COMPANION_DAMAGE = 10` | the enum and multiplier table | 6, 10 |
| 15 `boss/` | `resolveBoss(build, bossDef)` **two args, no rng**, `checks[]` | `BossOutcome` | 6's timeline, 8, 14, 4 |
| 16 `progression/` | all five `progression` fields, `StopReason` | `isStalled`, `canWalk`, its writers | 4, 15, 7 (one-way) |

### Feature layer

| Module | Owns | Exposes | Consumes |
|---|---|---|---|
| 17 `diagnosis/` | `Diagnosis`, `Mechanism`, `Unit` | `diagnose` | 15's `checks[]`, 6, 8 |
| 18 `offline/` | `AbsenceOutcome`, `SimTuning`, the 42,000 s loop bound | `simulate` | **13 upstreams** — calls them, owns no field |
| 19 `bag/` | the `bag` slice (`items`/`capacity`/`filterPresets`), **no eviction, no dedupe** | `admit` | 3, 13, 1, 20 |
| 20 `persistence/` | the `session` slice, `localStorage`, its four session writers, `IDLE_GAIN_CAP_SEC` | `load`, `save`, `advanceSession`, `settleAbsence`, `setAutoOpenChests` | 1, 2 |
| 21 `summary/` | `SummaryView`, `present` (**logic in `.ts`, not `.vue`**) | `present` | 18, 13, 17, 11, 9, 19 |
| 22 (seam) | — | the `?debug=1` entry | 20, 18 |

### Presentation layer and seams

| Module | Owns | Engine API | Risk |
|---|---|---|---|
| 25 `src/ui/` | `.vue` panels, snapshot subscription | Vue 3.5.46, `vite-plugin-singlefile` | MEDIUM |
| 23 `src/scene/lantern/` | the darkness `DynamicTexture`, ADD light pools, `RESTORE_WEBGL` handling | Phaser 4 | **HIGH** |
| 24 `src/scene/iso/` | one parameterised scene `setFloor(id)`, boss strategy `step()` / `present()` | Phaser 4 | **HIGH** |
| `src/main.ts` | boot composition, `uiCapture`, audio unlock | Phaser 4, DOM | HIGH (build) |
| `src/game/snapshot.ts` | snapshot assembly, **preserving reference identity** (N-8) | None | LOW |
| `src/game/loop.ts` | the online 1 Hz logic step, **only calling pure functions in C-3 order** | None | LOW |
| `src/hook.ts` **exists** | the Playwright drive surface | DOM | LOW |

## Dependency graph (module level, not system level)

```
                        ┌──────────────┐
                        │  main.ts     │  boot · uiCapture · audio
                        └──────┬───────┘
             ┌─────────────────┼─────────────────┐
             ▼                 ▼                 ▼
        ┌─────────┐      ┌──────────┐      ┌──────────┐
        │ scene/  │      │   ui/    │      │  loop.ts │
        │ 23 · 24 │      │    25    │      │ (seam)   │
        └────┬────┘      └────┬─────┘      └────┬─────┘
             │                │                  │
             │           ┌────┴─────┐            │
             │           │ snapshot │            │
             │           └────┬─────┘            │
             ▼                ▼                  ▼
        ═══════════════════════════════════════════════════
                   rule surface (DOM-free)
        ═══════════════════════════════════════════════════
             │                │                  │
             │      ┌─────────┴────────┐         │
             │      ▼                  ▼         ▼
             │  ┌────────┐        ┌────────┐  ┌────────┐
             │  │  21    │        │  17    │  │  18    │
             │  └───┬────┘        └───┬────┘  └───┬────┘
             │      │                 │           │
             │      ▼                 ▼           ▼
             │  ┌────────┐        ┌────────┐  ┌────────┐
             │  │  11    │        │  15    │  │  10    │
             │  │  13    │        └───┬────┘  └───┬────┘
             │  │  19    │            │           │
             │  └───┬────┘            │           │
             │      │                 │           │
             ▼      ▼                 ▼           ▼
        ┌──────────────────────────────────────────────┐
        │  8 · 9 · 12 · 14 · 16     (Core)             │
        │                                              │
        │  cycles (import type only; no runtime edge):  │
        │     6 ⇢ 14   6 reads the shape of StanceMods  │
        │     8 ⇢ 12   8 reads the shape of PointAlloc  │
        │  value edges (one-way, runtime):              │
        │     10 → 14 (multipliers) · 12 → 7 (spendPoint)│
        │     8  → 6  (folded Block, passed in by 10)   │
        └───────────────────┬──────────────────────────┘
                            ▼
        ┌──────────────────────────────────────────────┐
        │  1 · 2 · 3 · 4 · 5   ·  contracts/ (types)   │
        └──────────────────────────────────────────────┘
```

**Where there is no arrow, there is no dependency.** System 5 has no arrow to 3 or 4 (its acceptance test); 20 has no arrow to 18 (index C-3 states "20 ← 1, 2 — not ← 18").

**The distinction between `⇢` and `→` is the point of this section.** `⇢` is an `import type`, erased at compile time — **no runtime dependency, no load-order constraint**. `→` is a runtime call. Both Core cycles (6↔14, 8↔12) exist **only** in the `⇢` tier; the moment someone promotes a `⇢` to `→` (say, letting 6 `import { COMPANION_DAMAGE } from './companion'`), the cycle becomes runtime and the load-time validator can TDZ. **The enforced dependency test must distinguish the two tiers.**

---

## Data Flow

### 3.1 Boot path — the contract `src/main.ts` implements

Defined by systems 20's R4/R5 and index C-3, implemented in `main.ts`. **20 does not own a `bootstrap()`** — that would make 20 depend on 18, which the index forbids.

```
DOMContentLoaded
  │
  ├─ 20.load()  ── localStorage → 1.load(bytes)
  │     ├─ loaded | fresh          → carry on
  │     └─ salvaged | ok:false     → **export `raw` first, then tell the player**
  │                                   (never silently overwrite; Safari ITP ~7 days,
  │                                    export is the only insurance)
  │
  ├─ 20.advanceSession(session, now)          now = floor(Date.now() / 1000)
  │     ├─ absent = max(0, now − lastSeenAt)       ← a clock rollback clamps to 0
  │     ├─ lastSeenAt = max(lastSeenAt, now)       ← high-water mark, not "last seen"
  │     ├─ absent > ABSENCE_THRESHOLD_SEC(60) → currentSessionId += 1
  │     └─ elapsedFor18 = min(absent, IDLE_GAIN_CAP_SEC = 21600)
  │
  ├─ if !session.absenceSettled AND elapsedFor18 > 0:
  │     ├─ draw the "computing" screen first (first frame lands; see OQ-2)
  │     ├─ next frame: 18.simulate(state, elapsedFor18, tuning)
  │     │            → { state', outcome, diagnoses }        diagnoses length 0–1
  │     └─ 21.present(outcome, chests.queue) → SummaryView → 25 screen 1
  │         screen 2 ends → 20.settleAbsence()      ← must persist, or chests reopen
  │
  ├─ 22's debug entry (?debug=1) bypasses this path:
  │     20.advanceSession(lastSeenAt + n) → 18.simulate —— the same simulate, not a copy
  │
  └─ 24.setFloor(progression.floor) → Phaser scene starts → 25 subscribes to snapshots
```

**Synchronous, all on the main thread.** The only blocking point is step 4; see OQ-2.

> **This boot path amends 20's R13; it does not restate it.** 20's R13 specifies a **synchronous** boot: `load → absent → simulate → present → world`. And 18's X12 (`offline-simulation.md:863-867`) records that this creates a contract conflict: "there is not a single frame on the synchronous path in which to render a loading state," and states "**needs backfill: 20 must decide between 'present first, fill in world asynchronously' and 'accept one longer blank screen.'**" This document chooses the **former** (draw "computing," then `simulate` on the next frame). **This is not something the architecture can decide alone** — it is a contract amendment to 20, to be landed in 20's GDD with a first-run assertion that the first frame really is drawn before the world starts.

### 3.2 Online frame path — the `src/game/loop.ts` seam

```
rAF (driven by Phaser 4, 60 Hz rendering)
  │
  ├─ dt = min(delta, 0.25)                  ← concept §397: this clamp is correct, keep it
  ├─ acc += dt
  │    while (acc >= 1): acc -= 1;  loop.stepSecond(state, input, tuning)
  │
  └─ draw (60 Hz) — reads state, writes nothing
```

`loop.stepSecond` is a **seam**. It contains no game rule; it only wraps the calls in C-3 order:

> **The test harness changes meaning 60-fold; that cost must be written down.** The existing `src/main.ts` drives `?manual=1` and `window.game.step(n)` at `STEP = 1/60` (`src/game/rules.ts:23`); `tests/integration/boot.spec.ts:39-40` and `ui-capture.spec.ts:20-24` both use `step(60)` to mean "about one second." **Once the logic step is 1 Hz, `step(n)` must mean n logic seconds, and `?manual=1` turns the accumulator off.** All three integration suites change meaning 60:1 and must be rewritten in the same batch; **otherwise they will be "fixed" by changing the numbers until they pass, at which point they no longer test the same thing.** The `step` contract in `hook.ts` changes too — it is Playwright's only drive surface.

```
stepSecond(state, input, tuning):
  // This is the ONLY implementation of the C-3 chain for the online loop.
  // Where the numbered chain elsewhere disagrees with this function, this function wins.

  1.  stale = 16.isStalled(progression)
  2.  due   = 11.scheduledChests(t) − alreadyHeld ;  due = stale ? 0 : due
      { chests, cursor } = 11.accumulateChests(chests, cursor, due, lootBand)
         // returns the slice AND the cursor; cursor is a uint32, not a slice —
         // it cannot be assigned to the same variable
  3.  { floorInput', events, elapsedSec } = 10.advanceOneSecond(floorInput)
         // contains 6.resolveFloorCombat; inside a boss floor also 15.resolveBoss
         // at an encounter's end elapsedSec = ceil(tMs/1000), possibly >> 1
         // (one encounter can model 27+ game seconds)
  4.  acc += (elapsedSec − 1)        // ← the key line: give the game seconds back
         // without it, one encounter covers one wall-clock second while the offline
         // side advances by elapsedSec → "8 h watched" and "8 h offline" diverge at once
  5.  after each encounter:
        9.onCombatResult(seed, outcome, floor, lootBand, cursor, filter, stale)
          → 19.admit → (overflow) 13.applyOverflow
          → (win | retreat) 7.grantXP → (on level-up 7 adds unspentPoints itself; 12 is not involved)
  6.  boss lost: 17.diagnose → 16.recordFailure
  7.  return state'
```

**`8.compose` is absent here, deliberately.** It runs **on state change** (after a loadout submit, an allocation, an equip swap, a respec) and its result is cached in `equip.submittedBuild.block`; `stepSecond` reads the cache. That is why 8 precedes 10 in the numbered chain yet never appears in the per-second loop — **the chain describes "one full decision," the loop describes "what happens in one second."** The first draft listed the literal chain with 8 in it a second time, contradicting this section; **that duplicate is deleted.**

> **Why `loop.ts` must exist.** Without it, `main.ts` grows one copy of the C-3 chain while 18 holds another — **two orders mean two random streams, which mean two saves** (index C-3, counter-rng R2). `loop.ts` is of a kind with `snapshot.ts`: it owns no field and only calls things in order. It is **not the 23rd system** — it registers no slice and does not count toward the module count.

### 3.2a A hidden tab — which gap is dropped, and which is simulated

`dt = min(delta, 0.25)` is correct (concept §397), but it **discards** the excess, and §3.2 never said where the excess goes. A rAF throttled to 1 Hz in a background tab makes the simulation run at a quarter of wall-clock; thirty seconds away leaves the player 22 seconds short. That is not "offline," because 30 < `ABSENCE_THRESHOLD_SEC = 60`, so `20.advanceSession` never runs.

**The rule (filling §3.2's gap):**

```
visibilitychange → hidden:
    session.lastSeenAt = max(lastSeenAt, now)   ← 20's writer; a high-water mark

visibilitychange → visible:
    gap = now − lastSeenAt
    if gap > ABSENCE_THRESHOLD_SEC(60):
        elapsedFor18 = min(gap, IDLE_GAIN_CAP_SEC)
        → 18.simulate(...)                      ← the same call as the boot path
    else:
        // short gap: no simulate, but **not dropped either**. Fold it into acc
        acc += gap
    acc = min(acc, 4)                           ← upper bound: one wake-up must not
                                                   push a huge acc into the loop
```

**Why a short gap folds into `acc` rather than calling `simulate` again:** `simulate` is "the complete settlement of one absence" — it writes `progression`, produces an `AbsenceOutcome`, and shows the morning report. A 30-second tab switch must not raise a morning report. **The boundary is the single number 60** — the same number as 20's session boundary, which is 20's own design ("one number, two jobs, and they must match") showing up here.

**`acc = min(acc, 4)` is deliberate.** Without it a system-sleep wake (gap possibly hours, but intercepted before the 60-second branch) would push the whole gap into `acc`, and `while (acc >= 1)` would run thousands of times in one frame — the same thing the `dt` clamp guards against, on a different path.

### 3.3 Save path

```
Player decision points (20's R3 table)
  ├─ submit loadout (8) · allocate/respec (12) · stance change (14) · dismantle/tier-up (13)
  ├─ panel close (21's screen 2 ends → absenceSettled must persist)
  ├─ chest sequence ends (bag and essence changed)
  └─ visibilitychange → hidden (last chance; contains no tick)
        │
        └─ 1.encode(slices, meta) → EncodeResult → 20.setItem(key, bytes)
              └─ QuotaExceededError → catch → export `raw` → tell the player (never swallow)

**Forbidden**: combat ticks, room advance, anything inside the 1 Hz loop
**Dedup**: one "dismantle 5 items" is one decision and one write; the caller merges.
         20 builds in no throttle (a throttle would hide the caller's bug)
```

### 3.4 Snapshot publish path (ADR-0001 + 25's R1/R1b)

```
After the 1 Hz logic step (not every frame)
  └─ snapshot(state, prev)        an unchanged slice passes through as the SAME reference
        └─ shallowRef.value = next    re-renders only when === changes
              └─ 25's panels read and format; never write back
```

> **Reference identity is a contract, not an optimisation.** A rebuilt-but-deep-equal slice re-renders every panel on every publish, and **no test fails**. That is 25's R1, and the likeliest place for this architecture to degrade silently.

### 3.5 Logic tick rate = 1 Hz — **decided**

**This is a decision, not a blank left open.**

- **Reason 1 (every rule is already in whole seconds):** 6 is closed-form (strike count comes from integer division, independent of tick rate, `combat-resolution.md:24`); 11's boundary is 2160 whole seconds; 10's `advanceOneSecond` is per second; 18's `elapsedSeconds` is an integer. **No rule makes a decision below one second.**
- **Reason 2 (online and offline are the same frequency):** system 2's E2 requires a **refusal** on `tickHz` mismatch, and forbids "best-effort replay". At 1 Hz the online loop and 18's segment driver **run at the same frequency**, so E2's refusal branch can never fire in the MVP. It is not a rule that stops a player; it is an assertion that the two paths are physically one.
- **Reason 3 (60 Hz is the render rate, not the rule rate):** conflating them is exactly the "different history" E2 exists to prevent.

**Landing**: `meta.tickHz = 1`, written by 20. (20 owns the `session` slice, but `tickHz` lives in the envelope's `meta`: system 1 owns the schema, 20 writes the value.)

> **One thing had to change before this could land — and has (2026-12-29).** System 1's validator originally accepted only `tickHz ∈ {30,60}` (`state-envelope-and-migrations.md:83,151,229` and three sites in `src/game/save/codec.ts:82,369,413`), so a save written under this ruling **would be rejected by its own `invalid-meta`** — the player could not save, and the failure would land at save time, the worst possible moment.
>
> It now accepts **`{1,30,60}`**, with two regression tests (`tests/unit/state-envelope/codec.test.ts`: accepts `1` and reads it back; refuses `0/2/59/61/-1`). **The new test was watched failing first**, then went green with the fix (68 passed).
>
> **This is a constraint, not a "changed a number" note**: `tickHz`'s **range is owned by system 1's validator**, and this document's ruling only names one value it must contain. Anyone tightening that set later must change this section and `counter-rng`'s E2 together, or they will create the same deadlock a second time. System 2's OQ5 says as much: "this document only requires the save to record it and compare it on replay; **it does not fix the value**" — the validator pinned it too early.

**Reversal condition**: if real-device measurement shows the offline budget is comfortable *and* some future rule needs sub-second decisions (Alpha's 26/27/28 might), this needs a new ADR **and a change to both 18 and loop** — never only one.

### 3.6 Error and failure paths

| Failure | Where | Handling | Who |
|---|---|---|---|
| Corrupt save / failed migration | `1.load` | `ok:false`, **writes nothing**; 20 exports `raw` then tells the player | 1 → 20 |
| `essential:false` slice migration fails | `1.load` | Falls back to `make()`, `salvaged` | 1 |
| `stored > current` (future version) | `1.load` | The failure path, **distinguishable from "corrupt"** so 20 can say "please update" | 1 → 20 |
| Quota full | `localStorage.setItem` | Throws synchronously → caught → export path | 20 |
| `BuildError` (illegal loadout) | **before** 18's loop | 18 validates and throws; the `main.ts` boot path catches. **No seventh `stopReason`** (it would collide with 21's AC19/E2) | 18 → main |
| Diagnosis bit-exact re-derivation differs | 17's R10 | Throws `DiagnosisMismatch`; never returns a partial object | 17 |
| Non-`uint32` RNG input | any function in 2 | Throws `RangeError('rng-input-not-uint32')` | 2 |
| `tickHz` mismatch | the replay entry | Throws `RangeError('tick-hz-mismatch')`, reporting `{stored, current}` | 2 |

### 3.7 Cross-thread boundaries

**The MVP has no cross-thread data flow.** Offline simulation runs on the main thread (OQ-2); rendering and rules share one thread; no Worker, no `SharedArrayBuffer`, no `crossOriginIsolated`.

**If OQ-2 turns into a Worker**, exactly one thing crosses the boundary: the inputs and return value of `simulate(state, elapsed, tuning)`. It is already `structuredClone`-safe (system 1's round-trip guard asserts this), so only the caller changes — 18 does not.

---

## API Boundaries

Cross-module contracts only. Module-internal functions are not listed.

### Foundation

```ts
// ─── 1 state-envelope-and-migrations ─────────────────────────────────────
// src/game/save/ is implemented; the following matches the current exports
load(bytes: string | null): DecodeResult
encode(slices: SliceMap, meta: EnvelopeMeta): EncodeResult
createRegistry(rows: SliceDef[]): RegistryResult    // named failures; never throws at load

type DecodeResult =
  | { ok: true; kind: 'loaded' | 'fresh' | 'salvaged'; slices: SliceMap
      recovered?: string[]; lost?: string[]; raw: string }
  | { ok: false; reason: FailureReason; raw: string }   // closed set of eight

// Invariant: on any ok:false, **nothing is written** (memory SliceMap and stored bytes
//            both unchanged)
// Invariant: decode is a fixed six-stage pipeline; the envelope chain runs **before**
//            the registry check
// Invariant: CURRENT is monotone non-decreasing (a deployment constraint; a rollback
//            release locks out every live save)

// ─── 2 counter-rng ───────────────────────────────────────────────────────
hash32(seed: uint32, domain: RNG_DOMAIN, subject: uint32, index: uint32): uint32
allocEvent(cursor: uint32): { eventId: uint32; nextCursor: uint32 }  // the only cursor mutation
nextUint32(seed: uint32, domain: RNG_DOMAIN, subject: uint32, index: uint32): uint32
makeRng(seed: number): () => number      // kept: affix derivation needs a **stream**, not a point

const RNG_DOMAIN = { GENERIC: 0, LOOT: 1, ENCOUNTER: 2, CHEST: 3 } as const
// Build-time closed set, contiguous from 0; an unregistered domain throws unknown-rng-domain
// Every input must pass isUint32, else RangeError('rng-input-not-uint32')

// ─── 3 item-and-affix-model ──────────────────────────────────────────────
type Item = { baseId: string; rarity: Rarity; ilvl: int; affixSeed: uint32 }
makeItem(baseId, rarity, ilvl, affixSeed): Item
deriveAffixes(item: Item, algoVersion: int): Affix[]
slot(baseId: string): Slot
const BASE_TABLE: Readonly<Record<lootBand, readonly BaseRow[]>>   // consumed by 9's F2

// ─── 4 floor-and-boss-definitions ────────────────────────────────────────
const FLOORS: readonly FloorDefinition[]     // exactly 15 rows
const FLOOR_COUNT = 15
// Load-time validation (throwing at module load, never entering the game):
//   stunMs_base < periodMs · the per-band enemyArmor distribution · 15-row band coverage

// ─── 5 attributes-and-derived-stats ──────────────────────────────────────
derive(points: PointAlloc): BaseStats        // five attributes + derived; no dep on 3 / 4
const BASE_SUM = 50
const POINT_VALUE = 1                        // C-1 ruling; the three bands total 141 / 151 / 161
```

### ← Two interfaces the first draft used but never defined

`GameState` and `FloorInput` were used throughout and defined nowhere. Without definitions, the first programmer invents one and the second invents another — and a disagreement over whether `hazard` is the declaration or the implementation splits online from offline immediately.

```ts
// src/game/contracts/game-state.ts
// GameState is **not** SliceMap (that is Record<string, unknown>, untyped at runtime).
// It is "every slice in the registry, named with its own type." Same shape; GameState is
// its typed face.
type GameState = {
  rng:         RngSlice;          // 2  · { cursor: uint32 }
  equip:       EquipSlice;        // 8  · { equipped, submittedBuild }
  bag:         BagSlice;          // 19
  essence:     EssenceSlice;      // 13
  progression: ProgressionSlice;  // 16
  levels:      LevelsSlice;       // 7 (all three fields)
  chests:      ChestsSlice;       // 11
  session:     SessionSlice;      // 20
}
// Invariant: GameState's key set === SLICE_KEYS (system 1's build-time closed set).
//   A new slice must change both, or GameState and SliceMap drift silently — ADR-0003's
//   round-trip guard should cover this.

// The envelope's three non-slice values (tickHz / seed / affixAlgoVersion) are **not** in
// GameState; they live in EnvelopeMeta. simulate takes GameState plus the derived params.
```

```ts
// src/game/explore/floor-input.ts — **10 owns this builder**
toFloorInput(state: GameState): FloorInput
// Fold order: 5.derive(levels.points) → 8.compose(equipped, points, deriveAffixes)
//             → 8's cached submittedBuild.block.flat (already base + gear + points)
//             → add 14's StanceModifiers values → add 4's hazard **declaration**
// FloorInput = {
//   floor: int, cursor: uint32,
//   player: { POW, SPD, RES, VIT, HP, PEN_permille },   // folded, top-level
//   stance: StanceModifiers,                            // 14's **values**, fetched here
//   roomsDone: int,
//   hazard: 'none' | 'narrow' | 'corrosion',            // 4's **declaration**
// }
// Invalidation rule: **rebuild only on state change** (loadout submit / allocation /
//   respec / equip swap / level-up), cached in equip.submittedBuild; stepSecond reads it.
// **hazard: FloorInput carries 4's declaration; 10 implements it** (corrosion's armour
//   halving happens in 6's input, not in a second combat implementation inside 10).
//   Without this sentence two hazard implementations appear.
```

### Core

```ts
// ─── 6 combat-resolution ─────────────────────────────────────────────────
resolveFloorCombat(input: CombatInput): CombatOutcome
// **Exactly one parameter; no rng, no seed.** Isomorphic to resolveBoss: not "provided but
//   unused" but **absent from the type** (combat-resolution.md:72, :167; control-manifest
//   line 35 forbids an rng parameter in a boss or floor-combat signature — the first draft
//   added a seed, now deleted)
// Closed-form; integer ms; strike count by integer division → tick-rate free (AC28)
// CombatInput carries **top-level** five attributes + PEN_permille + stance: StanceModifiers
//   + companionDmg (already stance-multiplied) + hazard    ← folded by 10's toFloorInput
// Reads no gear, no floors, no clock, rolls no random

// ─── 7 xp-and-levels ─────────────────────────────────────────────────────
// **7 owns all three fields of the levels slice and is its sole writer** (xp-and-levels.md:89 R1)
type LevelsSlice = { level: int; xp: int; unspentPoints: int }

grantXP(level, xp, unspentPoints, levelCap, gain)
  -> { level, xp, unspentPoints, gained, discarded }
// Five args — the only form after N-9 (the old three-arg shorthand was deleted).
// Fully expanded and pure: a replay needs five numbers, not the whole state
spendPoint(state, attr): state'      // 12 changes unspentPoints **through this**, never directly
isCapped(levels: LevelsSlice, levelCap: int): boolean
// On level-up grantXP adds unspentPoints **itself** — 12 is not involved
// (the first draft had 7 call 12.grantPoint; reverted)

// ─── 8 equipment-and-statblock ───────────────────────────────────────────
compose(equipped: Equipped, points: PointAlloc, deriveAffixes: Deps): StatBlock
// **The project's single fold point** (C-2). StatBlock.flat = final five attributes
//   = base + gear + points
readFinal(block: StatBlock): StatBlock       // the identity 15 uses (assembleBuild deleted)
// Owns every equip slice field: equipped · submittedBuild = { block(folded), points, stance }

submit(state: GameState): GameState
// **The whole hook of Pillar 5; system 8's only function that actively ends a judgement.**
// It folds the current equipped+points+stance into a new submittedBuild, writes it into
// the equip slice, and **returns a new GameState** (never mutates in place). Semantics
// from equipment-and-statblock.md:38-40: "calculating is just a process ... the time gap
// of 'what I submitted last time' is what is unique here" — without a submit step,
// "your loadout is the answer" degrades to "change it and know the result at once",
// which is trial and error, not judgement.
//
// Caller: the submit button in 25's settings/loadout panel (the only UI entry).
// Invariants:
//   - Pure: reads no clock, rolls no random; two submits of the same state are
//     bit-identical
//   - A submit **does not reset** progression: `consecutiveBossLosses` belongs to 16,
//     and submit never touches it
//   - A submit **does not advance time**: the gap comes from the player being away,
//     not from a sleep inside submit
//   - It does **not** validate the loadout — that is compose's `BuildError` (§3.6)
//
// ⚠ **Unbounded retries are a known open hole** (run-progression-stall-and-band-gate.md:868
//   OQ4): the check is deterministic (15 has no rng) and respec is free, so repeated
//   submits let a player **enumerate the build space** instead of judging. This cannot be
//   solved at this layer — it belongs to Pillar 4/5's notion of "judgement", and its answer
//   shape is "a cap on consecutive attempts per boss instance". **This interface does not
//   implement that cap, but naming it here keeps the gap visible.**

// ─── 9 loot-and-auto-pickup ──────────────────────────────────────────────
dropOne(seed: uint32, subject: uint32, lootBand: band, floor: int): Item
// subject is derived by the caller: combat = hash32(seed, LOOT, eventId, 0)
//                                   chest  = hash32(seed, CHEST, eventId, i)
onCombatResult(seed, outcome, floor, lootBand, cursor, filter, stalled: boolean)
  : { items, cursor, filteredOut: int }
// stalled is computed by the caller from 16.isStalled — **9 does not take the
//   progression slice** (N-B)
passesFilter(item: Item, preset: FilterPreset): boolean

// ─── 10 auto-explore-and-encounters ──────────────────────────────────────
advanceOneSecond(input: FloorInput): AdvanceResult
// The per-second primitive, **system 15's only call site** (N-5);
//   contains 6.resolveFloorCombat, and inside a boss floor also 15.resolveBoss
stepFloor(input: FloorInput): FloorResult      // convenience wrapper, offline whole-floor only
//
// FloorInput = { floor, cursor, player(folded five attributes + PEN), stance, roomsDone, hazard }
// Reads no clock, rolls no random — the clock belongs to the caller (18 or loop.ts)
// Neither 18 nor loop may "call stepFloor per floor and pretend it was per second"

// ─── 11 chest-system ─────────────────────────────────────────────────────
scheduledChests(elapsedSec: int, alreadyHeld: int): int      // pure entitlement; allocates no eventId
accumulateChests(chests, cursor, dueCount, lootBand): ChestsSlice   // dueCount = 0 when stalled
openChest(...)                                               // F3; R4's duplicate deleted (C-5)
consumeChests(chests, n): ChestsSlice
// **One chest, one ordinal** (C-5): one allocEvent at accumulation; opening uses
//   nextUint32(seed, CHEST, eventId, i)

// ─── 12 attribute-points-and-respec ──────────────────────────────────────
// **12 writes neither slice directly.** unspentPoints goes through 7's spendPoint
//   (attribute-points.md:104); points lives in the equip slice and 8 folds it into
//   submittedBuild
allocate(...): ...      // calls 7's spendPoint semantics (attribute-points.md:96 spendPoint(state, attr))
respec(...): ...        // refunds every point; free (Pillar 4)
// The conservation law `unspentPoints + Σpoints = level − 1` is **checked** here in prose,
//   but its **enforcement point** is 8's compose (the only function that sees both slices).
//   Who implements the assertion is open — OQ-6.

// ─── 13 essence-and-dismantle ────────────────────────────────────────────
applyOverflow(essence: EssenceSlice, n: int): EssenceSlice   // 0.005/item, integer accumulator
dismantle(...)                                              // 1.0 in-session / 0.005 carried over
// All three 0.005 channels feed the same accumulator: bag overflow · filteredOut ·
//   carried-over manual dismantle (C-4)

// ─── 14 companion-and-stances ────────────────────────────────────────────
type Stance = 'guard' | 'burst' | 'disrupt'     // exactly one is active, always
type StanceModifiers = { damage; interval; heal; incomingPen }   // four multipliers
const COMPANION_DAMAGE = 10                     // 43% of player output (W-1)

// ─── 15 boss-build-check ─────────────────────────────────────────────────
resolveBoss(build: SubmittedBuild, bossDef: BossDef): BossOutcome
// **Exactly two parameters, no rng** — C-1 is enforced by the type system (ADR-0002's
//   enforced dependency test should cover it)
// No clock, no writes, no loss counter (that is 16's)
// checks[i] = { leg, passed, actual, threshold, unit }
//   unit ∈ 'damage' | 'ms' | 'milli‰/s'        ← machine codes (C-8); words stay in prose
// Every leg is computed, **never short-circuited** (F5)

// ─── 16 run-progression-stall-and-band-gate ──────────────────────────────
isStalled(progression): boolean     // consecutiveBossLosses >= STALL_THRESHOLD(5)
canWalk(progression): boolean       // four conditions: floor ≤ FLOOR_COUNT · not stalled ·
                                    //   checksThisAbsence < MAX · NOT cleared
// **9's and 11's stall gates use isStalled and never canWalk** (N-B / N-C)
// Sole writer of: floor · consecutiveBossLosses · checksThisAbsence · cleared · lastFailureAxes
type StopReason = 'none' | 'boss-lost' | 'check-budget' | 'floor-cap' | 'stalled'
// 'time-expired' is not in this enum — 18 composes it (16 reads no clock)
```

### Feature

```ts
// ─── 17 failure-diagnosis ────────────────────────────────────────────────
diagnose(args): Diagnosis
// Pure; passed is **referenced, never recomputed** (R3; 15's F5 forbids recomputation)
// Mechanism attribution is not counterfactual: neutralise one mechanism **inside one leg**
//   and recompute that leg; never build an alternative SubmittedBuild
// R10: a bit-exact re-derivation that differs throws DiagnosisMismatch, never a partial object
type Unit = 'damage' | 'ms' | 'milli‰/s'
type Mechanism = /* six values */

// ─── 18 offline-simulation ───────────────────────────────────────────────
simulate(state: GameState, elapsedSeconds: int, tuning: SimTuning)
  : { state': GameState; outcome: AbsenceOutcome; diagnoses: Diagnosis[] }   // 0–1 entries
// Pure: holds **one local mutable draft**, producing one new object on return
//   — never clone GameState per tick (that turns 7.6 ms into ~10 s)
// Reads no Date.now; writes no field (it calls the upstream writers and passes values through)
// Bounds (restated from 18's own wording; the first draft got the magnitude wrong):
//   simulated **clock** seconds ≤ 42,000 (15 × 2800; 51,000 at TIMEOUT_SEC = 120)
//   `advanceOneSecond` **calls** ≤ 450 (30 per floor × 15 floors) —
//     this is the quantity that actually bounds the cost, not 42,000
//   tail segment ≤ 30 chests backfilled, **no per-second idle spin**
//   `allocEvent` ≤ 450/run + chests ≤ 30/absence = 480
//   `7.6 ms` is an **unverified** desktop estimate (OQ-2)

// ─── 19 bag-cap ──────────────────────────────────────────────────────────
admit(bag: BagSlice, item: Item): { bag': BagSlice; admitted: int; overflowed: int }
// **No eviction, no dedupe.** Exactly one of admitted / overflowed is set
// Owns the bag slice's v3 shape: { items, capacity, filterPresets }

// ─── 20 save-persistence ─────────────────────────────────────────────────
advanceSession(session: SessionSlice, now: int): SessionSlice
settleAbsence(session: SessionSlice): SessionSlice
setAutoOpenChests(session: SessionSlice, on: boolean): SessionSlice
// IDLE_GAIN_CAP_SEC = 21600 is applied by the caller, **not inside 18**
// MAX_ABSENCE_SEC = 604800 still exists, but guards clock jumps only — do not merge them

// ─── 21 return-summary-panel ─────────────────────────────────────────────
present(outcome: AbsenceOutcome | null, queue: Chest[]): SummaryView
// A pure view; never returns a direct assignment to any GameState field
```

### Global invariants and their **executable checks**

The first draft wrote "DOM-free" as a prose "enforced dependency test" without saying how to test it. **As written it would fail today**: `src/game/save/roundtrip.ts:45` calls `structuredClone`, and the pinned TypeScript 7 declares it only in `lib.dom.d.ts` / `lib.webworker.d.ts` — **under `lib: ES2023` it is a type error.** So the strong form of "zero DOM imports" is not a regex, it is **a second tsconfig**.

Three checks of different widths; **all three are needed**:

| # | Check | How | State today |
|---|---|---|---|
| **A** | Compiler tier: `src/game/` may not reference DOM types | `tsconfig.rules.json`: `extends` the main config, `lib: ["ES2023"]`, `types: []`, `include: ["src/game"]`; add to the `build` script in `package.json` | **Fails** unless `src/game/lib.rules.d.ts` declares `structuredClone` (or a local clone helper is used). One small step that must land first |
| **B** | Specifier tier: no engine/UI packages | Regex over import specifiers in `src/game/**/*.ts`, banning `phaser`, `vue`, `*.vue` | Passes today |
| **C** | Identifier tier: no clock, no randomness | Regex over identifiers in `src/game/**/*.ts`, banning `Math.random`, `Date.now`, `performance.`, `window.`, `document.`, `localStorage` | Passes today |

> **Why A, B and C are three different things.** A catches "a DOM global was used" (`structuredClone` is exactly that — pure, but declared in the DOM lib); B catches "an engine package was imported"; C catches "the clock or randomness was read." None covers the others. **A single regex covering one of them leaves the other two reading as already established.**
>
> **A's failure is a fixable knowledge gap, not a design flaw**: `structuredClone` is pure at runtime; it is merely *declared* in the DOM lib. A local declaration or a `JSON.parse(JSON.stringify())` helper resolves it — but one must be chosen explicitly, or A gets skipped forever.

**Two structural checks (not invariants — regressions guards):**

| # | Check | Why |
|---|---|---|
| **D** | DFS cycle detection that distinguishes `import type` (erased) from value imports | The 6↔14 and 8↔12 cycles may exist only as `import type`; one becoming a value import is a load-time TDZ |
| **E** | `GameState`'s key set === `SLICE_KEYS` | A new slice changes one side only, and `GameState` drifts from `SliceMap` silently |

**Five content-level invariants:**

1. **Zero `phaser` / `vue` / DOM imports under `src/game/`.** Checks A + B.
2. **No random function reads `Math.random` or the clock** (ADR-0002). Check C.
3. **Every slice field has exactly one writer**, traceable from the registry row's `parse`. (`levels` belongs to 7; see OQ-6's reversal record.)
4. **Neither `rng` nor `seed` appears in `resolveBoss`'s or `resolveFloorCombat`'s signature** (C-1, compiler-enforced).
5. **Logic step = 1 second, render = rAF.** Mixing them is an E2 violation; §3.2 is the only implementation.

---

## ADR Audit

Five ADRs, all `Accepted`, no cross-ADR conflicts, dependency graph acyclic.

| ADR | Engine Compat | Version | GDD Linkage | Conflict with this doc | Valid |
|---|---|---|---|---|---|
| **0001** Vue DOM overlay panels | ✅ section present | ✅ Vite 8.3.4 / Vue 3.5.46 | ✅ | **None** | ⚠️ see below |
| **0002** Counter-based RNG | ✅ section present | ✅ | ✅ | None | ✅ |
| **0003** State envelope and migrations | ✅ section present | ✅ | ✅ | None | ✅ |
| **0004** Derived stats | ✅ section present | ✅ | ✅ | None | ✅ |
| **0005** Floor data | ✅ section present | ✅ | ✅ | None | ✅ |

### ADR-0001's focus gap — **already wired, but resting on shipped code**

**The first draft got this wrong.** I wrote that "the ADR's own decision does not connect this gap to its conclusion," and prescribed a new required ADR (#11). Withdrawn after checking: **ADR-0001 wires it tightly** —

| Location | What it says |
|---|---|
| `ADR-0001:52` (ADR Dependencies) | **`Blocks`**: System 25's first story |
| `ADR-0001:217` (Risks table) | "Canvas↔DOM focus is NOT SOURCEABLE" → `Mitigation`: **a dedicated measurement spike before the panels are built** |
| `ADR-0001:251` (migration step 4) | **`Blocked`**: canvas↔DOM focus spike (25's OQ2/T4 measurement) |
| `ADR-0001:265` (Validation Criteria) | "Focus never enters the canvas while a panel is open (**not yet measured**)" |

So it is an **unmet acceptance criterion**, not an unwired comment. **A new ADR is the wrong instrument** — it would repackage a "go measure it" problem as a decision.

**But TD's sharper point holds, and the first draft said only half of it:** `uiCapture` is **already shipped** (`ADR-0001:248` marks it Done with a Playwright regression test, `tests/integration/ui-capture.spec.ts`) on a premise — the canvas never takes focus — that was **never measured**. The risk therefore attaches to **implemented code**, not a future story.

**Disposition** (not a new ADR): make the focus measurement a **status gate on ADR-0001** — keep it `Accepted` but let `Blocks: 25's first story` do the enforcing; and record in ADR-0001's migration list that the shipped `uiCapture` rests on an unmeasured premise. **This does not block MVP coding**: the rule surface is DOM-free (check A above), so the focus gap cannot contaminate it.

### Traceability

Recomputed row by row from the `requirements-traceability.md` matrix (2026-12-29), **not copied from the review report's summary line**:

| Layer | Covered | Gaps |
|---|---|---|
| **Foundation** | **partial — 3 of 5 systems have gaps** (1: 25/27 · 2: 15/19 · **3: 5/22** · 4: 24/24 · 5: 21/21) | **23** (1 missing 2 · 2 missing 4 · **3 missing 17**) |
| Core | partial (6: 0/21 · 7: 0/18 · 8: 11/21 · 9: 11/18 · 10: 4/21 · 11: 7/17 · 12: 0/14 · 13: 4/16 · 14: 0/19 · 15: 0/19 · 16: 4/19) | 6 systems at zero |
| Feature | partial (17: 0/19 · 18: 8/22 · 19: 8/16 · 20: 15/18 · 21: 0/21) | 3 systems at zero |
| Presentation | 25: 21/22 | 1 |
| **Total** | **186 / 452 = 41.2%** | **266** |

> **The previous version said "Foundation all (…) · none", which was wrong (fixed 2026-12-29, found by TD-PHASE-GATE).** The denominators (25/27, 15/19, 5/22) were always right — **the wrong part was the "no gaps" conclusion**, and the "zero Foundation gaps" claim derived from it.
>
> **The root cause is system 3, `item-and-affix-model`: 17/22 uncovered, and `grep -l item-and-affix-model docs/architecture/ADR-*.md` returns nothing** — no ADR has ever addressed it. It is the keystone with 8 dependents (per the index's relationship analysis), so those 17 gaps are **structural**, not a handful of omissions.
>
> **This also corrects `architecture-review-2026-12-29.md`'s FAIL attribution.** That report said the FAIL basis was "systems 4, 5" — 4 is now 24/24 and 5 is 21/21. **The real basis was always system 3**, which was missed. ADR-0004/0005 reach it only by dependency, never by decision.

**This is what blocks the project's gate**: `gate-pre-production.md:52-53` lists "zero Foundation layer gaps" as a hard quality check. 23 gaps means it is unmet — **and it compounds with the "19 modules built" misreport**: the document once claimed both "Foundation fully covered" and "19 modules exist" while only 2 exist on disk.

> **Method note (carried from the review report).** Coverage is **heuristic**: a requirement's domain keywords crossed with the systems each ADR's "GDD Requirements Addressed" names. Not a per-requirement hand check.
>
> **Baseline staleness.** The 452 were extracted on 2026-12-24; GDDs changed through 12-29. The per-system recount matches the report, but individual entries may have gone stale — a `/architecture-review` re-run refreshes them.

---

## Required ADRs

### Must exist before coding (Foundation / Core)

| # | Suggested title | Covers | Suggested owner |
|---|---|---|---|
| **1** | **Ownership and tick rate of the online rules loop** (`tickHz = 1`, the `loop.ts` seam, one definition of the C-3 chain) | the timing of 6/10/11/15/16/18 + system 2's OQ5 | technical-director |
| **2** | **Combat resolution: closed-form, not per-frame** | all 21 TR-combat-resolution-* | lead-programmer |
| **3** | **Wall verdicts and the `checks[]` evidence contract** (including how 17 consumes it) | all 19 TR-boss-build-check-* | game-designer + systems-designer |
| **4** | **Drop and affix derivation: one `subject`, one `allocEvent`** | 22 TR-item-and-affix-model-* · 18 TR-loot-and-auto-pickup-* | economy-designer |
| **5** | **The offline replay driver: segment-driven, pure, `IDLE_GAIN_CAP_SEC` applied by the caller** | 22 TR-offline-simulation-* | lead-programmer |
| **6** | **Progression / stall / re-entry: `isStalled` versus `canWalk`** | 19 TR-run-progression-* | game-designer |

### Should exist before the related system is built

| # | Suggested title | Covers |
|---|---|---|
| **7** | **Bag capacity and no eviction** | 16 TR-bag-cap-* |
| **8** | **Diagnosis mechanism attribution and bit-exact self-proof** | 19 TR-failure-diagnosis-* |
| **9** | **Snapshot publishing and reference identity** | 22 TR-vue-panels-* (ADR-0001 decided "use Vue", not "how to publish") |
| **10** | ~~The `levels` slice's single writer~~ **Withdrawn — no ADR needed.** 7's R1 (`xp-and-levels.md:89`) was already right: the whole slice belongs to 7, and 12 changes points through `spendPoint`. What needs changing is **the stale row at `systems-index.md:258` (`7 / 12`)**, not the design | — |

### Removed from this list

| Old # | Was | Why removed |
|---|---|---|
| ~~**11**~~ | ~~Canvas↔DOM focus ownership (as a new ADR)~~ | **ADR-0001 already wires it** (`:52` Blocks, `:217` Risk+spike, `:251` Blocked step, `:265` unmeasured criterion). It is an **unmet acceptance criterion** on that ADR, not a missing decision. The right move is to run the spike, not write an ADR. See the ADR Audit section. |

### Can defer to implementation

23/24's rendering details (Stage B; both systems undesigned), 31 onboarding, 32 Fastify backend.

---

## Architecture Principles

Five, drawn from the concept and the GDDs, **covering every decision here**. They are what a programmer reasons from when this document does not cover their case.

### 1. The rule surface is pure; the render surface only reads

Zero `phaser` / `vue` / DOM imports under `src/game/`, zero `Date.now`, zero `Math.random`.

**Why**: this is the entire source of "8 offline hours equals 8 watched hours" (concept §381, §361 decision 1), and the premise of any future Fastify server-side recomputation (concept §407). A change that breaks it turns one game into two — **and neither reports an error.**

### 2. One slice, one writer — and `parse` is the sole validator of joint invariants

Each `SliceMap` key has exactly one module that owns the functions writing it. When another system needs a value changed, it calls that module's writer rather than assigning.

**Why**: the registry has one `parse`, and it must know the slice's full legal range; two writers mean `parse` cannot tell who is wrong. And `parse` is the last line preventing a corrupt save.

> **Correction (LP-FEASIBILITY concern 2 fixed the first draft's wording).** The draft said "a slice has one writer," while the `levels` slice's three fields involve two roles — 7 writes all three, 12 changes `unspentPoints` indirectly via `spendPoint`. This is **not** a field-level split: 7 is still the only writer and 12 is merely its caller. **The correct statement is "one slice, one writer; a slice's writer functions may be several, but all belong to the same module."** A joint invariant across slices (`unspentPoints + Σpoints = level − 1`) lands in **the function that can see both slices** — 8's `compose`, whose `parse` is the only place that can assert it (see OQ-6).

### 3. Order is state

The C-3 chain (`6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`, plus 17's and 7's insertion points) is defined once, and online and offline share it.

**Why**: counter-based RNG is not reproducible across **call order**, not just tick rate (system 2's measurement: `affixSeed` moves from `2266099036` to `1508321999`). Two orders mean two random streams, which mean two saves.

### 4. Verdicts carry no randomness; evidence is never absent

`resolveBoss(build, bossDef)` takes exactly two parameters and no `rng`; every leg of `checks[]` is computed and never short-circuited.

**Why**: Pillar 5 ("the boss is an exam") requires "submitting an unchanged build fails 5/5" to be **constructive**, not probabilistic. A wall with `rng` makes success threshold 1 untestable; a short-circuited `checks[]` makes the diagnosis screen a lie of omission.

### 5. Engine versions are pinned, not remembered

Check `docs/engine-reference/web/` before any engine API. If it is not there, write `NOT SOURCEABLE`; never fill from training data.

**Why**: LLM training ends 2025-05, and this project pins Vite 8 / TS 7 / Phaser 4 / Vitest 5 — all new majors with breaking changes. A plausible-looking old API produces an implementation that **passes review and explodes at runtime**, which costs more than not knowing.

---

## Open Questions

Each names **who decides, on what condition, and the cost of not deciding**.

| # | Question | Options | Who | When / criterion | Cost of not deciding |
|---|---|---|---|---|---|
| **OQ-1** | Canvas↔DOM focus ownership | Needs a real-device measurement | technical-director + ux-designer | **before 25's first panel story** | No basis for whether `uiCapture` isolates the keyboard → ADR-0001's Required Pattern is unverifiable |
| **OQ-2** | Where the offline simulation runs | Decided: **v1 main thread, started on the next frame** | technical-director | **Criterion changed to "is mobile the expected bottleneck"**: 18's own estimate is **desktop 20–50 ms, low-end mobile 60–250 ms** (`offline-simulation.md:762, :1055`) — i.e. **likely > 100 ms on the class this game targets**. The Worker should therefore be written as **the expected mobile path**, not a contingency. Switch the moment a real device measures > 100 ms | The interface is settled (a synchronous pure function); a Worker changes only the caller |
| **OQ-3** | Who owns the online loop | Fixed here as the `loop.ts` seam | this architecture | if 24 isometric-scene turns out to need its own stepping after it is designed, 24 takes it | none — the seam is fixed and owns no field |
| **OQ-4** | Whether Phaser 4 rendering is reproducible | Unverified | technical-director | 23's spike (2–3 days, on a phone) | Already absorbed: this architecture makes rendering read-only, so even non-reproducible rendering cannot affect a verdict |
| **OQ-5** | 23/24's architectural detail | Undesigned | their own GDDs | before Stage B starts | This document gives those two layers two constraints only: "the only layer holding engine objects" and "rendering reads only" |
| **OQ-6** | The `levels` slice's writer **and** the conservation law's check point | **Writer decided (my earlier ruling withdrawn)**: `xp-and-levels.md:89` R1 is authoritative — **7 owns the whole slice (all three fields); 12 changes points via `spendPoint`**. The `7 / 12` at `systems-index.md:258` is the stale row; fix the index. **Still open: where `unspentPoints + Σpoints = level − 1` is asserted.** `attribute-points.md:139-154` says it must be in 12's or 8's `parse`; this document recommends 8 (the only place that sees both slices), but no ADR fixes it | user + technical-director | before 8's `parse` is written; needs an ADR (old #10 narrowed to just the assertion point) | without a decision neither `parse` asserts it → a save loads with `unspentPoints = -3` |
| **OQ-7** | `tickHz = 1`'s long-term fit | **Decided 2026-12-29** | technical-director | if Alpha introduces a sub-second rule (26/27/28) it must be re-decided, **and 18 and loop changed together** | changing one is an E2 violation, and E2's refusal stops the player |
| **OQ-8** | `PAIR_MIN_COLUMN_PX = 372` was never measured | 25's OQ7 | ux-designer | 25's first layout story | 25's coupling invariant (768 ≥ 2×372+24, margin 0) rests on an unmeasured number |
| **OQ-9** | The 452-row baseline is stale (extracted 12-24, GDDs changed to 12-29) | — | — | refreshed by the next `/architecture-review` run | individual TR entries may be outdated; the coverage count does not change |

### Recorded here but **not** architectural problems

Listed only so a reader does not look for an architectural answer to them:

- **D-4**: system 4's 11,329-build sweep is **not reproducible** (none of 288 grids reproduced it); the three counts and "28" cannot be cited as evidence. Mutual exclusivity itself holds and was recomputed, but the evidence table must be re-run or marked. Already marked in that GDD.
- **W-27**: 3 GDDs lack an `.en.md` twin (`game-concept`, `systems-index`, `vue-panels`).
- **23/24 and 26–32**: seven systems are undesigned. This document's coverage of them is **structural** (layer, who holds engine objects), not interface-level.

---

## Change Log

| Version | Date | What changed |
|---|---|---|
| 1 | 2026-12-29 | First version. All eight sections. Rulings: `tickHz = 1`; offline on the main thread, started on the next frame; 22 is a seam; 23/24 belong to Presentation. |
| 1.1 | 2026-12-29 | **16 corrections after Phase 7b** (TD-ARCHITECTURE + LP-FEASIBILITY; every one verified against the files): **the `levels` ruling is withdrawn** (system 7's R1 was already right; 12 goes through `spendPoint`) · the duplicate C-3 chain deleted, §3.2 is now the only definition and records why `8.compose` is cached · `elapsedSec` is now fed back (without it online and offline diverge at once) · the `cursor` type error fixed · new `contracts/` breaks the 6↔14 and 8↔12 cycles · `GameState` and `toFloorInput` added (they were used and never defined) · the illegal `seed` removed from `resolveFloorCombat` · the loop bound restated as ≤ 450 `advanceOneSecond` calls, not 42,000 steps · new §3.2a for the hidden tab · the test harness's 60-fold meaning change written down · DOM-free split into checks A/B/C · **required ADR #11 withdrawn** (ADR-0001 already wires it; I misread it) · the count table fixed (19 modules, not 22) · `rules.ts` and the `.vue` gap given dispositions · `ENVELOPE_MIGRATIONS` ownership corrected · dangling section references fixed. |
