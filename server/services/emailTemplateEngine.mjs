export const EMAIL_TEMPLATES = [
  {
    id: 'website_development',
    name: 'Template 1: Website Development',
    description: 'For businesses without an official standalone website.',
  },
  {
    id: 'website_redesign',
    name: 'Template 2: Website Redesign',
    description: 'For businesses with outdated, slow, SSL-broken, or non-responsive websites.',
  },
  {
    id: 'full_stack_development',
    name: 'Template 3: Full-Stack Development',
    description: 'For companies needing custom web portals, APIs, databases, or order/RFQ systems.',
  },
  {
    id: 'business_automation',
    name: 'Template 4: Business Automation',
    description: 'For companies with manual booking, scheduling, or operational workflows.',
  },
  {
    id: 'startup_partnership',
    name: 'Template 5: Startup Partnership',
    description: 'For startups and founder-led ventures exploring MVP or product collaboration.',
  },
  {
    id: 'long_term_partnership',
    name: 'Template 6: Long-Term Development Partnership',
    description: 'For companies needing ongoing maintenance, deployment, and technical support.',
  },
  {
    id: 'follow_up',
    name: 'Template 7: Follow-Up Email',
    description: 'Context-aware polite follow-up referencing a prior unanswered outreach thread.',
  },
];

function cleanGreetingName(lead) {
  const raw = String(lead.decision_maker_name || '').trim();
  if (
    !raw ||
    raw.toLowerCase().includes('not identified') ||
    raw.toLowerCase().includes('not listed')
  ) {
    return `${lead.company_name} team`;
  }
  return raw.split('(')[0].split('&')[0].trim();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function recommendTemplateForLead(lead) {
  const web = String(lead.official_website || '').trim().toLowerCase();
  const opp = `${lead.technical_opportunity || ''} ${lead.notes || ''}`.toLowerCase();
  const svc = String(lead.recommended_service || '').toLowerCase();

  if (!web || web === 'not available' || opp.includes('no standalone website')) {
    return 'website_development';
  }
  if (lead.is_startup && (opp.includes('dashboard') || opp.includes('mvp') || opp.includes('robotics') || opp.includes('automation'))) {
    return 'startup_partnership';
  }
  if (
    opp.includes('ssl') ||
    opp.includes('timeout') ||
    opp.includes('timed out') ||
    opp.includes('viewport') ||
    opp.includes('vp:no') ||
    opp.includes('mobile-friendly') ||
    opp.includes('outdated') ||
    opp.includes('no title') ||
    opp.includes('http://') ||
    opp.includes('broken') ||
    opp.includes('slow')
  ) {
    return 'website_redesign';
  }
  if (opp.includes('booking') || opp.includes('slot') || opp.includes('schedule') || opp.includes('automation')) {
    return 'business_automation';
  }
  if (svc.includes('full-stack') || opp.includes('portal') || opp.includes('database') || opp.includes('rfq')) {
    return 'full_stack_development';
  }
  return 'long_term_partnership';
}

function getProfessionContext(lead) {
  const hay = `${lead.industry || ''} ${lead.business_category || ''}`.toLowerCase();
  if (hay.includes('manufactur') || hay.includes('engineering')) {
    return 'For engineering and manufacturing firms, B2B buyers and procurement teams expect fast mobile access, clear technical capabilities, and frictionless RFQ submission.';
  }
  if (hay.includes('printing') || hay.includes('signage') || hay.includes('packaging')) {
    return 'For printing, signage, and packaging businesses, commercial clients often look for quick specification estimates, artwork file uploads, and fast-loading project galleries.';
  }
  if (hay.includes('accounting') || hay.includes('finance') || hay.includes('consulting')) {
    return 'For accounting and corporate advisory practices, a credible web presence paired with structured client onboarding or document-intake workflows saves partner and admin time.';
  }
  if (hay.includes('health') || hay.includes('physio') || hay.includes('clinic') || hay.includes('dental')) {
    return 'For clinics and physiotherapy practices, reliable site uptime, mobile accessibility, and straightforward online appointment booking directly impact patient bookings.';
  }
  if (hay.includes('education') || hay.includes('tuition') || hay.includes('coaching')) {
    return 'For tuition and enrichment centres, parents rely on fast mobile pages, clear timetable visibility, and simple trial-class registration forms.';
  }
  if (hay.includes('fitness') || hay.includes('wellness') || hay.includes('studio')) {
    return 'For boutique fitness and pilates studios, seamless class schedule discovery and direct trial/membership booking help reduce reliance on manual messaging.';
  }
  if (hay.includes('construction') || hay.includes('interior') || hay.includes('real estate')) {
    return 'For interior design, flooring, and construction firms, fast visual portfolios, working enquiry channels, and transparent client milestone portals build strong homeowner and commercial trust.';
  }
  if (hay.includes('wholesale') || hay.includes('import') || hay.includes('export') || hay.includes('food') || hay.includes('bakery') || hay.includes('restaurant')) {
    return 'For food, hospitality, and wholesale businesses, fast product/menu pages and streamlined ordering, delivery-slot, or B2B reorder portals reduce manual order handling.';
  }
  if (hay.includes('robotics') || hay.includes('software') || hay.includes('it') || hay.includes('automation')) {
    return 'For technology and automation teams, a sharp, responsive web interface and reliable client/support portals reinforce technical credibility with enterprise buyers.';
  }
  if (hay.includes('tailor') || hay.includes('textile') || hay.includes('garment')) {
    return 'For bespoke tailoring and garment studios, clean appointment scheduling and persistent customer fitting/order tracking elevate the client experience.';
  }
  if (hay.includes('marketing') || hay.includes('advertising') || hay.includes('media') || hay.includes('production')) {
    return 'For creative, media, and marketing agencies, a fast, responsive showcase paired with reliable client portals and lead-capture workflows reflects the quality of your campaigns.';
  }
  if (hay.includes('pet') || hay.includes('vet')) {
    return 'For pet care and veterinary studios, fast mobile pages and seamless appointment or grooming-slot booking make it easy for pet owners to book and return.';
  }
  if (hay.includes('retail') || hay.includes('e-commerce') || hay.includes('florist')) {
    return 'For retail and e-commerce brands, fast page loads, reliable checkout flows, and delivery-slot scheduling directly improve conversion rates.';
  }
  if (hay.includes('logistics') || hay.includes('transport') || hay.includes('automotive')) {
    return 'For transport, logistics, and automotive service operators, fast-loading service pages and instant booking or charter quote forms capture urgent customer requests.';
  }
  return `For businesses in ${lead.industry || 'your sector'}, a dependable, fast web platform helps turn visitors into qualified enquiries.`;
}

export function generatePersonalizedEmail(lead, requestedTemplateId = null, options = {}) {
  const templateId = requestedTemplateId || recommendTemplateForLead(lead);
  const greetingName = cleanGreetingName(lead);
  const company = String(lead.company_name || '').trim();
  const city = [lead.city, lead.country].filter(Boolean).join(', ') || 'your region';
  const industry = lead.industry || 'your industry';
  const website = lead.official_website && lead.official_website !== 'Not Available' ? lead.official_website : null;
  const observation = String(lead.technical_opportunity || '').trim() || `your digital presence in ${industry}`;
  const service = String(lead.recommended_service || 'Frontend, Backend, and Full-Stack Web Development').trim();
  const professionLine = getProfessionContext(lead);

  let subject = '';
  let bodyIntro = '';
  let bodyPitch = '';

  switch (templateId) {
    case 'website_development':
      subject = `Building an official web presence for ${company}`;
      bodyIntro = `While researching ${industry} businesses in ${city}, I came across ${company} and noticed you currently connect with customers primarily through directories and social channels rather than a dedicated website.`;
      bodyPitch = `At EPINO Solutions, we build clean, fast business websites with mobile-responsive layouts, enquiry forms, and managed server or Docker deployment so local customers can easily find your services and reach out directly.`;
      break;

    case 'website_redesign':
      subject = `Quick technical note for ${company}`;
      bodyIntro = `While reviewing ${industry} firms in ${city}, we reviewed ${company}${website ? ` (${website})` : ''} and noticed a concrete technical issue: ${observation}.`;
      bodyPitch = `At EPINO Solutions, we specialize in ${service}, including modern responsive UI redesigns, performance optimization, HTTPS/SSL fixes, and managed server or Docker deployment so prospective clients experience a fast, dependable site.`;
      break;

    case 'full_stack_development':
      subject = `Custom web portal & full-stack support for ${company}`;
      bodyIntro = `We came across ${company} while researching ${industry} organizations in ${city}. Given your service scope, we noticed an opportunity around: ${observation}.`;
      bodyPitch = `EPINO Solutions focuses on ${service} — building REST APIs, database-backed client portals, RFQ/quotation workflows, and admin dashboards backed by containerized or managed deployment.`;
      break;

    case 'business_automation':
      subject = `Streamlining online enquiries and bookings for ${company}`;
      bodyIntro = `While researching ${industry} providers in ${city}, we reviewed ${company}${website ? ` (${website})` : ''} and noted an opportunity to streamline customer intake: ${observation}.`;
      bodyPitch = `At EPINO Solutions, we develop custom booking platforms, operational dashboards, and automated enquiry/order workflows tailored to how your team works—helping reduce manual follow-up.`;
      break;

    case 'startup_partnership':
      subject = `Technical collaboration & web engineering for ${company}`;
      bodyIntro = `We noticed ${company}'s work in ${industry} in ${city}${website ? ` (${website})` : ''} and observed a specific technical area that may be worth exploring: ${observation}.`;
      bodyPitch = `EPINO Solutions partners with founder-led teams on frontend interfaces, backend APIs, customer dashboards, and Docker/cloud deployment when extra engineering bandwidth is helpful.`;
      break;

    case 'long_term_partnership':
      subject = `Ongoing web development & maintenance support for ${company}`;
      bodyIntro = `While researching ${industry} companies in ${city}, we reviewed ${company}${website ? ` (${website})` : ''} and noted: ${observation}.`;
      bodyPitch = `EPINO Solutions provides ongoing ${service}, including performance tuning, bug fixes, feature enhancements, database maintenance, and reliable managed hosting.`;
      break;

    case 'follow_up': {
      const priorSubject = options.priorSubject || `Quick technical note for ${company}`;
      const stage = Number(options.followUpStage || 1);
      subject = priorSubject.toLowerCase().startsWith('re:') ? priorSubject : `Re: ${priorSubject}`;
      if (stage === 1) {
        bodyIntro = `I wanted to follow up briefly on my earlier note regarding ${company} (${observation}).`;
        bodyPitch = `If improving your website speed, enquiry workflow, or hosting reliability is on your roadmap this quarter, I would be happy to share a concise, practical breakdown of what we noticed—no obligation.`;
      } else if (stage === 2) {
        bodyIntro = `Checking in one more time regarding ${company} in ${city}.`;
        bodyPitch = `We help businesses with ${service} and Docker/managed deployments. If another person on your team handles website or technical updates, feel free to point me in their direction.`;
      } else {
        bodyIntro = `Sending a final brief follow-up regarding ${company}.`;
        bodyPitch = `I will not crowd your inbox further if now is not the right time. Whenever ${company} needs support with web development, portals, or maintenance, our contact details are below.`;
      }
      break;
    }

    default:
      return generatePersonalizedEmail(lead, 'website_redesign', options);
  }

  const bodyText = [
    `Hi ${greetingName},`,
    '',
    bodyIntro,
    '',
    professionLine,
    '',
    bodyPitch,
    '',
    'You can learn more about EPINO Solutions here:',
    'Website: https://epino-solution.me/',
    'Email: epinosolutions@gmail.com',
    'Instagram: https://www.instagram.com/epinosolutions/',
    '',
    'Would you be open to a brief 15-minute call or email reply to discuss whether this is relevant for your team?',
    '',
    'Best regards,',
    'EPINO Solutions',
    'https://epino-solution.me/',
    '',
    '---',
    'If you prefer not to receive future emails from EPINO Solutions, simply reply with "Unsubscribe" or "Stop" and we will immediately remove your address.',
  ].join('\n');

  const paragraphs = bodyText
    .split('\n\n')
    .map((block) => `<p style="margin:0 0 12px 0;line-height:1.55;">${escapeHtml(block).replace(/\n/g, '<br />')}</p>`)
    .join('');

  const bodyHtml = `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;color:#17233D;max-width:640px;">${paragraphs}</div>`;

  const qualityWarnings = [];
  if (/\[[^\]]+\]|\{\{[^}]+\}\}/.test(bodyText)) {
    qualityWarnings.push('Unresolved template placeholder detected.');
  }
  if (!subject.trim() || subject.length < 10) {
    qualityWarnings.push('Subject line is too short.');
  }

  return {
    templateId,
    subject,
    bodyText,
    bodyHtml,
    qualityWarnings,
  };
}
