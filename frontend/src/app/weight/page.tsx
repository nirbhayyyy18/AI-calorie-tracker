'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Flame, Loader2, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import { formatReadableDate, getTodayLocalDate } from '@/lib/date';
import type { MilestoneRecord, WeightLogRecord } from '@/lib/types';

interface WeightResponse {
  logs: WeightLogRecord[];
  milestones: MilestoneRecord[];
  summary: {
    startWeightKg: number | null;
    latestWeightKg: number | null;
    targetWeightKg: number | null;
    netChangeKg: number | null;
    remainingToGoalKg: number | null;
    fluctuationNote: string;
  };
}

interface CumulativeSummary {
  loggedDaysCount: number;
  cumulativeProfitKcal: number | null;
  estimatedKgBurned: number | null;
  completedEstimatedKg: number;
  baselineBurnMode?: 'conservative' | 'standard';
  progressIntoNextKgKcal: number;
  progressIntoNextKgPct: number;
}

const cleanDate = (d: string) => d.slice(0, 10);

export default function WeightPage() {
  const { user } = useAuth();
  const [data, setData] = useState<WeightResponse | null>(null);
  const [cumulative, setCumulative] = useState<CumulativeSummary | null>(null);
  const [weightKg, setWeightKg] = useState('');
  const [localDate, setLocalDate] = useState(getTodayLocalDate);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [celebration, setCelebration] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const [weightRes, cumRes] = await Promise.all([
        apiFetch<WeightResponse>('/api/v1/weight-logs'),
        apiFetch<CumulativeSummary>('/api/v1/nutrition/cumulative'),
      ]);
      setData(weightRes);
      setCumulative(cumRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load weight logs.');
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setCelebration(null);
    try {
      const res = await apiFetch<{ triggeredMilestones: Array<{ message: string }> }>(
        '/api/v1/weight-logs',
        {
          method: 'POST',
          body: JSON.stringify({
            localDate,
            weightKg: Number(weightKg),
            note: note.trim() || null,
          }),
        },
      );
      if (res.triggeredMilestones?.length > 0) {
        setCelebration(res.triggeredMilestones.map((m) => m.message).join(' '));
      }
      setWeightKg('');
      setNote('');
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save weight log.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/v1/weight-logs/${id}`, { method: 'DELETE' });
    void load();
  };

  const chartData = [...(data?.logs ?? [])]
    .reverse()
    .map((l) => ({ date: cleanDate(l.localDate).slice(5), weight: Number(l.weightKg) }));

  const startWeight = data?.summary.startWeightKg;
  const estBurnedKg = cumulative?.estimatedKgBurned;
  const projectedWeight =
    startWeight != null && estBurnedKg != null
      ? Math.round((startWeight - estBurnedKg) * 100) / 100
      : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Weight &amp; 1 kg Milestones</h1>
        <p className="text-sm text-slate-500">
          See both your calorie-deficit burn estimate and official real weigh-in milestones side by side.
        </p>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Start</p>
          <p className="stat-num mt-1 text-xl font-bold text-slate-900">
            {startWeight != null ? `${startWeight} kg` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Latest Scale</p>
          <p className="stat-num mt-1 text-xl font-bold text-brand-700">
            {data?.summary.latestWeightKg != null ? `${data.summary.latestWeightKg} kg` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Goal</p>
          <p className="stat-num mt-1 text-xl font-bold text-slate-900">
            {data?.summary.targetWeightKg != null ? `${data.summary.targetWeightKg} kg` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Real Scale Change</p>
          <p className="stat-num mt-1 text-xl font-bold text-slate-900">
            {data?.summary.netChangeKg != null
              ? `${data.summary.netChangeKg > 0 ? '+' : ''}${data.summary.netChangeKg} kg`
              : '—'}
          </p>
        </div>
      </div>

      {/* Estimated Weight from Logged Calorie Burn (clearly separated from scale weigh-ins) */}
      {estBurnedKg != null ? (
        <div className="card space-y-3 border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                <Flame className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Estimated Fat-Energy Burned (from {cumulative?.loggedDaysCount ?? 0} logged days)
                </p>
                <p className="text-xs text-slate-600">
                  {cumulative?.baselineBurnMode === 'standard' ? 'Standard 1.2× TDEE' : 'Conservative 1.0× BMR'} ·{' '}
                  Total profit:{' '}
                  <strong className="stat-num">
                    {cumulative?.cumulativeProfitKcal != null
                      ? `${cumulative.cumulativeProfitKcal >= 0 ? '+' : ''}${cumulative.cumulativeProfitKcal.toLocaleString()} kcal`
                      : '—'}
                  </strong>
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="stat-num text-2xl font-extrabold text-emerald-700">
                −{estBurnedKg} kg
              </p>
              {projectedWeight != null ? (
                <p className="stat-num text-xs font-semibold text-slate-600">
                  Est. weight: ~{projectedWeight} kg
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {Array.from(
              { length: Math.max(4, (cumulative?.completedEstimatedKg ?? 0) + 1) },
              (_, i) => i + 1,
            ).map((kg) => {
              const done = (cumulative?.completedEstimatedKg ?? 0) >= kg;
              return (
                <span
                  key={kg}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                    done
                      ? 'bg-emerald-600 text-white'
                      : 'border border-emerald-200 bg-white text-slate-400'
                  }`}
                >
                  <Award className="h-3.5 w-3.5" /> {kg} kg {done ? 'est.' : ''}
                </span>
              );
            })}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500">
            Estimated using 7,700 kcal ≈ 1 kg. To confirm your <strong>real scale weight</strong> and unlock official scale milestones below, record a new weigh-in when you step on the scale!
          </p>
        </div>
      ) : null}

      {celebration ? (
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
          <Award className="h-6 w-6 shrink-0 text-emerald-600" />
          <span>{celebration}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="card grid gap-3 sm:grid-cols-4 sm:items-end">
        <div>
          <label className="label">Date</label>
          <input type="date" className="input" value={localDate} onChange={(e) => setLocalDate(e.target.value)} />
        </div>
        <div>
          <label className="label">Weight (kg)</label>
          <input
            type="number"
            step="0.1"
            required
            className="input stat-num"
            placeholder="e.g. 107.8"
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Note (optional)</label>
          <input
            type="text"
            className="input"
            placeholder="Morning empty stomach"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <button type="submit" disabled={saving || !user} className="btn-primary">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Record Weight
        </button>
      </form>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>
      ) : null}

      {/* Trend Chart */}
      <div className="card space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Weight Trend (Actual Weigh-ins)</h2>
        {chartData.length < 2 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            Record at least 2 real weigh-ins above to plot your scale weight trend.
          </p>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="weight"
                  stroke="#0f766e"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-500">
          {data?.summary.fluctuationNote ??
            'Short-term weight fluctuations are normal due to water, glycogen and digestion — watch multi-week trends.'}
        </p>
      </div>

      {/* Milestones & History */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Official Scale 1 kg Milestones</h2>
          {!data?.milestones?.length ? (
            <p className="py-4 text-xs text-slate-500">
              No scale milestones crossed yet. Record your latest weigh-in above (e.g. if scale shows 108 kg or less, 1 kg &amp; 2 kg celebrate instantly!).
            </p>
          ) : (
            <div className="space-y-2">
              {data.milestones.map((m) => (
                <div key={m.id} className="flex items-start gap-2.5 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
                  <Award className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-bold">{m.milestoneWeightKg} kg ({m.kgFromStart} kg {m.direction})</p>
                    <p className="text-emerald-800">{m.message}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Recent Entries</h2>
          {!data?.logs?.length ? (
            <p className="py-4 text-xs text-slate-500">No weigh-ins recorded yet.</p>
          ) : (
            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {data.logs.map((l) => (
                <div key={l.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="stat-num font-bold text-slate-900">{Number(l.weightKg)} kg</p>
                    <p className="text-slate-500">
                      {formatReadableDate(cleanDate(l.localDate))}
                      {l.note ? ` · ${l.note}` : ''}
                    </p>
                  </div>
                  <button
                    onClick={() => void handleDelete(l.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
