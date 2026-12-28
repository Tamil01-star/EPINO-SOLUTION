import { ensureSchemaAndSeed, getPool } from '../db.mjs';

const FOLLOW_UP_SCHEDULE_DAYS = {
  0: 1,
  1: 4,
  2: 8,
  3: 15,
};

function clean(val, fallback = '') {
  const s = String(val ?? '').trim();
  if (!s || /^not\s*(found|available|identified)$/i.test(s)) return fallback;
  return s;
}

function summarizeOpportunity(lead) {
  const problems = Array.isArray(lead.website_problems) ? lead.website_problems.filter(Boolean) : [];
  if (problems.length > 0) return problems[0];
  const techOpp = clean(lead.technical_opportunity);
  if (techOpp) return techOpp.split(';')[0].trim();
  return '';
}

function pickServicesText(lead) {
  const rec = clean(lead.recommended_service);
  if (rec) return rec;
  const cat = clean(lead.business_category || lead.industry).toLowerCase();
  if (cat.includes('restaurant') || cat.includes('hotel')) {
    return 'Website Redesign and mobile-friendly booking/inquiry development';
  }
  if (cat.includes('e-commerce') || cat.includes('ecommerce') || cat.includes('retail')) {
    return 'Full-Stack Website Development and performance improvements';
  }
  if (cat.includes('startup') || cat.includes('software')) {
    return 'Full-Stack Web Application Development and Docker-based Deployment';
  }
  return 'Frontend Development, Website Redesign, and Performance Improvements';
}

function buildDeterministicDrafts(lead, { followUpStage = 0 } = {}) {
  const company = clean(lead.company_name, 'your team');
  const category = clean(lead.business_category || lead.industry, 'business');
  const city = clean(lead.city);
  const website = clean(lead.official_website);
  const contactName = clean(lead.decision_maker_name);
  const greetingName = contactName ? contactName.split(' ')[0] : '';
  const opp = summarizeOpportunity(lead);
  const services = pickServicesText(lead);
  const locationPhrase = city ? ` in ${city}` : '';

  if (followUpStage > 0) {
    const stageLabel = followUpStage === 1 ? 'Day 4' : followUpStage === 2 ? 'Day 8' : 'Day 15 (final)';
    const igFollowUp = `Hi ${greetingName || `${company} team`}, just following up briefly on my note about ${opp ? opp.toLowerCase() : `your ${category.toLowerCase()} website`}. No rush at all — if improving your online presence is on your roadmap, happy to share a quick idea from EPINO Solutions (epino-solution.me).`;
    const liFollowUp = `Hi ${greetingName || `${company} team`},\n\nWanted to circle back briefly on my previous message regarding ${opp ? `${opp.toLowerCase()} on ${website || 'your site'}` : `supporting ${company} with ${services}`}. If now isn't the right time, no worries — happy to connect whenever you plan web updates.\n\nBest regards,\nTamilselvan B\nEPINO Solutions | https://epino-solution.me/`;
    const emailSubject = `Quick follow-up: ${company} website improvements (${stageLabel})`;
    const emailBody = `Hi ${greetingName || `${company} Team`},\n\nI'm following up briefly on my earlier note regarding ${company}${locationPhrase}. ${opp ? `I had noticed: ${opp}.` : `I'm reaching out to see if ${services} is something your team is considering.`}\n\nIf it would be helpful, I'd be glad to share a concise, no-obligation list of practical improvements.\n\nBest regards,\nTamilselvan B\nEPINO Solutions\nhttps://epino-solution.me/\nepinosolutions@gmail.com`;
    return {
      engine: 'research-template-followup',
      personalizationNotes: `Follow-up stage ${followUpStage} (${stageLabel}) referencing prior opportunity.`,
      instagram: { messageBody: igFollowUp },
      linkedin: { messageBody: liFollowUp },
      email: { subject: emailSubject, messageBody: emailBody },
    };
  }

  const observation = website
    ? opp
      ? `While looking at ${website}, I noticed ${opp.toLowerCase()}.`
      : `I came across ${company}${locationPhrase} and looked over ${website}.`
    : `I came across ${company}${locationPhrase} while researching ${category.toLowerCase()} businesses.`;

  const igDraft = `Hi ${greetingName || `${company} team`}! ${website && opp ? `Quick note after checking ${company}'s website — we noticed ${opp.toLowerCase()}.` : `Really liked discovering ${company}${locationPhrase}.`} At EPINO Solutions we help businesses with ${services.toLowerCase()}. Would you be open to a quick suggestion or audit note?`;

  const liDraft = `Hi ${greetingName || `${company} team`},\n\n${observation} I'm reaching out from EPINO Solutions — we focus on ${services} for growing ${category.toLowerCase()} businesses.\n\nIf upgrading your website or web workflows is on your radar, I'd be happy to share a couple of practical ideas tailored to ${company}. No pressure either way.\n\nBest,\nTamilselvan B\nEPINO Solutions | https://epino-solution.me/`;

  const emailSubject = opp
    ? `Practical website idea for ${company}`
    : `Supporting ${company} with modern web development`;

  const emailBody = `Hello ${greetingName || `${company} Team`},\n\n${observation}\n\nI'm writing from EPINO Solutions (https://epino-solution.me/). We partner with businesses to deliver ${services}, including:\n- Frontend, Backend & Full-Stack Website Development\n- Website Redesign & Performance Improvements\n- Custom Web Applications, Docker-based & Managed Server Deployment\n\nIf improving ${website ? 'your existing site' : 'your online presence'} is a priority over the next few months, I'd be glad to send over a short, specific suggestion list for ${company}.\n\nBest regards,\nTamilselvan B\nEPINO Solutions\nhttps://epino-solution.me/\nepinosolutions@gmail.com`;

  return {
    engine: 'research-template',
    personalizationNotes: opp
      ? `Personalized using documented opportunity: ${opp}`
      : `Personalized using category (${category})${locationPhrase ? ` and location (${city})` : ''}.`,
    instagram: { messageBody: igDraft },
    linkedin: { messageBody: liDraft },
    email: { subject: emailSubject, messageBody: emailBody },
  };
}

/**
 * Optional Gemini LLM enhancement when GEMINI_API_KEY is configured.
 * Strictly grounded in verified research fields — never invents facts.
 */
async function tryGenerateWithGemini(lead, { followUpStage = 0 } = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const facts = {
    company_name: lead.company_name,
    business_category: lead.business_category || lead.industry || 'Not Found',
    location: [lead.city, lead.country].filter((x) => clean(x)).join(', ') || 'Not Found',
    official_website: clean(lead.official_website, 'Not Found'),
    website_tech_stack: Array.isArray(lead.website_tech_stack) ? lead.website_tech_stack : [],
    website_problems: Array.isArray(lead.website_problems) ? lead.website_problems : [],
    technical_opportunity: clean(lead.technical_opportunity, 'Not Found'),
    recommended_service: clean(lead.recommended_service, 'Full-Stack Website Development'),
    contact_name: clean(lead.decision_maker_name, 'Not Identified'),
    follow_up_stage: followUpStage,
  };

  const prompt = [
    'You are writing concise, human-sounding B2B outreach drafts for EPINO Solutions (https://epino-solution.me/, epinosolutions@gmail.com, representative Tamilselvan B).',
    'EPINO services: Frontend Development, Backend Development, Full-Stack Website Development, Website Redesign, Website Performance Improvements, Web Application Development, Docker-based Deployment, Managed Server Deployment.',
    'STRICT RULES:',
    '- Use ONLY the verified client facts below. Do not invent facts, awards, metrics, or pretend to already know the client.',
    '- Keep Instagram DM under 60 words, friendly and natural.',
    '- Keep LinkedIn message under 100 words, professional and human.',
    '- Keep Email under 150 words, clear and specific.',
    '- Return strictly valid JSON with keys: instagramMessage, linkedinMessage, emailSubject, emailBody, personalizationNotes.',
    `CLIENT FACTS JSON:\n${JSON.stringify(facts, null, 2)}`,
  ].join('\n');

  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.5, responseMimeType: 'application/json' },
        }),
      }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    if (!parsed.instagramMessage || !parsed.linkedinMessage || !parsed.emailBody) return null;
    return {
      engine: 'gemini-2.0-flash',
      personalizationNotes: String(parsed.personalizationNotes || 'Generated with Gemini AI using verified lead facts.'),
      instagram: { messageBody: String(parsed.instagramMessage) },
      linkedin: { messageBody: String(parsed.linkedinMessage) },
      email: {
        subject: String(parsed.emailSubject || `Website idea for ${lead.company_name}`),
        messageBody: String(parsed.emailBody),
      },
    };
  } catch {
    return null;
  }
}

export async function generateThreeChannelDraftsForLead(leadId, { followUpStage = 0, channels = ['instagram', 'linkedin', 'email'] } = {}) {
  await ensureSchemaAndSeed();
  const db = getPool();

  const leadRes = await db.query('SELECT * FROM epino_client_leads WHERE lead_id = $1 LIMIT 1', [leadId]);
  if (leadRes.rows.length === 0) {
    return { ok: false, status: 404, error: `Lead ${leadId} not found.` };
  }
  const lead = leadRes.rows[0];

  // Safety checks before generating outreach / follow-ups
  if (lead.opt_out_status) {
    return { ok: false, status: 400, error: 'Cannot generate outreach for an opted-out client.' };
  }
  const respStatus = String(lead.response_status || '').toLowerCase();
  if (followUpStage > 0 && ['not interested', 'no further contact', 'opted out', 'bounced'].includes(respStatus)) {
    return { ok: false, status: 400, error: `Follow-up blocked because client response status is "${lead.response_status}".` };
  }

  const aiResult = await tryGenerateWithGemini(lead, { followUpStage });
  const generated = aiResult || buildDeterministicDrafts(lead, { followUpStage });

  const created = [];
  const nextDays = FOLLOW_UP_SCHEDULE_DAYS[followUpStage] || 4;
  const scheduledFollowUpDate = new Date(Date.now() + nextDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  for (const ch of channels) {
    if (!['instagram', 'linkedin', 'email'].includes(ch)) continue;
    const content = generated[ch];
    if (!content) continue;

    const recipientHandle =
      ch === 'instagram'
        ? clean(lead.instagram_username, null)
        : ch === 'email'
          ? clean(lead.verified_email, null)
          : clean(lead.decision_maker_name, clean(lead.company_name, null));

    const recipientUrl =
      ch === 'instagram'
        ? clean(lead.instagram_profile_url, null)
        : ch === 'linkedin'
          ? clean(lead.linkedin_contact_url || lead.linkedin_company_url, null)
          : clean(lead.verified_email)
            ? `mailto:${lead.verified_email}`
            : null;

    const { rows } = await db.query(
      `
      INSERT INTO epino_social_outreach_messages (
        lead_id, company_name, channel, recipient_handle, recipient_profile_url,
        subject, message_body, generation_engine, personalization_notes,
        approval_status, message_status, send_method, follow_up_stage, scheduled_follow_up_date
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9,
        'draft', 'Draft', 'manual', $10, $11
      )
      RETURNING *
      `,
      [
        lead.lead_id,
        lead.company_name,
        ch,
        recipientHandle,
        recipientUrl,
        ch === 'email' ? content.subject : null,
        content.messageBody,
        generated.engine,
        generated.personalizationNotes,
        followUpStage,
        scheduledFollowUpDate,
      ]
    );
    created.push(rows[0]);

    if (ch === 'instagram') {
      await db.query(
        `UPDATE epino_client_leads SET instagram_message_status = 'Draft', updated_at = NOW() WHERE lead_id = $1`,
        [lead.lead_id]
      );
    } else if (ch === 'linkedin') {
      await db.query(
        `UPDATE epino_client_leads SET linkedin_message_status = 'Draft', updated_at = NOW() WHERE lead_id = $1`,
        [lead.lead_id]
      );
    }
  }

  return {
    ok: true,
    engine: generated.engine,
    personalizationNotes: generated.personalizationNotes,
    drafts: created,
  };
}
