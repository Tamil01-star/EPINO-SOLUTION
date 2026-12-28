import express from 'express';
import { ensureSchemaAndSeed, getPool } from '../db.mjs';
import { logEmailAudit } from '../emailSchema.mjs';
import { EMAIL_TEMPLATES } from '../services/emailTemplateEngine.mjs';
import {
  generateAndQueueEmailForLead,
  generateBulkEligibleEmails,
  getAutomationSettings,
  getEmailAnalyticsDashboard,
  markLeadOptOut,
  stopAllSending,
  updateAutomationSettings,
} from '../services/emailQueueManager.mjs';
import { importLeadsFromExcel, resolveWorkbookPath, syncStateToExcelWorkbook } from '../services/excelSyncService.mjs';
import { queueDueFollowUps } from '../services/followUpScheduler.mjs';
import {
  buildAuthorizationUrl,
  disconnectGmail,
  getGmailConnectionStatus,
  handleOAuthCallback,
  testGmailConnection,
} from '../services/gmailOAuthService.mjs';
import { syncGmailInbox } from '../services/gmailReplyMonitor.mjs';
import { sendManualTestEmail, sendQueuedEmailById } from '../services/gmailSendService.mjs';
import { evaluateLeadEligibility } from '../services/leadQualificationService.mjs';

export function createGmailAutomationRouter(requireAdmin) {
  const router = express.Router();

  // Google OAuth 2.0 Callback (CSRF protected via HMAC-SHA256 state)
  router.get('/gmail/oauth/callback', async (req, res) => {
    const result = await handleOAuthCallback({
      code: req.query?.code,
      state: req.query?.state,
      error: req.query?.error,
    });
    const appBase = (process.env.APP_PUBLIC_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
    if (result.ok) {
      return res.redirect(`${appBase}/admin?tab=gmail&gmail_connected=1&email=${encodeURIComponent(result.connectedEmail)}`);
    }
    return res.redirect(`${appBase}/admin?tab=gmail&gmail_error=${encodeURIComponent(result.error || 'OAuth failed')}`);
  });

  // Protected Gmail endpoints
  router.get('/gmail/status', requireAdmin, async (_req, res) => {
    try {
      const status = await getGmailConnectionStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to get Gmail status' });
    }
  });

  router.get('/gmail/oauth/start', requireAdmin, async (_req, res) => {
    try {
      const auth = buildAuthorizationUrl('/admin');
      if (!auth.ok) {
        return res.status(400).json(auth);
      }
      return res.json({ url: auth.url });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to initiate OAuth' });
    }
  });

  router.post('/gmail/test', requireAdmin, async (_req, res) => {
    const result = await testGmailConnection();
    res.status(result.status || (result.ok ? 200 : 400)).json(result);
  });

  router.post('/gmail/disconnect', requireAdmin, async (_req, res) => {
    try {
      const result = await disconnectGmail();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Disconnect failed' });
    }
  });

  router.post('/gmail/test-send', requireAdmin, async (req, res) => {
    const result = await sendManualTestEmail(req.body || {});
    res.status(result.status || (result.ok ? 200 : 400)).json(result);
  });

  router.post('/gmail/sync-inbox', requireAdmin, async (_req, res) => {
    const result = await syncGmailInbox();
    res.status(result.ok ? 200 : 400).json(result);
  });

  // Research Leads & Qualification
  router.get('/email-automation/leads', requireAdmin, async (req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const { rows } = await db.query(
        'SELECT * FROM epino_client_leads ORDER BY lead_score DESC, lead_id ASC'
      );

      const cityFilter = String(req.query?.city || '').trim().toLowerCase();
      const industryFilter = String(req.query?.industry || '').trim().toLowerCase();
      const filtered = rows.filter((r) => {
        if (cityFilter && String(r.city || '').toLowerCase() !== cityFilter) return false;
        if (industryFilter && String(r.industry || '').toLowerCase() !== industryFilter) return false;
        return true;
      });

      const enriched = await Promise.all(
        filtered.map(async (lead) => {
          const elig = await evaluateLeadEligibility(db, lead);
          return { ...lead, eligibility: elig };
        })
      );

      res.json({
        leads: enriched,
        workbookPath: resolveWorkbookPath(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load leads' });
    }
  });

  // Excel Import / Sync / Download
  router.post('/email-automation/excel/import', requireAdmin, async (req, res) => {
    try {
      const b64 = req.body?.fileBase64;
      const input = b64 ? Buffer.from(String(b64), 'base64') : req.body?.filePath || null;
      const result = await importLeadsFromExcel(input);
      res.status(result.status || 200).json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Excel import failed' });
    }
  });

  router.post('/email-automation/excel/sync', requireAdmin, async (req, res) => {
    try {
      const result = await syncStateToExcelWorkbook(req.body?.filePath || null, { writeToDisk: true });
      res.json({
        ok: result.ok,
        filePath: result.filePath,
        leadsSynced: result.leadsSynced,
        historyRows: result.historyRows,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Excel sync failed' });
    }
  });

  router.get('/email-automation/excel/download', requireAdmin, async (_req, res) => {
    try {
      const result = await syncStateToExcelWorkbook(null, { writeToDisk: false });
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="epino_client_intelligence_synced.xlsx"'
      );
      res.send(Buffer.from(result.buffer));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Excel export failed' });
    }
  });

  // Templates & Email Generation
  router.get('/email-automation/templates', requireAdmin, (_req, res) => {
    res.json({ templates: EMAIL_TEMPLATES });
  });

  router.post('/email-automation/generate', requireAdmin, async (req, res) => {
    try {
      const { leadId, templateId, bulk, city, minScore, limit } = req.body || {};
      if (bulk) {
        const result = await generateBulkEligibleEmails({ city, minScore, limit, templateId });
        return res.json(result);
      }
      if (!leadId) {
        return res.status(400).json({ error: 'leadId is required.' });
      }
      const result = await generateAndQueueEmailForLead(leadId, { templateId });
      return res.status(result.status || (result.ok ? 201 : 400)).json(result);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Email generation failed' });
    }
  });

  // Queue Management
  router.get('/email-automation/queue', requireAdmin, async (_req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const { rows } = await db.query(
        'SELECT * FROM epino_email_queue ORDER BY created_at DESC LIMIT 200'
      );
      res.json({ queue: rows });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load queue' });
    }
  });

  router.patch('/email-automation/queue/:id', requireAdmin, async (req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const id = Number(req.params.id);
      const { subject, body_text, approval_status, sending_status, scheduled_for } = req.body || {};

      const existing = await db.query('SELECT * FROM epino_email_queue WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        return res.status(404).json({ error: 'Queued email not found.' });
      }
      const cur = existing.rows[0];
      if (cur.sending_status === 'Sent') {
        return res.status(400).json({ error: 'Sent emails cannot be modified.' });
      }

      const nextBodyText = body_text !== undefined ? String(body_text) : cur.body_text;
      const nextHtml =
        body_text !== undefined
          ? `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;color:#17233D;max-width:640px;">${nextBodyText
              .replaceAll('&', '&amp;')
              .replaceAll('<', '&lt;')
              .replaceAll('>', '&gt;')
              .replace(/\n/g, '<br />')}</div>`
          : cur.body_html;

      const { rows } = await db.query(
        `
        UPDATE epino_email_queue SET
          subject = $2,
          body_text = $3,
          body_html = $4,
          approval_status = $5,
          sending_status = $6,
          scheduled_for = $7,
          updated_at = NOW()
        WHERE id = $1
        RETURNING *
        `,
        [
          id,
          subject !== undefined ? String(subject) : cur.subject,
          nextBodyText,
          nextHtml,
          approval_status || cur.approval_status,
          sending_status || cur.sending_status,
          scheduled_for !== undefined ? scheduled_for : cur.scheduled_for,
        ]
      );

      await logEmailAudit(db, 'queue_item_updated', { leadId: cur.lead_id, details: { id } });
      return res.json({ queueItem: rows[0] });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update queue item' });
    }
  });

  router.post('/email-automation/queue/:id/send', requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const result = await sendQueuedEmailById(id, { actor: 'admin_approved', bypassAutoCheck: true });
    res.status(result.status || (result.ok ? 200 : 400)).json(result);
  });

  router.post('/email-automation/queue/:id/schedule', requireAdmin, async (req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const id = Number(req.params.id);
      const { rows } = await db.query(
        `
        UPDATE epino_email_queue
        SET approval_status = 'approved', sending_status = 'Scheduled',
            scheduled_for = COALESCE($2::timestamptz, NOW()), updated_at = NOW()
        WHERE id = $1 AND sending_status IN ('Draft', 'Awaiting Approval', 'Failed')
        RETURNING *
        `,
        [id, req.body?.scheduledFor || null]
      );
      if (rows.length === 0) {
        return res.status(404).json({ error: 'Eligible queue item not found.' });
      }
      return res.json({ ok: true, queueItem: rows[0] });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to schedule item' });
    }
  });

  router.delete('/email-automation/queue/:id', requireAdmin, async (req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const id = Number(req.params.id);
      const { rows } = await db.query(
        `DELETE FROM epino_email_queue WHERE id = $1 AND sending_status <> 'Sent' RETURNING lead_id`,
        [id]
      );
      if (rows.length === 0) {
        return res.status(400).json({ error: 'Item not found or already sent.' });
      }
      await db.query(
        `UPDATE epino_client_leads SET email_status = 'Not Generated', updated_at = NOW() WHERE lead_id = $1 AND email_status IN ('Draft','Awaiting Approval','Scheduled')`,
        [rows[0].lead_id]
      );
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  // Follow-Ups, History, Opt-Out, Settings, Analytics
  router.post('/email-automation/followups/run', requireAdmin, async (_req, res) => {
    const result = await queueDueFollowUps();
    res.json(result);
  });

  router.get('/email-automation/history', requireAdmin, async (_req, res) => {
    try {
      await ensureSchemaAndSeed();
      const db = getPool();
      const [history, suppression, auditLogs] = await Promise.all([
        db.query('SELECT * FROM epino_email_history ORDER BY created_at DESC LIMIT 200'),
        db.query('SELECT * FROM epino_suppression_list ORDER BY created_at DESC LIMIT 200'),
        db.query('SELECT * FROM epino_email_audit_logs ORDER BY created_at DESC LIMIT 100'),
      ]);
      res.json({
        history: history.rows,
        suppressionList: suppression.rows,
        auditLogs: auditLogs.rows,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch history' });
    }
  });

  router.post('/email-automation/opt-out', requireAdmin, async (req, res) => {
    const { target, reason } = req.body || {};
    if (!target) {
      return res.status(400).json({ error: 'Lead ID or email address is required.' });
    }
    const result = await markLeadOptOut(target, reason || 'opted_out');
    return res.json(result);
  });

  router.get('/email-automation/settings', requireAdmin, async (_req, res) => {
    try {
      await ensureSchemaAndSeed();
      const settings = await getAutomationSettings();
      res.json({ settings });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch settings' });
    }
  });

  router.put('/email-automation/settings', requireAdmin, async (req, res) => {
    try {
      const settings = await updateAutomationSettings(req.body || {});
      res.json({ settings });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update settings' });
    }
  });

  router.post('/email-automation/stop-all', requireAdmin, async (_req, res) => {
    try {
      const settings = await stopAllSending();
      res.json({ ok: true, settings });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Stop failed' });
    }
  });

  router.get('/email-automation/analytics', requireAdmin, async (_req, res) => {
    try {
      const analytics = await getEmailAnalyticsDashboard();
      res.json(analytics);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Analytics failed' });
    }
  });

  return router;
}
