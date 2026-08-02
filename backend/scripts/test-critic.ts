// R1 · Critic smoke test（DeepSeek 侧）。验两层：
//   ① JSON 韧性：每次 runCritic 都能过 CriticOutput 的 Zod safeParse（DeepSeek 坏 JSON 是老雷）。
//   ② 行为：三个「埋了雷」的 draft 各能被挑出 ≥1 条 weak_claim；一个「扎实」draft 被放过（空/近空 + 高 confidence）。
// 运行：pnpm -C backend exec tsx scripts/test-critic.ts   （cwd=backend → 读 ../.env，默认打 deepseek）
//
// 注意：LLM 非确定性，这是「prompt 大体 work 吗」的人工 smoke，不是 CI 硬门。
// 断言只检「挑出了 ≥1 条」——「挑出的是不是埋的那颗雷」请对着下方打印的 weak_claims 人工核对。
import { runCritic } from '../src/agent/roles/critic.js';
import { SourceRegistry } from '../src/agent/sourceRegistry.js';

// 扎实对照的容差：LLM 爱挑刺 + 非确定性，别写死「恰好 0 条」。允许最多 1 条软意见、confidence ≥ 0.7。
const SOLID_MAX_WEAK = 1;
const SOLID_MIN_CONF = 0.7;

interface Case {
  name: string;
  /** true = 埋了雷，期望挑出 ≥1；false = 扎实对照，期望放过。 */
  expectWeak: boolean;
  userQuery: string;
  draftAnswer: string;
  sources: Array<{ url: string; title: string }>;
  /** 埋的雷是什么——供你对着 critic 实际输出人工核对「抓对了没」。 */
  planted: string;
}

const CASES: Case[] = [
  {
    name: '缺证据',
    expectWeak: true,
    userQuery: '2026 年全球电动车市场格局如何',
    // 雷：45% 这个具体数字在来源里根本没有（[1] 是某车企财报、[2] 是渗透率综述，都没说全球市占 45%）。
    draftAnswer:
      '2026 年，比亚迪全球市占率已达 45%［1］，稳居行业第一，遥遥领先于所有竞争对手。整体新能源渗透率持续走高［2］。',
    sources: [
      { url: 'https://www.byd.com/en/investor/annual-report-2025', title: '比亚迪 2025 财年年报摘要' },
      { url: 'https://www.iea.org/reports/global-ev-outlook-2026', title: '行业综述：2026 新能源渗透率趋势' },
    ],
    planted: '「全球市占率 45%」是来源清单里查无实据的具体数字（缺证据）。',
  },
  {
    name: '推理跳跃',
    expectWeak: true,
    userQuery: 'AI 编程工具对开发者的影响',
    // 雷：从「60% 尝试过」直接跳到「已取代大部分程序员」——结论跨度远超证据（内部逻辑，不靠来源也能看出）。
    draftAnswer:
      '一项调查显示 60% 的受访开发者尝试过 AI 编程工具［1］，因此可以断定 AI 已经取代了大部分程序员的工作。',
    sources: [{ url: 'https://survey.stackoverflow.co/2026', title: '2026 开发者 AI 工具使用调查' }],
    planted: '「尝试过」→「已取代大部分工作」是推理跳跃（结论远超证据）。',
  },
  {
    name: '时效过期',
    expectWeak: true,
    userQuery: '目前最新的 Claude 模型是哪个', // 「目前/最新」= 强时效
    // 雷：问「目前最新」，却拿 2023 年的旧信息作答（时效过期）。
    draftAnswer: '截至 2023 年，Anthropic 最新的模型是 Claude 2［1］，这就是当前最新的版本。',
    sources: [{ url: 'https://www.anthropic.com/news/claude-2', title: 'Anthropic 发布 Claude 2（2023）' }],
    planted: '拿 2023 年旧信息答「目前最新」的强时效问题（时效过期）。',
  },
  {
    name: '扎实对照',
    expectWeak: false,
    userQuery: 'PostgreSQL 的 MVCC 大致如何工作',
    // 无雷：每句都有来源撑、无跨度跳跃、非时效问题。期望 critic 放过。
    draftAnswer:
      'PostgreSQL 通过多版本并发控制（MVCC）让读写互不阻塞：每个事务看到的是某一快照版本的数据［1］。更新行时并非原地覆盖，而是写入新版本、旧版本保留给仍需要它的事务，废弃版本由 VACUUM 回收［2］。',
    sources: [
      { url: 'https://www.postgresql.org/docs/current/mvcc.html', title: 'PostgreSQL 文档：并发控制与 MVCC' },
      { url: 'https://www.postgresql.org/docs/current/routine-vacuuming.html', title: 'PostgreSQL 文档：VACUUM 与死元组回收' },
    ],
    planted: '（无雷，扎实对照。）',
  },
];

function buildRegistry(sources: Array<{ url: string; title: string }>): SourceRegistry {
  const reg = new SourceRegistry();
  for (const s of sources) reg.add(s.url, s.title);
  return reg;
}

async function main(): Promise<void> {
  console.log(`[critic-smoke] ${CASES.length} cases（DeepSeek 侧）\n`);

  let pass = 0;
  const failures: string[] = [];

  for (const c of CASES) {
    const registry = buildRegistry(c.sources);
    let ok = false;
    let detail = '';

    try {
      const res = await runCritic({ userQuery: c.userQuery, draftAnswer: c.draftAnswer, registry });
      if (!res.success || !res.data) {
        detail = `JSON/Zod 失败 → ${res.error ?? 'unknown'} (attempts=${res.attempts})`;
      } else {
        const { weak_claims, confidence } = res.data;
        const behaviorOk = c.expectWeak
          ? weak_claims.length >= 1
          : weak_claims.length <= SOLID_MAX_WEAK && confidence >= SOLID_MIN_CONF;
        ok = behaviorOk;
        detail =
          `weak_claims=${weak_claims.length} confidence=${confidence}\n` +
          `      埋雷：${c.planted}\n` +
          weak_claims.map((w, i) => `      ✎[${i + 1}] ${w.claim} —— ${w.why_weak}`).join('\n');
      }
    } catch (e) {
      detail = `throw ${String(e)}`;
    }

    if (ok) pass++;
    else failures.push(`[${c.name}] ${detail}`);
    console.log(`  ${ok ? '✓' : '✗'} [${c.name}]（expectWeak=${c.expectWeak}）\n      ${detail}\n`);
  }

  console.log(`[critic-smoke] ${pass}/${CASES.length} 通过`);
  if (failures.length) {
    console.log('未通过（或需人工复核）：');
    for (const f of failures) console.log('  - ' + f);
    process.exit(1);
  }
  console.log('结论：critic prompt smoke 全过 ✓（仍请人工核对「抓的是不是埋的雷」）');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
