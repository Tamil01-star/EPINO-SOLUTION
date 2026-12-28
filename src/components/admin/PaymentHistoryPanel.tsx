import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  IndianRupee,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { PaymentHistoryItem, ProjectPaymentItem } from '../../types/project';
import { getAdminSessionToken } from '../../utils/adminAuth';

interface PaymentSummary {
  totalRequests: number;
  paidCount: number;
  pendingCount: number;
  totalPaidInr: number;
  totalPendingInr: number;
}

const STATUS_BADGES: Record<string, string> = {
  Disabled: 'bg-[#F1F5F9] text-[#64748B]',
  Pending: 'bg-[#FEF3C7] text-[#B45309]',
  'Payment Initiated': 'bg-[#EEF4FF] text-[#2457D6]',
  Paid: 'bg-[#ECFDF5] text-[#16A36A]',
  Failed: 'bg-[#FEF2F2] text-[#DC2626]',
  Cancelled: 'bg-[#F1F5F9] text-[#64748B]',
  Expired: 'bg-[#FEF2F2] text-[#B91C1C]',
};

const FILTER_OPTIONS = ['All', 'Paid', 'Pending', 'Failed', 'Cancelled', 'Expired', 'Disabled'] as const;

function formatMoney(amount: number, currency = 'INR'): string {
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

export const PaymentHistoryPanel: React.FC = () => {
  const [payments, setPayments] = useState<ProjectPaymentItem[]>([]);
  const [history, setHistory] = useState<PaymentHistoryItem[]>([]);
  const [summary, setSummary] = useState<PaymentSummary>({
    totalRequests: 0,
    paidCount: 0,
    pendingCount: 0,
    totalPaidInr: 0,
    totalPendingInr: 0,
  });
  const [gatewayMode, setGatewayMode] = useState<string>('pending_integration');
  const [gatewayConfigured, setGatewayConfigured] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('All');

  const loadHistory = useCallback(async () => {
    const token = getAdminSessionToken();
    if (!token) {
      setError('Administrator authentication required.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/payments?scope=all', {
        headers: { 'x-admin-token': token },
      });
      const data = (await res.json().catch(() => null)) as {
        payments?: ProjectPaymentItem[];
        history?: PaymentHistoryItem[];
        summary?: PaymentSummary;
        gateway?: { provider?: string; configured?: boolean; mode?: string };
        error?: string;
      } | null;

      if (!res.ok) {
        throw new Error(data?.error || 'Failed to load payment history.');
      }

      setPayments(Array.isArray(data?.payments) ? data.payments : []);
      setHistory(Array.isArray(data?.history) ? data.history : []);
      if (data?.summary) setSummary(data.summary);
      setGatewayConfigured(Boolean(data?.gateway?.configured));
      setGatewayMode(data?.gateway?.mode || 'pending_integration');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch payment history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'All' && p.paymentStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        p.paymentId.toLowerCase().includes(q) ||
        p.projectId.toLowerCase().includes(q) ||
        (p.clientName || '').toLowerCase().includes(q) ||
        (p.clientEmail || '').toLowerCase().includes(q) ||
        p.paymentDescription.toLowerCase().includes(q) ||
        (p.transactionId || '').toLowerCase().includes(q)
      );
    });
  }, [payments, searchQuery, statusFilter]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (h) =>
        h.paymentId.toLowerCase().includes(q) ||
        h.projectId.toLowerCase().includes(q) ||
        h.description.toLowerCase().includes(q) ||
        h.eventType.toLowerCase().includes(q)
    );
  }, [history, searchQuery]);

  return (
    <div className="mt-5 space-y-5">
      {/* Header Banner */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-[#17233D]">
              <History className="h-5 w-5 text-[#2457D6]" />
              Payment History & Audit Log
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                gatewayConfigured
                  ? 'bg-[#ECFDF5] text-[#16A36A]'
                  : 'bg-[#EEF4FF] text-[#2457D6]'
              }`}
            >
              <ShieldCheck className="h-3 w-3" />
              {gatewayConfigured
                ? `Cashfree ${gatewayMode === 'production' ? 'Production' : 'Sandbox'}`
                : 'Gateway Pending'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Admin-only view of all project payment requests, verified Cashfree transactions, and
            status/amount change logs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadHistory()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3.5 py-2 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
            <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
            Verified Collected (INR)
          </p>
          <p className="mt-2 text-2xl font-extrabold text-[#16A36A]">
            {formatMoney(summary.totalPaidInr, 'INR')}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
            <CreditCard className="h-4 w-4 text-[#2457D6]" />
            Paid Transactions
          </p>
          <p className="mt-2 text-2xl font-extrabold text-[#17233D]">{summary.paidCount}</p>
        </div>

        <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
            <Clock className="h-4 w-4 text-[#B45309]" />
            Pending Amount (INR)
          </p>
          <p className="mt-2 text-2xl font-extrabold text-[#B45309]">
            {formatMoney(summary.totalPendingInr, 'INR')}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
            <IndianRupee className="h-4 w-4 text-[#2457D6]" />
            Total Requests
          </p>
          <p className="mt-2 text-2xl font-extrabold text-[#17233D]">{summary.totalRequests}</p>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#DC2626]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Project ID, Payment ID, Email, TXN..."
            className="w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] py-2 pr-3 pl-9 text-xs text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                statusFilter === status
                  ? 'bg-[#2457D6] text-white'
                  : 'border border-[#E5EAF2] bg-[#F5F7FB] text-[#64748B] hover:text-[#17233D]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Payments Table */}
      <div className="overflow-hidden rounded-2xl border border-[#E5EAF2] bg-white shadow-xs">
        <div className="border-b border-[#E5EAF2] bg-[#F5F7FB] px-5 py-3">
          <h3 className="text-xs font-bold tracking-wider text-[#64748B] uppercase">
            All Payment Records ({filteredPayments.length})
          </h3>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-[#64748B]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2457D6]" />
            Loading payment history...
          </div>
        ) : filteredPayments.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#64748B]">
            No payment records match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5EAF2] bg-[#F9FBFF] font-bold tracking-wider text-[#64748B] uppercase">
                <tr>
                  <th className="px-5 py-3">Payment / Project</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Transaction ID</th>
                  <th className="px-5 py-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF2]">
                {filteredPayments.map((p) => {
                  const badge = STATUS_BADGES[p.paymentStatus] || STATUS_BADGES.Disabled;
                  return (
                    <tr key={p.paymentId} className="hover:bg-[#F9FBFF]">
                      <td className="px-5 py-3.5">
                        <p className="font-['JetBrains_Mono'] font-bold text-[#17233D]">
                          {p.paymentId}
                        </p>
                        <p className="text-[11px] font-semibold text-[#2457D6]">{p.projectId}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[#17233D]">{p.clientName || '—'}</p>
                        <p className="text-[11px] text-[#64748B]">{p.clientEmail || '—'}</p>
                      </td>
                      <td className="px-4 py-3.5 text-[#17233D]">{p.paymentDescription}</td>
                      <td className="px-4 py-3.5 text-right font-bold text-[#17233D]">
                        {formatMoney(p.requestedAmount, p.currency)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge}`}
                        >
                          {p.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-['JetBrains_Mono'] text-[11px] text-[#17233D]">
                        {p.transactionId || '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right text-[#64748B]">
                        {new Date(p.paymentCompletedAt || p.updatedAt).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Activity & Audit Log */}
      <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
        <h3 className="text-xs font-bold tracking-wider text-[#64748B] uppercase">
          Activity & Amount Change Log ({filteredHistory.length})
        </h3>
        {filteredHistory.length === 0 ? (
          <p className="mt-3 text-xs text-[#64748B]">No activity entries recorded yet.</p>
        ) : (
          <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
            {filteredHistory.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] px-4 py-2.5 text-xs"
              >
                <div>
                  <span className="font-['JetBrains_Mono'] font-bold text-[#17233D]">
                    {h.paymentId}
                  </span>{' '}
                  <span className="font-semibold text-[#2457D6]">({h.projectId})</span>{' '}
                  <span className="text-[#475569]">• {h.description}</span>
                  {h.newStatus && (
                    <span className="ml-2 rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#17233D]">
                      {h.previousStatus ? `${h.previousStatus} → ${h.newStatus}` : h.newStatus}
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-[#64748B]">
                  {h.actor} • {new Date(h.createdAt).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
