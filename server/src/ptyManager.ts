import * as pty from 'node-pty';
import { parse as shellParse } from 'shell-quote';
import { db, type SessionRow, type ProjectRow } from './db.js';

export type Mode = 'default' | 'skip-permissions' | 'custom';

const CLAUDE_BIN = process.env.CLAUDE_BIN || 'claude';
const MAX_BUFFER = 200 * 1024; // 每会话保留最近 ~200KB 输出用于重连回放

export interface Subscriber {
  onData: (data: string) => void;
  onExit: (code: number) => void;
}

interface Live {
  proc: pty.IPty;
  buffer: string;
  subscribers: Set<Subscriber>;
  cols: number;
  rows: number;
}

const live = new Map<number, Live>();

/**
 * 根据会话模式与额外参数构造 claude 的 argv（不经过 shell，避免注入）。
 * 返回 { args, display } —— display 为供前端展示的完整命令字符串。
 */
export function buildArgs(mode: Mode, extraArgs: string): { args: string[]; display: string } {
  const args: string[] = [];
  if (mode === 'skip-permissions') {
    args.push('--dangerously-skip-permissions');
  }
  // custom / default 都允许追加额外参数
  const extra = (extraArgs || '').trim();
  if (extra) {
    for (const token of shellParse(extra)) {
      // shell-quote 对普通参数返回字符串；操作符(如 |, >)返回对象，一律忽略以防注入
      if (typeof token === 'string') args.push(token);
    }
  }
  const display = [CLAUDE_BIN, ...args].join(' ');
  return { args, display };
}

export function isRunning(sessionId: number): boolean {
  return live.has(sessionId);
}

function setStatus(sessionId: number, status: string) {
  db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(status, sessionId);
}

/**
 * 启动一个会话对应的 pty 进程。若已在运行则直接返回。
 */
export function start(session: SessionRow, project: ProjectRow, cols = 80, rows = 24): void {
  if (live.has(session.id)) return;

  const { args } = buildArgs(session.mode as Mode, session.extra_args);

  const proc = pty.spawn(CLAUDE_BIN, args, {
    name: 'xterm-256color',
    cols,
    rows,
    cwd: project.path,
    env: process.env as { [key: string]: string },
  });

  const entry: Live = {
    proc,
    buffer: '',
    subscribers: new Set(),
    cols,
    rows,
  };
  live.set(session.id, entry);
  setStatus(session.id, 'running');

  proc.onData((data) => {
    entry.buffer += data;
    if (entry.buffer.length > MAX_BUFFER) {
      entry.buffer = entry.buffer.slice(entry.buffer.length - MAX_BUFFER);
    }
    for (const sub of entry.subscribers) sub.onData(data);
  });

  proc.onExit(({ exitCode }) => {
    for (const sub of entry.subscribers) sub.onExit(exitCode);
    live.delete(session.id);
    setStatus(session.id, 'exited');
  });
}

/** 停止（kill）会话进程 */
export function stop(sessionId: number): void {
  const entry = live.get(sessionId);
  if (!entry) return;
  try {
    entry.proc.kill();
  } catch {
    /* ignore */
  }
  // onExit 会负责清理与状态更新
}

/** 订阅会话输出：先回放历史缓冲，再接收后续数据。返回取消订阅函数。 */
export function attach(sessionId: number, sub: Subscriber): (() => void) | null {
  const entry = live.get(sessionId);
  if (!entry) return null;
  if (entry.buffer) sub.onData(entry.buffer);
  entry.subscribers.add(sub);
  return () => entry.subscribers.delete(sub);
}

export function write(sessionId: number, data: string): void {
  live.get(sessionId)?.proc.write(data);
}

export function resize(sessionId: number, cols: number, rows: number): void {
  const entry = live.get(sessionId);
  if (!entry) return;
  entry.cols = cols;
  entry.rows = rows;
  try {
    entry.proc.resize(cols, rows);
  } catch {
    /* ignore */
  }
}
