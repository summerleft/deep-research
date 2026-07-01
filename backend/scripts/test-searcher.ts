// R2 自检：单个 searcher 对一个子问题调研，应产出非空摘要 + ≥1 个 blackboard 来源。
// 运行：pnpm -C backend exec tsx scripts/test-searcher.ts
import { runSearcher } from '../src/agent/roles/searcher.js';
import { SourceRegistry, type RegisteredSource } from '../src/agent/sourceRegistry.js';

async function main(): Promise<void> {
  const registry = new SourceRegistry();
  const emitted: RegisteredSource[] = [];
  const subQuestion = 'React 19 的 Server Components 相比 React 18 有哪些机制变化？';

  const res = await runSearcher(subQuestion, registry, (s) => emitted.push(s), {
    onProgress: (st) => console.log(`  progress: ${st}`),
  });

  console.log(`status=${res.status}`);
  console.log(`summary(${res.summary.length} chars): ${res.summary.slice(0, 160)}…`);
  console.log(`sources touched=${res.sources.length} | registry size=${registry.size()} | emitted=${emitted.length}`);
  for (const s of res.sources.slice(0, 5)) console.log(`  [${s.id}] ${s.title}`);

  const ok = res.status === 'ok' && res.summary.length > 0 && res.sources.length >= 1;
  console.log(ok ? '\n结果：R2 searcher OK ✓' : '\n结果：R2 searcher FAILED ✗');
  if (!ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
