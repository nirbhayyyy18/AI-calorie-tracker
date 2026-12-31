import { describe, expect, it } from 'vitest';
import { detectNewMilestones } from '../src/domain/milestones.js';

describe('1 kg milestone engine', () => {
  it('triggers single 1 kg loss milestone', () => {
    const res = detectNewMilestones({
      startWeightKg: 80,
      targetWeightKg: 70,
      previousWeightKg: 79.4,
      newWeightKg: 78.9,
      existingMilestoneWeightsKg: [],
    });
    expect(res.map((m) => m.milestoneWeightKg)).toEqual([79]);
  });

  it('triggers multiple milestones when skipped between weigh-ins', () => {
    const res = detectNewMilestones({
      startWeightKg: 80,
      targetWeightKg: 70,
      previousWeightKg: 80,
      newWeightKg: 77.6,
      existingMilestoneWeightsKg: [],
    });
    expect(res.map((m) => m.milestoneWeightKg)).toEqual([79, 78]);
  });

  it('never duplicates already achieved milestones on fluctuation', () => {
    const res = detectNewMilestones({
      startWeightKg: 80,
      targetWeightKg: 70,
      previousWeightKg: 79.5,
      newWeightKg: 78.8,
      existingMilestoneWeightsKg: [79],
    });
    expect(res).toEqual([]);
  });

  it('handles weight-gain goals accurately', () => {
    const res = detectNewMilestones({
      startWeightKg: 60,
      targetWeightKg: 66,
      previousWeightKg: 60.5,
      newWeightKg: 62.2,
      existingMilestoneWeightsKg: [61],
    });
    expect(res.map((m) => m.milestoneWeightKg)).toEqual([62]);
    expect(res[0]?.direction).toBe('gain');
  });

  it('does not trigger milestones for weight gain during a loss goal', () => {
    const res = detectNewMilestones({
      startWeightKg: 80,
      targetWeightKg: 70,
      previousWeightKg: 80,
      newWeightKg: 81.5,
      existingMilestoneWeightsKg: [],
    });
    expect(res).toEqual([]);
  });
});
