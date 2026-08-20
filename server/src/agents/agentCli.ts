/**
 * Agent CLI 抽象层。
 * 每个 Agent（claude、未来的 pi/codex 等）实现本接口，由注册表按会话的 agent 字段分发。
 */

export interface BuildArgsInput {
  /** 启动模式：default | skip-permissions | custom（各 Agent 自定义语义） */
  mode: string;
  /** 额外参数原文 */
  extraArgs: string;
  /** 已关联的会话标识（恢复用），为空表示首次/空白启动 */
  resumeSessionId?: string | null;
}

export interface AgentCli {
  /** 注册表标识，对应 sessions.agent 字段 */
  readonly id: string;
  /** 展示名 */
  readonly label: string;
  /** 可执行文件名/路径（pty.spawn 用） */
  readonly bin: string;

  /** 构造启动 argv 与展示命令。不经过 shell，避免注入。 */
  buildArgs(input: BuildArgsInput): { args: string[]; display: string };

  /**
   * 会话标识对应的历史是否仍存在（可恢复）。
   * 未实现表示不支持恢复。
   */
  sessionExists?(projectPath: string, sessionId: string): boolean;

  /**
   * 首次/空白启动后，监听该 Agent 在该项目下新产生的会话标识并回调捕获。
   * 返回停止函数。startTime 之前的文件视为已存在。
   * 未实现表示无需/无法捕获（每次空白启动）。
   */
  watchNewSession?(
    projectPath: string,
    onCaptured: (sessionId: string) => void,
    startTime: number,
  ): () => void;
}

const registry = new Map<string, AgentCli>();

export function registerAgent(cli: AgentCli): void {
  registry.set(cli.id, cli);
}

/** 按 id 取 Agent；未知 id 回退到 claude。 */
export function getAgent(id: string): AgentCli {
  return registry.get(id) ?? registry.get('claude')!;
}

export function listAgents(): AgentCli[] {
  return Array.from(registry.values());
}
