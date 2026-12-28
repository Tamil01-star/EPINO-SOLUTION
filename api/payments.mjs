import crypto from 'node:crypto';
import {
  createPaymentRequestAdmin,
  getAllPaymentsHistoryAdmin,
  getPaymentsForInquiryAdmin,
  updatePaymentRequestAdmin,
} from '../server/paymentService.mjs';

function isAuthorized(req) {
  const expected = (
    process.env.ADMIN_PASSCODE_HASH ||
    process.env.VITE_ADMIN_PASSCODE_HASH ||
    ''
  )
    .trim()
    .toLowerCase();
  const provided = String(req.headers['x-admin-token'] || '')
    .trim()
    .toLowerCase();
  if (!expected || !provided || provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

export default async function handler(req, res) {
  if (!isAuthorized(req)) {
    return res.status(401).json({ error: 'Unauthorized administrator access.' });
  }

  try {
    if (req.method === 'GET') {
      const result =
        req.query?.scope === 'all' || !req.query?.inquiryId
          ? await getAllPaymentsHistoryAdmin()
          : await getPaymentsForInquiryAdmin(req.query?.inquiryId);
      return res.status(result.status).json(result.body);
    }

    if (req.method === 'POST') {
      const result = await createPaymentRequestAdmin(req.body);
      return res.status(result.status).json(result.body);
    }

    if (req.method === 'PATCH') {
      const paymentId = req.query?.paymentId || req.body?.paymentId;
      const result = await updatePaymentRequestAdmin(paymentId, req.body);
      return res.status(result.status).json(result.body);
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
  }
}
