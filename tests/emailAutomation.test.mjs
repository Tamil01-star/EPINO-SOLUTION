import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';

import {
  decryptSecret,
  encryptSecret,
  signOAuthState,
  verifyOAuthState,
} from '../server/services/cryptoService.mjs';
import {
  buildAuthorizationUrl,
  getOAuthConfigStatus,
} from '../server/services/gmailOAuthService.mjs';
import {
  EMAIL_TEMPLATES,
  generatePersonalizedEmail,
  recommendTemplateForLead,
} from '../server/services/emailTemplateEngine.mjs';
import {
  evaluateLeadEligibility,
  isValidBusinessEmail,
} from '../server/services/leadQualificationService.mjs';
import { buildMimeMessage } from '../server/services/gmailSendService.mjs';
import {
  classifyIncomingEmail,
  processInboundMessageRecord,
} from '../server/services/gmailReplyMonitor.mjs';
import { ensureSchemaAndSeed, getPool } from '../server/db.mjs';
import {
  generateAndQueueEmailForLead,
  getAutomationSettings,
  markLeadOptOut,
  stopAllSending,
  updateAutomationSettings,
} from '../server/services/emailQueueManager.mjs';
import {
  importLeadsFromExcel,
  syncStateToExcelWorkbook,
} from '../server/services/excelSyncService.mjs';
import { queueDueFollowUps } from '../server/services/followUpScheduler.mjs';

const TEST_LEAD_ID = 'EPINO-TEST-9001';
const TEST_EMAIL = 'test.prospect@epino-test-domain.example';

test('Test 1: OAuth Config, Encrypted Token Storage & State Verification', () => {
  const cfg = getOAuthConfigStatus();
  assert.equal(cfg.expectedAccount, 'epinosolutions@gmail.com');
  assert.ok(cfg.scopes.includes('https://www.googleapis.com/auth/gmail.send'));
  assert.ok(cfg.scopes.includes('https://www.googleapis.com/auth/gmail.readonly'));

  // Encrypt & decrypt token roundtrip
  const secretToken = 'ya29.sample_oauth_refresh_token_12345';
  const encrypted = encryptSecret(secretToken);
  assert.notEqual(encrypted, secretToken);
  assert.equal(decryptSecret(encrypted), secretToken);

  // HMAC state verification
  const state = signOAuthState({ returnOrigin: '/admin' });
  const verified = verifyOAuthState(state);
  assert.equal(verified.valid, true);
  assert.equal(verified.payload.returnOrigin, '/admin');

  const tampered = verifyOAuthState(`${state}x`);
  assert.equal(tampered.valid, false);

  // Without GOOGLE_CLIENT_ID/SECRET, buildAuthorizationUrl fails honestly
  if (!cfg.configured) {
    const res = buildAuthorizationUrl();
    assert.equal(res.ok, false);
    assert.ok(res.missingVars.includes('GOOGLE_CLIENT_ID'));
  }
});

test('Test 2: Intelligent Email Generation Across Templates & Personalization Quality', () => {
  assert.equal(EMAIL_TEMPLATES.length, 7);

  const sampleLead = {
    lead_id: 'EPINO-005',
    company_name: 'ADBA Engineering Pte Ltd',
    industry: 'Manufacturing & Engineering',
    city: 'Tampines',
    country: 'Singapore',
    official_website: 'https://www.abdaeng.com',
    decision_maker_name: 'Robert Low',
    technical_opportunity: 'Not mobile-friendly (VP:No); 0 forms even on contact.html',
    recommended_service: 'Frontend Development + Full-Stack Web Development',
    is_startup: false,
  };

  assert.equal(recommendTemplateForLead(sampleLead), 'website_redesign');

  const generated = generatePersonalizedEmail(sampleLead);
  assert.equal(generated.qualityWarnings.length, 0);
  assert.ok(generated.subject.includes('ADBA Engineering Pte Ltd'));
  assert.ok(generated.bodyText.includes('Hi Robert Low,'));
  assert.ok(generated.bodyText.includes('https://epino-solution.me/'));
  assert.ok(generated.bodyText.includes('epinosolutions@gmail.com'));
  assert.ok(generated.bodyText.includes('Unsubscribe'));

  // Placeholders & Sentry/Wixpress emails rejected
  assert.equal(isValidBusinessEmail('abc@sentry.wixpress.com'), false);
  assert.equal(isValidBusinessEmail('you@email.com'), false);
  assert.equal(isValidBusinessEmail('robertlow@abdaeng.com'), true);
});

test('Test 3: Manual Sending MIME Construction & Test Email Safety', () => {
  const mime = buildMimeMessage({
    fromEmail: 'epinosolutions@gmail.com',
    toEmail: 'owner@epino-solution.me',
    subject: 'EPINO Solutions Verification — Tampines Outreach',
    bodyText: 'Hello,\n\nTesting MIME generation.',
  });
  assert.ok(mime.raw.length > 50);
  assert.ok(mime.rfcMessageId.endsWith('@mail.gmail.com>'));
  const decoded = Buffer.from(mime.raw, 'base64url').toString('utf8');
  assert.ok(!decoded.includes('@epino-solution.me>'));
  assert.ok(decoded.includes('From: EPINO Solutions <epinosolutions@gmail.com>'));
  assert.ok(decoded.includes('To: owner@epino-solution.me'));
  assert.ok(decoded.includes('List-Unsubscribe: <mailto:epinosolutions@gmail.com?subject=Unsubscribe>'));
});

test('Test 4 & 5 & 6 & 7 & 8: DB Approval Mode, Duplicate Prevention, Reply Detection, Follow-Up Prevention & Opt-Out', async () => {
  if (!process.env.DATABASE_URL) {
    return;
  }
  await ensureSchemaAndSeed();
  const db = getPool();

  // Cleanup any prior test rows
  await db.query('DELETE FROM epino_email_queue WHERE lead_id = $1', [TEST_LEAD_ID]);
  await db.query('DELETE FROM epino_email_history WHERE lead_id = $1', [TEST_LEAD_ID]);
  await db.query('DELETE FROM epino_suppression_list WHERE lead_id = $1 OR email = $2', [TEST_LEAD_ID, TEST_EMAIL]);
  await db.query('DELETE FROM epino_client_leads WHERE lead_id = $1', [TEST_LEAD_ID]);

  // Insert isolated test lead (using a realistic non-blocked domain)
  const realishEmail = 'test.prospect@acme-tampines-verify.sg';
  await db.query(
    `
    INSERT INTO epino_client_leads (
      lead_id, company_name, industry, city, country, official_website,
      decision_maker_name, verified_email, verification_status,
      technical_opportunity, recommended_service, lead_score, lead_priority
    ) VALUES (
      $1, 'Acme Tampines Verify Pte Ltd', 'Manufacturing & Engineering', 'Tampines', 'Singapore',
      'https://acme-tampines-verify.sg', 'Alex Tan', $2, 'Verified',
      'Missing mobile viewport tag and slow 10s response', 'Frontend Development', 85, 'High Priority'
    )
    `,
    [TEST_LEAD_ID, realishEmail]
  );

  // Ensure default mode is approval (auto_send_enabled = false)
  const settings = await getAutomationSettings(db);
  assert.equal(settings.sending_mode, 'approval');
  assert.equal(settings.auto_send_enabled, false);

  // Test 4: Approval Mode keeps item in Awaiting Approval
  const gen1 = await generateAndQueueEmailForLead(TEST_LEAD_ID);
  assert.equal(gen1.ok, true);
  assert.equal(gen1.queueItem.sending_status, 'Awaiting Approval');
  assert.equal(gen1.queueItem.approval_status, 'pending');

  // Test 5: Duplicate prevention blocks generating a second initial email for same lead
  const genDup = await generateAndQueueEmailForLead(TEST_LEAD_ID);
  assert.equal(genDup.ok, false);
  assert.equal(genDup.status, 409);

  // Test 6 & 7: Reply Detection classifies Interested, updates lead, and blocks follow-ups
  const replyOutcome = await processInboundMessageRecord(
    db,
    {
      id: `test-gmail-msg-${Date.now()}`,
      threadId: 'test-thread-9001',
      from: `Alex Tan <${realishEmail}>`,
      subject: 'Re: Quick technical note regarding Acme Tampines Verify Pte Ltd',
      body: 'Hi EPINO team, yes we are interested. Could we schedule a Google Meet call next Tuesday?',
    },
    'epinosolutions@gmail.com'
  );
  assert.equal(replyOutcome.processed, true);
  assert.equal(replyOutcome.category, 'Meeting Request');

  const leadAfterReply = (await db.query('SELECT * FROM epino_client_leads WHERE lead_id = $1', [TEST_LEAD_ID])).rows[0];
  assert.equal(leadAfterReply.response_status, 'Meeting Request');
  assert.equal(leadAfterReply.client_interest, 'Interested');

  // Follow-up scheduler must NOT queue follow-up after reply
  await db.query(`UPDATE epino_client_leads SET follow_up_date = CURRENT_DATE - 1 WHERE lead_id = $1`, [TEST_LEAD_ID]);
  await queueDueFollowUps();
  const fuRows = (
    await db.query(`SELECT * FROM epino_email_queue WHERE lead_id = $1 AND is_follow_up = true`, [TEST_LEAD_ID])
  ).rows;
  assert.equal(fuRows.length, 0);

  // Out of Office must NOT be treated as genuine interest
  const ooo = classifyIncomingEmail({
    fromEmail: 'someone@company.sg',
    subject: 'Automatic reply: Out of Office',
    body: 'I am currently out of office on annual leave returning on Monday.',
  });
  assert.equal(ooo.category, 'Out of Office');
  assert.equal(ooo.clientInterest, 'Unknown');

  // Test 8: Opt-Out blocks any future eligibility
  await markLeadOptOut(TEST_LEAD_ID, 'opted_out');
  const leadOpted = (await db.query('SELECT * FROM epino_client_leads WHERE lead_id = $1', [TEST_LEAD_ID])).rows[0];
  const eligAfterOptOut = await evaluateLeadEligibility(db, leadOpted, { allowFollowUp: true });
  assert.equal(eligAfterOptOut.eligible, false);

  // Cleanup test rows
  await db.query('DELETE FROM epino_email_queue WHERE lead_id = $1', [TEST_LEAD_ID]);
  await db.query('DELETE FROM epino_email_history WHERE lead_id = $1', [TEST_LEAD_ID]);
  await db.query('DELETE FROM epino_suppression_list WHERE lead_id = $1 OR email = $2', [TEST_LEAD_ID, realishEmail]);
  await db.query('DELETE FROM epino_client_leads WHERE lead_id = $1', [TEST_LEAD_ID]);
});

test('Test 9: Excel Import & Sync Preserves Original Sheets and Writes Email History', async () => {
  assert.ok(process.env.DATABASE_URL, 'DATABASE_URL must be set');
  const wbPath = path.resolve('E:\\Startup\\Client\\customer details_overall.xlsx');
  assert.ok(fs.existsSync(wbPath), `Expected workbook at ${wbPath}`);

  const imp = await importLeadsFromExcel(wbPath);
  assert.equal(imp.ok, true);
  assert.ok(imp.totalParsed >= 34);

  const sync = await syncStateToExcelWorkbook(wbPath, { writeToDisk: false });
  assert.equal(sync.ok, true);

  const checkWb = new ExcelJS.Workbook();
  await checkWb.xlsx.load(sync.buffer);
  assert.ok(checkWb.getWorksheet('Customers'));
  assert.ok(checkWb.getWorksheet('Master Leads'));
  assert.ok(checkWb.getWorksheet('Email History'));
  assert.ok(checkWb.getWorksheet('Dashboard'));
});

test('Test 10: Failure Handling & Emergency Stop All Sending', async () => {
  if (!process.env.DATABASE_URL) return;
  await ensureSchemaAndSeed();
  const stopped = await stopAllSending();
  assert.equal(stopped.auto_send_enabled, false);
  assert.equal(stopped.auto_send_paused, true);
  assert.equal(stopped.sending_mode, 'approval');

  // Restore clean unpaused approval state
  await updateAutomationSettings({ auto_send_paused: false, sending_mode: 'approval', auto_send_enabled: false });
});

test.after(async () => {
  if (process.env.DATABASE_URL) {
    await getPool().end();
  }
});
