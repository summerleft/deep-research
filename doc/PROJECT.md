# DeepResearch

一个多 Agent 深度研究系统，采用 lead-orchestrator 模式：main agent 负责拆解、调度 sub-agent、综合，sub-agent 之间不直接通信（所有协作经 main agent 中转）。作者背景：前端工程师，定位 AI 前端 / AI 产品方向求职。本文档是项目愿景、技术决策、4 周 MVP 路线、和面试自答的唯一权威。

---

## 1. 项目是什么

用户提一个开放性问题——例如 "DeepSeek V4 和 Claude Opus 4.7 在 agentic tool use 上的对比"——系统经过下面 5 步产出一份带引用的小型研究报告：

1. **拆解**：planner agent 把问题拆成 2-4 个子问题
2. **检索**：spawn 多个 searcher sub-agent 并行调研，每人负责一个子问题，每人拉 15-30 个网页源
3. **综合**：synthesizer 把所有 sub-agent 输出整合成一份初稿
4. **批判**：critic agent 对初稿做对抗性质疑，找出最薄弱的 2-3 个论点
5. **修正**：synthesizer 根据 critic 反馈迭代，最多 2 轮

整个过程通过 SSE 推送到前端，用户实时看到每个 sub-agent 的状态、每轮迭代的进度、累计 token 成本。

**典型一次执行**：5-15 分钟、$0.1-1 成本、产出 2000-5000 字带 20+ 引用的报告。

---

## 2. 定位：能力，不是应用

DeepResearch **不是「一个研究网站」**，是「**一项可被任何 Agent 调用的研究能力**」。Web UI 是第一个消费者，不是唯一消费者。

这项能力未来会被包装成：
- **MCP server**，让 Claude Desktop / Cursor 这类客户端直接当作 tool 调用
- **HTTP API**，让 LangChain / AutoGen / 其他 Agent 框架作为外部 tool 接入
- **Claude Skill** 的入口，作为 Claude 内置研究流程

这个定位约束了 API 设计：**schema 严谨**（Zod 强校验）、**错误结构化**（含 `suggested_action` 字段告诉调用方下一步该做什么）、**幂等**、**可流式**。前端便利性永远是次级考量——不能让 React 组件想要什么字段就加什么字段。

---

## 3. 它和普通 chatbot 的本质区别

| 维度 | 普通 chatbot（含 RAG） | DeepResearch |
|---|---|---|
| 时长 | 秒级 | 分钟到小时 |
| 思考方式 | 走一步看一步（ReAct） | 先规划、再执行、再反思 |
| 并发度 | 串行调工具 | 多 sub-agent 并行 |
| 质量保障 | 信任模型一次输出 | 引入反驳者对抗 |
| 可追溯性 | 「这是回答」 | 「回答 + N 个 source URL + 推理链」 |
| 上下文管理 | 单 context window 装下 | 100+ 来源装不下，需要摘要 + 状态机 |

这 6 个维度对应 6 个工程难题，构成本项目的全部学习价值：

1. **Agent 编排（Orchestration）** —— 谁喊谁，何时并行何时串行，sub-agent 失败如何 fallback
2. **任务规划（Planning）** —— 如何让 LLM 把开放问题拆成可执行子任务，怎么 replan
3. **并行执行 + 状态收敛** —— 多 sub-agent 同时跑，如何合并、冲突如何裁决、partial failure 如何处理
4. **自我批评（Self-Critique）** —— critic prompt 怎么写才不会变成无脑附和或无限互怼
5. **引用与防幻觉（Grounding）** —— 强制每个声明关联 source URL，识别模型伪造引用
6. **长流程的成本、观测、评估** —— token 实时追踪、SSE 进度推送、LLM-as-judge 离线评估、A/B prompt

这 6 件事正是「**AI 应用工程师**」和「**会调 OpenAI API 的前端**」的能力分水岭——这是本项目存在的核心理由。

---

## 4. 技术栈

单语言 TypeScript，前后端共栈。

### 选型

- **前端**：Next.js 14 App Router + TypeScript + Tailwind + shadcn/ui
- **后端**：Hono + Zod + Claude Agent SDK + Drizzle ORM + ioredis
- **持久化**：Postgres + pgvector，Redis 做 LLM 结果缓存
- **LLM 接入**：LiteLLM Proxy 统一入口，后端为 DeepSeek V4（dev）/ Claude（demo）/ Qwen / Doubao（fallback）
- **通信**：全链路 HTTP + SSE

### 选型理由

**Claude Agent SDK** —— 原生支持 sub-agents（lead-orchestrator 模式：main agent spawn 子任务，子任务 final message 回流）、tool use、MCP，Anthropic 官方对多 agent 编排最完备的 SDK。LangGraph.js 概念过重（图节点抽象不直观），Vercel AI SDK 偏 chatbot 场景（缺多 agent 原语），裸 Anthropic SDK 要手写编排——三者都不如 Agent SDK 对齐项目需求。**Anthropic 官方的 research-system 参考实现就是 Agent SDK**，跟着官方走是最稳的判断。

**LiteLLM Proxy** —— 两条承重理由：
1. **流式 fallback 编排**：sub-agent 调用失败后自动切到 fallback provider，自己写要 12-14h 工程（首事件验证、熔断、退避策略），LiteLLM 现成可用
2. **cost tracking 集中视图**：自己写要维护 4 家计价表，每家还有时段折扣（DeepSeek 夜间半价），LiteLLM 集中处理

注意：**不是因为「协议不通」**——DeepSeek、Qwen、豆包都已上线 Anthropic-compat 端点（2026-06 fact-checked）。

**Hono** —— 轻量，原生支持 streaming response、Zod 友好、和 Cloudflare Workers / Edge runtime 兼容，比 Express 简洁，比 NestJS 不重。

**Drizzle ORM** —— 类型安全的 SQL builder，比 Prisma 更接近 SQL，pgvector 支持成熟，迁移工具自带。

**HTTP + SSE 全链路** —— Anthropic / OpenAI / LiteLLM 全是 HTTP，浏览器原生支持 SSE。再上 gRPC / WebSocket / 二进制协议是阻抗增加无价值。

**DeepSeek V4 作为开发默认** —— 成本是 Claude 的 1/20，国内直连稳定。"用便宜的跑、用贵的演"是 AI 应用工程项目的标准纪律。

---

## 4.5 前端设计系统

工作样稿位于 `ui-design/`（`empty.html` / `index.html` / `completed.html` 三态高保真 HTML mockup，刷新即可对照实现）。以下是这套系统的核心决策。

### 三种状态有独立信息密度与重心

DeepResearch 是单页应用，但**三种状态视觉差异显著**：

- **空状态** —— 用户首次进入或无活动研究。Hero 居中：大 logo + tagline + 大输入框 + 示例 + how-it-works。**左栏 280px**（最近研究 + 已收藏）。
- **研究中** —— 主流式状态。**两栏**：左 380px process 可视化（可拖拽），右 flex 流式报告（740px 居中）。**不加右 rail**——数据实时变化，rail 反而分心。
- **已完成** —— 用户读报告。**三栏**：左 380px 全 done 的 process（含完整 critic 反馈）+ 中 740px 居中报告 + 右 240px sticky rail（TOC scroll-spy + 关键数据卡片）。

### 三种 process 可视化（仅研究中态）

`Variant A 三段式` / `B 时间线` / `C 节点图 DAG` 通过左栏顶部 tab 切换：
- **A 三段式**：拆解 + Sub-Agents + Critic 三块卡片。新手友好，**默认**。
- **B 时间线**：trace viewer 风格事件流。debug 感最强，**技术面试 demo 用**。
- **C 节点图 DAG**：可视化「多 agent 编排」灵魂截图，**简历附录用**。

三种全部实现，由 tab 切换；用户偏好持久化。

### 主题与图标的硬约定

- **默认 light，支持 dark**。`<html data-theme="...">` 驱动 CSS 变量切换。
- **图标统一 Lucide**（`lucide-react`，shadcn/ui 自带）。**不要 emoji 用作 UI chrome**（status pill、section title、action button、cost toggle 必须 SVG）。emoji 仅在 body 内容中作上下文修饰可用。

### 成本可见性默认折叠

LLM 成本信息（dollar / tokens / cache / provider）**默认隐藏**，避免阅读时分心。Query bar 中间一个 accent 实色描边按钮「查看成本明细」是单一开关。状态持久化。Critic 反馈、引用、TOC、统计卡片不受该开关影响。

### 关键叙事

UI 是项目对外的第一面。前端做扎实意味着两件事面试时讲得清：
1. **"我让 multi-agent 编排这件事视觉化可见"**（process panel + 三种 variant）
2. **"我让 LLM 成本和 token 消耗透明可见"**（cost toggle + right rail）

这两件事是项目从「另一个 AI 网站」升级为「AI 应用工程作品」的视觉证据。具体实现规格见 `doc/TD.html` §5（前端设计系统）。

---

## 5. 4 周 MVP

不追求功能完整，追求一条**端到端可演示**的纵向贯通切片。每周末必须有可放进简历或 demo 视频的产出。

### Week 1 · 管道贯通（约 8-10h）

**目标**：用户输入问题，看到流式答案 + 3-5 个引用。

**交付**：
- 后端：Hono 脚手架 + Claude Agent SDK 单 agent + Tavily 搜索 tool + LiteLLM 接通 DeepSeek
- 前端：Next.js 脚手架 + 输入页面 + SSE 流式显示
- 基础设施：docker-compose 跑 postgres / redis / litellm

**这周的「Deep Research」是假的**——本质是 Perplexity Lite。但端到端链路通了，所有调试基础设施齐了，后续模块只是替换中间环节。

### Week 2 · 多 Agent 编排出现（约 12-14h）

**目标**：从单 agent 升级为「拆解 + 并行检索 + 综合」。

**交付**：
- main agent 输出子问题 JSON
- spawn 多个 searcher sub-agent，先串行（简单），并行作为 stretch goal
- synthesizer 合并 sub-agent 输出
- SSE 事件类型化：`plan_generated` / `subagent_started` / `subagent_progress` / `subagent_done` / `final_answer`
- 前端按事件类型展示拆解结果和子任务进度

**简历可写**：「实现 planner-executor 编排，main agent 动态拆解开放问题为 sub-task 并调度 sub-agent 检索，综合输出结构化报告」。

### Week 3 · 工程灵魂（约 14-16h，最重）

**目标**：从「能跑」升级到「能讲」。

**交付**：
- critic sub-agent：对 synthesizer 输出做对抗性质疑
- main agent 迭代修正，设迭代上限和收敛信号（防止无限互怼）
- token 成本追踪：每次 LLM 调用记 model / input_tokens / output_tokens / cost_usd，落 Postgres
- 前端右侧栏实时显示 token 用量、各 sub-agent 耗时、累计成本
- **准备 §5.5 的 eval 数据集**（15 条 query + 人工标注，落 `eval/dataset.jsonl`）
- 5 个关键路径单测（不追求覆盖率）

**简历可写**：「引入 critic-actor 模式做对抗性质疑 + 迭代修正；集成 token 成本可观测，前端实时显示每次研究的 LLM 调用次数与费用」。

### Week 4 · 跨 provider + 评估 + 打磨（约 10-12h）

**目标**：从「能讲」升级到「能讲 30 分钟」。

**交付**：
- 把所有 sub-agent prompt 在 Claude 上跑一遍，修复 DeepSeek-only / Claude-only 偏差
- 跑 §5.5 的三组对比脚本（critic on/off / provider / cache），每组产出数据表进 README
- 从对比数据里**提炼 5 条 insight** 写进 README 顶部（参 §5.5 范例）
- README 写架构图 + 关键决策日志（不写 API 流水）
- 录 5 分钟自讲视频，结构按 §5.5 要求（60% 时间讲 insight，不是讲功能）

**简历可写**：见 §5.5 完成校验清单——任意一项缺失意味着这一周还没结束。

### 总计与预案

约 44-52h，按 10-12h / 周 = 4-5 周。如果时间不够，**优先砍 W3 的 sub-agent 完善**（保留单一 searcher 也能讲），但 §5.5 的测量与 Insight 不能砍——它们是项目能不能进面试的决定性产出。

---

## 5.5 测量与 Insight 清单（决定项目简历价值的部分）

> 这一节是项目从「另一个 GitHub repo」升级为「这位候选人懂 AI 工程」的分水岭。**代码写完不是终点，有数据、有 insight 才是。**

### 为什么必须做

GitHub 上 Perplexity / Deep Research 复刻项目一抓一大把，面试官看到「我做了多 agent 编排」会条件反射略过——因为这句话只证明你「会用 SDK」，不证明你「懂 AI 工程」。让你的项目从无声背景里跳出来的，永远是**只有真做过的人才知道的数据和判断**。

这一节与代码并列，是 MVP 完成的硬要求。它在 W3-W4 期间持续产出，不是写完代码后的附加品。

### 必须产出的 4 件事

**1. 一份评估数据集（W3 末完成）**

至少 15 个真实研究 query，覆盖 3 类：
- **比较类**：「X vs Y 在 Z 方面」
- **综述类**：「2026 年 X 领域的现状」
- **时效类**：「上周 X 发生了什么」

每个 query 自己手工标注：① 关键应被引用的 source 至少 3 个 ② 不应被遗漏的关键事实 2-3 条。落到 `eval/dataset.jsonl`，README 里说明标注方法。

**2. 三组量化对比（W4 完成，每组都有数据表）**

| 对比 | 自变量 | 因变量 |
|---|---|---|
| critic on/off | 是否启用 critic agent | 回答完整性 / 成本 / 耗时 |
| DeepSeek vs Claude | LLM provider | 引用准确率 / JSON 格式合规率 / 成本 |
| Redis cache on/off | 是否缓存 LLM 调用 | 重复 query 的成本节约 / latency 改善 |

每组跑完后输出一份小表格放进 README。**数字必须是真跑出来的，不能编造**——简历项目里造假被识破等于一票否决。

**3. 五条数据驱动的 Insight（W4 末完成）**

每条必须满足三个条件：① 来自上面的对比数据 ② 包含一个意外发现 ③ 写明「如果重做会怎么改」。

**好 Insight 范例**：
> 「加 critic 让回答完整性 +23%，但成本增 38%、耗时 +60%。意外发现：在『时效类』query 上 critic 反而把答案改差了（critic 不知道『最新』的标准），完整性 -8%。如果重做，会让 critic 根据 query 类型决定是否触发。」

**烂 Insight 反例**：
> 「加 critic 后答案变好了。」

5 条 Insight 直接进 README 顶部，是面试官打开项目第一眼就看到的东西。

**4. 一段 5 分钟讲解视频（W4 末）**

讲的内容必须是 **「我学到了什么」**，不是 **「我做了什么」**。结构建议：
- 30 秒：demo 跑一遍
- 1 分钟：讲架构关键决策（为什么 critic-actor / 为什么 LiteLLM）
- **3 分钟：讲 5 条 insight**（视频时间 60% 给 insight，不是给功能展示）
- 30 秒：v2 想做什么 + 为什么

### 时间预算

这 4 件事**已包含**在 W3-W4 的 12-16h 预算内，不再额外加时。但意味着 W3-W4 期间你需要：
- 拿出 3-4h 准备 eval 数据集和跑对比脚本
- 拿出 1-2h 把数据整理成表格和 insight
- **不要在「再加一个 sub-agent / 再做一个功能」上浪费时间**

### 完成校验（W4 末自查）

- [ ] `eval/dataset.jsonl` 存在，≥ 15 条 query，每条有人工标注
- [ ] README 顶部有 3 张对比数据表（critic / provider / cache）
- [ ] README 顶部有 5 条编号 insight，每条 ≥ 50 字含具体数据
- [ ] 5 分钟视频上传到平台（YouTube / B 站 / Loom 均可），链接放 README
- [ ] 视频里至少 3 次出现「意外发现……」或「如果重做……」

任意一项缺失 = MVP 没完成。**代码写完不算完，数据和叙事产出后才算完。**

---

## 6. MVP 完成后简历能写的 5 行

```
DeepResearch — 多 Agent 深度研究系统 · 个人项目
- Next.js + Hono + Claude Agent SDK + LiteLLM 端到端 TS 架构
- 实现 planner-executor-critic 多 Agent 编排：main agent 动态拆解开放问题，
  并行调度 sub-agent 检索，引入对抗性 critic 迭代修正综合稿
- 通过 LiteLLM Proxy 实现 DeepSeek/Claude 双 provider 接入，
  所有 sub-agent prompt 跨厂商行为一致
- 设计 LLM-as-judge 离线评估管线，量化 critic 机制对回答质量的提升 X%
- 前端 SSE 实时可视化 sub-agent 执行进度与 token 成本，
  开发期间累计调用 LLM N 次 / $Y
```

每一行都是一次 10 分钟技术对话的起点。MVP 的全部价值就是产出这 5 行。

---

## 7. 面试自答（预想被问到的硬问题）

> 自我训练用。每个回答能熟练讲 2-3 分钟，就算这一项内化了。

**Q：和 Perplexity 有什么不同？**

Perplexity 偏检索增强问答，单次响应秒级、子任务隐式；DeepResearch 显式拆解 + 多 agent 并行 + critic 对抗，单次 5-15 分钟，目标是「研究」而不是「问答」。架构上 Perplexity 是 RAG-heavy，DeepResearch 是 orchestration-heavy——你问 Perplexity"对比 A 和 B"它会给你一个综合答案，问 DeepResearch 它会显式拆"A 是什么 / B 是什么 / 关键差异维度 / 各自适用场景"四个子问题分头调研再综合，可解释性、可追溯性都高一个台阶。

**Q：那为什么不做成一个 Claude Skill 就够了？**

Skill 是 prompt + tool 的封装，无法承载多 agent 状态机、cost tracking、长流程进度推送、跨 provider 切换。如果把 DeepResearch 简化到能塞进 Skill，就只剩 chatbot 了。**反过来，DeepResearch 的能力未来会被暴露成 MCP server，让 Claude / Cursor 当作 Skill 调用**——这是 capability-first 定位的延续，Skill 是消费者不是承载者。

**Q：为什么用 Claude Agent SDK 不用 LangGraph.js？**

LangGraph.js 把 agent 抽象成有向图节点，概念重、心智负担大，更适合大型团队需要可视化工作流的场景。Claude Agent SDK 直接提供 sub-agents（lead-orchestrator 模式）、tool use、MCP 三个原语，对单人快速构建多 agent 系统更直接。**而且 Anthropic 官方的 research-system 参考实现就用 Agent SDK**——选 SDK 等于跟着 Anthropic 自己的最佳实践走，不重新发明轮子。

**Q：你怎么处理 sub-agent 失败？**

三层防护——（1）sub-agent 内部用 LLM-driven retry，重试 2 次仍失败标记 failed；（2）main agent 收到 failed 时决定是 replan（重新分配子问题）还是 partial output（带剩余结果继续，在最终报告里标注"X 子问题未能完成"）；（3）系统级超时（每个 sub-agent 上限 90s）防止 runaway。所有这三层状态都通过 SSE 事件实时推到前端，用户能看到 main agent 的恢复决策过程。

**Q：成本怎么控制？**

三件事——（1）开发期默认 DeepSeek V4，成本是 Claude 的 1/20；（2）Redis 缓存 LLM 调用结果（key = hash(prompt + model + temperature)），重复查询直接命中；（3）每次研究结束记 token 用量入库，前端展示。MVP 完成后用 A1 离线评估发现 80% 成本花在 searcher 阶段，下一步会引入「子问题相似性合并」减少重复搜索——但这是 v2 不是 MVP 范围。

**Q：你为什么不写 Go / Python 后端？**

定位是 AI 前端 / AI 产品工程师，目标公司对 Go / Python 没硬性要求。全 TS 让我把 4 周时间全砸在 Agent 编排、prompt 工程、评估三件事上，每件都能深入到讲 10 分钟；分语言会摊薄到每件只能讲 3 分钟。这是定位决定的取舍，不是能力问题——而且 Anthropic 自己的 Claude Code 就是全 TS 实现，证明真实世界复杂 agent 产品不需要异构后端栈。

---

## 8. 约束

- **时间**：4 周 MVP，10-12h / 周
- **预算**：开发期 < $20（DeepSeek 便宜 + Redis 缓存），demo 期可烧 Claude 但 < $50
- **部署**：不上线。本地 `docker compose up` + `pnpm dev` 跑通即可，demo 用录屏 + 现场跑
- **范围内**：上述 5 个 MVP 周的全部交付
- **范围外**：用户系统 / 登录 / 多轮对话 / 移动端 / 完整 RAG / 上线运维 / 多语言 i18n

---

## 9. 长期愿景（不在 MVP 内，但面试可以提）

- **v2**：把研究能力封装成 MCP server，证明 capability-first 定位
- **v3**：sub-agent 角色可配置（用户能自定义研究流程，比如加一个「事实核查员」）
- **v4**：研究历史持久化 + 增量更新（隔天复跑同一问题，差异化更新而不是全量重做）

写在这里不是承诺要做，是为了面试官问"接下来想做什么"时有清晰答案。
