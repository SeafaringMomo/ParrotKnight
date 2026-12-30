# Combat Resolution

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: parakeet + Claude Code (design-system)
> **Last Updated**: 2026-12-02
> **Last Verified**: 2026-12-02
> **Creative Director Review (CD-GDD-ALIGN)**: CONCERNS (accepted) 2026-12-02 — no pillar violation. One wording tension: E1 (defensive attributes are dead values when you cannot hurt the enemy) looks like it contradicts Pillar 3 (getting stronger must change outcomes), but it is two sides of the same design; a note was added at the end of E1. Another recorded item: Player Fantasy's "then know whether it was enough" depends on systems 21/17 displaying the `CombatOutcome`, which this system alone cannot deliver — that dependency is registered in Cross-References.
> **Implements Pillar**: Pillar 1 (never die, only retreat — combat never kills the character, it only decides whether to continue) and Pillar 3 (getting stronger must change outcomes — each of the five attributes changes some "can or cannot", not a percentage). This system **does not implement** Pillar 5's walls: that is system 15's `resolveBoss`, and this system contains no boss judgement.

## Summary

This system resolves **one ordinary-floor battle**: one player, one companion, against one enemy. It is a pure function, outputting "who wins, how many hits, at which millisecond each hit lands, how much HP the player has left", without simulating every frame. Walls (bosses) are not its concern — that is system 15.

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `attributes-and-derived-stats` (system 5)

## Overview

In an idle dungeon game, "combat" usually means what happens on screen. In this project it does not. What happens on screen is **replay**; combat itself is a computation.

Given the player's five attributes, the companion's two numbers, and the enemy's one row, `resolveFloorCombat` directly computes: whether this floor can be cleared, how many milliseconds it took, how much HP the player lost, and at which millisecond each event happened. No loop advancing HP, no floating-point accumulation, no per-frame state. It is **closed-form**.

This choice is not a preference; it is forced by three requirements:

1. **Offline and online must be bit-identical.** C-3 requires the same save to produce the same result when replayed at 1 Hz on the server and at 60 Hz in the browser. Frame-by-frame simulation cannot do this — at different tick rates, "how many hits landed" is itself different. System 2's `tickHz` refusal is a fallback, but that is **refusal**, not **consistency**. Closed-form resolution makes the two naturally equal: `atkPeriodMs` is an integer, the hit count comes from integer division, independent of tick rate.
2. **Combat duration must be a number.** Pillar 6 must seal off "idle another day and get stronger", and "how long this floor takes" decides the idle advance rate. Closed-form gives an exact millisecond count; simulation gives an approximation depending on frame rate, slightly different each time.
3. **The presentation layer must be able to replay.** The concept keeps real-time combat as presentation (cut the camera over, watch the party fight). Closed-form outputs an event timeline that the renderer plays along the time axis — whereas with simulation the renderer would have to **be** the combat, welding judgement and presentation together.

This system **resolves ordinary floors only**. Boss walls have their own, already-written judgement formula (system 4 F6: `netTTKms`, `damageTaken`, corrosion segments), with system 15 as the executor. The two are deliberately separate because they prove different things: ordinary floors prove "the party is getting stronger", walls prove "this build is wrong". Putting walls in here would degrade C-1 "the walls are RNG-independent" from a type guarantee into a convention, and `counter-rng` R6 just turned it into a type guarantee.

Win and loss each have two channels, but they are not symmetric. **Winning** has one condition: the enemy is reduced to 0 HP before the timeout **and** the player is still alive. **Losing** has two: HP reaches zero (retreat) or the timeout expires uncleared (cannot clear). Both fit Pillar 1 — the character does not die, the cost is time and this floor not being cleared.

The player never calls this system directly. What they see is its product: a floor that fights itself, and a replay they can watch.

> **A measurement that must be stated now.** Running the measured model: the base build (12/10/8/10/10) plus a 3-damage/1500 ms companion **clears floor 1 but retreats at floor 5** (HP at −8 by 20.7 s). And the `tank` build (12/10/20/30/70) takes **27 s** to clear floor 5 — past band 3 corrosion's 20 s onset. So corrosion must take effect over time in ordinary combat, otherwise that design of system 5 would only apply to Boss 15.

## Player Fantasy

**Positioning `[A] direct`** — `Category: Gameplay` requires this section per the `/design-system` routing table. But "direct" here needs qualification: the player directly experiences this system's **result**, not operates its **process**. This system has no input, no buttons, no interactable object — it has already finished by the time the player arrives.

**Fantasy in one line**: **"I watch it fight, then I know whether it was enough."**

**Player moment**: they come back, or are just watching. The party is on the next floor, the health bar dropping, the enemy losing HP, and then a result — cleared, or retreated. They need not press any key, and cannot press any key.

**Why it must be "watch" not "fight"**: Pillar 5 already deleted the real-time operation axis, keeping only presentation. If combat resolution made the player feel "I played well", that would reinstall a skill axis that was explicitly deleted. This system's fantasy must be **only** about judgement — judgement is already done before combat (build, allocation, stance), and combat merely reads it out.

> Quoting Pillar 3: "each level-up changes **'can this fight be won, how many floors can be advanced'**, not a percentage."

**What this fantasy demands of the design**:

| Demand | Where it lands |
|---|---|
| the result must not depend on luck | this system **reads no RNG at all** — not even presentation-layer damage jitter |
| the result must be predictable | closed-form resolution: the same input always gives the same output and duration |
| the duration must be short enough to watch | if a floor took 5 minutes, "watch" would become "wait" (→ Tuning Knobs' `TIMEOUT_SEC`) |
| failure must be explainable | HP reaching zero and timeout are two different causes, and must be distinguishable (→ system 17's input) |

**What this fantasy does not promise**:

> It does **not** promise "build well and you will surely win". Whether a build is right depends on the current floor and current band, which is systems 4 and 16's concern. This system only promises **the same build against the same enemy always gives the same result**.

**Why not write it as `[C] both`**: this system has no player-operable object — it finishes before the player arrives. Writing "both" would imply an operation layer, while concept line 227 states plainly "NOT fully manual combat".

**Reference games**: `Melvor Idle`'s combat resolution (likewise no operation, pure numbers, predictable results), and `Dungeon Squad`'s auto-combat. Common point: what the player "watches" is an answer already decided.

## Detailed Design

### Core Rules

**R1 — This system is a pure function, reading no clock, no RNG, containing no state.**

```ts
resolveFloorCombat(input: CombatInput) -> CombatOutcome
```

**R2 — Exactly three input blocks: the player's derived values, the companion's one parameter block, the enemy's one row.**

```ts
interface CombatInput {
  player: {
    POW: int; SPD: int; VIT: int; HP: int; RES: int;
    PEN: int;            // integer permille, 0–900
  };
  companion: {
    DAMAGE: int;         // per-hit damage
    PERIOD: int;         // attack interval in ms
    stance: StanceModifiers;   // system 14's four multipliers, see R2b
  };
  enemy: EnemyRow;       // system 4's R3 shape, passed as-is
  timeoutSec: int;
  corrosionOnsetSec: int | null;   // band 2 passes 20, others pass null
}
```

**The player fields come from system 8's `compose` output (`block.flat` + `PEN_permille`); this system does no attribute composition.** Use whatever is read — reading the same `StatBlock` as system 15 is what makes Pillar 5's "the wall tests the build the party actually uses" hold (C-2). `PEN` is an integer permille (system 3/4/8's unified unit); this system only clamps it to `[0, 900]` in F1.

**R2b — The stance multipliers must enter `CombatInput`, or stance is dead in ordinary combat.**

```ts
interface StanceModifiers {
  interceptPermille: int;            // 0 | 400
  companionDamagePermille: int;      // 1000 | 2500 | 800
  enemyPenReductionPermille: int;    // 0 | 900
  enemyPeriodPermille: int;          // 1000 | 1600
}
```

System 14's `stanceModifiers(stance)` returns these four integers, and the caller stuffs them into `companion.stance` as-is. **This system applies them per system 14's R2/R3**:

```
localHit    = max(1, ceil(hitTaken × (1000 − interceptPermille) / 1000))
enemyPeriod = max(1, ceil(enemy.periodMs × enemyPeriodPermille / 1000))
enemyPEN    = floor(enemy.incomingPEN × (1000 − enemyPenReductionPermille) / 1000)
companionDmg = floor(DAMAGE × companionDamagePermille / 1000)
taken(T)    = floor(T / enemyPeriod) × localHit
```

> **N-3: the old draft's `CombatInput` did not have this field.** System 14 requires system 6 to receive four multipliers and apply them in `taken(T)` and `companionDpsMilli`; but system 6's `CombatInput` had only `{DAMAGE, PERIOD}`, and F4/F5 used a bare `DAMAGE`. Result: **stance only worked against walls, and was dead in 90% of combat** — the player swapping stance would see no ordinary-combat difference, and Pillar 4's "the right stance differs per boss" lost everyday visibility. **C-2 fixed it too**: stance now travels the same input path as `block`.

**R3 — The output carries the verdict and the evidence, not just a boolean.**

```ts
interface CombatOutcome {
  outcome: "win" | "retreat" | "timeout" | "permastunned";
  tMs: int;                    // combat duration in ms
  playerHpLeft: int;           // may be negative — see R6
  enemyHpLeft: int;            // may be negative — see R6
  damageDealt: int;            // cumulative player + companion output
  damageTaken: int;            // cumulative player damage taken
  playerHits: int;
  companionHits: int;
  enemyHits: int;
  events: CombatEvent[];       // timeline, for systems 23/24 to replay
}
```

**`outcome` is a four-value closed set, not a boolean.** System 17 (failure diagnosis) must distinguish "could not survive" from "could not clear" — two different axes corresponding to two different correction suggestions.

**R4 — The only state transition in combat is "end".** No rounds, no phases, no buff timers. It starts at `t=0` and ends at the first moment an end condition is met.

**R5 — The end condition is whichever of three happens first:**

| Condition | `outcome` |
|---|---|
| player cumulative damage ≥ `enemy.hp` | `win` |
| player cumulative damage taken ≥ `playerMaxHp` | `retreat` |
| `t ≥ timeoutSec × 1000` | `timeout` |
| `stunMs_eff ≥ enemy.periodMs` (permanent control) | `permastunned` |

**The first two satisfied in the same millisecond → `retreat`.** Reason in Edge Cases.

**R6 — HP may be negative; no clamping.**

`playerHpLeft` and `enemyHpLeft` record the **remainder after subtracting the cumulative totals**; clamping to 0 would lose the "by how much" information the diagnostic screen needs ("you were 3 hits short"). The renderer clamps to 0 when displaying.

**R7 — Stun is folded by duty cycle, not deducted per hit.**

```
stunMs_eff   = max(ceil(stunMs_base × 20 / 100), ceil(stunMs_base × 40 / (RES + 40)))
effAtkPeriod = stunMs_eff <= 0 ? atkPeriod
             : ceil(atkPeriod × enemy.periodMs / (enemy.periodMs − stunMs_eff))
```

`stunMs_eff`'s expression **copies system 5 F7 as-is**, not re-derived. `effAtkPeriod` is this system's derivation, meaning "the controlled time is spread out over each attack interval".

**R8 — This system uses no `Math.random` and accepts no rng parameter.**

`resolveFloorCombat`'s signature has no rng. This is isomorphic to `counter-rng` R6's `resolveBoss(build, bossDef)` — not "provided but unused", but **nonexistent at the type level**.

**R9 — Corrosion applies over time, not only to Boss 15.**

When `corrosionOnsetSec` is non-null, from that moment `effArmor` is halved (integer division) and `DR` is recomputed. This is concept line 541 landing in ordinary combat.

### States and Transitions

**This system has no persistent state.** The only "state" is `t` and two accumulators within one call:

| From | Event | To | Side effect |
|---|---|---|---|
| any | `dealt ≥ enemy.hp` and `taken < playerMaxHp` | `win` | stop, return |
| any | `taken ≥ playerMaxHp` | `retreat` | stop, return; **priority over win** |
| any | `t ≥ timeout` and neither of the above | `timeout` | stop, return |
| any | `stunMs_eff ≥ enemy.periodMs` | `permastunned` | return immediately, no waiting for timeout |

**`win`, `retreat`, `timeout`, `permastunned` are all terminal states**, with no transitions between them. One call produces exactly one.

> **`permastunned` returns immediately rather than waiting for timeout.** The player's effective attack interval is infinite, so simulating it is meaningless, and waiting `timeoutSec` would waste the offline advance's time. It is a **data error** (system 4 gave an enemy whose stun is as long as its period), and must be reported by system 17 as an error rather than a defeat.

### Interactions with Other Systems

**Upstream (2, both have GDDs)**:

| System | Provides | How this system uses it |
|---|---|---|
| **5** attributes-and-derived-stats | the six values `POW/SPD/VIT/HP/RES/PEN` | R2 receives them directly; **this system does no attribute composition** |
| **4** floor-and-boss-definitions | `EnemyRow = {enemyId, family, slot, armor, hp, damage, periodMs, incomingPEN, stunMsBase}` | R2 receives as-is; **this system does not read `family`/`slot`** (those are systems 10 and 23's) |

**Downstream (6)**:

| System | What it wants | What this system gives |
|---|---|---|
| **7** xp-and-levels | was the floor cleared, how long it took | `outcome === "win"` + `tMs` |
| **14** companion-and-stances | the companion's damage contribution and four stance multipliers | `companionHits`, `companionDmg × companionHits`, `StanceModifiers` (R2b) |
| **15** boss-build-check | **nothing.** Walls go through their own `resolveBoss` | **this system provides no interface to 15** — see R8 |
| **16** run-progression | can it advance | the four `outcome` values |
| **17** failure-diagnosis | which axis failed | `outcome` (retreat=defence / timeout=output) + `damageDealt`/`damageTaken` |
| **18** offline-simulation | a replayable pure function | the whole `resolveFloorCombat` |
| **23/24** rendering | the replay timeline | `events[]` |

**Contract clarification**: `combat-resolution` and `boss-build-check` are **parallel** resolvers, not upstream/downstream. Index C-3's advance chain `6 combat → … → 15 boss` orders them, but does **not** make 6 provide input to 15. This must be written into Cross-References, because a reader would naturally assume 6 is 15's upstream.

## Formulas

### F1 — Per-hit damage

The per-hit damage formula is defined as:

```
playerDamage = max(1, POW − floor(enemy.armor × (1000 − clamp(PEN, 0, 900)) / 1000))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `POW` | int | 1–200 | calculated (system 5 F5) | the player's power |
| `enemy.armor` | int | 0–20 | data file (system 4 R3) | enemy armour |
| `PEN` | int | 0–900 | calculated (system 5 F5) | penetration, integer permille |
| `playerDamage` | int | 1–200 | calculated | per-hit damage |

**Output Range:** 1 to `POW`. `PEN` out of range is clamped to `[0, 900]` — measured `PEN = 1000` equals `900` (12→12), `PEN = −100` equals `0` (7→7).
**Example:** `POW 12, armor 3, PEN 0` → `12 − 3 = 9`. The same target with `PEN 500` → `12 − floor(1.5) = 12 − 1 = 11`.

**Boundaries:** at `POW 1` it is always 1 (bottomed out); `armor 20, PEN 0, POW 12` → **1** (completely unhurtable). The latter is not an error, it is Pillar 4's "this floor is not for you".

> **This expression copies system 5 F1 as-is.** This system does not redefine damage, only calls it. If system 5's F1 changes, this system must sync — that is the use of the registry's `enemyArmorFor` entry.

### F2 — Effective attack interval (with stun duty cycle)

The effective attack period formula is defined as:

```
baseAtkPeriod = clamp(ceil(10000 / SPD), 200, 2000)                    ← system 5 F2
stunMs_eff    = max(ceil(stunMs_base × 20 / 100), ceil(stunMs_base × 40 / (RES + 40)))   ← system 5 F7

effAtkPeriod =
    stunMs_eff <= 0              → baseAtkPeriod
    stunMs_eff >= enemy.periodMs → ∞   (outcome = "permastunned")
    otherwise                    → ceil(baseAtkPeriod × enemy.periodMs / (enemy.periodMs − stunMs_eff))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `SPD` | int | 1–200 | calculated (system 5 F5) | the player's speed |
| `stunMs_base` | int | 0–1200 | data file (system 4 F3) | the enemy's raw stun duration |
| `RES` | int | 1–200 | calculated (system 5 F5) | the player's resolve |
| `stunMs_eff` | int | 0 to 20% floor of `stunMs_base` | calculated (**system 5 F7 as-is**) | actual stun |
| `enemy.periodMs` | int | **1250–2000** (`swarm` ×½ → 625) | data file (system 4 F4) | enemy attack interval |
| `effAtkPeriod` | int \| ∞ | 200–2 400 000 | calculated | the diluted effective attack interval |

**Output Range:** `200` to `2 400 000` (at `stunMs_eff = 1199`, `periodMs = 1200`). **Reaching or exceeding the enemy period gives `∞`.**
**Example:** `SPD 10, stunMs_base 600, RES 8, periodMs 2400` → `stunMs_eff = 500`, `effAtkPeriod = ceil(1000 × 2400 / 1900) = ceil(1263.2) = 1264 ms`. Raising `RES` to `160` → `stunMs_eff = 120`, `effAtkPeriod = ceil(2400000 / 2280) = 1053 ms`.

**Measured RES effect (f3 flank 600 ms, base 12/10/10/10/10 + companion 3/1500):**

| `RES` | `ccReduction` | `stunMs_eff` | `effAtkPeriod` | combat duration |
|---|---|---|---|---|
| 8 | 17% | 500 | 1264 | 12 640 ms |
| 20 | 33% | 400 | 1200 | 12 000 ms |
| 40 | 50% | 300 | 1143 | 11 430 ms |
| 80 | 67% | 200 | 1091 | 10 910 ms |
| 160 | 80% (capped) | 120 | 1053 | 10 530 ms |

**Boundaries:**

| Input | Result | Usable? |
|---|---|---|
| `stunMs_base = 0` | `stunMs_eff = 0` → `effAtkPeriod = baseAtkPeriod` | ✅ no control |
| `RES = 0` | `ceil(600 × 40 / 40) = 600` (= base) | ⚠️ system 5 guarantees `RES ≥ 1` |
| `stunMs_eff ≥ periodMs` | **`permastunned`**, return immediately | ✅ named rejection (R5) |
| `stunMs_eff = 2399, periodMs = 2400` | `effAtkPeriod = 2 400 000 ms` | ⚠️ legal but extremely slow |

> **The duty-cycle model's premise is `stunMs_eff < periodMs`.** This assumption holds under system 4's data — the longest `stunMs_base` is 1200 ms (`STUN_PROFILE`'s band-2 `rear`), the shortest `periodMs` is `swarm`'s **625 ms** (band-2 final floor 1250 × ½). **The two cross (1200 > 625) because of system 4's load-time check `stunMs_base < periodMs` (`floor-and-boss-definitions.md:495`), not because the numbers naturally hold.** And `stunMs_eff ≤ stunMs_base` (CC reduction only shortens), so once the check passes, the model's premise holds. **If an enemy with `stunMs_base > periodMs` ever appears, that data is wrong** — an enemy cannot attack and stun at the same moment. System 4's load-time check should add `stunMs_base < periodMs`.

### F3 — Player max health and per-hit damage taken

The vitals and incoming-hit formulas are defined as:

```
playerMaxHp  = HP × 10                                                  ← system 5 F4
effArmor     = max(0, floor(VIT × (1000 − enemy.incomingPEN) / 1000))   ← system 5 F3
DRpermille   = min(750, floor(1000 × effArmor / (effArmor + 50)))       ← system 5 F3
hitTaken     = max(1, ceil(enemy.damage × (1000 − DRpermille) / 1000))
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `HP` | int | 1–200 | calculated (system 5 F5) | health attribute |
| `VIT` | int | 1–200 | calculated (system 5 F5) | vitality attribute |
| `enemy.damage` | int | **1**–60 | data file (system 4 R3, **must be ≥ 1**) | enemy per-hit |
| `enemy.incomingPEN` | int | 0–900 | data file | penetration against us, permille |
| `playerMaxHp` | int | 10–2000 | calculated | max health |
| `DRpermille` | int | 0–750 | calculated | damage reduction, permille |
| `hitTaken` | int | **1**–60 | calculated | actual damage taken per hit |

**Output Range:** `hitTaken ∈ [1, enemy.damage]`.
**Example:** `VIT 10, incomingPEN 0` → `DRpermille 166`; `enemy.damage 26` → `ceil(26 × 834 / 1000) = ceil(21.684) = 22`. `VIT 150` → `DRpermille 750` (capped) → `ceil(26 × 0.25) = 7`.

**Boundaries:**

| Input | Result | Usable? |
|---|---|---|
| `VIT = 0` | `effArmor 0` → `DRpermille 0` → `hitTaken = enemy.damage` | ✅ no reduction |
| `VIT = 150` and above | `DRpermille` capped at 750, `hitTaken ≥ ceil(damage × 0.25)` | ✅ **never fully immune** |
| `incomingPEN = 900` | `VIT 10` → `effArmor 1` → `DRpermille 19` (1.9%) | ✅ penetration almost nullifies armour |
| `enemy.damage = 0` | `hitTaken = 1` (`max(1, …)`) | ❌ **system 4 must reject, see below** |

> **`enemy.damage = 0` is a spec gap in system 4 (found 2026-12-02).** `max(1, …)` makes a `damage = 0` enemy still deal 1 per hit, while 0's natural meaning is "this enemy does not attack". This system **cannot** change this without violating system 5 F3, and might diverge inconsistently from system 4 F6 (boss). **Handling: system 4's `EnemyRow` load-time check adds `damage ≥ 1`**, with 0 rejected as a data error. This system accordingly writes `enemy.damage`'s lower bound as **1**, not 0.

### F4 — Effective DPS

The effective DPS formulas are defined as:

```
playerDpsMilli    = effAtkPeriod is finite ? floor(playerDamage × 1_000_000 / effAtkPeriod) : 0
companionDpsMilli = floor(companionDmg × 1_000_000 / companion.PERIOD)   # companionDmg already includes stance, see R2b
totalDpsMilli     = playerDpsMilli + companionDpsMilli
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `companion.DAMAGE` | int | 0–50 | system 14 (`COMPANION_DAMAGE`, **must be 10**) | companion per-hit, base before stance multipliers |
| `companionDmg` | int | 0–125 | calculated (`floor(DAMAGE × companionDamagePermille/1000)`) | companion per-hit after stance |
| `companion.PERIOD` | int | 200–5000 | data file (**temporary value**) | companion interval |

**Output Range:** `0` to about `200 000` (damage/ms × 1000).
**Example:** `playerDamage 9, effAtkPeriod 1000` → `9 000`; companion `DAMAGE 10/PERIOD 1500`, `burst` (`companionDamagePermille 2500`) → `companionDmg = 25` → `floor(25×1_000_000/1500) = 16 666`; total `25 666`.

> **The multiplier is ×1,000,000, not ×1000 (D-4, corrected 2026-12-25).** "milli‰/s" = thousandths of damage per thousand seconds = damage per second ×10⁶. The old form `floor(dmg × 1000 / period)` did not even match its own example: `9×1000/1000 = 9`, while the example writes `9 000`; `12×1000/834 = 14`, while system 15 uses `14388`. Both only work with ×1,000,000 (`9×10⁶/1000 = 9 000`, `12×10⁶/834 = 14 388`, `25×10⁶/1500 = 16 666`). **This is not wording**: `healPerSec × 1000` turns 120 into `120 000`, and if the DPS side were only ×1000, the net output would differ by 10³, and tank-vs-Boss-10's "net −98 946" reading would be entirely wrong.

**Boundary:** `companion.DAMAGE = 0` → `companionDpsMilli = 0`, i.e. "no companion" — a legal configuration (before system 14 is implemented). `effAtkPeriod = ∞` is already intercepted by R5; the `0` branch here is only defensive exhaustiveness.

### F5 — End-time solving (closed form)

The resolution formulas are defined as:

```
dealt(T) = floor(T / effAtkPeriod) × playerDamage + floor(T / companion.PERIOD) × companionDmg

taken(T) = total × hitTaken                              (no corrosion: corrosionOnsetMs = null)
         = pre × hitTaken + post × hitTakenCorroded      (with corrosion: see F6)
  where total = floor(T / enemy.periodMs)

ttk = min { T ∈ [0, timeoutMs] : dealt(T) ≥ enemy.hp }     no solution → null
ttd = min { T ∈ [0, timeoutMs] : taken(T) ≥ playerMaxHp }  no solution → null
```

`dealt` and `taken` are both **monotone non-decreasing step functions**, so the minimal solution is found by binary search in `O(log timeoutMs)` — **no loop advancing required**.

**Verdict (the order is the spec):**

```
if ttd !== null && (ttk === null || ttd <= ttk):  outcome = "retreat", tMs = ttd
else if ttk !== null:                             outcome = "win",     tMs = ttk
else:                                             outcome = "timeout", tMs = timeoutMs
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `enemy.hp` | int | 1–900 | data file | enemy HP |
| `timeoutMs` | int | `timeoutSec × 1000`, 1 000–120 000 | data file | judgement window |
| `ttk` / `ttd` | int \| null | 0–`timeoutMs` | calculated | kill / fall moment |

**Example:** `playerDamage 9, effAtkPeriod 1000, companion 3/1500, enemy.hp 60`
→ `dealt(6000) = 6×9 + 4×3 = 66 ≥ 60` → **`ttk = 6000`**, `outcome = "win"`.

**Verification: closed-form and event-by-event simulation agree on verdict and moment bit-for-bit across 25 cases** (5 enemies × 5 `RES` values).

**Boundaries:**

| Input | Result | Usable? |
|---|---|---|
| `enemy.hp ≤ 0` | `ttk = 0`, immediate `win` | ⚠️ system 4 should reject ordinary enemies with `hp ≤ 0` |
| output never enough | `ttk = null`, wait for `ttd` or `timeout` | ✅ correct |
| `ttk === ttd` | **`retreat`** (verdict order) | ✅ see Edge Cases |
| event exactly at `timeoutMs` | **counted** (`floor(timeoutMs / period)`) | ✅ matches the simulated interruption condition |

### F6 — Corrosion segments (band 2)

The corrosion formula is defined as:

```
effArmorCorroded = floor(effArmor / 2)
DRcorroded       = min(750, floor(1000 × effArmorCorroded / (effArmorCorroded + 50)))
hitTakenCorroded = max(1, ceil(enemy.damage × (1000 − DRcorroded) / 1000))

taken(T):  total = floor(T / enemy.periodMs)
           pre   = min(total, floor(corrosionOnsetMs / enemy.periodMs))
           post  = total − pre
           return pre × hitTaken + post × hitTakenCorroded
```

**Fully consistent with system 4 F6's segmentation** — including boundary attribution: the `floor(onset / period)`-th hit is still counted as un-corroded.

**Example:** `VIT 10, incomingPEN 0, damage 26, periodMs 2100, onset 20000`
→ `effArmor 10`, `DRpermille 166`, `hitTaken 22`
→ `effArmorCorroded 5`, `DRpermille 91`, `hitTakenCorroded 24`
→ within 20 000 ms `floor(20000 / 2100) = 9` hits land, all at `22`; after that at `24`.

> **Why ordinary combat needs corrosion too.** Measured: the `tank` build (12/10/20/30/70) takes **27 000 ms** to clear floor 5, past the 20 000 ms onset. If corrosion applied only to Boss 15, band 3's whole design (concept line 541) would be empty words for ordinary floors — and ordinary floors are where the player spends 95% of their time.

### F7 — Timeline output

The event timeline is defined as:

```
events = concat(
  {t: k × effAtkPeriod,      kind: "playerHit",    v: playerDamage}  for k = 1..playerHits,
  {t: k × companion.PERIOD,  kind: "companionHit", v: companionDmg} for k = 1..companionHits,
  {t: k × enemy.periodMs,    kind: "enemyHit",     v: hitTaken(t)}   for k = 1..enemyHits,
  {t: tMs,                   kind: outcome}
)
sorted by t ascending; within the same t the order is fixed as playerHit → companionHit → enemyHit.
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `playerHits` | int | 0–600 | calculated | `floor(tMs / effAtkPeriod)` |
| `companionHits` | int | 0–600 | calculated | `floor(tMs / companion.PERIOD)` |
| `enemyHits` | int | 0–60 | calculated | `floor(tMs / enemy.periodMs)` |

**Boundary:** timeline length = `playerHits + companionHits + enemyHits + 1`, at worst about `120 000/200 × 2 + 120 000/2100 ≈ 1257` entries. **This is an array allocated once, not a stream** — system 23 may truncate on demand; this system does not truncate.

> **The order within the same `t` is part of the spec.** At the moment combat ends, all three sides may strike at once (that is how `ttk === ttd` arises). If the timeline order were unconstrained, two replays of the same battle would look different while the verdict was the same — and that would make the player doubt the verdict.

## Edge Cases

### E1 — HP/VIT are dead values when you cannot hurt the enemy

**If `dealt(T)` never reaches `enemy.hp` (`ttk = null`)**: the battle result is either `timeout` or `retreat`, and **`HP` and `VIT` only decide the latter vs the former, not the win**.

**Measured**: an all-health build (`POW 1 / HP 150`) against f10 gets **`timeout`** — it survived 60 seconds, but did not punch through a single hit.

**This does not contradict system 5 F6 "the five attributes do not collapse", but it limits its scope**: F6 proves **marginal value**, and marginal value is measured on the premise "can win". When output is insufficient to clear, defensive attributes indeed only affect "how fast you retreat".

**Handling: do not fix, register.** Fixing it would break Pillar 4 — if defensive attributes could also turn "cannot hurt" into "pass", then "this floor is not for you" would not exist.

> This must be written down, otherwise tuning would treat it as a system 6 defect to "fix", and the fix (letting defence also contribute output) would directly destroy the distinction between Pillar 2 and Pillar 5.

> **It does not contradict Pillar 3, it is two faces of the same design.** Pillar 3 says "each level-up changes 'can this fight be won'" — this system guarantees that: `POW` changes whether you can punch through armour, `SPD` changes how fast you hit after punching through, `RES` changes how long you are controlled (measured 12 640 → 10 530 ms on f3), `HP`/`VIT` change how many hits you survive. **Every attribute changes the outcome, but a different problem's.** E1 only denies one thing: `HP`/`VIT` cannot turn an unclearable floor into a clearable one — that is the **problem dimension differing**, not "some attribute is useless". Reading it as a counterexample to Pillar 3 is misreading "every attribute must be useful" as "every attribute must be able to do everything".

### E2 — POW dominates SPD, but only at low holdings

**If `POW` is insufficient to punch through armour**: `SPD` is almost useless.

**Measured (against f10, armour 14)**:

| Build | `playerDamage` | `effAtkPeriod` | Result |
|---|---|---|---|
| `POW 150 / SPD 10` | 136 | 1000 | `win` 4 000 ms |
| `POW 12 / SPD 50` | **1** | **200** | `retreat` 11 000 ms |
| `POW 60 / SPD 20` | 46 | 500 | `win` 4 500 ms |

**Cause**: `playerDamage = max(1, POW − armor)` is **subtraction**, and `SPD` only magnifies after it, by **division**. When `POW − armor` hits the floor of 1, `SPD` magnifies 1 to 5/s — still unable to hurt a 420-HP enemy.

**Handling: do not fix, register as the design shape.** The order is "punch through armour first, then talk attack speed", deliberately: penetration and power solve "can you hurt it", speed solves "how fast". But tuning must measure `SPD`'s gain **grouped by the gap between `POW` and enemy armour**, not overall.

### E3 — `ttk === ttd` resolves to retreat

**If the player kills the enemy in the same millisecond they are killed**: `outcome = "retreat"`, `tMs = ttd`.

**Measured, this position is constructible**: the player deals 10 per 1 000 ms, the enemy has 30 HP; the enemy deals 50 per 1 000 ms, the player has 100 HP → at `t = 3 000` the player's 3rd hit kills the enemy, and the enemy's 3rd hit kills the player.

**Reason**: Pillar 1 "never die, only retreat" — **rather retreat than advance**. The opposite choice (judging a win) would make "pyrrhic victory" possible, and a pyrrhic victory costs nothing in an idle game (the character does not die), so it would be equivalent to a win.

**This is already implemented in F5's verdict order** (`ttd <= ttk` includes equality); the reason is registered here.

### E4 — `HP = 1` retreats on the first hit

**If `HP = 1`**: `playerMaxHp = 10`. Band 1 enemies' `hitTaken` is 22–23, so **the first hit retreats**.

**No buffer**: `HP` from 1 to 2 is a jump from "dies in one hit" to "dies in two".

**Handling: do not fix.** System 5's `BASE_HP = 10` and `HP_PER_POINT = 10` guarantee a normal build never reaches 1; `HP = 1` can only come from the player pouring every point elsewhere, which is exactly Pillar 4's "cost".

### E5 — An event exactly at `timeoutMs`

**If the k-th hit lands exactly at `timeoutMs`**: **it counts**.

`floor(timeoutMs / effAtkPeriod)` includes the endpoint. Measured `timeoutMs = 5000, period = 1000` → 5 hits, the 5th at `t = 5000`.

> This must match the simulated implementation's interruption condition: the simulation exits only on `nt > lim` (not `>=`), the closed form uses `floor`. The two lock together. **If one uses `>` and the other `>=`, every battle on the boundary is one hit off.**

### E6 — `permastunned` is a data error, not a defeat

**If `stunMs_eff ≥ enemy.periodMs`**: return `permastunned` immediately, `tMs = timeoutMs`.

**Measured**: when `stunMs_base ≥ periodMs` the effective period is `∞`. The near boundary is also steep — `stunMs_eff = 2399, periodMs = 2400` gives an effective period of **2 400 000 ms** (2 400× slower).

**Handling**: this is a **data error in system 4**. System 17 should report it as a "configuration error", not a defeat — the player cannot fix it with any build, because any `RES` only shortens stun, and when `stunMs_base ≥ periodMs` even the 80% cap leaves it dangerous.

**An extra validation requirement on system 4**: `stunMs_base < periodMs` must hold at load time.

### E7 — Corrosion's boundary attribution

**If a hit lands exactly at `corrosionOnsetMs`**: **counted as un-corroded** (belongs to `pre`).

`pre = min(total, floor(onset / period))` — `floor` puts the hit exactly at `onset` into `pre`. **Fully consistent with system 4 F6**, because both use the same expression.

**Measured**: `onset 20000, period 2100` → `floor(20000 / 2100) = 9` hits un-corroded, corrosion from the 10th hit (`t = 21000`).

### E8 — Timeline order at the same instant

**If the player, companion and enemy each strike once in the same millisecond**: `events[]`'s order is fixed as **`playerHit → companionHit → enemyHit`**.

**Reason**: `ttk === ttd` arises exactly from this. If the order were unconstrained, two replays of the same battle would look different while the verdict was the same, and the player would doubt the verdict. A fixed order makes the replay reproducible.

**This also means the renderer must not play `win` before the `enemyHit`'s death animation** — the `win` event is at the timeline's end, after the same millisecond's `enemyHit`.

### E9 — `companion.DAMAGE = 0` is a legal configuration

**If the companion's damage is 0**: `companionDpsMilli = 0`, equivalent to "no companion". **Note `COMPANION_DAMAGE` should now be 10** (system 14's R2/W-1); 0 is only a defensive configuration for tests.

**This is the default before system 14 is implemented**, not an error. After system 14 is written it may change to "the companion always has damage", but this system accepts both.

### E10 — Player output cannot be 0

**`playerDamage ≥ 1` always holds** (F1's `max(1, …)`), so `dealt(T)` necessarily grows after `T ≥ effAtkPeriod`. **There is no "never able to hurt" causing division by zero or an infinite loop** — `ttk` may be large, but finite.

> Unless `permastunned`, when `effAtkPeriod = ∞` is already intercepted by R5. Together they guarantee: **any input either gives a result in finitely many steps, or terminates on a named error.**

### E11 — `enemy.damage = 0` is rejected by system 4

**If `enemy.damage = 0`**: this system still computes `hitTaken = 1` per F3 (`max(1, …)`). **This is unacceptable behaviour**, because 0's natural meaning is "this enemy does not attack".

**Handling: system 4's `EnemyRow` load-time check must reject `damage < 1`.** This system accordingly writes `enemy.damage`'s lower bound as 1. This system does **not** special-case it itself, because that would diverge from system 4 F6 (the boss's same `max(1, …)`).

> This is recorded here rather than in Dependencies because it is an **input-validation boundary**, belonging to the class this system must rely on upstream to guarantee. If system 4 does not add the check, the 0 this system receives silently becomes "1 per hit".

## Dependencies

**Upstream (2, both with GDDs)**:

| System | Hard/soft | Interface | Mutually consistent? |
|---|---|---|---|
| **5** attributes-and-derived-stats | **hard** | the five pure functions `damage()`, `atkPeriodMs()`, `maxHp()`, `DR()`, `stunMs_eff()` | ✅ system 5 line 426 already lists this system as downstream |
| **4** floor-and-boss-definitions | **hard** | `EnemyRow = {enemyId, family, slot, armor, hp, damage, periodMs, incomingPEN, stunMsBase}` | ✅ system 4 line 477 already lists this system as downstream; ❌ **index line 50 missed it — fixed this time** |

**Downstream (6)**:

| System | Hard/soft | What it reads |
|---|---|---|
| **7** xp-and-levels | hard | `outcome`, `tMs` |
| **14** companion-and-stances | hard | `companionHits`, companion damage contribution; **14 also decides the `companion` parameter block in reverse** |
| **16** run-progression | hard | the four `outcome` values |
| **17** failure-diagnosis | hard | `outcome` + `damageDealt`/`damageTaken` (distinguishing the failure axis) |
| **18** offline-simulation | hard | the whole `resolveFloorCombat` |
| **23/24** rendering | soft | the `events[]` timeline |

**`15 boss-build-check` is not in the downstream table.** This is deliberate: the two are **parallel**. Index C-3's chain orders them `6 → … → 15`, but that is **execution order**, not data dependency.

**What this system requires upstream to do (reverse obligations)**:

| Obligation | Reason | If unmet |
|---|---|---|
| system 4: `EnemyRow.damage ≥ 1` | `max(1, …)` turns 0 into 1 per hit (E11) | a "does not attack" enemy silently becomes "1 per hit" |
| system 4: `stunMs_base < periodMs` | otherwise `effAtkPeriod = ∞` (E6) | the player is permanently controlled, unfixable by any build |
| system 4: `hp ≥ 1` | `hp ≤ 0` makes `ttk = 0`, winning at the start (F5) | the floor has no combat |
| system 5: `POW/SPD/VIT/HP ≥ 1` | `VIT = 0` makes reduction 0 | acceptable but unintended |
| system 14: `companion.PERIOD ≥ 200` | otherwise companion DPS explodes | the companion dominates combat |

**What this system promises them**:

1. **Pure function**: the same input always gives the same output, no clock, no RNG, no state.
2. **Verdict + evidence**: not just a boolean, but `damageDealt`/`damageTaken`/`events[]`.
3. **Four-value `outcome`**: system 17 can distinguish "could not survive" from "could not clear".
4. **Replayable timeline**: systems 23/24 need not recompute the battle.

**What this system explicitly does not do**:

- does not compose attributes (→ system 5)
- does not decide enemy numbers (→ system 4)
- does not implement companion stance (→ system 14)
- does not judge boss walls (→ system 15)
- does not advance floors (→ system 16)
- does not produce drops (→ system 9)
- does not read the clock, use random numbers, or touch the DOM

## Tuning Knobs

**This system has only 3 knobs of its own; all others are upstream.** Those marked `data file` must be externalised to config; this system has no `constant`.

| Knob | Current value | Source | Safe range | Effect of raising | Effect of lowering |
|---|---|---|---|---|---|
| `TIMEOUT_SEC` | **60** | data file | 20–120 | retreat/timeout slows, offline advance held up by single battles; band 3 corrosion window lengthens, `tank` builds suffer | high-HP enemies never cleared; `tank` builds (27 s) killed by a short judgement |
| `COMPANION_DAMAGE` | **10** | system 14 (W-1 ruled, 2026-12-07) | 8–12 | the companion dominates combat, the player's build importance diluted — violates Pillar 4 | the companion becomes pure decoration, "who to bring" judgement disappears |
| `COMPANION_PERIOD` | **1500** | system 14 (ruled) | 1000–2500 | as above | as above |

**`TIMEOUT_SEC = 60`'s basis**: the measured slowest legal win is the `tank` build (12/10/20/30/70) against f5 at **27 000 ms**. 60 s gives it 2.2× margin, while guaranteeing a battle's offline cost does not exceed 60 seconds.

**Knobs not belonging to this system (pointed at, not copied)**:

| Knob | Owner |
|---|---|
| `BASE_POW` / `BASE_SPD` / `BASE_VIT` / `BASE_HP` / `BASE_RES`, `HP_PER_POINT`, `ARMOR_PER_VIT`, `ARMOR_K`, `ARMOR_CAP`, `CC_K`, `CC_CAP`, `PEN_CAP` | **system 5** (used as-is) |
| `armor` / `hp` / `damage` / `periodMs` / `incomingPEN` / `stunMs_base` | **system 4** (`EnemyRow`) |
| `CORROSION_ONSET_SEC = 20` | **system 4** (this system receives it as a parameter, does not own it) |

**Knob interactions**:

| Pair | Interaction |
|---|---|
| `TIMEOUT_SEC` ↔ `CORROSION_ONSET_SEC` | shrinking `TIMEOUT_SEC` below 20 makes corrosion never fire — band 3's design silently switched off |
| `COMPANION_DAMAGE` ↔ system 5's `POW` | when companion damage exceeds the player's DPS, attribute-point investment loses meaning |
| `TIMEOUT_SEC` ↔ offline advance rate | system 18's budget for one absence = floors × per-battle duration; 60 s × many floors would eat the absence budget |

> **`COMPANION_DAMAGE` / `COMPANION_PERIOD` are no longer temporary values (W-1 closed, re-checked 2026-12-24).** System 14 has been written and ruled `COMPANION_DAMAGE = 10` (about 43% of the player's DPS), `COMPANION_PERIOD = 1500`; at 3 the guard was optimal in 99% of winnable cells, making stance choice fake. **This system now reads these two values from 14, no longer carrying its own copy.** How stance changes them is applied via `StanceModifiers` (R2b), not by changing these two constants.

## Visual/Audio Requirements

**This system does not render, but outputs all the time information systems 23/24 need to replay.** `Category: Gameplay` requires this section per `/design-system`, and the `art-director` lens has run (reading `design/art/art-bible.md` §2.3 state 2 "encounter / auto-combat").

| `events[].kind` | art bible carrier | Constraint |
|---|---|---|
| `playerHit` | attack arc (§2.3 state 2) | lantern amber |
| `companionHit` | companion silhouette | distinguishable from the player, but **no new colour** |
| `enemyHit` | hit feedback | **never a white flash** — §2.3 state 2 states it, use lantern amber's **two-frame hue shift** |
| `win` / `retreat` / `timeout` | state transition | belongs to systems 23/24; this system only gives the moment |
| `permastunned` | **none** | a data error, no animation |

**art bible §2.3 state 2, verbatim**: "emotional goal: tense **spectating**, not adrenaline. The player should not want to press any key." The `events[]` this system outputs is exactly the data source for that "frequency of monster curve-silhouettes entering/leaving the lantern's edge" — **this system decides the rhythm, not the appearance**.

**The order within the same millisecond must be visible** (E8): `playerHit → companionHit → enemyHit` must have a sequence in the replay, not three frames stacked together. Otherwise in the battle where `ttk === ttd`, the player would see "dying together" while the verdict is retreat.

**Sound**: none. This system produces no sound events; attack sounds, hit sounds, death sounds belong to `sound-designer`, triggered from systems 23/24.

## Game Feel

**This system has no feel.** It has no input, no response, no impact timing — all feel belongs to systems 23/24's replay layer.

The only indirect responsibility: `effAtkPeriod`'s fastest value is **200 ms** (`SPD = 50`, system 5 F2's hard floor). This decides that the replay layer plays an attack at most once every 200 ms; faster than that the animation would blur into a mess. **This is a hard constraint for `technical-artist`, not feel design.**

`/design-system` rule: Game Feel is mandatory for `Gameplay`. This section is written as "no feel" rather than left as a placeholder, to record this judgement — a reader seeing an empty placeholder would think it was forgotten.

## UI Requirements

**This system has no UI.** No panels, no buttons, no HUD.

The only data it gives the UI layer is `CombatOutcome`:

| Consumer | What it reads | What for |
|---|---|---|
| **21** return-summary-panel | `outcome`, `tMs` | "how long this floor took" |
| **17** failure-diagnosis | `outcome` | decide which sentence to say (`retreat` → defence; `timeout` → output; `permastunned` → configuration error) |

**This system does not decide the copy.** How to say "could not survive" vs "could not clear" belongs to system 17 and `writer`.

## Cross-References

### Changes this design proposes to existing documents

| # | Document | Change | Status |
|---|---|---|---|
| **X1** | `systems-index.md` line 50 | `Depends On` gains `floor-and-boss-definitions` | ✅ **fixed** (2026-12-02) — system 4 line 477 already declared itself 6's upstream, the index omitted it |
| **X2** | `floor-and-boss-definitions.md` line 477 | the downstream table's "not written" → points at `combat-resolution.md` | ✅ fixed |
| **X3** | `floor-and-boss-definitions.md` after line 487 | add the **three load-time checks** this system requires in reverse: `damage ≥ 1`, `stunMs_base < periodMs`, ordinary enemies `hp ≥ 1` | ✅ written, **but system 4's R3 spec has not yet added these constraints** — to land when system 4 is re-reviewed |

> **X3 is the only item this GDD has not closed.** The three checks are written into system 4's "reverse obligations" section, but R3's `EnemyRow` field spec itself is unchanged. Writing them there is **a to-do for system 4**, not an active check. If system 4's next review does not add them, this system's E6/E11 and F5's `hp ≥ 1` boundary are only documentary promises.

### Other documents' values this system references

| Document | Section / line | Referenced content |
|---|---|---|
| `attributes-and-derived-stats.md` | F1 | `damage = max(1, POW − floor(armor × (1 − PEN)))` — this system's F1 copies it as-is |
| `attributes-and-derived-stats.md` | F2 | `atkPeriodMs = clamp(ceil(10000/SPD), 200, 2000)` — this system's F2's base term |
| `attributes-and-derived-stats.md` | F3 | `DR = min(0.75, effArmor/(effArmor+50))`, `effArmor = max(0, floor(VIT×(1−incomingPEN)))` — this system's F3 copies as-is |
| `attributes-and-derived-stats.md` | F4 | `maxHp = HP × 10` — this system's F3 copies as-is |
| `attributes-and-derived-stats.md` | F7 | `stunMs_eff = max(ceil(base×20/100), ceil(base×40/(RES+40)))` — this system's F2's stun term copies as-is |
| `attributes-and-derived-stats.md` | F6 | the five attributes do not collapse — this system's E1 limits its scope to "on the premise of being winnable" |
| `attributes-and-derived-stats.md` | line 426 | the downstream table already lists this system as a hard dependency |
| `attributes-and-derived-stats.md` | line 440 | "system 6 must set a combat-duration cap" — this system fulfils it with `TIMEOUT_SEC` |
| `floor-and-boss-definitions.md` | R3 | `EnemyRow`'s nine-field shape |
| `floor-and-boss-definitions.md` | F3 | `STUN_PROFILE = [[0,600,0],[0,800,800],[400,800,1200]]` |
| `floor-and-boss-definitions.md` | F6 | the corrosion segmentation `pre/post` and boundary attribution — this system's F6 is fully consistent with it |
| `floor-and-boss-definitions.md` | line 477 | the downstream table already lists this system as a hard dependency |
| `systems-index.md` | line 225 | C-3's advance chain `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19` — **execution order, not data dependency** |
| `systems-index.md` | line 217 | C-1 walls are RNG-independent — this system is not involved (walls belong to 15) |
| `counter-rng.md` | R6 | `resolveBoss(build, bossDef)` signature has no rng — this system's R8 is isomorphic |
| `game-concept.md` | line 111 | "the party auto-paths, fights, drops. You watch, you do not operate" — Player Fantasy's basis |
| `game-concept.md` | line 227 | "NOT fully manual combat" — this system provides no operation layer |
| `game-concept.md` | line 541 | band 3 corrosion `CORROSION_ONSET_SEC = 20` — this system's F6's landing |
| `art/art-bible.md` | §2.3 state 2 | tense spectating, lantern amber two-frame hue shift, **never a white flash** |

### Three clarifications that must be stated (against misreading)

**① This system is not system 15's upstream.** Index C-3's chain places `6 combat` before `15 boss`; that is **execution order**. System 15's `resolveBoss` independently implements the wall's judgement (system 4 F6) and **does not consume** this system's output. A reader would naturally assume 6 is 15's upstream because it comes first.

**② This system does not implement "a floor with multiple enemies".** One `EnemyRow` row = one enemy; one `resolveFloorCombat` resolves one enemy. System 4 R3 already states "2–3 rows are an encounter combination, with only one enemy on screen at a time" (art bible §6.3.1). The multi-enemy flow belongs to system 10.

**③ This system's four `outcome` values differ from system 4 F6's `checks[]` vocabulary.** System 4 uses `["survival","ttk","heal"]`, this system uses `["win","retreat","timeout","permastunned"]`. They serve different purposes: the former is **the wall's diagnostic dimension**, the latter **ordinary-floor resolution results**. Do not merge them.

### Reverse preconditions: obligations this system imposes on downstream

| Obligation | Consequence if unmet |
|---|---|
| system 14 must output `{DAMAGE, PERIOD}` two integers | this system can only eat temporary values |
| system 17 must report `permastunned` as a configuration error | the player sees "a defeat" while it cannot be fixed by any build |
| system 18 must advance in integer milliseconds, and must not scale `tMs` | offline and online diverge |
| systems 23/24 must replay by `events[]`'s `t`, and must not recompute | presentation and judgement diverge |

### Version and status

| Item | Value |
|---|---|
| This system's GDD version | 1 (first draft, 2026-12-02) |
| Pending | X3 (system 4 R3's three checks not added) |
| This document has not been independently reviewed | yes |

## Acceptance Criteria

Each is independently verifiable by QA: given input, assert output. **All literals below were verified with an executable model on 2026-12-02 (23/23).**

### Group A — Damage (F1)

| # | Assertion | Verification |
|---|---|---|
| **AC1** | `dmg(12, 3, 0) === 9` | literal |
| **AC2** | `dmg(12, 3, 500) === 11` | literal |
| **AC3** | `dmg(1, 20, 0) === 1` | bottomed out |
| **AC4** | `dmg(12, 20, 0) === 1` | completely unhurtable |
| **AC5** | `dmg(12, 5, 1000) === dmg(12, 5, 900)` | PEN upper clamp |
| **AC6** | `dmg(12, 5, −100) === dmg(12, 5, 0)` | PEN lower clamp |
| **AC7** | for any `POW ∈ [1,200]`, `armor ∈ [0,20]`, `PEN ∈ [−1000, 2000]`, `playerDamage ≥ 1` | exhaustive |

### Group B — Attack interval and stun (F2)

| # | Assertion | Verification |
|---|---|---|
| **AC8** | `atkPeriod(10) === 1000` | literal |
| **AC9** | `atkPeriod(50) === 200` | upper bound |
| **AC10** | `atkPeriod(1) === 2000` | lower bound |
| **AC11** | `stunEff(600, 8) === 500` | literal |
| **AC12** | `stunEff(600, 160) === 120` | 80% cap |
| **AC13** | `stunEff(600, 400) === 120` | no further drop after the cap (`max` floor) |
| **AC14** | `effP(1000, 2400, 500) === 1264` | literal |
| **AC15** | `effP(1000, 2400, 120) === 1053` | literal |
| **AC16** | `effP(1000, 2400, 2400) === Infinity` | permanent control |
| **AC17** | `effP(1000, 2400, 0) === 1000` | equals base period with no control |

### Group C — Damage taken (F3)

| # | Assertion | Verification |
|---|---|---|
| **AC18** | `DRm(effArmor(10, 0)) === 166` | literal |
| **AC19** | `DRm(effArmor(150, 0)) === 750` | cap |
| **AC20** | `DRm(effArmor(10, 900)) === 19` | penetration almost nullifies armour |
| **AC21** | `hitTaken(26, 166) === 22` | literal |
| **AC22** | `hitTaken(26, 750) === 7` | still 25% damage after the cap |
| **AC23** | for any `DRpermille ≤ 750`, `damage ≥ 1`, `hitTaken ≥ 1` | exhaustive; **never fully immune** |

### Group D — Resolution (F5)

| # | Assertion | Verification |
|---|---|---|
| **AC24** | base build (12/10/10/10/10, RES 8) + companion 3/1500 vs f1 brute (armor3/hp60/dmg6/per2400) → `outcome === "win"`, `tMs === 6000` | literal |
| **AC25** | as above vs f5 brute (armor8/hp160/dmg14/per2300) → `outcome === "retreat"`, `tMs === 20700` | literal |
| **AC26** | as above vs f3 flank (armor5/hp90/dmg9/per2400/PEN100/stun600) → `outcome === "win"`, `tMs === 12640` | literal |
| **AC27** | AC26's build with `RES` changed to 160 → `tMs === 10530` (faster, because stun is shorter) | literal |
| **AC28** | the closed-form result and event-by-event simulation agree **exactly** on `outcome` and `tMs` across the 25 cases of 5 enemies × 5 `RES` | comparison test (blocking) |
| **AC29** | the constructed `ttk === ttd` case (player 10 dmg/1000ms, enemy 30 HP; enemy 50 dmg/1000ms, player 100 HP) → `outcome === "retreat"`, `tMs === 3000` | E3 |
| **AC30** | `enemy.hp = 0` → `outcome === "win"`, `tMs === 0` | F5 boundary |
| **AC31** | the player can never hurt it (`POW 1` vs `armor 20, hp 780`) → `outcome === "timeout"`, `tMs === 60000` | not `permastunned` |

### Group E — Corrosion (F6)

| # | Assertion | Verification |
|---|---|---|
| **AC32** | `effArmor(10, 0) = 10` → after corrosion `5`; `DRpermille 166 → 91`; `hitTaken(26) 22 → 24` | literal |
| **AC33** | `onset 20000, period 2100` → `floor(20000/2100) === 9` hits un-corroded | boundary attribution |
| **AC34** | when `corrosionOnsetMs === null`, `taken(T)` equals the corroded version for `T < onset` | no-corrosion equivalence |

### Group F — Purity and contract (R1, R8)

| # | Assertion | Verification |
|---|---|---|
| **AC35** | `resolveFloorCombat`'s source has `Math.random` appearing 0 times | `grep` |
| **AC36** | `resolveFloorCombat`'s TypeScript signature **contains no rng parameter** | type level |
| **AC37** | the same `CombatInput` called twice gives deeply equal `CombatOutcome`s | purity |
| **AC38** | `resolveFloorCombat` has zero imports in `src/game/` (other than systems 5, 4's pure-function modules) | zero DOM, zero clock |
| **AC39** | `outcome`'s range is exactly the four values `{"win","retreat","timeout","permastunned"}` | closed set |

### Group G — Timeline (F7)

| # | Assertion | Verification |
|---|---|---|
| **AC40** | `events[].length === playerHits + companionHits + enemyHits + 1` | count |
| **AC41** | `events[]` is non-decreasing by `t` | ordering |
| **AC42** | within the same `t` the order is `playerHit → companionHit → enemyHit` | E8 |
| **AC43** | `events[]`'s last item has `kind === outcome` and `t === tMs` | terminal state |

### Group H — Boundaries and errors (E6, E11)

| # | Assertion | Verification |
|---|---|---|
| **AC44** | `stunMs_eff ≥ enemy.periodMs` → `outcome === "permastunned"`, `tMs === timeoutMs` | E6 |
| **AC45** | `companion.DAMAGE = 0` → the result equals `companion.PERIOD = ∞` | E9 |
| **AC46** | `enemy.damage = 0` passed in → system 4's load-time check should already have rejected it; this system **does not** special-case it (still computes `hitTaken = 1`) | E11 |

### Explicitly not accepted

| Not done | Reason |
|---|---|
| combat animation, particles, sound | belong to systems 23/24 |
| multi-floor advance, encounter combinations | belong to system 10 |
| boss wall win/loss | belong to system 15 |
| drops, experience | belong to systems 9/7 |
| the player copy for `permastunned` | belongs to system 17 + `writer` |

> **AC28 is the most important one.** The closed-form and the simulation must be bit-identical — if not, it means a closed-form derivation has an assumption not made explicit (e.g. whether a boundary is inclusive), which is exactly what C-3 guards against. **This must be a blocking test, not a "spot check".**

## Open Questions

| # | Question | Who answers | When | Blocks what |
|---|---|---|---|---|
| **OQ1** | **Is `TIMEOUT_SEC = 60` the same number as system 4's `resolveTimeoutSec`?** System 4 F6's walls use `30/60/40` seconds, this system uses 60. Should ordinary floors and walls have different windows? | user | when system 15 is designed | if they should unify, both places need changing |
| **OQ2** | **Who finally decides the companion's `DAMAGE`/`PERIOD`?** This system uses the temporary values 3/1500. Before system 14 is written, this value affects all balance measurements | system 14 | when system 14 is designed | this system's Tuning Knobs' final values |
| **OQ3** | **When a floor has 2–3 enemies, is it resolved battle by battle or combined into one "encounter"?** This system resolves a single enemy only. System 10's decision on flow affects the offline advance's call count | system 10 | when system 10 is designed | system 18's advance budget |
| **OQ4** | **When will `X3`'s three load-time checks be added to system 4's R3?** They are currently only written in the "reverse obligations" section, R3's field spec unchanged | user | when system 4 is re-reviewed | E6/E11/AC46 actually taking effect |
| **OQ5** | **What should the player see for `permastunned`?** This system gives `outcome`, the copy belongs to 17 + `writer`. But this is a **configuration error** the player cannot fix | user + writer | when system 17 is designed | does not block this system |
| **OQ6** | **The `tank` build takes 27 s to clear f5 — is band 0's ordinary floor too slow?** 27 seconds to watch one floor; advancing 100 floors idly is 45 minutes. Is that an acceptable idle pace or too slow? | user | Stage A measurement | system 4's enemy numbers and `TIMEOUT_SEC` |
| **OQ7** | **Is `SPD`'s 200 ms hard floor too tight in ordinary combat?** Past `SPD 50` each point shortens by under 4 ms (system 5 F2). This system's E2 already records POW dominating SPD, but does high SPD need another outlet? | user | Stage A | does not block the MVP |

### Problems closed by this design

| Old problem | How closed |
|---|---|
| "frame-by-frame simulation or closed form for combat" | **closed form** (Overview + F5): 1 Hz and 60 Hz bit-identical, AC28 verifies |
| "what does HP reaching zero count as" | **`retreat`**, one of two failure causes alongside timeout (R5) — Pillar 1's landing |
| "are `VIT`/`HP` useful in combat" | yes, but **only when output is sufficient** (E1). This is Pillar 4's correct behaviour, not a defect |
| "should combat read RNG" | **no**, the signature has none (R8), isomorphic to `counter-rng` R6 |
| "who wins when three sides strike at the same instant" | `ttk === ttd` resolves to `retreat` (E3 + F5's verdict order) |
| "is corrosion only for Boss 15" | **no**, ordinary combat also applies it over time (R9 + F6), otherwise band 3 would be ineffective for 95% of play time |
| "what about `enemy.damage = 0`" | system 4's load-time check rejects `damage < 1` (E11), this system does not special-case it |

### This document's own status

| Item | Value |
|---|---|
| Eight-section completeness | 8/8 (+ Summary and 5 optional sections) |
| Independently reviewed | **no**. A designer may not provide `/design-review` within their own session |
| Next step | Phase 5 (CD-GDD-ALIGN gate, registry, systems-index, `active.md`), then run `/design-review design/gdd/combat-resolution.md` in a **fresh session** |
