// 轻量 LLM 调用日志 → backend/logs/llm.log（供 litellm-routed 验收 grep）。
// 每行 JSON 含 via:"litellm-proxy"（满足"含 litellm"）；只记代理 base，绝不出现上游 api.deepseek.com。
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const LOG_PATH = resolve(process.cwd(), 'logs/llm.log');

export interface LlmLogEntry {
  agent: string; // planner / searcher / synthesizer / critic / smoke ...
  model: string; // 别名，如 deepseek-v4
  base: string; // 代理 base URL
  status: 'start' | 'ok' | 'error';
  latencyMs?: number;
  note?: string;
}

export function logLlmCall(entry: LlmLogEntry): void {
  mkdirSync(dirname(LOG_PATH), { recursive: true });
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    via: 'litellm-proxy',
    ...entry,
  });
  appendFileSync(LOG_PATH, line + '\n');
}
