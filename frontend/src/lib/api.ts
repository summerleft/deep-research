// 所有 HTTP / SSE 调用集中走这里；组件内不直接 fetch（CLAUDE.md / TD §2 工程纪律）。
const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:3001";

// SSE 事件集，与 backend src/agent/events.ts 对齐（TD §6.1 Phase 1 + §6.2 Phase 2）
export interface PlanSubQuestion {
  id: string;
  question: string;
  rationale: string;
}

export interface WeakClaim {
  claim: string;
  why_weak: string;
}

export type ResearchEvent =
  // —— Phase 1 最小集 ——
  | { type: "text"; delta: string }
  | { type: "source"; id: string; url: string; title: string } // id = 后端 blackboard 的数字稳定 id（如 "3"）
  | { type: "done" }
  | { type: "error"; message: string; suggested_action: string }
  // —— Phase 2 多 agent 编排 ——
  | { type: "plan_generated"; sub_questions: PlanSubQuestion[] }
  | { type: "subagent_started"; sub_question_id: string }
  | { type: "subagent_progress"; sub_question_id: string; status: "searching" | "analyzing" }
  | {
      type: "subagent_done";
      sub_question_id: string;
      summary: string;
      source_count: number;
      status: "ok" | "failed";
    }
  | { type: "final_answer"; delta: string }
  // —— Phase 3 · R2 critic-actor（对齐后端 events.ts）——
  | { type: "critic_started"; iteration: number }
  | { type: "critic_feedback"; weak_claims: WeakClaim[]; confidence: number; iteration: number }
  | { type: "synthesizer_revising"; iteration: number }
  | { type: "critic_settled"; reason: "converged" | "max_rounds" | "degraded"; iteration: number; confidence?: number }
  // R4 · cost 实时回流（后端 costBus → SSE）
  | { type: "cost_update"; agent_role: string; input_tokens: number; output_tokens: number; cost_usd: number; latency_ms: number | null }
  // 完整性批注（partial/全失败）——独立于正文渲染
  | { type: "completeness_note"; level: "partial" | "failed"; text: string };

/** 普通 JSON 请求 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`API ${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

/**
 * 消费一个 POST 的 SSE 流。EventSource 只支持 GET，故用 fetch + ReadableStream 手动解析。
 * 逐帧（\n\n 分隔）取 data: 行，JSON.parse 成 ResearchEvent。
 */
export async function* apiStream(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): AsyncGenerator<ResearchEvent> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.body) throw new Error("响应没有 body（SSE 流为空）");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });

      let sep: number;
      while ((sep = buf.indexOf("\n\n")) !== -1) {
        const frame = buf.slice(0, sep);
        buf = buf.slice(sep + 2);
        const data = frame
          .split("\n")
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).replace(/^ /, ""))
          .join("\n");
        if (!data) continue;
        try {
          yield JSON.parse(data) as ResearchEvent;
        } catch {
          // 忽略非 JSON 行（注释 / keepalive）
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
