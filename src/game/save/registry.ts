// System 1 — the slice registry (C-2).
// Implements: design/gdd/state-envelope-and-migrations.md §C-2
//
// The registry is built through a factory, not at module load: a module-level
// throw cannot be caught from src/main.ts and would render a black screen
// (Open Question 5, resolved 2026-11-24). Duplicate keys therefore return a
// named failure the caller can display.

import type { SliceDef } from './types';

/** A validated registry, ready to hand to createCodec. */
export interface Registry {
  readonly defs: readonly SliceDef[];
  readonly byKey: ReadonlyMap<string, SliceDef>;
}

/** Why createRegistry refused a set of slice definitions. */
export type RegistryFailure =
  | { ok: false; reason: 'duplicate-slice-key'; key: string }
  | { ok: false; reason: 'invalid-slice-key'; key: string; detail: string }
  | { ok: false; reason: 'invalid-migration-key'; key: string; from: number };

export type RegistryResult = { ok: true; registry: Registry } | RegistryFailure;

/** Keys whose assignment would corrupt a plain object's prototype. */
const UNSAFE_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Validate slice definitions and build a registry.
 *
 * Every check here is a build-time error that must never reach a load: a
 * duplicated key, an empty or prototype-hazardous key, or a `migrate` entry
 * outside `1 <= from < version` (C-2, Edge Cases).
 */
export function createRegistry(defs: readonly SliceDef[]): RegistryResult {
  const byKey = new Map<string, SliceDef>();

  for (const def of defs) {
    if (def.key === '') {
      return { ok: false, reason: 'invalid-slice-key', key: def.key, detail: 'key is empty' };
    }
    if (UNSAFE_KEYS.has(def.key)) {
      return { ok: false, reason: 'invalid-slice-key', key: def.key, detail: 'key would corrupt an object prototype' };
    }
    if (byKey.has(def.key)) {
      return { ok: false, reason: 'duplicate-slice-key', key: def.key };
    }
    if (!Number.isInteger(def.version) || def.version < 1) {
      return { ok: false, reason: 'invalid-migration-key', key: def.key, from: def.version };
    }
    for (const raw of Object.keys(def.migrate)) {
      const from = Number(raw);
      if (!Number.isInteger(from) || from < 1 || from >= def.version) {
        return { ok: false, reason: 'invalid-migration-key', key: def.key, from };
      }
    }
    byKey.set(def.key, def);
  }

  return { ok: true, registry: Object.freeze({ defs: Object.freeze([...defs]), byKey }) };
}

/**
 * The keys a save file may contain, as a set.
 *
 * Membership is what tells an unregistered slice (C-3 phase 4) from one that
 * an envelope migration has yet to rename.
 */
export function registeredKeys(registry: Registry): ReadonlySet<string> {
  return new Set(registry.byKey.keys());
}
