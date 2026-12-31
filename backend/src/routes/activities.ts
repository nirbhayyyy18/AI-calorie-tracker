import { Router } from 'express';
import { getSql, type DbClient } from '../db/index.js';
import { asyncHandler, AppError } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { activitySchema } from '../schemas/api.js';
import {
  estimateActivityCalories,
  type ActivityIntensity,
  type ActivityType,
} from '../domain/activities.js';
import { rebuildDailySummary } from '../services/dailySummaryService.js';
import { getOrCreateProfile } from '../services/nutritionService.js';
import { isValidDateString, toLocalDateString } from '../lib/date.js';

export const activitiesRouter = Router();

const toDateStr = (d: unknown) =>
  d instanceof Date ? d.toISOString().slice(0, 10) : String(d);

activitiesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const dateParam =
      typeof req.query.date === 'string' && isValidDateString(req.query.date)
        ? req.query.date
        : undefined;

    const rows = await sql`
      SELECT * FROM activities
      WHERE user_id = ${userId}
        ${dateParam ? sql`AND local_date = ${dateParam}` : sql``}
      ORDER BY started_at DESC
      LIMIT 100
    `;

    res.json({ activities: rows });
  }),
);

activitiesRouter.post(
  '/',
  validateBody(activitySchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const profile = await getOrCreateProfile(userId);
    const input = req.body as {
      localDate?: string;
      startedAt?: string;
      activityType: ActivityType;
      customLabel?: string | null;
      durationMinutes: number;
      distanceKm?: number | null;
      steps?: number | null;
      intensity: ActivityIntensity;
      avgHeartRate?: number | null;
      manualKcal?: number | null;
      note?: string | null;
    };

    const startedAt = input.startedAt ? new Date(input.startedAt) : new Date();
    const localDate = input.localDate ?? toLocalDateString(startedAt, profile.timezone);

    const [latestWeight] = await sql<Array<{ weightKg: string }>>`
      SELECT weight_kg FROM weight_logs
      WHERE user_id = ${userId}
      ORDER BY measured_at DESC
      LIMIT 1
    `;
    const [activeGoal] = latestWeight
      ? [undefined]
      : await sql<Array<{ startWeightKg: string }>>`
          SELECT start_weight_kg FROM goals
          WHERE user_id = ${userId} AND is_active = true
          ORDER BY effective_from DESC
          LIMIT 1
        `;

    const weightKg = latestWeight
      ? Number(latestWeight.weightKg)
      : activeGoal
        ? Number(activeGoal.startWeightKg)
        : 70;
    const weightWasAssumed = !latestWeight && !activeGoal;

    const estimate = estimateActivityCalories({
      activityType: input.activityType,
      durationMinutes: input.durationMinutes,
      weightKg,
      intensity: input.intensity,
      manualKcal: input.manualKcal,
    });

    const created = await sql.begin(async (tx) => {
      const [row] = await tx`
        INSERT INTO activities (
          user_id, local_date, started_at, activity_type, custom_label,
          duration_minutes, distance_km, steps, intensity, avg_heart_rate,
          estimated_kcal, method, note
        ) VALUES (
          ${userId}, ${localDate}, ${startedAt}, ${input.activityType}, ${input.customLabel ?? null},
          ${input.durationMinutes}, ${input.distanceKm ?? null}, ${input.steps ?? null},
          ${input.intensity}, ${input.avgHeartRate ?? null},
          ${estimate.estimatedKcal}, ${estimate.method}, ${input.note ?? null}
        )
        RETURNING *
      `;
      await rebuildDailySummary(userId, localDate, tx as unknown as DbClient);
      return row;
    });

    res.status(201).json({
      activity: created,
      estimate: { ...estimate, weightUsedKg: weightKg, weightWasAssumed },
    });
  }),
);

activitiesRouter.patch(
  '/:id',
  validateBody(activitySchema.partial()),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const [existing] = await sql<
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
    >`SELECT * FROM activities WHERE id = ${id} AND user_id = ${userId} LIMIT 1`;

    if (!existing) throw new AppError(404, 'ACTIVITY_NOT_FOUND', 'Activity not found.');

    const input = req.body as Partial<{
      localDate: string;
      startedAt: string;
      activityType: ActivityType;
      customLabel: string | null;
      durationMinutes: number;
      distanceKm: number | null;
      steps: number | null;
      intensity: ActivityIntensity;
      avgHeartRate: number | null;
      manualKcal: number | null;
      note: string | null;
    }>;

    const [latestWeight] = await sql<Array<{ weightKg: string }>>`
      SELECT weight_kg FROM weight_logs
      WHERE user_id = ${userId}
      ORDER BY measured_at DESC
      LIMIT 1
    `;
    const weightKg = latestWeight ? Number(latestWeight.weightKg) : 70;

    const activityType = input.activityType ?? (existing.activityType as ActivityType);
    const durationMinutes = input.durationMinutes ?? Number(existing.durationMinutes);
    const intensity = input.intensity ?? (existing.intensity as ActivityIntensity);

    const estimate = estimateActivityCalories({
      activityType,
      durationMinutes,
      weightKg,
      intensity,
      manualKcal: input.manualKcal,
    });

    const recalc =
      input.manualKcal !== undefined ||
      input.durationMinutes !== undefined ||
      input.intensity !== undefined ||
      input.activityType !== undefined;

    const oldDate = toDateStr(existing.localDate);
    const newDate = input.localDate ?? oldDate;

    const updated = await sql.begin(async (tx) => {
      const [row] = await tx`
        UPDATE activities SET
          local_date = ${newDate},
          started_at = ${input.startedAt ? new Date(input.startedAt) : existing.startedAt},
          activity_type = ${activityType},
          custom_label = ${input.customLabel !== undefined ? input.customLabel : existing.customLabel},
          duration_minutes = ${durationMinutes},
          distance_km = ${input.distanceKm !== undefined ? input.distanceKm : existing.distanceKm},
          steps = ${input.steps !== undefined ? input.steps : existing.steps},
          intensity = ${intensity},
          avg_heart_rate = ${input.avgHeartRate !== undefined ? input.avgHeartRate : existing.avgHeartRate},
          estimated_kcal = ${recalc ? estimate.estimatedKcal : existing.estimatedKcal},
          method = ${recalc ? estimate.method : existing.method},
          note = ${input.note !== undefined ? input.note : existing.note},
          updated_at = now()
        WHERE id = ${id} AND user_id = ${userId}
        RETURNING *
      `;

      await rebuildDailySummary(userId, newDate, tx as unknown as DbClient);
      if (newDate !== oldDate) {
        await rebuildDailySummary(userId, oldDate, tx as unknown as DbClient);
      }
      return row;
    });

    res.json({ activity: updated });
  }),
);

activitiesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const deleted = await sql.begin(async (tx) => {
      const [row] = await tx<Array<{ id: string; localDate: string }>>`
        DELETE FROM activities WHERE id = ${id} AND user_id = ${userId} RETURNING id, local_date
      `;
      if (!row) throw new AppError(404, 'ACTIVITY_NOT_FOUND', 'Activity not found.');
      await rebuildDailySummary(userId, toDateStr(row.localDate), tx as unknown as DbClient);
      return row;
    });
    res.json({ deleted: true, id: deleted.id });
  }),
);
