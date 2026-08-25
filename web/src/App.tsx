import { useEffect, useState, useCallback } from 'react';
import { api, type Project, type Session, type Workspace } from './api';
import { WorkspaceBar } from './components/WorkspaceBar';
import { ProjectList } from './components/ProjectList';
import { SessionList } from './components/SessionList';
import { Terminal } from './components/Terminal';

export default function App() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState<Workspace | null>(null);

  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);

  // 已打开的会话（顶部 tab 展示），按打开顺序排列
  const [openSessions, setOpenSessions] = useState<Session[]>([]);

  // 打开会话：加入 tab 列表（已存在则复用并同步最新信息）并设为当前。
  // 若该会话属于其他项目（点击跨项目的 tab），自动切回其所属项目。
  const openSession = useCallback(
    (s: Session) => {
      setOpenSessions((prev) => {
        const idx = prev.findIndex((x) => x.id === s.id);
        if (idx === -1) return [...prev, s];
        const next = [...prev];
        next[idx] = s;
        return next;
      });
      setSelectedProject((cur) => {
        if (cur && cur.id === s.project_id) return cur;
        return projects.find((p) => p.id === s.project_id) ?? cur;
      });
      setSelectedSession(s);
    },
    [projects],
  );

  // 关闭 tab：移除并在需要时切到相邻 tab
  const closeSession = useCallback((id: number) => {
    setOpenSessions((prev) => {
      const idx = prev.findIndex((x) => x.id === id);
      if (idx === -1) return prev;
      const next = prev.filter((x) => x.id !== id);
      setSelectedSession((cur) => {
        if (cur?.id !== id) return cur;
        // 关闭的是当前会话：优先切到右侧，其次左侧，都没有则清空
        return next[idx] ?? next[idx - 1] ?? null;
      });
      return next;
    });
  }, []);

  // 折叠 / 全屏 布局状态
  const [projCollapsed, setProjCollapsed] = useState(false);
  const [sessCollapsed, setSessCollapsed] = useState(false);
  const [termFull, setTermFull] = useState(false);

  // 会话“启动”后自增，通知终端重建 WS 附着到新进程
  const [restartTick, setRestartTick] = useState(0);

  const refreshWorkspaces = useCallback(async () => {
    const list = await api.listWorkspaces();
    setWorkspaces(list);
    setSelectedWorkspace((cur) => {
      if (!cur) return list[0] ?? null;
      return list.find((w) => w.id === cur.id) ?? list[0] ?? null;
    });
  }, []);

  // 加载当前工作空间的项目
  const refreshProjects = useCallback(async () => {
    if (!selectedWorkspace) {
      setProjects([]);
      return;
    }
    const list = await api.listWorkspaceProjects(selectedWorkspace.id);
    setProjects(list);
    setSelectedProject((cur) => {
      if (!cur) return list[0] ?? null;
      return list.find((p) => p.id === cur.id) ?? list[0] ?? null;
    });
  }, [selectedWorkspace]);

  useEffect(() => {
    refreshWorkspaces().catch((e) => console.error(e));
  }, [refreshWorkspaces]);

  useEffect(() => {
    setSelectedProject(null);
    setSelectedSession(null);
    setOpenSessions([]); // 切换工作空间：清空已打开的会话 tab
    refreshProjects().catch((e) => console.error(e));
  }, [selectedWorkspace, refreshProjects]);

  // 切换项目时只清空当前选中会话；tab 跨项目保留，
  // 若新项目下已有打开的 tab，则自动选中其中第一个
  useEffect(() => {
    if (!selectedProject) {
      setSelectedSession(null);
      return;
    }
    setSelectedSession((cur) => {
      // 当前会话已属于该项目（含点击跨项目 tab 时同时切项目的情况）：保持不变
      if (cur && cur.project_id === selectedProject.id) return cur;
      return openSessions.find((s) => s.project_id === selectedProject.id) ?? null;
    });
    // openSessions 变化不应重跑本效果（仅项目切换时决定选中）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProject?.id]);

  // 会话列表刷新后同步 tab：更新名称/状态，并移除已删除的会话。
  // 注意：list 只含“当前刷新项目”的会话，其他项目的 tab 必须原样保留。
  const syncSessions = useCallback((list: Session[], projectId: number) => {
    setOpenSessions((prev) => {
      const next = prev
        .map((t) => {
          if (t.project_id !== projectId) return t; // 其他项目的 tab：保留
          return list.find((s) => s.id === t.id) ?? null; // 本项目：更新或已删除
        })
        .filter((s): s is Session => s !== null);
      const changed =
        next.length !== prev.length || next.some((s, i) => s !== prev[i]);
      return changed ? next : prev;
    });
    setSelectedSession((cur) => {
      if (!cur || cur.project_id !== projectId) return cur;
      return list.find((s) => s.id === cur.id) ?? null;
    });
  }, []);

  const gridColumns = termFull
    ? '1fr'
    : `${projCollapsed ? '44px' : '260px'} ${sessCollapsed ? '44px' : '320px'} 1fr`;

  return (
    <div className="app-shell">
      <WorkspaceBar
        workspaces={workspaces}
        selectedId={selectedWorkspace?.id ?? null}
        onSelect={setSelectedWorkspace}
        onChanged={refreshWorkspaces}
        openSessions={openSessions}
        activeSessionId={selectedSession?.id ?? null}
        onSelectSession={openSession}
        onCloseSession={closeSession}
        projects={projects}
      />
      <div
        className={`app ${termFull ? 'term-full' : ''}`}
        style={{ gridTemplateColumns: gridColumns }}
      >
        <ProjectList
          workspace={selectedWorkspace}
          projects={projects}
          selectedId={selectedProject?.id ?? null}
          onSelect={setSelectedProject}
          onChanged={refreshProjects}
          collapsed={projCollapsed}
          onToggleCollapse={() => setProjCollapsed((v) => !v)}
        />
        <SessionList
          project={selectedProject}
          selectedId={selectedSession?.id ?? null}
          onSelect={openSession}
          collapsed={sessCollapsed}
          onToggleCollapse={() => setSessCollapsed((v) => !v)}
          onStarted={() => setRestartTick((t) => t + 1)}
          onSessionsRefreshed={syncSessions}
        />
        <Terminal
          session={selectedSession}
          fullscreen={termFull}
          onToggleFullscreen={() => setTermFull((v) => !v)}
          restartTick={restartTick}
        />
      </div>
    </div>
  );
}
