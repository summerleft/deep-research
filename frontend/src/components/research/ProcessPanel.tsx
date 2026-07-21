import { Cpu, GitBranch, Plus } from "lucide-react";
import { Section } from "@/components/primitives";
import { PlanSection } from "@/components/research/PlanSection";
import { CriticPanel } from "@/components/research/CriticPanel";
import { CostPanel } from "@/components/research/CostPanel";
import type { SubState, Critique, CriticSettled, CostState } from "@/lib/ui-types";

export function ProcessPanel({ subs, critiques, reviewing, settled, cost, answer, running, onReset }: {
  subs: SubState[]; critiques: Critique[]; reviewing: boolean; settled: CriticSettled | null;
  cost: CostState; answer: string; running: boolean; onReset: () => void;
}) {
  return (
    <aside className="w-full shrink-0 overflow-y-auto border-b border-border bg-[var(--pane-left-bg)] p-5 md:w-[380px] md:border-b-0 md:border-r">
      <div className="mb-5 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-3">
          <GitBranch className="h-3.5 w-3.5" />编排过程
        </span>
        <button onClick={onReset} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-text-2 hover:bg-bg-hover hover:text-text-1">
          <Plus className="h-3.5 w-3.5" />新建
        </button>
      </div>
      <PlanSection subs={subs} running={running} />
      <SynthSection subs={subs} answer={answer} running={running} />
      <CriticPanel critiques={critiques} reviewing={reviewing} settled={settled} />
      <CostPanel cost={cost} />
    </aside>
  );
}

function SynthSection({ subs, answer, running }: { subs: SubState[]; answer: string; running: boolean }) {
  const doneCount = subs.filter((s) => s.status === "done" || s.status === "failed").length;
  const state = running ? (doneCount === subs.length && subs.length > 0 ? "running" : "pending") : answer ? "done" : "pending";
  return (
    <Section icon={<Cpu className="h-3.5 w-3.5" />} title="综合">
      <div className="flex items-center gap-3 rounded-md px-2.5 py-2">
        <AgentDot state={state} />
        <span className="flex-1 text-[13px]">Synthesizer</span>
        <span className="font-mono text-[11px] text-text-2">
          {answer ? `${answer.length} 字` : running ? "待所有检索完成" : "—"}
        </span>
      </div>
    </Section>
  );
}

function AgentDot({ state }: { state: "pending" | "running" | "done" }) {
  const cls =
    state === "done" ? "bg-success"
    : state === "running" ? "bg-running animate-pulse shadow-[0_0_0_4px_rgba(191,135,0,0.10)]"
    : "bg-text-3 opacity-50";
  return <span className={`h-2 w-2 shrink-0 rounded-full ${cls}`} />;
}
