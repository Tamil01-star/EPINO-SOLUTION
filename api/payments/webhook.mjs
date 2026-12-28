import { handlePaymentWebhook } from '../../server/paymentService.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const rawBody =
      typeof req.rawBody === 'string'
        ? req.rawBody
        : typeof req.body === 'string'
          ? req.body
          : JSON.stringify(req.body || {});
    const result = await handlePaymentWebhook({
      headers: req.headers,
      rawBody,
    });
    return res.status(result.status).json(result.body);
  } catch (err) {
    return res
      .status(500)
      .json({ error: err instanceof Error ? err.message : 'Webhook processing failed' });
  }
}
