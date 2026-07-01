// Phase 2 · Main agent（lead-orchestrator）——代码化的控制面：planner → searchers(串行) → synthesizer。
//
// 为什么 main agent 是代码而非 LLM：Phase 2 验收要求确定性事件序列（plan_generated 恰 1、
// subagent_started == subagent_done == 子问题数、final_answer 段收尾），靠 LLM 主循环去精确命中这些计数太脆弱
// （尤其 DeepSeek）。把编排放进 TS 控制面 → 确定、可测、可审计；每个 sub-agent 仍是隔离 context 的 query()，
// 只把 final message 回流，来源统一并入 blackboard（SourceRegistry），无 sibling 通信。
import { llm } from '../llm/bootstrap.js';
import { logLlmCall } from '../llm/logger.js';
import { runPlanner } from './roles/planner.js';
import { runSearcher } from './roles/searcher.js';
import { runSynthesizer, type SynthFinding } from './roles/synthesizer.js';
import { SourceRegistry, type RegisteredSource } from './sourceRegistry.js';
import { EventQueue, type ResearchEvent } from './events.js';

export interface OrchestratorOpts {
  model?: string;
  /** 测试注入：强制第 i 个 searcher 失败（partial-failure 验收）。默认读 env RESEARCH_FORCE_FAIL_SUBAGENT。 */
  forceFailIndex?: number;
}

function envForceFailIndex(): number | undefined {
  const v = process.env.RESEARCH_FORCE_FAIL_SUBAGENT;
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

export async function* runResearch(
  userQuery: string,
  signal?: AbortSignal,
  opts: OrchestratorOpts = {},
): AsyncGenerator<ResearchEvent> {
  const queue = new EventQueue<ResearchEvent>();
  const registry = new SourceRegistry();
  const model = opts.model ?? llm.model;
  const forceFailIndex = opts.forceFailIndex ?? envForceFailIndex();
  const log = (m: string): void => console.log(m);
  const emitSource = (s: RegisteredSource): void =>
    queue.push({ type: 'source', id: s.id, url: s.url, title: s.title });

  const driver = (async (): Promise<void> => {
    const t0 = Date.now();
    try {
      // ── 1) Planner：拆解为 2-4 子问题（严校验 + 有界重试）────────────────
      logLlmCall({ agent: 'planner', model, base: llm.baseUrl, status: 'start' });
      const plan = await runPlanner(userQuery, { model, log, signal });
      if (!plan.success || !plan.data) {
        logLlmCall({ agent: 'planner', model, base: llm.baseUrl, status: 'error', note: plan.error });
        queue.push({
          type: 'error',
          message: `planner 未能产出合规子问题：${plan.error ?? 'unknown'}`,
          suggested_action: '稍后重试；若持续失败，简化问题或确认 LiteLLM/DeepSeek 可用性。',
        });
        return;
      }
      logLlmCall({
        agent: 'planner',
        model,
        base: llm.baseUrl,
        status: 'ok',
        latencyMs: Date.now() - t0,
        note: `sub_questions=${plan.data.sub_questions.length} attempts=${plan.attempts}`,
      });
      queue.push({ type: 'plan_generated', sub_questions: plan.data.sub_questions });

      // ── 2) Searchers：每个子问题一个隔离 sub-agent（串行 dispatch）──────────
      const findings: SynthFinding[] = [];
      let okCount = 0;
      for (let i = 0; i < plan.data.sub_questions.length; i++) {
        const sq = plan.data.sub_questions[i];
        queue.push({ type: 'subagent_started', sub_question_id: sq.id });
        const st0 = Date.now();
        logLlmCall({ agent: 'searcher', model, base: llm.baseUrl, status: 'start', note: sq.id });

        const res = await runSearcher(sq.question, registry, emitSource, {
          model,
          signal,
          forceFail: forceFailIndex === i,
          onProgress: (status) => queue.push({ type: 'subagent_progress', sub_question_id: sq.id, status }),
        });

        if (res.status === 'ok') okCount++;
        logLlmCall({
          agent: 'searcher',
          model,
          base: llm.baseUrl,
          status: res.status === 'ok' ? 'ok' : 'error',
          latencyMs: Date.now() - st0,
          note: `${sq.id} status=${res.status} sources=${res.sources.length}`,
        });
        queue.push({
          type: 'subagent_done',
          sub_question_id: sq.id,
          summary: res.summary.slice(0, 500),
          source_count: res.sources.length,
          status: res.status,
        });
        findings.push({ question: sq.question, status: res.status, summary: res.summary });
      }

      // ── 3) Synthesizer：综合成带 [N] 引用的报告（流式 final_answer）──────────
      const failCount = findings.length - okCount;
      logLlmCall({
        agent: 'synthesizer',
        model,
        base: llm.baseUrl,
        status: 'start',
        note: `ok=${okCount}/${findings.length}`,
      });

      let answer = '';
      for await (const delta of runSynthesizer({ userQuery, findings, registry }, { model, signal })) {
        answer += delta;
        queue.push({ type: 'final_answer', delta });
      }

      // partial-failure 降级声明：有 searcher 失败时，追加含明确关键词的完整性说明（R6 验收可检出）
      if (!answer.trim()) {
        const note =
          '本次研究未完成：全部子问题调研失败，无法获取足够来源，未能生成有效综合结果，请稍后重试。';
        answer = note;
        queue.push({ type: 'final_answer', delta: note });
      } else if (failCount > 0) {
        const note = `\n\n> ⚠️ 完整性说明：本次有 ${failCount}/${findings.length} 个子问题调研未完成（无法获取足够来源），以上为 partial 结果，可能不完整。`;
        answer += note;
        queue.push({ type: 'final_answer', delta: note });
      }

      const { valid, hallucinated } = registry.validateCitations(answer);
      if (hallucinated.length > 0) {
        console.warn(
          `[orchestrator] 模型引用了 ${hallucinated.length} 个不存在的来源编号（已拦截，界面不渲染）: ${hallucinated.join(', ')}`,
        );
      }
      logLlmCall({
        agent: 'synthesizer',
        model,
        base: llm.baseUrl,
        status: 'ok',
        latencyMs: Date.now() - t0,
        note: `cites valid=${valid.length} hallucinated=${hallucinated.length} sources=${registry.size()}`,
      });
      queue.push({ type: 'done' });
    } catch (e) {
      logLlmCall({ agent: 'orchestrator', model, base: llm.baseUrl, status: 'error', note: String(e) });
      queue.push({
        type: 'error',
        message: String(e),
        suggested_action: '稍后重试；确认 LiteLLM 容器健康、DeepSeek key 有效、网络可用。',
      });
    } finally {
      queue.close();
    }
  })();

  yield* queue;
  await driver;
}
