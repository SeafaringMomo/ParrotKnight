# Interaction Pattern Library

> **Status**: In Design
> **Author**: user + Claude Code (ux-design)
> **Last Updated**: 2026-12-16
> **Version**: 1.0
> **Engine**: Web — Vite 8.3.4, TypeScript 7.0.2, Phaser 4.2.1
> **UI Framework**: Vue 3.5.46 (DOM overlay; not yet wired — see `.claude/docs/technical-preferences.md`)
> **Related Documents**:
> - `design/art/art-bible.md` — visual standards (colours, typography, iconography, motion)
> - `design/art/art-bible.md` §4.5/§4.6/§7.1 — the accessible-by-construction specs this library leans on
> - `design/ux/return-summary.md` — the project's only per-screen UX spec
> - `design/gdd/systems-index.md` — which systems own a UI surface
>
> **Template**: Interaction Pattern Library

> **Why this document exists.** Every screen spec should be able to say "uses
> `primary-action`" rather than re-specifying focus, press feedback, keyboard
> handling and screen-reader announcement from scratch. This library is the
> single source of truth for reusable interaction behaviour. When the behaviour
> changes it changes here, once.
>
> **The problem it solves in this project specifically.** `design/ux/return-summary.md`
> (2026-12-11) produced **seven patterns and reused zero** — the library did not
> exist. System 25 (`vue-panels`, Stage B) will build the bag, equipment and
> settings panels; without this file it would re-invent the button, the readout
> and the focus ring a second time. That is the exact failure the library's own
> review recorded as OQ3.
>
> **Status definitions**:
> - **Draft** — behaviour specified, not implemented or validated
> - **Stable** — implemented, tested, validated in at least one shipped screen
> - **Deprecated** — being phased out; do not use in new screens
> - **Proposed** — named and scoped for a screen that does not exist yet

---

## Overview

**This library records the project's reusable interaction behaviour.** Not
visual style (that is the art bible), not game rules (those are the GDDs) — the
question it answers is **"what happens when this control is clicked, focused or
operated by keyboard"**.

It serves three readers:

| Reader | What they use it for |
|---|---|
| **Whoever writes a screen spec** (`/ux-design`) | Find an existing pattern, cite it by name, do not re-invent a button's press feedback |
| **Whoever writes the code** (system 25, `vue-panels`) | A screen spec says "uses `primary-action`" — come here for the full spec: focus, keyboard, touch, screen-reader semantics |
| **Whoever reviews a screen spec** (`/ux-review`) | Check that every interactive element cites a pattern here, or carries its own full interaction spec |

### The library's boundary — three things it does not do

1. **It does not set visual values.** Colour, type size, corners and chamfers
   live in `design/art/art-bible.md` (§3.4 shape grammar, §4.5 palette, §7.1
   type and motion). This library says "use the amber primary action"; the art
   bible says what amber is and why it is 8.86:1.
2. **It does not set game data.** What a floor is, how essence accrues — those
   are GDDs. This library says how a large number is laid out and announced.
3. **It does not restate an accessibility commitment.** **This project has no
   accessibility requirements file** (it existed briefly and was deleted on
   2026-12-21). This library writes each pattern's *own* accessibility
   requirements, grounded in the art bible's measured specs (§4.5 contrast,
   §4.6 colourblind backups, §7.1 type and motion). If a project-wide tier is
   ever committed, it outranks the individual pattern notes.

### Why this library is small

The template lists **16 standard controls and 12 game-specific patterns**,
written for a console or native game. This project is a **browser idle game that
walks itself**:

- **No gamepad** → no d-pad focus, no face-button mapping, no "hold"
- **No dialogue, NPCs or quests** → no dialogue box, context action prompt or
  objective tracker
- **No minimap, damage numbers or ability bar** → the world layer is a
  continuous field of light, not a dense HUD
- **No text entry** → no input field

**So roughly half the template's patterns have no object here.** Every pattern
this library carries has **at least one real use site in this game**. Template
patterns that are not carried are listed in **Gaps & Patterns Needed** with a
reason — so the next person can see they were **considered**, not missed.

---

## How to Use This Library

### If you are writing a screen spec

1. **Browse the Pattern Catalog Index first.** Find one that matches the
   semantics.
2. **Match** → name the pattern in the spec's Component Inventory (e.g.
   "primary button → `primary-action`"). Do **not** re-copy its press feedback,
   focus behaviour or key mapping.
3. **No match** → propose one in **Gaps & Patterns Needed** *or* write the full
   interaction spec in the screen spec and mark it "new pattern, pending
   inclusion".
4. **One pattern behaving differently in two screens** → **that is a library
   bug, not a screen's freedom.** Change the library first, then the screens.

### If you are writing the code

The screen spec says "uses `primary-action`" → find it here → the
**Specification** block is the full spec → its **Accessibility** sub-block is
**non-negotiable**.

**Know the engineering reality**: Vue is not wired in yet
(`@vitejs/plugin-vue` is installed but not registered in `vite.config.ts`), so
every pattern here currently has **a spec and no implementation**. That is not an
omission — system 25 has not started.

### If you are reviewing a screen spec

Check three things:

1. **Every interactive element** cites a pattern from this library, or carries
   its own full interaction spec. "Standard button" or "the usual way" is not a
   valid reference.
2. **No silent additions**: the spec has not quietly added behaviour the pattern
   does not have (a hover scale on `primary-action`, say).
3. **New patterns have a home**: elements marked `new (pattern-name)` in the
   spec have a matching entry in **Gaps & Patterns Needed**.

### If you are changing a pattern

| Status | Cost of changing it |
|---|---|
| **Proposed** | Free — nothing depends on it yet |
| **Draft** | Search the specs that cite it; change the library and the specs together |
| **Stable** | **Audit every use site first**, get ux-designer sign-off, **change the library before the implementation** — otherwise shipped screens and the library silently diverge |
| **Deprecated** | Add migration paths only; no new uses |

---

## Pattern Catalog

> **No pattern in this project can be `Stable` yet**: Vue is not wired in, so no
> panel is implemented. `Draft` means *specified, with a real use site*;
> `Proposed` means *named and scoped, but the screen using it is not designed yet*
> (system 25).

### Pattern Catalog Index

#### Input

| Pattern | Description | Used In | Status |
|---|---|---|---|
| `primary-action` | The screen's single commit / exit button. Press lowers luminance, **never scales**; ring colour derives from its background; Enter/Space activates | return-summary, both screens | Draft |
| `stepper-plus` | Explicit `+` control, one step per activation; greys out at the cap | 25 (system 12) | Proposed |
| `stance-selector` | Three-way mutually exclusive stance choice | 25 (system 14) | Proposed |
| `volume-slider` | Independent continuous volume per bus | 25 settings (system 30) | Proposed |
| `mute-toggle` | Binary mute whose **state is visible and persistent** (`aria-pressed`) | 25 / world layer | Proposed |

#### Data Display

| Pattern | Description | Used In | Status |
|---|---|---|---|
| `big-number-readout` | One dominant number + unit; monospaced; **never a rolling count** | return-summary screen 1 | Draft |
| `status-sentence` | One sentence explaining why the road stopped; parameterisable (loss count, `STALL_THRESHOLD`) | return-summary screen 1 | Draft |
| `ledger-row` | Label + monospaced signed value; zero still shown, zero delta may hide | return-summary screen 1; screen 2 closing scalar | Draft |
| `capacity-readout` | "N / capacity" plus a **persistent** full-bag marker | 25 (system 19) | Proposed |
| `comparison-column` | Two items, same affix on the same y axis, delta right-aligned monospaced | 25, **desktop only** (art bible §7.3 conflict 2) | Proposed |

#### Feedback

| Pattern | Description | Used In | Status |
|---|---|---|---|
| `diagnosis-line` | One line naming the failed axis + a unit-bearing gap; multi-axis names axes without printing numbers | return-summary screen 1 | Draft |
| `leg-readout` | Per-leg "actual / threshold", `✕`/`✓` leading, failed group first | 17's diagnosis screen (via 25) | Proposed |
| `light-pool-sequence` | N light pools lit in order; tap accelerates, **never skips** | return-summary screen 2 | Draft |
| `progress-count` | A visible "n / N" readout while the sequence runs | return-summary screen 2 | Draft |
| `failure-message` | Four failure kinds, one sentence each, none shared; export button **before** the text; **never auto-dismisses** | Boot-failure screen (system 20, undesigned) | Proposed |
| `unsaved-marker` | Persistent marker that a change is staged but not submitted | 25 (system 12, E7) | Proposed |

#### Navigation

| Pattern | Description | Used In | Status |
|---|---|---|---|
| `focus-ring` | Focus indicator whose colour **derives from the surface it sits on** | Every panel | Draft |
| `focus-trap` | While a modal is up the keyboard is captured and all world-layer shortcuts are suspended (`uiCapture`) | return-summary, both screens | Draft |
| `escape-hierarchy` | What Esc does at each layer — and **where it deliberately does nothing** | return-summary | Draft |

#### Deliberately not carried

| Template pattern | Why this game does not need it |
|---|---|
| Button (Secondary / Destructive), Confirmation Dialog | The whole game has one button; there is no irreversible player action |
| Toggle, Dropdown, Input Field, Tab Bar, Tooltip | No matching interaction; raise again if the settings panel (25) needs one |
| Health Bar, Ability Icon, Minimap, Damage Number, Quest Tracker, Dialogue Box, Context Prompt, Status Effect, Notification Banner, Toast | No HUD, no dialogue, no quests; the world layer is a continuous field of light |
| Screen Push / Pop / Replace | This game has no navigable screen stack — panels are modal and the world layer is not a screen |
| **Rarity chamfers** | **A visual pattern, not an interaction pattern.** It lives in art bible §4.3 / §4.6; this library does not copy it, by its own boundary rule |
| **Generic Loading / Empty / Error states** | Folded into the specific patterns (`failure-message`; `light-pool-sequence`'s interrupted state). No screen needs a generic three-state |
| **Optimistic UI** | There are no network writes |

**Nineteen patterns: ten `Draft` and nine `Proposed`.** Of the template's 28,
nine were adapted and carried because this game has a real use site for them;
the rest have a written reason not to be here.

---

## Patterns

> The subsections below follow the **catalog's** four categories, not the
> template's (Standard control / Game-specific / Navigation / Feedback). The
> template's split assumes a gamepad-driven console UI with a dense HUD; this
> project has neither, and splitting `diagnosis-line` from `big-number-readout`
> by "is it game-specific" would put two halves of one screen in different
> chapters. **Where the template and this file disagree on structure, this file
> is deliberate** — the index and the entries stay in the same order.

> **Cross-reference — one name change owed to `design/ux/return-summary.md`.**
> That spec's Component Inventory (`:232-233`) names two patterns,
> `ledger-label` and `ledger-value`. **This library merges them into one,
> `ledger-row`**: the label and value are not independently reusable — a label
> with no value specifies no behaviour, and listing it as a pattern would turn
> this library into a style guide, which its boundary rule forbids. The row's
> *relationship* (two columns, monospaced signed value, the zero rule) is the
> reusable thing. **The UX spec should be changed to cite `ledger-row` once**;
> it is not an urgent defect, and it is listed in Gaps below.

### Input Patterns

#### `primary-action`

**Category**: Input · **Used In**: return-summary, both screens · **Status**: Draft

**Description**: The single commit-or-exit button on a screen. It carries no
secondary action — there is no Cancel counterpart, because this game has no
cancellable operation.

**Specification**

| Aspect | Spec |
|---|---|
| Count | **Exactly one per screen.** A second action button is a new pattern, not a variant of this one |
| Label | Verb + object; counts use a middle dot: "开箱 · 13". With an empty queue the label becomes "关闭" and **the pattern is unchanged** |
| Visibility | **Always present.** Never hide it when there is "nothing to do" — that produces the dead screen system 21's R7 was written to prevent |
| Hover | Luminance up one step, 120 ms |
| Press | **Luminance down one step, no scale, no translation** (art bible §3.4: the UI layer has no easing loops) |
| Keyboard | Tab-reachable; Enter / Space activates; the ring follows `focus-ring` |
| Touch | Minimum 44 × 44 px; full-width on phone |
| Disabled state | **This game has no disabled state.** If an action cannot be performed, change the label or drop the action — do not draw a greyed button |

**Accessibility**: native `<button>`; the accessible name includes the count
("开箱 · 13 个"); `aria-pressed` does not apply (it is not a toggle); amber is
8.86:1; the focus ring derives from the surface (see `focus-ring`).

**When to Use**: one screen has one unambiguous "continue".
**When NOT to Use**: several parallel actions, or a destructive action — this
game has neither, and if one arrives it needs its own pattern.

---

### Data Display Patterns

#### `big-number-readout`

**Category**: Data Display · **Used In**: return-summary screen 1 · **Status**: Draft

**Description**: One dominant number carrying the screen's primary fact, with a
unit and an optional qualifier folded into the same line.

**Specification**

| Aspect | Spec |
|---|---|
| Size | **2.5× body (40 px at the 16 px baseline)** — the screen's largest text |
| Number | `tabular-nums` monospaced |
| Unit | Immediately after the number, body size, secondary colour: "第 13 层" |
| **Optional qualifier** | A middle-dot segment may follow: "第 11 层 · 第 6 间", "第 13 层 · 离开 8 小时". **Folded into the same line, never a new row** |
| Motion | **Zero.** A rolling count (0 → 12) is forbidden — it turns a final state into a process |

**Open conflict this pattern does not resolve**: `design/ux/return-summary.md`
currently displays neither `roomsDone` nor `elapsedUsed`, while system 18's hard
UI constraint and 21's R2 require both folded into line ①. **This pattern
supports the qualifier; whether a screen shows it is the screen spec's call.**
That is review findings B3 and B4 against the UX spec.

**Accessibility**: `<h1>`; announced as one sentence; the qualifier must not be a
separately focusable element.

#### `status-sentence`

**Category**: Data Display · **Used In**: return-summary screen 1 · **Status**: Draft

**Description**: One sentence saying why the road stopped. It is the only place a
`StopReason` becomes language.

**Specification**

| Aspect | Spec |
|---|---|
| Size / colour | Body 1× (16 px), **secondary colour** |
| Position | Immediately below `big-number-readout`, together forming one semantic unit |
| The six sentences | Verbatim in 21 R4; **all six differ from one another** |
| Parameterisation | `boss-lost` with `lossesAtStop > 0` reads "…—— 第 N/{STALL_THRESHOLD} 次没过"; `stalled` reads "连续 {STALL_THRESHOLD} 次" |
| **Forbidden** | Advice words (建议 / 应该 / 需要), comparison words (比上次 / 进步), evaluation words (变强 / 不错) |

**Accessibility**: a plain `<p>` next to the heading — **not `aria-describedby`**,
so it is read in natural order.

#### `ledger-row`

**Category**: Data Display · **Used In**: return-summary screen 1; screen 2's
closing scalar · **Status**: Draft

**Description**: A label/value pair for one account line, with the value
monospaced and the sign explicit.

**Specification**

| Aspect | Spec |
|---|---|
| Structure | Two columns: label (secondary, 16 px) and monospaced signed value (20 px, bone white) |
| Sign | Deltas carry `+`; balances do not |
| **The zero rule** | **essence is always shown, including 0** — hiding it makes the player think the panel dropped something; **bag delta hides at 0** — "+0" is noise |
| Closing-scalar variant | The same row carries four counts on one line: "13 箱 · 3 件入包 · 10 件溢出 · +5 essence" — no item names |
| Motion | Values are replaced, **never rolled** |

**Accessibility**: `<dl>` / `<dt>` / `<dd>`; zero is read out.

---

### Feedback Patterns

#### `diagnosis-line`

**Category**: Feedback · **Used In**: return-summary screen 1 · **Status**: Draft

**Description**: One line naming the failed axis and its gap. This is the sole
display site for concept threshold 3 (≥60% of testers can name the failed axis).

**Specification**

| Aspect | Spec |
|---|---|
| Structure | Leading `✕` + "未通过：<axis>" + "—— 差 <value> <unit>" |
| **Unit formatting** | `damage` prints the integer ("差 27"); `ms` converts to seconds, one decimal ("差 2.4 s"); `milli‰/s` converts to ‰/s, one decimal ("差 12.9 ‰/s"); `INFINITY` prints "打不死" and **never `Infinity`** |
| **Multi-axis** | With `axes.length > 1`, **name the axes and print no number** — the primary and secondary axes can carry different units, and printing one axis's number beside another axis's name is a lie |
| **`fromLastAbsence`** | When true, read "上次停在：…", **not "未通过"** — this absence ran zero checks, so "failed" would be false |
| Empty | `failedAxes == null` → **the whole line is absent, no placeholder** |
| Visual distinctiveness | Fail red + the `✕` icon; **not the largest text** — distinctiveness comes from colour and icon, not size |
| Position | Information priority 5 — **most important, not most prominent** |

**Accessibility**: `✕` is decorative with `aria-label="未通过"`; the semantics
live in the text; still differentiable in greyscale by icon geometry.

#### `light-pool-sequence`

**Category**: Feedback · **Used In**: return-summary screen 2 · **Status**: Draft

**Description**: N light pools lit in order — art bible state 5's sole carrying
element, and the only screen in the game allowed to accumulate light.

**Specification**

| Aspect | Spec |
|---|---|
| Per pool | 450 ms; total `min(n × 450, 6000)`; at n = 30 each pool is 200 ms |
| Lighting | **Luminance and area increase together**, not a fade; **a step, not a curve** (no ease-in-out) |
| Order | Array order (oldest → newest), **non-overlapping** |
| Accelerate | One tap → remaining time halves, **every pool still visible**; a second tap → all light in one frame **in order** |
| **Forbidden** | **Skipping.** Accelerable ≠ skippable — skipping deletes state 5's only carrying element |
| Reduced motion | **The sequence is kept**; the luminance ramp is removed for a 120 ms hard cut |
| Interruption | On error, lit pools stay lit, the rest stay dark, leave after 120 ms |

**Accessibility**: `role="status"` + `aria-live="polite"`, announcing "第 N 个，共 M 个"
per pool; **never announce pool contents** (no item names).

#### `progress-count`

**Category**: Feedback · **Used In**: return-summary screen 2 · **Status**: Draft

**Description**: A visible "7 / 13" readout while the sequence runs. A count, not
a progress bar — the same reason 21 forbids using `roomsDone` as a progress bar.

**Specification**

| Aspect | Spec |
|---|---|
| Position | Screen 2, upper right, away from the pools |
| Form | Two integers and a slash, monospaced |
| Relationship to the announcement | The visible count and the `aria-live` announcement **must agree** — they are two renderings of one number |

**Accessibility**: the visible count is `aria-hidden` where the live region
already announces the same value, so a screen-reader user does not hear it twice.

---

### Navigation Patterns

#### `focus-ring`

**Category**: Navigation · **Used In**: every panel · **Status**: Draft

**Description**: The keyboard focus indicator. Its defining rule is that its
colour is **derived from the surface it sits on**, not fixed.

**Specification**

| Aspect | Spec |
|---|---|
| Width | 2 px |
| **Colour derived from background** | Slate panel `#141821` → bone white `#EDE6D6` (**14.29:1**); amber primary button `#FFA23A` → void `#141821` (**8.86:1**) |
| Rule | Whatever the surface, the ring is **≥ 3:1 against it** (WCAG 1.4.11 non-text contrast) |
| When it appears | Keyboard focus only (`:focus-visible`); a mouse click does not draw it |
| Motion | None — the ring appears directly; no fade |
| **Forbidden** | One fixed colour for every surface: bone white on amber is **1.61:1**, which is why this pattern exists |

**Accessibility**: this is the landing point for a defect found on 2026-12-14
— the fixed bone-white ring is only **1.61:1** on the amber button, below WCAG
1.4.11's 3:1. The fix is the background-derived ring specified above.

**When to Use**: every focusable element.
**When NOT to Use**: none — every focusable element needs one.

#### `focus-trap`

**Category**: Navigation · **Used In**: return-summary, both screens · **Status**: Draft

**Description**: While a modal panel is up, the keyboard belongs to it and the
world layer receives nothing.

**Specification**

| Aspect | Spec |
|---|---|
| When it engages | When a modal panel appears (screens 1 and 2) |
| What it captures | **All world-layer keydown is suspended** via the `uiCapture` flag — movement, pause and mute included |
| Where focus goes | Into the panel on open (the first focusable element; when there is only one, that one) |
| Can focus escape | **No.** Tab / Shift+Tab cycle within the panel |
| On close | Focus returns to the element that opened it; if that no longer exists (a world-layer button), it returns to `document.body` |
| **Forbidden** | Focus entering the Phaser canvas — `docs/engine-reference/web/` does not cover this behaviour, so it **must be measured at implementation** (already recorded as NOT SOURCEABLE in the accessibility file) |

**Accessibility**: `role="dialog"` + `aria-modal="true"` + `aria-labelledby`
pointing at the heading. The ring follows `focus-ring`.

**When to Use**: any blocking overlay.
**When NOT to Use**: a non-blocking toast or a passive readout — those must not
capture the keyboard.

#### `escape-hierarchy`

**Category**: Navigation · **Used In**: return-summary · **Status**: Draft

**Description**: What Esc does at each layer — **and where it deliberately does
nothing**. This is the library's most contested pattern, because it explicitly
overrides the "Esc always works" convention.

**Specification**

| Layer | Esc behaviour |
|---|---|
| Screen 1 (summary) | Close the summary. **If the chest queue is non-empty, go to screen 2** (21 R7, user ruling 2026-12-14). **This is the opposite of `design/ux/return-summary.md:137`** — the GDD wins; that line is an open finding against the UX spec (review B1) |
| Screen 2 (sequence) | **No effect.** The sequence is state 5's only carrying element; closing it deletes information |
| Future panels (25) | Default: Esc closes the current panel. **Every new panel must declare its behaviour explicitly** — it may not inherit silently |
| No panel open | Esc pauses the game (the current `src/main.ts` behaviour) |

**Why screen 2's Esc does nothing**: this is a ruling, not an oversight. The cost
is that a player used to "Esc escapes everything" may think the keyboard has
broken. `return-summary.md` OQ2 records the alternative (Esc → full speed) and
why it was not taken: it would turn Esc from cancel into accelerate, which is
worse.

**Accessibility**: a `role="dialog"` modal **may** ignore Esc as long as it has an
interactive exit (21 R7's "every reachable state has at least one interactive
exit"). Screen 2's exits are *run to completion* and *tap to accelerate*.

**When to Use**: any layered UI needs a written answer per layer, even where the
answer is "nothing".
**When NOT to Use**: never leave a layer's Esc behaviour unstated — silence
reads as the convention, and the convention is wrong here.

---

### Proposed Input Patterns (owned by screens not yet designed)

> Each entry below records **scope and the constraints already committed** by a
> GDD. It deliberately does **not**
> give a full state table or animation values — those belong to the screen spec
> that adopts the pattern. Writing them here would be designing system 25 from
> the wrong document.

#### `stepper-plus`

**Category**: Input · **Used In**: 25 (system 12) · **Status**: Proposed

Explicit `+` control, one point per activation, used for attribute allocation.

- **Committed constraints**: greys out at the cap so a player is never charged
  for nothing; `unspentPoints` always visible; `POINT_VALUE` shown on screen
  ("每点 +2") so the player can estimate a point's effect; a single **Reset**
  returns all points at once (never per-point undo); **no respec confirmation
  dialog** (respec is free and unlimited — a dialog would imply a cost that does
  not exist); **no "recommended allocation"** (anti-pillar: no auto-allocation).
- **Accessibility**: `aria-label` names the attribute and current value; at the
  cap use `aria-disabled`, not removal — a screen-reader user must know the
  control still exists.

#### `stance-selector`

**Category**: Input · **Used In**: 25 (system 14) · **Status**: Proposed

A three-way, mutually exclusive stance choice.

- **Committed constraints**: exactly three, **always one selected** (no "none"
  option); state "only one applies at a time"; each stance labels the leg it
  feeds (护主→survival, 强攻→output, 扰敌→heal); switching shows up in ordinary
  combat immediately; **no "recommended stance"**; **no automatic switch before a
  boss**; **not presented as a stackable bonus list**.
- **Accessibility**: `role="radiogroup"` with three `role="radio"` children;
  arrow keys move the selection; the selected state is announced.

#### `volume-slider`

**Category**: Input · **Used In**: 25 settings (system 30) · **Status**: Proposed

Independent continuous volume per bus. **Two buses in MVP** — music and SFX.
Voice is N/A (no voiced content).

- **Committed constraints**: each bus independent; **at 0, scheduling must
  actually stop** — the current `tone()` only ramps gain and keeps oscillators
  running (`src/main.ts`).
- **Accessibility**: native `<input type="range">`; arrow-key stepping; the
  value announced as a percentage.

#### `mute-toggle`

**Category**: Input · **Used In**: 25 / world layer · **Status**: Proposed

Binary mute with a **visible, persistent** state.

- **Why it exists**: today `M` toggles `muted` with no visible feedback anywhere
  (`src/main.ts:70`), recorded as a defect in the accessibility file.
- **Committed constraints**: the mute state is visible and persistent; the `M`
  key and the button stay in sync.
- **Accessibility**: `aria-pressed`; the state survives an audio restart.

---

### Proposed Data Display Patterns

#### `capacity-readout`

**Category**: Data Display · **Used In**: 25 (system 19) · **Status**: Proposed

"N / 60" plus a **persistent** full-bag marker.

- **Committed constraints**: `capacity` is **read from the state slice**, never
  hard-coded; the full-bag marker is a **continuous state**, not a one-off
  toast; the UI **must not compute essence itself** — it reads `value`.
- **Accessibility**: the count is announced as a whole ("差 3 件满包" rather than
  a bare "23 / 60" when it is close).

#### `comparison-column`

**Category**: Data Display · **Used In**: 25, **desktop only** · **Status**: Proposed

Two items side by side, the same affix on the same y axis, the delta
right-aligned in monospace.

- **Committed constraints**: **desktop only** — art bible §7.3 conflict 2 ruled
  that phone gets "a glance", not comparison; affixes on the same y axis is "the
  feel of judging" and is the reason the pattern exists; **no automatic
  better/worse badge**, no auto-equip, no default sort by inferred quality;
  showing the facts beside each other is allowed, ranking for the player is not.
- **Accessibility**: DOM order = visual order; the pattern is **the densest
  read in the project** and carries the highest cognitive load — a future screen
  spec must address it. **This is the one Proposed pattern where the full state
  table will be large**; do not attempt it until 25's spec exists.

---

### Proposed Feedback Patterns

#### `leg-readout`

**Category**: Feedback · **Used In**: 17's diagnosis screen (via 25) · **Status**: Proposed

Per-leg "actual / threshold", `✕`/`✓` **leading**, **failed group first**.

- **Committed constraints**: failed and passing legs are grouped (failed first),
  passing legs are not hidden; both `actual` and `threshold` are shown, not only
  the difference; the unit is displayed and the three legs carry different units
  (`damage` / `ms` / `milli‰/s` — formatting rules in `diagnosis-line`);
  `INFINITY` prints "打不死"; leg labels are Chinese, never the enum token.
- **Accessibility**: `✕`'s semantics are in the text, not the glyph; a `<dl>` or
  list is appropriate.

#### `failure-message`

**Category**: Feedback · **Used In**: boot-failure screen (system 20, undesigned) · **Status**: Proposed

Four failure kinds, one sentence each, **none shared**.

- **Committed constraints** (system 20's UI Requirements): the four kinds are
  `quota-exceeded`, `storage-unavailable`, `salvaged`, `ok:false`; the export
  button **appears on every failure path and before the text**; a retry button
  appears **only on `ok:false`** (offering retry on `quota-exceeded` misleads —
  freeing space is the player's job); **auto-dismiss is forbidden**.
- **Accessibility**: `role="alert"` or `aria-live="assertive"`.
- **⚠ Missing prerequisite**: **the boot-failure screen has no UX spec.** This
  pattern carries only 20's message semantics and button order — screen-level
  layout, focus and screen-reader semantics are undefined. System 20's AC38
  stays **NOT ASSESSED** until `/ux-design boot-failure` runs. The pattern is
  carried here so that work has a home, not because it is complete.

#### `unsaved-marker`

**Category**: Feedback · **Used In**: 25 (system 12, E7) · **Status**: Proposed

A persistent marker that a change is staged but not submitted.

- **Committed constraints**: `submittedBuild` is a **snapshot, not a live
  view**; without the marker the player will believe a change took effect; the
  unsaved state **must be conspicuous** — "changed without submitting is the
  same as not changed" (system 12, E7).
- **Accessibility**: a continuous state, not a one-off toast.

---

## Animation Standards

> The template's 16-row timing table is written for a console game — 250 ms
> screen slides, modal expansions, toasts sliding in. **This project has no
> screen stack, no toast and no expansion animation.** Only rows with a real
> object are kept, and where the template's value **conflicts with art bible
> §3.4/§7.1 that is stated rather than quietly overwritten**.

| Animation type | Duration | Easing | Source / note |
|---|---|---|---|
| **Panel appears** (screen 1 fade-in, opening a panel) | **120–160 ms, one-shot** | linear | art bible §7.1 "discrete, not continuous". **Not the template's 200 ms modal expand** — this game has no expand animation |
| **Panel disappears** | **120 ms** | linear | Same |
| **Screen 1 → screen 2** | 120 ms fade out + the pool area rising (**luminance layering, no translation**) | linear | 21 R8 |
| **Button hover enter / exit** | 120 ms | linear | art bible §3.4: the UI layer has no easing curves |
| **Button press** | **No transition** | — | Luminance drops one step directly. **The template's "press scale down 60 ms" is a forbidden value here** — the UI never scales |
| **Focus ring appears** | **No transition** | — | It appears directly |
| **Pool lighting** | 450 ms (or the compressed value) | **A step, never a curve** | Luminance and area increase together; **ease-in-out is forbidden** |
| **Progress count update** | In step with the pool | — | The number is replaced, never rolled |
| **Value change** | **No animation** | — | **Rolling counts are forbidden** (0→12 turns a final state into a process) |
| **Accelerate marker appears** | 120 ms fade-in | linear | **Persistent, never breathes** — the UI layer adds no second looping animation |

**Reduced-motion override** — this project's answer differs from the template's
"replace everything with a fade":

- Screen 1: **unchanged** (already zero continuous motion).
- Screen 2: **the sequence is kept**; the luminance ramp is removed for a
  **120 ms hard cut**. **What is subtracted is the transition, not the sequence**
  — the order is semantic, and cancelling it deletes the information.
- Future panels (25): follow the template — slides and scales become fades,
  looping animations become static equivalents.

---

## Sound Standards

> The template's 25-row sound table assumes "every interaction has a sound".
> **MVP has exactly one sound** (a 440 Hz cue on starting the game), and the
> audio system (30) is undesigned. So this section writes **rules, not an asset
> list** — the list belongs to `audio-director` when 30 is designed.

| Interaction event | Sound category | Rule |
|---|---|---|
| Starting the game | Already exists (440 Hz cue) | No change required; **carries no gameplay information** |
| Primary action confirm | — | **Undecided, owned by 30.** If added: it may not mask text (art bible §2.3 state 4) |
| Chest sequence | **One sustained tone rising with accumulated light** | **21 forbids per-chest sounds** (30 chests = 30 sounds = noise). Owned by `audio-director` |
| Boss failed axis | **One state cue** (the fourth backup channel) | art bible §4.6 requires it; 17 already registers "this site needs one non-visual receipt" |
| Panel appear / disappear | — | Undecided, owned by 30 |
| Mute toggle | — | Undecided, owned by 30; **`mute-toggle`'s visible state takes priority over any sound** |

### The three rules (they matter more than the list)

1. **Sound is never the only information channel.** Any sound carrying gameplay
   information must have a visual equivalent (accessibility file, Standard tier;
   art bible §4.6's fourth-backup requirement).
2. **It may not mask text** (art bible §2.3 state 4).
3. **One receipt beats a string of noises** — sequence events use a sustained
   tone, not one sound per item.

---

## Gaps & Patterns Needed

### Gaps that block another document

| Gap | Blocks | Owner | Exit condition |
|---|---|---|---|
| **System 25 has no UX spec** | 9 of the 9 `Proposed` patterns; 6 blocked test rows in the accessibility file | ux-designer | `/ux-design` on 25's panels |
| **Boot-failure screen has no UX spec** | `failure-message`'s screen-level layout, focus and screen-reader semantics; system 20's AC38 | ux-designer | `/ux-design boot-failure` |
| **`return-summary.md` states the old close path** | `escape-hierarchy` and the UX spec disagree on Esc at screen 1 (`return-summary.md:137`) | ux-designer | Re-run `/ux-review design/ux/return-summary.md` after the spec is corrected (review finding B1) |
| **`return-summary.md` cites `ledger-label` / `ledger-value`** | Two names for what this library carries as one pattern, `ledger-row` | ux-designer | Change the UX spec's Component Inventory to cite `ledger-row` once |
| **No pattern is `Stable`** | Nothing can be validated until a panel ships | ui-programmer | First panel implemented in system 25 |

### Patterns that exist in a GDD but not yet as a pattern

These are named in a GDD's UI Requirements with real constraints, but the
screen that uses them is undesigned. **They are not in the catalog yet** because
a pattern needs a use site, not only a requirement. Listed so the requirement has
a tracking point:

| Named in | What the GDD requires | Likely pattern |
|---|---|---|
| 13 essence-and-dismantle | Dismantle / tier-up / targeting UI; preview derived result before spending | `dismantle-action` (not named yet) |
| 13 essence-and-dismantle | "tier-up does not raise PEN" must be stated in the UI | a note/annotation variant, not a new pattern |
| 9 loot-and-auto-pickup | Filter panel; band always visible; "legendary filter on band 0 never drops" warning | `filter-panel` (not named yet) |
| 11 chest-system | "Open all" action; chest tier predictable before opening | extends `primary-action`? **No** — "open all" is a second action, so it needs its own pattern |
| 8 equipment-and-statblock | "Last submitted: N hours ago"; three distinguishable states | extends `status-sentence` or `ledger-row` |

### Template patterns deliberately not carried

See the "Deliberately not carried" table in the Pattern Catalog. That table is
the record; this section does not repeat it.

---

## Open Questions

| Question | Owner | Deadline | Resolution |
|---|---|---|---|
| **Is `progress-count` a separate pattern or a variant of `light-pool-sequence`?** It is carried separately today because the visible readout and the `aria-live` announcement are two renderings with one source — but that may be over-splitting | ux-designer | When 25 adopts it | Unresolved |
| **Does "open all" (system 11) extend `primary-action`?** It is a second action on the same screen, which `primary-action` forbids. Either the chest screen needs a two-action variant, or "open all" is folded into the single button | ux-designer | Before 11's UI is built | Unresolved |
| **Where does the diagnosis screen (17) live — 21's screen or a separate screen?** `leg-readout` is `Proposed` against "17's diagnosis screen (via 25)", but 21's screen 1 shows a single `diagnosis-line`. The full per-leg readout may be a second screen | ux-designer | Before 25 | Unresolved |
| **Can `gaps` be reduced before 25 starts?** Nine `Proposed` patterns are waiting on one undesigned system. Is a short 25 design pass cheaper than nine unknowns? | producer | Before Stage B | Unresolved |
| **`focus-trap` over a Phaser canvas is NOT SOURCEABLE** — the engine reference does not cover focus interaction between a canvas and a DOM overlay | ui-programmer | At 25's implementation | Unresolved |
| **Does the library need an English companion?** The project's standing rule is bilingual prose; this file is Chinese-only (as `accessibility-requirements.md` was, before its 2026-12-21 deletion) | ux-designer | Before Pre-Production gate | Unresolved |
