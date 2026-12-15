import crypto from 'node:crypto';
import { ensureSchemaAndSeed, getPool, mapRowToProject } from '../server/db.mjs';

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
  try {
    await ensureSchemaAndSeed();
    const db = getPool();

    if (req.method === 'GET') {
      const onlyVisible = req.query?.public === 'true';
      const sql = onlyVisible
        ? 'SELECT * FROM epino_projects WHERE visible = true ORDER BY sort_order ASC, created_at DESC'
        : 'SELECT * FROM epino_projects ORDER BY sort_order ASC, created_at DESC';
      const { rows } = await db.query(sql);
      return res.status(200).json({ projects: rows.map(mapRowToProject) });
    }

    if (!isAuthorized(req)) {
      return res.status(401).json({ error: 'Unauthorized administrator access.' });
    }

    if (req.method === 'POST') {
      if (req.query?.action === 'reset') {
        await ensureSchemaAndSeed(true);
        const { rows } = await db.query(
          'SELECT * FROM epino_projects ORDER BY sort_order ASC, created_at DESC'
        );
        return res.status(200).json({ projects: rows.map(mapRowToProject) });
      }
      const p = req.body || {};
      const id = p.id || `epino-${Date.now()}`;
      const { rows } = await db.query(
        `
        INSERT INTO epino_projects (
          id, repo_name, title, short_description, full_description,
          category, status, technologies, github_url, live_url,
          preview_image, full_page_image, image_position,
          has_real_screenshot, screenshot_note, features,
          featured, visible, source_type, sort_order
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8::jsonb, $9, $10,
          $11, $12, $13,
          $14, $15, $16::jsonb,
          $17, $18, $19, -1
        )
        RETURNING *
        `,
        [
          id,
          p.repoName || id,
          p.title,
          p.shortDescription,
          p.fullDescription || p.shortDescription,
          p.category || 'Web Applications',
          p.status || (p.liveUrl ? 'Live Deployed' : 'Source Code Available'),
          JSON.stringify(Array.isArray(p.technologies) ? p.technologies : []),
          p.githubUrl || '',
          p.liveUrl || null,
          p.previewImage || '/projects/placeholders/engineering-library-placeholder.svg',
          p.fullPageImage || null,
          p.imagePosition || 'top center',
          Boolean(p.hasRealScreenshot),
          p.screenshotNote || null,
          JSON.stringify(Array.isArray(p.features) ? p.features : []),
          Boolean(p.featured),
          p.visible !== false,
          p.sourceType || 'admin-added',
        ]
      );
      return res.status(201).json({ project: mapRowToProject(rows[0]) });
    }

    if (req.method === 'PUT') {
      const id = req.query?.id || req.body?.id;
      if (!id) return res.status(400).json({ error: 'Project id required.' });
      const existingRes = await db.query('SELECT * FROM epino_projects WHERE id = $1', [id]);
      if (existingRes.rows.length === 0) return res.status(404).json({ error: 'Not found.' });
      const merged = { ...mapRowToProject(existingRes.rows[0]), ...req.body, id };
      const { rows } = await db.query(
        `
        UPDATE epino_projects SET
          repo_name = $2, title = $3, short_description = $4, full_description = $5,
          category = $6, status = $7, technologies = $8::jsonb, github_url = $9, live_url = $10,
          preview_image = $11, full_page_image = $12, image_position = $13,
          has_real_screenshot = $14, screenshot_note = $15, features = $16::jsonb,
          featured = $17, visible = $18, source_type = $19, updated_at = NOW()
        WHERE id = $1
        RETURNING *
        `,
        [
          id,
          merged.repoName,
          merged.title,
          merged.shortDescription,
          merged.fullDescription,
          merged.category,
          merged.status,
          JSON.stringify(merged.technologies || []),
          merged.githubUrl,
          merged.liveUrl || null,
          merged.previewImage,
          merged.fullPageImage || null,
          merged.imagePosition || 'top center',
          Boolean(merged.hasRealScreenshot),
          merged.screenshotNote || null,
          JSON.stringify(merged.features || []),
          Boolean(merged.featured),
          Boolean(merged.visible),
          merged.sourceType || 'verified-portfolio',
        ]
      );
      return res.status(200).json({ project: mapRowToProject(rows[0]) });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id;
      if (!id) return res.status(400).json({ error: 'Project id required.' });
      const { rowCount } = await db.query('DELETE FROM epino_projects WHERE id = $1', [id]);
      if (rowCount === 0) return res.status(404).json({ error: 'Not found.' });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
  }
}
