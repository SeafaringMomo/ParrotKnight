# offline-simulation — Review Log

## Review — 2026-12-12 — Verdict: NEEDS REVISION
Review mode: full · Workflow: full
Scope signal: XL
Specialists: systems-designer, game-designer, economy-designer, qa-lead, performance-analyst, lead-programmer, creative-director (synthesis)
Blocking items: 13 | Recommended: 13
Summary: The architecture survives — the purity contract, "at most one loss per absence", the provable 42,000 s loop bound, the C-3 call order, and "produces no strength" are all correct, and the X-item discipline is unusually good. What fails is the document and its seams: R5's pseudocode had no "reached a Boss floor" guard (every never-submitted save would stop on tick 1 and void 8 hours), R6's loop predicate omitted "blocked this absence" (a second loss per absence), `floor` was advanced twice on a Boss pass, `stepChests` and an essence writer were ghost symbols (AC36 forbids 18 writing either slice), the diagnosis seam dropped `axis`/`unit` and 10 never carried `BossDiagnosisInput`, and F5/F1 carried stale arithmetic. Creature-comfort findings: chest items opened by 21 are stamped `thisSession` — a Pillar 6 hole of ~45 essence/18.5 h that recurs, larger than X10 and refuting X10's "only hole" claim.
Prior verdict resolved: First review
Findings:
- [BLOCKING] Detailed Design / R3: "one room = 110 ticks" cannot compose with 10's per-room `stepFloor`; a chest boundary inside an encounter leaves the cursor order undefined
- [BLOCKING] Detailed Design / R6: the loop predicate omits "blocked this absence", so a loss below `STALL_THRESHOLD` re-enters the Boss floor and judges a second loss, violating 16 R3
- [BLOCKING] Detailed Design / R5: the pseudocode has no "reached a Boss floor" guard — a save that never submitted stops on tick 1 at floor 1 while 21 prints "stopped before the Boss"
- [BLOCKING] Detailed Design / R2 step 5: `walkStep` advances `floor` on every advance while `recordOfflineCheck(passed=true)` also does — a Boss pass skips a floor
- [BLOCKING] Dependencies / 11: `stepChests` is a ghost symbol (11 defines only `scheduledChests`) and no function appends to `chests.queue`, assigns `eventId` or draws `tier`; AC36 forbids 18 writing `chests.`
- [BLOCKING] Dependencies / 13: `overflowYield` is pure and returns no `essence` slice; 18 is forbidden to write `essence.`, so it must write a field it may not
- [BLOCKING] Acceptance Criteria / J: the diagnosis seam is broken three ways — 10's `FloorResult` carries no `BossOutcome`, 18 cannot assemble `BossDiagnosisInput`, and R7's `failedAxes: {axes, gap}` drops `unit` (17 F4 requires it)
- [BLOCKING] Dependencies / 7: `grantXP` is called on every encounter end (7 R2 allows only `win`/`retreat`) and `CombatOutcome` has no `xpReward` for `gain`
- [BLOCKING] Acceptance Criteria / AC36: "no direct writes to `progression.`/`essence.`" is unsatisfiable against R10's mutable draft — no correct implementation can pass
- [BLOCKING] Formulas / F5: the 48% filter figure is stale for band 1/2's defaults; recomputed 38.75 filtered / 103.75 admitted / n ≈ 82.5, and "the accumulator usually starts at 0" is false (persistent, quasi-uniform → ~41% of 8 h absences yield 1 essence)
- [BLOCKING] Formulas / F1: the per-floor lower bound is 2,210 not 2,200, `roomTimeSec`'s upper bound is 2,740 not 2,800 (room 20's encounter happens after `roomsDone = 20`), and the run bound is 33,150 not 33,000
- [BLOCKING] Formulas / F4: `TIMEOUT_SEC` is hardcoded 60 though 6 marks it a data file with safe range 20–120; at 120 the true bound is 51,000 s, so AC29's "≤ 42,000" is unsatisfiable within the declared range
- [BLOCKING] Acceptance Criteria: AC17 is unreachable at `N = 3`, AC33 demands a seventh `stopReason` the union and 21 both rule out, AC4 ignores the chest remainder, AC9's "`clear` state" is undefined, AC24/25 name `stepChests`, AC1 bundles an unblockable parity half, AC36/39/40/41 are not executable scans
- [RECOMMENDED] Economy / X10: chest items opened by 21 in the current session are stamped `thisSession` (1.0/item) — 30 chests ≈ 45 essence/18.5 h, recurring after clearing; larger than X10, which calls itself the only hole
- [RECOMMENDED] Economy / X10: the magnitude is understated — `bagDelta ≤ 60` refills roughly every 3.4 h, so three absences before clearing yield ~180 essence, not 60
- [RECOMMENDED] Player Fantasy: five identical `boss-lost` mornings are a receipt, not a decision; `AbsenceOutcome` carries no attempts-remaining, so the player cannot see the 5-loss countdown
- [RECOMMENDED] Edge Cases / E16: 18 says 21 shows "the road stood still" while 21's E4 says no panel is shown when the argument is `null` — the two cannot both hold
- [RECOMMENDED] UI Requirements: `elapsedUsed` is computed but never displayed, so a 168 h and an 18 h `stalled` absence render identically
- [RECOMMENDED] Formulas / F5: `bagDelta`/`overflowCount` exclude chest intake (~12% of an 8 h absence), so 21's "bag +N" under-reports
- [RECOMMENDED] Economy: the 23× active/passive ratio cannot hold on the offline path — the run is capped at 15.75 items/h and never reaches `LOOT_DAILY_RATE`
- [RECOMMENDED] Game Feel: four performance numbers are mutually exclusive and none is measured (7.6 ms / < 100 ms / concept 200–800 ms / 220 ms per clone); the largest missing cost is 6's `events[]`
- [RECOMMENDED] Dependencies / 20: 20 calls `simulate` only when `absent > 60`, so `elapsedSeconds = 0` never reaches 18 in production and AC27 is reachable only through 22
- [RECOMMENDED] Detailed Design / R1: `debugDiagnoses[]` is not in `simulate`'s return type though 22 and AC45 depend on it
- [RECOMMENDED] Dependencies: 20 is the actual caller (clamping, 60 s gate) yet is absent from the 13 upstreams; R13 is cited by 20 and the registry but the GDD has only R1–R12
- [RECOMMENDED] Formulas / F4: `MAX_EVENTS_PER_ENCOUNTER = 3` is the right number with the wrong attribution — it is 10 R4's one draw plus 9 F3's 1–2, not 9 alone
- [RECOMMENDED] Detailed Design: 10's per-floor `cleared` and 16's run-level `progression.cleared` share a name and will be confused

**Revisions applied 2026-12-12 after this review** (user rulings: 10 gets `advanceOneSecond`; `failedAxes` becomes a full `DiagnosisScalar`; chest items price by absence provenance; F4 parameterizes `TIMEOUT_SEC`). All 13 blocking groups landed in `offline-simulation.md` and `.en.md` — count 52 → 58 ACs (AC53–58 new), X13–X19 added, E17 added, OQ4/OQ7 added, `systems-index.md` row 18 corrected (58 ACs / `roomsDone 6` / 13 upstreams / simulated seconds) and set to **In Review**. The registry defects found here (`simulate` note "Returns null", `absenceOutcome`'s `elapsedSeconds` field name, `resolveFloorCombat`'s `[0, 120000]` output range) were **recorded, not fixed** — the registry needs regeneration.

> **Receipt note.** The hashes below stamp the **post-revision** content: the review itself ran on the pre-revision text, and every finding above was fixed afterward. A re-review is therefore required, and Phase 1's "unchanged since its last review, prior findings stand" branch does **not** apply to this entry even though the hashes match the files on disk.

Reviewed-Content-Hash: design/gdd/offline-simulation.md 15ba70ea4308928ac933766d89325d45b028cd55
Reviewed-Content-Hash: design/gdd/offline-simulation.en.md bc2a0ef8f2df65882bb8d24d5ba18db590e13c64
Reviewed-Content-Hash: design/registry/entities.yaml 210fc7a20ae1a1c085d7321bc0bae186ecf55cdf
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
Reviewed-Content-Hash: design/gdd/game-concept.md a70de1ee614ac0452ec31a9694df6a27245ae71c
Reviewed-Content-Hash: design/gdd/systems-index.md a36bd43a64de6f0ba912272755ed397fdfc3b350
Reviewed-Content-Hash: design/gdd/auto-explore-and-encounters.md 2b01ab93ae83e89cd925919845a48d42725f1a60
Reviewed-Content-Hash: design/gdd/combat-resolution.md f90e5c954d9d9ca9083a8a01c43703a1b98a460c
Reviewed-Content-Hash: design/gdd/chest-system.md 630cb522fb8761a080a99f8ce8bacf46ffe06d6d
Reviewed-Content-Hash: design/gdd/essence-and-dismantle.md 730f3c480016c50c6770dfdd9db9f16614b76bba
Reviewed-Content-Hash: design/gdd/xp-and-levels.md 2027d5cbe7e4249be59b8204349f0aecfc1d1803
Reviewed-Content-Hash: design/gdd/failure-diagnosis.md 7f3e8e444ee9f4cc6606dd63fa5cc1bd43c31c5c
Reviewed-Content-Hash: design/gdd/run-progression-stall-and-band-gate.md dff464994aede1e5d9b97986edd90a321d665aa0
Reviewed-Content-Hash: design/gdd/save-persistence.md e7c78cdc5a8cc041587f3cd0effef9f50f9fb004
Reviewed-Content-Hash: design/gdd/loot-and-auto-pickup.md 4e682d952410436b18d4a16eb8343bbf7128be93
Reviewed-Content-Hash: design/gdd/bag-cap.md dc68cb18940ffc589352790af9e5f7c512a71ff3
Reviewed-Content-Hash: design/gdd/boss-build-check.md 01645d5e2892f7b470746576ea9445403888f6f5
Reviewed-Content-Hash: design/gdd/return-summary-panel.md 3384a9087bb8793d70ff6efaf9a40bd1696579d1
Reviewed-Content-Hash: design/gdd/floor-and-boss-definitions.md a3da62846ce7cbec5d2183a3acca0118f9f29a7a
Reviewed-Content-Hash: design/gdd/counter-rng.md dcbd79f3f33a849676a169eb0a8f756cb0c05371
Reviewed-Content-Hash: design/gdd/equipment-and-statblock.md ef7c6930fe2c6cd137ea6c9f4dbfde758d2e27ae
