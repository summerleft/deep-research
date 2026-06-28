import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DeepResearch",
  description: "多 Agent 深度研究系统 — 拆解 · 并行检索 · 对抗质疑 · 带引用",
};

// 显式 viewport：width=device-width / initial-scale=1，确保内容按 1:1 渲染（不被缩放）
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // data-theme 默认 light；ThemeToggle 在客户端按 localStorage 调整（TD §5.7）
  // 字体走系统栈（不用 next/font/google，避免 dev 期拉 Google Fonts 失败）
  return (
    <html lang="zh-CN" data-theme="light">
      <body className="font-sans">{children}</body>
    </html>
  );
}
