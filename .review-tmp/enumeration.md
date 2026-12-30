## Systems Enumeration

| # | System Name | Category | Priority | Status | Design Doc | Depends On |
|---|-------------|----------|----------|--------|------------|------------|
| 1 | state-envelope-and-migrations | Persistence | MVP | Designed | [state-envelope-and-migrations.md](state-envelope-and-migrations.md) | — |
| 2 | counter-rng | Core | MVP | Designed | design/gdd/counter-rng.md | — |
| 3 | item-and-affix-model | Economy | MVP | In Review | design/gdd/item-and-affix-model.md | attributes-and-derived-stats, counter-rng |
| 4 | floor-and-boss-definitions | Core | MVP | In Review | design/gdd/floor-and-boss-definitions.md | — |
| 5 | attributes-and-derived-stats | Progression | MVP | Designed | — | — |
| 6 | combat-resolution | Gameplay | MVP | Designed | design/gdd/combat-resolution.md | attributes-and-derived-stats, floor-and-boss-definitions |
| 7 | xp-and-levels | Progression | MVP | Designed | [xp-and-levels.md](xp-and-levels.md) | combat-resolution, floor-and-boss-definitions |
| 8 | equipment-and-statblock | Gameplay | MVP | Designed | [equipment-and-statblock.md](equipment-and-statblock.md) | attributes-and-derived-stats, item-and-affix-model |
| 9 | loot-and-auto-pickup | Economy | MVP | In Review | [loot-and-auto-pickup.md](loot-and-auto-pickup.md) | counter-rng, item-and-affix-model, floor-and-boss-definitions |
| 10 | auto-explore-and-encounters | Gameplay | MVP | Designed | [auto-explore-and-encounters.md](auto-explore-and-encounters.md) | counter-rng, floor-and-boss-definitions |
| 11 | chest-system | Economy | MVP | Designed | [chest-system.md](chest-system.md) | counter-rng, item-and-affix-model, loot-and-auto-pickup |
| 12 | attribute-points-and-respec | Progression | MVP | Designed | [attribute-points-and-respec.md](attribute-points-and-respec.md) | attributes-and-derived-stats, xp-and-levels, equipment-and-statblock |
| 13 | essence-and-dismantle | Economy | MVP | Designed | [essence-and-dismantle.md](essence-and-dismantle.md) | item-and-affix-model, loot-and-auto-pickup |
| 14 | companion-and-stances | Gameplay | MVP | Designed | [companion-and-stances.md](companion-and-stances.md) | auto-explore-and-encounters, combat-resolution |
| 15 | boss-build-check | Gameplay | MVP | Designed | [boss-build-check.md](boss-build-check.md) | combat-resolution, companion-and-stances, equipment-and-statblock, floor-and-boss-definitions |
| 16 | run-progression-stall-and-band-gate | Core | MVP | In Review | [run-progression-stall-and-band-gate.md](run-progression-stall-and-band-gate.md) | boss-build-check, floor-and-boss-definitions, xp-and-levels (reverse obligation only — no `isCapped` call) |
| 17 | failure-diagnosis | Gameplay | MVP | In Review | [failure-diagnosis.md](failure-diagnosis.md) | boss-build-check, combat-resolution, equipment-and-statblock |
| 18 | offline-simulation | Persistence | MVP | In Review | [offline-simulation.md](offline-simulation.md) | bag-cap, boss-build-check, chest-system, combat-resolution, counter-rng, equipment-and-statblock, failure-diagnosis, loot-and-auto-pickup, run-progression-stall-and-band-gate |
| 19 | bag-cap | Economy | MVP | Designed | [bag-cap.md](bag-cap.md) | essence-and-dismantle, item-and-affix-model, state-envelope-and-migrations, save-persistence |
| 20 | save-persistence | Persistence | MVP | Designed | [save-persistence.md](save-persistence.md) | counter-rng, state-envelope-and-migrations |
| 21 | return-summary-panel | UI | MVP | In Review | [return-summary-panel.md](return-summary-panel.md) | essence-and-dismantle, failure-diagnosis, offline-simulation, chest-system, loot-and-auto-pickup, bag-cap, save-persistence |
| 22 | debug-time-skip | Meta | MVP | Designed | [debug-time-skip.md](debug-time-skip.md) | offline-simulation, save-persistence |
| 23 | lantern-rendering | Core | Stage B | Not Started | — | floor-and-boss-definitions |
| 24 | isometric-scene | Core | Stage B | Not Started | — | floor-and-boss-definitions, lantern-rendering |
| 25 | vue-panels | UI | Stage B | Designed | [vue-panels.md](vue-panels.md) | equipment-and-statblock, failure-diagnosis, return-summary-panel |
| 26 | skill-tree | Progression | Alpha | Not Started | — | attribute-points-and-respec |
| 27 | durability | Economy | Alpha | Not Started | — | essence-and-dismantle, item-and-affix-model |
| 28 | crafting | Economy | Alpha | Not Started | — | durability, essence-and-dismantle, item-and-affix-model |
| 29 | ilvl (model in MVP) | Economy | Alpha | Not Started | — | item-and-affix-model, loot-and-auto-pickup |
| 30 | audio-state-cues (inferred) | Audio | Vertical Slice | Not Started | — | boss-build-check, failure-diagnosis, loot-and-auto-pickup |
| 31 | onboarding (inferred) | Meta | Vertical Slice | Not Started | — | return-summary-panel, vue-panels |
| 32 | fastify-backend | Persistence | Beta | Not Started | — | offline-simulation, save-persistence, state-envelope-and-migrations |

---

