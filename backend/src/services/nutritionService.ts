import { getSql } from '../db/index.js';
import {
  calculateBmi,
  calculateBmr,
  calculateEnergyBalance,
  calculateTdee,
  sumMacros,
  type ActivityLevel,
  type BaselineBurnMode,
  type BiologicalSex,
} from '../domain/calculations.js';
import { calculateAgeYears, enumerateDates, toLocalDateString } from '../lib/date.js';

export interface ProfileRow {
  userId: string;
  displayName: string;
  dateOfBirth: string | null;
  heightCm: string | null;
  sexForBmr: string;
  timezone: string;
  preferredUnits: string;
  dietaryPreference: string;
  stepTarget: number | null;
  waterGoalMl: number;
  language: string;
  separateExerciseMode: boolean;
  retainMealPhotos: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  notificationsEnabled: boolean;
  theme: string;
  preferences?: Record<string, unknown> | null;
}

export function getBaselineBurnMode(profile: ProfileRow): BaselineBurnMode {
  const mode = profile.preferences?.baselineBurnMode;
  return mode === 'standard' ? 'standard' : 'conservative';
}

export interface GoalRow {
  id: string;
  userId: string;
  startWeightKg: string;
  targetWeightKg: string;
  pace: string;
  activityLevel: string;
  calorieTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  fibreTargetG: number;
  isActive: boolean;
  effectiveFrom: string;
}

export async function getOrCreateProfile(userId: string): Promise<ProfileRow> {
  const sql = getSql();
  const rows = await sql<ProfileRow[]>`
    SELECT * FROM profiles WHERE user_id = ${userId} LIMIT 1
  `;
  if (rows[0]) return rows[0];

  const inserted = await sql<ProfileRow[]>`
    INSERT INTO profiles (user_id)
    VALUES (${userId})
    ON CONFLICT (user_id) DO NOTHING
    RETURNING *
  `;
  if (inserted[0]) return inserted[0];

  const [fallback] = await sql<ProfileRow[]>`
    SELECT * FROM profiles WHERE user_id = ${userId} LIMIT 1
  `;
  return fallback!;
}

export async function getDailyNutrition(userId: string, requestedDate?: string) {
  const sql = getSql();
  const profile = await getOrCreateProfile(userId);
  const localDate = requestedDate ?? toLocalDateString(new Date(), profile.timezone);

  const [activeGoalRows, latestWeightRows, dayMeals, dayActivities, dayWater] = await Promise.all([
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
    sql<
      Array<{
        id: string;
        localDate: string;
        loggedAt: string;
        mealType: string;
        inputMethod: string;
        note: string | null;
        status: string;
        totalKcal: string;
        totalProteinG: string;
        totalCarbsG: string;
        totalFatG: string;
        totalFibreG: string;
      }>
    >`
      SELECT * FROM meals
      WHERE user_id = ${userId} AND local_date = ${localDate} AND status = 'confirmed'
      ORDER BY logged_at ASC
    `,
    sql<
      Array<{
        id: string;
        localDate: string;
        startedAt: string;
        activityType: string;
        customLabel: string | null;
        durationMinutes: string;
        distanceKm: string | null;
        steps: number | null;
        intensity: string;
        avgHeartRate: number | null;
        estimatedKcal: number;
        method: string;
        note: string | null;
      }>
    >`
      SELECT * FROM activities
      WHERE user_id = ${userId} AND local_date = ${localDate}
      ORDER BY started_at ASC
    `,
    sql<
      Array<{ id: string; localDate: string; loggedAt: string; amountMl: number }>
    >`
      SELECT * FROM water_logs
      WHERE user_id = ${userId} AND local_date = ${localDate}
      ORDER BY logged_at ASC
    `,
  ]);

  const mealIds = dayMeals.map((m) => m.id);
  type MealItemRow = {
    id: string;
    mealId: string;
    foodItemId: string | null;
    foodNameSnapshot: string;
    quantity: string;
    unit: string;
    preparationMethod: string | null;
    kcal: string;
    proteinG: string;
    carbsG: string;
    fatG: string;
    fibreG: string;
    estimateMetadata: Record<string, unknown> | null;
  };
  const items: MealItemRow[] =
    mealIds.length > 0
      ? await sql<MealItemRow[]>`
          SELECT * FROM meal_items WHERE meal_id = ANY(${mealIds}::uuid[])
        `
      : [];

  const itemsByMeal = new Map<string, MealItemRow[]>();
  for (const item of items) {
    const list = itemsByMeal.get(item.mealId) ?? [];
    list.push(item);
    itemsByMeal.set(item.mealId, list);
  }

  const mealsWithItems = dayMeals.map((m) => ({
    ...m,
    items: itemsByMeal.get(m.id) ?? [],
  }));

  const totals = sumMacros(
    dayMeals.map((m) => ({
      kcal: Number(m.totalKcal),
      protein_g: Number(m.totalProteinG),
      carbs_g: Number(m.totalCarbsG),
      fat_g: Number(m.totalFatG),
      fibre_g: Number(m.totalFibreG),
    })),
  );

  const byMealType: Record<
    string,
    { kcal: number; protein_g: number; carbs_g: number; fat_g: number; fibre_g: number; count: number }
  > = {
    breakfast: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0, count: 0 },
    lunch: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0, count: 0 },
    snacks: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0, count: 0 },
    dinner: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0, count: 0 },
    custom: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0, count: 0 },
  };

  for (const meal of dayMeals) {
    const slot = byMealType[meal.mealType] ?? byMealType.custom!;
    slot.kcal += Math.round(Number(meal.totalKcal));
    slot.protein_g = Math.round((slot.protein_g + Number(meal.totalProteinG)) * 10) / 10;
    slot.carbs_g = Math.round((slot.carbs_g + Number(meal.totalCarbsG)) * 10) / 10;
    slot.fat_g = Math.round((slot.fat_g + Number(meal.totalFatG)) * 10) / 10;
    slot.fibre_g = Math.round((slot.fibre_g + Number(meal.totalFibreG)) * 10) / 10;
    slot.count += 1;
  }

  const activityKcal = dayActivities.reduce((s, a) => s + Number(a.estimatedKcal), 0);
  const waterMl = dayWater.reduce((s, w) => s + Number(w.amountMl), 0);

  const activeGoal = activeGoalRows[0] ?? null;
  const latestWeightKg = latestWeightRows[0]
    ? Number(latestWeightRows[0].weightKg)
    : activeGoal
      ? Number(activeGoal.startWeightKg)
      : null;
  const weightSource = latestWeightRows[0]
    ? 'weight_log'
    : activeGoal
      ? 'goal_start_weight'
      : null;
  const heightCm = profile.heightCm ? Number(profile.heightCm) : null;
  const dobString =
    (profile.dateOfBirth as unknown) instanceof Date
      ? ((profile.dateOfBirth as unknown) as Date).toISOString().slice(0, 10)
      : profile.dateOfBirth;
  const ageYears = calculateAgeYears(dobString);
  const sex = (profile.sexForBmr as BiologicalSex) ?? 'unspecified';
  const activityLevel = (activeGoal?.activityLevel as ActivityLevel) ?? 'sedentary';

  const baselineBurnMode = getBaselineBurnMode(profile);
  const bmi = latestWeightKg && heightCm ? calculateBmi(latestWeightKg, heightCm) : null;
  const bmr =
    latestWeightKg && heightCm && ageYears
      ? calculateBmr(latestWeightKg, heightCm, ageYears, sex)
      : null;
  const tdee = bmr
    ? calculateTdee(bmr.bmr, activityLevel, profile.separateExerciseMode, baselineBurnMode)
    : null;
  const energyBalance = bmr
    ? calculateEnergyBalance({
        intakeKcal: totals.kcal,
        bmr: bmr.bmr,
        activityLevel,
        loggedActivityKcal: activityKcal,
        separateExerciseMode: profile.separateExerciseMode,
        baselineBurnMode,
      })
    : null;

  const calorieTarget = activeGoal?.calorieTarget ?? null;
  const remainingKcal = calorieTarget !== null ? calorieTarget - totals.kcal : null;
  const progressPct =
    calorieTarget && calorieTarget > 0 ? Math.round((totals.kcal / calorieTarget) * 100) : null;

  const todayInTz = toLocalDateString(new Date(), profile.timezone);
  const dataStatus =
    dayMeals.length === 0
      ? 'no_meals_logged'
      : localDate === todayInTz
        ? 'in_progress'
        : 'logged';

  return {
    localDate,
    timezone: profile.timezone,
    dataStatus,
    totals,
    targets: activeGoal
      ? {
          calorieTarget: activeGoal.calorieTarget,
          proteinTargetG: activeGoal.proteinTargetG,
          carbsTargetG: activeGoal.carbsTargetG,
          fatTargetG: activeGoal.fatTargetG,
          fibreTargetG: activeGoal.fibreTargetG,
          waterGoalMl: profile.waterGoalMl,
        }
      : {
          calorieTarget: null,
          proteinTargetG: null,
          carbsTargetG: null,
          fatTargetG: null,
          fibreTargetG: null,
          waterGoalMl: profile.waterGoalMl,
        },
    remainingKcal,
    progressPct,
    mealBreakdown: byMealType,
    meals: mealsWithItems,
    activities: dayActivities,
    activityKcal,
    waterMl,
    waterLogs: dayWater,
    energy: {
      bmi,
      bmr,
      tdee,
      energyBalance,
      latestWeightKg,
      weightSource,
      baselineBurnMode,
    },
  };
}

export async function getNutritionRange(userId: string, from: string, to: string) {
  const sql = getSql();

  const [summaryRows, weightRows, goalRows] = await Promise.all([
    sql<
      Array<{
        localDate: string;
        consumedKcal: number;
        proteinG: string;
        carbsG: string;
        fatG: string;
        fibreG: string;
        activityKcal: number;
        waterMl: number;
        mealsCount: number;
      }>
    >`
      SELECT * FROM daily_summaries
      WHERE user_id = ${userId} AND local_date >= ${from} AND local_date <= ${to}
    `,
    sql<Array<{ localDate: string; weightKg: string }>>`
      SELECT local_date, weight_kg FROM weight_logs
      WHERE user_id = ${userId} AND local_date >= ${from} AND local_date <= ${to}
      ORDER BY measured_at ASC
    `,
    sql<GoalRow[]>`
      SELECT * FROM goals
      WHERE user_id = ${userId} AND is_active = true
      ORDER BY effective_from DESC
      LIMIT 1
    `,
  ]);

  const toDateStr = (d: unknown) =>
    d instanceof Date ? d.toISOString().slice(0, 10) : String(d);

  const byDate = new Map(summaryRows.map((r) => [toDateStr(r.localDate), r]));
  const weightByDate = new Map<string, number>();
  for (const w of weightRows) {
    weightByDate.set(toDateStr(w.localDate), Number(w.weightKg));
  }

  const dates = enumerateDates(from, to);
  const days = dates.map((date) => {
    const s = byDate.get(date);
    const hasMeals = Boolean(s && s.mealsCount > 0);
    return {
      localDate: date,
      hasData: hasMeals,
      mealsCount: s?.mealsCount ?? 0,
      consumedKcal: hasMeals ? (s?.consumedKcal ?? 0) : null,
      proteinG: hasMeals ? Number(s?.proteinG ?? 0) : null,
      carbsG: hasMeals ? Number(s?.carbsG ?? 0) : null,
      fatG: hasMeals ? Number(s?.fatG ?? 0) : null,
      fibreG: hasMeals ? Number(s?.fibreG ?? 0) : null,
      activityKcal: s?.activityKcal ?? 0,
      waterMl: s?.waterMl ?? 0,
      weightKg: weightByDate.get(date) ?? null,
    };
  });

  const loggedDays = days.filter((d) => d.hasData);
  const activeGoal = goalRows[0] ?? null;
  const avg = (vals: number[]) =>
    vals.length === 0 ? null : Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;

  const proteinHits = activeGoal
    ? loggedDays.filter((d) => (d.proteinG ?? 0) >= activeGoal.proteinTargetG * 0.9).length
    : 0;

  return {
    from,
    to,
    totalDays: dates.length,
    loggedDaysCount: loggedDays.length,
    missingDaysCount: dates.length - loggedDays.length,
    averages: {
      kcal: avg(loggedDays.map((d) => d.consumedKcal ?? 0)),
      proteinG: avg(loggedDays.map((d) => d.proteinG ?? 0)),
      carbsG: avg(loggedDays.map((d) => d.carbsG ?? 0)),
      fatG: avg(loggedDays.map((d) => d.fatG ?? 0)),
      fibreG: avg(loggedDays.map((d) => d.fibreG ?? 0)),
      activityKcal: avg(days.map((d) => d.activityKcal)),
      waterMl: avg(days.filter((d) => d.waterMl > 0).map((d) => d.waterMl)),
    },
    consistency: {
      loggingRatePct: dates.length > 0 ? Math.round((loggedDays.length / dates.length) * 100) : 0,
      proteinTargetHitDays: proteinHits,
      proteinTargetHitPct:
        loggedDays.length > 0 ? Math.round((proteinHits / loggedDays.length) * 100) : null,
    },
    targets: activeGoal
      ? {
          calorieTarget: activeGoal.calorieTarget,
          proteinTargetG: activeGoal.proteinTargetG,
        }
      : null,
    days,
  };
}

/**
 * Computes cumulative Burn - Intake ("calorie profit") across all logged days
 * and estimated 1 kg equivalents (~7,700 kcal ≈ 1 kg body-energy equivalent).
 * Clearly labeled as an estimate alongside actual recorded weigh-in milestones.
 */
export async function getCumulativeBurnSummary(userId: string) {
  const sql = getSql();
  const profile = await getOrCreateProfile(userId);

  const [activeGoalRows, latestWeightRows, summaries, realMilestones] = await Promise.all([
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
    sql<
      Array<{
        localDate: string;
        consumedKcal: number;
        proteinG: string;
        carbsG: string;
        fatG: string;
        fibreG: string;
        activityKcal: number;
        waterMl: number;
        mealsCount: number;
      }>
    >`
      SELECT * FROM daily_summaries
      WHERE user_id = ${userId} AND meals_count > 0
      ORDER BY local_date ASC
    `,
    sql<
      Array<{
        id: string;
        milestoneWeightKg: string;
        direction: string;
        kgFromStart: string;
        achievedAt: string;
        message: string;
      }>
    >`
      SELECT id, milestone_weight_kg, direction, kg_from_start, achieved_at, message
      FROM milestone_events
      WHERE user_id = ${userId}
      ORDER BY achieved_at DESC
      LIMIT 20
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
  const activityLevel = (activeGoal?.activityLevel as ActivityLevel) ?? 'sedentary';

  const baselineBurnMode = getBaselineBurnMode(profile);
  const bmr =
    latestWeightKg && heightCm && ageYears
      ? calculateBmr(latestWeightKg, heightCm, ageYears, sex)
      : null;
  const tdee = bmr
    ? calculateTdee(bmr.bmr, activityLevel, profile.separateExerciseMode, baselineBurnMode)
    : null;

  const baselineDailyBurnKcal = tdee?.baselineTdee ?? null;
  const toDateStr = (d: unknown) =>
    d instanceof Date ? d.toISOString().slice(0, 10) : String(d);

  const days = summaries.map((s) => {
    const intakeKcal = Number(s.consumedKcal);
    const activityBurnKcal = profile.separateExerciseMode ? Number(s.activityKcal) : 0;
    const totalBurnKcal = baselineDailyBurnKcal !== null ? baselineDailyBurnKcal + activityBurnKcal : null;
    const dailyProfitKcal = totalBurnKcal !== null ? totalBurnKcal - intakeKcal : null;
    return {
      localDate: toDateStr(s.localDate),
      intakeKcal,
      proteinG: Number(s.proteinG),
      baselineBurnKcal: baselineDailyBurnKcal,
      activityBurnKcal: Number(s.activityKcal),
      totalBurnKcal,
      dailyProfitKcal,
    };
  });

  const KCAL_PER_KG = 7700;
  const totalIntakeKcal = days.reduce((s, d) => s + d.intakeKcal, 0);
  const totalActivityBurnKcal = days.reduce((s, d) => s + d.activityBurnKcal, 0);
  const totalBurnKcal =
    baselineDailyBurnKcal !== null
      ? days.reduce((s, d) => s + (d.totalBurnKcal ?? 0), 0)
      : null;
  const cumulativeProfitKcal =
    totalBurnKcal !== null ? totalBurnKcal - totalIntakeKcal : null;

  const estimatedKgBurned =
    cumulativeProfitKcal !== null
      ? Math.round((cumulativeProfitKcal / KCAL_PER_KG) * 100) / 100
      : null;
  const completedEstimatedKg =
    cumulativeProfitKcal !== null && cumulativeProfitKcal > 0
      ? Math.floor(cumulativeProfitKcal / KCAL_PER_KG)
      : 0;
  const progressIntoNextKgKcal =
    cumulativeProfitKcal !== null && cumulativeProfitKcal > 0
      ? Math.round(cumulativeProfitKcal % KCAL_PER_KG)
      : 0;
  const progressIntoNextKgPct = Math.round((progressIntoNextKgKcal / KCAL_PER_KG) * 100);

  return {
    profileReady: baselineDailyBurnKcal !== null,
    bmrKcal: bmr?.bmr ?? null,
    baselineDailyBurnKcal,
    baselineBurnMode,
    separateExerciseMode: profile.separateExerciseMode,
    loggedDaysCount: days.length,
    totalIntakeKcal,
    totalActivityBurnKcal,
    totalBurnKcal,
    cumulativeProfitKcal,
    kcalPerKgModel: KCAL_PER_KG,
    estimatedKgBurned,
    completedEstimatedKg,
    progressIntoNextKgKcal,
    progressIntoNextKgPct,
    remainingKcalForNextKg: Math.max(0, KCAL_PER_KG - progressIntoNextKgKcal),
    realWeighInMilestones: realMilestones,
    disclaimer:
      '7,700 kcal ≈ 1 kg is a standard energy-equivalent estimate, not a guaranteed direct fat-loss measurement. Water, glycogen and digestion cause scale shifts — confirm real 1 kg milestones with actual weigh-ins.',
    days,
  };
}

