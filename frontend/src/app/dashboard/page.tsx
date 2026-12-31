'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  Award,
  Bot,
  Camera,
  ChevronLeft,
  ChevronRight,
  Droplets,
  FileUp,
  Flame,
  Mic,
  Plus,
  Scale,
  Sparkles,
  TrendingDown,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import { formatReadableDate, getTodayLocalDate, shiftDate } from '@/lib/date';
import type { DailyNutritionResponse } from '@/lib/types';

interface CumulativeBurnResponse {
  profileReady: boolean;
  bmrKcal: number | null;
  baselineDailyBurnKcal: number | null;
  baselineBurnMode?: 'conservative' | 'standard';
  loggedDaysCount: number;
  totalIntakeKcal: number;
  totalActivityBurnKcal: number;
  totalBurnKcal: number | null;
  cumulativeProfitKcal: number | null;
  kcalPerKgModel: number;
  estimatedKgBurned: number | null;
  completedEstimatedKg: number;
  progressIntoNextKgKcal: number;
  progressIntoNextKgPct: number;
  remainingKcalForNextKg: number;
  realWeighInMilestones: Array<{
    id: string;
    milestoneWeightKg: string;
    kgFromStart: string;
    message: string;
  }>;
  disclaimer: string;
  days: Array<{
    localDate: string;
    intakeKcal: number;
    proteinG: number;
    baselineBurnKcal: number | null;
    activityBurnKcal: number;
    totalBurnKcal: number | null;
    dailyProfitKcal: number | null;
  }>;
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [date, setDate] = useState<string>(() => getTodayLocalDate());
  const [data, setData] = useState<DailyNutritionResponse | null>(null);
  const [cumulative, setCumulative] = useState<CumulativeBurnResponse | null>(null);
  const [quickMode, setQuickMode] = useState<'meal' | 'activity'>('meal');
  const [quickText, setQuickText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [dailyRes, cumRes] = await Promise.all([
        apiFetch<DailyNutritionResponse>(`/api/v1/nutrition/daily?date=${date}`),
        apiFetch<CumulativeBurnResponse>('/api/v1/nutrition/cumulative'),
      ]);
      setData(dailyRes);
      setCumulative(cumRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [user, date]);

  useEffect(() => {
    if (!authLoading && user) void load();
  }, [authLoading, user, load]);

  const handleQuickAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickText.trim()) return;
    if (quickMode === 'activity') {
      router.push(`/activity?date=${date}&q=${encodeURIComponent(quickText.trim())}`);
    } else {
      router.push(`/add-meal?mode=text&date=${date}&q=${encodeURIComponent(quickText.trim())}`);
    }
  };

  const intake = data?.totals.kcal ?? 0;
  const baselineBurn = data?.energy.tdee?.baselineTdee ?? null;
  const bmrKcal = data?.energy.bmr?.bmr ?? null;
  const activityBurn = data?.activityKcal ?? 0;
  const totalBurn = baselineBurn !== null ? baselineBurn + activityBurn : null;
  const hasMeals = data?.dataStatus !== 'no_meals_logged';
  const dailyProfit = totalBurn !== null ? totalBurn - intake : null;

  const waterMl = data?.waterMl ?? 0;
  const waterGoal = data?.targets.waterGoalMl ?? 2500;

  return (
    <div className="space-y-6">
      {/* Header + Date Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Daily Burn &amp; Profit</h1>
          <p className="text-sm text-slate-500">
            {formatReadableDate(date)} · {data?.timezone ?? 'Asia/Kolkata'}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            onClick={() => setDate((d) => shiftDate(d, -1))}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            aria-label="Previous day"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-800 outline-none"
          />
          <button
            onClick={() => setDate((d) => shiftDate(d, 1))}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            aria-label="Next day"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Quick AI Input Box right on Dashboard (Meal OR Activity) */}
      <form
        onSubmit={handleQuickAnalyze}
        className={`card space-y-3 bg-gradient-to-br from-white ${
          quickMode === 'activity' ? 'border-rose-200/80 to-rose-50/35' : 'border-brand-200/80 to-brand-50/35'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-slate-200/80 bg-white p-0.5 shadow-sm">
            <button
              type="button"
              onClick={() => setQuickMode('meal')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                quickMode === 'meal' ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Meal AI
            </button>
            <button
              type="button"
              onClick={() => setQuickMode('activity')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                quickMode === 'activity' ? 'bg-rose-600 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Activity AI
            </button>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <Link
              href={
                quickMode === 'activity'
                  ? `/activity?mode=voice&date=${date}`
                  : `/add-meal?mode=voice&date=${date}`
              }
              className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-brand-700"
            >
              <Mic className="h-3.5 w-3.5" /> Voice
            </Link>
            <Link
              href={
                quickMode === 'activity'
                  ? `/activity?mode=photo&date=${date}`
                  : `/add-meal?mode=photo&date=${date}`
              }
              className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-brand-700"
            >
              <Camera className="h-3.5 w-3.5" /> Photo
            </Link>
            <Link href="/import" className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline">
              <FileUp className="h-3.5 w-3.5" /> Import
            </Link>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            className="input flex-1 bg-white"
            placeholder={
              quickMode === 'activity'
                ? 'e.g. "Lunch ke baad 10 min walk + station commute with FOB stairs"'
                : 'e.g. "2 medium aloo paratha aur 1 bowl dahi khaya"'
            }
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
          />
          <button
            type="submit"
            disabled={!quickText.trim()}
            className={`btn-primary shrink-0 ${quickMode === 'activity' ? 'bg-rose-600 hover:bg-rose-700' : ''}`}
          >
            <Sparkles className="h-4 w-4" /> Estimate with AI
          </button>
        </div>
      </form>

      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      ) : null}

      {/* Profile incomplete alert if BMR cannot be computed */}
      {data && baselineBurn === null ? (
        <div className="card flex flex-col items-start justify-between gap-3 border-amber-200 bg-amber-50 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-bold text-amber-950">Complete profile to show your daily normal body burn</h2>
            <p className="text-xs text-amber-900">
              Add your Date of Birth, Height, and Start Weight so we can calculate your BMR &amp; resting daily burn automatically.
            </p>
          </div>
          <Link href="/settings" className="btn-primary shrink-0 bg-amber-700 hover:bg-amber-800">
            Open Profile &amp; Settings
          </Link>
        </div>
      ) : null}

      {/* CORE HERO: Total Burn - Intake = Calorie Profit */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Total Burn</span>
            <Flame className="h-4 w-4 text-rose-500" />
          </div>
          <p className="text-3xl font-extrabold text-slate-900">
            {loading ? '…' : totalBurn !== null ? `${totalBurn.toLocaleString()}` : '—'}
            <span className="ml-1 text-sm font-medium text-slate-500">kcal</span>
          </p>
          <p className="text-[11px] leading-relaxed text-slate-500">
            {baselineBurn !== null ? (
              <>
                {cumulative?.baselineBurnMode === 'standard' ? 'Standard 1.2×' : 'Conservative 1.0× BMR'}
                {' · '}Normal body burn: <strong className="text-slate-700">{baselineBurn.toLocaleString()}</strong>
                {' + '}Workouts: <strong className="text-rose-600">{activityBurn.toLocaleString()}</strong>
              </>
            ) : (
              'Set DOB, height & weight in Settings'
            )}
          </p>
        </div>

        <div className="card space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Intake (Logged)</span>
            <UtensilsCrossed className="h-4 w-4 text-amber-500" />
          </div>
          <p className="text-3xl font-extrabold text-slate-900">
            {loading ? '…' : intake.toLocaleString()}
            <span className="ml-1 text-sm font-medium text-slate-500">kcal</span>
          </p>
          <p className="text-[11px] text-slate-500">
            {hasMeals
              ? `${data?.meals.length ?? 0} meal(s) confirmed today`
              : 'No meals logged yet today (not zero intake)'}
          </p>
        </div>

        <div
          className={`card space-y-1.5 border-2 ${
            dailyProfit === null
              ? 'border-slate-200'
              : !hasMeals
                ? 'border-slate-200 bg-slate-50/70'
                : dailyProfit >= 0
                  ? 'border-emerald-300 bg-emerald-50/60'
                  : 'border-amber-300 bg-amber-50/60'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-600">
            <span>{dailyProfit !== null && dailyProfit < 0 ? 'Calorie Surplus' : 'Calorie Profit'}</span>
            <TrendingDown
              className={`h-4 w-4 ${dailyProfit !== null && dailyProfit >= 0 ? 'text-emerald-600' : 'text-amber-600'}`}
            />
          </div>
          <p
            className={`text-3xl font-extrabold ${
              !hasMeals || dailyProfit === null
                ? 'text-slate-400'
                : dailyProfit >= 0
                  ? 'text-emerald-700'
                  : 'text-amber-700'
            }`}
          >
            {loading
              ? '…'
              : !hasMeals || dailyProfit === null
                ? '—'
                : `${dailyProfit >= 0 ? '+' : ''}${dailyProfit.toLocaleString()}`}
            <span className="ml-1 text-sm font-medium text-slate-500">kcal</span>
          </p>
          <p className="text-[11px] text-slate-600">
            {!hasMeals
              ? 'Log meals to calculate today’s Burn − Intake'
              : dailyProfit !== null
                ? `Formula: ${totalBurn?.toLocaleString()} burn − ${intake.toLocaleString()} intake`
                : 'Complete profile for burn estimate'}
          </p>
        </div>
      </div>

      {/* Actual Macros Logged Today (NO forced targets!) */}
      <div className="card">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Macros Logged Today</h2>
            <p className="text-xs text-slate-500">Actual totals from confirmed meals (no rigid targets).</p>
          </div>
          <Link href={`/add-meal?date=${date}`} className="btn-secondary px-3 py-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" /> Add meal
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-blue-50/70 p-3">
            <p className="text-[11px] font-semibold uppercase text-blue-700">Protein</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{Math.round((data?.totals.protein_g ?? 0) * 10) / 10}g</p>
          </div>
          <div className="rounded-xl bg-amber-50/70 p-3">
            <p className="text-[11px] font-semibold uppercase text-amber-700">Carbs</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{Math.round((data?.totals.carbs_g ?? 0) * 10) / 10}g</p>
          </div>
          <div className="rounded-xl bg-rose-50/70 p-3">
            <p className="text-[11px] font-semibold uppercase text-rose-700">Fat</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{Math.round((data?.totals.fat_g ?? 0) * 10) / 10}g</p>
          </div>
          <div className="rounded-xl bg-emerald-50/70 p-3">
            <p className="text-[11px] font-semibold uppercase text-emerald-700">Fibre</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{Math.round((data?.totals.fibre_g ?? 0) * 10) / 10}g</p>
          </div>
        </div>
      </div>

      {/* Cumulative Burn & 1 kg Milestones Tracker */}
      <div className="card space-y-4 border-emerald-200/80">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Award className="h-5 w-5 text-emerald-600" />
              Cumulative Calorie Profit &amp; 1 kg Tracker
            </h2>
            <p className="text-xs text-slate-500">
              Across <strong>{cumulative?.loggedDaysCount ?? 0}</strong> logged day(s) total
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-extrabold text-emerald-700">
              {cumulative?.estimatedKgBurned != null
                ? `${cumulative.estimatedKgBurned > 0 ? '' : ''}${cumulative.estimatedKgBurned} kg`
                : '—'}
            </p>
            <p className="text-[11px] font-medium text-slate-500">est. energy burned</p>
          </div>
        </div>

        {/* Summary stats */}
        <div className="grid grid-cols-3 gap-3 text-center text-xs">
          <div className="rounded-xl bg-slate-50 p-2.5">
            <p className="text-slate-500">Total Burn</p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">
              {cumulative?.totalBurnKcal != null ? `${cumulative.totalBurnKcal.toLocaleString()} kcal` : '—'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-2.5">
            <p className="text-slate-500">Total Intake</p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">
              {cumulative ? `${cumulative.totalIntakeKcal.toLocaleString()} kcal` : '—'}
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50 p-2.5">
            <p className="text-emerald-700">Total Profit</p>
            <p className="mt-0.5 text-sm font-bold text-emerald-800">
              {cumulative?.cumulativeProfitKcal != null
                ? `${cumulative.cumulativeProfitKcal >= 0 ? '+' : ''}${cumulative.cumulativeProfitKcal.toLocaleString()} kcal`
                : '—'}
            </p>
          </div>
        </div>

        {/* Next 1 kg progress bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">
              Progress to {(cumulative?.completedEstimatedKg ?? 0) + 1} kg est. milestone
            </span>
            <span className="font-semibold text-emerald-700">
              {(cumulative?.progressIntoNextKgKcal ?? 0).toLocaleString()} / 7,700 kcal ({cumulative?.progressIntoNextKgPct ?? 0}%)
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand-600 to-emerald-500 transition-all duration-500"
              style={{ width: `${Math.min(100, cumulative?.progressIntoNextKgPct ?? 0)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            {(cumulative?.completedEstimatedKg ?? 0) > 0
              ? `Milestone unlocked: ${cumulative?.completedEstimatedKg} kg est. burned! Only ${(cumulative?.remainingKcalForNextKg ?? 7700).toLocaleString()} kcal more for ${(cumulative?.completedEstimatedKg ?? 0) + 1} kg.`
              : `Log meals & workouts daily — every 7,700 kcal of net profit unlocks another 1 kg estimate.`}
          </p>
        </div>

        {/* Visual 1 kg, 2 kg, 3 kg... badges */}
        <div className="flex flex-wrap gap-2">
          {Array.from(
            { length: Math.max(5, (cumulative?.completedEstimatedKg ?? 0) + 2) },
            (_, idx) => idx + 1,
          ).map((kg) => {
            const done = (cumulative?.completedEstimatedKg ?? 0) >= kg;
            return (
              <div
                key={kg}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                  done
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'border border-slate-200 bg-slate-50 text-slate-400'
                }`}
              >
                <Award className="h-3.5 w-3.5" />
                {kg} kg {done ? 'done' : ''}
              </div>
            );
          })}
        </div>

        <p className="rounded-lg bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-500">
          {cumulative?.disclaimer ??
            '7,700 kcal ≈ 1 kg is an energy-equivalent estimate. Verify real scale milestones in Weight & Goals.'}
        </p>
      </div>

      {/* Quick Utility Row: Activity, Weight, Water */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/activity" className="card flex items-center justify-between p-4 transition hover:border-rose-300">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">Workouts Today</p>
              <p className="text-xs text-slate-500">{data?.activities.length ?? 0} logged · +{activityBurn} kcal</p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-400" />
        </Link>

        <Link href="/weight" className="card flex items-center justify-between p-4 transition hover:border-brand-300">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">Current Weight</p>
              <p className="text-xs text-slate-500">
                {data?.energy.latestWeightKg != null ? `${data.energy.latestWeightKg} kg` : 'Record weigh-in'}
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-400" />
        </Link>

        <Link href="/water" className="card flex items-center justify-between p-4 transition hover:border-sky-300">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Droplets className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">Water Intake</p>
              <p className="text-xs text-slate-500">
                {waterMl} / {waterGoal} ml
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-slate-400" />
        </Link>
      </div>

      {/* Meal-wise Breakdown */}
      <div className="card">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Meal Breakdown</h2>
          <Link href="/diary" className="text-xs font-semibold text-brand-700 hover:underline">
            Open full diary →
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(['breakfast', 'lunch', 'snacks', 'dinner'] as const).map((slot) => {
            const info = data?.mealBreakdown?.[slot];
            return (
              <Link
                key={slot}
                href={`/add-meal?mealType=${slot}&date=${date}`}
                className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 transition hover:border-brand-200 hover:bg-brand-50/30"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold capitalize text-slate-800">{slot}</span>
                  <UtensilsCrossed className="h-3.5 w-3.5 text-slate-400" />
                </div>
                <p className="mt-2 text-lg font-bold text-slate-900">
                  {loading ? '…' : `${info?.kcal ?? 0} kcal`}
                </p>
                <p className="text-[11px] text-slate-500">
                  {info && info.count > 0
                    ? `P ${info.protein_g}g · C ${info.carbs_g}g · F ${info.fat_g}g`
                    : 'Not logged yet'}
                </p>
              </Link>
            );
          })}
        </div>
      </div>

      {/* AI Assistant CTA */}
      <Link
        href="/assistant"
        className="card flex items-center justify-between border-brand-200 bg-gradient-to-r from-brand-700 to-teal-600 text-white transition hover:opacity-95"
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
            <Bot className="h-6 w-6" />
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-sm font-bold">
              Ask AI Fitness Assistant <Sparkles className="h-3.5 w-3.5" />
            </p>
            <p className="text-xs text-brand-100">
              &ldquo;Mera overall average calorie profit kitna raha?&rdquo; · Grounded in your saved records.
            </p>
          </div>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-white/80" />
      </Link>
    </div>
  );
}
