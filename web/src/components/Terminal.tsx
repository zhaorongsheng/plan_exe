import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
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
      cursorBlink: false, // 关闭光标闪烁：避免底部光标格每 500ms 重绘，与选择叠加导致底部区域跳动
      fontSize: 13,
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      theme: { background: '#1e1e1e', foreground: '#d4d4d4' },
      scrollback: 5000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(containerRef.current);

    // 优先使用 WebGL 渲染器：默认的 DOM 渲染器在鼠标选中时局部重绘不完整，
    // 产生字符重影/残留与错位（见用户反馈）。WebGL 渲染器能干净地处理选中重绘。
    // 注意：不要手动 dispose 该 addon —— term.dispose() 会统一释放已加载的 addon，
    // 手动再 dispose 一次会触发二次释放（读取 undefined._isDisposed）导致页面崩溃。
    try {
      const webgl = new WebglAddon();
      // WebGL 上下文丢失时（如 GPU 资源回收）自动摘除，回退到默认渲染器
      webgl.onContextLoss(() => {
        try {
          webgl.dispose();
        } catch {
          /* ignore */
        }
      });
      term.loadAddon(webgl);
    } catch {
      /* WebGL 不可用时降级为默认渲染器 */
    }

    // 建立 WebSocket，同源经 Vite 代理到后端
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws?sessionId=${session.id}`);
    setConnState('connecting');

    // fit 延迟到布局稳定后执行（切换会话/重挂载时容器尺寸可能尚未就绪，立即 fit 会算偏导致底部截断）
    const fitNow = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          try {
            fit.fit();
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
            }
          } catch {
            /* ignore */
          }
        });
      });
    };
    fitNow();

    const sendInput = (data: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }));
      }
    };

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

    // ---- 输入与中文输入法(IME)处理 ----
    // xterm 在 keydown 阶段对可打印字符用 e.key 发送，而中文标点此时报的是 ASCII 原始键，
    // 真正提交的全角字符会被丢弃 → 输入中文符号变成英文。修复：
    // 1) 可打印字符/IME 键交回浏览器（xterm 只保留控制键：回车/退格/方向/快捷键等）
    // 2) 文本统一从 beforeinput 事件读取（携带浏览器/IME 最终提交的文本）转发
    term.attachCustomKeyEventHandler((event) => {
      if (event.type === 'keydown') {
        // IME 组合中或 keyCode=229：交回浏览器
        if (event.isComposing || event.keyCode === 229) return false;
        // 单个可打印字符（含空格）：交回浏览器，改由 beforeinput 转发
        const isPrintable =
          event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
        if (isPrintable) return false;
      } else if (event.type === 'keypress') {
        // keypress 是 xterm 发送可打印字符的另一入口；同样交回浏览器，避免与 beforeinput 双发
        // （Enter/Backspace 等已在 keydown 由 xterm 处理并置 _keyDownHandled，不会走到这里）
        if (event.charCode > 0 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          return false;
        }
      }
      return true;
    });

    let composing = false; // 当前是否处于输入法组合
    const host = containerRef.current;
    const onCompositionStart = () => {
      composing = true;
    };
    const onCompositionEnd = () => {
      composing = false;
    };
    const onBeforeInput = (e: Event) => {
      const ie = e as InputEvent;
      // 只接管“直接插入文本”（含中文标点等 IME 直接提交）；组合过程交给 xterm 的 composition 处理
      if (ie.inputType === 'insertText' && ie.data && !ie.isComposing && !composing) {
        e.preventDefault();
        sendInput(ie.data);
      }
    };
    host.addEventListener('compositionstart', onCompositionStart);
    host.addEventListener('compositionend', onCompositionEnd);
    host.addEventListener('beforeinput', onBeforeInput);

    const disp = term.onData((data) => {
      sendInput(data);
    });

    const ro = new ResizeObserver(() => sendResize());
    ro.observe(host);

    return () => {
      ro.disconnect();
      disp.dispose();
      host.removeEventListener('compositionstart', onCompositionStart);
      host.removeEventListener('compositionend', onCompositionEnd);
      host.removeEventListener('beforeinput', onBeforeInput);
      ws.close();
      // 统一释放终端及其已加载的 addon（含 WebGL 渲染器）。
      // xterm 5.5 释放 WebGL 渲染器时可能抛 “undefined._isDisposed”，
      // 若不吞掉会冒泡到 React 卸载流程，导致切换会话时整页白屏。
      try {
        term.dispose();
      } catch {
        /* ignore renderer teardown errors */
      }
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
        {session.agent_session_id && (
          <span className="resume-badge" title={`恢复会话 ${session.agent_session_id}`}>
            ↻ 恢复
          </span>
        )}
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
