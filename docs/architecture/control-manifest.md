# Control Manifest

> **Engine**: Web — Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1 / Vue 3.5.46
> **Last Updated**: 2026-12-29
> **Manifest Version**: 2026-12-29
> **ADRs Covered**: ADR-0001, ADR-0002, ADR-0003
> **Status**: Active — regenerate with `/create-control-manifest update` when ADRs change

`Manifest Version` is the date this manifest was generated. Stories embed it when they are written, and `/story-readiness` compares a story's version with this one to find stories written against old rules. It always equals `Last Updated`: the same date, for different readers.

This manifest is a programmer's quick reference taken from the Accepted ADRs, the technical preferences and the engine reference docs. For the reason behind a rule, read its ADR.

---

## Foundation Layer Rules

*Applies to: save/load, the RNG source, engine start-up*

### Required Patterns
- **`hash32(seed, domain, subject, index)` is a pure, stateless, all-integer function** — four uint32 inputs, `Math.imul`/`>>>` only — source: ADR-0002
- **Every counter-based function validates its inputs on entry** — each must pass `isUint32`, else throw `RangeError('rng-input-not-uint32')` — source: ADR-0002
- **`allocEvent(cursor) → {eventId, nextCursor}` is the only mutation of `cursor`** — an ordinal is never reused; a rollback does not return it — source: ADR-0002
- **`RNG_DOMAIN` is a build-time closed set, contiguous from 0** (`GENERIC:0, LOOT:1, ENCOUNTER:2, CHEST:3`); an unregistered domain throws `unknown-rng-domain` — source: ADR-0002
- **`makeRng(seed)` stays**, a parallel stream tool for one-shot derivation (not replaced by the counter-based source) — source: ADR-0002
- **A cross-tick-rate replay must refuse** on `meta.tickHz` mismatch; an absent `tickHz` must also refuse, never default-allow — source: ADR-0002
- **Save envelope is exactly four keys** (`schemaVersion`, `sliceVersions`, `slices`, `meta`); `meta` has five fields (`savedAt`, `gameBuild`, `tickHz`, `seed`, `affixAlgoVersion`); `SLICE_KEYS` is a closed set — source: ADR-0003
- **`createRegistry` returns a named failure**, never throws at module load (`duplicate-slice-key` / `invalid-slice-key` / `invalid-migration-key`) — source: ADR-0003
- **Decode is a fixed six-stage pipeline**, and the envelope chain runs **before** the registry check (so a slice rename works) — source: ADR-0003
- **Every failure is a named value carrying `raw`**, and a failure **writes nothing** (memory and disk unchanged) — source: ADR-0003
- **`CURRENT` is monotone non-decreasing** — a rollback that lowers it locks out every player; this is a deployment constraint — source: ADR-0003

### Forbidden Approaches
- **Never call `Math.random` or read the clock** inside any RNG function — source: ADR-0002
- **Never advance by one per draw** (Alternative 1) — any retry or skipped branch shifts every later value (measured: `affixSeed` 2266099036 → 1508321999) — source: ADR-0002
- **Never put an `rng` parameter into a boss or floor-combat signature** (`resolveBoss`, `resolveFloorCombat`) — C-1 is enforced by the type system — source: ADR-0002
- **Never wrap `cursor` at `0xFFFFFFFF`** — throw `rng-cursor-exhausted` — source: ADR-0002
- **Never let the envelope read or write a slice's internal fields** — it moves data, it does not interpret it — source: ADR-0003
- **Never persist `-0`** (normalise it in the slice's `parse`) — `toStrictEqual` distinguishes it — source: ADR-0003
- **Never treat an absent `meta` field as a lax default** — it is invalid — source: ADR-0003

### Performance Guardrails
- **RNG**: `hash32` ≈ 15 integer ops; state is one uint32 — source: ADR-0002
- **Save write**: `encode + setItem ≤ 2 ms p99` at bag full — source: ADR-0003
- **Save size**: ≈ 4,421 code units at bag full = 0.084% of quota — source: ADR-0003
- **Load**: parse ≈ 0.43 ms + migrate ≈ 0.05 ms, full bag — source: ADR-0003

---

## Core Layer Rules

*Applies to: core gameplay loop, main player systems, physics, collision*

No Accepted ADR governs this layer yet. (ADR-0002 and ADR-0003 are Foundation; ADR-0001 is Presentation.)

---

## Feature Layer Rules

*Applies to: secondary mechanics, AI systems, secondary features*

No Accepted ADR governs this layer yet.

---

## Presentation Layer Rules

*Applies to: rendering, audio, UI, VFX, shaders, animations*

### Required Patterns
- **A panel reads a snapshot and never `GameState`** — a component that imports the state module is a bug — source: ADR-0001
- **A publish passes unchanged slices through by reference** — a rebuilt-but-deep-equal slice is a bug (`shallowRef` tracks by `===`) — source: ADR-0001
- **A panel computes no game value; it only formats** — the one exception is a preview produced by a **named upstream pure function** — source: ADR-0001
- **`uiCapture` is set while any panel is open**, and the world **keeps simulating** — capture silences input, not the simulation — source: ADR-0001
- **`P` stays reachable while a panel is open**, or pause is lost — source: ADR-0001
- **Panel open/close state never enters the `session` slice** — source: ADR-0001

### Forbidden Approaches
- **Never draw the panels in Phaser** (Alternative 1) — fails the Standard accessibility tier — source: ADR-0001
- **Never have Vue render into / drive the canvas** (Alternative 2, which keeps one target rather than two) — source: ADR-0001
- **Never use separate HTML pages per panel** (Alternative 3) — a panel must overlay a **simulating** world — source: ADR-0001

### Performance Guardrails
- **Publishing**: at most one publish per rendered frame (`MIN_PUBLISH_MS` latch); not a rate floor — source: ADR-0001
- *Informational, not a budget*: Vue runtime inlined ≈ 60 kB gzipped; the single-file build grew by ≈ 63.8 kB — measurements, not limits — source: ADR-0001

---

## Global Rules (All Layers)

### Naming Conventions
| Element | Convention | Example | Source |
|---------|-----------|---------|--------|
| Classes | PascalCase | `GameHook` | `naming.classes` in project.yaml |
| Variables | camelCase | `newState()` | `naming.variables` in project.yaml |
| Signals/Events | `on_event_name` | `on_chest_opened` | `naming.signals` in project.yaml |
| Files | kebab-case | `rules.ts`, `skill-tree.vue` | `naming.files` in project.yaml |
| Constants | SCREAMING_SNAKE | `STEP` | `naming.constants` in project.yaml |

### Performance Budgets
| Target | Value | Source |
|--------|-------|--------|
| Framerate | 60 fps | `technical-preferences.md` (no `performance:` block in project.yaml) |
| Frame budget | 16.6 ms | `technical-preferences.md` |
| Draw calls | **[TO BE CONFIGURED — measured when the dungeon scene exists]** — a gap, not a budget | `technical-preferences.md` |
| Memory ceiling | **[TO BE CONFIGURED]** — a gap, not a budget | `technical-preferences.md` |

### Approved Libraries / Addons
- **Phaser 4.2.1** — the game view and loop — source: `technical-preferences.md`
- **Vue 3.5.46** — the UI layer (approved; wiring later) — source: `technical-preferences.md`
- **Fastify 5.12.8** — the REST backend (approved; installed, **not yet wired**, no ADR) — source: `technical-preferences.md`

### Forbidden APIs (Web — Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1)
These are deprecated or unverified for the pinned toolchain. From
`docs/engine-reference/web/deprecated-apis.md`; the Phaser 4 and Toolchain tables.

**Phaser 4** (11 rows):
- Canvas renderer → use the WebGL renderer
- Pipelines, `setPipeline()`, custom `WebGLPipeline` → a render node (`RenderConfig#renderNodes`)
- `sprite.setPipeline('Light2D')` → `sprite.setLighting(true)`
- `preFX`, `postFX` → `obj.filters.internal` / `obj.filters.external`
- `BitmapMask`, `setMask(mask)` → `sprite.filters.internal.addMask(maskObject)`
- `setTintFill(c)`, `tintFill` → `setTint(c).setTintMode(Phaser.TintModes.FILL)`
- `Phaser.Geom.Point` → `Phaser.Math.Vector2`
- `Phaser.Math.TAU` as π/2, `PI2` → `PI_OVER_2` (π/2); `TAU` is now 2π
- `Phaser.Structs.Set` / `Map` → native `Set` / `Map`
- `Mesh`, `Plane`, Camera3D, Layer3D → removed (4.2 adds a 2D `Mesh2D`)
- Facebook plugin, `phaser-ie9.js`, `Create.GenerateTexture` → removed

**Toolchain** (17 rows — this is the most applicable table; the versions are what `package.json` pins):
- `splitVendorChunkPlugin`, Sass legacy API → removed (Vite 7)
- `build.rollupOptions`, `worker.rollupOptions` → `build.rolldownOptions`, `worker.rolldownOptions` (Vite 8)
- `esbuild: {…}` → `oxc: {…}` (Vite 8)
- `optimizeDeps.esbuildOptions` → `optimizeDeps.rolldownOptions` (Vite 8)
- `build.minify: 'esbuild'` → Oxc, the default (Vite 8)
- `output.manualChunks` → Rolldown `codeSplitting` (Vite 8)
- `transformWithEsbuild` → `transformWithOxc` (Vite 8)
- `server.hmr` WebSocket options (`protocol`, `host`, `port`, …) → `server.ws` (Vite 8.1)
- **`moduleResolution: node`/`node10`/`classic` → `bundler` or `nodenext`** (TypeScript 6; **an error in 7.0**; `tsconfig.json` already uses `bundler`)
- **`baseUrl` → `paths` relative to the project root** (TypeScript 6; **an error in 7.0**; not used here)
- `import … asserts {…}` → `import … with {…}` (TypeScript 6; an error in 7.0)
- Vitest `workspace` → `projects` in `vitest.config.ts` (Vitest 4)
- Vitest `maxThreads` / `maxForks` → `maxWorkers` (Vitest 4)
- `test(name, fn, { … })` options as third argument → `test(name, { … }, fn)` (Vitest 4)
- `test.sequential`, `describe.sequential` → removed (Vitest 5)
- Playwright `page.accessibility` → Axe (1.57)
- Playwright `videosPath` / `videoSize` → `recordVideo` (1.60)

### Required Patterns (web, from current-best-practices.md)
- **Hi-DPI canvas**: set `canvas.width`/`height` from CSS size × `devicePixelRatio` and scale drawing by the same factor, or it is blurry on high-density screens; re-measure on resize with `ResizeObserver` (`devicePixelContentBoxSize` has no Safari support — fall back to `contentBoxSize` × `devicePixelRatio`) — source: `current-best-practices.md`
- **Audio start**: unlock the `AudioContext` from `pointerup`, `click` or `keydown` (a touch `pointerdown` does **not** count) — source: `current-best-practices.md`
- **Pointer input**: use Pointer Events, not separate mouse/touch handlers; `touch-action: none` on the canvas — source: `current-best-practices.md`
- **Keyboard**: movement reads `KeyboardEvent.code`; text entry and shown key names read `key` — source: `current-best-practices.md`
- **Hidden tab**: clamp the first frame's large delta and pause on `visibilitychange` — source: `current-best-practices.md`
- **Single-file build**: assets must be imported in code so they inline (the plugin does not inline `public/`); `base: './'` makes the folder build work from any path — source: `current-best-practices.md`

### Cross-Cutting Constraints
- **The game must be replayable: the same save and the same seed produce the same drops** — the Foundation RNG rules (ADR-0002) and the envelope round-trip guard (ADR-0003) are the two halves of it — source: ADR-0002, ADR-0003
- **The UI never owns game state** — snapshots in, intent out (ADR-0001); this is why the `session` slice excludes panel state — source: ADR-0001

### Unresolved
- **Names: `on_event_name` vs `on<Event>`.** `project.yaml`'s `naming.signals: on_event_name` is primary (ADR dictionary fallback applies only to absent keys), so the rule above reads `on_event_name`; `.claude/docs/technical-preferences.md` says `on<Event>` / `onChestOpened`. No event emitter exists in `src/` yet, so nothing has tested this. **Resolve before the first event, not by choosing one silently.**
- **Draw calls and memory ceiling** are `[TO BE CONFIGURED]` (no `performance:` block in `project.yaml`); measured when the dungeon scene exists. Copied with the marker preserved, not invented.
- **three.js and PixiJS deprecated-API tables are omitted**: neither is in `package.json`, `vite.config.ts` or any import, so a rule nobody's dependency can violate is noise. Not a gap in coverage — a scope decision.
