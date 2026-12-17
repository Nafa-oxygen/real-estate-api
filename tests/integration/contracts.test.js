'use strict';

const request = require('supertest');
const { createTestContext } = require('../helpers/context');
const { createUser, bearer, apiFactory, dateOnlyInDays } = require('../helpers/factories');

describe('Contracts API (PostgreSQL transactions + MongoDB property status)', () => {
  let ctx;
  let admin;
  let user;
  let factory;
  let agent;
  let client;
  let saleProperty;
  let rentProperty;

  const contractsCount = async () => {
    const [rows] = await ctx.sequelize.query('SELECT COUNT(*)::int AS n FROM contracts');
    return rows[0].n;
  };
  const linksCount = async () => {
    const [rows] = await ctx.sequelize.query('SELECT COUNT(*)::int AS n FROM agent_clients');
    return rows[0].n;
  };
  const propertyStatus = async (id) => (await ctx.container.models.Property.findById(id)).status;
  const saleBody = () => ({
    propertyId: saleProperty.id,
    agentId: agent.id,
    clientId: client.id,
    type: 'sale',
    price: 100000,
    startDate: dateOnlyInDays(10),
    notes: 'Mortgage approved',
  });

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(async () => {
    await ctx.reset();
    admin = await createUser(ctx, { role: 'admin' });
    user = await createUser(ctx, { role: 'user' });
    factory = apiFactory(ctx.app, admin.token);
    agent = await factory.agent({ commissionRate: 2.5 });
    client = await factory.client();
    saleProperty = await factory.property(agent.id, { listingType: 'sale', price: 100000 });
    rentProperty = await factory.property(agent.id, {
      listingType: 'rent',
      price: 600,
      title: 'Apartment for rent',
    });
  });
  afterAll(() => ctx.close());

  test('creating a contract: draft + commission + agent-client link + property reserved', async () => {
    const res = await request(ctx.app).post('/api/v1/contracts').set(bearer(admin.token)).send(saleBody());

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: 'draft',
      type: 'sale',
      price: 100000,
      commissionAmount: 2500,
      agent: { id: agent.id },
      client: { id: client.id },
      property: { id: saleProperty.id, status: 'reserved', city: 'Tashkent' },
    });
    expect(await propertyStatus(saleProperty.id)).toBe('reserved');
    expect(await linksCount()).toBe(1);
  });

  test('transaction rollback: if MongoDB fails, no contract and no link are stored', async () => {
    const spy = jest
      .spyOn(ctx.container.repositories.propertyRepository, 'updateStatus')
      .mockRejectedValueOnce(new Error('MongoDB is unavailable'));

    const res = await request(ctx.app).post('/api/v1/contracts').set(bearer(admin.token)).send(saleBody());
    spy.mockRestore();

    expect(res.status).toBe(500);
    expect(res.body.error.message).toBe('Internal server error');
    expect(await contractsCount()).toBe(0);
    expect(await linksCount()).toBe(0);
    expect(await propertyStatus(saleProperty.id)).toBe('available');
  });

  test('a property cannot get a second open contract', async () => {
    await factory.contract(saleBody());
    const res = await request(ctx.app).post('/api/v1/contracts').set(bearer(admin.token)).send(saleBody());
    expect(res.status).toBe(409);
    expect(await contractsCount()).toBe(1);
  });

  test('the database itself enforces one open contract per property (partial unique index)', async () => {
    await factory.contract(saleBody());
    await expect(
      ctx.container.models.Contract.create({ ...saleBody(), status: 'draft', commissionAmount: 0 }),
    ).rejects.toMatchObject({ name: 'SequelizeUniqueConstraintError' });
  });

  test('business rules: type must match listing; rent needs endDate after startDate', async () => {
    const mismatch = await request(ctx.app)
      .post('/api/v1/contracts')
      .set(bearer(admin.token))
      .send({ ...saleBody(), propertyId: rentProperty.id });
    expect(mismatch.status).toBe(422);

    const rent = { ...saleBody(), propertyId: rentProperty.id, type: 'rent', price: 600 };
    expect(
      (await request(ctx.app).post('/api/v1/contracts').set(bearer(admin.token)).send(rent)).status,
    ).toBe(422);
    const backwards = { ...rent, startDate: dateOnlyInDays(30), endDate: dateOnlyInDays(5) };
    expect(
      (await request(ctx.app).post('/api/v1/contracts').set(bearer(admin.token)).send(backwards)).status,
    ).toBe(422);
    const valid = { ...rent, endDate: dateOnlyInDays(375) };
    expect(
      (await request(ctx.app).post('/api/v1/contracts').set(bearer(admin.token)).send(valid)).status,
    ).toBe(201);
  });

  test('unknown agent, client or property returns 404; inactive agents get 422', async () => {
    const send = (body) => request(ctx.app).post('/api/v1/contracts').set(bearer(admin.token)).send(body);
    expect((await send({ ...saleBody(), agentId: 999 })).status).toBe(404);
    expect((await send({ ...saleBody(), clientId: 999 })).status).toBe(404);
    expect((await send({ ...saleBody(), propertyId: '64b7f0c2a1b2c3d4e5f60718' })).status).toBe(404);

    await request(ctx.app)
      .patch(`/api/v1/agents/${agent.id}`)
      .set(bearer(admin.token))
      .send({ isActive: false });
    expect((await send(saleBody())).status).toBe(422);
    expect(await propertyStatus(saleProperty.id)).toBe('available');
  });

  test('sale lifecycle: sign -> property sold, deals +1; complete keeps it sold', async () => {
    const contract = await factory.contract(saleBody());

    const signed = await request(ctx.app)
      .post(`/api/v1/contracts/${contract.id}/sign`)
      .set(bearer(admin.token));
    expect(signed.status).toBe(200);
    expect(signed.body.data.status).toBe('active');
    expect(signed.body.data.signedAt).toBeTruthy();
    expect(await propertyStatus(saleProperty.id)).toBe('sold');
    expect((await request(ctx.app).get(`/api/v1/agents/${agent.id}`)).body.data.dealsClosed).toBe(1);

    const again = await request(ctx.app)
      .post(`/api/v1/contracts/${contract.id}/sign`)
      .set(bearer(admin.token));
    expect(again.status).toBe(409);

    const completed = await request(ctx.app)
      .post(`/api/v1/contracts/${contract.id}/complete`)
      .set(bearer(admin.token));
    expect(completed.body.data.status).toBe('completed');
    expect(await propertyStatus(saleProperty.id)).toBe('sold');
  });

  test('rent lifecycle: sign -> rented; complete -> available again', async () => {
    const contract = await factory.contract({
      propertyId: rentProperty.id,
      agentId: agent.id,
      clientId: client.id,
      type: 'rent',
      price: 600,
      startDate: dateOnlyInDays(1),
      endDate: dateOnlyInDays(366),
    });
    await request(ctx.app).post(`/api/v1/contracts/${contract.id}/sign`).set(bearer(admin.token));
    expect(await propertyStatus(rentProperty.id)).toBe('rented');
    await request(ctx.app).post(`/api/v1/contracts/${contract.id}/complete`).set(bearer(admin.token));
    expect(await propertyStatus(rentProperty.id)).toBe('available');
  });

  test('cancelling an active contract frees the property and reverts the deal counter', async () => {
    const contract = await factory.contract(saleBody());
    await request(ctx.app).post(`/api/v1/contracts/${contract.id}/sign`).set(bearer(admin.token));
    const cancelled = await request(ctx.app)
      .post(`/api/v1/contracts/${contract.id}/cancel`)
      .set(bearer(admin.token));
    expect(cancelled.body.data.status).toBe('cancelled');
    expect(await propertyStatus(saleProperty.id)).toBe('available');
    expect((await request(ctx.app).get(`/api/v1/agents/${agent.id}`)).body.data.dealsClosed).toBe(0);
  });

  test('only drafts can be edited; price change recalculates commission', async () => {
    const contract = await factory.contract(saleBody());
    const edited = await request(ctx.app)
      .patch(`/api/v1/contracts/${contract.id}`)
      .set(bearer(admin.token))
      .send({ price: 120000, notes: 'Negotiated' });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ price: 120000, commissionAmount: 3000, notes: 'Negotiated' });

    await request(ctx.app).post(`/api/v1/contracts/${contract.id}/sign`).set(bearer(admin.token));
    const locked = await request(ctx.app)
      .patch(`/api/v1/contracts/${contract.id}`)
      .set(bearer(admin.token))
      .send({ price: 1 });
    expect(locked.status).toBe(409);
  });

  test('deleting: drafts release the property, active contracts cannot be deleted', async () => {
    const draft = await factory.contract(saleBody());
    expect(
      (await request(ctx.app).delete(`/api/v1/contracts/${draft.id}`).set(bearer(admin.token))).status,
    ).toBe(204);
    expect(await propertyStatus(saleProperty.id)).toBe('available');

    const active = await factory.contract(saleBody());
    await request(ctx.app).post(`/api/v1/contracts/${active.id}/sign`).set(bearer(admin.token));
    expect(
      (await request(ctx.app).delete(`/api/v1/contracts/${active.id}`).set(bearer(admin.token))).status,
    ).toBe(409);
  });

  test('agents and clients with contracts cannot be deleted (history is kept)', async () => {
    await factory.contract(saleBody());
    expect(
      (await request(ctx.app).delete(`/api/v1/agents/${agent.id}`).set(bearer(admin.token))).status,
    ).toBe(409);
    expect(
      (await request(ctx.app).delete(`/api/v1/clients/${client.id}`).set(bearer(admin.token))).status,
    ).toBe(409);
  });

  test('users can read contracts but not create them', async () => {
    const contract = await factory.contract(saleBody());
    expect(
      (await request(ctx.app).post('/api/v1/contracts').set(bearer(user.token)).send(saleBody())).status,
    ).toBe(403);
    expect((await request(ctx.app).get('/api/v1/contracts')).status).toBe(401);

    const one = await request(ctx.app).get(`/api/v1/contracts/${contract.id}`).set(bearer(user.token));
    expect(one.status).toBe(200);
    expect(one.body.data.property.title).toBe(saleProperty.title);
    expect((await request(ctx.app).get('/api/v1/contracts/999').set(bearer(user.token))).status).toBe(404);
  });

  test('list supports filters, sorting and pagination', async () => {
    await factory.contract(saleBody());
    await factory.contract({
      propertyId: rentProperty.id,
      agentId: agent.id,
      clientId: client.id,
      type: 'rent',
      price: 600,
      startDate: dateOnlyInDays(3),
      endDate: dateOnlyInDays(200),
      notes: 'Pets allowed',
    });
    const get = (query) => request(ctx.app).get(`/api/v1/contracts?${query}`).set(bearer(user.token));

    expect((await get('type=rent')).body.meta.total).toBe(1);
    expect((await get('minPrice=1000')).body.meta.total).toBe(1);
    expect((await get(`propertyId=${saleProperty.id}`)).body.meta.total).toBe(1);
    expect((await get(`agentId=${agent.id}&status=draft`)).body.meta.total).toBe(2);
    expect((await get('q=pets')).body.meta.total).toBe(1);
    expect((await get(`startFrom=${dateOnlyInDays(5)}`)).body.meta.total).toBe(1);
    const sorted = await get('sort=price&limit=1&page=2');
    expect(sorted.body.data[0].price).toBe(100000);
    expect(sorted.body.meta.totalPages).toBe(2);
  });
});
