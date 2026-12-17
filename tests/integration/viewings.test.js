'use strict';

const request = require('supertest');
const { createTestContext } = require('../helpers/context');
const { createUser, bearer, apiFactory, inDays } = require('../helpers/factories');

describe('Viewings API (MongoDB)', () => {
  let ctx;
  let admin;
  let user;
  let factory;
  let agent;
  let client;
  let property;

  const body = (overrides = {}) => ({
    propertyId: property.id,
    clientId: client.id,
    agentId: agent.id,
    scheduledAt: inDays(2, 10),
    notes: 'Client asks about parking',
    ...overrides,
  });

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(async () => {
    await ctx.reset();
    admin = await createUser(ctx, { role: 'admin' });
    user = await createUser(ctx, { role: 'user' });
    factory = apiFactory(ctx.app, admin.token);
    agent = await factory.agent();
    client = await factory.client();
    property = await factory.property(agent.id);
  });
  afterAll(() => ctx.close());

  test('a registered user schedules a viewing; the response populates the property', async () => {
    const res = await request(ctx.app).post('/api/v1/viewings').set(bearer(user.token)).send(body());
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: 'scheduled',
      durationMinutes: 60,
      clientId: client.id,
      agentId: agent.id,
      createdBy: user.user.id,
      property: { id: property.id, title: property.title },
    });
  });

  test('requires authentication', async () => {
    expect((await request(ctx.app).post('/api/v1/viewings').send(body())).status).toBe(401);
  });

  test('business rule: the agent cannot be double-booked', async () => {
    await factory.viewing(body({ scheduledAt: inDays(2, 10) }));
    const overlapping = await request(ctx.app)
      .post('/api/v1/viewings')
      .set(bearer(user.token))
      .send(body({ scheduledAt: inDays(2, 10).replace('10:00:00', '10:30:00') }));
    expect(overlapping.status).toBe(409);
    expect(overlapping.body.error.details[0].conflictingViewingId).toBeDefined();

    const later = await request(ctx.app)
      .post('/api/v1/viewings')
      .set(bearer(user.token))
      .send(body({ scheduledAt: inDays(2, 11) }));
    expect(later.status).toBe(201);
  });

  test('business rules: future date, available property, existing client and agent', async () => {
    const send = (payload) => request(ctx.app).post('/api/v1/viewings').set(bearer(user.token)).send(payload);
    expect((await send(body({ scheduledAt: inDays(-1) }))).status).toBe(422);
    expect((await send(body({ clientId: 999 }))).status).toBe(404);
    expect((await send(body({ agentId: 999 }))).status).toBe(404);
    expect((await send(body({ propertyId: '64b7f0c2a1b2c3d4e5f60718' }))).status).toBe(404);
    expect((await send(body({ durationMinutes: 5 }))).status).toBe(400);

    await ctx.container.models.Property.updateOne({ _id: property.id }, { status: 'sold' });
    expect((await send(body())).status).toBe(409);
  });

  test('reschedule, change status and leave feedback', async () => {
    const viewing = await factory.viewing(body());

    const moved = await request(ctx.app)
      .patch(`/api/v1/viewings/${viewing.id}`)
      .set(bearer(user.token))
      .send({ scheduledAt: inDays(4, 15), notes: 'Moved by client' });
    expect(moved.status).toBe(200);
    expect(moved.body.data.notes).toBe('Moved by client');

    const tooEarly = await request(ctx.app)
      .patch(`/api/v1/viewings/${viewing.id}/status`)
      .set(bearer(user.token))
      .send({ status: 'completed' });
    expect(tooEarly.status).toBe(422);

    // Simulate that the viewing time has passed.
    await ctx.container.models.Viewing.updateOne(
      { _id: viewing.id },
      { scheduledAt: new Date(Date.now() - 3600 * 1000) },
    );
    const noFeedbackYet = await request(ctx.app)
      .put(`/api/v1/viewings/${viewing.id}/feedback`)
      .set(bearer(user.token))
      .send({ rating: 5 });
    expect(noFeedbackYet.status).toBe(422);

    const completed = await request(ctx.app)
      .patch(`/api/v1/viewings/${viewing.id}/status`)
      .set(bearer(user.token))
      .send({ status: 'completed' });
    expect(completed.body.data.status).toBe('completed');

    const feedback = await request(ctx.app)
      .put(`/api/v1/viewings/${viewing.id}/feedback`)
      .set(bearer(user.token))
      .send({ rating: 4, comment: 'Nice view', interested: true });
    expect(feedback.status).toBe(200);
    expect(feedback.body.data.feedback).toMatchObject({ rating: 4, comment: 'Nice view', interested: true });

    const locked = await request(ctx.app)
      .patch(`/api/v1/viewings/${viewing.id}`)
      .set(bearer(user.token))
      .send({ notes: 'too late' });
    expect(locked.status).toBe(409);
    const invalidTransition = await request(ctx.app)
      .patch(`/api/v1/viewings/${viewing.id}/status`)
      .set(bearer(user.token))
      .send({ status: 'cancelled' });
    expect(invalidTransition.status).toBe(409);
  });

  test('feedback rating must be 1..5', async () => {
    const viewing = await factory.viewing(body());
    const res = await request(ctx.app)
      .put(`/api/v1/viewings/${viewing.id}/feedback`)
      .set(bearer(user.token))
      .send({ rating: 9 });
    expect(res.status).toBe(400);
  });

  test('list filters by agent, status, property and date range', async () => {
    await factory.viewing(body({ scheduledAt: inDays(1, 9) }));
    await factory.viewing(body({ scheduledAt: inDays(5, 9), notes: 'Second visit' }));
    const otherAgent = await factory.agent();
    await factory.viewing(body({ agentId: otherAgent.id, scheduledAt: inDays(1, 9) }));

    const get = (query) => request(ctx.app).get(`/api/v1/viewings?${query}`).set(bearer(user.token));
    const byAgent = await get(`agentId=${agent.id}&sort=-scheduledAt`);
    expect(byAgent.body.meta.total).toBe(2);
    expect(new Date(byAgent.body.data[0].scheduledAt) > new Date(byAgent.body.data[1].scheduledAt)).toBe(
      true,
    );
    expect(byAgent.body.data[0].property.title).toBe(property.title);

    expect((await get(`propertyId=${property.id}&status=scheduled`)).body.meta.total).toBe(3);
    expect((await get(`from=${inDays(3)}&to=${inDays(6)}`)).body.meta.total).toBe(1);
    expect((await get('q=second')).body.meta.total).toBe(1);
    expect((await get(`clientId=${client.id}&limit=1`)).body.meta.totalPages).toBe(3);
  });

  test('get by id; only admins delete', async () => {
    const viewing = await factory.viewing(body());
    expect(
      (await request(ctx.app).get(`/api/v1/viewings/${viewing.id}`).set(bearer(user.token))).status,
    ).toBe(200);
    expect(
      (await request(ctx.app).delete(`/api/v1/viewings/${viewing.id}`).set(bearer(user.token))).status,
    ).toBe(403);
    expect(
      (await request(ctx.app).delete(`/api/v1/viewings/${viewing.id}`).set(bearer(admin.token))).status,
    ).toBe(204);
    expect(
      (await request(ctx.app).get(`/api/v1/viewings/${viewing.id}`).set(bearer(user.token))).status,
    ).toBe(404);
    expect(
      (await request(ctx.app).delete(`/api/v1/viewings/${viewing.id}`).set(bearer(admin.token))).status,
    ).toBe(404);
  });
});
