"use client";

import { useResearch } from "@/hooks/useResearch";
import { AppHeader } from "@/components/chrome";
import { LandingView } from "@/components/landing";
import { ResearchView } from "@/components/research/ResearchView";

export default function Home() {
  const r = useResearch();
  return (
    <div className="flex h-screen flex-col">
      <AppHeader />
      {!r.started ? (
        <LandingView query={r.query} setQuery={r.setQuery} onStart={r.start} onReset={r.reset} />
      ) : (
        <ResearchView {...r} onReset={r.reset} />
      )}
    </div>
  );
}
