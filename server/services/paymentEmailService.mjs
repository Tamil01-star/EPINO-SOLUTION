import { Resend } from 'resend';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatCurrency(amount, currency = 'INR') {
  const num = Number(amount);
  if (!Number.isFinite(num)) return `${currency} 0`;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return 'Not specified';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function getResendConfig() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const recipient = (process.env.CONTACT_RECIPIENT_EMAIL || 'epinosolutions@gmail.com').trim();
  const fromAddress = (process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev').trim();
  const publicBaseUrl = (process.env.PUBLIC_SITE_URL || process.env.VITE_PUBLIC_SITE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  return { apiKey, recipient, fromAddress, publicBaseUrl };
}

async function sendResendEmail({ to, replyTo, subject, html }) {
  const { apiKey, fromAddress } = getResendConfig();
  if (!apiKey) {
    return { sent: false, id: null, error: 'RESEND_API_KEY is not configured on the server.' };
  }

  try {
    const resend = new Resend(apiKey);
    const payload = { from: fromAddress, to, subject, html };
    if (replyTo) payload.replyTo = replyTo;
    const result = await resend.emails.send(payload);
    if (result.error) {
      console.error('Payment email error:', result.error);
      return {
        sent: false,
        id: null,
        error: 'Email relay requires sender domain or recipient verification.',
      };
    }
    return { sent: true, id: result.data?.id || null, error: null };
  } catch (err) {
    console.error('Payment email exception:', err);
    return { sent: false, id: null, error: 'Email relay is temporarily unavailable.' };
  }
}

export function buildAdminPaymentRequestEmailHtml({ inquiry, payment, actionLabel }) {
  const { publicBaseUrl } = getResendConfig();
  const adminRef = publicBaseUrl ? `${publicBaseUrl}/admin` : '/admin';
  const amountFormatted = formatCurrency(payment.requestedAmount, payment.currency);

  return `
    <div style="font-family: Inter, Arial, sans-serif; background-color: #F5F7FB; padding: 24px; color: #17233D;">
      <div style="max-width: 640px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E5EAF2; border-radius: 12px; overflow: hidden;">
        <div style="background: #17233D; padding: 20px 24px; color: #FFFFFF;">
          <div style="font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: #93C5FD; font-weight: 700;">EPINO Solutions</div>
          <h1 style="margin: 6px 0 0; font-size: 20px; font-weight: 700; color: #FFFFFF;">
            ${escapeHtml(actionLabel)} — ${escapeHtml(inquiry.trackingCode)}
          </h1>
        </div>
        <div style="padding: 24px;">
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr>
              <td style="padding: 8px 0; color: #64748B; width: 170px;">Project ID</td>
              <td style="padding: 8px 0; font-weight: 700; color: #2457D6;">${escapeHtml(inquiry.trackingCode)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Payment ID</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(payment.paymentId)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Client Name</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(inquiry.name)} (${escapeHtml(inquiry.company)})</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Client Email</td>
              <td style="padding: 8px 0; font-weight: 600; color: #2457D6;">${escapeHtml(inquiry.email)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Project Name</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(inquiry.projectType)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Payment Description</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(payment.paymentDescription)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Requested Amount</td>
              <td style="padding: 8px 0; font-weight: 700; color: #17233D;">${escapeHtml(amountFormatted)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Payment Status</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(payment.paymentStatus)} (${payment.paymentEnabled ? 'Enabled' : 'Disabled'})</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Payment Due Date</td>
              <td style="padding: 8px 0; color: #17233D;">${escapeHtml(formatDisplayDate(payment.dueDate))}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Payment Request Date</td>
              <td style="padding: 8px 0; color: #17233D;">${escapeHtml(new Date(payment.updatedAt || payment.createdAt).toUTCString())}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Admin Dashboard Ref</td>
              <td style="padding: 8px 0; color: #2457D6;">${escapeHtml(adminRef)}</td>
            </tr>
          </table>
        </div>
      </div>
    </div>
  `;
}

export function buildClientPaymentEnabledEmailHtml({ inquiry, payment }) {
  const { publicBaseUrl } = getResendConfig();
  const trackUrl = publicBaseUrl
    ? `${publicBaseUrl}/track?email=${encodeURIComponent(inquiry.email)}`
    : `/track?email=${encodeURIComponent(inquiry.email)}`;
  const amountFormatted = formatCurrency(payment.requestedAmount, payment.currency);

  return `
    <div style="font-family: Inter, Arial, sans-serif; background-color: #F5F7FB; padding: 24px; color: #17233D;">
      <div style="max-width: 640px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E5EAF2; border-radius: 12px; overflow: hidden;">
        <div style="background: #17233D; padding: 20px 24px; color: #FFFFFF;">
          <div style="font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: #93C5FD; font-weight: 700;">EPINO Solutions</div>
          <h1 style="margin: 6px 0 0; font-size: 20px; font-weight: 700; color: #FFFFFF;">
            Payment Request Available — ${escapeHtml(inquiry.trackingCode)}
          </h1>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #17233D;">
            Hello ${escapeHtml(inquiry.name)},
          </p>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #475569;">
            A payment request has been enabled for your project with EPINO Solutions. You can review the details securely inside your existing Project Tracking portal.
          </p>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px; border-top: 1px solid #E5EAF2;">
            <tr>
              <td style="padding: 10px 0; color: #64748B; width: 170px;">Project ID</td>
              <td style="padding: 10px 0; font-weight: 700; color: #2457D6;">${escapeHtml(inquiry.trackingCode)}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #64748B;">Project Name</td>
              <td style="padding: 10px 0; font-weight: 600; color: #17233D;">${escapeHtml(inquiry.projectType)}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #64748B;">Payment Description</td>
              <td style="padding: 10px 0; font-weight: 600; color: #17233D;">${escapeHtml(payment.paymentDescription)}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #64748B;">Amount Due</td>
              <td style="padding: 10px 0; font-weight: 700; color: #17233D; font-size: 16px;">${escapeHtml(amountFormatted)}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #64748B;">Payment Due Date</td>
              <td style="padding: 10px 0; font-weight: 600; color: #17233D;">${escapeHtml(formatDisplayDate(payment.dueDate))}</td>
            </tr>
          </table>

          <div style="margin-top: 20px; padding: 16px; background: #F5F7FB; border: 1px solid #E5EAF2; border-radius: 8px;">
            <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #2457D6; margin-bottom: 6px;">
              How to View Your Payment Details
            </div>
            <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #334155;">
              Visit the <strong>Track Project</strong> page on the EPINO Solutions website and search using your registered email address (<strong>${escapeHtml(inquiry.email)}</strong>). Your payment details will appear directly inside your project tracking card.
            </p>
            ${
              publicBaseUrl
                ? `<div style="margin-top: 12px;">
                    <a href="${escapeHtml(trackUrl)}" style="display: inline-block; background: #2457D6; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 600; padding: 10px 18px; border-radius: 8px;">
                      Open Track Project Portal
                    </a>
                  </div>`
                : ''
            }
          </div>
        </div>
      </div>
    </div>
  `;
}

export function buildPaymentConfirmationEmailHtml({ inquiry, payment, isAdmin = false }) {
  const amountFormatted = formatCurrency(payment.requestedAmount, payment.currency);
  const completedDate = payment.paymentCompletedAt
    ? new Date(payment.paymentCompletedAt).toUTCString()
    : new Date().toUTCString();

  return `
    <div style="font-family: Inter, Arial, sans-serif; background-color: #F5F7FB; padding: 24px; color: #17233D;">
      <div style="max-width: 640px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E5EAF2; border-radius: 12px; overflow: hidden;">
        <div style="background: #16A36A; padding: 20px 24px; color: #FFFFFF;">
          <div style="font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: #DCFCE7; font-weight: 700;">EPINO Solutions</div>
          <h1 style="margin: 6px 0 0; font-size: 20px; font-weight: 700; color: #FFFFFF;">
            Payment Confirmed — ${escapeHtml(inquiry.trackingCode)}
          </h1>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 16px; font-size: 14px; color: #334155;">
            ${
              isAdmin
                ? `Verified payment received for ${escapeHtml(inquiry.name)} (${escapeHtml(inquiry.company)}).`
                : `Thank you, ${escapeHtml(inquiry.name)}! Your payment has been verified and confirmed.`
            }
          </p>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr>
              <td style="padding: 8px 0; color: #64748B; width: 170px;">Transaction ID</td>
              <td style="padding: 8px 0; font-weight: 700; color: #17233D;">${escapeHtml(payment.transactionId || 'Pending')}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Project ID</td>
              <td style="padding: 8px 0; font-weight: 700; color: #2457D6;">${escapeHtml(inquiry.trackingCode)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Project Name</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(inquiry.projectType)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Amount Paid</td>
              <td style="padding: 8px 0; font-weight: 700; color: #16A36A;">${escapeHtml(amountFormatted)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Payment Date</td>
              <td style="padding: 8px 0; color: #17233D;">${escapeHtml(completedDate)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Payment Status</td>
              <td style="padding: 8px 0; font-weight: 700; color: #16A36A;">${escapeHtml(payment.paymentStatus)}</td>
            </tr>
          </table>
        </div>
      </div>
    </div>
  `;
}

/**
 * Notify the administrator whenever a payment request is created or updated.
 */
export async function sendAdminPaymentRequestEmail({ inquiry, payment, isUpdate = false }) {
  const { recipient } = getResendConfig();
  const actionLabel = isUpdate ? 'Updated Payment Request' : 'New Payment Request';
  return sendResendEmail({
    to: recipient,
    replyTo: inquiry.email,
    subject: 'New Payment Request – EPINO Solutions',
    html: buildAdminPaymentRequestEmailHtml({ inquiry, payment, actionLabel }),
  });
}

/**
 * Notify the client whenever the administrator enables a payment request.
 */
export async function sendClientPaymentEnabledEmail({ inquiry, payment }) {
  return sendResendEmail({
    to: inquiry.email,
    subject: `Payment Request Enabled – ${inquiry.trackingCode} | EPINO Solutions`,
    html: buildClientPaymentEnabledEmailHtml({ inquiry, payment }),
  });
}

/**
 * Prepare payment confirmation emails for future verified Cashfree webhook calls.
 * IMPORTANT: Only call this AFTER server-side signature & transaction verification
 * confirms payment_status === 'Paid'.
 */
export async function sendVerifiedPaymentConfirmationEmails({ inquiry, payment }) {
  if (payment.paymentStatus !== 'Paid' || !payment.transactionId) {
    return {
      ok: false,
      skipped: true,
      reason: 'Confirmation emails cannot be sent before verified transaction completion.',
    };
  }

  const { recipient } = getResendConfig();
  const [clientResult, adminResult] = await Promise.all([
    sendResendEmail({
      to: inquiry.email,
      subject: `Payment Confirmation – ${inquiry.trackingCode} | EPINO Solutions`,
      html: buildPaymentConfirmationEmailHtml({ inquiry, payment, isAdmin: false }),
    }),
    sendResendEmail({
      to: recipient,
      replyTo: inquiry.email,
      subject: `Verified Payment Received – ${inquiry.trackingCode} | EPINO Solutions`,
      html: buildPaymentConfirmationEmailHtml({ inquiry, payment, isAdmin: true }),
    }),
  ]);

  return { ok: clientResult.sent || adminResult.sent, clientResult, adminResult };
}
