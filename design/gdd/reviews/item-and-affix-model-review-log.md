# Review Log — item-and-affix-model.md

## Review — 2026-11-27 — Verdict: MAJOR REVISION NEEDED
Review mode: full · Workflow: full
Scope signal: L (borderline XL)
Specialists: game-designer, systems-designer, economy-designer, qa-lead, ux-designer, lead-programmer, creative-director
Blocking items: 8 | Recommended: 10
Summary: The constant-budget bet is sound and is the only thing that can carry Pillar 4, but the document's *stated* thesis ("no shape is globally optimal") is false under its own downstream formulas and unproven under its own win condition. It is not "good design, stale numbers": every table was balanced at B=24 while F1 declared B=18, and the defensive ordering is a sign error — under the live `maxHp/(1−DR)` formula max-EHP is monotonically *decreasing* in k (k=1 all-HP=408 > k=4=378), so "k=4 生存最优" was reversed. The derivation F4 is not implementable as written (hash/PRNG/sampler undefined, stateful counterRng inside a pure function, PEN as float breaks bit-exact replay). The essence faucet contradicts systems-index by 200–500×, dissolving Pillar 6. Revision must re-argue the thesis around "the optimum moves with the target", recompute at B=24, specify the algorithm, and resolve the economy — then pick B so the argument is true.
Prior verdict resolved: First review
Findings:
- [BLOCKING] §Overview/F1: all tables balanced at B=24 but F1 declared B=18; canonical {POW:14,SPD:4} gives 11440ms not 10000ms; k=1 crossover armor ~13 not "22+"
- [BLOCKING] §Overview/Player Fantasy: EHP column used the deleted 10×(VIT+RES) formula; live maxHp/(1−DR) inverts it — pure EHP decreases with k (k=1 all-HP=408 > k=4=378); "67% spread / k=4 survival-best" is a sign error
- [BLOCKING] F3/R4/R5/AC5/AC13: points_to_PEN domain 1–11 vs 12 vs 18 across four places; budget invariant "sum=exactly B" broken by the 0.90 clamp (12 pts = 11.25 pts realized); "shallow/deep PEN" had no formula; epic-only PEN gate not implemented (common weapon can roll PEN; k=1 legendary can be 100% PEN = inert)
- [BLOCKING] F4: derivation named hash/PRNG/chooseK/randomComposition but specified none; chooseK order assigns points; counterRng inside deriveAffixes violates R2 purity; PEN as float rational breaks bit-exact replay (verified 1286/1331 combos deviate, floor flips 308/1331)
- [BLOCKING] F5/R8/Edge 320: essence dismantle ladder {1,3,8,20} vs systems-index flat 1.0/0.005 vs edge "overflow same as manual" — three-way; 200–500× breach (2050/day → ~5000 vs 10.25) destroys Pillar 6; only MVP sink ("targeted affix purchase") is impossible under R2/R9
- [BLOCKING] UI/Game Feel: "total points" cannot be computed by summing displayed rows (PEN shows as clamped %); "k countable as rows" and "same affix aligned" are mutually exclusive without a fixed grid
- [BLOCKING] R1: says "五个字段" but lists four; AC3 says four — schema ambiguity lands in BagSlice type
- [BLOCKING] Visual: art-bible values miscopied (column height 3/6/12/18 vs 0/6/12/18; particles 0/3/5/7 vs 2/3/5/7); PEN marker told to reuse rarity bevel ("并行不共用")
- [RECOMMENDED] Overview: base pool "40 点" is the deprecated four-attribute pool; five-attribute base is 50, so 72 = 144% not 135%
- [RECOMMENDED] Dependencies/OQ1: band 1 armor safety cap written as 3; system 5's table gives ~20; system-5 OQ4 misquoted
- [RECOMMENDED] QA: ACs 8/11/16/17/18 use "1000 random seeds" (nondeterministic); AC18 includes impossible size-5; AC21 self-contradictory; AC24 probabilistic; K_WEIGHTS→44% untested
- [RECOMMENDED] F4/Edge: no algorithm versioning — editing pools/table silently rewrites stored items; seed domain unbounded (2**53 collides in 32-bit hash)
- [RECOMMENDED] Economy: k=3 Pareto-dominated on armor/charm; reward curve thin (12 events, shape-only); registry lacks essence/deriveAffixes
- [RECOMMENDED] UX: "0.5s readable" untestable / no AC; judge example co-occurs only in charm slot; unarmored hint has no data path (25 lacks dep on 4/6)
- [RECOMMENDED] Knobs: "data file" values exist in no data file (config.json has only seed/volume/speed)
Reviewed-Content-Hash: design/gdd/item-and-affix-model.md 9084ef82503f85b95367dee26c7bde1ef2907b4d
Reviewed-Content-Hash: design/gdd/item-and-affix-model.en.md ded700d1d1563c920a8fafa222e4eeea5eea66ba
Reviewed-Content-Hash: design/registry/entities.yaml 75358b69068303be91afb1eae6035c1a331465e2
Reviewed-Content-Hash: .claude/skills/design-review/SKILL.md 4dcc8b81162613c757144532f1b72708ab3ba27f
Reviewed-Content-Hash: design/gdd/attributes-and-derived-stats.md 3dd004285b1ce9f4354cc80b2245bee2f594354d
Reviewed-Content-Hash: design/gdd/game-concept.md 22b45c96d859a775fe56e013f450c5c307b9834b
Reviewed-Content-Hash: design/gdd/systems-index.md fb56d69158e3531a39bcba4a3809337c9a135f3d
Reviewed-Content-Hash: design/art/art-bible.md d60a54b672f404d4b08695dbea239557dc160b27

## Revision — 2026-11-30 — Not a review: all 8 blocking items revised, awaiting re-review
Revision mode: full · Workflow: full
Scope signal: L (borderline XL)
Revised by: guided revision pass on the 2026-11-27 review's blocking list
Blocking items addressed: 8 / 8 | Additional defects found and fixed during revision: 12
Verdict: **none recorded** — this entry is not a review and carries no verdict word. The 2026-11-27 MAJOR REVISION NEEDED stands until a fresh review proves otherwise; system 3 remains **In Review** in `systems-index.md`. `Design docs approved` in the progress tracker is unchanged (0).

### Blocking items from 2026-11-27, and what was done
- [BLOCKING] §Overview/F1 budget mismatch — locked to B=24 throughout; `{POW:14,SPD:4}` measured at 14,300 ms, `{POW:14,SPD:10}` at 10,000 ms (fixture enemyHp 520, POW 12/SPD 10).
- [BLOCKING] §Player Fantasy/EHP sign error — replaced with **max-per-k** (408 > 402.6 > 390.4 > 378.2), typical uniform k=4 ≈ 211. The "k=4 survival-best" claim is withdrawn.
- [BLOCKING] F3/R4/R5/R6/AC5/AC13 PEN domain — per-rarity point cap 6/12; R5's invariant restated as **pre-conversion allocation** only; PEN is **absent from the common/rare pool** (not "can't roll it"); `RARITY_RANK` added because `'rare' >= 'epic'` is `true` in JS.
- [BLOCKING] F4 algorithm — fully specified: FNV-1a with `Math.imul` + `>>> 0` and a `0xFF` token separator, `makeRng` (`src/game/rules.ts:29`), `weightedPick`, `chooseK` (Fisher–Yates, pool-declaration order), `randomComposition` (uniform over compositions, never cut-points). `counterRng` removed from the pure function.
- [BLOCKING] F5/R8/edge economy — flat 1.0 manual / 0.005 overflow, integer accumulator, **priced by provenance** (thisSession 1.0, carriedOver 0.005) to close the manual-dismantle Pillar-6 hole; `overflowYield(acc,n)` made pure with system 13 the sole writer.
- [BLOCKING] UI/Game Feel — total points is a panel-level one-time note (every item is 24, so per-card repetition is noise); **fixed grid + fill**, k = filled-row count. "k 只代表形状" corrected to **k is arity, shape is which rows**.
- [BLOCKING] R1 field count — four fields, consistently.
- [BLOCKING] Visual — art-bible values corrected to column 0/6/12/18, particles 2/3/5/7; PEN marker must not reuse the rarity bevel channel; marker now offers unit-gutter `%` (recommended) or independent glyph, with monospaced right-alignment.

### Defects found during the revision (not on the original list)
- Empty feasible set at `k=1` with PEN → `S[0] === undefined` → NaN `split`. Fixed: PEN dropped from the k=1 pool, plus `assert |S| > 0` throwing a named `RangeError`.
- FNV-1a overflows float precision to a **negative** integer without `Math.imul`; token concatenation collides without a separator.
- `-0` passes `Number.isInteger(x) && 0 ≤ x` → `isUint32` now includes `!Object.is(x, -0)`; AC4 extended to `2**53`, `1e21`, `NaN`, `Infinity`.
- AC12 and AC27 examples summed to **18**, not 24, and AC27 put PEN on a charm (illegal). Both rebuilt as 24-point, slot-legal fixtures.
- AC26's "k=2 is 4/9 whenever k_max ≥ 2" is false — per rarity it is rare 80% / epic 50% / legendary 44%.
- AC19 and AC20 asserted behaviour a nullary/unary signature cannot exhibit; rewritten against `manualDismantleValue(provenance)` and `overflowYield(acc, n)` (including a double-credit case).
- AC23 injected an RNG stub into a four-argument pure `makeItem` — impossible; rewritten as a signature assertion and ownership moved to system 3.
- AC25 froze golden vectors from the first implementation run, which cannot catch a first implementation that diverges from the spec; now requires at least one analytically hand-derivable tuple.
- F4b put the algorithm version in the **bag slice**, which cannot protect `equipped` (a separate slice) — moved to the envelope level; new AC28 covers recompute + return-summary notification.
- OQ7's PEN hint did not actually need `enemyArmor`: a **static rule sentence** removes the data dependency (option c); the hits-to-kill headline is a separate, still-open gap.
- Steady-state overflow flow is **2,110/day**, not 2,050 — 2,050 is day 0 only. Day-0: 10.25 essence/day, 11.7 days/purchase; steady state: 10.55/day, 11.4 days. `systems-index.md` line 134 still cites the day-0 figures; flagged there, not edited by this pass.
- **Escalated to system 5, not blockable here:** `EHP = 10·HP·(VIT+50)/50` makes VIT strictly dominated by HP (+1 HP = +12 EHP vs +1 VIT = +2, 6:1), so the armor slot has no real shape choice. This GDD withdraws any "armor-slot shape is proven" claim.

### Corrections to numbers written during this revision pass
Four claims were asserted and then falsified by recomputation before this entry was written; all are corrected in both language versions.
- Crossover "armor ≈ 19–20" → **armor 12** (the AC14/15 pair has equal SPD, so it is a pure swap and the identity applies).
- Player-Fantasy window "20–32" → **17–33** (25–33 against a PEN legendary).
- "~45% worse" applied to TTK evidence → **81% slower TTK = ~45% less sustained DPS**; both now stated.
- Float-permille deviation "1286/1331 and 308 floor flips" → measured **37/1331 and 27**. The defect is real; the old magnitude was overstated ~35×.

### Still open after this pass
- Re-review in a fresh session (this revision was authored by the same session that reviewed, so it cannot validate itself).
- Systems 4/15: the full DPS×EHP win-margin proof remains blocked on `enemyArmor` bands and the walls.
- `design/registry/entities.yaml` was **not** edited: `deriveAffixes`'s `output_range: [0,24]` still understates PEN (0–900), `manualDismantleValue`'s source should be system 13, and `overflowYield`/`essence` are missing entries. Deferred by user decision.
- VIT dominance fix belongs to system 5 (design order #2, the next full GDD).

### Content hashes — NOT review receipts
> **These are revision snapshots, not receipts.** No `Reviewed-Content-Hash:` lines are stamped for this revision, on purpose. Stamping them would make the post-revision bytes read `UNCHANGED` on the next run, and `/design-review` Phase 1 treats "all UNCHANGED + a verdict in the latest entry" as a licence to skip — which would skip exactly the re-review this revision has not yet earned. The bytes below were **written**, not **reviewed**.
>
> Next run: the receipt file's latest stamps are still the 2026-11-27 ones, so the document reads CHANGED and a full re-review runs, as intended.

Revision-Snapshot-Hash: design/gdd/item-and-affix-model.md 5d61ca06b16a91d56e1c11b172233e6a4c31afd6
Revision-Snapshot-Hash: design/gdd/item-and-affix-model.en.md ae8c815448bc3d32cbdabd5878bc73189f86c986
