"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowRight, Bookmark, Cpu, History, Lightbulb,
  Link2, Loader2, Moon, Plus, Sun,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { apiStream } from "@/lib/api";
import { Button } from "@/components/ui/button";

const EXAMPLES = [
  { tag: "比较", q: "对比 React 19 和 Vue 3.5 的服务端组件机制" },
  { tag: "综述", q: "2026 年 RAG 优化的最新方法" },
  { tag: "时效", q: "上周关于 AI Agent 评测的关键论文" },
];

interface Source { id: string; url: string; title: string; }

export default function Home() {
  const [query, setQuery] = useState("");
  const [started, setStarted] = useState(false);
  const [running, setRunning] = useState(false);
  const [text, setText] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function start(q: string) {
    const trimmed = q.trim();
    if (!trimmed || running) return;
    setQuery(trimmed);
    setStarted(true); setRunning(true); setText(""); setSources([]); setError(null);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      for await (const ev of apiStream("/api/research", { query: trimmed }, ac.signal)) {
        if (ev.type === "text") setText((t) => t + ev.delta);
        else if (ev.type === "source")
          setSources((s) => (s.some((x) => x.id === ev.id) ? s : [...s, { id: ev.id, url: ev.url, title: ev.title }]));
        else if (ev.type === "error") setError(ev.message);
      }
    } catch (e) {
      if (!ac.signal.aborted) setError(String(e));
    } finally {
      setRunning(false);
    }
  }

  function reset() {
    abortRef.current?.abort();
    setStarted(false); setRunning(false); setText(""); setSources([]); setError(null); setQuery("");
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-3">
        <div className="flex items-center gap-2.5 font-semibold">
          <div className="grid h-6 w-6 place-items-center rounded-md bg-gradient-to-br from-accent to-critic text-[13px] font-bold text-white">D</div>
          <span>DeepResearch</span>
          <span className="ml-0.5 text-xs font-normal text-text-3">· Phase 1</span>
        </div>
        <ThemeToggle />
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[280px] shrink-0 overflow-y-auto border-r border-border bg-[var(--pane-left-bg)] p-6 md:block">
          <Button onClick={reset} className="mb-6 w-full bg-gradient-to-br from-accent to-critic">
            <Plus className="h-3.5 w-3.5" />新建研究
          </Button>
          <Section icon={<History className="h-3.5 w-3.5" />} title="最近">
            <Placeholder>研究历史将在后续版本持久化（Phase 3）。</Placeholder>
          </Section>
          <Section icon={<Bookmark className="h-3.5 w-3.5" />} title="已收藏">
            <Placeholder>收藏喜欢的研究，未来可一键复跑。</Placeholder>
          </Section>
        </aside>

        <main className="min-w-0 flex-1 overflow-y-auto px-6 py-8 md:px-12">
          {!started ? (
            <EmptyState query={query} setQuery={setQuery} onStart={start} />
          ) : (
            <ResultView query={query} text={text} sources={sources} running={running} error={error} />
          )}
        </main>
      </div>
    </div>
  );
}

function EmptyState({ query, setQuery, onStart }: {
  query: string; setQuery: (v: string) => void; onStart: (q: string) => void;
}) {
  return (
    <>
      <div className="mx-auto mb-12 mt-8 max-w-[720px] text-center">
        <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-accent to-critic text-[28px] font-bold text-white">D</div>
        <h1 className="mb-2.5 text-[28px] font-bold tracking-tight">让 Agent 帮你做一次真正的深度研究</h1>
        <p className="mb-8 text-[15px] text-text-2">多 sub-agent 协作 · 跨源对比 · 自我质疑 · 带引用</p>

        <form
          className="rounded-xl border border-border bg-bg-elevated p-4 text-left transition-colors focus-within:border-accent"
          onSubmit={(e) => { e.preventDefault(); onStart(query); }}
        >
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            rows={3}
            placeholder="问一个开放性问题，例如：对比两个模型在 X 任务上的表现 / 梳理某领域最新进展 / 找出上周关于 Y 的关键事件…"
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed outline-none placeholder:text-text-3"
          />
          <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-text-2">
              <Cpu className="h-3.5 w-3.5" />DeepSeek V4
            </span>
            <Button type="submit">开始研究<ArrowRight className="h-3.5 w-3.5" /></Button>
          </div>
        </form>
      </div>

      <div className="mx-auto max-w-[720px]">
        <SectionTitle icon={<Lightbulb className="h-3.5 w-3.5" />}>试试这些</SectionTitle>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {EXAMPLES.map((ex) => (
            <button
              key={ex.q}
              onClick={() => onStart(ex.q)}
              className="rounded-lg border border-border p-3.5 text-left transition-colors hover:border-accent"
            >
              <span className="mb-2 inline-block rounded bg-accent-bg px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">{ex.tag}</span>
              <div className="text-[13px] leading-snug">{ex.q}</div>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function ResultView({ query, text, sources, running, error }: {
  query: string; text: string; sources: Source[]; running: boolean; error: string | null;
}) {
  return (
    <div className="mx-auto max-w-[740px]">
      <div className="mb-6 border-b border-border pb-4">
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-text-3">研究问题</div>
        <h1 className="text-xl font-semibold">{query}</h1>
        {running && (
          <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-accent-bg px-3 py-1 text-xs font-medium text-accent">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />研究中…（Agent 正在检索与综合）
          </div>
        )}
      </div>

      {error && (
        <div className="mb-6 flex items-start gap-2 rounded-lg border border-running bg-[rgba(191,135,0,0.08)] p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-running" />
          <div><b>出错了：</b>{error}</div>
        </div>
      )}

      <div className="prose max-w-none">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
        {running && <span className="ml-0.5 inline-block h-4 w-[2px] animate-pulse bg-accent align-middle" />}
      </div>

      {sources.length > 0 && (
        <section className="mt-10 border-t border-border pt-6">
          <SectionTitle icon={<Link2 className="h-3.5 w-3.5" />}>{`引用来源 · ${sources.length}`}</SectionTitle>
          <ol className="space-y-2">
            {sources.map((s) => (
              <li key={s.id} className="flex gap-2 text-sm">
                <span className="shrink-0 font-mono text-text-3">[{s.id}]</span>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="break-all text-accent hover:underline">
                  {s.title || s.url}
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}

      {!running && !text && !error && <p className="text-text-2">正在启动…</p>}
    </div>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const saved = (localStorage.getItem("dr-theme") as "light" | "dark" | null) ?? "light";
    setTheme(saved);
    document.documentElement.setAttribute("data-theme", saved);
  }, []);
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("dr-theme", next);
  }
  return (
    <Button variant="ghost" size="sm" onClick={toggle} aria-label="切换主题">
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="mb-7">
      <SectionTitle icon={icon}>{title}</SectionTitle>
      {children}
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-3">
      <span className="text-text-2">{icon}</span>
      {children}
    </div>
  );
}

function Placeholder({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-border p-3.5 text-xs italic leading-relaxed text-text-3">
      {children}
    </p>
  );
}
