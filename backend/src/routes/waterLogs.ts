import { Router } from 'express';
import { getSql, type DbClient } from '../db/index.js';
import { asyncHandler, AppError } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { waterLogSchema } from '../schemas/api.js';
import { rebuildDailySummary } from '../services/dailySummaryService.js';
import { getOrCreateProfile } from '../services/nutritionService.js';
import { isValidDateString, toLocalDateString } from '../lib/date.js';

export const waterLogsRouter = Router();

const toDateStr = (d: unknown) =>
  d instanceof Date ? d.toISOString().slice(0, 10) : String(d);

waterLogsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const profile = await getOrCreateProfile(userId);
    const dateParam =
      typeof req.query.date === 'string' && isValidDateString(req.query.date)
        ? req.query.date
        : toLocalDateString(new Date(), profile.timezone);

    const logs = await sql<Array<{ amountMl: number } & Record<string, unknown>>>`
      SELECT * FROM water_logs
      WHERE user_id = ${userId} AND local_date = ${dateParam}
      ORDER BY logged_at DESC
    `;

    const totalMl = logs.reduce((s, r) => s + Number(r.amountMl), 0);
    const goalMl = profile.waterGoalMl;

    res.json({
      localDate: dateParam,
      goalMl,
      totalMl,
      remainingMl: Math.max(0, goalMl - totalMl),
      progressPct: goalMl > 0 ? Math.round((totalMl / goalMl) * 100) : 0,
      logs,
      note: 'Hydration goals vary by climate, body size, and activity — adjust yours anytime in Settings.',
    });
  }),
);

waterLogsRouter.post(
  '/',
  validateBody(waterLogSchema),
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const profile = await getOrCreateProfile(userId);
    const input = req.body as { localDate?: string; loggedAt?: string; amountMl: number };

    const loggedAt = input.loggedAt ? new Date(input.loggedAt) : new Date();
    const localDate = input.localDate ?? toLocalDateString(loggedAt, profile.timezone);

    const created = await sql.begin(async (tx) => {
      const [row] = await tx`
        INSERT INTO water_logs (user_id, local_date, logged_at, amount_ml)
        VALUES (${userId}, ${localDate}, ${loggedAt}, ${input.amountMl})
        RETURNING *
      `;
      await rebuildDailySummary(userId, localDate, tx as unknown as DbClient);
      return row;
    });

    res.status(201).json({ waterLog: created });
  }),
);

waterLogsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const deleted = await sql.begin(async (tx) => {
      const [row] = await tx<Array<{ id: string; localDate: string }>>`
        DELETE FROM water_logs WHERE id = ${id} AND user_id = ${userId} RETURNING id, local_date
      `;
      if (!row) throw new AppError(404, 'WATER_LOG_NOT_FOUND', 'Water log not found.');
      await rebuildDailySummary(userId, toDateStr(row.localDate), tx as unknown as DbClient);
      return row;
    });
    res.json({ deleted: true, id: deleted.id });
  }),
);
