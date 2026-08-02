// R2 · converge-cap 验收：mock critic 持续低 confidence → critic-actor 循环恰好 2 轮后停止，日志含 "max iterations reached"。
// 用 OrchestratorOpts.criticCall 注入确定性低分 critic（不真调 critic LLM）；planner/searcher/synth 仍真跑，验证真实循环控制流。
// 这就是 critic.ts / orchestrator.ts 里那个 call?/criticCall 注入缝的消费者——防无限互怼的证明入口。
// 运行：pnpm -C backend exec tsx scripts/force-low-confidence.ts
import { runResearch } from '../src/agent/orchestrator.js';

let criticCalls = 0;
// 永远返回合法 JSON + 低 confidence(0.1) → 每轮都判"未收敛"，直到撞 MAX_CRITIC_ROUNDS 上限。
const lowConfCall = async (): Promise<string> => {
  criticCalls++;
  return '```json\n{"weak_claims":[{"claim":"占位薄弱论断","why_weak":"mock 低分驱动 converge-cap"}],"confidence":0.1}\n```';
};

async function main(): Promise<void> {
  // 捕获 console.log 以断言循环撞上限时的 "max iterations reached" 日志。
  const logs: string[] = [];
  const origLog = console.log.bind(console);
  console.log = (...args: unknown[]): void => {
    logs.push(args.map(String).join(' '));
    origLog(...args);
  };

  let criticFeedback = 0;
  let revising = 0;
  let sawDone = false;
  let errorMsg: string | null = null;

  try {
    for await (const ev of runResearch(
      '对比 React 19 和 Vue 3.5 的服务端组件机制',
      undefined,
      { criticCall: lowConfCall },
    )) {
      if (ev.type === 'critic_feedback') criticFeedback++;
      else if (ev.type === 'synthesizer_revising') revising++;
      else if (ev.type === 'done') sawDone = true;
      else if (ev.type === 'error') errorMsg = ev.message;
    }
  } finally {
    console.log = origLog;
  }

  const hasMaxIterLog = logs.some((l) => /max iterations reached/i.test(l));
  console.log(
    `\n=== converge-cap ===\ncriticCall 次数=${criticCalls} | critic_feedback=${criticFeedback} | synthesizer_revising=${revising} | maxIterLog=${hasMaxIterLog} | done=${sawDone} | error=${errorMsg ?? 'none'}`,
  );

  // 持续低分下的期望轨迹（MAX_CRITIC_ROUNDS=2）：critic 恰好 2 轮、改 1 次、命中 max-iter 日志、正常收尾无 error。
  const ok =
    criticCalls === 2 &&
    criticFeedback === 2 &&
    revising === 1 &&
    hasMaxIterLog &&
    sawDone &&
    !errorMsg;
  console.log(
    ok
      ? 'R2 converge-cap OK ✓ (持续低分 → 恰好 2 轮停止 + max iterations reached，无限互怼被防住)'
      : 'R2 converge-cap FAILED ✗',
  );
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
