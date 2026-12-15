import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { TECHNOLOGY_CATEGORIES } from '../data/technologies';

export const TechnologiesPage: React.FC = () => {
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
                Every technology presented below is actively verified across EPINO&apos;s
                production applications, platforms, and engineering systems.
              </p>
            </div>

            <Link
              to="/projects"
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#2457D6] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D48B8]"
            >
              View Live Projects
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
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
                        Used In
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
