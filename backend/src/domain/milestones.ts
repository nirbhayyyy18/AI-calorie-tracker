export interface MilestoneCheckInput {
  startWeightKg: number;
  targetWeightKg: number;
  previousWeightKg: number | null;
  newWeightKg: number;
  existingMilestoneWeightsKg: number[];
}

export interface TriggeredMilestone {
  milestoneWeightKg: number;
  direction: 'loss' | 'gain';
  kgFromStart: number;
  message: string;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Detects newly crossed 1 kg milestones in the direction of the user's goal
 * using ONLY actual recorded weight measurements.
 *
 * Safeguards:
 * - Handles both weight-loss and weight-gain goals.
 * - Handles skipping multiple milestones between two weigh-ins (e.g. 80 -> 77.8 triggers 79 and 78).
 * - Prevents duplicate milestone notifications if weight fluctuates back up and down.
 * - Does not trigger on weight movement away from the goal.
 */
export function detectNewMilestones(input: MilestoneCheckInput): TriggeredMilestone[] {
  const { startWeightKg, targetWeightKg, newWeightKg, existingMilestoneWeightsKg } = input;
  const diff = targetWeightKg - startWeightKg;

  // Maintain goal (or delta < 1 kg) has no 1 kg directional milestones
  if (Math.abs(diff) < 1) return [];

  const direction: 'loss' | 'gain' = diff < 0 ? 'loss' : 'gain';
  const existingSet = new Set(existingMilestoneWeightsKg.map((w) => round1(w)));
  const triggered: TriggeredMilestone[] = [];

  if (direction === 'loss') {
    const progressKg = startWeightKg - newWeightKg;
    if (progressKg < 1) return [];
    const maxStep = Math.floor(Math.min(progressKg, startWeightKg - targetWeightKg) + 1e-9);
    for (let step = 1; step <= maxStep; step += 1) {
      const milestoneWeightKg = round1(startWeightKg - step);
      if (!existingSet.has(milestoneWeightKg)) {
        triggered.push({
          milestoneWeightKg,
          direction: 'loss',
          kgFromStart: step,
          message: `Milestone reached! You've recorded ${step} kg down from ${round1(startWeightKg)} kg (now ${round1(newWeightKg)} kg).`,
        });
      }
    }
  } else {
    const progressKg = newWeightKg - startWeightKg;
    if (progressKg < 1) return [];
    const maxStep = Math.floor(Math.min(progressKg, targetWeightKg - startWeightKg) + 1e-9);
    for (let step = 1; step <= maxStep; step += 1) {
      const milestoneWeightKg = round1(startWeightKg + step);
      if (!existingSet.has(milestoneWeightKg)) {
        triggered.push({
          milestoneWeightKg,
          direction: 'gain',
          kgFromStart: step,
          message: `Milestone reached! You've recorded +${step} kg from ${round1(startWeightKg)} kg (now ${round1(newWeightKg)} kg).`,
        });
      }
    }
  }

  return triggered;
}
