import { Router } from 'express';
import { allowedOrigins, env, featureFlags } from '../config/env.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'ai-calorie-tracker-backend',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    environment: env.NODE_ENV,
    allowedOrigins,
    integrations: {
      database: featureFlags.dbConfigured,
      supabaseAuth: featureFlags.supabaseConfigured,
      supabaseStorage: featureFlags.supabaseAdminConfigured,
      geminiAi: featureFlags.geminiConfigured,
    },
  });
});
