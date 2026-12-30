<!-- boss-build-check.md -->
## Summary

本系统是**墙的判分机**：给定一份 `SubmittedBuild`（装备 + 加点 + 姿态）和一行 `BossDef`，返回「过或不过」**以及每一条 check 腿的实际值与阈值**。它是纯函数、无随机、无状态——`resolveBoss(build, bossDef)` 的两参签名由 C-1 强制（签名里不出现 rng，"墙与随机无关"由类型系统保证，而不是靠约定）。

**它存在的唯一理由是 Pillar 5**：如果玩家要先读文字才知道考什么，墙就只是一个数字门。本系统产出的逐腿证据是系统 17 诊断屏的输入——**没有证据字段，17 就只能说「你输了」**。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `combat-resolution`（6）、`equipment-and-statblock`（8）、`companion-and-stances`（14）、`floor-and-boss-definitions`（4）

## Detailed Design

### Core Rules

**R1 — 签名恰好两个参数，且没有 rng。**

```
resolveBoss(build: SubmittedBuild, bossDef: BossDef) -> BossOutcome
```

`resolveBoss.length === 2`。签名里没有 `rng`，所以 C-1（「墙与随机无关」）由**类型系统**强制，而不是靠每个实现者记得别用它。

> **这是对索引契约的一处修正。** `systems-index.md` 写的是 `resolveBoss(build, bossDef, rng) → outcome`，同一句又说「`rng` 永远不能影响胜负」。签名里留一个永远不能用的参数，等于靠约定。系统 2 的 R6 已经提出改为两参（其 X1），**本系统按两参写**。

**R2 — `SubmittedBuild` 是三块，本系统负责组装。**

```
SubmittedBuild = {
  block:  StatBlock,                  # 系统 8：基础 + 装备
  points: { POW, SPD, RES, VIT },     # 系统 12：加点（每点 +POINT_VALUE）
  stance: 'guard'|'burst'|'disrupt',  # 系统 14
}
```

**本系统不拥有这个类型**（索引第 31 行：它进系统 1 的信封，作为具名类型定义，不归任何游戏系统所有）。本系统只**读**它并组装出最终属性。

组装规则（调用系统 5 的 F5）：

```
final.POW = block.POW + points.POW × POINT_VALUE
final.SPD = block.SPD + points.SPD × POINT_VALUE
final.RES = block.RES + points.RES × POINT_VALUE
final.VIT = block.VIT + points.VIT × POINT_VALUE
final.HP  = block.HP
```

> **`HP` 没有加点项，这是系统 12 的既有决定。** 系统 12 的 `points` 只有四个键（`POW/SPD/RES/VIT`），`HP` 不在其中——它回答了系统 8 的 OQ1。**不要"顺手"给 `HP` 补一个加点项**，那会改变系统 12 的守恒律 `unspentPoints + Σpoints = level − 1`。
>
> **`POINT_VALUE = 2` 是已加在 `block` 里还是本系统加？** 系统 8 的 X2 和系统 12 的 OQ3 都指出过 `Σflat` 的双记风险。**本系统的立场：`block` 里的值已经含加点**（系统 5 的 `Σflat` 已经折入「升级点」，见 `attributes-and-derived-stats.md:289`），所以上面那四行里的 `points × POINT_VALUE` **是一个校验项，不是一次加法**——见 R3。

**R3 — 组装必须校验，不能盲目相加。**

```
require block.POW ≥ points.POW × POINT_VALUE     # 否则是双记 or 缺记
require Σpoints ≤ level − 1                       # 系统 12 的守恒律上界
```

**本系统是唯一同时看见 `block` 与 `points` 的地方**，所以它必须做这个校验——系统 7 只看得到 `unspentPoints ≤ level − 1`，系统 8 只看得到装备。

> **这是系统 12 的 OQ4 一直在找的那个「跨片检查点」。** 守恒律 `unspentPoints + Σpoints = level − 1` 横跨 `levels` 与 `equip` 两片，**两个 `parse` 都看不全**。本系统不是 `parse`，但它是在运行期唯一能同时读到两边的纯函数。**记录为 X2，正式的责任归属仍需在信封层决定。**

**R4 — 判定用系统 6 的时间线模型，不用系统 4 F6 的单源公式。**

```
playerPeriodMs = clamp(ceil(10000 / SPD), 200, 2000)              ← 系统 5 F2
playerDamage   = max(1, POW − bossArmor)                           ← 系统 5 F1，PEN = 0
playerMaxHp    = HP × 10                                           ← 系统 5 F4

stance         = stanceModifiers(build.stance)                     ← 系统 14 F1
localHit       = max(1, ceil(hitTaken × (1000 − interceptPermille) / 1000))
enemyPeriod    = max(1, ceil(bossPeriodMs × enemyPeriodPermille / 1000))
companionDmg   = COMPANION_DAMAGE × companionDamagePermille / 1000

dealt(T) = floor(T / playerPeriodMs) × playerDamage
         + floor(T / COMPANION_PERIOD) × companionDmg
taken(T) = floor(T / enemyPeriod) × localHit
```

**`dealt(T) ≥ bossHp` 的最小 `T` 就是 `netTTKms`。** 求解用二分，不用浮点。《收敛证明与边界见 F2。》

> **为什么这是对的，而不只是"更完整"。** 系统 4 F6 的 `netTTKms = ceil(bossHp × 1000 / netSwingPermille) × playerPeriodMs` 把伤害摊平成一个**平均值**。当只有一个伤害源、且它的节拍与 Boss 的判定窗口对齐时，平均值和时间线给出同一个答案——**这就是实测 B5 100%、B15 99% 的原因**。一旦有两个不同频的伤害源（玩家 `periodMs` 与随从 `COMPANION_PERIOD`），摊平就会偏移。`sustain` 的 4% 差异全部来自这里。
>
> **仍然保留 `PEN = 0`。** 系统 4 F6 说「见证配装全部不带破甲词条——这是保守读法」。本系统沿用：`playerDamage = max(1, POW − bossArmor)`，**不读 `PEN`**。理由不变——band 0–1 的玩家没有 PEN 装，墙必须在他们自己的 band 上前可解。

**R5 — 三条 check 腿的定义，逐腿带回实际值。**

```
checks: [
  { leg: 'survival', passed, actual, threshold, unit },
  { leg: 'ttk',      passed, actual, threshold, unit },
  { leg: 'heal',     passed, actual, threshold, unit },
]
```

`axis` 决定哪几条腿在场（系统 4 R6 的映射）：`endurance → ['survival']`；`sustain → ['heal','ttk','survival']`；`dual → ['heal','ttk','survival']`。

| 腿 | `actual` | `threshold` | `unit` | 判据 |
|---|---|---|---|---|
| `survival` | `taken(window)` | `playerMaxHp` | 伤害 | `actual < threshold` |
| `ttk` | `netTTKms`（或 `∞`） | `resolveTimeoutSec × 1000` | 毫秒 | `actual ≤ threshold` |
| `heal` | `bossHp × 1000 / netDpsPermille` 的符号 | `0` | — | 净输出 > 0 |

**每条腿必须同时给出 `actual` 与 `threshold`**（用户裁定 2026-12-07）。这是索引第 29 行的硬要求：**15 签名里没有证据字段，17 就不存在**。

> **`survival` 的 `actual` 是伤害，不是毫秒。** 系统 4 F6 已经踩过这个坑（`takenMs` 改名 `damageTaken`）。**本系统沿用「伤害」单位**，单位字段写死为 `伤害`，防止实现者把它塞进毫秒变量。

**R6 — 判定窗口按 `axis` 取，两处不同不是笔误。**

| `axis` | `survival` 的窗口 |
|---|---|
| `endurance` | `resolveTimeoutSec × 1000`（撑满全场） |
| `sustain` | `netTTKms`（打到那一刻） |
| `dual` | `resolveTimeoutSec × 1000`，**含腐蚀** |

这是系统 4 F6 的既有裁定，**本系统原样继承**。`dual` 的腐蚀：`effArmor` 减半、`DR` 重算，从 `CORROSION_ONSET_SEC` 之后生效。

> **系统 4 F6 没有回答的一个情形：`sustain` 墙打不死时，`survival` 的窗口是什么？** F6 说 `sustain` 的窗口是 `netTTKms`——但 `netTTKms` 可以无穷（回血快过输出）。**本系统补一条规则：`killable = false` 时，`survival` 的窗口退回 `resolveTimeoutSec × 1000`。** 理由：打不死意味着战斗会一直拖到超时，玩家确实会挨满整场。若退回 `0`，存活腿会白白通过，而玩家在游戏里是必死的。
>
> **这条规则只影响 `sustain`**——`endurance` 的窗口本来就是超时，`dual` 的窗口是超时（因为 `dual` 要求打满全场）。**实测影响**：`duel 36/42/9/64` 打 Boss 10，`taken(60 s) = 50 × 12 = 600 < 640`，存活腿过——而玩家仍然过不了这面墙（`heal` 与 `ttk` 双败）。这正是诊断屏该说的话：**「你不是站不住，你是打不死它。」**

**R7 — 本系统是纯函数：无状态、无随机、无时钟。**

| 禁止 | 理由 |
|---|---|
| `Math.random` / RNG | C-1 |
| `Date.now` / 时钟 | 离线与在线必须同结果 |
| 写 `GameState` | 它是判分机，不是记录器 |
| 修改 `build` 或 `bossDef` | 入参只读 |

**R8 — 本系统不持有连败计数。**

连败、`checksThisAbsence`、终局判定归系统 16。**若本系统自己长出一个 `consecutiveBossLosses`，在线与离线会给出不同结果**（索引第 30 行）。

### States and Transitions

**本系统没有状态。** 它是一个纯函数，每次调用独立。

| 输入 | 输出 |
|---|---|
| 同一 `(build, bossDef)` | 恒同一个 `BossOutcome` |
| 不同 `build.stance`，其余相同 | 可能不同的 `BossOutcome`（实测只在 20%/2%/7% 的配装上不同，见 OQ3） |

**唯一的「状态」是调用方持有的**：系统 16 的连败计数器、系统 18 的推进游标。**本系统不读写它们。**

### Interactions with Other Systems

**上游（4 个）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **4** floor-and-boss-definitions | **硬** | 整个 `BossDef` 行（`axis`/`hp`/`damage`/`periodMs`/`armor`/`incomingPEN`/`healPerSec`/`resolveTimeoutSec`） | ✅ 系统 4 第 481 行已列本系统 |
| **6** combat-resolution | **硬** | 时间线模型（`dealt`/`taken`）、`hitTaken`、`effArmor` | ⚠ 系统 6 第 542 行**明确说不列本系统**（两者并列，C-3 链是执行顺序不是数据依赖）。本系统是**唯一**把它的模型用到墙上的地方——记录为 X4 |
| **8** equipment-and-statblock | **硬** | `build.block` | ⚠ 系统 8 定义了 `submittedBuild` 的冻结语义（第 23 / 105 / 107 行）但**下游表里没有本系统**——它的 X2 只讨论了 `submittedBuild` 的归属。记录为 X3 |
| **14** companion-and-stances | **硬** | `build.stance`、四个乘子 | ✅ 系统 14 的 R4 与 Dependencies 已列本系统为第三个输入 |

**下游（3 个，全部未有 GDD）**：

| 系统 | 硬/软 | 它读什么 |
|---|---|---|
| **16** run-progression-stall-and-band-gate | **硬** | `outcome.passed`（连败计数） |
| **17** failure-diagnosis | **硬** | `outcome.checks[]` 的 `actual`/`threshold` |
| **18** offline-simulation | **硬** | 在 C-3 链里调用（`6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`） |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 4 的 `checks[]` 必须与 `axis` 一致 | 诊断屏点名一条不存在的轴（系统 4 R6 已校验） |
| 系统 8 的 `block` 必须已含加点 | 本系统 R3 的校验会拒绝，或双记 |
| 系统 14 的 `stance` 必选、无空值 | 组装失败 |
| 系统 6 的 `taken` 与 `dealt` 必须与系统 6 一字不差 | 离线与在线分叉 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 16 只读 `passed`，不自己判 | 两份判定分叉 |
| 系统 17 只用 `checks[]`，不重算 | 诊断与判定分叉 |
| 系统 18 只调一次（C-3 链内） | 双记 |

**本系统明确不做**：不记连败（→ 16）、不点名建议（→ 17）、不推进（→ 18）、不掷随机（→ 2）、不定义墙的数值（→ 4）、不实现普通战斗（→ 6）。

## Formulas

### F1 — 组装（校验，不是加法）

The `assembleBuild` formula is defined as:

```
assembleBuild(build) -> final
  final.POW = build.block.POW
  final.SPD = build.block.SPD
  final.RES = build.block.RES
  final.VIT = build.block.VIT
  final.HP  = build.block.HP
```

**本系统不做属性加法。** `block` 已经是系统 8 组装好、系统 5 的 `Σflat` 折过加点的最终属性。上式的五个等式**全部是恒等**——它们的作用是让 R3 的校验有一个明确的比较对象。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `block` | `StatBlock` | 见系统 8 | 系统 8 | 已含加点与装备的最终属性 |
| `points` | `{POW,SPD,RES,VIT}` | 每项 ≥ 0 | 系统 12 | 加点，仅用于校验 |
| `POINT_VALUE` | int | 2 | 系统 12 | 每点属性价值，仅用于校验 |
| `level` | int | 1–40 | 系统 7 | 当前等级 |

**Output Range:** 恒等于 `block` 的五个字段。

**Example:** `block = {POW 52, SPD 34, RES 10, VIT 20, HP 75}`，`points = {POW 6, SPD 2, RES 0, VIT 0}`，`level 25`：

```
block.POW 52 ≥ points.POW 6 × 2 = 12    ✅
Σpoints = 8 ≤ level − 1 = 24             ✅
final = {52, 34, 10, 20, 75}             （与 block 相同）
```

**Boundaries:**

| Input | Result |
|---|---|
| `block.POW = 12`, `points.POW = 0` | 通过，`final.POW = 12` |
| `block.POW = 10`, `points.POW = 6` | **拒绝** `points-not-folded`（10 < 12） |
| `Σpoints = 25`, `level = 25` | **拒绝** `points-over-budget`（25 > 24） |
| `points` 含 `HP` 键 | **拒绝** `hp-not-allocatable` |

**Invariants:** `final` 与 `block` 逐字段相同。**本系统绝不修改属性值**——它只决定「这份配装是否自洽」。

### F2 — 净 TTK（时间线模型，二分求解）

The `netTTK` formula is defined as:

```
netTTK(final, bossDef, stance) -> { ttkMs, killable }

playerPeriodMs = clamp(ceil(10000 / final.SPD), 200, 2000)      ← 系统 5 F2
playerDamage   = max(1, final.POW − bossDef.armor)               ← 系统 5 F1，PEN = 0
sm             = stanceModifiers(stance)                          ← 系统 14 F1
companionDmg   = floor(COMPANION_DAMAGE × sm.companionDamage / 1000)

dealt(T) = floor(T / playerPeriodMs) × playerDamage
         + floor(T / COMPANION_PERIOD) × companionDmg

netTTK = min { T ≥ 0 : dealt(T) − floor(bossDef.healPerSec × T / 1000) ≥ bossDef.hp }
```

**求解用二分，量程 `[0, resolveTimeoutMs × 2]`。** 二分 21 次足够覆盖 2,000,000 ms。**不展开成闭式，不用浮点**——`dealt(T)` 是阶梯函数，它的零点在阶梯上，闭式解会在节拍边界差一刀。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `final.SPD` | int | 1–∞ | 系统 5 | 速度，决定玩家节拍 |
| `final.POW` | int | 1–∞ | 系统 5 | 力量，决定每刀伤害 |
| `bossDef.armor` | int | 0–30 | 系统 4 | Boss 护甲 |
| `bossDef.hp` | int | 1–9999 | 系统 4 | Boss 血量（`endurance` 墙为 0，不走本式） |
| `bossDef.healPerSec` | int | 0–999 | 系统 4 | Boss 每秒回血（整数） |
| `COMPANION_DAMAGE` | int | 10 | 系统 14 | 随从每击伤害 |
| `COMPANION_PERIOD` | int | 1500 | 系统 14 | 随从攻击间隔 |
| `playerPeriodMs` | int | 200–2000 | 计算 | 玩家节拍（同系统 5 F2 的钳制） |

**Output Range:** `[0, ∞)`；不可击杀时 `killable = false`，`ttkMs = INFINITY`。

**Example:** `POW 24, armor 12, SPD 12` → `playerDamage = 12`，`playerPeriodMs = ceil(10000/12) = 834`。随从 `floor(10 × 1000/1000) = 10`，间隔 1500 ms：

```
dealt(834)  = 1×12 + 0×10 = 12
dealt(1500) = 1×12 + 1×10 = 22
dealt(1668) = 2×12 + 1×10 = 34
dealt(3000) = 3×12 + 2×10 = 56
```

窗口越长越贴近摊平值，而不是一开始就相等：

| 窗口 `T` | `dealt(T)` | 等效 DPS |
|---|---|---|
| 3,000 ms | 56 | **18.67/s** |
| 6,000 ms | 124 | 20.67/s |
| 30,000 ms | 620 | 20.67/s |
| 600,000 ms | 12,628 | 21.05/s |
| 摊平极限 | — | `12/0.834 + 10/1.5 = 21.06/s` |

**`sustain` 那 4% 的差异全部来自这张表的第一行。** Boss 10 的净 TTK 就在几秒的量级，时间线还没收敛到摊平值，而 `netSwingPermille` 直接用了极限值。`endurance` 的窗口是整场超时（30 s+），已经收敛，所以 100%；`dual` 的窗口是 40 s，也基本收敛，所以 99%。

**纯负例（tank 打 Boss 10）**：`final.POW 24 − armor 12 = 12` 每刀，`playerDps = 12000/834 = 14388 毫‰/s`，随从 `6666`，合计 `21054`；而 `healPerSec 120` = `120000` 毫‰/s。**净输出 −98946，恒不为正**，二分跑到上界仍未达标 → `killable = false`。

**Boundaries:**

| 输入 | 结果 |
|---|---|
| `dealt(0) ≥ hp`（`hp = 0`） | `ttkMs = 0`（`endurance` 不走本式，见 R6） |
| 净输出 ≤ 0 | `killable = false`，`ttkMs = INFINITY` |
| `SPD = 1` | `playerPeriodMs = 2000`（上限钳制） |
| `SPD = 50` | `playerPeriodMs = 200` → 实为 `ceil(10000/50) = 200`，恰好在下限 |
| 二分上界仍未达标 | `INFINITY`，**不是上界值** |

**Invariants:** `dealt(T)` 单调不减 → 二分合法；`killable = false` 时 `ttkMs` 必须是哨兵 `INFINITY`，**不能**返回一个很大的数（那会让下游以为「打得到，只是慢」）。

### F3 — 回血腿（Boss 的净恢复）

The `healLeg` formula is defined as:

```
playerDpsMilli = playerDamage × 1000000 / playerPeriodMs
companionDpsMilli = COMPANION_DAMAGE × 1000000 / COMPANION_PERIOD
netDpsMilli    = playerDpsMilli + companionDpsMilli − bossDef.healPerSec × 1000

passed = netDpsMilli > 0
```

**这条腿问的是「打得到吗」，不是「打多快」。** 它是 `sustain` 与 `dual` 墙的前置：净输出不为正时，`ttkMs` 是无穷，其余两条腿无意义。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `playerDpsMilli` | int | 1–∞ | 计算 | 玩家每秒伤害（毫单位） |
| `companionDpsMilli` | int | 0–∞ | 计算 | 随从每秒伤害（毫单位） |
| `bossDef.healPerSec` | int | 0–999 | 系统 4 | Boss 每秒回血 |
| `netDpsMilli` | int | 负–正 | 计算 | 净值 |

**Output Range:** `actual = netDpsMilli`，`threshold = 0`，单位 `毫‰/秒`。

**Example:** `glass` 打 Boss 10（`POW 70, SPD 50, armor 12, healPerSec 120`）：

```
playerPeriodMs = 200, playerDamage = 58 → playerDpsMilli = 290000
companionDpsMilli = 10 × 1000000 / 1500 = 6666
netDpsMilli = 290000 + 6666 − 120000 = 176666    ✅ 过
```

**Boundaries:**

| 配置 | `netDpsMilli` | 判据 |
|---|---|---|
| tank @B10（POW 24 / SPD 12） | **−98946** | 败 |
| duel @B15（POW 36 / SPD 42, heal 100） | **+19636** | 过 |
| `healPerSec = 0`（Boss 5） | 恒为正 | 过（但 `endurance` 墙不出这条腿） |
| 恰好 `netDpsMilli = 0` | **0** | **败**（需要 `> 0`，不是 `≥ 0`） |

**Invariants:** 玩家的 `playerDamage = max(1, …)` 保证 `playerDpsMilli > 0`；所以本腿失败的唯一原因是 **Boss 回血快过玩家输出**，绝不会因为「玩家伤害算成 0」。

### F4 — 存活腿（累计伤害 vs 生命上限）

The `survivalLeg` formula is defined as:

```
final.SPD → enemyPeriodMs = bossDef.periodMs（基数）
sm        = stanceModifiers(stance)
localHit  = max(1, ceil(hitTaken × (1000 − sm.interceptPermille) / 1000))
enemyPeriod = max(1, ceil(bossDef.periodMs × sm.enemyPeriodPermille / 1000))
maxHp     = final.HP × 10

takenUntil(ms) = floor(ms / enemyPeriod) × localHit          # 无腐蚀
passed = takenUntil(window) < maxHp
```

`hitTaken` 来自系统 6 F3（`effArmor` → `DRpermille` → `hitTaken`）。`window` 按 R6 的 `axis` 表取。

**腐蚀（仅 `dual`）**：`effArmor` 在 `CORROSION_ONSET_SEC` 后减半，`hitTaken` 重算：

```
takenUntil(ms) = pre × localHit + post × localHitCorroded
  where total = floor(ms / enemyPeriod)
        pre   = min(total, floor(onsetMs / enemyPeriod))
        post  = total − pre
        onsetMs = CORROSION_ONSET_SEC × 1000 = 20000
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `final.VIT` | int | 1–∞ | 系统 5 | 决定 `effArmor` |
| `final.HP` | int | 1–∞ | 系统 5 | `maxHp = HP × 10` |
| `bossDef.damage` | int | 1–60 | 系统 4 | Boss 每击伤害 |
| `bossDef.incomingPEN` | int | 0–1000 | 系统 4 | Boss 穿透（千分比） |
| `bossDef.periodMs` | int | 2100–2400 | 系统 4 | Boss 攻击间隔 |
| `window` | int (ms) | 见 R6 | 计算 | 判定窗口 |

**Output Range:** `actual = takenUntil(window)` ≥ 0；`threshold = maxHp`。

**Example:** `hybrid 44/34/9/58` 打 Boss 15，窗口 40 s（`dual` 取超时）：

```
effArmor = floor(9 × (1000 − 400) / 1000) = 5
DRpermille = min(750, floor(1000 × 5 / (5 + 50))) = 90
hitTaken = max(1, ceil(20 × (1000 − 90) / 1000)) = ceil(18.2) = 19
腐蚀后：effArmor 5/2 = 2 → DR 38 → hitTakenCorroded = ceil(20 × 962/1000) = 20
```

**精确复算（已在 Python 中核对）：** `taken(40 s) = 15 × 19 + 15 × 20 = 585`，`maxHp = 58 × 10 = 580`，**585 ≥ 580 → 败**。

**这复现了系统 4 表格里 `hybrid` 那一行的矛盾**（概览已记录）：系统 4 的表把它列为「过」，但按 F6 自己的公式（以及本系统的时间线）它差 5 点。**本系统按 `585 < 580` 为假处理，即判败。**

**Boundaries:**

| 输入 | 结果 |
|---|---|
| `final.VIT = 0` | `effArmor = 0` → `DR = 0` → `hitTaken = bossDamage` |
| `final.HP = 1` | `maxHp = 10`，几乎必败（设计上不应出现） |
| 腐蚀 | `dual` 且 `window > 20 s` 时必须算两段 |
| `sm.interceptPermille = 400`，`hitTaken = 1` | `max(1, ceil(0.6)) = 1`，**护主无效**（系统 14 E1） |

**Invariants:** `takenUntil` 单调不减；`max(1, …)` 保证每击至少 1 点，**永不免疫**（同系统 6 F3 的原则）。

### F5 — 汇总：`passed` 与 `checks[]`

```
for each leg in legsFor(bossDef.axis):
    leg.passed = legAlgorithm(leg)
passed = AND over all legs
```

```
legsFor('endurance') = ['survival']
legsFor('sustain')   = ['heal', 'ttk', 'survival']
legsFor('dual')      = ['heal', 'ttk', 'survival']
```

**三条腿全部算完再短路**，不是遇到第一个失败就返回。**诊断屏必须看到全部三条腿的实际值**——如果短路，玩家只看到第一条失败的腿，会以为改它就够了。

**Output Range:** `checks[]` 长度恒等于 `legsFor(axis).length`（1 或 3）。
**Invariants:** `passed === checks.every(c => c.passed)`；**没有腿被跳过**。


## Dependencies

**上游（4 个，全部已有 GDD）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **4** floor-and-boss-definitions | **硬** | 整个 `BossDef` 行；`axis` / `checks[]` 的词汇表 | ✅ 系统 4 第 481 行已列本系统为下游 |
| **6** combat-resolution | **硬** | `dealt(T)` / `taken(T)` / `hitTaken` / `effArmor` 的模型 | ⚠ 系统 6 第 542 行**明确不列本系统**（两者并列，C-3 是执行顺序不是数据依赖）——见 X4 |
| **8** equipment-and-statblock | **硬** | `submittedBuild.block` 的冻结语义 | ⚠ 系统 8 定义了 `submittedBuild`（第 23/105/107 行）但下游表**没有本系统**——见 X3 |
| **14** companion-and-stances | **硬** | `build.stance`、`stanceModifiers()` 的四个乘子、`COMPANION_DAMAGE` / `COMPANION_PERIOD` | ✅ 系统 14 的 R4 / Dependencies 已列本系统为第三输入 |

**下游（3 个，全部未有 GDD）**：

| 系统 | 硬/软 | 读什么 | 若未按此实现 |
|---|---|---|---|
| **16** run-progression-stall-and-band-gate | **硬** | 只读 `outcome.passed` | 若 16 自己重算判定，在线与离线分叉 |
| **17** failure-diagnosis | **硬** | `outcome.checks[]` 的 `actual` / `threshold` / `leg` | 若 17 重算而不是引用，诊断与判定会给出不同数字 |
| **18** offline-simulation | **硬** | 在 C-3 链的第五位调用一次 | 若调两次，连败计数双记 |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 4 的 `checks[]` 必须与 `axis` 一致 | 诊断屏点名一条不存在的轴（系统 4 R6 已校验，本系统再断言一次） |
| 系统 8 的 `block` 必须已含加点 | R3 / F1 的校验拒绝，或双记 |
| 系统 14 的 `stance` 必选、无空值 | E8 抛出 |
| 系统 6 的 `dealt` / `taken` 与系统 6 一字不差 | 离线与在线分叉 |
| 系统 4 的 `axis` 决定腿的集合 | E1 的 `hp = 0` 必须分流 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 16 只读 `passed`，不自己判 | 两份判定分叉 |
| 系统 17 只用 `checks[]`，不重算 | 诊断与判定分叉 |
| 系统 18 只调一次（C-3 链内） | 双记 |
| 所有调用方把 `BuildError` 与 `passed: false` 分开处理 | 一次存档缺陷被记成一次战败（E7） |

**本系统明确不做**：不记连败（→ 16）、不点名建议（→ 17）、不推进时钟（→ 18）、不掷随机（→ 2）、不定义墙的数值（→ 4）、不实现普通战斗（→ 6）、不组装 `StatBlock`（→ 8）、不定义姿态（→ 14）、不写存档（→ 1 / 20）。

## Tuning Knobs

**本系统有 1 个旋钮，其余全是继承来的常量。**

| 旋钮 | 当前 | 来源 | 安全范围 | 调高 | 调低 |
|---|---|---|---|---|---|
| **`TTK_SEARCH_CAP_PERMILLE`** | 2000 | 本系统 | 1500–4000 | 二分量程变宽，能表达更慢的击杀；**但超过 4000 时 `INFINITY` 与「很慢」开始难以区分** | 低于 1500 时，合法但缓慢的配装会被误报为 `INFINITY` |

**不是旋钮的值（继承来的，改了要改上游）**：

| 值 | 归属 | 为什么本系统不能调 |
|---|---|---|
| `playerPeriodMs` 的 `[200, 2000]` 钳制 | 系统 5 F2 | 改了会让玩家的节拍与系统 6 不一致 |
| `maxHp = HP × 10` | 系统 5 F4 | 同上 |
| `DRpermille` 的 `750` 上限 | 系统 6 F3 | 改了会让玩家永不免疫（该上限的用途就是「永不免疫」） |
| `CORROSION_ONSET_SEC = 20` | 系统 4 | 墙的数值 |
| `COMPANION_DAMAGE` / `COMPANION_PERIOD` | 系统 14 | 随从的数值 |
| `POINT_VALUE = 2` | 系统 12 | 加点的数值 |
| 三条腿的判据方向（`<` / `≤` / `>`） | 本系统，但**不开放** | 见 E2 / E3：方向是设计决定，不是调参 |

**旋钮交互**：

| 配对 | 交互 |
|---|---|
| `TTK_SEARCH_CAP_PERMILLE` ↔ E12 | 量程越窄，`INFINITY` 兜底越多。**这是唯一会让「打不死」与「打得很慢」混淆的旋钮** |
| `TTK_SEARCH_CAP_PERMILLE` ↔ 系统 4 的 `resolveTimeoutSec` | 量程应为超时的 1.5–4 倍。超出这个倍率区间时，二分求出的 `ttk` 在诊断屏上的意义会衰减（「1,400 秒才打死」没人看得懂） |

**验证表**（改任何继承常量后，必须重跑这张表）：

| 配置 | 结果 | 结论 |
|---|---|---|
| 系统 4 F6 单源 vs 本系统时间线（2,250 组配装） | B5 100% / B10 96% / B15 99% | ✅ 墙的数值不需要改 |
| `COMPANION_DAMAGE = 3`（系统 6 旧临时值） | 姿态决定性仍是 20%/2%/7%，但 B10 的 `heal` 腿会更容易失败 | ⚠ 未重测，见 OQ3 |
| `hybrid 44/34/9/58 @ B15` | 585 / 580 → **败** | ⚠ 与系统 4 表格矛盾，见 OQ1 |


## Cross-References

### 本设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `floor-and-boss-definitions.md` F6 的 161 点配装表 | `hybrid 44/34/9/58` 标为「过」，按 F6 自己算得 `585 / 580` → **败**。需要重跑该表并修正，或说明 `RES` 为何未参与 | ❌ **未落**，见 OQ1 |
| **X2** | `state-envelope-and-migrations.md` lines 115 / 125 | `submittedBuild` 的三块归属：`block` ← 8、`points` ← 12、`stance` ← 14。**本系统只读，不写**；系统 14 的 X1 已提同样的修改 | ❌ **未落** |
| **X3** | `equipment-and-statblock.md` 的下游表 | 应把 **15 boss-build-check** 列为下游（它定义了 `submittedBuild` 的冻结语义，本系统是消费者）。系统 8 的 X2 只讨论了类型归属，没讨论谁读 | ❌ **未落** |
| **X4** | `combat-resolution.md` 第 542 行 | 「不列 15」的结论要**保留**（两者确实并列），但需补一句：**系统 15 是唯一把系统 6 的时间线模型用到墙上的地方**，所以系统 6 的 `dealt` / `taken` 改动会影响墙，必须通知系统 15 | ❌ **未落** |
| **X5** | `systems-index.md` 契约 C-1 的字面写法（第 219 行） | `resolveBoss(build, bossDef, rng)` → `resolveBoss(build, bossDef)`。**系统 2 的 R6 / X1 已提，本系统按两参实现** | ⚠ 系统 2 已记，索引未改 |
| **X6** | `systems-index.md` 第 29 行「15 签名里没有证据字段，17 就不存在」 | 本系统**已经给了证据字段**（R5 的 `checks[]`）。这句可以改成「已由 15 的 R5 落地」 | ❌ **未落** |
| **X7** | `combat-resolution.md` 的 `taken(T)` 单位 | 系统 6 与系统 4 F6 对「承伤」的单位表述曾不一致（伤害 vs 毫秒）。本系统**统一用伤害**，并在 `unit` 字段写死 | ✅ 本文件是定义处 |

### 本系统引用的其他文档的数值

| 文档 | 章节 / 行 | 引用的内容 |
|---|---|---|
| `counter-rng.md` | R6 / 145 | `resolveBoss(build, bossDef)` 两参签名 ← R1 |
| `counter-rng.md` | 198 | 索引 C-1 的字面写法需修正 ← X5 |
| `systems-index.md` | 29 | 「15 必须有证据字段，否则 17 不存在」 ← R5 |
| `systems-index.md` | 31 | `SubmittedBuild` 进信封，不归任何系统 ← R2 |
| `systems-index.md` | 30 | 连败计数归 16，不在 15 ← R8 |
| `floor-and-boss-definitions.md` | R6 / F6 | `checks[]` 词汇表 `["survival","ttk","heal"]`、三面墙的 `axis` ← R5 / R6 |
| `floor-and-boss-definitions.md` | 481 | 系统 4 已把本系统列为下游 ← Dependencies |
| `floor-and-boss-definitions.md` | F6 | `ENEMY_PEN_PROFILE`、`CORROSION_ONSET_SEC = 20` ← F4 |
| `combat-resolution.md` | 542 | 系统 6 刻意不列本系统（并列） ← X4 |
| `combat-resolution.md` | R2 / F4 | `companion: {DAMAGE, PERIOD}` ← F2 |
| `equipment-and-statblock.md` | 23 / 105 / 107 | `submittedBuild` 的冻结语义 ← R2 / E5 |
| `companion-and-stances.md` | R4 | `stance` 是第三输入 ← R2 |
| `companion-and-stances.md` | R5 / F1 | `STANCE_DEFS` 与 `stanceModifiers()` ← F2 / F4 |
| `attributes-and-derived-stats.md` | 289 | `Σflat` 已折入加点 ← F1 / R3 |
| `attribute-points-and-respec.md` | 守恒律 | `unspentPoints + Σpoints = level − 1` ← R3 |

### 四条必须写清的澄清

**① 本系统不拥有 `SubmittedBuild`，只读它。** 类型的定义在信封（系统 1）。本系统写 `stance` 的是系统 14，写 `block` 的是系统 8，写 `points` 的是系统 12。**本系统一个字段都不写。**

**② 本系统采用系统 6 的时间线模型，不是系统 4 F6 的单源公式。** 这是用户裁定 2026-12-07。理由：F6 没有随从也没有姿态，用它判墙会让系统 14 的三个姿态在最重要的场景下完全失效。实测一致率 100%/96%/99%，**所以墙的数值不需要改**。

**③ 错误不是失败。** `BuildError` 抛出，`passed: false` 是一个合法的判定结果。**调用方必须分开处理**，否则存档缺陷会被记成战败（E7）。

**④ 三条腿全部算完，不短路。** 诊断屏需要全部实际值；短路会让玩家以为改第一条就够了（F5）。

## Acceptance Criteria

**下列字面值均于 2026-12-07 在 Python 中核算。**

### A 组 — 组装与校验（F1, R2, R3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `resolveBoss.length === 2` | 字面 |
| **AC2** | `final` 与 `block` 逐字段相同（本系统不修改属性） | 字面 |
| **AC3** | `block.POW 10, points.POW 6` → 抛 `points-not-folded` | 字面 |
| **AC4** | `Σpoints = 25, level = 25` → 抛 `points-over-budget` | 边界 |
| **AC5** | `points` 含 `HP` 键 → 抛 `hp-not-allocatable` | 字面 |
| **AC6** | `block.POW 52, points.POW 6, level 25` → 通过 | 字面 |

### B 组 — 净 TTK（F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC7** | `POW 24, armor 12, SPD 12` → `playerDamage 12`, `playerPeriodMs 834` | 字面 |
| **AC8** | 同上 → `dealt(834) = 12`, `dealt(1500) = 22`, `dealt(1668) = 34`, `dealt(3000) = 56` | 字面 |
| **AC9** | `tank @ B10`（净输出 −98946） → `killable = false`, `ttkMs = INFINITY` | 字面 |
| **AC10** | `glass @ B10`（POW 70 / SPD 50） → `netTTK = 8600 ms`（8.6 s） | 字面 |
| **AC11** | `killable = false` → `ttkMs` 是哨兵 `INFINITY`，**不是二分上界值** | 边界（E12） |
| **AC12** | 二分上界 = `resolveTimeoutMs × TTK_SEARCH_CAP_PERMILLE / 1000` | 结构 |
| **AC13** | `dealt(T)` 单调不减（二分合法性） | 不变量 |

### C 组 — 回血腿（F3）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC14** | `glass @ B10` → `netDpsMilli = 176666`，判过 | 字面 |
| **AC15** | `tank @ B10` → `netDpsMilli = −98946`，判败 | 字面 |
| **AC16** | `duel @ B15`（POW 36 / SPD 42, heal 100） → `netDpsMilli = 19636`，判过 | 字面 |
| **AC17** | `netDpsMilli = 0` → **判败**（要求 `> 0`） | 边界（E2） |

### D 组 — 存活腿（F4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC18** | `hybrid 44/34/9/58 @ B15`：`effArmor 5`, `DR 90`, `hitTaken 19`, 腐蚀后 `hitTaken 20` | 字面 |
| **AC19** | 同上：`taken(40 s) = 15×19 + 15×20 = 585`, `maxHp = 580` → **判败** | 字面 |
| **AC20** | `guard`, `hitTaken 1` → `localHit = max(1, ceil(0.6)) = 1` | 边界（系统 14 E1） |
| **AC21** | `dual` 墙 `window < 20000 ms` → 全部按未腐蚀算（分段自然退化） | 边界（E9） |
| **AC21b** | `sustain` 墙 `killable = false` → `survival` 窗口退回 `resolveTimeoutMs`，**不是 0** | 边界（E11） |
| **AC22** | `takenUntil` 单调不减 | 不变量 |

### E 组 — 判定聚合（F5, R5）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC23** | `endurance` → `checks.length === 1`，只有 `survival` | 字面（E1） |
| **AC24** | `sustain` / `dual` → `checks.length === 3` | 字面 |
| **AC25** | 三条腿**全部计算**，不在第一个失败处短路 | 结构（F5） |
| **AC26** | `passed === checks.every(c => c.passed)` | 不变量 |
| **AC27** | 每条 `check` 都带 `actual` / `threshold` / `unit` / `leg` 四个字段 | 结构（R5） |

### F 组 — 纯函数约束（R7, R8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC28** | 本系统不调用 `Math.random` | `grep` |
| **AC29** | 本系统不调用 `Date.now` / `performance.now` | `grep` |
| **AC30** | 本系统不写 `GameState`，入参只读 | `grep` + review |
| **AC31** | 本系统不含 `consecutiveBossLosses` 或任何连败计数 | `grep` |
| **AC32** | 同一 `(build, bossDef)` 两次调用返回深相等的 `BossOutcome` | 确定性测试 |

### G 组 — 错误与失败分离（E7, E8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC33** | 不自洽的配装**抛 `BuildError`**，不返回 `BossOutcome` | 字面 |
| **AC34** | `submittedBuild = null` → 不被调用（类型层拒绝） | 类型（E5） |
| **AC35** | 非法 `stance` → 抛 `invalid-stance`，不默认成 `guard` | 字面（E8） |

### 明确不做验收的部分

| 不做 | 理由 |
|---|---|
| 墙的数值是否平衡 | 归系统 4 |
| 诊断屏怎么排版 | 归系统 17 / 25 |
| 连败怎么计 | 归系统 16 |
| 离线怎么推进 | 归系统 18 |
| 姿态的覆盖率 | 归系统 14 的 F3 |

> **AC19 是这份 GDD 最重要的一条。** 它断言 `hybrid` 打 Boss 15 **失败**，与系统 4 的表格相反。若实现后它「通过」，说明实现者用了系统 4 的 F6 而不是本系统的时间线（或改了某个继承常量）。**这条 AC 同时验证了模型选择与文档矛盾的处理。**



<!-- run-progression-stall-and-band-gate.md -->
## Summary

本系统是**那条路的停止规则**。它不推进时钟、不结算战斗，只回答三个问题：**还能往前吗、该停下来吗、已经到哪了。**

三件事，按发生顺序：

1. **推进上限**：一次缺席最多 3 次 Boss 检验（Pillar 2 的六行契约之一）。
2. **停滞探测**：同一个 Boss 连续 5 次失败 → **阻塞型停止**，等玩家接手。
3. **band 门**：Boss 是进下一 band 的**唯一门槛**；`level_cap` 只封 XP，不阻推进。

它拥有 `progression` 片的四个字段（`floor`、`consecutiveBossLosses`、`checksThisAbsence`、`cleared`），**且是它们唯一的写者**。线上循环和离线模拟（18）都调它——**如果各自长一个连败计数器，两条路会给出不同结果**。

> **Quick reference** — Layer: `Core` · Priority: `MVP` · Key deps: `floor-and-boss-definitions`（4）、`boss-build-check`（15）、`xp-and-levels`（7，反向义务）、`offline-simulation`（18，下游）

## Detailed Design

### Core Rules

**R1 — 唯一写者是它，字段是四个。**

```
progression = {
  floor: 1 … FLOOR_COUNT,     # 当前楼层
  consecutiveBossLosses: 0 … STALL_THRESHOLD,   # 在阈值处钳制，见 R3
  checksThisAbsence: 0 … MAX_BOSS_CHECKS_PER_ABSENCE,
  cleared: boolean,           # 打赢 Boss 15 才为 true（见 R7）
}
```

`FLOOR_COUNT = 15`（系统 4，**派生自楼层表行数**，不是独立常量）。**线上循环与离线模拟（18）都只调本系统写这四个字段**；任何地方再出现一个 `losses` 计数器都是缺陷。

> **`cleared` 是本修订新增的第四个字段。** 三个成规模字段区分不了「已到第 15 层、Boss 15 还活着、应再打」与「已打赢 Boss 15、通关」——两者都是 `{floor: 15, …}`。没有 `cleared`，`floor-cap`（通关）与「停在 15 层等 Boss」就无法区分，且一次 10 小时缺席恰好在第 15 层停住时会误报「已通关」。**信封改动记为对系统 1 的 X5（本修订新增，需系统 1 批准）。** 它取代了原先预留给 `lastBossId` 的位置——后者经证可实现无需持久化（见 OQ3）。

> **这是索引第 30 行的硬约束。** 「如果 15 或 18 各自长出一个连败计数器，在线和离线会给出不同结果」。**本系统存在的一个主要理由，就是让这两个字段只有一个写者。**

**R2 — 推进上限 `N = 3`，且它是延后型。**

```
checksThisAbsence >= MAX_BOSS_CHECKS_PER_ABSENCE   # = 3
  → 停止本次推进（stopReason = 'check-budget'），不清零，等玩家回来
```

**延后型，不是阻塞型**（用户裁定 2026-12-07）。概念文档第 150 行明说**只有 5 连败是阻塞型**；上限是「安全网」，用完就让玩家回来继续，**不是惩罚**。

> **上限只停「本次缺席」，不停「整局」。** 若它阻塞，Pillar 6 的「NOT 缺席惩罚」立刻被违反——「今天先不玩」会变成一个人为的墙。

**R3 — 一次失败的 Boss 检验结束本次缺席。**

```
recordOfflineCheck(passed = false)   # 离线；手动走 recordManualAttempt
  consecutiveBossLosses = min(consecutiveBossLosses + 1, STALL_THRESHOLD)   # 在阈值处钳制
  stopReason = (consecutiveBossLosses' >= STALL_THRESHOLD) ? 'stalled' : 'boss-lost'
  → 本次推进结束
```

> **第 5 次失败返回 `'stalled'`，不是 `'boss-lost'`（2026-12-10 复审修正）。** 旧文无条件写 `'boss-lost'`，与 F2 的优先级（`stalled` 最高，L369）、状态表 L270、AC5 直接冲突：同一事件给出两个玩家消息，而 UI 要求 2（L665）明令不得隐藏 `stalled`——旧写法恰在停滞**触发那一刻**把它藏掉。现在的契约是：**失败返回值 = 派生值 `'stalled'`（若本次失败恰好撞上阈值），否则 `'boss-lost'`**。`'boss-lost'` 仍是事件性理由（F2 不产生它），但它只在 `losses` 未达阈值时使用。

**打赢了才继续往下一层走。** 这不是额外规则，是 Pillar 5 的必然结果：**打不过说明答案错了，继续往前走只会让队伍带着错的答案撞下一面墙**。

> **这条规则有一个必须讲清的后果：一次缺席最多产生 1 次失败。** 所以 5 连败**至少横跨 5 次缺席**。见 Overview 的表。

> **钳制在阈值处（`min(·, STALL_THRESHOLD)`）。** 否则一个已在 5 连败的玩家再输一次会让 `losses` 变成 6，破坏 R1 的不变量 `[0, STALL_THRESHOLD]`；纯函数无法依赖「调用方不会再调用」这种保证。

**R4 — `consecutiveBossLosses` 按 Boss 实例计，打赢就清零。**

```
offlineWin  = recordOfflineCheck(passed = true)
manualWin   = recordManualAttempt(passed = true)
  both:  consecutiveBossLosses = 0
         floor' = (floor === FLOOR_COUNT) ? FLOOR_COUNT : floor + 1   # 前进一层
         if floor === FLOOR_COUNT → cleared = true, stopReason = 'floor-cap'
  offline only:  checksThisAbsence += 1
  manual only:   checksThisAbsence 不变
```

> **手动赢与离线赢完全对等（用户裁定 2026-12-10，2026-12-10 复审修正）。** 旧文只在 R4 写「手动赢同样清零」，**从未规定它推进 `floor` 或置 `cleared`**；按字面读，在线玩家打赢任何 Boss 后 `floor` 不动、再打同一个，15 层永远无法通关——正是 R8 L226 宣称已消除的永久软锁。现在的契约：**两个入口在「楼层前进 / `cleared` / 连败清零」上完全相同，唯一差别是 `checks` 的记账**（离线 +1，在线不变，见 R8）。`stopReason` 由当前 `floor` 派生：若 `floor` 到了 15 且赢下 Boss 15，返回 `'floor-cap'`；否则返回 `'none'`（对成功路径，F2 派生，可能因 `checks` 撞顶而为 `'check-budget'`，见下）。
>
> **成功路径的返回值 = `F2(progression')`，不是硬编码。** 赢下 Boss 10 在 `N=2` 下会使 `checks=3`，此时返回 `'check-budget'`（AC17 即测此）；赢下 Boss 15 使 `cleared=true`，F2 优先级报 `'floor-cap'`。硬编码 `'none'` 会与 AC17 冲突。

**按 Boss 实例计**（用户裁定 2026-12-07）。概念文档第 157 行写的是「同一个 Boss 连续 5 次失败」，本系统按字面实现——而**在这个状态机里「按实例」与「按楼层」是同一件事**，见下。

> **不需要 `lastBossId`，也不需要「换 Boss 清零」这条独立规则。** 三字段不变量保证 `consecutiveBossLosses > 0` 时队伍必在某个 Boss 层且正输在那一面墙上（输时 `floor` 不变，R3）；而**要换到另一个 Boss，唯一路径是先打赢当前这个**，打赢已在上面清零。所以在 MVP 里「换 Boss」永远不会发生在 `losses > 0` 的时刻。**OQ3 就此关闭：`lastBossId` 可推导，无需信封字段。** 这保留了用户的「按实例」裁定——实例键由 `floor` 本身代表。

**R5 — `StopReason` 是封闭枚举，且每个值都能显示给玩家。**

```
StopReason = 'none' | 'boss-lost' | 'check-budget' | 'floor-cap' | 'stalled'
```

| 值 | 何时 | 玩家看到 | 阻塞型？ | 谁产出 |
|---|---|---|---|---|
| `none` | 还在推进 | — | — | F2（派生） |
| `boss-lost` | 一次 Boss 检验失败 | 「停在第 N 层的 Boss 前」 | 否（回来并改答案） | R3（事件） |
| `check-budget` | 本次缺席用完 3 次检验 | 「本次推进到此为止」 | 否 | F2（派生） |
| `floor-cap` | 已打赢 Boss 15（`cleared`） | 「已通关」 | 是（终局） | F2（派生自 `cleared`） |
| `stalled` | 同一 Boss 5 连败 | 「你的答案还需要改」 | **是** | F2（派生） |

**每一个值都必须能被玩家看见。** 一个停机理由如果说不出来，玩家就分不清「卡住了」和「出 bug 了」。

> **`'time-expired'` 不在这个枚举里——它归系统 18。** 8 小时缺席走到第 13 层后因时钟耗尽而停，`stopReason` 五值枚举没有一个能表达它（`'none'` 意为「还在推进」，是谎报）。**但本系统不读时钟（AC24），一个不读时钟的纯函数不可能知道时间用完。** 因此正确的位置是**缺席的拥有者系统 18**：18 在自己每一步问 `canWalk()`，遇到 `'none'` 但时间已到时，自行产出 `'time-expired'`，并把 `{progression, stopReason | 'time-expired'}` 作为 `AbsenceOutcome` 交给系统 21。**本系统仍是纯函数、仍无时钟；21 读的是 18 的 outcome，不是本系统的 `stopReason`。** 见 R8 与 Cross-References X5。

**R6 — `level_cap` 只封 XP，不阻推进。**

```
# 旧文的 advanceable(floor, level) = floor < FLOOR_COUNT 已删除（AC29）
# 其职责并入 canWalk（含 cleared 项）——「不读 level」由签名不含 level 保证
```

> **`advanceable` 已删除（2026-12-10 复审）.** 旧文在 R6 定义 `advanceable(floor, level)` 并重复了与 F1 同款的 `< FLOOR_COUNT` 错误（且它在第 15 层也返回 false，与「Boss 是门」矛盾）。AC29 早说它「并入 `canWalk`」；此处显式删除，只留注释以免引用失效。

**Boss 是进下一 band 的唯一门槛**（用户裁定 2026-12-07）。`levelCap` 的作用完全由系统 7 的 `isCapped` 承担：撞顶后 XP 丢弃（系统 7 R4），**但推进不因等级不足而停止**。

> **为什么这条是对的，而不是放松了 Pillar 6。** `level_cap` 要封的是「**再挂一天换等级**」。既然 XP 撞顶就丢，等待**已经无法**换来等级——那么用等级去*阻止推进*就是多余的，而且会造成「打得过却不让打」这种荒谬状态。
>
> **但必须记下代价，并且这次是认真的。** 等级轴被封死后，「再挂一天」剩下的唯一收益是**装备**。旧文说「装备轴（`lootBand`，系统 4 R10）成为唯一通道，所以 `lootBand` 上限必须确实在场，它是 Pillar 6 剩下的那根支柱」。**这个说法经 2026-12-07 复审证伪：`lootBand` 只调掉落*频率*、不调形状。** 系统 9 明文（`loot-and-auto-pickup.md`）：band 1/2 的传奇 `k_max = 4`、PEN 可达 90%，**彼此完全相同**，本系统只按 band 调频率。系统 3 的预算恒定（`item-and-affix-model.md` 第 33 行，`B = 24` 不分稀有度）。所以**band 1 与 band 2 的强度天花板是平的**，band 高的唯一好处是「更频繁地抽到那个天花板」。
>
> **更正（2026-12-10 复审，引用已过期）。** 上面这句旧文写于 2026-12-07，引用的「band 0 传奇 `k_max=4`、与 band 2 同形」**已不成立**：系统 9 于 **2026-12-08** 把 band 0 的掉落表改为 `[800000, 200000]`（只出普通/稀有，`loot-and-auto-pickup.md` 第 134/141 行，D7 裁定）。因此：
> - **band 0（Boss 5 所在）已被形状封顶**——它只出普通/稀有，锐利度最高 k≤2、无 PEN 词条。Boss 5 的答案（k=1 全 HP 普通装）仍在射程内，Pillar 6 在 band 0 成立。**这不是本系统的功劳，是系统 9 的 2026-12-08 改动的功劳**，也是「形状封顶」的正确范式。
> - **band 1（Boss 10）与 band 2（Boss 15）仍未封顶**，彼此同形。band 1 是否保留 epic（11%）是系统 9 的 **OQ6**，尚未裁定——**这是 Pillar 6 决策，不是口味决策**：保留 epic 则 Boss 10 可被频率农场攻破，只出普通/稀有则与 band 0 一样安全。
> - 所以 X1 的洞**比旧文声称的窄**（不是「每个 band 都平」，而是 band 1/2 之间平），但**仍然真实**，且在 band 2 最该封的那面墙上最宽。
>
> **结论：本系统不声称封住 Pillar 6 的强度上限。** 它只负责把等级轴封住（靠系统 7 的 `isCapped`）并执行「Boss 是门」。真正的 per-band 强度上限**必须由系统 3/4/9 提供**（随 band 变化的预算、`k_max` 或 PEN 上限），否则「挂在高 band、不往前走」会以更高速率抽到与更深层同形的装备。**记为 X1 门禁（高优先），不是本文件可解的。** 本文件的「Does waiting buy strength?」答案因此是：**等级轴否、装备轴是（按频率）**，而后者需要系统 3/4/9 修。

**R7 — 终局：打赢 Boss 15 才置 `cleared`，`floor` 停在 15。**

```
recordOfflineCheck(p, passed = true)          # p.floor === FLOOR_COUNT 且 p.cleared === false
  floor stays FLOOR_COUNT
  cleared = true
  stopReason = 'floor-cap'
  → 不再推进
```

> **签名与 R8 一致（2026-12-10 复审修正）。** 旧文写 `recordOfflineCheck(passed = true, floor = FLOOR_COUNT)`——参数个数与顺序都与 R8 的 `recordOfflineCheck(progression, passed)` 冲突。现统一为收 `p`，前置条件是「已在第 15 层、Boss 15 尚未打赢」；同一转移由手动赢走 `recordManualAttempt` 时也适用（R4 已规定两者对等）。

概念文档第 159 行：「100 层之后终局态」。**MVP 的终局在第 15 层**，因为 MVP 只有 15 层。

> **关键的循环次序（本修订明确，替代旧文的歧义）。** 「到达第 15 层」≠「通关」：第 15 层**是 Boss 15 的竞技场**，Boss 15 必须被**检验**。正确次序：
> 1. 队伍在第 14 层赢 → `floor = 15`。
> 2. 到第 15 层后**先做 Boss 15 检验**（战斗 → `recordOfflineCheck`），**不是**一到 15 就报 `floor-cap`。
> 3. `passed = false` → `boss-lost`，`floor` 仍为 15，`cleared` 仍为 false；玩家回来再打。
> 4. `passed = true` → `cleared = true`，`stopReason = 'floor-cap'`。
>
> **旧文的两处相反读法（「到达 15 层即 `floor-cap`」的 AC3 / 状态表 vs「打赢 Boss 15 才 `floor-cap`」的 R7 / AC27）不能共存；本修订取后者。** 一次 10 小时缺席恰好在第 15 层停住——按旧写法会误报「已通关」且 Boss 15 从未被打；这正是 `cleared` 字段存在的理由。

> **`floor` 不得越过 `FLOOR_COUNT`。** 系统 4 的第 437 行明确：楼层超出数据表时**拒绝加载**（`UnknownFloorError`），不夹紧。本系统在写 `floor` 时就不让它越界，所以那个错误只可能来自存档迁移，而不是正常推进。

**R8 — 本系统是纯函数 + 四个字段，不含时钟。**

```
createProgressionRules(floorTable, tuning) -> {
  readonly floorCount: int              # = floorTable.length（派生，供 18/21 读取，勿硬编码 15）
  readonly bossFloors: int[]            # = 带 bossId 的楼层（派生）
  isBossFloor(floor)   -> boolean
  walkStep(progression) -> progression'  # 非 Boss 层且未通关时 floor+1；否则原样返回
  recordOfflineCheck(progression, passed) -> { progression', stopReason }   # 离线，checks = min(checks+1, N)
  recordManualAttempt(progression, passed) -> { progression', stopReason }  # 在线，checks 不变
  canWalk(progression)   -> boolean    # 离线自动推进是否继续（受 stalled 约束）
  maySubmit(progression) -> boolean    # 玩家是否可手动提交（stalled 不阻止，只封离线；非 Boss 层不得提交）
  resetAbsence(progression) -> progression'   # checksThisAbsence = 0
  stopReason(progression) -> StopReason       # 派生：stalled / floor-cap / check-budget / none
}

tuning = {
  maxBossChecksPerAbsence: 3,   # 默认 3，安全 2–4
  stallThreshold: 5,            # 默认 5，安全 3–8
}
```

> **`walkStep` 是 2026-12-10 复审补上的第七个函数。** 旧文的状态机（L248「留在非 Boss 层时 `floor+1`」、L266「走过非 Boss 层 → +1」）只把楼层推进写成**散文**，六个 API 函数没有一个做它。于是系统 18 只有两条路：自己写 `p.floor += 1`（违反 R1「唯一写者」L106，且 AC26 的白名单原本看不见 `floor`），或凭空发明一个未命名的函数。**`walkStep` 补上这个原语**，并进入 R1 的写者清单与 AC26 的白名单。它只在 `!isBossFloor(floor) && floor < floorCount && !cleared` 时 +1，其余原样返回——Boss 层的下一步永远是 `recordOfflineCheck`/`recordManualAttempt`，不是走。
>
> **`tuning` 必须注入（2026-12-10 复审补上）。** 旧签名 `createProgressionRules(floorTable)` 只收楼层表，`STALL_THRESHOLD` / `MAX_BOSS_CHECKS_PER_ABSENCE` 却是模块常量——AC17（`N=2`）与 AC18（100 层）无法在不改源码的前提下测，且违反「数值数据驱动、绝不硬编码」。两者从 `data/config.json`（现有 `{value,min,max,step}` 形状）读入。**`checks` 在 `recordOfflineCheck` 内钳制到 `N`（`min(checks+1, N)`）**，与 `losses` 的钳制（R3 L127）对称——R3 L136 的论证「纯函数不能依赖调用方不再调用」同样适用于 `checks`。

| 禁止 | 理由 |
|---|---|
| 读时钟 | 缺席由系统 18 / 20 决定，本系统只被告诉「开始了」 |
| 读 RNG | 与随机无关 |
| 写 `levels` / `equip` / `bag` | 它只拥有 `progression` 一片 |
| 自己调 `resolveBoss` | 它读结果，不跑战斗（→ 15；`BuildError` 由 18/在线提交路径捕获） |

**本系统不决定「推进多久」。** 那是系统 18 的段驱动器。本系统只在每一步问「还能不能走」。

> **为什么分成 `recordOfflineCheck` / `recordManualAttempt` 两个入口（本修订修正）。** E4 明确：在线手动提交**不消耗**缺席的检验预算（否则玩家一天只能试 3 次，那是惩罚）。旧 API 只有一个 `onBossResult(p, result)`，没有模式参数，且 AC10 无条件 `checks += 1`——结果是在线提交五次就让 `checks = 5`，破坏不变量 `checks ∈ [0, N]`。拆成两个入口后：离线 `checks = min(checks+1, N)`（钳制，见 R8），在线 `checks` 不变。**两者都走同一个「失败清零/加一」的连败逻辑**，只有 `checks` 的记账不同。

> **为什么 `canWalk` 与 `maySubmit` 是两个谓词（本修订修正）。** 旧文只有一个 `canAdvance`，同时回答「自动路能否继续」与「玩家能否提交」，于是 `stalled` 会**同时封住两者**——但「打赢才清零」的进攻手段正是提交，形成永久软锁，与「防止永久软锁的兜底」这一初衷相反。现在：**`stalled` 只封离线自动推进（`canWalk=false`），手动提交始终允许（`maySubmit=true`）**，玩家打赢即清零（R4）。这符合「NOT 缺席惩罚」anti-pillar：探测器让路停下等玩家判断，而不是把玩家关在门外。

> **为什么 `createProgressionRules(floorTable, tuning)` 而非模块级常量。** `FLOOR_COUNT` 与 Boss 层位置来自系统 4 的楼层表，不是写死的 15——否则 AC18（Alpha 100 层）无法在不打补丁的情况下测试，也不符「配置值从数据文件读、绝不硬编码」。**`STALL_THRESHOLD` 与 `MAX_BOSS_CHECKS_PER_ABSENCE` 走同一条注入路径（2026-12-10 复审补上）**：旧签名只收楼层表，AC17 的 `N=2` 无法构建。两者从 `data/config.json` 读，与 `floorTable` 一起作为构造参数传入后，「纯函数」才在字面上成立，且测试可在不动源码下换旋钮。

### States and Transitions

**本系统拥有的「状态」就是 `progression` 四个字段。** `stopReason` 是输出，不是持久字段之一（它由 `progression` 与当前层推导）。

```
canWalk(p) = p.floor <= FLOOR_COUNT
         and p.consecutiveBossLosses < STALL_THRESHOLD      # 5
         and p.checksThisAbsence < MAX_BOSS_CHECKS_PER_ABSENCE # 3
         and not p.cleared

maySubmit(p) = not p.cleared            # stalled 不阻止手动提交；通关才阻止
              and isBossFloor(p.floor) and not isBossCleared(p.floor)
```

> **`isBossFloor(p.floor)` 是 2026-12-10 复审补上的前置条件。** 旧文只写 `not p.cleared`，于是新档在第 1 层「可以提交 Boss 检验」——本系统不该允许非 Boss 层的提交，却把这条门禁甩给了 UI。现要求调用方（或 `maySubmit` 自身）检查当前层是 Boss 层。`isBossCleared(floor)` 在 `cleared` 为真或该 Boss 已被打赢（`floor` 已越过它）时为真——MVP 里因「打赢即前进」，等价于 `!cleared`，但写明可让 Alpha 的多 Boss 语义不靠推断。

**状态机**（以一次缺席为单位）：

```
[absence start] → resetAbsence()  → checksThisAbsence = 0
      ↓
   walk floors → 每步 canWalk()；非 Boss 层则 walkStep() → floor+1
      ↓
   到达 Boss 层（5/10/15）→ 先做 Boss 检验（不是一到就报 floor-cap）
      ├─ passed=true  → losses=0, checks+=1
      │                 if floor=15 then cleared=true, floor-cap
      │                 else floor+1, continue
      ├─ passed=false → losses=min(losses+1,5), checks=min(checks+1,N)
      │                 → stopReason = (losses'>=5 ? 'stalled' : 'boss-lost'), END absence
      ↓
   losses>=5 → stalled, 停离线自动推进（BLOCK 手动提交？否——maySubmit 仍真）
      ↓
   checksThisAbsence >= N → check-budget, END absence
      ↓
   时间耗尽（由系统 18 判定）→ time-expired（18 的 outcome，非本系统枚举）
```

| 触发 | `floor` | `losses` | `checks` | `cleared` | `stopReason` | 阻塞？ |
|---|---|---|---|---|---|---|
| 缺席开始 | 不变 | 不变 | **0** | 不变 | `none` | 否 |
| 走过非 Boss 层（`walkStep`） | **+1** | 不变 | 不变 | 不变 | `none` | 否 |
| Boss 赢（<15） | +1 | **0** | +1 | 不变 | `none`（或 `check-budget`，若 `checks` 撞顶，见 AC17） | 否 |
| Boss 15 赢 | 15 | **0** | +1 | **true** | `floor-cap` | 是（终局） |
| Boss 输（未达阈值） | 不变 | **+1**（钳制 ≤5） | +1 | 不变 | `boss-lost` | 否 |
| 输到第 5 次 | 不变 | 5 | +1 | 不变 | `stalled` | **是（只封离线）** |
| 本次缺席第 3 次检验 | 不变 | 不变 | 3 | 不变 | `check-budget` | 否 |

**不变式**：`floor` 单调不减；`consecutiveBossLosses ∈ [0, 5]`（到 5 就钳制并阻塞离线）；`checksThisAbsence ∈ [0, 3]`（`recordOfflineCheck` 内钳制，见 R8）；`cleared` 一旦为 true 永不为 false；**`cleared ⇒ floor = FLOOR_COUNT 且 losses = 0`**（迁移存档若破坏此式，F2 可能派生 `stalled` + `maySubmit=false` 的死态，系统 1 迁移须保证此式）。

### Interactions with Other Systems

**上游（3 个，本修订修正）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **4** floor-and-boss-definitions | **硬** | 楼层表行数（= `FLOOR_COUNT`）、带 `bossId` 的楼层（= `BOSS_FLOORS`）、Boss 在哪几层 | ✅ 系统 4 的下游表列了本系统 |
| **15** boss-build-check | **硬** | `BossOutcome.passed` **一个布尔** | ✅ 系统 15 的下游表列了本系统 |
| **7** xp-and-levels | **硬（反向义务）** | 不调用；依赖其 `isCapped` 真的在撞顶处丢弃 XP。本系统**不读 level、不读 levelCap**（R6） | ⚠ 系统 7 第 399 行把本系统列为 `isCapped` 的硬消费者，与本系统 R6 矛盾；见 X6 |

> **本系统不读 `levelCap`，也不读 `level`。** R6（用户裁定 2026-12-07）让 Boss 成为门、让等级成为背景；`levelCap` 的全部行为由系统 7 承担。旧文的依赖表把 `levelCap` 列为输入、把 `combat-resolution` 与 `attributes-and-derived-stats` 列为依赖，都是「系统尚未设计时按大致相关」列的，**本修订删除**。系统 4 第 25 行「系统 16 读 `levelCap`」与系统 7 第 399/534 行同样矛盾于这条裁定，记为 X6（归系统 4/7 改，不在本文件）。
>
> **`FLOOR_COUNT` / `BOSS_FLOORS` / `FLOOR_MINUTES` 都是派生量，不是上游发布的独立常量。** `FLOOR_COUNT = floorTable.length`；`BOSS_FLOORS = floors.filter(f => f.bossId != null).map(f => f.floor)`；`FLOOR_MINUTES` 是系统 10 `floorTimeSec` 在其 20 s/场锚点处的值（= 2400 s = 40.0 min），**只在设计期核算 F3 时用，运行时不存在**。见 X7。

**下游（2 个，均无 GDD）**：

| 系统 | 硬/软 | 读什么 |
|---|---|---|
| **18** offline-simulation | **硬** | `canWalk()` / `walkStep()` / `recordOfflineCheck()` / `resetAbsence()`；并把 `stopReason` 与本系统 `'time-expired'` 合成 `AbsenceOutcome` 给 21 |
| **21** return-summary-panel | **软** | 18 给的 `AbsenceOutcome`（`stopReason` 或 `'time-expired'`）、`floor` |

**本系统要求上游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 15 的 `passed` 必须是纯布尔，不带「差点过」 | 本系统无法计数 |
| 系统 4 的 `FLOOR_COUNT` 与「哪些层是 Boss」必须自洽 | R7 的终点可能不存在 |
| 系统 7 的 `isCapped` 必须真的丢 XP | R6 的「level_cap 只封 XP」就没有封住任何东西 |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 18 每次缺席开头都调 `resetAbsence()` | `checksThisAbsence` 永不归零，第二次缺席立刻 `check-budget` |
| 系统 18 每层都调 `canWalk()`（离线） | 阻塞型停止被忽略，队伍带错的答案继续撞墙 |
| 系统 18 用 `walkStep()` 推进非 Boss 层，而非直接写 `p.floor` | 违反 R1「唯一写者」，且 AC26 只能看见 `progression.ts` 内的写入 |
| 系统 18 把 `'time-expired'` 与本系统的 `stopReason` 合成 `AbsenceOutcome` | 时间耗尽的晨报无法生成（报 `'none'` = 谎报） |
| 系统 18/在线路径不阻止 `maySubmit` | `stalled` 玩家永久软锁 |
| 系统 21 显示 18 的 outcome | 玩家分不清「卡住」和「出 bug」 |
| **无人**写 `progression` 四字段 | 在线与离线分叉（R1） |

**本系统明确不做**：推进时钟（→ 18）、跑战斗（→ 15）、算 XP（→ 7）、定义楼层（→ 4）、组装属性（→ 8）。

## Formulas

### F1 — 能不能继续走

The `canWalk` formula is defined as:

```
canWalk(p) = p.floor <= FLOOR_COUNT
           AND p.consecutiveBossLosses < STALL_THRESHOLD
           AND p.checksThisAbsence < MAX_BOSS_CHECKS_PER_ABSENCE
           AND NOT p.cleared
```

> **第一项是 `<=`，不是 `<`（2026-12-10 复审修正）。** 第 15 层**是 Boss 15 的竞技场**，到达 15 层不等于通关——Boss 15 仍须检验（R7）。若写 `<`，`15 < 15` 为假，离线驱动器在第 15 层前就停下、永远不做 Boss 15 检验，`cleared` 只能靠手动，**离线不可通关**；Overview 的「12 h/24 h → 通关」行（第 36–39 行）也随之不可达。写成 `<=` 后 `{floor 15, losses<5, checks<3, cleared:false} → true`，语义是「竞技场已到、还有一次检验待做」。写侧不变量 `floor ≤ FLOOR_COUNT`（R7）保证该条件在合法状态下恒真，`<=` 因此等价于删去 floor 项、仅靠 `NOT cleared`；保留它只是为了对损坏存档（`floor > 15`）仍返回 false。

**四个条件全部为真才继续。** 任一为假 → 停，并按 R5 给出理由。**`maySubmit(p) = NOT p.cleared` 是独立的第二个谓词**（手动提交只受通关阻止，不受 `stalled` 阻止，见 R8）。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `p.floor` | int | 1–15 | `progression` | 当前楼层 |
| `p.consecutiveBossLosses` | int | 0–5 | `progression` | 同一 Boss 连败（钳制于阈值） |
| `p.checksThisAbsence` | int | 0–3 | `progression` | 本次缺席已用检验 |
| `p.cleared` | boolean | — | `progression` | 已打赢 Boss 15 |
| `FLOOR_COUNT` | int | 15 | 系统 4（楼层表行数） | 楼层总数 |
| `STALL_THRESHOLD` | int | 5 | 本系统 | 连败上限 |
| `MAX_BOSS_CHECKS_PER_ABSENCE` | int | 3 | 本系统 | 缺席检验上限 |

**Output Range:** `true` / `false`。

**Example:** `{floor 10, losses 1, checks 2, cleared false}` → `10 < 15 ✅ AND 1 < 5 ✅ AND 2 < 3 ✅` → `true`。
`{floor 10, losses 1, checks 3, cleared false}` → 第三条假 → **`false`，`check-budget`**。

**Boundaries:**

| 输入 | 结果 |
|---|---|
| `floor = 14` | `true`（还能走到 15） |
| `floor = 15, cleared = false` | **`true`**（到达 Boss 15 的竞技场，须再检验） |
| `floor = 15, cleared = true` | **`false`，`floor-cap`** |
| `losses = 4` | `true`（第 5 次才停） |
| `losses = 5` | **`false`，`stalled`**（只封离线；`maySubmit` 仍 true） |
| `checks = 3` | **`false`，`check-budget`** |
| `floor = 15, cleared = true, losses = 5` | `false`；**理由优先报 `stalled`**（见 F2 的优先级） |

**Invariants:** `floor` 单调不减；`cleared` 一旦 true 永不为 false；`canWalk` 单次缺席内只会从 `true` 变 `false`（`resetAbsence` 之后才可能回头）。**注意：`canWalk` 从 `false` 变 `true` 是可能的——当玩家手动打赢（R4 清零 `losses`）后，`stalled` 解除。因此旧的「单次缺席内单调」表述已改为「除非清零否则只会变 false」。**

### F2 — 停机理由的优先级

The `stopReason` formula is defined as:

```
stopReason(p) =
  if p.consecutiveBossLosses >= STALL_THRESHOLD          → 'stalled'       # 阻塞型（只封离线），最高
  if p.cleared                                          → 'floor-cap'     # 终局
  if p.checksThisAbsence >= MAX_BOSS_CHECKS_PER_ABSENCE → 'check-budget'  # 延后型
  else                                                  → 'none'
```

**顺序是有意义的，不是任意的。**

| 优先级 | 理由 | 为什么在这个位置 |
|---|---|---|
| 1 | `stalled` | **阻塞型**。如果玩家现在必须接手，其他理由都是次要的 |
| 2 | `floor-cap` | 终局，也是阻塞型——已经通关，没有更多可走 |
| 3 | `check-budget` | **延后型**。它只说明这次缺席到此为止，不该盖过前两者 |

> **`stalled` 高于 `floor-cap` 的边界情形**：`floor 15, cleared true, losses 5`。按优先级报 `stalled`——但**这实际上不可达**：`cleared` 为真必须赢下 Boss 15，而赢会把 `losses` 清零（R4）。**记下它不可达，而不是假装需要一个特判。**

**Output Range:** `'none'` / `'check-budget'` / `'floor-cap'` / `'stalled'`（**本公式不产出 `'boss-lost'`**——它是 R3 在失败那一刻置入的事件值；`'time-expired'` 由系统 18 合成）。
注意 **`'boss-lost'` 不由本公式产生**——它由 R3 在失败那一刻直接置入，因为它是事件而不是状态。**`'time-expired'` 更不在本公式里**——它由系统 18 在其 `AbsenceOutcome` 中合成（R5 说明），因为本系统不读时钟。

**Example:** `{floor 10, cleared false, losses 5, checks 3}` → `'stalled'`（不是 `'check-budget'`）。

**Boundaries:**

| 输入 | 结果 |
|---|---|
| `{10, 0, 0, cleared false}` | `'none'` |
| `{10, 5, 3, cleared false}` | `'stalled'` |
| `{15, 0, 3, cleared true}` | `'floor-cap'` |
| `{15, 0, 3, cleared false}` | `'check-budget'`（到 15 层但 Boss 未打赢，预算耗尽） |
| `{10, 0, 3, cleared false}` | `'check-budget'` |

**Invariants:** 返回值恒在枚举内；`'none'` 当且仅当 `canWalk` 为真（除 `'boss-lost'`、`'time-expired'` 两个事件性理由）。**注意 `stalled` 为真时 `canWalk` 为假但 `maySubmit` 为真**——派生理由不区分这两个谓词。

### F3 — 一次缺席能走多深

The `absenceDepth` formula is defined as (a design check, not runtime):

```
slots            = floor(hours × 60 / FLOOR_MINUTES)          # 本次缺席能走完的整层数
clearedThrough   = min(startFloor + slots − 1, FLOOR_COUNT)   # 走完且离开的最后一层
absenceDepth     = min(clearedThrough + 1, FLOOR_COUNT)       # 到达（可能正打）的层
bossChecks       = count(f in BOSS_FLOORS where startFloor <= f <= clearedThrough)
```

> **两处 2026-12-10 复审修正（不改变任何印刷行，只修正一般式）。**
> ① **`bossChecks` 必须穿入 `startFloor`。** 旧式 `count(f <= depth)` 会把**玩家脚下已经打死的 Boss** 也算进去：从第 10 层回来、8 h → 旧式给 3，实际只有 Boss 10 与 Boss 15 两次（Boss 5 已死）；从第 13 层回来 → 旧式给 3，实际只有 Boss 15 一次。旧表全部从第 1 层起，所以掩盖了这个错误。改成 `startFloor <= f <= clearedThrough`。
> ② **到达层的 Boss 只有在时间预算真的够打它时才算。** 旧式用 `f <= depth`，而 `depth` 是「到达层」，会把站在到达层、时间已不足一层预算的 Boss 也计入：9.5 h 从第 1 层 → 走完 14 层（1–14）、到达 15，但只剩 10 min 不足一层，Boss 15 未打 → 实际 2 次，旧式给 3。改用 `clearedThrough`（`slots` 走完后离开的最后一层）计数。印刷行全是 40 min 的整数倍，故不受影响。

**这是设计期的核算，游戏里不运行。** 它的用途是回答唯一重要的问题：**`N = 3` 到底约束了什么？**

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `hours` | number | 0.5–168 | 输入 | 缺席时长 |
| `startFloor` | int | 1–15 | `progression.floor` | 缺席开始时的楼层（**旧文漏了它**：从第 10 层回来的玩家不是从第 1 层走） |
| `FLOOR_MINUTES` | number | 40.0 | 系统 10 F1（20 s/场锚点） | 每层预算（20 房 × 110 s + 10 场 × 20 s），**设计期标称值** |
| `BOSS_FLOORS` | int[] | `[5, 10, 15]` | 系统 4（带 `bossId` 的楼层） | Boss 层 |

**Output Range:** `absenceDepth ∈ [1, 15]`；`bossChecks ∈ [0, 3]`。

**Example:** 24 h 从第 1 层 → `1 + floor(24 × 60 / 40) = 37`，封顶到 15 → **第 15 层**，`bossChecks(15) = 3`（第 5、10、15 层）。

> **`FLOOR_MINUTES = 40.0` 是标称值，不是常量。** 系统 10 的 `floorTimeSec` 在 36.7–48.0 min 间随战斗时长浮动。8 h 缺席从第 1 层起在 48 min/层时只到**第 11 层**、在 36.7 min/层时到**第 14 层**——8 h 行的「13」是 40 标称值，**不稳健**。12 h 行在任何层时间下都跑完 MVP（720/48 = 15 层）。F3 的全部「层数」都是 40.0 标称下的值，标注为标称；AC 的验证列写「重算 F3」而非「字面」。
>
> **本修订里层数为何全都 +1。** `absenceDepth` 现在收 `startFloor`、返回的是**到达的层号**（`startFloor + 推进次数`）。从第 1 层起，满 8 h 推进 12 次、落在**第 13 层**——旧文报 12，把「推进了几层」和「层号」混为一谈。下表所有「层」都是到达的层号，「时间可走」是 15 层封顶前的标称深度。

**The table that matters** (all-pass, MVP 15 floors, **从第 1 层起**):

| 缺席 | 时间可走（标称） | 实际到层（N=3） | 检验 | `N=3` 生效？ | `N=2` 生效？ |
|---|---|---|---|---|---|
| 8 h | 13 | 13 | 2 | ❌（时间耗尽在第 13 层） | **✅ 停在第 11 层** |
| 12 h | 19 | 15 | 3 | ❌（跑完 MVP → `floor-cap`） | **✅ 停在第 11 层** |
| 24 h | 37 | 15 | 3 | ❌（跑完 MVP → `floor-cap`） | **✅ 停在第 11 层** |
| 72 h | 109 | 15 | 3 | ❌（跑完 MVP → `floor-cap`） | **✅ 停在第 11 层** |
| 168 h | 253 | 15 | 3 | ❌（跑完 MVP → `floor-cap`） | **✅ 停在第 11 层** |

**结论：`N = 3` 在 MVP 里永不生效；`N = 2` 在 8 h 起就生效（不等 12 h）。** 见 Overview 与 OQ1。**「实际到层」列是 N=3 下的结果；N=2 下它是第 11 层（赢下 Boss 10、预算用尽）。** 这张表两列必须分开读。**另请注意：12 h 以上，全胜缺席一整夜就跑完整个 15 层 MVP**——它是 `floor-cap` 结束，不是 `time-expired`。这正是 Pillar 2 在工作（路自己走到头），也意味着停滞只可能通过一次**结束缺席的失败**出现。

**Alpha 的形状**（100 层，Boss 每 5 层，共 20 个）：

| 缺席 | 时间可走 | 检验（未截） | `N=3` 把队伍停在哪 |
|---|---|---|---|
| 8 h | 13 | 2 | 不触发（时间耗尽，第 13 层） |
| 12 h | 19 | 3 | **触发，停在第 16 层**（打赢 Boss 15 后「先移后查」） |
| 24 h | 37 | 7 | **停在第 16 层**（7 次被截到 3） |
| 72 h | 109 → 封顶 100 | **20** | **停在第 16 层** |
| 168 h | 253 → 封顶 100 | **20** | **停在第 16 层** |

> **本修订修正了四处 Alpha 表错误。** ① 12 h 行旧文写「不触发（恰好 3）」——**错**：`>=` 让恰 3 次就触发，停在第 16 层。② 24/72/168 h 旧文写「第 15 层」——**错**：打赢 Boss 15 后 `floor` 先移到 16，再因 `checks = 3` 停下（「先移后查」，与 AC17「赢 Boss 10 停在第 11 层」同一逻辑）；Alpha 里 16 < 100，不是 `floor-cap`。③ 72 h/168 h 检验数旧文写 21/50——**错**：封顶到 100 层后 Boss 层是 5…100 共 **20** 个。④ 8 h 行旧文写「第 12 层」——**错**：带 `startFloor` 后，第 1 层 + 推进 12 次 = **第 13 层**。

**Alpha 里它立刻变成唯一的刹车。** 这就是这个数的真实归属。

**Invariants:** `bossChecks` 是有效楼层区间的单调不减函数；`N` 只有在 `bossChecks >= N` 的缺席长度下才可能被触及（`>=` 而非 `>`——Alpha 12 h 行「恰好 3 次」就会触发，见下）。**但「触及」不等于「截断一次合法转换」**：MVP 里第三次检验恰是最后一个可用检验（Boss 15），之后无检验可失，所以行为上 `N=3` 不损失任何推进（AC16）。

### F4 — 连败到停滞需要几次缺席

The `absencesToStall` formula is defined as:

```
absencesToStall = ceil(STALL_THRESHOLD / max(1, lossesPerAbsence))
lossesPerAbsence = 1        # 由 R3 固定：一次失败结束本次缺席
```

**因为 R3，`lossesPerAbsence` 恒为 1**（除非玩家中途打赢别的 Boss 清零）。所以：

```
absencesToStall = ceil(5 / 1) = 5
```

> **`lossesPerAbsence = 1` 只对离线缺席成立。** 在线玩家可以在一小时内手动输满 5 次就触发停滞（E4）。所以 `absencesToStall = 5` 是「5 次**缺席**」，在线场景下它等于「5 次手动失败、可能同一天内完成」。`ceil(STALL_THRESHOLD / max(1, lossesPerAbsence))` 里的 `max(1, ·)` 在在线路径会取到 `lossesPerAbsence > 1`，结果 **1**（一次会话内停滞）。

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `STALL_THRESHOLD` | int | 5（可调 3–8） | 本系统 | 触发停滞的连败数 |
| `lossesPerAbsence` | int | 1（离线） | 由 R3 推出 | 一次缺席最多几次失败；在线可 >1 |

**Output Range:** 离线恒为 **`STALL_THRESHOLD`**（= 5 在 R3 成立时）；**安全范围内 3–8**。在线可低至 **1**（一次会话内输满）。
**Example:** 玩家每次回来都在 Boss 10 输一次，不改配装 → 第 5 次回来时 `stalled`。

**Boundaries:**

| 情况 | 结果 |
|---|---|
| 每次缺席都输 | 5 次缺席后停滞 |
| 中途打赢同一个 Boss | `losses` 清零，重新计 |
| 中途换 Boss | `losses` 清零（R4） |
| 一次缺席连输两次 | **不可能**（R3 让第一次失败就结束缺席） |

**Invariant:** 停滞**不可能**在单次缺席内触发。这不是缺陷，是 Pillar 2 的「探测器，不是长度调节器」的字面含义。

## Dependencies

**上游（3 个）**：

| 系统 | 硬/软 | 接口 | 双向一致？ |
|---|---|---|---|
| **4** floor-and-boss-definitions | **硬** | `FLOOR_COUNT`（= 楼层表行数）、`BOSS_FLOORS`（= 带 `bossId` 的楼层） | ✅ 系统 4 第 482 行已列出本系统 |
| **15** boss-build-check | **硬** | `BossOutcome.passed`（一个布尔） | ✅ 系统 15 的下游表已列本系统 |
| **7** xp-and-levels | **硬（反向义务）** | 不调用；依赖其 `isCapped` 真的丢 XP。本系统不读 level / levelCap（R6） | ✅ 系统 7 已于 2026-12-07 同步（X6 已落：不再把 16 列为 `isCapped` 消费者） |

**下游（2 个，均无 GDD）**：

| 系统 | 硬/软 | 读什么 |
|---|---|---|
| **18** offline-simulation | **硬** | `canWalk()` / `walkStep()` / `recordOfflineCheck()` / `recordManualAttempt()` / `resetAbsence()`；合成 `AbsenceOutcome`（含 `'time-expired'`）给 21 |
| **21** return-summary-panel | **软** | 18 的 `AbsenceOutcome`（`stopReason` 或 `'time-expired'`）、`floor` |

**本系统要求上游做的（反向义务）**：

| 义务 | 若未履行 |
|---|---|
| 系统 15 的 `passed` 是纯布尔 | 本系统无法计数 |
| 系统 4 的 `FLOOR_COUNT` 与 Boss 层自洽 | R7 的终点可能不存在 |
| 系统 7 的 `isCapped` 真的丢 XP | R6 的「只封 XP」没封住任何东西 |
| **系统 3/4/9 提供 per-band 强度上限；系统 11 处理停滞窗口的宝箱累积** | 等级轴被封后，装备轴仍按频率产出同形装备 → wait 仍能变强（X1）；且停滞窗口按频率累积同 band 宝箱（OQ7） |

**本系统要求下游做的**：

| 义务 | 若未履行 |
|---|---|
| 系统 18 每次缺席开头调 `resetAbsence()` | 第二次缺席立刻 `check-budget`（E3） |
| 系统 18 每层调 `canWalk()` 并用 `walkStep()` 推进（离线），不直接写 `floor` | 阻塞型停止被忽略；或违反 R1 唯一写者 |
| 系统 18 合成 `'time-expired'` outcome 给 21 | 时间耗尽的晨报无从生成 |
| 系统 18/在线路径不阻止 `maySubmit` | `stalled` 玩家永久软锁 |
| 系统 21 显示 18 的 outcome | 玩家分不清「卡住」和「出 bug」 |
| **无人**写 `progression` 四字段 | 在线与离线分叉（R1） |

**本系统明确不做**：推进时钟（→ 18）、跑战斗（→ 15）、算 XP（→ 7）、定义楼层（→ 4）、组装属性（→ 8）、**决定装备的 per-band 强度上限（→ 3/4/9，X1）**。

## Tuning Knobs

**2 个旋钮，且只有一个在 MVP 里能被观察到。**

| 旋钮 | 当前 | 来源 | 安全范围 | 调高 | 调低 |
|---|---|---|---|---|---|
| **`MAX_BOSS_CHECKS_PER_ABSENCE`** | **3** | 本系统（概念第 156 行） | **2–4** | 4 时 Alpha 的 72 h 缺席能推更远，安全网变松 | 2 时 MVP 里立刻生效（赢下 Boss 10 后预算用完）——**这是 MVP 里唯一能让它可见的值** |
| **`STALL_THRESHOLD`** | **5** | 本系统（概念第 157 行） | **3–8** | 玩家要更多次回来才被停；高于 8 时探测器形同虚设（玩家早就放弃了） | 低于 3 时长按「反复试」的正常行为会被误判 |

**不是旋钮的值**：

| 值 | 归属 | 为什么本系统不能调 |
|---|---|---|
| `FLOOR_COUNT = 15` | 系统 4 | 楼层数是范围决定 |
| `FLOOR_MINUTES = 40.0` | 系统 10 | 每层预算是系统 10 的锚点 |
| `BOSS_FLOORS = [5,10,15]` | 系统 4 | 墙的位置 |
| `levelCap = 20/30/40` | 系统 4 R8 | Pillar 6 的数值 |
| 「失败结束缺席」 | R3 | 这是 Pillar 5 的推论，不是调参 |
| 「按 Boss 实例计连败」 | R4 | 用户裁定 2026-12-07 |

**旋钮交互**：

| 配对 | 交互 |
|---|---|
| **`MAX_BOSS_CHECKS_PER_ABSENCE` ↔ MVP 的 15 层** | **这是本系统最重要的交互**：`N=3` 在 MVP 里永不生效，因为整局只有 3 次检验。要观察它，二选一：把 `N` 降到 2，或等 Alpha 的 100 层 |
| `MAX_BOSS_CHECKS_PER_ABSENCE` ↔ `STALL_THRESHOLD` | 上限越紧，每次缺席产生的失败越少。`N=3` 时一次缺席最多 1 次失败（R3），所以两者互不干扰；但若 R3 被改动（例如允许败后继续），它们会立刻互相盖过 |
| `STALL_THRESHOLD` ↔ 玩家的耐心 | 5 次尝试。离线玩家每天回来一次 ≈ 5 天；**但在线玩家可以在一小时内输满 5 次就触发**（E4），所以它其实是「5 次失败」而非「5 天」。这是个**产品决定**，不是数值决定——它是防止「永久软锁」的兜底，不是校准过的平衡值。**注意：它只封离线自动推进，手动提交永远开着，所以不会真的软锁。** |

**验证表**（改任何值后重跑 F3 / F4）：

| 配置 | 结果 | 结论 |
|---|---|---|
| `N=3`, MVP 15 层 | 永不生效 | ❌ 死规则（OQ1） |
| `N=2`, MVP 15 层，8 h 缺席 | 赢下 Boss 10 后停在**第 11 层**（预算用完） | ✅ 可观察 |
| `N=3`, Alpha 100 层，24 h 缺席 | 停在**第 16 层**（7 次检验被截到 3） | ✅ 安全网生效 |
| `STALL_THRESHOLD=5`, 每次缺席输一次 | **5 次缺席**后停滞 | ✅ 与 F4 一致 |

## Cross-References

### 本设计对既有文档提出的改动

| # | 文档 | 改动 | 状态 |
|---|---|---|---|
| **X1** | `floor-and-boss-definitions.md` R10 / `item-and-affix-model.md` / `loot-and-auto-pickup.md` / `chest-system.md` | **本修订证伪了旧说法。** `lootBand` 只调掉落**频率**、不调形状（band 1/2 的传奇 `k_max=4`、PEN 90%，彼此同形）；系统 3 预算恒定 `B=24`。所以**不存在**「验证 `lootBand` 就封住 Pillar 6」这件事。真正的 per-band **强度**上限（随 band 变的预算 / `k_max` / PEN 上限）必须由系统 3/4/9 提供，否则「挂在高 band 不往前走」会以更高频率抽到同形装备。**2026-12-10 更正：** band 0 已于 2026-12-08 收窄为普通/稀有（`loot-and-auto-pickup.md:134/141`），故 band 0 已封、band 1/2 未封；band 1 是否保留 epic 是 loot OQ6（Pillar 6 决策）。**且本系统 X1 的同一证明也否定了宝箱系统「同 band 宝箱不产新强度」的辩护**——停滞窗口（R3 一败结束缺席 + 不重走房间 + 宝箱照常累积）会产出同 band 装备，见 OQ7 | ⏳ **已立案**：系统 3 的 OQ8（2026-12-07，阻塞 Pillar 6），联动系统 9 的 D7/OQ6 与系统 11 的停滞窗口；待 Stage A 前裁定（见 OQ2 / OQ7） |
| **X2** | `systems-index.md` 行 16 的 `Depends On` | 列出了 `combat-resolution` 与 `attributes-and-derived-stats`，但本系统**一个都不读**。真实依赖是 4、15、7（反向义务），下游 18、21 | ✅ **已落**（2026-12-07：索引行 16 与叙述已改为 4/15/7，删 5、6） |
| **X3** | `game-concept.md` 第 156 行 | 「N = 2–3 次 Boss 检验/缺席」在 MVP 的 15 层里是死规则。**概念无需改**——它说的是 100 层。但需要在系统 16 的 GDD 里记下这个失效范围，否则 Stage A 会以为它校准过 | ✅ 本文件是记录处 |
| **X4** | `xp-and-levels.md` R4 / F3 | 本系统依赖 `isCapped` 真的丢 XP。系统 7 的 E1 已确认「撞顶后刷低层仍能获得装备，但 XP 全部丢弃」 | ✅ 系统 7 已落 |
| **X5** | `state-envelope-and-migrations.md` 第 118 行 | `progression` 片从三字段扩为**四字段**：新增 `cleared: boolean`（R1/R7）。这是 `floor-cap` 与「到 15 层但 Boss 未打赢」可区分的前提。**取代旧文预留给 `lastBossId` 的位置**（已证 `lastBossId` 可推导，见 OQ3）。需系统 1 批准 | ✅ **已落**（2026-12-07：信封片表加入 `cleared`，注明 `progression` 升 version 2、`migrate: {1: …cleared:false}`；代码实现记为信封 OQ7） |
| **X6** | `floor-and-boss-definitions.md` 第 25 行 / `xp-and-levels.md` 第 399、534 行 | 三处都把本系统描述为 `levelCap` / `isCapped` 的消费者，与 R6（不读 level、不读 levelCap）矛盾。R6 是 2026-12-07 用户裁定，**晚于且高于这三处**，须由系统 4/7 改 | ✅ **已落**（2026-12-07：系统 4（中英）与系统 7 的这三处均已按 R6 改写） |
| **X7** | `auto-explore-and-encounters.md` F1 / `floor-and-boss-definitions.md` | `FLOOR_COUNT`、`BOSS_FLOORS`、`FLOOR_MINUTES` 在本系统与注册表里被当成上游发布的独立常量，但**上游从未发布它们**：`FLOOR_COUNT` 应派生自楼层表行数，`BOSS_FLOORS` 派生自带 `bossId` 的楼层，`FLOOR_MINUTES` 是系统 10 `floorTimeSec` 在 20 s/场锚点处的值（40.0，仅在设计期核算 F3 时用）。建议在注册表登记 `FLOOR_COUNT` 与派生关系，或在系统 4/10 各加一条派生导出 | ✅ **已落**（2026-12-07：注册表新增 `FLOOR_COUNT`、`BOSS_FLOORS` 两个派生条目；`FLOOR_MINUTES` 记在 notes） |

### 本系统引用的其他文档的数值

| 文档 | 章节 / 行 | 引用的内容 |
|---|---|---|
| `game-concept.md` | 155–161 | Pillar 2 六行缺席契约（表头在第 154 行，六行在第 156–161 行） ← 整个系统 |
| `game-concept.md` | 150 | 「只有 Boss 5 连败是阻塞型」 ← R2 的延后型 |
| `game-concept.md` | 156 | 「推进上限 N = 2–3 次检验/缺席」 ← `MAX_BOSS_CHECKS_PER_ABSENCE` |
| `game-concept.md` | 157 | 「同一 Boss 5 连败」 ← R4 |
| `game-concept.md` | 159 | 「100 层之后终局态」 ← R7 |
| `game-concept.md` | 160 | 「手动/提交重试的败北计入」 ← E4 |
| `game-concept.md` | 209–226 | Pillar 6 与「NOT 缺席惩罚」 ← R2 / R6 |
| `floor-and-boss-definitions.md` | R8 / F5 | `levelCap = 20 + 10 × bandIndex` ← R6 |
| `floor-and-boss-definitions.md` | 25 | 系统 16 读 `levelCap` ← Dependencies |
| `floor-and-boss-definitions.md` | 437 | `UnknownFloorError`，不夹紧 ← E6 |
| `floor-and-boss-definitions.md` | R10 | `lootBand` ← OQ2 / X1（频率，非强度） |
| `xp-and-levels.md` | R4 / F3 / E1 | `isCapped` 丢 XP ← R6 / X4 |
| `systems-index.md` | 30 | 连败计数归 16 ← R1 |
| `systems-index.md` | 256 | `progression` 片三字段 ← R1（现实为四字段，见 X5） |
| `state-envelope-and-migrations.md` | 118 | `progression` 片 ← R1 / X5 |
| `auto-explore-and-encounters.md` | F1 / 锚点 | `floorTimeSec`（40.0 标称） ← F3 |
| `boss-build-check.md` | R5 | `passed` 纯布尔 ← Dependencies |

### 四条必须写清的澄清

**① `N = 3` 在 MVP 里是死规则。** MVP 只有 3 次检验，所以这个上限永不生效。**它属于 Alpha 的 100 层**（那里 24 h 缺席就 7 次检验，被 `N=3` 截在第 16 层）。要在 MVP 里观察它，必须用 `N = 2`（8 h 起就生效，停在第 11 层）。

**② 上限是延后型，停滞是阻塞型——但停滞只封离线。** 这是概念第 150 行的字面意思。把上限做成阻塞型会违反 Pillar 6 的「NOT 缺席惩罚」。**停滞阻塞的是离线自动推进（`canWalk`），不是手动提交（`maySubmit`）——后者让玩家能靠打赢解除停滞，避免永久软锁。**

**③ 一次失败结束一次缺席。** 所以 5 连败至少横跨 5 次缺席（离线；在线可在一小时内完成）。这是 R3 与 R4 的直接推论，不是单独规则。

**④ 在线手动提交不受 `MAX_BOSS_CHECKS_PER_ABSENCE` 约束，也不被 `stalled` 阻止。** 它只约束离线推进。在线提交走 `recordManualAttempt`（不改 `checks`），且 `maySubmit` 始终为真（除通关）。**两者不同是刻意的**——否则玩家一天只能试 3 次，那是惩罚；而被 `stalled` 锁死更是永久软锁。

## Acceptance Criteria

**下列字面值均于 2026-12-07 在 Python 中核算。** `src/game/` 目前只有 `rules.ts` 与 `save/`，尚**没有** `progression` 模块——AC 的「文件」指各测试最终落地的模块路径（建议 `src/game/rules/progression.ts`，测试 `tests/unit/run-progression/progression.test.ts`）。

### A 组 — `canWalk` / `maySubmit` 与停机理由（F1, F2）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC1** | `{floor 10, losses 1, checks 2, cleared false}` → `canWalk = true` | 字面 |
| **AC2** | `{floor 10, losses 1, checks 3, cleared false}` → `false`, `check-budget` | 字面（边界探针） |
| **AC3** | `{floor 15, losses 0, checks 0, cleared false}` → `canWalk = true`（**到达第 15 层不是通关，Boss 15 仍须打**） | 字面 |
| **AC4** | `{floor 10, losses 5, checks 0, cleared false}` → `canWalk = false`, `stalled`；**但 `maySubmit = true`** | 字面 |
| **AC5** | `{floor 10, losses 5, checks 3, cleared false}` → `stalled`（**优先级高于 `check-budget`**） | 字面（E7） |
| **AC6** | `{floor 14, losses 4, checks 2, cleared false}` → `true` | 边界 |
| **AC7** | 在 `floor∈[1,15]`、`losses∈[0,6]`、`checks∈[0,4]`、`cleared∈{false,true}` 上有界枚举：`stopReason(p) ∈ {'none','check-budget','floor-cap','stalled'}`（**F2 不产出 `'boss-lost'`**；事件性理由单独测，见 AC10） | 不变量（有界域） |
| **AC8** | 在 F2 的状态域内（排除 `boss-lost` 事件路径）：`stopReason(p) = 'none' ⟺ canWalk(p) = true`，双向都测 | 不变量（有界域） |

### B 组 — 计数与清零（R3, R4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC9** | **离线** Boss 赢（`recordOfflineCheck(true)`）→ `losses = 0`，`checks = min(checks+1,N)`；`floor<15` 时 `floor+1`，`floor=15` 时 `cleared=true`/`floor-cap`。**手动** Boss 赢（`recordManualAttempt(true)`）→ **完全相同**（`losses=0`、`floor+1`、15 层置 `cleared`），**唯 `checks` 不变**（R4，用户裁定 2026-12-10） | 字面 |
| **AC10** | **离线** Boss 输（`recordOfflineCheck(false)`）→ `losses = min(losses+1,5)`，`checks = min(checks+1,N)`，`stopReason = (losses'>=5 ? 'stalled' : 'boss-lost')`；**在线** `recordManualAttempt(false)` 输 → `losses` 同样 +1（钳制），**但 `checks` 不变**，`stopReason` 同样按阈值取 `'stalled'`/`'boss-lost'` | 字面（R3/R8） |
| **AC11** | `losses > 0` 时 `floor` 必为 Boss 层且 `cleared = false`；「换 Boss」在 `losses > 0` 时不可达（因换 Boss 须先赢、赢会清零）——**不变量，不测 `lastBossId`** | 结构（R4/OQ3） |
| **AC12** | `resetAbsence()` → `checksThisAbsence = 0`，其余不变 | 字面 |
| **AC13** | **（移入系统 18 集成测试）** 一次缺席的 `resetAbsence`…停止窗口内，`recordOfflineCheck(false)` 至多被调用一次；`losses` 每次缺席最多 +1 | 集成（18） |
| **AC14** | `losses` 恒在 `[0, STALL_THRESHOLD]`：`recordOfflineCheck(false)` 在 `losses = 5` 时返回不变（钳制）；对任意调用路径成立 | 不变量 |

### C 组 — 缺席深度（F3，设计期核算，**验证列 = 重算 F3**）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC15** | 从第 1 层、24 h → 深度 `min(1 + 36, 15) = 15`，`bossChecks = 3` | 重算 F3（标称 40.0） |
| **AC16** | **结构，有界域**：对所有 `h≥0`，`absenceDepth(h, startFloor) ≤ 15` ⇒ `bossChecks ≤ 3 = N` ⇒ **`N=3` 永不截断任何合法转换**（第三个检验是最后一个可用检验，之后无检验可失）。对 `floor∈[1,15]`、`losses∈[0,5]`、`checks∈[0,3]`、`cleared∈{false,true}` 穷举证明；168 h 只是样本，不是证明。**不再断言「`check-budget` 不可达」**——可达状态 `{floor 15, losses 1, checks 3, cleared false}`（赢 Boss 5 → 赢 Boss 10 → 输 Boss 15）会使 F2 返回 `'check-budget'`；该理由可作为**终局后的派生查询值**出现，但作为缺席结局总被 R3 的 `'boss-lost'`/`'stalled'` 抢先（见 AC10） | 结构（有界域穷举） |
| **AC17** | `N = 2` 时，8 h 全胜缺席**赢下 Boss 10** 后停在**第 11 层**，`stopReason = 'check-budget'`（8 h 起即生效，非 12 h） | 重算 F3 |
| **AC18** | Alpha 100 层，24 h 缺席 → 7 次可用检验被 `N=3` 截到 **第 16 层**（先移后查，赢 Boss 15 后 floor=16；16<100 故非 `floor-cap`），`checksThisAbsence = 3` | 重算 F3 |

### D 组 — 停滞（F4）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC19** | 离线每次缺席输一次 → **5 次缺席**后 `stalled` | 字面 |
| **AC20** | 连输 4 → 赢 1（清零、floor 前进）→ 后续再输 → 是 **1 连败**，不是 5（真实序列，见 E8） | 字面（R4） |
| **AC21** | **（移入系统 18 集成测试）** 停滞不可能在单次缺席内触发：因 AC13（一缺席至多 1 次离线失败）且 `STALL_THRESHOLD = 5`，需 ≥5 次缺席 | 集成（18） |

### E 组 — 纯函数与切片所有权（R1, R8）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC22** | 目标模块 `src/game/rules/progression.ts` 中无赋值指向 `{floor, consecutiveBossLosses, checksThisAbsence, cleared}` 之外 | 静态 review |
| **AC23** | 目标模块不引用 `levels` / `equip` / `bag` | `grep -nE 'levels|equip|bag' src/game/rules/progression.ts` 零命中（**注意：`\|` 在 POSIX ERE 里是字面竖线，必须用 `|` 才是「或」；先对含三词的样本文件验证该正则能命中，再要求零命中**） |
| **AC24** | 目标模块不调用 `Math.random` / `Date.now` | `grep -nE 'Math\.random|Date\.now' src/game/rules/progression.ts` 零命中（同样先正对照） |
| **AC25** | 目标模块不调用 `resolveBoss`（`BuildError` 由 18/在线路径捕获） | `grep -n resolveBoss src/game/rules/progression.ts` 零命中 |
| **AC26** | 全仓 `grep -rnE 'consecutiveBossLosses|checksThisAbsence' src/` 只命中 `progression.ts` 与其测试；任何其他命中须在提交正文说明。**并补：`floor` 与 `cleared` 的写入只出现在 `progression.ts`**（`grep -rnE '\.floor\s*=|\.cleared\s*=' src/` 同样白名单） | `grep` 全仓（allow-list，正对照先行） |

### F 组 — 终局与越界（R6, R7）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC27** | Boss 15 赢（离线 `recordOfflineCheck(true)` 或手动 `recordManualAttempt(true)`）→ `floor` 保持 15，`cleared = true`，`stopReason = 'floor-cap'`；`maySubmit = false` | 字面 |
| **AC28** | 对 AC7 网格中任意 `p` 及每个入口（`walkStep`、`recordOfflineCheck`、`recordManualAttempt`），结果 `floor∈[1,15]`；`recordOfflineCheck(true)` 在 15 层返回 15，在 `f<15` 返回 `f+1` | 不变量（有界域） |
| **AC29** | **（并入 `canWalk`，删除 `advanceable`）** `canWalk`/`maySubmit` 签名只含 `progression` 四字段（类型层断言，不含 `level`/`levelCap` 参数）；以一个额外携带 `level`/`levelCap` 的对象调用，任意取值给出相同结果 | 结构（并在 AC23 中体现） |
| **AC30** | **（明确不做，不计入本系统 AC）** 本系统不处理越界存档：`floor=40` 由系统 4 `UnknownFloorError` 拒绝，在系统 4 的套件测，不在此 | —（越界归系统 4） |

### 新增（本修订）

| # | 断言 | 验证方式 |
|---|---|---|
| **AC31** | **（系统 18 集成，标 DEFERRED-18）** 每个缺席在首个 `canWalk()` 之前恰好调用一次 `resetAbsence()`；以 `checksThisAbsence = 2` 存档后，下一次缺席开始时为 0 | 集成（18） |
| **AC32** | `stalled`（`losses = 5`）时有出口：`maySubmit` 为真，一次手动赢使 `losses = 0` 且 `canWalk` 恢复为真。**注意 `f=15` 时该恢复须结合 AC27（手动赢在 15 层置 `cleared`）**，而非笼统「canWalk 恢复」——15 层清完是 `floor-cap` 不是继续走 | 字面（R4/R8） |
| **AC33** | **（系统 18 集成，标 DEFERRED-18）** 8 h 缺席从第 1 层走到第 13 层（`floorTimeSec=2400` 时；2200–2880 时为第 11–14 层，故稳定断言是「`stopReason(p)` 全程 `'none'`、`AbsenceOutcome='time-expired'`」而非具体楼层），时间用尽时 18 的 `AbsenceOutcome` 为 `'time-expired'`（不是 `'none'`，本系统枚举不扩） | 集成（18） |
| **AC34** | **（本次修订新增）** `walkStep(p)`：非 Boss 层且 `floor < floorCount` 且 `!cleared` → `floor+1`；Boss 层、第 15 层、已通关 → 原样返回。例：`{floor 4}` → `{floor 5}`；`{floor 5}` → `{floor 5}`；`{floor 15, cleared:false}` → `{floor 15}` | 字面（R8） |
| **AC35** | **（本次修订新增）** 常数注入：`createProgressionRules(floors(15), {maxBossChecksPerAbsence:2, stallThreshold:5})` 可使 AC17 的 `N=2` 行为在不动源码的情况下成立；两个旋钮从 `data/config.json` 读入，模块内无硬编码 3/5 | 字面（R8） |

### 明确不做验收的部分

| 不做 | 理由 |
|---|---|
| 楼层走多久 | 归系统 10 / 18 |
| 墙的判定 | 归系统 15 |
| XP 怎么给 | 归系统 7 |
| 摘要怎么排版 | 归系统 21 |
| `time-expired` 的产出 | 归系统 18（AC33） |
| **Pillar 6 的 per-band 强度上限** | 归系统 3/4/9（X1 / OQ2）；本系统只封等级轴 |

> **AC16 是这份 GDD 最重要的一条。** 它断言 `N = 3` 在 MVP 里**永不截断一次合法转换**（不是「永不触发」）。若实现后发现 `N=3` 真的截断了某次推进，说明有人改了 `FLOOR_COUNT`、改了 Boss 层、或让失败不结束缺席——三者都是结构性错误。**（2026-12-10 复审更正：** 旧文写「`check-budget` 永不发生」，那是过度断言——它作为派生值可达，只是从不作为缺席结局，因为 R3 先结束那次缺席。）
>
> **本 MVP 无法验证的两件事（诚实记录）**：① `check-budget` 从不作为缺席结局出现（AC16，它作为派生值可达但总被 R3 抢先）；② 停滞不可能在单次缺席内触发（AC21）。所以任何关于在线重试（OQ4）或回归节律（OQ6）的行为，在 Alpha 前都不会被 Stage A 实测到。



<!-- failure-diagnosis.md -->
## Summary

本系统把一次 **Boss 失败**翻译成**可读的缺口**：它读系统 15 的逐腿证据（`BossOutcome.checks[]`），输出「哪条腿不够、差多少、哪个机制在扩大这个差」。它**不判、不推荐、不持历史、无 RNG、无时钟**，所以离线路径不必有屏就能产出失败的轴。

它存在的理由是 **Pillar 5**：概念的成功阈值 3 要求 **≥60% 的测试者能不看提示、自己说出失败的轴**。它**只归因、不推荐**：会说「破甲把有效护甲 12 削到 7」，不会说「换哪件」。

> **Quick reference** — Layer: `Feature`（拓扑上是 Core；设计顺序排在 15 之后） · Priority: `MVP` · Key deps: `boss-build-check`（15）、`combat-resolution`（6）、`equipment-and-statblock`（8）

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
| `attribute-points-and-respec.md` | `POINT_VALUE = 2` | 加点值（仅校验用） ← F1 |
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
| **AC35** | 注入 `block.POW 10 / points.POW 6` 的配装 → 抛 `DiagnosisMismatch`，错误对象带 `{leg, upstream, rederived}` | 注入 |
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



<!-- offline-simulation.md -->
## Summary

本系统是**缺席的段驱动器**：给定整数秒的缺席时长与一份存档，它按写死的 C-3 顺序调用上游的纯函数，把「你不在的 8 小时」跑成一条可交给系统 21 的扁平结果（`AbsenceOutcome`）。它自己不读时钟、不掷随机、不写任何存档字段、不做任何判定——这是「离线 8 小时」与「在线看 8 小时」能得到逐位相同结果的全部来源。它用**六种停法**：`stalled` / `check-budget` / `floor-cap` / `boss-lost` / `no-submitted-build`（由上游决定），以及 `time-expired`（由自己的时钟决定）。**它最重要的性质是一个可证明的循环上界：整局最多 42,000 模拟秒（11.67 h，`TIMEOUT_SEC = 60`；120 s 时为 51,000），与缺席长短无关**——一次 168 h 的缺席在 11.67 h 后就已是死时间，写错的实现会慢 14 倍却不被任何正确性测试抓到。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `combat-resolution, auto-explore-and-encounters, boss-build-check, run-progression-stall-and-band-gate, loot-and-auto-pickup, chest-system, bag-cap, essence-and-dismantle, xp-and-levels, failure-diagnosis, counter-rng, equipment-and-statblock`

## Detailed Design

### Core Rules

**R1 — 本系统不读时钟、不掷随机、不写存档字段。它驱动，不决定。**

```ts
simulate(state: GameState, elapsedSeconds: int, tuning: SimTuning)
  -> { state': GameState, outcome: AbsenceOutcome, diagnoses: Diagnosis[] }   # diagnoses 长度 0–1
```

- 时钟：`elapsedSeconds` 是**整数秒**，由调用方（启动路径 / 系统 22 debug-time-skip）给出。本系统不读 `Date.now`。
- 随机：全部经上游的 `allocEvent` / `hash32`，本系统**不**调用 `Math.random`，也不自己维护 `cursor`——`cursor` 随 `state.rng.cursor` 走，由 2 的 `allocEvent` 推进。
- 写入：本系统返回 `state'`，但**每一个字段的写者都不是它**。`progression` ← 16、`levels` ← 7、`bag` ← 19/9、`chests` ← 11、`essence` ← 13、`equip` ← 8。本系统只**调用**它们的函数并透传返回值。**这要成立，上游必须各有一个返回新片的写者函数**（10 的 `advanceOneSecond`、11 的 `accumulateChests`、13 的 `applyOverflow`；X13/X14/X15）。
- `tuning: SimTuning` 是**注入的常量集合**（`TIMEOUT_SEC` 等），不是本系统硬编码（F4 的公式化，2026-12-12）。
- **`diagnoses` 是独立返回值，不是 `outcome` 的字段**（2026-12-12）：22 的 debug 工具需要完整 `Diagnosis`，而 21 只读标量 `outcome.failedAxes`。两者分开，`outcome` 保持扁平。

> **这条规则是 C-3 的字面写法。** 索引：*"18 is a segment driver: advance the clock in integer-second ticks and call these same functions in this order. It must not own the streak, the push cap, or resolution."* 若本系统自己长出一个 `consecutiveBossLosses`，在线与离线分叉；若它自己实现腐蚀，C-3 在它这里断。

**R2 — 调用顺序写死一次，不可重排。**

```
缺席开始:
  0. 若 elapsedSeconds > 0 → resetAbsence(progression) → progression'（16；E1）
每次推进（循环内，按整秒 t 推进，直到 R6 的终止）:
  1. 若本秒 t 跨过宝箱边界 → 为**新排定**的箱调用 accumulateChests（11；见 R2a 与 X14）
  2. advanceOneSecond(floorInput)（10，**逐秒原语**；内部含 resolveFloorCombat（6）
     与 Boss 层内的 resolveBoss（15））→ { floorInput', events[], elapsedSec }
  2a. floorInput' 被固定的层在各段秒数上只被调用一次；**禁止按整层调用 stepFloor**
      再假装逐秒（X13）
  3. 每次遭遇结束 → onCombatResult（9）→ admit（19）→ 溢出 → applyOverflow（13；X15）
  4. 每次遭遇结束**且 outcome ∈ {win, retreat}** → grantXP（7）；
     gain = FloorResult.encounters[i].xpReward
  5. 一次 `elapsedSec` 的推进**清掉非 Boss 层**（floorCleared ∧ NOT reachedBoss）
     → walkStep（16）→ floor'
  6. 遭遇结束且 Boss 判败 → diagnose（17，入参由 10 的 BossDiagnosisInput 构造；X17）
  7. Boss 判过/判败 → recordOfflineCheck（16）→ { progression', stopReason }
     → **置 blockedThisAbsence（若判败）并结束循环**（R6）
循环因 R6 终止、但 elapsedSeconds 尚有剩余:
  8. 若 elapsedSeconds > 0（无论停因）→ 把剩余时长内**尚未排定**的宝箱补排
     （≤ CHEST_CAP，见 R2a 的「尾巴」与 E17）
```

**R2a — 宝箱按时钟、按时间序排定；撞墙后补排「尾巴」，但绝不改变 cursor 序。**

宝箱的 `eventId` **从同一条 `cursor` 分配**（11 R8：每箱出生时一次 `allocEvent`）。这意味着**宝箱与战斗的 cursor 交错必须按时间序**，否则离线与在线会得到两条不同的随机流——正是 C-3 要防的那件事。所以宝箱**不能**「整段时长一次性在循环外结算」，那会把所有宝箱的 `eventId` 挤到战斗之前或之后，破坏 parity。

正确形状分两段：

1. **队伍还在走时（循环内）**：每秒检查是否跨过 `2160` 边界；跨过就为新排定的箱调用 11 的 `accumulateChests(chests, cursor, dueCount)`（X14：11 新增的唯一写者）。这里必须用 11 的 `scheduledChests(elapsedSec, alreadyHeld)` 求**累计应得箱数**，只对**增量**追加——**不能**每 tick 把累计秒喂给一个会重复累加的接口（旧 bug：t=2160→1、t=2161→2、t=4320→4）。维护一个 `chestsScheduled` 计数器，增量 = `已到箱数 − chestsScheduled`。

   **`elapsedSec` 的起点是存档里的累计缺席秒，不是本次缺席的局部秒**（R2a 的补充，2026-12-12）。若起点是本地 `t`，两次 4 h 缺席会得到 `floor(14400/2160) × 2 = 12` 箱，而一次 8 h 是 13 箱——**短回归被悄悄惩罚**，且 `rng.cursor` 与一次 8 h 不相等（AC4 的另一半原因）。起点必须来自 `session` 片（20 持有）；18 只读它。
   **边界落在遭遇内部时的分配规则（2026-12-12 新增，X13）。** 一场遭遇以一次 `advanceOneSecond` 返回、耗时 `ceil(tMs/1000)` 秒。若某个 `2160` 边界落在这段秒数**内部**，该箱的 `accumulateChests` 必须在**该遭遇的首个 `allocEvent` 之前**执行。在线循环必须遵守同一条规则（否则它替 18 决定了 cursor 序）。这是 R2a 唯一需要「约定」而非「同一个函数」保证的地方，因此写死在这里而不是留给实现选择。
2. **队伍撞墙停住后（循环外「尾巴」）**：11 R1 要求「队伍卡在 Boss 前、离线时钟仍在走，箱子照累」。此时战斗已停，剩下的宝箱在 cursor 序里**全部位于最后一场战斗之后**——与在线路径一致（在线也没有战斗了）。所以这段可以**批量**补排：对剩余时长仍按 `2160` 边界逐个调用 `accumulateChests`，直到 `CHEST_CAP`。批量与逐秒在本段结果相同，因为**没有战斗再插入 cursor 序**。

   **尾巴无条件执行**（2026-12-12 修正，E17）：「因 `canWalk` 假而终止」只是 R2 的**一句**原因；`floor-cap`、`no-submitted-build`、`time-expired` 都会落入第 8 步。**只要 `elapsedSeconds > 0`，尾巴就跑**，与停因无关——否则一个已通关的 168 h 缺席会既不走路也不攒箱，违反 11 的「不丢不扣」。

**这样 F4 仍成立**：走着的段 ≤ 42,000 模拟秒（推进原语至多 450 次调用）；尾巴段最多补排 30 个箱（`CHEST_CAP`），不需要逐秒空转。**宝箱总量只受 `MAX_ABSENCE_SEC` 与 `CHEST_CAP = 30` 约束，与 `floor` 无关。**

**为什么顺序必须写死**：因为 `allocEvent` 按**调用序**推进 `cursor`，而 `cursor` 是存档字段。**两个顺序 = 两条随机流 = 两份存档。** 索引 C-3 的**字面**链是 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`（跨系统、按「一层」的粒度）。本 GDD 在它之上补 **17**（15 判败后，进 16 的记账前）与 **7**（每场遭遇后）；11 保持在链上的第 4 位（按时间序与战斗交错），只是撞墙后多了一段「尾巴」（R2a）。**17 与 7 的位置由本系统补写**（见 X1），索引里没有。

> **15 由 10 在 `advanceOneSecond` 内部调用（用户裁定 2026-12-11 Q3；2026-12-12 改为逐秒原语，X13）。** 18 **不自己组装 `SubmittedBuild`**——它只把 10 交回的 `BossDiagnosisInput`（内含 `BossOutcome`）拿去喂 17、把 `blocked` 拿去喂 16（X17）。旧文 R2 第 5 步写「18 调 `resolveBoss`」与 10 的状态表（`auto-explore-and-encounters.md:149`）冲突，且 18 手上只有 `submittedBuild.block`，没有 points/stance/bossDef，**根本组不出完整入参**。现按 10 拥有这次调用，**并把 17 需要的三块入参一并交回**。

**R3 — 时钟按整秒 tick 推进，一次 tick 推进一秒。**

```
for t = 1 .. elapsedSeconds:         # 但见 R6 的提前终止
    state', done = stepOneSecond(state', t)   # 推进 1 整秒
    if done: break
    elapsedUsed = t
```

**一个房间 = 110 个 tick，一场遭遇 = `ceil(tMs/1000)` 个 tick——但解算器不是逐秒的。** 这是 2026-12-12 修正的核心：系统 10 的 `stepFloor` 一次解整房间（含遭遇），**没有逐秒入口**；若 18 每 tick 调一次 `stepFloor`，要么每房间调 110 次（10 未定义），要么逐秒循环是虚构的，而**宝箱的 `2160` 边界会落在一次遭遇内部的多次 `allocEvent` 之间，cursor 序无法确定**——正是 R2a 声称绝不会发生的事。

正确的形状是**分段**：

```
推进原语 = 10 的 advanceOneSecond(floorInput) -> { floorInput', events[], elapsedSec }
```

- 一个房间的 110 s = 110 次 `advanceOneSecond`，其中每一次只推进 1 s 的行走状态；
- 一场遭遇以**一次** `advanceOneSecond` 返回 `events[]` 与 `elapsedSec = ceil(tMs/1000)` 结束（解算按 6 F3 的二分，不是逐毫秒步进）；
- **逐秒检查宝箱边界仍要做**，但只在**已解算的时间段之间**做。**边界落在遭遇内部时**：在该遭遇的首个 `allocEvent` 之前排定（规则见 R2a 末尾），**不是事后补**。

> **这条把 F4 从「迭代次数」改成了「模拟秒数」。** 42,000 证明的是**时钟**上界，不是 `advanceOneSecond` 的调用次数；真正的调用次数 ≤ 每层 30 次（20 房间 + 10 遭遇）× 15 层 = **450 次**。F4 的正文已按此重写。

**空转成本极低**：每 tick 只是一次状态推进，42,000 次纯整数运算在桌面约 7.6 ms（**该数字无 harness，标 unverified，见 OQ4**）。**唯一必须避免的是「每 tick 深拷贝整个 `GameState`」**——那会把 7.6 ms 变成秒级（见 §Visual/Audio Requirements 的纯度实现约束与 OQ4 的算术更正）。GDD 要求「纯」，但**纯 ≠ 每 tick `structuredClone`**：实现必须持有**一份本地可变草稿**，在 `simulate` 返回时才产出新的 `state'`。

**为什么不是逐层跳跃**（用户裁定 2026-12-10）：宝箱按 `CHEST_INTERVAL_S = 2160` 整秒累积；跳跃式推进会让「本层在第 N 秒结束、第 N 秒跨过宝箱边界」这类边界要靠跨层对账，漏一处就少一箱。逐秒的代价是循环次数，而 F4 证明它**有界**。

> **`t` 从 1 开始计量，不是从 0。** `elapsedSeconds = 0`（同一秒内反复打开游戏）必须产生**零**推进，且 `AbsenceOutcome` 与空标题长度一致（E1）。从 0 开始会让「第二次启动」多跑一个 tick。

**R4 — 本系统不拥有 `roomsDone` 的持久化。**

`advanceOneSecond` 的 `roomsDone` 活在**本次缺席的内存里**，缺席结束即丢弃。读档从 `floor` 重新开始（系统 10 的 E8 与 OQ5：层是最小存档粒度）。

**这只影响一个东西**：`AbsenceOutcome.roomsDone` **不是存档字段**，是给 21 的**一次性读数**（用户裁定 2026-12-10：时间在半层用尽时报房间进度）。它带出去就不回来了。

**R5 — Boss 检验用 `submittedBuild`，且从未提交时不是失败。**

```
if reachedBossFloor ∧ state.equip.submittedBuild === null:
    stopReason = 'no-submitted-build'; END absence    # 不是 boss-lost，不计连败
```

> **必须同时满足「到达 Boss 层」**（2026-12-12 修正；此前伪代码漏掉这一项）。缺了它，**每个从未提交过配装的新档会在第 1 tick、第 1 层就停**，8 小时被静默作废，而 21 会印出「停在 Boss 前」——玩家站在第 1 层读这句话。F3 与 R6 的表本来就有这个守卫，旧伪代码与它们不一致。AC14/AC30b 按本条重写。

系统 8 的 E3 与系统 15 的 E5 都规定了这条：`resolveBoss` **不被调用**。本系统必须把它实现成**一种独立停法**，而不是把 `null` 当全 0 配装。

> **这是每个新档的必经路径。** 新玩家从 1 层走到 5 层可能一次都没点过提交。若本系统把它当成一次 `boss-lost`，新档会在第一个 Boss 前神秘地「连败一次」——**那不是判断，是谜题**（系统 8 E3 原话）。

**R6 — 循环在以下情况下提前终止；终止条件全部由上游字段给出，本系统只加 `time-expired`。**

```
循环继续 ⟺  canWalk(progression) ∧ elapsedSeconds 未用完 ∧ NOT progression.cleared
           ∧ NOT blockedThisAbsence
```

> **`blockedThisAbsence` 是 2026-12-12 补上的第四个合取项。** 没有它，Boss 判败且 `losses < STALL_THRESHOLD` 时前三个合取项全真，循环会重新进入 Boss 层、再判一次败——**直接违反 R6 自己的「一次缺席至多一次判败」、E12 与 16 R3**。它是本系统自己的循环簿记（不写存档），判败即置位并 break。

| 终止 | 谁说的 | `stopReason` |
|---|---|---|
| `canWalk` 假 | 16（`stalled` / `check-budget` / `floor-cap`）→ 16 的 `stopReason(progression)` | 取 16 的派生值 |
| Boss 判败 | 10 的 `elapsedSec` 返回里 `blocked=true`（含 15 的 `BossOutcome.passed=false`）→ 16 的 R3 | `boss-lost`（或 `stalled`，若本次失败撞上阈值） |
| 时间用完 | **本系统** | `time-expired` |
| 从未提交配装 | `equip.submittedBuild === null` **∧ 到达 Boss 层**（8/10）→ 本系统 | `no-submitted-build` |

**`elapsedSeconds` 不可能全部被消费。** 见 F4：整局标称 **10.0 h**、最坏 **11.67 h**，一次 168 h 的缺席在那之前就 `floor-cap`。所以「时间用完」只会在缺席**短于**剩余进度时发生（8 h → 第 13 层）。

> **一次缺席至多一次判败（用户裁定 2026-12-11，Q1；对齐 16 R3）。** 16 的 R3 规定「一次失败的 Boss 检验**结束**本次缺席」，所以 18 **不需要**、也**不能**为一次缺席产出多次判败。`diagnose`（17）在一次缺席里因此**至多调用一次**（E12 与 R11 据此重写）。概念里「N = 2–3 次检验/缺席」指的是**连续通过**的检验预算（16 的 `checksThisAbsence`），与「判败几次」是两个轴——本系统的 `loop` 只对失败这一轴诚实。

**R7 — `AbsenceOutcome` 是一条扁平记录，不是一个集合。**

```ts
interface AbsenceOutcome {
  floorsAdvanced: int;          # 本次缺席前进的层数
  floor: int;                   # 结束时的层
  roomsDone: int;               # 结束时的房间（0–20）；非 time-expired 时为 0 或 20
  stopReason: 'boss-lost' | 'check-budget' | 'floor-cap' | 'stalled'
            | 'time-expired' | 'no-submitted-build';
  failedAxes: DiagnosisScalar | null;   # 17 的标量（含 axes/axis/gap/unit）；来源见 R7a
  lossesAtStop: int;            # 结束时的 consecutiveBossLosses（0–5）；21 用于「第 N/5 次」
  essenceGained: int;           # 13 的累计产出
  bagDelta: int;                # 19 的 admitted 累计（仅战斗掉落，不含宝箱）
  overflowCount: int;           # 19 的 overflowed 累计（仅战斗掉落）
  elapsedUsed: int;             # 实际消耗的模拟秒（≤ 输入；与 F3/F5 命名统一）
}
```

> **`failedAxes` 直接就是 17 的 `DiagnosisScalar`，不是它的裁剪版**（2026-12-12 修正）。旧文写 `{axes, gap} | null`，**丢了 `axis` 与 `unit`**——而 17 F4 明文规定「缺口被消费时必须带上 `unit`」，且 `gap` 在 `ttk` 腿是 ms、在 `heal` 腿是 milli‰/s，没有单位就印不出可读的数。21 的 `present()` 因此**不再收第三个参数**，只读 `outcome.failedAxes`（X16 回填 21 R1）。
>
> **`lossesAtStop` 是 2026-12-12 新增的推荐项。** 没有它，第 1–4 晚的 `boss-lost` 面板完全相同，第 5 晚突然「卡住了」，玩家看不到 5 连败的倒计时。它只是**读取** `progression.consecutiveBossLosses`，不写。

**它是标量集合，不是逐层记录。** 概念 588 与索引第 147 行：面板必须给「essence、层数、失败的轴」。**不给逐层列表**——那属于 debug 工具（系统 22），不属于玩家面板。

> **`failedAxes` 取本次缺席那一次判败的标量（至多一次，见 R6）。** `diagnose` 在判败时调用一次（保持与在线一致），而一次缺席至多一次判败（16 R3），所以 outcome 里只有一份标量；`simulate` 另返回 `diagnoses: Diagnosis[]`（至多一条，系统 22 用，见 R1）。**若 16 将来允许离线连续判败（Alpha 100 层），此处再扩为「取最后一次」。**

**R7a — `failedAxes` 的来源：本次缺席优先，没有则读 16 的持久化摘要。**

```
if 本次缺席有判败:      failedAxes = 那一次判败的 DiagnosisScalar
else if stopReason = 'stalled':  failedAxes = progression.lastFailureAxes   # 16 持久化（X9 改为标量）
else:                   failedAxes = null
```

**为什么需要这条**（用户裁定 2026-12-10，选项「16 持久化上次轴」）：连败 5 次后，下一次缺席在第一个 tick 就 `stalled`，**本次缺席零次判败**——若只取本次，玩家会看到「卡住了」而没有原因。而 Pillar 2 的停机理由必须说得出来（E12 / OQ3）。

**对系统 16 的义务（**未落地**，见 X9）**：`progression` 片需新增 `lastFailureAxes: DiagnosisScalar | null`（**2026-12-12 修正：从 `Leg[]` 改为完整标量**——只存 `Leg[]` 时第 6 晚能点名却报不出缺口，"卡住了、差多少"说不出口），在 `recordOfflineCheck(passed=false)` 时写入，在 `passed=true` 时清空。这是一个**存档字段新增**，要走系统 1 的迁移链。**本系统只读，不写**——16 是 `progression` 的唯一写者（C-4）。

**R8 — 本系统不产生强度。它只透传上游的产出。**

它有**没有**自己的 faucet：不掉落（9）、不给 XP（7）、**不开箱**（11 只累积，开箱归 21，见 R9）、不写 essence（13）。**Pillar 6 的封顶在上游**（`lootBand`、`levelCap`、系统 16 的停法），本系统只是那条路。

**R9 — 缺席期间只累积宝箱，按时间序排定，撞墙后补排尾巴，开箱交给 21。**

缺席期间**只累积** `chests.queue`。累积**按整数秒边界、以时间序**与战斗交错（11 R8：每箱出生时一次 `allocEvent`，从同一条 `cursor` 分配），所以宝箱不能脱离循环一次性结算（那会改变 cursor 序、破坏 parity，见 R2a）。撞墙停住后，剩余排定在**尾巴**里批量补（此时无战斗插入 cursor 序，批量与逐秒等价）。**宝箱总量只受 `MAX_ABSENCE_SEC` 与 `CHEST_CAP = 30` 约束，与 `floor` 无关。本系统不开箱**（用户裁定 2026-12-10，改自「结束时自动开」）。

**为什么改**：art bible §2.3 状态 5（回归/开箱结算）的承载元素是**逐箱点亮顺序**——「队列从左到右逐池点亮，最稀有的最后」。若本系统在缺席结束时就把箱全开了，那个序列在面板出现前就已经消失，`AbsenceOutcome` 只剩 `bagDelta` / `overflowCount` 两个聚合数，**玩家永远看不到它**。而概念第 69 行预设开箱是一个**可见的序列**（「以换取回来时更长的开箱序列」）。

**这个改动是 RNG 中性的**：系统 11 的 R8 规定 `eventId` 在**累积时**分配，`openChest` 用 `nextUint32`（纯函数、不推进 `cursor`）。所以「谁开箱、何时开」不改变任何一个随机值，只改变**何时显示**。因此 18 的 `AbsenceOutcome` 不需要新增逐箱字段，21 直接从 `chests.queue` 读并逐箱调 `openChest`。

**为什么仍不在累积途中开**：那会让开箱的 `eventId` 与累积的 `eventId` 交错进同一条随机流（11 R8 的反面）。累积期不开、结束也不开——**只有 21 开**，一次，在面板关闭后。

**R10 — 纯函数：同 `(state, elapsedSeconds)` 恒同 `(state', outcome)`。**

无缓存、无模块级可变状态、无 `Date.now`、无 `Math.random`。这是系统 18 能重放的前提，也是 AC1–AC4 的内容。

> **「纯」的实现形状写死：一份本地可变草稿，返回时产出一次新 `state'`。** R10 的「纯」是**可观察行为**（同输入同输出），不是「每 tick 深拷贝整个 `GameState`」。若实现按字面每 tick `structuredClone`，42,000 次 × ~0.24 ms ≈ **10 s**，远超 AC30；持有草稿并在返回时一次性落成新对象则是 **~7.6 ms**（performance-analyst 2026-12-11 实测）。**这条约束必须进 `create-control-manifest`（18 的 never-do：不得逐 tick 克隆状态）。**

**R11 — 本系统不持历史；一次缺席至多一次判败，所以 `diagnose` 至多调用一次。**

一次缺席里 `resolveBoss` 至多判败一次（16 R3），所以 `diagnose` 至多调用一次，其标量直接进 `failedAxes`（R7a）。**若 Alpha 的 100 层让一次缺席能多次判败，本条扩为「每次都调、outcome 只带最后一次」，与在线调用次数保持一致**——这是本 GDD 与 16 之间唯一会随层数规模改变的行为。

**R12 — 本系统不推进「在线」路径做的事。**

玩家在线看着队伍走时，本系统**不被调用**——在线循环自己调同一批函数。本系统只负责**缺席**。这条决定了它的测试形状：它必须在**没有 DOM、没有 tick 率**的环境里跑完一次完整缺席。

### States and Transitions

**本系统没有持久状态。** 唯一的「状态」是调用内的一次 tick 游标与累计量。

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| `elapsedUsed = 0` | `resetAbsence(progression) → progression'`（**必须先调，且 `elapsedSeconds > 0` 才调**） | `checksThisAbsence = 0` | 系统 16 AC31：漏调会让第二次缺席立刻 `check-budget` |
| 逐秒推进 | `advanceOneSecond(floorInput)` | 时钟 +1 s（或一次遭遇的 `ceil(tMs/1000)`） | 10 解算；**不写 `floor`** |
| 一场遭遇结束 | 9 → 19 → 13 → 7 | `roomsDone` 不变；`cursor` 前进 | 6 的 `resolveFloorCombat` 结果经 10 返回 |
| 一次推进清掉**非 Boss 层** | `walkStep(progression) → progression'`（16 守卫 `!isBossFloor`） | `floor + 1` | **只有这条推进非 Boss 层**（R2 第 5 步） |
| 本层房间走完且有 Boss | `advanceOneSecond` 内部调 `resolveBoss` | `blocked` → **置 `blockedThisAbsence` 并停** | 15 的 `BossOutcome` 经 `bossDiagnosisInput` 带回 → 17 → 16 |
| Boss 判过 | `recordOfflineCheck(true)` | `floor + 1`（Boss 层） | **`floor` 由 16 推进，18 不再调 `walkStep`**（防双推进） |
| `canWalk(progression) == false` | — | **停** | `stalled` / `check-budget` / `floor-cap`（16 的 `stopReason`） |
| 时间用完 | — | **停** | `time-expired`（本系统合成） |
| 全部层走完（`cleared`） | — | **停** | `floor-cap` |

**不变式**：`elapsedUsed ≤ elapsedSeconds`；`floorsAdvanced ≥ 0`；`stopReason ∈` 六值；`roomsDone ∈ [0, 20]`；**任何 tick 之后 `state'.rng.cursor` 只增不减**；**一次缺席内 `resolveBoss` 至多判败一次**（`blockedThisAbsence`）；**`floor` 每推进一次恰好由一条路径写**（非 Boss 层 `walkStep`、Boss 层 `recordOfflineCheck`，二者互斥）。

### Interactions with Other Systems

**上游（13 个，全部有 GDD）**：见 §Dependencies 的五段表。这里只写**本系统怎么用它们**：

| 系统 | 本系统调它做什么 | 在哪里 |
|---|---|---|
| **10** | `advanceOneSecond(FloorInput)`（**逐秒原语**，内部调 6/15；返回 `{floorInput', events[], elapsedSec, blocked, bossDiagnosisInput}`） | 每次推进 |
| **6** | （经 10 内部）`resolveFloorCombat` | 每次遭遇 |
| **9** | `onCombatResult(seed, outcome, floorIndex, lootBand, cursor, filter)` | 每次遭遇结束 |
| **19** | `admit(bag, item)` | 每件掉落 |
| **13** | `applyOverflow(essence, n) -> essence'`（**把 `n` 与 `provenance` 一起交，串接 `remainder`；X15：13 的唯一写者**） | 每次溢出 / 每次被过滤 |
| **7** | `grantXP(level, xp, unspentPoints, levelCap, gain)`（**仅 `outcome ∈ {win, retreat}`**；`gain` 来自 10 的 `elapsedSec`） | 每次遭遇结束 |
| **15** | `resolveBoss(build, bossDef)`（**经 10 的 `advanceOneSecond` 内部调用；18 只消费 `elapsedSec` 里的 `bossDiagnosisInput`**） | 到达 Boss 层、房间走完 |
| **17** | `diagnose(input)`（`input` = 10 带回的 `BossDiagnosisInput`；X17） | 本次缺席的那一次判败 |
| **16** | `resetAbsence` / `canWalk` / `walkStep` / `recordOfflineCheck` | 缺席开始、每次推进、本次判败/判过 |
| **11** | `scheduledChests(elapsedSec, alreadyHeld)`（求累计应得箱数）+ `accumulateChests(chests, cursor, dueCount)`（**唯一写者；X14**） | 每 tick / 尾巴 |
| **2** | （经 9/10/11）`allocEvent` / `hash32` | 每次抽样 |
| **8** | `submittedBuild`（只读） | 到达 Boss 层 |

**下游（3 个，全部未设计/待复核）**：

| 系统 | 读什么 |
|---|---|
| **21** return-summary-panel | 整条 `AbsenceOutcome`（标量）；**并从 `chests.queue` 逐箱开箱、播放点亮序列**（R9 改后）；诊断只读 `outcome.failedAxes`（X16） |
| **22** debug-time-skip | `simulate()` 的 `diagnoses[]`（0–1 条完整 `Diagnosis`） |
| **32** fastify-backend | 在服务端重算缺席（概念 393：跨设备只有服务端重算才正确） |

**调用方（不是依赖，但 18 的入参由它决定）**：**20** save-persistence —— 它钳制 `elapsedFor18 = min(absent, MAX_ABSENCE_SEC)`、在 `absent > ABSENCE_THRESHOLD_SEC` 时才调 `simulate`、并提供 `session` 累计缺席秒作为 R2a 的 `elapsedSec` 起点（X18）。18 **不依赖** 20（索引禁止 20 ← 18），只声明这三项入参契约。

**本系统要求上游做的**：

| 义务 | 若未履行 |
|---|---|
| 16：`resetAbsence(progression) -> progression'` 存在且幂等；`elapsedSeconds = 0` 时不调 | 第二次缺席立即 `check-budget`（E1） |
| 16：新增 `progression.lastFailureAxes: DiagnosisScalar \| null`（X9，**2026-12-12 改为标量**） | 第二晚 `stalled` 无原因可报（只存 `Leg[]` 时报不出缺口） |
| 10：新增 **`advanceOneSecond(floorInput) -> {floorInput', events[], elapsedSec, blocked, bossDiagnosisInput}`**（X13） | 逐秒循环不可组合；宝箱边界落进遭遇内部时 cursor 序无定义 |
| 10：`elapsedSec` 里带上 `encounters[i].xpReward` 与 `bossDiagnosisInput`（含 `build`/`bossDef`/`outcome`/`tuning`）（X17） | 18 组不出 `BossDiagnosisInput`、`grantXP` 无 `gain` |
| 9/11：`allocEvent` 只在内部推进 `cursor`，不手写 `cursor + n` | 两条随机流，C-3 断 |
| 8：`submittedBuild = null` 时 15 不被调用 | 新档被记一次假败 |
| 2：`allocEvent` 在 `0xFFFFFFFF` 具名拒绝 | 回绕会让世界随机流回到起点 |
| 7：`grantXP` 对 `gain ≥ 0` 无条件可批（F2 修正）；**调用方只在 `win`/`retreat` 时调** | 批量与逐次给出不同等级；`timeout` 也发 XP 会开出刷层农场 |
| 15：`resolveBoss` 两参、无 rng | 墙与随机挂钩，Pillar 5 不可测 |
| 11：新增 **`accumulateChests(chests, cursor, dueCount) -> {chests', cursor'}`**（X14，唯一写者） | AC36 禁止 18 写 `chests.`，宝箱累积无人可写 |
| 13：新增 **`applyOverflow(essence, n, provenance) -> essence'`**（X15，唯一写者） | 18 被迫写它不被允许写的 `essence.` |
| 11：`Chest` 记 `createdAtSession`，缺席产生的宝箱按 `carriedOver` 计价（X19） | 清关后 30 箱白送约 45 essence/18.5 h（Pillar 6） |

**本系统明确不做**：不判 Boss（15）、不记连败（16）、不掷掉落（9/2）、不实现战斗（6）、不算容量（19）、不写 essence（13）、不打开 UI（21/25）、不读时钟（20 给秒数）。

## Formulas

**全部字面量已在 Python 中复算（2026-12-10）。** 本系统的公式只有五个，其中两个是**边界证明**（F1、F4），三个是**聚合规则**（F2、F3、F5）。

### F1 — 一层耗时与缺席到达的位置

The floor-time formula is defined as:

```
floorTimeSec(floor) = ROOM_COUNT × ROOM_S + Σ_{i=1..ENCOUNTER_COUNT} ceil(battles[i].tMs / 1000)
roomTimeSec(k)      = k × ROOM_S + Σ_{encounters in rooms 2..k−1} ceil(battles[i].tMs / 1000)
floorsReached       = max n such that Σ_{j=floor..floor+n−1} floorTimeSec(j) ≤ elapsedSeconds
remainingSec        = elapsedSeconds − Σ consumed
roomsDoneAtExpiry   = max k ∈ [0, ROOM_COUNT] such that roomTimeSec(k) ≤ remainingSec
```

**Variables:**

| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `ROOM_COUNT` | int | 20 | 系统 10 | 每层房间数 |
| `ROOM_S` | int | 110 | 系统 10 | 每房间行走秒 |
| `ENCOUNTER_COUNT` | int | 10 | 系统 10 | 每层遭遇数；**插在房间 2/4/…/20**（10 第 69 行） |
| `battles[i].tMs` | int | 0 – 60,000 | 系统 6 | 第 i 场耗时；上限 = `TIMEOUT_SEC × 1000` |
| `elapsedSeconds` | int | 0 – 604800 | 调用方 | 缺席整秒 |
| `floorTimeSec` | int | **2,210 – 2,800** | calculated | 单层耗时 |
| `roomTimeSec` | int | 0 – 2,740 | calculated | **到达 `roomsDone = k`** 的累计秒（含已走过的房间 2…k−1 的遭遇） |
| `roomsDoneAtExpiry` | int | 0 – 20 | calculated | 时间用尽时的房间进度 |

**Output Range:** 单层 `2,210 – 2,800 s`（下界 = 10 场各 `ceil(1 ms) = 1 s`，见 E5；上界 = 10 场各打满 `TIMEOUT_SEC`）；整局 15 层 `33,150 – 42,000 s`（9.21 – 11.67 h）。`roomTimeSec` 的上界是 **2,740**：到达 `roomsDone = 20` 只含房间 2…19 的 **9** 场遭遇，房间 20 的遭遇发生在 `roomsDone = 20` **之后**。

> **`roomTimeSec` 计入哪些遭遇，按系统 10 的状态表定义。** 10 的表（`auto-explore-and-encounters.md:146–147`）是：走到第 `n+1` 个房间 → **`roomsDone = n+1`**（+110 s）；若该房间有遭遇 → `resolveFloorCombat`，**`roomsDone` 不变**（+`ceil(tMs/1000)`）。所以**到达 `roomsDone = k` 的代价 = `110k` + 房间 2…k−1 的遭遇**（房间 k 自己的遭遇发生在 `roomsDone = k` **之后**）。旧文写成 `k × 110`，漏掉了前面房间的遭遇，导致行 2 的 `roomsDone` 被高估。

**Example（锚点复算）：**

| 输入 | 计算 | 结果 |
|---|---|---|
| 8 h = 28,800 s，20 s/场 | `2,200 + 10×20 = 2,400`；`28,800 / 2,400 = 12.00` | **12 层**，`remaining = 0`，`roomsDone = 0`，停在第 13 层 → `time-expired` |
| 8 h，60 s/场（打满超时） | `2,200 + 600 = 2,800`；`28,800 / 2,800 = 10` 余 `800` | **10 层**，`remaining = 800`，**`roomsDone = 6`**（`roomTimeSec(6) = 660 + 2×60 = 780 ≤ 800 < roomTimeSec(7) = 770 + 3×60 = 950`） → 第 11 层，`time-expired` |
| 12 h = 43,200 s，20 s/场 | 预算 18 层 > `FLOOR_COUNT = 15` | **通关**，`floor-cap` |
| 8 h + 600 s，20 s/场 | 12 层后剩 600 s | **`roomsDone = 5`**（`roomTimeSec(5) = 550 + 2×20 = 590 ≤ 600 < roomTimeSec(6) = 660 + 2×20 = 700`） |

**Invariants:** `floorsReached ≤ FLOOR_COUNT`；`remainingSec < floorTimeSec(下一层)`；`roomsDoneAtExpiry ∈ [0, 20]`；**只有 `stopReason = 'time-expired'` 时 `roomsDoneAtExpiry` 才可能 `∈ (0, 20)`**——其他停法要么是 0（刚进一层）要么是 20（层已走完）。

> **`60 s/场` 是硬上限，不是估计。** 系统 6 的 `TIMEOUT_SEC = 60`（其第 577 行）意味着没有任何一场遭遇能超过 60,000 ms；每层最多 10 场，所以每层最多 2,800 s。**整局最多 42,000 s = 11.67 h。** 这个数是 F4 的直接输入。

> **`permastunned` 消耗 `tMs = timeoutMs = 60 s`，不是 0 s。** 系统 6 的 E6/AC44 明确 `permastunned` 返回 `tMs = timeoutMs`（60,000 ms）；「立即返回」只指**不必等到超时才有结果**，但该场的时间代价仍是满超时。旧文 E5 曾假设「该场 0 s」，与 6 冲突，已按本条统一（E5、AC34 同改）。

> **`roomsDone` 不是「时间进度」，是「房间计数」。** 即使计入遭遇时间，`roomsDone` 也只在 `time-expired` 时落在 `(0, 20)`；其他停法要么刚进层（0）要么层已走完（20）。21 若把它当进度条（`roomsDone/20`）会误导——这是 E6 的来源。

### F2 — 批量与逐次调用的等价条件

The batch-equivalence rule is defined as:

```
逐次：fold(f, n₁, n₂, …, nₖ)
批量：f(n₁ + n₂ + … + nₖ)
```

**逐系统成立表（全部在 Python 中枚举验证，2026-12-10）：**

| 上游函数 | 可批？ | 条件 | 验证结果 |
|---|---|---|---|
| 13 `overflowYield(acc, n)` | **是** | 无条件。整数累加器的定义性质：一条 `n` 序列的总产出 = 一次性传入同一总量 | 2,000 组随机序列，**0 不一致** |
| 16 `recordOfflineCheck` | **是** | 仅限**计数器字段**（`losses` / `checks`）。`min(losses+1, 5)` 与 `min(checks+1, N)` 都是钳制，钳制可交换；**`floor` / `cleared` 的转移不要批**（16 R4 的「赢即前进」是逐次事件） | 代数性质，见 16 R3 / R8 |
| 7 `grantXP(level, xp, unspentPoints, levelCap, gain)` | **是（对 `gain ≥ 0` 无条件成立）** | **不需要「可达状态」前提。** 累计总 XP `T = Σ_{i<level} xpToNext(i) + xp` 单调不减，`grantXP` 是 `T += gain` 再按 `T` 做**确定性的**封顶与升级——它是 `T ↦ T'` 的单调函数，而「先两次调用」等于在 `T` 上连续加两次再各做一次封顶，与一次加总量后封顶**结果相同**（封顶是阈值判定，加总数与分次加在同一 `T` 上等价） | **穷举 + 30 万随机组，0 不一致**（含 `xp ≥ xpToNext(level)` 的「不可达」起始态） |
| 9 `onCombatResult` | **否** | 每次调用推进 `cursor`，且按调用序分派 `eventId` | 不可批，**也不许批**——批了就是两条随机流 |
| 11 `accumulateChests` | **可批（仅限撞墙后的尾巴段）** | `CHEST_INTERVAL_S = 2160` 的整数除法累积。**走着的段必须按时间序与战斗交错**（`eventId` 共享 `cursor`）；撞墙后无战斗插入，尾巴段可批量。**逐 tick 传累计秒会重复累加**（见 R2a） | 见 11 R1 的不变量 |
| 17 `diagnose` | **否（按调用计次）** | 一次缺席至多一次判败（16 R3），所以这里没有「批」的问题；Alpha 若允许多次判败，仍按调用计次 | 见 R11 |

> **旧文 F2 的 `grantXP` 反例是错的，已删除（2026-12-11 复算）。** 旧例称 `level 10, xp 474, gains [200,200]` 得逐次 `(11,274)` vs 批量 `(11,74)`；但第二个 200 会把 `274` 推到 `474 ≥ xpToNext(11)=440` → `L12, 34`，批量 `474+400=874 → −400 → L11,474 → −440 → L12,34`——**两者都是 `(12,34)`**。旧例只算了一步就下结论。**`grantXP` 对 `gain ≥ 0` 无条件可批**，不需要「可达状态」这个刹车，也不需要 `levelCap` 特判（cap 也只是 `T` 的封顶）。

### F3 — `stopReason` 的合成规则

The stop-reason composition formula is defined as:

```
stopReason = 
  'no-submitted-build'   if 到达 Boss 层 ∧ submittedBuild = null
  'floor-cap'            if cleared = true
  'stalled'              if consecutiveBossLosses ≥ STALL_THRESHOLD
  'boss-lost'            if 最近一次 15 判败 ∧ 未撞阈值
  'check-budget'         if checksThisAbsence ≥ MAX_BOSS_CHECKS_PER_ABSENCE
  'time-expired'         if elapsedSeconds 用尽 ∧ 其余五者皆假
```

**优先级自上而下，第一个为真者胜。** 这个顺序不是任意的：

| 位置 | 为什么在这个位置 |
|---|---|
| `no-submitted-build` 第一 | 它不是「走不下去了」，是「还没有答案」。若排在 `boss-lost` 后，新档会被记成一次败 |
| `floor-cap` 第二 | 通关压过一切——`cleared = true` 时其他字段可能同时为真（如 `checks == N`），但玩家赢了 |
| `stalled` 在 `boss-lost` 前 | 第 5 连败时**两个都为真**；「停滞」比「刚输了」更可操作（长时间回归后需要玩家改配装） |
| `time-expired` 最后 | 它是**唯一**由本系统自己的时钟决定的；只有其他五者全假才轮到它 |

**Variables:**

| Variable | Type | Range | Source |
|---|---|---|---|
| `cleared` | boolean | — | `progression` |
| `consecutiveBossLosses` | int | 0 – 5 | `progression`（16 钳制） |
| `checksThisAbsence` | int | 0 – 3 | `progression`（16 钳制） |
| `STALL_THRESHOLD` | int | 5 | 系统 16 |
| `MAX_BOSS_CHECKS_PER_ABSENCE` | int | 3 | 系统 16 |
| `submittedBuild` | `SubmittedSnapshot \| null` | — | `equip`（8） |

**Output Range:** 六值之一。

**Example:** 第 5 连败的 `time-expired` 缺席 → `stalled`（不是 `time-expired`）。玩家早上看到的是「卡住了」，而不是「时间用完」——后者会说谎（时间可能还剩很多）。

**Invariants:** `stopReason = 'time-expired'` ⟹ `elapsedUsed = elapsedSeconds`；`stopReason = 'floor-cap'` ⟹ `cleared`；`stopReason = 'no-submitted-build'` ⟹ `submittedBuild = null`。

> **F3 必须是**字段 + 本缺席事件的组合，不能只看字段（2026-12-11 修正）。** `boss-lost` 的判据不是 `progression` 里的持久字段（16 不存「最近一次判败」这个布尔），而是**本缺席内**10 的 `FloorResult.blocked = true`（它内嵌 15 的 `BossOutcome.passed = false`）**且** `losses < STALL_THRESHOLD`。`stalled` 与 `check-budget` 直接读 16 的派生 `stopReason(progression)`；`floor-cap` 读 `cleared`；`no-submitted-build` 读 `submittedBuild === null ∧ 到达 Boss 层`；`time-expired` 只在其余五者全假且 `elapsedUsed = elapsedSeconds` 时由本系统给。**实现上：F3 的优先级是「16 的派生值 + 本缺席的 `blocked` 事件」的自洽合成，不是纯字段函数。**

### F4 — 循环上界与事件预算

The loop-bound formula is defined as:

```
floorTimeSecMax = ROOM_COUNT × ROOM_S + ENCOUNTER_COUNT × TIMEOUT_SEC
maxSimSec       = (FLOOR_COUNT − floor + 1) × floorTimeSecMax
maxEvents       = FLOOR_COUNT × ENCOUNTER_COUNT × MAX_EVENTS_PER_ENCOUNTER
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `FLOOR_COUNT` | int | 15 | 系统 4 |
| `floor` | int | 1 – 15 | `progression` |
| `ROOM_COUNT × ROOM_S` | int | 2,200 | 系统 10 |
| `ENCOUNTER_COUNT` | int | 10 | 系统 10 |
| `TIMEOUT_SEC` | int | **注入参数**（MVP 默认 **60**；系统 6 的安全范围 20–120） | `SimTuning`（系统 6） |
| `MAX_EVENTS_PER_ENCOUNTER` | int | **3**（10 R4 每场 1 次 `drawEncounter` 的 `allocEvent` + 9 F3 每场 1 或 2 次掉落） | 系统 10 + 系统 9 |
| `floorTimeSecMax` | int | **60 s → 2,800；120 s → 3,400** | calculated |
| `maxSimSec` | int | **60 s → 42,000（11.67 h）；120 s → 51,000（14.17 h）** | calculated |
| `maxEvents` | int | 15 × 10 × 3 = **450** | calculated |

**Output Range:** 模拟秒数 ≤ `maxSimSec` ∈ [2,800, 51,000]（`floor = 1` 时取上限；`TIMEOUT_SEC = 60` 的 MVP 默认给出 42,000）；战斗/掉落的 `allocEvent` 次数 ≤ **450**/整局（旧文的 1,050 用了一个不存在的 `MAX_DROPS_PER_ENCOUNTER = 6`，且把「每次结算」当成了掉落件数的上界；9 F3 每场最多 2 件）。**宝箱的 `allocEvent` 另计，≤ `CHEST_CAP = 30`/缺席**（每箱一个），所以单次缺席的 `allocEvent` 总数 ≤ **480**。

> **`TIMEOUT_SEC` 是注入参数，不是硬编码的 60（2026-12-12 修正）。** 系统 6 标它是 data file、安全范围 20–120；`tMs ≤ timeoutMs` 恒成立，所以一次合法的数据编辑就能把单层推到 3,400 s、整局推到 **51,000 s（14.17 h）**。旧文的「42,000 是硬上界」在文档自己声明的安全范围里**不可满足**。公式保持不变，`42,000` 只作为「`TIMEOUT_SEC = 60` 时的值」陈述；AC29 断言**公式**而非常数。

**Example:** 从第 1 层开始、168 h 缺席 → `maxSimSec = 15 × 2,800 = 42,000`（`TIMEOUT_SEC = 60`）。**即使全超时，一次缺席也只跑 42,000 个模拟秒。** 剩下的 562,800 s 是死时间；其中**宝箱仍按 `2160` 边界累积，但因为有 `CHEST_CAP = 30` 的天花板，168 h 也只是排满 30 个箱**（尾巴段最多 30 次 `allocEvent`），不需要逐秒空转。

**Invariants:** 事件预算与缺席长度**正交**；`uint32` 回绕需要 `0xFFFFFFFF / 450 ≈ 9.5M` 次整局通关，不是本系统的风险。**推进原语的调用次数** ≤ 每层 30 次（20 房间 + 10 遭遇）× 15 层 = **450 次**（不是 42,000 次；R3 的逐秒检查不要求逐秒调解算器）。

> **这两个数字是同一个事实的两面。** 缺席的时钟很长（可达 604,800 s），但**可走的路很短**（`TIMEOUT_SEC = 60` 时最多 42,000 s）。所以本系统的性能形状是「一个 42,000 模拟秒的循环」，不是「一个 604,800 秒的循环」——**写错的实现会在 168 h 缺席时慢 14 倍，而且不会给出不同结果**（只会在 `floor-cap` 处空转到时间用完，或者提前 break）。

> **为什么这条值得一整条公式。** 索引把本系统标为 `L`「最难的一块」，最省事的实现是 `while (tick--)` 空转满缺席时长：168 h = 604,800 次。它**答案正确但慢 14 倍**，且不会被任何正确性测试抓到——只有这条上界能抓。

### F5 — 缺席摘要的聚合标量

The outcome-aggregate formula is defined as:

```
floorsAdvanced = endFloor − startFloor
# 两个 disjoint 的 item 流，各自进 13 的累加器（串接 remainder）
drops_i        = onCombatResult(...).drops           # 9 已过滤、已按 band 定价
filtered_i     = onCombatResult(...).filteredOut     # 9 未通过过滤的件数
n_i            = drops_i 中被 admit 判 rest 的件数（overflowed） + filtered_i
essenceGained  = Σ applyOverflow(essence, n_i, provenance).gained   # 逐次累加；acc 串接下一轮 remainder（X15）
bagDelta       = Σ admit(item).admitted              # 逐件累加（仅 drops_i）
overflowCount  = Σ admit(item).overflowed            # 逐件累加（仅 drops_i）
elapsedUsed    = 实际消耗的模拟秒（≤ elapsedSeconds）
```

**Variables:**

| Variable | Type | Range | Source |
|---|---|---|---|
| `startFloor` | int | 1 – 15 | `progression`（缺席前快照） |
| `endFloor` | int | `startFloor` – 15 | `progression`（缺席后） |
| `acc` | int | 0 – 199 | `essence.accumulator`（**逐次串接** `remainder`） |
| `drops_i` | int | 0 – 2 | 系统 9 F3（每场结算 1 或 2 件，未通过过滤者除外） |
| `filtered_i` | int | 0 – 2 | 系统 9 R8（过滤掉的件数，交给 13 按 0.005/件） |

**Output Range:** `floorsAdvanced ∈ [0, 14]`；`essenceGained ≥ 0`；`bagDelta ∈ [0, capacity − bagAtStart]`（**不是憋死的 60**：19 的 `admit` 在包满时拒收，所以本缺席进包量 ≤ 剩余格数）；`overflowCount ≥ 0`。

**Example:** 8 h 缺席，从第 1 层到第 13 层（完成 1–12 层）→ `floorsAdvanced = 12`；按 band 的 `dropMultiplier` 期望（band 0/1/2 = 1.0/1.25/1.5）：`5×10×1.0 + 5×10×1.25 + 2×10×1.5 = 50 + 62.5 + 30 = **142.5 件**`（不是旧文的 180——旧文把 `dropMultiplier` 当成了均值）。过滤按**各 band 自己的默认预设**（band 0 全通过；band 1/2 `minRarity: 1` = rare+），不是全文统一的 48%：band 0 过滤 0%（`common` 占 80% 但全通过）、band 1 过滤 `common` 的 50% = **31.25**、band 2 过滤 `common` 的 25% = **7.5** → 合计 **filteredOut ≈ 38.75**；`92.5 − 38.75 = 53.75` 通过 band 1/2 的过滤，加 band 0 的 50 件 → **进 `admit` ≈ 103.75 件**。旧文的「44 件 filtered、98 件 admit」把「全 band rare+ 的 48%」错记到 band 1/2 上（2026-12-12 复算）。
进包 ≤ 60 − `bagAtStart`，其余溢出（`bagAtStart = 0` 时溢出 ≈ 43.75）。**essenceGained 的期望不是 0**：`n = overflow + filtered ≈ 43.75 + 38.75 = 82.5`，而 `essence.accumulator` **持久且准均匀分布在 [0, 199]**，所以 `floor((acc + 82.5)/200) ≥ 1` 当且仅当 `acc ≥ 118` —— **约 41% 的 8 h 缺席会拿到 1 essence**；`bagAtStart = 40` 时 `n ≈ 122.5`（61%），`= 60` 时 `n ≈ 142.5`（71%）。旧文「累加器通常从 0 开始」是错的，**「通常拿不到」应读作「约六成拿不到」**（2026-12-12 修正）。

**Invariants:** `bagDelta + overflowCount` = 本缺席**进入 `admit` 的物品数**（= `Σ drops_i`），**不包括 `filteredOut`**；`bagDelta ≤ capacity − bagAtStart`；**`essenceGained` 由 13 的累加器决定，不由本系统估算**——本系统只把逐次返回值相加，不重算 `floor(n/200)`，**且必须把每轮的 `remainder` 串接进下一轮的 `acc`**。

> **`bagDelta` 与 `overflowCount` 之和是一个可验证的守恒量。** 系统 19 的 `admit` 必居其一（`admitted + overflowed = 1`，其 F1），所以本系统的两次累加**必须**等于 9 给出的 `drops` 件数。这是 AC20 的内容，也是本系统最容易写错的地方（漏调一次 `admit` 会让和小于掉落数，静默丢失物品）。

> **两条 essence 通道都在，别漏 `filteredOut`。** 9 的 R8 明文：被过滤掉的件数**不消失**，交给调用方（18/19）按 0.005/件进 13 的累加器。旧文 F5 只累加了 `admit` 的溢出，**把 `filteredOut` 整条漏了**。现在把「进包溢出」与「过滤掉」两个 disjoint 的件数合并成 `n_i` 喂给 `applyOverflow`（X15），并串接 `remainder`——这是 AC22 重新验的内容。

> **缺席进包物品的 `provenance` 是 19 的职责，18 只把「整场缺席视为一个收尾会话」的通告交给 19。** 8 h 缺席进包的 60 件**必须是 `carriedOver`**（否则按 13 的 1.0/件手动拆，一次缺席白送约 60 essence，是设计被动速率的 ~17 倍）。18 自己不盖 `pickedAt`，但它**要求 19 在缺席期间盖收尾会话戳**（X10）。
>
> **「唯一的洞」这个说法在 2026-12-12 被推翻。** **更大会复发**的洞是 **21 打开的宝箱物品**：21 在**当前会话**里 `openChest → admit`，19 用 `currentSessionId` 盖戳 → `thisSession` → 1.0/件。清关后战斗掉落停止，但宝箱仍按 18 h 上限累积：**30 箱 ≈ 45 件 = 45 essence / 18.5 h**，对比被动 0.44/h，等于白送。修法见 **X19**（11 记 `createdAtSession`，21 传出处覆盖）。**X10 与 X19 是同一个 Pillar 6 洞的两条入口，必须一起堵。**

## Dependencies

**本系统有 13 个上游依赖，是全部 22 个系统里最多的一个。** 这个数字本身就是它的风险：它正确，当且仅当 13 个上游都正确。C-3 之所以写死调用顺序，正是为了让这 13 个依赖有一个可验证的组合方式。

### 上游（硬，13 个 —— 全部已有 GDD）

| 系统 | 依赖类型 | 本系统用的接口 | 状态 |
|---|---|---|---|
| **2** counter-rng | **硬** | `allocEvent` / `hash32`（经 9/10/11 间接） | ✅ |
| **4** floor-and-boss-definitions | **硬** | `FLOOR_COUNT = 15`、`levelCap`、`EnemyRow` 数值（含 `xpReward`） | ✅ |
| **6** combat-resolution | **硬** | `resolveFloorCombat`（经 10）、`TIMEOUT_SEC`（**注入**，安全范围 20–120）、四值 `outcome` | ✅ |
| **7** xp-and-levels | **硬** | `grantXP(level, xp, unspentPoints, levelCap, gain)`；**仅 `win`/`retreat`**；**对 `gain ≥ 0` 可批**（F2） | ✅ |
| **8** equipment-and-statblock | **硬** | `submittedBuild`（只读）、`null` 语义 | ✅ |
| **9** loot-and-auto-pickup | **硬** | `onCombatResult(...)`、`dropCount -> 1|2`；**不可批** | ✅ |
| **10** auto-explore-and-encounters | **硬** | **`advanceOneSecond(floorInput)`（新增逐秒原语，X13）**、`ROOM_COUNT`/`ROOM_S`/`ENCOUNTER_COUNT` | ✅（原语 ❌ 未落） |
| **11** chest-system | **硬** | `scheduledChests(elapsedSec, alreadyHeld)` + **`accumulateChests(chests, cursor, dueCount)`（新增唯一写者，X14）**、`CHEST_INTERVAL_S = 2160`；**不调 `openChest`**（R9，归 21） | ✅（写者 ❌ 未落） |
| **13** essence-and-dismantle | **硬** | **`applyOverflow(essence, n, provenance) -> essence'`（新增唯一写者，X15）**；两条通道（溢出 + `filteredOut`） | ✅（写者 ❌ 未落） |
| **15** boss-build-check | **硬** | `resolveBoss(build, bossDef)`（两参、无 rng；**经 10 调用**） | ✅ |
| **16** run-progression-stall-and-band-gate | **硬** | `resetAbsence` / `canWalk` / `walkStep` / `recordOfflineCheck` / `stopReason` / **`lastFailureAxes`（新增，见 X9；2026-12-12 改为 `DiagnosisScalar`）** | ✅（`lastFailureAxes` ❌ 未落） |
| **17** failure-diagnosis | **硬** | `diagnose(input)`；**入参 `BossDiagnosisInput` 由 10 带回**（X17）；**一次缺席至多一次**（R11） | ✅ |
| **19** bag-cap | **硬** | `admit(bag, item) -> {admitted, overflowed}`、`capacity = 60`、**缺席物品盖 `carriedOver` 戳** | ✅（戳的缺席语义 ❌ 未落，见 X10） |

### 下游（3 个 —— 全部未设计/待复核）

| 系统 | 依赖类型 | 它读本系统的什么 | 反向义务（本系统已承诺） |
|---|---|---|---|
| **21** return-summary-panel | **硬** | 整个 `AbsenceOutcome`（R7）；「离线关闭」时读 `null` 而非 outcome（E16） | 六值 `stopReason` 各配一句话（F3）；`roomsDone` 如实报（E6） |
| **22** debug-time-skip | **软** | `simulate()` 的 `diagnoses[]`（0–1 条完整 `Diagnosis`） | 时间跳过走**同一个** `simulate`，不另写一份 |
| **32** fastify-backend | **软** | 服务端重算缺席（概念 393） | 纯函数、无平台依赖 → 可在 Node 里跑（R10） |

### 本系统要求上游履行的义务（缺一即错）

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **16** | `resetAbsence(progression) -> progression'` 存在；`elapsedSeconds = 0` 时**不被调**；`recordOfflineCheck` 逐次调用（计数器可批、`floor`/`cleared` 不可批） | 第二次缺席立即 `check-budget`（16 的 AC31 / E1） |
| **16** | `canWalk` 对 `floor > 15` 返 `false`；18 在入口**抛 `RangeError('save-floor-out-of-range')`**（E10） | 损坏档漏进六值 union（AC33） |
| **16** | 新增 `progression.lastFailureAxes: DiagnosisScalar \| null`，`passed=false` 写入、`true` 清空（X9） | 第 6 晚零判败时 `failedAxes` 为空、或报不出缺口 |
| **10** | 新增 **`advanceOneSecond(floorInput)`** 逐秒原语；**在 Boss 层内部调 15，并把 `BossDiagnosisInput`（含 `BossOutcome`）与 `encounters[i].xpReward` 带回** | 逐秒循环不可组合；18 组不出诊断入参、`grantXP` 无 `gain`（X13/X17） |
| **9** | `allocEvent` 在内部推进 `cursor`，调用方不手写 `cursor + n` | 两条随机流，C-3 崩 |
| **9** | 对 `permastunned` 不产出掉落；`filteredOut` 如实返回给调用方 | 本系统无法补发；`filteredOut` 通道丢失（E5 / F5） |
| **11** | `eventId` 在**累积时**分配，不在开箱时；**`accumulateChests` 是唯一写者，只对增量写入、按时间序交错**（X14） | 开箱顺序影响产出（R9）；每秒重复累加（R2a） |
| **11** | **`Chest` 记 `createdAtSession`**，缺席产生的箱子按 `carriedOver` 计价（X19） | 清关后 30 箱白送约 45 essence/18.5 h（Pillar 6） |
| **11** | **Boss 箱 `pending` 需支持多面 Boss 通过的累积**（队列而非单槽） | 两次 Boss 通过会覆盖第一面（X11） |
| **2** | `allocEvent` 在 `0xFFFFFFFF` 具名拒绝且不推进 | 回绕 → 世界随机流重置（E8） |
| **8** | `submittedBuild = null` 时 15 不被调用 | 新档被记假败（E4） |
| **15** | `resolveBoss` 恰好两参、不读 rng | 墙与随机挂钩，Pillar 5 不可测 |
| **7** | `grantXP` 对 `gain ≥ 0` 无条件可批（F2 修正）；**18 只在 `win`/`retreat` 时调** | 批量与逐次不同等级；`timeout` 也发 XP 会开出刷层农场 |
| **13** | 新增 **`applyOverflow(essence, n, provenance)`** 唯一写者（X15） | 18 被迫写它不被允许写的 `essence.` |
| **19** | `admit` 对缺席进包物品盖 `carriedOver` 戳（见 X10） | 一次 8 h 缺席白送约 60 essence（Pillar 6 洞） |
| **6** | `TIMEOUT_SEC` **注入**且 `permastunned` 也是 `timeoutMs` | F4 公式取错上界；F1 下界改动（E5） |

### 本系统承诺给上游的（反向义务）

| 系统 | 本系统承诺 |
|---|---|
| **9 / 11 / 13** | 只按 C-3 顺序调它们，不重排、不批量、不跳过 |
| **16** | 缺席开始调一次 `resetAbsence`；`elapsedSeconds = 0` 时不调（E1） |
| **17** | 一次缺席至多一次判败 → 至多调一次 `diagnose`，与在线计数一致（R11） |
| **8** | 只读 `submittedBuild`，从不写 |
| **所有** | 不写任何存档字段（R1）；纯函数（R10）；**不逐 tick 克隆 `GameState`** |

### 已知的上游缺陷（本系统不能修，只能记录）

| ID | 缺陷 | 影响本系统吗 |
|---|---|---|
| 系统 8 的 **X2** | 信封 C-4 说 `submittedBuild` 由 8/12/14 共同决定，实际 8 只存装备部分 | 不影响——Boss 组装归 10，18 只消费结果 |
| 系统 16 的第 45 行 | `N = 3` 在 MVP 的 15 层里永不生效（OQ1） | 影响——E12 的「跨多次缺席连败」因此只在 `N=2` 下能被验证 |
| 系统 6 的 `COMPANION_DAMAGE` 占位 | 6 的 GDD 写 3，系统 14 的真实值是 10，让 6 的 AC24/AC25 失效（**无 `X5` 标号，旧文误引**） | **影响**——F1 的 `battle.tMs` 全来自 6，基准值变了 8 h 锚点会移动 |
| 系统 11 的 **Boss 箱单槽**（本会话发现，X11） | 8 h 缺席会通过 5/10 两面 Boss，`pending` 只有一个槽 | **影响**——第二次 Boss 箱覆盖第一次，`eventId` 已分配永不消费 |
| 系统 19 的 **缺席 provenance**（本会话发现，X10） | 缺席进包物品若盖 `thisSession`，按 1.0/件可拆，白送约 60 essence/次 | **影响**——Pillar 6 在离线路径上的唯一漏洞 |

## Tuning Knobs

**本系统只有两个真旋钮。** 这是刻意的：一个段驱动器若能调的东西多，它就不再是驱动器。

| 旋钮 | 值 | 归属 | 安全范围 | 调大 | 调小 |
|---|---|---|---|---|---|
| `MAX_ABSENCE_SEC` | **604800**（168 h） | **本系统声明上界 / 20 执行钳制** | 86400 – 604800 | 超过一周无机制意义；防时钟跳变的作用减弱 | 短于 14.17 h 会截断合法的全通关缺席（`TIMEOUT_SEC = 120` 时的 51,000 s） |
| `TICK_GRANULARITY_SEC` | **1** | **本系统** | 固定 1，**不可调** | 宝箱边界漏计（R3） | 无 |
| `SimTuning.TIMEOUT_SEC` | **60**（README：安全范围 20–120） | **系统 6 拥有；18 注入** | 20 – 120 | 单层与整局上界抬高：F4 的 `maxSimSec` 由 42,000 升到 **51,000**（14.17 h）；超过 120 时 `MAX_ABSENCE_SEC` 会截断一次合法全通关 | 战斗过快，Boss 构筑检验失去区分度（6 的设计面） |

**为什么只有两个真旋钮**：缺席的「形状」全部由上游的常数决定——层耗时（10 的 `ROOM_COUNT`/`ROOM_S`）、Boss 次数（16 的 `MAX_BOSS_CHECKS_PER_ABSENCE`）、宝箱节奏（11 的 `CHEST_INTERVAL_S`）、掉落（9 的 `lootBand`）、XP（4 的 `levelCap`）。**本系统若自己带一个「缺席倍率」旋钮，它就成了第二个真相来源**，而 C-3 要的正是单一来源。

> **`TICK_GRANULARITY_SEC = 1` 被标为「不可调」是一个设计决定，不是一个默认值。** 它必须是 1，因为 11 的 `CHEST_INTERVAL_S = 2160` 只保证整秒边界；任何更粗的粒度都要在层与宝箱之间对账，而对账的缝就是漏箱的缝。

**不动的量**（它们看起来像旋钮，实际不是）：

| 量 | 值 | 为什么不是旋钮 |
|---|---|---|
| `FLOOR_COUNT` | 15 | 系统 4 的数据行数，不是本系统的 |
| `ROOM_COUNT` / `ROOM_S` / `ENCOUNTER_COUNT` | 20 / 110 / 10 | 系统 10 |
| `TIMEOUT_SEC` | 60（**注入**，见上表） | 系统 6 |
| `CHEST_INTERVAL_S` | 2160 | 系统 11 |
| `STALL_THRESHOLD` / `MAX_BOSS_CHECKS_PER_ABSENCE` | 5 / 3 | 系统 16 |
| `capacity` | 60 | 系统 19 |
| `OVERFLOW_BATCH` | 200 | 系统 13 |

## Cross-References

**X1 — 索引的 C-3 调用顺序没有 7 与 17 的位置；15 由 10 内部调用；11 按时间序并与战斗交错。**

索引写死 `6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`。本系统在它之上补三件事：

1. **17 在 15 之后、16 之前**：它读 `BossOutcome`，且结果要进 `recordOfflineCheck` 的记账。（一次缺席至多一次，R11。）
2. **7 在每场遭遇结束、9 之后**：它独立于 9/19（前者掉落，后者 XP），但必须在 9 之后，因为 9 推进 `cursor`、7 不碰。
3. **11 的宝箱按时间序、只对增量排定**（R2a）：`eventId` 从同一条 `cursor` 分配，所以宝箱与战斗的 cursor 交错必须按时间序——**它不能脱离循环一次性结算**（那会破坏 parity）。撞墙停住后在「尾巴」里批量补排（此时无战斗插入 cursor 序）。

**15 的调用归 10**（用户裁定 2026-12-11，Q3）：18 不自己调 `resolveBoss`，它消费 10 的 `FloorResult` 里带回的 `BossOutcome`。所以对本系统而言，一层的顺序是：

```
10[内含 15] → 17(仅判败) → 16(recordOfflineCheck) → 9 → 7 → 19，11 按时间序穿插
```

**建议的回填**：`systems-index.md` 的 C-3 段应加注「7 与 17 由 18 驱动；15 在 10 内部；11 按时间序与战斗交错（撞墙后补尾巴），位置见 offline-simulation.md 的 X1」。**未落地**。

**X2 — 概念第 588 行说面板给「essence、层数、失败的轴」，本系统的 `AbsenceOutcome` 多了四个字段。**

多了 `roomsDone`、`bagDelta`、`overflowCount`、`elapsedUsed`。**这不是矛盾**——概念给的是**最低要求**，本系统给的是**完整标量集**。但需确认 21 不会因此把它做成一个数据表（概念要的是三行摘要）。

**X3 — 系统 16 的 `'time-expired'` 归属，已在本 GDD 落地。**

16 的 R5 与 X5 说「`'time-expired'` 属于 18 的 outcome」。本系统 F3 已实现。**✅ 闭合，无需回填。**

**X4 — 系统 10 的 `roomsDone` 不持久化，本系统 R4 与 E3 依赖它。**

10 的 E8 / OQ5 说「层是最小存档粒度」。本系统因此在 E3 里接受「同一 Boss 层被跑两次」。**✅ 一致，无需回填。**

**X5 — 系统 17 的 `scalar` 类型本系统直接用，未重新定义。**

17 的 R2 定义 `Diagnosis` → `scalar`。本系统 R7 的 `failedAxes: DiagnosisScalar | null` 直接引用（**2026-12-12：裁剪版 `{axes, gap}` 已换为完整标量**）。**✅ 一致，但 17 的 `DiagnosisScalar`（与 `Unit`）必须在 17 的 GDD 里是公开导出的**——需在 17 的 registry 条目确认。

**X6 — 系统 8 的 X2（`submittedBuild` 归属）不影响本系统。**

18 不组装 `SubmittedBuild`（Q3：10 组装并调 15），所以它由谁组成不影响本系统。**✅ 无影响。**

**X7 — 系统 6 的 `COMPANION_DAMAGE` 占位（3 vs 14 的真实值 10）会移动本系统的锚点。**

F1 的 `battle.tMs` 全来自 6。**若 6 的基准值变了，8 h → 12 层这个锚点要重算。** 本 GDD 的锚点是在**当前 6 的实现**下算的。**记录，不回填**——它是 6 的缺陷。（**注意：6 里没有 `X5` 这个标号**，旧文误引成「系统 6 的 X5」，此处更正。）

**X8 — 系统 11 的 OQ5（条件性 `ilvl` 防御）与宝箱开箱数（其 OQ2）未决。**

**R9 改后本系统不再调 `openChest`**，所以箱内件数只影响 **21** 的显示与 F5 的 `bagDelta` 期望值，不影响本系统的结构。**记录，转给 21。**

**X9 — 系统 16 需新增 `progression.lastFailureAxes: DiagnosisScalar | null` 字段。**（2026-12-10 发现；**2026-12-12 类型修正：从 `Leg[]` 改为完整标量**）

用户裁定「16 持久化上次轴」。**16 的 GDD 未落此字段**，其 `progression` 片当前只有 `floor` / `consecutiveBossLosses` / `checksThisAbsence` / `cleared`。

**为什么是标量而不是 `Leg[]`**：只存轴时，第 6 晚 `stalled` 只能说出「卡在续航」，**说不出差多少**——而 21 的诊断行是「`✕` + 轴 + 差距」，缺了 `gap` 与 `unit` 就只能印半行（17 F4 的「缺口必须带 `unit`」）。存 `DiagnosisScalar` 让两条路径（本次判败 / 上次判败）产出同一形状。

**需回填的地方**：

| 位置 | 改动 |
|---|---|
| 16 的 `progression` 片定义 | 加 `lastFailureAxes: DiagnosisScalar \| null` |
| 16 的 `recordOfflineCheck` | `passed=false` 时写入（由调用方把 `diagnose` 的标量传入或由 16 调 17）；`passed=true` 时清空 |
| 16 的 Tuning Knobs / Dependencies | 声明它依赖 17 的 `DiagnosisScalar` 类型 |
| 系统 1 的迁移链 | 新增字段的默认值（旧档 → `null`） |

**本系统（18）只读该字段，不写。** 若 16 拒绝加，则本系统的 R7a 退化为「本次缺席无判败时 `failedAxes = null`」——E12 的第二次缺席会说「卡住了」而没有原因。

**X10 — 系统 19 必须把「缺席期间进包的物品」盖 `carriedOver` 戳。**（本会话发现，2026-12-11）

19 的 provenance 规则：`pickedAt == currentSessionId ? thisSession : carriedOver`，`thisSession` 是 **1.0 essence/件**，`carriedOver` 是 **0.005/件**。18 的缺席里进的 60 件若被盖成 `thisSession`，手动拆一次提 ≈ **60 essence**——而 F5 证明一次 8 h 缺席的**被动** essence 期望只有 **0.41 essence**（41% 概率拿 1）。这等于说「离线进包 = 免费 essence 农场」，Pillar 6（练不到答案）在离线路径上直接破。

**18 自己不写 `pickedAt`**（C-4：19 是 `bag` 的唯一写者）。但它**要求 19 在缺席路径上把「整个缺席」视为一个收尾会话**：缺席期间 `admit` 的物品全部盖 `carriedOver`，不盖 `thisSession`。**需回填**：19 的 R3/R5 + AC 加一条「缺席来源的物品 `provenance = carriedOver`」。

**X11 — 系统 11 的 Boss 箱只有一个 `pending` 槽，会覆盖。**（本会话发现，2026-12-11）

11 的 `Chest` 与 `pending: Chest | null` 只容**一个** Boss 箱。但一次 8 h 缺席会**通过 Boss 5 与 Boss 10 两面**，两次 `pending` 写入第二次覆盖第一次，且第一次的 `eventId` 已分配、永不消费——**静默丢一个 Boss 箱**，违反 Pillar 1（不丢不扣）。

**用户裁定（2026-12-11，Q2）：只在 18 记录为对 11 的阻塞缺陷，本 GDD 不改 11。** **需回填**：11 把 `pending` 扩为队列（或每次 Boss 通过立即 flush 进 `chests.queue`），并走系统 1 的迁移链。在此之前，18 的 AC 对「多面 Boss 通过」标注为 **BLOCKED on 11**。

**X12 — 系统 20 的同步启动路径与「加载态」冲突。**（performance-analyst 2026-12-11）

20 的 R13 规定 boot 顺序**同步**：`load → absent → simulate → present → world`。而 §Visual/Audio 又说「超过 100 ms 需要一个加载态由 21 提供」——**同步路径上没有任何一帧可以渲染它**。这是 18 与 20 的契约冲突，不是本系统能单独修的。**需回填**：20 决定「先 present 再异步补 world」或「接受一次更长的白屏」；18 只声明最坏耗时上界（AC30）。**记录，待垂直切片实测。**

**X13 — 系统 10 需新增逐秒推进原语 `advanceOneSecond`。**（full review systems-designer 2026-12-12）

R3 要求「一房间 = 110 tick」，但 10 只有 `stepFloor(input) -> FloorResult`，一次解整房间并返回耗时秒数，**没有逐秒入口**。两种字面实现都坏：每房间调 110 次 `stepFloor`（10 未定义、会重跑遭遇），或每房间调 1 次（逐秒循环是虚构的，**宝箱 2160 边界可能落在一次遭遇的多次 `allocEvent` 之间，cursor 序无法确定**）。

**需回填**：10 新增

```
advanceOneSecond(floorInput) -> {
  floorInput',            # 行走进度 / roomsDone / cursor
  events: CombatOutcome[], # 本秒若解算了一场遭遇，则这一条；否则空
  elapsedSec: int,        # 通常 1；遭遇结束时 = ceil(tMs/1000)
  blocked: boolean,       # Boss 判定为败
  bossDiagnosisInput: BossDiagnosisInput | null   # 见 X17
}
```

并写死「**宝箱边界落在遭遇内部时，在该遭遇首个 `allocEvent` 之前分配**」——在线循环与 18 必须同一规则（R2a）。**同时把 F4 的「迭代次数」改为「模拟秒数」**。

**X14 — 系统 11 需新增 `accumulateChests(chests, cursor, dueCount)` 作为唯一写者。**（lead-programmer 2026-12-12）

11 只有 `scheduledChests(...) -> int`（算应得箱数），**没有任何函数负责向 `chests.queue` 追加、分配 `eventId`、抽 `tier`**；而 AC36 禁止 18 写 `chests.`。宝箱累积因此**没有可指派的写者**。

**需回填**：11 新增

```
accumulateChests(chests, cursor, dueCount) -> { chests', cursor' }
```

在内部按序 `allocEvent`、`weightedPick` 档位、遵守 `CHEST_CAP − alreadyHeld`。18 每次跨边界调用一次，`dueCount = scheduledChests(t, alreadyHeld) − chestsScheduled`。**18 的 R2 第 1 步、Interactions、Dependencies、AC24/25 已同步改名**（`stepChests` 是幽灵符号，2026-12-12 删除）。

**X15 — 系统 13 需新增 `applyOverflow(essence, n, provenance) -> essence'` 作为唯一写者。**（lead-programmer 2026-12-12）

13 只导出纯函数 `overflowYield(acc, n) -> {essence, remainder}`，**没有返回新 `essence` 片的函数**；而 R1/AC36 禁止 18 写 `essence.`。18 因此**被迫写一个它不被允许写的字段**。

**需回填**：13 新增 `applyOverflow(essence, n, provenance) -> essence'`（内部 `value += e; accumulator = r`；`provenance` 决定费率）。这是 16 为 `floor` 加 `walkStep` 的同一先例。`overflowYield` 保持纯函数、可被 13 内部调用。

**X16 — 系统 21 需从 `present()` 的第三参数改读 `outcome.failedAxes`。**（game-designer + lead-programmer 2026-12-12）

21 R1 的签名是 `present(outcome, queue, diag: DiagnosisScalar | null)`，但**没有任何系统产出那个 `diag`**（18 只返回 outcome+diagnoses）。2026-12-12 的决定是**把标量直接放进 outcome**（R7 已是 `DiagnosisScalar`）。

**需回填**：21 R1 改为 `present(outcome: AbsenceOutcome | null, queue: Chest[])`，诊断行读 `outcome.failedAxes`；删掉第三个参数。同时 21 的 R4 句子表不受影响（六值不变）。

**X17 — 系统 10 需回传 `BossDiagnosisInput` 与 `xpReward`。**（lead-programmer 2026-12-12）

17 的 `BossDiagnosisInput` 需要 `{build: SubmittedBuild, bossDef, outcome: BossOutcome, tuning}` 四块；18 手上只有 `submittedBuild.block`，**组不出**。`grantXP` 也需要 `gain`，而 `CombatOutcome` 没有 `xpReward`。

**需回填**：10 在 `advanceOneSecond` 的返回里带上（X13）`bossDiagnosisInput`（10 已持有 build/bossDef），并在 `encounters[i]` 上带 `xpReward`（来自 4 的 `EnemyRow`）。18 只透传，不组装。

**X18 — 系统 20 需提供两件事：60 s 门槛已在，`session` 累计缺席秒不在。**（economy-designer + lead-programmer 2026-12-12）

20 R13 的 `absent > ABSENCE_THRESHOLD_SEC` 已是事实（18 的 E1 因此在生产路径上不会被触发；AC27 只经 22 抵达）。**缺的是 R2a 的箱起点**：`scheduledChests` 必须收**存档累计缺席秒**而非本次缺席的局部 `t`，否则两次 4 h = 12 箱、一次 8 h = 13 箱（短回归被惩罚，且与 AC4 的 parity 冲突）。

**需回填**：20 的 `session` 片记一个累计缺席秒（或让 18 的 `simulate` 收 `absentSecTotal` 参数），并在 20 R13 第 3 步传入。**18 不依赖 20**（索引禁止 20 ← 18），只声明此项入参契约。

**X19 — 系统 11 与 19：宝箱物品的出处必须按缺席计价。**（economy-designer 2026-12-12，用户裁定「宝箱按缺席出处计价」）

这是**比 X10 更大且会复发**的 Pillar 6 洞。21 在**当前会话**里 `openChest → admit`，19 用 `currentSessionId` 盖戳 → `thisSession` → 1.0/件。清关后战斗掉落停止，但宝箱仍按 18 h 上限累积：**30 箱 ≈ 45 件 = 45 essence / 18.5 h**（2.4/h，对比被动 0.44/h，5.5 倍），**无限期、零游玩、`cleared = true` 之后**。

**需回填**：11 的 `Chest` 记 `createdAtSession: int`（累积时的会话号）；21 开箱时把「这箱属于哪个会话」传给 19；19 的出处判定用 `chest.createdAtSession == currentSessionId ? thisSession : carriedOver`。**走系统 1 的迁移链**（旧档 `Chest` 无此字段 → `carriedOver`，fail-closed）。**在此之前，F5 的「essence ≈ 0.41」只对战斗掉落成立，不含宝箱**——这一点必须写进 AC 的 BLOCKED 标注。

## Acceptance Criteria

**58 条，分 11 组**（2026-12-12 由 52 增 6：AC1/9/13/24/25/29 修正 + 新增 AC53–58）。标注〔Unit〕的是纯函数测试（可离线、无 DOM），〔Integration〕的需要至少 6 与 16 的真实实现，〔Replay〕需要两次运行比对。〔Static〕是源码扫描（AC2/8/36–41/50），不运行游戏。〔Advisory〕是 AC30（性能），**不计入 MVP 通过率**。标 **BLOCKED** 的等上游回填后才能验证：AC1（在线循环）、AC47/49（X9）、AC51（X10）、AC52（X11）、AC56（X13）、AC57（X14）、AC58（X19）。

### Group A — 纯度与重放（本系统的核心）

1. **GIVEN** 同一 `(state, elapsedSeconds, tuning)`，**WHEN** 连续调用 `simulate` 两次，**THEN** 两次的 `state'`、`outcome` 与 `diagnoses` 深度相等（不依赖在线循环即可验证纯度这一半）。**与在线循环逐位相同**这一半单列 AC55。〔Unit〕〔Replay〕
2. **GIVEN** 系统 18 的完整实现，**WHEN** 静态检查其源码，**THEN** 不含 `Math.random`、`Date.now`、`performance.now`、`new Date`。〔Static〕
3. **GIVEN** 一次 8 h 缺席，**WHEN** 在 Node 与浏览器各跑一次，**THEN** `state'` 与 `outcome` 逐位相同（无平台依赖）。〔Unit〕
4. **GIVEN** 一次 8 h 缺席，**WHEN** 拆成两次 4 h 缺席（**拆点在 `CHEST_INTERVAL_S = 2160` 的整倍数上**，或调用方串接了未满箱的秒余（X18），且第一次**没有**耗尽 `checksThisAbsence`，且 `submittedBuild` 在两次之间不变）调用，**THEN** 最终 `floor`、`cleared`、`consecutiveBossLosses`、`rng.cursor` 与一次 8 h 相同。**`checksThisAbsence` 除外**（16 按缺席清零）。**两个不适用的边界**：(a) 第一次耗尽了 `checksThisAbsence`（OQ1）；(b) 拆点不在 2160 整倍数上且未串接箱余——`floor(14400/2160)` 两次 = 12 箱 vs 一次 8 h 的 13 箱，`cursor` 必然不等（2026-12-12 复算）。〔Integration〕〔Replay〕

### Group B — C-3 调用顺序

5. **GIVEN** 一次包含一次 Boss 判败的缺席，**WHEN** 记录全部函数调用序列，**THEN** 它匹配 `6 → 8 → 10[15] → 17 → 16 → 9 → 7 → 19` 的相对次序（同一层内），且 `resolveBoss` 由 10 触发、18 只消费结果。〔Integration〕
6. **GIVEN** 一次缺席（至多一次判败，16 R3），**WHEN** 检查 `diagnose` 的调用次数，**THEN** 等于判败次数（0 或 1），**不是** 3（旧文按「一次缺席 3 次判败」写，与 16 R3 冲突）。〔Integration〕
7. **GIVEN** 一场遭遇结束，**WHEN** 记录调用，**THEN** `onCombatResult` 在 `admit` 之前，`admit` 在 `applyOverflow` 之前。〔Integration〕
8. **GIVEN** 系统 18 的实现，**WHEN** 搜索 `cursor` 的赋值，**THEN** 无任何 `cursor + n` 形式的手写推进；全部经 `allocEvent`。〔Static〕

### Group C — 缺席锚点表（数值）

9. **GIVEN** `floor = 1`、`cleared = false`、`submittedBuild ≠ null`、`consecutiveBossLosses = 0`、`checksThisAbsence = 0`、背包空、`rng.cursor = 0`、20 s/场、`elapsedSeconds = 28800`（8 h），**WHEN** 模拟，**THEN** `floor = 13`、`floorsAdvanced = 12`、`stopReason = 'time-expired'`、`roomsDone = 0`、`failedAxes = null`、`lossesAtStop = 0`。〔Integration〕
10. **GIVEN** 同上但 `elapsedSeconds = 43200`（12 h），**WHEN** 模拟，**THEN** `floor = 15`、`cleared = true`、`stopReason = 'floor-cap'`。〔Integration〕
11. **GIVEN** 第 1 层、每场打满 `TIMEOUT_SEC = 60`、`elapsedSeconds = 28800`，**WHEN** 模拟，**THEN** `floor = 11`、`floorsAdvanced = 10`、**`roomsDone = 6`**、`stopReason = 'time-expired'`（F1 行 2：`roomTimeSec(6) = 780 ≤ 800 < 950`）。〔Integration〕
12. **GIVEN** 第 1 层、20 s/场、`elapsedSeconds = 29400`（8 h + 600 s），**WHEN** 模拟，**THEN** `floor = 13`、`roomsDone = 5`（`roomTimeSec(5) = 590 ≤ 600 < 700`）。〔Integration〕
13. **GIVEN** 第 1 层、`cleared = false`、**`submittedBuild ≠ null`**、20 s/场、8 h 缺席，**WHEN** 检查 Boss 检验次数（`resolveBoss` 被 10 调用的次数），**THEN** 恰为 **2**（Boss 5 与 Boss 10），且两面的 `BossOutcome.passed = true`。〔Integration〕

### Group D — 停机理由

14. **GIVEN** `submittedBuild = null` 且到达第 5 层，**WHEN** 模拟，**THEN** `stopReason = 'no-submitted-build'` 且 `resolveBoss` **零次调用**、`consecutiveBossLosses` 不变。〔Integration〕
15. **GIVEN** 第 5 连败且时间同时用完，**WHEN** 模拟，**THEN** `stopReason = 'stalled'`（不是 `'time-expired'`）。〔Unit〕
16. **GIVEN** `cleared = true` 存读档后再次缺席，**WHEN** 模拟，**THEN** `stopReason = 'floor-cap'`、`floorsAdvanced = 0`。〔Unit〕
17. **GIVEN** `MAX_BOSS_CHECKS_PER_ABSENCE` 注入为 **2**（非默认，16 的 Tuning Knob）、`submittedBuild ≠ null`、8 h 全胜，**WHEN** 模拟，**THEN** 赢下 Boss 10 后 `checksThisAbsence = 2` 且 `stopReason = 'check-budget'`、`floor = 11`。**在 `N = 3` 下本 AC 不可达**（R2 的 `resetAbsence` 归零；16 OQ1：MVP 只有 3 次检验且 `check-budget` 从不作为缺席结局），因此**不参与 MVP 门禁**，只在注入 `N = 2` 时执行。〔Unit〕
18. **GIVEN** Boss 判败且 `consecutiveBossLosses` 由 0 变 1，**WHEN** 模拟，**THEN** `stopReason = 'boss-lost'`。〔Unit〕
19. **GIVEN** 全部六值 `stopReason`，**WHEN** 检查优先级表（F3），**THEN** 每个值都在表中有一行且顺序与 F3 一致。〔Unit〕

### Group E — 背包与 essence 守恒

20. **GIVEN** 一次缺席产出 N 件 `drops`（经 9 过滤后、交给 `admit` 的），**WHEN** 模拟结束，**THEN** `outcome.bagDelta + outcome.overflowCount = N`（**不包括 `filteredOut`**，后者走 essence 通道，见 F5）。〔Integration〕
21. **GIVEN** `bagDelta`，**WHEN** 检查，**THEN** `bagDelta ≤ capacity − bagAtStart`（19 的 `capacity = 60`；旧文写死 `≤ 60` 在包已非空时是 vacuous 的）。〔Integration〕
22. **GIVEN** `essenceGained`，**WHEN** 与 13 的 `applyOverflow` 逐次累加结果（含 `remainder` 串接、含 `filteredOut` 的 0.005/件通道）比对，**THEN** 相等（本系统不重算 `floor(n/200)`）。〔Unit〕
23. **GIVEN** 一次缺席产出 0 件掉落，**WHEN** 模拟，**THEN** `bagDelta = 0`、`overflowCount = 0`、`essenceGained = 0`，且 `admit` 零次调用。〔Unit〕

### Group F — 宝箱

24. **GIVEN** `floor = 1`、`cleared = false`、`submittedBuild ≠ null`、`elapsedSeconds = 2160`（恰一箱，起点 `alreadyHeld = 0`），**WHEN** 模拟，**THEN** `scheduledChests(2160, 0) − chestsScheduled = 1`，恰 1 次 `accumulateChests` 调用、队列 +1、恰好分配 1 个 `eventId`（不逐 tick 重复累加），且 `openChest` **零次调用**（R9：开箱归 21）。〔Integration〕〔BLOCKED：X14〕
25. **GIVEN** 缺席期间累积 3 箱，**WHEN** 模拟结束，**THEN** `chests.queue.length` 增加 3、恰好分配 3 个 `eventId`（无重复累加），且 `openChest` **零次调用**。**若这次缺席在 Boss 判败后仍有剩余时长（队伍停住），宝箱仍按整段时长补排（尾巴）**（11 R1：队伍停住时箱子照累；E17：尾巴与停因无关）。〔Integration〕〔BLOCKED：X14〕
26. **GIVEN** 宝箱队列已达 30，**WHEN** 再模拟 100 箱时长，**THEN** 队列仍为 30、零次新 `eventId`，且 `elapsedUsed`、`floor`、`essenceGained`、`bagDelta`、`overflowCount` 与同输入的无箱基线逐字段相等。〔Integration〕

### Group G — 时钟与边界

27. **GIVEN** `elapsedSeconds = 0`，**WHEN** 模拟，**THEN** 零 tick、零推进、`outcome.elapsedUsed = 0`，且 `resetAbsence` **零次调用**（E1）。〔Unit〕
28. **GIVEN** `elapsedSeconds = -1`，**WHEN** 模拟，**THEN** 抛 `TypeError('absence-seconds-negative')`。〔Unit〕
29. **GIVEN** `elapsedSeconds = 604800`（168 h）、第 1 层，**WHEN** 模拟，**THEN** `elapsedUsed ≤ (FLOOR_COUNT − floor + 1) × (ROOM_COUNT×ROOM_S + ENCOUNTER_COUNT×TIMEOUT_SEC)`（F4 的**公式**，不随缺席时长增长）：`TIMEOUT_SEC = 60` → 42,000；`TIMEOUT_SEC = 120` → 51,000。**断言公式，不断言 42,000 这个常数**（2026-12-12 修正：`TIMEOUT_SEC` 是 data file，安全范围 20–120，42,000 只在 60 时成立）。〔Unit〕
30. **GIVEN** 168 h 缺席，**WHEN** 在**指定的目标硬件**上计时（桌面 Chrome 中端机：约 4 核 / 8 GB；低端 Android：约 2 核 / 3 GB），**THEN** `simulate` 在桌面 **< 100 ms**、低端移动 **< 450 ms** 内返回。**这是 advisory 性能目标，不是 offline 逻辑的通过门槛**；若低端超过 450 ms，由 20 的启动路径决定是否异步（X12）。**硬件型号必须写进测试记录**，否则 AC 不可复现。〔Advisory〕
31. **GIVEN** 每次缺席开始，**WHEN** 记录调用，**THEN** `resetAbsence` 恰被调用一次，且在第一个推进之前（`elapsedSeconds > 0` 时）。〔Integration〕

### Group H — 错误与损坏

32. **GIVEN** `rng.cursor` 使 `allocEvent` 抛 `RangeError('rng-cursor-exhausted')`，**WHEN** 模拟，**THEN** 异常冒泡，`cursor` 不变，不重试不回绕。〔Unit〕
33. **GIVEN** 存档 `floor = 16`（损坏），**WHEN** 调用 `simulate`，**THEN** 抛 `RangeError('save-floor-out-of-range')`，不返回 `outcome`，存档不被修改（E10）。`stopReason` 仍是**六值闭集**，不新增第七值。〔Unit〕
34. **GIVEN** 单场 `permastunned`，**WHEN** 模拟，**THEN** 该场消耗 **60 s**（`tMs = timeoutMs`，非 0 s）、继续下一场、`onCombatResult` 仍被调用（但不产出掉落）（E5）。〔Integration〕
35. **GIVEN** 离线推进被玩家关闭，**WHEN** 调用方**不调** `simulate`，**THEN** `simulate` 的返回类型始终是 `{state', outcome, diagnoses}`、**不可能是 `null`**（E16）。〔Unit〕**「21 显示路停着」归 21 自己的测试**（18 不渲染）。

### Group I — 不越权

36. **GIVEN** 系统 18 的源码，**WHEN** 搜索字段突变（`attempt.value =`、`.accumulator =`、`cursor++`、`cursor +=`），**THEN** 无任何一处；**唯一的写入形状是 `draft.<slice> = ownerFn(draft.<slice>, …)`**（把上游返回的新片整体赋回草稿，R10）。**旧的「无 `progression.` / `essence.` 直接写入」表述不可满足**——R10 的可变草稿必然整体赋值（2026-12-12 裁定，creative-director）。〔Static〕
37. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `consecutiveBossLosses`，**THEN** 无任何赋值，只读。〔Static〕
38. **GIVEN** 系统 18 的源码，**WHEN** 搜索赋值模式 `/\bpassed\s*=(?!=)/`，**THEN** 无匹配（读取与参数传递允许）；`passed` 只来自 10 带回的 `bossDiagnosisInput.outcome.passed`（X17）。〔Static〕
39. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `/(CORROSION|corros|ONSET)/i`，**THEN** 无匹配；且**断言 `advanceOneSecond` 的入参只含 `floorInput`（本层已用秒），18 无逐秒腐蚀算术**。**腐蚀归系统 10**（旧文 AC39 的「向 10 传 `CORROSION_ONSET_SEC` 常量」是错的，常量由 10 自己持有）。〔Static〕
40. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `Math.pow`/`Math.log`/`Math.sqrt`/`Math.exp`，**THEN** 无匹配。〔Static〕**「无浮点运算」单列为 AC40b〔Unit〕**：对每个数值出参断言 `Number.isInteger(...)`（grep 检测不了浮点，2026-12-12）。
41. **GIVEN** `simulate` 的返回值，**WHEN** 检查 `outcome` 的键集，**THEN** 恰为 R7 的 10 个字段（不含逐层记录、不含 `Diagnosis` 数组）；完整 `Diagnosis` 只在顶层 `diagnoses[]`（0–1 条）。〔Unit〕

### Group J — 诊断接缝

42. **GIVEN** 一次缺席（至多一次判败，16 R3），**WHEN** 检查 `outcome.failedAxes`，**THEN** 它等于那次判败的 `scalar`（不是「最后一次」——只有一次）。〔Integration〕
43. **GIVEN** 一次缺席零次判败且 `stopReason ≠ 'stalled'`，**WHEN** 检查 `outcome.failedAxes`，**THEN** 为 `null`；21 不显示失败原因区块。〔Unit〕
44. **GIVEN** 一次缺席的 `stopReason = 'boss-lost'`，**WHEN** 检查 `diagnose` 的入参，**THEN** 它是 10 的 `advanceOneSecond` 带回的 `bossDiagnosisInput`（含那一次 `BossOutcome`），不是别的层的。〔Integration〕〔BLOCKED：X17〕
45. **GIVEN** 一次缺席返回 `diagnoses`，**WHEN** 检查它，**THEN** 长度**至多 1**、若存在则是一次判败的完整 `Diagnosis`，且修改 `diagnoses` 内容**不影响** `outcome` 的任何字段。〔Unit〕
46. **GIVEN** 一次缺席的 `stopReason = 'time-expired'`，**WHEN** 检查 `outcome.failedAxes`，**THEN** 为 `null`（时间用完不是失败）。〔Integration〕
47. **GIVEN** `progression.lastFailureAxes` 非空且本次缺席零次判败、`stopReason = 'stalled'`，**WHEN** 检查 `outcome.failedAxes`，**THEN** 等于 `lastFailureAxes`（R7a）。〔Integration〕〔BLOCKED：X9〕
48. **GIVEN** 本次缺席有判败**且** `lastFailureAxes` 也非空，**WHEN** 检查 `outcome.failedAxes`，**THEN** 取**本次**的，不是持久化的。〔Unit〕
49. **GIVEN** 一次 `passed=true` 的 Boss 检验，**WHEN** 模拟结束，**THEN** `progression.lastFailureAxes` 被清空（由 16 执行，18 只读）。〔Integration〕〔BLOCKED：X9〕
50. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `/lastFailureAxes\s*=(?!=)/`，**THEN** 无匹配（读取与参数传递允许）；C-4：16 是 `progression` 唯一写者。〔Static〕

### Group K — 上游义务回归（跨系统；BLOCKED 直至回填）

51. **GIVEN** 一次缺席进包 n 件（`bagDelta` 件），**WHEN** 检查这些物品的 `pickedAt` 与 `provenance`，**THEN** 全部为 `carriedOver`（不是 `thisSession`），且手动拆一件只得 0.005 essence（19 的 X10 回填后）。**当前 BLOCKED：19 尚未落缺席 provenance。**〔Integration〕〔BLOCKED：X10〕
52. **GIVEN** 一次 8 h 缺席通过 Boss 5 与 Boss 10 两面，**WHEN** 缺席结束，**THEN** `chests` 里保留**两个** Boss 箱（不覆盖），且各自的 `eventId` 都被 21 消费一次。**当前 BLOCKED：11 的 `pending` 只有一个槽。**〔Integration〕〔BLOCKED：X11〕

53. **GIVEN** 存档 `submittedBuild = null`、`floor = 1`、`cleared = false`、`elapsedSeconds = 28800`（8 h），**WHEN** 模拟，**THEN** 队伍正常前进（`floor > 1`）、`stopReason ≠ 'no-submitted-build'`（未到 Boss 层），`consecutiveBossLosses` 不变。**这是 R5 守卫的反例**：旧伪代码会在第 1 tick 停住。〔Integration〕
54. **GIVEN** Boss 判败、`consecutiveBossLosses` 由 0 变 1（低于 `STALL_THRESHOLD`）、`elapsedSeconds` 仍有大量剩余，**WHEN** 模拟，**THEN** `resolveBoss` 只被调用**一次**、`elapsedUsed` 停在判败那一刻之前、`stopReason = 'boss-lost'`（`blockedThisAbsence` 生效）。**一次缺席至多一次判败**（R6/16 R3）。〔Unit〕
55. **GIVEN** 同一初始存档，**WHEN** 一次 8 h 缺席与在线循环各跑 8 h（在线循环按 `advanceOneSecond` 逐秒驱动），**THEN** 两者的 `rng.cursor`、`floor`、`roomsDone`、`chests.queue.length`、`bag` 件数与 `essence` 逐字段相等。**宝箱边界落在遭遇内部的用例必须包含**（R2a 的分配规则）。〔Replay〕〔BLOCKED：X13 / 在线循环尚无实现〕
56. **GIVEN** 一次缺席中某个 `2160` 边界落在某场遭遇的耗时内部，**WHEN** 模拟，**THEN** 该箱的 `accumulateChests` 调用序**早于**该遭遇的首个 `allocEvent`，且 `chests.queue` 里该箱的 `eventId` 小于该遭遇分配的 `eventId`。**边界若落在遭遇内部却在遭遇之后才排，本 AC 失败。**〔Unit〕〔BLOCKED：X13〕
57. **GIVEN** 系统 18 的源码，**WHEN** 搜索 `chests.queue.push` / `chests.queue =` / `allocEvent` 的直接调用与 `essence.value` / `essence.accumulator` 的赋值，**THEN** 无匹配；所有宝箱与 essence 的写入都经过 `accumulateChests` / `applyOverflow` 的返回值。〔Static〕〔BLOCKED：X14 / X15〕
58. **GIVEN** 已 `cleared = true` 的存档、宝箱队列空、`elapsedSeconds = 2160`（恰一箱），**WHEN** 21 打开该箱并把物品 `admit` 进包，**THEN** 该物品的 `provenance = 'carriedOver'`（不是 `'thisSession'`），手动拆只得 0.005 essence（19 的 X10 + X19 回填后）。**当前 BLOCKED：11 的 `Chest` 无 `createdAtSession`。**〔Integration〕〔BLOCKED：X19〕

