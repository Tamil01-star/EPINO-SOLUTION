import { ensureSchemaAndSeed, getPool } from '../db.mjs';
import { logEmailAudit } from '../emailSchema.mjs';
import { isValidBusinessEmail } from './leadQualificationService.mjs';

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^0\./,
  /^\[::1\]/,
  /^169\.254\./,
];

export function normalizeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s || /^not\s*(found|available|identified)$/i.test(s)) return null;
  const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withProto);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    if (PRIVATE_HOST_PATTERNS.some((re) => re.test(u.hostname))) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function extractDomain(raw) {
  const norm = normalizeUrl(raw);
  if (!norm) return null;
  try {
    return new URL(norm).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function normalizeCompanyName(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/\b(pte|ltd|pvt|inc|llc|corp|corporation|limited|co|company|solutions|technologies)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function validateInstagramProfileUrl(raw) {
  const s = String(raw || '').trim();
  if (!s || /^not\s*found$/i.test(s)) return { valid: false, username: null, url: null };
  // Accept @username or full URL
  if (/^@?[a-zA-Z0-9._]{1,30}$/.test(s) && !s.includes('/')) {
    const username = s.replace(/^@/, '');
    return { valid: true, username, url: `https://www.instagram.com/${username}/` };
  }
  const norm = normalizeUrl(s);
  if (!norm) return { valid: false, username: null, url: null, error: 'Invalid Instagram URL format.' };
  try {
    const u = new URL(norm);
    if (!/(^|\.)instagram\.com$/i.test(u.hostname)) {
      return { valid: false, username: null, url: null, error: 'URL must be an instagram.com profile URL.' };
    }
    const seg = u.pathname.split('/').filter(Boolean)[0] || '';
    if (!seg || ['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'direct'].includes(seg.toLowerCase())) {
      return { valid: false, username: null, url: null, error: 'URL does not point to an Instagram profile.' };
    }
    const username = seg.replace(/^@/, '');
    return { valid: true, username, url: `https://www.instagram.com/${username}/` };
  } catch {
    return { valid: false, username: null, url: null, error: 'Invalid Instagram URL.' };
  }
}

export function validateLinkedInUrl(raw, expectedKind = 'any') {
  const s = String(raw || '').trim();
  if (!s || /^not\s*found$/i.test(s)) return { valid: false, url: null };
  const norm = normalizeUrl(s);
  if (!norm) return { valid: false, url: null, error: 'Invalid LinkedIn URL format.' };
  try {
    const u = new URL(norm);
    if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) {
      return { valid: false, url: null, error: 'URL must be a linkedin.com URL.' };
    }
    const pathLower = u.pathname.toLowerCase();
    if (expectedKind === 'company' && !pathLower.startsWith('/company/')) {
      return { valid: false, url: null, error: 'LinkedIn company URL must start with /company/.' };
    }
    if (expectedKind === 'person' && !pathLower.startsWith('/in/')) {
      return { valid: false, url: null, error: 'LinkedIn contact URL must start with /in/.' };
    }
    const cleanPath = u.pathname.replace(/\/+$/, '') + '/';
    return { valid: true, url: `https://www.linkedin.com${cleanPath}` };
  } catch {
    return { valid: false, url: null, error: 'Invalid LinkedIn URL.' };
  }
}

function detectTechStack(html, headers) {
  const tech = new Set();
  const h = String(html || '').toLowerCase();
  const poweredBy = String(headers?.get?.('x-powered-by') || '').toLowerCase();
  const server = String(headers?.get?.('server') || '').toLowerCase();

  if (h.includes('wp-content') || h.includes('wp-includes')) tech.add('WordPress');
  if (h.includes('cdn.shopify.com') || h.includes('shopify')) tech.add('Shopify');
  if (h.includes('wixstatic.com') || h.includes('wix.com')) tech.add('Wix');
  if (h.includes('squarespace.com') || h.includes('static1.squarespace')) tech.add('Squarespace');
  if (h.includes('__next') || h.includes('/_next/')) tech.add('Next.js');
  if (h.includes('__nuxt') || h.includes('/_nuxt/')) tech.add('Nuxt');
  if (h.includes('data-reactroot') || h.includes('react-dom')) tech.add('React');
  if (h.includes('ng-version') || h.includes('angular')) tech.add('Angular');
  if (h.includes('bootstrap')) tech.add('Bootstrap');
  if (h.includes('jquery')) tech.add('jQuery');
  if (h.includes('tailwind')) tech.add('Tailwind CSS');
  if (h.includes('webflow')) tech.add('Webflow');
  if (poweredBy.includes('php')) tech.add('PHP');
  if (poweredBy.includes('express')) tech.add('Express.js');
  if (server.includes('cloudflare')) tech.add('Cloudflare');
  if (server.includes('nginx')) tech.add('Nginx');

  return Array.from(tech);
}

function recommendEpinoServices(problems, techStack) {
  const services = new Set();
  const joined = problems.join(' ').toLowerCase();
  if (joined.includes('no website') || joined.includes('unreachable') || joined.includes('http error')) {
    services.add('Full-Stack Website Development');
    services.add('Frontend Development');
    services.add('Managed Server Deployment');
  }
  if (joined.includes('mobile') || joined.includes('viewport') || joined.includes('outdated') || joined.includes('wix') || joined.includes('jquery')) {
    services.add('Website Redesign');
    services.add('Frontend Development');
  }
  if (joined.includes('slow') || joined.includes('heavy') || joined.includes('large html') || joined.includes('render-blocking')) {
    services.add('Website Performance Improvements');
  }
  if (joined.includes('https') || joined.includes('ssl') || joined.includes('insecure')) {
    services.add('Managed Server Deployment');
    services.add('Docker-based Deployment');
  }
  if (joined.includes('contact form') || joined.includes('booking') || joined.includes('inquiry')) {
    services.add('Backend Development');
    services.add('Web Application Development');
  }
  if (services.size === 0) {
    if (techStack.includes('WordPress') || techStack.includes('Wix')) {
      services.add('Website Redesign');
    }
    services.add('Website Performance Improvements');
    services.add('Full-Stack Website Development');
  }
  return Array.from(services);
}

/**
 * Safely inspects a public website URL (no login bypass, no restricted scraping)
 * to gather publicly declared business contact info, social profile links,
 * detectable tech stack, and observable website improvement opportunities.
 */
export async function auditPublicWebsite(rawUrl) {
  const url = normalizeUrl(rawUrl);
  if (!url) {
    return {
      ok: false,
      error: 'Invalid or restricted URL provided.',
      url: null,
      problems: ['No valid website URL provided'],
      techStack: [],
      recommendedServices: ['Full-Stack Website Development', 'Managed Server Deployment'],
      emails: [],
      phones: [],
      instagramLinks: [],
      linkedinCompanyLinks: [],
      linkedinPersonLinks: [],
      summary: 'No valid public website URL was available to audit.',
      sources: [],
    };
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'EPINO-Solutions-Business-Audit/1.0 (+https://epino-solution.me/)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
      },
    });
    clearTimeout(timer);

    const loadTimeMs = Date.now() - startedAt;
    const finalUrl = response.url || url;
    const problems = [];

    if (finalUrl.startsWith('http://')) {
      problems.push('Site is served over insecure HTTP instead of HTTPS');
    }
    if (!response.ok) {
      problems.push(`Website returned HTTP ${response.status} (${response.statusText || 'Error'})`);
    }

    const contentType = String(response.headers.get('content-type') || '');
    const html = contentType.includes('text/html') ? (await response.text()).slice(0, 350000) : '';
    const techStack = detectTechStack(html, response.headers);

    if (html) {
      if (!/<meta[^>]+name=["']viewport["']/i.test(html)) {
        problems.push('Missing mobile viewport meta tag (likely not mobile-friendly)');
      }
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const pageTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 120) : '';
      if (!pageTitle) {
        problems.push('Missing HTML page <title> tag');
      }
      if (!/<meta[^>]+name=["']description["']/i.test(html)) {
        problems.push('Missing SEO meta description tag');
      }
      if (!/<form[\s>]/i.test(html)) {
        problems.push('No inquiry/contact form detected on homepage');
      }
      if (loadTimeMs > 3000) {
        problems.push(`Slow initial server response (${(loadTimeMs / 1000).toFixed(1)}s)`);
      }
      if (html.length > 250000) {
        problems.push('Heavy homepage HTML payload that may impact load speed');
      }
      if (techStack.includes('Wix')) {
        problems.push('Built on Wix template platform (limited custom scalability)');
      }
      if (techStack.includes('jQuery') && !techStack.includes('React') && !techStack.includes('Next.js')) {
        problems.push('Uses legacy jQuery-based frontend architecture');
      }

      // Extract publicly listed mailto: emails
      const emailSet = new Set();
      const mailtoMatches = html.matchAll(/mailto:([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/gi);
      for (const m of mailtoMatches) {
        const clean = m[1].toLowerCase().trim();
        if (isValidBusinessEmail(clean)) emailSet.add(clean);
      }

      // Extract publicly listed Instagram links
      const igSet = new Set();
      const igMatches = html.matchAll(/https?:\/\/(?:www\.)?instagram\.com\/([a-zA-Z0-9._]{1,30})\/?/gi);
      for (const m of igMatches) {
        const handle = m[1];
        if (!['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'direct', 'share'].includes(handle.toLowerCase())) {
          igSet.add(`https://www.instagram.com/${handle}/`);
        }
      }

      // Extract publicly listed LinkedIn links
      const liCompanySet = new Set();
      const liPersonSet = new Set();
      const liCompMatches = html.matchAll(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/company\/([a-zA-Z0-9\-_%]+)\/?/gi);
      for (const m of liCompMatches) {
        liCompanySet.add(`https://www.linkedin.com/company/${m[1]}/`);
      }
      const liPersonMatches = html.matchAll(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([a-zA-Z0-9\-_%]+)\/?/gi);
      for (const m of liPersonMatches) {
        liPersonSet.add(`https://www.linkedin.com/in/${m[1]}/`);
      }

      // Extract publicly listed tel: numbers
      const phoneSet = new Set();
      const telMatches = html.matchAll(/tel:([+\d\s\-().]{7,20})/gi);
      for (const m of telMatches) {
        phoneSet.add(m[1].trim());
      }

      const recommendedServices = recommendEpinoServices(problems, techStack);
      const summaryParts = [];
      if (pageTitle) summaryParts.push(`Title: "${pageTitle}"`);
      if (techStack.length > 0) summaryParts.push(`Tech: ${techStack.join(', ')}`);
      summaryParts.push(`Response: ${response.status} in ${loadTimeMs}ms`);
      summaryParts.push(
        problems.length > 0
          ? `${problems.length} observable opportunity area(s) identified.`
          : 'Site appears modern; potential performance/feature optimization opportunities.'
      );

      return {
        ok: true,
        url: finalUrl,
        httpStatus: response.status,
        loadTimeMs,
        pageTitle,
        techStack,
        problems,
        recommendedServices,
        emails: Array.from(emailSet).slice(0, 5),
        phones: Array.from(phoneSet).slice(0, 5),
        instagramLinks: Array.from(igSet).slice(0, 3),
        linkedinCompanyLinks: Array.from(liCompanySet).slice(0, 3),
        linkedinPersonLinks: Array.from(liPersonSet).slice(0, 3),
        summary: summaryParts.join(' | '),
        sources: [finalUrl],
      };
    }

    return {
      ok: response.ok,
      url: finalUrl,
      httpStatus: response.status,
      loadTimeMs,
      techStack,
      problems,
      recommendedServices: recommendEpinoServices(problems, techStack),
      emails: [],
      phones: [],
      instagramLinks: [],
      linkedinCompanyLinks: [],
      linkedinPersonLinks: [],
      summary: `Fetched ${finalUrl} (HTTP ${response.status}, non-HTML response).`,
      sources: [finalUrl],
    };
  } catch (err) {
    clearTimeout(timer);
    const reason = err?.name === 'AbortError' ? 'Website timed out after 9 seconds' : err?.message || 'Network failure';
    const problems = [`Website unreachable or failed to load (${reason})`];
    return {
      ok: false,
      url,
      error: reason,
      techStack: [],
      problems,
      recommendedServices: ['Full-Stack Website Development', 'Managed Server Deployment', 'Website Redesign'],
      emails: [],
      phones: [],
      instagramLinks: [],
      linkedinCompanyLinks: [],
      linkedinPersonLinks: [],
      summary: `Audit failed for ${url}: ${reason}`,
      sources: [url],
    };
  }
}

/**
 * Finds an existing client record using duplicate detection on:
 * domain, company name, business email, Instagram URL/username, LinkedIn URLs.
 */
export async function findDuplicateLead(db, candidate = {}) {
  const domain = extractDomain(candidate.official_website);
  const email = String(candidate.verified_email || '').trim().toLowerCase();
  const companyNorm = normalizeCompanyName(candidate.company_name);
  const igUrl = candidate.instagram_profile_url ? String(candidate.instagram_profile_url).trim().toLowerCase() : '';
  const liCompany = candidate.linkedin_company_url ? String(candidate.linkedin_company_url).trim().toLowerCase() : '';
  const liContact = candidate.linkedin_contact_url ? String(candidate.linkedin_contact_url).trim().toLowerCase() : '';

  if (email && isValidBusinessEmail(email)) {
    const r = await db.query(
      'SELECT * FROM epino_client_leads WHERE LOWER(verified_email) = LOWER($1) LIMIT 1',
      [email]
    );
    if (r.rows.length > 0) return { match: r.rows[0], matchedBy: 'email' };
  }

  if (igUrl) {
    const r = await db.query(
      'SELECT * FROM epino_client_leads WHERE LOWER(instagram_profile_url) = LOWER($1) LIMIT 1',
      [igUrl]
    );
    if (r.rows.length > 0) return { match: r.rows[0], matchedBy: 'instagram_url' };
  }

  if (liCompany) {
    const r = await db.query(
      'SELECT * FROM epino_client_leads WHERE LOWER(linkedin_company_url) = LOWER($1) LIMIT 1',
      [liCompany]
    );
    if (r.rows.length > 0) return { match: r.rows[0], matchedBy: 'linkedin_company_url' };
  }

  if (liContact) {
    const r = await db.query(
      'SELECT * FROM epino_client_leads WHERE LOWER(linkedin_contact_url) = LOWER($1) LIMIT 1',
      [liContact]
    );
    if (r.rows.length > 0) return { match: r.rows[0], matchedBy: 'linkedin_contact_url' };
  }

  if (domain) {
    const r = await db.query(
      `SELECT * FROM epino_client_leads WHERE official_website IS NOT NULL AND LOWER(official_website) LIKE $1 LIMIT 5`,
      [`%${domain}%`]
    );
    for (const row of r.rows) {
      if (extractDomain(row.official_website) === domain) {
        return { match: row, matchedBy: 'website_domain' };
      }
    }
  }

  if (companyNorm && companyNorm.length >= 3) {
    const r = await db.query(
      'SELECT * FROM epino_client_leads WHERE LOWER(company_name) = LOWER($1) LIMIT 1',
      [String(candidate.company_name || '').trim()]
    );
    if (r.rows.length > 0) return { match: r.rows[0], matchedBy: 'company_name' };
  }

  return { match: null, matchedBy: null };
}

/**
 * Safe upsert into existing `epino_client_leads` table.
 * Never overwrites existing populated client data with empty/unverified values.
 */
export async function saveOrUpdateResearchedLead(payload = {}) {
  await ensureSchemaAndSeed();
  const db = getPool();

  const companyName = String(payload.company_name || '').trim();
  if (!companyName) {
    return { ok: false, status: 400, error: 'Company name is required.' };
  }

  const igCheck = payload.instagram_profile_url || payload.instagram_username
    ? validateInstagramProfileUrl(payload.instagram_profile_url || payload.instagram_username)
    : { valid: false, username: null, url: null };
  if ((payload.instagram_profile_url || payload.instagram_username) && igCheck.error) {
    return { ok: false, status: 400, error: igCheck.error };
  }

  const liCompCheck = payload.linkedin_company_url
    ? validateLinkedInUrl(payload.linkedin_company_url, 'company')
    : { valid: false, url: null };
  if (payload.linkedin_company_url && liCompCheck.error) {
    return { ok: false, status: 400, error: liCompCheck.error };
  }

  const liPersonCheck = payload.linkedin_contact_url
    ? validateLinkedInUrl(payload.linkedin_contact_url, 'person')
    : { valid: false, url: null };
  if (payload.linkedin_contact_url && liPersonCheck.error) {
    return { ok: false, status: 400, error: liPersonCheck.error };
  }

  const normalizedWebsite = payload.official_website ? normalizeUrl(payload.official_website) : null;
  const emailClean = String(payload.verified_email || '').trim().toLowerCase();
  const validEmail = emailClean && isValidBusinessEmail(emailClean) ? emailClean : null;

  const techStack = Array.isArray(payload.website_tech_stack) ? payload.website_tech_stack : [];
  const problems = Array.isArray(payload.website_problems) ? payload.website_problems : [];
  const sources = Array.isArray(payload.research_sources) ? payload.research_sources : [];
  if (normalizedWebsite && !sources.includes(normalizedWebsite)) sources.push(normalizedWebsite);

  const candidate = {
    company_name: companyName,
    official_website: normalizedWebsite,
    verified_email: validEmail,
    instagram_profile_url: igCheck.valid ? igCheck.url : null,
    linkedin_company_url: liCompCheck.valid ? liCompCheck.url : null,
    linkedin_contact_url: liPersonCheck.valid ? liPersonCheck.url : null,
  };

  const { match: existing, matchedBy } = await findDuplicateLead(db, candidate);

  if (existing) {
    // Merge safely — never overwrite populated fields with null/empty/Not Found
    const pick = (nextVal, oldVal) => {
      const n = String(nextVal ?? '').trim();
      if (!n || /^not\s*(found|available|identified)$/i.test(n)) return oldVal;
      return n;
    };

    const mergedTech = Array.from(new Set([...(Array.isArray(existing.website_tech_stack) ? existing.website_tech_stack : []), ...techStack]));
    const mergedProblems = Array.from(new Set([...(Array.isArray(existing.website_problems) ? existing.website_problems : []), ...problems]));
    const mergedSources = Array.from(new Set([...(Array.isArray(existing.research_sources) ? existing.research_sources : []), ...sources]));

    const { rows } = await db.query(
      `
      UPDATE epino_client_leads SET
        business_category = $2,
        industry = $3,
        city = $4,
        country = $5,
        official_website = $6,
        verified_email = $7,
        public_phone = $8,
        instagram_username = $9,
        instagram_profile_url = $10::text,
        instagram_verification_status = CASE WHEN $10::text IS NOT NULL AND instagram_verification_status = 'Not Checked' THEN 'Public URL Found' ELSE instagram_verification_status END,
        linkedin_company_url = $11::text,
        linkedin_contact_url = $12::text,
        linkedin_verification_status = CASE WHEN ($11::text IS NOT NULL OR $12::text IS NOT NULL) AND linkedin_verification_status = 'Not Checked' THEN 'Public URL Found' ELSE linkedin_verification_status END,
        website_tech_stack = $13::jsonb,
        website_problems = $14::jsonb,
        technical_opportunity = $15,
        recommended_service = $16,
        potential_requirements = $17,
        research_summary = $18,
        research_sources = $19::jsonb,
        research_date = NOW(),
        lead_priority = COALESCE($20, lead_priority),
        updated_at = NOW()
      WHERE lead_id = $1
      RETURNING *
      `,
      [
        existing.lead_id,
        pick(payload.business_category, existing.business_category),
        pick(payload.industry || payload.business_category, existing.industry),
        pick(payload.city, existing.city),
        pick(payload.country, existing.country),
        pick(normalizedWebsite, existing.official_website),
        pick(validEmail, existing.verified_email),
        pick(payload.public_phone, existing.public_phone),
        pick(igCheck.username, existing.instagram_username),
        pick(igCheck.url, existing.instagram_profile_url),
        pick(liCompCheck.url, existing.linkedin_company_url),
        pick(liPersonCheck.url, existing.linkedin_contact_url),
        JSON.stringify(mergedTech),
        JSON.stringify(mergedProblems),
        pick(payload.technical_opportunity || problems.join('; '), existing.technical_opportunity),
        pick(payload.recommended_service, existing.recommended_service),
        pick(payload.potential_requirements, existing.potential_requirements),
        pick(payload.research_summary, existing.research_summary),
        JSON.stringify(mergedSources),
        payload.lead_priority || null,
      ]
    );

    await logEmailAudit(db, 'social_lead_merged', {
      leadId: existing.lead_id,
      details: { matchedBy, sources },
    });

    await db.query(
      `INSERT INTO epino_research_history (research_type, query_summary, target_url, lead_id, companies_found, records_updated, duplicates_skipped, sources, status)
       VALUES ('manual_or_audit', $1, $2, $3, 1, 1, 1, $4::jsonb, 'merged')`,
      [`Merged research into ${existing.company_name} (matched by ${matchedBy})`, normalizedWebsite, existing.lead_id, JSON.stringify(mergedSources)]
    );

    return { ok: true, action: 'updated', matchedBy, lead: rows[0] };
  }

  // Generate unique EPINO-SOC-* lead_id
  const nextSeq = `EPINO-SOC-${Date.now().toString(36).toUpperCase()}`;
  const score =
    (normalizedWebsite ? 20 : 10) +
    (validEmail ? 25 : 0) +
    (igCheck.valid ? 20 : 0) +
    (liCompCheck.valid || liPersonCheck.valid ? 20 : 0) +
    (problems.length > 0 ? 15 : 5);

  const priority = score >= 80 ? 'High Priority' : score >= 55 ? 'Medium Priority' : 'Research Required';

  const { rows } = await db.query(
    `
    INSERT INTO epino_client_leads (
      lead_id, company_name, business_category, industry, city, country,
      official_website, verified_email, public_phone, contact_source,
      verification_status, technical_opportunity, recommended_service,
      lead_score, lead_priority, instagram_username, instagram_profile_url,
      instagram_verification_status, linkedin_company_url, linkedin_contact_url,
      linkedin_verification_status, website_tech_stack, website_problems,
      potential_requirements, research_summary, research_sources, research_date,
      source_url, lead_quality, overall_client_status
    ) VALUES (
      $1,$2,$3,$4,$5,$6,
      $7,$8,$9,$10,
      $11,$12,$13,
      $14,$15,$16,$17,
      $18,$19,$20,
      $21,$22::jsonb,$23::jsonb,
      $24,$25,$26::jsonb,NOW(),
      $27,$28,'New Lead'
    )
    RETURNING *
    `,
    [
      nextSeq,
      companyName,
      payload.business_category || 'Local Business',
      payload.industry || payload.business_category || 'Local Business',
      payload.city || 'Not Found',
      payload.country || 'Not Found',
      normalizedWebsite || 'Not Found',
      validEmail || null,
      payload.public_phone || 'Not Found',
      sources[0] || 'Public Research',
      validEmail ? 'Partially Verified' : 'Unverified',
      payload.technical_opportunity || problems.join('; ') || 'Needs manual technical review',
      payload.recommended_service || 'Full-Stack Website Development',
      Math.min(100, score),
      payload.lead_priority || priority,
      igCheck.valid ? igCheck.username : 'Not Found',
      igCheck.valid ? igCheck.url : null,
      igCheck.valid ? 'Public URL Found' : 'Not Found',
      liCompCheck.valid ? liCompCheck.url : null,
      liPersonCheck.valid ? liPersonCheck.url : null,
      liCompCheck.valid || liPersonCheck.valid ? 'Public URL Found' : 'Not Found',
      JSON.stringify(techStack),
      JSON.stringify(problems),
      payload.potential_requirements || null,
      payload.research_summary || null,
      JSON.stringify(sources),
      normalizedWebsite || sources[0] || null,
      score >= 80 ? 'High' : score >= 55 ? 'Medium' : 'Standard',
    ]
  );

  await logEmailAudit(db, 'social_lead_created', {
    leadId: nextSeq,
    details: { companyName, sources },
  });

  await db.query(
    `INSERT INTO epino_research_history (research_type, query_summary, target_url, lead_id, companies_found, records_created, sources, status)
     VALUES ('manual_or_audit', $1, $2, $3, 1, 1, $4::jsonb, 'created')`,
    [`Created lead ${companyName}`, normalizedWebsite, nextSeq, JSON.stringify(sources)]
  );

  return { ok: true, action: 'created', lead: rows[0] };
}
