## Contracts

Three contracts TD-SYSTEM-BOUNDARY established 2026-11-24. They belong to no single system's GDD and must be restated in each affected one.

### C-1 — Boss walls are RNG-independent

`resolveBoss(build, bossDef, rng) → outcome`. At a **designed wall**, `rng` may affect only presentation-level numbers (hit count, damage spread) — **never win/lose**. Otherwise "提交未改的配装，在墙前 5/5 失败" is not by construction, and success threshold 1 is untestable.

### C-2 — `outcome` carries per-axis evidence

The signature is not sufficient as written. `outcome` must carry per-mechanism components (penetration vs DEF, regen vs DPS, adds vs companion), because 17 cannot name an axis that 15 does not emit. **If `outcome` stays pass/fail, system 17 does not exist** and the CONCERNS item becomes blocking.

### C-3 — One canonical call order for the rules pipeline

18 offline simulation and the live 60 Hz loop must call the pure systems in **one** documented order, or counter-based RNG diverges — it is not reproducible across **call order**, not just tick rate:

```
6 combat → 8 statblock → 10 encounters → 11 chests → 15 boss → 16 progression → 9 loot → 19 bag
```

18 is a **segment driver**: advance the clock in integer-second ticks and call these same functions in this order. It must not own the streak, the push cap, or resolution — if it does, an 8-hour absence behaves differently from 8 hours watched.

**Related: 20 save-persistence is ← 1, 2 — not ← 18.** Boot composition (load → migrate → offline → summary) belongs in `src/main.ts` / a bootstrap module, specified as a contract in 17's and 20's GDDs. Making persistence depend on the hardest system in the project both blocks the export/import button the concept promotes into MVP as cheap insurance, and hides boot order inside a system.

### C-4 — System 1 owns the envelope, not the slices

`1 state-envelope-and-migrations` owns: `schemaVersion`, `sliceVersions` (the per-slice write-time version map), the envelope, the slice registry, the envelope migration chain (`ENVELOPE_MIGRATIONS`), and the round-trip guard (a **blocking unit test**).

The registry row is a **runtime** structure. A TypeScript `type` is erased and cannot be a field of it, so the slice's type is a compile-time generic exported by its owner, and the row carries the runtime construct and checks:

```ts
{ key, version, essential, make, parse, migrate }
```

`make` builds the slice from nothing (absent slice, `freshState`); `parse` validates slice content; `essential` is the owner's declaration of whether losing this slice destroys the save.

Each system owns its own slice's **fields** and is its sole writer. A slice is the unit of registration; the fields inside it are not slice keys:

| Slice key (`SLICE_KEYS`) | Fields inside (owner-defined) | Owner |
|---|---|---|
| `rng` | `cursor` (`rngCursor`) | 2 |
| `equip` | `equipped`, `submittedBuild` (gear 8 + points 12 + stance 14) | 8 |
| `chests` | `queue` | 11 |
| `progression` | `floor`, `consecutiveBossLosses`, `checksThisAbsence` | 16 |
| `essence` | `value`, `accumulator` | 13 |
| `levels` | `unspentPoints`, `level`, `xp` | 7 / 12 |
| `bag` | `items[]`, `capacity` | 19 (item shape: 3) |
| `session` | `lastSeenAt` | 20 |

`submittedBuild` is **not** its own slice: its shape is composed from gear (8) + points (12) + stance (14), but it lives inside `equip` and is written by 8.

The DOM-free rule ("no `phaser`/`vue`/DOM imports in the rules module") is **an ADR plus an enforced dependency test, not a system**.

---

## Circular Dependencies

- **18 offline-simulation ↔ 15 boss-build-check** — resolved by making 15 a pure function holding no state (C-1, C-2). Not a live cycle.
- **13 essence ↔ 28 crafting** — **an intended economic loop, not a code cycle.** 28 does not exist in MVP; MVP's 13 only spends on tier-up and targeted affix purchase. Corrected from "deferred cycle" to "economic loop" per TD 2026-11-24.
- **17 failure-diagnosis ← 15 and 15 needing diagnosis evidence** — one-directional, but only well-defined if 15 emits evidence (C-2).

**No surviving cycle.** Verified by traversal over the full edge list 2026-11-24.

---

## High-Risk Systems

| System | Risk Type | Risk Description | Mitigation |
|--------|-----------|-----------------|------------|
| 18 offline-simulation | Technical | The concept's own "hardest piece". Offline/online divergence is a correctness bug under every later system, and it is invisible until someone compares an 8-hour absence to 8 watched hours. | One canonical call order (C-3); integer-second durations; `structuredClone` round-trip assertion; build the online path first, then prove 18 reproduces it |
| 15 boss-build-check | Design | **Balance-bound, unbounded in calendar time** (concept's #2 cost driver). "5/5 fail unchanged" may be unreachable within any budget. | Timebox at 15% of Stage A; if threshold 1 is unmet within it, the *wall construction* is wrong, not the numbers |
| 3 item-and-affix-model | Design + Scope | 8 dependents. If affix **shape** is not what changes outcomes, Pillar 4 collapses into "wear the higher number" and the game has no hypothesis. | Written 2nd (order 2), before combat; affix budget is fixed-per-item and shape-allocated |
| 1 state-envelope-and-migrations | Scope | Written first, so it fixes every later system's data shape before those systems are designed — the one structural risk. | Narrowed 2026-11-24: owns envelope + migrations only, never slices (C-4) |
| 23 lantern-rendering | Technical | Two **silent** failure modes verified from Phaser source: `addDynamicTexture` returns `null` on an existing key (every floor after the first), and a blank darkness texture after `RESTORE_WEBGL`. Both cost days. | 2–3 day spike rendering one DynamicTexture darkness layer + one ADD pool + a restore handler, **on a phone**, before any Stage B date is committed |
| 25 vue-panels | Scope | ~1.5 systems: the art bible ruled gear comparison desktop-only with mobile as "inbox", so this is two layouts or one plus a subset. | Price 60–110 h, not 40–80 |
| 7 xp-and-levels | Design | Row added 2026-11-24; nothing owned the level curve. `level_cap = 20 + 10 × bandIndex` (19/29/39 points; raised 2026-11-27 for five attributes) is set but **unvalidated** — it needs a debug-time-skip measurement of "how long does clearing a band take vs. hitting the cap naturally". Too loose and waiting works (Pillar 6 fails); too tight and the cap is the wall. | Design with 4's floor bands, not independently; measure in Stage A |
| 13 essence-and-dismantle | Design + Economy | **Overflow is 2,050 items/day and is a pure function of elapsed time.** Any positive yield lets waiting buy strength, which Pillar 6 forbids. | Yield set to 0.005/item with an integer accumulator; manual dismantle 1.0/item; purchases priced 120. **Must be re-measured** once real item flow is known |

---

