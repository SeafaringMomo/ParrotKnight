# ADR-0001: A Vue DOM overlay as the panel layer, with snapshots in and intent out

## Status

Accepted

> **Who may move this to `Accepted`: the user, or `technical-director` on the
> user's explicit confirmation.** This ADR was drafted during system 25's design
> review on 2026-12-24 and has not been accepted.

## Date

2026-12-24

## Last Verified

2026-12-29

## Decision Makers

Drafted from system 25's full design review (7 specialists + `creative-director`
synthesis). Approval rests with the user / `technical-director`.

## Summary

The game needs seven player-facing panels above a Phaser canvas, and Phaser cannot
draw them. This ADR decides that the panels are a **Vue 3 DOM overlay** over the
canvas, and that the boundary between them and the rules is a one-way publish of
**immutable snapshots** down and **pure function calls** back up — a panel never
reads or writes `GameState`. It also records the three consequences that decision
forces: the project's first build-gate change (`.vue` did not compile at all), a
single shared responsive breakpoint, and a keyboard-capture gate.

## Engine Compatibility

| Field | Value |
|-------|-------|
| **Engine** | Web — Vite 8.3.4, TypeScript 7.0.2, Phaser 4.2.1, Vue 3.5.46, `@vitejs/plugin-vue` 6.0.11 |
| **Domain** | UI (with Input) |
| **Layer** | Presentation |
| **Knowledge Risk** | HIGH — Phaser 4 and Vue/DOM-over-canvas are both post-cutoff; `docs/engine-reference/web/vue.md` is new and the canvas↔DOM focus behaviour is **NOT SOURCEABLE** |
| **References Consulted** | `docs/engine-reference/web/VERSION.md`, `vue.md`, `phaser.md`, `breaking-changes.md`; `design/ux/interaction-patterns.md` (`focus-trap`); `design/art/art-bible.md` §2.3 state 6 and §7.3 |
| **Post-Cutoff APIs Used** | Vue 3.5 reactivity (`shallowRef`); Vite 8's Rolldown/Oxc pipeline; `@vitejs/plugin-vue` 6 under Vite 8 |
| **Verification Required** | (1) canvas↔DOM focus order must be **measured** — `interaction-patterns.md:726` marks it NOT SOURCEABLE; (2) single-file build with an SFC is verified once (`vue.md`) and must be re-verified when Vue or the singlefile plugin moves |

## ADR Dependencies

| Field | Value |
|-------|-------|
| **Depends On** | None (this is the project's first ADR) |
| **Enables** | A future ADR for the save/snapshot envelope at the presentation boundary; `/create-epics` for the UI layer |
| **Blocks** | System 25's first story (epic cannot start until this is Accepted) |
| **Ordering Note** | The build-gate fix (T2/T3) is already applied and conversely depends on this decision being right — if the overlay is rejected, those config changes are reverted. |

## Context

### Problem Statement

System 25 owns every panel the player acts through: bag, equipment, attributes,
stance, essence, loot filter, settings — plus the submit button that Pillar 4 and
Pillar 5 depend on. Phaser's own UI is not adequate for seven dense, scrollable,
keyboard-navigable panels, and the art bible requires precise typographic
alignment (same affix on the same y axis, monospace right-aligned deltas) that a
canvas-drawn UI makes fragile. A real DOM is the obvious substrate — but a DOM
over a canvas raises three questions that had never been written down: who owns
game state at the boundary, how the two input systems coexist, and how one
responsive layout is chosen.

### Current State

- Phaser owns the canvas and a `window` keydown listener in `src/main.ts`.
- `vue` and `@vitejs/plugin-vue` were installed as dependencies but **wired to
  nothing** — no plugin registration, no `.vue` shim, no Vue reference page.
- `docs/architecture/` contained no ADRs at all.
- The design review found that a `.vue` file could not compile, let alone be
  type-checked.

### Constraints

- **Vite 8 / TypeScript 7**: `tsc` cannot parse SFCs, and every build script
  begins `tsc --noEmit`.
- **Offline determinism**: system 18 requires that online and offline produce
  identical results; any UI path that mutated state directly would let them
  diverge.
- **Pillar 2**: the world keeps simulating while a panel is open — a panel is not
  a pause.
- **Art bible §7.3 conflict 2**: phone is an inbox, not a smaller desktop.

### Requirements

- Seven panels sharing one snapshot channel.
- A panel must never read or write `GameState` directly.
- One breakpoint for the whole project, not one per screen.
- Keyboard input routed to the panel first, world second, with pause still
  reachable.

## Decision

**Use a Vue 3 DOM overlay above the Phaser canvas. Data crosses the boundary as
immutable snapshots published downward; player intent crosses as calls into
upstream pure functions upward. A panel holds no game state.**

### Architecture Diagram

```
upstream pure functions (8/9/11/12/13/14/17/19/21)
        │ return a new SliceMap (unchanged slices passed through by reference)
        ▼
  throttled publisher  ── shallowRef, one rAF callback, MIN_PUBLISH_MS latch
        │ publish(snapshot)
        ▼
  Vue panel components (seven)  ── read snapshot only, never GameState
        │ player click / key
        ▼
  intent → upstream pure function → new SliceMap → back to the top

  uiCapture gate ── while a panel is open, window keydown is not consumed by the
                    world; the panel receives Space, arrows and Escape
```

### Key Interfaces

```ts
// Downward: the only thing a panel may read.
interface SliceMap { /* one immutable slice object per upstream system */ }
publish(snapshot: SliceMap): void;   // unchanged slices keep object identity

// Upward: a click calls one of these; the UI writes no slice.
equip(state, slot, item);  unequip(state, slot);  submit(state, now);   // 8
spendPoint(state, attr);   respec(state);                              // 12
// 〔BLOCKED〕 stance setter (14), dismantle (13+19), discard (19),
//            filter writer (19), forge preview (13) — no export exists yet

// Input gate (implemented, src/main.ts + src/hook.ts).
window.game.uiCapture: boolean;   // true while a panel owns the keyboard
```

### Implementation Guidelines

- A panel **must never** import `src/game/state/` or assign a slice. It reads the
  snapshot.
- A publish **must** pass unchanged slices through by reference; a rebuilt-but-
  deep-equal slice is a bug (`shallowRef` tracks by `===`).
- A panel **must never** compute a game value. Formatting only. The one exception
  is a preview produced by a **named upstream pure function**.
- `uiCapture` **must** be set while any panel is open, and the world **must keep
  simulating** — capture silences input, not the simulation.
- `P` **must** remain reachable while a panel is open, or pause is lost
  (`accessibility-requirements.md` asserts "pause anywhere").
- Panel state **must not** enter the `session` slice.
- `BREAKPOINT_PX` **must** be one shared constant; no screen may hardcode a
  number.

## Alternatives Considered

### Alternative 1: Draw the panels in Phaser

- **Description**: Use Phaser `Text`/`Container`/`Graphics` for all seven panels.
- **Pros**: One rendering stack; no build-gate change; no DOM/canvas focus seam.
- **Cons**: No native scrolling, no accessible DOM semantics (`role`, `aria-*`),
  no browser zoom reflow, and text alignment at the precision the art bible wants
  is labour-intensive. Every panel becomes custom hit-testing.
- **Estimated Effort**: Higher for seven panels with a 60-cell grid.
- **Rejection Reason**: The accessibility file targets Standard tier and requires
  the panels to be reachable and readable; a canvas UI cannot provide DOM
  semantics, and the game's only interactive surface would be invisible to assistive
  tech.

### Alternative 2: Vue renderer drawing into the canvas (no DOM)

- **Description**: Keep one rendering target but drive it from Vue.
- **Pros**: One stack, Vue's reactivity reused.
- **Cons**: Still no DOM semantics or accessibility; adds a renderer dependency;
  no real benefit over either pure option.
- **Estimated Effort**: Medium.
- **Rejection Reason**: Gets the costs of both alternatives and the benefits of
  neither.

### Alternative 3: Separate HTML screens, no shared channel

- **Description**: Each panel a standalone page, navigated by links.
- **Pros**: Simplest per panel.
- **Cons**: Loses the live world behind the panel (Pillar 2); no shared snapshot;
  each screen would re-derive state.
- **Estimated Effort**: Lower per panel, much higher to keep consistent.
- **Rejection Reason**: A panel must overlay a **simulating** world, which rules
  out page navigation.

## Consequences

### Positive

- Native DOM gives accessibility, zoom reflow, scrolling and text alignment for
  free.
- "Snapshots in, intent out" makes the online/offline divergence that system 18
  prevents **structurally impossible** from the UI side.
- The seven panels share one publish channel, one breakpoint, one keyboard gate.

### Negative

- The project takes on a build-gate change (`.vue` needed a plugin and a shim).
- A DOM-over-canvas focus seam exists that **nobody has measured** — the single
  biggest unknown in this ADR.
- Two rendering stacks (Phaser + DOM) must be kept visually consistent; the art
  bible is the arbiter.

### Neutral

- Vue 3.5 + Vite 8 is a supported combination; no exotic versions.
- SFC type-checking (`vue-tsc`) is **not** set up — a `.vue` file's own type
  errors do not fail CI yet.

## Risks

| Risk | Mitigation |
|---|---|
| **Canvas↔DOM focus is NOT SOURCEABLE** — focus may leak into or out of the canvas | A dedicated measurement spike **before** the panels are built; a Playwright test asserts focus never enters the canvas |
| A panel rebuilds the map each publish, re-rendering all seven at 60 Hz | R1's reference-identity rule + a `===` assertion in unit tests |
| Two breakpoints appear (25's 800 vs 21's 768) | `BREAKPOINT_PX` is one constant; 21 must adopt it (25's X15) |
| `uiCapture` swallows pause | `P` stays a world shortcut; capture does not consume the panel's own keys |
| Build-gate fix is reverted by a later refactor | `vue.md` records exactly what was changed and why |

## GDD Requirements Addressed

| GDD System | Requirement | How This ADR Addresses It |
|------------|-------------|--------------------------|
| `vue-panels.md` (25) | R1 — a panel holds a snapshot reference, never `GameState` | The publisher + `SliceMap` channel is the mechanism; snapshot is the only readable surface |
| `vue-panels.md` (25) | R2 — intent goes through pure functions; the UI writes no slice | The upward half of the channel; the interface list is the contract |
| `vue-panels.md` (25) | R5 / F2 — two layouts, one breakpoint | `BREAKPOINT_PX` is a single shared constant; DOM makes media queries native |
| `vue-panels.md` (25) | R8 / R10 — phone read-only except submit; panel key handling precedes world | `uiCapture` gate; DOM panels declare their own key handling |
| `offline-simulation.md` (18) | Online and offline must produce identical results | The UI can only call pure functions, so it cannot introduce divergence |
| `equipment-and-statblock.md` (8) | `submittedBuild` written only by `submit()` | `submit(state, now)` is on the upward interface; the UI never freezes the snapshot itself |

## Performance Implications

- **CPU**: One publish per rendered frame at most (`MIN_PUBLISH_MS` latch); the
  per-publish cost is bounded by reference identity, not by the number of panels.
- **Memory**: Vue runtime inlined (~60 kB gzipped with a trivial component, per
  `vue.md`'s single-file probe).
- **Load Time**: The existing single-file build grew by the Vue runtime; measured
  at 63.8 kB for a trivial SFC probe.
- **Network**: None — the game ships as one inlined HTML file.

## Migration Plan

1. **Done 2026-12-24**: register `vue()` in `vite.config.ts`; add
   `src/shims-vue.d.ts`; verified a `.vue` compiles into the single-file build.
2. **Done 2026-12-24**: `uiCapture` gate in `src/main.ts` + `src/hook.ts`, with a
   Playwright regression test watched failing first.
3. **Blocked**: the five missing upstream write functions (25's OQ11).
4. **Blocked**: canvas↔DOM focus spike (25's OQ2/T4 measurement).
5. Build the seven panels against the snapshot channel.

**Rollback plan**: revert `vite.config.ts`, delete `src/shims-vue.d.ts`, revert
`src/main.ts`/`src/hook.ts` and delete `tests/integration/ui-capture.spec.ts`.
Backups of all four source files were taken during the change; the game still
builds and all 66 unit and 4 integration tests pass without the DOM layer.

## Validation Criteria

- A `.vue` file compiles into a single self-contained `index.html` (verified
  2026-12-24).
- All build scripts (`build`, `build:single`, `smoke`) pass with a `.vue` in the
  import graph (verified).
- Focus never enters the canvas while a panel is open (**not yet measured**).
- No panel imports the state module (unit test, when panels exist).
- The world advances while a panel is open (`ui-capture.spec.ts`, verified).

## Related

- **Supersedes**: none — first ADR.
- **Related design docs**: `design/gdd/vue-panels.md`,
  `design/ux/interaction-patterns.md`, `design/accessibility-requirements.md`,
  `design/art/art-bible.md` §2.3/§7.3.
- **Engine reference**: `docs/engine-reference/web/vue.md` (new),
  `VERSION.md`, `breaking-changes.md`.
- **Code**: `vite.config.ts`, `src/shims-vue.d.ts`, `src/main.ts`,
  `src/hook.ts`, `tests/integration/ui-capture.spec.ts`.
