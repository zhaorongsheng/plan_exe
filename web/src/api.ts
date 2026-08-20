export interface Workspace {
  id: number;
  name: string;
  created_at: string;
  project_count: number;
}

export interface Tag {
  id: number;
  name: string;
  color: string;
  created_at: string;
}

export interface Project {
  id: number;
  name: string;
  path: string;
  workspace_id: number | null;
  created_at: string;
  tags: Tag[];
}

export interface Session {
  id: number;
  project_id: number;
  name: string;
  mode: 'default' | 'skip-permissions' | 'custom';
  extra_args: string;
  command: string;
  status: 'stopped' | 'running' | 'exited';
  agent: string;
  agent_session_id: string | null;
  created_at: string;
}

export interface DirEntry {
  name: string;
  path: string;
}

export interface DirListing {
  path: string;
  parent: string | null;
  home: string;
  entries: DirEntry[];
  places: DirEntry[];
}

export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number | null;
}

export interface FileListing {
  path: string;
  parent: string | null;
  entries: FileEntry[];
}

async function req<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) msg = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  // 工作空间
  listWorkspaces: () => req<Workspace[]>('/api/workspaces'),
  createWorkspace: (name: string) =>
    req<Workspace>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  updateWorkspace: (id: number, name: string) =>
    req<Workspace>(`/api/workspaces/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteWorkspace: (id: number) => req<void>(`/api/workspaces/${id}`, { method: 'DELETE' }),
  listWorkspaceProjects: (workspaceId: number) =>
    req<Project[]>(`/api/workspaces/${workspaceId}/projects`),
  createProjectInWorkspace: (workspaceId: number, name: string, path: string, tags: string[] = []) =>
    req<Project>(`/api/workspaces/${workspaceId}/projects`, {
      method: 'POST',
      body: JSON.stringify({ name, path, tags }),
    }),

  listProjects: () => req<Project[]>('/api/projects'),
  createProject: (name: string, path: string, tags: string[] = []) =>
    req<Project>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name, path, tags }),
    }),
  updateProject: (id: number, patch: { name?: string; tags?: string[] }) =>
    req<Project>(`/api/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteProject: (id: number) => req<void>(`/api/projects/${id}`, { method: 'DELETE' }),

  listTags: () => req<Tag[]>('/api/tags'),

  listDir: (path?: string, hidden?: boolean) => {
    const params = new URLSearchParams();
    if (path) params.set('path', path);
    if (hidden) params.set('hidden', '1');
    const qs = params.toString();
    return req<DirListing>(`/api/fs/list${qs ? `?${qs}` : ''}`);
  },

  browseDir: (path?: string) =>
    req<FileListing>(`/api/fs/browse${path ? `?path=${encodeURIComponent(path)}` : ''}`),

  listSessions: (projectId: number) => req<Session[]>(`/api/projects/${projectId}/sessions`),
  createSession: (projectId: number, name: string, mode: string, extraArgs: string) =>
    req<Session>(`/api/projects/${projectId}/sessions`, {
      method: 'POST',
      body: JSON.stringify({ name, mode, extraArgs }),
    }),
  updateSession: (
    id: number,
    patch: { name?: string; mode?: string; extraArgs?: string },
  ) =>
    req<Session>(`/api/sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  startSession: (id: number, cols: number, rows: number) =>
    req<{ ok: boolean }>(`/api/sessions/${id}/start`, {
      method: 'POST',
      body: JSON.stringify({ cols, rows }),
    }),
  stopSession: (id: number) =>
    req<{ ok: boolean }>(`/api/sessions/${id}/stop`, { method: 'POST' }),
  deleteSession: (id: number) => req<void>(`/api/sessions/${id}`, { method: 'DELETE' }),
};
