'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Droplets, Plus, Trash2 } from 'lucide-react';
import { CalorieRing } from '@/components/CalorieRing';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import { getTodayLocalDate } from '@/lib/date';
import type { WaterLogRecord } from '@/lib/types';

interface WaterResponse {
  localDate: string;
  goalMl: number;
  totalMl: number;
  remainingMl: number;
  progressPct: number;
  logs: WaterLogRecord[];
  note: string;
}

export default function WaterPage() {
  const { user } = useAuth();
  const [date, setDate] = useState(getTodayLocalDate);
  const [data, setData] = useState<WaterResponse | null>(null);
  const [customMl, setCustomMl] = useState(250);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<WaterResponse>(`/api/v1/water-logs?date=${date}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load water logs.');
    }
  }, [user, date]);

  useEffect(() => {
    void load();
  }, [load]);

  const addWater = async (amountMl: number) => {
    setError(null);
    try {
      await apiFetch('/api/v1/water-logs', {
        method: 'POST',
        body: JSON.stringify({ localDate: date, amountMl }),
      });
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log water.');
    }
  };

  const deleteLog = async (id: string) => {
    await apiFetch(`/api/v1/water-logs/${id}`, { method: 'DELETE' });
    void load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Water Tracking</h1>
          <p className="text-sm text-slate-500">Configurable hydration goal — adjust anytime in Settings.</p>
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="input w-auto py-2 text-xs font-semibold"
        />
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>
      ) : null}

      <div className="card flex flex-col items-center gap-6 sm:flex-row">
        <CalorieRing
          value={data?.totalMl ?? 0}
          target={data?.goalMl ?? 2500}
          label={`of ${data?.goalMl ?? 2500} ml`}
          sublabel={`${data?.progressPct ?? 0}%`}
          colorClass="stroke-sky-500"
        />
        <div className="flex-1 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {[250, 500, 750].map((ml) => (
              <button
                key={ml}
                disabled={!user}
                onClick={() => void addWater(ml)}
                className="btn-secondary flex-col gap-1 py-3 text-xs"
              >
                <Droplets className="h-4 w-4 text-sky-500" />
                +{ml} ml
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              min={25}
              max={5000}
              className="input"
              value={customMl}
              onChange={(e) => setCustomMl(Number(e.target.value))}
            />
            <button disabled={!user} onClick={() => void addWater(customMl)} className="btn-primary shrink-0">
              <Plus className="h-4 w-4" /> Add ml
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            {data?.note ?? 'Water needs depend on weather, sweat loss, and activity level.'}
          </p>
        </div>
      </div>

      <div className="card space-y-2">
        <h2 className="text-sm font-bold text-slate-900">History ({date})</h2>
        {!data?.logs?.length ? (
          <p className="py-6 text-center text-xs text-slate-500">No water logged on this date.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.logs.map((w) => (
              <div key={w.id} className="flex items-center justify-between py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <Droplets className="h-4 w-4 text-sky-500" />
                  <span className="font-bold text-slate-900">{w.amountMl} ml</span>
                  <span className="text-slate-400">
                    {new Date(w.loggedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <button
                  onClick={() => void deleteLog(w.id)}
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
  );
}
