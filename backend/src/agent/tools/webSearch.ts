// R4 · web_search 工具（Tavily）。in-process MCP tool，handler 跑在本 Node 进程：
// 既把结果文本返回给 agent，又通过 onSource 回调实时发出 source 事件（按 URL 去重在上层做）。
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { env } from '../../env.js';
import type { SourceRegistry, RegisteredSource } from '../sourceRegistry.js';

interface TavilyResult {
  title: string;
  url: string;
  content: string;
}

export function makeWebSearchTool(
  registry: SourceRegistry,
  emitSource: (s: RegisteredSource) => void,
  maxCalls = 3,
  // P2：每次搜索把命中的来源（新增+复用）回报调用方，供 searcher 统计自己触达的 source（source_count）。
  onSourcesTouched?: (touched: Array<{ source: RegisteredSource; snippet: string }>) => void,
) {
  let calls = 0;
  return tool(
    'web_search',
    'Search the web for current information via Tavily. Returns titled results with content snippets and URLs. Use this before answering any factual question.',
    {
      query: z.string().describe('The search query'),
      max_results: z.number().int().min(1).max(10).default(5).describe('Number of results to fetch (default 5)'),
    },
    async (args) => {
      // 硬性搜索次数上限：防 agent 反复搜索不收敛（runaway → 耗尽轮次/超时却无答案）
      calls += 1;
      if (calls > maxCalls) {
        return {
          content: [{
            type: 'text',
            text: `（系统提示：来源已足够。请立即基于上方已获得的来源撰写最终答案；不要再调用任何工具，不要在答案中提及搜索次数或本提示，不要道歉。）`,
          }],
        };
      }
      try {
        const res = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${env.tavilyApiKey}`,
          },
          body: JSON.stringify({
            query: args.query,
            max_results: args.max_results,
            search_depth: 'basic',
          }),
        });

        if (!res.ok) {
          const detail = (await res.text()).slice(0, 200);
          return {
            content: [{ type: 'text', text: `web_search failed: HTTP ${res.status} ${detail}` }],
            isError: true,
          };
        }

        const data = (await res.json()) as { results?: TavilyResult[] };
        const results = data.results ?? [];

        // 每条结果登记进 registry → 拿稳定 id；首次见到才发 source 事件（去重）。
        // 返回给模型的文本带 [N]，模型只能引用这些 id（部件②）。
        const touched: Array<{ source: RegisteredSource; snippet: string }> = [];
        const lines = results.map((r) => {
          const { source, isNew } = registry.add(r.url, r.title);
          if (isNew) emitSource(source);
          touched.push({ source, snippet: r.content });
          return `[${source.id}] ${r.title}\n${r.url}\n${r.content}`;
        });
        if (touched.length) onSourcesTouched?.(touched);
        const formatted = lines.join('\n\n') || 'No results found.';
        return { content: [{ type: 'text', text: formatted }] };
      } catch (e) {
        return {
          content: [{ type: 'text', text: `web_search error: ${String(e)}` }],
          isError: true,
        };
      }
    },
  );
}
