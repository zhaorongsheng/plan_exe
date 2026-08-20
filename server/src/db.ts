import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import { dirname, join, isAbsolute, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
// 默认数据库位于仓库根：server/src/../../data/app.db
// 可用 DB_PATH 环境变量覆盖（如测试时指向 /tmp/xxx.db，避免污染真实数据）。
const defaultPath = join(__dirname, '..', '..', 'data', 'app.db');
const dbPath = process.env.DB_PATH
  ? isAbsolute(process.env.DB_PATH)
    ? process.env.DB_PATH
    : resolve(process.cwd(), process.env.DB_PATH)
  : defaultPath;

mkdirSync(dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
console.log(`[plan-exe] database: ${dbPath}`);

db.exec(`
  CREATE TABLE IF NOT EXISTS workspaces (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    path TEXT NOT NULL,
    workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    mode TEXT NOT NULL,
    extra_args TEXT NOT NULL DEFAULT '',
    command TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'stopped',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    color TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS project_tags (
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, tag_id)
  );
`);

// ---- 迁移：老库的 projects 表没有 workspace_id 列，补列并归入默认工作空间 ----
{
  const projCols = db.prepare('PRAGMA table_info(projects)').all() as { name: string }[];
  if (!projCols.some((c) => c.name === 'workspace_id')) {
    db.exec('ALTER TABLE projects ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE');
  }
  // 保证至少有一个工作空间，并将无归属项目归入默认工作空间
  const wsCount = db.prepare('SELECT COUNT(*) AS n FROM workspaces').get() as { n: number };
  if (wsCount.n === 0) {
    db.prepare(`INSERT INTO workspaces (name) VALUES ('默认工作空间')`).run();
  }
  const def = db.prepare('SELECT id FROM workspaces ORDER BY id LIMIT 1').get() as
    | { id: number }
    | undefined;
  if (def) {
    db.prepare('UPDATE projects SET workspace_id = ? WHERE workspace_id IS NULL').run(def.id);
  }
}

// ---- 迁移：sessions 加 agent（使用的 agent CLI，默认 claude）与 agent_session_id（对应会话标识，用于自动恢复）----
{
  const sessCols = db.prepare('PRAGMA table_info(sessions)').all() as { name: string }[];
  if (!sessCols.some((c) => c.name === 'agent')) {
    db.exec("ALTER TABLE sessions ADD COLUMN agent TEXT NOT NULL DEFAULT 'claude'");
  }
  if (!sessCols.some((c) => c.name === 'agent_session_id')) {
    db.exec('ALTER TABLE sessions ADD COLUMN agent_session_id TEXT');
  }
}

// 后端重启后内存中的 pty 全部丢失，将残留的 running 状态重置为 stopped
db.prepare(`UPDATE sessions SET status = 'stopped' WHERE status = 'running'`).run();

export interface WorkspaceRow {
  id: number;
  name: string;
  created_at: string;
}

export interface TagRow {
  id: number;
  name: string;
  color: string;
  created_at: string;
}

export interface ProjectRow {
  id: number;
  name: string;
  path: string;
  workspace_id: number | null;
  created_at: string;
}

export interface SessionRow {
  id: number;
  project_id: number;
  name: string;
  mode: string;
  extra_args: string;
  command: string;
  status: string;
  agent: string;
  agent_session_id: string | null;
  created_at: string;
}
