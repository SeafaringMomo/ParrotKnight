# Review Log — Loot and Auto-Pickup

Review history for `design/gdd/loot-and-auto-pickup.md` (system 9) and its English
companion `design/gdd/loot-and-auto-pickup.en.md`.

Newest entry first. `review-receipts.sh check` reads the **latest** stamp for each
path, so appended entries supersede earlier ones.

---

## Review — 2026-12-08 — Verdict: MAJOR REVISION NEEDED

> **Second full review.** The first (v2, same day) returned MAJOR REVISION NEEDED
> with 21 blockers; v2 landed them. This second pass reviewed **v2** with five
> specialists and returned MAJOR REVISION NEEDED again with **12 blockers**. The
> revisions below are v3.

**Mode**: `full` · **Workflow**: `full` · **Automation**: `guided`
**Specialists**: `systems-designer`, `qa-lead`, `game-designer`, `economy-designer`, `creative-director` (senior synthesis)
**Review mode**: full · **Workflow tier**: full

### Review mode
`full` (rigor: full), workflow `full`, guided automation.

### Blocking findings and their disposition

| # | Blocker | Source | Disposition in v3 |
|---|---|---|---|
| B1 | Every `/day` figure assumes unlimited re-runs; system 16's `canWalk = floor < FLOOR_COUNT` + monotone `floor` + terminal `cleared` mean **one traversal ends the path** — no steady state exists | all five | **Fixed in-doc** by repricing to per-traversal / per-walking-hour. Cross-system ruling recorded as **X12** (highest priority) |
| B2 | "360 battles/day" was used as "360 items/day"; the per-band multiplier was ignored | all five | **Fixed**: 187.5 items/traversal (50×1.0 + 50×1.25 + 50×1.5), 18.75 items/hour |
| B3 | `allocEvent` returns `{eventId, nextCursor}` but F3 used it as an integer (`e0 + i`, `nextUint32(..., e0, 3)`) | systems-designer | **Fixed**: F3 destructures `eventId` |
| B4 | F3 never ran the filter and never assigned `filteredOut` on the win path (returned `undefined`), contradicting R1/States | qa-lead, systems-designer | **Fixed**: `passesFilter` loop + accumulation added to F3 |
| B5 | `cursor' = cursor + n` bypasses system 2's uint32 exhaustion guard | systems-designer | **Fixed**: the second item calls `allocEvent` again; exhaustion raises `rng-cursor-exhausted` |
| B6 | `seed` and `filter` were missing from `onCombatResult`'s signature, falsifying the purity claim in the same document | qa-lead, systems-designer | **Fixed**: signature is `(seed, outcome, floorIndex, lootBand, cursor, filter)`; return key unified to `cursor` |
| B7 | "99.4% / 51.9% never seen" was not reproducible from any stated model | qa-lead | **Fixed and split**: 68.0% = never entered the bag (all-pass); 48.0% = filtered out under the recommended rare+ preset |
| B8 | `design/registry/entities.yaml` is stale in six entries, not one | qa-lead | **Recorded as X7** (six entries enumerated). Registry not edited — cross-system file awaiting approval |
| B9 | 29/41 acceptance criteria were not independently testable | qa-lead | **Fixed**: ACs are literals / seam-based / structural. AC33/AC37/AC39 explicitly moved to systems 19/18; AC40 deleted. Executable ≈30/38 |
| B10 | Player-Fantasy verb "worth keeping" is owned by systems 8 / 13 / 19; this system refuses that judgement (R6) | game-designer, creative-director | **Fixed**: one-liner is now "**which ones reach my eyes is my call**" |
| B11 | Line 70 said band 0 drops are the Boss 5 answer; line 579 said they are not | game-designer | **Fixed**: unified — band 0 emits nothing *stronger*, but the k=1 all-HP **common** is the *more correct* answer (system 3 line 477) |
| B12 | A single global filter broke on every band change, hiding the Boss 5 answer in band 0 | game-designer, creative-director | **Fixed**: three per-band presets `filterPresets[lootBand]`; band 0 keeps commons |

### Design rulings taken during revision (user decisions)

1. **Player-Fantasy verb** → "哪些进我眼里 / which ones reach my eyes" (not "worth keeping").
2. **Filter architecture** → three per-band presets (not one global filter).

### Errors found in this session's own rebasing (recorded, not silently corrected)

- The recommended-preset filtered share is **90/187.5 = 48.0%** (48.25% when the
  155.25 epic-branch fraction is counted separately); an early draft said 52%.
- E5's "never-seen share < 90%" criterion **stopped discriminating** after the
  rebase: the legal upper bound (all bands 1.5) gives 73.3% and the rejected 3.0
  gives 86.7% — both under 90%. The criterion is now **80%**. This was found by
  recomputation, not by the reviewers.
- A hexadecimal float literal was copied incorrectly (`1.1 − 1.0` × 1000 is
  `100.00000000000009`, not `…01`); fixed in both files.
- Epic-branch filtered count is 155.25 (not 155).

### Still outstanding at the end of this review (blocks re-approval)

| Item | Why it blocks |
|---|---|
| **X12** | Daily/economy pricing has no defined basis until system 16/18 and the concept rule on re-walking cleared floors |
| **X4 / X5** | Concept and system 13 still carry the retired 2,110/day and 10.55 essence/day bases |
| **X6** | Envelope `bag` slice v2 → v3 as a plain object with three presets |
| **X7** | Six registry entries contradict this document |
| **X11** | `BASE_TABLE` and the `TABLE` it checks against are undefined in system 3 |

### Verdict
**MAJOR REVISION NEEDED** — carried forward until a fresh `/design-review` of v3
decides otherwise. This log entry records revisions, not approval.

### Receipts

```text
Reviewed-Content-Hash: design/gdd/loot-and-auto-pickup.md 0fa283808012904d073d338ebebb4d8c3de59c62
Reviewed-Content-Hash: design/gdd/loot-and-auto-pickup.en.md 76936cbd46947a9f186f26b3e12e6c29d7f610dd
Reviewed-Content-Hash: design/gdd/counter-rng.md dcbd79f3f33a849676a169eb0a8f756cb0c05371
Reviewed-Content-Hash: design/gdd/item-and-affix-model.md cbfb5475cbc2158dd1cf94b77e96f81f1e9ae92e
Reviewed-Content-Hash: design/gdd/floor-and-boss-definitions.md a3da62846ce7cbec5d2183a3acca0118f9f29a7a
Reviewed-Content-Hash: design/gdd/run-progression-stall-and-band-gate.md 98f16b564abb87a754ff5695f2d1f029b6e79e3b
Reviewed-Content-Hash: design/gdd/game-concept.md a70de1ee614ac0452ec31a9694df6a27245ae71c
Reviewed-Content-Hash: design/registry/entities.yaml fde7cfb6be1464d65bac92703db83bfcf64bff8b
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
```
