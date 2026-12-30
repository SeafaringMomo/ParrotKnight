# Vue Panels

> **Status**: In Design
> **Author**: user + Claude Code (design-system)
> **Last Updated**: 2026-12-24
> **Last Verified**: 2026-12-24
> **Design Review 2026-12-24**: **MAJOR REVISION NEEDED** (`full`, 7 specialists + creative-director). This revision addresses all 18 blocking items: the R2 interface table rebuilt against real exports (five calls it asserted did not exist), the phone boundary resolved to one rule, the missing pre-first-boss submission path added, F1/F2/F3 rewritten with correct units, the accessibility criteria added, and the art-bible contradictions removed. Re-review required before this is marked Approved.
> **Implements Pillar**: Pillar 4「你的配装是答案，每个选择都有代价」 — the panels are where the judging happens; Pillar 6「练不到答案」 — no panel may imply waiting buys progress

## Summary

**25 hosts every panel in the game**: a Vue 3 DOM overlay above the Phaser canvas,
carrying seven panels — bag, equipment, attributes, stance, essence, loot filter,
settings — and the single snapshot channel between them and the rules.

**It does four things:**

1. **Publish snapshots.** A throttled publisher (`shallowRef`) hands the component
   tree the new `SliceMap` a pure function returned. **A panel never reads
   `GameState` directly** — it reads a snapshot. This is the system's whole
   architecture, and the enforcement point for "the UI does not own game state".
2. **Collect intent.** A click becomes a call into an upstream pure function
   **that exists**. **The UI writes no slice.**
3. **Hold the prohibitions.** Every GDD this system serves carries a "forbidden
   UI behaviour" list — no scoring, no recommendations, no better/worse badges,
   no showing the reward for waiting. **25 is the only place those are enforced.**
4. **Build two layouts.** Desktop is the full judgement surface. **Phone is an
   inbox**: every panel is *readable*, and the **only write action is submit**
   (art bible §7.3 conflict 2).

**It explicitly does not:** compute any game value (all upstream), own the return
summary screen (21), own the diagnosis screen — **which nobody currently owns,
see OQ4** — own the boot-failure message (20), or do any networking.

> **Quick reference** — Layer: `Presentation` · Priority: `Stage B` · Key deps: `equipment-and-statblock, run-progression-stall-and-band-gate, return-summary-panel`

## Overview

**25 is the layer between the canvas and the rules, and the only place the player
can act.**

The game's body is automatic: the road walks itself, combat resolves itself,
chests open themselves. The one thing the player does is **judge** — and judging
needs somewhere to look, to change, and to submit. This system is that place. It
produces no rule; it lays out what the rules produced and carries the player's
intent back.

**Architecturally it is one line: snapshots in, intent out.**

```
upstream pure functions (8/9/11/12/13/14/17/19/21)
        │  return a new SliceMap
        ▼
  throttled publisher (shallowRef)
        │  publish(snapshot)
        ▼
  Vue panel components (seven)
        │  player clicks
        ▼
  intent → upstream pure function → new SliceMap → back to the top
```

**A panel does not hold game state.** It holds a reference to a snapshot. That is
not a code-style preference, it is a **rule**: if any panel could write `bag` or
`equipped` directly, online and offline would start to diverge, and that is the
exact bug system 18 spends a whole GDD preventing.

**It is two layouts, not two systems.** Desktop is the full judgement surface
(comparison column, previews, every control). Phone is **the desktop game's
pocket inbox**: every panel readable, **one action writable — submit**. That is
not a "smaller version"; it is a demotion the art bible ruled on explicitly, and
it records the cost: on phone, "equipping" drops from *judging* to *confirming*.

**Why it cannot be absent:** without a place to submit, Pillar 4 ("your build is
the answer") has no answer. System 15's boss check reads `submittedBuild`, and
`submittedBuild` is written only through this system's submit path.

## Player Fantasy

### The centre: reading the answer out yourself

**The moment.** The player lost the floor-5 boss and is back at the panel. In the
comparison column two chest pieces sit side by side, and the same affix —
"armour penetration" — lands on the same y axis. The left has 40 more of it; the
right has only 12 more but adds a "resilience" line. **There is no badge, no
score, no arrow** — just two numbers and one axis. The player works out the
answer themselves.

> **Pillar 4**: 「你的配装是答案，每个选择都有代价。」 — your build is the answer,
> and every choice has a cost.

**What this moment demands of the design.** The comparison column must **show
facts only**. Any automatic "better / worse" marker steals the moment from "I
read it out" and replaces it with "the system told me". That is exactly art bible
state 6's instrument character: **flat, precise, quiet, readable, dense** —
energy 1/10, and the only state in the whole game with **no warm colour at all**.

**The comparison column uses no semantic colour whatsoever.** Not red, not green,
not amber. Rows are bone white on slate; the only differentiation is the y axis
and the right-aligned monospace delta. (Fail-red and pass-green belong to the
**diagnosis screen**, which 25 renders but does not own — see Visual/Audio.)

**Desktop**: density is part of this moment — two items and three affixes in view
at once, read in one pass.
**Phone**: density does not apply, and **the column does not exist**. Phone is
the inbox; the player **confirms** a judgement already made on desktop.

### The guard underneath: order without clutter

**The moment.** The bag is full — 60 items — and the filter is set to "epic and
above". The panel says "47 filtered out". The player opens the filter, nudges the
band, and next absence the bag comes back clean.

> **Pillar 6**: 「练不到答案。」 — practice cannot buy the answer.

**What this moment demands.** The filter must **always show the current band**,
and must warn that **band 0 + a legendary filter = never drops anything**. This
serves Pillar 6's "waiting must not pay" by making the player's own settings
legible — but it is a **guard, not the fantasy**. It is written second, and it
must never grow into a management game: the moment the panel offers advice about
what to keep, it has become the second judgement system the anti-pillar forbids
("the party can fight for itself, it cannot decide for itself").

**The panel may state facts, never advice.** "47 filtered out" is a fact. "This
floor: 12% epic or better" is a fact **system 9 already offers as an optional
read** (`loot-and-auto-pickup.md:719`) — 25 renders it if 9 publishes it, and
never derives it. "You should narrow the band" is advice and is forbidden.

### What is deliberately not the fantasy

**"Handing in the exam."** The submit moment belongs to system 15's boss check —
25 only carries the press of the button, not the grading that follows. Writing
the fantasy there would promise a payoff this system cannot deliver.

## Detailed Design

### Core Rules

**R1 — A panel does not hold game state; it holds a snapshot reference.**

```ts
publish(snapshot: SliceMap): void   // throttled, at most once per MIN_PUBLISH_MS
```

Components read from `snapshot`, **never from `GameState`**. A component that
imports the state module is a bug.

**A publish passes each slice through by reference.** A slice the upstream did not
change must arrive with the **same object identity** it had last time. `shallowRef`
tracks its value with `===` only, so rebuilding the `SliceMap` (a spread or a
clone) on every tick re-renders all seven panels on every publish — F1 would
throttle the *count* of re-renders while leaving the per-publish cost at maximum,
and the 60-item stutter F1 exists to prevent still happens. **A rebuilt-but-
deep-equal slice is a bug, not an optimisation.**

> `markRaw` is **not** needed on the snapshot: `shallowRef` never converts its
> value into a reactive proxy. Reserve `markRaw` for Phaser instances held in
> component state. In dev, `Object.freeze` the map to catch accidental mutation.

**R1b — The snapshot assembler: one function, named here, owned by nobody (N-8).**

```ts
// src/game/snapshot.ts — outside src/game/save/ and outside any system's slice
snapshot(state: SliceMap, prev: SliceMap | null): SliceMap
```

`snapshot` builds the map a panel reads, and **preserves identity**: a slice whose
value is `===` to the same key in `prev` is passed through as the *same object*;
only a slice that changed gets a new reference. That is the only way R1's
identity rule can hold — a `{...slices}` spread violates it by construction.

| Field | Value |
|---|---|
| **Where it lives** | a module at the presentation seam (`src/game/snapshot.ts`), **not** a save slice and **not** inside a game system |
| **Who owns it** | **nobody as a system** — it is a seam function, like the boot order in system 20's R13; it belongs to the composition root (`src/main.ts`) |
| **Why not a system** | it owns no state and encodes no rule; giving it a slice or a GDD would make it a 26th rules system for a 12-line function |
| **Why it must be named** | without it, eight call sites would each invent their own spread, and every one of them breaks R1 silently |

> **N-8: no GDD named this before.** R1 requires per-slice identity, and system 20 owns `SliceMap` only as a *type* (system 1's); system 18 returns `state'`, not a snapshot. So the single most load-bearing rule in this system — reference identity — had **no implementation site**. It is written down here so the first story has somewhere to put it, and so a reviewer can check the `===` rule against a named function rather than against prose.

> **C-2's `compose` is its natural neighbour.** `compose` folds one slice (`equip`) into its final form; `snapshot` decides which slices changed. They should live at the same seam and be tested together (`tests/unit/` — both are pure functions over plain data).

**R2 — Intent goes through pure functions that exist; the UI writes no slice.**

Every row below names a function **verified against its owner's GDD or the
entity registry**. Where no exported function exists, the row is marked
〔BLOCKED〕 and the requirement is carried in "What 25 requires of its upstreams".
**A 〔BLOCKED〕 action renders disabled with a visible reason — never a silent
no-op, never a fallback that loops another function.**

| Player action | Function (as exported today) | Owner | State |
|---|---|---|---|
| Equip / unequip | `equip(state, slot, item)` / `unequip(state, slot)` | 8 | ✅ |
| Submit build | `submit(state, now)` | 8 | ✅ |
| Attribute `+` | `spendPoint(state, attr)` | 12 | ✅ |
| Reset | `respec(state)` — one call returns every point | 12 | ✅ **pinned** (`attribute-points-and-respec.md:109`) |
| Change stance | — | 14 | ❌ **〔BLOCKED〕** 14 owns `stance` and exports no setter |
| Dismantle one item | — | 13 value / 19 removal | ❌ **〔BLOCKED〕** neither exports a `dismantle`; 13 has `forgeUpgrade`/`forgeSpec` only |
| Tier up | `forgeUpgrade(item)` | 13 | ✅ |
| Directed affix purchase | `forgeSpec(item, alloc)` | 13 | ✅ |
| Discard one item | — | 19 | ❌ **〔BLOCKED〕** 19 exports no remover and is sole writer of `bag` |
| Change filter | — | 19 (slice) / 9 (rules) | ❌ **〔BLOCKED〕** 9 is stateless; `filterPresets` lives in 19's `bag` slice |
| Volume / mute | `setVolume(bus, v)` / `setMuted(b)` | 30 | ❌ **undesigned** |

> **This table is the system's whole external contract, so it is the first thing
> to get wrong.** An earlier draft of this GDD asserted ten calls as settled.
> Five of them did not exist anywhere in the codebase, three signatures were
> wrong (`spendPoint(attr,+1)`, `equip()`, `submit()`), and the one item it
> marked 〔BLOCKED〕 — `respec` — was the one that was actually pinned. Rebuild
> this table from the registry, never from memory.

**R3 — Seven panels; bag and equipment may sit side by side.**
`bag`, `equipment`, `attributes`, `stance`, `essence`, `filter`, `settings`.
**`bag` + `equipment` may be open together** — judging needs the candidates and
the three equipped pieces in view at once.
Every other panel is exclusive: opening one closes the side-by-side pair.

**R4 — Panel open/close is in-memory state and is never saved.**
It does not write the `session` slice. **Reason**: it is not a decision a player
needs to keep across sessions, and adding a field to `session` costs a migration
chain for no gain.

**R5 — Two layouts, chosen by viewport width.**
`>= BREAKPOINT_PX` → desktop (side-by-side allowed, comparison column present).
`< BREAKPOINT_PX` → phone (single panel, **no comparison column**).

**R6 — A panel computes no value; it only formats.**
Names, units, alignment and splitting are the panel's job; **every value is read
from the snapshot**. Accumulating essence, re-deriving stats or inferring rarity
inside a panel is forbidden.

> **One narrow exception — the forge preview.** System 13 requires the essence
> panel to preview a directed purchase before spending
> (`essence-and-dismantle.md:496–501`). The preview is produced by a **named pure
> upstream function**, not by the panel. See OQ9; until it exists the preview
> renders disabled. Carrying a derived formula *inline* is still forbidden.

**R7 — The prohibitions are enforced here, panel by panel against their source GDD.**

| Prohibition | Source | Tested by |
|---|---|---|
| No gear score, no "better / worse" badge, no auto-equip | 8, 9 | AC-19 |
| No "recommended allocation"; no respec confirmation dialog | 12 | AC-20, AC-21 |
| The unsaved state must be conspicuous | 12 | AC-28 |
| No "recommended stance"; no auto-switch before a boss | 14 | AC-22 |
| No "which to dismantle"; no showing the reward for waiting | 13 | AC-24 |
| No accumulator progress; no "wait N hours for 120" | 13 | AC-24 |
| "Tier-up does not raise armour penetration" must be stated | 13 | AC-23 |
| The filter must always show the current band, plus the "band 0 + legendary = never drops" warning | 9 | AC-25 |
| No advice about what to keep (facts only) | 9 | AC-25 |
| Failure messages never auto-dismiss; no "saved" notices | 20 | AC-26 |
| No prediction of the submit outcome — no "stronger now", no "this should pass", no win rate | Pillar 5 | AC-27 |

> **System 11's two prohibitions are NOT in this table.** "Do not show a loss
> after 30" and "do not sort chest opening by rarity" belong to whoever drives
> chest opening — system 21 since the 2026-12-10 ruling (21 R5). 25 has no chest
> panel and cannot enforce them; an earlier draft listed them here, which
> overclaimed this system's scope.

**R8 — On phone every panel is readable; the only write action is submit.**

All seven panels open and render on phone. **Exactly one write action is
available: `submit`.** Equip, unequip, allocate, respec, stance, dismantle,
tier-up, directed purchase, discard and filter changes are all **unavailable** on
phone — their controls are absent, not merely disabled.

**Reason is structural, not stylistic.** Art bible §7.3 conflict 2: without the
comparison column there is nothing to judge against, so any change made there is
a blind change. Every judging action needs a surface phone does not have. Submit
is the one action that *records* a decision rather than *making* one.

> **This is the art bible's ruling, adopted whole.** Conflict 2 lists four
> allowed flows (read the return summary, open chests, read the diagnosis, submit
> a build already decided on desktop). An earlier draft narrowed equipment to
> read-only while leaving attributes, stance, essence and filter editable — a
> *wider* boundary than the ruling, justified nowhere. It is withdrawn: the same
> structural argument that made equipment read-only applies to every panel.

**R9 — The first submit is prompted before the first boss.**

`submittedBuild === null` is a real state meaning "never submitted" — not an
all-zero build. System 8's E3 requires 25 to prompt a submit before the first
boss: every new save takes that path, and hitting `no-submitted-build` without
knowing why "isn't judgement, it's a riddle" (`equipment-and-statblock.md:367`).

**Trigger**: `submittedBuild === null` **and** the party is on a boss floor
(`isBossFloor(progression.floor)`, system 16's predicate).

**Form**: a **quiet persistent bar** above the world layer — one line of text and
one action. Not a modal, no auto-dismiss, no motion beyond its 120–160 ms
appearance, no outcome prediction (R7). It disappears only when `submittedBuild`
becomes non-null. On phone it is the primary path to the one permitted action.

> **Why a bar and not a modal.** Pillar 2 says the road walks itself; a modal
> would require the player to be present at a moment the game chose. A bar states
> a fact in the world layer without stopping it, which is the same shape as the
> full-bag marker (19) and the mute state (30).

**R10 — Panel key handling precedes world shortcuts.**

While any panel or prompt is open, the panel receives keyboard input first, and
the world layer does not. This is the `uiCapture` flag system 21 ruled —
`interaction-patterns.md` `focus-trap`.

**`Esc` closes the current panel** (per-panel behaviour, declared explicitly,
never inherited silently — `interaction-patterns.md:458`). In `pair`, Esc closes
the **bag** and keeps equipment, matching E1's reasoning.

> **The current key handler must change.** `src/main.ts:22–25` `preventDefault()`s
> Space and every arrow at the window, and `:61`/`:67` map `Escape` to pause.
> Unchanged, a panel's sliders and grid never see Space or the arrows, and Escape
> pauses the game instead of closing the panel. **This is a story, not a note** —
> the routing above is part of 25's first implementation slice.
>
> **Pause stays reachable.** `P` remains a world shortcut; `uiCapture` suspends it
> along with everything else, so 25 must expose the panel-level Esc and must not
> swallow `P`. `accessibility-requirements.md` asserts "pause anywhere" and that
> claim is only true if one of the two survives a modal.

### States and Transitions

| State | Enter | Leave |
|---|---|---|
| **world** (no panel, no prompt) | every panel closed | open any panel |
| **prompt** (pre-submit bar) | R9 trigger fires | submit succeeds, or the party leaves the boss floor |
| **pair** (bag + equipment) | both open | close either → the other stays `single`; open a third → close both and open it in one commit |
| **single** (exactly one panel, **any** panel) | open one panel that is not the bag/equipment pair | close → world |
| **phone-single** (one panel on phone) | open any panel on phone | close → world |

**Invariants:**
- At most one side-by-side group at a time; **`pair` is unreachable on phone**.
- **`single` means exactly one panel of any kind** — bag alone and equipment alone
  are both `single`. (An earlier draft defined `single` as "a panel that is not
  bag/equipment", which left bag-alone and equipment-alone with **no state**, even
  though E1 creates equipment-alone.)
- Every state has an exit.
- **`pair` → third panel is atomic**: both close and the third opens in one frame,
  with focus landing on the third panel's first control. A sequenced close-then-open
  would flash an empty layout through a world-like frame, because the world keeps
  simulating (E7).
- **While 21's two screens, 17's diagnosis screen or 20's failure screen is up, 25's
  panels are force-closed** and their openers disabled; nothing reopens on dismissal.
  Two `aria-modal` layers at once is undefined nesting.

**Resize across the breakpoint:**

| Direction | Result |
|---|---|
| `pair` → phone | E1: force-close the bag, keep equipment as `phone-single` |
| `single`/`phone-single` → desktop | state stays `single`; the comparison column returns; **submit was already available and stays available** |
| desktop → phone in `single` (not `pair`) | stays `single`; the panel is now read-only except submit |

**The state name does not encode the viewport.** `layout` is computed by F2; the
state records *which* panels are open, never where the breakpoint is.

### Interactions with Other Systems

| System | Direction | Reads | Writes (via pure functions) |
|---|---|---|---|
| 8 equipment-and-statblock | hard upstream | `equipped`, `submittedBuild.block`, `submittedAt` | `equip` / `unequip` / `submit` |
| 9 loot-and-auto-pickup | hard upstream | `filterPresets`, `RARITY_WEIGHTS`, optional per-floor rarity read | none (9 is stateless) |
| 11 chest-system | hard upstream | `queue` (read-only; **21 drives opening**) | none |
| 12 attribute-points-and-respec | hard upstream | `unspentPoints`, `points` | `spendPoint` / `respec` |
| 13 essence-and-dismantle | hard upstream | `essence.value`, item `spec` | `forgeUpgrade` / `forgeSpec` (+ 〔BLOCKED〕 dismantle) |
| 14 companion-and-stances | hard upstream | `stance`, `STANCE_DEFS` | 〔BLOCKED〕 no setter |
| 16 run-progression-stall-and-band-gate | hard upstream | `isBossFloor(floor)`, `maySubmit` | none (feeds R9) |
| 17 failure-diagnosis | soft upstream | the whole `Diagnosis` | none |
| 19 bag-cap | hard upstream | `bag.items`, `bag.capacity` | 〔BLOCKED〕 no remover |
| 20 save-persistence | hard upstream | the four failure messages | none (renders the message) |
| 21 return-summary-panel | hard upstream | 21's `SummaryView` | none |
| 30 audio-state-cues | soft downstream | — | `setVolume` / `setMuted` |

> **`filteredOut` is not a slice field.** It is a **return value** of system 9's
> `onCombatResult` (`loot-and-auto-pickup.md:226–228`) — it cannot be read from a
> snapshot. 25 renders the count only where a caller has passed it through.

> **17 is a soft upstream, and it does not own a screen.** `failure-diagnosis.md:167`
> says "屏是消费者，不是本系统" — the screen is a consumer, not this system. **No
> system currently owns the diagnosis screen's layout** (OQ4). 25 renders the
> `Diagnosis` inside a panel; it does not define that screen.

## Formulas

**This system defines no game value.** Every gameplay number lives upstream.
It defines three UI timing/layout rules, because leaving them undefined lets each
implementer invent a different one.

### F1 — Publish throttling

The publish-throttle formula is defined as:

```
publishNow = (now − lastPublishAt) ≥ MIN_PUBLISH_MS
```

The publisher runs **once per rendered frame** (a single rAF callback, or the sim
tick the render loop already drains) and publishes only when the latch above is
open. It then sets `lastPublishAt = now`.

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `now` | int | — | monotonic clock | ms, the frame being published |
| `lastPublishAt` | int | — | publisher state | ms of the last publish |
| `MIN_PUBLISH_MS` | int | **16** | constant | minimum gap between publishes |

**Output range: ≥ `MIN_PUBLISH_MS`, unbounded above.** When frames are slow the
publisher follows the real frame rate rather than clamping to a rate it cannot
hit (E10). **At most one publish per frame** is a property of the *caller* — one
rAF callback — not of the interval.

> **Why not `max(frameMs, MIN_PUBLISH_MS)`.** That form (an earlier draft) makes
> `frameMs` a **floor**, so no value of `MIN_PUBLISH_MS` can ever publish more
> often than once per frame — the "too low" failure it described was unreachable —
> and when frames drop it *takes* `frameMs`, so it cannot "stay at 60 Hz" either.
> Both tuning notes described the opposite of the formula. A latch has neither
> defect.

**Why it is needed:** 18's simulation runs at 60 Hz while the UI only needs to
follow rendered frames. Without throttling, Vue's reactivity invalidates between
logic frames — with 60 items in a bag panel that is a measurable stutter.

### F2 — Layout breakpoint

The layout-breakpoint formula is defined as:

```
layout = 'desktop'  if viewportWidth >= BREAKPOINT_PX
layout = 'phone'    otherwise
```

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `viewportWidth` | int | 320–3840 | `window.innerWidth` | **CSS px at 100 % zoom**, floored |
| `BREAKPOINT_PX` | int | **800** | constant | phone/desktop divide |

**Output range:** two discrete values. **Boundary:** exactly 800 → desktop.

**Evaluated once, by one mechanism:** a `min-width: 800px` media query (or
`matchMedia`), never a hand-rolled comparison in component code. **`viewportWidth`
is floored** — browser zoom produces fractional CSS px (767.5 at 110 %), and a
truncation rule stated nowhere is a bug waiting for a zoom setting.

**Why 800:** the breakpoint must be **at least** the side-by-side floor plus real
margin (see F3's invariant). At 768 the margin was exactly zero. 800 buys 32 px.

> **✅ Cross-document obligation (X15) — CLOSED 2026-12-29.** System 21's UX spec
> used **768** (`design/ux/return-summary.md:208,341`); it has been moved to
> **800**, matching `BREAKPOINT_PX` (both `.md` and `.en.md`). 25 raising to 800
> required this: otherwise the project would have two breakpoints and a 768–799 px
> window that is "desktop" to the return summary and "phone" to the panels — exactly
> the defect this section exists to prevent. `BREAKPOINT_PX` is one shared constant;
> 21 reads it, never a hardcoded number.

### F3 — Side-by-side column width

The pair-column formula is defined as:

```
panelContentWidth = viewportWidth − (2 × OVERLAY_PAD_PX) − SCROLLBAR_PX
pairColumnWidth   = (panelContentWidth − GUTTER_PX) / 2
```

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `viewportWidth` | int | 320–3840 | `window.innerWidth` | CSS px at 100 % zoom |
| `OVERLAY_PAD_PX` | int | **0** | constant | horizontal padding of the overlay. **Zero is a decision, stated so it can be changed deliberately** |
| `SCROLLBAR_PX` | int | **0** | constant | width consumed by the panel scroll axis; 0 = overlay scrollbars |
| `GUTTER_PX` | int | **24** | constant | gap between the two columns |
| `PAIR_MIN_COLUMN_PX` | int | **372** 〔**UNMEASURED**〕 | constant | lowest workable column width |

**Output range (desktop, 800–3840):** 388–1908 px.

> **The padding budget is zero, and that has to be written down.** An earlier
> draft defined `panelContentWidth` as "usable panel width" but evaluated the
> invariant in viewport px — two different quantities joined by hand. With *any*
> non-zero padding or a classic scrollbar, the column at the breakpoint falls
> below `PAIR_MIN_COLUMN_PX` and `pair` becomes unreachable **exactly where the AC
> said it was reachable**. Zero padding is now a constant, not an accident.

**Feasibility assertion.** `pair` is reachable only when the derived column width
is at least `PAIR_MIN_COLUMN_PX`:

```
pairReachable = (pairColumnWidth >= PAIR_MIN_COLUMN_PX)
```

> **`PAIR_MIN_COLUMN_PX = 372` is UNMEASURED — treat it as a placeholder.**
> Art bible §7.3 conflict 2 ruled the four-field comparison layout *unworkable* at
> 380–430 px. 372 asserts it fits **8 px below that floor**, and the number was
> never computed — no per-field width sum appears anywhere. It is recorded as a
> **blocking measurement debt (OQ7)**, not as a finding. The desktop-vs-phone
> difference (same y axis, right-aligned monospace) is already the art bible's own
> desktop spec, so it buys no extra budget.

## Edge Cases

**E1 — The viewport shrinks below the breakpoint while `pair` is open.**

**Keep equipment, force-close the bag, enter `phone-single`.** Equipment is kept
because it is the entry point to `submittedBuild`, and judging is less
interruptible than browsing. **The bag is not reopened automatically when the
viewport grows back**: the player was just demoted involuntarily, and a panel
reopening itself reads as the UI acting on its own.

**The demotion is stated, not silent.** On phone equipment is read-only (R8), so
the panel shows its read-only reason, and **submit stays enabled** — otherwise the
player is dropped onto the one panel they cannot use with no explanation and no
action.

**E2 — A snapshot publishes while a panel is being scrolled or dragged.**

**Publishing replaces a reference only** and must not remount the scroll
container. Forbidden: binding `v-if` or `:key` to the snapshot on the panel root
or scroll container; calling `scrollTop = 0` or `scrollIntoView` from a watcher;
unstable `v-for` keys (item lists use a stable identity — see OQ10).

> Replacing a ref never touches `scrollTop` by itself; **only a remount resets it**.
> The real rule is therefore "never remount on publish", and the AC asserts node
> identity, not just `scrollTop`.

**E3 — A write path 25 needs is not exported upstream 〔BLOCKED〕.**

**Five actions in R2 have no exported function**: change stance, dismantle,
discard, change filter, and (partially) the forge preview. Until each upstream
exports one, **the control is absent or disabled with a visible reason**. It
**must not** degrade into a loop of another function — one earlier candidate
(`spendPoint(-1)` as a fake respec) would produce N publishes and N save writes
for one click.

**E4 — The snapshot carries a field the panel does not know (an upstream system
added a slice).**

**Ignore unknown fields** — do not crash, do not render. Log one console warning.
A panel is a consumer; upstream evolution must not require every panel to be
upgraded in lockstep.

**E5 — The two compared items are identical.**

**Every delta cell shows `—`**, not `0` and not blank. `0` is an assertion ("no
difference"); `—` says "this row needs no comparison". A player cannot misread
`—` as "zero gain".

**E5b — The two compared items have different affix lists.**

**Rows are the union of both items' affixes**, ordered by the left item's own
order then any left-only rows. An affix present on one side and absent on the
other renders `—` in the missing cell — never `0`, for E5's reason.

**E6 — The bag is full at 60 while equipment is open in `pair`.**

Render normally, but the **full-bag marker stays continuously visible** (system
19's hard requirement) — side-by-side may not hide it. The two panels scroll
independently.

**E7 — Is the game paused while a panel is open?**

**No** — the world keeps walking (Pillar 2). **But world-layer shortcuts are
captured by `uiCapture`** (R10). The player cannot operate the world; it is still
simulating.

> **〔BLOCKED — NOT SOURCEABLE〕** `interaction-patterns.md:726` records that a
> focus trap over a Phaser canvas "is NOT SOURCEABLE — the engine reference does
> not cover focus interaction between a canvas and a DOM overlay" and must be
> **measured at implementation**. 25 reuses 21's flag but is the first system where
> a canvas coexists with it. This is a spike, not an assumption.

**E8 — Phone attempts to open the comparison column.**

**The column does not exist on phone** — it is not "hidden". There is no such
element in that layout, so there is no reachable path to it.

**E9 — Can a panel open when the save failed to load (system 20's four messages)?**

**No.** The boot-failure screen precedes every panel; panels exist only after
`load` succeeds.

**E10 — `frameMs` exceeds 34 ms (the device drops below 30 fps).**

The latch opens as soon as the frame arrives, so publishing **follows the real
frame rate**. This is correct behaviour, not a clamp failure: throttling exists to
avoid publishing more often than the render loop can draw, not to force a rate it
cannot hit.

**E11 — The viewport grows from `phone-single` back to desktop.**

**The state stays `single`** and the comparison column returns. Submit was already
available on phone and stays available. Nothing reopens on its own (E1's rule
applies in both directions).

## Dependencies

### Upstream — hard (the system cannot work without it)

| System | Provides | Status |
|---|---|---|
| 8 equipment-and-statblock | `equipped`, `submittedBuild`, `equip` / `unequip` / `submit` | ⚠ Needs Revision |
| 9 loot-and-auto-pickup | `filterPresets`, `RARITY_WEIGHTS` (stateless) | ⚠ Needs Revision |
| 11 chest-system | `queue` (read) | ⚠ Needs Revision |
| 12 attribute-points-and-respec | `spendPoint`, `respec` | ⚠ Needs Revision |
| 13 essence-and-dismantle | `essence.value`, `forgeUpgrade`, `forgeSpec` | ⚠ Needs Revision |
| 14 companion-and-stances | `stance`, `STANCE_DEFS` | ✅ Designed |
| 16 run-progression-stall-and-band-gate | `isBossFloor(floor)`, `maySubmit` | ⚠ Needs Revision |
| 19 bag-cap | `bag.items`, `bag.capacity` | ⚠ Needs Revision |
| 20 save-persistence | the four failure messages | ⚠ Needs Revision |
| 21 return-summary-panel | `SummaryView` | ⚠ Needs Revision |

> **Nine of ten upstreams are "Needs Revision" in `systems-index.md`.** An earlier
> draft marked six of them "✅ Designed" and three "In Review". 25 builds on
> un-revised documents; its interface contract can move under it until they settle.

### Upstream — soft (enhances, does not block)

| System | Provides | Status |
|---|---|---|
| 17 failure-diagnosis | `Diagnosis` (screen owner: **none** — OQ4) | ⚠ Needs Revision |
| 30 audio-state-cues | the implementation behind `setVolume` / `setMuted` | ❌ **Undesigned** |

### Downstream

| System | Depends on what | Status |
|---|---|---|
| 31 onboarding | panels as the landing points for guidance | ❌ Undesigned |

### What 25 requires of its upstreams

| Upstream | Obligation | State |
|---|---|---|
| **14** | Export a stance setter — `setStance(stance) -> state'` — so a panel can change stance without touching 14's slice | ❌ **Missing** → R2, E3 |
| **13 + 19** | Export a dismantle path (`dismantle(bag, item) -> {bag', essence'}` or a 13 function plus a 19 remover) | ❌ **Missing** → R2, E3 |
| **19** | Export `remove(bag, item) -> bag'`; its own E9 delegates to 25 without providing one, and 19 declares itself sole writer of `bag` | ❌ **Missing** → R2, E3 |
| **19 (slice) + 9 (rules)** | Export a `filterPresets` writer that respects 19's sole-writer rule | ❌ **Missing** → R2, E3 |
| **13** | Export `previewForge(item, alloc) -> StatBlock` (pure) for the essence preview | ❌ **Missing** → R6 exception, OQ9 |
| **13** | Author the "tier-up does not raise armour penetration" copy; 25 renders it verbatim | ✅ Present (13 E6) |
| **9** | Define how the **five** `FilterPreset` fields map to controls — not three | ⚠ 25 must render `minAttr` + `minValue` too |
| **20** | Author the four failure message semantics; 25 does not write them | ✅ Present |
| **16** | Expose `isBossFloor(floor)` to the UI (R9's trigger) | ✅ Present |
| **21** | Move its breakpoint from 768 to `BREAKPOINT_PX` = 800 (X15) | ✅ **Done 2026-12-29** — `design/ux/return-summary.md:208,341` (+ `.en.md:204,332`) now read 800 |

### What 25 promises its upstreams

| Downstream | Promise |
|---|---|
| 8 / 12 / 14 / 13 | **Always writes through pure functions**, never touches a slice directly |
| 20 | Panels **write no save**; open/close state never enters `session` |
| 21 | Does not re-implement the return summary screen, and does not drive chest opening |
| 17 | Does not re-implement the diagnosis screen |
| 19 | Does not write `bag` directly, including on discard |

---

### ⚠ Toolchain risks — handed to `technical-director`, not solved here

**None of these is a UI design question, and each can stop 25 from compiling or
from being verified at all. All verified against the repo on 2026-12-24:**

| # | Risk | Evidence | Impact |
|---|---|---|---|
| **T1** | **TypeScript 7 ships no JavaScript API**, which `vue-tsc` needs | `breaking-changes.md:84–94` recommends a dual install | **Conditional** — `.vue` still compiles (T5) |
| **T2** | **`@vitejs/plugin-vue` is installed but not registered in `vite.config.ts`** | `plugins: mode === 'single' ? [viteSingleFile()] : []` | `yarn dev` cannot serve a `.vue` |
| **T3** | **`tsconfig.json` does not cover `.vue`**, and every build script begins `tsc --noEmit` | `package.json` `build` = `tsc --noEmit && … && vite build` | **`yarn build` fails with TS2307** on the first `.vue` import, before Vite runs |
| **T4** | **No Vue engine reference exists** | `docs/engine-reference/web/VERSION.md` contains **zero** occurrences of "vue"; no `modules/` dir | No pinned Vue version page or breaking-changes entry at all |
| **T5** | **The window key handler swallows panel input** | `src/main.ts:22–25` `preventDefault()`s Space/arrows; `:61`/`:67` map Esc to pause | Sliders and the bag grid never see keys; Esc pauses instead of closing |

**Precise fixes (verified):**
- **T2**: `import vue from '@vitejs/plugin-vue'` and
  `plugins: [vue(), ...(mode === 'single' ? [viteSingleFile()] : [])]`. Order is
  free — `vite-plugin-singlefile` registers `enforce: 'post'`.
- **T3**: do **not** add `.vue` to `include` — `tsc` never parses SFCs. Add
  `src/shims-vue.d.ts` declaring `*.vue`. Type-checking SFC *internals* is a
  separate step needing `vue-tsc` (absent).
- **T1** is **not** required to compile `.vue`: `@vue/compiler-sfc` 3.5.46 compiles
  SFCs under TS 7.0.2 because Vite strips types. A dual install is needed only if
  `vue-tsc` is adopted.

**Owner: `technical-director` + `devops-engineer`.** This GDD records and points
at them; it does not decide the fix. **T2 and T3 are two independent build stops;
T5 is a story inside 25.** All must be resolved before 25's first story can pass
its build gate.

## Tuning Knobs

| Knob | Current | Constraints | What it affects | Too high | Too low |
|---|---|---|---|---|---|
| `MIN_PUBLISH_MS` | 16 | 8–34 | Panel refresh floor | UI refresh falls below the render rate; panels visibly lag the world | No benefit — publishes work the render loop never draws |
| `BREAKPOINT_PX` | 800 | see joint constraint | Desktop/phone switch | Desktop users are demoted to the inbox and lose the ability to judge | Phone users get the desktop layout and the comparison column will not fit |
| `GUTTER_PX` | 24 | 16–32, joint | Gap between the two columns | Columns too narrow; the four fields squeeze | The two columns read as one block |
| `PAIR_MIN_COLUMN_PX` | 372〔**UNMEASURED**〕 | joint | Lowest workable column in `pair` | Unreachable `pair` at the breakpoint | Below 340 the four fields no longer fit above 14 px |
| `OVERLAY_PAD_PX` | 0 | joint | Horizontal overlay padding | Eats the pair budget | — |
| `SCROLLBAR_PX` | 0 | joint | Width taken by the panel scroll axis | Eats the pair budget | — |

### The coupling invariant (the important part)

**The breakpoint and the pair width constrain each other. These are not
independent knobs — there is one joint constraint:**

```
BREAKPOINT_PX − (2 × OVERLAY_PAD_PX) − SCROLLBAR_PX  ≥  (2 × PAIR_MIN_COLUMN_PX) + GUTTER_PX
```

Today: `800 − 0 − 0 = 800 ≥ (2 × 372) + 24 = 768` — **margin 32 px**.

**No knob has an independent safe range.** An earlier draft gave three
(700–900 / 16–32 / 340–420) and every one was false in isolation:

- `BREAKPOINT_PX = 700` → `700 ≥ 768` fails, and 700 was inside its own range.
- `GUTTER_PX = 32` alone → `800 ≥ 776` holds, but at the old 768 it failed.
  **The break is not directional as the earlier draft claimed** — raising
  `BREAKPOINT_PX` *adds* slack; lowering it removes slack. The earlier worked
  example said the opposite.
- `PAIR_MIN_COLUMN_PX = 380` → requires `BREAKPOINT_PX ≥ 784`; passes at 800.

**The real per-knob bounds are conditional:**

```
PAIR_MIN_COLUMN_PX ≤ (BREAKPOINT_PX − 2·OVERLAY_PAD_PX − SCROLLBAR_PX − GUTTER_PX) / 2
BREAKPOINT_PX      ≥ 2·PAIR_MIN_COLUMN_PX + GUTTER_PX + 2·OVERLAY_PAD_PX + SCROLLBAR_PX
```

**This invariant must be asserted at config load, not only in this document** —
and because the constants are data-driven (coding standards), the assertion runs
where the knobs are read, so a bad combination fails the load with the two
offending values named.

> It also holds only **for now**: `PAIR_MIN_COLUMN_PX` is unmeasured (OQ7), and
> art bible §7.3 conflict 1 (long-text line height and width) is undecided. If
> that ruling raises the minimum readable column width, `PAIR_MIN_COLUMN_PX` goes
> up and this equation must be recomputed together with `BREAKPOINT_PX` and
> `GUTTER_PX`.

## Visual/Audio Requirements

**25 invents no visual language; it executes the art bible.** This section
records only what is specific to 25, plus one gap the art bible has not closed.

| Item | Spec | Source |
|---|---|---|
| Panel background | Slate `#141821` (the contrast base); the world layer recedes to a static background | §4.5 base, §2.3 state 6 ("世界退为静态背景") |
| **The comparison column has no semantic colour** | Rows are bone white on slate. **No warmth, no red, no green, no amber.** The only differentiation is y alignment and the right-aligned delta | §2.3 state 6 ("全游戏唯一「没有暖色」的状态") |
| **No warm colour, no exception** | State 6 contains **no warm colour at all**. The amber primary action belongs to **state 3** ("按钮是 UI 层唯一的暖色"), not to the panel state | §2.3 states 3 and 6 |
| Rarity | **Border colour + chamfer count** (0/1/2+crown), **never a text colour** | §4.3 / §4.6 |
| Fail red / pass green | **Not used on the comparison surface.** These belong to the **diagnosis** screen (state 4), which 25 renders and 17 specifies; there they must carry `✕` / `✓`. **判红 never appears on an item card**, and the comparison is one | §4.6 (「判红永不出现在物品卡上」) |
| Icons | Right-angled family, two-colour ceiling, distinguishable in greyscale | §7.1 |
| Motion | Panel open/close one-shot 120–160 ms, **opacity only — never a translation**; no loops, no breathing | §7.1 |
| Focus ring | **Colour derived from the surface** (bone white on slate; on amber, a dark ring — not "void", which is `#0B0E14` and is the panel *base*, not the ring hue) | `focus-ring` pattern |

**Audio**: 25 emits no sound of its own. Its only audio obligation is to render
the `volume-slider` and `mute-toggle` controls (system 30, undesigned); **the mute
state must be visible and persistent** — today `M` toggles silence with no visible
feedback anywhere (`src/main.ts:70`), which `accessibility-requirements.md:118`
records as **not met**, owner 25.

**⚠ One unresolved gap**: **line height and maximum line width for long text have
never been defined** (art bible §7.3 conflict 1, undecided). Equipment
descriptions and diagnosis notes are long text, so 25 **cannot fix those values
until the art bible rules on it**. Recorded in OQ3.

**Reduced motion**: under `prefers-reduced-motion`, the 120–160 ms transition
collapses to an immediate swap. No information is carried by the animation, so
nothing is lost.

> 📌 **Asset Spec** — Visual/Audio requirements are defined. After the art bible
> is approved, run `/asset-spec system:vue-panels` to produce per-asset visual
> descriptions, dimensions and generation prompts from this section.

## Game Feel

**`UI` category requires this section; for 25 its content is "anti-feel".**

**A panel should have no feel; it should have none.** Art bible state 6 is energy
1/10 — "flat, precise, quiet, readable, dense". Anything that gives a panel
bounce, delight or "juice" is wrong here:

| Forbidden | Reason |
|---|---|
| Button scale easing | §3.4: the UI layer has no easing **loops** |
| Panel slide in/out | §7.1: one-shot **opacity** transition, not a translation |
| Rolling numbers | Turns a final state into a process |
| Hover zoom | Implies something beyond "this is clickable" |
| A "pop" on panel open | State 6 is quiet |

**The only permitted feedback**: luminance change (press down one step, hover up
one step), the focus ring appearing, and content being replaced.

**Responsiveness targets — two different quantities, both stated:**
- **Time to first paint: ≤ 100 ms** after the click (the input was acknowledged).
- **Transition completion: 120–160 ms** (the one-shot opacity swap finishes).

> An earlier draft stated "a panel opens in ≤ 100 ms" and separately "open/close
> 120–160 ms" without defining "opens", so the reader had two numbers and no way
> to tell they described the same event.

**A snapshot publishes with ≤ 1 frame of latency** (guaranteed by F1).

**The real carrier of "the feel of judging" is layout, not animation**: the same
affix on the same y axis, deltas right-aligned in monospace. **Here, feel means
alignment precision** — a comparison table whose rows drift by a pixel is the
failure mode, and no amount of easing fixes it.

## UI Requirements

### The seven panels

| Panel | Content | Write action (desktop) | Phone |
|---|---|---|---|
| **bag** | 60-cell grid; capacity `N / 60`; full-bag marker; cross-return items distinguished by `pickedAt` | discard 〔BLOCKED〕 | 👁 readable |
| **equipment** | The three equipped pieces + `Σflat`; comparison column (**desktop only**); "last submitted: N h ago"; unsaved marker; **submit** | `equip` / `unequip` / `submit` | 👁 readable **+ submit** |
| **attributes** | Four attributes + `unspentPoints` + `POINT_VALUE` ("every point +2"); reset button | `spendPoint` / `respec` | 👁 readable |
| **stance** | Three-way choice, always one selected; each stance labels the leg it feeds | 〔BLOCKED〕 | 👁 readable |
| **essence** | Balance; dismantle 〔BLOCKED〕; tier-up (`forgeUpgrade`); directed purchase (`forgeSpec`) with preview (OQ9); **"tier-up does not raise armour penetration"** | `forgeUpgrade` / `forgeSpec` | 👁 readable |
| **filter** | **Five** controls: rarity threshold, slot mask, attr mask, `minAttr` + `minValue`; **always shows the current band**; the "band 0 + legendary = never drops" warning | 〔BLOCKED〕 | 👁 readable |
| **settings** | Two volume sliders, mute, and the **auto-open-chests toggle** (**visible and persistent**) | `setVolume` / `setMuted` / `setAutoOpenChests` (→ 20) | 👁 readable |

> **The filter has five fields, not three.** System 9's `FilterPreset` is
> `{minRarity, slots, attrs, minAttr, minValue}` and 9 explicitly says the numeric
> `minAttr`/`minValue` pair makes "25's UI owe one numeric input"
> (`loot-and-auto-pickup.md:181`). An earlier draft said "three controls". Missing
> two fields silently drops the only filter that can encode a shape hypothesis —
> the one the Player Fantasy depends on.

> **The essence panel owes both sinks.** System 13 defines **two** (tier-up and
> directed purchase), and requires "指定时必须预览派生结果" plus "不得显示累加器
> 的催促进度" (`essence-and-dismantle.md:496–507`). An earlier draft listed only
> "dismantle / tierUp" and left the directed purchase — the Pillar-4 judgement —
> out entirely.

### The phone boundary (art bible §7.3 conflict 2, adopted whole)

**On phone every panel is readable. The only write action is submit.**

The art bible lists four allowed flows: read the return summary, open chests, read
the diagnosis, and **submit a build already decided on desktop**. R8 generalises
the write half: if every judging action needs the comparison column, and phone has
no comparison column, then **no judging action is writable on phone** — not
equipment, and not attributes, stance, essence or filter either.

**The cost, written down**: on phone "配装" drops from *judging* to *confirming*.
Art bible §7.3 accepts this explicitly ("Pillar 4 ... 在目标平台的一次要形态上不
成立。这是有意为之"). Softening it for some panels — as an earlier draft did — is
the dilution that ruling rejected.

### The submit control

**`submit` is the primary action wherever it appears** (`primary-action` pattern:
"always present"). It is the only control on phone, and on desktop it must be
visually distinct within the equipment panel — not one row of a table.

### Boundary with 21, 17 and 20

| Screen | Owner | 25's role |
|---|---|---|
| Return summary (two screens) | **21** (has a full UX spec); **21 also drives chest opening** | renders only, defines nothing |
| Diagnosis screen | **nobody** — 17 explicitly disclaims it (`failure-diagnosis.md:167`); OQ4 | renders the `Diagnosis` inside a panel |
| Boot-failure screen | **20** (no UX spec) | renders the `failure-message` pattern |

### What 25 does not own

- **No screen of its own.** 25 is the container and the seven panels; the three
  screens above belong to their systems.
- **No game values.** Every number is read from the snapshot (R6).
- **No save.** Open/close state never enters `session` (R4).
- **No chest opening.** System 21 drives `openChest` (2026-12-10 ruling).

## Cross-References

| # | Reference | Content |
|---|---|---|
| **X1** | 8 equipment-and-statblock | `submittedBuild` is written only through `submit(state, now)`; 25 is its only caller |
| **X2** | 12 attribute-points E7 | The unsaved marker — 25 renders it (R7, AC-28) |
| **X3** | 12's `respec` | **Resolved — pinned** at `attribute-points-and-respec.md:109`; an earlier draft's 〔BLOCKED〕 was stale |
| **X4** | 13 E6 | "Tier-up does not raise armour penetration" — 25 renders it verbatim, never authors it |
| **X5** | 9's two required visible states | The band is always shown; band 0 + legendary = never drops |
| **X6** | 11's forbidden UI behaviours | **Owned by 21**, not 25 — 25 has no chest panel and cannot enforce them |
| **X7** | 19's full-bag marker | A continuous state; side-by-side may not hide it (E6) |
| **X8** | 20's "no auto-dismiss" | A failure notice must be dismissed by the player |
| **X9** | 21's `SummaryView` | 25 reads the contract, never `AbsenceOutcome` |
| **X10** | art bible §7.3 conflict 1 | **Undecided**: line height and max line width — blocks 25's visual sign-off (OQ3) |
| **X11** | art bible §7.3 conflict 2 | Ruled: phone is the inbox — **readable seven, writable only submit** (R8) |
| **X12** | 17's diagnosis screen | **Nobody owns it** (17 disclaims it); OQ4 |
| **X13** | 20's boot-failure screen | **No UX spec**; 25 renders the `failure-message` pattern |
| **X14** | 30 audio-state-cues | **Undesigned**; the sliders and mute belong to it |
| **X15** | **21's breakpoint** | 21 used 768; 25 raises to 800 — **21 must adopt `BREAKPOINT_PX`** or the project has two breakpoints. ✅ **Closed 2026-12-29**: `return-summary.md/.en.md` now read 800 |
| **X16** | 14 / 19 / 9's missing exports | Five write paths have no function (R2, E3, "What 25 requires of its upstreams") |
| **X17** | 13's second sink | `forgeSpec` (directed purchase) plus a preview — 25 owes both (OQ9) |
| **X18** | `accessibility-requirements.md:87` | Falsely describes 25's panels as "read-only or single-control each"; corrected 2026-12-24 |

## Acceptance Criteria

**Coverage map**: R1–R10 (ten rules) + F1–F3 (three formulas) + E1–E11 and E5b
(twelve edge cases). **43 criteria, nine groups.** Every prohibition in R7 has its
own criterion; every edge case has one.

> **Absence is never tested alone.** Every criterion that forbids something also
> names the positive content that must be present, so a blank or unrendered panel
> cannot pass.

### Publish and state (R1, R2, R4)

1. **GIVEN** a panel component, **WHEN** its import graph is inspected, **THEN**
   it imports **no module from `src/game/state/`**, only snapshot types. 〔Unit〕
2. **GIVEN** two publishes where one slice is unchanged, **WHEN** the two
   snapshots are compared, **THEN** the unchanged slice is `===` between them (R1
   reference identity). 〔Unit〕
3. **GIVEN** the player clicks "equip weapon" on a specific item, **WHEN** the
   call is inspected, **THEN** `equip(slot, item)` was called **exactly once with
   that item** and no slice was assigned directly (read-only proxy + spies).
   〔Unit〕
4. **GIVEN** each of the five 〔BLOCKED〕 actions in R2, **WHEN** its panel
   renders, **THEN** the control is **absent or disabled with a visible reason**
   and emits no call to any other function (E3). 〔Unit〕
5. **GIVEN** a panel is opened, closed and reopened, **WHEN** the save is
   inspected, **THEN** the `session` slice is **unchanged** (R4). 〔Unit〕

### Publish timing (F1, E10)

6. **GIVEN** simulation advances at 60 Hz while rendering runs at 30 fps,
   **WHEN** observed for one second, **THEN** `publish` is called **29–31 times**
   (F1's latch — not merely "no more often than"). 〔Unit〕
7. **GIVEN** `frameMs = 40` (25 fps), **WHEN** measured, **THEN** the publish
   interval is **40 ms — not clamped to 34** (E10). 〔Unit〕
8. **GIVEN** a monotonic clock, **WHEN** two frames arrive 10 ms apart,
   **THEN** the second does **not** publish (`MIN_PUBLISH_MS = 16`). 〔Unit〕

### Layout (R3, R5, F2, F3, E1, E11)

9. **GIVEN** a 1024 px viewport and bag + equipment both open, **WHEN** the
   columns are measured with `getBoundingClientRect`, **THEN** `panelContentWidth`
   is measured, each column is `(panelContentWidth − 24) / 2 ± 0.5 px`, and at
   zero padding that is **500 px** (F3). 〔UI〕
   Evidence: `production/qa/evidence/25-pair-1024.png`
10. **GIVEN** the viewport is exactly **800** px, **WHEN** the layout is
    evaluated, **THEN** `layout == 'desktop'` and `pair` is reachable (inclusive).
    〔Unit〕
11. **GIVEN** a **799** px viewport, **WHEN** the layout is evaluated, **THEN**
    `layout == 'phone'` and **no comparison-column element exists** in the DOM
    (not merely hidden). 〔Integration〕
12. **GIVEN** any combination of the six knobs, **WHEN** the joint invariant
    `BREAKPOINT_PX − 2·OVERLAY_PAD_PX − SCROLLBAR_PX ≥ 2·PAIR_MIN_COLUMN_PX + GUTTER_PX`
    is evaluated **at config load**, **THEN** a violation **fails the load naming
    both offending values** (F3). 〔Unit〕
13. **GIVEN** `pair` is open, **WHEN** the viewport shrinks to 799 px, **THEN**
    the bag closes, equipment stays as `phone-single`, **and the read-only reason
    is rendered with submit still enabled** (E1). 〔UI〕
    Evidence: `production/qa/evidence/25-e1-readonly-799.png`
14. **GIVEN** E1 has happened, **WHEN** the viewport returns to 1024 px,
    **THEN** the bag **does not reopen on its own** and the state is `single`
    (E1, E11). 〔UI〕
15. **GIVEN** bag alone is open, **WHEN** the state is queried, **THEN** it is
    `single` — not an unnamed state. 〔Unit〕

### Phone boundary (R8)

16. **GIVEN** the phone layout, **WHEN** each of the seven panels is opened,
    **THEN** all seven render their full read-only content. 〔UI〕
    Evidence: `production/qa/evidence/25-phone-<panel>.png` (7 files)
17. **GIVEN** the phone layout, **WHEN** any write control is sought, **THEN**
    **only submit exists**; equip, unequip, allocate, respec, stance, dismantle,
    tier-up, directed purchase, discard and every filter control are **absent from
    the DOM**. 〔Integration〕
18. **GIVEN** the same panels on desktop, **WHEN** the same controls are sought,
    **THEN** every one of them **exists and is enabled** (the positive control
    for AC-17). 〔Integration〕

### First-submit prompt (R9)

19. **GIVEN** `submittedBuild === null` and the party is on a boss floor,
    **WHEN** the frame renders, **THEN** the prompt bar is visible **before**
    system 15 evaluates the check, and it is **not a modal** (the world still
    advances). 〔UI〕 Evidence: `production/qa/evidence/25-prompt-boss.png`
20. **GIVEN** a non-null `submittedBuild`, **WHEN** the party reaches a boss
    floor, **THEN** no prompt appears. 〔Unit〕
21. **GIVEN** the prompt on phone, **WHEN** the player acts on it, **THEN**
    submit is reachable and enabled — the prompt is the phone path to R8's one
    permitted action. 〔UI〕

### Prohibitions (R7)

22. **GIVEN** a 1024 px viewport and two items whose armour penetration differs
    by 12, **WHEN** the comparison column renders, **THEN** both item names
    render, the delta cell reads **`12`**, rows align on the y axis, **and** no
    element matching `[data-testid="badge|score|arrow"]` exists (R7, Pillar 4).
    〔UI〕 Evidence: `production/qa/evidence/25-comparison-1024.png`
23. **GIVEN** the attributes panel with `unspentPoints > 0`, **WHEN** it renders,
    **THEN** a `+` control exists and **no "recommended allocation"** text
    appears. 〔UI〕
24. **GIVEN** `unspentPoints = 5` and `points = {POW:10}`, **WHEN** reset is
    clicked, **THEN** **no confirmation dialog** appears, `respec` was called
    **once**, and `unspentPoints` returns to the full amount (R2, R7).
    〔Integration〕
25. **GIVEN** the stance panel, **WHEN** it renders, **THEN** exactly one stance
    is selected, there is **no "none"** option, **and** no "recommended" or
    auto-switch affordance exists. 〔UI〕
26. **GIVEN** the essence panel, **WHEN** the tier-up control renders, **THEN**
    its copy states verbatim that tier-up **does not raise armour penetration**,
    **and** no accumulator-progress bar and no "wait N hours" copy exists. 〔UI〕
27. **GIVEN** the filter panel, **WHEN** it renders, **THEN** the current band is
    visible, and when `lootBand == 0` with legendary selected the **never-drops
    warning** is shown. 〔UI〕
28. **GIVEN** the bag at 60/60 while `pair` is open, **WHEN** the full-bag marker
    is checked, **THEN** it is **still visible** (E6). 〔UI〕
29. **GIVEN** the player changes a point allocation without submitting,
    **WHEN** the equipment panel renders, **THEN** the **unsaved marker** is
    conspicuous (R7, 12's E7). 〔UI〕
30. **GIVEN** a boot-failure message is shown, **WHEN** 10 s pass, **THEN** it is
    **still on screen** and no "saved" notice appears (R7). 〔Unit〕
31. **GIVEN** the player clicks submit, **WHEN** the UI feedback is inspected,
    **THEN** there is **only** a quiet "submitted" acknowledgement — no outcome
    prediction, no "stronger", no win probability. 〔UI〕

### State and edge cases (E2, E4, E5, E5b, E7, E9)

32. **GIVEN** a panel scrolled to the middle, **WHEN** one snapshot publishes,
    **THEN** `scrollTop` is unchanged **and the scroll container's DOM node
    identity is unchanged** (E2 — no remount). 〔Integration〕
33. **GIVEN** a snapshot containing `{unknownSlice: 1}`, **WHEN** it publishes,
    **THEN** nothing throws, nothing from it renders, and **exactly one**
    `console.warn` is logged (E4). 〔Unit〕
34. **GIVEN** two identical items in the comparison column, **WHEN** the delta
    cells render, **THEN** each is **`—`** — not `0` and not blank (E5). 〔Unit〕
35. **GIVEN** two items with different affix lists, **WHEN** the column renders,
    **THEN** the rows are the union of both lists and each absent cell is `—`
    (E5b). 〔Unit〕
36. **GIVEN** a panel is open, **WHEN** one second elapses, **THEN** the world
    position has advanced (the game is not paused), **and** an arrow key does not
    move the world (E7, R10). 〔Integration〕
37. **GIVEN** the save failed to load, **WHEN** the DOM is queried, **THEN** no
    panel element exists (E9). 〔Integration〕
38. **GIVEN** `pair` is open, **WHEN** Esc is pressed, **THEN** the bag closes and
    equipment stays as `single`; **GIVEN** a single panel, **WHEN** Esc is
    pressed, **THEN** it closes to `world` (R10). 〔Integration〕

### Accessibility (all seven panels)

39. **GIVEN** any of the seven panels, **WHEN** Tab is pressed from the first
    control to the last and once more, **THEN** every control is reached in
    **DOM order equal to visual order**, focus is **visible** throughout (the
    surface-derived `focus-ring`), and focus **never enters the canvas**.
    〔UI〕 Evidence: `production/qa/evidence/25-focus-<panel>.png`
40. **GIVEN** 200 % browser zoom at a 1024 px viewport, **WHEN** each panel is
    opened, **THEN** there is **no horizontal scroll** and the comparison column
    still shows all four fields. 〔UI〕
    Evidence: `production/qa/evidence/25-zoom200-comparison.png`
41. **GIVEN** any panel, **WHEN** the accessibility tree is inspected, **THEN**
    its root has `role="dialog"`, `aria-modal="true"` and `aria-labelledby`; bag
    cells are named by item + rarity + chamfer count, **never by colour alone**.
    〔UI〕
42. **GIVEN** `prefers-reduced-motion: reduce`, **WHEN** a panel opens, **THEN**
    it swaps immediately (≤ one frame) and no information is lost. 〔UI〕

### Formatting (R6)

43. **GIVEN** `essence.value = 40` and a tier-up cost of 55, **WHEN** the essence
    panel renders its affordability, **THEN** it shows exactly `40` and `55` from
    the snapshot and **imports no derivation function** (R6). 〔Unit〕

## Open Questions

| # | Question | Owner | Blocks what |
|---|---|---|---|
| **OQ2** | Five toolchain items (T1–T5) — TS 7 / Vue API, plugin registration, tsconfig coverage, no Vue engine reference, the window key handler | **`technical-director` + `devops-engineer`** | **25's first story cannot pass its build gate** |
| **OQ3** | Line height and maximum line width for long text (art bible §7.3 conflict 1) | **`creative-director`** (art-director is a party to the dispute, so cannot rule) | Visual sign-off on item descriptions and diagnosis notes |
| **OQ4** | **Nobody owns the diagnosis screen.** 17 disclaims it; 21 has a spec for its own screen | `ux-designer` | Layout, focus and screen-reader semantics for that screen |
| **OQ5** | 30 is undesigned, so the two volume sliders and the mute control have no implementer | `audio-director` + 30 | Delivery of the settings panel |
| **OQ7** | **`PAIR_MIN_COLUMN_PX = 372` is UNMEASURED** — it assumes four fields fit above 14 px, 8 px below the width the art bible ruled unworkable | `ux-designer` | Does not hold until measured on real hardware |
| **OQ8** | Does 25 need a Chinese companion? (the project requires bilingual prose; this document is English-only) | `ux-designer` | Pre-Production gate |
| **OQ9** | **No preview function exists** for the directed affix purchase (`forgeSpec`), which 13 requires 25 to preview | `lead-programmer` + 13 | The essence panel's preview (R6 exception) |
| **OQ10** | **Item lists have no stable identity** — 19 says items carry no unique id, so a discard splice gives wrong `v-for` rows and E2's no-remount rule cannot be satisfied | `systems-designer` + 19 | E2's AC and the bag grid |
| **OQ11** | The **five missing write paths** (stance, dismantle, discard, filter, preview) have no exported function in any upstream GDD | `lead-programmer` + 14 / 19 / 9 / 13 | Five of R2's eleven actions |
| **OQ12** | ~~Does 25's settings panel owe the auto-open-chests toggle?~~ **✅ Resolved 2026-12-25 (C-10): yes, it lives here.** The settings panel gains a third control that writes `session.autoOpenChests` through system 20's writer. Without it, the default `true` makes 21's screen 2 unreachable for every player. | — | ✅ closed |

> **OQ2 and OQ11 are the two that stop code.** OQ2 means a `.vue` file cannot pass
> the build gate today; OQ11 means five of the eleven actions this system exists to
> carry have nothing to call. OQ12 is not 25's problem to decide, but 25 is where
> the missing control would live.
