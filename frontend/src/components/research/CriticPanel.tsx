import { Loader2, ShieldAlert } from "lucide-react";
import { Section } from "@/components/primitives";
import type { Critique, CriticSettled } from "@/lib/ui-types";

// R2 · critic-actor 可见化（R5 视觉对齐 ui-design：所有 round 收进一张紫卡片，虚线分隔）。
// reviewing=true 时（哪怕 critiques 还空）也出「审阅中」；settled 一旦有值面板永不消失。
const CARD_BORDER = "border-[color-mix(in_srgb,var(--critic)_22%,transparent)]";
const DIVIDER = "border-[color-mix(in_srgb,var(--critic)_18%,transparent)]";

export function CriticPanel({ critiques, reviewing, settled }: {
  critiques: Critique[]; reviewing: boolean; settled: CriticSettled | null;
}) {
  if (critiques.length === 0 && !reviewing && !settled) return null; // 还没进入审阅阶段
  return (
    <Section icon={<ShieldAlert className="h-3.5 w-3.5" />} title="对抗审阅 (critic)">
      <div className={`rounded-[10px] border bg-critic-bg p-3.5 ${CARD_BORDER}`}>
        {critiques.map((c, i) => (
          <div key={c.iteration} className={i < critiques.length - 1 ? `mb-3 border-b border-dashed pb-3 ${DIVIDER}` : ""}>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-critic">第 {c.iteration} 轮审阅</span>
              <span className={`font-mono text-[11px] font-medium ${c.confidence >= 0.8 ? "text-success" : "text-critic"}`}>
                confidence {c.confidence.toFixed(2)}
              </span>
            </div>
            {c.weak_claims.length === 0 ? (
              <div className="text-[12px] font-medium text-success">无实质弱点，通过 ✓</div>
            ) : (
              <ul className="space-y-1">
                {c.weak_claims.map((w, j) => (
                  <li key={j} className="text-[12px] leading-snug">
                    <span className="font-semibold text-critic">✎ {w.claim}</span>
                    <span className="text-text-2"> — {w.why_weak}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {reviewing && (
          <div className="mt-2.5 inline-flex items-center gap-2 rounded-full border border-dashed border-critic px-3 py-1.5 text-[12px] font-medium text-critic">
            <Loader2 className="h-3 w-3 animate-spin" />critic 正在审阅第 {critiques.length + 1} 轮…
          </div>
        )}
        {settled && <SettledBanner settled={settled} />}
      </div>
    </Section>
  );
}

function SettledBanner({ settled }: { settled: CriticSettled }) {
  const conf = settled.confidence !== undefined ? ` · confidence ${settled.confidence.toFixed(2)}` : "";
  const v = {
    converged: { cls: "border-success bg-success-bg text-success", text: `✅ 审阅通过 · 已采纳此稿${conf}` },
    max_rounds: { cls: "border-running bg-running-bg text-running", text: `⚠ 已达审阅上限 · 采用最后一版${conf}` },
    degraded: { cls: "border-border-strong bg-bg-elevated text-text-2", text: "○ 本轮审阅未完成（降级）· 采用当前稿" },
  }[settled.reason];
  return <div className={`mt-2.5 rounded-lg border px-3 py-2 text-[12px] font-medium ${v.cls}`}>{v.text}</div>;
}
