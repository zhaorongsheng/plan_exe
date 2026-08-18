import { Router } from 'express';
import { statSync } from 'node:fs';
import { db, type ProjectRow, type WorkspaceRow } from '../db.js';
import * as ptyManager from '../ptyManager.js';
import { tagsForProject, setProjectTags } from '../tagStore.js';

export const workspacesRouter = Router();

function getWorkspace(id: number): WorkspaceRow | undefined {
  return db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as WorkspaceRow | undefined;
}

// 列出所有工作空间（附带项目数）
workspacesRouter.get('/', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT w.*, (SELECT COUNT(*) FROM projects p WHERE p.workspace_id = w.id) AS project_count
       FROM workspaces w ORDER BY w.id ASC`,
    )
    .all();
  res.json(rows);
});

// 新增工作空间
workspacesRouter.post('/', (req, res) => {
  const { name } = req.body ?? {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'name 必填' });
  }
  const info = db
    .prepare('INSERT INTO workspaces (name) VALUES (?)')
    .run(String(name).trim());
  const row = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(row);
});

// 修改工作空间名
workspacesRouter.patch('/:id', (req, res) => {
  const id = Number(req.params.id);
  const ws = getWorkspace(id);
  if (!ws) return res.status(404).json({ error: '工作空间不存在' });
  const { name } = req.body ?? {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'name 不能为空' });
  }
  db.prepare('UPDATE workspaces SET name = ? WHERE id = ?').run(String(name).trim(), id);
  res.json(getWorkspace(id)!);
});

// 删除工作空间（级联删除其项目与会话，并停止相关进程）
workspacesRouter.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const ws = getWorkspace(id);
  if (!ws) return res.status(404).json({ error: '工作空间不存在' });
  if (ws.name === '默认工作空间') {
    return res.status(400).json({ error: '默认工作空间不可删除' });
  }
  const projects = db.prepare('SELECT id FROM projects WHERE workspace_id = ?').all(id) as {
    id: number;
  }[];
  for (const p of projects) {
    const sessions = db.prepare('SELECT id FROM sessions WHERE project_id = ?').all(p.id) as {
      id: number;
    }[];
    for (const s of sessions) ptyManager.stop(s.id);
  }
  db.prepare('DELETE FROM workspaces WHERE id = ?').run(id);
  res.status(204).end();
});

// 列出某工作空间下的项目（附带标签）
workspacesRouter.get('/:id/projects', (req, res) => {
  const id = Number(req.params.id);
  if (!getWorkspace(id)) return res.status(404).json({ error: '工作空间不存在' });
  const rows = db
    .prepare('SELECT * FROM projects WHERE workspace_id = ? ORDER BY id DESC')
    .all(id) as ProjectRow[];
  res.json(rows.map((p) => ({ ...p, tags: tagsForProject(p.id) })));
});

// 在某工作空间下新增项目
workspacesRouter.post('/:id/projects', (req, res) => {
  const wid = Number(req.params.id);
  if (!getWorkspace(wid)) return res.status(404).json({ error: '工作空间不存在' });

  const { name, path, tags } = req.body ?? {};
  if (!name || !path) {
    return res.status(400).json({ error: 'name 与 path 必填' });
  }
  try {
    const st = statSync(path);
    if (!st.isDirectory()) {
      return res.status(400).json({ error: '路径不是目录' });
    }
  } catch {
    return res.status(400).json({ error: '路径不存在或无法访问' });
  }
  const info = db
    .prepare('INSERT INTO projects (name, path, workspace_id) VALUES (?, ?, ?)')
    .run(String(name).trim(), String(path).trim(), wid);
  const id = Number(info.lastInsertRowid);
  if (Array.isArray(tags)) setProjectTags(id, tags.map(String));
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow;
  res.status(201).json({ ...row, tags: tagsForProject(id) });
});
