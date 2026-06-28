// R3 smoke：直打 LiteLLM 的 Anthropic /v1/messages，验证 backend→LiteLLM→DeepSeek 路由通。
// 运行：pnpm -C backend exec tsx scripts/smoke-llm.ts
// 无真实 DEEPSEEK_API_KEY 时，会得到上游 401/400 —— 这仍证明"路由到 LiteLLM 且被转发"（看 litellm 日志）。
// 有真实 key 时应得 HTTP 200 + 文本。
import { llm } from '../src/llm/bootstrap.js';
import { logLlmCall } from '../src/llm/logger.js';

async function main(): Promise<void> {
  // bootstrap 已把这两个 env 设成 代理 base / master key
  const base = process.env.ANTHROPIC_BASE_URL!;
  const key = process.env.ANTHROPIC_API_KEY!;
  const model = llm.model;

  console.log(`[smoke] POST ${base}/v1/messages  model=${model}`);
  logLlmCall({ agent: 'smoke', model, base, status: 'start' });

  const t0 = Date.now();
  try {
    const res = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        authorization: `Bearer ${key}`,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 64,
        messages: [{ role: 'user', content: 'Reply with the single word: pong' }],
      }),
    });
    const latencyMs = Date.now() - t0;
    const text = await res.text();
    logLlmCall({
      agent: 'smoke',
      model,
      base,
      status: res.ok ? 'ok' : 'error',
      latencyMs,
      note: `http ${res.status}`,
    });
    console.log(`[smoke] HTTP ${res.status} (${latencyMs}ms)`);
    console.log(text.slice(0, 800));
    process.exit(res.ok ? 0 : 1);
  } catch (e) {
    logLlmCall({ agent: 'smoke', model, base, status: 'error', note: String(e) });
    console.error('[smoke] fetch failed (LiteLLM 没起？):', e);
    process.exit(2);
  }
}

void main();
