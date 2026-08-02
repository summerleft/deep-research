import { defineConfig } from 'vitest/config';

// 只测「纯逻辑、确定性、不调 LLM」的单元。scripts/ 里那些真调 LLM 的烟测不进 vitest。
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
