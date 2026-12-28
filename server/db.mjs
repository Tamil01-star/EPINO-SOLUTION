import 'dotenv/config';
import { createRequire } from 'node:module';
import pg from 'pg';
import { ensureEmailAutomationSchema } from './emailSchema.mjs';
import { ensureSocialAcquisitionSchema } from './socialSchema.mjs';
import { ensurePaymentSchema } from './paymentSchema.mjs';

const { Pool } = pg;
const require = createRequire(import.meta.url);

let pool;

export function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not set.');
    }
    pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
    });
    pool.on('error', (err) => {
      console.error('PostgreSQL pool idle error (recovering):', err.message);
    });
  }
  return pool;
}

export function mapRowToProject(row) {
  return {
    id: row.id,
    repoName: row.repo_name,
    title: row.title,
    shortDescription: row.short_description,
    fullDescription: row.full_description,
    category: row.category,
    status: row.status,
    technologies: Array.isArray(row.technologies) ? row.technologies : [],
    githubUrl: row.github_url,
    liveUrl: row.live_url,
    previewImage: row.preview_image,
    fullPageImage: row.full_page_image || undefined,
    imagePosition: row.image_position || 'top center',
    hasRealScreenshot: Boolean(row.has_real_screenshot),
    screenshotNote: row.screenshot_note || undefined,
    features: Array.isArray(row.features) ? row.features : [],
    featured: Boolean(row.featured),
    visible: Boolean(row.visible),
    sourceType: row.source_type || 'verified-portfolio',
    lastUpdated: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  };
}

export function mapRowToInquiry(row) {
  return {
    id: Number(row.id),
    trackingCode: row.tracking_code || `EPINO-${row.id}`,
    name: row.name,
    email: row.email,
    phone: row.phone || '',
    company: row.company,
    projectType: row.project_type,
    budget: row.budget || null,
    description: row.description,
    status: row.status || 'new',
    projectStage: row.project_stage || 'Inquiry Received',
    progressPercent:
      typeof row.progress_percent === 'number' ? row.progress_percent : 10,
    adminNotes: row.admin_notes || '',
    estimatedDelivery: row.estimated_delivery || '',
    livePreviewUrl: row.live_preview_url || '',
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at
      ? new Date(row.updated_at).toISOString()
      : row.created_at
        ? new Date(row.created_at).toISOString()
        : new Date().toISOString(),
  };
}

let initializedPromise = null;

export async function ensureSchemaAndSeed(forceReseed = false) {
  const db = getPool();

  if (!initializedPromise || forceReseed) {
    initializedPromise = (async () => {
      await db.query(`
        CREATE TABLE IF NOT EXISTS epino_projects (
          id TEXT PRIMARY KEY,
          repo_name TEXT NOT NULL,
          title TEXT NOT NULL,
          short_description TEXT NOT NULL,
          full_description TEXT NOT NULL,
          category TEXT NOT NULL,
          status TEXT NOT NULL,
          technologies JSONB NOT NULL DEFAULT '[]'::jsonb,
          github_url TEXT NOT NULL,
          live_url TEXT,
          preview_image TEXT NOT NULL,
          full_page_image TEXT,
          image_position TEXT DEFAULT 'top center',
          has_real_screenshot BOOLEAN NOT NULL DEFAULT true,
          screenshot_note TEXT,
          features JSONB NOT NULL DEFAULT '[]'::jsonb,
          featured BOOLEAN NOT NULL DEFAULT false,
          visible BOOLEAN NOT NULL DEFAULT true,
          source_type TEXT NOT NULL DEFAULT 'verified-portfolio',
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS epino_contact_inquiries (
          id BIGSERIAL PRIMARY KEY,
          tracking_code TEXT,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT,
          company TEXT NOT NULL,
          project_type TEXT NOT NULL,
          budget TEXT,
          description TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'new',
          project_stage TEXT NOT NULL DEFAULT 'Inquiry Received',
          progress_percent INTEGER NOT NULL DEFAULT 10,
          admin_notes TEXT,
          estimated_delivery TEXT,
          live_preview_url TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      await db.query(`
        ALTER TABLE epino_contact_inquiries
          ADD COLUMN IF NOT EXISTS tracking_code TEXT,
          ADD COLUMN IF NOT EXISTS phone TEXT,
          ADD COLUMN IF NOT EXISTS project_stage TEXT NOT NULL DEFAULT 'Inquiry Received',
          ADD COLUMN IF NOT EXISTS progress_percent INTEGER NOT NULL DEFAULT 10,
          ADD COLUMN IF NOT EXISTS admin_notes TEXT,
          ADD COLUMN IF NOT EXISTS estimated_delivery TEXT,
          ADD COLUMN IF NOT EXISTS live_preview_url TEXT,
          ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
      `);

      await db.query(`
        UPDATE epino_contact_inquiries
        SET tracking_code = 'EPINO-' || id
        WHERE tracking_code IS NULL OR tracking_code = '';
      `);

      await ensureEmailAutomationSchema(db);
      await ensureSocialAcquisitionSchema(db);
      await ensurePaymentSchema(db);

      const { rows } = await db.query('SELECT COUNT(*)::int AS count FROM epino_projects');
      if (forceReseed || rows[0].count === 0) {
        const seedProjects = require('../src/data/projects.json');
        if (forceReseed) {
          await db.query('DELETE FROM epino_projects');
        }
        for (let i = 0; i < seedProjects.length; i += 1) {
          const p = seedProjects[i];
          await db.query(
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
              $17, $18, $19, $20
            )
            ON CONFLICT (id) DO NOTHING
            `,
            [
              p.id,
              p.repoName,
              p.title,
              p.shortDescription,
              p.fullDescription,
              p.category,
              p.status,
              JSON.stringify(p.technologies || []),
              p.githubUrl,
              p.liveUrl || null,
              p.previewImage,
              p.fullPageImage || null,
              p.imagePosition || 'top center',
              Boolean(p.hasRealScreenshot),
              p.screenshotNote || null,
              JSON.stringify(p.features || []),
              Boolean(p.featured),
              Boolean(p.visible),
              p.sourceType || 'verified-portfolio',
              i,
            ]
          );
        }
      }
    })();
  }

  return initializedPromise;
}
