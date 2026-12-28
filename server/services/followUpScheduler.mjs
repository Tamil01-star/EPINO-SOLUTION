import { ensureSchemaAndSeed, getPool } from '../db.mjs';
import { logEmailAudit } from '../emailSchema.mjs';
import { generatePersonalizedEmail } from './emailTemplateEngine.mjs';
import { evaluateLeadEligibility } from './leadQualificationService.mjs';

export async function queueDueFollowUps() {
  await ensureSchemaAndSeed();
  const db = getPool();

  const settingsRes = await db.query('SELECT * FROM epino_automation_settings WHERE id = 1');
  const settings = settingsRes.rows[0] || { sending_mode: 'approval', auto_send_enabled: false, auto_send_paused: false };

  const dueLeads = await db.query(`
    SELECT * FROM epino_client_leads
    WHERE follow_up_date IS NOT NULL
      AND follow_up_date <= CURRENT_DATE
      AND follow_up_count < 3
      AND opt_out_status = false
      AND response_status IN ('None', 'Out of Office')
      AND outreach_status IN ('Sent (Awaiting Reply)', 'Out of Office')
    ORDER BY follow_up_date ASC
    LIMIT 25
  `);

  let queued = 0;
  let skipped = 0;

  for (const lead of dueLeads.rows) {
    const nextStage = Number(lead.follow_up_count || 0) + 1;

    // Check whether an open follow-up already exists in queue
    const existingFollowUp = await db.query(
      `
      SELECT id FROM epino_email_queue
      WHERE lead_id = $1 AND is_follow_up = true AND follow_up_stage = $2
        AND sending_status IN ('Draft', 'Awaiting Approval', 'Scheduled', 'Sending', 'Sent')
      LIMIT 1
      `,
      [lead.lead_id, nextStage]
    );
    if (existingFollowUp.rows.length > 0) {
      skipped += 1;
      continue;
    }

    // Check inbound history / reply / bounce / suppression before scheduling
    const eligibility = await evaluateLeadEligibility(db, lead, { allowFollowUp: true });
    if (!eligibility.eligible) {
      skipped += 1;
      continue;
    }

    const inboundCheck = await db.query(
      `SELECT id, response_category FROM epino_email_history WHERE lead_id = $1 AND direction = 'inbound' AND response_category <> 'Out of Office' LIMIT 1`,
      [lead.lead_id]
    );
    if (inboundCheck.rows.length > 0) {
      skipped += 1;
      continue;
    }

    const draft = generatePersonalizedEmail(lead, 'follow_up', {
      priorSubject: lead.last_email_subject,
      followUpStage: nextStage,
    });

    const isAutoEligible =
      settings.sending_mode === 'auto' &&
      settings.auto_send_enabled &&
      !settings.auto_send_paused &&
      lead.lead_score >= (settings.auto_min_score || 80);

    const idempotencyKey = `followup:${lead.lead_id}:stage${nextStage}`;
    await db.query(
      `
      INSERT INTO epino_email_queue (
        idempotency_key, lead_id, company_name, recipient_email, subject,
        body_text, body_html, template_id, lead_score, email_verification_status,
        sending_mode, approval_status, sending_status, is_follow_up, follow_up_stage
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'follow_up', $8, $9, $10, $11, $12, true, $13)
      ON CONFLICT (idempotency_key) DO NOTHING
      `,
      [
        idempotencyKey,
        lead.lead_id,
        lead.company_name,
        lead.verified_email,
        draft.subject,
        draft.bodyText,
        draft.bodyHtml,
        lead.lead_score,
        lead.verification_status,
        isAutoEligible ? 'auto' : 'approval',
        isAutoEligible ? 'approved' : 'pending',
        isAutoEligible ? 'Scheduled' : 'Awaiting Approval',
        nextStage,
      ]
    );

    await logEmailAudit(db, 'followup_queued', {
      actor: 'scheduler',
      leadId: lead.lead_id,
      details: { stage: nextStage, mode: isAutoEligible ? 'auto' : 'approval' },
    });

    queued += 1;
  }

  return { ok: true, queued, skipped };
}
