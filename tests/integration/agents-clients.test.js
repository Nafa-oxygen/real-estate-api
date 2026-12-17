'use strict';

const request = require('supertest');
const { createTestContext } = require('../helpers/context');
const { createUser, bearer, apiFactory, agentPayload, clientPayload } = require('../helpers/factories');

describe('Agents and clients API (PostgreSQL)', () => {
  let ctx;
  let admin;
  let user;
  let factory;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(async () => {
    await ctx.reset();
    admin = await createUser(ctx, { role: 'admin' });
    user = await createUser(ctx, { role: 'user' });
    factory = apiFactory(ctx.app, admin.token);
  });
  afterAll(() => ctx.close());

  describe('Agents CRUD', () => {
    test('admin creates an agent; licence number is normalised to upper case', async () => {
      const res = await request(ctx.app)
        .post('/api/v1/agents')
        .set(bearer(admin.token))
        .send(agentPayload({ licenseNumber: 're-55555', commissionRate: 2.75 }));
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        licenseNumber: 'RE-55555',
        commissionRate: 2.75,
        dealsClosed: 0,
        isActive: true,
      });
    });

    test('duplicate email or licence returns 409', async () => {
      const first = agentPayload();
      await factory.agent(first);
      const dupEmail = await request(ctx.app)
        .post('/api/v1/agents')
        .set(bearer(admin.token))
        .send(agentPayload({ email: first.email }));
      expect(dupEmail.status).toBe(409);
      const dupLicense = await request(ctx.app)
        .post('/api/v1/agents')
        .set(bearer(admin.token))
        .send(agentPayload({ licenseNumber: first.licenseNumber }));
      expect(dupLicense.status).toBe(409);
    });

    test('commission rate must be between 0 and 10', async () => {
      const res = await request(ctx.app)
        .post('/api/v1/agents')
        .set(bearer(admin.token))
        .send(agentPayload({ commissionRate: 12 }));
      expect(res.status).toBe(400);
    });

    test('list is public with search, filters, sorting and pagination', async () => {
      await factory.agent({ firstName: 'Zarina', commissionRate: 5 });
      await factory.agent({ firstName: 'Bobur', commissionRate: 1, isActive: false });
      await factory.agent({ firstName: 'Anvar', commissionRate: 3 });

      const all = await request(ctx.app).get('/api/v1/agents?sort=-commissionRate&limit=2');
      expect(all.status).toBe(200);
      expect(all.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
      expect(all.body.data.map((a) => a.commissionRate)).toEqual([5, 3]);

      expect((await request(ctx.app).get('/api/v1/agents?isActive=false')).body.meta.total).toBe(1);
      expect((await request(ctx.app).get('/api/v1/agents?q=zari')).body.data[0].firstName).toBe('Zarina');
      expect((await request(ctx.app).get('/api/v1/agents?minDeals=1')).body.meta.total).toBe(0);
    });

    test('get, update and delete', async () => {
      const agent = await factory.agent();
      expect((await request(ctx.app).get(`/api/v1/agents/${agent.id}`)).body.data.email).toBe(agent.email);

      const updated = await request(ctx.app)
        .patch(`/api/v1/agents/${agent.id}`)
        .set(bearer(admin.token))
        .send({ isActive: false, phone: '+998 90 000-11-22' });
      expect(updated.status).toBe(200);
      expect(updated.body.data.isActive).toBe(false);

      expect(
        (
          await request(ctx.app)
            .patch(`/api/v1/agents/${agent.id}`)
            .set(bearer(user.token))
            .send({ isActive: true })
        ).status,
      ).toBe(403);
      expect(
        (await request(ctx.app).delete(`/api/v1/agents/${agent.id}`).set(bearer(admin.token))).status,
      ).toBe(204);
      expect((await request(ctx.app).get(`/api/v1/agents/${agent.id}`)).status).toBe(404);
    });

    test('updating to an e-mail that belongs to another agent returns 409', async () => {
      const a = await factory.agent();
      const b = await factory.agent();
      const res = await request(ctx.app)
        .patch(`/api/v1/agents/${b.id}`)
        .set(bearer(admin.token))
        .send({ email: a.email });
      expect(res.status).toBe(409);
    });
  });

  describe('Clients CRUD', () => {
    test('requires authentication', async () => {
      expect((await request(ctx.app).get('/api/v1/clients')).status).toBe(401);
    });

    test('registered users can create, read and update clients', async () => {
      const created = await request(ctx.app)
        .post('/api/v1/clients')
        .set(bearer(user.token))
        .send(clientPayload({ type: 'tenant', budgetMin: 300, budgetMax: 800 }));
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({ type: 'tenant', budgetMin: 300, budgetMax: 800 });

      const id = created.body.data.id;
      expect(
        (await request(ctx.app).get(`/api/v1/clients/${id}`).set(bearer(user.token))).body.data.agents,
      ).toEqual([]);

      const updated = await request(ctx.app)
        .patch(`/api/v1/clients/${id}`)
        .set(bearer(user.token))
        .send({ budgetMax: 1000 });
      expect(updated.body.data.budgetMax).toBe(1000);
    });

    test('business rule: budgetMax >= budgetMin (422)', async () => {
      const res = await request(ctx.app)
        .post('/api/v1/clients')
        .set(bearer(user.token))
        .send(clientPayload({ budgetMin: 1000, budgetMax: 10 }));
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('BUSINESS_RULE_VIOLATION');
    });

    test('duplicate email returns 409; only admins can delete', async () => {
      const client = await factory.client();
      const dup = await request(ctx.app)
        .post('/api/v1/clients')
        .set(bearer(user.token))
        .send(clientPayload({ email: client.email }));
      expect(dup.status).toBe(409);

      expect(
        (await request(ctx.app).delete(`/api/v1/clients/${client.id}`).set(bearer(user.token))).status,
      ).toBe(403);
      expect(
        (await request(ctx.app).delete(`/api/v1/clients/${client.id}`).set(bearer(admin.token))).status,
      ).toBe(204);
    });

    test('filters by type, budget and search text', async () => {
      await factory.client({ type: 'buyer', budgetMin: 50000, budgetMax: 100000, firstName: 'Kamola' });
      await factory.client({ type: 'buyer', budgetMin: 200000, budgetMax: 300000 });
      await factory.client({ type: 'tenant', budgetMin: null, budgetMax: null });

      const get = (query) => request(ctx.app).get(`/api/v1/clients?${query}`).set(bearer(user.token));
      expect((await get('type=buyer')).body.meta.total).toBe(2);
      expect((await get('canAfford=80000')).body.meta.total).toBe(2); // first buyer + tenant without budget
      expect((await get('q=kamola')).body.meta.total).toBe(1);
      expect((await get('sort=-budgetMax&type=buyer')).body.data[0].budgetMax).toBe(300000);
    });
  });

  describe('Many-to-many: agents <-> clients', () => {
    test('assign, list from both sides and unassign', async () => {
      const agent = await factory.agent();
      const clientA = await factory.client();
      const clientB = await factory.client();

      const assign = await request(ctx.app)
        .post(`/api/v1/agents/${agent.id}/clients/${clientA.id}`)
        .set(bearer(admin.token));
      expect(assign.status).toBe(201);
      await request(ctx.app)
        .post(`/api/v1/agents/${agent.id}/clients/${clientB.id}`)
        .set(bearer(admin.token));

      const duplicate = await request(ctx.app)
        .post(`/api/v1/agents/${agent.id}/clients/${clientA.id}`)
        .set(bearer(admin.token));
      expect(duplicate.status).toBe(409);

      const list = await request(ctx.app).get(`/api/v1/agents/${agent.id}/clients`).set(bearer(user.token));
      expect(list.status).toBe(200);
      expect(list.body.meta.total).toBe(2);

      const clientView = await request(ctx.app).get(`/api/v1/clients/${clientA.id}`).set(bearer(user.token));
      expect(clientView.body.data.agents.map((a) => a.id)).toEqual([agent.id]);

      expect(
        (
          await request(ctx.app)
            .delete(`/api/v1/agents/${agent.id}/clients/${clientA.id}`)
            .set(bearer(admin.token))
        ).status,
      ).toBe(204);
      expect(
        (
          await request(ctx.app)
            .delete(`/api/v1/agents/${agent.id}/clients/${clientA.id}`)
            .set(bearer(admin.token))
        ).status,
      ).toBe(404);
      expect(
        (await request(ctx.app).get(`/api/v1/agents/${agent.id}/clients`).set(bearer(user.token))).body.meta
          .total,
      ).toBe(1);
    });

    test('deleting an agent removes its assignments (ON DELETE CASCADE)', async () => {
      const agent = await factory.agent();
      const client = await factory.client();
      await request(ctx.app).post(`/api/v1/agents/${agent.id}/clients/${client.id}`).set(bearer(admin.token));
      await request(ctx.app).delete(`/api/v1/agents/${agent.id}`).set(bearer(admin.token));
      const [rows] = await ctx.sequelize.query('SELECT COUNT(*)::int AS n FROM agent_clients');
      expect(rows[0].n).toBe(0);
    });

    test('unknown agent or client returns 404', async () => {
      const agent = await factory.agent();
      expect(
        (await request(ctx.app).post(`/api/v1/agents/${agent.id}/clients/999`).set(bearer(admin.token)))
          .status,
      ).toBe(404);
      expect((await request(ctx.app).get('/api/v1/agents/999/clients').set(bearer(admin.token))).status).toBe(
        404,
      );
    });
  });
});
