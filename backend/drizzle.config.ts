// drizzle-kit 配置：从 src/db/schema.ts 生成 SQL 迁移到 drizzle/。
// 生成：pnpm drizzle-kit generate  |  应用：pnpm drizzle-kit migrate
import { defineConfig } from 'drizzle-kit';
import { env } from './src/env.js';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: env.databaseUrl },
});
