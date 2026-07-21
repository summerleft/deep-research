// R4 · cost 事件回流总线：把「带外的 webhook 事件」路由回「正在跑的那条 SSE 流」。
//
// 难点：webhook（costCallback.ts）是独立 HTTP 端点，和 runResearch 的 EventQueue 是两个不相干的执行上下文。
// LiteLLM callback 只带 session_id，我们据此找到对应的活跃流把 cost_update push 进去。
// = 一个按 session_id 索引的迷你 pub/sub：orchestrator 注册流，webhook 发布 cost。
import type { EventQueue, ResearchEvent } from './events.js';

// 活跃研究流：sessionId → 该研究的事件队列。一次研究的生命周期内在册，结束即注销。
const activeStreams = new Map<string, EventQueue<ResearchEvent>>();

export function registerStream(sessionId: string, queue: EventQueue<ResearchEvent>): void {
  activeStreams.set(sessionId, queue);
}

export function unregisterStream(sessionId: string): void {
  activeStreams.delete(sessionId);
}

/**
 * webhook 收到一条 cost 时调用：找到对应 session 的活跃流，push cost_update。
 * 找不到（研究已结束 / session 不匹配）→ 静默丢弃（cost 已落库，实时展示是增强项非闸门）。
 */
export function publishCost(sessionId: string, ev: Extract<ResearchEvent, { type: 'cost_update' }>): void {
  activeStreams.get(sessionId)?.push(ev);
}
