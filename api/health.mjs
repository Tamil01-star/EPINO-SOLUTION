import { ensureSchemaAndSeed, getPool } from '../server/db.mjs';

export default async function handler(_req, res) {
  try {
    await ensureSchemaAndSeed();
    const db = getPool();
    const result = await db.query('SELECT current_database() AS database');
    res.status(200).json({ ok: true, database: result.rows[0].database });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'DB error' });
  }
}
