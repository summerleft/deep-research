// 所有 HTTP / SSE 调用集中走这里；组件内不直接 fetch（CLAUDE.md / TD §2 工程纪律）。
const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:3001";

// SSE Phase 1 事件集，与 backend src/agent/events.ts 对齐（TD §6.1）
export type ResearchEvent =
  | { type: "text"; delta: string }
  | { type: "source"; id: string; url: string; title: string } // id = 后端 registry 的稳定 id（如 S3）
  | { type: "done" }
  | { type: "error"; message: string; suggested_action: string };

/** 普通 JSON 请求 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`API ${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

/**
 * 消费一个 POST 的 SSE 流。EventSource 只支持 GET，故用 fetch + ReadableStream 手动解析。
 * 逐帧（\n\n 分隔）取 data: 行，JSON.parse 成 ResearchEvent。
 */
export async function* apiStream(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): AsyncGenerator<ResearchEvent> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.body) throw new Error("响应没有 body（SSE 流为空）");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });

      let sep: number;
      while ((sep = buf.indexOf("\n\n")) !== -1) {
        const frame = buf.slice(0, sep);
        buf = buf.slice(sep + 2);
        const data = frame
          .split("\n")
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).replace(/^ /, ""))
          .join("\n");
        if (!data) continue;
        try {
          yield JSON.parse(data) as ResearchEvent;
        } catch {
          // 忽略非 JSON 行（注释 / keepalive）
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
