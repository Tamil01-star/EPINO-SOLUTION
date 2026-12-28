import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  Inbox,
  Link2,
  Mail,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  StopCircle,
  Trash2,
  Upload,
  UserX,
  XCircle,
} from 'lucide-react';
import { getAdminSessionToken } from '../../utils/adminAuth';

interface GmailStatus {
  oauthConfigured: boolean;
  missingEnvVars: string[];
  redirectUri: string;
  expectedAccount: string;
  encryptionKeyConfigured: boolean;
  requestedScopes: string[];
  status: string;
  connectedEmail: string | null;
  accountVerified: boolean;
  apiStatus: string;
  lastSyncAt: string | null;
  lastEmailSentAt: string | null;
  lastError: string | null;
}

interface ClientLead {
  id: number;
  lead_id: string;
  company_name: string;
  industry: string | null;
  city: string | null;
  country: string | null;
  official_website: string | null;
  decision_maker_name: string | null;
  decision_maker_role: string | null;
  verified_email: string | null;
  verification_status: string;
  technical_opportunity: string | null;
  recommended_service: string | null;
  lead_score: number;
  lead_priority: string;
  outreach_status: string;
  email_status: string;
  response_status: string;
  client_interest: string;
  follow_up_date: string | null;
  follow_up_count: number;
  opt_out_status: boolean;
  eligibility?: {
    eligible: boolean;
    reasons: string[];
  };
}

interface QueueItem {
  id: number;
  lead_id: string;
  company_name: string;
  recipient_email: string;
  subject: string;
  body_text: string;
  template_id: string;
  lead_score: number;
  email_verification_status: string;
  sending_mode: string;
  approval_status: string;
  sending_status: string;
  gmail_message_id: string | null;
  gmail_thread_id: string | null;
  last_error: string | null;
  is_follow_up: boolean;
  follow_up_stage: number;
  sent_at: string | null;
  created_at: string;
}

interface EmailHistoryRow {
  id: number;
  lead_id: string | null;
  company_name: string | null;
  recipient_email: string;
  direction: string;
  communication_type: string;
  subject: string;
  body_snippet: string | null;
  status: string;
  gmail_message_id: string | null;
  response_category: string | null;
  suggested_reply: string | null;
  created_at: string;
}

interface SuppressionRow {
  id: number;
  email: string;
  reason: string;
  lead_id: string | null;
  created_at: string;
}

interface AuditLogRow {
  id: number;
  event_type: string;
  actor: string;
  lead_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

interface AutomationSettings {
  sending_mode: 'manual' | 'approval' | 'auto';
  auto_send_enabled: boolean;
  auto_send_paused: boolean;
  pause_reason: string | null;
  auto_min_score: number;
  daily_limit: number;
  hourly_limit: number;
  followup_1_days: number;
  followup_2_days: number;
  followup_3_days: number;
}

interface EmailAnalytics {
  summary: {
    totalLeads: number;
    totalQualifiedLeads: number;
    totalEmailsGenerated: number;
    totalAwaitingApproval: number;
    totalEmailsSent: number;
    totalFailedEmails: number;
    totalBouncedEmails: number;
    totalClientReplies: number;
    interestedClients: number;
    notInterestedClients: number;
    meetingsRequested: number;
    followUpsPending: number;
    optOutCount: number;
    responseRatePct: number;
    conversionRatePct: number;
    sentToday: number;
    sentLastHour: number;
  };
  cityBreakdown: Array<{ city: string; leads: number; sent: number; interested: number }>;
  industryBreakdown: Array<{ industry: string; leads: number; sent: number; interested: number }>;
  templateBreakdown: Array<{ template_id: string; total: number; sent: number; replied: number }>;
}

interface TemplateDef {
  id: string;
  name: string;
  description: string;
}

export const GmailAutomationPanel: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [subTab, setSubTab] = useState<'leads' | 'queue' | 'replies' | 'analytics'>('leads');
  const [loading, setLoading] = useState(false);
  const [gmailStatus, setGmailStatus] = useState<GmailStatus | null>(null);
  const [leads, setLeads] = useState<ClientLead[]>([]);
  const [workbookPath, setWorkbookPath] = useState('');
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [history, setHistory] = useState<EmailHistoryRow[]>([]);
  const [suppressionList, setSuppressionList] = useState<SuppressionRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [settings, setSettings] = useState<AutomationSettings | null>(null);
  const [analytics, setAnalytics] = useState<EmailAnalytics | null>(null);
  const [templates, setTemplates] = useState<TemplateDef[]>([]);

  const [cityFilter, setCityFilter] = useState('all');
  const [industryFilter, setIndustryFilter] = useState('all');
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [selectedTemplates, setSelectedTemplates] = useState<Record<string, string>>({});

  const [editingQueue, setEditingQueue] = useState<QueueItem | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');

  const [testSendOpen, setTestSendOpen] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [testSubject, setTestSubject] = useState('[EPINO Test] Gmail OAuth Verification');
  const [testBody, setTestBody] = useState(
    'Hello,\n\nThis is a manual test email sent via the EPINO Client Intelligence System using the official Gmail API.\n\nBest regards,\nEPINO Solutions'
  );
  const [optOutInput, setOptOutInput] = useState('');

  const authedFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const token = getAdminSessionToken() || '';
    return fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': token,
        ...(init.headers || {}),
      },
    });
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [stRes, leadsRes, queueRes, histRes, setRes, anaRes, tplRes] = await Promise.all([
        authedFetch('/api/gmail/status'),
        authedFetch('/api/email-automation/leads'),
        authedFetch('/api/email-automation/queue'),
        authedFetch('/api/email-automation/history'),
        authedFetch('/api/email-automation/settings'),
        authedFetch('/api/email-automation/analytics'),
        authedFetch('/api/email-automation/templates'),
      ]);

      if (stRes.ok) setGmailStatus((await stRes.json()) as GmailStatus);
      if (leadsRes.ok) {
        const d = (await leadsRes.json()) as { leads: ClientLead[]; workbookPath: string };
        setLeads(d.leads || []);
        setWorkbookPath(d.workbookPath || '');
      }
      if (queueRes.ok) {
        const d = (await queueRes.json()) as { queue: QueueItem[] };
        setQueue(d.queue || []);
      }
      if (histRes.ok) {
        const d = (await histRes.json()) as {
          history: EmailHistoryRow[];
          suppressionList: SuppressionRow[];
          auditLogs: AuditLogRow[];
        };
        setHistory(d.history || []);
        setSuppressionList(d.suppressionList || []);
        setAuditLogs(d.auditLogs || []);
      }
      if (setRes.ok) {
        const d = (await setRes.json()) as { settings: AutomationSettings };
        setSettings(d.settings);
      }
      if (anaRes.ok) setAnalytics((await anaRes.json()) as EmailAnalytics);
      if (tplRes.ok) {
        const d = (await tplRes.json()) as { templates: TemplateDef[] };
        setTemplates(d.templates || []);
      }
    } finally {
      setLoading(false);
    }
  }, [authedFetch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const cities = useMemo(
    () => Array.from(new Set(leads.map((l) => l.city).filter(Boolean) as string[])).sort(),
    [leads]
  );
  const industries = useMemo(
    () => Array.from(new Set(leads.map((l) => l.industry).filter(Boolean) as string[])).sort(),
    [leads]
  );

  const filteredLeads = useMemo(
    () =>
      leads.filter((l) => {
        if (cityFilter !== 'all' && l.city !== cityFilter) return false;
        if (industryFilter !== 'all' && l.industry !== industryFilter) return false;
        if (eligibleOnly && !l.eligibility?.eligible) return false;
        return true;
      }),
    [leads, cityFilter, industryFilter, eligibleOnly]
  );

  const handleConnectGmail = async () => {
    const res = await authedFetch('/api/gmail/oauth/start');
    const data = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
    if (!res.ok || !data?.url) {
      onNotify(data?.error || 'Could not start Google OAuth flow.');
      return;
    }
    window.location.href = data.url;
  };

  const handleTestGmail = async () => {
    const res = await authedFetch('/api/gmail/test', { method: 'POST' });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      profile?: { emailAddress: string; messagesTotal: number };
    } | null;
    if (res.ok && data?.ok && data.profile) {
      onNotify(`Gmail API verified for ${data.profile.emailAddress} (${data.profile.messagesTotal} messages).`);
    } else {
      onNotify(data?.error || 'Gmail connection test failed.');
    }
    void loadAll();
  };

  const handleDisconnectGmail = async () => {
    const res = await authedFetch('/api/gmail/disconnect', { method: 'POST' });
    if (res.ok) {
      onNotify('Disconnected EPINO Gmail and revoked stored OAuth tokens.');
      void loadAll();
    }
  };

  const handleManualTestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authedFetch('/api/gmail/test-send', {
      method: 'POST',
      body: JSON.stringify({ to: testTo, subject: testSubject, bodyText: testBody }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      gmailMessageId?: string;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      onNotify(`Test email sent via Gmail API (Message ID: ${data.gmailMessageId}).`);
      setTestSendOpen(false);
      void loadAll();
    } else {
      onNotify(data?.error || 'Test send failed.');
    }
  };

  const handleSyncInbox = async () => {
    const res = await authedFetch('/api/gmail/sync-inbox', { method: 'POST' });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      scanned?: number;
      matchedReplies?: number;
      bouncesDetected?: number;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      onNotify(
        `Inbox synced: scanned ${data.scanned ?? 0} recent messages, ${data.matchedReplies ?? 0} replies matched, ${data.bouncesDetected ?? 0} bounces.`
      );
      void loadAll();
    } else {
      onNotify(data?.error || 'Inbox sync failed.');
    }
  };

  const handleImportWorkspaceExcel = async () => {
    const res = await authedFetch('/api/email-automation/excel/import', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      totalParsed?: number;
      inserted?: number;
      updated?: number;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      onNotify(`Imported Excel: ${data.totalParsed} parsed (${data.inserted} new, ${data.updated} updated).`);
      void loadAll();
    } else {
      onNotify(data?.error || 'Excel import failed.');
    }
  };

  const handleUploadExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const b64 = String(reader.result || '').split(',')[1] || '';
      const res = await authedFetch('/api/email-automation/excel/import', {
        method: 'POST',
        body: JSON.stringify({ fileBase64: b64 }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        totalParsed?: number;
        inserted?: number;
        updated?: number;
        error?: string;
      } | null;
      if (res.ok && data?.ok) {
        onNotify(`Uploaded "${file.name}": ${data.inserted} new, ${data.updated} updated.`);
        void loadAll();
      } else {
        onNotify(data?.error || 'Uploaded workbook import failed.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSyncToExcel = async () => {
    const res = await authedFetch('/api/email-automation/excel/sync', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      leadsSynced?: number;
      historyRows?: number;
      filePath?: string;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      onNotify(`Synced ${data.leadsSynced} leads and ${data.historyRows} email history rows to Excel.`);
    } else {
      onNotify(data?.error || 'Excel sync failed.');
    }
  };

  const handleDownloadExcel = async () => {
    const token = getAdminSessionToken() || '';
    const res = await fetch('/api/email-automation/excel/download', {
      headers: { 'x-admin-token': token },
    });
    if (!res.ok) {
      onNotify('Failed to download Excel workbook.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'epino_client_intelligence_synced.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateForLead = async (leadId: string) => {
    const tpl = selectedTemplates[leadId] || null;
    const res = await authedFetch('/api/email-automation/generate', {
      method: 'POST',
      body: JSON.stringify({ leadId, templateId: tpl }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && data?.ok) {
      onNotify(`Generated personalized draft for ${leadId}. Review in Sending Queue.`);
      void loadAll();
    } else {
      onNotify(data?.error || 'Could not generate email.');
    }
  };

  const handleBulkGenerate = async () => {
    const res = await authedFetch('/api/email-automation/generate', {
      method: 'POST',
      body: JSON.stringify({
        bulk: true,
        city: cityFilter === 'all' ? null : cityFilter,
        minScore: 60,
        limit: 15,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      createdCount?: number;
      skippedCount?: number;
    } | null;
    if (res.ok) {
      onNotify(
        `Generated ${data?.createdCount ?? 0} personalized drafts (${data?.skippedCount ?? 0} skipped by qualification/duplicate guard).`
      );
      void loadAll();
    }
  };

  const handleApproveAndSend = async (queueId: number) => {
    const res = await authedFetch(`/api/email-automation/queue/${queueId}/send`, {
      method: 'POST',
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      gmailMessageId?: string;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      onNotify(`Email sent via Gmail API (Message ID: ${data.gmailMessageId}).`);
    } else {
      onNotify(data?.error || 'Failed to send queued email.');
    }
    void loadAll();
  };

  const handleSaveQueueEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQueue) return;
    const res = await authedFetch(`/api/email-automation/queue/${editingQueue.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ subject: editSubject, body_text: editBody }),
    });
    if (res.ok) {
      onNotify(`Updated draft #${editingQueue.id}.`);
      setEditingQueue(null);
      void loadAll();
    }
  };

  const handleDeleteQueueItem = async (id: number) => {
    const res = await authedFetch(`/api/email-automation/queue/${id}`, { method: 'DELETE' });
    if (res.ok) {
      onNotify(`Removed draft #${id} from queue.`);
      void loadAll();
    }
  };

  const handleUpdateSettings = async (patch: Partial<AutomationSettings>) => {
    const res = await authedFetch('/api/email-automation/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => null)) as { settings?: AutomationSettings } | null;
    if (res.ok && data?.settings) {
      setSettings(data.settings);
      onNotify('Automation & compliance settings updated.');
    }
  };

  const handleStopAll = async () => {
    const res = await authedFetch('/api/email-automation/stop-all', { method: 'POST' });
    const data = (await res.json().catch(() => null)) as { settings?: AutomationSettings } | null;
    if (res.ok && data?.settings) {
      setSettings(data.settings);
      onNotify('Emergency Stop activated: Auto-Send disabled and scheduled items returned to Approval.');
      void loadAll();
    }
  };

  const handleRunFollowups = async () => {
    const res = await authedFetch('/api/email-automation/followups/run', { method: 'POST' });
    const data = (await res.json().catch(() => null)) as { queued?: number; skipped?: number } | null;
    if (res.ok) {
      onNotify(`Follow-up check complete: ${data?.queued ?? 0} queued, ${data?.skipped ?? 0} skipped.`);
      void loadAll();
    }
  };

  const handleOptOutSubmit = async (targetVal: string) => {
    if (!targetVal.trim()) return;
    const res = await authedFetch('/api/email-automation/opt-out', {
      method: 'POST',
      body: JSON.stringify({ target: targetVal.trim() }),
    });
    if (res.ok) {
      onNotify(`Added "${targetVal.trim()}" to opt-out suppression list.`);
      setOptOutInput('');
      void loadAll();
    }
  };

  const isConnected = gmailStatus?.status === 'connected' && gmailStatus?.accountVerified;

  return (
    <div className="mt-5 space-y-5">
      {/* Gmail OAuth 2.0 Connection Card */}
      <div className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                <Mail className="h-3.5 w-3.5" />
                Official EPINO Gmail OAuth 2.0 Integration
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isConnected
                    ? 'bg-[#ECFDF5] text-[#16A36A]'
                    : gmailStatus?.status === 'error'
                      ? 'bg-[#FEF2F2] text-[#DC2626]'
                      : 'bg-[#FEF3C7] text-[#B45309]'
                }`}
              >
                {isConnected ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <AlertTriangle className="h-3 w-3" />
                )}
                {isConnected
                  ? 'Gmail Connected'
                  : gmailStatus?.status === 'error'
                    ? 'Authentication Error'
                    : 'Gmail Disconnected'}
              </span>
            </div>

            <div className="mt-2 grid gap-x-6 gap-y-1 text-xs text-[#64748B] sm:grid-cols-2 lg:grid-cols-4">
              <p>
                <span className="font-semibold text-[#17233D]">Account:</span>{' '}
                {gmailStatus?.connectedEmail || gmailStatus?.expectedAccount || 'epinosolutions@gmail.com'}
              </p>
              <p>
                <span className="font-semibold text-[#17233D]">API Status:</span>{' '}
                {gmailStatus?.apiStatus || 'not_configured'}
              </p>
              <p>
                <span className="font-semibold text-[#17233D]">Last Sync:</span>{' '}
                {gmailStatus?.lastSyncAt ? new Date(gmailStatus.lastSyncAt).toLocaleString() : 'Never'}
              </p>
              <p>
                <span className="font-semibold text-[#17233D]">Last Email Sent:</span>{' '}
                {gmailStatus?.lastEmailSentAt ? new Date(gmailStatus.lastEmailSentAt).toLocaleString() : 'None yet'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleConnectGmail()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2457D6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D48B8]"
            >
              <Link2 className="h-3.5 w-3.5" />
              {isConnected ? 'Reauthorize Gmail' : 'Connect Gmail'}
            </button>
            <button
              type="button"
              onClick={() => void handleTestGmail()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#16A36A]" />
              Test Connection
            </button>
            <button
              type="button"
              onClick={() => void handleSyncInbox()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Sync Inbox
            </button>
            <button
              type="button"
              onClick={() => setTestSendOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
            >
              <Send className="h-3.5 w-3.5 text-[#2457D6]" />
              Test Send
            </button>
            {isConnected && (
              <button
                type="button"
                onClick={() => void handleDisconnectGmail()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]"
              >
                <XCircle className="h-3.5 w-3.5" />
                Disconnect
              </button>
            )}
          </div>
        </div>

        {gmailStatus && !gmailStatus.oauthConfigured && (
          <div className="mt-4 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-4 text-xs text-[#78350F]">
            <p className="font-bold">Google Cloud OAuth 2.0 Configuration Required</p>
            <p className="mt-1">
              Missing server environment variables:{' '}
              <code className="font-mono font-semibold">{gmailStatus.missingEnvVars.join(', ')}</code>.
              Add these in <code className="font-mono">.env</code> (never with <code className="font-mono">VITE_</code>),
              enable the <strong>Gmail API</strong> in Google Cloud Console, add{' '}
              <code className="font-mono">{gmailStatus.redirectUri}</code> as an Authorized Redirect URI, and add{' '}
              <code className="font-mono">{gmailStatus.expectedAccount}</code> as a test user on the OAuth consent screen.
            </p>
          </div>
        )}

        {gmailStatus?.lastError && (
          <div className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]">
            <strong>Gmail API Notice:</strong> {gmailStatus.lastError}
          </div>
        )}

        {testSendOpen && (
          <form
            onSubmit={handleManualTestSend}
            className="mt-4 space-y-3 rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-4"
          >
            <p className="text-xs font-bold text-[#17233D]">
              Send Manual Test Email (Verifies real Gmail API send from {gmailStatus?.expectedAccount})
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="email"
                required
                placeholder="Recipient email controlled by you"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                className="rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-xs text-[#17233D]"
              />
              <input
                type="text"
                required
                value={testSubject}
                onChange={(e) => setTestSubject(e.target.value)}
                className="rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-xs text-[#17233D]"
              />
            </div>
            <textarea
              rows={3}
              value={testBody}
              onChange={(e) => setTestBody(e.target.value)}
              className="w-full rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-xs text-[#17233D]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTestSendOpen(false)}
                className="rounded-lg border border-[#E5EAF2] bg-white px-3 py-1.5 text-xs font-semibold text-[#64748B]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#2457D6] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1D48B8]"
              >
                Send Test Email
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'leads', label: `Research Leads & Excel (${leads.length})`, icon: FileSpreadsheet },
          { id: 'queue', label: `Sending Queue & Approval (${queue.length})`, icon: Send },
          { id: 'replies', label: `Replies, Follow-Ups & Opt-Outs (${history.length})`, icon: Inbox },
          { id: 'analytics', label: 'Analytics & Compliance Audit', icon: BarChart3 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
                subTab === t.id
                  ? 'bg-[#17233D] text-white'
                  : 'border border-[#E5EAF2] bg-white text-[#64748B] hover:text-[#17233D]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* SUBTAB 1: RESEARCH LEADS & EXCEL */}
      {subTab === 'leads' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleImportWorkspaceExcel()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2457D6] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1D48B8]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Import Workspace Excel
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]">
                <Upload className="h-3.5 w-3.5" />
                Upload .xlsx
                <input type="file" accept=".xlsx" onChange={handleUploadExcel} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => void handleSyncToExcel()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[#16A36A]" />
                Sync Status to Excel
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadExcel()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
              >
                <Download className="h-3.5 w-3.5" />
                Download Synced .xlsx
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleBulkGenerate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A36A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#15803D]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Generate Eligible Drafts
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E5EAF2] bg-white px-4 py-3 text-xs">
            <span className="font-semibold text-[#64748B]">Workbook: {workbookPath || 'Default'}</span>
            <select
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 font-semibold text-[#17233D]"
            >
              <option value="all">All Cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={industryFilter}
              onChange={(e) => setIndustryFilter(e.target.value)}
              className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 font-semibold text-[#17233D]"
            >
              <option value="all">All Industries</option>
              {industries.map((ind) => (
                <option key={ind} value={ind}>
                  {ind}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 font-semibold text-[#17233D]">
              <input
                type="checkbox"
                checked={eligibleOnly}
                onChange={(e) => setEligibleOnly(e.target.checked)}
              />
              Email-Eligible Only
            </label>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E5EAF2] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E5EAF2] bg-[#F5F7FB] font-bold text-[#64748B] uppercase">
                  <tr>
                    <th className="px-4 py-3">Lead</th>
                    <th className="px-4 py-3">City / Industry</th>
                    <th className="px-4 py-3">Contact & Verification</th>
                    <th className="px-4 py-3">Score & Opportunity</th>
                    <th className="px-4 py-3">Email Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF2]">
                  {filteredLeads.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[#64748B]">
                        No leads in database yet. Click <strong>Import Workspace Excel</strong> above to load
                        Tampines & existing client intelligence leads.
                      </td>
                    </tr>
                  ) : (
                    filteredLeads.map((l) => (
                      <tr key={l.lead_id} className="hover:bg-[#F9FBFF]">
                        <td className="px-4 py-3 align-top">
                          <span className="rounded bg-[#17233D] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            {l.lead_id}
                          </span>
                          <p className="mt-1 font-bold text-[#17233D]">{l.company_name}</p>
                          <p className="text-[11px] text-[#64748B]">DM: {l.decision_maker_name || 'Not Identified'}</p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <p className="font-semibold text-[#17233D]">{l.city || '—'}</p>
                          <p className="text-[11px] text-[#64748B]">{l.industry || '—'}</p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <p className="font-medium text-[#2457D6]">{l.verified_email || 'Not Available'}</p>
                          <p className="text-[11px] text-[#64748B]">
                            {l.verification_status} {l.opt_out_status ? '• OPTED OUT' : ''}
                          </p>
                        </td>
                        <td className="max-w-xs px-4 py-3 align-top">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              l.lead_score >= 80
                                ? 'bg-[#DCFCE7] text-[#166534]'
                                : 'bg-[#FEF9C3] text-[#854D0E]'
                            }`}
                          >
                            {l.lead_score}/100 ({l.lead_priority})
                          </span>
                          <p className="mt-1 line-clamp-2 text-[11px] text-[#64748B]">
                            {l.technical_opportunity || '—'}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <p className="font-semibold text-[#17233D]">{l.email_status}</p>
                          <p className="text-[11px] text-[#64748B]">
                            Reply: {l.response_status} • FU #{l.follow_up_count}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          <div className="flex flex-col items-end gap-1.5">
                            <select
                              value={selectedTemplates[l.lead_id] || ''}
                              onChange={(e) =>
                                setSelectedTemplates((prev) => ({ ...prev, [l.lead_id]: e.target.value }))
                              }
                              className="max-w-[175px] rounded border border-[#E5EAF2] bg-[#F5F7FB] px-2 py-1 text-[11px]"
                            >
                              <option value="">Auto-Select Template</option>
                              {templates.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={!l.eligibility?.eligible}
                                title={
                                  l.eligibility?.eligible
                                    ? 'Generate personalized email'
                                    : l.eligibility?.reasons.join(' ')
                                }
                                onClick={() => void handleGenerateForLead(l.lead_id)}
                                className="rounded bg-[#2457D6] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1D48B8] disabled:cursor-not-allowed disabled:bg-[#CBD5E1]"
                              >
                                Generate Email
                              </button>
                              {!l.opt_out_status && (
                                <button
                                  type="button"
                                  onClick={() => void handleOptOutSubmit(l.lead_id)}
                                  className="rounded border border-[#FECACA] px-2 py-1 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
                                  title="Mark Opted Out"
                                >
                                  Opt Out
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: SENDING QUEUE & MODE CONTROLS */}
      {subTab === 'queue' && (
        <div className="space-y-4">
          {settings && (
            <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div>
                  <h3 className="text-sm font-bold text-[#17233D]">
                    Sending Automation Mode & Safety Limits
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    Default is <strong>Approval Mode</strong>. Controlled Automatic Sending never activates
                    merely upon connecting Gmail.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(['manual', 'approval', 'auto'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        void handleUpdateSettings({
                          sending_mode: m,
                          auto_send_enabled: m === 'auto' ? settings.auto_send_enabled : false,
                        })
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                        settings.sending_mode === m
                          ? 'bg-[#2457D6] text-white'
                          : 'border border-[#E5EAF2] bg-[#F5F7FB] text-[#17233D]'
                      }`}
                    >
                      {m === 'auto' ? 'Controlled Auto' : `${m} Mode`}
                    </button>
                  ))}

                  {settings.sending_mode === 'auto' && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateSettings({
                          auto_send_enabled: !settings.auto_send_enabled,
                          auto_send_paused: false,
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                        settings.auto_send_enabled ? 'bg-[#D97706]' : 'bg-[#16A36A]'
                      }`}
                    >
                      {settings.auto_send_enabled ? (
                        <>
                          <PauseCircle className="h-3.5 w-3.5" /> Disable Auto-Send
                        </>
                      ) : (
                        <>
                          <PlayCircle className="h-3.5 w-3.5" /> Enable Auto-Send
                        </>
                      )}
                    </button>
                  )}

                  {settings.auto_send_paused && (
                    <button
                      type="button"
                      onClick={() => void handleUpdateSettings({ auto_send_paused: false })}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#16A36A] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Resume Sending
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleStopAll()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                  >
                    <StopCircle className="h-3.5 w-3.5" />
                    Stop All Sending
                  </button>
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-5">
                <label className="text-xs font-semibold text-[#64748B]">
                  Daily Limit
                  <input
                    type="number"
                    value={settings.daily_limit}
                    onChange={(e) =>
                      void handleUpdateSettings({ daily_limit: Number(e.target.value) || 15 })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs font-bold text-[#17233D]"
                  />
                </label>
                <label className="text-xs font-semibold text-[#64748B]">
                  Hourly Limit
                  <input
                    type="number"
                    value={settings.hourly_limit}
                    onChange={(e) =>
                      void handleUpdateSettings({ hourly_limit: Number(e.target.value) || 5 })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs font-bold text-[#17233D]"
                  />
                </label>
                <label className="text-xs font-semibold text-[#64748B]">
                  Auto Min Score
                  <input
                    type="number"
                    value={settings.auto_min_score}
                    onChange={(e) =>
                      void handleUpdateSettings({ auto_min_score: Number(e.target.value) || 80 })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs font-bold text-[#17233D]"
                  />
                </label>
                <label className="text-xs font-semibold text-[#64748B]">
                  Follow-Up 1 (Days)
                  <input
                    type="number"
                    value={settings.followup_1_days}
                    onChange={(e) =>
                      void handleUpdateSettings({ followup_1_days: Number(e.target.value) || 4 })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs font-bold text-[#17233D]"
                  />
                </label>
                <label className="text-xs font-semibold text-[#64748B]">
                  Follow-Up 2 / 3 (Days)
                  <div className="mt-1 flex gap-1">
                    <input
                      type="number"
                      value={settings.followup_2_days}
                      onChange={(e) =>
                        void handleUpdateSettings({ followup_2_days: Number(e.target.value) || 6 })
                      }
                      className="w-1/2 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2 py-1.5 text-xs font-bold text-[#17233D]"
                    />
                    <input
                      type="number"
                      value={settings.followup_3_days}
                      onChange={(e) =>
                        void handleUpdateSettings({ followup_3_days: Number(e.target.value) || 8 })
                      }
                      className="w-1/2 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2 py-1.5 text-xs font-bold text-[#17233D]"
                    />
                  </div>
                </label>
              </div>

              {settings.auto_send_paused && settings.pause_reason && (
                <div className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                  <strong>Paused:</strong> {settings.pause_reason}
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            {queue.length === 0 ? (
              <div className="rounded-2xl border border-[#E5EAF2] bg-white p-10 text-center text-xs text-[#64748B]">
                Sending queue is empty. Generate drafts from the Research Leads tab.
              </div>
            ) : (
              queue.map((q) => (
                <div key={q.id} className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#17233D] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                          {q.lead_id}
                        </span>
                        <span className="font-bold text-[#17233D]">{q.company_name}</span>
                        <span className="text-xs text-[#2457D6]">{q.recipient_email}</span>
                        <span className="rounded-full bg-[#EEF4FF] px-2 py-0.5 text-[10px] font-bold text-[#2457D6]">
                          {q.sending_status}
                        </span>
                        {q.is_follow_up && (
                          <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                            Follow-Up #{q.follow_up_stage}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-[#17233D]">{q.subject}</p>
                      <p className="mt-0.5 text-[11px] text-[#64748B]">
                        Score: {q.lead_score} • Verification: {q.email_verification_status} • Mode: {q.sending_mode}
                        {q.gmail_message_id ? ` • Gmail Msg: ${q.gmail_message_id}` : ''}
                      </p>
                      {q.last_error && (
                        <p className="mt-1 text-xs font-medium text-[#DC2626]">Error: {q.last_error}</p>
                      )}
                    </div>

                    {q.sending_status !== 'Sent' && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingQueue(q);
                            setEditSubject(q.subject);
                            setEditBody(q.body_text);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleApproveAndSend(q.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#2457D6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D48B8]"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Approve & Send
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteQueueItem(q.id)}
                          className="rounded-lg border border-[#E5EAF2] p-1.5 text-[#64748B] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <pre className="mt-3 max-h-40 overflow-y-auto rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-3 font-sans text-xs whitespace-pre-wrap text-[#17233D]">
                    {q.body_text}
                  </pre>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: REPLIES, FOLLOW-UPS & SUPPRESSION */}
      {subTab === 'replies' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleSyncInbox()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2457D6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D48B8]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Check Gmail Replies Now
              </button>
              <button
                type="button"
                onClick={() => void handleRunFollowups()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3.5 py-2 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
              >
                Queue Due Follow-Ups
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Lead ID or email to suppress"
                value={optOutInput}
                onChange={(e) => setOptOutInput(e.target.value)}
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-1.5 text-xs text-[#17233D]"
              />
              <button
                type="button"
                onClick={() => void handleOptOutSubmit(optOutInput)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white"
              >
                <UserX className="h-3.5 w-3.5" />
                Add Opt-Out
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
            <h3 className="text-sm font-bold text-[#17233D]">Communication & Reply History</h3>
            <div className="mt-3 space-y-2.5">
              {history.length === 0 ? (
                <p className="text-xs text-[#64748B]">No outbound or inbound email history recorded yet.</p>
              ) : (
                history.map((h) => (
                  <div key={h.id} className="rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#17233D] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                          {h.lead_id || 'UNMATCHED'}
                        </span>
                        <span className="font-bold text-[#17233D]">{h.company_name || h.recipient_email}</span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#2457D6]">
                          {h.communication_type} • {h.status}
                        </span>
                        {h.response_category && (
                          <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#166534]">
                            {h.response_category}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#64748B]">
                        {new Date(h.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-[#17233D]">{h.subject}</p>
                    {h.body_snippet && <p className="mt-1 text-[#64748B]">{h.body_snippet}</p>}
                    {h.suggested_reply && (
                      <div className="mt-2 rounded-lg border border-[#BFD3FA] bg-[#EEF4FF] p-2.5 text-[#17233D]">
                        <span className="font-bold text-[#2457D6]">Suggested Reply (Requires Approval): </span>
                        {h.suggested_reply}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
            <h3 className="text-sm font-bold text-[#17233D]">
              Suppression & Opt-Out List ({suppressionList.length})
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {suppressionList.length === 0 ? (
                <p className="text-xs text-[#64748B]">No suppressed addresses.</p>
              ) : (
                suppressionList.map((s) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#FECACA] bg-[#FEF2F2] px-3 py-1 text-xs font-semibold text-[#991B1B]"
                  >
                    <ShieldAlert className="h-3 w-3" />
                    {s.email} ({s.reason})
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 4: ANALYTICS & AUDIT LOGS */}
      {subTab === 'analytics' && analytics && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Qualified Leads', val: analytics.summary.totalQualifiedLeads },
              { label: 'Drafts Generated', val: analytics.summary.totalEmailsGenerated },
              { label: 'Awaiting Approval', val: analytics.summary.totalAwaitingApproval },
              { label: 'Sent (Gmail API)', val: analytics.summary.totalEmailsSent },
              { label: 'Bounced', val: analytics.summary.totalBouncedEmails },
              { label: 'Client Replies', val: analytics.summary.totalClientReplies },
              { label: 'Interested', val: analytics.summary.interestedClients },
              { label: 'Meetings Requested', val: analytics.summary.meetingsRequested },
              { label: 'Follow-Ups Pending', val: analytics.summary.followUpsPending },
              { label: 'Opt-Out Count', val: analytics.summary.optOutCount },
              { label: 'Response Rate', val: `${analytics.summary.responseRatePct}%` },
              { label: 'Sent Today', val: analytics.summary.sentToday },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-[#E5EAF2] bg-white p-4">
                <p className="text-[11px] font-semibold text-[#64748B] uppercase">{k.label}</p>
                <p className="mt-1 text-2xl font-bold text-[#17233D]">{k.val}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#BFD3FA] bg-[#EEF4FF] px-4 py-3 text-xs text-[#17233D]">
            <strong>Deliverability Honesty Note:</strong> "Sent (Gmail API)" reflects messages accepted by the
            official Gmail API—not guaranteed inbox delivery. Bounces and replies are tracked separately via inbox
            sync, and open-tracking pixels are intentionally omitted for compliance.
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
              <h4 className="text-sm font-bold text-[#17233D]">City-Wise Email Performance</h4>
              <table className="mt-3 w-full text-left text-xs">
                <thead className="border-b border-[#E5EAF2] text-[#64748B]">
                  <tr>
                    <th className="py-2">City</th>
                    <th className="py-2 text-right">Leads</th>
                    <th className="py-2 text-right">Sent</th>
                    <th className="py-2 text-right">Interested</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF2]">
                  {analytics.cityBreakdown.map((c) => (
                    <tr key={c.city}>
                      <td className="py-2 font-semibold text-[#17233D]">{c.city}</td>
                      <td className="py-2 text-right">{c.leads}</td>
                      <td className="py-2 text-right">{c.sent}</td>
                      <td className="py-2 text-right">{c.interested}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
              <h4 className="text-sm font-bold text-[#17233D]">Industry-Wise Breakdown</h4>
              <table className="mt-3 w-full text-left text-xs">
                <thead className="border-b border-[#E5EAF2] text-[#64748B]">
                  <tr>
                    <th className="py-2">Industry</th>
                    <th className="py-2 text-right">Leads</th>
                    <th className="py-2 text-right">Sent</th>
                    <th className="py-2 text-right">Interested</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF2]">
                  {analytics.industryBreakdown.map((ind) => (
                    <tr key={ind.industry}>
                      <td className="py-2 font-semibold text-[#17233D]">{ind.industry}</td>
                      <td className="py-2 text-right">{ind.leads}</td>
                      <td className="py-2 text-right">{ind.sent}</td>
                      <td className="py-2 text-right">{ind.interested}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
            <h4 className="text-sm font-bold text-[#17233D]">Security & Compliance Audit Log</h4>
            <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto font-mono text-[11px] text-[#475569]">
              {auditLogs.map((a) => (
                <div key={a.id} className="rounded bg-[#F5F7FB] px-2.5 py-1.5">
                  [{new Date(a.created_at).toLocaleString()}] <strong>{a.event_type}</strong> ({a.actor})
                  {a.lead_id ? ` • ${a.lead_id}` : ''} — {JSON.stringify(a.details)}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Queued Email Modal */}
      {editingQueue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17233D]/50 p-4">
          <form
            onSubmit={handleSaveQueueEdit}
            className="w-full max-w-2xl space-y-4 rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-[#17233D]">
              Review & Edit Email for {editingQueue.company_name} ({editingQueue.recipient_email})
            </h3>
            <div>
              <label className="block text-xs font-semibold text-[#64748B]">Subject</label>
              <input
                type="text"
                required
                value={editSubject}
                onChange={(e) => setEditSubject(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64748B]">Email Body</label>
              <textarea
                rows={12}
                required
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 font-sans text-xs text-[#17233D]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingQueue(null)}
                className="rounded-lg border border-[#E5EAF2] px-4 py-2 text-xs font-semibold text-[#64748B]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#2457D6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D48B8]"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
