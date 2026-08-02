// R2 e2e smoke（真 critic）：直接驱动 orchestrator 的 runResearch，跑完整 planner→searchers→synth→critic-actor 链，
// 确认循环真的活：≥1 个 critic_feedback 发出、正常 done、全程无 error。改稿是否触发取决于真 critic 打分（好稿会 round1 收敛）。
// 运行：pnpm -C backend exec tsx scripts/check-critic-loop.ts "对比 React 19 和 Vue 3.5 的服务端组件机制"
import { runResearch } from '../src/agent/orchestrator.js';

async function main(): Promise<void> {
  const q = process.argv[2] ?? '对比 React 19 和 Vue 3.5 的服务端组件机制';
  console.log(`[check-critic-loop] query="${q}"\n`);

  let criticFeedback = 0;
  let revising = 0;
  let answerChars = 0;
  let sawDone = false;
  let errorMsg: string | null = null;

  for await (const ev of runResearch(q)) {
    switch (ev.type) {
      case 'critic_feedback':
        criticFeedback++;
        console.log(
          `  ↳ critic_feedback #${ev.iteration}: confidence=${ev.confidence} weak=${ev.weak_claims.length}`,
        );
        break;
      case 'synthesizer_revising':
        revising++;
        console.log(`  ↻ synthesizer_revising #${ev.iteration}（清空重流 v${ev.iteration + 1}）`);
        break;
      case 'final_answer':
        answerChars += ev.delta.length;
        break;
      case 'done':
        sawDone = true;
        break;
      case 'error':
        errorMsg = ev.message;
        break;
    }
  }

  console.log(
    `\n=== summary ===\ncritic_feedback=${criticFeedback} | synthesizer_revising=${revising} | final_answer chars=${answerChars} | done=${sawDone} | error=${errorMsg ?? 'none'}`,
  );
  // 循环活着的最低证据：至少批过一次 + 有正文 + 正常收尾无 error
  const ok = criticFeedback >= 1 && answerChars > 0 && sawDone && !errorMsg;
  console.log(ok ? 'R2 loop e2e PASS ✅（critic 已介入，流程完整）' : 'R2 loop e2e FAIL ❌');
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
