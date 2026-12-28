import crypto from 'node:crypto';
import { ensureSchemaAndSeed, getPool } from '../db.mjs';
import { logEmailAudit } from '../emailSchema.mjs';
import { getValidAccessToken } from './gmailOAuthService.mjs';
import { evaluateLeadEligibility, isValidBusinessEmail, verifyEmailDomainHasMx } from './leadQualificationService.mjs';

function encodeSubjectRfc2047(subject) {
  if (/^[\x20-\x7E]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
}

export function buildMimeMessage({
  fromEmail,
  fromName = 'EPINO Solutions',
  toEmail,
  subject,
  bodyText,
  bodyHtml,
  inReplyTo = null,
  references = null,
}) {
  const boundary = `epino_${crypto.randomBytes(12).toString('hex')}`;
  const fromDomain = String(fromEmail || '').split('@')[1]?.toLowerCase() || 'gmail.com';
  const isGmailSender = fromDomain === 'gmail.com' || fromDomain === 'googlemail.com';
  const rfcMessageId = `<${crypto.randomUUID()}@${isGmailSender ? 'mail.gmail.com' : fromDomain}>`;
  const headers = [
    `From: ${fromName} <${fromEmail}>`,
    `To: ${toEmail}`,
    `Reply-To: ${fromEmail}`,
    `Subject: ${encodeSubjectRfc2047(subject)}`,
    // Omit custom Message-ID for Gmail senders so Google's MTA assigns an authentic @mail.gmail.com ID
    ...(isGmailSender ? [] : [`Message-ID: ${rfcMessageId}`]),
    `Date: ${new Date().toUTCString()}`,
    `MIME-Version: 1.0`,
    `List-Unsubscribe: <mailto:${fromEmail}?subject=Unsubscribe>`,
  ];

  if (inReplyTo) headers.push(`In-Reply-To: ${inReplyTo}`);
  if (references) headers.push(`References: ${references}`);
  headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);

  const htmlContent =
    bodyHtml ||
    `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.6;">${String(bodyText)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replace(/\n/g, '<br />')}</div>`;

  const rawMime = [
    ...headers,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(String(bodyText), 'utf8').toString('base64'),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(htmlContent, 'utf8').toString('base64'),
    `--${boundary}--`,
  ].join('\r\n');

  const raw = Buffer.from(rawMime, 'utf8').toString('base64url');
  return { raw, rfcMessageId };
}

export async function checkSendingRateLimits(db) {
  const { rows: settingsRows } = await db.query('SELECT * FROM epino_automation_settings WHERE id = 1');
  const settings = settingsRows[0] || { daily_limit: 15, hourly_limit: 5 };

  const dailyRes = await db.query(
    `SELECT COUNT(*)::int AS cnt FROM epino_email_history WHERE direction = 'outbound' AND status = 'Sent' AND created_at >= NOW() - INTERVAL '24 hours'`
  );
  const hourlyRes = await db.query(
    `SELECT COUNT(*)::int AS cnt FROM epino_email_history WHERE direction = 'outbound' AND status = 'Sent' AND created_at >= NOW() - INTERVAL '1 hour'`
  );

  const sentToday = dailyRes.rows[0]?.cnt || 0;
  const sentLastHour = hourlyRes.rows[0]?.cnt || 0;

  if (sentToday >= settings.daily_limit) {
    return { allowed: false, reason: `Daily sending limit reached (${sentToday}/${settings.daily_limit}).`, sentToday, sentLastHour };
  }
  if (sentLastHour >= settings.hourly_limit) {
    return { allowed: false, reason: `Hourly sending limit reached (${sentLastHour}/${settings.hourly_limit}).`, sentToday, sentLastHour };
  }
  return { allowed: true, sentToday, sentLastHour, settings };
}

export async function callGmailSendApi(accessToken, { raw, threadId = null }) {
  const payload = threadId ? { raw, threadId } : { raw };
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Gmail send failed (${res.status})`);
    err.status = res.status;
    err.apiReason = data?.error?.errors?.[0]?.reason || null;
    throw err;
  }
  return data; // { id, threadId, labelIds }
}

export async function sendQueuedEmailById(queueId, { actor = 'admin', bypassAutoCheck = false } = {}) {
  await ensureSchemaAndSeed();
  const db = getPool();

  // Idempotent atomic claim: prevents concurrent workers or double-clicks from sending twice
  const claimRes = await db.query(
    `
    UPDATE epino_email_queue
    SET sending_status = 'Sending', attempts = attempts + 1, updated_at = NOW()
    WHERE id = $1
      AND sending_status IN ('Awaiting Approval', 'Scheduled', 'Draft', 'Failed')
      AND sending_status <> 'Sent'
    RETURNING *
    `,
    [queueId]
  );

  if (claimRes.rows.length === 0) {
    const existing = await db.query('SELECT id, sending_status, gmail_message_id FROM epino_email_queue WHERE id = $1', [queueId]);
    if (existing.rows.length === 0) {
      return { ok: false, status: 404, error: 'Queued email not found.' };
    }
    return {
      ok: false,
      status: 409,
      error: `Duplicate-send blocked: email #${queueId} already has status "${existing.rows[0].sending_status}".`,
    };
  }

  const item = claimRes.rows[0];
  let sentViaGmail = false;

  try {
    // Check automation settings if triggered automatically
    const settingsRes = await db.query('SELECT * FROM epino_automation_settings WHERE id = 1');
    const settings = settingsRes.rows[0];

    if (!bypassAutoCheck && settings?.auto_send_paused) {
      throw Object.assign(new Error(`Sending paused: ${settings.pause_reason || 'Safety pause active'}`), { retryStatus: 'Scheduled' });
    }

    // Re-check rate limits
    const rateCheck = await checkSendingRateLimits(db);
    if (!rateCheck.allowed) {
      throw Object.assign(new Error(rateCheck.reason), { retryStatus: 'Scheduled' });
    }

    // Re-verify lead eligibility, suppression, and duplicate protection
    const leadRes = await db.query('SELECT * FROM epino_client_leads WHERE lead_id = $1', [item.lead_id]);
    const lead = leadRes.rows[0];
    if (!lead) {
      throw new Error(`Lead ${item.lead_id} not found in research database.`);
    }

    const eligibility = await evaluateLeadEligibility(db, lead, {
      allowFollowUp: item.is_follow_up,
      excludeQueueId: queueId,
    });
    if (!eligibility.eligible) {
      const isOptOut = eligibility.reasons.some((r) => r.toLowerCase().includes('opt') || r.toLowerCase().includes('suppression'));
      await db.query(
        `UPDATE epino_email_queue SET sending_status = $2, last_error = $3, updated_at = NOW() WHERE id = $1`,
        [queueId, isOptOut ? 'Opted Out' : 'Failed', eligibility.reasons.join(' ')]
      );
      return { ok: false, status: 400, error: eligibility.reasons.join(' ') };
    }

    const mxCheck = await verifyEmailDomainHasMx(item.recipient_email);
    if (!mxCheck.ok) {
      await db.query(
        `UPDATE epino_email_queue SET sending_status = 'Bounced', last_error = $2, updated_at = NOW() WHERE id = $1`,
        [queueId, `Pre-send MX check failed: ${mxCheck.reason}`]
      );
      await db.query(
        `UPDATE epino_client_leads SET email_status = 'Bounced', outreach_status = 'Bounced', response_status = 'Bounce', next_action = 'No active mail server (MX missing)', updated_at = NOW() WHERE lead_id = $1`,
        [item.lead_id]
      );
      return { ok: false, status: 400, error: `Pre-send MX check failed: ${mxCheck.reason}` };
    }

    // Verify Gmail OAuth token & account
    const { accessToken, connectedEmail } = await getValidAccessToken(db);

    const { raw, rfcMessageId } = buildMimeMessage({
      fromEmail: connectedEmail,
      toEmail: item.recipient_email,
      subject: item.subject,
      bodyText: item.body_text,
      bodyHtml: item.body_html,
      inReplyTo: item.is_follow_up ? lead.gmail_thread_id : null,
    });

    const gmailResult = await callGmailSendApi(accessToken, {
      raw,
      threadId: item.is_follow_up ? lead.gmail_thread_id || null : null,
    });
    sentViaGmail = true;

    const followUpDays =
      item.follow_up_stage === 0
        ? settings?.followup_1_days || 4
        : item.follow_up_stage === 1
          ? settings?.followup_2_days || 6
          : item.follow_up_stage === 2
            ? settings?.followup_3_days || 8
            : null;

    const nextFollowUpDate =
      followUpDays && item.follow_up_stage < 3
        ? new Date(Date.now() + followUpDays * 86400_000).toISOString().slice(0, 10)
        : null;

    await db.query(
      `
      UPDATE epino_email_queue SET
        approval_status = 'approved',
        sending_status = 'Sent',
        gmail_message_id = $2,
        gmail_thread_id = $3,
        rfc_message_id = $4,
        last_error = NULL,
        sent_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
      `,
      [queueId, gmailResult.id, gmailResult.threadId, rfcMessageId]
    );

    const commType = item.is_follow_up
      ? item.follow_up_stage >= 3
        ? 'Final Follow-Up'
        : `Follow-Up ${item.follow_up_stage}`
      : 'Initial Outreach';

    await db.query(
      `
      UPDATE epino_client_leads SET
        outreach_status = 'Sent (Awaiting Reply)',
        email_status = 'Sent (Accepted by Gmail API)',
        last_email_date = NOW(),
        last_email_subject = $2,
        gmail_message_id = $3,
        gmail_thread_id = COALESCE(gmail_thread_id, $4),
        follow_up_date = $5::date,
        follow_up_count = CASE WHEN $6::boolean THEN follow_up_count + 1 ELSE follow_up_count END,
        last_communication_at = NOW(),
        next_action = CASE WHEN $5::date IS NOT NULL THEN 'Await Reply / Follow-Up Scheduled' ELSE 'Final Follow-Up Completed' END,
        updated_at = NOW()
      WHERE lead_id = $1
      `,
      [item.lead_id, item.subject, gmailResult.id, gmailResult.threadId, nextFollowUpDate, item.is_follow_up]
    );

    await db.query(
      `
      INSERT INTO epino_email_history (
        lead_id, company_name, recipient_email, direction, communication_type,
        subject, body_snippet, status, gmail_message_id, gmail_thread_id, next_follow_up_date
      ) VALUES ($1, $2, $3, 'outbound', $4, $5, $6, 'Sent', $7, $8, $9)
      `,
      [
        item.lead_id,
        item.company_name,
        item.recipient_email,
        commType,
        item.subject,
        item.body_text.slice(0, 280),
        gmailResult.id,
        gmailResult.threadId,
        nextFollowUpDate,
      ]
    );

    await db.query(
      `UPDATE epino_gmail_connections SET last_email_sent_at = NOW(), api_status = 'healthy', last_error = NULL, updated_at = NOW() WHERE id = 1`
    );

    await logEmailAudit(db, 'email_sent', {
      actor,
      leadId: item.lead_id,
      details: { queueId, gmailMessageId: gmailResult.id, gmailThreadId: gmailResult.threadId, commType },
    });

    return {
      ok: true,
      status: 200,
      gmailMessageId: gmailResult.id,
      gmailThreadId: gmailResult.threadId,
      nextFollowUpDate,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Send failed';
    if (!sentViaGmail) {
      const nextStatus = err.retryStatus || 'Failed';
      await db.query(
        `UPDATE epino_email_queue SET sending_status = $2, last_error = $3, updated_at = NOW() WHERE id = $1`,
        [queueId, nextStatus, errMsg]
      );
    } else {
      await db.query(
        `UPDATE epino_email_queue SET sending_status = 'Sent', last_error = $2, updated_at = NOW() WHERE id = $1`,
        [queueId, `Post-send DB sync warning: ${errMsg}`]
      );
    }

    // Pause automation if authentication or quota error occurs
    if (err.status === 401 || err.status === 403) {
      await db.query(
        `UPDATE epino_automation_settings SET auto_send_paused = true, pause_reason = $1, updated_at = NOW() WHERE id = 1`,
        [`Gmail auth/permission error (${err.status}): ${errMsg}`]
      );
      await db.query(
        `UPDATE epino_gmail_connections SET api_status = 'auth_error', last_error = $1, updated_at = NOW() WHERE id = 1`,
        [errMsg]
      );
    }

    await logEmailAudit(db, 'email_send_failed', {
      actor,
      leadId: item.lead_id,
      details: { queueId, error: errMsg, httpStatus: err.status || null },
    });

    return { ok: false, status: err.status || 400, error: errMsg };
  }
}

export async function sendManualTestEmail({ to, subject, bodyText }) {
  const recipient = String(to || '').trim();
  if (!isValidBusinessEmail(recipient)) {
    return { ok: false, status: 400, error: 'Please provide a valid test recipient email address.' };
  }

  await ensureSchemaAndSeed();
  const db = getPool();

  const rateCheck = await checkSendingRateLimits(db);
  if (!rateCheck.allowed) {
    return { ok: false, status: 429, error: rateCheck.reason };
  }

  try {
    const { accessToken, connectedEmail } = await getValidAccessToken(db);
    const cleanSubject = String(subject || '').trim() || '[EPINO Test] Gmail Integration Verification';
    const cleanBody =
      String(bodyText || '').trim() ||
      'This is a manual test email sent from the EPINO Client Intelligence System via official Gmail API OAuth 2.0.';

    const { raw } = buildMimeMessage({
      fromEmail: connectedEmail,
      toEmail: recipient,
      subject: cleanSubject,
      bodyText: cleanBody,
    });

    const gmailResult = await callGmailSendApi(accessToken, { raw });

    await db.query(
      `
      INSERT INTO epino_email_history (
        lead_id, company_name, recipient_email, direction, communication_type,
        subject, body_snippet, status, gmail_message_id, gmail_thread_id
      ) VALUES ('TEST', 'Manual Test', $1, 'outbound', 'Manual Test', $2, $3, 'Sent', $4, $5)
      `,
      [recipient, cleanSubject, cleanBody.slice(0, 240), gmailResult.id, gmailResult.threadId]
    );

    await db.query(
      `UPDATE epino_gmail_connections SET last_email_sent_at = NOW(), api_status = 'healthy', updated_at = NOW() WHERE id = 1`
    );

    await logEmailAudit(db, 'manual_test_email_sent', {
      details: { recipient, gmailMessageId: gmailResult.id, gmailThreadId: gmailResult.threadId },
    });

    return {
      ok: true,
      status: 200,
      gmailMessageId: gmailResult.id,
      gmailThreadId: gmailResult.threadId,
      connectedEmail,
    };
  } catch (err) {
    return {
      ok: false,
      status: err.status || 400,
      error: err instanceof Error ? err.message : 'Manual test email failed.',
    };
  }
}
