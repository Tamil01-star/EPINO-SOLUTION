import { Resend } from 'resend';
import { ensureSchemaAndSeed, getPool } from './db.mjs';

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function validateInquiry(payload) {
  const { name, email, phone, company, projectType, budget, description } = payload || {};
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim();
  const cleanPhone = phone ? String(phone).trim() : null;
  const cleanCompany = String(company || '').trim();
  const cleanType = String(projectType || '').trim();
  const cleanBudget = budget ? String(budget).trim() : null;
  const cleanDescription = String(description || '').trim();

  if (
    cleanName.length < 2 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
    cleanCompany.length < 2 ||
    !cleanType ||
    cleanDescription.length < 20
  ) {
    return { valid: false, error: 'Please complete all required inquiry fields.' };
  }

  return {
    valid: true,
    data: {
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      company: cleanCompany,
      projectType: cleanType,
      budget: cleanBudget,
      description: cleanDescription,
    },
  };
}

function buildInquiryEmailHtml(inquiry, inquiryId, createdAt) {
  const formattedDescription = escapeHtml(inquiry.description).replace(/\r?\n/g, '<br />');
  return `
    <div style="font-family: Inter, Arial, sans-serif; background-color: #F5F7FB; padding: 24px; color: #17233D;">
      <div style="max-width: 640px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E5EAF2; border-radius: 12px; overflow: hidden;">
        <div style="background: #17233D; padding: 20px 24px; color: #FFFFFF;">
          <div style="font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: #93C5FD; font-weight: 700;">EPINO Solutions</div>
          <h1 style="margin: 6px 0 0; font-size: 20px; font-weight: 700; color: #FFFFFF;">New Customer Project Inquiry (#${inquiryId})</h1>
        </div>
        <div style="padding: 24px;">
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr>
              <td style="padding: 8px 0; color: #64748B; width: 160px;">Customer Name</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(inquiry.name)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Email</td>
              <td style="padding: 8px 0; font-weight: 600; color: #2457D6;">${escapeHtml(inquiry.email)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Mobile / Phone</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(inquiry.phone || 'Not provided')}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Company / Org</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(inquiry.company)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Project Type</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(inquiry.projectType)}</td>
            </tr>
            ${
              inquiry.budget
                ? `<tr>
              <td style="padding: 8px 0; color: #64748B;">Budget</td>
              <td style="padding: 8px 0; font-weight: 600; color: #17233D;">${escapeHtml(inquiry.budget)}</td>
            </tr>`
                : ''
            }
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Tracking Code</td>
              <td style="padding: 8px 0; font-weight: 700; color: #2457D6;">EPINO-${inquiryId}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748B;">Submitted At</td>
              <td style="padding: 8px 0; color: #17233D;">${escapeHtml(new Date(createdAt).toUTCString())}</td>
            </tr>
          </table>

          <div style="margin-top: 20px; padding: 16px; background: #F5F7FB; border: 1px solid #E5EAF2; border-radius: 8px;">
            <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #2457D6; margin-bottom: 8px;">
              Project Description
            </div>
            <div style="font-size: 14px; line-height: 1.6; color: #17233D;">
              ${formattedDescription}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export async function processContactInquiry(payload) {
  const validation = validateInquiry(payload);
  if (!validation.valid) {
    return { status: 400, body: { error: validation.error } };
  }

  const inquiry = validation.data;
  await ensureSchemaAndSeed();
  const db = getPool();

  const { rows } = await db.query(
    `
    INSERT INTO epino_contact_inquiries (
      name, email, phone, company, project_type, budget, description,
      status, project_stage, progress_percent
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, 'new', 'Inquiry Received', 10)
    RETURNING id, created_at
    `,
    [
      inquiry.name,
      inquiry.email,
      inquiry.phone,
      inquiry.company,
      inquiry.projectType,
      inquiry.budget,
      inquiry.description,
    ]
  );

  const inquiryId = rows[0].id;
  const trackingCode = `EPINO-${inquiryId}`;
  const createdAt = rows[0].created_at;

  await db.query(
    'UPDATE epino_contact_inquiries SET tracking_code = $2 WHERE id = $1',
    [inquiryId, trackingCode]
  );

  let emailSent = false;
  let emailId = null;
  let emailError = null;

  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendApiKey) {
    try {
      const resend = new Resend(resendApiKey);
      const recipient = (process.env.CONTACT_RECIPIENT_EMAIL || 'epinosolutions@gmail.com').trim();
      const fromAddress = (process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev').trim();

      const result = await resend.emails.send({
        from: fromAddress,
        to: recipient,
        replyTo: inquiry.email,
        subject: `[EPINO Inquiry] ${inquiry.projectType} — ${inquiry.name} (${inquiry.company})`,
        html: buildInquiryEmailHtml(inquiry, inquiryId, createdAt),
      });

      if (result.error) {
        emailError = 'Email relay requires sender domain or recipient verification.';
        console.error('Resend email error:', result.error);
      } else {
        emailSent = true;
        emailId = result.data?.id || null;
      }
    } catch (err) {
      emailError = 'Email relay is temporarily unavailable.';
      console.error('Resend exception:', err);
    }
  } else {
    emailError = 'RESEND_API_KEY is not configured on the server.';
  }

  return {
    status: 201,
    body: {
      ok: true,
      inquiryId,
      trackingCode,
      createdAt,
      emailSent,
      emailId,
      emailError,
    },
  };
}
