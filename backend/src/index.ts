import { env } from './env.js';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { runResearch } from './agent/orchestrator.js';
import { costCallback } from './routes/costCallback.js';

const app = new Hono();

// 前端（Next dev :3000）跨域调用 /api/*
app.use('/api/*', cors());

// R2 · 健康检查
app.get('/healthz', (c) => c.json({ ok: true }));

// R3 · LiteLLM cost callback 落 llm_calls（内网端点）
app.route('/', costCallback);

// R5 · POST /api/research —— Zod 校验 body，返回 SSE 流（Phase 2 事件集 TD §6.2：多 agent 编排）
const ResearchBody = z.object({
  query: z.string().min(1, 'query 不能为空'),
});

app.post('/api/research', async (c) => {
  let raw: unknown = {};
  try {
    raw = await c.req.json();
  } catch {
    // 非法/空 JSON：留空对象，交给下面 Zod 产出结构化 error
  }
  const parsed = ResearchBody.safeParse(raw);

  return streamSSE(c, async (stream) => {
    if (!parsed.success) {
      await stream.writeSSE({
        data: JSON.stringify({
          type: 'error',
          message: parsed.error.issues[0]?.message ?? 'invalid request body',
          suggested_action: '请在 body 提供非空 query 字段，例如 {"query":"DeepSeek V4 是什么"}',
        }),
      });
      return;
    }

    // 客户端断开 → 透传 abort 到 agent（interrupt）
    const ac = new AbortController();
    c.req.raw.signal.addEventListener('abort', () => ac.abort());

    try {
      for await (const ev of runResearch(parsed.data.query, ac.signal)) {
        await stream.writeSSE({ data: JSON.stringify(ev) });
      }
    } catch (e) {
      await stream.writeSSE({
        data: JSON.stringify({
          type: 'error',
          message: String(e),
          suggested_action: '稍后重试；确认 LiteLLM 容器健康、DeepSeek key 有效、网络可用。',
        }),
      });
    }
  });
});

// 仅当本文件是进程入口时才监听端口；被测试脚本 import { app } 时不起 socket（供 app.request 内测）。
import { pathToFileURL } from 'node:url';
const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  serve({ fetch: app.fetch, port: env.backendPort }, (info) => {
    console.log(`[backend] listening on http://localhost:${info.port}`);
  });
}

export { app };
