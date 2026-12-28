# Essence and Dismantle

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-07
> **Last Verified**: 2026-12-07
> **Creative Director Review (CD-GDD-ALIGN)**: **APPROVE 2026-12-07** — Phase 5 run in-session. Pillar 6 is served mechanically rather than rhetorically: the active/passive ratio (**157×** after the W-24 recompute; previously stated 23× on a now-retired /day basis) is *produced by* provenance pricing (R3), and without R3 passive income inflates ~94× and Pillar 6 fails, which system 3 had already quantified. Pillar 4 is served by R5 — the player specifies a shape, which rewards knowing what the wall needs instead of luck. Anti-pillars hold: flat dismantle value refuses a second judgement layer, R5 is deterministic (not a reroll), and the UI section forbids recommendations. **Checked hardest**: does the sink bypass the loot hunt? No — R4 excludes PEN, so the deepest penetration shape stays drop-only, and the exclusion is enforced twice (R4 and AC20, where `kBoost` explicitly does not participate).
> **Implements Pillar**: Pillar 6 "practice cannot buy the answer" — waiting yields an order of magnitude less than playing, so "idle longer" cannot buy strength; Pillar 4 "your loadout is the answer" — essence is the only resource that turns "I judged what shape I need" into gear.

## Summary

This system is the **sole writer** of essence: it turns overflow and manual dismantles into essence, and spends essence on deterministic changes to gear through a fixed price list. It is Pillar 6's enforcer — overflow output is crushed to 1 essence per 200 items, which makes "idle longer" an order of magnitude worse than "play actively".

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `item-and-affix-model` (3), `loot-and-auto-pickup` (9)

## Overview

This system has two non-interchangeable responsibilities, and they point in opposite directions:

1. **Faucet — turn items into essence.** Two channels: **overflow auto-dismantle** records 1 per 200 items (integer accumulator), and **manual dismantle** gives 1 — but **only for items picked up in the current session**. Items carried across a return are priced at the overflow rate. This "priced by provenance" rule is Pillar 6's mechanical core: distinguishing "manual vs overflow" is not enough, because idled items can also be manually dismantled (system 3 line 142).
2. **Sink — turn essence into a deterministic change.** **Upgrade** (raises the `k` cap and the affix-pool tier) and **targeted affix purchase** (the player specifies attributes and points). Neither is a lottery (concept line 585 states plainly "no random reroll").

**It is the sole writer of the `essence` slice.** System 3's `overflowYield(acc, n)` is a pure function that returns only the increment and the remainder; **only this system writes `essence.value` and `essence.accumulator`** (the ruling at system 3 line 410). Every other system may only read.

**It explicitly does not own**: levels and XP (→ 7), attribute composition (→ 5), item shape and derivation (→ 3), drop probabilities (→ 9), bag capacity (→ 19), or the **shape** of dismantle value (→ frozen by system 3's F5; this system holds only the **final number**).

**Four boundaries to remember.**

- **Overflow is 0.005/item, not another spelling of 1/200.** It is an integer accumulator: 1 per 200 items, with the remainder carried across sessions. **One traversal sends 127.5 items down the overflow channel → 0.6375 essence/traversal = 0.0638/hour** → a 120 purchase takes **188 traversals** (walking time). Two hours of active play yields about 20 current-session items → 6 sessions. **Active play is ≈157× waiting**.
- **"Priced by provenance" is not an optimisation, it is Pillar 6's load-bearing wall.** If carried-over items could also be dismantled at 1.0, one traversal's 60 items = 60 essence while the passive side (127.5 items) should only give 0.6375 — **passive income is inflated ~94×**, and Pillar 6 fails outright (system 3 has quantified this).
- **An upgrade does not raise penetration** (user ruling, 2026-12-07). System 3 R4 binds the PEN cap to rarity, and legendary is the only tier that can reach 90%. If an essence upgrade could raise PEN, deep penetration would become purchasable and the loot hunt (the path Pillar 6 endorses) would be bypassed. **An upgrade widens only `k` and the pool tier.**
- **"Targeted affix purchase" now has a storage location.** It needs a player-specified shape, so on 2026-12-07 system 3's `Item` gained an optional fifth field `spec` (this system is its sole writer). That makes "specify" possible, at the cost of a 60-slot bag growing from ~4.3 KB to **~4.7 KB** (all unspecified; a specified item adds about 43 more bytes, and the 120 price means a 15-floor clear typically produces only 1–5 of them).

## Player Fantasy

**Positioning `[C] both`**. `Category: Economy`, resolving under `/design-system` to the **Economy/loot/crafting** row: primary `economy-designer`, supporting `systems-designer` (curves) and `game-designer` (loops). Already passed through the `creative-director` lens.

**One-line fantasy**: **"I know what shape I need, and I can go make it."**

**Player moment**: the diagnostic screen says "the boss's regen is outrunning your DPS". The player has a legendary weapon in the bag rolling POW 18 / SPD 6 — useful, but not what he wants this wall to see. He checks essence: enough for one targeted purchase. He specifies POW 14 / SPD 4 / PEN 6, pays 120, the weapon's shape becomes the one he wants, he submits the build and retries. **He did not roll a lottery, and he did not wait for a drop.**

**Why the fantasy is "make it" rather than "save up"**: Pillar 4 requires judgement to be rewarded. If essence could only buy "more" or "randomly better", it would reward patience rather than judgement. **A targeted specification rewards judgement** — the player must already know what shape this wall needs before they can specify it. This is also Pillar 6's complement: at a wall, level is truncated, but **judgement is not**.

**Trade-offs among the three anchors**:

| Anchor | Kept? | Reason |
|---|---|---|
| "Dismantling feels satisfying" | ❌ | Dismantling must be a **low-friction** action, not a decision (otherwise it becomes a second judgement layer; system 3 R8) |
| **"I know what I want, and I make it"** | ✅ **primary** | The only verb belonging to both player judgement and Pillar 4 |
| "Saving essence is a long-term investment" | partial | Concept line 68 wants the hesitation between "spend now" and "save for later", so the price must be high enough |

**What the fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| Dismantling must **involve no judgement** | R1: flat pricing, ignoring shape and rarity |
| Specification must be **deterministic** | R5: the player supplies `spec`; no lottery |
| The price must **make one hesitate** | F1 calibration: 120 ≈ 11.4 days passive or 6 active sessions |
| Waiting must be **visibly inefficient** | F2: priced by provenance, making active play ≈**157×** waiting |

**What this fantasy does not promise**: it does **not** promise "spend essence and you will clear". It promises only "you can reshape an item you already own into the shape you want". Whether that clears is decided by systems 5/6/15.

**Lens notes (economy-designer / systems-designer)**: economy-designer points out that if essence could buy **new gear** rather than only altering gear the player already owns, it would become "trade waiting for drops" and bypass the band limits — so the sink must be "alter something you already have", never "produce a new one". systems-designer points out that if an upgrade does not raise penetration, what exactly it raises must be stated: the `k` cap and the pool tier, both of which are in system 3 R4's table.

## Detailed Design

### Core Rules

**R1 — Dismantle value is flat and depends only on provenance.**

This system **holds the final numbers**, but the **shape is frozen by system 3's F5**:

```
MANUAL_DISMANTLE_THIS_SESSION = 1      # picked up this session, per item
OVERFLOW_PER_ITEM             = 0.005  # overflow and carried-over items, per item
OVERFLOW_BATCH                = 200    # integer accumulator: 1 per 200 items
```

**Rarity and shape are ignored** (system 3 R8). Reason: pricing by shape would make the player evaluate "is this one worth dismantling", turning dismantling into a second judgement layer, whereas under Pillar 4 judgement should be about what you wear.

**R2 — Overflow runs through an integer accumulator, with the remainder carried across sessions.**

```
{ essence: e, remainder: r } = overflowYield(accumulator, n)
value       += e
accumulator  = r
```

`overflowYield(acc, n) = { floor((acc + n) / 200), (acc + n) mod 200 }`, a **pure function** (system 3 F5). This system is the sole writer, and **writes exactly once per overflow event**.

> **Why an integer accumulator is mandatory.** A float `0.005` produces non-reproducible rounding after a `structuredClone` round-trip (concept line 526). An integer accumulator makes `n=200` exactly 1.

**R3 — Pricing by provenance: only "picked up this session" counts as 1.0.**

`provenance` is derived from `pickedAt` (owned by system 19): picked up within this session = `thisSession` → 1.0/item; still in the bag across a return = `carriedOver` → through the overflow accumulator (0.005/item).

> **This is Pillar 6's mechanical core, not a detail.** Without this rule, each return's 60 manually dismantled items earn 60 essence, and a 120 purchase takes about 2 traversals (system 3 has quantified this). With it, those 60 items count at 0.005 = 0.3 essence, so the passive side returns to 0.6375/traversal and active stays at 157×.

**R4 — Upgrade: writes `spec.kBoost`, widening the `k` cap and the pool tier only, never the PEN cap.**

```
FORGE_UPGRADE_COST = 120
```

One upgrade writes `spec.kBoost += 1` on **an item the player already owns**. Effects:

| Widened | Widened? |
|---|---|
| `k` cap (+1) | ✅ |
| Affix-pool tier (+1) | ✅ |
| **PEN point cap** | ❌ **unchanged** |

**`rarity` is not modified.** `rarity` is an input to system 3's F4 hash, so changing it would re-roll the whole item into another shape — precisely the random reroll concept line 585 forbids. `kBoost` is an overlay increment; neither `affixSeed` nor `rarity` moves, so **apart from the widened `k` cap, the rest of the derivation is identical**.

**The PEN cap does not rise with an upgrade** (user ruling, 2026-12-07). Deep penetration (90%) remains legendary-only and **reachable only by dropping**.

> **Why PEN is excluded specifically.** System 3 R4 binds the PEN cap to rarity: epic 6 points (48%), legendary 12 points (90%). If an essence upgrade raised PEN too, 90% penetration would become purchasable — and the value of penetration as a **shape difference** would be flattened by a price. Excluding it means essence can buy "more affix shapes" but not **the deepest one**.
>
> **`kBoost` is capped (at 3, because the `k` cap maxes out at 4).** And an upgrade **does not change rarity's own validation**: a rare item upgraded three times is still rare, just with `kBoost = 3`, able to roll k=4. This is the same philosophy as system 3 R4's "a legendary can roll exactly the same k=2 shape as a rare" — `k` is **options**, not power.

**R5 — Targeted affix purchase: the player specifies the allocation; no lottery.**

```
FORGE_SPEC_COST = 120

forgeSpec(item, alloc) -> item'
  require every attribute in item's slot pool (system 3 R7)
  require points >= 0 and integral
  require sum(points) == B == 24 (R5 must be fully spent)
  require |alloc| <= k_max(item) + (item.spec?.kBoost ?? 0)
  require alloc.PEN <= PEN_MAX_POINTS[item.rarity]  (R4's rarity binding; kBoost does not participate)
  item'.spec = { ...item.spec, alloc }
  return item'
```

The player specifies **which attributes, and how many points each**. **The result is deterministic; no RNG is called.**

> **This does not violate "no random reroll" (concept line 585).** That line forbids "pay to roll again" — a lottery rewards luck. Specification rewards **judgement**: the player must already know what shape they want. This is Pillar 4's mechanism, not a loophole.
>
> **Specification does not raise the `PEN` cap.** `PEN_MAX_POINTS[rarity]` is looked up from the original rarity and `kBoost` does not participate — so a rare item, even upgraded to `kBoost = 3`, still has PEN 0 points.

**R6 — The sink only acts on items already owned; it never produces new gear.**

Both upgrade and targeted purchase modify an item **in the bag or equipped**. **This system never creates a new `Item`** — that would become "trade essence for drops" and bypass the `lootBand` limits.

**R7 — This system is the sole writer of the `essence` slice.**

```
essence = { value: int, accumulator: int }   # accumulator in [0, 199]
```

| Field | Who writes | Who reads |
|---|---|---|
| `value` | **this system only** | systems 21, 25; system 3's price validation |
| `accumulator` | **this system only** | nobody (internal remainder) |

**Every other system may only read `value`.** This is the direct implementation of the ruling at system 3 line 410.

### States and Transitions

**This system owns one slice: `essence`.**

```
essence = { value: int, accumulator: int }   # value >= 0; accumulator in [0, 199]
```

| From | Event | To | Side effect |
|---|---|---|---|
| any | overflow of `n` items | accumulate | `{e,r} = overflowYield(acc,n)`; `value += e`; `accumulator = r` |
| any | manual dismantle of `n` this-session items | accumulate | `value += n × 1` (**does not pass through the accumulator** — 1.0 is an integer) |
| any | manual dismantle of `n` carried-over items | accumulate | **through the overflow channel**: `{e,r} = overflowYield(acc,n)` (0.005/item) |
| any | upgrade (pay 120) | deduct | `value -= 120`; `item.spec.kBoost += 1` |
| any | targeted purchase (pay 120) | deduct | `value -= 120`; `item.spec.alloc = alloc` |
| any | `value < cost` at payment | **reject** | `insufficient-essence`, state unchanged |

**`accumulator` changes only on the overflow channel.** A manual dismantle of a this-session item is an integer 1.0 and does not touch the accumulator — otherwise one 1.0 dismantle would inexplicably push the remainder through 200.

> **An easy thing to get wrong: a manual dismantle of carried-over items must go through the accumulator, not `value += 0`.** It is not "no reward", it is "reward at 0.005" — so it shares the same accumulator as overflow events, which is what lets the remainder accumulate across events.

| State | When |
|---|---|
| `value = 0` | new save; or spent out |
| `accumulator = 199` | legal upper bound (one more item produces) |
| `value` has no upper bound | but constrained by price and yield rate, so it will not explode in practice |

### Interactions with Other Systems

**Upstream (2, both with GDDs)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **3** item-and-affix-model | **hard** | `overflowYield(acc,n)`, `manualDismantleValue(provenance)`; the `spec` field definition; `makeItem` | ✅ system 3 lines 177 / 410 / 504 already list this system and rule it the sole writer |
| **9** loot-and-auto-pickup | **hard** | drop output (this system's input item count) | ✅ system 9 already lists it |

**Downstream (4, none with a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **19** bag-cap | **hard** | overflow events trigger this system; `pickedAt` determines `provenance` |
| **21** return-summary-panel | **hard** | `essence.value` (the panel must give a scalar; concept line 588) |
| **25** vue-panels | **soft** | dismantle/upgrade/targeted UI |
| **8** equipment-and-statblock | **soft** | upgraded/targeted items enter `submittedBuild` |

**Called alongside (not a dependency)**:

| System | Interface | Status |
|---|---|---|
| **18** offline-simulation | calls this system inside the C-3 chain to settle overflow | ⚠ 18 undesigned |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unfulfilled |
|---|---|
| System 3's `overflowYield` must be pure and return only increment and remainder | double counting — the same `n` recorded twice |
| System 3's `spec` must not enter the hash | a specification would change the item's identity |
| System 9 must not write `essence` itself | two writers, corrupted balance |

**What this system requires of downstream**:

| Obligation | If unfulfilled |
|---|---|
| System 19 must pass `n` and `provenance` correctly on overflow | carried-over items dismantled at 1.0; Pillar 6's hole reopens |
| System 18 must call exactly once | double counting |
| System 21 must display `value` rather than accumulating its own | two balances |

**What this system explicitly does not do**: count levels (→ 7), compose attributes (→ 5), derive shapes (→ 3), roll drops (→ 9), manage bag capacity (→ 19), assemble loadouts (→ 8).

## Formulas

### F1 — Overflow output and the accumulator

The `overflowYield` formula is defined as:

```
overflowYield(acc, n) = { essence: floor((acc + n) / OVERFLOW_BATCH), remainder: (acc + n) mod OVERFLOW_BATCH }
```

**This system is the only caller that writes back.** The formula itself belongs to system 3 F5 (pure); this system holds only the final `OVERFLOW_BATCH = 200`.

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `acc` | int | 0 … 199 | `essence.accumulator` | the previous remainder |
| `n` | int | ≥ 0 | system 19 | items going through the overflow channel this time |
| `OVERFLOW_BATCH` | int | 200 | constant (this system) | 1 recorded per 200 items |

**Output Range:** essence `0 … floor((199+n)/200)`; remainder `0 … 199`.
**Example:** `acc = 0, n = 2110` → `{essence: 10, remainder: 110}` (one day at steady state).

**Boundaries:**

| Input | Result |
|---|---|
| `(0, 0)` | `{0, 0}` |
| `(0, 199)` | `{0, 199}` |
| `(0, 200)` | `{1, 0}` |
| `(150, 30)` then `(180, 30)` | `{0,180}` then `{1,10}` → total **1**, not 2 |
| `(110, 2110)` | `{11, 20}` |

**Invariants:** the remainder always lies in `[0,199]`; same input, same output; **the total output of a sequence of `n` equals passing the same total at once** (which is the point of an integer accumulator).

### F2 — Steady state and the active/passive ratio

> **Basis (W-23/24 recompute, 2026-12-28): per traversal, not per day.** System 9 retired every /day figure — one traversal is 15 floors, `canWalk` is monotonic, there is no re-run, so "no steady-state daily economy" (9's X12). Baseline: **187.5 items per traversal / 10 walking hours** (9 R3).

The `essenceRate` formula is defined as:

```
n_passive        = perTraversalGenerated − bagCapacity       # everything that goes down the 0.005 channel
passivePerTraversal = n_passive / OVERFLOW_BATCH
activePerTraversal  = ACTIVE_ITEMS_PER_SESSION × (WALK_HOURS / SESSION_HOURS)
traversalsPerPurchase = PURCHASE_COST / passivePerTraversal
sessionsPerPurchase   = PURCHASE_COST / ACTIVE_ITEMS_PER_SESSION
ratio = activePerTraversal / passivePerTraversal
```

**Variables:**

| Variable | Type | Value | Source | Description |
|---|---|---|---|---|
| `perTraversalGenerated` | int | **187.5** | system 9 R3 (50×1.0+50×1.25+50×1.5) | items per traversal |
| `bagCapacity` | int | 60 | system 19 | bag cap (bag starts empty) |
| `n_passive` | int | **127.5** | calculated | overflow + `filteredOut` (C-4: both go through the same accumulator) |
| `OVERFLOW_BATCH` | int | 200 | constant (this system) | 1 essence per 200 items |
| `ACTIVE_ITEMS_PER_SESSION` | int | ~20 | concept line 522 | items picked up in one 2 h session |
| `WALK_HOURS` / `SESSION_HOURS` | int | 10 / 2 | system 9 / concept | traversal length / session length |
| `PURCHASE_COST` | int | 120 | constant (this system) | one upgrade or one targeted purchase |

**Output Range:** `passivePerTraversal = 0.6375`; `passivePerHour = 0.06375`; `activePerTraversal = 100` (= 10/h); `traversalsPerPurchase = 188`; `sessionsPerPurchase = 6`; `ratio = 157×`.

**Example:** 120 / 0.6375 = **188 traversals** passive; 120 / 20 = **6 sessions** (about 12 h) active. A traversal is 10 walking hours, so 188 traversals is **walking time**; calendar time is longer because offline gain is capped at 6 h/day.

**Boundaries:**

| Input | Result |
|---|---|
| passive (pure waiting) | **188 traversals** (10 walking hours each) |
| active (2 h session) | 6 sessions = 12 h |
| **active efficiency vs passive efficiency** | 10.0/h vs **0.06375/h** = **157×** |
| bag empty at start (traversal 0) | same — `n_passive` is always 127.5 (60 bagged items do not count at 0.005), **no "bigger first day" branch** |

**Invariant:** active efficiency is always more than an order of magnitude above passive (currently **157×**); if that ratio falls below 5×, Pillar 6 fails in practice.

> **157× is this system's only "design proof".** The concept uses "active far above waiting" to argue Pillar 6 holds in practice; system 3 uses it to show "priced by provenance" cannot be omitted. Any price change must recompute it. **Sensitivity (recomputed):** `PURCHASE_COST` at 60 or 240 leaves the ratio **completely unchanged** (the price scales both sides). **Only `OVERFLOW_BATCH` moves it** (larger batch = less passive = higher ratio): 400 → 314×, 200 → 157×, 100 → 78×, 50 → 39×.
>
> **Relationship to 19's ~94× (W-24).** **Same formula, different active-side assumption**: this system uses "20 items per 2 h session" → 10/h → **157×**; 19 uses "dismantle a full bag per traversal" → 6/h → **94×**. Both use the correct 127.5/traversal passive side (0.06375/h). **The old 23× is dead** because it used 2,110 items/day (passive 0.440/h, 6.9× too high). Stage A measures `ACTIVE_ITEMS_PER_SESSION` and picks one (OQ1).
>
> **The old "70.5/day / 1.7 days" hole (new basis).** If carried-over items were also dismantled at 1.0, one traversal's 60 items = 60 essence against a passive 0.6375 — the active channel would be 94× not 157×, but more importantly the "waiting" side's 127.5 items should only give 0.6375 while being paid 1.0 → **passive income inflated ~94×**, and Pillar 6 fails. This is the quantified form of why pricing by provenance cannot be omitted.

### F3 — The upgraded `k` cap

The `effectiveKMax` formula is defined as:

```
effectiveKMax(item) = min(4, K_MAX[item.rarity] + (item.spec?.kBoost ?? 0))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `K_MAX[rarity]` | int | common 1 / rare 2 / epic 3 / legendary 4 | system 3 F4 | rarity → `k` cap |
| `kBoost` | int | 0 … 3 | `spec` (written by this system) | upgrade increment |

**Output Range:** 1 … 4.
**Example:** rare + `kBoost 1` → `min(4, 2+1) = 3` (can roll k=3).

**Boundaries:**

| Input | Result |
|---|---|
| common + 0 | 1 |
| rare + 1 | 3 |
| rare + 3 | `min(4, 5) = 4` (**clamped to 4**) |
| legendary + 3 | 4 (already the cap) |

**Invariants:** `effectiveKMax ≤ 4`; an upgrade **never changes** `PEN_MAX_POINTS` — a rare upgraded to `kBoost 3` still has PEN 0 points.

## Edge Cases

### E1 — A carried-over item dismantled manually and miscounted at 1.0

**If the player idles overnight, comes back, and manually dismantles the 60 items in the bag**: they are `carriedOver` and go **through the overflow channel** (0.005/item), not 1.0.

**Handling**: those 60 items yield `floor((acc+60)/200)`, typically 0 or 1. If miscounted at 1.0, one traversal = 60 essence — **~94×** the passive side (0.6375), reopening Pillar 6's hole (system 3 has quantified it).

**An AC must test this scenario directly**, because it is the place in this system most likely to be "helpfully written as 1.0".

### E2 — The player clears the bag before leaving

**If the player dismantles everything picked up this session before logging off**: it is `thisSession`, counted at 1.0, **legal**, and this is the **expected behaviour**.

**Handling**: this does not contradict E1 — what matters is **when the item was picked up**, not **when it is dismantled**. Picked up this session and dismantled this session = 1.0; picked up last session and dismantled this session = 0.005.

> **So "priced by provenance" does not rely on the player remembering to clear the bag.** System 3 line 142 states this plainly: when a player forgets to clear the bag, those items simply fall to 0.005 — they do not earn more because of the oversight.

### E3 — `accumulator` is exactly 199

**If `acc = 199` and one more item arrives**: `{essence: 1, remainder: 0}`.

**Handling**: a legal boundary, and it must be tested. It is also the UI state for "one more item to go" — if the interface shows "1 item away", that is true.

### E4 — Hover/preview consumes nothing

**If the player tries to specify a shape in the UI without paying**: **no state changes**. `forgeSpec` writes only when payment succeeds.

**Handling**: preview is pure. This matters in practice: players will try different allocations repeatedly to see the effect, and if every preview charged, the system would be unusable.

### E5 — Only one attribute fits

**If an item's slot pool cannot spread `B = 24` points given its `k` cap** (for example common has `k_max = 1`, so one attribute absorbs all 24): **legal** — `alloc` may contain a single attribute.

**Handling**: a single-attribute full allocation is a legal shape. System 3's `split` requires each share ≥ 1 and the sum to be 24; k=1 means all 24 points land on one attribute.

### E6 — PEN is still 0 after an upgrade

**If the player upgrades a rare weapon to `kBoost = 3`**: `effectiveKMax = 4`, but it **still has PEN 0 points**, because `PEN_MAX_POINTS[rare] = 0`.

**Handling**: **this is intentional** and is what the user ruled. The interface must state "an upgrade does not raise penetration" — otherwise a player will pay 120 expecting penetration and find none. This is the single item this system most needs the UI to make explicit.

### E7 — Insufficient balance at payment

**If `value < 120`**: **reject** (`insufficient-essence`), state unchanged, `spec` not written.

**Handling**: partial payment does not exist. If "pay half first" were allowed, `spec` would have an intermediate state with no corresponding persistent field.

### E8 — Upgrading the same item repeatedly

**If the player upgrades a rare three times in a row**: `kBoost = 3`, 360 essence total, and `effectiveKMax` clamps to 4.

**Handling**: legal, but **already at the cap**. A fourth upgrade must be rejected (`kboost-capped`) rather than charging and doing nothing — that is the most direct way this system could take the player's money for nothing.

## Dependencies

**Upstream (2, both with GDDs)**:

| System | Hard/soft | Interface | Bidirectional? |
|---|---|---|---|
| **3** item-and-affix-model | **hard** | `overflowYield`, `manualDismantleValue`; the `spec` definition; `makeItem` | ✅ system 3 lines 177 / 410 / 504 already list this system and rule it the sole writer |
| **9** loot-and-auto-pickup | **hard** | the count of drop output | ✅ system 9 already lists it |

**Downstream (4, none with a GDD)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **19** bag-cap | **hard** | overflow events; `pickedAt` determines `provenance` |
| **21** return-summary-panel | **hard** | `essence.value` |
| **25** vue-panels | **soft** | dismantle/upgrade/targeted UI |
| **8** equipment-and-statblock | **soft** | modified items enter `submittedBuild` |

**Called alongside (not a dependency)**:

| System | Interface | Status |
|---|---|---|
| **18** offline-simulation | settles overflow inside the C-3 chain | ⚠ 18 undesigned |

**What this system requires of upstream (reverse obligations)**:

| Obligation | If unfulfilled |
|---|---|
| System 3's `overflowYield` must be pure and return only increment and remainder | double counting |
| System 3's `spec` must not enter the hash | a specification would change the item's identity |
| System 9 must not write `essence` itself | two writers, corrupted balance |

**What this system requires of downstream**:

| Obligation | If unfulfilled |
|---|---|
| System 19 must pass `n` and `provenance` correctly | carried-over items dismantled at 1.0; Pillar 6's hole reopens |
| System 18 must call exactly once | double counting |
| System 21 must display `value` rather than accumulating its own | two balances |
| System 25 must state "an upgrade does not raise penetration" | the player pays and gets nothing |

**What this system explicitly does not do**: count levels (→ 7), compose attributes (→ 5), derive shapes (→ 3), roll drops (→ 9), manage bag capacity (→ 19), assemble loadouts (→ 8).

## Tuning Knobs

**This system has 4 real knobs.**

| Knob | Current | Source | Safe range | If raised | If lowered |
|---|---|---|---|---|---|
| `OVERFLOW_BATCH` | **200** | this system | **100–400** | passive yield lower, ratio higher (400 → 314×); the ladder gives feedback too rarely | ratio falls (100 → 78×, 50 → 39×); **at ≤50 Pillar 6 fails in practice** |
| `MANUAL_DISMANTLE_THIS_SESSION` | **1** | this system | 1–3 | active side stronger, ratio rises | active side weaker, players stop dismantling manually |
| `PURCHASE_COST` | **120** | this system | 60–360 | longer saving, stronger "spend now vs save" hesitation | purchases too frequent, `spec` loses weight |
| `MAX_KBOOST` | **3** | this system | 0–3 | lets a rare climb all the way to k=4 | 0 = upgrades do not exist (deletes half the sink) |

**Values that are not knobs**:

| Value | Attribute | Why not a knob |
|---|---|---|
| Flat pricing | frozen by system 3 R8 | pricing by shape would turn dismantling into a second judgement layer |
| Priced by provenance | Pillar 6's mechanism | remove it and passive income ×94, the hole reopens |
| Integer accumulator | reproducibility requirement | floats break the `structuredClone` round-trip |
| Upgrade does not raise PEN | user ruling | raising it makes deep penetration purchasable |
| This system is the sole writer | system 3 line 410 | two writers = two balances |

**Knob interactions**:

| Pair | Interaction |
|---|---|
| **`OVERFLOW_BATCH` ↔ Pillar 6** | It is the **only** knob that moves the active/passive ratio (recomputed: 400→314×, 200→157×, 100→78×, 50→39×). No change to `PURCHASE_COST` moves it at all. |
| **`PURCHASE_COST` ↔ concept line 68** | The concept requires the player to hesitate between "spend now" and "save for later". Set the cost too low and that hesitation disappears. |
| **`MAX_KBOOST` ↔ system 3 R4** | `kBoost` lets low rarity reach a high `k`, but **never a high PEN** — these two must be read together, or one will mistakenly think an upgrade substitutes for legendary. |
| **`MANUAL_DISMANTLE_THIS_SESSION` ↔ E1** | Raising this value affects **this-session** items only; carried-over items always go through 0.005. |

**Calibration table** (recheck after changing any knob):

| Duration | Items/essence | Source |
|---|---|---|
| 8 h passive | `703 items → floor(703/200) = 3` essence + 103 remainder | concept derivation |
| one-traversal passive | `0.6375` | system 9 R3 (187.5 items) |
| one 2 h active session | `≈20` | concept line 522 |
| 120 purchase (passive) | **188 traversals** | F2 (walking time, not calendar days) |
| 120 purchase (active) | **6 sessions ≈ 12 h** | concept line 522 |
| active/passive ratio | **157×** (94× on 19's basis) | F2 / 19 |

## Visual/Audio Requirements

**This system has direct audiovisual output** — dismantling and forging are things the player clicks.

| Element | Requirement | Owner |
|---|---|---|
| essence balance | always-visible scalar (concept line 588: the panel must give a scalar) | 21 / 25 |
| overflow accumulator progress | **must not display** a "N items to go" urgency effect | — |
| dismantle feedback | item disappears, essence number ticks up | 25 |
| upgraded-item marker | items with `kBoost > 0` must be visibly "upgraded" | 23 / 25 |
| specified-shape preview | shows the derived result, and **explicitly labels "an upgrade does not raise penetration"** | 25 |

**Forbidden audiovisual behaviour**: **no "essence nearly enough" flashing**. This system rewards judgement, not waiting — an urgency effect would make players feel that waiting is valuable, and Pillar 6 says it is not.

**Sound**: dismantle and forge SFX belong to `sound-designer`.

## Game Feel

**Partially applicable.** `Category: Economy`; there is input response (dismantle, forge), but nothing real-time.

"Feel" here means **clarity of decision**: the player should see at a glance "how far I am from being able to change this one". If it takes three screens to find out, the system is unusable.

**Not applicable**: no failure state and no moment requiring reaction. "Dismantled the wrong thing" does not exist — dismantling is flat, and reshaping cannot make an item worse.

## UI Requirements

| Consumer | Reads | Displays |
|---|---|---|
| **21** return-summary-panel | `essence.value` | "this return: +3 essence" |
| **25** vue-panels | `value`, item `spec` | balance, dismantle, upgrade, targeted-purchase UI |

**Required UI behaviour**:

1. **Balance always visible**
2. **"An upgrade does not raise penetration" must be explicit** (E6 — otherwise the player pays and gets nothing)
3. **Preview the derived result when specifying** (E4)
4. **Grey out the button at the `kBoost` cap** (E8 — avoid charging for nothing)

**Forbidden UI behaviour**:

1. **Must not show accumulator urgency progress** (Pillar 6)
2. **Must not recommend "which one to dismantle"** — dismantling must stay low-friction and must not become a second judgement layer
3. **Must not show "idle N more hours for 120"** — that is an interface that rewards waiting

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `item-and-affix-model.md` R1/R2 | **landed (2026-12-07)**: `Item` gains optional fifth field `spec = {alloc, kBoost?}`; `deriveAffixes` takes a fifth parameter; `spec` does not enter the hash; four-field legacy saves stay bit-compatible | ✅ changed this session (both languages) |
| **X2** | `item-and-affix-model.md` AC3 / AC23 / OQ4 | **landed**: AC3 becomes "four required + one optional"; AC23's signature gains `spec?`; OQ4 marked "partially resolved — the fifth field has happened" | ✅ changed this session |
| **X3** | `equipment-and-statblock.md` (4 places) | **landed**: `deriveAffixes` signature gains `spec?`; "four fields" wording becomes "four required + optional `spec`" | ✅ changed this session |
| **X4** | `state-envelope-and-migrations.md` | `bag`'s `items[]` may now be five-field — **the byte budget needs recomputing** (~4.3 → ~4.7 KB) | ⚠ to confirm; the envelope does not hardcode a byte count, but system 19's cap derivation used "about 68 code units/item" |
| **X5** | `game-concept.md` line 585 | "upgrade / targeted affix purchase" is defined for the first time: upgrade = `kBoost` (**no PEN**); targeted = player-specified `alloc` (deterministic, not a reroll) | ✅ this file is the definition site |

### Values this system cites from other documents

| Document | Section / line | Cited content |
|---|---|---|
| `game-concept.md` | 55 / 88 | essence is part of "how you build is the player's business" ← fantasy |
| `game-concept.md` | 68 | "spend now vs save for something better later" ← the price must make one hesitate |
| `game-concept.md` | 78 | dismantled drops → essence, the only convertible resource ← positioning |
| `game-concept.md` | 182 | the rationale for free respec (single-player, no currency) ← contrasts with this system's paid sink |
| `game-concept.md` | 390 / 514 | 2,110 items/day is a **toy-run measurement** (quota argument only), **not an economic basis**; the basis is now 187.5 items/traversal (system 9 R3) |
| `game-concept.md` | 513 / 521–524 | 0.005 / 1.0 / 120 (price unchanged); days and ratio recomputed under W-24, concept side still to sync |
| `game-concept.md` | 526 | integer accumulator, floats forbidden ← R2 |
| `game-concept.md` | 585 | "upgrade / targeted affix purchase, no random reroll" ← R4 / R5 |
| `game-concept.md` | 588 | the panel must give a scalar ← UI |
| `game-concept.md` | 676 | boss chests and essence are the only paths past a wall ← the sink's positioning |
| `item-and-affix-model.md` | R8 / F5 | flat pricing + by provenance ← R1 |
| `item-and-affix-model.md` | 410 | this system is the sole writer of `essence.value` / `accumulator` ← R7 |
| `item-and-affix-model.md` | 142 | the quantification of pricing by provenance (misfiled at 1.0 → passive ×94) ← R3 / E1 |
| `item-and-affix-model.md` | 418 | now per-traversal under W-24 ← F2 |
| `item-and-affix-model.md` | F4 / 296–305 | `rarity` is a hash input ← **why R4 must not change `rarity`** |
| `item-and-affix-model.md` | R4 | `PEN_MAX_POINTS = [0,0,6,12]` ← R4 / R5's caps |
| `item-and-affix-model.md` | R5 | the allocation must sum to exactly 24 ← R5's validation |
| `state-envelope-and-migrations.md` | 257 | the `essence` slice = `value`, `accumulator`, owned by this system ← R7 |

### Four clarifications that must be stated (to prevent misreading)

**① An upgrade must not change `rarity`.** `rarity` is a hash input, so changing it would **re-roll the whole item** — the random reroll the concept forbids. So an upgrade writes `spec.kBoost` and leaves `rarity` alone.

**② An upgrade does not raise penetration.** `kBoost` widens only `k` and the pool tier; `PEN_MAX_POINTS` is looked up from the original `rarity`. A rare upgraded to `kBoost 3` still has PEN 0 points.

**③ Carried-over items must go through the overflow channel.** It is not merely "manual vs overflow" — otherwise idled items could also be dismantled at 1.0, and Pillar 6's hole reopens.

**④ This system is the sole writer.** System 3's `overflowYield` is a pure function; only this system writes `value` and `accumulator`.

### Reverse premises: obligations this system imposes on downstream

| Obligation | Consequence if unfulfilled |
|---|---|
| System 19 must pass `provenance` correctly | Pillar 6's hole reopens |
| System 18 must call exactly once | double counting |
| System 25 must state "an upgrade does not raise penetration" | the player pays and gets nothing |
| System 25 must not show accumulator urgency progress | makes players feel that waiting is valuable |

## Acceptance Criteria

Every criterion can be verified independently by QA. **The literals below were computed in Python on 2026-12-07.**

### Group A — Overflow and the accumulator (F1, R2)

| # | Assertion | How verified |
|---|---|---|
| **AC1** | `(0, 0)` → `{0, 0}` | boundary |
| **AC2** | `(0, 199)` → `{0, 199}` | boundary |
| **AC3** | `(0, 200)` → `{1, 0}` | boundary |
| **AC4** | `(150, 30)` then `(180, 30)` → total **1**, not 2 | single-writer check |
| **AC5** | `(110, 2110)` → `{11, 20}` | literal |
| **AC6** | the total output of a sequence of `n` equals passing the same total at once | invariant |
| **AC7** | the remainder always lies in `[0, 199]` | type |
| **AC8** | the source contains no floating-point `0.005` arithmetic (integer division and modulus only) | `grep` |

### Group B — Pricing by provenance (R3, E1)

| # | Assertion | How verified |
|---|---|---|
| **AC9** | `thisSession` item → 1.0/item | literal |
| **AC10** | `carriedOver` item → **through the accumulator** (0.005/item), not 1.0 | literal |
| **AC11** | miscounting 60 carried-over items at 1.0 yields ~94× the passive side (0.6375/traversal) — **the regression test must pin that it is not 1.0** | E1 |
| **AC12** | picked up this session, dismantled this session → 1.0 (E2) | literal |

### Group C — The sink (R4, R5, F3)

| # | Assertion | How verified |
|---|---|---|
| **AC13** | rare + `kBoost 1` → `effectiveKMax = 3` | literal |
| **AC14** | rare + `kBoost 3` → `min(4, 5) = 4` | clamp |
| **AC15** | **`PEN_MAX_POINTS` unchanged after an upgrade** (rare upgraded to kBoost 3 still PEN 0) | literal (critical) |
| **AC16** | an upgrade **does not modify `rarity` or `affixSeed`** | literal |
| **AC17** | `alloc` points summing to anything but 24 → reject | validation |
| **AC18** | `alloc` containing an attribute outside the slot pool → reject | validation |
| **AC19** | `alloc` with more attributes than `effectiveKMax` → reject | validation |
| **AC20** | `alloc.PEN` > `PEN_MAX_POINTS[rarity]` → reject (**`kBoost` does not participate**) | validation |
| **AC21** | insufficient balance → reject `insufficient-essence`, `spec` not written | boundary |
| **AC22** | upgrading when `kBoost` is already 3 → reject `kboost-capped`, **no deduction** | E8 |
| **AC23** | preview changes no state (no deduction, no `spec` write) | E4 |

### Group D — Derivation and migration (R1/R2 via system 3)

| # | Assertion | How verified |
|---|---|---|
| **AC24** | with `spec` omitted, the derived result is **bit-identical** to the previous version | migration safety |
| **AC25** | `spec` **does not enter** the hash (same `affixSeed`, different `spec` → same base shape, different allocation) | literal |
| **AC26** | an item with `spec` still has **no affix array** | storage shape |
| **AC27** | a rare item is still `rarity: 'rare'` after upgrading | complements AC16 |

### Group E — Writers and contracts

| # | Assertion | How verified |
|---|---|---|
| **AC28** | only this system writes `essence.value` / `accumulator` in the source | `grep` |
| **AC29** | this system calls no `Math.random` / `Date.now` / RNG | `grep` |
| **AC30** | same input always yields the same output | purity |
| **AC31** | this system creates no new `Item` (only modifies existing ones) | `grep` + review |

### Explicitly not acceptance-tested

| Not done | Reason |
|---|---|
| levels and XP | owned by system 7 |
| attribute composition | owned by system 5 |
| slot-pool validation beyond what is declared (the pool itself) | the pool is system 3 R7 |
| drop probabilities | owned by system 9 |
| bag capacity | owned by system 19 |

> **AC15 and AC25 are this system's two most important criteria.** AC15 pins "an upgrade does not raise penetration" — the user's ruling, and the thing most likely to be "helpfully raised along with everything else" during implementation. AC25 pins "`spec` does not enter the hash" — if it did, one specification would change the item's whole identity, which is a reroll in disguise.

## Open Questions

| # | Question | Blocks | Answerable when |
|---|---|---|---|
| **OQ1** | **`ACTIVE_ITEMS_PER_SESSION = 20` is a concept estimate, not a measurement.** The 157× ratio depends entirely on it. If the measurement is 10, the ratio falls to 78×; if 40, it rises to 314×. **It is also the only source of the 13 (157×) vs 19 (94×) divergence** — pick one after measuring. | whether Pillar 6 holds in practice | Stage A measurement |
| **OQ2** | **Does `spec`'s byte budget need re-deriving for system 19?** System 19's bag-cap derivation used "about 68 code units/item"; it is now ~74 (unspecified) / ~124 (specified). A 60-slot bag is still 4.7 KB, which **looks fine**, but it has not been formally recomputed. | system 19's cap argument | when system 19 is designed (X4) |
| **OQ3** | **Should upgrading have a rarity ceiling beyond the count cap (`MAX_KBOOST = 3`)?** Currently a rare upgraded three times equals a legendary's `k` options but costs 360 instead of a drop. Does that make "upgrade to k=4" cheaper than "find a legendary"? | the economy of loot hunting vs building | Stage A |
| **OQ4** | **`PURCHASE_COST` is the same 120 for upgrade and targeted purchase.** They are worth different things (an upgrade permanently widens a cap; a targeted purchase changes one allocation), so one price may be wrong. | the relative value of the two sinks | Stage A |
| **OQ5** | **After an item is dismantled, does `spec` affect dismantle value?** Under R1 it is flat (shape-blind), so `spec` **should not** matter — but an item that cost 120 to forge dismantling for 1.0 is a clear loss. Should there be a partial refund? | whether the player is punished for experimenting | Stage A |

**Three things that are not open questions**:

- **An upgrade does not raise penetration** — user ruling, 2026-12-07.
- **Targeted purchase = player-specified allocation, not a lottery** — user ruling, 2026-12-07.
- **`spec` is an optional fifth field** — user ruling, 2026-12-07 (already landed in system 3).

> **OQ5 is a real player-experience risk, not a detail.** A player forges an item for 120 and dismantles it for 1.0 — that is not a numbers bug but **behavioural punishment**: it teaches the player "do not experiment". And Pillar 4 depends on the player experimenting. That number needs a real player to validate it in Stage A, rather than me setting a refund rate here.
