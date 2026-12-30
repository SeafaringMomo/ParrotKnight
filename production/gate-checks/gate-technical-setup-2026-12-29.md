# Gate Check — Systems Design → Technical Setup (re-run)

**Date**: 2026-12-29
**Checked by**: `/gate-check technical-setup`
**Mode**: `review_mode: full` · `workflow: full` · `qa.level: full` · `team.size: studio`
**Engine**: Web — Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1 / Vue 3.5.46 / Vitest 5.0.5 / Playwright 1.64.1

**Purpose.** This is the re-run the Pre-Production FAIL
(`gate-pre-production-2026-12-29.md`, B-4) said could not be honestly evaluated until
it was re-run. It answers that objection. Its answer: the 2026-12-23 FAIL stands.

---

## Verdict: **FAIL**

**Stage is NOT written.** A FAIL never advances
(`references/6-update-stage.md:17`). `project.stage` remains `Technical Setup`.

**Two of four directors returned NOT READY** (Creative Director, Producer), which
sets the floor at FAIL regardless of the artifact checks
(`references/4-assessment.md:142`).

---

## Required Artifacts: 1 / 3

| # | Artifact | Status | Evidence |
|---|---|---|---|
| 1 | `systems-index.md` enumerates at least the MVP systems | ✅ **PASS** | 22 MVP rows (Status/Priority/Deps) + 3 Stage B rows (`systems-index.md:43-76`) |
| 2 | All MVP-tier GDDs exist **and individually pass `/design-review`** | ❌ **FAIL** | Exist 22/22; structure clean (8/8 sections, zero placeholders). **0 pass review**: 6 MVP systems have a review log, all **stale** (`review-receipts.sh` → `CHANGED`), all verdicts **MAJOR REVISION NEEDED / NEEDS REVISION**; **16 of 22 never reviewed**; index status = **0 Approved / 19 Needs Revision / 2 Designed / 1 In Review** |
| 3 | Cross-GDD review report exists, verdict not FAIL | ❌ **FAIL** | Two reports (`gdd-cross-review-2026-12-24.md`, `gdd-cross-review-2026-12-25.md`); **both FAIL**. Governing one (`2026-12-25.md:16`, `:264`) reads FAIL, 13 blockers, "未进入架构阶段" |

**Automated artifact scan**

```
Bash: bash .claude/scripts/artifact-check.sh --phase systems-design
PHASE: systems-design    STEPS: 4    NO_CHECK: 3
  design-system    required=true  check=none    NO_CHECK
  design-review    required=true  check=none    NO_CHECK
  review-all-gdds  required=true  check=glob    PRESENT count=2
  consistency-check required=false check=none   NO_CHECK
```

**`NO_CHECK` is not `PRESENT`.** The three `NO_CHECK` rows were scanned, not
satisfied; they are the source of B-1 and B-2 and are not counted as passes.

---

## Quality Checks: 2 / 6

| Check | Status | Evidence |
|---|---|---|
| MVP priority tier defined | ✅ | MVP / Stage B / Vertical Slice / Alpha / Beta (`systems-index.md:96-104`) |
| All MVP GDDs pass individual review (no MAJOR REVISION NEEDED) | ❌ | 0/22 — see artifact 2 / B-2 |
| `/review-all-gdds` verdict not FAIL | ❌ | 2026-12-25 report is FAIL and **has not been re-run since the 2026-12-28 fix commit** — see B-1 |
| Cross-GDD consistency issues resolved or explicitly accepted | ❌ | A live contradiction survives the fix round — see B-3 |
| System dependencies mapped and bidirectionally consistent | ❌ | Index rows disagree with the GDDs' own §Dependencies — see B-4 |
| No stale GDD references | ❌ | `return-summary-panel.md` still carries the pre-N-C chest rule — see B-3 |

`gdd-structure-check.sh`: **zero `ABSENT` / zero `PLACEHOLDER`** across all 47 files
(22 MVP × 2 langs + 3 Stage B). The documents are structurally complete; structure
is not review.

---

## Blockers

### B-1 — The cross-GDD review is FAIL, and its verdict predates the fixes

`gate-technical-setup.md:15` requires a verdict "not FAIL". The governing report is
FAIL and was written at **16:15 on 2026-12-28**, before fix commit **53517d4 at
17:16** which touched 27 files. So the report no longer describes the tree.

The Technical Director spot-verified four of its worst items **are now resolved on
disk**:

- **C-5** — single `dropOne(seed, subject, lootBand, floor)`; one `allocEvent` per
  chest at birth; per-item `subject = hash32(seed, CHEST, eventId, i)`
  (`chest-system.md:110`, `:320`; `loot-and-auto-pickup.md:355`). The two old
  three-arg paths are gone.
- **N-B** — stall gate is `isStalled(p)` = `consecutiveBossLosses >=
  STALL_THRESHOLD`, distinct from `canWalk`
  (`run-progression-stall-and-band-gate.md:236-237`, `:273`, `:340`;
  `loot-and-auto-pickup.md:159`, AC41).
- **N-C** — chests stop accumulating while stalled
  (`chest-system.md:23`, `:78-89`), superseding the 2026-12-04 ruling.
- **W-9 / W-11** — registry `RARITY_WEIGHTS` and index row 5 are both **fixed on
  disk** (`entities.yaml:1421` = `[800000,200000] / …`; `systems-index.md:49`
  points to its doc), though the report still says "未修".

That is real remediation, but it does **not** clear the gate: no independent
post-fix review exists, and the only recorded verdict still reads FAIL.
**Closes with**: `/review-all-gdds` re-run to a PASS.

### B-2 — Zero MVP GDDs pass individual design review

The gate item is "individually pass `/design-review`". Base rate: **every one of
the 6 MVP review logs returned a revision verdict** (MAJOR REVISION NEEDED ×4,
NEEDS REVISION ×2), all are stale, and 16 of 22 were never reviewed.
**Closes with**: `/design-review` on the 16 never-reviewed systems; re-review of
the 6 stale ones.

### B-3 — A live cross-GDD contradiction survives the fix round

`return-summary-panel.md:557` (E10) still says **「宝箱照常累积」** and `:537`
(E7) still computes an **18 h / 30-chest** saturation — both exactly what system
11's N-C ruling **removed** (`chest-system.md:23`, `:78-89`). This is the N-C
defect isolated to the one GDD the fix round did not touch; `loot-and-auto-pickup.md:159`
and `chest-system.md:23` are correct, system 21 is the straggler. Architecture
built now would encode both rules.
**Closes with**: edit 21's E7/E10 to `isStalled` semantics (and re-check its 18 h →
6 h anchor).

### B-4 — The systems index is not bidirectionally consistent with the GDDs

- **Row 25 `vue-panels`**: the index lists **4** upstreams (`systems-index.md:69`);
  `vue-panels.md` §Dependencies declares **10 hard + 2 soft**
  (`8,9,11,12,13,14,16,19,20,21` + soft `17,30`). Six dependencies are invisible to
  the index.
- **Row 21 `return-summary-panel`**: the table lists `save-persistence`, but the
  map line (`:147`, `← 18, 13, 17, 11, 9, 19`) omits upstreams `20` and `1` that
  the GDD's own §Dependencies marks hard/soft.

This fails "system dependencies … bidirectionally consistent" directly.
**Closes with**: regenerate rows 21/25 (and the map lines) from each GDD's
§Dependencies table.

### B-5 — The prior gate's B-4 objection is now answered

The 2026-12-23 FAIL required "re-run `/gate-check technical-setup` against current
state." This report is that run. It does not clear the gate — it confirms the design
layer still fails — but the "climbing from rung 1 with rung 1 unresolved" objection
in `gate-pre-production-2026-12-29.md:108-119` is now resolved.

---

## Director Panel Assessment

Full panel (`workflow: full` → 4 of 4; no perspective omitted).

```
Creative Director:  NOT READY
  Pillar 6 is half-landed and now contradicted across GDDs: 11 correctly stopped
  chest accumulation (chest-system.md:23,78-89) and 9's gate is isStalled
  (loot-and-auto-pickup.md:159, AC41), but return-summary-panel.md:557 still says
  "宝箱照常累积" and :537 still computes 18h/30-chest saturation — one GDD still
  opens the tap Pillar 6 closed. Also: D-1 (PEN) resolved in boss-build-check.md:167
  but not cascaded to systems 3/4/5, which the review still marks Blocking; Pillar 1's
  cost statement changed 2026-12-28 (W-15) with no re-review logged.

Technical Director: CONCERNS
  The four contradictions that would have forced ADR rework are now coherent:
  C-5 single dropOne signature, N-B isStalled predicate, N-C chest stop, D-1 PEN
  rescope — all spot-verified on disk. Held at CONCERNS, not READY, because no
  post-fix review exists (all 6 GDD logs stale, 16/22 unreviewed, 0 Approved), and
  X12 (can a cleared floor be re-run? loot:794) is still a live architectural
  question. Recommendation: run a post-fix /review-all-gdds before /create-architecture.

Producer:           NOT READY
  The 2026-12-23 FAIL stands and is worse. Required artifacts 1/3. Climbing into
  architecture already happened: project.yaml:11 reads Technical Setup while
  ADR-0002..05 and architecture.md are untracked new files, and the next gate
  (pre-production) is also FAIL with two directors NOT READY. 8/8 reviews to date
  returned revision verdicts — expect a revision cycle per GDD. Minimum path ≈ 2–3
  weeks plus one user decision (D-1: give PEN a consumer or delete it + rewrite 3's
  fantasy #3).

Art Director:       CONCERNS
  Not blocked from the art side. Three art-bible gaps will block Stage B architecture
  (#23 lantern, #24 isometric-scene, #25 vue-panels) but are not this gate's artifacts:
  darkness-layer opacity/value never stated; art-bible.md:418 "no zoom" vs :132/:764
  镜头收窄; :568 long-text line-height/max-width undefined (blocks 25's sign-off).
  Tracked from the prior pre-production gate, not lost.
```

**Panel verdicts apply as**: two NOT READY → minimum FAIL (`4-assessment.md:142`).

---

## Not a blocker here

Checked and genuinely fine, recorded so the report is not all bad news:

- **Unit + integration tests pass**: `yarn test:unit` → **68/68**; `yarn test:e2e` →
  **5/5** (16.4 s), including the same-seed determinism test and the no-errors boot test.
- **ADR dependency graph** (`adr-dep-graph.sh`): 5 ADRs, 2 edges (`0003→0002`,
  `0005→0004`), **no `CYCLE:`**, no unfilled deps.
- **All 5 ADRs**: Status `Accepted`.
- **Document structure**: 22/22 MVP GDDs + 3 Stage B at 8/8 sections, zero placeholders.
- **Vue toolchain**: `@vitejs/plugin-vue` **is** registered in `vite.config.ts:19`.
  The 2026-12-21 blocker (a `.vue` file could not compile) is closed.

---

## Minimal path to PASS

1. **B-3** — fix `return-summary-panel.md` E7/E10 to `isStalled` semantics (the one live contradiction).
2. **B-4** — regenerate index rows 21/25 (and map lines) from each GDD's §Dependencies.
3. **B-2** — `/design-review` the 16 never-reviewed MVP systems + re-review the 6 stale ones.
4. **B-1** — `/review-all-gdds` to a PASS (the independent pass that confirms the 2026-12-28 fixes).
5. Re-run `/gate-check technical-setup`.

Steps 3–4 depend on 1–2. Each blocker is an edit or a re-run — work, not a
structural dead end.

---

## Chain-of-Verification

5 questions checked — verdict **unchanged** (drafted FAIL, confirmed FAIL).

- *Accurate separation of hard blockers from recommendations?* Yes. B-1/B-2/B-3/B-4
  are gate items (`gate-technical-setup.md:14-19`); the art-bible gaps are routed to
  the next gate, not this one.
- *Any PASS item too lenient?* Re-read artifact 1: PASS is enumeration only; the
  Status column (0 Approved) is reported under B-2, not absorbed.
- *Missing blocker?* Re-scanned all 6 quality checks: the dependency-bidirectional and
  stale-reference items both fail and both reflect the tree (B-3, B-4). Nothing else
  required at `full` fails.
- *Resolvable?* Yes — see the path. No structural dead end.
- *Least confident check?* **B-1.** The report describes a tree since changed. That is
  why step 4 is a fresh `/review-all-gdds` rather than trusting either the report's
  headings or the fix commit's message.

---

## Fixed during this gate check

Nothing. This run made no edits; its findings are B-3 and B-4, deferred to the
follow-up session on the user's instruction.
