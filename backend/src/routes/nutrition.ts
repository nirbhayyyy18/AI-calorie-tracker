import { Router } from 'express';
import { asyncHandler, AppError } from '../lib/errors.js';
import { getAuthenticatedUserId } from '../middleware/auth.js';
import {
  getCumulativeBurnSummary,
  getDailyNutrition,
  getNutritionRange,
  getOrCreateProfile,
} from '../services/nutritionService.js';
import { addDays, isValidDateString, toLocalDateString } from '../lib/date.js';

export const nutritionRouter = Router();

nutritionRouter.get(
  '/daily',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const dateParam = typeof req.query.date === 'string' ? req.query.date : undefined;
    if (dateParam && !isValidDateString(dateParam)) {
      throw new AppError(400, 'INVALID_DATE', 'Query parameter "date" must be YYYY-MM-DD.');
    }
    const data = await getDailyNutrition(userId, dateParam);
    res.json(data);
  }),
);

nutritionRouter.get(
  '/range',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const profile = await getOrCreateProfile(userId);
    const today = toLocalDateString(new Date(), profile.timezone);
    const from =
      typeof req.query.from === 'string' && isValidDateString(req.query.from)
        ? req.query.from
        : addDays(today, -6);
    const to =
      typeof req.query.to === 'string' && isValidDateString(req.query.to)
        ? req.query.to
        : today;

    if (from > to) {
      throw new AppError(400, 'INVALID_RANGE', '"from" date must be on or before "to" date.');
    }
    if (addDays(from, 180) < to) {
      throw new AppError(400, 'RANGE_TOO_LARGE', 'Date range cannot exceed 180 days.');
    }

    const data = await getNutritionRange(userId, from, to);
    res.json(data);
  }),
);

nutritionRouter.get(
  '/cumulative',
  asyncHandler(async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const data = await getCumulativeBurnSummary(userId);
    res.json(data);
  }),
);
