export type ProjectCategory =
  | 'Web Applications'
  | 'AI Applications'
  | 'Educational Platforms'
  | 'Engineering Projects'
  | 'Utility Applications';

export type ProjectStatus =
  | 'Live Deployed'
  | 'Source Code Available'
  | 'Screenshot Pending';

export interface ProjectItem {
  id: string;
  repoName: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
  category: ProjectCategory;
  status: ProjectStatus;
  technologies: string[];
  githubUrl: string;
  liveUrl: string | null;
  previewImage: string;
  fullPageImage?: string;
  imagePosition?: string;
  hasRealScreenshot: boolean;
  screenshotNote?: string;
  features: string[];
  featured: boolean;
  visible: boolean;
  sourceType: 'verified-portfolio' | 'github-discovered' | 'admin-added';
  lastUpdated?: string;
}

export interface GitHubRepoSummary {
  id: number;
  name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  topics?: string[];
  pushed_at: string;
  fork: boolean;
}

export interface ServiceItem {
  id: string;
  title: string;
  shortSummary: string;
  description: string;
  deliverables: string[];
  iconName:
    | 'Globe'
    | 'Layers'
    | 'AppWindow'
    | 'Bot'
    | 'LayoutDashboard'
    | 'GraduationCap'
    | 'Workflow'
    | 'Palette'
    | 'Code2';
}

export interface TechnologyItem {
  name: string;
  role: string;
  verifiedIn: string[];
}

export interface TechnologyCategory {
  id: string;
  title: string;
  subtitle: string;
  items: TechnologyItem[];
}
