export type ActivityType =
  | 'walking'
  | 'running'
  | 'cycling'
  | 'gym'
  | 'resistance_training'
  | 'yoga'
  | 'swimming'
  | 'custom';

export type ActivityIntensity = 'low' | 'moderate' | 'high';

/**
 * Compendium-inspired MET (Metabolic Equivalent of Task) estimates.
 * Energy expenditure formula: kcal = MET × 3.5 × weight(kg) / 200 × duration(minutes)
 */
const MET_TABLE: Record<ActivityType, Record<ActivityIntensity, number>> = {
  walking: { low: 2.8, moderate: 3.5, high: 4.5 },
  running: { low: 7.0, moderate: 9.0, high: 11.5 },
  cycling: { low: 4.0, moderate: 6.8, high: 10.0 },
  gym: { low: 3.5, moderate: 5.5, high: 7.5 },
  resistance_training: { low: 3.5, moderate: 5.0, high: 6.5 },
  yoga: { low: 2.3, moderate: 3.0, high: 4.0 },
  swimming: { low: 5.0, moderate: 7.0, high: 9.8 },
  custom: { low: 3.0, moderate: 4.5, high: 6.5 },
};

export interface ActivityEstimateResult {
  estimatedKcal: number;
  metUsed: number;
  method: string;
  formula: string;
}

export function getMetValue(type: ActivityType, intensity: ActivityIntensity = 'moderate'): number {
  const row = MET_TABLE[type] ?? MET_TABLE.custom;
  return row[intensity] ?? row.moderate;
}

export function estimateActivityCalories(params: {
  activityType: ActivityType;
  durationMinutes: number;
  weightKg: number;
  intensity?: ActivityIntensity;
  manualKcal?: number | null;
}): ActivityEstimateResult {
  if (params.manualKcal !== undefined && params.manualKcal !== null && params.manualKcal >= 0) {
    return {
      estimatedKcal: Math.round(params.manualKcal),
      metUsed: getMetValue(params.activityType, params.intensity ?? 'moderate'),
      method: 'manual_entry',
      formula: 'User-entered override value',
    };
  }

  const duration = Math.max(0, params.durationMinutes);
  const weight = Math.max(25, Math.min(300, params.weightKg));
  const met = getMetValue(params.activityType, params.intensity ?? 'moderate');
  // Subtract resting 1.0 MET so baseline BMR/TDEE is never double-counted
  const netMet = Math.max(0.5, met - 1.0);
  const estimatedKcal = Math.round(((netMet * 3.5 * weight) / 200) * duration);

  return {
    estimatedKcal,
    metUsed: met,
    method: `net_met_${params.activityType}_${params.intensity ?? 'moderate'}`,
    formula: '(MET − 1.0) × 3.5 × weight(kg) / 200 × duration(min)',
  };
}
