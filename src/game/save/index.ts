// System 1 — public surface.
// Implements: design/gdd/state-envelope-and-migrations.md
//
// Everything here is pure: no localStorage, no DOM, no Node globals. Storage and
// transport belong to system 20 and system 32.

export { createCodec, versionVerdict } from './codec';
export type { Codec, CodecDeps, EnvelopeChain, EnvelopeMigration } from './codec';
export { createRegistry, registeredKeys } from './registry';
export type { Registry, RegistryFailure, RegistryResult } from './registry';
export { findNonPlainObject, roundTrip } from './roundtrip';
export type { RoundTripResult, RoundTripSide } from './roundtrip';
export type {
  DecodeFailure,
  DecodeResult,
  Diagnostic,
  EncodeResult,
  EnvelopeMeta,
  FailureReason,
  SaveFile,
  SliceDef,
  SliceMap,
} from './types';
