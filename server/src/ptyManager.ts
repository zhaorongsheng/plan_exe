import * as pty from 'node-pty';
import { db, type SessionRow, type ProjectRow } from './db.js';
import { getAgent } from './agents/agentCli.js';
import './agents/index.js'; // 注册各 Agent

export type Mode = 'default' | 'skip-permissions' | 'custom';

const MAX_BUFFER = 200 * 1024; // 每会话保留最近 ~200KB 输出用于重连回放

// 若本服务是从 Claude Code 会话里启动的，这些环境变量会泄漏到子进程 claude，
// 使其被当作子会话而关闭会话保存（不写 session 文件），导致无法自动恢复。启动子进程时过滤掉。
const CHILD_SESSION_VARS = new Set([
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_ENTRYPOINT',
  'CLAUDE_CODE_IPC_BASE',
  'CLAUDE_CODE_SSE_PORT',
  'CLAUDE_CODE_SSE_HOST',
  'CLAUDE_CODE_FORK_PARENT',
  'CLAUDE_CODE_CONNECTION_TOKEN',
  'CLAUDE_CODE_REMOTE_CONTROL',
  'CLAUDE_CODE_NON_INTERACTIVE',
  'CLAUDE_CODE_HEADLESS',
]);

/** 构造子进程环境（剔除会干扰独立 claude 会话的继承变量）。 */
function childEnv(): { [key: string]: string } {
  const env: { [key: string]: string } = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v !== 'string') continue;
    if (CHILD_SESSION_VARS.has(k)) continue;
    env[k] = v;
  }
  return env;
}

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
  stopWatcher?: () => void;
}

const live = new Map<number, Live>();

/**
 * 构造某 Agent 会话的启动 argv 与展示命令（不经过 shell，避免注入）。
 * resumeSessionId 存在时追加恢复参数（如 claude --resume <id>）。
 */
export function buildArgs(
  agentId: string,
  mode: Mode,
  extraArgs: string,
  opts: { resumeSessionId?: string | null } = {},
): { args: string[]; display: string } {
  return getAgent(agentId).buildArgs({ mode, extraArgs, resumeSessionId: opts.resumeSessionId });
}

export function isRunning(sessionId: number): boolean {
  return live.has(sessionId);
}

function setStatus(sessionId: number, status: string) {
  db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(status, sessionId);
}

/**
 * 启动一个会话对应的 pty 进程。若已在运行则直接返回。
 * 自动恢复逻辑：若该会话已关联 Agent 会话标识（agent_session_id）且文件仍存在，
 * 则带恢复参数启动；否则空白启动，并在对话产生后捕获新会话标识存库，供下次恢复。
 */
export function start(session: SessionRow, project: ProjectRow, cols = 80, rows = 24): void {
  if (live.has(session.id)) return;

  const agent = getAgent(session.agent);

  // 决定是否恢复：已有关联且 Agent 确认可恢复 → 恢复；否则清空关联、空白启动
  let resumeSessionId: string | null = null;
  if (session.agent_session_id && agent.sessionExists?.(project.path, session.agent_session_id)) {
    resumeSessionId = session.agent_session_id;
  } else if (session.agent_session_id) {
    // 关联的会话已不存在，重置为空白启动
    db.prepare('UPDATE sessions SET agent_session_id = ? WHERE id = ?').run(null, session.id);
  }

  const { args } = buildArgs(session.agent, session.mode as Mode, session.extra_args, {
    resumeSessionId,
  });

  const proc = pty.spawn(agent.bin, args, {
    name: 'xterm-256color',
    cols,
    rows,
    cwd: project.path,
    env: childEnv(),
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

  // 空白启动时，监听该项目下新产生的 Agent 会话并捕获其标识，供下次启动恢复。
  if (!resumeSessionId && agent.watchNewSession) {
    const startTime = Date.now();
    entry.stopWatcher = agent.watchNewSession(project.path, (newId) => {
      try {
        db.prepare('UPDATE sessions SET agent_session_id = ? WHERE id = ?').run(newId, session.id);
      } catch {
        /* ignore */
      }
    }, startTime);
  }

  proc.onData((data) => {
    entry.buffer += data;
    if (entry.buffer.length > MAX_BUFFER) {
      entry.buffer = entry.buffer.slice(entry.buffer.length - MAX_BUFFER);
    }
    for (const sub of entry.subscribers) sub.onData(data);
  });

  proc.onExit(({ exitCode }) => {
    entry.stopWatcher?.();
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
