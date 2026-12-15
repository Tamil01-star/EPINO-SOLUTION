import crypto from 'node:crypto';
import { ensureSchemaAndSeed, getPool } from '../server/db.mjs';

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
    await ensureSchemaAndSeed();
    const db = getPool();

    if (req.method === 'GET') {
      const { rows } = await db.query(
        'SELECT * FROM epino_contact_inquiries ORDER BY created_at DESC'
      );
      return res.status(200).json({ inquiries: rows });
    }

    if (req.method === 'PATCH') {
      const id = req.query?.id || req.body?.id;
      const status = String(req.body?.status || '').trim();
      if (!id || !['new', 'reviewed', 'responded'].includes(status)) {
        return res.status(400).json({ error: 'Invalid inquiry id or status.' });
      }
      const { rows } = await db.query(
        'UPDATE epino_contact_inquiries SET status = $2 WHERE id = $1 RETURNING *',
        [id, status]
      );
      if (rows.length === 0) return res.status(404).json({ error: 'Inquiry not found.' });
      return res.status(200).json({ inquiry: rows[0] });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
  }
}
