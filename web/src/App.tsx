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
    refreshProjects().catch((e) => console.error(e));
  }, [selectedWorkspace, refreshProjects]);

  // 切换项目时清空选中会话
  useEffect(() => {
    setSelectedSession(null);
  }, [selectedProject?.id]);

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
          onSelect={setSelectedSession}
          collapsed={sessCollapsed}
          onToggleCollapse={() => setSessCollapsed((v) => !v)}
          onStarted={() => setRestartTick((t) => t + 1)}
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
