# 评测集 · Eval Dataset

> DeepResearch 的评估基准。数据文件：[`eval/dataset.jsonl`](../eval/dataset.jsonl)（每行一条，JSONL）。

## 这个数据集是干什么的

它是把「我觉得 critic / 多 agent 让答案更好」变成「实测差了多少分」的那把**固定尺子**。没有它，评估无从谈起。它撑起三件事：

1. **固定基准 → 对比苹果对苹果。** Phase 4 会跑三组对照——`critic on vs off`、`DeepSeek vs Claude`、`cache on vs off`。每组都跑**同一批 15 个问题**，保证唯一变量是配置、不是问题，质量差异才能归因到配置本身。
2. **ground-truth 标注 → 客观可核，不只靠 LLM 拍脑袋。** 每条的 `must_cover_facts` 是人工填的「答案必须覆盖的客观事实点」，评估时机械核对命中率，得到客观完整性指标，与 LLM-as-judge 的主观评分互相印证。
3. **可复现 / 抗回归。** 数据集 versioned（`git log --follow eval/dataset.jsonl`），任何时候重跑都是同一套题，能检测「改了 prompt 后质量有没有退步」。

## 在 Phase 4 怎么用

```
eval/run.ts       固定跑这 15 题 × 各配置 → eval/results/<timestamp>.jsonl
eval/judge.ts     LLM-as-judge（Claude）对每个回答评 3 维 + comments
eval/summarize.ts 汇总成对比数据表 → 支撑 insight
```

## Schema

每条一行 JSON，字段：

| 字段 | 含义 | 谁填 |
|---|---|---|
| `id` | 短 slug 稳定标识（如 `cmp-rest-graphql-trpc`）| 已填 |
| `type` | `comparison`（比较）/ `survey`（综述）/ `timeliness`（时效）| 已填 |
| `query` | 用户提的开放研究问题 | 已填 |
| `must_cover_facts` | **答案必须覆盖的客观、可查证事实点数组** | ⚠️ 人工填 |
| `must_cite_sources` | 来源期望（来源类型/权威性，非精确 URL）；可留空 | ⚠️ 人工填 |

### 为什么是这些字段（设计取舍）

- **没有 `difficulty`**：难度是主观标签、不同人标不一样、不可复现，会污染评估的客观性。评测集里凡是「主观、无客观锚点」的字段一律不留——留下的每个字段都得能被客观核对。真要衡量难度，用客观代理指标（用了几个来源 / critic 挑了几轮），让数据自己涌现。
- **`must_cite_sources` 不是精确 URL 列表**：searcher 每次搜到的 URL 是动态的，预设死 URL 会永远「不达标」→ 评估失真。这个字段退化为「来源类型/权威性期望」（如「应引用官方文档或一手来源」），或先留空。

## 标注约定（重要）

- **只填客观、无争议、可查证的事实**，不是观点。例：`gRPC 用 Protobuf 二进制序列化`（事实 ✓）；`gRPC 更好`（观点 ✗）。
- **问题选型红线**：只选「能给出可靠 ground truth」的题。太前沿 / 太争议 / 带预设立场的问题，ground truth 不可靠，会污染结果——出题时已按此筛过。
- **事实锚在外部权威源**：`must_cover_facts` 逐条查证于官方文档 / 一手来源（见下方「来源存档」），权威性来自来源本身而非某个模型的记忆。

## ⚠️ 已知局限：ground truth 的独立性（诚实标注）

本数据集的 `must_cover_facts` 由 **Claude（本仓库的编码助手）研究外部权威源后草拟**，而非纯人工标注。这里有一个 evaluation 有效性上的风险，如实记录：

- **相关性偏差风险**：Phase 4 中 Claude 同时是 **judge**（LLM-as-judge）和 **对比组之一**（demo 配置 / DeepSeek-vs-Claude 的 Claude 臂）。若 ground truth 也由 Claude 出，则「出题人 / 判卷人 / 一个考生」同源 → Claude 臂可能虚高、且 ground truth 抓不到 Claude 自身的盲区。
- **已采取的缓解**：事实**全部锚定在外部权威来源**（官方文档、release notes、一手研究，见「来源存档」），权威性来自来源而非模型知识——Claude-backed agent 仍需靠**检索**命中这些事实，而非靠 recall，从而削弱「知道答案键」的不公平优势。
- **残留风险**：DeepSeek-vs-Claude 那组对比的结论应谨慎解读；`must_cover_facts` 的「选点」仍带 Claude 视角。
- **改进方向**：由领域专家人工复核 / 补充事实点，或引入与 judge 不同族的第三方模型出题，可进一步提升独立性。

## 15 题清单（type · id · query）

### 比较类（考综合深度）
| id | query |
|---|---|
| `cmp-rn-lynx` | 对比 React Native 和 Lynx 在渲染与线程模型上的机制差异 |
| `cmp-rag-longcontext` | 对比 RAG 和长上下文（long-context）两种给 LLM 补充外部知识的方案 |
| `cmp-rest-graphql-trpc` | 对比 REST、GraphQL、tRPC 在前端数据层的适用场景 |
| `cmp-claude-gpt-toolcall` | 对比 Claude 和 GPT 在 function calling / tool use 上的接口设计差异 |
| `cmp-coding-agents` | 对比 Claude Code、Codex、Cursor 在架构、能力边界与上下文处理方式上的差异 |

### 综述类（考拆解 + 广度）
| id | query |
|---|---|
| `srv-fe-perf` | 2026 年前端性能优化的主流手段有哪些 |
| `srv-fe-llm-streaming` | 前端如何做 LLM 流式响应（SSE/streaming）的工程实践 |
| `srv-ai-chat-eng` | Web 端实现 AI 对话产品需要解决哪些工程问题（流式/中断/上下文/成本） |
| `srv-rag-retrieval` | RAG 系统的检索质量优化有哪些主流方法 |
| `srv-cli-vs-mcp` | 2026 年 AI agent 集成中，CLI 工具和 MCP 各自的优劣与适用场景是什么 |

### 时效类（考接地 + 时效，给 critic/searcher 量身定做）
| id | query |
|---|---|
| `tmp-react-2026` | 2026 年 React 生态最近有哪些重要变化 |
| `tmp-claude-agent` | 最近 Anthropic Claude 在 Agent / 编码能力上有哪些新进展 |
| `tmp-llm-cost` | 最近 LLM 推理成本下降的关键技术驱动是什么 |
| `tmp-fe-job-2026` | 2026 年前端开发岗位的要求发生了哪些可观察的变化 |
| `tmp-runtime-landscape` | 最近 Node.js / Deno / Bun 运行时格局有哪些变化 |

### 为什么按能力面配题（三类各 5）

- **比较类**考「综合深度」——多源信息整合、结构化对比。
- **综述类**考「拆解 + 广度」——把开放问题拆成子方向、并行覆盖。
- **时效类**考「接地 + 时效」——模型知识过期，逼它必须真检索（考 searcher），并触发 critic 的「时效过期」判据（考 critic）。

三类合起来覆盖系统的不同能力面，让评估能**分维度归因**——而不是笼统地说「多 agent 更好」。

## 来源存档（must_cover_facts 的权威出处）

每条事实草拟时查证的主要权威来源（用于溯源；`must_cite_sources` 字段只写「来源类型期望」，精确 URL 存这里）：

| id | 主要权威来源 |
|---|---|
| `cmp-rn-lynx` | lynxjs.org 官方文档 / blog |
| `cmp-rag-longcontext` | meilisearch 技术博客、arXiv 2501.01880 |
| `cmp-rest-graphql-trpc` | 2026 技术指南共识（apiscout.dev、sdtimes.com） |
| `cmp-claude-gpt-toolcall` | platform.claude.com + developers.openai.com 官方 API 文档 |
| `cmp-coding-agents` | code.claude.com、cursor.com、Codex 官方文档 |
| `srv-fe-perf` | web.dev/vitals 等 |
| `srv-fe-llm-streaming` | 工程实践文章（含 Nginx SSE 配置一手实践） |
| `srv-ai-chat-eng` | AI chat UI / context-window 工程文章 |
| `srv-rag-retrieval` | RAG best-practices 文章、arXiv 2407.01219 |
| `srv-cli-vs-mcp` | 2026 社区文章（firecrawl、scalekit 等；token 倍数为第三方 benchmark 近似） |
| `tmp-react-2026` | react.dev 官方 blog / versions |
| `tmp-claude-agent` | anthropic.com/news（模型迭代快，以官方为准） |
| `tmp-llm-cost` | 推理优化技术文章（量级数字为近似） |
| `tmp-fe-job-2026` | 开发者调查 / 招聘市场报告（趋势性强、二级来源为主） |
| `tmp-runtime-landscape` | nodejs.org、endoflife.date（防二手博客的过前版本号，如误传的 Deno 3.0 / Bun 2.0） |

> 注：timeliness 类事实有时效性，会随生态变化过期——重跑评估前建议按上表来源复核一次（尤其 `tmp-claude-agent` / `tmp-runtime-landscape`）。

## 完整标注（人类可读版）

> `eval/dataset.jsonl` 是机器读的（每行一条 JSON，供 `eval/run.ts` 逐行解析），不便阅读。此处按题列出全部 `must_cover_facts`，供人工审阅 / 复核。两者应保持一致，以 jsonl 为准。

### 比较类

**`cmp-rn-lynx` · 对比 React Native 和 Lynx 在渲染与线程模型上的机制差异**
- Lynx 采用双线程架构：主线程由定制 JS 引擎 PrimJS 驱动、负责 UI 渲染与高优先级同步任务，后台线程默认运行业务代码以避免阻塞主线程
- Lynx 通过定制渲染引擎直接渲染为原生 UI，不依赖 WebView
- Lynx 的 Instant First-Frame Rendering（IFR）短暂阻塞主线程直到首帧渲染完成，以消除启动白屏
- React Native 传统上通过 JS 线程 + 桥接（bridge）与原生 UI 线程通信；Lynx 用双 runtime 静态划分替代这种模型

**`cmp-rag-longcontext` · 对比 RAG 和长上下文（long-context）两种给 LLM 补充外部知识的方案**
- RAG 在生成前先从外部知识库/向量库检索相关片段注入 prompt；长上下文方案把完整文档直接塞进模型的长上下文窗口、无需检索模块
- RAG 只喂入少量相关片段，token 量小、单次成本与延迟低；长上下文处理超大输入（200k+ token）计算成本与延迟显著更高
- RAG 只需更新外部知识库即可获得最新知识、无需重训，适合动态/时效性数据；长上下文更适合不常变的静态内容
- RAG 的答案可回溯到检索来源、天然支持引用溯源；纯长上下文没有自动的来源标注
- 两者性能对比无绝对赢家，结论随模型能力与场景而异

**`cmp-rest-graphql-trpc` · 对比 REST、GraphQL、tRPC 在前端数据层的适用场景**
- REST 基于多个资源端点 + HTTP 方法、通常返回 JSON，语言/客户端无关、通用性强，适合公开 API 与需长期向后兼容的场景
- GraphQL 通过单一端点让客户端按需精确查询字段，避免 over-fetching / under-fetching，适合多客户端与数据需求多变的复杂前端
- tRPC 是 TypeScript 专用方案：前后端共享类型、无需 schema 文件或代码生成即实现端到端类型安全，适合全栈 TS 单体/monorepo
- tRPC 依赖前后端同为 TypeScript，不适用于公开 API 或非 TS 客户端
- 三者是取舍而非优劣：REST 通用简单、GraphQL 灵活但需维护 schema、tRPC 省 API 边界层但耦合 TS 栈

**`cmp-claude-gpt-toolcall` · 对比 Claude 和 GPT 在 function calling / tool use 上的接口设计差异**
- Anthropic 称此能力为 tool use，工具定义字段为 name / description / input_schema；OpenAI 称 function calling，工具定义为 type:function + name / description / parameters
- Claude 用 content-block 架构返回 tool_use 块（含 id/name/input，input 是已解析 JSON 对象）；OpenAI 返回 tool_calls 数组（arguments 是需自行 parse 的 JSON 字符串）
- 回传结果方式不同：Claude 用 user 消息里的 tool_result 块（含 tool_use_id）；OpenAI 用 role:tool 消息（含 tool_call_id）
- 停止信号不同：Claude 触发工具调用时 stop_reason 为 tool_use；OpenAI 对应 finish_reason 为 tool_calls
- 两者都支持 tool_choice 控制与 strict 模式

**`cmp-coding-agents` · 对比 Claude Code、Codex、Cursor 在架构、能力边界与上下文处理方式上的差异**
- Claude Code 是 agentic 命令行/终端工具（也有 IDE/桌面/Web 端），能读代码库、改文件、跑命令并做 git 提交/PR
- Claude Code 采用按需检索上下文：不建持久索引，靠 grep/glob/读文件即时获取，用 CLAUDE.md 作为项目指令文件
- Cursor 是 VS Code 的 fork（AI 内建于编辑器核心），支持 Tab 补全与 Agent 多文件编辑，可切换多家模型
- Cursor 通过代码库索引获取上下文：将代码切块计算 embedding 做语义检索
- OpenAI Codex 提供 CLI / 云端 agent / IDE 扩展，云端模式在隔离沙箱并行运行任务、可产出 PR，用 AGENTS.md 配置项目指令

### 综述类

**`srv-fe-perf` · 2026 年前端性能优化的主流手段有哪些**
- 代码分割（code splitting）：按路由/组件动态 import 减小首屏 bundle
- 懒加载（lazy loading）：非首屏资源延迟到需要时再加载
- Core Web Vitals 指标优化：LCP < 2.5s、INP < 200ms（2024 取代 FID）、CLS < 0.1
- 图片优化：WebP/AVIF 现代格式 + 响应式图片 + 图片懒加载
- React Server Components / 流式 SSR：服务端渲染减少客户端 JS 与首屏时间
- 资源提示：preload / preconnect / prefetch 提前建立连接与加载
- 打包优化：tree shaking、bundle 体积控制、关键 CSS 内联

**`srv-fe-llm-streaming` · 前端如何做 LLM 流式响应（SSE/streaming）的工程实践**
- SSE（Server-Sent Events）是主流传输：单向 server→client、纯 HTTP、可穿透代理/CDN
- EventSource 有局限：只支持 GET、不能自定义请求头、无法用 POST 传对话历史
- fetch + ReadableStream（getReader）方案支持 POST、自定义 header、细粒度错误控制
- 分块解析：用 TextDecoder 把 Uint8Array 解码为文本、累积 buffer 后增量渲染
- 用 AbortController 实现「停止生成」，即时中断以省 token/成本
- 基础设施：关闭代理缓冲（如 Nginx X-Accel-Buffering: no）+ keepalive 心跳防空闲断开

**`srv-ai-chat-eng` · Web 端实现 AI 对话产品需要解决哪些工程问题（流式/中断/上下文/成本）**
- 流式渲染与部分 token 处理：缓冲未闭合的 markdown/代码块，避免半开标签破坏布局
- 中断生成（stop/abort）：允许用户中途停止以节省 API 成本
- 上下文窗口管理：多轮对话累积 token，需截断/摘要且不静默丢弃旧消息
- 成本控制/token 预算：长会话成本随历史增长，需 token budgeting、缓存、模型分级
- 重连与可恢复流：网络中断时避免重复输出，需重连/去重/缓冲
- 消息持久化与会话状态：跨刷新/设备保存历史 + 错误重试（regenerate）恢复

**`srv-rag-retrieval` · RAG 系统的检索质量优化有哪些主流方法**
- 分块策略（chunking）：语义分块、结构感知切分、块间 10-15% overlap
- 混合检索（hybrid search）：稠密向量 + 稀疏/BM25 关键词，用 RRF 融合，优于单一方法
- 重排（reranking）：用 cross-encoder（如 Cohere Rerank、BGE-reranker）对候选重打分
- 查询改写/扩展（query rewriting）：改写模糊或非独立查询，尤其利于多轮对话
- 嵌入模型选择/微调：针对领域选或微调 embedding 提升相似度判别
- 元数据过滤（metadata filtering）：用来源/章节/日期等标签过滤与排序

**`srv-cli-vs-mcp` · 2026 年 AI agent 集成中，CLI 工具和 MCP 各自的优劣与适用场景是什么**
- CLI 优势—token 效率：MCP 把所有工具 schema 注入上下文，成本比 CLI 高数倍（第三方 benchmark 约 4-32 倍，为近似）
- CLI 优势—模型原生熟悉度与可组合性：git/gh/curl/jq 等常见于训练数据，Unix 管道可单次完成多步
- MCP 优势—认证与治理：提供 per-user OAuth、审计日志、多租户/RBAC
- MCP 优势—有状态会话：可跨调用维持持久连接，CLI 每次新建进程无法保持状态
- 适用场景取舍：CLI 适合有成熟 CLI、单租户、高频成本敏感、需管道组合；MCP 适合无 CLI 的远程 SaaS、多租户需 per-user 认证、企业审计治理

### 时效类

**`tmp-react-2026` · 2026 年 React 生态最近有哪些重要变化**
- React Compiler 1.0 于 2025-10-07 在 React Conf 正式发布为稳定版，实现自动记忆化，减少手写 useMemo/useCallback
- React Compiler 支持 React 17+（含 React Native），17/18 需额外引入 react-compiler-runtime
- React 19 中 Server Components 与 Server Functions（use server）已稳定，Actions 与 useActionState 简化服务端 mutation
- React 19.2 为当前稳定线（React 19.0.0 于 2024-12-05 首发）
- Meta 报告 React Compiler 使初次加载与导航最多约提速 12%、部分交互约 2.5 倍

**`tmp-claude-agent` · 最近 Anthropic Claude 在 Agent / 编码能力上有哪些新进展**
- Claude Opus 4.6 于 2026-02-05 发布，SWE-bench Verified 约 76.2%，在 Claude Code 引入可并行协作的 agent teams 与上下文压缩
- Claude Opus 4.8 于 2026-05-28 发布，SWE-bench Verified 约 88.6%，在 Claude Code 支持并行子 agent 动态编排
- Claude Agent SDK 提供 TypeScript（@anthropic-ai/claude-agent-sdk）与 Python 两套库，是 Claude Code 背后同一 agent loop、内置工具、权限系统与 subagents 引擎
- 自 2026-06-15 起，订阅计划下的程序化用量（Agent SDK、claude -p、GitHub Actions）改为独立月度 credit 额度池计费
- Claude Opus 4.6 引入 1M token 上下文窗口（beta）与自适应扩展推理

**`tmp-llm-cost` · 最近 LLM 推理成本下降的关键技术驱动是什么**
- 量化（FP16→INT8/INT4）可将显存降低 2-4 倍、推理成本约降半，同时保持较高精度
- 投机解码（speculative decoding）用小 draft 模型提议多 token、大模型单次并行验证，提升吞吐
- 混合专家（MoE）每 token 仅稀疏激活部分参数，减少计算与数据搬运以降本
- GPT-4 级推理的 API 价格两年内从约 $30/百万 token 降至约 $0.4-0.5/百万 token（降幅约 95%，数字为近似）
- KV cache 压缩（如 3-bit 量化）可实现数倍显存缩减

**`tmp-fe-job-2026` · 2026 年前端开发岗位的要求发生了哪些可观察的变化**
- AI 编码工具已成为主流：多项开发者调查显示过半到多数开发者日常使用 AI 编码工具
- Copilot、Cursor、v0 等在 2026 已成为组件开发的标准脚手架而非实验性工具
- 岗位强调「验证与约束 AI 生成代码」的能力（review AI 输出而非无条件接受）
- 核心竞争力仍包括 React/TypeScript 性能深度、无障碍（WCAG）合规、设计系统架构

**`tmp-runtime-landscape` · 最近 Node.js / Deno / Bun 运行时格局有哪些变化**
- Node.js 24（Krypton）于 2025-10-28 晋升 LTS，基于 V8 13.6、npm 11，内置生产级 permission model
- Node.js 的 --experimental-strip-types 类型剥离在近期版本标记稳定，可直接运行 .ts 文件而无需构建步骤
- Node.js 的类型剥离仅移除类型注解、不转换 TS 语法，enums/decorators 等仍需 tsx/esbuild
- Deno 当前仍为 2.x 线（最新约 2.9.x，Deno 3 尚未发布）——注意部分博客的「Deno 3.0」为不实描述
- Bun 当前仍为 1.3.x 线（Bun 2.0 尚未发布）
