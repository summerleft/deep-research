import { describe, it, expect } from "vitest";
import { researchReducer, initialResearch, type ResearchState, type ResearchAction } from "./research-reducer";

// 回归测试：R2×R6×R4 交叉污染的状态机 bug（改稿失败 + partial → v1 被完整性说明顶掉）。
// 纯 reducer 单测（无 LLM、确定性）——bug 病灶就在 reducer，直接喂事件序列断言最终 state。
function run(events: ResearchAction[]): ResearchState {
  return events.reduce(researchReducer, initialResearch);
}

describe("researchReducer · 草稿丢失 bug 回归", () => {
  it("用例1 · 改稿失败 + partial：v1 正文保住、批注独立、flag 归位", () => {
    // plan(3) → 1 searcher failed → v1 流完 → critic round1 低分 → 改稿(v2 失败无 delta)
    // → critic_settled degraded → completeness_note(partial) → done
    const s = run([
      { type: "plan_generated", sub_questions: [
        { id: "a", question: "Qa", rationale: "" },
        { id: "b", question: "Qb", rationale: "" },
        { id: "c", question: "Qc", rationale: "" },
      ] },
      { type: "subagent_done", sub_question_id: "a", summary: "", source_count: 5, status: "ok" },
      { type: "subagent_done", sub_question_id: "b", summary: "", source_count: 0, status: "failed" },
      { type: "subagent_done", sub_question_id: "c", summary: "", source_count: 3, status: "ok" },
      { type: "final_answer", delta: "这是第一版综合稿的前半。" },
      { type: "final_answer", delta: "这是第一版综合稿的后半。" },
      { type: "critic_started", iteration: 1 },
      { type: "critic_feedback", iteration: 1, confidence: 0.3, weak_claims: [{ claim: "x", why_weak: "y" }] },
      { type: "synthesizer_revising", iteration: 1 }, // revising = true
      // ← v2 改稿失败：一个 final_answer delta 都没有
      { type: "critic_settled", reason: "degraded", iteration: 1 },
      { type: "completeness_note", level: "partial", text: "本次有 1/3 个子问题调研未完成，以上为 partial 结果。" },
      { type: "done" },
    ]);

    const v1 = "这是第一版综合稿的前半。这是第一版综合稿的后半。";
    expect(s.answer).toBe(v1); // 未被完整性说明顶掉
    expect(s.note).toMatchObject({ level: "partial" });
    expect(s.note?.text).toContain("1/3");
    expect(s.answer).not.toContain("完整性"); // note 未混入正文
    expect(s.revising).toBe(false); // 已归位
    expect(s.reviewing).toBe(false);
    expect(s.settled?.reason).toBe("degraded"); // 终局条仍显示
    expect(s.error).toBeNull();
    expect(s.version).toBe(1); // 改稿失败没真出 v2，未误切版本
  });

  it("用例2 · 正常收敛（不改稿）：无回归", () => {
    const s = run([
      { type: "final_answer", delta: "完整的综合稿。" },
      { type: "critic_started", iteration: 1 },
      { type: "critic_feedback", iteration: 1, confidence: 0.9, weak_claims: [] },
      { type: "critic_settled", reason: "converged", iteration: 1, confidence: 0.9 },
      { type: "done" },
    ]);
    expect(s.answer).toBe("完整的综合稿。");
    expect(s.note).toBeNull();
    expect(s.settled?.reason).toBe("converged");
    expect(s.reviewing).toBe(false);
    expect(s.revising).toBe(false);
  });

  it("用例3 · 改稿成功（v2 出 delta）：方案B切换仍正常", () => {
    const s = run([
      { type: "final_answer", delta: "第一版。" },
      { type: "critic_started", iteration: 1 },
      { type: "critic_feedback", iteration: 1, confidence: 0.4, weak_claims: [{ claim: "x", why_weak: "y" }] },
      { type: "synthesizer_revising", iteration: 1 },
      { type: "final_answer", delta: "第二版首段。" }, // v2 第一个 delta → 切换点
      { type: "final_answer", delta: "第二版次段。" },
      { type: "critic_settled", reason: "max_rounds", iteration: 2, confidence: 0.6 },
      { type: "done" },
    ]);
    expect(s.answer).toBe("第二版首段。第二版次段。"); // v1 被替换
    expect(s.version).toBe(2);
    expect(s.revising).toBe(false);
  });
});
