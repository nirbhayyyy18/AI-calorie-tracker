import { Router } from 'express';
import { getSql } from '../db/index.js';
import { asyncHandler } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import { env, featureFlags } from '../config/env.js';
import { getSupabaseAdminClient } from '../lib/supabase.js';

export const exportRouter = Router();

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

exportRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const format = req.query.format === 'csv' ? 'csv' : 'json';

    const [
      profileRows,
      goalsRows,
      weightRows,
      mealsRows,
      activitiesRows,
      waterRows,
      milestoneRows,
      customFoods,
      recipeRows,
      summaryRows,
    ] = await Promise.all([
      sql`SELECT * FROM profiles WHERE user_id = ${userId}`,
      sql`SELECT * FROM goals WHERE user_id = ${userId}`,
      sql`SELECT * FROM weight_logs WHERE user_id = ${userId}`,
      sql`SELECT * FROM meals WHERE user_id = ${userId}`,
      sql`SELECT * FROM activities WHERE user_id = ${userId}`,
      sql`SELECT * FROM water_logs WHERE user_id = ${userId}`,
      sql`SELECT * FROM milestone_events WHERE user_id = ${userId}`,
      sql`SELECT * FROM food_items WHERE user_id = ${userId}`,
      sql`SELECT * FROM recipes WHERE user_id = ${userId}`,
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
      >`SELECT * FROM daily_summaries WHERE user_id = ${userId}`,
    ]);

    if (format === 'csv') {
      const header = [
        'local_date',
        'consumed_kcal',
        'protein_g',
        'carbs_g',
        'fat_g',
        'fibre_g',
        'activity_kcal',
        'water_ml',
        'meals_count',
      ];
      const lines = [
        header.join(','),
        ...summaryRows.map((s) =>
          [
            s.localDate,
            s.consumedKcal,
            s.proteinG,
            s.carbsG,
            s.fatG,
            s.fibreG,
            s.activityKcal,
            s.waterMl,
            s.mealsCount,
          ]
            .map(csvEscape)
            .join(','),
        ),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="ai-calorie-tracker-daily.csv"');
      res.send(lines.join('\n'));
      return;
    }

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="ai-calorie-tracker-export.json"');
    res.json({
      exportedAt: new Date().toISOString(),
      profile: profileRows[0] ?? null,
      goals: goalsRows,
      weightLogs: weightRows,
      meals: mealsRows,
      activities: activitiesRows,
      waterLogs: waterRows,
      milestones: milestoneRows,
      customFoods,
      recipes: recipeRows,
      dailySummaries: summaryRows,
    });
  }),
);

exportRouter.delete(
  '/account',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();

    if (featureFlags.supabaseAdminConfigured) {
      const admin = getSupabaseAdminClient();
      const { data: files } = await admin.storage
        .from(env.SUPABASE_MEAL_PHOTOS_BUCKET)
        .list(userId);
      if (files && files.length > 0) {
        const paths = files.map((f) => `${userId}/${f.name}`);
        await admin.storage.from(env.SUPABASE_MEAL_PHOTOS_BUCKET).remove(paths);
      }
    }

    // Cascade deletes all user-owned rows across all tables
    await sql`DELETE FROM profiles WHERE user_id = ${userId}`;

    if (featureFlags.supabaseAdminConfigured) {
      const admin = getSupabaseAdminClient();
      await admin.auth.admin.deleteUser(userId);
    }

    res.json({
      deleted: true,
      message: 'Your profile, nutrition logs, photos, and associated records have been deleted.',
    });
  }),
);
