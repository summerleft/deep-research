import type { Config } from "tailwindcss";
import typography from "@tailwindcss/typography";

// 设计 tokens 全部走 CSS 变量（由 <html data-theme> 切换），不写死 hex（TD §5.10）。
const config: Config = {
  content: [
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "var(--bg)",
        "bg-elevated": "var(--bg-elevated)",
        "bg-hover": "var(--bg-hover)",
        border: "var(--border)",
        "border-strong": "var(--border-strong)",
        "text-1": "var(--text-1)",
        "text-2": "var(--text-2)",
        "text-3": "var(--text-3)",
        accent: "var(--accent)",
        "accent-bg": "var(--accent-bg)",
        running: "var(--running)",
        "running-bg": "var(--running-bg)",
        success: "var(--success)",
        "success-bg": "var(--success-bg)",
        critic: "var(--critic)",
        "critic-bg": "var(--critic-bg)",
        "pane-rail-bg": "var(--pane-rail-bg)",
      },
      fontFamily: {
        // Inter / JetBrains Mono 若本机已装则用，否则平滑回退系统字体（不依赖网络下载）
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
        mono: ['"JetBrains Mono"', '"SF Mono"', "ui-monospace", "Menlo", "Monaco", "monospace"],
      },
      // markdown 渲染：prose 配色全部映射到 data-theme 的 CSS 变量（明暗自动跟随）
      typography: {
        DEFAULT: {
          css: {
            "--tw-prose-body": "var(--text-1)",
            "--tw-prose-headings": "var(--text-1)",
            "--tw-prose-links": "var(--accent)",
            "--tw-prose-bold": "var(--text-1)",
            "--tw-prose-counters": "var(--text-2)",
            "--tw-prose-bullets": "var(--border-strong)",
            "--tw-prose-hr": "var(--border)",
            "--tw-prose-quotes": "var(--text-2)",
            "--tw-prose-quote-borders": "var(--border)",
            "--tw-prose-captions": "var(--text-2)",
            "--tw-prose-code": "var(--text-1)",
            "--tw-prose-pre-code": "var(--text-1)",
            "--tw-prose-pre-bg": "var(--bg-elevated)",
            "--tw-prose-th-borders": "var(--border)",
            "--tw-prose-td-borders": "var(--border)",
            maxWidth: "none",
          },
        },
      },
    },
  },
  plugins: [typography],
};
export default config;
