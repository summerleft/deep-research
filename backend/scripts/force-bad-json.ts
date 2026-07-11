// R6 · retry-on-bad-json：模型第一次吐非法 JSON、第二次合法 → 日志含 "retry"，最终 success:true。
// 用 runPlanner 的 call 注入确定性驱动重试逻辑（无需真实 LLM）。
// 运行：pnpm -C backend exec tsx scripts/force-bad-json.ts
import { runPlanner } from '../src/agent/roles/planner.js';

async function main(): Promise<void> {
  const logs: string[] = [];
  let n = 0;

  const call = async (_attempt: number, feedback: string | null): Promise<string> => {
    n++;
    if (n === 1) {
      // 第一次：明显非法（无 JSON 对象）→ 触发失败 + retry
      return '抱歉，我先说明一下我的思路，然后……（这里没有任何合法 JSON）';
    }
    // 第二次：合法 JSON（顺带验证 feedback 已被回注）
    if (!feedback) throw new Error('expected feedback on retry attempt, got null');
    return '```json\n{"sub_questions":[{"id":"a","question":"子问题一","rationale":"理由一"},{"id":"b","question":"子问题二","rationale":"理由二"}]}\n```';
  };

  const res = await runPlanner('测试问题', {
    call,
    log: (m) => {
      logs.push(m);
      console.log('LOG:', m);
    },
  });

  const hasRetryLog = logs.some((l) => /retry/i.test(l));
  console.log(`\nsuccess=${res.success} attempts=${res.attempts} hasRetryLog=${hasRetryLog}`);

  const ok = res.success === true && res.attempts === 2 && hasRetryLog;
  console.log(ok ? 'R6 retry-on-bad-json OK ✓ (success: true)' : 'R6 retry-on-bad-json FAILED ✗');
  if (!ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
