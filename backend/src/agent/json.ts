// 稳健 JSON 抽取 + 带反馈的重试解析（Phase 2 R6 的核心机制）。
//
// 为什么需要它：跨 provider 输出风格不同（TD §8）——DeepSeek 偏好 ```json fence，Claude 偏好裸 JSON；
// 且模型偶发多话/截断。extractJson 容忍两种 fence 与前后噪声；parseWithRetry 在失败时把「具体错误原因」
// 回注给模型再试，最多 N 次后判 failed。有界重试 = 防无限互怼/烧钱的硬闸（对齐 PRD 附录 B）。
import type { ZodType } from 'zod';

/** 从模型原始输出里抽出第一个平衡的 { ... } JSON 串；容忍 ```json fence 与前后噪声。 */
export function extractJson(raw: string): string | null {
  if (!raw) return null;
  // 优先取 fenced code block 内容（```json ... ``` 或 ``` ... ```）
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1] : raw;
  const start = body.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < body.length; i++) {
    const ch = body[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return body.slice(start, i + 1);
    }
  }
  return null;
}

export type RetryLogger = (msg: string) => void;

export interface ParseWithRetryOpts<T> {
  schema: ZodType<T>;
  /** call(attempt, feedback)：返回模型原始文本。feedback = 上次失败原因（首次为 null，供模型自我纠错）。 */
  call: (attempt: number, feedback: string | null) => Promise<string>;
  maxAttempts?: number; // 总尝试次数（含首次）；默认 3 = 首次 + 2 次 retry
  log?: RetryLogger;
  role?: string;
}

export interface ParseResult<T> {
  success: boolean;
  data?: T;
  attempts: number;
  error?: string;
}

/** 带反馈的有界重试解析：每次失败把 Zod/parse 错误回注给下一次调用，超过上限判 failed。 */
export async function parseWithRetry<T>(opts: ParseWithRetryOpts<T>): Promise<ParseResult<T>> {
  const max = opts.maxAttempts ?? 3;
  const log = opts.log ?? (() => {});
  const role = opts.role ?? 'agent';
  let feedback: string | null = null;
  let lastErr = '';

  for (let attempt = 1; attempt <= max; attempt++) {
    let raw = '';
    try {
      raw = await opts.call(attempt, feedback);
    } catch (e) {
      lastErr = `call failed: ${String(e)}`;
      feedback = lastErr;
      if (attempt < max) log(`[${role}] attempt ${attempt} call error (${lastErr}); retry`);
      continue;
    }

    const jsonStr = extractJson(raw);
    if (jsonStr) {
      try {
        const parsed = JSON.parse(jsonStr);
        const res = opts.schema.safeParse(parsed);
        if (res.success) {
          if (attempt > 1) log(`[${role}] retry succeeded on attempt ${attempt}`);
          return { success: true, data: res.data, attempts: attempt };
        }
        lastErr = res.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
      } catch (e) {
        lastErr = `JSON.parse failed: ${String(e)}`;
      }
    } else {
      lastErr = 'no JSON object found in output';
    }

    feedback = lastErr;
    if (attempt < max) log(`[${role}] attempt ${attempt} bad JSON (${lastErr}); issuing retry with feedback`);
  }

  return { success: false, attempts: max, error: lastErr };
}
