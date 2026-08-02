import { AlertTriangle, Link2, Loader2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AnswerHeader } from "@/components/research/AnswerHeader";
import { SectionTitle } from "@/components/primitives";
import type { Source } from "@/lib/ui-types";

export function AnswerPanel({ query, answer, sources, version, revising, note, running, error }: {
  query: string; answer: string; sources: Source[];
  version: number; revising: boolean; note: { level: "partial" | "failed"; text: string } | null;
  running: boolean; error: string | null;
}) {
  return (
    <main className="min-w-0 flex-1 overflow-y-auto px-6 py-8 md:px-10">
      <div className="mx-auto max-w-[740px]">
        <AnswerHeader query={query} sources={sources} version={version} running={running} error={error} />
        {error && <ErrorNote message={error} />}
        <AnswerBody answer={answer} revising={revising} running={running} error={error} />
        {note && <CompletenessNote note={note} />}
        <SourceList sources={sources} />
      </div>
    </main>
  );
}

// 完整性批注：独立于正文的系统提示块（R5 视觉对齐 ui-design .completeness-note）。
// 语义上不属于综合稿，故单独渲染。partial/failed 都用 running 底色（黄），与正文 markdown 明显区隔。
function CompletenessNote({ note }: { note: { level: "partial" | "failed"; text: string } }) {
  return (
    <div className="mt-6 flex items-start gap-2.5 rounded-lg border border-running bg-running-bg p-3 text-[13px] leading-relaxed text-text-1">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-running" />
      <div><strong className="font-semibold text-running">完整性说明：</strong>{note.text}</div>
    </div>
  );
}

// Bug2：改稿静默窗口罩蒙层；此时旧稿 answer 仍在（reducer 不清空），故 !answer 占位永不误显。
function AnswerBody({ answer, revising, running, error }: {
  answer: string; revising: boolean; running: boolean; error: string | null;
}) {
  return (
    <div className="relative">
      {revising && <RevisingMask />}
      <div className="prose max-w-none">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
        {running && answer && !revising && <span className="ml-0.5 inline-block h-4 w-[2px] animate-pulse bg-accent align-middle" />}
      </div>
      {!answer && !error && (
        <p className="text-text-2">{running ? "Sub-agent 检索中，综合稿将在检索完成后流式生成…" : "正在启动…"}</p>
      )}
    </div>
  );
}

function RevisingMask() {
  return (
    <div className="absolute inset-0 z-10 flex justify-center bg-[color-mix(in_srgb,var(--bg)_72%,transparent)] pt-10 backdrop-blur-[1px]">
      <span className="inline-flex h-fit items-center gap-2 rounded-full border border-critic bg-bg-elevated px-3.5 py-1.5 text-xs font-medium text-critic shadow-sm">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />正按审阅意见改稿中…
      </span>
    </div>
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <div className="mb-6 flex items-start gap-2 rounded-lg border border-running bg-[rgba(191,135,0,0.08)] p-3 text-sm">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-running" />
      <div><b>出错了：</b>{message}</div>
    </div>
  );
}

function SourceList({ sources }: { sources: Source[] }) {
  if (sources.length === 0) return null;
  return (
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
  );
}
