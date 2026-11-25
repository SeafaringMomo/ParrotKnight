# Technical Preferences

<!-- project.yaml at the repo root is the machine-readable source of truth for
     engine, specialists, naming, performance, platform, and testing.framework.
     This file is the human-readable LEGACY FALLBACK: agents and skills resolve
     each key from project.yaml first and fall back here only when the
     project.yaml key is absent. /setup-engine dual-writes both.
     Forbidden patterns and allowed libraries are NOT migrated — they live only
     in this file. Populated by /setup-engine; updated as decisions are made. -->

## Engine & Language

- **Engine**: Web — Vite 8.3.4, TypeScript 7.0.2, Phaser 4.2.1
- **Language**: TypeScript
- **Rendering**: Phaser 4 (WebGL), Canvas fallback
- **Physics**: none (no physics library; movement and collision are the game's own)
- **Package manager**: yarn 1.22 (`yarn.lock`). `npm test` runs the test scripts;
  it does not manage dependencies
- **Installed, not yet wired**: Vue 3.5.46 + `@vitejs/plugin-vue` 6.0.11 (UI layer),
  Fastify 5.12.8 (REST backend). Neither is imported by game code yet

## Input & Platform

<!-- Written by /setup-engine. Read by /ux-design, /ux-review, /test-setup, /team-ui, and /dev-story -->
<!-- to scope interaction specs, test helpers, and implementation to the correct input methods. -->

- **Target Platforms**: Web (browser, on a server; phone and desktop browsers)
- **Input Methods**: Keyboard/Mouse, Touch
- **Primary Input**: Mouse (click-to-move) and touch; the game also runs itself
- **Gamepad Support**: None
- **Touch Support**: Partial (tap to open a chest and to move; not yet checked on hardware)
- **Platform Notes**: Runs in a browser. Mouse click on the floor moves the hero;
  the hero also walks on its own (idle). Attacks and skills fire automatically.
  UI panels (inventory, character, skill tree) are built with Vue, over the Phaser canvas

## Naming Conventions

- **Classes**: PascalCase (`GameHook`)
- **Variables**: camelCase (`newState()`)
- **Signals/Events**: `on<Event>` (`onChestOpened`)
- **Files**: kebab-case (`rules.ts`, `skill-tree.vue`)
- **Scenes/Prefabs**: snake_case (`dungeon_floor`)
- **Constants**: SCREAMING_SNAKE (`STEP`)

## Performance Budgets

- **Target Framerate**: 60 fps
- **Frame Budget**: 16.6 ms
- **Draw Calls**: [TO BE CONFIGURED — measured when the dungeon scene exists]
- **Memory Ceiling**: [TO BE CONFIGURED]

## Testing

- **Framework**: Vitest (unit, `tests/unit/`) and Playwright (integration,
  `tests/integration/`), both from the web scaffold
- **Minimum Coverage**: [TO BE CONFIGURED]
- **Required Tests**: Balance formulas (damage, drop rates, floor scaling),
  gameplay systems (combat, loot, inventory, skill tree), save/offline-progress maths

## Forbidden Patterns

<!-- Add patterns that should never appear in this project's codebase -->
- [None configured yet — add as architectural decisions are made]

## Allowed Libraries / Addons

<!-- Add approved third-party dependencies here -->
- Phaser 4.2.1 — the game view and loop
- Vue 3.5.46 — the UI layer (approved; wiring later)
- Fastify 5.12.8 — the REST backend (approved; wiring later)

## Architecture Decisions Log

<!-- Quick reference linking to full ADRs in docs/architecture/ -->
- [No ADRs yet — use /architecture-decision to create one]

## Engine Specialists

<!-- Written by /setup-engine when engine is configured. -->
<!-- Read by /code-review, /architecture-decision, /architecture-review, and team skills -->
<!-- to know which specialist to spawn for engine-specific validation. -->

- **Primary**: lead-programmer (Web has no engine specialist agent)
- **Language/Code Specialist**: lead-programmer (TypeScript review)
- **Shader Specialist**: lead-programmer (Phaser WebGL work)
- **UI Specialist**: lead-programmer (Vue and Phaser UI)
- **Additional Specialists**: [None — Web has no engine sub-specialists]
- **Routing Notes**: Web engine and API questions go to `lead-programmer`, checked
  against `docs/engine-reference/web/VERSION.md`. Gameplay mechanics go to
  `gameplay-programmer`; UI implementation to `ui-programmer`; the backend to
  `lead-programmer` until an ADR says otherwise.

### File Extension Routing

<!-- Skills use this table to select the right specialist per file type. -->
<!-- If a row says [TO BE CONFIGURED], fall back to Primary for that file type. -->

| File Extension / Type | Specialist to Spawn |
|-----------------------|---------------------|
| Game code (`.ts` in `src/game/`) | gameplay-programmer |
| Shader / material files | lead-programmer |
| UI / screen files (`.vue`, HUD) | ui-programmer |
| Scene / prefab / level files (scene data) | gameplay-programmer |
| Native extension / plugin files | lead-programmer |
| General architecture review | Primary |
