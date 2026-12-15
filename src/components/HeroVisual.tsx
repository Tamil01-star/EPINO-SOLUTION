import React from 'react';
import { CheckCircle2, Code2, Cpu, Globe, ShieldCheck } from 'lucide-react';

export const HeroVisual: React.FC = () => {
  return (
    <div className="relative mx-auto w-full max-w-lg lg:max-w-none">
      <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-[0_20px_50px_-15px_rgba(23,35,61,0.1)] sm:p-6">
        <div className="flex items-center justify-between border-b border-[#E5EAF2] pb-4">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#CBD5E1]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#CBD5E1]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#CBD5E1]" />
            <span className="ml-2 font-['JetBrains_Mono'] text-xs font-medium text-[#64748B]">
              epino-engineering-workspace
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#16A36A]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#16A36A]" />
            Production Ready
          </span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#2457D6]">
              <Code2 className="h-4 w-4" />
              Application Architecture
            </div>
            <pre className="mt-3 overflow-x-auto text-[11px] leading-relaxed text-[#17233D]">
{`interface Solution {
  frontend: "React + TS";
  backend: "Node / APIs";
  cloud: "Postgres / Firebase";
  theme: "Corporate Light";
}`}
            </pre>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5EAF2] bg-white p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FF] text-[#2457D6]">
                <Globe className="h-4.5 w-4.5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#17233D]">Web & Cloud Systems</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#64748B]">
                  Responsive interfaces backed by verified REST & database layers.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FF] text-[#2457D6]">
                <Cpu className="h-4.5 w-4.5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#17233D]">AI & IoT Integration</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#64748B]">
                  Conversational workflows, RFID systems & real-time sensor telemetry.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#17233D]">
              <ShieldCheck className="h-4 w-4 text-[#16A36A]" />
              Delivery Standards
            </div>
            <span className="text-[11px] font-medium text-[#64748B]">
              Clean UI • Verified Code • Cross-Device
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              'Type-Safe Code',
              'Encrypted Storage',
              'Responsive Layouts',
              'API Integration',
              'Live Deployments',
              'SEO Structured',
            ].map((item) => (
              <div
                key={item}
                className="flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#17233D]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A36A]" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
