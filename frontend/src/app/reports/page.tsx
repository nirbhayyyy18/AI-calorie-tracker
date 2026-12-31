'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import type { RangeReportResponse } from '@/lib/types';

export default function ReportsPage() {
  const { user } = useAuth();
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [report, setReport] = useState<RangeReportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<RangeReportResponse>(`/api/v1/reports/${period}`);
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report.');
    }
  }, [user, period]);

  useEffect(() => {
    void load();
  }, [load]);

  const downloadExport = async (format: 'json' | 'csv') => {
    const content = await apiFetch<string | Record<string, unknown>>(
      `/api/v1/export?format=${format}`,
    );
    const blob = new Blob(
      [typeof content === 'string' ? content : JSON.stringify(content, null, 2)],
      { type: format === 'csv' ? 'text/csv' : 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-calorie-tracker.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const chartData = (report?.days ?? []).map((d) => ({
    date: d.localDate.slice(5),
    kcal: d.hasData ? d.consumedKcal : 0,
    hasData: d.hasData,
    protein: d.hasData ? d.proteinG : 0,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports & Analytics</h1>
          <p className="text-sm text-slate-500">
            Missing days are excluded from averages and shown explicitly.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1">
            {(['weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                  period === p ? 'bg-brand-700 text-white' : 'text-slate-600'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <button onClick={() => void downloadExport('csv')} disabled={!user} className="btn-secondary py-2 text-xs">
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button onClick={() => void downloadExport('json')} disabled={!user} className="btn-secondary py-2 text-xs">
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Avg Calories</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {report?.averages.kcal != null ? `${Math.round(report.averages.kcal)} kcal` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Avg Protein</p>
          <p className="mt-1 text-xl font-bold text-blue-700">
            {report?.averages.proteinG != null ? `${report.averages.proteinG} g` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Days Logged</p>
          <p className="mt-1 text-xl font-bold text-brand-700">
            {report ? `${report.loggedDaysCount} / ${report.totalDays}` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Missing Days</p>
          <p className="mt-1 text-xl font-bold text-amber-600">
            {report ? report.missingDaysCount : '—'}
          </p>
        </div>
      </div>

      <div className="card space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Daily Calorie Intake ({report?.from ?? '…'} to {report?.to ?? '…'})
        </h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(value: number, _name, item) =>
                  item?.payload?.hasData ? [`${value} kcal`, 'Consumed'] : ['Not logged', 'Status']
                }
              />
              <Bar dataKey="kcal" fill="#0f766e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
