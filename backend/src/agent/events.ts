// SSE Phase 1 最小事件集（TD §6.1）。后续 phase 在此扩展。
export type ResearchEvent =
  | { type: 'text'; delta: string }
  | { type: 'source'; id: string; url: string; title: string } // id = registry 分配的稳定 id（如 S3）
  | { type: 'done' }
  | { type: 'error'; message: string; suggested_action: string };

// 单消费者 / 多生产者异步队列：桥接「SDK 主循环」与「工具 handler」两路并发产出的事件。
// 工具 handler 在进程内运行，需要把 source 事件 push 给同一个流，故用队列而非纯生成器。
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
