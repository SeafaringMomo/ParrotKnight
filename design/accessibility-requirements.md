# Accessibility Requirements

> **Status**: Committed
> **Author**: user + ux-designer
> **Last Updated**: 2026-12-16
> **Accessibility Tier Target**: Standard
> **Platform(s)**: Web — desktop and phone browsers (no console, no native mobile app)
> **External Standards Targeted**:
> - WCAG 2.1 Level AA (web is the platform; WCAG is directly applicable, not an analogue)
> - AbleGamers CVAA Guidelines — video-only guidance consulted; no voice chat or messaging in MVP, so CVAA's communication scope does not apply
> - Xbox Accessibility Guidelines (XAG) — **N/A** (no console build)
> - PlayStation Accessibility (Sony Guidelines) — **N/A** (no console build)
> - Apple / Google Accessibility Guidelines — **N/A at this stage** (browser delivery; native shell not planned)
> **Accessibility Consultant**: None engaged
> **Linked Documents**: `design/gdd/systems-index.md`, `design/art/art-bible.md`, `design/ux/return-summary.md`, `design/ux/interaction-patterns.md` (does not exist yet)
> **Template**: Accessibility Requirements

> **This document's job.** Per-screen accessibility annotations live in UX specs.
> This one holds the project-wide commitment: which tier, what that tier requires
> of *this* game, which systems carry which barriers, how each is tested, and
> what is deliberately not done. Three gates check it by this exact path
> (`/gate-check` pre-production, production, polish).
>
> **Why it exists now**, in the project's own history: system 21
> (`return-summary-panel`) records this as blocking standard **B2**, system 20
> (`save-persistence`) as its AC38, and the UX spec
> `design/ux/return-summary.md` as its AC-24. All three said *NOT ASSESSED*
> because there was no committed tier to compare against. This file is that tier.

---

## Accessibility Tier Definition

### Tier Definitions

模板的四级定义保持原样，作为本项目判断「哪些项属于哪一级」的参照：

| Tier | Core Commitment | Typical Effort |
|------|----------------|----------------|
| **Basic** | Critical player-facing text is readable at standard resolution. No feature requires color discrimination alone. Volume controls exist for music, SFX, and voice independently. The game is completable without photosensitivity risk. | Low — primarily design constraints |
| **Standard** | All of Basic, plus: full input remapping on all platforms, subtitle support with speaker identification, adjustable text size, at least one colorblind mode, and no timed input that cannot be extended or toggled. | Medium — requires dedicated implementation work |
| **Comprehensive** | All of Standard, plus: screen reader support for menus, mono audio option, difficulty assist modes, HUD element repositioning, reduced motion mode, and visual indicators for all gameplay-critical audio. | High — requires platform API integration and significant UI architecture |
| **Exemplary** | All of Comprehensive, plus: full subtitle customization (font, size, color, background, position), high contrast mode, cognitive load assist tools, tactile/haptic alternatives for all audio-only cues, and external third-party accessibility audit. | Very High — requires dedicated accessibility budget and specialist consultation |

> **The tier baseline is written for console and native games.** Two of its
> Standard items have no object in this project — full input remapping (no
> gamepad, and the game runs itself) and subtitles with speaker identification
> (no voiced content). Those are recorded as **N/A with a reason** in their own
> sections, not silently dropped: a gate that cannot see *why* an item is absent
> cannot tell it apart from an item nobody thought about.

### This Project's Commitment

**Target Tier**: **Standard**

**Rationale:**

1. **The web platform makes WCAG directly applicable, not an analogue.** Every
   panel is a DOM overlay (art bible §7.1), so WCAG 2.1 AA's 4.5:1 contrast,
   200% zoom, keyboard reachability and a perceivable focus indicator are all
   natively verifiable browser requirements — not a discounted console port.
   Committing below AA here is *more* expensive: it requires an exception for
   each individual item.
2. **This game's motor barrier is near zero and its visual and cognitive barrier
   is heavy.** The run walks itself (Pillar 2), there are no QTEs, no mashing
   and no hold inputs; the player only reads the return summary, opens chests,
   and assembles a build on desktop. The real difficulty is **reading** — the
   diagnosis screen is the core hypothesis's measuring instrument, and it is
   exactly the hardest thing to read in a low-luminance game. Standard's
   investment must sit on visual and cognitive, which matches this project's
   failure mode.
3. **Basic is insufficient because the art bible already exceeds it.** Basic
   only asks that no information be carried by colour alone. §4.6 goes further:
   every failing pair has **three independent non-colour channels** (light-pool
   physics / chamfer counts / icon + grouping / greyscale ordering self-check),
   with nine foreground colours and two panel backgrounds actually measured.
   Demoting to Basic would void work already done.
4. **Exemplary is unreachable and most of Comprehensive has no object here.**
   Exemplary needs a dedicated accessibility engineer and a third-party audit —
   this is a `goal: hobby` project. Comprehensive's subtitle customisation, mono
   audio and haptic alternatives have no object: no voice, no cutscenes, no
   haptic hardware.
5. **The cost of dropping a tier is quantifiable.** Basic would remove the
   no-overflow guarantee at 200% zoom, keyboard operability, and the non-colour
   identifiability of the diagnosis line — and that line is the sole display site
   for concept threshold 3 (≥60% of testers can name the failed axis). Lose it
   and the game cannot measure its own core hypothesis.

**Features explicitly in scope (beyond the Standard baseline):**

| Feature | Which higher tier it belongs to | Why it is elevated |
|---|---|---|
| **`prefers-reduced-motion` motion reduction** | Comprehensive — "reduced motion mode" | The UI already has zero looping motion (art bible §7.1), so cost is near zero. And the project has an unusual answer: screen 2's **order is semantic** and cannot be reduced — what is subtracted is the transition, not the sequence (`design/ux/return-summary.md`, reduced-motion section). |
| **Screen-reader semantics for panels** | Comprehensive — "screen reader support for menus" | The UI is Vue DOM; semantic HTML (`role="dialog"`, `<dl>`, `aria-live`) is nearly free. The only cost of omitting it is that a screen-reader user faces a silent screen. |

**Features explicitly out of scope:**

| Feature | Why it is excluded |
|---|---|
| **Screen-reader description of the world layer (the Phaser canvas)** | The world layer is a continuous field of light and silhouette with no text anchor. Spatial audio description for a game that walks itself is beyond a hobby project's scope. **The risk is carried in Known Intentional Limitations.** |
| **Haptic alternatives for all audio cues** | The target platform has no haptic hardware (browser, no gamepad). |
| **In-game UI scaling slider** | 200% zoom is met by browser zoom (the original WCAG 1.4.4 requirement). A second, in-game scaling layer buys less than the combinatorial layout risk it adds. |
| **Subtitles / voice** | MVP has no voiced content (concept `Audio Needs: Minimal`; system 30 is Vertical Slice and undesigned). |
| **Console accessibility APIs (XAG / AccessibilityNode)** | There is no console build. |

---

## Visual Accessibility

### Size baseline — CSS px, not living-room distance

The template's "24 px minimum at 1080p" is written for a game viewed from a
sofa at ~3 m. This project is a browser game read at desktop and phone
distance, so the baseline is **CSS px**, matching art bible §7.1. WCAG 1.4.4
still applies unchanged: text must reach 200% without loss of content or
function.

| Feature | Target Tier | Scope | Status | Implementation Notes |
|---|---|---|---|---|
| Minimum text size — body | Standard | All panels | ✅ Specified | **16 px CSS floor**. art bible §7.1. Aligns with WCAG 1.4.4 |
| Minimum text size — non-critical labels | Standard | All panels | ✅ Specified | **14 px floor** (units, footnotes, ledger labels). art bible §7.1 |
| 12 px prohibition | Basic | All UI | ✅ Specified | **12 px may never carry operable content**. art bible §7.1, verbatim |
| Text contrast — UI text | Standard | All UI text | ✅ Measured | Bone white `#EDE6D6` **14.29:1**; secondary `#A9A291` **6.99:1**; fail red `#FF6B5E` **6.36:1**; pass green **9.75:1**; pending yellow **10.36:1**; amber **8.86:1**. All ≥ AA 4.5:1. Values from art bible §4.5, **recomputed 2026-12-14 and matching** |
| Muted-colour constraint | Basic | All UI | ⚠️ Conditional | Muted grey `#79736A` is **3.78:1** on slate, **3.39:1** on the raised surface — **only ≥24 px or non-critical**, and **never on an operable value**. art bible §4.5, verbatim. This is how the row satisfies Basic without failing AA: the colour is not allowed on text that must be read |
| Focus indicator | Standard | Every interactive element | ❌ **Defect found** | See "Focus-ring defect" below. Bone-white ring on slate is 14.29:1 ✓; **on the amber button it is 1.61:1 ✗** (WCAG 1.4.11 requires 3:1) |
| Text resize to 200% | Standard | All screens | ❌ Not verified | Browser zoom (WCAG 1.4.4). 380 px wide at 200% leaves **190 CSS px**; line-wrapping pressure is high and needs a real measurement. **Same open item as system 21's blocked standard B4** |
| Colourblind distinguishability | Standard | Floor drops, panel rarity, diagnosis line | ✅ Specified at design level | **No toggleable colourblind mode**; met instead by "every colour pair has a non-colour backup". See the audit table below |
| Colour never carries item text | Basic | Items and rarity | ✅ Specified | Rarity colour is border/glow only. The reason is colourblind distinguishability, **not** contrast (concept lines 292–294) |
| Screen flash / strobe | Basic | World layer + UI | ✅ Specified | The only loop is the legendary drop's 0.5 Hz breathing, **slower than WCAG's three-flashes-per-second threshold**. UI layer has zero loops (§7.1). No full-screen white flash |
| Brightness / gamma | Basic | Global | ❌ Not provided | No in-game slider; adjustable at browser/display level. Recorded in Known Intentional Limitations |
| High contrast mode | Comprehensive | — | **Out of scope** | Not required at Standard. See Known Intentional Limitations |
| Reduced motion | ✅ Above Standard | All panels | ✅ Specified | `prefers-reduced-motion`. **This project's unusual answer: screen 2's order is semantic and cannot be reduced — subtract the transition, not the sequence** (`design/ux/return-summary.md`, reduced-motion section) |

### Focus-ring defect (2026-12-14)

| Location | Current spec | Measured | Verdict |
|---|---|---|---|
| Button on a slate panel | 2 px bone white `#EDE6D6` | 14.29:1 | ✅ |
| **Focus ring on the amber primary button** | 2 px bone white `#EDE6D6` | **1.61:1** | ❌ **below WCAG 1.4.11's 3:1** |

**Required fix — the ring takes its colour from the background it sits on:**

| Surface | Ring colour | Contrast |
|---|---|---|
| Slate panel `#141821` | Bone white `#EDE6D6` | 14.29:1 |
| Amber primary button `#FFA23A` | Void `#141821` | 8.86:1 |

A single-colour ring on both surfaces, so no new visual vocabulary and nothing
that conflicts with art bible §7.1's two-colour ceiling on icons. **Owner:
system 21 for the return summary, system 25 for every later panel.** The defect
is filed against `design/ux/return-summary.md` AC-13, which currently states
the ring is bone white at 14.29:1 unconditionally.

> **How this was found.** `return-summary.md` cites 14.29:1 for the focus ring,
> which is the bone-white-on-slate figure. Nobody had put the ring on the
> amber button, where the same colour collapses to 1.61:1. Both numbers are
> correct; the spec generalised one to the other.

### Colour-as-only-indicator audit

**This project has no colour-only information — every row already has a
non-colour backup.** Source: art bible §4.6's pair-by-pair table.

| Location | Colour signal | What it communicates | Non-colour backup | Status |
|---|---|---|---|---|
| Floor drops | Rare blue ↔ Epic purple | Rarity tier | **① Light-pool physics** (radius/column/particles: 12/6/3 vs 15/12/5) **② Panel chamfer count** (single vs double) **③ Luminance** (ordering only) | ✅ |
| Floor drops | Rare blue ↔ Legendary salmon | Rarity tier | Physics 12/6/3 vs 18/18/7 + legendary 0.5 Hz breathing | ✅ |
| Diagnosis line | Fail red `#FF6B5E` ↔ Pass green `#7FD1A0` | Pass / fail | **Mandatory `✕` vs `✓` icons** + grouping (failed axes always inside the "not passed" group) | ✅ |
| Diagnosis line | Fail red ↔ Pending yellow | Failed vs pending | `✕` vs `!`; and different zones (fail red appears only on the diagnosis screen) | ✅ |
| Panel to-do | Pass green ↔ Pending yellow | Holds vs pending | `✓` vs `!`; pass green is a **filled** icon, pending yellow an **outlined** one | ✅ |
| World layer | Blue family ↔ Lantern glow | Drop vs lantern | **Shape + motion**: the lantern sits at the top of the player's silhouette and moves with it; drops are fixed to the ground | ✅ |
| Floor drops | Common grey ↔ any | Lowest tier | Grey has no hue and cannot collapse under any CVD type; 9/0/2 is the smallest physics tier | ✅ |
| Cross-layer | Legendary salmon ↔ Fail red | — | **Structurally impossible**: rarity colour is never a text colour, and fail red never appears on an item card | ✅ |

**Greyscale self-check (art bible §4.6, verbatim):** with the screen turned
greyscale, the four drop tiers still order 50/58/66/72; the four floor tiers
still order by 9/12/15/18 px light pools; the four panel tiers still order by
0/1/2+ chamfers. **The three channels each hold independently.**

> **Why this satisfies Standard's "at least one colourblind mode".** Standard's
> intent is that a colourblind player loses no information to colour. A
> toggleable mode is one means, not the end; this project chose the stronger
> means — **every player, on the same screen, is not reliant on colour**.
> This is recorded as a **formal deviation from the baseline's literal shape**
> in Known Intentional Limitations, with its risk: a player who *wants* to
> change the picture cannot.

---

## Motor Accessibility

This project's motor barrier is close to zero by design: the run walks itself
(Pillar 2), attacks and skills fire automatically, and there are no QTEs, no
mashing, no hold inputs and no manual aiming. Six of Standard's motor items are
**N/A in form but satisfied in intent** — a player needs neither speed nor
complex input to reach all content. **The one real motor requirement is panel
operation**, and that is where this section's open work is.

| Feature | Target Tier | Scope | Status | Implementation Notes |
|---|---|---|---|---|
| Full input remapping | Standard | — | **N/A — no action keys exist** | No gamepad; movement is click-on-floor (a position input, not a binding) and combat is automatic. The only bindable inputs in `src/main.ts` are arrow keys, pause (`P`/`Esc`) and mute (`M`), which are browser-game conventions layered on a one-step `hit` set. **Trigger to revisit: if any player-driven action key is added (a skill hotkey, a build-swap key), this row becomes a real requirement and must be specified before that feature ships.** |
| Panel keyboard reachability | Standard | Every Vue panel | ⚠️ Partly defined | System 21 defines it fully: one button, Tab + Enter/Space, focus trap via `uiCapture`. **System 25's panels (bag, equipment, skill tree) do not exist yet and are listed as pending definition** in the Per-Feature Matrix |
| Focus order | Standard | Every panel | ⚠️ Partly defined | 21: single button, no ambiguity. System 25's comparison columns and lists will need a real definition — **DOM order = visual order**, which system 17's UX Flag already requires |
| Visible focus | Standard | Every interactive element | ❌ Defect, carried to Visual section | Background-derived ring: bone white on slate (14.29:1), void on amber (8.86:1) |
| Input method switching | Standard | Desktop | **N/A — no second device** | No gamepad. Keyboard and mouse are simultaneously available and never need switching; on touch devices both arrive as pointer events |
| One-hand mode | Standard | All interaction | ✅ Satisfied by construction | A panel has one button (21). The equipment panel (25) will be this project's only multi-control screen and needs an audit when it is designed. **Nothing currently requires two hands at once** |
| Hold-to-press alternatives | Standard | All hold inputs | **N/A — no hold inputs** | The game has no "hold X" action. Every key in `src/main.ts` is instantaneous — the `hit` set survives one step |
| Rapid input alternatives | Standard | Any mashing / rapid sequences | **N/A — no rapid input** | No QTEs, no mashing. Screen 2's tap-to-accelerate is **optional**, not a required rhythm |
| Input timing adjustments | Standard | QTEs, timed presses | **N/A — no timed input** | There is no timed press anywhere. The boss check is a resolution, not a player action |
| Aim assist | Standard | Ranged combat / targeting | **N/A — no manual aiming** | Attacks and skills fire automatically (`Input & Platform`: "the hero also walks on its own; attacks and skills fire automatically") |
| Auto-sprint / movement assists | Standard | Movement | ✅ Satisfied by construction | Pillar 2 — the road walks itself; the player may do nothing. Click-to-move is an optional speed-up, not a requirement |
| Platforming / traversal assists | — | — | **N/A — no platforming** | No jumping, no platforms |
| Touch target size | Standard | Phone portrait | ✅ Defined (21) | Minimum **44 × 44 px** (WCAG 2.5.5 AAA / Apple HIG); the phone button is full-width |
| Swipe gestures | Standard | Touch | ✅ No conflict | 21 explicitly uses no swipe (no swipe-to-skip), so nothing competes with system navigation |
| HUD element repositioning | Comprehensive | — | **Out of scope** | Not required at Standard. See Known Intentional Limitations |

### The N/A rows are not a pass claim

Six rows read N/A. That is a statement about **this game's input surface**, not
a claim that a motor-impaired player faces no barrier — the barrier moved to
panel operation, and that is why the two "partly defined" rows above carry the
real work. If a future feature introduces an action key, a hold, a timed press
or a second input device, the corresponding N/A row becomes a requirement and
this document is wrong until it is updated. The `systems-index.md` change
process is what triggers that review (see "When to update" in the header).

---

## Cognitive Accessibility

| Feature | Target Tier | Scope | Status | Implementation Notes |
|---|---|---|---|---|
| Pause anywhere | Basic | All gameplay states | ✅ Implemented | `P` / `Escape` toggles pause and the clock stops while paused (`step()` does not advance). **No state forbids pausing** — there are no cutscenes and no forced dialogue |
| Difficulty options | Standard | All difficulty parameters | **N/A — no difficulty slider** | This game has no difficulty setting. It has a stronger equivalent: failure is diagnosis, not punishment (Pillar 5) — the player changes the *result* by changing the build, not by lowering the enemy. That matches Standard's intent (lower the barrier, not the experience) |
| Tutorial persistence | Standard | All tutorials and help text | ❌ **Not met** | The controls line (`CONTROLS`: `Arrows: move` / `P: pause` / `M: mute`) appears **once on the title screen** and there is no Help reachable from a menu. **This is the project's most concrete cognitive-accessibility gap.** Owner: system 31 (onboarding, Vertical Slice, undesigned) — recorded in Known Intentional Limitations |
| Objective / progress clarity | Standard | Quest and objective systems | ⚠️ Partly met — deliberate deviation | There is no quest system. The equivalent "current objective" is the return summary's **diagnosis line** (which axis to change), and it appears automatically at launch with no key press. **But it lives once and cannot be re-read** (Pillar 6 requires it), so "current objective within 2 button presses at all times" does not hold. See the design-tension note below |
| Visual indicators for audio-only information | Standard | All SFX carrying gameplay information | ⚠️ **N/A at MVP**, must be defined when 30 lands | MVP has exactly one sound — a 440 Hz cue on starting the game — which **carries no gameplay information**. System 30 (audio-state-cues) is Vertical Slice and undesigned. **When 30 is designed, this row must be audited line by line** |
| Reading time for UI | Standard | All auto-dismissing dialogs | ✅ Met | There are no auto-dismissing notifications. The return summary's **screen 1 does not auto-dismiss** (it waits for a click); **screen 2's sequence has a duration but carries no operable information** (order is presentation, not readout). **No element both auto-dismisses and holds actionable information** |
| Cognitive load documentation | Comprehensive | Per system | **Out of scope** | Not required at Standard. The Per-Feature Matrix below does a lighter version of the same job per system |
| Navigation assists | Standard | World navigation | ⚠️ Partly met | **Fast travel: N/A** (the game walks itself). **Waypoint: N/A** (no player navigation). **Persistent objective indicator: see the objective row** — this project deliberately does not provide one, because "the summary lives once" is Pillar 6's requirement |

### The objective-clarity tension, stated plainly

Standard asks that the current objective be reachable within two button presses
at all times. This project **deliberately does not meet that in its literal
form**, and the reason is a direct collision between two things it will not give
up:

- **Pillar 6 ("practice cannot buy the answer")** forbids turning the return
  into a comparable list; the summary "lives once, then disappears" is how
  Pillar 6 lands (`design/ux/return-summary.md`, Navigation Position: "这个
  『不可回看』是有意的").
- Standard's *intent* is that a player not forget what they are meant to do —
  and here the player does not need to remember anything. **The diagnosis line
  reappears at every return**, and it is the only "objective" there is to
  remember.

So the project's answer is: **the objective is not re-readable, it is re-told.**
That is a defensible substitute, not an oversight — but it *is* a deviation from
the baseline's literal shape and is listed as such in Known Intentional
Limitations.

### A fact that must be recorded before the matrix

**The current codebase has no DOM panel, so art bible §7.1's type scale has
nowhere to land yet.** The title, pause marker, score and controls line in
`src/main.ts` are all Phaser canvas text at `8px` and `12px`
(`src/main.ts:84-90`), and **canvas text is not affected by browser text zoom**.
Until system 25 (vue-panels) ships, **this project has no surface that can
satisfy "200% zoom without loss of content."**

This is recorded as a gap against systems 21 and 25 in the Per-Feature Matrix,
and it is the precondition for the 200% zoom test in the Test Plan. It is not a
defect in the accessibility design — it is the state of an unfinished
implementation, written down so nobody reads the type scale as already shipped.

---

## Auditory Accessibility

### The premise

**MVP has no audio design.** System 30 (audio-state-cues) is Vertical Slice and
undesigned; the concept sets `Audio Needs: Minimal` (chest, drop, boss-fight
short effects). The current code contains exactly one sound — a 440 Hz cue when
the game starts (`src/main.ts:58`).

So most rows below are **structurally N/A or pending system 30**, not
"satisfied". The exception is independent volume control: it is a **Basic**
item and cannot wait for 30.

| Feature | Target Tier | Scope | Status | Implementation Notes |
|---|---|---|---|---|
| Independent volume controls | **Basic** | Music / SFX / voice buses | ⚠️ Partly | **Voice bus is N/A** (no voiced content in MVP). **Two independent sliders — music and SFX — are an MVP must-do**, owned by systems 30 + 25. Today there is only the global `M` mute (`src/main.ts:70`) and a fixed `config.volume.value` with no slider. **Until 30 ships, this row is unmet, not deferred** |
| Subtitles for all spoken dialogue | Basic | All voiced content | **N/A — no voice** | MVP has no VO. **Trigger: the moment any voiced content is added, this becomes a hard 100%-coverage requirement** |
| Subtitle speaker identification | Standard | All voiced content | **N/A — no voice** | Same as above |
| Closed captions for gameplay-critical SFX | Comprehensive | Identified SFX list | **Out of scope** | Not required at Standard. See Known Intentional Limitations |
| Mono audio option | Comprehensive | Global output | **Out of scope** | Not required at Standard. See Known Intentional Limitations |
| Visual representation of directional audio | Comprehensive | Off-screen threats and audio events | **Out of scope** | Not required at Standard. See Known Intentional Limitations |
| Hearing-aid compatibility | Standard | High-frequency audio cues | **N/A at MVP — no audio cues** | MVP's only sound carries no information. **When 30 lands, any cue above 4 kHz must have a low-frequency or visual equivalent** |

### Defect: global mute has no visible state

| Observation | Evidence | Verdict |
|---|---|---|
| `M` toggles `muted` with **no visible feedback anywhere** | `src/main.ts:70` — `if (pressed('KeyM')) setMuted(!muted);` and `setMuted` only changes the gain node, never the UI | **❌ Violates "the player always knows what happened"** (art bible §7.2 feedback section — the same shape as `skill-authoring.md` obligation 3: a thing that cannot report its own state) |
| Audio restarts correctly while muted | `startAudio()` runs on every gesture and `muted` is preserved | ✅ Behaviour correct; it is only invisible |

**Required fix (owner: system 25, or optionally the current prototype):** the
mute state needs a **visible and persistent** indicator. The project has an
existing vocabulary for this — an `aria-pressed` toggle button, or the amber
accent already reserved for the one primary action. **This is the cheapest
improvement in this whole document: one ARIA attribute and one icon.**

### Observation: `tone()` does not really mute

`tone()` returns early when `muted`, but `setMuted(true)` only sets the output
gain to 0, and `exponentialRampToValueAtTime(0.001, …)` never reaches zero —
**a started oscillator keeps running**. This is **not an accessibility defect**
(inaudible is inaudible), but it means "volume" is conceptually gain scaling,
not stopping. When 30 implements the two sliders, **a slider at 0 must stop
scheduling**; otherwise a deaf player who says "I turned it off" leaves code
allocating oscillators every frame. Recorded, not blocking.

### Can a game with no audio meet Standard?

Standard's audio items split into two groups:

- **Basic's independent volume controls** — the game lacks enough audio objects
  to make them *meaningful*, but it still commits to two sliders, because they
  will exist the moment 30 lands.
- **Standard's subtitle and colourblind-mode items** — both are dissolved by
  this project's input and content surface (see Visual and above).
- **Comprehensive's four audio requirements** (mono, directional visuals, SFX
  captions, haptics) — **not required at Standard**, and explicitly not done.

**So the answer is yes, and honestly so** — the audio surface is small enough
that Standard's audio requirements fall almost entirely into "the object does
not exist" rather than "we did not do it".

---

## Platform Accessibility API Integration

### The platform fact

This project **has no console build, no native mobile shell, and no Steam
release** — it ships as a page that runs in a browser. So the template's Xbox /
PS5 / Steam / iOS / Android rows are all N/A. But **N/A is not "no object"**:
the web has its own accessibility stack, and it is more directly applicable than
a console API because the panels are real DOM.

| Platform | API / Standard | Features Planned | Status | Notes |
|---|---|---|---|---|
| **Web (DOM)** | WAI-ARIA 1.2 + HTML semantics | `role="dialog"`, `aria-modal`, `aria-labelledby`, `<dl>` ledgers, `aria-live="polite"` for the sequence, `aria-pressed` on the mute toggle, native `<button>` | ⚠️ **Specified, not implemented** | Everything comes from `design/ux/return-summary.md`'s screen-reader semantics table. **No DOM panel exists yet, so none of it has landed** (see Cognitive section, "A fact that must be recorded") |
| **Web (focus)** | HTML focus model + `inert` / focus trap | `uiCapture` blocking world-layer shortcuts; Tab order; background-derived focus ring | ⚠️ Specified, not implemented | System 21 defines the single-button case; system 25's panels are undesigned |
| **Web (zoom)** | Browser zoom (WCAG 1.4.4) | 200% without loss of content | ❌ Not verified | Requires a DOM panel to exist; canvas text does not scale |
| **PC (screen reader)** | NVDA / JAWS / macOS VoiceOver / iOS VoiceOver / Android TalkBack | Panel announcement | ⚠️ Design specified, untested | The project has no AT test pipeline (see Test Plan) |
| **Xbox (GDK) / XAG** | — | — | **N/A — no console build** | — |
| **PlayStation 5** | Sony Guidelines / AccessibilityNode | — | **N/A — no console build** | — |
| **Steam (PC)** | Steam Input / Steam Accessibility | — | **N/A — no Steam release** | The concept targets the browser |
| **iOS / Android native** | UIAccessibility / AccessibilityService | — | **N/A — no native shell** | Touch arrives through the browser; no native app is packaged |

### NOT SOURCEABLE — the engine reference does not cover accessibility APIs

None of `docs/engine-reference/web/`'s seven files (`VERSION.md`,
`breaking-changes.md`, `current-best-practices.md`, `deprecated-apis.md`,
`phaser.md`, `pixijs.md`, `threejs.md`) mentions ARIA, screen readers, focus,
or browser zoom.

So this document does **not** assert any of the following behaviours:

| Unsourced item | Status |
|---|---|
| Phaser 4 canvas ↔ DOM overlay **focus-order** interaction | **NOT SOURCEABLE** — outside `docs/engine-reference/web/`'s coverage |
| **Screen-reader reachability** of a `role="dialog"` layered over a Phaser canvas | **NOT SOURCEABLE** — same |
| Phaser render-resolution **recalculation** under browser zoom | **NOT SOURCEABLE** — same |
| Vue 3.5's behaviour under the `prefers-reduced-motion` **media query** | **NOT SOURCEABLE** — same (though this is standard platform behaviour and does not change the design commitment) |

**Disposition:** all four must be **measured at implementation time**, and per
`skill-authoring.md` obligation 4, **any acceptance criterion that depends on
them is not assessed until measured**. The Test Plan below lists them as "test
capability must be built first", not as "pending pass".

### The judgement

**The template's "platform API" section is not shorter on the web — it is more
concrete.** A console's XAG / AccessibilityNode is an optional extra; the web's
DOM semantics, native focus and browser zoom are things **the platform already
provides** — not using them is choosing to give away capability for free. This
project's problem is therefore not "whether to use them" but **"the DOM panels
are not written yet"**.

---

## Per-Feature Accessibility Matrix

> **The set is derived, not enumerated.** All 32 rows below come from
> `design/gdd/systems-index.md` as it stands on 2026-12-14 — every system in the
> index has a row here, so a system added tomorrow cannot ship outside coverage
> by simply not being on a list. The 21 systems whose GDD has a
> `## UI Requirements` section and the 11 whose section states "no UI" are both
> listed; a system that gains a screen must change its own row.
>
> **The rule this matrix enforces** (template, verbatim intent): a system with an
> unaddressed accessibility concern **cannot be marked Approved** in the systems
> index. This file is therefore a review input to `/design-review` and to
> `/gate-check`, not a decoration.

### How to read "Addressed"

| Value | Means |
|---|---|
| **N/A** | The system has no player-facing surface. Verified against its own UI Requirements section, not assumed |
| **Design** | The concern is specified in a design doc (art bible, UX spec, GDD) and has not been implemented |
| **Unmet** | A real gap, named, with an owner |
| **No** | A surface exists but nothing about its accessibility is specified yet |

### The matrix

| # | System | Visual | Motor | Cognitive | Auditory | Addressed | Notes |
|---|---|---|---|---|---|---|---|
| 1 | state-envelope-and-migrations | — | — | — | — | **N/A** | No UI (its own section: "无界面") |
| 2 | counter-rng | Rarity is chosen but never rendered | — | — | — | **N/A** | Pure function; it records that downstream must not lean on colour |
| 3 | item-and-affix-model | Rarity borders; chamfer grammar | — | Item shape must be readable at 14 px | — | **Design** | art bible §4.6 chamfer backup; §4.3 colour never text |
| 4 | floor-and-boss-definitions | Boss silhouette carries the question; must not be colour-only | — | — | — | **Design** | Its own AC requires `axis` project as topology, not hue |
| 5 | attributes-and-derived-stats | Five attributes + five derived values, three sources | — | Dense readout | — | **Design** | Surface belongs to 25 |
| 6 | combat-resolution | — | No motor input (resolves automatically) | — | — | **N/A** | No UI; supplies `CombatOutcome` |
| 7 | xp-and-levels | Level and XP readouts | — | — | — | **N/A** | No UI; consumed by 25 |
| 8 | equipment-and-statblock | Comparison columns are the game's densest read | — | Highest cognitive load in the project | — | **Design** | art bible §7.3 conflict 2: comparison is desktop-only; phone gets "a glance" |
| 9 | loot-and-auto-pickup | Floor drops: four physics tiers | — | Filter presets need plain labels | — | **Design** | §4.6: physics is the primary channel, luminance orders only |
| 10 | auto-explore-and-encounters | World motion is continuous | No input needed | — | — | **N/A** | No UI; it walks itself |
| 11 | chest-system | Chest tier must be predictable before opening | — | — | — | **Design** | Its UI section forbids ordering by rarity in the UI |
| 12 | attribute-points-and-respec | Allocation readout | — | Respec must be free or the choice becomes a trap | — | **Design** | Pillar 4 / concept 182 |
| 13 | essence-and-dismantle | Essence balance always visible | — | — | — | **Design** | Its UI section forbids progress-to-next nudges |
| 14 | companion-and-stances | Three-stance selector | — | — | — | **Design** | Surface belongs to 25 |
| 15 | boss-build-check | Leg readouts (actual / threshold / unit) | — | Three legs at once — under the 4-item review trigger | — | **Design** | Feeds 17 |
| 16 | run-progression-stall-and-band-gate | Stop reason must be statable | — | Five consecutive losses must be visible without a countdown | — | **Design** | 21 folds `lossesAtStop` into the stop sentence |
| 17 | failure-diagnosis | `✕`/`✓` mandatory; grouping; no full-screen red | — | Footnotes ≤1 line at 1280 px | One state cue, not per-leg | **Design** | Its own UX Flag names 14 px, 200% zoom, DOM order, `aria-label` |
| 18 | offline-simulation | — | — | `AbsenceOutcome` must render exactly, no rounding | — | **N/A** | No UI; it supplies 21 |
| 19 | bag-cap | Capacity `N / 60`; full-bag marker persistent | — | — | — | **Design** | Surface belongs to 25 |
| 20 | save-persistence | Four failure messages, each distinct; export button before text | Retry button only on `ok:false` | Failure notice must not auto-dismiss | — | **Unmet** | **AC38 is NOT ASSESSED** — the boot-failure screen has no UX spec (`/ux-design boot-failure` owed) |
| 21 | return-summary-panel | Focus-ring defect on amber; 200% untested | Keyboard reachable (specified); touch targets ≥44 px | Screen 1 zero motion; screen 2 sequence is semantic | No MVP audio | **Design** | The one screen with a full UX spec; blocked standards B1/B2/B4 |
| 22 | debug-time-skip | Panel history | — | — | — | **Design** | Dev tool; player-facing entry is DEV-only and gated |
| 23 | lantern-rendering | World luminance ≤74.4; legend breathing 0.5 Hz | — | — | — | **Design** | Under the WCAG flash threshold |
| 24 | isometric-scene | Shape language, 45° vs 26.57° | — | — | — | **Design** | UI/world angle separation prevents misread |
| 25 | vue-panels | All panels | All panels | All panels | Settings sliders | **No** | **Undesigned. This is the project's largest unfinished accessibility surface** — every "belongs to 25" row above lands here |
| 26 | skill-tree | Tree layout, node states | — | Deep trees are a cognitive risk | — | **No** | Alpha; undesigned |
| 27 | durability | Durability readout | — | — | — | **No** | Alpha; undesigned |
| 28 | crafting | Recipe list, result preview | — | — | — | **No** | Alpha; undesigned |
| 29 | ilvl (model in MVP) | Item level readout | — | — | — | **No** | Alpha; model only in MVP |
| 30 | audio-state-cues (inferred) | — | — | — | **The audio system itself** | **Unmet** | Vertical Slice, undesigned. **Owns the two volume sliders this file commits to**, and the visual-equivalence audit for every gameplay-critical cue |
| 31 | onboarding (inferred) | — | — | Tutorial persistence gap | — | **Unmet** | Vertical Slice, undesigned. **Owns the Help panel** the cognitive section names as the project's most concrete gap |
| 32 | fastify-backend | — | — | — | — | **N/A** | No player-facing surface |

### What the matrix says in one line

**Every gap the matrix names lands on a system that does not exist yet** —
25 (panels), 30 (audio), 31 (onboarding) — plus one existing system (20) whose
screen was never specced. That is the honest shape of this project's
accessibility debt: **it is not that a lot of features fail accessibility —
it is that most of the features that would need it are unwritten.** The
intentional design work (art bible §4.6, §7.1) is further ahead than the
implementation is.

---

## Accessibility Test Plan

| Feature | Test Method | Test Cases | Pass Criteria | Responsible | Status |
|---|---|---|---|---|---|
| Text contrast | Automated — run WCAG contrast on final colour values, re-check on screenshots | Every art bible §4.5 foreground × both backgrounds; focus ring × both backgrounds | Body ≥4.5:1; large text ≥3:1; **non-text UI (focus ring, icons) ≥3:1** | ux-designer | ✅ **Colours measured** (recomputed 2026-12-14, matching); **focus-ring defect located, fix not implemented** |
| Colourblind distinguishability | Manual — Coblis simulation for all three CVD types, on every screen's screenshot | Floor drops, panel rarity, diagnosis line; **whole-screen greyscale** | No information lost under any mode or greyscale; four tiers still order by physics / chamfers / luminance | ux-designer | ❌ **Not run** (no DOM panel to shoot) |
| 200% zoom | Manual — browser zoom to 200%, check overflow per screen | All panels; especially 380 px wide (190 CSS px after zoom) | No content loss, no horizontal scroll, no clipping | ux-designer | ⛔ **Blocked by a precondition**: no DOM panel (canvas text does not scale). **Build the panel, then test** |
| Keyboard reachability + focus order | Manual — complete every action with Tab/Enter/Space/Esc only | 21's two screens; each of 25's panels | Every interaction keyboard-completable; focus visible; focus does not escape the modal | qa-tester | ⛔ Same — **blocked** |
| Screen reader | Manual — NVDA / VoiceOver walkthrough per screen | All of 21; every panel | Every interactive element has an accessible name; order is logical; no unreachable element | ux-designer | ⛔ **Blocked**, and **test capability does not exist** (no AT pipeline) |
| Reduced motion | Manual — enable `prefers-reduced-motion`, walk every animation | Screen 1; screen 2's sequence; panel transitions | No looping animation; **screen 2 keeps the order and loses the transition** | ux-designer | ⛔ Blocked |
| Mute state is visible | Manual — press `M`, look for any visible state | Every screen with audio | Mute state visible and persistent | qa-tester | ❌ **Not implemented** (see Auditory section defect) |
| Independent volume sliders | Manual — take music and SFX each to 0, verify they do not affect one another | Settings panel | Two independent sliders; at 0 scheduling actually stops | qa-tester | ❌ **Not implemented** (owned by 30 + 25) |
| Touch target size | Automated — check `getBoundingClientRect` on every tappable element | Every touch-interactive element | All ≥44 × 44 px | qa-tester | ❌ Not run (no DOM panel) |
| Phaser canvas ↔ DOM focus | Manual — Tab while a panel is open, check whether focus enters the canvas | Every panel | Focus does not enter the canvas; `uiCapture` holds | qa-tester | ⛔ **NOT SOURCEABLE** — the engine reference does not cover it; **must be measured** |
| User testing — colourblind | Sessions with colourblind participants | Full game session | No confusion attributable to colour | producer | ❌ **No channel** |
| User testing — motor impairment | Sessions with one-handed / adaptive-controller participants | Full MVP content | Completes all MVP content within tolerance | producer | ❌ **No channel** |

### Why there are two failure symbols

Per `skill-authoring.md` obligation 1, "did not run" is not one state:

- **❌ Not run** — *testable, but not tested yet* (the panel can exist, the tool
  exists). These are work items.
- **⛔ Blocked** — *not testable* (no panel to test, or the capability does not
  exist). These are **preconditions**, not work items. Reporting a ⛔ as ❌
  would tell a reader "run this tomorrow", when the truth is "write the DOM
  panel first".

**Six rows in this file are ⛔.** All six point at the same thing: **the DOM
panels do not exist** (system 25). That is this project's real accessibility
testing bottleneck — not "nobody is testing", but "there is nothing to test".

### Test-capability gaps, recorded honestly

| Capability | Status |
|---|---|
| Automated contrast | ✅ Available (hand-verified during this review) |
| Coblis simulation | ⚠️ Requires manual screenshots |
| NVDA / VoiceOver walkthrough | ❌ **No pipeline** |
| `prefers-reduced-motion` toggle | ✅ Browser-native |
| Real touch hardware | ❌ **No hardware** (`technical-preferences.md` already records "not yet checked on hardware") |
| Colourblind user testing | ❌ **No channel** |
| Motor-impairment user testing | ❌ **No channel** |

> **This section's verdict cannot be "pass".** Of twelve rows, exactly one has
> completed evidence (the contrast values), two are not implemented, six are
> blocked and three have no channel. **That is not a failure, it is the project's
> current stage** — but writing it as a table of uniform "Not Started" would hide
> the more important fact: **some of it cannot be measured at all yet.**

---

## Known Intentional Limitations

> Every row is a risk, written down so it cannot become a surprise at the gate,
> at certification (there is none) or in player feedback. They fall into three
> groups: **formal deviation, intent met**; **owned by a future system**; and
> **explicitly not done**.

| Feature | Tier Required | Why Not Included | Risk / Impact | Mitigation |
|---|---|---|---|---|
| **Toggleable colourblind mode** | Standard (literal form) | art bible §4.6 chose the stronger option: **every colour pair has three independent non-colour channels**, so every player, on the same screen, does not rely on colour | A player who *wants* to change the picture cannot. **No information is lost** — each of the three channels holds on its own | If feedback ever arrives, audit whether §4.6's channels really are independent before adding a mode |
| **Objective re-readable within 2 button presses** | Standard (literal form) | Pillar 6 forbids turning the return into a comparable list; the summary "lives once" | The player cannot re-read the last diagnosis. **But every return re-tells them** | The diagnosis line appears automatically at each return, so nothing needs remembering. If Stage A overturns Pillar 6, this limitation lifts automatically |
| **Tutorial persistence / Help panel** | Standard | MVP has no Help panel; system 31 (onboarding) is Vertical Slice and undesigned | A new player who misses `P` / `M` on the title screen cannot look them up again | Owned by 31. **The most concrete cognitive gap in MVP** |
| **Current canvas text (8/12 px)** | Basic | The current build is a Stage A rules prototype, not the product screen; canvas text ignores browser zoom | **200% zoom does not hold on the current build** | System 25's DOM panels replace it; this document's type-scale commitment applies to panels only |
| **Brightness / gamma slider** | Basic | Adjustable at browser and display level; this project's luminance ceiling (74.4) is already a hard art-bible constraint | No in-game calibration for a player's own screen | No in-game substitute; recorded as a known limit |
| **High contrast mode** | Comprehensive | Not required at Standard; the UI palette is already high contrast (6.36–14.29:1) | A player who needs a pure black/white mode has no option | art bible §4.5's measured contrast serves most low-vision players |
| **Mono audio** | Comprehensive | Not required at Standard; MVP has no audio design | Single-sided-deaf players will have no fold-down option once 30 lands | Evaluate when 30 is designed; this game's audio surface is very small |
| **Visual representation of directional audio** | Comprehensive | Not required at Standard; this game has no concept of an off-screen threat | — | Evaluate when 30 is designed |
| **Closed captions for gameplay-critical SFX** | Comprehensive | Not required at Standard | — | Audit line by line when 30 is designed (the Per-Feature Matrix already carries a row for it) |
| **Haptic alternatives** | Exemplary | The target platform has no haptic hardware | — | None |
| **Screen-reader description of the world layer** | Comprehensive | The world layer is a continuous field of light and silhouette with no text anchor; spatial audio description is beyond a hobby project's scope | Blind and low-vision players can use panels but cannot independently "watch" the run advance | Every critical piece of information is duplicated into panels (return summary, diagnosis, bag); the world layer carries only presentation |
| **In-game UI scaling slider** | Standard (partly) | 200% is provided by browser zoom (the original WCAG 1.4.4 requirement) | A player cannot enlarge only the HUD without the world | None; if independent HUD scaling is ever needed, it belongs to 25 |
| **Colourblind / motor-impairment user testing** | — | The project has no channel to participants | Design assumptions remain unvalidated by real players | Concept threshold 3 already requires ≥60% of testers to name the failed axis unaided; that is the substitute validation |
| **Subtitles / voice** | Basic | MVP has no voiced content (concept `Audio Needs: Minimal`) | None | Adding any voiced content automatically turns this into a hard requirement (two trigger statements already in this file) |

**Fourteen rows, three groups.** *Formal deviation, intent met* (colourblind
mode, objective re-reading); *owned by a future system* (Help panel, volume
sliders, the four audio rows); *explicitly not done* (high contrast, mono
audio, haptics, world-layer screen reader, user-testing channels).

> **The first two rows are the ones a gate will question.** Both are cases where
> the project chose a different *shape* from the baseline while meeting its
> *purpose* — and both have a stated trigger that would turn them back into real
> requirements. That is why they are here rather than silently omitted.

---

## Audit History

| Date | Auditor | Type | Scope | Findings Summary | Status |
|---|---|---|---|---|---|
| 2026-12-14 | Internal — ux-designer (via `/ux-review`) | Desk review | Pre-commitment check against art bible §4.5/§4.6/§7.1 and systems 17/18/20/21 | Committed Standard. **Nine foreground colours recomputed, all matching art bible values.** **Found: focus ring on the amber button is 1.61:1** (WCAG 1.4.11 needs 3:1) — fix specified (background-derived ring). **Found: `M` mute has no visible state.** Confirmed no DOM panels exist, so 6 of 12 test-plan rows are blocked by precondition | **Findings open** |
| — | — | No external audit | — | Project is `goal: hobby`; no consultant or third-party audit is engaged (see Tier Definition) | — |

---

## External Resources

| Resource | URL | Relevance |
|---|---|---|
| WCAG 2.1 | `https://www.w3.org/TR/WCAG21/` | The primary standard — this project is a web game, so it applies directly (contrast, 1.4.4 resize, 1.4.11 non-text contrast, 2.5.5 target size) |
| WCAG 2.2 | `https://www.w3.org/TR/WCAG22/` | Focus appearance (2.4.11 / 2.4.13) — the criterion behind the focus-ring fix |
| WAI-ARIA Authoring Practices | `https://www.w3.org/WAI/ARIA/apg/` | `dialog` pattern, `aria-live` politeness, `aria-pressed` for the mute toggle |
| Game Accessibility Guidelines | `https://gameaccessibilityguidelines.com` | Game-specific checklist; used to check that the tier's items map onto this genre |
| AbleGamers Player Panel | `https://ablegamers.org/player-panel/` | The user-testing channel this project does not have |
| Colour Blindness Simulator (Coblis) | `https://www.color-blindness.com/coblis-color-blindness-simulator/` | The colourblind test method in the Test Plan |
| MDN — `prefers-reduced-motion` | `https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion` | The mechanism behind this project's reduced-motion commitment |

> Xbox XAG, PlayStation Guidelines, CVAA, and the Accessible Games Database are
> **dropped from the template list on purpose**: no console build, no
> voice/messaging (CVAA's scope), and the database is research rather than a
> test method. Their absence is a decision, not an oversight.

---

## Open Questions

| Question | Owner | Deadline | Resolution |
|---|---|---|---|
| **English companion owed** — this file exists in Chinese only (user decision 2026-12-16). The project's standing rule is bilingual prose | ux-designer | Before Pre-Production gate | Unresolved |
| **System 25 (vue-panels) has no UX spec** — every "belongs to 25" row in the matrix lands here, and it is the precondition for 6 blocked test rows | ux-designer | Before Stage B | Unresolved |
| **System 20's boot-failure screen has no UX spec** — its AC38 stays NOT ASSESSED until `/ux-design boot-failure` runs | ux-designer | Before 20 can be Done | Unresolved |
| **No screen-reader test pipeline** — the semantic specs in 21 cannot be verified. Is an AT pipeline in scope for a hobby project? | producer | Before Production gate | Unresolved |
| **`design/player-journey.md` does not exist** — player context for every screen is inferred | narrative-director / ux-designer | Before Vertical Slice | Unresolved |
| **Should the focus-ring fix be applied to the Stage A prototype now, or only when 25 lands?** The prototype has no buttons, so the defect currently has no code site | lead-programmer | At 25's implementation | Unresolved |
| **`prefers-reduced-motion` under Vue 3.5** — NOT SOURCEABLE; must be measured | lead-programmer | At 25's implementation | Unresolved |
