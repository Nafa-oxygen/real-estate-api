'use strict';

const request = require('supertest');
const { createTestContext } = require('../helpers/context');
const { createUser, bearer, apiFactory, propertyPayload, inDays } = require('../helpers/factories');

describe('Properties API (MongoDB)', () => {
  let ctx;
  let admin;
  let user;
  let factory;
  let agent;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(async () => {
    await ctx.reset();
    admin = await createUser(ctx, { role: 'admin' });
    user = await createUser(ctx, { role: 'user' });
    factory = apiFactory(ctx.app, admin.token);
    agent = await factory.agent();
  });
  afterAll(() => ctx.close());

  describe('POST /api/v1/properties', () => {
    test('admin creates a property with embedded address and price history', async () => {
      const res = await request(ctx.app)
        .post('/api/v1/properties')
        .set(bearer(admin.token))
        .send(
          propertyPayload(agent.id, {
            location: { coordinates: [69.28, 41.31] },
            attributes: { ceilingHeight: 3, heating: 'central' },
            images: [{ url: 'https://images.example.com/1.jpg', caption: 'Living room' }],
          }),
        );

      expect(res.status).toBe(201);
      expect(res.headers.location).toBe(`/api/v1/properties/${res.body.data.id}`);
      expect(res.body.data).toMatchObject({
        status: 'available',
        address: { city: 'Tashkent', district: 'Yunusabad', country: 'Uzbekistan' },
        attributes: { ceilingHeight: 3, heating: 'central' },
        listingAgentId: agent.id,
        createdBy: admin.user.id,
      });
      expect(res.body.data.priceHistory).toHaveLength(1);
      expect(res.body.data._id).toBeUndefined();
    });

    test('requires authentication (401) and the admin role (403)', async () => {
      const body = propertyPayload(agent.id);
      expect((await request(ctx.app).post('/api/v1/properties').send(body)).status).toBe(401);
      expect(
        (await request(ctx.app).post('/api/v1/properties').set(bearer(user.token)).send(body)).status,
      ).toBe(403);
    });

    test('validates the request body', async () => {
      const res = await request(ctx.app)
        .post('/api/v1/properties')
        .set(bearer(admin.token))
        .send({ title: 'Flat', propertyType: 'castle', price: -5, listingAgentId: agent.id });
      expect(res.status).toBe(400);
      const fields = res.body.error.details.map((detail) => detail.field);
      expect(fields).toEqual(
        expect.arrayContaining(['title', 'propertyType', 'price', 'listingType', 'area', 'address']),
      );
    });

    test('business rule: apartments and houses must have rooms', async () => {
      const res = await request(ctx.app)
        .post('/api/v1/properties')
        .set(bearer(admin.token))
        .send(propertyPayload(agent.id, { rooms: undefined }));
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].field).toBe('rooms');
    });

    test('business rule: status must match the listing type (schema validation)', async () => {
      const res = await request(ctx.app)
        .post('/api/v1/properties')
        .set(bearer(admin.token))
        .send(propertyPayload(agent.id, { listingType: 'rent', status: 'sold' }));
      expect(res.status).toBe(400);
      expect(res.body.error.details[0]).toMatchObject({ field: 'status' });
    });

    test('business rule: the listing agent must exist and be active', async () => {
      const missing = await request(ctx.app)
        .post('/api/v1/properties')
        .set(bearer(admin.token))
        .send(propertyPayload(9999));
      expect(missing.status).toBe(404);

      const inactive = await factory.agent({ isActive: false });
      const res = await request(ctx.app)
        .post('/api/v1/properties')
        .set(bearer(admin.token))
        .send(propertyPayload(inactive.id));
      expect(res.status).toBe(422);
    });
  });

  describe('GET /api/v1/properties', () => {
    beforeEach(async () => {
      await factory.property(agent.id, {
        title: 'Cheap studio in Chilanzar',
        price: 30000,
        area: 30,
        rooms: 1,
        address: { city: 'Tashkent', district: 'Chilanzar', street: 'A 1' },
      });
      await factory.property(agent.id, {
        title: 'Family apartment Yunusabad',
        price: 120000,
        area: 110,
        rooms: 4,
      });
      await factory.property(agent.id, {
        title: 'Luxury house with pool',
        propertyType: 'house',
        price: 400000,
        area: 300,
        rooms: 7,
        amenities: ['pool'],
      });
      await factory.property(agent.id, {
        title: 'Office for rent downtown',
        propertyType: 'commercial',
        listingType: 'rent',
        price: 1500,
        area: 90,
        rooms: 3,
        address: { city: 'Samarkand', street: 'B 2' },
      });
    });

    test('is public and paginated', async () => {
      const res = await request(ctx.app).get('/api/v1/properties?page=2&limit=3');
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta).toEqual({ page: 2, limit: 3, total: 4, totalPages: 2 });
    });

    test('filters by type, listing, city, price, rooms, area and amenity', async () => {
      const get = (query) => request(ctx.app).get(`/api/v1/properties?${query}`);
      expect((await get('listingType=rent')).body.meta.total).toBe(1);
      expect((await get('propertyType=house')).body.meta.total).toBe(1);
      expect((await get('city=samarkand')).body.meta.total).toBe(1);
      expect((await get('minPrice=50000&maxPrice=200000')).body.meta.total).toBe(1);
      expect((await get('minRooms=3&listingType=sale')).body.meta.total).toBe(2);
      expect((await get('maxArea=50')).body.meta.total).toBe(1);
      expect((await get('amenity=POOL')).body.meta.total).toBe(1);
      expect((await get(`agentId=${agent.id}&status=available`)).body.meta.total).toBe(4);
    });

    test('sorts by one or more fields', async () => {
      const asc = await request(ctx.app).get('/api/v1/properties?sort=price');
      expect(asc.body.data.map((p) => p.price)).toEqual([1500, 30000, 120000, 400000]);
      const desc = await request(ctx.app).get('/api/v1/properties?sort=-area,title');
      expect(desc.body.data[0].area).toBe(300);
    });

    test('full-text search uses the text index', async () => {
      const res = await request(ctx.app).get('/api/v1/properties?q=family');
      expect(res.status).toBe(200);
      expect(res.body.data.map((p) => p.title)).toEqual(['Family apartment Yunusabad']);
      const byDistrict = await request(ctx.app).get('/api/v1/properties?q=chilanzar');
      expect(byDistrict.body.meta.total).toBe(1);
    });

    test('rejects invalid query parameters', async () => {
      const res = await request(ctx.app).get(
        '/api/v1/properties?sort=password&limit=1000&minPrice=10&maxPrice=5',
      );
      expect(res.status).toBe(400);
      const fields = res.body.error.details.map((detail) => detail.field);
      expect(fields).toEqual(expect.arrayContaining(['sort', 'limit']));
    });

    test('rejects min > max ranges', async () => {
      const res = await request(ctx.app).get('/api/v1/properties?minPrice=10&maxPrice=5');
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].message).toBe('minPrice must be less than or equal to maxPrice');
    });
  });

  describe('GET/PATCH/DELETE /api/v1/properties/:id', () => {
    test('reads a single property; invalid ids give 400, unknown ids 404', async () => {
      const property = await factory.property(agent.id);
      expect((await request(ctx.app).get(`/api/v1/properties/${property.id}`)).body.data.title).toBe(
        property.title,
      );
      expect((await request(ctx.app).get('/api/v1/properties/123')).status).toBe(400);
      expect((await request(ctx.app).get('/api/v1/properties/64b7f0c2a1b2c3d4e5f60718')).status).toBe(404);
    });

    test('updates fields and records price changes', async () => {
      const property = await factory.property(agent.id, { price: 100000 });
      const res = await request(ctx.app)
        .patch(`/api/v1/properties/${property.id}`)
        .set(bearer(admin.token))
        .send({ price: 95000, title: 'Price reduced apartment', amenities: ['balcony'] });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        price: 95000,
        title: 'Price reduced apartment',
        amenities: ['balcony'],
      });
      expect(res.body.data.priceHistory.map((entry) => entry.price)).toEqual([100000, 95000]);
    });

    test('rejects an empty update body', async () => {
      const property = await factory.property(agent.id);
      const res = await request(ctx.app)
        .patch(`/api/v1/properties/${property.id}`)
        .set(bearer(admin.token))
        .send({});
      expect(res.status).toBe(400);
    });

    test('deletes a property together with its viewings', async () => {
      const property = await factory.property(agent.id);
      const client = await factory.client();
      await factory.viewing({
        propertyId: property.id,
        clientId: client.id,
        agentId: agent.id,
        scheduledAt: inDays(2),
      });

      const res = await request(ctx.app).delete(`/api/v1/properties/${property.id}`).set(bearer(admin.token));
      expect(res.status).toBe(204);
      expect(await ctx.container.models.Viewing.countDocuments()).toBe(0);
      expect((await request(ctx.app).get(`/api/v1/properties/${property.id}`)).status).toBe(404);
    });

    test('a property with an open contract cannot be deleted or re-priced', async () => {
      const property = await factory.property(agent.id);
      const client = await factory.client();
      await factory.contract({
        propertyId: property.id,
        agentId: agent.id,
        clientId: client.id,
        type: 'sale',
        price: 90000,
        startDate: '2027-01-10',
      });

      const del = await request(ctx.app).delete(`/api/v1/properties/${property.id}`).set(bearer(admin.token));
      expect(del.status).toBe(409);
      const patch = await request(ctx.app)
        .patch(`/api/v1/properties/${property.id}`)
        .set(bearer(admin.token))
        .send({ price: 1 });
      expect(patch.status).toBe(409);
      const description = await request(ctx.app)
        .patch(`/api/v1/properties/${property.id}`)
        .set(bearer(admin.token))
        .send({ description: 'Still editable' });
      expect(description.status).toBe(200);
    });
  });
});
