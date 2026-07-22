// Phase 2 · Main agent（lead-orchestrator）——代码化的控制面：planner → searchers(串行) → synthesizer。
//
// 为什么 main agent 是代码而非 LLM：Phase 2 验收要求确定性事件序列（plan_generated 恰 1、
// subagent_started == subagent_done == 子问题数、final_answer 段收尾），靠 LLM 主循环去精确命中这些计数太脆弱
// （尤其 DeepSeek）。把编排放进 TS 控制面 → 确定、可测、可审计；每个 sub-agent 仍是隔离 context 的 query()，
// 只把 final message 回流，来源统一并入 blackboard（SourceRegistry），无 sibling 通信。
import { llm } from '../llm/bootstrap.js';
import { env } from '../env.js';
import { logLlmCall } from '../llm/logger.js';
import { runPlanner } from './roles/planner.js';
import { runSearcher } from './roles/searcher.js';
import { runSynthesizer, type SynthFinding, type SynthInput } from './roles/synthesizer.js';
import { runCritic } from './roles/critic.js';
import { SourceRegistry, type RegisteredSource } from './sourceRegistry.js';
import { EventQueue, type ResearchEvent } from './events.js';
import { mapWithConcurrency } from './concurrency.js';
import { registerStream, unregisterStream } from './costBus.js';
import { randomUUID } from 'node:crypto';

// R2 · critic-actor 收敛：confidence 达标 或 迭代满上限，任一即停（防无限互怼烧钱）。后续可挪到 env。
const MAX_CRITIC_ROUNDS = 2;
const CONVERGENCE_THRESHOLD = 0.8;

export interface OrchestratorOpts {
  model?: string;
  /** 测试注入：强制第 i 个 searcher 失败（partial-failure 验收）。默认读 env RESEARCH_FORCE_FAIL_SUBAGENT。 */
  forceFailIndex?: number;
  /**
   * 测试注入：覆盖循环里 critic 的真实 LLM 调用（converge-cap 验收）。
   * force-low-confidence.ts 用它确定性地喂低 confidence，证明"持续低分→恰好 2 轮停止"，不真烧 critic token。
   */
  criticCall?: (attempt: number, feedback: string | null) => Promise<string>;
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
  const sessionId = randomUUID();
  // R4 · 注册活跃流：webhook 收到该 session 的 cost 时，据此把 cost_update 路由进这条 queue。
  registerStream(sessionId, queue);

  const driver = (async (): Promise<void> => {
    const t0 = Date.now();
    try {
      // ── 1) Planner：拆解为 2-4 子问题（严校验 + 有界重试）────────────────
      logLlmCall({ agent: 'planner', model, base: llm.baseUrl, status: 'start' });
      const plan = await runPlanner(userQuery, { model, log, signal, sessionId });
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

      // ── 2) Searchers：每个子问题一个隔离 sub-agent，**并发上限**并行 dispatch ──────────
      // worker-pool：至多 concurrency 个 searcher 同时在跑；capped 的子问题在前端保持 pending，有空位再起。
      // 事件顺序契约仍成立：plan_generated 已在上面 push（早于任何 subagent_started）；synthesizer 在
      // mapWithConcurrency await 之后才跑（晚于所有 subagent_done）。blackboard.add 同步无锁，编号稳定唯一。
      const subQuestions = plan.data.sub_questions; // 捕获，避免闭包内 TS 丢失 plan.data 收窄
      const concurrency = env.searcherConcurrency;
      const searchResults = await mapWithConcurrency(
        subQuestions,
        concurrency,
        async (sq, i) => {
          queue.push({ type: 'subagent_started', sub_question_id: sq.id });
          const st0 = Date.now();
          logLlmCall({ agent: 'searcher', model, base: llm.baseUrl, status: 'start', note: sq.id });

          const res = await runSearcher(sq.question, registry, emitSource, {
            model,
            signal,
            forceFail: forceFailIndex === i,
            onProgress: (status) => queue.push({ type: 'subagent_progress', sub_question_id: sq.id, status }),
            sessionId,
          });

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
          return res;
        },
      );

      // 结果按子问题原顺序回收（mapWithConcurrency 保序），供 synthesizer 稳定编号「子问题 1/2/3」
      const findings: SynthFinding[] = searchResults.map((res, i) => ({
        question: subQuestions[i].question,
        status: res.status,
        summary: res.summary,
      }));
      const okCount = searchResults.filter((r) => r.status === 'ok').length;

      // ── 3) Synthesizer + critic-actor 循环（R2）────────────────────────────
      const failCount = findings.length - okCount;

      // 改动点1：流式产一版草稿 —— 边 push final_answer delta 边累加完整文本返回。
      // v1 与每次改稿都走它；累加出的完整 draft 即喂给 critic 的输入。
      const streamDraft = async (synthInput: SynthInput): Promise<string> => {
        let d = '';
        for await (const delta of runSynthesizer(synthInput, { model, signal, log, sessionId })) {
          d += delta;
          queue.push({ type: 'final_answer', delta });
        }
        return d;
      };

      logLlmCall({
        agent: 'synthesizer',
        model,
        base: llm.baseUrl,
        status: 'start',
        note: `ok=${okCount}/${findings.length}`,
      });

      // draft_1（v1，流给前端）
      let draft = await streamDraft({ userQuery, findings, registry });

      // 改动点2核心：critic-actor 循环。交"最后被 critic 审过的稿"；Markov 只带最新 draft + 最新意见。
      for (let round = 1; round <= MAX_CRITIC_ROUNDS; round++) {
        // critic 审的是"纯 draft"（此刻还没追加 partial-failure 说明 / 引用校验）
        // 先发 critic_started：填补"审阅中"静默 gap（runCritic 是纯 await，中途不产事件），前端据此显示进度
        queue.push({ type: 'critic_started', iteration: round });
        const cst0 = Date.now();
        const fb = await runCritic(
          { userQuery, draftAnswer: draft, registry },
          { model, signal, log, call: opts.criticCall, sessionId },
        );
        logLlmCall({
          agent: 'critic',
          model,
          base: llm.baseUrl,
          status: fb.success ? 'ok' : 'error',
          latencyMs: Date.now() - cst0,
          note: fb.success
            ? `round=${round} confidence=${fb.data?.confidence} weak=${fb.data?.weak_claims.length}`
            : `round=${round} ${fb.error ?? 'unknown'}`,
        });

        // 降级：critic 崩/超时 → 停循环，交当前 draft，研究不因此挂（增强项非闸门）
        if (!fb.success || !fb.data) {
          log(`[degrade] critic 审阅失败(重试耗尽)，采用当前未审稿: ${fb.error ?? 'unknown'}`);
          queue.push({ type: 'critic_settled', reason: 'degraded', iteration: round });
          break;
        }

        // critique 可见化：前端渲染成「审阅意见」块
        queue.push({
          type: 'critic_feedback',
          weak_claims: fb.data.weak_claims,
          confidence: fb.data.confidence,
          iteration: round,
        });

        // 收敛：达标 → 交当前（已审）draft
        if (fb.data.confidence >= CONVERGENCE_THRESHOLD) {
          queue.push({ type: 'critic_settled', reason: 'converged', iteration: round, confidence: fb.data.confidence });
          break;
        }
        // 撞上限：最后一轮批完仍不达标 → 停，交最后被审过的 draft（防无限互怼）
        if (round === MAX_CRITIC_ROUNDS) {
          log('[critic-actor] max iterations reached');
          queue.push({ type: 'critic_settled', reason: 'max_rounds', iteration: round, confidence: fb.data.confidence });
          break;
        }

        // 否则改稿：前端先收到"重置锚点"，清空答案区再接修订版
        queue.push({ type: 'synthesizer_revising', iteration: round });
        try {
          // 改动点3：Markov 注入——带上一版 + 最新意见重跑。
          draft = await streamDraft({ userQuery, findings, registry, prevDraft: draft, criticFeedback: fb.data });
        } catch (e) {
          // 改稿也是"增强项非闸门"：v2 综合流式失败(DeepSeek/LiteLLM 抖动) → 保留上一版已审稿 draft，
          // 停循环、研究照常收尾（draft 未被重新赋值，仍是上一版）。
          log(`[degrade] 改稿失败(重试耗尽)，回退上一版已审稿: ${String(e)}`);
          queue.push({ type: 'critic_settled', reason: 'degraded', iteration: round });
          break;
        }
      }

      // ── 改动点2：完整性批注 + 引用校验 —— 只对"最终稿"做一次 ──────────
      // 批注是「系统元信息」而非综合稿正文，故走独立事件 completeness_note（不再复用 final_answer 追加进正文流），
      // 前端在正文外单独渲染，天然免疫「被当草稿 delta 误处理」。
      let answer = draft;
      if (!answer.trim()) {
        // 全失败：正文本身为空。给正文一段兜底文案（前端不白屏），批注单独发。
        log('[fallback] 综合稿为空 → 输出"研究未完成"兜底正文 + failed 批注');
        answer = '未能生成有效研究结果。所有子问题调研均未获取到足够来源，请稍后重试或换一个提法。';
        queue.push({ type: 'final_answer', delta: answer });
        queue.push({
          type: 'completeness_note',
          level: 'failed',
          text: '本次研究未完成：全部子问题调研失败，无法获取足够来源。',
        });
      } else if (failCount > 0) {
        // partial：正文（draft）保持原样，仅补一条独立批注。不再 answer += note。
        log(`[degrade] partial：${failCount}/${findings.length} 子问题失败，输出 partial 结果`);
        queue.push({
          type: 'completeness_note',
          level: 'partial',
          text: `本次有 ${failCount}/${findings.length} 个子问题调研未完成（无法获取足够来源），以上为 partial 结果，可能不完整。`,
        });
      }

      // 引用校验只针对正文 answer（批注不含 [N] 引用，本就不该进校验范围）。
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
      // 先注销再关流：研究结束后到达的迟到 cost callback 直接丢弃（cost 已落库，实时展示非闸门）。
      unregisterStream(sessionId);
      queue.close();
    }
  })();

  yield* queue;
  await driver;
}
