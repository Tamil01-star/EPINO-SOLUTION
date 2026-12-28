import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  mapPaymentForClient,
  validatePaymentAmount,
} from '../server/paymentService.mjs';
import {
  createGatewayOrder,
  getActiveGatewayProvider,
  verifyGatewayOrder,
  verifyGatewayWebhook,
} from '../server/services/paymentGatewayService.mjs';
import {
  buildAdminPaymentRequestEmailHtml,
  buildClientPaymentEnabledEmailHtml,
  buildPaymentConfirmationEmailHtml,
  sendVerifiedPaymentConfirmationEmails,
} from '../server/services/paymentEmailService.mjs';
import { PAYMENT_STATUSES } from '../server/paymentSchema.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

await test('PAYMENT_STATUSES includes all 7 required statuses', () => {
  const expected = [
    'Disabled',
    'Pending',
    'Payment Initiated',
    'Paid',
    'Failed',
    'Cancelled',
    'Expired',
  ];
  assert.deepEqual(PAYMENT_STATUSES, expected);
});

await test('validatePaymentAmount rejects negative, zero, NaN, and empty amounts', () => {
  assert.equal(validatePaymentAmount(0).valid, false);
  assert.equal(validatePaymentAmount(-150).valid, false);
  assert.equal(validatePaymentAmount('').valid, false);
  assert.equal(validatePaymentAmount(null).valid, false);
  assert.equal(validatePaymentAmount('abc').valid, false);
  assert.equal(validatePaymentAmount(1e9).valid, false);
});

await test('validatePaymentAmount accepts valid positive numbers and rounds to 2 decimals', () => {
  const ok1 = validatePaymentAmount(15000);
  assert.equal(ok1.valid, true);
  assert.equal(ok1.amount, 15000);

  const ok2 = validatePaymentAmount('15000.456');
  assert.equal(ok2.valid, true);
  assert.equal(ok2.amount, 15000.46);
});

await test('mapPaymentForClient strips internal/admin fields', () => {
  const row = {
    id: 1,
    payment_id: 'PAY-EPINO-1025-ABC123',
    inquiry_id: 1025,
    project_id: 'EPINO-1025',
    client_email: 'client@example.com',
    client_name: 'ABC Tech',
    payment_description: 'Initial Development Payment',
    requested_amount: '15000.00',
    currency: 'INR',
    payment_status: 'Pending',
    payment_enabled: true,
    due_date: '2027-01-10',
    gateway_provider: 'unconfigured',
    gateway_order_id: 'secret-order-ref',
    transaction_id: null,
    idempotency_key: 'internal-idem-key',
    payment_completed_at: null,
    created_at: new Date('2026-12-28T00:00:00Z'),
    updated_at: new Date('2026-12-28T00:00:00Z'),
  };
  const clientView = mapPaymentForClient(row);
  assert.equal(clientView.paymentId, 'PAY-EPINO-1025-ABC123');
  assert.equal(clientView.requestedAmount, 15000);
  assert.equal('gatewayOrderId' in clientView, false);
  assert.equal('idempotencyKey' in clientView, false);
  assert.equal('clientEmail' in clientView, false);
  assert.equal('gatewayProvider' in clientView, false);
});

await test('Gateway service defaults to unconfigured and never fakes payment success', async () => {
  delete process.env.PAYMENT_GATEWAY_PROVIDER;
  const gw = getActiveGatewayProvider();
  assert.equal(gw.configured, false);

  const orderRes = await createGatewayOrder({
    payment: { paymentId: 'PAY-1', requestedAmount: 15000, currency: 'INR' },
    customer: { email: 'a@b.com' },
  });
  assert.equal(orderRes.ok, false);
  assert.equal(orderRes.code, 'GATEWAY_NOT_CONFIGURED');

  const verifyRes = await verifyGatewayOrder({
    gatewayOrderId: 'ORD-1',
    expectedAmount: 15000,
    expectedCurrency: 'INR',
  });
  assert.equal(verifyRes.ok, false);
  assert.equal(verifyRes.verified, false);

  const webhookRes = await verifyGatewayWebhook({
    headers: {},
    rawBody: '{}',
  });
  assert.equal(webhookRes.ok, false);
  assert.equal(webhookRes.verified, false);
});

await test('sendVerifiedPaymentConfirmationEmails refuses to send before Paid + transactionId', async () => {
  const res1 = await sendVerifiedPaymentConfirmationEmails({
    inquiry: { trackingCode: 'EPINO-1025', name: 'ABC', email: 'a@b.com', projectType: 'Web' },
    payment: { paymentStatus: 'Pending', transactionId: null, requestedAmount: 15000, currency: 'INR' },
  });
  assert.equal(res1.ok, false);
  assert.equal(res1.skipped, true);

  const res2 = await sendVerifiedPaymentConfirmationEmails({
    inquiry: { trackingCode: 'EPINO-1025', name: 'ABC', email: 'a@b.com', projectType: 'Web' },
    payment: { paymentStatus: 'Paid', transactionId: null, requestedAmount: 15000, currency: 'INR' },
  });
  assert.equal(res2.ok, false);
  assert.equal(res2.skipped, true);
});

await test('Email HTML templates render required fields and escape XSS payloads', () => {
  const inquiry = {
    trackingCode: 'EPINO-1025',
    name: '<script>alert(1)</script>Alice',
    company: 'ABC Technologies',
    email: 'alice@abc.com',
    projectType: 'Business Website Development',
  };
  const payment = {
    paymentId: 'PAY-EPINO-1025-XYZ',
    paymentDescription: 'Initial Development Payment',
    requestedAmount: 15000,
    currency: 'INR',
    paymentStatus: 'Pending',
    paymentEnabled: true,
    dueDate: '2027-01-10',
    transactionId: 'TXN-999',
    createdAt: '2026-12-28T00:00:00Z',
    updatedAt: '2026-12-28T00:00:00Z',
    paymentCompletedAt: '2026-12-29T00:00:00Z',
  };

  const adminHtml = buildAdminPaymentRequestEmailHtml({
    inquiry,
    payment,
    actionLabel: 'New Payment Request',
  });
  assert.ok(adminHtml.includes('EPINO-1025'));
  assert.ok(adminHtml.includes('Initial Development Payment'));
  assert.ok(adminHtml.includes('15,000'));
  assert.ok(!adminHtml.includes('<script>alert(1)</script>'));

  const clientHtml = buildClientPaymentEnabledEmailHtml({ inquiry, payment });
  assert.ok(clientHtml.includes('EPINO-1025'));
  assert.ok(clientHtml.includes('Track Project'));
  assert.ok(!clientHtml.includes('/admin'));

  const confirmHtml = buildPaymentConfirmationEmailHtml({
    inquiry,
    payment: { ...payment, paymentStatus: 'Paid' },
  });
  assert.ok(confirmHtml.includes('TXN-999'));
  assert.ok(confirmHtml.includes('Paid'));
});

await test('Cashfree webhook verifies valid HMAC-SHA256 signature and rejects tampered payload', async () => {
  const prevProvider = process.env.PAYMENT_GATEWAY_PROVIDER;
  const prevAppId = process.env.CASHFREE_APP_ID;
  const prevSecret = process.env.CASHFREE_SECRET_KEY;
  const prevWebhookSecret = process.env.CASHFREE_WEBHOOK_SECRET;

  process.env.PAYMENT_GATEWAY_PROVIDER = 'cashfree';
  process.env.CASHFREE_APP_ID = 'test_app_id';
  process.env.CASHFREE_SECRET_KEY = 'test_secret_key';
  process.env.CASHFREE_WEBHOOK_SECRET = 'whsec_test_12345';

  try {
    const timestamp = '1798448180000';
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: { order_id: 'PAY-EPINO-1-ABC', order_amount: 15000, order_currency: 'INR' },
        payment: {
          cf_payment_id: '987654321',
          payment_status: 'SUCCESS',
          payment_amount: 15000,
          payment_currency: 'INR',
          payment_completion_time: '2026-12-28T10:00:00+05:30',
        },
      },
    });
    const validSig = crypto
      .createHmac('sha256', 'whsec_test_12345')
      .update(`${timestamp}${rawBody}`)
      .digest('base64');

    const okRes = await verifyGatewayWebhook({
      headers: { 'x-webhook-timestamp': timestamp, 'x-webhook-signature': validSig },
      rawBody,
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.verified, true);
    assert.equal(okRes.status, 'Paid');
    assert.equal(okRes.gatewayOrderId, 'PAY-EPINO-1-ABC');
    assert.equal(okRes.transactionId, '987654321');
    assert.equal(okRes.amount, 15000);

    const badRes = await verifyGatewayWebhook({
      headers: { 'x-webhook-timestamp': timestamp, 'x-webhook-signature': 'invalid_sig' },
      rawBody,
    });
    assert.equal(badRes.ok, false);
    assert.equal(badRes.verified, false);
    assert.equal(badRes.code, 'INVALID_WEBHOOK_SIGNATURE');

    const missingRes = await verifyGatewayWebhook({ headers: {}, rawBody });
    assert.equal(missingRes.ok, false);
    assert.equal(missingRes.code, 'MISSING_WEBHOOK_SIGNATURE');
  } finally {
    process.env.PAYMENT_GATEWAY_PROVIDER = prevProvider ?? '';
    process.env.CASHFREE_APP_ID = prevAppId ?? '';
    process.env.CASHFREE_SECRET_KEY = prevSecret ?? '';
    process.env.CASHFREE_WEBHOOK_SECRET = prevWebhookSecret ?? '';
  }
});

console.log(`\nAll ${passed} payment management unit & security checks passed.`);
