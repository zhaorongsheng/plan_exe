import { Router } from 'express';
import { db, type SessionRow, type ProjectRow } from '../db.js';
import * as ptyManager from '../ptyManager.js';

export const sessionsRouter = Router();

function getSession(id: number): SessionRow | undefined {
  return db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as SessionRow | undefined;
}

// 会话详情（附带实时运行状态）
sessionsRouter.get('/:id', (req, res) => {
  const session = getSession(Number(req.params.id));
  if (!session) return res.status(404).json({ error: '会话不存在' });
  res.json({ ...session, running: ptyManager.isRunning(session.id) });
});

// 启动会话进程
sessionsRouter.post('/:id/start', (req, res) => {
  const session = getSession(Number(req.params.id));
  if (!session) return res.status(404).json({ error: '会话不存在' });
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(session.project_id) as
    | ProjectRow
    | undefined;
  if (!project) return res.status(404).json({ error: '项目不存在' });

  const cols = Number(req.body?.cols) || 80;
  const rows = Number(req.body?.rows) || 24;
  ptyManager.start(session, project, cols, rows);
  res.json({ ok: true, running: true });
});

// 停止会话进程
sessionsRouter.post('/:id/stop', (req, res) => {
  const id = Number(req.params.id);
  ptyManager.stop(id);
  res.json({ ok: true, running: false });
});

// 删除会话（先停止进程）
sessionsRouter.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  ptyManager.stop(id);
  db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
  res.status(204).end();
});
