// System 1 — the codec: encode to bytes, load from bytes (C-1, C-3, C-4).
// Implements: design/gdd/state-envelope-and-migrations.md §C-3, §C-4
//
// load() is a six-phase pipeline whose order is load-bearing:
//   0 parse → 1 validate → 2 version verdict → 3 envelope chain
//   → 4 registry check → 5 slice migrations → 6 absent-slice fill
// The registry check runs AFTER the envelope chain, so a renamed slice is fixed
// before it is judged unknown (C-2/C-3).

import type { Registry } from './registry';
import type {
  DecodeFailure,
  DecodeResult,
  Diagnostic,
  EncodeResult,
  EnvelopeMeta,
  FailureReason,
  SaveFile,
  SliceMap,
} from './types';

/** An envelope-level migration: whole SaveFile in, whole SaveFile out. */
export type EnvelopeMigration = (file: SaveFile) => SaveFile;

/** The envelope migration chain, keyed by source version. */
export type EnvelopeChain = Readonly<Record<number, EnvelopeMigration>>;

/** Everything a codec needs. Constructed through createCodec, never a singleton. */
export interface CodecDeps {
  registry: Registry;
  envelopeChain: EnvelopeChain;
  /** The schemaVersion this build writes and accepts as current. Injectable. */
  current: number;
  /** Emit a diagnostic above this size (UTF-16 code units). */
  diagnosticChars?: number;
  /** Emit a diagnostic when any slice holds more than this many entries. 0 disables. */
  sliceEntryLimit?: number;
}

/** The codec's public interface. Pure functions over strings; all I/O is the caller's. */
export interface Codec {
  /** Stamp CURRENT and encode. Returns a failure for unserializable state or bad meta. */
  encode: (slices: SliceMap, meta: EnvelopeMeta) => EncodeResult;
  /** Decode bytes at any version. Absent bytes are `fresh`, not a failure. */
  load: (bytes: string | null) => DecodeResult;
  /** The registered slices' `make()` values: a brand-new save's state. */
  freshState: () => SliceMap;
}

const DEFAULT_DIAGNOSTIC_CHARS = 1_048_576;
const DEFAULT_SLICE_ENTRY_LIMIT = 0;

/** Build a codec from a validated registry and an envelope chain. */
export function createCodec(deps: CodecDeps): Codec {
  const { registry, envelopeChain, current } = deps;
  const diagnosticChars = deps.diagnosticChars ?? DEFAULT_DIAGNOSTIC_CHARS;
  const sliceEntryLimit = deps.sliceEntryLimit ?? DEFAULT_SLICE_ENTRY_LIMIT;

  // `current` is a build constant; a bad one would stamp saves the same codec
  // cannot read back, so it is rejected at construction, not on the load path.
  if (!Number.isInteger(current) || current < 1) {
    throw new Error(`createCodec: current must be an integer >= 1, got ${current}`);
  }

  function freshState(): SliceMap {
    const state: SliceMap = {};
    for (const def of registry.defs) {
      const made = safeMake(def);
      // A make() that throws is a developer error; it must not escape (C-4).
      state[def.key] = made.ok ? made.value : null;
    }
    return state;
  }

  function encode(slices: SliceMap, meta: EnvelopeMeta): EncodeResult {
    if (!Number.isInteger(meta.savedAt) || meta.savedAt < 0) {
      return { ok: false, reason: 'invalid-meta', detail: `savedAt must be an integer >= 0, got ${String(meta.savedAt)}` };
    }
    if (typeof meta.gameBuild !== 'string') {
      return { ok: false, reason: 'invalid-meta', detail: 'gameBuild must be a string' };
    }
    if (meta.tickHz !== 1 && meta.tickHz !== 30 && meta.tickHz !== 60) {
      return { ok: false, reason: 'invalid-meta', detail: `tickHz must be 1, 30 or 60, got ${String(meta.tickHz)}` };
    }
    if (!isUint32Value(meta.seed)) {
      return { ok: false, reason: 'invalid-meta', detail: `seed must be a uint32, got ${String(meta.seed)}` };
    }
    if (!Number.isInteger(meta.affixAlgoVersion) || meta.affixAlgoVersion < 1) {
      return { ok: false, reason: 'invalid-meta', detail: `affixAlgoVersion must be an integer >= 1, got ${String(meta.affixAlgoVersion)}` };
    }

    for (const key of Object.keys(slices)) {
      if (!registry.byKey.has(key)) {
        return { ok: false, reason: 'unregistered-slice-key', slice: key };
      }
    }

    let bytes: string;
    const sliceVersions: Record<string, number> = {};
    try {
      for (const def of registry.defs) {
        if (Object.hasOwn(slices, def.key)) sliceVersions[def.key] = def.version;
      }
      const file: SaveFile = {
        schemaVersion: current,
        sliceVersions,
        slices: sortKeys(slices),
        meta: { savedAt: meta.savedAt, gameBuild: meta.gameBuild, tickHz: meta.tickHz, seed: meta.seed, affixAlgoVersion: meta.affixAlgoVersion },
      };
      bytes = JSON.stringify(file);
    } catch (err) {
      return { ok: false, reason: 'unserializable', detail: describe(err) };
    }

    return { ok: true, bytes, diagnostics: diagnose(bytes, slices) };
  }

  function diagnose(bytes: string, slices: SliceMap): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    if (bytes.length > diagnosticChars) {
      diagnostics.push({
        code: 'save-too-large',
        message: `save is ${bytes.length} chars, above the ${diagnosticChars} diagnostic threshold`,
        chars: bytes.length,
      });
    }
    if (sliceEntryLimit > 0) {
      for (const [key, value] of Object.entries(slices)) {
        if (Array.isArray(value) && value.length > sliceEntryLimit) {
          diagnostics.push({
            code: 'slice-entry-count',
            message: `slice "${key}" holds ${value.length} entries, above the ${sliceEntryLimit} limit`,
            slice: key,
            count: value.length,
          });
        }
      }
    }
    return diagnostics;
  }

  function load(bytes: string | null): DecodeResult {
    // Absent bytes: "fresh" — first launch OR an evicted save. Indistinguishable.
    if (bytes === null) {
      return { ok: true, kind: 'fresh', state: freshState() };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(bytes);
    } catch (err) {
      return fail(bytes, { reason: 'malformed-envelope', detail: describe(err) });
    }

    const validated = validate(parsed);
    if (!validated.ok) {
      return fail(bytes, { reason: 'malformed-envelope', detail: validated.detail });
    }
    let file = validated.file;

    // Phase 2: version verdict — before shape checks, so a future save is never
    // reported as corrupt (the two mean opposite things to the player).
    if (file.schemaVersion > current) {
      return fail(bytes, { reason: 'unknown-schema-version', stored: file.schemaVersion, current });
    }

    // Each migration's output is validated inside the chain (C-3); what comes
    // back has already passed the same structural checks as the input.
    const chained = applyEnvelopeChain(file, current, envelopeChain);
    if (!chained.ok) return fail(bytes, chained.reason);
    file = chained.file;

    // Phase 4: every remaining key must belong to the registry.
    for (const key of Object.keys(file.slices)) {
      if (!registry.byKey.has(key)) {
        return fail(bytes, { reason: 'unregistered-slice', slice: key });
      }
    }

    const slices = migrateSlices(file, registry, bytes);
    if (!slices.ok) return slices.failure;

    if (slices.lost.length > 0) {
      return { ok: true, kind: 'salvaged', state: slices.state, recovered: slices.recovered, lost: slices.lost, raw: bytes };
    }
    return { ok: true, kind: 'loaded', state: slices.state };
  }

  return { encode, load, freshState };
}

/** Run the envelope chain, validating each step's output before the next one.
 *
 * A migration returns untrusted data: one that hands back `{slices:null}` would
 * otherwise escape as a TypeError on the startup path (black screen). Checking
 * per step also attributes the failure to the step that caused it.
 */
function applyEnvelopeChain(
  start: SaveFile,
  current: number,
  chain: EnvelopeChain,
): { ok: true; file: SaveFile } | { ok: false; reason: FailureReason } {
  let file = start;

  for (let v = start.schemaVersion; v < current; v++) {
    const migrate = chain[v];
    if (migrate === undefined) {
      return { ok: false, reason: { reason: 'migration-chain-incomplete', from: v, to: v + 1 } };
    }

    let output: unknown;
    try {
      output = migrate(file);
    } catch (err) {
      return { ok: false, reason: { reason: 'envelope-migration-failed', from: v, to: v + 1, detail: describe(err) } };
    }

    const checked = validate(output);
    if (!checked.ok) {
      return { ok: false, reason: { reason: 'envelope-migration-failed', from: v, to: v + 1, detail: checked.detail } };
    }
    if (checked.file.schemaVersion > current) {
      return { ok: false, reason: { reason: 'envelope-migration-failed', from: v, to: v + 1, detail: 'migration raised schemaVersion above CURRENT' } };
    }
    file = checked.file;
  }

  return { ok: true, file };
}

interface SliceOutcome {
  ok: true;
  state: SliceMap;
  recovered: string[];
  lost: string[];
}

/** Phase 5/6: migrate each present slice; fill absent ones from make(). */
function migrateSlices(
  file: SaveFile,
  registry: Registry,
  raw: string,
): SliceOutcome | { ok: false; failure: DecodeFailure } {
  const state: SliceMap = {};
  const recovered: string[] = [];
  const lost: string[] = [];

  for (const def of registry.defs) {
    // Phase 6: absent slice — defaulted, NOT recovered (nothing was recovered).
    if (!Object.hasOwn(file.slices, def.key)) {
      const made = safeMake(def);
      if (!made.ok) {
        if (def.essential) {
          return { ok: false, failure: fail(raw, { reason: 'slice-malformed', slice: def.key, detail: `make() threw: ${made.detail}` }, recovered, [...lost, def.key]) };
        }
        lost.push(def.key);
        continue;
      }
      state[def.key] = made.value;
      continue;
    }

    const from = file.sliceVersions[def.key] ?? 0;

    // A slice ahead of the registry is a newer client's data. This is ALWAYS
    // fatal, essential or not: salvaging it would let system 20 overwrite it.
    if (from > def.version) {
      return { ok: false, failure: fail(raw, { reason: 'slice-future-version', slice: def.key, stored: from, registered: def.version }, recovered, [...lost, def.key]) };
    }

    if (from < 1) {
      return { ok: false, failure: fail(raw, { reason: 'slice-malformed', slice: def.key, detail: `stored slice version ${from} is below 1` }, recovered, [...lost, def.key]) };
    }

    const migrated = runSliceMigrations(def, file.slices[def.key], from);
    if (!migrated.ok) {
      if (def.essential) {
        return { ok: false, failure: fail(raw, { reason: 'slice-migration-failed', slice: def.key, from, to: def.version, detail: migrated.detail }, recovered, [...lost, def.key]) };
      }
      lost.push(def.key);
      continue;
    }

    let value: unknown;
    try {
      value = def.parse(migrated.payload);
    } catch (err) {
      if (def.essential) {
        return { ok: false, failure: fail(raw, { reason: 'slice-malformed', slice: def.key, detail: describe(err) }, recovered, [...lost, def.key]) };
      }
      lost.push(def.key);
      continue;
    }

    state[def.key] = value;
    recovered.push(def.key);
  }

  return { ok: true, state, recovered, lost };
}

/** Call a slice's make(), reporting a throw rather than escaping (C-4). */
function safeMake(def: { make: () => unknown }): { ok: true; value: unknown } | { ok: false; detail: string } {
  try {
    return { ok: true, value: def.make() };
  } catch (err) {
    return { ok: false, detail: describe(err) };
  }
}

/** Run one slice's chain from `from` to `def.version`. Never throws. */
function runSliceMigrations(
  def: { version: number; migrate: Readonly<Record<number, (raw: unknown) => unknown>> },
  initial: unknown,
  from: number,
): { ok: true; payload: unknown } | { ok: false; detail: string } {
  let payload = initial;
  for (let v = from; v < def.version; v++) {
    const migrate = def.migrate[v];
    if (migrate === undefined) return { ok: false, detail: `no migration from version ${v}` };
    try {
      payload = migrate(payload);
    } catch (err) {
      return { ok: false, detail: describe(err) };
    }
  }
  return { ok: true, payload };
}

/** Build a failure result, copying the accumulators so it cannot change under a caller. */
function fail(
  raw: string,
  reason: FailureReason,
  recovered?: string[],
  lost?: string[],
): DecodeFailure {
  const result: DecodeFailure = { ok: false, raw, ...reason };
  if (recovered !== undefined) result.recovered = [...recovered];
  if (lost !== undefined) result.lost = [...lost];
  return result;
}

type ValidateResult = { ok: true; file: SaveFile } | { ok: false; detail: string };

/** Phase 1: the envelope has exactly four keys with the right types. */
function validate(parsed: unknown): ValidateResult {
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, detail: 'save is not an object' };
  }

  const obj = parsed as Record<string, unknown>;
  const allowed = ['schemaVersion', 'sliceVersions', 'slices', 'meta'];
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) return { ok: false, detail: `unexpected top-level key: ${key}` };
  }

  const { schemaVersion, sliceVersions, slices, meta } = obj;

  if (typeof schemaVersion !== 'number' || !Number.isInteger(schemaVersion) || schemaVersion < 1) {
    return { ok: false, detail: 'schemaVersion must be an integer >= 1' };
  }
  if (slices === null || typeof slices !== 'object' || Array.isArray(slices)) {
    return { ok: false, detail: 'slices is not an object' };
  }
  if (!isVersionMap(sliceVersions)) {
    return { ok: false, detail: 'sliceVersions is not a string-to-integer map' };
  }
  if (!isMeta(meta)) {
    return { ok: false, detail: 'meta must be { savedAt: integer >= 0, gameBuild: string, tickHz: 1|30|60, seed: uint32, affixAlgoVersion: integer >= 1 }' };
  }

  // Every present slice must record the version it was written at (C-1); without
  // it a slice migration has no input, so the envelope is malformed.
  const versions = sliceVersions as Record<string, number>;
  for (const key of Object.keys(slices as object)) {
    if (!Object.hasOwn(versions, key)) {
      return { ok: false, detail: `slice "${key}" has no recorded version` };
    }
  }

  return {
    ok: true,
    file: {
      schemaVersion,
      sliceVersions: versions,
      slices: slices as SliceMap,
      meta: meta as EnvelopeMeta,
    },
  };
}

/** A uint32: an integer in [0, 0xFFFFFFFF], and never -0 (system 3's rule). */
function isUint32Value(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffffff && !Object.is(value, -0);
}

function isVersionMap(value: unknown): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  // Slice versions start at 1, exactly like schemaVersion (C-2, C-3).
  return Object.values(value as Record<string, unknown>).every(
    (v) => typeof v === 'number' && Number.isInteger(v) && v >= 1,
  );
}

function isMeta(value: unknown): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const meta = value as Record<string, unknown>;
  return (
    typeof meta.savedAt === 'number' &&
    Number.isInteger(meta.savedAt) &&
    meta.savedAt >= 0 &&
    typeof meta.gameBuild === 'string' &&
    (meta.tickHz === 1 || meta.tickHz === 30 || meta.tickHz === 60) &&
    isUint32Value(meta.seed) &&
    typeof meta.affixAlgoVersion === 'number' &&
    Number.isInteger(meta.affixAlgoVersion) &&
    meta.affixAlgoVersion >= 1
  );
}

/** Deterministic key order, so two clients with equal state produce equal bytes.
 *
 * A null-prototype target: a slice keyed `__proto__` would otherwise set the
 * prototype instead of a property.
 */
function sortKeys(slices: SliceMap): SliceMap {
  const out: SliceMap = Object.create(null) as SliceMap;
  for (const key of Object.keys(slices).sort()) out[key] = slices[key];
  return out;
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** The version verdict as a value, for tests and callers that need it directly. */
export function versionVerdict(
  stored: unknown,
  current: number,
):
  | { kind: 'invalid' }
  | { kind: 'current' }
  | { kind: 'migrate'; steps: number }
  | { kind: 'future' } {
  if (typeof stored !== 'number' || !Number.isInteger(stored) || stored < 1) return { kind: 'invalid' };
  if (stored > current) return { kind: 'future' };
  if (stored === current) return { kind: 'current' };
  return { kind: 'migrate', steps: current - stored };
}
