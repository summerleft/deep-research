#!/usr/bin/env bash
# Phase 1 机器化验收（TD §4.2）。从仓库根运行：bash scripts/verify-phase-1.sh
# 前置：① make up-infra 三服务已起 ② .env 填了真实 DEEPSEEK_API_KEY/TAVILY_API_KEY
#       ③ backend/frontend 已 pnpm install。脚本会自行起 backend（若未运行），结束时清理。
set -uo pipefail

PORT="$(grep -E '^BACKEND_PORT=' .env 2>/dev/null | cut -d= -f2)"; PORT="${PORT:-3001}"
BASE="http://localhost:${PORT}"
SSE_OUT=/tmp/verify-phase1-sse.txt
BPID=""

pass=0; fail=0
step() {
  local name="$1"; shift
  printf "▶ %-18s ... " "$name"
  if "$@" >/tmp/verify.last 2>&1; then
    echo "✓"; pass=$((pass+1))
  else
    echo "✗"; fail=$((fail+1))
    echo "  --- output ---"; sed 's/^/  /' /tmp/verify.last
  fi
}

cleanup() { [ -n "${BPID}" ] && kill "${BPID}" 2>/dev/null || true; }
trap cleanup EXIT

# 若 backend 未运行则起一个（共用 .env，cwd=backend → 读 ../.env）
ensure_backend() {
  if curl -fsS "${BASE}/healthz" >/dev/null 2>&1; then return 0; fi
  pnpm -C backend exec tsx src/index.ts >/tmp/verify-phase1-backend.log 2>&1 &
  BPID=$!
  for _ in $(seq 1 25); do
    sleep 1
    curl -fsS "${BASE}/healthz" >/dev/null 2>&1 && return 0
  done
  echo "backend 起不来，日志："; cat /tmp/verify-phase1-backend.log; return 1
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

check_e2e_stream() {
  curl -sS -N --max-time 150 -X POST "${BASE}/api/research" \
    -H 'content-type: application/json' -d '{"query":"What is DeepSeek V4?"}' >"${SSE_OUT}" || return 1
  local t s d e
  t="$(grep -c '"type":"text"'   "${SSE_OUT}" || true)"
  s="$(grep -c '"type":"source"' "${SSE_OUT}" || true)"
  d="$(grep -c '"type":"done"'   "${SSE_OUT}" || true)"
  e="$(grep -c '"type":"error"'  "${SSE_OUT}" || true)"
  echo "text=${t} source=${s} done=${d} error=${e}"
  [ "${t}" -ge 1 ] && [ "${s}" -ge 3 ] && [ "${d}" -ge 1 ] && [ "${e}" -eq 0 ]
}

check_error_shape() {
  local out
  out="$(curl -sS -N --max-time 20 -X POST "${BASE}/api/research" \
    -H 'content-type: application/json' -d '{"query":""}')"
  echo "${out}"
  echo "${out}" | grep -q '"type":"error"' && echo "${out}" | grep -q '"suggested_action":"[^"]'
}

check_litellm_routed() {
  test -f backend/logs/llm.log || { echo "llm.log 不存在（先跑 e2e）"; return 1; }
  grep -qi litellm backend/logs/llm.log && ! grep -q 'api.deepseek.com' backend/logs/llm.log
}

check_no_direct_fetch() {
  ! grep -rEn "[^a-zA-Z_]fetch\(" frontend/src/app frontend/src/components
}

check_prompt_log() {
  test -s tmp/prompts/phase-1-pipeline-hello-world.md
}

echo "Phase 1 verify · backend=${BASE}"
step "infra-up"        check_infra_up
step "backend-ready"   ensure_backend
step "healthz"         check_healthz
step "e2e-stream"      check_e2e_stream
step "error-shape"     check_error_shape
step "litellm-routed"  check_litellm_routed
step "no-direct-fetch" check_no_direct_fetch
step "prompt-log"      check_prompt_log

echo "==========================================="
echo "  Phase 1 · passed: ${pass} · failed: ${fail}"
[ "${fail}" -eq 0 ] || exit 1
