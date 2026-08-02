import { ProcessPanel } from "@/components/research/ProcessPanel";
import { AnswerPanel } from "@/components/research/AnswerPanel";
import { CostRail } from "@/components/research/CostRail";
import type { Source, SubState, Critique, CriticSettled, CostState } from "@/lib/ui-types";

// R5 · 三栏：左「编排过程」+ 中「答案 + 引用」+ 右「成本 (前端右侧栏)」。右栏 <1280px 隐藏。
export function ResearchView(props: {
  query: string; answer: string; sources: Source[]; subs: SubState[];
  critiques: Critique[]; version: number; reviewing: boolean; revising: boolean;
  settled: CriticSettled | null; cost: CostState;
  note: { level: "partial" | "failed"; text: string } | null;
  running: boolean; error: string | null; onReset: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <ProcessPanel
        subs={props.subs} critiques={props.critiques} reviewing={props.reviewing} settled={props.settled}
        answer={props.answer} running={props.running} onReset={props.onReset}
      />
      <AnswerPanel
        query={props.query} answer={props.answer} sources={props.sources}
        version={props.version} revising={props.revising} note={props.note} running={props.running} error={props.error}
      />
      <CostRail cost={props.cost} sourceCount={props.sources.length} running={props.running} />
    </div>
  );
}
