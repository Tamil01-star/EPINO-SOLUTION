/**
 * Unified Social Media Client Acquisition & Outreach Automation Schema
 *
 * Extends the EXISTING `epino_client_leads` table non-destructively (no separate
 * client database!) and adds supporting tables for official OAuth connections,
 * cross-channel message drafts/approvals, research history, and webhook logs.
 */
export async function ensureSocialAcquisitionSchema(db) {
  // 1. Non-destructively extend existing epino_client_leads table
  await db.query(`
    ALTER TABLE epino_client_leads
      ADD COLUMN IF NOT EXISTS instagram_username TEXT,
      ADD COLUMN IF NOT EXISTS instagram_profile_url TEXT,
      ADD COLUMN IF NOT EXISTS instagram_verification_status TEXT NOT NULL DEFAULT 'Not Checked',
      ADD COLUMN IF NOT EXISTS instagram_message_status TEXT NOT NULL DEFAULT 'Not Drafted',
      ADD COLUMN IF NOT EXISTS instagram_last_contact_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS instagram_igsid TEXT,
      ADD COLUMN IF NOT EXISTS instagram_window_expires_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS linkedin_company_url TEXT,
      ADD COLUMN IF NOT EXISTS linkedin_contact_url TEXT,
      ADD COLUMN IF NOT EXISTS linkedin_verification_status TEXT NOT NULL DEFAULT 'Not Checked',
      ADD COLUMN IF NOT EXISTS linkedin_message_status TEXT NOT NULL DEFAULT 'Not Drafted',
      ADD COLUMN IF NOT EXISTS linkedin_last_contact_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS website_tech_stack JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS website_problems JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS potential_requirements TEXT,
      ADD COLUMN IF NOT EXISTS research_summary TEXT,
      ADD COLUMN IF NOT EXISTS research_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS research_date TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS lead_quality TEXT NOT NULL DEFAULT 'Standard',
      ADD COLUMN IF NOT EXISTS social_followup_stage INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS social_next_followup_date DATE,
      ADD COLUMN IF NOT EXISTS overall_client_status TEXT NOT NULL DEFAULT 'New Lead',
      ADD COLUMN IF NOT EXISTS client_response_summary TEXT;
  `);

  // Helpful indexes for duplicate detection & filtering
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_leads_ig_url
    ON epino_client_leads (LOWER(instagram_profile_url))
    WHERE instagram_profile_url IS NOT NULL AND instagram_profile_url <> '';
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_leads_li_company_url
    ON epino_client_leads (LOWER(linkedin_company_url))
    WHERE linkedin_company_url IS NOT NULL AND linkedin_company_url <> '';
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_leads_li_contact_url
    ON epino_client_leads (LOWER(linkedin_contact_url))
    WHERE linkedin_contact_url IS NOT NULL AND linkedin_contact_url <> '';
  `);

  // 2. Social OAuth Connections (Instagram Business Login & LinkedIn OpenID)
  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_social_connections (
      provider TEXT PRIMARY KEY,
      expected_account TEXT NOT NULL,
      connected_account_id TEXT,
      connected_handle TEXT,
      connected_display_name TEXT,
      profile_url TEXT,
      status TEXT NOT NULL DEFAULT 'disconnected',
      account_verified BOOLEAN NOT NULL DEFAULT false,
      messaging_api_eligible BOOLEAN NOT NULL DEFAULT false,
      messaging_api_note TEXT,
      scopes TEXT,
      access_token_enc TEXT,
      refresh_token_enc TEXT,
      token_expiry TIMESTAMPTZ,
      last_sync_at TIMESTAMPTZ,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    INSERT INTO epino_social_connections (
      provider, expected_account, profile_url, status, messaging_api_eligible, messaging_api_note
    ) VALUES
      (
        'instagram',
        '@epinosolutions',
        'https://www.instagram.com/epinosolutions/',
        'disconnected',
        false,
        'Official Meta Instagram Messaging API supports replies only within an active 24-hour user-initiated conversation window (requires Professional Account + Meta App Review for instagram_business_manage_messages). Cold prospects use draft + manual send.'
      ),
      (
        'linkedin',
        'Tamilselvan B',
        'https://www.linkedin.com/in/tamilselvan-b-b1173733a/',
        'disconnected',
        false,
        'LinkedIn restricts personal messaging APIs to approved Partner Program enterprises. Standard apps support OAuth 2.0 OpenID profile connection only; outreach uses draft + human-controlled manual send.'
      )
    ON CONFLICT (provider) DO NOTHING;
  `);

  // 3. Cross-Channel Social Outreach Messages (Draft / Approval / Send Tracking)
  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_social_outreach_messages (
      id BIGSERIAL PRIMARY KEY,
      lead_id TEXT NOT NULL,
      company_name TEXT NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('instagram', 'linkedin', 'email')),
      recipient_handle TEXT,
      recipient_profile_url TEXT,
      subject TEXT,
      message_body TEXT NOT NULL,
      generation_engine TEXT NOT NULL DEFAULT 'research-template',
      personalization_notes TEXT,
      approval_status TEXT NOT NULL DEFAULT 'draft' CHECK (approval_status IN ('draft', 'approved', 'rejected')),
      message_status TEXT NOT NULL DEFAULT 'Draft',
      send_method TEXT NOT NULL DEFAULT 'manual',
      reply_status TEXT NOT NULL DEFAULT 'No Reply',
      reply_notes TEXT,
      follow_up_stage INTEGER NOT NULL DEFAULT 0,
      scheduled_follow_up_date DATE,
      external_message_id TEXT,
      sent_at TIMESTAMPTZ,
      last_interaction_at TIMESTAMPTZ,
      last_error TEXT,
      approved_by TEXT,
      approved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_social_msgs_lead
    ON epino_social_outreach_messages (lead_id, channel, created_at DESC);
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_social_msgs_status
    ON epino_social_outreach_messages (approval_status, message_status, channel);
  `);

  // 4. Research History Log
  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_research_history (
      id BIGSERIAL PRIMARY KEY,
      research_type TEXT NOT NULL DEFAULT 'website_audit',
      query_summary TEXT NOT NULL,
      target_url TEXT,
      lead_id TEXT,
      companies_found INTEGER NOT NULL DEFAULT 0,
      records_created INTEGER NOT NULL DEFAULT 0,
      records_updated INTEGER NOT NULL DEFAULT 0,
      duplicates_skipped INTEGER NOT NULL DEFAULT 0,
      sources JSONB NOT NULL DEFAULT '[]'::jsonb,
      status TEXT NOT NULL DEFAULT 'completed',
      error_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // 5. Verified Instagram Webhook Events Log
  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_social_webhook_events (
      id BIGSERIAL PRIMARY KEY,
      provider TEXT NOT NULL,
      event_type TEXT NOT NULL,
      sender_id TEXT,
      recipient_id TEXT,
      lead_id TEXT,
      message_text TEXT,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      processed BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}
