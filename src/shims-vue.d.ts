/**
 * Type declarations for Vue single-file components.
 *
 * `tsc` does not parse `.vue` files, so without this shim every
 * `import X from './X.vue'` fails TS2307 and the build gate stops before Vite
 * ever runs (all build scripts begin `tsc --noEmit`).
 *
 * This declares the *module shape* only. Type-checking the internals of an SFC
 * needs `vue-tsc`, which is not installed and is not part of this change.
 */
declare module '*.vue' {
  import type { DefineComponent } from 'vue';

  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}
