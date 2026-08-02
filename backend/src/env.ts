// 加载仓库根 .env（docker compose 与 backend 共用同一份），并集中导出类型化 env。
// Node 22.6+ 提供 process.loadEnvFile；不引 dotenv 依赖。
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const rootEnvPath = resolve(process.cwd(), '../.env');
if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}

export const env = {
  backendPort: Number(process.env.BACKEND_PORT ?? 3001),
  // R3 · LiteLLM 路由
  anthropicBaseUrl: process.env.ANTHROPIC_BASE_URL ?? 'http://localhost:4000',
  litellmMasterKey: process.env.LITELLM_MASTER_KEY ?? 'sk-litellm-dev-local',
  llmModel: process.env.LLM_MODEL ?? 'deepseek-v4',
  // R3 · cost tracking：backend 跑在宿主机 → 连 postgres 走宿主机映射端口 POSTGRES_PORT（默认 5432；
  // 本机原生 pg 占用时 .env 会设 5433）。与 litellm 容器内那条 DATABASE_URL(走容器 5432) 是两个视角。
  databaseUrl:
    process.env.BACKEND_DATABASE_URL ??
    `postgresql://${process.env.POSTGRES_USER ?? 'deepresearch'}:${process.env.POSTGRES_PASSWORD ?? 'deepresearch'}@localhost:${process.env.POSTGRES_PORT ?? 5432}/${process.env.POSTGRES_DB ?? 'deepresearch'}`,
  // R4 · Tavily web_search
  tavilyApiKey: process.env.TAVILY_API_KEY ?? '',
  // Phase 2 stretch：searcher 并行 dispatch 的并发上限（护 Tavily 免费额度 / 上游 QPS）。默认 3，最小 1。
  searcherConcurrency: Math.max(1, Number(process.env.SEARCHER_CONCURRENCY ?? 3) || 3),
  // 上游真实 Anthropic key（demo/跨 provider 用）。⚠️ 必须在此捕获：bootstrap.ts 随后会把
  // process.env.ANTHROPIC_API_KEY 覆写成 LiteLLM master key，之后再读就永远"非空"了（R7 检测靠这个判断 claude 可用性）。
  upstreamAnthropicKey: (process.env.ANTHROPIC_API_KEY ?? '').trim(),
};
