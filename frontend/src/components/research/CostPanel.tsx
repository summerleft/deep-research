import { Coins } from "lucide-react";
import { Section } from "@/components/primitives";
import type { CostState } from "@/lib/ui-types";

// R4 · cost 实时面板：累计 cost（精确到 0.001 USD）+ 累计 tokens + 各 role 成本分布条。
// 数据来自 cost_update 事件累加（reducer），callback 完成一次调用推一条，数字一跳一跳往上加。
const ROLE_LABEL: Record<string, string> = {
  planner: "规划", searcher: "检索", synthesizer: "综合", critic: "审阅", unknown: "其他",
};

export function CostPanel({ cost }: { cost: CostState }) {
  if (cost.totalCalls === 0) return null; // 还没有任何 cost 回流
  const roles = Object.entries(cost.byRole).sort((a, b) => b[1].costUsd - a[1].costUsd);
  const maxCost = Math.max(...roles.map(([, r]) => r.costUsd), 1e-9);
  return (
    <Section icon={<Coins className="h-3.5 w-3.5" />} title="成本 (实时)">
      <div className="mb-3 grid grid-cols-3 gap-2">
        <Stat label="累计 cost" value={`$${cost.totalCostUsd.toFixed(3)}`} accent />
        <Stat label="tokens" value={fmtTokens(cost.totalInputTokens + cost.totalOutputTokens)} />
        <Stat label="调用" value={String(cost.totalCalls)} />
      </div>
      <ul className="space-y-1.5">
        {roles.map(([role, r]) => (
          <li key={role}>
            <div className="mb-0.5 flex items-center justify-between text-[11px]">
              <span className="text-text-2">{ROLE_LABEL[role] ?? role}<span className="ml-1 font-mono text-text-3">×{r.calls}</span></span>
              <span className="font-mono text-text-2">${r.costUsd.toFixed(4)}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-bg-hover">
              <div className="h-full rounded-full bg-accent" style={{ width: `${(r.costUsd / maxCost) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-bg-elevated p-2">
      <div className="text-[10px] uppercase tracking-wide text-text-3">{label}</div>
      <div className={`font-mono text-[13px] font-semibold ${accent ? "text-accent" : "text-text-1"}`}>{value}</div>
    </div>
  );
}

function fmtTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}
