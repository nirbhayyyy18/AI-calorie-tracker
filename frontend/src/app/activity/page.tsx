'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  Mic,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import { getTodayLocalDate } from '@/lib/date';
import type { ActivityRecord } from '@/lib/types';

type ActivityMode = 'text' | 'voice' | 'photo' | 'manual';

interface AiActivityCandidate {
  localId: string;
  label: string;
  activityType:
    | 'walking'
    | 'running'
    | 'cycling'
    | 'gym'
    | 'resistance_training'
    | 'yoga'
    | 'swimming'
    | 'custom';
  durationMinutes: number;
  distanceKm: number | null;
  intensity: 'low' | 'moderate' | 'high';
  metUsed: number;
  estimatedKcal: number;
  confidence: 'high' | 'medium' | 'low';
  assumptions: string;
}

interface AiActivityResponse {
  analysis: {
    transcription?: string | null;
    activities: Omit<AiActivityCandidate, 'localId'>[];
    totalEstimatedKcal: number;
    needsClarification: boolean;
    followUpQuestions: string[];
    notes: string;
    disclaimer: string;
  };
  meta: {
    model: string;
    weightUsedKg: number;
    weightSource: string;
    latencyMs: number;
  };
}

function ActivityContent() {
  const { user } = useAuth();
  const params = useSearchParams();
  const initialDate = params.get('date') || getTodayLocalDate();
  const initialQuery = params.get('q') || '';
  const initialModeParam = params.get('mode') as ActivityMode | null;
  const initialMode: ActivityMode =
    initialModeParam && ['text', 'voice', 'photo', 'manual'].includes(initialModeParam)
      ? initialModeParam
      : 'text';

  const [date, setDate] = useState(initialDate);
  const [mode, setMode] = useState<ActivityMode>(initialMode);
  const [items, setItems] = useState<ActivityRecord[]>([]);

  // AI text state
  const [aiText, setAiText] = useState(initialQuery);
  const [analyzing, setAnalyzing] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Photo / screenshot state (Google Fit, smartwatch, treadmill, etc.)
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');

  // Shared AI review state
  const [reviewSegments, setReviewSegments] = useState<AiActivityCandidate[]>([]);
  const [transcription, setTranscription] = useState<string | null>(null);
  const [aiNotes, setAiNotes] = useState<string>('');
  const [aiQuestions, setAiQuestions] = useState<string[]>([]);
  const [aiDisclaimer, setAiDisclaimer] = useState<string>('');
  const [weightUsed, setWeightUsed] = useState<number | null>(null);
  const [savingAi, setSavingAi] = useState(false);

  // Manual fallback state
  const [activityType, setActivityType] = useState('walking');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [intensity, setIntensity] = useState<'low' | 'moderate' | 'high'>('moderate');
  const [steps, setSteps] = useState('');
  const [distanceKm, setDistanceKm] = useState('');
  const [manualKcal, setManualKcal] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ activities: ActivityRecord[] }>(`/api/v1/activities?date=${date}`);
      setItems(res.activities);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load activities.');
    }
  }, [user, date]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyAiResult = (res: AiActivityResponse) => {
    setReviewSegments(
      res.analysis.activities.map((a, idx) => ({
        ...a,
        localId: `${Date.now()}-${idx}`,
      })),
    );
    setTranscription(res.analysis.transcription ?? null);
    setAiNotes(res.analysis.notes);
    setAiQuestions(res.analysis.followUpQuestions ?? []);
    setAiDisclaimer(res.analysis.disclaimer);
    setWeightUsed(res.meta.weightUsedKg);
  };

  const handleAnalyzeAiText = async () => {
    if (!aiText.trim()) return;
    setAnalyzing(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<AiActivityResponse>('/api/v1/ai/activity/text', {
        method: 'POST',
        body: JSON.stringify({ text: aiText.trim(), localDate: date }),
      });
      applyAiResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI activity estimation failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const startVoiceRecording = async () => {
    setError(null);
    setSuccess(null);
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
          fd.append('audio', blob, 'activity.webm');
          const res = await apiFetch<AiActivityResponse>('/api/v1/ai/activity/voice', {
            method: 'POST',
            body: fd,
          });
          applyAiResult(res);
          setVoiceNote('Done! Review estimated segments below.');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Voice activity analysis failed.');
        } finally {
          setAnalyzing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setVoiceNote('Recording… describe your walk, commute, stairs, or workout in Hindi/Hinglish/English.');
    } catch {
      setError('Microphone permission denied or unavailable. Please type your activity instead.');
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      setVoiceNote('Processing audio with AI…');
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
      if (photoCaption.trim()) fd.append('caption', photoCaption.trim());
      const res = await apiFetch<AiActivityResponse>('/api/v1/ai/activity/image', {
        method: 'POST',
        body: fd,
      });
      applyAiResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activity screenshot analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const updateSegment = (id: string, patch: Partial<AiActivityCandidate>) => {
    setReviewSegments((prev) => prev.map((s) => (s.localId === id ? { ...s, ...patch } : s)));
  };

  const removeSegment = (id: string) => {
    setReviewSegments((prev) => prev.filter((s) => s.localId !== id));
  };

  const handleSaveAiSegments = async () => {
    if (reviewSegments.length === 0) return;
    setSavingAi(true);
    setError(null);
    try {
      for (const seg of reviewSegments) {
        await apiFetch('/api/v1/activities', {
          method: 'POST',
          body: JSON.stringify({
            localDate: date,
            activityType: seg.activityType,
            customLabel: seg.label,
            durationMinutes: Math.max(1, Number(seg.durationMinutes) || 10),
            distanceKm: seg.distanceKm,
            intensity: seg.intensity,
            manualKcal: Math.max(0, Math.round(Number(seg.estimatedKcal) || 0)),
            note: `AI (${seg.confidence} conf.): ${seg.assumptions}`.slice(0, 480),
          }),
        });
      }
      setSuccess(`Saved ${reviewSegments.length} activity segment(s) — added to today's Total Burn!`);
      setReviewSegments([]);
      setAiText('');
      setPhotoFile(null);
      setPhotoPreview(null);
      setPhotoCaption('');
      setTranscription(null);
      setAiQuestions([]);
      setAiNotes('');
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save activities.');
    } finally {
      setSavingAi(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingManual(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/v1/activities', {
        method: 'POST',
        body: JSON.stringify({
          localDate: date,
          activityType,
          durationMinutes: Number(durationMinutes),
          intensity,
          steps: steps ? Number(steps) : null,
          distanceKm: distanceKm ? Number(distanceKm) : null,
          manualKcal: manualKcal ? Number(manualKcal) : null,
        }),
      });
      setSteps('');
      setDistanceKm('');
      setManualKcal('');
      setSuccess('Activity saved and added to today’s Total Burn!');
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log activity.');
    } finally {
      setSavingManual(false);
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/v1/activities/${id}`, { method: 'DELETE' });
    void load();
  };

  const totalBurn = items.reduce((s, a) => s + a.estimatedKcal, 0);
  const reviewTotal = reviewSegments.reduce((s, a) => s + (Number(a.estimatedKcal) || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Activity &amp; Movement Burn</h1>
          <p className="text-sm text-slate-500">
            Log walks, commutes, stairs, or workouts via text, voice, or screenshot — net calories above rest (MET − 1).
          </p>
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="input w-auto py-2 text-xs font-semibold"
        />
      </div>

      {/* Mode Tabs: Text | Voice | Photo/Screenshot | Manual */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {(
          [
            { id: 'text', label: 'AI Text', icon: Sparkles },
            { id: 'voice', label: 'Voice', icon: Mic },
            { id: 'photo', label: 'Photo', icon: Camera },
            { id: 'manual', label: 'Manual', icon: SlidersHorizontal },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => {
              setMode(id);
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition ${
              mode === id ? 'bg-rose-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {mode === 'text' ? (
        <div className="card space-y-4 border-rose-200/60 bg-gradient-to-br from-white to-rose-50/30">
          <div>
            <label className="label">Tell AI what you did (Hindi, Hinglish, or English)</label>
            <textarea
              rows={3}
              className="input resize-none bg-white"
              placeholder='e.g. "Subeh ghar se Kurla station walk, FOB staircase, Vidyavihar se office walk (return bhi same) + lunch ke baad 10 min walk"'
              value={aiText}
              onChange={(e) => setAiText(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500">
              AI subtracts resting BMR (MET − 1) so calories are never double-counted with your body’s normal daily burn.
            </p>
            <button
              type="button"
              onClick={() => void handleAnalyzeAiText()}
              disabled={analyzing || aiText.trim().length < 3}
              className="btn-primary bg-rose-600 hover:bg-rose-700"
            >
              {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Estimate Burn with AI
            </button>
          </div>
        </div>
      ) : null}

      {mode === 'voice' ? (
        <div className="card flex flex-col items-center gap-4 border-rose-200/60 bg-gradient-to-br from-white to-rose-50/30 py-8 text-center">
          <button
            type="button"
            onClick={recording ? stopVoiceRecording : () => void startVoiceRecording()}
            disabled={analyzing}
            className={`flex h-20 w-20 items-center justify-center rounded-full shadow-md transition ${
              recording
                ? 'animate-pulse bg-slate-900 text-white'
                : 'bg-rose-600 text-white hover:bg-rose-700'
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
              {recording ? 'Tap to stop & estimate burn' : 'Tap microphone to record activity'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {voiceNote ?? 'Say: "Aaj lunch ke baad 15 min walk aur shaam ko 30 min gym kiya"'}
            </p>
          </div>
        </div>
      ) : null}

      {mode === 'photo' ? (
        <div className="card space-y-4 border-rose-200/60 bg-gradient-to-br from-white to-rose-50/30">
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-white/80 p-5 text-center">
            {photoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoPreview} alt="Activity screenshot preview" className="mb-3 max-h-56 rounded-xl object-contain" />
            ) : (
              <>
                <Upload className="mb-2 h-8 w-8 text-slate-400" />
                <span className="text-sm font-semibold text-slate-700">
                  Upload step counter, smartwatch, or treadmill photo
                </span>
                <span className="mt-1 text-xs text-slate-500">JPEG, PNG, WebP (max 5 MB)</span>
              </>
            )}

            <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-2.5">
              <label className="btn-secondary cursor-pointer text-xs">
                <Camera className="h-4 w-4 text-rose-600" />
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

              <label className="btn-primary cursor-pointer bg-rose-600 text-xs hover:bg-rose-700">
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
            className="input bg-white"
            placeholder="Optional note (e.g. Google Fit steps screenshot for today)"
            value={photoCaption}
            onChange={(e) => setPhotoCaption(e.target.value)}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleAnalyzePhoto()}
              disabled={analyzing || !photoFile}
              className="btn-primary bg-rose-600 hover:bg-rose-700"
            >
              {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Analyze Screenshot
            </button>
          </div>
        </div>
      ) : null}

      {mode === 'manual' ? (
        <form onSubmit={handleManualSubmit} className="card space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Manual Activity Entry</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label">Type</label>
              <select className="input capitalize" value={activityType} onChange={(e) => setActivityType(e.target.value)}>
                <option value="walking">Walking</option>
                <option value="running">Running</option>
                <option value="cycling">Cycling</option>
                <option value="gym">Gym</option>
                <option value="resistance_training">Resistance Training</option>
                <option value="yoga">Yoga</option>
                <option value="swimming">Swimming</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <label className="label">Duration (min)</label>
              <input
                type="number"
                required
                min={1}
                className="input stat-num"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="label">Intensity</label>
              <select
                className="input"
                value={intensity}
                onChange={(e) => setIntensity(e.target.value as 'low' | 'moderate' | 'high')}
              >
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label className="label">Steps (optional)</label>
              <input type="number" className="input stat-num" value={steps} onChange={(e) => setSteps(e.target.value)} />
            </div>
            <div>
              <label className="label">Distance km (optional)</label>
              <input type="number" step="0.1" className="input stat-num" value={distanceKm} onChange={(e) => setDistanceKm(e.target.value)} />
            </div>
            <div>
              <label className="label">Manual kcal override</label>
              <input
                type="number"
                className="input stat-num"
                placeholder="Leave blank for net MET"
                value={manualKcal}
                onChange={(e) => setManualKcal(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={savingManual || !user} className="btn-primary">
              {savingManual ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Save Activity
            </button>
          </div>
        </form>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{error}</div>
      ) : null}
      {success ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> {success}
        </div>
      ) : null}

      {/* AI Review Segments before saving */}
      {reviewSegments.length > 0 ? (
        <div className="card space-y-4 border-brand-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Review Estimated Burn Before Saving</h2>
              <p className="text-xs text-slate-500">
                Total active burn: <strong className="stat-num text-rose-600">{reviewTotal} kcal</strong>
                {weightUsed ? ` (calculated for ${weightUsed} kg body weight)` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveAiSegments()}
              disabled={savingAi}
              className="btn-primary"
            >
              {savingAi ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Confirm &amp; Add to Today’s Burn
            </button>
          </div>

          {transcription ? (
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <span className="font-semibold">Transcription:</span> &ldquo;{transcription}&rdquo;
            </div>
          ) : null}

          {aiNotes ? (
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">{aiNotes}</div>
          ) : null}

          {aiQuestions.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="mb-1 flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-3.5 w-3.5" /> Quick check for better accuracy:
              </p>
              <ul className="list-inside list-disc space-y-0.5">
                {aiQuestions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="space-y-2.5">
            {reviewSegments.map((seg) => (
              <div key={seg.localId} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="flex-1">
                    <input
                      className="input py-1.5 text-sm font-semibold"
                      value={seg.label}
                      onChange={(e) => updateSegment(seg.localId, { label: e.target.value })}
                    />
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold capitalize ${
                          seg.confidence === 'high'
                            ? 'bg-emerald-100 text-emerald-800'
                            : seg.confidence === 'medium'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {seg.confidence} confidence
                      </span>
                      <span>MET {seg.metUsed}</span>
                      <span>· {seg.assumptions}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => removeSegment(seg.localId)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Remove segment"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500">Minutes</label>
                    <input
                      type="number"
                      className="input stat-num py-1.5 text-xs"
                      value={seg.durationMinutes}
                      onChange={(e) => updateSegment(seg.localId, { durationMinutes: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500">Intensity</label>
                    <select
                      className="input py-1.5 text-xs"
                      value={seg.intensity}
                      onChange={(e) =>
                        updateSegment(seg.localId, {
                          intensity: e.target.value as 'low' | 'moderate' | 'high',
                        })
                      }
                    >
                      <option value="low">Low</option>
                      <option value="moderate">Moderate</option>
                      <option value="high">High</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500">Active kcal</label>
                    <input
                      type="number"
                      className="input stat-num py-1.5 text-xs font-bold text-rose-700"
                      value={seg.estimatedKcal}
                      onChange={(e) => updateSegment(seg.localId, { estimatedKcal: Number(e.target.value) })}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {aiDisclaimer ? <p className="text-[11px] text-slate-500">{aiDisclaimer}</p> : null}
        </div>
      ) : null}

      {/* Saved Activities */}
      <div className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Logged on {date}</h2>
          <span className="stat-num text-sm font-extrabold text-rose-600">+{totalBurn} kcal active burn</span>
        </div>
        {items.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No activities logged on this date yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                    <Activity className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {a.customLabel || `${a.activityType.replace('_', ' ')}`} · {a.durationMinutes} min
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {a.intensity} intensity{a.note ? ` · ${a.note}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="stat-num text-sm font-bold text-slate-900">+{a.estimatedKcal} kcal</span>
                  <button
                    onClick={() => void handleDelete(a.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Delete activity"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ActivityPage() {
  return (
    <Suspense fallback={<div className="card text-sm text-slate-500">Loading activity tracker…</div>}>
      <ActivityContent />
    </Suspense>
  );
}
