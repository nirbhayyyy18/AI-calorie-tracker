import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { allowedOrigins } from './config/env.js';
import { generalRateLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRouter } from './routes/index.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  const helmetDefault = (helmet as unknown as { default?: () => express.RequestHandler }).default;
  const helmetFn =
    typeof helmetDefault === 'function'
      ? helmetDefault
      : (helmet as unknown as () => express.RequestHandler);
  app.use(helmetFn());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    }),
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(generalRateLimiter);

  app.get('/', (_req, res) => {
    res.json({
      service: 'AI Calorie Tracker API',
      health: '/api/v1/health',
    });
  });

  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
