// 回归测试：R2/R6/R4 交叉污染的状态机 bug（改稿失败 + partial → v1 被完整性说明顶掉）。
// 纯 reducer 单测（无 LLM、确定性）——bug 病灶就在 reducer，直接喂事件序列断言最终 state。
// 跑：pnpm --dir ../backend exec tsx ../frontend/src/lib/research-reducer.test.ts
//   （借 backend 的 tsx；reducer 的 import 全是 import type，运行时零依赖，可独立跑。）
import { researchReducer, initialResearch, type ResearchState, type ResearchAction } from "./research-reducer";

function run(events: ResearchAction[]): ResearchState {
  return events.reduce(researchReducer, initialResearch);
}

let failures = 0;
function assert(name: string, cond: boolean, detail = ""): void {
  if (cond) console.log(`  ✓ ${name}`);
  else { failures++; console.log(`  ✗ ${name} ${detail}`); }
}

// ── 用例 1：改稿失败 + partial —— 就是用户遇到的那条路径 ──────────────────
// plan(3) → 1 searcher failed → v1 流完 → critic round1 低分 → 改稿(v2 失败无 delta)
// → critic_settled degraded → completeness_note(partial) → done
console.log("用例1 · 改稿失败 + partial（回归 bug）");
{
  const s = run([
    { type: "plan_generated", sub_questions: [
      { id: "a", question: "Qa", rationale: "" },
      { id: "b", question: "Qb", rationale: "" },
      { id: "c", question: "Qc", rationale: "" },
    ] },
    { type: "subagent_done", sub_question_id: "a", summary: "", source_count: 5, status: "ok" },
    { type: "subagent_done", sub_question_id: "b", summary: "", source_count: 0, status: "failed" },
    { type: "subagent_done", sub_question_id: "c", summary: "", source_count: 3, status: "ok" },
    // v1 流式（分两段 delta）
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
  assert("v1 正文保住（未被完整性说明顶掉）", s.answer === v1, `→ answer=${JSON.stringify(s.answer)}`);
  assert("completeness_note 独立存在", s.note?.level === "partial" && s.note.text.includes("1/3"));
  assert("note 未混入正文", !s.answer.includes("完整性") && !s.answer.includes("partial"));
  assert("revising 已归位 false", s.revising === false);
  assert("reviewing 已归位 false", s.reviewing === false);
  assert("settled 保留（终局条仍显示）", s.settled?.reason === "degraded");
  assert("无 error", s.error === null);
  assert("version 未被误切（仍 1，因改稿失败没真出 v2）", s.version === 1);
}

// ── 用例 2：正常收敛（不改稿）—— 确保没回归 ──────────────────────────
console.log("用例2 · 正常收敛（confidence 达标，不改稿）");
{
  const s = run([
    { type: "final_answer", delta: "完整的综合稿。" },
    { type: "critic_started", iteration: 1 },
    { type: "critic_feedback", iteration: 1, confidence: 0.9, weak_claims: [] },
    { type: "critic_settled", reason: "converged", iteration: 1, confidence: 0.9 },
    { type: "done" },
  ]);
  assert("正文完整", s.answer === "完整的综合稿。");
  assert("无完整性批注", s.note === null);
  assert("settled=converged", s.settled?.reason === "converged");
  assert("flag 归位", s.reviewing === false && s.revising === false);
}

// ── 用例 3：改稿成功（v2 真出 delta）—— 确保方案B切换仍正常 ────────────
console.log("用例3 · 改稿成功（v2 出 delta → 切换到第2版）");
{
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
  assert("切换到 v2（v1 被替换）", s.answer === "第二版首段。第二版次段。");
  assert("version 升到 2", s.version === 2);
  assert("revising 归位", s.revising === false);
}

console.log(`\n${failures === 0 ? "✅ 全部通过" : `❌ ${failures} 条断言失败`}`);
process.exit(failures === 0 ? 0 : 1);
