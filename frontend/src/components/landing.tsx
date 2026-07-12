"use client";
import { ArrowRight, Bookmark, Cpu, History, Lightbulb, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Section, SectionTitle, Placeholder } from "@/components/primitives";

const EXAMPLES = [
  { tag: "比较", q: "对比 React 19 和 Vue 3.5 的服务端组件机制" },
  { tag: "综述", q: "2026 年 RAG 优化的最新方法" },
  { tag: "时效", q: "上周关于 AI Agent 评测的关键论文" },
];

export function LandingView({ query, setQuery, onStart, onReset }: {
  query: string; setQuery: (v: string) => void; onStart: (q: string) => void; onReset: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1">
      <LandingSidebar onReset={onReset} />
      <main className="min-w-0 flex-1 overflow-y-auto px-6 py-8 md:px-12">
        <QueryForm query={query} setQuery={setQuery} onStart={onStart} />
        <ExampleGrid onStart={onStart} />
      </main>
    </div>
  );
}

function LandingSidebar({ onReset }: { onReset: () => void }) {
  return (
    <aside className="hidden w-[280px] shrink-0 overflow-y-auto border-r border-border bg-[var(--pane-left-bg)] p-6 md:block">
      <Button onClick={onReset} className="mb-6 w-full bg-gradient-to-br from-accent to-critic">
        <Plus className="h-3.5 w-3.5" />新建研究
      </Button>
      <Section icon={<History className="h-3.5 w-3.5" />} title="最近">
        <Placeholder>研究历史将在后续版本持久化（Phase 3）。</Placeholder>
      </Section>
      <Section icon={<Bookmark className="h-3.5 w-3.5" />} title="已收藏">
        <Placeholder>收藏喜欢的研究，未来可一键复跑。</Placeholder>
      </Section>
    </aside>
  );
}

function QueryForm({ query, setQuery, onStart }: {
  query: string; setQuery: (v: string) => void; onStart: (q: string) => void;
}) {
  return (
    <div className="mx-auto mb-12 mt-8 max-w-[720px]">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-accent to-critic text-[28px] font-bold text-white">D</div>
        <h1 className="mb-2.5 text-[28px] font-bold tracking-tight">让 Agent 帮你做一次真正的深度研究</h1>
        <p className="text-[15px] text-text-2">多 sub-agent 协作 · 拆解并行检索 · 综合带引用</p>
      </div>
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
  );
}

function ExampleGrid({ onStart }: { onStart: (q: string) => void }) {
  return (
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
  );
}
