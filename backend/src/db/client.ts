// R3 · Drizzle + postgres 客户端。cost 落库是「增强项非闸门」——DB 不可用不能拖垮研究，
// 故连接失败只 warn、insert 用 fire-and-forget（见 recordLlmCall）。
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { env } from '../env.js';
import { llmCalls, type LlmCallRow } from './schema.js';

// 单例连接池。max=5 够用（cost 写是低频旁路，不在关键路径）；onnotice 静音。
const sql = postgres(env.databaseUrl, { max: 5, onnotice: () => {} });
export const db = drizzle(sql, { schema: { llmCalls } });

/**
 * 写一行 llm_calls，fire-and-forget：不 await、失败只 warn + drop。
 * cost 是观测数据，偶尔掉一行无所谓；关键是「无论 DB 慢/挂都不阻塞、不抛」进研究关键路径。
 */
export function recordLlmCall(row: LlmCallRow): void {
  db.insert(llmCalls)
    .values(row)
    .catch((e) => {
      console.warn(`[cost] llm_calls 写入失败（已丢弃该行）: session=${row.sessionId} role=${row.agentRole} ${String(e)}`);
    });
}
