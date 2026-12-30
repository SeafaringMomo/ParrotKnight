# Counter-Based RNG

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-01
> **Last Verified**: 2026-12-01
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-12-01 — no pillar violation; one recorded trade-off: reproducibility (E5) means a player who reads the `seed` can derive subsequent drops. Every remedy is worse than the problem (see §Open Questions OQ9), so the handling is "under server-authoritative deployment the player never has the seed; the MVP's single-player dev state accepts it". The `art-director` step has run (Visual/Audio).
> **Implements Pillar**: Pillar 1 (never die, only retreat — "what happened while away" must be recomputable); Pillar 6 (no farming the answer — the gain from "idle another day" must be reproducibly capped). Indirectly supports Pillar 5's contract C-1: the walls are RNG-independent because `resolveBoss` has **no rng parameter in its signature at all**.

## Summary

Every "luck" decision in the game (what drops, what you meet, how many chests open, which affixes roll) comes from this system, and its entire state is one integer, `cursor`. It turns randomness from "an advancing stream" into "a point uniquely determined by the four integers `(seed, domain, subject, index)`", so saving/loading, switching machines, or skipping a branch never changes the result.

To the player it guarantees **"this batch of mine was decided long ago"** — the drops you see three days later are exactly what was there when you were not. This is Pillar 6's "waiting longer must be useless" enforced on the random dimension: if drops were rolled by a closure at read time, idling would bypass that pillar through randomness.

In the MVP it is zero-dependency, is depended on by 6 systems (3, 9, 10, 11, 18, 20), and is **the only place** where a change silently affects every existing save — change the advance chain or the domain table and the whole world's drops change.

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: `None`

## Overview

Every "luck" decision in the game — what drops, what you meet, how many chests open, which affixes — comes from this system, and this system **has no internal state**. Given the four integers `(seed, domain, subject, index)`, the output is a fixed uint32; the same quadruple always gives the same value, **independent of evaluation order**.

This is not a style choice; it is the only solution forced by three hard requirements:

1. **Saving/loading must not change the result.** The current `makeRng(seed)` returns a closure whose cursor lives inside it — unreadable, unwritable back to the save. The player saves, quits, comes back, the closure restarts — the same seed gives **different** drops.
2. **The server must be able to recompute offline periods.** The deployment model is server-authoritative (ruling 2026-12-01, recorded in `production/session-state/active.md`), so the offline function must be a pure function of `(savedState, elapsedSeconds, rngCursor)`. A closure cannot be held or restored by the server.
3. **Call order must not change the result.** System 18 calls the same batch of pure functions in the order `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`. If randomness advanced by "draw once, +1", then a retry, a skipped branch, or a reordered call would shift **every** later value. Measured: the same item's `affixSeed` goes from `2266099036` to `1508321999` because one extra draw happened before it.

Domain separation solves the first two and the **order** part of the third. It does **not** solve a difference in event count — which is why `tickHz` is saved separately: if two executions advance logic at different frequencies, "which events happened" is itself different, and no sampling model can save that. This is handled in Detailed Design as an explicit rejection, not pretending reproducibility.

The player never touches this system directly. Its visible effect is: **the same save, rebooting the computer, switching machines, coming back a week later, still sees the same batch of drops** — the literal meaning of Pillar 1 "never die, only retreat" on the random dimension.

> **How to write the fantasy**: this system has no perceptible **presentation layer** (no buttons, panels, sounds), but it **does** have a statable fantasy — "this batch of mine was decided long ago". The `creative-director` lens flagged: writing it as "this world is stable" would conflict with Pillar 6, because "stable" sounds like "stably growing stronger", while Pillar 6 demands waiting longer be useless. It must be written as "**destined**". See the Player Fantasy section.

## Player Fantasy

**Positioning `[B] indirect`** — infrastructure; the player experiences the effect, not the system itself. `Category: Core` + `Layer: Foundation`, and both dimensions of the `/design-system` routing table point to an internal system; this system indeed has no button, panel or interactable object. Writing `[A] direct` would conjure an interaction layer that does not exist; `[B] indirect` says **how the fantasy reaches the player**, not **whether there is a fantasy**. The `creative-director` lens has been applied per the `full` tier.

**Fantasy in one line**: **"This batch of mine was decided long ago."**

**Player moment**: three days later, opening the drop list. What they see is not "the system granted me rewards" but "these are the things that would have happened during those three days; I am just seeing them now".

**Why this fantasy must exist**: it is Pillar 6's enforcer on the random dimension. Pillar 6 says "idling another day produces no new strength" — that holds only if **drops are a deterministic function of the seed**. If drops were rolled by a closure at read time, then "idling longer" really would change what you see (re-rolling on every load), and Pillar 6 would be bypassed by randomness.

> Quoting Pillar 6: **"'waiting longer' must be useless, otherwise the ceiling is a function of return frequency, not of judgement."**

**Wording red line** — it must be written as "**destined**", not "**stable**". The `creative-director` lens flagged: if the fantasy were written as "stable", it would conflict with Pillar 6 — Pillar 6 demands waiting longer be useless, while "stable" sounds like "stably growing stronger". What is destined is the *result*, not the *gain*.

**What this fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| the same `(seed, domain, subject, index)` always gives the same value | `§ Formulas`' hash definition |
| independent of evaluation order | domain separation, not an order cursor |
| reproducible across machines | only `Math.imul` and `>>>` integer arithmetic; `Math.random`, `Date.now`, float accumulation forbidden |
| the save carries all the state it needs | a single number, `rngCursor` |

**What this fantasy does not promise** (must be stated, or it is a blank cheque):

> It does **not** promise "the same absence length gives the same gain". Gain is decided by the number of boss checks and the drop tables, which belong to systems 9/10/11. This system only promises **the same state gives the same result**. The two are often conflated, and conflating them would turn Pillar 6's acceptance into "idling is not worth it" (system 9's job), not "idling produces no new strength".

**Reference games**: none. This system is engineering infrastructure; the reference point is deterministic replay (as in lockstep networking, reproducible build systems), not a game.

**Two anchors not chosen, and why**: anchoring on "leaving" would turn the fantasy into a narrative about the *unknown*, while this system's promise is precisely to turn the unknown into known determinism — the wrong direction. Anchoring on "comparison" (exporting a save to another machine) is a real capability, but it depends on system 20's export feature, and writing it as a player moment would credit system 20's work to this system; it stays as an acceptance clause in `§ Acceptance Criteria`.

## Detailed Design

### Core Rules

**R1 — This system is pure functions, not a state machine.**

```
hash32(seed: uint32, domain: uint32, subject: uint32, index: uint32) -> uint32
```

All four inputs are **uint32** (`0 ≤ x ≤ 0xFFFFFFFF`, integers). The function has no internal state, no globals, no `this`. It always returns the same uint32 for the same quadruple.

> **`domain` and `subject` are both uint32, not arbitrary integers.** So is `index`, for the reason `systems-designer` gave: `1 << 32` and `0` are the same value after `>>> 0`, and without locking the domain they would silently collide.

**R2 — The only mutable state is `rngCursor`, and it is an "event ordinal", not a "draw count".**

```ts
// the entire content of the save's rng slice
{ cursor: uint32 }
```

Rules:
1. Every **logical event that needs randomness** requests a new ordinal from the allocator before it starts: `const eventId = allocEvent(cursor)`, which returns `cursor` and increments `cursor`.
2. An ordinal is **never reused**. A rollback does not return the ordinal.
3. `eventId` is usually **also the event's entity ID** (e.g. a drop's `itemId`) — an item's ordinal is its identity, and also its random stream's subject.
4. When one event needs multiple samples, use different `index` values (0, 1, 2 …) and **do not** advance `cursor`.

> **Why not "draw once, +1".** Measured: one extra draw in an event shifts every later value. The same item's `affixSeed` goes from `2266099036` to `1508321999`. Event ordinals make "which event" rather than "which draw" decide the value, so an extra/fewer draw or retry never affects other events.

**R3 — Domains are a closed constant table, unique at build time.**

```ts
const RNG_DOMAIN = {
  GENERIC:   0,   // one-shot derivation; unattributed randomness
  LOOT:      1,   // system 9: drop generation
  ENCOUNTER: 2,   // system 10: encounter drawing
  CHEST:     3,   // system 11: chest opening
} as const;
```

Rules:
1. Domain numbers are **build-time constants**, must be unique and contiguous from 0. A duplicate or a gap is a **named error at load time**, not silently accepted.
2. Adding a domain = editing this table + bumping the `rng` slice's `version`. A domain number passed without editing the table must be rejected at runtime (`unknown-rng-domain`).
3. The table is **not written into the save** — the save stores only `cursor`. Domain numbers are code constants; the save does not carry them.

> **This is isomorphic to system 1's `SLICE_KEYS`**: slice keys are a build-time closed set (`state-envelope-and-migrations` §R4), and domain numbers likewise. Both closed sets prevent silent drift by "it is not whatever anyone passes in".

**R4 — The output surface has two views, uint32 and float; the float is the uint32 divided by 2³².**

```ts
nextUint32(ctx) -> uint32          // ctx = { seed, domain, subject, index }
nextFloat(ctx)  -> number          // = nextUint32(ctx) / 4294967296, range [0, 1)
```

`nextFloat` is a **view**, not another random source. `nextUint32 / 2**32` is exactly representable (the denominator is a power of two, the numerator < 2³²), so `nextFloat` is bit-reproducible.

**R5 — The already-implemented derivation function `makeRng(seed)` is kept, as an **exported helper** (not part of the counter-based interface).**

`makeRng` is a mulberry32 closure returning `() => number` (float). It **continues to exist**, for the scenario "given a seed, need a run of stateful random numbers" — specifically system 3's `deriveAffixes`, whose Fisher–Yates and star-and-bar sampling need consecutive draws.

Rules:
1. `makeRng` is **not** part of the counter-based interface (that is `nextUint32`/`nextFloat`/`allocEvent`), but it is a function **this system exports**, and system 3 `import`s it. It neither reads nor writes `rngCursor`.
2. `makeRng`'s seed comes from this system's `nextUint32`, passed in by the caller.
3. `makeRng` and this system are **parallel**, not "the old replaced by the new".
4. **Its module home is `src/game/rng/`** (`architecture.md:140`). Today's `src/game/rules.ts` is scaffolding: when system 2 lands, `makeRng` **moves into `rng/`** and the rest of `rules.ts` (`State`/`STEP`/`update`/`FIELD`) is deleted (`architecture.md:145`). AC49/AC50/AC52/AC53 therefore target `rng/`, not `rules.ts` (corrected 2026-12-30, review B-1/B-2).

| | `hash32` / `nextUint32` | `makeRng` |
|---|---|---|
| State | none | `s` inside the closure |
| Input | the quadruple | one seed |
| Use | save-persistable event randomness | one-shot seed derivation (affixes, respec) |
| Reproducible across processes | yes | yes (with the seed fixed) |
| Reads `rngCursor` | no (it is the caller) | no |

> **Why write this.** "Keep `makeRng` as an internal wrapper" sounds like technical debt, but it is not: `deriveAffixes` needs a **stream**, this system provides a **point**. Deleting `makeRng` would force `deriveAffixes` to become stateless, while its Fisher–Yates and star-and-bar sampling both depend on "what I just drew". These are two kinds of soldier, not two versions.

**R6 — C-1 lands in the interface: `resolveBoss` has no rng parameter in its signature.**

```ts
resolveBoss(build: SubmittedBuild, bossDef: BossDef) -> BossOutcome
```

Rule: this system **provides no interface to system 15**. It is not "provided but not called before the wall" — the signature has no such parameter at all.

> **This rewrites the index's literal C-1.** Index line 219 writes `resolveBoss(build, bossDef, rng) → outcome`, and the same sentence says "`rng` may never affect the outcome". Leaving a parameter that can never be used in the signature is tantamount to making every implementer remember not to use it. Once it does not appear, C-1 is enforced by the type system. **This is a correction to an index contract, see Cross-References.**

**R7 — The value operations are pure functions defined over uint32.**

```ts
rangeDraw(h: uint32, lo: int, hi: int) -> int         // lo + h % (hi - lo + 1)
weightedPick(h: uint32, weights: int[]) -> int        // cumulative subtract, integer, no float
```

Both are integer arithmetic, **no float**. `weightedPick`'s measured distribution (weights `[1,4,3,1]`, 200k samples): `10.95 / 44.63 / 33.22 / 11.20 %`, ideal `11.11 / 44.44 / 33.33 / 11.11`.

> **When the weights sum to 0**: `weightedPick` throws `RangeError`, does not return `0`. Returning `0` would disguise "there are no options" as "the first was chosen".

### States and Transitions

**This system has no state machine.** The entire state is the `rng` slice's `{ cursor: uint32 }`. Below are all its legal transitions:

| From | Event | To | Side effect |
|---|---|---|---|
| `freshState` (`cursor = 0`) | first `allocEvent` | `cursor = 1` | returns `eventId = 0` |
| `cursor = n` | `allocEvent` | `cursor = n + 1` | returns `eventId = n`, iff `n < 0xFFFFFFFF` |
| `cursor = 0xFFFFFFFF` | `allocEvent` | **reject** | throws `rng-cursor-exhausted`, `cursor` unchanged |
| `cursor = n` | `nextUint32` / `nextFloat` | `cursor = n` | **does not advance** — they are pure functions |
| `cursor = n` | write save | save `{cursor: n}` | — |
| save `{cursor: n}` | read save | `cursor = n` | — |
| any | same `seed` + same event sequence | same `cursor` sequence | independent of call order |

**Unreachable states**: `cursor` negative, non-integer, `> 0xFFFFFFFF`. These three are rejected by `parse` as `slice-malformed` (the envelope already has that error code).

> **`cursor` exhaustion (`0xFFFFFFFF`) is a real boundary, not theory.** A server running 8 years at 10 events/sec would not reach it; but a bug with an `allocEvent` inside a loop could exhaust it in a day. So it must be a **named rejection**, not a wraparound — wraparound would restart the whole world's random stream from the beginning, and the player would see no error.

### Interactions with Other Systems

**Upstream: none.** This system is zero-dependency. `src/game/rules.ts` currently has zero imports too (measured `grep -c '^import'` = 0).

**Downstream (6 MVP systems)**:

| System | What it wants | What this system gives | Who owns the interface |
|---|---|---|---|
| **3** item-and-affix-model | a one-shot seed PRNG | `makeRng` (**exported helper**, not part of the counter-based interface); `affixSeed` passed in by 9 | 3 owns `deriveAffixes`'s purity contract; this system owns `makeRng`'s implementation |
| **9** loot-and-auto-pickup | drop rarity, base, `affixSeed` | `allocEvent` + `nextUint32(hash32(seed, LOOT, itemId, i))` | 9 owns the drop tables; this system owns the sampling |
| **10** auto-explore-and-encounters | encounter drawing | `allocEvent` + `hash32(seed, ENCOUNTER, eventId, i)` | 10 owns the encounter weights; this system owns the sampling |
| **11** chest-system | chest count and contents | `allocEvent` **once per chest** (on accumulation) + per-item derived `hash32(seed, CHEST, eventId, i)` as the subject fed to 9's `dropOne` (C-5) | 11 owns the chest tables; this system owns the sampling |
| **18** offline-simulation | the pure function `(savedState, elapsedSeconds, rngCursor)` | `{cursor}` is one of the slices | 18 owns the advance order `6→8→10→11→15→16→9→19` |
| **20** save-persistence | read/write the `rng` slice | `{cursor}`'s `make`/`parse` | 20 owns when to write; this system owns the fields and `parse` |

**Contract changes (recorded in Cross-References)**:

1. **Index C-1's `resolveBoss(build, bossDef, rng)` → `resolveBoss(build, bossDef)`** (see R6).
2. **Index C-4 and concept line 380's `rngCursor`** — the concept says "`rngCursor`, advanced per draw". Change to **event ordinal** (R2). The field name stays `cursor` (the envelope fixed it); the semantics changed.
3. **System 3 F4's `makeRng(h)` stays unchanged** — R5 confirms it is a parallel soldier, not an old interface awaiting deletion.

## Formulas

### F1 — `hash32`

The hash32 formula is defined as:

```
hash32(seed, domain, subject, index) =
    finalize( finalize( finalize( finalize(seed XOR 0x9E3779B9) XOR domain ) XOR subject ) XOR index )
```

where `finalize(h)` is the 32-bit avalanche:

```
finalize(h):
  h = h XOR (h >>> 16)
  h = (h * 0x7FEB352D) mod 2^32      # Math.imul
  h = h XOR (h >>> 15)
  h = (h * 0x846CA68B) mod 2^32      # Math.imul
  h = h XOR (h >>> 16)
  return h
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `seed` | int | 0 … 4294967295 | data file (save `meta`, not the `rng` slice) | world seed |
| `domain` | int | 0 … 3 (closed set `RNG_DOMAIN`) | constant | random stream separator |
| `subject` | int | 0 … 4294967295 | calculated (the event ordinal allocated by `rngCursor`) | event identity |
| `index` | int | 0 … 4294967295 | calculated | sample ordinal within one event |
| `0x9E3779B9` | int | — | constant | golden-ratio constant, preventing a degenerate zero seed |
| `0x7FEB352D` / `0x846CA68B` | int | — | constant | avalanche mixing constants (lowbias32) |

**Output Range:** 0 to 4294967295, uniformly covering (measured 0 collisions in 10⁶ samples; the top-four-bit distribution's max deviation over 2²⁰ samples is 0.033 percentage points).
**Example:** `hash32(7, LOOT, 42, 0) = 1002313092`; `hash32(7, LOOT, 42, 1) = 2346881634`; `hash32(7, LOOT, 42, 2) = 3617159194`.

**Boundaries (the lens requires them, per variable; fields not annotated are 0):**

> **Corrected 2026-12-28.** The `seed = 4294967295` and `subject = 4294967295` rows both previously read `838040544` — that is **AC5**'s value (`hash32(0xDEADBEEF, 1, 0xFFFFFFFF, 0)`), not these inputs'. Computed from F1's definition they are `4209281346` and `465945511`. The "does not degenerate" verdict (✅) is unchanged; the numbers were wrong.

| Input | Result | Usable? |
|---|---|---|
| `seed = 0` | `1106484830` (`domain=subject=index=0`) | ✅ `0x9E3779B9` guarantees no degeneracy |
| `seed = 4294967295` | `4209281346` (other fields 0, same basis as the first row) | ✅ |
| `seed = -0` | same value as `0` | ⚠️ see Edge Cases: `-0` must be normalised to `0` by `parse` |
| `seed < 0` (e.g. `-1`) | JS's `XOR` first does ToInt32 sign-extension → **silently a different value** | ❌ **must be rejected at the entry**, see F1a |
| `subject = 4294967295` | `465945511` (other fields 0, same basis as the first row) | ✅ |
| flipping any single bit of `index` | output flips on average 15.81 bits (ideal 16) | ✅ |

**F1a — Input domain validation.** All four inputs must each pass `isUint32` (`Number.isInteger(x) && x >= 0 && x <= 0xFFFFFFFF`), otherwise throw `RangeError('rng-input-not-uint32')`. **This is not defensive programming, it is a correctness requirement**: JS's `XOR` first does ToInt32 (sign-extension) on a negative number, so `hash32(-1, …)` and `hash32(4294967295, …)` give **different** results although they are the same bit pattern. Not rejecting it would produce "the server computes A, the browser computes B".

> `Number.isInteger(-0)` is `true` and `-0 >= 0` is `true`, so `-0` passes F1a. Its handling is not here but in `parse` (Edge Cases) — the entry only guarantees "not obviously wrong"; normalisation is the save layer's job.

### F2 — `nextUint32` / `nextFloat`

The nextUint32 formula is defined as:

```
nextUint32(ctx) = hash32(ctx.seed, ctx.domain, ctx.subject, ctx.index)
```

The nextFloat formula is defined as:

```
nextFloat(ctx) = nextUint32(ctx) / 4294967296
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `ctx` | object | four uint32, see F1 | calculated | the quadruple |

**Output Range:** `nextUint32` → 0 … 4294967295; `nextFloat` → 0 … 0.9999999997671694 (**strictly less than 1**).
**Example:** `nextFloat({seed:7, domain:1, subject:42, index:0}) = 0.23336920235306025`.

**Boundaries:**

| Input | Result | Note |
|---|---|---|
| `nextUint32 = 0` | `nextFloat = 0` | legal; the caller must handle 0 |
| `nextUint32 = 4294967295` | `0.9999999997671694` | **never reaches 1.0** |
| any v | `v / 2^32 * 2^32 === v` | measured exact round-trip in 100k samples (the denominator is a power of two) |

> **Why not `v / (2^32 − 1)`.** That would map the maximum to **exactly 1.0**, and a `[0,1)` caller (e.g. `Math.floor(f * n)`) would go out of range at `f = 1.0`. Dividing by 2³² guarantees the half-open interval.

### F3 — `rangeDraw`

The rangeDraw formula is defined as:

```
rangeDraw(h, lo, hi) = lo + (h mod (hi − lo + 1))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | int | 0 … 4294967295 | calculated (`nextUint32`) | the random value. **Must be validated as uint32 at this function's entry**, else throw `RangeError('h-not-uint32')` — `-1 % 5 === -1` in JS, so `rangeDraw(-1,2,6)` returns 1, below `lo` (corrected 2026-12-30, review R-2 / AC57) |
| `lo` | int | −2³¹ … 2³²−1 | data file | closed-interval lower bound |
| `hi` | int | −2³¹ … 2³²−1 | data file | closed-interval upper bound, `hi ≥ lo`. **The old bound said 2³¹−1, but AC19 uses `hi = 0xFFFFFFFF = 4,294,967,295` — that is 2³²−1, outside the old declaration** (corrected 2026-12-30, review SD + QA). Both ends take the integer value range, and `span = hi − lo + 1 ≤ 2³²` matches the formula |
| `span` | int | 1 … 2³² | calculated | `hi − lo + 1`. **The old draft never listed it as a variable**, yet both the bias table and the safe-range table key on it (corrected 2026-12-30, review R-7) |

**Output Range:** `lo` to `hi` (inclusive).
**Example:** `rangeDraw(1002313092, 1, 4) = 1 + (1002313092 mod 4) = 1 + 0 = 1`.

**Boundaries:**

| Input | Result | Usable? |
|---|---|---|
| `lo = hi` | always equals `lo` | ✅ legal (single element) |
| `lo > hi` | **throws `RangeError('range-empty')`** | ❌ a program error |
| `lo = 0, hi = 4294967295` | `h` returned as-is (span = 2³², `h mod 2^32 = h`) | ✅ |
| `lo = −10, hi = 10` | `−7` (measured `h = 3`) | ✅ negative lower bound allowed |
| `span` not a power of two | the first `2^32 mod span` buckets are over-sampled by `1/floor(2^32/span)` | ⚠️ **a conscious acceptance**, see below |

**The size and the decision on modulo bias:**

| `span` | relative over-sampling | occurs in this game? |
|---|---|---|
| 3 (three rarity tiers) | **7.0×10⁻⁸ %** | yes → no effect |
| 100 (drop entries) | 2.3×10⁻⁶ % | yes → no effect |
| 10⁶ | 0.023 % | no |
| 10⁹ | 25 % | no |

**Decision: accept the modulo bias, do not add rejection sampling.** Reason: this system's `span` is always under 100 (drop table entries, encounter kinds, chest counts), with over-sampling below **10⁻⁷** (`span=3` is the largest case at 7.0×10⁻⁸ %; `span≥100` is smaller). Rejection sampling needs "draw again with a new `index` if the sample is invalid", which would make `rangeDraw` advance `index` in reverse, breaking R2's "within one event `index` is decided by the caller" rule and invalidating the `index → uint32` bijection. **Trading a structural guarantee for a 10⁻⁷ bias is a bad deal.**

> **Correction (2026-12-30, review B-4): this text said "below 10⁻⁸" and the `span=3` row said `6.4×10⁻⁹ %`. Both were wrong.** Computing it directly gives `1/floor(2³²/3) = 6.98×10⁻⁸ %` — **10.9× the stated value** — so "below 10⁻⁸" does not hold for `span=3`. The `span=100` (2.3×10⁻⁶ %), `10⁶` (0.023 %), `10⁹` (25 %) rows were already correct. The conclusion (accept the bias) is unchanged — the magnitude is still negligible — but the figure being cited has to be right.

> This is an explicitly recorded decision, not an oversight. If a `span > 10⁵` use ever appears, re-evaluate then — the correct answer at that point is rejection sampling **at that call site**, not changing `rangeDraw`'s semantics.

### F4 — `weightedPick`

The weightedPick formula is defined as:

```
weightedPick(h, weights):
  if len(weights) == 0: throw RangeError('weights-empty')
  for i in 0 .. len(weights)-1:                 # per-item check before summing
    if not (isInteger(weights[i]) and weights[i] >= 1): throw RangeError('weights-invalid')
  W = SUM(weights[i])
  if W > 0x7FFFFFFF: throw RangeError('weights-too-large')   # 2^31, not 2^32 — see F4a item 2
  r = h mod W
  for i in 0 .. len(weights)-1:
    if r < weights[i]: return i
    r = r - weights[i]
  throw new Error('unreachable')                # see F4a item 3
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `h` | int | 0 … 4294967295 | calculated | the random value. **Must be validated as uint32 at this function's entry**, else throw `RangeError('h-not-uint32')` — `weightedPick(-1, [1,4,3,1])` would silently return index 0 because `r = -1 < 1` (corrected 2026-12-30, review R-2 / AC57) |
| `weights` | int[] | each **≥ 1**, `W ≤ 2147483647` (2³¹−1) | data file | the weights |

**Output Range:** 0 to `len(weights) − 1`, with probability `weights[i] / W`.
**Example:** weights `[1,4,3,1]`, `h = 1002313092` → `W = 9`, `r = 1002313092 mod 9 = 3`; `3 < 1`? no, `r = 2`; `2 < 4`? yes → **returns 1**.

**Boundaries (the lens requires these three values):**

| Input | Result | Usable? |
|---|---|---|
| **single item** `[1]` | always returns 0 (measured `h = 0` and `h = 0xFFFFFFFF` both 0) | ✅ |
| **empty array** `[]` | **throws `RangeError('weights-empty')`** | ✅ named rejection |
| **all zero** `[0,0]` | **throws `RangeError('weights-invalid')`** (not `weights-empty`) | ✅ named rejection, see F4a item 1 |
| **max weights** `[2^31, 2^31]` | `W = 2^32` over limit → **throws `weights-too-large`** | ✅ named rejection |
| **`W` just over 2³¹** `[2^31, 1]` | `W = 2³¹+1` over the new bound → **throws `weights-too-large`** (the old bound admitted it and produced a **2× bias**, see F4a item 2 / AC55) | ✅ named rejection |
| **negative weight** `[-4,10]` | **index 0 silently unreachable** (measured three `h` all return 1) | ❌ **must reject**, see F4a |
| **non-integer weight** `[0.5,1.5]` | `h mod 2` does not match intent (measured `h=1` returns 1, `h=0` returns 0, seemingly normal but `W` is a float sum) | ❌ **must reject**, see F4a |
| **single zero item** `[0,1]` | index 0 unreachable, index 1 always chosen | ❌ **reject**, see below |

**F4a — Weight validation (three items), all named rejections rather than silent corrections:**

1. **Check the empty table first, then each item's value, then the sum.** This order is part of the spec: `[]` → `weights-empty`; `[0,0]` → `weights-invalid` (not `weights-empty`). When both rules could match, **per-item validation takes priority** — an empty table is "there are no options", a zero weight is "the table has an illegal item"; the two have different causes, and collapsing them into one error code would make the caller fix the wrong place.

   `weights` length ≥ 1, and **each item is a positive integer** (`Number.isInteger(w) && w >= 1`), otherwise `weights-invalid`. Negative weights make earlier items unreachable (measured); non-integers distort the modulo semantics (the float sum of `0.1 × 10` is `0.9999999999999999`); **a zero item is rejected too** — zero itself is semantically clear (unreachable), but its only real use is "temporarily turn off an option", and a runtime switch should **swap the table**, not stuff a 0 into it: stuffing a 0 changes `W`, and thus every other item's probability, which is almost never what the caller wants.
2. **`W ≤ 2³¹−1` (`0x7FFFFFFF`), otherwise `weights-too-large`.**
   **The old bound was `0xFFFFFFFF` (2³²−1), which admits a 2× biased range (corrected 2026-12-30, review B-3).** Measured: for `W ∈ (2³¹, 2³²]`, `floor(2³²/W) = 1`, so the indices with `r < 2³²−W` get probability `2/2³²` while the rest get `1/2³²` — **the max is exactly 2× the min**. Recomputed at `W = 2³¹+1`, `W = 3×10⁹` and `W = 2³²−1`: `max/min = 2.000×` in all three. Lowering the bound to `2³¹−1` makes `floor(2³²/W) ≥ 2`, dropping the bias to `1/floor(2³²/W) ≤ 50%` at worst; the game's actual `W` is a few hundred (drop-table entries), so the real bias is `10⁻⁷`.
   **The old justification was also wrong**: it said "when `W > 2^32`, `h mod W` always equals `h`" — true, but that range is already rejected by the guard, **and the range the guard actually admits is `(2³¹, 2³²]`, which it did not discuss**. AC28 only tests `W = 2³²` (the one harmless value that is rejected); no AC covered this range. AC55 added.
3. The `throw new Error('unreachable')` at the loop's end **is unreachable** — it is an exhaustive branch for the compiler, and it **deliberately uses a bare `Error`, not `RangeError`**: if it executes, the above validation was bypassed, which is an implementation bug not an input error, and the error type must let the caller tell them apart.

### F5 — `allocEvent`

The allocEvent formula is defined as:

```
allocEvent(cursor) = { eventId: cursor, nextCursor: cursor + 1 }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `cursor` | int | 0 … 4294967295 | data file (the `rng` slice's `cursor`) | the next available event ordinal |

**Output Range:** `eventId` 0 … 4294967295; `nextCursor` 1 … 4294967295.
**Example:** `cursor = 0` → `{eventId: 0, nextCursor: 1}`.
**Boundary:** `cursor = 0xFFFFFFFF` → **throws `RangeError('rng-cursor-exhausted')`, `cursor` unchanged** (not wraparound to 0).

### F6 — Distribution quality (acceptance basis)

| Test | Measured | Ideal | Verdict |
|---|---|---|---|
| top-four-bit distribution (2²⁰ samples) | max deviation 0.033 pp | 0 | ✅ |
| single-bit flip of `seed` (32 bits × 500 subjects) | mean 15.98 | 16 | ✅ |
| single-bit flip of `index` | mean 16.01 | 16 | ✅ |
| `domain` 1 vs 2, per-subject difference | mean 16.00 | 16 | ✅ |
| collisions in 10⁶ samples | 0 | ≈ 116 (birthday bound) | ✅ |
| fixed `(seed,domain,subject)` `index` bijection (300k) | 0 repeats | 0 | ✅ |
| `weightedPick([1,4,3,1])`, 200k samples | 10.95/44.63/33.22/11.20 % | 11.11/44.44/33.33/11.11 | ✅ |

> **A comparison of three hash constructions.** Tested A (sequential mix), B (multiply then add a constant), C (A + a constant in the last segment). All three had means in 15.98–16.03, no substantive difference. A was chosen as the shortest with the fewest implementation ambiguities. **A single sample may give a low value like 11 bits — that is noise, not a defect**; the verdict looks only at large-sample means.

## Edge Cases

### E1 — Event ordinal allocation order

**If multiple events in the same logical tick request ordinals**: the order is decided by system 18's fixed chain `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`, **and by that alone**.

**Must not sort by `itemId`, `baseId`, or any data structure's iteration order.** Reason: the `bag` array's iteration order, `Object.keys`'s order, `Map`'s insertion order are not stable cross-engine guarantees. Sorting by id looks more "deterministic" but actually introduces a second ordering basis, and when the two conflict there is no arbitration rule.

> This is this system's **hard requirement** on system 18: that chain is written at index line 37, this system depends on it but **does not own it**. Change the chain and every existing save's drops change — this is the only place where "changing one line of code silently changes the whole world".

### E2 — `tickHz` mismatch

**If the executor's logical advance frequency differs from the saved `tickHz`**: **refuse the replay**, throw `RangeError('tick-hz-mismatch')`, and report the two values `{stored, current}`.

**Must not** "replay as best it can" or "round to the nearest frequency". Reason: a different frequency means a different **number of events**, and domain separation only guarantees "the same event gives the same value", not "the same event set". A 1 Hz executor replaying a 60 Hz save misses 59/60 of the events — the result is not "slightly different", it is **a different history**.

> **Which layer of the save holds `tickHz`**: not in the `rng` slice, but in the envelope's `meta` (sibling of `savedAt`, `gameBuild`). Reason: it is not this system's data, it describes the **execution environment**, and this system does not own the execution environment. Index C-4's `rng` row has only `cursor`; that is unchanged.

### E3 — the `rng` slice towards a future version

**If the save's `rng` slice version is higher than the code's registered version**: go through the envelope's existing `slice-future-version`, **reject wholesale**, no migration, no downgrade, no clearing.

**If the `rng` slice version is lower than the registered version**: go through the slice migration chain. **The MVP has only version 1, with no migration.**

> **This system's extra requirement**: if an `rng` slice migration ever happens (e.g. `cursor` renamed or its semantics changed), the migration **must keep `cursor`'s numeric value unchanged**. Changing "event ordinal" to "draw count" is not a migration, it is swapping algorithms — it would change every existing save's drops. A genuine semantic change can only be done by **adding a slice** (`rng2`) with dual-writing, not by migrating a field's meaning.

### E4 — Ordinal reuse / rollback

**If the same `eventId` is used twice** (server rollback, retry, double submit, two saves forked then merged): this system **does not detect, prevent, or error**.

Reason: `hash32` is a pure function, so the same `(seed, domain, eventId, index)` always gives the same value. Two events using the same `eventId` get **identical** random numbers — for drops that means two identical items. This is not a defect of this system, it is **the caller violating R2's "an ordinal is never reused"**.

**Capabilities this system explicitly does not provide**:
- does not detect duplicates (no "set of used ordinals", which would be unbounded state, destroying the O(1) save)
- provides no idempotency (does not store `prevCursor` or `appliedTick`)
- does not roll back `cursor`

> **Idempotency belongs to systems 20/32.** For the server to know "has this request been processed", what is needed is a request ordinal or a server timestamp, not a monotonically increasing event counter. Putting idempotency on `cursor` would give the wrong conclusion: the same `cursor` only says **the next event ordinal is the same**, not **the current state is the same**.

### E5 — Two saves sharing the same `seed`

**If two saves have the same `seed` and both run with `cursor` starting at 0**: their first N events are **bit-identical**.

**This is a definition, not a hole.** `seed` is "which world this is". Two saves with the same `seed` are two identical stretches of the same world before it forks.

**The consequence the player can observe**: starting a new game and entering an old `seed` shows an identical drop sequence. The MVP does no masking (no auto-salting, no random seed generation) — auto-salting would disable the "enter a seed to reproduce" debugging ability, and that ability is a precondition of C-3's acceptance.

> If you want "different worlds for different players", the method is **different `seed`s**, not "the same seed with a hidden offset". The latter turns seed into "an approximate world identifier", while system 20's export feature relies on it being exact.

**The crack for trying seeds is not in this system, but this system makes it visible.** Since "entering an old `seed` shows an identical sequence", a player will naturally infer "try 100 seeds to find a good start". This system cannot forbid it — not salt, not changing the hash, and it should not forbid it, because that would destroy E5's reproducibility (a precondition of C-3 acceptance).

The real defence is elsewhere, and only there: **the gain ceiling from re-rolling the seed must be zero.** This is guaranteed by two already-decided rules —

- system 4's `level_cap = 20 + 10 × bandIndex`: however good the start, you cannot pass the current band's ceiling;
- drops are locked to the same band by `lootBand` (system 4 §R2): there is no "some seed drops gear directly beyond the current floor".

**So this is an obligation, not a defect**: these two rules of system 4 **must not** be relaxed, or Pillar 6 would be broken by randomness rather than idling. This system registers the dependency here and does not implement it.

### E6 — `-0`

**If `cursor` or any hash input is `-0`**:
- `JSON.stringify(-0)` → `"0"`, reads back as `+0`. **`-0` disappears automatically at the save boundary.**
- `structuredClone(-0)` → `-0`, **preserved in memory**.
- `hash32(-0, …) === hash32(0, …)`, because `XOR` first does ToInt32, turning `-0` into `0`.

**Conclusion**: `-0` has **no effect** on the random result, but it would make the envelope's round-trip assertion (`JSON.parse(JSON.stringify(slices)) toStrictEqual slices`) **fail**, because `toStrictEqual` distinguishes `-0` from `+0`. Measured: `JSON.stringify({cursor:-0})` gives `{"cursor":0}`, `structuredClone({cursor:-0}).cursor` is still `-0`.

**Handling**: the `rng` slice's `parse` must normalise `-0` to `0`. **This is not this system's special rule**, it is a direct corollary of envelope C-5's three assertions — any slice that may receive `-0` must normalise. It is written in `parse` rather than the entry because the entry (F1a) cannot distinguish `-0` (`Number.isInteger(-0) && -0 >= 0` are both true).

> **Why not add `| 0` in `hash32` to normalise.** Because that would **also** normalise `2^32` to `0`, and `2^32` is a clearly out-of-range input (should be rejected by F1a), not a synonym to be accepted. Measured `(4294967296) >>> 0` gives `0`. Mixing "normalise `-0`" and "swallow out-of-range" in one operation amounts to trading a real error for a silent correction.

### E7 — `cursor` near exhaustion

**If `cursor = 0xFFFFFFFE`**: one more event can be allocated (`eventId = 0xFFFFFFFE`, `nextCursor = 0xFFFFFFFF`).

**If `cursor = 0xFFFFFFFF`**: **reject**, throw `rng-cursor-exhausted`, the save is unchanged.

**Why not wraparound**: wrapping to 0 would restart the whole world's event ordinals, and **the player would see no error** — drops would suddenly become the starting drops, looking like "luck got worse". A named rejection at least gives system 20 a chance to say "this world is too old, please start a new game".

> Quantifying how far off it is: a server allocating 100 events/sec takes **497 days** to exhaust; at 10/sec, **13.6 years**. So it is not urgent, but it must be a **named error, not silent behaviour** — because its failure mode looks too much like normal play.

### E8 — Float must not enter the `rng` slice

**If `cursor` is a float** (e.g. `1.5` or `1e-7`): `parse` rejects as `slice-malformed`.

**Reason**: `slice-malformed` is an error code the envelope already has; this system adds none. But it must be written explicitly in the `rng` slice's `parse` spec, because `{cursor: 1.5}` in JS fully "looks like a number", and after `allocEvent` takes it it produces `eventId = 1.5`, passed on to `hash32`, rejected by F1a — **the error appears far from the cause**, with high diagnostic cost.

**Adjacent inputs also to be rejected**: `NaN`, `Infinity`, integers `2^32` and above, the string `"5"`, `null`. All go to `slice-malformed`.

## Dependencies

**Upstream: none.** This system is zero-dependency. Repo-measured (comments stripped): `src/game/rules.ts` has zero imports, no `Math.random`, no `Date.now`, no DOM reference.

**Downstream: 6 MVP systems** (all **hard dependencies** — without this system they cannot reproduce randomness).

| System | Direction | Nature | Interface | Mutually consistent? |
|---|---|---|---|---|
| **3** item-and-affix-model | 3 ← 2 | hard (held by 9) | system 3 §Dependencies line 481 already writes "`2 counter-rng` · hard (held by 9) · a reproducible uint32 integer source" | ✅ consistent |
| **9** loot-and-auto-pickup | 9 ← 2 | hard | index line 53 already lists it | ✅ consistent |
| **10** auto-explore-and-encounters | 10 ← 2 | hard | index line 54 already lists it | ✅ consistent |
| **11** chest-system | 11 ← 2 | hard | index line 55 already lists it | ✅ consistent |
| **18** offline-simulation | 18 ← 2 | hard | index line 62 already lists it | ✅ consistent |
| **20** save-persistence | 20 ← 2 | hard | index line 64 already lists it | ✅ consistent |

**Bidirectional check result**: all six downstream systems list this system in the index's "Depends on" column, no fix needed. System 3's and the envelope's GDDs each also list this system in their own Dependencies (system 3 line 481, envelope line 114).

**Soft dependencies (this system depends on someone, but can degrade)**: none.

**Two contracts this system is depended on for but does not own**:

| Contract | Owner | How this system uses it | If it changes |
|---|---|---|---|
| the advance chain `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` | system 18 (index line 37) | decides the allocation order of event ordinals within one tick (E1) | **every existing save's drops change**. The only place where "changing one line of code silently changes the whole world" |
| the `rng` slice key and `cursor` field name | system 1 envelope (`SLICE_KEYS`) | this system is its sole writer | a slice-key rename goes through the envelope's declarative migration; a semantic change cannot go through migration (E3) |

**Constraints this system imposes on downstream** (they must obey; this system cannot enforce them):

1. **Systems 9/10/11** must obtain ordinals through `allocEvent`, and **must not** maintain their own counters or reuse ordinals (E4).
2. **System 18** must advance `cursor` on each allocated tick without reordering (E1).
3. **System 20** must record `tickHz` in the save's `meta`, and compare it at load (E2).
4. **System 3** must use `makeRng`, not `nextUint32`, for affix derivation (R5) — `deriveAffixes` needs a **stream**, not a point.

## Tuning Knobs

**This system has no gameplay tuning knobs.** A random source's correctness does not change with difficulty; tuning it only invalidates saves.

But two values **look like knobs and are not**; their true nature must be written down:

| Value | Nature | Why it is not a knob | Who can change it |
|---|---|---|---|
| the `RNG_DOMAIN` table (4 domain numbers) | **build-time constant** | changing it changes every existing save's drops. It is not "tuning randomness", it is "swapping the world" | only in a new release, with the `rng` slice version bumped in sync |
| the avalanche constants `0x7FEB352D` / `0x846CA68B` / `0x9E3779B9` | **algorithm constants** | as above. Swapping constants = swapping the hash = re-shuffling every save's random stream | never. If it must change (a distribution defect found), that is a major release requiring a save-migration strategy |

**The real knobs are downstream** (this system deliberately does not touch them):

| Knob | Owner | Note |
|---|---|---|
| drop table weights | system 9 | passed via `weightedPick(h, weights)`'s `weights` |
| encounter weights | system 10 | as above |
| chest count range | system 11 | passed via `rangeDraw(h, lo, hi)`'s `lo`/`hi` |
| `seed` | system 20 (on a new game) | save identity, not a difficulty parameter |

> **Why this system deliberately exposes no "randomness strength" knob.** The right way to make "luck matter more/less" is to change the **weight distribution** (owned downstream), not the random source. Parameterising the random source would create a knob the player cannot see and the designer cannot describe, whose failure mode is "some saves' drops start repeating".

**Safe ranges** (constraints on downstream arguments, see F3/F4):

| Parameter | Safe range | Consequence of exceeding |
|---|---|---|
| `rangeDraw`'s `span = hi−lo+1` | 1 … 10⁵ | above 10⁵ the modulo bias > 0.02%, requiring rejection sampling at that call site |
| `weightedPick`'s per-item weight | 1 … 2³²−1 | 0 or negative → throws; sum 0 → throws; sum > 2³² → throws |
| weight table length | 1 … a few hundred | no hard limit, but `W` must be ≤ 2³²−1 |

## Visual/Audio Requirements

**This system has no direct visual or audio output.** It does not render, sound, or emit particles. Every pixel the player sees is handled by downstream systems (9 drops, 11 chests, 23–25 presentation).

But this system **decides an attribute of downstream presentation** for which the art bible already has a rule:

| This system's output | Downstream presentation | art bible rule | Citation |
|---|---|---|---|
| the rarity chosen by `rangeDraw(h, 0, 3)` | the rarity light pool on item drop | **colour only on border and glow, never on text colour**; panels use bevels, floors use a light-pool physical, the two run in parallel and do not share | §4.3 "rarity semantics" |
| the encounter kind chosen by `weightedPick` | monsters entering/leaving the lantern's edge | hit feedback uses the lantern-amber **two-frame hue shift**, never a white flash | §2.3 "state 2 · encounter" |
| the chest count chosen by `rangeDraw` | the chest-opening animation's loop count | no corresponding rule → **needs art-director** (see Open Questions) |

> **§4.3 already states plainly "brightness is an ordering cue, not an identification cue"**: adjacent rarity tiers' brightness ratios are only 1.22–1.33:1, legendary and epic differ by only 1.22:1, nearly indistinguishable under colour-blindness or a poor screen. The rarity this system chooses **must not** rely on colour to carry information — this is not this system's constraint, it is what downstream must obey. This system only does **recording and pointing** here, does not redefine.

**Sound**: none. This system produces no sound events. Rarity-reveal sounds and chest-opening sounds belong to sound-designer, triggered from systems 9/11.

**This saving is real**: this system is one of the few of the 22 MVP systems with **zero presentation layer**, consuming no draw call, no audio channel, no UI layout budget.

> The `art-director` lens's conclusion in this section: no new art requirements. The only finding is "the chest count has no corresponding visual-bearing rule" — that is system 11's debt, not this system's, recorded in Open Questions.

## Game Feel

**Not applicable.** `Category: Core`, this system has no player-operable interface, so there is no responsiveness, weight or impact design target.

`/design-system`'s rule is that Game Feel is mandatory for the `Gameplay` and `UI` categories; `Core` is optional. This section is written as "not applicable" rather than left as a placeholder, for the reason of **explicitly recording this judgement**: a reader seeing an empty placeholder would think it was forgotten, while "not applicable + reason" shows it was judged.

This system's only attribute indirectly related to "feel" is `nextFloat` being strictly less than 1.0 (F2) — if some code one day passes `nextFloat` as a percentage to an animation progress, `1.0` would overflow the progress bar. That is a defensive detail, not feel design.

## UI Requirements

**Not applicable.** This system has no UI.

| Question | Answer |
|---|---|
| Are there panels, buttons, HUD elements? | no |
| Can the player see `cursor`? | no |
| Can the player set `seed`? | **yes, but not in this system** — handled by system 20's new-game flow and export/import |
| Is there a debug panel showing random state? | **there should be, owned by system 22** (debug and cheats). This system only needs to guarantee its fields are readable |

> **One real UI dependency to note**: the player's "enter a seed to reproduce" ability (E5) depends on system 20 exposing `seed` in the export file. This system guarantees `seed` exactly decides everything, but **does not guarantee the player can see it** — that is system 20's UI. If system 20 later hides it, this system's debuggability would silently degrade while none of its function is lost. So this must be **system 20's obligation**, written into Cross-References.

## Cross-References

This system references other GDDs' mechanics or values, so this section is required.

### Three contract changes this system proposes to existing documents (**not approved, to be handled in Phase 5**)

| # | Document | Current text | Change to | Reason | Who approves |
|---|---|---|---|---|---|
| **X1** | `systems-index.md` line 219 (contract C-1) | `resolveBoss(build, bossDef, rng) → outcome` | `resolveBoss(build, bossDef) → outcome` | Leaving a parameter that can never be used in the signature is enforcing C-1 by convention rather than by the type system. Once it does not appear, "the walls are RNG-independent" is guaranteed by the compiler (this system's R6) | **⚠ pending, but already half-landed**: index line 138 (system 15's row) and `boss-build-check.md:100` are both 2-arg; only line 219 is still 3-arg. See the X1 note below |
| **X2** | `game-concept.md` line 380 | "`rngCursor`, **advanced per draw**" | "`rngCursor`, **advanced per event**" | "advanced per draw" would misalign everything on one extra/fewer draw or retry. Measured: the same item's `affixSeed` goes from `2266099036` to `1508321999` (this system's R2) | pending |
| **X3** | `systems-index.md` line 37 + `state-envelope-and-migrations.md` `meta` spec | **✅ landed (2026-12-25, N-2)**: the envelope's `meta` has expanded from `{savedAt, gameBuild}` to five fields, including `tickHz` and `seed` | advance chain **unchanged**; `meta` now has `tickHz: int` and `seed: uint32` | server-defined advance granularity (ruling 2026-12-01), but replay must be able to verify the frequency matches. `tickHz` is an execution-environment description, not the `rng` slice (this system's E2) | ✅ closed |

> **X2's wording needs care**: it is not enough to say "change to event advance" — the same concept paragraph also says "seeded from `hash(baseSeed, cursor)`", which is a **two-input** hash, while this system is a **four-input** `hash(seed, domain, subject, index)`. So X2 is really two things: `rngCursor`'s semantics + the hash signature. **Recommend rewriting the whole paragraph rather than replacing a phrase**, otherwise it would still be self-contradictory afterwards.

> **⚠ X1's contradiction is *inside* the docs, not with this system** (noted 2026-12-30, review B-6). `systems-index.md` gives two signatures for the same contract: line 219 writes `resolveBoss(build, bossDef, rng)`, line 138 writes `resolveBoss(build, bossDef)`; and system 15's GDD (`boss-build-check.md:100`) already implements the 2-arg form, asserting `resolveBoss.length === 2` at `:103`. **So X1 is not "this system requests a change" but "the index contradicts itself, and a downstream system has already written to the new reading".** Until the user rules, this system makes no edit: AC51 is marked "untestable until X1 is approved" rather than faked as passing. Two exits — (a) approve X1 and change index line 219 to 2-arg (then 15 is right); (b) do not approve, in which case 15's 2-arg signature and its `length === 2` assertion must first be reverted. **This is a contract question needing a user ruling, not a typo.**

### Other documents' values this system references

| Document | Section / line | Referenced content | How this system uses it |
|---|---|---|---|
| `systems-index.md` | line 37 | the advance chain `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` | E1: the sole ordering basis for event ordinals. **This system does not own it** |
| `systems-index.md` | line 253 | C-4 table: `rng` slice → field `cursor` | R2: this system is the `rng` slice's sole writer |
| `state-envelope-and-migrations.md` | §R4 + C-4 table | `SLICE_KEYS` closed set; the `rng` slice has only `cursor` | R3's domain-number closed set is isomorphic; this system thus determines the slice content is only `cursor` |
| `state-envelope-and-migrations.md` | C-5 | the three round-trip assertions, of which `toStrictEqual` distinguishes `-0` | E6: `-0` must be normalised in `parse`, or the assertion fails |
| `state-envelope-and-migrations.md` | C-5 / `meta` | **✅ closed**: `meta = {savedAt, gameBuild, tickHz, seed, affixAlgoVersion}` | X3 landed |
| `item-and-affix-model.md` | lines 93, 298 | `deriveAffixes` internally builds a one-shot seed PRNG, never reads `rngCursor` | R5: `makeRng` kept as a parallel soldier, not an old interface awaiting deletion |
| `item-and-affix-model.md` | line 147 | `affixSeed` must be uint32, and `makeRng` must accept `0xFFFFFFFF` as-is | F1a / R5: `makeRng`'s `seed \| 0` accepts any uint32, matching `hash32`'s uint32 domain |
| `item-and-affix-model.md` | line 481 | "`2 counter-rng` · hard (held by 9)" | Dependencies: bidirectional consistency confirmed |
| `art/art-bible.md` | §4.3 | "brightness is an ordering cue, not an identification cue"; colour only on border and glow | Visual/Audio: rarity must not rely on colour to carry information |
| `art/art-bible.md` | §2.3 state 2 | hit feedback uses lantern amber's two-frame hue shift, never a white flash | Visual/Audio: encounter presentation constraint |
| `game-concept.md` | Pillar 6 (line 209) | "waiting longer must be useless, otherwise the ceiling is a function of return frequency" | Player Fantasy: this system is that pillar's enforcer on the random dimension |
| `game-concept.md` | line 382 | "counter-based RNG cannot reproduce across tick rates" | E2: explicitly rejecting `tickHz` is that problem's answer |
| `game-concept.md` | line 368 | the offline function must be a pure function of `(savedState, elapsedSeconds, rngCursor)` | Overview item 2; E2 |

### Reverse preconditions: obligations this system imposes on system 20

| Obligation | Reason | Consequence if unmet |
|---|---|---|
| the export file must contain `seed` | E5's "enter a seed to reproduce" depends on it | this system works fine, but debuggability silently disappears |
| `meta` must contain `tickHz` | E2's replay check depends on it | a cross-frequency replay gives a "looks right" wrong result |
| `parse` must normalise `-0` to `0` | envelope C-5's `toStrictEqual` | the round-trip assertion fails, the save is judged corrupt |

### Version and status

| Item | Value |
|---|---|
| This system's GDD version | 1 (first draft, 2026-12-01) |
| `rng` slice version | 1 (the MVP has only 1, no migration) |
| Pending contract changes | X1, X2, X3 (Phase 5) |
| This document has not been independently reviewed | yes — per `.claude/docs/automation-modes.md`, a designer may not provide `/design-review` within their own session |

## Acceptance Criteria

Each item is independently verifiable by QA: given input, assert output. **No item requires "looks right".**

### Group A — Hash correctness (F1)

| # | Assertion | Verification |
|---|---|---|
| **AC1** | `hash32(7, 1, 42, 0) === 1002313092` | unit test, literal assertion |
| **AC2** | `hash32(7, 1, 42, 1) === 2346881634` | unit test |
| **AC3** | `hash32(7, 1, 42, 2) === 3617159194` | unit test |
| **AC4** | `hash32(0, 0, 0, 0) === 1106484830` | unit test; asserts seed 0 does not degenerate |
| **AC5** | `hash32(0xDEADBEEF, 1, 0xFFFFFFFF, 0) === 838040544` | unit test; asserts the uint32 upper bound |
| **AC6** | the same quadruple called twice returns `===` values | purity |
| **AC7** | for each of `seed`'s 32 single-bit positions (fixed 500 subjects per position), **each position's mean** lies in [15.7, 16.3], and no single position is below 14.5 | statistical test. **The old tolerance [15,17] was too loose: with one nominal bit dead the mean is 15.485, which still passes** (corrected 2026-12-30, QA review). F1's "15.81" and F6's "15.98/16.01" are different samplings, not a contradiction |
| **AC8** | fixed `(seed=7, domain=1, subject=42)`, `index` **0…299999 enumerated one by one**, 300000 outputs **with no repeats** | bijectivity. Over 2³², 300k draws predict ~10.5 birthday collisions, so "0" is a real result, not a tautology |
| **AC9** | `hash32(-1, 0, 0, 0)` throws `RangeError('rng-input-not-uint32')` | F1a; **must not** silently treat as `0xFFFFFFFF` |
| **AC10** | `hash32(4294967296, 0, 0, 0)` throws `RangeError('rng-input-not-uint32')` | F1a; `2^32` out of range |
| **AC11** | `hash32(1.5, 0, 0, 0)` throws `RangeError('rng-input-not-uint32')` | F1a |
| **AC12** | any one of the four inputs being `NaN` or `Infinity` throws `RangeError` | F1a |

### Group B — Output views (F2)

| # | Assertion | Verification |
|---|---|---|
| **AC13** | `nextFloat({seed:7,domain:1,subject:42,index:0}) === 0.23336920235306025` | literal assertion |
| **AC14** | for `index = 0…99999` (**enumeration written down**, `seed=7,domain=1,subject=42`), `nextFloat` is always ⊆ [0, 1) and **none === 1** | half-open interval. **The old draft did not state the enumeration**, so a tester could not reproduce the same sample set (corrected 2026-12-30, QA review) |
| **AC15** | when `nextUint32 === 0xFFFFFFFF`, `nextFloat === 0.9999999997671694` | upper bound |
| **AC16** | for `index = 0…99999` (same enumeration), `nextFloat` is derived from `nextUint32` and `nextFloat * 2^32 === nextUint32` holds exactly | exact round-trip. **Enumeration written down**; and note it holds only because the denominator is a power of two, not as a general float property |

### Group C — Value operations (F3, F4)

| # | Assertion | Verification |
|---|---|---|
| **AC17** | `rangeDraw(1002313092, 1, 4) === 1` | literal |
| **AC18** | `rangeDraw(h, 5, 5) === 5` for any `h` | single-element interval |
| **AC19** | `rangeDraw(0, 0, 0xFFFFFFFF) === 0` | full domain (`span = 2³²`). **This is a different layer from Tuning Knobs' "safe range span 1…10⁵"**: that range is advice for downstream callers, while `rangeDraw` itself still returns by the formula at `span = 2³²` (`h mod 2³² = h`). The two do not contradict, but the old draft did not say so (noted 2026-12-30, QA review) |
| **AC19a** | `rangeDraw(3, -10, 10) === -7` | negative lower bound. F3's boundary table gives `−7`, but the old draft had no AC asserting it (added 2026-12-30, review R-2) |
| **AC20** | `rangeDraw(h, 10, 5)` throws `RangeError('range-empty')` | `lo > hi` |
| **AC21** | `weightedPick(1002313092, [1,4,3,1]) === 1` | literal; `W=9, r=3` |
| **AC22** | weights `[1,4,3,1]`, over `h = hash32(7, 1, i, 0)` (`i = 0…199999` **enumerated**), 200k samples, each index's share within **0.4** pp of `11.11/44.44/33.33/11.11` | distribution. **The old "200k samples" did not say where `h` came from, and 1.0 pp at n=200k is ~14σ, far too loose; 0.4 pp is ~5σ** (corrected 2026-12-30, QA review) |
| **AC23** | `weightedPick(h, [])` throws `RangeError('weights-empty')` | empty table |
| **AC24** | `weightedPick(h, [0,0])` throws `RangeError('weights-invalid')` — **not** `weights-empty` | all zero; F4a item 1's validation order |
| **AC25** | `weightedPick(h, [0,1])` throws `RangeError('weights-invalid')` | zero item rejected (F4a) |
| **AC26** | `weightedPick(h, [-4,10])` throws `RangeError('weights-invalid')` | negative weight; **must not** silently make index 0 unreachable |
| **AC27** | `weightedPick(h, [0.5,1.5])` throws `RangeError('weights-invalid')` | non-integer |
| **AC28** | `weightedPick(h, [2**31, 2**31])` throws `RangeError('weights-too-large')` | `W > 2^32−1` |
| **AC29** | `weightedPick(h, [1]) === 0` for both `h=0` and `h=0xFFFFFFFF` | single item |

### Group D — Event ordinals (F5, R2)

| # | Assertion | Verification |
|---|---|---|
| **AC30** | `allocEvent(0)` returns `{eventId: 0, nextCursor: 1}` | literal |
| **AC31** | `allocEvent(0xFFFFFFFE)` returns `{eventId: 0xFFFFFFFE, nextCursor: 0xFFFFFFFF}` | boundary |
| **AC32** | `allocEvent(0xFFFFFFFF)` throws `RangeError('rng-cursor-exhausted')`, **and no return value is produced** (pure function: a scalar argument cannot be mutated, so "does not modify cursor" is a tautology — assert "no `nextCursor` returned" instead) | boundary; no wraparound (corrected 2026-12-30, QA review: the old wording was a tautology) |
| **AC33** | loop 300 times taking `{eventId, nextCursor}` and **writing `nextCursor` back**; the 300 `eventId`s are strictly increasing with **no repeats** | never reused. **The write-back must be stated** — F5 is pure, so without it every call receives 0 (corrected 2026-12-30, QA review) |
| **AC34** | call `nextUint32` 100 times **without calling `allocEvent`**; then `allocEvent(cursor)` still returns the original `cursor` as `eventId` | R2: pure functions do not advance. **`nextUint32` never receives `cursor` (its inputs are `{seed,domain,subject,index}`)**, so the old "`rng.cursor` unchanged" could not be expressed (corrected 2026-12-30, QA review) |
| **AC35** | within one event, `index` taking 0…4 gives 5 distinct `nextUint32` values | R2 item 4. Likewise does not involve `cursor` |

### Group E — Order independence (R1, E1)

| # | Assertion | Verification |
|---|---|---|
| **AC36** | evaluating event sequences `[A, B, C]` and `[C, A, B]`, **each event gets the same uint32** | commutativity; `hash32` has no hidden state |
| **AC37** | if B is skipped and only `[A, C]` runs, A and C's values are **completely identical** to those in `[A, B, C]` | skipping one event does not affect the others |
| **AC38** | one event draws once more (`index` 0…2 instead of 0…1), the next event's `index` 0 value **is unchanged** | against E7's error model |

### Group F — Save round-trip (R2, E6, E8)

| # | Assertion | Verification |
|---|---|---|
| **AC39** | both `structuredClone({cursor: 12345})` and `JSON.parse(JSON.stringify(...))` give `{cursor: 12345}` | envelope C-5's first two |
| **AC40** | `parse({cursor: -0})` returns `{cursor: 0}` and `Object.is(result.cursor, -0) === false` | E6; envelope C-5's third |
| **AC41** | `parse({cursor: 1.5})` returns `slice-malformed` | E8 |
| **AC42** | `parse({cursor: NaN})`, `parse({cursor: Infinity})`, `parse({cursor: "5"})`, `parse({cursor: null})` all return `slice-malformed` | E8 adjacent inputs |
| **AC43** | `parse({cursor: 4294967296})` returns `slice-malformed` | E8 upper bound |
| **AC44** | both `parse({cursor: 0})` and `parse({cursor: 0xFFFFFFFF})` succeed | legal boundaries. **Note `0xFFFFFFFF` is a loadable-but-terminal save**: `parse` must accept it (it is legal state), but the next `allocEvent` throws `rng-cursor-exhausted` (E7). **The caller behaviour for this terminal state is unspecified** — system 20's job, see OQ6 (noted 2026-12-30, review R-4) |

### Group G — Deployment and replay (E2)

| # | Assertion | Verification |
|---|---|---|
| **AC45** | save `meta.tickHz = 60`, executor `tickHz = 1` → replay throws `RangeError('tick-hz-mismatch')` and reports `{stored: 60, current: 1}` | E2. **The old draft used `stored = 10`, which fails system 1's stage-1 validation** (`tickHz ∈ {1,30,60}`) and never reaches E2's comparison — see AC45a |
| **AC46** | save `meta.tickHz = 1`, executor `tickHz = 1` → replay succeeds | allow through when consistent. **Both values must be `1`, the value the MVP actually writes** (architecture ruling 2026-12-29, `state-envelope-and-migrations.md:87`) |
| **AC45a** | construct `meta = {..., tickHz: 10}` directly and hand it to `codec.encode` → returns `{ok:false, reason:'invalid-meta'}` (**not** E2's `tick-hz-mismatch`) | **separates the two errors**: `10` is invalid metadata at the envelope stage (`state-envelope-and-migrations.md:155`, `codec.ts:82`), not a replay-stage mismatch. The old AC45/AC46 used `10`, so E2 could never be tested (corrected 2026-12-30, review B-5) |
| **AC47** | the save lacks `meta.tickHz` → **envelope stage** rejects as `malformed-envelope` (not replay default-allow) | **absence must not default to lax** — but the rejection happens in the envelope, not E2 (also B-5) |
| **AC48** | the same save, two different processes (browser and Node) running the same event sequence → the `cursor` sequence and all uint32 values **byte-identical** | cross-environment consistency; `rules.ts`'s zero imports is the precondition |

### Group H — Contract and document consistency

| # | Assertion | Verification |
|---|---|---|
| **AC49** | `src/game/rng/`'s import statement count === 0 | zero-dependency; `grep -c '^import' src/game/rng/*.ts`. **The path is `rng/`, not `rules.ts`** — the latter is scaffolding whose contents move into `rng/` and are deleted when system 2 lands (`architecture.md:145`, review B-1) |
| **AC50** | in `src/game/rng/`'s code, `Math.random` and `Date.now` appear 0 times, **enforced by ESLint's `no-restricted-properties`** | determinism. **Category is lint, not unit** (corrected 2026-12-30, QA review): "strip comments" has no reproducible implementation (TS 7 has no JS API, and grep cannot see `//` inside string literals); `rules.ts` has exactly one `Math.random`, inside a JSDoc block, so a plain grep falsely fails |
| **AC51** | `resolveBoss.length === 2` | 〔BLOCKED: X1〕 not a current AC but an assertion after approval: `resolveBoss` is unimplemented and OQ1 still marks X1 unapproved (corrected 2026-12-30, QA review). System 15 already writes the 2-arg form (`boss-build-check.md:100`), so that "unapproved" is exactly B-6's contradiction |
| **AC52** | `makeRng` is importable from `src/game/rng/` (**not `rules.ts`**), and `makeRng(0xFFFFFFFF)()` **equals `0.8964226141106337` exactly** (not "∈ [0,1)" — that assertion passes even under a silent ToInt32 wrap). **Out-of-range seeds must be rejected**: `makeRng(-1)` and `makeRng(2**32)` throw `RangeError('rng-input-not-uint32')`; today's `rules.ts:30` writes `seed \| 0`, so `makeRng(-1) === makeRng(0xFFFFFFFF)` (corrected 2026-12-30, QA review) | R5; system 3 line 147 requires accepting any uint32 as-is |
| **AC53** | the code in `src/game/rng/` contains no `cursor` / `rngCursor` | R5 item 1: does not read or write the cursor (`rules.ts` measured 0) |
| **AC54** | `RNG_DOMAIN`'s values are `{0,1,2,3}`, contiguous and without repeats | R3. **An `as const` object form cannot fail a build** (the type does not check contiguity); to enforce at build time, declare it as a frozen `as const` tuple plus an `IndexOf` mapped type, where each literal is its position (OQ8, review R-6) |

### I group — input domain and bias (added 2026-12-30, review R-1/R-2/B-3)

| # | Assertion | Verification |
|---|---|---|
| **AC55** | `weightedPick(h, [2**31, 1])` (`W = 2³¹+1`) throws `RangeError('weights-too-large')` | **acceptance for the new 2³¹−1 bound**; the old bound admitted a 2× bias (F4a item 2). Also assert `weightedPick(h, [2**30, 2**30])` (`W = 2³¹`) **does not throw** |
| **AC56** | `hash32(7, 4, 0, 0)` (domain 4, outside the `RNG_DOMAIN` closed set) throws `RangeError('unknown-rng-domain')` | R3 item 2. **The old draft required it only in prose and F1a only checked `isUint32`, so domain 4 was silently accepted** (review R-1); `architecture.md:454` expects the throw |
| **AC57** | `rangeDraw(-1, 2, 6)` and `weightedPick(-1, [1,4,3,1])` both throw `RangeError('h-not-uint32')` | F3/F4 do not re-validate `h`, and JS's `-1 % 5 === -1`: the former would return `1`, below `lo`; the latter would silently return index 0 (review R-2) |

### Explicitly not accepted (recorded so as not to be mistaken for omissions)

| Not done | Reason |
|---|---|
| cryptographic strength | this is game drops, not key generation. `hash32` is statistically uniform, not preimage-resistant |
| cross-platform float consistency | `nextFloat` does only one division, IEEE-754 guarantees `/ 2^32` is exact; no accumulation |
| unpredictability (the player cannot guess the next drop) | **not required**. Single-player, and E5 explicitly makes "same seed, same history" observable and by design |
| eliminating the modulo bias | F3 explicitly accepts it, the reason quantified |

> **AC47 is the most important one.** An absent field defaulting to "allow" would nullify E2's whole design — and the failure is silent: the replay succeeds, and the result is a different history. This is isomorphic to `.claude/rules/skill-authoring.md` obligation 2, applied to game data.

## Open Questions

| # | Question | Who answers | When | Blocks what |
|---|---|---|---|---|
| **OQ1** | **Are the three contract changes X1/X2/X3 approved?** Especially X2, which needs the whole concept paragraph at line 380 rewritten (not just a phrase replaced — the same paragraph also writes the two-input hash `hash(baseSeed, cursor)`, incompatible with this system's four inputs) | user | Phase 5 | the concept doc and index currently **contradict** this document. AC51 cannot be verified |
| **OQ2** | ~~which layer stores `seed`~~ **✅ closed 2026-12-25 (N-2): `meta.seed`, owned by system 1's schema, produced by system 2, written by system 20.** | — | ✅ closed | F1's `seed` source; E5's reproducibility |
| **OQ3** | **How will the domain table be extended in future?** The current 4 domains cover the MVP's 6 downstream systems. When Alpha adds systems 27–32, is it more domain numbers (bumping the slice version), or "the caller supplies its own domain number but must register"? | user | Alpha design | not an MVP blocker |
| **OQ4** | **Does the server share the same `rules.ts` as the client?** The 2026-12-01 ruling is "design the server only", but it also approved "in dev state the browser is allowed to be the executor". That means **the same code runs in two places**, and AC48 asserts they are byte-identical. Does the server use Node or another runtime? | technical-director | `/create-architecture` | AC48's verification environment |
| **OQ5** | ~~What value is `tickHz`?~~ **✅ Closed 2026-12-29 (architecture ruling): `tickHz = 1`** — all rules are integer seconds, and the online loop and 18's segment driver share one frequency (`architecture.md:395`). `30`/`60` remain in the envelope's legal set only for future sub-second rules; the MVP never writes them. The old "candidates: 1, 10, 60" is void: **`10` is not in the envelope's legal set `{1,30,60}` at all**, which is why AC45/AC46 were unreachable (corrected 2026-12-30, review B-5) | — | ✅ Closed | — |
| **OQ6** | **What is the player experience of cursor exhaustion?** E7 says "system 20 gets a chance to say 'this world is too old'", but does not specify the copy or flow | user + writer | when system 20 is designed | not an MVP blocker (497 days @ 100 events/sec) |
| **OQ7** | **The chest count has no visual-bearing rule** (art-bible §2.3 has no corresponding state) | art-director | when system 11 is designed | system 11's Visual/Audio section |
| **OQ8** | **Should `RNG_DOMAIN` reject gaps?** R3 says "must be unique and contiguous from 0", but does not say whether a gap is a compile error or a runtime error. **The old text said "TypeScript cannot express the value range being exactly 0..N, only a unit test can" — that is inaccurate** (corrected 2026-12-30, review R-6): define the table as a **frozen `as const` tuple** and use an `IndexOf` mapped type for positions, so each literal *is* its tuple index and contiguity/uniqueness become structural. What TS cannot do is check a **hand-written object literal's** contiguity, not the thing itself. So the real question is "change the declaration form?", not "can it be checked at build time?" | gameplay-programmer | implementation | AC54's form |
| **OQ9** | **Is "reading the `seed` lets you derive subsequent drops" an acceptable trade-off?** CD-GDD-ALIGN judged CONCERNS (accepted): all three remedies are worse than the problem — ① salting/hiding the seed breaks E5's reproducibility, which C-3's acceptance depends on; ② the server not exposing the seed is a system 20 UI decision; ③ encrypted push is beyond the MVP and violates concept line 394's "single-player games do no anti-cheat". **Handling**: under server-authoritative deployment the player never has the seed anyway; the MVP's single-player dev state accepts this property | user | when system 20 is designed | does not block this system |

### Old problems closed by this design

| Old problem | How closed |
|---|---|
| "counter-based RNG cannot reproduce across tick rates" (concept line 382) | **not solved, explicitly rejected** (E2): if the frequency differs, refuse the replay, rather than giving a "looks right" result |
| "RNG must be serialisable" | R2: the only state is the single integer `cursor` |
| "call order not reproducible" (index line 37) | domain separation + event ordinals (R1/R2); AC36–AC38 verify |
| "`makeRng`'s closure cursor is unreachable" | R5: not made stateless, but explicitly a **parallel soldier**, used only for one-shot seed derivation; system 3's `deriveAffixes` needs a stream, not a point |
| "C-1 enforced by convention" | R6: `resolveBoss`'s signature has no rng (pending X1 approval) |

### This document's own status

| Item | Value |
|---|---|
| Eight-section completeness | 8/8 (+ Summary and 5 optional sections) |
| Independently reviewed | **no**. Per `.claude/docs/automation-modes.md` and design system §5c, a designer may not provide `/design-review` within their own session — the reviewer would inherit this session's design history and be unable to judge independently |
| Next step | Phase 5 (registry, systems-index status, `active.md`), then run `/design-review design/gdd/counter-rng.md` in a **fresh session** |
