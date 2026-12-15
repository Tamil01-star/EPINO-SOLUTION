import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  MessageSquareText,
  Phone,
  Search,
} from 'lucide-react';
import { PROJECT_STAGES, TrackedInquiry } from '../types/project';

const STATUS_LABELS: Record<string, { label: string; badgeClass: string }> = {
  new: { label: 'Received', badgeClass: 'bg-[#EEF4FF] text-[#2457D6]' },
  reviewed: { label: 'Under Review', badgeClass: 'bg-[#EEF4FF] text-[#2457D6]' },
  in_progress: { label: 'In Progress', badgeClass: 'bg-[#FEF3C7] text-[#B45309]' },
  testing: { label: 'Testing & QA', badgeClass: 'bg-[#EEF4FF] text-[#2457D6]' },
  responded: { label: 'Team Responded', badgeClass: 'bg-[#ECFDF5] text-[#16A36A]' },
  completed: { label: 'Completed', badgeClass: 'bg-[#ECFDF5] text-[#16A36A]' },
};

export const TrackProjectPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialEmail = searchParams.get('email') || '';

  const [emailInput, setEmailInput] = useState(initialEmail);
  const [searchedEmail, setSearchedEmail] = useState('');
  const [projects, setProjects] = useState<TrackedInquiry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runLookup = useCallback(async (emailToSearch: string) => {
    const clean = emailToSearch.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError('Please enter the valid email address you used when submitting your project.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const res = await fetch(`/api/track?email=${encodeURIComponent(clean)}`);
      const data = (await res.json().catch(() => null)) as {
        projects?: TrackedInquiry[];
        error?: string;
      } | null;

      if (!res.ok) {
        throw new Error(data?.error || `Unable to retrieve tracking details (${res.status}).`);
      }

      setSearchedEmail(clean);
      setProjects(Array.isArray(data?.projects) ? data.projects : []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to look up project tracking right now. Please try again.'
      );
      setProjects([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialEmail.trim()) {
      void runLookup(initialEmail);
    }
  }, [initialEmail, runLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = emailInput.trim();
    if (clean) {
      setSearchParams({ email: clean });
    }
    void runLookup(clean);
  };

  return (
    <div>
      {/* Header & Email Lookup */}
      <section className="border-b border-[#E5EAF2] bg-[#F5F7FB] py-14 sm:py-18">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <p className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
            Client Project Portal
          </p>
          <h1 className="mt-2 text-3xl font-extrabold text-[#17233D] sm:text-4xl">
            Track Your Project Progress
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-[#64748B]">
            Enter the email address you registered with when submitting your inquiry to view
            live milestones, completion progress, and updates from the EPINO team.
          </p>

          <form
            onSubmit={handleSubmit}
            noValidate
            className="mx-auto mt-8 flex max-w-xl flex-col gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-3 shadow-xs sm:flex-row"
          >
            <div className="relative flex-1">
              <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="Enter your registered email address"
                aria-label="Registered email address"
                className="w-full rounded-xl bg-[#F5F7FB] py-3 pr-4 pl-10 text-sm text-[#17233D] transition-colors focus:bg-white focus:ring-2 focus:ring-[#2457D6]/20 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2457D6] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1D48B8] disabled:opacity-60"
            >
              <Search className="h-4 w-4" />
              {loading ? 'Checking...' : 'Track Project'}
            </button>
          </form>

          {error && (
            <p role="alert" className="mt-3 text-xs font-medium text-[#DC2626]">
              {error}
            </p>
          )}
        </div>
      </section>

      {/* Tracking Results */}
      <section className="bg-white py-14 sm:py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          {!searchedEmail && !loading && (
            <div className="rounded-2xl border border-[#E5EAF2] bg-[#F5F7FB] p-8 text-center">
              <p className="text-base font-bold text-[#17233D]">
                Ready to Check Your Project Status
              </p>
              <p className="mt-1.5 text-sm text-[#64748B]">
                Submit your registered email above to inspect real-time progress, delivery notes,
                and preview links.
              </p>
              <div className="mt-5">
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2457D6] hover:underline"
                >
                  Haven&apos;t submitted a project yet? Start a Project
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          )}

          {searchedEmail && !loading && projects.length === 0 && !error && (
            <div className="rounded-2xl border border-[#E5EAF2] bg-[#F5F7FB] p-10 text-center">
              <p className="text-base font-bold text-[#17233D]">
                No projects found for &ldquo;{searchedEmail}&rdquo;
              </p>
              <p className="mt-1.5 text-sm text-[#64748B]">
                Double-check the spelling of your registered email address, or submit a new
                project inquiry on our Contact page.
              </p>
              <Link
                to="/contact"
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2457D6] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1D48B8]"
              >
                Submit Project Inquiry
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {projects.length > 0 && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#17233D]">
                  Showing {projects.length} tracked{' '}
                  {projects.length === 1 ? 'project' : 'projects'} for{' '}
                  <span className="text-[#2457D6]">{searchedEmail}</span>
                </p>
                <button
                  type="button"
                  onClick={() => void runLookup(searchedEmail)}
                  className="text-xs font-semibold text-[#2457D6] hover:underline"
                >
                  Refresh Status
                </button>
              </div>

              {projects.map((item) => {
                const statusInfo = STATUS_LABELS[item.status] || {
                  label: item.status,
                  badgeClass: 'bg-[#EEF4FF] text-[#2457D6]',
                };
                const stageIndex = PROJECT_STAGES.findIndex(
                  (s) => s.toLowerCase() === item.projectStage.toLowerCase()
                );

                return (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-sm sm:p-8"
                  >
                    <div className="flex flex-col justify-between gap-4 border-b border-[#E5EAF2] pb-5 sm:flex-row sm:items-start">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-[#17233D] px-2.5 py-1 font-['JetBrains_Mono'] text-xs font-semibold text-white">
                            {item.trackingCode}
                          </span>
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${statusInfo.badgeClass}`}
                          >
                            {statusInfo.label}
                          </span>
                          <span className="rounded-md bg-[#F5F7FB] px-2.5 py-1 text-xs font-semibold text-[#17233D]">
                            {item.projectType}
                          </span>
                        </div>
                        <h2 className="mt-3 text-xl font-bold text-[#17233D]">
                          {item.company} — {item.name}
                        </h2>
                      </div>

                      <div className="text-left sm:text-right">
                        <p className="text-xs font-medium text-[#64748B]">Completion</p>
                        <p className="text-2xl font-extrabold text-[#2457D6]">
                          {item.progressPercent}%
                        </p>
                      </div>
                    </div>

                    {/* Progress Bar & Milestone Stages */}
                    <div className="mt-6">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-[#17233D]">
                          Current Stage: <span className="text-[#2457D6]">{item.projectStage}</span>
                        </span>
                        <span className="text-[#64748B]">{item.progressPercent}% Complete</span>
                      </div>
                      <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#EEF2F8]">
                        <div
                          className="h-full rounded-full bg-[#2457D6] transition-all duration-300"
                          style={{ width: `${item.progressPercent}%` }}
                        />
                      </div>

                      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                        {PROJECT_STAGES.map((stage, idx) => {
                          const completed = stageIndex >= 0 && idx <= stageIndex;
                          const isCurrent = idx === stageIndex;
                          return (
                            <div
                              key={stage}
                              className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
                                isCurrent
                                  ? 'border-[#2457D6] bg-[#EEF4FF] text-[#2457D6]'
                                  : completed
                                    ? 'border-[#16A36A]/30 bg-[#ECFDF5] text-[#16A36A]'
                                    : 'border-[#E5EAF2] bg-[#F5F7FB] text-[#64748B]'
                              }`}
                            >
                              <div className="flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                                <span className="truncate">{stage}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Team Update Notes & Meta */}
                    <div className="mt-6 grid gap-4 md:grid-cols-12">
                      <div className="rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-4 md:col-span-8">
                        <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                          <MessageSquareText className="h-3.5 w-3.5" />
                          Latest Team Update
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-[#17233D]">
                          {item.adminNotes
                            ? item.adminNotes
                            : 'Your inquiry has been logged and assigned to the EPINO engineering team. Updates will appear here as milestones progress.'}
                        </p>
                      </div>

                      <div className="space-y-3 rounded-xl border border-[#E5EAF2] bg-white p-4 text-xs md:col-span-4">
                        <div className="flex items-center gap-2 text-[#64748B]">
                          <Calendar className="h-3.5 w-3.5 text-[#2457D6]" />
                          <span>
                            <strong className="text-[#17233D]">Estimated Delivery:</strong>{' '}
                            {item.estimatedDelivery || 'To be confirmed'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[#64748B]">
                          <Clock className="h-3.5 w-3.5 text-[#2457D6]" />
                          <span>
                            <strong className="text-[#17233D]">Last Updated:</strong>{' '}
                            {new Date(item.updatedAt).toLocaleString()}
                          </span>
                        </div>
                        {item.phone && (
                          <div className="flex items-center gap-2 text-[#64748B]">
                            <Phone className="h-3.5 w-3.5 text-[#2457D6]" />
                            <span>
                              <strong className="text-[#17233D]">Contact Phone:</strong>{' '}
                              {item.phone}
                            </span>
                          </div>
                        )}
                        {item.livePreviewUrl && (
                          <a
                            href={item.livePreviewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2457D6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D48B8]"
                          >
                            Open Live Preview
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 border-t border-[#E5EAF2] pt-4">
                      <p className="text-xs font-bold tracking-wider text-[#64748B] uppercase">
                        Registered Project Scope
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">
                        {item.description}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
