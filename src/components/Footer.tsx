import React from 'react';
import { Link } from 'react-router-dom';
import { Github, Mail, ArrowUpRight } from 'lucide-react';
import { EpinoLogo } from './EpinoLogo';
import { COMPANY_INFO } from '../data/company';

export const Footer: React.FC = () => {
  return (
    <footer className="border-t border-[#E5EAF2] bg-[#F5F7FB]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <EpinoLogo />
            <p className="mt-4 text-sm font-semibold text-[#17233D]">
              "{COMPANY_INFO.tagline}"
            </p>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-[#64748B]">
              {COMPANY_INFO.description}
            </p>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-xs font-semibold tracking-wider text-[#17233D] uppercase">
              Quick Links
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {[
                { label: 'Home', to: '/' },
                { label: 'About', to: '/about' },
                { label: 'Services', to: '/services' },
                { label: 'Projects', to: '/projects' },
                { label: 'Technologies', to: '/technologies' },
                { label: 'Track Project', to: '/track' },
                { label: 'Contact', to: '/contact' },
              ].map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="text-[#64748B] transition-colors hover:text-[#2457D6]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-xs font-semibold tracking-wider text-[#17233D] uppercase">
              Leadership & Engineering
            </h3>
            <div className="mt-4 rounded-xl border border-[#E5EAF2] bg-white p-4">
              <p className="text-xs font-medium text-[#64748B]">Developer</p>
              <p className="mt-0.5 text-sm font-bold text-[#17233D]">
                {COMPANY_INFO.founder.name}
              </p>
              <p className="text-xs text-[#64748B]">
                {COMPANY_INFO.founder.designation}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={COMPANY_INFO.founder.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-1.5 text-xs font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
                >
                  <Github className="h-3.5 w-3.5" />
                  GitHub Profile
                  <ArrowUpRight className="h-3 w-3" />
                </a>
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#EEF4FF] px-3 py-1.5 text-xs font-semibold text-[#2457D6] transition-colors hover:bg-[#DFEAFE]"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Start a Project
                </Link>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-[#E5EAF2] pt-6 text-xs text-[#64748B] sm:flex-row sm:items-center">
          <p>
            © {new Date().getFullYear()} {COMPANY_INFO.brandIdentity}. All rights reserved.
          </p>
          <p>Built with React, TypeScript & Tailwind CSS — Light Corporate Edition</p>
        </div>
      </div>
    </footer>
  );
};
