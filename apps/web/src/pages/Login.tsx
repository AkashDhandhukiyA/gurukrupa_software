import { useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { api } from '../api';

interface LoginProps {
  onSuccess: (email: string) => void;
}

export function Login({ onSuccess }: LoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your login ID and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.login({ email: email.trim(), password, remember });
      onSuccess(res.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid login ID or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden bg-slate-950 px-4 py-8">
      {/* Warm Ambient Backdrop */}
      <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#1a5d45]/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-[#c47919]/20 blur-3xl" />

      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/80 bg-[#f6f4ef] shadow-2xl">
        {/* Branded Header */}
        <div className="flex flex-col items-center bg-[#141916] px-6 py-7 text-center text-white">
          <img
            src="/logo.jpg"
            alt="Gurukrupa Auto Parts"
            className="h-20 w-20 rounded-2xl object-cover shadow-lg ring-2 ring-[#c47919]/60"
          />
          <h1 className="mt-4 text-xl font-extrabold tracking-tight">Gurukrupa Auto Parts</h1>
          <p className="mt-0.5 text-xs font-medium text-amber-300">
            All Truck Spares &amp; Parts · Billing &amp; Stock
          </p>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4 p-6 sm:p-7">
          <div className="text-center">
            <h2 className="text-base font-bold text-slate-900">Sign in to Continue</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Enter your admin login ID and password to open the dashboard.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-slate-700">Login ID (Email)</label>
            <div className="relative mt-1">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email ID"
                className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                required
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Password</label>
            <div className="relative mt-1">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            Keep me signed in on this device (30 days)
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in...
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4" />
                Sign In
              </>
            )}
          </button>

          <p className="pt-1 text-center text-xs text-slate-500">
            Designed by{' '}
            <a
              href="https://portfolio-prajapati-nine.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold tracking-wide text-indigo-700 hover:text-amber-600 hover:underline"
            >
              AHD
            </a>
          </p>
        </form>
      </div>
    </div>
  );
}
