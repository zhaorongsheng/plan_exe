import { useState } from 'react';
import { api, type Project, type Workspace } from '../api';
import { DirPicker } from './DirPicker';
import { TagEditor } from './TagEditor';
import { EditProjectDialog } from './EditProjectDialog';
import { FilePreviewDialog } from './FilePreviewDialog';

interface Props {
  workspace: Workspace | null;
  projects: Project[];
  selectedId: number | null;
  onSelect: (p: Project) => void;
  onChanged: () => Promise<void>;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function ProjectList({
  workspace,
  projects,
  selectedId,
  onSelect,
  onChanged,
  collapsed,
  onToggleCollapse,
}: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [previewing, setPreviewing] = useState<Project | null>(null);

  // 标签分组的展开状态；默认折叠
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const isGroupCollapsed = (label: string) => collapsedGroups[label] ?? true;
  const toggleGroup = (label: string) =>
    setCollapsedGroups((prev) => ({ ...prev, [label]: !(prev[label] ?? true) }));

  const submit = async () => {
    setError('');
    if (!workspace) return;
    try {
      await api.createProjectInWorkspace(workspace.id, name.trim(), path.trim(), tags);
      setName('');
      setPath('');
      setTags([]);
      setAdding(false);
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('删除该项目及其所有会话？')) return;
    await api.deleteProject(id);
    await onChanged();
  };

  const openEdit = (p: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditing(p);
  };

  const openPreview = (p: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    setPreviewing(p);
  };

  // 按主标签（项目的第一个标签，已按名称排序）分组，相同标签聚在一起；无标签归“未分类”置底。
  const groups = (() => {
    const map = new Map<string, { label: string; color: string | null; items: Project[] }>();
    for (const p of projects) {
      const tag = p.tags[0];
      const key = tag ? `t:${tag.name}` : '__none__';
      if (!map.has(key)) {
        map.set(key, {
          label: tag ? tag.name : '未分类',
          color: tag ? tag.color : null,
          items: [],
        });
      }
      map.get(key)!.items.push(p);
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.color === null) return 1; // 未分类置底
      if (b.color === null) return -1;
      return a.label.localeCompare(b.label);
    });
  })();

  const renderItem = (p: Project) => (
    <div
      key={p.id}
      className={`list-item ${p.id === selectedId ? 'active' : ''}`}
      onClick={() => onSelect(p)}
    >
      <div className="list-item-main">
        <div className="list-item-title">{p.name}</div>
        {p.tags.length > 0 && (
          <div className="list-item-tags">
            {p.tags.map((t) => (
              <span key={t.id} className="tag-chip sm" style={{ background: t.color }}>
                {t.name}
              </span>
            ))}
          </div>
        )}
        <div className="list-item-sub" title={p.path}>
          {p.path}
        </div>
      </div>
      <div className="project-actions">
        <button className="btn-icon" onClick={(e) => openPreview(p, e)} title="预览文件">
          🔍
        </button>
        <button className="btn-icon" onClick={(e) => openEdit(p, e)} title="编辑">
          ✎
        </button>
        <button className="btn-del" onClick={(e) => remove(p.id, e)} title="删除">
          ×
        </button>
      </div>
    </div>
  );

  return (
    <div className="panel panel-projects">
      {collapsed ? (
        <div className="panel-collapsed">
          <button className="btn-collapse" onClick={onToggleCollapse} title="展开项目栏">
            »
          </button>
          <div className="panel-collapsed-label">项目</div>
        </div>
      ) : (
        <>
          <div className="panel-header">
            <span>
              <button className="btn-collapse" onClick={onToggleCollapse} title="折叠项目栏">
                «
              </button>
              项目
            </span>
            <button className="btn-add" onClick={() => setAdding((v) => !v)}>
              {adding ? '取消' : '+ 新增'}
            </button>
          </div>

      {adding && (
        <div className="add-form">
          <input placeholder="项目名称" value={name} onChange={(e) => setName(e.target.value)} />
          <input
            placeholder="本地绝对路径 /Users/..."
            value={path}
            onChange={(e) => setPath(e.target.value)}
          />
          <button className="btn-secondary btn-browse" onClick={() => setPicking(true)}>
            📁 浏览选择目录
          </button>
          <div className="add-form-label">标签（可选）</div>
          <TagEditor value={tags} onChange={setTags} />
          {error && <div className="error">{error}</div>}
          <button className="btn-primary" onClick={submit} disabled={!name || !path}>
            创建
          </button>
        </div>
      )}

      {picking && (
        <DirPicker
          initialPath={path || undefined}
          onPick={(p) => {
            setPath(p);
            setName((n) => n || p.split('/').filter(Boolean).pop() || n);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}

      {editing && (
        <EditProjectDialog
          project={editing}
          onSaved={onChanged}
          onClose={() => setEditing(null)}
        />
      )}

      {previewing && (
        <FilePreviewDialog project={previewing} onClose={() => setPreviewing(null)} />
      )}

      <div className="list">
        {projects.length === 0 && <div className="empty">暂无项目</div>}
        {groups.map((g) => {
          const closed = isGroupCollapsed(g.label);
          return (
            <div key={g.label} className="project-group">
              <div
                className="project-group-header"
                onClick={() => toggleGroup(g.label)}
                title={closed ? '展开' : '折叠'}
              >
                <span className="group-chevron">{closed ? '▸' : '▾'}</span>
                {g.color && <span className="group-dot" style={{ background: g.color }} />}
                <span className="group-label">{g.label}</span>
                <span className="group-count">{g.items.length}</span>
              </div>
              {!closed && g.items.map(renderItem)}
            </div>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
}
