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

  // 打开会话：加入 tab 列表（已存在则复用并同步最新信息）并设为当前
  const openSession = useCallback((s: Session) => {
    setOpenSessions((prev) => {
      const idx = prev.findIndex((x) => x.id === s.id);
      if (idx === -1) return [...prev, s];
      const next = [...prev];
      next[idx] = s;
      return next;
    });
    setSelectedSession(s);
  }, []);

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

  // 切换项目时清空选中会话与 tab（tab 只展示当前项目下已打开的会话）
  useEffect(() => {
    setSelectedSession(null);
    setOpenSessions([]);
  }, [selectedProject?.id]);

  // 会话列表刷新后同步 tab：更新名称/状态，并移除已删除的会话
  const syncSessions = useCallback((list: Session[]) => {
    setOpenSessions((prev) => {
      const next = prev
        .map((t) => list.find((s) => s.id === t.id) ?? null)
        .filter((s): s is Session => s !== null);
      const changed =
        next.length !== prev.length ||
        next.some((s, i) => s !== prev[i]);
      return changed ? next : prev;
    });
    setSelectedSession((cur) => (cur ? list.find((s) => s.id === cur.id) ?? null : cur));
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
