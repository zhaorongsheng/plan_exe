#!/usr/bin/env bash
# 一键启动（单端口模式）：安装依赖 → 构建前端 → 后台启动后端并托管页面
# 页面 / API / 终端 WS 全在同一端口（默认 3001）
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PORT="${PORT:-3001}"
PID_FILE="$ROOT/.server.pid"
LOG_FILE="$ROOT/server.log"

# 若已在运行则先提示
if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "服务已在运行 (PID $(cat "$PID_FILE"))。如需重启请先执行 bin/stop.sh"
  exit 1
fi

echo "==> 检查依赖"
[[ -d server/node_modules ]] || (echo "  安装后端依赖..." && cd server && npm install && cd "$ROOT")
[[ -d web/node_modules ]]    || (echo "  安装前端依赖..." && cd web && npm install && cd "$ROOT")

echo "==> 构建前端产物 (web/dist)"
(cd web && npm run build)

echo "==> 启动后端 (端口 $PORT)"
cd server
PORT="$PORT" nohup npm start > "$LOG_FILE" 2>&1 &
echo $! > "$PID_FILE"
cd "$ROOT"

# 等待端口就绪
echo -n "==> 等待服务就绪"
for _ in $(seq 1 30); do
  if curl -s "http://localhost:$PORT/api/health" >/dev/null 2>&1; then
    echo " ✓"
    echo ""
    echo "已启动 ✅  打开: http://localhost:$PORT"
    echo "  PID:  $(cat "$PID_FILE")  (记录于 .server.pid)"
    echo "  日志: $LOG_FILE"
    echo "  停止: bin/stop.sh"
    exit 0
  fi
  echo -n "."
  sleep 0.5
done

echo ""
echo "启动超时，请查看日志: $LOG_FILE"
exit 1
