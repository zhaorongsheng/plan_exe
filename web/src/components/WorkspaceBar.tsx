import { useState } from 'react';
import { api, type Project, type Session, type Workspace } from '../api';

interface Props {
  workspaces: Workspace[];
  selectedId: number | null;
  onSelect: (ws: Workspace) => void;
  onChanged: () => Promise<void>;
  openSessions: Session[];
  activeSessionId: number | null;
  onSelectSession: (s: Session) => void;
  onCloseSession: (id: number) => void;
  projects: Project[];
}

/** 顶部工作空间栏：下拉选择 + 新增/改名/删除，右侧为已打开会话的 tab。 */
export function WorkspaceBar({
  workspaces,
  selectedId,
  onSelect,
  onChanged,
  openSessions,
  activeSessionId,
  onSelectSession,
  onCloseSession,
  projects,
}: Props) {
  const [dialog, setDialog] = useState<null | 'create' | Workspace>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const openCreate = () => {
    setName('');
    setError('');
    setDialog('create');
  };
  const openRename = (ws: Workspace) => {
    setName(ws.name);
    setError('');
    setDialog(ws);
  };

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      if (dialog === 'create') {
        const ws = await api.createWorkspace(name.trim());
        await onChanged();
        onSelect(ws);
      } else if (dialog) {
        await api.updateWorkspace(dialog.id, name.trim());
        await onChanged();
      }
      setDialog(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (ws: Workspace) => {
    if (ws.name === '默认工作空间') {
      alert('默认工作空间不可删除');
      return;
    }
    if (
      !confirm(
        `删除工作空间「${ws.name}」将同时删除其下 ${ws.project_count} 个项目及所有会话，确认？`,
      )
    ) {
      return;
    }
    await api.deleteWorkspace(ws.id);
    await onChanged();
  };

  return (
    <header className="ws-bar">
      <span className="ws-label">工作空间</span>
      <select
        className="ws-select"
        value={selectedId ?? ''}
        onChange={(e) => {
          const ws = workspaces.find((w) => w.id === Number(e.target.value));
          if (ws) onSelect(ws);
        }}
      >
        {workspaces.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}（{w.project_count}）
          </option>
        ))}
      </select>
      <button className="btn-add" onClick={openCreate} title="新增工作空间">
        + 新增
      </button>
      {selectedId != null && (
        <>
          <button
            className="btn-icon"
            onClick={() => {
              const ws = workspaces.find((w) => w.id === selectedId);
              if (ws) openRename(ws);
            }}
            title="改名"
          >
            ✎
          </button>
          <button
            className="btn-del"
            onClick={() => {
              const ws = workspaces.find((w) => w.id === selectedId);
              if (ws) remove(ws);
            }}
            title="删除"
          >
            ×
          </button>
        </>
      )}

      {/* 已打开会话 tab：固定宽度，名称过长省略，hover 显示全名 */}
      {openSessions.length > 0 && (
        <div className="ws-tabs">
          {openSessions.map((s) => {
            const proj = projects.find((p) => p.id === s.project_id);
            // 小圆点颜色跟随所属项目的（主）标签颜色；项目无标签时回退为灰色
            const tagColor = proj?.tags?.[0]?.color;
            const tagName = proj?.tags?.[0]?.name;
            const titleParts = [s.name];
            if (proj) titleParts.push(`（${proj.name}${tagName ? ` · ${tagName}` : ''}）`);
            return (
              <div
                key={s.id}
                className={`ws-tab ${s.id === activeSessionId ? 'active' : ''}`}
                onClick={() => onSelectSession(s)}
                title={titleParts.join('')}
              >
                <span
                  className="dot"
                  style={{ background: tagColor ?? '#9ca3af' }}
                />
                <span className="ws-tab-name">{s.name}</span>
                <button
                  className="ws-tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseSession(s.id);
                  }}
                  title="关闭"
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      )}

      {dialog && (
        <div className="modal-backdrop" onClick={() => setDialog(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">
              {dialog === 'create' ? '新增工作空间' : '修改工作空间名'}
            </div>
            <label className="field">
              <span>工作空间名称</span>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
                placeholder="如：前端项目 / 后端服务"
              />
            </label>
            {error && <div className="error">{error}</div>}
            <div className="modal-actions">
              <button className="btn-secondary" onClick={() => setDialog(null)}>
                取消
              </button>
              <button className="btn-primary" onClick={submit} disabled={!name.trim() || busy}>
                {dialog === 'create' ? '创建' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
