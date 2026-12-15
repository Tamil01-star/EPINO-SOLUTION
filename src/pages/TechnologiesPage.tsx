import React from 'react';
import { Github, RefreshCw, CheckCircle2 } from 'lucide-react';
import { TECHNOLOGY_CATEGORIES } from '../data/technologies';
import { useProjectStore } from '../context/ProjectStoreContext';
import { COMPANY_INFO } from '../data/company';

export const TechnologiesPage: React.FC = () => {
  const { githubRepos, githubSyncStatus, syncGitHub } = useProjectStore();

  // Compute verified primary language counts directly from synced GitHub repositories when available
  const languageCounts = githubRepos.reduce<Record<string, number>>((acc, repo) => {
    if (repo.language) {
      acc[repo.language] = (acc[repo.language] || 0) + 1;
    }
    return acc;
  }, {});

  const sortedLanguages = Object.entries(languageCounts).sort((a, b) => b[1] - a[1]);

  return (
    <div>
      <section className="border-b border-[#E5EAF2] bg-[#F5F7FB] py-14 sm:py-18">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                Verified Stack
              </p>
              <h1 className="mt-2 max-w-3xl text-3xl font-extrabold text-[#17233D] sm:text-4xl">
                Technologies & Engineering Platforms
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-relaxed text-[#64748B]">
                Every technology presented below is actively verified across EPINO&apos;s public
                GitHub repositories and live production deployments.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void syncGitHub(true)}
                disabled={githubSyncStatus === 'loading'}
                className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF2] bg-white px-4 py-2.5 text-xs font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${githubSyncStatus === 'loading' ? 'animate-spin' : ''}`}
                />
                {githubSyncStatus === 'loading' ? 'Syncing GitHub...' : 'Refresh GitHub Data'}
              </button>
              <a
                href={COMPANY_INFO.founder.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-[#17233D] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#2457D6]"
              >
                <Github className="h-3.5 w-3.5" />
                Inspect Repositories
              </a>
            </div>
          </div>

          {sortedLanguages.length > 0 && (
            <div className="mt-8 rounded-xl border border-[#E5EAF2] bg-white p-4">
              <p className="text-xs font-bold tracking-wider text-[#64748B] uppercase">
                Live GitHub Primary Languages ({githubRepos.length} Public Repositories)
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {sortedLanguages.map(([lang, count]) => (
                  <span
                    key={lang}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-1.5 text-xs font-semibold text-[#17233D]"
                  >
                    <span>{lang}</span>
                    <span className="rounded bg-[#EEF4FF] px-1.5 py-0.5 font-['JetBrains_Mono'] text-[11px] text-[#2457D6]">
                      {count}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto max-w-7xl space-y-12 px-4 sm:px-6 lg:px-8">
          {TECHNOLOGY_CATEGORIES.map((category) => (
            <div
              key={category.id}
              className="rounded-2xl border border-[#E5EAF2] bg-[#F5F7FB] p-6 sm:p-8"
            >
              <div className="max-w-3xl">
                <h2 className="text-2xl font-bold text-[#17233D]">{category.title}</h2>
                <p className="mt-1.5 text-sm text-[#64748B]">{category.subtitle}</p>
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {category.items.map((tech) => (
                  <div
                    key={tech.name}
                    className="rounded-xl border border-[#E5EAF2] bg-white p-5 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-[#17233D]">{tech.name}</h3>
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A36A]" />
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">{tech.role}</p>

                    <div className="mt-4 border-t border-[#E5EAF2] pt-3">
                      <p className="text-[11px] font-semibold text-[#64748B] uppercase">
                        Verified In
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {tech.verifiedIn.map((projectName) => (
                          <span
                            key={projectName}
                            className="rounded-md bg-[#EEF4FF] px-2 py-0.5 text-[11px] font-medium text-[#2457D6]"
                          >
                            {projectName}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
