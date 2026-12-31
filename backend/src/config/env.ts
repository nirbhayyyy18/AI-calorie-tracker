import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),

  DATABASE_URL: z.string().optional(),
  SUPABASE_URL: z.string().url().optional().or(z.literal('')),
  SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_MEAL_PHOTOS_BUCKET: z.string().default('meal-photos'),

  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),

  RETAIN_MEAL_PHOTOS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  AI_LOG_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(3000).max(60000).default(25000),
  AI_MAX_IMAGE_BYTES: z.coerce.number().int().min(100_000).max(15_000_000).default(5_242_880),
  AI_MAX_AUDIO_BYTES: z.coerce.number().int().min(100_000).max(20_000_000).default(10_485_760),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(10).default(120),
  AI_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(20),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export const allowedOrigins = env.WEB_ORIGIN.split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

export const featureFlags = {
  dbConfigured: Boolean(env.DATABASE_URL && env.DATABASE_URL.startsWith('postgres')),
  supabaseConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
  supabaseAdminConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY),
  geminiConfigured: Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 10),
};
