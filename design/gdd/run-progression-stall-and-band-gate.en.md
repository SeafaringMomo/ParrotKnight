# Run Progression, Stall and Band Gate

> **Status**: Designed (revised per review 2026-12-07; revised again 2026-12-10)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-10
> **Last Verified**: 2026-12-10
> **Design Review 2026-12-07**: **MAJOR REVISION NEEDED** (5 specialists + creative-director). All five blocking structural defects fixed in this revision: missing "time expired" reason, `stalled` absorbing state with no exit, undefined floor-15 loop order, unsupported Pillar 6 claim, and no online/offline mode parameter for check counting. The core intent (a statable stop reason, a detector-not-regulator stall, a boss gate with level as background) holds after repair.
> **Design Review 2026-12-10**: **NEEDS REVISION → revised** (5 specialists + creative-director, `full` mode). All six blocking items fixed: F1's `floor < FLOOR_COUNT` changed to `<=` (else the offline walk stopped at floor 15 before the Boss 15 check - uncompletable offline, and the registry carried the same bug); manual win made fully equivalent to offline win (advances `floor`, sets `cleared`, only `checks` accounting differs); R3's 5th loss now returns `'stalled'` not `'boss-lost'`; added `walkStep()` and constant injection (a missing non-boss advance primitive); AC16's over-claim that `check-budget` is unreachable removed; AC23/24/26 grep `\|` fixed to `|` (the old form is a literal pipe - the gates could never fail). Recommended items also fixed: F3 `bossChecks` now threads `startFloor`, `checks` is clamped, X1's band-0 citation updated to the 2026-12-08 fact, tuning-knob columns unswapped, AC34/AC35 and OQ7 added (stall-window loot farm). **Core intent unchanged, still holds.**
> **Creative Director Review (CD-GDD-ALIGN)**: **CONCERNS 2026-12-07** (Phase 5) — Pillar 2 served by R3 and R5; `N = 3` is a dead rule in the MVP (OQ1, kept at N=3); `lootBand` was wrongly assumed to be Pillar 6's last pillar (OQ2, now DISPROVEN — see below).
> **Implements Pillar**: **declares only Pillar 2** "the road walks itself" — this system owns that road's **stop rules**: when it walks, when it stops, and where. **This system does NOT declare Pillar 6**: it enforces the user ruling "boss is the gate, `level_cap` only caps XP", but Pillar 6's per-band **item-strength** ceiling is **not this system's** — `lootBand` tunes drop **frequency**, not shape (band-1/2 legendary `k_max=4`, PEN 90%, identical to each other; band 0 was narrowed to common/rare on 2026-12-08 - see below); the strength ceiling belongs to systems 3/4/9 and is recorded as **X1 gate**.

## Summary

This system is **the road's stop rules**. It advances no clock and resolves no combat; it answers three questions: **can we still go forward, should we stop, and where are we.**

Three things, in the order they happen:

1. **Progression cap**: at most 3 boss checks per absence (one of Pillar 2's six-row contract).
2. **Stall detection**: the same boss lost 5 times in a row → a **blocking** stop, waiting for the player to take over.
3. **Band gate**: the boss is the **only** threshold for entering the next band; `level_cap` only caps XP, it does not block progression.

It owns the four fields of the `progression` slice (`floor`, `consecutiveBossLosses`, `checksThisAbsence`, `cleared`) and **is their only writer**. The online loop and the offline simulation (18) both call it — **if each grew its own loss counter, the two paths would give different results**.

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions` (4), `boss-build-check` (15), `xp-and-levels` (7, reverse obligation), `offline-simulation` (18, downstream)

## Overview

**"The road walks itself" does not mean "the road walks forever".** How fast it walks, where it stops, and who it waits for — if these three are not written in one place, they scatter into three mutually contradictory defaults.

**The most important finding, stated first**: **in the MVP, `N = 3` is a dead rule.**

The MVP has 15 floors and bosses at 5 / 10 / 15 — **the whole run has exactly 3 checks**. So "at most 3 checks per absence" **never constrains anything in the MVP**: win and you walk to the end (floor 15 is the terminus); lose and the absence ends (see R3).

| Scenario (all wins, from floor 1) | Absence | Floor reached (N=3) | Checks | Stop |
|---|---|---|---|---|
| | 8 h | 13 | 2 | time expired |
| | 12 h | 15 | 3 | cleared (`floor-cap`) |
| | 24 h | 15 | 3 | cleared (`floor-cap`) |
| | 72 h | 15 | 3 | cleared (`floor-cap`) |
| | 168 h | 15 | 3 | cleared (`floor-cap`) |

**This cap was not written for the MVP; it was written for Alpha's 100 floors.** At 100 floors (a boss every 5 floors, 20 of them), a 24-hour absence runs 36 floors = 7 checks, and **`N = 3` immediately becomes the only brake**.

> **Recording this honestly rather than pretending the number is calibrated.** When the concept document wrote "N = 2–3 boss checks per absence", it meant the 100-floor shape. At the MVP's 15 floors it **cannot be tested** — no MVP situation makes it bind. **`N = 2` does bind** (an all-win absence stops after beating Boss 10, with the budget spent), so if Stage A wants to validate this knob, it can only use `N = 2`. See OQ1.

**Second finding**: **the stall detector is almost impossible to trigger within a single absence either.** Because one loss ends the absence (R3), a single absence produces at most 1 loss. So 5 consecutive losses span at least **5 absences**. That is not a defect — the concept calls it a "detector, not a length regulator", and 5 absences is exactly the right scale for "the player came back five times and never fixed the answer".

| Consecutive losses | Absences needed | Meaning |
|---|---|---|
| 1–2 | 1–2 | normal repeated attempts |
| 5 | **5** | five returns without fixing it → stop and wait |

## Player Fantasy

**Positioning `[C] both`**. `Category: Core`, resolving to **Foundation/Infrastructure**: primary `systems-designer`, supporting `gameplay-programmer` (feasibility), `engine-programmer` (offline integration).

**One-line fantasy**: **"While I was away, it walked as far as my loadout could carry it, and then it stopped and waited for me."**

**Player moment**: opening the game in the morning and seeing:

```
It walked to floor 13 overnight, won 2 bosses, ran out of time, and stopped there.
```

rather than "I have no idea how far it got tonight" or "you have been stuck 6 times". **Where it stopped is itself information** — it tells the player "your answer can get this far".

> **The phrase "ran out of time" was added in this revision.** An 8-hour absence from floor 1 advances 12 floors and arrives **on floor 13** (winning Boss 5 and Boss 10; the third boss is at floor 15, not yet reached), and it stops because **the clock** ran out — not a wall, not a loss streak. The old `stopReason` five-value enum had no value for this and could only report `'none'` (= "still advancing"), so this morning message could not be produced at all. **`'time-expired'` belongs to system 18's outcome (see R5 and the 18 interface), not to this system's clockless pure functions** — this system is still pure integer/boolean fields and reads no clock.

**Why this system's fantasy is "stopping correctly" rather than "walking fast"**: speed is system 10's (40 minutes per floor) and system 18's (how to advance). This system's only expression is **where it stops, and why**.

**Trade-offs among the three anchors**:

| Anchor | Kept? | Reason |
|---|---|---|
| "It walks far" | ❌ | Distance is set by system 10's budget |
| **"It stops correctly, and I know why"** | ✅ **primary** | The one thing that belongs to this system and is what Pillar 2 needs to measure |
| "It never stops" | ❌ | Pillar 2 says only boss-loss streaks are blocking; but "never stops" makes waiting the optimal play and hits Pillar 6 |

**What the fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| The reason for stopping must **be statable** | R5's `StopReason` enum |
| The cap must be a **safety net**, not a punishment | deferred type: stops only this absence (user ruling 2026-12-07) |
| The stall must be **blocking** | 5 consecutive losses → the player must take over, or they never learn their answer is wrong |
| `level_cap` must not replace the boss as the wall | user ruling 2026-12-07: the boss is the gate, level is just background |

**What this fantasy does not promise**: it does **not** promise "sleep on it and the wall clears". Pillar 5 guarantees walls only recognise loadouts. This system promises **"no wasted walking, and no pretending to walk"**.

> **An honest limitation.** "Stopping correctly" can express four things in the MVP: **you reached floor 15 and finished it** (cleared), **you lost 5 in a row** (stuck), **you lost a named wall** (`boss-lost`), **time ran out** (stopped halfway, the most common). The fifth, "this absence's check budget is spent" (`check-budget`), **never appears as an absence OUTCOME** - it is not unreachable (`{floor 15, losses 1, checks 3}` derives it) but R3 has already ended that absence with `'boss-lost'`/`'stalled'`. So the MVP's diagnosis really has **four** outcomes, not two: you cleared it, you are stuck, you lost to a named wall, or time ran out. Alpha's 20 walls will give the loss-streak axis real work, but "time ran out" is the most frequent outcome from day one.

## Detailed Design

### Core Rules

**R1 — It is the only writer, and the fields are four.**

```
progression = {
  floor: 1 … FLOOR_COUNT,     # current floor
  consecutiveBossLosses: 0 … STALL_THRESHOLD,   # clamped at the threshold, see R3
  checksThisAbsence: 0 … MAX_BOSS_CHECKS_PER_ABSENCE,
  cleared: boolean,           # true only after beating Boss 15 (see R7)
}
```

`FLOOR_COUNT = 15` (system 4, **derived from the floor-table row count**, not a standalone constant). **The online loop and the offline simulation (18) both call only this system to write these four fields**; any other `losses` counter anywhere is a defect.

> **`cleared` is the fourth field added in this revision.** The three magnitude fields cannot distinguish "on floor 15, Boss 15 alive, should fight again" from "beat Boss 15, cleared" — both are `{floor: 15, …}`. Without `cleared`, `floor-cap` (cleared) cannot be told apart from "stopped on floor 15 awaiting the boss", and a 10-hour absence landing exactly on floor 15 would falsely report "cleared". **The envelope change is recorded as X5 against system 1 (needs system 1's approval).** It takes the slot formerly reserved for `lastBossId` — the latter is provably derivable and needs no persistence (see OQ3).

> **This is systems-index line 30's hard constraint.** "If 15 or 18 each grows its own loss counter, online and offline will give different results". **One of this system's main reasons to exist is to give these two fields a single writer.**

**R2 — The progression cap `N = 3`, and it is a deferred type.**

```
checksThisAbsence >= MAX_BOSS_CHECKS_PER_ABSENCE   # = 3
  → stop this progression (stopReason = 'check-budget'), do not reset, wait for the player
```

**Deferred, not blocking** (user ruling 2026-12-07). Concept line 150 says explicitly that **only 5 consecutive losses are blocking**; the cap is a "safety net" that, when spent, lets the player come back and continue — **not a punishment**.

> **The cap stops "this absence", not "the whole run".** Blocking it would immediately violate Pillar 6's "NOT an absence punishment" — "I'll skip today" would become an artificial wall.

**R3 — One failed boss check ends the absence.**

```
recordOfflineCheck(passed = false)   # offline; manual goes through recordManualAttempt
  consecutiveBossLosses = min(consecutiveBossLosses + 1, STALL_THRESHOLD)   # clamped at threshold
  stopReason = 'boss-lost'
  → this progression ends
```

**Only winning lets you continue to the next floor.** This is not an extra rule, it is a direct consequence of Pillar 5: **failing means the answer is wrong, and walking on would only carry the wrong answer into the next wall**.

> **This rule has a consequence that must be stated: one absence produces at most 1 loss.** So 5 consecutive losses span **at least 5 absences**. See the Overview table.

> **Clamped at the threshold (`min(·, STALL_THRESHOLD)`).** Otherwise a player already at 5 losses who loses again would push `losses` to 6, breaking R1's invariant `[0, STALL_THRESHOLD]`; a pure function cannot rely on "the caller will not call again".

**R4 — `consecutiveBossLosses` is counted per boss instance, and clears on a win.**

```
recordOfflineCheck(passed = true)   → consecutiveBossLosses = 0   # a manual win clears too
```

**Counted per boss instance** (user ruling 2026-12-07). Concept line 157 says "the same boss lost 5 times in a row"; this system implements that literally — and **in this state machine "per instance" and "per floor" are the same thing**, see below.

> **No `lastBossId` is needed, and no separate "clear on boss change" rule either.** The invariant guarantees that when `consecutiveBossLosses > 0` the team is on some boss floor and is losing on that wall (a loss leaves `floor` unchanged, R3); and **the only path to a different boss is to first beat the current one**, which already clears it. So in the MVP, "a boss change" never happens while `losses > 0`. **OQ3 is hereby closed: `lastBossId` is derivable and needs no envelope field.** This preserves the user's "per instance" ruling — the instance key is `floor` itself.

**R5 — `StopReason` is a closed enum, and every value can be shown to the player.**

```
StopReason = 'none' | 'boss-lost' | 'check-budget' | 'floor-cap' | 'stalled'
```

| Value | When | What the player sees | Blocking? | Produced by |
|---|---|---|---|---|
| `none` | still advancing | — | — | F2 (derived) |
| `boss-lost` | one boss check failed | "stopped in front of the floor N boss" | no (come back and change the answer) | R3 (event) |
| `check-budget` | this absence's 3 checks are spent | "this progression ends here" | no | F2 (derived) |
| `floor-cap` | beat Boss 15 (`cleared`) | "cleared" | yes (endgame) | F2 (derived from `cleared`) |
| `stalled` | same boss lost 5 times | "your answer still needs changing" | **yes (offline only)** | F2 (derived) |

**Every value must be visible to the player.** A stop reason that cannot be stated leaves the player unable to tell "stuck" from "buggy".

> **`'time-expired'` is not in this enum — it belongs to system 18.** An 8-hour absence walking to floor 13 then stopping because the clock ran out cannot be expressed by the five-value `stopReason` enum (`'none'` means "still advancing", which is a false report). **But this system reads no clock (AC24), and a clockless pure function cannot know time is up.** So the right place is **system 18, the absence's owner**: 18 asks `canWalk()` at each step, and when it sees `'none'` but time is up, it produces `'time-expired'` itself and hands `{progression, stopReason | 'time-expired'}` to system 21 as an `AbsenceOutcome`. **This system stays pure and clockless; 21 reads 18's outcome, not this system's `stopReason`.** See R8 and Cross-References X5.

**R6 — `level_cap` caps XP only; it does not block progression.**

```
# the old advanceable(floor, level) = floor < FLOOR_COUNT is DELETED (AC29)
# its job folded into canWalk (with the cleared term) - "reads no level" is guaranteed by the signature
```

**The boss is the only threshold for entering the next band** (user ruling 2026-12-07). `levelCap`'s entire effect is carried by system 7's `isCapped`: past the cap XP is discarded (system 7 R4), **but progression does not stop for insufficient level**.

> **Why this is right despite not being a relaxation of Pillar 6.** What `level_cap` must cap is "**another day of waiting buys levels**". Since XP past the cap is discarded, waiting **already cannot** buy levels — so using level to *block progression* is redundant, and would create the absurd state "you can beat it but you are not allowed to try".
>
> **But the cost must be recorded, and this time seriously.** With the level axis capped, the only remaining benefit of "another day of waiting" is **gear**. The old text said "the gear axis (`lootBand`, system 4 R10) becomes the only channel, so its cap must genuinely be in place — it is the remaining pillar of Pillar 6". **This claim was DISPROVEN in the 2026-12-07 review: `lootBand` tunes drop *frequency*, not shape.** System 9 states plainly (`loot-and-auto-pickup.md`): band-1/2 legendary has `k_max = 4`, PEN up to 90%, **identical to each other**, and it "only tunes frequency by band, not shape". System 3's budget is constant (`item-and-affix-model.md` line 33, `B = 24` regardless of rarity). So **the power ceiling is flat between band 1 and band 2**; the only thing a higher band buys is "rolling against that ceiling more often".
>
> **Correction (2026-12-10 review: the citation was stale).** The sentence above was written 2026-12-07 and cited "band-0 legendary `k_max=4`, same shape as band 2" - **which no longer holds**: system 9 changed the band-0 table on **2026-12-08** to `[800000, 200000]` (common/rare only, `loot-and-auto-pickup.md` lines 134/141, ruling D7). So: **band 0 (home of Boss 5) is already shape-capped** - it yields only common/rare, sharpness k≤2, no PEN affix; Boss 5's answer (k=1 all-HP common) is still in range, so Pillar 6 holds in band 0. **That is system 9's 2026-12-08 change, not this system's doing**, and it is the correct pattern for a shape cap. **Band 1 (Boss 10) and band 2 (Boss 15) remain uncapped** and identical. Whether band 1 keeps epic (11%) is system 9's **OQ6**, undecided - **a Pillar 6 decision, not a flavour one**: keep epic and Boss 10 falls to a frequency farm; common/rare only and it is as safe as band 0. So X1's hole is **narrower than the old text claimed** (not "every band is flat", but "flat between band 1 and 2") but still real, and widest on band 2.
>
> **Conclusion: this system does not claim to cap Pillar 6's strength ceiling.** It caps the level axis (via system 7's `isCapped`) and enforces "the boss is the gate". The real per-band **strength** ceiling **must be provided by systems 3/4/9** (a budget / `k_max` / PEN cap that moves with band), otherwise "hang at a high band, do not advance" draws same-shaped gear at a higher rate. **Recorded as X1 gate (high priority), not solvable in this file.** So this file's answer to "does waiting buy strength?" is: **level axis no, gear axis yes (by frequency)**, and the latter needs systems 3/4/9 to fix.

**R7 — Endgame: `cleared` is set only on beating Boss 15; `floor` stays at 15.**

```
recordOfflineCheck(p, passed = true)          # p.floor === FLOOR_COUNT and p.cleared === false
  floor stays FLOOR_COUNT
  cleared = true
  stopReason = 'floor-cap'
  → no further progression
```

Concept line 159: "after floor 100, an endgame state". **The MVP's endgame is at floor 15**, because the MVP has only 15 floors.

> **The critical loop order (made explicit in this revision, replacing the old ambiguity).** "Reaching floor 15" ≠ "cleared": floor 15 **is Boss 15's arena**, and Boss 15 must be **checked**. The correct order:
> 1. The team wins at floor 14 → `floor = 15`.
> 2. On floor 15, **first do the Boss 15 check** (combat → `recordOfflineCheck`), **not** reporting `floor-cap` on arrival.
> 3. `passed = false` → `boss-lost`, `floor` stays 15, `cleared` stays false; the player comes back to retry.
> 4. `passed = true` → `cleared = true`, `stopReason = 'floor-cap'`.
>
> **The old text had two contradictory readings ("reaching floor 15 = `floor-cap`" via AC3 / the state table, vs "beating Boss 15 = `floor-cap`" via R7 / AC27); this revision takes the latter.** A 10-hour absence landing exactly on floor 15 would have falsely reported "cleared" while Boss 15 was never fought — which is exactly why the `cleared` field exists.

> **`floor` must never exceed `FLOOR_COUNT`.** System 4 line 437 is explicit: a floor beyond the data table **refuses to load** (`UnknownFloorError`), and is not clamped. This system prevents it from going out of range when writing `floor`, so that error can only come from a save migration, never from normal progression.

**R8 — This system is pure functions plus four fields, with no clock.**

```
createProgressionRules(floorTable) -> {
  recordOfflineCheck(progression, passed) -> { progression', stopReason }   # offline, checks += 1
  recordManualAttempt(progression, passed) -> { progression', stopReason }  # online, checks unchanged
  canWalk(progression)   -> boolean    # may the offline auto-walk continue (subject to stalled)
  maySubmit(progression) -> boolean    # may the player submit manually (stalled does not block; only cleared does)
  resetAbsence(progression) -> progression'   # checksThisAbsence = 0
  stopReason(progression) -> StopReason       # derived: stalled / floor-cap / check-budget / none
}
```

| Forbidden | Reason |
|---|---|
| reading the clock | the absence is decided by systems 18 / 20; this system is only told "it started" |
| reading RNG | unrelated to randomness |
| writing `levels` / `equip` / `bag` | it owns only the `progression` slice |
| calling `resolveBoss` itself | it reads the result, it does not run combat (→ 15; `BuildError` is caught by 18 / the online submit path) |

**This system does not decide "how long to advance for".** That is system 18's segment driver. This system only asks "can we still walk" at each step.

> **Why two entry points, `recordOfflineCheck` / `recordManualAttempt` (fixed in this revision).** E4 is explicit: online manual submission **does not consume** the absence's check budget (otherwise the player can only try 3 times a day, which is a punishment). The old API had a single `onBossResult(p, result)` with no mode parameter, and AC10 incremented `checks` unconditionally — so five online submissions pushed `checks = 5`, breaking the invariant `checks ∈ [0, N]`. Split into two entries: offline `checks = min(checks+1, N)` (clamped, see R8), online `checks` unchanged. **Both share the same loss-clearing / incrementing logic**; only the `checks` accounting differs.

> **Why `canWalk` and `maySubmit` are two predicates (fixed in this revision).** The old text had a single `canAdvance` answering both "may the auto-walk continue" and "may the player submit", so `stalled` blocked **both** — but submission (a win) is precisely the way to clear the streak, creating a permanent soft-lock, the opposite of the stated "soft-lock backstop". Now: **`stalled` blocks only offline auto-walk (`canWalk=false`); manual submission is always allowed (`maySubmit=true`)**, and a win clears the streak (R4). This matches the "NOT an absence punishment" anti-pillar: the detector stops the road to wait for the player's judgement, not to lock them out.

> **Why `createProgressionRules(floorTable, tuning)` rather than module-level constants.** `FLOOR_COUNT` and the boss-floor positions come from system 4's floor table, not a hardcoded 15 — otherwise AC18 (Alpha, 100 floors) cannot be tested without monkey-patching, and it violates "config values are read from data files, never hardcoded". **`STALL_THRESHOLD` and `MAX_BOSS_CHECKS_PER_ABSENCE` follow the same injection path (added 2026-12-10)**: the old signature took only the table, so AC17's `N=2` could not be built. Both are read from `data/config.json`. With the table and tuning injected, "pure" is literally true and a test can change the knobs without editing source.

### States and Transitions

**The "state" this system owns is the four `progression` fields.** `stopReason` is an output, not one of the persisted fields (it is derived from `progression` and the current floor).

```
canWalk(p) = p.floor <= FLOOR_COUNT
         and p.consecutiveBossLosses < STALL_THRESHOLD      # 5
         and p.checksThisAbsence < MAX_BOSS_CHECKS_PER_ABSENCE # 3
         and not p.cleared

maySubmit(p) = not p.cleared            # stalled does not block manual submission; only cleared does
              and isBossFloor(p.floor) and not isBossCleared(p.floor)   # must be at a boss floor
```

**State machine** (per absence):

```
[absence start] → resetAbsence()  → checksThisAbsence = 0
      ↓
   walk floors → canWalk() each step; on a non-boss floor walkStep() → floor+1
      ↓
   at a boss floor (5/10/15) → do the boss check first (not floor-cap on arrival)
      ├─ passed=true  → losses=0, checks+=1
      │                 if floor=15 then cleared=true, floor-cap
      │                 else floor+1, continue
      ├─ passed=false → losses=min(losses+1,5), checks=min(checks+1,N)
      │                 → stopReason = (losses'>=5 ? 'stalled' : 'boss-lost'), END absence
      ↓
   losses>=5 → stalled, stops offline auto-walk (maySubmit still true)
      ↓
   checksThisAbsence >= N → check-budget, END absence
      ↓
   time exhausted (judged by system 18) → time-expired (18's outcome, not this system's enum)
```

| Trigger | `floor` | `losses` | `checks` | `cleared` | `stopReason` | Blocking? |
|---|---|---|---|---|---|---|
| absence start | unchanged | unchanged | **0** | unchanged | `none` | no |
| walking a non-boss floor | **+1** | unchanged | unchanged | unchanged | `none` | no |
| boss won (<15) | +1 | **0** | +1 | unchanged | `none` (or `check-budget` if `checks` hits the cap, see AC17) | no |
| Boss 15 won | 15 | **0** | +1 | **true** | `floor-cap` | yes (endgame) |
| boss lost (below threshold) | unchanged | **+1** (clamped ≤5) | +1 | unchanged | `boss-lost` | no |
| 5th consecutive loss | unchanged | 5 | +1 | unchanged | `stalled` | **yes (offline only)** |
| 3rd check this absence | unchanged | unchanged | 3 | unchanged | `check-budget` | no |

**Invariants**: `floor` is non-decreasing; `consecutiveBossLosses ∈ [0, 5]` (clamped at 5 and blocks offline); `checksThisAbsence ∈ [0, 3]` (`recordOfflineCheck` clamps it, see R8); `cleared` is monotone (once true, never false); **`cleared ⇒ floor = FLOOR_COUNT and losses = 0`** (a migrated save breaking this can derive `stalled` + `maySubmit=false`, a dead state - system 1's migration must preserve it).

### Interactions with Other Systems

**Upstream (3, fixed in this revision)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **4** floor-and-boss-definitions | **hard** | floor-table row count (= `FLOOR_COUNT`), floors with a `bossId` (= `BOSS_FLOORS`), which floors are bosses | ✅ system 4's downstream table lists this system |
| **15** boss-build-check | **hard** | `BossOutcome.passed`, **one boolean** | ✅ system 15's downstream table lists this system |
| **7** xp-and-levels | **hard (reverse obligation)** | not called; depends on its `isCapped` really discarding XP at the cap. This system **reads no level, no levelCap** (R6) | ⚠ system 7 line 399 lists this system as a hard `isCapped` consumer, contradicting R6; see X6 |

> **This system does not read `levelCap`, nor `level`.** R6 (user ruling 2026-12-07) makes the boss the gate and level the background; all of `levelCap`'s behaviour is carried by system 7. The old dependency table listed `levelCap` as an input and listed `combat-resolution` and `attributes-and-derived-stats` as dependencies — both were "roughly related" placeholders from before those systems existed, and **this revision removes them**. System 4 line 25 ("system 16 reads `levelCap`") and system 7 lines 399/534 likewise contradict this ruling; recorded as X6 (owned by systems 4/7, not this file).
>
> **`FLOOR_COUNT` / `BOSS_FLOORS` / `FLOOR_MINUTES` are all derived, not standalone constants published upstream.** `FLOOR_COUNT = floorTable.length`; `BOSS_FLOORS = floors.filter(f => f.bossId != null).map(f => f.floor)`; `FLOOR_MINUTES` is system 10's `floorTimeSec` at its 20 s/battle anchor (= 2400 s = 40.0 min), **used only for design-time F3 accounting, does not exist at runtime**. See X7.

**Downstream (3)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **18** offline-simulation | **hard** | `canWalk()` / `walkStep()` / `recordOfflineCheck()` / `resetAbsence()`; composes `stopReason` with its own `'time-expired'` into an `AbsenceOutcome` for 21 |
| **21** return-summary-panel | **soft** | 18's `AbsenceOutcome` (`stopReason` or `'time-expired'`), `floor` |
| **9** loot-and-auto-pickup | **hard** (added by C-13) | `canWalk()` — one pure predicate: when false, regular drops are zero |

> **`canWalk` is now Pillar 6's enforcement point, not just the offline gate (C-13, 2026-12-25).** In the old draft `canWalk` only decided whether the offline walk continued; now system 9 also reads it — while the party is stalled at a wall, **regular drops stop and only the boss chest can bring new shapes**. That is the only way "waiting longer yields zero in the dimension that decides the wall" can be implemented. **This system does not need to know 9 exists**: one more caller reads one pure predicate, and `consecutiveBossLosses` semantics are unchanged.

**What this system requires of upstream**:

| Obligation | If unfulfilled |
|---|---|
| system 15's `passed` is a plain boolean, with no "almost passed" | this system cannot count |
| system 4's `FLOOR_COUNT` and its boss floors are self-consistent | R7's terminus may not exist |
| system 7's `isCapped` really discards XP | R6's "level_cap caps XP only" caps nothing |
| **systems 3/4/9 provide a per-band strength ceiling; system 11 handles chest accrual in the stall window** | with the level axis capped, the gear axis still yields same-shaped gear by frequency → waiting still buys strength (X1); and the stall window accrues same-band chests by frequency (OQ7) |

**What this system requires of downstream**:

| Obligation | If unfulfilled |
|---|---|
| system 18 calls `resetAbsence()` at the start of every absence | `checksThisAbsence` never returns to zero and the second absence immediately hits `check-budget` |
| system 18 calls `canWalk()` on every floor (offline) | blocking stops are ignored and the team keeps carrying a wrong answer into walls |
| system 18 composes a `'time-expired'` outcome for 21 | the time-expired morning report cannot be produced |
| system 18 / the online path never blocks `maySubmit` | a `stalled` player is permanently soft-locked |
| system 21 shows 18's outcome | the player cannot tell "stuck" from "buggy" |
| **nobody** writes the four `progression` fields | online and offline diverge (R1) |

**What this system explicitly does not do**: advance the clock (→ 18), run combat (→ 15), compute XP (→ 7), define floors (→ 4), assemble attributes (→ 8), **decide the per-band item-strength ceiling (→ 3/4/9, X1)**.

## Formulas

### F1 — Can we keep walking

The `canWalk` formula is defined as:

```
canWalk(p) = p.floor <= FLOOR_COUNT
           AND p.consecutiveBossLosses < STALL_THRESHOLD
           AND p.checksThisAbsence < MAX_BOSS_CHECKS_PER_ABSENCE
           AND NOT p.cleared
```

**All four conditions must be true to continue.** Any one false → stop, with the reason given per R5. **`maySubmit(p) = NOT p.cleared` is a separate second predicate** (manual submission is blocked only by clearing, not by `stalled`, see R8).

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `p.floor` | int | 1–15 | `progression` | current floor |
| `p.consecutiveBossLosses` | int | 0–5 | `progression` | consecutive losses to the same boss (clamped at threshold) |
| `p.checksThisAbsence` | int | 0–3 | `progression` | checks used this absence |
| `p.cleared` | boolean | — | `progression` | beat Boss 15 |
| `FLOOR_COUNT` | int | 15 | system 4 (floor-table rows) | total floor count |
| `STALL_THRESHOLD` | int | 5 | this system | loss-streak cap |
| `MAX_BOSS_CHECKS_PER_ABSENCE` | int | 3 | this system | absence check cap |

**Output Range:** `true` / `false`.

**Example:** `{floor 10, losses 1, checks 2, cleared false}` → `10 < 15 ✅ AND 1 < 5 ✅ AND 2 < 3 ✅` → `true`.
`{floor 10, losses 1, checks 3, cleared false}` → third condition false → **`false`, `check-budget`**.

**Boundaries:**

| Input | Result |
|---|---|
| `floor = 14` | `true` (can still walk to 15) |
| `floor = 15, cleared = false` | **`true`** (on Boss 15's arena, must still be checked) |
| `floor = 15, cleared = true` | **`false`, `floor-cap`** |
| `losses = 4` | `true` (only the 5th stops) |
| `losses = 5` | **`false`, `stalled`** (offline only; `maySubmit` still true) |
| `checks = 3` | **`false`, `check-budget`** |
| `floor = 15, cleared = true, losses = 5` | `false`; **report `stalled` first** (see F2's precedence) |

**Invariants:** `floor` is non-decreasing; `cleared` is monotone (once true, never false); `canWalk` changes from `true` to `false` within an absence, and **may change from `false` back to `true`** when the player wins manually (R4 clears `losses`). The old "monotone within an absence" wording is therefore replaced by "only changes to false unless a clear happens".

### F2 — Precedence of the stop reasons

The `stopReason` formula is defined as:

```
stopReason(p) =
  if p.consecutiveBossLosses >= STALL_THRESHOLD          → 'stalled'       # blocking (offline only), highest
  if p.cleared                                          → 'floor-cap'     # endgame
  if p.checksThisAbsence >= MAX_BOSS_CHECKS_PER_ABSENCE → 'check-budget'  # deferred
  else                                                  → 'none'
```

**The order is meaningful, not arbitrary.**

| Precedence | Reason | Why it sits here |
|---|---|---|
| 1 | `stalled` | **blocking**. If the player must take over now, every other reason is secondary |
| 2 | `floor-cap` | endgame, also blocking — already cleared, nothing further to walk |
| 3 | `check-budget` | **deferred**. It says only that this absence ends here, and must not override the first two |

> **The boundary case where `stalled` outranks `floor-cap`**: `floor 15, cleared true, losses 5`. Precedence reports `stalled` — but **this is in fact unreachable**: `cleared` requires beating Boss 15, and a win clears `losses` (R4). **Recorded as unreachable rather than pretending it needs a special case.**

**Output Range:** `'none'` / `'check-budget'` / `'floor-cap'` / `'stalled'` (**this formula does NOT produce `'boss-lost'`** - that is R3's event value on failure; `'time-expired'` is composed by system 18).
Note that `'boss-lost'` is **not produced by this formula** — R3 sets it at the moment of failure, because it is an event rather than a state. **`'time-expired'` is also not in this formula** — system 18 composes it into its `AbsenceOutcome` (R5), because this system reads no clock.

**Example:** `{floor 10, cleared false, losses 5, checks 3}` → `'stalled'` (not `'check-budget'`).

**Boundaries:**

| Input | Result |
|---|---|
| `{10, 0, 0, cleared false}` | `'none'` |
| `{10, 5, 3, cleared false}` | `'stalled'` |
| `{15, 0, 3, cleared true}` | `'floor-cap'` |
| `{15, 0, 3, cleared false}` | `'check-budget'` (reached 15 but Boss not beaten, budget spent) |
| `{10, 0, 3, cleared false}` | `'check-budget'` |

**Invariants:** the return value is always inside the enum; `'none'` if and only if `canWalk` is true (except for the event-like `'boss-lost'` and `'time-expired'`). **Note that when `stalled` is true, `canWalk` is false but `maySubmit` is true** — the derived reason does not distinguish these two predicates.

### F3 — How deep one absence can go

The `absenceDepth` formula is defined as (a design check, not runtime):

```
absenceDepth(hours, startFloor) = min(
  startFloor + floor(hours × 60 / FLOOR_MINUTES),   # how much further from the current floor
  FLOOR_COUNT                                        # floor-count cap
)
bossChecks(depth)  = count(f in BOSS_FLOORS where f <= depth)
```

**This is a design-time accounting; it does not run in the game.** Its purpose is to answer the only question that matters: **what does `N = 3` actually constrain?**

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `hours` | number | 0.5–168 | input | absence duration |
| `startFloor` | int | 1–15 | `progression.floor` | floor at absence start (**the old text omitted it**: a player returning from floor 10 does not start from floor 1) |
| `FLOOR_MINUTES` | number | 40.0 | system 10 F1 (20 s/battle anchor) | per-floor budget (20 rooms × 110 s + 10 encounters × 20 s), **nominal design value** |
| `BOSS_FLOORS` | int[] | `[5, 10, 15]` | system 4 (floors with `bossId`) | boss floors |

**Output Range:** `absenceDepth ∈ [1, 15]`; `bossChecks ∈ [0, 3]`.

**Example:** 24 h from floor 1 → `1 + floor(24 × 60 / 40) = 37`, capped at 15 → **floor 15**, `bossChecks(15) = 3` (floors 5, 10, 15).

> **`FLOOR_MINUTES = 40.0` is a nominal value, not a constant.** System 10's `floorTimeSec` varies between 36.7 and 48.0 min with battle length. An 8 h absence from floor 1 reaches only **floor 11** at 48 min/floor and **floor 14** at 36.7 — the 8 h row's "13" is a nominal-40 value and **is not robust across system 10's real range**. The 12 h row clears the whole MVP at every floor time (720/48 = 15 floors). All of F3's "floor" values are at the 40.0 nominal; they are labelled nominal, and the AC verification column says "recompute F3", not "literal".
>
> **Why the values moved by one in this revision.** `absenceDepth` now takes `startFloor` and returns the **floor index reached** (`startFloor + floors traversed`). Starting on floor 1, a full 8 h advances 12 times and ends **on** floor 13 — the old text reported 12, conflating "floors traversed" with "floor index". Every "floor" figure below is the floor index reached; "time allows" is the nominal depth before the 15-floor cap.

**The table that matters** (all-win, MVP 15 floors, **from floor 1**):

| Absence | Floor time allows (nominal) | Actual depth (N=3) | Checks | `N=3` binds? | `N=2` binds? |
|---|---|---|---|---|---|
| 8 h | 13 | 13 | 2 | ❌ (time expired on 13) | **✅ stops on floor 11** |
| 12 h | 19 | 15 | 3 | ❌ (clears the MVP → `floor-cap`) | **✅ stops on floor 11** |
| 24 h | 37 | 15 | 3 | ❌ (clears the MVP → `floor-cap`) | **✅ stops on floor 11** |
| 72 h | 109 | 15 | 3 | ❌ (clears the MVP → `floor-cap`) | **✅ stops on floor 11** |
| 168 h | 253 | 15 | 3 | ❌ (clears the MVP → `floor-cap`) | **✅ stops on floor 11** |

**Conclusion: `N = 3` never binds in the MVP; `N = 2` binds from 8 h (not only from 12 h).** See the Overview and OQ1. **The "actual depth" column is the N=3 result; under N=2 it is floor 11 (beat Boss 10, budget spent).** The two columns must be read separately. **Note also: from 12 h up, an all-win absence clears the entire 15-floor MVP in one night** — it ends `floor-cap`, not `time-expired`. That is Pillar 2 working (the road walks itself to the end), and it means the stall can only ever appear through a **loss** that ends an absence early.

**Alpha's shape** (100 floors, a boss every 5, 20 of them):

| Absence | Floor time allows | Checks (uncapped) | Where `N=3` stops the team |
|---|---|---|---|
| 8 h | 13 | 2 | does not trigger (time expired, floor 13) |
| 12 h | 19 | 3 | **triggers, stops on floor 16** (move-then-check after beating Boss 15) |
| 24 h | 37 | 7 | **floor 16** (7 truncated to 3) |
| 72 h | 109 → capped 100 | **20** | **floor 16** |
| 168 h | 253 → capped 100 | **20** | **floor 16** |

> **This revision fixes four Alpha-table errors.** ① The 12 h row said "does not trigger (exactly 3)" — **wrong**: `>=` binds at exactly 3, stopping on floor 16. ② 24/72/168 h said "floor 15" — **wrong**: after beating Boss 15, `floor` moves to 16 first, then stops because `checks = 3` (move-then-check, same as AC17's "beat Boss 10, stop on floor 11"); in Alpha 16 < 100, so it is not `floor-cap`. ③ 72 h/168 h check counts said 21/50 — **wrong**: after the cap at 100 floors, boss floors are 5…100 = **20**. ④ The 8 h row said "floor 12" — **wrong**: with `startFloor`, floor 1 + 12 traversed = **floor 13**.

**In Alpha it immediately becomes the only brake.** That is where this number really belongs.

**Invariants:** `bossChecks` is a non-decreasing function of the effective floor interval; `N` can only be touched for absences long enough that `bossChecks >= N` (`>=`, not `>` - Alpha's 12 h row with exactly 3 checks already triggers it, see below). **But "touched" does not mean "truncates a legal transition"**: in the MVP the 3rd check is the last available check (Boss 15), after which none can be lost, so behaviourally `N=3` loses no advance (AC16).

### F4 — How many absences it takes to stall

The `absencesToStall` formula is defined as:

```
absencesToStall = ceil(STALL_THRESHOLD / max(1, lossesPerAbsence))
lossesPerAbsence = 1        # fixed by R3 (offline): one failure ends the absence
```

**Because of R3, `lossesPerAbsence` is 1 for offline absences** (unless the player beats a different boss in between and clears it). So:

```
absencesToStall = ceil(5 / 1) = 5
```

> **`lossesPerAbsence = 1` holds only for offline absences.** An online player can lose 5 times manually within an hour and trigger the stall (E4). So `absencesToStall = 5` means "5 **absences**"; online it means "5 manual failures, possibly within the same day". The `max(1, ·)` in `ceil(STALL_THRESHOLD / max(1, lossesPerAbsence))` takes `lossesPerAbsence > 1` on the online path, giving **1** (stall within one session).

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `STALL_THRESHOLD` | int | 5 (tunable 3–8) | this system | consecutive losses that trigger the stall |
| `lossesPerAbsence` | int | 1 (offline) | derived from R3 | at most one failure per absence; online can be > 1 |

**Output Range:** offline always **`STALL_THRESHOLD`** (= 5 while R3 holds); **3–8 over the safe range**. Online can be as low as **1** (5 losses within one session).
**Example:** the player loses once to Boss 10 on every return and never changes the loadout → `stalled` on the 5th return.

**Boundaries:**

| Situation | Result |
|---|---|
| loses every absence | stalled after 5 absences |
| beats the same boss partway | `losses` clears, starts over |
| changes boss partway | `losses` clears (R4) |
| two losses in one absence | **impossible** (R3 ends the absence at the first failure) |

**Invariant:** a stall **cannot** trigger within a single absence. That is not a defect — it is the literal meaning of Pillar 2's "detector, not a length regulator".

## Edge Cases

### E1 — The player keeps losing to the same boss but changes the loadout every time

**If the player loses to Boss 10 once each absence but swaps their entire gear set each time**: still 5 consecutive losses → `stalled`.

**Handling**: **legal, and deliberate.** The stall detector asks "is this answer wrong", not "are you trying". Changing gear and still losing means the thing they changed was not the point — **that is exactly when the player most needs to be stopped**. Counting by loadout fingerprint (which this system does not do, user ruling 2026-12-07) would trap the player in an infinite "change one point and the counter resets" loop.

### E2 — The boss is won, then the next check fails

**If, in a 24 h absence: Boss 5 won → Boss 10 lost**: `losses` goes 0 → 1, `stopReason = 'boss-lost'`, the absence ends.

**Handling**: legal. The player returns to "walked to floor 10, stuck on Boss 10", with 1 consecutive loss (not stalled).

### E3 — `checksThisAbsence` is saved mid-absence

**If a save is written with `checksThisAbsence = 2`, the player closes the game, and returns the next day**: it **must reset to zero**, or the new absence gets only 1 check.

**Handling**: `resetAbsence()` must be called **once at the start of every absence**, before the player's first offline progression step. **Missing this silently makes the second absence nearly unable to progress** — recorded as AC31. System 18 is responsible for calling it; this system provides it.

> **Why this system does not reset it itself on save load.** Because "the absence started" is an event only systems 18 / 20 know (`lastSeenAt` lives in the `session` slice). If this system compared timestamps itself it would be reaching across slices.

### E4 — The player submits manually over and over on the same floor

**If, online, the player submits 5 times in a row in front of Boss 10 and loses each time**: `consecutiveBossLosses` reaches 5 → `stalled`.

**Handling**: **legal and required.** Concept line 160: "losses from manual / submit-retry **count**, otherwise the player can dodge the stall detector by retrying". **But note two things**:

1. **Online submission does not consume `checksThisAbsence`.** Online goes through `recordManualAttempt` (R8), leaving `checks` unchanged; only offline `recordOfflineCheck` does `checks += 1`. **This is a real online/offline difference and must be written down**: `MAX_BOSS_CHECKS_PER_ABSENCE` constrains **offline progression only**; online manual submission is not constrained by it. Otherwise the player could only try 3 times a day, which is a punishment.
2. **`stalled` does not block online submission.** Even at `losses = 5`, `canWalk = false`, `maySubmit = not cleared = true` — the player **can always** submit manually, and a win clears the streak (R4), un-stalling. **The old text's "online submission is constrained by `stalled`" was wrong and would cause a permanent soft-lock.** The correct reading: `stalled` blocks only the offline auto-walk; manual attack is always open.

### E5 — After reaching floor 15

**If `floor = 15` and Boss 15 is beaten**: `cleared = true`, `stopReason = 'floor-cap'`, `floor` stays 15, **never grows**.

**Handling**: endgame. System 4's `FLOOR_COUNT = 15` is a hard boundary (R7). The player can keep farming floor 15, dismantling and upgrading — **they simply do not walk further**. `maySubmit(cleared=true) = false`: after clearing there is no boss left to submit.

### E6 — A floor beyond the data table

**If a save has `floor = 40`** (an Alpha save read into the MVP): **this is not this system's to fix.**

**Handling**: system 4 line 437 explicitly refuses to load (`UnknownFloorError(floor)`) and does not clamp. **This system guarantees `floor` never goes out of range when it writes** (R7), so that state can only come from a cross-version save, which is system 1's migration chain's job.

### E7 — `N = 3` and the stall trigger together

**If `losses = 5` and `checks = 3`**: F2's precedence reports **`stalled`**.

**Handling**: `stalled` is blocking and must override the deferred budget exhaustion. What the player needs to know is "your answer is wrong", not "today's quota is spent".

### E8 — The player beats a boss and then immediately loses to it again

**If: lose 4 times to Boss 10 → win on the 5th attempt (`losses` clears, advance to floor 11) → lose later at a subsequent boss**: `losses` was cleared at the moment of the win (R4), so the later loss is **1 consecutive loss**, not 5.

**Handling**: legal. Winning once means "the answer has been right before"; failures after that count afresh.

> **The old text had a fictional scenario, removed in this revision.** It assumed "knocked back from floor 11 to floor 10 by ordinary enemies, then fight Boss 10 again" — but **this retreat does not exist in the MVP**: system 10 line 108 is explicit that "`timeout` and `retreat` do not clear the floor", F1's "`floor` is non-decreasing" forbids retreat, and the old text's own next sentence admitted "the player does not fall back anywhere". The four-field state cannot reach "lose, win, lose again on the same boss floor". **The sequence AC20 actually needs to test is the one above: lose 4 → win 1 → lose 1 later.**

> **Whether ordinary enemies can push the team back a floor is outside this system's scope.** Systems 6 / 10 decide whether a defeat retreats a floor; this system handles only **boss check** results, and on a boss check failure `floor` does not change. If a "retreat on ordinary-floor defeat" is introduced later, `onFloorRetreat()` must become this system's fifth function and `floor`'s monotonicity invariant (F1) must be rewritten. **Recorded, not implemented in the MVP.**

## Dependencies

**Upstream (3)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **4** floor-and-boss-definitions | **hard** | `FLOOR_COUNT` (= floor-table rows), `BOSS_FLOORS` (= floors with `bossId`) | ✅ system 4 line 482 already lists this system |
| **15** boss-build-check | **hard** | `BossOutcome.passed` (one boolean) | ✅ system 15's downstream table already lists this system |
| **7** xp-and-levels | **hard (reverse obligation)** | not called; depends on its `isCapped` really discarding XP. This system reads no level / levelCap (R6) | ✅ system 7 synced 2026-12-07 (X6 landed: no longer lists 16 as an `isCapped` consumer) |

**Downstream (2, neither with a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **18** offline-simulation | **hard** | `canWalk()` / `recordOfflineCheck()` / `recordManualAttempt()` / `resetAbsence()`; composes `AbsenceOutcome` (incl. `'time-expired'`) for 21 |
| **21** return-summary-panel | **soft** | 18's `AbsenceOutcome` (`stopReason` or `'time-expired'`), `floor` |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unfulfilled |
|---|---|
| system 15's `passed` is a plain boolean | this system cannot count |
| system 4's `FLOOR_COUNT` and boss floors are self-consistent | R7's terminus may not exist |
| system 7's `isCapped` really discards XP | R6's "caps XP only" caps nothing |
| **systems 3/4/9 provide a per-band strength ceiling** | with the level axis capped, the gear axis still yields same-shaped gear by frequency → waiting still buys strength (X1) |

**What this system requires of downstream**:

| Obligation | If unfulfilled |
|---|---|
| system 18 calls `resetAbsence()` at the start of every absence | the second absence immediately hits `check-budget` (E3) |
| system 18 calls `canWalk()` on every floor (offline) and uses `walkStep()` to advance, never writing `p.floor` directly | blocking stops are ignored; or R1's sole-writer invariant is broken |
| system 18 composes a `'time-expired'` outcome for 21 | the time-expired morning report cannot be produced |
| system 18 / the online path never blocks `maySubmit` | a `stalled` player is permanently soft-locked |
| system 21 shows 18's outcome | the player cannot tell "stuck" from "buggy" |
| **nobody** writes the four `progression` fields | online and offline diverge (R1) |

**What this system explicitly does not do**: advance the clock (→ 18), run combat (→ 15), compute XP (→ 7), define floors (→ 4), assemble attributes (→ 8), decide the per-band item-strength ceiling (→ 3/4/9, X1).

## Tuning Knobs

**2 knobs, and only one is observable in the MVP.**

| Knob | Current | Source | Safe range | If raised | If lowered |
|---|---|---|---|---|---|
| **`MAX_BOSS_CHECKS_PER_ABSENCE`** | **3** | this system (concept line 156) | **2–4** | at 4, Alpha's 72 h absence pushes further and the safety net loosens | at 2 it binds in the MVP immediately (an all-win absence has the budget spent after beating Boss 10) — **the only value that makes it visible in the MVP** |
| **`STALL_THRESHOLD`** | **5** | this system (concept line 157) | **3–8** | the player needs more returns before being stopped; above 8 the detector is decorative (the player gave up long ago) | below 3, the normal "keep retrying" behaviour is misjudged |

**Values that are not knobs**:

| Value | Owner | Why this system cannot tune it |
|---|---|---|
| `FLOOR_COUNT = 15` | system 4 | the floor count is a scope decision |
| `FLOOR_MINUTES = 40.0` | system 10 | the per-floor budget is system 10's anchor |
| `BOSS_FLOORS = [5,10,15]` | system 4 | where the walls are |
| `levelCap = 20/30/40` | system 4 R8 | Pillar 6's numbers |
| "a failure ends the absence" | R3 | a consequence of Pillar 5, not a tuning value |
| "losses counted per boss instance" | R4 | user ruling 2026-12-07 |

**Knob interactions**:

| Pair | Interaction |
|---|---|
| **`MAX_BOSS_CHECKS_PER_ABSENCE` ↔ the MVP's 15 floors** | **This system's most important interaction**: `N=3` never binds in the MVP, because the whole run has only 3 checks. To observe it, either drop `N` to 2 or wait for Alpha's 100 floors |
| `MAX_BOSS_CHECKS_PER_ABSENCE` ↔ `STALL_THRESHOLD` | The tighter the cap, the fewer failures each absence produces. With `N=3`, one absence produces at most 1 failure (R3), so the two do not interfere; but if R3 were changed (e.g. allowing continuation after a loss) they would immediately override each other |
| `STALL_THRESHOLD` ↔ player patience | 5 attempts. An offline player returning once a day ≈ 5 days; **but an online player can lose 5 times within an hour** (E4), so it is really "5 failures", not "5 days". This is a **product decision**, not a numeric one — it is a backstop against a permanent soft-lock, not a calibrated balance value. **Note: it blocks only the offline auto-walk; manual submission is always open, so it never truly soft-locks.** |

**Verification table** (re-run F3 / F4 after changing any value):

| Configuration | Result | Verdict |
|---|---|---|
| `N=3`, MVP 15 floors | never binds | ❌ dead rule (OQ1) |
| `N=2`, MVP 15 floors, 8 h absence | beats Boss 10, then stops on **floor 11** (budget spent) | ✅ observable |
| `N=3`, Alpha 100 floors, 24 h absence | stops at **floor 16** (7 checks truncated to 3) | ✅ safety net works |
| `STALL_THRESHOLD=5`, one loss per absence | stalls after **5 absences** | ✅ matches F4 |

## Visual/Audio Requirements

**Not applicable.** This system renders nothing and plays no sound. It is four fields (three integers + one boolean) and an enum.

Its only visual interface is **the stop reason given to system 21**: each of `stopReason`'s five values maps to one sentence (see R5's table), plus one for system 18's composed `'time-expired'`. **How that sentence is presented belongs to 21 / 25.**

## Game Feel

**Not applicable.** This system runs while the player is away.

The "feel" happens when the player opens the game and sees the summary (system 21). This system only guarantees that summary **has something to say** — a `StopReason` with five values (plus 18's `'time-expired'`) rather than a boolean.

> **Performance ceiling.** Per absence it calls several pure functions plus one `canWalk()` per floor (at most 15). Tens of integer comparisons in total, no I/O, no allocation.

## UI Requirements

| Consumer | Reads | Displays |
|---|---|---|
| **21** return-summary-panel | 18's `AbsenceOutcome` (`stopReason` or `'time-expired'`), `floor` | "walked to floor N" + the stop reason |
| **25** vue-panels | `consecutiveBossLosses`, `stopReason` | the stall notice |

**Required UI behaviour**:

1. **Must show the stop reason**, one sentence per value (R5's table), plus a "time ran out" sentence for `'time-expired'`
2. **`stalled` must give an action prompt** ("go change your loadout" or just submit), because it is the only stop that requires action; **but it must not actually block submission**
3. **`floor-cap` must render as "cleared"**, and only when `cleared = true` — **reaching floor 15 without beating the boss must not show "cleared"**
4. **`check-budget` must say "this progression ends here", not "you cannot play today"** — the former is deferred, the latter is punishment

**Forbidden UI behaviour**:

1. **Must not present `check-budget` as a punishment** (countdowns, stamina, recovery timers are all anti-pillars)
2. **Must not hide `stalled`** — it is the only stop at which the player must act
3. **Must not imply "just wait a bit" on `boss-lost`** — Pillar 5: the wall only recognises the loadout
4. **Must not show the bare `consecutiveBossLosses` number** without context (a bare "4/5"). Show it with context — "lost 4 of your last 5 attempts at Boss 10" — which is exactly the "I stopped correctly" information.

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `floor-and-boss-definitions.md` R10 / `item-and-affix-model.md` / `loot-and-auto-pickup.md` / `chest-system.md` | **This revision DISPROVES the old claim.** `lootBand` tunes drop **frequency**, not shape (band-1/2 legendary `k_max=4`, PEN 90%, identical to each other); system 3's budget is constant `B=24`. So there is **no** "verify `lootBand` and Pillar 6 is closed". The real per-band **strength** ceiling must come from systems 3/4/9, otherwise "hang at a high band, do not advance" draws same-shaped gear at a higher frequency. **2026-12-10 correction:** band 0 was narrowed to common/rare on 2026-12-08 (`loot-and-auto-pickup.md:134/141`), so band 0 is capped, band 1/2 are not; whether band 1 keeps epic is loot OQ6 (a Pillar 6 decision). **And the same X1 proof also refutes chest-system's "same-band chests yield no new strength" defence** - the stall window (R3 one loss per absence + rooms not re-walked + chests accruing) produces same-band gear; see OQ7 | ⏳ **filed**: system 3's OQ8 (2026-12-07, blocking Pillar 6), linked to system 9's D7/OQ6 and system 11's stall window; decides before Stage A (see OQ2 / OQ7) |
| **X2** | `systems-index.md` row 16's `Depends On` | It lists `combat-resolution` and `attributes-and-derived-stats`, but this system **reads neither**. The real dependencies are 4, 15, 7 (reverse obligation), and downstream 18, 21 | ✅ **landed** (2026-12-07: index row 16 and narrative now 4/15/7; 5 and 6 removed) |
| **X3** | `game-concept.md` line 156 | "N = 2–3 boss checks per absence" is a dead rule at the MVP's 15 floors. **The concept needs no change** — it describes 100 floors. But the dead-rule scope must be recorded in system 16's GDD, or Stage A will think it was calibrated | ✅ this file is the recording site |
| **X4** | `xp-and-levels.md` R4 / F3 | This system depends on `isCapped` really discarding XP. System 7's E1 already confirms "after the cap, farming lower floors still yields gear, but XP is entirely discarded" | ✅ system 7 already landed |
| **X5** | `state-envelope-and-migrations.md` line 118 | The `progression` slice expands from three to **four fields**: adds `cleared: boolean` (R1/R7). This is the precondition for distinguishing `floor-cap` from "on floor 15 but boss unbeaten". **Takes the slot formerly reserved for `lastBossId`** (provably derivable, see OQ3). Needs system 1's approval | ✅ **landed** (2026-12-07: envelope slice table gains `cleared`, noting `progression` → version 2 with `migrate: {1: …cleared:false}`; code implementation tracked as envelope OQ7) |
| **X6** | `floor-and-boss-definitions.md` line 25 / `xp-and-levels.md` lines 399, 534 | All three describe this system as a `levelCap` / `isCapped` consumer, contradicting R6 (reads no level, no levelCap). R6 is the 2026-12-07 user ruling, **later and higher than these three**, and must be changed by systems 4/7 | ✅ **landed** (2026-12-07: all three sites in systems 4 (both languages) and 7 rewritten per R6) |
| **X7** | `auto-explore-and-encounters.md` F1 / `floor-and-boss-definitions.md` | `FLOOR_COUNT`, `BOSS_FLOORS`, `FLOOR_MINUTES` are treated in this system and the registry as standalone constants published upstream, but **upstream never publishes them**: `FLOOR_COUNT` derives from the floor-table row count, `BOSS_FLOORS` from floors with a `bossId`, and `FLOOR_MINUTES` is system 10's `floorTimeSec` at its 20 s/battle anchor (40.0, design-time F3 only). Suggest registering `FLOOR_COUNT` and the derivation in the registry, or adding one derived export each in systems 4/10 | ✅ **landed** (2026-12-07: registry gained derived `FLOOR_COUNT` and `BOSS_FLOORS` entries; `FLOOR_MINUTES` recorded in notes) |

### Values this system cites from other documents

| Document | Section / line | Cited content |
|---|---|---|
| `game-concept.md` | 155–161 | Pillar 2's six-row absence contract (header at 154, rows 156–161) ← the whole system |
| `game-concept.md` | 150 | "only Boss 5 consecutive losses are blocking" ← R2's deferred type |
| `game-concept.md` | 156 | "N = 2–3 boss checks per absence" ← `MAX_BOSS_CHECKS_PER_ABSENCE` |
| `game-concept.md` | 157 | "same boss 5 consecutive losses" ← R4 |
| `game-concept.md` | 159 | "after floor 100, an endgame state" ← R7 |
| `game-concept.md` | 160 | "losses from manual / submit-retry count" ← E4 |
| `game-concept.md` | 209–226 | Pillar 6 and "NOT an absence punishment" ← R2 / R6 |
| `floor-and-boss-definitions.md` | R8 / F5 | `levelCap = 20 + 10 × bandIndex` ← R6 |
| `floor-and-boss-definitions.md` | 25 | system 16 reads `levelCap` ← Dependencies (contradicted by R6, X6) |
| `floor-and-boss-definitions.md` | 437 | `UnknownFloorError`, no clamping ← E6 |
| `floor-and-boss-definitions.md` | R10 | `lootBand` ← OQ2 / X1 (frequency, not strength) |
| `xp-and-levels.md` | R4 / F3 / E1 | `isCapped` discards XP ← R6 / X4 |
| `systems-index.md` | 30 | the loss counter belongs to 16 ← R1 |
| `systems-index.md` | 256 | the `progression` slice's three fields ← R1 (now four, X5) |
| `state-envelope-and-migrations.md` | 118 | the `progression` slice ← R1 / X5 |
| `auto-explore-and-encounters.md` | F1 / anchors | `floorTimeSec` (40.0 nominal) ← F3 |
| `boss-build-check.md` | R5 | `passed` is a plain boolean ← Dependencies |

### Four clarifications that must be stated

**① `N = 3` is a dead rule in the MVP.** The MVP has only 3 checks, so this cap never binds. **It belongs to Alpha's 100 floors** (where a 24 h absence already yields 7 checks). To observe it in the MVP, `N = 2` is required.

**② The cap is deferred; the stall is blocking — but the stall blocks offline only.** This is the literal meaning of concept line 150. Making the cap blocking would violate Pillar 6's "NOT an absence punishment". **The stall blocks the offline auto-walk (`canWalk`), not manual submission (`maySubmit`) — the latter lets the player un-stall by winning, avoiding a permanent soft-lock.**

**③ One failure ends one absence.** So 5 consecutive losses span at least 5 absences (offline; online can complete within an hour). This is a direct consequence of R3 and R4, not a separate rule.

**④ Online manual submission is not constrained by `MAX_BOSS_CHECKS_PER_ABSENCE` and is not blocked by `stalled`.** It constrains offline progression only. Online goes through `recordManualAttempt` (leaving `checks` unchanged), and `maySubmit` is always true (except after clearing). **The difference is deliberate** — otherwise the player could only try 3 times a day, which is a punishment; and being locked out by `stalled` is a permanent soft-lock.

## Acceptance Criteria

**Every literal below was computed in Python on 2026-12-07.** `src/game/` currently has only `rules.ts` and `save/`, with **no** `progression` module yet — the "file" in each AC refers to the module the tests will land in (suggested `src/game/rules/progression.ts`, tests `tests/unit/run-progression/progression.test.ts`).

### Group A — `canWalk` / `maySubmit` and the stop reason (F1, F2)

| # | Assertion | How verified |
|---|---|---|
| **AC1** | `{floor 10, losses 1, checks 2, cleared false}` → `canWalk = true` | literal |
| **AC2** | `{floor 10, losses 1, checks 3, cleared false}` → `false`, `check-budget` | literal (boundary probe) |
| **AC3** | `{floor 15, losses 0, checks 0, cleared false}` → `canWalk = true` (**reaching floor 15 is not clearing; Boss 15 is still to be fought**) | literal |
| **AC4** | `{floor 10, losses 5, checks 0, cleared false}` → `canWalk = false`, `stalled`; **but `maySubmit = true`** | literal |
| **AC5** | `{floor 10, losses 5, checks 3, cleared false}` → `stalled` (**higher precedence than `check-budget`**) | literal (E7) |
| **AC6** | `{floor 14, losses 4, checks 2, cleared false}` → `true` | boundary |
| **AC7** | over a bounded enumeration `floor∈[1,15]`, `losses∈[0,6]`, `checks∈[0,4]`, `cleared∈{false,true}`: `stopReason(p) ∈ {'none','check-budget','floor-cap','stalled'}` (**F2 does not produce `'boss-lost'`**; event reasons tested separately, see AC10) | invariant (bounded domain) |
| **AC8** | within F2's state domain (excluding the `boss-lost` event path): `stopReason(p) = 'none' ⟺ canWalk(p) = true`, both directions | invariant (bounded domain) |

### Group B — Counting and clearing (R3, R4)

| # | Assertion | How verified |
|---|---|---|
| **AC9** | **offline** boss won (`recordOfflineCheck(true)`) → `losses = 0`, `checks = min(checks+1,N)`; when `floor<15`, `floor+1`, when `floor=15`, `cleared=true`/`floor-cap`. **Manual** boss won (`recordManualAttempt(true)`) → **identical** (`losses=0`, `floor+1`, `cleared` set at 15), **only `checks` unchanged** (R4, user ruling 2026-12-10) | literal |
| **AC10** | **offline** boss lost (`recordOfflineCheck(false)`) → `losses = min(losses+1,5)`, `checks = min(checks+1,N)`, `stopReason = (losses'>=5 ? 'stalled' : 'boss-lost')`; **online** `recordManualAttempt(false)` lost → `losses` likewise +1 (clamped), **but `checks` unchanged**, `stopReason` likewise `'stalled'`/`'boss-lost'` by threshold | literal (R3/R8) |
| **AC11** | when `losses > 0`, `floor` is a boss floor and `cleared = false`; "boss change" is unreachable while `losses > 0` (a boss change requires a win, which clears) — **invariant, does not test `lastBossId`** | structural (R4/OQ3) |
| **AC12** | `resetAbsence()` → `checksThisAbsence = 0`, everything else unchanged | literal |
| **AC13** | **(moved to system 18 integration)** within one absence's `resetAbsence`…stop window, `recordOfflineCheck(false)` is called at most once; `losses` increases by at most 1 per absence | integration (18) |
| **AC14** | `losses` always in `[0, STALL_THRESHOLD]`: `recordOfflineCheck(false)` at `losses = 5` returns unchanged (clamped); holds for any call path | invariant |

### Group C — Absence depth (F3, design-time accounting, **verification = recompute F3**)

| # | Assertion | How verified |
|---|---|---|
| **AC15** | from floor 1, 24 h → depth `min(1 + 36, 15) = 15`, `bossChecks = 3` | recompute F3 (nominal 40.0) |
| **AC16** | **structural, bounded domain**: for all `h≥0`, `absenceDepth(h, startFloor) ≤ 15` ⇒ `bossChecks ≤ 3 = N` ⇒ **`N=3` never truncates a legal transition** (the third check is the last available one). Prove by enumerating `floor∈[1,15]`, `losses∈[0,5]`, `checks∈[0,3]`, `cleared∈{false,true}`; 168 h is one sample, not the proof. **Does NOT claim `check-budget` is unreachable** - the reachable state `{floor 15, losses 1, checks 3, cleared false}` (win Boss 5 → win Boss 10 → lose Boss 15) derives `'check-budget'`; it can appear as a post-terminal derived query but is always pre-empted as an absence outcome by R3's `'boss-lost'`/`'stalled'` (see AC10) | structural (bounded enumeration) |
| **AC17** | with `N = 2`, an 8 h all-win absence **beats Boss 10** then stops on **floor 11**, `stopReason = 'check-budget'` (binds from 8 h, not only from 12 h) | recompute F3 |
| **AC18** | Alpha 100 floors, 24 h absence → 7 available checks truncated by `N=3` to **floor 16** (move-then-check: after beating Boss 15, floor=16; 16<100 so not `floor-cap`), `checksThisAbsence = 3` | recompute F3 |

### Group D — Stall (F4)

| # | Assertion | How verified |
|---|---|---|
| **AC19** | offline, one loss per absence → `stalled` after **5 absences** | literal |
| **AC20** | lose 4 → win 1 (clear, floor advances) → lose 1 later → **1 consecutive loss**, not 5 (real sequence, see E8) | literal (R4) |
| **AC21** | **(moved to system 18 integration)** a stall cannot trigger within a single absence: by AC13 (≤1 offline failure per absence) and `STALL_THRESHOLD = 5`, ≥5 absences are needed | integration (18) |

### Group E — Pure function and slice ownership (R1, R8)

| # | Assertion | How verified |
|---|---|---|
| **AC22** | in the target module `src/game/rules/progression.ts`, no assignment targets anything outside `{floor, consecutiveBossLosses, checksThisAbsence, cleared}` | static review |
| **AC23** | the target module references neither `levels` / `equip` / `bag` | `grep -nE 'levels|equip|bag' src/game/rules/progression.ts` zero hits (**note: `\|` is a literal pipe in POSIX ERE - use `|` for alternation; validate the regex against a fixture containing all three words first**) |
| **AC24** | the target module calls no `Math.random` / `Date.now` | `grep -nE 'Math\.random|Date\.now' src/game/rules/progression.ts` zero hits (positive-control first) |
| **AC25** | the target module does not call `resolveBoss` (`BuildError` is caught by 18 / the online path) | `grep resolveBoss …` zero hits |
| **AC26** | repo-wide `grep -rnE 'consecutiveBossLosses|checksThisAbsence' src/` matches only `progression.ts` and its test; any other hit must be justified in the commit body. **Also: writes to `floor` and `cleared` occur only in `progression.ts`** (`grep -rnE '\.floor\s*=|\.cleared\s*=' src/` same allow-list) | `grep` repo-wide (allow-list, positive-control first) |

### Group F — Endgame and out-of-range (R6, R7)

| # | Assertion | How verified |
|---|---|---|
| **AC27** | Boss 15 won (offline `recordOfflineCheck(true)` OR manual `recordManualAttempt(true)`) → `floor` stays 15, `cleared = true`, `stopReason = 'floor-cap'`; `maySubmit = false` | literal |
| **AC28** | for any `p` in the AC7 grid and every entry (`walkStep`, `recordOfflineCheck`, `recordManualAttempt`), `floor∈[1,15]`; `recordOfflineCheck(true)` at 15 returns 15, at `f<15` returns `f+1` | invariant (bounded domain) |
| **AC29** | **(folded into `canWalk`; `advanceable` deleted)** `canWalk`/`maySubmit` take only the four progression fields (type-level assertion, no `level`/`levelCap` parameters); called with an object carrying extra `level`/`levelCap`, any value gives the same result | structural (also reflected in AC23) |
| **AC30** | **(explicitly not done; not counted as this system's AC)** this system does not handle out-of-range saves: `floor=40` is refused by system 4's `UnknownFloorError`, tested in system 4's suite | — (bounds belong to system 4) |

### New (this revision)

| # | Assertion | How verified |
|---|---|---|
| **AC31** | **(system 18 integration)** each absence calls `resetAbsence()` exactly once before its first `canWalk()`; a save taken with `checksThisAbsence = 2` is 0 at the next absence's start | integration (18) |
| **AC32** | `stalled` (`losses = 5`) has an exit: `maySubmit` is true, and one manual win sets `losses = 0` and restores `canWalk` to true. **At `f=15` this recovery must combine AC27 (manual win sets `cleared`)** - not a blanket "canWalk recovers"; clearing at 15 is `floor-cap`, not walking on | literal (R4/R8) |
| **AC33** | **(system 18 integration, tagged DEFERRED-18)** an 8 h absence from floor 1 walks to floor 13 (at `floorTimeSec=2400`; 11–14 across 2200–2880, so the stable assertion is "`stopReason(p)` is `'none'` throughout and `AbsenceOutcome='time-expired'`", not the exact floor), and when time runs out system 18's `AbsenceOutcome` is `'time-expired'` (not `'none'`; this system's enum is not extended) | integration (18) |
| **AC34** | **(added this revision)** `walkStep(p)`: on a non-boss floor with `floor < floorCount` and `!cleared` → `floor+1`; on a boss floor, at floor 15, or once cleared → identity. E.g. `{floor 4}` → `{floor 5}`; `{floor 5}` → `{floor 5}`; `{floor 15, cleared:false}` → `{floor 15}` | literal (R8) |
| **AC35** | **(added this revision)** constant injection: `createProgressionRules(floors(15), {maxBossChecksPerAbsence:2, stallThreshold:5})` makes AC17's `N=2` behaviour hold without editing source; both knobs are read from `data/config.json`, with no hardcoded 3/5 in the module | literal (R8) |

### Explicitly not acceptance-tested

| Not done | Reason |
|---|---|
| how long a floor takes | belongs to systems 10 / 18 |
| the wall's verdict | belongs to system 15 |
| how XP is granted | belongs to system 7 |
| how the summary is laid out | belongs to system 21 |
| producing `time-expired` | belongs to system 18 (AC33) |
| **Pillar 6's per-band strength ceiling** | belongs to systems 3/4/9 (X1 / OQ2); this system caps only the level axis |

> **AC16 is the most important criterion in this GDD.** It asserts that `N = 3` **never truncates a legal transition** in the MVP (not "never fires"). If `N=3` ever truncates an advance after implementation, someone changed `FLOOR_COUNT`, changed the boss floors, or made a failure not end the absence - all three are structural errors. **(2026-12-10 review correction:** the old text said "`check-budget` never happens", an over-claim - it is reachable as a derived value, just never an absence outcome, because R3 ends that absence first.)
>
> **Two things this MVP cannot validate (recorded honestly)**: ① `check-budget` never appears as an absence outcome (AC16 - reachable as a derived value but always pre-empted by R3); ② a stall cannot trigger within a single absence (AC21). So any behaviour around online retries (OQ4) or return cadence (OQ6) will not be measured by Stage A until Alpha.

## Open Questions

| # | Question | Blocks | Answerable when |
|---|---|---|---|
| **OQ1** | **`N = 3` is a dead rule in the MVP. Should this knob become 2?** `N=2` would make an all-win absence stop on floor 11 after beating Boss 10 — observable and testable. But the concept says 2–3, and `N=3` was chosen for Alpha's 100 floors. **Keeping 3 means Stage A cannot validate this knob; switching to 2 means MVP players hit one unnecessary stop.** | this system's only MVP-visible knob | Stage A (this revision keeps N=3) |
| **OQ2** | **(rewritten; 2026-12-07 review disproved the old premise; citation updated 2026-12-10)** The old text asked "does `lootBand` really cap the gear axis". **Answer: it caps frequency, not strength.** System 9 states band-1/2 legendary `k_max=4`, PEN 90%, identical to each other; system 3's budget is constant `B=24`. **2026-12-10 correction:** band 0 was narrowed to common/rare on 2026-12-08, so band 0 is capped; band 1/2 are not. The real question is: **what is the band-1/2 strength ceiling, and where is it enforced?** And a second: "hang at a high band, do not advance" draws same-shaped gear more often - **frequency must also be capped**; whether band 1 keeps epic is loot OQ6. | all of Pillar 6 | **systems 3/4/9 re-review (high priority, not solvable in this file)** |
| **OQ3** | **(closed, this revision)** The old text asked which slice holds `lastBossId`. **Answer: none is needed.** R4's "clear on boss change" is derivable in this state machine — when `losses>0` you are on a boss floor, a boss change requires a win, a win already clears (see R4). This revision **adds no `lastBossId`**; what it adds is the `cleared` field (X5, needs system 1's approval). | — (closed) | answered |
| **OQ4** | **(re-filed to Pillar 4/5)** Should online manual submissions have a limit? **Not a Pillar 6 hole**: retries add no time-bought strength (only bounded loss-XP/loot, capped by the 5-loss stall). It is a **Pillar 4/5 hole** — the check is deterministic (system 15 has no RNG) and respec is free, so unlimited retries let the player **brute-force the build space** rather than "judge". Answer with a per-boss-instance consecutive-attempt cap, not a time cost. | Pillar 4/5's "judgement" | Stage A (re-file under Pillar 4/5) |
| **OQ5** | **Is `STALL_THRESHOLD = 5` a product decision or a numeric one?** Offline ≈ 5 days, but online the player can lose 5 times in **minutes** (E4). So it is "5 failures", not "5 days", a **soft-lock backstop** (and it never truly locks, since manual submission is always open), **and cannot be balance-calibrated**. | whether another measurable stall indicator is needed | Stage A |
| **OQ6** | **(new) Does return cadence become the ceiling?** `checksThisAbsence` is per absence, and the chest cap is per absence too; both refresh with return frequency: in Alpha an 8 h return never hits `N`, a 24 h return is always truncated to 3; chests fill in 18 h (≈40/day) vs 72 h (≈10/day), a 4× gap. This violates concept line 217, "the ceiling is a function of judgment, not return frequency". The root cause is that the budget is per **absence count**, not per **time**. **(2026-12-10 review correction:** `checksThisAbsence` **resets** per absence, but chests **cap** (not reset) - different mechanisms, state them separately; the frequency effect is ~6 checks/day (8–12 h) vs 1/day (72 h) ≈ 6× for checks, ~4× for chests. The old "weakly becomes the ceiling" understated it 4–6×.) | concept line 217 | systems 11/13/18 re-review |
| **OQ7** | **(new, 2026-12-10 review) Is the stall window a guaranteed same-band loot farm?** R3 (one loss ends the absence) + rooms not re-walked + chests accruing means the 5 absences before `stalled` fires yield 65–150 chests (by return cadence), up to ~225 items, ~11 band-2 legendaries. This directly conflicts with Pillar 6 "grinding a stuck floor yields zero marginal strength", and **the same X1 proof** (drops tune frequency not shape) refutes chest-system's "same-band chests yield no new strength" defence. The ruling must land in systems 3/4/9/11/13 (a per-band strength ceiling, or pause chest accrual while `stalled`). **This file only records and escalates; it does not unilaterally change chest accrual or `stalled` scope (both are user-locked).** | all of Pillar 6 | systems 3/4/9/11/13/18 re-review (high priority) |

**Things that are not open questions**:

- **The cap is deferred (stops only this absence)** — user ruling 2026-12-07.
- **The boss is the gate; level is just background** — user ruling 2026-12-07.
- **Losses are counted per boss instance** — user ruling 2026-12-07 (this revision proves: in this state, per-instance = per-floor, no `lastBossId` needed).
- **`stalled` blocks offline only; manual submission is always allowed** — this revision (2026-12-07 review ruling), prevents permanent soft-lock.
- **`'time-expired'` belongs to system 18's outcome; this system's enum is not extended** — this revision (2026-12-07 review ruling), this system stays clockless.
