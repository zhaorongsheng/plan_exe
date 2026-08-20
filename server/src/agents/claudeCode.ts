import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parse as shellParse } from 'shell-quote';
import type { AgentCli, BuildArgsInput } from './agentCli.js';

/**
 * Claude Code Agent 实现。
 *
 * 关键机制：
 * - 会话持久化于 ~/.claude/projects/<路径编码>/<sessionId>.jsonl
 * - <路径编码> = 绝对路径的 '/' 替换为 '-' 并加前缀 '-'（如 /a/b → -a-b）
 * - 会话文件在对话开始后才写入（惰性）
 * - --resume <id> 恢复指定会话；--dangerously-skip-permissions 跳过权限确认
 */
class ClaudeCodeCli implements AgentCli {
  readonly id = 'claude';
  readonly label = 'Claude Code';
  readonly bin = process.env.CLAUDE_BIN || 'claude';

  buildArgs({ mode, extraArgs, resumeSessionId }: BuildArgsInput): { args: string[]; display: string } {
    const args: string[] = [];
    if (resumeSessionId) {
      args.push('--resume', resumeSessionId);
    }
    if (mode === 'skip-permissions') {
      args.push('--dangerously-skip-permissions');
    }
    const extra = (extraArgs || '').trim();
    if (extra) {
      for (const token of shellParse(extra)) {
        // shell-quote 对普通参数返回字符串；操作符(如 |, >)返回对象，一律忽略以防注入
        if (typeof token === 'string') args.push(token);
      }
    }
    return { args, display: [this.bin, ...args].join(' ') };
  }

  sessionExists(projectPath: string, sessionId: string): boolean {
    return existsSync(join(this.sessionDir(projectPath), `${sessionId}.jsonl`));
  }

  watchNewSession(
    projectPath: string,
    onCaptured: (sessionId: string) => void,
    startTime: number,
  ): () => void {
    const intervalMs = 800;
    // 无超时：由 onExit（pty 退出）调用返回的 stop 结束；避免用户迟迟不发首条消息导致捕获失败
    let stopped = false;

    const timer = setInterval(() => {
      if (stopped) return;
      let newest: { id: string; mtime: number } | null = null;
      try {
        const dir = this.sessionDir(projectPath);
        if (!existsSync(dir)) return;
        for (const f of readdirSync(dir)) {
          if (!f.endsWith('.jsonl')) continue;
          const id = f.slice(0, -'.jsonl'.length);
          if (!/^[0-9a-f-]{36}$/i.test(id)) continue;
          const st = statSync(join(dir, f)).mtimeMs;
          if (st >= startTime && (!newest || st > newest.mtime)) {
            newest = { id, mtime: st };
          }
        }
      } catch {
        return;
      }
      if (newest) {
        stop();
        onCaptured(newest.id);
      }
    }, intervalMs);

    function stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
    }

    return stop;
  }

  /** 项目路径 → claude 会话目录（先解析符号链接；claude 把所有非字母数字字符编码为 '-'） */
  private sessionDir(projectPath: string): string {
    let real = projectPath;
    try {
      real = realpathSync(projectPath);
    } catch {
      /* 路径不存在时退化为原路径 */
    }
    const encoded = real.replace(/[^a-zA-Z0-9]/g, '-');
    return join(homedir(), '.claude', 'projects', encoded);
  }
}

export const claudeCodeCli = new ClaudeCodeCli();
