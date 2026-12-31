import { Router } from 'express';
import { getSql } from '../db/index.js';
import { asyncHandler, AppError } from '../lib/errors.js';
import { getAuthenticatedUserId, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { goalUpsertSchema, profileUpdateSchema } from '../schemas/api.js';
import { getBaselineBurnMode, getOrCreateProfile, type GoalRow } from '../services/nutritionService.js';
import {
  calculateBmi,
  calculateBmr,
  calculateTdee,
  suggestTargets,
  validateCustomTargets,
  type ActivityLevel,
  type BiologicalSex,
  type GoalPace,
  type GuardrailWarning,
} from '../domain/calculations.js';
import { calculateAgeYears } from '../lib/date.js';

export const profileRouter = Router();

profileRouter.use(['/profile', '/settings', '/goals'], requireAuth);

async function applyProfileUpdates(userId: string, body: Record<string, unknown>) {
  const sql = getSql();
  const current = await getOrCreateProfile(userId);

  const currentPrefs =
    current.preferences && typeof current.preferences === 'object' ? current.preferences : {};
  const nextPrefs =
    body.baselineBurnMode !== undefined
      ? { ...currentPrefs, baselineBurnMode: body.baselineBurnMode }
      : currentPrefs;

  const [updated] = await sql`
    UPDATE profiles SET
      display_name = ${(body.displayName as string) ?? current.displayName},
      date_of_birth = ${body.dateOfBirth !== undefined ? (body.dateOfBirth as string | null) : current.dateOfBirth},
      height_cm = ${body.heightCm !== undefined ? (body.heightCm as number | null) : current.heightCm},
      sex_for_bmr = ${(body.sexForBmr as string) ?? current.sexForBmr},
      timezone = ${(body.timezone as string) ?? current.timezone},
      preferred_units = ${(body.preferredUnits as string) ?? current.preferredUnits},
      dietary_preference = ${(body.dietaryPreference as string) ?? current.dietaryPreference},
      step_target = ${body.stepTarget !== undefined ? (body.stepTarget as number | null) : current.stepTarget},
      water_goal_ml = ${(body.waterGoalMl as number) ?? current.waterGoalMl},
      language = ${(body.language as string) ?? current.language},
      separate_exercise_mode = ${body.separateExerciseMode !== undefined ? Boolean(body.separateExerciseMode) : current.separateExerciseMode},
      retain_meal_photos = ${body.retainMealPhotos !== undefined ? Boolean(body.retainMealPhotos) : current.retainMealPhotos},
      quiet_hours_start = ${body.quietHoursStart !== undefined ? (body.quietHoursStart as string | null) : current.quietHoursStart},
      quiet_hours_end = ${body.quietHoursEnd !== undefined ? (body.quietHoursEnd as string | null) : current.quietHoursEnd},
      notifications_enabled = ${body.notificationsEnabled !== undefined ? Boolean(body.notificationsEnabled) : current.notificationsEnabled},
      theme = ${(body.theme as string) ?? current.theme},
      preferences = ${JSON.stringify(nextPrefs)}::jsonb,
      updated_at = now()
    WHERE user_id = ${userId}
    RETURNING *
  `;
  return updated;
}

profileRouter.get(
  '/profile',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const profile = await getOrCreateProfile(userId);
    const [activeGoalRows, latestWeightRows] = await Promise.all([
      sql<GoalRow[]>`
        SELECT * FROM goals
        WHERE user_id = ${userId} AND is_active = true
        ORDER BY effective_from DESC
        LIMIT 1
      `,
      sql<Array<{ weightKg: string }>>`
        SELECT weight_kg FROM weight_logs
        WHERE user_id = ${userId}
        ORDER BY measured_at DESC
        LIMIT 1
      `,
    ]);

    const activeGoal = activeGoalRows[0] ?? null;
    const latestWeightKg = latestWeightRows[0]
      ? Number(latestWeightRows[0].weightKg)
      : activeGoal
        ? Number(activeGoal.startWeightKg)
        : null;
    const heightCm = profile.heightCm ? Number(profile.heightCm) : null;
    const dobString =
      (profile.dateOfBirth as unknown) instanceof Date
        ? ((profile.dateOfBirth as unknown) as Date).toISOString().slice(0, 10)
        : profile.dateOfBirth;
    const ageYears = calculateAgeYears(dobString);
    const sex = (profile.sexForBmr as BiologicalSex) ?? 'unspecified';
    const activityLevel = (activeGoalRows[0]?.activityLevel as ActivityLevel) ?? 'sedentary';

    const baselineBurnMode = getBaselineBurnMode(profile);
    const bmi = latestWeightKg && heightCm ? calculateBmi(latestWeightKg, heightCm) : null;
    const bmr =
      latestWeightKg && heightCm && ageYears
        ? calculateBmr(latestWeightKg, heightCm, ageYears, sex)
        : null;
    const tdee = bmr
      ? calculateTdee(bmr.bmr, activityLevel, profile.separateExerciseMode, baselineBurnMode)
      : null;

    res.json({
      profile,
      baselineBurnMode,
      activeGoal: activeGoalRows[0] ?? null,
      latestWeightKg,
      metrics: { bmi, bmr, tdee },
    });
  }),
);

profileRouter.patch(
  '/profile',
  validateBody(profileUpdateSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const updated = await applyProfileUpdates(userId, req.body as Record<string, unknown>);
    res.json({ profile: updated });
  }),
);

profileRouter.get(
  '/settings',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const profile = await getOrCreateProfile(userId);
    res.json({ settings: profile });
  }),
);

profileRouter.patch(
  '/settings',
  validateBody(profileUpdateSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const updated = await applyProfileUpdates(userId, req.body as Record<string, unknown>);
    res.json({ settings: updated });
  }),
);

profileRouter.get(
  '/goals',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const rows = await sql<GoalRow[]>`
      SELECT * FROM goals
      WHERE user_id = ${userId}
      ORDER BY effective_from DESC
      LIMIT 20
    `;
    res.json({
      activeGoal: rows.find((g) => g.isActive) ?? null,
      history: rows,
    });
  }),
);

profileRouter.patch(
  '/goals',
  validateBody(goalUpsertSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const profile = await getOrCreateProfile(userId);

    const input = req.body as {
      startWeightKg: number;
      targetWeightKg: number;
      pace: GoalPace;
      activityLevel: ActivityLevel;
      calorieTarget?: number;
      proteinTargetG?: number;
      carbsTargetG?: number;
      fatTargetG?: number;
      fibreTargetG?: number;
      autoCalculate?: boolean;
    };

    const heightCm = profile.heightCm ? Number(profile.heightCm) : null;
    const dobString =
      (profile.dateOfBirth as unknown) instanceof Date
        ? ((profile.dateOfBirth as unknown) as Date).toISOString().slice(0, 10)
        : profile.dateOfBirth;
    const ageYears = calculateAgeYears(dobString);
    const sex = (profile.sexForBmr as BiologicalSex) ?? 'unspecified';

    let calorieTarget = input.calorieTarget ?? 2000;
    let proteinTargetG = input.proteinTargetG ?? 110;
    let carbsTargetG = input.carbsTargetG ?? 220;
    let fatTargetG = input.fatTargetG ?? 60;
    let fibreTargetG = input.fibreTargetG ?? 30;
    let warnings: GuardrailWarning[] = [];
    let bmrValue: number | null = null;

    if (heightCm && ageYears) {
      const bmr = calculateBmr(input.startWeightKg, heightCm, ageYears, sex);
      bmrValue = bmr.bmr;
      const tdee = calculateTdee(
        bmr.bmr,
        input.activityLevel,
        profile.separateExerciseMode,
        getBaselineBurnMode(profile),
      );
      const suggested = suggestTargets({
        bmr: bmr.bmr,
        tdee: tdee.baselineTdee,
        weightKg: input.startWeightKg,
        sex,
        pace: input.pace,
      });

      if (input.autoCalculate || !input.calorieTarget) {
        calorieTarget = input.calorieTarget ?? suggested.calorieTarget;
        proteinTargetG = input.proteinTargetG ?? suggested.proteinTargetG;
        carbsTargetG = input.carbsTargetG ?? suggested.carbsTargetG;
        fatTargetG = input.fatTargetG ?? suggested.fatTargetG;
        fibreTargetG = input.fibreTargetG ?? suggested.fibreTargetG;
        warnings = suggested.warnings;
      }
    }

    const customWarnings = validateCustomTargets({
      calorieTarget,
      proteinTargetG,
      sex,
      bmr: bmrValue,
    });
    const allWarnings = [...warnings, ...customWarnings];

    const created = await sql.begin(async (tx) => {
      await tx`
        UPDATE goals
        SET is_active = false, effective_to = now(), updated_at = now()
        WHERE user_id = ${userId} AND is_active = true
      `;

      const [goal] = await tx<GoalRow[]>`
        INSERT INTO goals (
          user_id, start_weight_kg, target_weight_kg, pace, activity_level,
          calorie_target, protein_target_g, carbs_target_g, fat_target_g, fibre_target_g, is_active
        ) VALUES (
          ${userId}, ${input.startWeightKg}, ${input.targetWeightKg}, ${input.pace}, ${input.activityLevel},
          ${calorieTarget}, ${proteinTargetG}, ${carbsTargetG}, ${fatTargetG}, ${fibreTargetG}, true
        )
        RETURNING *
      `;

      // Auto-seed initial weight log if user has never logged a weight yet
      const existingWeights = await tx<Array<{ id: string }>>`
        SELECT id FROM weight_logs WHERE user_id = ${userId} LIMIT 1
      `;
      if (existingWeights.length === 0) {
        const localDate = new Date().toISOString().slice(0, 10);
        await tx`
          INSERT INTO weight_logs (user_id, local_date, weight_kg, note, source)
          VALUES (${userId}, ${localDate}, ${input.startWeightKg}, 'Initial weight from profile setup', 'manual')
        `;
      }
      return goal;
    });

    if (!created) {
      throw new AppError(500, 'GOAL_SAVE_FAILED', 'Could not save goal.');
    }

    res.status(200).json({ goal: created, warnings: allWarnings });
  }),
);
