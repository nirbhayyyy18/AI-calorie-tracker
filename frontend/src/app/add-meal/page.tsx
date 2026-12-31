'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  Mic,
  Plus,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, generateIdempotencyKey } from '@/lib/api';
import { getTodayLocalDate } from '@/lib/date';
import type { AiAnalysisResponse, AiCandidateItem, FoodItemRecord, MealType } from '@/lib/types';

type TabMode = 'text' | 'voice' | 'photo' | 'manual';

interface EditableItem {
  localId: string;
  foodItemId?: string | null;
  name: string;
  quantity: number;
  unit: string;
  preparationMethod: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  confidence: 'high' | 'medium' | 'low' | 'manual';
  assumptions: string;
}

function toEditable(items: AiCandidateItem[]): EditableItem[] {
  return items.map((i, idx) => ({
    localId: `${Date.now()}-${idx}`,
    name: i.name,
    quantity: i.quantity,
    unit: i.unit,
    preparationMethod: i.preparationMethod ?? '',
    kcal: Math.round(i.kcal),
    proteinG: Math.round(i.proteinG * 10) / 10,
    carbsG: Math.round(i.carbsG * 10) / 10,
    fatG: Math.round(i.fatG * 10) / 10,
    fibreG: Math.round((i.fibreG ?? 0) * 10) / 10,
    confidence: i.confidence,
    assumptions: i.assumptions,
  }));
}

function AddMealContent() {
  const router = useRouter();
  const params = useSearchParams();
  const initialMode = (params.get('mode') as TabMode) || 'text';
  const initialMealType = (params.get('mealType') as MealType) || 'breakfast';
  const initialDate = params.get('date') || getTodayLocalDate();
  const initialQuery = params.get('q') || '';

  const [mode, setMode] = useState<TabMode>(initialMode);
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [localDate, setLocalDate] = useState<string>(initialDate);
  const [textInput, setTextInput] = useState(initialQuery);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Manual search state
  const [searchQuery, setSearchQuery] = useState('');
  const [foods, setFoods] = useState<FoodItemRecord[]>([]);

  // AI review & confirmation state (NEVER saved until explicitly confirmed)
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reviewItems, setReviewItems] = useState<EditableItem[]>([]);
  const [inputMethod, setInputMethod] = useState<'manual' | 'text_ai' | 'voice_ai' | 'photo_ai'>('manual');
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [aiWarnings, setAiWarnings] = useState<string[]>([]);
  const [transcription, setTranscription] = useState<string | null>(null);
  const [disclaimer, setDisclaimer] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'manual') return;
    const t = setTimeout(() => {
      apiFetch<{ foods: FoodItemRecord[] }>(`/api/v1/foods?q=${encodeURIComponent(searchQuery)}`)
        .then((res) => setFoods(res.foods))
        .catch(() => setFoods([]));
    }, 250);
    return () => clearTimeout(t);
  }, [mode, searchQuery]);

  const applyAiResult = (res: AiAnalysisResponse) => {
    setReviewItems(toEditable(res.analysis.items));
    setInputMethod(res.meta.inputMethod);
    setPhotoPath(res.meta.photoPath ?? null);
    setAiWarnings(res.analysis.followUpQuestions ?? []);
    setTranscription(res.analysis.transcription ?? null);
    setDisclaimer(res.analysis.disclaimer);
    if (res.analysis.detectedMealType) setMealType(res.analysis.detectedMealType);
    setIdempotencyKey(generateIdempotencyKey());
  };

  const handleAnalyzeText = async () => {
    if (!textInput.trim()) return;
    setAnalyzing(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<AiAnalysisResponse>('/api/v1/ai/food/text', {
        method: 'POST',
        body: JSON.stringify({ text: textInput.trim(), mealType, localDate }),
      });
      applyAiResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analysis failed. Try Manual Search.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzePhoto = async () => {
    if (!photoFile) return;
    setAnalyzing(true);
    setError(null);
    setSuccess(null);
    try {
      const fd = new FormData();
      fd.append('image', photoFile);
      fd.append('mealType', mealType);
      if (photoCaption.trim()) fd.append('caption', photoCaption.trim());
      const res = await apiFetch<AiAnalysisResponse>('/api/v1/ai/food/image', {
        method: 'POST',
        body: fd,
      });
      applyAiResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo analysis failed. Try Manual Search.');
    } finally {
      setAnalyzing(false);
    }
  };

  const startVoiceRecording = async () => {
    setError(null);
    setVoiceNote(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 500) {
          setError('Recording was too short. Please try again.');
          return;
        }
        setAnalyzing(true);
        try {
          const fd = new FormData();
          fd.append('audio', blob, 'meal.webm');
          fd.append('mealType', mealType);
          const res = await apiFetch<AiAnalysisResponse>('/api/v1/ai/food/voice', {
            method: 'POST',
            body: fd,
          });
          applyAiResult(res);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Voice analysis failed. Try typing instead.');
        } finally {
          setAnalyzing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setVoiceNote('Recording… speak naturally in Hindi, Hinglish, or English.');
    } catch {
      setError('Microphone permission denied or unavailable. Please type or use Manual Search.');
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      setVoiceNote('Processing audio with AI…');
    }
  };

  const addCatalogueFood = (food: FoodItemRecord) => {
    setInputMethod('manual');
    setReviewItems((prev) => [
      ...prev,
      {
        localId: `${Date.now()}-${Math.random()}`,
        foodItemId: food.id,
        name: food.name,
        quantity: 1,
        unit: `${food.servingSize} ${food.servingUnit}`,
        preparationMethod: '',
        kcal: Math.round(Number(food.kcal)),
        proteinG: Math.round(Number(food.proteinG) * 10) / 10,
        carbsG: Math.round(Number(food.carbsG) * 10) / 10,
        fatG: Math.round(Number(food.fatG) * 10) / 10,
        fibreG: Math.round(Number(food.fibreG) * 10) / 10,
        confidence: 'manual',
        assumptions: `Source: ${food.source}`,
      },
    ]);
  };

  const addBlankItem = () => {
    setReviewItems((prev) => [
      ...prev,
      {
        localId: `${Date.now()}-${Math.random()}`,
        name: '',
        quantity: 1,
        unit: 'serving',
        preparationMethod: '',
        kcal: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
        fibreG: 0,
        confidence: 'manual',
        assumptions: 'User-entered item',
      },
    ]);
  };

  const updateItem = (id: string, patch: Partial<EditableItem>) => {
    setReviewItems((prev) => prev.map((it) => (it.localId === id ? { ...it, ...patch } : it)));
  };

  const removeItem = (id: string) => {
    setReviewItems((prev) => prev.filter((it) => it.localId !== id));
  };

  const handleConfirmSave = async () => {
    const valid = reviewItems.filter((i) => i.name.trim().length > 0);
    if (valid.length === 0) {
      setError('Add at least one food item before saving.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/v1/meals', {
        method: 'POST',
        body: JSON.stringify({
          localDate,
          mealType,
          inputMethod,
          status: 'confirmed',
          idempotencyKey,
          photoPath,
          items: valid.map((i) => ({
            foodItemId: i.foodItemId ?? null,
            foodNameSnapshot: i.name.trim(),
            quantity: Number(i.quantity) || 1,
            unit: i.unit || 'serving',
            preparationMethod: i.preparationMethod || null,
            kcal: Math.max(0, Number(i.kcal) || 0),
            proteinG: Math.max(0, Number(i.proteinG) || 0),
            carbsG: Math.max(0, Number(i.carbsG) || 0),
            fatG: Math.max(0, Number(i.fatG) || 0),
            fibreG: Math.max(0, Number(i.fibreG) || 0),
            estimateMetadata: { confidence: i.confidence, assumptions: i.assumptions },
          })),
        }),
      });
      setSuccess('Meal confirmed and saved to your diary!');
      setReviewItems([]);
      setTextInput('');
      setPhotoFile(null);
      setPhotoPreview(null);
      setIdempotencyKey(generateIdempotencyKey());
      setTimeout(() => router.push('/dashboard'), 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save meal.');
    } finally {
      setSaving(false);
    }
  };

  const totalKcal = reviewItems.reduce((s, i) => s + (Number(i.kcal) || 0), 0);
  const totalProtein = Math.round(reviewItems.reduce((s, i) => s + (Number(i.proteinG) || 0), 0) * 10) / 10;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Add Meal</h1>
        <p className="text-sm text-slate-500">
          AI estimates are suggestions — always review & confirm before anything is saved.
        </p>
      </div>

      {/* Date & Meal Slot */}
      <div className="card grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Calendar Date</label>
          <input
            type="date"
            className="input"
            value={localDate}
            onChange={(e) => setLocalDate(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Meal Category</label>
          <select
            className="input capitalize"
            value={mealType}
            onChange={(e) => setMealType(e.target.value as MealType)}
          >
            <option value="breakfast">Breakfast</option>
            <option value="lunch">Lunch</option>
            <option value="snacks">Snacks</option>
            <option value="dinner">Dinner</option>
            <option value="custom">Custom Meal</option>
          </select>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {(
          [
            { id: 'text', label: 'AI Text', icon: Sparkles },
            { id: 'voice', label: 'Voice', icon: Mic },
            { id: 'photo', label: 'Photo', icon: Camera },
            { id: 'manual', label: 'Manual', icon: Search },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => {
              setMode(id);
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition ${
              mode === id ? 'bg-brand-700 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Input Panel */}
      <div className="card space-y-4">
        {mode === 'text' ? (
          <>
            <label className="label">Describe your meal (Hindi, Hinglish, or English)</label>
            <textarea
              rows={3}
              className="input resize-none"
              placeholder='e.g. "Breakfast mein do medium aloo parathe aur ek bowl dahi khaya"'
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={addBlankItem}
                className="btn-secondary text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Add item manually
              </button>
              <button
                type="button"
                onClick={() => void handleAnalyzeText()}
                disabled={analyzing || !textInput.trim()}
                className="btn-primary"
              >
                {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Analyze with AI
              </button>
            </div>
          </>
        ) : null}

        {mode === 'voice' ? (
          <div className="flex flex-col items-center gap-4 py-4 text-center">
            <button
              type="button"
              onClick={recording ? stopVoiceRecording : () => void startVoiceRecording()}
              disabled={analyzing}
              className={`flex h-20 w-20 items-center justify-center rounded-full shadow-md transition ${
                recording
                  ? 'animate-pulse bg-rose-600 text-white'
                  : 'bg-brand-700 text-white hover:bg-brand-800'
              }`}
            >
              {analyzing ? (
                <Loader2 className="h-8 w-8 animate-spin" />
              ) : recording ? (
                <Square className="h-7 w-7" />
              ) : (
                <Mic className="h-8 w-8" />
              )}
            </button>
            <div>
              <p className="text-sm font-bold text-slate-900">
                {recording ? 'Tap to stop & analyze' : 'Tap microphone to record meal'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {voiceNote ?? 'Say: "Lunch mein 2 roti, 1 bowl dal tadka aur 100g paneer khaya"'}
              </p>
            </div>
          </div>
        ) : null}

        {mode === 'photo' ? (
          <div className="space-y-4">
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
              {photoPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photoPreview} alt="Meal preview" className="mb-3 max-h-56 rounded-xl object-contain" />
              ) : (
                <>
                  <Upload className="mb-2 h-8 w-8 text-slate-400" />
                  <span className="text-sm font-semibold text-slate-700">Add a meal photo</span>
                  <span className="mt-1 text-xs text-slate-500">JPEG, PNG, WebP (private storage, max 5 MB)</span>
                </>
              )}

              <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-2.5">
                <label className="btn-secondary cursor-pointer text-xs">
                  <Camera className="h-4 w-4 text-brand-700" />
                  Take Photo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      setPhotoFile(file);
                      setPhotoPreview(file ? URL.createObjectURL(file) : null);
                      e.target.value = '';
                    }}
                  />
                </label>

                <label className="btn-primary cursor-pointer text-xs">
                  <Upload className="h-4 w-4" />
                  Choose from Gallery
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      setPhotoFile(file);
                      setPhotoPreview(file ? URL.createObjectURL(file) : null);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
            <input
              type="text"
              className="input"
              placeholder="Optional note (e.g. cooked in 1 tsp ghee, half bowl rice)"
              value={photoCaption}
              onChange={(e) => setPhotoCaption(e.target.value)}
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleAnalyzePhoto()}
                disabled={analyzing || !photoFile}
                className="btn-primary"
              >
                {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                Analyze Photo
              </button>
            </div>
          </div>
        ) : null}

        {mode === 'manual' ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                className="input"
                placeholder="Search Indian foods (roti, dal, paneer, poha, egg...)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button type="button" onClick={addBlankItem} className="btn-secondary shrink-0 text-xs">
                <Plus className="h-4 w-4" /> Custom
              </button>
            </div>
            <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-100">
              {foods.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">
                  No matching foods loaded. Sign in & run seed script, or add a custom item above.
                </p>
              ) : (
                foods.map((food) => (
                  <button
                    key={food.id}
                    type="button"
                    onClick={() => addCatalogueFood(food)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition hover:bg-brand-50/50"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{food.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {food.servingSize} {food.servingUnit} · P {food.proteinG}g · C {food.carbsG}g · F {food.fatG}g
                      </p>
                    </div>
                    <span className="text-xs font-bold text-brand-700">+{Math.round(Number(food.kcal))} kcal</span>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> {success}
        </div>
      ) : null}

      {/* Mandatory Review & Confirm Screen */}
      {reviewItems.length > 0 ? (
        <div className="card space-y-4 border-brand-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Review & Confirm Before Saving</h2>
              <p className="text-xs text-slate-500">
                Total: <strong>{totalKcal} kcal</strong> · Protein: <strong>{totalProtein}g</strong>
              </p>
            </div>
            <button type="button" onClick={addBlankItem} className="btn-secondary px-3 py-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" /> Add row
            </button>
          </div>

          {transcription ? (
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <span className="font-semibold">Transcription:</span> &ldquo;{transcription}&rdquo;
            </div>
          ) : null}

          {aiWarnings.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="mb-1 flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-3.5 w-3.5" /> Please clarify / verify:
              </p>
              <ul className="list-inside list-disc space-y-0.5">
                {aiWarnings.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="space-y-3">
            {reviewItems.map((item) => (
              <div key={item.localId} className="rounded-xl border border-slate-200 p-3.5">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="flex-1 space-y-1">
                    <input
                      className="input py-1.5 font-semibold"
                      placeholder="Food name"
                      value={item.name}
                      onChange={(e) => updateItem(item.localId, { name: e.target.value })}
                    />
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold capitalize ${
                          item.confidence === 'high'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.confidence === 'medium'
                              ? 'bg-amber-100 text-amber-800'
                              : item.confidence === 'low'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {item.confidence} confidence
                      </span>
                      {item.assumptions ? <span>{item.assumptions}</span> : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.localId)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="Remove item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-slate-500">Qty</label>
                    <input
                      type="number"
                      step="0.25"
                      className="input py-1.5 text-xs"
                      value={item.quantity}
                      onChange={(e) => updateItem(item.localId, { quantity: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-slate-500">Unit</label>
                    <input
                      className="input py-1.5 text-xs"
                      value={item.unit}
                      onChange={(e) => updateItem(item.localId, { unit: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-slate-500">kcal</label>
                    <input
                      type="number"
                      className="input py-1.5 text-xs"
                      value={item.kcal}
                      onChange={(e) => updateItem(item.localId, { kcal: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-slate-500">Protein</label>
                    <input
                      type="number"
                      step="0.1"
                      className="input py-1.5 text-xs"
                      value={item.proteinG}
                      onChange={(e) => updateItem(item.localId, { proteinG: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-slate-500">Carbs</label>
                    <input
                      type="number"
                      step="0.1"
                      className="input py-1.5 text-xs"
                      value={item.carbsG}
                      onChange={(e) => updateItem(item.localId, { carbsG: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-slate-500">Fat</label>
                    <input
                      type="number"
                      step="0.1"
                      className="input py-1.5 text-xs"
                      value={item.fatG}
                      onChange={(e) => updateItem(item.localId, { fatG: Number(e.target.value) })}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {disclaimer ? (
            <p className="text-[11px] text-slate-500">{disclaimer}</p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReviewItems([])}
              className="btn-secondary"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmSave()}
              disabled={saving}
              className="btn-primary"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Confirm & Save Meal
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function AddMealPage() {
  return (
    <Suspense fallback={<div className="card text-sm text-slate-500">Loading meal logger…</div>}>
      <AddMealContent />
    </Suspense>
  );
}
