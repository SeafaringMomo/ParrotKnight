# Save Persistence

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: user + Claude (design-system)
> **Last Updated**: 2026-12-10
> **Last Verified**: 2026-12-10
> **Implements Pillar**: Pillar 2 (the road walks itself) — primary; without persistence the absence cannot be measured; Pillar 1 (never die, only retreat) — no save path may ever cost the character

## Summary

This system is **the save's caller**: it decides **when to save, where to store, what to do when saving fails**, and **whom to ask for which values at boot**. System 1 already owns the envelope shape and the migration chain (`encode`/`load` are its pure functions); this system takes those functions and puts them against `localStorage` — **it assembles not one byte itself**.

It does five things:

1. **Write**: at a player decision point, call `encode` + `setItem`, stamping `meta.savedAt` before the call.
2. **Read**: at boot, `getItem` → `load`, and route each of the four `loaded` / `fresh` / `salvaged` / `ok:false` results down its own path.
3. **Answer other systems' questions**: `currentSessionId` (19 waits for it), `lastSeenAt` and the absence seconds (18 waits for them), the "this absence is settled" flag (21 waits for it), and the auto-open-chests switch (21 reads it).
4. **Catch fallout**: on any `ok:false` or `salvaged`, **offer export first, then the message** — because Safari's ITP deletes storage after about 7 days, and export/import is the only insurance the concept promoted into the MVP.
5. **Clamp**: clamp the absence seconds to `IDLE_GAIN_CAP_SEC` (6 h, D-3) before handing them to 18 — 18 only declares the bound it needs, and clamping is the caller's job. `MAX_ABSENCE_SEC` separately serves as a clock-jump robustness bound, not a gain bound.

**It does not own the envelope** (system 1), does not own the semantics of session content (19's `provenance`, 18's absence projection), and does not compose the boot order (that is `src/main.ts`'s contract).

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `state-envelope-and-migrations, counter-rng`

## Overview

**This system is a thin caller between two boundaries: `localStorage` on one side, pure functions on the other.**

```
write: player decision → makeMeta(savedAt) → encode(slices, meta) → setItem(key, bytes)
read:  boot → getItem(key) → load(bytes) → {loaded | fresh | salvaged | false}
```

**It answers four interfaces other systems are waiting on** — that is half the reason this system exists:

| Consumer | What it is waiting for | How this system supplies it |
|---|---|---|
| **19** bag-cap | `currentSessionId` | the second field of the `session` slice; advanced by the **absence boundary** (R4) |
| **18** offline-simulation | `lastSeenAt`, the clamped absence seconds | `session.lastSeenAt`; `clamp(elapsed, IDLE_GAIN_CAP_SEC)` |
| **21** return-summary-panel | the "this absence is settled" flag | `session.absenceSettled` |
| **21** return-summary-panel | the auto-open-chests switch | `session.autoOpenChests` |

**What it does not give is just as important**: it does **not** compose the `load → migrate → offline → summary` order. The index says plainly, "Boot composition belongs in `src/main.ts` / a bootstrap module, specified as a contract in 17's and 20's GDDs" — **this GDD is that contract**, and the implementation is in `main.ts`. Giving 20 a `bootstrap()` would make 20 depend on 18, which the index forbids ("20 ← 1, 2 — not ← 18").

> **① The session identifier is this system's only real design decision.** It cannot be `savedAt` (19 already rejected that: refreshing the page would equal a new session, so a player could re-enter once and dismantle all 60 items at 1.0, reopening Pillar 6's 94× passive hole exactly as before). It must be a **persisted, monotonically increasing integer**, advanced **only at a real absence boundary**. User ruling (2026-12-10): **leaving for more than `ABSENCE_THRESHOLD_SEC = 60` seconds and coming back = a new session**. That threshold is simultaneously `18`'s "should we run offline" test — **one number, two uses, and it must be the same number**, otherwise you get the self-contradictory state "it is a new session but offline did not run" (items dismantled at 1.0, but time not advanced).

> **② The storage medium is `localStorage`, and both of its failure modes are handled explicitly.** Quota (`QuotaExceededError`, which most code does not catch, so the player believes it saved) and eviction (Safari's ITP at about 7 days, and possibly under browser pressure). The former **throws synchronously**, and this system must catch it and divert to the export path; the latter **cannot be detected** (`getItem` returns `null`, indistinguishable from a first launch — system 1's `fresh` already labels that ambiguity honestly).

> **③ Almost all of this system's verification cost is on the "failure paths".** The happy path is 20 lines; the hard part is quota full, a broken migration chain, a malformed slice, ITP having deleted the save — **each of which must give the player a way out, not a blank screen**. System 1's `salvaged` and "export before prompting" exist for exactly this, but they only hold if 20 actually implements that path.

## Player Fantasy

**Positioning `[B] indirect`**. `Category: Persistence` → the **Foundation/Infrastructure** row: primary `systems-designer`, supporting `gameplay-programmer` (feasibility), `engine-programmer` (boot integration). The player never "uses" this system — they only become aware of it **when it fails**.

**Fantasy in one line**: **"While I was away, I didn't lose anything."**

**Player moment**: opening the game three days later. **The panel says "floor 10, 6 hours counted", the bag is still there, the essence is still there.** They thought about storage not once — that is exactly what success looks like. (One day or three days no longer makes a difference: after D-3 an absence over 6 hours produces the same result, so the "how long were you away" dimension collapses **here** — what remains on the panel is "the road walked 6 hours while you were gone".)

**Why `indirect` rather than no fantasy**: pure infrastructure has a fantasy too, and it is a **negative** one — "no surprises". This system **succeeding by not existing** is itself part of the player experience (Pillar 1's "never die, only retreat" landing at the storage layer: **no save path may ever cost the player the character**).

**Three demands this fantasy places on the design**:

| Demand | Where it lands |
|---|---|
| Saving **never fails silently** | R6 / R9: a `setItem` throw must be caught and diverted to export |
| Saving is **never quietly degraded** | R7: `salvaged` must show the player "which part was not read back" |
| The player **always has a way out** | R8: every failure path offers an export button |

**What this fantasy does not promise**:

1. **Not "you will never lose your save".** Safari's ITP deletes `localStorage` after about 7 days, and the browser may evict under pressure. **This system cannot detect or prevent either.** It only promises: **while you can still act, here is a way to get your data back** (export/import).
2. **Not "cross-device sync".** That is system 32 (Beta). The MVP has only the manual backup of export/import.
3. **Not "saving your every step automatically".** It saves **at decision points** (user ruling 2026-12-10) — the intermediate state of auto-combat never hits disk. **The cost**: a crash loses the current floor's progress, restarting from the floor start. **This is deliberate**: floors are the minimum save granularity (system 10's E8), and saving inside a 60 Hz loop would freeze the main thread.

> **One honest limitation.** This system's worst failure mode is **the player thinking it saved when it did not** (`setItem` throwing `QuotaExceededError` with nobody catching it). The concept already flags this at line 558. So this system's most important AC is not "it can save", but **AC-X: when the quota is full it must divert to the export path, and the player must see a message**. That only runs when the quota really is full — **a small fake quota must be injected in tests to force it to run** (system 1's F2 already states "tests may inject a small value").

## Detailed Design

### Core Rules

**R1 — This system does not assemble bytes; it only calls system 1's pure functions.**

```ts
save(slices: SliceMap, savedAt: int): SaveResult
load(): LoadResult
```

- **Does not construct** a `SaveFile`: `encode` does (system 1's C-1).
- **Does not parse** JSON: `load` does (system 1's C-3).
- **Does not migrate**: `load` runs the migration chain internally (system 1's C-3, six stages).
- **Does not validate slice shapes**: `parse` does (system 1's C-2).

**This system does only the four things system 1 does not**: read the clock, touch `localStorage`, catch exceptions, decide UI prompts.

**R2 — `meta.savedAt` is written **before** `encode`, and is an integer second count.**

```
save(slices, savedAt = floor(now / 1000)):
    if not Number.isInteger(savedAt) or savedAt < 0: return { ok:false, reason:'invalid-savedAt' }
    meta = { savedAt, gameBuild: BUILD_ID }
    enc  = encode(slices, meta)          # system 1's pure function
    if not enc.ok: return { ok:false, reason:enc.reason }
    try: localStorage.setItem(KEY, enc.bytes)
    catch e: return { ok:false, reason:'quota-exceeded', raw:enc.bytes }
    return { ok:true, chars: enc.bytes.length }
```

System 1's `encode` is a **pure function** (its §Dependencies states plainly "`meta.savedAt` is written by 20 before `encode`"), so the clock can only be read here.

**`savedAt` must come from `Math.floor(Date.now()/1000)`, not `Math.floor(performance.now())`** — the latter is milliseconds since page load, meaningless across sessions.

**R3 — Write timing: only at decision points, never inside a tick.**

**Writes allowed** (all are "the player did a thing"):

| Decision point | Why |
|---|---|
| submitting a build (8's `submit`) | Pillar 5's core action; the most expensive to lose |
| equip / unequip (8) | the product of the player's judgement |
| stance switch (14) | as above |
| allocate / respec points (12) | as above |
| dismantle / upgrade (13) | consumed an irreversible resource |
| panel closed (end of 21's screen 2) | `absenceSettled` being set must hit disk, or chests get opened twice |
| chest-opening sequence ends | the bag and essence changed |
| page hidden (`visibilitychange` → hidden) | the last chance; no tick included |

**Writes forbidden**: combat tick, room advancement, anything inside a 60 Hz loop. System 1's §Dependencies, verbatim: "`encode` + `setItem` ≤ 2 ms p99 (bag full); **at most one save per player decision; no saving inside the 60 Hz loop**".

> **Multiple calls within one decision must be de-duplicated.** One "dismantle 5 items" is one decision and one write, not five. In implementation the caller merges them; this system **does not build in throttling** (throttling would hide the caller's problem and introduce hidden state).

**R4 — The session identifier is advanced by the absence boundary.**

```
on boot:
    now      = floor(Date.now()/1000)
    lastSeen = session.lastSeenAt            # 0 if fresh
    absent   = (lastSeen === 0) ? 0 : max(0, now − lastSeen)

    if fresh:                    session.currentSessionId = 1
    elif absent > ABSENCE_THRESHOLD_SEC:  session.currentSessionId += 1
    # else: same session, id unchanged

    session.lastSeenAt = max(session.lastSeenAt, now)     # see below
```

- **`absent` uses `max(0, …)`**: the system clock may go backwards (user changes the time, NTP correction), and a negative absence must be clamped to 0, not left negative.
- **`lastSeenAt` uses `max(old, now)`, not a direct assignment of `now`**: on a clock rollback a direct assignment would push the timestamp **backwards**, so the next boot computes a larger absence and it might be treated as a real one. **`lastSeenAt` is a high-water mark**, not "the time last seen" — the name is kept, the semantics are monotonic.
- **`absent` is clamped to `IDLE_GAIN_CAP_SEC` before being handed to 18** (R5, 6 h, D-3).
- **On `fresh` the id is 1**, not 0 — 0 is reserved for "no session" (19's `pickedAt === undefined` goes through `carriedOver`; if the id were also 0, an `undefined == 0` approximation would misjudge, and **19 already uses `===` explicitly to prevent that**; this system does not create that trap).

**Why the id is `+1` rather than a timestamp**: a timestamp would jump with the system clock (a user changing the time → the id going backwards → items already "this session" becoming "cross-session", or the reverse). **A monotonic integer does not depend on the clock.**

**R5 — The absence seconds are clamped to `IDLE_GAIN_CAP_SEC` before being handed to 18 (D-3, 2026-12-25).**

```
elapsedFor18 = min(absent, IDLE_GAIN_CAP_SEC)    # IDLE_GAIN_CAP_SEC = 21600 (6 h)
```

**This is Pillar 6's "no farming the answer" landing on the "time" dimension.** However long an absence is, it advances at most **6 hours** of offline gain. Longer absences **produce nothing extra** — no more floors, no more XP, no more drops, no more chests.

| Absence | Actually simulated | Returned to the player |
|---|---|---|
| 1 h | 1 h | 1 h of progress |
| 6 h | 6 h | 6 h of progress |
| 8 h (typical) | 6 h | **6 h** — the last 2 h are dead |
| 24 h | 6 h | **6 h** |
| 7 d (Safari ITP boundary) | 6 h | **6 h** |

> **Why 6 hours rather than "no cap".** The old bound was `MAX_ABSENCE_SEC = 604800` (168 h), equivalent to **no cap** — and that absence stopped at `floor-cap` after 11.67 h, with the remaining 156 hours producing no ticks. **So the old "bound" only prevented integer overflow, it was not an economic rule.** 6 h is: it makes "idle two hours more" and "idle two hours less" produce the same thing, so **return frequency is no longer a function of intensity**.
>
> **6 h was back-solved from an existing anchor, not picked at random.** System 10's anchor is **40 min/floor** (2,400 s), and 6 h = 21600 s ≈ **9 floors**. A 6 h absence can push the party from floor 1 to about floor 10 (including Boss 10's check), **but not Boss 15** — the player must reach the final boss on the **second absence**. That is the "sample size ≥ 2 returns" D-3 wants: one return cannot exhaust all content, so the situation "come back once and you're done, no choices after that" disappears.
>
> **The cost: `MAX_ABSENCE_SEC` is still 604800, but it only serves "clamp an abnormal clock jump" and no longer defines gain.** The two numbers have separate jobs: `MAX_ABSENCE_SEC` guards against `Date.now()` jumping ten years ahead; `IDLE_GAIN_CAP_SEC = 21600` sets the gain ceiling. **Do not merge them** — one is robustness, one is design.

> **This changed the meaning of `AbsenceOutcome` without changing its shape.** `elapsedUsed` is now usually `21600` rather than `absent`; the `time-expired` stop now almost always fires at 6 h (except when floors hit `floor-cap` first). 18's F3 priority is unchanged, because `time-expired` was already the lowest priority. **21's "absence duration" row should show "you were away 10 hours, 6 of which counted toward progress", not "10 hours"** — otherwise the player would think the last 4 hours were counted but gave nothing.

**R6 — A `setItem` throw must be caught, and is its own failure path.**

```
catch e:
    if e.name === 'QuotaExceededError' or e.code === 22:
        return { ok:false, reason:'quota-exceeded', raw }
    return { ok:false, reason:'storage-unavailable', raw }
```

- **`raw` is the already-encoded bytes** — they **were not written**, but they are the only thing the player can get back on export.
- **`storage-unavailable`** covers Safari private mode (`setItem` throws `SecurityError`), storage disabled, and cross-origin iframe restrictions.

**Why the two reasons must be separate**: with `quota-exceeded` the player can delete something and retry; with `storage-unavailable` they cannot change it and can only export. **One shared message would mislead half of them.**

**R7 — Each of the four load results takes its own path.**

| `load()` returns | This system's action |
|---|---|
| `loaded` | normal entry, no prompt |
| `fresh` | normal entry (no save), **no prompt** — "no save" and "evicted" are indistinguishable (system 1's C-4), and a prompt would turn a first launch into an incident |
| `salvaged` | enter, **show "some data could not be read back: <lost>" + export button** |
| `ok:false` | **do not enter the game**, show the failure reason + export button + "retry" |

**`salvaged` must show the `lost` slice names (human-readable)**, not "the save is partly corrupt". System 1's C-4, verbatim: let 20 say "the bag could not be read, but the character is safe" rather than a blanket "the save is broken".

**R8 — Every failure path offers export first.**

```
if load failed or salvaged:
    offer(export(raw))       # first
    show(message)
```

**The order cannot be reversed**: prompting before export means the player may have closed the page while reading the prompt. System 1's §Dependencies, verbatim: "on any `ok: false` or `salvaged`: offer the export first, then the prompt".

**Export is** downloading a text blob (`raw`) **plus an input box that can be pasted back**. **This system does not define that UI's details** (R12 / UI Requirements); it only guarantees `raw` is handed over.

**R9 — After a save is evicted, `fresh` is the only result, and it is not distinguished.**

When `getItem` returns `null`, **this system cannot know** whether it is a first launch or ITP deleted the save. System 1's C-4 already wrote that ambiguity into `fresh`'s type. **This system does not "guess"**:

- It does not check "is there any trace of past activity" (that would need another storage key, and that key would be deleted too).
- **It does not prompt "your save may be lost"** — for a first-launch player that is a false alarm.

> **This is this system's least satisfying rule, and it cannot be better.** If ITP deleted the save, the player's experience is "back to floor 1" — **exactly like the first time**. The only mitigation is export/import (this system guarantees `raw` can come out, but after eviction the `raw` is gone too). **This is a platform limitation, not a design oversight** (the concept already concedes it at line 388).

**R10 — This system owns the `session` slice, and is its only writer.**

```ts
interface SessionSlice {
  currentSessionId: int;     // ≥ 1
  lastSeenAt: int;           // integer Unix seconds; 0 = never saved
  absenceSettled: boolean;   // 21's R11 / X2
  autoOpenChests: boolean;   // 21's E11 / X7
}
```

**This is the ninth slice registered on the envelope** (system 1's C-2 table lists 8, with `session` having only one field, `lastSeenAt` — this system adds three, **bumping the slice version to 2**).

**Migration**: `migrate: { 1: (raw) => ({ currentSessionId: 1, lastSeenAt: raw.lastSeenAt ?? 0, absenceSettled: true, autoOpenChests: true }) }`.

- `currentSessionId: 1` — an old save is treated as session 1, **not 0**.
- `absenceSettled: true` — an old save has no unsettled absence, **otherwise the first boot after upgrading would open chests twice** (an old save's `chests.queue` may be non-empty).
- `autoOpenChests: true` — concept line 69 presumes auto-open on by default.

**R11 — `absenceSettled` is set at the end of screen 2, not the end of screen 1.**

```
boot: if not session.absenceSettled: → 21 shows the panel
      21 completes (after screen 2 ends) → session.absenceSettled = true → save()
```

21's E9 and R11 state plainly: closing halfway loses chests, so **the flag must be set after screen 2 completes**.

> **This produces an acceptable state**: if the player closes during screen 2, the next boot **shows the same panel again** (the same `AbsenceOutcome` is gone, but the chests left in `chests.queue` are still there). 21's E9 already defines this behaviour: screen 1 redisplays, and screen 2 continues from the remaining chests. **This is deliberate** — "seeing the panel twice" beats "losing unopened chests".

**R11b — Three `session` writer functions, so "sole writer" is an executable rule (C-10 / W-6).**

R10 says this system is the sole writer of the `session` slice, but the old draft **had no writer functions at all** — 21 set `absenceSettled` directly, 22 changed `lastSeenAt`/`currentSessionId` directly, and 25 needed to write `autoOpenChests`; three callers were assigning on their own. That made R10 a declaration nobody was executing.

Three named writers, all pure functions returning a new slice:

```ts
settleAbsence(session)              -> SessionSlice   // absenceSettled = true (called by 21 after screen 2)
setAutoOpenChests(session, on)      -> SessionSlice   // called by 25's settings panel (C-10)
advanceSession(session, now)        -> SessionSlice   // lastSeenAt high-water mark + absence test, R4's semantics (called by 22 and the boot path)
```

- **21, 22 and 25 all call only these three, and never assign directly.** Where 21's R11 says "set", it now calls `settleAbsence`; 22's R4 now calls `advanceSession`; 25's settings now calls `setAutoOpenChests`.
- None of the three touches `localStorage`; persisting is still the caller's `save(...)`.
- `advanceSession`'s `now` is Unix seconds supplied by the caller (20's boot path uses `Date.now()`, 22 uses `lastSeenAt + elapsedSeconds`).

> **C-10: the auto-open-chests switch's full chain is now closed.** `session.autoOpenChests` (default true) → 25's settings panel displays and writes it → `setAutoOpenChests` → 11 reads it to decide "open on accumulation vs enqueue". Previously this chain broke at "who writes it", and the `true` default had 11 always auto-opening, making 21's screen 2 (the sole vehicle of art bible §2.3 state 5) **unreachable for every player**.

**R12 — This system does not own the export UI, only the bytes export needs.**

`raw` is a `string` (already-encoded JSON). **The `download` and `paste` interfaces belong to 25** (or a temporary HTML before it). This system guarantees: **any `ok:false` result carries `raw`** (system 1's C-4 already guarantees this), and this system passes it through unchanged.

**R13 — The boot order is a contract, not a function.**

**Order** (written here for `src/main.ts` to implement; **this system does not implement it**):

```
1. load()                    → SliceMap | salvaged | fresh | fail
2. compute absent (R4)       → advance session, clamp elapsed
3. if absent > ABSENCE_THRESHOLD_SEC:
     18.simulate(state, elapsedFor18, tuning)
        → { state' : SliceMap, outcome : AbsenceOutcome, diagnoses : Diagnosis[] }
     state ← state'                      ← the returned new state must be caught
4. if absenceSettled is false:
     21.present(outcome, queue)          ← two args; the diagnostic scalars are in outcome.failedAxes
     → SummaryView (handed to 25 for rendering)
5. → the world layer (using step 3's state')
```

**Step 2 must follow step 1 and precede step 3**: `absent` needs `lastSeenAt` (read from the save), and 18 needs the clamped `absent`.

> **N-6: the old draft's three-line call was wrong on all three counts, now fixed (2026-12-24).** (a) `18.simulate(state, elapsedFor18)` had only two args, while 18's signature is three: `simulate(state, elapsedSeconds, tuning)` (`offline-simulation.md:81`). (b) `21.present(outcome, queue, diag)` had three args, while 21 **explicitly removed the third** (`return-summary-panel.md:102`: "the signature has no third `diag` parameter"); the diagnostic scalars are in `outcome.failedAxes`. (c) The old draft **dropped the `state'` returned by `simulate`** — it computed a whole absence and then threw the result away, so the world layer would use the stale state read at load. Any one of the three alone makes the boot path unimplementable.

**Step 3's condition is `absent > ABSENCE_THRESHOLD_SEC`** — **it must be the same number as** R4's session-switch condition. If the two differ, you get "switched session but did not run offline" (items dismantled as `carriedOver` but time not advanced), or the reverse.

**R14 — A save is not delayed for "success".**

After `save()` returns `{ok:true}` the write is considered landed **immediately**. **No "delayed batch write"** — that would lose the save when "the player presses submit then closes the page", and submission is this system's most important decision point.

### States and Transitions

**This system has no persistent in-memory state**, only the `session` slice within one session (which is itself part of the save).

| From | Event | To | Side effect |
|---|---|---|---|
| boot | `getItem` → `null` | `fresh` | `currentSessionId = 1`, `lastSeenAt = now`, **no prompt** |
| boot | `load` → `loaded` | normal | compute `absent`, possibly advance the session |
| boot | `load` → `salvaged` | degraded entry | show `lost` + export |
| boot | `load` → `ok:false` | **do not enter** | export + retry |
| decision point | player action | persisted | `encode` + `setItem` |
| decision point | `setItem` throws | failure path | `quota-exceeded` / `storage-unavailable`, carrying `raw` |
| screen 2 ends | 21 completes | `absenceSettled = true` | persisted |

**Invariants**: `currentSessionId` is monotone non-decreasing; `lastSeenAt` is monotone non-decreasing (except a system-clock rollback absorbed by `max(0,·)`); **one boot advances `currentSessionId` by at most one**; `absent ≥ 0`.

### Interactions with Other Systems

| System | Hard/soft | What this system calls / gives it | Bidirectional |
|---|---|---|---|
| **1** state-envelope-and-migrations | **hard** | calls `encode(slices, meta)` / `load(bytes)` | ⚠ 1 already lists this system as downstream; **this system must back-fill the reverse reference** (1's "bidirectional-consistency to-do" states this) |
| **2** counter-rng | **hard** | the `rng` slice read/written through the envelope (this system does not know its fields) | ✅ |
| **19** bag-cap | **hard (downstream)** | `currentSessionId` | ⚠ 19 states it is waiting for it (X2) |
| **18** offline-simulation | **hard (downstream)** | `lastSeenAt`, the clamped `absent` | ✅ 18's E13 already states clamping belongs to 20 |
| **21** return-summary-panel | **hard (downstream)** | `absenceSettled`, `autoOpenChests` | ✅ 21's X2 / X7 |
| **32** fastify-backend | **soft** | the same envelope contract | ❌ undesigned |

**What this system requires upstream to do**:

| Upstream | Obligation | If unmet |
|---|---|---|
| **1** | `encode` is a pure function (reads no clock) | `savedAt` cannot be stamped before the call (R2) |
| **1** | every `ok:false` carries `raw` | the export path has no data to export (R8) |
| **1** | `createRegistry` failure is catchable | a blank screen at boot (system 1's §Dependencies requires "render a visible diagnostic") |
| **2** | `rng.cursor` is a plain integer | it cannot enter the envelope |

**What this system promises downstream**:

| Downstream | Promise |
|---|---|
| **19** | `currentSessionId ∈ [1, 2³¹−1]`, monotone non-decreasing, **advanced only at the absence boundary** |
| **18** | `elapsedFor18 ∈ [0, 21600]` (`IDLE_GAIN_CAP_SEC`), integer seconds, **already clamped** |
| **21** | `absenceSettled` becomes true only after screen 2 completes; `autoOpenChests` defaults to true |
| **all** | every failure path hands over a `raw` string |

## Formulas

**This system has only two formulas, both integer boundary arithmetic.** All literals were recomputed in Python (2026-12-10).

### F1 — Absence duration, session verdict and clamping

The absence-resolution formula is defined as:

```
absent(lastSeen, now)  = (lastSeen == 0) ? 0 : max(0, now − lastSeen)
newSession(lastSeen, now) = (lastSeen == 0) OR (absent > ABSENCE_THRESHOLD_SEC)
elapsedFor18          = min(absent, IDLE_GAIN_CAP_SEC)      # gain ceiling, D-3
absentGuarded         = min(absent, MAX_ABSENCE_SEC)        # clock-jump guard, not gain
lastSeen'             = max(lastSeen, now)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `lastSeen` | int | 0 – 2⁵³ | `session.lastSeenAt` | integer Unix seconds; 0 = never saved |
| `now` | int | 0 – 2⁵³ | `floor(Date.now()/1000)` | current integer seconds |
| `ABSENCE_THRESHOLD_SEC` | int | **60** | this system | above it = new session + run offline |
| `IDLE_GAIN_CAP_SEC` | int | **21600** (6 h) | this system (D-3) | **gain ceiling**: the absence handed to 18 advances at most this long |
| `MAX_ABSENCE_SEC` | int | **604800** | system 18 (its E13) | **clock-jump guard** (168 h); no longer defines gain (R5) |
| `absent` | int | 0 – 2⁵³ | calculated | true absence seconds (unclamped) |
| `elapsedFor18` | int | **0 – 21600** | calculated | the value handed to 18 (clamped to the gain ceiling) |

**Output Range:** `absent ≥ 0`; `elapsedFor18 ∈ [0, 21600]`.

**Example (all recomputed 2026-12-10):**

| `lastSeen` | `now` | `absent` | `elapsedFor18` | New session? | `lastSeen'` |
|---|---|---|---|---|---|
| 0 (fresh) | 1795000000 | 0 | 0 | **yes** (id → 1) | 1795000000 |
| 1795000000 | +30 s | 30 | 30 | **no** (page refresh) | unchanged |
| 1795000000 | +61 s | 61 | 61 | **yes** | 1795000061 |
| 1795000000 | −100000 s (rollback) | **0** | 0 | **no** | **1795000000 (does not retreat)** |
| 1795000000 | +7 d | 604800 | **21600** | yes | 1795604800 |
| 1795000000 | +10⁹ s | 1000000000 | **21600** | yes | 2795000000 |

**Invariants:** `elapsedFor18 ≤ IDLE_GAIN_CAP_SEC` always; `lastSeen'` monotone non-decreasing; **`elapsedFor18 ≤ absent`, strictly less only when `absent > IDLE_GAIN_CAP_SEC`**; after a clock rollback `absent` is 0 until the clock passes the high-water mark.

> **The last two rows' `elapsedFor18` is 21,600, not 604,800 (2026-12-28).** D-3 changed the gain ceiling from "no cap" to 6 h, but F1's formula, variable table and example table were still `MAX_ABSENCE_SEC` — **R5's prose was fixed, the executable part was not**. The same defect was more direct in AC 8/9: following R5, those two would return 21,600 rather than 604,800, i.e. the tests would necessarily fail.

> **`lastSeen'` using `max` rather than a direct assignment is a fix Python caught.** The first draft wrote `lastSeen = now`: after a 100,000-second rollback, 61 more seconds later, `absent = (now' − the rolled-back now) = 61 > 60` → **pretending there was a one-minute absence**. With the high-water mark, `absent` stays 0 throughout the rollback — **setting the system clock back gains the player nothing**. This is in the same direction as Pillar 6: no exploiting the clock.

> **`ABSENCE_THRESHOLD_SEC = 60` answers two questions at once** (whether to switch session, whether to run offline). **They must be the same number** — otherwise you get "switched session but did not run offline" (items dismantled as `carriedOver`, time not advanced), or "a day of offline ran but every item counts as this session" (19's 1.0 channel given away). This is the only coupling point between R4 and R13.

### F2 — Save size and write cost

The save-size formula is defined as:

```
saveChars = encode(slices, meta).bytes.length      # UTF-16 code units
budgetMs  = 2                                       # p99, bag full
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `saveChars` | int | **282 – 4,421** | system 1's F2, measured |
| `QUOTA_CHARS` | int | 5,242,880 | system 1's F2 (5 MiB code units) |
| `budgetMs` | int | 2 | system 1's §Dependencies |

**Output Range:** `saveChars ≈ 0.084%` of quota (bag full); write ≤ 2 ms p99.

**Example:** `bagSize = 60` → `4,421` code units → **0.084%** of quota (system 1's F2 measured value, not an estimate).

**Invariants:** `saveChars < 1% × QUOTA_CHARS` holds whenever `bagSize ≤ 60`; **this system does not recompute this formula, it references system 1's F2**.

> **This system's quota risk does not come from size, it comes from same-origin competition.** 0.084% means a single save is almost impossible to push over quota. But `localStorage` is **shared per origin** — another tab or another app on the same domain (very common on a dev server) can fill the 5 MiB. **So `quota-exceeded` can happen**, just not because of this game's own data. That is why R6 must genuinely catch rather than assume "it will never fill".

## Edge Cases

**E1 — Storage disabled (private mode / cross-origin iframe / site data disabled by the user).**

`getItem` itself may throw `SecurityError`, not only `setItem`.

**Handling**: **catch `getItem`'s exception**, treat it as `fresh` (do not block boot), and return `storage-unavailable` on `setItem`. **The player can still play, but every decision shows "cannot save" once.**

**Do not block boot** — a game that refuses to run because of browser settings is worse than one that plays but cannot save.

**E2 — Quota full (`QuotaExceededError`).**

Returns `{ ok:false, reason:'quota-exceeded', raw }`, and **the UI shows "out of storage, please export your save" + an export button** (R8).

**No automatic cleanup**: do not delete old saves, do not delete other keys, do not try to compress. **This system does not know which keys are its own**, and deleting the wrong thing is worse than failing to save.

**E3 — First launch and save eviction are indistinguishable.**

`getItem` returns `null` → `fresh` → `currentSessionId = 1`, **with no prompt at all** (R9).

**This is the one place this system "cannot be better".** If ITP deleted the save, the player sees a return to floor 1 — **exactly like the first time**.

**E4 — System clock rollback.**

`absent = max(0, …)` clamps to 0; `lastSeenAt = max(old, now)` does not retreat (F1).

**Result**: setting the time back **gains no absence** and **does not** advance `currentSessionId`. Setting it forward produces a large absence — **but it is clamped to `IDLE_GAIN_CAP_SEC = 6 h` before being handed to 18 (R5, D-3)**, so however far forward the clock is moved, the player gets the same 6 hours of progress as a normal 6-hour absence, **bit for bit**. Before D-3 this direction still had the temptation of "one full clear" (168 h was enough to walk all 15 floors); now it does not — **6 h only reaches floor 10, not `floor-cap`** (18's anchor table). **No room to exploit.**

**E5 — The page closes while a save is being written.**

`localStorage.setItem` **is atomic** (either it writes or it does not), so there is no "half a JSON". **It is either the previous save or the new one.**

**The cost**: the last decision is lost. R14 explicitly does not do delayed batch writes — that trades "possibly losing a large chunk" for "writing fewer times", the wrong direction.

**E6 — Two tabs playing at once.**

The later write wins (`localStorage` has no transactions). **This system does not lock** — a lock needs a storage primitive this system does not own, and "two tabs" is not the MVP's target scenario.

**But it does interleave `currentSessionId`**: tab A advances to 2, tab B still thinks it is 1, and B's save overwrites A's advance. **Handling**: accept. **Recorded as OQ2.**

**E7 — The `session` slice is missing (old v1 save or envelope `make`).**

Envelope C-3 stage 6 fills it with `make()`. This system's `make` must return:

```ts
{ currentSessionId: 1, lastSeenAt: 0, absenceSettled: true, autoOpenChests: true }
```

**`lastSeenAt: 0` is the key** — in F1 `lastSeen == 0` means "never saved", so `absent = 0` and **no absence is conjured out of nothing**. If it were wrongly written as `make → lastSeenAt = now`, a new save would get `absent = 0` on first boot, which is fine; but if `make` is used for **absence-slice filling** (other slices present, only session missing), `lastSeenAt = now` would silently erase a real absence. **0 is the only safe default.**

**E8 — `session.currentSessionId = 0` (corrupt save).**

`load`'s `parse` will reject it (`slice-malformed`) — because this system's `parse` requires `≥ 1` (R10).

**Why not correct it to 1**: 0 is the reserved value for "no session" (R4); treating it as 1 would make an old save's items be misjudged as `thisSession` (19's 1.0 channel). **Rejecting is right.**

**E9 — `absenceSettled` is false but `chests.queue` is empty.**

21's E1: skip screen 2, go straight to the world layer, **and set `absenceSettled` true**.

**This system's duty**: allow that set to happen (R11 only says "after screen 2 completes"; screen 2 being skipped counts as completing).

**E10 — The player exports a save and pastes it back.**

**Import is its own path** (`import(bytes)` → `load(bytes)`), going through the same `load` and migration chain.

**After a successful import it must `save()` immediately** — otherwise the player thinks they imported, and the next boot still shows the old save.

**A failed import must not overwrite the existing save** (system 1's C-4: a failure writes nothing).

**E11 — `encode` returns `ok:false` (`unserializable` / `invalid-meta` / `unregistered-slice-key`).**

This is a **code defect**, not a player problem (system 1's C-5: `BigInt`, circular references, unregistered slice keys).

**Handling**: return `{ ok:false, reason: enc.reason }`, **do not show it to the player** (it is an internal error), but log an error to the console. **Do not fall back to "save the last successful bytes"** — that would make the player think a new decision was saved.

**E12 — `now` exceeds `Number.MAX_SAFE_INTEGER`.**

Impossible (2⁵³ seconds ≈ 285 million years). **Not checked**, but `parse` rejects non-integers (the envelope's `{string→int}` already covers it).

**E13 — The player closes the page mid-screen-2.**

`absenceSettled` stays false (R11 only sets it after screen 2 completes) → the next boot shows the panel again, continuing from the remaining chests (21's E9).

**The cost is "seeing the same panel twice", the benefit is "not losing unopened chests"** — the latter is Pillar 1, the former is only repetition.

**E14 — The `ABSENCE_THRESHOLD_SEC` boundary is exactly 60 seconds.**

`absent = 60` → **not a new session** (`>` not `≥`), and **offline does not run**.

**Why use `>`**: 60 seconds is the ceiling for "refresh and take a sip of water"; counting it as an absence would make every refresh produce a 60-second `AbsenceOutcome` (the panel saying "you were away 1 minute, walked 0 floors"). **Coming back within 60 seconds should do nothing at all.**

> **This also decides whether 18's `elapsedSeconds = 0` not calling `resetAbsence` gets triggered**: when `absent ≤ 60` this system does not call `simulate` at all, so 18's E1 is not executed on this path. **The two defences hold independently and back each other up.**

## Dependencies

### Upstream (2, all designed)

| System | Hard/soft | What this system reads/calls | Status |
|---|---|---|---|
| **1** state-envelope-and-migrations | **hard** | `encode(slices, meta)` / `load(bytes)` / the slice registry | ✅ 66 tests implemented |
| **2** counter-rng | **hard** | the `rng` slice (through the envelope; this system does not know its fields) | ✅ |

### Downstream (4)

| System | Dependency nature | What it reads from this system | Status |
|---|---|---|---|
| **19** bag-cap | **hard** | `currentSessionId` (its X2) | ✅ designed, **waiting for it** |
| **18** offline-simulation | **hard** | `lastSeenAt`, the clamped `elapsedFor18` | ✅ designed, its E13 names clamping as this system's |
| **21** return-summary-panel | **hard** | `absenceSettled` (its X2), `autoOpenChests` (its X7) | ✅ designed, **waiting for it** |
| **32** fastify-backend | **soft** | the same envelope contract | ❌ Beta |

### Obligations this system requires upstream to fulfil

| Upstream | Obligation | If unmet |
|---|---|---|
| **1** | `encode` pure, reads no clock | `savedAt` cannot be stamped before the call (R2) |
| **1** | every `ok:false` carries `raw` | the export path has no data (R8) |
| **1** | `createRegistry` failure catchable | a blank screen at boot (its §Dependencies requires "render a visible diagnostic") |
| **1** | `CURRENT` monotone non-decreasing | a rollback locks out every player (its C-4) |
| **2** | `cursor` is a plain integer | it cannot enter the envelope |

### What this system promises downstream

| Downstream | Promise |
|---|---|
| **19** | `currentSessionId ∈ [1, 2³¹−1]`, monotone non-decreasing, **advanced only when `absent > 60`** |
| **18** | `elapsedFor18 ∈ [0, 21600]` (`IDLE_GAIN_CAP_SEC`), integer seconds, already clamped |
| **21** | `absenceSettled` becomes true only after screen 2 completes; `autoOpenChests` defaults to true |
| **all** | every failure path hands over a `raw` string |

### This system does not depend on 18 — a hard constraint

Index C-3, verbatim: "**20 save-persistence is ← 1, 2 — not ← 18.**" The reason: making persistence depend on the hardest system in the project would both block the export/import button (the cheap insurance the concept promoted into the MVP) and hide the boot order inside one system.

**So R13's boot order is a contract, not a function.** This system **does not provide** a `bootstrap()`; `src/main.ts` calls 1 / 18 / 21 in R13's order.

> **This is a constraint easily broken by "just implementing it while you're here".** A `bootstrap()` is only 20 lines and looks entirely reasonable — but it would make 20's tests depend on 18, and 18 depends on 12 systems. **The test radius would go from 2 systems to 14.**

## Tuning Knobs

**This system has only four knobs, and none is a balance number.** `IDLE_GAIN_CAP_SEC` is the only genuine **economic** knob (D-3, 2026-12-25, 6 h defines gain); the other three are engineering thresholds.

| Knob | Value | Safe range | Raising | Lowering |
|---|---|---|---|---|
| `ABSENCE_THRESHOLD_SEC` | **60** | 30 – 300 | at 300 a "quick refresh" becomes a new session and runs offline, producing a flood of meaningless panels | at 30 a reload on a slow network is judged an absence |
| `IDLE_GAIN_CAP_SEC` | **21600** (6 h) | 3600 – 43200 | the longer you are away the more you get, so "idling more" becomes a gain function again (Pillar 6 fails) | one absence cannot push past a floor, so "coming back is standing still" |
| `MAX_ABSENCE_SEC` | **604800** (168 h) | 86400 – 604800 | the clock-jump guard widens, no mechanical effect | **no effect on gain** (`IDLE_GAIN_CAP_SEC` is the ceiling); do not lower it below `IDLE_GAIN_CAP_SEC` |
| `STORAGE_KEY` | `'parrotknight.save.v1'` | fixed | — | — |

**`ABSENCE_THRESHOLD_SEC` is the only one that affects experience**: it **shares the same number** as 18's offline test (F1's warning), so changing it requires changing 18's R13 condition too — **it is not one system's knob, it is one constant shared by two systems**.

**Values that are not knobs**:

| Value | Value | Why not a knob |
|---|---|---|
| `QUOTA_CHARS` | 5,242,880 | platform constant (system 1's F2) |
| `budgetMs` | 2 | system 1's engineering threshold |
| the write-timing table | R3's 8 rows | a definition, not a parameter |
| `currentSessionId` increment | +1 | R4, a definition |

## Visual/Audio Requirements

**This system has no visual or audio of its own.** It produces a message and a button **only on failure**.

| Scenario | Presentation | Owner |
|---|---|---|
| `quota-exceeded` | "out of storage, please export your save" + export button | this system sets the wording, 25 builds the UI |
| `storage-unavailable` | "this browser does not allow saving, please export your save" + export button | as above |
| `salvaged` | "some data could not be read back: <lost>" + export button | as above |
| `ok:false` | failure reason + export + retry | as above |
| `fresh` | **no prompt** | — |

**Colours and font sizes**: handed to art bible §4.5 (judgement red `#FF6B5E` for failure prompts, bone-white body). **This system adds no colours.**

**Sound**: **none.** A save failure is quiet — a sound effect would make it feel like an event, when it is a state that needs fixing.

## Game Feel

**This system's Game Feel is "not being noticed", in three specifics:**

1. **Completely silent on success.** No "saved" text, no flashing icon, no sound effect. **Every game that shows "saved" is teaching its players to doubt that it saved.**
2. **Specific on failure.** "out of storage" and "this browser does not allow saving" have **different fixes** (one is delete something, the other is switch browsers / turn off private mode) — so they cannot share one "save failed" line.
3. **Never block the game.** Except when `load` returns `ok:false` (the save cannot be read), **no path refuses to start**. If it cannot save, it cannot save; the player can still play.

**Why 3 is a hard rule**: a game that blank-screens because of browser settings makes the player think **the game is broken**, not **the browser is restricted**. And this system's Pillar 1 promise is "never die, only retreat" — **a game that refuses to start cannot even "retreat"**.

## UI Requirements

**This system does not own an interface, but it owns the semantics of four sentences and one button.** The actual rendering belongs to 25.

| Element | Rule |
|---|---|
| prompt copy | branches on `reason`, **one sentence per category**, not shared |
| export button | **appears on every failure path**, and **before the prompt text** (R8's order) |
| retry button | appears only on `ok:false` (giving "retry" for `quota-exceeded` would mislead — deleting something is the player's job) |
| auto-dismiss | **forbidden**. A failure prompt must be dismissed by the player |
| "saved"-style prompts | **forbidden** |

**The concrete form of export/import** (download a file vs copy text vs a textarea): **belongs to 25**. This system hands over only `raw`.

> **Missing prerequisite (recorded honestly)**: neither `design/ux/` nor `design/accessibility-requirements.md` exists, and neither does `docs/engine-reference/web/modules/` — **this system's interface portion has not been checked against a UX spec or the pinned engine**. Same limitation as 21's AC38, see OQ4.

## Cross-References

**X1 — system 1's "bidirectional-consistency to-do" requires this system to back-fill the reverse reference.** (Its §Dependencies, verbatim: "`20` and `32` have no GDD yet, so 'depended on by 1' cannot be recorded on their side. **These two must gain the back-reference when their GDDs are written**".)

**✅ This GDD already records "1 ← depended on by 20" explicitly in §Dependencies' first upstream row.** But `state-envelope-and-migrations.md`'s downstream table **still says "20 undesigned"** — **needs back-filling**, otherwise `/review-all-gdds` reports a one-way dependency.

**X2 — the `session` slice goes from 1 field to 4, and the version to 2.**

System 1's C-2 table says `session | lastSeenAt | 20`. This system adds three fields:

| Field | Reason added | Consumer |
|---|---|---|
| `currentSessionId` | 19's `provenance` (its X2) | 19 |
| `absenceSettled` | 21's duplicate chest-opening (its X2) | 21 |
| `autoOpenChests` | 21's E11 (its X7) | 21 |

**System 1's C-2 table needs back-filling**, and the migration chain confirmed: `session` v1 → v2's `migrate` is in this system's R10.

**X3 — index C-3's "20 ← 1, 2 — not ← 18" lands in this system.**

`bootstrap()` is not in this system (R13 is a contract, not a function). **✅ consistent, no back-fill needed.**

**X4 — 19's X2 is closed by this system.**

19 says "if `currentSessionId` is unavailable, degrade to all `carriedOver` until it lands". **This system's R4 provides it**, so 19 can remove the degradation path. **But 19's GDD still shows the degradation** — **needs back-filling**: 19's F4 boundary table's "`currentSessionId` unavailable" row should say "now provided by 20; this degradation path is retained as a defence".

**X5 — 21's X2 and X7 are closed by this system.**

`absenceSettled` (X2) and `autoOpenChests` (X7) are both in the `session` slice. **21's Cross-References needs back-filling.**

**X6 — 18's E13 requires clamping; this system's R5 implements it.** ✅

**X7 — concept line 612's export/import button: this system provides `raw` but not the interface.**

The concept promoted it into the MVP ("Safari's ITP deletes `localStorage` after about 7 days"). **The byte side is guaranteed by this system** (any failure carries `raw`); **the interface side belongs to 25**. **The MVP stage needs a temporary HTML implementation**, otherwise this MVP promise has nowhere to land in Stage A — **recorded as OQ3.**

**X8 — concept line 690's checklist item "persist `lastSeenAt` + call the offline function at boot" is this system's acceptance basis.**

The first half is this system (`session.lastSeenAt`), the second half is R13's contract (`src/main.ts`). **✅ covered.**

## Acceptance Criteria

**39 items, in 7 groups.**〔Unit〕needs a fake `localStorage` injected (system 1's F2 already states "tests may inject a small value");〔Integration〕needs the real system 1;〔Manual〕needs human confirmation.

### Group A — Session identifier (R4 / F1)

1. **GIVEN** no save, **WHEN** first boot, **THEN** `currentSessionId = 1`, `lastSeenAt = now`.〔Unit〕
2. **GIVEN** `lastSeenAt = T`, `currentSessionId = 5`, **WHEN** booting 30 seconds later, **THEN** the id is still 5, **offline does not run**.〔Unit〕
3. **GIVEN** the same, **WHEN** booting 61 seconds later, **THEN** id = 6 and `elapsedFor18 = 61`.〔Unit〕
4. **GIVEN** exactly 60 seconds, **WHEN** booting, **THEN** **the id does not change and offline does not run** (`>` not `≥`, E14).〔Unit〕
5. **GIVEN** the system clock rolled back 100,000 seconds, **WHEN** booting, **THEN** `absent = 0`, the id is unchanged, `lastSeenAt` **does not retreat**.〔Unit〕(E4)
6. **GIVEN** 61 more real seconds after the rollback, **WHEN** booting, **THEN** `absent` is still 0 (the high-water mark has not been passed).〔Unit〕(F1's warning)
7. **GIVEN** any boot sequence, **WHEN** checking `currentSessionId`, **THEN** it is monotone non-decreasing, and **one boot adds at most +1**.〔Unit〕

### Group B — Clamping (R5)

8. **GIVEN** an absence of 100,000 seconds, **WHEN** computing `elapsedFor18`, **THEN** = **21,600** (`IDLE_GAIN_CAP_SEC`, D-3).〔Unit〕
9. **GIVEN** an absence of 7 days (604,800), **WHEN** computing, **THEN** = **21,600** (truncated to 6 h, D-3).〔Unit〕
9b. **GIVEN** an absence of 20,000 seconds (< 6 h), **WHEN** computing, **THEN** = 20,000 (**not truncated**).〔Unit〕
10. **GIVEN** any `absent`, **WHEN** computing, **THEN** `elapsedFor18 ≤ 21600` and `elapsedFor18 ≤ absent`.〔Unit〕

### Group C — Writing (R2 / R3 / R6 / R14)

11. **GIVEN** one `save(slices, T)`, **WHEN** checking `meta.savedAt`, **THEN** it equals `T` (integer seconds).〔Unit〕
12. **GIVEN** `savedAt = -1` or `1.5`, **WHEN** `save`, **THEN** it returns `{ok:false, reason:'invalid-savedAt'}`.〔Unit〕
13. **GIVEN** a `setItem` injected to always throw `QuotaExceededError`, **WHEN** `save`, **THEN** it returns `{ok:false, reason:'quota-exceeded', raw}`, and **`raw` is non-empty**.〔Unit〕(E2)
14. **GIVEN** `setItem` throws `SecurityError`, **WHEN** `save`, **THEN** it returns `reason:'storage-unavailable'`, **not** `quota-exceeded`.〔Unit〕(R6)
15. **GIVEN** `encode` returns `ok:false`, **WHEN** `save`, **THEN** `setItem` is called **zero times**, and it returns `encode`'s reason.〔Unit〕(E11)
16. **GIVEN** the player does one "dismantle 5 items", **WHEN** checking the write count, **THEN** **exactly 1** `setItem`.〔Integration〕(R3)
17. **GIVEN** a combat tick runs 60 seconds, **WHEN** checking `setItem`, **THEN** **zero calls**.〔Integration〕(R3)
18. **GIVEN** `save` returns `ok:true`, **WHEN** reading storage immediately, **THEN** the bytes are already there (no delayed batch write).〔Unit〕(R14)

### Group D — Loading (R7 / R8 / E1 / E10)

19. **GIVEN** `load` → `loaded`, **WHEN** rendering, **THEN** **no prompt**.〔Unit〕
20. **GIVEN** `load` → `fresh`, **WHEN** rendering, **THEN** **no prompt** (first launch and eviction not distinguished).〔Unit〕(R9 / E3)
21. **GIVEN** `load` → `salvaged`, **WHEN** rendering, **THEN** it shows the `lost` **slice names** (not "save corrupt") + the export button.〔Unit〕(R7)
22. **GIVEN** `load` → `ok:false`, **WHEN** rendering, **THEN** it shows the reason + export + retry, **and does not enter the game**.〔Unit〕
23. **GIVEN** any failure path, **WHEN** rendering, **THEN** the export button appears **before** the prompt text (DOM order).〔UI〕(R8)
24. **GIVEN** `getItem` throws, **WHEN** booting, **THEN** it is treated as `fresh` and **the game still starts**.〔Unit〕(E1)
25. **GIVEN** a legal save is imported, **WHEN** `import(bytes)` succeeds, **THEN** it `save()`s immediately, and the next boot reads the new save.〔Integration〕(E10)
26. **GIVEN** an illegal save is imported, **WHEN** `import(bytes)` fails, **THEN** **the existing save is not overwritten**.〔Integration〕(E10)

### Group E — The `session` slice (R10 / R11 / E7 / E8)

27. **GIVEN** an old save `session: {lastSeenAt: T}`, **WHEN** loading, **THEN** it migrates to `{currentSessionId:1, lastSeenAt:T, absenceSettled:true, autoOpenChests:true}`.〔Unit〕
28. **GIVEN** an old save whose migrated `chests.queue` is non-empty, **WHEN** booting, **THEN** **chests are not opened twice** (`absenceSettled` is already true).〔Integration〕(R10)
29. **GIVEN** the `session` slice is missing, **WHEN** `make()`, **THEN** `lastSeenAt = 0` (**not `now`**).〔Unit〕(E7)
30. **GIVEN** `make()`'s `lastSeenAt = 0`, **WHEN** computing `absent`, **THEN** = 0, **no absence conjured**.〔Unit〕
31. **GIVEN** `session.currentSessionId = 0`, **WHEN** `parse`, **THEN** it rejects as `slice-malformed`.〔Unit〕(E8)
32. **GIVEN** 21 completes screen 2, **WHEN** checking `absenceSettled`, **THEN** it is true and **already persisted**.〔Integration〕(R11)
33. **GIVEN** the page is closed mid-screen-2, **WHEN** the next boot, **THEN** `absenceSettled` is still false and the panel redisplays.〔Integration〕(E13)

### Group F — No overreach (R1 / R13)

34. **GIVEN** this system's source, **WHEN** searching for `JSON.stringify` / `JSON.parse`, **THEN** **zero occurrences** (all go through system 1).〔Unit〕(R1)
35. **GIVEN** this system's source, **WHEN** searching for `bootstrap` / `main`, **THEN** there is no boot-composition function.〔Unit〕(R13)
36. **GIVEN** this system's source, **WHEN** checking imports, **THEN** it **does not import** system 18 / 21.〔Unit〕(index C-3)
37. **GIVEN** this system's source, **WHEN** searching for `Date.now`, **THEN** it appears only where `save`/boot **construct their arguments**, not in pure logic.〔Unit〕(R2)

### Group G — Acceptance limits (recorded honestly)

38. **GIVEN** this system's UI portion, **WHEN** checking layout, focus order and screen-reader semantics, **THEN** it has been reviewed by `/ux-design` and recorded. **Not reviewed → NOT ASSESSED**.〔Manual〕(OQ4)

## Open Questions

**OQ1 — `ABSENCE_THRESHOLD_SEC = 60` is shared with 18's offline test, but is a constant of two systems.**

R4's session switch and R13's offline run **must be the same number** (F1's warning). It currently lives in **this system**, and 18's R13 condition references it.

**Risk**: if 18's implementation hard-codes `elapsedSeconds > 0`, the two numbers diverge. **18's R13 needs to be written as "enter simulate only if the caller's `absent > ABSENCE_THRESHOLD_SEC`"**, rather than deciding for itself.

**To-do**: add a sentence in 18's GDD pointing at this system's constant. **Recorded as X9.**

**OQ2 — Two tabs interleave `currentSessionId` (E6).**

Tab A advances to 2, tab B still thinks 1, and B's save overwrites A. **Currently accepted**, because "two tabs" is not the MVP's target scenario.

**But if concept line 612's export/import becomes a common manual backup method**, multi-tab operation becomes common (one tab playing, one tab importing). **Re-evaluate then** — a possible solution is a `storage` event listener (but that adds hidden cross-tab state).

**OQ3 — The MVP stage has no interface landing point for export/import (X7).**

The concept promoted it into the MVP ("Safari's ITP deletes `localStorage` after about 7 days"), but System 25 (Vue panels) is in Stage B. **Stage A needs a temporary HTML implementation**, otherwise this MVP promise cannot be accepted in Stage A.

**Recommendation**: attach a minimal HTML to this system (one textarea + two buttons), used in Stage A and replaced by 25 in Stage B. **Pending ruling.**

**OQ4 — This system's UI portion has not been checked against a UX spec (AC38 is still NOT ASSESSED).**

`design/ux/return-summary.md` was written on 2026-12-11, but it **does not cover this system** — 20's four failure prompts belong to another interface (the boot-failure screen). `design/accessibility-requirements.md` still does not exist.

**Still need `/ux-design boot-failure` (or fold it into the pattern library).** This system's UI is much smaller than 21's (four sentences + two buttons), but the screen-reader semantics of "a failure prompt" are not optional.

**OQ5 — `currentSessionId`'s upper bound is 2³¹−1, but `lastSeenAt` is 2⁵³.**

The two have different precision. `currentSessionId` adds +1 per session; 2³¹ sessions at one per day is still about 5.88 million years, **not a problem**. But if someone later changes it to "+1 per boot", an active player over ten years is about 36,500 — **still not a problem**.

**Recorded in case it is mistaken for a defect**: this is not an inconsistency, it is the natural result of "sessions being far fewer than seconds".

**OQ6 — E5 (closing mid-write) relies on `localStorage.setItem`'s atomicity.**

The spec says so, but it **has not been measured in the three target browsers**. If a browser implements it non-atomically, half a JSON appears, and `load` gives `malformed-envelope` — that goes down the failure path (with export), not silent corruption.

**Low risk, but confirm once at the vertical slice.** Recorded as to-test.

## Change Log

**2026-12-10 created.** Written section by section by `/design-system save-persistence` (the user started with "execute per your recommendation").

**Five user rulings in Phase 2**: the session identifier is defined by the **absence boundary** (not per boot, not per day); storage medium **localStorage**; absence threshold **60 seconds**; save timing **only at decision points**; boot order **contract only** (20 does not own `bootstrap()`).

**Recomputed literals** (Python, 2026-12-10): `absent`'s values in the six cases fresh / 30 s / 61 s / rollback 100,000 s / 7 d / 10⁹ s; `elapsedFor18 ≤ 21,600` after clamping (D-3, recomputed 2026-12-28).

**Design error found and fixed**: the first draft's `lastSeenAt = now` would produce a fabricated 61-second absence after a clock rollback. Changed to the `max(old, now)` high-water mark (F1's warning, E4, AC5).

**2026-12-28 — D-3's 6 h ceiling put into the executable parts.** R5's prose already said 6 h (`IDLE_GAIN_CAP_SEC = 21600`), but F1's formula, variable table, example table, two downstream promises and AC 8/9/10 were still the old `MAX_ABSENCE_SEC = 604800` — **any implementation following R5 would fail AC 8/9**. Fixed: F1 uses `IDLE_GAIN_CAP_SEC` for gain and demotes `MAX_ABSENCE_SEC` to a clock guard; the example table's +7d/+10⁹s rows become 21,600; added AC 9b (20,000 s not truncated); Tuning Knobs gains `IDLE_GAIN_CAP_SEC` and notes `MAX_ABSENCE_SEC` does not affect gain. Also back-filled system 18's `elapsedSeconds` range (604800 → 21600), the receiving end of the same contract. AC count 38 → 39.

**Debts to other systems closed**: 19's X2 (`currentSessionId`), 21's X2 (`absenceSettled`), 21's X7 (`autoOpenChests`), 18's E13 (clamping).
**Still owed**: system 1's downstream table needs back-filling (X1); 19's and 21's GDDs need to note "already provided by 20" (X4 / X5); 18's R13 needs to reference this system's constant (X9).
