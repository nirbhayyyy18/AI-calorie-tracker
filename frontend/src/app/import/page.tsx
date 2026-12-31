'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  CheckCircle2,
  FileUp,
  Loader2,
  Scale,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getTodayLocalDate } from '@/lib/date';

interface ParsedDay {
  localDate: string;
  meals: Array<{
    mealType: 'breakfast' | 'lunch' | 'snacks' | 'dinner' | 'custom';
    items: Array<{
      name: string;
      quantity: number;
      unit: string;
      kcal: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
      fibreG: number;
    }>;
  }>;
  activities: Array<{
    activityType: string;
    durationMinutes: number;
    intensity: 'low' | 'moderate' | 'high';
    manualKcal: number | null;
    note: string | null;
  }>;
  weightKg: number | null;
}

export default function ImportHistoryPage() {
  const [rawText, setRawText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [days, setDays] = useState<ParsedDay[]>([]);
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const handleParse = async () => {
    if (!rawText.trim()) return;
    setParsing(true);
    setError(null);
    setResultMsg(null);
    try {
      const res = await apiFetch<{ days: ParsedDay[]; notes: string }>(
        '/api/v1/ai/import-history',
        {
          method: 'POST',
          body: JSON.stringify({
            rawText: rawText.trim(),
            referenceDate: getTodayLocalDate(),
          }),
        },
      );
      setDays(res.days ?? []);
      setNotes(res.notes ?? '');
      if (!res.days?.length) {
        setError('Could not detect any dated days. Make sure each day has a date or "Day 1 / 18 Dec" label.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse history.');
    } finally {
      setParsing(false);
    }
  };

  const handleCommit = async () => {
    if (days.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{
        imported: { days: number; meals: number; activities: number; weightLogs: number };
      }>('/api/v1/ai/commit-import', {
        method: 'POST',
        body: JSON.stringify({ days }),
      });
      setResultMsg(
        `Imported ${res.imported.days} day(s): ${res.imported.meals} meals, ${res.imported.activities} workouts, and ${res.imported.weightLogs} weight log(s)!`,
      );
      setDays([]);
      setRawText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save imported records.');
    } finally {
      setSaving(false);
    }
  };

  const removeDay = (idx: number) => {
    setDays((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900">
          <FileUp className="h-6 w-6 text-brand-700" />
          Import History
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Paste your past food, workout &amp; weight entries directly — AI converts every day
          into structured records, shows you a review list, and saves everything in one click.
        </p>
      </div>

      <div className="card space-y-4">
        <label className="label">Paste your past daily logs (English, Hindi, or Hinglish)</label>
        <textarea
          rows={10}
          className="input font-mono text-xs leading-relaxed"
          placeholder={`Example:\n18 Dec 2026:\nBreakfast: 2 aloo paratha + 1 bowl dahi (550 kcal, 16g protein)\nLunch: 2 roti, 1 bowl dal tadka\nWorkout: 40 min brisk walk\nWeight: 78.4 kg\n\n19 Dec 2026:\n...`}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-slate-500">
            Tip: If your text is very long, you can paste a few days at a time. Review everything before saving.
          </p>
          <button
            type="button"
            onClick={() => void handleParse()}
            disabled={parsing || rawText.trim().length < 10}
            className="btn-primary"
          >
            {parsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Parse with AI
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      ) : null}

      {resultMsg ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            {resultMsg}
          </span>
          <Link href="/dashboard" className="btn-primary py-2 text-xs">
            View Cumulative Profit on Dashboard →
          </Link>
        </div>
      ) : null}

      {days.length > 0 ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Review {days.length} Extracted Day(s) Before Saving
              </h2>
              {notes ? <p className="text-xs text-slate-500">{notes}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => void handleCommit()}
              disabled={saving}
              className="btn-primary"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Import All {days.length} Days
            </button>
          </div>

          <div className="space-y-3">
            {days.map((d, idx) => {
              const dayKcal = d.meals.reduce(
                (s, m) => s + m.items.reduce((ms, i) => ms + (Number(i.kcal) || 0), 0),
                0,
              );
              const dayProtein =
                Math.round(
                  d.meals.reduce(
                    (s, m) => s + m.items.reduce((ms, i) => ms + (Number(i.proteinG) || 0), 0),
                    0,
                  ) * 10,
                ) / 10;

              return (
                <div key={`${d.localDate}-${idx}`} className="card space-y-2.5 p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-800">
                        {d.localDate}
                      </span>
                      <span className="text-xs font-bold text-slate-900">{Math.round(dayKcal)} kcal</span>
                      <span className="text-xs text-slate-500">Protein: {dayProtein}g</span>
                      {d.weightKg != null ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                          <Scale className="h-3 w-3" /> {d.weightKg} kg
                        </span>
                      ) : null}
                    </div>
                    <button
                      onClick={() => removeDay(idx)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Remove this day"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {d.meals.map((m, mi) => (
                    <div key={mi} className="flex items-start gap-2 text-xs text-slate-700">
                      <UtensilsCrossed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                      <div>
                        <span className="font-semibold capitalize">{m.mealType}:</span>{' '}
                        {m.items.map((it) => `${it.quantity} ${it.unit} ${it.name} (${Math.round(it.kcal)} kcal)`).join(', ')}
                      </div>
                    </div>
                  ))}

                  {d.activities.map((a, ai) => (
                    <div key={ai} className="flex items-center gap-2 text-xs text-rose-700">
                      <Activity className="h-3.5 w-3.5 shrink-0" />
                      <span className="capitalize">
                        {a.activityType.replace('_', ' ')} — {a.durationMinutes} min ({a.intensity})
                        {a.manualKcal ? ` · ${a.manualKcal} kcal` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
