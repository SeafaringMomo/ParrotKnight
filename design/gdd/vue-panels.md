# Vue Panels

> **Status**: In Design
> **Author**: user + Claude Code (design-system)
> **Last Updated**: 2026-12-21
> **Last Verified**: 2026-12-21
> **Implements Pillar**: Pillar 4「你的配装是答案，每个选择都有代价」 — the panels are where the judging happens; Pillar 6「练不到答案」 — no panel may imply waiting buys progress

## Summary

**25 hosts every panel in the game**: a Vue 3 DOM overlay above the Phaser canvas,
carrying seven panels — bag, equipment, attributes, stance, essence, loot filter,
settings — and the single snapshot channel between them and the rules.

**It does four things:**

1. **Publish snapshots.** A throttled publisher (`shallowRef` + `markRaw`) hands
   the component tree the new `SliceMap` a pure function returned. **A panel never
   reads `GameState` directly** — it reads a snapshot. This is the system's whole
   architecture, and the enforcement point for "the UI does not own game state".
2. **Collect intent.** A click becomes a call into an upstream pure function
   (`spendPoint` / `respec` / `setStance` / `dismantle` / `tierUp` / the discard
   path / the submit path). **The UI writes no slice.**
3. **Hold the prohibitions.** Every GDD this system serves carries a "forbidden
   UI behaviour" list — no scoring, no recommendations, no better/worse badges,
   no showing the reward for waiting. **25 is the only place those are enforced.**
4. **Build two layouts.** Desktop is complete; **phone is an inbox** (art bible
   §7.3 conflict 2, already ruled) — on phone the player reads the return summary,
   opens chests, reads the diagnosis, and submits **a build already decided on
   desktop**. **The gear comparison column exists on desktop only.**

**It explicitly does not:** compute any game value (all upstream), own the return
summary screen (21), own the diagnosis screen (17), own the boot-failure message
(20), or do any networking.

> **Quick reference** — Layer: `Presentation` · Priority: `Stage B` · Key deps: `equipment-and-statblock, failure-diagnosis, return-summary-panel`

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
  throttled publisher (shallowRef + markRaw)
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
pocket inbox** — see what happened on return, open chests, read the diagnosis,
submit the build decided on desktop. That is not a "smaller version"; it is a
demotion the art bible ruled on explicitly, and it records the cost: on phone,
"equipping" drops from *judging* to *confirming*.

**Why it cannot be absent:** without a place to submit, Pillar 4 ("your build is
the answer") has no answer. System 15's boss check reads `submittedBuild`, and
`submittedBuild` is written only by this system.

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

**Desktop**: density is part of this moment — two items, three affixes, two
thresholds all in view at once, read in one pass.
**Phone**: density does not apply. Phone is the inbox; the player **confirms** a
judgement already made on desktop, they do not make it there.

### The guard underneath: order without clutter

**The moment.** The bag is full — 60 items — and the filter is set to "epic and
above". The panel says "47 filtered out; this floor: 12% epic or better". The
player nudges the band setting, and next absence the bag comes back clean.

> **Pillar 6**: 「练不到答案。」 — practice cannot buy the answer.

**What this moment demands.** The filter must **always show the current band**,
and must warn that **band 0 + a legendary filter = never drops anything**. This
serves Pillar 6's "waiting must not pay" by making the player's own settings
legible — but it is a **guard, not the fantasy**. It is written second, and it
must never grow into a management game: the moment the panel offers advice about
what to keep, it has become the second judgement system the anti-pillar forbids
("the party can fight for itself, it cannot decide for itself").

### What is deliberately not the fantasy

**"Handing in the exam."** The submit moment belongs to system 15's boss check —
25 only carries the press of the button, not the grading that follows. Writing
the fantasy there would promise a payoff this system cannot deliver.

## Detailed Design

### Core Rules

**R1 — A panel does not hold game state; it holds a snapshot reference.**

```ts
publish(snapshot: SliceMap): void   // throttled, at most once per frame
```

Components read from `snapshot`, **never from `GameState`**. A component that
imports the state module is a bug.

**R2 — Intent goes through pure functions; the UI writes no slice.**

| Player action | Interface called | Owner |
|---|---|---|
| Equip / unequip | `equip()` / `unequip()` | 8 |
| Submit build | `submit()` | 8 |
| Attribute `+` | `spendPoint(attr, +1)` | 12 |
| Reset | **`respec()` — one call returns every point** | 12 — **〔BLOCKED〕 signature not pinned** |
| Change stance | `setStance(stance)` | 14 |
| Dismantle one item | `dismantle(item)` | 13 |
| Tier up | `tierUp(spec)` | 13 |
| Discard one item | remove (does **not** go through `admit`) | 19 |
| Change filter | `setFilter(preset)` | 9 |
| Volume / mute | `setVolume(bus, v)` / `setMuted(b)` | 30 (undesigned) |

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
`>= 768 px` → desktop (side-by-side allowed, comparison column present).
`< 768 px` → phone (single panel, **no comparison column**, full-width buttons).

**R6 — A panel computes no value; it only formats.**
Names, units, alignment and splitting are the panel's job; **every value is read
from the snapshot**. Accumulating essence, re-deriving stats or inferring rarity
inside a panel is forbidden.

**R7 — The prohibitions are enforced here, panel by panel against their source GDD.**

| Prohibition | Source |
|---|---|
| No gear score, no "better / worse" badge, no auto-equip | 8, 9 |
| No "recommended allocation"; no respec confirmation dialog | 12 |
| No "recommended stance"; no auto-switch before a boss | 14 |
| No "which to dismantle"; no showing the reward for waiting | 13 |
| No "loss after 30"; no sorting chest opening by rarity | 11 |
| "Tier-up does not raise armour penetration" must be stated | 13 |
| The unsaved state must be conspicuous | 12 |
| The filter must always show the current band, plus the "band 0 + legendary = never drops" warning | 9 |
| Failure messages never auto-dismiss; no "saved" notices | 20 |
| No prediction of the submit outcome — no "stronger now", no "this should pass", no win rate (the result lives in 15, not here) | Pillar 5 |

### States and Transitions

| State | Enter | Leave |
|---|---|---|
| **world** (no panel) | every panel closed | open any panel |
| **pair** (bag + equipment) | both open | close either → the other stays single; open a third → close both first, then open it |
| **single** (one panel) | open a panel that is not bag/equipment | close → world |
| **phone-single** | open any panel on phone | close → world |

**Invariants**: at most one side-by-side group at a time; **`pair` is unreachable
on phone**; every state has an exit.

### Interactions with Other Systems

| System | Direction | Reads | Writes (via pure functions) |
|---|---|---|---|
| 8 equipment-and-statblock | hard upstream | `currentBuild`, `submittedBuild.block`, `submittedAt` | `equip` / `unequip` / `submit` |
| 9 loot-and-auto-pickup | hard upstream | `filterPresets`, `RARITY_WEIGHTS`, `filteredOut` | `setFilter` |
| 11 chest-system | hard upstream | `queue`, `pending` | "open all" |
| 12 attribute-points-and-respec | hard upstream | `unspentPoints`, `points` | `spendPoint` / `respec` |
| 13 essence-and-dismantle | hard upstream | `essence.value`, item `spec` | `dismantle` / `tierUp` |
| 14 companion-and-stances | hard upstream | `stance`, `STANCE_DEFS` | `setStance` |
| 17 failure-diagnosis | soft upstream | the whole `Diagnosis` (the diagnosis screen's spec lives in 17) | none |
| 19 bag-cap | hard upstream | `bag.items`, `bag.capacity` | discard |
| 20 save-persistence | hard upstream | the four failure messages | none (renders the message) |
| 21 return-summary-panel | hard upstream | 21's `SummaryView` | none |
| 30 audio-state-cues | soft downstream | — | `setVolume` / `setMuted` |

**17 is a soft upstream on purpose**: the diagnosis screen's layout is specified
by system 17, not here. 25 only renders the consumer side inside a panel; it does
not define that screen.

## Formulas

**This system defines no game value.** Every gameplay number lives upstream.
It defines three UI timing/layout rules, because leaving them undefined lets each
implementer invent a different one.

### F1 — Publish throttling

The publish-throttle formula is defined as:

`publishIntervalMs = max(frameMs, MIN_PUBLISH_MS)`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `frameMs` | int | 8–34 | measured from the render loop | current frame interval |
| `MIN_PUBLISH_MS` | int | **16** | constant | one tick at 60 Hz; publishing more often buys nothing |

**Output Range:** 16–34 ms. At most one publish per frame, so a logic loop
running faster than the render loop cannot publish repeatedly.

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
| `viewportWidth` | int | 320–3840 | `window.innerWidth` | CSS px |
| `BREAKPOINT_PX` | int | **768** | constant | same value as 21's UX spec |

**Output Range:** two discrete values. **Boundary:** exactly 768 → desktop.

**Why 768:** 21's UX spec already uses 768 as the phone/desktop divide
(`return-summary.md`: phone wireframe 380–430 px, desktop ≥768). 25 reuses that
value and **introduces no second breakpoint** — two breakpoints produce a
700 px-wide window that is neither layout.

### F3 — Side-by-side column width

The pair-column formula is defined as:

`pairColumnWidth = (panelContentWidth − GUTTER_PX) / 2`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `panelContentWidth` | int | 768–3840 | measured by the layout | usable panel width |
| `GUTTER_PX` | int | **24** | constant | gap between the two columns |

**Output Range:** 372–1908 px. **Boundary:** at `viewportWidth = 768` each column
is 372 px — **the lowest bound at which side-by-side still works**.

> **This is the section's real finding.** 768 px is both the layout breakpoint
> and the side-by-side floor. At exactly 372 px per column the comparison table
> still fits (art bible §7.3 conflict 2 sized the four fields — label + left
> value + right value + delta — against 380–430 px phone width and ruled that
> layout unworkable *there*); below 372 px it would not. So 768 is the correct
> breakpoint, but it is also the point where the design has **no margin left**.
>
> **A separate unresolved issue applies here**: art bible §7.3 **conflict 1** is
> still undecided — line height and maximum line width for long text (item
> descriptions, diagnosis notes) have never been defined, and a 372 px column of
> item text is exactly where that gap bites. Recorded as design debt in Open
> Questions; it is art bible's to rule, not this GDD's.

**Feasibility assertion.** `pair` is reachable only when the derived column width
is at least `PAIR_MIN_COLUMN_PX`:

```
pairReachable = (pairColumnWidth >= PAIR_MIN_COLUMN_PX)
```

`PAIR_MIN_COLUMN_PX = 372` is the width at which the comparison table's four
fields still fit above the 14 px type floor. With the current knobs the two
bounds coincide exactly (`(2 × 372) + 24 = 768`), so **`pairReachable` and
`layout === 'desktop'` are the same predicate today, and the design has zero
margin between them** — see Tuning Knobs' coupling invariant.

## Edge Cases

**E1 — The viewport shrinks below the breakpoint while `pair` is open.**

**If `viewportWidth` crosses below 768 in `pair`**: force-close the bag, keep
equipment open, enter `phone-single`. **Equipment is kept because it is the entry
point to `submittedBuild`** — judging is less interruptible than browsing. **The
bag is not reopened automatically when the viewport grows back**: the player was
just demoted involuntarily, and a panel reopening itself reads as the UI acting
on its own.

**E2 — A snapshot publishes while a panel is being scrolled or dragged.**

**Publishing replaces a reference only**; `shallowRef` must not reset
`scrollTop`. Forbidden: resetting scroll position on publish.

**E3 — `respec()`'s signature is not pinned 〔BLOCKED〕.**

**Until system 12 exports "one call returns every point"**, the Reset button is
**disabled with a visible reason**. It **must not** degrade into a loop of
`spendPoint(-1)`: that produces N publishes and N save writes for one click.

**E4 — The snapshot carries a field the panel does not know (an upstream system
added a slice).**

**Ignore unknown fields** — do not crash, do not render. Log one console warning.
A panel is a consumer; upstream evolution must not require every panel to be
upgraded in lockstep.

**E5 — The two compared items are identical.**

**Every delta cell shows `—`**, not `0` and not blank. `0` is an assertion ("no
difference"); `—` says "this row needs no comparison". A player cannot misread
`—` as "zero gain".

**E6 — The bag is full at 60 while equipment is open in `pair`.**

Render normally, but the **full-bag marker stays continuously visible** (system
19's hard requirement) — side-by-side may not hide it. The two panels scroll
independently.

**E7 — Is the game paused while a panel is open?**

**No** — the world keeps walking (Pillar 2). **But world-layer shortcuts are
captured by `uiCapture`** (the `focus-trap` pattern 21 already ruled; 25 reuses
it). Note this differs from "shortcuts suspended while modal": the world is still
simulating, the player simply cannot operate it.

**E8 — Phone attempts to open the comparison column.**

**The column does not exist on phone** — it is not "hidden". There is no such
element in that layout, so there is no reachable path to it.

**E9 — Can a panel open when the save failed to load (system 20's four messages)?**

**No.** The boot-failure screen precedes every panel; panels exist only after
`load` succeeds.

**E10 — `frameMs` exceeds 34 ms (the device drops below 30 fps).**

`max(frameMs, MIN_PUBLISH_MS)` takes `frameMs`, so publishing **follows the real
frame rate**. This is correct behaviour, not a clamp failure: throttling exists to
avoid publishing faster than the render loop, not to force a rate it cannot hit.

## Dependencies

### Upstream — hard (the system cannot work without it)

| System | Provides | Status |
|---|---|---|
| 8 equipment-and-statblock | `currentBuild`, `submittedBuild`, `equip` / `unequip` / `submit` | ✅ Designed |
| 9 loot-and-auto-pickup | `filterPresets`, `RARITY_WEIGHTS`, `setFilter` | ✅ In Review |
| 11 chest-system | `queue`, `pending`, chest opening | ✅ Designed |
| 12 attribute-points-and-respec | `spendPoint`, **`respec` (〔BLOCKED〕)** | ✅ Designed |
| 13 essence-and-dismantle | `essence.value`, `dismantle`, `tierUp` | ✅ Designed |
| 14 companion-and-stances | `stance`, `setStance` | ✅ Designed |
| 19 bag-cap | `bag.items`, `bag.capacity` | ✅ Designed |
| 20 save-persistence | the four failure messages | ✅ Designed |
| 21 return-summary-panel | `SummaryView` | ✅ In Review |

### Upstream — soft (enhances, does not block)

| System | Provides | Status |
|---|---|---|
| 17 failure-diagnosis | `Diagnosis` (the diagnosis screen's spec lives in 17) | ✅ In Review |
| 30 audio-state-cues | the implementation behind `setVolume` / `setMuted` | ❌ **Undesigned** |

### Downstream

| System | Depends on what | Status |
|---|---|---|
| 31 onboarding | panels as the landing points for guidance | ❌ Undesigned |

### What 25 requires of its upstreams

| Upstream | Obligation | State |
|---|---|---|
| **12** | Export `respec()` so one call returns every point | ❌ **Not pinned** → E3, OQ1 |
| **9** | Define how the three `filterPresets` fields map to the bitmask | ✅ Present |
| **13** | Author the "tier-up does not raise armour penetration" copy; 25 renders, never writes it | ✅ Present (E6) |
| **20** | Author the four failure message semantics; 25 does not write them | ✅ Present |

### What 25 promises its upstreams

| Downstream | Promise |
|---|---|
| 8 / 12 / 14 / 13 | **Always writes through pure functions**, never touches a slice directly |
| 20 | Panels **write no save**; open/close state never enters `session` |
| 21 | Does not re-implement the return summary screen |
| 17 | Does not re-implement the diagnosis screen |

---

### ⚠ Toolchain risks — handed to `technical-director`, not solved here

**None of these is a UI design question, and each can stop 25 from compiling or
from being verified at all:**

| # | Risk | Evidence | Impact |
|---|---|---|---|
| **T1** | **TypeScript 7 has no JavaScript API**, and the Vue SFC toolchain needs one | `docs/engine-reference/web/breaking-changes.md` explicitly recommends installing both 6.0 and 7.0 | 25's build may not start |
| **T2** | **`@vitejs/plugin-vue` is installed but not registered in `vite.config.ts`** | `.claude/docs/technical-preferences.md`: "not yet wired — nothing imports them" | `.vue` files **do not compile today** |
| **T3** | **`tsconfig.json` does not check `.vue`** | `include:["src"]` + `types:["vite/client"]` | A panel's TypeScript errors are invisible to CI |
| **T4** | **No UI engine reference exists** | `docs/engine-reference/web/modules/` **does not exist** | Feasibility never checked against the pinned engine |

**Owner: `technical-director` + `devops-engineer`.** This GDD records and points
at them; it does not decide the fix. **All four must be resolved before 25's
first story can start** — T2 in particular means there is currently no way to
build a panel at all.

## Tuning Knobs

| Knob | Current | Safe range | What it affects | Too high | Too low |
|---|---|---|---|---|---|
| `MIN_PUBLISH_MS` | 16 | **8–34** | Panel refresh rate | Under frame drops, publishing stays at 60 Hz and desyncs from rendering | Publishing several times per frame; stutter with 60 items |
| `BREAKPOINT_PX` | 768 | **700–900** | Desktop/phone switch point | Phone users get the desktop layout and the comparison column will not fit | Desktop users are demoted to the inbox and lose the ability to judge |
| `GUTTER_PX` | 24 | **16–32** | Gap between the two side-by-side columns | Columns too narrow; the comparison table's four fields squeeze | The two columns read as one block |
| `PAIR_MIN_COLUMN_PX` | 372 | **340–420** | Lowest workable column width in `pair` | — | Below 340 the four fields no longer fit above 14 px |

### The coupling invariant (the important part)

**`BREAKPOINT_PX` and `PAIR_MIN_COLUMN_PX` constrain each other:**

```
BREAKPOINT_PX >= (2 × PAIR_MIN_COLUMN_PX) + GUTTER_PX
```

Today: `768 >= (2 × 372) + 24 = 768` — **exactly equal, zero margin.**

**Changing either one alone breaks the inequality:**

- `BREAKPOINT_PX = 800` → `pair` becomes unreachable between 768 and 800, so the
  rule contradicts itself.
- `PAIR_MIN_COLUMN_PX = 380` → requires `BREAKPOINT_PX >= 784`.

**This invariant must be written as an assertion in code, not only in this
document.** A tuning pass that moves one knob without the other produces a layout
whose two rules disagree, and nothing at runtime would report it.

> It also holds only **for now**: F3 already notes that art bible §7.3 conflict 1
> (line height and maximum line width for long text) is undecided. If that ruling
> raises the minimum readable column width, `PAIR_MIN_COLUMN_PX` moves up and this
> equation must be recomputed — together with `BREAKPOINT_PX`.

## Visual/Audio Requirements

**25 invents no visual language; it executes the art bible.** This section
records only what is specific to 25, plus one gap the art bible has not closed.

| Item | Spec | Source |
|---|---|---|
| Panel background | Cold slate `#141821`; the world layer **recedes to a static background but does not lose luminance** | §2.3 state 6 |
| **No warm colour** | Apart from the amber primary action, **no warm colour appears inside state 6** | §2.3 ("the one-glance signature is the absence of warm and cold") |
| Rarity | **Border colour + chamfer count** (0/1/2+crown), **never a text colour** | §4.3 / §4.6 |
| Fail red / pass green | **Must carry the `✕` / `✓` icon**; colour may not be the sole signal | §4.6 |
| Icons | Right-angled family, two-colour ceiling, distinguishable in greyscale | §7.1 |
| Motion | Panel open/close 120–160 ms one-shot; **no loops, no breathing** | §7.1 |
| Focus ring | **Colour derived from the surface** (bone white on slate / void on amber) | settled as the `focus-ring` pattern |

**Audio**: 25 emits no sound of its own. Its only audio obligation is to render
the `volume-slider` and `mute-toggle` controls (system 30, undesigned); **the mute
state must be visible and persistent** — today the `M` key toggles silence with no
visible feedback anywhere.

**⚠ One unresolved gap**: **line height and maximum line width for long text have
never been defined** (art bible §7.3 conflict 1, undecided). Equipment
descriptions and diagnosis notes are long text, so 25 **cannot fix those values
until the art bible rules on it**. Recorded in Open Questions.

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
| Button scale easing | §3.4: the UI layer has no easing |
| Panel slide in/out | §7.1: one-shot transition, not a translation |
| Rolling numbers | Turns a final state into a process |
| Hover zoom | Implies something beyond "this is clickable" |
| A "pop" on panel open | State 6 is quiet |

**The only permitted feedback**: luminance change (press down one step, hover up
one step), the focus ring appearing, and content being replaced.

**Responsiveness targets**: a panel opens in **≤ 100 ms** (the same order as 21's
AC-1); a snapshot publishes with **≤ 1 frame** of latency (guaranteed by F1).

**The real carrier of "the feel of judging" is layout, not animation**: the same
affix on the same y axis, deltas right-aligned in monospace. **Here, feel means
alignment precision** — a comparison table whose rows drift by a pixel is the
failure mode, and no amount of easing fixes it.

## UI Requirements

### The seven panels

| Panel | Content | Write action | Phone |
|---|---|---|---|
| **bag** | 60-cell grid; capacity `N / 60`; full-bag marker; cross-return items distinguished by `pickedAt` | discard | ✅ |
| **equipment** | The three equipped pieces + `Σflat`; comparison column (**desktop only**); "last submitted: N h ago"; unsaved marker | `equip` / `unequip` / `submit` | ✅ **read-only** |
| **attributes** | Four attributes + `unspentPoints` + `POINT_VALUE` ("every point +2"); reset button | `spendPoint` / `respec` | ✅ |
| **stance** | Three-way choice, always one selected; each stance labels the leg it feeds | `setStance` | ✅ |
| **essence** | Balance; dismantle; tier-up (**states that it does not raise armour penetration**); preview the derived result before spending | `dismantle` / `tierUp` | ✅ |
| **filter** | Three controls mapped to a bitmask; **always shows the current band**; the "band 0 + legendary = never drops" warning | `setFilter` | ✅ |
| **settings** | Two volume sliders + mute (**visible and persistent**) | `setVolume` / `setMuted` | ✅ |

### The phone boundary (art bible §7.3 conflict 2, already ruled)

**Only four things are available on phone**: read the return summary, open chests,
read the diagnosis report, and **submit a build already decided on desktop**.

**Therefore `equipment` is read-only on phone** — viewable, submittable, **not
editable**. **The reason is structural, not stylistic**: without the comparison
column there is nothing to judge against, so any change made there is a blind
change. The player can still see what is equipped and still submit.

> **This is stricter than the art bible's wording.** The art bible says phone gets
> "submit a build already decided on desktop"; it does not say allocation or
> stance may not be changed. The boundary drawn here is narrower for equipment
> only, because equipment is the one decision that **needs** the comparison
> column. Every other panel stays editable on phone.

### Boundary with 21 and 17

| Screen | Owner | 25's role |
|---|---|---|
| Return summary (two screens) | **21** (has a full UX spec) | renders only, defines nothing |
| Diagnosis screen | **17** (its UX spec is not written) | renders only, defines nothing |
| Boot-failure screen | **20** (no UX spec) | renders the `failure-message` pattern |

### What 25 does not own

- **No screen of its own.** 25 is the container and the seven panels; the
  three screens above belong to their systems.
- **No game values.** Every number is read from the snapshot (R6).
- **No save.** Open/close state never enters `session` (R4).

## Cross-References

| # | Reference | Content |
|---|---|---|
| **X1** | 8 equipment-and-statblock | `submittedBuild` is written only by `submit()`; 25 is its only caller |
| **X2** | 12 attribute-points E7 | The unsaved marker — 25 renders it: "changed without submitting is the same as not changed" |
| **X3** | 12's `respec` | **〔BLOCKED〕** the "one call returns every point" signature is not pinned (E3 / OQ1) |
| **X4** | 13 E6 | "Tier-up does not raise armour penetration" must be stated — 25 renders, never authors it |
| **X5** | 9's two required visible states | The band is always shown; band 0 + legendary filter = never drops |
| **X6** | 11's forbidden UI behaviours | Do not show a "loss after 30"; do not sort chest opening by rarity |
| **X7** | 19's full-bag marker | A continuous state; side-by-side may not hide it (E6) |
| **X8** | 20's "no auto-dismiss" | A failure notice must be dismissed by the player |
| **X9** | 21's `SummaryView` | 25 reads the contract, never `AbsenceOutcome` |
| **X10** | art bible §7.3 conflict 1 | **Undecided**: line height and maximum line width for long text — blocks 25's visual sign-off |
| **X11** | art bible §7.3 conflict 2 | Ruled: phone is the inbox, the comparison column is desktop-only |
| **X12** | 17's diagnosis screen | 25 renders the consumer side; **17 has no UX spec yet** |
| **X13** | 20's boot-failure screen | **No UX spec**; 25 only renders the `failure-message` pattern |
| **X14** | 30 audio-state-cues | **Undesigned**; the two sliders and mute belong to it |

## Acceptance Criteria

**Coverage map**: R1–R7 (seven rules) + F1–F3 (three formulas) + E1/E3/E5 (the
three decision-bearing edge cases). 22 criteria, five groups.

### Publish and state (R1, R2, R4, F1)

1. **GIVEN** a panel component, **WHEN** its import graph is inspected, **THEN**
   it **imports no state module**, only snapshot types. 〔Unit〕
2. **GIVEN** the player clicks "equip", **WHEN** the call is inspected, **THEN**
   only `equip()` was called and **no slice was assigned directly** (read-only
   proxy + spies). 〔Unit〕
3. **GIVEN** simulation advances at 60 Hz while rendering runs at 30 fps,
   **WHEN** observed for one second, **THEN** `publish` is called **no more often
   than one call per frame** (F1). 〔Unit〕
4. **GIVEN** a panel is opened, closed and reopened, **WHEN** the save is
   inspected, **THEN** the `session` slice is **unchanged** (R4). 〔Unit〕

### Layout (R3, R5, F2, F3, E1)

5. **GIVEN** a 1024 px viewport, **WHEN** bag and equipment are both open,
   **THEN** they sit side by side with each column `(1024 − 24) / 2 = 500` wide.
   〔UI〕
6. **GIVEN** the viewport is exactly 768 px, **WHEN** the layout is evaluated,
   **THEN** `layout == 'desktop'` and `pair` is reachable (the bound is
   inclusive). 〔Unit〕
7. **GIVEN** a 767 px viewport, **WHEN** the layout is evaluated, **THEN**
   `layout == 'phone'` and **no comparison-column element exists** (it is not
   merely hidden). 〔UI〕
8. **GIVEN** `pair` is open, **WHEN** the viewport shrinks to 767 px, **THEN**
   the bag closes, equipment stays, and the state becomes `phone-single` (E1).
   〔UI〕
9. **GIVEN** E1 has happened, **WHEN** the viewport returns to 1024 px,
   **THEN** the bag **does not reopen on its own**. 〔UI〕
10. **GIVEN** any combination of the knobs, **WHEN**
    `BREAKPOINT_PX >= 2 × PAIR_MIN_COLUMN_PX + GUTTER_PX` is evaluated,
    **THEN** the assertion holds; **if it fails, the build fails**. 〔Unit〕

### Phone boundary (R5)

11. **GIVEN** the equipment panel on phone, **WHEN** the player attempts to equip
    or unequip, **THEN** the control is unavailable (read-only) and the **submit
    button remains available**. 〔UI〕
12. **GIVEN** the phone layout, **WHEN** the panel list is evaluated, **THEN**
    the other six panels' write actions are **all available**. 〔UI〕

### Prohibitions (R7)

13. **GIVEN** two items with different values in the bag, **WHEN** the comparison
    column renders, **THEN** **no** "better / worse" badge, score, or automatic
    sort appears. 〔UI〕
14. **GIVEN** the attributes panel, **WHEN** `unspentPoints > 0`, **THEN** a `+`
    control exists and **no "recommended allocation"** text appears. 〔UI〕
15. **GIVEN** the attributes panel, **WHEN** reset is clicked, **THEN** **no
    confirmation dialog** appears. 〔UI〕
16. **GIVEN** the stance panel, **WHEN** the current stance is checked,
    **THEN** exactly one is selected and there is **no "none" option**. 〔Unit〕
17. **GIVEN** the essence panel, **WHEN** the tier-up control renders,
    **THEN** its copy states that tier-up **does not raise armour penetration**.
    〔UI〕
18. **GIVEN** the filter panel, **WHEN** it renders, **THEN** the current band is
    **continuously visible**, and when `lootBand == 0` with legendary selected
    the **never-drops warning** is shown. 〔UI〕
19. **GIVEN** the bag at 60/60 while `pair` is open, **WHEN** the full-bag marker
    is checked, **THEN** it is **still visible** (E6). 〔UI〕

### Edge cases (E2, E3, E5)

20. **GIVEN** a panel scrolled to the middle, **WHEN** one snapshot publishes,
    **THEN** `scrollTop` **is unchanged** (E2). 〔Unit〕
21. **GIVEN** system 12 has not yet exported "return every point in one call",
    **WHEN** the reset button renders, **THEN** it is **disabled with a visible
    reason** and **emits no** `spendPoint` call (E3). 〔Unit〕
22. **GIVEN** two identical items in the comparison column, **WHEN** the delta
    cells render, **THEN** each is `—` — **not `0`** and **not blank** (E5).
    〔Unit〕
23. **GIVEN** the player clicks submit, **WHEN** the UI feedback is inspected,
    **THEN** there is **only** a quiet "submitted" acknowledgement — **no**
    outcome prediction, **no** "stronger", **no** win probability (Pillar 5:
    the result lives in 15). 〔UI〕

## Open Questions

| # | Question | Owner | Blocks what |
|---|---|---|---|
| **OQ1** | Does system 12 export `respec()` as "one call returns every point"? | `lead-programmer` + 12 | **The Reset button is unusable** (E3) |
| **OQ2** | Four toolchain items (T1–T4) — TS 7 dual install, Vue plugin registration, tsconfig coverage, no UI engine reference | **`technical-director` + `devops-engineer`** | **25's first story cannot start** |
| **OQ3** | Line height and maximum line width for long text (art bible §7.3 conflict 1) | `art-director` | Visual sign-off on item descriptions and diagnosis notes |
| **OQ4** | Neither 17 nor 20 has a UX spec; 25 can only render their GDD semantics | `ux-designer` | Layout, focus and screen-reader semantics for those two screens |
| **OQ5** | 30 is undesigned, so the two volume sliders and the mute control have no implementer | `audio-director` + 30 | Delivery of the settings panel |
| **OQ6** | `BREAKPOINT_PX = 768` and `PAIR_MIN_COLUMN_PX = 372` have **zero margin**; moving either one alone breaks `pair` | `ui-programmer` | The invariant must be an assertion in code |
| **OQ7** | `PAIR_MIN_COLUMN_PX = 372` is **derived, not measured** — it assumes four fields fit above 14 px | `ux-designer` | Does not hold until measured on real hardware |
| **OQ8** | Does 25 need an English companion? (the project requires bilingual prose) | `ux-designer` | Pre-Production gate |

> **OQ2 is the only true blocker.** T2 means that today **there is no way to
> build a panel at all** — `@vitejs/plugin-vue` is installed but not registered,
> so a `.vue` file will not compile. That is a toolchain problem, not a design
> one, and it belongs to `technical-director`.
