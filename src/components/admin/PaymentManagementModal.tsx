import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  History,
  IndianRupee,
  Loader2,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  PaymentHistoryItem,
  ProjectPaymentItem,
  TrackedInquiry,
} from '../../types/project';
import { getAdminSessionToken } from '../../utils/adminAuth';

interface PaymentManagementModalProps {
  inquiry: TrackedInquiry;
  onClose: () => void;
  onPaymentsChanged: (inquiryId: number, payments: ProjectPaymentItem[]) => void;
  onNotify: (message: string) => void;
}

const PAYMENT_STATUS_BADGE: Record<string, string> = {
  Disabled: 'bg-[#F1F5F9] text-[#64748B]',
  Pending: 'bg-[#FEF3C7] text-[#B45309]',
  'Payment Initiated': 'bg-[#EEF4FF] text-[#2457D6]',
  Paid: 'bg-[#ECFDF5] text-[#16A36A]',
  Failed: 'bg-[#FEF2F2] text-[#DC2626]',
  Cancelled: 'bg-[#F1F5F9] text-[#64748B]',
  Expired: 'bg-[#FEF2F2] text-[#B91C1C]',
};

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

export const PaymentManagementModal: React.FC<PaymentManagementModalProps> = ({
  inquiry,
  onClose,
  onPaymentsChanged,
  onNotify,
}) => {
  const [payments, setPayments] = useState<ProjectPaymentItem[]>(inquiry.payments || []);
  const [history, setHistory] = useState<PaymentHistoryItem[]>([]);
  const [gatewayInfo, setGatewayInfo] = useState<{
    provider: string;
    configured: boolean;
    mode: string;
  }>({ provider: 'unconfigured', configured: false, mode: 'pending_integration' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Form state for create / edit
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [paymentEnabled, setPaymentEnabled] = useState<boolean>(false); // disabled by default
  const [paymentDescription, setPaymentDescription] = useState<string>('');
  const [requestedAmount, setRequestedAmount] = useState<string>('');
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');
  const [dueDate, setDueDate] = useState<string>('');

  const fetchPayments = useCallback(async () => {
    const token = getAdminSessionToken();
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/payments?inquiryId=${inquiry.id}`, {
        headers: { 'x-admin-token': token },
      });
      const data = (await res.json().catch(() => null)) as {
        payments?: ProjectPaymentItem[];
        history?: PaymentHistoryItem[];
        gateway?: { mode?: string; provider?: string; configured?: boolean };
        error?: string;
      } | null;

      if (!res.ok) {
        throw new Error(data?.error || 'Failed to load payment records.');
      }

      const nextPayments = Array.isArray(data?.payments) ? data.payments : [];
      setPayments(nextPayments);
      setHistory(Array.isArray(data?.history) ? data.history : []);
      setGatewayInfo({
        provider: data?.gateway?.provider || 'unconfigured',
        configured: Boolean(data?.gateway?.configured),
        mode: data?.gateway?.mode || 'pending_integration',
      });
      onPaymentsChanged(inquiry.id, nextPayments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payment records.');
    } finally {
      setLoading(false);
    }
  }, [inquiry.id, onPaymentsChanged]);

  useEffect(() => {
    void fetchPayments();
  }, [fetchPayments]);

  const resetForm = () => {
    setEditingPaymentId(null);
    setPaymentEnabled(false);
    setPaymentDescription('');
    setRequestedAmount('');
    setCurrency('INR');
    setDueDate('');
    setError('');
  };

  const startEdit = (payment: ProjectPaymentItem) => {
    setEditingPaymentId(payment.paymentId);
    setPaymentEnabled(payment.paymentEnabled);
    setPaymentDescription(payment.paymentDescription);
    setRequestedAmount(String(payment.requestedAmount));
    setCurrency(payment.currency === 'USD' ? 'USD' : 'INR');
    setDueDate(payment.dueDate || '');
    setError('');
    setSuccessMsg('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const token = getAdminSessionToken();
    if (!token) {
      setError('Administrator session expired. Please sign in again.');
      return;
    }

    const numericAmount = Number(requestedAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Please enter a valid payment amount greater than 0.');
      return;
    }
    if (paymentDescription.trim().length < 3) {
      setError('Payment description must be at least 3 characters.');
      return;
    }

    setSaving(true);
    try {
      const url = editingPaymentId
        ? `/api/payments?paymentId=${encodeURIComponent(editingPaymentId)}`
        : '/api/payments';
      const method = editingPaymentId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({
          inquiryId: inquiry.id,
          paymentId: editingPaymentId || undefined,
          paymentDescription: paymentDescription.trim(),
          requestedAmount: numericAmount,
          currency,
          paymentEnabled,
          dueDate: dueDate || null,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        payment?: ProjectPaymentItem;
        error?: string;
        emailNotifications?: {
          adminEmail?: { sent?: boolean };
          clientEmail?: { sent?: boolean } | null;
        };
      } | null;

      if (!res.ok || !data?.payment) {
        throw new Error(data?.error || 'Failed to save payment request.');
      }

      const emailHint =
        data.emailNotifications?.clientEmail?.sent
          ? ' Admin and client notified via email.'
          : data.emailNotifications?.adminEmail?.sent
            ? ' Admin notified via email.'
            : '';

      const msg = editingPaymentId
        ? `Updated payment request ${data.payment.paymentId}.${emailHint}`
        : `Created payment request ${data.payment.paymentId}.${emailHint}`;

      setSuccessMsg(msg);
      onNotify(msg);
      resetForm();
      await fetchPayments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save payment request.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (payment: ProjectPaymentItem, nextEnabled: boolean) => {
    const token = getAdminSessionToken();
    if (!token) return;
    setError('');
    setSuccessMsg('');
    setSaving(true);
    try {
      const res = await fetch(`/api/payments?paymentId=${encodeURIComponent(payment.paymentId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({
          paymentId: payment.paymentId,
          paymentEnabled: nextEnabled,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to toggle payment status.');
      }
      const msg = `Payment ${payment.paymentId} ${nextEnabled ? 'enabled' : 'disabled'}.`;
      setSuccessMsg(msg);
      onNotify(msg);
      await fetchPayments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update payment status.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17233D]/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Payment Management for ${inquiry.trackingCode}`}
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#E5EAF2] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-[#17233D] px-2.5 py-0.5 font-['JetBrains_Mono'] text-xs font-semibold text-white">
                {inquiry.trackingCode}
              </span>
              <span className="rounded-md bg-[#EEF4FF] px-2.5 py-0.5 text-xs font-semibold text-[#2457D6]">
                {inquiry.projectStage}
              </span>
            </div>
            <h2 className="mt-2 flex items-center gap-2 text-xl font-bold text-[#17233D]">
              <CreditCard className="h-5 w-5 text-[#2457D6]" />
              Payment Management
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Client: <strong className="text-[#17233D]">{inquiry.company}</strong> ({inquiry.name} •{' '}
              {inquiry.email})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment management"
            className="rounded-lg border border-[#E5EAF2] p-2 text-[#64748B] hover:text-[#17233D]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Gateway Status Notice */}
        <div
          className={`mt-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs text-[#17233D] ${
            gatewayInfo.configured && gatewayInfo.provider === 'cashfree'
              ? 'border-[#16A36A]/30 bg-[#ECFDF5]'
              : 'border-[#BFD3FA] bg-[#EEF4FF]'
          }`}
        >
          <ShieldCheck
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              gatewayInfo.configured && gatewayInfo.provider === 'cashfree'
                ? 'text-[#16A36A]'
                : 'text-[#2457D6]'
            }`}
          />
          <div>
            <span
              className={`font-bold ${
                gatewayInfo.configured && gatewayInfo.provider === 'cashfree'
                  ? 'text-[#16A36A]'
                  : 'text-[#2457D6]'
              }`}
            >
              {gatewayInfo.configured && gatewayInfo.provider === 'cashfree'
                ? `Cashfree Payment Gateway Active (${gatewayInfo.mode === 'production' ? 'Production' : 'Sandbox'})`
                : 'Payment Status Architecture Ready'}
            </span>{' '}
            —{' '}
            {gatewayInfo.configured && gatewayInfo.provider === 'cashfree'
              ? 'UPI, Cards, Net Banking, and Wallets enabled in checkout. Payments are only marked Paid after verified server-side / webhook confirmation.'
              : 'Online checkout gateway (Cashfree) is prepared for integration. No payments can be falsely marked as Paid without verified gateway webhook confirmation.'}
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#DC2626]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {successMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#16A36A]/30 bg-[#ECFDF5] px-4 py-2.5 text-xs font-medium text-[#14532D]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A36A]" />
            {successMsg}
          </div>
        )}

        {/* Create / Edit Payment Request Form */}
        <form
          onSubmit={handleSave}
          className="mt-5 space-y-4 rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#17233D]">
              <Plus className="h-4 w-4 text-[#2457D6]" />
              {editingPaymentId
                ? `Edit Payment Request (${editingPaymentId})`
                : 'Create Payment Request'}
            </h3>
            {editingPaymentId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-[#64748B] hover:text-[#17233D]"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#17233D]">
                Payment Description *
              </label>
              <input
                type="text"
                value={paymentDescription}
                onChange={(e) => setPaymentDescription(e.target.value)}
                placeholder="e.g., Initial Development Payment"
                className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17233D]">
                Payment Amount *
              </label>
              <div className="mt-1 flex gap-2">
                <select
                  value={currency}
                  disabled={Boolean(editingPaymentId)}
                  onChange={(e) => setCurrency(e.target.value === 'USD' ? 'USD' : 'INR')}
                  aria-label="Currency"
                  className="rounded-lg border border-[#E5EAF2] bg-white px-2.5 py-2 text-xs font-semibold text-[#17233D] disabled:opacity-60"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
                <div className="relative flex-1">
                  <IndianRupee className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={requestedAmount}
                    onChange={(e) => setRequestedAmount(e.target.value)}
                    placeholder="15000"
                    className="w-full rounded-lg border border-[#E5EAF2] bg-white py-2 pr-3 pl-8 text-sm text-[#17233D] focus:border-[#2457D6] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17233D]">
                Payment Due Date (Optional)
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 pt-1 sm:flex-row sm:items-center">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[#17233D]">
              <input
                type="checkbox"
                checked={paymentEnabled}
                onChange={(e) => setPaymentEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#2457D6]"
              />
              <span>
                Enable Payment{' '}
                <span className="font-normal text-[#64748B]">
                  (visible on client&apos;s Track Project page; disabled by default)
                </span>
              </span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2457D6] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1D48B8] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editingPaymentId ? 'Update Payment Request' : 'Save Payment Request'}
            </button>
          </div>
        </form>

        {/* Existing Payment Requests */}
        <div className="mt-6">
          <h3 className="text-sm font-bold text-[#17233D]">
            Project Payment Requests ({payments.length})
          </h3>
          {loading ? (
            <div className="mt-3 flex items-center gap-2 text-xs text-[#64748B]">
              <Loader2 className="h-4 w-4 animate-spin text-[#2457D6]" />
              Loading payment records...
            </div>
          ) : payments.length === 0 ? (
            <p className="mt-2 rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-4 text-xs text-[#64748B]">
              No payment requests created for {inquiry.trackingCode} yet. Payment is currently
              disabled for this client.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {payments.map((pay) => {
                const isPaid = pay.paymentStatus === 'Paid';
                const badgeClass =
                  PAYMENT_STATUS_BADGE[pay.paymentStatus] || PAYMENT_STATUS_BADGE.Disabled;

                return (
                  <div
                    key={pay.paymentId}
                    className="rounded-xl border border-[#E5EAF2] bg-white p-4"
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-['JetBrains_Mono'] text-xs font-bold text-[#17233D]">
                            {pay.paymentId}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                          >
                            {pay.paymentStatus}
                          </span>
                          <span className="text-[11px] font-medium text-[#64748B]">
                            {pay.paymentEnabled ? 'Visible to Client' : 'Hidden from Client'}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-[#17233D]">
                          {pay.paymentDescription}
                        </p>
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          Due: {pay.dueDate || 'Not set'}
                          {pay.transactionId ? ` • TXN: ${pay.transactionId}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                        <span className="text-lg font-extrabold text-[#17233D]">
                          {formatMoney(pay.requestedAmount, pay.currency)}
                        </span>
                        {!isPaid && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleToggleEnabled(pay, !pay.paymentEnabled)}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                                pay.paymentEnabled
                                  ? 'border border-[#E5EAF2] bg-white text-[#64748B] hover:text-[#DC2626]'
                                  : 'bg-[#ECFDF5] text-[#16A36A] hover:bg-[#D1FAE5]'
                              }`}
                            >
                              {pay.paymentEnabled ? 'Disable Payment' : 'Enable Payment'}
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => startEdit(pay)}
                              className="rounded-lg border border-[#E5EAF2] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2457D6] hover:border-[#2457D6]/40"
                            >
                              Edit / Update Amount
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Audit / Amount Change History */}
        {history.length > 0 && (
          <div className="mt-6 border-t border-[#E5EAF2] pt-5">
            <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#64748B] uppercase">
              <History className="h-3.5 w-3.5 text-[#2457D6]" />
              Payment Activity & Amount Change History
            </h3>
            <div className="mt-3 max-h-44 space-y-2 overflow-y-auto pr-1">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-[11px]"
                >
                  <div>
                    <span className="font-bold text-[#17233D]">{h.paymentId}</span>{' '}
                    <span className="text-[#64748B]">• {h.description}</span>
                    {h.newStatus && (
                      <span className="ml-1.5 rounded bg-white px-1.5 py-0.5 font-semibold text-[#2457D6]">
                        {h.previousStatus ? `${h.previousStatus} → ${h.newStatus}` : h.newStatus}
                      </span>
                    )}
                  </div>
                  <span className="text-[#64748B]">
                    {h.actor} • {new Date(h.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
