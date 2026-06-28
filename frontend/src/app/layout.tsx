import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

export const metadata: Metadata = {
  title: "DeepResearch",
  description: "多 Agent 深度研究系统 — 拆解 · 并行检索 · 对抗质疑 · 带引用",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // data-theme 默认 light；ThemeToggle 在客户端按 localStorage 调整（TD §5.7）
  return (
    <html lang="zh-CN" data-theme="light">
      <body className={`${inter.variable} ${jetbrainsMono.variable} font-sans`}>{children}</body>
    </html>
  );
}
