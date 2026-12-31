import { describe, expect, it } from 'vitest';
import { estimateActivityCalories } from '../src/domain/activities.js';

describe('activity expenditure estimation', () => {
  it('computes net MET-above-rest calories using user weight and duration', () => {
    // (3.5 - 1.0) * 3.5 * 70 / 200 * 30 = 91.875 -> 92
    const res = estimateActivityCalories({
      activityType: 'walking',
      durationMinutes: 30,
      weightKg: 70,
      intensity: 'moderate',
    });
    expect(res.estimatedKcal).toBe(92);
    expect(res.method).toBe('net_met_walking_moderate');
  });

  it('respects manual override kcal entry', () => {
    const res = estimateActivityCalories({
      activityType: 'running',
      durationMinutes: 30,
      weightKg: 70,
      intensity: 'high',
      manualKcal: 275,
    });
    expect(res.estimatedKcal).toBe(275);
    expect(res.method).toBe('manual_entry');
  });
});
