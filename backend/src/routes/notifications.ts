import { Router } from 'express';
import { getSql } from '../db/index.js';
import { asyncHandler, AppError } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';

export const notificationsRouter = Router();

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const rows = await sql<Array<{ readAt: string | null } & Record<string, unknown>>>`
      SELECT * FROM notifications
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT 50
    `;

    const unreadCount = rows.filter((n) => !n.readAt).length;
    res.json({ notifications: rows, unreadCount });
  }),
);

notificationsRouter.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    const id = req.params.id ?? '';
    const [updated] = await sql`
      UPDATE notifications
      SET read_at = now()
      WHERE id = ${id} AND user_id = ${userId}
      RETURNING *
    `;

    if (!updated) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
    res.json({ notification: updated });
  }),
);

notificationsRouter.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const sql = getSql();
    await sql`
      UPDATE notifications
      SET read_at = now()
      WHERE user_id = ${userId} AND read_at IS NULL
    `;
    res.json({ ok: true });
  }),
);
