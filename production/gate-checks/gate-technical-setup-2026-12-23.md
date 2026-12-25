# Gate Check: Systems Design → Technical Setup

**Date**: 2026-12-23
**Checked by**: gate-check skill
**Tier resolved**: `review_mode: full` · `workflow: full` · `qa.level: full` · `team.size: studio`
**Project stage at time of check**: `Concept` (`project.yaml`)
**Target transition**: Systems Design → Technical Setup

> **Stage is NOT written.** The verdict is FAIL, and a FAIL never advances
> `project.stage` / `production/stage.txt`, under any override.

---

## Required Artifacts: 2 / 3

| # | Artifact | Status | Evidence |
|---|---|---|---|
| 1 | `design/gdd/systems-index.md` enumerates at least the MVP systems | **PRESENT** | 32 systems listed; all 22 MVP-tier systems enumerated with Category, Priority, Status, doc path and dependencies |
| 2 | All MVP-tier GDDs exist and individually pass `/design-review` | **PRESENT BUT NOT REVIEWED** | **Existence: 22/22.** `gdd-structure-check.sh` reports all 22 present with 8/8 required sections, plus Formulas, and **zero `ABSENT` / zero `PLACEHOLDER`**. **Review: only 6 of 22 have a review log** — 4, 17, 3, 9, 18, 16. **16 have never been reviewed.** |
| 3 | A cross-GDD review report exists (`design/gdd/gdd-cross-review-*.md`, from `/review-all-gdds`) | **ABSENT** | `artifact-check.sh --phase systems-design` → `STEP: review-all-gdds required=true repeatable=false check=glob status=ABSENT`. No file matches the glob |

**Automated artifact scan**

```
PHASE: systems-design    STEPS: 4    NO_CHECK: 3
  design-system    required=true  check=none    NO_CHECK
  design-review    required=true  check=none    NO_CHECK
  review-all-gdds  required=true  check=glob    ABSENT
  consistency-check required=false check=none   NO_CHECK
```

**`NO_CHECK` is not `PRESENT`.** The three `NO_CHECK` rows were scanned, not
satisfied. They are the source of blockers 2 and 3 below and are not counted as
passes anywhere in this report.

---

## Quality Checks: 4 / 7

| # | Check | Status | Evidence |
|---|---|---|---|
| 1 | All MVP GDDs pass individual design review | **NOT ASSESSED** | 16 of 22 have no review record. Section presence is not review: a complete section count says nothing about whether its rules are consistent, its formulas are correct, or its edge cases resolve |
| 2 | `/review-all-gdds` verdict is not FAIL | **NOT ASSESSED** | No report exists, so there is no verdict to read. Absence cannot be read as "not FAIL" |
| 3 | Cross-GDD consistency issues resolved or accepted | **NOT ASSESSED** | Follows from check 2 — no review ran |
| 4 | System dependencies mapped and bidirectionally consistent | **CONCERNS** | The index carries a `Depends On` column, and every MVP row populates it. **Bidirectional consistency was not verified**: no systematic pass compared each GDD's upstream/downstream tables against the index. One known instance is corrected (21's X2 path), but that is not a proof of the whole graph |
| 5 | MVP priority tier defined | **PASS** | The `Priority` column is complete for all 32 rows; 22 are MVP, the rest carry Stage B / Alpha / Vertical Slice / Beta |
| 6 | No stale GDD references | **CONCERNS** | Improved this session (index row 1 corrected from `Not Started` to `Designed`; 10 GDD status headers normalised; tracker `Design docs started` 10 → 22). **But the accessibility file was rebuilt today**, so rows written when it was absent are now stale: system 21's B2 row and the UX spec's AC-24 both still describe it as missing |
| 7 | Test suite (`qa.level: full`) | **PASS** | `yarn test`: **66 unit tests passed (3 files)**, **2 Playwright e2e passed**. Build succeeded (`dist-single/index.html`, 1,371.99 kB) |

---

## Blockers

1. **No cross-GDD review report.**
   `full` requires `design/gdd/gdd-cross-review-*.md`. Nothing matches.
   **Fix**: run `/review-all-gdds`. It must not carry a `Focus:` line naming only
   one pass — the gate needs both the consistency and design-theory passes.

2. **16 of 22 MVP GDDs have never been reviewed.**
   Systems **1, 2, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 19, 20, 22** have no
   `/design-review` record. (`4` has a review log but its index status is still
   `In Review`.) `full` requires every MVP GDD to individually pass
   `/design-review`, and each run must be in a **fresh session** so the reviewer
   does not inherit the authoring context.

3. **Bidirectional dependency consistency is unverified.**
   The index's `Depends On` column is populated, but nothing has checked it
   against each GDD's own upstream/downstream tables. A one-directional edge is
   a real defect — B's GDD would not know to fulfil an obligation A assumes.

---

## Recommendations

- **Run `/review-all-gdds` first.** One run produces blocker 1's artifact and the
  evidence for blocker 3 (it compares GDDs against each other by construction).
  It is also cheaper than 16 separate reviews as a first pass at finding where
  the 16 unreviewed GDDs actually disagree.
- **Then batch the 16 individual reviews**, each in a fresh session. They can be
  spread across sessions; the gate only needs them done before it re-runs.
- **Fix the two stale references** created by rebuilding the accessibility file
  today: system 21's B2 row and `design/ux/return-summary.md`'s AC-24 both say
  the file does not exist.
- **Not a blocker at this gate**: `.github/workflows/tests.yml` does not exist.
  It is a required artifact of **Technical Setup → Pre-Production**, not of this
  transition, so it is named here for planning and not counted against the
  verdict.

---

## Verdict: **FAIL**

Precedence applied in the order the skill defines — **FAIL, then CONCERNS, then
NOT ASSESSED, then PASS** — first match wins.

Blockers 1 and 2 are **deterministic absences**, not checks that could not be
run: a required file does not exist, and a required review has no record. Both
are actionable and both are work the project knows how to do. That makes the
verdict FAIL rather than NOT ASSESSED — a known gap outranks an unknown one.

The NOT ASSESSED items (quality checks 1–3) are consequences of the same two
absences and are named in the Blockers section rather than hidden here.

**Minimal path to PASS — three things:**

1. a `/review-all-gdds` report in `design/gdd/` with a non-FAIL verdict,
2. `/design-review` records for all 22 MVP GDDs (16 outstanding),
3. one pass that confirms each index dependency edge is acknowledged on the
   other side.

---

## Chain-of-Verification

5 questions checked — **verdict unchanged (FAIL)**.

| # | Challenge | Answer |
|---|---|---|
| 1 | Which quality checks were verified by reading a file, versus inferred? | Section counts came from `gdd-structure-check.sh` (measured). "16 unreviewed" was derived by listing `design/gdd/reviews/` and subtracting from the 22-system list (reproducible). **Blocker 3 is the one I inferred** — see question 5 |
| 2 | Were any `NO_CHECK` rows treated as PASS? | [TOOL ACTION] Re-scanned the artifact output: **3 `NO_CHECK`** rows, none counted as a pass in either table. They map to blockers 2 and 3 |
| 3 | Was file existence mistaken for adequacy? | [TOOL ACTION] Spot-read `design/gdd/vue-panels.md` (686 lines of real content) and `design/accessibility-requirements.md` (233 lines, tier committed to Standard). Neither is a skeleton. The 16 unreviewed GDDs were **not** spot-read — their adequacy is precisely what blocker 2 says is unknown |
| 4 | Are additional blockers missing? | Re-scanned the `full` checklist. `.github/workflows/tests.yml` is absent but belongs to the next gate, so it is a planning note, not a blocker here. Nothing else in this gate's list is unmet |
| 5 | Which check is least confident, and why? | **Blocker 3.** I read the index's `Depends On` column but did not open all 22 GDDs' upstream/downstream tables, so "unverified" is the honest status and CONCERNS the honest level for the mapped-but-unchecked part |

---

## Follow-up

- `/review-all-gdds` — clears blocker 1, supplies evidence for blocker 3
- `/design-review` × 16 in fresh sessions — clears blocker 2
- Re-run `/gate-check technical-setup` after those land
- Then: `/create-architecture` (≥3 ADRs covering Foundation-layer systems,
  `architecture.md`, `requirements-traceability.md`) → `/gate-check pre-production`
- Code is written with **`/dev-story`**, which executes an existing story file;
  `/create-epics` and `/create-stories` must run first
