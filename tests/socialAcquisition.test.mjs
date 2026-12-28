import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { ensureSchemaAndSeed, getPool } from '../server/db.mjs';
import {
  extractDomain,
  findDuplicateLead,
  normalizeUrl,
  saveOrUpdateResearchedLead,
  validateInstagramProfileUrl,
  validateLinkedInUrl,
} from '../server/services/clientResearchService.mjs';
import {
  buildInstagramAuthUrl,
  buildLinkedInAuthUrl,
  getSocialConfigStatus,
  getSocialConnectionsStatus,
  sendEligibleInstagramApiReply,
  verifyMetaWebhookSignature,
} from '../server/services/socialOAuthService.mjs';
import { generateThreeChannelDraftsForLead } from '../server/services/socialMessageEngine.mjs';

const TEST_COMPANY = 'EPINO UnitTest Studio Verify';
const TEST_DOMAIN = 'epino-unit-test-verify.example';
const TEST_EMAIL = 'hello@epino-unit-test-verify.example';

test('Social 1: URL validation, SSRF guards, and profile validators', () => {
  // SSRF guards
  assert.equal(normalizeUrl('http://localhost:3001/admin'), null);
  assert.equal(normalizeUrl('http://127.0.0.1/secret'), null);
  assert.equal(normalizeUrl('http://192.168.1.1/router'), null);
  assert.equal(extractDomain('https://www.epino-solution.me/about'), 'epino-solution.me');

  // Instagram validation
  assert.deepEqual(validateInstagramProfileUrl('@epinosolutions'), {
    valid: true,
    username: 'epinosolutions',
    url: 'https://www.instagram.com/epinosolutions/',
  });
  assert.equal(validateInstagramProfileUrl('https://www.instagram.com/p/ABC123/').valid, false);
  assert.equal(validateInstagramProfileUrl('https://example.com/notig').valid, false);

  // LinkedIn validation
  assert.equal(validateLinkedInUrl('https://www.linkedin.com/in/tamilselvan-b-b1173733a/', 'person').valid, true);
  assert.equal(validateLinkedInUrl('https://www.linkedin.com/company/epino-solutions/', 'company').valid, true);
  assert.equal(validateLinkedInUrl('https://www.linkedin.com/in/some-person/', 'company').valid, false);
  assert.equal(validateLinkedInUrl('https://evil.example/in/fake/', 'person').valid, false);
});

test('Social 2: Official OAuth config, honest restrictions, and webhook HMAC verification', async () => {
  const cfg = getSocialConfigStatus();
  assert.equal(cfg.instagram.expectedAccount, '@epinosolutions');
  assert.equal(cfg.linkedin.profileUrl, 'https://www.linkedin.com/in/tamilselvan-b-b1173733a/');
  assert.ok(cfg.instagram.requiredScopes.includes('instagram_business_manage_messages'));
  assert.ok(cfg.linkedin.requiredScopes.includes('openid'));

  if (!cfg.instagram.configured) {
    assert.equal(buildInstagramAuthUrl().ok, false);
  }
  if (!cfg.linkedin.configured) {
    assert.equal(buildLinkedInAuthUrl().ok, false);
  }

  // Webhook HMAC signature check
  const prevSecret = process.env.META_APP_SECRET;
  process.env.META_APP_SECRET = 'test_webhook_secret_123';
  const payload = JSON.stringify({ object: 'instagram', entry: [] });
  const validSig = `sha256=${crypto.createHmac('sha256', 'test_webhook_secret_123').update(payload).digest('hex')}`;
  assert.equal(verifyMetaWebhookSignature(payload, validSig), true);
  assert.equal(verifyMetaWebhookSignature(payload, 'sha256=deadbeef'), false);
  if (prevSecret === undefined) delete process.env.META_APP_SECRET;
  else process.env.META_APP_SECRET = prevSecret;

  // Connections table seeded cleanly
  const conns = await getSocialConnectionsStatus();
  assert.equal(conns.instagram.provider, 'instagram');
  assert.equal(conns.linkedin.provider, 'linkedin');
  assert.equal(conns.linkedin.messagingApiEligible, false);
});

test('Social 3: Schema migration preserves existing leads, duplicate merge & 3-channel drafts work', async () => {
  await ensureSchemaAndSeed();
  const db = getPool();

  let createdLeadId = null;
  try {
    const beforeCount = (await db.query('SELECT COUNT(*)::int AS c FROM epino_client_leads')).rows[0].c;
    assert.ok(beforeCount >= 200, `Expected existing leads preserved, found ${beforeCount}`);

    // Create test lead
    const r1 = await saveOrUpdateResearchedLead({
      company_name: TEST_COMPANY,
      business_category: 'Restaurant / Hotel',
      city: 'Chennai',
      country: 'India',
      official_website: `https://${TEST_DOMAIN}`,
      verified_email: TEST_EMAIL,
      instagram_username: 'epino_unit_test_ig',
      instagram_profile_url: 'https://www.instagram.com/epino_unit_test_ig/',
      linkedin_company_url: 'https://www.linkedin.com/company/epino-unit-test-verify/',
      website_tech_stack: ['WordPress', 'jQuery'],
      website_problems: ['Missing mobile viewport meta tag'],
      recommended_service: 'Website Redesign, Frontend Development',
      research_sources: [`https://${TEST_DOMAIN}`],
    });
    assert.equal(r1.ok, true);
    assert.equal(r1.action, 'created');
    createdLeadId = r1.lead.lead_id;

    // Duplicate detection by domain should merge instead of duplicating
    const dup = await findDuplicateLead(db, { official_website: `https://www.${TEST_DOMAIN}/contact` });
    assert.ok(dup.match);
    assert.equal(dup.matchedBy, 'website_domain');

    const r2 = await saveOrUpdateResearchedLead({
      company_name: `${TEST_COMPANY} Updated`,
      official_website: `https://${TEST_DOMAIN}`,
      verified_email: '', // Should NOT wipe existing email
      linkedin_contact_url: 'https://www.linkedin.com/in/test-founder-unit/',
    });
    assert.equal(r2.ok, true);
    assert.equal(r2.action, 'updated');
    assert.equal(r2.lead.verified_email, TEST_EMAIL);
    assert.equal(r2.lead.linkedin_contact_url, 'https://www.linkedin.com/in/test-founder-unit/');

    // Generate 3-channel drafts (Instagram, LinkedIn, Email)
    const draftsRes = await generateThreeChannelDraftsForLead(createdLeadId);
    assert.equal(draftsRes.ok, true);
    assert.equal(draftsRes.drafts.length, 3);
    assert.ok(draftsRes.drafts.every((d) => d.approval_status === 'draft'));
    assert.ok(draftsRes.drafts.every((d) => d.message_status === 'Draft'));

    // Guard blocks API send without approval
    const igDraft = draftsRes.drafts.find((d) => d.channel === 'instagram');
    const blocked = await sendEligibleInstagramApiReply(igDraft, r2.lead);
    assert.equal(blocked.ok, false);
  } finally {
    // Clean up all synthetic test records so DB contains zero fake records
    if (createdLeadId) {
      await db.query('DELETE FROM epino_social_outreach_messages WHERE lead_id = $1', [createdLeadId]);
      await db.query('DELETE FROM epino_research_history WHERE lead_id = $1', [createdLeadId]);
      await db.query('DELETE FROM epino_email_audit_logs WHERE lead_id = $1', [createdLeadId]);
      await db.query('DELETE FROM epino_client_leads WHERE lead_id = $1', [createdLeadId]);
    }
    await db.end();
  }
});
