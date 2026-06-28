# DeepResearch · 进度（live status）

> 给**新会话 / 新 agent 快速接续**用。详细愿景/规格仍看 `PROJECT.md` / `PRD.html` / `TD.html`。
> 最近更新：2026-06-28（Phase 1 合并 main 后）。

## 当前状态
- ✅ **Phase 1（管道贯通）R1–R8 + 引用 registry 完成，已合并 `main`**（merge commit）。`scripts/verify-phase-1.sh` **8/8**。
- 端到端实测通：前端 → `POST /api/research`(SSE) → Agent SDK **单 agent** + Tavily `web_search` → LiteLLM → DeepSeek V4 → 流式答案 + 引用（registry 稳定 `[S#]`）。
- 🔜 **下一步：Phase 2（多 agent 编排）**。开工前重读 `doc/PRD.html §4` + `doc/TD.html`，并按 CLAUDE.md 的 Tier 1 协作约定走。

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
| P2 多 agent 编排（planner/searcher/synthesizer + retry/partial-failure + 跨 provider JSON） | 🔜 next |
| P3 工程灵魂（critic-actor + cost tracking + eval 数据集 + 单测） | 待 |
| P4 评估 + insight（eval/judge/对比/README 三件套；**无视频**） | 待 |

## 技术债（后续 phase 还）
- registry → 升级为 **main agent 的 blackboard**（跨 searcher 去重 + 引用 id 对齐）（P2）
- sub-agent retry / partial-failure 深化（P2）；跨 provider 在 Claude 验证（P2/P4）
- 引用校验仅观测级——正文非法 `[S#]` 未在渲染期剔除（P2）；引用列表"分组"显示 cited/consulted（P2）
- token 成本落库 + Redis 缓存（P3）；LLM 调用限流（P3）
- `frontend/src/app/fonts/Geist*.woff` 是未用死文件（改系统字体后遗留），可删

## 个人学习资产
- `interview-notes.html`（根目录，**gitignored**）：面试题 + 标准答案 + harness engineering 清单 + P1 总结。
