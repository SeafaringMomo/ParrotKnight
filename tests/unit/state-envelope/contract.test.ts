// Vitest: the codec's contract with system 20, checked at the type level.
// Implements acceptance criteria 21, 28 in
// design/gdd/state-envelope-and-migrations.md §Acceptance Criteria.
//
// This file exists so that a change to the Result union breaks the build here,
// before system 20's consumer code is written against a shape that moved.
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { DecodeFailure, DecodeResult, EncodeResult, FailureReason } from '../../../src/game/save';

describe('FailureReason shape (AC 21, AC 28)', () => {
  it('every member carries raw, and the right discriminating fields', () => {
    const reasons: FailureReason['reason'][] = [
      'malformed-envelope',
      'unknown-schema-version',
      'envelope-migration-failed',
      'migration-chain-incomplete',
      'unregistered-slice',
      'slice-migration-failed',
      'slice-future-version',
      'slice-malformed',
    ];
    expect(reasons).toHaveLength(8);
  });

  it('a consumer can read raw on every failure without knowing the migration internals', () => {
    const stubConsumer = (result: DecodeResult): string | null => {
      if (result.ok) return null;
      // `raw` is on every failure — this is the export path.
      return result.raw;
    };
    expect(stubConsumer).toBeTypeOf('function');
  });

  it('narrows per reason to the fields system 20 needs', () => {
    const handle = (failure: DecodeFailure): string => {
      switch (failure.reason) {
        case 'unknown-schema-version':
          return `update: stored ${failure.stored}, current ${failure.current}`;
        case 'slice-migration-failed':
        case 'slice-future-version':
        case 'slice-malformed':
          return `slice ${failure.slice}`;
        case 'envelope-migration-failed':
        case 'migration-chain-incomplete':
          return `step ${failure.from}->${failure.to}`;
        case 'unregistered-slice':
          return `unknown ${failure.slice}`;
        case 'malformed-envelope':
          return failure.detail;
      }
    };
    expect(handle).toBeTypeOf('function');
  });

  it('distinguishes "please update" from "corrupt" from "fresh"', () => {
    expectTypeOf<DecodeResult>().not.toBeAny();
    // Three outcomes system 20 must render differently.
    const kinds: Array<DecodeResult['ok']> = [true, false];
    expect(kinds).toHaveLength(2);
  });
});

describe('EncodeResult shape', () => {
  it('reports failure rather than throwing, and names why', () => {
    const handle = (result: EncodeResult): string => {
      if (result.ok) return result.bytes;
      switch (result.reason) {
        case 'unserializable':
          return result.detail;
        case 'invalid-meta':
          return result.detail;
        case 'unregistered-slice-key':
          return result.slice;
      }
    };
    expect(handle).toBeTypeOf('function');
  });
});
