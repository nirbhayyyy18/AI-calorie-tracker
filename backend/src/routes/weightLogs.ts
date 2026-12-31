import { Router } from 'express';
import { getSql } from '../db/index.js';
import { asyncHandler, AppError } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { weightLogSchema } from '../schemas/api.js';
import { getOrCreateProfile, type GoalRow } from '../services/nutritionService.js';
import { evaluateMilestonesForWeightLog } from '../services/milestoneService.js';
import { toLocalDateString } from '../lib/date.js';

export const weightLogsRouter = Router();

weightLogsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();

    const [logs, milestones, activeGoalRows] = await Promise.all([
      sql<Array<{ weightKg: string } & Record<string, unknown>>>`
        SELECT * FROM weight_logs
        WHERE user_id = ${userId}
        ORDER BY measured_at DESC
        LIMIT 365
      `,
      sql`
        SELECT * FROM milestone_events
        WHERE user_id = ${userId}
        ORDER BY achieved_at DESC
        LIMIT 100
      `,
      sql<GoalRow[]>`
        SELECT * FROM goals
        WHERE user_id = ${userId} AND is_active = true
        ORDER BY effective_from DESC
        LIMIT 1
      `,
    ]);

    const activeGoal = activeGoalRows[0] ?? null;
    const latestWeight = logs[0] ? Number(logs[0].weightKg) : null;
    const startWeight = activeGoal
      ? Number(activeGoal.startWeightKg)
      : logs.length > 0
        ? Number(logs[logs.length - 1]!.weightKg)
        : null;
    const targetWeight = activeGoal ? Number(activeGoal.targetWeightKg) : null;

    const netChange =
      startWeight !== null && latestWeight !== null
        ? Math.round((latestWeight - startWeight) * 100) / 100
        : null;
    const remainingToGoal =
      targetWeight !== null && latestWeight !== null
        ? Math.round((latestWeight - targetWeight) * 100) / 100
        : null;

    res.json({
      logs,
      milestones,
      summary: {
        startWeightKg: startWeight,
        latestWeightKg: latestWeight,
        targetWeightKg: targetWeight,
        netChangeKg: netChange,
        remainingToGoalKg: remainingToGoal,
        fluctuationNote:
          'Short-term daily weight fluctuations of 0.5–1.5 kg are normal due to water retention, glycogen, sodium and digestion — focus on multi-week trends.',
      },
    });
  }),
);

weightLogsRouter.post(
  '/',
  validateBody(weightLogSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const profile = await getOrCreateProfile(userId);
    const input = req.body as {
      measuredAt?: string;
      localDate?: string;
      weightKg: number;
      note?: string | null;
      source: string;
    };

    const measuredAt = input.measuredAt ? new Date(input.measuredAt) : new Date();
    const localDate = input.localDate ?? toLocalDateString(measuredAt, profile.timezone);

    const [created] = await sql<Array<{ id: string } & Record<string, unknown>>>`
      INSERT INTO weight_logs (user_id, local_date, measured_at, weight_kg, note, source)
      VALUES (${userId}, ${localDate}, ${measuredAt}, ${input.weightKg}, ${input.note ?? null}, ${input.source})
      RETURNING *
    `;

    if (!created) throw new AppError(500, 'WEIGHT_SAVE_FAILED', 'Could not record weight.');

    const triggeredMilestones = await evaluateMilestonesForWeightLog({
      userId,
      weightLogId: created.id,
      newWeightKg: input.weightKg,
    });

    res.status(201).json({
      weightLog: created,
      triggeredMilestones,
    });
  }),
);

weightLogsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const [deleted] = await sql<Array<{ id: string }>>`
      DELETE FROM weight_logs WHERE id = ${id} AND user_id = ${userId} RETURNING id
    `;

    if (!deleted) throw new AppError(404, 'WEIGHT_LOG_NOT_FOUND', 'Weight log not found.');
    res.json({ deleted: true, id: deleted.id });
  }),
);
