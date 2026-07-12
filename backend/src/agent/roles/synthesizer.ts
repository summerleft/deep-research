// R3 · Synthesizer sub-agent：把各 searcher 的摘要 + blackboard 全局来源，综合成带 [N] 引用的报告（流式）。
//
// 读取路径 = 「main agent 把上游 sub-agent 的 final message 拼进下游 prompt」的中介注入（非 sibling 通信）。
// 引用是数据：来源编号由 blackboard 确定性分配，synthesizer 只能引用清单里出现过的 [N]（幻觉编号在渲染期天然被丢弃）。
import { streamComplete } from '../../llm/complete.js';
import { llm } from '../../llm/bootstrap.js';
import type { SourceRegistry } from '../sourceRegistry.js';
import { type CriticOutput } from '../schemas.js';

const SYSTEM_PROMPT = `你是综合撰稿人（synthesizer）。给定用户原始问题、若干子问题的调研摘要、以及一份全局来源清单，
写一份结构化、逻辑连贯的 Markdown 研究报告（不是把各摘要简单拼接）：
- 有简短引言、按主题分小标题（##/###）、必要处用列表或表格、末尾给结论。
- 【引用】全局来源清单每条形如 "[3] 标题 — url"。在相应论断句末用 [N] 角标标注来源；N 必须来自清单里出现过的编号，
  绝不自行编号或引用不存在的编号；同一句可并列多个，如 [1][4]。
- 不要在文末罗列参考资料 / Sources 列表（来源由界面统一展示）。
- 若某子问题标注为「调研失败/缺失」，在报告中如实说明该部分未能完成，不要编造内容填补。
- 用与用户提问相同的语言，聚焦、不冗长。
- 若存在 critic 的反馈，请根据 critic 的反馈对上一次草稿进行修改，并给出修改后的报告，只改 critic 点名要修改的地方，其余段落原样保留，并且保留所有 [N] 引用编号不变，不要重新编号 / 不要删改未被点名处的引用。其他要求与刚刚提到的研究报告保持一致。
`;

export interface SynthFinding {
  question: string;
  status: 'ok' | 'failed';
  summary: string;
}

export interface SynthInput {
  userQuery: string;
  findings: SynthFinding[];
  registry: SourceRegistry;
  prevDraft?: string;
  criticFeedback?: CriticOutput;
}

export interface RunSynthesizerOpts {
  model?: string;
  signal?: AbortSignal;
  log?: (m: string) => void;
  maxAttempts?: number; // 流式有界重试次数（默认 2 = 原始 + 1 重试）
}

// 流式产出最终答案文本（orchestrator 逐段转成 final_answer 事件）。
export async function* runSynthesizer(
  input: SynthInput,
  opts: RunSynthesizerOpts = {},
): AsyncGenerator<string> {
  const model = opts.model ?? llm.model;

  const findingsBlock = input.findings
    .map((f, i) => {
      const head = `### 子问题 ${i + 1}：${f.question}`;
      return f.status === 'failed'
        ? `${head}\n（此子问题调研失败 / 缺失，无可用摘要。）`
        : `${head}\n${f.summary}`;
    })
    .join('\n\n');

  const sourcesBlock = input.registry.toNumberedList() || '（暂无来源）';

  const prompt = `原始问题：${input.userQuery}

=== 各子问题调研摘要 ===
${findingsBlock}

=== 全局来源清单（引用时用方括号编号 [N]）===
${sourcesBlock}

${input.prevDraft ? `=== 上一次稿件 ===\n${input.prevDraft}` : ''}

${input.criticFeedback ? `=== critic 的反馈 ===\n${input.criticFeedback.weak_claims.map((claim) => `- ${claim.claim}：${claim.why_weak}`).join('\n')}` : ''
    }

${input.criticFeedback ? `请根据以上反馈，对上一次稿件进行修改，并给出修改后的报告。` : '请综合以上材料，产出最终研究报告。'}`;

  // 有界重试：DeepSeek/SDK 偶发 "Reached maximum number of turns (1)"（thinking/text 被拆成两条 turn），
  // 恰在吐第一个字前抛出 → 可安全重跑。流式幂等约束：一旦已 yield 过 delta 就不能重来（流出的字收不回）。
  const maxAttempts = opts.maxAttempts ?? 2; // 原始 + 1 重试
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let emitted = false;
    try {
      for await (const delta of streamComplete({ system: SYSTEM_PROMPT, prompt, model, signal: opts.signal })) {
        emitted = true;
        yield delta;
      }
      return; // 本次流式正常收尾
    } catch (e) {
      // 已吐字（不可重来）或次数用尽 → 抛给上层按「增强项非闸门」降级
      if (emitted || attempt === maxAttempts) throw e;
      opts.log?.(`[retry] synthesizer 流式第 ${attempt}/${maxAttempts} 次失败，重试（未吐字、可安全重来）: ${String(e)}`);
    }
  }
}
