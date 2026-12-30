# Return Summary Panel

> **Status**: In Review
> **Author**: user + Claude (design-system)
> **Last Updated**: 2026-12-14
> **Last Verified**: 2026-12-14
> **Design Review 2026-12-14**: **NEEDS REVISION** (`full` mode, 5 specialists + creative-director). This revision addresses 10 blockers: `present()` drops the stale `diag` argument (aligned with 18's X16); the `SummaryView` contract is added; screen 2 gets a closing scalar; the modal morning (`time-expired`, no diagnosis row) gets a payload; six arithmetic fixes in F1/F2 (n=0, Σ invariant, last-pool time, safe upper bound 461, 8.4 h/18 h); the empty-queue dead screen gets an exit; the close path is unified (the GDD wins: close → screen 2); upstream gaps (`Chest` fields, the `consumeChests` writer, the `absenceSettled` reset) are marked `〔BLOCKED〕` rather than asserted reachable; the false X4 is deleted; deps on 20/1 are added. **The verdict stays NEEDS REVISION as "fixes applied, awaiting re-review"** — see the changelog.
> **Implements Pillar**: Pillar 2 (the road walks itself) — primary, it is the proof the road walked; Pillar 5 (the Boss is the exam) — the failed axis is the panel's payload; Pillar 6 (grinding cannot produce the answer) — the panel must not read as a reward for waiting

## Summary

This system is **the first screen on return**: the player opens the game after an 8–24 h absence and it states, in one readable summary, "how far the road got, what happened while you were away, what to change next", then **lights the chests one by one**. It is Pillar 2's evidence screen — if the player cannot see that the road really moved overnight, the whole "the road walks itself" contract collapses into a login reward.

It does exactly three things: **read** (18's `AbsenceOutcome`, which carries 17's `failedAxes` scalar), **say** (one sentence per `stopReason`, one sentence for the failed axis with its unit, two numbers for essence and floor), **open** (calls 11's `openChest` chest by chest, lighting pools in art bible state 5's order, ending on one line of closing scalar).

It **does not**: compute any value (everything is read upstream), typeset the per-leg mechanism notes (that is 25's table), show an item list (concept 625: the panel gives scalars, not a list), or optimise the build (anti-pillar).

**It carries one hard constraint across the whole system: the panel is an instrument, not a certificate.** Concept 625 writes "the panel gives scalars" as measurable threshold 5; art bible state 5 writes "remembered", not "rewarded". So this system **may not say "you got stronger"** — it may only say "which floor you reached, how far short, which axis to change".

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `offline-simulation, save-persistence, essence-and-dismantle, failure-diagnosis, chest-system, loot-and-auto-pickup, bag-cap`

## Overview

**One absence, two screens, one click between them.**

```
boot → 18.simulate() → [screen 1: summary] → player taps "Open" → [screen 2: per-chest lighting sequence] → world layer (state 1)
```

**Screen 1 (summary)** answers three questions, one line each:

| Question | Data | Source |
|---|---|---|
| **How far did the road get?** | floor (`floor` / `floorsAdvanced`), the stop reason (`stopReason` sentence), elapsed time (`elapsedUsed`) | 18's `AbsenceOutcome` |
| **What came out of it?** | essence gain, bag gain | 13 / 19 (aggregated by 18) |
| **What should change next?** | the failed axis plus its unit-bearing gap (`axes` + `gap` + `unit`) | 18's `failedAxes` (17's scalar) |

**Screen 2 (sequence)** is the landing of art bible state 5: `chests.queue` calls `openChest` chest by chest, one light pool per chest, **lighting oldest to newest**, ending on one line of closing scalar that answers "what did it buy". This is the **only state in the whole game allowed to accumulate light**.

> **Honouring art bible state 5's literal "rarest last" is qualified (OQ1).** This system lights in **array order** (creation order), so "rarest last" is **probable, not guaranteed** — `tier` is rolled randomly at accumulation and is independent of time. Recorded honestly as OQ1.

**Why the two screens are mandatory** (user ruling 2026-12-10): state 4's character is "still · cold · judged"; state 5's is "returned · counted · warm · accumulated". **Putting both on one screen would make the instrument express a verdict and a reward at once** — art bible §2 says plainly "the diagnosis screen is a measuring instrument — an instrument does not get angry", and a screen that both judges and says "you're great" does neither cleanly.

**It owns no verdict, only wording.** `stopReason`'s semantics belong to 16/18, the axes and gap to 17, essence to 13. **The only original thing this system has is the sentence** — and the sentence is the whole difficulty.

> **⚠ Design prerequisite (verified 2026-12-14, recorded honestly).** This system is the **only MVP UI system designed before its UX/accessibility existed**. On 2026-12-11 `design/ux/return-summary.md` was written (type scale, focus order, touch sizes, screen-reader semantics), **Re-checked 2026-12-21**: the spec has advanced to `In Review` (B1–B6 applied), and `design/ux/interaction-patterns.md` **now exists** (2026-12-16); but `design/accessibility-requirements.md` was **deleted** (user ruling 2026-12-21), so **B2 and B4 remain open** — 21 may not be marked Done. `docs/engine-reference/web/modules/` not existing has no real bearing on a DOM panel (see "Missing prerequisites").

## Player Fantasy

**Positioning `[B] indirect`**. `Category: UI` → the **UI systems** row: lead `ux-designer`, support `game-designer` (information priority), `ui-programmer` (feasibility), `art-director` (visual direction), `technical-artist` (render constraints). The player does not "operate" this system — they **read** it — but those 15 seconds decide whether the whole core hypothesis holds.

**One-line fantasy**: **"I remember where you were, and I'll tell you why."**

**Player moment** (morning, a 5-minute daily return) — **two kinds, and the second is the norm** (mirroring 18's two real mornings, 18:45–56):

**Morning A — the build solved the wall** (minority):

> The panel says: **Floor 13. Time ran out; the road is still walking.**
> essence +12.
> "Open · 13" → 13 pools light left to right, closing line "3 to bag · 10 overflowed · +5 essence".

**Morning B — the build did not solve the wall** (the modal norm; an 8 h absence loses at the first wall):

> The panel says: **Floor 5. Stopped at the Boss.**
> essence +3.
> **✕ Failed: sustain — 27 short** (this row appears only on a boss-loss morning)
> "Open · 8" → sequence + closing scalar.

Reading it, the player knows two things: **where it got last night** (the floor really moved), **what to do now** (change sustain, not wait another day). **That is all.**

> **A structural fact that must be faced.** An 8 h absence starting from floor 1 with a build that has already solved the wall **ends in `time-expired` with `failedAxes = null`** (18's AC9/AC46) — that is the most common "the road ran clean" morning, and it **has no diagnosis row**; screen 1 is two lines. The fantasy "I'll tell you why" is delivered on such mornings as "the road is still walking, it did not stop"; only on a **boss-loss** morning is it delivered as "which axis was wrong". **The old draft wrote the boss-loss morning as the only example (and wrote it as floor 13 failing to Boss 15, an impossible scene) — that was wrong.** Measurable threshold 3 (≥60% can name the failed axis) **can only be measured on boss-loss mornings**; see OQ2.

**Why this is Pillar 5 rather than an extension of Pillar 2**: Pillar 2 says "the road walks itself", but **the player must be able to verify that claim**. The panel is the only evidence for "I believe it" — it gives checkable numbers (floor, essence, gap), not a "welcome back!". **Without it, Pillar 2 is a claim the player cannot falsify.**

**The four demands this fantasy places on the design**:

| Demand | Where it lands |
|---|---|
| **List checkable numbers**, not adjectives | R2 (every field is an upstream integer, no rounding) |
| **say which axis to change**, not "you got stronger" | R3 (axis + gap, never compared to last time) |
| **Opening is a visible sequence**, not a fait accompli | R5 (21 opens, lighting chest by chest) |
| **Quiet** — no animation, no audio impact | R8 (state 4's zero motion; the sequence only on screen 2) |

**What this fantasy does not promise**:

1. **It does not promise "you come back stronger".** The panel **never compares with the previous absence**. Pillar 6 says "grinding cannot produce the answer" — a panel saying "3 floors more than yesterday!" turns it into "waiting pays". **It states this one time, and never ranks.**
2. **It does not promise "a reward".** No full-screen gold, no "congratulations", no achievement sound. State 5's warmth is **light**, not emotion.
3. **It does not promise "to decide for you".** It gives the axis and the gap, **not advice**. Anti-pillar's wording: "the team can fight for itself, it cannot decide for itself."

> **An honest limit.** Half of this system's success depends on **the sentences**, and sentences cannot be unit-tested. The ACs can only pin "which words must appear, which are forbidden", not "whether this sentence reads like an instrument". **That needs a real-human readability test** (threshold 3: ≥60% of testers can name the failed axis on their own) — see OQ2.

## Detailed Design

### Core Rules

**R1 — This system computes no value. It reads, words, and displays.**

```ts
present(outcome: AbsenceOutcome | null, queue: Chest[]) -> SummaryView
```

**There is no third `diag` parameter in the signature.** The diagnosis scalar is **already inside `AbsenceOutcome.failedAxes`** (18's X16, 2026-12-12) — 18 states plainly "21's `present()` therefore no longer takes a third argument". The old `present(outcome, queue, diag)` created two sources (outcome and diag) with no way to adjudicate a conflict; it is **deleted**.

- **It does not recompute the floor**: reads `outcome.floor` / `outcome.floorsAdvanced`.
- **It does not recompute essence**: reads `outcome.essenceGained` (13's accumulator output, already summed by 18).
- **It does not recompute the gap**: reads `outcome.failedAxes.gap` and `.unit` (17's `scalar`; **the gap must carry its `unit`**, see R3).
- **It does not recompute drop rates**: `openChest` returns whatever it returns, and that is what is shown.

**The only "computation" is string selection** — which is exactly why this system exists.

**R1a — `SummaryView` is this system's sole public contract (to 25).**

```ts
interface SummaryView {
  floor: int;                          // outcome.floor, verbatim
  floorUnitLabel: string;              // "floor"
  stopSentence: string;                // one of R4's six; invalid value → raw string (E2)
  elapsedLabel: string | null;         // derived from outcome.elapsedUsed; the whole row is absent when null
  cappedNote: string | null;           // D-3: one line when the absence exceeded IDLE_GAIN_CAP_SEC, else null
  essenceGained: int;                   // verbatim, including 0
  bagDelta: int;                        // verbatim; rendered only when > 0
  bagRowVisible: boolean;               // bagDelta > 0
  diagnosisRow: {
    axes: Leg[];                        // outcome.failedAxes.axes, ordered
    axis: Leg | null;                   // primary axis
    gap: int | 'INFINITY';              // the primary axis's own gap
    unit: Unit;                         // 'damage' | 'ms' | 'milli‰/s' — R3 formatting needs it
    fromLastAbsence: boolean;           // true = axis is 16's lastFailureAxes (zero checks this absence)
    renderedText: string;               // "✕ Failed: sustain — 27 short" or "Last stopped at: …"
  } | null;                             // failedAxes null → null (row omitted entirely)
  primaryButton: { label: string; chestCount: int } | null;  // non-null only when queue non-empty
  closeButton: { label: string };       // always present (R7 / E1: the empty queue must still exit)
  sequence: {
    poolCount: int;
    sequenceMs: int;                    // F1; screen 2 absent when 0
  };
  closingScalar: {                      // screen-2 closing, computed by F3; filled only after screen 2 plays
    openedCount: int;
    admittedCount: int;
    overflowedCount: int;
    essenceFromChests: int;
    renderedText: string;               // "10 chests · totals to bag / overflow / essence"
  } | null;
}
```

> **D-3's two-line split (2026-12-25).** An absence counts at most 6 hours toward progress (system 20's `IDLE_GAIN_CAP_SEC`). So when a player is away 10 hours, `elapsedLabel` must not say only "away 10 hours" — that makes the player think the other 4 hours were counted and then swallowed. `elapsedLabel` says the **counted** duration ("6 h counted"); `cappedNote` says the **difference** ("you were away 10 h; everything past 6 h does not count toward progress"). `cappedNote === null` iff `absent ≤ IDLE_GAIN_CAP_SEC`. Neither line is part of the diagnosis row (the diagnosis row speaks only of the failed axis).

**Why this type must exist.** It is the only boundary between 21 and 25 (25 is undesigned); 25's engineer cannot start without a field list here. **Which is exactly why this system can be reviewed independently while `design/gdd/vue-panels.md` does not exist.**

> **Where `fromLastAbsence` comes from.** 18's R7a: when this absence had zero checks (from the 6th night, `stalled`), `failedAxes` comes from 16's persisted `lastFailureAxes`. **Without this flag the panel prints "✕ Failed" on a morning that was never fought** — that is a lie. See the Dependencies obligation on 18 (`〔BLOCKED〕`: 18 does not yet emit this boolean).

**R2 — Screen 1 is **three rows + one number**, not a table.**

| Zone | Content | Hard rule |
|---|---|---|
| **① Read position** | `floor` + the `stopReason` sentence + "gone N hours" | both must be present; the elapsed time derives from `outcome.elapsedUsed` (18's UI constraint) |
| **② Read output** | `essenceGained`; if `bagDelta > 0`, add "bag +N" | essence is always shown (0 included) |
| **③ Read diagnosis** | one sentence from `outcome.failedAxes`' `axes` + `gap` (with `unit`) | **the whole row is absent when `failedAxes` is null** (18's UI constraint) |

**Three rows is the ceiling, not the goal.** **AC5** pins "information rows ≤ 3" (not the old draft's mistaken "AC9 of 12 ACs" — AC9 is "no item names"). Concept 625's threshold 5 is "scalars, not a list", and a four-row table is already a list.

> **`lossesAtStop` lands inside ①, adding no row.** 18's UI constraint requires the `boss-lost` sentence to read "attempt N/5" when `lossesAtStop > 0`. It folds into the stop sentence itself (`R4`), **taking no fourth row** — so the 5-loss countdown is visible without breaking the three-row ceiling.
>
> **`roomsDone` lands inside ①, adding no row.** 18 says it is "a one-time reading for 21 (report room progress when time expires mid-floor)", but **must not stand alone as a progress bar**. It folds into the floor: "Floor 11 · Room 6". This stops the 60 s/battle morning (18's F1: an 8 h absence reaching only floor 11) from being under-reported by the floor alone.

> **Why essence is shown even at 0.** "0 essence" is information (this time nothing accumulated to enough to dismantle); **hiding it would make the player think the panel dropped something**, and the panel's credibility is this system's only asset (18's Game Feel 2). `bagDelta = 0`, by contrast, is **not shown** — that is the normal case, and "bag +0" is noise. **The difference: essence is a ledger that belongs on every return; the bag delta is an occasional event.**
>
> **Screen 1's essence is combat drops, not chests.** That is 18's F5 definition (`essenceGained = Σ applyOverflow(…drops_i…)`, combat stream only). Screen 2's chest overflow is **a separate ledger**, presented by screen 2's closing scalar (R5a / F3) — **the two are never merged or netted against each other**.

**R3 — The diagnosis row states the axis and gap (with unit), not advice, not comparison.**

```
legal:   "Failed: defence — 27 short"          (unit = damage)
legal:   "Failed: sustain — 12.9 ‰/s short"     (unit = milli‰/s)
legal:   "Failed: output — 2.4 s short"         (unit = ms)
legal:   "Failed: output, sustain"  (multi-axis: names them only, no cross-unit number)
forbidden: "You need more penetration"  (advice)
forbidden: "Better than last time"      (comparison)
forbidden: "You got stronger"           (evaluation)
```

**The gap must carry its `unit`, and the number always belongs to the named axis.** 17's F4 / AC34 states that a consumed gap **must carry its `unit`** — `gap` is damage on the `survival` leg, milli‰/s on `heal`, milliseconds on `ttk`, and **a unitless "27 short" is unreadable on the heal/ttk legs**. 17's own example is `gap = 12916, unit = 'milli‰/s'`.

**Format by unit:**

| `unit` | Printed as |
|---|---|
| `'damage'` | the integer verbatim ("27 short") |
| `'ms'` | ms → seconds, one decimal ("2.4 s short") |
| `'milli‰/s'` | per-mille → ‰/s, one decimal ("12.9 ‰/s short") |
| `'INFINITY'` (sentinel, see E5) | "unkillable" / "cannot be killed", no number |

**With multiple axes (`axes.length > 1`), name the axes only and print no number** — because the primary and secondary axes can differ in unit, and printing them together is exactly the "name one axis, print another axis's number" error 17 warns about.

**No advice** is the anti-pillar's direct requirement ("the team can fight for itself, it cannot decide for itself"). **No comparison** is Pillar 6's direct requirement: a panel saying "better than last time" turns "waiting" into "progress".

**No evaluation** ("got stronger" / "not bad") is art bible state 4's "an instrument does not get angry" — **and an instrument does not congratulate either.**

**R4 — `stopReason`'s six values, one sentence each, and the sentences must differ. The stop sentences are parameterised by `lossesAtStop` and `STALL_THRESHOLD`.**

| `stopReason` | Sentence (EN copy) |
|---|---|
| `floor-cap` | Cleared it. The road is done. |
| `boss-lost` | Stopped at the Boss. **(when `lossesAtStop > 0` → "Stopped at the Boss — attempt N/{STALL_THRESHOLD} failed.")** |
| `stalled` | Stuck — {STALL_THRESHOLD} losses in a row to the same Boss. |
| `check-budget` | Checks used up this time; continue next time. |
| `time-expired` | Time ran out; the road is still walking. |
| `no-submitted-build` | Stopped at the Boss — you have not submitted a build yet. |

**`{STALL_THRESHOLD}` is an injected value, not a literal.** `STALL_THRESHOLD` is a tunable knob in system 16 (safe range **3–8**, registry `output_range: [3,8]`). **The old draft hardcoding "five in a row" was wrong** — if 16 sets it to 3, the panel lies. 21 reads it as a **display dependency** (see Tuning Knobs).

**The six sentences must be pairwise distinct** (AC11). This is not typesetting fastidiousness: if `stalled` and `boss-lost` shared a sentence, the player would think "one more night will do it", and that is precisely the misreading Pillar 2 guards against. **`lossesAtStop`'s "attempt N/5" folds into the `boss-lost` sentence**, making the 5-loss countdown visible (18's UI constraint) without adding a fourth row.

> **`no-submitted-build`'s sentence is the most important one in this system.** System 8's E3 says it is **every new save's necessary path**, and "that is not a judgment, it is a puzzle". **This system is where that puzzle is dissolved** — so the sentence must plainly say "you have not submitted yet", not "you failed".

**R5 — Screen 2 has 21 drive the opening, lighting chest by chest.**

```ts
for chest of queue (oldest → newest):          # array order = creation order (F2)
    { items } = openChest(chest, chest.lootBand, floor)   # pure, does not advance the cursor (11 F3)
    for item of items:
        { bag, admitted, overflowed } = admit(bag, item)   # 19; per item
    if any overflowed:
        { essence, remainder } = applyOverflow(essence, n, provenance)  # 13; once per event
    consumeChests(chests, 1)                   # 11 — 〔BLOCKED: 11 has no such writer, see X5b〕
    light this chest's light pool
```

**21 calls only 11's `openChest`, never 9's `dropOne` directly.** `openChest` (11 F3) internally follows system 9's `dropOne` path; 21 does not perceive item shape (consistent with the 17/25 split). The old pseudo-code `dropOne(items) → admit(19) → overflow → 13` is not any real signature (9's is `dropOne(seed, eventId, lootBand, floorIndex)`, 19's is `admit(bag, item)`); it is **deleted**.

**Overflow calls 13 once per event, not per item.** 19's `admit` returns only `{admitted, overflowed}` counts; 13's `overflowYield(acc, n)` takes an item count `n` and returns the increment and remainder (19's F1, 13's R2). Calling 13 per item would double-count `floor(n/200)`.

**`lootBand` is the one recorded when the chest was produced (`chest.lootBand`), not the current one.** See E12 — and the `chest.lootBand` field does **not exist** right now (〔BLOCKED: X5, 11 does not store it〕). Until 11 is fixed, R5's behaviour degrades to "use the current band", which is the known Pillar 6 hole.

**Order: oldest to newest, rarest last.** Art bible state 5's words: "the queue lights pool by pool left to right, rarest last — the player reads 'how long I was gone, and in what order it came back'".

**Why 21 opens rather than 18** (user ruling 2026-12-10): if 18 had opened them at absence end, the sequence would be gone before the panel appeared. **11 assigns `eventId` at accumulation and `openChest` uses the pure `nextUint32`, so who opens and when changes no random value** — this is a **display-layer transfer**.

**R5a — Screen 2 shows one line of closing scalar when it ends.**

After the sequence runs, screen 2 shows one line:

```
10 chests · totals to bag / overflow / essence
```

```
closingScalar = {
  openedCount     = chests opened this screen 2
  admittedCount   = Σ admit(item).admitted      # items into the bag
  overflowedCount = Σ admit(item).overflowed    # items overflowed
  essenceFromChests = Σ applyOverflow(...).essence  # essence produced by chest overflow
}
```

**Why this line is mandatory.** The absence fills the bag (18's F5), so most of screen 2's items go down 19's overflow channel and are credited to essence via 13 — **and screen 1's `essenceGained` does not include that** (it is combat drops). **Without the closing line, the player watches 13 pools light, the wallet changes, and has no idea by how much**, and R2 says the panel's credibility is this system's only asset. **This line is a scalar, not an item list** (concept 625 permits it: counts beyond "essence + floors + failed axes" are still scalars).

> **Show the total only, not per chest.** `100 chests · 3 items · 97 overflowed · +48 essence` is still three or four integers, not a list. **`overflowedCount` is the landing of 19's "21 shows the overflow count" obligation** (19:148/295).

**R6 — Opening is atomic: a chest is either fully opened or not opened.**

If mid-way `RangeError('rng-cursor-exhausted')` or any exception fires, **opened chests are kept, unopened chests are untouched**, and the queue is truncated at the unopened position (`consumeChests` applies only to opened chests). **Opened chests are not rolled back** — that would make "something already seen disappear", violating Pillar 1's (you never die, you only retreat) promise.

> **In-chest atomicity applies too.** If item 2 of a 3-item chest throws in `admit` (it should not, but R6 cannot assume), **that chest is treated as not fully opened**: items already admitted are kept, but the chest is **not** removed from the queue (`consumeChests` is not called) — otherwise the unopened item 3 would vanish forever. This differs from the strict reading of "a chest is fully opened or not opened": **it is "items into the bag are kept, the chest stays in the queue", with "no rollback" outranking "whole-chest atomicity"**, because Pillar 1 outranks convenience.

**R7 — The panel appears at most once per absence, and screen 2 cannot be skipped (it can be accelerated).**

It shows on the **first boot** after an absence ends. The player **may close screen 1**, but what closing does depends on whether the queue is empty — **this is this system's only exit rule, and the GDD decides it** (user ruling 2026-12-14, overriding `design/ux/return-summary.md`'s Esc-straight-to-world):

| Screen | Queue non-empty | Queue empty |
|---|---|---|
| **Screen 1 · close / Esc / button** | **go to screen 2** (start opening) | **go to the world layer** (`absenceSettled` set true) |
| **Screen 2 · Esc** | no effect (once the sequence starts it must finish) | — |

**With an empty queue the button reads "Close", not "Open".** The old draft's "the button shows only when `queue.length > 0`" would turn the empty-queue screen into **a fully static screen with zero interactive elements and no Esc on touch** — no way out. Fixed: **the button always exists, its label follows the queue** (`primaryButton` and `closeButton` are never both absent).

**Once screen 2's sequence starts it must finish** — it cannot be skipped. Skipping a light-pool sequence deletes "how long you were gone".

> **But screen 2 must be accelerable.** See R9: tap once to accelerate, tap again to light all. **"Accelerable" is not "skippable"** — acceleration still shows the order; skipping would hide it.

**R8 — Zero motion, except screen 2's light pools.**

Screen 1 **does not move on entry**: no sliding, no number rolling, no breathing/loop. Art bible state 4: "the only zero-motion state in the whole game". (**A one-shot 120–160 ms mount fade is allowed** — §7.1 states plainly that panels appear/disappear with a one-shot transition; what is forbidden is ongoing motion and loops, see the UX spec's Transition table.)

Screen 2 **is the only thing that moves**: light accumulates, pools light in order. **No particle burst, no screen shake, no audio impact** (art bible state 4's "no full-screen red, no shake, no audio drowning the text" applies in state 5 too — state 5 is warmth, not an explosion).

> **Reduced motion (`prefers-reduced-motion`).** Screen 1 is unchanged (already zero ongoing motion). Screen 2 **keeps the sequence** (the order is semantics, not decoration), but **drops the brightness fade**, replacing it with a 120 ms hard switch. **What is removed is the transition, not the sequence** — see `design/ux/return-summary.md`'s reduced-motion section; 21 follows it.

**R9 — The sequence length is capped and player-controlled.**

```
totalMs = min(Σ perChestMs, SEQUENCE_CAP_MS)      SEQUENCE_CAP_MS = 6000
```

- **Default 450 ms per chest**, 30 chests = 13.5 s → **compressed to 6 s**.
- **Tap once → accelerate to 2×**; tap again → light all immediately (but **still in order**, see below).
- **A 30-chest absence should not make the player wait 13.5 seconds**, but **nor should the sequence vanish in 0.5 s** (that is not seeing the order).

**Precise acceleration timing (the old draft left it undefined, so AC24 was untestable):**

```
accelState = { phase: 'playing' | 'instant', startedAt, remainingMs, litCount }

tap 1: remainingMs ← remainingMs / 2          # remaining duration halves, not a whole recompute
       thereafter each unlit pool's interval = perChestMs / 2
tap 2: phase ← 'instant'
       remaining pools light one per frame (≈16.7 ms/pool), still oldest to newest
```

- **Click window: legal from sequence start to end** (including the 120–160 ms mount fade).
- **Lit pools do not change** (what the player saw does not disappear).
- **"Total halves" means the remaining duration halves from the instant of the click** — a mid-sequence click does not make the whole duration half the original, so AC24 must be tested in "remaining" terms.
- **The second tap does not "light all in 0 frames"**: 30 pools in one frame is exactly the "vanish in 0.5 s" R9 opposes. Instead **one pool per frame**, ~0.5 s for 30 — the order is still visible.

> **The 6-second number is this system's only real timing choice**, derived from concept line 24: **the daily return session is 5–15 minutes**. 6 s is about 2% of a 5-minute session — enough to be seen, not enough to annoy. See OQ3.

**R10 — This system does not write the save.**

It reads `AbsenceOutcome`, reads `chests.queue`. The opening's writes go through **11 and 19's pure functions** (the writers of their slices); this system only calls, never assigns.

**Concretely**: `chests.queue`'s shortening is done by 11's `consumeChests`; `bag` by 19's `admit`; `essence` by 13. **This system, at no point, returns a value containing a direct assignment to a `GameState` field.** 21 returns a `SummaryView` (R1a), a read-only view — it hands it to 25 to render and contains no state.

> **But 21 is still the only write-trigger on the boot path.** Calling 11/19/13's writers really does change `GameState`. **The boundary is not "21 does not change state", but "21 never directly assigns a `GameState` field — change happens only through a pure writer's return value"** (the UX spec's "architecture concern" flags this: who triggers `save()` belongs to the boot transaction, see X9).

**R11 — The panel never shows the same absence twice.**

`session.absenceSettled` (**already landed**, defined by system 20's R10/R11; **not "unlanded" as the old draft said**) is the criterion: after screen 2 ends (or screen 1 closes with an empty queue) it is set true and persisted **through 20's `settleAbsence(session)`** (C-10/W-6: 21 does not assign directly); the next boot that sees it true does not show the panel. **Otherwise the player reopening the game would repeatedly see the same absence's rewards** — and that also **re-opens the chests**: a second entry to screen 2 finds the queue empty, but if the queue has leftovers (R6's interrupted case) it would pay out twice.

> **The read mark is set when screen 2 ends (or the empty-queue screen 1 closes), not when screen 1 ends.** See E9: closing mid-way would lose unopened chests, so the mark cannot be set early. This matches 20's R11.

> **✅ X2 closed 2026-12-25.** System 20's `advanceSession(session, now)` (its R11b) sets `absenceSettled` back to `false` when it detects a new absence (`absent > ABSENCE_THRESHOLD_SEC`), and advances `currentSessionId`. **The panel no longer "never appears after migration".** 21 sets it true via `settleAbsence(session)` and 20 resets it to `false`; both go through 20's writers, and 21 never assigns.

**R12 — The panel does not show an item list.**

After opening it does not list "you got: worn bracer ×3". **Concept 625's words: "the panel gives scalars, not a list of items".**

Items are visible in **the bag** (25's panel) and **the light pools on the ground** (24's render). **This system shows only counts and order, never a list.**

> **This does not conflict with art bible state 5.** State 5 makes "lighting order" the carrying element — **order is the shape of time, not the names of things**. The player sees 7 pools light and need not know what is in each.

### States and Transitions

**This system has no persistent state** (R10); only two screens within one session.

| From | Event | To | Side effect |
|---|---|---|---|
| boot (has absence) | 18 returns a non-null `outcome`, and `absenceSettled` is false | **screen 1** | reads `outcome`, zero writes |
| boot (`outcome = null`) | the player turned offline progression off | **world layer** | no panel; 21 not called (E4) |
| boot (`outcome` already read) | `absenceSettled` is true | **world layer** | no panel; no duplicate opening |
| screen 1 | close / Esc / button, and `queue` non-empty | **screen 2** | starts opening chest by chest |
| screen 1 | close / Esc / button, and `queue` empty | **world layer** | `absenceSettled` set true and persisted (E1) |
| screen 2 | sequence ends | **world layer** | `chests.queue` emptied; `absenceSettled` set true and persisted |
| screen 2 | interruption (exception) | **world layer** | queue truncated at the unopened position (R6); `absenceSettled` set true |

**Invariants**: screen 1 **precedes** screen 2; every chest on screen 2 is opened exactly once; **the panel appears ≤ 1 time per absence** (R11); **every reachable state has at least one interactive exit** (including the empty queue, see R7).

> **Can "absence but empty queue" happen?** Yes — a short absence (e.g. 30 minutes) whose `CHEST_INTERVAL_S = 2160` boundary was not crossed may already hold old chests. **Screen 2 shows every chest in the queue, not only this absence's** — because the queue is not un-capped at 30 and is never decremented (11 R1). **Old chests are the player's too**; dropping them violates Pillar 1.

### Interactions with Other Systems

| System | Hard/soft | What this system reads/calls | Bidirectional? |
|---|---|---|---|
| **18** offline-simulation | **hard** | all **10** `AbsenceOutcome` fields (floor/stopReason/essenceGained/bagDelta/failedAxes/elapsedUsed/roomsDone/lossesAtStop/floorsAdvanced/overflowCount); `null` semantics | ✅ 18 lists this system downstream; ⚠ missing the `axesFromLastAbsence` flag — see X10 |
| **17** failure-diagnosis | **hard** | **only** `axes` / `axis` / `gap` / `unit` (not `notes`) | ✅ 17 line 655 already declares it |
| **20** save-persistence | **hard** | `session.absenceSettled` (R11), `session.autoOpenChests` (E11) | ✅ 20 lists this system downstream; ✅ the `absenceSettled` reset hook is provided by 20's `advanceSession` (X2 closed 2026-12-25) |
| **1** state-envelope | **soft** | no direct interface; if `Chest` gains a field it must go through its migration chain (via 11/20) | ⚠ indirect — see X5 / X5b |
| **11** chest-system | **hard** | `openChest(chest, chest.lootBand, floor)`; `consumeChests(chests, n)` (**does not exist**); `chests.queue` shape | ⚠ see X3 / X5 / X5b / X6 |
| **9** loot-and-auto-pickup | **hard (via 11, indirect)** | `openChest`'s internal `dropOne` product — **21 does not call 9 directly** | ✅ via 11 |
| **19** bag-cap | **hard** | `admit(bag, item)` (per item), overflow counts | ✅ |
| **13** essence-and-dismantle | **hard** | `applyOverflow(essence, n, provenance)` (once per event) | ✅ |
| **25** vue-panels | **hard (downstream)** | this system's `SummaryView` (R1a), sequence events, closing scalar | ❌ undesigned |

**What this system requires of upstream**:

| Obligation | If unmet |
|---|---|
| 18's `stopReason` always within the six-value set | a seventh value has no sentence (E2) |
| 17's `gap` carries `unit` | "27 short" is unreadable on heal/ttk legs (R3 / AC34) |
| 11's `openChest` is pure, `eventId` assigned at accumulation | opening order affects output (R5 breaks) |
| 11's `Chest` records `lootBand` (at production) | band drift; Pillar 6's gate is bypassed (E12 / X5) |
| 11 provides the `consumeChests(chests, n)` writer | re-entering screen 2 re-opens the same chests (R5 / X5b) |
| 20 sets `absenceSettled` back to `false` on a new absence | the panel never appears (R11 / X2) |
| 18 emits the `axesFromLastAbsence` boolean | a never-fought morning prints "✕ Failed" (X10) |

**What this system explicitly does not do**: compute any value (R1), recommend a build (R3), compare history (R3), show an item list (R12), typeset the per-leg notes (that is 25), write the save (R10), animate the absence process (18's Game Feel 3).

## Formulas

**This system's entire "math" is three formulas, and none is a balance value — they are timing, set operations, and closing counts.** All balance values live upstream (18's anchors, 13's essence, 17's gap); this system recomputes none (R1).

### F1 — Sequence length and per-chest interval

The sequence-timing formula is defined as:

```
sequenceMs(n)     = 0                                     if n = 0   # E1: no screen 2
sequenceMs(n)     = min(n × PER_CHEST_MS, SEQUENCE_CAP_MS) if n ≥ 1
perChestMs(n)     = 0                                     if n = 0
perChestMs(n)     = floor(sequenceMs(n) / n)              if n ≥ 1
lastChestMs(n)    = sequenceMs(n) − (n − 1) × perChestMs(n)           # final interval (see below)
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `n` | int | 0 – 30 | `chests.queue.length` (11's `CHEST_CAP = 30`); **n = 0 goes to E1** |
| `PER_CHEST_MS` | int | **450** | this system |
| `SEQUENCE_CAP_MS` | int | **6000** | this system |
| `sequenceMs` | int | 0, or 450 – 6000 | calculated |
| `perChestMs` | int | 0, or 200 – 450 | calculated (when n ≥ 1) |
| `lastChestMs` | int | 0, or perChestMs … perChestMs+29 | calculated (the final interval, **not** a "remainder") |

**Output Range:** `n = 0 → sequenceMs = perChestMs = 0` (no screen 2); `n ≥ 1 → sequenceMs ∈ [450, 6000]`, `perChestMs ∈ [200, 450]`.

> **The old draft's three errors are fixed.** (1) The variable table wrote `n ∈ 0–30` while the formula `sequenceMs/n` divides by zero at n = 0 — now an explicit n = 0 branch. (2) The old invariant `Σ perChestMs + lastChestExtraMs = sequenceMs` **is false taken literally (a sum over n terms)**: n = 14 gives 14×428 + 436 = 6028 ≠ 6000; **the correct invariant holds over n−1 intervals**: `(n−1)×perChestMs + lastChestMs = sequenceMs` (13×428 + 436 = 6000 ✓; 12×450 + 450 = 5850 ✓). (3) The name `lastChestExtraMs` was misleading — it holds the **whole final interval** (n = 14 is 436 ms, of which only 8 ms is "the part above perChestMs"; n = 29 gives 26 ms extra), so it is renamed `lastChestMs`.

**Example (Python recompute 2026-12-14):**

| n | `n × 450` | `sequenceMs` | `perChestMs` | `lastChestMs` |
|---|---|---|---|---|
| 1 | 450 | 450 | 450 | 450 |
| 7 | 3,150 | 3,150 | 450 | 450 |
| 13 | 5,850 | 5,850 | **450** (uncapped) | 450 |
| **14** | 6,300 | **6,000** | 428 (capped) | **436** (8 over) |
| 20 | 9,000 | 6,000 | 300 | 300 |
| 29 | 13,050 | 6,000 | 206 | **232** (26 over) |
| 30 | 13,500 | 6,000 | **200** | 200 |

**Invariants:** `sequenceMs ≤ SEQUENCE_CAP_MS`; `perChestMs` is non-increasing over n ∈ [1,30] (13→14: 450→428; 29→30: 206→200); **`(n−1) × perChestMs + lastChestMs = sequenceMs` always** (n ≥ 1); `perChestMs(13) = PER_CHEST_MS` (**14 chests is the compression hinge**).

> **After D-3 the real `n` is ≤ 10, so compression never triggers.** A 6 h absence yields **10 chests** (21,600 / 2,160 = 10 exact); 10 × 450 = 4,500 ms ≤ `SEQUENCE_CAP_MS` 6,000, so every chest is a full 450 ms with no compression. **F3's formula is unchanged** (it is the general definition over `n ∈ [1,30]`; n = 13/14/30 remain formula points), but the **operating point** moved from "8 h → 13 chests" to "6 h → 10 chests": the hinge `n = 14` and the cap `n = 30` are now **both unreachable** (6 h gives only 10).
>
> **`PER_CHEST_MS`'s safe upper bound is 461, not 500.** The first compression happens at the **first** value with `13 × PER > 6,000`: 13 × 461 = 5,993 (no compression), 13 × 462 = 6,006 (compression). So the safe range is **300–461**, 461 being the max that keeps an 8 h absence uncompressed. The old draft (and registry line 1589) writing "500" picked an **already-compressed** value.
>
> **Why the remainder goes to the last pool (the precise definition after the rename)**: `6000 / 14 = 428.57`, floored 428, the first 13 intervals total 5,564 ms, the last pool needs to reach 6,000 — **a final interval of 436 ms** (8 ms over the regular one). It goes to the last pool rather than being spread because it is **at most n−1 ms, and the last pool is the last one seen** — giving it no more than 29 ms costs nothing.

### F2 — Light-pool lighting order

The lighting-order formula is defined as:

```
order = queue                                  # array order = creation order (append-only, see below)
interval[k]  = perChestMs      for k < n−1     # the first n−1 intervals are equal
interval[n−1] = lastChestMs                    # the final interval absorbs the remainder
revealTime[0] = 0
revealTime[i] = revealTime[i−1] + interval[i−1]
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `order` | `Chest[]` | the raw `chests.queue` array | 11's `queue`: **append-only, never decremented, truncation cuts only the prefix** (11 R1 / E6) |
| `poolGapMs` | int | **0** | this system (adjacent pools **do not overlap**, see art bible §2.3 state 5) |

**Output Range:** `revealTime[i]` strictly increasing; **the last pool lights at `revealTime[n−1] = (n−1) × perChestMs`, held to `sequenceMs`** (a `lastChestMs − perChestMs` difference until the last pool finishes itself).

> **The old draft's "the last pool lights at `sequenceMs`" was wrong** — it lights at `(n−1)·perChestMs` (n = 7 is 2,700, not 3,150; n = 14 is 5,564, not 6,000), which the old draft's own n = 7 example already showed. **Fixed.**

**Example:** `n = 7` → pools light at `450 × i` ms: 0 / 450 / 900 / 1,350 / 1,800 / 2,250 / 2,700 ms; the last pool is held to 3,150 ms when the sequence ends.

**Invariants:** `revealTime` strictly monotone; **array order = creation order** (see below) — **there is no `createdAtSec` field**.

> **The sort key is not `createdAtSec` — that field does not exist.** The old F2 sorted by `(chest.createdAtSec, chestIndex)`, but system 11's `Chest = { eventId, tier }` (chest-system.md:156) **has no `createdAtSec` at all**, and `chestIndex` is not a field either. The queue is append-only (11 line 80, "never lost, never decremented"), manual out-of-order opening leaves only a **subsequence**, and interruption cuts only the **prefix** — so **the array index already is creation order**, and the "sort" was a no-op masking a missing field. **Deleted; the array order is used directly.** If 11 later adds a stable creation-order key (e.g. monotonically increasing `eventId`), an explicit `sort by eventId` is equivalent to array order.
>
> **"Rarest last" is probability, not a guarantee (OQ1).** System 11's `tier` is drawn by `weightedPick` at accumulation, **independent of creation time** — strict time order **does not guarantee** the last pool is rarest. **This system currently uses strict time order** (the "how long I was gone" semantics matter more), consistent with OQ1's "option A". **Art bible's literal "rarest last" awaits a ruling; the implementation does not change.**

### F3 — Closing scalar

The closing-scalar formula is defined as:

```
closingScalar = {
  openedCount       = chests successfully opened this screen 2
  admittedCount     = Σ_{box} Σ_{item} admit(item).admitted
  overflowedCount   = Σ_{box} Σ_{item} admit(item).overflowed
  essenceFromChests = Σ_{box} applyOverflow(essence, overflowedInBox, provenance).essence
}
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `openedCount` | int | 0 – 30 | chests actually opened this screen 2 (< queue length if interrupted) |
| `admittedCount` | int | 0 – 3·openedCount | 19's `admit`, per item |
| `overflowedCount` | int | 0 – 3·openedCount | 19's `admit`, per item |
| `essenceFromChests` | int | ≥ 0 | 13's `applyOverflow` (**chest stream**, separate from `essenceGained`'s combat stream) |

**Output Range:** all four counts ≥ 0; `admittedCount + overflowedCount = Σ items in opened chests` (19 F1 conservation).
**Invariant:** **`essenceFromChests` and `outcome.essenceGained` are two independent accumulator instances** — the former is chest overflow, the latter combat overflow (18's F5). **Never merged, never compared.**

> **This line is R5a's landing and the "panel credibility" patch.** The old draft lacked it: screen 1 showed `essenceGained` (combat), and screen 2 credited overflow essence to the wallet without showing it — the player watched the wallet change without knowing by how much. Concept 625 permits this scalar (counts beyond "essence + floors + failed axes" are still scalars, not an item list).

## Edge Cases

**E1 — Very short absence, empty queue.**

Grouping: `outcome` non-null (there was an absence) but `chests.queue.length = 0` (under 36 minutes, or the queue was already cleared by the last session).

**Handling**: screen 1 displays normally, **screen 2 is skipped**, straight to the world layer; `absenceSettled` is set true and persisted (20's E9, same meaning). **The button reads "Close", not "Open · 0"** — a button that does nothing is worse than no button, and **a dead screen with no button is worse still** (the old draft hid only the button, which left the empty-queue screen unable to exit, see R7).

**E2 — `stopReason` gains a seventh value.**

**Impossible** — 18's R7 / F3 define a closed six-value set, and AC14 pins it. But if upstream breaks contract (adds a value without syncing this system): **show the raw `stopReason` string**, do not crash, do not guess a sentence.

**Why handle it this way**: a UI showing the raw `check-budget` is far easier to spot and fix than one that crashes or shows "unknown" (`skill-authoring` obligation 1: do not assert what you do not know). **Also** log a console warning.

**E3 — `failedAxes = null` but `stopReason = 'boss-lost'`.**

A theoretical contradiction — a loss necessarily produces a diagnosis. **Handling**: **show the stop sentence only, no diagnosis row**, and log a console error.

**Why not add a "unknown reason" line**: that would disguise an upstream defect as player-facing information, and the player would start guessing. **One row fewer beats one false row.**

**E4 — `outcome = null` (the player turned offline progression off).**

**Do not enter the panel**, straight to the world layer (18's E16: `null` means not called). **Do not show "advanced 0 floors"** — off and zero-progress must be distinguishable.

> **⚠ Conflicts with 18's UI constraint (needs a ruling).** 18's UI constraint table (offline-simulation.md:770) requires "when the absence was not called (`null`), show 'the road is stopped'", while this system's E4 says "do not enter the panel". **The two cannot both hold.** Currently implemented per E4 (do not enter the panel), **recorded as OQ7** — showing "the road is stopped" in the world layer is 25's job, not 21's.

**E5 — `outcome.failedAxes.gap = 'INFINITY'` (the Boss is unkillable).**

Displayed as "**unkillable**" or "**cannot be killed**", **never `Infinity`**.

**Why**: `INFINITY` is a sentinel in 17's `scalar` (its F4), not a string for the player. **"Unkillable" is its semantics** — and semantics is the only thing this system owns (R1).

**E6 — An exception mid-opening (`RangeError('rng-cursor-exhausted')` or any throw).**

**Opened chests are kept** (items already in the bag, essence already recorded), **unopened chests are untouched**, the queue truncates at the unopened position (R6). The panel shows **the number opened**, does no animation wrap-up, and goes straight to the world layer.

**Why not roll back**: rollback would make already-"seen" items disappear, violating Pillar 1. **Why not make them up next time**: you can — the unopened chests remain in the queue and **open together at the next absence's end** (E1's "old chests are the player's too").

**E7 — The absence is clamped to 6 h; a normal morning never reaches the cap.**

System 20 clamps the absence to `IDLE_GAIN_CAP_SEC = 21600` (6 h, D-3) before handing it to 18, so **the maximum `n` on the normal path is 10** (21,600 / 2,160 = exactly 10). `CHEST_CAP = 30` is only reached on **abnormal input** (bypassing 20's clamp); there the panel shows the queue's real length and does not explain "why there aren't more".

> **After D-3 the "18 h saturation" case is unreachable, and the old draft's worked example for it was fabricated.** `30` is a **structural upper bound** (guards integer overflow), not a design saturation point (concept line 169, corrected 2026-12-25): 24 h / 72 h / 168 h absences are all clamped to 6 h by 20 and yield the same as 6 h. **The panel does not explain this** — explaining "why there aren't more" would turn a design decision into a lecture; **the stop or output row naturally shows the real duration** (essence, floor).

**E8 — Two chests accumulate in the same second (very short absence + boundary alignment).**

`CHEST_INTERVAL_S = 2160` is an integer multiple of a second, so **two chests cannot accumulate in the same second** — unless `stepChests` is called with non-standard input. **Handling**: order by queue index (F2's invariant), no crash.

> **After F2 switched to array order, E8's "ordering" question disappears.** The old draft worried about "chests sharing `createdAtSec` ordered by `chestIndex`" — since `createdAtSec` is no longer the sort key, that concern is moot (F2). **This section is kept only to record the argument that "two chests in one second is impossible".**

**E9 — The player closes the game mid screen 2.**

Next boot: `chests.queue` holds the **unopened part** → screen 1 shows again (the same `AbsenceOutcome` — **note `outcome` itself is not persisted**, see X8; here it means "the same result recomputed"), and screen 2 continues from the remaining chests.

**This is R11's precise definition**: the read mark is set when **screen 2 ends**, not when screen 1 ends. **Otherwise a mid-way close would lose unopened chests** — and that is exactly what Pillar 1 forbids.

> **The only guarantee of idempotency is `consumeChests` + `absenceSettled`.** The old draft treated R6's interruption truncation as the guarantee, but 11 **has no** writer (X5b) — `openChest` is pure and does not delete chests. **Until 11 provides `consumeChests`, E9's implementation will re-open the same batch of chests.** 〔BLOCKED: X5b〕

**E10 — `floorsAdvanced = 0` but there are chests.**

A 6 h absence where the team is already `stalled` (16's `isStalled`): the floor does not move, and **chests do not accumulate either** (11's N-C: `dueCount = 0`, the 2026-12-25 ruling superseding the 2026-12-04 "keep accumulating"). **Chests accumulated before the stall are not lost** and open as usual (11 R2/R5).

**Handling**: display "Floor N. Stuck." + "M chests accumulated before the stall" (M = queue length at the stall) normally. **The two pieces do not contradict** — the road stopped, and new chests stopped, but existing stock is not deducted. **That is the reading under which Pillar 2 and Pillar 6 both hold**: what stops is "time buys new shapes", not "items already held".

**E11 — The player turns "auto-open chests" off in settings.**

Concept line 69: "players will set offline to 'auto-open chests' to get a longer opening sequence on return" — it presupposes a toggle.

**Handling (user ruling 2026-12-14): the semantics are "auto = open at accumulation", opposite to concept 69's literal words, see X7.** If `session.autoOpenChests = true` (the default): chests are **opened at accumulation** (11's R7), `chests.queue` is empty → screen 2 does not play, **screen 1's button is "Close"**. If `false`: chests stay in the queue, and on return are **opened chest by chest by screen 2** — **that is the real "a longer sequence on return"**.

> **Concept 69's phrasing must be withdrawn.** The original "set auto-open to get a longer return sequence" is logically self-contradictory: **auto-opening makes the return queue shorter, and the sequence vanish.** The real semantics are "turn auto-open OFF → open them yourself on return → a longer sequence". 11's R7, this system's E11 and 20's `autoOpenChests` all implement "auto = open at accumulation"; **concept 69 is withdrawn verbatim** (recorded as X7).

> **The toggle's storage belongs to system 20 (`session.autoOpenChests`, landed, default true).** This system reads it, does not write it.

**E12 — The displayed `lootBand` differs from the chest's production band.**

The player cannot change `lootBand` during an absence (it is floor-derived), so in theory this does not happen. But if **the band changed during the absence** (the team advanced to a higher band), **which does opening use?**

**Handling**: use **the `lootBand` recorded when the chest was produced**, i.e. the one 11 wrote on the chest at accumulation. **Not the current one** — otherwise an 8 h-old chest would roll loot from the band 8 h later, and the band is Pillar 6's only gate.

> **But `chest.lootBand` does not exist yet (〔BLOCKED: X5〕).** 11's `Chest = { eventId, tier }` does not store the band. **Until 11 is fixed, this section is a spec description, not verifiable behaviour** — the implementation can only degrade to "use the current band", which is exactly what this section forbids. **Attribution: 11's missing field; 21 records and waits.**

## Dependencies

### Upstream (9, all designed)

| System | Hard/soft | What this system reads/calls | Status |
|---|---|---|---|
| **18** offline-simulation | **hard** | all **10** `AbsenceOutcome` fields; `null` semantics | ✅; ⚠ missing the `axesFromLastAbsence` boolean (X10) |
| **17** failure-diagnosis | **hard** | **only** `axes` / `axis` / `gap` / `unit` (its F4 forbids reading `notes`) | ✅ 17 line 655 already declares it |
| **20** save-persistence | **hard** | `session.absenceSettled`, `session.autoOpenChests` | ✅ designed; ✅ the reset hook is in 20's `advanceSession` (X2 closed) |
| **1** state-envelope | **soft** | no direct interface; `Chest` field additions must go through it (via 11/20) | ⚠ indirect (X5 / X5b) |
| **11** chest-system | **hard** | `openChest(chest, chest.lootBand, floor)`; `consumeChests(chests, n)` (**does not exist**); `chests.queue` shape | ⚠ X3 / X5 / X5b / X6 |
| **9** loot-and-auto-pickup | **hard (via 11, indirect)** | `openChest`'s internal `dropOne`; **21 does not call 9 directly** | ✅ |
| **19** bag-cap | **hard** | `admit(bag, item)` (per item), overflow counts | ✅ |
| **13** essence-and-dismantle | **hard** | `applyOverflow(essence, n, provenance)` (once per event) | ✅ |
| **25** vue-panels | **hard (downstream)** | `SummaryView` (R1a), sequence events, closing scalar | ❌ undesigned |

### Downstream (1, undesigned)

| System | What it reads |
|---|---|
| **25** vue-panels | `SummaryView`, sequence events (per-pool lighting), closing scalar, per-leg notes table (**not 21's**, see 17's F4) |

### Obligations this system places on upstream

| Upstream | Obligation | If unmet |
|---|---|---|
| **18** | `stopReason` always within the closed six-value set | a seventh value has no sentence (E2) |
| **18** | `failedAxes` is the full `DiagnosisScalar` (with `axis` and `unit`) | "27 short" unreadable on heal/ttk legs (R3 / X16) |
| **18** | emit the `axesFromLastAbsence` boolean (were there zero checks this absence) | a never-fought morning prints "✕ Failed" (X10) |
| **17** | `gap` uses the `'INFINITY'` sentinel and carries `unit` | shows `Infinity` or misreads across units (E5 / R3) |
| **11** | `openChest` is pure (`nextUint32`), `eventId` assigned at accumulation | **order affects output**, R5's premise breaks (X3) |
| **11** | `Chest` records the production `lootBand` | band drift, Pillar 6's gate bypassed (X5 / E12) |
| **11** | provide the `consumeChests(chests, n)` writer (take opened chests out) | re-entering screen 2 re-opens (X5b / E9) |
| **20** | set `absenceSettled` back to `false` on a new absence | the panel never appears (X2) |
| **1** | `Chest` field additions go through the migration chain | old saves' chests lack the band (via 11/20, indirect) |

### What this system promises upstream

| System | Promise |
|---|---|
| **18** | reads `AbsenceOutcome`, **never modifies it**; shows no diagnosis row when `failedAxes` is null |
| **17** | reads only `axes` / `axis` / `gap` / `unit`, **not `notes`** — the notes table is 25's |
| **20** | reads only `absenceSettled` / `autoOpenChests`, **does not invent session state** |
| **11** | calls `openChest` once per chest, in **array order** (old → new), **never reorders, never skips**; calls `consumeChests` to take opened chests |
| **19** | calls `admit` per item, reads only `admitted` / `overflowed` |
| **13** | does not recompute overflow, only calls `applyOverflow` (the only writer is 13; **21 does not write either**) |

## Tuning Knobs

**This system has four knobs: three timing, one display dependency; none is a balance value.** This is deliberate: if what a panel could tune were a value, it would start affecting game balance, and Pillar 6's gate must live upstream.

| Knob | Value | Safe range | Larger | Smaller |
|---|---|---|---|---|
| `PER_CHEST_MS` | **450** | **300 – 600** | **from 601 a 6 h absence (10 chests) is capped** (10×601=6,010>6,000), the normal case starts being compressed | below 300 a 10-chest sequence uses only 3.0 s, the "order" cannot be read |
| `SEQUENCE_CAP_MS` | **6000** | 4000 – 10000 | over 10 s it is out of proportion to a "5–15 minute daily return" | below 4 s a 30-chest absence gives 133 ms each, no sequence at all |
| `ACCELERATE_MULTIPLIER` | **2×** | fixed 2 | — | — |
| **`STALL_THRESHOLD`** (**display dependency, not this system's knob**) | **5** | 3 – 8 (system 16) | the `stalled` sentence's "{N} in a row" follows | same; **21 only reads it to compose sentences, does not own it** |

**`PER_CHEST_MS`'s safe upper bound is 461, not 500.** The first compression happens at the **first** value with `13 × PER > 6,000`: 13 × 461 = 5,993 (no compression), 13 × 462 = 6,006 (compression). **The old draft's "500" was wrong** — an already-compressed value; registry line 1589 has the same error and **should be changed to 300–461**.

**Why `STALL_THRESHOLD` is in this table:** R4's `stalled` sentence writes "{STALL_THRESHOLD} in a row", and the `boss-lost` sentence writes "attempt N/{STALL_THRESHOLD}". **If 16 sets it to 3, the panel must say 3** — so 21 reads it as an **injected display value** and does not hardcode "five" in any sentence.

**Fixed quantities**:

| Quantity | Value | Why it is not a knob |
|---|---|---|
| `CHEST_CAP` | 30 | system 11 |
| `CHEST_INTERVAL_S` | 2160 | system 11 |
| Panel appearance count | 1 / absence | R11, a definition not a parameter |
| Three-row structure | 3 | R2, a definition not a parameter |

## Visual/Audio Requirements

**This system's visual spec is taken entirely from the art bible, adding nothing.**

| Item | Spec | Source |
|---|---|---|
| **Screen 1 lighting** | **zero motion**: no fade, no number rolling, no sliding | art bible §2.3 state 4 |
| **Screen 1 panel** | cold slate board, covering **> 60%**; the world recedes to background but **does not dim** | §2.3 state 4 (P1: must not dim what the player holds) |
| **Screen 1 colors** | bone white `#EDE6D6` body 14.29:1; secondary `#A9A291` 6.99:1; failed axis in **judgement red `#FF6B5E` 6.36:1** | §4.5 |
| **Screen 1 icon** | failed axis prefixed with **`✕`** (geometric), not colour-only | §4.6 "judgement red ↔ pass green" backup channel |
| **Screen 2 lighting** | **the only state allowed to accumulate light**; each pool follows the four-tier physics table (9/0/2 … 18/18/7) | §2.3 state 5 |
| **Screen 2 pool spacing** | **adjacent pools do not overlap** | §2.3 state 5, verbatim |
| **Font** | tabular numbers, sans-serif, neutral; **no emotion** | §7 / §2.3 state 6 |
| **Forbidden** | full-screen red, shake, audio drowning text, particle burst | §2.3 state 4 (applies in state 5 too) |

**Sound**: per §4.6's "sound receipt" requirement, **the opening sequence needs one non-visual receipt** (the fourth backup channel). The timbre belongs to `audio-director`; this system records only that **one is needed here**, and specifies it must **not** be a per-chest sound (30 chests = 30 sounds = noise), but rather **one sustained tone rising with the accumulated light**.

## Game Feel

**The panel's feel is "honestly measured" + "remembered", split across two screens and never mixed.**

1. **Screen 1 must be readable in one glance.** Three rows, no scroll, no fold, no tabs. The player has 5 minutes, not 50 seconds to flip through.
2. **The numbers must be self-consistent.** If the panel says "Floor 13", then `floorsAdvanced`, essence and chest count agree with those 13 floors. **This is 18's Game Feel 2 continuing in the display layer** — upstream self-consistent but its display drifting is still a panel the player does not trust.
3. **Screen 2's rhythm is "counting up", not "a prize draw".** Pools light one by one, **evenly spaced**; no "faster and faster", no "final flash" casino rhythm.
4. **Acceleration must still show the order.** 2× is "a bit faster", not "skip" (R9).

**Why 3 is a hard rule**: art bible state 5's emotional goal is **"remembered"**, not "you won". A prize-draw rhythm that heats up would turn Pillar 6's "waiting does not buy strength" into "waiting brings surprises" — **and the chest cap (30) exists precisely to say "longer gives no more"** (concept 511).

## UI Requirements

**This system is a UI system; the following is its interface contract (for 25 to implement).**

### Screen 1 — summary

```
┌─────────────────────────────────────────┐
│ Floor 13 · gone 8 hours                  │
│ Time ran out; the road is still walking. │
│                                          │
│ essence  +12                             │
│ bag      +8                              │
│                                          │
│ ✕ Failed: defence — 27 short             │
│                                          │
│                          [ Open · 13 ]   │
└─────────────────────────────────────────┘
```

**With an empty queue** (same screen, button becomes "Close"):

```
┌─────────────────────────────────────────┐
│ Floor 13 · gone 8 hours                  │
│ Time ran out; the road is still walking. │
│                                          │
│ essence  +12                             │
│                                          │
│                              [ Close ]   │
└─────────────────────────────────────────┘
```

| Element | Rule |
|---|---|
| Floor | largest type size, tabular; when `roomsDone ∈ (0,20)` fold in "Floor N · Room M" |
| "gone N hours" | derived from `outcome.elapsedUsed`, right after the floor; absent when `elapsedUsed = 0` |
| `stopReason` sentence | secondary colour, right after the floor; when `boss-lost` and `lossesAtStop > 0`, read "attempt N/{STALL_THRESHOLD}" |
| essence | **always shown** (including 0); **combat drops, not chests** |
| bag | **shown only when `bagDelta > 0`** |
| diagnosis row | **shown only when `failedAxes` non-null**; `✕` + axis + unit-bearing gap |
| button | **always present**: "Open · N" when `queue.length > 0`, otherwise "Close" |
| max information rows | **3** (floor/stop/elapsed count as one row) |

### Screen 2 — sequence

| Element | Rule |
|---|---|
| Light pools | one per chest, left to right, **non-overlapping** |
| Lighting order | **array order** (old → new; i.e. `chests.queue` original order, no `createdAtSec`) |
| Per-chest duration | `perChestMs(n)` (F1); last pool `lastChestMs(n)` |
| Total duration | `≤ 6000 ms` |
| Acceleration | tap 1 → remaining duration 2× (`remainingMs/2`); tap 2 → one pool per frame (still in order) |
| Text (in progress) | **no item list** (R12); shows only progress "7 / 13" |
| **Text (closing, R5a)** | "10 chests · totals to bag / overflow / essence" (F3); totals only, no item names |

### Missing prerequisites (must be re-checked)

**This system was originally designed without a UX spec**: `design/ux/`, `design/accessibility-requirements.md`, `design/ux/interaction-patterns.md` did not exist; `docs/engine-reference/web/modules/` did not exist either.

**→ 2026-12-11: the UX spec is written (`design/ux/return-summary.md`).** Type scale, focus order, touch sizes, screen-reader semantics are defined. **The close path in this GDD overrides the UX spec** (user ruling 2026-12-14: close → screen 2, see R7); the rest of the layout follows the UX spec. **2026-12-21: the spec is In Review and the pattern library exists; the accessibility file was deleted, so B2/B4 remain open** — 21 may not be marked Done.

> **Engine/platform feasibility** (the old draft called it "unverified"): a DOM/Vue panel does not depend on `docs/engine-reference/web/modules/` (which does not exist, but a DOM overlay is a browser fact, not an engine API). **The real platform risk** is tooling: TypeScript 7 has no JS API, while the Vue SFC toolchain needs it (`docs/engine-reference/web/breaking-changes.md` recommends installing 6.0 and 7.0 side by side), and `tsconfig.json`'s `include:["src"]` / `types:["vite/client"]` do not type-check `.vue`. **This is 25's and the technical-director's concern, not 21's** — 21 is a pure function (R1/R10).

## Cross-References

**X1 — 18's R9 changed: opening moved from 18 to 21.** (this session, 2026-12-10)

18 originally wrote "auto-open once at absence end", changed to "accumulate only; opening belongs to 21". **18's R8 / UI constraints / Group F ACs 24–26 / X8 / downstream table are already synced.** ✅ Bidirectionally consistent.

**X2 — The "absence settled" mark: landed, and the reset hook is now provided (closed 2026-12-25).**

`session.absenceSettled` and `session.autoOpenChests` **both already exist in system 20** (save-persistence.md R10, S slice v2, migration default `true`). The old draft's "not landed" was wrong — they landed. **What was missing was the reset**: nothing anywhere set `absenceSettled` back to `false` on a new absence (20's R4 only advanced `currentSessionId`), so after migration it stayed `true` forever and the panel could never appear.

**✅ Fixed (C-10/W-6).** System 20 now has **`advanceSession(session, now)`** (its R11b): on a new absence (`absent > ABSENCE_THRESHOLD_SEC`) it sets `absenceSettled` back to `false` and advances `currentSessionId`. **21 sets it true via `settleAbsence(session)` and 20's `advanceSession` resets it to false; both directions go through 20's writers, 21 never assigns.** The panel no longer never-appears.

**X3 — System 11 has two contradictory RNG models (found this session).**

| Location | Form | Order-dependent? |
|---|---|---|
| 11 R4 (line 101) | `dropOne(rngState, lootBand, floor)` **advances cursor** | **yes** — click order changes every later drop |
| 11 F3 (line 293) | `nextUint32(seed, CHEST, eventId, i)` **pure** | no |
| 11 R8 (lines 140–146) | states plainly "**click order does not matter**" | no |

**F3 and R8 agree; R4 is stale.** 11's downstream tables (lines 180 / 422) still write `dropOne(rngState, lootBand, floor)` per R4. **This system implements per F3** (otherwise R5's "order decided by time" does not hold). **11 must delete R4's old signature.**

> **X4 withdrawn (2026-12-14).** The old draft said "11's downstream table does not list 21" — **that is wrong**. 11 lists 21 at lines **189 / 431 / 529**; the 180 / 422 lines the old draft cited are "system 9 upstream rows", not a downstream table lacking 21. **X4 deleted.**

**X5 — `Chest` does not record the production `lootBand` (affects Pillar 6).**

11's `Chest = { eventId, tier }` (line 156) **contains neither `lootBand` nor `floor`**. But 18's absence can advance from floor 3 (band 0) to floor 13 (band 2), **so a chest accumulated mid-way opens at band 2 at absence end** — band-0 time producing band-2 loot.

11's E3 defence, verbatim: "chest contents are limited by `lootBand`; re-farming within a band adds no strength" — **that defence assumes the band is fixed at accumulation**, and `Chest` does not store it.

**Handling**: `Chest` must add `lootBand` (or `floor`), written at accumulation. **This is why this system's E12 cannot be implemented** — this system wants "the production band", but that band was never stored. **Recorded as a blocker**, attributed to 11; 21 marks it `〔BLOCKED: X5〕` and no longer asserts reachability.

**X5b — There is no "take opened chests out" writer (found this session; blocks implementation sooner than X5).**

11's state table has a row "player opens → the chest leaves the set" (line 169), but **no function**. `openChest` is pure and returns only `{items, rngCursor}` — **it does not delete the chest**. So R5's `for chest of queue … openChest` does not shorten the queue, and **re-entering screen 2 re-opens the same batch of chests**. R6's "truncation" and E9's "continue from remaining" both rest on this writer that does not exist.

**Handling**: 11 must define `consumeChests(chests, openedCount) -> chests'`. **21 depends on it**; until 11 lands it, E9's idempotency does not hold. **Recorded as a blocker**, attributed to 11.

> **Which is more serious, X5 or X5b?** X5b is a ten-line upstream addition that is fixable if broken; **X5 is unrecoverable data loss that breaks Pillar 6 on every save** (once the band is not stored, it cannot be rebuilt). **X5 is more serious.**

**X6 — 17's F4 declares 21 reads only `axes` / `axis` / `gap` / `unit`; this system implements that.** ✅

**X7 — "Auto-open" semantics are the opposite of concept 69's literal words (user ruling 2026-12-14).**

Concept line 69: "set auto-open to get a longer return sequence" — **self-contradictory**. Auto-opening empties the queue before return, so the sequence **vanishes**, not lengthens. **Correct semantics**: turn auto-open OFF → open them yourself on return → a longer sequence. 11's R7 (auto = open at accumulation), this system's E11, and 20's `autoOpenChests` (default true) **all implement this**; **concept 69 is withdrawn verbatim**.

**X8 — `AbsenceOutcome` is not persisted; E9's "the same result" means recomputed.**

18 does not persist `AbsenceOutcome` (18's R1). When the player closes mid screen 2 and next boots, `simulate` **runs again** (`lastSeenAt` was advanced, so the absence seconds are tiny) — so strictly **not "the same outcome"**, but "one recomputed against the remaining queue". **The unopened chests in the queue are persistent** (11's `chests` slice), so E9's "continue from remaining" holds; but **screen 1's floor/stop may differ from last time** (because the absence length changed). This is acceptable (E9's priority is "do not lose chests"), but must be recorded.

**X9 — The boot transaction and "who triggers `save()`" are undefined (architecture).**

21 is the only place on the boot path that calls writers (11/19/13). Ownership of `load → 18 → 21 → save`, and "who calls `save()` after screen 2 ends", **has no ADR in `docs/architecture/`** (the directory currently holds only `tr-registry.yaml`). **This is 20's R13 contract + one ADR to be added**, not 21's implementation detail. 21 only specifies "screen 2's end must persist" (same as the UX spec).

**X10 — 18 must emit the `axesFromLastAbsence` boolean (found this session).**

18's R7a: when this absence had zero checks (from the 6th night, `stalled`), `failedAxes` comes from 16's persisted `lastFailureAxes`. **But 21 has no field distinguishing "a loss this absence" from "last time's leftover"** — it prints "✕ Failed" on a morning that was never fought. **Handling**: 18 adds `axesFromLastAbsence: boolean` to `AbsenceOutcome`; 21 changes the sentence to "Last stopped at: sustain — 27 short" accordingly. **Attribution**: 18 (`〔BLOCKED〕`).

**X11 — Concept line 625 (threshold 5) is this system's acceptance basis.**

"The absence summary panel gives **scalars** (essence + floors + failed axes), not a list of items" — R2 / R12 / AC9 correspond line by line. **The closing scalar (R5a / F3) is also under this premise**: it gives count scalars, not an item list, satisfying threshold 5.

## Acceptance Criteria

**43 executable ACs, in 8 groups; 4 more are moved to the "blocked criteria" block at the end (not counted among these 43).** 〔Unit〕 = a pure view-function test; 〔UI〕 = real rendering required (screenshot to `production/qa/evidence/`); 〔Integration〕 = 18 and 11's real implementations required.

> **2026-12-14 QA correction:** source-*grep* assertions were removed (the old AC2/36 could not tell "read" from "compute/write"), fake clocks and spy doubles were added, two self-declaring NOT ASSESSED (old AC38/39) were quarantined, and old AC18 was deleted (its input is unreachable: `time-expired` ⟹ `failedAxes = null`). **The original said "42"; the rearrangement is 43 executable + 4 blocked criteria.**

### Group A — Read, never recompute (R1)

1. **GIVEN** `outcome = { floor: 13, floorsAdvanced: 2, essenceGained: 12, bagDelta: 8, failedAxes: { gap: 27, unit: 'damage' } }` (if recomputed, `floor` could be derived as a different value from `floorsAdvanced+11`), **WHEN** generating a `SummaryView`, **THEN** the four numbers equal the input **bit for bit**, and the output contains **no** "derivable different value" (no `11`/`15`/a rounded number). 〔Unit〕
2. **GIVEN** this system's source dependency graph, **WHEN** checking imports, **THEN** the `present` module **does not import** 13/17/11's formula modules (types only). Also: given a sentinel `essenceGained = 12` (which 13's `floor(n/200)` could recompute to 0), **WHEN** rendered, **THEN** it still shows 12. 〔Unit〕
3. **GIVEN** `essenceGained = 0`, **WHEN** rendering screen 1, **THEN** it shows "essence 0", **not hiding the row**. 〔Unit〕
4. **GIVEN** `bagDelta = 0`, **WHEN** rendering screen 1, **THEN** the bag row is **not shown**. 〔Unit〕

### Group B — Three-row structure and prohibitions (R2 / R3 / R12)

5. **GIVEN** any legal input, **WHEN** rendering screen 1, **THEN** DOM nodes carrying a `data-info-row` attribute are ∈ {`locate`,`output`,`diagnostic`}, **count ∈ {2,3}** (floor/stop/elapsed share `locate`; bag is a sub-line of `output`, **not counted separately**). Text wrapping is **ignored**. 〔UI〕
6. **GIVEN** `failedAxes = null`, **WHEN** rendering screen 1, **THEN** the diagnosis row **does not appear at all**, leaving no empty placeholder. 〔UI〕
7. **GIVEN** any input, **WHEN** checking all of screen 1's text, **THEN** it contains no guidance words such as "should", "need", "recommend", "ought to". 〔Unit〕
8. **GIVEN** any input, **WHEN** checking all of screen 1's text, **THEN** it contains no comparison/evaluation words such as "than last time", "progress", "stronger", "more", "not bad", "good". 〔Unit〕
9. **GIVEN** any input, **WHEN** checking all of screen 1's text, **THEN** it contains **no item name** (no `itemId` / base name). 〔Unit〕
10. **GIVEN** one opening yields 8 items, **WHEN** screen 2 ends, **THEN** the UI shows **no** item list; screen 2 in progress shows only progress "n / N", and the closing shows only count scalars (R5a). 〔UI〕

### Group C — Stop wording (R4)

11. **GIVEN** the six `stopReason` values, **WHEN** taking their sentences, **THEN** the six sentences **equal the R4 table verbatim** (not merely pairwise distinct — also assert pairwise distinct). 〔Unit〕
12. **GIVEN** `stopReason = 'no-submitted-build'`, **WHEN** rendered, **THEN** the sentence plainly means "not submitted yet", **without** the word "failed". 〔Unit〕
13. **GIVEN** `stopReason = 'stalled'`, `STALL_THRESHOLD = 5`, **WHEN** rendered, **THEN** the sentence says "stuck" and "5 in a row"; **GIVEN** `STALL_THRESHOLD = 3`, **THEN** the sentence says "3 in a row" (**never hardcoded to five**). 〔Unit〕
14. **GIVEN** seven (including an illegal) `stopReason` values, **WHEN** rendered, **THEN** the illegal value shows its raw string + console warning, no crash, no "unknown". 〔Unit〕(E2)
15. **GIVEN** `stopReason = 'boss-lost'`, `lossesAtStop = 2`, `STALL_THRESHOLD = 5`, **WHEN** rendered, **THEN** the sentence is "Stopped at the Boss — attempt 2/5 failed."; `lossesAtStop = 0` returns it to R4's short sentence. 〔Unit〕(18's UI constraint)

### Group D — Diagnosis (R3 / E5)

16. **GIVEN** `axes = ['heal','ttk']`, `axis = 'heal'`, `gap = 12916`, `unit = 'milli‰/s'`, **WHEN** rendered, **THEN** both axis names are shown, and the gap prints as "12.9 ‰/s" (**not the raw `gap = 12916`**). 〔Unit〕
17. **GIVEN** `gap = 'INFINITY'`, **WHEN** rendered, **THEN** it shows "unkillable" or "cannot be killed", **not `Infinity`**. 〔Unit〕
18. **GIVEN** `failedAxes.fromLastAbsence = true`, **WHEN** rendered, **THEN** the sentence starts with "Last stopped at:", **not** "✕ Failed" (X10). 〔Unit〕
19. **GIVEN** a `Diagnosis.notes` exists, **WHEN** rendered, **THEN** the panel shows **no** notes (those are 25's table). 〔Unit〕

> **Old AC18 ("`failedAxes` non-null but `stopReason = 'time-expired'`") is deleted — the input is unreachable.** 16's R3 "a failed Boss check ends this absence", and 18's AC46 "`time-expired` ⟹ `failedAxes = null`". The two cannot both hold; that AC tested an impossible input. **What it originally tested ("the two rows are not mutually exclusive") is covered by AC16/AC19.**

### Group E — Sequence timing (F1 / R9)

20. **GIVEN** `n = 0`, **WHEN** computed, **THEN** `sequenceMs = 0`, `perChestMs = 0`, and **no screen 2** (E1). 〔Unit〕
21. **GIVEN** `n = 13`, **WHEN** computed, **THEN** `sequenceMs = 5,850`, `perChestMs = 450`, `lastChestMs = 450` (uncapped). 〔Unit〕
22. **GIVEN** `n = 14`, **WHEN** computed, **THEN** `sequenceMs = 6,000`, `perChestMs = 428`, `lastChestMs = 436` (capped). 〔Unit〕
23. **GIVEN** `n = 30`, **WHEN** computed, **THEN** `sequenceMs = 6,000`, `perChestMs = 200`. 〔Unit〕
24. **GIVEN** any `n ∈ [1,30]`, **WHEN** computed, **THEN** `sequenceMs ≤ 6,000` and **`(n−1)·perChestMs + lastChestMs = sequenceMs`** (not the old draft's false n-term invariant) and `perChestMs` is non-increasing. 〔Unit〕
25. **GIVEN** a 6 h absence (10 chests), a fake clock advancing 450 ms/chest, **WHEN** played, **THEN** each pool's interval is **exactly 450 ms**, the last pool lights at 4,050 ms, and it ends at 4,500 ms. 〔Integration / fake clock〕
26. **GIVEN** `n = 13`, a fake clock, **WHEN** tapping once after the 4th pool, **THEN** the remaining 9 pools are **225 ms** apart (`perChestMs/2`), the lit count unchanged; after a second tap, the remaining pools light **one per frame** in order. **"Halved" is tested in "remaining" terms, not overall.** 〔UI / fake clock〕

### Group F — Opening (R5 / R6)

27. **GIVEN** a 7-chest queue, **WHEN** screen 2 completes, **THEN** `openChest` is called **exactly 7 times**, the argument sequence = the queue's **array order** (old → new; no `createdAtSec`). **Use a spy double to capture the call order, not polling.** 〔Integration〕
28. **GIVEN** a 7-chest queue, **WHEN** a spy records `openChest`'s `eventId` arguments, **THEN** the sequence matches the queue's array order, **not reordered by rarity/`tier`**. 〔Integration〕
29. **GIVEN** one of 3 opened items throws in `admit` (simulated), **WHEN** handled, **THEN** the 2 admitted items are kept, that chest is **not** removed from the queue (R6's in-chest rule), later chests untouched, **no rollback**. 〔Integration〕
30. **GIVEN** a restart after an interruption, **WHEN** the panel shows, **THEN** screen 1 shows again and screen 2 continues from the remaining chests; `absenceSettled` stays false (E9). **〔BLOCKED: X5b — this does not hold until 11 provides `consumeChests`〕** 〔Integration〕
31. **GIVEN** an empty queue, **WHEN** rendering screen 1, **THEN** the button is "Close" and **clickable**; clicking goes to the world layer and sets `absenceSettled` (E1 / R7). 〔UI〕
32. **GIVEN** one screen 2 completes, **WHEN** checking the closing, **THEN** it shows `openedCount / admittedCount / overflowedCount / essenceFromChests` (F3), and `essenceFromChests` is **not** folded into screen 1's `essenceGained`. 〔Integration〕

### Group G — Display and reachability (art bible)

33. **GIVEN** screen 1, **WHEN** converted to grayscale, **THEN** (a) each failed-axis node has `✕` with `aria-label="failed"`; (b) a grayscale screenshot is stored in `production/qa/evidence/`; (c) the `✕`-to-background contrast is ≥ 4.5:1 (axe-core/Chromium). 〔UI〕
34. **GIVEN** each of screen 1's text elements, **WHEN** axe-core/Chromium at 100% zoom, 16 px base, measures the **rendered** colour against the panel background, **THEN** body ≥ 14.29:1, secondary ≥ 6.99:1, judgement red ≥ 6.36:1. 〔UI〕
35. **GIVEN** screen 1 (after the mount fade ends), **WHEN** two screenshots 1 s apart + a `getComputedStyle` subtree check are taken, **THEN** the pixel diff = 0 and there is no `animation-name`/`transition` (**ongoing motion** is zero; a one-shot mount transition is allowed). 〔UI〕
36. **GIVEN** screen 2, **WHEN** any two adjacent pools' `getBoundingClientRect` are checked, **THEN** the rectangles do not intersect. 〔UI〕
37. **GIVEN** screen 2, **WHEN** it finishes, **THEN** there is no particle burst, no screen shake (the pixel diff across two consecutive frames appears only inside the pool rectangles). 〔UI〕
38. **GIVEN** the whole screen grayscaled, **WHEN** the light-pool radii are checked, **THEN** they sort by **9 / 12 / 15 / 18 px** (art bible §1 light-pool radius column, verified correct). 〔UI〕

### Group H — Upstream contract, no overreach, blocked criteria (R10 / R11)

39. **GIVEN** screen 2 runs against a read-only `GameState` proxy (setters throw), **WHEN** it finishes, **THEN** it does not throw, and a spy sees `openChest`/`admit`/`applyOverflow` called; the source dependency graph shows the `present` module **does not import** persistence modules. 〔Unit〕(R10)
40. **GIVEN** `outcome = null`, **WHEN** booting, **THEN** do not enter the panel; **do not show** "advanced 0 floors". 〔Unit〕(E4 / OQ7)
41. **GIVEN** `failedAxes = null` but `stopReason = 'boss-lost'`, **WHEN** rendered, **THEN** no diagnosis row, console logs an error. 〔Unit〕(E3)
42. **GIVEN** `stopReason = 'floor-cap'`, **WHEN** rendered, **THEN** the cleared sentence is shown, and the button still appears ("Open" when the queue is non-empty, otherwise "Close"). 〔Unit〕
43. **GIVEN** a 24 h absence (inject `absenceSec = 86400`, do not read the wall clock), **WHEN** rendered, **THEN** 20 has clamped it to 6 h, so `chests.queue.length ≤ 10` — **assert `n ≤ 10` (not 30)** — **without explaining** "why no more"; **GIVEN** a direct injection bypassing 20 gives `n = 30`, **THEN** 30 chests are shown, still unexplained. 〔Integration〕(E7)

### Blocked criteria (not counted toward the delivery gate until the prerequisite is met)

> The following 4 are **not executable ACs**: each depends on an upstream that has not landed or a spec not yet APPROVED. **Moved here with an owner and an exit condition** — not treated as a passing AC (the old draft left 38/39 in the AC list self-declaring NOT ASSESSED, which was wrong).

| # | Condition | Exit condition |
|---|---|---|
| **B1** | Layout, spacing, type size, focus order defined by `design/ux/return-summary.md` | `/ux-review` promotes that spec to **APPROVED** (currently In Design) |
| **B2** | Accessibility tier defined in `design/accessibility-requirements.md`, and this screen satisfies it | **The file exists** (currently absent) and `/ux-design accessibility` has run |
| **B3** | The same absence is never opened twice (R11) | **X2** (20's `absenceSettled` reset hook) + **X5b** (`consumeChests`) both landed |
| **B4** | 200% zoom, screen-reader live test | Real device/AT verification (the project has no such pipeline, see OQ5) |

> **Status may not advance to `Done` until B1–B4 are all cleared.** This is consistent with 21 being the only MVP UI system "designed first, UX/accessibility added later" — recorded technical debt, not an omission.

## Open Questions

**OQ1 — art bible says "rarest last", but time order does not guarantee it. (Blocks art bible compliance)**

Art bible §2.3 state 5's carrying element, verbatim: "the queue lights pool by pool left to right, **rarest last** — the player reads 'how long I was gone, and in what order it came back'".

**Contradiction**: system 11's `tier` is drawn **randomly** by `weightedPick` at accumulation, independent of time. Under strict time order (array order), **"the last pool is rarest" is only probable, not guaranteed**.

**Three options**:

| Option | Cost |
|---|---|
| **A. Time order (array order)** (current) | violates art bible's literal words; keeps the "how long I was gone" semantics |
| **B. Reorder by rarity** | keeps art bible; but the time order is distorted, and the player cannot read "how long I was gone" |
| **C. Hybrid: time primary, rarity ascending within a tier** | partly satisfies both; complex, and still not guaranteed rarest-last |

**Currently A**, the reasoning being that art bible's second clause ("how long I was gone") is closer to this system's Pillar belonging (Pillar 2, not rarity). **Awaiting a ruling.**

**OQ2 — The panel's wording cannot be unit-tested.**

AC7/8/9 can only pin "which words are forbidden", not "whether it reads like an instrument". And success threshold 3 (≥60% of testers can name the failed axis on their own) **depends precisely on the wording's readability**.

**Handling**: a real-human readability test is needed, sample ≥ 10, task "read the panel for 10 seconds and say what to change". **This project has no test pipeline** — a project-wide OQ (active.md records "No playtest pipeline exists").

**Blocking?** Blocks threshold 3's verification, not implementation.

**OQ3 — `SEQUENCE_CAP_MS = 6000` is an inference, not a measurement.**

It comes from a proportion argument ("a daily return is 5–15 minutes"; 6 s ≈ 2%), **with no player data**. The real annoyance threshold is unknown.

**Handling**: `PER_CHEST_MS` and `SEQUENCE_CAP_MS` are **tunable without a release** (pure front-end constants), so a first version can ship, and telemetry (`analytics-engineer`) can find the "players close mid-sequence" rate. **High rate → too long.**

**OQ4 — "Auto-open" semantics ruled (2026-12-14); concept 69 needs a withdrawal.**

Concept line 69 "set auto-open to get a longer sequence" is self-contradictory. **User ruling: auto = open at accumulation** (see X7 / E11). `session.autoOpenChests` is **landed** in system 20 (session slice v2, default true) — the old draft's "if 20 does not provide it" does not hold. **The only thing outstanding is the literal withdrawal of concept 69** (an edit to game-concept.md, cross-domain, not changed in this revision).

**OQ5 — UX spec and accessibility: still incomplete (since 2026-12-11, re-checked 2026-12-14).**

`design/ux/return-summary.md` is written, giving type scale, focus order, touch sizes, screen-reader semantics (`role="dialog"` + `aria-live`). **It is `Status: In Review` (B1–B6 applied, awaiting re-review), not APPROVED**; the pattern library exists; the accessibility file was deleted 2026-12-21; 200% zoom untested; screen reader unverified.

**So this is blocked criteria B1/B2/B4, not "partly satisfied".** 21's Done gate requires: that spec APPROVED + the accessibility-tier file exists.

> **The close path in this GDD overrides the UX spec** (user ruling 2026-12-14: close → screen 2, see R7). The rest of the layout follows the UX spec. **The Esc conflict between the two documents is resolved** — the GDD wins.

**OQ6 — Is X5 (`Chest` not recording `lootBand`) this system's blocker or 11's?**

E12 requires "use the production band", but 11's `Chest = { eventId, tier }` does not store the band. **This system cannot implement E12's correct behaviour and can only degrade to "use the current band"** — a Pillar 6 hole (band-0 time producing band-2 loot).

**Attribution**: 11's missing field, not 21's. **This system records and waits for 11 to fix it.** Until then, E12's "handling" is **a spec description, not verifiable behaviour**. **X5b (missing `consumeChests` writer) is the same class, and X5b blocks implementation sooner.** Both are 11's ruling.

**OQ7 — When `outcome = null`, should "the road is stopped" be shown (21 vs 18 conflict).**

18's UI constraint table (offline-simulation.md:770) requires "when the absence was not called (`null`), show 'the road is stopped'", while this system's E4 says "do not enter the panel". **The two cannot both hold.** Currently implemented per E4 (do not enter the panel); showing "the road is stopped" in the world layer is 25's job, not 21's. **Awaiting a ruling, does not block implementation.**

## Changelog

**Created 2026-12-10.** Authored section by section by `/design-system return-summary-panel` (the user launched it with `sheji 21`).

**Two user rulings in Phase 2**: the opening sequence belongs to **21** (18 changed to accumulate only); summary and sequence are **split into two screens** (summary first, then sequence).

**2026-12-14 full revision (`/design-review full` → NEEDS REVISION).** Five specialists + creative-director reviewed, the lead author verified each item against upstream. **Four user rulings**: closing screen 1 with a non-empty queue → go to screen 2 (overriding the UX spec's Esc-straight-to-world); screen 2 gets a closing scalar; auto-open = open at accumulation (concept 69 withdrawn); change only 21 + registry.

**The 10 blockers' landings**:
1. `present()` drops the `diag` third parameter, reads only `outcome.failedAxes` (aligned with 18's X16).
2. Add the `SummaryView` contract (R1a).
3. Screen 2 gets a closing scalar (R5a / F3).
4. Modal-morning payload: Player Fantasy rewritten for two real mornings; screen 1 folds in `elapsedUsed` (gone N hours), `lossesAtStop` (attempt N/5), `roomsDone` (Room M).
5. Six F1/F2 arithmetic fixes: n=0 branch, `(n−1)·perChestMs + lastChestMs` invariant, last-pool time, `PER_CHEST_MS` bound **461** (was 500), compression start **8.4 h** (was 12 h), cap **18 h** (was 24 h); F2 drops the nonexistent `createdAtSec` sort key.
6. Empty-queue dead screen: the button always exists (becomes "Close").
7. Close path unified (R7 / States).
8. Upstream gaps marked `〔BLOCKED〕`: X5 (band), X5b (`consumeChests` writer), X2 (`absenceSettled` reset), X10 (`axesFromLastAbsence`).
9. **Delete the false X4** (11 already lists 21); add 20/1 deps; fix 9→10 fields, `createdAtSec`→array order.
10. AC rewrite: drop source-grep assertions, add fake clocks/spies/read-only proxy, move AC38/39 to "blocked criteria", delete the unreachable old AC18.

**Recomputed literals** (Python, 2026-12-28, post-D-3): 6 h = **10 chests**, sequence 4,500 ms, no compression; hinge `n = 14` and cap `n = 30` **unreachable**; `PER_CHEST_MS` safe upper bound **600** (10×600=6,000, 10×601=6,010). F3's general formula (n=13/14/29/30 points) unchanged.

**Upstream defects found (this time)**: X2 reset hook, X5 band, X5b `consumeChests`, X10 `axesFromLastAbsence`; **X4 withdrawn** (the original judgment was wrong).

**Downstream change landed**: 18's R9 changed to "accumulate only, opening belongs to 21", synced across its UI constraints, Group F ACs 24–26, X8, downstream table and Overview's ④.





