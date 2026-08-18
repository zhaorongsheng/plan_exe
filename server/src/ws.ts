import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'node:http';
import { db, type SessionRow, type ProjectRow } from './db.js';
import * as ptyManager from './ptyManager.js';

/**
 * WebSocket 协议（JSON 文本帧）：
 *   client -> server: { type: 'input', data } | { type: 'resize', cols, rows }
 *   server -> client: { type: 'output', data } | { type: 'exit', code } | { type: 'status', status } | { type: 'error', message }
 * 连接 URL: /ws?sessionId=<id>
 */
export function attachWebSocket(server: Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, url);
    });
  });

  wss.on('connection', (ws: WebSocket, _req: unknown, url: URL) => {
    const sessionId = Number(url.searchParams.get('sessionId'));
    if (!sessionId) {
      ws.send(JSON.stringify({ type: 'error', message: '缺少 sessionId' }));
      ws.close();
      return;
    }

    const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as
      | SessionRow
      | undefined;
    if (!session) {
      ws.send(JSON.stringify({ type: 'error', message: '会话不存在' }));
      ws.close();
      return;
    }

    // 若进程未运行，自动尝试启动（方便前端直接打开即用）
    if (!ptyManager.isRunning(sessionId)) {
      const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(session.project_id) as
        | ProjectRow
        | undefined;
      if (project) ptyManager.start(session, project);
    }

    const send = (obj: unknown) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
    };

    const unsubscribe = ptyManager.attach(sessionId, {
      onData: (data) => send({ type: 'output', data }),
      onExit: (code) => {
        send({ type: 'exit', code });
        // 进程退出后，本连接订阅的 pty 已销毁；关闭连接让前端显示“已断开”，
        // 并让前端在下次“启动”时重新建立 WS 附着到新进程。
        setTimeout(() => {
          if (ws.readyState === WebSocket.OPEN) ws.close();
        }, 50);
      },
    });

    if (!unsubscribe) {
      send({ type: 'error', message: '会话进程未运行' });
      send({ type: 'status', status: 'stopped' });
      return;
    }

    send({ type: 'status', status: 'running' });

    ws.on('message', (raw) => {
      let msg: { type?: string; data?: string; cols?: number; rows?: number };
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg.type === 'input' && typeof msg.data === 'string') {
        ptyManager.write(sessionId, msg.data);
      } else if (msg.type === 'resize' && msg.cols && msg.rows) {
        ptyManager.resize(sessionId, msg.cols, msg.rows);
      }
    });

    ws.on('close', () => {
      unsubscribe?.();
    });
  });
}
