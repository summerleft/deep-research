# DeepResearch · 进度（live status）

> 给**新会话 / 新 agent 快速接续**用。详细愿景/规格仍看 `PROJECT.md` / `PRD.html` / `TD.html`。
> 最近更新：2026-08-02（**Phase 3 全部完成**，已 merge `main`；下一步 Phase 4）。

## 当前状态（Phase 3 完成，已 merge `main`）
- ✅ **Phase 2 已 merge `main`**（`6795e9c`）。
- ✅ **Phase 3「工程灵魂」全部完成并 merge `main`**（分支 `phase-3-engineering-soul`）：
  - **R1 critic**（`4e57285`）：对抗质疑，挑 ≤3 弱点 + confidence。
  - **R2 critic-actor 循环**（`2ba7488`）：草稿→质疑→改稿；收敛双条件（confidence≥0.8 **或** 2 轮）；Markov 注入（每轮只带最新 draft+意见，critic 每轮复审全文=回归保护）；改稿「增强项非闸门」失败降级。
  - **R3 cost tracking**（`c074662`/`8761f8a`）：session_id 经请求头 `x-litellm-spend-logs-metadata` 跨进程归因 → LiteLLM `generic_api` callback → 后端 webhook → 自己的 `llm_calls` 表。cost 用 LiteLLM 值（SDK `total_cost_usd` 是 Claude 价、弃用）。**LiteLLM 用独立 `litellm` 库**（共用 schema 会被 Prisma reconcile 时 DROP 掉我们的表）。
  - **R4 cost 实时可视化**（`77d5af5`）：`agent/costBus.ts` 迷你 pub/sub（Map<sessionId,EventQueue>）把 webhook 事件路由回正在跑的 SSE → `cost_update`。已知局限：仅单进程，多实例需 Redis pub/sub。
  - **R5 前端对齐设计稿**（`5b44ce0`）：三栏（左编排 320px + 中答案 + 右 cost 栏 240px，<1280px 隐藏）；CostRail / critic 紫卡片 / completeness 批注；设计稿 `ui-design/{index,completed}.html`。
  - **R6 eval 数据集**（`aa277b3`）：`eval/dataset.jsonl` 15 题（比较/综述/时效各 5）+ ground-truth `must_cover_facts`（查外部权威源草拟）；`doc/EVAL.md`。⚠️ 已知局限：ground truth 由 Claude 草拟而 Claude 又是 Phase 4 的 judge+对比臂 → 相关性偏差，已在 EVAL.md 标注。
  - **状态机 bug 三层修**（`0cc3583`）：草稿丢失（flag 悬空 / 事件类型复用 / 清理分散）+ reducer 回归测试。
  - **单元测试**（`4677ebe`）：vitest，后端 30（json 韧性 / sourceRegistry / concurrency）+ 前端 3（reducer 回归）=33。`pnpm test` 一键跑。
- 🔜 **下一步：Phase 4**（评估 runner `eval/run.ts` + LLM-as-judge `eval/judge.ts` + 三组对比跑 + README insight 三件套）。

## Phase 3 关键诊断：`Reached maximum number of turns (1)`（接续必读）
- **现象**：critic / 改稿间歇性报此错 → 频繁降级，critic-actor 循环大多没真跑起来。
- **根因（实测坐实，非猜）**：`claude` 二进制过 `ANTHROPIC_BASE_URL` 代理（LiteLLM）时，**偶发把流式 `message_delta` 的 `stop_reason` 解析成 `null`**（本应 `end_turn`）→ SDK agent loop 判「这轮没说完」→ 想续写 → 撞 `maxTurns:1` → 报错。**上游 claude-code#16785，closed as not planned（不修）。**
- **证据链**：① 直压 LiteLLM 8/8 `stop_reason` 全合法（非 LiteLLM 锅）；② 后端日志 `[ede_diagnostic] stop_reason=null`（null 是过二进制后才出现）。
- **证伪的弯路（别再走）**：`thinking:{type:'disabled'}` 抓包证实被 SDK 翻译成**省略字段**（`thinking=None`）、DeepSeek 仍推理 → **无效**，已撤。换 pro 模型不治（同为 reasoning 模型、同根因）。调大 maxTurns 反而让模型硬续写垃圾（曾坏 planner）。
- **对策 = 韧性层**（bug 不可修只能兜）：有界重试（critic/改稿均 3 次）+ 优雅降级。重试天花板：失败非独立时（密集抖动）会 N 次全挂——见过 critic 3 连挂。
- **面试金句**：这是「伪错误」——模型其实答完了，只是「我说完了」的信号丢了 → loop 以为要续 → 撞轮数上限。

## R3 cost tracking 调研定稿（**代码未动，动手前读这段**）
**目标**：每次 LLM 调用落一行 `llm_calls`（tokens/cost/model/latency），cost 用 LiteLLM 的（PRD 硬约束：别自己算）。R4 再加实时 SSE `cost_update`。

**实测结论（都抓包/直连验证过，非猜）**：
- **cost 从哪拿**：LiteLLM **响应头** `x-litellm-response-cost-original`（正确 DeepSeek 价，实测 $2.128e-05/次）。SDK `result.total_cost_usd` **是错的**——按 Claude Opus 价算（$0.1254 vs 真实 $0.00002，差 ~36×，且 result 文本自称 Claude）→ **弃用**。
- **tokens**：SDK `result.usage.{input,output}_tokens` 可用，但注意是**真实发送量**：默认每次调用被二进制注入 **26 个默认工具定义 + CLAUDE.md** ≈ 2.4 万 input tokens（请求体 100KB）。实测传 `options.tools:[]` → 砍到 2687（-89%），是独立优化线（省钱 + 净化 prompt，未做，记 backlog）。
- **join key（R3 核心解）**：设 env `ANTHROPIC_CUSTOM_HEADERS='x-litellm-spend-logs-metadata: {"session_id":...}'` → **抓包证实二进制如实透传给 LiteLLM** → LiteLLM 落 spend 时带上 → 按 session_id 把 cost 对回某次 research。
- **LiteLLM 落库**：需给 litellm 容器配 `DATABASE_URL` 指向 postgres 容器（现 config.yaml 只有 master_key，**未配 → 现在不落 spend**）；带 DATABASE_URL 首启自动建它自己的 spend 表。callback：`litellm.integrations.custom_logger` / success_callback 可实时 push cost。

**方案决策 = B（一步到位，同时喂 R3+R4）**：LiteLLM success_callback 每次调用完实时 POST 到后端 webhook → 后端 ① 写自己的 `llm_calls`（R3）② 按 session_id push `cost_update` SSE（R4）。（放弃 C=结束批量读，因 R4 要实时、C 到 R4 还得补 callback，绕一圈还是 B。）

**设计定稿（用户主导，已对齐）**：
- **schema `llm_calls`**：`id`(uuid 主键，因无天然唯一列) · `session_id`(分组列+索引) · `agent_role` · `input_tokens` · `output_tokens` · `cost_usd` · `model` · `latency_ms` · `created_at`。
- **session_id**：`runResearch` 入口 mint（一次研究一个）→ 经各 role `opts` 往下串；`agent_role` 各角色本地填（不用串）。
- **注入收口**：抽一个计费 helper（如 `billingEnv({session_id, agent_role})` → 返回带 `ANTHROPIC_CUSTOM_HEADERS` 的 env）→ **complete / streamComplete / searcher 的裸 query() 三处都调**（searcher 绕过 complete，漏了它就漏掉「占大头」的成本）。

**落地顺序**：①留痕(本段) → ②schema+session_id 贯穿(用户主导) → ③glue(docker 接 pg / callback / webhook / Drizzle 建表, agent 铺) → ④接线验证(跑一条→LiteLLM 带 session_id 落 spend→callback→llm_calls 有行字段不空)。

**④验证踩坑（fix 已落，重要 finding）**：
- 🐛 **LiteLLM 会 DROP 我们的表**：一开始让 LiteLLM 的 DATABASE_URL 指向 app 的 `deepresearch` 库（同 public schema）。LiteLLM 用 Prisma 管迁移，首启见「schema 非空」(P3005) → baseline diff 把「现有 DB」和它自己 schema.prisma 对账 → **`llm_calls` 不在它 schema 里 → 当多余表 DROP 掉**。教训：**别和「自带迁移、会 reconcile schema」的工具共用 schema**。修：给 LiteLLM **独立 `litellm` 库**（需先 `CREATE DATABASE litellm`；docker-compose DATABASE_URL 末尾库名改 litellm）。各管各迁移，零冲突。
- 慢启动：LiteLLM 首启跑 ~127 个 Prisma 迁移；共用 schema 时因 baseline 每个单独 resolve 更慢（~6min）。独立空库更快。
- callback 字符串 `generic_api` 经 1.90.0 验证：启动日志 `Initialized Success Callbacks - ['generic_api']` ✅。
- `host.docker.internal:3001` 从 litellm 容器可回连宿主机 backend ✅（容器无 curl，用 python urllib 测）。
- 端到端实测通：前端 → `POST /api/research`(SSE) → **代码化 orchestrator(main agent)** → planner 拆 2-4 子问题 → N 个 searcher（隔离 `query()`+web_search，**并行 dispatch，并发上限 `SEARCHER_CONCURRENCY` 默认 3**）→ synthesizer 流式综合 → 数字 `[N]` 引用。
- **并行 stretch goal 已做**（`agent/concurrency.ts::mapWithConcurrency` worker-pool，保序回收）：实测「首个 subagent_done 前 3 个 subagent_started」=真并行；事件顺序契约 + citation-link 全保持；前端多个子任务同时转圈（无需改前端）。
- 关键实测：`plan_generated=1`、`subagent_started==subagent_done==子问题数`、顺序✓、`citation-link maxN≤来源数`、partial-failure HTTP 200 + 降级声明、retry-on-bad-json success:true。
- **`scripts/verify-phase-2.sh` → passed 8 · failed 1**（唯一 failed = cross-provider-json 缺 Claude key）。
- ⚠️ **R7 跨 provider 仅 DeepSeek 侧已跑（5/5，JSON 韧性修复后稳定——见下）**；Claude 侧因 `.env` 无 `ANTHROPIC_API_KEY` **待跑**（脚本就绪，填 key 后 `pnpm -C backend exec tsx scripts/test-planner-json.ts` 补 10/10；**未伪造 Claude 数据**）。
- 🐛 **踩坑 finding**：DeepSeek planner 在字符串值内写未转义英文双引号/裸换行 → 一次 clean run 仅 3/5 且重试不收敛。修：`json.ts::repairControlChars` + planner prompt「值单行、不用英文双引号」→ 5/5。便宜 provider「prompt 侧规避坏 JSON」比「parser 侧修复」更有效（Phase 4 insight 候选）。
- ✅ Phase 1（管道贯通）R1–R8 已合并 `main`。`scripts/verify-phase-1.sh` 8/8。
- 🔜 **下一步：用户 review + merge Phase 2 → 再做 Phase 3（critic-actor + cost tracking + eval 数据集 + 单测）**。

## Phase 2 架构要点（接续必读）
- **main agent = 代码控制面 `backend/src/agent/orchestrator.ts`**，不是 LLM 主循环——为满足确定性事件序列验收。仍是 lead-orchestrator：sub-agent 是 fresh-context `query()`，只回流 final message，无 sibling 通信。
- 角色文件 `backend/src/agent/roles/{planner,searcher,synthesizer}.ts`；`SourceRegistry` = main agent 的 blackboard（跨 searcher 全局去重 + 数字 `[N]` 编号）。
- JSON 韧性：`agent/json.ts` 的 `extractJson`（容忍 fence/裸 JSON）+ `parseWithRetry`（失败原因回注、有界 3 次防 runaway）。
- SSE Phase 2 事件在 `agent/events.ts`；前端两栏展示在 `frontend/src/app/page.tsx`。
- 测试脚本在 `backend/scripts/`：`test-planner-json`(R7) / `test-searcher` / `test-synthesizer` / `force-bad-json`(R6) / `mock-subagent-fail`(R6) / `check-sse`。验收 `scripts/verify-phase-2.sh`。

## 怎么跑起来
1. `cp .env.example .env`，填 `DEEPSEEK_API_KEY` + `TAVILY_API_KEY`（demo 才需 `ANTHROPIC_API_KEY`）。本机原生 postgres 占 5432 → 已默认 `POSTGRES_PORT=5433`。
2. `make up-infra`（postgres/redis/litellm 三容器）。**改了 `.env` 的 key 要 `docker compose up -d --force-recreate litellm`** 才能让容器加载新 key。
3. backend：`pnpm -C backend install && pnpm -C backend dev`（:3001，tsx watch）。
4. frontend：`pnpm -C frontend install && pnpm -C frontend dev`（:3000）。
5. 验收：`make verify-1`。

## 架构快照
- 三容器（pg+pgvector / redis / litellm）+ backend(Hono+Zod) + frontend(Next14+Tailwind+shadcn)，全 TS，全链路 SSE。
- LLM 唯一入口 = LiteLLM 代理；model 别名走 `LLM_MODEL` env（现 `deepseek-v4` → `deepseek/deepseek-v4-flash`）。
- 引用 = `backend/src/agent/sourceRegistry.ts`（code-owned 稳定 id），界面渲染自 registry。

## 关键决策 / 坑（别重复踩）
- **key 二义性**：`bootstrap.ts` 必须先于 SDK import；backend 用 LiteLLM master key 鉴权（非真 Anthropic key）。错配会"静默直连 Anthropic 还跑通"。
- **DeepSeek**：`deepseek-chat`/`reasoner` 2026-07-24 弃用 → 用 `deepseek-v4-flash`。V4 经 Anthropic-compat 也吐 thinking → 已过滤 `thinking_delta`。
- **防 runaway**：`web_search` 硬上限 2 + `maxTurns` 10 + 120s 超时 + abort→interrupt + 部分结果优雅兜底。
- **引用是数据不是散文**：唯一 registry 分配稳定 id（guarantee 靠代码、cooperation 靠 prompt）；正文 `[S#]` 与界面列表 1:1。
- **Compose v5** `ps --format json` 输出 JSONL（verify 脚本逐行处理）。
- **视频不做**：P1 30s demo + P4 5min explainer 均已决定不做，三份 doc 已同步（README insight 成为唯一叙事载体）。

## Phase 进度
| Phase | 状态 |
|---|---|
| P1 管道贯通 | ✅ done（merged） |
| P2 多 agent 编排（planner/searcher/synthesizer + retry/partial-failure + 跨 provider JSON） | ✅ 分支完成，待 review/merge（R7 Claude 侧待 key） |
| P3 工程灵魂（critic-actor + cost tracking + eval 数据集 + 单测） | ✅ **done（merged）**：R1–R6 + 状态机 bug 三层修 + vitest 33 测试 |
| P4 评估 + insight（eval/judge/对比/README 三件套；**无视频**） | 🔜 next |

## 技术债（后续 phase 还）
- registry → 升级为 **main agent 的 blackboard**（跨 searcher 去重 + 引用 id 对齐）（P2）
- sub-agent retry / partial-failure 深化（P2）；跨 provider 在 Claude 验证（P2/P4）
- 引用校验仅观测级——正文非法 `[S#]` 未在渲染期剔除（P2）；引用列表"分组"显示 cited/consulted（P2）
- token 成本落库 + Redis 缓存（P3）；LLM 调用限流（P3）
- **来源内容质量受限于 Tavily `search_depth: basic`**（P3/P4 决策点）：现用 `basic`，`content` = 官方口径「每个 URL 一段 NLP 摘要」（query-agnostic、整页概括，非按子问题重排的片段），关键细节可能被摘要平均掉。可选升级：① `search_depth: advanced`（query-aware reranked chunks、`chunks_per_source` 可控，代价 2× credit + 延迟）；② `include_raw_content` / `/extract` 端点取清洗后全文供「深读」。另 `score`（query↔内容相关度）字段现**未用于过滤**，来者不拒。依据官方 doc：docs.tavily.com/documentation/api-reference/endpoint/search。
- `frontend/src/app/fonts/Geist*.woff` 是未用死文件（改系统字体后遗留），可删
- **前端 R5 流式渲染性能**（未来）：`<ReactMarkdown>{answer}</ReactMarkdown>` 每个 `final_answer` delta 全量重 parse（O(L²)）+ 每事件一次 `setState` 无批处理（跨 SSE 事件是独立异步续体，React18 自动 batch 盖不住）。修：rAF 批量 delta，或流式期渲染纯文本、`done` 时才 parse markdown。当前 1-2k 字可跑，长答案/低端机会 jank。
- **前端断线不可恢复**（架构级，未来最值钱）：现 `POST /api/research` 直接流式、客户端断开即 `index.ts` `ac.abort()` 杀研究（「断即杀」）；无 job 存储 / 事件持久化 / `Last-Event-ID`。修：`POST` 建 job 返回 jobId + `GET /:id/stream` 订阅 + Redis 持久化 → 断点续传（工作绑 job 不绑 socket，接面试 Q5/Q13）。
- **前端事件 fold 无 exhaustive 检查**（小）：`page.tsx` 的 `switch(ev.type)` 无 `default`/`assertNever`，新增事件类型会被静默忽略（现有类型仍类型安全）。修：抽 `useReducer` + `default: assertNever(ev)`，漏 case 即编译报错。
- **取消「最后一公里」已核实 honor**：控制链前端 AbortController→fetch→后端 request 断连→orchestrator signal→各 role 均 `signal.addEventListener('abort', ()=>q.interrupt())`（`searcher.ts`:70 / `complete.ts`:28,61）。剩余固有代价：interrupt 异步 + 已计费在飞 token 停不掉。真正的技术债在此之上是「断即杀 vs 可续传」（见上条断线不可恢复）。
- **错误恢复缺 replan / searcher retry**（P3+）：单个 searcher 失败直接判 failed→partial，**不重试/不重派该子问题**（只 planner 有 JSON retry）；planner 拆出的 plan 不好也不 replan。PRD §7 提过 replan 是选项，现选了 partial-output 更简路径。可加：失败 searcher 重试 1 次 / 低质量 plan 触发 replan。

## 个人学习资产
- `interview-notes.html`（根目录，**gitignored**）：面试题 + 标准答案 + harness engineering 清单 + P1 总结。
