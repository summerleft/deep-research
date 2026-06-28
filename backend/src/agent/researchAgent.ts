// R4 · main agent：单 agent + web_search 工具，产出 SSE Phase 1 事件流。
// ⚠️ bootstrap 必须在 SDK 之前 import（设 ANTHROPIC_BASE_URL/API_KEY，路由到 LiteLLM）。
import { llm } from '../llm/bootstrap.js';
import { query, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
import { logLlmCall } from '../llm/logger.js';
import { makeWebSearchTool } from './tools/webSearch.js';
import { EventQueue, type ResearchEvent } from './events.js';
import { SourceRegistry, type RegisteredSource } from './sourceRegistry.js';

const SYSTEM_PROMPT = `你是一个联网研究助手。对于用户的问题：
1. 先调用 web_search 获取来源（最多 2 次），拿到结果就立即基于结果撰写完整答案，不要反复搜索。
2. 只依据搜索结果作答，不要编造事实或 URL。
3. 用与用户提问相同的语言，写一段清晰、结构化（可用标题 / 列表 / 表格）、有重点的回答。
4. 【引用】web_search 每条结果都带一个系统分配的来源标识（形如 [S1]、[S3]）。在相关句子末尾用这些标识标注来源；只能使用结果里出现过的标识，绝不要自己编号或编造不存在的标识。
5. 不要在文末自己罗列 Sources / 参考资料列表（来源由界面统一展示）。直接输出结论，不描述搜索过程 / 系统限制，不道歉，不写多余开场白。
回答聚焦，不要冗长。`;

const MAX_TURNS = 10; // 给"搜索 + 综合"留足轮次（搜索另有 2 次硬上限兜底）
const MAX_SEARCHES = 2; // web_search 硬上限：搜满即逼 agent 转入作答
const OVERALL_TIMEOUT_MS = 120_000; // 防 runaway：整体硬超时

export async function* runResearch(
  userQuery: string,
  signal?: AbortSignal,
): AsyncGenerator<ResearchEvent> {
  const queue = new EventQueue<ResearchEvent>();
  const registry = new SourceRegistry();
  // registry 负责去重 + 分配稳定 id；首次登记的来源转成带 id 的 source 事件
  const emitSource = (s: RegisteredSource): void => {
    queue.push({ type: 'source', id: s.id, url: s.url, title: s.title });
  };

  const webSearch = makeWebSearchTool(registry, emitSource, MAX_SEARCHES);
  const searchServer = createSdkMcpServer({ name: 'search', version: '1.0.0', tools: [webSearch] });

  // 后台驱动 SDK 主循环，把 text/done/error push 进队列
  const driver = (async (): Promise<void> => {
    const t0 = Date.now();
    let textEmitted = false;
    let answerText = ''; // 累积答案全文，供 ④ 引用校验
    logLlmCall({ agent: 'research', model: llm.model, base: llm.baseUrl, status: 'start' });

    const q = query({
      prompt: userQuery,
      options: {
        model: llm.model,
        systemPrompt: SYSTEM_PROMPT,
        mcpServers: { search: searchServer },
        allowedTools: ['mcp__search__web_search'],
        includePartialMessages: true,
        maxTurns: MAX_TURNS,
      },
    });

    const timer = setTimeout(() => void q.interrupt(), OVERALL_TIMEOUT_MS);
    if (signal) signal.addEventListener('abort', () => void q.interrupt());

    try {
      for await (const msg of q as AsyncIterable<any>) {
        if (msg.type === 'stream_event') {
          const delta = msg.event?.delta;
          // 仅取答案文本；过滤 thinking_delta（DeepSeek V4 经 Anthropic-compat 也吐 thinking）
          if (msg.event?.type === 'content_block_delta' && delta?.type === 'text_delta' && delta.text) {
            textEmitted = true;
            answerText += delta.text;
            queue.push({ type: 'text', delta: delta.text });
          }
        } else if (msg.type === 'result') {
          // 兜底：若流式增量没吐出文本，用最终结果补一个 text 事件，保证 ≥1 text
          if (!textEmitted && msg.subtype === 'success' && typeof msg.result === 'string' && msg.result) {
            answerText += msg.result;
            queue.push({ type: 'text', delta: msg.result });
          }
          logLlmCall({
            agent: 'research',
            model: llm.model,
            base: llm.baseUrl,
            status: 'ok',
            latencyMs: Date.now() - t0,
            note: String(msg.subtype),
          });
        }
      }
      // ④ harness 校验引用：幻觉 id 仅告警——界面只渲染 registry，天然不会显示不存在的来源（优雅降级）
      const { valid, hallucinated } = registry.validateCitations(answerText);
      if (hallucinated.length > 0) {
        console.warn(
          `[research] 模型引用了 ${hallucinated.length} 个不存在的来源 id（registry 已拦截，界面不渲染）: ${hallucinated.join(', ')}`,
        );
      }
      logLlmCall({
        agent: 'research',
        model: llm.model,
        base: llm.baseUrl,
        status: 'ok',
        note: `cites valid=${valid.length} hallucinated=${hallucinated.length}`,
      });
      queue.push({ type: 'done' });
    } catch (e) {
      logLlmCall({ agent: 'research', model: llm.model, base: llm.baseUrl, status: 'error', note: String(e) });
      if (textEmitted) {
        // 已产出部分答案（如触达轮次上限被 SDK 抛错）→ 优雅收尾，不当失败
        queue.push({ type: 'done' });
      } else {
        queue.push({
          type: 'error',
          message: String(e),
          suggested_action: '稍后重试；确认 LiteLLM 容器健康、DeepSeek key 有效、网络可用。',
        });
      }
    } finally {
      clearTimeout(timer);
      queue.close();
    }
  })();

  yield* queue;
  await driver;
}
