# Loot and Auto-Pickup

> **Status**: Revised (v4 review findings applied) — **NOT yet re-reviewed**
> **Author**: parakeet + Claude Code (design-system)
> **Version**: 4 (2026-12-09, signature/E2/AC/player-moment fixes + numeric-threshold filter + band 1/2 default rare+)
> **Last Updated**: 2026-12-09
> **Implements Pillar**: Pillar 6 "you cannot grind your way to the answer" (primary) — `lootBand` is the second cap beside the level cap; Pillar 4 "your build is the answer" — drops are the input to judgement
> **Independent review**: 2026-12-09 `/design-review` (full, guided, 5 specialists: systems-designer / qa-lead / game-designer / economy-designer / creative-director) returned **NEEDS REVISION** for v3 (10 in-file blockers + 3 cross-document). v4 lands the parts this file can fix; cross-system items (X6 envelope, X7 registry, X11 `BASE_TABLE`, X12 steady state, X13 eviction order, X14 counter-rng signature) are X-items, **not silently rewritten here**. A further `/design-review` is required before the verdict can change. **Two user rulings (2026-12-09): filter gets a numeric threshold; bands 1/2 default to rare+.**

> **What v3 changed.** Three root causes. **(1) Pricing unit.** Every "per day" figure in v2 assumed unlimited re-runs, but system 16's `canWalk = floor < FLOOR_COUNT` with a monotone, terminal `floor` means **one traversal = 15 floors = 150 battles ends the game path**. All `/day` numbers are void; the document now uses **187.5 items per traversal** (50×1.0 + 50×1.25 + 50×1.5) and **18.75 items/walking-hour**. Daily economy is deferred to X12. **(2) Filter architecture.** A single global filter broke every time the band changed; it is now **three per-band presets** (`filterPresets[lootBand]`). **(3) Contract rewrite.** F3 destructured the `allocEvent` object, allocated each item separately, ran the previously-missing filter loop, and guards cursor exhaustion; `seed`/`filter` are in the signature; F4 handles `RangeError`; ACs are executable.

## Summary

This system turns "kill one enemy" into "one more piece of gear in the bag". It rolls a rarity, takes a base item from the current floor's `lootBand` base table, generates an `affixSeed`, and hands the item to system 3. Pickup is decided by a three-layer bitmask filter, and the filter is the only place this system lets the player participate in judgement.

> **Quick reference** — Layer: `Economy` · Priority: `MVP` · Key deps: `counter-rng` (2), `item-and-affix-model` (3), `floor-and-boss-definitions` (4)

## Overview

Pillar 6 says "farming a stuck floor has zero marginal strength". It has two enforcement points: the level cap (system 7) and **drops capped by band** (this system). System 4's R10 already defines `lootBand` as "an index into system 3's affix pools"; this system is the **only** place that reads it to decide what drops. Without this system, `lootBand` is a field nobody uses.

This system does four things:

1. **Trigger.** Every battle with `outcome ∈ {win, retreat}` drops once. Offline, system 18 replays the same call — so online and offline **agree by construction**, not by reconciling two code paths.
2. **Roll rarity.** Each item gets one event ordinal (`allocEvent` once) with three samples (`index = 0/1/2`). **One draw decides rarity; the affixes are then fully determined** — this is exactly why system 3 designed `affixSeed` as a uint32.
3. **Scale frequency by band.** Each band has a relative multiplier, so "deeper floors drop more" is data rather than code.
4. **Decide whether to pick it up.** A three-layer bitmask filter with **three per-band presets**: rarity threshold, slot, attributes. **The filter reads only facts derivable from the single item itself**, and never compares against equipped gear.

**A numerical fact that must be admitted first.** At system 10's pacing: 20 rooms × 110 s + 10 encounters × 20 s = **40.0 min/floor**, so **one traversal is 15 floors = 150 battles = 10 walking hours**. Per-band multipliers (R4) give **187.5 items per traversal**: 50×1.0 + 50×1.25 + 50×1.5 = **18.75 items/walking-hour**. Bag cap 60. If everything enters the bag, **the bag fills in 3.2 hours** (60/187.5 × 10 h) and **68.0% of drops are never seen** ((187.5−60)/187.5). So the filter is not a convenience — it is **the only precondition under which a bag cap can exist**. Without it, every return is spent clearing the bag.

> **Per-traversal, not per-day.** System 16's walker stops at floor 15 (`canWalk = floor < FLOOR_COUNT`) and `cleared` is terminal: there is **one traversal per save**, no steady state. "Items/day" is undefined in the MVP; see X12. Every figure here is **per traversal** or **per walking hour**.

> **68.0% vs 48.0% — do not conflate them.** **68.0%** = "never entered the bag" when everything passes ((187.5−60)/187.5). **48.0%** = the share **rejected by the filter** under the rare+ preset ((187.5−97.5)/187.5); a further 37.5 items pass but overflow the full bag. Whenever the document says "never seen", it means 68.0%. **Defaults (2026-12-09 ruling): band 0 passes everything; bands 1/2 default to rare+**, see R5.

But filtering has a cost too: under epic+ only **32.25 items/traversal** pass (62.5×0.12 + 75×0.33 = 7.5 + 24.75), and the bag would take **18.6 hours** to fill — longer than one traversal (10 h), so the player keeps seeing the same full bag. rare+ (**97.5 items/traversal**, ≈6.2 h to fill) is precisely the rarity where "both items are useful, pick one" most often occurs. **That tension has no perfect solution**; Tuning Knobs gives a recommended value per band and states what it gives up.

> **"50 battles per band" is a calculation convention, not a simulation.** The real floor/band distribution comes from system 10; an even split is used here because it is the simple, stated basis for every per-band figure, and because v2 already used it. (v2 called it the "worst case" — that was wrong: a band with fewer battles emits *fewer* legendaries, so an even split is not a worst case. The claim is removed.)

**This system does not decide what to wear (→ 8), does not compute stats (→ 5), does not manage bag capacity or overflow (→ 19), does not handle chests (→ 11), and does not handle dismantling (→ 13).**

## Player Fantasy

**Positioning `[C] both`**. `Category: Economy`, routed through `/design-system`'s table as the **Economy / loot / crafting** row: primary `economy-designer`, supporting `systems-designer` (curves), `game-designer` (loops). Has passed the `creative-director` lens.

**Fantasy in one line**: **"These things are falling. Which ones reach my eyes is my call."**

> **Why the verb changed (v3).** v2 said "which ones are worth keeping is my call". The verb **keep** belongs to system 8 (equipment) and system 13 (dismantle) / 19 (bag) — a loot-and-filter system that promises "keep" promises a judgement it explicitly refuses (R6: no comparison). "Which ones reach my eyes" is exactly this system's act: the filter decides what the player *sees*, nothing more.

**Player moment**: the player is in band 2. Of the **97.5 rare+ items this traversal will pass** (out of 187.5 dropped), **60 enter the bag** (the other 37.5 overflow the full bag, see E2). They scan quickly — a rare weapon shaped `{SPD 16, POW 8}` sits beside an epic whose shape is all wrong; they take the rare because its shape is right. SPD is the axis that beats Boss 10's heal (`atkPeriodMs = clamp(ceil(10000/SPD),200,2000)`; Boss 10 heals 120/s, net output must be > 0) — **they saw "Boss 10 heals 120/s, net output must be > 0" on system 17's diagnosis screen**. They note it and swap it in (equipping is system 8's; this system's job is only to put it **in front of their eyes**).

> **v4 fix (2026-12-09): three numbers were unreachable.** (a) v3 said "about 97 items in the bag" — but the bag caps at 60; only 60 of 97 enter, the rest overflow (E2), now "60 enter the bag". (b) v3 said "about 22 are worth a look" — underived, and it violates the AC preamble's ban on sample-less statistics; deleted. (c) v3 said "net output must be > 120/s" — wrong: system 15's heal-leg threshold is **0** ("net output > 0", `boss-build-check.md:183`); 120 is Boss 10's `healPerSec` (boss-build-check.md:341/368). It mistook a boss stat for a player requirement, and system 17 never prints such a line. The example is also changed from `{POW 16, SPD 8}` to `{SPD 16, POW 8}` — DPS scales on SPD, so volatility-first is the answer to a heal race; POW-first is anti-synergistic with a sustain wall.

> **The Boss 5 moment is why band 0 keeps commons.** System 3 line 477: a common k=1 all-HP item is the **largest** survival shape against extreme armour (408 > legendary's best 378). If band 0's preset were rare+ (v2's single global filter), that answer would be filtered out. So the three presets exist precisely so the deep bands can be strict while band 0 stays open.

**Why the anchor is "seeing" rather than "getting"**: the pleasure of drops comes from **getting**, but this game's pleasure comes from **discriminating**. If the emphasis sat on "a hit!", the game would be a slot machine in a build-crafting shell — and slot machines are incompatible with judgement: once a player starts chasing "the next one", they stop evaluating "this one".

> The `creative-director` lens pointed out: sheer drop volume is itself the physical basis of a slot machine. **Quantity does not produce judgement; only looking at quantity produces fatigue.** So this system's anchor must be **scarcity after filtering** — the player should see "the ones worth seeing", not "all of them". 187.5 items/traversal is closer to that than the old 2,110, but still far more than one session can read; the filter remains mandatory.

**The trade-off among three anchors**:

| Anchor | Kept? | Reason |
|---|---|---|
| "I hit the jackpot" | ❌ | Slot-machine fantasy, incompatible with judgement — the dangerous framing the lens named |
| "Which ones reach my eyes is my call" | ✅ **primary** | The per-band presets are judgement made in advance; discriminating is judgement in the moment |
| "I equip it and the hit count changes" | ✅ secondary | But that belongs to systems 8 / 25 to present, not to this system |

**What the fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| Drop volume must be **reducible by the player to something viewable** | R5: three per-band filter presets are mandatory, not a convenience |
| The filter must **read only the single item itself** | R6: comparison forbidden, otherwise it is auto-equipping |
| The filter must be **changeable at any time** | R7: the player's criteria will change (per band, independently) |
| Items that fail the filter **must not vanish** | R8: their count is returned to the caller and converted to essence (system 13); otherwise the player feels "I might have missed something" — exactly slot-machine psychology |

**What this fantasy does not promise**:

> It does **not** promise "you will always drop something better". Pillar 6 is explicit: farming the same floor when stuck yields zero marginal strength. This system guarantees **you see what this floor can give**, not that what it gives will get you past. **If you cannot beat Boss 5, the answer is not *a stronger* band-0 drop** — band 0 emits common/rare only (R3), nothing stronger. But "not stronger" is not "useless": Boss 5's survival wall is beaten by a k=1 all-HP **common** (system 3 line 477), which is exactly why band 0's filter preset keeps commons (R5). That is the point of `lootBand` and `levelCap` capping together: band 0 cannot make you stronger, only more *correct* against a specific wall.

## Detailed Design

### Core Rules

**R1 — Drops are triggered by the combat-resolution event, once per battle; defeat drops too.**

```
onCombatResult(seed, outcome, floor, lootBand, cursor, filter)
    -> { drops[], filteredOut, cursor }
```

- `outcome ∈ {win, retreat}`: run the full drop flow (R2–R8).
- `outcome ∈ {timeout, permastunned}`: **no drops**, `cursor` unchanged, `filteredOut = 0`.

> **`seed` and `filter` are explicit parameters (fixed v3).** v2's signature omitted both while the formula text declared `seed` "must be an explicit parameter … otherwise this system is not a pure function" — a self-contradiction. `filter` is the **active preset** for the current band (`filterPresets[lootBand]`, R5); the caller selects it, this system never switches bands itself. Return key is `cursor` (v2 mixed `cursor'` and `cursor`).

> **Why defeat drops too (changed 2026-12-08).** Concept line 161 locks "does defeat give XP/drops → **yes**, at the floor's normal-enemy rate", on the grounds that otherwise a stuck player cannot even "practise a little", and Pillar 1 says "never die, only retreat". The old R1 dropped only on `win` and wrongly claimed agreement with system 7 — system 7 grants XP on `win` **and** `retreat`; `timeout` and `permastunned` get nothing. This system now mirrors system 7's criterion word for word: **`retreat` means "fought but did not clear", so it produces; `timeout`/`permastunned` mean "did not fight", so it does not.**

> **`retreat` output is not a Pillar 6 hole.** Pillar 6's cap is enforced by `lootBand` and `levelCap`, not by withholding on defeat. Making failure productive while strength still has a ceiling is how Pillars 1 and 6 both hold.

**R2 — One event ordinal per item, with three fixed samples.**

```
{ eventId: e, nextCursor } = allocEvent(cursor)   # returns an OBJECT, not an integer
rarity    = RARITY[weightedPick(hash32(seed, RNG_DOMAIN.LOOT, e, 0), W[lootBand])]
slot      = SLOT[hash32(seed, RNG_DOMAIN.LOOT, e, 1) mod 3]
affixSeed = hash32(seed, RNG_DOMAIN.LOOT, e, 2)
```

**The order is a contract.** Changing it changes the drop sequence of every existing save and breaks C-3's bit-exactness. System 2's `nextUint32(ctx) = hash32(ctx.seed, ctx.domain, ctx.subject, ctx.index)` is **pure and never advances `cursor`**; only `allocEvent` advances it.

> **Sample with four-arg `hash32(seed, domain, subject, index)`, not `nextUint32(seed, LOOT, e, i)` (fixed 2026-12-09).** `nextUint32`'s system-2 signature takes **a single `ctx` object** (`counter-rng.md:259`), while v3 wrote four positional args everywhere — not callable against system 2 (`ctx = seed` is a number, `ctx.seed = undefined`). System 2's own consumer row (`counter-rng.md:190`) writes a third form `nextUint32(hash32(...))`. **Three documents, three signatures.** v4 unifies on calling `hash32(seed, RNG_DOMAIN.LOOT, eventId, index)` directly, identical to system 2 F1's definition. (`counter-rng.md:190` must be changed to the same 4-arg call too — recorded as X14.)

> **`allocEvent` returns `{eventId, nextCursor}`, not an integer (fixed v3).** v2 wrote `e = allocEvent(cursor)` with the comment "cursor + 1" and then used `e` as an integer in `e + i` and `nextUint32(..., e, 3)`. System 2's F5 returns the object `{eventId: cursor, nextCursor: cursor+1}`; implemented as v2 wrote it, `e + i` is `NaN`. v3 destructures `eventId`.

> **The old version's `r1.advance()` does not exist.** System 2 has no `advance()`. The correct contract is "one `allocEvent` per logical event → obtain a `subject`; extra samples within one event use a caller-chosen `index`". System 2 line 190 already states this verbatim for this system: `allocEvent` + `nextUint32(hash32(seed, LOOT, itemId, i))`.

> **Ordinals consumed per drop: 1 or 2, each from its own `allocEvent` (fixed v3).** See F3 — the second-item check reads `index = 3` of the **first** item's event; when it is true, a **second `allocEvent`** supplies the second item's ordinal and the returned `nextCursor` advances the cursor. So advancement happens **only** through `allocEvent`; the exhaustion boundary is rejected by name as `rng-cursor-exhausted`, never bypassed by a caller's `cursor + n` (which v2 did).

**R3 — `lootBand` selects the rarity weight table; it does not select affix content.**

```
RARITY = ['common','rare','epic','legendary']
RARITY_WEIGHTS[lootBand]            # every entry ≥ 1, length = tiers available in that band

band 0: [800000, 200000]                    common 80% · rare 20% · epic 0 · legendary 0
band 1: [500000, 380000, 110000, 10000]     common 50% · rare 38% · epic 11% · legendary 1.0%
band 2: [250000, 420000, 280000, 50000]     common 25% · rare 42% · epic 28% · legendary 5.0%
```

**Every table sums to 1,000,000**, so probabilities read directly off the weights.

> **band 0 emits common/rare only (decided 2026-12-08).** The old version gave band 0 a 68/1,000,068 legendary weight while admitting its shape was identical to band 2 (`k_max = 4`, PEN 90%) — so the Pillar 6 second cap this system claims **capped frequency, not shape**: the mechanism existed in the document but not in the data. System 3's OQ8 already records that `B = 24`, `k_max` and `PEN_MAX_POINTS` **do not vary by band**, leaving "camp on a high band and draw deep-floor-shaped gear" unowned. Narrowing band 0 is shape-level capping, stronger than any weight.

> **Zero weights no longer occur.** The old boundary table said "a single tier weight of 0 → that tier never appears (legal)", while system 2's `weightedPick` requires every entry ≥ 1 and throws `weights-invalid` for `[0,…]`. Both cannot hold. Now **turning a tier off = shortening the table** (band 0's length is 2), and system 2's validation needs no change at all.

> **Whether band 1 emits epic is still open (OQ6).** System 3's OQ1 asks "does band 1 emit epic? recommending common/rare only"; system 4 line 162 cites it as "band 0 emits common/rare only". Both agree on band 0; they **disagree on band 1**. This version keeps band 1's 11% epic (because band 1's armor range 8–16 straddles the PEN crossover at 12.5, so PEN gains or loses within band 1 — precisely the "situational, not free multiplier" system 3 asked for), and records it as OQ6 rather than answering for system 3.

**R3b — Regular drops stop while stalled; only the boss chest can change the answer (C-13/D-2, 2026-12-25).**

```
onCombatResult(seed, outcome, floor, lootBand, cursor, filter):
    if not canWalk(progression):        # system 16: false after 5 consecutive losses
        return { drops: [], filteredOut: 0, cursor }   # no draw, no cursor advance
    ... normal drops ...
```

**While the party is stalled at a wall, regular drops emit nothing at all.** Not a lower probability — **zero**.

| State | Regular drops | Boss chest | Meaning |
|---|---|---|---|
| Still walking (`canWalk = true`) | normal | on reaching a boss floor | judgement material comes from progress |
| Stalled at the wall (`canWalk = false`, 5 losses) | **zero** | available on every submission (`maySubmit` unrestricted) | the only new shapes come from your judgement |
| Cleared (`cleared = true`) | zero | — | content over |

> **This is where Pillar 6's "you cannot grind your way to the answer" actually lands (C-13).** Every prior cap — `level_cap` on XP, `lootBand` on the **distribution** of obtainable shapes, `CHEST_CAP` on chests — capped **rate, not cumulative probability**. The wall wants a **specific shape** (the design's own witness is Boss 5's k=1 all-HP common), every draw is i.i.d., so `P(getting the answer)` is strictly monotone in the **number of draws**. A three-day absence draws about three times as often with the same distribution, so **returning later is strictly better until that shape drops**. No frequency cap can fix this, because a frequency cap only changes "how many per second", not the bound on "draws until it drops".
>
> **"Zero" is the only value that fixes it.** Once stalled the player draws nothing at all, so the extra draws "one more day of idling" buys are **exactly 0**. That turns Pillar 6 from "waiting longer yields less" into "waiting longer **yields zero in the dimension that decides the wall**" — the latter is what the concept asks for.
>
> **The cost, and why it is justified.** While stalled there is no regular loot, only XP (13's overflow channel also stops, because overflow is drop-triggered). This is **intentional**: Pillar 1 says failure costs only time and loot, and what is paid here is "no more free loot". The player still has two routes — free respec to change the build, and the new shapes the boss chest gives — and both require judgement.

> **Why `canWalk` rather than counting "how many draws this band has had".** A counter needs a new save field, and "N draws" is an invented number; `canWalk` is a criterion system 16 already has (5 consecutive losses), and it **is itself the signal that "this answer is wrong"**. Gating on an existing signal is far less likely to collide with system 16's loss-streak semantics than introducing a new counter.

**R4 — One relative multiplier per band scales drop frequency.**

```
dropMultiplier = LOOT_BY_BAND[lootBand].dropMultiplier   # {1.0, 1.25, 1.5}
```

Each victory drops 1 or 2 items (F3). **This is the data outlet for "deeper floors drop more"**, not a code branch.

> **The multiplier lives in `LOOT_BY_BAND`, owned by this system.** The concept put `lootTable` on `FloorDefinition`, but system 4's `FloorDefinition` is 12 fields and its AC45 asserts exactly those 12 with no extras. **Three rows** (one per band), not fifteen. Values outside `{1.0, 1.25, 1.5}` are a load-time rejection.

> **Why not an integer multiplier.** An integer multiplier (2, 3) pushes the daily total to 720 or 1,080, filling the bag in 120 / 80 minutes and leaving **94%+ of drops never seen** (E5). A relative multiplier makes "deeper floors drop more" mean 1.25×/1.5×, not double.

**R5 — Three-layer filter stored as a bitmask; three per-band presets, all set by the player and persisted.**

```
FilterPreset = {
  minRarity: 0 | 1 | 2 | 3,   # RARITY_RANK as an integer; compare integers, never strings
  slots: int,                 # bitmask {weapon:1, armor:2, charm:4}; 0 = unrestricted
  attrs: int,                 # bitmask {POW:1, SPD:2, RES:4, VIT:8, HP:16, PEN:32}; 0 = unrestricted
  minAttr: int,               # single attribute bit (0 = off); with minValue expresses "attr >= N"
  minValue: int               # point floor for that attribute (0 = off); active only when minAttr != 0
}
filterPresets: FilterPreset[3]   # one per lootBand; index = lootBand
filter = filterPresets[lootBand] # the active preset, passed into onCombatResult
```

An item **passes** the active filter if and only if all four conditions hold:

1. `RARITY_RANK[item.rarity] >= filter.minRarity`
2. `filter.slots == 0`, or `filter.slots & SLOT_BIT[slot(item.baseId)] != 0`
3. `filter.attrs == 0`, or `attrMask(item) & filter.attrs != 0`
4. `filter.minAttr == 0`, or `d[attr(filter.minAttr)] >= filter.minValue` (`d` is `deriveAffixes`' result; a missing key → **fails**)

> **Condition 4 is OQ4's answer (2026-12-09 ruling).** v3's attrs layer could only express "has this attribute", not "POW >= 10" — and that is the only filter that encodes a **shape hypothesis**, the very tool the fantasy "which reach my eyes is my call" needs. `minAttr` + `minValue` let the player say "keep only high-SPD", anchoring the judgement on shape rather than rarity (system 3 line 68 calls "which rarity is better" arithmetic the anti-fantasy). Cost: one int pair, two extra `bag`-migration fields, one more numeric input in system 25's UI.

**An empty mask = no restriction.** This is the safe direction: a player who just cleared the filter should pick things up, not silently get nothing.

> **Three presets, not one global filter (fixed v3).** With one global filter, every band change forced the player to re-derive a threshold: strict in band 2, then back in band 0 the rare+ setting hides the k=1 all-HP common that is Boss 5's answer. Three presets let band 0 keep commons while band 1/2 are strict, and the active one switches automatically with `lootBand`.

> **Why integers rather than `Set` (changed 2026-12-08).** The old version used `Set<'weapon'|'armor'|'charm'>`. The save envelope's round-trip guard is `JSON.parse(JSON.stringify(slices))` compared to `slices` with `toStrictEqual`, and `JSON.stringify` serialises a `Set` as `{}`. `findNonPlainBuiltin` in `src/game/save/roundtrip.ts:82` catches non-plain prototypes and returns the path, so `checkRoundTrip` returns `{ok:false}` — **no save containing the filter could be written**. A bitmask is an integer; it survives JSON round-trip bit-for-bit and `toStrictEqual` is stable.

> **The `bag` slice must be a plain object, not an array-with-property (v3).** The round-trip guard also rejects an array carrying a `capacity` property (`tests/unit/state-envelope/codec.test.ts:475` asserts `{ok:false}` for exactly that shape). So the `bag` slice is `{ items: Item[], capacity: 60, filterPresets: [FP,FP,FP] }`. See X6.

> **Defaults per band (2026-12-09 ruling, supersedes v3's "all pass").** band 0 `make()` default is `{minRarity: 0, slots: 0, attrs: 0, minAttr: 0, minValue: 0}` (pass everything) — concept line 101 needs the first white item to enter the bag, and Boss 5's answer is a common. **Bands 1/2 default to `minRarity: 1` (rare+)**, other fields 0. Reason: v3's "all bands pass everything" contradicted the Overview's "default rare+", and made the advertised player moment (a rare+ experience) not the actual default — under all-pass the bag fills in 3.2 h, not 6.2 h, and the player drowns in 187.5 items first. Bands 1/2 defaulting to rare+ makes "advertised experience = default experience" while band 0 stays open so Boss 5's common is never hidden. The player can widen rare+ at will (R7).

**R6 — The filter reads only the single item; any comparison is forbidden.**

**Allowed rules** (all depend only on this item's own fields):

| Rule | Depends on |
|---|---|
| Rarity threshold | `item.rarity` via `RARITY_RANK` |
| Slot | `slot(item.baseId)` (system 3's `slot()`, by `baseId` prefix) |
| Attribute membership | the key set of `deriveAffixes(baseId, rarity, ilvl, affixSeed, spec)` |
| Attribute value threshold (e.g. "POW ≥ 10") | the same (`minAttr` + `minValue`, OQ4 — **resolved 2026-12-09**) |

**Forbidden rules** (need another object):

| Rule | Why forbidden |
|---|---|
| "Only pick up better-than-equipped" | Needs comparison with `equipped` → **that is auto-equipping** (concept line 221 anti-pillar) |
| "Only pick up what improves TTK" | Needs to run combat resolution → auto-judgement |
| "Only pick up what differs from equipped" | Needs comparison → same |

> **This boundary is the entire reason "the most flexible filter" can exist.** The filter may look at the **input** (what this item is), not the **output** (what it makes my build into). The former is a criterion the player states in advance; the latter is the system judging on the player's behalf.

**R7 — The filter can be changed at any time, and changes do not apply retroactively.**

Changing `filter` does **not** restore already-dismantled items and does **not** reprocess items already in the bag; it affects **only** future drops.

> **Non-retroactivity is necessary.** If changing the filter could "re-judge" the bag, a player could set a wide filter to accept everything, then set a narrow filter and have the system screen for them — which is auto-filtering, bypassing R6's boundary.

**R8 — Items that fail the filter do not vanish; their count is returned to the caller.**

```
return { drops, filteredOut, cursor }        # result only; writes no field
```

`filteredOut` counts only items **rejected by the filter rules**. The caller (systems 18/19) hands it to system 13's conversion outlet, which prices it at its own rate (concept: 0.005/item).

> **Why a return value rather than a field (changed 2026-12-08).** The old `filteredOutCount += 1` had three problems: (a) it made this system a stateful writer, contradicting the same section's "this system owns no save fields"; (b) the envelope had no slice to host it (the `essence` slice registers only `value, accumulator`) and system 13 never mentions it — the promised outlet did not exist; (c) it double-counted with system 19's bag-full overflow. A return value keeps this system stateless, needs no new slice, and makes the count happen exactly once.

> **Items that pass but do not fit are NOT counted in `filteredOut` (changed 2026-12-08).** Those items **passed** the filter; they just do not fit. They belong to system 19's overflow queue. Each outlet counts its own, so nothing is counted twice.

### States and Transitions

| From | Event | To |
|---|---|---|
| Combat resolution (`win`/`retreat`) | `onCombatResult(seed, …, filter)` | F3 decides 1 or 2 items → run `passesFilter` per item → passing ones enter `drops`, failing ones accumulate into `filteredOut` |
| Combat resolution (`timeout`/`permastunned`) | `onCombatResult` | no drops, `cursor` unchanged |
| Any | change preset `filterPresets[b]` | that preset changes, bag unchanged (R7); other bands' presets unaffected |
| Any | enter a new band | the active `filter` switches to `filterPresets[new band]`; no retroactive reprocessing |
| Any | bag full (system 19) | passing items do not fit → **system 19's overflow queue**, not this system's `filteredOut` |

**This system owns no save fields.** `filterPresets` lives in system 19's `bag` slice (slice `version: 3`); beyond that this system has no persistent data. **This system is stateless** — which makes it naturally replayable.

```
bag slice: version 2 → 3
  migrate[2] = (raw) => ({ ...raw,
    filterPresets: [
      { minRarity: 0, slots: 0, attrs: 0, minAttr: 0, minValue: 0 },   # band 0: keep commons (Boss 5's answer)
      { minRarity: 1, slots: 0, attrs: 0, minAttr: 0, minValue: 0 },   # band 1: rare+
      { minRarity: 1, slots: 0, attrs: 0, minAttr: 0, minValue: 0 }    # band 2: rare+
    ] })
```

> **Migration defaults follow the 2026-12-09 band 1/2 = rare+ ruling.** Old saves migrate to band 0 keeping commons, bands 1/2 getting rare+ (matching R5's new defaults). It is part of the same `bag` v2→v3 migration, no extra version.

> **The `bag` slice must be a plain object, not an array-with-property (v3).** The round-trip guard rejects an array carrying a `capacity` property (`src/game/save/roundtrip.ts`; `tests/unit/state-envelope/codec.test.ts:475` asserts `{ok:false}` for that shape). The `bag` slice is therefore `{ items: Item[], capacity: 60, filterPresets: [...] }`. See X6.

> **The slice version must increment (new 2026-12-08).** The envelope registers the `bag` slice at `version: 2` (`state-envelope-and-migrations.md` lines 65 / 93). Adding `filterPresets` is a **slice-level** change: per C-2 it bumps the slice version, not `schemaVersion`, and not `SLICE_KEYS`. Old saves migrate to three "pass everything" presets, matching R5. That registration is owed to the envelope's owner — see X6.

### Interactions with Other Systems

**Upstream (3, all have GDDs)**:

| System | Provides | How this system uses it |
|---|---|---|
| **2** counter-rng | `allocEvent` (returns `{eventId, nextCursor}`), `nextUint32(ctx)`, `weightedPick(h, w)` | R2's samples; F3's threshold |
| **3** item-and-affix-model | `makeItem`, `deriveAffixes`, `slot(baseId)`, `RARITY_RANK`, `BASE_TABLE` | F2 generation; R5/R6 filter decision |
| **4** floor-and-boss-definitions | `lootBand` | R3 weight table; F2's `ilvl` uses the global `floor`, **not** system 4's band-local `floorIndex` |
| **16** run-progression-stall-and-band-gate | `canWalk(progression)` | R3b's stall gate (C-13): regular drops are zero while `canWalk === false` |
| **15** boss-build-check (soft) | the boss wall's construction (`resolveBoss` thresholds) | Not called directly; the Player Fantasy's "what shape Boss 10 needs" comes from 15/17 |
| **17** failure-diagnosis (soft) | presentation of numbers like "net output > 0" (`boss-build-check.md:183`) | The Player Fantasy depends on it to present thresholds |

**Downstream (4)**:

| System | What it reads |
|---|---|
| **11** chest-system | Chest contents are produced by this system's `dropOne` (different trigger: chest vs resolution); chest output must also pass `passesFilter` |
| **13** essence-and-dismantle | the `filteredOut` count handed over by the caller → essence |
| **19** bag-cap | passing items enter `bag.items[]`; `filterPresets` (three) live in that slice (v3) |
| **18** offline-simulation | `onCombatResult(seed, …)` is replayable |

## Formulas

### F1 — Rarity roll

```
rollRarity(h, lootBand) -> rarity

  w = RARITY_WEIGHTS[lootBand]         # every entry ≥ 1, length 2 or 4
  return RARITY[weightedPick(h, w)]    # weightedPick returns an index
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `lootBand` | int | 0 / 1 / 2 | system 4 R10 | the current floor's band |
| `w` | int[k] | every entry ≥ 1, sum 1,000,000 | data file | that band's weight table |
| `h` | uint32 | 0 … 2³²−1 | system 2 `nextUint32` (index 0) | one sample |
| `rarity` | enum | 4 tiers | calculated | the rolled rarity |

**Output Range:** one of `RARITY`'s first k tiers, distributed by `w` normalised.
**Example:** band 0 weights `[800000, 200000]`: `h mod 1,000,000 < 800000` → common, else rare. band 2 `[250000, 420000, 280000, 50000]`: `< 250000` common, `< 670000` rare, `< 950000` epic, the rest legendary.

**Boundaries:**

| Input | Result |
|---|---|
| all weights 0 / negative / any entry 0 | **load-time rejection** (this system's own check, not `weightedPick`'s runtime throw) |
| table length 0 or > 4 | load-time rejection |
| **weights do not sum to 1,000,000** | **load-time rejection** (v3) — `weightedPick` uses `h mod W`; the "`h mod 1,000,000`" reading only holds when `W = 1,000,000` |
| band 0 | length 2; `epic`/`legendary` unreachable |

**Invariants:** every entry ≥ 1; weights sum to 1,000,000; the table is a prefix of `RARITY` (length 2 or 4); same `h` + same `w` → same result.

> **`weightedPick`'s signature is two-arg and returns an index.** The old version's `weightedPick(d, w, labels)` (three args) was wrong and has been deleted.

> **Modulo bias at W = 1,000,000.** System 2's "modulo bias accepted, no rejection sampling" ruling is written for spans ≤ 100. Here W = 1,000,000 and `2³² = 4294×1,000,000 + 967,296`, so remainders [0, 967,295] appear 4295 times and [967,296, 999,999] 4294 times — a relative bias of ~2.3×10⁻⁴, an absolute deviation of ~0.0007 percentage points (band 2 legendary 4.99928% instead of 5.0%). Acceptable, but system 2's argument does not cover this magnitude. Recorded as a cross-system note; not blocking.

### F2 — Drop one

```
dropOne(seed, eventId, lootBand, floor) -> Item

  rarity    = rollRarity(hash32(seed, RNG_DOMAIN.LOOT, eventId, 0), lootBand)
  slot      = SLOT[hash32(seed, RNG_DOMAIN.LOOT, eventId, 1) mod 3]     # ['weapon','armor','charm']
  affixSeed = hash32(seed, RNG_DOMAIN.LOOT, eventId, 2)

  basePool = BASE_TABLE[lootBand][slot]                  # system 3's data
  baseId   = basePool[affixSeed mod basePool.length]
  return makeItem(baseId, rarity, floor, affixSeed)  # spec omitted = derive from seed
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `seed` | uint32 | 0 … 2³²−1 | save `meta` | root of all drop samples (see "Where `seed` comes from") |
| `eventId` | uint32 | 0 … 2³²−1 | system 2 `allocEvent` | this item's event ordinal, also the sample `subject` |
| `lootBand` | int | 0 / 1 / 2 | system 4 | selects weights and base pool |
| `floor` | int | 1 … 15 | caller (global floor number) | written into `ilvl`; the global floor, **NOT** system 4's band-local `floorIndex` |
| `basePool` | `baseId[]` | non-empty per band per slot | system 3 | that band/slot's base list |
| `affixSeed` | uint32 | 0 … 2³²−1 | calculated | the domain system 3 R9 requires |
| `Item` | — | — | `makeItem` | `{baseId, rarity, ilvl, affixSeed, spec?}` |

**Output Range:** one legal `Item` (no `spec`).
**Example:** band 0, `floor 3`, `affixSeed = 123456789`, `slot = 'weapon'`, `BASE_TABLE[0].weapon.length = 6` → `baseId = basePool[123456789 mod 6] = basePool[3]`.

**Boundaries:**

| Input | Result |
|---|---|
| `basePool` empty | **load-time rejection** (no base to emit for that band/slot) |
| `slotIdx` 0 / 1 / 2 | `weapon` / `armor` / `charm` |
| `affixSeed = 0` | legal, `baseId = basePool[0]` |
| `affixSeed = 0xFFFFFFFF` | legal (system 3 R9 explicitly requires accepting it) |

**Invariants:**

```
dropOne reads index 0/1/2 only; it never reads index 3
dropOne advances no cursor (advancement happens only in the caller's allocEvent)
affixSeed ∈ [0, 2³²−1]
item.ilvl === floor         # floor is the global floor number 1–15, not system 4's band-local floorIndex
same (seed, eventId, lootBand, floor) → same item, bit for bit
```

> **The parameter is `floor`, not `floorIndex` (N-10).** The rename removes the name collision with system 4's band-local `floorIndex` (0–4 within a band); this system's `floor` is the global floor number 1–15.

> **Where `seed` comes from.** The old `onCombatResult`/`dropOne` had no `seed` parameter and the variable table did not list one — without it the drop cannot be determined and cannot be replayed. `seed` is a **uint32 in the save `meta`** (system 2's seed, persisted by system 1). It must be an explicit parameter, not a module-level global, or this system is not a pure function.

> **Why `affixSeed mod basePool.length` rather than a fourth sample.** Adding a fourth sample would change R2's contract, the basis of save compatibility. `affixSeed` is already a uniform uint32, and the modulo bias is the same order as system 2's accepted `rangeDraw` bias (base pools are single-digit in size, relative bias ≈ 10⁻⁹).

> **The cost is that `baseId` and `affixSeed` are correlated**: the same seed always maps to the same base. This is not a problem — the player sees an item, not a seed. And system 3's `deriveAffixes` already takes `baseId` as one input, so the correlation does not reduce shape variety.

> **`BASE_TABLE` does not exist yet (D3).** System 3 defines only `SLOT_POOL` (attribute pools); its `deriveAffixes` returns `null` for an unknown `baseId`, and the `TABLE` it checks against is never defined. System 3 must add `BASE_TABLE: band × slot → baseId[]` (**ids only, no stats** — all stats come from affixes). Recorded as X11.

### F3 — How many drop per resolution

```
# Named helper: extracts the count decision from F3's inline expression so AC16/17/19 can test it directly (2026-12-09)
dropCount(thr: 0..999, mult: {1.0,1.25,1.5}) -> 1 | 2
    return 1 + (thr < (mult − 1.0) × 1000 ? 1 : 0)

onCombatResult(seed, outcome, floor, lootBand, cursor, filter)

  if outcome ∉ {win, retreat}:  return { drops: [], filteredOut: 0, cursor }
  mult = LOOT_BY_BAND[lootBand].dropMultiplier          # {1.0, 1.25, 1.5}
  { eventId: e0, nextCursor: c1 } = allocEvent(cursor)  # returns an OBJECT
  thr  = hash32(seed, RNG_DOMAIN.LOOT, e0, 3) mod 1000
  n    = dropCount(thr, mult)                            # 1 or 2

  drops = []; filteredOut = 0; c = c1                   # c is the next free cursor
  for i in 0..n−1:
      if i > 0: { eventId: e, nextCursor: c } = allocEvent(c)   # second item allocates again
      else:     e = e0
      x = dropOne(seed, e, lootBand, floor)
      if passesFilter(x, filter): drops.push(x) else filteredOut += 1

  return { drops, filteredOut, cursor: c }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `seed` | uint32 | 0 … 2³²−1 | save `meta` | sampling root; **explicit parameter** (v2 omitted it) |
| `filter` | FilterPreset | see R5 | `bag` slice's `filterPresets[lootBand]` | the current band's preset |
| `dropMultiplier` | rational | **1.0 / 1.25 / 1.5** | data file (this system's `LOOT_BY_BAND`) | that band's relative drop rate |
| `n` | int | 1 or 2 | calculated | items this resolution (before filtering) |
| `e0` | uint32 | 0 … 0xFFFFFFFE | `allocEvent().eventId` | this battle's first event ordinal |
| `c` | uint32 | 0 … 0xFFFFFFFF | `allocEvent().nextCursor` | advanced cursor |

**Output Range:** `drops` 0–2 items (after filtering), `filteredOut` 0–2, `cursor` advanced by 1 or 2. **Generated count has expected value = `dropMultiplier`; bagged count ≤ generated count.**
**Example:** `mult = 1.25` → 2 items generated when `thr < 250`, else 1 (generated EV 1.25). `mult = 1.0` → threshold 0, always 1.

**Boundaries:**

| Input | Result |
|---|---|
| `1.0` | always 1 item (`thr < 0` is never true) |
| `1.25`, `thr = 249` | **2 generated** |
| `1.25`, `thr = 250` | **1 generated** |
| `1.5`, `thr = 499` | **2 generated** |
| `1.5`, `thr = 500` | **1 generated** |
| `mult ∉ {1.0,1.25,1.5}` | **load-time rejection** (exact set, not a range — `1.1` makes `(1.1−1.0)×1000` equal `100.00000000000009`) |
| second item exists | its ordinal comes from a **second** `allocEvent`; the cursor advances by its returned `nextCursor` |
| `cursor = 0xFFFFFFFE`, 2 items needed | the second `allocEvent` throws `rng-cursor-exhausted` — a named rejection from system 2, not a silent overflow from `cursor + n` |

> **Three contract fixes in v3 (vs v2).** (a) `allocEvent` returns an object; destructure `eventId` instead of treating the object as an integer; (b) the second item **really calls `allocEvent` again**, advancing the cursor via its `nextCursor`, not by a hand-written `cursor + n` — so exhaustion raises system 2's named error instead of producing `0x100000000`; (c) the **filter loop v2 omitted entirely** is added: v2's F3 generated but never filtered, and `filteredOut` was never assigned on the win path (it returned `undefined`), contradicting R1/States' claim of per-item filtering.

> **Only this one `dropCount` formula (changed 2026-12-08).** The old version gave two mutually exclusive forms: deterministic (`>= 1.25` always drops 2 → EV 2.0) and probabilistic (→ EV 1.25). Its AC16/AC17 certified only the probabilistic one; the deterministic one had to be deleted. It no longer exists.

> **`index = 3` is read by the caller; `dropOne` never reads it.** So `dropOne`, reused by system 11 (one ordinal per chest item), needs no notion of a count threshold at all.

> **`dropMultiplier`'s legal values are the exact set `{1.0, 1.25, 1.5}`, not a range.** v2 wrote `[1.0, 1.5]` and rejected only `< 1.0 / > 1.5`; a config of `1.1` would pass, and `(1.1 − 1.0) × 1000` is `100.00000000000009` in binary, so `thr < 100` reads as `thr ≤ 100`, P(2 items) = 101/1000 = 10.1%, EV 1.101. The three pinned values' subtractions are exact (0.25, 0.5), so only these three are allowed.

### F4 — Filter decision

```
passesFilter(item, filter) -> bool

  r = RARITY_RANK[item.rarity]
  if r == undefined:                                             return false   # illegal rarity → fail-closed (not fail-open)
  if r < filter.minRarity:                                       return false
  if filter.slots != 0:
      s = SLOT_BIT[slot(item.baseId)]                            # slot() may throw on a bad baseId
      if s == undefined or (filter.slots & s) == 0:              return false
  if filter.attrs != 0 or filter.minAttr != 0:
      try:
          d = deriveAffixes(item.baseId, item.rarity, item.ilvl, item.affixSeed, item.spec)
      catch anything:                                            return false   # illegal spec/seed/slot → fail, don't throw
      if d == null:                                              return false   # unknown baseId
      if filter.attrs != 0:
          mask = OR_{k ∈ keys(d)} ATTR_BIT[k]
          if (mask & filter.attrs) == 0:                         return false
      if filter.minAttr != 0:                                    # OQ4: attr >= N
          attr = ATTR_NAME[filter.minAttr]                       # bit → name (single bit)
          if attr == undefined or attr ∉ keys(d):                return false
          if d[attr] < filter.minValue:                          return false
  return true
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `filter.minRarity` | int | 0–3 | `bag` slice | rarity floor (a `RARITY_RANK` integer) |
| `filter.slots` | int | 0–7 | `bag` slice | slot bitmask |
| `filter.attrs` | int | 0–63 | `bag` slice | attribute bitmask, at least one |
| `filter.minAttr` | int | 0 or a single attribute bit | `bag` slice | attribute for the numeric threshold (0 = off) |
| `filter.minValue` | int | 0–24 | `bag` slice | point floor (active only when `minAttr != 0`) |
| `SLOT_BIT` | map | weapon 1 / armor 2 / charm 4 | constant | slot bits |
| `ATTR_BIT` | map | POW 1 / SPD 2 / RES 4 / VIT 8 / HP 16 / PEN 32 | constant | attribute bits |
| `ATTR_NAME` | map | 1→POW / 2→SPD / 4→RES / 8→VIT / 16→HP / 32→PEN | constant | single attribute bit → name (for `minAttr`) |
| `d` | map | 1–4 keys, `null`, or throws `RangeError` | `deriveAffixes` | this item's rolled attribute → points |
| `item.spec` | `{alloc, kBoost?}`, `null`/`undefined` | system 3 R1 | `makeItem` | optional fifth field; `null` = derive from seed |

**Output Range:** `true` / `false`.
**Example:** `filter = {minRarity: 1, slots: 1, attrs: 3, minAttr: 0, minValue: 0}` (rare+, weapons only, POW or SPD); a `rare` weapon rolling `{POW:14, SPD:10}` → **passes**. A `rare` charm rolling `{HP:20}` → **fails** (slot bit mismatch). `filter = {minRarity: 0, slots: 0, attrs: 0, minAttr: 2, minValue: 12}` (SPD >= 12) → a weapon rolling `{SPD:16, POW:8}` **passes**, one rolling `{SPD:8}` **fails**.

> **`catch anything` and the `r == undefined` guard (2026-12-09).** v3's `RARITY_RANK[invalid] < minRarity` evaluates `undefined < n` = `false`, i.e. **fail-open** — an item with an illegal rarity would pass the rarity layer. And if `slot()` throws on a bad `baseId`, v3 only wrapped `deriveAffixes` in `try` (and only when `attrs != 0`); `slot()` sat outside it, so a throw would violate "passesFilter never throws". v4 wraps `slot()` too, widens `catch` to anything, and makes an illegal rarity explicitly `false` (fail-closed). System 13's `spec` water sink also writes items, so these guards are not only against corrupt saves.

**Boundaries:**

| Input | Result |
|---|---|
| `filter` fully empty (`0/0/0`) | **everything passes** |
| `minRarity = 2` (epic), `common` item | fails |
| `minRarity = 2`, `rare` item | **fails** (`RARITY_RANK['rare'] = 1 < 2`) |
| `minRarity = 0`, `legendary` item | **passes** (positive control) |
| `slots = 1` (weapon), `armor` item | fails |
| `attrs = 3` (POW|SPD), item rolls `{RES:20}` | fails (empty mask intersection) |
| `attrs = 3`, item rolls `{POW:5}` | **passes** (non-empty intersection, not all) |
| `deriveAffixes` returns `null` (unknown `baseId`) | fails; does not throw |

**Invariants:**

```
passesFilter reads only the item's fields, slot() and deriveAffixes' result
passesFilter does not read equipped, does not read combat result, does not read clock
same (item, filter) → same result
the rarity comparison is an integer comparison, never a string comparison
```

> **`RARITY_RANK` is mandatory (fixed 2026-12-08).** The old version wrote `if item.rarity < filter.minRarity`. In JS `'epic' < 'rare'` is `true` (string comparison), so the default `minRarity = 'rare'` **silently dropped every epic and legendary**, while the old AC21 tested only rare-vs-common and passed green. System 3 line 366 already warns about this trap; this version uses its `RARITY_RANK`.

> **`deriveAffixes` has no `.attrs`.** It returns an attribute→points map directly. The old `d.attrs` was `undefined`, and `∩` would throw `TypeError` or silently yield an empty set — either way the tests "passed" meaninglessly. This version takes a mask over the key set.

> **`spec` must be passed through (added 2026-12-08).** System 3 added the optional fifth field `spec` on 2026-12-07 (written only by system 13's sink). The old version's four-argument call would filter an item with `spec` by its **pre-purchase shape**. This is the second entry, besides the rarity comparison, where the filter decision disagrees with the real shape.

> **`item.slot` is not a field.** `Item` is `{baseId, rarity, ilvl, affixSeed, spec?}`; the slot is derived by `slot(baseId)` (system 3 line 331). The old `item.slot ∈ filter.slots` was false for every item whenever the slot filter was non-empty — and old AC22 "passed" precisely because `undefined ∉ {...}`.

> **The `attrs` test is "intersection non-empty", not "contains all".** Ticking POW and SPD means "I care about either", not "I need both" — the latter is almost never true for a k=1 common item, which would make the filter look broken.

## Edge Cases

### E1 — Legendary in band 2 is a regular drop

**Expected output** (one traversal: 50 battles per band, multipliers 1.0/1.25/1.5 per R4): band 0 **0**, band 1 **0.625/traversal**, band 2 **3.75/traversal**. **By in-band walking time** (each band is 1/3 of the traversal, ~3.33 h): band 2 is about one every **3.33/3.75 ≈ 0.89 h**, band 1 every **3.33/0.625 ≈ 5.3 h**.

> **v3's "2.7 h / 16 h" was off by 3× (fixed 2026-12-09).** It divided the whole 10 h traversal by the per-band legendary count, smearing 10 h over a band that occupies only 1/3 of it. Correct is "the band's 3.33 h ÷ that band's legendary count". The wrong number propagates to system 3 via X1, so it is corrected here too.

> **v2's "6.0/day" was wrong twice.** It used multiplier 1.0 for band 2 (actually 1.5), and treated "farming one band all day" as 120 battles (one traversal has only 50 battles in that band; "all day" does not exist in the MVP — see X12). The traversal figure is `50 × 1.5 × 5% = 3.75`. "Per day" only becomes meaningful if re-runs are ever allowed.

**Conclusion**: **legendary is a commodity in band 2 and non-existent in band 0.** System 3's R4 calls legendary "the only path to deep penetration" — that wording reads as "rare", when the reality is "the only rarity that can roll deep penetration". band 0 has no legendary, so band 0's penetration teaching (system 4 line 160's "some targets really get nothing from PEN") is completed by rare's pool not containing PEN, not by legendary.

**X1 (owed to system 3)**: system 3's R4 wording "the only path to deep penetration" should read "the only rarity that can roll deep penetration", with the actual output appended (band 2 = **3.75/traversal**, about one every **0.89** in-band hour). **This is a wording fix; no number changes.**

> **The old E1 said band 2 = "105/day"** (2,110/day × 5%), then v2 said "6.0/day". Both are void.

### E2 — Filtering out ~48% of drops under the band 1/2 default rare+ is normal

**Bands 1/2 default `minRarity = 1` (rare+, 2026-12-09 ruling)**: of 187.5/traversal, about **97.5** pass (10 + 31.25 + 56.25); **90 are filtered out** (48.0%). If the player tightens to `epic+`: about **32.25** pass (7.5 + 24.75), **155.25 filtered** (82.8%). Band 0 defaults to all-pass (to keep Boss 5's common).

**This is not a bug.** The whole point of filtering is to turn "more than can be viewed" into "something viewable".

**But the cost must be recorded, and accurately.** The old version said "`filteredOutCount` is ≈2,000/day → 10 essence/day, so the filter threshold determines essence throughput". **That is false at steady state (bag full)**, because items that pass the filter also overflow when the bag is full.

**The table below counts only the "overflow + filtered" 0.005/item outlet, and only for a cold bag (starting empty). It excludes the manual-dismantle channel — see the warning that follows.**

```
one traversal, bag starting empty (60 slots), 0.005 channel only:
all pass (187.5 items): 60 bagged + 127.5 overflowed → essence = 127.5 × 0.005 = 0.6375/traversal
rare+  (187.5 generated → 97.5 pass: 60 bagged, 37.5 overflow, 90 filtered)
       37.5 overflow + 90 filtered = 127.5 × 0.005 = 0.6375/traversal
epic+  (187.5 generated → 32.25 pass, all fit (<60), 155.25 filtered)
       = 155.25 × 0.005 = 0.77625/traversal
```

> **v4 fix (2026-12-09): v3's 0.9375 was wrong.** v3 wrote "all pass … essence = 187.5 × 0.005 = 0.9375", but the header says "bag starting empty" — only **127.5** overflow, 60 are in the bag and cannot count toward the 0.005 channel. Counting the 60 items both as "bagged" and as "essence" is double-counting. Correct is `127.5 × 0.005 = 0.6375`. The cold-bag range is **0.6375–0.77625** (the max is epic+, because it passes only 32.25 and they all fit, leaving 155.25 on the 0.005 outlet), not v3's "0.64–0.94".

> **⚠ The 0.005 channel is not the main faucet — do not compute purchase counts from it (fixed 2026-12-09, handed to system 13).** This system reports only `filteredOut` counts and this 0.005/item overflow component. **The real essence faucet is system 13's manual dismantle**: items picked up and dismantled this session are worth **1.0/item** (`essence-and-dismantle.md:20/74/95/170/339`). If the 60 items that enter the bag are this-session items, dismantling them is worth **60 essence**, ~94× the 0.005 channel (0.64). Therefore: **"a 120-essence purchase needs ~128 traversals" and "the forge is unreachable in the MVP" are false in v3 and have been deleted.** The real cost of one purchase (including the manual channel) is ≈ **2 traversals**, and whether its combination with X12 (a single traversal ends the path) means "at most one forge per save" or "~2 traversals after re-runs" is **for systems 13 and 16/18 to rule on (X5, X12)** — this system does not answer it.

> **"Widen the filter → less essence" is direction-correct on the 0.005 channel, but reverses once the manual channel counts.** Cold-bag epic+ 0.77625 > rare+ 0.6375 (a narrower filter pushes more items to 0.005, yielding *more* essence there); but once "the 60 bagged items are 1.0/item manual-dismantle" counts, **a narrow filter halves the bag and essence drops sharply**. So v3's "at steady state the filter does not change essence, only what you see" is **deleted** — it fails on both channels. This system only guarantees: `filteredOut` is a count, bagging is system 19's, pricing is system 13's.

### E3 — Fully empty filter = pick up everything

**If the player clears the filter** (`minRarity/slots/attrs/minAttr` all 0): **everything passes the filter**.

**But "pick up everything" is not "get everything"**: the 60-slot bag fills in ~3.2 walking hours (187.5 items/traversal), and the other ~**127.5 items overflow** (0.005/item). This is **the player's own choice**, not an error.

**Handling**: do not warn, do not block. But system 25 should show "current band's filter: all". Reason matches system 8's E5 (downgrading gear): **the player's right to judge is not protected by the system**.

### E4 — The `affixSeed mod basePool.length` correlation

**The same `affixSeed` always maps to the same `baseId`**, because F2 derives it by modulo.

**This is not a problem**: the player sees the item, not the seed. And `deriveAffixes` takes `baseId` as one input, so the correlation does not reduce shape variety.

**One thing to note**: if `basePool.length` happens to be a power of two (e.g. 8), `affixSeed mod 8` only takes the low 3 bits — system 2's `lowbias32` already guarantees low-bit quality equals high-bit, so it remains uniform. `length ∈ {1, 6, 8}` all need a case (**AC15b**).

### E5 — `dropMultiplier`'s upper bound is 1.5

**Expected output** (one traversal, 50 battles/band as the 1.0 baseline):

| Config | items/traversal | bag full, all-pass | never seen |
|---|---|---|---|
| **current mix 1.0 / 1.25 / 1.5** | **187.5** | **3.2 h** | **68.0%** |
| all three bands at 1.5 (legal bound) | 225 | 2.7 h | 73.3% |
| all three bands at 3.0 (rejected) | 450 | 1.3 h | **86.7%** |

**Criterion**: the upper bound is "**within one traversal, drops left on the ground, never entering the bag, must not exceed 80%**". The current mixed config (187.5/traversal) gives **68.0%** ((187.5−60)/187.5); the legal upper bound (all three bands at 1.5, 225/traversal) gives **73.3%** ((225−60)/225); 3.0 gives **86.7%** ((450−60)/450). The criterion must sit between 73.3% and 86.7% to discriminate, so it is 80%.

> **v2's criterion table is void** (360/450/540 per day as three tiers). v3 uses the real mixed traversal: 187.5 items, 68% never seen.

> **v3 self-correction (important)**: after rebasing to per-traversal, the old "&lt; 90%" criterion no longer discriminates — the legal bound (73.3%) and illegal 3.0 (86.7%) are **both** under 90%. The criterion is therefore **80%**, between the two. Found during recomputation, not in the original.

**Handling**: upper bound **1.5**, values `{1.0, 1.25, 1.5}` (exact set). Changing it requires recomputing the table above and the essence flow.

### E6 — Drops still happen when the bag is full, but do not count as `filteredOut`

**If the bag is full** (60 items): items passing the filter **are still generated**, then handed to system 19's overflow queue.

**Why not stop dropping early**: that would make "bag full" a **negative state** (drops stop), and Pillar 6 requires "idling produces no new strength" — stopping drops is also "producing nothing", but it makes the player feel "I lost out". **Overflow-to-essence keeps a full bag neutral.**

> **These items are not counted in this system's `filteredOut` (changed 2026-12-08).** They passed the filter; they just do not fit. If both outlets counted, the same item would be converted twice by system 13's 0.005.

### E7 — Offline passes in a large batch of drops

**If system 18 replays one traversal (10 walking hours = 15 floors)**: 15 floors × 10 battles = **150 `onCombatResult` calls**, each consuming **1 or 2 `allocEvent`s** (F3), 150–300 ordinals total.

**Requirement**: isomorphic with system 7's E2 — **no per-batch drop cap**. Capping it would make offline drop less than online, which is the divergence C-3 exists to prevent. **That obligation falls on system 18's batch loop, not on `onCombatResult`** — one call yields at most 2 items, so there is nothing to truncate (old AC32 was therefore vacuous).

## Dependencies

**Upstream (3, all have GDDs)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **2** counter-rng | **hard** | `allocEvent` (returns `{eventId, nextCursor}`), `nextUint32(ctx)`, `weightedPick(h, w)`; `RNG_DOMAIN.LOOT = 1` | ✅ system 2 lines 101 / 190 / 526 / 546 list this system |
| **3** item-and-affix-model | **hard** | `makeItem`, `deriveAffixes`, `slot(baseId)`, `RARITY_RANK`, `BASE_TABLE` | ⚠ **partial** — system 3 lists this system, but `BASE_TABLE` and its internal `TABLE` do not exist yet (X11) |
| **4** floor-and-boss-definitions | **hard** | `lootBand`, `FLOOR_COUNT`/`BOSS_FLOORS` | ⚠ **partial** — the Chinese downstream table still says the superseded `lootTable.dropMultiplier`; the English downstream table **has no row for this system** (X9) |
| **16** run-progression-stall-and-band-gate | **hard** (added by C-13) | `canWalk(progression)`, a pure predicate | ✅ one-directional read; 16 does not need to know 9 exists |
| **15** boss-build-check | **soft** | the boss wall's construction (`resolveBoss` thresholds) | ✅ not called directly; the Player Fantasy's "what shape Boss 10 needs" comes from 15/17 |
| **17** failure-diagnosis | **soft** | presentation of numbers like "net output > 0" (`boss-build-check.md:183`) | ⚠ the Player Fantasy relies on it to present thresholds; v2's dependency list omitted these two rows |

**Downstream (4)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **11** chest-system | **hard** | this system's `dropOne` (different trigger: chest vs resolution); chest output must also pass `passesFilter` |
| **13** essence-and-dismantle | **hard** | the `filteredOut` count handed over by the caller → essence |
| **18** offline-simulation | **hard** | `onCombatResult(seed, …)` is replayable |
| **19** bag-cap | **hard** | passing items enter `bag.items[]`; `filterPresets` (three) live in that slice (v3) |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unmet |
|---|---|
| System 2's `allocEvent` must return unique, increasing ordinals **differing by exactly 1** | F3's second allocation would not belong to this battle; the second item lands on the wrong ordinal |
| System 2's `nextUint32(ctx)` must be **pure** and never advance | same seed gives different results; C-3 fails |
| System 2's `allocEvent` must throw `rng-cursor-exhausted` at `cursor = 0xFFFFFFFF` | F3's second allocation must be a named rejection, not a silent wraparound (v3 relies on this) |
| System 3's `BASE_TABLE[band][slot]` must be non-empty for every band/slot | F2 cannot produce that band/slot's gear (X11) |
| System 3's `deriveAffixes` must be pure and return `null` for an unknown `baseId` | F4's filter decision unreproducible |
| System 4's `lootBand ∈ {0,1,2}` | F1's weight table out of range |

**What this system requires of downstream**:

| Obligation | If unmet |
|---|---|
| System 19's `bag` slice must go to `version: 3` as a **plain object** (`items/capacity/filterPresets`) holding three presets | filter has nowhere to persist (X6) |
| System 13 must accept the `filteredOut` handed over by the caller, not count it itself | filtered items lose their outlet (R8) |
| System 18 must replay `onCombatResult(seed, …)`, not compute drops itself, and **must not cap batches** | online/offline diverge |
| System 11 must reuse `dropOne` with **one `allocEvent` per item**, and chest output must pass `passesFilter` | chest and resolution drop logic drift apart, or chest bypasses the filter |
| System 16/18 must rule on "can cleared floors be re-walked to farm a band" | all of this file's per-day figures are undefined (X12) |

**What this system promises them**:

1. one item consumes exactly **1** `allocEvent` ordinal, reading `index 0/1/2` only
2. one resolution consumes **1 or 2** ordinals, decided by the first event's `index = 3`, the second from a **second `allocEvent`**
3. `affixSeed` always in `[0, 2³²−1]`
4. the filter reads only the single item, **never** compares (R6); one preset per band (R5)
5. `passesFilter` and `dropOne` are pure functions; `onCombatResult` is pure in `(seed, …)`
6. items failing the filter **do not vanish**; their count appears in the returned `filteredOut` (R8)

**This system explicitly does not**: handle affix logic (→ 3), decide what to wear (→ 8), manage bag capacity or overflow (→ 19), price dismantling (→ 13), handle chest triggers (→ 11), judge combat (→ 6).

**X2 — fixed 2026-12-03.** System 4's downstream table previously omitted this system — it defined `lootBand` but nobody said who reads it. The Chinese copy has the row; **the English copy still does not** (X9).

## Tuning Knobs

**This system has 4 real knobs.**

| Knob | Current value | Source | Safe range | Effect of raising | Effect of lowering |
|---|---|---|---|---|---|
| **Baseline battle volume** | **150 battles/traversal** (= 187.5 items) | system 10's pacing (40 min/floor × 15 floors) | 100–200 battles/traversal | bag fills faster; never-seen share rises (Pillar 4's hole widens) | less loot in active play; "kill feedback" weakens |
| `RARITY_WEIGHTS[band][rarity]` | see R3's three tables | data file | every entry ≥ 1, sum 1,000,000 | high tiers flood (band 2 already 3.75 legendaries/traversal) | high tiers vanish; system 3's deep penetration unreachable |
| `LOOT_BY_BAND[band].dropMultiplier` | 1.0 / 1.25 / 1.5 | data file (this system) | **exact set {1.0,1.25,1.5}** | see E5: never-seen share > 80% (unusable) | deep and shallow floors indistinguishable |
| `filterPresets` default | three presets, each `{minRarity:0,slots:0,attrs:0}` | player state (`bag` slice v3) | any legal value | — | — |

**The initial value is "pass everything", not `rare`**: concept line 101 requires the first white item to enter the bag automatically, and Boss 5's answer is a common. `rare` is the value **recommended** for the deep bands after onboarding.

> **v3's unit**: the knob is "**battles/traversal**", not "items/day". Items = battles × per-battle expectation (by band multiplier). v2's "360 items/day" confused battles with items and assumed unlimited re-runs (X12).

**Why `minRarity = 'rare'` is recommended (for deep bands), and what it gives up**:

Chosen because:

- `common` appears only in band 0 (80%) and band 1 (50%), and its `k_max = 1` — a narrow shape space. **But narrow is not shape-free.** System 3's k=1 all-`HP` is the **maximum** survival shape against extreme-armor targets (408 > legendary's best 378), and system 3 line 477 states plainly: "a common (k=1) item beating a legendary on an extreme-armor target is true and intentional … that is exactly where 'keep the junk' comes from". The old version's claim that "`common`'s `k=1` guarantees it has no shape" was **factually wrong** and has been deleted.
- `epic` (**32.25/traversal**) is too harsh: only 32 items per traversal pass, and the bag takes 18.6 hours to fill (longer than one 10-hour traversal).
- `rare` (**97.5/traversal**, ≈6.2 h to fill) is **where judgement most often occurs**: `k ≤ 2`, both items can be useful.

**What it gives up**: in the deep bands ~48% of drops are filtered out by default (90/187.5). **That is exactly why band 0 needs a different preset** — Boss 5's survival wall is answered by a **common**, so band 0's preset must NOT be rare+, or the player stands at the wall unable to see the answer. `rare` can only be recommended for bands 1/2, and the UI must let the player widen it at any time (system 25).

**Knob interactions (important)**:

| Pair | Interaction |
|---|---|
| **baseline volume ↔ `filterPresets` default** | This is the **only** pair that sets bag-fill rate. 187.5/traversal + recommended `rare+` (97.5 intake) → **≈6.2 walking-hour fill** |
| **baseline volume ↔ essence rate** | Per traversal, the **0.005 channel** essence ≈ 0.64–0.78/traversal (cold bag, see E2); the **manual-dismantle channel** (1.0/item) is counted separately and owned by system 13. **There is no daily flow** (X12). System 13's pricing should use both channels as its basis (X5); the claim "filter is independent of essence" is **false** (E2) |
| `RARITY_WEIGHTS` ↔ `filter.minRarity` | band 2's epic+ is already 33%, so an epic filter on band 2 is not strict |
| **band 0's scope ↔ Pillar 6** | band 0 emitting common/rare only is Pillar 6's shape-level landing (R3 / OQ8). Loosening it means rewriting the whole "waiting longer produces nothing stronger" argument; but band 0's preset must keep commons (R5), or Boss 5's answer is hidden |

> **"Active is 23× waiting" does not hold in this system (recorded 2026-12-08, corrected v3).** Concept line 522's 23× was computed on the 2,050/day ruler. Since daily flow does not exist in the MVP (X12), the ratio's denominator is undefined. This system **no longer states any /day figure**; the 0.005 channel yields ~0.64–0.78/traversal, and the manual-dismantle channel (1.0/item) is separate. **Purchase counts are for system 13 to recompute (X4, X5); this system no longer states "≈128 traversals"** — it omits the 1.0/item main channel (see E2).

## Visual/Audio Requirements

**This system has no direct audio-visual output.** The visible behaviour of drops (items flying into the bag, rarity reveal) belongs to system 25 (vue-panels) and the `sound-designer`.

**The only visual requirement that belongs to this system is "the filter's current state must be persistently visible"**: the player must know at all times "what tier am I picking up", because the filter determines what they see, and what they cannot see never reminds them it was filtered (E3).

**Art bible §3.4 "UI shape grammar: deliberately unlike the world" applies**: the filter panel is UI-layer.

**Sound**: none. The rarity-reveal sound is designed by the `sound-designer`; this system only provides the `rarity` field.

> **The rarity cue must serve "classification", not "jackpot" (v3).** This section rejects the "I hit the jackpot" fantasy, and a celebration sound that escalates with rarity *is* the slot machine's reward channel. Requirement: the reveal sound only lets the player **recognise** the tier; it must **not** add an extra celebratory flourish / golden shimmer for legendaries. This boundary is written for the `sound-designer`, or the sound design defaults to the slot-machine version.

## Game Feel

**Not applicable.** `Category: Economy`; this system has no input response, animation, or timing — it is a pure function call after resolution.

"Feel" happens elsewhere: drop fly-out and reveal belong to system 25, the accumulation sense in the return summary to system 21.

`/design-system` rule: Game Feel is optional for the `Economy` category. This section is written as "not applicable + reason" rather than left as a placeholder, to record that judgement.

## UI Requirements

**This system provides data, not a UI.** Three consumers:

| Consumer | Reads | Shows |
|---|---|---|
| **25** vue-panels | the current band's `filterPresets[lootBand]` three fields | filter panel (three controls mapped to bitmasks), labelled "current band N"; **must persistently show the current tier**; prompt the band's preset value on band change |
| **25** vue-panels | all three `filterPresets` | (optional) on band change: "band 2 drops 28% epic; your preset is still rare" |
| **25** vue-panels | `RARITY_WEIGHTS[lootBand]` | (optional) "this floor's drops: epic or above 12%" (band 1: epic 11% + legendary 1%; band 2: 28% + 5% = 33%) |
| **21** return-summary-panel | the session's accumulated `filteredOut` | "filtered out N items" (split by rarity); **one traversal's essence ≈ total × 0.005, nearly independent of filter** (E2), so the summary should show the count only and not imply that changing the filter yields more |

**Two states that must be visible**:

| State | Condition | Meaning |
|---|---|---|
| Current band's filter fully open | `minRarity === 0 && slots === 0 && attrs === 0` | the bag will fill in 3.2 hours (E3) |
| Current band's filter very strict | `minRarity === 3` and `lootBand === 0` | **there will never be a drop** (band 0 has no legendary) |

> **The second state only came into existence on 2026-12-08**: after band 0 is narrowed, "legendary filter + band 0" is not "about one a week" but **always empty**. The UI must say so, or the player will think the system is broken.

> **The first state needs a warning but not a block.** The player has the right to pick up everything; but they should know the consequence.

**Forbidden UI behaviour**: no automatic "better/worse" badge, no gear score, no default sort by inferred quality.

> **Distinguish "presenting facts" from "sorting for the player" (v3).** R6 forbids the system **judging for the player**; it does **not** forbid the UI laying the facts for judgement before them. So: **allowed** — showing the equipped item's same-slot shape side by side, the target boss's armour/heal, this item's shape and 24 total, the player's own two-item comparison, a neutral sort (slot → rarity → baseId); **forbidden** — automatic "better/worse" badges, auto-equip, default sort by inferred quality. Otherwise 60 items × compare-with-equipped × compare-with-boss becomes the "looking only at quantity produces fatigue" the `creative-director` lens warned about — and the fatigue is caused by the forbidden aids, not by the quantity. This is an obligation on system 25.

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `item-and-affix-model.md` R4 | "the only path to deep penetration" → "the only rarity that can roll deep penetration", output corrected to band 2 = **3.75/traversal** (about one every 2.7 walking hours) | ❌ **not landed** |
| **X2** | `floor-and-boss-definitions.md` downstream table | add row **9 loot-and-auto-pickup** | ✅ **fixed in the Chinese copy**; missing from English (see X9) |
| **X3** | `floor-and-boss-definitions.md` R10 area | `dropMultiplier`'s declared range | ✅ **superseded by D4**: the field moves to this system's `LOOT_BY_BAND`; system 4's 12 fields untouched |
| **X4** | `game-concept.md` lines 390 / 515–524 | 2,110 items/day is a "measured toy run", not derived from this game's pacing; **system 16's single-traversal model** means every /day basis needs re-deriving. The 23× denominator is undefined in the MVP | ❌ **not landed** (concept owner must decide: change the basis or mark it superseded) |
| **X5** | `essence-and-dismantle.md` | steady-state essence 10.55/day → **0.005 channel ≈0.64–0.78/traversal (cold bag)**; **the real main channel is manual dismantle at 1.0/item (60 bagged = 60 essence)**, system 13 must recompute purchase cost on it; v3's "≈128 traversals for one 120 purchase" is **wrong and withdrawn** (omits the 1.0 channel); "120 essence = 11.4 days" and "~20 items/session" need re-deriving | ❌ **not landed** |
| **X6** | `state-envelope-and-migrations.md` | `bag` slice `version: 2 → 3` as a **plain object** `{items,capacity,filterPresets}`; `migrate[2]` injects three pass-all presets | ❌ **not landed** |
| **X7** | `design/registry/entities.yaml` | **six entries are stale**: `RARITY_WEIGHTS` (band0 still 68 legendary, sum 1,000,068), `FILTER_DEFAULT` (still `'rare'` string), `passesFilter` (string/`.attrs`), `onCombatResult` (win-only, no seed/lootBand/cursor), `dropOne` (3 args), `LOOT_BY_BAND` (old 3.0/14-min argument), `LOOT_DAILY_RATE` (2,110 basis) | ❌ **not landed** (v2 listed only LOOT_DAILY_RATE; v3 lists all six) |
| **X8** | `design/gdd/systems-index.md` | system 9's row to **Needs Revision** (still needs re-review after the rewrite) | ❌ **not landed** |
| **X9** | `floor-and-boss-definitions.en.md` | downstream table **has no system 9 row**; the Chinese row still says `lootTable.dropMultiplier` | ❌ **not landed** |
| **X10** | `chest-system.md` R4 / F3 | `dropOne(rngState, lootBand, floor)` → `dropOne(seed, eventId, lootBand, floor)`; **one `allocEvent` per item**; chest output must pass `passesFilter` | ❌ **not landed** |
| **X11** | `item-and-affix-model.md` | add `BASE_TABLE: band × slot → baseId[]` (ids only), and define F4's `TABLE` (currently undefined) | ❌ **not landed** (= D3; v3: `TABLE` itself is also undefined, so the unknown-baseId null path cannot be built) |
| **X12** | `run-progression-stall-and-band-gate.md` / `offline-simulation` / `game-concept.md` | **No steady state**: `canWalk = floor < FLOOR_COUNT`, `floor` monotone, `cleared` terminal → one traversal of 15 floors ends the path, no re-run. **"N battles/day" is undefined in the MVP.** System 16/18 and the concept must rule on "can cleared floors be re-walked to farm a band"; system 16 also self-contradicts (`canWalk` vs AC3's `{floor 15, cleared false}→true`) | ❌ **not landed** (new, v3's highest priority; every /day figure here depends on it) |
| **X13** | `bag-cap` (19) / `item-and-affix-model.md` | **Eviction order deletes Boss 5's answer**: `item-and-affix-model.md:497` recommends evicting "lowest rarity → min affixSeed → oldest" when the bag is full. This system's band 0 default (all-pass, keeping commons) fills the bag with exactly those items; if 19 follows that advice, **band 0's k=1 all-HP common is systematically deleted** — the answer to Boss 5's survival wall. System 19 must pick "deepest-first", "partition by band", or another rule that never deletes the band-0 answer; this file only drops, it does not own overflow (44 / 615 / AC33). **Must be resolved when 19's GDD is written** | ❌ **not landed** (new, 2026-12-09, raised by creative-director) |
| **X14** | `counter-rng.md:190` | System 2's own consumer row writes `nextUint32(hash32(seed, LOOT, itemId, i))` (passing the hash as `ctx`), inconsistent with its F2 definition `nextUint32(ctx)`. It should call `hash32(seed, RNG_DOMAIN.LOOT, eventId, index)` directly (matching this system's v4) | ❌ **not landed** (new, 2026-12-09, a root cause of the signature-scan defect) |

### Values this system references in other documents

| Document | Section / line | Referenced content |
|---|---|---|
| `game-concept.md` | 24 | "5–15 minute daily return" ← E5's session scale |
| `game-concept.md` | 101 | "the first white item enters the bag automatically" ← R5's initial value must be pass-all |
| `game-concept.md` | 161 | "defeat gives XP/drops too" ← R1 (now `win` + `retreat`) |
| `game-concept.md` | 213 | "drops also limited to the same band by each floor's `lootTable`" ← `lootBand`'s origin; the `lootTable` field name is superseded by X3 |
| `game-concept.md` | 221 | anti-pillar "no auto-equipping, no auto-allocating" ← R6's boundary |
| `game-concept.md` | 390 | "~2,110 items in 24 h" ← **old basis, not used here** (X4) |
| `game-concept.md` | 455 | "unbounded bag → first thing to break is `JSON.stringify`" ← bag-cap rationale |
| `game-concept.md` | 515–524 | "active is 23× waiting" ← **does not hold on the 360 ruler** (X4/X5) |
| `counter-rng.md` | R2 / 172 / 190 / 526 | `allocEvent` once per event; `nextUint32` pure, never advancing |
| `counter-rng.md` | F4 / F4a | `weightedPick(h, weights)` two-arg, returns index; every entry ≥ 1 |
| `item-and-affix-model.md` | R1 | `Item`'s five fields (`spec` optional, added 2026-12-07) |
| `item-and-affix-model.md` | R4 | `k_max = [1,2,3,4]`; `PEN_MAX_POINTS`; `PEN` epic+ only, weapon only |
| `item-and-affix-model.md` | R9 | `affixSeed ∈ [0, 2³²−1]` |
| `item-and-affix-model.md` | 104 | `deriveAffixes(..., spec?)` returns an attribute→points map, no `.attrs` |
| `item-and-affix-model.md` | 331 | `slot(baseId)` derived from the `baseId` prefix |
| `item-and-affix-model.md` | 366 | `RARITY_RANK`; "`'rare' >= 'epic'` is a string comparison and is true" |
| `item-and-affix-model.md` | 477 | "a common (k=1) item can beat a legendary on an extreme-armor target: true and intentional" |
| `item-and-affix-model.md` | 747 / 754 | OQ1 (does band 1 emit epic? still open = OQ6); OQ8 (per-band strength ceiling unowned) |
| `auto-explore-and-encounters.md` | F1 | 40.0 min/floor; 20 rooms × 110 s + 10 encounters × 20 s |
| `floor-and-boss-definitions.md` | R10 | `lootBand` is "an index into system 3's affix pools, not a copy" |
| `floor-and-boss-definitions.md` | 158–162 | band 0 emits no PEN gear; band 1's 8–16 straddles the 12.5 crossover |
| `floor-and-boss-definitions.md` | 452 | "falling back to band 0 only yields band 0 gear and levels" ← Pillar 6 double cap |
| `state-envelope-and-migrations.md` | 65 / 93 / 116 | `bag` slice `version: 2`; slice version independent of `schemaVersion`; slice field table |
| `state-envelope-and-migrations.md` | 198 | round-trip guard `JSON.parse(JSON.stringify(slices))` vs `toStrictEqual` |
| `src/game/save/roundtrip.ts` | 82–102 | `findNonPlainBuiltin` rejects non-plain prototypes → `Set` makes saves unwritable |

### Three clarifications that must be stated (to prevent misreading)

**① This system is Pillar 6's second enforcement, not a convenience feature.** System 4 defines `lootBand`, but this system is its **only** reader. Without this system, "go back to a low floor and farm gear" has nothing to stop it.

**② The filter decides "what you see", not "how much essence" — but only within the 0.005 outlet.** One traversal's 0.005-channel essence ≈ 0.64–0.78 (cold bag), nearly independent of filter (filtered-out and overflow share the 0.005 outlet); **once manual dismantle (1.0/item) counts, a narrow filter halves the bag and essence drops sharply**. So essence numbers are system 13's (X5); this system reports only `filteredOut` counts. **There is no daily flow** (X12); v2's "1.8 essence/day" is void (E2).

**③ band 0 emits no legendary, so the "idle until a legendary" path does not exist.** This is Pillar 6's shape-level cap (R3 / OQ8). band 2's legendary is a commodity (**3.75/traversal**), because its armor 14–20 keeps PEN steadily positive (system 4 line 162). But band 0's **preset keeps commons** — Boss 5's answer is a k=1 all-HP common (system 3 line 477), so "band 0 has no legendary" is not "band 0 is useless".

### Reverse obligations: obligations this system imposes on downstream

| Obligation | Consequence if unmet |
|---|---|
| System 19 must let the `bag` slice (v3, plain object) hold three `filterPresets` | filter has nowhere to persist |
| System 13 must accept the `filteredOut` handed over by the caller | filtered items lose their outlet (R8) |
| System 18 must replay `onCombatResult(seed, …)`, with no per-batch cap | online/offline diverge |
| System 11 must reuse `dropOne`, one ordinal per item, and pass chest output through `passesFilter` | chest and resolution drop logic drift apart, or chest bypasses the filter |
| System 25 must persistently show the current band's filter tier and warn that "legendary + band 0 = empty" | the player cannot see what was filtered (E3) |
| System 16/18 must rule on "can cleared floors be re-walked to farm a band" | every /day basis here is undefined (X12) |

### Version and status

| Item | Value |
|---|---|
| This system's GDD version | **4** (2026-12-09, signature/E2/AC/player-moment fixes + numeric-threshold filter + band 1/2 default rare+) |
| 2026-12-03 correction | `dropMultiplier` changed from integer multiple to relative multiplier |
| 2026-12-04 | Phase 5: CD-GDD-ALIGN = CONCERNS; recorded D1–D8, D10 |
| 2026-12-08 (v2) | `/design-review` full → MAJOR REVISION NEEDED (21 blocking + 16 AC defects); landed D1–D8, baseline 2,110 → 360 battles/day, AC rewritten |
| 2026-12-08 (v3) | Second full `/design-review` (5 specialists) of v2 → **MAJOR REVISION NEEDED** (12 blocking). v3 lands: per-traversal pricing, three per-band presets, fantasy verb "which ones reach my eyes", F3 `allocEvent`/filter-loop/exhaustion-guard, `seed`/`filter` in signature, F4 `RangeError`, UI facts-vs-sorting split |
| **2026-12-09 (v4, this session)** | Third full `/design-review` (5 specialists) of v3 → **NEEDS REVISION** (10 in-file blockers + 3 cross-document). v4 fixes: ①`nextUint32(seed,LOOT,e,i)` → `hash32(seed, DOMAIN.LOOT, e, i)` everywhere (root of the three-doc signature split); ②E2 `0.9375`→`0.6375` (double-count), range 0.6375–0.77625, "128 traversals / forge unreachable" deleted (omits the manual 1.0 channel); ③`51.9%`→`48.0%`; ④player moment → "60 in bag / SPD-led / net output > 0"; ⑤`### F2` heading on its own line; ⑥F3 names `dropCount(thr,mult)`; ⑦AC8 asserts index→field mapping, AC22 drops `eventId`, AC12/13 marked ⛔ BLOCKED, load-time rejections unified as `validateLootConfig`; ⑧AC count → 42 / ~29; ⑨UI "epic+" 11%→12%; ⑩F4 rarity guard + `slot()` in try + `minAttr`/`minValue` (**user ruling: numeric threshold in MVP**); ⑪bands 1/2 default rare+ (**user ruling**); ⑫new X13 (19's eviction order deletes Boss 5's answer), X14 (counter-rng signature) |
| Pending (block re-review) | **X12 (no daily steady state, highest priority)**, X4/X5 (concept and system 13's numeric basis, incl. the manual 1.0 channel), X6 (envelope `bag` v3 plain object + two numeric-threshold fields), X11 (`BASE_TABLE`/`TABLE`), X7 (registry ×6), **X13 (19 eviction order)** |
| Pending (non-blocking) | OQ3/`D10` (`ilvl`), OQ6 (does band 1 emit epic?), X1/X8/X9/X10/X14 |
| English copy | `loot-and-auto-pickup.en.md` (kept in sync, v4) |
| Independently reviewed after the rewrite | **no** — a fresh `/design-review` is required |

## Acceptance Criteria

**Every row is an executable assertion.** It is either a pure literal, has a **named** injection seam (`dropCount(thr,mult)` defined in F3, a `vi.mock`'d `hash32`, an injected `deriveAffixes`), or is a structural/import-graph assertion.

> **Count and status (corrected 2026-12-09).** This section has **42 rows** of AC (AC1–AC39 + AC15b/21a/21b + the AC40 tombstone), not v3's "~30/38". **About 29 rows are non-executable without amendment**: AC33/AC37/AC39 are explicitly moved to systems 18/19 which have no GDD; AC12 (second half)/AC13 depend on system 3's unimplemented `ilvl` check and `validateBaseTable` (marked ⛔ BLOCKED below); AC20/AC15b are arithmetic tautologies, not implementation assertions. v4 fixes AC8 (field mapping), AC22 (parameter), AC16/17/19 (`dropCount` named in F3), unifies load-time rejections under a named `validateLootConfig(tables)` (error `loot-config-invalid`) so AC1/5/6/7/18 are observable, and adds AC26b (numeric threshold) + AC26c (guards). **No longer claims "30/38".**

> **The old AC preamble claimed "the literals below were validated with an executable model on 2026-12-03" and "each is independently verifiable by QA". Neither held**: AC8 annotated itself as superseded, AC4/AC31 used the rejected rate, AC9–13 depended on an undefined symbol, and AC16/17 had no sample size. The claim has been struck.

**Isolation principle**: each row activates only one clause — rarity rows use `slots = 0, attrs = 0, minAttr = 0`; slot rows use `minRarity = 0, attrs = 0, minAttr = 0`; attribute rows use `minRarity = 0, slots = 0`; threshold rows use `minRarity = 0, slots = 0, attrs = 0`.

### Group A — Rarity roll (F1)

| # | Assertion | Verification |
|---|---|---|
| **AC1** | `validateLootConfig(tables)` accepts three weight tables: each sums to 1,000,000; band 0 length 2, band 1/2 length 4; every entry ≥ 1; exactly three band entries, no gaps | literal + `validateLootConfig` |
| **AC2** | band 0: `h = 0` → common; `799999` → common; `800000` → rare; `4294967295` (mod 1,000,000 = 967,295) → **rare** | boundary + wrap |
| **AC3** | band 2: `249999` → common; `250000` → rare; `669999` → rare; `670000` → epic; `949999` → epic; `950000` → legendary; `999999` → legendary | boundary |
| **AC4** | band 1 legendary **weight share** = `10000 / 1,000,000` = 1.0%; band 2 = 5.0%; band 0 has no legendary tier. **Note**: this is the weight-table fraction, not the implementation draw probability — the `h mod 1,000,000` modulo bias makes the actual 0.99978% / 4.99928% (F1 note); to assert implementation probability use exact counts | exact fraction (weight table, not sampled) |
| **AC5** | band 0 length must = 2 (any 4-tier table → `validateLootConfig` throws `loot-config-invalid`). **"Contains an epic/legendary weight" is undetectable in an unlabelled array** — expressed as length = 2 | `validateLootConfig` |
| **AC6** | any weight entry 0 → `validateLootConfig` throws `loot-config-invalid`; a tier can only be disabled by shortening the table | `validateLootConfig` |
| **AC7** | negative weight → rejection; table length 0 or > 4 → rejection; band 1/2 must be **exactly 4** (not ≤ 4); band 0 exactly 2. **The "not a prefix of `RARITY`" clause is dropped** | `validateLootConfig` |

### Group B — Drop generation (F2)

| # | Assertion | Verification |
|---|---|---|
| **AC8** | `vi.mock` `hash32` so `hash32(seed, LOOT, e, 0/1/2)` return three **distinct** fixed values; call `dropOne` once: assert (a) `index` sequence `=== [0,1,2]`; (b) **`rarity` comes from the index-0 value, `slot` from index-1, `affixSeed` === the index-2 value** (index→field **mapping**, not just the set — a 0↔1 swap passes the set assertion yet silently re-rolls every save) | behaviour (`vi.mock` recording stub), **not grep** |
| **AC9** | `affixSeed = 123456789`, `basePool.length = 6` → `baseId = basePool[3]` | literal |
| **AC10** | `affixSeed = 0xFFFFFFFF` (=4,294,967,295) legal: len 6 → `mod 6 = 3` → `basePool[3]`; len 8 → `mod 8 = 7` → `basePool[7]` | system 3 R9's domain |
| **AC11** | `affixSeed = 0` legal, `baseId = basePool[0]` | boundary |
| **AC12** | `for floor ∈ {1,15}: item.ilvl === floor` (`floor` is the global floor number, renamed by N-10). **Still owed to system 3: an `ilvl ∈ [1,100]` `RangeError` check** (it currently validates only `affixSeed`) — that is system 3's debt, not this system's | literal + cross-system |
| **AC13** | **⛔ BLOCKED (X11)**: `validateBaseTable()` and error `base-table-empty(band,slot)` **do not exist**, and `BASE_TABLE` is undefined in system 3. When landed: any empty `(band,slot)` → throw that error, all nine pairs tested; every id prefix ∈ `^(weapon\|armor\|charm)\.` (prevents a charm pool mixing in weapon ids) | config check (blocked: X11) |
| **AC14** | same `(seed, eventId, lootBand, floor)` twice → `toStrictEqual` (with `spec` `undefined`) | purity |
| **AC15** | fixed `(seed, lootBand, floor)`, generate for `eventId ∈ 0..99`, assert the distinct `affixSeed` count ≥ 90 (**sample size 100 stated**) | statistics (with sample size) |
| **AC15b** | slot index: `h mod 3` of 0/1/2 → weapon/armor/charm; exact integer counts for `affixSeed mod len`: len 6 → remainders 0–3 occur **715,827,883** times, 4–5 occur **715,827,882**; len 8 → each remainder exactly **536,870,912**; len 1 → 4,294,967,296. **The word "uniform" is removed, replaced by integer counts** | pure arithmetic literal |

### Group C — Drop count (F3)

| # | Assertion | Verification |
|---|---|---|
| **AC16** | pure function `dropCount(thr: 0..999, mult): 1|2`: `mult=1.25`, `thr=249` → **2**; `thr=250` → **1**; `mult=1.5`, `thr=499` → **2**; `thr=500` → **1**; `mult=1.0`, any `thr` → **1** (incl. 999) | exact boundary (with seam) |
| **AC17** | same function at `mult=1.25`: `thr=0` → 2; `thr=999` → 1 (positive/negative control) | exact boundary |
| **AC18** | `mult ∈ {1.0,1.25,1.5}` accepted; `1.1` / `0.9` / `1.6` → load-time rejection (**exact set**, not a range) | literal + config check |
| **AC19** | `cursor=100, mult=1.25, thr=249` → generate 2, two `allocEvent`s, return `cursor=102`; `thr=250` → 1, return `cursor=101`; **`cursor=0xFFFFFFFE, mult=1.5, thr=0` → the second `allocEvent` throws `rng-cursor-exhausted` (not `0x100000000`)** | literal (incl. exhaustion boundary) |
| **AC20** | one all-pass traversal: 187.5 items; bag full `60/187.5×600 min = 3.2 h`; never-seen `(187.5−60)/187.5 = 68.0% < 80%`. **This is a design-model assertion, not an implementation assertion**; the implementation-side bound is guaranteed by AC18's exact set | pure integer model (labelled design assertion) |
| **AC21a** | `outcome='timeout'` → `drops=[]`, `filteredOut=0`, `cursor` unchanged, no throw | literal |
| **AC21b** | `outcome='permastunned'` → same as 21a (empty result, no throw); system 17 reports the data error | literal |
| **AC22** | fixed `seed, floor, lootBand, cursor, filter` (**note: `onCombatResult` has no `eventId` parameter**, signature in R1/F3): `onCombatResult(seed, 'win', floor, lootBand, cursor, filter)` and `…'retreat'…` → `drops` and `cursor` **bit-for-bit `toStrictEqual`** (both run the full drop path) | literal (fixed inputs) |

### Group D — Filtering (F4, R5, R6)

| # | Assertion | Verification |
|---|---|---|
| **AC23** | `filter = {minRarity:0, slots:0, attrs:0, minAttr:0, minValue:0}` → everything passes; a legendary weapon (with affixes) also passes | positive control |
| **AC24** | rarity (`slots=0,attrs=0,minAttr=0`): `minRarity=2` × `rare` → **fails**; `minRarity=3` × `epic` → **fails**; `minRarity=0` × `legendary` → **passes**; **must also test `minRarity=1` × `epic` → passes** and **`minRarity=1` × `legendary` → passes**; `minRarity=3` × `legendary` → passes (upper bound) | integer comparison, six directions |
| **AC25** | slot (`minRarity=0,attrs=0,minAttr=0`): `slots=1` × `baseId='weapon.01'` → passes; × `'armor.01'` → fails; `slots=2` × `'weapon.01'` → fails; **`slots=4` × `'charm.01'` → passes**; and assert `SLOT_BIT === {weapon:1,armor:2,charm:4}` | uses `slot(baseId)` + constant literal |
| **AC26** | attributes (`minRarity=0,slots=0,minAttr=0`): inject a `deriveAffixes` returning `{RES:20}` → `attrs=3` (POW\|SPD) fails; returning `{POW:5}` → passes; returning `{POW,SPD}` → passes; and assert `ATTR_BIT === {POW:1,SPD:2,RES:4,VIT:8,HP:16,PEN:32}` | non-empty intersection (injected stub) + constant literal |
| **AC26b** | **numeric threshold (OQ4 answer, 2026-12-09)** (`minRarity=0,slots=0,attrs=0`): inject a `deriveAffixes` returning `{SPD:16, POW:8}` → `minAttr=2(SPD), minValue=12` **passes**; returning `{SPD:8}` → **fails**; returning `{POW:20}` (no SPD key) → **fails** (missing key); `minAttr=0` → passes (off) | boundary + injected stub |
| **AC26c** | **F4 guards**: inject `deriveAffixes` throwing `RangeError` → returns **false, does not throw**; `item.rarity = 'bogus'` → returns **false** (fail-closed, not the `undefined < n = false` fail-open); `baseId='nonexistent.99'` with `attrs≠0` → returns **false, no throw** | boundary + injected stub |
| **AC27** | an **armour** item with a legal `spec.alloc = {RES: 24}` (k=1, sums to B=24): `attrs = POW\|SPD`, `minRarity=0,slots=0` → **fails** (judged on the post-spec shape); positive control `spec.alloc={POW:24}` → passes. (v2's `{RES:10}` is illegal: not 24, and RES is not in the weapon pool) | R6 + fifth field |
| **AC28** | `minRarity=0, slots=0, attrs=1`, `item.baseId = 'nonexistent.99'` → **fails, no throw**. (v2 omitted `attrs≠0`; with `attrs=0` F4 never calls `deriveAffixes`, so the empty path was not exercised) | boundary |
| **AC29** | type level: `passesFilter(item: Item, filter: FilterPreset): boolean`; `passesFilter(item, filter, {} as never)` carries `// @ts-expect-error` in `tests/unit/loot/filter.type.ts`, run by `yarn test:typecheck`. **`Loadout` removed** (no such type in the project) | type test |
| **AC30** | import graph: `src/game/loot/**` imports neither `src/game/equipment/**`, any clock module, nor any store; **the "injected `loadout`/`clock` doubles" clause is removed** (a two-arg signature has no injection point) | source scan (by path) |
| **AC31** | concrete pair (an epic weapon): `{minRarity:3,slots:0,attrs:0}` → false vs `{0,0,0}` → true; `{0,slots:1,attrs:0}` → true vs `{0,slots:2,attrs:0}` → false; a `{POW:5}` item `{0,0,attrs:2}` → false vs `{0,0,attrs:1}` → true | purity + sensitivity (concrete values) |

### Group E — Outlet (R8)

| # | Assertion | Verification |
|---|---|---|
| **AC32** | `outcome='win'`, `filter={minRarity:3,slots:0,attrs:0}`, 1 epic generated → `result.drops.length===0 && result.filteredOut===1`. (`filteredOut` is a **count**, not a list; this system does not write the bag) | literal |
| **AC33** | **moved to system 19**: this system's signature sees no bag capacity or "full" state, so it cannot assert this. It guarantees only "passing items enter `drops`"; full-bag overflow is the caller's (system 19) job | moved to 19 (no GDD, blocking) |
| **AC34** | **changed to a structural assertion**: `src/game/loot/**` exports no mutable binding and imports no store; "changing filter is non-retroactive" is caller storage behaviour, owned by 19/13 | structural + ownership ruling |
| **AC35** | `onCombatResult`'s returned object key set is **exactly** `{drops, filteredOut, cursor}`; the module exports no mutable binding. (v2 compared bag/essence doubles that were never passed in — a vacuous assertion) | structural |

### Group F — Save and replay

| # | Assertion | Verification |
|---|---|---|
| **AC36** | the `bag` slice is a **plain object** `{items: Item[], capacity: 60, filterPresets: [FP,FP,FP]}`; `roundTrip(bag).ok === true` (the project's three-check round-trip guard, not a bare `JSON.parse`); each `FP`'s `minRarity/slots/attrs/minAttr/minValue` is an integer, with `minRarity ∈ 0–3 / slots 0–7 / attrs 0–63 / minAttr 0 or a single attribute bit / minValue 0–24` | roundtrip guard (blocked: system 19 + X6) |
| **AC37** | via codec: a v2 slice `{items:[…], capacity:60}` loads as v3 with three pass-all `filterPresets` (items/capacity preserved); a v3 slice does not run `migrate` (assert with a spy). **This system writes no migration code**; this AC belongs to the envelope/system 19 | envelope migration (blocked: X6 + system 19) |
| **AC38** | `onCombatResult` twice → bit-identical output (AC14 already covers purity); `src/game/loot/**`'s dependency closure contains no time source (by import graph, not a whole-repo grep — `src/hook.ts` has `performance.now`, which is fine) | behaviour + closure scan |
| **AC39** | **moved to system 18**: offline replay of 150 battles (one traversal) vs online per-battle calls — flattened `drops` are `toStrictEqual` item for item; "no per-batch cap" lives in system 18's AC (replay far exceeds any cap, assert zero truncation). This system has no such AC | moved to 18 (no GDD, blocking) |
| **AC40** | **deleted**: `n = 1 + (binary)` is 1 or 2 for any mult (incl. illegal 3.0), so it cannot fail; the bound is handled by AC18's exact set | — |

### Explicitly not accepted

| Not done | Reason |
|---|---|
| essence pricing | belongs to system 13 (R8 returns a count only) |
| bag capacity and overflow policy | belongs to system 19 (AC33 therefore moved to 19) |
| chest trigger and item count | belongs to system 11 |
| whether to equip | belongs to system 8 (R6 forbids comparison) |
| "this is better" hints | same; but "presenting facts" (shape, 24 total, same-slot comparison) is **allowed** (see UI Requirements) |
| offline batch non-truncation | belongs to system 18 (AC39 therefore moved to 18) |

> **AC29 + AC30 are the most important pair.** The old version mechanised R6 with "grep the source for `equipped`", which is trivially defeated by renaming the parameter, a closure, a singleton, or a helper. It now relies on two layers: the type does not accept a third argument, and the import graph is disconnected.

> **v4 AC principle (2026-12-09).** Each row is a pure literal, has a **named** injection seam (`dropCount(thr,mult)` defined in F3, a `vi.mock`'d `hash32`, an injected `deriveAffixes`), or is a structural/import-graph assertion. **Of 42 rows, ~29 are non-executable without amendment**: AC33/AC37/AC39 explicitly moved to systems 18/19 (no GDD); AC12 (second half)/AC13 depend on system 3 (marked ⛔ BLOCKED); AC20/AC15b are arithmetic tautologies. v4 fixes AC8 (index→field mapping), AC22 (drops a non-existent `eventId`), AC16/17/19 (`dropCount` named), unifies load-time rejection under `validateLootConfig`, and adds AC26b (numeric threshold) + AC26c (guards). **No longer claims "30/38".**

## Open Questions

> **Status on 2026-12-08**: D1–D8 have all **landed in the body**. v3 fixed six more contract/AC defects (see "Resolved in v3").

### Resolved (2026-12-08, recorded so they are not reopened)

| # | Defect | Disposition |
|---|---|---|
| **D1** | RNG contract conflicts with system 2 (`advance()` does not exist) | Fixed: one `allocEvent` per item, `index 0/1/2`; the count check uses the first event's `index 3` (R2 / F2 / F3) |
| **D2** | `weightedPick` three-arg signature + zero-weight conflict | Fixed: two-arg, returns an index; disabling a tier uses table shortening, so zero weights disappear (F1 / R3 / AC6) |
| **D3** | `BASE_TABLE` does not exist | Recorded as **X11** owed to system 3; F2 depends on it (v3: `TABLE` is also undefined) |
| **D4 / D5** | `lootTable.dropMultiplier` has no owner; range written four ways | Fixed: `LOOT_BY_BAND` (3 rows) owned here; the only legal range is `{1.0,1.25,1.5}` (R4 / F3 / E5) |
| **D6** | Does defeat drop? | Decided: `win` **and** `retreat` drop; `timeout`/`permastunned` do not, mirroring system 7 exactly (R1 / AC21 / AC22) |
| **D7** | band-0 legendary | Decided: band 0 emits common/rare only (R3 / E1 / AC5) |
| **D8** | `filter` / `filteredOutCount` have no host slice | Fixed: `filterPresets` merges into `bag` slice v3 (bitmask, three); `filteredOutCount` is removed in favour of a return value (R5 / R8 / AC36 / AC37) |
| **OQ1** | risk of band-0 legendary exploitation | **Closed with D7** — band 0 has no legendary, so the path does not exist |
| **OQ5** | does `filter` in the `bag` slice complicate system 19's `parse`? | Answered: a bitmask is three integers; `parse` only checks 0–3 / 0–7 / 0–63 |

### Resolved in v3 (second review)

| # | Defect | Disposition |
|---|---|---|
| **V1** | No daily steady state (360/day assumes unlimited re-runs) | Pricing to **per traversal / per walking hour**; all /day removed; X12 records the cross-system ruling |
| **V2** | 360 battles ≠ 360 items (multiplier ignored) | 187.5 items/traversal (50×1.0+50×1.25+50×1.5) |
| **V3** | 99.4% / 51.9% unreproducible | 68.0% (all-pass never-seen) and **48.0%** (filtered out, `(187.5−97.5)/187.5` — v3 wrote 51.9% here, corrected in v4); see E2 |
| **V4** | `allocEvent` returns an object but used as an integer | F3 destructures `{eventId,nextCursor}` |
| **V5** | F3 missing the filter loop; `filteredOut` unassigned | F3 adds the `passesFilter` loop |
| **V6** | `cursor'=cursor+n` bypasses the exhaustion guard | second item calls `allocEvent` again, which throws `rng-cursor-exhausted` |
| **V7** | `seed`/`filter` not in the signature; purity claim false | signature gains `(seed, …, filter)` |
| **V8** | primary verb "keep" belongs to other systems | changed to "which ones reach my eyes"; player moment at rare+/traversal scale |
| **V9** | line 70 vs 579 self-contradiction | unified: "band 0 emits nothing stronger, but possibly something more correct; preset keeps commons" |
| **V10** | single global filter breaks on band change | three per-band presets |
| **V11** | 29/41 ACs untestable; `bag` shape rejected by the guard | AC rewritten; `bag` a plain object |

### Still open

| # | Question | Blocks | Answerable when |
|---|---|---|---|
| **OQ2** | **Who defines `BASE_TABLE`/`TABLE`?** Its content (3 slots × 2–3 bases per band) and lengths must be set by system 3; this system only reads it | F2/F4's implementability = **X11** | system 3 re-review |
| **OQ3** | ~~Is writing `floorIndex` into `ilvl` correct?~~ **✅ closed 2026-12-25 (N-10): the parameter is renamed `floor` (global floor number 1–15), `item.ilvl = floor`.** It no longer shares a name with system 4's band-local `floorIndex` (0–4); system 3's `ilvl` domain is 1–100, and the MVP uses only 1–15, a subset | F2's literal / AC12 | ✅ closed |
| **OQ4** | ~~**Can the filter filter by "attribute value ≥ N"?**~~ **RESOLVED (2026-12-09 ruling)**: R5's `FilterPreset` gains `minAttr` (single attribute bit) + `minValue` (threshold); F4 gains a 4th decision branch; AC26b verifies. The user ruled to add the numeric threshold in the MVP — it is the only filter that encodes a **shape hypothesis**, the tool the "my call" fantasy truly needs (system 3 line 68 calls "which rarity is better" arithmetic the anti-fantasy). Cost: one int pair, two extra `bag`-migration fields, one more numeric input in system 25's UI | — | decided |
| **OQ6** | **Does band 1 emit epic?** System 3's OQ1 recommends band 1 be common/rare only; system 4 line 162 cites it as band 0. This version keeps band 1's 11% epic (PEN gains and loses within band 1), but that is **a choice made on system 3's behalf** and must be confirmed by system 3 | R3's band 1 table | system 3 re-review |
| **OQ7** | **Does a daily economy exist at all?** "Can cleared floors be re-walked to farm a band" = X12. All numbers are now "per traversal", but if re-runs are ever allowed, /day and essence pricing must be redefined | every /day basis, system 13's pricing | system 16/18 + concept (**highest priority**) |

**Three things that are not open questions** (decided; written down to prevent them being treated as pending):

- **The filter reads only the single item; comparison forbidden** — R6, locked, mechanised by AC29/AC30.
- **`dropMultiplier`'s upper bound is 1.5** — F3 / E5, criterion "never-seen share < 80%".
- **Items failing the filter become essence** — R8, locked (the count travels in the return value to system 13).

> **OQ6 is the gap in this version that most needs an external ruling.** band 0 is already narrowed, but whether band 1 emits epic directly decides whether band 1 can produce PEN. System 3 itself leans "no"; system 4's crossover argument leans "yes". This version chose "yes" and flagged it, rather than hiding a cross-system ruling inside this system.

> **OQ7 is the deepest gap and is new in v3.** The whole document was priced "per day" in v2 on an assumption the progression system forbids: one traversal ends the path. Until system 16/18 and the concept rule on re-runs, no /day figure — here or in systems 13, 18 — is meaningful.

