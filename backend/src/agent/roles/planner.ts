// R1 · Planner sub-agent：把开放问题拆成 2-4 个独立子问题（严校验 + 有界重试）。
// 定位：lead-orchestrator 中「main agent 先规划」的那一步——输出结构化 plan，后续 searcher 据此并行调研。
import { complete } from '../../llm/complete.js';
import { llm } from '../../llm/bootstrap.js';
import { parseWithRetry, type ParseResult, type RetryLogger } from '../json.js';
import { PlannerOutputSchema, type PlannerOutput } from '../schemas.js';

// 跨 provider 稳定输出的关键：明确「只输出 JSON + 用 fence 包裹 + 给 schema」。DeepSeek/Claude 都能跟随（TD §8）。
const SYSTEM_PROMPT = `你是研究规划师（planner）。把用户的开放问题拆成 2-4 个彼此独立、语义无重叠、可分别检索的子问题。
拆解策略：
- 比较类（X vs Y）：按「X 是什么 / Y 是什么 / 关键差异维度 / 各自适用场景」取其 2-4 条。
- 综述类（某领域现状）：按不同子方向 / 子技术拆。
- 时效类（最近发生了什么）：按「核心事件 / 影响与反应 / 背景脉络」拆。
硬要求：
- 数组长度必须 2 到 4。
- 每个子问题都要能独立丢给一个检索 agent 调研，合起来覆盖原问题。
- id 用短横线英文 slug（如 "react-19-server-comp"）。
- 只输出 JSON，不要任何解释文字。用 \`\`\`json 代码块包裹。
【JSON 合法性硬约束（务必遵守，否则会被拒绝）】
- 每个字符串值写成**一行**，值内**不要换行**。
- 字符串值内**不要出现英文双引号 "**；需要强调术语时用中文引号「」或直接不加引号。
- 不要出现未转义的控制字符。
输出格式：
{"sub_questions":[{"id":"slug","question":"完整子问题","rationale":"为什么拆这条"}]}`;

export type PlannerResult = ParseResult<PlannerOutput>;

export interface RunPlannerOpts {
  model?: string;
  log?: RetryLogger;
  signal?: AbortSignal;
  /** 测试注入：覆盖真实 LLM 调用（force-bad-json 用来确定性地驱动重试逻辑）。 */
  call?: (attempt: number, feedback: string | null) => Promise<string>;
  maxAttempts?: number;
  sessionId?: string; // R3 · 计费归组 id（agentRole 本地填 'planner'）
}

export async function runPlanner(userQuery: string, opts: RunPlannerOpts = {}): Promise<PlannerResult> {
  const model = opts.model ?? llm.model;

  const call =
    opts.call ??
    (async (_attempt: number, feedback: string | null): Promise<string> => {
      const hint = feedback && /JSON\.parse|Expected|control character|Unexpected/i.test(feedback)
        ? '\n特别注意：字符串值内不要有英文双引号和换行（这是上次失败的常见原因）。'
        : '';
      const prompt = feedback
        ? `原始问题：${userQuery}\n\n【上一次输出不合规，被拒绝】原因：${feedback}${hint}\n请严格按系统提示的 schema 重新只输出合规 JSON（用 \`\`\`json fence）。`
        : userQuery;
      return complete({
        system: SYSTEM_PROMPT,
        prompt,
        model,
        signal: opts.signal,
        meta: opts.sessionId ? { sessionId: opts.sessionId, agentRole: 'planner' } : undefined,
      });
    });

  return parseWithRetry({
    schema: PlannerOutputSchema,
    call,
    log: opts.log,
    role: 'planner',
    maxAttempts: opts.maxAttempts,
  });
}
