# Phase 4 — Cross-System Scenario Walkthrough (my own pass, independent of the Phase 2/3 agents)

Scenarios walked: 6
1. Return after 8 h: boot → absence → summary → chests → judge → submit
2. First-ever launch, never submitted a build (new save)
3. Stalled player returns on night 6
4. Interrupted chest opening (close app mid-sequence)
5. Debug time-skip (22) driving 18 and 20
6. Auto-open-chests on, player returns

---

## 🔴 S5 — The wall judges a different attribute vector than combat does (`StatBlock` shape)
Systems: 8, 5, 12, 15, 17, 6.

`equipment-and-statblock.md` R1 defines the only `StatBlock`:
```ts
interface StatBlock { flat: {POW,SPD,RES,VIT,HP}; pct: {...}; PEN_permille: int }
```
`compose()` (its F1) sums **affix contributions only**: `flat[attr] += d[attr]` over the three slots. No `base`, no allocated points.

`boss-build-check.md` R2/F1 then writes:
```
SubmittedBuild = { block: StatBlock, points, stance }
final.POW = block.POW          # F1, identity
require block.POW >= points.POW × POINT_VALUE
```
and R2's note asserts **"`block` 里的值已经含加点"**.

Three contradictions in one contract:
1. **Shape**: `block.POW` does not exist on 8's `StatBlock`; the field is `block.flat.POW`. 17 uses `block.POW` too (AC35) and `final: StatBlock` (line 399) — so two systems type against a shape 8 never declared.
2. **Points**: 8 line 191 states `submittedBuild.block` **只含装备贡献**; 12's R5/X2 obliges 8 to fold `points` in; 15 assumes they are already folded. 8's `compose()` does neither. Nothing computes `block + points × POINT_VALUE`; 15 explicitly makes it a *check*, not an addition.
3. **Base**: `attributes-and-derived-stats.md` F5 needs `base + Σflat` (base POW 12 etc., data file). `final.POW = block.POW` has no base term at all. So the wall would judge a build missing ~12 POW/10 SPD/8 RES/10 VIT/10 HP of base — while system 6 gets attributes from F5 *with* base.

Failure mode at step "judge": the wall's `sv`/`ttk`/`heal` legs are computed off a different vector than combat's, so `resolveBoss` and `resolveFloorCombat` disagree for the same build, which voids Pillar 5's "the wall tests the build the party uses."
Not recorded as an OQ in any of 8/12/15 (15 R2 records the *double-count* risk only).

**Fourth consumer, same wrong shape**: `auto-explore-and-encounters.md` line 138 types `FloorInput` as carrying "玩家 `StatBlock`". But 6's `CombatInput.player` needs five *final* attributes plus `PEN` — i.e. 5's F5 output, not 8's `{flat, pct, PEN_permille}`. And 10 does not list system 5 as an upstream at all (its upstream table is 2 and 4 only), while 5 does not list 10 as a dependent. So the equipment-shape attribute bundle is passed straight into combat resolution, skipping both `base` and `points`, and the system that would supply the right numbers is not in the dependency graph of the system that needs them.

## 🔴 S1/S2 — `absenceSettled` is never reset, so the panel never appears
Systems: 20, 21, 18, 1.
`save-persistence.md` R10/R11 define `session.absenceSettled`, set true after screen 2. Nothing in R4 (session advance on boot) sets it false when a new absence begins. 21 records this as 〔BLOCKED: X2〕 and is correct. Consequence for the scenario: **after the first migration the flag is permanently true**, so the return summary never renders and the chest queue never drains through 21. This is a 20 defect, correctly attributed by 21 — Phase 2 finding, restated here because it kills scenario 1's entire first three steps.

## 🔴 S4 — Interrupted chest opening double-awards
Systems: 21, 11, 19, 13.
`openChest` is pure and does not remove from `chests.queue`; 11 has no `consumeChests` writer. 21 R5 calls `consumeChests(chests, 1)` — a function 11 never defines. On interruption + relaunch, E9 says "continue from remaining", but with no consumer the queue still holds the opened chests → items and essence awarded twice. Recorded by 21 as X5b. Not a new finding; restated because it is the scenario with real economic loss.

## 🔴 S2 — New save: `no-submitted-build` path is right, but the wall is unreachable anyway
Systems: 18, 8, 15, 16.
18 R5 correctly stops with `no-submitted-build` only at a boss floor with `submittedBuild === null`. Good. But combined with S5, the first submission the player *does* make is judged on a vector without base or points, so a level-1 player with zero gear is judged at POW 0 → `max(1, 0 - bossArmor)` = 1 damage. The scenario's step "submit and retry" produces a wall loss for a reason the diagnosis screen will misattribute.

## ⚠️ S3 — Night 6, stalled: outcome is correct, screen data is missing
Systems: 16, 18, 21, 1.
16's `lastFailureAxes` (18's X9) is **not in 16's GDD at all** — grepping `run-progression-stall-and-band-gate.md` for `lastFailureAxes` returns nothing. So on night 6, `stopReason='stalled'` with zero checks, and 18 R7a must fill `failedAxes` from a field that does not exist. 21's `fromLastAbsence` flag depends on it. Recorded by 18 (X9, BLOCKED) — confirmed accurate, and confirmed that 16 has not absorbed it.

## ⚠️ S5b — 22 writes `session`, which 20 declares it solely owns
Systems: 22, 20.
20 R10: "本系统拥有 `session` 片，且它是唯一写者." 22 R4 computes `currentSessionId'` and `lastSeenAt'` itself and advances `session`, then calls `save(state')`. 20's R3 allowed-write table and Interactions table do not list 22 at all. 22 records the missing dependency row (its X2) but not the *sole-writer* conflict. One of the two statements must yield.

## ⚠️ S1c — boot call order contradicts the `present()` contract
Systems: 20, 21, 18.
20's R13 step 4 still reads `21.present(outcome, queue, diag)`; 21's R1 and 18's X16 both now define `present(outcome, queue)` with the scalar inside `outcome.failedAxes`. 20 was not updated. Small, and the fix is one line, but it is the exact call the boot path makes.

## ℹ️ S6 — auto-open has no implementer
Systems: 11, 18, 20, 21.
11 R7 says auto mode opens "累积时即开". 18 R9 says the absence never opens chests. 21 only runs on return. So with `autoOpenChests = true` (the default), no system is specified as performing the open during accumulation. 21's E11 describes the *effect* (queue empty, screen 2 skipped) without naming the caller. 11's OQ1 records the missing envelope field; the missing *executor* is a separate gap.
