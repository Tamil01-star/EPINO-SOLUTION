import { ensureSchemaAndSeed, getPool } from '../db.mjs';
import { logEmailAudit } from '../emailSchema.mjs';
import { generatePersonalizedEmail, recommendTemplateForLead } from './emailTemplateEngine.mjs';
import { queueDueFollowUps } from './followUpScheduler.mjs';
import { syncGmailInbox } from './gmailReplyMonitor.mjs';
import { checkSendingRateLimits, sendQueuedEmailById } from './gmailSendService.mjs';
import { evaluateLeadEligibility } from './leadQualificationService.mjs';

export async function getAutomationSettings(dbInput) {
  const db = dbInput || getPool();
  const { rows } = await db.query('SELECT * FROM epino_automation_settings WHERE id = 1');
  return rows[0];
}

export async function updateAutomationSettings(payload = {}) {
  await ensureSchemaAndSeed();
  const db = getPool();
  const cur = await getAutomationSettings(db);

  const sendingMode = ['manual', 'approval', 'auto'].includes(payload.sending_mode)
    ? payload.sending_mode
    : cur.sending_mode;

  // Never allow auto_send_enabled to turn on silently unless explicitly set to true in payload
  const autoSendEnabled =
    payload.auto_send_enabled !== undefined ? Boolean(payload.auto_send_enabled) : cur.auto_send_enabled;
  const autoSendPaused =
    payload.auto_send_paused !== undefined ? Boolean(payload.auto_send_paused) : cur.auto_send_paused;

  const pauseReason =
    payload.auto_send_paused === false ? null : payload.pause_reason !== undefined ? payload.pause_reason : cur.pause_reason;

  const dailyLimit = Math.max(1, Math.min(100, Number(payload.daily_limit ?? cur.daily_limit)));
  const hourlyLimit = Math.max(1, Math.min(30, Number(payload.hourly_limit ?? cur.hourly_limit)));
  const autoMinScore = Math.max(0, Math.min(100, Number(payload.auto_min_score ?? cur.auto_min_score)));
  const f1 = Math.max(1, Math.min(30, Number(payload.followup_1_days ?? cur.followup_1_days)));
  const f2 = Math.max(1, Math.min(30, Number(payload.followup_2_days ?? cur.followup_2_days)));
  const f3 = Math.max(1, Math.min(30, Number(payload.followup_3_days ?? cur.followup_3_days)));

  const allowedCities = Array.isArray(payload.auto_allowed_cities)
    ? payload.auto_allowed_cities
    : cur.auto_allowed_cities;
  const allowedIndustries = Array.isArray(payload.auto_allowed_industries)
    ? payload.auto_allowed_industries
    : cur.auto_allowed_industries;

  const { rows } = await db.query(
    `
    UPDATE epino_automation_settings SET
      sending_mode = $1,
      auto_send_enabled = $2,
      auto_send_paused = $3,
      pause_reason = $4,
      daily_limit = $5,
      hourly_limit = $6,
      auto_min_score = $7,
      followup_1_days = $8,
      followup_2_days = $9,
      followup_3_days = $10,
      auto_allowed_cities = $11::jsonb,
      auto_allowed_industries = $12::jsonb,
      updated_at = NOW()
    WHERE id = 1
    RETURNING *
    `,
    [
      sendingMode,
      autoSendEnabled,
      autoSendPaused,
      pauseReason,
      dailyLimit,
      hourlyLimit,
      autoMinScore,
      f1,
      f2,
      f3,
      JSON.stringify(allowedCities || []),
      JSON.stringify(allowedIndustries || []),
    ]
  );

  await logEmailAudit(db, 'automation_settings_updated', { details: rows[0] });
  return rows[0];
}

export async function stopAllSending() {
  await ensureSchemaAndSeed();
  const db = getPool();
  await db.query(
    `
    UPDATE epino_automation_settings
    SET auto_send_enabled = false, auto_send_paused = true, sending_mode = 'approval',
        pause_reason = 'Emergency Stop All Sending activated by administrator.', updated_at = NOW()
    WHERE id = 1
    `
  );
  await db.query(
    `
    UPDATE epino_email_queue
    SET sending_status = 'Awaiting Approval', approval_status = 'pending', updated_at = NOW()
    WHERE sending_status = 'Scheduled'
    `
  );
  await logEmailAudit(db, 'emergency_stop_all_sending');
  return getAutomationSettings(db);
}

export async function generateAndQueueEmailForLead(leadId, { templateId = null, modeOverride = null } = {}) {
  await ensureSchemaAndSeed();
  const db = getPool();

  const leadRes = await db.query('SELECT * FROM epino_client_leads WHERE lead_id = $1', [leadId]);
  const lead = leadRes.rows[0];
  if (!lead) {
    return { ok: false, status: 404, error: `Lead ${leadId} not found.` };
  }

  const eligibility = await evaluateLeadEligibility(db, lead);
  if (!eligibility.eligible) {
    const isDup = eligibility.reasons.some((r) => r.toLowerCase().includes('duplicate'));
    return {
      ok: false,
      status: isDup ? 409 : 400,
      error: eligibility.reasons.join(' '),
      checks: eligibility.checks,
    };
  }

  const settings = await getAutomationSettings(db);
  const chosenTemplate = templateId || recommendTemplateForLead(lead);
  const generated = generatePersonalizedEmail(lead, chosenTemplate);

  if (generated.qualityWarnings.length > 0) {
    return { ok: false, status: 400, error: `Personalization check failed: ${generated.qualityWarnings.join(' ')}` };
  }

  const effectiveMode = modeOverride || settings.sending_mode || 'approval';
  const allowedCities = Array.isArray(settings.auto_allowed_cities) ? settings.auto_allowed_cities : [];
  const allowedIndustries = Array.isArray(settings.auto_allowed_industries) ? settings.auto_allowed_industries : [];

  const cityOk = allowedCities.length === 0 || allowedCities.some((c) => String(c).toLowerCase() === String(lead.city || '').toLowerCase());
  const indOk = allowedIndustries.length === 0 || allowedIndustries.some((i) => String(i).toLowerCase() === String(lead.industry || '').toLowerCase());

  const canAutoSchedule =
    effectiveMode === 'auto' &&
    settings.auto_send_enabled &&
    !settings.auto_send_paused &&
    lead.lead_score >= (settings.auto_min_score || 80) &&
    cityOk &&
    indOk;

  const initialStatus = effectiveMode === 'manual' ? 'Draft' : canAutoSchedule ? 'Scheduled' : 'Awaiting Approval';
  const approvalStatus = canAutoSchedule ? 'approved' : 'pending';
  const idempotencyKey = `initial:${lead.lead_id}:${String(lead.verified_email).toLowerCase()}`;

  const insertRes = await db.query(
    `
    INSERT INTO epino_email_queue (
      idempotency_key, lead_id, company_name, recipient_email, subject,
      body_text, body_html, template_id, lead_score, email_verification_status,
      sending_mode, approval_status, sending_status, is_follow_up, follow_up_stage
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, false, 0)
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING *
    `,
    [
      idempotencyKey,
      lead.lead_id,
      lead.company_name,
      lead.verified_email,
      generated.subject,
      generated.bodyText,
      generated.bodyHtml,
      generated.templateId,
      lead.lead_score,
      lead.verification_status,
      effectiveMode,
      approvalStatus,
      initialStatus,
    ]
  );

  if (insertRes.rows.length === 0) {
    return { ok: false, status: 409, error: `Duplicate prevented: an email for ${lead.company_name} (${lead.verified_email}) is already queued or sent.` };
  }

  await db.query(
    `
    UPDATE epino_client_leads SET
      email_status = $2,
      last_email_subject = $3,
      next_action = $4,
      updated_at = NOW()
    WHERE lead_id = $1
    `,
    [
      lead.lead_id,
      initialStatus,
      generated.subject,
      initialStatus === 'Scheduled' ? 'Scheduled for Auto-Send' : 'Review & Approve Draft',
    ]
  );

  await logEmailAudit(db, 'email_generated', {
    leadId: lead.lead_id,
    details: { templateId: generated.templateId, mode: effectiveMode, status: initialStatus },
  });

  return { ok: true, status: 201, queueItem: insertRes.rows[0] };
}

export async function generateBulkEligibleEmails({ city = null, minScore = 60, limit = 10, templateId = null } = {}) {
  await ensureSchemaAndSeed();
  const db = getPool();
  const leadsRes = await db.query(
    `
    SELECT * FROM epino_client_leads
    WHERE opt_out_status = false
      AND verified_email IS NOT NULL
      AND lead_score >= $1
      AND ($2::text IS NULL OR LOWER(city) = LOWER($2))
      AND email_status = 'Not Generated'
    ORDER BY lead_score DESC
    LIMIT $3
    `,
    [Number(minScore) || 0, city || null, Math.min(50, Number(limit) || 10)]
  );

  const created = [];
  const skipped = [];
  for (const l of leadsRes.rows) {
    const res = await generateAndQueueEmailForLead(l.lead_id, { templateId });
    if (res.ok) created.push(res.queueItem);
    else skipped.push({ leadId: l.lead_id, company: l.company_name, reason: res.error });
  }
  return { ok: true, createdCount: created.length, skippedCount: skipped.length, created, skipped };
}

export async function markLeadOptOut(leadIdOrEmail, reason = 'opted_out') {
  await ensureSchemaAndSeed();
  const db = getPool();
  const val = String(leadIdOrEmail || '').trim();

  let lead = null;
  if (val.includes('@')) {
    const r = await db.query('SELECT * FROM epino_client_leads WHERE LOWER(verified_email) = LOWER($1) LIMIT 1', [val]);
    lead = r.rows[0] || null;
  } else {
    const r = await db.query('SELECT * FROM epino_client_leads WHERE lead_id = $1 LIMIT 1', [val]);
    lead = r.rows[0] || null;
  }

  const emailToSuppress = (lead?.verified_email || (val.includes('@') ? val : '')).toLowerCase();
  if (emailToSuppress) {
    await db.query(
      `INSERT INTO epino_suppression_list (email, reason, lead_id, notes) VALUES ($1, $2, $3, 'Marked via Admin / Opt-Out') ON CONFLICT (email) DO NOTHING`,
      [emailToSuppress, reason, lead?.lead_id || null]
    );
  }

  if (lead) {
    await db.query(
      `
      UPDATE epino_client_leads SET
        opt_out_status = true,
        email_status = 'Opted Out',
        outreach_status = 'Opted Out',
        response_status = 'No Further Contact',
        client_interest = 'Opted Out',
        follow_up_date = NULL,
        next_action = 'Suppressed — Do Not Contact',
        updated_at = NOW()
      WHERE lead_id = $1
      `,
      [lead.lead_id]
    );

    await db.query(
      `UPDATE epino_email_queue SET sending_status = 'Opted Out', approval_status = 'rejected', updated_at = NOW() WHERE lead_id = $1 AND sending_status IN ('Draft', 'Awaiting Approval', 'Scheduled')`,
      [lead.lead_id]
    );
  }

  await logEmailAudit(db, 'opt_out_recorded', {
    leadId: lead?.lead_id || null,
    details: { email: emailToSuppress, reason },
  });

  return { ok: true, email: emailToSuppress, leadId: lead?.lead_id || null };
}

export async function getEmailAnalyticsDashboard() {
  await ensureSchemaAndSeed();
  const db = getPool();

  const leadStats = await db.query(`
    SELECT
      COUNT(*)::int AS total_leads,
      COUNT(*) FILTER (WHERE lead_score >= 60 AND verified_email IS NOT NULL AND opt_out_status = false)::int AS qualified_leads,
      COUNT(*) FILTER (WHERE email_status <> 'Not Generated')::int AS emails_generated,
      COUNT(*) FILTER (WHERE response_status IN ('Interested','Requesting More Information','Requesting Pricing','Meeting Request','Negotiation'))::int AS interested_clients,
      COUNT(*) FILTER (WHERE response_status = 'Not Interested')::int AS not_interested_clients,
      COUNT(*) FILTER (WHERE response_status = 'Meeting Request')::int AS meetings_requested,
      COUNT(*) FILTER (WHERE follow_up_date IS NOT NULL AND opt_out_status = false AND response_status IN ('None','Out of Office'))::int AS followups_pending,
      COUNT(*) FILTER (WHERE opt_out_status = true)::int AS opt_out_count
    FROM epino_client_leads
  `);

  const queueStats = await db.query(`
    SELECT
      COUNT(*) FILTER (WHERE sending_status = 'Awaiting Approval')::int AS awaiting_approval,
      COUNT(*) FILTER (WHERE sending_status = 'Sent')::int AS total_sent,
      COUNT(*) FILTER (WHERE sending_status = 'Failed')::int AS total_failed,
      COUNT(*) FILTER (WHERE sending_status = 'Bounced')::int AS total_bounced
    FROM epino_email_queue
  `);

  const replyStats = await db.query(`
    SELECT COUNT(*)::int AS total_replies
    FROM epino_email_history
    WHERE direction = 'inbound' AND status = 'Replied' AND response_category <> 'Out of Office'
  `);

  const cityBreakdown = await db.query(`
    SELECT
      COALESCE(NULLIF(city, ''), 'Unspecified') AS city,
      COUNT(*)::int AS leads,
      COUNT(*) FILTER (WHERE email_status = 'Sent (Accepted by Gmail API)' OR email_status = 'Replied')::int AS sent,
      COUNT(*) FILTER (WHERE response_status IN ('Interested','Requesting More Information','Requesting Pricing','Meeting Request','Negotiation'))::int AS interested
    FROM epino_client_leads
    GROUP BY 1
    ORDER BY leads DESC
  `);

  const industryBreakdown = await db.query(`
    SELECT
      COALESCE(NULLIF(industry, ''), 'Unspecified') AS industry,
      COUNT(*)::int AS leads,
      COUNT(*) FILTER (WHERE email_status = 'Sent (Accepted by Gmail API)' OR email_status = 'Replied')::int AS sent,
      COUNT(*) FILTER (WHERE response_status IN ('Interested','Requesting More Information','Requesting Pricing','Meeting Request','Negotiation'))::int AS interested
    FROM epino_client_leads
    GROUP BY 1
    ORDER BY leads DESC
  `);

  const templateBreakdown = await db.query(`
    SELECT
      template_id,
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE sending_status = 'Sent')::int AS sent,
      COUNT(*) FILTER (WHERE sending_status = 'Replied')::int AS replied
    FROM epino_email_queue
    GROUP BY 1
    ORDER BY total DESC
  `);

  const rateLimits = await checkSendingRateLimits(db);
  const ls = leadStats.rows[0];
  const qs = queueStats.rows[0];
  const totalSent = qs.total_sent || 0;
  const totalReplies = replyStats.rows[0]?.total_replies || 0;

  return {
    summary: {
      totalLeads: ls.total_leads,
      totalQualifiedLeads: ls.qualified_leads,
      totalEmailsGenerated: ls.emails_generated,
      totalAwaitingApproval: qs.awaiting_approval,
      totalEmailsSent: totalSent,
      totalFailedEmails: qs.total_failed,
      totalBouncedEmails: qs.total_bounced,
      totalClientReplies: totalReplies,
      interestedClients: ls.interested_clients,
      notInterestedClients: ls.not_interested_clients,
      meetingsRequested: ls.meetings_requested,
      followUpsPending: ls.followups_pending,
      optOutCount: ls.opt_out_count,
      responseRatePct: totalSent > 0 ? Number(((totalReplies / totalSent) * 100).toFixed(1)) : 0,
      conversionRatePct: totalSent > 0 ? Number(((ls.interested_clients / totalSent) * 100).toFixed(1)) : 0,
      sentToday: rateLimits.sentToday,
      sentLastHour: rateLimits.sentLastHour,
    },
    cityBreakdown: cityBreakdown.rows,
    industryBreakdown: industryBreakdown.rows,
    templateBreakdown: templateBreakdown.rows,
  };
}

let workerRunning = false;

export async function runAutomationWorkerCycle() {
  if (workerRunning) return { skipped: true };
  workerRunning = true;
  try {
    await ensureSchemaAndSeed();
    const db = getPool();
    const settings = await getAutomationSettings(db);
    const connRes = await db.query('SELECT status, account_verified FROM epino_gmail_connections WHERE id = 1');
    const conn = connRes.rows[0];

    // Only poll inbox & process scheduled auto-sends if Gmail is genuinely connected & verified
    if (!conn || conn.status !== 'connected' || !conn.account_verified) {
      return { skipped: true, reason: 'gmail_not_connected' };
    }

    await syncGmailInbox();
    await queueDueFollowUps();

    if (settings?.sending_mode === 'auto' && settings?.auto_send_enabled && !settings?.auto_send_paused) {
      const dueRes = await db.query(
        `
        SELECT id FROM epino_email_queue
        WHERE sending_status = 'Scheduled'
          AND approval_status = 'approved'
          AND (scheduled_for IS NULL OR scheduled_for <= NOW())
        ORDER BY lead_score DESC, created_at ASC
        LIMIT 3
        `
      );
      for (const row of dueRes.rows) {
        await sendQueuedEmailById(row.id, { actor: 'auto_worker', bypassAutoCheck: false });
      }
    }

    return { ok: true };
  } catch (err) {
    console.error('Automation worker cycle error:', err);
    return { ok: false, error: err instanceof Error ? err.message : 'Worker error' };
  } finally {
    workerRunning = false;
  }
}
