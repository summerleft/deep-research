// R2 · Searcher sub-agent：给定一个子问题，用 web_search 调研并产出聚焦摘要。
//
// lead-orchestrator 定位：每个 searcher 是一个「fresh context」的 query() 实例（看不到 parent 对话/其他
// searcher），只把 final message（摘要）回流给 orchestrator。来源统一并入 main agent 持有的 blackboard
// （SourceRegistry）——跨 searcher 去重 + 全局编号，契合「不 sibling 通信、经 main agent 中转」。
import { query, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
import { llm } from '../../llm/bootstrap.js';
import { makeWebSearchTool } from '../tools/webSearch.js';
import type { SourceRegistry, RegisteredSource } from '../sourceRegistry.js';
import { billingEnv } from '../../llm/billing.js';

const SYSTEM_PROMPT = `你是检索型研究员（searcher）。围绕给定的【子问题】：
1. 调用 web_search 获取来源（最多 2 次），拿到足够信息就停止搜索、立即撰写摘要。
2. 只依据搜索结果，写一段聚焦该子问题的调研摘要（约 150-400 字），突出关键事实、数据、结论。
3. web_search 每条结果带系统分配的来源标识（形如 [1]、[3]）。在摘要相关句子末尾用这些标识标注来源；
   只能使用结果里出现过的标识，绝不自行编号或编造。
4. 不要编造事实或 URL，不要在文末罗列参考资料，不要描述搜索过程 / 系统限制，不道歉。用与子问题相同的语言。`;

const MAX_SEARCHES = 2; // 每个 searcher 的 web_search 硬上限（防 runaway）
const TIMEOUT_MS = 90_000; // 每个 sub-agent 上限 90s（PRD §7 面试自答第三层防护）
const MAX_TURNS = 6;

export type SearcherStatus = 'ok' | 'failed';

export interface SearcherResult {
  status: SearcherStatus;
  summary: string;
  sources: RegisteredSource[]; // 本 searcher 触达的 blackboard 来源（已全局去重）
  error?: string;
}

export interface RunSearcherOpts {
  model?: string;
  signal?: AbortSignal;
  onProgress?: (status: 'searching' | 'analyzing') => void;
  /** 测试注入：强制本 searcher 抛错（partial-failure 验收用）。 */
  forceFail?: boolean;
  sessionId?: string; // R3 · 计费归组 id（agentRole 本地填 'searcher'）
}

export async function runSearcher(
  subQuestion: string,
  registry: SourceRegistry,
  emitSource: (s: RegisteredSource) => void,
  opts: RunSearcherOpts = {},
): Promise<SearcherResult> {
  if (opts.forceFail) {
    return { status: 'failed', summary: '', sources: [], error: 'forced failure (test injection)' };
  }

  const model = opts.model ?? llm.model;
  const touched = new Map<string, RegisteredSource>();
  const webSearch = makeWebSearchTool(registry, emitSource, MAX_SEARCHES, (list) => {
    opts.onProgress?.('analyzing');
    for (const { source } of list) touched.set(source.id, source);
  });
  const server = createSdkMcpServer({ name: 'search', version: '1.0.0', tools: [webSearch] });

  opts.onProgress?.('searching');
  const q = query({
    prompt: `子问题：${subQuestion}`,
    options: {
      model,
      systemPrompt: SYSTEM_PROMPT,
      mcpServers: { search: server },
      allowedTools: ['mcp__search__web_search'],
      maxTurns: MAX_TURNS,
      env: billingEnv(opts.sessionId ? { sessionId: opts.sessionId, agentRole: 'searcher' } : undefined),
    },
  });

  const timer = setTimeout(() => void q.interrupt(), TIMEOUT_MS);
  if (opts.signal) opts.signal.addEventListener('abort', () => void q.interrupt());

  let assistantText = '';
  let resultText = '';
  try {
    for await (const msg of q as AsyncIterable<any>) {
      if (msg.type === 'assistant') {
        for (const b of msg.message?.content ?? []) {
          if (b.type === 'text' && b.text) assistantText += b.text;
        }
      } else if (msg.type === 'result' && msg.subtype === 'success' && typeof msg.result === 'string') {
        resultText = msg.result;
      }
    }
  } catch (e) {
    const summary = (resultText || assistantText).trim();
    // 已产出部分摘要（如触达轮次上限）→ 优雅降级为 ok；否则判 failed 交 orchestrator 兜底
    if (summary) return { status: 'ok', summary, sources: [...touched.values()] };
    return { status: 'failed', summary: '', sources: [...touched.values()], error: String(e) };
  } finally {
    clearTimeout(timer);
  }

  const summary = (resultText || assistantText).trim();
  if (!summary) {
    return { status: 'failed', summary: '', sources: [...touched.values()], error: 'empty summary' };
  }
  return { status: 'ok', summary, sources: [...touched.values()] };
}
