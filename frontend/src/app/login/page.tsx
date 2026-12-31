'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Flame, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
          Loading…
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}

type AuthMode = 'signin' | 'signup' | 'reset' | 'new_password';

function LoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const initialMode: AuthMode = params.get('mode') === 'signup' ? 'signup' : 'signin';
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Detect Supabase PASSWORD_RECOVERY event when user opens the reset link from email
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
      setMode('new_password');
    }

    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setMode('new_password');
        setMessage('Enter your new password below.');
        setError(null);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setError(
        'Supabase is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
      );
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
        const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
        if (signInErr) throw signInErr;
        router.push('/dashboard');
      } else if (mode === 'signup') {
        const { error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName.trim() || undefined } },
        });
        if (signUpErr) throw signUpErr;
        setMessage('Account created! Check your email for verification if required, then sign in.');
        setMode('signin');
      } else if (mode === 'reset') {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/login`,
        });
        if (resetErr) throw resetErr;
        setMessage(
          'Password reset link sent! Apna email inbox (and spam folder) check karo — link click karne par yahin naya password set karne ka screen khulega.',
        );
      } else if (mode === 'new_password') {
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        if (password !== confirmPassword) {
          throw new Error('Both passwords do not match.');
        }
        const { error: updateErr } = await supabase.auth.updateUser({ password });
        if (updateErr) throw updateErr;
        setMessage('Password updated successfully! Redirecting to your dashboard…');
        setTimeout(() => router.push('/dashboard'), 1000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-700 text-white shadow-md">
            <Flame className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">AI Calorie Tracker</h1>
          <p className="mt-1 text-sm text-slate-500">
            Track meals &amp; daily burn via voice, text, or photo with full control.
          </p>
        </div>

        <div className="card space-y-5">
          {!isSupabaseConfigured ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Supabase environment keys are missing.{' '}
              <Link href="/" className="font-semibold underline">
                Go back home
              </Link>
              .
            </div>
          ) : null}

          {mode === 'signin' || mode === 'signup' ? (
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setMessage(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'signin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setMessage(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Create account
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-3.5 py-2.5 text-xs font-bold text-brand-900">
              <KeyRound className="h-4 w-4 text-brand-700" />
              {mode === 'reset' ? 'Reset Your Password' : 'Create a New Password'}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' ? (
              <div>
                <label className="label">Name</label>
                <input
                  type="text"
                  className="input"
                  placeholder="Your name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
            ) : null}

            {mode !== 'new_password' ? (
              <div>
                <label className="label">Email</label>
                <input
                  type="email"
                  required
                  className="input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            ) : null}

            {mode !== 'reset' ? (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="label mb-0">
                    {mode === 'new_password' ? 'New Password' : 'Password'}
                  </label>
                  {mode === 'signin' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setMessage(null);
                      }}
                      className="text-xs font-semibold text-brand-700 hover:underline"
                    >
                      Forgot password?
                    </button>
                  ) : null}
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  className="input"
                  placeholder="Minimum 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            ) : null}

            {mode === 'new_password' ? (
              <div>
                <label className="label">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  className="input"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            ) : null}

            {error ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            ) : null}
            {message ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                {message}
              </div>
            ) : null}

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {mode === 'signin'
                ? 'Sign in'
                : mode === 'signup'
                  ? 'Create account'
                  : mode === 'reset'
                    ? 'Send reset link to email'
                    : 'Update password'}
            </button>
          </form>

          <div className="flex items-center justify-between text-xs text-slate-500">
            {mode === 'reset' || mode === 'new_password' ? (
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setMessage(null);
                }}
                className="font-semibold text-brand-700 hover:underline"
              >
                ← Back to sign in
              </button>
            ) : (
              <Link href="/" className="hover:text-brand-700 hover:underline">
                ← Back to home
              </Link>
            )}
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
              Supabase Auth
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
