// R3 · 计费 metadata 注入 helper（收口点）。
//
// 机制（已抓包验证）：给 SDK query() 传 options.env，其中设 ANTHROPIC_CUSTOM_HEADERS →
// claude 二进制如实把该头透传给上游 LiteLLM。用 `x-litellm-spend-logs-metadata` 头把
// {session_id, agent_role} 带过去 → LiteLLM 落 spend 时带上 → cost 能按 session 对回某次 research。
//
// 为什么要 helper 收口：planner/synth/critic 走 complete()/streamComplete()，searcher 走裸 query()——
// 两条调用路径都要注入同一份 metadata。收口到这里，三处都调它，避免漏掉 searcher（成本大头）。

export interface BillingMeta {
  sessionId: string;
  agentRole: string; // planner / searcher / synthesizer / critic
}

/**
 * 构造带计费头的 env，供 query() 的 options.env 使用。
 * 传入 undefined（未接线/测试）时返回原样 process.env，不注入——保证零侵入、可渐进接入。
 */
export function billingEnv(meta?: BillingMeta): Record<string, string | undefined> {
  if (!meta) return process.env;
  const header = `x-litellm-spend-logs-metadata: ${JSON.stringify({
    session_id: meta.sessionId,
    agent_role: meta.agentRole,
  })}`;
  return { ...process.env, ANTHROPIC_CUSTOM_HEADERS: header };
}
