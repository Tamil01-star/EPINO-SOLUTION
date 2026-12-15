import React, { useEffect, useState } from 'react';
import { X, ExternalLink, Github, CheckCircle2, Code2, Maximize2, Monitor } from 'lucide-react';
import { ProjectItem } from '../types/project';

interface ProjectDetailModalProps {
  project: ProjectItem | null;
  onClose: () => void;
}

export const ProjectDetailModal: React.FC<ProjectDetailModalProps> = ({ project, onClose }) => {
  const [viewMode, setViewMode] = useState<'viewport' | 'full'>('viewport');

  useEffect(() => {
    setViewMode('viewport');
  }, [project?.id]);

  useEffect(() => {
    if (!project) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [project, onClose]);

  if (!project) return null;

  const activeImage =
    viewMode === 'full' && project.fullPageImage ? project.fullPageImage : project.previewImage;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17233D]/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E5EAF2] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5EAF2] bg-[#F5F7FB] px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#2457D6]">{project.category}</span>
              <span className="text-[#CBD5E1]">•</span>
              <span className="font-['JetBrains_Mono'] text-xs text-[#64748B]">
                {project.repoName}
              </span>
            </div>
            <h2 id="project-modal-title" className="mt-0.5 text-xl font-bold text-[#17233D]">
              {project.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5EAF2] bg-white text-[#64748B] transition-colors hover:text-[#17233D]"
            aria-label="Close project details"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6">
          <div className="overflow-hidden rounded-xl border border-[#E5EAF2] bg-[#F5F7FB]">
            {project.fullPageImage && (
              <div className="flex items-center justify-between border-b border-[#E5EAF2] bg-white px-4 py-2.5">
                <span className="text-xs font-medium text-[#64748B]">
                  Live Website Capture ({viewMode === 'viewport' ? 'Desktop 1440×900' : 'Full Page'})
                </span>
                <div className="inline-flex rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('viewport')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      viewMode === 'viewport'
                        ? 'bg-white text-[#2457D6] shadow-xs'
                        : 'text-[#64748B] hover:text-[#17233D]'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('full')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      viewMode === 'full'
                        ? 'bg-white text-[#2457D6] shadow-xs'
                        : 'text-[#64748B] hover:text-[#17233D]'
                    }`}
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    Full Page
                  </button>
                </div>
              </div>
            )}

            <div className={viewMode === 'full' ? 'max-h-[420px] overflow-y-auto' : 'aspect-[16/10]'}>
              <img
                src={activeImage}
                alt={`${project.title} screenshot`}
                className={
                  viewMode === 'full'
                    ? 'w-full object-contain'
                    : 'h-full w-full object-cover object-top'
                }
              />
            </div>
          </div>

          {project.screenshotNote && (
            <p className="mt-3 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3.5 py-2 text-xs text-[#64748B]">
              {project.screenshotNote}
            </p>
          )}

          <div className="mt-6 grid gap-6 md:grid-cols-12">
            <div className="md:col-span-7">
              <h3 className="text-sm font-bold tracking-wide text-[#17233D] uppercase">
                Project Overview
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#64748B]">
                {project.fullDescription}
              </p>

              <h3 className="mt-6 text-sm font-bold tracking-wide text-[#17233D] uppercase">
                Verified Capabilities & Features
              </h3>
              <ul className="mt-3 space-y-2">
                {project.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5 text-sm text-[#17233D]">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A36A]" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-5 md:col-span-5">
              <div className="rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-4">
                <h3 className="text-xs font-bold tracking-wider text-[#17233D] uppercase">
                  Technology Stack
                </h3>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {project.technologies.map((tech) => (
                    <span
                      key={tech}
                      className="rounded-md border border-[#E5EAF2] bg-white px-2.5 py-1 font-['JetBrains_Mono'] text-xs font-medium text-[#17233D]"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#E5EAF2] bg-white p-4">
                <h3 className="text-xs font-bold tracking-wider text-[#17233D] uppercase">
                  Project Links
                </h3>
                <div className="mt-3 flex flex-col gap-2.5">
                  {project.liveUrl ? (
                    <a
                      href={project.liveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2457D6] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D48B8]"
                    >
                      Open Live Deployment
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : (
                    <div className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-4 py-2.5 text-sm font-semibold text-[#64748B]">
                      <Code2 className="h-4 w-4 text-[#2457D6]" />
                      Source Code Available
                    </div>
                  )}

                  <a
                    href={project.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#E5EAF2] bg-white px-4 py-2.5 text-sm font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
                  >
                    <Github className="h-4 w-4" />
                    View GitHub Repository
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
