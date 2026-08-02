"use client";
import { useReducer, useRef, useState } from "react";
import { apiStream } from "@/lib/api";
import { researchReducer, initialResearch } from "@/lib/research-reducer";

// 页面编排层：生命周期状态（query/started/running）留这里，逐事件的研究状态交给 reducer。
// start() 消费 SSE 流，把每个事件 dispatch 进 reducer —— UI 状态机是纯函数，可单测、无 stale-closure。
export function useResearch() {
  const [state, dispatch] = useReducer(researchReducer, initialResearch);
  const [query, setQuery] = useState("");
  const [started, setStarted] = useState(false);
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  async function start(q: string) {
    const trimmed = q.trim();
    if (!trimmed || running) return;
    setQuery(trimmed);
    setStarted(true);
    setRunning(true);
    dispatch({ type: "reset" });
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      for await (const ev of apiStream("/api/research", { query: trimmed }, ac.signal)) {
        dispatch(ev);
      }
    } catch (e) {
      if (!ac.signal.aborted) dispatch({ type: "error", message: String(e), suggested_action: "" });
    } finally {
      setRunning(false);
    }
  }

  function reset() {
    abortRef.current?.abort();
    setStarted(false);
    setRunning(false);
    setQuery("");
    dispatch({ type: "reset" });
  }

  return { ...state, query, setQuery, started, running, start, reset };
}
