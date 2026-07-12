import { CheckCircle2, Cpu, GitBranch, Search, XCircle } from "lucide-react";
import { Section, Placeholder } from "@/components/primitives";
import type { SubState, SubStatus } from "@/lib/ui-types";

export function PlanSection({ subs, running }: { subs: SubState[]; running: boolean }) {
  const doneCount = subs.filter((s) => s.status === "done" || s.status === "failed").length;
  return (
    <Section
      icon={<GitBranch className="h-3.5 w-3.5" />}
      title="问题拆解"
      count={subs.length > 0 ? `${doneCount}/${subs.length}` : undefined}
    >
      {subs.length === 0 ? (
        <Placeholder>{running ? "Planner 正在拆解子问题…" : "等待拆解…"}</Placeholder>
      ) : (
        <ul className="space-y-1.5">{subs.map((s, i) => <PlanItem key={s.q.id} idx={i + 1} sub={s} />)}</ul>
      )}
    </Section>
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
