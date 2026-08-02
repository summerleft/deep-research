// 单次 / 流式 LLM 完成的薄封装（走 Agent SDK query() → LiteLLM）。
// ⚠️ 依赖 bootstrap 已先于 SDK import（设 ANTHROPIC_BASE_URL/API_KEY）。
import { billingEnv, BillingMeta } from './billing.js';
import { llm } from './bootstrap.js';
import { query } from '@anthropic-ai/claude-agent-sdk';

export interface CompleteOpts {
  system: string;
  prompt: string;
  model?: string; // 别名，默认 llm.model；跨 provider 测试时传 'claude'
  maxTurns?: number;
  signal?: AbortSignal;
  timeoutMs?: number; // 单次 LLM 调用硬超时（防 runaway：如上游鉴权失败时 SDK/LiteLLM 退避重试导致的挂起）
  meta?: BillingMeta
}

const DEFAULT_TIMEOUT_MS = 60_000;

// 中断底层 query 进程时的安全兜底：若进程"还没 ready / 已关闭"，interrupt() 会**同步抛**
// `ProcessTransport is not ready for writing`。它挂在 setTimeout / AbortSignal 回调里，抛出会成为
// 未捕获异常 → 掀翻整个 Node 进程（曾致 critic 抖动时后端整崩）。这里 sync throw + async reject 都吞掉。
function safeInterrupt(q: { interrupt: () => unknown }): void {
  try {
    void Promise.resolve(q.interrupt()).catch(() => {});
  } catch {
    /* transport not ready / already closed —— 忽略 */
  }
}

// 收集一次完成的全部文本（无工具）。用于 planner / synthesizer 的非流式调用。
export async function complete(opts: CompleteOpts): Promise<string> {
  const q = query({
    prompt: opts.prompt,
    options: {
      model: opts.model ?? llm.model,
      systemPrompt: opts.system,
      maxTurns: opts.maxTurns ?? 1,
      env: billingEnv(opts.meta)
    },
  });
  const timer = setTimeout(() => safeInterrupt(q), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  if (opts.signal) opts.signal.addEventListener('abort', () => safeInterrupt(q));

  let assistantText = '';
  let resultText = '';
  try {
    for await (const msg of q as AsyncIterable<any>) {
      if (msg.type === 'assistant') {
        for (const block of msg.message?.content ?? []) {
          if (block.type === 'text' && block.text) assistantText += block.text;
        }
      } else if (msg.type === 'result' && msg.subtype === 'success' && typeof msg.result === 'string') {
        resultText = msg.result;
      }
    }
  } finally {
    clearTimeout(timer);
  }
  // result 优先（SDK 给的最终文本）；空则回退累积的 assistant 文本
  return resultText || assistantText;
}

// 流式完成：逐段 yield 文本增量（过滤 thinking_delta）。用于 synthesizer 的 final_answer 流。
export async function* streamComplete(opts: CompleteOpts): AsyncGenerator<string> {
  const q = query({
    prompt: opts.prompt,
    options: {
      model: opts.model ?? llm.model,
      systemPrompt: opts.system,
      maxTurns: opts.maxTurns ?? 1,
      includePartialMessages: true,
      env: billingEnv(opts.meta)
    },
  });
  const timer = setTimeout(() => safeInterrupt(q), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  if (opts.signal) opts.signal.addEventListener('abort', () => safeInterrupt(q));

  let emitted = false;
  let fallback = '';
  try {
    for await (const msg of q as AsyncIterable<any>) {
      if (msg.type === 'stream_event') {
        const delta = msg.event?.delta;
        if (msg.event?.type === 'content_block_delta' && delta?.type === 'text_delta' && delta.text) {
          emitted = true;
          yield delta.text as string;
        }
      } else if (msg.type === 'result' && msg.subtype === 'success' && typeof msg.result === 'string') {
        fallback = msg.result;
      }
    }
  } finally {
    clearTimeout(timer);
  }
  // 兜底：若增量没吐出文本，用最终结果补一段（保证有输出）
  if (!emitted && fallback) {
    console.warn('[fallback] streamComplete：增量流未产出文本，改用最终 result 兜底一次');
    yield fallback;
  }
}
