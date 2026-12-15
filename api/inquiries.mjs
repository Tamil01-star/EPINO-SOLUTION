import crypto from 'node:crypto';
import {
  createInquiryFromAdmin,
  deleteInquiryFromAdmin,
  listAllInquiries,
  updateInquiryFromAdmin,
} from '../server/inquiryService.mjs';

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
      const result = await listAllInquiries();
      return res.status(result.status).json(result.body);
    }

    if (req.method === 'POST') {
      const result = await createInquiryFromAdmin(req.body);
      return res.status(result.status).json(result.body);
    }

    if (req.method === 'PATCH') {
      const id = req.query?.id || req.body?.id;
      const result = await updateInquiryFromAdmin(id, req.body);
      return res.status(result.status).json(result.body);
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id || req.body?.id;
      const result = await deleteInquiryFromAdmin(id);
      return res.status(result.status).json(result.body);
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
  }
}
