// R1 · Critic sub-agent（Phase 3，Tier 1）：接 synthesizer 的完整 draft + 全局来源清单，
// 做对抗性质疑，挑至多 3 条最薄弱论断，并给一个 confidence 标量（R2 据此判是否再迭代）。
//
// 形态同 planner：JSON 输出 + parseWithRetry（有界重试 = 防 runaway 的硬闸）。
// 定位「增强项而非闸门」：critic 崩了 / 超时则降级——orchestrator 直接采用未经 critic 的 draft，研究不因此挂掉。
import { complete } from '../../llm/complete.js';
import { llm } from '../../llm/bootstrap.js';
import { parseWithRetry, type ParseResult, type RetryLogger } from '../json.js';
import { CriticOutputSchema, type CriticOutput } from '../schemas.js';
import type { SourceRegistry } from '../sourceRegistry.js';

// ⬇️⬇️⬇️ R1 的灵魂 = 这个 prompt，也是面试官唯一会追问的地方。由你写，我不代笔。
// 把下面 4 个【TODO·你写】替换成真正的中文指令，落死我们讨论定死的三个设计决定：
//   1. confidence 的「一句话标量定义」——高 = 报告可交付、该停；时效过期只是拉低它的原因之一，不是独立维度。
//   2. 「挑不出实质问题就返回空 weak_claims + 高 confidence」的明确许可（防无病呻吟）。
//   3. 「薄弱 = 缺证据 / 推理跳跃 / 时效过期」，其中「缺证据」对照下方来源清单判定（不额外 web_fetch）。
// 末尾「只输出 JSON + fence + JSON 合法性硬约束」是机械样板（照 planner 备好），直接留用即可。
const SYSTEM_PROMPT = `你是对抗性审稿人（critic），根据输入的原始问题、synthesizer 的完整报告、全局来源清单，对抗性质疑，挑至多 3 条最薄弱论断，通过核对报告中的结论和来源信息的匹配度，判断是否存在证据不足、推理跳跃、时效过期等问题。

并提供对当前报告进行打分，若报告扎实无实质漏洞，直接返回空 weak_claims + 高 confidence。

只输出 JSON，不要任何解释文字。用 \`\`\`json 代码块包裹。
【JSON 合法性硬约束（务必遵守，否则会被拒绝）】
- 每个字符串值写成一行，值内不要换行。
- 字符串值内不要出现英文双引号 "；需要强调术语时用中文引号「」或直接不加引号。
- 不要出现未转义的控制字符。
输出格式：
{"weak_claims":[{"claim":"被批的原文片段","why_weak":"为什么弱"}],"confidence":0.0}`;

export interface CriticInput {
    userQuery: string;
    /** synthesizer 的完整报告（R2 里由 orchestrator 累积流式输出得到）。 */
    draftAnswer: string;
    /** 全局来源清单，判「缺证据」的对照物（沿用 synthesizer 的 blackboard registry）。 */
    registry: SourceRegistry;
}

export type CriticResult = ParseResult<CriticOutput>;

export interface RunCriticOpts {
    model?: string;
    signal?: AbortSignal;
    log?: RetryLogger;
    /** 测试注入：覆盖真实 LLM 调用。R7 用它确定性地喂低 confidence，验 R2 收敛/降级，不真烧 token。 */
    call?: (attempt: number, feedback: string | null) => Promise<string>;
    maxAttempts?: number;
    sessionId?: string; // R3 · 计费归组 id（agentRole 本地填 'critic'）
}

export async function runCritic(input: CriticInput, opts: RunCriticOpts = {}): Promise<CriticResult> {
    const model = opts.model ?? llm.model;
    const sourcesBlock = input.registry.toNumberedList() || '（暂无来源）';

    // 把 draft + 来源清单拼进 user prompt；retry 时把上次失败原因回注（沿用 planner 的自纠错套路）。
    const buildPrompt = (feedback: string | null): string => {
        const base = `原始问题：${input.userQuery}

=== 待审报告（synthesizer 稿）===
${input.draftAnswer}

=== 全局来源清单（判「缺证据」时对照，[N] 为来源编号）===
${sourcesBlock}

请审阅上稿，按系统提示的 schema 输出。`;
        return feedback
            ? `${base}\n\n【上一次输出不合规，被拒绝】原因：${feedback}\n请严格按 schema 重新只输出合规 JSON（用 \`\`\`json fence）。`
            : base;
    };

    const call =
        opts.call ??
        ((_attempt: number, feedback: string | null): Promise<string> =>
            complete({
                system: SYSTEM_PROMPT,
                prompt: buildPrompt(feedback),
                model,
                signal: opts.signal,
                meta: opts.sessionId ? { sessionId: opts.sessionId, agentRole: 'critic' } : undefined,
            }));

    return parseWithRetry({
        schema: CriticOutputSchema,
        call,
        log: opts.log,
        role: 'critic',
        maxAttempts: opts.maxAttempts,
    });
}
