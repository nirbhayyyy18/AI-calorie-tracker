import { env, featureFlags } from './config/env.js';
import { createApp } from './app.js';
import { closeDb } from './db/index.js';
import { logger } from './lib/logger.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info('AI Calorie Tracker backend started', {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
    integrations: featureFlags,
  });
});

async function shutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await closeDb().catch(() => undefined);
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
