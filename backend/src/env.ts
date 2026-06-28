// 加载仓库根 .env（docker compose 与 backend 共用同一份），并集中导出类型化 env。
// Node 22.6+ 提供 process.loadEnvFile；不引 dotenv 依赖。
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const rootEnvPath = resolve(process.cwd(), '../.env');
if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}

export const env = {
  backendPort: Number(process.env.BACKEND_PORT ?? 3001),
};
