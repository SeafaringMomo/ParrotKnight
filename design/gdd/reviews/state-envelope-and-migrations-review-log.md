# Review Log — state-envelope-and-migrations.md

## Review — 2026-12-29 — Verdict: MAJOR REVISION NEEDED
Review mode: full · Workflow: full
Scope signal: L
Specialists: lead-programmer, systems-designer, qa-lead (game-designer subagent failed to launch — its config hook was permission-denied; that lens was run by the main session and is tagged [main] below)
Blocking items: 9 | Recommended: 8
Summary: The design is sound — the shell/content boundary, the three-failure-mode rationale, the C-3 stage ordering and the `salvaged` semantics all hold, and `src/game/save/codec.ts` tracks the intent closely. What failed was the contract layer: three mutually inconsistent `createCodec` signatures, a `decode`/`load` ambiguity, a C-1 JSON example its own pipeline would reject, an `EncodeResult` union dereferenced without narrowing, a `FailureReason` union that cannot carry `recovered`/`lost` (which AC17 requires), an unimplementable migration-output roundtrip guard, an F1 verdict (`invalid`) with no `FailureReason` exit, a C-2 table split by a blockquote, and a false `satisfies`/module-load completeness claim. All nine were small edits; together they meant a programmer could not build without guessing. Revisions were applied in the same session (see below); a re-review decides Approved.
Prior verdict resolved: First review
Findings:
- [BLOCKING] B-1 $createCodec$ has three incompatible signatures — AC1 positional `createCodec(registry, ENVELOPE_MIGRATIONS, 3)`, AC4 object `{envelopeMigrations:{1,2}, current:3}` (drops the registry), shipped `codec.ts:54` `{registry, envelopeChain, current}`. [lead-programmer][systems-designer]
- [BLOCKING] B-2 $decode$ vs $load$ unresolvable — line 95 gives them as synonyms, AC29 calls `decode(...)`, `src/` exports no `decode`. [lead-programmer][systems-designer]
- [BLOCKING] B-3 `.encode(...).bytes` dereferences the `EncodeResult` union without narrowing in AC1/AC26/AC29; does not compile under TS7 strict. [lead-programmer]
- [BLOCKING] B-4 C-1 JSON example contradicts C-2 — uses `rngCursor`/`equipped` as slice keys and `bag` as an array; stage 4 and stage 5 would reject the GDD's own example. [systems-designer]
- [BLOCKING] B-5 C-5 migration-output roundtrip guard is unimplementable — migrations declare no input domain, so there is nothing to enumerate. [lead-programmer]
- [BLOCKING] B-6 AC17 cannot be satisfied — no `FailureReason` member carries `recovered`/`lost`. [lead-programmer]
- [BLOCKING] B-7 F1's `kind:"invalid"` has no exit — not a `FailureReason` member, while C-3 stage 1 and Edge Cases map the same inputs to `malformed-envelope`. [systems-designer]
- [BLOCKING] B-8 C-2 slice table split by a blockquote between the `progression` and `levels` rows. [systems-designer][main]
- [BLOCKING] B-9 The `satisfies` + `tsc` and "module load" claims for the `ENVELOPE_MIGRATIONS` completeness invariant are both false (`CURRENT` is injected; numeric-range superset is not expressible); the shipped code correctly returns `migration-chain-incomplete` at load. [lead-programmer]
- [RECOMMENDED] R-1 F2 omits the `spec` field — uses `item_bytes = 68` and quotes 0.084% as the bound, while `bag-cap.md:211` measures 68/74/124 with a worst case of 0.147%. [systems-designer][main]
- [RECOMMENDED] R-2 The quota edge case states `~0.23%`, matching neither F2 (0.084%) nor `bag-cap.md` (0.147%) — a leftover typo. [systems-designer][main]
- [RECOMMENDED] R-3 Stale "undesigned" markers for systems 19 and 20 (both GDDs exist; 20 already lists 1 as a hard upstream). [main]
- [RECOMMENDED] R-4 `tickHz: 60` in the C-1 example and the AC1 fixture, while the meta table and `architecture.md:395` land `tickHz = 1` for the MVP. [main]
- [RECOMMENDED] R-5 F3's prototype walk throws on `null`, and its side-ordering was undeclared (a class instance holding a `Map` reports `json`, not `prototype`). [systems-designer]
- [RECOMMENDED] R-6 A `sliceVersions` entry for a slice absent from `slices` was silently ignored, never decided. [systems-designer]
- [RECOMMENDED] R-7 The version-before-shape ordering rule (Edge Cases) had no AC; `migration-chain-incomplete` and `invalid-migration-key` were also uncovered. [qa-lead][main]
- [RECOMMENDED] R-8 The MVP `essential` flags were never stated ("MVP may set all true" was a permission, not a decision), leaving `salvaged` unreachable in production. [main]
- [RECOMMENDED] QA: AC2 specified "exactly 4 rows" against a closed set of 8 and an example of 3; AC25 passed vacuously on a stub registry; AC28's `expectTypeOf` is a runtime no-op under `vitest run`; AC7 did not name the envelope chain. [qa-lead]
- [RECOMMENDED] QA: AC26's "~12× headroom" was threshold-relative (quota headroom is ~1,190×), so a 10× regression would pass the 1% gate silently. [qa-lead]

**Revisions applied in-session (2026-12-29), all nine blocking items plus R-1–R-8 and the QA findings:**
- B-1/B-2/B-3: AC1 and AC4 rewritten to the single object signature `createCodec({ registry, envelopeChain, current })`; `decode` removed everywhere in favour of `load`; `.bytes` reads now narrow the union first; the same fixes mirrored into `.en.md`.
- B-4: C-1 example rewritten with `rng`/`equip`/`bag` keys, `bag` as an object, and `tickHz: 1` (also closes R-4).
- B-5: replaced with an explicit per-migration fixture table `{input → expectedOutput}`.
- B-6: added `type DecodeFailure = { ok:false; raw: string; recovered?: string[]; lost?: string[] } & FailureReason`.
- B-7: F1's `invalid` renamed to `malformed`, with a note mapping it one-to-one onto `reason:"malformed-envelope"`; `JSON.parse("null")` classified as malformed rather than fresh.
- B-8: blockquote moved below the C-2 table; all 8 slice rows restored contiguously.
- B-9: both false claims retracted in C-3 and Cross-References; the runtime `migration-chain-incomplete` path named instead.
- R-1/R-2: `spec` added to F2's variable table and boundary table (68/74/124; 0.084/0.090/0.147%); `~0.23%` corrected to 0.147%.
- R-3: systems 19 and 20 marked designed in Dependencies and Cross-References; the bidirectional to-do narrowed to system 32 only.
- R-5: null guard and the `clone → json → prototype` check order written into C-5.
- R-6: decided explicitly — a version entry for an absent slice is tolerated and ignored.
- R-7: AC30 (version verdict beats shape validation), AC31 (`migration-chain-incomplete`), AC32 (`invalid-migration-key`) added.
- R-8: all eight MVP slices recorded as `essential: true`, with AC16 identified as a contract test for a future slice.
- QA: AC2 rewritten against the 8-key closed set; AC25 gained its non-vacuity guard; AC26 gained the `spec` forms and a 0.2% regression target; AC28 reclassified as a compile-time test under `yarn test:typecheck`; AC7 names `ENVELOPE_MIGRATIONS[2]`.
All edits mirrored into `design/gdd/state-envelope-and-migrations.en.md`. Verified after editing: AC numbering contiguous 1–32 in both files, 8 slice rows in both C-2 tables, `gdd-structure-check` clean (8/8 sections, no placeholders), `registry.sh validate` zero errors, 68/68 unit tests pass.

**Known gap in this review's coverage:** the `game-designer` specialist never ran (its gate hook was permission-denied in this session) and its findings are tagged `[main]`, not independent. `qa-lead` returned after the report was drafted; its findings are folded in above.

Reviewed-Content-Hash: design/gdd/state-envelope-and-migrations.md ffd2b1773e121542b8f8f05fd246661e219060ab
Reviewed-Content-Hash: design/gdd/state-envelope-and-migrations.en.md 99ef7a0171fb496cd7cbcfa7721eacebabbf8c41
Reviewed-Content-Hash: design/registry/entities.yaml 67d855128b36d31cb5a12e2666381ca383b75b17
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
Reviewed-Content-Hash: design/gdd/game-concept.md 554c7d257c7cf8f48ad21bb36ecc5b09723238a8
Reviewed-Content-Hash: docs/engine-reference/web/breaking-changes.md 0b9fe8a9f3edd92f2e48eb8956038366b4bb1d97
Reviewed-Content-Hash: src/game/save/codec.ts 1846ffa2255932f08a2eb08722ee7346d1718c47
Reviewed-Content-Hash: src/game/save/types.ts a42c149c45e93b069357c043951dd43304b993ab
Reviewed-Content-Hash: design/gdd/save-persistence.md 778c45cf2b157be1f292e87c6592f4678edee240
