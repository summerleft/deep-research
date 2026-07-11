// R6 · partial-failure：强制 1 个 searcher 失败 → HTTP 200、仍有 final_answer、文本含降级声明。
// 走 Hono app.request（真实 HTTP 层，无需 socket）。RESEARCH_FORCE_FAIL_SUBAGENT=0 强制第 0 个 searcher 抛错。
// 运行：pnpm -C backend exec tsx scripts/mock-subagent-fail.ts
process.env.RESEARCH_FORCE_FAIL_SUBAGENT = '0';

const { app } = await import('../src/index.js');

async function main(): Promise<void> {
  const res = await app.request('/api/research', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: '对比 React 19 和 Vue 3.5 的服务端组件机制' }),
  });

  console.log(`HTTP status = ${res.status}`);
  const raw = await res.text(); // 消费整段 SSE 流

  const events: any[] = [];
  for (const frame of raw.split('\n\n')) {
    const line = frame.split('\n').find((l) => l.startsWith('data:'));
    if (!line) continue;
    try {
      events.push(JSON.parse(line.slice(5).trim()));
    } catch {
      /* ignore */
    }
  }

  const answer = events.filter((e) => e.type === 'final_answer').map((e) => e.delta).join('');
  const hasFinal = events.some((e) => e.type === 'final_answer');
  const degraded = /未完成|missing|partial|无法获取/i.test(answer);
  const failed = events.filter((e) => e.type === 'subagent_done' && e.status === 'failed');
  const endedError = events.some((e) => e.type === 'error');

  console.log(`final_answer 存在=${hasFinal} | 降级声明命中=${degraded} | 失败 sub-agent=${failed.length} | error 事件=${endedError}`);
  console.log('--- 降级片段 ---');
  const m = answer.match(/.{0,40}(未完成|无法获取|partial|missing).{0,40}/i);
  if (m) console.log('  …' + m[0] + '…');

  const ok = res.status === 200 && hasFinal && degraded && failed.length >= 1 && !endedError;
  console.log(ok ? '\nR6 partial-failure OK ✓ (HTTP 200 + final_answer + 降级声明)' : '\nR6 partial-failure FAILED ✗');
  if (!ok) process.exit(1);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
