## Architecture Review Report
Date: 2026-12-29 (re-run #2, after ADR-0004/0005 were Accepted)
Mode: full
Workflow: full
Engine: Web — Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1
GDDs Reviewed: 27
ADRs Reviewed: 5

Reviewed-Content-Hash: docs/architecture/ADR-0001-vue-dom-overlay-panels.md dbb630c98398da7193f2aacb0f4f50bdda13d136
Reviewed-Content-Hash: docs/architecture/ADR-0002-counter-based-rng.md e33cd5202a63d67bfc9681987a37af4f1919041f
Reviewed-Content-Hash: docs/architecture/ADR-0003-state-envelope-and-migrations.md 156e28d14d89aa15dd9ffbbf63fb54a2a93d203a
Reviewed-Content-Hash: docs/architecture/ADR-0004-derived-stats.md ea2ce1cc45c7ea7376b51070da8aed5cc68846ff
Reviewed-Content-Hash: docs/architecture/ADR-0005-floor-data.md 5c38a5e91738127e2b15642631eadfdd5ddf3a49
Reviewed-Content-Hash: design/gdd/systems-index.md 7854cfd934d43b1808ca56d1093f53efbc1647ba
Reviewed-Content-Hash: docs/architecture/tr-registry.yaml ec5adcf8f20e96708ccef4b7c501520a34b5c8c8
Reviewed-Content-Hash: project.yaml 5b336a0de9f8087583f74e2d1f62246bfd9e0b4b
Reviewed-Content-Hash: docs/engine-reference/web/VERSION.md db7ec634d6ca758f57b67b98c8e2530272678330

---

### Traceability Summary
Total requirements: 452 (`requirements-baseline-provisional.md`, extracted 2026-12-24)
✅ Covered: 186 (41.2%)
⚠️ Partial: 0
❌ Gaps: 266 (58.8%)

> **Method note.** Coverage is a **heuristic**: domain keywords crossed with the systems
> each ADR's *GDD Requirements Addressed* table names. Not a per-requirement hand check.
> **Baseline staleness.** The source predates the 2026-12-25 → 29 GDD changes.

**Delta vs the first run (same day):** 141 → **186** covered; **Foundation layer went from
zero-coverage to fully covered.** Systems 4 (24/24) and 5 (21/21) are now covered by
ADR-0004/ADR-0005.

### Coverage Gaps (no ADR exists)
**Foundation layer: none.** No Foundation system is uncovered — this was the FAIL basis.

Remaining zero-coverage systems (8, all Core/Feature/UI):
  `attribute-points-and-respec` (12), `boss-build-check` (15), `combat-resolution` (6),
  `companion-and-stances` (14), `debug-time-skip` (22), `failure-diagnosis` (17),
  `return-summary-panel` (21), `xp-and-levels` (7).

### Cross-ADR Conflicts
None. No data-ownership, integration, performance, pattern or state conflict across
ADR-0001 … ADR-0005.

### ADR Dependency Order
Foundation (no dependencies): ADR-0001, ADR-0002, ADR-0004
Then: ADR-0003 (requires ADR-0002), ADR-0005 (requires ADR-0004)
No cycles, no `UNFILLED_DEPS`. All five `Accepted`.

### GDD Revision Flags
None.

### Engine Compatibility Issues
ADRs with an Engine Compatibility section: 5 / 5
Deprecated API references in any Decision: none
Stale version references: none
Post-cutoff API conflicts: none
Knowledge Risk: ADR-0001 HIGH, ADR-0002 LOW, ADR-0003 MEDIUM, ADR-0004 LOW, ADR-0005 LOW.

### Architecture Document Coverage
Architecture document coverage: NOT ASSESSED — no `docs/architecture/architecture.md`.
`full` mode's scope includes this phase, so the verdict cannot be PASS.

---

### Verdict: CONCERNS

**The FAIL basis is gone:** no Foundation-layer requirement is uncovered (was systems 4, 5).

Why CONCERNS and not PASS:
- 266 of 452 requirements (58.8%) have no ADR — all in Core/Feature/UI. The higher gate
  (`Pre-Production → Production`) requires those; the Technical Setup gate does not.
- **Compounding:** much of the grandfathered dispute remains. Several of the complex
  systems with no ADR (e.g. `combat-resolution` (6), `boss-build-check` (15)) are the
  same ones in systems-index `Needs Revision`. Their open disputes should be recorded per-system
  before they are built — even though this review cannot grade them from a missing ADR.

NOT ASSESSED line items (carried, not resolved):
- Phase 6 — no `docs/architecture/architecture.md`.
- Baseline currency — the 452-row baseline predates the 2026-12-25 → 29 GDD changes.

### Blocking Issues (must resolve before PASS)
None at the **Foundation** level. The 58.8% gap is not blocking for the Technical Setup
gate; it is the write list below.

### Required ADRs (write list)
1. `/architecture-decision combat resolution` — system 6 — Core
2. `/architecture-decision boss check and the wall verdicts` — system 15 — Core
3. `/architecture-decision run progression, stall and re-entry` — system 16 — Core
4. `/architecture-decision loot and affix derivation` — systems 3, 9 — Core
5. `/architecture-decision offline replay driver` — system 18 — Core
