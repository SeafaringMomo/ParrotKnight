# 19 Bag Cap and Overflow (bag-cap)

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: user + economy-designer (lens) / systems-designer (lens)
> **Last Updated**: 2026-12-09
> **Last Verified**: 2026-12-09
> **Implements Pillar**: Pillar 6 (grinding cannot help), Pillar 4 (your build is the answer), Pillar 1 (death is not the cost, retreat is)

## Summary

`bag-cap` owns the 60-slot bag: its capacity, the admit decision, what happens on overflow, and each item's `pickedAt`. When the bag is full it **evicts nothing** — the incoming item goes straight to overflow and system 13 converts it to essence at 0.005/item. It exists so the save stays bounded (system 1's quota threshold) and so "idling makes you stronger" is physically impossible (Pillar 6).

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `13 essence-and-dismantle`, `3 item-and-affix-model`, `1 state-envelope`, `20 save-persistence` (undesigned); downstream `9 loot`, `11 chest`, `8 equipment`, `18 offline-simulation`

## Overview

**19 bag-cap** owns the act of "an item entering the bag": its 60-slot capacity, the admit decision, the overflow handling once the bag is full, and every item's `pickedAt` (provenance).

It **does not** decide content — what drops is system 9's, what a chest holds is system 11's, what an item looks like is system 3's, what overflow is worth is system 13's. It answers three questions only: **will it fit**, **what happens when it does not**, and **when was this picked up**.

It exists because of two things that break otherwise.

**First (engineering).** Unbounded, a 7-day absence produces 14,774 items and the save grows to 19.45% of quota in UTF-16 code units (39% if the browser counts bytes) — and a failed `localStorage` write is an uncaught `QuotaExceededError` in most code, so the player believes it saved when it did not. System 1's `save_quota_ratio` quantifies this and states plainly that **the bag cap (system 19) is the enforcer of that constraint; system 1 only makes it measurable**.

**Second (design).** A cap of 60 creates a pure flow **that depends only on elapsed time** — about 2,050 overflow items per day, whether or not the player is playing. Any positive overflow yield lets "idling makes you stronger" back in, and Pillar 6 forbids that outright. So overflow is not deletion but **conversion**: 0.005/item into system 13's integer accumulator (1 essence per 200 items, remainder preserved across sessions), an order of magnitude less efficient than manual dismantling.

The third thing is what it must **explicitly not do**: the eviction order **may not depend on shape**. System 3's whole argument is that there is no global shape ranking. If this system evicted "the worst shape", it would systematically delete the item Pillar 4 cares most about — the band-0 k=1 all-HP **common**, which is precisely the answer to Boss 5's survival wall (`item-and-affix-model.md:477`: on an extreme-armour target, common beats legendary, true and intentional).

> **Effort correction**: the index lists this system as **S**. It actually has to land X6 (the `bag` slice to v3 carrying `filterPresets`' five integer fields), X13 (eviction order), system 13's OQ2 (byte budget with `spec`), the dedupe ownership (system 3 line 487 hands it here), and `provenance`'s decision boundary all at once — **treat it as M**. The index is corrected.

## Player Fantasy

**The moment.** Halfway through a traversal the bag's 60 slots fill. More drops follow and do not fit. What the player sees at the end of the traversal is not "you lost 37 items" but "127 overflowed → +0.64 essence". **Nothing disappears silently.**

**What this fantasy promises**: anything judged unable to fit comes back as *something* — less, but **always positive**. The player never has to break off mid-encounter to clear the bag, and never has to interrupt the walk for fear of missing out. The system closes the door for them, but **swallows nothing**.

**What it does not promise**:

- It does **not** promise "you get everything". 60 is 60; the order-of-magnitude gap on the overflow channel is **deliberate** (Pillar 6).
- It does **not** promise "the bag decides for you". System 9's Player Fantasy already puts the judgement on the **filter** ("which ones reach my eyes is my call"). A second layer of "which 60 are worth carrying back" would invite exactly the judgement system 9 just refused — and it would happen at the moment the player has the **least** information (mid-encounter).
- It does **not** promise "a full bag is harmless". The player should know a full bag costs — **it costs efficiency, not items**.

**Pillar cited**: Pillar 1, "death is not the cost, retreat is". The concept's phrasing is that failure brings a **retreat**, not a **deduction**. This system extends that to the most mundane place of all: **full is not lost**.

**What this fantasy demands of the rest of the design** (three conditions; lose one and it collapses):

1. **Overflow must always convert, never silently discard.** One path that `splice`s an item on a full bag without accounting for it makes the fantasy a lie. This is the acceptance criterion most worth defending.
2. **Overflow efficiency must be low but non-zero.** Zero reduces the bag to a pure blow-off valve (an explicit reading the concept rejects at line 517); too high and idling buys strength.
3. **The admit decision must be invisibly consistent.** Same `seed`, same drops, same filter — the second run must fill the bag item for item identically. Otherwise "nothing was lost" becomes "nothing was lost *this time*".

**Adjacency to Pillar 4** (must be written into the rules or an implementer will add a layer by default): Pillar 4 and this fantasy both talk about "choice". The boundary is that Pillar 4's choice is **what to wear**, this system's "choice" is **what enters the bag**, and that is already carried by system 9's filter. **This system adds no further layer.**

**Tone check**: this project ("Dungeon Walker") is restrained and unglamorous. So the moment says "nothing disappears silently", never "your adventure is never wasted" — the latter is the wrong register.

## Detailed Design

### Core Rules

**R1 — Capacity is 60, and it is checked in exactly one place.**

`capacity = 60`. The capacity check **happens only when an item arrives** (a drop from system 9, a chess product from system 11). That is the only entry point.

**R2 — Arrival: if it fits it goes in; if not it overflows. Nothing is evicted.**

```
admit(item) ->
  if items.length < capacity:  push(item); return { admitted: 1, overflowed: 0 }
  else:                        return { admitted: 0, overflowed: 1 }
```

No FIFO, no "push out the lowest rarity", no eviction order. **The bag holds only what the player put there, and only the player (equipping, dismantling, discarding) takes anything out.**

> **This ruling dissolves X13.** System 3 line 497's suggested order (lowest rarity → smallest `affixSeed` → oldest) **no longer needs to exist** — not because it was wrong, but because **there is no eviction**. That is a stronger resolution than picking a safe order: any shape-based eviction deletes Boss 5's answer; with no eviction there is no such path at all.

> **The cost must be written down (economy-designer).** No eviction means overflow is `max(0, passed − 60)`, about **127.5 items** per traversal. Switching to "admit and push out the oldest" pushes overflow towards 187.5 and **drops system 13's active/passive ratio from 94× to about 50×** (passive doubles → ratio halves), loosening Pillar 6 by half. R2 is a precondition for that ratio holding, not an implementation detail.

**R3 — Overflow: the count goes to system 13, written once per event.**

Overflow returns a **count**, not items. The caller passes `n` and `provenance` to system 13's `overflowYield(acc, n)`, **once per overflow event**.

This system **does not write** the `essence` slice — the sole writer of `essence.value` and `essence.accumulator` is system 13. A second writer double-counts.

**R4 — No dedupe. Two items identical in all four fields plus `spec` occupy two slots.**

Two bit-identical items are stored as two entries. Dedupe would reduce total dismantle value (two items worth 2.0 collapse to 1.0), contradicting the Player Fantasy's "nothing disappears"; and "same seed, same item" is system 3 R9's **reproducibility** requirement, not a licence to merge.

> **This returns a duty system 3 line 487 had handed here.** Its "this system does not dedupe (that is 19's job)" should read "19 explicitly does not dedupe" — recorded as **X1**, not silently rewritten in this file.

**R5 — `pickedAt` is a session identity; `provenance` is derived from it.**

Every item carries `pickedAt: int` (the session identity in force when it was picked up):

```
provenance = (item.pickedAt === currentSessionId) ? thisSession : carriedOver
```

- `thisSession` → manual dismantle at **1.0/item**
- `carriedOver` → the **0.005/item** integer accumulator

> **⚠ This system cannot obtain `currentSessionId` (X2).** The envelope's `session` slice (`lastSeenAt`) belongs to **system 20** (`state-envelope-and-migrations.md:125`), which is undesigned. This file only **declares the interface**; it does not invent a session concept of its own — the envelope's principle is one concept, one source. Until it lands, **degrade to all-`carriedOver`** (F4); do **not** approximate with `meta.savedAt`, which makes "refresh the page" a new session and lets a returning player dismantle 60 items at 1.0 each, **reopening Pillar 6's hole exactly** (system 13: passive income inflated ~94×). In the degraded state the active channel is temporarily off and the game remains playable — a deliberate trade, not an oversight.

**R6 — No RNG.**

This system is **last** in the C-3 chain (`6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`). It calls neither `allocEvent` nor `hash32`. Any random eviction or overflow choice would break C-3's reproducibility — R2's no-eviction rule guarantees this as well.

**R7 — The `bag` slice goes to v3 and is a plain object.**

```
{ items: Item[], capacity: 60, filterPresets: [FP, FP, FP] }

FP = { minRarity: 0..3, slots: 0..7, attrs: 0..63, minAttr: int, minValue: 0..24 }
```

- **Array → plain object**: the envelope's roundtrip guard rejects an array carrying a `capacity` property (`src/game/save/roundtrip.ts`; `tests/unit/state-envelope/codec.test.ts:475` asserts `{ok:false}` for exactly that shape). The registry still declares `version: 2`, shape `{items[], capacity}`.
- **`filterPresets` is read by system 9 but stored in this system's slice** — system 9 owns no slice (X3; this is system 9's X6). The three presets' index **is** `lootBand` (0/1/2), matching system 9 R5.
- **`minAttr` / `minValue`** are the numeric thresholds system 9's OQ4 ruling added (2026-12-09): `minAttr` is 0 or a single attribute bit, `minValue` a point floor of 0–24.
- **Migration**: `migrate: { 2: (raw) => ({ items: raw, capacity: 60, filterPresets: [PASS_ALL, PASS_ALL, PASS_ALL] }) }` — note v2's `raw` **is the array itself**, not `{items}`.

### States and Transitions

| State | Owner | This system's responsibility |
|---|---|---|
| Generated (bare data) | 9 drops / 11 chests | provides `admit` |
| **In the bag** | **19 (this system)** | writes `pickedAt`, tracks capacity |
| **Overflowed** | 19 decides → 13 prices | returns `n` and `provenance`; writes no essence |
| Equipped | 8 | not in the bag (another slice) |
| Dismantled | 13 | removed from the bag; this system does not price |
| Discarded | 25 (UI) | removed from the bag |

**The equip/swap net-zero invariant (answering system 8's OQ4/E2)**: equipping from the bag → −1; the replaced item returns to the bag → +1, **net 0**. Equipping into an empty slot → net −1. So **equipping never needs capacity**; it can never push the bag past 60 or trigger overflow, and the envelope's `bagSize ≤ 60` bound holds.

> System 8's OQ4 asks whether `parse` can verify that an `equipped` item is still in `bag`. **It cannot, and should not**: an equipped item is simply not in the bag (two states of one item, not two copies). That check can only live on the dismantle path — and dismantling an **equipped** item must unequip first, which system 8's R4 rejects.

### Interactions with Other Systems

| System | Direction | Interface | Bidirectional? |
|---|---|---|---|
| **3** item-and-affix-model | upstream | `Item` shape `{baseId, rarity, ilvl, affixSeed, spec?}`; **dedupe no longer here** (R4 / X1) | ⚠ needs its line 487 changed |
| **13** essence-and-dismantle | upstream (pricing) | this system passes `n` + `provenance`; it writes `essence` | ✅ its lines 199/394 list this system |
| **1** state-envelope | upstream (slice registry) | `bag` slice v3; this system is the owner | ⚠ needs the version bump (X3) |
| **20** save-persistence | **upstream (undesigned)** | `currentSessionId` (R5 / X2) | ❌ undesigned |
| **9** loot | **downstream** | reads `drops`, calls `admit`, gets `overflowed` | ✅ its AC33 was moved here |
| **11** chest | **downstream** | same | ✅ its lines 188/430 list this system |
| **8** equipment | both | the equip/swap net-zero invariant (States) | ✅ its line 327 lists this system |
| **18** offline-simulation | downstream | last in the C-3 chain, calls this system in order | ❌ undesigned |
| **21** return-summary | downstream | displays the overflow count | ❌ undesigned |
| **25** vue-panels | downstream | bag UI, discard | ❌ undesigned |

**This system explicitly does not**: roll drops (→9), roll chest contents (→11), construct items (→3), price essence (→13), **evict** (R2), **dedupe** (R4), burn RNG (R6).

## Formulas

### F1 — `admit`: pure, O(1)

```
admit(bag, item) -> { bag', admitted: 0|1, overflowed: 0|1 }

  if bag.items.length < bag.capacity:
      return { bag': { ...bag, items: [...bag.items, stamp(item)] }, admitted: 1, overflowed: 0 }
  else:
      return { bag': bag, admitted: 0, overflowed: 1 }

stamp(item) = { ...item, pickedAt: currentSessionId }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `bag` | object | `{items, capacity, filterPresets}` | `bag` slice v3 | unchanged; a new object is returned |
| `item` | object | system 3's `Item` | 9 / 11 | five fields (`spec` optional) |
| `bag.capacity` | int | 60 | `bag` slice | **read from the slice, never hardcoded** |
| `currentSessionId` | int | ≥ 0 | system 20 (X2) | session identity |
| `bag'` | object | as above | calculated | on the full path, **the same reference** as `bag` (no allocation) |

**Output range:** exactly one of `admitted` / `overflowed` is 1 and the other 0.
**Complexity:** `bag.items.length` is O(1); the full path copies nothing.
**Example:** a 60-item bag receiving item 61 → `{admitted: 0, overflowed: 1}`, `bag'` unchanged.

### F2 — Overflow throughput: the input to Pillar 6

```
perTraversalOverflow = perTraversalGenerated − capacity = 187.5 − 60 = 127.5
```

**Variables:**

| Variable | Value | Source |
|---|---|---|
| `perTraversalGenerated` | 187.5 | system 9 (`50×1.0 + 50×1.25 + 50×1.5`) |
| `capacity` | 60 | this system |
| `perTraversalOverflow` | **127.5** | calculated |

This 127.5 is system 13's `n`. `127.5 / OVERFLOW_BATCH(200) = 0.6375` essence per traversal — identical to system 9's E2.

> **Why this number is Pillar 6's switch.** `OVERFLOW_BATCH` is the only knob that moves the active/passive ratio (system 13, W-24 recompute; this system's basis 94×: 400→188×, 200→94×, 100→47×, 50→24×), and its **input `n` is produced here**. If R2 became "push out the oldest", `n` would approach 187.5 and the ratio would fall to about 50×. **This system's rules decide whether that 94× (157× on 13's basis) is real.**

### F3 — Save volume (re-deriving system 13's OQ2)

```
save_chars ≈ bagSize × item_chars + Σ_other        Σ_other ≈ 282 (measured)
ratio       = save_chars / QUOTA_CHARS             QUOTA_CHARS = 5,242,880 code units
```

| Item shape | `item_chars` | `save_chars` at 60 | `ratio` |
|---|---|---|---|
| No `spec` field (old formula, ~68) | ~68 | **4,362** | **0.083%** |
| `spec: null` (current `makeItem` default) | **~74** | **~4,722** | **0.090%** |
| `spec` specified (~+50 code units/item) | **~124** | **~7,722** | **0.147%** |

**Conclusion: the 60 cap sits far below the 1% acceptance threshold in all three shapes.** System 13's **OQ2 can close** — the worst case (all 60 items carrying `spec`) is still only **0.147%** of quota, and limited by the 120-essence price a real 15-floor run carries only 1–5 specified items, so the true value is near 0.090%.

**Boundary check:**

| `bagSize` | `K` | Holds? |
|---|---|---|
| 0 | `K = 1` | ✅ fixed overhead of 282 code units alone (0.0054%) |
| 60 (cap, worst shape) | `K = 2` | ✅ 0.147% < 1% |
| 61 | `K = 3` | **Unreachable** — R1/R2 guarantee `items.length ≤ 60` |

> **Unit discipline, per system 1's warning**: if a browser counts **bytes**, every ratio above **doubles** (0.294% worst case) and the conclusion is unchanged. Measure with a known-size string in each of the three target browsers before implementation.

### F4 — `provenance` decision

```
provenance(item, currentSessionId) = (item.pickedAt === currentSessionId) ? "thisSession" : "carriedOver"
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `item.pickedAt` | int \| undefined | ≥ 0 | written here | items migrated from v2 **have no such field** |
| `currentSessionId` | int | ≥ 0 | system 20 (X2) | |

**Output range:** one of two enum values.
**Boundaries:**

| Input | Result | Reason |
|---|---|---|
| `pickedAt === currentSessionId` | `thisSession` (1.0/item) | |
| `pickedAt !== currentSessionId` | `carriedOver` (0.005/item) | |
| `pickedAt === undefined` (old save) | **`carriedOver`** | **fail-closed**: give less rather than open a Pillar 6 hole |
| `currentSessionId` unavailable (X2 not landed) | **all degrade to `carriedOver`**, surfaced in UI | throwing would make the whole dismantle path unavailable; approximating would make a page refresh a new session. Degrading keeps the game playable and keeps Pillar 6's direction (less, not more) |

> Use `===`, not `==`: both are integers, but `==` makes `undefined == 0` true and would misclassify every migrated item as `thisSession` — exactly the case this fail-closed rule exists for.

## Edge Cases

| # | Case | Result |
|---|---|---|
| **E1** | Everything past item 61 in one drop batch | `admit` per item, accumulate `overflowed`; `overflowYield(acc, n)` called **once for the whole batch** |
| **E2** | A chest opened with a full bag, 10 products | all 10 overflowed, one accounting call; the chest is **not** wasted |
| **E3** | Equipping with a full bag | net-zero invariant: swap = net 0, empty slot = net −1. **Never triggers overflow** |
| **E4** | Dismantling an equipped item | system 8's R4 rejects first; this system is unaware |
| **E5** | The same item admitted twice | caller bug. Not detected (no unique id), but `items.length` still grows and capacity accounting stays correct |
| **E6** | Old v2 save (array) migrating | `migrate[2]` wraps the array as `{items: raw, capacity: 60, filterPresets: [ALL,ALL,ALL]}`; missing `pickedAt` → `carriedOver` (F4 fail-closed) |
| **E7** | `capacity` changed to a non-positive integer, or `items.length > capacity` | **load-time rejection** `bag-malformed` — not a crash at runtime |
| **E8** | `filterPresets` fewer or more than 3 | **load-time rejection** `bag-malformed` — system 9 R5 indexes by `lootBand` |
| **E9** | Player discards one item with a full bag | UI (25) removes first, bag drops to 59; the next `admit` fits |
| **E10** | Overflow occurring inside offline simulation (18) | called in C-3 order; this system does not distinguish online from offline, `sessionId` is the same in both |
| **E11** | A traversal ends with the bag still full (the player dismantled nothing) | **a normal state, not an error**. The next traversal's drops **all** overflow, `n = 187.5` rather than 127.5 — see the warning below |

> **E1's accounting discipline is the easiest thing to get wrong here.** System 13 repeatedly states "written once per overflow event". Calling `overflowYield` per item across a traversal's 127.5 items still produces the right total (it is additive) but causes **127 slice writes** — the save is written 127 times mid-traversal. The correct implementation **collects the count and calls once**.

> **E11 is not a hole, but it changes F2's number.** F2 assumes the bag starts empty (60 items do go in), so one traversal overflows **127.5** → 0.6375 essence. If the player carries a full bag across traversals, the next traversal's **entire** 187.5 overflows → **0.9375 essence**. That 0.9375 is **correct** and is not the double-count system 9's v4 removed: system 9's error was counting the 60 admitted items as both bagged and essence; here **no 60 items are admitted**, all 187.5 sit on the 0.005 channel, so no double count arises.
>
> It does mean system 13's re-derivation must use the **range 0.6375–0.9375**, not the single range 0.6375–0.77625 written in system 9's E2 — that upper bound covers only the "epic+ passes just 32.25" case and **excludes E11's full-overflow case**. **Recorded as X4.**

> **E7/E8 are load-time checks, not runtime.** The same pattern as system 9's `validateLootConfig`: bad data is rejected at `parse` time, not when the player's bag happens to fill. The envelope's `parse` runs per slice (`state-envelope-and-migrations.md:105`: a slice that is "an object but the wrong shape" like `{"bag": 42}` is rejected as `slice-malformed` there, rather than letting system 19 crash in its own code).

## Dependencies

**This system is the sole writer of the `bag` slice.** System 9 decides what drops, 11 what a chest holds, 8 what is equipped, 25 supplies the UI — but **only this system writes `items` / `capacity` / `filterPresets`**.

### Upstream (4)

| System | Hard/soft | What this system needs | Bidirectional? |
|---|---|---|---|
| **3** item-and-affix-model | **hard** | `Item` shape `{baseId, rarity, ilvl, affixSeed, spec?}`; `makeItem`'s construction contract | ⚠ **its line 487 must change** (dedupe no longer here, X1) |
| **13** essence-and-dismantle | **hard** | `overflowYield(acc, n)`, `OVERFLOW_BATCH = 200`, `manualDismantleValue(provenance)` | ✅ its lines 199 / 394 list this system |
| **1** state-envelope | **hard** | `bag` slice registration, slice version, `parse` contract, roundtrip guard | ⚠ **needs v3** (X3) |
| **20** save-persistence | **hard (undesigned)** | `currentSessionId` (R5 / X2) | ❌ **undesigned** |

### Downstream (6, all without GDDs)

| System | Hard/soft | What it reads |
|---|---|---|
| **9** loot-and-auto-pickup | **hard** | calls `admit`; gets `overflowed` (its AC33 moved here) |
| **11** chest-system | **hard** | same; chest products enter the bag |
| **8** equipment-and-statblock | **hard** | the equip/swap net-zero invariant; the old item returns to the bag |
| **18** offline-simulation | **hard** | last in the C-3 chain, called in order |
| **21** return-summary-panel | **soft** | displays the overflow count |
| **25** vue-panels | **soft** | bag UI, discard |

### What this system requires of upstream

| Obligation | If unmet |
|---|---|
| System 3 must accept "no dedupe" and withdraw line 487's hand-off | an implementer dedupes per system 3, total dismantle value falls, contradicting "nothing disappears" |
| System 13 must use `overflowYield` **once per event** | per-item calls cause 127 slice writes |
| System 1 must accept the `bag` slice v3 and `migrate[2]` | v2's array is silently treated as an object, indices flattened into keys |
| System 20 must provide `currentSessionId` | the only alternative is approximating with `savedAt` → refresh is a new session → Pillar 6's hole reopens |

### What this system requires of downstream

| Obligation | If unmet |
|---|---|
| 9 / 11 must hand overflow **counts in batches** to 13, not per item | double counting, or 127 slice writes |
| 9 / 11 must **not** write the `bag` slice themselves | two writers, capacity accounting corrupt |
| 8 must reject dismantling an **equipped** item (R4) | one item in two states |
| 18 must call this system in C-3 order | reproducibility breaks |
| 21 / 25 must **not** accumulate or price overflow themselves | two balances |

### This system explicitly does not

Roll drops (→9), roll chest contents (→11), construct items (→3), price essence (→13), **evict** (R2), **dedupe** (R4), burn RNG (R6), own the session concept (→20).

## Tuning Knobs

| Knob | Value | Owner | Safe range | Too low | Too high |
|---|---|---|---|---|---|
| `capacity` | **60** | this system | **30–120** | the bag fills too early, the player hits overflow constantly, "nothing was lost" becomes "it leaks" | passive essence income falls, the active/passive ratio distorts; the teaching moment disappears |
| `filterPresets` length | **3** | system 9 R5 | **fixed at 3** | bands 1/2 have no preset | no `lootBand` to map to |
| `UNIT_CHARS` (item code units) | ~68 / ~74 / ~124 | system 3 | observed, not a knob | — | — |

**There is really one knob: `capacity`.**

**Why 60.** Three constraints narrow onto it simultaneously:

1. **Pillar 6.** 60 is what makes one traversal overflow 127.5 items, which with `OVERFLOW_BATCH = 200` gives 0.6375 essence per traversal (F2). A larger bag overflows less and makes waiting less worthwhile — but also lets the player hoard more.
2. **System 1's quota threshold.** `bagSize ≤ 60 → ratio < 1%` is a number system 1 **wrote into its own acceptance criteria** (`state-envelope-and-migrations.md`, the `save_quota_ratio` boundary table), not one this system picked.
3. **System 13's price.** 120 essence per purchase. Capacity changes `n`, `n` changes passive output, passive output changes the time to a purchase.

**Safe-range derivation (a direct consequence of F2):**

| `capacity` | Overflow `n` per traversal | 0.005-channel essence/traversal | vs. 60 |
|---|---|---|---|
| 30 | 157.5 | 0.7875 | +24% passive income |
| **60** | **127.5** | **0.6375** | baseline |
| 120 | 67.5 | 0.3375 | −47% passive income |

**120 is the most dangerous boundary, and the argument runs counter to intuition.** Capacity 120 halves passive income while manual dismantling is unchanged (1.0 × 60 is still 60), so the active/passive ratio rises from ~94× to ~178× — which **looks** better for Pillar 6. It is not: once passive income falls to 0.34, the player's correct response is to **never dismantle anything** and keep the bag permanently full, so the 60-item 1.0 channel goes unused as well. **The upper bound is set by player behaviour, not by quota.**

> **The quota cannot justify this upper bound.** At `capacity = 120` the worst-case save is `120 × 124 + 282 = 15,162` code units = **0.289%** of quota (F3), still safe. So "60" can only be justified by Pillar 6's passive income, never by "the save is small enough" — and any argument that raises the cap on save-size grounds is wrong.

**A knob that does not move**: the `filterPresets` length is fixed at 3, because it literally is `lootBand`'s domain (0/1/2). Changing it changes system 4's band count, which is outside this system's authority.

## Visual/Audio Requirements

**This system owns no visual or audio assets.** The bag UI, icons and sounds all belong to system 25 (vue-panels). This system produces three **events worth presenting**, declared here for 25 to implement:

| Event | Timing | Requirement for 25 |
|---|---|---|
| **Admitted** | one successful `admit` | **no separate audio cue** (60 times per traversal; per-item feedback becomes noise). Silent. |
| **Overflow** | traversal ends with `overflowed > 0` | present count and essence gained **once** in the summary screen, **never a mid-run popup** |
| **Bag full** | first `admitted: 0` within a traversal | a **persistent state**, not a one-off notification — see UI Requirements |

**Why admission is silent**: Pillar 2 is "the road walks itself". Sixty admission sounds per traversal would turn auto-walking into slot-machine feedback, directly contradicting that fantasy.

## Game Feel

**The one feel decision: overflow is batched, not immediate.**

The player must not be interrupted mid-encounter by "the bag is full". Three reasons:

1. **It is a passive-walking game.** Pillar 2, "the road walks itself". A mid-run modal demands presence, which is that pillar's opposite.
2. **The player has no information to judge with at that moment.** System 9 already puts judgement on the **filter** (chosen before departure, with full information). Asking "which one do I drop" mid-encounter moves judgement to the player's least-informed moment — a reading the Player Fantasy explicitly rejects.
3. **A batched count makes the cost legible.** "127 overflowed → +0.64" is a sentence a player can parse; 127 readings of "+0.005" are noise.

**A full bag must be perceivable without interrupting**: a quiet persistent marker (not a modal) on the first full-bag hit within a traversal, rolled into the summary at the end.

## UI Requirements

All implemented by system 25; this system declares only the data contract.

| Requirement | Data source | Notes |
|---|---|---|
| "N / 60" capacity display | `bag.items.length` / `bag.capacity` | `capacity` **read from the slice**, never hardcoded (AC3) |
| Full-bag marker | `items.length === capacity` | persistent state, not a one-off notification |
| Overflow count and essence gained this traversal | the caller's accumulated `overflowed` + system 13's output | **not recomputed in the UI** |
| Discard one | `items.length − 1` after removal | discard **does not** go through `admit` and produces no overflow |
| Distinguish provenance | `provenance(item, currentSessionId)` | carried-over items should look different — dismantle value differs 200× |

**The UI must not compute essence itself.** System 13 is the sole writer of the `essence` slice; the UI reads `value` and does not accumulate.

## Cross-References

| X | File | Content | Status |
|---|---|---|---|
| **X1** | `item-and-affix-model.md:487` | "they still occupy two bag slots — this system does not dedupe (that is 19's job)" should read "19 **explicitly does not dedupe**" (R4) | ❌ not landed |
| **X2** | `state-envelope-and-migrations.md:125` / system 20 | this system needs `currentSessionId` (R5); the `session` slice `{lastSeenAt}` belongs to system 20, which is undesigned | ❌ not landed (blocks R5 and AC10) |
| **X3** | `state-envelope-and-migrations.md:65/93/116` | `bag` slice `version: 2 → 3`, shape from `{items[], capacity}` to the plain object `{items, capacity, filterPresets}`; `migrate[2]` receives v2's bare array | ❌ not landed (= system 9's X6) |
| **X4** | `essence-and-dismantle.md` / `loot-and-auto-pickup.md` E2 | the 0.005 channel's essence range should be **0.6375–0.9375** (including E11's full-overflow case); system 9's E2 upper bound of 0.77625 does not cover it | ❌ not landed |
| **X5** | `essence-and-dismantle.md` OQ2 | byte-budget re-derivation done: 60 slots cost at worst **0.147%** across the three `spec` shapes, so **OQ2 can close** and `capacity` need not change | ✅ answered here |

**Implementation reference points:**

| File | Purpose |
|---|---|
| `src/game/save/roundtrip.ts` | roundtrip guard; rejects an array carrying a `capacity` property |
| `tests/unit/state-envelope/codec.test.ts:475` | the existing test for that rejection; AC18 reuses it |
| `src/game/save/codec.ts` | slice registry and migration chain; change here when implementing X3 |

## Acceptance Criteria

**Every row is a pure literal, has a named seam (`admit` / `provenance` / `parse` / `migrate`), or is a structural/import-graph assertion.** The same principle as system 9's v4: writing pure-function assertions as local behaviour tests misses the class of error where the implementation re-enters the RNG.

| # | Assertion | Verification |
|---|---|---|
| **AC1** | `admit` with 59 items receiving one → `{admitted:1, overflowed:0}`, `bag'.items.length === 60` | literal |
| **AC2** | `admit` with 60 items receiving one → `{admitted:0, overflowed:1}`, and `bag' === bag` (same reference) | literal + reference equality |
| **AC3** | `capacity` is read from the slice: a `{capacity: 30}` bag overflows on item 31 | parameterised, not hardcoded |
| **AC4** | `stamp` writes `pickedAt === currentSessionId` | literal |
| **AC5** | batch: 187 items from an empty bag → 60 admitted, 127 overflowed, and `overflowYield` is **called exactly once** (spy) | spy |
| **AC6** | carried across traversals: a full bag receiving 187 → all 187 overflow, `0.9375` (E11) | literal |
| **AC7** | `provenance`: `pickedAt === 5, currentSessionId === 5` → `thisSession` | literal |
| **AC8** | `provenance`: `pickedAt === 4, currentSessionId === 5` → `carriedOver` | literal |
| **AC9** | `provenance`: `pickedAt === undefined` → `carriedOver` (**fail-closed**) | boundary |
| **AC10** | `provenance` with `currentSessionId` unavailable → **all return `carriedOver`**, no throw, no guess | boundary |
| **AC11** | equip net-zero: swap → `items.length` unchanged; empty slot → −1. Neither calls `admit` | invariant |
| **AC12** | no dedupe: two `toStrictEqual` items admitted twice → `items.length === 2` | literal |
| **AC13** | v2→v3 migration: `["a","b"]` → `{items:["a","b"], capacity:60, filterPresets:[×3 pass-all]}` | literal |
| **AC14** | after migration, a pre-existing item has no `pickedAt` → `carriedOver` | integration |
| **AC15** | load time: `{items:[], capacity:0}` → `bag-malformed`; `capacity:-1` → same | `parse` |
| **AC16** | load time: `items` length 61 with `capacity` 60 → `bag-malformed` | `parse` |
| **AC17** | load time: `filterPresets` length 2 → `bag-malformed`; length 4 → same | `parse` |
| **AC18** | roundtrip: a valid v3 slice gives `roundTrip(...).ok === true` | envelope guard |
| **AC19** | F3 volume: 60 `spec:null` items → `ratio < 1%`; 60 fully-specified items → `ratio < 1%` | calculation |
| **AC20** | purity: `admit` reads no clock and calls neither `hash32` nor `allocEvent` | import-graph scan |
| **AC21** | exports: `src/game/bag/**` exports `admit`, `provenance`, `migrate`, `parse`, and **no mutable binding** | structural |
| **AC22** | no essence write: `src/game/bag/**` does not import `src/game/essence/**` | structural |
| **AC23** | `admit`'s returned key set is **exactly** `{bag', admitted, overflowed}` | structural |
| **AC24** | O(1): the full path copies no `items` (reference equality at 60) | reference equality |

**Three notes on these**

- **AC5 is the most important row here**: it defends both E1's accounting discipline (127 writes vs 1) and system 13's single-writer contract.
- **AC9 / AC10 are Pillar 6's gatekeepers**: `undefined` always becoming `carriedOver`, and full degradation when `currentSessionId` is missing — both "give less rather than more". They are the only two defences against the passive-×94 hole reopening.
- **AC20–AC22 use the import graph rather than behaviour**: system 9's v4 already showed that behaviour tests miss the class of error where the implementation re-enters the RNG.

**Deliberately not here**: "the bag UI displays correctly" (system 25, needs screenshot evidence), "drop content is correct" (system 9), "the essence number is correct" (system 13). The parts of system 9's AC36/AC37 that moved here are covered by AC13 / AC14 / AC18.

## Open Questions

| # | Question | Impact | Owner |
|---|---|---|---|
| **OQ1** | **Who increments `currentSessionId`, and when?** This system only declares the need. If system 20 defines "increment on page load", Pillar 6's 94× passive hole reopens exactly; if it defines "each new traversal", the semantics are closest to "this session", but confirm online and offline simulation share the same value | R5 / AC10 / Pillar 6 | at system 20's design |
| **OQ2** | **Should `capacity` vary by band?** Currently fixed at 60. Giving band 2 90 slots would reduce deep-band overflow and lower passive income — the direction favours Pillar 6, but it makes capacity a second band parameter, and system 1's quota table is verified only at 60 | Tuning Knobs | open |
| **OQ3** | **Can the player actively "overflow everything"?** A bag that ends a traversal full overflows everything next traversal (E11). A "clear the bag" button would let a player skip manual dismantling — 60 essence, the entire value of the active channel. The current design **does not provide it**; confirm that is intentional | Pillar 6 / system 25 | open |
| **OQ4** | **Should an over-capacity save be repaired rather than rejected?** AC16 chooses **rejection** (`bag-malformed`). But an old save over the limit because of an earlier bug would cost the player the whole save. The alternative is "truncate to 60, account the rest as overflow" | AC15–AC17 | open |
