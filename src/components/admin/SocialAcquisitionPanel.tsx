import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Globe,
  History,
  Instagram,
  Link2,
  Linkedin,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { getAdminSessionToken } from '../../utils/adminAuth';

type SubTab =
  | 'research'
  | 'instagram'
  | 'linkedin'
  | 'drafts'
  | 'approved'
  | 'followups'
  | 'responses'
  | 'history';

interface SocialConnection {
  provider: 'instagram' | 'linkedin';
  configured: boolean;
  missingEnvVars: string[];
  webhookConfigured?: boolean;
  redirectUri: string;
  expectedAccount: string;
  profileUrl: string;
  requiredScopes: string[];
  platformNote: string;
  status: string;
  connectedHandle: string | null;
  connectedDisplayName: string | null;
  accountVerified: boolean;
  messagingApiEligible: boolean;
  messagingApiNote: string;
  tokenExpired: boolean;
  lastError: string | null;
}

interface DashboardStats {
  total_companies: number;
  new_potential_clients: number;
  ig_profiles_identified: number;
  li_profiles_identified: number;
  messages_drafted: number;
  messages_approved: number;
  messages_manually_sent: number;
  messages_api_sent: number;
  replies_received: number;
  interested_clients: number;
  converted_clients: number;
  due_followups: number;
}

interface SocialLead {
  lead_id: string;
  company_name: string;
  business_category: string | null;
  industry: string | null;
  city: string | null;
  country: string | null;
  official_website: string | null;
  verified_email: string | null;
  public_phone: string | null;
  decision_maker_name: string | null;
  instagram_username: string | null;
  instagram_profile_url: string | null;
  instagram_verification_status: string;
  instagram_message_status: string;
  instagram_last_contact_at: string | null;
  instagram_igsid: string | null;
  instagram_window_expires_at: string | null;
  linkedin_company_url: string | null;
  linkedin_contact_url: string | null;
  linkedin_verification_status: string;
  linkedin_message_status: string;
  linkedin_last_contact_at: string | null;
  website_tech_stack: string[] | null;
  website_problems: string[] | null;
  technical_opportunity: string | null;
  recommended_service: string | null;
  research_summary: string | null;
  research_sources: string[] | null;
  research_date: string | null;
  lead_score: number;
  lead_priority: string;
  lead_quality: string;
  outreach_status: string;
  response_status: string;
  client_response_summary: string | null;
  overall_client_status: string;
  social_next_followup_date: string | null;
  follow_up_date: string | null;
  social_followup_stage: number;
  opt_out_status: boolean;
}

interface OutreachMessage {
  id: number;
  lead_id: string;
  company_name: string;
  channel: 'instagram' | 'linkedin' | 'email';
  recipient_handle: string | null;
  recipient_profile_url: string | null;
  subject: string | null;
  message_body: string;
  generation_engine: string;
  personalization_notes: string | null;
  approval_status: 'draft' | 'approved' | 'rejected';
  message_status: string;
  send_method: string;
  reply_status: string;
  reply_notes: string | null;
  follow_up_stage: number;
  scheduled_follow_up_date: string | null;
  sent_at: string | null;
  last_error: string | null;
  created_at: string;
}

interface ResearchHistoryRow {
  id: number;
  research_type: string;
  query_summary: string;
  target_url: string | null;
  lead_id: string | null;
  companies_found: number;
  records_created: number;
  records_updated: number;
  duplicates_skipped: number;
  sources: string[];
  status: string;
  created_at: string;
}

const EMPTY_STATS: DashboardStats = {
  total_companies: 0,
  new_potential_clients: 0,
  ig_profiles_identified: 0,
  li_profiles_identified: 0,
  messages_drafted: 0,
  messages_approved: 0,
  messages_manually_sent: 0,
  messages_api_sent: 0,
  replies_received: 0,
  interested_clients: 0,
  converted_clients: 0,
  due_followups: 0,
};

function authHeaders(): HeadersInit {
  const token = getAdminSessionToken() || '';
  return {
    'Content-Type': 'application/json',
    'x-admin-token': token,
  };
}

function fmtDate(val: string | null | undefined): string {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function isWindowActive(expiresAt: string | null | undefined): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() > Date.now();
}

export const SocialAcquisitionPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<SubTab>('research');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [connections, setConnections] = useState<{
    instagram: SocialConnection | null;
    linkedin: SocialConnection | null;
  }>({ instagram: null, linkedin: null });
  const [leads, setLeads] = useState<SocialLead[]>([]);
  const [messages, setMessages] = useState<OutreachMessage[]>([]);
  const [followups, setFollowups] = useState<SocialLead[]>([]);
  const [history, setHistory] = useState<ResearchHistoryRow[]>([]);

  // Filters
  const [filterPlatform, setFilterPlatform] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterLocation, setFilterLocation] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterResponse, setFilterResponse] = useState('');
  const [filterSearch, setFilterSearch] = useState('');

  // Research Form
  const [auditUrl, setAuditUrl] = useState('');
  const [auditing, setAuditing] = useState(false);
  const [researchForm, setResearchForm] = useState({
    company_name: '',
    business_category: 'Local Business',
    city: '',
    country: '',
    official_website: '',
    verified_email: '',
    public_phone: '',
    instagram_username: '',
    instagram_profile_url: '',
    linkedin_company_url: '',
    linkedin_contact_url: '',
    website_tech_stack: [] as string[],
    website_problems: [] as string[],
    recommended_service: 'Website Redesign, Frontend Development',
    research_summary: '',
    research_sources: [] as string[],
  });

  // Inline Message Edit
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  const [editingBody, setEditingBody] = useState('');
  const [editingSubject, setEditingSubject] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const flash = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filterPlatform) qs.set('platform', filterPlatform);
      if (filterCategory) qs.set('category', filterCategory);
      if (filterLocation) qs.set('location', filterLocation);
      if (filterPriority) qs.set('priority', filterPriority);
      if (filterStatus) qs.set('status', filterStatus);
      if (filterResponse) qs.set('response', filterResponse);
      if (filterSearch) qs.set('search', filterSearch);

      const [dashRes, leadsRes, msgsRes, fupRes, histRes] = await Promise.all([
        fetch('/api/social/dashboard', { headers: authHeaders() }),
        fetch(`/api/social/leads?${qs.toString()}`, { headers: authHeaders() }),
        fetch('/api/social/messages', { headers: authHeaders() }),
        fetch('/api/social/followups', { headers: authHeaders() }),
        fetch('/api/social/research/history', { headers: authHeaders() }),
      ]);

      if (dashRes.ok) {
        const d = await dashRes.json();
        setStats(d.stats || EMPTY_STATS);
        setConnections(d.connections || { instagram: null, linkedin: null });
      }
      if (leadsRes.ok) {
        const l = await leadsRes.json();
        setLeads(l.leads || []);
      }
      if (msgsRes.ok) {
        const m = await msgsRes.json();
        setMessages(m.messages || []);
      }
      if (fupRes.ok) {
        const f = await fupRes.json();
        setFollowups(f.followups || []);
      }
      if (histRes.ok) {
        const h = await histRes.json();
        setHistory(h.history || []);
      }
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to load social acquisition data.');
    } finally {
      setLoading(false);
    }
  }, [
    filterPlatform,
    filterCategory,
    filterLocation,
    filterPriority,
    filterStatus,
    filterResponse,
    filterSearch,
    flash,
  ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('ig_connected')) flash('ok', `Connected Instagram account ${params.get('handle') || '@epinosolutions'}.`);
    if (params.get('li_connected')) flash('ok', `Connected LinkedIn profile ${params.get('name') || 'Tamilselvan B'}.`);
    if (params.get('social_error')) flash('err', params.get('social_error') || 'OAuth error.');
  }, [flash]);

  const handleOAuthStart = async (provider: 'instagram' | 'linkedin') => {
    try {
      const res = await fetch(`/api/social/${provider}/oauth/start`, { headers: authHeaders() });
      const data = await res.json();
      if (!res.ok || !data.url) {
        flash('err', data.error || `${provider} OAuth is not configured.`);
        return;
      }
      window.location.href = data.url;
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'OAuth initiation failed.');
    }
  };

  const handleDisconnect = async (provider: 'instagram' | 'linkedin') => {
    const res = await fetch(`/api/social/${provider}/disconnect`, { method: 'POST', headers: authHeaders() });
    if (res.ok) {
      flash('ok', `Disconnected ${provider} account.`);
      void loadAll();
    }
  };

  const handleAuditWebsite = async () => {
    if (!auditUrl.trim()) return flash('err', 'Enter a website URL to audit.');
    setAuditing(true);
    try {
      const res = await fetch('/api/social/research/audit-website', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ url: auditUrl.trim() }),
      });
      const data = await res.json();
      setResearchForm((prev) => ({
        ...prev,
        official_website: data.url || auditUrl.trim(),
        verified_email: data.emails?.[0] || prev.verified_email,
        public_phone: data.phones?.[0] || prev.public_phone,
        instagram_profile_url: data.instagramLinks?.[0] || prev.instagram_profile_url,
        instagram_username: data.instagramLinks?.[0]
          ? data.instagramLinks[0].split('/').filter(Boolean).pop() || ''
          : prev.instagram_username,
        linkedin_company_url: data.linkedinCompanyLinks?.[0] || prev.linkedin_company_url,
        linkedin_contact_url: data.linkedinPersonLinks?.[0] || prev.linkedin_contact_url,
        website_tech_stack: data.techStack || [],
        website_problems: data.problems || [],
        recommended_service: Array.isArray(data.recommendedServices)
          ? data.recommendedServices.join(', ')
          : prev.recommended_service,
        research_summary: data.summary || '',
        research_sources: data.sources || [auditUrl.trim()],
      }));
      flash(
        data.ok ? 'ok' : 'err',
        data.ok
          ? `Audit complete: ${data.techStack?.length || 0} tech detected, ${data.problems?.length || 0} opportunity area(s), ${data.instagramLinks?.length || 0} Instagram & ${data.linkedinCompanyLinks?.length || 0} LinkedIn link(s) found.`
          : data.error || data.summary || 'Website unreachable.'
      );
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Audit failed.');
    } finally {
      setAuditing(false);
    }
  };

  const handleSaveResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!researchForm.company_name.trim()) return flash('err', 'Company Name is required.');
    try {
      const res = await fetch('/api/social/research/save', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(researchForm),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return flash('err', data.error || 'Failed to save client lead.');
      }
      flash(
        'ok',
        data.action === 'updated'
          ? `Duplicate detected (matched by ${data.matchedBy}). Safely merged into existing record "${data.lead.company_name}".`
          : `Saved new client record "${data.lead.company_name}" (${data.lead.lead_id}).`
      );
      setResearchForm({
        company_name: '',
        business_category: 'Local Business',
        city: '',
        country: '',
        official_website: '',
        verified_email: '',
        public_phone: '',
        instagram_username: '',
        instagram_profile_url: '',
        linkedin_company_url: '',
        linkedin_contact_url: '',
        website_tech_stack: [],
        website_problems: [],
        recommended_service: 'Website Redesign, Frontend Development',
        research_summary: '',
        research_sources: [],
      });
      setAuditUrl('');
      void loadAll();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handleGenerateDrafts = async (leadId: string, followUpStage = 0, channels?: string[]) => {
    try {
      const res = await fetch('/api/social/messages/generate', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ leadId, followUpStage, channels }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return flash('err', data.error || 'Could not generate drafts.');
      }
      flash('ok', `Generated ${data.drafts?.length || 0} personalized draft(s) via ${data.engine}.`);
      setSubTab('drafts');
      void loadAll();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Draft generation failed.');
    }
  };

  const handleUpdateMessage = async (id: number, patch: Record<string, unknown>, okText: string) => {
    const res = await fetch(`/api/social/messages/${id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      flash('err', data.error || 'Update failed.');
      return;
    }
    flash('ok', okText);
    setEditingMsgId(null);
    void loadAll();
  };

  const handleSendApiReply = async (id: number) => {
    const res = await fetch(`/api/social/messages/${id}/send-api`, {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      flash('err', data.error || 'Official API send blocked.');
      return;
    }
    flash('ok', `Sent via official Instagram Messaging API (ID: ${data.externalMessageId || 'confirmed'}).`);
    void loadAll();
  };

  const handleDeleteMessage = async (id: number) => {
    const res = await fetch(`/api/social/messages/${id}`, { method: 'DELETE', headers: authHeaders() });
    if (res.ok) {
      flash('ok', 'Draft removed.');
      void loadAll();
    }
  };

  const handleCopy = async (msg: OutreachMessage) => {
    const text = msg.subject ? `Subject: ${msg.subject}\n\n${msg.message_body}` : msg.message_body;
    await navigator.clipboard.writeText(text);
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleUpdateLeadStatus = async (leadId: string, patch: Record<string, unknown>, label: string) => {
    const res = await fetch(`/api/social/leads/${encodeURIComponent(leadId)}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      flash('ok', label);
      void loadAll();
    }
  };

  const igLeads = useMemo(
    () => leads.filter((l) => l.instagram_profile_url && l.instagram_profile_url !== 'Not Found'),
    [leads]
  );
  const liLeads = useMemo(
    () => leads.filter((l) => l.linkedin_company_url || l.linkedin_contact_url),
    [leads]
  );
  const draftMsgs = useMemo(
    () => messages.filter((m) => m.approval_status === 'draft' || m.approval_status === 'rejected'),
    [messages]
  );
  const approvedMsgs = useMemo(
    () => messages.filter((m) => m.approval_status === 'approved'),
    [messages]
  );
  const responseLeads = useMemo(
    () => leads.filter((l) => l.response_status !== 'None' || l.overall_client_status === 'Converted'),
    [leads]
  );

  return (
    <div className="mt-6 space-y-6">
      {/* Header & Official OAuth Connection Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Instagram Business Login Card */}
        <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF2F8] text-[#DB2777]">
                <Instagram className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#17233D]">Instagram Business Account</h3>
                <a
                  href="https://www.instagram.com/epinosolutions/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2457D6] hover:underline"
                >
                  @epinosolutions <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                connections.instagram?.status === 'connected'
                  ? 'bg-[#ECFDF5] text-[#16A36A]'
                  : 'bg-[#FEF3C7] text-[#B45309]'
              }`}
            >
              {connections.instagram?.status || 'disconnected'}
            </span>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-[#64748B]">
            {connections.instagram?.platformNote}
          </p>
          {!connections.instagram?.configured && connections.instagram?.missingEnvVars?.length ? (
            <p className="mt-2 rounded-lg bg-[#F5F7FB] px-3 py-2 text-[11px] text-[#475569]">
              Missing server env: <code>{connections.instagram.missingEnvVars.join(', ')}</code>. Manual draft &amp; send workflow is fully active.
            </p>
          ) : null}
          {connections.instagram?.lastError && (
            <p className="mt-2 text-[11px] font-medium text-[#DC2626]">{connections.instagram.lastError}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {connections.instagram?.status === 'connected' ? (
              <button
                type="button"
                onClick={() => void handleDisconnect('instagram')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
              >
                <Unlink className="h-3.5 w-3.5" /> Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleOAuthStart('instagram')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2457D6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D48B8]"
              >
                <Link2 className="h-3.5 w-3.5" /> Connect via Meta OAuth
              </button>
            )}
            <a
              href="https://www.instagram.com/epinosolutions/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open Profile
            </a>
          </div>
        </div>

        {/* LinkedIn OAuth Card */}
        <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#0A66C2]">
                <Linkedin className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#17233D]">LinkedIn Representative Account</h3>
                <a
                  href="https://www.linkedin.com/in/tamilselvan-b-b1173733a/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2457D6] hover:underline"
                >
                  Tamilselvan B <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                connections.linkedin?.status === 'connected'
                  ? 'bg-[#ECFDF5] text-[#16A36A]'
                  : 'bg-[#F1F5F9] text-[#475569]'
              }`}
            >
              {connections.linkedin?.status || 'disconnected'}
            </span>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-[#64748B]">
            {connections.linkedin?.platformNote}
          </p>
          {!connections.linkedin?.configured && connections.linkedin?.missingEnvVars?.length ? (
            <p className="mt-2 rounded-lg bg-[#F5F7FB] px-3 py-2 text-[11px] text-[#475569]">
              Missing server env: <code>{connections.linkedin.missingEnvVars.join(', ')}</code>. Human-controlled outreach workflow is fully active.
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {connections.linkedin?.status === 'connected' ? (
              <button
                type="button"
                onClick={() => void handleDisconnect('linkedin')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
              >
                <Unlink className="h-3.5 w-3.5" /> Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleOAuthStart('linkedin')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0A66C2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#084D93]"
              >
                <Link2 className="h-3.5 w-3.5" /> Connect OpenID OAuth
              </button>
            )}
            <a
              href="https://www.linkedin.com/in/tamilselvan-b-b1173733a/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open Profile
            </a>
          </div>
        </div>
      </div>

      {/* Dashboard Statistics (10 required metrics) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: 'Total Researched', value: stats.total_companies },
          { label: 'New Potential Clients', value: stats.new_potential_clients },
          { label: 'Instagram Identified', value: stats.ig_profiles_identified },
          { label: 'LinkedIn Identified', value: stats.li_profiles_identified },
          { label: 'Messages Drafted', value: stats.messages_drafted },
          { label: 'Manually Sent', value: stats.messages_manually_sent },
          { label: 'Sent via Official API', value: stats.messages_api_sent },
          { label: 'Replies Received', value: stats.replies_received },
          { label: 'Interested Clients', value: stats.interested_clients },
          { label: 'Converted Clients', value: stats.converted_clients },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-[#E5EAF2] bg-white p-3.5">
            <p className="text-[11px] font-medium text-[#64748B]">{kpi.label}</p>
            <p className="mt-1 text-xl font-bold text-[#17233D]">{kpi.value}</p>
          </div>
        ))}
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-medium ${
            notice.type === 'ok'
              ? 'border-[#16A36A]/30 bg-[#ECFDF5] text-[#14532D]'
              : 'border-[#DC2626]/30 bg-[#FEF2F2] text-[#991B1B]'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {notice.type === 'ok' ? <CheckCircle2 className="h-4 w-4 text-[#16A36A]" /> : <AlertTriangle className="h-4 w-4 text-[#DC2626]" />}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs (A - H) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'research' as SubTab, label: 'A. Client Research', icon: Search },
            { id: 'instagram' as SubTab, label: `B. Instagram Leads (${igLeads.length})`, icon: Instagram },
            { id: 'linkedin' as SubTab, label: `C. LinkedIn Leads (${liLeads.length})`, icon: Linkedin },
            { id: 'drafts' as SubTab, label: `D. Message Drafts (${draftMsgs.length})`, icon: MessageSquare },
            { id: 'approved' as SubTab, label: `E. Approved Outreach (${approvedMsgs.length})`, icon: ShieldCheck },
            { id: 'followups' as SubTab, label: `F. Follow-ups (${followups.length})`, icon: CalendarClock },
            { id: 'responses' as SubTab, label: `G. Client Responses (${responseLeads.length})`, icon: UserCheck },
            { id: 'history' as SubTab, label: `H. Research History (${history.length})`, icon: History },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  subTab === t.id
                    ? 'bg-[#2457D6] text-white'
                    : 'border border-[#E5EAF2] bg-white text-[#475569] hover:text-[#17233D]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filters (Platform, Category, Location, Priority, Status, Response, Search) */}
      {(subTab === 'research' || subTab === 'instagram' || subTab === 'linkedin' || subTab === 'responses') && (
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#E5EAF2] bg-white p-3 sm:grid-cols-4 lg:grid-cols-7">
          <input
            type="text"
            value={filterSearch}
            onChange={(e) => setFilterSearch(e.target.value)}
            placeholder="Search company / site..."
            className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs focus:border-[#2457D6] focus:bg-white focus:outline-none"
          />
          <select
            value={filterPlatform}
            onChange={(e) => setFilterPlatform(e.target.value)}
            className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs"
          >
            <option value="">All Platforms</option>
            <option value="instagram">Has Instagram</option>
            <option value="linkedin">Has LinkedIn</option>
            <option value="missing_social">Missing Social</option>
          </select>
          <input
            type="text"
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            placeholder="Category..."
            className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            value={filterLocation}
            onChange={(e) => setFilterLocation(e.target.value)}
            placeholder="Location..."
            className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs"
          />
          <select
            value={filterPriority}
            onChange={(e) => setFilterPriority(e.target.value)}
            className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs"
          >
            <option value="">All Priorities</option>
            <option value="High Priority">High Priority</option>
            <option value="Medium Priority">Medium Priority</option>
            <option value="Research Required">Research Required</option>
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs"
          >
            <option value="">All Outreach Status</option>
            <option value="Not Contacted">Not Contacted</option>
            <option value="Draft">Draft</option>
            <option value="Approved">Approved</option>
            <option value="Manually Sent">Manually Sent</option>
            <option value="Sent via API">Sent via API</option>
          </select>
          <select
            value={filterResponse}
            onChange={(e) => setFilterResponse(e.target.value)}
            className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs"
          >
            <option value="">All Responses</option>
            <option value="None">No Reply</option>
            <option value="Replied">Replied</option>
            <option value="Interested">Interested</option>
            <option value="Not Interested">Not Interested</option>
            <option value="No Further Contact">No Further Contact</option>
          </select>
        </div>
      )}

      {/* A. Client Research */}
      {subTab === 'research' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-[#17233D]">
              Research &amp; Audit a Potential Client Website
            </h3>
            <p className="mt-1 text-xs text-[#64748B]">
              Safely inspects public HTML only (no login bypass or restricted scraping). Checks HTTPS, mobile viewport, forms, load speed, tech stack, and publicly listed emails / Instagram / LinkedIn links. Automatically merges duplicates into the existing <code>epino_client_leads</code> database.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={auditUrl}
                onChange={(e) => setAuditUrl(e.target.value)}
                placeholder="https://example-business.com"
                className="flex-1 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                disabled={auditing}
                onClick={() => void handleAuditWebsite()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2457D6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D48B8] disabled:opacity-60"
              >
                <Globe className={`h-3.5 w-3.5 ${auditing ? 'animate-spin' : ''}`} />
                {auditing ? 'Auditing...' : 'Audit Public Website'}
              </button>
            </div>

            <form onSubmit={handleSaveResearch} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <input
                required
                value={researchForm.company_name}
                onChange={(e) => setResearchForm((p) => ({ ...p, company_name: e.target.value }))}
                placeholder="Company Name *"
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs"
              />
              <select
                value={researchForm.business_category}
                onChange={(e) => setResearchForm((p) => ({ ...p, business_category: e.target.value }))}
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs"
              >
                {[
                  'Small & Medium Business',
                  'Restaurant / Hotel',
                  'Startup',
                  'Software Company',
                  'E-Commerce',
                  'Educational Institution',
                  'Digital Agency',
                  'Local Business',
                ].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                value={researchForm.city}
                onChange={(e) => setResearchForm((p) => ({ ...p, city: e.target.value }))}
                placeholder="City / Location"
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs"
              />
              <input
                value={researchForm.official_website}
                onChange={(e) => setResearchForm((p) => ({ ...p, official_website: e.target.value }))}
                placeholder="Official Website URL"
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs"
              />
              <input
                value={researchForm.verified_email}
                onChange={(e) => setResearchForm((p) => ({ ...p, verified_email: e.target.value }))}
                placeholder="Public Business Email"
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs"
              />
              <input
                value={researchForm.public_phone}
                onChange={(e) => setResearchForm((p) => ({ ...p, public_phone: e.target.value }))}
                placeholder="Public Phone"
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs"
              />
              <input
                value={researchForm.instagram_profile_url}
                onChange={(e) => setResearchForm((p) => ({ ...p, instagram_profile_url: e.target.value }))}
                placeholder="Instagram URL or @username"
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs"
              />
              <input
                value={researchForm.linkedin_company_url}
                onChange={(e) => setResearchForm((p) => ({ ...p, linkedin_company_url: e.target.value }))}
                placeholder="LinkedIn Company URL (/company/...)"
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs"
              />
              <input
                value={researchForm.linkedin_contact_url}
                onChange={(e) => setResearchForm((p) => ({ ...p, linkedin_contact_url: e.target.value }))}
                placeholder="LinkedIn Contact URL (/in/...)"
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs"
              />
              <input
                value={researchForm.recommended_service}
                onChange={(e) => setResearchForm((p) => ({ ...p, recommended_service: e.target.value }))}
                placeholder="Recommended EPINO Services"
                className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-xs sm:col-span-2"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#16A36A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#138A58]"
              >
                Save / Merge to Client DB
              </button>
              {(researchForm.website_tech_stack.length > 0 || researchForm.website_problems.length > 0) && (
                <div className="rounded-lg bg-[#F5F7FB] p-3 text-xs text-[#334155] sm:col-span-2 lg:col-span-3">
                  {researchForm.website_tech_stack.length > 0 && (
                    <p><strong>Detected Tech:</strong> {researchForm.website_tech_stack.join(', ')}</p>
                  )}
                  {researchForm.website_problems.length > 0 && (
                    <p className="mt-1"><strong>Opportunities:</strong> {researchForm.website_problems.join(' • ')}</p>
                  )}
                </div>
              )}
            </form>
          </div>

          {/* Unified Client Records Table */}
          <div className="overflow-x-auto rounded-2xl border border-[#E5EAF2] bg-white shadow-xs">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-[#E5EAF2] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B]">
                <tr>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Location / Category</th>
                  <th className="px-4 py-3">Social Profiles</th>
                  <th className="px-4 py-3">Opportunity / Tech</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF2]">
                {leads.slice(0, 60).map((lead) => (
                  <tr key={lead.lead_id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#17233D]">{lead.company_name}</p>
                      <p className="text-[11px] text-[#64748B]">{lead.official_website || 'No Website'}</p>
                    </td>
                    <td className="px-4 py-3 text-[#475569]">
                      <p>{lead.city || 'Not Found'}</p>
                      <p className="text-[11px] text-[#64748B]">{lead.business_category || lead.industry || '—'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {lead.instagram_profile_url && lead.instagram_profile_url !== 'Not Found' ? (
                          <a href={lead.instagram_profile_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-[#FDF2F8] px-2 py-0.5 text-[10px] font-semibold text-[#DB2777]">
                            <Instagram className="h-3 w-3" /> IG
                          </a>
                        ) : (
                          <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] text-[#94A3B8]">IG: Not Found</span>
                        )}
                        {lead.linkedin_company_url || lead.linkedin_contact_url ? (
                          <a href={lead.linkedin_contact_url || lead.linkedin_company_url || '#'} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-semibold text-[#0A66C2]">
                            <Linkedin className="h-3 w-3" /> LI
                          </a>
                        ) : (
                          <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] text-[#94A3B8]">LI: Not Found</span>
                        )}
                      </div>
                    </td>
                    <td className="max-w-[260px] px-4 py-3 text-[11px] text-[#475569]">
                      {lead.technical_opportunity || (lead.website_problems || []).join('; ') || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-[#EEF4FF] px-2 py-0.5 text-[10px] font-semibold text-[#2457D6]">
                        {lead.overall_client_status || lead.outreach_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleGenerateDrafts(lead.lead_id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#2457D6] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D48B8]"
                      >
                        <Sparkles className="h-3 w-3" /> Draft 3 Channels
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {leads.length === 0 && (
              <p className="p-6 text-center text-xs text-[#64748B]">No matching client records found.</p>
            )}
          </div>
        </div>
      )}

      {/* B. Instagram Leads */}
      {subTab === 'instagram' && (
        <div className="overflow-x-auto rounded-2xl border border-[#E5EAF2] bg-white shadow-xs">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-[#E5EAF2] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Business</th>
                <th className="px-4 py-3">Instagram Handle</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3">API 24h Window</th>
                <th className="px-4 py-3">DM Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF2]">
              {igLeads.map((l) => (
                <tr key={l.lead_id}>
                  <td className="px-4 py-3 font-semibold text-[#17233D]">{l.company_name}</td>
                  <td className="px-4 py-3">@{String(l.instagram_username || '').replace(/^@/, '')}</td>
                  <td className="px-4 py-3 text-[11px]">{l.instagram_verification_status}</td>
                  <td className="px-4 py-3">
                    {isWindowActive(l.instagram_window_expires_at) ? (
                      <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#16A36A]">Active (API OK)</span>
                    ) : (
                      <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">Manual Send Only</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[11px]">{l.instagram_message_status}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <a href={l.instagram_profile_url || '#'} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAF2] px-2.5 py-1 text-[11px] font-semibold text-[#17233D] hover:bg-[#F5F7FB]">
                        <ExternalLink className="h-3 w-3" /> Open IG
                      </a>
                      <button type="button" onClick={() => void handleGenerateDrafts(l.lead_id, 0, ['instagram'])} className="rounded-lg bg-[#DB2777] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#BE185D]">
                        Draft DM
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {igLeads.length === 0 && (
            <p className="p-6 text-center text-xs text-[#64748B]">No Instagram profiles identified yet. Run a website audit or add a verified Instagram URL in tab A.</p>
          )}
        </div>
      )}

      {/* C. LinkedIn Leads */}
      {subTab === 'linkedin' && (
        <div className="overflow-x-auto rounded-2xl border border-[#E5EAF2] bg-white shadow-xs">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-[#E5EAF2] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Company Profile</th>
                <th className="px-4 py-3">Contact Profile</th>
                <th className="px-4 py-3">Message Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF2]">
              {liLeads.map((l) => (
                <tr key={l.lead_id}>
                  <td className="px-4 py-3 font-semibold text-[#17233D]">{l.company_name}</td>
                  <td className="px-4 py-3">
                    {l.linkedin_company_url ? (
                      <a href={l.linkedin_company_url} target="_blank" rel="noreferrer" className="text-[#0A66C2] hover:underline">Open Company</a>
                    ) : 'Not Found'}
                  </td>
                  <td className="px-4 py-3">
                    {l.linkedin_contact_url ? (
                      <a href={l.linkedin_contact_url} target="_blank" rel="noreferrer" className="text-[#0A66C2] hover:underline">Open Contact</a>
                    ) : 'Not Found'}
                  </td>
                  <td className="px-4 py-3 text-[11px]">{l.linkedin_message_status}</td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" onClick={() => void handleGenerateDrafts(l.lead_id, 0, ['linkedin'])} className="rounded-lg bg-[#0A66C2] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#084D93]">
                      Draft Message
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {liLeads.length === 0 && (
            <p className="p-6 text-center text-xs text-[#64748B]">No LinkedIn profiles identified yet. Audit a website or add a public LinkedIn URL in tab A.</p>
          )}
        </div>
      )}

      {/* D. Message Drafts & E. Approved Outreach */}
      {(subTab === 'drafts' || subTab === 'approved') && (
        <div className="space-y-3">
          {(subTab === 'drafts' ? draftMsgs : approvedMsgs).map((msg) => {
            const lead = leads.find((l) => l.lead_id === msg.lead_id);
            const canApiSend = msg.channel === 'instagram' && msg.approval_status === 'approved' && isWindowActive(lead?.instagram_window_expires_at);
            return (
              <div key={msg.id} className="rounded-2xl border border-[#E5EAF2] bg-white p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      msg.channel === 'instagram' ? 'bg-[#FDF2F8] text-[#DB2777]' : msg.channel === 'linkedin' ? 'bg-[#EFF6FF] text-[#0A66C2]' : 'bg-[#EEF4FF] text-[#2457D6]'
                    }`}>
                      {msg.channel === 'instagram' ? <Instagram className="h-3 w-3" /> : msg.channel === 'linkedin' ? <Linkedin className="h-3 w-3" /> : <Mail className="h-3 w-3" />}
                      {msg.channel}
                    </span>
                    <span className="text-sm font-bold text-[#17233D]">{msg.company_name}</span>
                    <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                      {msg.message_status}
                    </span>
                    <span className="text-[10px] text-[#94A3B8]">{msg.generation_engine}</span>
                  </div>
                  <span className="text-[11px] text-[#64748B]">Follow-up: {msg.scheduled_follow_up_date || '—'}</span>
                </div>

                {msg.personalization_notes && (
                  <p className="mt-2 text-[11px] text-[#64748B]">{msg.personalization_notes}</p>
                )}

                {editingMsgId === msg.id ? (
                  <div className="mt-3 space-y-2">
                    {msg.channel === 'email' && (
                      <input
                        value={editingSubject}
                        onChange={(e) => setEditingSubject(e.target.value)}
                        className="w-full rounded-lg border border-[#E5EAF2] px-3 py-1.5 text-xs"
                        placeholder="Email subject"
                      />
                    )}
                    <textarea
                      rows={4}
                      value={editingBody}
                      onChange={(e) => setEditingBody(e.target.value)}
                      className="w-full rounded-lg border border-[#E5EAF2] px-3 py-2 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleUpdateMessage(msg.id, { subject: editingSubject, message_body: editingBody }, 'Draft updated.')}
                        className="rounded-lg bg-[#2457D6] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Save Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingMsgId(null)}
                        className="rounded-lg border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold text-[#64748B]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 rounded-xl bg-[#F8FAFC] p-3 text-xs whitespace-pre-wrap text-[#1E293B]">
                    {msg.subject && <p className="mb-1.5 font-semibold text-[#17233D]">Subject: {msg.subject}</p>}
                    {msg.message_body}
                  </div>
                )}

                {msg.last_error && (
                  <p className="mt-2 text-[11px] font-medium text-[#DC2626]">{msg.last_error}</p>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMsgId(msg.id);
                      setEditingSubject(msg.subject || '');
                      setEditingBody(msg.message_body);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAF2] px-2.5 py-1.5 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(msg)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAF2] px-2.5 py-1.5 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
                  >
                    {copiedId === msg.id ? <Check className="h-3.5 w-3.5 text-[#16A36A]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedId === msg.id ? 'Copied' : 'Copy'}
                  </button>
                  {msg.recipient_profile_url && (
                    <a
                      href={msg.recipient_profile_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAF2] px-2.5 py-1.5 text-xs font-semibold text-[#2457D6] hover:bg-[#EEF4FF]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {msg.channel === 'instagram' ? 'Open Instagram' : msg.channel === 'linkedin' ? 'Open LinkedIn' : 'Open Email'}
                    </a>
                  )}
                  {msg.approval_status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => void handleUpdateMessage(msg.id, { approval_status: 'approved' }, 'Message approved for outreach.')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#16A36A] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#138A58]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                  )}
                  {msg.approval_status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => void handleUpdateMessage(msg.id, { approval_status: 'rejected' }, 'Draft rejected.')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] px-2.5 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  )}
                  {msg.approval_status === 'approved' && msg.message_status !== 'Manually Sent' && msg.message_status !== 'Sent via API' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleUpdateMessage(msg.id, { message_status: 'Manually Sent' }, 'Marked as Manually Sent.')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#2457D6] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D48B8]"
                      >
                        <Check className="h-3.5 w-3.5" /> Confirm Manually Sent
                      </button>
                      {canApiSend && (
                        <button
                          type="button"
                          onClick={() => void handleSendApiReply(msg.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#DB2777] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#BE185D]"
                        >
                          <Send className="h-3.5 w-3.5" /> Send via IG API
                        </button>
                      )}
                    </>
                  )}
                  {msg.message_status !== 'Manually Sent' && msg.message_status !== 'Sent via API' && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteMessage(msg.id)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-[#64748B] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {(subTab === 'drafts' ? draftMsgs : approvedMsgs).length === 0 && (
            <div className="rounded-2xl border border-[#E5EAF2] bg-white p-8 text-center text-xs text-[#64748B]">
              {subTab === 'drafts' ? 'No message drafts yet. Click "Draft 3 Channels" on any client in tab A.' : 'No approved outreach items yet.'}
            </div>
          )}
        </div>
      )}

      {/* F. Follow-ups */}
      {subTab === 'followups' && (
        <div className="overflow-x-auto rounded-2xl border border-[#E5EAF2] bg-white shadow-xs">
          <p className="border-b border-[#E5EAF2] bg-[#F8FAFC] px-4 py-2.5 text-[11px] text-[#64748B]">
            Recommended schedule: Day 1 (Initial) → Day 4 (Follow-up 1) → Day 8 (Follow-up 2) → Day 15 (Final). Reminders never auto-send.
          </p>
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-[#E5EAF2] text-[11px] font-semibold text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Next Follow-up</th>
                <th className="px-4 py-3">Response Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF2]">
              {followups.map((l) => (
                <tr key={l.lead_id}>
                  <td className="px-4 py-3 font-semibold text-[#17233D]">{l.company_name}</td>
                  <td className="px-4 py-3">{fmtDate(l.social_next_followup_date || l.follow_up_date)}</td>
                  <td className="px-4 py-3">{l.response_status}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => void handleGenerateDrafts(l.lead_id, Math.min(3, (l.social_followup_stage || 0) + 1))}
                      className="rounded-lg bg-[#2457D6] px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Draft Follow-up
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {followups.length === 0 && <p className="p-6 text-center text-xs text-[#64748B]">No follow-ups scheduled yet.</p>}
        </div>
      )}

      {/* G. Client Responses */}
      {subTab === 'responses' && (
        <div className="overflow-x-auto rounded-2xl border border-[#E5EAF2] bg-white shadow-xs">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-[#E5EAF2] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Response Status</th>
                <th className="px-4 py-3">Summary</th>
                <th className="px-4 py-3 text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF2]">
              {responseLeads.map((l) => (
                <tr key={l.lead_id}>
                  <td className="px-4 py-3 font-semibold text-[#17233D]">{l.company_name}</td>
                  <td className="px-4 py-3">{l.response_status}</td>
                  <td className="px-4 py-3 text-[11px] text-[#475569]">{l.client_response_summary || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1">
                      <button type="button" onClick={() => void handleUpdateLeadStatus(l.lead_id, { response_status: 'Interested' }, 'Marked Interested')} className="rounded bg-[#ECFDF5] px-2 py-1 text-[10px] font-semibold text-[#16A36A]">Interested</button>
                      <button type="button" onClick={() => void handleUpdateLeadStatus(l.lead_id, { overall_client_status: 'Converted' }, 'Marked Converted')} className="rounded bg-[#EEF4FF] px-2 py-1 text-[10px] font-semibold text-[#2457D6]">Converted</button>
                      <button type="button" onClick={() => void handleUpdateLeadStatus(l.lead_id, { response_status: 'No Further Contact', opt_out_status: true }, 'Marked Opt-Out')} className="rounded bg-[#FEF2F2] px-2 py-1 text-[10px] font-semibold text-[#DC2626]">Opt Out</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {responseLeads.length === 0 && <p className="p-6 text-center text-xs text-[#64748B]">No client responses recorded yet.</p>}
        </div>
      )}

      {/* H. Research History */}
      {subTab === 'history' && (
        <div className="overflow-x-auto rounded-2xl border border-[#E5EAF2] bg-white shadow-xs">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-[#E5EAF2] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Summary</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Merged</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF2]">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="px-4 py-3 text-[11px]">{fmtDate(h.created_at)}</td>
                  <td className="px-4 py-3">{h.query_summary}</td>
                  <td className="px-4 py-3">{h.records_created}</td>
                  <td className="px-4 py-3">{h.records_updated}</td>
                  <td className="px-4 py-3">{h.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {history.length === 0 && <p className="p-6 text-center text-xs text-[#64748B]">No research history recorded yet.</p>}
        </div>
      )}
    </div>
  );
};
