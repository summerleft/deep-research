// 前端 UI 层的派生类型：把 api.ts 的「线上事件」折叠成组件要渲染的形状。
import type { PlanSubQuestion, WeakClaim } from "@/lib/api";

export interface Source {
  id: string;
  url: string;
  title: string;
}

export type SubStatus = "pending" | "running" | "done" | "failed";

export interface SubState {
  q: PlanSubQuestion;
  status: SubStatus;
  progress: "searching" | "analyzing" | null;
  sourceCount: number;
}

export interface Critique {
  iteration: number;
  confidence: number;
  weak_claims: WeakClaim[];
}

// critic-actor 循环终态：面板据此打出终局条（converged/max_rounds/degraded），进过审阅就不再消失。
export interface CriticSettled {
  reason: "converged" | "max_rounds" | "degraded";
  confidence?: number;
}

// R4 · cost 聚合：逐条 cost_update 累加成总计 + 各 role 分布（前端实时展示）。
export interface RoleCost {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number; // 该 role 累计耗时
}
export interface CostState {
  totalCostUsd: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCalls: number;
  byRole: Record<string, RoleCost>; // agent_role → 聚合
}

