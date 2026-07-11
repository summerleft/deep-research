# DeepResearch · 进度（live status）

> 给**新会话 / 新 agent 快速接续**用。详细愿景/规格仍看 `PROJECT.md` / `PRD.html` / `TD.html`。
> 最近更新：2026-07-01（Phase 2 分支完成，待用户 review/merge）。

## 当前状态
- ✅ **Phase 2（多 agent 编排）R1–R7 完成，在分支 `phase-2-multi-agent-orchestration`**（每 R 一次 commit，未 merge）。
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
| P3 工程灵魂（critic-actor + cost tracking + eval 数据集 + 单测） | 🔜 next |
| P4 评估 + insight（eval/judge/对比/README 三件套；**无视频**） | 待 |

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
