import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  Cpu,
  Github,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { COMPANY_INFO } from '../data/company';
import { SERVICES } from '../data/services';
import { TECHNOLOGY_CATEGORIES } from '../data/technologies';
import { useProjectStore } from '../context/ProjectStoreContext';
import { HeroVisual } from '../components/HeroVisual';
import { ProjectCard } from '../components/ProjectCard';
import { ServiceCard } from '../components/ServiceCard';
import { ProjectDetailModal } from '../components/ProjectDetailModal';
import { ProjectItem, ServiceItem } from '../types/project';

const HIGHLIGHT_ICONS = [Layers, GlobeIconPlaceholder, Sparkles, Compass];

function GlobeIconPlaceholder(props: { className?: string }) {
  return <Cpu {...props} />;
}

export const HomePage: React.FC = () => {
  const { visibleProjects } = useProjectStore();
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);
  const navigate = useNavigate();

  const featuredProjects = visibleProjects.filter((p) => p.featured).slice(0, 6);
  const homeServices = SERVICES.slice(0, 6);

  const handleServiceLearnMore = (service: ServiceItem) => {
    navigate(`/services#${service.id}`);
  };

  return (
    <div>
      {/* HERO SECTION */}
      <section className="epino-subtle-grid relative overflow-hidden border-b border-[#E5EAF2] bg-gradient-to-b from-white via-[#F9FBFF] to-[#F5F7FB]">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#D4E2FC] bg-[#EEF4FF] px-3.5 py-1.5 text-xs font-semibold text-[#2457D6]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2457D6]" />
                {COMPANY_INFO.brandIdentity} — {COMPANY_INFO.tagline}
              </div>

              <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-[#17233D] sm:text-4xl lg:text-[44px] lg:leading-[1.15]">
                {COMPANY_INFO.heroHeading}
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#64748B] sm:text-lg">
                {COMPANY_INFO.heroSubheading}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  to="/projects"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#2457D6] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#1D48B8]"
                >
                  Explore Our Projects
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF2] bg-white px-6 py-3.5 text-sm font-semibold text-[#17233D] shadow-xs transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
                >
                  Start a Project
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <HeroVisual />
            </div>
          </div>

          {/* COMPANY HIGHLIGHTS */}
          <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {COMPANY_INFO.highlights.map((highlight, idx) => {
              const Icon = HIGHLIGHT_ICONS[idx % HIGHLIGHT_ICONS.length];
              return (
                <div
                  key={highlight}
                  className="flex items-center gap-3.5 rounded-xl border border-[#E5EAF2] bg-white px-4 py-4 shadow-xs"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FF] text-[#2457D6]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-sm font-semibold text-[#17233D]">{highlight}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FEATURED PROJECTS */}
      <section className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                Verified Portfolio
              </p>
              <h2 className="mt-2 text-2xl font-bold text-[#17233D] sm:text-3xl">
                Featured Digital Solutions
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-[#64748B] sm:text-base">
                Real deployed web applications, AI platforms, educational portals, and IoT
                engineering systems built and maintained by EPINO.
              </p>
            </div>
            <Link
              to="/projects"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-4 py-2.5 text-sm font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
            >
              View All {visibleProjects.length} Projects
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {featuredProjects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onSelect={(p) => setSelectedProject(p)}
              />
            ))}
          </div>
        </div>
      </section>

      {/* SERVICES OVERVIEW */}
      <section className="border-y border-[#E5EAF2] bg-[#F5F7FB] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                Core Capabilities
              </p>
              <h2 className="mt-2 text-2xl font-bold text-[#17233D] sm:text-3xl">
                Software & Engineering Services
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-[#64748B] sm:text-base">
                End-to-end digital product engineering tailored for businesses, institutions, and
                technology ventures.
              </p>
            </div>
            <Link
              to="/services"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-4 py-2.5 text-sm font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
            >
              Explore All 9 Services
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {homeServices.map((service) => (
              <ServiceCard
                key={service.id}
                service={service}
                compact
                onLearnMore={handleServiceLearnMore}
              />
            ))}
          </div>
        </div>
      </section>

      {/* TECHNOLOGIES & FOUNDER SUMMARY */}
      <section className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#E5EAF2] bg-[#F5F7FB] p-7 lg:col-span-6">
              <p className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                About EPINO
              </p>
              <h2 className="mt-2 text-2xl font-bold text-[#17233D]">
                Led by Practical Engineering
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#64748B]">
                {COMPANY_INFO.founder.biography[0]} {COMPANY_INFO.founder.biography[2]}
              </p>

              <div className="mt-5 rounded-xl border border-[#E5EAF2] bg-white p-4">
                <p className="text-sm font-bold text-[#17233D]">{COMPANY_INFO.founder.name}</p>
                <p className="text-xs font-medium text-[#2457D6]">
                  {COMPANY_INFO.founder.designation}
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  {COMPANY_INFO.founder.department} • {COMPANY_INFO.founder.institution}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to="/about"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2457D6] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D48B8]"
                >
                  About Company & Founder
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href={COMPANY_INFO.founder.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-4 py-2.5 text-sm font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
                >
                  <Github className="h-4 w-4" />
                  GitHub Repositories
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5EAF2] bg-white p-7 shadow-xs lg:col-span-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                    Verified Tech Stack
                  </p>
                  <h2 className="mt-2 text-2xl font-bold text-[#17233D]">
                    Technologies We Ship With
                  </h2>
                </div>
                <Link
                  to="/technologies"
                  className="text-xs font-semibold text-[#2457D6] hover:underline"
                >
                  Full Stack →
                </Link>
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {TECHNOLOGY_CATEGORIES.map((cat) => (
                  <div
                    key={cat.id}
                    className="rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-4"
                  >
                    <h3 className="text-sm font-bold text-[#17233D]">{cat.title}</h3>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {cat.items.slice(0, 4).map((item) => (
                        <span
                          key={item.name}
                          className="rounded-md border border-[#E5EAF2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#17233D]"
                        >
                          {item.name}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* BOTTOM CTA */}
      <section className="border-t border-[#E5EAF2] bg-[#F5F7FB] py-14 sm:py-16">
        <div className="mx-auto max-w-5xl px-4 text-center sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E5EAF2] bg-white px-3.5 py-1 text-xs font-semibold text-[#16A36A]">
            <ShieldCheck className="h-4 w-4" />
            Ready for New Software & Web Engagements
          </div>
          <h2 className="mt-4 text-2xl font-bold text-[#17233D] sm:text-3xl">
            Have a Digital Product or Platform in Mind?
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-[#64748B] sm:text-base">
            Share your goals with {COMPANY_INFO.brandIdentity} and collaborate on a practical,
            scalable web or software solution.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 rounded-lg bg-[#2457D6] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#1D48B8]"
            >
              Start a Project
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/projects"
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF2] bg-white px-6 py-3 text-sm font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
            >
              Browse Verified Projects
            </Link>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-5 text-xs font-medium text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A]" />
              Clean Light Corporate Design
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A]" />
              Full-Stack & Embedded Capability
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A]" />
              Verified Live Deployments
            </span>
          </div>
        </div>
      </section>

      <ProjectDetailModal
        project={selectedProject}
        onClose={() => setSelectedProject(null)}
      />
    </div>
  );
};
