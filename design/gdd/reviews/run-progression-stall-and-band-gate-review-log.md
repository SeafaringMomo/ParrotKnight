# Review Log — Run Progression, Stall and Band Gate (System 16)

Revision history for `/design-review` re-runs. The hash block at the bottom of
each entry is the receipt Phase 1 reads to detect a byte-identical re-review.

---

## Review — 2026-12-10 — Verdict: NEEDS REVISION → revised (2026-12-10)
Review mode: full · Workflow: full
Scope signal: L
Specialists: game-designer, systems-designer, economy-designer, qa-lead, lead-programmer, creative-director (senior synthesis)
Blocking items: 6 | Recommended: 7
Summary: The approach is right — computable stop reason, detector-not-regulator,
Boss-is-the-gate all survive — but six independently-verified contradictions block
implementation, two of which make the game uncompletable on either path. F1's
`floor < FLOOR_COUNT` blocks the offline walk at floor 15 before the Boss 15 check;
the manual-win path defines no `floor`/`cleared` effect, so online can never pass a
boss. Both were fixed on 2026-12-10, along with R3/F2 precedence, the missing
non-boss advance primitive, AC16's false unreachability claim, and the vacuous
`grep 'a\|b'` gates.
Prior verdict resolved: No — first independent review (prior phase was a CD-GDD-ALIGN self-check; this is the first 5-specialist adversarial pass)
Findings:
- [BLOCKING] Formulas F1: `canWalk = floor < FLOOR_COUNT` returns false at floor 15, contradicting its own boundary table, AC3, R7 and the state machine; offline uncompletable; bug mirrored in registry `canWalk` expression. Fixed: `<` → `<=`.
- [BLOCKING] R8/R4/R7: `recordManualAttempt(passed=true)` never advances `floor` or sets `cleared`; online can never pass a boss or clear. Fixed: manual win made fully equivalent to offline win, only `checks` differs.
- [BLOCKING] R3 vs F2: 5th loss returns `'boss-lost'` (R3) vs `'stalled'` (F2/AC5); R3 hid the stall at the moment it fired. Fixed: `stopReason = losses'>=5 ? 'stalled' : 'boss-lost'`.
- [BLOCKING] R8: no API function advances `floor` across a non-boss floor (only prose L248/L266); 18 would violate R1's sole-writer. Fixed: added `walkStep()`; entered R1/AC26 allow-list.
- [BLOCKING] AC16: claims no reachable MVP state produces `check-budget`; `{floor 15, losses 1, checks 3, cleared false}` is reachable and derives it. Fixed: removed the unreachability half, kept "N=3 never truncates a transition".
- [BLOCKING] AC23/24/26: `grep -nE 'a\|b'` — `\|` is a literal pipe in POSIX ERE, so the gates can never match and always pass. Fixed: `\|` → `|`, with a positive-control requirement.
- [RECOMMENDED] Formulas F3: `bossChecks(depth)` ignored `startFloor` (startFloor 10, 8 h → 3 vs actual 2; startFloor 13 → 3 vs 1) and counted the arrival-floor boss the budget may not cover. Fixed: thread `startFloor`, use `clearedThrough`.
- [RECOMMENDED] R1/R8: `checksThisAbsence` not clamped, contradicting `[0,3]`. Fixed: `min(checks+1, N)`.
- [RECOMMENDED] Tuning / X1: cited band-0 legendary (`k_max=4`, same shape as band 2), but system 9 changed band 0 to common/rare on 2026-12-08. Fixed: updated to band-1/2 framing; named loot OQ6.
- [RECOMMENDED] Tuning Knobs L603: the two columns were swapped (below-3 text under 调高, above-8 under 调低). Fixed.
- [RECOMMENDED] R8/return type: `stopReason` event-vs-derived ambiguous. Fixed: return contract pinned; `'boss-lost'` only below threshold.
- [RECOMMENDED] Economy: the stall window is a guaranteed same-band loot farm (65–150 chests over 5 absences), contradicting Pillar 6; the file's own X1 proof refutes chest-system's defence. Fixed: recorded as OQ7, escalated to 3/4/9/11/13.
- [RECOMMENDED] OQ6: understated the cadence effect 4–6×; said "weakly a ceiling" and "chests reset per absence" (they cap, not reset). Fixed: wording corrected.

Reviewed-Content-Hash: design/gdd/run-progression-stall-and-band-gate.md dff464994aede1e5d9b97986edd90a321d665aa0
Reviewed-Content-Hash: design/gdd/run-progression-stall-and-band-gate.en.md 66420b2517d08bd441e473608df8e106753b46eb
Reviewed-Content-Hash: design/registry/entities.yaml 219a1c542b9773480e2b6abd3e81767058308724
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
Reviewed-Content-Hash: design/gdd/floor-and-boss-definitions.md a3da62846ce7cbec5d2183a3acca0118f9f29a7a
Reviewed-Content-Hash: design/gdd/boss-build-check.md 01645d5e2892f7b470746576ea9445403888f6f5
Reviewed-Content-Hash: design/gdd/xp-and-levels.md 2027d5cbe7e4249be59b8204349f0aecfc1d1803
Reviewed-Content-Hash: design/gdd/loot-and-auto-pickup.md 4e682d952410436b18d4a16eb8343bbf7128be93
Reviewed-Content-Hash: design/gdd/chest-system.md 630cb522fb8761a080a99f8ce8bacf46ffe06d6d
Reviewed-Content-Hash: design/gdd/state-envelope-and-migrations.md 3c656b2307df5c7a1d385ec4ae60fef1365b0019
Reviewed-Content-Hash: design/gdd/game-concept.md a70de1ee614ac0452ec31a9694df6a27245ae71c
