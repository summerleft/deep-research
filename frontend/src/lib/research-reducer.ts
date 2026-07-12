// SSE 事件流 → UI 状态的纯 reducer。把「事件当 action」dispatch 进来，React 每次都用最新 state 调用，
// 天然躲开 async for-await 循环里直接读 state 的 stale-closure 问题——R2 改稿"是否处于切换窗口"就靠 s.revising 判断。
import type { ResearchEvent } from "@/lib/api";
import type { Source, SubState, Critique, CriticSettled } from "@/lib/ui-types";

export interface ResearchState {
  answer: string;
  sources: Source[];
  subs: SubState[];
  critiques: Critique[];
  version: number; // 1=初稿；改稿版切换（收到修订版第一个 delta）时 +1
  reviewing: boolean; // Bug1：critic 审阅中（critic_started → critic_feedback 之间）
  revising: boolean; // Bug2：改稿静默窗口（synthesizer_revising → 修订版第一个 delta 之间）
  settled: CriticSettled | null; // critic 终态：一旦有值，面板打终局条且不再消失
  error: string | null;
}

export const initialResearch: ResearchState = {
  answer: "",
  sources: [],
  subs: [],
  critiques: [],
  version: 1,
  reviewing: false,
  revising: false,
  settled: null,
  error: null,
};

export type ResearchAction = ResearchEvent | { type: "reset" };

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
      // 终态落定：关掉 reviewing（降级路没有 critic_feedback 来关它），记下终局供面板打条。
      return { ...s, reviewing: false, settled: { reason: a.reason, confidence: a.confidence } };
    case "done":
      // 兜底：critic 降级不发 critic_feedback、改稿失败不发 delta → 靠 done 落下两个 flag，防"卡在审阅/改稿中"。
      return { ...s, reviewing: false, revising: false };
    case "error":
      return { ...s, reviewing: false, revising: false, error: a.message };
    default:
      return s;
  }
}
