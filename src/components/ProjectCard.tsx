import React, { useState } from 'react';
import { ArrowUpRight, ExternalLink, Github, Code2, Eye } from 'lucide-react';
import { ProjectItem } from '../types/project';

interface ProjectCardProps {
  project: ProjectItem;
  onSelect: (project: ProjectItem) => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({ project, onSelect }) => {
  const [imgError, setImgError] = useState(false);

  const fallbackImage = '/projects/placeholders/engineering-library-placeholder.svg';
  const imageSrc = imgError ? fallbackImage : project.previewImage;

  const statusBadge = () => {
    if (project.status === 'Live Deployed') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#16A36A]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#16A36A]" />
          Live Deployed
        </span>
      );
    }
    if (project.status === 'Screenshot Pending') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-2.5 py-1 text-[11px] font-semibold text-[#B45309]">
          Screenshot Pending
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF4FF] px-2.5 py-1 text-[11px] font-semibold text-[#2457D6]">
        Source Code Available
      </span>
    );
  };

  return (
    <article className="epino-card flex h-full flex-col overflow-hidden">
      <button
        type="button"
        onClick={() => onSelect(project)}
        className="group relative block aspect-[16/10] w-full overflow-hidden border-b border-[#E5EAF2] bg-[#F5F7FB] text-left focus:outline-none"
        aria-label={`View details for ${project.title}`}
      >
        <img
          src={imageSrc}
          alt={`${project.title} preview`}
          loading="lazy"
          onError={() => setImgError(true)}
          style={{ objectPosition: project.imagePosition || 'top center' }}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#17233D]/25 via-transparent to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
        <span className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-[#17233D] opacity-0 shadow-sm transition-opacity duration-200 group-hover:opacity-100">
          <Eye className="h-3.5 w-3.5 text-[#2457D6]" />
          Inspect Project
        </span>
      </button>

      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wide text-[#2457D6]">
            {project.category}
          </span>
          {statusBadge()}
        </div>

        <h3 className="mt-2.5 text-lg font-bold text-[#17233D]">
          <button
            type="button"
            onClick={() => onSelect(project)}
            className="text-left transition-colors hover:text-[#2457D6] focus:outline-none"
          >
            {project.title}
          </button>
        </h3>

        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#64748B]">
          {project.shortDescription}
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {project.technologies.slice(0, 4).map((tech) => (
            <span
              key={tech}
              className="rounded-md border border-[#E5EAF2] bg-[#F5F7FB] px-2 py-0.5 font-['JetBrains_Mono'] text-[11px] font-medium text-[#17233D]"
            >
              {tech}
            </span>
          ))}
          {project.technologies.length > 4 && (
            <span className="rounded-md border border-[#E5EAF2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
              +{project.technologies.length - 4}
            </span>
          )}
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[#E5EAF2] pt-4 mt-5">
          {project.liveUrl ? (
            <a
              href={project.liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2457D6] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D48B8]"
            >
              Live Demo
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <span className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs font-semibold text-[#64748B]">
              <Code2 className="h-3.5 w-3.5 text-[#2457D6]" />
              Source Code Available
            </span>
          )}

          <a
            href={project.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3.5 py-2 text-xs font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:bg-[#F5F7FB] hover:text-[#2457D6]"
          >
            <Github className="h-3.5 w-3.5" />
            GitHub
          </a>

          <button
            type="button"
            onClick={() => onSelect(project)}
            className="inline-flex items-center justify-center rounded-lg border border-[#E5EAF2] bg-white p-2 text-[#64748B] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
            aria-label={`Open full details for ${project.title}`}
            title="View full project details"
          >
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </article>
  );
};
