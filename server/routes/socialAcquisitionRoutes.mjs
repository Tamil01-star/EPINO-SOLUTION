import express from 'express';
import { ensureSchemaAndSeed, getPool } from '../db.mjs';
import { logEmailAudit } from '../emailSchema.mjs';
import {
  auditPublicWebsite,
  saveOrUpdateResearchedLead,
} from '../services/clientResearchService.mjs';
import { generateThreeChannelDraftsForLead } from '../services/socialMessageEngine.mjs';
import {
  buildInstagramAuthUrl,
  buildLinkedInAuthUrl,
  disconnectSocialAccount,
  getSocialConnectionsStatus,
  handleInstagramOAuthCallback,
  handleLinkedInOAuthCallback,
  processInstagramWebhookEvent,
  sendEligibleInstagramApiReply,
  verifyMetaWebhookSignature,
} from '../services/socialOAuthService.mjs';

export function createSocialAcquisitionRouter(requireAdmin) {
  const router = express.Router();

  // --- OAuth Callbacks (CSRF-protected via HMAC state) ---
  router.get('/social/instagram/oauth/callback', async (req, res) => {
    const result = await handleInstagramOAuthCallback({
      code: req.query?.code,
      state: req.query?.state,
      error: req.query?.error,
    });
    const appBase = (process.env.APP_PUBLIC_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
    if (result.ok) {
      return res.redirect(`${appBase}/admin?tab=social&ig_connected=1&handle=${encodeURIComponent(result.handle || '')}`);
    }
    return res.redirect(`${appBase}/admin?tab=social&social_error=${encodeURIComponent(result.error || 'Instagram OAuth failed')}`);
  });

  router.get('/social/linkedin/oauth/callback', async (req, res) => {
    const result = await handleLinkedInOAuthCallback({
      code: req.query?.code,
      state: req.query?.state,
      error: req.query?.error,
    });
    const appBase = (process.env.APP_PUBLIC_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
    if (result.ok) {
      return res.redirect(`${appBase}/admin?tab=social&li_connected=1&name=${encodeURIComponent(result.name || '')}`);
    }
    return res.redirect(`${appBase}/admin?tab=social&social_error=${encodeURIComponent(result.error || 'LinkedIn OAuth failed')}`);
  });

  // --- Official Meta Instagram Webhook (Verification + Inbound Events) ---
  router.get('/social/instagram/webhook', (req, res) => {
    const mode = req.query?.['hub.mode'];
    const token = req.query?.['hub.verify_token'];
    const challenge = req.query?.['hub.challenge'];
    if (mode === 'subscribe' && token && token === process.env.META_WEBHOOK_VERIFY_TOKEN) {
      return res.status(200).send(String(challenge));
    }
    return res.status(403).send('Webhook verification failed.');
  });

  router.post('/social/instagram/webhook', async (req, res) => {
    try {
      const rawBody = req.rawBody || JSON.stringify(req.body || {});
      const sig = req.headers['x-hub-signature-256'];
      if (process.env.META_APP_SECRET && !verifyMetaWebhookSignature(rawBody, sig)) {
        return res.status(401).json({ error: 'Invalid webhook signature.' });
      }
      const result = await processInstagramWebhookEvent(req.body || {});
      return res.status(200).json(result);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Webhook error' });
    }
  });

  // --- Protected Connection Management ---
  router.get('/social/connections', requireAdmin, async (_req, res) => {
    try {
      const connections = await getSocialConnectionsStatus();
      res.json({ connections });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load social connections' });
    }
  });

  router.get('/social/instagram/oauth/start', requireAdmin, (_req, res) => {
    const auth = buildInstagramAuthUrl('/admin');
    return res.status(auth.ok ? 200 : 400).json(auth);
  });

  router.get('/social/linkedin/oauth/start', requireAdmin, (_req, res) => {
    const auth = buildLinkedInAuthUrl('/admin');
    return res.status(auth.ok ? 200 : 400).json(auth);
  });

  router.post('/social/:provider/disconnect', requireAdmin, async (req, res) => {
    const result = await disconnectSocialAccount(req.params.provider);
    res.status(result.status || (result.ok ? 200 : 400)).json(result);
  });

  // --- Dashboard Stats (Unified from existing epino_client_leads + outreach tables) ---
  router.get('/social/dashboard', requireAdmin, async (_req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();

      const [leadsAgg, msgsAgg, followUpsCount, connections] = await Promise.all([
        db.query(`
          SELECT
            COUNT(*)::int AS total_companies,
            COUNT(*) FILTER (WHERE overall_client_status = 'New Lead' OR outreach_status = 'Not Contacted')::int AS new_potential_clients,
            COUNT(*) FILTER (WHERE instagram_profile_url IS NOT NULL AND instagram_profile_url <> '' AND instagram_profile_url <> 'Not Found')::int AS ig_profiles_identified,
            COUNT(*) FILTER (WHERE (linkedin_company_url IS NOT NULL AND linkedin_company_url <> '') OR (linkedin_contact_url IS NOT NULL AND linkedin_contact_url <> ''))::int AS li_profiles_identified,
            COUNT(*) FILTER (WHERE response_status IN ('Replied', 'Interested'))::int AS replies_received,
            COUNT(*) FILTER (WHERE response_status = 'Interested' OR client_interest = 'High')::int AS interested_clients,
            COUNT(*) FILTER (WHERE overall_client_status = 'Converted')::int AS converted_clients
          FROM epino_client_leads
        `),
        db.query(`
          SELECT
            COUNT(*) FILTER (WHERE approval_status = 'draft')::int AS messages_drafted,
            COUNT(*) FILTER (WHERE approval_status = 'approved' AND message_status = 'Approved')::int AS messages_approved,
            COUNT(*) FILTER (WHERE message_status = 'Manually Sent')::int AS messages_manually_sent,
            COUNT(*) FILTER (WHERE message_status = 'Sent via API')::int AS messages_api_sent,
            COUNT(*) FILTER (WHERE reply_status IN ('Replied', 'Interested'))::int AS social_replies
          FROM epino_social_outreach_messages
        `),
        db.query(`
          SELECT COUNT(*)::int AS due_followups
          FROM epino_client_leads
          WHERE opt_out_status = false
            AND (
              (social_next_followup_date IS NOT NULL AND social_next_followup_date <= CURRENT_DATE)
              OR (follow_up_date IS NOT NULL AND follow_up_date <= CURRENT_DATE)
            )
            AND response_status NOT IN ('Interested', 'Not Interested', 'No Further Contact', 'Opted Out', 'Bounced')
        `),
        getSocialConnectionsStatus(),
      ]);

      res.json({
        stats: {
          ...leadsAgg.rows[0],
          ...msgsAgg.rows[0],
          due_followups: followUpsCount.rows[0].due_followups,
        },
        connections,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load dashboard stats' });
    }
  });

  // --- Leads with Filtering ---
  router.get('/social/leads', requireAdmin, async (req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const { platform, category, location, priority, status, response, search } = req.query || {};

      const where = [];
      const params = [];

      if (platform === 'instagram') {
        where.push(`instagram_profile_url IS NOT NULL AND instagram_profile_url <> '' AND instagram_profile_url <> 'Not Found'`);
      } else if (platform === 'linkedin') {
        where.push(`((linkedin_company_url IS NOT NULL AND linkedin_company_url <> '') OR (linkedin_contact_url IS NOT NULL AND linkedin_contact_url <> ''))`);
      } else if (platform === 'missing_social') {
        where.push(`(instagram_profile_url IS NULL OR instagram_profile_url = '') AND (linkedin_company_url IS NULL OR linkedin_company_url = '') AND (linkedin_contact_url IS NULL OR linkedin_contact_url = '')`);
      }

      if (category) {
        params.push(`%${String(category).trim()}%`);
        where.push(`(COALESCE(business_category, industry, '') ILIKE $${params.length})`);
      }
      if (location) {
        params.push(`%${String(location).trim()}%`);
        where.push(`(COALESCE(city, '') || ' ' || COALESCE(country, '')) ILIKE $${params.length}`);
      }
      if (priority) {
        params.push(String(priority).trim());
        where.push(`lead_priority = $${params.length}`);
      }
      if (status) {
        params.push(String(status).trim());
        where.push(`(outreach_status = $${params.length} OR instagram_message_status = $${params.length} OR linkedin_message_status = $${params.length})`);
      }
      if (response) {
        params.push(String(response).trim());
        where.push(`response_status = $${params.length}`);
      }
      if (search) {
        params.push(`%${String(search).trim()}%`);
        where.push(`(company_name ILIKE $${params.length} OR COALESCE(official_website, '') ILIKE $${params.length} OR COALESCE(verified_email, '') ILIKE $${params.length})`);
      }

      const sql = `
        SELECT * FROM epino_client_leads
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY updated_at DESC, lead_score DESC
        LIMIT 300
      `;
      const { rows } = await db.query(sql, params);
      res.json({ leads: rows });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load leads' });
    }
  });

  // --- Update Social Profile / Status on Existing Lead ---
  router.patch('/social/leads/:leadId', requireAdmin, async (req, res) => {
    try {
      const leadId = String(req.params.leadId || '').trim();
      const body = req.body || {};
      const result = await saveOrUpdateResearchedLead({ ...body, company_name: body.company_name || leadId });
      if (!body.company_name) {
        // Direct field update by lead_id
        await ensureSchemaAndSeed();
        const db = getPool();
        const allowed = [
          'instagram_username',
          'instagram_profile_url',
          'instagram_verification_status',
          'instagram_message_status',
          'linkedin_company_url',
          'linkedin_contact_url',
          'linkedin_verification_status',
          'linkedin_message_status',
          'response_status',
          'client_response_summary',
          'overall_client_status',
          'social_next_followup_date',
          'social_followup_stage',
          'lead_priority',
          'opt_out_status',
        ];
        const sets = [];
        const params = [leadId];
        for (const k of allowed) {
          if (body[k] !== undefined) {
            params.push(body[k]);
            sets.push(`${k} = $${params.length}`);
          }
        }
        if (sets.length === 0) {
          return res.status(400).json({ error: 'No valid fields provided to update.' });
        }
        sets.push('updated_at = NOW()');
        const { rows } = await db.query(
          `UPDATE epino_client_leads SET ${sets.join(', ')} WHERE lead_id = $1 RETURNING *`,
          params
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Lead not found.' });
        return res.json({ ok: true, lead: rows[0] });
      }
      return res.status(result.status || (result.ok ? 200 : 400)).json(result);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Update failed' });
    }
  });

  // --- Client Research: Safe Public Website Audit ---
  router.post('/social/research/audit-website', requireAdmin, async (req, res) => {
    try {
      const { url } = req.body || {};
      if (!url) return res.status(400).json({ error: 'Website URL is required.' });
      const audit = await auditPublicWebsite(url);
      return res.json(audit);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Website audit failed' });
    }
  });

  // --- Client Research: Save or Merge Lead into Existing DB (Duplicate Protected) ---
  router.post('/social/research/save', requireAdmin, async (req, res) => {
    try {
      const result = await saveOrUpdateResearchedLead(req.body || {});
      return res.status(result.status || (result.ok ? 200 : 400)).json(result);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save lead' });
    }
  });

  router.get('/social/research/history', requireAdmin, async (_req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const { rows } = await db.query('SELECT * FROM epino_research_history ORDER BY created_at DESC LIMIT 100');
      res.json({ history: rows });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load research history' });
    }
  });

  // --- AI Personalized Outreach Generation (3 channels) ---
  router.post('/social/messages/generate', requireAdmin, async (req, res) => {
    try {
      const { leadId, followUpStage = 0, channels } = req.body || {};
      if (!leadId) return res.status(400).json({ error: 'leadId is required.' });
      const result = await generateThreeChannelDraftsForLead(leadId, {
        followUpStage: Number(followUpStage) || 0,
        channels: Array.isArray(channels) && channels.length ? channels : ['instagram', 'linkedin', 'email'],
      });
      return res.status(result.status || (result.ok ? 201 : 400)).json(result);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Message generation failed' });
    }
  });

  // --- List Messages (Drafts / Approved / Sent / Replies) ---
  router.get('/social/messages', requireAdmin, async (req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const { channel, approvalStatus, leadId } = req.query || {};
      const where = [];
      const params = [];

      if (channel) {
        params.push(String(channel));
        where.push(`channel = $${params.length}`);
      }
      if (approvalStatus) {
        params.push(String(approvalStatus));
        where.push(`approval_status = $${params.length}`);
      }
      if (leadId) {
        params.push(String(leadId));
        where.push(`lead_id = $${params.length}`);
      }

      const { rows } = await db.query(
        `SELECT * FROM epino_social_outreach_messages ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY updated_at DESC LIMIT 200`,
        params
      );
      res.json({ messages: rows });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load messages' });
    }
  });

  // --- Update / Approve / Reject / Mark Manually Sent / Update Reply ---
  router.patch('/social/messages/:id', requireAdmin, async (req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const id = Number(req.params.id);
      const {
        subject,
        message_body,
        approval_status,
        message_status,
        reply_status,
        reply_notes,
        scheduled_follow_up_date,
      } = req.body || {};

      const existing = await db.query('SELECT * FROM epino_social_outreach_messages WHERE id = $1', [id]);
      if (existing.rows.length === 0) return res.status(404).json({ error: 'Message draft not found.' });
      const cur = existing.rows[0];

      const nextApproval = approval_status || cur.approval_status;
      let nextStatus = message_status || cur.message_status;
      if (approval_status === 'approved' && !message_status && cur.message_status === 'Draft') {
        nextStatus = 'Approved';
      } else if (approval_status === 'rejected' && !message_status) {
        nextStatus = 'Rejected';
      }

      const markSent = nextStatus === 'Manually Sent' && cur.message_status !== 'Manually Sent';
      const { rows } = await db.query(
        `
        UPDATE epino_social_outreach_messages SET
          subject = $2,
          message_body = $3,
          approval_status = $4,
          message_status = $5,
          reply_status = $6,
          reply_notes = $7,
          scheduled_follow_up_date = $8,
          approved_at = CASE WHEN $4 = 'approved' AND approved_at IS NULL THEN NOW() ELSE approved_at END,
          approved_by = CASE WHEN $4 = 'approved' AND approved_by IS NULL THEN 'admin' ELSE approved_by END,
          sent_at = CASE WHEN $9 THEN NOW() ELSE sent_at END,
          last_interaction_at = NOW(),
          updated_at = NOW()
        WHERE id = $1
        RETURNING *
        `,
        [
          id,
          subject !== undefined ? subject : cur.subject,
          message_body !== undefined ? String(message_body) : cur.message_body,
          nextApproval,
          nextStatus,
          reply_status || cur.reply_status,
          reply_notes !== undefined ? reply_notes : cur.reply_notes,
          scheduled_follow_up_date !== undefined ? scheduled_follow_up_date : cur.scheduled_follow_up_date,
          markSent,
        ]
      );

      // Sync status back to unified epino_client_leads record
      if (cur.channel === 'instagram') {
        await db.query(
          `UPDATE epino_client_leads SET
            instagram_message_status = $2,
            instagram_last_contact_at = CASE WHEN $3 THEN NOW() ELSE instagram_last_contact_at END,
            social_next_followup_date = COALESCE($4::date, social_next_followup_date),
            response_status = CASE WHEN $5 IN ('Replied','Interested','Not Interested','No Further Contact') THEN $5 ELSE response_status END,
            client_response_summary = COALESCE($6, client_response_summary),
            last_communication_at = NOW(),
            updated_at = NOW()
          WHERE lead_id = $1`,
          [cur.lead_id, nextStatus, markSent, scheduled_follow_up_date || null, reply_status || null, reply_notes || null]
        );
      } else if (cur.channel === 'linkedin') {
        await db.query(
          `UPDATE epino_client_leads SET
            linkedin_message_status = $2,
            linkedin_last_contact_at = CASE WHEN $3 THEN NOW() ELSE linkedin_last_contact_at END,
            social_next_followup_date = COALESCE($4::date, social_next_followup_date),
            response_status = CASE WHEN $5 IN ('Replied','Interested','Not Interested','No Further Contact') THEN $5 ELSE response_status END,
            client_response_summary = COALESCE($6, client_response_summary),
            last_communication_at = NOW(),
            updated_at = NOW()
          WHERE lead_id = $1`,
          [cur.lead_id, nextStatus, markSent, scheduled_follow_up_date || null, reply_status || null, reply_notes || null]
        );
      }

      await logEmailAudit(db, 'social_message_updated', {
        leadId: cur.lead_id,
        details: { id, channel: cur.channel, approval_status: nextApproval, message_status: nextStatus },
      });

      return res.json({ ok: true, message: rows[0] });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update message' });
    }
  });

  // --- Send Eligible Instagram Reply via Official API ---
  router.post('/social/messages/:id/send-api', requireAdmin, async (req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const id = Number(req.params.id);
      const msgRes = await db.query('SELECT * FROM epino_social_outreach_messages WHERE id = $1', [id]);
      if (msgRes.rows.length === 0) return res.status(404).json({ error: 'Message not found.' });
      const messageRow = msgRes.rows[0];
      if (messageRow.channel !== 'instagram') {
        return res.status(400).json({
          error:
            messageRow.channel === 'linkedin'
              ? 'LinkedIn personal messaging API requires Partner Program approval. Please use Open LinkedIn Profile and Mark as Manually Sent.'
              : 'Use the Gmail Automation tab to send email messages via OAuth.',
        });
      }
      const leadRes = await db.query('SELECT * FROM epino_client_leads WHERE lead_id = $1', [messageRow.lead_id]);
      const result = await sendEligibleInstagramApiReply(messageRow, leadRes.rows[0]);
      return res.status(result.status || (result.ok ? 200 : 400)).json(result);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'API send failed' });
    }
  });

  router.delete('/social/messages/:id', requireAdmin, async (req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const id = Number(req.params.id);
      const { rowCount } = await db.query(
        `DELETE FROM epino_social_outreach_messages WHERE id = $1 AND message_status NOT IN ('Manually Sent', 'Sent via API')`,
        [id]
      );
      if (rowCount === 0) return res.status(400).json({ error: 'Message not found or already sent.' });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  // --- Follow-ups Due (Day 1 / Day 4 / Day 8 / Day 15) ---
  router.get('/social/followups', requireAdmin, async (_req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const { rows } = await db.query(`
        SELECT * FROM epino_client_leads
        WHERE opt_out_status = false
          AND response_status NOT IN ('Interested', 'Not Interested', 'No Further Contact', 'Opted Out', 'Bounced')
          AND (
            social_next_followup_date IS NOT NULL
            OR follow_up_date IS NOT NULL
            OR instagram_message_status IN ('Manually Sent', 'Sent via API')
            OR linkedin_message_status IN ('Manually Sent', 'Sent via API')
          )
        ORDER BY COALESCE(social_next_followup_date, follow_up_date) ASC NULLS LAST
        LIMIT 100
      `);
      res.json({ followups: rows });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load follow-ups' });
    }
  });

  return router;
}
