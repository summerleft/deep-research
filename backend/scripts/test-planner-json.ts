// R7 · 跨 provider planner JSON 稳定性（TD §8）。
// 默认 5 query × 2 provider = 10 次调用，全部通过 PlannerOutput Zod safeParse 即达标。
// 运行：pnpm -C backend exec tsx scripts/test-planner-json.ts   （cwd=backend → 读 ../.env）
// 可调：PLANNER_TEST_N=2 PLANNER_TEST_PROVIDERS=deepseek-v4 …（R1 快速自检用）
//
// 诚实原则：ANTHROPIC_API_KEY 为空时自动跳过 claude 一侧，并把「未达 10/10」如实报告为非通过，
// 绝不伪造 Claude 侧结果（对齐 CLAUDE.md：不静默锁死 provider、不造数据）。
import { runPlanner } from '../src/agent/roles/planner.js';
import { env } from '../src/env.js';

const QUERIES = [
  '对比 React 19 和 Vue 3.5 的服务端组件机制',
  '2026 年检索增强生成（RAG）的主流优化方法有哪些',
  'DeepSeek V4 与 Claude Opus 4.8 在 agentic tool use 上的差异',
  '过去一个月 AI Agent 评测领域出现了哪些关键进展',
  'Rust 与 Go 在构建高并发后端服务时的取舍',
];

function providers(): string[] {
  const fromEnv = process.env.PLANNER_TEST_PROVIDERS;
  if (fromEnv) return fromEnv.split(',').map((s) => s.trim()).filter(Boolean);
  const list = ['deepseek-v4'];
  // 用 env.upstreamAnthropicKey（bootstrap 覆写前捕获的真实上游 key），不是被覆写的 process.env（永远非空）。
  if (env.upstreamAnthropicKey) list.push('claude');
  return list;
}

async function main(): Promise<void> {
  const n = Math.max(1, Math.min(QUERIES.length, Number(process.env.PLANNER_TEST_N ?? 5)));
  const provs = providers();
  const claudeSkipped = !provs.includes('claude');

  console.log(`[cross-provider] providers=${provs.join(',')} queries=${n}`);
  if (claudeSkipped) {
    console.log('[cross-provider] ⚠ ANTHROPIC_API_KEY 未设置 → 跳过 claude 一侧（无法达成 10/10；需填 key 后重跑）');
  }

  let total = 0;
  let pass = 0;
  const failures: string[] = [];

  for (const model of provs) {
    for (let i = 0; i < n; i++) {
      const q = QUERIES[i];
      total++;
      try {
        const res = await runPlanner(q, { model });
        if (res.success && res.data) {
          pass++;
          console.log(`  ✓ [${model}] "${q.slice(0, 16)}…" → ${res.data.sub_questions.length} 子问题 (attempts=${res.attempts})`);
        } else {
          failures.push(`[${model}] "${q}" → ${res.error ?? 'unknown'}`);
          console.log(`  ✗ [${model}] "${q.slice(0, 16)}…" → ${res.error ?? 'unknown'}`);
        }
      } catch (e) {
        failures.push(`[${model}] "${q}" → throw ${String(e)}`);
        console.log(`  ✗ [${model}] "${q.slice(0, 16)}…" → throw ${String(e)}`);
      }
    }
  }

  console.log(`\n[cross-provider] Zod safeParse ${pass}/${total} 通过`);
  if (failures.length) {
    console.log('失败明细：');
    for (const f of failures) console.log('  - ' + f);
  }

  // 达标定义：两个 provider 都跑到（10/10）且全部通过。缺 claude key → 不达标（退出码 1，如实反映）。
  const wantProviders = 2;
  const ok = pass === total && provs.length >= wantProviders && !claudeSkipped;
  if (!ok) {
    if (claudeSkipped) console.log('结论：未达 10/10（claude 侧被跳过）。DeepSeek 侧结果见上。');
    process.exit(1);
  }
  console.log('结论：跨 provider 全部通过 ✓');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
