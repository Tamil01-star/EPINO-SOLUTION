import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureSchemaAndSeed, getPool, mapRowToProject } from './db.mjs';
import { processContactInquiry } from './contactService.mjs';
import {
  createInquiryFromAdmin,
  deleteInquiryFromAdmin,
  listAllInquiries,
  trackProjectsByEmail,
  updateInquiryFromAdmin,
} from './inquiryService.mjs';
import { createGmailAutomationRouter } from './routes/gmailAutomationRoutes.mjs';
import { createSocialAcquisitionRouter } from './routes/socialAcquisitionRoutes.mjs';
import { createPaymentRouter } from './routes/paymentRoutes.mjs';
import { runAutomationWorkerCycle } from './services/emailQueueManager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');

const app = express();
const PORT = Number(process.env.API_PORT || 3001);

app.use(cors());
app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      if (
        req.url &&
        (req.url.includes('/social/instagram/webhook') || req.url.includes('/payments/webhook'))
      ) {
        req.rawBody = buf.toString('utf8');
      }
    },
  })
);

function requireAdmin(req, res, next) {
  const expected = (
    process.env.ADMIN_PASSCODE_HASH ||
    process.env.VITE_ADMIN_PASSCODE_HASH ||
    ''
  )
    .trim()
    .toLowerCase();

  if (!expected) {
    return res.status(503).json({
      error: 'Admin passcode hash is not configured on the server.',
    });
  }

  const provided = String(req.headers['x-admin-token'] || '')
    .trim()
    .toLowerCase();

  if (
    !provided ||
    provided.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  ) {
    return res.status(401).json({ error: 'Unauthorized administrator access.' });
  }

  return next();
}

app.get('/api/health', async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const db = getPool();
    const result = await db.query('SELECT current_database() AS database');
    res.json({ ok: true, database: result.rows[0].database });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'DB error' });
  }
});

app.get('/api/projects', async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const db = getPool();
    const onlyVisible = req.query.public === 'true';
    const sql = onlyVisible
      ? 'SELECT * FROM epino_projects WHERE visible = true ORDER BY sort_order ASC, created_at DESC'
      : 'SELECT * FROM epino_projects ORDER BY sort_order ASC, created_at DESC';
    const { rows } = await db.query(sql);
    res.json({ projects: rows.map(mapRowToProject) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load projects' });
  }
});

app.post('/api/projects', requireAdmin, async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const db = getPool();
    if (req.query?.action === 'reset') {
      await ensureSchemaAndSeed(true);
      const { rows } = await db.query(
        'SELECT * FROM epino_projects ORDER BY sort_order ASC, created_at DESC'
      );
      return res.json({ projects: rows.map(mapRowToProject) });
    }
    const p = req.body || {};

    if (!p.title || !p.shortDescription) {
      return res.status(400).json({ error: 'Title and shortDescription are required.' });
    }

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

    res.status(201).json({ project: mapRowToProject(rows[0]) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create project' });
  }
});

const handleUpdateProject = async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const db = getPool();
    const id = req.params.id || req.query?.id || req.body?.id;
    if (!id) return res.status(400).json({ error: 'Project id required.' });
    const existingRes = await db.query('SELECT * FROM epino_projects WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    const current = mapRowToProject(existingRes.rows[0]);
    const merged = { ...current, ...req.body, id };

    const { rows } = await db.query(
      `
      UPDATE epino_projects SET
        repo_name = $2,
        title = $3,
        short_description = $4,
        full_description = $5,
        category = $6,
        status = $7,
        technologies = $8::jsonb,
        github_url = $9,
        live_url = $10,
        preview_image = $11,
        full_page_image = $12,
        image_position = $13,
        has_real_screenshot = $14,
        screenshot_note = $15,
        features = $16::jsonb,
        featured = $17,
        visible = $18,
        source_type = $19,
        updated_at = NOW()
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

    res.json({ project: mapRowToProject(rows[0]) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update project' });
  }
};

app.put('/api/projects', requireAdmin, handleUpdateProject);
app.put('/api/projects/:id', requireAdmin, handleUpdateProject);

const handleDeleteProject = async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const db = getPool();
    const id = req.params.id || req.query?.id;
    if (!id) return res.status(400).json({ error: 'Project id required.' });
    const { rowCount } = await db.query('DELETE FROM epino_projects WHERE id = $1', [id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Project not found.' });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete project' });
  }
};

app.delete('/api/projects', requireAdmin, handleDeleteProject);
app.delete('/api/projects/:id', requireAdmin, handleDeleteProject);

app.post('/api/projects/reset', requireAdmin, async (_req, res) => {
  try {
    await ensureSchemaAndSeed(true);
    const db = getPool();
    const { rows } = await db.query(
      'SELECT * FROM epino_projects ORDER BY sort_order ASC, created_at DESC'
    );
    res.json({ projects: rows.map(mapRowToProject) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reset projects' });
  }
});

app.post('/api/contact', async (req, res) => {
  try {
    const result = await processContactInquiry(req.body);
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save inquiry' });
  }
});

app.get('/api/track', async (req, res) => {
  try {
    const result = await trackProjectsByEmail(req.query?.email);
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to track project' });
  }
});

app.get('/api/inquiries', requireAdmin, async (_req, res) => {
  try {
    const result = await listAllInquiries();
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch inquiries' });
  }
});

app.post('/api/inquiries', requireAdmin, async (req, res) => {
  try {
    const result = await createInquiryFromAdmin(req.body);
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create tracked project' });
  }
});

const handlePatchInquiry = async (req, res) => {
  try {
    const id = req.params.id || req.query?.id || req.body?.id;
    const result = await updateInquiryFromAdmin(id, req.body);
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update inquiry' });
  }
};

const handleDeleteInquiry = async (req, res) => {
  try {
    const id = req.params.id || req.query?.id || req.body?.id;
    const result = await deleteInquiryFromAdmin(id);
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete inquiry' });
  }
};

app.patch('/api/inquiries', requireAdmin, handlePatchInquiry);
app.patch('/api/inquiries/:id', requireAdmin, handlePatchInquiry);
app.delete('/api/inquiries', requireAdmin, handleDeleteInquiry);
app.delete('/api/inquiries/:id', requireAdmin, handleDeleteInquiry);

app.use('/api', createGmailAutomationRouter(requireAdmin));
app.use('/api', createSocialAcquisitionRouter(requireAdmin));
app.use('/api', createPaymentRouter(requireAdmin));

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

ensureSchemaAndSeed()
  .then(() => {
    app.listen(PORT, '127.0.0.1', () => {
      console.log(`EPINO API server listening on http://127.0.0.1:${PORT} (Neon PostgreSQL connected)`);
    });
    // Background email queue, follow-up scheduler, and Gmail inbox reply monitor (every 5 minutes)
    setInterval(() => {
      void runAutomationWorkerCycle();
    }, 5 * 60 * 1000);
  })
  .catch((err) => {
    console.error('Failed to initialize Neon DB:', err);
    process.exit(1);
  });
