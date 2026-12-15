import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, CheckCircle2, X } from 'lucide-react';
import { SERVICES } from '../data/services';
import { ServiceCard } from '../components/ServiceCard';
import { ServiceItem } from '../types/project';

export const ServicesPage: React.FC = () => {
  const [activeService, setActiveService] = useState<ServiceItem | null>(null);
  const location = useLocation();

  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace('#', '');
      const found = SERVICES.find((s) => s.id === id);
      if (found) setActiveService(found);
    }
  }, [location.hash]);

  return (
    <div>
      <section className="border-b border-[#E5EAF2] bg-[#F5F7FB] py-14 sm:py-18">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
            EPINO Solutions Services
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-extrabold text-[#17233D] sm:text-4xl">
            End-to-End Web, AI & Custom Software Development
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-[#64748B]">
            From corporate websites and interactive educational portals to AI-powered workflows and
            IoT telemetry dashboards, EPINO delivers reliable software engineered for real-world
            impact.
          </p>
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((service) => (
              <div key={service.id} id={service.id}>
                <ServiceCard service={service} onLearnMore={(s) => setActiveService(s)} />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-[#E5EAF2] bg-[#F5F7FB] py-14">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div>
            <h2 className="text-2xl font-bold text-[#17233D]">
              Need a Custom Combination of Services?
            </h2>
            <p className="mt-1.5 text-sm text-[#64748B]">
              Tell us about your platform goals and we will map a clear engineering scope.
            </p>
          </div>
          <Link
            to="/contact"
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#2457D6] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1D48B8]"
          >
            Request Project Consultation
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {activeService && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#17233D]/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveService(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-2xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                  Service Specification
                </span>
                <h2 className="mt-1 text-2xl font-bold text-[#17233D]">{activeService.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveService(null)}
                className="rounded-lg border border-[#E5EAF2] p-2 text-[#64748B] hover:text-[#17233D]"
                aria-label="Close service dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#64748B]">
              {activeService.description}
            </p>

            <div className="mt-6 rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-4">
              <h3 className="text-xs font-bold tracking-wider text-[#17233D] uppercase">
                Key Deliverables
              </h3>
              <ul className="mt-3 space-y-2">
                {activeService.deliverables.map((item) => (
                  <li key={item} className="flex items-center gap-2.5 text-sm text-[#17233D]">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A36A]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setActiveService(null)}
                className="rounded-lg border border-[#E5EAF2] px-4 py-2.5 text-sm font-semibold text-[#64748B] hover:text-[#17233D]"
              >
                Close
              </button>
              <Link
                to="/contact"
                onClick={() => setActiveService(null)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2457D6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D48B8]"
              >
                Start a Project
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
