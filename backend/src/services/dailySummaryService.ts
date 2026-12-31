import { getSql, type DbClient } from '../db/index.js';
import { sumMacros } from '../domain/calculations.js';

/**
 * Rebuilds the cached daily_summaries row deterministically from confirmed meals,
 * activities, and water logs for the given (userId, localDate).
 */
export async function rebuildDailySummary(
  userId: string,
  localDate: string,
  tx?: DbClient,
): Promise<void> {
  const sql = tx ?? getSql();

  const confirmedMeals = await sql<
    Array<{
      totalKcal: string;
      totalProteinG: string;
      totalCarbsG: string;
      totalFatG: string;
      totalFibreG: string;
    }>
  >`
    SELECT total_kcal, total_protein_g, total_carbs_g, total_fat_g, total_fibre_g
    FROM meals
    WHERE user_id = ${userId} AND local_date = ${localDate} AND status = 'confirmed'
  `;

  const macroTotals = sumMacros(
    confirmedMeals.map((m) => ({
      kcal: Number(m.totalKcal),
      protein_g: Number(m.totalProteinG),
      carbs_g: Number(m.totalCarbsG),
      fat_g: Number(m.totalFatG),
      fibre_g: Number(m.totalFibreG),
    })),
  );

  const [activityAgg] = await sql<Array<{ total: string }>>`
    SELECT COALESCE(SUM(estimated_kcal), 0) AS total
    FROM activities
    WHERE user_id = ${userId} AND local_date = ${localDate}
  `;

  const [waterAgg] = await sql<Array<{ total: string }>>`
    SELECT COALESCE(SUM(amount_ml), 0) AS total
    FROM water_logs
    WHERE user_id = ${userId} AND local_date = ${localDate}
  `;

  const activityKcal = Number(activityAgg?.total ?? 0);
  const waterMl = Number(waterAgg?.total ?? 0);

  await sql`
    INSERT INTO daily_summaries (
      user_id, local_date, consumed_kcal, protein_g, carbs_g, fat_g, fibre_g,
      activity_kcal, water_ml, meals_count, updated_at
    ) VALUES (
      ${userId}, ${localDate}, ${macroTotals.kcal}, ${macroTotals.protein_g},
      ${macroTotals.carbs_g}, ${macroTotals.fat_g}, ${macroTotals.fibre_g},
      ${activityKcal}, ${waterMl}, ${confirmedMeals.length}, now()
    )
    ON CONFLICT (user_id, local_date) DO UPDATE SET
      consumed_kcal = EXCLUDED.consumed_kcal,
      protein_g = EXCLUDED.protein_g,
      carbs_g = EXCLUDED.carbs_g,
      fat_g = EXCLUDED.fat_g,
      fibre_g = EXCLUDED.fibre_g,
      activity_kcal = EXCLUDED.activity_kcal,
      water_ml = EXCLUDED.water_ml,
      meals_count = EXCLUDED.meals_count,
      updated_at = now()
  `;
}
