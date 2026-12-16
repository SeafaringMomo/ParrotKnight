# Floor & Boss Definitions — Review Log

## Review — 2026-11-30 — Verdict: MAJOR REVISION NEEDED
Review mode: full · Workflow: full
Scope signal: XL
Specialists: game-designer, systems-designer, level-designer, qa-lead, lead-programmer, creative-director
Blocking items: 19 | Recommended: 12
Summary: The document's load-bearing claim — that Pillar 4's mutual-inverse is verified by F6's four-build matrix — is false. F6's published matrix cannot be reproduced from F6's own written formula (written TTK is dimensionless ≈106, compared to a timeout in seconds); the sustain check compares survival to gross rather than net TTK, so no sample build passes Boss 10 or Boss 15 under a correct model. Beyond the arithmetic, the walls do not hold in reachable budget (a 114-point build beats Boss 5 + Boss 10; a 122-point build beats all three under the gross model), and no wall ever rewards a defense build. The floor half of the document is unimplemented: no row is populated, F1/F4 take no family argument, and `slot`/`checks[]`/hazard/lootBand are underspecified or unvalidated. What survives is real: F1's armour/crossover derivation and F6's shape (constructive, RNG-independent, per-axis booleans for the diagnosis screen).
Prior verdict resolved: First review
Findings:
- [BLOCKING] F6: sustain check compares survival to gross TTK, not net — dpsOnly vs Boss 10 = 65.4 s vs 60 s timeout; no sample build passes Boss 10/Boss 15 under net model
- [BLOCKING] F6: written TTK formula dimensionless (≈106), matrix computed with a different formula
- [BLOCKING] F6: TTK (ms) compared to resolveTimeoutSec (seconds) — every build fails every wall literally
- [BLOCKING] F6: "all integers" (line 296) false — DPS is a float
- [BLOCKING] F6: strict inverse fails in reachable budget (114-pt build beats B5+B10; 122-pt beats all three gross; ~198k legal builds beat all three net)
- [BLOCKING] Player Fantasy/Pillar 4: no wall rewards defense — pure-tank build passes none, pure-offense passes B5+B10 (specialists said "hybrid is the only shape"; corrected — the real defect is defense domination)
- [BLOCKING] R8: levelCap over-claims Pillar 6 (one of three ceilings, the weakest)
- [BLOCKING] Schema: `band` is 0-based and 1-based simultaneously (R8/F1-var/AC25 vs F1-output/AC13/AC20)
- [BLOCKING] Schema: authored-vs-derived undecided — template changes silently change nothing (R4)
- [BLOCKING] Schema: `slot` used by F2/F3 but on no type; 3-enemy composition exceeds art-bible ≤3 body cap
- [BLOCKING] Schema: `checks[]` has no vocabulary (AC10 unimplementable); UnknownFloorError assigned to wrong system and escapes DecodeResult
- [BLOCKING] Units: `incomingPEN` integer permille vs rational in system 5; DR‰ rounding undefined (C-3 risk)
- [BLOCKING] AC13: band-3 median 18 not 17
- [BLOCKING] AC20: band-3 control enemies 2 not 3
- [BLOCKING] AC22: "≥40% band jump" fails F4's own damage (11/14%) and period (20/21%) data
- [BLOCKING] AC30/line 317: DPS quoted against wrong boss (86.7 not 96; 67.0 not 75); margin claim 12–17% wrong (thinnest +2.2%)
- [BLOCKING] F1: `1/8.4 ≈ 0.056` wrong (0.119) and wrong direction; propagated to item-and-affix-model.md line 538
- [BLOCKING] Floors: no row populated; F1/F4 take no family arg so monsterFamilies is decorative; rooms/corridorRoomPermille/encounterWeights untyped
- [BLOCKING] R9/Edge Cases: corrosion halves DR on band-3 floors but absent from Boss 15 survival and 90 s timeout
- [BLOCKING] AC2: `structuredClone` throws on functions and strips class methods — AC unsatisfiable
- [BLOCKING] Coverage: R9 (hazard) and R10 (lootBand) have no AC; line 509's "every rule has an AC" is false
- [RECOMMENDED] Floors: floor-6 "chapter" has no art-bible carrier (depth bands span 10 floors; only floor 11 shifts)
- [RECOMMENDED] Floors: between-band hp jump (+56%) < within-band drift (+57%); safe range codifies the inversion
- [RECOMMENDED] AC21: must cite system 5 F7 integer branch (display formula gives 401 not 400)
- [RECOMMENDED] AC31/32: tagged Unit but depend on systems 3/5/7 — retag
- [RECOMMENDED] AC33: "arbitrary parameter drift" unbounded — use ±10% 5-point grid
- [RECOMMENDED] AC29: hpOnly is not a pure single-axis build — rename tankOnly
- [RECOMMENDED] F6: DPS(build) lacks boss argument (root cause of misquoted DPS)
- [RECOMMENDED] F1: band-1 ARMOR_MAX (8) unreachable (clamp gives 7)
- [RECOMMENDED] Data: spacingMultiplier duplicates art-bible §4.4
- [RECOMMENDED] Validation: poolsPerScreen compared to §6.3.1's 9-element cap but §4.4 gives 8–10 pools/screen
- [RECOMMENDED] Docs: src/game inventory stale (rules.ts + save/, not "rng/save")
- [RECOMMENDED] Docs: systems-index.md:132 still says band-3 corrosion is "regen halves"
Disagreements noted: game-designer/CD "hybrid is the only correct shape" is directionally wrong (offense dominates); qa-lead's AC15 "BLOCKING" is a false positive (tested free addition, not point swap — the document's claim holds).
Reviewed-Content-Hash: design/gdd/floor-and-boss-definitions.md eb6335bcdd318e6dc93dcf8bea14a5cb5065ea2e
Reviewed-Content-Hash: design/registry/entities.yaml 6d068b7bd58c057cc6367c3a9ef401b029ed28e0
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
Reviewed-Content-Hash: design/gdd/game-concept.md 22b45c96d859a775fe56e013f450c5c307b9834b
Reviewed-Content-Hash: design/gdd/attributes-and-derived-stats.md 3dd004285b1ce9f4354cc80b2245bee2f594354d
Reviewed-Content-Hash: design/gdd/item-and-affix-model.md 5d61ca06b16a91d56e1c11b172233e6a4c31afd6
Reviewed-Content-Hash: design/art/art-bible.md d60a54b672f404d4b08695dbea239557dc160b27
Reviewed-Content-Hash: design/gdd/systems-index.md f3ed9030ab3c9956f912a6c5b4267631c429057d

## Revision — 2026-12-01 — NOT A REVIEW (no verdict; re-review still owed)
Revision mode: full · Workflow: full
Fixed: 19 of 19 blocking items from the 2026-11-30 review | Opened: 2 recommended (floor-6 visual carrier, art-bible rename) | Found during revision: 3
Summary: Revision pass the user chose instead of a re-review. Every 2026-11-30 blocking item was applied to the Chinese GDD and synced section by section into the English companion; the three cross-documents the user approved were also fixed (concept Pillar 4 condition 2, systems-index corrosion line, item-and-affix-model's `0.056` in both languages), plus the five registry entries. The structural change is Boss 5: the review proved any killable wall ranks builds by a single product "output × EHP", so offence and defence are perfectly substitutable and no penetration-type wall can reward defence; Boss 5 therefore became an unkillable `endurance` wall (`hp = 0` sentinel) that never reads the output leg. F6 was rebuilt as an integer-only net-TTK model with piecewise corrosion, and the three walls' feasible regions are pairwise disjoint over an 11 329-build sweep. Floor data is fully populated (15 floors × 3 families × 3 slots).
Prior verdict resolved: No — resolved in the document, but only a fresh full review can confirm it
Blocking items: 0 outstanding in the document | Recommended: 3 outstanding (2 in the task list below, 1 debt)
Findings:
- [FIXED] F6: gross-TTK and unit errors — replaced with an integer net-TTK model; every comparison is `ms ≤ timeoutSec × 1000`
- [FIXED] F6: strict inverse failed in reachable budget — 141/151/161 sweeps give |B5|=269/654/1351, |B10|=4/92/385, |B15|=0/0/28; all pairwise and the triple intersection are 0
- [FIXED] Player Fantasy: no wall rewarded defence — new `endurance` axis plus the structural proof; concept Pillar 4 condition 2 rewritten in step
- [FIXED] Schema: `band` 0-based vs 1-based — unified as `bandIndex = floor((floor−1)/5)` throughout
- [FIXED] Schema: authored-vs-derived — R4 rules that rows hold evaluated integers and templates are author input; changing a template regenerates data and bumps the version
- [FIXED] Schema: `slot` homeless; 3-enemy composition past the art-bible cap — `slot` added to `EnemyRow`; a note states a floor's 2–3 rows are encounter compositions with at most one enemy on screen
- [FIXED] Schema: `checks[]` vocabulary absent; `UnknownFloorError` misassigned — vocabulary locked to `["survival","ttk","heal"]`; the error is explicitly outside `DecodeResult`/`FailureReason`
- [FIXED] Units: `incomingPEN` / DR rounding — integer `effArmor`/`DRpermille` spelled out; AC22 asserts `166 → 56`
- [FIXED] AC13/AC20/AC22/AC30: wrong medians, stun counts, jump rule, misquoted DPS — medians 5/12/18; stun 1/2/3; jumps strictly exceed in-band drift; witness matrix recomputed per build
- [FIXED] F1: `1/8.4 ≈ 0.056` — corrected to `0.119` (a rise) in both GDDs, the registry, and item-and-affix-model (zh + en)
- [FIXED] Floors: no rows populated; F1/F4 took no family — `FAMILY_ARMOR`/`FAMILY_STAT` added and all 15 `brute` rows filled; rounding pinned to half-up (band 2 first floor would otherwise differ: 1313 vs 1312)
- [FIXED] R9: corrosion absent from Boss 15's survival leg — exact piecewise form added, `CORROSION_ONSET_SEC = 20`, boundary assigned to `pre`
- [FIXED] AC2: unsatisfiable `structuredClone` assertion — restated as "the table contains no functions, therefore deep copy is JSON-identical"
- [FIXED] Coverage: R9/R10 had no AC — AC42/AC43 now cover zero-weight slots and pool bounds
- [FOUND] F6: `takenMs` was in units of damage, not milliseconds — renamed `damageTaken`, unit written down
- [FOUND] F6: `dual`'s survival leg was vacuous (measured only to TTK, 9 s short of the window) — `dual` now measures survival across the whole window
- [FOUND] F4: hits-to-kill range was written 12–20; the table's own band-2 low end is 11 — corrected
- [OPEN][RECOMMENDED] Floor 6 has no visual carrier: art bible §4.4's temperature bands span 10 floors, so only floor 11 shifts. Recorded in OQ9 with its two exits; the art bible was outside the approved change scope.
- [OPEN][RECOMMENDED] `design/art/art-bible.md` lines 53 and 194 still say 「破甲型」 for the block vocabulary `endurance` now uses. Recorded in OQ3 for art-director to rename during the silhouette spike; not edited here for the same scope reason.
**Why this entry carries no `Reviewed-Content-Hash` lines.** `review-receipts.sh` compares against the latest stamp for each path. Stamping the revised bytes here would make the next `/design-review` report the document as byte-identical to "its last review" and re-surface the 2026-11-30 verdict — exactly backwards, since those bytes have never been reviewed. With the 2026-11-30 stamps left as the latest, the next run reads `CHANGED` and does the full re-review this revision needs.
