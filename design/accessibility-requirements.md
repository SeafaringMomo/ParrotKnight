# Accessibility Requirements

> **Status**: Committed
> **Author**: user + Claude Code (ux-design)
> **Last Updated**: 2026-12-23
> **Accessibility Tier Target**: Standard
> **Platform(s)**: Web — desktop and phone browsers (no console, no native mobile app)
> **External Standards Targeted**:
> - WCAG 2.1 Level AA (the platform is the web, so WCAG applies directly)
> - Xbox / PlayStation / Apple / Google guidelines — **N/A** (no console or native build)
> **Accessibility Consultant**: None engaged
> **Linked Documents**: `design/art/art-bible.md`, `design/ux/return-summary.md`, `design/ux/interaction-patterns.md`, `design/gdd/vue-panels.md`
> **Template**: Accessibility Requirements

> **This is a lean version.** A fuller 594-line edition existed 2026-12-16 and was
> deleted 2026-12-21. What remains is the part the gates check for (a committed
> tier) plus the requirements that are actually actionable today. **The long-form
> analysis is recoverable from git history at commit `8f07992`.**
>
> **Why it exists at all**: `/gate-check` pre-production requires this file with a
> committed tier. Without it the gate reports a blocker regardless of how good the
> per-screen specs are.

---

## Accessibility Tier Definition

**Target Tier: Standard**

| Tier | Core commitment | This project |
|---|---|---|
| Basic | Text readable; nothing requires colour discrimination alone | **Exceeded** below |
| **Standard** | Basic + adjustable text size, a colourblind mode, no unextendable timed input, input remapping | **Chosen** |
| Comprehensive | + screen-reader menus, mono audio, reduced-motion mode, visual cues for all critical audio | Partly, where free |
| Exemplary | + full subtitle customisation, high contrast, third-party audit | Not attempted (`goal: hobby`) |

**Rationale.** The web platform makes WCAG directly applicable rather than an
analogue, so committing below AA costs more than meeting it. This game's motor
barrier is near zero — it walks itself, with no QTEs, no mashing and no hold
inputs — while its visual and cognitive barrier is heavy, so the Standard
investment belongs on reading. Basic is insufficient because the art bible
already exceeds it (§4.6 gives every failing colour pair three independent
non-colour channels). Exemplary needs a dedicated engineer and an external audit.

**How Standard's four baseline items are met:**

| Baseline item | This project |
|---|---|
| Adjustable text size | **Browser zoom to 200%** (WCAG 1.4.4's own requirement). Type is CSS px: 16 body / 14 labels, 12 px never operable (§7.1) |
| A colourblind mode | **Met by construction, not by a toggle**: every colour pair has non-colour backups (§4.6). A formal deviation from the baseline's shape — see Limitations |
| No unextendable timed input | **No timed input exists**. The boss check is a resolution, not a player action |
| Full input remapping | **N/A** — no gamepad and no action keys. Movement is click-on-floor; the only bindings are pause `P`/`Esc` and mute `M`. **Trigger: if an action key is added, this becomes a real requirement** |

---

## Visual Accessibility

| Requirement | Spec | Source |
|---|---|---|
| Body text | 16 px CSS floor | §7.1 |
| Label text | 14 px floor | §7.1 |
| 12 px prohibition | Never carries operable content | §7.1 |
| Text contrast | Bone white 14.29:1, secondary 6.99:1, fail red 6.36:1, amber 8.86:1 — all ≥ AA 4.5:1 | §4.5 |
| Muted grey | 3.78:1 — **only ≥24 px or non-critical, never on an operable value** | §4.5 |
| **Focus ring** | Colour **derived from the surface**: bone white on slate 14.29:1, void on amber 8.86:1 — ≥3:1 everywhere (WCAG 1.4.11) | `focus-ring` pattern |
| Colour never a text colour | Rarity colour is border/glow only (§4.3, §4.6) | §4.3 |
| Screen flash | Only loop is the 0.5 Hz legendary breathing, below WCAG's 3/s | §1 |
| Reduced motion | `prefers-reduced-motion` → remove transitions, **keep the sequence** (screen 2's order is semantic) | `return-summary.md` |

### Defect found 2026-12-14 — fixed in spec, not in code

The focus ring was specified as bone white unconditionally. On the **amber**
primary button that is **1.61:1**, below WCAG 1.4.11's 3:1. The fix
(surface-derived ring) is now specified in the `focus-ring` pattern.
**Owner: 21 for the return summary, 25 for every later panel.**

> **Colour-as-only-indicator audit**: every row is resolved in art bible §4.6 —
> light-pool physics, chamfer counts, `✕`/`✓` icons, leading grouping, and a
> greyscale ordering check. No element relies on colour alone.

---

## Motor Accessibility

| Requirement | Status |
|---|---|
| Panel keyboard reachability | Specified for 21 (one button, Tab/Enter/Space). **25's seven panels are the opposite of "single-control"** — a 60-cell bag grid, four `+` controls, a three-way stance selector, five filter controls and two sliders. **Corrected 2026-12-24**: 25 now carries its own keyboard criteria (its AC-39 to AC-42): Tab reaches every control in DOM order equal to visual order, focus is always visible, focus never enters the canvas, 200 % zoom loses no content, `role="dialog"` + `aria-modal` + `aria-labelledby` per panel, and bag cells named by item + rarity + chamfer count rather than colour. **Story requirement: the canvas↔DOM focus-order spike must run before the panels are built** — still NOT SOURCEABLE, see the test plan |
| Visible focus | `focus-ring`, surface-derived |
| Touch targets | ≥44 × 44 px (WCAG 2.5.5); full-width on phone |
| One-hand use | **Satisfied by construction** — no simultaneous two-hand input exists |
| Hold / rapid / timed input | **None exists** |
| Aim assist | **N/A** — attacks fire automatically |
| Input remapping | **N/A** — see the baseline table's trigger |
| HUD repositioning | Out of scope (Comprehensive) |

---

## Cognitive Accessibility

| Requirement | Status |
|---|---|
| Pause anywhere | ✅ `P`/`Esc`; no state forbids it |
| Reading time for auto-dismissing UI | ✅ No auto-dismissing notification carries actionable information |
| Tutorial persistence | ❌ **Not met** — the controls line appears once on the title screen. Owner: system 31 (onboarding, undesigned) |
| Objective clarity | ⚠️ Deliberate deviation — the diagnosis line cannot be re-read (Pillar 6). It **re-tells at every return** instead |
| Difficulty options | N/A — failure is diagnosis, not punishment (Pillar 5) |
| Audio→visual equivalence | Pending system 30 |

---

## Auditory Accessibility

**MVP has one sound** (a 440 Hz cue on start), carrying no gameplay information.

| Requirement | Status |
|---|---|
| Independent volume, music + SFX | ⚠️ **An MVP must-do** — owned by 30 + 25. Today only a global `M` mute exists |
| Mute state visible and persistent | ❌ **Not met** — `M` gives no visible feedback. Owner: 25 |
| Subtitles / mono / directional visuals / SFX captions | **N/A or out of scope** — no voice, no off-screen threats, Standard does not require them |
| Hearing-aid compatibility | Revisit when 30 lands: any cue above 4 kHz needs a visual equivalent |

---

## Platform Accessibility API Integration

| Platform | Status |
|---|---|
| Web (DOM / WAI-ARIA 1.2) | ⚠️ Specified, not implemented — 21 defines `role="dialog"`, `aria-live`, `<dl>`; **no DOM panel exists yet** |
| Web (focus / zoom) | ⚠️ Specified, untested |
| Xbox, PlayStation, Steam, iOS/Android native | **N/A** — no console build, no Steam release, no native shell |

> **NOT SOURCEABLE** — `docs/engine-reference/web/` does not cover ARIA, screen
> readers, focus or browser zoom. Four behaviours must be measured at
> implementation: canvas↔DOM focus order, screen-reader reachability of a dialog
> over a canvas, render-resolution recalculation under zoom, and Vue's
> `prefers-reduced-motion` handling. **Until measured, any criterion depending on
> them is not assessed.**

---

## Per-Feature Accessibility Matrix

Derived from all 32 systems in `design/gdd/systems-index.md`; every system has a
row. The gaps below land on systems that do not exist yet.

| # | System | Concerns | Addressed | Notes |
|---|---|---|---|---|
| 1 | state-envelope-and-migrations | — | N/A | No UI |
| 2 | counter-rng | Rarity chosen, never rendered | N/A | Records that downstream must not lean on colour |
| 3 | item-and-affix-model | Rarity border + chamfer | Design | §4.6 backups |
| 4 | floor-and-boss-definitions | Boss silhouette must not be colour-only | Design | Its AC requires topology, not hue |
| 5 | attributes-and-derived-stats | Dense readout | Design | Surface belongs to 25 |
| 6 | combat-resolution | — | N/A | No UI |
| 7 | xp-and-levels | Level readout | N/A | Consumed by 25 |
| 8 | equipment-and-statblock | Comparison columns | Design | Desktop-only (§7.3 conflict 2) |
| 9 | loot-and-auto-pickup | Four physics tiers | Design | Physics is the primary channel |
| 10 | auto-explore-and-encounters | Continuous motion | N/A | Walks itself |
| 11 | chest-system | Tier predictable before opening | Design | |
| 12 | attribute-points-and-respec | Allocation readout | Design | Free respec prevents the trap |
| 13 | essence-and-dismantle | Balance always visible | Design | |
| 14 | companion-and-stances | Three-way selector | Design | Surface belongs to 25 |
| 15 | boss-build-check | Per-leg readouts | Design | Feeds 17 |
| 16 | run-progression-stall-and-band-gate | Stop reason must be statable | Design | 21 folds in the loss count |
| 17 | failure-diagnosis | `✕`/`✓` mandatory; no full-screen red | Design | **No UX spec yet** |
| 18 | offline-simulation | — | N/A | Supplies 21 |
| 19 | bag-cap | Capacity + persistent full marker | Design | Surface belongs to 25 |
| 20 | save-persistence | Four distinct failure messages | **Unmet** | **AC38 NOT ASSESSED**; no boot-failure UX spec |
| 21 | return-summary-panel | Background-derived ring; 200% untested | Design | The only screen with a full UX spec |
| 22 | debug-time-skip | Dev tool panel | Design | DEV-only entry |
| 23 | lantern-rendering | Luminance ceiling; 0.5 Hz | Design | Below the flash threshold |
| 24 | isometric-scene | Shape language | Design | |
| 25 | vue-panels | All seven panels; keyboard/focus/zoom/ARIA; phone read-all/write-only-submit; mute visible | Design | **Revised 2026-12-24**: the earlier row said "phone read-only equipment", which understated the boundary — on phone **all seven panels are readable and submit is the only write action**. Keyboard, focus order, 200 % zoom, ARIA roles and reduced motion now carry criteria on 25 itself (AC-39 to AC-42). **Implementation still blocked by OQ2's toolchain items and OQ11's five missing upstream write paths** |
| 26–29 | skill-tree, durability, crafting, ilvl | — | **No** | Alpha; undesigned |
| 30 | audio-state-cues | The audio system itself | **Unmet** | Owns the two volume sliders |
| 31 | onboarding | Tutorial persistence | **Unmet** | Owns the Help panel |
| 32 | fastify-backend | — | N/A | No player surface |

---

## Accessibility Test Plan

| Test | Method | Pass criteria | Status |
|---|---|---|---|
| Text contrast | Automated on final colour values, re-checked on screenshots | Body ≥4.5:1; non-text UI ≥3:1 | ✅ **Colours measured** (recomputed 2026-12-14) |
| Colourblind / greyscale | Manual — Coblis on every screen, plus a greyscale pass | No information lost; four tiers still order | ❌ Not run (no DOM panel) |
| 200% zoom | Manual — browser zoom, check overflow | No loss, no horizontal scroll | ⛔ **Blocked** — no DOM panel |
| Keyboard + focus order | Manual — Tab only | Every action reachable; focus visible | ⛔ **Blocked** |
| Screen reader | Manual — NVDA / VoiceOver | Every control named; order logical | ⛔ **Blocked; no AT pipeline** |
| Reduced motion | Manual — enable the media query | No loops; the sequence survives | ⛔ **Blocked** |
| Mute state visible | Manual | Mute state visible and persistent | ❌ Not implemented |
| Independent volume | Manual — take each bus to 0 | Two independent sliders; 0 stops scheduling | ❌ Not implemented (30 + 25) |
| Touch target size | Automated `getBoundingClientRect` | All ≥44×44 px | ❌ Not run (no DOM panel) |
| Canvas ↔ DOM focus | Manual | Focus never enters the canvas | ⛔ **NOT SOURCEABLE** — must be measured |
| User testing (colourblind / motor) | Sessions with participants | No colour-attributable confusion; full completion | ❌ **No channel** |

> **"Not run" and "blocked" are different states.** Six rows are ⛔ blocked by the
> same precondition: **the DOM panels do not exist** (system 25). That is the
> project's real testing bottleneck — not "nobody tests", but "there is nothing
> to test".

---

## Known Intentional Limitations

| Feature | Why not included | Risk | Mitigation |
|---|---|---|---|
| **Toggleable colourblind mode** | §4.6's non-colour channels are the stronger form — every player, same screen | A player who wants to change the picture cannot; **no information is lost** | Audit the channels before adding a mode |
| **Objective re-readable on demand** | Pillar 6: the summary lives once | Cannot re-read the last diagnosis | It **re-tells** at every return |
| **Tutorial persistence / Help** | No Help panel in MVP; system 31 undesigned | Controls lost after the title screen | Owner: 31 |
| **`floorsAdvanced`** | "Floor 13" is more direct | — | Recorded in 21's OQ4 |
| **High contrast / mono audio / haptics / world-layer screen reader** | Not required at Standard, or no hardware, or beyond a hobby scope | Blind players cannot "watch" the world layer | Every critical fact is duplicated into panels |
| **In-game UI scaling slider** | Browser zoom covers WCAG 1.4.4 | Cannot enlarge only the HUD | None |
| **User-testing channels** | None available | Design assumptions unvalidated | Concept threshold 3's ≥60% axis-naming test is the substitute |

---

## Audit History

| Date | Auditor | Type | Summary | Status |
|---|---|---|---|---|
| 2026-12-14 | Internal (`/ux-review`) | Desk review | Nine foreground colours recomputed and matching. **Found the 1.61:1 focus-ring defect on amber**, and that `M` has no visible state. Confirmed no DOM panels exist | Findings open, fixes specified |
| 2026-12-23 | Internal | Restructured | Lean rewrite after the 2026-12-16 edition was deleted. Tier, matrix, test plan and limitations retained; long-form analysis dropped | Superseded |
| 2026-12-24 | `design-review` of system 25 | Corrected two false claims | The Motor table said 25's panels are "read-only or single-control each" — false for a 60-cell grid, four `+` controls, a three-way selector, five filter controls and two sliders. The feature matrix said "phone read-only equipment" — understated: on phone **all seven panels are readable and submit is the only write action**. 25 now carries keyboard/focus/zoom/ARIA/reduced-motion criteria (AC-39 to AC-42). The canvas↔DOM focus test remains **NOT SOURCEABLE** and is now a blocking story before the panels are built | Current |

---

## Open Questions

| Question | Owner | Deadline | Resolution |
|---|---|---|---|
| System 25 has no implementation yet; six test rows are blocked on it | ui-programmer | After OQ2 toolchain fix | Unresolved |
| Systems 17 and 20 have no UX specs; their screens cannot be tested for accessibility | ux-designer | Before Production gate | Unresolved |
| Is an AT test pipeline in scope for a hobby project? | producer | Before Production gate | Unresolved |
| `design/player-journey.md` does not exist; arrival context for every screen is inferred | ux-designer | Before Vertical Slice | Unresolved |
