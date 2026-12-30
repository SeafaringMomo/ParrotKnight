# Save Persistence

> **Status**: Designed (header normalised 2026-12-21)
> **Author**: user + Claude (design-system)
> **Last Updated**: 2026-12-10
> **Last Verified**: 2026-12-10
> **Implements Pillar**: Pillar 2 (路自己会走) — primary, without persistence the absence cannot be measured; Pillar 1 (不死，只退) — no save path may ever cost the character

## Summary

本系统是**存档的调用方**：它决定**什么时候存、存在哪、存失败怎么办**，以及**启动时向谁要哪些数**。系统 1 已经拥有信封的形状与迁移链（`encode`/`load` 是它的纯函数），本系统拿那些函数去碰 `localStorage`——**一个字节都不自己拼**。

它做五件事：

1. **写**：在玩家决策点调 `encode` + `setItem`，并把 `meta.savedAt` 在调用前盖好。
2. **读**：启动时 `getItem` → `load`，把 `loaded` / `fresh` / `salvaged` / `ok:false` 四种结果各走一条路。
3. **答别人的问**：`currentSessionId`（19 等它）、`lastSeenAt` 与缺席秒数（18 等它）、「本次缺席已结算」标记（21 等它）、自动开箱开关（21 读它）。
4. **兜底**：任何 `ok:false` 或 `salvaged` 都**先给导出，再给提示**——因为 Safari ITP 约 7 天删存储，而导出/导入是概念升进 MVP 的唯一保险。
5. **钳制**：把缺席秒数钳到 `IDLE_GAIN_CAP_SEC`（6 h，D-3）再交给 18——18 只声明所需上界，钳制是调用方的责任。`MAX_ABSENCE_SEC` 另作时钟跳变的健壮性上界，不是收益上界。

**它不拥有信封**（系统 1）、不拥有会话内容的语义（19 的 `provenance`、18 的缺席推算）、不组装启动顺序（那是 `src/main.ts` 的契约）。

> **Quick reference** — Layer: `Feature` · Priority: `MVP` · Key deps: `state-envelope-and-migrations, counter-rng`

## Overview

**本系统是两条边界之间的一层薄调用方：一边是 `localStorage`，一边是纯函数。**

```
写：玩家决策 → makeMeta(savedAt) → encode(slices, meta) → setItem(key, bytes)
读：启动 → getItem(key) → load(bytes) → {loaded | fresh | salvaged | false}
```

**它回答四个别人在等的接口**——这是本系统存在的一半理由：

| 消费方 | 它在等 | 本系统怎么给 |
|---|---|---|
| **19** bag-cap | `currentSessionId` | `session` 片的第二个字段；由**缺席边界**推进（R4） |
| **18** offline-simulation | `lastSeenAt`、钳制后的缺席秒数 | `session.lastSeenAt`；`clamp(elapsed, IDLE_GAIN_CAP_SEC)` |
| **21** return-summary-panel | 「本次缺席已结算」标记 | `session.absenceSettled` |
| **21** return-summary-panel | 自动开箱开关 | `session.autoOpenChests` |

**下游（1 个）**：**25 vue-panels**（Stage B）读本系统写的四条失败消息文本（配额/迁移/畸形/ITP），渲染但不撰写——见 `vue-panels.md` §Downstream/§What 25 requires of its upstreams（该行在 `gate-technical-setup-2026-12-29.md` 的 B-4 之前缺失，本行补上以闭合双向性）。

**它不给的东西同样重要**：它**不**组装 `load → migrate → offline → summary` 的顺序。索引明文写着「Boot composition belongs in `src/main.ts` / a bootstrap module, specified as a contract in 17's and 20's GDDs」——**本 GDD 就是那个契约**，而实现在 `main.ts`。让 20 拥有 `bootstrap()` 会使 20 依赖 18，而索引禁止（「20 ← 1, 2 — not ← 18」）。

> **① 会话标识是本系统唯一真正的设计决定。** 它不能是 `savedAt`（19 已否决：刷新页面 = 新会话，玩家重进一次就能把 60 件按 1.0 拆，Pillar 6 的 94 倍被动洞原样重开）。它必须是**持久化的、单调递增的整数**，且**只在真正的缺席边界推进**。用户裁定（2026-12-10）：**离开超过 `ABSENCE_THRESHOLD_SEC = 60` 秒后回来 = 新会话**。这个阈值同时是 `18` 的「要不要跑离线」的判据——**一个数，两个用途，且必须同一个数**，否则会出现「是新会话但没跑离线」（物品按 1.0 拆，但时间没推进）这种自相矛盾的状态。

> **② 存储介质是 `localStorage`，且它的两个失败模式都被显式处理。** 配额（`QuotaExceededError`，多数代码不 catch，玩家会以为存了）与驱逐（Safari ITP 约 7 天，浏览器压力下也可能）。前者是**同步抛异常**，本系统必须 catch 并转入导出路径；后者**无法被检测**（`getItem` 返回 `null`，与首次启动不可区分——系统 1 的 `fresh` 已如实标注这个歧义）。

> **③ 本系统的验收费几乎全在「失败路径」上。** 快乐路径是 20 行代码；难的是 quota 满了、迁移链断了、片畸形了、ITP 把档删了——**每一条都必须给玩家一条出路，而不是一个白屏**。系统 1 的 `salvaged` 与「先导出再提示」就是为这准备的，但它只有在 20 真的实现了那条路径时才成立。

## Player Fantasy

**定位 `[B] indirect`**。`Category: Persistence` → **Foundation/Infrastructure** 行：主 `systems-designer`，辅 `gameplay-programmer`（可行性）、`engine-programmer`（启动集成）。玩家从不「使用」本系统——他只在**它失败时**才意识到它存在。

**一句话幻想**：**「我不在的时候，我没丢东西。」**

**玩家时刻**：三天后打开游戏。**面板说「第 10 层，计入 6 小时」，背包里还在，essence 还在。** 他没想过存储——这正是成功的样子。（一天还是三天不再有差别：D-3 之后超过 6 小时的缺席产出相同，所以「离开多久」这一维在**这里**归零——留在面板上的只有「你不在的时候路走了 6 小时」。）

**为什么是 `indirect` 而不是无幻想**：一个纯基础设施也有它的幻想，而它的幻想是**否定的**——「没有意外」。本系统**成功地不存在**，这本身就是玩家体验的一部分（Pillar 1 的「不死，只退」在存储层的落地：**任何存档路径都不得让玩家付出角色**）。

**这个幻想对设计提出的三条要求**：

| 要求 | 落在哪 |
|---|---|
| 存档**永不静默失败** | R6 / R9：`setItem` 抛异常必须被 catch 且转入导出 |
| 存档**永不被悄悄降级** | R7：`salvaged` 必须让玩家看见「哪部分没读回来」 |
| 玩家**永远有出路** | R8：任何失败路径都给导出按钮 |

**这个幻想不承诺什么**：

1. **不承诺「永不丢档」。** Safari ITP 会在约 7 天后删除 localStorage，浏览器可能因压力驱逐。**这些本系统检测不到、也阻止不了。** 它只承诺：**在你还能操作的时候，给你一条拿回数据的路**（导出/导入）。
2. **不承诺「跨设备同步」。** 那是系统 32（Beta）。MVP 只有导出/导入这份手动备份。
3. **不承诺「自动保存你的每一步」。** 它在**决策点**存（用户裁定 2026-12-10）——自动战斗的中间态不落盘。**代价**：崩溃会丢失当前层的进度，从层起点重来。**这是有意的**：层是最小存档粒度（系统 10 的 E8），而 60 Hz 里存档会让主线程卡死。

> **一个诚实的限制。** 本系统最坏的失败模式是**玩家以为存了，其实没存**（`setItem` 抛 `QuotaExceededError` 而没人 catch）。这个概念在第 558 行已经点过。所以本系统最重要的 AC 不是「能存」，而是 **AC-X：配额满时必须转入导出路径，且玩家看见了一条提示**。这条只在配额真的满时才运行——**必须在测试里注入一个小的假配额来强制它运行**（系统 1 的 F2 已写明「测试可注入小值」）。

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
- **`absent` 在交给 18 前钳到 `IDLE_GAIN_CAP_SEC`**（R5，6 h，D-3）。
- **`fresh` 时 id = 1**，不是 0——0 保留给「无会话」（19 的 `pickedAt === undefined` 走 `carriedOver`，若 id 也是 0，`undefined == 0` 的近似就会误判，**19 已明确用 `===` 防这一点**；本系统不制造这个陷阱）。

**为什么 id 是 `+1` 而不是时间戳**：时间戳会随系统时钟跳变（用户改时间 → id 倒退 → 已经「本会话」的物品变成「跨会话」，或反过来）。**单调整数不依赖时钟。**

**R5 — 缺席秒数在交给 18 前钳制到 `IDLE_GAIN_CAP_SEC`（D-3，2026-12-25）。**

```
elapsedFor18 = min(absent, IDLE_GAIN_CAP_SEC)    # IDLE_GAIN_CAP_SEC = 21600 (6 h)
```

**这是 Pillar 6「练不到答案」在「时间」这一维上的落点。** 一次缺席无论多长，最多推进 **6 小时**的离线收益。更长的缺席**不产生任何额外的东西**——不再有层、不再有 XP、不再有掉落、不再有宝箱。

| 缺席 | 实际模拟 | 归还给玩家的 |
|---|---|---|
| 1 h | 1 h | 1 h 的进度 |
| 6 h | 6 h | 6 h 的进度 |
| 8 h（典型） | 6 h | **6 h** —— 后 2 h 是死的 |
| 24 h | 6 h | **6 h** |
| 7 d（Safari ITP 边界） | 6 h | **6 h** |

> **为什么是 6 小时，不是「不封顶」。** 旧上界是 `MAX_ABSENCE_SEC = 604800`（168 h），等价于**不封顶**——而那次缺席在 11.67 h 后就停在 `floor-cap`，剩下的 156 小时不产生任何 tick。**所以旧的「上界」只是防止整数溢出，不是一条经济规则。** 6 h 才是：它让「多挂两小时」与「少挂两小时」产出相同，于是**回归频率不再是强度的函数**。
>
> **6 h 是从现有锚点**反推**的，不是随手取的。** 系统 10 的锚点是 **40 min/层**（2,400 s），6 h = 21600 s ≈ **9 层**。一次 6 h 缺席能把队伍从层 1 推到约层 10（含 Boss 10 的检验），**但不含 Boss 15**——玩家必须在**第二次缺席**才能摸到最后一关。这是 D-3 要的「样本量 ≥ 2 次回归」：一次回归走不完全部内容，所以「第一次回来就走完、此后再无选择」的局面消失。
>
> **代价：`MAX_ABSENCE_SEC` 仍是 604800，但只用于「钳制异常时钟跳变」，不再定义收益。** 两个数分工：`MAX_ABSENCE_SEC` 防 `Date.now()` 跳变到十年后；`IDLE_GAIN_CAP_SEC = 21600` 定收益上限。**不要合并它们**——一个是健壮性，一个是设计。

> **这改变了 `AbsenceOutcome` 的含义，没改形状。** `elapsedUsed` 现在通常等于 `21600` 而不是 `absent`；`time-expired` 停法现在几乎总在 6 h 触发（除层数先到 `floor-cap`）。18 的 F3 优先级不变，因为 `time-expired` 本来就是最低优先级。**21 的「缺席时长」那一行应显示「你离开了 10 小时，其中 6 小时计入进度」，而不是「10 小时」**——否则玩家会以为后 4 小时算了却没给东西。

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

**R11b — 三个 `session` 写者函数，让「唯一写者」是一条可执行的规则（C-10 / W-6）。**

R10 说本系统是 `session` 片的唯一写者，但旧稿**没有任何写者函数**——21 直接置 `absenceSettled`、22 直接改 `lastSeenAt`/`currentSessionId`、25 需要写 `autoOpenChests`，三个调用方都在自己赋值。那让 R10 变成一句无人履行的声明。

三条具名写者，全部是纯函数，返回新片：

```ts
settleAbsence(session)              -> SessionSlice   // absenceSettled = true（21 屏 2 结束后调）
setAutoOpenChests(session, on)      -> SessionSlice   // 25 的 settings 面板调（C-10）
advanceSession(session, now)        -> SessionSlice   // lastSeenAt 高水位 + 缺席判定，R4 的语义（22 与启动路径调）
```

- **21、22、25 都只调这三条，不直接赋值。** 21 的 R11 写「置位」的地方改为调 `settleAbsence`；22 的 R4 改为调 `advanceSession`；25 的 settings 改为调 `setAutoOpenChests`。
- 三条都不触 `localStorage`；落盘仍是调用方的 `save(...)`。
- `advanceSession` 的 `now` 是 Unix 秒，由调用方给（20 的启动路径用 `Date.now()`，22 用 `lastSeenAt + elapsedSeconds`）。

> **C-10：自动开箱开关的完整链路现在闭合。** `session.autoOpenChests`（默认 true）→ 25 的 settings 面板显示并写 → `setAutoOpenChests` → 11 读它决定「累积时即开 vs 入队」。此前这条链在「谁写」处断掉，而默认 `true` 让 11 一直自动开箱，21 的屏 2（art bible §2.3 状态 5 的唯一承载）**对每个玩家都不可达**。

**R12 — 本系统不拥有导出的 UI，只拥有导出所需的字节。**

`raw` 是 `string`（已编码的 JSON）。**`download` 与 `paste` 的界面归 25**（或其前的临时 HTML）。本系统保证：**任何 `ok:false` 结果都携带 `raw`**（系统 1 的 C-4 已保证），且本系统把它原样转交。

**R13 — 启动顺序是一条契约，不是一个函数。**

**顺序**（写在这里供 `src/main.ts` 实现，**本系统不实现它**）：

```
1. load()                    → SliceMap | salvaged | fresh | fail
2. 计算 absent（R4）          → 推进 session、钳制 elapsed
3. 若 absent > ABSENCE_THRESHOLD_SEC:
     18.simulate(state, elapsedFor18, tuning)
        → { state' : SliceMap, outcome : AbsenceOutcome, diagnoses : Diagnosis[] }
     state ← state'                      ← 返回的新状态必须被接住
4. 若 absenceSettled 为假:
     21.present(outcome, queue)          ← 两参；诊断标量在 outcome.failedAxes 里
     → SummaryView（交给 25 渲染）
5. → 世界层（用第 3 步的 state'）
```

**第 2 步必须在第 1 步之后、第 3 步之前**：`absent` 需要 `lastSeenAt`（从存档读），而 18 需要钳制后的 `absent`。

> **N-6：旧稿的三行调用全是错的，已修正（2026-12-24）。** (a) `18.simulate(state, elapsedFor18)` 只有两参，而 18 的签名是三参 `simulate(state, elapsedSeconds, tuning)`（`offline-simulation.md:81`）。(b) `21.present(outcome, queue, diag)` 有三个参数，而 21 **明文删掉了第三个**（`return-summary-panel.md:102`：「签名里没有第三个 `diag` 参数」），诊断标量就在 `outcome.failedAxes` 里。(c) 旧稿**丢掉了 `simulate` 返回的 `state'`** —— 三步算完一整个缺席却把结果扔了，世界层会用读档时的旧状态。三处任一单独存在，启动路径就不可实现。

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
| **18** | `elapsedFor18 ∈ [0, 21600]`（`IDLE_GAIN_CAP_SEC`），整数秒，**已钳制** |
| **21** | `absenceSettled` 在屏 2 完成后才置真；`autoOpenChests` 默认真 |
| **所有** | 任何失败路径都交出一个 `raw` 字符串 |

## Formulas

**本系统只有两个公式，都是整数边界运算。** 全部字面量已在 Python 中复算（2026-12-10）。

### F1 — 缺席时长、会话判定与钳制

The absence-resolution formula is defined as:

```
absent(lastSeen, now)  = (lastSeen == 0) ? 0 : max(0, now − lastSeen)
newSession(lastSeen, now) = (lastSeen == 0) OR (absent > ABSENCE_THRESHOLD_SEC)
elapsedFor18          = min(absent, IDLE_GAIN_CAP_SEC)      # 收益上限，D-3
absentGuarded         = min(absent, MAX_ABSENCE_SEC)        # 时钟跳变护栏，不进收益
lastSeen'             = max(lastSeen, now)
```

**Variables:**

| Variable | Type | Range | Source | Description |
|---|---|---|---|---|
| `lastSeen` | int | 0 – 2⁵³ | `session.lastSeenAt` | 整数秒 Unix；0 = 从未存过 |
| `now` | int | 0 – 2⁵³ | `floor(Date.now()/1000)` | 当前整数秒 |
| `ABSENCE_THRESHOLD_SEC` | int | **60** | 本系统 | 超过它 = 新会话 + 跑离线 |
| `IDLE_GAIN_CAP_SEC` | int | **21600**（6 h） | 本系统（D-3） | **收益上限**：交 18 的缺席最多推进这么久 |
| `MAX_ABSENCE_SEC` | int | **604800** | 系统 18（其 E13） | **时钟跳变护栏**（168 h），不再定义收益（R5） |
| `absent` | int | 0 – 2⁵³ | calculated | 真实缺席秒（未钳制） |
| `elapsedFor18` | int | **0 – 21600** | calculated | 交 18 的值（已钳制到收益上限） |

**Output Range:** `absent ≥ 0`；`elapsedFor18 ∈ [0, 21600]`。

**Example（全部复算 2026-12-10）：**

| `lastSeen` | `now` | `absent` | `elapsedFor18` | 新会话? | `lastSeen'` |
|---|---|---|---|---|---|
| 0（fresh） | 1795000000 | 0 | 0 | **是**（id → 1） | 1795000000 |
| 1795000000 | +30 s | 30 | 30 | **否**（刷新页面） | 不变 |
| 1795000000 | +61 s | 61 | 61 | **是** | 1795000061 |
| 1795000000 | −100000 s（回拨） | **0** | 0 | **否** | **1795000000（不后退）** |
| 1795000000 | +7 d | 604800 | **21600** | 是 | 1795604800 |
| 1795000000 | +10⁹ s | 1000000000 | **21600** | 是 | 2795000000 |

**Invariants:** `elapsedFor18 ≤ IDLE_GAIN_CAP_SEC` 恒成立；`lastSeen'` 单调不减；**`elapsedFor18 ≤ absent` 且只在 `absent > IDLE_GAIN_CAP_SEC` 时严格小于**；时钟回拨后 `absent` 为 0 直到时钟越过 high-water mark。

> **例表后两行的 `elapsedFor18` 是 21,600，不是 604,800（2026-12-28）。** D-3 把收益上限从「不封顶」改成 6 h，但 F1 公式、变量表和例表一度仍是 `MAX_ABSENCE_SEC`——**R5 的散文改对了，可执行部分没改**。同一类缺陷在 AC 8/9 里更直接：按 R5 实现，那两条会返回 21,600 而不是 604,800，即测试必然失败。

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

## Edge Cases

**E1 — 存储被禁用（隐私模式 / 跨源 iframe / 用户禁用站点数据）。**

`getItem` 本身可能抛 `SecurityError`，不只是 `setItem`。

**处置**：**捕获 `getItem` 的异常**，视同 `fresh`（不阻止启动），并在 `setItem` 时返回 `storage-unavailable`。**玩家仍可玩游戏，但每次决策都会显示一次「无法保存」。**

**不阻断启动**——一个因为浏览器设置就拒绝运行的游戏，比一个能玩但存不了的游戏更糟。

**E2 — 配额满（`QuotaExceededError`）。**

返回 `{ ok:false, reason:'quota-exceeded', raw }`，**UI 显示「存储空间不足，请导出你的存档」+ 导出按钮**（R8）。

**不自动清理**：不删旧档、不删其他键、不尝试压缩。**本系统不知道哪些键是它的**，删错东西比存不下更糟。

**E3 — 首次启动与存档被驱逐不可区分。**

`getItem` 返回 `null` → `fresh` → `currentSessionId = 1`、**无任何提示**（R9）。

**这是本系统唯一「不能更好」的地方。** 若 ITP 删了档，玩家看到的是回到第 1 层——**与第一次玩一模一样**。

**E4 — 系统时钟回拨。**

`absent = max(0, …)` 钳成 0；`lastSeenAt = max(旧, now)` 不后退（F1）。

**结果**：玩家把时间往回拨，**得不到任何缺席**，也**不会**把 `currentSessionId` 推进。往前拨会得到一次大缺席——**但它在交 18 前被钳到 `IDLE_GAIN_CAP_SEC = 6 h`（R5，D-3）**，所以往前拨多久都只拿到同样的 6 小时进度，与正常离开 6 小时**逐位相同**。D-3 之前这个方向还有「一次全通关」的诱惑（168 h 足以走完 15 层）；现在没有了——**6 h 只推到第 10 层，到不了 `floor-cap`**（18 的锚点表）。**没有取巧空间。**

**E5 — 存档写到一半页面关闭。**

`localStorage.setItem` **是原子的**（要么写入要么不写），所以不存在「半个 JSON」。**要么是上一份存档，要么是新的一份。**

**代价**：最后一次决策丢失。R14 明确不做延迟批量写——那是用「可能丢一大段」换「少写几次」，方向错了。

**E6 — 两个标签页同时玩。**

后写的赢（`localStorage` 无事务）。**本系统不做锁**——锁需要一个本系统不拥有的存储原语，且「两个标签页」不是 MVP 的目标场景。

**但这会造成 `currentSessionId` 交错**：标签 A 推进到 2，标签 B 仍以为自己是 1，B 存档后 A 的推进被覆盖。**处置**：接受。**记录为 OQ2。**

**E7 — `session` 片缺失（旧档 v1 或信封 `make`）。**

信封的 C-3 阶段 6 会用 `make()` 填充。本系统的 `make` 必须返回：

```ts
{ currentSessionId: 1, lastSeenAt: 0, absenceSettled: true, autoOpenChests: true }
```

**`lastSeenAt: 0` 是关键**——F1 里 `lastSeen == 0` 表示「从未存过」，`absent = 0`，**不会凭空生成一次缺席**。若误写成 `make → lastSeenAt = now`，新档会在第一次启动时得到 `absent = 0`，那没事；但如果 `make` 被用于**缺席片填充**（已有别的片、只是缺 session），`lastSeenAt = now` 会让一次真实缺席静默消失。**0 是唯一安全的默认。**

**E8 — `session.currentSessionId = 0`（损坏存档）。**

`load` 的 `parse` 会拒（`slice-malformed`）——因为本系统的 `parse` 要求 `≥ 1`（R10）。

**为什么不修正成 1**：0 是「无会话」的保留值（R4），把它当 1 会让旧档的物品被误判成 `thisSession`（19 的 1.0 通道）。**拒绝是对的。**

**E9 — `absenceSettled` 为假但 `chests.queue` 为空。**

21 的 E1：跳过屏 2，直接进世界层，**并把 `absenceSettled` 置真**。

**本系统的职责**：允许这个置位发生（R11 只说屏 2 完成后置真，屏 2 被跳过也算完成）。

**E10 — 玩家导出了一份存档，又粘贴回来。**

**导入是一条独立的路径**（`import(bytes)` → `load(bytes)`），走同一套 `load` 与迁移链。

**导入成功后必须立即 `save()`**——否则玩家以为导入了，下次启动还是旧档。

**导入失败时不得覆盖现有存档**（系统 1 的 C-4：失败不写入）。

**E11 — `encode` 返回 `ok:false`（`unserializable` / `invalid-meta` / `unregistered-slice-key`）。**

这是**代码缺陷**，不是玩家问题（系统 1 的 C-5：`BigInt`、循环引用、未注册的片键）。

**处置**：返回 `{ ok:false, reason: enc.reason }`，**不显示给玩家**（那是内部错误），但在 console 记 error。**不 fallback 到"存上一次成功的字节"**——那会让玩家以为新的决策存了。

**E12 — `now` 超过 `Number.MAX_SAFE_INTEGER`。**

不可能（2⁵³ 秒 ≈ 2.85 亿年）。**不检查**，但 `parse` 拒绝非整数（信封的 `{string→int}` 已覆盖）。

**E13 — 玩家在屏 2 中途关闭页面。**

`absenceSettled` 仍为假（R11 只在屏 2 完成后置真）→ 下次启动重新显示面板，从剩余箱继续（21 的 E9）。

**代价是「同一个面板看两次」，收益是「不丢没开的箱」**——后者是 Pillar 1，前者只是重复。

**E14 — `ABSENCE_THRESHOLD_SEC` 边界正好 60 秒。**

`absent = 60` → **不是新会话**（`>` 而不是 `≥`），且**不跑离线**。

**为什么用 `>`**：60 秒是「刷新一下喝口水」的上界，把它算作缺席会让每次刷新都产生一个 60 秒的 `AbsenceOutcome`（面板上说「你离开了 1 分钟，走了 0 层」）。**60 秒内回来，什么都不该发生。**

> **这条同时决定了 18 的 `elapsedSeconds = 0` 不调 `resetAbsence` 是否被触发**：`absent ≤ 60` 时本系统根本不调 `simulate`，所以 18 的 E1 在这个路径上不会被执行。**两条防线独立成立，互为兜底。**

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
| **18** | `elapsedFor18 ∈ [0, 21600]`（`IDLE_GAIN_CAP_SEC`），整数秒，已钳制 |
| **21** | `absenceSettled` 在屏 2 完成后才置真；`autoOpenChests` 默认真 |
| **所有** | 任何失败路径都交出一个 `raw` 字符串 |

### 本系统不依赖 18 —— 这是硬约束

索引 C-3 段原文：「**20 save-persistence is ← 1, 2 — not ← 18.**」理由：让持久化依赖全项目最难的系统，既堵住导出/导入按钮（概念升进 MVP 的廉价保险），又把启动顺序藏进一个系统。

**所以 R13 的启动顺序是契约，不是函数。** 本系统**不提供** `bootstrap()`；`src/main.ts` 按 R13 的顺序调 1 / 18 / 21。

> **这是一条容易被"顺手实现"破坏的约束。** 一个 `bootstrap()` 只需 20 行，看起来完全合理——但它会让 20 的测试依赖 18，而 18 依赖 12 个系统。**测试半径会从 2 个系统变成 14 个。**

## Tuning Knobs

**本系统只有四个旋钮，且都不是平衡数值。** 其中 `IDLE_GAIN_CAP_SEC` 是唯一真正的**经济**旋钮（D-3，2026-12-25 由 6 h 定收益）；其余三个是工程阈值。

| 旋钮 | 值 | 安全范围 | 调大 | 调小 |
|---|---|---|---|---|
| `ABSENCE_THRESHOLD_SEC` | **60** | 30 – 300 | 300 时「刷新一下」变成新会话并跑离线，产生大量无意义面板 | 30 时慢网络重载会被判成缺席 |
| `IDLE_GAIN_CAP_SEC` | **21600**（6 h） | 3600 – 43200 | 回归得越久给得越多，「多挂机」重新变成收益函数（Pillar 6 失效） | 一次缺席推不过一层，「回来就是原地」 |
| `MAX_ABSENCE_SEC` | **604800**（168 h） | 86400 – 604800 | 时钟跳变护栏放宽，无机制影响 | **不影响收益**（`IDLE_GAIN_CAP_SEC` 才是上限）；不要调小到低于 `IDLE_GAIN_CAP_SEC` |
| `STORAGE_KEY` | `'parrotknight.save.v1'` | 固定 | — | — |

**`ABSENCE_THRESHOLD_SEC` 是唯一会影响体验的一个**：它与 18 的离线判定**共用同一个数**（F1 的告诫），所以改它必须同时改 18 的 R13 条件——**它们不是一个系统的旋钮，是两个系统共用的一个常量**。

**不动的量**：

| 量 | 值 | 为什么不是旋钮 |
|---|---|---|
| `QUOTA_CHARS` | 5,242,880 | 平台常量（系统 1 的 F2） |
| `budgetMs` | 2 | 系统 1 的工程阈值 |
| 写入时机表 | R3 的 8 行 | 是定义不是参数 |
| `currentSessionId` 增量 | +1 | R4，是定义 |

## Visual/Audio Requirements

**本系统没有自己的视觉或音频。** 它只在**失败时**产生一句提示与一个按钮。

| 场景 | 呈现 | 归属 |
|---|---|---|
| `quota-exceeded` | 「存储空间不足，请导出你的存档」+ 导出按钮 | 本系统定措辞，25 做界面 |
| `storage-unavailable` | 「此浏览器不允许保存，请导出你的存档」+ 导出按钮 | 同上 |
| `salvaged` | 「部分数据未能读回：<lost>」+ 导出按钮 | 同上 |
| `ok:false` | 失败原因 + 导出 + 重试 | 同上 |
| `fresh` | **无提示** | — |

**配色与字号**：交 art bible §4.5（判红 `#FF6B5E` 用于失败提示，骨白正文）。**本系统不新增颜色。**

**声音**：**无。** 存档失败是安静的——一条音效会让它像一次事件，而它是一次需要修复的状态。

## Game Feel

**本系统的 Game Feel 是「不被察觉」，具体三条：**

1. **成功时完全无声。** 不显示「已保存」、不闪图标、不放音效。**每一款显示「已保存」的游戏，都在教玩家怀疑它没保存。**
2. **失败时说得具体。** 「存储空间不足」与「此浏览器不允许保存」的**修复动作不同**（一个删东西，一个换浏览器/关隐私模式）——所以不能共用一句「保存失败」。
3. **永不阻断游戏。** 除了 `load` 返回 `ok:false`（存档读不出来）之外，**没有任何路径拒绝启动**。存不下就存不下，玩家还能玩。

**为什么 3 是硬规则**：一个因为浏览器设置就白屏的游戏，玩家会认为**游戏坏了**，而不是**浏览器受限**。而本系统的 Pillar 1 承诺是「不死，只退」——**一个拒绝启动的游戏连"退"都做不到**。

## UI Requirements

**本系统不拥有界面，但拥有四句话与一个按钮的语义。** 具体渲染归 25。

| 元素 | 规则 |
|---|---|
| 提示文案 | 按 `reason` 分支，**四类各一句**，不共用 |
| 导出按钮 | **任何失败路径都出现**，且**在提示文字之前**（R8 的顺序） |
| 重试按钮 | 仅 `ok:false` 时出现（`quota-exceeded` 给「重试」会误导——删东西是玩家的事） |
| 自动消失 | **禁止**。失败提示必须玩家手动关掉 |
| 「已保存」类提示 | **禁止** |

**导出/导入的具体形态**（下载文件 vs 复制文本 vs textarea）：**归 25**。本系统只交 `raw`。

> **缺失的前置（如实记录）**：`design/ux/` 与 `design/accessibility-requirements.md` 都不存在，`docs/engine-reference/web/modules/` 也不存在——**本系统的界面部分未对 UX 规范或已钉版本的引擎核对过**。与 21 的 AC38 同一条限制，见 OQ4。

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

**39 条，分 7 组。**〔Unit〕需要注入假的 `localStorage`（系统 1 的 F2 已写明「测试可注入小值」）；〔Integration〕需要真实系统 1；〔Manual〕需要人工确认。

### Group A — 会话标识（R4 / F1）

1. **GIVEN** 无存档，**WHEN** 首次启动，**THEN** `currentSessionId = 1`、`lastSeenAt = now`。〔Unit〕
2. **GIVEN** `lastSeenAt = T`、`currentSessionId = 5`，**WHEN** 30 秒后启动，**THEN** id 仍为 5，**不跑离线**。〔Unit〕
3. **GIVEN** 同上，**WHEN** 61 秒后启动，**THEN** id = 6 且 `elapsedFor18 = 61`。〔Unit〕
4. **GIVEN** 恰好 60 秒，**WHEN** 启动，**THEN** **不换 id、不跑离线**（`>` 而非 `≥`，E14）。〔Unit〕
5. **GIVEN** 系统时钟回拨 100,000 秒，**WHEN** 启动，**THEN** `absent = 0`、id 不变、`lastSeenAt` **不后退**。〔Unit〕（E4）
6. **GIVEN** 回拨后再过 61 秒真实时间，**WHEN** 启动，**THEN** `absent` 仍为 0（high-water mark 未越过）。〔Unit〕（F1 的告诫）
7. **GIVEN** 任意启动序列，**WHEN** 检查 `currentSessionId`，**THEN** 单调不减，且**一次启动最多 +1**。〔Unit〕

### Group B — 钳制（R5）

8. **GIVEN** 缺席 100,000 秒，**WHEN** 计算 `elapsedFor18`，**THEN** = **21,600**（`IDLE_GAIN_CAP_SEC`，D-3）。〔Unit〕
9. **GIVEN** 缺席 7 天（604,800），**WHEN** 计算，**THEN** = **21,600**（截断到 6 h，D-3）。〔Unit〕
9b. **GIVEN** 缺席 20,000 秒（< 6 h），**WHEN** 计算，**THEN** = 20,000（**未被截断**）。〔Unit〕
10. **GIVEN** 任意 `absent`，**WHEN** 计算，**THEN** `elapsedFor18 ≤ 21600` 且 `elapsedFor18 ≤ absent`。〔Unit〕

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

## Open Questions

**OQ1 — `ABSENCE_THRESHOLD_SEC = 60` 与 18 的离线判定共用，但是两个系统的常量。**

R4 换会话与 R13 跑离线**必须是同一个数**（F1 的告诫）。当前它写在**本系统**里，18 的 R13 条件引用它。

**风险**：若 18 的实现硬编码了 `elapsedSeconds > 0`，两个数就会分叉。**18 的 R13 需要写成「调用方给的 `absent > ABSENCE_THRESHOLD_SEC` 才进入 simulate」**，而不是自己判断。

**待办**：在 18 的 GDD 里补一句指向本系统的常量。**记为 X9。**

**OQ2 — 两个标签页会让 `currentSessionId` 交错（E6）。**

标签 A 推进到 2，标签 B 仍以为 1，B 存档覆盖 A。**当前接受**，因为「两个标签页」不是 MVP 目标场景。

**但如果概念第 612 行的导出/导入是玩家常用的手动备份方式**，多标签页操作会变常见（一个标签玩、一个标签导入）。**那时需要重新评估**——可能的解法是 `storage` 事件监听（但增加了跨标签页的隐藏状态）。

**OQ3 — MVP 阶段导出/导入没有界面着陆点（X7）。**

概念把它升进 MVP（「Safari ITP 约 7 天后删 localStorage」），但 System 25（Vue 面板）在 Stage B。**Stage A 需要一个临时 HTML 实现**，否则这条 MVP 承诺在 Stage A 无法验收。

**建议**：本系统附一个最小 HTML（一个 textarea + 两个按钮），在 Stage A 使用，Stage B 被 25 替换。**待裁定。**

**OQ4 — 本系统的 UI 部分未对 UX 规范核对（AC38 仍是 NOT ASSESSED）。**

`design/ux/return-summary.md` 已于 2026-12-11 写好，但它**不覆盖本系统**——20 的四条失败提示属于另一个界面（启动失败屏）。`design/accessibility-requirements.md` 仍不存在。

**仍需 `/ux-design boot-failure`（或并入模式库）。** 本系统的 UI 比 21 小得多（四句话 + 两个按钮），但「一个失败提示」的屏幕阅读器语义不是可选的。

**OQ5 — `currentSessionId` 的上界是 2³¹−1，但 `lastSeenAt` 是 2⁵³。**

两者精度不同。`currentSessionId` 每会话 +1，2³¹ 次会话 ≈ 每天一次也要 588 万年，**不是问题**。但若未来有人改成「每次启动 +1」，活跃玩家十年约 36,500 次——**仍不是问题**。

**记录以防被当成缺陷**：这不是不一致，是「会话数远少于秒数」的自然结果。

**OQ6 — E5（写到一半关闭）依赖 `localStorage.setItem` 的原子性。**

规范如此，但**没有在三个目标浏览器实测过**。若某个浏览器实现成非原子，会出现半截 JSON，而 `load` 会给 `malformed-envelope`——那会走失败路径（有导出），不是静默损坏。

**风险低，但需在垂直切片时确认一次。** 记为待测。

## 变更记录

**2026-12-10 创建。** 由 `/design-system save-persistence` 逐节撰写（用户以「按照你的建议执行」启动）。

**五个用户在 Phase 2 的裁定**：会话标识由**缺席边界**定义（不是每次启动、不是按日）；存储介质 **localStorage**；缺席阈值 **60 秒**；保存时机**只在决策点**；启动顺序**只给契约**（20 不拥有 `bootstrap()`）。

**已复算的字面量**（Python，2026-12-10）：`absent` 在 fresh/30 s/61 s/回拨 100,000 s/7 d/10⁹ s 六种情形的取值；`elapsedFor18` 钳制后恒 ≤ 21,600（D-3，2026-12-28 复算）。

**发现并修正的设计错误**：初稿 `lastSeenAt = now` 会让时钟回拨后产生一次伪造的 61 秒缺席。改为 `max(旧值, now)` 的 high-water mark（F1 的告诫、E4、AC5）。

**2026-12-28 — D-3 的 6 h 上限补进可执行部分。** R5 的散文早已写 6 h（`IDLE_GAIN_CAP_SEC = 21600`），但 F1 公式、变量表、例表、两处下游承诺、AC 8/9/10 仍是旧的 `MAX_ABSENCE_SEC = 604800`——**任何按 R5 实现都会让 AC 8/9 失败**。已改：F1 用 `IDLE_GAIN_CAP_SEC` 定收益、`MAX_ABSENCE_SEC` 降为时钟护栏；例表 +7d/+10⁹s 两行改为 21,600；新增 AC 9b（20,000 s 不截断）；Tuning Knobs 增 `IDLE_GAIN_CAP_SEC` 并注明 `MAX_ABSENCE_SEC` 不影响收益。同时回填系统 18 的 `elapsedSeconds` 范围（604800 → 21600），那是同一契约的接收端。AC 计数 38 → 39。

**关掉的别人家的欠账**：19 的 X2（`currentSessionId`）、21 的 X2（`absenceSettled`）、21 的 X7（`autoOpenChests`）、18 的 E13（钳制）。
**仍欠的**：系统 1 的下游表需回填（X1）；19 与 21 的 GDD 需标注「已由 20 提供」（X4 / X5）；18 的 R13 需引用本系统常量（X9）。
