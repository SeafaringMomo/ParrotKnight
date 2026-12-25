# 跨 GDD 评审报告（Cross-GDD Review）

**日期**: 2026-12-24
**模式**: `full` —— 一致性 + 设计理论 + 跨系统场景，三遍全部执行
**自动化**: `guided` · **workflow**: `full`（每个 GDD 按 8 节全量校验）· `system_overrides`: 无
**GDD 评审**: 23 / 23 全部 · **未读**: 无（无空文件、无占位符）
**引擎**: Web — Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1（`docs/engine-reference/web/VERSION.md`）
**Entity registry**: 已加载（`design/registry/entities.yaml`，`last_updated: 2026-11-27` —— 注意其自身已过期，见 W-9）

**评审方式**：五组一致性簇（A 地基 / B 核心规则 / C 经济 / D Boss 与缺席 / E 持久化与表现）+ 一遍设计理论 + 一遍我自己的场景走查，共 7 条独立路径。三条路径在**同两个缺陷**上独立汇合（C-1 与 C-2），这是本次最强的信号。

---

## 判定：**FAIL**

14 项阻塞。其中 C-1、C-2、D-1、D-2、D-3 不是文档同步，而是**改变机制**或**使接口不可实现**。其余多为「单一文件即可修完」。

**不得进入 `/create-architecture`**：架构会把 C-2 的形状错误与 C-7 的未登记存档契约原样继承。

---

## 一、一致性 — 阻塞

### 🔴 C-1 装备预算 54→72、总属性点 172→200：穷举是在 `POINT_VALUE = 1` 下跑的
**涉及**: 12、5、3、4、registry、systems-index

`attribute-points-and-respec.md:285-286`：

```
| BASE_SUM   | int | 40 | 系统 5（12+10+8+10） | 基值总和 |
| GEAR_TOTAL | int | 54 | 系统 3（18 × 3 部位） | 装备总预算 |
```

两个输入都已过期：

- **系统 5 五属性基值 = 50**（`BASE_POW 12 / SPD 10 / RES 8 / VIT 10 / HP 10`，`attributes-and-derived-stats.md:459-463`），系统 12 的 40 漏了 `BASE_HP`。
- **系统 3 预算 = 24/部位 → 装备 72**（`item-and-affix-model.md:124`「预算从 18 定为 24（2026-11-27 修订）」）；54 是 18×3，即已废弃值。

系统 4 自己写对了：`floor-and-boss-definitions.md:388`「161 点 = 基础 50 + 加点 39 + 装备 72」，且其三行 **141/151/161 恰好 = 50 + 19/29/39 + 72**。

**推论（本次最重要的算术结论）**：**那场 11,329 配装的三墙互斥穷举，是在 `POINT_VALUE = 1` 下跑的。** 用户 2026-12-04 把 `POINT_VALUE` 定为 2，晚于并静默改写了穷举的预算轴，而**没有任何文档记录这条关系**。

于是：

| 项 | 文档说 | 实为 |
|---|---|---|
| band 2 总属性点（+2） | 172 | **200** |
| band 2 等级占比 | 45% | 39%（78/200） |
| band 2 装备占比 | 31% | 36%（72/200） |
| band 0 总属性点（+2） | 未算 | **160 ≈ 验证过的 band-2 上限 161** |

band 0 的 160 才是真正的代价：`floor-and-boss-definitions.md:404-406` 的互斥表显示 `|B15| = 0` 于 141 与 151、`28` 于 161 —— **band 0 玩家凭等级封顶就能拿到通过 B15 所需的强度，三 band 阶梯消失**。

**改法**：系统 12 修 `BASE_SUM=50`、`GEAR_TOTAL=72` 及全部「172」出现处（Overview、R1 注、调参表、校准表、X4、OQ1），重算占比；系统 4 OQ1 把「扩到 band-2 当前点数」写成自身义务并注明点数；registry 的 `pointBonus`/`POINT_VALUE`/`levelShare` 三处同改。**若保留 +2，穷举须在 200（而非 172）与 band 0 的 160 上重跑。**

### 🔴 C-2 `8 → 15` 的 `block` 形状不可实现
**涉及**: 8、15、12、5、10、6

系统 8 R1 的唯一 `StatBlock`：

```ts
interface StatBlock { flat: {POW,SPD,RES,VIT,HP}; pct: {...}; PEN_permille: int }
```

其 `compose()`（F1）只累加三件装备的词条，**不含 base、不含 points**，三空位返回全 0。

系统 15 R2/F1 却写：

```
final.POW = block.POW            # F1「全部是恒等」
require block.POW >= points.POW × POINT_VALUE
```

三处不一致同时成立：

1. **形状**：`block.POW` 不存在（应为 `block.flat.POW`）。17（AC35）与 15 都按 `block.POW` 打字。
2. **加点**：8 明写「`submittedBuild.block` 只含装备贡献」；12 的 X2 要求 8 折入 `points`；15 假设已折入。**8 的 `compose(equipped)` 收不到 `points` 参数**，也没有任何系统真的做这次加法（15 自己说它是校验、不是加法）。
3. **基值**：5 的 F5 需要 `base + Σflat`；`final.POW = block.POW` 没有 base 项。

第四处：`auto-explore-and-encounters.md:138` 把 `FloorInput` 类型写成「玩家 `StatBlock`」，而 6 的 `CombatInput.player` 要的是 5 的**最终五属性 + PEN**。且 10 的上游表只有 2 与 4，**系统 5 不在依赖图中**。

**后果**：墙与战斗对同一份配装用两套属性向量，`resolveBoss` 与 `resolveFloorCombat` 不一致 —— Pillar 5「墙检验的是队伍实际用的配装」作废。

**改法**：指定唯一组装者。或 8 的 `compose` 增 `points` 入参并输出最终属性（改 R1/F1/AC），或 15 的 `assembleBuild` 成为唯一折点（读 `block.flat` + base + points，删「block 已含加点」）。无论选哪条，5 的 `Σflat` 定义、12 的「8 负责折入」义务、8 的 `StatBlock` 形状、15 的 F1/AC2/AC3、10 的 `FloorInput` 必须同步。

### 🔴 C-3 `applyOverflow` 在系统 13 不存在
`grep -c applyOverflow design/gdd/essence-and-dismantle.md` → **0**。13 的 F1 只定义纯函数 `overflowYield(acc, n)`，正文声明自己是 `essence` 片的唯一写者，却没有一个写者函数。

18 调它（16 处）、21 调它（9 处），21 的依赖表还标 ✅。

**改法**：13 落 `applyOverflow(essence, n, provenance) -> essence'`（18 的 X15 已欠）；21 的依赖在落地前改标〔BLOCKED〕。

### 🔴 C-4 `filteredOut` 通道在 13 无家
`grep -c "filteredOut\|过滤" design/gdd/essence-and-dismantle.md` → **0**。

9 的 R8 说被过滤掉的件数交给 13 按 0.005 换能；18 的 F5 已把「进包溢出 + filteredOut」合并成 `n_i` 喂给 13。**13 的 Dependencies 与状态表只承认「溢出 n 件」与「手动拆解」两条通道。**

**改法**：13 显式承认第三条 0.005 通道并写入 Dependencies。

### 🔴 C-5 箱子的 RNG 序数：9 说每件一个，11 说每箱一个
- 9：`loot-and-auto-pickup.md:639`「系统 11 必须复用 `dropOne`，**每件一个 `allocEvent`**」；`:644`「一个物品恰好消费 **1 个** `allocEvent` 序号」。
- 11：`chest-system.md:161`「**一个箱只占一个序号，不是一件占一个**……若一件一个序号，箱子数就会改变 `cursor` 的推进速度」；AC31「一个箱恰好消耗**一个** `eventId`」。

两者互斥。三件档的箱在 11 里消耗 1 个序数、在 9 里消耗 3 个 → **C-3 的逐位复现断裂**。9 记为 X10（未落），11 非但不认，还写了反面论证。registry 的 `dropOne` 描述倾向 9。

**改法**：由 11 或 9 之一裁决并互述。

### 🔴 C-6 `bag` v2→v3 迁移默认三处不一致
`loot-and-auto-pickup.md:249-250` 的 migrate 块：

```
{ minRarity: 1, ... },   # band 1：rare+
{ minRarity: 1, ... }    # band 2：rare+
```

其自带注释（`:254`）说「与 R5 的新默认一致」；但**同文件 `:258`、AC37 与系统 19 的 R7/AC13 都说「三份全通过」**。

错的默认会改变首次遍历的体验，并可能藏掉 Boss 5 的普通装答案（`item-and-affix-model.md:477` 的 k=1 全 HP 普通装）。

**改法**：以 R5 的 rare+（2026-12-09 裁定）为准，改 `:258`、AC37、19 的 R7/AC13。

### 🔴 C-7 `affixAlgoVersion` 无家：系统 3 提出了一个存档层契约而不登记
系统 3 的 F4b（`item-and-affix-model.md:403-407`）：

> **裁决：算法版本存于信封层（`schemaVersion` 旁），不是 `bag` 片。** 理由：`equipped` 是**独立片**……

但：

- 信封固定**四个顶层键**（`state-envelope-and-migrations.md:60`），C-3 阶段 1 校验「四键齐全」。
- `meta` 被校验为恰为 `{savedAt: 整数 ≥ 0, gameBuild: string}`（`:82`）—— 没有第五个键的位置。
- 系统 3 的前提本身也错：`equipped` **不是独立片**，它是 `equip` 片的字段（C-2 表，归 8）。
- 系统 3 的 Dependencies 只列 `{5, 2}`，**没有系统 1**，也**没有 X 项**。

对照：系统 2 为同类改动 `tickHz` 立了 `X3`（`counter-rng.md`）并要求 `meta` 增加 `tickHz`。**系统 3 走的是同一条路，却没有 escrow。**

**后果**：F4b 的迁移规则依赖一个不存在的状态，且没有任何系统拥有它。这是**未登记的存档契约变更**。

**改法**：系统 3 对系统 1 立契约变更（按 2 的 X3 先例），选定具体落点（如 `meta.affixAlgoVersion` 并同步 `EnvelopeMeta` 与校验）；系统 1 拥有它。同时把「`equipped` 是独立片」改为「`equip` 片、字段 `equipped`、归 8」。

### 🔴 C-8 `checks[].unit` 两套词表，且 15 的 `heal` 行自相矛盾
- 15（`:671`）发**中文标签**：`checks[] 必须带 unit 字段（伤害 / 毫秒 / 毫‰/秒）`。
- 17（`:83`）定义 `export type Unit = 'damage' | 'ms' | 'milli‰/s'`，并（`:210`）声称「系统 15 的 R5 已把 `unit` 写进 `checks[]`；本系统转出同一套字符串」。
- 21（`:126`）同用机器码。

17 的 R10 逐位对拍与 AC39、21 的格式化器，都建立在一套 15 并不发出的字符串上。

另：15 R5 表内 `heal` 行写 `actual = bossHp × 1000 / netDpsPermille 的符号`（一个符号），而其 F3/AC14–17 与 17 AC12（`heal.actual === -12916`）都是 `netDpsMilli`。

**改法**：统一一套词表（建议 15 发机器码，中文只在散文里）；15 R5 的 `heal` 行改为 `actual = netDpsMilli`、`unit = milli‰/s`。

### 🔴 C-9 `BuildError` 在离线路径无人捕获
- 16 R8 的禁止表：`自己调 resolveBoss | 它读结果，不跑战斗（→ 15；BuildError 由 18/在线提交路径捕获）`。
- 18 全文 `BuildError` **0 次**；其签名 `simulate(...) -> { state', outcome, diagnoses }` 无 error 分支；E 系列无该情形。
- 17 AC38：`BuildError 由系统 15 抛出；本系统不捕获、不转换`。
- 15 OQ5 自认未决。

**后果**：一份 `block < points × POINT_VALUE` 的存档缺陷会从 `simulate` 逃逸且无 `AbsenceOutcome`；「错误不是失败」的不变量在离线路径完全无人履行。

**改法**：裁 15 OQ5。或 18 增具名非失败出口（含 AC），或 16 改口并点名真正的捕获方（启动路径 / 在线提交）；21 的 `present()` 需定义该输入。

### 🔴 C-10 自动开箱无 UI owner，屏 2 对任何玩家都不到达
- 20 存 `session.autoOpenChests`（默认 `true`）。
- 21 的 E11 依赖一个「设置里的开关」。
- 25 的 settings 面板只有**两个音量滑杆 + 静音**（`vue-panels.md:542`），没有开箱开关。
- 11 全文 `autoOpenChests` **0 次**；其 OQ1 仍说「`autoOpen` 在信封里没有家」。

**后果**：默认 `true` ⇒ 累积时即开 ⇒ `chests.queue` 为空 ⇒ 屏 2 不播放。而屏 2 是 art bible §2.3 状态 5 的**唯一承载**，也是 21 Summary 的第一句（「把宝箱逐箱点亮」）。**没有任何玩家会看到它。**

**改法**：给开关一个 UI owner（25 的 settings）并让 11 读 `session.autoOpenChests`；或按 X2 的处理方式记成〔BLOCKED〕，不要假定屏 2 可达。同时回填 11 的 OQ1/X2。

### 🔴 C-11 C-4 契约表过期，会丢掉 `cleared` 与 `pending`
- `systems-index.md:257` / `contracts.md`：`progression` = `floor, consecutiveBossLosses, checksThisAbsence`（三字段）。
- 同文件系统 16 行、`state-envelope-and-migrations.md:121`：**四字段**，多 `cleared`。
- `systems-index.md:256` / `contracts.md`：`chests` = `queue`；信封与 11：`queue, pending`。

按 index/contracts 那份建注册表，会丢 `cleared`（16 的 `floor-cap` 依赖它）与 `pending`（11 R5 的 Boss 箱依赖它）。信封 C-2 是对的，index 与 contracts 未同步。

### 🔴 C-12 设计理论 D-1：PEN 不被任何墙读取
15 硬编码 `PEN = 0`，理由是「band 0–1 的玩家没有 PEN 装」。但 **Boss 15 在 band 2，90% PEN 可得**。而三面墙护甲为 **0 / 12 / 9**，交叉点 `A* = 12.5` —— **B15 的 9 在交叉点以下，PEN 即使被读也是净亏**。

系统 3 的「高护甲墙」原型（`item-and-affix-model.md:46`）与 fantasy #3（「我终于有一件能破它的甲」）在游戏里**不存在**。传奇的存在理由（「换来的是破甲解与形状宽度」）两半都付不出：破甲无墙读，形状宽度因 k=4 典型比 k=2 最优慢 81% 而无价值。**最高稀有度在唯一决定进度的战斗里被支配。**

**改法**：给一面墙加读 PEN 的腿（须按 C-1 修好的点数重跑穷举），或把 PEN 从 MVP 删除并改写 3 的 R4 表述与 fantasy #3。**不要发一个第三部分是装饰的三段式词条系统。**

### 🔴 C-13 设计理论 D-2：Pillar 6 无法由任何上限落实
Pillar 6 的检验语：「**「等更久」必须无效**」。概念断言这是已解决的（`pillars.md:29`「由 Pillar 5 的 band-cap 堵住」；`chest-system.md:82` 重复）。

但 `level_cap` 封 XP、`lootBand` 封**可得形状的分布**、`CHEST_CAP = 30` 只封宝箱。**没有任何东西封「抽取次数」。** 而墙要的是**特定形状**（设计自己的证人是 Boss 5 的 k=1 全 HP 普通装），每抽独立同分布，`P(拿到答案)` 严格随时长单调。

三天的缺席抽约三倍次数，分布不变。**回归越晚严格越好，在决定墙的那个维度上，且永远如此。** 所有已提的补救（per-band 预算/k_max/PEN 上限、频率收敛、暂停宝箱）封的都是**速率**，不是**累积概率**。

essence 涓流同形：13 的不变量写「主动效率恒高于被动一个数量级以上（23×）；比值掉到 5× 以下 Pillar 6 失效」——**把一个要求「零」的支柱，用「23× 更差」当作证明**。

**改法**（二选一，须明确写下）：
(a) Boss 箱是唯一的 band 外答案（已有保底），band 内掉落在同一 band 抽 N 次后**移除答案形状**；
(b) 改写 Pillar 6 为「等待不买到**单件强度**，只买到对形状的更多次尝试」，并放弃「回归频率无关」的声明。**（b）诚实，但放弃 MVP 假设；（a）是能救它的那条。**

### 🔴 C-14 设计理论 D-3：MVP 阈值无法证伪假设
一次 12 h 缺席、全胜、从第 1 层 → **15 层通关**（16 的 Overview 表）；8 h → 第 13 层。整局约 10 行走小时，玩家按概念自己的节奏（8–24 h 回归）**第一次回来就走完内容**，且无重走（遍历 15 层后路永久结束）。

在此预算下，阈值 4 是「整局中做出 ≥1 次『不是换更高数字』的替换」—— 即 2–3 次配装决策之后的一次替换。MVP 文档自己批判前作的原话是「样本量趋近于零的那个版本，是花三个多月去证明一个已被自己机制提前否证的假设」。**替代版把样本从 ~1 个 Boss 提到 3 个 Boss、1–2 次回归。**

**改法**：(a) 让一个 band 可重走（须无新强度 —— 即 C-13 的 (a)），或 (b) 接受更长的 Stage A（1–50 层）后再测假设，或 (c) 把阈值 4 换成能看见**为什么**发生替换的 think-aloud / 决策追踪。

---

## 二、一致性 — 警告

| # | 冲突 | 涉及 | 证据 |
|---|---|---|---|
| **W-1** | `COMPANION_DAMAGE` 6 写 **3**，14/15/registry 写 **10**；三墙互斥证明作废但**系统 4 自己没记** | 4,6,14,15 | 6:578 vs 14:398 / 15 F2 / registry:1208。14 X3 与 15 OQ2 已记；4 的 OQ1 无随从字样 |
| **W-2** | `enemy.periodMs` 6/14 写 **2100–2400**，系统 4 实际 **1250–2000**（swarm ×1/2 → **625**） | 4,6,14 | 6 的 F2 变量表 vs 4 的 F4 Output Range。后果：band-2 后排 swarm（625）恒 < stun 1200 → 保证 `permastunned`；6 的「最短 2100」前提为假 |
| **W-3** | 15 的「**2,250 组配装**」实为 **1,500** | 15 | 5×5×5×4×3 = 1500（500 配装 × 3 墙）。样本被高报 50% |
| **W-4** | 15 仍以「`hybrid 44/34/9/58` → 585/580 **判败**」为旗舰 AC；17 复审日志已证为 4 元组误读（VIT 16 → **540/580 通过**） | 15,17 | 15 AC19「本 GDD 最重要的一条」 vs `reviews/failure-diagnosis-review-log.md:14`。两个相邻 GDD 的可测 AC 对同一份构建断言相反结论 |
| **W-5** | band-1 `narrow`: 10 说「14 选姿态」，14 说「没什么可选的，退化为恒真」 | 10,14 | 10 R6/AC24 vs 14 R6。band 1 的危害是静默空操作 |
| **W-6** | `session` 片「唯一写者」被 22（直接推进 `lastSeenAt`/`currentSessionId`）与 21（置 `absenceSettled`）同时违反 | 20,21,22 | 20 R10「唯一写者」 vs 22 R4 与 21 R11。修法：20 暴露 `advanceSession(session, now')` / `settleAbsence()`，调用方只调函数 |
| **W-7** | 「丢弃一件」写路径未定义：25 写 `remove`、19 状态表写 25 移除、19 又声明自己是 `bag` 唯一写者 | 19,25 | 25:152 / 19:130 / 19:276 三方并存 |
| **W-8** | 25 手机边界自相矛盾且超出 art bible 裁定的四件事 | 25 | 25:546「只有四件事」 vs 25:556「其余六个面板手机可编辑」+ AC12。art bible §7.3 裁定的是四件，不含加点/姿态/拆解/过滤 |
| **W-9** | registry `RARITY_WEIGHTS` 仍是 `[800000,180000,20000,68]`，其 owner 系统 9 已于 2026-12-08 删掉 band-0 传奇；11 的 `BOSS_CHEST_RARITY` 论证仍引用 68/1,000,068 | registry,9,11 | registry:1397 vs `loot-and-auto-pickup.md:134`（band 0 = `[800000,200000]`）。11 的结论仍成立（band 1 的最大非零档确为传奇），但**点名的那条证据已假**；band 0 的 rarity 率 18.00% 也应为 20.00% |
| **W-10** | 已由 owner 答复却仍标「未落」的 X-义务 | 8,15,19,20,21,25 | 19 的 X2（20 已供 `currentSessionId`）；15 的 X3（8:182 已列 15）；21 三处「25 未设计」（25 已 Designed 且已消费 `SummaryView`） |
| **W-11** | `systems-index.md` 系统 5 行 `doc = —`，而 `attributes-and-derived-stats.md` 存在（663 行） | index | 全 23 个 GDD 文件中唯一的 index/文件不符。`artifact-check` 读 index |
| **W-12** | 20/21 仍称 `design/accessibility-requirements.md` 不存在；该文件今天已重建 | 20,21 | 21 B2 / 20 OQ4·AC38 vs `design/accessibility-requirements.md`（14,109 B，untracked）。**已满足的阻塞条件不该继续读成未满足** |
| **W-13** | `?debug=1` 按设计进生产包，等于给玩家 Pillar 5/6 后门，与 22 自己「玩家永不遇见它」冲突 | 22 | 22 R7/E11「E11 要求它存在，好让 e2e 在生产产物上跑」 vs 22 Summary。22 的 OQ5 只标了 `?cheat=1` |
| **W-14** | 16 的 `lastFailureAxes` **在 16 的 GDD 里不存在**（grep = 0），18 的 X9 与 21 的 `fromLastAbsence` 都建立在它上面 | 16,18,21 | 18:822 X9「16 需新增」；16 全文 0 次。第 6 晚 `stalled` 时 `failedAxes` 无来源 |
| **W-15** | Pillar 1「失败付出时间和战利品」实际不付出任何东西 | 1 支柱,16,7,9,12,15 | 失败给 XP 与掉落（`pillars.md:27`）、Boss 箱只是延迟、重试无限且免费、respec 免费。Pillar 4「每个选择都有代价」在无任何代价的集合上成立不了 |
| **W-16** | 「新档第一次提交」的路径本身对（18 R5 的 `no-submitted-build`），但受 C-2 拖累：等级 1、零装备的玩家被按 `POW 0` 判 | 18,8,15,16 | 8 E3 说「系统 15 返回 no-submitted-build」，15 E5 说「本系统不被调用」——两处措辞相反（真正的产出者应是 18 或在线路径） |
| **W-17** | 16 的 `N=2` 注写 `checks=3`，与其自身钳制 `min(checks+1, N)` 及 18 AC17 的 `=2` 矛盾 | 16,18 | 16:155 vs 16:249 与 18:946 |
| **W-18** | `resetAbsence` 在零长缺席：16 AC31 要求恰好一次，18 E1 禁止 | 16,18 | 18 的理由是载荷性的（否则重开游戏 = 无限次 Boss 检验） |
| **W-19** | `cleared` 一名两义：10 指「本层走完」，16 指「通关」 | 10,16,18 | 10:148 vs 16:107。10 的字段不持久，但同名反义对实现者是陷阱 |
| **W-20** | 48 min/层的 Pillar 2 上限在 `TIMEOUT_SEC = 60` 下不可达（真上限 = 2200 + 10×60 = **2,800 s = 46.7 min**）；16 F3 仍用它推理 | 10,16,6 | 10:216 vs 6:577。结论不变，框架错 |
| **W-21** | 21 硬读 16 的 `STALL_THRESHOLD` 但 §Interactions 无 16 行；21 AC18 要的 `fromLastAbsence` 18 不产出（18 的键集恰为 10 个字段） | 21,18 | 21:632 vs 21:360-369；21 X10 已记，18 侧无对应项 |
| **W-22** | 18 AC5 记录的调用链漏了 11、含了从不被调用的 8 | 18 | 18:926 vs 18 R2 第 1 步（11 按时间序交错）与 18:87（8 不被调用） |
| **W-23** | 三套互不相容的物品流模型（187.5/遍历、142.5/8h、703/8h），且 13 的「/天」基准是 9 的 X12 宣布不存在的那一个 | 9,13,18,19 | 13 的 11.37 天建立在 2,110/天；9 的 X12 说「逐日流量不存在」 |
| **W-24** | 头条 Pillar 6 比值：13 说 **23×**，19 说 **~94×**（容量 120 时 ~178×），同名为「主动/被动比」 | 13,19 | 13 按「每小时」，19 按「每次遍历」——两个量同名。balance pass 会引用哪个？ |
| **W-25** | 空值词表缺失导致 `'none'` 可从 18 的零推进路径到达 21，而 21 无句子 | 16,18,21 | 21 E2 的非法值分支兜住（原始字符串 + console warning）。依赖是隐式的，值得写一行「`none` 预期永不抵达」 |
| **W-26** | 22 的「跳时间与真实缺席逐位等价」对 ≤60 s 跳过不成立 | 22,20 | 22 调 `simulate`，20 的启动路径在 `absent ≤ 60` 时不调。22 的 OQ2 已提出 |

## 三、场景走查（6 条）

1. **8 h 回归**：启动 → 缺席 → 摘要 → 开箱 → 判断 → 提交
2. **首次启动、从未提交过配装**
3. **停滞玩家第 6 晚回归**
4. **开箱中途关闭**
5. **调试时间跳（22 驱动 18 与 20）**
6. **自动开箱开启时回归**

| 严重度 | 场景 | 系统 | 失效模式 |
|---|---|---|---|
| 🔴 | S5 `StatBlock` 形状 | 8,15,5,12,10,6 | 第 5 步「判断」：墙与战斗用两套属性向量，Pillar 5 作废（= C-2） |
| 🔴 | S1/S2 `absenceSettled` 复位缺失 | 20,21 | 首次迁移后恒为 true → 面板永不渲染、宝箱队列永不经 21 排空（= W-6 的邻居，21 的 X2 已记，确认 20 属实） |
| 🔴 | S4 中断开箱双发 | 21,11,19,13 | 11 无 `consumeChests`；重开时队列仍含已开箱 → 物品与 essence 双发（21 的 X5b，已记） |
| ⚠ | S3 第 6 晚 `stalled` | 16,18,21 | `stopReason='stalled'`、零检验，`failedAxes` 需从 16 的 `lastFailureAxes` 取——**该字段在 16 里不存在**（= W-14） |
| ⚠ | S5b 22 写 `session` | 22,20 | 20 声明唯一写者，22 直接赋值（= W-6） |
| ⚠ | S1c 启动调用序 | 20,21,18 | 20 R13 第 4 步仍写 `21.present(outcome, queue, diag)`；21 R1 与 18 X16 已是两参 |
| ℹ | S6 自动开箱无执行者 | 11,18,20,21 | 11 R7 说「累积时即开」，18 R9 说从不开箱，21 只在回归时跑 → 默认 true 下无人执行（= C-10） |

## 四、机械核验（脚本级）

- **章节完整性**：23/23 个系统 GDD 全部含 `full` 档 8 节 + `## Summary`，零占位符。**这是「22/22 已设计」唯一字面成立的一维。**
- **W-11**：全 23 个文件中唯一的 index/文件不符是系统 5 的 `doc = —`。
- **双语**：8 个 GDD 缺 `.en.md` 副本（5、6、2、8、20、1、25、7）。
- **25 的 AC 头**写「22 criteria」，实为 **23** 条。
- **25 的工具链 T1–T4 与仓库实况一致**（已逐项核对）：`package.json` 只钉 `typescript 7.0.2`（无 6.0 双装）；`vite.config.ts` 的 `plugins` 无 Vue 插件；`tsconfig.json` `include: ["src"]` 不含 `.vue`；`docs/engine-reference/web/modules/` 不存在。**T2 意味着今天无法编译任何 `.vue`**——这是 25 的第一条 story 的真阻塞，归 `technical-director`。

---

## 五、标记需修订的 GDD

| GDD | 原因 | 类型 | 优先级 |
|---|---|---|---|
| `attribute-points-and-respec.md` (12) | C-1 预算常量错，穷举义务指向错数值 | 一致性 | Blocking |
| `boss-build-check.md` (15) | C-2 形状、C-8 单位、W-3、W-4 | 一致性 + 设计 | Blocking |
| `equipment-and-statblock.md` (8) | C-2 `StatBlock` 形状与折点 | 一致性 | Blocking |
| `item-and-affix-model.md` (3) | C-7 `affixAlgoVersion` 无家；C-12 PEN 无墙读 | 一致性 + 设计 | Blocking |
| `essence-and-dismantle.md` (13) | C-3 无写者、C-4 `filteredOut` 无家 | 一致性 | Blocking |
| `chest-system.md` (11) | C-5 序数、C-10 自动开箱、W-9 论据 | 一致性 | Blocking |
| `loot-and-auto-pickup.md` (9) | C-5 序数、C-6 迁移默认 | 一致性 | Blocking |
| `attributes-and-derived-stats.md` (5) | C-1 基值引用、C-12 派生值无人读 | 一致性 + 设计 | Blocking |
| `floor-and-boss-definitions.md` (4) | C-1 OQ1 义务、W-1 随从重跑 | 一致性 | Blocking |
| `run-progression-stall-and-band-gate.md` (16) | W-14 缺字段、W-17、W-18、C-9 归属 | 一致性 | Blocking |
| `failure-diagnosis.md` (17) | C-8 单位、W-4 | 一致性 | Blocking |
| `return-summary-panel.md` (21) | C-10、W-21、W-12、S1c | 一致性 | Blocking |
| `vue-panels.md` (25) | W-7 丢弃、W-8 手机边界 | 一致性 | Blocking |
| `bag-cap.md` (19) | C-6 迁移默认、W-7、W-10 | 一致性 | Warning |
| `save-persistence.md` (20) | W-6 唯一写者、W-12、S1c | 一致性 | Warning |
| `debug-time-skip.md` (22) | W-6、W-13 | 一致性 | Warning |
| `state-envelope-and-migrations.md` (1) | C-7 落点、C-11 表、W-4（C-1 示例键） | 一致性 | Warning |

**另需局部修正但本次未改其索引状态**（原因：本轮问题只点名了上面 17 个）：

- `combat-resolution.md` (6) — W-1 `COMPANION_DAMAGE=3`、W-2 `periodMs` 域、W-2 AC24 夹具。**建议下一轮优先处理**：它是唯一持有与 registry owner 冲突的活跃值的系统。
- `auto-explore-and-encounters.md` (10) — C-2 `FloorInput` 类型、W-5 `narrow`、W-20。
- `xp-and-levels.md` (7) — W-6（守恒式归属）、index 的 `levels` 片拥有者标注。
- `companion-and-stances.md` (14) — W-5 `narrow`、AC22/AC25 需按 `COMPANION_DAMAGE=10` 重基线。
- `counter-rng.md` (2) — C-5 `allocEvent` 契约（`dropOne` 的序数粒度归它裁）。
- `offline-simulation.md` (18) — C-3/C-4/C-5 的消费方、W-21、W-22。当前已是 `In Review`，故未降级。
- `design/gdd/systems-index.md` 与 `design/registry/entities.yaml` — C-11、W-9、W-11、W-12 的落点。

---

## 六、修法次序（建议）

1. **C-1 先裁 `POINT_VALUE`** —— 它决定 C-2 的验算基数、D-4 是否成立、以及墙穷举要不要重跑。**这一条不定，别的修完会返工。**
2. **C-2** 定唯一组装者（8 或 15），然后 5/8/10/12/15 一起改。
3. **C-7 / C-3 / C-4 / C-5 / C-6 / C-11** —— 契约与写者，纯工程正确性，可并批。
4. **C-8 / C-9 / C-10 / C-12**。
5. **D-2 / D-3** 需要用户裁定（改机制还是改支柱文字），不能由文档同步解决。
6. 其余 W-* 一轮编辑清完。

## 七、通过项（明确记录，避免只报坏消息）

- **空值词表**：21 为六种 `stopReason` 各配一句且两两不同（AC11），含 18 合成的 `time-expired`；无第七值被发明。
- **常量值**：`CHEST_INTERVAL_S=2160` / `CHEST_CAP=30` / 18 h 饱和 / 1/6/13/20/30 五行表，11、18、21、registry、概念文档**完全一致**。`QUOTA_CHARS=5,242,880`、`MAX_ABSENCE_SEC=604800`、`BREAKPOINT_PX=768`（与 21 的 UX 规范同值）、`MIN_PUBLISH_MS=16`、`PAIR_MIN_COLUMN_PX=372`、`GUTTER_PX=24` 各自单 owner、registry 与 GDD 一致，**无所有权冲突**。
- **离线/在线纯度**：15/16/17/18/19/7/8/6 逐个自述纯函数，无第二写者写 16 的四个字段；`cursor` 只经 `allocEvent` 推进；18 无 `cursor + n`。Pillar 2 的复现性基础成立。
- **`admit` 不淘汰**（19 R2）正确消解了 3 的 X13；去重归属（3:488 → 19 R4）已闭合。
- **17 只归因不推荐**：R9、AC34、AC21 与 21 的 AC（禁「建议/应该/推荐」、禁「比上次/变强」）无矛盾。
- **文档自审深度**：OQ 常直接针对自身核心主张（15 OQ1/OQ2、14 X3、16 X1/OQ2、12 OQ2、9 D1–D8）。多数「已知债务」的**归属与后果**都写得准确 —— 本次 FAIL 的问题在于**有若干条记录的数值本身是错的**，以及**有若干条只在一侧被记录**。

---

**判定：FAIL** —— 14 项阻塞，其中 5 项改变机制或使接口不可实现。未进入架构阶段。
