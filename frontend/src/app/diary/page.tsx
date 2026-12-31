'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Pencil, Plus, Trash2, UtensilsCrossed, X } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import { formatReadableDate, getTodayLocalDate } from '@/lib/date';
import type { MealRecord, MealType } from '@/lib/types';

export default function DiaryPage() {
  const { user } = useAuth();
  const [date, setDate] = useState(getTodayLocalDate);
  const [meals, setMeals] = useState<MealRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline edit state (supports fixing meal date across midnight, slot, or note)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editMealType, setEditMealType] = useState<MealType>('breakfast');
  const [editNote, setEditNote] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ meals: MealRecord[] }>(`/api/v1/meals?date=${date}`);
      setMeals(res.meals);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load diary.');
    } finally {
      setLoading(false);
    }
  }, [user, date]);

  useEffect(() => {
    void load();
  }, [load]);

  const startEdit = (meal: MealRecord) => {
    setEditingId(meal.id);
    setEditDate(meal.localDate.slice(0, 10));
    setEditMealType(meal.mealType);
    setEditNote(meal.note ?? '');
  };

  const saveEdit = async (id: string) => {
    await apiFetch(`/api/v1/meals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        localDate: editDate,
        mealType: editMealType,
        note: editNote.trim() || null,
      }),
    });
    setEditingId(null);
    void load();
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/v1/meals/${id}`, { method: 'DELETE' });
    void load();
  };

  const handleDuplicateToday = async (id: string) => {
    await apiFetch(`/api/v1/meals/${id}/duplicate`, {
      method: 'POST',
      body: JSON.stringify({ localDate: getTodayLocalDate() }),
    });
    if (date === getTodayLocalDate()) void load();
  };

  const totalKcal = meals.reduce((s, m) => s + Math.round(Number(m.totalKcal)), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Food Diary</h1>
          <p className="text-sm text-slate-500">
            {formatReadableDate(date)} · Total: <strong className="stat-num text-slate-900">{totalKcal} kcal</strong>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="input w-auto py-2 text-xs font-semibold"
          />
          <Link href={`/add-meal?date=${date}`} className="btn-primary py-2 text-xs">
            <Plus className="h-3.5 w-3.5" /> Add meal
          </Link>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>
      ) : null}

      {loading ? (
        <div className="card text-sm text-slate-500">Loading meals…</div>
      ) : meals.length === 0 ? (
        <div className="card flex flex-col items-center py-12 text-center">
          <UtensilsCrossed className="mb-3 h-8 w-8 text-slate-300" />
          <p className="text-sm font-semibold text-slate-700">No meals recorded for {date}</p>
          <p className="mt-1 text-xs text-slate-500">Missing entries are kept distinct from zero intake.</p>
          <Link href={`/add-meal?date=${date}`} className="btn-primary mt-4 text-xs">
            Log a meal
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {meals.map((meal) => {
            const isEditing = editingId === meal.id;
            return (
              <div key={meal.id} className="card space-y-3">
                {isEditing ? (
                  <div className="space-y-3 rounded-xl bg-slate-50 p-3">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div>
                        <label className="label">Date</label>
                        <input
                          type="date"
                          className="input py-1.5 text-xs"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label">Meal Slot</label>
                        <select
                          className="input py-1.5 text-xs capitalize"
                          value={editMealType}
                          onChange={(e) => setEditMealType(e.target.value as MealType)}
                        >
                          <option value="breakfast">Breakfast</option>
                          <option value="lunch">Lunch</option>
                          <option value="snacks">Snacks</option>
                          <option value="dinner">Dinner</option>
                          <option value="custom">Custom</option>
                        </select>
                      </div>
                      <div>
                        <label className="label">Note</label>
                        <input
                          className="input py-1.5 text-xs"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="Optional note"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setEditingId(null)} className="btn-secondary px-3 py-1.5 text-xs">
                        <X className="h-3.5 w-3.5" /> Cancel
                      </button>
                      <button onClick={() => void saveEdit(meal.id)} className="btn-primary px-3 py-1.5 text-xs">
                        <Check className="h-3.5 w-3.5" /> Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold capitalize text-brand-800">
                          {meal.mealType}
                        </span>
                        <span className="text-[11px] font-medium uppercase text-slate-400">
                          {meal.inputMethod.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="stat-num mt-1 text-lg font-bold text-slate-900">
                        {Math.round(Number(meal.totalKcal))} kcal
                      </p>
                      <p className="stat-num text-xs text-slate-500">
                        P {meal.totalProteinG}g · C {meal.totalCarbsG}g · F {meal.totalFatG}g · Fibre {meal.totalFibreG}g
                      </p>
                      {meal.note ? <p className="mt-1 text-[11px] italic text-slate-500">{meal.note}</p> : null}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => startEdit(meal)}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-brand-700"
                        title="Edit meal date / slot / note"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => void handleDuplicateToday(meal.id)}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-brand-700"
                        title="Duplicate to today"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => void handleDelete(meal.id)}
                        className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        title="Delete meal"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="divide-y divide-slate-100 rounded-xl bg-slate-50/70 px-3">
                  {meal.items.map((it, idx) => (
                    <div key={it.id ?? idx} className="flex items-center justify-between py-2 text-xs">
                      <div>
                        <span className="font-semibold text-slate-800">{it.foodNameSnapshot}</span>
                        <span className="ml-1.5 text-slate-500">
                          {it.quantity} {it.unit}
                        </span>
                      </div>
                      <span className="stat-num font-semibold text-slate-700">{Math.round(Number(it.kcal))} kcal</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
