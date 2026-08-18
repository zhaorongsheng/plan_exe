#!/usr/bin/env bash
# 一键停止：终止后端进程及其派生的 agent（claude）子进程
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_FILE="$ROOT/.server.pid"

stopped=0

if [[ -f "$PID_FILE" ]]; then
  PID="$(cat "$PID_FILE")"
  if kill -0 "$PID" 2>/dev/null; then
    echo "==> 停止后端 (PID $PID) 及其子进程"
    # 先杀整个进程组下的子进程（node/tsx 会派生 claude pty）
    pkill -TERM -P "$PID" 2>/dev/null || true
    kill -TERM "$PID" 2>/dev/null || true
    sleep 1
    kill -0 "$PID" 2>/dev/null && kill -KILL "$PID" 2>/dev/null || true
    stopped=1
  fi
  rm -f "$PID_FILE"
fi

# 兜底：清理可能残留的进程
pkill -f "tsx src/index.ts" 2>/dev/null && stopped=1 || true
pkill -f "tsx watch src/index.ts" 2>/dev/null && stopped=1 || true

if [[ "$stopped" -eq 1 ]]; then
  echo "已停止 ✅"
else
  echo "没有检测到运行中的服务"
fi
