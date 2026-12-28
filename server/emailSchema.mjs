export async function ensureEmailAutomationSchema(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_gmail_connections (
      id INTEGER PRIMARY KEY DEFAULT 1,
      expected_email TEXT NOT NULL DEFAULT 'epinosolutions@gmail.com',
      connected_email TEXT,
      account_verified BOOLEAN NOT NULL DEFAULT false,
      status TEXT NOT NULL DEFAULT 'disconnected',
      scopes TEXT,
      access_token_enc TEXT,
      refresh_token_enc TEXT,
      token_expiry TIMESTAMPTZ,
      last_sync_at TIMESTAMPTZ,
      last_email_sent_at TIMESTAMPTZ,
      api_status TEXT NOT NULL DEFAULT 'not_configured',
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    INSERT INTO epino_gmail_connections (id, expected_email, status)
    VALUES (1, 'epinosolutions@gmail.com', 'disconnected')
    ON CONFLICT (id) DO NOTHING;
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_client_leads (
      id BIGSERIAL PRIMARY KEY,
      lead_id TEXT UNIQUE NOT NULL,
      company_name TEXT NOT NULL,
      business_category TEXT,
      industry TEXT,
      city TEXT,
      state_region TEXT,
      country TEXT,
      business_address TEXT,
      official_website TEXT,
      business_description TEXT,
      decision_maker_name TEXT DEFAULT 'Not Identified',
      decision_maker_role TEXT DEFAULT 'Not Available',
      verified_email TEXT,
      public_phone TEXT,
      whatsapp_status TEXT DEFAULT 'Not Verified',
      contact_source TEXT,
      verification_status TEXT DEFAULT 'Unverified',
      technical_opportunity TEXT,
      recommended_service TEXT,
      lead_score INTEGER NOT NULL DEFAULT 0,
      lead_priority TEXT DEFAULT 'Research Required',
      is_startup BOOLEAN NOT NULL DEFAULT false,
      outreach_status TEXT NOT NULL DEFAULT 'Not Contacted',
      email_status TEXT NOT NULL DEFAULT 'Not Generated',
      last_email_date TIMESTAMPTZ,
      last_email_subject TEXT,
      gmail_message_id TEXT,
      gmail_thread_id TEXT,
      follow_up_date DATE,
      follow_up_count INTEGER NOT NULL DEFAULT 0,
      response_status TEXT NOT NULL DEFAULT 'None',
      client_interest TEXT DEFAULT 'Unknown',
      last_communication_at TIMESTAMPTZ,
      next_action TEXT DEFAULT 'Review & Generate Email',
      opt_out_status BOOLEAN NOT NULL DEFAULT false,
      source_url TEXT,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_email_queue (
      id BIGSERIAL PRIMARY KEY,
      idempotency_key TEXT UNIQUE NOT NULL,
      lead_id TEXT NOT NULL,
      company_name TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_text TEXT NOT NULL,
      body_html TEXT NOT NULL,
      template_id TEXT NOT NULL,
      lead_score INTEGER NOT NULL DEFAULT 0,
      email_verification_status TEXT NOT NULL DEFAULT 'Unverified',
      sending_mode TEXT NOT NULL DEFAULT 'approval',
      approval_status TEXT NOT NULL DEFAULT 'pending',
      sending_status TEXT NOT NULL DEFAULT 'Awaiting Approval',
      scheduled_for TIMESTAMPTZ,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      last_error TEXT,
      gmail_message_id TEXT,
      gmail_thread_id TEXT,
      rfc_message_id TEXT,
      is_follow_up BOOLEAN NOT NULL DEFAULT false,
      follow_up_stage INTEGER NOT NULL DEFAULT 0,
      sent_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_email_history (
      id BIGSERIAL PRIMARY KEY,
      lead_id TEXT,
      company_name TEXT,
      recipient_email TEXT NOT NULL,
      direction TEXT NOT NULL DEFAULT 'outbound',
      communication_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_snippet TEXT,
      status TEXT NOT NULL,
      gmail_message_id TEXT,
      gmail_thread_id TEXT,
      response_category TEXT,
      suggested_reply TEXT,
      next_follow_up_date DATE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_email_history_gmail_msg
    ON epino_email_history (gmail_message_id);
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_suppression_list (
      id BIGSERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      reason TEXT NOT NULL,
      lead_id TEXT,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_automation_settings (
      id INTEGER PRIMARY KEY DEFAULT 1,
      sending_mode TEXT NOT NULL DEFAULT 'approval',
      auto_send_enabled BOOLEAN NOT NULL DEFAULT false,
      auto_send_paused BOOLEAN NOT NULL DEFAULT false,
      pause_reason TEXT,
      auto_min_score INTEGER NOT NULL DEFAULT 80,
      auto_allowed_cities JSONB NOT NULL DEFAULT '[]'::jsonb,
      auto_allowed_industries JSONB NOT NULL DEFAULT '[]'::jsonb,
      daily_limit INTEGER NOT NULL DEFAULT 15,
      hourly_limit INTEGER NOT NULL DEFAULT 5,
      followup_1_days INTEGER NOT NULL DEFAULT 4,
      followup_2_days INTEGER NOT NULL DEFAULT 6,
      followup_3_days INTEGER NOT NULL DEFAULT 8,
      bounce_pause_threshold_pct INTEGER NOT NULL DEFAULT 10,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    INSERT INTO epino_automation_settings (id)
    VALUES (1)
    ON CONFLICT (id) DO NOTHING;
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_email_audit_logs (
      id BIGSERIAL PRIMARY KEY,
      event_type TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT 'admin',
      lead_id TEXT,
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

export async function logEmailAudit(db, eventType, { actor = 'admin', leadId = null, details = {} } = {}) {
  try {
    await db.query(
      `INSERT INTO epino_email_audit_logs (event_type, actor, lead_id, details) VALUES ($1, $2, $3, $4::jsonb)`,
      [eventType, actor, leadId, JSON.stringify(details)]
    );
  } catch (err) {
    console.error('Audit log insert error:', err);
  }
}
