import { Loader2, ShieldAlert } from "lucide-react";
import { Section } from "@/components/primitives";
import type { Critique, CriticSettled } from "@/lib/ui-types";

// R2 · critic-actor 可见化。
// Bug1：审阅是一段纯 await 静默 gap，故 reviewing=true 时（哪怕 critiques 还空）也出「审阅中」条。
// 修复 B：settled 终态条 —— 只要进过审阅阶段（有意见 / 审阅中 / 已落定），面板就永不消失。
export function CriticPanel({ critiques, reviewing, settled }: {
  critiques: Critique[]; reviewing: boolean; settled: CriticSettled | null;
}) {
  if (critiques.length === 0 && !reviewing && !settled) return null; // 还没进入审阅阶段
  return (
    <Section icon={<ShieldAlert className="h-3.5 w-3.5" />} title="对抗审阅 (critic)">
      <ul className="space-y-2">{critiques.map((c) => <CritiqueCard key={c.iteration} c={c} />)}</ul>
      {reviewing && (
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-dashed border-critic px-3 py-2.5 text-[12px] text-critic">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />critic 正在审阅第 {critiques.length + 1} 轮…
        </div>
      )}
      {settled && <SettledBanner settled={settled} />}
    </Section>
  );
}

function SettledBanner({ settled }: { settled: CriticSettled }) {
  const conf = settled.confidence !== undefined ? ` · confidence ${settled.confidence.toFixed(2)}` : "";
  const v = {
    converged: { cls: "border-success text-success", text: `✅ 审阅通过 · 已采纳此稿${conf}` },
    max_rounds: { cls: "border-running text-running", text: `⚠ 已达审阅上限 · 采用最后一版${conf}` },
    degraded: { cls: "border-border-strong text-text-2", text: "○ 本轮审阅未完成（降级）· 采用当前稿" },
  }[settled.reason];
  return <div className={`mt-2 rounded-lg border px-3 py-2.5 text-[12px] font-medium ${v.cls}`}>{v.text}</div>;
}

function CritiqueCard({ c }: { c: Critique }) {
  return (
    <li className="rounded-lg border border-border bg-bg-elevated p-3">
      <div className="mb-2 flex items-center justify-between font-mono text-[11px]">
        <span className="text-text-2">第 {c.iteration} 轮审阅</span>
        <span className={c.confidence >= 0.8 ? "text-success" : "text-critic"}>confidence {c.confidence.toFixed(2)}</span>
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
  );
}
