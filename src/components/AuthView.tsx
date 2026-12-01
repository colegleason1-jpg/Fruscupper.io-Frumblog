import React, { useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, Wallet } from 'lucide-react';
import type { ChainAccountRole } from '../theta0/blockchain';

interface AuthViewProps {
  requiresSetup: boolean;
  envConfigured: boolean;
  initialMode?: ChainAccountRole;
  onCancel: () => void;
  onAuthenticated: (
    token: string,
    username: string,
    role: ChainAccountRole,
    walletAddress: string
  ) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  requiresSetup,
  envConfigured,
  initialMode = 'public',
  onCancel,
  onAuthenticated,
}) => {
  const [accountType, setAccountType] = useState<ChainAccountRole>(initialMode);
  const [publicAction, setPublicAction] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState(initialMode === 'admin' ? 'admin' : '');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const switchAccountType = (next: ChainAccountRole) => {
    setAccountType(next);
    setError(null);
    setPasscode('');
    setUsername(next === 'admin' ? 'admin' : '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (!trimmedUser || !passcode) {
      setError('Username and passcode are required.');
      return;
    }

    const isRegistering =
      (accountType === 'admin' && requiresSetup) ||
      (accountType === 'public' && publicAction === 'register');

    if (isRegistering && passcode.length < 8) {
      setError('Passcode must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      let endpoint = '/api/auth/login';
      if (accountType === 'admin') {
        endpoint = requiresSetup ? '/api/auth/setup' : '/api/auth/login';
      } else {
        endpoint =
          publicAction === 'register'
            ? '/api/auth/public/register'
            : '/api/auth/public/login';
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, passcode }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        role?: ChainAccountRole;
        walletAddress?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.username || !data.role || !data.walletAddress) {
        setError(data.error || 'Authentication failed.');
        return;
      }
      onAuthenticated(data.token, data.username, data.role, data.walletAddress);
    } catch {
      setError('Unable to reach authentication server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-6 py-12 md:py-20">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-950 whitespace-nowrap"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Dispatches
      </button>

      <div className="mt-8 rounded-lg border border-zinc-200 bg-white p-6 md:p-8">
        {/* Account Type Switcher */}
        <div
          role="tablist"
          aria-label="Account Role"
          className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={accountType === 'public'}
            onClick={() => switchAccountType('public')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
              accountType === 'public'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
            Public Account
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={accountType === 'admin'}
            onClick={() => switchAccountType('admin')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
              accountType === 'admin'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Admin Account
          </button>
        </div>

        <div className="mt-6 flex items-center gap-2.5 text-xs font-medium tracking-widest text-[#1E3A8A] uppercase">
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <span>
            {accountType === 'admin'
              ? requiresSetup
                ? 'First-Run Admin Setup'
                : 'Admin & Chain Governance'
              : publicAction === 'register'
                ? 'Create Ecosystem Wallet'
                : 'Public Wallet Sign In'}
          </span>
        </div>

        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-zinc-950">
          {accountType === 'admin'
            ? requiresSetup
              ? 'Claim Admin Access'
              : 'Sign in as Admin'
            : publicAction === 'register'
              ? 'Open a Public FRUM Wallet'
              : 'Sign in to Ecosystem Wallet'}
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-zinc-600">
          {accountType === 'admin'
            ? requiresSetup
              ? 'No ADMIN_PASSCODE is set in .env yet. Claim admin access to unlock publishing, blockchain governance control, and full public wallet features.'
              : envConfigured
                ? 'Verify against your .env admin credentials for Dispatch Studio, Chain Control, and full wallet access.'
                : 'Enter your claimed admin credentials for Dispatch Studio, Chain Control, and full wallet access.'
            : 'Public accounts receive an audited frum1... wallet to buy FRUM utility credits via Stripe, redeem ecosystem services, and verify chain cryptography—with governance locked strictly to Admin.'}
        </p>

        {accountType === 'public' && (
          <div className="mt-4 flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => {
                setPublicAction('login');
                setError(null);
              }}
              className={`font-medium ${
                publicAction === 'login'
                  ? 'text-[#1E3A8A] underline underline-offset-4'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              Existing Public Account
            </button>
            <span className="text-zinc-300">·</span>
            <button
              type="button"
              onClick={() => {
                setPublicAction('register');
                setError(null);
              }}
              className={`font-medium ${
                publicAction === 'register'
                  ? 'text-[#1E3A8A] underline underline-offset-4'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              Create New Public Account
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="auth-username"
              className="block text-xs font-medium text-zinc-700"
            >
              Username
            </label>
            <input
              id="auth-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (error) setError(null);
              }}
              placeholder={
                accountType === 'admin' ? 'admin' : 'e.g. alice_research'
              }
              className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#1E3A8A] focus:outline-none"
              required
            />
          </div>

          <div>
            <label
              htmlFor="auth-passcode"
              className="block text-xs font-medium text-zinc-700"
            >
              Passcode
            </label>
            <input
              id="auth-passcode"
              type="password"
              autoComplete={
                (accountType === 'admin' && requiresSetup) ||
                (accountType === 'public' && publicAction === 'register')
                  ? 'new-password'
                  : 'current-password'
              }
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Minimum 8 characters"
              className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#1E3A8A] focus:outline-none"
              required
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#1E3A8A] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E3A8A]/90 disabled:opacity-60"
          >
            {submitting
              ? 'Verifying...'
              : accountType === 'admin'
                ? requiresSetup
                  ? 'Claim Admin Account'
                  : 'Sign In as Admin'
                : publicAction === 'register'
                  ? 'Create Public Wallet'
                  : 'Sign In to Public Wallet'}
          </button>
        </form>
      </div>
    </div>
  );
};
