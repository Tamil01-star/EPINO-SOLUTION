import crypto from 'node:crypto';
import { ensureSchemaAndSeed, getPool, mapRowToInquiry } from './db.mjs';
import { PAYMENT_STATUSES } from './paymentSchema.mjs';
import {
  createGatewayOrder,
  getActiveGatewayProvider,
  verifyGatewayOrder,
  verifyGatewayWebhook,
} from './services/paymentGatewayService.mjs';
import {
  sendAdminPaymentRequestEmail,
  sendClientPaymentEnabledEmail,
  sendVerifiedPaymentConfirmationEmails,
} from './services/paymentEmailService.mjs';

const ALLOWED_CURRENCIES = ['INR', 'USD'];

export function mapRowToPayment(row) {
  return {
    id: Number(row.id),
    paymentId: row.payment_id,
    inquiryId: Number(row.inquiry_id),
    projectId: row.project_id,
    clientEmail: row.client_email,
    clientName: row.client_name,
    paymentDescription: row.payment_description,
    requestedAmount: Number(row.requested_amount),
    currency: row.currency || 'INR',
    paymentStatus: row.payment_status,
    paymentEnabled: Boolean(row.payment_enabled),
    dueDate: row.due_date ? String(row.due_date).slice(0, 10) : null,
    gatewayProvider: row.gateway_provider || 'unconfigured',
    gatewayOrderId: row.gateway_order_id || null,
    transactionId: row.transaction_id || null,
    paymentCompletedAt: row.payment_completed_at
      ? new Date(row.payment_completed_at).toISOString()
      : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

/**
 * Strip internal/admin metadata before sending payment objects to public client tracking.
 */
export function mapPaymentForClient(row) {
  const p = mapRowToPayment(row);
  return {
    paymentId: p.paymentId,
    projectId: p.projectId,
    paymentDescription: p.paymentDescription,
    requestedAmount: p.requestedAmount,
    currency: p.currency,
    paymentStatus: p.paymentStatus,
    paymentEnabled: p.paymentEnabled,
    dueDate: p.dueDate,
    transactionId: p.transactionId,
    paymentCompletedAt: p.paymentCompletedAt,
    updatedAt: p.updatedAt,
  };
}

export function mapRowToPaymentHistory(row) {
  return {
    id: Number(row.id),
    paymentId: row.payment_id,
    inquiryId: Number(row.inquiry_id),
    projectId: row.project_id,
    eventType: row.event_type,
    actor: row.actor,
    previousAmount: row.previous_amount !== null ? Number(row.previous_amount) : null,
    newAmount: row.new_amount !== null ? Number(row.new_amount) : null,
    previousStatus: row.previous_status || null,
    newStatus: row.new_status || null,
    description: row.description || '',
    metadata: row.metadata || {},
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

export function validatePaymentAmount(value) {
  if (value === undefined || value === null || value === '') {
    return { valid: false, error: 'Payment amount is required.' };
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return { valid: false, error: 'Payment amount must be a positive number greater than 0.' };
  }
  if (num > 100000000) {
    return { valid: false, error: 'Payment amount exceeds maximum allowed limit.' };
  }
  return { valid: true, amount: Math.round(num * 100) / 100 };
}

function validateDueDate(value) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return { valid: true, dueDate: null };
  }
  const raw = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return { valid: false, error: 'Due date must be in YYYY-MM-DD format.' };
  }
  const parsed = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, error: 'Invalid payment due date.' };
  }
  return { valid: true, dueDate: raw };
}

function generatePaymentId(projectId) {
  const safeProject = String(projectId || 'EPINO')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `PAY-${safeProject}-${rand}`;
}

async function logPaymentHistory(db, entry) {
  await db.query(
    `
    INSERT INTO epino_payment_history (
      payment_id, inquiry_id, project_id, event_type, actor,
      previous_amount, new_amount, previous_status, new_status,
      description, metadata
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
    `,
    [
      entry.paymentId,
      entry.inquiryId,
      entry.projectId,
      entry.eventType,
      entry.actor || 'admin',
      entry.previousAmount ?? null,
      entry.newAmount ?? null,
      entry.previousStatus ?? null,
      entry.newStatus ?? null,
      entry.description || '',
      JSON.stringify(entry.metadata || {}),
    ]
  );
}

/**
 * Fetch all enabled payment requests for a list of inquiry IDs (client view).
 * Disabled payments are excluded from the public client response.
 */
export async function getClientVisiblePaymentsMap(inquiryIds) {
  const map = new Map();
  if (!Array.isArray(inquiryIds) || inquiryIds.length === 0) return map;

  await ensureSchemaAndSeed();
  const db = getPool();
  const { rows } = await db.query(
    `
    SELECT * FROM epino_project_payments
    WHERE inquiry_id = ANY($1::bigint[])
      AND payment_enabled = true
      AND payment_status <> 'Disabled'
    ORDER BY created_at DESC, id DESC
    `,
    [inquiryIds]
  );

  for (const row of rows) {
    const key = Number(row.inquiry_id);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(mapPaymentForClient(row));
  }
  return map;
}

/**
 * Admin: Fetch all payments & audit history across all projects (requires admin auth).
 */
export async function getAllPaymentsHistoryAdmin() {
  await ensureSchemaAndSeed();
  const db = getPool();

  const [paymentsRes, historyRes] = await Promise.all([
    db.query(
      'SELECT * FROM epino_project_payments ORDER BY COALESCE(payment_completed_at, updated_at) DESC, id DESC LIMIT 500'
    ),
    db.query(
      'SELECT * FROM epino_payment_history ORDER BY created_at DESC, id DESC LIMIT 300'
    ),
  ]);

  const payments = paymentsRes.rows.map(mapRowToPayment);
  const history = historyRes.rows.map(mapRowToPaymentHistory);

  const summary = {
    totalRequests: payments.length,
    paidCount: 0,
    pendingCount: 0,
    totalPaidInr: 0,
    totalPendingInr: 0,
  };

  for (const p of payments) {
    if (p.paymentStatus === 'Paid') {
      summary.paidCount += 1;
      if (p.currency === 'INR') summary.totalPaidInr += p.requestedAmount;
    } else if (p.paymentEnabled && ['Pending', 'Payment Initiated', 'Failed'].includes(p.paymentStatus)) {
      summary.pendingCount += 1;
      if (p.currency === 'INR') summary.totalPendingInr += p.requestedAmount;
    }
  }

  return {
    status: 200,
    body: {
      gateway: getActiveGatewayProvider(),
      summary,
      payments,
      history,
    },
  };
}

/**
 * Admin: Fetch all payments (and history) for a specific project inquiry.
 */
export async function getPaymentsForInquiryAdmin(inquiryIdInput) {
  const inquiryId = Number(inquiryIdInput);
  if (!Number.isInteger(inquiryId) || inquiryId <= 0) {
    return { status: 400, body: { error: 'Valid project inquiry ID is required.' } };
  }

  await ensureSchemaAndSeed();
  const db = getPool();

  const inquiryRes = await db.query(
    'SELECT * FROM epino_contact_inquiries WHERE id = $1',
    [inquiryId]
  );
  if (inquiryRes.rows.length === 0) {
    return { status: 404, body: { error: 'Project inquiry not found.' } };
  }

  const [paymentsRes, historyRes] = await Promise.all([
    db.query(
      'SELECT * FROM epino_project_payments WHERE inquiry_id = $1 ORDER BY created_at DESC, id DESC',
      [inquiryId]
    ),
    db.query(
      'SELECT * FROM epino_payment_history WHERE inquiry_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100',
      [inquiryId]
    ),
  ]);

  return {
    status: 200,
    body: {
      inquiryId,
      projectId: inquiryRes.rows[0].tracking_code || `EPINO-${inquiryId}`,
      gateway: getActiveGatewayProvider(),
      payments: paymentsRes.rows.map(mapRowToPayment),
      history: historyRes.rows.map(mapRowToPaymentHistory),
    },
  };
}

/**
 * Admin: Create a new payment request for a project.
 * Disabled by default unless admin explicitly enables it (`paymentEnabled: true`).
 */
export async function createPaymentRequestAdmin(payload) {
  const p = payload || {};
  const inquiryId = Number(p.inquiryId);
  if (!Number.isInteger(inquiryId) || inquiryId <= 0) {
    return { status: 400, body: { error: 'Valid project inquiry ID is required.' } };
  }

  const description = String(p.paymentDescription || '').trim();
  if (description.length < 3) {
    return { status: 400, body: { error: 'Payment description must be at least 3 characters.' } };
  }

  const amountCheck = validatePaymentAmount(p.requestedAmount);
  if (!amountCheck.valid) {
    return { status: 400, body: { error: amountCheck.error } };
  }

  const dueCheck = validateDueDate(p.dueDate);
  if (!dueCheck.valid) {
    return { status: 400, body: { error: dueCheck.error } };
  }

  const currency = ALLOWED_CURRENCIES.includes(String(p.currency || 'INR').toUpperCase())
    ? String(p.currency || 'INR').toUpperCase()
    : 'INR';

  // Payment is DISABLED by default unless explicitly enabled by admin
  const paymentEnabled = Boolean(p.paymentEnabled === true);
  const paymentStatus = paymentEnabled ? 'Pending' : 'Disabled';

  const idempotencyKey = p.idempotencyKey
    ? String(p.idempotencyKey).trim().slice(0, 128)
    : null;

  await ensureSchemaAndSeed();
  const db = getPool();

  if (idempotencyKey) {
    const existingDup = await db.query(
      'SELECT * FROM epino_project_payments WHERE idempotency_key = $1',
      [idempotencyKey]
    );
    if (existingDup.rows.length > 0) {
      return {
        status: 200,
        body: {
          payment: mapRowToPayment(existingDup.rows[0]),
          duplicatePrevented: true,
        },
      };
    }
  }

  const inquiryRes = await db.query(
    'SELECT * FROM epino_contact_inquiries WHERE id = $1',
    [inquiryId]
  );
  if (inquiryRes.rows.length === 0) {
    return { status: 404, body: { error: 'Project inquiry not found.' } };
  }

  const inquiry = mapRowToInquiry(inquiryRes.rows[0]);
  const paymentId = generatePaymentId(inquiry.trackingCode);

  const { rows } = await db.query(
    `
    INSERT INTO epino_project_payments (
      payment_id, inquiry_id, project_id, client_email, client_name,
      payment_description, requested_amount, currency,
      payment_status, payment_enabled, due_date, gateway_provider,
      idempotency_key
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8,
      $9, $10, $11, $12,
      $13
    )
    RETURNING *
    `,
    [
      paymentId,
      inquiry.id,
      inquiry.trackingCode,
      inquiry.email,
      inquiry.name,
      description,
      amountCheck.amount,
      currency,
      paymentStatus,
      paymentEnabled,
      dueCheck.dueDate,
      getActiveGatewayProvider().provider,
      idempotencyKey,
    ]
  );

  const payment = mapRowToPayment(rows[0]);

  await logPaymentHistory(db, {
    paymentId: payment.paymentId,
    inquiryId: inquiry.id,
    projectId: inquiry.trackingCode,
    eventType: 'created',
    actor: 'admin',
    previousAmount: null,
    newAmount: payment.requestedAmount,
    previousStatus: null,
    newStatus: payment.paymentStatus,
    description: `Payment request created: ${payment.paymentDescription}`,
    metadata: { paymentEnabled: payment.paymentEnabled, dueDate: payment.dueDate, currency },
  });

  // Email notifications
  const emailResults = {
    adminEmail: await sendAdminPaymentRequestEmail({ inquiry, payment, isUpdate: false }),
    clientEmail: null,
  };

  if (payment.paymentEnabled) {
    emailResults.clientEmail = await sendClientPaymentEnabledEmail({ inquiry, payment });
  }

  return {
    status: 201,
    body: {
      payment,
      emailNotifications: emailResults,
    },
  };
}

/**
 * Admin: Update an existing payment request (enable/disable, update amount, description, due date).
 * Protects Paid transactions from being overwritten.
 */
export async function updatePaymentRequestAdmin(paymentIdInput, payload) {
  const paymentId = String(paymentIdInput || '').trim();
  if (!paymentId) {
    return { status: 400, body: { error: 'Payment ID is required.' } };
  }

  await ensureSchemaAndSeed();
  const db = getPool();

  const existingRes = await db.query(
    'SELECT * FROM epino_project_payments WHERE payment_id = $1',
    [paymentId]
  );
  if (existingRes.rows.length === 0) {
    return { status: 404, body: { error: 'Payment request not found.' } };
  }

  const current = mapRowToPayment(existingRes.rows[0]);

  // Immutable protection for completed transactions
  if (current.paymentStatus === 'Paid') {
    return {
      status: 409,
      body: {
        error:
          'Completed (Paid) transactions cannot be modified or overwritten. Create a new payment request for additional milestones.',
      },
    };
  }

  const inquiryRes = await db.query(
    'SELECT * FROM epino_contact_inquiries WHERE id = $1',
    [current.inquiryId]
  );
  if (inquiryRes.rows.length === 0) {
    return { status: 404, body: { error: 'Associated project inquiry not found.' } };
  }
  const inquiry = mapRowToInquiry(inquiryRes.rows[0]);

  const p = payload || {};

  let nextAmount = current.requestedAmount;
  if (p.requestedAmount !== undefined) {
    const amountCheck = validatePaymentAmount(p.requestedAmount);
    if (!amountCheck.valid) {
      return { status: 400, body: { error: amountCheck.error } };
    }
    nextAmount = amountCheck.amount;
  }

  let nextDescription = current.paymentDescription;
  if (p.paymentDescription !== undefined) {
    const cleanDesc = String(p.paymentDescription || '').trim();
    if (cleanDesc.length < 3) {
      return { status: 400, body: { error: 'Payment description must be at least 3 characters.' } };
    }
    nextDescription = cleanDesc;
  }

  let nextDueDate = current.dueDate;
  if (p.dueDate !== undefined) {
    const dueCheck = validateDueDate(p.dueDate);
    if (!dueCheck.valid) {
      return { status: 400, body: { error: dueCheck.error } };
    }
    nextDueDate = dueCheck.dueDate;
  }

  const nextEnabled =
    p.paymentEnabled !== undefined ? Boolean(p.paymentEnabled) : current.paymentEnabled;

  // Status transitions controlled strictly by backend (never allow manual 'Paid' without verified TXN)
  let nextStatus = current.paymentStatus;
  if (!nextEnabled) {
    nextStatus = 'Disabled';
  } else if (!current.paymentEnabled && nextEnabled) {
    nextStatus = 'Pending';
  } else if (p.paymentStatus !== undefined) {
    const requestedStatus = String(p.paymentStatus).trim();
    if (requestedStatus === 'Paid') {
      return {
        status: 403,
        body: {
          error:
            'Payment status cannot be manually marked as Paid. Verified payment gateway confirmation is required.',
        },
      };
    }
    if (
      PAYMENT_STATUSES.includes(requestedStatus) &&
      ['Pending', 'Cancelled', 'Expired', 'Disabled'].includes(requestedStatus)
    ) {
      nextStatus = requestedStatus;
    }
  }

  const { rows } = await db.query(
    `
    UPDATE epino_project_payments SET
      payment_description = $2,
      requested_amount = $3,
      payment_enabled = $4,
      payment_status = $5,
      due_date = $6,
      updated_at = NOW()
    WHERE payment_id = $1
    RETURNING *
    `,
    [paymentId, nextDescription, nextAmount, nextEnabled, nextStatus, nextDueDate]
  );

  const updated = mapRowToPayment(rows[0]);

  const amountChanged = nextAmount !== current.requestedAmount;
  const enabledChanged = nextEnabled !== current.paymentEnabled;
  const eventType = amountChanged
    ? 'amount_changed'
    : enabledChanged
      ? nextEnabled
        ? 'enabled'
        : 'disabled'
      : 'updated';

  await logPaymentHistory(db, {
    paymentId: updated.paymentId,
    inquiryId: inquiry.id,
    projectId: inquiry.trackingCode,
    eventType,
    actor: 'admin',
    previousAmount: current.requestedAmount,
    newAmount: updated.requestedAmount,
    previousStatus: current.paymentStatus,
    newStatus: updated.paymentStatus,
    description: amountChanged
      ? `Amount updated from ${current.currency} ${current.requestedAmount} to ${updated.currency} ${updated.requestedAmount}`
      : enabledChanged
        ? `Payment ${nextEnabled ? 'enabled' : 'disabled'} by administrator`
        : `Payment request updated`,
    metadata: { dueDate: updated.dueDate, paymentDescription: updated.paymentDescription },
  });

  // Notify admin on update, and notify client when newly enabled
  const emailResults = {
    adminEmail: await sendAdminPaymentRequestEmail({ inquiry, payment: updated, isUpdate: true }),
    clientEmail: null,
  };

  if (!current.paymentEnabled && updated.paymentEnabled) {
    emailResults.clientEmail = await sendClientPaymentEnabledEmail({
      inquiry,
      payment: updated,
    });
  }

  return {
    status: 200,
    body: {
      payment: updated,
      emailNotifications: emailResults,
    },
  };
}

/**
 * Client-facing: Initiate payment for an enabled, payable project payment request.
 * SECURITY:
 * - Validates project ownership using `clientEmail` + `projectId`.
 * - Reads authoritative amount strictly from PostgreSQL (ignores any amount in req.body).
 * - NEVER marks payment as Paid.
 */
export async function initiateClientPayment(payload) {
  const p = payload || {};
  const paymentId = String(p.paymentId || '').trim();
  const projectId = String(p.projectId || '').trim();
  const clientEmail = String(p.clientEmail || '').trim().toLowerCase();

  if (!paymentId || !projectId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
    return {
      status: 400,
      body: { error: 'paymentId, projectId, and valid registered clientEmail are required.' },
    };
  }

  await ensureSchemaAndSeed();
  const db = getPool();

  const { rows } = await db.query(
    `
    SELECT * FROM epino_project_payments
    WHERE payment_id = $1
      AND LOWER(project_id) = LOWER($2)
    `,
    [paymentId, projectId]
  );

  if (rows.length === 0) {
    return { status: 404, body: { error: 'Payment request not found for this project.' } };
  }

  const payment = mapRowToPayment(rows[0]);

  // Strict ownership check
  if (payment.clientEmail.toLowerCase() !== clientEmail) {
    return {
      status: 403,
      body: { error: 'You are not authorized to access this project payment.' },
    };
  }

  if (!payment.paymentEnabled || payment.paymentStatus === 'Disabled') {
    return { status: 403, body: { error: 'Online payment is currently disabled for this project.' } };
  }

  if (payment.paymentStatus === 'Paid') {
    return { status: 409, body: { error: 'This payment has already been completed and verified.' } };
  }

  if (['Cancelled', 'Expired'].includes(payment.paymentStatus)) {
    return {
      status: 409,
      body: { error: `This payment request is ${payment.paymentStatus} and cannot be initiated.` },
    };
  }

  const inquiryRes = await db.query(
    'SELECT * FROM epino_contact_inquiries WHERE id = $1',
    [payment.inquiryId]
  );
  const inquiry = inquiryRes.rows[0] ? mapRowToInquiry(inquiryRes.rows[0]) : null;

  const gatewayRes = await createGatewayOrder({
    payment,
    customer: {
      name: payment.clientName,
      email: payment.clientEmail,
      phone: inquiry?.phone || '',
    },
  });

  if (!gatewayRes.ok) {
    // Log attempt without changing status to Paid or creating fake transactions
    await logPaymentHistory(db, {
      paymentId: payment.paymentId,
      inquiryId: payment.inquiryId,
      projectId: payment.projectId,
      eventType: 'initiation_pending_gateway',
      actor: 'client',
      previousAmount: payment.requestedAmount,
      newAmount: payment.requestedAmount,
      previousStatus: payment.paymentStatus,
      newStatus: payment.paymentStatus,
      description: `Client clicked Pay Now — gateway adapter not configured (${gatewayRes.code})`,
      metadata: { code: gatewayRes.code },
    });

    return {
      status: 503,
      body: {
        ok: false,
        code: gatewayRes.code,
        message: gatewayRes.message,
        payment: {
          paymentId: payment.paymentId,
          projectId: payment.projectId,
          requestedAmount: payment.requestedAmount,
          currency: payment.currency,
          paymentStatus: payment.paymentStatus,
        },
      },
    };
  }

  // Store gatewayOrderId & session ID while keeping status as Pending
  // (never stuck on 'Payment Initiated' if client closes checkout without paying).
  await db.query(
    `
    UPDATE epino_project_payments SET
      gateway_provider = $2,
      gateway_order_id = $3,
      gateway_payment_session_id = $4,
      updated_at = NOW()
    WHERE payment_id = $1
    `,
    [
      payment.paymentId,
      gatewayRes.provider,
      gatewayRes.gatewayOrderId || null,
      gatewayRes.paymentSessionId || null,
    ]
  );

  await logPaymentHistory(db, {
    paymentId: payment.paymentId,
    inquiryId: payment.inquiryId,
    projectId: payment.projectId,
    eventType: 'payment_initiated',
    actor: 'client',
    previousAmount: payment.requestedAmount,
    newAmount: payment.requestedAmount,
    previousStatus: payment.paymentStatus,
    newStatus: payment.paymentStatus,
    description: `Gateway order created via ${gatewayRes.provider}`,
    metadata: { gatewayOrderId: gatewayRes.gatewayOrderId || null },
  });

  return {
    status: 200,
    body: {
      ok: true,
      provider: gatewayRes.provider,
      mode: gatewayRes.mode || 'sandbox',
      gatewayOrderId: gatewayRes.gatewayOrderId,
      paymentSessionId: gatewayRes.paymentSessionId,
      checkoutUrl: gatewayRes.checkoutUrl || null,
    },
  };
}

async function applyVerifiedGatewayUpdate(db, payment, update, actor) {
  // Never downgrade or overwrite an already-verified Paid transaction
  if (payment.paymentStatus === 'Paid') {
    return { updated: payment, transitionedToPaid: false };
  }

  const nextStatus = update.paymentStatus || update.status || payment.paymentStatus;
  const nextTxnId = update.transactionId || payment.transactionId || null;
  const nextCompletedAt =
    nextStatus === 'Paid' ? update.completedAt || new Date().toISOString() : null;

  const { rows } = await db.query(
    `
    UPDATE epino_project_payments SET
      payment_status = $2,
      transaction_id = COALESCE($3, transaction_id),
      payment_completed_at = COALESCE($4::timestamptz, payment_completed_at),
      updated_at = NOW()
    WHERE payment_id = $1
    RETURNING *
    `,
    [payment.paymentId, nextStatus, nextTxnId, nextCompletedAt]
  );

  const updated = mapRowToPayment(rows[0]);
  const statusChanged = updated.paymentStatus !== payment.paymentStatus;
  const transitionedToPaid = statusChanged && updated.paymentStatus === 'Paid';

  if (statusChanged || (nextTxnId && nextTxnId !== payment.transactionId)) {
    await logPaymentHistory(db, {
      paymentId: updated.paymentId,
      inquiryId: updated.inquiryId,
      projectId: updated.projectId,
      eventType: transitionedToPaid ? 'verified_paid' : `verified_${nextStatus.toLowerCase().replace(/\s+/g, '_')}`,
      actor,
      previousAmount: payment.requestedAmount,
      newAmount: updated.requestedAmount,
      previousStatus: payment.paymentStatus,
      newStatus: updated.paymentStatus,
      description: `Verified gateway update (${updated.gatewayProvider}): ${payment.paymentStatus} -> ${updated.paymentStatus}`,
      metadata: {
        gatewayOrderId: update.gatewayOrderId || payment.gatewayOrderId || null,
        transactionId: nextTxnId,
        eventType: update.eventType || null,
      },
    });
  }

  if (transitionedToPaid && updated.transactionId) {
    const inquiryRes = await db.query(
      'SELECT * FROM epino_contact_inquiries WHERE id = $1',
      [updated.inquiryId]
    );
    if (inquiryRes.rows[0]) {
      const inquiry = mapRowToInquiry(inquiryRes.rows[0]);
      await sendVerifiedPaymentConfirmationEmails({ inquiry, payment: updated });
    }
  }

  return { updated, transitionedToPaid };
}

/**
 * Backend payment verification endpoint (server-to-server Cashfree check).
 */
export async function verifyClientPayment(payload) {
  const p = payload || {};
  const paymentId = String(p.paymentId || '').trim();
  const clientEmail = String(p.clientEmail || '').trim().toLowerCase();

  if (!paymentId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
    return { status: 400, body: { error: 'paymentId and valid clientEmail are required.' } };
  }

  await ensureSchemaAndSeed();
  const db = getPool();

  const { rows } = await db.query(
    'SELECT * FROM epino_project_payments WHERE payment_id = $1',
    [paymentId]
  );
  if (rows.length === 0) {
    return { status: 404, body: { error: 'Payment record not found.' } };
  }

  const payment = mapRowToPayment(rows[0]);
  if (payment.clientEmail.toLowerCase() !== clientEmail) {
    return { status: 403, body: { error: 'Not authorized to verify this payment.' } };
  }

  if (payment.paymentStatus === 'Paid') {
    return {
      status: 200,
      body: {
        ok: true,
        verified: true,
        paymentStatus: 'Paid',
        transactionId: payment.transactionId,
        paymentCompletedAt: payment.paymentCompletedAt,
        message: 'Payment is already verified and confirmed.',
      },
    };
  }

  const verification = await verifyGatewayOrder({
    gatewayOrderId: payment.gatewayOrderId || payment.paymentId,
    expectedAmount: payment.requestedAmount,
    expectedCurrency: payment.currency,
  });

  if (!verification.ok || !verification.verified) {
    return {
      status: verification.code === 'GATEWAY_NOT_CONFIGURED' ? 503 : 400,
      body: {
        ok: false,
        verified: false,
        code: verification.code || null,
        message: verification.message,
        paymentStatus: payment.paymentStatus,
      },
    };
  }

  const { updated } = await applyVerifiedGatewayUpdate(db, payment, verification, 'client_verify');

  return {
    status: 200,
    body: {
      ok: true,
      verified: true,
      paymentStatus: updated.paymentStatus,
      transactionId: updated.transactionId,
      paymentCompletedAt: updated.paymentCompletedAt,
      message: verification.message,
    },
  };
}

/**
 * Verified Cashfree webhook handler.
 * NEVER updates payment status unless HMAC-SHA256 signature verification succeeds.
 */
export async function handlePaymentWebhook({ headers, rawBody }) {
  const check = await verifyGatewayWebhook({ headers, rawBody });
  if (!check.ok || !check.verified) {
    return {
      status: check.code === 'GATEWAY_NOT_CONFIGURED' ? 503 : 401,
      body: {
        ok: false,
        code: check.code || 'WEBHOOK_VERIFICATION_FAILED',
        message: check.message || 'Webhook signature verification failed.',
      },
    };
  }

  if (!check.gatewayOrderId) {
    return {
      status: 400,
      body: { ok: false, error: 'Webhook missing order_id.' },
    };
  }

  await ensureSchemaAndSeed();
  const db = getPool();

  const { rows } = await db.query(
    'SELECT * FROM epino_project_payments WHERE gateway_order_id = $1',
    [check.gatewayOrderId]
  );

  if (rows.length === 0) {
    return {
      status: 404,
      body: { ok: false, error: 'No matching payment order found.' },
    };
  }

  const payment = mapRowToPayment(rows[0]);

  if (
    check.amount !== null &&
    Number.isFinite(check.amount) &&
    Math.abs(check.amount - payment.requestedAmount) > 0.01
  ) {
    return {
      status: 400,
      body: { ok: false, error: 'Webhook payment amount does not match database record.' },
    };
  }

  if (check.currency && check.currency !== String(payment.currency || 'INR').toUpperCase()) {
    return {
      status: 400,
      body: { ok: false, error: 'Webhook payment currency does not match database record.' },
    };
  }

  const { updated, transitionedToPaid } = await applyVerifiedGatewayUpdate(
    db,
    payment,
    check,
    'gateway_webhook'
  );

  return {
    status: 200,
    body: {
      ok: true,
      paymentId: updated.paymentId,
      paymentStatus: updated.paymentStatus,
      transitionedToPaid,
    },
  };
}
