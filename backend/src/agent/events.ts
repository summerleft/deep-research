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
  | { type: 'final_answer'; delta: string }; // 综合阶段流式

// 事件顺序约定（TD §6.2）：plan_generated 在首个 subagent_started 之前；
// final_answer 段在所有 subagent_done 之后；done 收尾。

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
