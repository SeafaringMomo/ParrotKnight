# ADR-0002: Counter-based RNG — event ordinals and a pure four-input hash

## Status

Accepted

> **Who may move this to `Accepted`: the user, or `technical-director` on the
> user's explicit confirmation. No other agent, and no skill on its own.**

## Date

2026-12-29

## Last Verified

2026-12-29

## Decision Makers

parakeet + Claude Code (design-system, `lead-programmer` role not yet engaged)

## Summary

Every random decision in the game (loot, encounters, chest contents) must be
reproducible across save/load, machines, and skipped branches — but the current
`makeRng(seed)` closure keeps its cursor *inside* the closure, so a reload
restarts it and gives different drops. This ADR adopts a **counter-based** source:
each logical event allocates a monotonically increasing `cursor` ordinal, and the
random value is a pure `hash32(seed, domain, subject, index)` — no internal state,
no order dependence.

> **Implementation status (stated, not implied).** `src/game/rules.ts` today
> contains **only `makeRng`** (mulberry32). `hash32`, `RNG_DOMAIN`, `allocEvent`,
> `nextUint32`, `rangeDraw` and `weightedPick` are **designed but not yet
> implemented**. This ADR records the decision and its constraints; it does not
> claim the code exists. `makeRng` is kept (R5) and is the only piece present.

## Engine Compatibility

| Field | Value |
|-------|-------|
| **Engine** | Web — Vite 8.3.4, TypeScript 7.0.2, Phaser 4.2.1 |
| **Domain** | Core |
| **Layer** | Foundation |
| **Knowledge Risk** | LOW — plain JS bitwise/`Math.imul`/`>>>` arithmetic, stable across engines and pre-dating the model cutoff. No post-cutoff API is used. |
| **References Consulted** | `docs/engine-reference/web/VERSION.md`, `docs/engine-reference/web/breaking-changes.md` (TS 6/7 defaults) |
| **Post-Cutoff APIs Used** | None. `Math.imul`, `>>>`, `Number.isInteger` are long-stable ECMAScript. |
| **Verification Required** | Cross-environment bit-identity (browser vs Node) for the same event sequence — AC48 of system 2, not yet runnable until `hash32` lands. |

## ADR Dependencies

| Field | Value |
|-------|-------|
| **Depends On** | None |
| **Enables** | `ADR-0003` (state envelope stores `{cursor}` in the `rng` slice; `meta.seed`/`meta.tickHz`). A future **offline-simulation** ADR replays the same pure functions; a future **drop-determinism** ADR (system 9) consumes `RNG_DOMAIN.LOOT`. Neither is written yet, so neither carries a number. |
| **Blocks** | System 18's offline loop; system 9/10/11 drop sampling; system 20's save path (needs a persistable `rngCursor`) |
| **Ordering Note** | Must be accepted before the envelope's `rng`/`meta` shapes are frozen, because `meta.tickHz` exists solely to make cross-tick-rate replay refuse rather than lie (system 2 E2). |

## Context

### Problem Statement

The project's Pillar 6 requires "waiting longer must not buy strength", and
Pillar 2 requires the absent period to be *recomputable* — the same save must
produce the same drops when replayed. The current implementation cannot do this:
`makeRng(seed)` returns a closure whose cursor is private, so saving and
reloading restarts the stream at a different point. A retry, a skipped branch, or
a reordered call shifts every subsequent value.

### Current State

`src/game/rules.ts` exports `makeRng(seed): () => number` (mulberry32). It is a
**stream**: successive calls advance hidden state. It is correct for one-shot
derivation (`deriveAffixes`'s Fisher–Yates, respec) but wrong as the game's
persistable source, because its cursor cannot be read from or written to a save.

Measured in the GDD: the same item's `affixSeed` changes from `2266099036` to
`1508321999` when one extra draw happens before it — the failure this ADR exists
to prevent.

### Constraints

- Must produce identical results in browser and Node (offline replay parity).
- Must be persistable as a **bounded** amount of state (not a used-ordinal set).
- Must not read the clock or `Math.random`.
- Must be all-integer (C-3 bit-exactness).
- Must not put `rng` in `resolveBoss`'s or `resolveFloorCombat`'s signature (C-1).

### Requirements

- Same `(seed, domain, subject, index)` → same uint32, independent of call order.
- Save state ≤ a single uint32.
- Cross-tick-rate replay must **refuse** (named error) rather than approximate.
- Cursor exhaustion must be a named error, never a wraparound.

## Decision

Adopt a **counter-based** random source with the following contract (system 2's
R1–R7, to be implemented in `src/game/rules.ts`):

```
hash32(seed, domain, subject, index) -> uint32
  finalize(h): h ^= h>>>16; h = imul(h, 0x7FEB352D); h ^= h>>>15;
               h = imul(h, 0x846CA68B); h ^= h>>>16
  hash32 = finalize(finalize(finalize(finalize(seed ^ 0x9E3779B9) ^ domain)
                    ^ subject) ^ index)
```

- **`cursor`** is the sole mutable state: `{ cursor: uint32 }` in the `rng` slice.
- **`allocEvent(cursor) -> { eventId, nextCursor }`** allocates one ordinal per
  logical event; `eventId` is usually also the entity id (a drop's `itemId`).
- **`RNG_DOMAIN = { GENERIC:0, LOOT:1, ENCOUNTER:2, CHEST:3 }`** — a build-time
  closed set; changing it reshuffles every save (so it is *not* a tuning knob).
- **`nextUint32(ctx) = hash32(...)`; `nextFloat = nextUint32 / 2³²`** (half-open).
- **`rangeDraw(h, lo, hi) = lo + h mod (hi-lo+1)`**; **`weightedPick`** cumulative-
  subtract, integer only.
- **`makeRng(seed)` stays**, a parallel internal tool for one-shot derivation —
  not a shim of the new source.
- **No `rng` parameter** in `resolveBoss(build, bossDef)` or
  `resolveFloorCombat(input)`: C-1 is enforced by the type system.

### Architecture Diagram

```
                 seed (meta)   domain (const)   subject (cursor)   index
                          \          |             |              /
                           \         |             |             /
                            └──────► hash32 ◄──────┘────────────┘
                                       │  (pure, stateless)
                                       ▼
                                   uint32  ──► nextFloat / rangeDraw / weightedPick
                                       ▲
                                       │ subject
   logical event ──► allocEvent(cursor) ─→ { eventId, nextCursor }
                                              └── persist nextCursor in rng slice
```

### Key Interfaces

```ts
// All must pass isUint32 at the entry, else RangeError('rng-input-not-uint32').
export function hash32(seed: uint32, domain: uint32, subject: uint32, index: uint32): uint32;
export function allocEvent(cursor: uint32): { eventId: uint32; nextCursor: uint32 };
export function nextUint32(ctx: { seed: number; domain: number; subject: number; index: number }): number;
export function rangeDraw(h: uint32, lo: number, hi: number): number;
export function weightedPick(h: uint32, weights: readonly number[]): number;
export function makeRng(seed: number): () => number;   // already present; kept
```

### Implementation Guidelines

- **Must** be all-integer: `Math.imul`, `>>>`, no floating-point accumulation.
- **Must never** call `Math.random` or read the clock in any of these functions.
- **Must** return a **value**, not share a closure cursor, for the counter-based
  functions; only `makeRng` is a stream.
- **Must** keep `RNG_DOMAIN` contiguous from 0 and reject an unregistered domain
  (`unknown-rng-domain`) — a build-time check.
- **Must never** wrap `cursor` at `0xFFFFFFFF`; throw `rng-cursor-exhausted`.
- **Must** normalise `-0` to `0` in the `rng` slice's `parse` (envelope C-5's
  `toStrictEqual` distinguishes them).
- **Must never** put an `rng` parameter into a boss or floor-combat signature.

## Alternatives Considered

### Alternative 1: Advance-by-one cursor ("draw once, +1")
- **Description**: Each draw increments the cursor; value = hash(cursor).
- **Pros**: Simple; one integer.
- **Cons**: Any retry, skipped branch, or reordered call shifts **all** later
  values. Measured: `affixSeed` 2266099036 → 1508321999 on one extra draw.
- **Estimated Effort**: Lower initially.
- **Rejection Reason**: Destroys Pillar 6's reproducibility; the whole reason for
  the decision is order-independence, which this cannot provide.

### Alternative 2: A seeded stateful PRNG as the primary source
- **Description**: Keep `makeRng`-style mulberry32 as the single source, persist
  its internal `s`.
- **Pros**: Already implemented.
- **Cons**: Persisting the closure's state means exposing and serialising an
  implementation detail; ownership is unclear; a reordered call still diverges.
- **Estimated Effort**: Lowest to start.
- **Rejection Reason**: It is the very bug this ADR fixes — a cursor inside a
  closure that cannot be recovered from a save.

### Alternative 3: `Math.random` with a recorded seed only
- **Description**: Use platform randomness, record the seed for "replay".
- **Pros**: Trivial.
- **Cons**: Not replayable at all; breaks offline parity and the cross-machine
  acceptance test.
- **Estimated Effort**: Trivial.
- **Rejection Reason**: Fails C-3 (offline/online bit-identity) outright.

## Consequences

### Positive
- Save/load, cross-machine, and skipped-branch cases all yield identical drops.
- State is one uint32 — O(1) save, no used-ordinal set.
- `resolveBoss`/`resolveFloorCombat` are provably RNG-free at the type level.

### Negative
- A player who reads `seed` can derive future drops (accepted; OQ9).
- Changing `RNG_DOMAIN` or the hash constants invalidates every save's stream.
- Cursor exhaustion is a real (if distant) boundary requiring a named failure.

### Neutral
- `makeRng` stays alongside the new source (two tools, not old/new versions).

## Risks

- **Cross-env divergence** (browser vs Node): mitigated by all-integer math and
  AC48; must be measured before shipping.
- **Seed predictability**: accepted by ruling; server-authoritative deployment
  never exposes the seed to the player.
- **`tickHz` mismatch silently tolerated**: mitigated by E2's refusal; a missing
  `tickHz` must refuse, never default-allow.

## GDD Requirements Addressed

| GDD System | Requirement | How This ADR Addresses It |
|------------|-------------|--------------------------|
| `counter-rng.md` (2) | `hash32(seed,domain,subject,index)` pure, uint32-only | Direct implementation of F1–F5 |
| `counter-rng.md` (2) | `cursor` event ordinal, never reused | R2 + `allocEvent` |
| `counter-rng.md` (2) | `RNG_DOMAIN` closed set | R3 |
| `counter-rng.md` (2) | 1 Hz vs 60 Hz replay refuses on `tickHz` mismatch | E2 (via `meta.tickHz`, ADR-0003) |
| `loot-and-auto-pickup.md` (9) | `allocEvent` + `nextUint32(hash32(seed, LOOT, itemId, i))` | Decision's sampling path |
| `auto-explore-and-encounters.md` (10) | encounter draw via `hash32(seed, ENCOUNTER, eventId, i)` | `RNG_DOMAIN.ENCOUNTER` |
| `chest-system.md` (11) | one `allocEvent` per chest; per-item `hash32(seed, CHEST, eventId, i)` | `RNG_DOMAIN.CHEST` + subject discipline (C-5) |
| `offline-simulation.md` (18) | replay `(savedState, elapsedSeconds, rngCursor)` bit-identically | pure hash + persisted `cursor` |
| `save-persistence.md` (20) | persist `rngCursor`; record `tickHz` | `rng` slice + `meta.tickHz` |

## Performance Implications
- **CPU**: `hash32` is four `finalize` passes (~15 integer ops); negligible.
- **Memory**: one uint32 of state.
- **Load Time**: none.
- **Network**: none (single-player; server replay uses the same pure function).

## Migration Plan
Implement `hash32`/`allocEvent`/`nextUint32`/`rangeDraw`/`weightedPick` in
`src/game/rules.ts`; keep `makeRng`. Register the `rng` slice in the envelope
(ADR-0003). No existing save format depends on the counter source yet, so no data
migration is needed.

**Rollback plan**: revert `src/game/rules.ts` to `makeRng`-only; the design
consequence is loss of reproducibility, which the GDD flags as a defect.

## Validation Criteria
- AC1–AC5: `hash32` literals match.
- AC36–AC38: order independence.
- AC39–AC44: save round-trip incl. `-0`.
- AC45–AC48: `tickHz` refusal + cross-env byte-identity (when runnable).

## Related
- `design/gdd/counter-rng.md`
- `docs/architecture/ADR-0001-vue-dom-overlay-panels.md` (first ADR)
- Enables ADR-0003 (state envelope); a future offline-simulation ADR
