import { Router } from 'express';
import multer from 'multer';
import { env, featureFlags } from '../config/env.js';
import { getSql } from '../db/index.js';
import { asyncHandler, AppError } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { aiTextAnalysisSchema } from '../schemas/api.js';
import { z } from 'zod';
import {
  analyzeActivityAudio,
  analyzeActivityImage,
  analyzeActivityText,
  analyzeFoodAudio,
  analyzeFoodImage,
  analyzeFoodText,
  parseHistoryImportText,
} from '../ai/gemini.js';
import { getSupabaseAdminClient } from '../lib/supabase.js';
import { getOrCreateProfile } from '../services/nutritionService.js';
import { rebuildDailySummary } from '../services/dailySummaryService.js';
import { evaluateMilestonesForWeightLog } from '../services/milestoneService.js';
import { estimateActivityCalories } from '../domain/activities.js';
import { sumMacros } from '../domain/calculations.js';
import { toLocalDateString, isValidDateString } from '../lib/date.js';
import type { DbClient } from '../db/index.js';

export const aiRouter = Router();

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const ALLOWED_AUDIO_MIME = new Set([
  'audio/webm',
  'audio/wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
]);

const multerDefault = (multer as unknown as { default?: typeof multer }).default;
const multerFn = typeof multerDefault === 'function' ? multerDefault : multer;

const uploadImage = multerFn({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.AI_MAX_IMAGE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME.has(file.mimetype)) cb(null, true);
    else cb(new AppError(400, 'UNSUPPORTED_IMAGE_TYPE', `Unsupported image type: ${file.mimetype}`));
  },
});

const uploadAudio = multerFn({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.AI_MAX_AUDIO_BYTES },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_AUDIO_MIME.has(file.mimetype)) cb(null, true);
    else cb(new AppError(400, 'UNSUPPORTED_AUDIO_TYPE', `Unsupported audio type: ${file.mimetype}`));
  },
});

aiRouter.use(aiRateLimiter);

async function logAiInteraction(params: {
  userId: string;
  inputType: string;
  model: string;
  promptVersion: string;
  requestMetadata: Record<string, unknown>;
  structuredResult: Record<string, unknown>;
  status: string;
  latencyMs: number;
}) {
  if (!featureFlags.dbConfigured) return;
  try {
    await getOrCreateProfile(params.userId);
    const sql = getSql();
    await sql`
      INSERT INTO ai_interactions (
        user_id, input_type, model, prompt_version, request_metadata,
        structured_result, status, latency_ms
      ) VALUES (
        ${params.userId}, ${params.inputType}, ${params.model}, ${params.promptVersion},
        ${JSON.stringify(params.requestMetadata)}::jsonb,
        ${JSON.stringify(params.structuredResult)}::jsonb,
        ${params.status}, ${params.latencyMs}
      )
    `;
  } catch {
    // Audit logging is best-effort and never blocks user responses
  }
}

aiRouter.post(
  '/food/text',
  validateBody(aiTextAnalysisSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const input = req.body as {
      text: string;
      mealType?: string;
      languageHint?: string;
    };

    const { result, model, promptVersion, latencyMs } = await analyzeFoodText(input);

    await logAiInteraction({
      userId,
      inputType: 'text',
      model,
      promptVersion,
      requestMetadata: { textLength: input.text.length, mealType: input.mealType ?? null },
      structuredResult: result as unknown as Record<string, unknown>,
      status: result.needsClarification ? 'low_confidence' : 'success',
      latencyMs,
    });

    res.json({
      analysis: result,
      meta: { model, promptVersion, latencyMs, inputMethod: 'text_ai', photoPath: null },
    });
  }),
);

aiRouter.post(
  '/food/image',
  uploadImage.single('image'),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const file = req.file;
    if (!file) {
      throw new AppError(400, 'IMAGE_REQUIRED', 'Please attach a meal photo under the "image" field.');
    }

    const caption = typeof req.body?.caption === 'string' ? req.body.caption.slice(0, 500) : undefined;
    const mealType = typeof req.body?.mealType === 'string' ? req.body.mealType : undefined;

    const { result, model, promptVersion, latencyMs } = await analyzeFoodImage({
      buffer: file.buffer,
      mimeType: file.mimetype,
      caption,
      mealType,
    });

    let photoPath: string | null = null;
    let signedUrl: string | null = null;

    if (env.RETAIN_MEAL_PHOTOS && featureFlags.supabaseAdminConfigured) {
      const profile = featureFlags.dbConfigured ? await getOrCreateProfile(userId) : null;
      const shouldRetain = profile ? profile.retainMealPhotos : env.RETAIN_MEAL_PHOTOS;
      if (shouldRetain) {
        const ext = file.mimetype.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg';
        const objectPath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const admin = getSupabaseAdminClient();
        const { error: uploadErr } = await admin.storage
          .from(env.SUPABASE_MEAL_PHOTOS_BUCKET)
          .upload(objectPath, file.buffer, { contentType: file.mimetype, upsert: false });

        if (!uploadErr) {
          photoPath = objectPath;
          const { data: signedData } = await admin.storage
            .from(env.SUPABASE_MEAL_PHOTOS_BUCKET)
            .createSignedUrl(objectPath, 3600);
          signedUrl = signedData?.signedUrl ?? null;
        }
      }
    }

    await logAiInteraction({
      userId,
      inputType: 'image',
      model,
      promptVersion,
      requestMetadata: { mimeType: file.mimetype, bytes: file.size, retained: Boolean(photoPath) },
      structuredResult: result as unknown as Record<string, unknown>,
      status: result.needsClarification ? 'low_confidence' : 'success',
      latencyMs,
    });

    res.json({
      analysis: result,
      meta: { model, promptVersion, latencyMs, inputMethod: 'photo_ai', photoPath, signedUrl },
    });
  }),
);

aiRouter.post(
  '/food/voice',
  uploadAudio.single('audio'),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const file = req.file;
    if (!file) {
      throw new AppError(400, 'AUDIO_REQUIRED', 'Please attach an audio recording under the "audio" field.');
    }

    const mealType = typeof req.body?.mealType === 'string' ? req.body.mealType : undefined;
    const { result, model, promptVersion, latencyMs } = await analyzeFoodAudio({
      buffer: file.buffer,
      mimeType: file.mimetype,
      mealType,
    });

    await logAiInteraction({
      userId,
      inputType: 'voice',
      model,
      promptVersion,
      requestMetadata: { mimeType: file.mimetype, bytes: file.size },
      structuredResult: result as unknown as Record<string, unknown>,
      status: result.needsClarification ? 'low_confidence' : 'success',
      latencyMs,
    });

    res.json({
      analysis: result,
      meta: { model, promptVersion, latencyMs, inputMethod: 'voice_ai', photoPath: null },
    });
  }),
);

// Parse multi-day pasted logs (e.g. 13 days from Google AI Mode) for review before saving
aiRouter.post(
  '/import-history',
  validateBody(
    z.object({
      rawText: z.string().trim().min(10).max(50000),
      referenceDate: z.string().optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const profile = await getOrCreateProfile(userId);
    const input = req.body as { rawText: string; referenceDate?: string };
    const referenceDate =
      input.referenceDate && isValidDateString(input.referenceDate)
        ? input.referenceDate
        : toLocalDateString(new Date(), profile.timezone);

    const parsed = await parseHistoryImportText({
      rawText: input.rawText,
      referenceDate,
    });

    res.json({
      days: parsed.days,
      notes: parsed.notes,
      meta: { model: parsed.model, latencyMs: parsed.latencyMs },
    });
  }),
);

const commitImportSchema = z.object({
  days: z
    .array(
      z.object({
        localDate: z.string().refine(isValidDateString, 'Invalid date YYYY-MM-DD'),
        meals: z
          .array(
            z.object({
              mealType: z.enum(['breakfast', 'lunch', 'snacks', 'dinner', 'custom']),
              items: z
                .array(
                  z.object({
                    name: z.string().min(1),
                    quantity: z.number().positive().default(1),
                    unit: z.string().min(1).default('serving'),
                    kcal: z.number().min(0),
                    proteinG: z.number().min(0).default(0),
                    carbsG: z.number().min(0).default(0),
                    fatG: z.number().min(0).default(0),
                    fibreG: z.number().min(0).default(0),
                  }),
                )
                .min(1),
            }),
          )
          .default([]),
        activities: z
          .array(
            z.object({
              activityType: z.enum([
                'walking',
                'running',
                'cycling',
                'gym',
                'resistance_training',
                'yoga',
                'swimming',
                'custom',
              ]),
              durationMinutes: z.number().positive(),
              intensity: z.enum(['low', 'moderate', 'high']).default('moderate'),
              manualKcal: z.number().min(0).nullable().optional(),
              note: z.string().nullable().optional(),
            }),
          )
          .default([]),
        weightKg: z.number().min(25).max(350).nullable().optional(),
      }),
    )
    .min(1)
    .max(60),
});

aiRouter.post(
  '/commit-import',
  validateBody(commitImportSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    await getOrCreateProfile(userId);
    const input = req.body as z.infer<typeof commitImportSchema>;

    const [latestWeight] = await sql<Array<{ weightKg: string }>>`
      SELECT weight_kg FROM weight_logs WHERE user_id = ${userId} ORDER BY measured_at DESC LIMIT 1
    `;
    const [activeGoal] = await sql<Array<{ startWeightKg: string }>>`
      SELECT start_weight_kg FROM goals WHERE user_id = ${userId} AND is_active = true ORDER BY effective_from DESC LIMIT 1
    `;
    const fallbackWeightKg = latestWeight
      ? Number(latestWeight.weightKg)
      : activeGoal
        ? Number(activeGoal.startWeightKg)
        : 70;

    let mealsImported = 0;
    let activitiesImported = 0;
    let weightsImported = 0;
    const touchedDates = new Set<string>();
    const weightLogIdsToEval: Array<{ id: string; weightKg: number }> = [];

    await sql.begin(async (tx) => {
      for (const day of input.days) {
        touchedDates.add(day.localDate);
        const dayTimestamp = new Date(`${day.localDate}T12:00:00Z`);

        for (const meal of day.meals) {
          const totals = sumMacros(
            meal.items.map((i) => ({
              kcal: i.kcal,
              protein_g: i.proteinG,
              carbs_g: i.carbsG,
              fat_g: i.fatG,
              fibre_g: i.fibreG,
            })),
          );

          const [insertedMeal] = await tx<Array<{ id: string }>>`
            INSERT INTO meals (
              user_id, local_date, logged_at, meal_type, input_method, note, status,
              total_kcal, total_protein_g, total_carbs_g, total_fat_g, total_fibre_g
            ) VALUES (
              ${userId}, ${day.localDate}, ${dayTimestamp}, ${meal.mealType}, 'text_ai',
              'Imported from history', 'confirmed',
              ${totals.kcal}, ${totals.protein_g}, ${totals.carbs_g}, ${totals.fat_g}, ${totals.fibre_g}
            )
            RETURNING id
          `;
          if (insertedMeal) {
            for (const i of meal.items) {
              await tx`
                INSERT INTO meal_items (
                  meal_id, food_name_snapshot, quantity, unit,
                  kcal, protein_g, carbs_g, fat_g, fibre_g
                ) VALUES (
                  ${insertedMeal.id}, ${i.name}, ${i.quantity}, ${i.unit},
                  ${i.kcal}, ${i.proteinG}, ${i.carbsG}, ${i.fatG}, ${i.fibreG}
                )
              `;
            }
            mealsImported += 1;
          }
        }

        const weightForMet = day.weightKg ?? fallbackWeightKg;
        for (const act of day.activities) {
          const est = estimateActivityCalories({
            activityType: act.activityType,
            durationMinutes: act.durationMinutes,
            weightKg: weightForMet,
            intensity: act.intensity,
            manualKcal: act.manualKcal ?? null,
          });
          await tx`
            INSERT INTO activities (
              user_id, local_date, started_at, activity_type, duration_minutes,
              intensity, estimated_kcal, method, note
            ) VALUES (
              ${userId}, ${day.localDate}, ${dayTimestamp}, ${act.activityType}, ${act.durationMinutes},
              ${act.intensity}, ${est.estimatedKcal}, ${est.method}, ${act.note ?? 'Imported from history'}
            )
          `;
          activitiesImported += 1;
        }

        if (day.weightKg != null) {
          const [wl] = await tx<Array<{ id: string }>>`
            INSERT INTO weight_logs (user_id, local_date, measured_at, weight_kg, note, source)
            VALUES (${userId}, ${day.localDate}, ${dayTimestamp}, ${day.weightKg}, 'Imported from history', 'import')
            RETURNING id
          `;
          if (wl) {
            weightLogIdsToEval.push({ id: wl.id, weightKg: day.weightKg });
            weightsImported += 1;
          }
        }

        await rebuildDailySummary(userId, day.localDate, tx as unknown as DbClient);
      }
    });

    for (const wl of weightLogIdsToEval) {
      await evaluateMilestonesForWeightLog({
        userId,
        weightLogId: wl.id,
        newWeightKg: wl.weightKg,
      });
    }

    res.status(201).json({
      imported: {
        days: touchedDates.size,
        meals: mealsImported,
        activities: activitiesImported,
        weightLogs: weightsImported,
      },
    });
  }),
);

async function resolveUserWeightKg(userId: string): Promise<{
  weightKg: number;
  weightSource: 'weight_log' | 'goal_start_weight' | 'default_assumed';
}> {
  if (!featureFlags.dbConfigured) {
    return { weightKg: 70, weightSource: 'default_assumed' };
  }
  const sql = getSql();
  const [latestWeight] = await sql<Array<{ weightKg: string }>>`
    SELECT weight_kg FROM weight_logs
    WHERE user_id = ${userId}
    ORDER BY measured_at DESC
    LIMIT 1
  `;
  if (latestWeight) {
    return { weightKg: Number(latestWeight.weightKg), weightSource: 'weight_log' };
  }
  const [activeGoal] = await sql<Array<{ startWeightKg: string }>>`
    SELECT start_weight_kg FROM goals
    WHERE user_id = ${userId} AND is_active = true
    ORDER BY effective_from DESC
    LIMIT 1
  `;
  if (activeGoal) {
    return { weightKg: Number(activeGoal.startWeightKg), weightSource: 'goal_start_weight' };
  }
  return { weightKg: 70, weightSource: 'default_assumed' };
}

// AI-powered activity & commute calorie burn estimation (text -> review segments -> save)
aiRouter.post(
  '/activity/text',
  validateBody(
    z.object({
      text: z.string().trim().min(3).max(3000),
      localDate: z.string().optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const input = req.body as { text: string; localDate?: string };
    const { weightKg, weightSource } = await resolveUserWeightKg(userId);

    const { result, model, promptVersion, latencyMs } = await analyzeActivityText({
      text: input.text,
      weightKg,
    });

    await logAiInteraction({
      userId,
      inputType: 'activity_text',
      model,
      promptVersion,
      requestMetadata: { textLength: input.text.length, weightKg, weightSource },
      structuredResult: result as unknown as Record<string, unknown>,
      status: result.needsClarification ? 'low_confidence' : 'success',
      latencyMs,
    });

    res.json({
      analysis: result,
      meta: { model, promptVersion, latencyMs, weightUsedKg: weightKg, weightSource },
    });
  }),
);

// AI-powered activity estimation from voice recording
aiRouter.post(
  '/activity/voice',
  uploadAudio.single('audio'),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const file = req.file;
    if (!file) {
      throw new AppError(400, 'AUDIO_REQUIRED', 'Please attach an audio recording under the "audio" field.');
    }
    const { weightKg, weightSource } = await resolveUserWeightKg(userId);

    const { result, model, promptVersion, latencyMs } = await analyzeActivityAudio({
      buffer: file.buffer,
      mimeType: file.mimetype,
      weightKg,
    });

    await logAiInteraction({
      userId,
      inputType: 'activity_voice',
      model,
      promptVersion,
      requestMetadata: { mimeType: file.mimetype, bytes: file.size, weightKg, weightSource },
      structuredResult: result as unknown as Record<string, unknown>,
      status: result.needsClarification ? 'low_confidence' : 'success',
      latencyMs,
    });

    res.json({
      analysis: result,
      meta: { model, promptVersion, latencyMs, weightUsedKg: weightKg, weightSource },
    });
  }),
);

// AI-powered activity estimation from screenshot/photo (steps, smartwatch, treadmill, etc.)
aiRouter.post(
  '/activity/image',
  uploadImage.single('image'),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const file = req.file;
    if (!file) {
      throw new AppError(400, 'IMAGE_REQUIRED', 'Please attach an image under the "image" field.');
    }
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.slice(0, 500) : undefined;
    const { weightKg, weightSource } = await resolveUserWeightKg(userId);

    const { result, model, promptVersion, latencyMs } = await analyzeActivityImage({
      buffer: file.buffer,
      mimeType: file.mimetype,
      weightKg,
      caption,
    });

    await logAiInteraction({
      userId,
      inputType: 'activity_image',
      model,
      promptVersion,
      requestMetadata: { mimeType: file.mimetype, bytes: file.size, weightKg, weightSource },
      structuredResult: result as unknown as Record<string, unknown>,
      status: result.needsClarification ? 'low_confidence' : 'success',
      latencyMs,
    });

    res.json({
      analysis: result,
      meta: { model, promptVersion, latencyMs, weightUsedKg: weightKg, weightSource },
    });
  }),
);
