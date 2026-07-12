import type { ReactNode } from "react";

// 跨栏共用的小型布局原语（左侧栏 + 落地页都用）。
export function Section({ icon, title, count, children }: {
  icon: ReactNode; title: string; count?: string; children: ReactNode;
}) {
  return (
    <div className="mb-7">
      <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-3">
        <span className="text-text-2">{icon}</span>
        {title}
        {count && <span className="ml-auto font-mono font-normal normal-case tracking-normal text-text-2">{count}</span>}
      </div>
      {children}
    </div>
  );
}

export function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-3">
      <span className="text-text-2">{icon}</span>
      {children}
    </div>
  );
}

export function Placeholder({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-border p-3.5 text-xs italic leading-relaxed text-text-3">
      {children}
    </p>
  );
}
