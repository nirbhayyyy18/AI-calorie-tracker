import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('API smoke and auth guard tests', () => {
  const app = createApp();

  it('GET /api/v1/health returns ok and integration status', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.integrations).toBeDefined();
  });

  it('blocks unauthenticated access to protected routes', async () => {
    const endpoints = [
      '/api/v1/profile',
      '/api/v1/nutrition/daily',
      '/api/v1/meals',
      '/api/v1/foods',
      '/api/v1/weight-logs',
      '/api/v1/export',
    ];
    for (const url of endpoints) {
      const res = await request(app).get(url);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('handles OPTIONS preflight requests without returning 401', async () => {
    const res = await request(app)
      .options('/api/v1/nutrition/cumulative')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'GET');
    expect(res.status).toBe(204);
  });
});
