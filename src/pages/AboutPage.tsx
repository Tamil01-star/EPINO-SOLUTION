import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  Compass,
  Github,
  Target,
  UserCheck,
} from 'lucide-react';
import { COMPANY_INFO } from '../data/company';

export const AboutPage: React.FC = () => {
  const { about, founder } = COMPANY_INFO;

  return (
    <div>
      {/* Header */}
      <section className="border-b border-[#E5EAF2] bg-[#F5F7FB] py-14 sm:py-18">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
            <div>
              <p className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                About {COMPANY_INFO.name}
              </p>
              <h1 className="mt-2 max-w-3xl text-3xl font-extrabold text-[#17233D] sm:text-4xl">
                Engineering Practical, Scalable Digital Products
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-relaxed text-[#64748B]">
                {COMPANY_INFO.description}
              </p>
            </div>
            <div className="shrink-0 rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
              <img
                src="/epino-logo-full.png"
                alt="EPINO Solutions Official Brand Logo"
                className="h-28 w-auto object-contain"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Who We Are, Mission, Vision */}
      <section className="bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="epino-card p-6 sm:p-7">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#2457D6]">
                <Building2 className="h-5.5 w-5.5" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-[#17233D]">Who We Are</h2>
              <p className="mt-3 text-sm leading-relaxed text-[#64748B]">{about.whoWeAre}</p>
            </div>

            <div className="epino-card p-6 sm:p-7">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#2457D6]">
                <Target className="h-5.5 w-5.5" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-[#17233D]">Our Mission</h2>
              <p className="mt-3 text-sm leading-relaxed text-[#64748B]">{about.mission}</p>
            </div>

            <div className="epino-card p-6 sm:p-7">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#2457D6]">
                <Compass className="h-5.5 w-5.5" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-[#17233D]">Our Vision</h2>
              <p className="mt-3 text-sm leading-relaxed text-[#64748B]">{about.vision}</p>
            </div>
          </div>

          {/* Approach & Philosophy */}
          <div className="mt-12 grid gap-8 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#E5EAF2] bg-[#F5F7FB] p-6 sm:p-8 lg:col-span-7">
              <h2 className="text-xl font-bold text-[#17233D]">Our Approach</h2>
              <p className="mt-2 text-sm text-[#64748B]">
                Structured software delivery from discovery to production deployment.
              </p>
              <div className="mt-6 space-y-4">
                {about.approach.map((step, index) => (
                  <div
                    key={step.title}
                    className="flex gap-4 rounded-xl border border-[#E5EAF2] bg-white p-4"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2457D6] text-xs font-bold text-white">
                      0{index + 1}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#17233D]">{step.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-[#64748B]">
                        {step.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs sm:p-8 lg:col-span-5">
              <div className="flex items-center gap-2.5">
                <Award className="h-5 w-5 text-[#2457D6]" />
                <h2 className="text-xl font-bold text-[#17233D]">
                  Our Development Philosophy
                </h2>
              </div>
              <ul className="mt-6 space-y-4">
                {about.philosophy.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-3 rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-3.5 text-sm leading-relaxed text-[#17233D]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#16A36A]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Founder Profile */}
      <section className="border-t border-[#E5EAF2] bg-[#F5F7FB] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-sm sm:p-10">
            <div className="grid gap-8 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <div className="rounded-2xl border border-[#E5EAF2] bg-[#F5F7FB] p-6">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#17233D] text-xl font-extrabold tracking-wider text-white">
                    TB
                  </div>

                  <h2 className="mt-5 text-2xl font-bold text-[#17233D]">{founder.name}</h2>
                  <p className="mt-1 text-sm font-semibold text-[#2457D6]">
                    {founder.designation}
                  </p>

                  <div className="mt-5 space-y-2 border-t border-[#E5EAF2] pt-4 text-xs text-[#64748B]">
                    <p>
                      <span className="font-semibold text-[#17233D]">Institution:</span>{' '}
                      {founder.institution}
                    </p>
                    <p>
                      <span className="font-semibold text-[#17233D]">Department:</span>{' '}
                      {founder.department}
                    </p>
                  </div>

                  <div className="mt-6">
                    <a
                      href={founder.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#17233D] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#2457D6]"
                    >
                      <Github className="h-4 w-4" />
                      github.com/{founder.githubUsername}
                    </a>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-8">
                <div className="inline-flex items-center gap-2 rounded-full bg-[#EEF4FF] px-3 py-1 text-xs font-semibold text-[#2457D6]">
                  <UserCheck className="h-3.5 w-3.5" />
                  About Founder
                </div>

                <h3 className="mt-3 text-2xl font-bold text-[#17233D]">
                  Leadership & Engineering Focus
                </h3>

                <div className="mt-4 space-y-4 text-sm leading-relaxed text-[#64748B] sm:text-base">
                  {founder.biography.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>

                <div className="mt-7">
                  <h4 className="text-xs font-bold tracking-wider text-[#17233D] uppercase">
                    Professional Interests & Domains
                  </h4>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {founder.interests.map((interest) => (
                      <span
                        key={interest}
                        className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-1.5 text-xs font-semibold text-[#17233D]"
                      >
                        {interest}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-8 flex flex-wrap gap-3 border-t border-[#E5EAF2] pt-6">
                  <Link
                    to="/projects"
                    className="inline-flex items-center gap-2 rounded-lg bg-[#2457D6] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D48B8]"
                  >
                    Inspect Completed Projects
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    to="/contact"
                    className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF2] bg-white px-5 py-2.5 text-sm font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
                  >
                    Connect With EPINO
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
