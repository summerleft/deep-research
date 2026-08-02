import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// 前端纯逻辑单测（reducer 等）。@ 别名对齐 tsconfig paths。
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
