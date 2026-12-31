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
import { Award, Loader2, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import { getTodayLocalDate } from '@/lib/date';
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

export default function WeightPage() {
  const { user } = useAuth();
  const [data, setData] = useState<WeightResponse | null>(null);
  const [weightKg, setWeightKg] = useState('');
  const [localDate, setLocalDate] = useState(getTodayLocalDate);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [celebration, setCelebration] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<WeightResponse>('/api/v1/weight-logs');
      setData(res);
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
    .map((l) => ({ date: l.localDate.slice(5), weight: Number(l.weightKg) }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Weight & 1 kg Milestones</h1>
        <p className="text-sm text-slate-500">
          Milestones celebrate actual recorded weigh-ins only — never projected calorie deficits.
        </p>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Start</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {data?.summary.startWeightKg != null ? `${data.summary.startWeightKg} kg` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Latest</p>
          <p className="mt-1 text-xl font-bold text-brand-700">
            {data?.summary.latestWeightKg != null ? `${data.summary.latestWeightKg} kg` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Goal</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {data?.summary.targetWeightKg != null ? `${data.summary.targetWeightKg} kg` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Net Change</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {data?.summary.netChangeKg != null
              ? `${data.summary.netChangeKg > 0 ? '+' : ''}${data.summary.netChangeKg} kg`
              : '—'}
          </p>
        </div>
      </div>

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
            className="input"
            placeholder="e.g. 74.5"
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
        <h2 className="text-sm font-bold text-slate-900">Weight Trend</h2>
        {chartData.length < 2 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            Record at least 2 weigh-ins to plot your weight trend.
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
          <h2 className="text-sm font-bold text-slate-900">Achieved 1 kg Milestones</h2>
          {!data?.milestones?.length ? (
            <p className="py-4 text-xs text-slate-500">
              No milestones crossed yet. Set your start & target weight in Profile & Settings.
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
                    <p className="font-bold text-slate-900">{l.weightKg} kg</p>
                    <p className="text-slate-500">
                      {l.localDate}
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
