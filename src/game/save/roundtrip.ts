// System 1 — the round-trip guard (C-5 / F3).
// Implements: design/gdd/state-envelope-and-migrations.md §C-5
//
// THREE checks, not two. A class instance passes structuredClone (it strips the
// prototype without throwing) and passes a data-only JSON comparison, so only a
// prototype walk catches the exact failure game-concept.md line 391 names.

/** Which check failed, or null when all three passed. */
export type RoundTripSide = 'clone' | 'json' | 'prototype' | null;

/** The guard's verdict. A discriminated result — it must say WHICH side failed. */
export type RoundTripResult =
  | { ok: true; side: null }
  | { ok: false; side: RoundTripSide; error: string };

/**
 * Run all three checks over a state object.
 *
 * 1. `structuredClone` must not throw — catches closures, DOM nodes, WeakMaps,
 *    symbol values.
 * 2. Every object must be a plain object or array (prototype walk) — catches
 *    class instances, whose data survives JSON but whose methods do not.
 * 3. JSON round-trip must be strictly equal — catches Map/Set/Date,
 *    undefined-valued keys, NaN/Infinity, RegExp, typed arrays.
 *
 * The prototype walk runs BEFORE the JSON comparison on purpose: a class
 * instance would otherwise be reported as a JSON failure, hiding that its data
 * survived and only its behaviour was lost.
 *
 * Never throws: a `JSON.stringify` failure (BigInt, cycles) is reported as a
 * `json` side failure, not propagated.
 */
export function roundTrip(value: unknown): RoundTripResult {
  try {
    return checkRoundTrip(value);
  } catch (err) {
    // A stateful getter or revoked Proxy can throw mid-walk; the guard's contract
    // is that it reports, never propagates.
    return { ok: false, side: 'json', error: describe(err) };
  }
}

function checkRoundTrip(value: unknown): RoundTripResult {
  try {
    structuredClone(value);
  } catch (err) {
    return { ok: false, side: 'clone', error: describe(err) };
  }

  // A user-defined class: its data survives JSON, so only this check can catch
  // it. Reported first so a class instance is never mislabelled a JSON loss.
  const offender = findNonPlainObject(value);
  if (offender !== null) {
    return { ok: false, side: 'prototype', error: `user-defined class instance at ${offender}` };
  }

  // Every remaining non-plain object is a builtin whose contents JSON discards
  // (Map → {}, Date → string, typed array → plain object) — a json-side loss.
  const nonPlain = findNonPlainBuiltin(value);
  if (nonPlain !== null) {
    return { ok: false, side: 'json', error: `JSON does not preserve ${nonPlain}` };
  }

  const symbolLoss = findSymbolLoss(value);
  if (symbolLoss !== null) {
    return { ok: false, side: 'json', error: `JSON drops symbol keys at ${symbolLoss}` };
  }

  try {
    const reparsed = JSON.parse(JSON.stringify(value));
    if (!strictlyEqual(reparsed, value)) {
      return { ok: false, side: 'json', error: 'JSON round trip changed the value' };
    }
  } catch (err) {
    return { ok: false, side: 'json', error: describe(err) };
  }

  return { ok: true, side: null };
}

/** Path of the first builtin that JSON cannot preserve, or null. */
function findNonPlainBuiltin(value: unknown, path = '$', seen = new Set<object>()): string | null {
  if (value === null || typeof value !== 'object') return null;
  if (seen.has(value)) return null;
  seen.add(value);

  const proto = Object.getPrototypeOf(value);
  // C-5 permits only Object.prototype and Array; a null-prototype object is
  // rejected too, since JSON silently turns it into an Object.prototype one.
  const isPlain = proto === Object.prototype || Array.isArray(value);
  if (!isPlain) return path;

  for (const key of Array.isArray(value) ? value.keys() : Object.keys(value as object)) {
    const nested = findNonPlainBuiltin(
      Array.isArray(value) ? value[key as number] : (value as Record<string, unknown>)[key as string],
      `${path}.${String(key)}`,
      seen,
    );
    if (nested !== null) return nested;
  }
  return null;
}

/**
 * True when the value is an instance of a user-defined class.
 *
 * Builtins (Map, Set, Date, RegExp, typed arrays, Promise, …) are left to the
 * JSON comparison, which reports them as `json`. A user-defined class is the
 * case only a prototype walk can catch: its enumerable data survives JSON, so
 * the loss is behavioural and JSON equality alone would call it safe.
 */
function isUserClassInstance(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  if (proto === Object.prototype || proto === null) return false;

  let current: object | null = proto;
  while (current !== null && current !== Object.prototype) {
    const ctor = Object.getOwnPropertyDescriptor(current, 'constructor')?.value;
    if (typeof ctor === 'function' && !BUILTIN_CTORS.has(ctor)) {
      // Found a user-defined class before reaching Object.prototype.
      return true;
    }
    current = Object.getPrototypeOf(current);
  }
  return false;
}

/** Constructors the JSON comparison already accounts for. */
const BUILTIN_CTORS: ReadonlySet<Function> = new Set<Function>([
  Object,
  Array,
  Map,
  Set,
  WeakMap,
  WeakSet,
  Date,
  RegExp,
  Promise,
  Error,
  TypeError,
  RangeError,
  SyntaxError,
  ArrayBuffer,
  DataView,
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
  BigInt64Array,
  BigUint64Array,
]);

/**
 * Walk a value and return the path of the first user-defined class instance, or
 * null when every object is either plain or a builtin.
 */
export function findNonPlainObject(value: unknown, path = '$', seen = new Set<object>()): string | null {
  if (value === null || typeof value !== 'object') return null;

  // A cycle is caught by the JSON check; skip it here rather than recursing.
  if (seen.has(value)) return null;
  seen.add(value);

  if (isUserClassInstance(value)) return path;

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const nested = findNonPlainObject(value[i], `${path}[${i}]`, seen);
      if (nested !== null) return nested;
    }
    return null;
  }

  for (const key of Object.keys(value as Record<string, unknown>)) {
    const nested = findNonPlainObject((value as Record<string, unknown>)[key], `${path}.${key}`, seen);
    if (nested !== null) return nested;
  }
  return null;
}

/**
 * Path of the first symbol-keyed object or symbol value, or null.
 *
 * JSON drops symbol keys and symbol values without error, so this is a
 * json-side loss. Checked separately so the prototype walk's message stays
 * accurate — a symbol key is not a class instance.
 */
function findSymbolLoss(value: unknown, path = '$', seen = new Set<object>()): string | null {
  if (typeof value === 'symbol') return path;
  if (value === null || typeof value !== 'object') return null;
  if (seen.has(value)) return null;
  seen.add(value);

  if (Object.getOwnPropertySymbols(value as object).length > 0) return path;

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const nested = findSymbolLoss(value[i], `${path}[${i}]`, seen);
      if (nested !== null) return nested;
    }
    return null;
  }

  for (const key of Object.keys(value as Record<string, unknown>)) {
    const nested = findSymbolLoss((value as Record<string, unknown>)[key], `${path}.${key}`, seen);
    if (nested !== null) return nested;
  }
  return null;
}

/** Strict structural equality: own keys and -0 matter (prototypes already walked). */
function strictlyEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  if (Array.isArray(a)) {
    const arrB = b as unknown[];
    if (a.length !== arrB.length) return false;
    // An array can carry own enumerable properties (e.g. `bag.capacity`); JSON
    // drops them, so comparing indices alone would call that a safe round trip.
    const extraA = Object.keys(a).filter((k) => !isIndex(k));
    const extraB = Object.keys(arrB).filter((k) => !isIndex(k));
    if (extraA.length !== extraB.length) return false;
    for (const key of extraA) {
      if (!Object.hasOwn(arrB, key)) return false;
      if (!strictlyEqual((a as unknown as Record<string, unknown>)[key], (arrB as unknown as Record<string, unknown>)[key])) return false;
    }
    return a.every((item, i) => strictlyEqual(item, arrB[i]));
  }

  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => Object.hasOwn(objB, key) && strictlyEqual(objA[key], objB[key]));
}

/** Whether a key is a canonical array index (its own enumerable numeric key). */
function isIndex(key: string): boolean {
  const n = Number(key);
  return Number.isInteger(n) && n >= 0 && String(n) === key;
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
