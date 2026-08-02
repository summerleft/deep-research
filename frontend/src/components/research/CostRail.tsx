import { DollarSign, BarChart3 } from "lucide-react";
import type { CostState } from "@/lib/ui-types";

// R5 · 前端右侧栏：实时 cost（累计 / tokens / 调用 + 各 role 成本条形图）+ 运行统计。
// 数据来自 cost_update 累加（reducer）。视觉对齐 ui-design 的 .pane-right-rail / .cost-* 。
const ROLE_LABEL: Record<string, string> = {
  planner: "规划", searcher: "检索", synthesizer: "综合", critic: "审阅", unknown: "其他",
};

export function CostRail({ cost, sourceCount, running }: {
  cost: CostState; sourceCount: number; running: boolean;
}) {
  const roles = Object.entries(cost.byRole).sort((a, b) => b[1].costUsd - a[1].costUsd);
  const maxCost = Math.max(...roles.map(([, r]) => r.costUsd), 1e-9);
  return (
    <aside className="hidden w-[240px] shrink-0 overflow-y-auto border-l border-border bg-pane-rail-bg px-5 py-6 min-[1280px]:block">
      <RailTitle icon={<DollarSign className="h-3.5 w-3.5" />}>本次成本</RailTitle>
      {cost.totalCalls === 0 ? (
        <p className="mb-7 text-xs italic text-text-3">{running ? "等待首次调用回流…" : "—"}</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-1.5">
            <CostStat label="cost" value={`$${cost.totalCostUsd.toFixed(3)}`} accent />
            <CostStat label="tokens" value={fmtTokens(cost.totalInputTokens + cost.totalOutputTokens)} />
            <CostStat label="调用" value={String(cost.totalCalls)} />
          </div>
          <div className="mb-7 flex flex-col gap-2.5">
            {roles.map(([role, r]) => (
              <div key={role}>
                <div className="mb-1 flex items-baseline justify-between">
                  <span className="text-xs text-text-1">
                    {ROLE_LABEL[role] ?? role}<span className="ml-0.5 font-mono text-[11px] text-text-2">×{r.calls}</span>
                  </span>
                  <span className="font-mono text-xs text-text-1">${r.costUsd.toFixed(4)}</span>
                </div>
                <div className="h-[3px] overflow-hidden rounded-sm bg-bg-hover">
                  <div className="h-full rounded-sm bg-accent" style={{ width: `${(r.costUsd / maxCost) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <RailTitle icon={<BarChart3 className="h-3.5 w-3.5" />}>运行统计</RailTitle>
      <div className="grid gap-2">
        <RailStat label="引用数" value={String(sourceCount)} />
        <RailStat label="状态" value={running ? "研究中" : "已完成"} />
      </div>
    </aside>
  );
}

function RailTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-3">
      <span className="text-text-2">{icon}</span>{children}
    </div>
  );
}

function CostStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-bg-elevated px-1 py-2 text-center">
      <div className={`text-[13px] font-semibold ${accent ? "text-accent" : "text-text-1"} font-mono`}>{value}</div>
      <div className="mt-0.5 text-[9px] text-text-2">{label}</div>
    </div>
  );
}

function RailStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between rounded-md border border-border bg-bg-elevated px-3 py-2">
      <span className="text-[11px] text-text-2">{label}</span>
      <span className="font-mono text-xs text-text-1">{value}</span>
    </div>
  );
}

function fmtTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}
