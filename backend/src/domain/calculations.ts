export type BiologicalSex = 'male' | 'female' | 'unspecified';
export type BaselineBurnMode = 'conservative' | 'standard';

export type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active';

export type GoalPace = 'lose_slow' | 'lose_moderate' | 'maintain' | 'gain_slow' | 'gain_moderate';

export interface MacroTotals {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
}

export interface BmiResult {
  bmi: number;
  category: 'underweight' | 'healthy_range' | 'overweight' | 'obese';
  formula: string;
  disclaimer: string;
}

export interface BmrResult {
  bmr: number;
  equation: 'mifflin_st_jeor' | 'mifflin_st_jeor_neutral_midpoint';
  inputs: { weightKg: number; heightCm: number; ageYears: number; sex: BiologicalSex };
  disclaimer: string;
}

export interface TdeeResult {
  baselineTdee: number;
  activityFactor: number;
  activityLevel: ActivityLevel;
  includesPlannedExercise: boolean;
  assumption: string;
}

export interface EnergyBalanceResult {
  intakeKcal: number;
  baselineExpenditureKcal: number;
  separateActivityKcal: number;
  totalEstimatedExpenditureKcal: number;
  estimatedBalanceKcal: number;
  note: string;
}

export interface GuardrailWarning {
  code: string;
  severity: 'info' | 'warning';
  message: string;
}

/**
 * Standard activity multipliers.
 * To prevent double-counting logged workouts, the default accounting model uses
 * `sedentary` baseline (1.2x) when the user explicitly logs daily exercise separately,
 * OR applies the chosen lifestyle multiplier and clearly documents whether exercise is included.
 */
export const ACTIVITY_FACTORS: Record<ActivityLevel, { factor: number; label: string; includesExercise: boolean }> = {
  sedentary: {
    factor: 1.2,
    label: 'Sedentary (desk job, minimal planned exercise)',
    includesExercise: false,
  },
  light: {
    factor: 1.375,
    label: 'Lightly active (light daily movement / 1-3 days exercise)',
    includesExercise: true,
  },
  moderate: {
    factor: 1.55,
    label: 'Moderately active (3-5 days moderate exercise)',
    includesExercise: true,
  },
  active: {
    factor: 1.725,
    label: 'Very active (6-7 days hard exercise)',
    includesExercise: true,
  },
  very_active: {
    factor: 1.9,
    label: 'Extra active (physical job + daily intense training)',
    includesExercise: true,
  },
};

const PACE_DELTA_KCAL: Record<GoalPace, number> = {
  lose_slow: -250,
  lose_moderate: -500,
  maintain: 0,
  gain_slow: 250,
  gain_moderate: 400,
};

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function roundInt(value: number): number {
  return Math.round(value);
}

/**
 * BMI = weight(kg) / height(m)^2. Screening indicator only, never a diagnosis.
 */
export function calculateBmi(weightKg: number, heightCm: number): BmiResult {
  if (weightKg <= 0 || heightCm <= 0) {
    throw new Error('Weight and height must be positive numbers.');
  }
  const heightM = heightCm / 100;
  const bmi = round1(weightKg / (heightM * heightM));
  let category: BmiResult['category'] = 'healthy_range';
  if (bmi < 18.5) category = 'underweight';
  else if (bmi < 25) category = 'healthy_range';
  else if (bmi < 30) category = 'overweight';
  else category = 'obese';

  return {
    bmi,
    category,
    formula: 'weight (kg) / [height (m)]²',
    disclaimer:
      'BMI is a population-level screening metric only, not a medical diagnosis or body-composition measurement.',
  };
}

/**
 * Mifflin-St Jeor resting energy expenditure estimate.
 * If biological sex is unspecified, uses the midpoint constant (-78 = (-161 + 5) / 2).
 */
export function calculateBmr(
  weightKg: number,
  heightCm: number,
  ageYears: number,
  sex: BiologicalSex = 'unspecified',
): BmrResult {
  if (weightKg <= 0 || heightCm <= 0 || ageYears <= 0) {
    throw new Error('Weight, height, and age must be positive numbers.');
  }
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  const offset = sex === 'male' ? 5 : sex === 'female' ? -161 : -78;
  const bmr = roundInt(base + offset);

  return {
    bmr,
    equation: sex === 'unspecified' ? 'mifflin_st_jeor_neutral_midpoint' : 'mifflin_st_jeor',
    inputs: { weightKg, heightCm, ageYears, sex },
    disclaimer:
      'BMR is an estimated resting energy expenditure based on the Mifflin-St Jeor equation, not a lab measurement.',
  };
}

/**
 * Computes baseline TDEE using a transparent activity-factor model.
 * When `separateExerciseMode` is true:
 * - 'conservative' (default): baseline = 1.0× BMR (zero double-counting when all walks/chores/workouts are logged separately!)
 * - 'standard': baseline = 1.2× BMR (sedentary factor including ~3-4k incidental steps + TEF)
 */
export function calculateTdee(
  bmr: number,
  activityLevel: ActivityLevel = 'sedentary',
  separateExerciseMode = true,
  baselineBurnMode: BaselineBurnMode = 'conservative',
): TdeeResult {
  if (bmr <= 0) throw new Error('BMR must be positive.');

  if (separateExerciseMode && baselineBurnMode === 'conservative') {
    return {
      baselineTdee: roundInt(bmr),
      activityFactor: 1.0,
      activityLevel: 'sedentary',
      includesPlannedExercise: false,
      assumption:
        'Conservative mode: Baseline uses 1.0× BMR (resting burn only). All logged walks, commutes, chores & workouts (net MET − 1) are added separately with zero double-counting.',
    };
  }

  const effectiveLevel: ActivityLevel = separateExerciseMode ? 'sedentary' : activityLevel;
  const meta = ACTIVITY_FACTORS[effectiveLevel];
  const baselineTdee = roundInt(bmr * meta.factor);

  return {
    baselineTdee,
    activityFactor: meta.factor,
    activityLevel: effectiveLevel,
    includesPlannedExercise: meta.includesExercise,
    assumption: separateExerciseMode
      ? 'Standard mode: Baseline uses sedentary factor (1.2× BMR, includes typical incidental movement & TEF); separately logged activities are added on top.'
      : `Baseline uses ${meta.label} (${meta.factor}×) which already estimates typical exercise; logged workouts are shown separately and NOT added again.`,
  };
}

/**
 * Computes energy balance transparently without double counting.
 */
export function calculateEnergyBalance(params: {
  intakeKcal: number;
  bmr: number;
  activityLevel: ActivityLevel;
  loggedActivityKcal: number;
  separateExerciseMode?: boolean;
  baselineBurnMode?: BaselineBurnMode;
}): EnergyBalanceResult {
  const separateMode = params.separateExerciseMode ?? true;
  const burnMode: BaselineBurnMode = params.baselineBurnMode ?? 'conservative';
  const tdee = calculateTdee(params.bmr, params.activityLevel, separateMode, burnMode);
  const separateActivityKcal = separateMode ? roundInt(params.loggedActivityKcal) : 0;
  const totalEstimatedExpenditureKcal = tdee.baselineTdee + separateActivityKcal;
  const intakeKcal = roundInt(params.intakeKcal);

  return {
    intakeKcal,
    baselineExpenditureKcal: tdee.baselineTdee,
    separateActivityKcal: roundInt(params.loggedActivityKcal),
    totalEstimatedExpenditureKcal,
    estimatedBalanceKcal: intakeKcal - totalEstimatedExpenditureKcal,
    note: separateMode
      ? burnMode === 'conservative'
        ? 'Conservative estimate = intake − (1.0× BMR + net logged activities). Zero double-counting of daily walks & chores.'
        : 'Standard estimate = intake − (1.2× BMR + net logged activities). Not a direct fat-loss measurement; water & glycogen affect scale weight.'
      : 'Estimated balance = intake − lifestyle TDEE (exercise already included in activity multiplier; logged workouts are displayed for reference only to avoid double counting).',
  };
}

/**
 * Suggests daily calorie & protein targets with conservative safety guardrails.
 */
export function suggestTargets(params: {
  bmr: number;
  tdee: number;
  weightKg: number;
  sex: BiologicalSex;
  pace: GoalPace;
}): {
  calorieTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  fibreTargetG: number;
  warnings: GuardrailWarning[];
} {
  const warnings: GuardrailWarning[] = [];
  const rawCalories = roundInt(params.tdee + PACE_DELTA_KCAL[params.pace]);
  const floor = params.sex === 'male' ? 1500 : params.sex === 'female' ? 1200 : 1350;
  const calorieTarget = Math.max(floor, rawCalories);

  if (rawCalories < floor) {
    warnings.push({
      code: 'CALORIE_FLOOR_APPLIED',
      severity: 'warning',
      message: `Calculated target (${rawCalories} kcal) was below the conservative floor (${floor} kcal). Adjusted upward to avoid overly restrictive dieting.`,
    });
  }

  if (calorieTarget < params.bmr) {
    warnings.push({
      code: 'BELOW_ESTIMATED_BMR',
      severity: 'warning',
      message:
        'Your calorie target is below your estimated resting metabolic rate (BMR). Consider a gentler pace or consulting a qualified professional.',
    });
  }

  // Conservative protein guideline: ~1.2g/kg for maintenance, ~1.4-1.6g/kg for deficit/gain
  const proteinMultiplier = params.pace === 'maintain' ? 1.2 : 1.5;
  const proteinTargetG = roundInt(Math.max(45, Math.min(220, params.weightKg * proteinMultiplier)));
  const fatTargetG = roundInt(Math.max(35, (calorieTarget * 0.27) / 9));
  const remainingKcal = Math.max(0, calorieTarget - proteinTargetG * 4 - fatTargetG * 9);
  const carbsTargetG = roundInt(remainingKcal / 4);
  const fibreTargetG = roundInt(Math.max(25, Math.min(40, (calorieTarget / 1000) * 14)));

  return {
    calorieTarget,
    proteinTargetG,
    carbsTargetG,
    fatTargetG,
    fibreTargetG,
    warnings,
  };
}

export function validateCustomTargets(params: {
  calorieTarget: number;
  proteinTargetG: number;
  sex?: BiologicalSex;
  bmr?: number | null;
}): GuardrailWarning[] {
  const warnings: GuardrailWarning[] = [];
  const floor = params.sex === 'male' ? 1500 : params.sex === 'female' ? 1200 : 1200;

  if (params.calorieTarget < floor) {
    warnings.push({
      code: 'LOW_CALORIE_TARGET',
      severity: 'warning',
      message: `A target of ${params.calorieTarget} kcal/day is unusually low. Very low calorie diets carry nutritional risks and should only be followed under medical supervision.`,
    });
  }
  if (params.bmr && params.calorieTarget < params.bmr * 0.95) {
    warnings.push({
      code: 'TARGET_BELOW_BMR',
      severity: 'info',
      message: 'This target is noticeably below your estimated BMR. Ensure adequate protein, hydration and micronutrients.',
    });
  }
  if (params.proteinTargetG < 40) {
    warnings.push({
      code: 'LOW_PROTEIN_TARGET',
      severity: 'info',
      message: 'Protein target below 40 g/day may be insufficient for most adults.',
    });
  }
  return warnings;
}

/**
 * Scales per-serving food nutrition deterministically by quantity.
 */
export function scaleMacros(perServing: MacroTotals, quantity: number): MacroTotals {
  const q = Math.max(0, quantity);
  return {
    kcal: roundInt(perServing.kcal * q),
    protein_g: round1(perServing.protein_g * q),
    carbs_g: round1(perServing.carbs_g * q),
    fat_g: round1(perServing.fat_g * q),
    fibre_g: round1(perServing.fibre_g * q),
  };
}

export function sumMacros(items: MacroTotals[]): MacroTotals {
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let fibre = 0;

  for (const item of items) {
    kcal += Number(item.kcal) || 0;
    protein += Number(item.protein_g) || 0;
    carbs += Number(item.carbs_g) || 0;
    fat += Number(item.fat_g) || 0;
    fibre += Number(item.fibre_g) || 0;
  }

  return {
    kcal: roundInt(kcal),
    protein_g: round1(protein),
    carbs_g: round1(carbs),
    fat_g: round1(fat),
    fibre_g: round1(fibre),
  };
}
