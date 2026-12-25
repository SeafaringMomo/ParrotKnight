# Failure Diagnosis

> **Status**: In Review
> **Author**: user + Claude (design-system)
> **Last Updated**: 2026-12-11
> **Last Verified**: 2026-12-11
> **Implements Pillar**: Pillar 5 (Boss 是考试，考的是你的配装) — primary; Pillar 4 (你的配装是答案，每个选择都有代价) — secondary; Pillar 2 (路自己会走) — the offline path must produce axes with no screen
>
> **Design Review 2026-12-11**: MAJOR REVISION NEEDED (full review, 5 specialists + creative-director). The leg-readout layer (R5/R6, units, no short-circuit) and the R10 cross-check intent are sound and kept. The revision fixes: the `hybrid` literal was a tuple misread (VIT 16, not 9 — `hybrid` PASSES Boss 15 at 540/580, so the "585/580 contradiction" is retired); `ttk` now subtracts boss heal; the heal leg uses the raw companion per system 15 F3 while `ttk` uses the stance companion per 15 F2 (their asymmetry, mirrored bit-for-bit); assembly is identity, not a point re-add; the output contract is defined in `## Types`; the scalar reports one axis's own gap with its unit; the note reports **individually-sufficient causes** with a co-fault count; R11 is split into R11a/R11b; the unproducible stance sentence is retired. **`kind='run'` is deferred (OQ4)** — no shipped caller exists and its formulas do not match system 6. **Upstream changes this review requires** (not absorbed here): system 15's truncated build literals and F2/F3 stance asymmetry, system 6's missing `CombatInput`/per-leg echo, system 8's comparison promise, and the withdrawal of the stance sentence from concept 183 / system 14 / system 21.

## Summary

本系统把一次 **Boss 失败**翻译成**可读的缺口**：它读系统 15 的逐腿证据（`BossOutcome.checks[]`），输出「哪条腿不够、差多少、哪个机制在扩大这个差」。它**不判、不推荐、不持历史、无 RNG、无时钟**，所以离线路径不必有屏就能产出失败的轴。

它存在的理由是 **Pillar 5**：概念的成功阈值 3 要求 **≥60% 的测试者能不看提示、自己说出失败的轴**。它**只归因、不推荐**：会说「破甲把有效护甲 12 削到 7」，不会说「换哪件」。

> **Quick reference** — Layer: `Feature`（拓扑上是 Core；设计顺序排在 15 之后） · Priority: `MVP` · Key deps: `boss-build-check`（15）、`combat-resolution`（6）、`equipment-and-statblock`（8）

## Overview

本系统把一次 Boss 失败翻译成一个**可读的缺口**。它不判定胜负、不改写数值、不评估别的配装——它读系统 15 已经算好的证据，把「差多少」拆到玩家能动手的那一层。

它做三件事：

1. **一种接口，一套腿。** Boss 墙产出 `BossOutcome.checks[]`（逐腿 `actual / threshold / unit`）。本系统把它规范成 `Diagnosis`，让系统 21 的结算面板只需要一种标量。

2. **机制归因，但不重算判定。** `checks[]` 只给每条腿的实际值，不给「为什么」。本系统用系统 5 / 6 / 14 的**同一批纯函数**重推导每条腿，再拿重推导值与 15 的 `checks[].actual` **交叉校验**。对不上就抛 `DiagnosisMismatch`，**不输出诊断**——那说明证据链断了，错不在玩家的配装。`passed` 一律引用 15。

3. **所有腿都报，不短路。** 与 15 的「三条腿全部算完」同一原则：只报失败轴是**省略的谎言**。`dual` 墙的 `survival ✓` 是整张屏最有用的一个字——它告诉玩家「你站得住，别再去堆血」。

> **① 概念第 183 行的第三句例句退役，且不替换。** 「杂兵淹没了你的随从」在 MVP 里**不可实现**（Boss 战单体、随从无 HP）。原拟的替换句「你选的姿态没有回答这面墙」也被退役：本系统能归因的姿态机制（`stanceIntercept` / `stancePeriod`）中性化后只会让腿更差，贡献恒 ≤ 0，而 R7 只报正贡献——这句话**结构上无法产生**，且在约 93–98% 的配装上为假。概念 183、系统 14、系统 21 的同一承诺需一并撤回（见 X4）。

> **② 破甲那句话可测，且强于修饰。** `duel 36/42/9/10/64` 打 Boss 5：带 `incomingPEN = 700` 时 `armor 10 → effArmor 3 → DR‰ 166→56 → hitTaken 26→29`，`23 × 29 = 667 ≥ 640` 判败；**同一份配装若无破甲，`23 × 26 = 598 < 640` 是过的**。破甲在这里**翻转判定**。

> **③ 本系统不推荐，只归因。** 「把 VIT 换成 HP 会过」是**反事实模拟**，等于自动优化器——anti-pillar 明令禁止。本系统只回答「你现在的 VIT 贡献了多少减伤、破甲拿走了多少」，不回答「换掉它会不会过」。**R11b 允许的「两份已提交快照的只读差异」不是反事实**：它比较的是已经发生的事实，不重跑判定。

**它是那条成功阈值的测量仪器。** 概念第 623 行：**「≥60% 的测试者能不看提示、自己说出失败的轴」**。没有本系统，这条阈值不可测。

## Player Fantasy

**一句话幻想**：**「它没有安慰我，它把读数给我了。」**

**玩家时刻**：Boss 15 第五次失败。队伍停步，世界完全静止——art bible 状态 4，全游戏唯一零运动的状态。屏上是三行读数，一行判败、两行判过：

```
✕ survival   承受 525 / 上限 520      差 5（伤害）
             破甲 400‰：每击承伤 17（无破甲 15），腐蚀后 18
             另有 1 项也足以让此腿通过
✓ heal       净输出 11.7 / 秒（需要 > 0）
✓ ttk        19 500 ms / 上限 40 000 ms
```

玩家读到的是 `525 / 520`，不是「差一点」。他看见破甲与腐蚀**各自**都能让他通过——下一次他知道该加血还是加护甲。

**为什么主句是「仪器不愤怒」而不是「我知道该改什么」**：后者是本系统的**结果**，不是它的**义务**。Pillar 5 原文是「**打不过，说明这份答案是错的——不是队伍打得差**」；这句话要成立，失败就必须**可归因**，而不是**可安慰**。art bible §2.3 状态 4 把同一条写成了美术规则：「**诊断屏是测量仪器——仪器不愤怒。**」

**这个幻想对设计提出的四条要求**：

| 要求 | 落在哪 |
|---|---|
| 屏必须**像读数**：等宽数字、逐行对齐、无满屏红、无抖动、无音效盖住文字 | Visual/Audio 章（art bible §2.3 状态 4、§4.6 色盲表） |
| **通过的腿也要显示**，不只是失败的 | Core Rules R6、UI Requirements 第 1 条 |
| 必须**带单位与绝对值**，不是形容词 | Core Rules R5、UI Requirements 第 2–3 条 |
| 机制归因必须能追到**具体属性**（破甲拿走了多少减伤） | Core Rules R3–R4（重推导 + 交叉校验） |

**这个幻想不承诺什么**：

1. **不承诺「照着改就一定能过」。** 它不说换哪件装备。
2. **不承诺安慰。** 没有「差一点！」仪器不拍肩膀。
3. **不承诺一次读完。** `dual` 墙会同时给出多条腿——玩家要自己读。**为了好读而只给一行，就是撒谎。**

> **一个诚实的限制。** 姿态只在 **20% / 2% / 7%** 的配装上改变判定结果（系统 15 OQ3，⚠ 该数字在旧 `COMPANION_DAMAGE = 3` 下测得、未重测）。所以诊断屏大多数时候**不会**说「换姿态」——而这是好事：它让玩家停止浪费时间试一个没用的旋钮。本系统因此**不产出姿态注脚**（见 R4 与 X4）。

## Types

**本系统公开导出的类型。实现不得发明字段。** 系统 18 需要一个公开的 `Leg`，系统 21 需要 `DiagnosisScalar`。

```ts
export type Leg = 'survival' | 'ttk' | 'heal';
export type Mechanism =
  | 'enemyPen' | 'corrosion' | 'stanceIntercept' | 'stancePeriod'
  | 'bossHeal' | 'companion';
export type Unit = 'damage' | 'ms' | 'milli‰/s';

/** INFINITY 的线上表示。不用 JS 的 `Infinity`：它过不了 JSON（变成 null），
 *  且 `Infinity - Infinity` 是 NaN 而不是 0。 */
export type Measure = number | 'INFINITY';

/** 注脚的机读载荷。UI 读它，不重算。 */
export type NoteDetail =
  | { mechanism: 'enemyPen'; incomingPEN: number; effArmorBefore: number; effArmorAfter: number; drBefore: number; drAfter: number; hitBefore: number; hitAfter: number }
  | { mechanism: 'corrosion'; onsetMs: number; hitBefore: number; hitAfter: number; hitsAfterOnset: number }
  | { mechanism: 'stanceIntercept'; interceptPermille: number; localHitBefore: number; localHitAfter: number }
  | { mechanism: 'stancePeriod'; periodBefore: number; periodAfter: number }
  | { mechanism: 'bossHeal'; healPerSec: number; netDpsBefore: number; netDpsAfter: number }
  | { mechanism: 'companion'; companionDamageBefore: number; companionDamageAfter: number };

export interface DiagnosisNote {
  mechanism: Mechanism;
  contribution: Measure;
  detail: NoteDetail;
  /** 另有 N 项机制也足以让此腿通过。0 = 唯一充分因。 */
  coFaultCount: number;
}

export interface LegDiagnosis {
  leg: Leg;
  passed: boolean;
  actual: Measure;
  threshold: Measure;
  unit: Unit;
  note: DiagnosisNote | null;
}

export interface Diagnosis {
  kind: 'boss';
  legs: LegDiagnosis[];
}

export interface DiagnosisScalar {
  kind: 'boss';
  axes: Leg[];          // 失败腿，按 legsFor(axis) 顺序
  axis: Leg | null;     // 主轴 = axes[0]
  gap: Measure;         // 主轴自己的缺口（不是跨单位最大值）
  unit: Unit;
}

export interface DiagnosisTuning {
  readonly noteCountPerLeg: 1;
  readonly attributionTolerance: 0;
  readonly effectivePenInWall: false;
  readonly ttkSearchCapPermille: number;   // 必须等于系统 15 的值（2000）
  readonly corrosionOnsetSec: number;      // 20，必须等于系统 4/6
}

export interface BossDiagnosisInput {
  kind: 'boss';
  build: SubmittedBuild;   // 系统 15 的三块：block + points + stance
  bossDef: BossDef;
  outcome: BossOutcome;    // 别人已经判好的结果，原样传入
  tuning: DiagnosisTuning;
}
export type DiagnosisInput = BossDiagnosisInput;   // 暂时只有 boss（OQ4）

export function diagnose(input: DiagnosisInput): Diagnosis | null;    // pass → null（E1）
export function toScalar(d: Diagnosis | null): DiagnosisScalar | null;
export function legGap(d: Diagnosis, leg: Leg): Measure;              // 有符号缺口
/** 测试与 UI 用的公开纯函数：中性化一个机制后重推导该腿。 */
export function rederiveLeg(input: DiagnosisInput, leg: Leg, neutralise?: Mechanism): { actual: Measure; threshold: Measure; passed: boolean };
export function legContribution(input: DiagnosisInput, leg: Leg, m: Mechanism): Measure;

/** 错误。BuildError 归系统 15，本系统不拥有。 */
export class DiagnosisMismatch extends Error { leg: Leg; upstream: Measure; rederived: Measure; }
export class StanceError extends Error { code: 'invalid-stance'; stance: unknown; }
```

## Detailed Design

### Core Rules

**R1 — 本系统是纯函数：无时钟、无 RNG、无状态、不写 `GameState`。**

```ts
diagnose(input: DiagnosisInput) -> Diagnosis | null
```

它不读 `Date.now`、不掷随机、不取存档字段。**离线路径必须能调用它并拿到轴**。屏是消费者，不是本系统。

**R2 — Boss 一种入口（`kind='run'` 暂缓，见 OQ4）。**

输入 `BossOutcome.checks[]`。`Diagnosis` 按腿输出。**`kind='run'` 的完整诊断在本轮移出范围**：系统 18 只在 Boss 判败时调用，系统 10 从不为普通层失败暂停——**没有生产调用者**，且其公式不能与系统 6 逐位对齐。本系统保留 `kind` 字段以便未来扩展，但当前只接受 `'boss'`。

**R3 — `passed` 一律引用，绝不重算。**

```ts
leg.passed = checks[i].passed       # 原样转出
```

系统 15 第 260 行：*「系统 17 只用 `checks[]`，不重算」*。**若重算，诊断与判定分叉。** 本系统的重推导只用于**机制份额**（R4），且必须与上游逐位相等（R10）——这是对 15 那句的**明确限定**：引用 `passed`，重推导 `actual` 仅作自检与归因，绝不反过来改写 `passed`。

> **本文档早先误把这句话归给系统 6 第 636 行。** 系统 6 第 636 行是 UI 表的一行，只承诺 `outcome`。**「不重算」只出自系统 15。** 已更正。

**R4 — 归因用重推导，但只重推导「机制份额」，不重推导胜负。**

机制份额用**上游同一批纯函数**重推导，且只允许**逐个机制的加法分解**。一个机制的**份额**，等于「把该机制置为中性、其余不动」时该腿缺口的减少量：

| 机制 | 中性化后的取值 | 适用腿 |
|---|---|---|
| `enemyPen` | `incomingPEN = 0` | `survival` |
| `corrosion` | `corrosionOnset = null` | `survival`（`dual`） |
| `stanceIntercept` | `interceptPermille = 0` | `survival` |
| `stancePeriod` | `enemyPeriodPermille = 1000` | `survival` |
| `bossHeal` | `healPerSec = 0` | `heal`、`ttk` |
| `companion` | `COMPANION_DAMAGE = 0` | `heal`、`ttk` |

**这是「归因」而非「反事实」的分界。** 中性化一个机制后重算**同一条腿**，问的是「这个机制此刻贡献了多少」；它**不产出另一份配装**、不问「换成别的会不会过」。anti-pillar（**NOT 自动优化的配装**）约束的是后者。

> **姿态的两种机制永远不可能被报出。** `interceptPermille→0` 拿掉的是防御，`enemyPeriodPermille→1000` 让敌人打得更勤——两者的中性化都让腿**更差**，所以 `contribution(stance*)` 恒 ≤ 0，而 R7 只报正贡献。唯一会伤人的姿态机制（扰敌的 `enemyPenReduction`）系统 15 尚未消费（X1）。**因此本系统不说任何关于姿态的话**（X4）。

> **为什么份额不可相加。** `hitTaken` 是 `ceil` 的结果，机制之间不独立。**两个机制同时在场时份额不可直接相加**（不是线性系统）。所以本系统逐个机制单独中性化，**绝不做「破甲 45 + 腐蚀 15 = 60」这种求和**。

**R5 — 每条腿带实际值、阈值、单位；单位是腿的属性，不是渲染决定。**

| `leg` | `actual` | `threshold` | `unit` | 判据 |
|---|---|---|---|---|
| `survival` | 累计承受伤害 | `maxHp` | `damage` | `actual < threshold` 为过 |
| `ttk` | 击杀毫秒（`INFINITY` = 打不死） | `resolveTimeoutSec × 1000` | `ms` | `actual ≤ threshold` 为过 |
| `heal` | `netDpsMilli` | `0` | `milli‰/s` | `actual > 0` 为过 |

**单位必须由本系统给出，不能交给 UI 猜。** 系统 15 的 R5 已把 `unit` 写进 `checks[]`；本系统转出同一套字符串（`'damage'` / `'ms'` / `'milli‰/s'`）。UI 的显示格式（比率转百分比、毫秒转秒）归 25 / UX，但**契约里的单位是这几个机器码**。

> **`survival` 的 `actual` 是伤害，不是毫秒。** 系统 4 F6 曾把这个量叫 `takenMs`，改名 `damageTaken` 就是为了防这一处。

**R6 — 所有腿都算完、都输出，绝不短路。**

`checks[]` 已经是全量（15 F5）；本系统**保持全量**，包括**通过的腿**。

> **只报失败腿是省略的谎言。** `dual` 墙的 `survival ✓` 告诉玩家「你站得住，别再去堆血」。抹掉它，玩家会去改一个没问题的旋钮。

**R7 — 每条**失败**的腿：报「单独移除即可让该腿通过」的机制；多于一个时报共同致因。**

```
failedLegs = legs.filter(!l.passed)
for l in failedLegs:
    sufficient = activeMechanisms(l).filter(m => rederiveLeg(l, neutralise=m).passed)
    if sufficient non-empty:
        note = sufficient.maxBy(contribution)        # 唯一的 headline 机制
        coFaultCount = sufficient.length - 1          # 另有 N 项也足以通过
    else:
        positive = activeMechanisms(l).filter(m => contribution(l,m) > 0)
        note = positive.isEmpty ? null : positive.maxBy(contribution)
        coFaultCount = 0
```

- **只在 `passed === false` 的腿上出现**；通过的腿没有注脚。
- **`NOTE_COUNT_PER_LEG = 1`** 指**一个 headline 机制**；`coFaultCount` 是同一行的文字后缀（「另有 N 项也足以让此腿通过」），不是额外注脚对象。
- **可以没有**。若没有任何机制让腿翻转、也没有正贡献（玩家只是**原始数值不够**），`note` 缺省，腿只报读数——这是诚实的一种结果，不是失败。
- 份额为**负**的机制（在帮忙）**永远不被报**。

> **旧版的「占 45 点，占整个 5 点缺口的绝大部分」是错的**：45 点的份额对着 5 点的缺口，是拿份额当分区。份额不是缺口的分区。正确的读法是「移除破甲：585→540，通过；移除腐蚀：585→570，通过」——两者**各自**都足以翻转。R7 的新规则说的正是这件事。

**R8 — `kind='run'` 暂缓（本轮移出范围，见 OQ4）。**

原普通层三条腿的映射（`retreat`/`timeout`/`win`/`permastunned`）保留在 §Deferred 备查，但**当前 `diagnose` 不接受 run 输入**。`permastunned`（系统 6 E6 的数据错误）因此在 MVP 中不会到达玩家面板；它应在系统 4 的加载期被拒绝。

**R9 — 本系统不推荐、不建议、不比较配装。**

| 禁止 | 理由 |
|---|---|
| 产出「换成 X 就能过」 | 反事实模拟 = 自动优化器（anti-pillar） |
| **改写**入参 `build` / `bossDef` / `outcome` | 调用方对象只读；中性化在**局部副本**上进行 |
| 自己判 `passed` | R3 |
| 在 `BuildError` 时输出腿 | 那是错误，不是失败（系统 15 E7） |

> **「不修改入参」与 F2 的中性化不矛盾**：中性化克隆 `bossDef`/`CombatInput` 到局部副本再改，**调用方的对象一个字节都不动**。R9 禁止的是修改调用方对象，不是禁止计算。

**`BuildError` 与 `DiagnosisMismatch` 都抛出，不返回一个「空诊断」。** 一个空诊断在屏上等于「你输了，没有原因」，比错误更坏。

**R10 — 交叉校验：重推导的腿值必须与上游逐位相等，否则抛 `DiagnosisMismatch`。**

```
for each leg in checks:  rederive(leg).actual === check.actual
if any differs → throw DiagnosisMismatch { leg, upstream, rederived }
```

**这是本系统唯一能自证「我没说错」的手段。** 若 `block` 漏了加点、或加点被双记，`final` 就错，重推导的腿就会与 15 的 `checks[].actual` 不符——**而这种配装缺陷本来不会崩、只会静默给出一个错误的判定**。

> **对不上时停，不是对不上时迁就。** 迁就上游会让机制注脚建立在错的 `final` 上；用重推导值覆盖上游又等于 R3 禁止的重算。两条路都错，所以**抛出**。

**R11 — 不持历史；允许已提交快照的只读差异。**

**R11a — 不持跨次诊断历史。** 每次诊断只看**这一次失败**的输入。它**不知道**上一次提交的配装，因此**不会**说「你改过了，但同一条腿还没过」。要这句话需要信封里存上一次诊断，记为 OQ1。

**R11b — 允许两份已提交快照的只读差异。** 本系统可以接收可选的 `currentBuild`，与 `build.block` 做**纯结构差异**，回答「你换了什么」。这是系统 8 的既有承诺（它把 17 列为「从不比较装备」的**唯一例外**），且**不是反事实**：它比较的是两个已经存在的值，不重跑判定、不产出替代配装。差异**不进** `Diagnosis` 的逐腿读数，只作为可选的旁注。

**R12 — 词汇表封闭，且与系统 4 的轴一致。**

`leg ∈ {'survival', 'ttk', 'heal'}`，**恰好三个值**，与系统 4 R6 的词汇表、系统 15 R5 的 `checks[]` 一字不差。

**不得新增第四条轴。** 系统 4 的剪影原则（art bible 原则二）是「Boss 的剪影就是考卷的题干」；诊断屏若说出剪影没表达的轴，就不是补充信息，而是**与剪影打架**。

> **概念第 183 行的第三句例句不在这个词汇表里，且不可实现；替换句也被退役。** 「杂兵淹没了你的随从」需要杂兵会死（随从**没有 HP、永不被攻击、不会死**）；「你选的姿态没有回答这面墙」需要姿态贡献为正（它恒 ≤ 0，见 R4）。两句话都不能由本系统产出。

### States and Transitions

**本系统没有状态。** 它是一次调用的一次转换，每次独立。

**唯一的「状态」是 `Diagnosis` 的几种形状**，由输入直接决定，彼此无转换：

| 输入 | 结果 | 腿数 | 谁消费 |
|---|---|---|---|
| `BossOutcome.passed = false` | `Diagnosis` 逐腿 | 1（`endurance`）或 3（`sustain`/`dual`） | 17 屏、25 vue-panels、21 标量 |
| `BossOutcome.passed = true` | **`null`**（E1） | 0 | — |
| 上游 `BuildError` | **抛出**（系统 15 拥有） | — | 错误通道 |
| 交叉校验不符 | **抛 `DiagnosisMismatch`** | — | 错误通道（降级见 OQ6） |
| `kind='run'` | **暂缓**（OQ4） | — | — |

**不变式**：`legs.length === legsFor(axis)`（boss）；`legs.every(l => l.actual ≠ undefined ∧ l.unit ≠ undefined)`；`notes ≤ 失败腿数`（每腿至多一个 `note` 对象）；`passed` 与上游逐位一致（R10）。

### Interactions with Other Systems

**上游（3 个，全部有 GDD）**：

| 系统 | 硬/软 | 本系统读什么 | 双向一致？ |
|---|---|---|---|
| **15** boss-build-check | **硬** | `BossOutcome.checks[]`（`leg/passed/actual/threshold/unit`）+ `BossDef` | ✅ 系统 15 第 605 行已列本系统为下游 |
| **6** combat-resolution | **硬** | `CombatOutcome` 的 `outcome`（区分败因）；`CombatInput`（归因用，X2） | ⚠ 系统 6 第 536 行只承诺 `outcome` + 两个累计量——本系统需要 `CombatInput`。记为 **X2** |
| **8** equipment-and-statblock | **硬** | `SubmittedBuild.block`；`compose()` 的语义（`block` 已含加点，见系统 5 第 289 行）；可选 `currentBuild`（R11b） | ✅ 系统 8 第 187/402 行已列本系统为下游 |

**上游（借用纯函数，不构成数据依赖）**：

| 系统 | 借用什么 | 为什么不算依赖 |
|---|---|---|
| **5** attributes-and-derived-stats | F1 伤害、F3 `effArmor`/`DR‰`/`hitTaken`、F4 `maxHp` | 本系统**不合成属性、不改公式**，只调用 |
| **14** companion-and-stances | `stanceModifiers(stance)` → 四个乘子 | 经 15 的 `SubmittedBuild.stance` 间接持有 |

**下游（未有完整消费者）**：

| 系统 | 硬/软 | 它读什么 | 状态 |
|---|---|---|---|
| **18** offline-simulation | **硬** | 无屏调用 `diagnose()`，把标量带进 `AbsenceOutcome.failedAxes` | ✅ GDD 已有 |
| **21** return-summary-panel | **硬** | **标量**：主轴 + 缺口 + 单位——**不读机制注脚** | ✅ GDD 与 `design/ux/return-summary.md` 已有 |
| **25** vue-panels | **硬** | 整张 `Diagnosis`（逐腿 + 注脚 + 单位） | ✗ 未设计 |
| **30** audio-state-cues | **软** | 「状态 4 已进入」这一布尔 | ✗ 未设计 |

**本系统要求上游做的（反向义务）**：15 的 `unit` 必须存在且正确；15 所有腿全量、不短路；15 的 `BuildError` 抛出、不伪装成 `passed:false`；6 的 `CombatOutcome` 累计量与时间线一致；8 的 `block` 已含加点；5 的 `hitTaken`/`effArmor` 只有一处实现。

**本系统要求下游做的**：21 只读标量（主轴 + 缺口 + 单位），不读注脚；25 不重算任何腿值、只渲染 `note.detail`；18 必须调用本系统，而不是自己判轴。

**本系统明确不做**：不判胜负（→ 15/6）、不组装属性（→ 5/8/12）、不改墙的数值（→ 4）、不记连败（→ 16）、不推进（→ 18）、不推荐装备（→ anti-pillar）、不渲染（→ 25/30）。

## Formulas

**全部字面量已在 Python 中复算（2026-12-11），整数逐位。**

### F1 — Boss 腿的推导

The leg derivation formula is defined as:

```
# 共用（整数运算；floorDiv/ceilDiv 见下）
final       = build.block                                   # 恒等：block 已含加点（15 F1）
playerPeriodMs = clamp(ceilDiv(10000, final.SPD), 200, 2000)          # 系统 5 F2
playerDamage   = max(1, final.POW − floorDiv(bossArmor × (1000 − clamp(PEN,0,900)), 1000))
                                                              # boss 战 PEN = 0（15 R4）→ max(1, POW − bossArmor)
maxHp       = final.HP × 10                                 # 系统 5 F4
sm          = stanceModifiers(build.stance)                 # 系统 14 F1

# survival 腿
effArmor    = max(0, floorDiv(final.VIT × (1000 − effectiveIncomingPEN), 1000))   # 系统 5 F3
DR          = min(750, floorDiv(1000 × effArmor, effArmor + 50))
hitTaken    = max(1, ceilDiv(bossDamage × (1000 − DR), 1000))                     # 系统 6 F3
localHit    = max(1, ceilDiv(hitTaken × (1000 − sm.interceptPermille), 1000))
enemyPeriod = max(1, ceilDiv(bossPeriodMs × sm.enemyPeriodPermille, 1000))
# 仅 dual：
effArmorC   = floorDiv(effArmor, 2)
DRc         = min(750, floorDiv(1000 × effArmorC, effArmorC + 50))
hitTakenC   = max(1, ceilDiv(bossDamage × (1000 − DRc), 1000))
localHitC   = max(1, ceilDiv(hitTakenC × (1000 − sm.interceptPermille), 1000))

W           = window(axis)                                  # 见下表
total       = floorDiv(W, enemyPeriod)
onsetMs     = (axis === 'dual' ? tuning.corrosionOnsetSec × 1000 : null)
pre         = onsetMs == null ? total : min(total, floorDiv(onsetMs, enemyPeriod))
post        = total − pre
survival.actual    = pre × localHit + (onsetMs == null ? 0 : post × localHitC)
survival.threshold = maxHp
survival.passed    = survival.actual < maxHp

# heal 腿（Boss 专属；companion 用 RAW，遵照 15 F3）
playerDpsMilli    = floorDiv(playerDamage × 1000000, playerPeriodMs)
companionDpsMilli = floorDiv(COMPANION_DAMAGE × 1000000, COMPANION_PERIOD)   # 无姿态乘子
netDpsMilli = playerDpsMilli + companionDpsMilli − healPerSec × 1000
heal.actual = netDpsMilli; threshold = 0; passed = netDpsMilli > 0

# ttk 腿（companion 用姿态乘子，遵照 15 F2）
companionDmg = floorDiv(COMPANION_DAMAGE × sm.companionDamagePermille, 1000)
net(T)  = floorDiv(T, playerPeriodMs) × playerDamage
        + floorDiv(T, COMPANION_PERIOD) × companionDmg
        − floorDiv(healPerSec × T, 1000)                    # ← 必须减回血
cap     = floorDiv(resolveTimeoutMs × tuning.ttkSearchCapPermille, 1000)   # =60 000 ms
ttk.actual = min{ T ∈ [0, cap] : net(T) ≥ bossHp }，无解则为 INFINITY
ttk.threshold = resolveTimeoutMs
ttk.passed = (ttk.actual === 'INFINITY') ? false : ttk.actual ≤ resolveTimeoutMs
```

**整数运算约定**：F1 里每个 `/` 都是整数除法；`floorDiv(a,b) = Math.floor(a/b)`，`ceilDiv(a,b) = Math.ceil(a/b)`（a,b 非负）。**不用 `Math.round`，不用浮点累加。**

**`Measure` 算术**（把 `'INFINITY'` 当成一个引入了无穷的整数域）：
```
sub(a,b) = a===INF ∧ b===INF ? 0 : a===INF ? INF : b===INF ? -INF : a − b
cmp(a,b) = a===INF ? (b===INF ? 0 : +1) : (b===INF ? -1 : a − b)
```

**变量：**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `final` | StatBlock | 1–200 每属性 | 系统 5 F5 | 恒等于 `block`（含加点） |
| `playerPeriodMs` | int | 200–2000 | calculated | 玩家攻击间隔 |
| `playerDamage` | int | ≥ 1 | calculated | 每击伤害（boss：PEN=0） |
| `maxHp` | int | ≥ 10 | calculated | 最大生命 |
| `sm.interceptPermille` | int | 0 / 400 | 系统 14 | 随从挡伤比例 |
| `sm.enemyPeriodPermille` | int | 1000 / 1600 | 系统 14 | 敌人攻击间隔乘子 |
| `sm.companionDamagePermille` | int | 800 / 1000 / 2500 | 系统 14 | 随从输出乘子（**只进 ttk 腿**） |
| `effectiveIncomingPEN` | int | 0–900 | 系统 4（若 X1 裁定）| 当前 = `incomingPEN`（`EFFECTIVE_PEN_IN_WALL=false`）|
| `effArmor` / `effArmorC` | int | 0–200 | calculated | 破甲后 / 腐蚀后有效护甲 |
| `DR` / `DRc` | int | 0–750 | calculated | 减伤千分比 |
| `hitTaken` / `hitTakenC` | int | ≥ 1 | 系统 6 F3 | 每击承伤 / 腐蚀后 |
| `localHit` / `localHitC` | int | ≥ 1 | calculated | 含姿态挡伤 |
| `enemyPeriod` | int | ≥ 200 | calculated | 含姿态乘子的敌人间隔 |
| `W` | int (ms) | 见窗口表 | calculated | 判定窗口 |
| `total` / `pre` / `post` | int | ≥ 0 | calculated | 总击数 / 腐蚀前 / 腐蚀后 |
| `hpTarget` | int | ≥ 0 | `bossDef.hp` | 击杀目标（endurance 为 0） |
| `netDpsMilli` | int | −999000 – 1016666 | calculated | 净输出（千分之一伤害/秒） |
| `companionDmg` | int | 0–25 | calculated | 每击随从伤害（含姿态） |
| `COMPANION_DAMAGE` | int | 10 | 系统 14 | 随从每击伤害 |
| `COMPANION_PERIOD` | int | 1500 | 系统 14 | 随从攻击间隔 |
| `healPerSec` | int | 0–120 | 系统 4 `BossDef` | Boss 每秒回血 |

**窗口 `W`（原样继承系统 15 R6）：**

| 墙 | `survival` 的 `W` |
|---|---|
| `endurance` | `resolveTimeoutSec × 1000` |
| `sustain` | `netTTKms`；`killable = false` 时退回 `resolveTimeoutSec × 1000` |
| `dual` | `resolveTimeoutSec × 1000`，含腐蚀 |

**Example（`duel 36/42/9/10/64` 打 Boss 5，`burst`）：**

```
final = block：VIT 10, HP 64, SPD 42, POW 36
effArmor = floor(10 × 300/1000) = 3；DR = floor(3000/53) = 56
hitTaken = ceil(30 × 944/1000) = 29
W = 30 000；enemyPeriod 1300；total = 23
survival = 23 × 29 = 667 ≥ 640   ✗（差 27）
PEN 中性化：effArmor 10 → DR 166 → hitTaken 26 → 23×26 = 598 < 640 ✅
```

**Example（`duel 36/42/9/10/64` 打 Boss 10，`burst`）：**

```
playerDamage = max(1, 36−12) = 24；playerPeriodMs = 239
heal：playerDps 100418 + companion 6666 − 120000 = −12916   ✗ heal（threshold 0）
ttk：companionDmg = floor(10×2500/1000) = 25；净率 = 24/239 + 25/1500 − 0.12 < 0
     → net(cap) < 1500 → ttk = INFINITY                     ✗ ttk
survival：hitTaken 12；W = 60 000（killable=false）→ 50 击；50 × 12 = 600 < 640 ✅
```

**Example（`duel` 的三腿一致性与 AC12 逐位相同，`burst`）。**

**Example（`hybrid 44/34/9/16/58` —— 5 元组，VIT 16 —— 打 Boss 15，`burst`）：**

```
effArmor = floor(16 × 600/1000) = 9；DR = floor(9000/59) = 152
hitTaken = ceil(20 × 848/1000) = 17；腐蚀后 effArmor 4 → DR 74 → hitTakenC 19
W = 40 000；total 30；pre 15；post 15
survival = 15×17 + 15×19 = 540 < 580   ✅ 通过
```

> **正确读法下 `hybrid` 打 Boss 15 是过的（540/580），与系统 4 的表格一致。** 旧文写 `hybrid 44/34/9/58`（漏了 VIT 一维、读成 VIT 9）才得到 585/580 判败——那是一个元组误读，不是系统 4 的算术错误，也不是一个可以拿去当例子的真实失败。**引此配装必须写全 5 个分量。**

**Example（`hybrid 44/34/9/16/58` 打 Boss 5，`burst`）：**

```
effArmor = floor(16 × 300/1000) = 4；DR = floor(4000/54) = 74
hitTaken = ceil(30 × 926/1000) = 28；23 × 28 = 644 ≥ 580   ✗（差 64）
PEN 中性化：effArmor 16 → DR 242 → hitTaken 23 → 23×23 = 529 < 580 ✅
contribution(enemyPen) = (644−580) − (529−580) = 64 − (−51) = 115
```

**Example（双轴墙见证 `30/50/8/21/52` 配装——POW/SPD/RES/VIT/HP 共 161 点——打 Boss 15，`burst`）：**

```
playerPeriodMs = 200；playerDamage = max(1, 30−9) = 21
survival：effArmor 12 → DR 193 → hitTaken 17；腐蚀后 effArmor 6 → DR 107 → hitTakenC 18
          total 30 / pre 15 / post 15 → 15×17 + 15×18 = 525 ≥ 520   ✗（差 5）
heal：105000 + 6666 − 100000 = 11666 > 0           ✅
ttk：companionDmg 25；解 net(T) ≥ 400 → 19 500 ≤ 40 000 ms   ✅
```

**这条腿同时被破甲与腐蚀拖累**（F2 量出 45 / 15），且**两者各自移除都能让你通过**——这是 OQ3 那个「双机制同时在坑你」教训的正确载体。旧版用 `hybrid` 承载它，但 `hybrid` 在这面墙上是过的，承载不了。

### F2 — 机制份额（中性化重算，按**缺口**计）

The mechanism contribution formula is defined as:

```
legGap(leg)          = direction-normalised 缺口，失败方向为正
legContribution(leg,m) = legGap(leg | m 原样) − legGap(leg | m 置为中性)
```

`legGap`（有符号，> 0 表示该腿在失败方向上差这么多）：
```
survival:  actual − threshold            （伤害）
heal:      threshold − actual = −netDpsMilli   （毫‰/s）
ttk:       actual − threshold            （毫秒）；INFINITY 时为 INFINITY
```

**份额以缺口为单位，不以 `actual` 为单位。** 原因是符号：`survival` 的 `actual` **越小越好**，`ttk` 的 `actual` **越大越差**。用缺口差后，`contribution > 0` **在每一条腿上都统一表示「该机制扩大了缺口」**。

**Variables：**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `leg` | enum | `survival`/`ttk`/`heal` | 本系统 | 被归因的腿 |
| `m` | enum | 见 R4 表 | 本系统 | 被中性化的机制 |
| `legGap` | Measure | −∞ – ∞ | F4 | 该腿的有符号缺口 |
| `contribution` | Measure | −2×10⁷ – 2×10⁷ | calculated | 该机制占用的缺口 |

**Output Range:** 每对 `(leg, m)` 一个带符号值；同一腿的全部 `contribution` **不可相加**（R4 的论证）。

**Example（双轴见证 `30/50/8/21/52` 打 Boss 15，`survival`，Python 复算）：**

```
原样（PEN 400，腐蚀）   525   gap = +5
enemyPen 中性化（PEN 0） 480   gap = −40      → contribution(enemyPen) = 5 − (−40) = +45
corrosion 中性化        510   gap = −10      → contribution(corrosion) = 5 − (−10) = +15
```

**两者各自都足以翻转**（中性化后 480 < 520、510 < 520 都通过）。R7 报 headline = `enemyPen`（45 > 15），`coFaultCount = 1`，屏上写「另有 1 项也足以让此腿通过」。

> **贡献大于缺口本身是正确的读数。** 旧版在 `duel` 打 Boss 5 上见过 27 点缺口、破甲 69 点——因为破甲之外还有别的机制在帮忙（counter-contribution）。取 headline 不受影响。

**Example（真正无注脚：`40/40/20/1/60` 打 Boss 5，`burst`）：**

```
VIT 1 → effArmor 0 → hitTaken 30；W 30 000 → 23 击 → 690 ≥ 600   ✗（差 90）
所有机制中性化后仍是 690（VIT 1 本就没有护甲，破甲对它无效）→ positive = ∅ → note = null
```

屏上只有一句：**「承受差 90」**，没有注脚。这是诚实的：**没有机制在坑你，就是原始血量不够。** 玩家该加的是 `HP` 或 `VIT`。

### F3 — 注脚选择

The note selection formula is defined as:

```
for l in failedLegs:
    sufficient = activeMechanisms(l).filter(m => rederiveLeg(l, m).passed)
    if sufficient non-empty:
        l.note = sufficient.maxBy(contribution); l.note.coFaultCount = sufficient.length − 1
    else:
        positive = activeMechanisms(l).filter(m => contribution(l,m) > 0)
        l.note = positive.isEmpty ? null : { maxBy: positive, coFaultCount: 0 }
```

**不变量**：注脚**永不出现在通过的腿上**；`note.contribution` **恒 > 0**；每腿至多一个 `note` 对象（`NOTE_COUNT_PER_LEG = 1`），共同致因由 `coFaultCount` 表达。平手时按 R4 表的**固定机制次序**取第一个（确定性）。

### F4 — 标量投影（给系统 21）

The scalar projection formula is defined as:

```
scalar = {
  kind: 'boss',
  axes: failedLegs.map(l => l.leg),   # 有序，按 legsFor(axis) 的次序
  axis: axes[0] ?? null,              # 主轴 = 第一个失败腿
  gap:  axes.isEmpty ? 0 : legGap(axes[0]),   # 主轴自己的缺口，不是跨单位最大值
  unit: axes.isEmpty ? null : unitOf(axes[0])
}
```

> **旧版 `gap = max over failedLegs |actual − threshold|` 是错的**：它把 `damage`、`ms`、`milli‰/s` 三种单位放进同一个 `max`，于是可能「点名一条轴、印出另一条轴的数」。正确做法是**主轴 + 它自己的缺口 + 它的单位**——数字永远属于被点名的轴。

**方向归一化**（`legGap` 已定义，此处复述）：

| 腿 | 缺口 |
|---|---|
| `survival` | `actual − threshold`（伤害） |
| `heal` | `threshold − actual = −netDpsMilli`（毫‰/s）；`netDpsMilli = 0` 时缺口为 0 但**仍判败**（15 E2 平局判墙） |
| `ttk` | `actual − threshold`（毫秒）；`INFINITY` 时为 `INFINITY` |

**Example:** `duel` 打 Boss 10 → `axes = ['heal','ttk']`，`axis = 'heal'`，`gap = 12916`，`unit = 'milli‰/s'`。`survival` 不在 `axes` 里——这正是「你不是站不住」的数据形式。

> **21 只读 `axes` / `axis` / `gap` / `unit`，不读 `notes`。** 结算面板必须给**标量**；逐腿的机制注脚是 25 的表格。缺口被消费时**必须带上 `unit`**。

### F5 — 交叉校验

The cross-check formula is defined as:

```
for each leg in checks:
    if rederive(leg).actual !== check.actual:
        throw DiagnosisMismatch { leg, upstream: check.actual, rederived: rederive(leg).actual }
```

**Example:** 若系统 8 的 `block` 漏了一次加点，`final.SPD` 偏低 → `playerPeriodMs` 偏高 → `ttk.actual` 与上游不符 → 抛 `DiagnosisMismatch { leg: 'ttk', upstream: 12000, rederived: 13500 }`。

> **整数逐位相等，不容忍浮点误差。** 全部公式都是整数运算（系统 4 F6 的裁定），所以「逐位相等」是可实现的。

**Invariants:** 校验在**任何输出产生之前**完成；抛错时不返回 `Diagnosis`（R9）。校验只针对 boss 腿（run 暂缓，OQ4）。

## Edge Cases

### E1 — 赢了不产生诊断
**若 `BossOutcome.passed === true`**：返回 `null`，不返回一个空 `Diagnosis`。成功没有「缺口」可报（art bible 状态 4 是**失败**状态）。

### E2 — 所有机制都在帮忙，仍然失败
**若每条失败腿的 `positive` 集合都为空**：`note = null`，只报 `actual / threshold`。这是**最常见的诚实结果**（`40/40/20/1/60` 打 Boss 5，F2 已复算）。

### E3 — `INFINITY` 腿参与 `gap` 与 `note`
**若 `ttk.actual === INFINITY`**：`gap = INFINITY`。`ttk` 腿的机制集是 `{bossHeal, companion}`。`bossHeal` 中性化后若变有限则 `contribution = INFINITY`（`sub(INF, finite) = INF`），成为 headline；否则看 `companion`。两处 `INFINITY − INFINITY` 定义为 0，不参与 `maxBy`。

### E4 — `permastunned` 是数据错误（run 暂缓）
**若将来 `kind='run'` 恢复**：`outcome === 'permastunned'` 返回 `{kind:'config-error', legs:[]}`，不带任何腿、不进 21 标量。系统 6 的 E6 说它是数据错误；**没有配装能修好它**。当前 run 暂缓，此路径不在 MVP 中被调用；系统 4 的加载期应直接拒绝 `stunMs_base ≥ periodMs` 的敌人行。

### E5 — 零伤害的边界
**若 `playerDamage === 1` 且 `bossArmor` 极高**：`ttk` 仍可计算（`max(1, …)` 保证每击至少 1），不会除零。**若 `COMPANION_DAMAGE === 0`**：`companion` 机制不在场，`activeMechanisms` 不含它。

### E6 — 两条腿同时失败，注脚仍各自至多一条
**若 `heal` 与 `ttk` 双败**（如 `24/10/54/21/52` 打 Boss 15：heal −68334、ttk INFINITY）：两条腿**各自**选自己的注脚（每腿 1 个 `note` 对象），不是全诊断只 1 个。

### E7 — 交叉校验在阈值边界上只差 1
**若重推导与上游差 1**：**仍然抛 `DiagnosisMismatch`**，不设容差。系统 4 F6 的裁定是「全部整数运算、边界写死」，所以 1 的差是**两处实现不一致**。

### E8 — 判定窗口为 0
**若 `resolveTimeoutSec = 0`**：`W = 0`，`total = 0`，`survival.actual = 0`，该腿恒过。这是数据错误（系统 4 的 `BossDef` 加载期应当拒绝），本系统**不夹紧**——夹紧会掩盖数据缺陷。

### E9 — 姿态未定义
**若 `build.stance` 不在 `['guard','burst','disrupt']`**：抛 `StanceError { code:'invalid-stance' }`。系统 14 的 R1 与系统 15 的 E8 已各拦一道，本系统是第三道。**不默认成 `guard`**。

### E10 — 腐蚀窗口短于 `onset`
**若 `W < onsetMs`**：`pre = total`、`post = 0`，`corrosion` 机制不在场。普通层 band 2 的短战斗与此同理（run 暂缓）。

### E11 — 敌人血量 ≤ 0（run 暂缓）
Boss 墙中 `hp = 0` 表示 `endurance`（不可击杀），由 `axis` 分流，不走 `ttk`（15 E1）。普通层 `enemy.hp ≤ 0` 的处理随 run 暂缓。

### E12 — 同一输入调用两次
**若同一 `DiagnosisInput` 调用两次**：返回**深度相等**的 `Diagnosis`。无缓存、无状态、无时钟。

### E13 — 普通层 `retreat` 时 `ttk` 也败（run 暂缓）
随 run 暂缓；规则保留：`retreat` 只说明「你先死了」，`ttk` 腿照算，双败时两条腿都报。

### E14 — 机制中性化后腿从败变过
**若某机制中性化后该腿 `gap < 0`**：这很常见（`duel` 打 Boss 5 移除破甲即 598 < 640）。它意味着**这一条机制独占全部缺口**，`contribution` 会大于原缺口本身。这是正确读数，不是错误：破甲之外还有别的机制在帮忙（counter-contribution）。取 headline 不受影响。

## Dependencies

### 上游

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **15** boss-build-check | **硬** | `BossOutcome.checks[]`（`leg/passed/actual/threshold/unit`）、`BossDef` | ✅ 系统 15 第 605 行已列本系统为下游 |
| **6** combat-resolution | **硬** | `CombatOutcome.outcome`（区分败因）；`CombatInput`（归因用） | ⚠ 系统 6 第 536 行只承诺 `outcome` + 两个累计量。记为 **X2** |
| **8** equipment-and-statblock | **硬** | `SubmittedBuild.block`（已含加点）；可选 `currentBuild` | ✅ 系统 8 第 187/402 行已列本系统为下游 |
| **5** attributes-and-derived-stats | 借用（非数据依赖） | F1 / F3 / F4 纯函数 | ✅ 公开纯函数 |
| **14** companion-and-stances | 借用（经 15 的 `SubmittedBuild.stance`） | `stanceModifiers()` 四个乘子 | ⚠ 系统 14 的 `enemyPenReduction` 系统 15 未消费。记为 **X1** |

### 下游

| 系统 | 硬/软 | 它读什么 | 本系统的反向义务 |
|---|---|---|---|
| **18** offline-simulation | **硬** | 无屏调用 `diagnose()` | `Diagnosis` 必须可序列化、无 DOM 依赖 |
| **21** return-summary-panel | **硬** | 仅 `axes` / `axis` / `gap` / `unit`（F4） | 标量形状稳定，带单位 |
| **25** vue-panels | **硬** | 整张 `Diagnosis` | 腿数组有序，注脚含 `detail` 载荷 |
| **30** audio-state-cues | **软** | 「状态 4 已进入」这一布尔 | 不提供逐腿音频触发 |

### 本系统施加给上游的义务

| 义务 | 若未履行 |
|---|---|
| 15：`checks[].unit` 存在且正确 | 本系统无法转出单位 |
| 15：所有腿全量、不短路 | R6 失效 |
| 15：`BuildError` 抛出、不伪装成 `passed:false` | 一次存档缺陷会被诊断成一次失败 |
| 6：`CombatOutcome` 的累计量与时间线一致 | `ttk` 归因建立在错的量上，R10 会抛 |
| 8：`block` 已含加点 | R10 抛 `DiagnosisMismatch`（**这是它该做的**） |
| 14：`stanceModifiers` 单一实现 | 两处实现 → 两套归因 → 诊断与判定分叉 |

### 本系统明确不做

不判胜负（→ 15/6）、不组装属性（→ 5/8/12）、不改墙的数值（→ 4）、不记连败（→ 16）、不推进（→ 18）、不推荐装备或姿态（→ anti-pillar）、不渲染（→ 25/30）、不持跨次历史（R11a；允许 R11b 的只读差异）。

## Tuning Knobs

**本系统几乎不拥有旋钮——这是它作为「测量仪器」的属性。** 影响数值的东西全在上游；本系统唯一可调的是**归因的呈现选择**，都不改变任何判定。

| 旋钮 | 当前值 | 来源 | 安全范围 | 改动的后果 |
|---|---|---|---|---|
| `NOTE_COUNT_PER_LEG` | **1** | constant | **只能为 1** | headline 机制只有一个；共同致因由 `coFaultCount` 一行文字表达，不增加注脚对象 |
| `ATTRIBUTION_TOLERANCE` | **0** | constant | **只能为 0** | 容差 > 0 会放过两处实现不一致，R10 失去意义 |
| `EFFECTIVE_PEN_IN_WALL` | **false** | constant（待裁定，见 X1） | `false` / `true` | 若为 `true`，本系统按系统 14 R3 削破甲，**与系统 15 当前实现不符**，每次扰敌打 PEN 墙都会抛 `DiagnosisMismatch` |

**为什么 `NOTE_COUNT_PER_LEG` 与 `ATTRIBUTION_TOLERANCE` 是写死的常量而非「可调参数」**：它们是**本系统的定义**，不是平衡值。

**不属于本系统的旋钮（指向，不复制）**：`POINT_VALUE`、`STANCE_DEFS`、`COMPANION_DAMAGE`、`COMPANION_PERIOD`（系统 12/14）；`ARMOR_K`、`ARMOR_CAP`、`HP_PER_POINT`、`PEN_CAP`（系统 5）；`incomingPEN`、`healPerSec`、`resolveTimeoutSec`、`axis`（系统 4）；`TTK_SEARCH_CAP_PERMILLE`（系统 15，必须与 `tuning.ttkSearchCapPermille` 相等）；`CORROSION_ONSET_SEC`（系统 4/6，必须与 `tuning.corrosionOnsetSec` 相等）。

> **`EFFECTIVE_PEN_IN_WALL` 是本 GDD 里唯一一个「等别人修」的旋钮。** 在那之前它必须停在 `false`（跟随 15 的现状），否则 R10 会天天抛错。见 X1。

## Visual/Audio Requirements

**本系统不渲染任何东西**——它是纯函数。但它是 art bible **状态 4** 的数据来源，所以这里给的是**给 25 的约束**。

**art bible 原则二**：屏上出现的每一条轴，剪影必须**已经表达过**——本系统只输出三值，**不新增第四条轴**（R12）。

**art bible §2.3 状态 4**：世界完全静止、前置**非颜色标记**。因此：

| 视觉要求 | 来源 |
|---|---|
| 每条轴一行，读数与阈值**等宽数字、右对齐** | §2.3 状态 4「像读数」 |
| 失败标记用 **`✕`**、通过标记用 **`✓`**，两者都出现（不只标失败） | §4.6 色盲安全表（`✕`/`✓` + 分组） |
| 标记**前置**（`✕ survival …`），不是后置 | §2.3 状态 4 |
| **失败腿与通过腿分组**（`未通过` 组在前、`通过` 组在后），不是一个裸排序 | §4.6「失败轴永远在未通过分组内」 |
| 机制注脚用**小一号正文色**（≥14px），不用强调色 | §4.2 UI 色板分岔规则、§7.1 字号 |
| **禁止**：满屏红、抖动、扫描、呼吸、粒子、逐腿揭示 | §1「拒绝的三件事」+ §2.1 |

**音频**：状态 4 是零运动状态。系统 30 给**一声状态提示**，表示「进入诊断屏且有失败轴」；art bible §4.6 要求「Boss 失败轴」有一条**非视觉回执**，因此这一声可经 `audio-director` 裁定是否再编码「哪一条轴」。**不得**有逐腿打击音。

> **一条给 art 的约束。** 机制注脚在 1280px 基准上每腿 ≤ 1 行；在 380px 手机上可到 2 行，靠悬挂缩进保持腿-注脚关联。**若某腿注脚超长，是文案要精简，不是 `argmax` 选错。**

## Game Feel

**`Gameplay` 类别要求本节，但它在这里的内容是「反 Game Feel」。**

**唯一可感知的时序属性**：`diagnose()` 必须在**一帧（16 ms）内算完**。计算量最坏约：3 腿 × 6 机制 × 一次二分（约 21 次 `net()` 求值）≈ **1 500–2 500 次整数运算**——远低于一帧预算。真正的算法风险不是次数，而是**求解上限**（F1 的 `cap` 与 `TTK_SEARCH_CAP_PERMILLE` 必须存在，否则回血 > 输出时二分不收敛）。

**必须避免的三种「手感」**：延迟出现（读数必须与屏同时出现）、数字滚动/计数动画、逐腿揭示（把「同时读三行」拆成仪式）。

> **零运动的含义是零运动。** 状态 4 是本作唯一把**功能性运动也停掉**的状态。所以本系统不提供任何「依次点亮」。

## UI Requirements

| 消费者 | 读什么 | 显示什么 |
|---|---|---|
| **25** vue-panels | 整张 `Diagnosis` | 逐腿读数 + 注脚（读 `note.detail`，不重算） |
| **21** return-summary-panel | `axes` / `axis` / `gap` / `unit` | **一个标量**：主轴 + 它自己的缺口 + 单位 |
| **30** audio-state-cues | 「已进入状态 4」 | 一声状态提示（§4.6 回执） |

**必须做到**：

1. **失败腿与通过腿都显示**（分组，失败组在前，通过组在后），不隐藏通过腿。
2. **同时显示 `actual` 与 `threshold`**，不是只显示差额。
3. **显示单位**；三条腿单位不同（`damage` / `ms` / `milli‰/s`）。显示格式（比率→百分比、ms→秒）归 UX，但不得丢量纲。
4. **`INFINITY` 显示成「打不死」**，不是一个大数字。
5. **腿标签用中文**（防御 / 输出 / 续航），**不显示枚举 token** `survival/ttk/heal`。标签表归 25，与 `return-summary.md` 一致。

**禁止**：

1. **不得给出「建议换什么」**。
2. **不得只显示一条腿**（短路式显示）。
3. **不得把 `BuildError` / `DiagnosisMismatch` 显示成一次战败**（降级见 OQ6）。
4. **不得显示 `consecutiveBossLosses` 的裸数字**（那是系统 16）。

> **注脚是描述，不是建议。** 「破甲 400‰ 把有效护甲 12 削到 7」是描述；「换一件带破甲抗性的装备」是建议——本系统永远不会产生后者。

> **📌 UX Flag — failure-diagnosis**: This system drives art bible state 4. Before writing epics, produce/confirm a UX spec for the diagnosis screen: leg labels, note templates per mechanism, display formatters (percent, seconds), the error/degrade states, the exit action (one button / Esc), and the accessibility floor (14px minimum, 200% zoom, DOM order = visual order, `aria-label` on `✕`/`✓`). Stories touching this UI cite `design/ux/[screen].md`, not this GDD directly.

## Cross-References

### 本设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `companion-and-stances.md` R3 **与** `boss-build-check.md` F4 | 扰敌的 `enemyPenReduction = 900` 没有被墙的判定消费。需系统 15 裁定：消费它，还是让 14 的 R3 不再声称它影响墙 | ❌ **未落** |
| **X2** | `combat-resolution.md` 第 536 行的下游承诺 | 系统 6 只承诺 `outcome` + `damageDealt`/`damageTaken`；归因还需要 **`CombatInput` 可被重构**。补一句即可 | ❌ **未落** |
| **X3** | `boss-build-check.md` 第 54 / 466 行 | **`hybrid` 配装写成 4 元组 `44/34/9/58`，漏 VIT 一维**（应为 `44/34/9/16/58`）。连带其 X1/OQ1 把「585/580」当成系统 4 的算术错误——实为元组误读，`hybrid` 打 Boss 15 是 540/580 通过的。需系统 15 更正字面量并撤回 OQ1/X1 | ❌ **未落** |
| **X4** | `game-concept.md` 第 183 行、`companion-and-stances.md`、`return-summary-panel.md` | 第三句例句「杂兵淹没了你的随从」**不可实现**；拟替换句「你选的姿态没有回答这面墙」**结构上不可产生**（姿态贡献恒 ≤ 0）。两句一并退役，三处承诺需一起撤回 | ❌ **未落** |
| **X5** | `combat-resolution.md` AC24 / AC25 | `COMPANION_DAMAGE 3 → 10` 让这两条 AC 失效（本系统复算时发现） | ❌ **未落** |
| **X6** | `combat-resolution.md` R3 | `CombatOutcome` 没有 `hits` 字段（是 `playerHits`/`companionHits`/`enemyHits`）；本系统早期引用有误，已更正 | ✅ 本系统已改 |
| **X7** | `boss-build-check.md` F2 / F3 | **15 自身不一致**：F2（`netTTK`）对随从乘姿态，F3（`healLeg`）不乘。本系统必须**逐腿镜像**这一不对称才能过 R10。根治需 15 裁定，或让 14 停止把姿态喂进 heal 腿 | ❌ **未落** |
| **X8** | `equipment-and-statblock.md` 第 187/402/511/524 行 | 系统 8 承诺 17 对比 `submittedBuild` 与 `currentBuild`——本系统 R11b 已允许（只读差异）。需 8 确认口径一致 | ⚠ 部分 |
| **X9** | `systems-index.md` 第 61 / 301 行 | 17 的 Status 改为 `In Review`（本次评审结论） | ✅ **已落** 2026-12-11 |

### 本系统引用的其他文档的数值

| 文档 | 章节 / 行 | 引用的内容 |
|---|---|---|
| `boss-build-check.md` | R5 / F5 | `checks[]` 形状与三腿集合 ← R2 / R3 / R5 |
| `boss-build-check.md` | R6 / F4 | `survival` 窗口按 `axis` 取 ← F1 |
| `boss-build-check.md` | 605 | 15 已把 17 列为下游 ← Dependencies |
| `boss-build-check.md` | 260 | 「17 只用 `checks[]`，不重算」 ← R3 |
| `boss-build-check.md` | 433–434 | 墙的 `survival` 只用 intercept 与 period ← X1 |
| `combat-resolution.md` | R3 / R5 | `CombatOutcome` 四值 ← R8（run 暂缓） |
| `combat-resolution.md` | 536 | 6 已把 17 列为下游（只承诺两个累计量） ← X2 |
| `combat-resolution.md` | E6 | `permastunned` 是数据错误 ← E4 |
| `attributes-and-derived-stats.md` | F1 / F3 / F4 | `playerDamage`、`effArmor`/`DR‰`/`hitTaken`、`maxHp` ← F1 |
| `attributes-and-derived-stats.md` | 289 | `Σflat` 已折入加点 ← R10 / F1 |
| `attribute-points-and-respec.md` | `POINT_VALUE = 1` | 加点值（仅诊断展示用；已折进 `block.flat`） ← F1 |
| `companion-and-stances.md` | R2 / R3 / F1 | `STANCE_DEFS`、`enemyPenReduction` ← F1 / X1 |
| `equipment-and-statblock.md` | 105 / 107 | `submittedBuild` 的冻结语义 ← R2 / R11b |
| `floor-and-boss-definitions.md` | R6 / R7 | `axis` 与 `checks[]` 映射 ← R12 / F1 |
| `floor-and-boss-definitions.md` | 390–395 | 161 点配装表（5 元组，`hybrid` = 44/34/9/16/58） ← F1 / X3 |
| `game-concept.md` | 183 | 三句诊断例句（第三句退役） ← X4 |
| `game-concept.md` | 588 | 结算面板必须给标量 ← F4 |
| `game-concept.md` | 623 | 成功阈值 3 ← Overview |
| `design/art/art-bible.md` | §2.3 状态 4 | 「诊断屏是测量仪器——仪器不愤怒」 ← Visual/Audio |
| `design/art/art-bible.md` | §1 原则二 | 剪影 = 题干，不得出现剪影没表达的轴 ← R12 |
| `design/art/art-bible.md` | §4.6 | `✕`/`✓` + 分组；失败轴需声音回执 ← Visual/Audio / UI |
| `design/ux/return-summary.md` | 标量行 | 结算面板的标量措辞 ← F4 / 21 |

### 四条必须写清的澄清

**① 本系统不判、只读。** `passed` 引用上游（R3）；重推导只用于机制份额与自检，且必须与上游逐位相等（R10）。

**② 「归因」与「反事实」的分界**：中性化**同一条腿里的一个机制**并重算这条腿，是归因；替换**配装**并重算胜负，是反事实（anti-pillar 禁止）。R11b 的只读差异比较两份**已存在**的配装，不是反事实。

**③ 机制份额不可相加。** `hitTaken` 是 `ceil` 的结果，机制之间非线性。本系统每腿只报一个 headline 机制（+ 共同致因计数），从不求和。

**④ 本系统不持跨次历史。** 它不知道上一次提交的配装，因此不会说「你改过但同一条腿还不过」。要这句话需要信封里存上一次诊断（OQ1）。R11b 只比当前两份内存快照，不提供跨次记忆。

## Acceptance Criteria

每条都能被 QA 独立验证：给定输入，断言输出。**所有字面量已在 Python 中复算（2026-12-11）。**

### A 组 — 纯函数与契约（R1、R3、R9）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `src/**/failure-diagnosis/**` 中 `Math.random` 出现 0 次 | `grep -R 'Math\.random'` |
| **AC2** | 同上，`Date.now` / `performance.now` / `new Date(` 出现 0 次 | `grep` |
| **AC3** | 同一 `DiagnosisInput` 调用两次，返回深度相等的 `Diagnosis`，且输入对象未被修改 | 纯度 + `toEqual` |
| **AC4** | 诊断模块**不导入** `resolveBoss`；运行 `diagnose` 期间 `resolveBoss` 桩零调用 | 导入图 + 桩 |
| **AC5** | `diagnosis.legs[i].passed === outcome.checks[i].passed`（逐位） | 对照 |
| **AC6** | 源码中不存在 `consecutiveBossLosses` 的读写 | `grep` |

### B 组 — Boss 5（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC7** | `duel 36/42/9/10/64`（`burst`）打 Boss 5 → `survival.actual === 667` | 字面量 |
| **AC8** | 同上 → `survival.threshold === 640`、`passed === false` | 字面量 |
| **AC9** | 同上，经 `rederiveLeg(input,'survival','enemyPen')` → `actual === 598`、`passed === true` | 公开纯函数 |
| **AC10** | 同上 → `diagnosis.legs.length === 1` | 计数 |
| **AC11** | Boss 5 的诊断中不存在 `ttk` 或 `heal` 腿 | 集合 |

### C 组 — Boss 10（F1）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC12** | `duel 36/42/9/10/64`（`burst`）打 Boss 10 → `heal.actual === -12916` | 字面量（heal 腿用 RAW companion，与 15 F3 一致） |
| **AC13** | 同上 → `ttk.actual === 'INFINITY'` | 哨兵 |
| **AC14** | 同上 → `survival.actual === 600`、`passed === true` | 字面量 |
| **AC15** | 同上 → `axes === ['heal','ttk']`（`survival` 不在其中） | 字面量（`legsFor` 次序） |

### D 组 — Boss 15 / 双轴机制份额（F1、F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC16** | `hybrid 44/34/9/16/58`（`burst`）打 Boss 15 → `survival.actual === 540`、`threshold === 580`、`passed === true` → `diagnose` 返回 `null` | 字面量（5 元组；旧 585/580 是元组误读） |
| **AC17** | 见证 `30/50/8/21/52`（`burst`）打 Boss 15 → `survival.actual === 525`、`threshold === 520`、`passed === false` | 字面量 |
| **AC18** | 同上，`rederiveLeg(...,'enemyPen')` → `actual === 480`；`rederiveLeg(...,'corrosion')` → `actual === 510` | 公开纯函数 |
| **AC19** | 同上 → `legContribution('enemyPen') === 45`、`legContribution('corrosion') === 15` | 字面量 |
| **AC20** | 同上 → 注脚 headline 为 `enemyPen`（45 > 15）、`coFaultCount === 1`；`detail` 的 `effArmorBefore === 12`、`effArmorAfter === 21`、`drBefore === 193`、`drAfter === 295`、`hitBefore === 17`、`hitAfter === 15` | 字面量（读 `note.detail`） |
| **AC21** | `duel`（`burst`）打 Boss 5 → `legContribution('stanceIntercept') === 0` | 字面量（贡献相对**提交的输入**） |
| **AC21b** | 同一配装改提交 `guard`，经 `legContribution` 直接调用 → `legContribution('stanceIntercept') === -253`（−226 − 27） | 公开纯函数（不经过 `diagnose`，因 guard 下 Boss 5 通过） |

### E 组 — 注脚选择（F3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC22** | `40/40/20/1/60`（`burst`）打 Boss 5 → `survival.actual === 690`、`note === null`（无机制在坑你） | 字面量 |
| **AC23** | 通过的腿上恒无注脚：`legs.filter(l => l.passed).every(l => l.note === null)` | 不变式 |
| **AC24** | 任一 `note.contribution` 恒 > 0 | 不变式 |
| **AC25** | 每条腿至多 1 个 `note` 对象：`legs.filter(l => l.note).length <= failedCount` 且 `legs.every(l => l.note === null || typeof l.note === 'object')` | 计数 |
| **AC26** | `24/10/54/21/52`（`burst`）打 Boss 15 → `heal` 与 `ttk` 双败，各自独立选注脚：`heal.note.mechanism === 'bossHeal'`（中性化后 21666 > 0，翻转）；`ttk.note.mechanism === 'bossHeal'`（中性化后 13 500 ms ≤ 40 000） | 构造用例（E6） |

### F 组 — run 暂缓（OQ4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC27** | `DiagnosisInput` 当前只接受 `kind:'boss'`；传入 `kind:'run'` 在类型层被拒绝 | 类型检查（`@ts-expect-error`） |
| **AC28** | `toScalar(null) === null`；`toScalar(configError)` 在当前版本不可构造（run 暂缓），规则保留于 E4 | 字面量 |
| **AC29** | *（Deferred）* 普通层 `retreat` 的逐腿诊断——随 run 恢复时补齐字面量 | 待 OQ4 |
| **AC30** | *（Deferred）* 普通层双败 `axes` 顺序——随 run 恢复 | 待 OQ4 |
| **AC31** | Boss 通过（`hybrid`@B15 或任意过墙）→ `diagnose` 返回 `null`，不返回空 `Diagnosis` | 字面量（E1） |

### G 组 — 标量投影（F4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC32** | `duel` 打 Boss 10 → `scalar.axes === ['heal','ttk']`、`scalar.axis === 'heal'`、`scalar.gap === 12916`、`scalar.unit === 'milli‰/s'` | 字面量（主轴 + 它自己的缺口） |
| **AC33** | `duel` 打 Boss 5 → `scalar.axis === 'survival'`、`scalar.gap === 27`、`scalar.unit === 'damage'` | 字面量 |
| **AC34** | `scalar` 不含任何机制名（注脚不进 21），且 `gap` 必带 `unit` | 结构断言 |

### H 组 — 交叉校验（R10、F5）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC35** | 注入一份 `block.flat.POW = 0` 的配装 → 抛 `DiagnosisMismatch`，错误对象带 `{leg, upstream, rederived}` | 注入 |
| **AC36** | 重推导与上游差 1 → **仍抛**（容差 0） | 注入 |
| **AC37** | `expect(() => diagnose(bad)).toThrow(DiagnosisMismatch)`，且未逃逸部分对象、未改 `GameState` | 断言 |
| **AC38** | `BuildError` 由系统 15 抛出；本系统不捕获、不转换（测试在调用层，不经 `diagnose`） | 调用层测试 |

### I 组 — 呈现与建筑（UI、Visual/Audio）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC39** | 每条腿都带 `unit`，取值 ⊆ `{'damage','ms','milli‰/s'}` | 集合 |
| **AC40** | 腿的顺序恒为系统 15 `legsFor(axis)` 的次序：`endurance → [survival]`，`sustain`/`dual` → `[heal, ttk, survival]` | 排序 |
| **AC41** | 源码中不存在 DOM / Phaser / Vue 导入 | 导入图 |
| **AC42** | `diagnose()` 在 4 组最坏输入上的单次耗时 < 16 ms（记录基准，非阻塞） | 性能 |

### 明确不被验收的东西

| 不做 | 理由 |
|---|---|
| 判定胜负 | 归 15 / 6（R3） |
| 墙的数值 | 归 4 |
| 姿态的参数 / 姿态诊断 | 归 14；姿态贡献恒 ≤ 0（R4） |
| 连败计数 | 归 16 |
| 跨次历史 | R11a，OQ1 |
| 反事实「换装会不会过」 | anti-pillar，R9 |
| 普通层逐腿诊断 | run 暂缓（OQ4） |

> **AC7–AC9 与 AC17–AC20 是本系统最重要的两组。** 前者是「读数准 + 破甲翻转判定」；后者是「双机制各自足以翻转，且共同致因被如实标出」。

## Open Questions

| # | 问题 | 阻塞什么 | 何时能答 |
|---|---|---|---|
| **OQ1** | **诊断不知道上一次提交的配装**（R11a）。因此它无法说「你改了，但同一条腿还差 27」。要这句话需要信封里存上一次诊断，归系统 8 / 1。**R11b 已解决「你换了什么」这一半**（只读差异），但「同一条腿还差」仍需历史。 | 停滞期诊断的说服力 | 系统 8 或 1 的下一次修订 |
| **OQ2** | **扰敌的 `enemyPenReduction` 在墙上到底算不算**（X1）。若裁定「算」，`EFFECTIVE_PEN_IN_WALL` 改 `true`，15 的墙判定与 14 的覆盖率表都要重算。 | 姿态归因（当前本就不产出姿态注脚，影响限于数值） | 系统 15 复审时 |
| **OQ3** | **`NOTE_COUNT_PER_LEG = 1` 是否够**（用户裁定 2026-12-10，本轮改为「充分因 + `coFaultCount`」）。见证 `30/50/8/21/52` 同时被破甲（45）与腐蚀（15）拖累；现在 headline 报破甲、并以「另有 1 项也足以通过」如实标出腐蚀。Stage A 需验证测试者能否据此说出「两条机制都在坑我」。 | 注脚密度 | Stage A |
| **OQ4** | **`kind='run'` 是否恢复。** 当前**无生产调用者**（系统 18 只在 Boss 判败时调；系统 10 从不为普通层失败暂停），且其公式不能与系统 6 逐位对齐（无 stance、需 `effAtkPeriod`、无逐腿 `actual`、窗口未定义）。要么接上消费者（25 在连续普通层失败时），要么永久只留标量。 | 一半的代码面 | 系统 10 / 18 / 25 设计时 |
| **OQ5** | **`INFINITY` 的排序与线上表示。** F4 用 `'INFINITY'` 字符串（过得了 JSON，`sub(INF,INF)=0`）。但若有多条无限腿，主轴由 `legsFor` 次序决定，不依赖大小比较——已避开跨无限比较。 | 21 的排序稳定性 | 与 21 一起验证 |
| **OQ6** | **`DiagnosisMismatch` 的玩家可见性**（拆成三类）：`DiagnosisMismatch` 是证据缺陷 → 建议降级为 E2 形状（读数、无注脚）+ 遥测，不再抛给玩家；`permastunned` 是内容缺陷 → 不消耗本次运行、加载期标记，屏上不出现；`BuildError` 是输入缺陷 → 系统 15 的提交流程处理。**永不向玩家显示「请导出存档」**。 | 屏的错误态设计 | 与 25 一起设计时，或 Stage A |

**不构成 open question 的五件事**（已定）：

- **归因用重推导 + 交叉校验** —— 用户裁定 2026-12-10。
- **Boss 轴诊断**（普通层暂缓） —— 用户裁定 2026-12-11。
- **每腿至多一注 + 共同致因计数** —— 用户裁定 2026-12-11（重构 OQ3）。
- **只看最近一次失败；允许已提交快照的只读差异** —— 用户裁定 2026-12-11（R11a / R11b）。
- **退役第三句例句与其替换句** —— 用户裁定 2026-12-11。

## Deferred — `kind='run'` 的规则（备查，当前不实现）

> 以下规则保留以待 OQ4 恢复时使用，**当前 `diagnose` 不接受 run 输入**。

普通层三条腿由 `CombatOutcome` 决定：

| `CombatOutcome.outcome` | `survival` | `ttk` | 含义 |
|---|---|---|---|
| `retreat` | ✗（`damageTaken ≥ maxHp`） | 按实际算 | 你先死了；敌人是否也差得远，由 `ttk` 腿自己说 |
| `timeout` | ✓ 或 ✗（按 `damageTaken` 实算） | ✗（`damageDealt < enemy.hp`） | 你没清掉 |
| `win` | — | — | 不产生诊断（E1） |
| `permastunned` | 不产生腿 | 不产生腿 | 数据错误（E4） |

**恢复前必须先解决**：`CombatInput` 无 `stance`（用 `effAtkPeriod` 含眩晕，窗口 `W = outcome.tMs`，随从用 raw），系统 6 回传归一化的 `CombatInput` 或逐腿 `actual`，且 `ttk` 求解上限与系统 6 对齐。
