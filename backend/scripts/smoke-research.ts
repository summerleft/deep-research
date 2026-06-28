// R4 smoke：直接驱动 runResearch（绕过 HTTP），验证 agent + web_search 产出
// ≥1 text、≥3 source、末尾 done，且全程无 error。运行：
//   pnpm -C backend exec tsx scripts/smoke-research.ts "What is DeepSeek V4?"
import { runResearch } from '../src/agent/researchAgent.js';

async function main(): Promise<void> {
  const q = process.argv[2] ?? 'What is DeepSeek V4?';
  console.log(`[smoke-research] query="${q}"\n`);

  let textCount = 0;
  let textChars = 0;
  let sourceCount = 0;
  let sawDone = false;
  let errorMsg: string | null = null;
  const sources: string[] = [];

  for await (const ev of runResearch(q)) {
    switch (ev.type) {
      case 'text':
        textCount++;
        textChars += ev.delta.length;
        process.stdout.write(ev.delta);
        break;
      case 'source':
        sourceCount++;
        sources.push(`  [${sourceCount}] ${ev.title} — ${ev.url}`);
        break;
      case 'done':
        sawDone = true;
        break;
      case 'error':
        errorMsg = ev.message;
        break;
    }
  }

  console.log('\n\n=== sources ===');
  console.log(sources.join('\n') || '  (none)');
  console.log('\n=== summary ===');
  console.log(`text events: ${textCount} (${textChars} chars)`);
  console.log(`source events: ${sourceCount}`);
  console.log(`done: ${sawDone}  error: ${errorMsg ?? 'none'}`);

  const ok = textCount >= 1 && sourceCount >= 3 && sawDone && !errorMsg;
  console.log(`\nR4 e2e (≥1 text, ≥3 source, done, no error): ${ok ? 'PASS ✅' : 'FAIL ❌'}`);
  process.exit(ok ? 0 : 1);
}

void main();
