// SSE 事件目录（按 phase 累积）。Phase 1 最小集 + Phase 2 多 agent 扩展（TD §6.1 / §6.2）。
export interface PlanSubQuestion {
  id: string;
  question: string;
  rationale: string;
}

export type ResearchEvent =
  // —— Phase 1 最小集（保留）——
  | { type: 'text'; delta: string } // Phase 1 单 agent 流式文本；Phase 2 综合阶段改用 final_answer
  | { type: 'source'; id: string; url: string; title: string } // id = blackboard 分配的数字稳定 id（如 "3"）
  | { type: 'done' }
  | { type: 'error'; message: string; suggested_action: string }
  // —— Phase 2 扩展（TD §6.2）——
  | { type: 'plan_generated'; sub_questions: PlanSubQuestion[] }
  | { type: 'subagent_started'; sub_question_id: string }
  | { type: 'subagent_progress'; sub_question_id: string; status: 'searching' | 'analyzing' }
  | {
      type: 'subagent_done';
      sub_question_id: string;
      summary: string;
      source_count: number;
      status: 'ok' | 'failed';
    }
  | { type: 'final_answer'; delta: string } // 综合阶段流式
  // —— Phase 3 · R2 critic-actor（TD §6.3）——
  // 注：以下 shape 为 Tier2 最小版，字段可按前端渲染需要再调（你的 Tier2 决定）。
  | { type: 'critic_started'; iteration: number } // 每轮 critic 调用前发；填补「审阅中」静默 gap，前端据此显示进度
  | { type: 'critic_feedback'; weak_claims: { claim: string; why_weak: string }[]; confidence: number; iteration: number }
  | { type: 'synthesizer_revising'; iteration: number } // 前端"重置锚点"：清空答案区，接下来的 final_answer 是修订版
  // critic-actor 循环终态：面板据此定终局，避免"审阅中→无意见→凭空消失"。converged=达标收敛；
  // max_rounds=审了但没说服撞上限；degraded=critic 崩/降级 或 改稿失败（增强项非闸门）
  | { type: 'critic_settled'; reason: 'converged' | 'max_rounds' | 'degraded'; iteration: number; confidence?: number }
  // R4 · cost 实时回流：LiteLLM callback 完成一次调用后，经 costBus 按 session 路由进来。
  // 前端累加展示（累计 cost 精确到 0.001 USD / 累计 tokens / 各 role 耗时分布）。滞后于调用开始（callback 是调用完成后才发）。
  | { type: 'cost_update'; agent_role: string; input_tokens: number; output_tokens: number; cost_usd: number; latency_ms: number | null }
  // partial/全失败的「系统批注」——语义 ≠ 综合稿正文，故独立成事件（不复用 final_answer，避免被前端当草稿 delta 处理）。
  // level: partial=部分子问题失败仍有正文；failed=全部失败无有效正文。前端渲染成正文外的独立提示块。
  | { type: 'completeness_note'; level: 'partial' | 'failed'; text: string };

// 事件顺序约定（TD §6.2 / §6.3）：plan_generated 在首个 subagent_started 之前；
// final_answer 段在所有 subagent_done 之后；R2 起每轮先 critic_started 再 critic_feedback，
// 不收敛则 synthesizer_revising + 新一轮 final_answer；done 收尾。

// 单消费者 / 多生产者异步队列：桥接「orchestrator 主循环」与「工具 handler」两路并发产出的事件。
export class EventQueue<T> {
  private buffer: T[] = [];
  private waiting: ((r: IteratorResult<T>) => void) | null = null;
  private closed = false;

  push(item: T): void {
    if (this.closed) return;
    if (this.waiting) {
      const resolve = this.waiting;
      this.waiting = null;
      resolve({ value: item, done: false });
    } else {
      this.buffer.push(item);
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.waiting) {
      const resolve = this.waiting;
      this.waiting = null;
      resolve({ value: undefined as never, done: true });
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: (): Promise<IteratorResult<T>> => {
        if (this.buffer.length > 0) {
          return Promise.resolve({ value: this.buffer.shift()!, done: false });
        }
        if (this.closed) {
          return Promise.resolve({ value: undefined as never, done: true });
        }
        return new Promise((resolve) => {
          this.waiting = resolve;
        });
      },
    };
  }
}
