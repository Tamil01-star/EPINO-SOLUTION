import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  Mail,
  MessageSquareText,
  Phone,
  Search,
} from 'lucide-react';
import { PROJECT_STAGES, ProjectPaymentItem, TrackedInquiry } from '../types/project';

declare global {
  interface Window {
    Cashfree?: (options: { mode: 'sandbox' | 'production' }) => {
      checkout: (options: {
        paymentSessionId: string;
        redirectTarget?: '_self' | '_blank' | '_top' | '_modal';
      }) => Promise<{ error?: { message?: string }; paymentDetails?: unknown }>;
    };
  }
}

function loadCashfreeSdk(): Promise<void> {
  if (typeof window !== 'undefined' && typeof window.Cashfree === 'function') {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://sdk.cashfree.com/js/v3/cashfree.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Cashfree Checkout SDK.')),
        { once: true }
      );
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Cashfree Checkout SDK.'));
    document.head.appendChild(script);
  });
}

const PAYMENT_STATUS_BADGES: Record<string, string> = {
  Pending: 'bg-[#FEF3C7] text-[#B45309]',
  'Payment Initiated': 'bg-[#EEF4FF] text-[#2457D6]',
  Paid: 'bg-[#ECFDF5] text-[#16A36A]',
  Failed: 'bg-[#FEF2F2] text-[#DC2626]',
  Cancelled: 'bg-[#F1F5F9] text-[#64748B]',
  Expired: 'bg-[#FEF2F2] text-[#B91C1C]',
};

function formatCurrency(amount: number, currency = 'INR'): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function formatDueDate(dateStr: string | null): string {
  if (!dateStr) return '';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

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
  const [initiatingPaymentId, setInitiatingPaymentId] = useState<string | null>(null);
  const [paymentFeedback, setPaymentFeedback] = useState<
    Record<string, { type: 'info' | 'error'; message: string }>
  >({});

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

  const verifyPaymentOnServer = useCallback(
    async (paymentId: string, clientEmail: string) => {
      try {
        const res = await fetch('/api/payments/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentId, clientEmail }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          verified?: boolean;
          paymentStatus?: string;
          message?: string;
          error?: string;
        } | null;

        if (data?.message || data?.error) {
          setPaymentFeedback((prev) => ({
            ...prev,
            [paymentId]: {
              type: data.paymentStatus === 'Paid' ? 'info' : res.ok ? 'info' : 'error',
              message: data.message || data.error || 'Status checked.',
            },
          }));
        }
      } catch {
        // Ignore silent verification network failure; user can click Refresh Status
      } finally {
        await runLookup(clientEmail);
      }
    },
    [runLookup]
  );

  const handlePayNow = async (payment: ProjectPaymentItem) => {
    setInitiatingPaymentId(payment.paymentId);
    setPaymentFeedback((prev) => {
      const next = { ...prev };
      delete next[payment.paymentId];
      return next;
    });

    try {
      // Only send identifiers; amount & status are enforced strictly on the backend.
      const res = await fetch('/api/payments/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentId: payment.paymentId,
          projectId: payment.projectId,
          clientEmail: searchedEmail,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        provider?: string;
        mode?: 'sandbox' | 'production';
        paymentSessionId?: string | null;
        checkoutUrl?: string | null;
        message?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        setPaymentFeedback((prev) => ({
          ...prev,
          [payment.paymentId]: {
            type: res.status === 503 ? 'info' : 'error',
            message:
              data?.message ||
              data?.error ||
              'Online payment gateway is not yet available. No charge has been made.',
          },
        }));
        return;
      }

      if (data.provider === 'cashfree' && data.paymentSessionId) {
        await loadCashfreeSdk();
        if (typeof window.Cashfree !== 'function') {
          throw new Error('Cashfree Checkout could not be initialized.');
        }
        const cashfree = window.Cashfree({
          mode: data.mode === 'production' ? 'production' : 'sandbox',
        });
        const checkoutResult = await cashfree.checkout({
          paymentSessionId: data.paymentSessionId,
          redirectTarget: '_modal',
        });
        if (checkoutResult?.error?.message) {
          setPaymentFeedback((prev) => ({
            ...prev,
            [payment.paymentId]: {
              type: 'error',
              message: checkoutResult.error!.message!,
            },
          }));
        }
        // Always verify server-side with Cashfree — never trust client checkout callback alone
        await verifyPaymentOnServer(payment.paymentId, searchedEmail);
        return;
      }

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      setPaymentFeedback((prev) => ({
        ...prev,
        [payment.paymentId]: {
          type: 'info',
          message: 'Payment session initialized. Refresh status after completing checkout.',
        },
      }));
    } catch (err) {
      setPaymentFeedback((prev) => ({
        ...prev,
        [payment.paymentId]: {
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Unable to reach the payment service right now. Please try again later.',
        },
      }));
    } finally {
      setInitiatingPaymentId(null);
    }
  };

  useEffect(() => {
    if (initialEmail.trim()) {
      const returnPaymentId = searchParams.get('payment_id');
      if (returnPaymentId) {
        void verifyPaymentOnServer(returnPaymentId, initialEmail.trim());
      } else {
        void runLookup(initialEmail);
      }
    }
  }, [initialEmail, runLookup, searchParams, verifyPaymentOnServer]);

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

                    {/* Payment Details — rendered ONLY when enabled by administrator */}
                    {Array.isArray(item.payments) && item.payments.length > 0 && (
                      <div className="mt-6 border-t border-[#E5EAF2] pt-5">
                        <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                          <CreditCard className="h-4 w-4" />
                          Payment Details
                        </div>

                        <div className="mt-3 space-y-3">
                          {item.payments
                            .filter((p) => p.paymentEnabled && p.paymentStatus !== 'Disabled')
                            .map((payment) => {
                              const statusBadge =
                                PAYMENT_STATUS_BADGES[payment.paymentStatus] ||
                                'bg-[#F1F5F9] text-[#64748B]';
                              const isPayable = [
                                'Pending',
                                'Payment Initiated',
                                'Failed',
                              ].includes(payment.paymentStatus);
                              const isBusy = initiatingPaymentId === payment.paymentId;
                              const feedback = paymentFeedback[payment.paymentId];

                              return (
                                <div
                                  key={payment.paymentId}
                                  className="rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-4 sm:p-5"
                                >
                                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-bold text-[#17233D]">
                                          {payment.paymentDescription}
                                        </span>
                                        <span
                                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge}`}
                                        >
                                          {payment.paymentStatus}
                                        </span>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B]">
                                        <span>
                                          Ref:{' '}
                                          <strong className="font-['JetBrains_Mono'] text-[#17233D]">
                                            {payment.paymentId}
                                          </strong>
                                        </span>
                                        {payment.dueDate && (
                                          <span>
                                            Due Date:{' '}
                                            <strong className="text-[#17233D]">
                                              {formatDueDate(payment.dueDate)}
                                            </strong>
                                          </span>
                                        )}
                                        {payment.transactionId && (
                                          <span>
                                            Transaction ID:{' '}
                                            <strong className="font-['JetBrains_Mono'] text-[#16A36A]">
                                              {payment.transactionId}
                                            </strong>
                                          </span>
                                        )}
                                        {payment.paymentCompletedAt && (
                                          <span>
                                            Paid On:{' '}
                                            <strong className="text-[#16A36A]">
                                              {new Date(
                                                payment.paymentCompletedAt
                                              ).toLocaleDateString('en-IN', {
                                                day: 'numeric',
                                                month: 'long',
                                                year: 'numeric',
                                              })}
                                            </strong>
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex flex-col items-start gap-2 sm:items-end">
                                      <div className="text-left sm:text-right">
                                        <p className="text-[11px] font-medium text-[#64748B]">
                                          {payment.paymentStatus === 'Paid'
                                            ? 'Amount Paid'
                                            : 'Amount Due'}
                                        </p>
                                        <p className="text-2xl font-extrabold text-[#17233D]">
                                          {formatCurrency(
                                            payment.requestedAmount,
                                            payment.currency
                                          )}
                                        </p>
                                      </div>

                                      {isPayable && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => void handlePayNow(payment)}
                                          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2457D6] px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-[#1D48B8] disabled:opacity-60"
                                        >
                                          {isBusy ? (
                                            <>
                                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                              Initiating...
                                            </>
                                          ) : (
                                            <>
                                              <CreditCard className="h-3.5 w-3.5" />
                                              Pay Now
                                            </>
                                          )}
                                        </button>
                                      )}

                                      {payment.paymentStatus === 'Payment Initiated' && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void verifyPaymentOnServer(
                                              payment.paymentId,
                                              searchedEmail
                                            )
                                          }
                                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#BFD3FA] bg-white px-4 py-2 text-xs font-semibold text-[#2457D6] transition-colors hover:bg-[#EEF4FF] disabled:opacity-60"
                                        >
                                          Verify Status
                                        </button>
                                      )}

                                      {payment.paymentStatus === 'Paid' && (
                                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#ECFDF5] px-3 py-1.5 text-xs font-semibold text-[#16A36A]">
                                          <CheckCircle2 className="h-3.5 w-3.5" />
                                          Payment Confirmed
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {feedback && (
                                    <div
                                      role="status"
                                      className={`mt-3 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                                        feedback.type === 'error'
                                          ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                                          : 'border-[#BFD3FA] bg-[#EEF4FF] text-[#17233D]'
                                      }`}
                                    >
                                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                      <span>{feedback.message}</span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}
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
