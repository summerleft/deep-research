import type { ReactNode } from "react";
import { CheckCircle2, Cpu, Link2, Loader2, ShieldAlert } from "lucide-react";
import type { Source } from "@/lib/ui-types";

export function AnswerHeader({ query, sources, version, running, error }: {
  query: string; sources: Source[]; version: number; running: boolean; error: string | null;
}) {
  return (
    <div className="mb-6 border-b border-border pb-4">
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-text-3">研究问题</div>
      <h1 className="text-xl font-semibold">{query}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
        {running ? (
          <Badge className="bg-accent-bg text-accent"><Loader2 className="h-3.5 w-3.5 animate-spin" />研究中…（多 agent 编排）</Badge>
        ) : (
          !error && <Badge className="bg-[var(--success-bg,rgba(26,127,55,0.10))] text-success"><CheckCircle2 className="h-3.5 w-3.5" />已完成</Badge>
        )}
        <span className="inline-flex items-center gap-1.5 text-text-2"><Cpu className="h-3.5 w-3.5" />DeepSeek V4</span>
        {version > 1 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-critic px-3 py-1 font-medium text-critic">
            <ShieldAlert className="h-3.5 w-3.5" />第 {version} 版{running ? " · 修订中…" : " · 已按审阅意见修订"}
          </span>
        )}
        {sources.length > 0 && (
          <span className="inline-flex items-center gap-1.5 text-text-2"><Link2 className="h-3.5 w-3.5" />{sources.length} 来源</span>
        )}
      </div>
    </div>
  );
}

function Badge({ className, children }: { className: string; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 font-medium ${className}`}>{children}</span>;
}
