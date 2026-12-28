import crypto from 'node:crypto';

/**
 * Provider-Independent Payment Gateway Service
 *
 * Implements the official Cashfree Payment Gateway REST API (2023-08-01).
 *
 * SECURITY:
 * - Only runs server-side using CASHFREE_APP_ID / CASHFREE_SECRET_KEY.
 * - Never trusts amounts or statuses from the frontend.
 * - Never stores card numbers, CVVs, or UPI PINs.
 * - Verifies webhook HMAC-SHA256 signatures with crypto.timingSafeEqual.
 */

function getCashfreeConfig() {
  const appId = (process.env.CASHFREE_APP_ID || '').trim();
  const secretKey = (process.env.CASHFREE_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.CASHFREE_WEBHOOK_SECRET || secretKey).trim();
  const rawEnv = (process.env.CASHFREE_ENV || '').trim().toLowerCase();
  const mode =
    rawEnv === 'production' || rawEnv === 'prod' || secretKey.startsWith('cfsk_ma_prod_')
      ? 'production'
      : 'sandbox';
  const apiVersion = (process.env.CASHFREE_API_VERSION || '2023-08-01').trim();
  const baseUrl =
    mode === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
  const publicBaseUrl = (process.env.PUBLIC_SITE_URL || process.env.VITE_PUBLIC_SITE_URL || '')
    .trim()
    .replace(/\/+$/, '');

  return {
    appId,
    secretKey,
    webhookSecret,
    mode,
    apiVersion,
    baseUrl,
    publicBaseUrl,
    configured: Boolean(appId && secretKey),
  };
}

export function getActiveGatewayProvider() {
  const configured = String(process.env.PAYMENT_GATEWAY_PROVIDER || '').trim().toLowerCase();
  if (configured === 'cashfree') {
    const cf = getCashfreeConfig();
    return {
      provider: 'cashfree',
      configured: cf.configured,
      mode: cf.mode,
    };
  }
  return {
    provider: 'unconfigured',
    configured: false,
    mode: 'pending_integration',
  };
}

function sanitizeCustomerId(email, projectId) {
  const base = `${projectId || 'EPINO'}_${email || 'client'}`
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
  return base || `cust_${Date.now()}`;
}

function sanitizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length > 10) return digits.slice(-10);
  // Cashfree requires a 10-digit customer_phone field
  return '9999999999';
}

function buildGatewayOrderId(paymentId) {
  const safeId = String(paymentId || 'PAY')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 30);
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${safeId}-${suffix}`;
}

function normalizeCashfreeStatus(orderStatus, payments = []) {
  const upperOrder = String(orderStatus || '').toUpperCase();
  const successTxn = payments.find(
    (p) => String(p?.payment_status || '').toUpperCase() === 'SUCCESS'
  );

  if (upperOrder === 'PAID' || successTxn) {
    return {
      status: 'Paid',
      transactionId: successTxn?.cf_payment_id ? String(successTxn.cf_payment_id) : null,
      completedAt: successTxn?.payment_completion_time || new Date().toISOString(),
    };
  }

  const latestTxn = payments[0] || null;
  const latestTxnStatus = String(latestTxn?.payment_status || '').toUpperCase();

  if (upperOrder === 'EXPIRED') {
    return { status: 'Expired', transactionId: null, completedAt: null };
  }
  if (upperOrder === 'TERMINATED' || upperOrder === 'TERMINATION_REQUESTED') {
    return { status: 'Cancelled', transactionId: null, completedAt: null };
  }
  if (latestTxnStatus === 'FAILED') {
    return {
      status: 'Failed',
      transactionId: latestTxn?.cf_payment_id ? String(latestTxn.cf_payment_id) : null,
      completedAt: null,
    };
  }
  if (latestTxnStatus === 'CANCELLED' || latestTxnStatus === 'USER_DROPPED') {
    return {
      status: 'Cancelled',
      transactionId: latestTxn?.cf_payment_id ? String(latestTxn.cf_payment_id) : null,
      completedAt: null,
    };
  }
  return {
    status: 'Payment Initiated',
    transactionId: latestTxn?.cf_payment_id ? String(latestTxn.cf_payment_id) : null,
    completedAt: null,
  };
}

/**
 * Initiates a payment order with Cashfree Payment Gateway.
 */
export async function createGatewayOrder({ payment, customer }) {
  const gateway = getActiveGatewayProvider();

  if (!gateway.configured) {
    return {
      ok: false,
      code: 'GATEWAY_NOT_CONFIGURED',
      provider: gateway.provider,
      message:
        'Online payment gateway is being finalized. Your payment request is recorded securely — please contact EPINO Solutions or check back once online checkout is enabled.',
    };
  }

  const cf = getCashfreeConfig();
  const gatewayOrderId = buildGatewayOrderId(payment.paymentId);

  const orderMeta = {};
  if (cf.publicBaseUrl && cf.publicBaseUrl.startsWith('https://')) {
    orderMeta.return_url = `${cf.publicBaseUrl}/track?email=${encodeURIComponent(customer.email)}&payment_id=${encodeURIComponent(payment.paymentId)}&order_id={order_id}`;
    orderMeta.notify_url = `${cf.publicBaseUrl}/api/payments/webhook`;
  }

  const body = {
    order_id: gatewayOrderId,
    order_amount: Number(payment.requestedAmount),
    order_currency: payment.currency || 'INR',
    customer_details: {
      customer_id: sanitizeCustomerId(customer.email, payment.projectId),
      customer_name: String(customer.name || 'EPINO Client').slice(0, 100),
      customer_email: String(customer.email || '').trim(),
      customer_phone: sanitizePhone(customer.phone),
    },
    order_note: String(payment.paymentDescription || `Project ${payment.projectId}`).slice(0, 200),
  };

  if (Object.keys(orderMeta).length > 0) {
    body.order_meta = orderMeta;
  }

  try {
    const response = await fetch(`${cf.baseUrl}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': cf.appId,
        'x-client-secret': cf.secretKey,
        'x-api-version': cf.apiVersion,
      },
      body: JSON.stringify(body),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data?.payment_session_id) {
      console.error('Cashfree create order failed:', response.status, data?.message || data);
      return {
        ok: false,
        code: 'GATEWAY_ORDER_FAILED',
        provider: 'cashfree',
        message:
          data?.message ||
          'Unable to create Cashfree payment order right now. Please try again shortly.',
      };
    }

    return {
      ok: true,
      provider: 'cashfree',
      mode: cf.mode,
      gatewayOrderId: String(data.order_id || gatewayOrderId),
      paymentSessionId: String(data.payment_session_id),
      checkoutUrl: null,
    };
  } catch (err) {
    console.error('Cashfree create order exception:', err);
    return {
      ok: false,
      code: 'GATEWAY_NETWORK_ERROR',
      provider: 'cashfree',
      message: 'Unable to connect to Cashfree Payment Gateway. Please try again shortly.',
    };
  }
}

/**
 * Verifies a payment order directly with Cashfree server-to-server.
 */
export async function verifyGatewayOrder({ gatewayOrderId, expectedAmount, expectedCurrency }) {
  const gateway = getActiveGatewayProvider();

  if (!gateway.configured) {
    return {
      ok: false,
      verified: false,
      code: 'GATEWAY_NOT_CONFIGURED',
      message: 'Payment gateway verification is not configured yet.',
    };
  }

  if (!gatewayOrderId) {
    return {
      ok: false,
      verified: false,
      code: 'ORDER_ID_MISSING',
      message: 'No gateway order has been initiated for this payment yet.',
    };
  }

  const cf = getCashfreeConfig();
  const headers = {
    'x-client-id': cf.appId,
    'x-client-secret': cf.secretKey,
    'x-api-version': cf.apiVersion,
  };

  try {
    const [orderRes, paymentsRes] = await Promise.all([
      fetch(`${cf.baseUrl}/orders/${encodeURIComponent(gatewayOrderId)}`, { headers }),
      fetch(`${cf.baseUrl}/orders/${encodeURIComponent(gatewayOrderId)}/payments`, { headers }),
    ]);

    const orderData = await orderRes.json().catch(() => null);
    if (!orderRes.ok || !orderData) {
      return {
        ok: false,
        verified: false,
        code: 'GATEWAY_VERIFY_FAILED',
        message: orderData?.message || 'Unable to verify order with Cashfree.',
      };
    }

    const paymentsData = paymentsRes.ok ? await paymentsRes.json().catch(() => []) : [];
    const paymentsList = Array.isArray(paymentsData) ? paymentsData : [];

    // Strict server-side amount & currency verification
    const actualAmount = Number(orderData.order_amount);
    const actualCurrency = String(orderData.order_currency || '').toUpperCase();
    const wantAmount = Number(expectedAmount);
    const wantCurrency = String(expectedCurrency || 'INR').toUpperCase();

    if (
      !Number.isFinite(actualAmount) ||
      Math.abs(actualAmount - wantAmount) > 0.01 ||
      actualCurrency !== wantCurrency
    ) {
      return {
        ok: false,
        verified: false,
        code: 'AMOUNT_MISMATCH',
        message: 'Verified order amount or currency does not match the project payment record.',
      };
    }

    const normalized = normalizeCashfreeStatus(orderData.order_status, paymentsList);

    return {
      ok: true,
      verified: true,
      provider: 'cashfree',
      gatewayOrderId: String(orderData.order_id || gatewayOrderId),
      orderStatus: String(orderData.order_status || ''),
      paymentStatus: normalized.status,
      transactionId: normalized.transactionId,
      completedAt: normalized.completedAt,
      amount: actualAmount,
      currency: actualCurrency,
      message:
        normalized.status === 'Paid'
          ? 'Payment verified and confirmed with Cashfree.'
          : `Current Cashfree status: ${normalized.status}.`,
    };
  } catch (err) {
    console.error('Cashfree verify order exception:', err);
    return {
      ok: false,
      verified: false,
      code: 'GATEWAY_NETWORK_ERROR',
      message: 'Unable to reach Cashfree for verification. Please try again shortly.',
    };
  }
}

/**
 * Verifies the HMAC-SHA256 signature of an incoming Cashfree webhook and parses normalized fields.
 */
export async function verifyGatewayWebhook({ headers, rawBody }) {
  const gateway = getActiveGatewayProvider();

  if (!gateway.configured) {
    return {
      ok: false,
      verified: false,
      code: 'GATEWAY_NOT_CONFIGURED',
      message: 'Payment gateway webhook handler is not configured yet.',
    };
  }

  const cf = getCashfreeConfig();
  const signature = String(
    headers?.['x-webhook-signature'] || headers?.['X-Webhook-Signature'] || ''
  ).trim();
  const timestamp = String(
    headers?.['x-webhook-timestamp'] || headers?.['X-Webhook-Timestamp'] || ''
  ).trim();

  if (!signature || !timestamp || typeof rawBody !== 'string') {
    return {
      ok: false,
      verified: false,
      code: 'MISSING_WEBHOOK_SIGNATURE',
      message: 'Missing required Cashfree webhook signature headers.',
    };
  }

  const signedPayload = `${timestamp}${rawBody}`;
  const expectedSignature = crypto
    .createHmac('sha256', cf.webhookSecret)
    .update(signedPayload)
    .digest('base64');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expectedSignature, 'utf8');

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return {
      ok: false,
      verified: false,
      code: 'INVALID_WEBHOOK_SIGNATURE',
      message: 'Webhook signature verification failed.',
    };
  }

  let parsed = {};
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return {
      ok: false,
      verified: false,
      code: 'INVALID_WEBHOOK_JSON',
      message: 'Malformed webhook JSON payload.',
    };
  }

  const eventType = String(parsed?.type || '').toUpperCase();
  const order = parsed?.data?.order || {};
  const payment = parsed?.data?.payment || {};
  const gatewayOrderId = String(order.order_id || '').trim();
  const paymentStatusRaw = String(payment.payment_status || '').toUpperCase();

  let status = 'Payment Initiated';
  if (eventType === 'PAYMENT_SUCCESS_WEBHOOK' || paymentStatusRaw === 'SUCCESS') {
    status = 'Paid';
  } else if (eventType === 'PAYMENT_FAILED_WEBHOOK' || paymentStatusRaw === 'FAILED') {
    status = 'Failed';
  } else if (
    eventType === 'PAYMENT_USER_DROPPED_WEBHOOK' ||
    paymentStatusRaw === 'USER_DROPPED' ||
    paymentStatusRaw === 'CANCELLED'
  ) {
    status = 'Cancelled';
  } else if (eventType === 'ORDER_EXPIRED_WEBHOOK') {
    status = 'Expired';
  }

  return {
    ok: true,
    verified: true,
    provider: 'cashfree',
    eventType,
    gatewayOrderId,
    transactionId: payment.cf_payment_id ? String(payment.cf_payment_id) : null,
    amount:
      payment.payment_amount !== undefined
        ? Number(payment.payment_amount)
        : order.order_amount !== undefined
          ? Number(order.order_amount)
          : null,
    currency: String(payment.payment_currency || order.order_currency || 'INR').toUpperCase(),
    status,
    completedAt: payment.payment_completion_time || new Date().toISOString(),
  };
}
