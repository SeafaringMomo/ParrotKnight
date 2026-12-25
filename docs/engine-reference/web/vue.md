# Vue 3 — What to Know Before Writing Panels

Last verified: 2026-12-24 | Pinned: `vue` 3.5.46, `@vitejs/plugin-vue` 6.0.11

This page exists because `VERSION.md` pinned the toolchain but carried **no Vue
entry at all** — no version row, no breaking-changes note, nothing a programmer
could check a Vue API against. System 25 (vue-panels) is the first system that
compiles `.vue` files, so the gap was about to be discovered the expensive way.

**Grades:** **[S]** sourced — read in the named primary source on the date
above, or **executed against this repo**; **[J]** judgment.

## The two things that were actually broken

Both were verified by running the repo's own commands, not by reading.

| Problem | Was | Now |
|---|---|---|
| `.vue` files did not compile at all | `vite.config.ts` registered no Vue plugin, so `yarn dev` could not serve one | `plugins: [vue(), ...(mode === 'single' ? [viteSingleFile()] : [])]` **[S]** |
| `yarn build` failed *before* Vite ran | every build script begins `tsc --noEmit`, and `tsc` cannot parse `.vue` → **TS2307** on the first import | `src/shims-vue.d.ts` declares `*.vue` **[S]** |

**Plugin order does not matter.** `vite-plugin-singlefile` registers
`enforce: 'post'`, so it always runs after Vue's transform. Verified by building
a `.vue` component into a single self-contained `index.html` — the Vue runtime,
the compiled template and the `<style scoped>` CSS (`data-v-…` selectors)
all inlined into one file, 63.8 kB, no external `src` or `href` **[S]**.

## TypeScript 7 and Vue

**Compiling `.vue` does not need TypeScript 6.** `@vue/compiler-sfc` 3.5.46
compiles SFCs — including `defineProps<{ … }>()` type-based props — under the
installed TypeScript **7.0.2**, because Vite strips types and never runs the
TypeScript checker over them **[S]** (executed against this repo).

`breaking-changes.md` recommends a dual install for "Vue/Svelte/Astro/MDX
tooling" **[S]**. That sentence is about **`vue-tsc`**, which *does* need the
TypeScript JavaScript API that 7.0 removed. **`vue-tsc` is not installed here.**
So:

| Task | Needs | Status |
|---|---|---|
| Vite compiles a `.vue` file | `vue` + `@vitejs/plugin-vue` | ✅ works on TS 7.0.2 |
| `tsc --noEmit` accepts `import X from './X.vue'` | the `*.vue` shim | ✅ `src/shims-vue.d.ts` |
| **Type-check the internals of an SFC** | `vue-tsc` + TS 6.0 | ❌ **not set up** — a `.vue` file's own type errors are invisible to CI until this is added |

The shim declares module *shape* only (`DefineComponent`), so a panel's template
mistakes and prop-type errors do **not** fail the build yet. That is a known gap,
not a satisfied requirement.

## Versions and peer ranges

**[S]** — read from each package's `package.json` in this repo:

| Package | Installed | Peer range it declares |
|---|---|---|
| `vue` | 3.5.46 | — |
| `@vitejs/plugin-vue` | 6.0.11 | `vite: ^5 \|\| ^6 \|\| ^7 \|\| ^8`, `vue: ^3.2.25 \|\| ^3.6.0-rc.15` |
| `vite-plugin-singlefile` | 2.3.3 | `vite: ^5.4.21 \|\| ^6 \|\| ^7 \|\| ^8`, `rollup: ^4.59.0` |
| `@vue/compiler-sfc` | 3.5.46 | (transitive, used by the plugin) |

**Vite 8 is in the supported peer range** for both plugins, so the Rolldown/Oxc
migration is not a Vue problem **[S]**.

> **`vite-plugin-singlefile` declares an unmet top-level `rollup` peer.** Rollup
> is not installed (Vite 8 uses Rolldown). The single-file build was verified
> working with it, so the peer is **benign in practice** — the plugin operates on
> Vite's bundle objects, not a runtime Rollup import **[S]** (built and opened
> from disk). Expect a yarn warning; do not "fix" it by installing Rollup.

## Vue + Phaser coexistence

Executor 25 puts a DOM overlay **above** the canvas. Verified facts about this
repo:

- Phaser is configured with `input: { keyboard: false }` and the game reads the
  keyboard through its own `window` listener in `src/main.ts` **[S]**. A DOM
  panel therefore does not fight Phaser's keyboard plugin — there isn't one
  active.
- That listener **`preventDefault()`s Space and every arrow at the window** and
  maps `Escape` to pause **[S]**. Unchanged, a panel's slider and grid never see
  Space or arrows, and Escape pauses instead of closing the panel. The `uiCapture`
  gate (below) is what fixes it; it is **not** fixed by the Vue plugin.
- `uiCapture` is now exposed on the game hook. While it is true, the world
  receives no keys and the world keeps simulating. Covered by
  `tests/integration/ui-capture.spec.ts`, which was **watched failing** before
  the gate was complete (the hook's `hold()` bypassed it) — see
  `.claude/rules/test-standards.md` on regression tests.

**Unknown, and marked so:** whether focus can be kept out of the canvas while a
panel is open. `interaction-patterns.md:726` records this as **NOT SOURCEABLE** —
no engine reference covers canvas↔DOM focus. **It must be measured on real
hardware before panels ship.**

## Patterns that matter here

- **`shallowRef` + `markRaw`.** `shallowRef` tracks its value by `===` only, so
  it is the right primitive for a snapshot that is replaced wholesale. **`markRaw`
  on the snapshot is redundant** — `shallowRef` never proxies its value. Reserve
  `markRaw` for Phaser instances held in component state. **[J]** based on Vue's
  documented reactivity model.
- **Do not use `shallowReactive`** for the snapshot: it mutates top-level keys in
  place and breaks the identity-replace that "never remount on publish" depends
  on. **[J]**
- **Reference identity is the contract.** A slice the upstream did not change must
  arrive with the same object identity; a rebuilt-but-deep-equal slice re-renders
  every panel on every publish. This is 25's R1 and it is the single most likely
  way the publishing architecture degrades silently. **[J]**

## Driving panels from a test

The repo has no DOM test environment: `vite.config.ts` sets no
`test.environment`, and `jsdom`, `happy-dom` and `@vue/test-utils` are **not
installed** **[S]**. `tests/unit/` is Vitest with `include:
['tests/unit/**/*.test.ts']` and nothing else.

So a panel component cannot be unit-mounted today. The routes that work:

| Want | Use |
|---|---|
| A pure function the panel calls | Vitest in `tests/unit/` — no DOM needed |
| A rendered panel, keyboard, zoom | **Playwright** in `tests/integration/`, on the single-file build |
| Component-internal behaviour | **Requires adding `jsdom` + `@vue/test-utils` first** — a decision, not an assumption |

## Sources

**[S]** — this repo: `package.json`, `vite.config.ts`, `tsconfig.json`,
`src/main.ts`, `src/shims-vue.d.ts`, `src/hook.ts`, `tests/integration/`, and the
builds run on 2026-12-24. `@vue/compiler-sfc` 3.5.46 executed against TypeScript
7.0.2. `docs/engine-reference/web/breaking-changes.md:84–94` for the dual-install
guidance.

**[J]** — the reactivity recommendations, and the reading of the singlefile
`rollup` peer as benign.
