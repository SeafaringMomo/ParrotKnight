// System 1 — state envelope & migrations (types only).
// Implements: design/gdd/state-envelope-and-migrations.md §C-1, §C-2, §C-4
//
// The envelope owns the *shape* of a save, never a slice's fields. Three names
// are kept distinct on purpose (C-1): SaveFile exists only at the byte boundary,
// SliceMap is the in-memory game state, EnvelopeMeta is caller-supplied.

/** The in-memory game state: one entry per registered slice. */
export type SliceMap = Record<string, unknown>;

/**
 * Save metadata. Five fields, all required (C-1, N-2): system 1 owns the schema,
 * system 20 writes it, systems 2 and 3 produce `tickHz`/`seed`/`affixAlgoVersion`.
 * These live in `meta` rather than a slice because they are global parameters
 * several slices read, and a slice's owner must not own another system's field.
 */
export interface EnvelopeMeta {
  /** Unix timestamp in whole seconds (C-6 — never fractional). */
  savedAt: number;
  /** Build identifier, diagnostic only; never drives a migration. */
  gameBuild: string;
  /** World logic tick rate; a replay at a different rate is refused (system 2, E2). */
  tickHz: number;
  /** The world's random-stream root, a uint32 (system 2). */
  seed: number;
  /** Affix derivation algorithm version, >= 1; `bag` and `equip` share it (system 3, F4b). */
  affixAlgoVersion: number;
}

/** The wire format, present only between encode and decode. */
export interface SaveFile {
  schemaVersion: number;
  sliceVersions: Record<string, number>;
  slices: SliceMap;
  meta: EnvelopeMeta;
}

/**
 * One row of the slice registry (C-2).
 *
 * The slice's TypeScript type is a compile-time generic supplied by its owner;
 * this row carries the runtime construct and checks. `essential` is the owner's
 * declaration of whether losing this slice destroys the save (C-4 salvage).
 */
export interface SliceDef<T = unknown> {
  /** Must match the key used in `slices` and in `sliceVersions`. */
  readonly key: string;
  /** This slice's own version, independent of `schemaVersion`. */
  readonly version: number;
  /** True when a failed migration of this slice must fail the whole load. */
  readonly essential: boolean;
  /** Build the slice from nothing: absent slice, freshState, newly added slice. */
  readonly make: () => T;
  /** Validate slice content. Throws on malformed data; decode reports it. */
  readonly parse: (raw: unknown) => T;
  /** Old version → new payload. Keys satisfy 1 <= from < version. */
  readonly migrate: Readonly<Record<number, (raw: unknown) => unknown>>;
}

/** Why a load failed. Every member carries enough for system 20 to act (C-4). */
export type FailureReason =
  | { reason: 'malformed-envelope'; detail: string }
  | { reason: 'unknown-schema-version'; stored: number; current: number }
  | { reason: 'envelope-migration-failed'; from: number; to: number; detail: string }
  | { reason: 'migration-chain-incomplete'; from: number; to: number }
  | { reason: 'unregistered-slice'; slice: string }
  | { reason: 'slice-migration-failed'; slice: string; from: number; to: number; detail: string }
  | { reason: 'slice-future-version'; slice: string; stored: number; registered: number }
  | { reason: 'slice-malformed'; slice: string; detail: string };

/** A failed load. `raw` is the bytes as received — the export path (C-4). */
export type DecodeFailure = { ok: false; raw: string; recovered?: string[]; lost?: string[] } & FailureReason;

/** A successful load that lost non-essential slices, or recovered everything. */
export interface SalvagedResult {
  ok: true;
  kind: 'salvaged';
  state: SliceMap;
  recovered: string[];
  lost: string[];
  raw: string;
}

/** The four load outcomes (C-4). "fresh" also covers an evicted save. */
export type DecodeResult =
  | { ok: true; kind: 'loaded'; state: SliceMap }
  | { ok: true; kind: 'fresh'; state: SliceMap }
  | SalvagedResult
  | DecodeFailure;

/** A non-fatal observation from encode, e.g. an unexpectedly large save. */
export interface Diagnostic {
  code: 'save-too-large' | 'slice-entry-count';
  message: string;
  chars?: number;
  slice?: string;
  count?: number;
}

/** Encoding can fail: JSON.stringify throws on BigInt/cycles, and meta is checked (C-6). */
export type EncodeResult =
  | { ok: true; bytes: string; diagnostics: Diagnostic[] }
  | { ok: false; reason: 'unserializable'; detail: string }
  | { ok: false; reason: 'invalid-meta'; detail: string }
  | { ok: false; reason: 'unregistered-slice-key'; slice: string };
