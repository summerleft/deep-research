# DeepResearch · 开发命令入口
.DEFAULT_GOAL := help

.PHONY: help up-infra down-infra restart-infra logs-infra ps verify-1

help: ## 列出可用命令
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

up-infra: ## 启动 postgres / redis / litellm 三个服务
	docker compose up -d

down-infra: ## 停止并移除三服务
	docker compose down

restart-infra: ## 重启三服务
	docker compose down && docker compose up -d

logs-infra: ## 跟随三服务日志
	docker compose logs -f

ps: ## 查看三服务状态
	docker compose ps

verify-1: ## 跑 Phase 1 验收脚本
	bash scripts/verify-phase-1.sh
