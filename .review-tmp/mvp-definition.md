## MVP Definition

**Core hypothesis**: 玩家愿意为了"配得更好"而回来，而不只是为了"看数字涨"。

**The MVP is split into two stages.** Stage A proves the hypothesis; Stage B wraps it in the game. This split was added 2026-11-23 because the previous single-stage MVP **could not test its own hypothesis** (see below), and because Stage A costs roughly a tenth of Stage B.

### Stage A — 纯规则原型（2–4 周）

**No Phaser. No Lantern Law. No Vue. Plain list UI.** This is the cheapest build that can confirm or falsify the core hypothesis.

1. 自动战斗 + 自动寻路 + 自动拾取
2. 3 个装备部位、**5 个属性**（力 / 速 / 韧 / 体 / 生命）、**随机词条形状**（固定预算内分配）
3. 属性点分配（每级一点）——**MVP 不发技能点**（技能树不在 MVP，发了就是无处可花的点数）
4. 1–15 层 + **Boss 在 5 / 10 / 15**，且**跨 Boss 摩擦**：Boss 10 需要的轴由 Boss 5 的战利品开启；Boss 15 需要**相反**的属性剖面，逼你改第二次
5. **构造性配装检查**：提交未改的配装 5/5 必败；改对 ≤2 次通过
6. **败因诊断屏**（点名失败的轴）
7. **essence**：拆解掉落获得，确定性消耗（升档 / 定向买词条），不做随机 reroll
8. 背包上限 60 + 溢出自动拆解
9. `level_cap = f(floor_band)`（Pillar 6）
10. 离线进度推算 + 回来结算面板（面板必须给**标量**：essence、层数、失败的轴）
11. **debug 时间跳控件**（推进 N 小时）——没有它，每次离线测试都要花真实小时，且 tick 与直播的偏差根本无法探针
12. 一个随从 + **2–3 个姿态**（护主 / 追杂兵 / 同目标），且**每个 Boss 的正确姿态不同**

**Stage A 不通过，Stage B 和 100 层一分钱都不该花。**

### Stage B — 包上画面（4–5 个月）

Stage A 全部机制 + 提灯法则 + 2.5D 等距 + Phaser 场景 + 薄 Vue 面板 + 存档导出/导入。

> **Why the old MVP could not test the hypothesis.** 1–5 层 + 1 Boss：队伍几分钟就到第 5 层，5 连败停下，而玩家在睡觉——**一次 24 小时缺席里第 5 分钟之后全是零**。它还会撞上三个混杂变量：没有第二个 Boss，就产不出需要判断的墙；"回来本身就变强"没有 band-cap 挡着；"配得更好"实际是"穿更高那个"。**样本量趋近于零的那个版本，是花三个多月去证明一个已被自己机制提前否证的假设。**

**Explicitly NOT in MVP** (defer to later):

- 技能树面板（先用初始技能）——且 **MVP 不发技能点**
- 耐久、材料修复与升级（**材料留 Alpha**；essence 以更小成本满足同一个 Key Dynamic）
- 16–100 层
- 后端、跨设备、webhook
- 每 20 层独立场景文件
- 物品等级 ilvl（**现在定数据模型，Alpha 再做**）
- 随机 reroll 词条（会让运气顶替判断）

**Promoted into MVP** (non-optional; hours of work against unrecoverable loss):

- 导出/导入存档按钮（下载 `GameState` 为 JSON，粘贴回来）—— Safari ITP 约 7 天后删 localStorage，而这个游戏的核心循环就是"几天后回来"
- 可序列化的计数器式 RNG（`rngCursor` 是 `GameState` 里的普通数字）—— 存档读档和服务器重算都依赖它
- 共享的纯规则模块 + 版本化 schema，零 `phaser` / `vue` / DOM 导入
- **`lastSeenAt` 持久化 + 启动时调用离线函数**（不是 `main.ts:104` 的 clamp——那个是对的）
- **所有离线相关时长必须是整数秒**（数据编排规则）
- **`structuredClone` 往返断言**——`JSON.stringify` 会无声丢掉函数属性

### 可测的成功阈值（写进文档，不要写"玩家感觉有差别"）

1. 提交未改的配装，在墙前 **5/5 失败**（构造性，不是概率）
2. 改对的配装，**≤2 次尝试内通过**
3. **≥60% 的测试者能不看提示、自己说出失败的轴**
4. 中位玩家在整局中做出 **≥1 次"不是换更高数字"的替换**
5. 缺席结算面板给出的是**标量**（essence + 层数 + 失败的轴），不是物品列表

> **A note on the numbers that were proposed for this.** The earlier suggestion "auto p ≤ 0.05" is **not a meaningful metric under the build-check model** — p is 0 or 1 by construction. And if the streak model were kept instead, p = 0.05 gives a **22.6%** clearance chance per absence (`1 − 0.95⁵`), which is far too loose. The five thresholds above replace it.

### Scope Tiers (if budget/time shrinks)

> **This table was rebuilt on 2026-11-24 because its arithmetic did not hold.** The old table had a column headed **"Real (15–25 h/wk)"** whose every cell was computed at **20–25 h/wk**: 2 weeks at 15 h/wk is **30 h**, not the 40 it printed; Stage B's low bound was 260, not 346; Alpha's was 782, not 1,039. Every low bound was **25% short**. It also let Alpha's upper bound (1,949 h) equal the whole project's upper bound (1,950 h), which leaves the Beta row a budget of about one hour. Three rows in that table could not all be true.
>
> **The lesson is not "the numbers were too low".** It is that a column named for a range has to be computed at *both* ends of that range. The replacement below prints 15, 20 and 25 h/wk as separate columns so this specific error cannot recur silently.

Hours are `weeks × hours-per-week`, with every cell computed rather than estimated. Weeks are the planning input (from TD-FEASIBILITY); the hour bands are its consequence.

| Tier | Content | Weeks | **15 h/wk** | **20 h/wk** | **25 h/wk** |
| ---- | ---- | ---- | ---- | ---- | ---- |
| **Stage A**（规则原型） | 1–15 层，Boss 5/10/15，3 部位，4 属性 | 2–4 | 30–60 | 40–80 | 50–100 |
| **Stage B / MVP** | 1–15 层 + 画面 | 17.3–21.7 | 260–326 | 346–434 | 433–543 |
| **Vertical Slice** *(optional)* | + 技能树、耐久、材料 | 21.7–30.3 | 326–455 | 434–606 | 543–758 |
| **Alpha** | 1–50 层，10 Boss，+ 打造/强化 | 52.1–78.1 | 782–1,172 | 1,042–1,562 | 1,303–1,952 |

**Beta and Full Vision are deliberately absent from this table, because they cannot be priced honestly yet.** The old Beta row said "累计 2–3 年" — that is 2,083–3,250 h at 20–25 h/wk, *above* the project total it was supposed to sit inside. Beta carries three unbounded axes (50 more floors with no selected variety mechanism, 10 more silhouette-plus-balance bosses, and the server/auth/cross-device work the concept itself calls the hardest correctness problem). **It gets its own estimate when Alpha closes, from Alpha's measured velocity. Until then its budget is "unknown", not a number that arithmetic contradicts.**

#### Stage A's real cost is not 30–100 hours

The weeks column above is the *old* plan. Two independent bottom-up estimates both reject it:

- **Design ceremony.** `modes.rigor: full` requires 8-section GDDs for all 22 Stage A systems = **176 section-slots**, ~60 design sessions, **120–180 h** before any code. Stage A's entire old budget (including code) was 30–100 h.
- **Build.** Foundation 37–74 · Core 82–165 · Feature 42–85 · debug skip 2–4 · wall/band tuning 15–40 · tester rounds 10–30 = **188–398 h, expected ~290**.

**Stage A is a 3–6 month effort at 15–25 h/wk, not 2–4 weeks.** This is the same optimism the concept criticises elsewhere, applied to itself.

**The fix chosen 2026-11-24: write 6 GDDs, not 22.** Only the key-path systems get a full 8-section GDD; the rest get a quick-spec. That cuts 176 section-slots to 48 and removes the largest single line of ceremony cost.

| Full GDD (8 sections) | Why it earns one |
| ---- | ---- |
| **1 状态信封与迁移** | Written first; every later system's data shape follows it |
| **3 物品与词条模型** | Keystone — 8 dependents, more than any other system |
| **5 属性与派生数值** | Combat's whole formula lives here |
| **6 战斗结算** | 6 dependents; the premise the boss check stands on |
| **15 Boss 配装检查** | The hypothesis itself; balance-bound, unbounded in calendar time |
| **18 离线推进模拟** | The concept's own "hardest piece" |

Everything else — 2, 4, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 20, 21, 22 — gets a `/quick-design` spec: enough to build against, not eight sections of prose. **This is a deliberate relaxation of `rigor: full` for one stage, recorded here rather than left implicit.**

**Recommended order: Stage A → Stage B → Alpha**, with Vertical Slice as an optional insert and Beta as a separate product decision. Vertical Slice adds depth systems and reduces no risk; after MVP the biggest unknown is whether content breadth stays interesting, and Alpha answers that. *(Producer recommendation, 2026-11-23 — now applied for the stage split only; the Vertical-Slice position is still the producer's suggestion, not a decision. Beta was moved out of the 1.0 commitment 2026-11-24: it is unpriced, and pricing it before Alpha closes is what produced the broken row above.)*

**Pre-commit the cut point: Stage B is 1.0.** Stage B is a complete loop with no dead end — it ships as a good short game. It is thin in content (3 slots × 4 rarities = 12 acquisition events against the ~100 the game needs), so **design floor 15 as an explicit ending**, and gate Stage B on floors 10–15 still producing non-obvious swaps. If they don't, the content is exhausted before the floors are.

#### What the estimates are made of

Ranked cost drivers: (1) offline-progression consistency, a correctness problem under every later system; (2) **the build-check axis being legible** — balance iteration, unbounded in calendar time, not a coding task; (3) post-cutoff stack learning (Phaser 4's rewritten renderer, Vite 8/Rolldown, TypeScript 7's native compiler); (4) art drawn in code — "20 bosses" is 6–12 dev-weeks inside a phrase; (5) 100 floors that stay interesting — design-bound, discoverable only by prototyping floor 30 and floor 80.

**The rarity ladder is ~3× too short for 100 floors.** If acquisition should fire ~once per floor, you need ~100 acquisition events; the ceiling available is `4 rarities × 8 slots = 32`. Runs out by floor ~32. And boss chests are guaranteed with 20 bosses: 20 top-tier items ÷ 8 slots ⇒ near-best-in-slot by ~boss 10, with 50 floors left. **The answer is chosen but not yet built:** rarity = frame + luminance band (4 classes); **ilvl = a small numeric badge** set from the floor band; **affixes = the decision content**. ilvl must **unlock new affix pools by band**, or it is just the "number goes up" treadmill this game exists to refuse. *(Deferred to Alpha, but the data model is fixed now.)*

**"One scene file for 100 floors" is no longer a risk** (TD-FEASIBILITY). It was the wrong axis: floors are data rows, not code. Splitting into per-20-floor files later is a data split.

**Content cost is a function of data-model quality, not floor count.** If affix pools, monster families and boss mechanics are data-driven from the start, content cost scales linearly. If they are hardcoded per floor, it scales quadratically and is felt at floor 30.

---

## Next Steps
