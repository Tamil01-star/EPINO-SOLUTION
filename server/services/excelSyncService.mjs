import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { ensureSchemaAndSeed, getPool } from '../db.mjs';
import { logEmailAudit } from '../emailSchema.mjs';
import { isValidBusinessEmail } from './leadQualificationService.mjs';

export function resolveWorkbookPath(customPath) {
  if (customPath) return path.resolve(customPath);
  if (process.env.EXCEL_WORKBOOK_PATH) return path.resolve(process.env.EXCEL_WORKBOOK_PATH);
  const candidates = [
    'E:\\Startup\\Client\\customer details_overall.xlsx',
    'E:\\Startup\\Client\\customer_details_all.xlsx',
    'E:\\Startup\\Client\\customer_details.xlsx',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return path.resolve(c);
  }
  return path.resolve(candidates[0]);
}

function cellText(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if (val.text) return String(val.text).trim();
    if (val.result !== undefined) return String(val.result).trim();
    if (Array.isArray(val.richText)) return val.richText.map((r) => r.text).join('').trim();
  }
  return String(val).trim();
}

export async function importLeadsFromExcel(fileInput = null) {
  await ensureSchemaAndSeed();
  const db = getPool();

  const workbook = new ExcelJS.Workbook();
  let sourceLabel = 'Uploaded Workbook';

  if (Buffer.isBuffer(fileInput)) {
    await workbook.xlsx.load(fileInput);
  } else {
    const filePath = resolveWorkbookPath(fileInput);
    if (!fs.existsSync(filePath)) {
      return { ok: false, status: 404, error: `Excel workbook not found at ${filePath}` };
    }
    sourceLabel = filePath;
    await workbook.xlsx.readFile(filePath);
  }

  const wsMaster = workbook.getWorksheet('Master Leads');
  const wsCustomers = workbook.getWorksheet('Customers');
  const wsTech = workbook.getWorksheet('Technical Analysis');
  const wsDM = workbook.getWorksheet('Decision Makers');
  const wsStartups = workbook.getWorksheet('Startup Leads');

  const techMap = new Map();
  if (wsTech) {
    wsTech.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const lid = cellText(row.getCell(1).value);
      if (lid) {
        techMap.set(lid, {
          techProblem: cellText(row.getCell(11).value),
          devReq: cellText(row.getCell(12).value),
        });
      }
    });
  }

  const dmRoleMap = new Map();
  if (wsDM) {
    wsDM.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const lid = cellText(row.getCell(1).value);
      if (lid) {
        dmRoleMap.set(lid, {
          role: cellText(row.getCell(5).value) || cellText(row.getCell(4).value) || 'Not Available',
          source: cellText(row.getCell(10).value),
          verif: cellText(row.getCell(11).value),
        });
      }
    });
  }

  const startupIds = new Set();
  if (wsStartups) {
    wsStartups.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const lid = cellText(row.getCell(1).value);
      if (lid) startupIds.add(lid);
    });
  }

  const records = [];
  if (wsMaster) {
    wsMaster.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const leadId = cellText(row.getCell(1).value);
      const company = cellText(row.getCell(3).value);
      if (!leadId || !company) return;

      const tech = techMap.get(leadId);
      const dm = dmRoleMap.get(leadId);
      const emailRaw = cellText(row.getCell(13).value);
      const email = isValidBusinessEmail(emailRaw) ? emailRaw.toLowerCase() : null;
      const scoreVal = Number(cellText(row.getCell(19).value)) || 0;

      records.push({
        leadId,
        company,
        category: cellText(row.getCell(4).value),
        industry: cellText(row.getCell(5).value),
        city: cellText(row.getCell(6).value),
        stateRegion: cellText(row.getCell(7).value),
        country: cellText(row.getCell(8).value),
        address: cellText(row.getCell(9).value),
        website: cellText(row.getCell(10).value),
        dmName: cellText(row.getCell(12).value) || 'Not Identified',
        dmRole: dm?.role || 'Not Available',
        email,
        phone: cellText(row.getCell(14).value),
        whatsappStatus: cellText(row.getCell(15).value) || 'Not Verified',
        contactSource: dm?.source || cellText(row.getCell(22).value),
        verificationStatus: cellText(row.getCell(23).value) || 'Unverified',
        technicalOpportunity: tech?.techProblem || cellText(row.getCell(16).value) || cellText(row.getCell(24).value),
        recommendedService: cellText(row.getCell(17).value),
        leadScore: scoreVal,
        leadPriority: cellText(row.getCell(20).value) || 'Research Required',
        isStartup: startupIds.has(leadId),
        sourceUrl: cellText(row.getCell(22).value),
        notes: cellText(row.getCell(24).value),
      });
    });
  } else if (wsCustomers) {
    wsCustomers.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const leadId = cellText(row.getCell(1).value);
      const company = cellText(row.getCell(4).value);
      if (!leadId || !company) return;
      const emailRaw = cellText(row.getCell(5).value);
      const email = isValidBusinessEmail(emailRaw) ? emailRaw.toLowerCase() : null;
      records.push({
        leadId,
        company,
        category: cellText(row.getCell(10).value),
        industry: 'General B2B',
        city: cellText(row.getCell(7).value),
        stateRegion: '',
        country: cellText(row.getCell(7).value),
        address: cellText(row.getCell(7).value),
        website: cellText(row.getCell(9).value),
        dmName: cellText(row.getCell(3).value) || 'Not Identified',
        dmRole: 'Not Available',
        email,
        phone: cellText(row.getCell(6).value),
        whatsappStatus: 'Not Verified',
        contactSource: cellText(row.getCell(8).value),
        verificationStatus: email ? 'Verified' : 'Not Available',
        technicalOpportunity: cellText(row.getCell(11).value),
        recommendedService: cellText(row.getCell(10).value),
        leadScore: 70,
        leadPriority: 'Medium Priority',
        isStartup: false,
        sourceUrl: cellText(row.getCell(9).value),
        notes: cellText(row.getCell(17).value),
      });
    });
  }

  if (records.length === 0) {
    return { ok: true, status: 200, sourceLabel, totalParsed: 0, inserted: 0, updated: 0 };
  }

  // Batch upsert in a single SQL query via unnest for fast remote Neon PostgreSQL performance
  const res = await db.query(
    `
    INSERT INTO epino_client_leads (
      lead_id, company_name, business_category, industry, city, state_region,
      country, business_address, official_website, decision_maker_name, decision_maker_role,
      verified_email, public_phone, whatsapp_status, contact_source, verification_status,
      technical_opportunity, recommended_service, lead_score, lead_priority,
      is_startup, source_url, notes
    )
    SELECT * FROM unnest(
      $1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[],
      $7::text[], $8::text[], $9::text[], $10::text[], $11::text[],
      $12::text[], $13::text[], $14::text[], $15::text[], $16::text[],
      $17::text[], $18::text[], $19::int[], $20::text[],
      $21::boolean[], $22::text[], $23::text[]
    )
    ON CONFLICT (lead_id) DO UPDATE SET
      company_name = EXCLUDED.company_name,
      industry = EXCLUDED.industry,
      city = EXCLUDED.city,
      official_website = COALESCE(NULLIF(EXCLUDED.official_website, ''), epino_client_leads.official_website),
      verified_email = COALESCE(epino_client_leads.verified_email, EXCLUDED.verified_email),
      lead_score = CASE WHEN epino_client_leads.lead_score = 0 THEN EXCLUDED.lead_score ELSE epino_client_leads.lead_score END,
      lead_priority = EXCLUDED.lead_priority,
      technical_opportunity = COALESCE(NULLIF(EXCLUDED.technical_opportunity, ''), epino_client_leads.technical_opportunity),
      updated_at = NOW()
    RETURNING (xmax = 0) AS was_inserted
    `,
    [
      records.map((r) => r.leadId),
      records.map((r) => r.company),
      records.map((r) => r.category),
      records.map((r) => r.industry),
      records.map((r) => r.city),
      records.map((r) => r.stateRegion),
      records.map((r) => r.country),
      records.map((r) => r.address),
      records.map((r) => r.website),
      records.map((r) => r.dmName),
      records.map((r) => r.dmRole),
      records.map((r) => r.email),
      records.map((r) => r.phone),
      records.map((r) => r.whatsappStatus),
      records.map((r) => r.contactSource),
      records.map((r) => r.verificationStatus),
      records.map((r) => r.technicalOpportunity),
      records.map((r) => r.recommendedService),
      records.map((r) => r.leadScore),
      records.map((r) => r.leadPriority),
      records.map((r) => r.isStartup),
      records.map((r) => r.sourceUrl),
      records.map((r) => r.notes),
    ]
  );

  const inserted = res.rows.filter((x) => x.was_inserted).length;
  const updated = res.rows.length - inserted;

  await logEmailAudit(db, 'excel_leads_imported', {
    details: { sourceLabel, totalParsed: records.length, inserted, updated },
  });

  return { ok: true, status: 200, sourceLabel, totalParsed: records.length, inserted, updated };
}

export async function syncStateToExcelWorkbook(targetPathInput = null, { writeToDisk = true } = {}) {
  await ensureSchemaAndSeed();
  const db = getPool();
  const filePath = resolveWorkbookPath(targetPathInput);

  const workbook = new ExcelJS.Workbook();
  if (fs.existsSync(filePath)) {
    await workbook.xlsx.readFile(filePath);
  }

  const leadsRes = await db.query('SELECT * FROM epino_client_leads ORDER BY lead_id ASC');
  const histRes = await db.query('SELECT * FROM epino_email_history ORDER BY created_at DESC');

  const leadMap = new Map(leadsRes.rows.map((l) => [l.lead_id, l]));

  // Update Outreach Tracker sheet cleanly while preserving original columns A..K and extending Phase 10 columns
  let wsOut = workbook.getWorksheet('Outreach Tracker');
  if (!wsOut) {
    wsOut = workbook.addWorksheet('Outreach Tracker');
    wsOut.addRow(['Lead ID', 'Company Name', 'Recommended Style', 'Suggested Platform', 'Email / Message Ready', 'Personalized First Message', 'Outreach Status', 'Date Sent', 'Response', 'Next Follow-up Date', 'Human Approval Required']);
  }

  const PHASE10_HEADERS = [
    'Email Status',
    'Email Verification',
    'Last Email Date',
    'Email Subject',
    'Gmail Message ID',
    'Gmail Thread ID',
    'Follow-Up Date',
    'Follow-Up Count',
    'Response Status',
    'Client Interest',
    'Last Communication',
    'Next Action',
    'Opt-Out Status',
  ];

  const headerRow = wsOut.getRow(1);
  const existingHeaderMap = new Map();
  headerRow.eachCell((cell, colNumber) => {
    existingHeaderMap.set(cellText(cell.value), colNumber);
  });

  for (const h of PHASE10_HEADERS) {
    if (!existingHeaderMap.has(h)) {
      const nextCol = headerRow.cellCount + 1;
      const c = headerRow.getCell(nextCol);
      c.value = h;
      c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17233D' } };
      existingHeaderMap.set(h, nextCol);
    }
  }

  wsOut.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const lid = cellText(row.getCell(1).value);
    const l = leadMap.get(lid);
    if (!l) return;

    row.getCell(7).value = l.outreach_status;
    if (l.last_email_date) row.getCell(8).value = new Date(l.last_email_date).toISOString().slice(0, 10);
    if (l.response_status && l.response_status !== 'None') row.getCell(9).value = l.response_status;
    if (l.follow_up_date) row.getCell(10).value = new Date(l.follow_up_date).toISOString().slice(0, 10);

    const setCol = (name, val) => {
      const idx = existingHeaderMap.get(name);
      if (idx) row.getCell(idx).value = val;
    };

    setCol('Email Status', l.email_status || 'Not Generated');
    setCol('Email Verification', l.verification_status || 'Unverified');
    setCol('Last Email Date', l.last_email_date ? new Date(l.last_email_date).toISOString().slice(0, 10) : '');
    setCol('Email Subject', l.last_email_subject || '');
    setCol('Gmail Message ID', l.gmail_message_id || '');
    setCol('Gmail Thread ID', l.gmail_thread_id || '');
    setCol('Follow-Up Date', l.follow_up_date ? new Date(l.follow_up_date).toISOString().slice(0, 10) : '');
    setCol('Follow-Up Count', Number(l.follow_up_count || 0));
    setCol('Response Status', l.response_status || 'None');
    setCol('Client Interest', l.client_interest || 'Unknown');
    setCol('Last Communication', l.last_communication_at ? new Date(l.last_communication_at).toISOString() : '');
    setCol('Next Action', l.next_action || '');
    setCol('Opt-Out Status', l.opt_out_status ? 'Opted Out' : 'Active');
  });

  // Maintain dedicated Email History sheet
  const existingHist = workbook.getWorksheet('Email History');
  if (existingHist) workbook.removeWorksheet(existingHist.id);
  const wsHist = workbook.addWorksheet('Email History');
  wsHist.addRow([
    'Lead ID',
    'Company Name',
    'Recipient',
    'Communication Date',
    'Communication Type',
    'Subject',
    'Status',
    'Gmail Message ID',
    'Response',
    'Next Follow-Up',
  ]);
  wsHist.getRow(1).eachCell((c) => {
    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17233D' } };
  });

  for (const h of histRes.rows) {
    wsHist.addRow([
      h.lead_id || 'Unmatched',
      h.company_name || '',
      h.recipient_email,
      h.created_at ? new Date(h.created_at).toISOString() : '',
      h.communication_type,
      h.subject,
      h.status,
      h.gmail_message_id || '',
      h.response_category || '',
      h.next_follow_up_date ? new Date(h.next_follow_up_date).toISOString().slice(0, 10) : '',
    ]);
  }
  wsHist.views = [{ state: 'frozen', ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  if (writeToDisk) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    await workbook.xlsx.writeFile(filePath);
  }

  await logEmailAudit(db, 'excel_synced', {
    details: { filePath, leadsSynced: leadsRes.rows.length, historyRows: histRes.rows.length, writeToDisk },
  });

  return {
    ok: true,
    filePath,
    buffer,
    leadsSynced: leadsRes.rows.length,
    historyRows: histRes.rows.length,
  };
}
