# XP and Levels

> **Status**: Designed (pending review)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-03
> **Last Verified**: 2026-12-03
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-12-03 — F1's "level as a third channel" is clarified by the added subsection; the `XP_BASE`↔`level_cap` ratio is raised to the top risk
> **Implements Pillar**: Pillar 6 (practice cannot buy the answer — `level_cap` makes "another day of idling" produce no new levels) and Pillar 3 (getting stronger must change the outcome — each level grants one spendable attribute point, and where it is spent decides whether you pass). This system is Pillar 6's executor on the level axis.

## Summary

This system turns combat outcomes into levels. Each fight grants XP; when XP fills a level, the level rises by one and grants one spendable attribute point; levels hard-stop at `level_cap`, and overflow XP is discarded. It is Pillar 6's executor on the level axis — "another day of idling" does not make you stronger, because your level is already at the cap.

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions` (4), `combat-resolution` (6)

## Overview

The classic failure mode of idle games is: the longer you wait, the stronger you get. And the core promise of an idle game is precisely "it plays while you are away". Put together, that is exactly the hole Pillar 6 exists to close — "your ceiling is a function of your return cadence, not of your judgement".

This project plugs it with one rule: **each band has a level cap, and past the cap XP no longer accumulates.** Band 0 is level 20, band 1 is 30, band 2 is 40. Idle three months in band 0 and you still only reach level 20; to pass Boss 5 you can only change your build or take what is in the boss chest.

This system owns one half of that rule: **count levels, raise levels, stop at the cap.** The other half — turning attribute points into actual combat power — belongs to system 12 (allocation) and system 5 (attribute composition). The `unspentPoints` this system produces is their input.

Three design details are worth stating up front:

1. **XP is discarded at the cap, not banked.** This is the question system 4 explicitly asked this system to answer (its line 492: "if 7 does not answer, the player will see the XP bar rise while the level does not"). If it were banked, then "idle a few more days stuck at the wall" would become a one-shot cross-band level jump — the hole Pillar 6 closes, in a different shape. The cost of discarding overflow is that once you level up, the previously banked XP is gone — acceptable, because **the ceiling you can reach is that band's ceiling**.
2. **Defeat also grants XP, at the same rate as an ordinary enemy on that floor.** Concept line 161 requires this, on the grounds that "otherwise a stuck player cannot even practice a little". But it does not violate Pillar 6 — defeat XP always pushes you toward `level_cap`, and when stuck you are mostly already at the cap. **Defeat XP keeps a stuck player from having nothing at all to do; it does not let him idle his way past.**
3. **The curve is linear: `xpToNext(L) = 40 × L`.** The per-level cost grows linearly and the cumulative cost is quadratic. It was chosen because it has only one parameter (`XP_BASE`) and no knee — a knee would make some level range suddenly faster or slower, and in an idle game players would exploit that to plan idle durations.

This system **does not define** "how many fights are in a floor". That is system 10 (encounters), which is not yet designed. So every rate this system states is a **ratio**: `XP_BASE = 40` means "an enemy worth 40 XP levels you up once", not "one level per minute". **Fast or slow must be calibrated by measurement in Stage A once system 10 is written**; what is given here is the shape, not the pacing.

> **Top risk (CD-GDD-ALIGN, 2026-12-03).** This system's whole job rests on one ratio: `level_cap`'s cumulative requirement versus one band's total XP output. **If a normal clear of a band only reaches six tenths of the cap, hitting the cap never happens and Pillar 6 is empty on the level axis** — this system still exists, but the player never sees the one thing it alone can do. This is not a tuning detail; it decides whether this system means anything. See OQ2 / OQ6; it must be measured in Stage A with the debug time skip, not reasoned about.

### Levels are not a third idle strength channel

Pillar 6's own text says that when stuck, **"the only way through is gear from the boss chest, or things bought with essence"** — it does not list levels. This system gives levels attribute points, and attribute points are strength, so it must be shown why the two do not conflict:

| | During normal progress | When stuck (re-farming the same floor) |
|---|---|---|
| **Level** | a strength source ✅ — "getting stronger must change the outcome" (Pillar 3) | **cut off by R4**: after the cap all XP is discarded, a hundred fights leave the level unchanged (AC28) |
| **Boss-chest gear** | a strength source ✅ | a strength source ✅ (the path Pillar 6 endorses) |
| **essence** | a strength source ✅ | a strength source ✅ (the path Pillar 6 endorses) |

**The difference is the act of "farming".** Pillar 6's "only" qualifies **repeated farming while stuck**, not **normal progress**. During normal progress a level is a legitimate strength source (Pillar 3 requires "each level-up changes whether this fight can be won"); the moment you are stuck, R4 turns it into zero output. **So a level is not a hole in Pillar 6 — it is its first enforcement point**: of the three paths, it is the only one that the act of "farming" shuts off.

> Incidentally, this is why the cap must **discard** rather than bank (R4): banking would make levels a fourth path, "farm while stuck", and that is exactly the act Pillar 6 exists to close.

> **Why this system centres on Pillar 6 rather than Pillar 3.** It does two things — add a cap (Pillar 6) and grant a point per level (Pillar 3). Of these, **"level + 1" is ordinary code anyone could write; the "cap" is the design constraint only this system can enforce**. The GDD's weight must sit on the irreplaceable half.

## Player Fantasy

**Positioning `[C] both`** — the player sees the level and XP bar directly (the `[A]` half), while it is also an accumulation pipeline with no interface (the `[B]` half). `Category: Progression` is `[C]` on the `/design-system` routing table; has passed the `creative-director` lens.

**Fantasy in one line**: **"It has topped out on its own, and now it's my turn."**

**Player moment**: away for a night; back to find the party up 7 levels, 7 unspent points, and the XP bar stuck at "full". They cannot make it keep growing by idling another night. So they must spend those points before they can go further.

**Why it must be "topped out" and not "grew"**: this is the **one difference** between this system and almost every idle game. The default promise of an idle game is "the longer you are away, the stronger you get", while this project's core hypothesis is "what is truly yours is judgement". **If the fantasy were written as "it grew on its own", the player would expect unbounded growth by idle-game habit and conclude the game is broken when it tops out.** They must know from the start: it grows, but it has a ceiling.

> Citing Pillar 6: **"Waiting longer must be ineffective, otherwise the ceiling is a function of return cadence, not of judgement."**

**The three anchors and what was traded away**:

| Anchor | Kept? | Reason |
|---|---|---|
| "It grew on its own" | ❌ | conflicts with Pillar 6, and is the idle player's default expectation — the `creative-director` lens flagged this as the most dangerous framing for this section |
| "It topped out" | ✅ **primary anchor** | Pillar 6's visible evidence; the only irreplaceable duty of this system |
| "I spend it" | ✅ secondary anchor | pushes the player from "looking" to "doing" — but spending belongs to system 12; this system only supplies the points |

**What the fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| Hitting the cap must be **visible**, not silent | UI Requirements: the XP bar must have a "full" state, not stop at 99% |
| Each level must grant the **same amount** | 1 point per level, no exceptions (concept 581) |
| Points must be **bankable and spendable** | `unspentPoints` lives in the save, not auto-allocated |
| Levelling must not let waiting cross a band | `level_cap` is read by `bandIndex` (system 4 F5) |

**What this fantasy does not promise**:

> It does **not** promise "a higher level will let you win". A level grants attribute points; what the points do is decided by system 5, and whether you pass is decided by systems 6/15. `combat-resolution` E1 already shows that when output is insufficient, defensive attributes cannot save you. This system only promises **that each band has a clear cap, and that it does not change because you waited**.

**Reference games**: no direct reference. Almost every idle game has an uncapped level, which is exactly what this project deliberately does not do. The closest is "season cap" designs, but those usually reset on a timer, whereas this system advances by floor.

## Detailed Design

### Core Rules

**R1 — This system owns all three fields of the `levels` slice and is its sole writer.**

```ts
interface LevelsSlice {
  level: int;          // 1 … levelCap
  xp: int;             // 0 … xpToNext(level) − 1, always 0 at the cap
  unspentPoints: int;  // 0 … level − 1
}
```

System 12 modifies `unspentPoints` by calling `spendPoint(state)`, and **never writes the slice directly**.

> **Why the whole slice belongs to 7 rather than splitting into `levels` + `points` (decided 2026-12-02).** Splitting the slice would spread the **invariant** across `level`, `xp` and `unspentPoints` over two slices, and `parse` has one author who can only validate its own slice — so after splitting, "`unspentPoints ≤ level − 1`" would be validated by no one. With the slice owned wholly by 7, the points 12 spends are checked by 7's `parse`. And 12 has nothing else to store anyway.

**R2 — XP comes from two places only, both driven by combat outcomes.**

```ts
grantXP(level, xp, unspentPoints, levelCap, gain)
  -> { level, xp, unspentPoints, gained, discarded }
```

**This is the only signature (N-9, 2026-12-25).** An earlier draft wrote a three-argument form `grantXP(state, enemy.xpReward, levelCap)` here, while F2 wrote a five-argument form — they are not the same function, and the caller (18's offline batch) could not know which to implement. **The five-argument form is authoritative**: it is a fully expanded pure function, and replay needs only five numbers, not the whole `state`.

The caller calls it when `CombatOutcome.outcome ∈ {"win", "retreat"}`; `timeout` and `permastunned` **grant no XP**.

> **Why `retreat` grants and `timeout` does not.** Retreat means "you reached it": you took damage, you advanced; a timeout means "you cannot even reach it". Concept line 161 requires defeat to grant XP, to keep "still able to practice a little" alive when stuck — and a stuck player is usually **not** timing out, they are retreating. Granting XP on timeout would turn "floors you cannot clear" into an XP farm, which is exactly the thing Pillar 6 exists to stop, in a different shape.

**R3 — Levelling is a loop, not a single check.**

```
while level < levelCap and xp >= xpToNext(level):
    xp -= xpToNext(level)
    level += 1
    unspentPoints += 1
```

Measured: `L1 + 120 XP → L3` (`xpToNext(1) = 40`, `xpToNext(2) = 80`, exactly two levels).

**R4 — XP is discarded after the cap, `xp` goes to zero.**

```
if level >= levelCap:
    discarded = xp
    xp = 0
```

This is `level_cap`'s enforcement point and Pillar 6's landing. **Discard rather than bank**, otherwise "idle while stuck at the wall" would become a cross-band level jump.

**R5 — Levels can only go up, never down.**

No rule lowers `level` or `xp`. `unspentPoints` is reduced only by 12's `spendPoint`. Respec (system 12) refunds points but **does not lower the level**.

### States and Transitions

`level`'s transitions are one-way:

| From | Event | To | Side effect |
|---|---|---|---|
| `level = L`, `xp + gain < xpToNext(L)` | `grantXP` | unchanged | `xp += gain` |
| `level = L`, `xp + gain ≥ xpToNext(L)` | `grantXP` | `L+1` | `xp -= xpToNext(L)`, `unspentPoints += 1`, loop continues |
| `level = levelCap` | `grantXP` | unchanged | `xp = 0`, overflow discarded |
| any | `spendPoint` (owned by 12) | unchanged | `unspentPoints -= 1` |
| any | `bandIndex` changes (system 16) | unchanged | `levelCap` changes → levelling available again |

**`level` never decreases**; there is no transition from `L+1` back to `L`.

> **A `bandIndex` change is the only event that can invalidate "hitting the cap".** When the player passes Boss 5, `bandIndex` goes from 0 to 1 and `levelCap` from 20 to 30, so they can level up again. **This is not "banked XP being released"** — XP was already discarded at the cap (R4), so they can only start accumulating from 0. This choice makes "idle while stuck at the wall" completely unrewarding, and makes post-wall progress reflect the fights after the wall.

### Interactions with Other Systems

**Upstream (2 systems, 3 interfaces)**:

| System | What it provides | How this system uses it |
|---|---|---|
| **4** floor-and-boss-definitions | `levelCap` (by `bandIndex`), `EnemyRow.xpReward` (**new field**) | R4's cap; R2's `gain` |
| **6** combat-resolution | `CombatOutcome.outcome` | R2 decides whether to grant XP |

**Downstream (4)**:

| System | What it wants | What this system gives |
|---|---|---|
| **12** attribute-points-and-respec | spendable points | `unspentPoints`, via `spendPoint()` |
| **5** attributes-and-derived-stats | total points | `level − 1` (indirectly, through 12) |
| **16** run-progression-stall-and-band-gate | **consumes no value** (R6: 16 does not read levels, the boss is the gate, `levelCap` is taxed entirely by this system) | — (this system merely has to actually discard XP at the cap, which is 16's Pillar 6 precondition; see the reverse precondition) |
| **18** offline-simulation | replayable pure functions | `grantXP` |

**The `EnemyRow` field this system adds**: `xpReward: int`. System 4's R3 table goes from 9 fields to 10.

> **This is the only data-shape change this GDD proposes.** It is necessary: if XP were derived from `hp`/`armor` (option [C]), the design freedom "different enemies on the same floor grant different XP" would disappear, and the derivation formula would duplicate the balance work system 4 has already done. Making it a field lets system 4 price each enemy independently.

## Formulas

### F1 — XP required to level

The xpToNext formula is defined as:

```
xpToNext(L) = XP_BASE × L
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `L` | int | 1 … `levelCap − 1` | calculated | current level |
| `XP_BASE` | int | 20–80 | data file | per-level cost coefficient |
| `xpToNext(L)` | int | 40 … 3120 | calculated | XP needed to reach `L+1` |

**Output Range:** `XP_BASE` to `XP_BASE × (levelCap − 1)`. Band 0: 40…760; band 2: 40…1560.
**Example:** `XP_BASE 40`: `L1` needs 40, `L19` needs 760; `L20` is at the cap and needs nothing more.

**Cumulative requirement:**

| Level | Cumulative XP | band |
|---|---|---|
| L5 | 400 | 0 |
| L10 | 1,800 | 0 |
| L15 | 4,200 | 0 |
| **L20** | **7,600** | 0 end |
| L25 | 12,000 | 1 |
| **L30** | **17,400** | 1 end |
| L35 | 23,800 | 2 |
| **L40** | **31,200** | 2 end |

**Increment per band**: band 0 needs 7,600, band 1 needs 9,800 (**×1.29**), band 2 needs 13,800 (**×1.41**).

> **These two multipliers are a correct by-product of a linear curve.** A linear function's cumulative cost is quadratic at higher levels, so each band is 29–41% dearer than the previous — **smoothly increasing, with no exponential blow-up**. On an exponential curve the band 2 / band 1 ratio would be 3–5×, and then "the normal pace of clearing band 1" and "clearing band 2" would diverge too far to price with one set of enemy XP values.

**Boundaries:**

| Input | Result | Usable? |
|---|---|---|
| `L = 1` | 40 | ✅ |
| `L = levelCap − 1` | `40 × 19 = 760` | ✅ the last level's cost |
| `L ≥ levelCap` | **never called** (R4 intercepts) | — |
| `XP_BASE = 0` | always 0 → every `grantXP` hits the cap immediately | ❌ **must be rejected**, see D3 |

### F2 — Applying XP

The grantXP formula is defined as:

```
grantXP(level, xp, unspentPoints, levelCap, gain):

  # 0. entry validation
  if not isNonNegativeInteger(gain):  throw RangeError('gain-invalid')
  if level > levelCap:                return { overCap: true }        ← see D1

  # 1. already at the cap: discard outright
  if level >= levelCap:
      return { level, xp: 0, unspentPoints, gained: 0, discarded: gain }

  # 2. level-up loop
  xp = xp + gain
  gained = 0
  while level < levelCap and xp >= xpToNext(level):
      xp = xp - xpToNext(level)
      level = level + 1
      unspentPoints = unspentPoints + 1
      gained = gained + 1

  # 3. discard the remainder after the cap
  discarded = 0
  if level >= levelCap:
      discarded = xp
      xp = 0

  return { level, xp, unspentPoints, gained, discarded }
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `gain` | int | 0 … 1,000,000 | data file (`EnemyRow.xpReward` or an offline batch) | XP gained this time |
| `level` | int | 1 … `levelCap` | data (`levels` slice) | current level |
| `xp` | int | 0 … `xpToNext(level) − 1` | data | XP within the current level |
| `unspentPoints` | int | 0 … `level − 1` | data | unspent points |
| `gained` / `discarded` | int | 0 … `levelCap` | calculated | levels gained / XP discarded |

**Output Range:** `level` is monotonically non-decreasing; `xp` always in `[0, xpToNext(level) − 1]`; `unspentPoints ≤ level − 1`.
**Example:** `L19, xp 0, cap 20, gain 800` → `xpToNext(19) = 760`, subtract 760 to reach 20, leaving 40; `level >= cap` → discard 40 → **`{level: 20, xp: 0, unspentPoints: 19, gained: 1, discarded: 40}`**.

**Boundaries (all measured):**

| Input | Result |
|---|---|
| `gain = 0` | everything unchanged |
| `gain = 39` | `L1, xp 39`, no level-up |
| `gain = 40` | `L2, xp 0, points 1` |
| `gain = 41` | `L2, xp 1, points 1` |
| `L = cap` | `xp` to 0, `gained 0`, `discarded = gain` |
| `L = 1, gain = 10,000` | `L20, xp 0, points 19, discarded 2,400` |
| `cap = 1` | at the cap from the start, all discarded |
| `gain = −1 / 1.5 / NaN` | throws `RangeError('gain-invalid')` |

**Invariants (`parse` must validate):**

```
1 ≤ level ≤ levelCap
unspentPoints ≤ level − 1
0 ≤ xp < xpToNext(level)        (when level < levelCap)
xp = 0                           (when level = levelCap)
```

> **`unspentPoints ≤ level − 1` is the strongest condition this system can validate.** The actual invariant is `unspentPoints = level − 1 − spentPoints`, and `spentPoints` belongs to system 12 and is not in this slice — so this system can only check the upper bound. **The lower bound cannot be checked**: a save where 12 has spent more points (`unspentPoints` negative) must be caught by 12's `parse` or by this system's `parse` (12 writes through `spendPoint`, so a negative value is rejected here).

### F3 — Cap check

The capped formula is defined as:

```
isCapped(level, levelCap) = level >= levelCap
```

**Variables:**

| Variable | Type | Range | Source |
|---|---|---|---|
| `level` | int | 1 … `levelCap` | data |
| `levelCap` | int | 20 / 30 / 40 | system 4 F5 |

**Purpose**: system 16 decides "can this band still level up"; the UI shows "full".
**Boundaries:** `level = levelCap − 1` → `false` (one more level available); `level = levelCap` → `true`.

### D — Three inputs that must be rejected (not silently corrected)

**D1 — `level > levelCap` is rejected by `parse`.**

Measured: `L25 / cap20` gives `unspentPoints 24`, but the cap allows only 19 points — **5 extra points granted**. This state can only come from: the `level_cap` curve being lowered, a save from an old version, or a hand-edited save. All three should be rejected as `slice-malformed`, rather than silently accepting an over-granted point pool.

**D2 — `gain` that is not a non-negative integer throws `RangeError('gain-invalid')`.**

Measured: `−1`, `1.5`, `NaN` are all intercepted. **No silent clamping** — a negative XP reward is a data error, not "no XP granted".

**D3 — `XP_BASE = 0` is rejected at load time.**

`xpToNext` always 0 makes every `grantXP` hit the cap immediately (an empty loop guarded by `level < levelCap`); the configuration is meaningless.

## Edge Cases

### E1 — Farming lower floors after the cap still yields gear

**If the player reaches `levelCap = 20` in band 0 and keeps fighting in band 0**: all XP is discarded (R4), **but drops continue as normal** (system 9 is not governed by this system).

> **This is a hole in Pillar 6, and this system cannot close it.** Pillar 6 says "another day of idling produces no new strength", and gear is strength — if band 0 drops are not capped alongside the level, the player can farm gear forever at L20 and then use that gear to pass Boss 5. **This system caps only levels; it cannot cap drops.**

**Handling: registered as a cross-system constraint, not implemented here.** The defence lives in system 4's `lootBand` (the floor definitions already lock drop tables by band) and system 16's advancement limits. **If system 4's `lootBand` does not lock, this system's `level_cap` is only half a hole plugged.**

> This is exactly why Pillar 6 in the concept mentions `level_cap` **and** "drops are also confined to the same band by each floor's `lootTable`" (concept line 213) — with either one missing, the other is wasted.

### E2 — An offline batch `gain` is a legitimate use, not an edge case

**If system 18 passes in a whole 8 hours of XP at once** (possibly hundreds of thousands): the level-up loop will cross many levels at once, which is **correct behaviour**.

**Measured**: `L1, gain 10000 → L20, discarded 2400`.

**Requirement**: the level-up loop must be `while`, not `if`, and **must not impose a per-call level-jump cap for performance**. The loop runs at most `levelCap` (40) times; the cost is negligible.

> **"Crossing too many levels at once" must not be treated as an anomaly to be limited.** The whole point of the offline design is to pass in a lot at once — limiting it would make offline slower than online, which is the divergence C-3 exists to prevent.

### E3 — `permastunned` and `timeout` grant no XP

**If the combat result is `permastunned` or `timeout`**: no XP (R2).

**Why `permastunned`**: it is a data error (`combat-resolution` E6), not a fight. If it granted XP, a misconfigured floor would become an XP farm — players would deliberately seek out such floors.

**Why `timeout`**: cannot clear it = did not reach it. Granting XP on timeout would turn "floors you cannot clear" into a farm, which is the thing Pillar 6 exists to stop, in a different shape.

### E4 — One XP short of a level-up is a legitimate state

**If `level = levelCap − 1` and `xp = xpToNext(level) − 1`**: one XP short of levelling, **not an error**.

`xp`'s range is `[0, xpToNext(level) − 1]`, so this is a legitimate value within the upper bound.

**UI meaning**: "one XP short" is a real, understandable state. **Do not render it as "full"** — full means at the cap, whereas here it is still a little short.

### E5 — `unspentPoints = level − 1` is a legitimate state

**If the player has never spent a point**: `unspentPoints = level − 1` reaches the upper bound.

This is not "point overflow", it is "the player chose not to spend". System 12's respec is free (Pillar 4), so the cost of banking is only "you cannot wear better gear right now", not "wasted".

### E6 — `xp` must be 0 when `level = levelCap`

**If a save has `level = levelCap` but `xp > 0`**: `parse` rejects it as `slice-malformed`.

**Reason**: R4 guarantees `xp` goes to zero at the cap. A max-level save with `xp > 0` violates this invariant, meaning it came from a version that does not enforce R4 — and once that version is fixed, this `xp` would be silently discarded, while the player has already watched it rise. **Rejecting is more honest than silently correcting.**

### E7 — Changing `XP_BASE` changes the interpretation of every save

**If `XP_BASE` is changed**: every existing save's `xp` value is still valid (it only needs to be in `[0, xpToNext(level) − 1]`), but **the relative progress toward the next level changes**.

**Handling**: `XP_BASE` is not a "runtime knob", it is a **versioned constant**. Changing it must bump the `levels` slice's `version` and write a migration, or it can be changed freely during Stage A calibration (no saves exist yet).

> This is isomorphic to system 5's `HP_PER_POINT` — they look like tuning, but what they change is **how a save is interpreted**.

## Dependencies

**Upstream (2)**:

| System | Hard/soft | Interface | Mutually consistent? |
|---|---|---|---|
| **4** floor-and-boss-definitions | **hard** | `levelCap` (by `bandIndex`); `EnemyRow.xpReward` (**new field**) | ✅ system 4 line 478 already lists this system as downstream |
| **6** combat-resolution | **hard** | `CombatOutcome.outcome` four values | ✅ system 6 lines 177 / 535 already list this system as downstream |

> **This system does not read system 5.** Index lines 51 and 130 list `attributes-and-derived-stats` as this system's upstream, but that is **backwards**: the chain is **7 produces `level` → 12 consumes it to produce points → 5 consumes points**. System 5 is two steps downstream. The index has been corrected.

**Downstream (4)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **12** attribute-points-and-respec | **hard** | `unspentPoints` (via `spendPoint()`) |
| **16** run-progression-stall-and-band-gate | **reverse precondition (no code dependency)** | **does not call `isCapped`**. System 16 does not read levels; it relies on one fact about this system — that `isCapped` **really discards** XP at the cap, so that Pillar 6's "waiting produces no level strength" holds (see X4) |
| **18** offline-simulation | **hard** | `grantXP` |
| **5** attributes-and-derived-stats | **indirect** | does not read directly; `level − 1` reaches it via 12 |

**What this system requires upstream to do (reverse obligations)**:

| Obligation | Reason | If unmet |
|---|---|---|
| System 4 adds `EnemyRow.xpReward ≥ 0` | R2's only XP source | no XP available, level always 1 |
| System 4's `lootBand` must lock by band | E1: this system caps XP, not drops | `level_cap` is only half a hole plugged |
| System 6's four `outcome` values must be a closed set | R2 decides by value whether to grant XP | cannot distinguish `win`/`retreat` from `timeout` |

**What this system promises them**:

1. `level` is monotonically non-decreasing, `1 ≤ level ≤ levelCap`
2. `unspentPoints ≤ level − 1` always
3. after the cap `xp = 0`, no residue
4. pure functions, replayable offline

**What this system explicitly does not do**: compose attributes (→ 5), allocate points (→ 12), drop loot (→ 9), judge combat (→ 6/15), read the clock, use RNG.

## Tuning Knobs

**This system has exactly one real knob: `XP_BASE`.**

| Knob | Current value | Source | Safe range | Effect of raising | Effect of lowering |
|---|---|---|---|---|---|
| `XP_BASE` | **40** | data file (**versioned constant**, see E7) | 20–80 | slower to reach the cap, the idle duration within band 0 lengthens; but there is no reward after the cap, so it only delays "fully levelled" | faster to the cap, players hit it quickly and then have nothing to do; if it is so fast that "a few fights and you are capped", the level stops being a progression axis |

**Knobs that are not this system's (pointed at, not copied)**:

| Knob | Owner | Note |
|---|---|---|
| `level_cap = 20 + 10 × bandIndex` | **system 4** (F5) | this system only reads it |
| `EnemyRow.xpReward` | **system 4** (R3, **new field**) | this system only reads it |
| `HP_PER_POINT`, `ARMOR_PER_VIT`, etc. | **system 5** | unrelated to this system |

**Basis for `XP_BASE = 40`**: it makes "an enemy worth 40 XP = one level", which is a natural anchor early on (L1 → L2 is exactly one fight). But it is **not** a pacing conclusion — how long "one fight" is and how many fights are in a floor are both undecided (system 10 is unwritten).

**Knob interactions**:

| Pairing | Interaction |
|---|---|
| `XP_BASE` ↔ `EnemyRow.xpReward` | only the **ratio** of the two means anything. Doubling `XP_BASE` with `xpReward` unchanged = twice as slow to the cap |
| `XP_BASE` ↔ `level_cap` | if band 0's cumulative requirement (7,600) is far greater than band 0's total XP output, the player never reaches the cap → `level_cap` is an empty gesture (Pillar 6 still holds, but the "topped out" feedback never appears) |
| `XP_BASE` ↔ system 13's essence | XP and essence are **two parallel progression axes** (index line 20). **This is where this system's top risk lies (CD-GDD-ALIGN F2)**, not a parallel remark: if XP reaches the cap first, players switch to farming essence, and at that point Pillar 6's whole defence rests on system 13's pricing — **this system plugged the level channel, and strength keeps flowing out another one.** This must be calibrated together with the essence rate when system 13 is designed (OQ4) |

> **All three interactions point at the same unresolved problem**: this system's knob cannot be calibrated alone. It must be decided in Stage A by measurement **together with** system 4's `xpReward`, system 10's "fights per floor", and system 13's essence pricing. The current value 40 is a shape anchor, not a balance conclusion.

## Visual/Audio Requirements

**This system has no direct audiovisual output.** Its only visible expression is the XP bar and the level number, owned by system 25 (vue-panels).

**art bible §3.4 "UI shape grammar: deliberately unlike the world" applies**: the XP bar must use right angles/straight edges, not the curves and asymmetric shapes of the world layer. It belongs to the UI layer, not to the world lit by the lantern.

**The cap state must have its own visual form**, not be "a full bar". This is a Player Fantasy requirement — the player must be able to see at a glance "it will not rise again", rather than think it is a little short.

**Sound**: none. This system produces no sound events; the level-up sound belongs to `sound-designer`, triggered from systems 21/25.

> The `art-director` lens concluded: the art bible has no rule specific to the XP bar; the only directly applicable one is §3.4 (UI shape grammar). No new art requirement is added.

## Game Feel

**Not applicable.** `Category: Progression`; this system has no input, no response, no timing. The "feel" of the level-up feedback belongs to the visual presentation of system 21 (return summary).

`/design-system` rule: Game Feel is mandatory only for `Gameplay` and `UI`, optional for `Progression`. This section is written as "not applicable + reason" rather than left as a placeholder, to record that judgement.

## UI Requirements

**This system provides data, not interfaces.** Three consumers:

| Consumer | What it reads | What it shows |
|---|---|---|
| **21** return-summary-panel | `level`, `gained` | "7 levels gained" |
| **25** vue-panels | `level`, `xp`, `unspentPoints`, `isCapped` | XP bar, level, spendable points, full marker |
| **17** failure-diagnosis | `level`, `isCapped` | "you are at this floor's level cap" — a key diagnostic line |

**`isCapped` must have its own visual state, not an XP bar stuck at 99%.** Three states must display differently:

| State | Condition | Meaning |
|---|---|---|
| not full | `!isCapped && xp < max − 1` | normal progress |
| almost | `!isCapped && xp = max − 1` (E4) | still can level, do not assume it is full |
| full | `isCapped` | this band is topped out, only the boss or a band change can advance |

> **The consequence of collapsing three into two**: the player will think they are a little short at the cap and keep idling to wait — exactly what this system wants them not to do.

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `systems-index.md` line 51 | remove `attributes-and-derived-stats` from `Depends On` | ✅ **applied** (2026-12-03) — it was backwards, system 5 is two steps downstream |
| **X2** | `systems-index.md` line 130 | "← 5, 6, 4" → "← 6, 4" | ✅ applied |
| **X3** | `floor-and-boss-definitions.md` R3 | `EnemyRow` gains a 10th field `xpReward: int` | ✅ **applied** (N-4, 2026-12-24) — now the 10th field in R3 |
| **X4** | `state-envelope-and-migrations.md` C-4 | `levels` slice owner labelled "7 / 12" → "7 (12 writes via `spendPoint`)" | ✅ applied |

> **X3 was this system's only required shape change.** Without `xpReward` this system has no XP source. It is the sole reason system 4's R3 table went from 9 fields to 10 — and it has since landed (N-4).
>
> **X4 is an ownership clarification, not a shape change.** The envelope now says "7 xp-and-levels / 12 attribute-points" co-own it, while a slice has only one `make`/`parse`. This system therefore declares the whole slice owned by 7, with 12 writing via `spendPoint()`.

### Other documents' values this system references

| Document | Section / line | Referenced content |
|---|---|---|
| `game-concept.md` | 552 | `level_cap(bandIndex) = 20 + 10 × bandIndex` → 20/30/40 |
| `game-concept.md` | 581 | "attribute point allocation (one point per level)" |
| `game-concept.md` | 161 | "does defeat grant XP/drops → **yes** (at the floor's ordinary enemy rate)" |
| `game-concept.md` | 158 / 163 | the 30-chest cap caps only chests; XP and drops continue |
| `game-concept.md` | 370 | offline XP must be simulated forward in segments, not `elapsed × rate` |
| `game-concept.md` | 213 | Pillar 6 requires `level_cap` **and** band-locked drops together |
| `floor-and-boss-definitions.md` | F5 | `levelCap = 20 + 10 × bandIndex` |
| `floor-and-boss-definitions.md` | 446 | "`levelCap` still applies at the cap; no extra levels" |
| `floor-and-boss-definitions.md` | 492 | "**system 7 must define where XP goes after `levelCap`**" ← answered by this system's R4 |
| `floor-and-boss-definitions.md` | 478 | downstream table already lists this system as a hard dependency |
| `combat-resolution.md` | R5 | `outcome` four values `{win, retreat, timeout, permastunned}` |
| `combat-resolution.md` | E6 | `permastunned` is a data error, not a failure ← this system's E3 relies on it to grant no XP |
| `combat-resolution.md` | 177 / 535 | downstream table already lists this system as a hard dependency |
| `state-envelope-and-migrations.md` | C-4 | `levels` slice = `{level, xp, unspentPoints}` |
| `art/art-bible.md` | §3.4 | UI shape grammar: deliberately unlike the world |

### Three clarifications that must be stated (against misreading)

**① This system's core duty is the cap, not levelling.** Levelling is a 6-line loop; the cap is Pillar 6's enforcement point. A reader who sees only "adds levels" will underestimate this system — it is the **only** system that can enforce "waiting is ineffective".

**② Discarding XP at the cap is not a penalty, it is the whole design.** Banking overflow would turn "idle while stuck at the wall" into a cross-band level jump. What the player loses is **XP that was already unreachable**, not something they earned.

**③ System 5 is not this system's upstream.** The index once said so. The chain is 7 → `level` → 12 → `unspentPoints` → 5. Corrected.

### Reverse preconditions: obligations this system imposes on downstream

| Obligation | Consequence if unmet |
|---|---|
| System 12 must call `spendPoint()`, and must not write the `levels` slice directly | the invariant `unspentPoints ≤ level − 1` is validated by no one |
| System 16 does not read levels and does not call `isCapped()` (R6: the boss is the gate, `levelCap` is taxed entirely by this system) — **but this system must ensure `isCapped()` really discards XP at the cap** | if `isCapped` only clamps the level display and still accumulates XP, then "waiting after the cap still buys strength" revives and Pillar 6's premise collapses (system 16 records this as X4) |
| System 18 must use the `while`-semantics `grantXP`, and must not implement levelling itself | offline and online diverge |
| Systems 21/25 must distinguish the three XP-bar states (not full / almost / full) | the player thinks they are a little short at the cap and keeps idling |

### Version and status

| Item | Value |
|---|---|
| This system's GDD version | 1 (first draft, 2026-12-03) |
| Pending | X3 (`EnemyRow.xpReward` now landed via N-4), X4 (envelope C-4 owner label now applied) |
| This document has not been independently reviewed | yes |

## Acceptance Criteria

Each is independently verifiable by QA. **All literals below were verified with an executable model on 2026-12-03 (15/15).**

### Group A — Curve (F1)

| # | Assertion | Verification |
|---|---|---|
| **AC1** | `xpToNext(1) === 40` | literal |
| **AC2** | `xpToNext(19) === 760` | literal; band 0's last level |
| **AC3** | cumulative to L20 requires `7,600` XP | summation |
| **AC4** | cumulative to L30 requires `17,400`, L40 requires `31,200` | summation |
| **AC5** | `XP_BASE = 0` → rejected at load time | D3 |

### Group B — Levelling (F2)

| # | Assertion | Verification |
|---|---|---|
| **AC6** | `L1, xp 0, cap 20, gain 40` → `{level:2, xp:0, unspentPoints:1, gained:1, discarded:0}` | literal |
| **AC7** | `L1, gain 39` → `{level:1, xp:39, unspentPoints:0, gained:0}` | one short, no level-up |
| **AC8** | `L1, gain 41` → `{level:2, xp:1, unspentPoints:1}` | 1 overflow kept |
| **AC9** | `L1, gain 120` → `{level:3, xp:0, unspentPoints:2, gained:2}` | **two levels at once** |
| **AC10** | `L19, xp 0, cap 20, gain 800` → `{level:20, xp:0, unspentPoints:19, gained:1, discarded:40}` | discard at the cap |
| **AC11** | `L20, cap 20, gain 1000` → `{level:20, xp:0, gained:0, discarded:1000}` | already at the cap, all discarded |
| **AC12** | `L1, gain 10000` → `{level:20, xp:0, unspentPoints:19, gained:19, discarded:2400}` | offline batch (E2) |
| **AC13** | `cap = 1, L1, gain 100` → `{level:1, xp:0, gained:0, discarded:100}` | at the cap from the start |

### Group C — Input validation (D1, D2)

| # | Assertion | Verification |
|---|---|---|
| **AC14** | `gain = −1` → throws `RangeError('gain-invalid')` | literal |
| **AC15** | `gain = 1.5` → throws `RangeError('gain-invalid')` | literal |
| **AC16** | `gain = NaN` → throws `RangeError('gain-invalid')` | literal |
| **AC17** | `level = 25, levelCap = 20` → `{overCap: true}`, not silently accepted | D1 |
| **AC18** | `parse` rejects `level > levelCap` as `slice-malformed` | D1 |
| **AC19** | `parse` rejects `level = levelCap && xp > 0` as `slice-malformed` | E6 |

### Group D — Invariants (end of F2)

| # | Assertion | Verification |
|---|---|---|
| **AC20** | after any valid input, `1 ≤ level ≤ levelCap` | exhaustive |
| **AC21** | after any valid input, `unspentPoints ≤ level − 1` | exhaustive |
| **AC22** | when `level < levelCap`, `0 ≤ xp < xpToNext(level)` | exhaustive |
| **AC23** | when `level = levelCap`, `xp === 0` | exhaustive |
| **AC24** | after 1000 consecutive random `grantXP`, `level` is monotonically non-decreasing | property test |

### Group E — Cap and band (F3, R4)

| # | Assertion | Verification |
|---|---|---|
| **AC25** | `isCapped(19, 20) === false` | literal |
| **AC26** | `isCapped(20, 20) === true` | literal |
| **AC27** | after `bandIndex` goes 0 → 1, L20's `isCapped` becomes `false` and `xp` starts from 0 (not released) | state-transition table |
| **AC28** | after the cap, 100 consecutive fights leave both `level` and `unspentPoints` unchanged | key assertion (Pillar 6) |
| **AC29** | cumulative `discarded` equals the sum of all `gain` after the cap | conservation |

### Group F — Purity and contract

| # | Assertion | Verification |
|---|---|---|
| **AC30** | `Math.random` and `Date.now` appear 0 times in `grantXP`'s source | `grep` |
| **AC31** | two calls with the same input are deeply equal | purity |
| **AC32** | `grantXP`'s signature has no rng parameter | type level |
| **AC33** | system 12's only write path is `spendPoint()` (no other writer of the `levels` slice) | code review |

### Explicitly not accepted

| Not done | Reason |
|---|---|
| pacing ("how long to L20") | depends on system 10's "fights per floor", not yet designed |
| level-up animation/sound | belongs to systems 21/25 |
| how attribute points are spent | belongs to system 12 |
| whether drops are band-locked | belongs to system 4's `lootBand` (E1's cross-system constraint) |

> **AC28 is the most important one.** "After the cap, 100 fights change nothing" is the entire content of Pillar 6 on the level axis. It must be a blocking test.

## Open Questions

| # | Question | Blocks what | When answerable |
|---|---|---|---|
| ~~OQ1~~ | ~~is `level_cap` 20/30/40 or 14/22/30?~~ **resolved 2026-12-03**: concept line 557 explicitly records "2026-11-27 revision: the point curve raised from `14 + 8×band` to `20 + 10×band`". **20/30/40 is current, 14/22/30 is superseded**, and the passage in active.md was a pre-revision historical record. All values in this system are correct | — | ✅ confirmed |
| **OQ2** | **how many fights are in a floor?** decides whether `XP_BASE = 40` is "a level per few minutes" or "a level per few days" | absolute calibration of Tuning Knobs, the "pacing" explicitly excluded from ACs | after system 10 (encounters) is written |
| **OQ3** | **the pricing rule for `EnemyRow.xpReward`**: by `hp`? by a band constant? by slot? this system only requires it to be `≥ 0` and a field; it does not fix the value | system 4's R3, Stage A calibration | at system 4's re-review (X3) |
| **OQ4** | **the relative rate of XP and essence (system 13)**. Two progression axes coexist (index line 20); if XP reaches the cap first, Pillar 6's whole defence rests on essence | Pillar 6's overall validity | when system 13 is designed |
| **OQ5** | **once `level` is at the cap, what should system 17's failure diagnosis say?** UI Requirements lists "you are at this floor's level cap", but that is a diagnostic rule, owned by 17 | system 17's diagnostic wording | when system 17 is designed |
| **OQ6** | **is `level_cap` itself too loose or too tight?** concept line 559 and system 4 line 94 both call it out: if "a normal clear of a band" only reaches 60% of the cap, the cap is too loose (waiting still works); if it hits the cap on clearing, the cap is too tight. This is the same measurement as OQ2 | Pillar 6's actual validity (this system's core duty) | Stage A measurement |

**Two things that are not open questions** (decided, written down to prevent them being treated as pending):

- **discarding XP at the cap** — this is R4, locked, not under discussion.
- **`timeout` grants no XP** — this is R2, locked.

> **OQ2 and OQ6 are two sides of the same measurement**, and it is the only risk this system genuinely carries: the **ratio** of `XP_BASE = 40` to `level_cap = 20/30/40` decides whether the "hit the cap" feedback ever appears in normal play. If it never appears, Pillar 6 holds on the level axis but the player never feels it; if it appears constantly, levels stop being a progression axis. **Both must be answered by Stage A's debug time-skip measurement, not by reasoning.**
