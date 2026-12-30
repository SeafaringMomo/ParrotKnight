# Mechanically verified discrepancies (own pass, script-checked)

## M1 — `RARITY_WEIGHTS` registry value contradicts its own owner's GDD
- `design/registry/entities.yaml` (system 9 entry): `"[800000,180000,20000,68] / [500000,380000,110000,10000] / [250000,420000,280000,50000]"`, and its `notes` restate the 68 legendary weight as current.
- `design/gdd/loot-and-auto-pickup.md` R3 (2026-12-08 ruling): `band 0: [800000, 200000]  common 80% · rare 20% · epic 0 · legendary 0`, with the GDD explicitly stating the old 68/1,000,068 entry was **replaced**.
- Registry `last_updated: 2026-11-27`; the GDD change is 2026-12-08.
→ The registry — the file every consistency skill uses as its "authoritative values" baseline — is stale on the one constant whose narrowing was a Pillar 6 decision.

## M2 — System 11's justification for `BOSS_CHEST_RARITY` cites a value that no longer exists
- `chest-system.md` R6 (and §Overview line 31): the explicit table is required because "系统 9 R3 的三张表在**每个 band 都有非零的 legendary 权重**（band 0 是 68/1,000,068）".
- After the 2026-12-08 change, band 0 has **no** legendary and **no** epic entry (table length 2). The conclusion still holds (band 1's max non-zero rarity *is* legendary, so "max non-zero" would still over-supply band 1), but the stated evidence is wrong for the band it names.
- `systems-index.md` line 134 repeats the same stale claim ("system 9 carries a non-zero band-0 legendary weight of 68/1,000,068").
→ A rule that is right for a reason that is no longer true. Someone re-deriving from the cited evidence would conclude band 0's boss chest may be derived, and hand out epics/legendaries in band 0.

## M3 — Systems index row for system 5 lists no design doc, though the doc exists
- `systems-index.md` row 5: `attributes-and-derived-stats | ... | Designed | — | —`
- `design/gdd/attributes-and-derived-stats.md` exists, 663 lines, full 8 sections.
→ Mechanical check over all 23 GDD files found exactly one index/file discrepancy, and it is this one. `/gate-check`'s artifact scan reads the index, so a missing path is not cosmetic.

## M4 — `Progress Tracker` says "Design docs reviewed: 7" while the newest gate check says 6
- `systems-index.md`: `Design docs reviewed | 7`
- `production/gate-checks/gate-technical-setup-2026-12-23.md`: "**Review: only 6 of 22 have a review log** — 4, 17, 3, 9, 18, 16. **16 have never been reviewed.**"
→ Counted review logs in `design/gdd/reviews/`: 7 files. But one is `game-concept-review-log.md`, which is not a *system* GDD. So the index's "7" counts the concept review; the gate check's "6" counts system GDDs. Both are defensible readings of a mislabelled metric — which is the real defect: the row does not say which set it counts.

## M5 — Positive: section completeness holds
All 23 system GDDs carry the full `full`-tier section set (Overview, Player Fantasy, Detailed Rules/Design, Formulas, Edge Cases, Dependencies, Tuning Knobs, Acceptance Criteria) and a `## Summary`. Zero placeholders found by the shared scan. This is the one dimension where "22/22 designed" is literal.
