# UX Spec: Return Summary

> **Status**: In Review
> **Author**: user + Claude (ux-design)
> **Last Updated**: 2026-12-16
> **Revision**: B1–B6 from the 2026-12-14 `/ux-review` applied; accessibility tier and pattern library now exist
> **Journey Phase(s)**: daily return (5–15 min) — the player has just opened the game after an absence
> **Platform Target**: Web — desktop and phone browsers. Input: keyboard, mouse, touch (partial). No gamepad.
> **Template**: UX Spec

> **English companion.** The Chinese file `design/ux/return-summary.md` is authoritative; this file is its full English rendering, following the project's `.en.md` convention. Where the two disagree, the Chinese file wins.

---

## Purpose & Player Need

**The player arrives at this screen wanting to know three things: how far the road got, what they accumulated, and what to change next.**

**The one-sentence purpose**: **let the player say, within 60 seconds, "which axis to change", and see how much of a sequence their absence bought.**

### What this screen serves

It is the display end of two systems at once, and their purposes differ and **must be separated in time** (21's R5/R9):

| Screen | Purpose it serves | Corresponding art bible state |
|---|---|---|
| **Screen 1 · Summary** | Answers "what happened, what to change" | State 4's instrument character (still, cold, judged) |
| **Screen 2 · Sequence** | Answers "how long I was gone, what order it bought" | State 5 (return, accounting, warm, accumulating) |

### What breaks if this screen is absent or hard to use

The concept's own line 185: **"the diagnosis screen is not UI decoration — it is this hypothesis's measuring instrument. Without it the player cannot tell 'I came back stronger' from 'I came back with the right judgement', and the whole core hypothesis is testing the latter."**

Concretely, four measurable thresholds all depend on it:

| Threshold | How it depends |
|---|---|
| **3**: ≥60% of testers can name the failed axis unaided | Screen 1's diagnosis line is the only display site |
| **5**: the panel gives scalars (essence + floor + failed axis), not an item list | Screen 1's three-row structure is its implementation |
| 2: a corrected build clears within ≤2 attempts | The player must first know why the first one failed |
| 4: at least one "not a bigger number" substitution | The axis tells the player "what shape to change" |

### What this screen explicitly does not serve

- **It does not serve the joy of opening** — that is screen 2's order, and **it is not a reward** (art bible state 5: "remembered", not "won").
- **It does not serve item comparison** — that is state 6's equipment panel (system 25), **and the art bible has already ruled that phone does not do equipment comparison** (7.3 conflict 2).
- **It does not serve build advice** — anti-pillar, verbatim: "the party can fight for itself, it cannot decide for itself."

### Decision record

**Information priority: floor + stop sentence largest, essence second, failed axis third** (user ruling 2026-12-11). **This is a literal conflict with art bible 7.1**, which says "return/opening (2.5) most prominent = essence delta (scalar)". The ruling's reason: concept threshold 5 lists "the failed axis" among the scalars, and the core hypothesis is testing exactly "can the player name the axis"; essence's importance already has a dedicated screen in state 4. **Recorded as X1; art bible 7.1 must be back-filled.**

---

## Player Context on Arrival

### When the player first meets this screen

**After every absence longer than 60 seconds** (20's `ABSENCE_THRESHOLD_SEC = 60`). This is the **daily return** main path — concept line 24: offline 8–24 hours is normal.

**It is not first launch**: on a new `fresh` save 21 is not called (21's E4 / 20's R7).

### What they were just doing

**They just opened the game and have done nothing yet.** No action, not a single button pressed. This is the most important contextual fact about the screen:

> **The player has zero investment in this session.** They are not in the game; they are "watching the game tell them something".

That determines three things:
1. **Screen 1 must be readable at a glance** — they have no patience, because they have not started playing.
2. **Screen 1 must not require a click to read** — there is no expandable content (21's R2 three-row cap).
3. **Screen 1 must be closable immediately after** — they can skip anything but screen 2, and **once screen 2 starts it runs to the end** (21's R7).

### Emotional state the design should assume

**Calm, slightly expectant, possibly mildly anxious ("is my save still there").**

**Not**: excited (that is the back half of screen 2), pressured (that is a boss fight), confused (that is what `no-submitted-build` must hard-block).

**The anxiety's source is real**: Safari ITP clears localStorage after roughly 7 days (concept 388), so "is my save still there" is a question a player **reasonably** worries about. **This screen does not answer it** (that is 20's load path), but **its appearing at all is an answer** — if it shows a floor, the save is there.

### Arrived deliberately or sent here

**Sent.** The player does not choose to see this screen — it is part of the launch path (20's R13 step 4).

**The one exception**: the player has turned off offline simulation → 21 is not called → this screen does not appear (21's E4). **Then they go straight to the world layer.**

### No player journey map (recorded honestly)

`design/player-journey.md` **does not exist**. The context above is inferred from: concept lines 24/119/150/185, 21's Player Fantasy, art bible states 4/5. **Proposal**: when the journey map exists, re-check this section's emotional inference — it is the hardest part of this screen to validate (see Open Questions OQ1).

---

## Navigation Position

```
launch (main.ts)
   └─ Return Summary Screen  ← this screen (absence > 60 s and not settled)
        ├─ Screen 1 · Summary
        └─ Screen 2 · Sequence
             └─ World layer (state 1)
```

**This screen is an interception layer on the launch path, not a reachable destination.** The player cannot "open" it in-game and cannot enter it from any menu — it appears once after an absence, then disappears.

**It is not a top-level destination** (unlike the bag or the equipment panel); **it is context-dependent** — it appears only when `absent > ABSENCE_THRESHOLD_SEC` and `session.absenceSettled == false` (20's R13 + R11).

**There is no second entry.** The player cannot re-watch the previous absence summary — that is system 22 (debug-time-skip), and it is a dev tool, not a player feature.

> **The "not re-viewable" is deliberate.** A panel that let you re-read absence summaries would turn "how long I was gone" into a comparable list, and that is exactly the "ranking" Pillar 6 forbids (21's R3: no comparison with last time). **The summary lives once, then disappears.**

## Entry & Exit Points

### Entry

| Source | Trigger | Context the player brings |
|---|---|---|
| **Launch path** | `load` succeeds + `absent > 60` + `absenceSettled == false` | Save loaded, `elapsedFor18` clamped, 18 has finished `simulate`, `AbsenceOutcome` generated |
| **Restart after an interrupted screen 2** | Same, but `chests.queue` holds only the unopened remainder (21's E9) | Opened chests are already in the bag; `absenceSettled` is still false |

### Exit

**The exit rule is decided by system 21's R7** (user ruling 2026-12-14; the GDD overrides this spec's old wording):
**on screen 1, whether the player clicks "Open", clicks "Close" or presses `Esc`, as long as `queue.length > 0` they go to screen 2; only `queue.length == 0` goes straight to the world layer.**

| Target | Trigger | Note |
|---|---|---|
| **Screen 2** | Click "Open · N" on screen 1 | The button reads "Open · N" at this point |
| **Screen 2** | Click "Close" or press `Esc` on screen 1, with `queue.length > 0` | **Close is not "skip"** — the player's chests are queued, `absenceSettled` is not yet set, the sequence must run |
| **World layer** | Click "Close" or press `Esc` on screen 1, with `queue.length == 0` | The only exit; `absenceSettled` is set |
| **World layer** | Screen 2 sequence completes | Queue emptied; `absenceSettled` set (20's R11) |
| **World layer** | Screen 2 interrupted (exception) | Queue truncated to the unopened position; `absenceSettled` **is still set** (otherwise the next launch starts over) |

> **The button label follows the queue; the pattern does not change.** `queue.length > 0` → "Open · N"; `== 0` → "Close". **Both labels do the same thing** (`primary-action`): they exit screen 1. The one difference is that with a non-empty queue, "Close" also goes to screen 2 first — that is the GDD's ruling, not something this spec can change.

**One-way exits**: **every exit is one-way.** Once in the world layer you cannot return to this screen. That is Pillar 6's requirement (the summary lives once), not an omission.

**Irreversible state changes**:
- Entering screen 2 → chests begin opening, items enter the bag, essence accrues. **This is the only place the screen writes game state, and the writes go through 11/19/13's pure functions** (21's R10).
- Leaving → `absenceSettled = true` is persisted. **This absence will not be shown again.**

### Esc's hierarchical behaviour (answering art bible conflict 3's first item)

**System 21's R7 wins** (user ruling 2026-12-14; the GDD overrides this spec's old wording):

| Screen | What Esc does |
|---|---|
| **Screen 1** | Acts as the "Close" button. `queue.length > 0` → **go to screen 2**; `== 0` → world layer. **Per 21 R7, screen 1's close / Esc / button all behave identically.** |
| **Screen 2** | **Unavailable.** Esc does not skip the sequence (21's R7: "accelerable is not skippable"). **Esc has no effect on screen 2**, but **tap-to-accelerate twice still works**. |

> **Why screen 2's Esc does nothing.** art bible conflict 3 says "Esc closes the panel first, then back to menu" — but screen 2 **is not a panel, it is a transition in progress**. Closing it throws away the light-pool order, which is state 5's **only carrying element**. **This conflicts with the "Esc always closes" convention on purpose** (21's R7 already ruled: once the sequence begins it runs to the end, but can be accelerated — see OQ2).

**Shortcut suspension while modal**: **yes.** During screens 1 and 2, all world-layer shortcuts are disabled (the `uiCapture` flag the concept proposes). Reason: the player is not in the world layer; a shortcut that means something in the world (like space to advance) firing a world action over the panel would make them think the game has frozen.

---

## Layout Specification

### Information Hierarchy

Per the user ruling (2026-12-11), screen 1's priority from high to low:

| Level | Information | Basis | Size |
|---|---|---|---|
| **1** | **Floor** (`floor`) + **qualifier** (`roomsDone` / `elapsedUsed`) | The player's first question, "how far did the road get"; concept 588's first scalar | **2.5× body** (40 px at 16 px baseline) |
| **2** | **Stop sentence** (`stopSentence`) | "Why it stopped here"; forms one semantic unit with the floor | Body 1× (16 px), secondary colour |
| **3** | **essence delta** | Concept 588's scalar; the player's second concern | Body 1.25× (20 px), bone white + monospace |
| **4** | Bag delta (`bagDelta`) | Occasional; appears only when `> 0` | Body 1× (16 px) |
| **5** | **Diagnosis line** (axis + gap) | **Most important, not most prominent** — it is "what to do next", and the player reaches it only after reading the first two rows | Body 1× (16 px), fail red `#FF6B5E` + `✕` |
| — | Open button | An exit, not information | Primary button spec (amber `#FFA23A`) |

> **The qualifier and stop sentence fold into the first row; no new row.** 21's R2 counts "floor / stop / duration" as **one row**, folding `roomsDone` in as "floor 11 · room 6". This spec does the same: the first row is a combination like `floor 11 · room 6 · away 8 h`, **trailing segments optional**, and **the row cap is still 3**.

**Why the diagnosis line sits at 5, not 1** (a choice that needs defending):

Concept threshold 5 lists "the failed axis" among the scalars, **but "scalar" does not mean "most prominent"**. The player's first question on arrival is always "how far did I get" — if the diagnosis line took the largest type, the player would read "you failed" before "floor 13", and the **emotional order would be wrong** (art bible state 4: "honestly measured", not "sentenced").

**The key**: the diagnosis line is **visually the most distinctive** (the only row with `✕` and fail red), but **its type is not the largest**. **Distinctiveness comes from colour and icon, not from size.**

### Diagnosis line display rules (21 R3)

**The diagnosis line has three display forms, depending on `diagnosisRow`:**

| Form | Trigger | Text |
|---|---|---|
| **Single axis · this run** | `axes.length == 1` and `fromLastAbsence == false` | `✕ Not passed: Defence — short by 27` |
| **Multi-axis · this run** | `axes.length > 1` | `✕ Not passed: Defence, Sustain` — **names the axes, prints no number** (primary and secondary axes may carry different units) |
| **From the last absence** | `fromLastAbsence == true` | `✕ Last stopped at: Sustain — short by 12.9 ‰/s` — **does not read "not passed"** |

**Formatting the gap by `unit` (the dimension is mandatory — 17's F4 hard requirement):**

| `unit` | Rendering | Example |
|---|---|---|
| `'damage'` | Integer as-is | "short by 27" |
| `'ms'` | Milliseconds to seconds, one decimal | "short by 2.4 s" |
| `'milli‰/s'` | Per-mille to ‰/s, one decimal | "short by 12.9 ‰/s" |
| `'INFINITY'` (sentinel) | No number | "unkillable" |

**`✕` is decorative; the semantics live in the text** — a screen reader reads "Not passed: Defence, short by 27", not "times sign".

### ASCII Wireframe

```
Desktop (≥ 768 px)
┌──────────────────────────────────────────────────────────────┐
│                                                              │
│                                                              │
│   Floor 13 · away 8 h                                ← 40 px │
│   The clock ran out; the road walks on.      ← 16 px secondary│
│                                                              │
│   ──────────────────────────────────────────────  ← divider  │
│                                                              │
│   essence   +12                                     ← 20 px  │
│   Bag       +8                                      ← 16 px  │
│                                                              │
│   ✕ Not passed: Defence — short by 27          ← 16 px red   │
│                                                              │
│                                                              │
│                                         [ Open · 13 ]  ← btn │
└──────────────────────────────────────────────────────────────┘

Phone portrait (380–430 px)
┌──────────────────────────┐
│                          │
│  Floor 13                │
│  · away 8 h    ← wrapped │
│  The clock ran out;      │
│  the road walks on.      │
│                          │
│  ─────────────────────   │
│                          │
│  essence  +12    ← 20 px │
│  Bag      +8             │
│                          │
│  ✕ Not passed: Defence   │
│  — short by 27  ← wrapped│
│                          │
│  ┌────────────────────┐  │
│  │    Open · 13       │  │
│  └────────────────────┘  │
└──────────────────────────┘
```

**After screen 2 (the closing scalar)**

```
┌──────────────────────────────────────────────────────────────┐
│                                                              │
│   ● ● ● ● ● ● ● ● ● ● ● ● ●          ← all 13 pools lit      │
│                                         7 / 13  ← progress   │
│                                                              │
│   13 chests · 3 kept · 10 overflowed · +5 essence  ← closing │
│                                       ← 16 px, mono, bone    │
│                                                              │
│                                        120 ms, then world    │
└──────────────────────────────────────────────────────────────┘
```

> **The closing scalar is `ledger-row`'s single-line variant** (four counts, no item names), not a new information layer. **It does not merge into screen 1's `essenceGained`** — screen 1's essence is combat drops, screen 2's overflow is a separate account (21 R5a / F3).

### Layout Zones

**Single-column vertical flow, no partition frames.** Three reasons:

1. **art bible 3.4**: the UI is orthogonal, right-angled, 45°-chamfered — **but it is not a "card"**. Multiple partition frames would make the panel read as a grid, while state 4 wants "one cold slab + readings".
2. **21's R2**: the three-row cap. **Any partition frame implies "there's more".**
3. **A single column needs no re-layout at either width** — only line wrapping, no layout rearrangement (art bible 7.3 conflict 2's cost: no complex layout on phone). **This screen's phone version is "the desktop version wrapped", not "a second layout".**

| Zone | Content | Alignment |
|---|---|---|
| **A · Position** | Floor + qualifier (`roomsDone` / `elapsedUsed`) + stop sentence | Left, from the top |
| **B · Accounts** | essence (+ optional bag) | Left, label and value in two columns |
| **C · Diagnosis** | Axis + gap (may be absent) | Left, `✕` leading |
| **D · Exit** | Open button / Close button | Right (desktop) / full width (phone) |
| **E · Sequence** (screen 2 only) | Pool area + `progress-count` + closing scalar | Pools centred; progress top-right; closing scalar centred |

**Exactly one divider** (between A and B). **No line between B and C** — both are "readings", and a line would split them into two worlds.

### Component Inventory

| Component | Type | Content | Interactive | Pattern |
|---|---|---|---|---|
| **Floor readout** | Large number | `floor` + unit "floor" + **qualifier** (`roomsDone` / `elapsedUsed`) | No | `big-number-readout` |
| **Status sentence** | Text row | `stopSentence` (one of six, parameterisable) | No | `status-sentence` |
| **Ledger row** | Label + monospace value | "essence" `+12`; "Bag" `+8` | No | `ledger-row` |
| **Diagnosis line** | Icon + text | `✕` + axis name + unit-bearing gap | No | `diagnosis-line` |
| **Primary button** | Button | "Open · N" / "Close" | **Yes** | `primary-action` |
| **Light-pool sequence** | Animation block (screen 2) | N pools lighting in order | **Yes** (tap to accelerate) | `light-pool-sequence` |
| **Progress count** | Monospace small text (screen 2) | "7 / 13" | No | `progress-count` |
| **Closing scalar** | Single line, multiple counts (screen 2 end) | "13 chests · 3 kept · 10 overflowed · +5 essence" | No | `ledger-row` (single-line variant) |
| **Focus ring** | Focus indicator | Colour derived from the surface | — | `focus-ring` |
| **Modal focus capture** | Behaviour (non-visual) | Suspends world-layer keyboard during screens 1/2 | — | `focus-trap` |
| **Esc hierarchy** | Behaviour (non-visual) | See Entry & Exit | — | `escape-hierarchy` |

**Zero new patterns.** Every component cites an existing pattern from `design/ux/interaction-patterns.md` (created 2026-12-16). **`ledger-row` replaces this spec's old `ledger-label` + `ledger-value`** — a label and a value are not independently reusable components; their **relationship** (two columns, monospaced signed value, the zero rule) is what is reusable, so the library merged them into one pattern.

### Spec mapping against the art bible

| Element | Spec | Source |
|---|---|---|
| Panel background | Cold slate, > 60% of the screen | art bible §2.3 state 4 |
| World layer | Recedes to the background but **does not lose luminance** | Same (P1) |
| Body colour | Bone white `#EDE6D6` (14.29:1) | §4.5 |
| Secondary colour | `#A9A291` (6.99:1) | §4.5 |
| Fail red | `#FF6B5E` (6.36:1) | §4.5 |
| Primary button | Amber `#FFA23A` (8.86:1) | §4.5 |
| Numbers | `font-variant-numeric: tabular-nums` | §7.1 |
| Chamfer | 45°, panel "flat" tier | §3.4 |
| Motion | 120–160 ms one-shot transitions, no loops | §7.1 |

---

## States & Variants

| State / Variant | Trigger | Change |
|---|---|---|
| **Default (with diagnosis)** | `failedAxes ≠ null` and `queue.length > 0` | All three rows; button "Open · N" |
| **No diagnosis** | `diagnosisRow == null` (`time-expired` / `floor-cap`) | **The whole diagnosis line is absent**, no placeholder (21's R2) |
| **No output** | `essenceGained == 0` | essence row **still shows "essence 0"** (21's R3); bag row still hidden when `bagDelta == 0` |
| **No chests** | `queue.length == 0` | Button becomes "Close"; **no screen 2**; click or Esc → world layer |
| **Never submitted a build** | `stopReason = 'no-submitted-build'` | Sentence reads "Stopped before the Boss — you haven't submitted a build yet"; **the diagnosis line must be absent** (no check, no axis) |
| **`gap = INFINITY`** | Boss unkillable | Diagnosis line shows "unkillable", not `Infinity` (21's E5) |
| **Multi-axis** | `failedAxes.axes.length > 1` | Diagnosis line **names axes, prints no number** (primary and secondary axes may differ in unit) |
| **Axis from the last absence** | `diagnosisRow.fromLastAbsence == true` | Line begins "**Last stopped at**:", **does not read "not passed"** (this absence ran zero checks; "not passed" would be a lie) |
| **`ms` unit** | `diagnosisRow.unit = 'ms'` | Gap converted to seconds, one decimal ("short by 2.4 s") |
| **`milli‰/s` unit** | `diagnosisRow.unit = 'milli‰/s'` | Gap converted to ‰/s, one decimal ("short by 12.9 ‰/s") |
| **Screen 2 · running** | User clicks "Open · N" | Screen 1 fades out (120–160 ms); the pool area rises; `progress-count` appears top-right |
| **Screen 2 · accelerated** | One tap | Duration ×0.5; every pool still visible in turn |
| **Screen 2 · full speed** | Two taps | All pools light in order within one frame (still in order) |
| **Screen 2 · closing** | Last pool lights | Shows the `closingScalar` line; **holds until leaving** (120 ms later) |
| **Screen 2 · interrupted** | Chest opening throws | Lit pools stay lit; the rest stay dark; **shows the opened count**; 120 ms later into the world layer |
| **Phone portrait** | Width < 768 px | Single column; text wraps; button full-width (see wireframe) |
| **Existing save (after ITP eviction)** | — | **This screen does not show** (`fresh` has no absence); no dedicated state |
| **Player turned off offline simulation** | Settings | **This screen does not show** (21's E4) |
| **Auto-open turned off** | `session.autoOpenChests == false` | The queue **persists**, and the sequence plays on return — this is the behaviour only "off" has (21 E11: **on = opened at accumulation = empty queue = no screen 2**) |

**Empty state**: **this screen has no empty state.** Its reason to exist is "there was an absence" — without one it does not appear. **"Absence but empty queue" is not an empty state, it is the "no chests" variant** (button becomes Close).

**Error state**: the only error is screen 2's chest-opening interruption (above). **Screen 1 has no error state** — it displays an already-computed result; what errors is 18, not 21.

**Loading state**: **this screen has no loading state** (18's Game Feel: imperceptible latency). But 18's OQ4 records a risk: if `simulate()` exceeds 100 ms, a loading indicator is needed. **This spec reserves for that risk: if needed, the indicator appears on the same slab before screen 1, not as a new screen.**

---

## Interaction Map

**Mapping for: keyboard, mouse, touch.** Gamepad support: **None** — no block for it.

### Screen 1

| Component | Action | Input | Immediate feedback | Result |
|---|---|---|---|---|
| **Open · N** | Activate | Mouse click / `Enter` or `Space` (when focused) / touch | Button pressed state (luminance down one step, **no scale**); screen 1 fades out after 120 ms | Go to screen 2, begin opening chest by chest |
| **Close** (`queue.length == 0`) | Activate | Same | Same | `absenceSettled = true` → persisted → world layer |
| **Whole screen** | **No other interaction** | — | — | Readings are not clickable, selectable or hover-highlighted |

> **With a non-empty queue there is no "Close" button** — the label is "Open · N", and `Esc` also goes to screen 2 (21 R7). Screen 1 therefore **always has exactly one button**, so the Tab order is unambiguous.

**Why the readings are not interactive.** A clickable, highlightable reading implies "clicking does something". This screen's information is a **final state**, with no expandable layer (21's R2 three-row cap).

### Screen 2

| Component | Action | Input | Immediate feedback | Result |
|---|---|---|---|---|
| **Whole screen / pool area** | One tap | Click / `Space` / touch | Sequence becomes 2× immediately; **a small accelerate marker appears top-right** | — |
| **Whole screen / pool area** | Second tap | Same | Remaining pools light in one frame, in order | Sequence ends |
| **No other interaction** | — | — | — | Cannot skip, cannot return to screen 1 |

**Tap target**: **the whole of screen 2 is the target** (not a small button). Reason: on screen 2 the player only wants "faster" or "watch it", and an accelerate button requiring aim has no point in a 3-second sequence.

### Keyboard specifics

| Key | Screen 1 | Screen 2 |
|---|---|---|
| `Tab` | Between "Open/Close" (usually one button) | **No effect** (no focus target) |
| `Enter` / `Space` | Activate the focused button | Accelerate (same as click) |
| `Esc` | **Acts as "Close"**: `queue.length > 0` → screen 2; `== 0` → world layer (21 R7) | **No effect** (see Entry & Exit) |
| `Shift+Tab` | Reverse | — |

### Touch specifics

| Gesture | Screen 1 | Screen 2 |
|---|---|---|
| Tap the button | Activate | — |
| Tap empty space | **No effect** (no accidental close) | Accelerate |
| Swipe | No effect | No effect (**no swipe-to-skip**) |

**Touch target size**: the button is at least **44 × 44 px** (WCAG 2.5.5 AAA / Apple HIG). The phone button is full-width, well past the minimum.

**No transition gesture on touch**: swipe-to-skip a sequence conflicts with "accelerable, not skippable" (21's R7).

---

## Data Requirements

**This screen renders 21's `SummaryView` (R1a), not the raw `AbsenceOutcome`.** 21 is the only implementer of `present(outcome, queue) -> SummaryView`; 25 and the Vue components read only `SummaryView`. This gives one field source, so there is no second set of names where "the screen reads outcome, the GDD reads SummaryView."

| Data | Source | Read/Write | Note |
|---|---|---|---|
| `SummaryView.floor` | 21 (`present`, via 18) | Read | The large readout |
| `SummaryView.floorUnitLabel` | 21 | Read | "floor" |
| **`SummaryView.elapsedLabel`** | 21 (converted from `outcome.elapsedUsed`) | Read | **Folds into the first row**; when `null` the segment is absent entirely (21 R1a) |
| `SummaryView.stopSentence` | 21 (R4's six sentences) | Read | Parameterisable (loss count / threshold) |
| `SummaryView.essenceGained` | 21 | Read | Always shown, including 0 |
| `SummaryView.bagDelta` / `bagRowVisible` | 21 | Read | When `bagRowVisible == false` the whole row is absent |
| `SummaryView.diagnosisRow` | 21 (from 17's `scalar`) | Read | Has `renderedText`, `unit`, `fromLastAbsence`; when `null` the whole row is absent |
| `SummaryView.primaryButton` | 21 | Read | `{label, chestCount}`; `null` when the queue is empty |
| `SummaryView.closeButton` | 21 | Read | **Always present** (21 R7 / E1: an empty queue must still be able to exit) |
| `SummaryView.sequence` | 21 | Read | `{poolCount, sequenceMs}`; when `sequenceMs == 0` screen 2 does not appear |
| **`SummaryView.closingScalar`** | 21 (F3) | Read | Only after screen 2 plays; `renderedText` is one line of four counts |
| `chests.queue` | 11 | Read + Write | Length sets the button label; opening goes through `openChest` (pure function) |
| `session.absenceSettled` | 20 | **Write** | Set and persisted when screen 2 ends or screen 1 closes on an empty queue |
| `session.autoOpenChests` | 20 | Read | **Default true = opened at accumulation = empty queue = no screen 2**; false = queue persists, sequence plays on return (21 E11; concept 69 withdrawn) |
| `lootBand` | 4 (via 11's chest record) | Read | **⚠ 11's `Chest` does not store it** (21's X5) — currently degrades to "use the current band" |

### Handling of `roomsDone` and `floorsAdvanced`

| Field | Handling |
|---|---|
| `roomsDone` | **Folded into the first row**: "floor 11 · room 6" (21 R2). **May not stand alone as a progress bar** (18's E6) — it is a reading, not a bar |
| `floorsAdvanced` | **Not displayed.** Showing "floor 13" is more direct than "advanced 12 floors". **This is the only omitted outcome field**, recorded as design debt (OQ4) |

### Architecture concern (a flag, not a UX decision)

> **This screen writes game state, and is the only write point on the launch path.** It is the "UI drives the pure functions" boundary: 21's R5 requires opening to go through 11/19/13's pure functions, **the UI does not change `chests`/`bag`/`essence` directly**.
>
> **This needs architecture confirmation**: a Vue component calling pure functions, pure functions returning a new `SliceMap`, and who triggers `save()`. **UX only requires "screen 2's end must persist"; it does not mandate implementation** (20's R3 decision table already includes "panel close").

### Time sensitivity

**No real-time data.** This screen shows an **already-computed final state** — no countdown, no progress bar, no number that changes on its own.

**The only "time" is screen 2's sequence** (`sequenceMs ≤ 6000`, 21's F1), and that is a **presentation duration**, not data.

### Behaviour when data is unavailable

| Missing | Behaviour |
|---|---|
| `diagnosisRow == null` + `stopReason = 'boss-lost'` | Do not show the diagnosis line; console error (21's E3) |
| `stopReason` is an unknown value | Show the raw string + console warning (21's E2) |
| `lootBand` missing | Use the current band (21's X5's degradation path) |

## Events Fired

| Player action | Event | Payload |
|---|---|---|
| Screen 1 appears | `ReturnSummaryShown` | `{floor, stopReason, hasAxes, essenceGained, chestCount}` |
| Click "Open" | `ChestSequenceStarted` | `{chestCount, sequenceMs}` |
| First accelerate | `ChestSequenceAccelerated` | `{atChestIndex}` |
| Second accelerate | `ChestSequenceCompleted` | `{atChestIndex, skippedByAcceleration: true}` |
| Sequence completes naturally | `ChestSequenceCompleted` | `{chestCount}` |
| **Closing scalar shown** | `ChestSequenceClosingShown` | `{openedCount, admittedCount, overflowedCount, essenceFromChests}` |
| Click "Close" | `ReturnSummaryDismissed` | `{chestCount, openedNone: true}` |
| Screen 2 interrupted | `ChestSequenceInterrupted` | `{openedCount, remainingCount, error}` |

**These events are telemetry, not game state.** The three game-state writes are listed in Data Requirements.

**Why record `ChestSequenceAccelerated` with `atChestIndex`**: 21's OQ3 says the sequence duration is an argument, not a measurement. **The pool index at which the player taps is direct evidence of how long is too long** — the only empirical source for that knob (`analytics-engineer`).

**Actions with no event**: reading screen 1, Tab focus, hover. **"How long the player read" is not recorded** — that would be surveillance of the reader and has no actionable design conclusion.

## Transitions & Animations

| Transition | Spec | Source |
|---|---|---|
| **Screen 1 appears** | **One-shot 120–160 ms fade-in** (transparent to opaque), **no slide, no scale** | art bible §7.1 "discrete, not continuous" |
| **Screen 1 → screen 2** | Screen 1 fades out over 120 ms; the screen 2 pool area rises (**luminance layering, no translation**) | Same |
| **Screen 2 pool lighting** | 450 ms per pool (or the compressed value, 21's F1); lighting = **luminance and area increase together**, not a fade-in | art bible §2.3 state 5 four-tier physics table |
| **Screen 2 closing scalar appears** | **120 ms fade-in** after the last pool lights; **holds about 600 ms**, then 120 ms fade-out into the world layer | `ledger-row` single-line variant; the hold duration is a presentation value, adjustable |
| **Screen 2 → world layer** | 120 ms fade-out | §7.1 |
| **Button press** | Luminance down one step, **no scale, no translation** | §3.4 "the UI layer has no easing loops" |
| **Accelerate marker appears** | 120 ms fade-in, **persistent, never breathing** | §7.1 "the UI layer adds no second easing loop" |

### Forbidden animations

| Forbidden | Reason |
|---|---|
| Rolling count (0 → 12) | State 4 is **zero motion**; a roll turns a final state into a process |
| Any loop / breathing on screen 1 | §7.1: the UI layer's only loop is the world's legendary breathing; the UI adds none |
| Particle burst, screen shake, flash | §2.3 state 4: "no full-screen red, no shake"; state 5 is warm, not an explosion |
| Easing curves on the pools (ease-in-out) | §3.4: UI-layer time is "discrete"; lighting is a step, not a curve |
| Sliding page transitions | §7.1: a panel appears/disappears with a one-shot transition, not a translation animation |

### Reduced motion

**This screen is the most reduced-motion-friendly in the game** — screen 1 is already zero motion. If the user enables `prefers-reduced-motion`:

- Screen 1: **unchanged** (already zero motion).
- Screen 2: **the pools still appear one by one** (the time order is information, not decoration), but **the luminance ramp is removed**, replaced by a **120 ms hard cut**. **The sequence itself cannot be cancelled** — cancelling it deletes the information.

> **This is an unusual reduced-motion conclusion**: the usual substitute is "turn everything off", but here **the order is semantic**. **What is subtracted is the transition, not the sequence.**

---

## Input Method Completeness Checklist

**Platform Target: keyboard, mouse, touch.** Gamepad block dropped — gamepad support is `None` (technical-preferences.md).

**Keyboard**
- [x] All interactive elements reachable with Tab alone — screen 1 has one button ("Open" or "Close", mutually exclusive)
- [x] Tab order follows visual reading order — single button, no ambiguity
- [x] Every mouse action achievable by keyboard — open / close / accelerate / full speed all have keyboard equivalents
- [x] Focus is visible at all times — 2 px focus ring, **colour derived from the surface** (bone white 14.29:1 on slate / void 8.86:1 on amber), see `focus-ring`
- [x] Focus does not escape while open — **focus trap**: during screens 1/2 `uiCapture` intercepts world-layer shortcuts (`focus-trap`)
- [x] Esc closes or cancels — screen 1 acts as "Close" (non-empty queue → screen 2, empty → world layer); **Esc on screen 2 has no effect (deliberate, see OQ2)**

**Gamepad**
- **N/A — gamepad support is None.** This screen does not block a gamepad implementation, because it introduces no interaction that needs one.

**Mouse**
- [x] Hover states defined — button: luminance up one step (120 ms); **readings have no hover**
- [x] Clickable hit targets ≥ 32×32 px — button ≥ 44×44 px
- [x] Right-click behaviour defined — **no-op** (no context menu)
- [x] Scroll wheel behaviour defined — **this screen does not scroll** (three-row cap, never overflows)

**Touch (if applicable)**
- [x] All touch targets ≥ 44×44 px — the phone button is full-width
- [x] Swipe gestures do not conflict with system navigation — **this screen uses no swipe** (no swipe-to-skip, see Interaction Map)
- [x] All actions achievable with one hand in portrait — the button is at the bottom, thumb-reachable
- [x] Long-press behaviour defined if used — **no long press used**

> **art bible conflict 3's third item (are game shortcuts paused while modal) is answered here: paused.** Via the `uiCapture` flag, all world-layer keydown is disabled while screens 1/2 are open. **Reason**: the player is not in the world layer; a shortcut that means something in the world (like space to advance) firing a world action over the panel would make them think the game has frozen.

---

## Accessibility

**⚠ This project has no accessibility requirements file.** `design/accessibility-requirements.md` was written and committed to a **Standard** tier, but was **deleted on 2026-12-21** (user ruling). **There is therefore no committed tier for this screen to be checked against** — this section is a **self-check**, not a verification against a commitment.

The self-check below remains valid (it is this screen's own design and measured values); only the tier commitment is gone.

### Self-check (against the art bible's fixed specs)

| Item | Status | Evidence |
|---|---|---|
| **Text resize to 200%** | ⚠️ Spec met, untested | Type sizes are CSS px; browser zoom acts on the DOM; **the 380 px + 200% = 190 CSS px wrapping needs measurement** (same row as the accessibility file's Test Plan) |
| **Minimum text size** | ✅ | This screen's minimum is 16 px (body), **no 12–14 px operable content**; art bible §7.1 |
| **Contrast** | ✅ | Bone white 14.29:1, secondary 6.99:1, fail red 6.36:1, amber 8.86:1 — all ≥ WCAG AA 4.5:1 |
| **Focus-ring contrast** | ✅ Fixed | **Colour derived from the surface**: bone white 14.29:1 on slate / void 8.86:1 on amber (the old fixed bone white on amber was only 1.61:1, below 1.4.11's 3:1) |
| **Not colour-dependent** | ✅ | The diagnosis line has the `✕` icon (geometry) + leading grouping; **red is not the sole signal** (art bible §4.6) |
| **Keyboard-only usable** | ✅ Spec met | See the checklist above; Tab + Enter/Space + Esc |
| **Reduced motion** | ✅ Spec met | `prefers-reduced-motion` → remove the transition, keep the sequence (see Transitions) |
| **No un-warned flashing** | ✅ | Screen 1 is zero motion; screen 2 does not flash (pools are sustained luminance, not pulses) |

### Screen-reader semantics (specified, not implemented)

**This screen is pure DOM (Vue), so accessibility APIs are available** — an unplanned benefit of art bible §7.1's "all UI is a DOM overlay".

| Element | Semantics |
|---|---|
| Panel container | `role="dialog"` + `aria-modal="true"` + `aria-labelledby` pointing at the floor |
| Floor (with qualifier) | `<h1>` "Floor 13 · away 8 h" |
| Stop sentence | The adjacent `<p>`, **not `aria-describedby`** (so it is read naturally) |
| Accounts | `<dl>`: `<dt>`essence`</dt><dd>+12</dd>` |
| Diagnosis line | `<p>` with `✕`'s `aria-label="Not passed"` (or "Last stopped at" when `fromLastAbsence`) + axis name + unit-bearing gap; **`✕` is decorative, the semantics live in the text** |
| Open button | Native `<button>`, label includes the count: "Open · 13" |
| Light-pool sequence | `role="status"` + `aria-live="polite"`, announcing "pool N of M" per light; **never announcing pool contents** (R12 gives no item list) |
| Progress count | `aria-hidden` (`aria-live` already announces the same number; avoid reading it twice) |
| Closing scalar | Announced once: "13 chests, 3 kept, 10 overflowed, +5 essence" |

**Screen 2's `aria-live` is essential**: a purely visual sequence is, to a screen-reader user, "nothing happened". **Announcing the progress is the only equivalent they can get.**

### Not met / not verified (recorded honestly)

| Item | Status | Required action |
|---|---|---|
| **200% zoom measured** | ❌ Unverified | 380 px + 200% = 190 CSS px; **text may overflow once wrapped** — needs measurement. **Blocked by a precondition: the current build has no DOM panel** (`src/main.ts`'s canvas text is 8/12 px and does not scale) |
| **Screen-reader measured** | ❌ | The semantics above are design, not implementation validation; the project has no AT pipeline |
| **Touch hardware measured** | ❌ | technical-preferences.md already records "not yet checked on hardware" |

> **These are "cannot test", not "not tested"** — the DOM panel (system 25) does not exist yet. **AC-24 is therefore NOT ASSESSED** (no committed tier to check against); implementation validation still waits on 25.

---

## Localization Considerations

**⚠ This screen's copy is finalised in Chinese; the English copy is not written.** The lengths below are estimated from Chinese, **with no 40% expansion check**.

| Text | Chinese length | English estimate | Layout-critical |
|---|---|---|---|
| Floor "第 13 层" | 5 chars | "Floor 13" (8) | No — large type, single line |
| The six stop sentences | 6–18 chars | 15–45 chars | **Yes** — the longest, `no-submitted-build` ("停在 Boss 前——你还没提交过配装", 17 chars) |
| Axis names "防御" "输出" "续航" | 2 chars | "Defence"/"Output"/"Sustain" (7–8) | No — single line |
| "未通过：防御 —— 差 27" | 12 chars | "Not passed: Defence — short by 27" (36) | **Yes** — needs wrapping at 380 px on phone |
| "开箱 · 13 个" | 7 chars | "Open · 13" (9) | No — button can expand |
| "essence" "背包" | 2–7 | "essence"/"Bag" | No — two-column labels |

**HIGH PRIORITY (40% expansion breaks the layout)**:
1. **The six stop sentences** — `no-submitted-build`'s Chinese is already 17 chars; 45 English chars at 380 px will take 2–3 lines. **Wrapping is allowed** (the wireframe includes it), but confirm a 3-line sentence does not crowd the diagnosis line.
2. **The diagnosis line** — "axis name + gap" already wraps on phone; the long axis name ("Sustain") + a 4-digit gap is the upper bound.

**Locale-specific number formatting**: **not applicable.** `floor`, `essenceGained` and `gap` are all integers, with no thousands separators, no currency, no dates. **Do not use `Intl.NumberFormat`** — it inserts separators in some locales, breaking the monospaced alignment.

**RTL**: **not considered.** Chinese and English are both LTR. If Arabic is ever added, the panel's overall direction needs re-laying out (out of MVP scope).

---

## Acceptance Criteria

- [ ] **AC-1** Screen 1 is visible **within 100 ms** of launch (excluding `simulate` time — that is 18's OQ4).
- [ ] **AC-2** Screen 1's information rows are **exactly 2 or 3** (depending on the diagnosis line), **never more than 3**; floor, qualifier and stop sentence **count as one row**.
- [ ] **AC-3** The floor uses the largest type (40 px at 16 px baseline) and is **larger than** essence's (20 px).
- [ ] **AC-4** When `diagnosisRow == null`, the diagnosis line **is entirely absent** (no blank placeholder, no "no data").
- [ ] **AC-5** When `essenceGained == 0`, show "essence 0"; when `bagRowVisible == false`, **do not show** the bag row.
- [ ] **AC-6** The six `stopSentence`s each display a **different** sentence; the same input re-run displays the same one.
- [ ] **AC-7** When `stopReason = 'no-submitted-build'`, the sentence contains "haven't submitted" and **does not contain "fail"**.
- [ ] **AC-8** When `gap = 'INFINITY'`, show "unkillable", **not `Infinity`**.
- [ ] **AC-9** When `queue.length == 0`, the button reads "Close", **there is no screen 2**, and clicking or `Esc` goes to the world layer.
- [ ] **AC-10** After clicking "Open · N", screen 1 fades out **within 160 ms** and screen 2 appears.
- [ ] **AC-11** Screen 2's total sequence is **≤ 6,000 ms**; at 13 chests it is exactly **5,850 ms** (450 ms per pool).
- [ ] **AC-12** After one tap on screen 2, the remaining duration halves and **every pool is still visible** (no skip).
- [ ] **AC-13** A keyboard user can complete every action on screens 1 and 2 with `Tab` + `Enter`/`Space`; **the focus-ring colour is derived from the surface** (bone white 14.29:1 on slate / void 8.86:1 on amber), not a fixed bone white.
- [ ] **AC-14** `Esc` on screen 1 **acts as "Close"**: `queue.length > 0` → screen 2; `== 0` → world layer (21 R7). **Esc on screen 2 has no effect.**
- [ ] **AC-15** While screens 1/2 are open, all world-layer shortcuts **are disabled** (`uiCapture`).
- [ ] **AC-16** Integers remain distinguishable in greyscale (the `✕` icon is present, not colour alone).
- [ ] **AC-17** Screen 1 shows **zero motion** over 5 seconds of observation (no fade loop, no rolling numbers, no breathing).
- [ ] **AC-18** Under `prefers-reduced-motion`, screen 2 keeps the sequence and drops the ramp (a 120 ms hard cut).
- [ ] **AC-19** At 380 px width, all text is visible without overflow, the button is full-width and ≥ 44 px tall.
- [ ] **AC-20** After screen 2 ends or screen 1 closes on an empty queue, `session.absenceSettled` is true **and persisted**.
- [ ] **AC-21** The copy **does not contain** advice words ("suggest" / "should" / "need to"), comparison words ("better than last time" / "progress"), or evaluation words ("stronger" / "nice").
- [ ] **AC-22** This screen **displays no item names or item list**.
- [ ] **AC-23** Every interactive component on this screen cites an existing pattern name from `design/ux/interaction-patterns.md` (`primary-action`, `big-number-readout`, `status-sentence`, `ledger-row`, `diagnosis-line`, `light-pool-sequence`, `progress-count`, `focus-ring`, `focus-trap`, `escape-hierarchy`), with no "new patterns".
- [ ] **AC-24** An accessibility tier is defined in `design/accessibility-requirements.md` and this screen meets it. **That file was deleted on 2026-12-21 → this criterion is NOT ASSESSED.**
- [ ] **AC-25** When `elapsedLabel` is non-null it **folds into the first row**; when null the segment is absent.
- [ ] **AC-26** When `roomsDone ∈ (0,20)`, the first row folds to "floor N · room M"; `roomsDone` **does not stand alone as a progress bar**.
- [ ] **AC-27** On multi-axis, the diagnosis line **names the axes without printing numbers**; when `fromLastAbsence == true` it reads "Last stopped at:" rather than "Not passed".
- [ ] **AC-28** The diagnosis line is formatted by `unit`: `ms` → seconds, one decimal; `milli‰/s` → ‰/s, one decimal; `damage` → integer.
- [ ] **AC-29** Screen 2 shows a **visible progress readout** "n / N" while running, and it **agrees** with the `aria-live` announcement.
- [ ] **AC-30** Screen 2's closing shows the `closingScalar` line (four counts, **no item names**), and it **does not merge into** screen 1's `essenceGained`.
- [ ] **AC-31** `session.autoOpenChests == true` (default) → empty queue, no screen 2; `== false` → queue persists, sequence plays.
- [ ] **AC-32** When screen 2 is interrupted, it shows the **opened count**, does no closing animation, and enters the world layer after 120 ms.

---

## Open Questions

**OQ1 — The arrival emotional inference is unvalidated (no journey map).**

`design/player-journey.md` does not exist. Player Context's "calm, slightly expectant, mildly anxious" is inferred from the concept and the art bible, **not from player research**.

**Disposition**: re-check once the journey map exists. **Blocking?** Does not block implementation; it blocks the judgement "is this screen's emotional goal correct".

**OQ2 — Screen 2's Esc has no effect, which conflicts with the convention.**

art bible conflict 3 asks "does Esc close the panel or pause first", and the answer is "close the panel". **But screen 2 is not a panel, it is a transition in progress** — closing it throws away the light-pool order (state 5's only carrying element).

**Current**: Esc has no effect on screen 2; the player must wait for the sequence (accelerable). **Cost**: a player used to "Esc escapes everything" may think the keyboard has broken.

**Alternative**: Esc on screen 2 triggers "full speed" (equivalent to the second tap). **But that turns Esc from "cancel" into "accelerate", which is more confusing.** Awaiting a ruling.

**OQ3 — The pattern library exists; this screen has zero new patterns.**

`design/ux/interaction-patterns.md` was created 2026-12-16 (19 patterns: 10 Draft + 9 Proposed). **Every component on this screen cites an existing pattern**, so the old "seven new patterns" problem is gone:

`big-number-readout`, `status-sentence`, `ledger-row`, `diagnosis-line`, `primary-action`, `light-pool-sequence`, `progress-count`, `focus-ring`, `focus-trap`, `escape-hierarchy`.

**Note**: the old `ledger-label` + `ledger-value` were merged by the library into `ledger-row` — a label and a value are not independently reusable; their **relationship** is the pattern. This spec is synchronised.

**OQ4 — Only `floorsAdvanced` is omitted.**

The original draft omitted two fields; this is adjusted per 21 R2 and 18's hard UI constraint:

- **`elapsedUsed` (away N hours) is now folded into the first row** ✅ — 18's constraint requires it be shown, since a 168 h and an 18 h `stalled` absence would otherwise render as the same screen.
- **`roomsDone` is now folded into the first row** ("floor 11 · room 6") ✅ — 18 only forbids it **standing alone** as a progress bar.
- **`floorsAdvanced` (floors advanced) is still not shown** — "floor 13" is more direct than "advanced 12 floors". **This is the only omitted outcome field**, recorded as design debt.

**OQ5 — Is 21's AC38 now met?**

**The accessibility tier is committed (Standard, 2026-12-16), the pattern library exists, and this spec has been checked against both.**

21's AC38 requires "layout, spacing, type size and focus order reviewed by `/ux-design`". This spec gives: the type scale (40/20/16), focus order (single button), Tab order, Esc behaviour, touch sizes, the background-derived focus ring, screen-reader semantics — **all citing pattern-library names**.

**Still unverified**: 200% zoom measurement, screen-reader measurement — both **blocked by system 25** (no DOM panel). **So 21's AC38 moves from "partly met" to "spec met, implementation waits on 25"**. 21's B1 (spec APPROVED) can now be cleared after re-running `/ux-review`.

**OQ6 — Does "a glance" on phone include the diagnosis line?**

art bible 7.3 conflict 2 ruled: "what phone can use is return summary, chest opening, reading the diagnosis report, submitting a build". **"Reading the diagnosis report" is available on phone**, so the diagnosis line stays.

**But at 380 px "Not passed: Defence — short by 27" needs wrapping**, and the line length and the visual weight of the red block change. **Confirm on a real device that it is still "readable at a glance"** (threshold 3 validation).

**OQ7 — This screen's telemetry events have no receiver.**

Events Fired lists seven events, but **the project has no telemetry pipeline** (active.md: "No playtest pipeline exists"). **They are a spec, not an existing capability.** 21's OQ3 (sequence duration) and threshold 3 (naming the axis) both depend on them.

## Cross-References

**X1 — art bible 7.1's "return/opening most prominent = essence" is overturned by this spec.**

art bible §7.1's information-priority table says: "Return / opening (2.5) | **essence delta** (scalar) | floors changed; failed axes".

**This spec changes it to**: floor + stop sentence largest, essence second, diagnosis third (user ruling 2026-12-11). **art bible §7.1 must be back-filled**, or `/ux-review` will report a conflict. **Not yet landed.**

**X2 — The relationship between 21's AC38 and this spec.**

21's AC38 says "reviewed by `/ux-design` and recorded in `design/ux/return-summary-panel.md`" — **the filename should be `design/ux/return-summary.md`** (this spec). **Fix 21's path reference**, and change AC38 to point at this spec's AC-13/18/19/23/24. **2026-12-16: this spec has now added accessibility (AC-24) and the pattern library (AC-23); AC38 becomes "spec met, implementation waits on 25".**

**X3 — 20's AC38 (UI part) is not covered by this spec.**

20's four failure messages (`quota-exceeded` / `storage-unavailable` / `salvaged` / `ok:false`) and its export/retry buttons **are not on this screen** — they are a different interface (very likely a boot-failure screen).

**So 20's AC38 is still NOT ASSESSED**, and needs `/ux-design boot-failure` or a pattern-library merge. **2026-12-16: the pattern library now carries `failure-message`, holding 20's four message semantics and button order, but the screen-level layout/focus/screen-reader semantics are still undefined — so AC38 remains NOT ASSESSED, only changed from "homeless" to "tracked".**

**X4 — This screen is the first landing point for art bible conflict 3 (keyboard-only usability).** ✅ All three items answered: Tab order, Esc hierarchy, shortcut suspension while modal. **2026-12-16: the three have become the pattern library's `focus-trap` and `escape-hierarchy`.**

**X5 — This spec does not resolve 21's OQ1 ("rarest last" only holds probabilistically).** That is a conflict between 21 and art bible state 5, unrelated to this screen's layout. **Back to 21.**

**X6 — 11's `Chest` not storing `lootBand` (21's X5) manifests here as data degradation.** Data Requirements records it: "currently degrades to use the current band". **This is a Pillar 6 hole, not this screen's.**

**X7 — 2026-12-16 revision: two alignments with 21 R7.**

| Item | Old draft | Current |
|---|---|---|
| **Screen 1 close/Esc path** | Close → world layer; `Esc` is "I don't want to look" | **`queue.length > 0` → go to screen 2** (21 R7, user ruling 2026-12-14) |
| **Data source** | raw `AbsenceOutcome` | **21's `SummaryView`** (single field source) |

**These two are this revision's B1 and A2.** The rest of B2–B6 are additions: closing scalar, away time, `roomsDone` folding, diagnosis unit/multi-axis/`fromLastAbsence`, progress readout.
