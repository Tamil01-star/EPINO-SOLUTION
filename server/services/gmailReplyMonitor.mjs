import { ensureSchemaAndSeed, getPool } from '../db.mjs';
import { logEmailAudit } from '../emailSchema.mjs';
import { getValidAccessToken } from './gmailOAuthService.mjs';

export const RESPONSE_CATEGORIES = [
  'Interested',
  'Requesting More Information',
  'Requesting Pricing',
  'Meeting Request',
  'Negotiation',
  'Not Interested',
  'No Further Contact',
  'Out of Office',
  'Unclear Response',
  'Spam or Irrelevant',
];

function decodeBase64Url(data) {
  if (!data) return '';
  return Buffer.from(String(data).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function extractBodyText(payload) {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const txt = extractBodyText(part);
      if (txt) return txt;
    }
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).replace(/<[^>]+>/g, ' ');
  }
  return '';
}

function extractEmailAddress(headerVal) {
  const m = String(headerVal || '').match(/<([^>]+)>/);
  const raw = m ? m[1] : String(headerVal || '');
  return raw.trim().toLowerCase();
}

export function classifyIncomingEmail({ fromEmail, subject, body }) {
  const hay = `${subject || ''}\n${body || ''}`.toLowerCase();
  const sender = String(fromEmail || '').toLowerCase();

  // Bounce / Delivery Failure detection
  if (
    sender.includes('mailer-daemon') ||
    sender.includes('postmaster') ||
    hay.includes('delivery status notification') ||
    hay.includes('delivery incomplete') ||
    hay.includes('address not found') ||
    hay.includes('550 5.1.1') ||
    hay.includes('550 5.4.1') ||
    hay.includes('undeliverable')
  ) {
    const bouncedMatch = hay.match(
      /(?:final-recipient:[^;]+;\s*|to:\s*|was not delivered to\s+|wasn't delivered to\s+|delivering your message to\s+|your message to\s+)([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i
    );
    return {
      isBounce: true,
      category: 'Bounce',
      bouncedEmail: bouncedMatch ? bouncedMatch[1].toLowerCase() : null,
      clientInterest: 'Bounced',
      stopFollowUps: true,
      addToSuppression: true,
      suppressionReason: 'bounced',
      suggestedReply: null,
    };
  }

  // Out of Office detection (NEVER treat as genuine interest!)
  if (
    /\b(out of office|auto-reply|autoreply|automatic reply|away from my desk|on annual leave|on vacation|returning on)\b/i.test(
      hay
    )
  ) {
    return {
      isBounce: false,
      category: 'Out of Office',
      clientInterest: 'Unknown',
      stopFollowUps: false,
      addToSuppression: false,
      suggestedReply: null,
    };
  }

  // Opt-out / No further contact
  if (
    /\b(unsubscribe|stop emailing|remove me|do not contact|no further contact|take me off|opt out)\b/i.test(
      hay
    )
  ) {
    return {
      isBounce: false,
      category: 'No Further Contact',
      clientInterest: 'Opted Out',
      stopFollowUps: true,
      addToSuppression: true,
      suppressionReason: 'opted_out',
      suggestedReply:
        'Thank you for letting us know. We have removed your email address from our outreach list and will not send any further follow-ups.',
    };
  }

  // Not interested
  if (
    /\b(not interested|no thank you|no thanks|don't need|do not need|already have a vendor|have an internal team|pass for now)\b/i.test(
      hay
    )
  ) {
    return {
      isBounce: false,
      category: 'Not Interested',
      clientInterest: 'Not Interested',
      stopFollowUps: true,
      addToSuppression: false,
      suggestedReply:
        'Thank you for your reply and clarity. We appreciate your time and wish your team all the best.',
    };
  }

  // Meeting request
  if (/\b(call|zoom|google meet|meet|schedule|calendar|tuesday|wednesday|thursday|friday|monday|time works|chat this week)\b/i.test(hay)) {
    return {
      isBounce: false,
      category: 'Meeting Request',
      clientInterest: 'Interested',
      stopFollowUps: true,
      addToSuppression: false,
      suggestedReply:
        'Thank you for getting back to us. We would be glad to do a 20-minute discovery call on Google Meet or Zoom. Could you share two time slots (SGT) that suit you?',
    };
  }

  // Requesting pricing
  if (/\b(price|pricing|cost|quote|quotation|rate|budget|estimate|fee|how much)\b/i.test(hay)) {
    return {
      isBounce: false,
      category: 'Requesting Pricing',
      clientInterest: 'Interested',
      stopFollowUps: true,
      addToSuppression: false,
      suggestedReply:
        'Thank you for your reply. Before quoting a fair estimate, could you share a few details on your main goals, required pages/features, and target timeline? Happy to jump on a brief 20-minute discovery call as well.',
    };
  }

  // Negotiation
  if (/\b(discount|lower|milestone|payment terms|scope|phase 1|reduce)\b/i.test(hay)) {
    return {
      isBounce: false,
      category: 'Negotiation',
      clientInterest: 'Interested',
      stopFollowUps: true,
      addToSuppression: false,
      suggestedReply:
        'Thank you for sharing your feedback. We can structure the project in clear phases so core priorities launch first while fitting your budget. Would you like us to send a phased scope option?',
    };
  }

  // Requesting more info
  if (/\b(portfolio|case study|more info|more details|send details|examples|what do you offer|how does)\b/i.test(hay)) {
    return {
      isBounce: false,
      category: 'Requesting More Information',
      clientInterest: 'Interested',
      stopFollowUps: true,
      addToSuppression: false,
      suggestedReply:
        'Thank you for your interest. You can explore our live work at https://epino-solution.me/projects. Let us know what specific goals your team is looking to solve and we will tailor a brief technical outline.',
    };
  }

  // General positive interest
  if (/\b(interested|sounds good|yes|sure|let's talk|reach out|discuss|open to)\b/i.test(hay)) {
    return {
      isBounce: false,
      category: 'Interested',
      clientInterest: 'Interested',
      stopFollowUps: true,
      addToSuppression: false,
      suggestedReply:
        'Thank you for connecting with EPINO Solutions. To suggest the most practical approach, could you share the key outcome you want to achieve and your expected timeline?',
    };
  }

  if (/\b(lottery|crypto|viagra|casino|seo spam|guest post)\b/i.test(hay)) {
    return {
      isBounce: false,
      category: 'Spam or Irrelevant',
      clientInterest: 'Unknown',
      stopFollowUps: false,
      addToSuppression: false,
      suggestedReply: null,
    };
  }

  return {
    isBounce: false,
    category: 'Unclear Response',
    clientInterest: 'Unknown',
    stopFollowUps: true,
    addToSuppression: false,
    suggestedReply:
      'Thank you for your reply. Could you clarify what your team would like to explore next so we can assist accurately?',
  };
}

export async function processInboundMessageRecord(db, msg, connectedEmail) {
  const existing = await db.query('SELECT id FROM epino_email_history WHERE gmail_message_id = $1 LIMIT 1', [msg.id]);
  if (existing.rows.length > 0) {
    return { processed: false, reason: 'already_recorded' };
  }

  const fromEmail = extractEmailAddress(msg.from);
  if (fromEmail === String(connectedEmail || '').toLowerCase()) {
    return { processed: false, reason: 'self_sent' };
  }

  const classified = classifyIncomingEmail({
    fromEmail,
    subject: msg.subject,
    body: msg.body || msg.snippet,
  });

  // Match to lead by bounced email, sender email, or gmail_thread_id
  let lead = null;
  if (classified.isBounce && classified.bouncedEmail) {
    const res = await db.query('SELECT * FROM epino_client_leads WHERE LOWER(verified_email) = LOWER($1) LIMIT 1', [
      classified.bouncedEmail,
    ]);
    lead = res.rows[0] || null;
  }
  if (!lead && fromEmail) {
    const res = await db.query('SELECT * FROM epino_client_leads WHERE LOWER(verified_email) = LOWER($1) LIMIT 1', [fromEmail]);
    lead = res.rows[0] || null;
  }
  if (!lead && msg.threadId) {
    const res = await db.query('SELECT * FROM epino_client_leads WHERE gmail_thread_id = $1 LIMIT 1', [msg.threadId]);
    lead = res.rows[0] || null;
  }

  if (!lead && !classified.isBounce) {
    await db.query(
      `
      INSERT INTO epino_email_history (
        lead_id, company_name, recipient_email, direction, communication_type,
        subject, body_snippet, status, gmail_message_id, gmail_thread_id,
        response_category, suggested_reply
      ) VALUES (NULL, 'Unmatched Sender', $1, 'inbound', 'Unmatched Inbound', $2, $3, 'Unmatched', $4, $5, $6, $7)
      `,
      [
        fromEmail,
        msg.subject || '(No Subject)',
        (msg.body || msg.snippet || '').slice(0, 320),
        msg.id,
        msg.threadId,
        classified.category,
        classified.suggestedReply,
      ]
    );
    return { processed: true, matched: false, category: classified.category };
  }

  if (lead) {
    const targetEmail = classified.bouncedEmail || lead.verified_email || fromEmail;

    if (classified.stopFollowUps) {
      await db.query(
        `
        UPDATE epino_email_queue
        SET sending_status = $2, last_error = $3, updated_at = NOW()
        WHERE lead_id = $1
          AND (
            sending_status IN ('Draft', 'Awaiting Approval', 'Scheduled')
            OR ($4::boolean = true AND sending_status = 'Sent')
          )
        `,
        [
          lead.lead_id,
          classified.isBounce ? 'Bounced' : classified.category === 'No Further Contact' ? 'Opted Out' : 'Replied',
          `Stopped automatically due to ${classified.category}`,
          classified.isBounce,
        ]
      );
    }

    if (classified.addToSuppression && targetEmail) {
      await db.query(
        `
        INSERT INTO epino_suppression_list (email, reason, lead_id, notes)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (email) DO NOTHING
        `,
        [targetEmail.toLowerCase(), classified.suppressionReason, lead.lead_id, `Auto-added from ${classified.category}`]
      );
    }

    await db.query(
      `
      UPDATE epino_client_leads SET
        email_status = $2,
        outreach_status = $3,
        response_status = $4,
        client_interest = $5,
        opt_out_status = CASE WHEN $6 THEN true ELSE opt_out_status END,
        follow_up_date = CASE WHEN $7 THEN NULL ELSE follow_up_date END,
        last_communication_at = NOW(),
        next_action = $8,
        updated_at = NOW()
      WHERE lead_id = $1
      `,
      [
        lead.lead_id,
        classified.isBounce ? 'Bounced' : 'Replied',
        classified.isBounce ? 'Bounced' : classified.category,
        classified.category,
        classified.clientInterest,
        classified.category === 'No Further Contact',
        classified.stopFollowUps,
        classified.isBounce
          ? 'Verify alternate contact or close lead'
          : classified.category === 'Out of Office'
            ? 'Out of Office detected — await return'
            : classified.suggestedReply
              ? 'Review suggested reply (Approval required)'
              : 'No further follow-up',
      ]
    );

    await db.query(
      `
      INSERT INTO epino_email_history (
        lead_id, company_name, recipient_email, direction, communication_type,
        subject, body_snippet, status, gmail_message_id, gmail_thread_id,
        response_category, suggested_reply
      ) VALUES ($1, $2, $3, 'inbound', $4, $5, $6, $7, $8, $9, $10, $11)
      `,
      [
        lead.lead_id,
        lead.company_name,
        targetEmail,
        classified.isBounce ? 'Bounce Notification' : 'Client Reply',
        msg.subject || '(No Subject)',
        (msg.body || msg.snippet || '').slice(0, 320),
        classified.isBounce ? 'Bounced' : 'Replied',
        msg.id,
        msg.threadId,
        classified.category,
        classified.suggestedReply,
      ]
    );

    await logEmailAudit(db, classified.isBounce ? 'bounce_detected' : 'reply_detected', {
      leadId: lead.lead_id,
      details: { category: classified.category, fromEmail, gmailMessageId: msg.id },
    });

    return { processed: true, matched: true, leadId: lead.lead_id, category: classified.category };
  }

  return { processed: false, reason: 'unmatched_bounce' };
}

export async function syncGmailInbox() {
  await ensureSchemaAndSeed();
  const db = getPool();

  try {
    const { accessToken, connectedEmail } = await getValidAccessToken(db);
    const listRes = await fetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=100&q=newer_than:14d',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const listData = await listRes.json().catch(() => null);
    if (!listRes.ok) {
      throw new Error(listData?.error?.message || `Gmail list failed (${listRes.status})`);
    }

    const messageRefs = Array.isArray(listData?.messages) ? listData.messages : [];
    let matchedCount = 0;
    let unmatchedCount = 0;
    let bounceCount = 0;

    for (const ref of messageRefs) {
      const exists = await db.query('SELECT id FROM epino_email_history WHERE gmail_message_id = $1 LIMIT 1', [ref.id]);
      if (exists.rows.length > 0) continue;

      let msgRes;
      try {
        msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
      } catch {
        continue;
      }
      if (!msgRes.ok) continue;
      const msgData = await msgRes.json();
      const hdrs = msgData?.payload?.headers || [];
      const getHdr = (name) => hdrs.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';
      const parsed = {
        id: msgData.id,
        threadId: msgData.threadId,
        from: getHdr('From'),
        subject: getHdr('Subject'),
        snippet: msgData.snippet || '',
        body: extractBodyText(msgData.payload),
      };

      const outcome = await processInboundMessageRecord(db, parsed, connectedEmail);
      if (outcome.processed) {
        if (outcome.category === 'Bounce') bounceCount += 1;
        else if (outcome.matched) matchedCount += 1;
        else unmatchedCount += 1;
      }
    }

    // Check bounce rate safety guardrail
    const statsRes = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE direction='outbound' AND status='Sent')::int AS sent_cnt,
        COUNT(*) FILTER (WHERE direction='inbound' AND status='Bounced')::int AS bounce_cnt
      FROM epino_email_history
      WHERE created_at >= NOW() - INTERVAL '7 days'
    `);
    const sentCnt = statsRes.rows[0]?.sent_cnt || 0;
    const bounceCnt = statsRes.rows[0]?.bounce_cnt || 0;
    const settingsRes = await db.query('SELECT bounce_pause_threshold_pct FROM epino_automation_settings WHERE id = 1');
    const threshold = settingsRes.rows[0]?.bounce_pause_threshold_pct || 10;

    if (sentCnt >= 5 && (bounceCnt / sentCnt) * 100 >= threshold) {
      await db.query(
        `UPDATE epino_automation_settings SET auto_send_paused = true, pause_reason = $1, updated_at = NOW() WHERE id = 1`,
        [`Auto-paused: 7-day bounce rate (${Math.round((bounceCnt / sentCnt) * 100)}%) exceeded ${threshold}% threshold.`]
      );
    }

    await db.query(
      `UPDATE epino_gmail_connections SET last_sync_at = NOW(), api_status = 'healthy', last_error = NULL, updated_at = NOW() WHERE id = 1`
    );

    return {
      ok: true,
      scanned: messageRefs.length,
      matchedReplies: matchedCount,
      unmatchedMessages: unmatchedCount,
      bouncesDetected: bounceCount,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Inbox sync failed.',
    };
  }
}
