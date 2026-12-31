import { describe, expect, it } from 'vitest';
import {
  calculateBmi,
  calculateBmr,
  calculateEnergyBalance,
  calculateTdee,
  scaleMacros,
  suggestTargets,
  sumMacros,
} from '../src/domain/calculations.js';

describe('calculations engine', () => {
  it('computes BMI and category correctly', () => {
    const res = calculateBmi(75, 175);
    expect(res.bmi).toBe(24.5);
    expect(res.category).toBe('healthy_range');
    expect(res.disclaimer.toLowerCase()).toContain('screening');
  });

  it('computes Mifflin-St Jeor BMR for male, female, and unspecified', () => {
    // 10*75 + 6.25*175 - 5*28 + 5 = 750 + 1093.75 - 140 + 5 = 1708.75 -> 1709
    expect(calculateBmr(75, 175, 28, 'male').bmr).toBe(1709);
    // 10*60 + 6.25*165 - 5*28 - 161 = 600 + 1031.25 - 140 - 161 = 1330.25 -> 1330
    expect(calculateBmr(60, 165, 28, 'female').bmr).toBe(1330);
    expect(calculateBmr(70, 170, 30, 'unspecified').equation).toBe(
      'mifflin_st_jeor_neutral_midpoint',
    );
  });

  it('prevents double counting of logged exercise in separateExerciseMode', () => {
    const balanceConservative = calculateEnergyBalance({
      intakeKcal: 2000,
      bmr: 1700,
      activityLevel: 'moderate',
      loggedActivityKcal: 350,
      separateExerciseMode: true,
      baselineBurnMode: 'conservative',
    });
    // Conservative default: baseline = 1.0x BMR (1700) + 350 net activity = 2050
    expect(balanceConservative.baselineExpenditureKcal).toBe(1700);
    expect(balanceConservative.totalEstimatedExpenditureKcal).toBe(2050);
    expect(balanceConservative.estimatedBalanceKcal).toBe(-50);

    const balanceStandard = calculateEnergyBalance({
      intakeKcal: 2000,
      bmr: 1700,
      activityLevel: 'moderate',
      loggedActivityKcal: 350,
      separateExerciseMode: true,
      baselineBurnMode: 'standard',
    });
    // Standard sedentary = 1700 * 1.2 = 2040; + 350 = 2390
    expect(balanceStandard.baselineExpenditureKcal).toBe(2040);
    expect(balanceStandard.totalEstimatedExpenditureKcal).toBe(2390);
    expect(balanceStandard.estimatedBalanceKcal).toBe(-390);

    const balanceLifestyle = calculateEnergyBalance({
      intakeKcal: 2000,
      bmr: 1700,
      activityLevel: 'moderate',
      loggedActivityKcal: 350,
      separateExerciseMode: false,
    });
    // Lifestyle moderate = 1700 * 1.55 = 2635; logged exercise NOT added again
    expect(balanceLifestyle.baselineExpenditureKcal).toBe(2635);
    expect(balanceLifestyle.totalEstimatedExpenditureKcal).toBe(2635);
    expect(balanceLifestyle.estimatedBalanceKcal).toBe(-635);
  });

  it('applies conservative calorie floor guardrail', () => {
    const res = suggestTargets({
      bmr: 1300,
      tdee: 1560,
      weightKg: 55,
      sex: 'female',
      pace: 'lose_moderate',
    });
    expect(res.calorieTarget).toBe(1200);
    expect(res.warnings.some((w) => w.code === 'CALORIE_FLOOR_APPLIED')).toBe(true);
  });

  it('scales and sums macros deterministically', () => {
    const oneRoti = { kcal: 104, protein_g: 3.1, carbs_g: 18.2, fat_g: 2.1, fibre_g: 2.7 };
    const twoRoti = scaleMacros(oneRoti, 2);
    expect(twoRoti).toEqual({
      kcal: 208,
      protein_g: 6.2,
      carbs_g: 36.4,
      fat_g: 4.2,
      fibre_g: 5.4,
    });
    const dahi = { kcal: 98, protein_g: 5.2, carbs_g: 7.5, fat_g: 4.8, fibre_g: 0 };
    expect(sumMacros([twoRoti, dahi])).toEqual({
      kcal: 306,
      protein_g: 11.4,
      carbs_g: 43.9,
      fat_g: 9,
      fibre_g: 5.4,
    });
  });

  it('calculateTdee uses conservative 1.0x default and clearly notes assumption', () => {
    const tdee = calculateTdee(1600, 'active', true);
    expect(tdee.activityFactor).toBe(1.0);
    expect(tdee.includesPlannedExercise).toBe(false);
    expect(calculateTdee(1600, 'active', true, 'standard').activityFactor).toBe(1.2);
  });
});
