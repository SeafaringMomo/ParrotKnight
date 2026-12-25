# vue-panels — Review Log

## Review — 2026-12-24 — Verdict: MAJOR REVISION NEEDED
Review mode: full · Workflow: full
Scope signal: XL
Specialists: game-designer, ux-designer, ui-programmer, systems-designer, qa-lead, art-director, lead-programmer (web engine authority), creative-director (synthesis)
Blocking items: 18 | Recommended: 10
Summary: The architecture intent is the best thing in the document — "snapshots in, intent out" is correct and the toolchain section is honestly sourced (T1–T4 all verified true against the repo). But the document asserted as fact five upstream interfaces that do not exist anywhere, marked 〔BLOCKED〕 the one function that was actually pinned (`respec`), inverted both of F1's tuning notes with a `max()` form that cannot produce either failure, evaluated a viewport-unit invariant against a content-unit formula so `pair` was unreachable exactly where AC-6 said it was reachable, and stated the phone boundary two opposite ways. Nineteen of twenty-three ACs were sound in shape but the coverage map overstated itself (R6, E4, E7, E9, E10 had no criterion) and absence tests passed on a blank render. Zero accessibility criteria existed on the only interactive surface in the game, while `accessibility-requirements.md` described those panels as "read-only or single-control each". Four direct contradictions with the art bible it claims to execute (amber in state 6, fail-red on an item card, ✕/✓ both forbidden and required, §3.4 misquoted). **All 18 blockers were revised in the same session**: R2 rebuilt from the registry, R8 added (phone readable-seven/writable-only-submit), R9 added (pre-first-boss submission, using system 16's `isBossFloor`), R10 added (input routing, with the `src/main.ts` key-handler story), F1 rewritten as a latch, F2 raised to 800 with the joint constraint and the X15 obligation on system 21, F3 given an explicit zero-padding budget, three new R-rule sets of criteria, and 43 ACs with positive controls and evidence paths. Registry corrected in the same pass (6 constants, 2 added). Not re-reviewed: the revision is unverified.
Prior verdict resolved: First review
Findings:
- [BLOCKING] Detailed Design / R2: five of eleven write paths named functions that exist in no upstream GDD (`setStance`, `dismantle`, `tierUp`, `setFilter`, discard); three signatures wrong (`spendPoint(attr,+1)`, `equip()`, `submit()`); the single 〔BLOCKED〕 — `respec` — was pinned at `attribute-points-and-respec.md:109`
- [BLOCKING] Detailed Design / R2: `filteredOut` treated as a slice field; it is a return value of system 9's `onCombatResult`
- [BLOCKING] Player Fantasy / UI Requirements: phone boundary stated two opposite ways (L546 "only four things" vs L557 "every other panel stays editable"), and AC-12 certified the wider reading
- [BLOCKING] Detailed Design / R9 (absent): system 8's E3 requires 25 to prompt a first submit before the first boss; no rule, state or AC existed
- [BLOCKING] Formulas / F3 + Tuning Knobs: `panelContentWidth` is content px, the invariant viewport px, with no padding or scrollbar defined — `pair` unreachable at the breakpoint where AC-6 asserted reachability
- [BLOCKING] Formulas / F3: `PAIR_MIN_COLUMN_PX = 372` sits 8 px below the width art bible §7.3 conflict 2 ruled unworkable (380–430), and was never computed
- [BLOCKING] Formulas / F1: `max(frameMs, MIN_PUBLISH_MS)` makes both tuning cells describe the opposite of the formula; `MIN ≤ 8` is inert; the 8–34 range is `frameMs` restated
- [BLOCKING] Tuning Knobs: the worked example ran backwards (raising the breakpoint adds slack), and all three "safe ranges" were false in isolation
- [BLOCKING] Detailed Design / R6 + UI Requirements: the essence panel must preview a derived result while R6 forbids deriving in a panel; system 13's second sink (`forgeSpec`, the directed purchase) was missing from both R2 and the panel
- [BLOCKING] Acceptance Criteria: zero accessibility criteria on the only interactive surface; `accessibility-requirements.md:87` falsely described the panels as "read-only or single-control each"
- [BLOCKING] Edge Cases / E7: claimed the focus-trap pattern was "already ruled" when `interaction-patterns.md:726` marks canvas↔DOM focus NOT SOURCEABLE, and `uiCapture` suspends pause while the accessibility file asserts pause is always reachable
- [BLOCKING] States and Transitions: `single` excluded bag-alone and equipment-alone (yet E1 creates equipment-alone); Esc in `pair` unstated; no rule for panels coexisting with 21/17/20 screens; grow-direction resize unstated
- [BLOCKING] Edge Cases / E1: dropped the player onto the read-only equipment panel with no reason shown and no message
- [BLOCKING] Visual/Audio: four direct art-bible contradictions — amber primary action inside state 6 (no warm colour, no exception), fail-red on the comparison (an item card, against "判红永不出现在物品卡上"), ✕/✓ both forbidden and required, §3.4 misquoted as "no easing" when it is "no easing loops"
- [BLOCKING] Game Feel vs Visual/Audio: "opens in ≤ 100 ms" vs "open/close 120–160 ms" with "opens" never defined
- [BLOCKING] Acceptance Criteria: header said 22 criteria where 23 were numbered; group labels misfiled; R6/E4/E7/E9/E10 uncovered; R7 had ten prohibitions and seven tests; absence tests passed on a blank render; no 〔UI〕 AC named a viewport or `production/qa/evidence/`
- [BLOCKING] Dependencies: nine of eleven declared statuses were stale against `systems-index.md`; system 11's prohibitions were claimed by 25 though 21 drives chest opening
- [BLOCKING] Toolchain: T2 and T3 are two independent build stops, T1 is conditional, and the unlisted blocker is `src/main.ts:22–25` swallowing Space/arrows with Escape bound to pause
- [RECOMMENDED] Detailed Design / R1: the reference-identity rule `shallowRef` depends on was never stated; `markRaw` on the snapshot is dead code
- [RECOMMENDED] Interactions: "open all" is a chest leftover — 21 owns opening since 2026-12-10
- [RECOMMENDED] Player Fantasy: the comparison column defines no unit, no "two thresholds", no rule for differing affix lists
- [RECOMMENDED] Visual/Audio: colour tokens almost entirely absent; §4.6 row-ordering backup channel dropped
- [RECOMMENDED] Open Questions: OQ3 assigned the art-bible conflict-1 ruling to a party in the dispute
- [RECOMMENDED] UI Requirements: submit buried in one table cell; `primary-action` says always visible
- [RECOMMENDED] Cross-References: the diagnosis screen has no owner — 17 explicitly disclaims it
- [RECOMMENDED] Bilingual: no Chinese companion; the project requires one
- [RECOMMENDED] Process: no ADR exists anywhere in `docs/architecture/`
- [RECOMMENDED] No CD-GDD-ALIGN line, unlike every other reviewed GDD

### Revision applied 2026-12-24 (same session, user-approved)

Files changed: `design/gdd/vue-panels.md`, `design/registry/entities.yaml`,
`design/accessibility-requirements.md`, `design/gdd/systems-index.md`.

Dispositions: R2 rebuilt from the registry (pinned vs 〔BLOCKED〕 per row);
R8 added (phone readable-seven, submit-only write); R9 added (pre-boss submit
bar); R10 added (input routing); F1 rewritten as a latch; F2 → 800 with the joint
constraint and X15 owed to system 21; F3 given `OVERLAY_PAD_PX`/`SCROLLBAR_PX`;
`safe ranges` replaced by one joint constraint; R6 narrowed to allow a named
upstream preview; 43 ACs with positive controls and evidence paths; accessibility
criteria added (AC-39–42); four art-bible contradictions removed; timing split
into first-paint vs transition; dependency statuses corrected; chest prohibitions
moved to 21; diagnosis-screen ownership recorded as ownerless (OQ4); OQ9–OQ12
added.

**Not done:** re-review (user chose to accept and move to ADR/toolchain), the ADR
itself, the bilingual companion.

**Still blocking implementation:** OQ2 (T1–T5 toolchain) and OQ11 (five missing
upstream write paths). Both are outside 25's authority.

Reviewed-Content-Hash: design/gdd/vue-panels.md f58f80b2164599b31561b3d60edf23113e4c0ed4
Reviewed-Content-Hash: design/registry/entities.yaml 985a5260436ff399c6312fdba25dfc1c8019bc9a
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
Reviewed-Content-Hash: design/accessibility-requirements.md 1efdecad5714f34299a73288160d72f6b1474350
Reviewed-Content-Hash: design/art/art-bible.md d60a54b672f404d4b08695dbea239557dc160b27
Reviewed-Content-Hash: design/ux/interaction-patterns.md 0debc917ccba07018b42c238b0b456ac42ab2ba3
Reviewed-Content-Hash: design/ux/return-summary.md f710c89a4357ea0f65e1fe1d5cb364dcac5b3b1b
Reviewed-Content-Hash: design/gdd/equipment-and-statblock.md ef7c6930fe2c6cd137ea6c9f4dbfde758d2e27ae
Reviewed-Content-Hash: design/gdd/attribute-points-and-respec.md e1640d7d9ceeb9eb479bbb5da09cb3e5f1707b6f
Reviewed-Content-Hash: design/gdd/companion-and-stances.md b0959d91467b57236d2aa6a3089610d6a1f41846
Reviewed-Content-Hash: design/gdd/essence-and-dismantle.md 730f3c480016c50c6770dfdd9db9f16614b76bba
Reviewed-Content-Hash: design/gdd/loot-and-auto-pickup.md 4e682d952410436b18d4a16eb8343bbf7128be93
Reviewed-Content-Hash: design/gdd/bag-cap.md 4f00fd76348547de39cbbb845a902e2e316964c3
Reviewed-Content-Hash: design/gdd/chest-system.md 630cb522fb8761a080a99f8ce8bacf46ffe06d6d
Reviewed-Content-Hash: design/gdd/failure-diagnosis.md 7f3e8e444ee9f4cc6606dd63fa5cc1bd43c31c5c
Reviewed-Content-Hash: design/gdd/save-persistence.md 15051fb6f7b4e1a00c46ce78b363838d0261c672
Reviewed-Content-Hash: design/gdd/return-summary-panel.md bbbae0fead42dc2cee94da702b8c683c15ff35b6
Reviewed-Content-Hash: design/gdd/run-progression-stall-and-band-gate.md dff464994aede1e5d9b97986edd90a321d665aa0
Reviewed-Content-Hash: design/gdd/game-concept.md a70de1ee614ac0452ec31a9694df6a27245ae71c
