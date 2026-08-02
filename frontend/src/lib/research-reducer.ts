// SSE 事件流 → UI 状态的纯 reducer。把「事件当 action」dispatch 进来，React 每次都用最新 state 调用，
// 天然躲开 async for-await 循环里直接读 state 的 stale-closure 问题——R2 改稿"是否处于切换窗口"就靠 s.revising 判断。
import type { ResearchEvent } from "@/lib/api";
import type { Source, SubState, Critique, CriticSettled, CostState } from "@/lib/ui-types";

export interface ResearchState {
  answer: string;
  sources: Source[];
  subs: SubState[];
  critiques: Critique[];
  version: number; // 1=初稿；改稿版切换（收到修订版第一个 delta）时 +1
  reviewing: boolean; // Bug1：critic 审阅中（critic_started → critic_feedback 之间）
  revising: boolean; // Bug2：改稿静默窗口（synthesizer_revising → 修订版第一个 delta 之间）
  settled: CriticSettled | null; // critic 终态：一旦有值，面板打终局条且不再消失
  cost: CostState; // R4 · cost_update 累加而成
  note: { level: "partial" | "failed"; text: string } | null; // 完整性批注（独立于正文）
  error: string | null;
}

const emptyCost: CostState = {
  totalCostUsd: 0,
  totalInputTokens: 0,
  totalOutputTokens: 0,
  totalCalls: 0,
  byRole: {},
};

export const initialResearch: ResearchState = {
  answer: "",
  sources: [],
  subs: [],
  critiques: [],
  version: 1,
  reviewing: false,
  revising: false,
  settled: null,
  cost: emptyCost,
  note: null,
  error: null,
};

export type ResearchAction = ResearchEvent | { type: "reset" };

// 问题3 修：critic-actor 的瞬时 UI flag（过程中为真、过程一结束必须归位）。所有「终结态」事件统一 spread 它，
// 把「清理责任」从分散+隐式（每个出口手写、易漏、各出口还不一致）收敛到一处，加新出口时 spread 即可、不会漏。
// 只管易失 flag；settled/note/answer 是持久展示态，终结后仍需保留，不在此清理。
const endInteractive = (): Pick<ResearchState, "reviewing" | "revising"> => ({ reviewing: false, revising: false });

export function researchReducer(s: ResearchState, a: ResearchAction): ResearchState {
  switch (a.type) {
    case "reset":
      return initialResearch;
    case "plan_generated":
      return { ...s, subs: a.sub_questions.map((q) => ({ q, status: "pending", progress: null, sourceCount: 0 })) };
    case "subagent_started":
      return { ...s, subs: s.subs.map((x) => (x.q.id === a.sub_question_id ? { ...x, status: "running" } : x)) };
    case "subagent_progress":
      return { ...s, subs: s.subs.map((x) => (x.q.id === a.sub_question_id ? { ...x, progress: a.status } : x)) };
    case "subagent_done":
      return {
        ...s,
        subs: s.subs.map((x) =>
          x.q.id === a.sub_question_id
            ? { ...x, status: a.status === "ok" ? "done" : "failed", progress: null, sourceCount: a.source_count }
            : x,
        ),
      };
    case "source":
      return s.sources.some((x) => x.id === a.id)
        ? s
        : { ...s, sources: [...s.sources, { id: a.id, url: a.url, title: a.title }] };
    case "final_answer":
    case "text":
      // Bug2 方案B：处于改稿静默窗口时，这个「第一个 delta」= 切换点 → 清空旧稿 + 切版本 + 落 flag（replace）。
      // 否则照常 append。flag 只罩静默窗口：切换后立即 false，后续 delta 走 append。
      return s.revising
        ? { ...s, revising: false, version: s.version + 1, answer: a.delta }
        : { ...s, answer: s.answer + a.delta };
    case "critic_started":
      return { ...s, reviewing: true };
    case "critic_feedback":
      return {
        ...s,
        reviewing: false,
        critiques: [...s.critiques, { iteration: a.iteration, confidence: a.confidence, weak_claims: a.weak_claims }],
      };
    case "synthesizer_revising":
      return { ...s, revising: true };
    case "critic_settled":
      // critic-actor 循环的终结点：统一归位瞬时 flag（endInteractive），再记终局。
      // revising 必须清：降级路（改稿失败）v2 没吐 delta，line 69「切换即放下 flag」永不触发 → revising 会悬空 true
      // → 下一个 final_answer（如完整性批注，虽已改独立事件）会被误判为切换点触发破坏性 replace。这是纵深防御的一层。
      return { ...s, ...endInteractive(), settled: { reason: a.reason, confidence: a.confidence } };
    case "cost_update": {
      // 逐条累加：总计 + 该 role 分布（不可变更新，避免 stale-closure）。
      const prev = s.cost.byRole[a.agent_role] ?? { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, latencyMs: 0 };
      return {
        ...s,
        cost: {
          totalCostUsd: s.cost.totalCostUsd + a.cost_usd,
          totalInputTokens: s.cost.totalInputTokens + a.input_tokens,
          totalOutputTokens: s.cost.totalOutputTokens + a.output_tokens,
          totalCalls: s.cost.totalCalls + 1,
          byRole: {
            ...s.cost.byRole,
            [a.agent_role]: {
              calls: prev.calls + 1,
              inputTokens: prev.inputTokens + a.input_tokens,
              outputTokens: prev.outputTokens + a.output_tokens,
              costUsd: prev.costUsd + a.cost_usd,
              latencyMs: prev.latencyMs + (a.latency_ms ?? 0),
            },
          },
        },
      };
    }
    case "completeness_note":
      // 独立批注，不碰 answer/revising —— 天然免疫「被当草稿 delta 处理」。
      return { ...s, note: { level: a.level, text: a.text } };
    case "done":
      // 终结点兜底：critic 降级不发 critic_feedback、改稿失败不发 delta → 靠 done 归位瞬时 flag，防"卡在审阅/改稿中"。
      return { ...s, ...endInteractive() };
    case "error":
      return { ...s, ...endInteractive(), error: a.message };
    default:
      return s;
  }
}
