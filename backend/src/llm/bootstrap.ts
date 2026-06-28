// ⚠️ 必须在 import '@anthropic-ai/claude-agent-sdk' 之前 import 本模块。
// SDK 在模块加载/子进程启动时一次性读取 ANTHROPIC_BASE_URL / ANTHROPIC_API_KEY，运行时改无效。
import { env } from '../env.js';

// key 二义性解法：
//   .env 里的 ANTHROPIC_API_KEY = 真实 Anthropic key（仅供 litellm 容器 demo 路由用）。
//   backend 进程内覆写成 LiteLLM master key —— 保证 SDK 鉴权到代理，而非直连 api.anthropic.com。
process.env.ANTHROPIC_BASE_URL = env.anthropicBaseUrl;
process.env.ANTHROPIC_API_KEY = env.litellmMasterKey;

export const llm = {
  /** 研究用 model 别名（= litellm/config.yaml 的 model_name，来自 LLM_MODEL env，代码不写死） */
  model: env.llmModel,
  baseUrl: env.anthropicBaseUrl,
};
