-- R3 · 给 LiteLLM 建独立库（与 app 的 deepresearch 库隔离）。
-- 为什么隔离：LiteLLM 用 Prisma 管迁移，首启会把「DB 现有表」与它自己 schema 对账，
-- 曾把我们建在同一 schema 的 llm_calls 表当「多余表」DROP 掉。独立库 = 各管各迁移，零冲突。
-- 注：/docker-entrypoint-initdb.d/ 下的脚本仅在 **pgdata 空卷首次初始化** 时执行一次；
-- 已有卷需手动 `CREATE DATABASE litellm;`（本仓库现有卷已手动建过）。
CREATE DATABASE litellm;
