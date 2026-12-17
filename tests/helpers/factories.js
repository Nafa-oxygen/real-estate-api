'use strict';

const request = require('supertest');

let counter = 0;
const next = () => {
  counter += 1;
  return counter;
};

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days, hour = 10) => {
  const date = new Date(Date.now() + days * DAY);
  date.setUTCHours(hour, 0, 0, 0);
  return date.toISOString();
};
const dateOnlyInDays = (days) => inDays(days).slice(0, 10);

/** Creates a user directly through the repository and returns it with a valid JWT. */
async function createUser(ctx, { role = 'user', password = 'Password123', email } = {}) {
  const { userRepository } = ctx.container.repositories;
  const passwordHash = await ctx.container.passwordHasher.hash(password);
  const user = await userRepository.create({
    name: `${role} user`,
    email: email || `${role}${next()}@test.uz`,
    passwordHash,
    role,
  });
  return { user, password, token: ctx.container.tokenService.sign(user) };
}

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

function agentPayload(overrides = {}) {
  const n = next();
  return {
    firstName: 'Aziz',
    lastName: `Karimov${n}`,
    email: `agent${n}@test.uz`,
    phone: '+998901234567',
    licenseNumber: `RE-${10000 + n}`,
    commissionRate: 3,
    ...overrides,
  };
}

function clientPayload(overrides = {}) {
  const n = next();
  return {
    firstName: 'Madina',
    lastName: `Saidova${n}`,
    email: `client${n}@test.uz`,
    phone: '+998935556677',
    type: 'buyer',
    budgetMin: 50000,
    budgetMax: 150000,
    ...overrides,
  };
}

function propertyPayload(listingAgentId, overrides = {}) {
  return {
    title: 'Bright apartment in Yunusabad',
    description: 'Renovated apartment close to the metro',
    propertyType: 'apartment',
    listingType: 'sale',
    price: 90000,
    area: 80,
    rooms: 3,
    floor: 4,
    address: { city: 'Tashkent', district: 'Yunusabad', street: 'Amir Temur 1' },
    amenities: ['balcony', 'parking'],
    listingAgentId,
    ...overrides,
  };
}

/** Creates records through the HTTP API (as an administrator). */
function apiFactory(app, adminToken) {
  const post = async (url, body) => {
    const res = await request(app).post(url).set(bearer(adminToken)).send(body);
    if (res.status !== 201) {
      throw new Error(`Factory POST ${url} failed: ${res.status} ${JSON.stringify(res.body)}`);
    }
    return res.body.data;
  };
  return {
    agent: (overrides) => post('/api/v1/agents', agentPayload(overrides)),
    client: (overrides) => post('/api/v1/clients', clientPayload(overrides)),
    property: (agentId, overrides) => post('/api/v1/properties', propertyPayload(agentId, overrides)),
    contract: (body) => post('/api/v1/contracts', body),
    viewing: (body) => post('/api/v1/viewings', body),
  };
}

module.exports = {
  createUser,
  bearer,
  agentPayload,
  clientPayload,
  propertyPayload,
  apiFactory,
  inDays,
  dateOnlyInDays,
};
