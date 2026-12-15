import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FolderKanban } from 'lucide-react';

export const NotFoundPage: React.FC = () => {
  return (
    <section className="bg-white py-24 sm:py-32">
      <div className="mx-auto max-w-xl px-4 text-center sm:px-6">
        <span className="inline-flex rounded-full bg-[#EEF4FF] px-3.5 py-1 font-['JetBrains_Mono'] text-xs font-semibold text-[#2457D6]">
          404 — PAGE NOT FOUND
        </span>
        <h1 className="mt-4 text-3xl font-extrabold text-[#17233D] sm:text-4xl">
          The page you requested could not be found.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#64748B] sm:text-base">
          The URL may have changed or is unavailable. Return to the EPINO homepage or explore our
          verified projects portfolio.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg bg-[#2457D6] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1D48B8]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
          <Link
            to="/projects"
            className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-5 py-3 text-sm font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
          >
            <FolderKanban className="h-4 w-4" />
            Explore Projects
          </Link>
        </div>
      </div>
    </section>
  );
};
