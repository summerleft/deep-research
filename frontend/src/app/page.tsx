"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowRight, Bookmark, CheckCircle2, Cpu, GitBranch, History,
  Lightbulb, Link2, Loader2, Moon, Plus, Search, ShieldAlert, Sun, XCircle,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { apiStream, type PlanSubQuestion, type WeakClaim } from "@/lib/api";
import { Button } from "@/components/ui/button";

const EXAMPLES = [
  { tag: "比较", q: "对比 React 19 和 Vue 3.5 的服务端组件机制" },
  { tag: "综述", q: "2026 年 RAG 优化的最新方法" },
  { tag: "时效", q: "上周关于 AI Agent 评测的关键论文" },
];

interface Source { id: string; url: string; title: string; }
type SubStatus = "pending" | "running" | "done" | "failed";
interface SubState {
  q: PlanSubQuestion;
  status: SubStatus;
  progress: "searching" | "analyzing" | null;
  sourceCount: number;
}
interface Critique { iteration: number; confidence: number; weak_claims: WeakClaim[]; }

export default function Home() {
  const [query, setQuery] = useState("");
  const [started, setStarted] = useState(false);
  const [running, setRunning] = useState(false);
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [subs, setSubs] = useState<SubState[]>([]);
  const [critiques, setCritiques] = useState<Critique[]>([]);
  const [version, setVersion] = useState(1); // 1 = 初稿；每次 synthesizer_revising +1
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function start(q: string) {
    const trimmed = q.trim();
    if (!trimmed || running) return;
    setQuery(trimmed);
    setStarted(true); setRunning(true);
    setAnswer(""); setSources([]); setSubs([]); setCritiques([]); setVersion(1); setError(null);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      for await (const ev of apiStream("/api/research", { query: trimmed }, ac.signal)) {
        switch (ev.type) {
          case "plan_generated":
            setSubs(ev.sub_questions.map((q) => ({ q, status: "pending", progress: null, sourceCount: 0 })));
            break;
          case "subagent_started":
            setSubs((s) => s.map((x) => (x.q.id === ev.sub_question_id ? { ...x, status: "running" } : x)));
            break;
          case "subagent_progress":
            setSubs((s) => s.map((x) => (x.q.id === ev.sub_question_id ? { ...x, progress: ev.status } : x)));
            break;
          case "subagent_done":
            setSubs((s) => s.map((x) => (x.q.id === ev.sub_question_id
              ? { ...x, status: ev.status === "ok" ? "done" : "failed", progress: null, sourceCount: ev.source_count }
              : x)));
            break;
          case "source":
            setSources((s) => (s.some((x) => x.id === ev.id) ? s : [...s, { id: ev.id, url: ev.url, title: ev.title }]));
            break;
          case "final_answer":
          case "text":
            setAnswer((t) => t + ev.delta);
            break;
          case "critic_feedback":
            setCritiques((c) => [...c, { iteration: ev.iteration, confidence: ev.confidence, weak_claims: ev.weak_claims }]);
            break;
          case "synthesizer_revising":
            // 重置锚点：清空答案区，接下来的 final_answer 是修订版；版本号 +1
            setAnswer(""); setVersion((v) => v + 1);
            break;
          case "error":
            setError(ev.message);
            break;
        }
      }
    } catch (e) {
      if (!ac.signal.aborted) setError(String(e));
    } finally {
      setRunning(false);
    }
  }

  function reset() {
    abortRef.current?.abort();
    setStarted(false); setRunning(false);
    setAnswer(""); setSources([]); setSubs([]); setCritiques([]); setVersion(1); setError(null); setQuery("");
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-3">
        <div className="flex items-center gap-2.5 font-semibold">
          <div className="grid h-6 w-6 place-items-center rounded-md bg-gradient-to-br from-accent to-critic text-[13px] font-bold text-white">D</div>
          <span>DeepResearch</span>
          <span className="ml-0.5 text-xs font-normal text-text-3">· Phase 2</span>
        </div>
        <ThemeToggle />
      </header>

      {!started ? (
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
            <EmptyState query={query} setQuery={setQuery} onStart={start} />
          </main>
        </div>
      ) : (
        <ResearchView
          query={query} answer={answer} sources={sources} subs={subs}
          critiques={critiques} version={version}
          running={running} error={error} onReset={reset}
        />
      )}
    </div>
  );
}

/* ── 研究中 / 已完成：两栏（左 process 面板 + 右 答案）─────────────── */
function ResearchView({ query, answer, sources, subs, critiques, version, running, error, onReset }: {
  query: string; answer: string; sources: Source[]; subs: SubState[];
  critiques: Critique[]; version: number;
  running: boolean; error: string | null; onReset: () => void;
}) {
  const doneCount = subs.filter((s) => s.status === "done" || s.status === "failed").length;
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      {/* 左栏：编排过程可视化 */}
      <aside className="w-full shrink-0 overflow-y-auto border-b border-border bg-[var(--pane-left-bg)] p-5 md:w-[380px] md:border-b-0 md:border-r">
        <div className="mb-5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-3">
            <GitBranch className="h-3.5 w-3.5" />编排过程
          </span>
          <button onClick={onReset} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-text-2 hover:bg-bg-hover hover:text-text-1">
            <Plus className="h-3.5 w-3.5" />新建
          </button>
        </div>

        <Section
          icon={<GitBranch className="h-3.5 w-3.5" />}
          title="问题拆解"
          count={subs.length > 0 ? `${doneCount}/${subs.length}` : undefined}
        >
          {subs.length === 0 ? (
            <Placeholder>{running ? "Planner 正在拆解子问题…" : "等待拆解…"}</Placeholder>
          ) : (
            <ul className="space-y-1.5">
              {subs.map((s, i) => <PlanItem key={s.q.id} idx={i + 1} sub={s} />)}
            </ul>
          )}
        </Section>

        <Section icon={<Cpu className="h-3.5 w-3.5" />} title="综合">
          <div className="flex items-center gap-3 rounded-md px-2.5 py-2">
            <AgentDot state={running ? (doneCount === subs.length && subs.length > 0 ? "running" : "pending") : answer ? "done" : "pending"} />
            <span className="flex-1 text-[13px]">Synthesizer</span>
            <span className="font-mono text-[11px] text-text-2">
              {answer ? `${answer.length} 字` : running ? "待所有检索完成" : "—"}
            </span>
          </div>
        </Section>

        {/* R2 · critic-actor 可见化：草稿 → critic 挑弱点 → 修订，用户亲眼看到对抗循环 */}
        {critiques.length > 0 && (
          <Section icon={<ShieldAlert className="h-3.5 w-3.5" />} title="对抗审阅 (critic)">
            <ul className="space-y-2">
              {critiques.map((c) => (
                <li key={c.iteration} className="rounded-lg border border-border bg-bg-elevated p-3">
                  <div className="mb-2 flex items-center justify-between font-mono text-[11px]">
                    <span className="text-text-2">第 {c.iteration} 轮审阅</span>
                    <span className={c.confidence >= 0.8 ? "text-success" : "text-critic"}>
                      confidence {c.confidence.toFixed(2)}
                    </span>
                  </div>
                  {c.weak_claims.length === 0 ? (
                    <div className="text-[12px] text-success">无实质弱点，通过 ✓</div>
                  ) : (
                    <ul className="space-y-1.5">
                      {c.weak_claims.map((w, i) => (
                        <li key={i} className="text-[12px] leading-snug">
                          <span className="font-medium text-critic">✎ {w.claim}</span>
                          <span className="text-text-2"> — {w.why_weak}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </Section>
        )}
      </aside>

      {/* 右栏：最终答案 + 引用 */}
      <main className="min-w-0 flex-1 overflow-y-auto px-6 py-8 md:px-10">
        <div className="mx-auto max-w-[740px]">
          <div className="mb-6 border-b border-border pb-4">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-text-3">研究问题</div>
            <h1 className="text-xl font-semibold">{query}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
              {running ? (
                <span className="inline-flex items-center gap-2 rounded-full bg-accent-bg px-3 py-1 font-medium text-accent">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />研究中…（多 agent 编排）
                </span>
              ) : !error && (
                <span className="inline-flex items-center gap-2 rounded-full bg-[var(--success-bg,rgba(26,127,55,0.10))] px-3 py-1 font-medium text-success">
                  <CheckCircle2 className="h-3.5 w-3.5" />已完成
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-text-2">
                <Cpu className="h-3.5 w-3.5" />DeepSeek V4
              </span>
              {version > 1 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-critic px-3 py-1 font-medium text-critic">
                  <ShieldAlert className="h-3.5 w-3.5" />第 {version} 版{running ? " · 修订中…" : " · 已按审阅意见修订"}
                </span>
              )}
              {sources.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-text-2">
                  <Link2 className="h-3.5 w-3.5" />{sources.length} 来源
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="mb-6 flex items-start gap-2 rounded-lg border border-running bg-[rgba(191,135,0,0.08)] p-3 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-running" />
              <div><b>出错了：</b>{error}</div>
            </div>
          )}

          <div className="prose max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
            {running && answer && <span className="ml-0.5 inline-block h-4 w-[2px] animate-pulse bg-accent align-middle" />}
          </div>

          {!answer && !error && (
            <p className="text-text-2">{running ? "Sub-agent 检索中，综合稿将在检索完成后流式生成…" : "正在启动…"}</p>
          )}

          {sources.length > 0 && (
            <section className="mt-10 border-t border-border pt-6">
              <SectionTitle icon={<Link2 className="h-3.5 w-3.5" />}>{`引用来源 · ${sources.length}`}</SectionTitle>
              <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {sources.map((s) => (
                  <li key={s.id} className="flex gap-3 rounded-lg border border-border bg-bg-elevated p-3 transition-colors hover:border-accent">
                    <span className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded bg-accent-bg font-mono text-[11px] font-semibold text-accent">{s.id}</span>
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 text-sm hover:underline">
                      <div className="truncate text-text-1">{s.title || s.url}</div>
                      <div className="truncate font-mono text-[11px] text-text-2">{s.url}</div>
                    </a>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

function PlanItem({ idx, sub }: { idx: number; sub: SubState }) {
  const border =
    sub.status === "running" ? "border-running shadow-[0_0_0_3px_rgba(191,135,0,0.10)]"
    : sub.status === "failed" ? "border-running"
    : "border-border";
  return (
    <li className={`flex items-start gap-3 rounded-lg border ${border} bg-bg-elevated p-3 ${sub.status === "done" ? "opacity-75" : ""}`}>
      <StatusCircle status={sub.status} idx={idx} />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] leading-snug text-text-1">{sub.q.question}</div>
        <div className="mt-1.5 flex items-center gap-2 font-mono text-[11px] text-text-2">
          {sub.status === "running" && (
            <>
              {sub.progress === "analyzing" ? <Cpu className="h-3 w-3" /> : <Search className="h-3 w-3" />}
              {sub.progress === "analyzing" ? "分析中…" : "检索中…"}
            </>
          )}
          {sub.status === "done" && <span>{sub.sourceCount} 来源</span>}
          {sub.status === "failed" && <span className="text-running">调研失败 · 降级继续</span>}
          {sub.status === "pending" && <span>等待调度</span>}
        </div>
      </div>
    </li>
  );
}

function StatusCircle({ status, idx }: { status: SubStatus; idx: number }) {
  if (status === "done")
    return <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--success-bg,rgba(26,127,55,0.10))] text-success"><CheckCircle2 className="h-3 w-3" /></span>;
  if (status === "failed")
    return <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[rgba(191,135,0,0.10)] text-running"><XCircle className="h-3 w-3" /></span>;
  if (status === "running")
    return <span className="mt-px h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-running border-t-transparent" />;
  return <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full border border-dashed border-border-strong font-mono text-[11px] text-text-3">{idx}</span>;
}

function AgentDot({ state }: { state: "pending" | "running" | "done" }) {
  const cls = state === "done" ? "bg-success" : state === "running" ? "bg-running animate-pulse shadow-[0_0_0_4px_rgba(191,135,0,0.10)]" : "bg-text-3 opacity-50";
  return <span className={`h-2 w-2 shrink-0 rounded-full ${cls}`} />;
}

/* ── 空状态（沿用 Phase 1）────────────────────────────────── */
function EmptyState({ query, setQuery, onStart }: {
  query: string; setQuery: (v: string) => void; onStart: (q: string) => void;
}) {
  return (
    <>
      <div className="mx-auto mb-12 mt-8 max-w-[720px] text-center">
        <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-accent to-critic text-[28px] font-bold text-white">D</div>
        <h1 className="mb-2.5 text-[28px] font-bold tracking-tight">让 Agent 帮你做一次真正的深度研究</h1>
        <p className="mb-8 text-[15px] text-text-2">多 sub-agent 协作 · 拆解并行检索 · 综合带引用</p>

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

function Section({ icon, title, count, children }: { icon: ReactNode; title: string; count?: string; children: ReactNode }) {
  return (
    <div className="mb-7">
      <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-3">
        <span className="text-text-2">{icon}</span>
        {title}
        {count && <span className="ml-auto font-mono font-normal normal-case tracking-normal text-text-2">{count}</span>}
      </div>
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
