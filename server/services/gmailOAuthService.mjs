import { ensureSchemaAndSeed, getPool } from '../db.mjs';
import { logEmailAudit } from '../emailSchema.mjs';
import {
  decryptSecret,
  encryptSecret,
  getEncryptionKeyInfo,
  signOAuthState,
  verifyOAuthState,
} from './cryptoService.mjs';

export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.modify',
  'openid',
  'email',
];

export function getOAuthConfigStatus() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const redirectUri = (
    process.env.GOOGLE_REDIRECT_URI || 'http://127.0.0.1:3001/api/gmail/oauth/callback'
  ).trim();
  const expectedAccount = (
    process.env.GMAIL_EXPECTED_ACCOUNT || 'epinosolutions@gmail.com'
  )
    .trim()
    .toLowerCase();
  const encryption = getEncryptionKeyInfo();

  const missingVars = [];
  if (!clientId) missingVars.push('GOOGLE_CLIENT_ID');
  if (!clientSecret) missingVars.push('GOOGLE_CLIENT_SECRET');
  if (!redirectUri) missingVars.push('GOOGLE_REDIRECT_URI');

  return {
    configured: missingVars.length === 0,
    missingVars,
    redirectUri,
    expectedAccount,
    encryptionKeyConfigured: encryption.configured,
    scopes: GMAIL_SCOPES,
  };
}

export function buildAuthorizationUrl(returnOrigin = '/admin') {
  const cfg = getOAuthConfigStatus();
  if (!cfg.configured) {
    return {
      ok: false,
      error: `Google OAuth 2.0 is not configured on the server. Missing: ${cfg.missingVars.join(', ')}`,
      missingVars: cfg.missingVars,
    };
  }

  const state = signOAuthState({ returnOrigin });
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID.trim(),
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: GMAIL_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent select_account',
    include_granted_scopes: 'true',
    login_hint: cfg.expectedAccount,
    state,
  });

  return {
    ok: true,
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    state,
  };
}

async function revokeGoogleToken(token) {
  if (!token) return;
  try {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
    });
  } catch {
    // Best-effort revocation
  }
}

export async function fetchGmailProfile(accessToken) {
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const errMsg = data?.error?.message || `Gmail profile API failed (${res.status})`;
    const err = new Error(errMsg);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function handleOAuthCallback({ code, state, error }) {
  await ensureSchemaAndSeed();
  const db = getPool();

  if (error) {
    await logEmailAudit(db, 'gmail_oauth_denied', { details: { error } });
    return { ok: false, status: 400, error: `Google OAuth denied: ${error}` };
  }

  const stateCheck = verifyOAuthState(state);
  if (!stateCheck.valid) {
    return { ok: false, status: 400, error: stateCheck.error };
  }

  const cfg = getOAuthConfigStatus();
  if (!cfg.configured) {
    return { ok: false, status: 503, error: 'Google OAuth client credentials are not configured.' };
  }

  if (!code) {
    return { ok: false, status: 400, error: 'Authorization code is missing.' };
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: String(code),
      client_id: process.env.GOOGLE_CLIENT_ID.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET.trim(),
      redirect_uri: cfg.redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const tokenData = await tokenRes.json().catch(() => null);
  if (!tokenRes.ok || !tokenData?.access_token) {
    const errMsg = tokenData?.error_description || tokenData?.error || 'Token exchange failed.';
    await logEmailAudit(db, 'gmail_oauth_token_error', { details: { errMsg } });
    return { ok: false, status: 400, error: errMsg };
  }

  // Verify the connected Google account matches epinosolutions@gmail.com
  let profile;
  try {
    profile = await fetchGmailProfile(tokenData.access_token);
  } catch (err) {
    await revokeGoogleToken(tokenData.access_token);
    return { ok: false, status: 400, error: err.message };
  }

  const connectedEmail = String(profile.emailAddress || '').trim().toLowerCase();
  if (connectedEmail !== cfg.expectedAccount) {
    await revokeGoogleToken(tokenData.refresh_token || tokenData.access_token);
    await logEmailAudit(db, 'gmail_wrong_account_rejected', {
      details: { connectedEmail, expectedAccount: cfg.expectedAccount },
    });
    return {
      ok: false,
      status: 403,
      error: `Connected account (${connectedEmail}) does not match required EPINO account (${cfg.expectedAccount}). Access was revoked—please reauthorize using ${cfg.expectedAccount}.`,
    };
  }

  const existingRes = await db.query('SELECT refresh_token_enc FROM epino_gmail_connections WHERE id = 1');
  const existingRefreshEnc = existingRes.rows[0]?.refresh_token_enc || null;
  const refreshEnc = tokenData.refresh_token ? encryptSecret(tokenData.refresh_token) : existingRefreshEnc;
  const accessEnc = encryptSecret(tokenData.access_token);
  const expiresInSec = Number(tokenData.expires_in || 3600);
  const expiry = new Date(Date.now() + expiresInSec * 1000);

  await db.query(
    `
    UPDATE epino_gmail_connections SET
      expected_email = $1,
      connected_email = $2,
      account_verified = true,
      status = 'connected',
      scopes = $3,
      access_token_enc = $4,
      refresh_token_enc = $5,
      token_expiry = $6,
      api_status = 'healthy',
      last_error = NULL,
      updated_at = NOW()
    WHERE id = 1
    `,
    [
      cfg.expectedAccount,
      connectedEmail,
      tokenData.scope || GMAIL_SCOPES.join(' '),
      accessEnc,
      refreshEnc,
      expiry,
    ]
  );

  await logEmailAudit(db, 'gmail_connected', {
    details: { connectedEmail, hasRefreshToken: Boolean(refreshEnc) },
  });

  return {
    ok: true,
    status: 200,
    connectedEmail,
    returnOrigin: stateCheck.payload?.returnOrigin || '/admin',
  };
}

export async function getValidAccessToken(dbInput) {
  const db = dbInput || getPool();
  const { rows } = await db.query('SELECT * FROM epino_gmail_connections WHERE id = 1');
  const conn = rows[0];
  if (!conn || conn.status !== 'connected' || !conn.access_token_enc) {
    throw new Error('EPINO Gmail account is not connected. Authorize epinosolutions@gmail.com first.');
  }

  const expiryMs = conn.token_expiry ? new Date(conn.token_expiry).getTime() : 0;
  if (expiryMs - Date.now() > 120_000) {
    return {
      accessToken: decryptSecret(conn.access_token_enc),
      connectedEmail: conn.connected_email,
    };
  }

  // Refresh expired token
  if (!conn.refresh_token_enc) {
    await db.query(
      `UPDATE epino_gmail_connections SET status = 'error', api_status = 'reauth_required', last_error = $1, updated_at = NOW() WHERE id = 1`,
      ['Access token expired and no refresh token is stored. Reauthorize Gmail.']
    );
    throw new Error('Gmail refresh token missing. Please reauthorize Gmail.');
  }

  const cfg = getOAuthConfigStatus();
  if (!cfg.configured) {
    throw new Error('Google OAuth client credentials are missing on the server.');
  }

  const refreshToken = decryptSecret(conn.refresh_token_enc);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET.trim(),
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    const errMsg = data?.error_description || data?.error || 'Failed to refresh Gmail access token.';
    await db.query(
      `UPDATE epino_gmail_connections SET status = 'error', api_status = 'auth_error', last_error = $1, updated_at = NOW() WHERE id = 1`,
      [errMsg]
    );
    await db.query(
      `UPDATE epino_automation_settings SET auto_send_paused = true, pause_reason = $1, updated_at = NOW() WHERE id = 1`,
      [`Gmail token refresh failed: ${errMsg}`]
    );
    await logEmailAudit(db, 'gmail_refresh_failed', { details: { errMsg } });
    throw new Error(errMsg);
  }

  const nextExpiry = new Date(Date.now() + Number(data.expires_in || 3600) * 1000);
  await db.query(
    `
    UPDATE epino_gmail_connections SET
      access_token_enc = $1,
      token_expiry = $2,
      status = 'connected',
      api_status = 'healthy',
      last_error = NULL,
      updated_at = NOW()
    WHERE id = 1
    `,
    [encryptSecret(data.access_token), nextExpiry]
  );

  return {
    accessToken: data.access_token,
    connectedEmail: conn.connected_email,
  };
}

export async function getGmailConnectionStatus() {
  await ensureSchemaAndSeed();
  const db = getPool();
  const cfg = getOAuthConfigStatus();
  const { rows } = await db.query('SELECT * FROM epino_gmail_connections WHERE id = 1');
  const conn = rows[0] || {};

  return {
    oauthConfigured: cfg.configured,
    missingEnvVars: cfg.missingVars,
    redirectUri: cfg.redirectUri,
    expectedAccount: cfg.expectedAccount,
    encryptionKeyConfigured: cfg.encryptionKeyConfigured,
    requestedScopes: cfg.scopes,
    status: conn.status || 'disconnected',
    connectedEmail: conn.connected_email || null,
    accountVerified: Boolean(conn.account_verified),
    apiStatus: cfg.configured ? conn.api_status || 'disconnected' : 'not_configured',
    lastSyncAt: conn.last_sync_at || null,
    lastEmailSentAt: conn.last_email_sent_at || null,
    tokenExpiry: conn.token_expiry || null,
    lastError: conn.last_error || null,
  };
}

export async function testGmailConnection() {
  await ensureSchemaAndSeed();
  const db = getPool();
  const cfg = getOAuthConfigStatus();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      error: `Cannot test Gmail API: missing server environment variables (${cfg.missingVars.join(', ')}).`,
    };
  }

  try {
    const { accessToken, connectedEmail } = await getValidAccessToken(db);
    const profile = await fetchGmailProfile(accessToken);
    const liveEmail = String(profile.emailAddress || '').toLowerCase();
    const verified = liveEmail === cfg.expectedAccount;

    await db.query(
      `
      UPDATE epino_gmail_connections SET
        connected_email = $1,
        account_verified = $2,
        api_status = $3,
        last_error = $4,
        updated_at = NOW()
      WHERE id = 1
      `,
      [
        liveEmail,
        verified,
        verified ? 'healthy' : 'wrong_account',
        verified ? null : `Expected ${cfg.expectedAccount}, got ${liveEmail}`,
      ]
    );

    await logEmailAudit(db, 'gmail_connection_tested', {
      details: { liveEmail, verified, messagesTotal: profile.messagesTotal },
    });

    return {
      ok: verified,
      status: verified ? 200 : 403,
      profile: {
        emailAddress: liveEmail,
        messagesTotal: profile.messagesTotal,
        threadsTotal: profile.threadsTotal,
        verifiedAccount: verified,
      },
    };
  } catch (err) {
    return {
      ok: false,
      status: err.status || 400,
      error: err instanceof Error ? err.message : 'Gmail connection test failed.',
    };
  }
}

export async function disconnectGmail() {
  await ensureSchemaAndSeed();
  const db = getPool();
  const { rows } = await db.query('SELECT access_token_enc, refresh_token_enc FROM epino_gmail_connections WHERE id = 1');
  const conn = rows[0];
  if (conn) {
    try {
      const tok = conn.refresh_token_enc
        ? decryptSecret(conn.refresh_token_enc)
        : conn.access_token_enc
          ? decryptSecret(conn.access_token_enc)
          : null;
      await revokeGoogleToken(tok);
    } catch {
      // Ignore decryption errors during cleanup
    }
  }

  await db.query(
    `
    UPDATE epino_gmail_connections SET
      connected_email = NULL,
      account_verified = false,
      status = 'disconnected',
      scopes = NULL,
      access_token_enc = NULL,
      refresh_token_enc = NULL,
      token_expiry = NULL,
      api_status = 'disconnected',
      last_error = NULL,
      updated_at = NOW()
    WHERE id = 1
    `
  );

  await db.query(
    `UPDATE epino_automation_settings SET auto_send_enabled = false, auto_send_paused = false, updated_at = NOW() WHERE id = 1`
  );

  await logEmailAudit(db, 'gmail_disconnected');
  return { ok: true };
}
