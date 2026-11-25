# Project Stage Analysis

**Date**: 2026-11-23
**Stage**: Concept
**Stage Confidence**: CONCERNS — the stage table's Pre-Production row technically matches, but only through the scaffold (see Stage Classification Rationale)
**Analysis Scope**: Full project

## Completeness Overview
- Design: 0% (0 docs; `design/` holds only `CLAUDE.md` and an empty `registry/entities.yaml` with 0 entries)
- Code: ~8% (3 TypeScript source files, 289 lines — all scaffold: a title screen and a moving square. No game system from 地牢行者 is implemented)
- Architecture: 0% (0 ADRs; `docs/architecture/` holds only `tr-registry.yaml`)
- Production: 0% (no sprints, no milestones, no epics, no stories; `production/` holds `stage.txt` and session logs only)
- Tests: ~15% (2 test files, 5 cases, all passing — but they test the scaffold's square-movement rules, not any mechanic of 地牢行者)

## Stage Classification Rationale

**Configured stage**: `Concept` (`project.stage` in `project.yaml`, agreeing with `production/stage.txt`)

**Observed stage**: `Concept`

**Indicators found**
- No `design/gdd/game-concept.md`, no `design/gdd/systems-index.md`, no `design/art/art-bible.md`.
- `engine-setup` is the one Concept-phase step that is PRESENT (`engine.name: "Web"` in `project.yaml`).
- Code root `src/` holds 3 source files, well under the Production threshold of 10.
- 0 ADRs, 0 epics, 0 stories, 0 sprint plans, 0 UX specs.

**The ambiguity, named**
The stage table's Pre-Production row reads "Engine configured, code root has <10 source files" — and that literally matches this project: the engine *is* configured and `src/` *does* hold 3 files. The match is satisfied by the web scaffold alone, however. Every artifact Pre-Production *requires* is absent: no GDDs, no architecture document, no three Foundation ADRs, no control manifest, no accessibility doc, no interaction patterns, no UX specs, no epics, no stories, no sprint plan. A project cannot be in Pre-Production with none of those on disk.

The Concept classification is therefore the honest one, and the Pre-Production row firing is the ambiguity that makes the confidence CONCERNS rather than PASS. It is also a warning worth keeping: **scaffold code reads as "a game exists" to a heuristic, and this project's scaffold is not 地牢行者.**

`artifact-check.sh` reported **25 of 49 catalogued steps as NO_CHECK** — completion not automatically detectable. Existence checks cover about half the ladder and nothing about quality; the rows above should be read with that bound in mind.

## Gaps Identified

Ordered by what unblocks the most. Each carries the question the gap asks.

1. **No `design/gdd/game-concept.md`.** The full concept exists only in this conversation: 2.5D isometric idle dungeon, auto-pathfinding and auto-combat, four-tier gear (white/yellow/purple/red), four armour slots plus two rings and a necklace, red health and blue mana, per-level attribute and skill points, three chest tiers plus boss chests, a boss every 5 floors, floors 1–100 sharing one scene file, offline progress, and a Fastify + Phaser + Vue + TypeScript stack. None of it is on disk, so nothing downstream can read it and nothing can be changed in one place.
   *Question: is this concept settled in your head, or does it still exist only in this chat?* If settled, `/brainstorm` writes it down from these answers rather than starting over.

2. **No `design/art/art-bible.md`.** The look was answered in conversation (torch-lit low-poly stone corridors, only the light pools lit, rarity colours white/yellow/purple/red) but is not written anywhere.
   *Question: write the art bible now, or after the prototype so you are choosing a look from a picture rather than a sentence?*

3. **No `design/gdd/systems-index.md`.** At least eight systems are implied: gear, attributes, skills, inventory, chests, floor progression, combat, offline progress.
   *Question: decompose into a systems map first, then write one GDD per system?* This is the prerequisite for the Systems Design phase.

4. **The code in `src/` is scaffold, not the game.** `src/main.ts` draws a title and a square; `src/game/rules.ts` is that square's movement rules; `src/hook.ts` is the check harness.
   *Question: replace the scaffold's game, or keep its structure and grow 地牢行者 inside it?* Note that the scaffold is the starting point of a web project, not a prototype of this game.

5. **No ADRs, though several technical decisions are already made.** yarn over npm (forced by `yarn import` refusing npm's lockfile v3); Phaser 4 over plain Canvas; Vue for the UI layer; Fastify for the REST backend; Node 24 rather than the Node 26 that was asked for.
   *Question: record these as ADRs now?* At `full`, three Foundation-layer ADRs are a required step.

6. **The 5 tests test the scaffold, not the game.** `tests/unit/rules.test.ts` and `tests/integration/boot.spec.ts` will keep passing regardless of what 地牢行者 becomes, because they assert on square movement.
   *Question: keep them as a boot smoke check, or replace them when the first real mechanic lands?*

7. **No CI workflow.** `.github/workflows/` does not exist.
   *Question: set it up now, or wait until there are meaningful tests to run?*

## Recommended Next Steps

1. **`/brainstorm`** — write `design/gdd/game-concept.md` from the answers already given in this conversation. This unblocks the other two Concept-phase requirements (art bible, systems map) and gives the design one place to change.
2. **`/art-bible`** — commit the light-pool palette, rarity colours and isometric proportions. May reasonably wait until after a prototype.
3. **`/map-systems`** — decompose into eight-plus systems, order their dependencies. Prerequisite for per-system GDDs.
4. **`/architecture-decision`** — record the yarn / Phaser / Vue / Fastify / Node-24 decisions as Foundation ADRs.
5. **`/test-setup`** — add the CI workflow and the tests README.

**An alternative route.** Everything above is the `full`-tier document path. If seeing the game run matters more right now, **`/prototype`** is the first step of the main path: it builds a playable browser game directly from the description in this conversation and writes no design documents. Both routes are valid; the choice is between making it *written* and making it *playable* first.

## Follow-Up Skills to Run

- `/brainstorm` — concept document (gap 1)
- `/art-bible` — visual identity (gap 2)
- `/map-systems` — systems decomposition (gap 3)
- `/architecture-decision` — ADRs for the decisions already made (gap 5)
- `/test-setup` — CI workflow (gap 7)
- `/prototype` — the main-path alternative, if playable-first is preferred

## Appendix: File Counts by Directory

```
design/
  gdd/           0 files
  narrative/     0 files (directory absent)
  levels/        0 files (directory absent)
  art/           0 files (directory absent)
  registry/      1 file (entities.yaml, 0 registered entries, template only)

src/             3 source files, 289 lines (scaffold: main.ts, hook.ts, game/rules.ts)
  core/          0
  gameplay/      1 (game/rules.ts — scaffold movement rules)
  ai/            0
  networking/    0
  ui/            0

docs/
  architecture/  0 ADRs

production/
  sprints/       0 plans
  milestones/    0 definitions
  epics/         0
  qa/evidence/   1 file (setup-engine-web/01-title.png)

tests/
  unit/          1 file (rules.test.ts — scaffold)
  integration/   1 file (boot.spec.ts — scaffold)

prototypes/      0

.github/workflows/  0
```

## Evidence on Disk

- `production/qa/evidence/setup-engine-web/01-title.png` — the title screen, first retained evidence. Shows the game name 地牢行者, the controls (Arrows/P/M), and `Enter to start`.
- Build: `yarn build` passes (type check plus Vite build).
- Tests: 5 of 5 pass (`yarn test`), scaffold tests only.
