// R3 自检（citation-link）：给定固定的 blackboard（3 来源）+ 2 份摘要，synthesizer 产出的
// [N] 角标最大编号必须 ≤ 来源条目数，且至少出现 1 个引用。
// 运行：pnpm -C backend exec tsx scripts/test-synthesizer.ts
import { runSynthesizer } from '../src/agent/roles/synthesizer.js';
import { SourceRegistry } from '../src/agent/sourceRegistry.js';

async function main(): Promise<void> {
  const registry = new SourceRegistry();
  registry.add('https://react.dev/blog/2024/12/05/react-19', 'React 19 Release');
  registry.add('https://vuejs.org/guide/scaling-up/ssr', 'Vue SSR Guide');
  registry.add('https://example.com/rsc-deep-dive', 'RSC Deep Dive');

  const findings = [
    {
      question: 'React 19 的服务端组件机制',
      status: 'ok' as const,
      summary: 'React 19 正式稳定 Server Components，明确 server/client 边界 [1]。RSC 深入解析见 [3]。',
    },
    {
      question: 'Vue 3.5 的 SSR 机制',
      status: 'ok' as const,
      summary: 'Vue 3.5 的 SSR 通过 hydration 优化与 async 组件改进渲染性能 [2]。',
    },
  ];

  let text = '';
  for await (const delta of runSynthesizer({ userQuery: '对比 React 19 与 Vue 3.5 的服务端渲染', findings, registry })) {
    text += delta;
  }

  const nums = [...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
  const maxN = nums.length ? Math.max(...nums) : 0;
  const sourceCount = registry.size();
  console.log(`答案长度=${text.length} | 引用编号=${JSON.stringify([...new Set(nums)])} | maxN=${maxN} | 来源数=${sourceCount}`);
  console.log('--- 答案前 240 字 ---\n' + text.slice(0, 240) + '…');

  const ok = text.length > 0 && nums.length >= 1 && maxN <= sourceCount;
  console.log(ok ? '\n结果：R3 citation-link OK ✓' : '\n结果：R3 citation-link FAILED ✗');
  if (!ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
