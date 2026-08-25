import { useCallback, useEffect, useState } from 'react';
import { api, type Project, type Session } from '../api';
import { NewSessionDialog } from './NewSessionDialog';

interface Props {
  project: Project | null;
  selectedId: number | null;
  onSelect: (s: Session) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onStarted: () => void;
  onSessionsRefreshed?: (list: Session[], projectId: number) => void;
}

const MODE_LABEL: Record<string, string> = {
  default: '普通',
  'skip-permissions': '跳过权限',
  custom: '自定义',
};

export function SessionList({
  project,
  selectedId,
  onSelect,
  collapsed,
  onToggleCollapse,
  onStarted,
  onSessionsRefreshed,
}: Props) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [showDialog, setShowDialog] = useState(false);
  const [editing, setEditing] = useState<Session | null>(null);

  const refresh = useCallback(async () => {
    if (!project) {
      setSessions([]);
      return;
    }
    const list = await api.listSessions(project.id);
    setSessions(list);
    onSessionsRefreshed?.(list, project.id); // 同步给顶部 tab（仅影响本项目的 tab）
  }, [project, onSessionsRefreshed]);

  useEffect(() => {
    refresh().catch((e) => console.error(e));
  }, [refresh]);

  // 定时刷新以反映 running/exited 状态变化
  useEffect(() => {
    if (!project) return;
    const t = setInterval(() => refresh().catch(() => {}), 3000);
    return () => clearInterval(t);
  }, [project, refresh]);

  const start = async (s: Session, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.startSession(s.id, 80, 24);
      await refresh();
      onStarted(); // 通知终端重建 WS 附着到新进程
    } catch (err) {
      console.error(err);
    }
  };
  const stop = async (s: Session, e: React.MouseEvent) => {
    e.stopPropagation();
    await api.stopSession(s.id);
    await refresh();
  };
  const remove = async (s: Session, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('删除该会话并终止其进程？')) return;
    await api.deleteSession(s.id);
    await refresh();
  };
  const openEdit = (s: Session, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditing(s);
  };

  if (collapsed) {
    return (
      <div className="panel panel-sessions">
        <div className="panel-collapsed">
          <button className="btn-collapse" onClick={onToggleCollapse} title="展开会话栏">
            »
          </button>
          <div className="panel-collapsed-label">会话</div>
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="panel panel-sessions">
        <div className="panel-header">
          <span>
            <button className="btn-collapse" onClick={onToggleCollapse} title="折叠会话栏">
              «
            </button>
            会话
          </span>
        </div>
        <div className="empty">请先选择左侧项目</div>
      </div>
    );
  }

  return (
    <div className="panel panel-sessions">
      <div className="panel-header">
        <span>
          <button className="btn-collapse" onClick={onToggleCollapse} title="折叠会话栏">
            «
          </button>
          会话 · {project.name}
        </span>
        <button className="btn-add" onClick={() => setShowDialog(true)}>
          + 新增
        </button>
      </div>

      <div className="list">
        {sessions.length === 0 && <div className="empty">暂无会话</div>}
        {sessions.map((s) => (
          <div
            key={s.id}
            className={`list-item ${s.id === selectedId ? 'active' : ''}`}
            onClick={() => onSelect(s)}
          >
            <div className="list-item-main">
              <div className="list-item-title">
                <span className={`dot dot-${s.status}`} />
                {s.name}
                {s.agent_session_id && (
                  <span className="resume-badge" title={`恢复会话 ${s.agent_session_id}`}>
                    ↻ 恢复
                  </span>
                )}
              </div>
              <div className="list-item-sub" title={s.command}>
                [{MODE_LABEL[s.mode] ?? s.mode}] {s.command}
              </div>
            </div>
            <div className="session-actions">
              {s.status === 'running' ? (
                <button className="btn-mini" onClick={(e) => stop(s, e)}>
                  停止
                </button>
              ) : (
                <button className="btn-mini" onClick={(e) => start(s, e)}>
                  启动
                </button>
              )}
              <button className="btn-icon" onClick={(e) => openEdit(s, e)} title="编辑">
                ✎
              </button>
              <button className="btn-del" onClick={(e) => remove(s, e)} title="删除">
                ×
              </button>
            </div>
          </div>
        ))}
      </div>

      {showDialog && (
        <NewSessionDialog
          projectId={project.id}
          onDone={refresh}
          onClose={() => setShowDialog(false)}
        />
      )}
      {editing && (
        <NewSessionDialog
          projectId={project.id}
          session={editing}
          onDone={refresh}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
