const REDACT_KEYS = /password|token|secret|key|authorization|cookie|email/i;

function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[depth-limit]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 240 ? `${value.slice(0, 240)}…[truncated]` : value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitize(item, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = REDACT_KEYS.test(k) ? '[REDACTED]' : sanitize(v, depth + 1);
  }
  return out;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    console.log(
      JSON.stringify({
        level: 'info',
        ts: new Date().toISOString(),
        message,
        ...(meta ? { meta: sanitize(meta) } : {}),
      }),
    );
  },
  warn(message: string, meta?: Record<string, unknown>) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        ts: new Date().toISOString(),
        message,
        ...(meta ? { meta: sanitize(meta) } : {}),
      }),
    );
  },
  error(message: string, meta?: Record<string, unknown>) {
    console.error(
      JSON.stringify({
        level: 'error',
        ts: new Date().toISOString(),
        message,
        ...(meta ? { meta: sanitize(meta) } : {}),
      }),
    );
  },
};
