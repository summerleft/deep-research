#!/usr/bin/env bash
# Phase 2 机器化验收（TD §4.3）。从仓库根运行：bash scripts/verify-phase-2.sh
# 前置：① make up-infra 三服务已起 ② .env 填了真实 DEEPSEEK_API_KEY/TAVILY_API_KEY
#       ③ backend 已 pnpm install。脚本会自行起 backend（若未运行），结束时清理。
# 注：cross-provider-json 需 ANTHROPIC_API_KEY（10/10 = DeepSeek 5 + Claude 5）；缺 key 时该 step 会如实失败。
set -uo pipefail

PORT="$(grep -E '^BACKEND_PORT=' .env 2>/dev/null | cut -d= -f2)"; PORT="${PORT:-3001}"
BASE="http://localhost:${PORT}"
SSE_OUT=/tmp/verify-phase2-sse.txt
BPID=""

pass=0; fail=0
step() {
  local name="$1"; shift
  printf "▶ %-20s ... " "$name"
  if "$@" >/tmp/verify.last 2>&1; then
    echo "✓"; pass=$((pass+1))
  else
    echo "✗"; fail=$((fail+1))
    echo "  --- output ---"; sed 's/^/  /' /tmp/verify.last
  fi
}

cleanup() { [ -n "${BPID}" ] && kill "${BPID}" 2>/dev/null || true; }
trap cleanup EXIT

ensure_backend() {
  if curl -fsS "${BASE}/healthz" >/dev/null 2>&1; then return 0; fi
  pnpm -C backend exec tsx src/index.ts >/tmp/verify-phase2-backend.log 2>&1 &
  BPID=$!
  for _ in $(seq 1 25); do
    sleep 1
    curl -fsS "${BASE}/healthz" >/dev/null 2>&1 && return 0
  done
  echo "backend 起不来，日志："; cat /tmp/verify-phase2-backend.log; return 1
}

check_infra_up() {
  local svc state
  for svc in litellm postgres redis; do
    state="$(docker compose ps --format json | jq -r "select(.Service==\"${svc}\") | .State")"
    [ "${state}" = "running" ] || { echo "service ${svc} state=${state:-<missing>}"; return 1; }
  done
}

check_healthz() {
  curl -fsS "${BASE}/healthz" | grep -q '"ok":true'
}

# 捕获一次多 agent 编排的完整 SSE（复杂对比类 query → planner 拆多子问题）
capture_e2e() {
  curl -sS -N --max-time 300 -X POST "${BASE}/api/research" \
    -H 'content-type: application/json' \
    -d '{"query":"对比 React 19 和 Vue 3.5 的服务端组件机制"}' >"${SSE_OUT}" || return 1
  test -s "${SSE_OUT}"
}

# plan-decomposition + citation-link：解析捕获的 SSE 断言全部不变量
check_pipeline() {
  pnpm -C backend exec tsx scripts/check-sse.ts "${SSE_OUT}"
}

check_retry_on_bad_json() {
  local out
  out="$(pnpm -C backend exec tsx scripts/force-bad-json.ts 2>&1)"
  echo "${out}"
  echo "${out}" | grep -qi 'retry' && echo "${out}" | grep -q 'success: true'
}

check_partial_failure() {
  pnpm -C backend exec tsx scripts/mock-subagent-fail.ts
}

check_cross_provider_json() {
  pnpm -C backend exec tsx scripts/test-planner-json.ts
}

check_prompt_log() {
  test -s tmp/prompts/phase-2-multi-agent-orchestration.md
}

echo "Phase 2 verify · backend=${BASE}"
step "infra-up"          check_infra_up
step "backend-ready"     ensure_backend
step "healthz"           check_healthz
step "capture-e2e"       capture_e2e
step "plan-decomposition" check_pipeline
step "retry-on-bad-json" check_retry_on_bad_json
step "partial-failure"   check_partial_failure
step "cross-provider-json" check_cross_provider_json
step "prompt-log"        check_prompt_log

echo "==========================================="
echo "  Phase 2 · passed: ${pass} · failed: ${fail}"
[ "${fail}" -eq 0 ] || exit 1
