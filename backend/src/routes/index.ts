import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { healthRouter } from './health.js';
import { profileRouter } from './profile.js';
import { foodsRouter } from './foods.js';
import { recipesRouter } from './recipes.js';
import { mealsRouter } from './meals.js';
import { aiRouter } from './ai.js';
import { activitiesRouter } from './activities.js';
import { weightLogsRouter } from './weightLogs.js';
import { waterLogsRouter } from './waterLogs.js';
import { nutritionRouter } from './nutrition.js';
import { reportsRouter } from './reports.js';
import { assistantRouter } from './assistant.js';
import { notificationsRouter } from './notifications.js';
import { exportRouter } from './export.js';

export const apiRouter = Router();

// Public health check
apiRouter.use('/health', healthRouter);

// Protected API routes (Supabase JWT required)
apiRouter.use('/', profileRouter);
apiRouter.use('/foods', requireAuth, foodsRouter);
apiRouter.use('/recipes', requireAuth, recipesRouter);
apiRouter.use('/meals', requireAuth, mealsRouter);
apiRouter.use('/ai', requireAuth, aiRouter);
apiRouter.use('/activities', requireAuth, activitiesRouter);
apiRouter.use('/weight-logs', requireAuth, weightLogsRouter);
apiRouter.use('/water-logs', requireAuth, waterLogsRouter);
apiRouter.use('/nutrition', requireAuth, nutritionRouter);
apiRouter.use('/reports', requireAuth, reportsRouter);
apiRouter.use('/assistant', requireAuth, assistantRouter);
apiRouter.use('/notifications', requireAuth, notificationsRouter);
apiRouter.use('/export', requireAuth, exportRouter);
