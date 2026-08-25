#!/usr/bin/env bash
# 一键重启：停止现有服务 → 重新启动（等价于 bin/stop.sh && bin/start.sh）
# 支持透传参数，如：PORT=8080 bin/restart.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "==> 停止现有服务"
"$ROOT/bin/stop.sh"

# 端口释放需要一点时间，避免新进程启动时端口仍被占用
sleep 1

echo ""
echo "==> 重新启动"
exec "$ROOT/bin/start.sh"
