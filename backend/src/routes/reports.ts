import { Router } from 'express';
import { asyncHandler } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import { getNutritionRange, getOrCreateProfile } from '../services/nutritionService.js';
import { addDays, isValidDateString, toLocalDateString } from '../lib/date.js';

export const reportsRouter = Router();

reportsRouter.get(
  '/weekly',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const profile = await getOrCreateProfile(userId);
    const endDate =
      typeof req.query.endDate === 'string' && isValidDateString(req.query.endDate)
        ? req.query.endDate
        : toLocalDateString(new Date(), profile.timezone);
    const from = addDays(endDate, -6);
    const range = await getNutritionRange(userId, from, endDate);
    res.json({ period: 'weekly', ...range });
  }),
);

reportsRouter.get(
  '/monthly',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const profile = await getOrCreateProfile(userId);
    const endDate =
      typeof req.query.endDate === 'string' && isValidDateString(req.query.endDate)
        ? req.query.endDate
        : toLocalDateString(new Date(), profile.timezone);
    const from = addDays(endDate, -29);
    const range = await getNutritionRange(userId, from, endDate);
    res.json({ period: 'monthly', ...range });
  }),
);
