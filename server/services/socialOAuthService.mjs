import crypto from 'node:crypto';
import { ensureSchemaAndSeed, getPool } from '../db.mjs';
import { logEmailAudit } from '../emailSchema.mjs';
import { decryptSecret, encryptSecret, signOAuthState, verifyOAuthState } from './cryptoService.mjs';

const META_GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v21.0';

export function getSocialConfigStatus() {
  const igMissing = [];
  if (!process.env.META_APP_ID) igMissing.push('META_APP_ID');
  if (!process.env.META_APP_SECRET) igMissing.push('META_APP_SECRET');
  if (!process.env.INSTAGRAM_REDIRECT_URI) igMissing.push('INSTAGRAM_REDIRECT_URI');

  const liMissing = [];
  if (!process.env.LINKEDIN_CLIENT_ID) liMissing.push('LINKEDIN_CLIENT_ID');
  if (!process.env.LINKEDIN_CLIENT_SECRET) liMissing.push('LINKEDIN_CLIENT_SECRET');
  if (!process.env.LINKEDIN_REDIRECT_URI) liMissing.push('LINKEDIN_REDIRECT_URI');

  return {
    instagram: {
      configured: igMissing.length === 0,
      missingEnvVars: igMissing,
      webhookConfigured: Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN),
      redirectUri: process.env.INSTAGRAM_REDIRECT_URI || 'http://127.0.0.1:3001/api/social/instagram/oauth/callback',
      expectedAccount: '@epinosolutions',
      profileUrl: 'https://www.instagram.com/epinosolutions/',
      requiredScopes: ['instagram_business_basic', 'instagram_business_manage_messages'],
      platformNote:
        'Official Instagram Messaging API requires an Instagram Professional Account, Meta App Review, and allows automated/API replies ONLY within an active 24-hour user-initiated conversation window. Cold outreach uses Draft + Manual Send.',
    },
    linkedin: {
      configured: liMissing.length === 0,
      missingEnvVars: liMissing,
      redirectUri: process.env.LINKEDIN_REDIRECT_URI || 'http://127.0.0.1:3001/api/social/linkedin/oauth/callback',
      expectedAccount: 'Tamilselvan B',
      profileUrl: 'https://www.linkedin.com/in/tamilselvan-b-b1173733a/',
      requiredScopes: ['openid', 'profile', 'email'],
      platformNote:
        'Official LinkedIn personal messaging APIs are restricted to approved Partner Program enterprises. Standard developer apps only permit OpenID profile login; outreach stays strictly human-controlled (Draft + Copy + Open Profile + Confirm Manual Send).',
    },
  };
}

export async function getSocialConnectionsStatus() {
  await ensureSchemaAndSeed();
  const db = getPool();
  const cfg = getSocialConfigStatus();
  const { rows } = await db.query('SELECT * FROM epino_social_connections');
  const map = new Map(rows.map((r) => [r.provider, r]));

  const formatRow = (provider, pCfg) => {
    const row = map.get(provider);
    const expired = row?.token_expiry ? new Date(row.token_expiry).getTime() <= Date.now() : false;
    return {
      provider,
      ...pCfg,
      status: expired && row?.status === 'connected' ? 'token_expired' : row?.status || 'disconnected',
      connectedAccountId: row?.connected_account_id || null,
      connectedHandle: row?.connected_handle || null,
      connectedDisplayName: row?.connected_display_name || null,
      accountVerified: Boolean(row?.account_verified),
      messagingApiEligible: Boolean(row?.messaging_api_eligible),
      messagingApiNote: row?.messaging_api_note || pCfg.platformNote,
      scopes: row?.scopes || null,
      tokenExpiry: row?.token_expiry || null,
      tokenExpired: expired,
      lastSyncAt: row?.last_sync_at || null,
      lastError: row?.last_error || null,
    };
  };

  return {
    instagram: formatRow('instagram', cfg.instagram),
    linkedin: formatRow('linkedin', cfg.linkedin),
  };
}

export function buildInstagramAuthUrl(returnOrigin = '/admin') {
  const cfg = getSocialConfigStatus().instagram;
  if (!cfg.configured) {
    return {
      ok: false,
      error: `Instagram Business Login is not configured. Missing env var(s): ${cfg.missingEnvVars.join(', ')}`,
      missingEnvVars: cfg.missingEnvVars,
    };
  }
  const state = signOAuthState({ provider: 'instagram', returnOrigin });
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: cfg.requiredScopes.join(','),
    state,
  });
  return { ok: true, url: `https://www.instagram.com/oauth/authorize?${params.toString()}` };
}

export function buildLinkedInAuthUrl(returnOrigin = '/admin') {
  const cfg = getSocialConfigStatus().linkedin;
  if (!cfg.configured) {
    return {
      ok: false,
      error: `LinkedIn OAuth 2.0 is not configured. Missing env var(s): ${cfg.missingEnvVars.join(', ')}`,
      missingEnvVars: cfg.missingEnvVars,
    };
  }
  const state = signOAuthState({ provider: 'linkedin', returnOrigin });
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: process.env.LINKEDIN_CLIENT_ID,
    redirect_uri: cfg.redirectUri,
    state,
    scope: cfg.requiredScopes.join(' '),
  });
  return { ok: true, url: `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}` };
}

export async function handleInstagramOAuthCallback({ code, state, error }) {
  await ensureSchemaAndSeed();
  const db = getPool();

  if (error) {
    await db.query(
      `UPDATE epino_social_connections SET status = 'error', last_error = $1, updated_at = NOW() WHERE provider = 'instagram'`,
      [String(error)]
    );
    return { ok: false, error: `Instagram authorization declined: ${error}` };
  }

  const verified = verifyOAuthState(state);
  if (!verified.valid || verified.payload?.provider !== 'instagram') {
    return { ok: false, error: verified.error || 'Invalid Instagram OAuth state.' };
  }

  try {
    const form = new URLSearchParams({
      client_id: process.env.META_APP_ID,
      client_secret: process.env.META_APP_SECRET,
      grant_type: 'authorization_code',
      redirect_uri: getSocialConfigStatus().instagram.redirectUri,
      code: String(code),
    });

    const tokenRes = await fetch('https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_message || tokenData.error?.message || 'Failed to exchange Instagram code for token.');
    }

    // Fetch basic Instagram profile via official Graph API
    const meRes = await fetch(
      `https://graph.instagram.com/${META_GRAPH_VERSION}/me?fields=id,username,account_type&access_token=${encodeURIComponent(tokenData.access_token)}`
    );
    const meData = await meRes.json();
    if (!meRes.ok || !meData.id) {
      throw new Error(meData.error?.message || 'Failed to verify Instagram profile.');
    }

    const handle = meData.username ? `@${meData.username}` : null;
    const isExpected = String(meData.username || '').toLowerCase() === 'epinosolutions';
    const expiresAt = tokenData.expires_in
      ? new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString()
      : new Date(Date.now() + 60 * 60 * 1000).toISOString();

    await db.query(
      `
      UPDATE epino_social_connections SET
        connected_account_id = $1,
        connected_handle = $2,
        connected_display_name = $3,
        status = 'connected',
        account_verified = $4,
        messaging_api_eligible = $5,
        scopes = $6,
        access_token_enc = $7,
        token_expiry = $8,
        last_sync_at = NOW(),
        last_error = NULL,
        updated_at = NOW()
      WHERE provider = 'instagram'
      `,
      [
        String(meData.id),
        handle,
        meData.account_type || 'PROFESSIONAL',
        isExpected,
        Boolean(meData.account_type && ['BUSINESS', 'MEDIA_CREATOR'].includes(String(meData.account_type).toUpperCase())),
        getSocialConfigStatus().instagram.requiredScopes.join(','),
        encryptSecret(tokenData.access_token),
        expiresAt,
      ]
    );

    await logEmailAudit(db, 'instagram_oauth_connected', {
      details: { handle, accountType: meData.account_type, matchedExpected: isExpected },
    });

    return { ok: true, handle: handle || meData.id };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Instagram OAuth failed.';
    await db.query(
      `UPDATE epino_social_connections SET status = 'error', last_error = $1, updated_at = NOW() WHERE provider = 'instagram'`,
      [msg]
    );
    return { ok: false, error: msg };
  }
}

export async function handleLinkedInOAuthCallback({ code, state, error }) {
  await ensureSchemaAndSeed();
  const db = getPool();

  if (error) {
    await db.query(
      `UPDATE epino_social_connections SET status = 'error', last_error = $1, updated_at = NOW() WHERE provider = 'linkedin'`,
      [String(error)]
    );
    return { ok: false, error: `LinkedIn authorization declined: ${error}` };
  }

  const verified = verifyOAuthState(state);
  if (!verified.valid || verified.payload?.provider !== 'linkedin') {
    return { ok: false, error: verified.error || 'Invalid LinkedIn OAuth state.' };
  }

  try {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code: String(code),
      client_id: process.env.LINKEDIN_CLIENT_ID,
      client_secret: process.env.LINKEDIN_CLIENT_SECRET,
      redirect_uri: getSocialConfigStatus().linkedin.redirectUri,
    });
    const tokenRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Failed to exchange LinkedIn code.');
    }

    const meRes = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const meData = await meRes.json();
    if (!meRes.ok || !meData.sub) {
      throw new Error(meData.message || 'Failed to fetch LinkedIn OpenID user profile.');
    }

    const expiresAt = tokenData.expires_in
      ? new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString()
      : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

    await db.query(
      `
      UPDATE epino_social_connections SET
        connected_account_id = $1,
        connected_handle = $2,
        connected_display_name = $3,
        status = 'connected',
        account_verified = true,
        messaging_api_eligible = false,
        scopes = $4,
        access_token_enc = $5,
        token_expiry = $6,
        last_sync_at = NOW(),
        last_error = NULL,
        updated_at = NOW()
      WHERE provider = 'linkedin'
      `,
      [
        String(meData.sub),
        meData.email || meData.name || 'Connected Member',
        meData.name || 'Tamilselvan B',
        getSocialConfigStatus().linkedin.requiredScopes.join(' '),
        encryptSecret(tokenData.access_token),
        expiresAt,
      ]
    );

    await logEmailAudit(db, 'linkedin_oauth_connected', {
      details: { name: meData.name },
    });

    return { ok: true, name: meData.name || meData.email };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'LinkedIn OAuth failed.';
    await db.query(
      `UPDATE epino_social_connections SET status = 'error', last_error = $1, updated_at = NOW() WHERE provider = 'linkedin'`,
      [msg]
    );
    return { ok: false, error: msg };
  }
}

export async function disconnectSocialAccount(provider) {
  await ensureSchemaAndSeed();
  const db = getPool();
  if (!['instagram', 'linkedin'].includes(provider)) {
    return { ok: false, status: 400, error: 'Unsupported provider.' };
  }
  await db.query(
    `
    UPDATE epino_social_connections SET
      connected_account_id = NULL,
      connected_handle = NULL,
      connected_display_name = NULL,
      status = 'disconnected',
      account_verified = false,
      messaging_api_eligible = false,
      access_token_enc = NULL,
      refresh_token_enc = NULL,
      token_expiry = NULL,
      last_error = NULL,
      updated_at = NOW()
    WHERE provider = $1
    `,
    [provider]
  );
  await logEmailAudit(db, `${provider}_disconnected`, { details: { provider } });
  return { ok: true, provider, status: 'disconnected' };
}

/**
 * Verify Meta X-Hub-Signature-256 header on incoming Instagram webhooks.
 */
export function verifyMetaWebhookSignature(rawBody, signatureHeader) {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret || !signatureHeader) return false;
  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signatureHeader));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Process incoming verified Instagram webhook payload to open/refresh the
 * official 24-hour user-initiated messaging window and track client replies.
 */
export async function processInstagramWebhookEvent(payload) {
  await ensureSchemaAndSeed();
  const db = getPool();
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  let processedCount = 0;

  for (const entry of entries) {
    const messaging = Array.isArray(entry.messaging) ? entry.messaging : [];
    for (const ev of messaging) {
      const senderId = ev.sender?.id ? String(ev.sender.id) : null;
      const recipientId = ev.recipient?.id ? String(ev.recipient.id) : null;
      const text = ev.message?.text || null;
      const isEcho = Boolean(ev.message?.is_echo);

      if (!senderId || isEcho) continue;

      const leadRes = await db.query(
        'SELECT lead_id FROM epino_client_leads WHERE instagram_igsid = $1 LIMIT 1',
        [senderId]
      );
      const leadId = leadRes.rows[0]?.lead_id || null;

      await db.query(
        `INSERT INTO epino_social_webhook_events (provider, event_type, sender_id, recipient_id, lead_id, message_text, payload, processed)
         VALUES ('instagram', 'message_received', $1, $2, $3, $4, $5::jsonb, $6)`,
        [senderId, recipientId, leadId, text, JSON.stringify(ev), Boolean(leadId)]
      );

      if (leadId) {
        // Open/refresh official 24-hour messaging window
        await db.query(
          `
          UPDATE epino_client_leads SET
            instagram_window_expires_at = NOW() + INTERVAL '24 hours',
            instagram_last_contact_at = NOW(),
            instagram_message_status = 'Reply Received',
            response_status = CASE WHEN response_status = 'None' THEN 'Replied' ELSE response_status END,
            client_response_summary = COALESCE($2, client_response_summary),
            last_communication_at = NOW(),
            updated_at = NOW()
          WHERE lead_id = $1
          `,
          [leadId, text ? text.slice(0, 300) : null]
        );
      }

      processedCount += 1;
    }
  }

  return { ok: true, processedCount };
}

/**
 * Send an Instagram DM reply ONLY if:
 *  1. Official Instagram Business account is connected & token is unexpired.
 *  2. Message is explicitly approved by a human admin.
 *  3. Lead has an active 24-hour user-initiated conversation window (instagram_igsid + unexpired window).
 */
export async function sendEligibleInstagramApiReply(messageRow, leadRow) {
  await ensureSchemaAndSeed();
  const db = getPool();

  if (messageRow.approval_status !== 'approved') {
    return { ok: false, status: 400, error: 'Explicit human approval is required before sending via API.' };
  }

  const connRes = await db.query("SELECT * FROM epino_social_connections WHERE provider = 'instagram'");
  const conn = connRes.rows[0];
  if (!conn || conn.status !== 'connected' || !conn.access_token_enc) {
    return {
      ok: false,
      status: 400,
      error: 'Instagram Business account is not connected via official OAuth. Use Copy + Open Instagram Profile to send manually.',
    };
  }
  if (conn.token_expiry && new Date(conn.token_expiry).getTime() <= Date.now()) {
    await db.query("UPDATE epino_social_connections SET status = 'token_expired', updated_at = NOW() WHERE provider = 'instagram'");
    return { ok: false, status: 401, error: 'Instagram access token has expired. Please reconnect your account.' };
  }

  const igsid = leadRow?.instagram_igsid;
  const windowExp = leadRow?.instagram_window_expires_at ? new Date(leadRow.instagram_window_expires_at).getTime() : 0;
  if (!igsid || windowExp <= Date.now()) {
    return {
      ok: false,
      status: 403,
      error:
        'Official Meta policy blocks API cold DMs outside an active 24-hour user-initiated conversation window. Use Open Instagram Profile to send this approved draft manually.',
    };
  }

  try {
    const accessToken = decryptSecret(conn.access_token_enc);
    const resp = await fetch(
      `https://graph.instagram.com/${META_GRAPH_VERSION}/${encodeURIComponent(conn.connected_account_id)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          recipient: { id: igsid },
          message: { text: messageRow.message_body },
        }),
      }
    );

    const data = await resp.json();
    if (!resp.ok || data.error) {
      const rateLimited = resp.status === 429 || data.error?.code === 4 || data.error?.code === 17;
      throw new Error(
        rateLimited
          ? `Instagram API rate limit reached: ${data.error?.message || 'Try again later.'}`
          : data.error?.message || `Instagram API HTTP ${resp.status}`
      );
    }

    const externalId = data.message_id || data.id || null;
    await db.query(
      `
      UPDATE epino_social_outreach_messages SET
        message_status = 'Sent via API',
        send_method = 'official_api',
        external_message_id = $2,
        sent_at = NOW(),
        last_interaction_at = NOW(),
        last_error = NULL,
        updated_at = NOW()
      WHERE id = $1
      `,
      [messageRow.id, externalId]
    );
    await db.query(
      `
      UPDATE epino_client_leads SET
        instagram_message_status = 'Sent via API',
        instagram_last_contact_at = NOW(),
        last_communication_at = NOW(),
        updated_at = NOW()
      WHERE lead_id = $1
      `,
      [messageRow.lead_id]
    );

    await logEmailAudit(db, 'instagram_api_sent', {
      leadId: messageRow.lead_id,
      details: { messageId: messageRow.id, externalId },
    });

    return { ok: true, externalMessageId: externalId, sendMethod: 'official_api' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Instagram API send failed.';
    await db.query(
      `UPDATE epino_social_outreach_messages SET message_status = 'Failed', last_error = $2, updated_at = NOW() WHERE id = $1`,
      [messageRow.id, msg]
    );
    await logEmailAudit(db, 'instagram_api_error', {
      leadId: messageRow.lead_id,
      details: { messageId: messageRow.id, error: msg },
    });
    return { ok: false, status: 502, error: msg };
  }
}
