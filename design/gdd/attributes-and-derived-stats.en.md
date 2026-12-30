# Attributes & Derived Stats

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: parakeet + Claude Code (design-system, design-review)
> **Last Updated**: 2026-11-27
> **Last Verified**: 2026-11-27
> **Implements Pillar**: Pillar 4 "your build is the answer, every choice has a cost" (primary) + Pillar 3 "getting stronger must change outcomes" + Pillar 1 "never die, only retreat" (damage-reduction cap)

## Summary

`attributes-and-derived-stats` is the **sole conversion point** between the five raw attributes (power POW / speed SPD / resolve RES / vitality VIT / health HP) and the combat values they derive. It holds no gear, resolves no combat, judges no boss — it answers one question: **given five numbers, what are the damage, attack rate, armour reduction, max health and crowd-control reduction.**

It is one of the index's five zero-dependency systems, and the **only system consumed by both the attack side and the defence side**: system 6 (combat resolution) reads it for damage and hit counts, system 8 (equipment) writes it, system 15 (boss check) uses it to build the walls. Three systems read the same derived values, so one wrong coefficient here is wrong on all three paths.

> **Quick reference** — Layer: `Foundation` · Priority: `MVP` · Key deps: None (zero upstream)

## Overview

Five numbers, five questions:

| Attribute | What it changes | What it does not change |
|---|---|---|
| **Power POW** | the damage of each hit | how fast you attack |
| **Speed SPD** | the interval between two attacks | how hard each hit is |
| **Resolve RES** | how long you are controlled | armour, health |
| **Vitality VIT** | armour (and through it damage reduction) | health, CC reduction |
| **Health HP** | max health | damage reduction, CC reduction |

Combat resolution has exactly one expression: `damage = max(1, POW − enemyArmor × (1 − PEN))`. **Attack speed does not enter this expression** — it is a separate multiplier acting on "how often you hit". That separation is this system's core decision, argued in §Formulas and §Detailed Design: if attack speed also entered damage, power and speed would degenerate into two names for one attribute, and Pillar 4 needs all five to have situations where each fails.

Externally the system exposes one set of pure functions: five integers in, five derived values out (per-hit damage basis, attack interval in milliseconds, armour damage reduction, max health, CC reduction). **It does no randomness, reads no clock, touches no gear** — those are systems 2, 20 and 8 respectively. It must be pure and all-integer, because system 18 (offline simulation) replays it on 1-second ticks, and any floating-point accumulation would make "8 hours offline" disagree with "8 hours online" (C-3).

**What it explicitly does not own**: how gear affixes are generated (system 3), how a build composes into a `StatBlock` (system 8), how much enemy armour / incoming penetration / control skills there are (system 4's floor data), how penetration affixes appear (system 3's affix pools). This system only specifies **the position and unit with which they enter the formulas**.

## Player Fantasy

**The player should not feel "system 5".** What they feel are three concrete things:

1. **Swap one item and the hit count changes.** Concept line 103 fixes this: "seeing the hit count needed to kill change immediately after swapping (threshold feedback, not a percentage)". The attribute system's entire player-visible output is that sentence — not "+12 power", but "this enemy goes from 6 hits to 5".
2. **The same boss, a different shape, and it passes.** Pillar 4: "both sides are right sometimes, otherwise it is not a choice but an obvious wrong answer". The experience the player should have is "last time I stacked speed and could not hurt it; this time I switched to power/penetration and it passed", not "my number got bigger so it passed".
3. **On death, knowing which axis killed you.** Pillar 4 condition 4's failure-diagnosis screen must be able to say "the boss's penetration cut through your defence" — that sentence holds only if **when armour is reduced by incoming penetration, damage reduction really drops by a discernible number** (this revision adds the `incomingPEN` field, making that sentence a real mechanic rather than a blanket hp drain). Likewise, "you were controlled to death" must trace to insufficient resolve, and "one-shot" to insufficient health.

**Anti-fantasy**: the player **should not** be doing arithmetic here. If a player starts pulling out a calculator to compare `POW 23 vs SPD 22`, the shape difference was not built and the numeric difference has replaced the judgement — that is a Pillar 4 failure symptom, not a success marker.

> **This pillar previously had only a declaration, no mechanic.** Four changes make it hold (see Pillar 4): affixes are shape not size, boss checks are mutually inverse, there is respec, and there is failure diagnosis. System 5 is where "affixes are shape" holds mathematically: **every attribute's marginal value must sit on the same order of magnitude**, or "randomly distributing shape" degenerates into "randomly distributing strength". Before the revision, resolve and vitality were fully equivalent (collapsing into three attributes); after it, three independent channels (CC reduction / armour / health) restore five discernible axes of choice — see F6's marginal-value argument.

## Detailed Design

### Core Rules

**R1 — Five raw attributes, no sixth.**
`POW` (power), `SPD` (speed), `RES` (resolve), `VIT` (vitality), `HP` (health). All five are integers with a minimum of 1. Penetration (`PEN`) is **not an attribute**; it is a gear affix (system 3's affix pools), applied as a percentage.

> **2026-11-27 revision: from four attributes to five.** In the original design resolve (RES) and vitality (VIT) were **fully equivalent** in `EHP = 10×(VIT+RES)` (see F3's note "the revision deleted `DR = RES/(VIT+RES)`"), so "four attributes" in fact collapsed into three, and Pillar 4's "each has a situation where it fails" did not hold. The revision gives each of the two axes its own independent channel, and splits out an independent health axis:
>
> | Attribute | Duty | Formula |
> |---|---|---|
> | Power POW | per-hit damage | R2 |
> | Speed SPD | attack interval | R3 |
> | **Resolve RES** | **shortens time controlled** | R11 |
> | **Vitality VIT** | **provides armour** | R5 |
> | **Health HP** | **provides max health** | R6 |
>
> The three defensive channels do not collapse: survival time `= health×10 / (enemy attack × (1 − DR(armour)))` — health is the numerator (linear), armour is in the denominator (nonlinearly diminishing), and the two are not interchangeable (see Formulas F3's verification).

**R2 — Power's sole duty is the per-hit damage basis.**
`POW` determines `POW − enemyArmor × (1000 − PEN)/1000`. **No other attribute enters this expression.** In particular: `SPD` does not appear in damage, and `VIT`/`RES`/`HP` provide no attack bonus.

**R3 — Speed's sole duty is the attack interval.**
`SPD` determines `atkPeriodMs`. It **does not enter the damage expression**. That means within one battle, power changes "how hard each hit is" and speed changes "how often a hit lands", independently.

**R4 — damage = max(1, POW − effective armour).**
```
effArmor = floor(enemyArmor × (1000 − clamp(PEN, 0, 900)) / 1000)
damage   = max(1, POW − effArmor)
```
The floor of 1 guarantees any attack deals at least 1 damage — **there is no "full immunity"**. This is Pillar 1 "never die, only retreat" landing in the combat maths: however thick the armour, it can be worn down, only slowly. `floor` keeps `effArmor` and `damage` always integers (R9), and the `[0, 900]` permille clamp on `PEN` is AC5's defence.

**R5 — Vitality provides armour; armour gives asymptotic damage reduction that never reaches 100%.**
```
armor  = VIT × ARMOR_PER_VIT            (default ARMOR_PER_VIT = 1)
effArmor = max(0, floor(armor × (1000 − incomingPEN) / 1000))
DR     = min(ARMOR_CAP, effArmor / (effArmor + ARMOR_K))   (default K=50, CAP=0.75)
```

Damage reduction is **diminishing** in armour: each extra point of armour adds a smaller absolute reduction, but it is never zero until the cap. `ARMOR_CAP = 0.75` is a hard cap — **however much armour, it reduces at most 75%, never reaching 100%**, so there is no cliff where "stack armour to equal enemy attack and you are invincible" (this is Pillar 1 "never die, only retreat" landing on the defence side, and this revision's core correction against "pure-subtraction armour").

> **Why not the pure subtraction "damage taken = enemy attack − armour".** Pure subtraction has damage taken go to zero when `armour ≥ enemy attack` = **full immunity**, directly conflicting with Pillar 1; and the same armour value is a god against weak enemies (50% reduction), useless against strong ones (1.7%), its value swinging 8× with the enemy. Diminishing percentage + cap makes armour effective against any enemy and never maxed out, while keeping the natural growth curve "the more armour, the less each point gains".

**`incomingPEN` (incoming penetration) is the enemy field this revision adds.** It turns "the boss's penetration cut through your defence" from empty words into a real mechanic: a boss penetration of 750‰ leaves armour 100 as only 25 effective, dropping reduction from 67% to 33%. **The unit is integer permille `0–900`** (same unit as system 4's `EnemyRow`, N-1). **The field is provided by system 4 (floor definitions)**, see §Dependencies.

**R6 — Health's duty is max health.**
```
maxHp = HP × HP_PER_POINT              (default HP_PER_POINT = 10)
```
**This revision removed per-second regen (`regenPerS`).** In the original design vitality provided both health and regen, making vitality always better than resolve in long fights; the revision removes the regen channel entirely, so the three defensive axes (CC reduction / armour / health) each do their own job without overlapping. Band 3's corrosion then changes to "strip armour" rather than "halve regen" (see §Cross-References and the concept doc).

**R7 — Percentage affixes stack additively.**
```
total = flat × (1 + pct/1000)
```
where `pct` is the sum of all percentage affixes (permille), **not multiplied**, and `flat` **already includes base + gear + points** (C-2). 10 × +5% = +50%, and the 11th is still only +5%. This is the mathematical precondition for Pillar 4 not being swallowed by a "rarity treadmill".

**R8 — Addition before derivation.**
`flat` and `pct` are first merged into the final attribute, **then** enter the derivations of R2/R3/R5/R6/R11. That is, `POW` is an already-computed integer, and derivation only reads it. This guarantees "total attribute" is the only thing directly comparable.

**R9 — All-integer arithmetic; the only float is the display layer.**
`maxHp`, `atkPeriodMs`, `POW`, `armor`, `HP` are all integers. `DR` and CC reduction are fractions — **stored internally as rationals (numerator/denominator) or fixed-point integers**, formatted as a percentage only in the UI. `effArmor = armor × (1000 − incomingPEN) / 1000` produces a fraction (e.g. armour 3, PEN 80‰ → 2.76), and **must be `floor`ed to an integer in one pass before entering `DR`** (isomorphic to F5's "floor only once" rule), otherwise R9's integer promise fails and C-5's round-trip bit-exactness cannot hold. Reason: C-3 requires offline replay to be bit-identical, and floating-point accumulation would make 8 hours offline differ from 8 hours online.

**R10 — This system reads no external state.**
Pure functions: inputs are five integers (+ enemy armour, incoming penetration, and the CC definition where applicable), outputs are derived values. No RNG, no clock, no gear arrays, no DOM. System 8's `compose` composes base, gear and points into these five integers (C-2); system 4 provides enemy armour and incoming penetration, and the definition of controlling enemies (deciding whether `RES` has any CC to reduce); system 3 decides when penetration affixes appear.

**R11 — Resolve shortens time controlled, never fully immunising.**
```
ccReduction = min(CC_CAP, RES / (RES + CC_K))        (default K=40, CAP=0.80)
stunMs_effective = ceil(stunMs_base × (1 − ccReduction))    ← or the equivalent integer-safe form (see F7)
```
CC reduction is **diminishing** in resolve, capped at `CC_CAP = 0.80`: however high resolve, at least 20% of the control duration is taken, so control is always a threat and never fully immunised. Stun duration is computed in **integer milliseconds** (`ceil`), isomorphic to F2's attack interval, ensuring C-3's offline/online bit-exactness.

> **`ccReduction` must be truncated by `CC_CAP` first, only then does `stunMs_effective` hold the 20% floor.** If an implementation lazily writes `ceil(stunMs_base × CC_K / (RES + CC_K))` (skipping `CC_CAP`), it would give 500 ms rather than the 600 ms floor when `RES > 160` — **violating "never fully immunise"**. F7 gives the correct integer-safe form.

> **Resolve's precondition is "there is control".** If systems 4/10 define no stunning enemies, `RES` is a dead attribute. This is this revision's largest **unverified risk**, recorded in §Open Questions and as a hard obligation on system 4 in §Dependencies.

### States and Transitions

This system is **stateless** — it is pure functions, with no "which state am I in".

The only "state" worth describing is **the source combination of the attribute values**, which decides which set of derived values the player sees:

| Scenario | `POW/SPD/RES/VIT/HP` come from | Who consumes the derived values |
|---|---|---|
| The player's own effective build | base values + level points (system 12) + gear (system 8) | system 6 computes the player's output and incoming hits; system 15 builds the walls |
| Gear preview/comparison | as above, but with the candidate item swapped in | UI comparison column (system 25) |
| Enemies | **not applicable** — enemies do not use these five attributes | system 4 gives `armor`/`hp`/`damage`/`period`/`incomingPEN`/`stun` directly |
| Bosses | **not applicable** — as above; `BossDef.axis` replaces `requiresAxis` | system 4 (`BossDef`, see its R6) |
| Companion | an independent set, whether it shares decided by system 14 | system 6 |

> **This table is not a "state machine", it is a consumption convention.** Enemies and bosses deliberately **do not use** these attributes, because Pillar 5 requires the walls to be constructive: if a boss also had STR/VIT, tuning the boss's numbers could let the player through, and "an unchanged build must fail 5/5" would no longer hold. This boundary is written in §Dependencies.
>
> **Enemies do not use the five attributes, but an enemy's `incomingPEN` and `stun` affect the player through this system's R5/R11** — that is "the position at which enemy parameters enter the formulas", not "the enemy owns attributes"; the two are not the same.

### Interactions with Other Systems

**Upstream: none.** This system is zero-dependency, one of the index's five zero-dependency systems.

**Downstream consumption (data-flow direction: this system → them)**:

| System | What it reads | What it must not do |
|---|---|---|
| **6 combat-resolution** | `damage`, `atkPeriodMs`, `maxHp`, `DR` (armour reduction), `ccReduction`; the enemy's `armor/hp/damage/period/incomingPEN/stun` | **must not multiply its own coefficients**. Every number appearing in combat must trace to one item of this system |
| **8 equipment-and-statblock** | does not read derived values, **writes** the five raw attributes | must not add gear bonuses directly to derived values (e.g. "+5 damage" directly), only to raw attributes |
| **15 boss-build-check** | uses derived values to build the walls' check conditions | must not introduce a sixth attribute outside this system |
| **17 failure-diagnosis** | reads the failed axis from 15's evidence | must not recompute attributes itself to decide "what you died to" |
| **18 offline-simulation** | replays the same pure functions on 1-second ticks | must not skip this system with a rate formula (that is the old `elapsed × rate` road) |
| **25 vue-panels** (Stage B) | all five derived values, for the comparison column | must not do its own damage-reduction or DPS arithmetic in the UI |

**Penetration (PEN) ownership**: the `PEN` we use to hit enemies is generated by system 3 (items and affixes); this system only specifies its position in R4. System 3 must guarantee penetration is **a percentage, stacked additively, with a cap < 100%**, otherwise `effArmor` goes negative. **The enemy's `incomingPEN`** (penetration against us) is provided by system 4; this system only specifies its position in R5.

## Formulas

### F1 — Per-hit damage (with armour and penetration)

The per-hit damage formula is defined as:

`damage = max(1, POW − floor(enemyArmor × (1000 − clamp(PEN, 0, PEN_CAP)) / 1000))`

where `PEN_CAP = 900` (permille, see §Tuning Knobs). `PEN` is clamped to `[0, 900]` before entering the arithmetic — that clamp is AC5's core (unclamped, `PEN=1000` and `PEN=2000` give different results). `floor` acts only on `enemyArmor × (1000−PEN) / 1000`, keeping `damage` always an integer (R9 / C-3).

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `POW` | int | 1–200 | calculated (base + points + gear, see F5) | the player's current power |
| `enemyArmor` | int | 0–60 | data file (`FloorDefinition`'s enemy row) | that enemy's armour value |
| `PEN` | int | 0–900 | calculated (sum of gear penetration affixes, additive, permille) | penetration permille |
| `damage` | int | 1–200 | calculated | damage per hit |

**Output Range:** 1 to `POW`. The upper bound is taken when `PEN=0` and `enemyArmor=0`; the lower bound 1 when `POW ≤ enemyArmor×(1000−PEN)/1000`.

**Example:** `POW 12`, `enemyArmor 4`, `PEN 0` → `max(1, 12 − floor(4)) = 8`. The same target with an item giving `PEN 500‰` → `max(1, 12 − floor(4×500/1000)) = max(1, 12 − 2) = 10`, **damage +25%**.

> **Why penetration uses "armour ×(1−PEN)" rather than "damage ×(1+PEN)".** The latter would make penetration effective even against **unarmoured targets**, so it would be an unconditional multiplier — that is "a bigger number", not shape. The former has **exactly zero gain** when `enemyArmor=0` (measured: at armour 0 the TTK is identical for 0% and 90% penetration). This property is the whole basis of penetration being a situational Pillar 4 affix.

**Penetration's situational value (measured, `POW 12 / SPD 10`, 400 HP target):**

| Enemy armour | 0% penetration | 50% penetration | Gain |
|---|---|---|---|
| **0** | 34,000 ms | 34,000 ms | **0.0%** ← a total dead value |
| 2 | 40,000 ms | 37,000 ms | 7.5% |
| 6 | 67,000 ms | 45,000 ms | 32.8% |
| 12 | 400,000 ms | 67,000 ms | **83.2%** |

### F2 — Attack interval

The attack period formula is defined as:

`atkPeriodMs = clamp(ceil(10000 / SPD), 200, 2000)`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `SPD` | int | 1–200 | calculated (see F5) | the player's current speed |
| `atkPeriodMs` | int | 200–2000 | calculated | milliseconds between two attacks, always an integer |

**Output Range:** 200 ms (`SPD ≥ 50`, 5 hits/sec, the cap) to 2000 ms (`SPD ≤ 5`, 0.5 hits/sec, the floor).

**Example:** `SPD 10` → `ceil(10000/10) = 1000 ms` = 1.00 hit/sec. `SPD 12` → `834 ms` = 1.20 hits/sec.

> **Why `10000/SPD` rather than `1000/SPD` seconds.** Integer milliseconds make "how many hits in 10 seconds" an integer count, with no floating-point accumulation. When system 18 replays on 1-second ticks, accumulating milliseconds is exact integer arithmetic — a direct requirement of C-3 (offline/online consistency). `SPD=10` giving 1000 ms lets the base value 10 anchor the intuition "one hit per second".

**Why the bounds are 200 / 2000:**
- **200 ms cap**: past `SPD 50` each extra point of speed shortens the interval by under 4 ms, the gain approaching zero. Without a cap, speed would become "unlimited DPS" late, and at 60 fps multiple hits in one frame would make the animation meaningless.
- **2000 ms floor**: prevents `SPD=1` giving `10000/1 = 10000 ms` (a hit every 10 seconds), keeping extreme builds not entirely unplayable.

> **`ceil`'s side effect, and it is deliberate.** `SPD 23` → 435 ms rather than 434.78 — rounding makes speed exhibit "1 point buys 0 ms" steps at high values. This is acceptable (far cheaper than float accumulation), but it means **speed's marginal gain is not smooth**, so tuning must measure per integer point rather than differentiating the formula. Recorded in §Edge Cases.

### F3 — Armour reduction and effective health (with incoming penetration)

The damage reduction formula is defined as:

```
armor    = VIT × ARMOR_PER_VIT                 (default 1)
effArmor = max(0, floor(armor × (1000 − incomingPEN) / 1000))
DR       = min(ARMOR_CAP, effArmor / (effArmor + ARMOR_K))   (default K=50, CAP=0.75)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `VIT` | int | 1–200 | calculated (see F5) | the player's current vitality |
| `ARMOR_PER_VIT` | int | 1 | constant | armour per point of vitality |
| `armor` | int | 1–200 | calculated | the player's armour value |
| `incomingPEN` | int | 0–900 | data file (system 4's enemy row) | enemy penetration permille |
| `effArmor` | int | 0–200 | calculated | effective armour after penetration (**floored first, to stay integer**, see R9) |
| `ARMOR_K` | int | 50 | constant | the diminishing curve's half-value constant |
| `ARMOR_CAP` | rational | 0.75 | constant | hard damage-reduction cap |
| `DR` | rational | [0, 0.75] | calculated | reduction fraction, **never over 75%** |

**Output Range:** `[0, 0.75]`. `effArmor=0` → 0%; `effArmor=50` → 50%; `effArmor=150` → 75% (capped). **Mathematically it never reaches 100%**, so there is no degenerate "stack armour to equal enemy attack and you are invincible" solution.

**Example:** `VIT 10` → `armor 10`; `incomingPEN 0` → `effArmor 10` → `DR = 10/60 = 16.7%`. The same player against a boss with 500‰ penetration → `effArmor 5` → `DR = 5/55 = 9.1%`.

**Effective health from this:**

`EHP = maxHp / (1 − DR) = (HP × HP_PER_POINT) / (1 − DR)`

> **Why armour uses diminishing percentage rather than pure subtraction.**
>
> Pure subtraction `damage taken = enemy attack − armour` has damage taken go to zero when `armour ≥ enemy attack` — **full immunity**, directly conflicting with Pillar 1 "never die, only retreat" (measured: health 100, enemy attack 20, armour 19 survives 100 hits, armour 20 becomes ∞). And the same armour value is a god against weak enemies, useless against strong ones, its value swinging 8× with the enemy.
>
> Diminishing percentage + cap makes armour effective against any enemy and never maxed out: armour 100 → 67%, armour 150 → 75%, higher still only 75%. The natural "the more armour, the less each point gains" curve is kept, but the cliff is gone.
>
> **The revision deleted the original F3's `DR = RES/(VIT+RES)`.** That expression made `EHP = 10×(VIT+RES)`, with resolve and vitality depending only on their sum and **fully equivalent** (the original file's fatal flaw). Now resolve goes through CC reduction (F7/R11), vitality through armour (F3), health through the health pool (F4) — three independent channels that do not collapse.

### F4 — Max health

The vitals formula is defined as:

`maxHp = HP × HP_PER_POINT`

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `HP` | int | 1–200 | calculated (see F5) | the player's current health attribute |
| `HP_PER_POINT` | int | 10 | constant | max health per point of health |
| `maxHp` | int | 10–2000 | calculated | max health |

**Output Range:** see the table above.

**Example:** `HP 10` → `maxHp 100`. `HP 30` → `maxHp 300`.

> **This revision removed per-second regen (`regenPerS`).** In the original design vitality provided both health and regen, making vitality always better than resolve in long fights, and band 3's corrosion (halving regen) specifically punished vitality — that collapse is exactly what the revision fixes. Now health only gives the health bar, and survival per unit time is just "health bar ÷ damage per hit"; the "regen quickly" shortcut is gone, and the defensive decision returns to "should I stack armour or health".


### F5 — Attribute composition (with additive percentage)

The attribute composition formula is defined as:

`attr = clamp(1, floor(flat × (1 + pct/1000)), 200)`

**F5 no longer adds `base` and no longer adds points — those are already in `flat`.**

> **C-2 rewrote this formula (2026-12-25).** The old form was `max(1, floor((base + Σflat) × (1 + Σpct)))`, which required the caller to hold `base`, gear affixes and points at once. **No function held all three**, so the wall (15) and floor combat (6) each read a different vector, voiding Pillar 5. Now system 8's `compose(equipped, points, deriveAffixes)` is the sole fold point, `flat` **is the final five attributes**; F5 only does the percentage multiply and clamp.

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `flat` | int | 1–200 | system 8's `compose` (**already includes base + gear + points**) | that attribute's flat sum, already the pre-percentage form of the final value |
| `pct` | int | 0–3000 | calculated (sum of gear percentage affixes, **additive**, permille) | the percentage sum (**≥ 0**: percentage affixes are introduced only in Alpha, see §Edge Cases); always 0 in the MVP |
| `attr` | int | 1–200 | calculated | the final attribute value, entering F1–F4/F7 |

**Output Range:** 1 to 200. Both ends of `clamp(1, …, 200)` are necessary: the lower clamp guarantees an attribute is never 0 or negative (otherwise F2 divides by zero, F3's `VIT+` derivation is meaningless), and the upper clamp guards R9 and the 1–200 declared in F1/F2 (theoretical maxima under Alpha's `pct` would exceed). In the MVP `pct = 0`, so `attr = flat` — F5 is the identity function in the MVP.

**Example:** `flat = 15` (base 12 + gear 3), `pct = 500` (permille = +50%) → `floor(15 × 1.5) = 22`.

> **Who produces `flat`.** System 8's `compose` (this system **does not** call it, only receives its output). The `base` table (`BASE_ATTRS`) is still owned by this system and read by system 8 — see §Dependencies' reverse obligation to system 8.

> **Additive vs multiplicative: the gap on the same affixes.** The example gives 22 additively. Multiplicatively (`1.05^10`) it gives `floor(15 × 1.629) = 24`. The gap widens exponentially with the number of affixes: at 20 × +5%, additive `15×2.0=30`, multiplicative `15×2.65=39`. **Multiplication would make "wearing more affixes" itself a source of strength**, with higher-rarity gear automatically stronger — exactly the "uniformly bigger" Pillar 4 rejects.

**`floor` rather than `round`**: rounding down keeps the player from being falsely pleased by "0.4 points short". And it makes `Σpct`'s effect predictable at integer boundaries (`+5%` at `POW 20` gives exactly +1, at `POW 19` gives 0).

### F6 — The five attributes' marginal values (the non-collapse proof)

This is this system's **acceptance expression** — if any attributes were mutually substitutable, Pillar 4 would have failed mathematically.

| Invest 1 point | Main gain | Acts on |
|---|---|---|
| **Power POW** | per-hit damage `+1` (→ DPS ∝ `+1/period`) | attack side |
| **Speed SPD** | attack period shortens (DPS ∝ `POW × Δ(1/period)`) | attack side |
| **Resolve RES** | CC reduction `+Δcc` (shortens time controlled) | defence · CC |
| **Vitality VIT** | armour `+ARMOR_PER_VIT` → reduction `+ΔDR` | defence · armour |
| **Health HP** | max health `+HP_PER_POINT` | defence · health |

**The order of magnitude of the marginal increment (base `POW12/SPD10/RES8/VIT10/HP10`, each +1, reference enemy attack 20/armour 4):**

```
+1 power:   per-hit damage 8 → 9          (survival/output curves move with enemy armour)
+1 speed:   attack interval 1000 → 910 ms
+1 resolve: CC reduction 16.7% → 18.4%    (for a 3-second stun: 2500 → 2449 ms)
+1 vitality: armour 10 → 11, reduction 16.7% → 18.0% (survival time +1.67%)
+1 health:  max health 100 → 110 (survival time +10%)
```

**The proof that the three defensive axes do not collapse:**

Survival time `T = maxHp / (enemy attack × (1 − DR))`.

- **Health is the numerator** (linear: `+10 HP` → `+10%` health bar → `+10%` survival time, independent of armour).
- **Armour is in the denominator's nonlinear piece** (`DR = A/(A+50)`: armour 10→11 only lifts reduction from 16.7% to 18.0%, **survival time only +1.67%**; armour 100→110 is also only +6.67%).
- **CC reduction is an independent time axis** (affects only the controlled period, not survival against hit intervals).

The three cannot be interchanged: swapping "+1 vitality" and "+1 health" gives different survival times; replacing "+1 resolve" with any other point leaves the controlled duration unchanged. **That is what was missing before the revision** — before, `EHP=10×(VIT+RES)`, so resolve and vitality were fully equivalent as long as their sum was the same.

**The attack side and the defence side do not claim "numerically equal"** (that is a unit error: DPS and EHP are not comparable). This system only guarantees: **each axis is effective and unique for the situation it faces**; the specific weights are calibrated by Stage A's enemy distribution. The original file's "each point gives +10 EHP or +1 DPS" has been deleted — it juxtaposed incomparable units, which is wrong.

> **A known perceptibility risk (recorded honestly)**: how much resolve (CC reduction) matters depends on whether system 4 defines controlling enemies. If band 1 has no stunning enemies, resolve is a dead point for the first 5 floors — the same nature as the original OQ2, recorded in §Open Questions, and must be measured in Stage A.

### F7 — CC reduction (resolve's sole duty)

The crowd-control reduction formula is defined as:

```
ccReduction  = min(CC_CAP, RES / (RES + CC_K))              (default K=40, CAP=0.80)
stunMs_eff   = ceil(stunMs_base × (1 − ccReduction))         ← display/reference form

the implementation uses the integer-safe form (equivalent, and holds the cap):
CC_CAP_PCT   = 80                                            (integer percentage = CC_CAP×100)
stunMs_eff   = max( ceil(stunMs_base × (100 − CC_CAP_PCT) / 100),
                    ceil(stunMs_base × CC_K / (RES + CC_K)) )
```

> **Why the `max(...)` is required, and you cannot just write `ceil(stunMs_base × CC_K / (RES + CC_K))`.** The latter keeps falling when `RES > 160` (after the cap takes effect): `RES 200` gives 500 ms, `RES 400` gives 273 ms — **breaking through the 20% floor, violating "never fully immunise"**. The `max`'s first term is the floor `stunMs_base × (1 − CC_CAP)`, computed with integer `×20/100`, avoiding the float residue of `1 − 0.8 = 0.1999...`. `ccReduction` is used only for display ("CC reduction 33%").

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `RES` | int | 1–200 | calculated (see F5) | the player's current resolve |
| `CC_K` | int | 40 | constant | the diminishing curve's half-value constant |
| `CC_CAP` | rational | 0.80 | constant | hard CC-reduction cap |
| `stunMs_base` | int | — | data file (system 4's enemy row) | the enemy's raw control duration (integer ms) |
| `ccReduction` | rational | [0, 0.80] | calculated | CC-reduction fraction |
| `stunMs_eff` | int | — | calculated | actual controlled duration (integer ms) |

**Output Range:** `ccReduction ∈ [0, 0.80]`, `stunMs_eff ≥ 20% × stunMs_base`. **Resolve never fully immunises**, so control is always a threat.

**Example:** a 3-second stun (`stunMs_base=3000`), `RES 20` → `ccReduction = 20/60 = 33%` → `stunMs_eff = 2000 ms`. `RES 80` → 67% → 1000 ms. `RES 160` → 80% (capped) → 600 ms.

> **The reason for integer milliseconds is the same as F2**: C-3 requires offline and online to be bit-identical, and a float-seconds stun duration would accumulate error. `ceil` keeps the result always an integer.
> **Resolve's precondition is "there is control".** If systems 4/10 define no stunning enemies, `RES` is a dead attribute — this revision's largest unverified risk, see §Dependencies and §Open Questions.

## Edge Cases

**Attribute values of 0 or negative**
- **If `flat` pushes an attribute below 0**: this game **makes no negative affixes** (`flat ≥ 1` because it includes base, `pct ≥ 0`, see F5's variable table and system 3's contract), so normal data never produces a negative attribute. `clamp(1, …)` is a **second line of defence**: even with bad data it prevents `SPD=0` (division by zero) or `HP=0` (no health). An attribute is never 0.
- **If data unexpectedly gives a negative `Σpct`**: `max(1,...)` catches it; system 3 must guarantee percentage affixes are non-negative (when Alpha introduces them).

**Penetration out of range (us hitting enemies)**
- **If `PEN ≥ 1000`**: `effArmor = enemyArmor × (1000 − PEN)/1000 ≤ 0`, `damage = max(1, POW − negative) = POW + |effArmor|` — **penetration becomes a damage bonus**. Must be forbidden: system 3's penetration affix additive cap is locked at **900‰**, and `PEN` is clamped to `[0, 900]` before entering F1.
- **If `PEN < 0`**: clamped to 0 — armour is not enhanced by negative penetration.

**Incoming penetration and the armour cap (enemies hitting us)**
- **If `incomingPEN ≥ 1000`**: `effArmor = max(0, floor(armor × (1000−incomingPEN)/1000))` clamps to 0 (`max(0, ...)`), reduction goes to 0 — **penetration does not become negative armour**. System 4 must guarantee `incomingPEN ∈ [0, 900]`.
- **If armour is extremely high** (e.g. `VIT 200` → armour 200): `DR = 200/250 = 80%` → capped by `ARMOR_CAP 0.75` to 75%. **However high the armour, reduction never reaches 100%**, no invincibility cliff (Pillar 1). Armour beyond what the cap needs is pure waste, and the UI must mark it (see §UI Requirements).

**Armour and the damage floor (us hitting enemies)**
- **If `POW ≤ enemyArmor`**: `damage = 1`. The floor of 1 guarantees any attack at least deals damage, **no full immunity** (Pillar 1: "never die, only retreat"). The consequence is that high-armour enemies are "worn down" rather than "unhittable", the TTK long but not infinite.
- **If `enemyArmor` is negative**: `effArmor < 0`, triggering a damage bonus. System 4 must guarantee `armor ≥ 0` in the floor data.

**Attack-speed bounds**
- **If `SPD ≥ 50`**: `atkPeriodMs` is locked at 200 ms, and speed's marginal gain **goes to zero**. The player's 51st point of speed is pure waste — this is a **deliberate cap**, not a bug: it prevents speed becoming an unlimited DPS channel, and limits a single frame at 60 fps to one hit.
- **If `SPD ≤ 5`**: `atkPeriodMs` is locked at 2000 ms. Likewise, preventing extreme builds from being fully unplayable.
- **Both caps must be visible to the player** (the UI must mark when speed is at the cap), otherwise the player will keep investing points where they are useless.

**The step from `ceil`**
- **If two speeds land in the same `ceil` result** (e.g. `SPD 40 → 250 ms`, `SPD 41 → 244 ms`, but `SPD 50 → 200 ms`): a "1 point of speed buys zero" step appears. **This is known and accepted** — integer milliseconds buy bit-exact offline replay (C-3). **Tuning rule: measure per integer point, never differentiate F2 to estimate marginal gain.**

**CC-reduction boundaries (resolve)**
- **If `RES` is extremely high** (e.g. 200): `ccReduction = 200/240 = 83%` → capped by `CC_CAP 0.80` to 80%. **Resolve never fully immunises**, control is always a threat. Resolve beyond what the cap needs is pure waste, the UI must mark it.
- **If `stunMs_base = 0`** (an enemy with no control effect): `stunMs_eff = 0`, resolve is meaningless against that enemy. **This is not a bug, it is deliberate** — enemies with no control do not trigger the CC-reduction axis (see §Dependencies' hard obligation on system 4).
- **If `stunMs_base` is not an integer number of milliseconds**: `ceil` catches it, the result always an integer (C-3).

**Missing controlling enemies (the resolve dead-point risk)**
- **If some band has no stunning enemies**: within that band `RES` is a pure waste of points. **This is this revision's largest unverified risk** — must be measured in Stage A, and system 4 must guarantee every band (at least bands 2–3) has at least one controlling enemy. See §Open Questions.

**Scenarios with two attribute sets coexisting**
- **If the player and companion share attributes** (decided by system 14): the two derived sets must be computed independently and must not share `Σpct` — otherwise the companion would inherit the player's gear percentages.
- **If enemies used these five attributes**: **forbidden**. Enemies and bosses have only direct numbers `armor/hp/damage/period/incomingPEN/stun`, not going through this system. Reason in §Detailed Design's consumption table: Pillar 5 requires the walls to be constructive, and tunable attributes would break "an unchanged build must fail 5/5".

**Composition order**
- **If `flat` and `pct` both exist**: must add then multiply (R7), and `floor` only once (at the end). Rounding midway accumulates error under multi-point investment, making "10 small affixes" and "1 big affix" non-equivalent.

**Save round-trip**
- **If `Σpct` is stored as a float**: `structuredClone` round-trip may produce `0.30000000000000004`, making the `floor` result unstable (22 or 21). **Must store as integer permille** (`+5%` stores `50`, i.e. fifty-per-mille), doing one division in F5. This is a direct requirement of C-5's round-trip guard.
- **If `effArmor` is stored as a float**: `armor × (1000 − incomingPEN) / 1000` produces a fraction (e.g. 3 × 920/1000 = 2.76). **Must `floor` to an integer before writing the derived value** (R9), otherwise `DR`'s numerator is a float and offline/online disagree (C-3).

## Dependencies

**Upstream: none.** This system is zero-dependency, one of the index's five zero-dependency systems (the other four: 1 state envelope, 2 counter RNG, 4 floor definitions, 3 item affixes). Its five inputs all come from data files or this system's own constants, and none requires first reading another system's output.

> **Zero upstream is deliberate, not coincidence.** If the attribute system depended on any system (say "needs gear to compute attributes"), it could not be tested independently in Stage A's pure-rules prototype, nor become system 6's stable foundation. **After C-2, system 8's `compose` is the producer of `flat`, and this system still only receives five integers** — that is a caller, not an upstream: this system can be called 100 times, each with five different numbers. **The one exception is `BASE_ATTRS`**: system 8 reads it, so it is a constant this system exposes, not a call.

**Downstream (this system → them):**

| System | Hard/soft of the relationship | Data interface |
|---|---|---|
| **6 combat-resolution** | **hard** — no derived values, no combat | in: `damage(POW, enemyArmor, PEN)`, `atkPeriodMs(SPD)`, `maxHp(HP)`, `DR(VIT, incomingPEN)`, `ccReduction(RES)` and `stunMs_eff(RES, stunMs_base)`. out: none (6 consumes and ends) |
| **8 equipment-and-statblock** | **hard** — bidirectional | out: `BASE_ATTRS` (`12/10/8/10/10`) and `pct`'s permille semantics, for 8's `compose` to fold into `flat` (C-2). in: the `flat` 8 produces **is already the final five attributes**; F5 only multiplies and clamps. 8 **must not** output derived values |
| **15 boss-build-check** | **hard** — the walls' construction conditions defined by derived values | in: the player's full derived set + the boss's `BossDef` row (`{axis, hp, damage, periodMs, armor, incomingPEN, healPerSec, resolveTimeoutSec, checks[], presentKey}`, see system 4's R6). **`requiresAxis` is not a field** — the old draft wrote a name that does not exist here; what it expressed, "which axis this wall tests", is carried by `axis` and `checks[]` (N-11) |
| **17 failure-diagnosis** | soft — 17 reads 15's evidence, not this system directly | indirect: 17's "failed axis" must map back to one of the five attributes |
| **18 offline-simulation** | **hard** — C-3 requires it to replay this system | in: the same pure functions, 1-second ticks. **18 must not implement the attribute maths itself** |
| **25 vue-panels** (Stage B) | soft — the UI only displays, does not compute | in: five derived values + five raw values |

**Reverse obligations (what this system requires them to do):**

- **System 3 (item affixes) must guarantee**: penetration is integer permille with an additive cap of 900; percentage affixes are additive not multiplicative; percentages are stored as integer permille; no positive and negative percentage affixes on the same attribute at once; the affix pool includes the five attributes (including `HP`).
- **System 4 (floor definitions) must guarantee**:
  - each floor's enemies have `armor ≥ 0`, and armour falls within §Tuning Knobs' safe table (otherwise the optimal solution degenerates to "speed to zero").
  - provides `incomingPEN ∈ [0, 900]` (penetration against us, integer permille) — the hard precondition for the "boss penetration cuts through defence" diagnosis.
  - **every band (at least bands 2–3) defines at least one stunning enemy**, and provides its `stunMs_base` — the hard precondition for resolve (CC reduction) not being a dead attribute. **Missing it makes resolve meaningless in that band.**
- **System 6 (combat resolution) must guarantee**: a combat-duration cap, or bosses have increasing damage. Otherwise a high-defence build with low DPS might never lose (see §Edge Cases).
- **System 14 (companion) must guarantee**: the companion's attributes are computed independently and do not inherit the player's `Σpct`.

**What this system explicitly does not do:**

- does not generate gear, does not decide affix pools (→ 3)
- does not compose a `StatBlock` (→ 8)
- does not resolve combat, judge victory, or produce control effects (→ 6, 4)
- does not save (→ 1's `equip` slice is written by 8)
- does not read the clock, uses no random numbers

**Bidirectional-consistency to-do:** when the GDDs of systems 6, 8, 15, 17, 18 are written, each must reference this system in its own Dependencies and restate the table's interfaces. If any of them introduces a sixth raw attribute outside this system, or changes the ownership of `incomingPEN`/`stun`, it must come back here, change F1–F7 and re-run F6's non-collapse proof.

## Tuning Knobs

Every value is an **initial value, awaiting Stage A measurement**, not a conclusion. Those marked `data file` must be externalised to config; those marked `constant` are deliberate exceptions (changing them requires re-running this GDD's F6 non-collapse proof).

> **The `BASE_*` five's exposure changed after C-2 (2026-12-25).** They were previously added only by F5 inside this system; now **system 8's `compose` reads them** and folds them into `flat`. So the five are an **external constant table** (`BASE_ATTRS`), and changing any one changes both floor combat's (6) and the wall's (15) attribute vectors — a direct consequence of "one assembly point", safer than the old draft's "each reads its own", but not free.

| Knob | Current value | Source | Safe range | Effect of raising | Effect of lowering |
|---|---|---|---|---|---|
| `BASE_POW` | 12 | data file | 8–16 | early game leans offensive, the defensive axes' relative value drops | early game cannot hurt armoured enemies |
| `BASE_SPD` | 10 | data file | 8–16 | early DPS high, power's value masked by speed | early pacing sluggish, over a second per hit |
| `BASE_RES` | 8 | data file | 6–16 | early CC reduction strong, controlling enemies seem useless | early controlled to death, stuck at band 1 |
| `BASE_VIT` | 10 | data file | 8–16 | early armour high, reduction takes off fast | early armour low, one-shot risk |
| `BASE_HP` | 10 | data file | 6–16 | early health thick, battles lengthen | early one-shotted, Pillar 1 threatened |
| `HP_PER_POINT` | 10 | constant | 8–12 | health's per-point value too high (health dominates armour) | health bar too short, armour relatively too strong |
| `ARMOR_PER_VIT` | 1 | constant | 1–2 | vitality's per-point armour too high, reduction takes off too fast | vitality too weak, health and armour unbalanced |
| `ARMOR_K` | 50 | constant | 30–80 | reduction curve steeper, armour's first few points gain more | reduction flatter, needs more armour to show |
| `ARMOR_CAP` | 0.75 | constant | 0.60–0.90 | near 1, armour approaches invincibility, Pillar 1 threatened | high armour unimpressive, stacking armour late is meaningless |
| `CC_K` | 40 | constant | 25–60 | CC-reduction curve steeper, resolve's first few points gain more | CC reduction flatter, needs more resolve to show |
| `CC_CAP` | 0.80 | constant | 0.60–0.90 | near 1, resolve approaches immunity, control loses its threat | CC reduction unimpressive, stacking resolve meaningless |
| `ATK_RATE_BASE` | 10000 | constant | fixed | — | — |
| `ATK_PERIOD_MIN` | 200 ms | data file | 150–400 | speed cap higher, possibly more than one hit per frame at 60 fps | speed caps too early, late-game gain goes to zero |
| `ATK_PERIOD_MAX` | 2000 ms | data file | 1500–3000 | extreme low builds fully unplayable | low builds still keep pacing, the speed floor loses its protective meaning |
| `PEN_CAP` | 900 | constant | 800–950 | near 1.0, our armour penetration too strong, system 4's armour design becomes decoration | penetration too weak in high-armour scenarios, degenerates to "only stack power" |
| `PCT_STORAGE_SCALE` | 1000 | constant | fixed | — | — |

### Knob interactions (changing one invalidates another)

1. **`ARMOR_K` and `ARMOR_CAP` together define the armour curve**. `K` decides "how fast it approaches the cap", `CAP` decides "how high the cap". Tune them together, never alone — lowering `K` alone makes armour hit the cap too early (effectively lowering the ceiling).

2. **`HP_PER_POINT` and `ARMOR_PER_VIT` mutually constrain the health/armour balance**. Survival `= maxHp/(atk×(1−DR))`: health in the numerator, armour in the denominator. Raising `HP_PER_POINT` makes health dominate armour, and vice versa. **Changing one requires re-measuring F6's three-axis non-collapse.**

3. **`CC_K` and `CC_CAP` define the CC-reduction curve**, related as for armour. Whether resolve is "worth it" depends on the frequency of controlling enemies (system 4) — `CC_K/CAP` can only tune the curve, not "whether there is control to reduce".

4. **`ATK_PERIOD_MIN` is bound to `BASE_SPD`**. At `BASE_SPD=10` the 200 ms cap corresponds to `SPD 50`, i.e. 5× the base value. If `BASE_SPD` rises to 16, reaching the cap takes only 3.1×, compressing speed's growth space. **The two must be tuned together.**

5. **`enemyArmor`'s upper bound is constrained by the attribute pool** (this is system 4's knob, but the constraint comes from this system). The safe upper bound is "speed's marginal gain does not go to zero":

| Attribute pool (power+speed, incl. base + points) | Safe armour upper bound | Share of the pool |
|---|---|---|
| 41 (band 1: base 22 + 19 points) | about 20 | 49% |
| 51 (band 2: base 22 + 29 points) | about 30 | 59% |
| 61 (band 3: base 22 + 39 points) | about 40 | 66% |

   Counting gear (54 points) too, the pool becomes 95/105/115, and the degenerate boundary rises to about 74/84/94 (78%–82%).

   **Above this bound, the optimal solution degenerates to "speed to zero"** — armour eats most of every hit, only power matters, and speed becomes a dead value. System 4 must constrain each floor's enemies' `armor` per the table above; this system provides no runtime protection (that would mask data errors).
   > **This table was recomputed from measurement on 2026-11-27.** The old table used three inconsistent attribute-pool definitions (22=base power+speed, 29=band 3 points, 40=four-attribute base), now discarded. The new table uses the unified definition "base power+speed 22 + allocatable points", the points from the new level_cap 20/30/40 (19/29/39 points), and derives the degenerate boundary by exhaustive measurement (about 49%–66% of the pool). These are **empirical bounds, not theorems**, and must be verified floor by floor with Stage A's debug time-skip.

6. **`PEN_CAP` and `enemyArmor`'s upper bound mutually constrain**. 90% penetration means `enemyArmor 20` effectively counts as 2 — **the stronger the penetration, the smaller the armour's design space**. If penetration makes armour a formality late, lower `PEN_CAP` first, do not raise armour (raising armour only makes non-penetration builds more hopeless).

> **There is no `DAMAGE_VARIANCE`.** This game **does no damage variance** (±10% random). Reason: C-1 requires the boss walls to be RNG-independent, and damage variance would turn "an unchanged build must fail 5/5" into a probabilistic event; and the player reads "the hit count needed to kill" (concept line 103), which variance would make correspond different actual hit counts. **This is a deliberate omission, not an oversight.**
>
> **There is no `REGEN_DIVISOR` (regen removed).** This revision removed per-second regen, and band 3's corrosion changed accordingly to "strip armour". See §Cross-References.

## Visual/Audio Requirements

**This system has no visual presentation of its own.** It is a pure numeric layer — the player never sees "the attribute system", only the hit counts, health-bar lengths and damage numbers it computes. All visible feedback belongs to the consumers:

| Visible thing | Owning system | This system's responsibility |
|---|---|---|
| hit count (`ceil(hp/damage)`) | 6 combat / 25 panel | provides `damage`, **not the hit count** (6 computes that) |
| health-bar length | 25 panel | provides `maxHp` |
| display of armour reduction / controlled duration | 25 panel | provides `DR` and `ccReduction`, **formatting decided by the UI** (see the prohibitions below) |
| damage numbers | UI layer (art-bible §1) | provides the final integer |

**Three prohibitions this system imposes on the UI:**

1. **Must not display a "damage $X–$Y" range** — this system has no damage variance (§Tuning Knobs end), and a range would imply randomness exists.
2. **Damage reduction must be shown as "current reduction N%" + "can still take N hits", not as "each point of vitality reduces X"** — the latter would make the player differentiate, while `ARMOR_K`'s diminishing curve and F5's `floor` both make differentiation give wrong answers. **"Can still take N hits" (`floor(EHP / damage per hit)`) is this system's perception unit for the player**, symmetric with the attack side's "hit count".
3. **When armour hits `ARMOR_CAP` (75%), resolve hits `CC_CAP` (80%), or speed hits the 200 ms cap, it must clearly mark "at cap, more gives nothing"** — otherwise the player will keep investing points where they are useless (see §Edge Cases).

**Where the art-bible constraint lands**: art-bible §1 rejects "floating white damage numbers in the world layer", ruling that damage numbers belong to the **UI layer**. This system neither violates nor circumvents that — it only produces integers, not where they are drawn.

## Game Feel

**This system provides no feel.** It has no input, no animation, no feedback timing. Feel belongs to system 6 (combat pacing) and system 12 (allocation confirmation).

The only "feel"-related thing is the **perception unit for tuning**. This game has three symmetric perception units, and every attribute should translate into one of them, otherwise it is imperceptible to the player:

> | Attribute | Perception unit | Test |
> |---|---|---|
> | power / penetration | **hit count** `ceil(hp/damage)` | target enemy HP 60, damage 8→9: `8→7` hits, **perceptible**; HP 400: `50→45` hits, **imperceptible** |
> | speed | **seconds to kill** `hit count × interval/1000` | same target, interval 1000→910 ms: 90 ms faster per hit, 5 hits save 0.45 s, **you can see the pacing change** |
> | resolve | **seconds controlled** `stunMs_eff` | 3-second stun, resolve 8→20: 2500→2000 ms, **0.5 s less controlled** |
> | vitality | **hits still survivable** `floor(EHP/damage per hit)` | enemy attack 20, armour 10→20: survive 6.0→7.0 hits, **countable** |
> | health | **hits still survivable** (as above) | health 10→20: survive 6.0→12.0 hits, **doubling is perceptible** |
>
> **Test**: any tuning change that cannot be translated into a visible change in one column above is imperceptible to the player, and must be re-verified against "the order of magnitude of the target enemy's numbers", not just a percentage.

## UI Requirements

**This system produces no screen.** Every needed display belongs to Stage B's 25 `vue-panels`:

- the five attributes' current values (three sources: base / points / gear)
- the five derived values (per-hit damage, attack interval, max health, armour reduction, CC reduction)
- the gear comparison column: **the same affix must align on the same y-axis** (art-bible §2 state 6), differences right-aligned
- a clear marker when speed hits the 200 ms cap (see §Edge Cases)
- a clear marker when armour hits `ARMOR_CAP` and resolve hits `CC_CAP`
- a "zero gain" hint for penetration against unarmoured targets — otherwise the player will think penetration is broken
- **each attribute's perception unit** (hit count / seconds to kill / seconds controlled / hits still survivable), see §Game Feel

**Stage A does not need these.** The pure-rules prototype only needs a text dump: `POW/SPD/RES/VIT/HP` and `damage/period/maxHp/DR/ccReduction` (plus the current target's `hp/armor/incomingPEN/stunMs`, otherwise "hit count / seconds controlled" cannot be computed — see §Game Feel's test).

> **📌 UX Flag — Attributes & Derived Stats**: this system has UI needs (display of five attributes and five derived values, the gear comparison column, three cap markers). In Pre-Production, run `/ux-design` for the equipment panel in `vue-panels`, producing `design/ux/equipment-panel.md`, and only then write the stories referencing the UI.

## Cross-References

| Cited at | Reference target | What is referenced |
|---|---|---|
| F1, §Core Rules R4 | `game-concept.md` Pillar 1 "never die, only retreat" | damage floor 1 + reduction cap 75% — no full immunity |
| F1's penetration design | `game-concept.md` Pillar 4 condition 1 "affixes are shape, not size" | penetration has zero gain on unarmoured targets, shape not size |
| F3's armour formula | `game-concept.md` Pillar 1 "never die, only retreat" | diminishing percentage + cap = no invincibility cliff |
| F3/R5's `incomingPEN` | `game-concept.md` Pillar 4 condition 4 "failure diagnosis" | the mechanic source of "the boss's penetration cut through your defence" |
| F2's integer milliseconds | `systems-index.md` C-3 (offline/online consistency) | integer milliseconds let 1-second-tick replay be bit-identical |
| F2/F7's integer milliseconds | `design/gdd/state-envelope-and-migrations.md` C-5 | float accumulation is broken by the `structuredClone` round-trip |
| F5's permille storage | `design/gdd/state-envelope-and-migrations.md` C-5 | as above |
| §Detailed Design consumption convention | `systems-index.md` C-1 (walls are RNG-independent) | enemies do not use the five attributes, which is what makes the walls constructive |
| §Tuning Knobs armour cap table | `systems-index.md` high-risk table (system 3 keystone) | 9's drops and 4's floor data must satisfy this constraint |
| §Visual/Audio prohibitions | `design/art/art-bible.md` §1 (rejects world-layer damage numbers) | damage numbers belong to the UI layer |
| §Game Feel's perception units | `game-concept.md` line 103 | "seeing the hit count needed to kill change immediately after swapping" |
| §Game Feel's perception units | `game-concept.md` Pillar 3 design test | "argue +2% damage vs one fewer hit, choose one fewer hit" |
| F3's armour cap / regen removal | `game-concept.md` band 3 corrosion (changed to strip armour) | this revision synced the concept doc on 2026-11-27 |

## Acceptance Criteria

> **Fully rewritten 2026-11-27.** The old ACs depended heavily on the deleted `DR = RES/(VIT+RES)` and `regenPerS`, so the whole block is void. Each item below is independently executable; cross-system items (systems 6/8/15/18 unwritten) are marked Integration and cannot be closed by this system's unit tests alone.

### Damage formula (F1)

1. **GIVEN** `POW 12`, `enemyArmor 4`, `PEN 0`, **WHEN** calling `damage(...)`, **THEN** it returns `8`.
2. **GIVEN** `POW 12`, `enemyArmor 4`, `PEN 0.50`, **WHEN** calling, **THEN** it returns `10` (`effArmor = floor(4×0.5) = 2`).
3. **GIVEN** `POW 12`, `enemyArmor 20`, `PEN 0`, **WHEN** calling, **THEN** it returns `1` (the floor), not 0, not negative. **AND** two consecutive calls return the same result (pure function).
4. **GIVEN** `enemyArmor 0`, **WHEN** `PEN` goes from `0` to `900`, **THEN** `damage` is **completely unchanged** (penetration has zero gain on unarmoured targets). The key assertion for penetration being "shape".
5. **GIVEN** `POW 12`, `enemyArmor 10`, `PEN` taking `900 / 950 / 1000 / 2000`, **WHEN** calling, **THEN** all four return **the same value** (PEN clamped to 900), **and that value ≤ POW**.
   - **This item must be able to fail**: if the implementation omits the clamp, `PEN=1.0` returns `POW` (12) while `PEN=2.0` returns `POW+10` (22), the two differ, and the test goes red.
   - The old version's "`damage ≤ POW + 0.9×armor`" was a **false positive** (satisfied even unclamped), now discarded.

### Attack-rate formula (F2)

6. **GIVEN** `SPD 10`, **WHEN** calling `atkPeriodMs(10)`, **THEN** it returns `1000`.
7. **GIVEN** `SPD 12`, **WHEN** calling, **THEN** it returns `834` (`ceil(10000/12)`), an integer.
8. **GIVEN** `SPD 49`, `SPD 50`, `SPD 50`, **WHEN** calling each, **THEN** they return `205`, `200`, `200` (both sides of the cap clamp, including the unclamped boundary).
9. **GIVEN** `SPD 5`, `SPD 6`, `SPD 1`, **WHEN** calling each, **THEN** they return `2000`, `1667`, `2000` (both sides of the floor clamp).
10. **GIVEN** `SPD = 1..200` each called once, **WHEN** checking, **THEN** every returned value is an integer and falls in `[200, 2000]`.

### Armour reduction (F3)

11. **GIVEN** `VIT 10`, `incomingPEN 0`, **WHEN** calling, **THEN** `armor = 10`, `effArmor = 10`, `DR = 10/60 = 0.1667`.
12. **GIVEN** `VIT 10`, `armor 10`, `incomingPEN 0.50`, **WHEN** calling, **THEN** `effArmor = floor(10×0.5) = 5`, `DR = 5/55 = 0.0909` (**lower** than without penetration).
13. **GIVEN** `effArmor = 0` (e.g. `incomingPEN ≥ 1.0`), **WHEN** calling, **THEN** `DR = 0`, and `effArmor` **is not negative**.
14. **GIVEN** `VIT 150` and `VIT 200`, **WHEN** calling each, **THEN** both have `DR = 0.75` (capped), **strictly < 1** — no invincibility.
15. **GIVEN** any `armor ∈ [0,200]`, `incomingPEN ∈ [0,900]`, **WHEN** calling, **THEN** `DR ∈ [0, 0.75]` always holds, and `effArmor` is an integer.

### Max health (F4)

16. **GIVEN** `HP 10`, **WHEN** calling, **THEN** `maxHp = 100`. **GIVEN** `HP 30`, **THEN** `maxHp = 300`.
17. **GIVEN** this revision, **WHEN** checking the derived-value set, **THEN** `regenPerS` **does not exist** (regen removed); the call interface exposes no "per-second regen" field.

### CC reduction (F7)

 18. **GIVEN** `RES 20`, `stunMs_base = 3000`, **WHEN** calling, **THEN** `ccReduction = 20/60 = 0.333`, `stunMs_eff = 2000` (integer ms).
        - The implementation must use F7's **integer-safe form with `max`**: `max(ceil(3000×20/100), ceil(3000×40/60)) = max(600, 2000) = 2000`. **Do not** write only `ceil(3000×40/60)` — it breaks through the 20% floor when `RES>160` (`RES 200` gives 500, should give 600).
19. **GIVEN** `RES 80` and `RES 160`, **WHEN** calling, **THEN** `stunMs_eff = 1000` and `600` (the latter capped at 80%). **AND** for any `RES ∈ [1,200]`, `stunMs_eff ≥ ceil(stunMs_base × 20 / 100)` (never fully immunise) — **in particular `RES 200` must give 600, not 500**.
20. **GIVEN** `stunMs_base = 0` (a non-controlling enemy), **WHEN** calling, **THEN** `stunMs_eff = 0`, no error (that enemy does not trigger the CC-reduction axis).

### Attribute composition (F5)

21. **GIVEN** `flat = 15` (base 12 + gear 3), `pct = 500`, **WHEN** calling, **THEN** it returns `22` (`floor(15 × 1.5)`).
22. **GIVEN** `flat = 15`, `pct = 500` (10 × `+5%` additive), **WHEN** calling, **THEN** it returns `22`; **AND** if multiplication were wrongly used (`1.05^10`) it would give `24`, and the test must distinguish the two.
23. **GIVEN** `flat = 12` (base), `pct = 0`, **WHEN** calling, **THEN** it returns `12` (identity with no bonus). **GIVEN** the raw value is pushed below 0 (data error), **THEN** it clamps to `1`.
24. **GIVEN** `Σpct` stored as integer permille (`50` means 5%), **WHEN** composing after a `structuredClone` round-trip, **THEN** the result is **bit-identical**. **AND** the accumulator is an integer before and after the round-trip (float `0.05×10` gives `0.4999999...`, must be forbidden).
25. **GIVEN** theoretical extremes `flat = 100`, `pct = 3000`, **WHEN** calling, **THEN** it returns `200` (upper clamp), **not** `400`. The upper clamp is this item's core.

### Five attributes do not collapse (F6 — this system's core acceptance)

26. **GIVEN** `VIT 10`, `HP 10`, `armor 10`, `maxHp 100`, `enemyAtk 20`, **WHEN** +1 vitality and +1 health respectively, **THEN** the "survival time" they bring is **not equal** (vitality via reduction, health via the health pool, different paths), and neither is a zero gain.
27. **GIVEN** the same initial state, **WHEN** +1 resolve, **THEN** the "survival time" **is unchanged** (resolve does not affect hit intervals), but "time controlled" drops — proving resolve is an independent axis, not collapsing with vitality/health.
28. **GIVEN** `VIT 10` and `VIT 20` (armour 10 and 20), **WHEN** comparing vitality's per-point reduction increment, **THEN** it **diminishes** (armour 10→11's ΔDR > armour 20→21's ΔDR), and never negative — armour has no cliff.
29. **GIVEN** an attribute pool of 41 points (band 1: base power+speed 22 + 19 points), enemy armour `0`, **WHEN** exhaustively enumerating `POW/SPD` allocations, **THEN** the optimum is **not** all in one (speed's share > 25% of the pool).
30. **GIVEN** the same pool, enemy armour `3`, **WHEN** enumerating, **THEN** the optimum's `POW − SPD` gap is **greater** than at armour 0 — armour moved the optimum.
31. **GIVEN** pools 41/51/61, armour within §Tuning Knobs' safe table, **WHEN** enumerating, **THEN** the optimum is always an **interior point** (neither power nor speed below 25% of the pool).

### Cross-system contracts (Integration — depending systems unwritten, marked as integration tests)

32. **[8] GIVEN** system 8 outputs `{POW, SPD, RES, VIT, HP}` (integers) + `PEN` (rational), **WHEN** checking, **THEN** the output **contains no** derived values (`damage/atkPeriodMs/maxHp/DR/ccReduction`).
33. **[6] GIVEN** the same `StatBlock` and enemy `{armor,hp,damage,period,incomingPEN,stun}`, **WHEN** system 6 runs 60 seconds, **THEN** it calls only this system's derived functions and multiplies no coefficients itself — verified with an interface that exposes only these functions and throws on everything else.
34. **[6/15] GIVEN** two `StatBlock`s whose derived values are identical but whose `POW/SPD` split differs, **WHEN** system 15 judges the same boss, **THEN** the verdict is **the same** (the wall reads derived values, not attribute shape) — this is the assertion preventing system 15 from secretly recomputing attributes.
35. **[4] GIVEN** enemy data `{armor, hp, damage, period, incomingPEN, stun}`, **WHEN** checking, **THEN** the enemy **has no** `POW/SPD/RES/VIT/HP` five keys.
36. **[18] GIVEN** system 18 at 1-second ticks and online at a fixed step run the same 60-second battle, **WHEN** comparing the cumulative integer milliseconds of the k-th attack, **THEN** every k is identical (F2/F7 both use integer milliseconds).

### Known risks (recorded honestly)

- **AC 29–31's "safe zone" is an exhaustively found empirical bound, not a theorem.** It must be verified floor by floor with Stage A's debug time-skip; when a data author sets armour to the boundary, the player will feel "one more point of armour and the optimal build suddenly flips".
- **Resolve (CC reduction)'s perceptibility is unverified.** If a band has no controlling enemies, AC 26–27 still pass (mathematically resolve is an independent axis), but the player cannot feel it. **This is not something a test can prove; it must be playtested.**
- **This file's previous 15 "measured" labels have all been re-marked.** The local machine has no attribute implementation (`src/` has only save/codec, no attribute code), so those numbers were **hand-computed**, not measured — and the review found two of them wrong (resolve/vitality equivalence, the consequence of `HP_PER_VIT`). Anything currently labelled "measured" was recomputed with a Node script on 2026-11-27; the rest are marked "initial value, awaiting Stage A calibration".

## Open Questions

| # | Question | Owner | Target resolution |
|---|---|---|---|
| OQ1 | **The armour safe-upper-bound table (pools 41/51/61 → about 20/30/40 armour) is an exhaustively found empirical bound, not a theorem.** If a data author sets armour to the boundary, the optimal build suddenly flips. Must be verified floor by floor with Stage A's debug time-skip. | system 4 + this system | Stage A debug time-skip measurement |
| OQ2 | **Is resolve (CC reduction) perceptible?** This is the revision's largest risk. If band 1 has no stunning enemies, resolve is a dead point for the first 5 floors. System 4 must guarantee every band has at least one controlling enemy, and it must be measured whether the player feels "0.5 s less controlled". | systems 4/10 + this system | the first 30 minutes of Stage A playtest |
| OQ3 | **After speed caps (200 ms), where should the player's points go?** This is an old problem the revision does not solve. If the optimal strategy is "stack to the speed cap then all into power", the speed cap compresses five attributes into "one threshold + four attributes". Confirm whether to change the cap to 150 ms, or linearise speed. | this system | Stage A balancing |
| OQ4 | **Penetration affixes' frequency** belongs to system 3, but this system needs a "typical PEN value" to calibrate the armour bound, and a "typical incomingPEN" to calibrate the defence curve. System 3 must back-fill after finalising the affix pool. **Partially back-filled 2026-11-27 (system 3 GDD written):** typical PEN value = epic ≤ 48% (6 points), legendary ≤ 90% (12 points cap); penetration appears only at epic and above, and only in the weapon slot. The crossing point `A* = 1/PEN_RATE = 12.5` (armour). **Typical incomingPEN still awaiting system 4.** | system 3 → this system | system 3 partially done, incomingPEN awaiting system 4 |
| OQ5 | **Random damage variance is decided against** (§Tuning Knobs end). If Stage A finds combat "too predictable", should a variance "affecting only presentation, not outcomes" be introduced? C-1 allows presentation-level variance. | system 6 + this system | after Stage A playtest |
| OQ6 | **`ARMOR_K/CAP`, `CC_K/CAP`'s specific values are all initial, uncalibrated.** They decide the three defensive axes' feel; must be recomputed in Stage A with real enemies (attack/armour/incomingPEN/stun distributions), and this file cannot conclude for Stage A. | this system | Stage A balancing |
| OQ7 | **Do vitality (armour) and health again degenerate into "only look at the sum" in some numeric range?** Mathematically no (numerator/denominator structures differ), but if `ARMOR_PER_VIT` and `HP_PER_POINT` are chosen very badly, their marginal values could approach each other. Must use AC 26 to hold "not equal", and measure the perceptibility difference. | this system | Stage A balancing |

**Inherited from the index, this system depends on but cannot solve:**

- **System 4 must define controlling enemies + provide `incomingPEN` and `stun` fields.** No controlling enemies → resolve is a dead attribute; no `incomingPEN` → the "penetration cuts through defence" diagnosis does not hold.
- **System 6 must set a combat-duration cap** (see §Edge Cases). If 6 does not, a high-defence build with low DPS might never lose.
- **Whether system 14's companion shares the player's attributes is undecided.** If shared, `Σpct` would be inherited, and the companion would be passively strengthened by the player's gear — conflicting with "the companion is a stance decision". System 14 must answer when written.
