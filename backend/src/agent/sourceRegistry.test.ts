import { describe, it, expect } from 'vitest';
import { SourceRegistry } from './sourceRegistry.js';

// blackboard 的核心不变量：id 由代码确定性分配、同 URL 去重复用、引用校验分合法/幻觉。
// 这些是「引用是数据不是散文」的根——正文 [N] 与来源列表 [N] 靠它 1:1 对齐。
describe('SourceRegistry · 去重与稳定编号', () => {
  it('首次登记分配递增数字 id（从 1 起）', () => {
    const r = new SourceRegistry();
    expect(r.add('https://a.com', 'A')).toEqual({ source: { id: '1', url: 'https://a.com', title: 'A' }, isNew: true });
    expect(r.add('https://b.com', 'B').source.id).toBe('2');
    expect(r.size()).toBe(2);
  });

  it('同 URL 复用同 id 且 isNew=false（去重 = 稳定身份）', () => {
    const r = new SourceRegistry();
    const first = r.add('https://a.com', 'A');
    const again = r.add('https://a.com', '标题变了也复用');
    expect(again.isNew).toBe(false);
    expect(again.source.id).toBe(first.source.id); // 同 id
    expect(again.source.title).toBe('A'); // 复用首次的记录，不覆盖
    expect(r.size()).toBe(1); // 没有新增
  });

  it('id 分配对交错的新/重复登记保持稳定递增', () => {
    const r = new SourceRegistry();
    r.add('https://a.com', 'A'); // 1
    r.add('https://a.com', 'A'); // 复用 1，size 仍 1
    r.add('https://b.com', 'B'); // 2（= size+1，因为 size 只算去重后的）
    expect(r.get('2')?.url).toBe('https://b.com');
  });
});

describe('SourceRegistry · 引用校验（合法 vs 幻觉）', () => {
  it('提取 [N] 引用并分出合法 / 幻觉 id', () => {
    const r = new SourceRegistry();
    r.add('https://a.com', 'A'); // 1
    r.add('https://b.com', 'B'); // 2
    const { valid, hallucinated } = r.validateCitations('见 [1] 和 [2]，还有不存在的 [9]。');
    expect(valid.sort()).toEqual(['1', '2']);
    expect(hallucinated).toEqual(['9']); // 9 未登记 → 幻觉，界面天然无渲染目标
  });

  it('去重同一 id 的多次引用', () => {
    const r = new SourceRegistry();
    r.add('https://a.com', 'A'); // 1
    const { valid, hallucinated } = r.validateCitations('[1][1][1] 和 [7][7]');
    expect(valid).toEqual(['1']);
    expect(hallucinated).toEqual(['7']);
  });

  it('无引用时两个数组都为空', () => {
    const r = new SourceRegistry();
    expect(r.validateCitations('纯文本没有角标')).toEqual({ valid: [], hallucinated: [] });
  });
});

describe('SourceRegistry · toNumberedList（synthesizer 注入用）', () => {
  it('渲染成带 [N] 编号的清单', () => {
    const r = new SourceRegistry();
    r.add('https://a.com', 'A 标题');
    r.add('https://b.com', 'B 标题');
    expect(r.toNumberedList()).toBe('[1] A 标题 — https://a.com\n[2] B 标题 — https://b.com');
  });
});
