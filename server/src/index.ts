import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import './db.js'; // 触发初始化
import { db } from './db.js';
import { projectsRouter } from './routes/projects.js';
import { sessionsRouter } from './routes/sessions.js';
import { fsRouter } from './routes/fs.js';
import { workspacesRouter } from './routes/workspaces.js';
import { attachWebSocket } from './ws.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/tags', (_req, res) => {
  const rows = db.prepare('SELECT * FROM tags ORDER BY name').all();
  res.json(rows);
});
app.use('/api/projects', projectsRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/fs', fsRouter);
app.use('/api/workspaces', workspacesRouter);

// 若前端已构建（web/dist 存在），后端一并托管静态页面，单端口即可访问。
const webDist = join(__dirname, '..', '..', 'web', 'dist');
if (existsSync(webDist)) {
  app.use(express.static(webDist));
  // SPA 回退：非 /api 与 /ws 的请求都返回 index.html
  app.get(/^\/(?!api\/|ws$).*/, (_req, res) => {
    res.sendFile(join(webDist, 'index.html'));
  });
  console.log(`[plan-exe] serving web from ${webDist}`);
} else {
  console.log('[plan-exe] web/dist 未构建；开发模式请访问 Vite 端口 (npm run dev → :5173)');
}

const server = createServer(app);
attachWebSocket(server);

server.listen(PORT, () => {
  console.log(`[plan-exe] server listening on http://localhost:${PORT}`);
});
