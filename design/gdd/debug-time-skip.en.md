# Debug Time-Skip

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: user + Claude Code Game Studios
> **Last Updated**: 2026-12-12
> **Last Verified**: 2026-12-12
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-12-12 — OQ5: if `?cheat=1` hands "skip time" straight to a player, it bypasses Pillar 5 and Pillar 6 at once; OQ5 recommends narrowing it to "expose `skip` to a non-developer", but that scope is not yet ruled.
> **Implements Pillar**: **6 (Grinding cannot reach the answer)** primarily — concept line 563 states the `level_cap` curve "needs Stage A's debug-time-skip measurement"; **Pillar 2 (The road walks itself)** secondarily — the offline contract must be probeable, else the drift between tick and live is never found (concept line 589).

## Summary

**A time-skip for developers only**: given a save and a duration (`8h`, `3d`), it calls system 18's `simulate` to run that absence, commits through system 20's `save()`, and shows the result plus the full diagnosis on a panel. It contains no game rule itself — **it does not simulate, it injects time**. It exists because two design promises each need an instrument: the `level_cap` curve must be measured (Pillar 6), and offline/online bit-identity must be probeable (Pillar 2). Players never meet it; in a production build only `?debug=1` opens it.

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `offline-simulation, save-persistence`

## Overview

**One line**: given a save and a duration (`8h`, `3d`), it calls system 18's `simulate` to run that absence, then commits through system 20's `save()` — **it does not simulate, it injects time**.

**In a production build no player can reach it** (`?cheat=1` takes effect only in DEV builds; see R7/R8). It exists because two design promises each need an instrument:

1. **The `level_cap` curve must be measured, not estimated** (concept line 563): "how long a normal band clear takes vs how long reaching the cap naturally takes" can only be measured in a minute by skipping time. A loose curve breaks Pillar 6 (grinding cannot reach the answer); a tight one makes the cap itself a wall — **both are design failures, and neither failure is visible on paper**.
2. **Offline and online must be bit-identical** (concept line 589, index C-3): a tick-driven absence and 8 hours the player watched, if they differ anywhere, that difference *is* the reason C-3 exists. Without a repeatable time skip, "the difference" cannot be probed.

**Why it is not a player feature**: a time skip bypasses both Pillar 5 (the 5-loss stop) and Pillar 6 (the band-cap) — the former accumulates over real absences, the latter over drops within a band. `design/ux/return-summary.md:105` already settled this: **re-viewing the absence summary is a developer tool, not a player feature**.

**Its place in C-3**: not on the chain. It is a **caller**, sitting beside the boot path (system 20's R13 step 3), going through the **same** `simulate`. That is this system's only architectural contribution: **proving 18's input contract is complete enough to serve more than the boot path.**

## Player Fantasy

**This system has no player-facing Player Fantasy.** `Meta` / `Feature` layer; a player never meets it.

**But the developer has one, and it is this system's acceptance standard**: *"I can answer 'is this band's cap loose or tight?' in thirty seconds, and my answer matches what a player gets by actually sleeping a night."*

Quoting Pillar 6 verbatim: **"Waiting longer must be useless, or the ceiling is a function of return frequency, not of judgement."** Proving that requires being able to set return frequency to any value — **the time skip is that dial.**

Quoting Pillar 2 verbatim: **"The game advances while you are away, stopping only where you must appear."** "While you are away" is not directly observable; the time skip is its only repeatable stand-in.

> **That fantasy has a cost which must be admitted**: the moment a skip is **not** exactly equivalent to a real absence, both quotations above become false — the tool keeps producing numbers, but those numbers describe a game no player plays. **So this system's core rule is not "how to skip" but "every step of a skip must run the same code a real absence runs"** (R2/R3/R5).

## Detailed Design

### Core Rules

**R1 — It does not simulate. It hands a span of time to 18, then hands the result to 20 to commit.**

```ts
skipAbsence(
  state: GameState,          # from 20's load()
  seconds: int,              # seconds to skip
  tuning: SimTuning,
  session: SessionSlice,     # 20's session slice
) -> SkipResult
```

`SkipResult` = `{ state', outcome, diagnoses, saved: boolean, refused: RefusalReason | null }`.

**It contains not one game rule of its own.** Floors, drops, essence, loss streaks, chests — all produced by `simulate`. Any advancement rule written here becomes a second source of truth immediately, which is exactly what C-3 exists to prevent (18's R1 stance, carried over verbatim).

**R2 — It calls 18's `simulate`, not a copy of it.**

```ts
const { state', outcome, diagnoses } = simulate(state, elapsedSeconds, tuning)
```

**There is no second way to call it.** 18's Interactions table lists "boot path / system 22 debug-time-skip" side by side as `elapsedSeconds`' two origins — that pairing is this system's premise. **The moment 22 writes its own advancement loop, 18 and 22 give two different games** (concept line 589, reproduced exactly).

**R3 — `elapsedSeconds` is clamped before it reaches 18.**

```
elapsedSeconds = clamp(seconds, 0, IDLE_GAIN_CAP_SEC)   # 21600 (6 h), D-3
```

Clamping belongs to the **caller** (20's R5 clamps with `IDLE_GAIN_CAP_SEC`, see D-3). 22 is a caller, so 22 clamps to the same number.

**Why not let 18 clamp itself**: 22 must respect 20's same clamp, or the state it produces is one no player can reach — **and a state no player can reach cannot measure a player's curve**. **After D-3 that number goes from 604800 to 21600**: a player can earn at most 6 hours of gain, so "skip 7 days" and "skip 6 hours" must be identical in gain — that is exactly the property Pillar 6 wants, and the property the debug tool must be able to verify.

**R4 — It advances `session` so the skip is bit-equivalent to a real absence.**

A real absence does: `absent = now − lastSeenAt`; if `absent > ABSENCE_THRESHOLD_SEC` then `currentSessionId += 1`; `lastSeenAt = max(lastSeenAt, now)`; then runs 18.

A skip must do the same thing, substituting `lastSeenAt + elapsedSeconds` for `now`. **It calls 20's `advanceSession(session, lastSeenAt + elapsedSeconds)` (C-10/W-6) and does not assign itself** — 22 is not a writer of the `session` slice:

```
session' = advanceSession(session, session.lastSeenAt + elapsedSeconds)
```

20's `advanceSession` already does the `absent` test, the `currentSessionId += 1`, and the `lastSeenAt` high-water mark, and resets `absenceSettled` to `false` on a new absence. **The caller supplies `now`; system 20 supplies the semantics.**

**This step cannot be skipped.** Item provenance is decided by `pickedAt == currentSessionId` (19's rule): without the session advance, items that came into the bag during the absence are stamped `thisSession` and priced at 1.0 each — **one 8-hour skip hands out roughly 60 free essence**, which is precisely the hole 18's X10 and X19 spent a whole section plugging. **A time skip that does not advance the session is a back door around Pillar 6.**

**R5 — It commits through 20's `save()`, and never writes storage itself.**

```
if refused == null:
    saved = save(state').ok        # 20's save(); {ok:true} means committed (20's R14)
```

**22 never touches `localStorage`** (20 is the sole storage arbiter — its E14 / C-4). When `save()` returns `ok:false` this system **does not retry and does not silently drop** — it returns `saved: false` to the caller and the panel shows it (E6).

**R6 — Equivalence check: a finished skip must match a real absence field for field.**

After every skip the system **self-checks** (no need to wait for a test):

```
1. take state0, a copy of the pre-skip state
2. independently run simulate(state0, elapsedSeconds, tuning) again on the same state0
3. assert the two state' and outcome are deeply equal
```

**This is not redundant computation — it is this system's only proof of correctness.** What it catches is "somebody added a branch to 22" — an error that crashes nothing and only quietly distorts every measurement.

> **Behaviour on self-check failure**: the panel shows a red error (E5), `SkipResult` carries `refused = 'self-check-failed'`, **and nothing is committed**. **An untrustworthy measurement is worse than no measurement** — it will convince you a curve is fine.

**R7 — In a production build it exists, but only a URL parameter opens it.**

Every e2e and smoke check in this project runs against the `yarn build:single` artifact (`package.json`: `test:e2e: yarn build:single && playwright test`). **Compile-time stripping would make this system absent from its own acceptance tests**, so stripping was rejected (OQ1 records that ruling).

The shape follows the `?manual=1` precedent (`src/hook.ts:48`):

| Parameter | Effect |
|---|---|
| `?debug=1` | exposes `window.game.skip(n, unit)` and the diagnostic panel |
| `?cheat=1` | additionally exposes a player-side entry (**DEV builds only**, see R8) |
| neither | `window.game.skip` is `undefined`; the panel does not render |

**R8 — `?cheat=1` takes effect only in a DEV build.**

```
if (import.meta.env.DEV && params.get('cheat') === '1') { ... }
```

**This is the only place in the system that uses `import.meta.env.DEV`.** It guards "can a player use this", not "is the code there": in a production bundle `?cheat=1` does nothing, because the branch's condition is permanently false.

> **Knowledge gap (must not be assumed)**: `docs/engine-reference/web/` **does not cover `import.meta.env.DEV` semantics** — the only related record in that folder is `import.meta.url` becoming `undefined` under UMD/IIFE. That Vite's `import.meta.env` is a **compile-time-substituted constant** is **not claimed here as verified against the pinned version's docs** (`skill-authoring.md` obligation 4). Before implementation, measure it: run `yarn build` and grep the artifact to confirm the `?cheat=1` branch is eliminated or permanently false. **If it turns out not to be eliminated, R8's guarantee does not hold and it must switch to a runtime allowlist.**

**R9 — A skip does nothing a player does.**

It does **not** open chests (11/21), **not** submit a build (8), **not** allocate attribute points (12), **not** change companion stance (14). It only runs the absence. **To measure "the state after opening a chest", skip time first, then open normally** — two actions, each attributable.

**Why this rule is hard**: if a skip quietly opens chests too, then "chest essence output" is measured with opening timing mixed in — and opening timing is itself a rule X19 changed. **A tool that changes two things at once measures neither.**

**R10 — It advances nothing beyond what it should, and offers no post-skip correction.**

No `resetSave()`, no `setFloor(10)`, no `giveEssence(n)`. **To reach floor 10, skip enough time to walk to floor 10.** A tool that can set `floor` directly measures "behaviour after floor was set"; a floor 10 reached by skipping measures the player's floor 10.

> **What if it cannot get there?** Then that is itself a finding: the player cannot get there either, by design. **It is this system's most useful failure.**

### States and Transitions

**This system has no persistent state.** It has per-call local state and three surface switches.

| From | Event | To | Side effect |
|---|---|---|---|
| boot (`?debug=1`) | 22 is loaded, `window.game.skip` is wired | **ready** | panel can render; nothing is simulated |
| boot (no parameter) | — | **absent** | `window.game.skip === undefined`; panel not mounted |
| ready | `skip(n, unit)` called with `n ≤ 0` | ready | zero advancement, **no `simulate` call**, nothing committed (E1) |
| ready | `skip(n, unit)` with clamped `elapsedSeconds > 0` | **simulating** | calls `simulate` (R2) |
| simulating | `simulate` returns | **self-checking** | recomputes independently and compares (R6) |
| self-checking | equal | **committing** | advances `session` (R4) → `save()` (R5) |
| self-checking | unequal | **refused** | red error, nothing committed, `saved: false` (E5) |
| committing | `save().ok === true` | ready | panel shows this skip's result and the new save state |
| committing | `save().ok === false` | **save-failed** | shows the failure and `raw` (20's R8); **no retry** |
| ready / save-failed | another `skip(...)` | simulating | allowed — a prior failure does not lock the tool |

**Invariants**:

- **`elapsedSeconds ≤ IDLE_GAIN_CAP_SEC` always holds** (R3 clamps before the call).
- **One `skip` advances `currentSessionId` by at most one** (R4; same shape as 20's boot invariant).
- **`lastSeenAt` is monotonically non-decreasing** (R4 uses `lastSeenAt + elapsedSeconds`, never `Date.now()`).
- **A skip that does not commit changes no persistent field** — in both terminal states (`refused`, `save-failed`) the save is byte-identical to before the skip.
- **This system never reads `Date.now`** (R4 anchors on the save's `lastSeenAt`).

### Interactions with Other Systems

| System | Hard/soft | What this system calls / gives it | Bidirectionality |
|---|---|---|---|
| **18** offline-simulation | **hard (upstream)** | calls `simulate(state, elapsedSeconds, tuning)`; consumes `{state', outcome, diagnoses}` | ✅ 18's Interactions already lists "boot path / system 22" as two `elapsedSeconds` origins |
| **20** save-persistence | **hard (upstream)** | calls `load()` / `save()`; reads and writes the `session` slice (`lastSeenAt` / `currentSessionId`) | ⚠ 20's Dependencies does **not yet list this system** — see X2 |
| **2** counter-rng | **soft (upstream, read-only)** | panel shows `rng.cursor` and `rng.seed` | ✅ 2's line 598 states plainly that the debug panel showing RNG state belongs to system 22 |
| **17** failure-diagnosis | **soft (upstream, via 18)** | panel renders the full `Diagnosis` from `diagnoses[0]` (21 reads only the scalar) | ✅ 18's R1 already declares `diagnoses` exists for 22 |
| **4** floor-and-boss-definitions | **soft (read-only)** | panel shows `levelCap` and this floor's band, for reading the curve | ✅ read-only, no modification |
| **7** xp-and-levels | **soft (read-only)** | panel shows `level` / `xp` / `xpToNext` | ✅ read-only |
| **16** run-progression-stall-and-band-gate | **soft (read-only)** | panel shows `consecutiveBossLosses` / `checksThisAbsence` / `cleared` | ✅ read-only |
| **21** return-summary-panel | **none** | not called. **A skip never raises 21's panel** | ✅ 21 is the player surface; 22 is the developer panel |

**What this system requires of upstream**:

| Upstream | Obligation | If unmet |
|---|---|---|
| **18** | `simulate` is pure and callable by any caller | every skip differs from a real absence; the tool is void (R2) |
| **18** | returns `diagnoses[]` (0–1 full `Diagnosis`) | the panel loses the failure cause, keeping only the scalar |
| **20** | `save()` returning `{ok:true}` means committed (R14) | 22 cannot tell whether the skip actually landed |
| **20** | the `session` slice is readable and a caller can construct new `lastSeenAt` / `currentSessionId` | R4's equivalent advance is impossible |
| **18 / 20** | neither reads `Date.now` (18's R1; 20's F1 uses `max()`) | 22's `lastSeenAt + elapsedSeconds` anchor would disagree with them |

**What this system promises upstream**:

| Upstream | Promise |
|---|---|
| **18** | goes through the **same** `simulate`, never a copied advancement loop (R2) |
| **20** | commits only through `save()`, never touching `localStorage` directly (R5) |
| **20** | one `skip` advances `currentSessionId` by at most one, and `lastSeenAt` is monotonic (R4) |
| **all** | unreachable in a production build outside `?debug=1`; `?cheat=1` is DEV-only (R7/R8) |
| **21** | never renders on 21's behalf and never raises 21's panel (R9's stance, extended) |

## Formulas

**This system has three formulas, and none of them is a game rule** — they turn seconds into a skip, turn a skip's result into a curve, and bound how long one skip runs. **Not one game rule lives here** (R1).

All three literals were recomputed in Python (2026-12-12).

### F1 — Duration conversion and clamping

The skipSeconds formula is defined as:

```
skipSeconds(n, unit) = clamp(unitSeconds(unit) × n, 0, IDLE_GAIN_CAP_SEC)   # 21600

unitSeconds: 's' → 1
             'm' → 60
             'h' → 3600
             'd' → 86400
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `n` | number | 0 – 1000 | caller (console / panel input) | how many units to skip |
| `unit` | enum | `'s' \| 'm' \| 'h' \| 'd'` | caller | unit; defaults to `'h'` |
| `IDLE_GAIN_CAP_SEC` | int | **21600** | **system 20** (D-3, 2026-12-25) | 6 h offline gain cap; 22 clamps to the same number |
| `skipSeconds` | int | 0 – 21600 | calculated | the `elapsedSeconds` handed to 18 |

**Output Range:** `0 – 21600`. `n ≤ 0` → `0` (zero advancement, no `simulate` call, E1). When `unitSeconds(unit) × n` exceeds 21600 → **clamped to 21600 with `clamped: true` returned** (E2), so the caller knows "what you asked for is not what you got".

**Example:**

| Input | `unitSeconds × n` | Result | Note |
|---|---|---|---|
| `skip(8, 'h')` | 28,800 | **28,800** | the 8 h anchor (18's F1: exactly 12 floors) |
| `skip(1, 'd')` | 86,400 | **86,400** | one day |
| `skip(6, 'h')` | 21,600 | **21,600** | exactly the bound, **not clamped** |
| `skip(7, 'd')` | 604,800 | **21,600**, `clamped: true` | far past the 6 h bound; E2 |
| `skip(5400, 's')` | 5,400 | **5,400** | 1.5 h; usable for fine-grained probes |
| `skip(0, 'h')` | 0 | **0** | E1: no `simulate` call |

**Invariant:** `skipSeconds ≤ IDLE_GAIN_CAP_SEC` always holds — **clamping happens before `simulate` is called** (R3), so `simulate` never sees an out-of-range input.

> **Why `IDLE_GAIN_CAP_SEC` and not a bound of our own**: the goal is "measure the player's curve". The most gain a player can get is 6 hours (D-3); a tool that can skip 30 days produces states no player ever sees. **What is more useful still: skipping 7 days and skipping 6 hours must produce bit-identical results** — that is Pillar 6's minimal testable assertion.

### F2 — Band-cap utilization (the reason this system exists)

The capUtilization formula is defined as:

```
capUtilization(band) = (ENCOUNTER_COUNT × FLOORS_PER_BAND × xpReward) / bandXpCost(band)

bandXpCost:  band 0 → 7,600
             band 1 → 9,800      (×1.29)
             band 2 → 13,800     (×1.41)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `ENCOUNTER_COUNT` | int | **10** | system 10 (registry, pinned) | encounters per floor |
| `FLOORS_PER_BAND` | int | **5** | system 4 | floors per band (15 floors / 3 bands) |
| `xpReward` | int | 0 – 400 | system 4 (`EnemyRow.xpReward`) | XP per encounter; **currently unpriced** (7's OQ3) |
| `bandXpCost(band)` | int | 7,600 / 9,800 / 13,800 | system 7 (F1's cumulative table) | cumulative XP to finish a band |
| `capUtilization` | float | 0 – 1+ | calculated | what fraction of the cap level has reached when a band is cleared normally |

**Output Range:** `0 – 1+`. **The criterion (concept line 563 and 7's registry notes): target 0.70 – 0.90.** `< 0.70` → the curve is loose, `level_cap` never fires in play, Pillar 6's mechanic is invisible; `> 0.90` → the curve is tight, the cap itself becomes a wall, and a wall belongs only on a boss.

**Example** (`ENCOUNTER_COUNT × FLOORS_PER_BAND = 50` encounters per band):

| `xpReward` | band 0 | band 1 | band 2 | Reading |
|---|---|---|---|---|
| **40** (7's `XP_BASE` literal "40 XP = one level") | **26.3%** | 20.4% | 14.5% | ❌ all three bands far too loose; **the cap never fires in play** |
| **122** | **80.3%** | 62.2% | 44.2% | ⚠️ band 0 passes, bands 1/2 too loose |
| **157** | 103% | **80.1%** | 56.9% | ⚠️ band 0 too tight (cap becomes a wall), band 2 still loose |
| **221** | 145% | 113% | **80.1%** | ❌ bands 0/1 far too tight |

**This table is this system's first output, and it is already a finding**: **no single global `xpReward` puts all three bands inside 70–90%**, because `bandXpCost` grows 29–41% per band while each band's encounter count is constant (50). Either `xpReward` grows with band (making `band` a pricing input), or `ENCOUNTER_COUNT` grows with band. **That is joint work for systems 4 and 10; this system supplies only the criterion and the measurement** — recorded as **OQ3**.

> **This system does not set `xpReward` and does not set the curve's shape.** It only **measures** "what fraction of the cap does clearing a band reach". The table above uses literals already pinned by the concept and the registry, so it needs no time skip to compute; **what needs the skip is the next layer of validation**: whether real combat XP income equals `ENCOUNTER_COUNT × xpReward` (`timeout` / `permastunned` pay 0 XP, and an absence may be full of timeouts).

### F3 — How long one skip runs

The skipDurationBound formula is defined as:

```
simulatedSeconds = min(skipSeconds, (FLOOR_COUNT − floor + 1) × floorTimeSecMax)

primitiveCalls ≤ 30 × (FLOOR_COUNT − floor + 1)          # 20 rooms + 10 encounters
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `skipSeconds` | int | 0 – 21600 | F1 | this skip's seconds |
| `FLOOR_COUNT` | int | **15** | system 4 | total floors |
| `floor` | int | 1 – 15 | `progression` | the floor before the skip |
| `floorTimeSecMax` | int | **2,800** (`TIMEOUT_SEC = 60`); **3,400** (120) | 18's F4 | longest single-floor time |
| `simulatedSeconds` | int | 0 – 51,000 | calculated | seconds actually simulated |
| `primitiveCalls` | int | 0 – 450 | calculated | upper bound on 10's `advanceOneSecond` calls |

**Output Range:** `simulatedSeconds ∈ [0, 51,000]` (`floor = 1`, `TIMEOUT_SEC = 120`); `primitiveCalls ∈ [0, 450]`. **Neither depends on `skipSeconds`' 21,600 bound** — this is 18's F4 loop bound, inherited directly.

**Example:**

| `skipSeconds` | `floor` | `simulatedSeconds` | Meaning |
|---|---|---|---|
| 28,800 (8 h) | 1 | **28,800** | time runs out first (18: 12 floors walked) |
| 21,600 (6 h) | 1 | **21,600** | after D-3 `time-expired` fires at 6 h, almost always before `floor-cap` |
| 21,600 (6 h) | 1, `TIMEOUT_SEC = 120` | **21,600** | same |
| 5,400 (1.5 h) | 12 | **5,400** | fine-grained probe, does not complete a floor |

**Invariant:** a skip's cost **does not grow linearly with `skipSeconds`**. `skip(8, 'd')` and `skip(14, 'd')` at `floor = 1` both run **the same 42,000 seconds**, so the panel must show `simulatedSeconds` and not only `skipSeconds` (the same reason as E2).

> **This is the only reason `skipSeconds` and `simulatedSeconds` must be shown separately.** A panel showing only "skipped 8 days" invites the belief that 8 days ran; in fact it stopped after 11.67 hours — and **the curve measured is an 11.67-hour curve**. For `level_cap` calibration that distinction is decisive.

## Edge Cases

**E1 — `n ≤ 0` or `skipSeconds = 0`.**

Zero advancement. **No `simulate` call, no `session` advance, no commit.** Returns `{state: unchanged, outcome: null, saved: false, refused: null}`.

**Why not "call `simulate(_, 0)` and get a zero outcome"**: 18's E1 says zero advancement **must not call `resetAbsence`**, and on the production path it never receives 0 (20's 60-second threshold). If 22 called it anyway, it would become the only caller invoking `simulate` at `elapsedSeconds = 0`, entering the edge path 18 built specifically for "reopening the game within the same second". **A debugging tool should not put itself on the most dangerous path.**

**E2 — Requested duration exceeds `IDLE_GAIN_CAP_SEC`.**

Clamped to 21,600, `clamped: true`, **and it runs normally**. The panel must show both "what you asked for" and "what actually ran", plus `simulatedSeconds` (F3).

**Why not refuse**: developers often want a skip that is simply "long enough" to confirm `floor-cap` — refusing forces them to guess a number that just barely clears it. **Clamp plus disclose** is more useful, and cannot produce a state a player cannot reach (which is the bound's whole purpose).

**E3 — `save()` fails.**

`refused = 'save-failed'`, `saved: false`, and `state'` **remains valid in memory** (the next skip continues from it), but **the panel must show that the save was not committed**.

**Why the in-memory state stays valid**: a developer may deliberately chain several skips, each failing (quota full). **Rolling back the in-memory state on the first failure would make chained skips measure nothing.** But a failed commit must be conspicuous — otherwise they think they are testing the real save while testing a hallucination.

**E4 — Two consecutive skips with no `load()` in between.**

Allowed, and **the main usage**: the second skip starts from the first's `state'` and advanced `session`.

`currentSessionId` advances **once per skip** (R4), so two 8-hour skips advance two levels — equivalent to a player returning on two separate nights. **This does not conflict with 20's "at most one advance per boot"**: 22 is not the boot path; each of its `skip` calls is an independent absence.

> **This must be written down because it is the seam between two invariants**: 20's boot invariant constrains **boot**, and each 22 `skip` is semantically a fresh "boot". If someone wired 22 into `main.ts`'s boot sequence and called `skip` in the middle, that boot would advance two levels — **forbidden** (R7's prohibition: `?debug=1` exposes only `window.game.skip`, never wired into the boot sequence).

**E5 — Self-check disagrees (R6).**

`refused = 'self-check-failed'`, **nothing committed**, and the panel shows **the first difference between the two results** in red (field name plus both values).

**This is the only case where the system refuses to work**, and refusing is correct: a self-check disagreement means 18 or 22 has nondeterministic behaviour, and **any number produced in that state is untrustworthy. Erroring out is more useful than a number.**

**E6 — `save().ok === false` carrying `raw` (20's R8).**

The panel offers an "export raw" button that copies `raw` to the clipboard. **22 does not parse `raw` and does not attempt repair** — parsing and migration are 20's job.

**E7 — The save already has `cleared = true`.**

`skip` is called normally; 18 returns `floor-cap`, zero advancement (18's E9), `simulatedSeconds = 0`. **22 does not special-case it.**

**Why**: this *is* the answer to "what happens if you skip after finishing the game", and a developer needs to see it rather than have the tool block it. **A special case would hide a real behaviour.**

**E8 — The save's `submittedBuild === null`.**

18 walks normally and stops at the boss floor with `no-submitted-build` (18's R5). **22 does not submit a build on the player's behalf** (R9).

**That is a useful observation**: a fresh save walks to floor 5 in 8 hours and stops — which is exactly the shape of "a player's first night".

**E9 — `?debug=1` and `?manual=1` both present.**

Independent; neither affects the other. `?manual=1` sleeps the main loop (`window.game.step()` advances it), `?debug=1` exposes `skip`.

**The combination is this system's standard usage**: `?manual=1&debug=1` lets a developer step combat precisely while also being able to skip time — **two separate things, and they deserve separate parameters**.

**E10 — Corrupt save (`floor > 15`).**

18 throws `RangeError('save-floor-out-of-range')` (18's E10). **22 neither catches nor swallows it** — the exception surfaces to the console and the panel shows the original text.

**Why not catch it**: catching makes the tool look healthy while every skip actually throws. **A tool that turns exceptions into silence is worse than no tool.**

**E11 — `?debug=1` inside the `build:single` artifact, driven by a check.**

Playwright opens `dist-single/index.html?manual=1&debug=1` and `window.game.skip` exists. **This is a direct consequence of R7**: with compile-time stripping, this system's own checks (H's static/integration criteria) could not pass in e2e.

**E12 — `?cheat=1` in a DEV build.**

`window.game.cheat` exists; in a production build `?cheat=1` has no effect and `window.game.cheat === undefined` (R8).

**This criterion must be verified against two builds** (one served by `yarn dev` and one from `yarn build`) — **and it is the only test in this system that needs two builds.**

## Dependencies

**Upstream (hard, 2)**

| System | Kind | The interface this system uses | Status |
|---|---|---|---|
| **18** offline-simulation | **hard** | `simulate(state, elapsedSeconds, tuning) -> {state', outcome, diagnoses}` | ✅ In Review |
| **20** save-persistence | **hard** (new with D-3) | `IDLE_GAIN_CAP_SEC = 21600`; `advanceSession(session, now)` | ✅ one-way read |
| **20** save-persistence | **hard** | `load()` / `save()`; the `session` slice's `lastSeenAt` / `currentSessionId`; `ABSENCE_THRESHOLD_SEC = 60`; `save()` returning `{ok:true}` means committed (R14) | ✅ |

**Upstream (soft, read-only, 5)**

| System | Kind | What this system reads | Status |
|---|---|---|---|
| **2** counter-rng | **soft** | `rng.cursor` / `rng.seed` (panel display; 2's line 598 assigns this need to 22) | ✅ |
| **4** floor-and-boss-definitions | **soft** | `levelCap`, `bandIndex`, `FLOOR_COUNT = 15`, `EnemyRow.xpReward` (F2's input) | ✅ In Review |
| **7** xp-and-levels | **soft** | `level` / `xp` / `xpToNext`; F1's cumulative table (`bandXpCost`) | ✅ |
| **16** run-progression-stall-and-band-gate | **soft** | `consecutiveBossLosses` / `checksThisAbsence` / `cleared` | ✅ In Review |
| **17** failure-diagnosis | **soft (via 18)** | the full `Diagnosis` from `diagnoses[0]` (21 reads only the scalar) | ✅ In Review |

**Downstream: none.** This system is the project's **only system with no downstream** — nothing depends on it, because it is not on the production data flow.

**What this system requires of upstream**:

| Upstream | Obligation | If unmet |
|---|---|---|
| **18** | `simulate` is callable by any caller, and pure (no clock, no `Math.random`) | every skip differs from a real absence; the tool is void (R2) |
| **18** | returns `diagnoses[]` (0–1 full `Diagnosis`) | the panel is left with a scalar; the failure cause is unreadable |
| **20** | `save()`'s `{ok:true}` means "committed" (R14) | 22 cannot tell whether the skip landed |
| **20** | `session` slice fields are readable and constructible by a caller | R4's equivalent advance is impossible |
| **20** | `load()` has already run once before boot | 22 receives unconverted pre-migration state |

**What this system promises upstream**:

| Upstream | Promise |
|---|---|
| **18** | goes through the same `simulate`, **never a copied advancement loop** (R2) |
| **20** | commits only through `save()`, **never touching `localStorage`** (R5) |
| **20** | one `skip` advances `currentSessionId` by at most one (R4), and it is never wired into the boot sequence (E4) |
| **21** | does not render a player panel and does not raise 21's UI (R9) |
| **all** | in a production build only `?debug=1` reaches it; `?cheat=1` is DEV-only (R7/R8) |

**Known upstream defects (this system cannot fix them, only record them)**

| ID | Defect | Affects this system? |
|---|---|---|
| **18's X13** | system 10 has no per-second `advanceOneSecond` primitive | **yes** — 18's implementation is blocked, and so is 22's |
| **18's X14 / X15** | 11 has no `accumulateChests`, 13 has no `applyOverflow` | **yes (indirectly)** — 18 cannot run, so 22 gets no result |
| **4's X3 / 7's OQ3** | `EnemyRow.xpReward` is unpriced | **yes** — F2 can only compute the 40/122/157/221 hypotheses, not a conclusion |
| **20's Dependencies** | does not yet list this system as downstream | **no** — a bidirectionality gap only; see X2 |

## Tuning Knobs

**This system has exactly one real knob, and it is not a numeric one — it is "who can open it".**

| Knob | Value | Owner | Safe range | Larger | Smaller |
|---|---|---|---|---|---|
| `DEBUG_PARAM` | `'debug'` | **this system** | fixed, not tunable | changing it breaks every existing e2e check and developer habit | — |
| `CHEAT_PARAM` | `'cheat'` | **this system** | fixed, not tunable | likewise | — |

**Quantities that look like knobs but are not**:

| Quantity | Value | Why it is not a knob |
|---|---|---|
| `IDLE_GAIN_CAP_SEC` | 21,600 | owned by system 20 (D-3); 22 clamps to the same value (R3/F1) |
| `ABSENCE_THRESHOLD_SEC` | 60 | system 20's; 22 reads it to decide whether to advance the session (R4) |
| `FLOOR_COUNT` | 15 | system 4 |
| `ENCOUNTER_COUNT` | 10 | system 10 |
| `UNITS` | `s / m / h / d` | conversion constants, not design values (F1) |

**Why only two string knobs**: this system **carries no game value** — all of its numeric behaviour comes from 18's F4 and 20's F1. **If 22 had a "how far to skip" default knob of its own, it would become a second source of truth for "the default absence length"** — and that length is player behaviour, not a tool setting.

> **`DEBUG_PARAM` / `CHEAT_PARAM` being "not tunable" is a design decision**: they appear in e2e checks, developer scripts and every AC in this document. Changing one string silently voids every check, and **a voided check looks like a pass** (`skill-authoring.md` obligation 3).

## Visual/Audio Requirements

**This system has no visual or audio requirements** (optional section for `Meta` systems under this project's rules).

**The one visual seam**: the panel's **error state** must be distinguishable from the normal state (E5/E6/E10). That is not art-bible territory — it is a developer tool and does not pass through the art bible's palette. **A default `<pre>` plus a red border is enough**; any designed styling is wasted effort.

**Colour / type scale / SFX**: none.

## Game Feel

**This system has no Game Feel.** `Meta` category; the player does not operate it, so this section is optional for it under this project's rules.

**But the developer has one, and it decides whether the tool gets used**:

1. **An answer within thirty seconds.** From opening the panel to reading `capUtilization` is at most two steps (enter a duration → read row 6). **A skip that requires writing a script against the console will gradually stop being used** — and a calibration tool nobody uses is no tool.
2. **Failure must be conspicuous.** A self-check disagreement (E5), a failed commit (E6) and an exception (E10) must all be **red, top-of-panel, with the original text**. **A debugging tool that fails quietly produces quietly wrong data.**
3. **No guessing.** Every number on the panel is some system's verbatim output; 22 performs no "about" or "roughly" conversion (UI Requirements' prohibition table).

**Why rule 2 is hard**: every output of this system is a **measurement**. One silently failed skip makes `capUtilization` read low, and a low reading gets interpreted as "the curve is too loose" — **so somebody adjusts `xpReward` and breaks something that was not broken.** That is the only real harm this system can cause.

## UI Requirements

**This system has one UI surface: the developer diagnostic panel.** It is **not a player screen**, is not bound by 21's UX spec, and does not live in `design/ux/`.

**The six blocks the panel must show** (by information priority, not 21's order):

| # | Content | Source | Why it is required |
|---|---|---|---|
| 1 | **the `skip` input and result**: `n` / `unit` / `skipSeconds` / `simulatedSeconds` / `clamped` | F1 / F3 | "what you asked for" and "what it ran" must be visible together (E2) |
| 2 | **`stopReason` and `elapsedUsed`** | 18's R7 | the same fields 21 shows, but **verbatim**, with no sentence |
| 3 | **the full `Diagnosis`** (`axes` / `axis` / `gap` / `unit`) | 18's `diagnoses[0]` | 21 reads only the scalar; the full diagnosis exists only here |
| 4 | **save state**: `floor` / `roomsDone` / `cleared` / `currentSessionId` / `lastSeenAt` | 20 + 18 | to tell "what this skip actually changed" |
| 5 | **RNG state**: `rng.seed` / `rng.cursor` | 2 | 2's line 598 assigns this need to 22 |
| 6 | **band-cap reading**: `bandIndex` / `level` / `levelCap` / `capUtilization` | F2 + 4 + 7 | the reason this system exists |

**What the panel must not do**:

| Prohibited | Reason |
|---|---|
| must not translate `stopReason` into player sentences | that is 21's R4; two sentence sets will drift |
| must not show "about" or "roughly" | numbers are self-consistent (18's Game Feel 2) — even for a developer, an estimated number cannot calibrate anything |
| must not hide `simulatedSeconds < skipSeconds` | E2's reason; hiding it produces a false curve |
| must not offer a "correction" button (change floor / grant essence) | R10 |

**Technical shape**: plain DOM (one `<dialog>` plus `<pre>`), **no Vue**. Vue 3.5 is installed but not wired (CLAUDE.md's "Planned, not yet wired"); pulling it forward into this system would drag Stage B's `vue-panels` into Stage A.

> **📌 UX Flag — debug-time-skip**: this system has a developer panel. **It does not go into `design/ux/`** — `/ux-design` serves player screens, and `design/ux/return-summary.md:105` already settled that a debug tool is not a player feature. If a player-side surface is ever wanted, that is Stage B work and `/ux-design` runs then.

## Cross-References

**X1 — This system's gate is a runtime URL parameter, not compile-time stripping.** (Ruled in this session, 2026-12-12)

The first draft ruled "compile-time stripping (`import.meta.env.DEV`) plus a static AC". **That ruling is unimplementable under this project's build pipeline**: `package.json`'s `test:e2e` and `smoke` are both `yarn build:single && playwright test`, i.e. **every end-to-end check runs against the production artifact**. Compile-time stripping removes this system from that artifact, so its ACs could never pass. Changed to `?debug=1`, shaped after the `?manual=1` precedent (`src/hook.ts:48`).

**Back-fill owed**: none. **This is this document's own decision; nothing is owed upstream.**

**X2 — System 20's Dependencies does not yet list this system.** (Found in this session, 2026-12-12)

20's Interactions table lists 18 / 19 / 21 as downstream, **not 22**. Yet this system reads its `session` slice and calls its `save()`. **Back-fill owed**: add a `22 debug-time-skip` row to 20's Dependencies downstream table (reads `session`, calls `save()`).

**X3 — 22's clamp must equal 20's `IDLE_GAIN_CAP_SEC` (21600 after D-3).** (Checked in this session, 2026-12-12; updated 2026-12-25 with D-3)

20's R5 clamps with `min(absent, IDLE_GAIN_CAP_SEC)`, and this system's F1 clamps to the same number. **Two sites, one value; any change must touch both.** **After D-3, `MAX_ABSENCE_SEC` is no longer a gain bound** (it only guards clock jumps), so 22 no longer follows it.

**X4 — `EnemyRow.xpReward` is unpriced, so F2's criterion cannot yet be settled.** (Aligns with 4's X3 / 7's OQ3, 2026-12-12)

F2's table demonstrates the criterion with four hypotheses (40 / 122 / 157 / 221), **and its conclusion is that "no single global `xpReward` puts all three bands inside 70–90%"**. That needs 4 and 10 to decide jointly (`xpReward` growing with band, or `ENCOUNTER_COUNT` growing with band). **This system supplies the criterion and the measurement, not the decision.** That is OQ3.

**X5 — 2's RNG-state panel request and `return-summary.md:105`'s "re-view the absence summary" request land on the same panel here.** (This session, 2026-12-12)

Two scattered requests converge on one panel (UI Requirements rows 3 and 5). **That is not a coincidence**: both are "what a developer wants to see immediately after skipping time". Merged with no conflict.

## Acceptance Criteria

**24 criteria in 6 groups.** 〔Unit〕 is a pure-function test (offline, no DOM); 〔Integration〕 needs 18's and 20's real implementations; 〔e2e〕 runs against the `yarn build:single` artifact; 〔Static〕 is a source/artifact scan; 〔Manual〕 needs a human to look at the panel.

### Group A — Injecting time only, never simulating (R1 / R2)

1. **GIVEN** system 22's complete source, **WHEN** searching for game-rule implementations (direct calls to `dropOne`, `resolveFloorCombat`, `grantXP`, `admit`, `allocEvent`), **THEN** there are no matches; every game-state advance comes from `simulate`'s return value. 〔Static〕
2. **GIVEN** one `skip(8, 'h')`, **WHEN** recording every upstream function called, **THEN** there is exactly one `simulate` call and 22 itself calls `advanceOneSecond` / `onCombatResult` / `admit` / `grantXP` / `accumulateChests` **zero times**. 〔Integration〕
3. **GIVEN** system 22's source, **WHEN** searching for `stepFloor` / `resolveFloorCombat` / `dropOne`, **THEN** there are no matches (22 does not copy 18's advancement loop). 〔Static〕

### Group B — Duration conversion and clamping (F1 / R3)

4. **GIVEN** `skip(8, 'h')`, **WHEN** converting, **THEN** `skipSeconds = 28800`, `clamped = false`. 〔Unit〕
5. **GIVEN** `skip(6, 'h')`, **WHEN** converting, **THEN** `skipSeconds = 21600`, `clamped = false` (**exactly the bound is not a clamp**). 〔Unit〕
6. **GIVEN** `skip(7, 'd')`, **WHEN** converting, **THEN** `skipSeconds = 21600`, `clamped = true`. 〔Unit〕
7. **GIVEN** `skip(1, 'd')`, `skip(5400, 's')`, `skip(90, 'm')`, **WHEN** converting, **THEN** the results are 86400 / 5400 / 5400 respectively. 〔Unit〕
8. **GIVEN** any `(n, unit)`, **WHEN** converting, **THEN** `skipSeconds ∈ [0, 21600]` always holds (boundary tests: `n = 0`, `n = 1000, unit = 'd'`). 〔Unit〕

### Group C — Session advance and commit (R4 / R5 / 20's invariants)

9. **GIVEN** `session.lastSeenAt = T`, `currentSessionId = 3`, **WHEN** `skip(8, 'h')`, **THEN** `currentSessionId = 4`, `lastSeenAt = T + 28800`, and the save is written by `save()` exactly once. 〔Integration〕
10. **GIVEN** `skip(30, 's')` (`< ABSENCE_THRESHOLD_SEC = 60`), **WHEN** converting and advancing, **THEN** `currentSessionId` is **unchanged**, `lastSeenAt += 30`, and `simulate` **is called** (22 is not the boot path: the 60-second threshold decides whether the session rolls over, not whether a simulation runs — see OQ2). 〔Integration〕
11. **GIVEN** one `skip`, **WHEN** checking `currentSessionId`'s delta, **THEN** it is at most `+1`. 〔Unit〕
12. **GIVEN** one `skip`, **WHEN** checking `lastSeenAt`, **THEN** it is monotonically non-decreasing and **not equal to `Date.now()`** (R4 anchors on `lastSeenAt + elapsedSeconds`). 〔Unit〕
13. **GIVEN** system 22's source, **WHEN** searching for `localStorage` / `sessionStorage`, **THEN** there are no matches (R5: only through 20's `save()`). 〔Static〕
14. **GIVEN** `save()` returns `{ok:false}`, **WHEN** the `skip` finishes, **THEN** `saved = false`, `refused = 'save-failed'`, and **the in-memory `state'` remains valid** (the next `skip` starts from it, E3). 〔Integration〕

### Group D — Equivalence and self-check (R6)

15. **GIVEN** the same `state0` and `elapsedSeconds`, **WHEN** running once through 22's `skip` and once by calling `simulate(state0, elapsedSeconds, tuning)` directly, **THEN** both `state'` and `outcome` are **deeply equal** (field for field). 〔Integration〕〔Replay〕
16. **GIVEN** a deliberate offset injected so the self-check's two results disagree, **WHEN** the `skip` finishes, **THEN** `refused = 'self-check-failed'`, `saved = false`, and **the save is unmodified** (byte-identical). 〔Integration〕
17. **GIVEN** the self-check passes, **WHEN** inspecting `SkipResult`, **THEN** `refused === null` and `saved === true`. 〔Unit〕

### Group E — Boundaries and errors (E1–E12)

18. **GIVEN** `skip(0, 'h')` or `skip(-1, 'h')`, **WHEN** called, **THEN** `simulate` is called **zero times**, `save()` is called **zero times**, and `currentSessionId` is unchanged (E1). 〔Unit〕
19. **GIVEN** a save with `floor = 16` (corrupt), **WHEN** skipping, **THEN** `RangeError('save-floor-out-of-range')` **propagates** (not swallowed) and the panel shows the original text (E10). 〔Integration〕
20. **GIVEN** a save with `cleared = true`, **WHEN** `skip(8, 'h')`, **THEN** `outcome.stopReason = 'floor-cap'`, `simulatedSeconds = 0`, and **22 does not special-case it** (E7). 〔Integration〕
21. **GIVEN** a save with `submittedBuild = null`, **WHEN** `skip(8, 'h')`, **THEN** the party walks to the boss floor and stops with `no-submitted-build`; 22 **never submits a build on the player's behalf** (E8 / R9). 〔Integration〕
22. **GIVEN** `skip(21600)` (6 h) from `floor = 1`, **WHEN** it finishes, **THEN** `simulatedSeconds ≤ 21600`, **and the panel shows both `skipSeconds` and `simulatedSeconds`** (F3 / E2). **GIVEN** `skip(604800)` (7 d), **THEN** the result is **bit-identical** to `skip(21600)` (D-3: the excess is not counted), only `clamped` differs. 〔Integration〕

### Group F — Gating and unreachability (R7 / R8)

23. **GIVEN** the `yarn build:single` artifact, **WHEN** opened with `?manual=1&debug=1`, **THEN** `window.game.skip` is a function and the panel mounts (E11); **WHEN** opened with no parameters, **THEN** `window.game.skip === undefined` and the panel does not mount. 〔e2e〕
24. **GIVEN** the production artifact (`yarn build`), **WHEN** opened with `?cheat=1`, **THEN** `window.game.cheat === undefined`; **WHEN** the `yarn dev` server is opened with `?cheat=1`, **THEN** `window.game.cheat` exists. **Verify once per build** (R8 / E12). 〔e2e〕〔Manual〕

> **AC24's known risk**: it depends on `import.meta.env.DEV` being eliminated or permanently false under `yarn build`. **That behaviour is not verified against the pinned Vite 8.3.4 docs** (`docs/engine-reference/web/` does not cover it — see R8's knowledge gap). **If measurement shows it is not eliminated, AC24 fails and R8 must switch to a runtime allowlist** — this is the first thing to measure at implementation.

## Open Questions

**OQ1 — Gating mechanism: runtime URL parameters, ruled (2026-12-12).**

The first draft chose "compile-time stripping plus static ACs", but `yarn build:single` is the e2e artifact, and stripping would make this system absent from its own acceptance tests. **Ruled: change to `?debug=1` (X1).** Kept as a record — it is one instance of "how the checks run" constraining "how the feature is built".

**Blocking?** No (ruled).

**OQ2 — Should `skip` be bound by `ABSENCE_THRESHOLD_SEC = 60`?**

AC10 currently says "`skip(30, 's')` still calls `simulate` but does not advance the session". Rationale: 22 is not the boot path, and the 60-second threshold in 20's R13 conditions **boot** ("should this boot run the offline pass"), not the definition of "how short is too short to be an absence".

**But another reading holds too**: the 60-second threshold describes "the semantic threshold of the player being away", so a 30-second skip is not semantically an absence and should not run. **This would change AC10** and decide whether a developer can make second-level probes.

**Recommendation**: keep the current behaviour (run the simulation, do not roll the session) — second-level probes are one of this system's purposes (18's `time-expired` and chest-boundary probes need them).

**Blocking?** Not blocking implementation; blocking AC10's final wording. **Needs one pass over 20's R13.**

**OQ3 — No single global `xpReward` puts all three bands inside 70–90% (F2's table).**

`bandXpCost` grows 29–41% per band while each band's encounter count is constant (`ENCOUNTER_COUNT × FLOORS_PER_BAND = 50`). **This system cannot fix it**: `xpReward` belongs to system 4, `ENCOUNTER_COUNT` to system 10, `bandXpCost` to system 7.

**This is the system's most useful output**: before a line of code exists, it turns "band-cap calibration" from "tune one number" into "tune a coupling between two systems". **Recommended to confirm by measurement in Stage A with this system, then handle together with the 4 / 10 / 7 reviews.**

**Blocking?** Not blocking 22's implementation; blocking "does the `level_cap` curve hold", which is Pillar 6's core question.

**OQ4 — Does the panel need history (a record of several skips)?**

Right now it shows only "this skip" and "current save state". A developer calibrating band-cap will chain many skips, and history would save hand-copying.

**Cost**: history needs an in-memory array plus a "clear" button, and **must never enter the save** (it is session-local, unrelated to 20's `session` slice).

**Recommendation**: not for MVP. Chained records can be read from the console (`skip`'s return value carries `outcome`).

**Blocking?** No.

**OQ5 — What exactly does `?cheat=1` provide?**

R8 only states "DEV-only"; it does not say what it exposes. Possible shapes: `window.game.cheat.setFloor(n)` / `giveEssence(n)` / `unlockAll()`.

**This directly conflicts with R10** — R10 says "no post-skip correction". **Two readings**: (a) `?cheat=1` is an entry parallel to `skip`, explicitly labelled cheating, and R10 constrains only `skip`; (b) R10 covers every capability in this system, and `?cheat=1` only provides harmless relaxations such as "skip longer".

**Recommendation**: **take (b)**, and have `?cheat=1` do exactly one thing — expose `skip` to a non-developer (with a minimal panel). Reason: R10's argument ("a tool that can set `floor` measures behaviour after floor was set") has nothing to do with whose finger presses the button.

**Blocking?** Not blocking implementation; blocking AC24's full wording and R8's expansion.

**OQ6 — Where does `simulate`'s `tuning` argument come from?**

18's R1 gained `tuning: SimTuning` on 2026-12-12 (injecting `TIMEOUT_SEC` and others). For 22 to pass it, it must have a source. **Likely** `data/config.json` (the same source as `src/main.ts`'s `tuning`).

**Needs 18 and 6 to confirm** `SimTuning`'s field set and source. Without that, 22 can only pass a default — and **a default makes F3's dual 42,000 / 51,000 bound untestable**.

**Blocking?** Blocks half of F3's AC22 (the `TIMEOUT_SEC = 120` branch).
