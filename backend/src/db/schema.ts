// R3 · cost tracking 的持久化表。每次 LLM 调用一行，按 session_id 归组=一次 research。
// schema 用户主导定稿：无天然唯一列 → 用代理键 uuid 主键；session_id 建索引（常 WHERE/SUM group by）。
import { pgTable, uuid, text, integer, doublePrecision, timestamp, index } from 'drizzle-orm/pg-core';

export const llmCalls = pgTable(
  'llm_calls',
  {
    // 代理键：llm_calls 没有天然唯一列（session_id 一对多、agent_role 也重复），故人造 uuid 主键。
    id: uuid('id').defaultRandom().primaryKey(),
    // 分组列：把一次 research 的多次调用归到一起（planner/searcher×N/synth/critic×N 共享同一个）。
    sessionId: text('session_id').notNull(),
    // 哪类子 agent（planner/searcher/synthesizer/critic）——R4 的「各角色 cost 分布」靠它。
    agentRole: text('agent_role').notNull(),
    model: text('model').notNull(), // 别名，如 deepseek-v4
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    // cost 用 LiteLLM 算的真实值（PRD 硬约束：别自己算）。double 足够（单次 ~1e-5 量级）。
    costUsd: doublePrecision('cost_usd').notNull().default(0),
    latencyMs: integer('latency_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // 按 session 聚合/查询是热路径 → 建索引，避免全表扫。
    sessionIdx: index('llm_calls_session_idx').on(t.sessionId),
  }),
);

export type LlmCallRow = typeof llmCalls.$inferInsert;
