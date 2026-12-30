# 地牢行者 (Dungeon Walker) — 主架构

## Document Status

- **Version**: 1.1
- **Last Updated**: 2026-12-29
- **Engine**: Web — Vite 8.3.4 / TypeScript 7.0.2 / Phaser 4.2.1 / Vue 3.5.46 / Vitest 5.0.5 / Playwright 1.64.1
- **GDDs Covered**: 23 份 GDD（系统 1–22 与 25）。其中 **2 个模块已存在于磁盘**、19 个是**规划中**、3 个是接缝/未设计
- **模块计数**（`/create-epics` 用这张表，不要从散文里数）：

| 指标 | 数 | 排除项 |
|---|---|---|
| GDD 文件 | 23 | 系统 23/24 未设计；26–32 在 Alpha 之后 |
| **已存在于 `src/game/`** | **2** | `save/`（系统 1，已实现）+ `rules.ts`（59 行脚手架，非系统；见 §Module Ownership 的处置说明） |
| **规划中、尚未创建** | **19** | 5 Foundation + 11 Core + 3 Feature（17/18/19） |
| 非纯 / 有 I/O 的模块 | **2** | 20（`localStorage`）、21（`present` 只产视图，但属 Feature UI 面） |
| 接缝（不是模块） | **4** | 22 `?debug=1` · `snapshot.ts` · `loop.ts` · `main.ts` |

> **这张表上一版是错的，已改（2026-12-29，TD-PHASE-GATE 发现）。** 它原写「建成模块 19」，而 `ls src/game/` 只有 `rules.ts` 与 `save/` —— 那 19 是**规划**数，不是**现有**数。`/create-epics` 会照这张表切故事，把它当现状会切出 18 个不存在的目录。

- **ADRs Referenced**: ADR-0001, ADR-0002, ADR-0003, ADR-0004, ADR-0005（五份全部 Accepted）
- **TR 基线**: 452 条，全部为永久 ID（`docs/architecture/tr-registry.yaml`，452 `active`，校验 0 错）
- **TR 覆盖**: **186 / 452（41.2%）**，但**不是「Foundation 全部覆盖」**——见下方 Traceability 节，Foundation 有 **23 个缺口**。依据 `requirements-traceability.md` 矩阵逐行复算（2026-12-29）
- **TD-ARCHITECTURE**: 2026-12-29 — **CONCERNS (accepted)**，四项已全部修入 v1.1
- **LP-FEASIBILITY**: 2026-12-29 — **CONCERNS (accepted)**，十二项已全部修入 v1.1

> **这份文档读什么。** 它把 23 份 GDD 翻译成一张可施工的图：系统落在哪一层、每个模块独占什么、数据怎么流、接口长什么样、哪些决定已有一条 ADR 兜底、哪些还没有。
>
> **它不读什么。** GDD 里的平衡数值、公式推导、玩家幻想不在本文重复——那些在 `design/gdd/`。本文只在**跨模块契约**需要它们时引用，并给出文件与行号。

---

## Engine Knowledge Gap Summary

**LLM 训练数据截止约 2025-05**，那时的最新版本是 Vite 6.3、TypeScript 5.8、Vitest 3.1、Playwright 1.52、Phaser 3.88。本项目钉的每一个版本都比它新，其中四个是**带破坏性变更的新大版本**。

本文所有涉及这四个域的结论都带标记：

- **〔S〕** — 已在 `docs/engine-reference/web/` 或本仓库实跑中确认
- **〔J〕** — 判断，未验证
- **NOT SOURCEABLE** — 项目内无来源可查，不得用训练数据补

| 风险 | 域 | 关键变更 | 对本文的影响 |
|---|---|---|---|
| **HIGH** | Vite 8 | Rolldown + Oxc 取代 Rollup + esbuild；`rollupOptions`→`rolldownOptions`、`esbuild`→`oxc`、`manualChunks` 对象形式删除 | 只影响 `vite.config.ts` 与构建脚本。**已核对**：现有 config 无一处使用旧形式 〔S〕 |
| **HIGH** | TypeScript 7.0 | 原生编译器；**无 `tsserver`、无 JavaScript API**；`moduleResolution: node`、`baseUrl`、`outFile` 等从警告变硬错误 | `vue-tsc` 不可用 → `.vue` 内部的类型错误对 CI 不可见（见 `Module Ownership` 的「`.vue` 类型检查缺口」注） |
| **HIGH** | Phaser 4 | 新渲染器；filters 取代 FX 与 pipelines；Canvas 渲染器废弃；`DynamicTexture` 的若干静默陷阱 | 只影响 23/24 与 `main.ts`。**这两个系统均未设计**，见 `Open Questions` 的 OQ-4 |
| **HIGH** | Vitest 5 | `clearMocks` 默认 true；未 await 的 `resolves`/`rejects` 判失败；`vi.mock` 只能在顶层 | 影响 `tests/unit/` 写法，不影响架构 |
| **MEDIUM** | Vue 3.5.46 | 发布于训练期内，但本仓库实测到两处真实故障（插件未注册、`tsc` 不认 `.vue`）——**两处均已修** | 25 与 `snapshot` 发布路径 |
| **LOW** | Playwright 1.53–1.64 | 以追加为主 | 无 |

### NOT SOURCEABLE 清单 — 这些空缺不得用训练数据填补

| 项 | 为什么无法确定 | 影响的决定 |
|---|---|---|
| **按域的引擎模块约束** | `docs/engine-reference/web/modules/` **不存在** | 全部。本文的「引擎触达」只来自五个顶层页面，没有 Phaser/Vue 的分域页 |
| **画布 ↔ DOM 焦点归属** | 无参考页；`design/ux/interaction-patterns.md:726` 已标 NOT SOURCEABLE | **ADR-0001** 的 HIGH Knowledge Risk 未被它自己的裁决覆盖 → 见 OQ-1 |
| **Phaser 4 同种子两次运行是否逐位一致** | 引擎参考自认未验证 | 若不可复现，渲染层不得成为任何判定的输入（本文已按此设计：渲染只读） |
| **离线模拟真机耗时** | 概念 §389 自认未测；只测过桌面 V8 上的玩具 tick | OQ-2 |
| **WebGPU 在无头 Chrome 的行为** | 引擎参考自认未验证 | 本项目不用 WebGPU，无影响 |
| **`PAIR_MIN_COLUMN_PX = 372`** | 25 的 OQ7：未测量，假设四个字段在 14 px 下装得下 | 25 的联合不变式；不影响架构层 |

---

## System Layer Map

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ PLATFORM        浏览器 · Phaser 4.2.1 · Vue 3.5.46 · Vite 8.3.4 · TS 7.0.2   │
│                 无本项目系统 —— 只有被调用的 API 面                          │
├──────────────────────────────────────────────────────────────────────────────┤
│ PRESENTATION    23 lantern-rendering · 24 isometric-scene · 25 vue-panels     │
│                 30 audio-state-cues（Vertical Slice）                         │
│                 接缝：src/main.ts（启动 + Phaser 循环）· src/hook.ts（检查面）│
├──────────────────────────────────────────────────────────────────────────────┤
│ FEATURE         17 failure-diagnosis · 18 offline-simulation · 19 bag-cap     │
│                 20 save-persistence · 21 return-summary-panel                 │
│                 接缝：22 debug-time-skip（?debug=1 入口，不建模块）            │
├──────────────────────────────────────────────────────────────────────────────┤
│ CORE            6 combat-resolution · 7 xp-and-levels · 8 equipment-and-      │
│                 statblock · 9 loot-and-auto-pickup · 10 auto-explore-and-     │
│                 encounters · 11 chest-system · 12 attribute-points-and-       │
│                 respec · 13 essence-and-dismantle · 14 companion-and-         │
│                 stances · 15 boss-build-check · 16 run-progression-stall-     │
│                 and-band-gate                                                 │
├──────────────────────────────────────────────────────────────────────────────┤
│ FOUNDATION      1 state-envelope-and-migrations · 2 counter-rng ·             │
│                 3 item-and-affix-model · 4 floor-and-boss-definitions ·       │
│                 5 attributes-and-derived-stats                                │
│                 接缝：src/game/snapshot.ts（N-8）· src/game/loop.ts（§3.2）  │
│                 · DOM-free 强制依赖测试                                       │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 为什么这样分，而不是照抄 `systems-index.md`

`systems-index.md` 内部**有两套层名，而且互不相同**：

- **§Recommended Design Order 的 `Layer` 列**（`:174-205`）—— 这一列**本来就是设计顺序**，且它已经与本文一致：`22 → Feature`（`:195`）、`23/24 → Presentation`（`:197-198`）。
- **§Dependency Map 的拓扑节**（`:117-164`）—— 这些节名（`Foundation/Core/Feature/Presentation`）被当作**拓扑层**读，而 `22 debug-time-skip` 在 `:151` 归 **Presentation**，与 `:195` 的 `Feature` 直接矛盾。

本文按**代码层**分。与 index 的差异只有一处，且那一处是 index **自相矛盾**：

| 系统 | index `Layer` 列 | index 拓扑节 | 本文 | 理由 |
|---|---|---|---|---|
| **22 debug-time-skip** | **Feature**（`:195`，已与本文一致） | Presentation（`:151`，与本节自身矛盾） | **Feature（接缝）** | 22 的前提是「必须存在于一个没有 Vue、没有 Phaser 的阶段」。归 Presentation 会让它反向依赖渲染，而它 Stage A 就要跑。**用户裁定 2026-12-29**：它是接缝，不是模块——只调 20 与 18 |
| **23/24 lantern / isometric** | **Presentation**（`:197-198`，已与本文一致） | Presentation（一致） | **Presentation** | 唯一直接持有引擎对象的层。无差异 |
| 其余 20 个 | — | — | 按 index | 无冲突 |

> **`Category` 列是第三套词表，不要与层名混读。** index 的 `Category` 用 `Core/Gameplay/Progression/Economy/Persistence/UI/Meta`（`:80-91`），其中 `23/24` 被叫作 **`Core`** —— 那是**玩法权重**（它们承载 Pillar 2），不是代码层。三层名字（`Layer` 列 / 拓扑节 / `Category` 列）在 index 里各说各的，这是 index 的既有状态，本文不重复它。

**因此同步义务只有一处**：把 `:151` 的 `22` 从拓扑 Presentation 节移到 Feature 节（或就地改标注）。**23/24 不需要改** —— 它们在 index 的两处都已经在 Presentation。

> **同步义务。** `systems-index.md` 第 67–69 行的这两处层名为「22 → Feature、23/24 → Presentation」，本文写入后需一次独立的小改动同步回去，否则 `/create-epics` 会读到两套值。**本文不改任何 GDD**——那是一次单独征询的改动。

### 引擎触达（Phase 1 的引擎意识检查）

| 层 | 系统 | 引擎面 | 风险 | 已验证？ |
|---|---|---|---|---|
| Presentation | 25 | `@vitejs/plugin-vue` 6.0.11、Vue 3.5.46 响应式、DOM 焦点 | **MEDIUM** | 插件与 shim **已实测可用**〔S〕（`vue.md`）。单文件构建含 SFC 通过，63.8 kB。**焦点 NOT SOURCEABLE** |
| Presentation | 23 | Phaser 4 `DynamicTexture`、`BlendModes.ADD/ERASE`、`erase()`、`render()`、`RESTORE_WEBGL` | **HIGH** | ⚠ 仅来自概念文档对 shipped source 的引用。**`modules/` 不存在**，无 Phaser 分域页。两个静默失败（`addDynamicTexture` 返回 `null`、context 恢复后空白）须 2–3 天 spike 〔J〕 |
| Presentation | 24 | Phaser 4 Scene、`Scale.FIT`、camera、`pixelArt` | **HIGH** | ⚠ 同上，NOT SOURCEABLE |
| Presentation | `main.ts` | Vite 8 构建、TS 7 类型剥离、DOM 事件 | **HIGH**（构建）/ LOW（运行） | Vite/TS 部分 〔S〕：config 无旧 API；`tsc --noEmit` 已是构建门 |
| Foundation / Core | **1–22 全部** | **无** | **LOW** | ✅ 纯 TypeScript。概念 §361 的决定 1 与 index C-4 的「DOM-free 规则 = ADR + 强制依赖测试」 |

**这张表最重要的一行是最后一行。** 按上表的 19 个纯规则模块：零引擎调用。HIGH RISK 的三个引擎域（Vite 构建、Phaser 渲染、TS 编译器）落在 **2 个未设计系统（23/24）+ 25 + 3 个接缝**上，其余 19 个模块的风险只是 TypeScript 语法层面，不是 API 层面。

---

## Module Ownership

**目录按 GDD 系统编号切，一条系统一个模块。** 理由：GDD 之间的接口已经用系统编号写死（`isStalled(progression)`、`compose(equipped, points, deriveAffixes)`），按编号切让「哪份 GDD 拥有这个文件」一眼可查。按技术职责切（`combat/`、`economy/`）会立刻遇到「系统 6 既属战斗又属玩法」的分歧。

### Foundation 层

| 模块 | 拥有（唯一写者） | 暴露 | 消费 | 引擎 API |
|---|---|---|---|---|
| **`src/game/contracts/`（新增，无系统归它）** | **只放共享类型，零行为**：`Stance`、`StanceModifiers`、`Attribute`、`PointAlloc`、`BaseStats`、`GameState`、`FloorInput`、`CombatInput` | 全部为 `export type` / `export interface` | **无**——连 `rng` 都不导入 | 无 |
| `src/game/save/` **已存在** | `schemaVersion`、`sliceVersions`、`SaveFile`、片注册表、往返守卫。**`ENVELOPE_MIGRATIONS` 不是本模块的一个常量**——它是 `createCodec` 的 `CodecDeps` 参数（`src/game/save/codec.ts:29-40`）；真正要新建的常量住在**调用方**（`main.ts` 的启动路径），由系统 1 的类型约束形状 | `load`、`encode`、**`createCodec`**、`createRegistry`（→ `RegistryResult`）、`roundtrip` | **无**（不读任何片内部字段） | 无 |
| `src/game/rng/` | `rng.cursor`、`RNG_DOMAIN` | `hash32`、`allocEvent`、`nextUint32`、`makeRng`（由脚手架 `rules.ts` 迁入，见下） | 无 | 无 |
| `src/game/item/` | `Item` 形状、`BASE_TABLE`、`RARITY_RANK`、`RARITY_WEIGHTS` 的行语义 | `makeItem`、`deriveAffixes`、`slot`、`BASE_TABLE` | `rng.makeRng`、`rng.hash32` | 无 |
| `src/game/floors/` | 15 行 `FloorDefinition`、`BossDef`、`levelCap`、`incomingPEN`/`stun`、`hazard` **声明** | `FLOORS`、`FLOOR_COUNT`、加载期校验 | 无 | 无 |
| `src/game/stats/` | 五属性、`BASE_SUM = 50`、`POINT_VALUE = 1`、F1–F5 | `derive(points)` | **无** | 无 |

> **`src/game/rules.ts` 是现存脚手架，归本文管。** 它是 59 行的移动方块（`State`、`STEP`、`makeRng`、`update`），被 `src/main.ts:7` 与 `tests/unit/rules.test.ts:4` 导入。**它不在上表的任何一行里，因为它是临时代码，不是系统。** 处置：`makeRng` 迁入 `rng/`（本文 :118 已声明保留它）；`State`/`STEP`/`update`/`FIELD` 在系统 2 与 10 落地时删除，`main.ts` 与 `rules.test.ts` 同批改。**不写这一句，删除就是没人写的故事。**

> **`.vue` 类型检查缺口 —— 本文只缩小它，没有关闭它。** `src/shims-vue.d.ts:11-16` 把每个 SFC 声明为 `DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>`：**只有模块形状**。把 `21.present` 放进 `.ts` 能检查**生产者**，但检查不了「面板的 `defineProps<{ view: SummaryView }>()` 是否与它匹配」——`Record<string, unknown>` 把两端都擦掉了，而这恰好是 21→25 那一条本文在意的跨层契约。**诚实的写法是：这条约定收窄了缺口，没有闭合它。** 补法：每个面板导出一个纯 TS 的 `PanelProps`，在 dev 构建里运行时断言；视觉那一半交给强制的逐面板截图 AC；`vue-tsc` on TS 6 的双装保留为具名 Open Question，不当成已闭合。

> **为什么要有 `contracts/`：它解掉 Core 里的两个环。** 按 GDD 的双向依赖，`6 ↔ 14`（6 读姿态乘子，14 依赖 6 与 10）与 `8 ↔ 12`（8 读 `points`，12 依赖 5/7/8）是两个**真实的模块级环**。ESM 能容忍环，但**模块加载期的 TDZ 会炸**，而系统 4 明确是加载期校验器（本文 :382）——一个 TDZ 抛在模块加载时，`main.ts` 的 try/catch 接不到（`src/game/save/registry.ts:4-7` 已记录过这个已修的 bug）。
>
> 解法：**类型进 `contracts/`，值留在拥有者。** 6 需要的是 `StanceModifiers` 的**形状**——那是一个类型，`import type` 在编译后被擦除，不产生运行时边。6 需要的是乘子的**值**——那由调用方（10 的 `toFloorInput`）折好传入，6 不导入 `companion/`。同理，8 需要 `PointAlloc` 的形状（类型）与具体数字（参数）。**强制依赖测试应加一条 DFS 环检测**，否则这两个环会在第一次重构时回来。

> **系统 5 的零依赖是验收测试，不是风格。** index 明写：「5 必须能在不了解任何 Boss 机制的情况下被设计和平」。若 `stats/` 出现对 `floors/` 的导入（哪怕只是类型），Foundation 就在承载 Feature 的设计——ADR-0004 的强制依赖测试应覆盖这条。

> **系统 4 是全项目唯一带「模块加载期断言」的模块。** GDD 要求 `stunMs_base < periodMs`、三 band 的 `enemyArmor` 分布、15 行的 band 覆盖在**加载时**校验（抛异常，不进游戏）。这是有意的：墙的数据若错，墙的判定无意义，而墙的判定是 Pillar 5 的全部。

### Core 层

| 模块 | 拥有 | 暴露 | 消费 |
|---|---|---|---|
| 6 `combat/` | `resolveFloorCombat`、闭式时间线、护甲/腐蚀/减控 | `resolveFloorCombat`、`CombatOutcome` | `stats` 折好的五属性、`floors` 的 `EnemyRow`、`companion` 的乘子 |
| 7 `xp/` | **`levels` 片全部三个字段**（`level`/`xp`/`unspentPoints`）—— 单一写者 | `grantXP`（五参）、`spendPoint`、`isCapped` | 6 |
| 8 `equip/` | **唯一折点**、`equip` 片全字段（含 `submittedBuild`） | `compose`、`readFinal` | 3、5、12（`points` 值）、14（`Stance` 类型，仅 `import type`） |
| 9 `loot/` | `LOOT_BY_BAND`、掉落生命周期、`passesFilter`、`filteredOut` 计数 | `dropOne`、`onCombatResult`、`passesFilter` | 2、3、4、16（`isStalled` 的布尔） |
| 10 `explore/` | `rooms` 语义、遭遇时序、危害**实现**、`advanceOneSecond`、**`toFloorInput`** | `advanceOneSecond`、`stepFloor`、`toFloorInput` | 2、4、6、14（`StanceModifiers` 值） |
| 11 `chest/` | `chests.queue` / `chests.pending`、`CHEST_CAP`、`BOSS_CHEST_RARITY` | `scheduledChests`、`accumulateChests`、`openChest`、`consumeChests` | 2、3、9、16（布尔） |
| 12 `points/` | **只拥有 `equip.points`**、守恒律的校验 | `allocate`、`respec` | 5、7（`spendPoint`）、8 |
| 13 `essence/` | `essence.value` / `essence.accumulator` | `applyOverflow`、`dismantle`、购买 | 3、9 |
| 14 `companion/` | `Stance` 三值、`StanceModifiers`、`COMPANION_DAMAGE = 10` | 枚举 + 乘子表 | 6、10（**类型与值都经 `contracts/`，见下**） |
| 15 `boss/` | `resolveBoss(build, bossDef)` **两参、无 rng**、`checks[]` | `BossOutcome` | 6 的时间线、8、14、4 |
| 16 `progression/` | `progression` 片全五字段、`StopReason` | `isStalled`、`canWalk`、各写者 | 4、15、7（单向） |

### Feature 层

| 模块 | 拥有 | 暴露 | 消费 |
|---|---|---|---|
| 17 `diagnosis/` | `Diagnosis`、`Mechanism`、`Unit` | `diagnose` | 15 的 `checks[]`、6、8 |
| 18 `offline/` | `AbsenceOutcome`、`SimTuning`、42,000 s 循环上界 | `simulate` | **13 个上游**——只调用，不拥有任何字段 |
| 19 `bag/` | `bag` 片（`items`/`capacity`/`filterPresets`）、**无驱逐、无去重** | `admit` | 3、13、1、20 |
| 20 `persistence/` | `session` 片、`localStorage`、四条会话写者、`IDLE_GAIN_CAP_SEC` | `load`、`save`、`advanceSession`、`settleAbsence`、`setAutoOpenChests` | 1、2 |
| 21 `summary/` | `SummaryView`、`present`（**逻辑在 `.ts`，不在 `.vue`**） | `present` | 18、13、17、11、9、19 |
| 22（接缝） | — | `?debug=1` 入口 | 20、18 |

### Presentation 层与接缝

| 模块 | 拥有 | 引擎 API | 风险 |
|---|---|---|---|
| 25 `src/ui/` | `.vue` 面板、快照订阅 | Vue 3.5.46、`vite-plugin-singlefile` | MEDIUM |
| 23 `src/scene/lantern/` | 黑暗 `DynamicTexture`、ADD 光池、`RESTORE_WEBGL` 处理 | Phaser 4 | **HIGH** |
| 24 `src/scene/iso/` | 单一参数化场景 `setFloor(id)`、boss 策略 `step()` / `present()` | Phaser 4 | **HIGH** |
| `src/main.ts` | 启动组合、`uiCapture`、音频解锁 | Phaser 4、DOM | HIGH（构建） |
| `src/game/snapshot.ts` | 快照组装，**保持引用恒等**（N-8） | 无 | LOW |
| `src/game/loop.ts` | 在线 1 Hz 逻辑步，**只按 C-3 顺序调纯函数** | 无 | LOW |
| `src/hook.ts` **已存在** | Playwright 驱动面 | DOM | LOW |

## 依赖图（模块级，非系统级）

```
                        ┌──────────────┐
                        │  main.ts     │  启动 · uiCapture · 音频
                        └──────┬───────┘
             ┌─────────────────┼─────────────────┐
             ▼                 ▼                 ▼
        ┌─────────┐      ┌──────────┐      ┌──────────┐
        │ scene/  │      │   ui/    │      │  loop.ts │
        │ 23 · 24 │      │    25    │      │ (接缝)   │
        └────┬────┘      └────┬─────┘      └────┬─────┘
             │                │                  │
             │           ┌────┴─────┐            │
             │           │ snapshot │            │
             │           └────┬─────┘            │
             ▼                ▼                  ▼
        ═══════════════════════════════════════════════════
                   rule surface (DOM-free)
        ═══════════════════════════════════════════════════
             │                │                  │
             │      ┌─────────┴────────┐         │
             │      ▼                  ▼         ▼
             │  ┌────────┐        ┌────────┐  ┌────────┐
             │  │  21    │        │  17    │  │  18    │
             │  └───┬────┘        └───┬────┘  └───┬────┘
             │      │                 │           │
             │      ▼                 ▼           ▼
             │  ┌────────┐        ┌────────┐  ┌────────┐
             │  │  11    │        │  15    │  │  10    │
             │  │  13    │        └───┬────┘  └───┬────┘
             │  │  19    │            │           │
             │  └───┬────┘            │           │
             │      │                 │           │
             ▼      ▼                 ▼           ▼
        ┌──────────────────────────────────────────────┐
        │  8 · 9 · 12 · 14 · 16     (Core)             │
        │                                              │
        │  环（只经 import type，运行时无无向边）：     │
        │     6 ⇢ 14   6 读 StanceModifiers 的形状      │
        │     8 ⇢ 12   8 读 PointAlloc 的形状           │
        │  值的方向（单向，运行时）：                   │
        │     10 → 14  (乘子)   ·  12 → 7 (spendPoint)  │
        │     8  → 6   (折好的 Block，由 10 传入)       │
        └───────────────────┬──────────────────────────┘
                            ▼
        ┌──────────────────────────────────────────────┐
        │  1 · 2 · 3 · 4 · 5   ·  contracts/ (类型)     │
        └──────────────────────────────────────────────┘
```

**图中没有箭头的地方就是没有依赖。** 系统 5 没有指向 3 或 4 的箭头（验收测试）；20 没有指向 18 的箭头（index 的 C-3 明令「20 ← 1, 2 —— not ← 18」）。

**`⇢` 与 `→` 的区别是本节的重点。** `⇢` 是一个 `import type`，编译后消失，**不构成运行时依赖，不引入加载顺序**。`→` 是运行时调用。两个 Core 环（6↔14、8↔12）**只存在于 `⇢` 这一档**；一旦有人把 `⇢` 改成 `→`（比如让 6 直接 `import { COMPANION_DAMAGE } from './companion'`），环就变成运行时的、加载期校验可能 TDZ。**强制依赖测试必须区分这两档。**

---

## Data Flow

### 3.1 启动路径 — `src/main.ts` 的契约

由系统的 R4/R5 与 index C-3 定义，实现在 `main.ts`。**20 不拥有 `bootstrap()`**——那会让 20 依赖 18，而 index 禁止。

```
DOMContentLoaded
  │
  ├─ 20.load()  ── localStorage → 1.load(bytes)
  │     ├─ loaded | fresh          → 正常继续
  │     └─ salvaged | ok:false     → **先导出 raw，再提示**
  │                                   （不得静默覆盖；Safari ITP ~7 天，导出是唯一保险）
  │
  ├─ 20.advanceSession(session, now)          now = floor(Date.now() / 1000)
  │     ├─ absent = max(0, now − lastSeenAt)       ← 时钟回拨钳 0
  │     ├─ lastSeenAt = max(lastSeenAt, now)       ← 高水位，不是「最近一次」
  │     ├─ absent > ABSENCE_THRESHOLD_SEC(60) → currentSessionId += 1
  │     └─ elapsedFor18 = min(absent, IDLE_GAIN_CAP_SEC = 21600)
  │
  ├─ if !session.absenceSettled AND elapsedFor18 > 0:
  │     ├─ 先绘制「正在计算」屏（首帧先落地，见 OQ-2）
  │     ├─ 下一帧：18.simulate(state, elapsedFor18, tuning)
  │     │            → { state', outcome, diagnoses }        diagnoses 长度 0–1
  │     └─ 21.present(outcome, chests.queue) → SummaryView → 25 屏 1
  │         屏 2 结束 → 20.settleAbsence()      ← 置位必须落盘，否则下次重复开箱
  │
  ├─ 22 的调试入口（?debug=1）旁路此路径：
  │     20.advanceSession(lastSeenAt + n) → 18.simulate —— 同一个 simulate，不另写一份
  │
  └─ 24.setFloor(progression.floor) → Phaser 场景启动 → 25 订阅快照
```

**同步调用，全部主线程。** 唯一的阻塞点在第 4 步；见 OQ-2。

> **这条启动路径改写了 20 的 R13，不是它的复述。** 20 的 R13 规定 boot **同步**：`load → absent → simulate → present → world`。而 18 的 X12（`offline-simulation.md:863-867`）明确记下这会造成契约冲突：「同步路径上没有任何一帧可以渲染加载态」，并写明「**需回填：20 决定『先 present 再异步补 world』或『接受一次更长的白屏』**」。本文选的是**前者**（先画「正在计算」，下一帧再 `simulate`）。**这不是本文能单方面定的**——它是对 20 的一条契约修正，须在 20 的 GDD 里落一条，并加一条首跑断言：确认首帧真的在世界启动前绘制了。

### 3.2 在线帧路径 — 接缝 `src/game/loop.ts`

```
rAF（Phaser 4 驱动，60 Hz 渲染）
  │
  ├─ dt = min(delta, 0.25)                  ← 概念 §397：这个 clamp 是对的，必须留
  ├─ acc += dt
  │    while (acc >= 1): acc -= 1;  loop.stepSecond(state, input, tuning)
  │
  └─ 绘制（60 Hz）—— 只读 state，不写
```

`loop.stepSecond` 是**接缝**，不含一条游戏规则，只按 C-3 的顺序封装调用：

> **测试 harness 的语义变了 60 倍，这是必须写下的代价。** 现存 `src/main.ts` 的 `?manual=1` 与 `window.game.step(n)` 以 `STEP = 1/60` 计步（`src/game/rules.ts:23`）；`tests/integration/boot.spec.ts:39-40` 与 `ui-capture.spec.ts:20-24` 都用 `step(60)` 表达「约一秒」。**逻辑步改成 1 Hz 之后，`step(n)` 必须表示 `n` 个逻辑秒，`?manual=1` 关闭累加器。** 于是三套集成测试的每一个步数含义变 60:1，必须同批改；**不改，它们会被「把数字调到跑通为止」修好，而那时它们测的已经不是同一件事**。`hook.ts` 的 `step` 契约也要改，它是 Playwright 唯一的操作面。

```
stepSecond(state, input, tuning):
  // 本函数是 C-3 链在**在线循环上的唯一实现**。§3.5 的规范链与它冲突时，本节为准。

  1.  stale = 16.isStalled(progression)
  2.  due   = 11.scheduledChests(t) − alreadyHeld ;  due = stale ? 0 : due
      { chests, cursor } = 11.accumulateChests(chests, cursor, due, lootBand)
         // 返回的是片与 cursor 两件；cursor 是 uint32，不是片 —— 不可赋给同一变量
  3.  { floorInput', events, elapsedSec } = 10.advanceOneSecond(floorInput)
         // 内部含 6.resolveFloorCombat；Boss 层内也含 15.resolveBoss
         // 遭遇结束时 elapsedSec = ceil(tMs/1000)，可能 >> 1（一场可代表 27+ 游戏秒）
  4.  acc += (elapsedSec − 1)        // ← 关键：把遭遇耗掉的游戏秒还回逻辑时钟
         // 不写这一行，一次遭遇就只代表一个墙钟秒，而离线侧按 elapsedSec 推进
         // → 「看 8 小时」与「离线 8 小时」立刻分叉
  5.  每场遭遇结束:
        9.onCombatResult(seed, outcome, floor, lootBand, cursor, filter, stale)
          → 19.admit → (溢出) 13.applyOverflow
          → (win | retreat) 7.grantXP → (升级即 7 自己加 unspentPoints，12 不参与)
  6.  Boss 判败: 17.diagnose → 16.recordFailure
  7.  返回 state'
```

**`8.compose` 不在这里，这是有意的。** 它是**状态变化时**运行的折点（提交配装、加点、换装、洗点之后），结果缓存在 `equip.submittedBuild.block`；`stepSecond` 读缓存，不重算。这就是 §3.5 的规范链里 8 排在 10 之前、却不出现在逐秒循环里的原因——**链描述的是「一次决策的完整顺序」，循环描述的是「一秒内发生什么」**。原稿在 :606 又列了一次含 8 的字面链，与本节冲突，**已删，改为指向本节**。

> **为什么必须有 `loop.ts`。** 没有它，`main.ts` 会长出一份 C-3 链，而 18 有另一份——**两个顺序就是两条随机流，就是两份存档**（index C-3，counter-rng R2）。`loop.ts` 与 `snapshot.ts` 同类：不拥有字段，只按顺序调。它**不是第 23 个系统**，不注册片，不进本文的模块计数。

### 3.2a 隐藏标签页 — 哪一段时间是「丢掉的」，哪一段是「模拟的」

`dt = min(delta, 0.25)` 是对的（概念 §397），但它**丢弃**了超出部分，而 §3.2 没说超出的那段去哪了。一个后台被节流到 1 Hz 的 rAF，会让模拟以墙钟的四分之一速前进；离开 30 秒回来，玩家少了 22 秒。这不是「离线」，因为 30 < `ABSENCE_THRESHOLD_SEC = 60`，不会走 `20.advanceSession`。

**规则（补 §3.2 的缺口）：**

```
visibilitychange → hidden:
    session.lastSeenAt = max(lastSeenAt, now)   ← 20 的写者；高水位

visibilitychange → visible:
    gap = now − lastSeenAt
    if gap > ABSENCE_THRESHOLD_SEC(60):
        elapsedFor18 = min(gap, IDLE_GAIN_CAP_SEC)
        → 18.simulate(...)                      ← 与启动路径同一条，不另写
    else:
        // 短缺口：不跑 simulate，但**也不丢弃**。把它并进 acc，由 §3.2 的循环消费
        acc += gap
    acc = min(acc, 4)                           ← 上界，防一次唤醒喂进巨大 acc
                                                  而这里恰恰是「必须跑 simulate」的分界
```

**为什么短缺口并进 `acc` 而不是再调一次 `simulate`：** `simulate` 是「一次缺席的完整结算」（会写 `progression`、发 `AbsenceOutcome`、给玩家看晨报）。30 秒的切标签页不该弹晨报。**边界就是 60 秒这一个数**——它与 20 的会话边界是同一个数，这是 20 的设计（「一个数，两个用途，且必须同一个数」）在这里的直接后果。

**`acc = min(acc, 4)` 的上界是有意的。** 没有它，一次系统休眠唤醒（`gap` 可能几小时但被拦截在 60 秒分支之外）会把整个缺口灌进 `acc`，然后 `while (acc >= 1)` 在一帧里跑几千次——这正是 `dt` clamp 在防的同一件事，只是在另一条路径上。

### 3.3 存档路径

```
玩家决策点（20 的 R3 表）
  ├─ 提交配装（8）· 加点/洗点（12）· 姿态切换（14）· 拆解/升档（13）
  ├─ 面板关闭（21 屏 2 结束 → absenceSettled 必须落盘）
  ├─ 开箱序列结束（bag 与 essence 变了）
  └─ visibilitychange → hidden（最后一次机会，不含 tick）
        │
        └─ 1.encode(slices, meta) → EncodeResult → 20.setItem(key, bytes)
              └─ QuotaExceededError → catch → 导出 raw → 提示（不得吞掉）

**禁止**：战斗 tick、房间推进、任何 1 Hz 循环内
**去重**：一次「拆解 5 件」是一次决策一次写；由调用方合并，20 不内置节流
```

### 3.4 快照发布路径（ADR-0001 + 25 的 R1/R1b）

```
1 Hz 逻辑步结束后（不是每帧）
  └─ snapshot(state, prev)        未变的片透传**同一个对象引用**
        └─ shallowRef.value = next    只在 === 变化时触发重渲染
              └─ 25 的面板读、格式化，绝不回写
```

> **引用恒等是契约，不是优化。** 一个「重建但深相等」的片会让每个面板在每次发布时全部重渲染，而**不会有任何测试失败**——这是 25 的 R1，也是这条架构最容易静默退化的地方。

### 3.5 逻辑 tick 率 = 1 Hz — **已定**

**这是一个决定，不是留空。**

- **理由一（所有规则已经是整数秒的）**：6 是闭式结算（刀数由整数除法得出，与 tick 率无关，`combat-resolution.md:24`）；11 的边界是 2160 整秒；10 的 `advanceOneSecond` 以整秒为单位；18 的 `elapsedSeconds` 是整数。**没有任何一条规则在 1 秒以内做决策。**
- **理由二（在线与离线是同一个频率）**：系统 2 的 E2 要求 `tickHz` 不符时**拒绝重放**、不得「尽力重放」。取 1 之后，在线循环与 18 的段驱动**用同一个频率**，所以 E2 的拒绝分支在 MVP 里永远不会触发。

  > **但 E2 只比对存下来的一个整数，它不保证两条历史相同。** 真正让「在线 8 小时 = 离线 8 小时」成立的是**共用的 `advanceOneSecond` 原语**与 **§3.2 的 `elapsedSec` 回填**（以及 18 的 R2a cursor 时序）。`tickHz = 1` 是这条相等的**必要条件**，不是充分条件——本节的下一行就是那个充分的半边。原稿把 E2 说成「证明两条路径物理上就是同一条」，**说过头了**。
- **理由三（60 Hz 是渲染频率，不是规则频率）**：把两者混为一谈正是 E2 要防的「另一段历史」。

**落地**：`meta.tickHz = 1`，由 20 写入（20 拥有 `session` 片，但 `tickHz` 在信封 `meta` 里，系统 1 拥有 schema、20 写值）。

> **落地前必须改的一样东西，已改（2026-12-29）。** 系统 1 的校验器原本只接受 `tickHz ∈ {30,60}`（`state-envelope-and-migrations.md:83,151,229` 与 `src/game/save/codec.ts:82,369,413` 三处），所以按本裁定写出的档**会被自己的 `invalid-meta` 拒绝**——玩家存不进去，且失败发生在存档时刻，正是最糟的时机。
>
> 现已改为 **`{1,30,60}`**，并加两条回归测试（`tests/unit/state-envelope/codec.test.ts`：接受 `1` 且能读回；拒绝 `0/2/59/61/-1`）。**新测试先被观察为失败**，再随修复转绿（68 passed）。
>
> **这条不是「改个数字」的记录，是一条约束**：`tickHz` 的**取值范围由系统 1 的校验器拥有**，本文的裁定只是它应当包含的一个值。任何人将来收紧这个集合，必须同时改本文与 `counter-rng` 的 E2，否则会造出「架构说 1、校验器说别的」的第二次死锁。系统 2 的 OQ5 原文也确认这一点：「本文档只要求存档记录它并在重放时比对，**没有规定数值**」——是校验器过早钉死了它。

**回退条件**：若真机实测离线预算无压力，且某条未来规则需要亚秒决策（Alpha 的 26/27/28 可能），则本决定需要一条新 ADR，**并同时改 18 与 loop 的 tick**——不得只改一处。

### 3.6 错误与失败路径

| 失败 | 位置 | 处理 | 谁 |
|---|---|---|---|
| 存档损坏 / 迁移失败 | `1.load` | `ok:false`，**不写任何东西**；20 先导出 `raw` 再提示 | 1 → 20 |
| `essential:false` 片迁移失败 | `1.load` | 回落 `make()`，`salvaged` | 1 |
| `stored > current`（未来版本） | `1.load` | 走失败路径，**必须与「损坏」可区分**，好让 20 说「请更新」 | 1 → 20 |
| 配额满 | `localStorage.setItem` | 同步抛 → catch → 导出路径 | 20 |
| `BuildError`（配装非法） | 18 循环**之前** | 18 校验并抛；`main.ts` 启动路径捕获。**不引入第七个 `stopReason`**（那会与 21 的 AC19/E2 冲突） | 18 → main |
| 诊断 bit-exact 重推导不等 | 17 的 R10 | 抛 `DiagnosisMismatch`，不返回部分对象 | 17 |
| RNG 输入非 `uint32` | 2 的任何函数 | 抛 `RangeError('rng-input-not-uint32')` | 2 |
| `tickHz` 不符 | 重放入口 | 抛 `RangeError('tick-hz-mismatch')`，回报 `{stored, current}` | 2 |

### 3.7 跨线程边界

**MVP 无跨线程数据流。** 离线模拟在主线程（OQ-2），渲染与规则在同一线程，无 Worker、无 `SharedArrayBuffer`、无 `crossOriginIsolated`。

**若 OQ-2 转为 Worker**，跨界的只有一处：`simulate(state, elapsed, tuning)` 的入参与返回值。它天然满足 `structuredClone`（系统 1 的往返守卫已经断言了这一点），所以届时只改调用方，不改 18。

---

## API Boundaries

只写**跨模块**契约。模块内部函数不列。

### Foundation

```ts
// ─── 1 state-envelope-and-migrations ─────────────────────────────────────
// src/game/save/ 已实现；以下与现有导出一致
load(bytes: string | null): DecodeResult
encode(slices: SliceMap, meta: EnvelopeMeta): EncodeResult
createRegistry(rows: SliceDef[]): RegistryResult    // 返回具名失败，模块加载时不抛

type DecodeResult =
  | { ok: true; kind: 'loaded' | 'fresh' | 'salvaged'; slices: SliceMap
      recovered?: string[]; lost?: string[]; raw: string }
  | { ok: false; reason: FailureReason; raw: string }   // 八值闭集

// 不变量：任何 ok:false 下**不写任何东西**（内存 SliceMap 与已存字节都不动）
// 不变量：decode 走固定六阶段；信封迁移链在注册表检查**之前**
// 不变量：CURRENT 单调不降（部署约束；回滚版会锁死所有线上存档）

// ─── 2 counter-rng ───────────────────────────────────────────────────────
hash32(seed: uint32, domain: RNG_DOMAIN, subject: uint32, index: uint32): uint32
allocEvent(cursor: uint32): { eventId: uint32; nextCursor: uint32 }   // cursor 的唯一变异点
nextUint32(seed: uint32, domain: RNG_DOMAIN, subject: uint32, index: uint32): uint32
makeRng(seed: number): () => number          // 保留：词条推导要**流**，不要点（2 的 R5）

const RNG_DOMAIN = { GENERIC: 0, LOOT: 1, ENCOUNTER: 2, CHEST: 3 } as const
// 构建期闭集，自 0 连续；未注册域抛 unknown-rng-domain
// 每个输入必须过 isUint32，否则抛 RangeError('rng-input-not-uint32')

// ─── 3 item-and-affix-model ──────────────────────────────────────────────
type Item = { baseId: string; rarity: Rarity; ilvl: int; affixSeed: uint32 }
makeItem(baseId, rarity, ilvl, affixSeed): Item
deriveAffixes(item: Item, algoVersion: int): Affix[]
slot(baseId: string): Slot
const BASE_TABLE: Readonly<Record<lootBand, readonly BaseRow[]>>   // 9 的 F2 消费

// ─── 4 floor-and-boss-definitions ────────────────────────────────────────
const FLOORS: readonly FloorDefinition[]     // 恰 15 行
const FLOOR_COUNT = 15
// 加载期校验（模块加载时抛，不进游戏）：stunMs_base < periodMs ·
//   每 band 的 enemyArmor 分布 · 15 行的 band 覆盖

// ─── 5 attributes-and-derived-stats ──────────────────────────────────────
derive(points: PointAlloc): BaseStats        // 五属性 + 派生；不依赖 3 / 4
const BASE_SUM = 50
const POINT_VALUE = 1                        // C-1 裁定；三 band 合计 141 / 151 / 161
```

### ← 两个缺失的接口 —— 本节补上（LP-FEASIBILITY 关注点 3）

原稿反复用 `GameState` 与 `FloorInput` 却**从未定义它们**。不给定义，第一个程序员会发明一个，第二个会发明另一个，而两者对「`hazard` 是声明还是实现」的分歧会直接让离线与在线分叉。

```ts
// src/game/contracts/game-state.ts
// GameState **不是** SliceMap（那个是 Record<string, unknown>，运行时无类型）。
// 它是「注册表里的每一个片，用各自的类型具名」。两者同构，GameState 是它的类型面。
type GameState = {
  rng:         RngSlice;          // 2 ·  { cursor: uint32 }
  equip:       EquipSlice;        // 8 ·  { equipped, submittedBuild }
  bag:         BagSlice;          // 19
  essence:     EssenceSlice;      // 13
  progression: ProgressionSlice;  // 16
  levels:      LevelsSlice;       // 7（三个字段全部）
  chests:      ChestsSlice;       // 11
  session:     SessionSlice;      // 20
}
// 不变量：GameState 的键集 === SLICE_KEYS（系统 1 的构建期闭集）。
//   任何新增片必须两边同改，否则 GameState 与 SliceMap 漂移——这是 ADR-0003 的
//   往返守卫应当覆盖的一条。

// 信封的两个非片值（tickHz / seed / affixAlgoVersion）**不在 GameState 里**，
//   它们在 EnvelopeMeta；18 的 simulate 取的是 GameState + meta 的派生参数。
```

```ts
// src/game/explore/floor-input.ts —— **10 拥有这个构造器**
toFloorInput(state: GameState): FloorInput
// 折点顺序：5.derive(levels.points) → 8.compose(equipped, points, deriveAffixes)
//             → 8 缓存的 submittedBuild.block.flat（已含 base + gear + points）
//             → 加 14 的 StanceModifiers 值 → 加 4 的 hazard **声明**
// FloorInput = {
//   floor: int, cursor: uint32,
//   player: { POW, SPD, RES, VIT, HP, PEN_permille },   // 已折好，顶层
//   stance: StanceModifiers,                             // 14 的**值**，由本函数取
//   roomsDone: int,
//   hazard: 'none' | 'narrow' | 'corrosion',             // 4 的**声明**
// }
// 失效规则：**只在状态变化时重建**（提交配装 / 加点 / 洗点 / 换装 / 升级），
//   缓存在 equip.submittedBuild；stepSecond 读缓存，不重算。
// **hazard：FloorInput 携带的是 4 的声明；10 负责把它实现出来**（腐蚀的护甲减半
//   发生在 6 的输入里，不是 10 自己写一份战斗）。这一句不写，两个 hazard 实现会出现。
```

### Core

```ts
// ─── 6 combat-resolution ─────────────────────────────────────────────────
resolveFloorCombat(input: CombatInput): CombatOutcome
// **恰一个参数，无 rng、无 seed。** 与 resolveBoss 同构：不是"提供了但不用"，
//   而是**类型上不存在**（combat-resolution.md:72, :167；control-manifest 第 35 行
//   明确禁止 rng 参数出现在 boss 或 floor-combat 签名里 —— 原稿多给了一个 seed，已删）
// 闭式结算；整数毫秒；刀数由整数除法 → 与 tick 率无关（AC28）
// CombatInput 携带**顶层**五属性 + PEN_permille + stance: StanceModifiers
//   + companionDmg（已乘姿态）+ hazard          ← 由 10 的 toFloorInput 折好传入
// 不读 gear、不读 floors、不读时钟、不掷随机

// ─── 7 xp-and-levels ─────────────────────────────────────────────────────
// **7 拥有 levels 片全部三个字段，是它唯一的写者**（xp-and-levels.md:89 R1）
type LevelsSlice = { level: int; xp: int; unspentPoints: int }

grantXP(level, xp, unspentPoints, levelCap, gain)
  -> { level, xp, unspentPoints, gained, discarded }
// 五参 —— N-9 统一后的唯一形式（旧三参简写已删）。
// 完全展开的纯函数：重放只需五个数字，不需要整个 state
spendPoint(state, attr): state'      // 12 通过**这个**改 unspentPoints，不直接写片
isCapped(levels: LevelsSlice, levelCap: int): boolean
// 升级时 unspentPoints 由 grantXP **自己**加 —— 12 不参与（原稿写 7 调 12.grantPoint，已撤销）

// ─── 8 equipment-and-statblock ───────────────────────────────────────────
compose(equipped: Equipped, points: PointAlloc, deriveAffixes: Deps): StatBlock
// **全项目唯一折点**（C-2）。StatBlock.flat = 最终五属性 = base + gear + points
readFinal(block: StatBlock): StatBlock       // 15 用的恒等函数（原 assembleBuild 已删）
// 拥有 equip 片全字段：equipped · submittedBuild = { block(已折), points, stance }

submit(state: GameState): GameState
// **Pillar 5 的全部钩子，是 8 唯一会主动"结束一次判断"的函数。**
// 它把当前 equipped+points+stance 折成一份 new submittedBuild，写进 equip 片，
// 并**返回一个新的 GameState**（不原地改）。语义取自 equipment-and-statblock.md:38-40：
//   「算只是过程……『上次提交的』这个时间差才是本作独有的」——没有提交这一步，
//   「配装是答案」退化成「换了立刻知道结果」，那不是判断，是试错。
//
// 调用方：25 的 settings/配装面板的提交按钮（唯一的 UI 入口）。
// 不变量：
//   - 纯：不读时钟、不掷随机；同一 state 两次 submit 得到逐位相同的结果
//   - 提交**不重置** progression：`consecutiveBossLosses` 由 16 拥有，submit 不碰
//   - 提交**不推进时间**：时间差由玩家的缺席产生，不是 submit 内的 sleep
//   - 它**不校验**配装合法性——那是 compose 的 `BuildError`（见 §3.6）
//
// ⚠ **无限重试是已知的开口**（run-progression-stall-and-band-gate.md:868 OQ4）：
//   检验是确定性的（15 无随机）且 respec 免费，所以反复 submit 让玩家**穷举配装空间**
//   而不必判断。这不是本题能解的——它归 Pillar 4/5 的「判断」，答案形态是
//   「每个 Boss 实例的连续尝试上限」。**本接口不实现该上限，但它的存在让缺口可见。**

// ─── 9 loot-and-auto-pickup ──────────────────────────────────────────────
dropOne(seed: uint32, subject: uint32, lootBand: band, floor: int): Item
// subject 由调用方派生：战斗 = hash32(seed, LOOT, eventId, 0)；宝箱 = hash32(seed, CHEST, eventId, i)
onCombatResult(seed, outcome, floor, lootBand, cursor, filter, stalled: boolean)
  : { items, cursor, filteredOut: int }
// stalled 由调用方从 16.isStalled 求值后传入 —— **9 不收 progression 整片**（N-B）
passesFilter(item: Item, preset: FilterPreset): boolean

// ─── 10 auto-explore-and-encounters ──────────────────────────────────────
advanceOneSecond(input: FloorInput): AdvanceResult
// 逐秒原语，**系统 15 的唯一调用点**（N-5）；
// 内部含 6.resolveFloorCombat，Boss 层内也含 15.resolveBoss
stepFloor(input: FloorInput): FloorResult      // 便利包装，仅供离线整层
//
// FloorInput = { floor, cursor, player(已折的五属性 + PEN), stance, roomsDone, hazard }
// 不读时钟、不掷随机 —— 时钟归调用方（18 或 loop.ts）
// 18 与 loop 都**不得**「按整层调 stepFloor 再假装逐秒」

// ─── 11 chest-system ─────────────────────────────────────────────────────
scheduledChests(elapsedSec: int, alreadyHeld: int): int      // 纯计算应得，不分配 eventId
accumulateChests(chests, cursor, dueCount, lootBand): ChestsSlice   // 停滞时 dueCount = 0
openChest(...)                                               // F3；R4 的重复体已删（C-5）
consumeChests(chests, n): ChestsSlice
// **一箱一序号**（C-5）：累积时一次 allocEvent；开箱用 nextUint32(seed, CHEST, eventId, i)

// ─── 12 attribute-points-and-respec ──────────────────────────────────────
// **12 两个片都不直接写。** unspentPoints 经 7 的 spendPoint（attribute-points.md:104）；
//   points 住在 equip 片，归 8 组装进 submittedBuild
// 12 调 7 的 spendPoint 语义；unspentPoints 的减法发生在 7 的片内
respec(...): ...        // 退还全部点；免费（Pillar 4）
// 守恒律 `unspentPoints + Σpoints = level − 1` 的**校验**在这里，
//   但**执行点**是 8 的 compose（它同时看得到 levels.unspentPoints 与 equip.points）。
//   谁实现这条断言，见 OQ-6（未定）。

// ─── 13 essence-and-dismantle ────────────────────────────────────────────
applyOverflow(essence: EssenceSlice, n: int): EssenceSlice   // 0.005/件，整数累加器
dismantle(...)                                              // 本会话 1.0 / 跨会话 0.005
// 三条 0.005 通道都进同一累加器：进包溢出 · filteredOut · 跨回归手动拆解（C-4）

// ─── 14 companion-and-stances ────────────────────────────────────────────
type Stance = 'guard' | 'burst' | 'disrupt'     // 恰一个生效，永远是
type StanceModifiers = { damage; interval; heal; incomingPen }   // 四乘子
const COMPANION_DAMAGE = 10                     // 43% 的玩家输出（W-1）

// ─── 15 boss-build-check ─────────────────────────────────────────────────
resolveBoss(build: SubmittedBuild, bossDef: BossDef): BossOutcome
// **恰好两个参数，无 rng** —— C-1 由类型系统强制（ADR-0002 的强制依赖测试应覆盖）
// 无时钟、无写、无连败计数器（那是 16 的）
// checks[i] = { leg, passed, actual, threshold, unit }
//   unit ∈ 'damage' | 'ms' | 'milli‰/s'        ← 机器码（C-8），中文只在散文里
// 所有腿都算，**永不短路**（F5）

// ─── 16 run-progression-stall-and-band-gate ──────────────────────────────
isStalled(progression): boolean     // consecutiveBossLosses >= STALL_THRESHOLD(5)
canWalk(progression): boolean       // 四条件：floor ≤ FLOOR_COUNT · 未停滞 ·
                                    //   checksThisAbsence < MAX · NOT cleared
// **9 与 11 的停滞门只认 isStalled，绝不认 canWalk**（N-B / N-C）
// 唯一写者：floor · consecutiveBossLosses · checksThisAbsence · cleared · lastFailureAxes
type StopReason = 'none' | 'boss-lost' | 'check-budget' | 'floor-cap' | 'stalled'
// 'time-expired' 不在此枚举 —— 它由 18 合成（16 不读时钟）
```

### Feature

```ts
// ─── 17 failure-diagnosis ────────────────────────────────────────────────
diagnose(args): Diagnosis
// 纯；passed **只引用不重算**（R3；15 的 F5 明禁重算）
// 机制归因不是反事实：在**一条腿内**中和一个机制后重算该腿，绝不造替代 SubmittedBuild
// R10：bit-exact 重推导不等 → 抛 DiagnosisMismatch，不返回部分对象
type Unit = 'damage' | 'ms' | 'milli‰/s'
type Mechanism = /* 六值 */

// ─── 18 offline-simulation ───────────────────────────────────────────────
simulate(state: GameState, elapsedSeconds: int, tuning: SimTuning)
  : { state': GameState; outcome: AbsenceOutcome; diagnoses: Diagnosis[] }   // 0–1 条
// 纯：持有**一份本地可变草稿**，返回时落成一次新对象
//   —— 禁止逐 tick 克隆 GameState（那会把 7.6 ms 变成 ~10 s）
// 不读 Date.now；不写任何字段（只调用上游写者再透传）
// 上界（照 18 的原话改，原稿写错了一个量级）：
//   模拟**时钟**秒 ≤ 42,000（15 × 2800；TIMEOUT_SEC = 120 时 51,000）
//   `advanceOneSecond` 的**调用次数** ≤ 450（每层 30 次 × 15 层）——
//     这是真正约束耗时的量，不是 42,000
//   尾巴段 ≤ 30 个箱补排，**不逐秒空转**
//   `allocEvent` ≤ 450/整局 + 宝箱 ≤ 30/缺席 = 480
//   `7.6 ms` 是**未验证**的桌面估计（OQ-2）

// ─── 19 bag-cap ──────────────────────────────────────────────────────────
admit(bag: BagSlice, item: Item): { bag': BagSlice; admitted: int; overflowed: int }
// **无驱逐、无去重**。admitted 与 overflowed 恰有一个置位
// 拥有 bag 片的 v3 形状：{ items, capacity, filterPresets }

// ─── 20 save-persistence ─────────────────────────────────────────────────
advanceSession(session: SessionSlice, now: int): SessionSlice
settleAbsence(session: SessionSlice): SessionSlice
setAutoOpenChests(session: SessionSlice, on: boolean): SessionSlice
// IDLE_GAIN_CAP_SEC = 21600 由调用方施加，**不在 18 内**
// MAX_ABSENCE_SEC = 604800 仍存在，但只防时钟跳变，不定收益 —— 不要合并二者

// ─── 21 return-summary-panel ─────────────────────────────────────────────
present(outcome: AbsenceOutcome | null, queue: Chest[]): SummaryView
// 纯视图；绝不返回任何 GameState 字段的直接赋值
```

### 全局不变量与它们的**可执行检查**

原稿把「DOM-free」写成一条散文式的「强制依赖测试」，没有说怎么测。**按 LP-FEASIBILITY 的核实，按原稿的写法今天就会失败**：`src/game/save/roundtrip.ts:45` 调 `structuredClone`，而钉住的 TypeScript 7 只在 `lib.dom.d.ts` / `lib.webworker.d.ts` 里声明它，**`lib: ES2023` 下它是一个类型错误**。所以「零 DOM 导入」的强形式不是正则，是**第二份 tsconfig**。

三个检查，宽度不同，**三个都要**：

| # | 检查 | 怎么写 | 今天的状态 |
|---|---|---|---|
| **A** | 编译器层：`src/game/` 不得引用 DOM 类型 | `tsconfig.rules.json`：`extends` 主配置，`lib: ["ES2023"]`、`types: []`、`include: ["src/game"]`；加进 `package.json` 的 `build` 脚本（`"build": "tsc --noEmit -p tsconfig.rules.json && …"`） | **会失败**，除非加 `src/game/lib.rules.d.ts` 声明 `structuredClone`（或改用一个本地的 clone helper）。这是必须先做的一小步 |
| **B** | 说明符层：不许导入引擎/UI 包 | 正则扫 `src/game/**/*.ts` 的 import 说明符，禁 `phaser`、`vue`、`*.vue` | 现在通过 |
| **C** | 标识符层：不许碰时钟与随机 | 扫 `src/game/**/*.ts` 的标识符，禁 `Math.random`、`Date.now`、`performance.`、`window.`、`document.`、`localStorage` | 现在通过 |

> **为什么 A 与 B/C 是三种不同的事。** A 抓的是「用了 DOM 全局」（`structuredClone` 就是这一类，它纯但类型上属 DOM）；B 抓的是「导入了引擎包」；C 抓的是「读了时钟或随机」。三者互不覆盖。**只写一个的正则会漏掉另外两个**，而漏掉哪一个都会让「DOM-free」读起来像已建立。
>
> **A 的失败是可修的知识缺口，不是设计缺陷**：`structuredClone` 在运行时是纯的，它只是**被声明在 DOM lib 里**。加一个本地声明或用 `JSON.parse(JSON.stringify())` 的 helper 即可——但必须显式选一个，否则 A 会一直被跳过。

**两条结构性检查（不是不变量，是防止重构回退）：**

| # | 检查 | 为什么 |
|---|---|---|
| **D** | DFS 环检测，且区分 `import type`（擦除）与值导入 | 6↔14 与 8↔12 两个环只允许存在于 `import type`；一个变成值导入，就是加载期 TDZ |
| **E** | `GameState` 的键集 === `SLICE_KEYS` | 新增片时两边不同改，`GameState` 与 `SliceMap` 静默漂移 |

**五条不变量（内容层面）：**

1. **`src/game/` 下零个 `phaser` / `vue` / DOM 导入。** 检查 A + B。
2. **任何随机函数不读 `Math.random`、不读时钟**（ADR-0002）。检查 C。
3. **任何片的每个字段只有一个唯一写者**，写者函数名可从注册表行的 `parse` 追到。（`levels` 归 7，见 OQ-6 的撤销记录。）
4. **`resolveBoss` 与 `resolveFloorCombat` 的签名里都不出现 `rng` 或 `seed`**（C-1，编译器强制）。
5. **逻辑步 = 1 秒，渲染 = rAF。** 两处混用即 E2 违规；§3.2 是唯一实现。

---

## ADR Audit

五份 ADR，全部 `Accepted`，无交叉冲突，依赖无环。

| ADR | Engine Compat | Version | GDD Linkage | 与本文冲突 | 有效 |
|---|---|---|---|---|---|
| **0001** Vue DOM 覆盖层面板 | ✅ 有节 | ✅ Vite 8.3.4 / Vue 3.5.46 | ✅ | **无** | ⚠️ 见下 |
| **0002** 计数器式 RNG | ✅ 有节 | ✅ | ✅ | 无 | ✅ |
| **0003** 状态信封与迁移 | ✅ 有节 | ✅ | ✅ | 无 | ✅ |
| **0004** 派生数值 | ✅ 有节 | ✅ | ✅ | 无 | ✅ |
| **0005** 楼层数据 | ✅ 有节 | ✅ | ✅ | 无 | ✅ |

### ADR-0001 的焦点缺口 —— **已接线，但依赖已上线代码**

**原稿这里写错了。** 我曾写「ADR 的裁决没有把这个空隙接进它自己的结论」，并据此列了一条必写 ADR (#11)。核实后撤回：**ADR-0001 接得很紧**——

| 位置 | 它写了什么 |
|---|---|
| `ADR-0001:52`（ADR Dependencies） | **`Blocks`**：System 25's first story |
| `ADR-0001:217`（Risks 表） | 「Canvas↔DOM focus is NOT SOURCEABLE」→ `Mitigation`：**a dedicated measurement spike before the panels are built** |
| `ADR-0001:251`（迁移第 4 步） | **`Blocked`**：canvas↔DOM focus spike (25's OQ2/T4 measurement) |
| `ADR-0001:265`（Validation Criteria） | 「Focus never enters the canvas while a panel is open (**not yet measured**)」 |

所以它是一条**未满足的验收判据**，不是一个没接线的注释。**新写一条 ADR 是错的工具**——那会把一个「测一下」的问题重新包装成一个决定。

**但 TD 指出的更尖的地方成立，而原稿只说了半句：** `uiCapture` **已经上线**（`ADR-0001:248` 标 Done 并带 Playwright 回归测试，`tests/integration/ui-capture.spec.ts`），而它的前提——画布不抢焦点——**从未测量**。所以风险挂在**已实现的代码**上，不是一条未来的故事。

**处置**（不是新 ADR）：把焦点测量作为 **ADR-0001 的状态门**——保持 `Accepted`，但 `Blocks: 25's first story` 继续作为执行手段；并在 ADR-0001 的迁移清单里明确记录「已上线的 `uiCapture` 建立在未测量的前提上」。**这不阻塞 MVP 编码**：规则面是 DOM-free 的（见上表检查 A），焦点缺口污染不到它。

### Traceability

逐行复算 `requirements-traceability.md` 的矩阵（2026-12-29），**不照抄评审报告的摘要行**：

| 层 | 覆盖 | 缺口 |
|---|---|---|
| **Foundation** | **部分 — 5 个系统里 3 个有缺口**（1: 25/27 · 2: 15/19 · **3: 5/22** · 4: 24/24 · 5: 21/21） | **23**（1 缺 2 · 2 缺 4 · **3 缺 17**） |
| Core | 部分（6: 0/21 · 7: 0/18 · 8: 11/21 · 9: 11/18 · 10: 4/21 · 11: 7/17 · 12: 0/14 · 13: 4/16 · 14: 0/19 · 15: 0/19 · 16: 4/19） | 6 个系统零覆盖 |
| Feature | 部分（17: 0/19 · 18: 8/22 · 19: 8/16 · 20: 15/18 · 21: 0/21） | 3 个系统零覆盖 |
| Presentation | 25: 21/22 | 1 |
| **合计** | **186 / 452 = 41.2%** | **266** |

> **上一版这一行写的是「Foundation 全部（…）· 无」，那是错的（2026-12-29，TD-PHASE-GATE 发现）。** 分母（25/27、15/19、5/22）一直是同一个数——**错的是「无缺口」这个结论**，以及从它推出的「零 Foundation 缺口」。
>
> **根因是系统 3 `item-and-affix-model`：17/22 无覆盖，且 `grep -l item-and-affix-model docs/architecture/ADR-*.md` 零命中**——没有任何一份 ADR 处理过它。它是 8 个依赖者的基石（index 的关系分析），所以这 17 个缺口是**结构性**的，不是遗漏了几条。
>
> **同时纠正 `architecture-review-2026-12-29.md` 的 FAIL 归因。** 该报告说 FAIL 的根因是「systems 4, 5 未覆盖」——而 4 现在是 24/24、5 是 21/21。**真正的根因一直是系统 3**，它被漏掉了。ADR-0004/0005 只以依赖关系到它，没有以决定覆盖它。

**这条直接堵住本项目的门禁**：`gate-pre-production.md:52-53` 把「Foundation 层零缺口」列为硬性质量检查。23 个缺口意味着它不满足，**而且与「19 个建成模块」的错报叠加**——文档曾同时说「Foundation 全覆盖」和「19 个模块已建成」，而磁盘上只有 2 个。

> **方法说明（沿用评审报告）。** 覆盖是**启发式**的：需求域关键词 × 各 ADR 的「GDD Requirements Addressed」所点名的系统。不是逐条手检。
>
> **基线陈旧度。** 452 条抽取于 2026-12-24，GDD 在其后改动至 12-29。逐系统复算与报告一致，但个别条目的内容可能已过期——`/architecture-review` 的重跑会刷新。

---

## Required ADRs

### 编码前必须有（Foundation / Core）

| # | 建议标题 | 覆盖 | 建议负责人 |
|---|---|---|---|
| **1** | **在线规则循环的所有权与 tick 率**（`tickHz = 1`、`loop.ts` 接缝、C-3 链的单一定义） | 6/10/11/15/16/18 的时序 + 系统 2 的 OQ5 | technical-director |
| **2** | **战斗结算：闭式而非逐帧** | TR-combat-resolution-* 全部 21 条 | lead-programmer |
| **3** | **墙体判定与 `checks[]` 证据契约**（含 17 如何消费） | TR-boss-build-check-* 全部 19 条 | game-designer + systems-designer |
| **4** | **掉落与词条派生：一个 `subject` 一个 `allocEvent`** | TR-item-and-affix-model-* 22 条 · TR-loot-and-auto-pickup-* 18 条 | economy-designer |
| **5** | **离线重放驱动器：段驱动、纯、`IDLE_GAIN_CAP_SEC` 由调用方施加** | TR-offline-simulation-* 22 条 | lead-programmer |
| **6** | **推进 / 停滞 / 重入：`isStalled` 与 `canWalk` 的分工** | TR-run-progression-* 19 条 | game-designer |

### 相关系统建成前应有

| # | 建议标题 | 覆盖 |
|---|---|---|
| **7** | **背包容量与无驱逐** | TR-bag-cap-* 16 条 |
| **8** | **诊断的机制归因与 bit-exact 自证** | TR-failure-diagnosis-* 19 条 |
| **9** | **快照发布与引用恒等** | TR-vue-panels-* 22 条（ADR-0001 只裁了「用 Vue」，没裁「怎么发布」） |
| **10** | ~~`levels` 片单写者~~ **已撤销——不需要 ADR。** 7 的 R1（`xp-and-levels.md:89`）本来就写对了：整片归 7，12 经 `spendPoint` 改点。要改的是 **`systems-index.md:258` 的陈旧行 `7 / 12`**，不是设计 | — |

### 已从本清单移除

| 原编号 | 原内容 | 为什么移除 |
|---|---|---|
| ~~**11**~~ | ~~画布↔DOM 焦点归属（作为新 ADR）~~ | **ADR-0001 已经把它接线了**（`:52` Blocks、`:217` Risk+spike、`:251` Blocked 步骤、`:265` 未测判据）。它是该 ADR 的一条**未满足验收判据**，不是缺一条新决定。正确动作是跑那个 spike，不是写 ADR。见 ADR Audit 节。 |

### 可推迟到实现

23/24 的渲染细节（Stage B，两个系统都未设计）、31 onboarding、32 Fastify 后端。

---

## Architecture Principles

五条，从概念与 GDD 抽出，**覆盖本文所有决定**。写给程序员的是「遇到本文未覆盖的情形时，按这五条推」。

### 1. 规则面是纯的，渲染面只读

`src/game/` 下零个 `phaser` / `vue` / DOM 导入，零次 `Date.now`，零次 `Math.random`。

**为什么**：这是离线 8 小时 = 在线看 8 小时的**全部**出处（概念 §381、§361 的决定 1）；也是未来 Fastify 服务端重算的前提（概念 §407）。一条违反它的改动会把「一个游戏」变成「两个游戏」，而**两者都不会报错**。

### 2. 一个片，一个写者 —— 且 `parse` 是联合不变量的唯一校验处

每个 `SliceMap` 键只有一个模块拥有写它的函数。别人需要的值，通过**那个模块的写者函数**改，不直接赋值。

**为什么**：注册表只有一个 `parse`，它必须知道该片的全部合法范围；两个写者意味着 `parse` 无法判断谁错了。而 `parse` 是存档不损坏的最后一道线。

> **补充（LP-FEASIBILITY 关注点 2 修正了原稿的措辞）。** 原稿把这条写成「一个片只有一个写者」，而 `levels` 片的三个字段分属两种角色——7 写全部三个，12 经 `spendPoint` 间接改 `unspentPoints`。这**不是**字段级拆分：7 仍是唯一写者，12 只是它的调用方。**规则的正确表述是「一个片一个写者，写者函数可以多于一个，但都归同一个模块」。** 跨片的联合不变量（`unspentPoints + Σpoints = level − 1`）落在**同时看得到两个片的那个函数**里——即 8 的 `compose`，它的 `parse` 是唯一能做这条断言的地方（见 OQ-6）。

### 3. 顺序即状态

C-3 的调用链（`6 → 8 → 10 → 11 → 15 → 16 → 9 → 19`，加 17 与 7 的插入位）在一个地方定义一次，在线与离线共用。

**为什么**：计数器式 RNG 在**调用顺序**上不可复现，不只是 tick 率上（系统 2 的实测：`affixSeed` 从 `2266099036` 变成 `1508321999`）。两个顺序 = 两条随机流 = 两份存档。

### 4. 判定不带随机，证据不缺席

`resolveBoss(build, bossDef)` 恰两参、无 `rng`；`checks[]` 每腿都算、永不短路。

**为什么**：Pillar 5「Boss 是考试」要求「提交未改的配装 5/5 必败」是**构造性的**，不是概率的。一个带 `rng` 的墙让成功阈值 1 不可测；一个短路的 `checks[]` 让诊断屏成为「省略真相的谎言」。

### 5. 引擎版本是钉住的，不是记忆里的

任何引擎 API 先查 `docs/engine-reference/web/`。查不到就写 `NOT SOURCEABLE`，不得从训练数据补。

**为什么**：LLM 训练截止 2025-05，而本项目钉的 Vite 8 / TS 7 / Phaser 4 / Vitest 5 全是带破坏性变更的新大版本。一个「看起来对」的旧 API 会产生一个**通过审查、跑起来才炸**的实现——那比不知道更贵。

---

## Open Questions

每一条都写明**谁裁、什么条件下裁、不裁的代价**。

| # | 问题 | 候选 | 谁 | 何时 / 判据 | 不裁的代价 |
|---|---|---|---|---|---|
| **OQ-1** | 画布↔DOM 焦点归属 | 须真机实测 | technical-director + ux-designer | **25 的第一个面板故事之前** | `uiCapture` 是否足以隔离键盘无依据 → ADR-0001 的 Required Pattern 不可验证 |
| **OQ-2** | 离线模拟的执行位置 | 已裁 **v1 主线程、下一帧启动** | technical-director | **判据改为「移动端是不是预料中的瓶颈」**：18 自己的估计是**桌面 20–50 ms、低端移动 60–250 ms**（`offline-simulation.md:762, :1055`），即**在目标设备上很可能 > 100 ms**。所以 Worker 应被写成**移动端的预期路径**，不是应急方案。真机实测一旦 > 100 ms 即转 | 接口形状已定（同步纯函数），转 Worker 只改调用方 |
| **OQ-3** | 在线循环归谁 | 本轮定为 `loop.ts` 接缝 | 本架构 | 若 24 isometric-scene 设计后发现它需要自己的步进，则改由 24 拥有 | 无——接缝已定，且不拥有字段 |
| **OQ-4** | Phaser 4 渲染是否可复现 | 未验证 | technical-director | 23 的 spike（2–3 天，在手机上） | 本架构已按「渲染只读」设计，所以即使不可复现也不影响判定——本项风险已被设计吸收 |
| **OQ-5** | 23/24 的架构细节 | 未设计 | 由各自 GDD 定 | Stage B 开始前 | 本文对这两层只给了「唯一持有引擎对象的层」与「渲染只读」两条约束 |
| **OQ-6** | `levels` 片的写者 **与** 守恒律的校验点 | **写者已裁（撤销我先前那条）**：`xp-and-levels.md:89` R1 是权威——**7 拥有整片（三个字段），12 经 `spendPoint` 改点**。`systems-index.md:258` 的 `7 / 12` 是陈旧行，要改 index。**仍未裁的是守恒律 `unspentPoints + Σpoints = level − 1` 的断言住在谁家**：`attribute-points.md:139-154` 说它必须在 12 或 8 的 `parse`；本文建议 8（它同时看得到两片），但无 ADR 固化 | 用户 + technical-director | 8 的 `parse` 实现之前；需一条 ADR 固化（原 #10 已缩减为「守恒律校验点」这一条） | 若无定论，两个 parse 都不写这条断言 → 存档可以带着 `unspentPoints = -3` 读回来 |
| **OQ-7** | `tickHz = 1` 的长期适用性 | **已裁 2026-12-29** | technical-director | Alpha 若引入亚秒规则（26/27/28）须重裁，**且必须同时改 18 与 loop** | 改一处即 E2 违规，而 E2 的拒绝会拦住玩家 |
| **OQ-8** | `PAIR_MIN_COLUMN_PX = 372` 从未测量 | 25 的 OQ7 | ux-designer | 25 的第一个布局故事 | 25 的联合不变式（768 ≥ 2×372+24，margin 0）建立在未测量的数上 |
| **OQ-9** | 基线 452 条陈旧（抽取于 12-24，GDD 改到 12-29） | — | — | `/architecture-review` 重跑时刷新 | 个别 TR 条目内容可能已过期；覆盖数不变 |

### 本文**没有**解决、且**不属于**架构的问题

这些是 GDD 层的问题，记在这里只为让读者不去架构里找答案：

- **D-4**：系统 4 的 11,329 配装穷举**不可复现**（288 种网格无一复现），三列计数与「28」不可作证据引用。互斥性本身成立且已复算，但证据表须重跑或标注。已在该 GDD 内标注。
- **W-27**：3 个 GDD 缺 `.en.md`（`game-concept`、`systems-index`、`vue-panels`）。
- **23/24/26–32**：7 个系统尚未设计。本文对它们的覆盖是**结构性**的（层、谁持有引擎对象），不是接口性的。

---

## 变更记录

| 版本 | 日期 | 改了什么 |
|---|---|---|
| 1 | 2026-12-29 | 首版。全部八节。裁定：`tickHz = 1`、离线主线程下一帧启动、22 为接缝、23/24 入 Presentation。 |
| 1.1 | 2026-12-29 | **Phase 7b 后修正 16 条**（TD-ARCHITECTURE + LP-FEASIBILITY，均已逐条核实）：**撤销 `levels` 裁定**（7 的 R1 本来就写对；12 经 `spendPoint`）· 删重复的 C-3 链，§3.2 成为唯一定义并补 `8.compose` 的缓存语义 · 补 `elapsedSec` 回填（否则在线/离线立刻分叉）· 修 `cursor` 类型错误 · 新增 `contracts/` 解掉 6↔14 与 8↔12 两个环 · 补 `GameState` 与 `toFloorInput` 两个缺失接口 · 删 `resolveFloorCombat` 的非法 `seed` · 循环上界改为 450 次调用（不是 42,000 步）· 新增 §3.2a 隐藏标签页规则 · 写明测试 harness 语义变 60 倍 · DOM-free 改为 A/B/C 三项检查 · **撤回 ADR #11**（ADR-0001 已接线，是我读错）· 修计数表（19 模块，不是 22）· 补 `rules.ts` 与 `.vue` 缺口处置 · 修正 `ENVELOPE_MIGRATIONS` 归属 · 修正悬空节引用。 |
