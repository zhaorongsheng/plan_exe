#!/usr/bin/env bash
# 开发模式：同时启动后端 (tsx watch, :3001) 与前端 (vite, :5173)
# 前台运行，Ctrl-C 一并退出。页面访问 http://localhost:5173
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "==> 检查依赖"
[[ -d server/node_modules ]] || (cd server && npm install && cd "$ROOT")
[[ -d web/node_modules ]]    || (cd web && npm install && cd "$ROOT")

pids=()
cleanup() {
  echo ""
  echo "==> 停止开发服务"
  for p in "${pids[@]}"; do
    pkill -TERM -P "$p" 2>/dev/null || true
    kill -TERM "$p" 2>/dev/null || true
  done
}
trap cleanup EXIT INT TERM

echo "==> 启动后端 (:3001)"
(cd server && npm run dev) &
pids+=($!)

echo "==> 启动前端 (:5173)"
(cd web && npm run dev) &
pids+=($!)

echo ""
echo "开发模式已启动 ✅  打开: http://localhost:5173  (Ctrl-C 退出)"
wait
