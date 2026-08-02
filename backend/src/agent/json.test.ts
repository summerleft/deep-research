import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import { extractJson, repairControlChars, parseJsonLenient, parseWithRetry } from './json.js';

// 跨 provider JSON 韧性（P2 R6 核心）：DeepSeek 偏 ```json fence + 偶发坏 JSON，Claude 偏裸 JSON。
// 这几个纯函数是「便宜 provider 也能稳」的地基，坏 JSON 边界多、回归风险高 → 值得钉死。

describe('extractJson · 抽取平衡 JSON', () => {
  it('从 ```json fence 中抽取（DeepSeek 风格）', () => {
    expect(extractJson('前言\n```json\n{"a":1}\n```\n后语')).toBe('{"a":1}');
  });
  it('从裸 JSON + 前后噪声中抽取（Claude 风格）', () => {
    expect(extractJson('好的，结果是 {"a":1} 就这样')).toBe('{"a":1}');
  });
  it('容忍无 json 标记的 ``` fence', () => {
    expect(extractJson('```\n{"a":1}\n```')).toBe('{"a":1}');
  });
  it('正确处理嵌套对象（返回第一个平衡的完整对象）', () => {
    expect(extractJson('{"a":{"b":2},"c":3}')).toBe('{"a":{"b":2},"c":3}');
  });
  it('字符串内的花括号不干扰平衡计数', () => {
    expect(extractJson('{"a":"有个 } 在字符串里"}')).toBe('{"a":"有个 } 在字符串里"}');
  });
  it('无 JSON 时返回 null', () => {
    expect(extractJson('完全没有对象')).toBeNull();
    expect(extractJson('')).toBeNull();
  });
});

describe('repairControlChars · 修字符串内裸控制字符', () => {
  it('把字符串值里的裸换行/tab/回车转义（DeepSeek 常见坏 JSON）', () => {
    const bad = '{"a":"第一行\n第二行\t制表"}';
    const fixed = repairControlChars(bad);
    expect(() => JSON.parse(fixed)).not.toThrow();
    expect(JSON.parse(fixed).a).toBe('第一行\n第二行\t制表');
  });
  it('字符串外的空白不动', () => {
    const s = '{\n  "a": 1\n}';
    expect(JSON.parse(repairControlChars(s))).toEqual({ a: 1 });
  });
  it('已转义的 \\n 不被二次转义', () => {
    const s = '{"a":"已经\\n转义"}';
    expect(JSON.parse(repairControlChars(s)).a).toBe('已经\n转义');
  });
});

describe('parseJsonLenient · 直解失败则修复后再解', () => {
  it('合法 JSON 直接解析', () => {
    expect(parseJsonLenient('{"a":1}')).toEqual({ a: 1 });
  });
  it('带裸控制字符的 JSON 经修复后解析成功', () => {
    expect(parseJsonLenient('{"a":"多\n行"}')).toEqual({ a: '多\n行' });
  });
  it('无法修复的仍抛原始错误', () => {
    expect(() => parseJsonLenient('{不是 json')).toThrow();
  });
});

describe('parseWithRetry · 有界重试 + 反馈回注', () => {
  const schema = z.object({ n: z.number() });

  it('首次即合法：一次成功、attempts=1', async () => {
    const call = vi.fn(async () => '```json\n{"n":42}\n```');
    const res = await parseWithRetry({ schema, call });
    expect(res).toMatchObject({ success: true, data: { n: 42 }, attempts: 1 });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('坏 JSON → 重试并把失败原因作为 feedback 回注给下一次', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce('这不是 json')
      .mockResolvedValueOnce('```json\n{"n":7}\n```');
    const res = await parseWithRetry({ schema, call });
    expect(res.success).toBe(true);
    expect(res.attempts).toBe(2);
    // 第二次调用应收到非空 feedback（第一个参数是 attempt，第二个是 feedback）
    expect(call.mock.calls[1][1]).toBeTruthy();
    expect(call.mock.calls[0][1]).toBeNull(); // 首次 feedback 为 null
  });

  it('Zod 校验失败也触发重试', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce('{"n":"不是数字"}') // schema 不过
      .mockResolvedValueOnce('{"n":3}');
    const res = await parseWithRetry({ schema, call });
    expect(res).toMatchObject({ success: true, data: { n: 3 }, attempts: 2 });
  });

  it('用尽次数仍失败：success=false + 带错误（防 runaway 硬闸）', async () => {
    const call = vi.fn(async () => '永远的坏 json');
    const res = await parseWithRetry({ schema, call, maxAttempts: 3 });
    expect(res.success).toBe(false);
    expect(res.attempts).toBe(3);
    expect(res.error).toBeTruthy();
    expect(call).toHaveBeenCalledTimes(3); // 恰好 3 次，不无限重试
  });

  it('call 抛错也计入重试、不冒泡', async () => {
    const call = vi
      .fn()
      .mockRejectedValueOnce(new Error('网络抖动'))
      .mockResolvedValueOnce('{"n":1}');
    const res = await parseWithRetry({ schema, call });
    expect(res).toMatchObject({ success: true, attempts: 2 });
  });
});
