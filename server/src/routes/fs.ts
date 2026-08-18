import { Router } from 'express';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname, parse } from 'node:path';

export const fsRouter = Router();

/** 计算常用快捷位置（仅返回真实存在的）。 */
function quickPlaces(): { name: string; path: string }[] {
  const home = homedir();
  const candidates: { name: string; path: string }[] = [
    { name: '主目录', path: home },
    { name: '桌面', path: join(home, 'Desktop') },
    { name: '文稿', path: join(home, 'Documents') },
    { name: '下载', path: join(home, 'Downloads') },
    // iCloud Drive
    { name: 'iCloud Drive', path: join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs') },
    // 外接卷 / 根
    { name: '宗卷 (/Volumes)', path: '/Volumes' },
    { name: '根目录 (/)', path: '/' },
  ];
  return candidates.filter((c) => {
    try {
      return statSync(c.path).isDirectory();
    } catch {
      return false;
    }
  });
}

/**
 * 目录浏览：返回指定路径下的子目录列表，供前端「选择本地路径」弹窗使用。
 * GET /api/fs/list?path=<绝对路径>&hidden=1
 * 不传 path 时默认用户主目录。默认隐藏以 . 开头的项，hidden=1 时一并显示。
 * 返回体附带 places（常用快捷位置）。
 */
fsRouter.get('/list', (req, res) => {
  const raw = typeof req.query.path === 'string' && req.query.path ? req.query.path : homedir();
  const showHidden = req.query.hidden === '1' || req.query.hidden === 'true';
  let target = raw;

  try {
    const st = statSync(target);
    if (!st.isDirectory()) {
      // 若给的是文件，退回其所在目录
      target = dirname(target);
    }
  } catch {
    return res.status(400).json({ error: '路径不存在或无法访问' });
  }

  let entries: { name: string; path: string }[];
  try {
    entries = readdirSync(target, { withFileTypes: true })
      .filter((d) => {
        if (!showHidden && d.name.startsWith('.')) return false;
        // 有些条目是符号链接，需 stat 判断
        try {
          return statSync(join(target, d.name)).isDirectory();
        } catch {
          return false;
        }
      })
      .map((d) => ({ name: d.name, path: join(target, d.name) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return res.status(403).json({ error: '无法读取该目录（权限不足）' });
  }

  const root = parse(target).root;
  const parent = target === root ? null : dirname(target);

  res.json({ path: target, parent, home: homedir(), entries, places: quickPlaces() });
});

/**
 * 文件浏览（预览用）：返回指定路径下的文件与目录（含大小），供前端「预览项目文件」弹窗。
 * GET /api/fs/browse?path=<绝对路径>
 * 目录排前，其次按名称排序。隐藏以 . 开头的项。
 */
fsRouter.get('/browse', (req, res) => {
  const raw = typeof req.query.path === 'string' && req.query.path ? req.query.path : homedir();
  let target = raw;
  try {
    const st = statSync(target);
    if (!st.isDirectory()) target = dirname(target);
  } catch {
    return res.status(400).json({ error: '路径不存在或无法访问' });
  }

  let entries: { name: string; path: string; isDir: boolean; size: number | null }[];
  try {
    entries = readdirSync(target, { withFileTypes: true })
      .filter((d) => !d.name.startsWith('.'))
      .map((d) => {
        const full = join(target, d.name);
        let isDir = d.isDirectory();
        let size: number | null = null;
        try {
          const st = statSync(full);
          isDir = st.isDirectory();
          if (st.isFile()) size = st.size;
        } catch {
          /* ignore */
        }
        return { name: d.name, path: full, isDir, size };
      })
      .sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  } catch {
    return res.status(403).json({ error: '无法读取该目录（权限不足）' });
  }

  const root = parse(target).root;
  res.json({ path: target, parent: target === root ? null : dirname(target), entries });
});
