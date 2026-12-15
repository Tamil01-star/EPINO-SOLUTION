import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Github, Send } from 'lucide-react';
import { COMPANY_INFO } from '../data/company';

interface FormState {
  name: string;
  email: string;
  phone: string;
  company: string;
  projectType: string;
  budget: string;
  description: string;
}

interface FormErrors {
  name?: string;
  email?: string;
  phone?: string;
  company?: string;
  projectType?: string;
  description?: string;
}

const INITIAL_FORM: FormState = {
  name: '',
  email: '',
  phone: '',
  company: '',
  projectType: 'Web Application Development',
  budget: '',
  description: '',
};

const PROJECT_TYPES = [
  'Website Development',
  'Full-Stack Development',
  'Web Application Development',
  'AI Application Development',
  'Dashboard Development',
  'Educational Platform',
  'Business Automation',
  'UI/UX Design',
  'Custom Software Solution',
];

export const ContactForm: React.FC = () => {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<{
    type: 'success' | 'error' | 'not-configured';
    message: string;
    trackingCode?: string;
    trackedEmail?: string;
  } | null>(null);

  const formEndpoint = (import.meta.env.VITE_CONTACT_FORM_ENDPOINT || '/api/contact').trim();

  const validate = (): FormErrors => {
    const nextErrors: FormErrors = {};
    if (form.name.trim().length < 2) {
      nextErrors.name = 'Please enter your full name (at least 2 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = 'Please enter a valid business or personal email address.';
    }
    if (form.company.trim().length < 2) {
      nextErrors.company = 'Please enter your company, institution, or organization name.';
    }
    if (!form.projectType.trim()) {
      nextErrors.projectType = 'Please select a project type.';
    }
    if (form.description.trim().length < 20) {
      nextErrors.description =
        'Please describe your project requirements in at least 20 characters.';
    }
    return nextErrors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitStatus(null);

    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    if (!formEndpoint) {
      setSubmitStatus({
        type: 'not-configured',
        message:
          'Inquiry submission endpoint is not connected yet (VITE_CONTACT_FORM_ENDPOINT is unset). EPINO does not simulate fake submissions—please connect a form backend or reach out via our GitHub profile.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(formEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          company: form.company.trim(),
          projectType: form.projectType,
          budget: form.budget.trim() || 'Not specified',
          description: form.description.trim(),
          source: 'EPINO Corporate Website',
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errPayload?.error || `Server returned status ${response.status}`);
      }

      const payload = (await response.json().catch(() => null)) as {
        trackingCode?: string;
        emailSent?: boolean;
        emailError?: string | null;
      } | null;

      const submittedEmail = form.email.trim();
      const trackingCode = payload?.trackingCode;

      if (payload && payload.emailSent === false) {
        setSubmitStatus({
          type: 'success',
          trackingCode,
          trackedEmail: submittedEmail,
          message:
            'Your project inquiry has been saved to our database. You can track live progress anytime using your registered email.',
        });
      } else {
        setSubmitStatus({
          type: 'success',
          trackingCode,
          trackedEmail: submittedEmail,
          message:
            'Your project inquiry has been delivered successfully. Track live progress anytime using your registered email.',
        });
      }
      setForm(INITIAL_FORM);
      setErrors({});
    } catch (err) {
      setSubmitStatus({
        type: 'error',
        message:
          err instanceof Error
            ? `Unable to submit inquiry (${err.message}). Please try again or contact us through GitHub.`
            : 'Unable to submit inquiry right now. Please try again later.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-sm sm:p-8"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-name" className="block text-xs font-semibold text-[#17233D]">
            Name <span className="text-[#DC2626]">*</span>
          </label>
          <input
            id="contact-name"
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Your full name"
            className="mt-1.5 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#17233D] transition-colors focus:border-[#2457D6] focus:bg-white focus:outline-none"
          />
          {errors.name && <p className="mt-1 text-xs text-[#DC2626]">{errors.name}</p>}
        </div>

        <div>
          <label htmlFor="contact-email" className="block text-xs font-semibold text-[#17233D]">
            Email <span className="text-[#DC2626]">*</span>
          </label>
          <input
            id="contact-email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="name@company.com"
            className="mt-1.5 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#17233D] transition-colors focus:border-[#2457D6] focus:bg-white focus:outline-none"
          />
          {errors.email && <p className="mt-1 text-xs text-[#DC2626]">{errors.email}</p>}
        </div>

        <div>
          <label htmlFor="contact-company" className="block text-xs font-semibold text-[#17233D]">
            Company / Organization <span className="text-[#DC2626]">*</span>
          </label>
          <input
            id="contact-company"
            type="text"
            value={form.company}
            onChange={(e) => setForm({ ...form, company: e.target.value })}
            placeholder="Company or institution name"
            className="mt-1.5 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#17233D] transition-colors focus:border-[#2457D6] focus:bg-white focus:outline-none"
          />
          {errors.company && <p className="mt-1 text-xs text-[#DC2626]">{errors.company}</p>}
        </div>

        <div>
          <label htmlFor="contact-type" className="block text-xs font-semibold text-[#17233D]">
            Project Type <span className="text-[#DC2626]">*</span>
          </label>
          <select
            id="contact-type"
            value={form.projectType}
            onChange={(e) => setForm({ ...form, projectType: e.target.value })}
            className="mt-1.5 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#17233D] transition-colors focus:border-[#2457D6] focus:bg-white focus:outline-none"
          >
            {PROJECT_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
          {errors.projectType && (
            <p className="mt-1 text-xs text-[#DC2626]">{errors.projectType}</p>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-phone" className="block text-xs font-semibold text-[#17233D]">
            Mobile / Phone Number <span className="font-normal text-[#64748B]">(Optional)</span>
          </label>
          <input
            id="contact-phone"
            type="tel"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="+91 98765 43210"
            className="mt-1.5 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#17233D] transition-colors focus:border-[#2457D6] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="contact-budget" className="block text-xs font-semibold text-[#17233D]">
            Budget <span className="font-normal text-[#64748B]">(Optional)</span>
          </label>
          <input
            id="contact-budget"
            type="text"
            value={form.budget}
            onChange={(e) => setForm({ ...form, budget: e.target.value })}
            placeholder="Estimated budget range (optional)"
            className="mt-1.5 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#17233D] transition-colors focus:border-[#2457D6] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-5">
        <label htmlFor="contact-description" className="block text-xs font-semibold text-[#17233D]">
          Project Description <span className="text-[#DC2626]">*</span>
        </label>
        <textarea
          id="contact-description"
          rows={5}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="Outline your goals, target users, core features, and timeline..."
          className="mt-1.5 w-full rounded-lg border border-[#E5EAF2] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#17233D] transition-colors focus:border-[#2457D6] focus:bg-white focus:outline-none"
        />
        {errors.description && (
          <p className="mt-1 text-xs text-[#DC2626]">{errors.description}</p>
        )}
      </div>

      {submitStatus && (
        <div
          role="status"
          className={`mt-5 flex items-start gap-3 rounded-xl border p-4 text-sm ${
            submitStatus.type === 'success'
              ? 'border-[#16A36A]/30 bg-[#ECFDF5] text-[#14532D]'
              : submitStatus.type === 'not-configured'
                ? 'border-[#F59E0B]/40 bg-[#FFFBEB] text-[#78350F]'
                : 'border-[#DC2626]/30 bg-[#FEF2F2] text-[#7F1D1D]'
          }`}
        >
          {submitStatus.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#16A36A]" />
          ) : (
            <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" />
          )}
          <div className="flex-1">
            <p className="leading-relaxed">{submitStatus.message}</p>
            {submitStatus.trackingCode && submitStatus.trackedEmail && (
              <div className="mt-2.5 flex flex-wrap items-center gap-3">
                <span className="rounded-md bg-[#17233D] px-2.5 py-1 font-['JetBrains_Mono'] text-xs font-semibold text-white">
                  ID: {submitStatus.trackingCode}
                </span>
                <Link
                  to={`/track?email=${encodeURIComponent(submitStatus.trackedEmail)}`}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#2457D6] hover:underline"
                >
                  Track Project Status
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-lg bg-[#2457D6] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#1D48B8] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Send className="h-4 w-4" />
          {submitting ? 'Submitting Inquiry...' : 'Submit Inquiry'}
        </button>

        <a
          href={COMPANY_INFO.founder.githubUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-lg border border-[#E5EAF2] bg-white px-5 py-3 text-sm font-semibold text-[#17233D] transition-colors hover:border-[#2457D6]/40 hover:text-[#2457D6]"
        >
          <Github className="h-4 w-4" />
          GitHub Profile
        </a>
      </div>
    </form>
  );
};
