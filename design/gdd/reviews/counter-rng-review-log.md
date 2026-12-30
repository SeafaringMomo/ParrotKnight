# Review Log — counter-rng.md

## Review — 2026-12-30 — Verdict: MAJOR REVISION NEEDED
Review mode: full · Workflow: full
Scope signal: M
Specialists: systems-designer, lead-programmer, qa-lead (game-designer subagent could not launch — its gate hook is a config command this session's permissions deny; that lens was run by the main session and is tagged [main])
Blocking items: 6 | Recommended: 7
Summary: The design is the strongest GDD reviewed so far — every hash32 literal was recomputed and is exactly right (AC1–AC5, AC13, AC15, and the two 2026-12-28 boundary fixes at 4209281346 / 465945511), the distribution evidence is real, and the argument for why order-independence requires domain separation is correct. What failed is the landing: four ACs pin to `src/game/rules.ts`, which `architecture.md:145` deletes when this system lands; R5 calls `makeRng` "not public" while AC52 requires importing it; F4's guard admits a 2× bias in `W ∈ (2³¹, 2²³²]` and its stated justification describes a range the guard already rejects; the F3 bias table's `span=3` row is off by 10.9×; and the `tickHz` ACs use `10`, which system 1 rejects before E2 can run. All are contract defects, none is a design error. Revisions applied in-session; a re-review decides Approved.
Prior verdict resolved: First review
Findings:
- [BLOCKING] B-1 AC49/AC50/AC52/AC53 pin to `src/game/rules.ts`, which `architecture.md:145` schedules for deletion when system 2 lands (`makeRng` moves to `rng/`, the rest deleted). Four ACs target a file that will not exist. [lead-programmer]
- [BLOCKING] B-2 R5 says `makeRng` is "不是本系统的对外接口" / "内部封装，非公开接口", while AC52 requires importing it and system 3 is a declared consumer. [lead-programmer]
- [BLOCKING] B-3 F4's guard is `W > 0xFFFFFFFF`; for `W ∈ (2³¹, 2³²]`, `floor(2³²/W)=1` and the low indices get exactly 2× the probability. Verified `max/min = 2.000×` at `W = 2³¹+1`, `3×10⁹`, `2³²−1`. Line 376's justification (`W > 2^32` → `h mod W = h`) describes a range the guard already rejects. [systems-designer]
- [BLOCKING] B-4 The F3 bias table's `span=3` row reads `6.4×10⁻⁹ %`; `1/floor(2³²/3) = 6.98×10⁻⁸ %`, off by 10.9×. The other three rows (`100`, `10⁶`, `10⁹`) are correct. [systems-designer]
- [BLOCKING] B-5 AC45/AC46 inject `tickHz = 10`, which system 1 stage 1 rejects as `malformed-envelope` (`state-envelope-and-migrations.md:155`, `codec.ts:82`) before E2's comparison runs; AC47 likewise. [systems-designer][lead-programmer]
- [BLOCKING] B-6 X1 (the 2-arg `resolveBoss`) is marked 待批, but `systems-index.md` contradicts itself (line 219 3-arg, line 138 2-arg) and `boss-build-check.md:100` already implements the 2-arg form with a `length === 2` assertion. A user ruling is needed; not editable by this system. [main]
- [RECOMMENDED] R-1 `unknown-rng-domain` (R3 rule 2) has no AC and no home: F1a validates only `isUint32`, so `hash32(7,4,0,0)` is silently accepted. [systems-designer][lead-programmer]
- [RECOMMENDED] R-2 Negative `h` is silently wrong: `rangeDraw(-1,2,6)` returns 1 (below `lo`), `weightedPick(-1,[1,4,3,1])` returns index 0. No AC covers it. [lead-programmer]
- [RECOMMENDED] R-3 R2's `allocEvent` has three descriptions (scalar mutator at line 89, pure `{eventId,nextCursor}` in F5, mutating wrapper in E2's table). [systems-designer][qa-lead]
- [RECOMMENDED] R-4 AC44 accepts `cursor = 0xFFFFFFFF` (a loadable-but-terminal save) with no specified caller behaviour. [systems-designer]
- [RECOMMENDED] R-5 Error identity is message-string only across six `RangeError` codes; no `.code`, no result type; no catch seam named for E7. [lead-programmer]
- [RECOMMENDED] R-6 OQ8's claim that TypeScript "无法表达值域恰好 0..N" is inaccurate: a frozen `as const` tuple + `IndexOf` mapped type makes contiguity structural. AC54's "build-time check" cannot fail a build in the current object form. [lead-programmer]
- [RECOMMENDED] R-7 `span` is never declared as a variable in F3, though both the bias and safe-range tables key on it. [systems-designer]
- [RECOMMENDED] QA: AC7's tolerance [15,17] admits a dead bit (a fully dead seed bit yields 15.485, still passing); AC14/AC16 are IEEE-754 tautologies with unspecified enumeration; AC22's 1.0 pp at n=200k is ~14σ; AC32/33/34/35 assume a mutating object F5 does not take; AC50's "strip comments" has no reproducible implementation (should be ESLint); AC52 passes despite `rules.ts:30`'s `seed | 0` ToInt32 wrap; AC19's `hi = 0xFFFFFFFF` exceeds F3's then-declared `hi ≤ 2³¹−1`. [qa-lead]

**Correction to the main review, recorded so the history is honest:** the main reviewer initially dismissed the F3 domain concern (claiming the declared domain already permits `span = 2³²`). That is true only for `lo=−2³¹, hi=2³¹−1`; **AC19 uses `hi = 0xFFFFFFFF`, which exceeds the declared `2³¹−1`** — both systems-designer and qa-lead were right and the main reviewer was wrong. Fixed by widening F3's `lo`/`hi` to the full integer range.

**Revisions applied in-session (2026-12-30):**
- B-1/B-2: R5 rewritten as "exported helper, not part of the counter-based interface", with rule 4 naming `src/game/rng/` as the module home and the `rules.ts` deletion stated. AC49/AC50/AC52/AC53 retargeted to `rng/`.
- B-3: F4's bound lowered to `0x7FFFFFFF` (2³¹−1); F4a item 2 rewritten with the measured 2× bias and a note that the old justification addressed the wrong range; new boundary row `[2^31, 1]`; AC55 added; Tuning Knobs weight bound updated.
- B-4: `span=3` corrected to `7.0×10⁻⁸ %`, the "below 10⁻⁸" claim to "below 10⁻⁷", with a correction note.
- B-5: AC45 → `stored=60,current=1`; AC46 → both `1`; new AC45a separates `invalid-meta` from `tick-hz-mismatch`; AC47 restated as an envelope-stage rejection; OQ5 closed at `tickHz = 1`.
- B-6: **not edited** — an index-level contradiction needing a user ruling. X1's row and a new note record that line 219 (3-arg) contradicts line 138 + `boss-build-check.md:100` (2-arg), and that AC51 is BLOCKED on the ruling rather than faked.
- R-1: F1a now also rejects an out-of-set domain as `unknown-rng-domain`; AC56 added.
- R-2: `h` validation required at F3/F4 entries as `h-not-uint32`; AC57 added; AC19a added for `rangeDraw(3,-10,10) === -7`.
- R-3: line 89 rewritten to destructure `{eventId, nextCursor}` and write back; AC33 states the write-back; AC32/34/35 rewritten off the mutating-object reading.
- R-4: AC44 records the terminal-cursor case against OQ6.
- R-6: OQ8 corrected; AC54 notes the `as const` object form cannot fail a build.
- R-7: `span` declared in F3's variable table; `lo`/`hi` widened to `−2³¹ … 2³²−1`.
- QA: AC7 tolerance tightened to a per-position [15.7,16.3] with a 14.5 floor; AC14/AC16 enumeration pinned; AC22 tightened to 0.4 pp with the `h` source named; AC50 reclassified as an ESLint lint rule; AC52 asserts the exact value `0.8964226141106337` and requires `-1`/`2³²` to be rejected rather than wrapped; AC19 reconciled against the Tuning Knobs safe range.
All edits mirrored into `design/gdd/counter-rng.en.md`. Verified after editing: AC set identical in both files (1–54 plus 19a/45a, then 55–57), `gdd-structure-check` clean 8/8, `registry.sh validate` zero errors, 68/68 unit tests pass, and the new 2³¹ bound confirmed not to reject any real weight table (all are ~10⁶, the largest sum 1,000,000).

**Known gaps in this review's coverage:** the `game-designer` lens never ran as a specialist (permission-denied hook); `qa-lead` returned ~20 minutes in and its findings are folded in above rather than shaping the original verdict. `src/game/rng/` does not exist yet and `rules.ts` contains none of the specified functions, so AC1–AC47, AC51, AC53–AC57 are spec-first and untestable today; only AC49/AC50/AC52 are runnable — stated once here rather than per-AC.

Reviewed-Content-Hash: design/gdd/counter-rng.md a54a58138c69c878c789108b0f7efbff73b13034
Reviewed-Content-Hash: design/gdd/counter-rng.en.md b108c0ef62f2481646d170967775cb5135218ddd
Reviewed-Content-Hash: design/registry/entities.yaml 67d855128b36d31cb5a12e2666381ca383b75b17
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
Reviewed-Content-Hash: design/gdd/game-concept.md 554c7d257c7cf8f48ad21bb36ecc5b09723238a8
Reviewed-Content-Hash: design/gdd/systems-index.md ad9c3b6256c6bac960aa58ebb53354ce2cdc58a5
Reviewed-Content-Hash: design/gdd/state-envelope-and-migrations.md ffd2b1773e121542b8f8f05fd246661e219060ab
Reviewed-Content-Hash: design/gdd/boss-build-check.md ddc21fa9619dedad3df9dca0ec3d6a65bf293ff1
Reviewed-Content-Hash: docs/architecture/architecture.md dc6e98237dd97579baea8b6bedcabaf2a2b7fb90
Reviewed-Content-Hash: docs/architecture/ADR-0002-counter-based-rng.md e33cd5202a63d67bfc9681987a37af4f1919041f
Reviewed-Content-Hash: src/game/rules.ts 5077efc4f7a882a79892c6544e59b6a6bee07b22
