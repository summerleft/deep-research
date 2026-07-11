// R3 · Synthesizer sub-agent：把各 searcher 的摘要 + blackboard 全局来源，综合成带 [N] 引用的报告（流式）。
//
// 读取路径 = 「main agent 把上游 sub-agent 的 final message 拼进下游 prompt」的中介注入（非 sibling 通信）。
// 引用是数据：来源编号由 blackboard 确定性分配，synthesizer 只能引用清单里出现过的 [N]（幻觉编号在渲染期天然被丢弃）。
import { streamComplete } from '../../llm/complete.js';
import { llm } from '../../llm/bootstrap.js';
import type { SourceRegistry } from '../sourceRegistry.js';

const SYSTEM_PROMPT = `你是综合撰稿人（synthesizer）。给定用户原始问题、若干子问题的调研摘要、以及一份全局来源清单，
写一份结构化、逻辑连贯的 Markdown 研究报告（不是把各摘要简单拼接）：
- 有简短引言、按主题分小标题（##/###）、必要处用列表或表格、末尾给结论。
- 【引用】全局来源清单每条形如 "[3] 标题 — url"。在相应论断句末用 [N] 角标标注来源；N 必须来自清单里出现过的编号，
  绝不自行编号或引用不存在的编号；同一句可并列多个，如 [1][4]。
- 不要在文末罗列参考资料 / Sources 列表（来源由界面统一展示）。
- 若某子问题标注为「调研失败/缺失」，在报告中如实说明该部分未能完成，不要编造内容填补。
- 用与用户提问相同的语言，聚焦、不冗长。`;

export interface SynthFinding {
  question: string;
  status: 'ok' | 'failed';
  summary: string;
}

export interface SynthInput {
  userQuery: string;
  findings: SynthFinding[];
  registry: SourceRegistry;
}

export interface RunSynthesizerOpts {
  model?: string;
  signal?: AbortSignal;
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

请综合以上材料，产出最终研究报告。`;

  yield* streamComplete({ system: SYSTEM_PROMPT, prompt, model, signal: opts.signal });
}
