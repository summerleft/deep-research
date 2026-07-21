// R3 · 接收 LiteLLM generic_api callback，逐条写 llm_calls。
//
// 字段名依据 LiteLLM StandardLoggingPayload 规范（fact-checked，docs.litellm.ai/docs/proxy/logging_spec）：
//   顶层 response_cost / prompt_tokens / completion_tokens / model / response_time（秒）；
//   我们经 x-litellm-spend-logs-metadata 注入的字段落在 metadata.spend_logs_metadata.*。
// ⚠️ payload 是 List[StandardLoggingPayload]（数组，可能一次多条），需遍历。
import { Hono } from 'hono';
import { recordLlmCall } from '../db/client.js';
import { publishCost } from '../agent/costBus.js';

export const costCallback = new Hono();

interface StandardLoggingPayload {
  response_cost?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  model?: string;
  response_time?: number; // 秒；流式则为 time-to-first-token
  metadata?: { spend_logs_metadata?: { session_id?: string; agent_role?: string } };
}

// LiteLLM success_callback 会 POST 到这里。内网端点，暂不鉴权（TODO：加共享密钥头校验）。
costCallback.post('/internal/cost-callback', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, reason: 'invalid json' }, 400);
  }

  // 规范说是数组；容错单对象也收。
  const items: StandardLoggingPayload[] = Array.isArray(body) ? body : [body as StandardLoggingPayload];
  let written = 0;
  for (const p of items) {
    const meta = p?.metadata?.spend_logs_metadata;
    const sessionId = meta?.session_id;
    if (!sessionId) {
      // 没有 session_id 无法归组（如未接线的调用）→ 跳过，不写脏行。
      console.warn('[cost] callback 条目缺 session_id，跳过');
      continue;
    }
    const agentRole = meta?.agent_role ?? 'unknown';
    const inputTokens = p.prompt_tokens ?? 0;
    const outputTokens = p.completion_tokens ?? 0;
    const costUsd = p.response_cost ?? 0;
    const latencyMs = typeof p.response_time === 'number' ? Math.round(p.response_time * 1000) : null;

    recordLlmCall({ sessionId, agentRole, model: p.model ?? 'unknown', inputTokens, outputTokens, costUsd, latencyMs });
    // R4 · 同一条 cost 也实时推给正在跑的那条 SSE 流（找不到活跃流则静默丢，cost 已落库）。
    publishCost(sessionId, { type: 'cost_update', agent_role: agentRole, input_tokens: inputTokens, output_tokens: outputTokens, cost_usd: costUsd, latency_ms: latencyMs });
    written++;
  }

  return c.json({ ok: true, written });
});
