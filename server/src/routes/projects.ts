import { Router } from 'express';
import { statSync } from 'node:fs';
import { db, type ProjectRow } from '../db.js';
import * as ptyManager from '../ptyManager.js';
import { tagsForProject, setProjectTags } from '../tagStore.js';

export const projectsRouter = Router();

// 列出所有项目（附带标签）
projectsRouter.get('/', (_req, res) => {
  const rows = db.prepare('SELECT * FROM projects ORDER BY id DESC').all() as ProjectRow[];
  res.json(rows.map((p) => ({ ...p, tags: tagsForProject(p.id) })));
});

// 新增项目（向后兼容：未指定工作空间时归入默认工作空间）
projectsRouter.post('/', (req, res) => {
  const { name, path, tags, workspace_id } = req.body ?? {};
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
  let wid: number | null =
    workspace_id != null ? Number(workspace_id) : null;
  if (!wid) {
    const def = db.prepare('SELECT id FROM workspaces ORDER BY id LIMIT 1').get() as
      | { id: number }
      | undefined;
    wid = def?.id ?? null;
  }
  const info = db
    .prepare('INSERT INTO projects (name, path, workspace_id) VALUES (?, ?, ?)')
    .run(String(name).trim(), String(path).trim(), wid);
  const id = Number(info.lastInsertRowid);
  if (Array.isArray(tags)) setProjectTags(id, tags.map(String));
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow;
  res.status(201).json({ ...row, tags: tagsForProject(id) });
});

// 修改项目（改名 / 更新标签）
projectsRouter.patch('/:id', (req, res) => {
  const id = Number(req.params.id);
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as
    | ProjectRow
    | undefined;
  if (!project) return res.status(404).json({ error: '项目不存在' });

  const { name, tags } = req.body ?? {};
  if (name !== undefined) {
    const trimmed = String(name).trim();
    if (!trimmed) return res.status(400).json({ error: 'name 不能为空' });
    db.prepare('UPDATE projects SET name = ? WHERE id = ?').run(trimmed, id);
  }
  if (Array.isArray(tags)) setProjectTags(id, tags.map(String));

  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow;
  res.json({ ...row, tags: tagsForProject(id) });
});

// 删除项目（级联删除其会话，并停止对应进程）
projectsRouter.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const sessions = db.prepare('SELECT id FROM sessions WHERE project_id = ?').all(id) as {
    id: number;
  }[];
  for (const s of sessions) ptyManager.stop(s.id);
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  res.status(204).end();
});

// 列出某项目下的会话
projectsRouter.get('/:id/sessions', (req, res) => {
  const id = Number(req.params.id);
  const rows = db
    .prepare('SELECT * FROM sessions WHERE project_id = ? ORDER BY id DESC')
    .all(id);
  res.json(rows);
});

// 在某项目下新增会话
projectsRouter.post('/:id/sessions', (req, res) => {
  const projectId = Number(req.params.id);
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as
    | ProjectRow
    | undefined;
  if (!project) return res.status(404).json({ error: '项目不存在' });

  const { name, mode = 'default', extraArgs = '', agent = 'claude' } = req.body ?? {};
  if (!name) return res.status(400).json({ error: 'name 必填' });
  const validModes = ['default', 'skip-permissions', 'custom'];
  if (!validModes.includes(mode)) {
    return res.status(400).json({ error: '非法的 mode' });
  }

  const { display } = ptyManager.buildArgs(agent, mode, extraArgs);
  const info = db
    .prepare(
      'INSERT INTO sessions (project_id, name, mode, extra_args, command, status, agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .run(projectId, String(name).trim(), mode, String(extraArgs), display, 'stopped', agent);
  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(row);
});
