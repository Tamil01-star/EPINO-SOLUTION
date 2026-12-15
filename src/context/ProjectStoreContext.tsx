import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { INITIAL_PROJECTS } from '../data/projects';
import { GitHubRepoSummary, ProjectItem } from '../types/project';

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
  githubRepos: GitHubRepoSummary[];
  githubSyncStatus: 'idle' | 'loading' | 'synced' | 'rate-limited' | 'error';
  githubLastSyncedAt: number | null;
  syncGitHub: (force?: boolean) => Promise<void>;
  addProject: (project: ProjectItem) => void;
  updateProject: (id: string, updates: Partial<ProjectItem>) => void;
  deleteProject: (id: string) => void;
  resetProjectsToVerified: () => void;
}

const ProjectStoreContext = createContext<ProjectStoreContextValue | undefined>(undefined);

function loadStoredProjects(): ProjectItem[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) return INITIAL_PROJECTS;
    const parsed = JSON.parse(raw) as ProjectItem[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback to initial verified projects
  }
  return INITIAL_PROJECTS;
}

export const ProjectStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [projects, setProjects] = useState<ProjectItem[]>(() => loadStoredProjects());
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

      // Enrich matching verified projects with live pushed_at timestamp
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

  useEffect(() => {
    void syncGitHub(false);
  }, [syncGitHub]);

  const addProject = useCallback((project: ProjectItem) => {
    setProjects((prev) => [project, ...prev]);
  }, []);

  const updateProject = useCallback((id: string, updates: Partial<ProjectItem>) => {
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
  }, []);

  const deleteProject = useCallback((id: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const resetProjectsToVerified = useCallback(() => {
    setProjects(INITIAL_PROJECTS);
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(INITIAL_PROJECTS));
  }, []);

  const visibleProjects = projects.filter((p) => p.visible);

  return (
    <ProjectStoreContext.Provider
      value={{
        projects,
        visibleProjects,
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
