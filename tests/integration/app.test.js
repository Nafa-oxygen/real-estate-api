'use strict';

const request = require('supertest');
const { createTestContext, buildTestConfig } = require('../helpers/context');
const { createApp } = require('../../src/app');

describe('Application, health and security', () => {
  let ctx;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(() => ctx.close());

  test('GET /health/live returns liveness information', async () => {
    const res = await request(ctx.app).get('/health/live');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', version: '1.0.0' });
  });

  test('GET /health checks both databases', async () => {
    const res = await request(ctx.app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.checks.postgres.status).toBe('up');
    expect(res.body.checks.mongodb.status).toBe('up');
  });

  test('GET /health/ready returns 503 while the app is shutting down', async () => {
    ctx.lifecycle.shuttingDown = true;
    const res = await request(ctx.app).get('/health/ready');
    ctx.lifecycle.shuttingDown = false;
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('error');
  });

  test('responses carry security headers and a request id', async () => {
    const res = await request(ctx.app).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toMatch(/[0-9a-f-]{36}/);
  });

  test('an incoming X-Request-Id is reused for correlation', async () => {
    const res = await request(ctx.app).get('/api/v1/unknown').set('X-Request-Id', 'trace-123');
    expect(res.headers['x-request-id']).toBe('trace-123');
    expect(res.body.error.requestId).toBe('trace-123');
  });

  test('unknown routes return a JSON 404', async () => {
    const res = await request(ctx.app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({
      code: 'NOT_FOUND',
      message: 'Route GET /api/v1/does-not-exist not found',
    });
  });

  test('malformed JSON is rejected with 400', async () => {
    const res = await request(ctx.app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('oversized bodies are rejected with 413', async () => {
    const res = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'a@b.uz', password: 'x'.repeat(200 * 1024) });
    expect(res.status).toBe(413);
  });

  test('API documentation is served', async () => {
    const ui = await request(ctx.app).get('/api-docs/');
    expect(ui.status).toBe(200);
    expect(ui.headers['content-type']).toMatch(/html/);
    const spec = await request(ctx.app).get('/api-docs.json');
    expect(spec.body.openapi).toMatch(/^3\./);
  });

  test('the login endpoint is rate limited', async () => {
    const limitedApp = createApp({ ...ctx.container, config: buildTestConfig({ AUTH_RATE_LIMIT_MAX: '2' }) });
    const attempt = () =>
      request(limitedApp).post('/api/v1/auth/login').send({ email: 'x@x.uz', password: 'nope' });
    await attempt();
    await attempt();
    const res = await attempt();
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('TOO_MANY_REQUESTS');
  });
});
