import { env, featureFlags } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import {
  aiFoodAnalysisResultSchema,
  type AiFoodAnalysisResult,
} from '../schemas/api.js';
import {
  ACTIVITY_ANALYSIS_SYSTEM_PROMPT,
  ACTIVITY_PROMPT_VERSION,
  ASSISTANT_PROMPT_VERSION,
  ASSISTANT_SYSTEM_PROMPT,
  FOOD_ANALYSIS_SYSTEM_PROMPT,
  FOOD_PROMPT_VERSION,
  HISTORY_IMPORT_SYSTEM_PROMPT,
} from './prompts.js';

interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

interface GeminiResponsePayload {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  error?: { message?: string; code?: number };
}

function assertGeminiConfigured(): string {
  if (!featureFlags.geminiConfigured || !env.GEMINI_API_KEY) {
    throw new AppError(
      503,
      'GEMINI_NOT_CONFIGURED',
      'Gemini AI is not configured yet. Add GEMINI_API_KEY in backend/.env to enable AI logging and assistant chat.',
    );
  }
  return env.GEMINI_API_KEY;
}

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

async function callGemini(params: {
  systemInstruction: string;
  userParts: GeminiPart[];
  jsonMode?: boolean;
  temperature?: number;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{ text: string; latencyMs: number; model: string }> {
  const apiKey = assertGeminiConfigured();
  const model = env.GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = [
    ...(params.history ?? []).map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.content }],
    })),
    {
      role: 'user',
      parts: params.userParts,
    },
  ];

  const body = {
    systemInstruction: {
      parts: [{ text: params.systemInstruction }],
    },
    contents,
    generationConfig: {
      temperature: params.temperature ?? 0.2,
      ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  const maxAttempts = 2;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.AI_REQUEST_TIMEOUT_MS);
    const started = Date.now();

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - started;

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        logger.warn('Gemini API non-OK response', {
          status: response.status,
          attempt,
          model,
        });
        if (response.status >= 500 && attempt < maxAttempts) {
          lastError = new Error(`Gemini HTTP ${response.status}`);
          continue;
        }
        throw new AppError(
          502,
          'AI_PROVIDER_ERROR',
          `AI service returned an error (HTTP ${response.status}). Please retry or log manually.`,
          env.NODE_ENV === 'development' ? errText.slice(0, 300) : undefined,
        );
      }

      const payload = (await response.json()) as GeminiResponsePayload;
      const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        throw new AppError(
          502,
          'AI_EMPTY_RESPONSE',
          'AI service returned an empty response. Please try again or log manually.',
        );
      }

      return { text, latencyMs, model };
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        lastError = new AppError(
          504,
          'AI_TIMEOUT',
          'AI analysis timed out. Please try again or log manually.',
        );
      } else {
        lastError = err;
      }
      if (attempt >= maxAttempts) break;
    } finally {
      clearTimeout(timer);
    }
  }

  if (lastError instanceof AppError) throw lastError;
  throw new AppError(
    502,
    'AI_UNAVAILABLE',
    'Could not reach AI service right now. You can continue logging manually.',
  );
}

function parseFoodResult(rawText: string): AiFoodAnalysisResult {
  let json: unknown;
  try {
    json = JSON.parse(extractJsonText(rawText));
  } catch {
    throw new AppError(
      502,
      'AI_INVALID_JSON',
      'AI returned an unreadable format. Please rephrase or log manually.',
    );
  }
  const parsed = aiFoodAnalysisResultSchema.safeParse(json);
  if (!parsed.success) {
    throw new AppError(
      502,
      'AI_SCHEMA_MISMATCH',
      'AI response did not match the nutrition schema. Please retry or log manually.',
    );
  }
  return parsed.data;
}

export async function analyzeFoodText(params: {
  text: string;
  mealType?: string;
  languageHint?: string;
}): Promise<{ result: AiFoodAnalysisResult; model: string; promptVersion: string; latencyMs: number }> {
  const userPrompt = [
    `Meal description: "${params.text}"`,
    params.mealType ? `User-selected meal slot: ${params.mealType}` : 'Meal slot not specified; infer if obvious.',
    params.languageHint && params.languageHint !== 'auto' ? `Language hint: ${params.languageHint}` : '',
    'Extract each food item with realistic Indian serving estimates and return JSON.',
  ]
    .filter(Boolean)
    .join('\n');

  const { text, model, latencyMs } = await callGemini({
    systemInstruction: FOOD_ANALYSIS_SYSTEM_PROMPT,
    userParts: [{ text: userPrompt }],
    jsonMode: true,
    temperature: 0.1,
  });

  return {
    result: parseFoodResult(text),
    model,
    promptVersion: FOOD_PROMPT_VERSION,
    latencyMs,
  };
}

export async function analyzeFoodImage(params: {
  buffer: Buffer;
  mimeType: string;
  caption?: string;
  mealType?: string;
}): Promise<{ result: AiFoodAnalysisResult; model: string; promptVersion: string; latencyMs: number }> {
  const prompt = [
    'Analyze this meal photo and identify visible foods, likely preparation method, and approximate portion sizes.',
    params.caption ? `User note: "${params.caption}"` : '',
    params.mealType ? `Selected meal slot: ${params.mealType}` : '',
    'Flag any hidden calories (ghee, oil, butter, sugar, gravy) or uncertain portion sizes as assumptions/follow-up questions.',
  ]
    .filter(Boolean)
    .join('\n');

  const { text, model, latencyMs } = await callGemini({
    systemInstruction: FOOD_ANALYSIS_SYSTEM_PROMPT,
    userParts: [
      { text: prompt },
      {
        inlineData: {
          mimeType: params.mimeType,
          data: params.buffer.toString('base64'),
        },
      },
    ],
    jsonMode: true,
    temperature: 0.2,
  });

  return {
    result: parseFoodResult(text),
    model,
    promptVersion: FOOD_PROMPT_VERSION,
    latencyMs,
  };
}

export async function analyzeFoodAudio(params: {
  buffer: Buffer;
  mimeType: string;
  mealType?: string;
}): Promise<{ result: AiFoodAnalysisResult; model: string; promptVersion: string; latencyMs: number }> {
  const prompt = [
    'Listen to this meal voice note (may be in Hindi, Hinglish, or English).',
    'Transcribe it into "transcription", extract each food item with portion and nutrition estimates, and flag uncertainties.',
    params.mealType ? `Selected meal slot: ${params.mealType}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const { text, model, latencyMs } = await callGemini({
    systemInstruction: FOOD_ANALYSIS_SYSTEM_PROMPT,
    userParts: [
      { text: prompt },
      {
        inlineData: {
          mimeType: params.mimeType,
          data: params.buffer.toString('base64'),
        },
      },
    ],
    jsonMode: true,
    temperature: 0.15,
  });

  return {
    result: parseFoodResult(text),
    model,
    promptVersion: FOOD_PROMPT_VERSION,
    latencyMs,
  };
}

export type AssistantProposedAction =
  | { type: 'log_water'; amountMl: number; note?: string }
  | { type: 'log_weight'; weightKg: number; note?: string | null }
  | {
      type: 'log_meal';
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
    }
  | {
      type: 'log_activity';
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
      intensity: 'low' | 'moderate' | 'high';
      estimatedKcal: number;
      note?: string | null;
    };

export async function runGroundedAssistant(params: {
  message: string;
  contextSnapshot: Record<string, unknown>;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{
  reply: string;
  actions: AssistantProposedAction[];
  model: string;
  promptVersion: string;
  latencyMs: number;
}> {
  const userText = [
    '=== AUTHENTICATED USER DATA SNAPSHOT ===',
    JSON.stringify(params.contextSnapshot, null, 2),
    '=== END SNAPSHOT ===',
    '',
    `User message: ${params.message}`,
    'Return JSON with "reply" and "actions" ([] if no logging requested).',
  ].join('\n');

  const { text, model, latencyMs } = await callGemini({
    systemInstruction: ASSISTANT_SYSTEM_PROMPT,
    userParts: [{ text: userText }],
    history: params.history,
    jsonMode: true,
    temperature: 0.2,
  });

  let reply = text.trim();
  let actions: AssistantProposedAction[] = [];

  try {
    const parsed = JSON.parse(extractJsonText(text)) as {
      reply?: string;
      actions?: AssistantProposedAction[];
    };
    if (typeof parsed.reply === 'string') reply = parsed.reply.trim();
    if (Array.isArray(parsed.actions)) actions = parsed.actions;
  } catch {
    // Fallback to plain reply if model emitted non-JSON text
  }

  return {
    reply,
    actions,
    model,
    promptVersion: ASSISTANT_PROMPT_VERSION,
    latencyMs,
  };
}

export interface ParsedHistoryDay {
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
    activityType: 'walking' | 'running' | 'cycling' | 'gym' | 'resistance_training' | 'yoga' | 'swimming' | 'custom';
    durationMinutes: number;
    intensity: 'low' | 'moderate' | 'high';
    manualKcal: number | null;
    note: string | null;
  }>;
  weightKg: number | null;
}

export async function parseHistoryImportText(params: {
  rawText: string;
  referenceDate: string;
}): Promise<{ days: ParsedHistoryDay[]; notes: string; model: string; latencyMs: number }> {
  const userPrompt = [
    `Reference today date: ${params.referenceDate}`,
    'Parse the following multi-day nutrition/activity/weight log carefully into JSON:',
    '---',
    params.rawText,
    '---',
  ].join('\n');

  const { text, model, latencyMs } = await callGemini({
    systemInstruction: HISTORY_IMPORT_SYSTEM_PROMPT,
    userParts: [{ text: userPrompt }],
    jsonMode: true,
    temperature: 0.1,
  });

  let parsed: { days?: ParsedHistoryDay[]; notes?: string };
  try {
    parsed = JSON.parse(extractJsonText(text)) as { days?: ParsedHistoryDay[]; notes?: string };
  } catch {
    throw new AppError(
      502,
      'AI_INVALID_JSON',
      'Could not parse imported text into structured JSON. Try pasting fewer days at a time.',
    );
  }

  return {
    days: Array.isArray(parsed.days) ? parsed.days : [],
    notes: typeof parsed.notes === 'string' ? parsed.notes : '',
    model,
    latencyMs,
  };
}

export interface AiActivitySegment {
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

export interface AiActivityAnalysisResult {
  transcription?: string | null;
  activities: AiActivitySegment[];
  totalEstimatedKcal: number;
  needsClarification: boolean;
  followUpQuestions: string[];
  notes: string;
  disclaimer: string;
}

function normalizeActivityResponse(rawText: string): AiActivityAnalysisResult {
  let parsed: Partial<AiActivityAnalysisResult>;
  try {
    parsed = JSON.parse(extractJsonText(rawText)) as Partial<AiActivityAnalysisResult>;
  } catch {
    throw new AppError(
      502,
      'AI_INVALID_JSON',
      'AI returned an unreadable activity format. Please try again or rephrase.',
    );
  }

  const activities = Array.isArray(parsed.activities) ? parsed.activities : [];
  const totalEstimatedKcal = activities.reduce(
    (s, a) => s + Math.max(0, Math.round(Number(a.estimatedKcal) || 0)),
    0,
  );

  return {
    transcription: typeof parsed.transcription === 'string' ? parsed.transcription : null,
    activities: activities.map((a) => ({
      label: String(a.label || a.activityType || 'Activity'),
      activityType: a.activityType || 'custom',
      durationMinutes: Math.max(1, Number(a.durationMinutes) || 10),
      distanceKm: a.distanceKm != null ? Number(a.distanceKm) : null,
      intensity: a.intensity || 'moderate',
      metUsed: Number(a.metUsed) || 3.5,
      estimatedKcal: Math.max(0, Math.round(Number(a.estimatedKcal) || 0)),
      confidence: a.confidence || 'medium',
      assumptions: String(a.assumptions || ''),
    })),
    totalEstimatedKcal,
    needsClarification: Boolean(parsed.needsClarification),
    followUpQuestions: Array.isArray(parsed.followUpQuestions) ? parsed.followUpQuestions : [],
    notes: typeof parsed.notes === 'string' ? parsed.notes : '',
    disclaimer:
      typeof parsed.disclaimer === 'string'
        ? parsed.disclaimer
        : 'Active burn estimates subtract resting BMR (MET − 1) to avoid double counting against your normal daily burn.',
  };
}

export async function analyzeActivityText(params: {
  text: string;
  weightKg: number;
}): Promise<{
  result: AiActivityAnalysisResult;
  model: string;
  promptVersion: string;
  latencyMs: number;
}> {
  const userPrompt = [
    `User body weight: ${params.weightKg} kg`,
    `Activity / commute description: "${params.text}"`,
    'Estimate realistic NET-above-rest active calories (MET - 1.0) so baseline BMR is not double-counted.',
    'If the user describes a round-trip, include both ways. Do NOT inflate passive train/bus sitting time.',
    'Return ONLY valid JSON.',
  ].join('\n');

  const { text, model, latencyMs } = await callGemini({
    systemInstruction: ACTIVITY_ANALYSIS_SYSTEM_PROMPT,
    userParts: [{ text: userPrompt }],
    jsonMode: true,
    temperature: 0.1,
  });

  return {
    result: normalizeActivityResponse(text),
    model,
    promptVersion: ACTIVITY_PROMPT_VERSION,
    latencyMs,
  };
}

export async function analyzeActivityAudio(params: {
  buffer: Buffer;
  mimeType: string;
  weightKg: number;
}): Promise<{
  result: AiActivityAnalysisResult;
  model: string;
  promptVersion: string;
  latencyMs: number;
}> {
  const prompt = [
    `User body weight: ${params.weightKg} kg`,
    'Listen to this voice note describing walks, commutes, stairs, chores, or workouts (may be in Hindi, Hinglish, or English).',
    'Include what the user said inside a "transcription" field in the JSON, then break down every active segment with NET-above-rest calories (MET - 1.0).',
    'If round-trip is mentioned, include both ways. Do NOT inflate passive train/bus sitting time.',
    'Return ONLY valid JSON.',
  ].join('\n');

  const { text, model, latencyMs } = await callGemini({
    systemInstruction: ACTIVITY_ANALYSIS_SYSTEM_PROMPT,
    userParts: [
      { text: prompt },
      { inlineData: { mimeType: params.mimeType, data: params.buffer.toString('base64') } },
    ],
    jsonMode: true,
    temperature: 0.1,
  });

  return {
    result: normalizeActivityResponse(text),
    model,
    promptVersion: ACTIVITY_PROMPT_VERSION,
    latencyMs,
  };
}

export async function analyzeActivityImage(params: {
  buffer: Buffer;
  mimeType: string;
  weightKg: number;
  caption?: string;
}): Promise<{
  result: AiActivityAnalysisResult;
  model: string;
  promptVersion: string;
  latencyMs: number;
}> {
  const prompt = [
    `User body weight: ${params.weightKg} kg`,
    'Analyze this image/screenshot (e.g. step counter, Google Fit, Apple Health, smartwatch, treadmill display, or gym log).',
    params.caption ? `User note: "${params.caption}"` : '',
    'Extract the activity, steps, distance, duration, and active calories. If gross calories are shown, note that clearly in assumptions and estimate NET active calories above resting BMR where appropriate.',
    'Return ONLY valid JSON.',
  ]
    .filter(Boolean)
    .join('\n');

  const { text, model, latencyMs } = await callGemini({
    systemInstruction: ACTIVITY_ANALYSIS_SYSTEM_PROMPT,
    userParts: [
      { text: prompt },
      { inlineData: { mimeType: params.mimeType, data: params.buffer.toString('base64') } },
    ],
    jsonMode: true,
    temperature: 0.1,
  });

  return {
    result: normalizeActivityResponse(text),
    model,
    promptVersion: ACTIVITY_PROMPT_VERSION,
    latencyMs,
  };
}
