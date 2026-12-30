# Gate Check — Technical Setup → Pre-Production

**Date**: 2026-12-29
**Checked by**: `/gate-check pre-production`
**Mode**: `review_mode: full` · `workflow: full` · `qa.level: full` · `team.size: studio`
**Engine**: Web — Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1 / Vue 3.5.46 / Vitest 5.0.5 / Playwright 1.64.1

---

## Verdict: **FAIL**

**Stage is NOT written.** A FAIL never advances (`references/6-update-stage.md:17`).
`project.stage` remains `Concept` — see §Stage Label, which is itself a finding.

**Two of four directors returned NOT READY**, which sets the floor at FAIL regardless of the
artifact checks (`references/4-assessment.md:142`).

---

## Required Artifacts: 12 / 13 present

| # | Artifact | Status | Evidence |
|---|---|---|---|
| 1 | Engine chosen | ✅ | `project.yaml` — `engine.name: Web`, `version: 8.3.4` |
| 2 | Project config populated | ✅ | naming ×5, rendering, physics all set |
| 3 | Art bible §1–4+ | ✅ | `design/art/art-bible.md`, 68 KB, **9/9 sections**; content judged substantive by AD |
| 4 | ≥3 Foundation ADRs | ✅ | **5** ADRs, all `Accepted` |
| 5 | Engine reference docs | ✅ | `docs/engine-reference/web/` — 6 pages |
| 6 | Test roots | ✅ | `tests/unit/`, `tests/integration/`, `tests/performance/` |
| 7 | CI workflow | ✅ | `.github/workflows/tests.yml` |
| 8 | Example test | ✅ | 3 test files; 68 unit tests |
| 9 | Master architecture document | ✅ | `architecture.md` v1.1 (+ `.en.md`) |
| 10 | Traceability index | ✅ | `requirements-traceability.md` |
| 11 | `/architecture-review` run | ⚠ **NOT ASSESSED** | Report exists but **predates the document** — see B-1 |
| 12 | Accessibility doc with tier | ✅ | `design/accessibility-requirements.md`, **Tier: Standard** |
| 13 | Interaction patterns | ✅ | `design/ux/interaction-patterns.md`, 727 lines |

---

## Quality Checks: 6 passing · 3 failing · 2 not assessed

| Check | Status | Evidence |
|---|---|---|
| Architecture covers core systems | ✅ | Layers, ownership, 7 data flows, interfaces |
| Naming conventions + performance budgets | ⚠ **partial** | naming ✅; framerate 60 / budget 16.6 ms ✅; **draw calls + memory `[TO BE CONFIGURED]`** |
| Accessibility tier defined | ✅ | `Tier: Standard`, committed |
| At least one UX spec started | ✅ | `design/ux/return-summary.md`, 737 lines |
| All ADRs have Engine Compatibility | ✅ | 5/5 |
| All ADRs have GDD Requirements Addressed | ✅ | 5/5 |
| No ADR references deprecated APIs | ✅ | scanned `ADR-*.md`, `src/`, `vite.config.ts` — zero hits |
| HIGH RISK domains addressed or flagged | ✅ | Knowledge Gap Summary + 6-item NOT SOURCEABLE list |
| **Traceability: zero Foundation gaps** | ❌ **FAIL** | **23 gaps** — see B-3 |
| **All GDDs approved** | ❌ **FAIL** | `systems-index.md`: 19 Needs Revision · 2 In Review · 2 Designed · **0 Approved** — see B-2 |
| **Prior gate passed** | ❌ **FAIL** | `gate-technical-setup-2026-12-23.md` verdict = FAIL, never re-run — see B-4 |

**ADR circular dependency check** (`adr-dep-graph.sh`): 5 ADRs · 2 edges
(`0003→0002`, `0005→0004`) · **no `CYCLE:` lines** · no `UNFILLED_DEPS`. ✅

---

## Blockers

### B-1 — The architecture review predates the architecture document

`architecture-review-2026-12-29.md` was written at **11:53**; `architecture.md` at **14:55**.
The report's own §Architecture Document Coverage reads:

> `NOT ASSESSED` — no `docs/architecture/architecture.md`.

So the gate item "`/architecture-review` has been run" cannot pass on it: the run assessed the
absence of a document. By `gate-pre-production.md:37-39`, a report that did not check an item
cannot satisfy it. **Closes with**: `/architecture-review full` against the current document.

### B-2 — Zero GDDs are approved

`systems-index.md` status column: **19 Needs Revision · 2 In Review · 2 Designed · 0 Approved.**
The governing cross-GDD review, `gdd-cross-review-2026-12-25.md:16`, is **FAIL** (13 blockers).

Pre-Production's first work products (`/ux-design`, `/create-epics`, `/create-stories`) are
written *against* these GDDs. Entering now bakes the open inconsistencies into UX and into
stories. **Closes with**: `/review-all-gdds` to PASS, then approving the load-bearing GDDs.

### B-3 — Foundation layer has 23 traceability gaps

Recomputed row by row from `requirements-traceability.md` (not copied from a summary line):

| Foundation system | Covered | Gaps |
|---|---|---|
| 1 state-envelope-and-migrations | 25/27 | 2 |
| 2 counter-rng | 15/19 | 4 |
| **3 item-and-affix-model** | **5/22** | **17** |
| 4 floor-and-boss-definitions | 24/24 | 0 |
| 5 attributes-and-derived-stats | 21/21 | 0 |
| **Total** | | **23** |

**Root cause is system 3.** `grep -l item-and-affix-model docs/architecture/ADR-*.md` returns
**nothing** — no ADR addresses the item/affix model, the keystone with 8 dependents
(`systems-index.md:24`). ADR-0004 and ADR-0005 reach it only by dependency, never by decision.

`gate-pre-production.md:52-53` makes "zero Foundation layer gaps" a **hard** check. It is unmet.
**Closes with**: the required ADR for systems 3/9 (architecture.md's pre-code ADR #4), then a
re-run of `/architecture-review full`.

> **This blocker was hidden by a false claim in two documents.** `architecture.md` and
> `requirements-traceability.md:477` both asserted "Foundation fully covered / 无". The
> denominators were always correct; the **conclusion** was wrong. Both corrected 2026-12-29.

### B-4 — The prior gate is FAIL and was never re-run

`production/gate-checks/gate-technical-setup-2026-12-23.md:9` — verdict **FAIL**, and `:34`
states "passes anywhere in this report" does not hold. Its two NOT ASSESSED items were
"16 of 22 GDDs never individually reviewed" and "no `/review-all-gdds` report exists".

Both of those have since changed (a cross-review now exists, though it is also FAIL). So the
12-23 report describes a project state that no longer exists — but it is also the **only**
record for this transition, and it is FAIL.

**This gate cannot be honestly evaluated while its predecessor is unresolved.**
**Closes with**: `/gate-check technical-setup` re-run against current state.

### B-5 — Six pre-code ADRs do not exist

`architecture.md` names six ADRs that must exist before coding (online loop + tick rate;
closed-form combat; wall verdict + `checks[]` evidence; drop/affix derivation; offline replay
driver; `isStalled` vs `canWalk`). The other four are explicitly deferred to implementation,
and one was withdrawn. **0 of 6 exist.**

They are also the mechanism that closes B-3: ADR #4 covers systems 3/9.
**Closes with**: `/architecture-decision` ×6.

---

## Director Panel Assessment

Full panel (`workflow: full` → 4 of 4; no perspective omitted).

```
Creative Director:  CONCERNS
  Pillar 5 IS structurally guaranteed — resolveBoss two-arg by type, checks[] never
  short-circuits, control-manifest forbids an rng parameter. But the dependency test
  that would catch a widened signature is still an unwritten "should cover".
  Found a save-format deadlock: meta.tickHz was validated as {30,60} while the
  architecture committed to 1 — every save written under the architecture would have
  been rejected by its own validator. ALSO: submit() was absent from API Boundaries,
  leaving Pillar 5's whole hook invisible; and principles 3 and 5 are engineering,
  not pillar-derived, despite the section claiming all five are.

Technical Director: NOT READY
  Foundation traceability is NOT covered, and both artifacts asserted it was:
  requirements-traceability.md:717 and architecture.md both said "Foundation all /
  none" while the matrix shows 23 gaps (system 3: 17 of 22 uncovered, and no ADR
  names it at all). Also caught that architecture.md's count table said "19 built
  modules under src/game/" while disk holds 2 (save/ and rules.ts). Architecturally
  sound otherwise: 23/24 correctly NO-SOURCEABLE, HIGH-RISK domains addressed.

Producer:           NOT READY
  No GDD approved (0 of 23) and the governing cross-review is FAIL. Six pre-code
  ADRs named but absent. The prior gate is FAIL and was never re-run — the project
  is climbing from rung 1 to rung 3 with rung 1 still failed. Also: project.stage
  says Concept while 23 GDDs, 5 ADRs and 68 tests exist — an understated stage makes
  every risk dashboard read "pre-code, low exposure".

Art Director:       CONCERNS
  Art bible is substantively complete (9/9 sections, real constraints, a numerically
  falsifiable invariant: brightest pool L*47.0 < darkest drop L*50.0). Three named
  entry conditions: (a) the darkness layer's opacity/value is never stated anywhere;
  (b) art-bible.md:418 says "no zoom" while :132 and :764 rely on "镜头收窄";
  (c) art-bible.md:568 leaves long-text line height and max width undefined, which
  now blocks system 25's sign-off. Also: the art bible has no .en.md pair, unlike
  21 GDDs and the UX spec.
```

**Panel verdicts apply as**: two NOT READY → minimum FAIL (`4-assessment.md:142`).

---

## Not Assessed

| Item | Why | What lets it run |
|---|---|---|
| `/architecture-review` coverage of the current document | Report predates it (B-1) | `/architecture-review full` |
| Performance within budget | `tests/performance/` empty; draw-call and memory budgets `[TO BE CONFIGURED]`; `performance.enforce: warn` makes this CONCERNS-level, not a blocker | `/perf-profile` once the dungeon scene exists |

**Not a NOT ASSESSED item**: integration tests were flagged as unrun earlier in this session.
They were then run — **5/5 passed** (`boot.spec.ts` ×2, `ui-capture.spec.ts` ×3), 12.8 s.
`testing.strict.integration` defaults to true and it is now satisfied.

---

## Fixed during this gate check

These were found by the panel and repaired before this report was written. They do not
change the verdict — the blockers above are unrelated — but they were real defects.

| Defect | Fix | Verified |
|---|---|---|
| `tickHz` validated `{30,60}` vs architecture's `1` — **saves would be rejected by their own validator** | `state-envelope-and-migrations.md` (+ `.en.md`) and `codec.ts` ×3 → `{1,30,60}` | New test **watched failing first**, then 68 passed |
| `architecture.md` claimed "19 modules built"; disk holds 2 | Count table split into **2 existing / 19 planned** | `ls src/game/` |
| Both traceability summaries claimed "Foundation fully covered" | Rewritten with the 23 gaps and system-3 root cause | Recomputed from the matrix |
| `submit()` absent from API Boundaries (Pillar 5's whole hook) | Added to Core with invariants + the OQ4 unbounded-retry caveat | — |

---

## Stage Label

`project.stage` is **Concept** in both `project.yaml:11` and `production/stage.txt`, while this
project holds 22 GDDs, 5 Accepted ADRs, a master architecture document, and 68 passing unit +
5 passing integration tests.

**This is not a conservative signal; it is a wrong one.** An understated stage makes every risk
dashboard read as "pre-code, low exposure" while carrying a failed design gate, a 58.8%
traceability gap, and a FAIL verdict on this transition.

Correcting the label is **not** advancing a stage and does not contradict this FAIL — it moves
the record to where the work already is. Proposed: `Technical Setup`, via
`bash .claude/scripts/set-stage.sh "Technical Setup"`. **Asked separately, not written here.**

---

## Minimal path to PASS

1. **B-4** — re-run `/gate-check technical-setup` to see whether the 12-23 FAIL still holds.
2. **B-2** — `/review-all-gdds` to PASS; approve the load-bearing GDDs in `systems-index.md`.
3. **B-5 + B-3 together** — write the six pre-code ADRs (ADR #4 is what covers system 3).
4. **B-1** — `/architecture-review full` against the current architecture document.
5. Re-run `/gate-check pre-production`; on PASS, advance.

Steps 1 and 2 are sequential (B-4's answer determines what B-2 must clear).
Steps 3 and 4 are sequential. 1–2 and 3–4 are independent of each other.

---

## Chain-of-Verification

5 questions checked — verdict **unchanged** (drafted FAIL, confirmed FAIL).

- *Could any blocker be a recommendation rather than a blocker?* No. B-3 is a **hard** gate
  check (`gate-pre-production.md:52-53`); B-1 and B-4 are required artifacts; B-2 is required
  by the workflow tier; B-5 is the named repair for B-3.
- *Are there PASS items I was lenient about?* Re-read the artifact table: art bible §1–4+ is
  satisfied by 9/9 sections but AD found three real technical gaps — recorded as CONCERNS under
  the AD director, not silently absorbed.
- *Did I miss a blocker?* Re-scanned the gate file's full checklist a second time; no item
  outside the five above is required and failing at `workflow: full`.
- *Is the fail condition resolvable?* Yes — all five are work, not structural dead ends.
- *Which check am I least confident in?* B-4. The 12-23 report describes a state since changed,
  so it may no longer reflect reality — which is precisely why step 1 of the path is to re-run it
  rather than treat it as current.
