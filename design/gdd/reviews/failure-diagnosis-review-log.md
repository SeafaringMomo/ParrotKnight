# failure-diagnosis — Review Log

## Review — 2026-12-11 — Verdict: MAJOR REVISION NEEDED
Review mode: full · Workflow: full
Scope signal: L
Specialists: game-designer, systems-designer, qa-lead, ux-designer, lead-programmer, creative-director (synthesis)
Blocking items: 15 | Recommended: 12
Summary: The leg-readout layer (units, no short-circuit, cross-check intent) is sound, but the document could not be implemented as written: F1 re-added attribute points to a block that already contains them, omitted the boss-heal subtraction from `ttk` (so R10 would throw on every `sustain`/`dual` wall), and applied the stance to the heal leg where system 15 F3 does not — with the role of `assemble` invented rather than borrowed. The `hybrid 44/34/9/58` literal was a VIT-truncation misread: read as the 5-tuple `44/34/9/16/58`, `hybrid` PASSES Boss 15 at 540/580, so the "585/580 contradiction" against system 4 is retired. `kind='run'` has no shipped caller; the stance sentence is structurally unproducible; the scalar compared damage/ms/milli‰/s in one `max`. Revised boss-only: output contract authored in `## Types`, F1–F5 rewritten with verified integer literals, a legal dual-wall witness (`30/50/8/21/52`) carries the 45/15 two-mechanism lesson, note semantics changed to individually-sufficient causes + `coFaultCount`, R11 split into R11a/R11b, `kind='run'` parked behind OQ4.
Prior verdict resolved: First review
Findings:
- [BLOCKING] Formulas / F1: `assemble(block, points, POINT_VALUE)` does not exist — system 15 F1 is identity; re-adding points would double-count, since system 5 line 289 already folds `Σflat` into `block`
- [BLOCKING] Formulas / F1: `ttk` omitted the boss-heal subtraction that system 15 F2 performs, so the `ttk` leg diverges from upstream on every `sustain`/`dual` wall and R10 throws
- [BLOCKING] Formulas / F1: the heal leg applied the stance companion (−2916), but system 15 F3 does not (−12916); the asymmetry is upstream's and must be mirrored per-leg
- [BLOCKING] Formulas / F1 (literals): `hybrid 44/34/9/58` dropped the VIT dimension — correct is 5-tuple `44/34/9/16/58`, which PASSES Boss 15 at 540/580; the "585/580 vs system 4" contradiction is a misread, not an arithmetic error
- [BLOCKING] Detailed Design / R2–R3: R3 cited "system 6 line 636" for the no-recompute rule — no such sentence exists; it is system 15 line 260 only. `CombatOutcome` also has no `hits` field
- [BLOCKING] Detailed Design / R2: `kind='run'` has no production caller (18 diagnoses only boss defeats; 10 never pauses on a floor failure) and its formulas cannot align with system 6
- [BLOCKING] Detailed Design / R7 + Formulas / F3: `argmax` note semantics contradicted R7's own absolute-value wording and hid the second sufficient mechanism (corrosion alongside penetration)
- [BLOCKING] Formulas / F4 (scalar): `gap = max over failedLegs |actual − threshold|` compared `damage`, `ms`, `milli‰/s` across one `max` — could name one axis and print another's number; direction prose was also reversed for `heal`
- [BLOCKING] Detailed Design / R4 + R12: the stance sentence "你选的姿态没有回答这面墙" is structurally unproducible — every attributable stance mechanism neutralises toward worse, so its contribution is always ≤ 0
- [BLOCKING] Detailed Design / R9: "must not modify build/bossDef/outcome" read as forbidding F2's neutralisation; needed to say "never mutate caller objects, neutralise on local copies"
- [BLOCKING] Detailed Design / R11: "no history" one-clause rule conflated cross-attempt history with a read-only diff of two submitted snapshots that system 8 already promises
- [BLOCKING] Document structure: no `## Types` block — `Leg`, `Mechanism`, `Unit`, `Measure`, `LegDiagnosis`, `Diagnosis`, `DiagnosisScalar` and the error classes were all undefined
- [BLOCKING] Acceptance Criteria: AC12 asserted the `burst` heal value for a leg where `burst` is not applied (unreachable); AC16–AC19 carried the truncated hybrid; AC21b/AC29 unreachable; AC40's leg order contradicted `legsFor`
- [BLOCKING] Dependencies / Cross-References: "全部未设计" was false (18 and 21 have GDDs); X3's "system 8 does not list 17" was false; `art/art-bible.md` path wrong (should be `design/art/art-bible.md`); X labels collided with Interactions
- [BLOCKING] Edge Cases / E4: `{kind:'config-error', legs:[]}` was a shape not covered by any declared type, and `permastunned` cannot reach the MVP with run deferred
- [RECOMMENDED] Player Fantasy: hero mock showed a 1-leg wall (Boss 5) while the text promised "three rows"; replaced with the dual-wall witness (1 ✗ + 2 ✓)
- [RECOMMENDED] Player Fantasy: the 20%/2%/7% stance figure is provisional — measured under the old `COMPANION_DAMAGE = 3` and never re-run
- [RECOMMENDED] Edge Cases: E1/E3/E14 wording tightened around the `Measure = number | 'INFINITY'` sentinel (`Infinity − Infinity` is `NaN`; `JSON.stringify(Infinity)` is `null`)
- [RECOMMENDED] Dependencies: run-only edge cases (E4/E11/E13) moved under a Deferred section rather than appearing as live Boss behaviour
- [RECOMMENDED] Tuning Knobs: `EFFECTIVE_PEN_IN_WALL = true` had no formula branch — noted that a formula must be authored here before 15 could rule for it
- [RECOMMENDED] UI Requirements: the label map (防御/输出/续航) and the `✕`/`✓` grouping, marker position (leading), and 14px accessibility floor were underspecified
- [RECOMMENDED] UI Requirements: added the exit action and the error/degrade states to the UX flag
- [RECOMMENDED] Cross-References: added X7 (system 15's own F2/F3 stance asymmetry) — the upstream defect this GDD must mirror
- [RECOMMENDED] Cross-References: added X8 (system 8's comparison promise, now satisfied by R11b) and X9 (this review's index change)
- [RECOMMENDED] Open Questions: OQ6 split into three classes (`DiagnosisMismatch` evidence defect, `permastunned` content defect, `BuildError` input defect) rather than one
- [RECOMMENDED] Game Feel: "300 integer arithmetic" understated the worst case; corrected to 1 500–2 500 and named the solver cap as the real algorithmic risk
- [RECOMMENDED] Registry: `diagnose` notes repeated the bad hybrid literal and the `−12916` `burst` heal; both corrected

Reviewed-Content-Hash: design/gdd/failure-diagnosis.md 7f3e8e444ee9f4cc6606dd63fa5cc1bd43c31c5c
Reviewed-Content-Hash: design/gdd/failure-diagnosis.en.md 693d26e1ce4d8fd81c381deb979283205ecabe46
Reviewed-Content-Hash: design/registry/entities.yaml 210fc7a20ae1a1c085d7321bc0bae186ecf55cdf
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
Reviewed-Content-Hash: design/gdd/boss-build-check.md 01645d5e2892f7b470746576ea9445403888f6f5
Reviewed-Content-Hash: design/gdd/combat-resolution.md f90e5c954d9d9ca9083a8a01c43703a1b98a460c
Reviewed-Content-Hash: design/gdd/equipment-and-statblock.md ef7c6930fe2c6cd137ea6c9f4dbfde758d2e27ae
Reviewed-Content-Hash: design/gdd/attributes-and-derived-stats.md 3dd004285b1ce9f4354cc80b2245bee2f594354d
Reviewed-Content-Hash: design/gdd/companion-and-stances.md b0959d91467b57236d2aa6a3089610d6a1f41846
Reviewed-Content-Hash: design/gdd/floor-and-boss-definitions.md a3da62846ce7cbec5d2183a3acca0118f9f29a7a
Reviewed-Content-Hash: design/gdd/offline-simulation.md c7818463f105bac11d8f841dbc07ffe1ed0a3036
Reviewed-Content-Hash: design/gdd/return-summary-panel.md 3384a9087bb8793d70ff6efaf9a40bd1696579d1
Reviewed-Content-Hash: design/gdd/game-concept.md a70de1ee614ac0452ec31a9694df6a27245ae71c
Reviewed-Content-Hash: design/ux/return-summary.md 9c32120a36b011b3ae3705d81773a572bb78b434
Reviewed-Content-Hash: design/art/art-bible.md d60a54b672f404d4b08695dbea239557dc160b27
Reviewed-Content-Hash: design/gdd/systems-index.md 8abc6afe67b9bf78630c523c04752764d9b6dcc4
