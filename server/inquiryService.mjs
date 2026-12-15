import { ensureSchemaAndSeed, getPool, mapRowToInquiry } from './db.mjs';

export const ALLOWED_STAGES = [
  'Inquiry Received',
  'Requirement Review',
  'UI/UX Design',
  'Development',
  'Testing & QA',
  'Live Deployed',
  'Completed',
];

export const ALLOWED_STATUSES = ['new', 'reviewed', 'in_progress', 'testing', 'completed', 'responded'];

function clampProgress(value, fallback = 10) {
  const num = Number(value);
  if (Number.isNaN(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export async function trackProjectsByEmail(emailInput) {
  const email = String(emailInput || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { status: 400, body: { error: 'Please enter a valid email address.' } };
  }

  await ensureSchemaAndSeed();
  const db = getPool();
  const { rows } = await db.query(
    `
    SELECT * FROM epino_contact_inquiries
    WHERE LOWER(email) = LOWER($1)
    ORDER BY updated_at DESC, created_at DESC
    `,
    [email]
  );

  return {
    status: 200,
    body: {
      email,
      projects: rows.map(mapRowToInquiry),
    },
  };
}

export async function listAllInquiries() {
  await ensureSchemaAndSeed();
  const db = getPool();
  const { rows } = await db.query(
    'SELECT * FROM epino_contact_inquiries ORDER BY updated_at DESC, created_at DESC'
  );
  return { status: 200, body: { inquiries: rows.map(mapRowToInquiry) } };
}

export async function createInquiryFromAdmin(payload) {
  const p = payload || {};
  const name = String(p.name || '').trim();
  const email = String(p.email || '').trim();
  const company = String(p.company || '').trim();
  const projectType = String(p.projectType || '').trim();
  const budget = p.budget ? String(p.budget).trim() : null;
  const description = String(p.description || '').trim();
  const status = ALLOWED_STATUSES.includes(String(p.status || '').trim())
    ? String(p.status).trim()
    : 'in_progress';
  const projectStage = String(p.projectStage || 'Requirement Review').trim();
  const progressPercent = clampProgress(p.progressPercent, 25);
  const adminNotes = p.adminNotes ? String(p.adminNotes).trim() : '';
  const estimatedDelivery = p.estimatedDelivery ? String(p.estimatedDelivery).trim() : '';
  const livePreviewUrl = p.livePreviewUrl ? String(p.livePreviewUrl).trim() : '';

  if (
    name.length < 2 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    company.length < 2 ||
    !projectType ||
    description.length < 10
  ) {
    return {
      status: 400,
      body: { error: 'Name, valid email, company, project type, and description are required.' },
    };
  }

  await ensureSchemaAndSeed();
  const db = getPool();

  const { rows } = await db.query(
    `
    INSERT INTO epino_contact_inquiries (
      name, email, company, project_type, budget, description,
      status, project_stage, progress_percent, admin_notes,
      estimated_delivery, live_preview_url
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING *
    `,
    [
      name,
      email,
      company,
      projectType,
      budget,
      description,
      status,
      projectStage,
      progressPercent,
      adminNotes,
      estimatedDelivery,
      livePreviewUrl,
    ]
  );

  const created = rows[0];
  const trackingCode = `EPINO-${created.id}`;
  const updated = await db.query(
    'UPDATE epino_contact_inquiries SET tracking_code = $2 WHERE id = $1 RETURNING *',
    [created.id, trackingCode]
  );

  return { status: 201, body: { inquiry: mapRowToInquiry(updated.rows[0]) } };
}

export async function updateInquiryFromAdmin(idInput, payload) {
  const id = Number(idInput);
  if (!Number.isInteger(id) || id <= 0) {
    return { status: 400, body: { error: 'Valid inquiry ID is required.' } };
  }

  await ensureSchemaAndSeed();
  const db = getPool();
  const existingRes = await db.query('SELECT * FROM epino_contact_inquiries WHERE id = $1', [id]);
  if (existingRes.rows.length === 0) {
    return { status: 404, body: { error: 'Inquiry / project record not found.' } };
  }

  const current = mapRowToInquiry(existingRes.rows[0]);
  const p = payload || {};

  const nextStatus =
    p.status !== undefined && ALLOWED_STATUSES.includes(String(p.status).trim())
      ? String(p.status).trim()
      : current.status;
  const nextStage =
    p.projectStage !== undefined ? String(p.projectStage).trim() || current.projectStage : current.projectStage;
  const nextProgress =
    p.progressPercent !== undefined ? clampProgress(p.progressPercent, current.progressPercent) : current.progressPercent;
  const nextName = p.name !== undefined ? String(p.name).trim() || current.name : current.name;
  const nextEmail = p.email !== undefined ? String(p.email).trim() || current.email : current.email;
  const nextCompany = p.company !== undefined ? String(p.company).trim() || current.company : current.company;
  const nextProjectType =
    p.projectType !== undefined ? String(p.projectType).trim() || current.projectType : current.projectType;
  const nextBudget = p.budget !== undefined ? (String(p.budget).trim() || null) : current.budget;
  const nextDescription =
    p.description !== undefined ? String(p.description).trim() || current.description : current.description;
  const nextAdminNotes = p.adminNotes !== undefined ? String(p.adminNotes).trim() : current.adminNotes;
  const nextDelivery =
    p.estimatedDelivery !== undefined ? String(p.estimatedDelivery).trim() : current.estimatedDelivery;
  const nextPreviewUrl =
    p.livePreviewUrl !== undefined ? String(p.livePreviewUrl).trim() : current.livePreviewUrl;

  const { rows } = await db.query(
    `
    UPDATE epino_contact_inquiries SET
      name = $2,
      email = $3,
      company = $4,
      project_type = $5,
      budget = $6,
      description = $7,
      status = $8,
      project_stage = $9,
      progress_percent = $10,
      admin_notes = $11,
      estimated_delivery = $12,
      live_preview_url = $13,
      updated_at = NOW()
    WHERE id = $1
    RETURNING *
    `,
    [
      id,
      nextName,
      nextEmail,
      nextCompany,
      nextProjectType,
      nextBudget,
      nextDescription,
      nextStatus,
      nextStage,
      nextProgress,
      nextAdminNotes,
      nextDelivery,
      nextPreviewUrl,
    ]
  );

  return { status: 200, body: { inquiry: mapRowToInquiry(rows[0]) } };
}

export async function deleteInquiryFromAdmin(idInput) {
  const id = Number(idInput);
  if (!Number.isInteger(id) || id <= 0) {
    return { status: 400, body: { error: 'Valid inquiry ID is required.' } };
  }
  await ensureSchemaAndSeed();
  const db = getPool();
  const { rowCount } = await db.query('DELETE FROM epino_contact_inquiries WHERE id = $1', [id]);
  if (rowCount === 0) {
    return { status: 404, body: { error: 'Inquiry / project record not found.' } };
  }
  return { status: 200, body: { ok: true } };
}
