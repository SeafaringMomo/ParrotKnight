<!-- save-persistence.md -->
## Summary

本系统是**存档的调用方**：它决定**什么时候存、存在哪、存失败怎么办**，以及**启动时向谁要哪些数**。系统 1 已经拥有信封的形状与迁移链（`encode`/`load` 是它的纯函数），本系统拿那些函数去碰 `localStorage`——**一个字节都不自己拼**。

它做五件事：

1. **写**：在玩家决策点调 `encode` + `setItem`，并把 `meta.savedAt` 在调用前盖好。
2. **读**：启动时 `getItem` → `load`，把 `loaded` / `fresh` / `salvaged` / `ok:false` 四种结果各走一条路。
3. **答别人的问**：`currentSessionId`（19 等它）、`lastSeenAt` 与缺席秒数（18 等它）、「本次缺席已结算」标记（21 等它）、自动开箱开关（21 读它）。
4. **兜底**：任何 `ok:false` 或 `salvaged` 都**先给导出，再给提示**——因为 Safari ITP 约 7 天删存储，而导出/导入是概念升进 MVP 的唯一保险。
5. **钳制**：把缺席秒数钳到 `MAX_ABSENCE_SEC` 再交给 18——18 只声明所需上界，钳制是调用方的责任。

**它不拥有信封**（系统 1）、不拥有会话内容的语义（19 的 `provenance`、18 的缺席推算）、不组装启动顺序（那是 `src/main.ts` 的契约）。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `state-envelope-and-migrations, counter-rng`

## Detailed Design

### Core Rules

**R1 — 本系统不拼字节，只调系统 1 的纯函数。**

```ts
save(slices: SliceMap, savedAt: int): SaveResult
load(): LoadResult
```

- **不构造** `SaveFile`：`encode` 做（系统 1 的 C-1）。
- **不解析** JSON：`load` 做（系统 1 的 C-3）。
- **不迁移**：`load` 内部跑迁移链（系统 1 的 C-3 六阶段）。
- **不校验片形状**：`parse` 做（系统 1 的 C-2）。

**本系统只做四件系统 1 不做的事**：读时钟、碰 `localStorage`、catch 异常、决定 UI 提示。

**R2 — `meta.savedAt` 在 `encode` **之前**写入，且是整数秒。**

```
save(slices, savedAt = floor(now / 1000)):
    if not Number.isInteger(savedAt) or savedAt < 0: return { ok:false, reason:'invalid-savedAt' }
    meta = { savedAt, gameBuild: BUILD_ID }
    enc  = encode(slices, meta)          # 系统 1 的纯函数
    if not enc.ok: return { ok:false, reason:enc.reason }
    try: localStorage.setItem(KEY, enc.bytes)
    catch e: return { ok:false, reason:'quota-exceeded', raw:enc.bytes }
    return { ok:true, chars: enc.bytes.length }
```

系统 1 的 `encode` 是**纯函数**（其 §Dependencies 明写「`meta.savedAt` 在 `encode` 前由 20 写入」），所以时钟只能在这里读。

**`savedAt` 必须来自 `Math.floor(Date.now()/1000)`，不能用 `Math.floor(performance.now())`**——后者是页面加载以来的毫秒，跨会话无意义。

**R3 — 写入时机：只在决策点，不在 tick 里。**

**允许写**（全部是「玩家做了一件事」）：

| 决策点 | 为什么 |
|---|---|
| 提交配装（8 的 `submit`） | Pillar 5 的核心动作，丢了最贵 |
| 换装 / 卸装（8） | 玩家判断的产物 |
| 姿态切换（14） | 同上 |
| 加点 / 洗点（12） | 同上 |
| 拆解 / 升档（13） | 消耗了不可逆资源 |
| 面板关闭（21 的屏 2 结束） | `absenceSettled` 置位必须落盘，否则重复开箱 |
| 开箱序列结束 | 背包与 essence 变了 |
| 页面隐藏（`visibilitychange` → hidden） | 最后一次机会；不含 tick |

**禁止写**：战斗 tick、房间推进、任何 60 Hz 循环内。系统 1 的 §Dependencies 原话：「`encode` + `setItem` ≤ 2 ms p99（背包满时）；**每次玩家决策最多存一次；60 Hz 循环里不保存**」。

> **同一决策内多次调用必须去重。** 一次「拆解 5 件」是一个决策、一次写，不是 5 次写。实现上由调用方合并，本系统**不内置节流**（节流会隐藏调用方的问题，且引入隐藏状态）。

**R4 — 会话标识由缺席边界推进。**

```
on boot:
    now      = floor(Date.now()/1000)
    lastSeen = session.lastSeenAt            # 0 if fresh
    absent   = (lastSeen === 0) ? 0 : max(0, now − lastSeen)

    if fresh:                    session.currentSessionId = 1
    elif absent > ABSENCE_THRESHOLD_SEC:  session.currentSessionId += 1
    # else: same session, id unchanged

    session.lastSeenAt = max(session.lastSeenAt, now)     # 见下
```

- **`absent` 用 `max(0, …)`**：系统时钟可能回拨（用户改时间、NTP 校正），负的缺席必须钳成 0，不是负的。
- **`lastSeenAt` 用 `max(旧值, now)`，不是直接赋 `now`**：时钟回拨时直接赋值会把时间戳**往里推**，于是下一次启动算出的缺席更大，且可能被当成一次真实缺席。**`lastSeenAt` 是一个 high-water mark**，不是「最近一次看到的时间」——名字保留了，语义是单调的。
- **`absent` 在交给 18 前钳到 `MAX_ABSENCE_SEC`**（R5）。
- **`fresh` 时 id = 1**，不是 0——0 保留给「无会话」（19 的 `pickedAt === undefined` 走 `carriedOver`，若 id 也是 0，`undefined == 0` 的近似就会误判，**19 已明确用 `===` 防这一点**；本系统不制造这个陷阱）。

**为什么 id 是 `+1` 而不是时间戳**：时间戳会随系统时钟跳变（用户改时间 → id 倒退 → 已经「本会话」的物品变成「跨会话」，或反过来）。**单调整数不依赖时钟。**

**R5 — 缺席秒数在交给 18 前钳制。**

```
elapsedFor18 = min(absent, MAX_ABSENCE_SEC)      # MAX_ABSENCE_SEC = 604800 (168 h)
```

18 的 F1 与 E13 明写：「钳制是 20 的责任，本系统只声明所需上界」。**`MIN` 而不是报错**——一次异常的时钟跳变不该让游戏拒绝启动。

**R6 — `setItem` 抛异常必须被 catch，且是一条独立的失败路径。**

```
catch e:
    if e.name === 'QuotaExceededError' or e.code === 22:
        return { ok:false, reason:'quota-exceeded', raw }
    return { ok:false, reason:'storage-unavailable', raw }
```

- **`raw` 是已经编码好的字节**——它**没有写进去**，但它是玩家导出时唯一能拿回的东西。
- **`storage-unavailable`** 覆盖 Safari 隐私模式（`setItem` 抛 `SecurityError`）、存储被禁用、跨源 iframe 限制。

**为什么必须分开两个 reason**：`quota-exceeded` 玩家可以删点东西再试；`storage-unavailable` 改不了，只能导出。**同一句提示会误导其中一半的人。**

**R7 — 加载的四种结果各走一条路。**

| `load()` 返回 | 本系统的动作 |
|---|---|
| `loaded` | 正常进入，无提示 |
| `fresh` | 正常进入（无档），**不提示**——「无档」与「被驱逐」不可区分（系统 1 的 C-4），提示会把首次启动吓成一次事故 |
| `salvaged` | 进入，**显示「部分数据未能读回：<lost>」+ 导出按钮** |
| `ok:false` | **不进入游戏**，显示失败原因 + 导出按钮 + 「重试」 |

**`salvaged` 必须显示 `lost` 的片名（人类可读）**，不是「存档部分损坏」。系统 1 的 C-4 原话：让 20 能说「背包读不出来，但角色是安全的」而不是笼统的「存档坏了」。

**R8 — 任何失败路径都先给导出。**

```
if load failed or salvaged:
    offer(export(raw))       # 先
    show(message)
```

**顺序不能反**：先提示后导出，玩家可能已经在读提示时关掉了页面。系统 1 的 §Dependencies 原话：「任何 `ok: false` 或 `salvaged`：先提供导出，再提示」。

**导出是**下载一段文本（`raw`）+ 一个可粘贴回来的输入框**。本系统不定义那个 UI 的细节**（R12 / UI Requirements），只保证 `raw` 被交出去。

**R9 — 存档与被驱逐后，`fresh` 是唯一的结果，且不区分。**

`getItem` 返回 `null` 时，**本系统无法知道**是首次启动还是 ITP 删了档。系统 1 的 C-4 已把这个歧义写进 `fresh` 的类型里。**本系统不做「猜」**：

- 不检查「有没有历史活跃的痕迹」（那需要另一个存储键，而那个键也会被删）。
- **不提示「你的存档可能丢失了」**——对首次启动的玩家，那是一条假警报。

> **这条是本系统最不令人满意的一条，而它不能更好。** 如果 ITP 删了档，玩家体验是「回到第 1 层」——**与第一次玩一模一样**。唯一的缓解是导出/导入（本系统保证 `raw` 能出来，但驱逐后 `raw` 也没了）。**这是平台的限制，不是设计的疏忽**（概念 388 已承认）。

**R10 — 本系统拥有 `session` 片，且它是唯一写者。**

```ts
interface SessionSlice {
  currentSessionId: int;     // ≥ 1
  lastSeenAt: int;           // 整数秒 Unix；0 = 从未存过
  absenceSettled: boolean;   // 21 的 R11 / X2
  autoOpenChests: boolean;   // 21 的 E11 / X7
}
```

**这是信封登记的第 9 个片**（系统 1 的 C-2 表列了 8 个，`session` 只有 `lastSeenAt` 一个字段——本系统加三个字段，**升片版本到 2**）。

**迁移**：`migrate: { 1: (raw) => ({ currentSessionId: 1, lastSeenAt: raw.lastSeenAt ?? 0, absenceSettled: true, autoOpenChests: true }) }`。

- `currentSessionId: 1`——旧档视为会话 1，**不是 0**。
- `absenceSettled: true`——旧档没有未结算的缺席，**否则升级后第一次启动会重复开箱**（旧档的 `chests.queue` 可能非空）。
- `autoOpenChests: true`——概念第 69 行预设默认开。

**R11 — `absenceSettled` 的置位时机是屏 2 结束，不是屏 1 结束。**

```
boot: if not session.absenceSettled: → 21 显示面板
      21 完成（屏 2 结束后）→ session.absenceSettled = true → save()
```

21 的 E9 与 R11 明写：中途关闭会丢箱，所以**标记必须在屏 2 完成后置位**。

> **这会造成一个可接受的状态**：若玩家在屏 2 中途关闭，下次启动会**再次显示同一个面板**（同一份 `AbsenceOutcome` 已经没了，但 `chests.queue` 里剩下的箱还在）。21 的 E9 已定义这个行为：屏 1 重新显示、屏 2 从剩余箱继续。**这是有意的**——「重复看到面板」比「丢掉没开的箱」好。

**R12 — 本系统不拥有导出的 UI，只拥有导出所需的字节。**

`raw` 是 `string`（已编码的 JSON）。**`download` 与 `paste` 的界面归 25**（或其前的临时 HTML）。本系统保证：**任何 `ok:false` 结果都携带 `raw`**（系统 1 的 C-4 已保证），且本系统把它原样转交。

**R13 — 启动顺序是一条契约，不是一个函数。**

**顺序**（写在这里供 `src/main.ts` 实现，**本系统不实现它**）：

```
1. load()                    → SliceMap | salvaged | fresh | fail
2. 计算 absent（R4）          → 推进 session、钳制 elapsed
3. 若 absent > ABSENCE_THRESHOLD_SEC:
     18.simulate(state, elapsedFor18)  → AbsenceOutcome
4. 若 absenceSettled 为假:
     21.present(outcome, queue, diag)
5. → 世界层
```

**第 2 步必须在第 1 步之后、第 3 步之前**：`absent` 需要 `lastSeenAt`（从存档读），而 18 需要钳制后的 `absent`。

**第 3 步的条件是 `absent > ABSENCE_THRESHOLD_SEC`**——与 R4 换会话的条件**必须是同一个数**。若两个数不同，会出现「换了会话但没跑离线」（物品按 `carriedOver` 拆，时间却没推进），或反过来。

**R14 — 存档不因「成功」而延迟。**

`save()` 返回 `{ok:true}` 后**立即**认为已落盘。**不做「延迟批量写」**——那会让「玩家点了提交就关页面」丢档，而提交是本系统最重要的决策点。

### States and Transitions

**本系统没有内存中的持久状态**，只有一次会话内的 `session` 片（它本身是存档的一部分）。

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| 启动 | `getItem` → `null` | `fresh` | `currentSessionId = 1`，`lastSeenAt = now`，**无提示** |
| 启动 | `load` → `loaded` | 正常 | 计算 `absent`，可能推进 session |
| 启动 | `load` → `salvaged` | 降级进入 | 显示 `lost` + 导出 |
| 启动 | `load` → `ok:false` | **不进入** | 导出 + 重试 |
| 决策点 | 玩家动作 | 落盘 | `encode` + `setItem` |
| 决策点 | `setItem` 抛 | 失败路径 | `quota-exceeded` / `storage-unavailable`，携带 `raw` |
| 屏 2 结束 | 21 完成 | `absenceSettled = true` | 落盘 |

**不变式**：`currentSessionId` 单调不减；`lastSeenAt` 单调不减（除系统时钟回拨被 `max(0,·)` 吸收）；**一次启动最多推进一级 `currentSessionId`**；`absent ≥ 0`。

### Interactions with Other Systems

| 系统 | 硬/软 | 本系统调/给它什么 | 双向 |
|---|---|---|---|
| **1** state-envelope-and-migrations | **硬** | 调 `encode(slices, meta)` / `load(bytes)` | ⚠ 1 已列本系统为下游，**本系统需回填反向引用**（1 的「双向一致性待办」明写） |
| **2** counter-rng | **硬** | `rng` 片经信封读写（本系统不认识字段） | ✅ |
| **19** bag-cap | **硬（下游）** | `currentSessionId` | ⚠ 19 明写等它（X2） |
| **18** offline-simulation | **硬（下游）** | `lastSeenAt`、钳制后的 `absent` | ✅ 18 的 E13 已写明钳制归 20 |
| **21** return-summary-panel | **硬（下游）** | `absenceSettled`、`autoOpenChests` | ✅ 21 的 X2 / X7 |
| **32** fastify-backend | **软** | 同一份信封契约 | ❌ 未设计 |

**本系统要求上游做的**：

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **1** | `encode` 是纯函数（不读时钟） | `savedAt` 无法在调用前盖好（R2） |
| **1** | 每个 `ok:false` 携带 `raw` | 导出路径无数据可导（R8） |
| **1** | `createRegistry` 失败可被捕获 | 启动白屏（系统 1 的 §Dependencies 要求「渲染可见诊断」） |
| **2** | `rng.cursor` 是普通整数 | 它无法进信封 |

**本系统承诺给下游的**：

| 下游 | 承诺 |
|---|---|
| **19** | `currentSessionId ∈ [1, 2³¹−1]`，单调不减，**只在缺席边界推进** |
| **18** | `elapsedFor18 ∈ [0, 604800]`，整数秒，**已钳制** |
| **21** | `absenceSettled` 在屏 2 完成后才置真；`autoOpenChests` 默认真 |
| **所有** | 任何失败路径都交出一个 `raw` 字符串 |

## Formulas

**本系统只有两个公式，都是整数边界运算。** 全部字面量已在 Python 中复算（2026-12-10）。

### F1 — 缺席时长、会话判定与钳制

The absence-resolution formula is defined as:

```
absent(lastSeen, now)  = (lastSeen == 0) ? 0 : max(0, now − lastSeen)
newSession(lastSeen, now) = (lastSeen == 0) OR (absent > ABSENCE_THRESHOLD_SEC)
elapsedFor18          = min(absent, MAX_ABSENCE_SEC)
lastSeen'             = max(lastSeen, now)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `lastSeen` | int | 0 – 2⁵³ | `session.lastSeenAt` | 整数秒 Unix；0 = 从未存过 |
| `now` | int | 0 – 2⁵³ | `floor(Date.now()/1000)` | 当前整数秒 |
| `ABSENCE_THRESHOLD_SEC` | int | **60** | 本系统 | 超过它 = 新会话 + 跑离线 |
| `MAX_ABSENCE_SEC` | int | **604800** | 系统 18（其 E13） | 交 18 前的硬上界（168 h） |
| `absent` | int | 0 – 2⁵³ | calculated | 真实缺席秒（未钳制） |
| `elapsedFor18` | int | **0 – 604800** | calculated | 交 18 的值（已钳制） |

**Output Range:** `absent ≥ 0`；`elapsedFor18 ∈ [0, 604800]`。

**Example（全部复算 2026-12-10）：**

| `lastSeen` | `now` | `absent` | `elapsedFor18` | 新会话? | `lastSeen'` |
|---|---|---|---|---|---|
| 0（fresh） | 1795000000 | 0 | 0 | **是**（id → 1） | 1795000000 |
| 1795000000 | +30 s | 30 | 30 | **否**（刷新页面） | 不变 |
| 1795000000 | +61 s | 61 | 61 | **是** | 1795000061 |
| 1795000000 | −100000 s（回拨） | **0** | 0 | **否** | **1795000000（不后退）** |
| 1795000000 | +7 d | 604800 | **604800** | 是 | 1795604800 |
| 1795000000 | +10⁹ s | 1000000000 | **604800** | 是 | 2795000000 |

**Invariants:** `elapsedFor18 ≤ MAX_ABSENCE_SEC` 恒成立；`lastSeen'` 单调不减；**`elapsedFor18 ≤ absent` 且只在 `absent > MAX_ABSENCE_SEC` 时严格小于**；时钟回拨后 `absent` 为 0 直到时钟越过 high-water mark。

> **`lastSeen'` 用 `max` 而不是直接赋值，是一个被 Python 抓到的修正。** 初稿写 `lastSeen = now`：时钟回拨 100,000 秒后再过 61 秒，`absent = (now' − 回拨后的 now) = 61 > 60` → **假装有一次一分钟的缺席**。改成 high-water mark 后，回拨期间 `absent` 恒为 0——**玩家把系统时间往回拨，什么也得不到**。这与 Pillar 6 同向：不靠时钟取巧。

> **`ABSENCE_THRESHOLD_SEC = 60` 这一个数同时回答两个问题**（换不换会话、跑不跑离线）。**它们必须是同一个数**——否则会出现「换了会话但没跑离线」（物品按 `carriedOver` 拆，时间没推进），或「跑了一天离线但所有物品都算本会话」（19 的 1.0 通道被白送）。这是 R4 与 R13 之间唯一的耦合点。

### F2 — 存档体积与写入耗时

The save-size formula is defined as:

```
saveChars = encode(slices, meta).bytes.length      # UTF-16 码元
budgetMs  = 2                                       # p99，背包满时
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `saveChars` | int | **282 – 4,421** | 系统 1 的 F2 实测 |
| `QUOTA_CHARS` | int | 5,242,880 | 系统 1 的 F2（5 MiB 码元） |
| `budgetMs` | int | 2 | 系统 1 的 §Dependencies |

**Output Range:** `saveChars ≈ 0.084%` 配额（背包满）；写入 ≤ 2 ms p99。

**Example:** `bagSize = 60` → `4,421` 码元 → 配额的 **0.084%**（系统 1 的 F2 实测值，不是估算）。

**Invariants:** `saveChars < 1% × QUOTA_CHARS` 在 `bagSize ≤ 60` 时恒成立；**本系统不重算这个公式，它引用系统 1 的 F2**。

> **本系统的配额风险不来自体积，来自同源竞争。** 0.084% 意味着一次存档几乎不可能撞配额。但 `localStorage` 是**同源共享**的——同域下另一个标签页/另一个应用（开发服务器上很常见）可能占满 5 MiB。**所以 `quota-exceeded` 是可发生的**，只是原因不是本游戏自己的数据。这解释了为什么 R6 必须真的 catch 而不是「反正不会满」。

## Dependencies

### 上游（2 个，全部已设计）

| 系统 | 硬/软 | 本系统读/调什么 | 状态 |
|---|---|---|---|
| **1** state-envelope-and-migrations | **硬** | `encode(slices, meta)` / `load(bytes)` / 片注册表 | ✅ 已实现 66 测试 |
| **2** counter-rng | **硬** | `rng` 片（经信封；本系统不认识字段） | ✅ |

### 下游（4 个）

| 系统 | 依赖性质 | 它读本系统的什么 | 状态 |
|---|---|---|---|
| **19** bag-cap | **硬** | `currentSessionId`（其 X2） | ✅ 已设计，**等它** |
| **18** offline-simulation | **硬** | `lastSeenAt`、钳制后的 `elapsedFor18` | ✅ 已设计，其 E13 指明钳制归本系统 |
| **21** return-summary-panel | **硬** | `absenceSettled`（其 X2）、`autoOpenChests`（其 X7） | ✅ 已设计，**等它** |
| **32** fastify-backend | **软** | 同一份信封契约 | ❌ Beta |

### 本系统要求上游履行的义务

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **1** | `encode` 纯函数、不读时钟 | `savedAt` 无法在调用前盖好（R2） |
| **1** | 每个 `ok:false` 携带 `raw` | 导出路径无数据（R8） |
| **1** | `createRegistry` 失败可捕获 | 启动白屏（其 §Dependencies 要求「渲染可见诊断」） |
| **1** | `CURRENT` 单调不减 | 回滚锁死全场玩家（其 C-4） |
| **2** | `cursor` 是普通整数 | 无法进信封 |

### 本系统承诺给下游的

| 下游 | 承诺 |
|---|---|
| **19** | `currentSessionId ∈ [1, 2³¹−1]`，单调不减，**只在 `absent > 60` 时推进** |
| **18** | `elapsedFor18 ∈ [0, 604800]`，整数秒，已钳制 |
| **21** | `absenceSettled` 在屏 2 完成后才置真；`autoOpenChests` 默认真 |
| **所有** | 任何失败路径都交出一个 `raw` 字符串 |

### 本系统不依赖 18 —— 这是硬约束

索引 C-3 段原文：「**20 save-persistence is ← 1, 2 — not ← 18.**」理由：让持久化依赖全项目最难的系统，既堵住导出/导入按钮（概念升进 MVP 的廉价保险），又把启动顺序藏进一个系统。

**所以 R13 的启动顺序是契约，不是函数。** 本系统**不提供** `bootstrap()`；`src/main.ts` 按 R13 的顺序调 1 / 18 / 21。

> **这是一条容易被"顺手实现"破坏的约束。** 一个 `bootstrap()` 只需 20 行，看起来完全合理——但它会让 20 的测试依赖 18，而 18 依赖 12 个系统。**测试半径会从 2 个系统变成 14 个。**

## Tuning Knobs

**本系统只有三个旋钮，且都不是平衡数值。**

| 旋钮 | 值 | 安全范围 | 调大 | 调小 |
|---|---|---|---|---|
| `ABSENCE_THRESHOLD_SEC` | **60** | 30 – 300 | 300 时「刷新一下」变成新会话并跑离线，产生大量无意义面板 | 30 时慢网络重载会被判成缺席 |
| `MAX_ABSENCE_SEC` | **604800**（168 h） | 86400 – 604800 | 一周以上无机制意义（18 的 F4 证明 11.67 h 后是死时间） | 低于 11.67 h 会截断合法的全通关缺席 |
| `STORAGE_KEY` | `'parrotknight.save.v1'` | 固定 | — | — |

**`ABSENCE_THRESHOLD_SEC` 是唯一会影响体验的一个**：它与 18 的离线判定**共用同一个数**（F1 的告诫），所以改它必须同时改 18 的 R13 条件——**它们不是一个系统的旋钮，是两个系统共用的一个常量**。

**不动的量**：

| 量 | 值 | 为什么不是旋钮 |
|---|---|---|
| `QUOTA_CHARS` | 5,242,880 | 平台常量（系统 1 的 F2） |
| `budgetMs` | 2 | 系统 1 的工程阈值 |
| 写入时机表 | R3 的 8 行 | 是定义不是参数 |
| `currentSessionId` 增量 | +1 | R4，是定义 |

## Cross-References

**X1 — 系统 1 的「双向一致性待办」要求本系统回填反向引用。**（其 §Dependencies 原话：「`20` 和 `32` 都还没有 GDD，无法在它们那边记录『被 1 依赖』。**这两条在它们的 GDD 写出来时必须补上反向引用**」）

**✅ 本 GDD 已在 §Dependencies 的上游表第一行明确记载「1 ← 被 20 依赖」。** 但 `state-envelope-and-migrations.md` 的下游表**仍写着「20 未设计」**——**需回填**，否则 `/review-all-gdds` 会报单向依赖。

**X2 — `session` 片从 1 个字段扩到 4 个，版本升到 2。**

系统 1 的 C-2 表写 `session | lastSeenAt | 20`。本系统新增三个字段：

| 字段 | 新增原因 | 消费方 |
|---|---|---|
| `currentSessionId` | 19 的 `provenance`（其 X2） | 19 |
| `absenceSettled` | 21 的重复开箱（其 X2） | 21 |
| `autoOpenChests` | 21 的 E11（其 X7） | 21 |

**需回填系统 1 的 C-2 表**，并确认迁移链：`session` v1 → v2 的 `migrate` 见本系统 R10。

**X3 — 索引 C-3 的「20 ← 1, 2 — not ← 18」在本系统落地。**

`bootstrap()` 不在本系统（R13 是契约不是函数）。**✅ 一致，无需回填。**

**X4 — 19 的 X2 由本系统关闭。**

19 说「拿不到 `currentSessionId`，在它落地前降级为全部 `carriedOver`」。**本系统 R4 提供了它**，所以 19 可以撤掉降级路径。**但 19 的 GDD 仍写着降级**——**需回填**：19 的 F4 边界表里「`currentSessionId` 不可得」那一行应标注「已由 20 提供，此降级路径保留为防御」。

**X5 — 21 的 X2 与 X7 由本系统关闭。**

`absenceSettled`（X2）与 `autoOpenChests`（X7）都在 `session` 片。**需回填 21 的 Cross-References。**

**X6 — 18 的 E13 要求钳制，本系统 R5 实现。** ✅

**X7 — 概念第 612 行的导出/导入按钮，本系统提供 `raw` 但不提供界面。**

概念把它升进 MVP（「Safari ITP 约 7 天后删 localStorage」）。**字节侧由本系统保证**（任何失败都带 `raw`），**界面侧归 25**。**MVP 阶段需要一个临时 HTML 实现**，否则这条 MVP 承诺在 Stage A 没有着陆点——**记为 OQ3。**

**X8 — 概念第 690 行的清单项「`lastSeenAt` 持久化 + 启动时调用离线函数」是本系统的验收基准。**

前半句是本系统（`session.lastSeenAt`），后半句是 R13 的契约（`src/main.ts`）。**✅ 覆盖。**

## Acceptance Criteria

**38 条，分 7 组。**〔Unit〕需要注入假的 `localStorage`（系统 1 的 F2 已写明「测试可注入小值」）；〔Integration〕需要真实系统 1；〔Manual〕需要人工确认。

### Group A — 会话标识（R4 / F1）

1. **GIVEN** 无存档，**WHEN** 首次启动，**THEN** `currentSessionId = 1`、`lastSeenAt = now`。〔Unit〕
2. **GIVEN** `lastSeenAt = T`、`currentSessionId = 5`，**WHEN** 30 秒后启动，**THEN** id 仍为 5，**不跑离线**。〔Unit〕
3. **GIVEN** 同上，**WHEN** 61 秒后启动，**THEN** id = 6 且 `elapsedFor18 = 61`。〔Unit〕
4. **GIVEN** 恰好 60 秒，**WHEN** 启动，**THEN** **不换 id、不跑离线**（`>` 而非 `≥`，E14）。〔Unit〕
5. **GIVEN** 系统时钟回拨 100,000 秒，**WHEN** 启动，**THEN** `absent = 0`、id 不变、`lastSeenAt` **不后退**。〔Unit〕（E4）
6. **GIVEN** 回拨后再过 61 秒真实时间，**WHEN** 启动，**THEN** `absent` 仍为 0（high-water mark 未越过）。〔Unit〕（F1 的告诫）
7. **GIVEN** 任意启动序列，**WHEN** 检查 `currentSessionId`，**THEN** 单调不减，且**一次启动最多 +1**。〔Unit〕

### Group B — 钳制（R5）

8. **GIVEN** 缺席 100,000 秒，**WHEN** 计算 `elapsedFor18`，**THEN** = 604,800。〔Unit〕
9. **GIVEN** 缺席 7 天（604,800），**WHEN** 计算，**THEN** = 604,800（不截断）。〔Unit〕
10. **GIVEN** 任意 `absent`，**WHEN** 计算，**THEN** `elapsedFor18 ≤ 604800` 且 `elapsedFor18 ≤ absent`。〔Unit〕

### Group C — 写入（R2 / R3 / R6 / R14）

11. **GIVEN** 一次 `save(slices, T)`，**WHEN** 检查 `meta.savedAt`，**THEN** 等于 `T`（整数秒）。〔Unit〕
12. **GIVEN** `savedAt = -1` 或 `1.5`，**WHEN** `save`，**THEN** 返回 `{ok:false, reason:'invalid-savedAt'}`。〔Unit〕
13. **GIVEN** 注入一个总是抛 `QuotaExceededError` 的 `setItem`，**WHEN** `save`，**THEN** 返回 `{ok:false, reason:'quota-exceeded', raw}`，且 **`raw` 非空**。〔Unit〕（E2）
14. **GIVEN** `setItem` 抛 `SecurityError`，**WHEN** `save`，**THEN** 返回 `reason:'storage-unavailable'`，**不是** `quota-exceeded`。〔Unit〕（R6）
15. **GIVEN** `encode` 返回 `ok:false`，**WHEN** `save`，**THEN** `setItem` **零次调用**，返回 `encode` 的 reason。〔Unit〕（E11）
16. **GIVEN** 玩家做一次「拆解 5 件」，**WHEN** 检查写入次数，**THEN** **恰 1 次** `setItem`。〔Integration〕（R3）
17. **GIVEN** 战斗 tick 运行 60 秒，**WHEN** 检查 `setItem`，**THEN** **零次调用**。〔Integration〕（R3）
18. **GIVEN** `save` 返回 `ok:true`，**WHEN** 立即读取存储，**THEN** 字节已在（无延迟批量写）。〔Unit〕（R14）

### Group D — 加载（R7 / R8 / E1 / E10）

19. **GIVEN** `load` → `loaded`，**WHEN** 渲染，**THEN** **无提示**。〔Unit〕
20. **GIVEN** `load` → `fresh`，**WHEN** 渲染，**THEN** **无提示**（不区分首次与驱逐）。〔Unit〕（R9 / E3）
21. **GIVEN** `load` → `salvaged`，**WHEN** 渲染，**THEN** 显示 `lost` 的**片名**（非「存档损坏」）+ 导出按钮。〔Unit〕（R7）
22. **GIVEN** `load` → `ok:false`，**WHEN** 渲染，**THEN** 显示 reason + 导出 + 重试，**且不进入游戏**。〔Unit〕
23. **GIVEN** 任何失败路径，**WHEN** 渲染，**THEN** 导出按钮**先于**提示文字出现（DOM 顺序）。〔UI〕（R8）
24. **GIVEN** `getItem` 抛异常，**WHEN** 启动，**THEN** 视同 `fresh`，**游戏仍启动**。〔Unit〕（E1）
25. **GIVEN** 导入一份合法存档，**WHEN** `import(bytes)` 成功，**THEN** 立即 `save()`，且下次启动读到新档。〔Integration〕（E10）
26. **GIVEN** 导入一份非法存档，**WHEN** `import(bytes)` 失败，**THEN** **现有存档未被覆盖**。〔Integration〕（E10）

### Group E — `session` 片（R10 / R11 / E7 / E8）

27. **GIVEN** 旧档 `session: {lastSeenAt: T}`，**WHEN** 加载，**THEN** 迁移为 `{currentSessionId:1, lastSeenAt:T, absenceSettled:true, autoOpenChests:true}`。〔Unit〕
28. **GIVEN** 旧档迁移后 `chests.queue` 非空，**WHEN** 启动，**THEN** **不重复开箱**（`absenceSettled` 已为真）。〔Integration〕（R10）
29. **GIVEN** `session` 片缺失，**WHEN** `make()`，**THEN** `lastSeenAt = 0`（**不是 `now`**）。〔Unit〕（E7）
30. **GIVEN** `make()` 的 `lastSeenAt = 0`，**WHEN** 计算 `absent`，**THEN** = 0，**不凭空生成缺席**。〔Unit〕
31. **GIVEN** `session.currentSessionId = 0`，**WHEN** `parse`，**THEN** 拒绝为 `slice-malformed`。〔Unit〕（E8）
32. **GIVEN** 21 完成屏 2，**WHEN** 检查 `absenceSettled`，**THEN** 为真且**已落盘**。〔Integration〕（R11）
33. **GIVEN** 屏 2 中途关闭，**WHEN** 下次启动，**THEN** `absenceSettled` 仍为假，面板重新显示。〔Integration〕（E13）

### Group F — 不越权（R1 / R13）

34. **GIVEN** 本系统源码，**WHEN** 搜索 `JSON.stringify` / `JSON.parse`，**THEN** **零处**（全部走系统 1）。〔Unit〕（R1）
35. **GIVEN** 本系统源码，**WHEN** 搜索 `bootstrap` / `main`，**THEN** 无启动组装函数。〔Unit〕（R13）
36. **GIVEN** 本系统源码，**WHEN** 检查 import，**THEN** **不 import** 系统 18 / 21。〔Unit〕（索引 C-3）
37. **GIVEN** 本系统源码，**WHEN** 搜索 `Date.now`，**THEN** 只在 `save`/启动的**入参构造**处出现，不在纯逻辑里。〔Unit〕（R2）

### Group G — 验收限制（如实记录）

38. **GIVEN** 本系统的 UI 部分，**WHEN** 检查布局、焦点顺序、屏幕阅读器语义，**THEN** 已由 `/ux-design` 复核并记录。**未复核 → NOT ASSESSED**。〔Manual〕（OQ4）



<!-- return-summary-panel.md -->
## Summary

本系统是**回归的第一屏**：玩家离开 8–24 小时后打开游戏，它用一次读得完的摘要说出「路走到哪、你不在时发生了什么、下一步该改什么」，然后**把宝箱逐箱点亮**。它是 Pillar 2 的证据屏——如果玩家看不出昨晚真的有人在走，整个「路自己会走」的契约就退化成一次登录奖励。

它只做三件事：**读**（18 的 `AbsenceOutcome`，含其中的 17 标量 `failedAxes`）、**说**（每个 `stopReason` 一句话、失败轴一句话带单位、essence 与层数两个数）、**开**（调 11 的 `openChest` 逐箱开，按 art bible 状态 5 的顺序逐池点亮，结束时给一行收尾标量）。

它**不**做：不算任何值（全部读上游）、不排版逐腿的机制注脚（那是 25 的表格）、不做物品列表（概念 625：面板给标量，不给列表）、不优化配装（anti-pillar）。

**它有一条贯穿全系统的硬约束：面板是仪表，不是奖状。** 概念 625 把「面板给标量」写成可测阈值 5；art bible 状态 5 把它写成「被记得」而不是「被奖励」。所以本系统**不能说「你变强了」**——它只能说「你走到了第几层、差多少、该改哪条轴」。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `offline-simulation, save-persistence, essence-and-dismantle, failure-diagnosis, chest-system, loot-and-auto-pickup, bag-cap`

## Detailed Design

### Core Rules

**R1 — 本系统不算任何值。它读、措辞、显示。**

```ts
present(outcome: AbsenceOutcome | null, queue: Chest[]) -> SummaryView
```

**签名里没有第三个 `diag` 参数。** 诊断标量已经**在 `AbsenceOutcome.failedAxes` 里**（18 的 X16，2026-12-12）——18 明文「21 的 `present()` 因此不再收第三个参数」。旧稿的 `present(outcome, queue, diag)` 造了两个来源（outcome 与 diag），二者冲突时无从裁决，**已删**。

- **不重算层数**：读 `outcome.floor` / `outcome.floorsAdvanced`。
- **不重算 essence**：读 `outcome.essenceGained`（13 的累加器产出，18 已累加）。
- **不重算差距**：读 `outcome.failedAxes.gap` 与 `.unit`（17 的 `scalar`；**缺口必须带 `unit`**，见 R3）。
- **不重算掉率**：`openChest` 返回什么就显示什么。

**唯一的「计算」是字符串选择**——那正是本系统存在的理由。

**R1a — `SummaryView` 是本系统唯一的公开契约（给 25）。**

```ts
interface SummaryView {
  floor: int;                          // outcome.floor，原样
  floorUnitLabel: string;              // 「层」
  stopSentence: string;                // R4 六句之一；非法值 → 原始字符串（E2）
  elapsedLabel: string | null;         // 「离开 8 小时」，由 outcome.elapsedUsed 换算（18 的 UI 约束）；null 时整段不出现
  essenceGained: int;                   // 原样，含 0
  bagDelta: int;                        // 原样；> 0 才渲染
  bagRowVisible: boolean;               // bagDelta > 0
  diagnosisRow: {
    axes: Leg[];                        // outcome.failedAxes.axes，有序
    axis: Leg | null;                   // 主轴
    gap: int | 'INFINITY';              // 主轴自己的缺口
    unit: Unit;                         // 'damage' | 'ms' | 'milli‰/s'——R3 格式化所需
    fromLastAbsence: boolean;           // true = 轴来自 16 的 lastFailureAxes（本次缺席零检验）
    renderedText: string;               // 「✕ 未通过：续航 —— 差 27」或「上次停在：…」
  } | null;                             // failedAxes 为 null → null（整行不出现）
  primaryButton: { label: string; chestCount: int } | null;  // queue 非空才非 null
  closeButton: { label: string };       // 永远存在（见 R7 / E1：空队列也要能出屏）
  sequence: {
    poolCount: int;
    sequenceMs: int;                    // F1；0 时不出现屏 2
  };
  closingScalar: {                      // 屏 2 收尾，F3 计算；只在屏 2 播放后填充
    openedCount: int;
    admittedCount: int;
    overflowedCount: int;
    essenceFromChests: int;
    renderedText: string;               // 「13 箱 · 3 件入包 · 10 件溢出 · +5 essence」
  } | null;
}
```

**为什么这个类型必须存在。** 它是 21 与 25 之间唯一的边界（25 未设计）；25 的工程师无从下笔，除非这里先有字段表。**这正是 `design/gdd/vue-panels.md` 不存在时、本系统仍能被独立评审的原因。**

> **`fromLastAbsence` 的来源。** 18 的 R7a：本次缺席零检验（第 6 晚起 `stalled`）时，`failedAxes` 来自 16 持久化的 `lastFailureAxes`。**没有这个标志，面板会在一个没打过的早晨印出「✕ 未通过」**——那是谎言。见 Dependencies 对 18 的义务（`〔BLOCKED〕`：18 尚未吐这个布尔）。

**R2 — 屏 1 是**三行 + 一个数字**，不是一张表。**

| 区 | 内容 | 硬性 |
|---|---|---|
| **① 读位置** | `floor` + `stopReason` 的一句话 + 「离开 N 小时」 | 必须都在；时长由 `outcome.elapsedUsed` 换算（18 的 UI 约束） |
| **② 读产出** | `essenceGained`；若 `bagDelta > 0` 加「背包 +N」 | essence 永远显示（0 也显示） |
| **③ 读诊断** | `outcome.failedAxes` 的 `axes` + `gap`（带 `unit`）的一句话 | **`failedAxes` 为 null 时整行不出现**（18 的 UI 约束） |

**三行是上限，不是目标。** **AC5** 钉住「信息行 ≤ 3」（不是旧稿误写的「12 条 AC 中的 AC9」——AC9 是「无物品名」）。概念 625 的阈值 5 是「标量，不是列表」，而一张四行的表已经是列表了。

> **`lossesAtStop` 落在 ① 里，不新增一行。** 18 的 UI 约束要求 `boss-lost` 句在 `lossesAtStop > 0` 时读作「第 N/5 次」。它折进停法句本身（`R4`），**不占第四行**——这样 5 连败的倒计时可见，而三行上限不被破坏。
>
> **`roomsDone` 落在 ① 里，不新增一行。** 18 说它是「给 21 的一次性读数（时间在半层用尽时报房间进度）」，但**不得单独作进度条**。折进层数：「第 11 层 · 第 6 间」。这让 60 s/场的早晨（18 的 F1：8 h 只走到第 11 层）不再被层数低报。

> **为什么 essence 为 0 也要显示。** 「0 essence」是一条信息（这次没攒到够拆的量）；**隐去它会让玩家以为面板漏了东西**，而面板的可信度是本系统唯一的资产（18 的 Game Feel 2）。而 `bagDelta = 0` 时**不显示**——那是常态，显示「背包 +0」是噪声。**两者的差别是：essence 是每次都该有的账，背包增量是偶发事件。**
>
> **屏 1 的 essence 是战斗掉落，不含宝箱。** 这是 18 的 F5 定义（`essenceGained = Σ applyOverflow(…drops_i…)`，只计战斗流）。屏 2 开箱的溢出是**另一笔**，由屏 2 的收尾标量（R5a / F3）呈现——**两者不合并、不互相抵消**。

**R3 — 诊断行说轴与差距（带单位），不说建议、不说比较。**

```
合法：「未通过：防御 —— 差 27」        （unit = damage）
合法：「未通过：续航 —— 差 12.9 ‰/s」   （unit = milli‰/s）
合法：「未通过：输出 —— 差 2.4 s」       （unit = ms）
合法：「未通过：输出、续航」（多轴时只点名，不印跨单位数字）
禁止：「你需要更多破甲」（建议）
禁止：「比上次好」（比较）
禁止：「你变强了」（评价）
```

**缺口必须带 `unit`，且数字永远属于被点名的轴。** 17 的 F4 / AC34 明令「缺口被消费时**必须带上 `unit`**」——`gap` 在 `survival` 腿是伤害、`heal` 腿是 milli‰/s、`ttk` 腿是毫秒，**没有单位的「差 27」在 heal/ttk 腿上是不可读的**。17 自己的例子是 `gap = 12916, unit = 'milli‰/s'`。

**按单位格式化：**

| `unit` | 印法 |
|---|---|
| `'damage'` | 整数原样（「差 27」） |
| `'ms'` | 毫秒转秒，保留一位小数（「差 2.4 s」） |
| `'milli‰/s'` | 千分比转 ‰/s，保留一位小数（「差 12.9 ‰/s」） |
| `'INFINITY'`（哨兵，见 E5） | 「打不死」/「无法击杀」，不印数字 |

**多轴（`axes.length > 1`）时只点名轴、不印数**——因为主轴与次轴可能不同单位，印在一起就是 17 警告的「点名一条轴、印出另一条轴的数」。

**禁止建议**是 anti-pillar 的直接要求（「队伍可以自己战斗，不能自己决定」）。**禁止比较**是 Pillar 6 的直接要求：一个说「比上次好」的面板把「等待」变成了「进步」。

**禁止评价**（「变强了」/「不错」）是 art bible 状态 4 的「仪器不愤怒」——**仪器也不祝贺。**

**R4 — `stopReason` 六值各一句，且句子必须不同。停法句按 `lossesAtStop` 与 `STALL_THRESHOLD` 参数化。**

| `stopReason` | 句子（中文定稿） |
|---|---|
| `floor-cap` | 通关了。路走完了。 |
| `boss-lost` | 停在 Boss 前。**（`lossesAtStop > 0` 时 →「停在 Boss 前——第 N/{STALL_THRESHOLD} 次没过。」）** |
| `stalled` | 卡住了——连续 {STALL_THRESHOLD} 次没过同一个 Boss。 |
| `check-budget` | 这次的检验用完了，下次继续。 |
| `time-expired` | 时间用完了，路还在走。 |
| `no-submitted-build` | 停在 Boss 前——你还没提交过配装。 |

**`{STALL_THRESHOLD}` 是注入值，不是字面量。** `STALL_THRESHOLD` 在系统 16 是可调旋钮（安全范围 **3–8**，registry `output_range: [3,8]`）。**旧稿写死「连续五次」是错的**——若 16 把它调成 3，面板就在撒谎。21 把它作为**显示依赖**读入（见 Tuning Knobs）。

**六句必须两两不同**（AC11）。这不是排版洁癖：若 `stalled` 与 `boss-lost` 共用一句，玩家会以为「再挂一晚就好」，而那正是 Pillar 2 要防的误解。**`lossesAtStop` 的「第 N/5 次」折进 `boss-lost` 句**，让 5 连败倒计时可见（18 的 UI 约束）而不新增第四行。

> **`no-submitted-build` 的句子是本系统最重要的一句。** 系统 8 的 E3 说它是**每个新档的必经路径**，而「那不是判断，是谜题」。**本系统就是解开那个谜题的地方**——所以这句话必须明确说「你还没提交过」，而不是「你失败了」。

**R5 — 屏 2 由 21 驱动开箱，逐箱点亮。**

```ts
for chest of queue (oldest → newest):          # 数组序即创建序（F2）
    { items } = openChest(chest, chest.lootBand, floor)   # 纯函数，不推进 cursor（11 F3）
    for item of items:
        { bag, admitted, overflowed } = admit(bag, item)   # 19；逐件
    if any overflowed:
        { essence, remainder } = applyOverflow(essence, n, provenance)  # 13；按事件调一次
    consumeChests(chests, 1)                   # 11——〔BLOCKED：11 无此写者，见 X5b〕
    点亮该箱的光池
```

**21 只调 11 的 `openChest`，从不直调 9 的 `dropOne`。** `openChest`（11 F3）内部走系统 9 的 `dropOne` 路径；21 不感知物品形状（与 17/25 的分工一致）。旧稿伪码 `dropOne(items) → admit(19) → 溢出 → 13` 不是任何真实签名（9 的是 `dropOne(seed, eventId, lootBand, floorIndex)`，19 的是 `admit(bag, item)`），**已删**。

**溢出按事件调一次 13，不逐件。** 19 的 `admit` 只返回 `{admitted, overflowed}` 计数；13 的 `overflowYield(acc, n)` 接收件数 `n`、返回增量与余数（19 的 F1、13 的 R2）。逐件调 13 会重复计 `floor(n/200)`。

**`lootBand` 用宝箱产出时的那个（`chest.lootBand`），不是当前的。** 见 E12——而 `chest.lootBand` 字段当前**不存在**（〔BLOCKED：X5，11 未存它〕）。在 11 修好前，R5 的行为退化为「用当前 band」，这是 Pillar 6 的已知洞。

**顺序：从旧到新，最稀有的最后。** art bible 状态 5 的原话：「队列从左到右逐池点亮，最稀有的最后——玩家读到的是『我离开了多久，换来了什么顺序』」。

**为什么 21 开而不是 18 开**（用户裁定 2026-12-10）：18 若在缺席结束时开完，序列在面板出现前就消失了。**11 的 `eventId` 在累积时分配、`openChest` 用纯函数 `nextUint32`，所以谁开、何时开都不改变任何随机值**——这是一个**纯显示层的转移**。

**R5a — 屏 2 结束时给一行收尾标量。**

序列走完后，屏 2 显示一行：

```
13 箱 · 3 件入包 · 10 件溢出 · +5 essence
```

```
closingScalar = {
  openedCount     = 已开的箱数
  admittedCount   = Σ admit(item).admitted      # 进包的件数
  overflowedCount = Σ admit(item).overflowed    # 溢出的件数
  essenceFromChests = Σ applyOverflow(...).essence  # 由开箱溢出产出的 essence
}
```

**为什么必须有这一行。** 缺席把背包填满（18 的 F5），屏 2 开箱的多数物品走 19 的溢出通道、经 13 记入 essence——**而屏 1 的 `essenceGained` 不含这笔**（它是战斗掉落）。**没有收尾行，玩家看到 13 个池亮起、钱包变了、却不知道变了多少**，而 R2 说面板的可信度是本系统唯一的资产。**这一行是标量，不是物品列表**（概念 625 允许：「essence + 层数 + 失败的轴」之外的计数仍是标量）。

> **只显示合计，不显示逐箱。** `100 箱 · 3 件 · 97 溢出 · +48 essence` 仍是三四个整数，不是清单。**`overflowedCount` 就是 19 说「21 显示溢出件数」的那条义务的落地**（19:148/295）。

**R6 — 开箱是原子的：一箱要么全开，要么不开。**

若中途 `RangeError('rng-cursor-exhausted')` 或任何异常，**已开的箱保留、未开的不动**，队列截断到未开的位置（`consumeChests` 只对已开箱生效）。**不回滚已开的箱**——那会让「已经看到的东西又消失」，违反 Pillar 1（不死，只退）的承诺。

> **箱内原子性也适用。** 一个 3 件箱里若第 2 件 `admit` 抛（不该发生，但 R6 不能假设），**该箱视为未完整开**：已 admit 的物品保留、箱子**不**从队列移除（`consumeChests` 不调）——否则未开的第 3 件永远消失。这与「一箱要么全开、要么不开」的严格读法不同：**它是「已进包的保留，箱留在队列」、「不回滚」优先于「整箱原子」**，因为 Pillar 1 高于便利。

**R7 — 面板每次缺席至多出现一次，且屏 2 不能跳过（可加速）。**

缺席结束后的**第一次启动**显示。玩家**可以关掉屏 1**，但关闭的行为取决于队列是否为空——**这是本系统唯一的出口规则，GDD 说了算**（用户裁定 2026-12-14，覆盖 `design/ux/return-summary.md` 的 Esc 直回世界层）：

| 屏 | 队列非空 | 队列为空 |
|---|---|---|
| **屏 1 · 关闭 / Esc / 按钮** | **进屏 2**（开始开箱） | **回世界层**（`absenceSettled` 置真） |
| **屏 2 · Esc** | 无效果（序列一旦开始要走完） | — |

**空队列时按钮文案是「关闭」，不是「开箱」。** 旧稿「按钮仅在 `queue.length > 0` 时显示」会让空队列的屏 **变成一块完全静止、零可交互元素、触屏无 Esc 的死屏**——出不去。改：**按钮永远存在，文案随队列变化**（`primaryButton` 与 `closeButton` 至少有一个可点）。

**屏 2 的序列一旦开始就要走完**——不能跳过。跳过一个光池序列等于把「你离开了多久」这件事删掉。

> **但屏 2 必须可加速。** 见 R9：点一下加速，再点一下全开。**「可加速」不是「可跳过」**——加速仍然看见顺序，跳过就看不见了。

**R8 — 零运动，除屏 2 的光池。**

屏 1 **进入时不运动**：无滑动、无数值滚动、无呼吸/循环。art bible 状态 4：「全游戏唯一零运动的状态」。（**一次性 120–160 ms 的挂载淡入允许**——§7.1 明说面板出现/消失用一次性过渡；禁止的是持续运动与循环，见 UX 规范的 Transition 表。）

屏 2 **只有光池在动**：光量累积、按序点亮。**无粒子爆发、无屏幕抖动、无音效冲击**（art bible 状态 4 的「无满屏红、无抖动、无音效掩盖文字」在状态 5 同样适用——状态 5 是暖，不是爆炸）。

> **减弱动效（`prefers-reduced-motion`）。** 屏 1 不变（本就零持续运动）。屏 2 **保留序列**（顺序是语义，不是装饰），但**去掉亮度渐变**，改为 120 ms 硬切换。**减去的是过渡，不是序列**——见 `design/ux/return-summary.md` 的 reduced-motion 一节，21 照此执行。

**R9 — 序列时长有上限，且玩家可控。**

```
序列总时长 = min(Σ perChestMs, SEQUENCE_CAP_MS)      SEQUENCE_CAP_MS = 6000
```

- **默认每箱 450 ms**，30 箱 = 13.5 s → **被压到 6 s**。
- **点一下 → 加速到 2×**；再点一下 → 全部立即点亮（但**仍然按顺序**，见下）。
- **30 箱的缺席不该让玩家等 13.5 秒**，但**也不该让序列消失在 0.5 秒里**（那等于没看见顺序）。

**加速时序的精确定义（旧稿没定义，AC24 因此不可测）：**

```
加速状态 = { phase: 'playing' | 'instant', startedAt, remainingMs, litCount }

点击 1 次：remainingMs ← remainingMs / 2          # 剩余时长减半，不是整体重算
           此后每个未亮的池间隔 = perChestMs / 2
点击 2 次：phase ← 'instant'
           剩余池每帧点亮 1 个（≈16.7 ms/池），仍然从旧到新
```

- **点击窗口：序列开始到结束全程合法**（含挂载淡入的 120–160 ms 内）。
- **已亮的池不动**（玩家看过的不消失）。
- **「总时长减半」指从点击那一刻起的剩余时长减半**——若在序列中途点，整体时长不是原时长的一半，AC24 必须按「剩余」措辞测。
- **第二次点击不给「0 帧全亮」**：30 池若压进一帧，等于 R9 自己反对的「消失在 0.5 秒里」。改为**每帧 1 池**，30 池约 0.5 s——顺序仍可见。

> **6 秒这个数是本系统唯一真正的时间选择**，它来自概念第 24 行：**日常回归会话是 5–15 分钟**。6 秒约占 5 分钟会话的 2%——足够被看见，不足以让人烦躁。见 OQ3。

**R10 — 本系统不写存档。**

它读 `AbsenceOutcome`、读 `chests.queue`。开箱的写入经 **11 与 19 的纯函数**（它们是各自片的写者），本系统只调用、不赋值。

**具体地**：`chests.queue` 的缩短由 11 的 `consumeChests` 执行；`bag` 由 19 的 `admit` 执行；`essence` 由 13 执行。**本系统在任何时刻的返回值里都不含 `GameState` 字段的直接赋值。** 21 返回的是 `SummaryView`（R1a），一个只读视图——它交给 25 渲染，不含状态。

> **但 21 仍是启动路径上唯一的写入触发器。** 它调 11/19/13 的写者确实改变 `GameState`。**边界不是「21 不改变状态」，而是「21 从不直接赋值 `GameState` 字段——改变只经纯写者的返回值」**（UX 规范的「架构关注点」已 flag：谁触发 `save()` 归 gap 事务，见 X9）。

**R11 — 面板永不重复显示同一次缺席。**

`session.absenceSettled`（**已落地**，系统 20 的 R10/R11 定义了它；**不是旧稿说的「未落地」**）是判据：屏 2 结束（或空队列时屏 1 关闭）后置真并落盘，下次启动看到真就不显示面板。**否则玩家重开游戏会反复看到同一次缺席的奖励**——而这同时会**重复开箱**：第二次进入屏 2 时队列已空，但若队列有残留（R6 的中断情形），会重复发放。

> **已读标记在屏 2 结束（或空队列直接关闭）时置位，不在屏 1 结束时。** 见 E9：中途关闭会丢掉没开的箱，所以标记不能提前。这与 20 的 R11 一致。

> **〔BLOCKED：X2 复位钩子缺失〕** 20 从未在新缺席开始时把 `absenceSettled` 置回 `false`（全仓搜索无匹配；20 的 R4 只推进 `currentSessionId`）。**迁移后它恒为 `true`，面板永不出现。** 修法：20 的 R11 补「检测到新缺席 → `absenceSettled = false`」。**这是 20 的缺陷，21 记录并依赖它。**

**R12 — 面板不显示物品列表。**

开箱后不列出「你拿到了：破旧的护腕 ×3」。**概念 625 原话：「面板给的是标量，不是物品列表」。**

物品可见的地方是**背包**（25 的面板）与**地面光池**（24 的渲染）。**本系统只显示数量和顺序，不显示清单。**

> **这条和 art bible 状态 5 不冲突。** 状态 5 说「点亮顺序」是承载元素——**顺序是时间的形状，不是物品的名字**。玩家看到 7 个池亮起来，不需要知道每个池里是什么。

### States and Transitions

**本系统没有持久状态**（R10），只有一次会话内的两个屏。

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| 启动（有缺席） | 18 返回非 null `outcome`，且 `absenceSettled` 为假 | **屏 1** | 读 `outcome`，零写入 |
| 启动（`outcome = null`） | 玩家关闭了离线推进 | **世界层** | 无面板；21 不被调用（E4） |
| 启动（`outcome` 已读） | `absenceSettled` 为真 | **世界层** | 无面板；不重复开箱 |
| 屏 1 | 关闭 / Esc / 按钮，且 `queue` 非空 | **屏 2** | 开始逐箱开箱 |
| 屏 1 | 关闭 / Esc / 按钮，且 `queue` 为空 | **世界层** | `absenceSettled` 置真并落盘（E1） |
| 屏 2 | 序列结束 | **世界层** | `chests.queue` 已清空；`absenceSettled` 置真并落盘 |
| 屏 2 | 中断（异常） | **世界层** | 队列截断到未开位置（R6）；`absenceSettled` 置真 |

**不变式**：屏 1 **必先于**屏 2；屏 2 的每箱恰开一次；**面板出现的次数 ≤ 1 次每缺席**（R11）；**每个可达状态至少有一个可交互出口**（空队列也不例外，见 R7）。

> **「缺席但队列为空」会发生吗？** 会——一次 8 h 缺席若 `CHEST_INTERVAL_S = 2160` 没跨过整点边界（极短缺席，如 30 分钟），队列可能已有旧箱。**屏 2 显示队列里所有箱，不只是本次缺席产的**——因为队列不解 30 箱上限、永不扣减（11 R1）。**旧箱也是玩家的箱**，丢掉它们违反 Pillar 1。

### Interactions with Other Systems

| 系统 | 硬/软 | 本系统读/调什么 | 双向一致? |
|---|---|---|---|
| **18** offline-simulation | **硬** | `AbsenceOutcome` 全 10 字段（floor/stopReason/essenceGained/bagDelta/failedAxes/elapsedUsed/roomsDone/lossesAtStop/floorsAdvanced/overflowCount）；`null` 语义 | ✅ 18 已列本系统为下游；⚠ 缺 `axesFromLastAbsence` 标志——见 X10 |
| **17** failure-diagnosis | **硬** | **仅** `axes` / `axis` / `gap` / `unit`（不读 `notes`） | ✅ 17 第 655 行已声明 |
| **20** save-persistence | **硬** | `session.absenceSettled`（R11）、`session.autoOpenChests`（E11） | ⚠ 20 已列本系统为下游；⚠ `absenceSettled` 复位钩子缺失——见 X2 |
| **1** state-envelope | **软** | 无直接接口；`Chest` 若加字段需走它的迁移链（经 11/20） | ⚠ 间接——见 X5 / X5b |
| **11** chest-system | **硬** | `openChest(chest, chest.lootBand, floor)`；`consumeChests(chests, n)`（**不存在**）；`chests.queue` 形状 | ⚠ 见 X3 / X5 / X5b / X6 |
| **9** loot-and-auto-pickup | **硬（经 11 间接）** | `openChest` 内部的 `dropOne` 产物——**21 不直调 9** | ✅ 经 11 |
| **19** bag-cap | **硬** | `admit(bag, item)`（逐件）、溢出计数 | ✅ |
| **13** essence-and-dismantle | **硬** | `applyOverflow(essence, n, provenance)`（按事件一次） | ✅ |
| **25** vue-panels | **硬（下游）** | 本系统的 `SummaryView`（R1a）、序列事件、收尾标量 | ❌ 未设计 |

**本系统要求上游做的**：

| 义务 | 若不履行 |
|---|---|
| 18 的 `stopReason` 恒在六值内 | 第 7 个值出现时面板没有句子（E2） |
| 17 的 `gap` 带 `unit` | 「差 27」在 heal/ttk 腿上不可读（R3 / AC34） |
| 11 的 `openChest` 是纯函数、`eventId` 在累积时分配 | 开箱顺序影响产出（R5 失效） |
| 11 的 `Chest` 记 `lootBand`（产出时） | band 漂移，Pillar 6 闸门被绕过（E12 / X5） |
| 11 提供 `consumeChests(chests, n)` 写者 | 重复进入屏 2 重复开箱（R5 / X5b） |
| 20 在新缺席开始时把 `absenceSettled` 置回 `false` | 面板永不出现（R11 / X2） |
| 18 吐 `axesFromLastAbsence` 布尔 | 没打过的早晨印「✕ 未通过」（X10） |

**本系统明确不做**：不算任何值（R1）、不建议配装（R3）、不比较历史（R3）、不给物品列表（R12）、不做逐腿注脚表（那是 25）、不写存档（R10）、不做缺席过程动画（18 的 Game Feel 3）。

## Formulas

**本系统的全部「数学」只有三个公式，且都不是平衡数值——它们是时序、集合运算与收尾计数。** 所有平衡数值在上游（18 的锚点、13 的 essence、17 的 gap），本系统一个都不重算（R1）。

### F1 — 序列时长与每箱间隔

The sequence-timing formula is defined as:

```
sequenceMs(n)     = 0                                     if n = 0   # E1：不进屏 2
sequenceMs(n)     = min(n × PER_CHEST_MS, SEQUENCE_CAP_MS) if n ≥ 1
perChestMs(n)     = 0                                     if n = 0
perChestMs(n)     = floor(sequenceMs(n) / n)              if n ≥ 1
lastChestMs(n)    = sequenceMs(n) − (n − 1) × perChestMs(n)           # 末区间（见下）
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `n` | int | 0 – 30 | `chests.queue.length`（11 的 `CHEST_CAP = 30`）；**n = 0 走 E1** |
| `PER_CHEST_MS` | int | **450** | 本系统 |
| `SEQUENCE_CAP_MS` | int | **6000** | 本系统 |
| `sequenceMs` | int | 0, 或 450 – 6000 | calculated |
| `perChestMs` | int | 0, 或 200 – 450 | calculated（n ≥ 1 时） |
| `lastChestMs` | int | 0, 或 perChestMs … perChestMs+29 | calculated（末区间，**不是**「余数」） |

**Output Range:** `n = 0 → sequenceMs = perChestMs = 0`（无屏 2）；`n ≥ 1 → sequenceMs ∈ [450, 6000]`、`perChestMs ∈ [200, 450]`。

> **旧稿的三处错已修。** (1) 变量表写 `n ∈ 0–30` 而公式 `sequenceMs/n` 在 n = 0 除零——现给 n = 0 显式分支。(2) 旧不变量 `Σ perChestMs + lastChestExtraMs = sequenceMs` **按字面（n 项和）是假的**：n = 14 得 14×428 + 436 = 6028 ≠ 6000；**正确的不变量对 n−1 个区间成立**：`(n−1)×perChestMs + lastChestMs = sequenceMs`（13×428 + 436 = 6000 ✓；12×450 + 450 = 5850 ✓）。(3) 变量名 `lastChestExtraMs` 名不副实——它装的是**整个末区间**（n = 14 是 436 ms，其中「多出 perChestMs 的部分」只有 8 ms；n = 29 时多出 26 ms），故改名 `lastChestMs`。

**Example（Python 全复算 2026-12-14）：**

| n | `n × 450` | `sequenceMs` | `perChestMs` | `lastChestMs` |
|---|---|---|---|---|
| 1 | 450 | 450 | 450 | 450 |
| 7 | 3,150 | 3,150 | 450 | 450 |
| 13 | 5,850 | 5,850 | **450**（未触顶） | 450 |
| **14** | 6,300 | **6,000** | 428（触顶） | **436**（多 8） |
| 20 | 9,000 | 6,000 | 300 | 300 |
| 29 | 13,050 | 6,000 | 206 | **232**（多 26） |
| 30 | 13,500 | 6,000 | **200** | 200 |

**Invariants:** `sequenceMs ≤ SEQUENCE_CAP_MS`；`perChestMs` 对 n ∈ [1,30] 单调不增（13→14：450→428；29→30：206→200）；**`(n−1) × perChestMs + lastChestMs = sequenceMs` 恒等**（n ≥ 1）；`perChestMs(13) = PER_CHEST_MS`（**14 箱是压缩拐点**）。

> **`n = 14` 是「未触顶」与「触顶」的分界，而它的单位是**箱**不是小时**。** 8 h 缺席产 **13 箱**（28,800 / 2,160 = 13 余 720 s），落在拐点下方最后一格——每箱完整 450 ms（5,850 ms）。**压缩第一次出现是 n = 14 = 8.4 h**（14 × 2,160 s = 30,240 s），**不是旧稿说的「12 h 以上」**；**30 箱封顶在 18 h**（30 × 2,160 s = 64,800 s = 64800/3600），**不是旧稿说的「24 h 起」**（12 h 是 20 箱，早于封顶）。
>
> **`PER_CHEST_MS` 的安全上界是 461，不是 500。** 首次压缩发生在**第一个**满足 `13 × PER > 6,000` 的值：13 × 461 = 5,993（不压缩），13 × 462 = 6,006（压缩）。所以安全范围是 **300–461**，461 是「8 h 缺席仍不被压缩」的最大值。旧稿（与 registry 第 1589 行）写「500」是取了一个**早已压缩**的值。
>
> **余数补给末池的理由（改名后的精确定义）**：`6000 / 14 = 428.57`，向下取整 428，前 13 个区间共 5,564 ms，末池需补到 6,000——**末区间 436 ms**（比常区间多 8 ms）。补在末池而非摊派，是因为**至多 n−1 ms、且末池是最后被看到的那池**——多给它不超过 29 ms 没有坏处。

### F2 — 光池点亮顺序

The lighting-order formula is defined as:

```
order = queue                                  # 数组序即创建序（append-only，见下）
interval[k]  = perChestMs      for k < n−1     # 前 n−1 个区间等长
interval[n−1] = lastChestMs                    # 末区间吸收余数
revealTime[0] = 0
revealTime[i] = revealTime[i−1] + interval[i−1]
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `order` | `Chest[]` | `chests.queue` 原数组 | 11 的 `queue`：**append-only、永不扣减、截断只砍前缀**（11 R1 / E6） |
| `poolGapMs` | int | **0** | 本系统（相邻池**不重叠**，见 art bible §2.3 状态 5） |

**Output Range:** `revealTime[i]` 严格递增；**末池在 `revealTime[n−1] = (n−1) × perChestMs` 时刻点亮，保持到 `sequenceMs`**（差 `lastChestMs − perChestMs` 到末池自己点完）。

> **旧稿的「最后一个池在 `sequenceMs` 时刻点亮」是错的**——它在 `(n−1)·perChestMs` 点亮（n = 7 是 2,700，不是 3,150；n = 14 是 5,564，不是 6,000），旧稿自己的 n = 7 例子已自证。**已改。**

**Example:** `n = 7` → 池在 `450 × i` ms 点亮：0 / 450 / 900 / 1,350 / 1,800 / 2,250 / 2,700 ms；末池保持到 3,150 ms 序列结束。

**Invariants:** `revealTime` 严格单调；**数组序 = 创建序**（见下）——**没有 `createdAtSec` 这个字段**。

> **排序键不是 `createdAtSec`——那个字段不存在。** 旧稿 F2 按 `(chest.createdAtSec, chestIndex)` 排序，但系统 11 的 `Chest = { eventId, tier }`（chest-system.md:156）**根本没有 `createdAtSec`**，`chestIndex` 也不是字段。队列是 append-only（11 第 80 行「永不丢失、永不扣减」），手动乱序开箱只留**子序列**、中断只砍**前缀**——所以**数组下标本就是创建序**，那个「排序」是掩盖缺字段的空操作。**已删，改为直接用数组序**。若将来 11 给 `Chest` 加稳定的创建序键（如 `eventId` 单调递增），可显式 `sort by eventId`，与数组序等价。
>
> **「最稀有的最后」是概率成立，不是保证（OQ1）。** 系统 11 的 `tier` 在累积时由 `weightedPick` 抽定，**与创建时间无关**——严格按时间序**并不保证**最后的池最稀有。**本系统当前实现为严格时间序**（「我离开了多久」那条语义更重要），并与 OQ1 的「选项 A」一致。**art bible 的字面「最稀有的最后」待裁定，不改实现。**

### F3 — 收尾标量

The closing-scalar formula is defined as:

```
closingScalar = {
  openedCount       = 本次屏 2 成功开箱的箱数
  admittedCount     = Σ_{box} Σ_{item} admit(item).admitted
  overflowedCount   = Σ_{box} Σ_{item} admit(item).overflowed
  essenceFromChests = Σ_{box} applyOverflow(essence, overflowedInBox, provenance).essence
}
```

**Variables:**

| Variable | Type | Value | Source |
|---|---|---|---|
| `openedCount` | int | 0 – 30 | 本次屏 2 实际开的箱（中断则 < 队列长度） |
| `admittedCount` | int | 0 – 3·openedCount | 19 的 `admit` 逐件 |
| `overflowedCount` | int | 0 – 3·openedCount | 19 的 `admit` 逐件 |
| `essenceFromChests` | int | ≥ 0 | 13 的 `applyOverflow`（**开箱流**，与 `essenceGained` 的战斗流分开） |

**Output Range:** 四个计数均 ≥ 0；`admittedCount + overflowedCount = Σ 箱内件数`（19 F1 守恒）。
**Invariant:** **`essenceFromChests` 与 `outcome.essenceGained` 是两个独立的累加器实例**——前者是开箱溢出，后者是战斗溢出（18 的 F5）。**不合并、不比较。**

> **这一行是 R5a 的落地，也是「面板可信度」的补丁。** 旧稿没有它：屏 1 显示 `essenceGained`（战斗），屏 2 开箱把溢出记入 essence 却不显示——玩家看到钱包变了、不知道变了多少。概念 625 允许这个标量（「essence + 层数 + 失败的轴」之外的计数仍是标量，不是物品列表）。

## Dependencies

### 上游（9 个，全部已设计）

| 系统 | 硬/软 | 本系统读/调什么 | 状态 |
|---|---|---|---|
| **18** offline-simulation | **硬** | `AbsenceOutcome` 全 **10** 字段；`null` 语义 | ✅；⚠ 缺 `axesFromLastAbsence` 布尔（X10） |
| **17** failure-diagnosis | **硬** | **仅** `axes` / `axis` / `gap` / `unit`（其 F4 明令不读 `notes`） | ✅ 17 第 655 行已声明 |
| **20** save-persistence | **硬** | `session.absenceSettled`、`session.autoOpenChests` | ✅ 已设计；⚠ `absenceSettled` 复位钩子缺失（X2） |
| **1** state-envelope | **软** | 无直接接口；`Chest` 加字段需走它（经 11/20） | ⚠ 间接（X5 / X5b） |
| **11** chest-system | **硬** | `openChest(chest, chest.lootBand, floor)`；`consumeChests(chests, n)`（**不存在**）；`chests.queue` 形状 | ⚠ X3 / X5 / X5b / X6 |
| **9** loot-and-auto-pickup | **硬（经 11 间接）** | `openChest` 内部的 `dropOne`；**21 不直调 9** | ✅ |
| **19** bag-cap | **硬** | `admit(bag, item)`（逐件）、溢出计数 | ✅ |
| **13** essence-and-dismantle | **硬** | `applyOverflow(essence, n, provenance)`（按事件一次） | ✅ |
| **25** vue-panels | **硬（下游）** | `SummaryView`（R1a）、序列事件、收尾标量 | ❌ 未设计 |

### 下游（1 个，未设计）

| 系统 | 读什么 |
|---|---|
| **25** vue-panels | `SummaryView`、序列事件（逐池点亮）、收尾标量、逐腿注脚表（**不归 21**，见 17 的 F4） |

### 本系统要求上游履行的义务

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **18** | `stopReason` 恒在六值闭集 | 第七条值没有句子（E2） |
| **18** | `failedAxes` 是完整 `DiagnosisScalar`（含 `axis` 与 `unit`） | 「差 27」在 heal/ttk 腿不可读（R3 / X16） |
| **18** | 吐 `axesFromLastAbsence` 布尔（本次缺席是否零检验） | 没打过的早晨印「✕ 未通过」（X10） |
| **17** | `gap` 用 `'INFINITY'` 哨兵并带 `unit` | 显示 `Infinity` 或跨单位误读（E5 / R3） |
| **11** | `openChest` 是纯函数（`nextUint32`），`eventId` 在累积时分配 | **顺序影响产出**，R5 的前提失效（X3） |
| **11** | `Chest` 记录产出时的 `lootBand` | band 漂移，Pillar 6 的闸门被绕过（X5 / E12） |
| **11** | 提供 `consumeChests(chests, n)` 写者（取走已开箱） | 重复进入屏 2 重复开箱（X5b / E9） |
| **20** | 在新缺席开始时把 `absenceSettled` 置回 `false` | 面板永不出现（X2） |
| **1** | `Chest` 加字段时走迁移链 | 旧档的箱缺 band（经 11/20，间接） |

### 本系统承诺给上游的

| 系统 | 承诺 |
|---|---|
| **18** | 只读 `AbsenceOutcome`，**从不修改它**；`failedAxes` 为 null 时不显示诊断行 |
| **17** | 只读 `axes` / `axis` / `gap` / `unit`，**不读 `notes`**——注脚表归 25 |
| **20** | 只读 `absenceSettled` / `autoOpenChests`，**不自己造会话状态** |
| **11** | 逐箱调 `openChest` 一次，按**数组序**（旧→新），**不重排、不跳过**；调 `consumeChests` 取走已开箱 |
| **19** | 逐件调 `admit`，只读 `admitted` / `overflowed` |
| **13** | 溢出不重算，只调 `applyOverflow`（唯一写者是 13，**21 也不写**） |

## Tuning Knobs

**本系统只有四个旋钮：三个时序、一个显示依赖；没有一个是平衡数值。** 这是刻意的：一个面板若能调的东西是数值，它就开始影响游戏平衡，而 Pillar 6 的闸门必须在上游。

| 旋钮 | 值 | 安全范围 | 调大 | 调小 |
|---|---|---|---|---|
| `PER_CHEST_MS` | **450** | **300 – 461** | **462 起 8 h 缺席（13 箱）触顶**（13×462=6,006>6,000），常态缺席开始被压缩 | 低于 300 时 13 箱只用 3.9 s，「顺序」读不出来 |
| `SEQUENCE_CAP_MS` | **6000** | 4000 – 10000 | 超过 10 s 与「5–15 分钟日常回归」不成比例 | 低于 4 s 时 30 箱每箱 133 ms，等于没有序列 |
| `ACCELERATE_MULTIPLIER` | **2×** | 固定 2 | — | — |
| **`STALL_THRESHOLD`**（**显示依赖，非本系统旋钮**） | **5** | 3 – 8（系统 16） | `stalled` 句的「连续 N 次」随之变 | 同上；**21 只读它拼句，不拥有它** |

**`PER_CHEST_MS` 的安全上界是 461，不是 500。** 首次压缩发生在**第一个**满足 `13 × PER > 6,000` 的值：13 × 461 = 5,993（不压缩），13 × 462 = 6,006（压缩）。**旧稿写「500」错**——那是早已压缩的值；registry 第 1589 行同错，**应改为 300–461**。

**`STALL_THRESHOLD` 为什么在这个表里：** R4 的 `stalled` 句写「连续 {STALL_THRESHOLD} 次」，`boss-lost` 句写「第 N/{STALL_THRESHOLD} 次」。**若 16 把它调成 3，面板必须跟着说 3**——所以 21 把它作为**注入的显示值**读取，不在句子里写死「五次」。

**不动的量**：

| 量 | 值 | 为什么不是旋钮 |
|---|---|---|
| `CHEST_CAP` | 30 | 系统 11 |
| `CHEST_INTERVAL_S` | 2160 | 系统 11 |
| 面板出现次数 | 1 / 缺席 | R11，是定义不是参数 |
| 三行结构 | 3 | R2，是定义不是参数 |

## Cross-References

**X1 — 18 的 R9 已改：开箱从 18 移到 21。**（本会话，2026-12-10）

18 原写「缺席结束一次性自动开箱」，改后「只累积，开箱归 21」。**已同步 18 的 R8/UI 约束/Group F 的 AC24–26/X8/下游表。** ✅ 双向一致。

**X2 — 「本次缺席已结算」标记：已落地，但复位钩子缺失。**

`session.absenceSettled` 与 `session.autoOpenChests` **都已存在于系统 20**（save-persistence.md 的 R10，S 片 v2，迁移默认 `true`）。**旧稿称「未落地」是错的**——它们落地了。**缺的是复位**：全仓没有任何一处在新缺席开始时把 `absenceSettled` 置回 `false`（20 的 R4 只推进 `currentSessionId`），所以迁移后它恒为 `true`，面板永不出现。

**归属**：系统 20 的 R11 补「检测到新缺席 → `absenceSettled = false`」。**21 只读、只在其结束时置真，不拥有复位。**

**X3 — 系统 11 自身有两套矛盾的 RNG 模型（本会话发现）。**

| 位置 | 写法 | 顺序相关? |
|---|---|---|
| 11 R4（第 101 行） | `dropOne(rngState, lootBand, floor)` **推进 cursor** | **是** — 点击顺序改变后续所有掉落 |
| 11 F3（第 293 行） | `nextUint32(seed, CHEST, eventId, i)` **纯函数** | 否 |
| 11 R8（第 140–146 行） | 明文要求「**点击顺序无关紧要**」 | 否 |

**F3 与 R8 一致，R4 是陈旧的。** 11 的下游表（第 180 / 422 行）仍然按 R4 写 `dropOne(rngState, lootBand, floor)`。**本系统按 F3 实现**（否则 R5 的「顺序由时间决定」不成立）。**11 需删 R4 的旧签名。**

> **X4 已撤（2026-12-14）。** 旧稿说「11 的下游表未列 21」——**这是错的**。11 在第 **189 / 431 / 529** 行**都列了** 21；旧稿引的 180 / 422 行是「系统 9 上游行」，不是无 21 的下游表。**X4 删除。**

**X5 — `Chest` 未记录产出时的 `lootBand`（影响 Pillar 6）。**

11 的 `Chest = { eventId, tier }`（第 156 行）**不含 `lootBand` 或 `floor`**。而 18 的缺席可以从第 3 层（band 0）推进到第 13 层（band 2），**中途累积的箱会在缺席结束时按 band 2 开**——band 0 的时间产出 band 2 的战利品。

11 的 E3 防线原话：「宝箱内容受 `lootBand` 限制，同 band 刷箱不产生新强度」——**这条防线假设 band 在累积时固定**，而 `Chest` 没有存它。

**处置**：`Chest` 需加 `lootBand`（或 `floor`），在累积时写入。**这是本系统 E12 无法实现的原因**——本系统想用「产出时的 band」，但那个 band 没被存下来。**记为阻塞项**，归属 11；21 用 `〔BLOCKED：X5〕` 标注，不再断言可达。

**X5b — 没有「取走已开箱」的写者（本会话发现，比 X5 更早挡住实现）。**

11 的状态表有一行「玩家开箱 → 该箱移出集合」（第 169 行），但**没有函数**。`openChest` 是纯函数、只返回 `{items, rngCursor}`，**不删箱**。R5 的 `for chest of queue … openChest` 因此不缩短队列，**重复进入屏 2 会重复开同一批箱**。R6 的「截断」、E9 的「从剩余继续」都建立在这个不存在的写者上。

**处置**：11 需定义 `consumeChests(chests, openedCount) -> chests'`。**21 依赖它**；在 11 落地前，E9 的幂等不成立。**记为阻塞项**，归属 11。

> **X5 与 X5b 谁更严重？** X5b 是十行上游补充、坏了可修；**X5 是不可恢复的数据丢失、每次存档都破 Pillar 6**（band 一旦没存，无法重建）。**X5 更严重。**

**X6 — 17 的 F4 声明 21 只读 `axes` / `axis` / `gap` / `unit`，本系统照此实现。** ✅

**X7 — 「自动开箱」的语义与概念 69 的字面相反（用户裁定 2026-12-14）。**

概念第 69 行：「设自动开箱，以换取回来时更长的开箱序列」——**这句自我矛盾**。自动开箱让队列在回来前就空了，序列**消失**，不是变长。**正确语义**：关掉自动开箱 → 回来自己开 → 序列更长。11 的 R7（自动=累积时即开）、本系统 E11、20 的 `autoOpenChests`（默认真）**都按此实现**；**概念 69 逐字撤回**。

**X8 — `AbsenceOutcome` 不持久，E9 的「同一份结果」指重新跑出。**

18 不持久 `AbsenceOutcome`（18 的 R1）。玩家在屏 2 中途关闭、下次启动时，`simulate` 会**重新跑一次**（`lastSeenAt` 已更新，缺席秒数极小）——所以严格说**不是「同一份 outcome」**，而是「按剩余队列重算的一份」。**队列里未开的箱是持久的**（11 的 `chests` 片），所以 E9 的「从剩余继续」成立；但**屏 1 的层数/停法可能与上次不同**（因为缺席时长变了）。这是可接受的（E9 的优先级是「不丢箱」），但需记录。

**X9 — 启动事务与「谁触发 save()」未定（架构）。**

21 是启动路径上唯一调用写者（11/19/13）的地方。`load → 18 → 21 → save` 的归属、以及「屏 2 结束后由谁调 `save()`」，**在 `docs/architecture/` 里没有 ADR**（该目录目前只有 `tr-registry.json`）。**这是 20 的 R13 契约 + 一个待补 ADR**，不是 21 的实现细节。21 只规定「屏 2 结束必须落盘」（UX 规范同）。

**X10 — 18 需吐 `axesFromLastAbsence` 布尔（本会话发现）。**

18 的 R7a：本次缺席零检验（第 6 晚起 `stalled`）时，`failedAxes` 来自 16 持久化的 `lastFailureAxes`。**但 21 没有字段区分「本次判败」与「上次残留」**——它会在一个没打过的早晨印「✕ 未通过」。**处置**：18 在 `AbsenceOutcome` 加一个 `axesFromLastAbsence: boolean`，21 据此把句子改成「上次停在：续航 —— 差 27」。**归属**：18（`〔BLOCKED〕`）。

**X11 — 概念第 625 行（阈值 5）是本系统的验收基准。**

「缺席结算面板给出的是**标量**（essence + 层数 + 失败的轴），不是物品列表」——R2 / R12 / AC9 逐条对应。**收尾标量（R5a / F3）也在这个前提下**：它给的是计数标量，不是物品清单，符合阈值 5。

## Acceptance Criteria

**43 条可执行 AC，分 8 组；另有 4 条被移入文末「阻断标准」单列（不计入这 43 条）。**〔Unit〕是纯视图函数测试；〔UI〕需要真实渲染（截图存 `production/qa/evidence/`）；〔Integration〕需要 18 与 11 的真实实现。

> **2026-12-14 QA 修正：** 删除「搜索源码」型断言（旧 AC2/36 区分不了读与算/写）、补假时钟与间谍替身、隔离两条自我声明 NOT ASSESSED（旧 AC38/39）、删去旧 AC18（其输入不可达：`time-expired` ⟹ `failedAxes = null`）。**原文写「42 条」，重排后为 43 条可执行 + 4 条阻断标准。**

### Group A — 只读不重算（R1）

1. **GIVEN** `outcome = { floor: 13, floorsAdvanced: 2, essenceGained: 12, bagDelta: 8, failedAxes: { gap: 27, unit: 'damage' } }`（若重算，`floor` 可由 `floorsAdvanced+11` 推得别值），**WHEN** 生成 `SummaryView`，**THEN** 四个数字与输入**逐位相等**，且输出中**不含**任何「可推得的别值」（无 `11`/`15`/四舍五入后的数）。〔Unit〕
2. **GIVEN** 本系统的源码依赖图，**WHEN** 检查导入，**THEN** `present` 模块**不导入** 13/17/11 的公式模块（只导入类型）。另：给定一个 sentinel 值 `essenceGained = 12`（可被 13 的 `floor(n/200)` 重算成 0），**WHEN** 渲染，**THEN** 仍显示 12。〔Unit〕
3. **GIVEN** `essenceGained = 0`，**WHEN** 渲染屏 1，**THEN** 显示「essence 0」，**不隐藏该行**。〔Unit〕
4. **GIVEN** `bagDelta = 0`，**WHEN** 渲染屏 1，**THEN** **不显示**背包行。〔Unit〕

### Group B — 三行结构与禁令（R2 / R3 / R12）

5. **GIVEN** 任意合法输入，**WHEN** 渲染屏 1，**THEN** 带 `data-info-row` 属性的 DOM 节点 ∈ {`locate`,`output`,`diagnostic`}，**计数 ∈ {2,3}**（层数/停法/时长同属 `locate`，背包是 `output` 的子行，**不单独计数**）。文本换行**忽略**。〔UI〕
6. **GIVEN** `failedAxes = null`，**WHEN** 渲染屏 1，**THEN** 诊断行**整行不出现**，不留空白占位。〔UI〕
7. **GIVEN** 任意输入，**WHEN** 检查屏 1 的全部文本，**THEN** 不含「建议」「应该」「需要」「推荐」等指导性词。〔Unit〕
8. **GIVEN** 任意输入，**WHEN** 检查屏 1 的全部文本，**THEN** 不含「比上次」「进步」「变强」「更多」「不错」「很好」等比较/评价性词。〔Unit〕
9. **GIVEN** 任意输入，**WHEN** 检查屏 1 的全部文本，**THEN** **不含任何物品名**（不出现 `itemId` / base 名）。〔Unit〕
10. **GIVEN** 一次开箱产出 8 件物品，**WHEN** 屏 2 结束，**THEN** 界面**不出现**物品清单；屏 2 进行中只显示进度「n / N」，收尾只显示计数标量（R5a）。〔UI〕

### Group C — 停法措辞（R4）

11. **GIVEN** 六个 `stopReason` 值，**WHEN** 取各自的句子，**THEN** 六句与 R4 表中定稿**逐字相等**（不是仅两两不同——另断言两两不同）。〔Unit〕
12. **GIVEN** `stopReason = 'no-submitted-build'`，**WHEN** 渲染，**THEN** 句子明确含「还没提交」语义，**不**含「失败」二字。〔Unit〕
13. **GIVEN** `stopReason = 'stalled'`、`STALL_THRESHOLD = 5`，**WHEN** 渲染，**THEN** 句子含「卡住」且含「5 次」；**GIVEN** `STALL_THRESHOLD = 3`，**THEN** 句子含「3 次」（**不写死五次**）。〔Unit〕
14. **GIVEN** 七个（含非法）`stopReason`，**WHEN** 渲染，**THEN** 非法值显示原始字符串 + console warning，不崩溃、不显示「未知」。〔Unit〕（E2）
15. **GIVEN** `stopReason = 'boss-lost'`、`lossesAtStop = 2`、`STALL_THRESHOLD = 5`，**WHEN** 渲染，**THEN** 句为「停在 Boss 前——第 2/5 次没过。」；`lossesAtStop = 0` 时回到 `R4` 短句。〔Unit〕（18 的 UI 约束）

### Group D — 诊断（R3 / E5）

16. **GIVEN** `axes = ['heal','ttk']`、`axis = 'heal'`、`gap = 12916`、`unit = 'milli‰/s'`，**WHEN** 渲染，**THEN** 显示两条轴名，且差距印为「12.9 ‰/s」（**不是 `gap = 12916` 裸数**）。〔Unit〕
17. **GIVEN** `gap = 'INFINITY'`，**WHEN** 渲染，**THEN** 显示「打不死」或「无法击杀」，**不显示 `Infinity`**。〔Unit〕
18. **GIVEN** `failedAxes.fromLastAbsence = true`，**WHEN** 渲染，**THEN** 句子以「上次停在：」开头，**不**以「✕ 未通过」开头（X10）。〔Unit〕
19. **GIVEN** 有 `Diagnosis.notes`，**WHEN** 渲染，**THEN** 面板**不显示**任何注脚（那是 25 的表）。〔Unit〕

> **旧 AC18（「`failedAxes` 非 null 但 `stopReason = 'time-expired'`」）已删——输入不可达。** 16 的 R3「一次失败的 Boss 检验结束本次缺席」，而 18 的 AC46「`time-expired` ⟹ `failedAxes = null`」。二者不能同时成立，那条 AC 测的是不可能输入。**它原本测的「两行不互斥」已由 AC16/AC19 覆盖。**

### Group E — 序列时序（F1 / R9）

20. **GIVEN** `n = 0`，**WHEN** 计算，**THEN** `sequenceMs = 0`、`perChestMs = 0`，且**无屏 2**（E1）。〔Unit〕
21. **GIVEN** `n = 13`，**WHEN** 计算，**THEN** `sequenceMs = 5,850`、`perChestMs = 450`、`lastChestMs = 450`（未触顶）。〔Unit〕
22. **GIVEN** `n = 14`，**WHEN** 计算，**THEN** `sequenceMs = 6,000`、`perChestMs = 428`、`lastChestMs = 436`（触顶）。〔Unit〕
23. **GIVEN** `n = 30`，**WHEN** 计算，**THEN** `sequenceMs = 6,000`、`perChestMs = 200`。〔Unit〕
24. **GIVEN** 任意 `n ∈ [1,30]`，**WHEN** 计算，**THEN** `sequenceMs ≤ 6,000` 且 **`(n−1)·perChestMs + lastChestMs = sequenceMs`**（不是旧稿写到 n 项的假不变量）且 `perChestMs` 单调不增。〔Unit〕
25. **GIVEN** 8 h 缺席（13 箱）、假时钟按 450 ms/箱推进，**WHEN** 播放，**THEN** 每池间隔**恰 450 ms**，末池在 5,400 ms 点亮、5,850 ms 结束。〔Integration／假时钟〕
26. **GIVEN** `n = 13`、假时钟，**WHEN** 在序列第 4 池后点击一次，**THEN** 剩余 9 池每池间隔 **225 ms**（`perChestMs/2`），亮池数不变；点击第二次后剩余池**每帧 1 个**按序点亮。**「减半」按「剩余」措辞测，不按整体。**〔UI／假时钟〕

### Group F — 开箱（R5 / R6）

27. **GIVEN** 队列 7 箱，**WHEN** 屏 2 完成，**THEN** `openChest` 恰被调用 **7 次**，参数序列 = `queue` 的**数组序**（旧→新；无 `createdAtSec`）。**用间谍替身捕获调用序，不靠轮询。**〔Integration〕
28. **GIVEN** 队列 7 箱，**WHEN** 用间谍记录 `openChest` 的入参 `eventId`，**THEN** 序列与 `queue` 数组序一致，**不按稀有度/`tier` 重排**。〔Integration〕
29. **GIVEN** 开箱产出 3 件中 1 件 `admit` 抛异常（模拟），**WHEN** 处理，**THEN** 已 admit 的 2 件保留、该箱**不**移出队列（R6 箱内规则）、后续箱不动、**不回滚**。〔Integration〕
30. **GIVEN** 中断后再次启动，**WHEN** 显示面板，**THEN** 屏 1 重新显示，屏 2 从剩余箱继续；`absenceSettled` 仍为假（E9）。**〔BLOCKED：X5b——11 无 `consumeChests` 时本条不成立〕**〔Integration〕
31. **GIVEN** 队列为空，**WHEN** 渲染屏 1，**THEN** 按钮是「关闭」、**可点**，点击后进世界层并置 `absenceSettled`（E1 / R7）。〔UI〕
32. **GIVEN** 一次屏 2 完成，**WHEN** 检查收尾，**THEN** 显示 `openedCount / admittedCount / overflowedCount / essenceFromChests` 四个计数（F3），且 `essenceFromChests` **不**并入屏 1 的 `essenceGained`。〔Integration〕

### Group G — 显示与可达性（art bible）

33. **GIVEN** 屏 1，**WHEN** 转灰度，**THEN** (a) 每个失败轴节点含 `✕` 且带 `aria-label="未通过"`；(b) 灰度截图存入 `production/qa/evidence/`；(c) `✕` 与其背景对比度 ≥ 4.5:1（axe‑core/Chromium）。〔UI〕
34. **GIVEN** 屏 1 的每个文本元素，**WHEN** 用 axe‑core/Chromium 在 100% 缩放、16 px 基准下测**渲染后**颜色对面板背景，**THEN** 正文 ≥ 14.29:1、次级 ≥ 6.99:1、判红 ≥ 6.36:1。〔UI〕
35. **GIVEN** 屏 1（挂载淡入结束后），**WHEN** 间隔 1 s 截两张图 + 检查 `getComputedStyle` 子树，**THEN** 像素差 = 0 且无 `animation-name`/`transition`（**持续运动**为零，挂载一次性过渡允许）。〔UI〕
36. **GIVEN** 屏 2，**WHEN** 检查任意两相邻池的 `getBoundingClientRect`，**THEN** 矩形不相交。〔UI〕
37. **GIVEN** 屏 2，**WHEN** 播完，**THEN** 无粒子爆发、无屏幕抖动（连续两帧像素差只出现在光池矩形内）。〔UI〕
38. **GIVEN** 整屏转灰度，**WHEN** 检查光池半径，**THEN** 可按 **9 / 12 / 15 / 18 px** 排序（art bible §1 光池半径列，经核实正确）。〔UI〕

### Group H — 上游契约、不越权、阻塞标准（R10 / R11）

39. **GIVEN** 屏 2 对只读 `GameState` 代理运行（setter 抛），**WHEN** 播完，**THEN** 不抛、且间谍看到 `openChest`/`admit`/`applyOverflow` 被调；源码依赖图里 `present` 模块**不导入**持久化模块。〔Unit〕（R10）
40. **GIVEN** `outcome = null`，**WHEN** 启动，**THEN** 不进面板；**不显示**「走了 0 层」。〔Unit〕（E4 / OQ7）
41. **GIVEN** `failedAxes = null` 但 `stopReason = 'boss-lost'`，**WHEN** 渲染，**THEN** 不显示诊断行，console 记 error。〔Unit〕（E3）
42. **GIVEN** `stopReason = 'floor-cap'`，**WHEN** 渲染，**THEN** 显示通关句子，且按钮仍出现（队列非空时为「开箱」，否则为「关闭」）。〔Unit〕
43. **GIVEN** 一次 24 h 缺席（注入 `absenceSec = 86400`，不读墙钟），**WHEN** 渲染，**THEN** 显示 30 箱（11 的上限），**不解释**「为什么没有更多」。〔Integration〕（E7）

### 阻断标准（Blocked — 不计入交付门，直到前置满足）

> 以下 4 条**不是可执行的 AC**：它们各自依赖一个尚未落地的上游或一个未 APPROVED 的规范。**移到此处，附 owner 与退出条件**——不当作已通过的 AC（旧稿把 38/39 留在 AC 列表里自认 NOT ASSESSED，是错的）。

| # | 条件 | 退出条件 |
|---|---|---|
| **B1** | 布局、间距、字号、焦点顺序由 `design/ux/return-summary.md` 定义 | `/ux-review` 把该规范推为 **APPROVED**（当前 **In Review**，B1–B6 已修，待重跑评审） |
| **B2** | 无障碍 tier 已定义于 `design/accessibility-requirements.md`，本屏满足它 | **该文件存在**（当前不存在）且 `/ux-design accessibility` 跑过 |
| **B3** | 同一缺席不重复开箱（R11） | **X2**（20 的 `absenceSettled` 复位钩子）+ **X5b**（`consumeChests`）均落地 |
| **B4** | 200% 缩放、屏幕阅读器实测 | 真机/AT 验证（项目无此管线，见 OQ5） |

> **Status 在 B1–B4 全清前不能进 `Done`。** 这与 21 作为 MVP 唯一「先设计、后补 UX/无障碍」的 UI 系统的处境一致——是记录在案的技术债，不是遗漏。



<!-- debug-time-skip.md -->
## Summary

**一个只给开发者用的时间跳**：给定存档与时长（`8h`、`3d`），它调系统 18 的 `simulate` 跑完这段缺席、经系统 20 的 `save()` 落盘，并把结果与完整诊断显示在一块面板上。它自己不含任何游戏规则——**它不模拟，它只注入时间**。它存在的理由是两条设计承诺各需要一个仪器：`level_cap` 曲线必须实测（Pillar 6），离线与在线的逐位一致必须可探针（Pillar 2）。玩家永不遇见它；生产构建里只有 `?debug=1` 能打开。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `offline-simulation, save-persistence`

## Detailed Design

### Core Rules

**R1 — 它不模拟。它只把一段时间交给 18，然后交给 20 落盘。**

```ts
skipAbsence(
  state: GameState,          # 从 20 的 load() 得到
  seconds: int,              # 要跳过的秒数
  tuning: SimTuning,
  session: SessionSlice,     # 20 的 session 片
) -> SkipResult
```

`SkipResult` = `{ state', outcome, diagnoses, saved: boolean, refused: RefusalReason | null }`。

**它自己不含任何一条游戏规则。** 层数、掉落、essence、连败、宝箱——全部由 `simulate` 产出。本系统若写了一条自己的推进规则，它立刻成为第二份真相来源，而这正是 C-3 要防的（18 的 R1 立场照搬）。

**R2 — 它调的是 18 的 `simulate`，不是一份副本。**

```ts
const { state', outcome, diagnoses } = simulate(state, elapsedSeconds, tuning)
```

**没有第二种调用方式。** 18 的 Interactions 表把「启动路径 / 系统 22 debug-time-skip」并列为 `elapsedSeconds` 的两个来源——这个并列是本系统存在的前提，**一旦 22 自己写一份推进循环，18 与 22 就会给出两个不同的游戏**（概念 589 的问题原样复现）。

**R3 — `elapsedSeconds` 先钳制，再交给 18。**

```
elapsedSeconds = clamp(seconds, 0, MAX_ABSENCE_SEC)      # 604800
```

钳制归**调用方**（18 的 E13 明文：`MAX_ABSENCE_SEC` 由本系统声明、由 20 执行钳制）。22 是调用方，所以 22 钳制。

**为什么不是「让 18 自己钳」**：18 的 `MAX_ABSENCE_SEC` 是对**玩家**缺席的上界，22 必须遵守同一个上界，否则跳出来的状态是玩家永远到不了的——**一个玩家到不了的状态，测不出玩家的曲线**。

**R4 — 它推进 `session`，使这次跳与一次真实缺席逐位等价。**

一次真实的缺席会：`absent = now − lastSeenAt`；若 `absent > ABSENCE_THRESHOLD_SEC` 则 `currentSessionId += 1`；`lastSeenAt = max(lastSeenAt, now)`；然后跑 18。

跳时间必须做同一件事，只把 `now` 换成 `lastSeenAt + elapsedSeconds`：

```
now' = session.lastSeenAt + elapsedSeconds
absent = elapsedSeconds
if absent > ABSENCE_THRESHOLD_SEC:
    currentSessionId' = currentSessionId + 1
lastSeenAt' = now'
```

**这一步不能省。** 物品出处由 `pickedAt == currentSessionId` 判定（19 的规则）：若不推进会话，缺席进包的物品会被盖成 `thisSession`，按 1.0/件计价——**跳一次 8 小时就白送约 60 essence**，而这正是 18 的 X10 与 X19 花了整节去堵的洞。**一个不推进会话的跳时间，是 Pillar 6 的测试后门。**

**R5 — 它经 20 的 `save()` 落盘，不自己写存储。**

```
if refused == null:
    saved = save(state').ok        # 20 的 save()，返回 {ok:true} 即已落盘（20 R14）
```

**22 不碰 `localStorage`**（20 是存储的唯一仲裁者，其 E14 / C-4）。`save()` 返回 `ok:false` 时本系统**不重试、不静默丢弃**——它把 `saved: false` 交回调用者，并由面板显示（E6）。

**R6 — 等价性检查：跳完必须与真实缺席逐字段相同。**

本系统在每次跳后**自动做一次自检**（不必等测试）：

```
1. 取跳前的 state 副本 state0
2. 在同一份 state0 上独立再算一次 simulate(state0, elapsedSeconds, tuning)
3. 断言两份 state' 与 outcome 深度相等
```

**这不是重复计算，这是本系统唯一的正确性证据。** 它抓的是「有人给 22 加了分支」这类错误——那种错误不会让任何东西崩溃，只会让所有测量悄悄失真。

> **自检失败时的行为**：面板显示红色错误（E5），`SkipResult` 带 `refused = 'self-check-failed'`，**且不落盘**。**一个不可信的测量比没有测量更坏**——它会说服你某条曲线是好的。

**R7 — 生产构建里它存在，但只能由 URL 参数打开。**

本项目所有 e2e 与 smoke 检查都跑在 `yarn build:single` 的产物上（`package.json`：`test:e2e: yarn build:single && playwright test`）。**编译期剥离会让本系统在自己的验收测试里不存在**，因此剥离去留被否掉（本文件 OQ1 记录了这次裁定）。

形状照 `?manual=1` 的先例（`src/hook.ts:48`）：

| 参数 | 效果 |
|---|---|
| `?debug=1` | 暴露 `window.game.skip(n, unit)` 与诊断面板 |
| `?cheat=1` | 额外暴露玩家侧入口（**仅 DEV 构建**，见 R8） |
| 都没有 | `window.game.skip` 是 `undefined`；面板不渲染 |

**R8 — `?cheat=1` 只在 DEV 构建里生效。**

```
if (import.meta.env.DEV && params.get('cheat') === '1') { ... }
```

**这是本系统唯一一处使用 `import.meta.env.DEV`。** 它守的是「玩家能不能用」，不是「代码在不在」：生产包里 `?cheat=1` 什么都不做，因为该分支的条件恒假。

> **知识缺口（不得假定）**：`docs/engine-reference/web/` **未覆盖 `import.meta.env.DEV` 的语义**——该目录只有 `import.meta.url` 在 UMD/IIFE 下变成 `undefined` 这一条相关记录。Vite 的 `import.meta.env` 是**编译期替换的常量**这一行为，本文件**不声称已对照 pin 住的版本文档核实**（`skill-authoring.md` 义务 4）。实现前须实测：用 `yarn build` 后 grep 产物，确认 `?cheat=1` 分支被消除或恒假。**若实测发现它不被消除，R8 的保证不成立，须改用运行时白名单。**

**R9 — 跳时间不做任何一件玩家做的事。**

它**不**开箱（11/21）、**不**提交配装（8）、**不**分配属性点（12）、**不**改随从姿态（14）。它只跑缺席。**要测「开箱后的状态」，先跳时间、再正常开箱**——两个动作分开，各自可归因。

**为什么这条是硬的**：若跳时间顺手开箱，那么「宝箱的 essence 产出」这项测量里就混进了开箱时机，而开箱时机本身就是被 X19 改过的规则。**一个同时改两件事的工具，量不出其中任何一件。**

**R10 — 它不推进 `level` 之外任何它不该碰的东西，且不提供「跳完后修正」的能力。**

没有 `resetSave()`、没有 `setFloor(10)`、没有 `giveEssence(n)`。**要测第 10 层，就跳够时间走到第 10 层。** 一个能直接设 `floor` 的工具，测的是「设过 floor 之后的行为」；一个跳过时间走到的第 10 层，测的是玩家的第 10 层。

> **如果跳不到呢？** 那本身就是一个发现：说明按设计玩家也到不了。**这是本系统最有用的一次失败。**

### States and Transitions

**本系统没有持久状态。** 它有一次调用的局部状态，与三个表面的开关。

| 从 | 事件 | 到 | 副作用 |
|---|---|---|---|
| 启动（`?debug=1`） | 22 被加载，`window.game.skip` 被装配 | **ready** | 面板可渲染，不跑任何模拟 |
| 启动（无参数） | — | **absent** | `window.game.skip === undefined`；面板不挂载 |
| ready | `skip(n, unit)` 被调用，`n ≤ 0` | ready | 零推进，**不调 `simulate`**，不落盘（E1） |
| ready | `skip(n, unit)`，钳制后 `elapsedSeconds > 0` | **simulating** | 调 `simulate`（R2） |
| simulating | `simulate` 返回 | **self-checking** | 独立重算一次并比对（R6） |
| self-checking | 一致 | **committing** | 推进 `session`（R4）→ `save()`（R5） |
| self-checking | 不一致 | **refused** | 显示红色错误、不落盘、`saved: false`（E5） |
| committing | `save().ok === true` | ready | 面板显示本次结果与新的存档状态 |
| committing | `save().ok === false` | **save-failed** | 显示失败原因与 `raw`（20 的 R8）；**不重试** |
| ready / save-failed | 再次 `skip(...)` | simulating | 允许——上一次失败不锁死工具 |

**不变式**：

- **`elapsedSeconds ≤ MAX_ABSENCE_SEC` 恒成立**（R3 在调用前钳制）。
- **`currentSessionId` 一次 `skip` 至多推进一级**（R4；与 20 的启动不变式同形）。
- **`lastSeenAt` 单调不减**（R4 用 `lastSeenAt + elapsedSeconds`，不是 `Date.now()`）。
- **不落盘的跳不改变任何持久字段**——`refused` 与 `save-failed` 两个终态下，存档与跳前逐字节相同。
- **本系统从不读 `Date.now`**（R4 用存档里的 `lastSeenAt` 做锚点）。

### Interactions with Other Systems

| 系统 | 硬/软 | 本系统调它 / 给它什么 | 双向性 |
|---|---|---|---|
| **18** offline-simulation | **硬（上游）** | 调 `simulate(state, elapsedSeconds, tuning)`；消费 `{state', outcome, diagnoses}` | ✅ 18 的 Interactions 已并列「启动路径 / 系统 22」两个 `elapsedSeconds` 来源 |
| **20** save-persistence | **硬（上游）** | 调 `load()` / `save()`；读写 `session` 片（`lastSeenAt` / `currentSessionId`） | ⚠ 20 的 Dependencies **尚未列本系统**——回填见 X2 |
| **2** counter-rng | **软（上游，只读）** | 面板显示 `rng.cursor` 与 `rng.seed` | ✅ 2 的 598 行明写「调试面板显示随机状态，归系统 22」 |
| **17** failure-diagnosis | **软（上游，经 18）** | 面板渲染 `diagnoses[0]` 的完整 `Diagnosis`（21 只读标量） | ✅ 18 的 R1 已声明 `diagnoses` 是给 22 的 |
| **4** floor-and-boss-definitions | **软（只读）** | 面板显示 `levelCap` 与本层 band，供 curve 判读 | ✅ 只读，不改 |
| **7** xp-and-levels | **软（只读）** | 面板显示 `level` / `xp` / `xpToNext` | ✅ 只读 |
| **16** run-progression-stall-and-band-gate | **软（只读）** | 面板显示 `consecutiveBossLosses` / `checksThisAbsence` / `cleared` | ✅ 只读 |
| **21** return-summary-panel | **无** | 不调用。**跳时间不弹 21 的面板** | ✅ 21 是玩家界面，22 是开发面板 |

**本系统要求上游做的**：

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **18** | `simulate` 是纯函数且可被任意调用方调用 | 22 的每次跳都会与真实缺席不同，工具失效（R2） |
| **18** | 返回 `diagnoses[]`（0–1 条完整 `Diagnosis`） | 面板无法显示败因，只剩标量 |
| **20** | `save()` 返回 `{ok:true}` 即已落盘（R14） | 22 无法判断这次跳是否真的写进去了 |
| **20** | `session` 片可被读、且 22 能构造新的 `lastSeenAt` / `currentSessionId` | 无法做 R4 的等价推进 |
| **18 / 20** | 都**不读 `Date.now`**（18 R1、20 的 F1 用 `max()`） | 22 用 `lastSeenAt + elapsedSeconds` 做锚点会与它们不一致 |

**本系统承诺给上游的**：

| 上游 | 承诺 |
|---|---|
| **18** | 走**同一个** `simulate`，不复制一份推进循环（R2） |
| **20** | 只经 `save()` 落盘，从不直接碰 `localStorage`（R5） |
| **20** | 一次 `skip` 至多推进一级 `currentSessionId`，且 `lastSeenAt` 单调不减（R4） |
| **所有** | 生产构建里 `?debug=1` 之外不可达；`?cheat=1` 只在 DEV 生效（R7/R8） |
| **21** | 永不替 21 渲染、不弹 21 的面板（R9 的立场延伸） |

## Formulas

**本系统只有三条公式，且都不是游戏规则**——它们是「怎么把秒数变成一次跳」「怎么把跳的结果读成一条曲线」「一次跳要跑多久」。**游戏规则一条都不在这里**（R1）。

三条字面量已在 Python 中复算（2026-12-12）。

### F1 — 时长换算与钳制

The skipSeconds formula is defined as:

```
skipSeconds(n, unit) = clamp(unitSeconds(unit) × n, 0, MAX_ABSENCE_SEC)

unitSeconds: 's' → 1
             'm' → 60
             'h' → 3600
             'd' → 86400
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `n` | number | 0 – 1000 | 调用方（控制台 / 面板输入） | 跳几个单位 |
| `unit` | enum | `'s' \| 'm' \| 'h' \| 'd'` | 调用方 | 单位；默认 `'h'` |
| `MAX_ABSENCE_SEC` | int | **604800** | **系统 18**（registry，锁定） | 一周；与 20 的钳制同值 |
| `skipSeconds` | int | 0 – 604800 | calculated | 交给 18 的 `elapsedSeconds` |

**输出范围：** `0 – 604800`。`n ≤ 0` → `0`（零推进，不调 `simulate`，E1）。`unitSeconds(unit) × n` 超过 604800 → **钳到 604800 并把 `clamped: true` 带回**（E2），让调用者知道「你要的不是你得到的」。

**示例：**

| 输入 | `unitSeconds × n` | 结果 | 备注 |
|---|---|---|---|
| `skip(8, 'h')` | 28 800 | **28 800** | 8 h 锚点（18 的 F1：恰好 12 层） |
| `skip(1, 'd')` | 86 400 | **86 400** | 一天 |
| `skip(7, 'd')` | 604 800 | **604 800** | 恰好等于上界，**不触发钳制** |
| `skip(8, 'd')` | 691 200 | **604 800**，`clamped: true` | 超过一周；E2 |
| `skip(5400, 's')` | 5 400 | **5 400** | 1.5 h；可用于细粒度探针 |
| `skip(0, 'h')` | 0 | **0** | E1：不调 `simulate` |

**不变式：** `skipSeconds ≤ MAX_ABSENCE_SEC` 恒成立——**钳制发生在调用 `simulate` 之前**（R3），所以 18 的 E13 永远看不到越界的输入。

> **为什么用 `MAX_ABSENCE_SEC` 而不是自己定一个上界**：目标是「测玩家的曲线」。玩家能到的最远处就是 `MAX_ABSENCE_SEC`；一个能跳 30 天的工具会产出玩家永远看不到的状态，那个状态上的任何数都不能回答 Pillar 6 的问题。

### F2 — band-cap 利用率（本系统存在的理由）

The capUtilization formula is defined as:

```
capUtilization(band) = (ENCOUNTER_COUNT × FLOORS_PER_BAND × xpReward) / bandXpCost(band)

bandXpCost:  band 0 → 7 600
             band 1 → 9 800      (×1.29)
             band 2 → 13 800     (×1.41)
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `ENCOUNTER_COUNT` | int | **10** | 系统 10（registry，锁定） | 每层遭遇数 |
| `FLOORS_PER_BAND` | int | **5** | 系统 4 | 每个 band 的层数（15 层 / 3 band） |
| `xpReward` | int | 0 – 400 | 系统 4（`EnemyRow.xpReward`） | 单场遭遇的 XP；**当前未定价**（7 的 OQ3） |
| `bandXpCost(band)` | int | 7 600 / 9 800 / 13 800 | 系统 7（F1 的累计表） | 打满一个 band 所需的累计 XP |
| `capUtilization` | float | 0 – 1+ | calculated | 正常打完一个 band 时，等级到了 cap 的百分之几 |

**输出范围：** `0 – 1+`。**判据（概念 563 与 7 的 registry notes）：目标 0.70 – 0.90。** `< 0.70` → 曲线太松，`level_cap` 在游戏里从不撞顶，Pillar 6 的机制隐形；`> 0.90` → 曲线太紧，cap 本身成了墙，而墙只该出现在 Boss 上。

**示例**（`ENCOUNTER_COUNT × FLOORS_PER_BAND = 50` 场/band）：

| `xpReward` | band 0 | band 1 | band 2 | 判读 |
|---|---|---|---|---|
| **40**（7 的 `XP_BASE` 字面「40 XP = 一级」） | **26.3%** | 20.4% | 14.5% | ❌ 三个 band 全部太松；**cap 在游戏里从不撞顶** |
| **122** | **80.3%** | 62.2% | 44.2% | ⚠️ band 0 合格，band 1/2 太松 |
| **157** | 103% | **80.1%** | 56.9% | ⚠️ band 0 太紧（cap 成墙），band 2 仍太松 |
| **221** | 145% | 113% | **80.1%** | ❌ band 0/1 全部太紧 |

**这张表是本系统的第一份产出，而且它已经是一个发现**：**单一的全局 `xpReward` 无法让三个 band 同时落在 70–90%**，因为 `bandXpCost` 每 band 增长 29–41% 而每 band 的遭遇数恒定（50）。要么 `xpReward` 随 band 增长（把 `band` 作为定价输入），要么 `ENCOUNTER_COUNT` 随 band 增长。**这是系统 4 与系统 10 的联合作业，本系统只提供判据与测量**——记为 **OQ3**。

> **本系统不决定 `xpReward`，也不决定曲线形态。** 它只把「打一个 band 到 cap 的百分之几」这个数**量出来**。上表用的是概念与 registry 已锁定的字面量，不需要跳时间就能算；**需要跳时间的是下一层的验证**：真实战斗的 XP 收入是否等于 `ENCOUNTER_COUNT × xpReward`（`timeout`/`permastunned` 给 0 XP，缺席可能大量超时）。

### F3 — 一次跳要跑多久

The skipDurationBound formula is defined as:

```
simulatedSeconds = min(skipSeconds, (FLOOR_COUNT − floor + 1) × floorTimeSecMax)

primitiveCalls ≤ 30 × (FLOOR_COUNT − floor + 1)          # 20 房间 + 10 遭遇
```

**变量：**

| 变量 | 类型 | 范围 | 来源 | 说明 |
|---|---|---|---|---|
| `skipSeconds` | int | 0 – 604800 | F1 | 本次跳的秒数 |
| `FLOOR_COUNT` | int | **15** | 系统 4 | 总层数 |
| `floor` | int | 1 – 15 | `progression` | 跳前所在层 |
| `floorTimeSecMax` | int | **2 800**（`TIMEOUT_SEC = 60`）；**3 400**（120） | 18 的 F4 | 单层最长耗时 |
| `simulatedSeconds` | int | 0 – 51 000 | calculated | 实际被模拟的秒数 |
| `primitiveCalls` | int | 0 – 450 | calculated | 10 的 `advanceOneSecond` 调用上界 |

**输出范围：** `simulatedSeconds ∈ [0, 51 000]`（`floor = 1`、`TIMEOUT_SEC = 120`）；`primitiveCalls ∈ [0, 450]`。**两者都与 `skipSeconds` 的上界 604 800 无关**——这是 18 的 F4 的循环上界在本系统上的直接推论。

**示例：**

| `skipSeconds` | `floor` | `simulatedSeconds` | 含义 |
|---|---|---|---|
| 28 800（8 h） | 1 | **28 800** | 时间先耗尽（18：走 12 层）|
| 604 800（7 d） | 1 | **42 000** | 道路先耗尽（`floor-cap`）；**其余 562 800 s 是死时间** |
| 604 800（7 d） | 1，`TIMEOUT_SEC = 120` | **51 000** | 同上，超时上界抬高 |
| 5 400（1.5 h） | 12 | **5 400** | 细粒度探针，走不满一层 |

**不变式：** 一次跳的耗时**不随 `skipSeconds` 线性增长**。`skip(8, 'd')` 与 `skip(14, 'd')` 在 `floor = 1` 上跑的是**同一段 42 000 秒**，因此面板必须显示 `simulatedSeconds` 而不只是 `skipSeconds`（E2 的同一条理由）。

> **这是 `skipSeconds` 与 `simulatedSeconds` 必须分开显示的唯一原因。** 一个只显示「跳了 8 天」的面板会让人以为跑了 8 天；实际它跑了 11.67 小时就停了，而**测出来的曲线是 11.67 小时的曲线**。这个区别在 `level_cap` 校准里是决定性的。

## Dependencies

**上游（硬，2 个）**

| 系统 | 依赖类型 | 本系统用的接口 | 状态 |
|---|---|---|---|
| **18** offline-simulation | **硬** | `simulate(state, elapsedSeconds, tuning) -> {state', outcome, diagnoses}`；`MAX_ABSENCE_SEC = 604800` | ✅ In Review |
| **20** save-persistence | **硬** | `load()` / `save()`；`session` 片的 `lastSeenAt` / `currentSessionId`；`ABSENCE_THRESHOLD_SEC = 60`；`save()` 返回 `{ok:true}` 即已落盘（R14） | ✅ |

**上游（软，只读，5 个）**

| 系统 | 依赖类型 | 本系统读它什么 | 状态 |
|---|---|---|---|
| **2** counter-rng | **软** | `rng.cursor` / `rng.seed`（面板显示；2 的 598 行明写此需求归 22） | ✅ |
| **4** floor-and-boss-definitions | **软** | `levelCap`、`bandIndex`、`FLOOR_COUNT = 15`、`EnemyRow.xpReward`（F2 的输入） | ✅ In Review |
| **7** xp-and-levels | **软** | `level` / `xp` / `xpToNext`；F1 的累计表（`bandXpCost`） | ✅ |
| **16** run-progression-stall-and-band-gate | **软** | `consecutiveBossLosses` / `checksThisAbsence` / `cleared` | ✅ In Review |
| **17** failure-diagnosis | **软（经 18）** | `diagnoses[0]` 的完整 `Diagnosis`（21 只读标量） | ✅ In Review |

**下游：无。** 本系统是全项目**唯一没有下游**的系统——没有任何系统依赖它，因为它不进生产路径的数据流。

**本系统要求上游做的**：

| 上游 | 义务 | 若不履行 |
|---|---|---|
| **18** | `simulate` 可被任意调用方调用，且纯（无时钟、无 `Math.random`） | 每次跳都与真实缺席不同，工具失效（R2） |
| **18** | 返回 `diagnoses[]`（0–1 条完整 `Diagnosis`） | 面板只剩标量，败因不可读 |
| **20** | `save()` 的 `{ok:true}` 语义是「已落盘」（R14） | 22 无法判断这次跳是否真的写进去 |
| **20** | `session` 片字段可读，且调用方可构造新值 | 无法做 R4 的等价推进 |
| **20** | `load()` 在启动前已调用一次 | 22 拿到的是未迁移的原始状态 |

**本系统承诺给上游的**：

| 上游 | 承诺 |
|---|---|
| **18** | 走同一个 `simulate`，**不复制推进循环**（R2） |
| **20** | 只经 `save()` 落盘，**从不直接碰 `localStorage`**（R5） |
| **20** | 一次 `skip` 至多推进一级 `currentSessionId`（R4），且不接进启动序列（E4） |
| **21** | 不渲染玩家面板、不弹 21 的界面（R9） |
| **所有** | 生产构建里只有 `?debug=1` 可达；`?cheat=1` 仅 DEV（R7/R8） |

**已知的上游缺陷（本系统不能修，只能记录）**

| ID | 缺陷 | 影响本系统？ |
|---|---|---|
| **18 的 X13** | 10 尚无 `advanceOneSecond` 逐秒原语 | **是** —— 18 的实现被阻塞，22 也就无法实现 |
| **18 的 X14 / X15** | 11 无 `accumulateChests`、13 无 `applyOverflow` | **是（间接）** —— 18 跑不通，22 拿不到结果 |
| **4 的 X3 / 7 的 OQ3** | `EnemyRow.xpReward` 未定价 | **是** —— F2 只能用 40/122/157/221 四档假设计算，无法定论 |
| **20 的 Dependencies** | 尚未列本系统为下游 | **否** —— 只是双向性缺口，回填见 X2 |

## Tuning Knobs

**本系统只有一个真旋钮，且它不是数值旋钮——它是「谁能打开它」。**

| 旋钮 | 值 | 归属 | 安全范围 | 调大 | 调小 |
|---|---|---|---|---|---|
| `DEBUG_PARAM` | `'debug'` | **本系统** | 固定，不可调 | 改它会断开已有的 e2e 检查与开发者习惯 | — |
| `CHEAT_PARAM` | `'cheat'` | **本系统** | 固定，不可调 | 同上 | — |

**不动的量**（它们看起来像旋钮，实际不是）：

| 量 | 值 | 为什么不是旋钮 |
|---|---|---|
| `MAX_ABSENCE_SEC` | 604 800 | 系统 18 声明、20 执行；22 只是钳制到同一个值（R3/F1） |
| `ABSENCE_THRESHOLD_SEC` | 60 | 系统 20；22 读它判断是否推进会话（R4） |
| `FLOOR_COUNT` | 15 | 系统 4 |
| `ENCOUNTER_COUNT` | 10 | 系统 10 |
| `UNITS` | `s / m / h / d` | 换算常量，不是设计值（F1） |

**为什么只有两个字符串旋钮**：本系统**不携带任何游戏数值**——它的全部数值行为都由 18 的 F4 与 20 的 F1 决定。**若 22 自己有一个「跳多远」的默认值旋钮，它就会变成「默认缺席长度」的第二个真相来源**，而那个长度属于玩家行为，不属于工具。

> **`DEBUG_PARAM` / `CHEAT_PARAM` 标为「不可调」是设计决定**：它们出现在 e2e 检查、开发者脚本与本文档的每一处 AC 里。改一个字符串会静默让全部检查失效，而**失效的检查看起来像通过**（`skill-authoring.md` 义务 3）。

## Cross-References

**X1 — 本系统选择的门禁方式是运行时 URL 参数，而不是编译期剥离。**（本会话裁定，2026-12-12）

初稿裁定「编译期剥离（`import.meta.env.DEV`）+ 静态 AC」。**该裁定在本项目的构建管道下不可实现**：`package.json` 的 `test:e2e` 与 `smoke` 都是 `yarn build:single && playwright test`，即**所有端到端检查跑在生产产物上**。编译期剥离会把本系统从那份产物里移除，其 AC 永远无法通过。改用 `?debug=1`，形状照 `?manual=1`（`src/hook.ts:48`）的先例。

**需回填**：无。**这是本文件自己的决定，不欠上游。**

**X2 — 系统 20 的 Dependencies 尚未列本系统。**（本会话发现，2026-12-12）

20 的 Interactions 表列了 18 / 19 / 21 作为下游，**没有 22**。而本系统读它的 `session` 片、调它的 `save()`。**需回填**：20 的 Dependencies 下游表加一行 `22 debug-time-skip`（读 `session`、调 `save()`）。

**X3 — 系统 18 的 `MAX_ABSENCE_SEC` 与 20 的钳制必须同值。**（本会话核对，2026-12-12）

18 声明 `MAX_ABSENCE_SEC = 604800`（registry 锁定），20 的 F1 用 `min(absent, MAX_ABSENCE_SEC)` 钳制。本系统的 F1 钳到同一个数。**三处同值，任一改动须同时改三处。** 这不是新缺陷，是**登记**——它现在有第三个使用点。

**X4 — `EnemyRow.xpReward` 未定价，F2 的判据暂时无法定论。**（对齐 4 的 X3 / 7 的 OQ3，2026-12-12）

F2 的表用 40 / 122 / 157 / 221 四档假设演示判据，**结论是「单一全局 `xpReward` 无法让三个 band 同时落在 70–90%」**。这需要 4 与 10 联合决定（`xpReward` 随 band 增长，或 `ENCOUNTER_COUNT` 随 band 增长）。**本系统只提供判据与测量，不决定。** 这是 OQ3。

**X5 — 2 的随机状态面板需求与 `return-summary.md:105` 的「重看缺席摘要」需求，在本系统合并落地。**（本会话，2026-12-12）

两处分散的需求落在同一块面板上（UI Requirements 第 3 与第 5 行）。**这不是巧合**：它们都是「开发者在跳时间之后想立刻看到的东西」。合并后无冲突。

## Acceptance Criteria

**24 条，分 6 组。** 〔Unit〕是纯函数测试（可离线、无 DOM），〔Integration〕需要 18 与 20 的真实实现，〔e2e〕跑在 `yarn build:single` 的产物上，〔Static〕是源码/产物扫描。〔Manual〕需要人看一眼面板。

### Group A — 只注入时间，不模拟（R1 / R2）

1. **GIVEN** 系统 22 的完整源码，**WHEN** 搜索游戏规则的实现（`dropOne`、`resolveFloorCombat`、`grantXP`、`admit`、`allocEvent` 的直接调用），**THEN** 无匹配；所有游戏状态的推进都来自 `simulate` 的返回值。〔Static〕
2. **GIVEN** 一次 `skip(8, 'h')`，**WHEN** 记录全部被调用的上游函数，**THEN** 恰有一次 `simulate` 调用，且 22 自己调 `advanceOneSecond` / `onCombatResult` / `admit` / `grantXP` / `accumulateChests` **零次**。〔Integration〕
3. **GIVEN** 系统 22 的源码，**WHEN** 搜索 `stepFloor` / `resolveFloorCombat` / `dropOne`，**THEN** 无匹配（22 不复制 18 的推进循环）。〔Static〕

### Group B — 时长换算与钳制（F1 / R3）

4. **GIVEN** `skip(8, 'h')`，**WHEN** 换算，**THEN** `skipSeconds = 28800`、`clamped = false`。〔Unit〕
5. **GIVEN** `skip(7, 'd')`，**WHEN** 换算，**THEN** `skipSeconds = 604800`、`clamped = false`（**恰好等于上界不算钳制**）。〔Unit〕
6. **GIVEN** `skip(8, 'd')`，**WHEN** 换算，**THEN** `skipSeconds = 604800`、`clamped = true`。〔Unit〕
7. **GIVEN** `skip(1, 'd')`、`skip(5400, 's')`、`skip(90, 'm')`，**WHEN** 换算，**THEN** 分别为 86400 / 5400 / 5400。〔Unit〕
8. **GIVEN** 任一 `(n, unit)`，**WHEN** 换算，**THEN** `skipSeconds ∈ [0, 604800]` 恒成立（边界值测试：`n = 0`、`n = 1000, unit = 'd'`）。〔Unit〕

### Group C — 会话推进与落盘（R4 / R5 / 20 的不变式）

9. **GIVEN** `session.lastSeenAt = T`、`currentSessionId = 3`，**WHEN** `skip(8, 'h')`，**THEN** `currentSessionId = 4`、`lastSeenAt = T + 28800`、存档被 `save()` 写一次。〔Integration〕
10. **GIVEN** `skip(30, 's')`（`< ABSENCE_THRESHOLD_SEC = 60`），**WHEN** 换算与推进，**THEN** `currentSessionId` **不变**、`lastSeenAt += 30`、`simulate` **被调用**（22 不是启动路径，60 秒门槛只决定换不换会话，不决定跑不跑模拟——见 OQ2）。〔Integration〕
11. **GIVEN** 一次 `skip`，**WHEN** 检查 `currentSessionId` 的变化量，**THEN** 至多 `+1`。〔Unit〕
12. **GIVEN** 一次 `skip`，**WHEN** 检查 `lastSeenAt`，**THEN** 单调不减，且**不等于 `Date.now()`**（R4 用 `lastSeenAt + elapsedSeconds` 做锚点）。〔Unit〕
13. **GIVEN** 系统 22 的源码，**WHEN** 搜索 `localStorage` / `sessionStorage`，**THEN** 无匹配（R5：只经 20 的 `save()`）。〔Static〕
14. **GIVEN** `save()` 返回 `{ok:false}`，**WHEN** `skip` 结束，**THEN** `saved = false`、`refused = 'save-failed'`、**内存中的 `state'` 仍然有效**（下一次 `skip` 从它出发，E3）。〔Integration〕

### Group D — 等价性与自检（R6）

15. **GIVEN** 同一 `state0` 与 `elapsedSeconds`，**WHEN** 一次经 22 的 `skip`、一次直接调 `simulate(state0, elapsedSeconds, tuning)`，**THEN** 两份 `state'` 与 `outcome` **深度相等**（逐字段）。〔Integration〕〔Replay〕
16. **GIVEN** 自检时两次结果不一致（注入一次故意偏移），**WHEN** `skip` 结束，**THEN** `refused = 'self-check-failed'`、`saved = false`、**存档未被修改**（逐字节相同）。〔Integration〕
17. **GIVEN** 自检通过，**WHEN** 检查 `SkipResult`，**THEN** `refused === null` 且 `saved === true`。〔Unit〕

### Group E — 边界与错误（E1–E12）

18. **GIVEN** `skip(0, 'h')` 或 `skip(-1, 'h')`，**WHEN** 调用，**THEN** `simulate` **零次调用**、`save()` **零次调用**、`currentSessionId` 不变（E1）。〔Unit〕
19. **GIVEN** 存档 `floor = 16`（损坏），**WHEN** `skip`，**THEN** `RangeError('save-floor-out-of-range')` **冒泡**（不吞），面板显示错误原文（E10）。〔Integration〕
20. **GIVEN** 存档 `cleared = true`，**WHEN** `skip(8, 'h')`，**THEN** `outcome.stopReason = 'floor-cap'`、`simulatedSeconds = 0`、**22 不特判**（E7）。〔Integration〕
21. **GIVEN** 存档 `submittedBuild = null`，**WHEN** `skip(8, 'h')`，**THEN** 队伍走到 Boss 层后以 `no-submitted-build` 停；22 **不替玩家提交配装**（E8 / R9）。〔Integration〕
22. **GIVEN** `skip(604800)`（7 d）从 `floor = 1`，**WHEN** 结束，**THEN** `simulatedSeconds ≤ 42000`（`TIMEOUT_SEC = 60`）或 `≤ 51000`（120），**且面板同时显示 `skipSeconds` 与 `simulatedSeconds`**（F3 / E2）。〔Integration〕

### Group F — 门禁与不可达（R7 / R8）

23. **GIVEN** `yarn build:single` 的产物，**WHEN** 以 `?manual=1&debug=1` 打开，**THEN** `window.game.skip` 是函数、面板挂载（E11）；**WHEN** 以无参数打开，**THEN** `window.game.skip === undefined`、面板不挂载。〔e2e〕
24. **GIVEN** 生产构建（`yarn build`）的产物，**WHEN** 以 `?cheat=1` 打开，**THEN** `window.game.cheat === undefined`；**WHEN** `yarn dev` 的服务器以 `?cheat=1` 打开，**THEN** `window.game.cheat` 存在。**两次构建各验一次**（R8 / E12）。〔e2e〕〔Manual〕

> **AC24 的已知风险**：它依赖 `import.meta.env.DEV` 在 `yarn build` 下被消除或恒假。**该行为未对照 pin 住的 Vite 8.3.4 文档核实**（`docs/engine-reference/web/` 未覆盖它，见 R8 的知识缺口）。**若实测发现它不被消除，AC24 失败，R8 须改用运行时白名单**——这条必须在实现时第一件事就验。




<!-- vue-panels.md -->
## Summary

**25 hosts every panel in the game**: a Vue 3 DOM overlay above the Phaser canvas,
carrying seven panels — bag, equipment, attributes, stance, essence, loot filter,
settings — and the single snapshot channel between them and the rules.

**It does four things:**

1. **Publish snapshots.** A throttled publisher (`shallowRef` + `markRaw`) hands
   the component tree the new `SliceMap` a pure function returned. **A panel never
   reads `GameState` directly** — it reads a snapshot. This is the system's whole
   architecture, and the enforcement point for "the UI does not own game state".
2. **Collect intent.** A click becomes a call into an upstream pure function
   (`spendPoint` / `respec` / `setStance` / `dismantle` / `tierUp` / the discard
   path / the submit path). **The UI writes no slice.**
3. **Hold the prohibitions.** Every GDD this system serves carries a "forbidden
   UI behaviour" list — no scoring, no recommendations, no better/worse badges,
   no showing the reward for waiting. **25 is the only place those are enforced.**
4. **Build two layouts.** Desktop is complete; **phone is an inbox** (art bible
   §7.3 conflict 2, already ruled) — on phone the player reads the return summary,
   opens chests, reads the diagnosis, and submits **a build already decided on
   desktop**. **The gear comparison column exists on desktop only.**

**It explicitly does not:** compute any game value (all upstream), own the return
summary screen (21), own the diagnosis screen (17), own the boot-failure message
(20), or do any networking.

> **Quick reference** — Layer: `Presentation` · Priority: `Stage B` · Key deps: `equipment-and-statblock, failure-diagnosis, return-summary-panel`

## Detailed Design

### Core Rules

**R1 — A panel does not hold game state; it holds a snapshot reference.**

```ts
publish(snapshot: SliceMap): void   // throttled, at most once per frame
```

Components read from `snapshot`, **never from `GameState`**. A component that
imports the state module is a bug.

**R2 — Intent goes through pure functions; the UI writes no slice.**

| Player action | Interface called | Owner |
|---|---|---|
| Equip / unequip | `equip()` / `unequip()` | 8 |
| Submit build | `submit()` | 8 |
| Attribute `+` | `spendPoint(attr, +1)` | 12 |
| Reset | **`respec()` — one call returns every point** | 12 — **〔BLOCKED〕 signature not pinned** |
| Change stance | `setStance(stance)` | 14 |
| Dismantle one item | `dismantle(item)` | 13 |
| Tier up | `tierUp(spec)` | 13 |
| Discard one item | remove (does **not** go through `admit`) | 19 |
| Change filter | `setFilter(preset)` | 9 |
| Volume / mute | `setVolume(bus, v)` / `setMuted(b)` | 30 (undesigned) |

**R3 — Seven panels; bag and equipment may sit side by side.**
`bag`, `equipment`, `attributes`, `stance`, `essence`, `filter`, `settings`.
**`bag` + `equipment` may be open together** — judging needs the candidates and
the three equipped pieces in view at once.
Every other panel is exclusive: opening one closes the side-by-side pair.

**R4 — Panel open/close is in-memory state and is never saved.**
It does not write the `session` slice. **Reason**: it is not a decision a player
needs to keep across sessions, and adding a field to `session` costs a migration
chain for no gain.

**R5 — Two layouts, chosen by viewport width.**
`>= 768 px` → desktop (side-by-side allowed, comparison column present).
`< 768 px` → phone (single panel, **no comparison column**, full-width buttons).

**R6 — A panel computes no value; it only formats.**
Names, units, alignment and splitting are the panel's job; **every value is read
from the snapshot**. Accumulating essence, re-deriving stats or inferring rarity
inside a panel is forbidden.

**R7 — The prohibitions are enforced here, panel by panel against their source GDD.**

| Prohibition | Source |
|---|---|
| No gear score, no "better / worse" badge, no auto-equip | 8, 9 |
| No "recommended allocation"; no respec confirmation dialog | 12 |
| No "recommended stance"; no auto-switch before a boss | 14 |
| No "which to dismantle"; no showing the reward for waiting | 13 |
| No "loss after 30"; no sorting chest opening by rarity | 11 |
| "Tier-up does not raise armour penetration" must be stated | 13 |
| The unsaved state must be conspicuous | 12 |
| The filter must always show the current band, plus the "band 0 + legendary = never drops" warning | 9 |
| Failure messages never auto-dismiss; no "saved" notices | 20 |
| No prediction of the submit outcome — no "stronger now", no "this should pass", no win rate (the result lives in 15, not here) | Pillar 5 |

### States and Transitions

| State | Enter | Leave |
|---|---|---|
| **world** (no panel) | every panel closed | open any panel |
| **pair** (bag + equipment) | both open | close either → the other stays single; open a third → close both first, then open it |
| **single** (one panel) | open a panel that is not bag/equipment | close → world |
| **phone-single** | open any panel on phone | close → world |

**Invariants**: at most one side-by-side group at a time; **`pair` is unreachable
on phone**; every state has an exit.

### Interactions with Other Systems

| System | Direction | Reads | Writes (via pure functions) |
|---|---|---|---|
| 8 equipment-and-statblock | hard upstream | `currentBuild`, `submittedBuild.block`, `submittedAt` | `equip` / `unequip` / `submit` |
| 9 loot-and-auto-pickup | hard upstream | `filterPresets`, `RARITY_WEIGHTS`, `filteredOut` | `setFilter` |
| 11 chest-system | hard upstream | `queue`, `pending` | "open all" |
| 12 attribute-points-and-respec | hard upstream | `unspentPoints`, `points` | `spendPoint` / `respec` |
| 13 essence-and-dismantle | hard upstream | `essence.value`, item `spec` | `dismantle` / `tierUp` |
| 14 companion-and-stances | hard upstream | `stance`, `STANCE_DEFS` | `setStance` |
| 17 failure-diagnosis | soft upstream | the whole `Diagnosis` (the diagnosis screen's spec lives in 17) | none |
| 19 bag-cap | hard upstream | `bag.items`, `bag.capacity` | discard |
| 20 save-persistence | hard upstream | the four failure messages | none (renders the message) |
| 21 return-summary-panel | hard upstream | 21's `SummaryView` | none |
| 30 audio-state-cues | soft downstream | — | `setVolume` / `setMuted` |

**17 is a soft upstream on purpose**: the diagnosis screen's layout is specified
by system 17, not here. 25 only renders the consumer side inside a panel; it does
not define that screen.

## Formulas

**This system defines no game value.** Every gameplay number lives upstream.
It defines three UI timing/layout rules, because leaving them undefined lets each
implementer invent a different one.

### F1 — Publish throttling

The publish-throttle formula is defined as:

`publishIntervalMs = max(frameMs, MIN_PUBLISH_MS)`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `frameMs` | int | 8–34 | measured from the render loop | current frame interval |
| `MIN_PUBLISH_MS` | int | **16** | constant | one tick at 60 Hz; publishing more often buys nothing |

**Output Range:** 16–34 ms. At most one publish per frame, so a logic loop
running faster than the render loop cannot publish repeatedly.

**Why it is needed:** 18's simulation runs at 60 Hz while the UI only needs to
follow rendered frames. Without throttling, Vue's reactivity invalidates between
logic frames — with 60 items in a bag panel that is a measurable stutter.

### F2 — Layout breakpoint

The layout-breakpoint formula is defined as:

```
layout = 'desktop'  if viewportWidth >= BREAKPOINT_PX
layout = 'phone'    otherwise
```

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `viewportWidth` | int | 320–3840 | `window.innerWidth` | CSS px |
| `BREAKPOINT_PX` | int | **768** | constant | same value as 21's UX spec |

**Output Range:** two discrete values. **Boundary:** exactly 768 → desktop.

**Why 768:** 21's UX spec already uses 768 as the phone/desktop divide
(`return-summary.md`: phone wireframe 380–430 px, desktop ≥768). 25 reuses that
value and **introduces no second breakpoint** — two breakpoints produce a
700 px-wide window that is neither layout.

### F3 — Side-by-side column width

The pair-column formula is defined as:

`pairColumnWidth = (panelContentWidth − GUTTER_PX) / 2`

**Variables:**
| Variable | Type | Range | Source | Description |
|----------|------|-------|--------|-------------|
| `panelContentWidth` | int | 768–3840 | measured by the layout | usable panel width |
| `GUTTER_PX` | int | **24** | constant | gap between the two columns |

**Output Range:** 372–1908 px. **Boundary:** at `viewportWidth = 768` each column
is 372 px — **the lowest bound at which side-by-side still works**.

> **This is the section's real finding.** 768 px is both the layout breakpoint
> and the side-by-side floor. At exactly 372 px per column the comparison table
> still fits (art bible §7.3 conflict 2 sized the four fields — label + left
> value + right value + delta — against 380–430 px phone width and ruled that
> layout unworkable *there*); below 372 px it would not. So 768 is the correct
> breakpoint, but it is also the point where the design has **no margin left**.
>
> **A separate unresolved issue applies here**: art bible §7.3 **conflict 1** is
> still undecided — line height and maximum line width for long text (item
> descriptions, diagnosis notes) have never been defined, and a 372 px column of
> item text is exactly where that gap bites. Recorded as design debt in Open
> Questions; it is art bible's to rule, not this GDD's.

**Feasibility assertion.** `pair` is reachable only when the derived column width
is at least `PAIR_MIN_COLUMN_PX`:

```
pairReachable = (pairColumnWidth >= PAIR_MIN_COLUMN_PX)
```

`PAIR_MIN_COLUMN_PX = 372` is the width at which the comparison table's four
fields still fit above the 14 px type floor. With the current knobs the two
bounds coincide exactly (`(2 × 372) + 24 = 768`), so **`pairReachable` and
`layout === 'desktop'` are the same predicate today, and the design has zero
margin between them** — see Tuning Knobs' coupling invariant.

## Dependencies

### Upstream — hard (the system cannot work without it)

| System | Provides | Status |
|---|---|---|
| 8 equipment-and-statblock | `currentBuild`, `submittedBuild`, `equip` / `unequip` / `submit` | ✅ Designed |
| 9 loot-and-auto-pickup | `filterPresets`, `RARITY_WEIGHTS`, `setFilter` | ✅ In Review |
| 11 chest-system | `queue`, `pending`, chest opening | ✅ Designed |
| 12 attribute-points-and-respec | `spendPoint`, **`respec` (〔BLOCKED〕)** | ✅ Designed |
| 13 essence-and-dismantle | `essence.value`, `dismantle`, `tierUp` | ✅ Designed |
| 14 companion-and-stances | `stance`, `setStance` | ✅ Designed |
| 19 bag-cap | `bag.items`, `bag.capacity` | ✅ Designed |
| 20 save-persistence | the four failure messages | ✅ Designed |
| 21 return-summary-panel | `SummaryView` | ✅ In Review |

### Upstream — soft (enhances, does not block)

| System | Provides | Status |
|---|---|---|
| 17 failure-diagnosis | `Diagnosis` (the diagnosis screen's spec lives in 17) | ✅ In Review |
| 30 audio-state-cues | the implementation behind `setVolume` / `setMuted` | ❌ **Undesigned** |

### Downstream

| System | Depends on what | Status |
|---|---|---|
| 31 onboarding | panels as the landing points for guidance | ❌ Undesigned |

### What 25 requires of its upstreams

| Upstream | Obligation | State |
|---|---|---|
| **12** | Export `respec()` so one call returns every point | ❌ **Not pinned** → E3, OQ1 |
| **9** | Define how the three `filterPresets` fields map to the bitmask | ✅ Present |
| **13** | Author the "tier-up does not raise armour penetration" copy; 25 renders, never writes it | ✅ Present (E6) |
| **20** | Author the four failure message semantics; 25 does not write them | ✅ Present |

### What 25 promises its upstreams

| Downstream | Promise |
|---|---|
| 8 / 12 / 14 / 13 | **Always writes through pure functions**, never touches a slice directly |
| 20 | Panels **write no save**; open/close state never enters `session` |
| 21 | Does not re-implement the return summary screen |
| 17 | Does not re-implement the diagnosis screen |

---

### ⚠ Toolchain risks — handed to `technical-director`, not solved here

**None of these is a UI design question, and each can stop 25 from compiling or
from being verified at all:**

| # | Risk | Evidence | Impact |
|---|---|---|---|
| **T1** | **TypeScript 7 has no JavaScript API**, and the Vue SFC toolchain needs one | `docs/engine-reference/web/breaking-changes.md` explicitly recommends installing both 6.0 and 7.0 | 25's build may not start |
| **T2** | **`@vitejs/plugin-vue` is installed but not registered in `vite.config.ts`** | `.claude/docs/technical-preferences.md`: "not yet wired — nothing imports them" | `.vue` files **do not compile today** |
| **T3** | **`tsconfig.json` does not check `.vue`** | `include:["src"]` + `types:["vite/client"]` | A panel's TypeScript errors are invisible to CI |
| **T4** | **No UI engine reference exists** | `docs/engine-reference/web/modules/` **does not exist** | Feasibility never checked against the pinned engine |

**Owner: `technical-director` + `devops-engineer`.** This GDD records and points
at them; it does not decide the fix. **All four must be resolved before 25's
first story can start** — T2 in particular means there is currently no way to
build a panel at all.

## Tuning Knobs

| Knob | Current | Safe range | What it affects | Too high | Too low |
|---|---|---|---|---|---|
| `MIN_PUBLISH_MS` | 16 | **8–34** | Panel refresh rate | Under frame drops, publishing stays at 60 Hz and desyncs from rendering | Publishing several times per frame; stutter with 60 items |
| `BREAKPOINT_PX` | 768 | **700–900** | Desktop/phone switch point | Phone users get the desktop layout and the comparison column will not fit | Desktop users are demoted to the inbox and lose the ability to judge |
| `GUTTER_PX` | 24 | **16–32** | Gap between the two side-by-side columns | Columns too narrow; the comparison table's four fields squeeze | The two columns read as one block |
| `PAIR_MIN_COLUMN_PX` | 372 | **340–420** | Lowest workable column width in `pair` | — | Below 340 the four fields no longer fit above 14 px |

### The coupling invariant (the important part)

**`BREAKPOINT_PX` and `PAIR_MIN_COLUMN_PX` constrain each other:**

```
BREAKPOINT_PX >= (2 × PAIR_MIN_COLUMN_PX) + GUTTER_PX
```

Today: `768 >= (2 × 372) + 24 = 768` — **exactly equal, zero margin.**

**Changing either one alone breaks the inequality:**

- `BREAKPOINT_PX = 800` → `pair` becomes unreachable between 768 and 800, so the
  rule contradicts itself.
- `PAIR_MIN_COLUMN_PX = 380` → requires `BREAKPOINT_PX >= 784`.

**This invariant must be written as an assertion in code, not only in this
document.** A tuning pass that moves one knob without the other produces a layout
whose two rules disagree, and nothing at runtime would report it.

> It also holds only **for now**: F3 already notes that art bible §7.3 conflict 1
> (line height and maximum line width for long text) is undecided. If that ruling
> raises the minimum readable column width, `PAIR_MIN_COLUMN_PX` moves up and this
> equation must be recomputed — together with `BREAKPOINT_PX`.

## Cross-References

| # | Reference | Content |
|---|---|---|
| **X1** | 8 equipment-and-statblock | `submittedBuild` is written only by `submit()`; 25 is its only caller |
| **X2** | 12 attribute-points E7 | The unsaved marker — 25 renders it: "changed without submitting is the same as not changed" |
| **X3** | 12's `respec` | **〔BLOCKED〕** the "one call returns every point" signature is not pinned (E3 / OQ1) |
| **X4** | 13 E6 | "Tier-up does not raise armour penetration" must be stated — 25 renders, never authors it |
| **X5** | 9's two required visible states | The band is always shown; band 0 + legendary filter = never drops |
| **X6** | 11's forbidden UI behaviours | Do not show a "loss after 30"; do not sort chest opening by rarity |
| **X7** | 19's full-bag marker | A continuous state; side-by-side may not hide it (E6) |
| **X8** | 20's "no auto-dismiss" | A failure notice must be dismissed by the player |
| **X9** | 21's `SummaryView` | 25 reads the contract, never `AbsenceOutcome` |
| **X10** | art bible §7.3 conflict 1 | **Undecided**: line height and maximum line width for long text — blocks 25's visual sign-off |
| **X11** | art bible §7.3 conflict 2 | Ruled: phone is the inbox, the comparison column is desktop-only |
| **X12** | 17's diagnosis screen | 25 renders the consumer side; **17 has no UX spec yet** |
| **X13** | 20's boot-failure screen | **No UX spec**; 25 only renders the `failure-message` pattern |
| **X14** | 30 audio-state-cues | **Undesigned**; the two sliders and mute belong to it |

## Acceptance Criteria

**Coverage map**: R1–R7 (seven rules) + F1–F3 (three formulas) + E1/E3/E5 (the
three decision-bearing edge cases). 22 criteria, five groups.

### Publish and state (R1, R2, R4, F1)

1. **GIVEN** a panel component, **WHEN** its import graph is inspected, **THEN**
   it **imports no state module**, only snapshot types. 〔Unit〕
2. **GIVEN** the player clicks "equip", **WHEN** the call is inspected, **THEN**
   only `equip()` was called and **no slice was assigned directly** (read-only
   proxy + spies). 〔Unit〕
3. **GIVEN** simulation advances at 60 Hz while rendering runs at 30 fps,
   **WHEN** observed for one second, **THEN** `publish` is called **no more often
   than one call per frame** (F1). 〔Unit〕
4. **GIVEN** a panel is opened, closed and reopened, **WHEN** the save is
   inspected, **THEN** the `session` slice is **unchanged** (R4). 〔Unit〕

### Layout (R3, R5, F2, F3, E1)

5. **GIVEN** a 1024 px viewport, **WHEN** bag and equipment are both open,
   **THEN** they sit side by side with each column `(1024 − 24) / 2 = 500` wide.
   〔UI〕
6. **GIVEN** the viewport is exactly 768 px, **WHEN** the layout is evaluated,
   **THEN** `layout == 'desktop'` and `pair` is reachable (the bound is
   inclusive). 〔Unit〕
7. **GIVEN** a 767 px viewport, **WHEN** the layout is evaluated, **THEN**
   `layout == 'phone'` and **no comparison-column element exists** (it is not
   merely hidden). 〔UI〕
8. **GIVEN** `pair` is open, **WHEN** the viewport shrinks to 767 px, **THEN**
   the bag closes, equipment stays, and the state becomes `phone-single` (E1).
   〔UI〕
9. **GIVEN** E1 has happened, **WHEN** the viewport returns to 1024 px,
   **THEN** the bag **does not reopen on its own**. 〔UI〕
10. **GIVEN** any combination of the knobs, **WHEN**
    `BREAKPOINT_PX >= 2 × PAIR_MIN_COLUMN_PX + GUTTER_PX` is evaluated,
    **THEN** the assertion holds; **if it fails, the build fails**. 〔Unit〕

### Phone boundary (R5)

11. **GIVEN** the equipment panel on phone, **WHEN** the player attempts to equip
    or unequip, **THEN** the control is unavailable (read-only) and the **submit
    button remains available**. 〔UI〕
12. **GIVEN** the phone layout, **WHEN** the panel list is evaluated, **THEN**
    the other six panels' write actions are **all available**. 〔UI〕

### Prohibitions (R7)

13. **GIVEN** two items with different values in the bag, **WHEN** the comparison
    column renders, **THEN** **no** "better / worse" badge, score, or automatic
    sort appears. 〔UI〕
14. **GIVEN** the attributes panel, **WHEN** `unspentPoints > 0`, **THEN** a `+`
    control exists and **no "recommended allocation"** text appears. 〔UI〕
15. **GIVEN** the attributes panel, **WHEN** reset is clicked, **THEN** **no
    confirmation dialog** appears. 〔UI〕
16. **GIVEN** the stance panel, **WHEN** the current stance is checked,
    **THEN** exactly one is selected and there is **no "none" option**. 〔Unit〕
17. **GIVEN** the essence panel, **WHEN** the tier-up control renders,
    **THEN** its copy states that tier-up **does not raise armour penetration**.
    〔UI〕
18. **GIVEN** the filter panel, **WHEN** it renders, **THEN** the current band is
    **continuously visible**, and when `lootBand == 0` with legendary selected
    the **never-drops warning** is shown. 〔UI〕
19. **GIVEN** the bag at 60/60 while `pair` is open, **WHEN** the full-bag marker
    is checked, **THEN** it is **still visible** (E6). 〔UI〕

### Edge cases (E2, E3, E5)

20. **GIVEN** a panel scrolled to the middle, **WHEN** one snapshot publishes,
    **THEN** `scrollTop` **is unchanged** (E2). 〔Unit〕
21. **GIVEN** system 12 has not yet exported "return every point in one call",
    **WHEN** the reset button renders, **THEN** it is **disabled with a visible
    reason** and **emits no** `spendPoint` call (E3). 〔Unit〕
22. **GIVEN** two identical items in the comparison column, **WHEN** the delta
    cells render, **THEN** each is `—` — **not `0`** and **not blank** (E5).
    〔Unit〕
23. **GIVEN** the player clicks submit, **WHEN** the UI feedback is inspected,
    **THEN** there is **only** a quiet "submitted" acknowledgement — **no**
    outcome prediction, **no** "stronger", **no** win probability (Pillar 5:
    the result lives in 15). 〔UI〕

