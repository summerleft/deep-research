import { env } from './env.js';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';

const app = new Hono();

// R2 · 健康检查
app.get('/healthz', (c) => c.json({ ok: true }));

// R5 · POST /api/research（SSE）在 R5 挂载

serve({ fetch: app.fetch, port: env.backendPort }, (info) => {
  console.log(`[backend] listening on http://localhost:${info.port}`);
});

export { app };
