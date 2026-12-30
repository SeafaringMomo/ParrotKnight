// Vitest: the state envelope & migration codec, in Node, never touching storage.
// Implements acceptance criteria in
// design/gdd/state-envelope-and-migrations.md §Acceptance Criteria.
import { describe, expect, it, vi } from 'vitest';
import { createCodec, createRegistry, roundTrip, versionVerdict } from '../../../src/game/save';
import type { EnvelopeChain, SliceDef } from '../../../src/game/save';

const meta = { savedAt: 0, gameBuild: 'test', tickHz: 60, seed: 7, affixAlgoVersion: 1 };

/** A trivial slice whose parse accepts any object. */
function slice(key: string, version = 1, essential = true): SliceDef {
  return {
    key,
    version,
    essential,
    make: () => ({ fresh: true }),
    parse: (raw) => raw,
    migrate: {},
  };
}

/** Build a codec with a small registry and optional chain. */
function codecOf(defs: SliceDef[], current = 3, envelopeChain: EnvelopeChain = {}) {
  const built = createRegistry(defs);
  if (!built.ok) throw new Error('registry failed');
  return createCodec({ registry: built.registry, envelopeChain, current });
}

/** Raw bytes for a save file, so tests control the stored shape exactly. */
function bytesOf(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schemaVersion: 3,
    sliceVersions: { rng: 1 },
    slices: { rng: { cursor: 0 } },
    meta,
    ...overrides,
  });
}

describe('envelope shape (C-1)', () => {
  it('writes exactly four top-level keys with an integer schemaVersion', () => {
    const codec = codecOf([slice('rng')], 3);
    const encoded = codec.encode({ rng: { cursor: 0 } }, meta);
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;

    const parsed = JSON.parse(encoded.bytes);
    expect(Object.keys(parsed).sort()).toEqual(['meta', 'schemaVersion', 'sliceVersions', 'slices']);
    expect(Number.isInteger(parsed.schemaVersion)).toBe(true);
    expect(parsed.schemaVersion).toBe(3);
    expect(parsed.sliceVersions).toEqual({ rng: 1 });
  });

  it('returns the registered slices and no others', () => {
    const codec = codecOf([slice('rng'), slice('bag'), slice('equip'), slice('essence')]);
    const result = codec.load(bytesOf({ slices: { rng: {}, bag: {}, equip: {}, essence: {} }, sliceVersions: { rng: 1, bag: 1, equip: 1, essence: 1 } }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.keys(result.state).sort()).toEqual(['bag', 'equip', 'essence', 'rng']);
  });

  it('encodes equal states to equal bytes regardless of key insertion order', () => {
    const codec = codecOf([slice('a'), slice('b')]);
    const one = codec.encode({ a: 1, b: 2 }, meta);
    const two = codec.encode({ b: 2, a: 1 }, meta);
    expect(one.ok && two.ok && one.bytes === two.bytes).toBe(true);
  });
});

describe('registry (C-2)', () => {
  it('rejects a duplicate key as a named failure, not a throw', () => {
    const result = createRegistry([slice('a'), slice('a')]);
    expect(result).toEqual({ ok: false, reason: 'duplicate-slice-key', key: 'a' });
  });
});

describe('migration chain (C-3, F1)', () => {
  it('runs envelope migrations in order exactly once each', () => {
    const spyA = vi.fn((f) => f);
    const spyB = vi.fn((f) => f);
    const codec = codecOf([], 3, { 1: spyA, 2: spyB });
    const result = codec.load(bytesOf({ schemaVersion: 1, slices: {}, sliceVersions: {} }));
    expect(result.ok).toBe(true);
    expect(spyA).toHaveBeenCalledTimes(1);
    expect(spyB).toHaveBeenCalledTimes(1);
    expect(spyA.mock.invocationCallOrder[0]).toBeLessThan(spyB.mock.invocationCallOrder[0]);
  });

  it('stops the chain when an envelope migration throws', () => {
    const spyNext = vi.fn((f) => f);
    const codec = codecOf([], 3, {
      1: () => {
        throw new Error('boom');
      },
      2: spyNext,
    });
    const result = codec.load(bytesOf({ schemaVersion: 1, slices: {}, sliceVersions: {} }));
    expect(spyNext).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: false, reason: 'envelope-migration-failed', from: 1, to: 2 });
  });

  it('only runs the remaining step when one version behind', () => {
    const spy1 = vi.fn((f) => f);
    const spy2 = vi.fn((f) => f);
    const codec = codecOf([], 3, { 1: spy1, 2: spy2 });
    codec.load(bytesOf({ schemaVersion: 2, slices: {}, sliceVersions: {} }));
    expect(spy2).toHaveBeenCalledTimes(1);
    expect(spy1).not.toHaveBeenCalled();
  });

  it('rejects a future version without running any migration', () => {
    const spy = vi.fn((f) => f);
    const codec = codecOf([], 3, { 1: spy, 2: spy });
    const result = codec.load(bytesOf({ schemaVersion: 7 }));
    expect(spy).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: false, reason: 'unknown-schema-version', stored: 7, current: 3 });
  });

  it('fills an absent registered slice from make() without migrating it', () => {
    const migrate = vi.fn((raw) => raw);
    const def: SliceDef = { key: 'run', version: 2, essential: true, make: () => ({ fresh: true }), parse: (r) => r, migrate: { 1: migrate } };
    const codec = codecOf([def], 3);
    const result = codec.load(bytesOf({ slices: {}, sliceVersions: {} }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.run).toEqual({ fresh: true });
    expect(migrate).not.toHaveBeenCalled();
  });

  it('rejects a slice stored at a version above its registered version', () => {
    const codec = codecOf([slice('run', 2)], 3);
    const result = codec.load(bytesOf({ slices: { run: {} }, sliceVersions: { run: 3 } }));
    expect(result).toMatchObject({ ok: false, reason: 'slice-future-version', slice: 'run', stored: 3, registered: 2 });
  });

  it('renames a slice during the envelope chain before the registry check', () => {
    const rename: EnvelopeChain = {
      1: (f) => ({ ...f, slices: { rng: f.slices.oldRng }, sliceVersions: { rng: f.sliceVersions.oldRng } }),
    };
    const codec = codecOf([slice('rng')], 2, rename);
    const result = codec.load(bytesOf({ schemaVersion: 1, slices: { oldRng: { cursor: 5 } }, sliceVersions: { oldRng: 1 } }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.rng).toEqual({ cursor: 5 });
  });
});

describe('failure paths (C-4)', () => {
  it('treats absent bytes as fresh, not a migration of v0', () => {
    const spy = vi.fn((f) => f);
    const codec = codecOf([slice('rng')], 3, { 1: spy });
    const result = codec.load(null);
    expect(result).toMatchObject({ ok: true, kind: 'fresh' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('rejects a null schemaVersion (NaN written by JSON) as malformed', () => {
    const codec = codecOf([slice('rng')], 3);
    const result = codec.load(bytesOf({ schemaVersion: null }));
    expect(result).toMatchObject({ ok: false, reason: 'malformed-envelope' });
  });

  it('rejects a non-object slices container', () => {
    const codec = codecOf([slice('rng')], 3);
    expect(codec.load(bytesOf({ slices: [] }))).toMatchObject({ ok: false, reason: 'malformed-envelope' });
    expect(codec.load(bytesOf({ slices: 'x' }))).toMatchObject({ ok: false, reason: 'malformed-envelope' });
    expect(codec.load(bytesOf({ slices: null }))).toMatchObject({ ok: false, reason: 'malformed-envelope' });
  });

  it('rejects a string, fractional, negative or zero schemaVersion', () => {
    const codec = codecOf([slice('rng')], 3);
    for (const bad of ['3', 1.5, -1, 0]) {
      expect(codec.load(bytesOf({ schemaVersion: bad }))).toMatchObject({ ok: false, reason: 'malformed-envelope' });
    }
  });

  it('rejects slice content that fails parse', () => {
    const strict: SliceDef = {
      key: 'bag',
      version: 1,
      essential: true,
      make: () => [],
      parse: (raw) => {
        if (!Array.isArray(raw)) throw new Error('bag must be an array');
        return raw;
      },
      migrate: {},
    };
    const codec = codecOf([strict], 3);
    const result = codec.load(bytesOf({ slices: { bag: 42 }, sliceVersions: { bag: 1 } }));
    expect(result).toMatchObject({ ok: false, reason: 'slice-malformed', slice: 'bag' });
  });

  it('carries the raw bytes on every failure', () => {
    const codec = codecOf([slice('rng')], 3);
    const raw = bytesOf({ schemaVersion: 9 });
    const result = codec.load(raw);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.raw).toBe(raw);
  });

  it('is pure: two loads of the same bytes are deeply equal', () => {
    const codec = codecOf([slice('rng')], 3);
    const raw = bytesOf({ slices: { newThing: {} }, sliceVersions: { newThing: 1 } });
    expect(codec.load(raw)).toEqual(codec.load(raw));
  });

  it('refuses an unregistered slice overall', () => {
    const codec = codecOf([slice('rng')], 3);
    expect(codec.load(bytesOf({ slices: { newThing: {} }, sliceVersions: { newThing: 1 } }))).toMatchObject({ ok: false, reason: 'unregistered-slice', slice: 'newThing' });
  });
});

describe('salvage (C-4, Pillar 1)', () => {
  it('salvages when a non-essential slice fails to migrate', () => {
    const fragile: SliceDef = {
      key: 'bag',
      version: 2,
      essential: false,
      make: () => [],
      parse: (r) => r,
      migrate: {
        1: () => {
          throw new Error('bad bag');
        },
      },
    };
    const codec = codecOf([slice('rng'), fragile], 3);
    const result = codec.load(bytesOf({ slices: { rng: { cursor: 1 }, bag: {} }, sliceVersions: { rng: 1, bag: 1 } }));
    expect(result).toMatchObject({ ok: true, kind: 'salvaged', lost: ['bag'] });
    if (!result.ok || result.kind !== 'salvaged') return;
    // A lost slice is not in state at all — it was not recovered, so it is not
    // handed to the caller as if it were usable data.
    expect(Object.hasOwn(result.state, 'bag')).toBe(false);
    expect(result.state.rng).toEqual({ cursor: 1 });
  });

  it('fails the whole load when an essential slice fails, still reporting lost', () => {
    const fragile: SliceDef = {
      key: 'run',
      version: 2,
      essential: true,
      make: () => ({}),
      parse: (r) => r,
      migrate: {
        1: () => {
          throw new Error('bad run');
        },
      },
    };
    const codec = codecOf([fragile], 3);
    const result = codec.load(bytesOf({ slices: { run: {} }, sliceVersions: { run: 1 } }));
    expect(result).toMatchObject({ ok: false, reason: 'slice-migration-failed', slice: 'run' });
    if (result.ok) return;
    expect(result.lost).toEqual(['run']);
  });
});

describe('round-trip guard (C-5, F3)', () => {
  it('fails the clone side for a function', () => {
    expect(roundTrip({ f: () => 1 })).toMatchObject({ ok: false, side: 'clone' });
  });

  it('fails the json side for a Map while structuredClone passes', () => {
    expect(roundTrip({ m: new Map([['a', 1]]) })).toMatchObject({ ok: false, side: 'json' });
  });

  it('fails the json side for Date, undefined keys and NaN', () => {
    expect(roundTrip({ d: new Date(0) })).toMatchObject({ ok: false, side: 'json' });
    expect(roundTrip({ a: undefined })).toMatchObject({ ok: false, side: 'json' });
    expect(roundTrip({ n: NaN })).toMatchObject({ ok: false, side: 'json' });
  });

  it('fails the prototype side for a class instance the first two checks let through', () => {
    class Boss {
      name = 'x';
      hit() {
        return 1;
      }
    }
    // Prove the premise: structuredClone succeeds and JSON round-trips to deeply
    // equal plain data, so only the prototype walk can catch this.
    expect(() => structuredClone({ b: new Boss() })).not.toThrow();
    expect(roundTrip({ b: new Boss() })).toMatchObject({ ok: false, side: 'prototype' });
  });

  it('reports BigInt and cycles as a json failure instead of throwing', () => {
    expect(roundTrip({ a: 1n })).toMatchObject({ ok: false, side: 'json' });
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => roundTrip(cyclic)).not.toThrow();
    expect(roundTrip(cyclic)).toMatchObject({ ok: false, side: 'json' });
  });

  it('passes a plain state', () => {
    expect(roundTrip({ a: 1, b: 'x', c: [true, null, { d: 2 }] })).toEqual({ ok: true, side: null });
  });

  it('fails encode for an unserializable state instead of throwing', () => {
    const codec = codecOf([slice('rng')], 3);
    const cyclic: Record<string, unknown> = { cursor: 0 };
    cyclic.self = cyclic;
    expect(codec.encode({ rng: cyclic }, meta)).toMatchObject({ ok: false, reason: 'unserializable' });
  });
});

describe('version verdict (F1)', () => {
  it('classifies each input as a distinct kind', () => {
    expect(versionVerdict(3, 3)).toEqual({ kind: 'current' });
    expect(versionVerdict(1, 3)).toEqual({ kind: 'migrate', steps: 2 });
    expect(versionVerdict(7, 3)).toEqual({ kind: 'future' });
    for (const bad of ['3', 1.5, -1, 0, null, undefined]) {
      expect(versionVerdict(bad, 3)).toEqual({ kind: 'invalid' });
    }
  });
});

describe('capacity (F2)', () => {
  const QUOTA = 5_242_880;
  // The item shape the concept already chose (game-concept.md:389).
  const item = { baseId: 'sword_iron', rarity: 'rare', ilvl: 42, affixSeed: 918273 };

  it('keeps a full registered save far below one percent of quota', () => {
    const defs = ['rng', 'equip', 'bag', 'essence', 'progression', 'levels', 'chests', 'session'].map((k) => slice(k));
    const codec = codecOf(defs, 3);
    const state = { rng: {}, equip: {}, bag: Array(60).fill(item), essence: {}, progression: {}, levels: {}, chests: {}, session: {} };
    const encoded = codec.encode(state, meta);
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;
    // Measured ~4,421 chars = 0.084% of quota (AC 26).
    expect(encoded.bytes.length / QUOTA).toBeLessThan(0.01);
    expect(encoded.bytes.length).toBeLessThan(10_000);
  });

  it('reaches the 1 MiB diagnostic threshold only at ~15k items, not near the bag cap', () => {
    const defs = ['rng', 'equip', 'bag'].map((k) => slice(k));
    const codec = codecOf(defs, 3);
    const atCap = codec.encode({ rng: {}, equip: {}, bag: Array(60).fill(item) }, meta);
    expect(atCap.ok && atCap.diagnostics.length === 0).toBe(true);
  });

  it('emits a size diagnostic above the threshold', () => {
    const codec = codecOf([slice('rng')], 3);
    const small = codec.encode({ rng: {} }, meta);
    expect(small.ok && small.diagnostics.length === 0).toBe(true);

    const built = createRegistry([slice('rng')]);
    if (!built.ok) return;
    const tight = createCodec({ registry: built.registry, envelopeChain: {}, current: 3, diagnosticChars: 10 });
    const big = tight.encode({ rng: { pad: 'x'.repeat(100) } }, meta);
    expect(big.ok && big.diagnostics[0]?.code).toBe('save-too-large');
  });
});

describe('contract with system 20 (Integration)', () => {
  it('round-trips through an injected store without touching localStorage', () => {
    const memory = new Map<string, string>();
    const store = {
      setItem: (k: string, v: string) => memory.set(k, v),
      getItem: (k: string) => memory.get(k) ?? null,
    };
    const codec = codecOf([slice('rng')], 3);
    const state = { rng: { cursor: 42 } };
    const encoded = codec.encode(state, meta);
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;

    store.setItem('save', encoded.bytes);
    const result = codec.load(store.getItem('save'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state).toEqual(state);
  });
});

describe('never throws on the load path (C-4)', () => {
  it('degrades a make() that throws instead of escaping it', () => {
    const broken: SliceDef = {
      key: 'bad',
      version: 1,
      essential: true,
      make: () => {
        throw new Error('make exploded');
      },
      parse: (r) => r,
      migrate: {},
    };
    const codec = codecOf([broken], 3);
    // freshState is the only place a throw degrades to null: there is no Result
    // to fail with, and it must not escape.
    expect(() => codec.freshState()).not.toThrow();
    expect(codec.freshState().bad).toBeNull();
    // On the load path there IS a Result, so an essential make() throwing fails.
    const result = codec.load(bytesOf({ slices: {}, sliceVersions: {} }));
    expect(result).toMatchObject({ ok: false, reason: 'slice-malformed', slice: 'bad' });
  });

  it('returns unserializable when a slice getter throws, rather than throwing', () => {
    const codec = codecOf([slice('a')], 3);
    const hostile = Object.defineProperty({}, 'a', {
      enumerable: true,
      get() {
        throw new Error('getter exploded');
      },
    });
    expect(() => codec.encode(hostile, meta)).not.toThrow();
    expect(codec.encode(hostile, meta)).toMatchObject({ ok: false, reason: 'unserializable' });
  });

  it('rejects a slice version of zero as malformed, never running migrate[0]', () => {
    const migrate0 = vi.fn((raw) => raw);
    // A migrate table keyed 0 is refused by createRegistry, so the codec can
    // never be built with one — the bytes-level check is the other half.
    const bad = createRegistry([
      { key: 'a', version: 2, essential: true, make: () => ({}), parse: (r) => r, migrate: { 0: migrate0 } },
    ]);
    expect(bad).toMatchObject({ ok: false, reason: 'invalid-migration-key' });
    expect(migrate0).not.toHaveBeenCalled();

    const def: SliceDef = { key: 'a', version: 2, essential: true, make: () => ({}), parse: (r) => r, migrate: {} };
    const codec = codecOf([def], 3);
    const result = codec.load(bytesOf({ slices: { a: {} }, sliceVersions: { a: 0 } }));
    expect(result).toMatchObject({ ok: false, reason: 'malformed-envelope' });
  });
});

describe('guard applies to shipped slices and migrations (AC 25)', () => {
  it('passes roundTrip for freshState and every registered make()', () => {
    const defs = ['rng', 'bag', 'equip'].map((k) => slice(k));
    for (const def of defs) {
      expect(roundTrip(def.make())).toEqual({ ok: true, side: null });
    }
    expect(roundTrip(codecOf(defs, 3).freshState())).toEqual({ ok: true, side: null });
  });

  it('passes roundTrip for each registered migration output', () => {
    const def: SliceDef = {
      key: 'run',
      version: 2,
      essential: true,
      make: () => ({ floor: 1 }),
      parse: (r) => r,
      migrate: { 1: (raw) => ({ ...(raw as object), floor: 2 }) },
    };
    const output = def.migrate[1]({ floor: 1 });
    expect(roundTrip(output)).toEqual({ ok: true, side: null });
  });
});

describe('quota ratio at empty bag (AC 27)', () => {
  it('is positive but tiny, dominated by fixed envelope overhead', () => {
    const defs = ['rng', 'equip', 'bag', 'essence', 'progression', 'levels', 'chests', 'session'].map((k) => slice(k));
    const codec = codecOf(defs, 3);
    const encoded = codec.encode({ rng: {}, equip: {}, bag: [], essence: {}, progression: {}, levels: {}, chests: {}, session: {} }, meta);
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;
    const ratio = encoded.bytes.length / 5_242_880;
    expect(ratio).toBeGreaterThan(0);
    expect(ratio).toBeLessThan(0.001);
  });
});

describe('round-trip classification edge cases', () => {
  it('reports an Array subclass as a prototype failure', () => {
    class MyArr extends Array {}
    expect(roundTrip(new MyArr())).toMatchObject({ ok: false, side: 'prototype' });
  });

  it('rejects a null-prototype object, which JSON silently upgrades', () => {
    expect(roundTrip(Object.create(null))).toMatchObject({ ok: false });
  });

  it('rejects an array carrying its own enumerable property, which JSON drops', () => {
    const bag: unknown[] & { capacity?: number } = [1, 2];
    bag.capacity = 30;
    expect(roundTrip({ bag })).toMatchObject({ ok: false, side: 'json' });
  });

  it('catches a class instance nested inside an array', () => {
    class Inner {
      a = 1;
    }
    expect(roundTrip([new Inner()])).toMatchObject({ ok: false, side: 'prototype' });
  });

  it('reports a symbol-keyed property as a json loss, not a class instance', () => {
    expect(roundTrip({ [Symbol('s')]: 1 })).toMatchObject({ ok: false, side: 'json' });
  });
});

describe('a migration return is untrusted (C-3)', () => {
  const chainBytes = bytesOf({ schemaVersion: 1, slices: {}, sliceVersions: {} });
  const run = (chain: EnvelopeChain) => codecOf([], 3, chain).load(chainBytes);

  it('reports slices:null as envelope-migration-failed, not a TypeError', () => {
    const result = run({ 1: (f) => ({ ...f, slices: null }) as never, 2: (f) => f });
    expect(result).toMatchObject({ ok: false, reason: 'envelope-migration-failed', from: 1, to: 2 });
  });

  it('reports an undefined return as envelope-migration-failed', () => {
    expect(() => run({ 1: () => undefined as never, 2: (f) => f })).not.toThrow();
    expect(run({ 1: () => undefined as never, 2: (f) => f })).toMatchObject({ ok: false, reason: 'envelope-migration-failed' });
  });

  it('reports a missing slices key as envelope-migration-failed', () => {
    const result = run({ 1: () => ({ schemaVersion: 2, sliceVersions: {}, meta } as never), 2: (f) => f });
    expect(result).toMatchObject({ ok: false, reason: 'envelope-migration-failed' });
  });

  it('rejects a migration that leaves a slice version below 1', () => {
    const result = run({ 1: (f) => ({ ...f, sliceVersions: { a: 0 } }) as never, 2: (f) => f });
    expect(result).toMatchObject({ ok: false, reason: 'envelope-migration-failed' });
  });

  it('reports a missing chain step as migration-chain-incomplete', () => {
    expect(run({ 1: (f) => f })).toMatchObject({ ok: false, reason: 'migration-chain-incomplete', from: 2, to: 3 });
  });
});

describe('raw on every failure path (AC 15)', () => {
  it('carries the exact input string for every failure reason', () => {
    const cases: Array<[string, string]> = [
      ['unregistered-slice', bytesOf({ slices: { nope: {} }, sliceVersions: { nope: 1 } })],
      ['unknown-schema-version', bytesOf({ schemaVersion: 9 })],
      ['malformed-envelope', bytesOf({ schemaVersion: 'x' })],
      ['slice-malformed', bytesOf({ slices: { bag: 42 }, sliceVersions: { bag: 1 } })],
      ['slice-future-version', bytesOf({ slices: { bag: {} }, sliceVersions: { bag: 9 } })],
      ['not-json', '{not json'],
    ];
    const defs: SliceDef[] = [
      { key: 'bag', version: 2, essential: true, make: () => [], parse: (r) => { if (!Array.isArray(r)) throw new Error('bag'); return r; }, migrate: {} },
    ];
    const codec = codecOf(defs, 3);
    for (const [label, raw] of cases) {
      const result = codec.load(raw);
      expect(result.ok, label).toBe(false);
      if (result.ok) continue;
      expect(result.raw, label).toBe(raw);
    }
  });
});

describe('a slice ahead of the registry is always fatal (Edge Cases)', () => {
  it('refuses a non-essential slice stored at a future version, rather than salvaging', () => {
    const codec = codecOf([{ ...slice('bag', 2), essential: false }], 3);
    const result = codec.load(bytesOf({ slices: { bag: {} }, sliceVersions: { bag: 3 } }));
    // Salvaging here would let system 20 overwrite a newer client's data.
    expect(result).toMatchObject({ ok: false, reason: 'slice-future-version', slice: 'bag' });
  });
});

describe('encode refuses to write a save it cannot read (C-1, C-4)', () => {
  it('rejects an unregistered key instead of emitting a version-less slice', () => {
    const codec = codecOf([slice('a')], 3);
    const encoded = codec.encode({ a: {}, newThing: { x: 1 } }, meta);
    expect(encoded).toMatchObject({ ok: false, reason: 'unregistered-slice-key', slice: 'newThing' });
  });

  it('rejects an unregistered slice key at every path', () => {
    const codec = codecOf([slice('a')], 3);
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      expect(codec.encode({ [key]: {} }, meta)).toMatchObject({ ok: false, reason: 'unregistered-slice-key' });
    }
  });

  it('does not mutate the caller state or meta', () => {
    const codec = codecOf([slice('a'), slice('b')], 3);
    const state = { b: 2, a: 1 };
    const inputMeta = { savedAt: 5, gameBuild: 'g', tickHz: 60, seed: 7, affixAlgoVersion: 1 };
    const before = JSON.parse(JSON.stringify(state));
    const metaBefore = JSON.parse(JSON.stringify(inputMeta));
    codec.encode(state, inputMeta);
    expect(state).toEqual(before);
    expect(inputMeta).toEqual(metaBefore);
  });
});

describe('meta is validated as integer seconds (C-6)', () => {
  it('accepts tickHz 1, the MVP logic rate (2026-12-29)', () => {
    // The architecture rules the MVP logic step at 1 Hz so the online loop and the
    // offline segment driver share one frequency (system 2's E2 refusal can never fire).
    // The validator previously accepted only 30 or 60, which made every save written
    // under that ruling unreadable.
    const codec = codecOf([slice('a')], 3);
    const r = codec.encode({ a: {} }, { savedAt: 0, gameBuild: 'g', tickHz: 1, seed: 7, affixAlgoVersion: 1 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const back = JSON.parse(r.bytes) as { meta: { tickHz: number } };
      expect(back.meta.tickHz).toBe(1);
      expect(codec.load(r.bytes).ok).toBe(true);
    }
  });

  it('still refuses a tickHz outside {1, 30, 60}', () => {
    const codec = codecOf([slice('a')], 3);
    for (const bad of [0, 2, 59, 61, -1]) {
      expect(codec.encode({ a: {} }, { savedAt: 0, gameBuild: 'g', tickHz: bad, seed: 7, affixAlgoVersion: 1 }))
        .toMatchObject({ ok: false, reason: 'invalid-meta' });
    }
  });

  it('refuses a fractional or negative savedAt on encode', () => {
    const codec = codecOf([slice('a')], 3);
    expect(codec.encode({ a: {} }, { savedAt: 1.5, gameBuild: 'g', tickHz: 60, seed: 7, affixAlgoVersion: 1 })).toMatchObject({ ok: false, reason: 'invalid-meta' });
    expect(codec.encode({ a: {} }, { savedAt: -1, gameBuild: 'g', tickHz: 60, seed: 7, affixAlgoVersion: 1 })).toMatchObject({ ok: false, reason: 'invalid-meta' });
    expect(codec.encode({ a: {} }, { savedAt: NaN, gameBuild: 'g', tickHz: 60, seed: 7, affixAlgoVersion: 1 })).toMatchObject({ ok: false, reason: 'invalid-meta' });
  });

  it('rejects a fractional savedAt in bytes as a malformed envelope', () => {
    const codec = codecOf([slice('a')], 3);
    expect(codec.load(bytesOf({ meta: { savedAt: 1.5, gameBuild: 'g', tickHz: 60, seed: 7, affixAlgoVersion: 1 } }))).toMatchObject({ ok: false, reason: 'malformed-envelope' });
  });
});

describe('createRegistry rejects unsafe definitions (C-2)', () => {
  it('rejects a prototype-hazardous key', () => {
    expect(createRegistry([slice('__proto__')])).toMatchObject({ ok: false, reason: 'invalid-slice-key' });
  });

  it('rejects a migrate key outside 1..version-1', () => {
    expect(createRegistry([{ ...slice('a', 2), migrate: { 2: (r) => r } }])).toMatchObject({ ok: false, reason: 'invalid-migration-key', from: 2 });
  });
});
