import React from 'react';
import { CheckCircle2, Clock, Code2, ShieldCheck } from 'lucide-react';
import { ContactForm } from '../components/ContactForm';
import { COMPANY_INFO } from '../data/company';

export const ContactPage: React.FC = () => {
  return (
    <div>
      <section className="border-b border-[#E5EAF2] bg-[#F5F7FB] py-14 sm:py-18">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
            Contact EPINO
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-extrabold text-[#17233D] sm:text-4xl">
            Start a Project With {COMPANY_INFO.brandIdentity}
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-[#64748B]">
            Share your requirements for a modern website, web application, educational portal, AI
            solution, or custom software platform.
          </p>
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-5">
              <div className="rounded-2xl border border-[#E5EAF2] bg-[#F5F7FB] p-6">
                <h2 className="text-lg font-bold text-[#17233D]">What to Include</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
                  Providing clear scope details helps us evaluate technical architecture and
                  project timelines accurately.
                </p>
                <ul className="mt-5 space-y-3">
                  {[
                    'Target users and primary business or educational objective',
                    'Required integrations (auth, database, AI APIs, or IoT hardware)',
                    'Preferred timeline and key milestones',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm text-[#17233D]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A36A]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
                <div className="rounded-xl border border-[#E5EAF2] bg-white p-5">
                  <div className="flex items-center gap-2.5 text-sm font-bold text-[#17233D]">
                    <Code2 className="h-4.5 w-4.5 text-[#2457D6]" />
                    Direct Engineering Leadership
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
                    Led by {COMPANY_INFO.founder.name} ({COMPANY_INFO.founder.designation}).
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5EAF2] bg-white p-5">
                  <div className="flex items-center gap-2.5 text-sm font-bold text-[#17233D]">
                    <ShieldCheck className="h-4.5 w-4.5 text-[#16A36A]" />
                    Honest Form Delivery
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
                    Submissions route directly through the configured secure form endpoint—never
                    faked when disconnected.
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5EAF2] bg-white p-5">
                  <div className="flex items-center gap-2.5 text-sm font-bold text-[#17233D]">
                    <Clock className="h-4.5 w-4.5 text-[#2457D6]" />
                    Structured Execution
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
                    Clear scope alignment, modular builds, and verified deployment checks.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <ContactForm />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
