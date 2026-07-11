// 解析一段已捕获的 SSE 文件，断言 Phase 2 的 plan-decomposition + citation-link 不变量（TD §4.3）。
// 运行：pnpm -C backend exec tsx scripts/check-sse.ts <sse-file>
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('usage: check-sse.ts <sse-file>');
  process.exit(2);
}

const raw = readFileSync(file, 'utf8');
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

const types = events.map((e) => e.type);
const plan = events.find((e) => e.type === 'plan_generated');
const planCount = types.filter((t) => t === 'plan_generated').length;
const started = types.filter((t) => t === 'subagent_started').length;
const done = types.filter((t) => t === 'subagent_done').length;
const finalCount = types.filter((t) => t === 'final_answer').length;
const errorCount = types.filter((t) => t === 'error').length;

const planLen = plan ? plan.sub_questions.length : 0;
const orderPlanFirst = types.indexOf('plan_generated') !== -1 && types.indexOf('plan_generated') < types.indexOf('subagent_started');
const orderFinalAfter = types.lastIndexOf('subagent_done') < types.indexOf('final_answer');
const endsWithDone = types[types.length - 1] === 'done';

// citation-link：final answer 中 [N] 最大编号 ≤ source 事件条目数
const answer = events.filter((e) => e.type === 'final_answer').map((e) => e.delta).join('');
const nums = [...answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
const maxN = nums.length ? Math.max(...nums) : 0;
const sourceCount = types.filter((t) => t === 'source').length;

const checks: Array<[string, boolean]> = [
  [`plan_generated 恰好 1 (=${planCount})`, planCount === 1],
  [`sub_questions 长度 2-4 (=${planLen})`, planLen >= 2 && planLen <= 4],
  [`subagent_started==subagent_done==planLen (${started}/${done}/${planLen})`, started === done && done === planLen],
  [`plan_generated 先于首个 subagent_started`, orderPlanFirst],
  [`final_answer 段在所有 subagent_done 之后`, orderFinalAfter],
  [`final_answer 段存在 (=${finalCount})`, finalCount >= 1],
  [`无 error 事件 (=${errorCount})`, errorCount === 0],
  [`done 收尾`, endsWithDone],
  [`citation-link maxN(${maxN}) ≤ source 数(${sourceCount})`, maxN <= sourceCount],
];

let ok = true;
for (const [name, pass] of checks) {
  console.log(`${pass ? '✓' : '✗'} ${name}`);
  if (!pass) ok = false;
}
console.log(ok ? '\nSSE invariants OK ✓' : '\nSSE invariants FAILED ✗');
process.exit(ok ? 0 : 1);
