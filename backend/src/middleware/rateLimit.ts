import type { RequestHandler } from 'express';
import rateLimitPkg from 'express-rate-limit';
import { env } from '../config/env.js';

type RateLimitFactory = (options: Record<string, unknown>) => RequestHandler;

const rateLimitDefault = (
  rateLimitPkg as unknown as { default?: RateLimitFactory; rateLimit?: RateLimitFactory }
).default;
const rateLimitNamed = (
  rateLimitPkg as unknown as { default?: RateLimitFactory; rateLimit?: RateLimitFactory }
).rateLimit;

const createRateLimit: RateLimitFactory =
  typeof rateLimitNamed === 'function'
    ? rateLimitNamed
    : typeof rateLimitDefault === 'function'
      ? rateLimitDefault
      : (rateLimitPkg as unknown as RateLimitFactory);

export const generalRateLimiter = createRateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please wait a moment and try again.',
    },
  },
});

export const aiRateLimiter = createRateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.AI_RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'AI_RATE_LIMITED',
      message: 'AI analysis rate limit reached. Please wait a minute before retrying.',
    },
  },
});
