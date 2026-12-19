import { useState, type FormEvent } from 'react';
import { Lock, MessageSquareText, ArrowRight, ShieldCheck, AlertCircle } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { AuthStatusResponse, AuthenticatedUser } from '../types/was';

const LOGIN_VISUAL_URL = '/src/assets/images/login_workspace_visual_1797686538591.jpg';

interface LoginPageProps {
  authStatus: AuthStatusResponse;
  onAuthenticated: (user: AuthenticatedUser) => void;
  onRefreshStatus: () => Promise<void>;
}

export function LoginPage({ authStatus, onAuthenticated, onRefreshStatus }: LoginPageProps) {
  const isSetup = authStatus.needsSetup;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visualFailed, setVisualFailed] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetup && passcode !== confirmPasscode) {
      setError('Passwords do not match. Please re-enter them.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSetup) {
        const res = await apiFetch<{ token: string; user: AuthenticatedUser }>('/api/auth/setup', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim() || 'Workspace Admin',
            email: email.trim(),
            passcode,
          }),
        });
        setAuthToken(res.token);
        await onRefreshStatus();
        onAuthenticated(res.user);
      } else {
        const res = await apiFetch<{ token: string; user: AuthenticatedUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            passcode,
          }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Form Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between px-6 sm:px-12 lg:px-16 py-10">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0">
            <MessageSquareText className="w-5 h-5" aria-hidden="true" />
          </div>
          <span className="font-display font-bold text-xl tracking-tight text-slate-900">
            WAS
          </span>
        </div>

        <div className="w-full max-w-md mx-auto py-10">
          <p className="text-xs font-medium text-[#128C7E] tracking-wide mb-2">
            WhatsApp Smart Scheduler
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 leading-tight">
            {isSetup ? 'Claim your admin workspace' : 'Sign in to your workspace'}
          </h1>
          <p className="mt-3 text-sm text-slate-600 leading-relaxed">
            {isSetup
              ? 'Create the primary administrator account for this server. Passwords are salted and hashed on the backend; once claimed, setup locks automatically.'
              : 'Access connected WhatsApp Business conversations, review incoming messages, and manage your shared sending schedule.'}
          </p>

          {!isSetup && authStatus.emailHint && (
            <p className="mt-3 text-xs text-slate-500">
              Configured admin: <span className="font-mono text-slate-700">{authStatus.emailHint}</span>
              {authStatus.envPasscodeActive ? ' · Managed by server environment' : ''}
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {isSetup && (
              <div>
                <label htmlFor="was-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Admin display name
                </label>
                <input
                  id="was-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Workspace Admin"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
                />
              </div>
            )}

            <div>
              <label htmlFor="was-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                Work email
              </label>
              <input
                id="was-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@company.com"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
              />
            </div>

            <div>
              <label htmlFor="was-passcode" className="block text-sm font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <input
                id="was-passcode"
                type="password"
                required
                minLength={isSetup ? 8 : 1}
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={isSetup ? 'At least 8 characters' : 'Enter your password'}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
              />
            </div>

            {isSetup && (
              <div>
                <label
                  htmlFor="was-passcode-confirm"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Confirm password
                </label>
                <input
                  id="was-passcode-confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Repeat your password"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F172A] hover:bg-[#1E2D48] disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A] focus-visible:ring-offset-2"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              <span>
                {submitting
                  ? isSetup
                    ? 'Creating workspace...'
                    : 'Signing in...'
                  : isSetup
                    ? 'Create Admin Account & Enter'
                    : 'Sign In'}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-slate-200 flex items-start gap-3">
            <ShieldCheck className="w-4.5 h-4.5 text-[#128C7E] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-slate-600 leading-relaxed">
              <p className="font-medium text-slate-800">Official WhatsApp Business Cloud API</p>
              <p className="mt-1">
                Connect an eligible Meta WhatsApp Business account after sign-in using backend environment
                variables (<span className="font-mono">WHATSAPP_ACCESS_TOKEN</span>,{' '}
                <span className="font-mono">WHATSAPP_PHONE_NUMBER_ID</span>). No personal WhatsApp chats are
                accessed.
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          WAS – WhatsApp Smart Scheduler · Meta Business Platform Compliant
        </p>
      </div>

      {/* Right Dark Navy Architectural Visual */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative bg-[#0B1221] overflow-hidden">
        {!visualFailed ? (
          <img
            src={LOGIN_VISUAL_URL}
            alt="Modern glass architecture representing structured messaging workflows"
            referrerPolicy="no-referrer"
            onError={() => setVisualFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-85"
          />
        ) : (
          <div
            className="absolute inset-0 bg-gradient-to-br from-[#080F1D] via-[#0F1F33] to-[#0C2F27]"
            aria-hidden="true"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#080F1D]/95 via-[#080F1D]/55 to-[#080F1D]/30"
          aria-hidden="true"
        />

        <div className="relative z-10 mt-auto p-12 xl:p-16 max-w-2xl text-white">
          <h2 className="text-3xl xl:text-4xl font-bold tracking-tight leading-tight text-white">
            One review queue. One destination. One shared sending time.
          </h2>
          <p className="mt-4 text-sm xl:text-base text-slate-200/90 leading-relaxed max-w-xl">
            Collect incoming updates from multiple eligible WhatsApp Business conversations, filter and
            approve every message manually, block duplicates automatically, and dispatch approved items
            together on a unified schedule.
          </p>

          <div className="mt-10 pt-8 border-t border-white/15 grid grid-cols-3 gap-6">
            <div>
              <p className="font-mono text-xl font-semibold text-white">Multi-chat</p>
              <p className="mt-1 text-xs text-slate-300">Selective webhook ingestion</p>
            </div>
            <div>
              <p className="font-mono text-xl font-semibold text-white">HMAC + ID</p>
              <p className="mt-1 text-xs text-slate-300">Signature & duplicate checks</p>
            </div>
            <div>
              <p className="font-mono text-xl font-semibold text-white">Server API</p>
              <p className="mt-1 text-xs text-slate-300">Credentials stay off client</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
