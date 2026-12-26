import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search, AlertCircle } from 'lucide-react';
import { useProjectStore } from '../context/ProjectStoreContext';
import { ProjectCard } from '../components/ProjectCard';
import { ProjectDetailModal } from '../components/ProjectDetailModal';
import { ProjectCategory, ProjectItem } from '../types/project';
import { COMPANY_INFO } from '../data/company';

const CATEGORIES: Array<'All Projects' | ProjectCategory> = [
  'All Projects',
  'UI Design',
  'Web Applications',
  'AI Applications',
  'Educational Platforms',
  'Engineering Projects',
  'Utility Applications',
];

export const ProjectsPage: React.FC = () => {
  const { visibleProjects } = useProjectStore();
  const [selectedCategory, setSelectedCategory] = useState<'All Projects' | ProjectCategory>(
    'All Projects'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleProjects.filter((project) => {
      const matchesCategory =
        selectedCategory === 'All Projects' || project.category === selectedCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        project.title.toLowerCase().includes(q) ||
        project.shortDescription.toLowerCase().includes(q) ||
        project.category.toLowerCase().includes(q) ||
        project.technologies.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [visibleProjects, selectedCategory, searchQuery]);

  const pendingScreenshots = visibleProjects.filter((p) => !p.hasRealScreenshot && p.liveUrl);

  return (
    <div>
      {/* Header */}
      <section className="border-b border-[#E5EAF2] bg-[#F5F7FB] py-14 sm:py-18">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <p className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                Verified Portfolio
              </p>
              <h1 className="mt-2 text-3xl font-extrabold text-[#17233D] sm:text-4xl">
                Our Projects
              </h1>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#64748B]">
                Live web deployments, AI platforms, educational portals, and IoT engineering
                systems built by {COMPANY_INFO.brandIdentity}—complete with live previews and
                technical overviews.
              </p>
            </div>

            <Link
              to="/contact"
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#2457D6] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D48B8]"
            >
              Start a Similar Project
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Search & Category Filters */}
          <div className="mt-8 flex flex-col gap-4 rounded-2xl border border-[#E5EAF2] bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const active = selectedCategory === cat;
                const count =
                  cat === 'All Projects'
                    ? visibleProjects.length
                    : visibleProjects.filter((p) => p.category === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#2457D6] text-white shadow-xs'
                        : 'bg-[#F5F7FB] text-[#64748B] hover:bg-[#EEF4FF] hover:text-[#17233D]'
                    }`}
                  >
                    <span>{cat}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-white text-[#64748B]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, stack, category..."
                aria-label="Search projects"
                className="w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] py-2 pr-3.5 pl-9 text-sm text-[#17233D] transition-colors focus:border-[#2457D6] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Projects Grid */}
      <section className="bg-white py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {filteredProjects.length === 0 ? (
            <div className="rounded-2xl border border-[#E5EAF2] bg-[#F5F7FB] p-12 text-center">
              <p className="text-base font-bold text-[#17233D]">
                No matching projects found for &ldquo;{searchQuery}&rdquo;.
              </p>
              <p className="mt-1.5 text-sm text-[#64748B]">
                Try clearing your search or switching back to All Projects.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All Projects');
                }}
                className="mt-5 rounded-lg bg-[#2457D6] px-4 py-2 text-xs font-semibold text-white"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredProjects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  onSelect={(p) => setSelectedProject(p)}
                />
              ))}
            </div>
          )}

          {/* Transparent status record for unavailable screenshots */}
          {pendingScreenshots.length > 0 && (
            <div className="mt-12 flex items-start gap-3 rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-4 text-xs text-[#64748B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#2457D6]" />
              <div>
                <span className="font-semibold text-[#17233D]">Preview Notice:</span>{' '}
                {pendingScreenshots.map((p) => p.title).join(', ')} currently displays a branded
                placeholder while its live deployment URL is unavailable. All other deployed
                applications display live captured previews.
              </div>
            </div>
          )}
        </div>
      </section>

      <ProjectDetailModal
        project={selectedProject}
        onClose={() => setSelectedProject(null)}
      />
    </div>
  );
};
