import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Database,
  Edit3,
  Eye,
  EyeOff,
  History,
  Inbox,
  Layers,
  Lock,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useProjectStore } from '../context/ProjectStoreContext';
import {
  InquiryStatus,
  PROJECT_STAGES,
  ProjectCategory,
  ProjectItem,
  ProjectPaymentItem,
  ProjectStatus,
  TrackedInquiry,
} from '../types/project';
import {
  getAdminSessionToken,
  hasInitializedPasscode,
  isAdminAuthenticated,
  logoutAdmin,
  setupLocalAdminPasscode,
  verifyAdminPasscode,
} from '../utils/adminAuth';
import { GmailAutomationPanel } from '../components/admin/GmailAutomationPanel';
import { SocialAcquisitionPanel } from '../components/admin/SocialAcquisitionPanel';
import { PaymentManagementModal } from '../components/admin/PaymentManagementModal';
import { PaymentHistoryPanel } from '../components/admin/PaymentHistoryPanel';

const CATEGORIES: ProjectCategory[] = [
  'Web Applications',
  'UI Design',
  'AI Applications',
  'Educational Platforms',
  'Engineering Projects',
  'Utility Applications',
];

const STATUSES: ProjectStatus[] = [
  'Live Deployed',
  'Source Code Available',
  'Screenshot Pending',
];

interface InquiryDraft {
  name: string;
  email: string;
  phone: string;
  company: string;
  projectType: string;
  budget: string;
  description: string;
  status: InquiryStatus;
  projectStage: string;
  progressPercent: number;
  adminNotes: string;
  estimatedDelivery: string;
  livePreviewUrl: string;
}

const EMPTY_INQUIRY_DRAFT: InquiryDraft = {
  name: '',
  email: '',
  phone: '',
  company: '',
  projectType: 'Web Application Development',
  budget: '',
  description: '',
  status: 'in_progress',
  projectStage: 'Requirement Review',
  progressPercent: 25,
  adminNotes: '',
  estimatedDelivery: '',
  livePreviewUrl: '',
};

const STAGE_DEFAULT_PROGRESS: Record<string, number> = {
  'Inquiry Received': 10,
  'Requirement Review': 25,
  'UI/UX Design': 45,
  Development: 65,
  'Testing & QA': 85,
  'Live Deployed': 95,
  Completed: 100,
};

interface EditorDraft {
  id: string;
  repoName: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
  category: ProjectCategory;
  status: ProjectStatus;
  technologiesText: string;
  githubUrl: string;
  liveUrl: string;
  previewImage: string;
  featuresText: string;
  featured: boolean;
  visible: boolean;
}

const EMPTY_DRAFT: EditorDraft = {
  id: '',
  repoName: '',
  title: '',
  shortDescription: '',
  fullDescription: '',
  category: 'Web Applications',
  status: 'Live Deployed',
  technologiesText: 'React, TypeScript, Tailwind CSS',
  githubUrl: '',
  liveUrl: '',
  previewImage: '/projects/placeholders/engineering-library-placeholder.svg',
  featuresText: '',
  featured: false,
  visible: true,
};

export const AdminDashboardPage: React.FC = () => {
  const {
    projects,
    dbConnected,
    addProject,
    updateProject,
    deleteProject,
    resetProjectsToVerified,
  } = useProjectStore();

  const [authed, setAuthed] = useState<boolean>(() => isAdminAuthenticated());
  const [initialized, setInitialized] = useState<boolean>(() => hasInitializedPasscode());
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmInput, setConfirmInput] = useState('');
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<
    'projects' | 'inquiries' | 'payments' | 'gmail' | 'social'
  >(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'gmail') return 'gmail';
    if (params.get('tab') === 'social') return 'social';
    if (params.get('tab') === 'payments') return 'payments';
    return 'projects';
  });
  const [inquiries, setInquiries] = useState<TrackedInquiry[]>([]);
  const [inquiriesLoading, setInquiriesLoading] = useState(false);
  const [inquiryEditorOpen, setInquiryEditorOpen] = useState(false);
  const [editingInquiryId, setEditingInquiryId] = useState<number | null>(null);
  const [inquiryDraft, setInquiryDraft] = useState<InquiryDraft>(EMPTY_INQUIRY_DRAFT);
  const [inquiryFormError, setInquiryFormError] = useState('');
  const [paymentModalInquiry, setPaymentModalInquiry] = useState<TrackedInquiry | null>(null);

  const handlePaymentsChanged = useCallback(
    (inquiryId: number, payments: ProjectPaymentItem[]) => {
      setInquiries((prev) =>
        prev.map((item) => (item.id === inquiryId ? { ...item, payments } : item))
      );
    },
    []
  );

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditorDraft>(EMPTY_DRAFT);
  const [formError, setFormError] = useState('');
  const [bannerMessage, setBannerMessage] = useState('');

  const loadInquiries = useCallback(async () => {
    const token = getAdminSessionToken();
    if (!token) return;
    setInquiriesLoading(true);
    try {
      const res = await fetch('/api/inquiries', {
        headers: { 'x-admin-token': token },
      });
      if (res.ok) {
        const data = (await res.json()) as { inquiries?: TrackedInquiry[] };
        setInquiries(Array.isArray(data.inquiries) ? data.inquiries : []);
      }
    } catch {
      // Ignore if offline
    } finally {
      setInquiriesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authed) {
      void loadInquiries();
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('gmail_connected') === '1') {
      setBannerMessage(`Connected Gmail account: ${params.get('email') || 'epinosolutions@gmail.com'}`);
      setActiveTab('gmail');
    } else if (params.get('gmail_error')) {
      setBannerMessage(`Gmail OAuth notice: ${params.get('gmail_error')}`);
      setActiveTab('gmail');
    }
  }, [authed, loadInquiries]);

  const handleInquiryStatusChange = async (id: number, status: InquiryStatus) => {
    const token = getAdminSessionToken();
    if (!token) return;
    setInquiries((prev) => prev.map((inq) => (inq.id === id ? { ...inq, status } : inq)));
    try {
      const res = await fetch(`/api/inquiries?id=${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({ id, status }),
      });
      if (res.ok) {
        const data = (await res.json()) as { inquiry?: TrackedInquiry };
        if (data.inquiry) {
          setInquiries((prev) => prev.map((inq) => (inq.id === id ? data.inquiry! : inq)));
        }
      }
    } catch {
      // Keep UI updated cleanly
    }
  };

  const openCreateInquiryModal = () => {
    setEditingInquiryId(null);
    setInquiryDraft(EMPTY_INQUIRY_DRAFT);
    setInquiryFormError('');
    setInquiryEditorOpen(true);
  };

  const openEditInquiryModal = (inq: TrackedInquiry) => {
    setEditingInquiryId(inq.id);
    setInquiryDraft({
      name: inq.name,
      email: inq.email,
      phone: inq.phone || '',
      company: inq.company,
      projectType: inq.projectType,
      budget: inq.budget || '',
      description: inq.description,
      status: inq.status,
      projectStage: inq.projectStage,
      progressPercent: inq.progressPercent,
      adminNotes: inq.adminNotes || '',
      estimatedDelivery: inq.estimatedDelivery || '',
      livePreviewUrl: inq.livePreviewUrl || '',
    });
    setInquiryFormError('');
    setInquiryEditorOpen(true);
  };

  const handleSaveInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setInquiryFormError('');
    const token = getAdminSessionToken();
    if (!token) return;

    if (inquiryDraft.name.trim().length < 2) {
      setInquiryFormError('Customer name is required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inquiryDraft.email.trim())) {
      setInquiryFormError('Valid customer email is required for project tracking.');
      return;
    }
    if (inquiryDraft.company.trim().length < 2) {
      setInquiryFormError('Company / Organization is required.');
      return;
    }
    if (inquiryDraft.description.trim().length < 10) {
      setInquiryFormError('Project description must be at least 10 characters.');
      return;
    }

    const bodyPayload = {
      id: editingInquiryId,
      name: inquiryDraft.name.trim(),
      email: inquiryDraft.email.trim(),
      phone: inquiryDraft.phone.trim(),
      company: inquiryDraft.company.trim(),
      projectType: inquiryDraft.projectType.trim(),
      budget: inquiryDraft.budget.trim() || null,
      description: inquiryDraft.description.trim(),
      status: inquiryDraft.status,
      projectStage: inquiryDraft.projectStage,
      progressPercent: Number(inquiryDraft.progressPercent),
      adminNotes: inquiryDraft.adminNotes.trim(),
      estimatedDelivery: inquiryDraft.estimatedDelivery.trim(),
      livePreviewUrl: inquiryDraft.livePreviewUrl.trim(),
    };

    try {
      const res = await fetch(
        editingInquiryId ? `/api/inquiries?id=${editingInquiryId}` : '/api/inquiries',
        {
          method: editingInquiryId ? 'PATCH' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-token': token,
          },
          body: JSON.stringify(bodyPayload),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        inquiry?: TrackedInquiry;
        error?: string;
      } | null;

      if (!res.ok || !data?.inquiry) {
        setInquiryFormError(data?.error || 'Failed to save client project tracking record.');
        return;
      }

      if (editingInquiryId) {
        setInquiries((prev) =>
          prev.map((inq) => (inq.id === editingInquiryId ? data.inquiry! : inq))
        );
        setBannerMessage(`Updated tracking for ${data.inquiry.trackingCode} (${data.inquiry.email}).`);
      } else {
        setInquiries((prev) => [data.inquiry!, ...prev]);
        setBannerMessage(
          `Created tracked project ${data.inquiry.trackingCode} for ${data.inquiry.email}.`
        );
      }
      setInquiryEditorOpen(false);
    } catch {
      setInquiryFormError('Network error while saving to database.');
    }
  };

  const handleDeleteInquiry = async (inq: TrackedInquiry) => {
    const token = getAdminSessionToken();
    if (!token) return;
    setInquiries((prev) => prev.filter((item) => item.id !== inq.id));
    try {
      await fetch(`/api/inquiries?id=${inq.id}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': token },
      });
      setBannerMessage(`Deleted inquiry ${inq.trackingCode}.`);
    } catch {
      // Ignore network errors
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (!initialized) {
      if (passcodeInput.trim().length < 6) {
        setAuthError('Create an administrator passcode of at least 6 characters.');
        return;
      }
      if (passcodeInput !== confirmInput) {
        setAuthError('Passcodes do not match.');
        return;
      }
      await setupLocalAdminPasscode(passcodeInput);
      setInitialized(true);
      setAuthed(true);
      setPasscodeInput('');
      setConfirmInput('');
      return;
    }

    const ok = await verifyAdminPasscode(passcodeInput);
    if (!ok) {
      setAuthError('Invalid administrator passcode.');
      return;
    }
    setAuthed(true);
    setPasscodeInput('');
  };

  const handleLogout = () => {
    logoutAdmin();
    setAuthed(false);
  };

  const openCreateModal = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setFormError('');
    setEditorOpen(true);
  };

  const openEditModal = (project: ProjectItem) => {
    setEditingId(project.id);
    setDraft({
      id: project.id,
      repoName: project.repoName,
      title: project.title,
      shortDescription: project.shortDescription,
      fullDescription: project.fullDescription,
      category: project.category,
      status: project.status,
      technologiesText: project.technologies.join(', '),
      githubUrl: project.githubUrl,
      liveUrl: project.liveUrl || '',
      previewImage: project.previewImage,
      featuresText: project.features.join('\n'),
      featured: project.featured,
      visible: project.visible,
    });
    setFormError('');
    setEditorOpen(true);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Uploaded preview image must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraft((prev) => ({ ...prev, previewImage: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (draft.title.trim().length < 2) {
      setFormError('Project title is required.');
      return;
    }
    if (draft.shortDescription.trim().length < 10) {
      setFormError('Short description must be at least 10 characters.');
      return;
    }

    const technologies = draft.technologiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const features = draft.featuresText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const liveUrlTrimmed = draft.liveUrl.trim();
    const payload: ProjectItem = {
      id: editingId || `epino-${Date.now()}`,
      repoName: draft.repoName.trim() || draft.title.trim().toLowerCase().replace(/\s+/g, '-'),
      title: draft.title.trim(),
      shortDescription: draft.shortDescription.trim(),
      fullDescription: draft.fullDescription.trim() || draft.shortDescription.trim(),
      category: draft.category,
      status: liveUrlTrimmed ? draft.status : 'Source Code Available',
      technologies: technologies.length > 0 ? technologies : ['React'],
      githubUrl: draft.githubUrl.trim(),
      liveUrl: liveUrlTrimmed || null,
      previewImage:
        draft.previewImage.trim() || '/projects/placeholders/engineering-library-placeholder.svg',
      hasRealScreenshot: !draft.previewImage.includes('placeholder'),
      features: features.length > 0 ? features : [draft.shortDescription.trim()],
      featured: draft.featured,
      visible: draft.visible,
      sourceType: editingId ? 'verified-portfolio' : 'admin-added',
    };

    if (editingId) {
      await updateProject(editingId, payload);
      setBannerMessage(`Updated "${payload.title}" in database.`);
    } else {
      await addProject(payload);
      setBannerMessage(`Added "${payload.title}" to the EPINO database.`);
    }
    setEditorOpen(false);
  };

  if (!authed) {
    return (
      <section className="bg-[#F5F7FB] py-20 sm:py-28">
        <div className="mx-auto max-w-md px-4">
          <div className="rounded-2xl border border-[#E5EAF2] bg-white p-7 shadow-sm sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#2457D6]">
              <Lock className="h-6 w-6" />
            </div>

            <h1 className="mt-4 text-2xl font-bold text-[#17233D]">
              EPINO Internal Project Console
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
              {initialized
                ? 'Administrator authentication is required to add, edit, or manage EPINO portfolio projects and inquiries.'
                : 'Initialize a local SHA-256 administrator passcode (or set VITE_ADMIN_PASSCODE_HASH in .env) to lock this management console.'}
            </p>

            <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-passcode"
                  className="block text-xs font-semibold text-[#17233D]"
                >
                  {initialized ? 'Administrator Passcode' : 'Create Administrator Passcode'}
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Enter passcode"
                  autoComplete="current-password"
                  className="mt-1.5 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                />
              </div>

              {!initialized && (
                <div>
                  <label
                    htmlFor="admin-passcode-confirm"
                    className="block text-xs font-semibold text-[#17233D]"
                  >
                    Confirm Passcode
                  </label>
                  <input
                    id="admin-passcode-confirm"
                    type="password"
                    value={confirmInput}
                    onChange={(e) => setConfirmInput(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="mt-1.5 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              {authError && <p className="text-xs font-medium text-[#DC2626]">{authError}</p>}

              <button
                type="submit"
                className="w-full rounded-lg bg-[#2457D6] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D48B8]"
              >
                {initialized ? 'Sign In to Dashboard' : 'Initialize & Sign In'}
              </button>
            </form>
          </div>
        </div>
    </section>
    );
  }

  return (
    <section className="bg-[#F5F7FB] py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold tracking-wider text-[#2457D6] uppercase">
                Authenticated Administrator Console
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  dbConnected
                    ? 'bg-[#ECFDF5] text-[#16A36A]'
                    : 'bg-[#FEF3C7] text-[#B45309]'
                }`}
              >
                <Database className="h-3 w-3" />
                {dbConnected ? 'Neon PostgreSQL Connected' : 'Local Cache Mode'}
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-bold text-[#17233D]">
              EPINO Project Management Dashboard
            </h1>
            <p className="mt-1 text-xs text-[#64748B]">
              Total: {projects.length} projects • Visible: {projects.filter((p) => p.visible).length} •
              Featured: {projects.filter((p) => p.featured).length} • Inquiries: {inquiries.length}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === 'projects' && (
              <>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2457D6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D48B8]"
                >
                  <Plus className="h-4 w-4" />
                  Add Project
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void resetProjectsToVerified();
                    setBannerMessage('Restored catalog to verified baseline in database.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Baseline
                </button>
              </>
            )}
            {activeTab === 'inquiries' && (
              <>
                <button
                  type="button"
                  onClick={openCreateInquiryModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2457D6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D48B8]"
                >
                  <Plus className="h-4 w-4" />
                  Add Client Project
                </button>
                <button
                  type="button"
                  onClick={() => void loadInquiries()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${inquiriesLoading ? 'animate-spin' : ''}`} />
                  Refresh Tracking
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#64748B] hover:text-[#DC2626]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('projects')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'projects'
                ? 'bg-[#2457D6] text-white shadow-xs'
                : 'border border-[#E5EAF2] bg-white text-[#64748B] hover:text-[#17233D]'
            }`}
          >
            <Layers className="h-4 w-4" />
            Projects Catalog ({projects.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('inquiries');
              void loadInquiries();
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'inquiries'
                ? 'bg-[#2457D6] text-white shadow-xs'
                : 'border border-[#E5EAF2] bg-white text-[#64748B] hover:text-[#17233D]'
            }`}
          >
            <Inbox className="h-4 w-4" />
            Client Tracking & Inquiries ({inquiries.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'payments'
                ? 'bg-[#2457D6] text-white shadow-xs'
                : 'border border-[#E5EAF2] bg-white text-[#64748B] hover:text-[#17233D]'
            }`}
          >
            <History className="h-4 w-4" />
            Payment History
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('gmail')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'gmail'
                ? 'bg-[#2457D6] text-white shadow-xs'
                : 'border border-[#E5EAF2] bg-white text-[#64748B] hover:text-[#17233D]'
            }`}
          >
            <Mail className="h-4 w-4" />
            Client Intelligence & Gmail Automation
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('social')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'social'
                ? 'bg-[#2457D6] text-white shadow-xs'
                : 'border border-[#E5EAF2] bg-white text-[#64748B] hover:text-[#17233D]'
            }`}
          >
            <Share2 className="h-4 w-4" />
            Social Media Client Acquisition
          </button>
        </div>

        {bannerMessage && (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-[#16A36A]/30 bg-[#ECFDF5] px-4 py-3 text-sm text-[#14532D]">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
              {bannerMessage}
            </span>
            <button
              type="button"
              onClick={() => setBannerMessage('')}
              className="text-xs font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'payments' ? (
          <PaymentHistoryPanel />
        ) : activeTab === 'social' ? (
          <SocialAcquisitionPanel />
        ) : activeTab === 'gmail' ? (
          <GmailAutomationPanel onNotify={(msg) => setBannerMessage(msg)} />
        ) : activeTab === 'projects' ? (
          <div className="mt-5 overflow-hidden rounded-2xl border border-[#E5EAF2] bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E5EAF2] bg-[#F5F7FB] text-xs font-bold tracking-wider text-[#64748B] uppercase">
                  <tr>
                    <th className="px-5 py-3.5">Project</th>
                    <th className="px-4 py-3.5">Category</th>
                    <th className="px-4 py-3.5">Links</th>
                    <th className="px-4 py-3.5 text-center">Featured</th>
                    <th className="px-4 py-3.5 text-center">Visibility</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF2]">
                  {projects.map((proj) => (
                    <tr key={proj.id} className="hover:bg-[#F9FBFF]">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={proj.previewImage}
                            alt={proj.title}
                            className="h-11 w-18 shrink-0 rounded-lg border border-[#E5EAF2] object-cover"
                          />
                          <div>
                            <p className="font-semibold text-[#17233D]">{proj.title}</p>
                            <p className="text-[11px] text-[#64748B]">{proj.status}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <span className="rounded-md bg-[#EEF4FF] px-2.5 py-1 text-xs font-semibold text-[#2457D6]">
                          {proj.category}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-xs">
                        {proj.liveUrl ? (
                          <a
                            href={proj.liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-[#16A36A] hover:underline"
                          >
                            Live URL ↗
                          </a>
                        ) : (
                          <span className="text-[#64748B]">In-House Build</span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-center">
                        <button
                          type="button"
                          onClick={() => void updateProject(proj.id, { featured: !proj.featured })}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                            proj.featured
                              ? 'bg-[#FEF3C7] text-[#B45309]'
                              : 'bg-[#F5F7FB] text-[#64748B]'
                          }`}
                          title="Toggle featured"
                        >
                          <Star className="h-3.5 w-3.5" />
                          {proj.featured ? 'Featured' : 'Standard'}
                        </button>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <button
                          type="button"
                          onClick={() => void updateProject(proj.id, { visible: !proj.visible })}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                            proj.visible
                              ? 'bg-[#ECFDF5] text-[#16A36A]'
                              : 'bg-[#F5F7FB] text-[#64748B]'
                          }`}
                          title="Toggle public visibility"
                        >
                          {proj.visible ? (
                            <>
                              <Eye className="h-3.5 w-3.5" /> Public
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5" /> Hidden
                            </>
                          )}
                        </button>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(proj)}
                            className="rounded-lg border border-[#E5EAF2] p-2 text-[#17233D] hover:border-[#2457D6]/40 hover:text-[#2457D6]"
                            aria-label={`Edit ${proj.title}`}
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void deleteProject(proj.id);
                              setBannerMessage(`Removed "${proj.title}" from database.`);
                            }}
                            className="rounded-lg border border-[#E5EAF2] p-2 text-[#64748B] hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                            aria-label={`Delete ${proj.title}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {inquiries.length === 0 ? (
              <div className="rounded-2xl border border-[#E5EAF2] bg-white p-12 text-center">
                <p className="text-base font-bold text-[#17233D]">No Contact Inquiries Yet</p>
                <p className="mt-1 text-sm text-[#64748B]">
                  Inquiries submitted from the public Contact page will appear here directly from
                  Neon PostgreSQL.
                </p>
              </div>
            ) : (
              inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs"
                >
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#17233D] px-2 py-0.5 font-['JetBrains_Mono'] text-xs font-semibold text-white">
                          {inq.trackingCode}
                        </span>
                        <h3 className="text-base font-bold text-[#17233D]">{inq.name}</h3>
                        <span className="text-xs text-[#64748B]">• {inq.company}</span>
                        <span className="rounded-md bg-[#EEF4FF] px-2 py-0.5 text-xs font-semibold text-[#2457D6]">
                          {inq.projectType}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#64748B]">
                        <span className="font-semibold text-[#17233D]">{inq.email}</span>
                        {inq.phone ? (
                          <>
                            {' • '}
                            <a
                              href={`tel:${inq.phone}`}
                              className="font-semibold text-[#2457D6] hover:underline"
                            >
                              {inq.phone}
                            </a>
                          </>
                        ) : null}
                        {inq.budget ? ` • Budget: ${inq.budget}` : ''} •{' '}
                        {new Date(inq.createdAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={inq.status}
                        onChange={(e) =>
                          void handleInquiryStatusChange(inq.id, e.target.value as InquiryStatus)
                        }
                        aria-label={`Status for inquiry from ${inq.name}`}
                        className="rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-1.5 text-xs font-semibold text-[#17233D] focus:border-[#2457D6] focus:outline-none"
                      >
                        <option value="new">New</option>
                        <option value="reviewed">Reviewed</option>
                        <option value="in_progress">In Progress</option>
                        <option value="testing">Testing & QA</option>
                        <option value="responded">Responded</option>
                        <option value="completed">Completed</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => openEditInquiryModal(inq)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#2457D6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D48B8]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Update Progress
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentModalInquiry(inq)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFD3FA] bg-[#EEF4FF] px-3 py-1.5 text-xs font-semibold text-[#2457D6] hover:bg-[#DBEAFE]"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Payment Management
                        {inq.payments && inq.payments.length > 0 ? ` (${inq.payments.length})` : ''}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteInquiry(inq)}
                        className="rounded-lg border border-[#E5EAF2] p-1.5 text-[#64748B] hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                        aria-label={`Delete inquiry ${inq.trackingCode}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-3">
                      <p className="text-[11px] font-semibold text-[#64748B] uppercase">Stage</p>
                      <p className="mt-0.5 text-xs font-bold text-[#17233D]">{inq.projectStage}</p>
                    </div>
                    <div className="rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-3">
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span className="text-[#64748B] uppercase">Progress</span>
                        <span className="text-[#2457D6]">{inq.progressPercent}%</span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E5EAF2]">
                        <div
                          className="h-full rounded-full bg-[#2457D6]"
                          style={{ width: `${inq.progressPercent}%` }}
                        />
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-3">
                      <p className="text-[11px] font-semibold text-[#64748B] uppercase">
                        Estimated Delivery
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-[#17233D]">
                        {inq.estimatedDelivery || 'Not set'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-3">
                      <p className="text-[11px] font-semibold text-[#64748B] uppercase">
                        Payment Status
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-[#17233D]">
                        {inq.payments && inq.payments.length > 0
                          ? inq.payments[0].paymentEnabled
                            ? `${inq.payments[0].paymentStatus} (${inq.payments[0].currency} ${inq.payments[0].requestedAmount.toLocaleString('en-IN')})`
                            : 'Disabled'
                          : 'Disabled'}
                      </p>
                    </div>
                  </div>

                  {inq.adminNotes && (
                    <div className="mt-3 rounded-xl border border-[#BFD3FA] bg-[#EEF4FF] px-3.5 py-2.5 text-xs text-[#17233D]">
                      <span className="font-bold text-[#2457D6]">Client Update Note:</span>{' '}
                      {inq.adminNotes}
                    </div>
                  )}

                  <p className="mt-3 rounded-xl border border-[#E5EAF2] bg-[#F5F7FB] p-3.5 text-sm leading-relaxed text-[#17233D]">
                    {inq.description}
                  </p>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#17233D]/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5EAF2] pb-4">
              <h2 className="text-xl font-bold text-[#17233D]">
                {editingId ? 'Edit Project' : 'Add New Project'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-lg border border-[#E5EAF2] p-2 text-[#64748B] hover:text-[#17233D]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProject} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#17233D]">
                    Project Title *
                  </label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#17233D]">Category</label>
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      setDraft({ ...draft, category: e.target.value as ProjectCategory })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#17233D]">Status</label>
                  <select
                    value={draft.status}
                    onChange={(e) =>
                      setDraft({ ...draft, status: e.target.value as ProjectStatus })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17233D]">
                  Live Deployment URL (Optional)
                </label>
                <input
                  type="url"
                  value={draft.liveUrl}
                  onChange={(e) => setDraft({ ...draft, liveUrl: e.target.value })}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17233D]">
                  Short Description *
                </label>
                <textarea
                  rows={2}
                  value={draft.shortDescription}
                  onChange={(e) => setDraft({ ...draft, shortDescription: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17233D]">
                  Full Description
                </label>
                <textarea
                  rows={3}
                  value={draft.fullDescription}
                  onChange={(e) => setDraft({ ...draft, fullDescription: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17233D]">
                  Technologies (comma-separated)
                </label>
                <input
                  type="text"
                  value={draft.technologiesText}
                  onChange={(e) => setDraft({ ...draft, technologiesText: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17233D]">
                  Preview Image (URL or Upload Screenshot)
                </label>
                <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={draft.previewImage}
                    onChange={(e) => setDraft({ ...draft, previewImage: e.target.value })}
                    className="flex-1 rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  />
                  <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF2] bg-white px-3.5 py-2 text-xs font-semibold text-[#17233D] hover:bg-[#F5F7FB]">
                    <Upload className="h-3.5 w-3.5 text-[#2457D6]" />
                    Upload Image
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17233D]">
                  <input
                    type="checkbox"
                    checked={draft.visible}
                    onChange={(e) => setDraft({ ...draft, visible: e.target.checked })}
                    className="h-4 w-4 accent-[#2457D6]"
                  />
                  Visible on Public Website
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17233D]">
                  <input
                    type="checkbox"
                    checked={draft.featured}
                    onChange={(e) => setDraft({ ...draft, featured: e.target.checked })}
                    className="h-4 w-4 accent-[#2457D6]"
                  />
                  Featured on Home Page
                </label>
              </div>

              {formError && <p className="text-xs font-medium text-[#DC2626]">{formError}</p>}

              <div className="flex justify-end gap-3 border-t border-[#E5EAF2] pt-4">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="rounded-lg border border-[#E5EAF2] px-4 py-2 text-xs font-semibold text-[#64748B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#2457D6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D48B8]"
                >
                  {editingId ? 'Save Changes' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Client Tracking / Inquiry Editor Modal */}
      {inquiryEditorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#17233D]/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5EAF2] pb-4">
              <h2 className="text-xl font-bold text-[#17233D]">
                {editingInquiryId ? 'Update Client Project & Tracking' : 'Add Tracked Client Project'}
              </h2>
              <button
                type="button"
                onClick={() => setInquiryEditorOpen(false)}
                className="rounded-lg border border-[#E5EAF2] p-2 text-[#64748B] hover:text-[#17233D]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveInquiry} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#17233D]">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    value={inquiryDraft.name}
                    onChange={(e) => setInquiryDraft({ ...inquiryDraft, name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17233D]">
                    Registered Email ID *
                  </label>
                  <input
                    type="email"
                    value={inquiryDraft.email}
                    onChange={(e) => setInquiryDraft({ ...inquiryDraft, email: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#17233D]">
                    Mobile / Phone Number
                  </label>
                  <input
                    type="tel"
                    value={inquiryDraft.phone}
                    onChange={(e) => setInquiryDraft({ ...inquiryDraft, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#17233D]">
                    Company / Organization *
                  </label>
                  <input
                    type="text"
                    value={inquiryDraft.company}
                    onChange={(e) =>
                      setInquiryDraft({ ...inquiryDraft, company: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#17233D]">
                    Project Type *
                  </label>
                  <input
                    type="text"
                    value={inquiryDraft.projectType}
                    onChange={(e) =>
                      setInquiryDraft({ ...inquiryDraft, projectType: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#17233D]">Status</label>
                  <select
                    value={inquiryDraft.status}
                    onChange={(e) =>
                      setInquiryDraft({
                        ...inquiryDraft,
                        status: e.target.value as InquiryStatus,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  >
                    <option value="new">New</option>
                    <option value="reviewed">Under Review</option>
                    <option value="in_progress">In Progress</option>
                    <option value="testing">Testing & QA</option>
                    <option value="responded">Responded</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#17233D]">
                    Project Milestone Stage
                  </label>
                  <select
                    value={inquiryDraft.projectStage}
                    onChange={(e) => {
                      const stage = e.target.value;
                      setInquiryDraft({
                        ...inquiryDraft,
                        projectStage: stage,
                        progressPercent:
                          STAGE_DEFAULT_PROGRESS[stage] ?? inquiryDraft.progressPercent,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  >
                    {PROJECT_STAGES.map((stage) => (
                      <option key={stage} value={stage}>
                        {stage}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#17233D]">
                    Completion Progress
                  </label>
                  <span className="font-['JetBrains_Mono'] text-xs font-bold text-[#2457D6]">
                    {inquiryDraft.progressPercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={inquiryDraft.progressPercent}
                  onChange={(e) =>
                    setInquiryDraft({
                      ...inquiryDraft,
                      progressPercent: Number(e.target.value),
                    })
                  }
                  className="mt-2 w-full accent-[#2457D6]"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#17233D]">
                    Estimated Delivery / Timeline
                  </label>
                  <input
                    type="text"
                    value={inquiryDraft.estimatedDelivery}
                    onChange={(e) =>
                      setInquiryDraft({ ...inquiryDraft, estimatedDelivery: e.target.value })
                    }
                    placeholder="e.g., Dec 28, 2026"
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17233D]">
                    Live / Staging Preview URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={inquiryDraft.livePreviewUrl}
                    onChange={(e) =>
                      setInquiryDraft({ ...inquiryDraft, livePreviewUrl: e.target.value })
                    }
                    placeholder="https://..."
                    className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17233D]">
                  Client-Visible Progress Update Notes
                </label>
                <textarea
                  rows={2}
                  value={inquiryDraft.adminNotes}
                  onChange={(e) =>
                    setInquiryDraft({ ...inquiryDraft, adminNotes: e.target.value })
                  }
                  placeholder="Share milestone updates visible to the customer on /track..."
                  className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17233D]">
                  Project Description *
                </label>
                <textarea
                  rows={3}
                  value={inquiryDraft.description}
                  onChange={(e) =>
                    setInquiryDraft({ ...inquiryDraft, description: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3 py-2 text-sm text-[#17233D] focus:border-[#2457D6] focus:bg-white focus:outline-none"
                />
              </div>

              {inquiryFormError && (
                <p className="text-xs font-medium text-[#DC2626]">{inquiryFormError}</p>
              )}

              <div className="flex justify-end gap-3 border-t border-[#E5EAF2] pt-4">
                <button
                  type="button"
                  onClick={() => setInquiryEditorOpen(false)}
                  className="rounded-lg border border-[#E5EAF2] px-4 py-2 text-xs font-semibold text-[#64748B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#2457D6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D48B8]"
                >
                  {editingInquiryId ? 'Save Tracking Update' : 'Create Tracked Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {paymentModalInquiry && (
        <PaymentManagementModal
          inquiry={paymentModalInquiry}
          onClose={() => setPaymentModalInquiry(null)}
          onPaymentsChanged={handlePaymentsChanged}
          onNotify={(msg) => setBannerMessage(msg)}
        />
      )}
    </section>
  );
};
