import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { INITIAL_PROJECTS } from '../data/projects';
import { GitHubRepoSummary, ProjectItem } from '../types/project';
import { getAdminSessionToken } from '../utils/adminAuth';

const PROJECTS_STORAGE_KEY = 'epino_projects_v1';
const GITHUB_CACHE_KEY = 'epino_github_repos_cache_v1';
const CACHE_TTL_MS = 30 * 60 * 1000;

interface GitHubCachePayload {
  fetchedAt: number;
  repos: GitHubRepoSummary[];
}

interface ProjectStoreContextValue {
  projects: ProjectItem[];
  visibleProjects: ProjectItem[];
  dbConnected: boolean;
  githubRepos: GitHubRepoSummary[];
  githubSyncStatus: 'idle' | 'loading' | 'synced' | 'rate-limited' | 'error';
  githubLastSyncedAt: number | null;
  syncGitHub: (force?: boolean) => Promise<void>;
  addProject: (project: ProjectItem) => Promise<void>;
  updateProject: (id: string, updates: Partial<ProjectItem>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  resetProjectsToVerified: () => Promise<void>;
}

const ProjectStoreContext = createContext<ProjectStoreContextValue | undefined>(undefined);

function loadStoredProjects(): ProjectItem[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) return INITIAL_PROJECTS;
    const parsed = JSON.parse(raw) as ProjectItem[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      const existingIds = new Set(parsed.map((p) => p.id));
      const missingBaseline = INITIAL_PROJECTS.filter((p) => !existingIds.has(p.id));
      return missingBaseline.length > 0 ? [...parsed, ...missingBaseline] : parsed;
    }
  } catch {
    // Fallback to initial verified projects
  }
  return INITIAL_PROJECTS;
}

function getAuthHeaders(): Record<string, string> {
  const token = getAdminSessionToken();
  return token
    ? { 'Content-Type': 'application/json', 'x-admin-token': token }
    : { 'Content-Type': 'application/json' };
}

export const ProjectStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [projects, setProjects] = useState<ProjectItem[]>(() => loadStoredProjects());
  const [dbConnected, setDbConnected] = useState(false);
  const [githubRepos, setGithubRepos] = useState<GitHubRepoSummary[]>([]);
  const [githubSyncStatus, setGithubSyncStatus] = useState<
    'idle' | 'loading' | 'synced' | 'rate-limited' | 'error'
  >('idle');
  const [githubLastSyncedAt, setGithubLastSyncedAt] = useState<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [projects]);

  // Load projects from Neon PostgreSQL API on startup
  useEffect(() => {
    let active = true;
    const loadFromDb = async () => {
      try {
        const res = await fetch('/api/projects');
        if (!res.ok) return;
        const data = (await res.json()) as { projects?: ProjectItem[] };
        if (active && Array.isArray(data.projects) && data.projects.length > 0) {
          setProjects(data.projects);
          setDbConnected(true);
        }
      } catch {
        // Fallback to local verified cache when API server is offline
      }
    };
    void loadFromDb();
    return () => {
      active = false;
    };
  }, []);

  const syncGitHub = useCallback(async (force = false) => {
    if (!force) {
      try {
        const cachedRaw = localStorage.getItem(GITHUB_CACHE_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as GitHubCachePayload;
          if (Date.now() - cached.fetchedAt < CACHE_TTL_MS && Array.isArray(cached.repos)) {
            setGithubRepos(cached.repos);
            setGithubLastSyncedAt(cached.fetchedAt);
            setGithubSyncStatus('synced');
            return;
          }
        }
      } catch {
        // Proceed with live fetch
      }
    }

    setGithubSyncStatus('loading');
    const username = import.meta.env.VITE_GITHUB_USERNAME || 'Tamil01-star';
    try {
      const response = await fetch(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100`,
        {
          headers: {
            Accept: 'application/vnd.github+json',
          },
        }
      );

      if (response.status === 403 || response.status === 429) {
        setGithubSyncStatus('rate-limited');
        return;
      }

      if (!response.ok) {
        setGithubSyncStatus('error');
        return;
      }

      const data = (await response.json()) as GitHubRepoSummary[];
      const now = Date.now();
      setGithubRepos(data);
      setGithubLastSyncedAt(now);
      setGithubSyncStatus('synced');
      try {
        localStorage.setItem(
          GITHUB_CACHE_KEY,
          JSON.stringify({ fetchedAt: now, repos: data } satisfies GitHubCachePayload)
        );
      } catch {
        // Ignore storage write error
      }

      setProjects((prev) =>
        prev.map((proj) => {
          const match = data.find(
            (r) => r.name.toLowerCase() === proj.repoName.toLowerCase()
          );
          if (!match) return proj;
          return {
            ...proj,
            lastUpdated: match.pushed_at,
          };
        })
      );
    } catch {
      setGithubSyncStatus('error');
    }
  }, []);

  // Public GitHub repository syncing is disabled on public pages.

  const addProject = useCallback(async (project: ProjectItem) => {
    setProjects((prev) => [project, ...prev]);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(project),
      });
      if (res.ok) {
        const data = (await res.json()) as { project?: ProjectItem };
        if (data.project) {
          setProjects((prev) => prev.map((p) => (p.id === project.id ? data.project! : p)));
          setDbConnected(true);
        }
      }
    } catch {
      // Kept in local state if API unreachable
    }
  }, []);

  const updateProject = useCallback(async (id: string, updates: Partial<ProjectItem>) => {
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
    try {
      const res = await fetch(`/api/projects?id=${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ id, ...updates }),
      });
      if (res.ok) {
        const data = (await res.json()) as { project?: ProjectItem };
        if (data.project) {
          setProjects((prev) => prev.map((p) => (p.id === id ? data.project! : p)));
          setDbConnected(true);
        }
      }
    } catch {
      // Kept in local state if API unreachable
    }
  }, []);

  const deleteProject = useCallback(async (id: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
    try {
      const res = await fetch(`/api/projects?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        setDbConnected(true);
      }
    } catch {
      // Kept in local state if API unreachable
    }
  }, []);

  const resetProjectsToVerified = useCallback(async () => {
    setProjects(INITIAL_PROJECTS);
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(INITIAL_PROJECTS));
    try {
      const res = await fetch('/api/projects?action=reset', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = (await res.json()) as { projects?: ProjectItem[] };
        if (Array.isArray(data.projects)) {
          setProjects(data.projects);
          setDbConnected(true);
        }
      }
    } catch {
      // Fallback already applied
    }
  }, []);

  const visibleProjects = projects.filter((p) => p.visible);

  return (
    <ProjectStoreContext.Provider
      value={{
        projects,
        visibleProjects,
        dbConnected,
        githubRepos,
        githubSyncStatus,
        githubLastSyncedAt,
        syncGitHub,
        addProject,
        updateProject,
        deleteProject,
        resetProjectsToVerified,
      }}
    >
      {children}
    </ProjectStoreContext.Provider>
  );
};

export function useProjectStore(): ProjectStoreContextValue {
  const ctx = useContext(ProjectStoreContext);
  if (!ctx) {
    throw new Error('useProjectStore must be used inside ProjectStoreProvider');
  }
  return ctx;
}
