# Offline Simulation

> **Status**: Designed (revised after review 2026-12-11)
> **Author**: parakeet + Claude Code (design-system; revised in `/design-review`)
> **Last Updated**: 2026-12-11
> **Last Verified**: 2026-12-11
> **Review**: `/design-review full` 2026-12-11 → **MAJOR REVISION NEEDED**; revised in place the same day (see changelog).
> **Implements Pillar**: Pillar 2 "the road walks itself" (primary) — it is the executor of the absence contract; Pillar 6 "you cannot grind your way to the answer" (it grants no strength and lets upstream caps fire); Pillar 5 (Boss checks are a gate, not a lottery) and Pillar 1 (nothing is lost, only pushed back).

## Summary

This system is the **absence segment driver**: given an integer number of absent seconds and a save, it calls the upstream pure functions in the fixed C-3 order and turns "the 8 hours you were away" into a flat result (`AbsenceOutcome`) to hand to system 21. It does not read the clock, roll randomness, write any save field, or make any judgment — that is the entire source of "8 offline hours" and "8 online hours" producing bit-identical results. It has **six stop reasons**: `stalled` / `check-budget` / `floor-cap` / `boss-lost` / `no-submitted-build` (upstream-decided), and `time-expired` (decided by its own clock). **Its most important property is a provable loop bound: at most 42,000 simulated seconds per run (11.67 h at `TIMEOUT_SEC = 60`; 51,000 at 120), independent of absence length** — a 168 h absence is dead time after 11.67 h, and a wrong implementation is 14× slower without any correctness test catching it.

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `combat-resolution` (6), `auto-explore-and-encounters` (10), `boss-build-check` (15), `run-progression-stall-and-band-gate` (16), `loot-and-auto-pickup` (9), `chest-system` (11), `bag-cap` (19), `essence-and-dismantle` (13), `xp-and-levels` (7), `failure-diagnosis` (17), `counter-rng` (2), `equipment-and-statblock` (8), `floor-and-boss-definitions` (4)

## Overview

This system is the **absence segment driver**. Given a span of elapsed integer seconds and a save, it calls the same batch of pure functions in a **fixed order**, turning "the 8 hours you were away" into "which floor you reached, how many times you lost, what you got", then hands the result to system 21.

It does four things:

1. **It owns the absence clock without reading the clock.** `simulate(state, elapsedSeconds, tuning)` receives an **integer number of seconds** and advances in ticks; it never reads `Date.now` (that is the boot path's job, system 20). This is the entire source of "8 offline hours" and "8 online hours" being the same result.
2. **It calls in the canonical C-3 order.** The index hard-codes the chain `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`. This system is the **only** place that drives them in this order; it **makes no judgment** — it does not judge the Boss, tally loss streaks, roll drops, or compute capacity.
3. **It stops in five places, and each stop can be stated.** System 16's `canWalk` says stop (`stalled` / `check-budget` / `floor-cap`), a lost battle says stop (`boss-lost`), **time running out** is stated by this system itself (`time-expired`, because 16 does not read the clock), and **no build ever submitted** says stop (`no-submitted-build`). **Five event classes, six stop reasons**, one `AbsenceOutcome`.
4. **One absence yields one `AbsenceOutcome`.** It carries the floor, room progress, stop reason, failed axis (system 17's full `DiagnosisScalar`; at most one loss per absence), the loss count, essence and bag deltas. **The panel wants scalars** (concept line 588), so it is a flat record, not a tree.

**What it does not do is equally important**: it writes no save field (system 16 is the sole writer of `progression`; systems 9/11/19/13/7 each write their own slice), does not judge, does not roll randomness, does not implement combat, and does not open the UI. **"A segment driver only drives"** — if this system implemented corrosion or a loss-streak counter itself, offline and online would give two different games, which is the problem the index's C-3 names first.

> **① Absence length does not decide loop length.** **Nominal 40 min/floor → 15 floors × 40 min = 10.0 h** (at the 2,400 s/floor used by the 8 h anchor) up to **worst case 60 s/encounter → 42,000 s = 11.67 h** (10 encounters all hitting the timeout, F4). A 168-hour absence **already stops at `floor-cap` after 11.67 hours**; the remaining 156 hours produce no tick. So the tick loop has a **provable upper bound** (at most 42,000, F4), independent of absence length. Absence length only decides **whether** the `time-expired` stop is reachable — it is a function of `min(absence time, remaining run time)`. **Nominal 10.0 h and worst 11.67 h do not conflict: the former is the 40 min/floor anchor, the latter is the bound F4 proves at `TIMEOUT_SEC = 60`** (`TIMEOUT_SEC` is a data file with safe range 20–120; at 120 the bound is 51,000 s = 14.17 h, and AC29 asserts the formula, not the constant).

> **② Three anchors recomputed in Python (2026-12-10).** 8 h ÷ 40 min = **exactly 12 floors**, one Boss check each at floor 5 and floor 10, stopping on floor 13 (`time-expired`); 12 h = an 18-floor budget but `FLOOR_COUNT = 15` caps first → **`floor-cap`**; **at worst-case 60 s/encounter (all hitting the timeout) 8 h advances only 10 floors → floor 11**. All three match system 16's absence table bit for bit.

> **③ Batch and per-call must give the same result, but only half of it is free.** 13's `overflowYield` and 16's `recordOfflineCheck` (the counter part) batch naturally (integer accumulator / clamp); **7's `grantXP` is unconditionally batchable for `gain ≥ 0`** — it is a monotone function of cumulative total XP, so adding a total and adding in pieces are equivalent on the same `T` (the old text's "batchable only from reachable states" was wrong, see F2's correction). But 9's `onCombatResult` is **not batchable and must not be** (it advances `cursor`). This equivalence is what this system must state explicitly, not assume.

> **④ Chest opening is not this system's (changed 2026-12-10).** During an absence it only accumulates `chests.queue` via 11's `accumulateChests` (X14); per-chest opening and the light-up sequence belong to **21**, because the art bible §2.3 state 5's carrying element is that order. The change is **RNG-neutral** (11's `eventId` is assigned at accumulation, `openChest` uses the pure `nextUint32`), so `AbsenceOutcome` needs no per-chest field.

## Player Fantasy

**Positioning `[B] indirect`**. `Category: Persistence` → **Foundation/Infrastructure** row: lead `systems-designer`, support `gameplay-programmer` (feasibility), `engine-programmer` (boot integration). The player never operates this system directly — but the player **reads its output every morning**, so its fantasy is **indirect and punctual**.

**One-line fantasy**: **"While I slept, the road did not stop."**

> **2026-12-11 review correction (the modal morning).** The old "player moment" was written as "reached floor 13, failed on output". **That morning cannot happen**: Boss floors are 5/10/15, so floor 13 is not a Boss floor; and an 8 h absence from floor 1 ends in `time-expired` with `failedAxes = null` (F1, AC9). **The real modal morning is decided by whether the build has already solved the current wall.** Both cases must be written.

**Player moment — two kinds, and the second is the norm**:

| Case | Panel says | Player feels |
|---|---|---|
| **The build solved the wall** (e.g. 8 h passes Boss 5 and Boss 10 → floor 13, `time-expired`) | "Reached floor 13", plus the axis of the one loss if there was one | The road really walked, and went further than I would have |
| **The build did not solve the wall** (the modal case) | "Reached floor 5, **failed on endurance**, stopped there" | The road brought me to the place I must judge myself — **this is exactly Pillar 2** |

**The second is Pillar 2's own wording**: *"The game advances while you are away, and stops only where you must be present."* One absence has **at most one loss** (16 R3: a failure ends the absence), so "stop" in most nights is "hit the wall, lose once, stop". Five such nights → `stalled`, the team **no longer advances automatically** until the player changes gear, submits manually, and wins once (16 R4 resets). **"It does not walk after five nights" is not a failure mode; it is Pillar 2 keeping its promise** — the probe stops the road to wait for the player's judgment instead of letting the team hit the wall forever.

**Why `indirect` and not `direct`**: the player does not understand what a "segment driver" is, nor should they. What they feel is not this system but **what would be lost if it were absent** — if offline did not run, "coming back" would be a timestamp; Pillar 2's whole contract would become a login reward.

**Three requirements this fantasy places on the design**:

| Requirement | Where it lands |
|---|---|
| Result must be **bit-identical to 8 online hours** | R1 / R2's purity and C-3 order; AC1–AC4 |
| Stop reason must be **statable** (one sentence per value, six values) | R7 / F3's `stopReason` composition |
| Absence must **not buy strength** | R8 (it only calls pure functions, grants nothing itself); Pillar 6's caps are upstream (4/9/16) |

**What this fantasy does not promise**:

1. **It does not promise "you get stronger offline".** It promises no strength at all — Pillar 6's words are *"grinding cannot reach the answer"*, and this system merely executes it: it calls 9's drops and 7's XP, whose caps are upstream. **A single 8 h absence usually yields 0 essence** (F5: only filtered-out items enter the 0.005/type channel, and it needs ~118 already in the accumulator), and the panel honestly shows "essence +0" — that is the mechanic answering truthfully, not a bug.
2. **It does not promise "it can always walk".** The moment `stalled` appears, `canWalk` is false and this system stops at once. Pillar 2 says "stop only where you must be present"; this system is the "stop" executor. **After 5 losses in a row, every morning is "stuck, zero progress" until you change the build.**
3. **It does not promise to finish the whole absence in one read.** Time used up in room k is room k, and the floor is not completed — because completing it would give the player 60 extra seconds.

> **An honest limitation.** This system is the **hardest-to-verify** piece in the whole design: no screen, no animation, and the player cannot see directly whether it is wrong. It can only be checked by **replay consistency** (AC1–AC4) and the **absence anchor table** (AC9–AC13). This is also why its verification cost is a tier above the others.

## Detailed Design

### Core Rules

**R1 — This system does not read the clock, roll randomness, or write save fields. It drives, it does not decide.**

```ts
simulate(state: GameState, elapsedSeconds: int, tuning: SimTuning)
  -> { state': GameState, outcome: AbsenceOutcome, diagnoses: Diagnosis[] }   # diagnoses length 0–1
```

- Clock: `elapsedSeconds` is an **integer number of seconds**, given by the caller (boot path / system 22 debug-time-skip). This system does not read `Date.now`.
- Randomness: everything goes through upstream `allocEvent` / `hash32`; this system does **not** call `Math.random`, nor maintain `cursor` itself — `cursor` rides on `state.rng.cursor`, advanced by system 2's `allocEvent`.
- Writes: this system returns `state'`, but **every field's writer is not it**. `progression` ← 16, `levels` ← 7, `bag` ← 19/9, `chests` ← 11, `essence` ← 13, `equip` ← 8. This system only **calls** their functions and passes the return values through. **For this to hold, upstream must each expose a writer that returns a new slice** (10's `advanceOneSecond`, 11's `accumulateChests`, 13's `applyOverflow`; X13/X14/X15).
- `tuning: SimTuning` is an **injected constant set** (`TIMEOUT_SEC` and friends), not hardcoded here (F4's parameterization, 2026-12-12).
- **`diagnoses` is a separate return value, not an `outcome` field** (2026-12-12): 22's debug tool needs full `Diagnosis`, while 21 reads only the scalar `outcome.failedAxes`. `outcome` stays flat.

> **This rule is C-3's literal writing.** The index: *"18 is a segment driver: advance the clock in integer-second ticks and call these same functions in this order. It must not own the streak, the push cap, or resolution."* If this system grew a `consecutiveBossLosses` of its own, online and offline would fork; if it implemented corrosion itself, C-3 would break here.

**R2 — The call order is written once and must not be reordered.**

```
Absence start:
  0. If elapsedSeconds > 0 → resetAbsence(progression) → progression' (16; E1)
Each advancement (inside the loop, advancing by whole second t, until R6 terminates):
  1. If second t crosses a chest boundary → accumulateChests for each newly-scheduled chest (11; see R2a and X14)
  2. advanceOneSecond(floorInput) (10, the **per-second primitive**; it contains resolveFloorCombat (6)
     and, on a Boss floor, resolveBoss (15)) → { floorInput', events[], elapsedSec, ... }
  2a. The primitive is called once per segment of seconds on a fixed floor;
      **calling stepFloor once per floor and pretending it was per-second is forbidden** (X13)
  3. Per encounter end → onCombatResult (9) → admit (19) → overflow → applyOverflow (13; X15)
  4. Per encounter end **and only when outcome ∈ {win, retreat}** → grantXP (7);
     gain = FloorResult.encounters[i].xpReward
  5. An `elapsedSec` advance **clears a non-Boss floor** (floorCleared ∧ NOT reachedBoss)
     → walkStep (16) → floor'
  6. Encounter ends and Boss loses → diagnose (17, input constructed by 10; X17)
  7. Boss passes/loses → recordOfflineCheck (16) → { progression', stopReason }
     → **set blockedThisAbsence (on a loss) and end the loop** (R6)
Loop terminated by R6 but elapsedSeconds still has a remainder:
  8. If elapsedSeconds > 0 (whatever the stop reason) → schedule the remaining
     still-unscheduled chests (≤ CHEST_CAP, see R2a's "tail" and E17)
```

**R2a — Chests are clock-driven and scheduled in time order; after hitting the wall, schedule a "tail", but never reorder the cursor.**

A chest's `eventId` **comes from the same `cursor`** (11 R8: one `allocEvent` per chest at birth). This means **chests and combat must interleave their cursor draws in time order**, else offline and online get two different random streams — exactly what C-3 exists to prevent. So chests **cannot** be "settled for the whole span at once outside the loop"; that would push all chest `eventId`s before or after combat and break parity.

The correct shape has two phases:

1. **While the team is walking (in-loop)**: each second, check whether it crosses a `2160` boundary; if so, call 11's `accumulateChests(chests, cursor, dueCount)` for the newly-scheduled chests (X14: 11's new sole writer). Use 11's `scheduledChests(elapsedSec, alreadyHeld)` to get the **cumulative number of chests due**, and write only the **increment** — **never** feed the cumulative seconds to an interface that would re-accumulate every tick (the old bug: t=2160→1, t=2161→2, t=4320→4). Maintain a `chestsScheduled` counter; increment = `chestsDue − chestsScheduled`.

   **The `elapsedSec` origin is the saved cumulative absence seconds, not this absence's local second** (R2a addendum, 2026-12-12). From a local `t`, two 4 h absences give `floor(14400/2160) × 2 = 12` chests while one 8 h gives 13 — **short returns are silently punished**, and `rng.cursor` differs from one 8 h (the other half of AC4's failure). The origin must come from the `session` slice (held by 20); 18 only reads it.

   **When a boundary falls inside an encounter (2026-12-12, X13).** An encounter ends on one `advanceOneSecond` returning with `ceil(tMs/1000)` seconds. If a `2160` boundary falls **inside** that span, the chest's `accumulateChests` must run **before that encounter's first `allocEvent`**. The online loop must follow the same rule (otherwise it decides the cursor order for 18). This is the one place R2a needs a *convention* rather than *the same function*, so it is written here rather than left to the implementation.
2. **After the team hits the wall and stops (the out-of-loop "tail")**: 11 R1 requires "the team is stuck before the Boss, the offline clock keeps running, chests keep accumulating". Here combat has stopped, so the remaining chests are all **after the last battle** in cursor order — consistent with the online path (online has no more battles either). So this span can **batch**-schedule: for the remaining span, call `accumulateChests` on `2160` boundaries until `CHEST_CAP`. Batch and per-second are equal here because **no battle inserts into the cursor order anymore**.

   **The tail runs unconditionally** (2026-12-12, E17): "terminated because `canWalk` is false" is only **one** of R2's reasons; `floor-cap`, `no-submitted-build` and `time-expired` all reach step 8. **As long as `elapsedSeconds > 0`, the tail runs**, whatever the stop reason — otherwise a cleared 168 h absence would neither walk nor bank chests, violating 11's "nothing lost, nothing stolen".

**F4 still holds**: the walking span ≤ 42,000 simulated seconds (at most 450 primitive calls); the tail schedules at most 30 chests (`CHEST_CAP`), needing no per-second idle. **The chest total is bounded only by `IDLE_GAIN_CAP_SEC` (6 h, D-3) and `CHEST_CAP = 30`, independent of `floor`.** 6 h ÷ 2160 s = **10 chests**, so after D-3 chests can never reach the 30 cap (30 needs 18 h).

**Why the order must be written**: because `allocEvent` advances `cursor` by **call order**, and `cursor` is a save field. **Two orders = two random streams = two saves.** The index C-3's **literal** chain is `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` (cross-system, at "one floor" granularity). This GDD adds **17** (after 15's loss, before 16's accounting) and **7** (after each encounter); 11 stays at position 4 on the chain (interleaved with combat in time order), just adding a "tail" after the wall (R2a). **17 and 7's positions are written by this system** (see X1); they are not in the index.

> **15 is called by 10 inside `advanceOneSecond` (user ruling 2026-12-11 Q3; changed to a per-second primitive on 2026-12-12, X13).** 18 **does not assemble `SubmittedBuild` itself** — it takes the `BossDiagnosisInput` (containing `BossOutcome`) from 10, feeds it to 17, and feeds `blocked` to 16 (X17). The old R2 step 5 ("18 calls `resolveBoss`") conflicted with 10's state table (`auto-explore-and-encounters.md:149`), and 18 only holds `submittedBuild.block`, not points/stance/bossDef, **so it cannot construct the full input at all**. 10 now owns this call **and hands back the three pieces 17 needs**.

**R3 — The clock advances in whole-second ticks, one tick per second.**

```
for t = 1 .. elapsedSeconds:         # but see R6's early termination
    state', done = stepOneSecond(state', t)   # advance 1 whole second
    if done: break
    elapsedUsed = t
```

**One room = 110 ticks, one encounter = `ceil(tMs/1000)` ticks — but the resolver is not per-second.** This is the core of the 2026-12-12 correction: system 10's `stepFloor` resolves a whole room (encounter included) and **has no per-second entry point**. If 18 called `stepFloor` once per tick, it would either call it 110 times per room (undefined in 10) or the per-second loop would be fictitious — and **a chest's `2160` boundary would fall between the multiple `allocEvent` calls inside one encounter, leaving the cursor order undefined**, exactly what R2a claims can never happen.

The correct shape is **segmented**:

```
primitive = 10's advanceOneSecond(floorInput) -> { floorInput', events[], elapsedSec, blocked, bossDiagnosisInput }
```

- A room's 110 s = 110 `advanceOneSecond` calls, each advancing 1 s of walking state;
- An encounter ends on **one** `advanceOneSecond` returning `events[]` and `elapsedSec = ceil(tMs/1000)` (resolution is a binary search per 6 F3, not a millisecond step);
- **The per-second chest-boundary check still happens**, but only **between resolved spans**. **When a boundary falls inside an encounter**: schedule it before that encounter's first `allocEvent` (see R2a's tail rule and the in-loop rule added there), **not after**.

> **This moves F4 from "iteration count" to "simulated seconds".** 42,000 proves the **clock** bound, not the number of `advanceOneSecond` calls; the real call count is ≤ 30 per floor (20 rooms + 10 encounters) × 15 floors = **450**. F4's body is rewritten accordingly.

**The idle cost is tiny**: each tick is one state advance, and 42,000 pure-integer operations ≈ 7.6 ms on desktop (**that number has no harness; marked unverified, see OQ4**). **The only thing that must be avoided is "deep-cloning the whole `GameState` every tick"** — that turns 7.6 ms into seconds (see §Visual/Audio Requirements and OQ4's arithmetic correction). The GDD requires "pure", but **pure ≠ `structuredClone` every tick**: the implementation must hold **one local mutable draft** and produce a new `state'` only when `simulate` returns.

**Why not jump floor by floor** (user ruling 2026-12-10): chests accumulate on whole seconds at `CHEST_INTERVAL_S = 2160`; a jump-style advance would require reconciling "the floor ended at second N, and second N crossed a chest boundary" across floors, and one missed seam loses a chest. The cost of per-second is loop count, and F4 proves it is **bounded**.

> **`t` is counted from 1, not 0.** `elapsedSeconds = 0` (reopening the game within the same second) must produce **zero** advancement and an `AbsenceOutcome` identical to an empty header (E1). Starting from 0 would make "the second boot" run an extra tick.

**R4 — This system does not own `roomsDone`'s persistence.**

`advanceOneSecond`'s `roomsDone` lives in **this absence's memory**, discarded when the absence ends. Loading restarts from `floor` (system 10's E8 and OQ5: the floor is the minimum save granularity).

**This affects one thing**: `AbsenceOutcome.roomsDone` is **not a save field**; it is a **one-shot reading** for 21 (user ruling 2026-12-10: report room progress when time runs out mid-floor). Taken out, it does not come back.

**R5 — The Boss check uses `submittedBuild`, and never-submitted is not a loss.**

```
if reachedBossFloor ∧ state.equip.submittedBuild === null:
    stopReason = 'no-submitted-build'; END absence    # not boss-lost, no streak count
```

> **"Reached a Boss floor" is required** (2026-12-12 fix; the pseudocode previously omitted it). Without it, **every save that never submitted a build stops on tick 1 at floor 1**, silently voiding 8 hours — and 21 would print "stopped before the Boss" while the player is standing on floor 1. F3 and R6's table always had this guard; the old pseudocode disagreed with them. AC14/AC30b are rewritten accordingly.

System 8's E3 and system 15's E5 both specify this: `resolveBoss` is **not called**. This system must implement it as **a distinct stop**, not treat `null` as an all-zero build.

> **This is every new save's necessary path.** A new player may reach floor 5 without ever submitting. If this system treated it as a `boss-lost`, a new save would mysteriously "lose once" before the first Boss — **that is not a judgment, it is a puzzle** (system 8 E3's words).

**R6 — The loop terminates early in the following cases; all termination conditions are upstream fields, this system adds only `time-expired`.**

```
Continue ⟺  canWalk(progression) ∧ elapsedSeconds not used up ∧ NOT progression.cleared
           ∧ NOT blockedThisAbsence
```

> **`blockedThisAbsence` is the fourth conjunct added on 2026-12-12.** Without it, a Boss loss with `losses < STALL_THRESHOLD` leaves the first three conjuncts true, so the loop re-enters the Boss floor and judges another loss — **directly violating R6's own "at most one loss per absence", E12, and 16 R3**. It is this system's own loop bookkeeping (never saved); set on a loss, then break.

| Termination | Who says | `stopReason` |
|---|---|---|
| `canWalk` false | 16 (`stalled` / `check-budget` / `floor-cap`) → 16's `stopReason(progression)` | the derived value |
| Boss loses | `blocked=true` in 10's `elapsedSec` return (containing 15's `BossOutcome.passed=false`) → 16's R3 | `boss-lost` (or `stalled`, if this loss hits the threshold) |
| Time used up | **this system** | `time-expired` |
| Never submitted a build | `equip.submittedBuild === null` **∧ reached a Boss floor** (8/10) → this system | `no-submitted-build` |

**`elapsedSeconds` cannot be fully consumed.** See F4: a full run is nominal **10.0 h**, worst **11.67 h**, and a 168 h absence hits `floor-cap` before then. So "time used up" happens only when the absence is **shorter** than the remaining progress (8 h → floor 13).

> **At most one loss per absence (user ruling 2026-12-11, Q1; aligned to 16 R3).** 16's R3 rules that "a failed Boss check **ends** this absence", so 18 **need not** and **must not** produce multiple losses per absence. `diagnose` (17) is therefore called **at most once per absence** (E12 and R11 are rewritten accordingly). The concept's "N = 2–3 checks per absence" refers to the **consecutive-pass** check budget (16's `checksThisAbsence`), a different axis from "how many losses" — this system's `loop` is honest only about the failure axis.



**R7 — `AbsenceOutcome` is one flat record, not a collection.**

```ts
interface AbsenceOutcome {
  floorsAdvanced: int;          # floors advanced this absence
  floor: int;                   # floor at the end
  roomsDone: int;               # rooms at the end (0–20); 0 or 20 when not time-expired
  stopReason: 'boss-lost' | 'check-budget' | 'floor-cap' | 'stalled'
            | 'time-expired' | 'no-submitted-build';
  failedAxes: DiagnosisScalar | null;   # 17's scalar (axes/axis/gap/unit); source rule in R7a
  lossesAtStop: int;            # consecutiveBossLosses at the end (0–5); 21 reads it for "attempt N/5"
  essenceGained: int;           # 13's cumulative output
  bagDelta: int;                # 19's admitted cumulative (combat drops only, not chests)
  overflowCount: int;           # 19's overflowed cumulative (combat drops only, not chests)
  elapsedUsed: int;             # simulated seconds actually used (≤ input; the input is already clamped by 20's IDLE_GAIN_CAP_SEC to ≤ 21600)
}
```

**It is a set of scalars, not per-floor records.** Concept line 588 and index line 147: the panel must give "essence, floors, failed axis". **No per-floor list** — that belongs to the debug tool (system 22), not the player panel.

> **`failedAxes` is 17's `DiagnosisScalar` itself, not a trimmed copy** (2026-12-12 fix). The old text wrote `{axes, gap} | null`, **dropping `axis` and `unit`** — yet 17 F4 states that a consumed gap must carry its `unit`, and `gap` is ms on the `ttk` leg and milli‰/s on the `heal` leg; without a unit the number cannot be printed. 21's `present()` therefore **no longer takes a third argument**; it reads `outcome.failedAxes` (X16 backfills 21 R1).
>
> **`lossesAtStop` is a 2026-12-12 addition.** Without it, the `boss-lost` panel for mornings 1–4 is identical and morning 5 suddenly says "stuck" — the player cannot see the 5-loss countdown. It only **reads** `progression.consecutiveBossLosses`, never writes.
>
> **`failedAxes` is this absence's one loss (at most one, see R6).** `diagnose` is called once on a loss (keeping parity with online), and one absence has at most one loss (16 R3). **If 16 someday allows consecutive offline losses (Alpha 100-floor), expand here to "the last one".**

**R7a — `failedAxes` source: this absence first, else read 16's persisted summary.**

```
if this absence had a loss:      failedAxes = the DiagnosisScalar of that loss
else if stopReason = 'stalled':  failedAxes = progression.lastFailureAxes   # 16 persistence (X9)
else:                            failedAxes = null
```

**Why this rule** (user ruling 2026-12-10, option "16 persists the last axis"): after 5 losses in a row, the next absence is `stalled` on the first tick with **zero losses this absence** — if only this absence were read, the player would see "stuck" with no reason. But Pillar 2's stop reason must be statable (E12 / OQ3).

**Obligation on system 16 (**not landed**, see X9)**: the `progression` slice must add `lastFailureAxes: DiagnosisScalar | null` (**2026-12-12: changed from `Leg[]` to a full scalar** — storing only `Leg[]` lets morning 6 name the axis but not the gap, so "stuck, by how much" cannot be said), written on `recordOfflineCheck(passed=false)` and cleared on `passed=true`. This is a **save-field addition** and must go through system 1's migration chain. **This system only reads, never writes** — 16 is the sole writer of `progression` (C-4).

**R8 — This system produces no strength. It only passes through upstream output.**

It has **no** faucet of its own: no drops (9), no XP (7), **no chest opening** (11 only accumulates, opening belongs to 21, see R9), no essence writing (13). **Pillar 6's caps are upstream** (`lootBand`, `levelCap`, system 16's stops); this system is just that road.

**R9 — During an absence it only accumulates chests, scheduled in time order, with a tail after the wall; opening belongs to 21.**

During an absence it **only accumulates** `chests.queue`. Accumulation is **on whole-second boundaries, in time order**, interleaved with combat (11 R8: one `allocEvent` per chest at birth, from the same `cursor`), so chests cannot be settled apart from the loop (that would change the cursor order and break parity, see R2a). After hitting the wall, the rest is batch-scheduled in a **tail** (no combat inserts into the cursor order there, so batch = per-second). **The chest total is bounded only by `IDLE_GAIN_CAP_SEC` (6 h, D-3) and `CHEST_CAP = 30`, independent of `floor`.** 6 h ÷ 2160 s = **10 chests**, so after D-3 chests can never reach the 30 cap (30 needs 18 h). **This system does not open chests** (user ruling 2026-12-10, changed from "auto-open at end").

**Why the change**: the art bible §2.3 state 5 (return/open settlement) carries its meaning via the **per-chest light-up order** — "the queue lights pool by pool, left to right, rarest last". If this system opened all chests at the absence's end, that sequence would be gone before the panel appears, leaving `AbsenceOutcome` with only two aggregates (`bagDelta` / `overflowCount`), and **the player would never see it**. The concept line 69 presupposes opening as a **visible sequence** ("in exchange for a longer opening sequence on return").

**The change is RNG-neutral**: system 11's R8 specifies `eventId` is assigned at **accumulation**, and `openChest` uses `nextUint32` (a pure function that does not advance `cursor`). So "who opens, when" changes no random value, only **when it is shown**. Hence 18's `AbsenceOutcome` needs no per-chest field; 21 reads `chests.queue` directly and calls `openChest` per chest.

**Why still not open mid-accumulation**: that would interleave opening `eventId`s with accumulation `eventId`s into one random stream (the reverse of 11 R8). Not open during accumulation, not open at the end — **only 21 opens**, once, after the panel closes.

**R10 — Pure function: same `(state, elapsedSeconds)` always gives the same `(state', outcome)`.**

No cache, no module-level mutable state, no `Date.now`, no `Math.random`. This is the premise for replay, and the content of AC1–AC4.

> **The shape of "pure" is written down: one local mutable draft, producing a single new `state'` on return.** R10's "pure" is **observable behavior** (same input, same output), not "deep-clone the whole `GameState` every tick". If the implementation literally `structuredClone`s every tick, 42,000 × ~0.24 ms ≈ **10 s**, far over AC30; holding a draft and materializing a new object once on return is **~7.6 ms** (performance-analyst measured 2026-12-11). **This constraint must go into `create-control-manifest` (18's never-do: do not clone state every tick).**

**R11 — This system holds no history; at most one loss per absence, so `diagnose` is called at most once.**

Within one absence `resolveBoss` loses at most once (16 R3), so `diagnose` is called at most once, and its scalar goes straight into `failedAxes` (R7a). **If Alpha's 100 floors let one absence lose multiple times, this rule expands to "call each time, outcome carries the last", keeping the online call count consistent** — this is the only behavior between this GDD and 16 that changes with floor count.

**R12 — This system does not advance what the "online" path does.**

While the player watches the team walk online, this system **is not called** — the online loop calls the same batch itself. This system handles **absences** only. This determines its test shape: it must run a full absence in **an environment with no DOM and no tick rate**.

**R13 — `BuildError` is thrown before the absence loop and caught by the startup path (C-9).**

`resolveBoss` is called inside system 10's `advanceOneSecond`; a self-inconsistent build (missing or out-of-range `block.flat`) makes it throw `BuildError`. This system **validates the build before entering the absence loop and throws immediately if invalid**, so it never lands inside the loop. This is the same category as this system's handling of a corrupt save (E-series: invalid input, not an absence outcome), therefore **no seventh `stopReason` is introduced** and 21's six-value closed set is unchanged.

```
simulate(state, elapsedSeconds, tuning):
    validate submittedBuild.block       # C-9: throw BuildError before the loop if invalid
    ... absence loop ...
```

- The catcher is **`src/main.ts`'s startup path** (the caller at step 3 of 20's R13); it catches `BuildError`, does not run offline, and hands the message to 25 to show "the build in your save is self-contradictory, please resubmit". The online submit path is caught by the same `main.ts` submit handler.
- 16 and 21 do **not** catch it.
- 22's `skipAbsence` calls `simulate`, so it also throws; its existing `refused` mechanism does **not** cover this (`refused` is self-check and save failure), so 22's caller is likewise `main.ts`.

> **C-9: before this, the exception had no catcher anywhere** — 15 throws it, 18's return type has no error branch, 20's boot contract had no error handling, 22's `SkipResult` has no error field — so a save with an out-of-range `block.flat` would escape the whole offline path with no `AbsenceOutcome`.


### States and Transitions

**This system has no persistent state.** The only "state" is a tick cursor and accumulators within one call.

| From | Event | To | Side effect |
|---|---|---|---|
| `elapsedUsed = 0` | `resetAbsence(progression) → progression'` (**must be called first, and only if `elapsedSeconds > 0`**) | `checksThisAbsence = 0` | System 16 AC31: missing it makes the second absence immediately `check-budget` |
| per-second advance | `advanceOneSecond(floorInput)` | clock +1 s (or one encounter's `ceil(tMs/1000)`) | 10 resolves; **does not write `floor`** |
| an encounter ends | 9 → 19 → 13 → 7 | `roomsDone` unchanged; `cursor` advances | 6's `resolveFloorCombat` result returned through 10 |
| an advance clears a **non-Boss** floor | `walkStep(progression) → progression'` (16 guards `!isBossFloor`) | `floor + 1` | **only this path advances a non-Boss floor** (R2 step 5) |
| all rooms done and a Boss | `advanceOneSecond` internally calls `resolveBoss` | `blocked` → **set `blockedThisAbsence` and stop** | 15's `BossOutcome` carried back via `bossDiagnosisInput` → 17 → 16 |
| Boss passes | `recordOfflineCheck(true)` | `floor + 1` (Boss floor) | **16 advances `floor`; 18 no longer calls `walkStep`** (double-advance fix) |
| `canWalk(progression) == false` | — | **stop** | `stalled` / `check-budget` / `floor-cap` (16's `stopReason`) |
| time used up | — | **stop** | `time-expired` (composed by this system) |
| all floors done (`cleared`) | — | **stop** | `floor-cap` |

**Invariants**: `elapsedUsed ≤ elapsedSeconds`; `floorsAdvanced ≥ 0`; `stopReason ∈` six values; `roomsDone ∈ [0, 20]`; **after any tick `state'.rng.cursor` only increases**; **`resolveBoss` loses at most once per absence** (`blockedThisAbsence`); **`floor` is written by exactly one path per advance** (non-Boss `walkStep`, Boss `recordOfflineCheck` — mutually exclusive).

### Interactions with Other Systems

**Upstream (13, all have GDDs)**: see §Dependencies' five-part table. Here we only write **how this system uses them**:

| System | What this system calls it for | Where |
|---|---|---|
| **10** | `advanceOneSecond(FloorInput)` (**per-second primitive**, internally calls 6/15; returns `{floorInput', events[], elapsedSec, blocked, bossDiagnosisInput}`) | each advance |
| 6 | (via 10 internally) `resolveFloorCombat` | each encounter |
| 9 | `onCombatResult(seed, outcome, floorIndex, lootBand, cursor, filter)` | each encounter end |
| 19 | `admit(bag, item)` | each drop |
| **13** | `applyOverflow(essence, n, provenance) -> essence'` (**hand `n` with `provenance`, chain `remainder`; X15: 13's sole writer**) | each overflow / each filtered batch |
| **7** | `grantXP(level, xp, unspentPoints, levelCap, gain)` (**only when `outcome ∈ {win, retreat}`**; `gain` from 10's `elapsedSec`) | each encounter end |
| **15** | `resolveBoss(build, bossDef)` (**called inside 10's `advanceOneSecond`; 18 only consumes `bossDiagnosisInput`**) | Boss floor, rooms done |
| **17** | `diagnose(input)` (`input` = 10's `BossDiagnosisInput`; X17) | this absence's one loss |
| 16 | `resetAbsence` / `canWalk` / `walkStep` / `recordOfflineCheck` | absence start, each advance, this loss/pass |
| **11** | `scheduledChests(elapsedSec, alreadyHeld)` (cumulative count) + `accumulateChests(chests, cursor, dueCount)` (**sole writer; X14**) | each tick / tail |
| 2 | (via 9/10/11) `allocEvent` / `hash32` | each draw |
| 8 | `submittedBuild` (read-only) | Boss floor |

**Downstream (3, all undesigned/to-review)**:

| System | Reads what |
|---|---|
| **21** return-summary-panel | the whole `AbsenceOutcome` (scalars); **and opens chests per chest from `chests.queue`, playing the light-up sequence** (after R9) |
| **22** debug-time-skip | calls `simulate()` and shows `diagnoses[]` (0–1) |
| **32** fastify-backend | recomputes the absence server-side (concept line 393: cross-device correctness needs server recompute) |

**Caller (not a dependency, but it decides 18's input)**: **20** save-persistence — it clamps `elapsedFor18 = min(absent, IDLE_GAIN_CAP_SEC)`, calls `simulate` only when `absent > ABSENCE_THRESHOLD_SEC`, and supplies the `session` cumulative absence seconds as R2a's `elapsedSec` origin (X18). 18 does **not** depend on 20 (the index forbids 20 ← 18); it only declares these three input contracts.

**What this system requires of upstream**:

| Obligation | If unmet |
|---|---|
| 16: `resetAbsence(progression) -> progression'` exists; **not called when `elapsedSeconds = 0`**; `recordOfflineCheck` called per event (counters batchable, `floor`/`cleared` not) | the second absence is immediately `check-budget` (16 AC31 / E1) |
| 16: `canWalk` returns `false` for `floor > 15`; `stopReason(progression)` returns `'none'` on a corrupt save | 18 must map `'none'` to a named stop or pre-validate (E10 / AC33) |
| 16: add `progression.lastFailureAxes`, write on `passed=false`, clear on `true` (X9) | on the 6th night with zero losses `failedAxes` is empty |
| 10: `stepFloor` accepts `roomsDone` and resumes, **and on a Boss floor calls 15 internally, carrying `BossOutcome` back in `FloorResult`** | 8 h absence stops in the 3rd room; Boss cannot be judged (Q3) |
| 9: `allocEvent` advances `cursor` internally; callers do not hand-write `cursor + n` | two random streams, C-3 breaks |
| 9: no drops for `permastunned`; `filteredOut` returned to caller faithfully | this system cannot backfill; the `filteredOut` channel is lost (E5 / F5) |
| 11: `eventId` assigned at **accumulation**, not opening; **`accumulateChests` is the sole writer**, writing only the increment in time order (X14) | opening order affects output (R9); per-second re-accumulation (R2a) |
| 11: **Boss chest `pending` must support accumulation across multiple Boss passes** (a queue, not one slot) | two Boss passes overwrite the first (X11) |
| 2: `allocEvent` named-refuses at `0xFFFFFFFF` without advancing | wraparound → world random stream resets (E8) |
| 8: `resolveBoss` not called when `submittedBuild = null` | a new save is recorded as a false loss (E4) |
| 15: `resolveBoss` exactly two params, no rng | the wall is tied to randomness, Pillar 5 untestable |
| 7: `grantXP` unconditionally batchable for `gain ≥ 0` (F2 correction); **18 calls it only on `win`/`retreat`** | batch and per-call give different levels; granting on `timeout` opens a floor-farming exploit |
| 19: `admit` stamps absence-admitted items `carriedOver` (see X10) | one 8 h absence gives ~60 essence free (a Pillar 6 hole) |
| 11: `Chest` records `createdAtSession`; absence-born chests price as `carriedOver` (X19) | 30 chests give ~45 essence/18.5 h free after clearing (Pillar 6) |
| 10: **`advanceOneSecond`** per-second primitive (X13) | the per-second loop is not composable; chest boundaries inside encounters undefined |
| 10: returns `encounters[i].xpReward` and `bossDiagnosisInput` (X17) | 18 cannot build the diagnosis input or the `grantXP` `gain` |
| 11: **`accumulateChests`** as the sole chest writer (X14) | AC36 forbids 18 writing `chests.`; nobody can accumulate |
| 13: **`applyOverflow`** as the sole essence writer (X15) | 18 must write a field it may not |
| 6: `TIMEOUT_SEC` is **injected**; `permastunned` is also `timeoutMs` | F4's formula takes the wrong bound; F1's lower bound shifts (E5) |

**What this system promises upstream (reverse obligations)**:

| System | Promise |
|---|---|
| **9 / 11 / 13** | call them only in C-3 order, no reordering, no batching, no skipping (11 interleaved in time order / tail) |
| **16** | call `resetAbsence` once at absence start; not when `elapsedSeconds = 0` (E1) |
| **17** | at most one loss per absence → at most one `diagnose` call, matching the online count (R11) |
| **8** | read-only on `submittedBuild`, never write |
| **all** | write no save field (R1); pure function (R10); **do not clone `GameState` every tick** |

### Known Upstream Defects (this system cannot fix, only record)

| ID | Defect | Affects this system? |
|---|---|---|
| System 8's **X2** | The envelope C-4 says `submittedBuild` is jointly decided by 8/12/14, but 8 stores only the equipment part | No — Boss assembly belongs to 10, 18 only consumes the result |
| System 16 line 45 | `N = 3` never fires in the MVP's 15 floors (OQ1) | Yes — E12's "loss across absences" is thus only verifiable under `N=2` |
| System 6's `COMPANION_DAMAGE` placeholder | 6's GDD says 3, system 14's real value is 10, invalidating 6's AC24/AC25 ( **no `X5` label; the old text mis-cited it**) | **Yes** — F1's `battle.tMs` all comes from 6; if the baseline changes, the 8 h anchor shifts |
| System 11's **single-slot Boss chest** (found this session, X11) | An 8 h absence passes two Bosses (5 and 10), but `pending` has one slot | **Yes** — the second Boss chest overwrites the first; its `eventId` is assigned and never consumed |
| System 19's **absence provenance** (found this session, X10) | If absence-admitted items are stamped `thisSession`, dismantling gives 1.0/type, ~60 essence free per absence | **Yes** — one of two Pillar 6 holes on the offline path |
| System 11/19's **chest provenance** (2026-12-12, X19) | Chests opened by 21 in the current session are stamped `thisSession`; after clearing, 30 chests ≈ 45 essence/18.5 h, recurring | **Yes** — the larger hole; X10's "only hole" claim is false |
| System 10's **no per-second primitive** (2026-12-12, X13) | `stepFloor` resolves a whole room; the per-second loop cannot be composed with it, and a chest boundary inside an encounter leaves cursor order undefined | **Yes** — blocks R3's implementation |
| System 11's **no chest writer** (2026-12-12, X14) | Only `scheduledChests` exists; nothing appends to `chests.queue`, assigns `eventId` or draws `tier`, and AC36 forbids 18 writing `chests.` | **Yes** — chest accumulation has no assignable writer |
| System 13's **no essence writer** (2026-12-12, X15) | Only the pure `overflowYield(acc, n)` exists; 18 is forbidden to write `essence.` | **Yes** — 18 would have to write a field it may not |
| System 6's **`TIMEOUT_SEC` is a data file** (2026-12-12) | Safe range 20–120, so F4's 42,000 is only the value at 60; at 120 the bound is 51,000 | **Yes** — AC29 must assert the formula, not the constant |

## Formulas

**All literals recomputed in Python (2026-12-10).** This system has only five formulas, two **bound proofs** (F1, F4) and three **aggregation rules** (F2, F3, F5).

### F1 — A floor's duration and where an absence lands

```
floorTimeSec(floor) = ROOM_COUNT × ROOM_S + Σ_{i=1..ENCOUNTER_COUNT} ceil(battles[i].tMs / 1000)
roomTimeSec(k)      = k × ROOM_S + Σ_{encounters in rooms 2..k−1} ceil(battles[i].tMs / 1000)
floorsReached       = max n such that Σ_{j=floor..floor+n−1} floorTimeSec(j) ≤ elapsedSeconds
remainingSec        = elapsedSeconds − Σ consumed
roomsDoneAtExpiry   = max k ∈ [0, ROOM_COUNT] such that roomTimeSec(k) ≤ remainingSec
```

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `ROOM_COUNT` | int | 20 | system 10 | rooms per floor |
| `ROOM_S` | int | 110 | system 10 | walk seconds per room |
| `ENCOUNTER_COUNT` | int | 10 | system 10 | encounters per floor; **at rooms 2/4/…/20** (10 line 69) |
| `battles[i].tMs` | int | 0 – 60,000 | system 6 | i-th encounter duration; upper bound `TIMEOUT_SEC × 1000` |
| `elapsedSeconds` | int | 0 – 21600 | caller | whole absence seconds, **already clamped to `IDLE_GAIN_CAP_SEC` by the caller** (E13 / 20's R5); a value above 21600 can only come from a call bypassing 20, and this system still terminates safely within F4's bound |
| `floorTimeSec` | int | **2,210 – 2,800** | calculated | one floor's duration |
| `roomTimeSec` | int | 0 – 2,740 | calculated | cumulative seconds to **reach `roomsDone = k`** (including encounters in rooms 2…k−1) |
| `roomsDoneAtExpiry` | int | 0 – 20 | calculated | room progress when time runs out |

> **`roomTimeSec` counts encounters per system 10's state table.** 10's table (`auto-explore-and-encounters.md:146–147`) is: walk to room `n+1` → **`roomsDone = n+1`** (+110 s); if that room has an encounter → `resolveFloorCombat`, **`roomsDone` unchanged** (+`ceil(tMs/1000)`). So the cost to reach `roomsDone = k` is `110k` + encounters in rooms 2…k−1 (room k's own encounter happens **after** `roomsDone = k`).

**Example (anchor recompute):**

| Input | Calculation | Result |
|---|---|---|
| 8 h = 28,800 s, 20 s/encounter | `2,200 + 10×20 = 2,400`; `28,800 / 2,400 = 12.00` | **12 floors**, `remaining = 0`, `roomsDone = 0`, stop on floor 13 → `time-expired` |
| 8 h, 60 s/encounter (all timeouts) | `2,200 + 600 = 2,800`; `28,800 / 2,800 = 10` rem `800` | **10 floors**, `remaining = 800`, **`roomsDone = 6`** (`roomTimeSec(6) = 660 + 2×60 = 780 ≤ 800 < roomTimeSec(7) = 770 + 3×60 = 950`) → floor 11, `time-expired` |
| 12 h = 43,200 s, 20 s/encounter | budget 18 floors > `FLOOR_COUNT = 15` | **cleared**, `floor-cap` |
| 8 h + 600 s, 20 s/encounter | 600 s left after 12 floors | **`roomsDone = 5`** (`roomTimeSec(5) = 550 + 2×20 = 590 ≤ 600 < 660 + 2×20 = 700`) |

**Invariants:** `floorsReached ≤ FLOOR_COUNT`; `remainingSec < floorTimeSec(next floor)`; `roomsDoneAtExpiry ∈ [0, 20]`; **only when `stopReason = 'time-expired'` can `roomsDoneAtExpiry` be `∈ (0, 20)`** — other stops are either 0 (just entered a floor) or 20 (floor done).

> **`60 s/encounter` is a hard bound, not an estimate.** System 6's `TIMEOUT_SEC = 60` (line 577) means no encounter can exceed 60,000 ms; 10 encounters per floor, so 2,800 s per floor max. **A full run is at most 42,000 s = 11.67 h.** This is F4's direct input.

> **`permastunned` costs `tMs = timeoutMs = 60 s`, not 0 s.** System 6's E6/AC44 specifies `permastunned` returns `tMs = timeoutMs` (60,000 ms); "returns immediately" means only **no wait for the timeout to arrive**, but the time cost is still the full timeout. (E5 and AC34 corrected.)

> **`roomsDone` is not "time progress", it is "room count".** Even counting encounter time, `roomsDone` only lands in `(0, 20)` on `time-expired`; other stops are either 0 (just entered) or 20 (floor done). If 21 uses it as a progress bar (`roomsDone/20`) it misleads — the source of E6.

### F2 — The equivalence condition of batch vs per-call

```
per-call:  fold(f, n₁, n₂, …, nₖ)
batch:     f(n₁ + n₂ + … + nₖ)
```

**Per-system table (all enumerated in Python, 2026-12-10):**

| Upstream function | Batchable? | Condition | Verification |
|---|---|---|---|
| 13 `overflowYield(acc, n)` | **yes** | unconditional. Integer accumulator's defining property: a sequence of `n` gives the same total output as one call with the same total | 2,000 random sequences, **0 mismatches** |
| 16 `recordOfflineCheck` | **yes** | **counter fields only** (`losses` / `checks`). `min(losses+1, 5)` and `min(checks+1, N)` are clamps, and clamps commute; **do not batch `floor` / `cleared` transitions** (16 R4's "win advances" is a per-event thing) | algebraic property, see 16 R3 / R8 |
| 7 `grantXP(level, xp, unspentPoints, levelCap, gain)` | **yes (unconditionally for `gain ≥ 0`)** | **No "reachable state" premise.** Cumulative total XP `T = Σ_{i<level} xpToNext(i) + xp` is monotone; `grantXP` is `T += gain` then a **deterministic** cap/level-up on `T` — a monotone function of `T`, and "two calls" equals adding twice then capping each, equal to adding the total then capping (the cap is a threshold on the same `T`) | **exhaustive + 300k random trials, 0 mismatches** (including "unreachable" starts with `xp ≥ xpToNext(level)`) |
| 9 `onCombatResult` | **no** | each call advances `cursor` and assigns `eventId` by call order | not batchable, **and must not be** — batching is two random streams |
| 11 `accumulateChests` | **batchable only in the post-wall tail** | `CHEST_INTERVAL_S = 2160` integer accumulation. **The walking span must interleave with combat in time order** (`eventId` shares `cursor`); after the wall, the tail can batch. **Feeding cumulative seconds per tick re-accumulates** (see R2a) | see 11 R1's invariant |
| 17 `diagnose` | **no (per-call)** | at most one loss per absence (16 R3), so no "batch" question; if Alpha allows multiple losses, still per-call | see R11 |

> **The old F2's `grantXP` counterexample was wrong and has been removed (2026-12-11 recompute).** The old example claimed `level 10, xp 474, gains [200,200]` gives per-call `(11,274)` vs batch `(11,74)`; but the second 200 pushes `274` to `474 ≥ xpToNext(11)=440` → `L12, 34`, and batch `474+400=874 → −400 → L11,474 → −440 → L12,34` — **both are `(12,34)`**. The old example stopped one step early. **`grantXP` is unconditionally batchable for `gain ≥ 0`**, with no "reachable state" brake and no `levelCap` special case (the cap is just a cap on `T`).

### F3 — `stopReason` composition

```
stopReason =
  'no-submitted-build'   if reached Boss floor ∧ submittedBuild = null
  'floor-cap'            if cleared = true
  'stalled'              if consecutiveBossLosses ≥ STALL_THRESHOLD
  'boss-lost'            if this absence's FloorResult.blocked ∧ losses < STALL_THRESHOLD
  'check-budget'         if checksThisAbsence ≥ MAX_BOSS_CHECKS_PER_ABSENCE
  'time-expired'         if elapsedSeconds used up ∧ the other five all false
```

**Priority is top-down; the first true one wins.** The order is not arbitrary:

| Position | Why here |
|---|---|
| `no-submitted-build` first | not "cannot continue" but "no answer yet". If it were after `boss-lost`, a new save would be recorded as a loss |
| `floor-cap` second | clearing overrides everything — when `cleared = true` other fields may be true (e.g. `checks == N`), but the player won |
| `stalled` before `boss-lost` | on the 5th straight loss **both are true**; "stalled" is more actionable (the player must change gear after a long return) |
| `time-expired` last | it is **the only** one decided by this system's own clock; it comes only when the other five are false |

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `STALL_THRESHOLD` | int | 5 | system 16 |
| `MAX_BOSS_CHECKS_PER_ABSENCE` | int | 3 | system 16 |
| `submittedBuild` | `SubmittedSnapshot \| null` | — | `equip` (8) |

**Output Range:** one of six values.

**Example:** a `time-expired` absence at the 5th straight loss → `stalled` (not `time-expired`). The player sees "stuck", not "time used up" — the latter would lie (there may be plenty of time left).

**Invariants:** `stopReason = 'time-expired'` ⟹ `elapsedUsed = elapsedSeconds`; `stopReason = 'floor-cap'` ⟹ `cleared`; `stopReason = 'no-submitted-build'` ⟹ `submittedBuild = null`.

> **F3 must be a combination of fields + this absence's event, not fields alone (2026-12-11 correction).** `boss-lost`'s criterion is not a persistent `progression` field (16 does not store a "last was a loss" boolean) but **10's `FloorResult.blocked = true` within this absence** (embedding 15's `BossOutcome.passed = false`) **and** `losses < STALL_THRESHOLD`. `stalled` and `check-budget` read 16's derived `stopReason(progression)`; `floor-cap` reads `cleared`; `no-submitted-build` reads `submittedBuild === null ∧ reached Boss floor`; `time-expired` is given by this system only when the other five are all false and `elapsedUsed = elapsedSeconds`. **In implementation: F3's priority is the self-consistent composition of "16's derived value + this absence's `blocked` event", not a pure field function.**

### F4 — Loop bound and event budget

```
floorTimeSecMax = ROOM_COUNT × ROOM_S + ENCOUNTER_COUNT × TIMEOUT_SEC
maxSimSec       = (FLOOR_COUNT − floor + 1) × floorTimeSecMax
maxEvents       = FLOOR_COUNT × ENCOUNTER_COUNT × MAX_EVENTS_PER_ENCOUNTER
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `FLOOR_COUNT` | int | 15 | system 4 |
| `floor` | int | 1 – 15 | `progression` |
| `ROOM_COUNT × ROOM_S` | int | 2,200 | system 10 |
| `ENCOUNTER_COUNT` | int | 10 | system 10 |
| `TIMEOUT_SEC` | int | **injected** (MVP default **60**; system 6's safe range 20–120) | `SimTuning` (system 6) |
| `MAX_EVENTS_PER_ENCOUNTER` | int | **3** (10 R4's one `drawEncounter` `allocEvent` per encounter + 9 F3's 1 or 2 drops) | system 10 + system 9 |
| `floorTimeSecMax` | int | **60 s → 2,800; 120 s → 3,400** | calculated |
| `maxSimSec` | int | **60 s → 42,000 (11.67 h); 120 s → 51,000 (14.17 h)** | calculated |
| `maxEvents` | int | 15 × 10 × 3 = **450** | calculated |

**Output Range:** simulated seconds ≤ `maxSimSec` ∈ [2,800, 51,000] (the upper end at `floor = 1`; the MVP default `TIMEOUT_SEC = 60` gives 42,000); combat/drop `allocEvent` counts ≤ **450** per run (the old 1,050 used a nonexistent `MAX_DROPS_PER_ENCOUNTER = 6` and treated "per settlement" as the per-encounter drop bound; 9 F3 gives at most 2 per encounter). **Chest `allocEvent`s are separate, ≤ `CHEST_CAP = 30` per absence** (one per chest), so a single absence's total `allocEvent`s ≤ **480**.

> **`TIMEOUT_SEC` is an injected parameter, not a hardcoded 60 (2026-12-12 fix).** System 6 marks it a data file with a safe range of 20–120; `tMs ≤ timeoutMs` always holds, so one legal data edit pushes a floor to 3,400 s and a run to **51,000 s (14.17 h)**. The old "42,000 is a hard bound" was **unsatisfiable within the range the document itself declares**. The formula is unchanged; `42,000` is stated only as "the value at `TIMEOUT_SEC = 60`", and AC29 asserts the **formula**, not the constant.

**Example:** from floor 1, a 168 h absence → `maxSimSec = 15 × 2,800 = 42,000` (`TIMEOUT_SEC = 60`). **Even all timeouts, one absence runs only 42,000 simulated seconds.** The remaining 562,800 s is dead time; chests still accumulate on the `2160` boundary, but with `CHEST_CAP = 30` a 168 h absence only fills 30 chests (the tail schedules at most 30 `allocEvent`s), needing no per-second idle.

**Invariants:** the event budget is **orthogonal** to absence length; a `uint32` wraparound needs ~9.5M full runs, not a risk here. **Primitive calls** ≤ 30 per floor (20 rooms + 10 encounters) × 15 floors = **450** (not 42,000; R3's per-second check does not require a per-second resolver call).

> **These two numbers are two sides of one fact.** The absence clock is long (up to 604,800 s) but **the walkable road is short** (at most 42,000 s at `TIMEOUT_SEC = 60`). So the performance shape is "a 42,000-simulated-second loop", not "a 604,800-second loop" — **a wrong implementation is 14× slower on a 168 h absence and gives no different result** (it just idles at `floor-cap` until time runs out, or breaks early).

> **Why this deserves a whole formula.** The index marks this system `L` "the hardest piece"; the laziest implementation is `while (tick--)` idling out the absence: 168 h = 604,800. It is **correct but 14× slower**, and no correctness test catches it — only this bound does.

### F5 — Aggregate scalars of the absence summary

```
floorsAdvanced = endFloor − startFloor
# two disjoint item streams, each into 13's accumulator (chaining remainder)
drops_i        = onCombatResult(...).drops           # 9 already filtered, priced by band
filtered_i     = onCombatResult(...).filteredOut     # 9's filtered count
n_i            = drops_i that admit marks rest (overflowed) + filtered_i
essenceGained  = Σ overflowYield(acc, n_i).essence   # per-call accumulate, see F2; acc chains next remainder
bagDelta       = Σ admit(item).admitted              # per item (drops_i only)
overflowCount  = Σ admit(item).overflowed            # per item (drops_i only)
elapsedUsed    = simulated seconds actually used (≤ elapsedSeconds)
```

**Variables:**

| Variable | Type | Range | Source |
|---|---|---|---|
| `startFloor` | int | 1 – 15 | `progression` (pre-absence snapshot) |
| `endFloor` | int | `startFloor` – 15 | `progression` (post-absence) |
| `acc` | int | 0 – 199 | `essence.accumulator` (**chaining** `remainder`) |
| `drops_i` | int | 0 – 2 | system 9 F3 (1 or 2 per settlement, filtered items excluded) |
| `filtered_i` | int | 0 – 2 | system 9 R8 (filtered count, goes to 13 at 0.005/item) |

**Output Range:** `floorsAdvanced ∈ [0, 14]`; `essenceGained ≥ 0`; `bagDelta ∈ [0, capacity − bagAtStart]` (**not a hard-coded 60**: 19's `admit` rejects when full, so admission ≤ remaining slots); `overflowCount ≥ 0`.

**Example:** 8 h absence, floor 1 to floor 13 (completing floors 1–12) → `floorsAdvanced = 12`; by band's `dropMultiplier` expectation (band 0/1/2 = 1.0/1.25/1.5): `5×10×1.0 + 5×10×1.25 + 2×10×1.5 = 50 + 62.5 + 30 = **142.5 items**` (not the old 180 — the old text treated `dropMultiplier` as a mean). Filtering follows **each band's own default preset** (band 0 passes everything; band 1/2 `minRarity: 1` = rare+), not a global 48%: band 0 filters 0%, band 1 filters 50% of `common` = **31.25**, band 2 filters 25% of `common` = **7.5** → **filteredOut ≈ 38.75**; `92.5 − 38.75 = 53.75` pass via bands 1/2's filters, plus band 0's 50 → **into `admit` ≈ 103.75**. The old "44 filtered / 98 admitted" misapplied "48% across all bands at rare+" to bands 1/2 (recomputed 2026-12-12).
Admission ≤ 60 − `bagAtStart`, the rest overflows (≈ 43.75 when `bagAtStart = 0`). **essenceGained's expectation is not 0**: `n = overflow + filtered ≈ 43.75 + 38.75 = 82.5`, and `essence.accumulator` is **persistent and quasi-uniform on [0, 199]**, so `floor((acc + 82.5)/200) ≥ 1` iff `acc ≥ 118` — **about 41% of 8 h absences yield 1 essence**; at `bagAtStart = 40`, `n ≈ 122.5` (61%); at `= 60`, `n ≈ 142.5` (71%). The old "the accumulator usually starts at 0" is wrong; **"usually gives less than 1" should read "about 60% of the time"** (2026-12-12 fix).

**Invariants:** `bagDelta + overflowCount` = items this absence **entered into `admit`** (= `Σ drops_i`), **excluding `filteredOut`**; `bagDelta ≤ capacity − bagAtStart`; **`essenceGained` is decided by 13's accumulator, not estimated by this system** — it only sums per-call returns, never recomputes `floor(n/200)`, **and must chain each round's `remainder` into the next round's `acc`**.

> **`bagDelta` + `overflowCount` is a verifiable conservation.** 19's `admit` is either-or (`admitted + overflowed = 1`, its F1), so this system's two sums **must** equal the `drops` count 9 gives. This is AC20, and the easiest place to get wrong (missing an `admit` call makes the sum smaller, silently losing items).

> **Both essence channels are present; do not miss `filteredOut`.** 9's R8 explicitly says filtered items **do not vanish**; they are given to the caller (18/19) at 0.005/item into 13's accumulator. The old F5 only summed `admit`'s overflow, **missing the whole `filteredOut` channel**. Now the two disjoint counts — bag overflow and filtered — are merged into `n_i` for `applyOverflow` (X15), with `remainder` chained — this is what AC22 re-verifies.

> **Absence-admitted items' `provenance` is 19's responsibility; 18 only tells 19 "the whole absence is one closing session".** The 60 items admitted in an 8 h absence **must be `carriedOver`** (otherwise, dismantled manually at 1.0/item, one absence gives ~60 essence free, ~17× the passive rate). 18 does not stamp `pickedAt` itself, but it **requires 19 to stamp the closing-session mark during the absence** (X10).
>
> **The "only hole" claim was disproved on 2026-12-12.** The **larger, recurring** hole is **chest items opened by 21**: 21 calls `openChest → admit` in the **current session**, so 19 stamps `currentSessionId` → `thisSession` → 1.0/item. After clearing, combat drops stop but chests still accumulate to the 18 h cap: **30 chests ≈ 45 items = 45 essence / 18.5 h** against a passive 0.44/h — free. The fix is **X19** (11 records `createdAtSession`; 21 passes the provenance). **X10 and X19 are two entrances to the same Pillar 6 hole and must be plugged together.**

## Edge Cases

**E1 — `elapsedSeconds = 0` (reopening the game within the same second).**

Zero advancement, zero ticks. **Note: `elapsedSeconds = 0` and "offline is disabled" are two different things** — the caller **does not call** `simulate` in the latter (E16), while for the former it **does call** and must get a zero-advancement outcome (AC27). The returned outcome is `{floorsAdvanced: 0, floor: unchanged, roomsDone: 0, stopReason: <see below>, failedAxes: null, lossesAtStop: unchanged, essenceGained: 0, bagDelta: 0, overflowCount: 0, elapsedUsed: 0}`, and `elapsedUsed: 0` is the only certain new field, and `stopReason` **takes 16's derived value from the input `state`** (`stopReason(progression)`) — that is "why the current state cannot walk", not "why this absence stopped". The old text "the original stop or `'time-expired'`": the latter half is wrong: zero advancement is not "time used up"; `'time-expired'` does satisfy `elapsedUsed = elapsedSeconds` (0 = 0), but it misreports "did not run" as "ran out of time".

**Key**: **do not call `resetAbsence`, do not open chests**. If `resetAbsence` were called, a player reopening the game repeatedly would zero `checksThisAbsence`, equivalent to **infinite Boss checks** — bypassing Pillar 5's "5 straight losses". Condition: enter the absence flow only if `elapsedSeconds > 0`.

> **This is the system's most dangerous edge case.** It produces no wrong answer; it produces **free retries**. System 20 (save) and the boot path must ensure "reopen within the same second" does not call `resetAbsence`.

**E2 — Time runs out exactly on a floor boundary.**

`remainingSec = 0` and exactly when a floor completes → `roomsDone = 0` (the next floor's room 0), `floor` = next floor, `stopReason = 'time-expired'`.

**Why not report `roomsDone = 20`**: that would say "the previous floor's rooms are done but the floor isn't complete", but actually the floor is cleared and the team is at the next floor's door. **`floor` has advanced, so `roomsDone` must reset** — the two cannot express both "previous floor complete" and "next floor not started".

**E3 — Time runs out before the Boss check.**

Reached a Boss floor, rooms done (`roomsDone = 20`), but not enough time for the last encounter → `resolveBoss` not called, `stopReason = 'time-expired'`, `roomsDone = 20`, `floor` = Boss floor.

**Next absence rerunning this floor starts from room 0** (R4: `roomsDone` is not persisted). **The player will see the same Boss floor twice across two absences** — not a bug, but the cost of "the floor is the minimum save granularity".

**E4 — `submittedBuild = null` (new save / never submitted).**

`stopReason = 'no-submitted-build'`, `resolveBoss` **not called**, `consecutiveBossLosses` **unchanged** (system 8 E3 / system 15 E5 / system 16 R8).

**This is a new save's necessary path**, not an error.

**E5 — A single encounter is `permastunned` (data error).**

System 6's `permastunned` **returns immediately** (no wait for the timeout result), but **`tMs = timeoutMs = 60 s`** (its E6/AC44) — **the encounter still costs the full timeout**, not 0 s. This system treats it as that encounter's end (`outcome = 'permastunned'`) and **continues to the next**.

**Drop handling**: system 9 produces **no drops** for `permastunned` (its R1 table). This system does not backfill. System 17 reports it as an error, not a loss.

> **The old text's "0 s" was wrong** (2026-12-11 correction). System 6's E6 explicitly says `tMs = timeoutMs`; "returns immediately" and "costs 0 time" are two things. F1's lower bound 2,200 s therefore holds only when all encounters are truly 0 ms — impossible in 6's settlement (minimum `1 ms → ceil = 1 s`). So `floorTimeSec`'s actual lower bound is `2,200 + 10×1 = 2,210`, not 2,200; but this does not affect F4's upper bound (2,800) or the 42,000-tick proof.

**E6 — `roomsDone` inconsistent with time progress.**

As F1 row 2: 10 timeouts, `remaining = 800 s` but `roomsDone = 6`. **`roomsDone` counts walking only, not encounters** (room 6's encounter happens after `roomsDone = 6`). If 21 uses it as a progress bar it shows "6/20 rooms" while 800 s have elapsed — correct, but most of that 800 s is encounter time.

**Handling**: this system reports `roomsDone` truthfully, **does not correct it**. If 21 wants true progress, it must read `elapsedUsed` and floor duration — that is 21's design surface, not a reason for this system to lie.

**E7 — Chest queue reaches the cap of 30 during an absence.**

System 11's `queue` caps at 30 and **never decreases**. This system accumulates as usual, **no compression, no discard, no early open**.

**E8 — `allocEvent` cursor exhausted (`0xFFFFFFFF`).**

System 2's `allocEvent` named-refuses at `0xFFFFFFFF` and does not advance. This system lets the exception propagate, **does not retry, does not wrap**.

**Probability**: F4's `maxEvents = 450/run` → ~9.5M full runs to hit. **But it must be defined**, because "wraparound" is a writable wrong implementation, and wraparound would reset the world random stream — everything dropped would come again.

**E9 — The save's `floor` is already 15 and `cleared = true`.**

`canWalk` is always false → zero advancement, `stopReason = 'floor-cap'`, `floorsAdvanced = 0`. **Do not report `time-expired`** — clearing overrides the clock (F3's priority).

**E10 — `floor > FLOOR_COUNT` at absence (corrupt save).**

System 16's `canWalk` returns `false` for `floor > 15` (its F3 `<=` discussion explicitly keeps this for this case). **Handling (2026-12-12): do not add a seventh `stopReason` value; throw a named error instead**, following E15's precedent:

```
Pre-flight check (R1 entry):
  if floor ∉ [1, FLOOR_COUNT] → throw RangeError('save-floor-out-of-range')
```

**Why not a seventh value**: `AbsenceOutcome.stopReason` is a **closed six-value set** (R7); 21's R4/E2 gives each of the six a sentence and calls a seventh "impossible". Adding `'corrupt-save'` would leave 21 one sentence short, break AC19, and add an enum member nobody consumes. A corrupt save **is not an absence's outcome** — it is an **invalid input**, the same class as `elapsedSeconds < 0` (E15, `TypeError`). **20's migration chain handles it before 18**; 18's pre-flight check is only a backstop.

> **The old text "`stopReason` takes 16's value" leaks `'none'`** (16's F2 returns `'none'` on a corrupt save, not one of the six). The 2026-12-12 handling is to **make it impossible for `'none'` to arrive at all**: throw at the door rather than map it to a seventh value. AC33 is rewritten accordingly.

**E17 — The tail must also run under non-`canWalk` stop reasons (new 2026-12-12).**

The old R2 step 8 said "the loop terminated because `canWalk` is false but `elapsedSeconds` remains", covering literally one stop reason. In fact `floor-cap` (already cleared), `no-submitted-build` (stuck before the Boss) and `time-expired` (time running out on the very second a chest boundary is crossed) all reach step 8, and **all must bank chests** — otherwise a cleared 168 h absence neither walks nor banks, violating 11's "nothing lost, nothing stolen" (concept lines 226/511). **Rule: as long as `elapsedSeconds > 0`, the tail runs, whatever the stop reason.** No combat inserts into the cursor order there, so it can batch (R2a phase 2).

**E11 — Time runs out exactly on the second the Boss passes.**

`resolveBoss` passes → 16 advances to the next floor → the next second time is used up → `stopReason = 'time-expired'`, `floor` = new floor, `roomsDone = 0`.

**It does not take priority over `time-expired`.** Only clearing (`floor-cap`) overrides the clock; "just beat a Boss" is not a stop, it is just advancement.

**E12 — 5 straight losses happen across multiple absences, not one.**

**At most one loss per absence** (16 R3, user ruling 2026-12-11 Q1), so "5 losses in one absence" **cannot happen** — the old title was wrong. The real shape: **five separate wall-hitting absences**, each losing once, `losses` rising 1 to 5. The 5th losing absence ends in `stalled` (`stalled` is above `time-expired` in F3); the player sees "stuck".

**The next (6th) absence**: `resetAbsence` zeros `checksThisAbsence`, but `consecutiveBossLosses` **is not cleared** (16's state; only a win clears it). So **the 6th absence is `stalled` from the first tick**, zero advancement, zero losses — **here `failedAxes` relies on 16's `lastFailureAxes` persisted summary to answer "why stuck"** (R7a / X9).

> **This is Pillar 2's boundary and its honesty.** "Stop only where you must be present" — stalling is that place. System 16's OQ1 already computed this; this system just executes it. **This is also why R7a needs 16 to persist the last failed axis: the 6th night has zero losses, yet must still say "which axis it is stuck on".**

**E13 — Absence longer than a week.**

`elapsedSeconds`, if from a `Date.now()` difference, could be absurd (system clock jump, years offline). **Handling**: the caller (20) first clamps to `IDLE_GAIN_CAP_SEC = 21600` (6 h, D-3's gain bound); `MAX_ABSENCE_SEC = 604800` only guards against an abnormal clock jump. This system runs the clamped value.

**Why a week**: longer has no mechanical meaning (F4 proves dead time after 11.67 h), and it guards against "the clock jumping to 2100". **Clamping is 20's responsibility; this system only declares the needed bound.**

**E14 — The same save simulated concurrently twice (multiple tabs).**

This system is a pure function; two calls do not affect each other's internals — **but both write `state'`, and the later write wins**. **Handling**: this system does no locking, no version check; concurrency protection belongs to system 20 (the sole arbiter of save writes).

> **Do not add locking in 18.** Locking only turns a pure function into a stateful one, and the real arbitration point must know "which save is newer" — that is 20's knowledge.

**E15 — `elapsedSeconds` is negative.**

**Reject**: throw `TypeError('absence-seconds-negative')`, do not enter the loop. `0` is legal (E1); negative has no semantics.

**E16 — The player turned off offline advancement.**

If disabled in settings, this system **is not called** — **"disabled" is the caller's decision, not a `simulate` parameter**. The boot path reads the setting before calling `simulate`; if disabled, it **does not call** `simulate` at all, and **itself** passes `null` to 21. 21 shows "while you were away, the road stood still". **This keeps `simulate`'s signature with no `null` return** (R1); "disabled" and "walked 0 seconds" are distinguished by **21's input** (`present(outcome | null, ...)`, 21 R1 already accepts `null`).

> **The old text "this system returns `null`" is contradictory**: a function that is not called cannot "return" anything. Now the caller short-circuits, `simulate`'s return type is uniformly `{ state', outcome, diagnoses }` (R1), and `null` appears only at **21's entrance**. **This also corrects the registry's old `| null` annotation.**

## Dependencies

**This system has 13 upstream dependencies, the most of all 23 systems.** The number is itself the risk: it is correct iff all 13 are correct. C-3 hard-codes the call order precisely so these 13 dependencies have a verifiable composition.

### Upstream (hard, 13 — all with GDDs)

| System | Dependency | Interface used | Status |
|---|---|---|---|
| **2** counter-rng | **hard** | `allocEvent` / `hash32` (via 9/10/11) | ✅ |
| **4** floor-and-boss-definitions | **hard** | `FLOOR_COUNT = 15`, `levelCap`, `EnemyRow` values (including `xpReward`) | ✅ |
| **6** combat-resolution | **hard** | `resolveFloorCombat` (via 10), `TIMEOUT_SEC` (**injected**, safe range 20–120), four-value `outcome` | ✅ |
| **7** xp-and-levels | **hard** | `grantXP(level, xp, unspentPoints, levelCap, gain)`; **only on `win`/`retreat`**; **batchable for `gain ≥ 0`** (F2) | ✅ |
| **8** equipment-and-statblock | **hard** | `submittedBuild` (read-only), `null` semantics | ✅ |
| **9** loot-and-auto-pickup | **hard** | `onCombatResult(...)`, `dropCount -> 1|2`; **not batchable** | ✅ |
| **10** auto-explore-and-encounters | **hard** | **`advanceOneSecond(floorInput)` (new per-second primitive, X13)**, `ROOM_COUNT`/`ROOM_S`/`ENCOUNTER_COUNT` | ✅ (primitive ❌ not landed) |
| **11** chest-system | **hard** | `scheduledChests(elapsedSec, alreadyHeld)` + **`accumulateChests(chests, cursor, dueCount)` (new sole writer, X14)**, `CHEST_INTERVAL_S = 2160`; **does not call `openChest`** (R9, belongs to 21) | ✅ (writer ❌ not landed) |
| **13** essence-and-dismantle | **hard** | **`applyOverflow(essence, n, provenance)` (new sole writer, X15)**; two channels (overflow + `filteredOut`) | ✅ (writer ❌ not landed) |
| **15** boss-build-check | **hard** | `resolveBoss(build, bossDef)` (two params, no rng; **called via 10**) | ✅ |
| **16** run-progression-stall-and-band-gate | **hard** | `resetAbsence` / `canWalk` / `walkStep` / `recordOfflineCheck` / `stopReason` / **`lastFailureAxes` (new, see X9; 2026-12-12: `DiagnosisScalar`)** | ✅ (`lastFailureAxes` ❌ not landed) |
| **17** failure-diagnosis | **hard** | `diagnose(input)`; **its `BossDiagnosisInput` comes back from 10** (X17); **at most once per absence** (R11) | ✅ |
| **19** bag-cap | **hard** | `admit(bag, item) -> {admitted, overflowed}`, `capacity = 60`, **absence items stamped `carriedOver`** | ✅ (stamp semantics ❌ not landed, see X10) |

### Downstream (3 — all undesigned/to-review)

| System | Dependency | It reads | Reverse obligation (already promised) |
|---|---|---|---|
| **21** return-summary-panel | **hard** | the whole `AbsenceOutcome` (R7); when offline is off, reads `null` rather than an outcome (E16) | one sentence per stop value (F3); `roomsDone` truthfully (E6) |
| **22** debug-time-skip | **soft** | `simulate()`'s `diagnoses[]` (0–1 full `Diagnosis`) | time skip uses the **same** `simulate`, no separate copy |
| **32** fastify-backend | **soft** | server-side absence recompute (concept line 393) | pure, no platform deps → runs in Node (R10) |

### Obligations this system requires upstream to fulfill (missing one breaks it)

| Upstream | Obligation | If unmet |
|---|---|---|
| **16** | `resetAbsence(progression) -> progression'` exists; **not called when `elapsedSeconds = 0`**; `recordOfflineCheck` per event (counters batchable, `floor`/`cleared` not) | the second absence is immediately `check-budget` (16 AC31 / E1) |
| **16** | `canWalk` false for `floor > 15`; 18 **throws `RangeError('save-floor-out-of-range')` at the door** (E10) | a corrupt save leaks into the six-value union (AC33) |
| **16** | add `progression.lastFailureAxes: DiagnosisScalar \| null`, write on `passed=false`, clear on `true` (X9) | on the 6th night with zero losses `failedAxes` is empty, or the gap cannot be stated |
| **10** | add **`advanceOneSecond(floorInput)`** as the per-second primitive; **on a Boss floor call 15 internally and carry back `BossDiagnosisInput` and `encounters[i].xpReward`** | the per-second loop is not composable; 18 cannot build the diagnosis input and `grantXP` has no `gain` (X13/X17) |
| **9** | `allocEvent` advances `cursor` internally; callers do not hand-write `cursor + n` | two random streams, C-3 breaks |
| **9** | no drops for `permastunned`; `filteredOut` returned faithfully | this system cannot backfill; the `filteredOut` channel is lost (E5 / F5) |
| **11** | `eventId` assigned at **accumulation**, not opening; **`accumulateChests` is the sole writer, writing only the increment in time order** (X14) | opening order affects output (R9); per-second re-accumulation (R2a) |
| **11** | **`Chest` records `createdAtSession`**; absence-born chests price as `carriedOver` (X19) | 30 chests give ~45 essence/18.5 h free after clearing (Pillar 6) |
| **11** | **Boss chest `pending` supports accumulation across multiple Boss passes** (a queue, not one slot) | two Boss passes overwrite the first (X11) |
| **2** | `allocEvent` named-refuses at `0xFFFFFFFF` without advancing | wraparound → world random stream resets (E8) |
| **8** | `resolveBoss` not called when `submittedBuild = null` | a new save is recorded as a false loss (E4) |
| **15** | `resolveBoss` exactly two params, no rng | the wall is tied to randomness, Pillar 5 untestable |
| **7** | `grantXP` unconditionally batchable for `gain ≥ 0` (F2 correction); **18 calls it only on `win`/`retreat`** | batch and per-call give different levels; granting on `timeout` opens a floor-farming exploit |
| **13** | add **`applyOverflow(essence, n, provenance)`** as the sole writer (X15) | 18 must write a field it may not |
| **19** | `admit` stamps absence-admitted items `carriedOver` (see X10) | one 8 h absence gives ~60 essence free (a Pillar 6 hole) |
| **6** | `TIMEOUT_SEC` is **injected**; `permastunned` is also `timeoutMs` | F4's formula takes the wrong bound; F1's lower bound shifts (E5) |

### What this system promises upstream (reverse obligations)

| System | Promise |
|---|---|
| **9 / 11 / 13** | call them only in C-3 order, no reordering, no batching, no skipping (11 interleaved in time order / tail) |
| **16** | call `resetAbsence` once at absence start; not when `elapsedSeconds = 0` (E1) |
| **17** | at most one loss per absence → at most one `diagnose` call, matching the online count (R11) |
| **8** | read-only on `submittedBuild`, never write |
| **all** | write no save field (R1); pure function (R10); **do not clone `GameState` every tick** |

### Known upstream defects (this system cannot fix, only record)

| ID | Defect | Affects this system? |
|---|---|---|
| System 8's **X2** | The envelope C-4 says `submittedBuild` is jointly decided by 8/12/14, but 8 stores only the equipment part | No — Boss assembly belongs to 10, 18 only consumes the result |
| System 16 line 45 | `N = 3` never fires in the MVP's 15 floors (OQ1) | Yes — E12's "loss across absences" is thus only verifiable under `N=2` |
| System 6's `COMPANION_DAMAGE` placeholder | 6's GDD says 3, system 14's real value is 10, invalidating 6's AC24/AC25 ( **no `X5` label; the old text mis-cited it**) | **Yes** — F1's `battle.tMs` all comes from 6; if the baseline changes, the 8 h anchor shifts |
| System 11's **single-slot Boss chest** (found this session, X11) | An 8 h absence passes two Bosses, `pending` has one slot | **Yes** — the second Boss chest overwrites the first; its `eventId` is assigned and never consumed |
| System 19's **absence provenance** (found this session, X10) | If absence items are stamped `thisSession`, dismantling gives ~60 essence free per absence | **Yes** — one of two Pillar 6 holes on the offline path |

## Tuning Knobs

**This system has only two real knobs.** This is deliberate: a segment driver with many knobs is no longer a driver.

| Knob | Value | Owner | Safe range | Larger | Smaller |
|---|---|---|---|---|---|
| `IDLE_GAIN_CAP_SEC` | **21600** (6 h) | **system 20** (D-3, 2026-12-25) | fixed at 21600 until Stage A calibration | waiting starts buying power and Pillar 6 fails | one return cannot reach Boss 10 and the sample falls back to 1 |
| `TICK_GRANULARITY_SEC` | **1** | **this system** | fixed 1, **not tunable** | chest boundary missed (R3) | — |
| `SimTuning.TIMEOUT_SEC` | **60** (system 6's safe range 20–120) | **owned by 6; injected by 18** | 20 – 120 | raises the per-floor and per-run bounds: F4's `maxSimSec` goes from 42,000 to **51,000** (14.17 h); **6 h of `IDLE_GAIN_CAP_SEC` is far below both, so after D-3 `time-expired` almost always fires at 6 h** | combat too fast; the Boss build check loses discrimination (6's design surface) |

**Why only two real knobs**: the absence's "shape" is fully decided by upstream constants — floor duration (10's `ROOM_COUNT`/`ROOM_S`), Boss count (16's `MAX_BOSS_CHECKS_PER_ABSENCE`), chest pace (11's `CHEST_INTERVAL_S`), drops (9's `lootBand`), XP (4's `levelCap`). **If this system carried an "absence multiplier" knob, it would become a second source of truth**, and C-3 wants exactly a single source.

> **`TICK_GRANULARITY_SEC = 1` being "not tunable" is a design decision, not a default.** It must be 1 because 11's `CHEST_INTERVAL_S = 2160` only guarantees whole-second boundaries; any coarser granularity would require reconciling floor and chest, and the seam of reconciliation is the seam that loses chests.

## Visual/Audio Requirements

**This system has no visuals or audio of its own.** It is a pure function in the `Persistence` layer: no screen, no animation, no sound.

**The only visual seam**: the **one frame** between the absence ending and 21 opening. If this system runs 42,000 simulated seconds it blocks the main thread — the only place it needs "visuals": a **loading state**, provided by 21 or the boot path, not by this system.

**What this system declares to the UI**: `simulate()`'s **worst-case duration** target is desktop < 100 ms (advisory, AC30). **That number currently has no harness and is marked unverified** (OQ4): this document carries three mutually exclusive estimates (7.6 ms, < 100 ms, the concept's 200–800 ms); the largest missing cost is 6's `events[]` (up to ~1,257 objects per encounter × 150 ≈ 188k) plus affix derivation, so a **realistic desktop estimate is 20–50 ms and low-end mobile 60–250 ms**. If exceeded, the UI needs a progress indicator — but that is 21's surface, not this system's asset, and 20's synchronous boot path cannot render it (X12).

**Colors / font sizes / SFX**: none. See art bible §2.3 state 4 (absent) — that state's presentation belongs to 21.

## Game Feel

**`Category: Persistence`'s Game Feel is "unnoticed", specifically three rules:**

1. **Imperceptible delay.** The player clicks "continue" and the absence is already computed at save-load. **No "simulating your 8 hours…" progress bar** — if one appears, it did not finish on the save-load path (see UI Requirements).
2. **Numbers must be self-consistent.** If the panel says "12 floors", then the essence delta, bag delta, and failed axis must all match those 12 floors. **Any mismatch and the player's trust in the whole offline system is gone** — and they cannot verify it themselves, so they can only distrust it.
3. **Never show a "what happened while you were away" process animation.** That turns an infrastructure into a cutscene, and it will inevitably mismatch the true simulation (animation is approximate, simulation is exact).

**Why 3 is a hard rule**: Pillar 2's fantasy is "the road walks itself", not "watch the road walk". Playing the absence process turns "it was walking while you were away" into "you are watching it walk now" — the latter is not an absence, it is a non-interactive game.

## UI Requirements

**This system owns no UI.** It outputs data; 21 renders.

**But it has one hard constraint on the UI** (written below, for 21 to reference):

| Constraint | Reason |
|---|---|
| All `AbsenceOutcome` fields must be shown **verbatim**, not rounded to "about" | number self-consistency (Game Feel 2) |
| `stopReason`'s six values each get **one sentence**, no icon/color | semantics first; colors belong to art bible §4.6 |
| `roomsDone` **must not** be used alone as a progress bar | E6: it counts walking only, not encounters |
| When `failedAxes` is empty, **do not show** a "failure reason" block | non-Boss stops have no axis |
| When the absence was not called (`null`), show "road stood still", not "advanced 0 floors" | E16: the two must be distinguishable |
| **Show "away for N hours"** (derived from `elapsedUsed`), on the same line as `stopReason` | 2026-12-12: `elapsedUsed` was computed but never displayed, so a 168 h and an 18 h `stalled` absence rendered identically |
| **When `lossesAtStop > 0`, read the `boss-lost` sentence as "attempt N/5"** | five identical mornings are a receipt, not a decision; the player cannot see the losing streak countdown (R7) |

**Loading state**: if `simulate()` exceeds 100 ms, 21 provides a non-blocking indicator. This system does not.

## Cross-References

**X1 — The index's C-3 call order has no position for 7 or 17; 15 is called inside 10; 11 is time-ordered and interleaved with combat.**

The index hard-codes `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`. This system adds three things:

1. **17 after 15, before 16**: it reads `BossOutcome`, and its result enters `recordOfflineCheck`'s accounting. (At most once per absence, R11.)
2. **7 after each encounter end, after 9**: it is independent of 9/19 (the former drops, the latter XP), but must be after 9 because 9 advances `cursor` and 7 does not touch it.
3. **11's chests in time order, assigning only the increment** (R2a): `eventId` comes from the same `cursor`, so chests and combat must interleave cursor draws in time order — **it must not be settled apart from the loop** (that breaks parity). After hitting the wall, batch-schedule in a "tail" (no combat inserts into the cursor order there).

**15's call belongs to 10** (user ruling 2026-12-11, Q3): 18 does not call `resolveBoss` itself; it consumes the `BossOutcome` carried back in 10's `FloorResult`. So for this system, one floor's order is:

```
10[contains 15] → 17(on loss only) → 16(recordOfflineCheck) → 9 → 7 → 19, with 11 interleaved in time order
```

**Suggested backfill**: `systems-index.md`'s C-3 section should annotate "7 and 17 are driven by 18; 15 is inside 10; 11 is time-ordered with combat (tail after the wall), see offline-simulation.md's X1". **Not landed.**

**X2 — Concept line 588 says the panel gives "essence, floors, failed axis"; this system's `AbsenceOutcome` has four more fields.**

It adds `roomsDone`, `bagDelta`, `overflowCount`, `elapsedUsed`. **This is not a contradiction** — the concept gives a **minimum**, this system gives the **full scalar set**. But we must confirm 21 will not make it into a data table (the concept wants a three-line summary).

**X3 — System 16's `'time-expired'` ownership, landed in this GDD.**

16's R5 and X5 say "`'time-expired'` belongs to 18's outcome". This system's F3 implements it. **✅ closed, no backfill needed.**

**X4 — System 10's `roomsDone` is not persisted; this system's R4 and E3 depend on it.**

10's E8 / OQ5 say "the floor is the minimum save granularity". This system therefore accepts "the same Boss floor run twice" in E3. **✅ consistent, no backfill needed.**

**X5 — System 17's `scalar` type is used directly, not redefined.**

17's R2 defines `Diagnosis` → `scalar`. This system's R7 `failedAxes: DiagnosisScalar | null` references it directly (**2026-12-12: the trimmed `{axes, gap}` copy was replaced by the full scalar**). **✅ consistent, but 17's `DiagnosisScalar` (and `Unit`) must be publicly exported in 17's GDD** — to be confirmed in 17's registry entry.

**X6 — System 8's X2 (`submittedBuild` ownership) does not affect this system.**

18 does not assemble `SubmittedBuild` (Q3: 10 assembles and calls 15), so who composes it does not affect this system. **✅ no impact.**

**X7 — System 6's `COMPANION_DAMAGE` placeholder (3 vs 14's real 10) shifts this system's anchor.**

F1's `battle.tMs` all comes from 6. **If 6's baseline changes, the 8 h → 12 floors anchor must be recomputed.** This GDD's anchor is computed under **6's current implementation**. **Recorded, no backfill** — it is 6's defect. (**Note: 6 has no `X5` label**; the old text mis-cited it as "system 6's X5", corrected here.)

**X8 — System 11's OQ5 (conditional `ilvl` defense) and chest item count (its OQ2) are undecided.**

**After R9 this system no longer calls `openChest`**, so chest item count affects only **21**'s display and F5's `bagDelta` expectation, not this system's structure. **Recorded, forwarded to 21.**

**X9 — System 16 needs a new `progression.lastFailureAxes: DiagnosisScalar | null` field.** (Found 2026-12-10; **type corrected 2026-12-12 from `Leg[]` to the full scalar**)

User ruling "16 persists the last axis". **16's GDD has not landed this field**; its `progression` slice currently has only `floor` / `consecutiveBossLosses` / `checksThisAbsence` / `cleared`.

**Why a scalar, not `Leg[]`**: storing only the axes lets morning 6 name the axis but **not the gap** — and 21's diagnosis line is "`✕` + axis + gap"; without `gap` and `unit` only half a line can be printed (17 F4's "a consumed gap must carry its `unit`"). Storing `DiagnosisScalar` makes both paths (this absence's loss / last absence's loss) produce the same shape.

**Places to backfill**:

| Location | Change |
|---|---|
| 16's `progression` slice definition | add `lastFailureAxes: DiagnosisScalar \| null` |
| 16's `recordOfflineCheck` | write on `passed=false` (caller passes `diagnose`'s scalar, or 16 calls 17); clear on `passed=true` |
| 16's Tuning Knobs / Dependencies | declare it depends on 17's `DiagnosisScalar` type |
| System 1's migration chain | default for the new field (old save → `null`) |

**This system (18) only reads this field, never writes.** If 16 refuses to add it, this system's R7a degrades to "when this absence has no loss, `failedAxes = null`" — E12's second absence would say "stuck" with no reason.

**X10 — System 19 must stamp "items admitted during an absence" `carriedOver`.** (Found this session, 2026-12-11)

19's provenance rule: `pickedAt == currentSessionId ? thisSession : carriedOver`, `thisSession` is **1.0 essence/item**, `carriedOver` is **0.005/item**. If 18's absence's 60 admitted items are stamped `thisSession`, a single manual dismantle yields ≈ **60 essence** — while F5 proves one 8 h absence's **passive** essence expectation is **0.41** (a 41% chance of 1). That is "offline admission = a free essence farm", Pillar 6 (grinding cannot reach the answer) broken directly on the offline path.

**18 does not write `pickedAt` itself** (C-4: 19 is the sole writer of `bag`). But it **requires 19 to treat "the whole absence" as one closing session on the absence path**: items `admit`ted during an absence all get `carriedOver`, not `thisSession`. **Backfill**: 19's R3/R5 + AC add "absence-sourced items have `provenance = carriedOver`".

**X11 — System 11's Boss chest has a single `pending` slot and overwrites.** (Found this session, 2026-12-11)

11's `Chest` and `pending: Chest | null` hold **one** Boss chest. But one 8 h absence **passes Boss 5 and Boss 10**, and the second `pending` write overwrites the first, while the first's `eventId` is assigned and never consumed — **silently losing one Boss chest**, violating Pillar 1 (nothing lost).

**User ruling (2026-12-11, Q2): record it in 18 as a blocking defect against 11; this GDD does not change 11.** **Backfill**: 11 expands `pending` to a queue (or flushes to `chests.queue` immediately on each Boss pass), through system 1's migration chain. Until then, 18's ACs on "multiple Boss passes" are marked **BLOCKED on 11**.

**X12 — System 20's synchronous boot path conflicts with the "loading state".** (performance-analyst 2026-12-11)

20's R13 specifies the boot order **synchronous**: `load → absent → simulate → present → world`. Yet §Visual/Audio says "over 100 ms needs a loading state provided by 21" — **the synchronous path has no frame to render it**. This is a contract conflict between 18 and 20, not something this system can fix alone. **Backfill**: 20 decides "present first, then fill world async" or "accept one longer white screen"; 18 only declares the worst-case duration bound (AC30). **Recorded, to be measured at vertical slice.**

**X13 — System 10 needs a per-second primitive `advanceOneSecond`.** (full review, systems-designer 2026-12-12)

R3 requires "one room = 110 ticks", but 10 only has `stepFloor(input) -> FloorResult`, resolving a whole room and returning elapsed seconds, **with no per-second entry point**. Both literal implementations are broken: calling `stepFloor` 110 times per room (undefined in 10, re-running encounters), or once per room (the per-second loop is fictitious, and **a chest's 2160 boundary can fall between the multiple `allocEvent` calls inside one encounter, leaving cursor order undefined**).

**Backfill**: 10 adds

```
advanceOneSecond(floorInput) -> {
  floorInput',            # walking progress / roomsDone / cursor
  events: CombatOutcome[], # at most one: this second resolved an encounter
  elapsedSec: int,        # normally 1; on an encounter end = ceil(tMs/1000)
  blocked: boolean,       # the Boss check failed
  bossDiagnosisInput: BossDiagnosisInput | null   # see X17
}
```

and writes down "**when a chest boundary falls inside an encounter, schedule it before that encounter's first `allocEvent`**" — the online loop and 18 must share the rule (R2a). **F4's "iteration count" becomes "simulated seconds".**

**X14 — System 11 needs `accumulateChests(chests, cursor, dueCount)` as the sole writer.** (lead-programmer 2026-12-12)

11 has only `scheduledChests(...) -> int` (counts due chests) and **no function that appends to `chests.queue`, assigns `eventId`, or draws `tier`**; AC36 forbids 18 writing `chests.`. Chest accumulation therefore **has no assignable writer**.

**Backfill**: 11 adds

```
accumulateChests(chests, cursor, dueCount) -> { chests', cursor' }
```

calling `allocEvent` in order, `weightedPick` for the tier, respecting `CHEST_CAP − alreadyHeld`. 18 calls it once per boundary with `dueCount = scheduledChests(t, alreadyHeld) − chestsScheduled`. **18's R2 step 1, Interactions, Dependencies and AC24/25 are renamed accordingly** (`stepChests` was a ghost symbol, removed 2026-12-12).

**X15 — System 13 needs `applyOverflow(essence, n, provenance) -> essence'` as the sole writer.** (lead-programmer 2026-12-12)

13 exports only the pure `overflowYield(acc, n) -> {essence, remainder}` and **no function returning a new `essence` slice**; R1/AC36 forbid 18 writing `essence.`. 18 is therefore **forced to write a field it is not allowed to write**.

**Backfill**: 13 adds `applyOverflow(essence, n, provenance) -> essence'` (internally `value += e; accumulator = r`; `provenance` selects the rate). Same precedent as 16 adding `walkStep` for `floor`. `overflowYield` stays pure and callable inside 13.

**X16 — System 21 must read `outcome.failedAxes` instead of `present()`'s third argument.** (game-designer + lead-programmer 2026-12-12)

21 R1's signature is `present(outcome, queue, diag: DiagnosisScalar | null)`, but **no system produces that `diag`** (18 returns only outcome + diagnoses). The 2026-12-12 decision is to **put the scalar inside the outcome** (R7 already is `DiagnosisScalar`).

**Backfill**: 21 R1 becomes `present(outcome: AbsenceOutcome | null, queue: Chest[])`, the diagnosis line reads `outcome.failedAxes`, and the third parameter is removed. 21's R4 sentence table is unaffected (six values unchanged).

**X17 — System 10 must carry back `BossDiagnosisInput` and `xpReward`.** (lead-programmer 2026-12-12)

17's `BossDiagnosisInput` needs four parts — `{build: SubmittedBuild, bossDef, outcome: BossOutcome, tuning}` — and 18 holds only `submittedBuild.block`, so it **cannot construct it**. `grantXP` also needs `gain`, but `CombatOutcome` has no `xpReward`.

**Backfill**: 10 carries `bossDiagnosisInput` in `advanceOneSecond`'s return (X13; 10 already holds build/bossDef) and adds `xpReward` on `encounters[i]` (from 4's `EnemyRow`). 18 only passes them through.

**X18 — System 20 must provide two things: the 60 s gate exists, the `session` cumulative absence seconds do not.** (economy-designer + lead-programmer 2026-12-12)

20 R13's `absent > ABSENCE_THRESHOLD_SEC` is already fact (18's E1 therefore never fires on the production path; AC27 is reachable only through 22). **What is missing is R2a's chest origin**: `scheduledChests` must receive the **saved cumulative absence seconds**, not this absence's local `t`, else two 4 h absences give 12 chests while one 8 h gives 13 (short returns punished, and AC4's parity broken).

**Backfill**: 20's `session` slice records a cumulative absence-second count (or `simulate` takes an `absentSecTotal` parameter), and 20 R13 step 3 passes it. **18 does not depend on 20** (the index forbids 20 ← 18); it only declares this input contract.

**X19 — Systems 11 and 19: chest items' provenance must price by absence.** (economy-designer 2026-12-12; user ruling "chests price by absence provenance")

This is a **larger and recurring** Pillar 6 hole than X10. 21 calls `openChest → admit` in the **current session**, so 19 stamps `currentSessionId` → `thisSession` → 1.0/item. After clearing, combat drops stop but chests still accumulate to the 18 h cap: **30 chests ≈ 45 items = 45 essence / 18.5 h** (2.4/h against a passive 0.44/h, 5.5×), **indefinitely, with zero play, after `cleared = true`**.

**Backfill**: 11's `Chest` records `createdAtSession: int` (the session in which it accumulated); 21 passes "which session this chest belongs to" to 19; 19 decides `chest.createdAtSession == currentSessionId ? thisSession : carriedOver`. **Through system 1's migration chain** (old saves' `Chest` has no such field → `carriedOver`, fail-closed). **Until then, F5's "essence ≈ 0.41" holds only for combat drops, not chests** — this must be in the ACs' BLOCKED annotation.

## Acceptance Criteria

**58, in 11 groups** (raised from 52 on 2026-12-12: AC1/9/13/24/25/29 corrected + AC53–58 added). Marked 〔Unit〕 are pure-function tests (offline, no DOM); 〔Integration〕 need at least 6 and 16's real implementation; 〔Replay〕 need a two-run comparison. 〔Static〕 are source scans (AC2/8/36–41/50), not running the game. 〔Advisory〕 is AC30 (performance) and **does not count toward the MVP pass rate**. Those marked **BLOCKED** wait for upstream backfill: AC1 (online loop), AC47/49 (X9), AC51 (X10), AC52 (X11), AC56 (X13), AC57 (X14), AC58 (X19).

### Group A — Purity and replay (the core of this system)

1. **GIVEN** the same `(state, elapsedSeconds, tuning)`, **WHEN** `simulate` is called twice consecutively, **THEN** the two `state'`, `outcome` and `diagnoses` are deeply equal (the purity half is verifiable without the online loop). **Bit-identical to the online loop** is a separate AC55.〔Unit〕〔Replay〕
2. **GIVEN** a full implementation of system 18, **WHEN** its source is statically checked, **THEN** it contains no `Math.random`, `Date.now`, `performance.now`, `new Date`.〔Static〕
3. **GIVEN** one 8 h absence, **WHEN** run once in Node and once in the browser, **THEN** `state'` and `outcome` are bit-identical (no platform deps).〔Unit〕
4. **GIVEN** one 6 h absence (`elapsedSeconds = 21600`, the real ceiling after D-3), **WHEN** split into two 3 h absences (the split point on a whole multiple of `CHEST_INTERVAL_S = 2160`, or the caller carrying the sub-chest second remainder (X18); the first does **not** exhaust `checksThisAbsence`; `submittedBuild` unchanged between) called, **THEN** the final `floor`, `cleared`, `consecutiveBossLosses`, `rng.cursor` equal a single 6 h. **`checksThisAbsence` excluded** (16 zeroes per absence). **Two boundaries where it does not apply**: (a) the first exhausts `checksThisAbsence` (OQ1); (b) the split is not on a 2160 multiple and no remainder is carried — `floor(10800/2160)` twice = 8 chests vs 10 for one 6 h, so `cursor` cannot be equal. **After D-3 the old "one 8 h / two 4 h" no longer holds**: 20 clamps one 8 h to 6 h (21,600 s simulated), while two 4 h absences each simulate 14,400 s (28,800 s total) — the world time differs, so they must differ (AC55's note). What is split must be the **clamped** duration.〔Integration〕〔Replay〕

### Group B — C-3 call order

5. **GIVEN** an absence with one Boss loss, **WHEN** the full call sequence is recorded, **THEN** it matches `6 → 8 → 10[15] → 17 → 16 → 9 → 7 → 19`'s relative order (within a floor), and `resolveBoss` is triggered by 10, 18 only consuming the result.〔Integration〕
6. **GIVEN** one absence (at most one loss, 16 R3), **WHEN** `diagnose`'s call count is checked, **THEN** it equals the loss count (0 or 1), **not** 3 (the old text wrote "3 losses per absence", conflicting with 16 R3).〔Integration〕
7. **GIVEN** an encounter ends, **WHEN** calls are recorded, **THEN** `onCombatResult` is before `admit`, and `admit` before `applyOverflow`.〔Integration〕
8. **GIVEN** system 18's implementation, **WHEN** `cursor` assignments are searched, **THEN** there is no hand-written `cursor + n`; all via `allocEvent`.〔Static〕

### Group C — Absence anchor table (numerical)

9. **GIVEN** `floor = 1`, `cleared = false`, `submittedBuild ≠ null`, `consecutiveBossLosses = 0`, `checksThisAbsence = 0`, empty bag, `rng.cursor = 0`, 20 s/encounter, `elapsedSeconds = 28800` (8 h), **WHEN** simulated, **THEN** `floor = 13`, `floorsAdvanced = 12`, `stopReason = 'time-expired'`, `roomsDone = 0`, `failedAxes = null`, `lossesAtStop = 0`.〔Integration〕
10. **GIVEN** the same but `elapsedSeconds = 43200` (12 h), **WHEN** simulated, **THEN** `floor = 15`, `cleared = true`, `stopReason = 'floor-cap'`.〔Integration〕
11. **GIVEN** floor 1, every encounter hitting `TIMEOUT_SEC = 60`, `elapsedSeconds = 28800`, **WHEN** simulated, **THEN** `floor = 11`, `floorsAdvanced = 10`, **`roomsDone = 6`**, `stopReason = 'time-expired'` (F1 row 2: `roomTimeSec(6) = 780 ≤ 800 < 950`).〔Integration〕
12. **GIVEN** floor 1, 20 s/encounter, `elapsedSeconds = 29400` (8 h + 600 s), **WHEN** simulated, **THEN** `floor = 13`, `roomsDone = 5` (`roomTimeSec(5) = 590 ≤ 600 < 700`).〔Integration〕
13. **GIVEN** floor 1, `cleared = false`, **`submittedBuild ≠ null`**, 20 s/encounter, an 8 h absence, **WHEN** the Boss check count (`resolveBoss` called by 10) is checked, **THEN** it is exactly **2** (Boss 5 and Boss 10), and both `BossOutcome.passed = true`.〔Integration〕

### Group D — Stop reasons

14. **GIVEN** `submittedBuild = null` and reaching floor 5, **WHEN** simulated, **THEN** `stopReason = 'no-submitted-build'` and `resolveBoss` called **zero** times, `consecutiveBossLosses` unchanged.〔Integration〕
15. **GIVEN** the 5th straight loss and time also runs out, **WHEN** simulated, **THEN** `stopReason = 'stalled'` (not `'time-expired'`).〔Unit〕
16. **GIVEN** `cleared = true` saved/loaded, then another absence, **WHEN** simulated, **THEN** `stopReason = 'floor-cap'`, `floorsAdvanced = 0`, and `cleared` stays true (the outcome must not flip it).〔Unit〕
17. **GIVEN** `MAX_BOSS_CHECKS_PER_ABSENCE` injected as **2** (non-default, 16's Tuning Knob), `submittedBuild ≠ null`, 8 h of wins, **WHEN** simulated, **THEN** after winning Boss 10 `checksThisAbsence = 2` and `stopReason = 'check-budget'`, `floor = 11`. **At `N = 3` this AC is unreachable** (R2's `resetAbsence` zeroes it; 16's OQ1: the MVP has only 3 checks and `check-budget` never becomes an absence outcome), so it **does not gate the MVP** and only runs with `N = 2` injected.〔Unit〕
18. **GIVEN** a Boss loss and `consecutiveBossLosses` goes 0→1, **WHEN** simulated, **THEN** `stopReason = 'boss-lost'`.〔Unit〕
19. **GIVEN** all six `stopReason` values, **WHEN** the F3 priority table is checked, **THEN** each has a row and the order matches F3.〔Unit〕

### Group E — Bag and essence conservation

20. **GIVEN** one absence producing N `drops` (filtered by 9, passed to `admit`), **WHEN** it ends, **THEN** `outcome.bagDelta + outcome.overflowCount = N` (**excluding `filteredOut`**, which takes the essence channel, see F5).〔Integration〕
21. **GIVEN** `bagDelta`, **WHEN** checked, **THEN** `bagDelta ≤ capacity − bagAtStart` (19's `capacity = 60`; the old hard-coded `≤ 60` is vacuous when the bag is non-empty).〔Integration〕
22. **GIVEN** `essenceGained`, **WHEN** compared to 13's `applyOverflow` per-call accumulation (including `remainder` chaining and the `filteredOut` 0.005/item channel), **THEN** equal (this system does not recompute `floor(n/200)`).〔Unit〕
23. **GIVEN** an absence producing 0 drops, **WHEN** simulated, **THEN** `bagDelta = 0`, `overflowCount = 0`, `essenceGained = 0`, and `admit` called zero times.〔Unit〕

### Group F — Chests

24. **GIVEN** `floor = 1`, `cleared = false`, `submittedBuild ≠ null`, `elapsedSeconds = 2160` (exactly one chest, origin `alreadyHeld = 0`), **WHEN** simulated, **THEN** `scheduledChests(2160, 0) − chestsScheduled = 1`, exactly 1 `accumulateChests` call, queue +1, exactly 1 `eventId` assigned (no per-tick re-accumulation), and `openChest` called **zero** times (R9: opening belongs to 21).〔Integration〕〔BLOCKED: X14〕
25. **GIVEN** 3 chests accumulated during an absence, **WHEN** it ends, **THEN** `chests.queue.length` +3, exactly 3 `eventId`s assigned (no double count), and `openChest` called **zero** times. **If the absence still has time left after a Boss loss (team stopped), chests are still batch-scheduled over the whole span (tail)** (11 R1; E17: the tail is independent of the stop reason).〔Integration〕〔BLOCKED: X14〕
26. **GIVEN** the chest queue is at cap 30, **WHEN** simulated for 100 more chest-durations, **THEN** the queue stays at 30, zero new `eventId`s are assigned, and `elapsedUsed`, `floor`, `essenceGained`, `bagDelta`, `overflowCount` are field-for-field equal to the same input's no-chest baseline.〔Integration〕

### Group G — Clock and boundaries

27. **GIVEN** `elapsedSeconds = 0`, **WHEN** simulated, **THEN** zero ticks, zero advancement, `outcome.elapsedUsed = 0`, and `resetAbsence` called **zero** times (E1).〔Unit〕
28. **GIVEN** `elapsedSeconds = -1`, **WHEN** simulated, **THEN** throws `TypeError('absence-seconds-negative')`.〔Unit〕
29. **GIVEN** `elapsedSeconds = 604800` (**a defensive input beyond the contract**: 20 clamps to 21600, see E13) from floor 1, **WHEN** simulated, **THEN** `elapsedUsed ≤ (FLOOR_COUNT − floor + 1) × (ROOM_COUNT×ROOM_S + ENCOUNTER_COUNT×TIMEOUT_SEC)` (F4's **formula**, not growing with absence length): `TIMEOUT_SEC = 60` → 42,000; `TIMEOUT_SEC = 120` → 51,000. **Assert the formula, not the constant 42,000** (2026-12-12: `TIMEOUT_SEC` is a data file with safe range 20–120, so 42,000 holds only at 60).〔Unit〕
30. **GIVEN** a 168 h absence, **WHEN** timed on **the specified target hardware** (desktop Chrome mid-range: ~4 cores / 8 GB; low-end Android: ~2 cores / 3 GB), **THEN** `simulate` returns within desktop **< 100 ms**, low-end mobile **< 450 ms**. **This is an advisory performance target, not a pass gate for offline logic**; if low-end exceeds 450 ms, 20's boot path decides whether to go async (X12). **Hardware models must be in the test record**, else the AC is not reproducible.〔Advisory〕
31. **GIVEN** each absence start, **WHEN** calls are recorded, **THEN** `resetAbsence` is called exactly once, before the first advancement (when `elapsedSeconds > 0`).〔Integration〕

### Group H — Errors and corruption

32. **GIVEN** `rng.cursor` makes `allocEvent` throw `RangeError('rng-cursor-exhausted')`, **WHEN** simulated, **THEN** the exception propagates, `cursor` unchanged, no retry, no wraparound.〔Unit〕
33. **GIVEN** save `floor = 16` (corrupt), **WHEN** `simulate` is called, **THEN** it throws `RangeError('save-floor-out-of-range')`, returns no `outcome`, and leaves the save unmodified (E10). `stopReason` stays a **closed six-value set**; no seventh value is added.〔Unit〕
34. **GIVEN** a single `permastunned` encounter, **WHEN** simulated, **THEN** it consumes **60 s** (`tMs = timeoutMs`, not 0 s), continues to the next, `onCombatResult` still called (but no drops) (E5).〔Integration〕
35. **GIVEN** offline advancement turned off by the player, **WHEN** the caller does **not** call `simulate`, **THEN** `simulate`'s return type is always `{state', outcome, diagnoses}` and **can never be `null`** (E16).〔Unit〕 **"21 shows road stood still" belongs to 21's own test** (18 renders nothing).

### Group I — Non-overreach

36. **GIVEN** system 18's source, **WHEN** field mutations are searched (`attempt.value =`, `.accumulator =`, `cursor++`, `cursor +=`), **THEN** none exist; **the only permitted write shape is `draft.<slice> = ownerFn(draft.<slice>, …)`** (assigning upstream's returned slice back into the draft, R10). **The old wording "no direct writes to `progression.` / `essence.`" is unsatisfiable** — R10's mutable draft necessarily assigns whole slices (2026-12-12, creative-director).〔Static〕
37. **GIVEN** system 18's source, **WHEN** `consecutiveBossLosses` is searched, **THEN** no assignment, read-only.〔Static〕
38. **GIVEN** system 18's source, **WHEN** the assignment pattern `/\bpassed\s*=(?!=)/` is searched, **THEN** no match (reads and parameter passing are allowed); `passed` comes only from 10's `bossDiagnosisInput.outcome.passed` (X17).〔Static〕
39. **GIVEN** system 18's source, **WHEN** `/(CORROSION|corros|ONSET)/i` is searched, **THEN** no match; and **`advanceOneSecond`'s input carries `floorInput` (this floor's seconds used) only, with no per-second corrosion arithmetic in 18**. **Corrosion belongs to system 10** (the old "passes `CORROSION_ONSET_SEC` to 10" was wrong; the constant is 10's own).〔Static〕
40. **GIVEN** system 18's source, **WHEN** `Math.pow`/`Math.log`/`Math.sqrt`/`Math.exp` are searched, **THEN** no match.〔Static〕 **"No floating point" is a separate AC40b〔Unit〕**: assert `Number.isInteger(...)` on every numeric output field (grep cannot detect floating point, 2026-12-12).
41. **GIVEN** `simulate`'s return, **WHEN** `outcome`'s key set is checked, **THEN** it is exactly R7's 10 fields (no per-floor records, no `Diagnosis` array); the full `Diagnosis` lives only in the top-level `diagnoses[]` (0–1 items).〔Unit〕

### Group J — Diagnosis seam

42. **GIVEN** one absence (at most one loss, 16 R3), **WHEN** `outcome.failedAxes` is checked, **THEN** it equals that loss's `DiagnosisScalar`, including `axis` and `unit` (not a trimmed `{axes, gap}`).〔Integration〕
43. **GIVEN** one absence with zero losses and `stopReason ≠ 'stalled'`, **WHEN** `outcome.failedAxes` is checked, **THEN** it is `null`; 21 does not show a failure-reason block.〔Unit〕
44. **GIVEN** one absence's `stopReason = 'boss-lost'`, **WHEN** `diagnose`'s input is checked, **THEN** it is the `bossDiagnosisInput` carried back by 10's `advanceOneSecond` (containing that one `BossOutcome`), not another floor's.〔Integration〕〔BLOCKED: X17〕
45. **GIVEN** an absence returns `diagnoses`, **WHEN** checked, **THEN** its length is **at most 1** and, when present, it is the full `Diagnosis` of the one loss; mutating `diagnoses` **does not affect** any `outcome` field.〔Unit〕
46. **GIVEN** one absence's `stopReason = 'time-expired'`, **WHEN** `outcome.failedAxes` is checked, **THEN** it is `null` (time out is not a loss).〔Integration〕
47. **GIVEN** `progression.lastFailureAxes` is non-empty and this absence has zero losses, `stopReason = 'stalled'`, **WHEN** `outcome.failedAxes` is checked, **THEN** it equals `lastFailureAxes` (R7a).〔Integration〕〔BLOCKED: X9〕
48. **GIVEN** this absence has a loss **and** `lastFailureAxes` is also non-empty, **WHEN** `outcome.failedAxes` is checked, **THEN** take **this** one, not the persisted.〔Unit〕
49. **GIVEN** a `passed=true` Boss check, **WHEN** the absence ends, **THEN** `progression.lastFailureAxes` is cleared (by 16; 18 only reads).〔Integration〕〔BLOCKED: X9〕
50. **GIVEN** system 18's source, **WHEN** `/lastFailureAxes\s*=(?!=)/` is searched, **THEN** no match (reads and parameter passing are allowed); C-4: 16 is `progression`'s sole writer.〔Static〕

### Group K — Upstream obligation regression (cross-system; BLOCKED until backfill)

51. **GIVEN** one absence admitting n items (`bagDelta`), **WHEN** these items' `pickedAt` and `provenance` are checked, **THEN** all are `carriedOver` (not `thisSession`), and dismantling one yields only 0.005 essence (after 19's X10 backfill). **Currently BLOCKED: 19 has not landed absence provenance.**〔Integration〕〔BLOCKED: X10〕
52. **GIVEN** one 8 h absence passes Boss 5 and Boss 10, **WHEN** it ends, **THEN** `chests` holds **two** Boss chests (no overwrite), each `eventId` consumed once by 21. **Currently BLOCKED: 11's `pending` has only one slot.**〔Integration〕〔BLOCKED: X11〕
53. **GIVEN** a save with `submittedBuild = null`, `floor = 1`, `cleared = false`, `elapsedSeconds = 28800` (8 h), **WHEN** simulated, **THEN** the team advances normally (`floor > 1`) and `stopReason ≠ 'no-submitted-build'` (no Boss floor reached), `consecutiveBossLosses` unchanged. **This is R5's guard's counterexample**: the old pseudocode stopped on tick 1.〔Integration〕
54. **GIVEN** a Boss loss taking `consecutiveBossLosses` 0→1 (below `STALL_THRESHOLD`) with plenty of `elapsedSeconds` left, **WHEN** simulated, **THEN** `resolveBoss` is called **once**, `elapsedUsed` stops at the loss, and `stopReason = 'boss-lost'` (`blockedThisAbsence` in effect). **At most one loss per absence** (R6 / 16 R3).〔Unit〕
55. **GIVEN** the same initial save, **WHEN** one 8 h absence and the online loop are each run for 8 h (the online loop driven per second by `advanceOneSecond`), **THEN** their `rng.cursor`, `floor`, `roomsDone`, `chests.queue.length`, bag item count and `essence` are field-for-field equal. **A chest boundary falling inside an encounter must be among the cases** (R2a's rule).〔Replay〕〔BLOCKED: X13 / online loop not implemented〕
56. **GIVEN** an absence where a `2160` boundary falls inside an encounter's duration, **WHEN** simulated, **THEN** that chest's `accumulateChests` call is ordered **before** that encounter's first `allocEvent`, and the chest's `eventId` in `chests.queue` is less than the encounter's. **If the boundary falls inside the encounter but is scheduled after it, this AC fails.**〔Unit〕〔BLOCKED: X13〕
57. **GIVEN** system 18's source, **WHEN** `chests.queue.push` / `chests.queue =` / direct `allocEvent` calls and `essence.value` / `essence.accumulator` assignments are searched, **THEN** no match; all chest and essence writes go through `accumulateChests` / `applyOverflow`'s return values.〔Static〕〔BLOCKED: X14 / X15〕
58. **GIVEN** a save with `cleared = true`, an empty chest queue, `elapsedSeconds = 2160` (exactly one chest), **WHEN** 21 opens that chest and admits the item, **THEN** the item's `provenance = 'carriedOver'` (not `'thisSession'`) and dismantling it yields 0.005 essence (after 19's X10 + X19 backfill). **Currently BLOCKED: 11's `Chest` has no `createdAtSession`.**〔Integration〕〔BLOCKED: X19〕

## Open Questions

**OQ1 — Split-absence vs one-absence equivalence; AC4 claims it but it is unverified.**

AC4 says "two 3 h = one 6 h" (after D-3; the old "two 4 h = one 8 h" is void because 20 clamps an 8 h absence to 6 h). But `resetAbsence` zeroes `checksThisAbsence` at the second absence's start (16 AC31) — so two 3 h absences get **one more check budget**. If the 6 h used all 3 checks, the split gives 6.

**This is not something this system can decide**: it is a direct consequence of "absence boundaries are defined by player sessions". **Suggested handling**: narrow AC4 to "holds when `checksThisAbsence` is not exhausted". **Pending 16's OQ1 conclusion** (`N = 3` ineffective in MVP).

**Blocking?** Not implementation; the wording of AC4.

**OQ2 — `roomsDone`'s semantics may be misused in 21's hands.**

E6 already records: `roomsDone` counts walking only, not encounters. If 21 makes it a progress bar, the player sees "room 6/20" but 800 s have elapsed.

**This system's stance**: report truthfully, do not correct. **But if 21's UX makes misuse inevitable**, this system should additionally report `floorElapsedSec` (time used this floor) so 21 can compute true progress. **This is an optional field extension, decided when 21 is designed.**

**Blocking?** Not 18; 21's progress expression.

**OQ3 — Decided (2026-12-10): 16 persists `lastFailureAxes`, this system's R7a reads it.** The original question "after 5 straight losses the second night is immediately `stalled` but has no reason to report" is backfilled by X9. **16's GDD has not landed this field** — this is X9, the only defect in this GDD that **requires another system to change its save structure**.

**OQ4 — Are 42,000 ticks really fast enough on the main thread? (premise corrected 2026-12-11)**

AC30 wants desktop < 100 ms / low-end mobile < 450 ms, still to be measured. **But the old "9 million steps" estimate was wrong**: system 6's F3 uses a **binary search O(log)** for `ttk`/`ttd` (`combat-resolution.md:336`), **not per-millisecond stepping**. So 150 encounters cost `150 × log(60000) ≈ 150 × 16` judgments, not 9 million steps.

**The real cost is elsewhere**: if each tick **deep-clones** `GameState`, cost explodes linearly with the clone count; holding a local draft and materializing one new object on return needs only one clone. **This is the source of R10's "pure ≠ clone every tick" constraint**, now written into Detailed Design.

**Four performance numbers are mutually exclusive and none has a harness (2026-12-12 correction)**: this document's `~7.6 ms`, AC30's `< 100 ms`, `game-concept.md`'s `200–800 ms`, and system 1's "~220 ms per `structuredClone` step" — a 900× spread on the same operation. **The largest missing cost is 6's `events[]`** (up to ~1,257 objects per encounter × 150 ≈ 188k) plus affix derivation. **A realistic desktop estimate is 20–50 ms, low-end mobile 60–250 ms** (inside 450, outside 100). **All four numbers are marked `unverified` until a harness exists**; AC30 therefore stays advisory and must not be treated as an acceptance constant.

**Handling**: AC30 is advisory (does not block 18's logic); hardware models go in the test record. If low-end exceeds, 20 decides whether to go async (X12).

**Blocking?** Not design; the 20 decision of "whether async is needed".

**OQ5 — Would `permastunned` make F1's `Σ` become 2,200 s on an extreme floor? (corrected 2026-12-11)**

**It cannot become 2,200 s.** System 6's `permastunned` returns `tMs = timeoutMs = 60 s` (its E6/AC44), not 0. So even if a floor's 10 encounters are all `permastunned`, that floor's duration is still `2,200 + 10×60 = 2,800 s` (the upper bound), not the lower. **The old OQ5's "all permastunned → 2,200 s" reasoning rested on the wrong 0 s assumption** and is void. F1's `Σ` is still necessary (it makes `floorTimeSec` a function of `battles.tMs`), but the lower bound is `2,210 s` (at least 1 s per encounter), not 2,200.

**No action needed.**

**OQ6 — Is `failedAxes` taking one loss in line with player expectation? (voided 2026-12-11)**

**At most one loss per absence** (16 R3, user ruling Q1), so "two losses with different reasons" **cannot occur in this MVP**, and this OQ is void. If Alpha's 100 floors allow multiple offline losses, reopen this under R11's extended semantics.

**OQ7 — Chest items' provenance (X19) changes "come back and open chests", which is a design trade-off, not a pure fix.**

"Absence-born chests price by absence provenance" was ruled on 2026-12-12. Its consequence must be owned: **a chest was a reward for coming back**; priced at `carriedOver` (0.005/item), 30 chests ≈ 0.15 essence — from "45 free" to "almost nothing". That is the direction Pillar 6 wants, but it also makes **chests nearly zero output in the essence economy**, while their other value (gear, affixes) is untouched.

**To verify**: if chests' gear value alone is enough, the "0.15 essence" loses nothing; if players complain that opening chests gives no essence, the chest's value proposition needs restating (belongs to 11/21's UX, not 18).

**Blocking?** Not 18; until X19 is backfilled, F5's essence numbers hold only for combat drops.

## Changelog

**2026-12-12 post-review revision ( `/design-review full`, NEEDS REVISION → this revision ).** Seven specialists (systems-designer / game-designer / economy-designer / qa-lead / performance-analyst / lead-programmer + creative-director). **Four user rulings**: **Q1 system 10 adds the per-second primitive `advanceOneSecond`** (online and offline share it, so parity is guaranteed by one function); **Q2 `AbsenceOutcome.failedAxes` is 17's `DiagnosisScalar` directly** (21 drops `present()`'s third parameter); **Q3 chest items price by absence provenance** (11 records `createdAtSession`; plugs a Pillar 6 hole larger than X10); **Q4 F4 parameterizes `TIMEOUT_SEC`** (injected, with both 42,000 and 51,000 stated). On that basis 13 blocking + 13 recommended items were changed:

1. **R3 clock primitive**: `stepFloor` → 10's `advanceOneSecond`; "a chest boundary inside an encounter schedules before that encounter's first `allocEvent`" written down; F4/AC29 move from "iteration count" to "simulated seconds"; primitive calls bounded at 450 (not 42,000). **X13**.
2. **R6 termination state machine**: loop predicate gains `∧ NOT blockedThisAbsence`; R2 step 7 sets it and breaks on a loss; invariants gain "at most one loss per absence, `floor` written exactly once per advance". AC54 added.
3. **R5 Boss-floor guard**: `submittedBuild === null` **∧ reached a Boss floor**; the old pseudocode would stop every new save on tick 1, silently voiding 8 h. AC53 added.
4. **`floor` double advance**: R2 step 5 calls `walkStep` only when `floorCleared ∧ NOT reachedBoss`; Boss floors advance via `recordOfflineCheck`.
5. **Chest write contract**: removed the ghost `stepChests` (11 defines only `scheduledChests`), replaced by `scheduledChests` + **`accumulateChests` (X14, new sole writer)**; R2 step 1 / Interactions / Dependencies / AC24/25 synced; R2a phase 1 gains the "boundary inside an encounter" rule. **The tail runs unconditionally** (E17).
6. **Essence write contract**: `overflowYield` → **`applyOverflow` (X15, new sole writer)**; F5 synced.
7. **Diagnosis seam**: R7's `failedAxes` becomes `DiagnosisScalar | null` (gaining `axis`/`unit`, plus `lossesAtStop`); X9's `lastFailureAxes` changes from `Leg[]` to the scalar; **X17** (10 carries back `BossDiagnosisInput` and `xpReward`); **X16** (21 reads `outcome.failedAxes`). `diagnoses[]` becomes a separate return value (AC45 synced).
8. **XP seam**: `grantXP` **only on `win`/`retreat`**, `gain` from 10's `encounters[i].xpReward`.
9. **F5 recompute**: filtering per each band's own preset (**38.75 filtered / 103.75 admitted / n ≈ 82.5**, not the old 44/98/82); **"essence expectation ≈ 0.41"** (the accumulator is persistent and quasi-uniform, not "usually starts at 0"); `bagDelta`/`overflowCount` explicitly "combat drops only, no chests".
10. **F1 bounds**: per-floor lower bound **2,210**, `roomTimeSec` upper bound **2,740**, per-run **33,150 – 42,000** (not 2,200/2,800/33,000).
11. **F4 parameterization**: `TIMEOUT_SEC` becomes injected (safe range 20–120) with both 42,000 and 51,000 stated; `MAX_EVENTS_PER_ENCOUNTER` attributed to "10 R4 + 9 F3"; AC29 asserts the formula.
12. **AC repairs**: AC1 loses its embedded parity half (now AC55); AC4 gains two non-applicable boundaries ("split on a 2160 multiple, or carry the chest remainder"); AC9's `clear` state replaced with concrete preconditions; AC13 adds `submittedBuild ≠ null`; AC17 only runs with `N = 2` injected (unreachable at `N = 3`); AC24/25/26 get concrete symbols and assertions; AC33 changes from "one of seven" to **throwing `RangeError`** (no seventh value, E10); AC35/41 become 〔Unit〕; AC36 becomes "the only permitted write shape is `draft.<slice> = ownerFn(...)`" (creative-director: the old wording was unsatisfiable); AC38/39/40/50's greps become executable regexes and floating point splits into AC40b; **AC53–58 added** (R5 guard / single loss / online parity / chest boundary inside an encounter / non-overreach grep / chest provenance). Count **52 → 58**.
13. **Economy rulings**: **X19** (chest items price by absence provenance; 30 chests ≈ 45 essence/18.5 h — larger and recurring, refuting X10's "only hole" claim); **X18** (20 supplies cumulative absence seconds as the chest origin, else two 4 h = 12 chests ≠ one 8 h's 13); `elapsedUsed` and `lossesAtStop` enter the UI table.

**External obligations (new/changed, this file unchanged)**: 10 adds `advanceOneSecond`, `encounters[i].xpReward` and `bossDiagnosisInput` (X13/X17); 11 adds `accumulateChests` and `Chest.createdAtSession` (X14/X19); 13 adds `applyOverflow` (X15); 21 drops `present()`'s third parameter (X16); 20 supplies cumulative absence seconds (X18); 16's `lastFailureAxes` changes type (X9).

**Still open (recorded)**: `systems-index.md` row 18 is stale ("50 ACs", "roomsDone 7", "12 upstreams" → actually 58 / 6 / 13); the registry's `simulate` note "Returns null" and `absenceOutcome`'s `elapsedSeconds` field name need regeneration; OQ4 (four mutually exclusive performance numbers, no harness).

**2026-12-10 created.** This GDD was authored section by section by `/design-system offline-simulation`. Four existing decisions came from the user's Phase 2 rulings: whole-second ticks, report `roomsDone` at half-floor, 17 called each time but the outcome carries only the last, auto-open chests at the end.

**Recomputed literals**: 8 h → floor 13 (12 floors); 12 h → `floor-cap`; 60 s/encounter → floor 11, `roomsDone = 6` (corrected from 7 on 2026-12-11, counting room encounters); 42,000-tick bound; `maxEvents = 450` (corrected from 1,050 on 2026-12-11). All verified in Python, not estimated.

**2026-12-11 post-review revision ( `/design-review full`, MAJOR REVISION NEEDED → this revision ).** The user ruled three things: **Q1 align to 16 — at most one loss per absence**; **Q2 Boss-chest single slot recorded only as a blocking defect against 11, 11 unchanged**; **Q3 10 calls 15 inside `stepFloor`, 18 only consumes the result**. On that basis, 14 blocking + 5 recommended items were changed:

1. **Loss count**: R7/R7a/R11 → single loss; E12 → "across absences"; AC5/6/42/44/45 rewritten; OQ6 removed. The concept's "N consecutive-pass check budget" and "loss count" are two axes.
2. **Player Fantasy**: rewritten around "the modal morning", two cases — when the build has not solved the wall, it stops on floor 5 (Pillar 2 is exactly this), and stalling after five nights is a promise, not a failure.
3. **Chests**: changed to **time-ordered, assign increment only, tail after the wall** (R2a/R9) — fixes both the per-tick double count and the cursor-order/parity issue; AC24/25 synced.
4. **F5 economy**: rebuilt with `dropCount` 1–2 expectation (8 h ≈ 142.5 items, not 180); added the `filteredOut → 13` channel; `bagDelta + overflowCount = drops.length`, excluding filtered; `bagDelta ≤ capacity − bagAtStart`; `remainder` chained.
5. **Boss chest**: new X11 (8 h passing two Bosses overwrites the single slot), recorded only as a defect against 11.
6. **provenance**: new X10 (absence-admitted items must be `carriedOver`, else ~60 essence free); recorded as an obligation on 19.
7. **F4**: define `MAX_EVENTS_PER_ENCOUNTER = 3`, bound 450 (not 1,050).
8. **F2**: deleted the wrong counterexample; `grantXP` **unconditionally batchable for `gain ≥ 0`** (the old counterexample stopped one step early).
9. **grantXP signature**: unified to 7's `grantXP(level, xp, unspentPoints, levelCap, gain)`.
10. **F1**: defined `roomsDone`'s encounter accounting (per 10's state table); row 2 `roomsDone = 6` (not 7); row 4 = 5; deleted the impossible `roomsDone = 20`.
11. **`permastunned`**: unified to 60 s (E5/AC34), not 0 s; OQ5 void.
12. **Interface contracts**: `simulate` returns `{state', outcome}` (`null` only at 21's entrance, E16); `resetAbsence(progression)`; `recordOfflineCheck` per event, counters only batchable; F3 changed to "field + this absence's `blocked`" (computable); `diagnose` input constructed from `FloorResult`; consistent with 10 calling 15 (Q3).
13. **AC defects**: AC1 adds online parity (BLOCKED, online loop not implemented); AC16 adds `not cleared`; AC33 handles `'none'`; AC39 removes 18 passing `CORROSION` (belongs to 10); AC30 advisory, names hardware; counts 50→52 (added 51/52 covering X10/X11), 11 groups, deps 12→13; 〔Static〕 labels.
14. **Pure/perf**: R10 states "single return, never clone every tick"; X12 records 20's synchronous boot vs loading-state conflict.
15. Recommended: AC9–13 freeze the tMs profile, 3 upstream obligations get tests, F3 vs 16 priority difference noted, registry stale entries (below).

**External obligations (this file unchanged, recorded)**: 16 add `lastFailureAxes` (X9); 19 stamp absence items `carriedOver` (X10); 11 make the Boss chest a queue (X11); 20 resolve synchronous boot vs loading state (X12); `systems-index.md` C-3 annotate 7/17/15/11 positions (X1); registry's `simulate` return type and stale `onCombatResult` entry need regeneration.
