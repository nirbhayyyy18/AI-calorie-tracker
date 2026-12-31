'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Save, Trash2 } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';

export default function SettingsPage() {
  const { user, signOut } = useAuth();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<Array<{ code: string; message: string }>>([]);
  const [error, setError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [sexForBmr, setSexForBmr] = useState('unspecified');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [dietaryPreference, setDietaryPreference] = useState('veg');
  const [waterGoalMl, setWaterGoalMl] = useState(2500);
  const [separateExerciseMode, setSeparateExerciseMode] = useState(true);
  const [baselineBurnMode, setBaselineBurnMode] = useState<'conservative' | 'standard'>('conservative');
  const [retainMealPhotos, setRetainMealPhotos] = useState(true);

  const [startWeightKg, setStartWeightKg] = useState('75');
  const [targetWeightKg, setTargetWeightKg] = useState('70');
  const [pace, setPace] = useState('lose_slow');
  const [activityLevel, setActivityLevel] = useState('sedentary');
  const [metrics, setMetrics] = useState<{
    bmi: { bmi: number; category: string } | null;
    bmr: { bmr: number } | null;
    tdee: { baselineTdee: number } | null;
  } | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiFetch<{
        profile: Record<string, unknown>;
        baselineBurnMode?: 'conservative' | 'standard';
        activeGoal: Record<string, unknown> | null;
        metrics: {
          bmi: { bmi: number; category: string } | null;
          bmr: { bmr: number } | null;
          tdee: { baselineTdee: number } | null;
        };
      }>('/api/v1/profile');
      const p = res.profile;
      setDisplayName(String(p.displayName ?? ''));
      setDateOfBirth(String(p.dateOfBirth ?? ''));
      setHeightCm(p.heightCm != null ? String(p.heightCm) : '');
      setSexForBmr(String(p.sexForBmr ?? 'unspecified'));
      setTimezone(String(p.timezone ?? 'Asia/Kolkata'));
      setDietaryPreference(String(p.dietaryPreference ?? 'veg'));
      setWaterGoalMl(Number(p.waterGoalMl ?? 2500));
      setSeparateExerciseMode(Boolean(p.separateExerciseMode ?? true));
      setBaselineBurnMode(res.baselineBurnMode === 'standard' ? 'standard' : 'conservative');
      setRetainMealPhotos(Boolean(p.retainMealPhotos ?? true));
      setMetrics(res.metrics);
      if (res.activeGoal) {
        setStartWeightKg(String(res.activeGoal.startWeightKg ?? '75'));
        setTargetWeightKg(String(res.activeGoal.targetWeightKg ?? '70'));
        setPace(String(res.activeGoal.pace ?? 'lose_slow'));
        setActivityLevel(String(res.activeGoal.activityLevel ?? 'sedentary'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load profile.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    setWarnings([]);
    try {
      await apiFetch('/api/v1/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName || undefined,
          dateOfBirth: dateOfBirth || null,
          heightCm: heightCm ? Number(heightCm) : null,
          sexForBmr,
          timezone,
          dietaryPreference,
          waterGoalMl: Number(waterGoalMl),
          separateExerciseMode,
          baselineBurnMode,
          retainMealPhotos,
        }),
      });
      const goalRes = await apiFetch<{ warnings: Array<{ code: string; message: string }> }>(
        '/api/v1/goals',
        {
          method: 'PATCH',
          body: JSON.stringify({
            startWeightKg: Number(startWeightKg),
            targetWeightKg: Number(targetWeightKg),
            pace,
            activityLevel,
            autoCalculate: true,
          }),
        },
      );
      setWarnings(goalRes.warnings ?? []);
      setMessage('Profile & targets updated successfully!');
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm('Delete your entire account and all nutrition/weight history? This cannot be undone.')) {
      return;
    }
    await apiFetch('/api/v1/export/account', { method: 'DELETE' });
    await signOut();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Profile, Goals & Privacy</h1>
        <p className="text-sm text-slate-500">
          Configure transparent BMR/TDEE inputs, timezone, water goal, and data retention.
        </p>
      </div>

      {metrics ? (
        <div className="grid grid-cols-3 gap-3">
          <div className="card p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">BMI (screening)</p>
            <p className="mt-1 text-xl font-bold text-slate-900">
              {metrics.bmi ? `${metrics.bmi.bmi}` : '—'}
            </p>
            <p className="text-[11px] capitalize text-slate-500">
              {metrics.bmi?.category.replace('_', ' ') ?? 'Add height & weight'}
            </p>
          </div>
          <div className="card p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">BMR (estimate)</p>
            <p className="mt-1 text-xl font-bold text-slate-900">
              {metrics.bmr ? `${metrics.bmr.bmr} kcal` : '—'}
            </p>
            <p className="text-[11px] text-slate-500">Mifflin-St Jeor</p>
          </div>
          <div className="card p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Baseline TDEE</p>
            <p className="mt-1 text-xl font-bold text-brand-700">
              {metrics.tdee ? `${metrics.tdee.baselineTdee} kcal` : '—'}
            </p>
            <p className="text-[11px] text-slate-500">Resting + lifestyle</p>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSave} className="card space-y-5">
        {loading ? <p className="text-xs text-slate-500">Loading profile…</p> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Display Name</label>
            <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div>
            <label className="label">Date of Birth (for BMR age)</label>
            <input type="date" className="input" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
          </div>
          <div>
            <label className="label">Height (cm)</label>
            <input type="number" step="0.5" className="input" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
          </div>
          <div>
            <label className="label">Biological Sex (BMR equation only)</label>
            <select className="input" value={sexForBmr} onChange={(e) => setSexForBmr(e.target.value)}>
              <option value="unspecified">Prefer not to say (midpoint)</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </div>
          <div>
            <label className="label">Timezone</label>
            <input className="input" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          </div>
          <div>
            <label className="label">Dietary Preference</label>
            <select className="input" value={dietaryPreference} onChange={(e) => setDietaryPreference(e.target.value)}>
              <option value="veg">Vegetarian</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="non_veg">Non-Vegetarian</option>
              <option value="vegan">Vegan</option>
              <option value="jain">Jain</option>
            </select>
          </div>
          <div>
            <label className="label">Goal Start Weight (kg)</label>
            <input type="number" step="0.1" className="input" value={startWeightKg} onChange={(e) => setStartWeightKg(e.target.value)} />
          </div>
          <div>
            <label className="label">Target Weight (kg)</label>
            <input type="number" step="0.1" className="input" value={targetWeightKg} onChange={(e) => setTargetWeightKg(e.target.value)} />
          </div>
          <div>
            <label className="label">Goal Pace</label>
            <select className="input" value={pace} onChange={(e) => setPace(e.target.value)}>
              <option value="lose_slow">Lose slowly (-250 kcal/day)</option>
              <option value="lose_moderate">Lose moderately (-500 kcal/day)</option>
              <option value="maintain">Maintain weight</option>
              <option value="gain_slow">Gain slowly (+250 kcal/day)</option>
              <option value="gain_moderate">Gain moderately (+400 kcal/day)</option>
            </select>
          </div>
          <div>
            <label className="label">Activity Level</label>
            <select className="input" value={activityLevel} onChange={(e) => setActivityLevel(e.target.value)}>
              <option value="sedentary">Sedentary</option>
              <option value="light">Lightly Active</option>
              <option value="moderate">Moderately Active</option>
              <option value="active">Very Active</option>
              <option value="very_active">Extra Active</option>
            </select>
          </div>
          <div>
            <label className="label">Daily Water Goal (ml)</label>
            <input type="number" step="100" className="input" value={waterGoalMl} onChange={(e) => setWaterGoalMl(Number(e.target.value))} />
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-4 text-xs">
          <div>
            <p className="label mb-2">Baseline Daily Burn Formula</p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setBaselineBurnMode('conservative')}
                className={`rounded-xl border p-3 text-left transition ${
                  baselineBurnMode === 'conservative'
                    ? 'border-brand-600 bg-brand-50/70 ring-2 ring-brand-500/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <p className="text-xs font-bold text-slate-900">
                  Conservative (1.0× BMR) · Recommended
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  Starts from resting BMR only and adds your logged walks, commutes, chores &amp;
                  workouts (net MET − 1). Zero double-counting — closest to real scale weight.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setBaselineBurnMode('standard')}
                className={`rounded-xl border p-3 text-left transition ${
                  baselineBurnMode === 'standard'
                    ? 'border-brand-600 bg-brand-50/70 ring-2 ring-brand-500/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <p className="text-xs font-bold text-slate-900">Standard (1.2× TDEE)</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  Sedentary multiplier (already includes ~3–4k casual steps &amp; digestion). Better
                  only if you do NOT log small daily walks.
                </p>
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-700"
              checked={separateExerciseMode}
              onChange={(e) => setSeparateExerciseMode(e.target.checked)}
            />
            <span>
              <strong>Separate exercise accounting (recommended):</strong> Adds logged workouts on top of your selected baseline without double-counting.
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-700"
              checked={retainMealPhotos}
              onChange={(e) => setRetainMealPhotos(e.target.checked)}
            />
            <span>
              <strong>Retain meal photos privately:</strong> Stores analyzed photos in your private Supabase bucket (signed URL access only). Uncheck to analyze without saving photos.
            </span>
          </label>
        </div>

        {warnings.map((w, i) => (
          <div key={i} className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{w.message}</span>
          </div>
        ))}
        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>
        ) : null}
        {message ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> {message}
          </div>
        ) : null}

        <div className="flex justify-end">
          <button type="submit" disabled={saving || !user} className="btn-primary">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Profile & Recalculate Targets
          </button>
        </div>
      </form>

      <div className="card border-rose-200/70 bg-rose-50/40">
        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-sm font-bold text-rose-900">Danger Zone — Account Deletion</h3>
            <p className="text-xs text-rose-700">
              Permanently deletes your profile, meals, weight logs, private photos, and Supabase Auth account.
            </p>
          </div>
          <button
            type="button"
            disabled={!user}
            onClick={() => void handleDeleteAccount()}
            className="btn-secondary border-rose-300 text-rose-700 hover:bg-rose-100"
          >
            <Trash2 className="h-4 w-4" /> Delete account
          </button>
        </div>
      </div>
    </div>
  );
}
