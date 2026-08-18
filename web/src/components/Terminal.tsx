import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import type { Session } from '../api';

interface Props {
  session: Session | null;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  restartTick: number;
}

export function Terminal({ session, fullscreen, onToggleFullscreen, restartTick }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [connState, setConnState] = useState<'connecting' | 'open' | 'closed'>('closed');

  useEffect(() => {
    if (!session || !containerRef.current) return;

    const term = new XTerm({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      theme: { background: '#1e1e1e', foreground: '#d4d4d4' },
      scrollback: 5000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(containerRef.current);
    fit.fit();

    // 建立 WebSocket，同源经 Vite 代理到后端
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws?sessionId=${session.id}`);
    setConnState('connecting');

    const sendResize = () => {
      fit.fit();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
      }
    };

    ws.onopen = () => {
      setConnState('open');
      sendResize();
    };
    ws.onmessage = (ev) => {
      let msg: { type: string; data?: string; code?: number; status?: string; message?: string };
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.type === 'output' && msg.data) {
        term.write(msg.data);
      } else if (msg.type === 'exit') {
        term.write(`\r\n\x1b[33m[进程已退出，退出码 ${msg.code}]\x1b[0m\r\n`);
      } else if (msg.type === 'error' && msg.message) {
        term.write(`\r\n\x1b[31m[错误] ${msg.message}\x1b[0m\r\n`);
      }
    };
    ws.onclose = () => setConnState('closed');
    ws.onerror = () => setConnState('closed');

    const disp = term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }));
      }
    });

    const ro = new ResizeObserver(() => sendResize());
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      disp.dispose();
      ws.close();
      term.dispose();
    };
    // restartTick：会话“启动”后重建 WS 附着到新进程
  }, [session?.id, restartTick]);

  if (!session) {
    return (
      <div className="panel panel-terminal">
        <div className="terminal-empty">选择一个会话以打开终端</div>
      </div>
    );
  }

  return (
    <div className="panel panel-terminal">
      <div className="terminal-bar">
        <span className="terminal-title">{session.name}</span>
        <code className="terminal-cmd">{session.command}</code>
        <span className={`conn conn-${connState}`}>
          {connState === 'open' ? '● 已连接' : connState === 'connecting' ? '○ 连接中' : '○ 已断开'}
        </span>
        <button
          className="btn-fullscreen"
          onClick={onToggleFullscreen}
          title={fullscreen ? '恢复' : '全屏'}
        >
          {fullscreen ? '🗗 恢复' : '⛶ 全屏'}
        </button>
      </div>
      <div className="terminal-host" ref={containerRef} />
    </div>
  );
}
