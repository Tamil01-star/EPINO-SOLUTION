import dns from 'node:dns/promises';

const BLOCKED_EMAIL_PATTERNS = [
  /@sentry\./i,
  /@sentry-next\./i,
  /@wixpress\.com$/i,
  /^email@email\.com$/i,
  /^you@email\.com$/i,
  /^test@/i,
  /^example@/i,
  /@example\.(com|org|net)$/i,
  /\.(png|jpg|jpeg|gif|svg|webp)$/i,
];

export function isValidBusinessEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
    return false;
  }
  return !BLOCKED_EMAIL_PATTERNS.some((re) => re.test(clean));
}

export async function verifyEmailDomainHasMx(email) {
  const domain = String(email || '').trim().toLowerCase().split('@')[1];
  if (!domain) return { ok: false, reason: 'Missing domain.' };
  try {
    const mx = await dns.resolveMx(domain);
    if (Array.isArray(mx) && mx.length > 0) {
      return { ok: true, records: mx.map((r) => r.exchange) };
    }
    return { ok: false, reason: `Domain ${domain} has no MX mail records.` };
  } catch (err) {
    return { ok: false, reason: `DNS MX lookup failed for ${domain}: ${err.code || err.message}` };
  }
}

export async function evaluateLeadEligibility(db, lead, { allowFollowUp = false, excludeQueueId = null } = {}) {
  const reasons = [];
  const checks = {
    companyExists: false,
    relevantToEpino: false,
    emailAvailable: false,
    emailVerified: false,
    notOptedOut: false,
    notSuppressed: false,
    notDuplicateContact: false,
    genuineReason: false,
  };

  if (!lead || !String(lead.company_name || '').trim()) {
    reasons.push('Missing company name.');
  } else {
    checks.companyExists = true;
  }

  const email = String(lead?.verified_email || '').trim().toLowerCase();
  if (!email || email === 'not available' || !isValidBusinessEmail(email)) {
    reasons.push('Business email is missing, placeholder, or invalid.');
  } else {
    checks.emailAvailable = true;
  }

  const verif = String(lead?.verification_status || '').trim().toLowerCase();
  if (verif === 'verified' || verif === 'partially verified') {
    checks.emailVerified = true;
  } else {
    reasons.push(`Email verification status is "${lead?.verification_status || 'Unverified'}" (requires Verified or Partially Verified).`);
  }

  if (lead?.opt_out_status) {
    reasons.push('Lead is marked as Opted Out.');
  } else {
    checks.notOptedOut = true;
  }

  if (checks.emailAvailable) {
    const supRes = await db.query('SELECT reason FROM epino_suppression_list WHERE LOWER(email) = LOWER($1)', [email]);
    if (supRes.rows.length > 0) {
      reasons.push(`Email is on suppression list (${supRes.rows[0].reason}).`);
    } else {
      checks.notSuppressed = true;
    }
  }

  const respStatus = String(lead?.response_status || '').trim().toLowerCase();
  if (['replied', 'interested', 'not interested', 'no further contact', 'bounced', 'opted out'].includes(respStatus)) {
    reasons.push(`Lead already has terminal/active response status: ${lead.response_status}.`);
  }

  if (!allowFollowUp && checks.emailAvailable) {
    const dupQueue = await db.query(
      `
      SELECT id, sending_status FROM epino_email_queue
      WHERE LOWER(recipient_email) = LOWER($1)
        AND ($2::bigint IS NULL OR id <> $2)
        AND sending_status IN ('Draft', 'Awaiting Approval', 'Scheduled', 'Sending', 'Sent', 'Replied', 'Bounced', 'Opted Out')
      LIMIT 1
      `,
      [email, excludeQueueId]
    );
    const dupHist = await db.query(
      `
      SELECT id FROM epino_email_history
      WHERE LOWER(recipient_email) = LOWER($1) AND direction = 'outbound' AND status = 'Sent'
      LIMIT 1
      `,
      [email]
    );

    if (dupQueue.rows.length > 0 || dupHist.rows.length > 0) {
      reasons.push('Prospect already has a queued or sent initial email (duplicate prevented).');
    } else {
      checks.notDuplicateContact = true;
    }
  } else if (allowFollowUp) {
    checks.notDuplicateContact = true;
  }

  const opp = String(lead?.technical_opportunity || '').trim();
  const svc = String(lead?.recommended_service || '').trim();
  if (opp.length >= 10 && svc.length >= 3) {
    checks.genuineReason = true;
    checks.relevantToEpino = true;
  } else {
    reasons.push('Lacks a documented observable technical opportunity or recommended EPINO service.');
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    checks,
  };
}
