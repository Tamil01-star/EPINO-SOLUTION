/**
 * Project-Based Payment Management Schema
 *
 * Extends the existing EPINO Solutions PostgreSQL database non-destructively.
 * References `epino_contact_inquiries(id)` so each tracked project can have
 * multiple payment requests over time (advance, milestone, partial, final)
 * without overwriting previous transactions.
 */

export const PAYMENT_STATUSES = [
  'Disabled',
  'Pending',
  'Payment Initiated',
  'Paid',
  'Failed',
  'Cancelled',
  'Expired',
];

export async function ensurePaymentSchema(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_project_payments (
      id BIGSERIAL PRIMARY KEY,
      payment_id TEXT UNIQUE NOT NULL,
      inquiry_id BIGINT NOT NULL REFERENCES epino_contact_inquiries(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL,
      client_email TEXT NOT NULL,
      client_name TEXT NOT NULL,
      payment_description TEXT NOT NULL,
      requested_amount NUMERIC(12, 2) NOT NULL CHECK (requested_amount > 0),
      currency TEXT NOT NULL DEFAULT 'INR',
      payment_status TEXT NOT NULL DEFAULT 'Disabled'
        CHECK (payment_status IN ('Disabled', 'Pending', 'Payment Initiated', 'Paid', 'Failed', 'Cancelled', 'Expired')),
      payment_enabled BOOLEAN NOT NULL DEFAULT false,
      due_date DATE,
      gateway_provider TEXT NOT NULL DEFAULT 'unconfigured',
      gateway_order_id TEXT UNIQUE,
      transaction_id TEXT UNIQUE,
      gateway_payment_session_id TEXT,
      idempotency_key TEXT UNIQUE,
      payment_completed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_project_payments_inquiry
    ON epino_project_payments (inquiry_id, created_at DESC);
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_project_payments_project_id
    ON epino_project_payments (LOWER(project_id));
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_project_payments_client_email
    ON epino_project_payments (LOWER(client_email));
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS epino_payment_history (
      id BIGSERIAL PRIMARY KEY,
      payment_id TEXT NOT NULL,
      inquiry_id BIGINT NOT NULL,
      project_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT 'admin',
      previous_amount NUMERIC(12, 2),
      new_amount NUMERIC(12, 2),
      previous_status TEXT,
      new_status TEXT,
      description TEXT,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_payment_history_payment
    ON epino_payment_history (payment_id, created_at DESC);
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_epino_payment_history_inquiry
    ON epino_payment_history (inquiry_id, created_at DESC);
  `);
}
