'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  Award,
  Camera,
  FileUp,
  Flame,
  Mic,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';

export default function LandingPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.replace('/dashboard');
    }
  }, [loading, user, router]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-white via-surface to-brand-50/40">
      {/* Top Bar */}
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white shadow-sm">
            <Flame className="h-5 w-5" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900">
            AI Calorie Tracker
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <Link href="/login" className="btn-secondary px-4 py-2 text-xs">
            Sign in
          </Link>
          <Link href="/login?mode=signup" className="btn-primary px-4 py-2 text-xs">
            Create account
          </Link>
        </div>
      </header>

      {/* Hero */}
      <main className="mx-auto max-w-5xl px-5 pb-20 pt-12 sm:pt-20">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
            <Sparkles className="h-3.5 w-3.5" />
            Built for Hindi, Hinglish &amp; English meal tracking
          </span>

          <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Track real <span className="text-brand-700">Burn − Intake</span> every day with AI
          </h1>

          <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
            No rigid targets. Just tell AI what you ate and what workouts you did — we calculate
            your daily body burn, workout burn, net calorie profit, and track every 1 kg burned
            milestone automatically.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/login?mode=signup" className="btn-primary w-full px-6 py-3 text-sm sm:w-auto">
              Start tracking free
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/login" className="btn-secondary w-full px-6 py-3 text-sm sm:w-auto">
              I already have an account
            </Link>
          </div>
        </div>

        {/* Feature Cards */}
        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card space-y-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Mic className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900">Voice, Text &amp; Photo AI</h2>
            <p className="text-xs leading-relaxed text-slate-500">
              Say &ldquo;2 aloo paratha aur 1 bowl dahi&rdquo; or snap a meal photo. Review &amp;
              confirm before saving.
            </p>
          </div>

          <div className="card space-y-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <Activity className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900">Normal + Workout Burn</h2>
            <p className="text-xs leading-relaxed text-slate-500">
              Transparent Mifflin-St Jeor daily resting burn plus logged walks, runs &amp; gym
              without double counting.
            </p>
          </div>

          <div className="card space-y-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Award className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900">Daily Profit &amp; 1 kg Tracker</h2>
            <p className="text-xs leading-relaxed text-slate-500">
              See your daily <strong className="text-slate-700">Burn − Intake</strong> profit,
              cumulative 7,700 kcal ≈ 1 kg progress, and real weigh-in milestones.
            </p>
          </div>

          <div className="card space-y-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <FileUp className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900">Import Past Records</h2>
            <p className="text-xs leading-relaxed text-slate-500">
              Already logged days in Google AI Mode or notes? Paste them all once and AI imports
              every day cleanly.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
