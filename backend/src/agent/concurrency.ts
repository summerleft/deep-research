// 有并发上限的 map：`limit` 个 worker 各自不断领取「下一个」下标处理，全部做完返回。
// 结果按**输入下标**回填（不是完成顺序）——orchestrator 据此让 synthesizer 仍拿到子问题原顺序的 findings。
//
// 为什么自己写而不加 p-limit：就十几行、无状态、locked 栈不为此引依赖。协作式并发（async I/O）下
// `next++` 与结果写入都在同步区间完成，无 await 穿插，故无需锁。
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function runOne(): Promise<void> {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await worker(items[i], i);
    }
  }

  const poolSize = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: poolSize }, () => runOne()));
  return results;
}
