export type MealType = 'breakfast' | 'lunch' | 'snacks' | 'dinner' | 'custom';

export interface MacroTotals {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
}

export interface MealItemRecord {
  id?: string;
  foodItemId?: string | null;
  foodNameSnapshot: string;
  quantity: number | string;
  unit: string;
  preparationMethod?: string | null;
  kcal: number | string;
  proteinG: number | string;
  carbsG: number | string;
  fatG: number | string;
  fibreG: number | string;
  estimateMetadata?: Record<string, unknown> | null;
}

export interface MealRecord {
  id: string;
  localDate: string;
  loggedAt: string;
  mealType: MealType;
  inputMethod: string;
  note?: string | null;
  status: string;
  totalKcal: string;
  totalProteinG: string;
  totalCarbsG: string;
  totalFatG: string;
  totalFibreG: string;
  items: MealItemRecord[];
}

export interface ActivityRecord {
  id: string;
  localDate: string;
  startedAt: string;
  activityType: string;
  customLabel?: string | null;
  durationMinutes: string;
  distanceKm?: string | null;
  steps?: number | null;
  intensity: 'low' | 'moderate' | 'high';
  avgHeartRate?: number | null;
  estimatedKcal: number;
  method: string;
  note?: string | null;
}

export interface WaterLogRecord {
  id: string;
  localDate: string;
  loggedAt: string;
  amountMl: number;
}

export interface DailyNutritionResponse {
  localDate: string;
  timezone: string;
  dataStatus: 'no_meals_logged' | 'in_progress' | 'logged';
  totals: MacroTotals;
  targets: {
    calorieTarget: number | null;
    proteinTargetG: number | null;
    carbsTargetG: number | null;
    fatTargetG: number | null;
    fibreTargetG: number | null;
    waterGoalMl: number;
  };
  remainingKcal: number | null;
  progressPct: number | null;
  mealBreakdown: Record<
    string,
    { kcal: number; protein_g: number; carbs_g: number; fat_g: number; fibre_g: number; count: number }
  >;
  meals: MealRecord[];
  activities: ActivityRecord[];
  activityKcal: number;
  waterMl: number;
  waterLogs: WaterLogRecord[];
  energy: {
    bmi: { bmi: number; category: string; formula: string; disclaimer: string } | null;
    bmr: { bmr: number; equation: string; disclaimer: string } | null;
    tdee: { baselineTdee: number; activityFactor: number; assumption: string } | null;
    energyBalance: {
      intakeKcal: number;
      baselineExpenditureKcal: number;
      separateActivityKcal: number;
      totalEstimatedExpenditureKcal: number;
      estimatedBalanceKcal: number;
      note: string;
    } | null;
    latestWeightKg: number | null;
  };
}

export interface AiCandidateItem {
  name: string;
  quantity: number;
  unit: string;
  preparationMethod: string | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  confidence: 'high' | 'medium' | 'low';
  assumptions: string;
}

export interface AiAnalysisResponse {
  analysis: {
    detectedMealType: MealType | null;
    transcription: string | null;
    items: AiCandidateItem[];
    needsClarification: boolean;
    followUpQuestions: string[];
    overallConfidence: 'high' | 'medium' | 'low';
    disclaimer: string;
  };
  meta: {
    model: string;
    promptVersion: string;
    latencyMs: number;
    inputMethod: 'text_ai' | 'voice_ai' | 'photo_ai';
    photoPath: string | null;
    signedUrl?: string | null;
  };
}

export interface FoodItemRecord {
  id: string;
  userId: string | null;
  name: string;
  brand?: string | null;
  servingSize: string;
  servingUnit: string;
  kcal: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
  fibreG: string;
  source: string;
  isFavourite: boolean;
}

export interface WeightLogRecord {
  id: string;
  localDate: string;
  measuredAt: string;
  weightKg: string;
  note?: string | null;
  source: string;
}

export interface MilestoneRecord {
  id: string;
  milestoneWeightKg: string;
  direction: 'loss' | 'gain';
  kgFromStart: string;
  achievedAt: string;
  message: string;
}

export interface RangeReportResponse {
  period?: 'weekly' | 'monthly';
  from: string;
  to: string;
  totalDays: number;
  loggedDaysCount: number;
  missingDaysCount: number;
  averages: {
    kcal: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
    fibreG: number | null;
    activityKcal: number | null;
    waterMl: number | null;
  };
  consistency: {
    loggingRatePct: number;
    proteinTargetHitDays: number;
    proteinTargetHitPct: number | null;
  };
  targets: { calorieTarget: number; proteinTargetG: number } | null;
  days: Array<{
    localDate: string;
    hasData: boolean;
    mealsCount: number;
    consumedKcal: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
    fibreG: number | null;
    activityKcal: number;
    waterMl: number;
    weightKg: number | null;
  }>;
}
