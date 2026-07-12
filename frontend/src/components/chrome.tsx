"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export function AppHeader() {
  return (
    <header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-3">
      <div className="flex items-center gap-2.5 font-semibold">
        <div className="grid h-6 w-6 place-items-center rounded-md bg-gradient-to-br from-accent to-critic text-[13px] font-bold text-white">D</div>
        <span>DeepResearch</span>
        <span className="ml-0.5 text-xs font-normal text-text-3">· Phase 3</span>
      </div>
      <ThemeToggle />
    </header>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const saved = (localStorage.getItem("dr-theme") as "light" | "dark" | null) ?? "light";
    setTheme(saved);
    document.documentElement.setAttribute("data-theme", saved);
  }, []);
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("dr-theme", next);
  }
  return (
    <Button variant="ghost" size="sm" onClick={toggle} aria-label="切换主题">
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
