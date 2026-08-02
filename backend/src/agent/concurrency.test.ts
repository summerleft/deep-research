import { describe, it, expect } from 'vitest';
import { mapWithConcurrency } from './concurrency.js';

// 并行 dispatch 的正确性：结果按【输入下标】回填（非完成顺序），且同时在跑的 worker ≤ limit。
// 前者保证 synthesizer 拿到子问题原顺序；后者护住 Tavily 免费额度 / 上游 QPS。
describe('mapWithConcurrency · 保序', () => {
  it('结果按输入下标回填，即使完成顺序被打乱', async () => {
    // 让下标越大完成越快 → 完成顺序与输入顺序相反，考验保序。
    const out = await mapWithConcurrency([0, 1, 2, 3], 4, async (n) => {
      await new Promise((r) => setTimeout(r, (4 - n) * 5));
      return n * 10;
    });
    expect(out).toEqual([0, 10, 20, 30]); // 按输入顺序，不是完成顺序
  });

  it('空输入返回空数组', async () => {
    expect(await mapWithConcurrency([], 3, async () => 1)).toEqual([]);
  });

  it('worker 拿到正确的 (item, index)', async () => {
    const out = await mapWithConcurrency(['a', 'b', 'c'], 2, async (item, i) => `${i}:${item}`);
    expect(out).toEqual(['0:a', '1:b', '2:c']);
  });
});

describe('mapWithConcurrency · 并发上限', () => {
  it('同时在跑的 worker 数不超过 limit', async () => {
    let running = 0;
    let peak = 0;
    await mapWithConcurrency(Array.from({ length: 10 }, (_, i) => i), 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return n;
    });
    expect(peak).toBeLessThanOrEqual(3); // 峰值并发被 limit 卡住
    expect(peak).toBeGreaterThan(1); // 但确实并行了（不是串行）
  });

  it('limit 大于 item 数时，池大小收敛到 item 数（不空转 worker）', async () => {
    let peak = 0;
    let running = 0;
    await mapWithConcurrency([1, 2], 10, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return n;
    });
    expect(peak).toBeLessThanOrEqual(2);
  });

  it('limit=1 退化为串行，仍保序', async () => {
    const order: number[] = [];
    const out = await mapWithConcurrency([0, 1, 2], 1, async (n) => {
      order.push(n);
      return n;
    });
    expect(order).toEqual([0, 1, 2]); // 串行按序执行
    expect(out).toEqual([0, 1, 2]);
  });
});
