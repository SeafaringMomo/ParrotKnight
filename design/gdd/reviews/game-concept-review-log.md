# Review Log — game-concept.md

## Review — 2026-11-23 — Verdict: MAJOR REVISION NEEDED
Review mode: full · Workflow: full
Scope signal: XL
Specialists: game-designer, systems-designer, economy-designer, lead-programmer, creative-director
Blocking items: 11 | Recommended: 6
Summary: The Core Fantasy is the strongest thing in the document and must be preserved verbatim, but Pillar 5 wrote "takeover" as an execution gap, contradicting the fantasy's own words ("不是操作，是判断"), while the MVP's mechanics let "returning" alone make the party stronger — so the concept could not test its own hypothesis. Not a rewrite: change the axis, complete the absence contract, grow the MVP until it can set an exam. No technical blocker.
Prior verdict resolved: First review
Findings:
- [BLOCKING] Pillars: Pillar 5's "higher win rate" is an execution gap that contradicts the Core Fantasy and cannot be tuned — same engine cannot be competent on 34 non-wall bosses and run at 2-5% at a wall
- [BLOCKING] Pillars: the absence contract was undefined — win-rate curve, per-absence progress cap, floor-100 terminal state, chest rate, whether manual losses count, whether losses grant XP
- [BLOCKING] Pillars: "returning alone wins" — no band-cap, so the ceiling was a function of return cadence, not decision quality; the hypothesis was disconfirmed by its own mechanics
- [BLOCKING] MDA Framework: no fungible resource and no disposal sink — the item stream was a one-way pipe, and the 25% loss existed only to give failure an output
- [BLOCKING] Pillars: Pillar 4 was declaration only — no stat table, no situational check, no respec, four rarities on one gradient, no loss diagnosis
- [BLOCKING] MVP Definition: floors 1-5 with one boss cannot test the hypothesis — the party stalls by minute ~5 of a 24h absence and everything after is zero
- [BLOCKING] Pillars: the 25% inventory loss is degenerate below 4 items, has no value denominator without currency, and contaminated the takeover test (players take over to stop bleeding, not to judge)
- [BLOCKING] Technical Considerations: unbounded bag (2,110 items/24h), no schema version in rules.ts, JSON.stringify silently drops function-valued state
- [BLOCKING] Visual Identity Anchor: the L* ladder contradicts its own hexes (purple computes 54.1, red 55.9 — red is lighter), runs backwards (rarest is dimmest), and white loot at L*92 outshines the lantern at L*74.4
- [BLOCKING] Core Identity: the companion is decoration, but the Core Fantasy names "让随从跟谁" as one of three judgments
- [BLOCKING] Technical Considerations: `src/main.ts:104` was named as the offline bug, but the clamp is correct — the missing `lastSeenAt` and the absent offline call are the bug
- [RECOMMENDED] Core Identity: session length contradicted itself (5-15 min vs 30-120 min) — a symptom of an undeclared design choice
- [RECOMMENDED] Player Experience Analysis: MDA ordering is aspirational — Expression is #1 but the daily felt experience is Submission
- [RECOMMENDED] Technical Considerations: the WebGL justification had mask direction inverted (GeometryMask is Canvas-only; the Filter system is WebGL-only)
- [RECOMMENDED] Technical Considerations: `.vue` "would quietly pass broken SFCs" overstated — template errors do fail the build; only `<script>` type errors slip through
- [RECOMMENDED] Technical Considerations: `addDynamicTexture(key)` returns null when the key exists — inside `create()` that means floor 1 works and every later floor draws nothing, silently
- [RECOMMENDED] Technical Considerations: 10-40 ms was measured on a toy tick on desktop V8; mobile and the real resolver are unmeasured, and a 7-day absence is the worst realistic case
Reviewed-Content-Hash: design/gdd/game-concept.md b736d7406bf4988dfba9a6ba82d97293b4fcc590
Reviewed-Content-Hash: design/registry/entities.yaml dfeacb02917f751cb1dfd88cf490c7ec3d8d2d0f
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
Reviewed-Content-Hash: production/project-stage-report.md 6538d2685605871102a1f0f6b62b0fc67d0f2b21
Reviewed-Content-Hash: .claude/docs/technical-preferences.md ea2298fc174fe12109d98997d51128cc6a19bc1e
Reviewed-Content-Hash: project.yaml 5b336a0de9f8087583f74e2d1f62246bfd9e0b4b
