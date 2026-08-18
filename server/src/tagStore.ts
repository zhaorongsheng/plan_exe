import { db, type TagRow } from './db.js';

/** 预置调色板：新建标签时按顺序取色，保证不同标签不同颜色。 */
export const TAG_PALETTE = [
  '#2563eb', // 蓝
  '#16a34a', // 绿
  '#dc2626', // 红
  '#d97706', // 橙
  '#7c3aed', // 紫
  '#0891b2', // 青
  '#db2777', // 粉
  '#65a30d', // 黄绿
  '#4b5563', // 灰
  '#ea580c', // 深橙
];

/** 为下一个新标签挑一个尽量未被使用的调色板颜色。 */
export function nextColor(): string {
  const used = new Set(
    (db.prepare('SELECT color FROM tags').all() as { color: string }[]).map((r) => r.color),
  );
  const free = TAG_PALETTE.find((c) => !used.has(c));
  if (free) return free;
  // 全用过了则轮询
  const count = (db.prepare('SELECT COUNT(*) AS n FROM tags').get() as { n: number }).n;
  return TAG_PALETTE[count % TAG_PALETTE.length];
}

/** 按名字取标签，不存在则创建（自动配色）。返回标签行。 */
export function getOrCreateTag(name: string, color?: string): TagRow {
  const trimmed = name.trim();
  const existing = db.prepare('SELECT * FROM tags WHERE name = ?').get(trimmed) as
    | TagRow
    | undefined;
  if (existing) return existing;
  const c = color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : nextColor();
  const info = db.prepare('INSERT INTO tags (name, color) VALUES (?, ?)').run(trimmed, c);
  return db.prepare('SELECT * FROM tags WHERE id = ?').get(info.lastInsertRowid) as TagRow;
}

/** 取某项目的标签列表。 */
export function tagsForProject(projectId: number): TagRow[] {
  return db
    .prepare(
      `SELECT t.* FROM tags t
       JOIN project_tags pt ON pt.tag_id = t.id
       WHERE pt.project_id = ?
       ORDER BY t.name`,
    )
    .all(projectId) as TagRow[];
}

/** 覆盖设置某项目的标签（按标签名数组）。 */
export function setProjectTags(projectId: number, names: string[]): TagRow[] {
  const clean = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM project_tags WHERE project_id = ?').run(projectId);
    for (const name of clean) {
      const tag = getOrCreateTag(name);
      db.prepare('INSERT OR IGNORE INTO project_tags (project_id, tag_id) VALUES (?, ?)').run(
        projectId,
        tag.id,
      );
    }
    // 清理不再被任何项目引用的孤立标签
    db.prepare(
      `DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM project_tags)`,
    ).run();
  });
  tx();
  return tagsForProject(projectId);
}
