import { ProcessPanel } from "@/components/research/ProcessPanel";
import { AnswerPanel } from "@/components/research/AnswerPanel";
import type { Source, SubState, Critique, CriticSettled } from "@/lib/ui-types";

// 研究中 / 已完成：两栏 —— 左「编排过程」可视化，右「答案 + 引用」。
export function ResearchView(props: {
  query: string; answer: string; sources: Source[]; subs: SubState[];
  critiques: Critique[]; version: number; reviewing: boolean; revising: boolean;
  settled: CriticSettled | null; running: boolean; error: string | null; onReset: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <ProcessPanel
        subs={props.subs} critiques={props.critiques} reviewing={props.reviewing} settled={props.settled}
        answer={props.answer} running={props.running} onReset={props.onReset}
      />
      <AnswerPanel
        query={props.query} answer={props.answer} sources={props.sources}
        version={props.version} revising={props.revising} running={props.running} error={props.error}
      />
    </div>
  );
}
