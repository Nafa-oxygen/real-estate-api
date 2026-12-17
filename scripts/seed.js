'use strict';

/**
 * Seeds the databases with an administrator and demo data.
 *   ADMIN_EMAIL / ADMIN_PASSWORD (required) - the administrator account
 * Safe to run more than once: existing records are skipped.
 * Demo data goes through the services, so every business rule is applied.
 */
require('dotenv').config({ quiet: true });

const { loadConfig } = require('../src/config');
const { createLogger } = require('../src/utils/logger');
const { createSequelize } = require('../src/db/postgres');
const { connectMongo, disconnectMongo } = require('../src/db/mongo');
const { createContainer } = require('../src/container');

const DAY = 24 * 60 * 60 * 1000;

function futureDate(daysAhead, hour) {
  const date = new Date(Date.now() + daysAhead * DAY);
  date.setUTCHours(hour, 0, 0, 0);
  return date;
}

async function ensureUser(container, { name, email, password, role }) {
  const { userRepository } = container.repositories;
  const existing = await userRepository.findByEmail(email);
  if (existing) return existing;
  const passwordHash = await container.passwordHasher.hash(password);
  return userRepository.create({ name, email, passwordHash, role });
}

async function seedDemoData(container, logger) {
  const { propertyRepository } = container.repositories;
  const { agentService, clientService, propertyService, viewingService, contractService } =
    container.services;

  const existing = await propertyRepository.findPage({ filters: {}, sort: {}, page: 1, limit: 1 });
  if (existing.total > 0) {
    logger.info('Demo data already present - skipping');
    return;
  }

  const agents = [];
  for (const data of [
    {
      firstName: 'Aziz',
      lastName: 'Karimov',
      email: 'aziz.karimov@realestate.uz',
      phone: '+998901112233',
      licenseNumber: 'RE-10001',
      commissionRate: 3.5,
    },
    {
      firstName: 'Dilnoza',
      lastName: 'Rakhimova',
      email: 'dilnoza.rakhimova@realestate.uz',
      phone: '+998902223344',
      licenseNumber: 'RE-10002',
      commissionRate: 2.5,
    },
    {
      firstName: 'Timur',
      lastName: 'Usmanov',
      email: 'timur.usmanov@realestate.uz',
      phone: '+998903334455',
      licenseNumber: 'RE-10003',
      commissionRate: 4,
    },
  ]) {
    agents.push(await agentService.create(data));
  }

  const clients = [];
  for (const data of [
    {
      firstName: 'Madina',
      lastName: 'Saidova',
      email: 'madina.saidova@mail.uz',
      phone: '+998935556677',
      type: 'buyer',
      budgetMin: 60000,
      budgetMax: 120000,
    },
    {
      firstName: 'Rustam',
      lastName: 'Aliev',
      email: 'rustam.aliev@mail.uz',
      phone: '+998936667788',
      type: 'tenant',
      budgetMin: 300,
      budgetMax: 900,
    },
    { firstName: 'Kamola', lastName: 'Yusupova', email: 'kamola.yusupova@mail.uz', type: 'seller' },
    { firstName: 'Bekzod', lastName: 'Ergashev', email: 'bekzod.ergashev@mail.uz', type: 'landlord' },
  ]) {
    clients.push(await clientService.create(data));
  }

  const admin = { id: undefined };
  const properties = [];
  for (const data of [
    {
      title: 'Bright 3-room apartment in Yunusabad',
      description: 'Renovated apartment near the metro, south-facing windows, quiet courtyard.',
      propertyType: 'apartment',
      listingType: 'sale',
      price: 95000,
      area: 82,
      rooms: 3,
      floor: 5,
      yearBuilt: 2015,
      address: { city: 'Tashkent', district: 'Yunusabad', street: 'Amir Temur Avenue 108' },
      location: { type: 'Point', coordinates: [69.2849, 41.3645] },
      amenities: ['balcony', 'parking', 'elevator'],
      attributes: { ceilingHeight: 2.9, heating: 'central' },
      listingAgentId: agents[0].id,
    },
    {
      title: 'Cozy studio for rent in Chilanzar',
      description: 'Furnished studio, 5 minutes to the metro station.',
      propertyType: 'apartment',
      listingType: 'rent',
      price: 450,
      area: 34,
      rooms: 1,
      floor: 3,
      address: { city: 'Tashkent', district: 'Chilanzar', street: 'Bunyodkor Avenue 21' },
      amenities: ['furnished', 'air conditioning'],
      listingAgentId: agents[1].id,
    },
    {
      title: 'Family house with garden in Mirzo Ulugbek',
      description: 'Two-storey house with a garden, garage and summer kitchen.',
      propertyType: 'house',
      listingType: 'sale',
      price: 240000,
      area: 210,
      rooms: 6,
      yearBuilt: 2008,
      address: { city: 'Tashkent', district: 'Mirzo Ulugbek', street: 'Buyuk Ipak Yuli 77' },
      amenities: ['garden', 'garage'],
      attributes: { landArea: 600, floors: 2 },
      listingAgentId: agents[2].id,
    },
    {
      title: 'Office space in Shaykhantahur business center',
      description: 'Open-plan office, 24/7 security, conference room access.',
      propertyType: 'commercial',
      listingType: 'rent',
      price: 1800,
      area: 120,
      rooms: 4,
      floor: 9,
      address: { city: 'Tashkent', district: 'Shaykhantahur', street: 'Navoi Street 30' },
      amenities: ['security', 'parking'],
      attributes: { zoning: 'office', ceilingHeight: 3.2 },
      listingAgentId: agents[0].id,
    },
    {
      title: 'Land plot for construction near Samarkand',
      description: 'Flat plot with road access and utilities nearby.',
      propertyType: 'land',
      listingType: 'sale',
      price: 35000,
      area: 1200,
      address: { city: 'Samarkand', district: 'Pastdargom', street: 'Registon Road 5' },
      attributes: { zoning: 'residential', utilities: ['electricity', 'water'] },
      listingAgentId: agents[1].id,
    },
    {
      title: 'Modern 2-room apartment in Yakkasaray',
      description: 'New building, closed territory, underground parking.',
      propertyType: 'apartment',
      listingType: 'rent',
      price: 700,
      area: 64,
      rooms: 2,
      floor: 7,
      yearBuilt: 2021,
      address: { city: 'Tashkent', district: 'Yakkasaray', street: 'Shota Rustaveli Street 45' },
      amenities: ['parking', 'elevator', 'balcony'],
      listingAgentId: agents[2].id,
    },
  ]) {
    properties.push(await propertyService.create(data, admin));
  }

  await viewingService.create({
    propertyId: properties[0].id,
    clientId: clients[0].id,
    agentId: agents[0].id,
    scheduledAt: futureDate(2, 10),
    notes: 'Client prefers morning visits',
  });
  await viewingService.create({
    propertyId: properties[1].id,
    clientId: clients[1].id,
    agentId: agents[1].id,
    scheduledAt: futureDate(3, 15),
  });

  const startDate = futureDate(7, 0).toISOString().slice(0, 10);
  const endDate = futureDate(372, 0).toISOString().slice(0, 10);
  await contractService.create({
    propertyId: properties[5].id,
    agentId: agents[2].id,
    clientId: clients[1].id,
    type: 'rent',
    price: 700,
    startDate,
    endDate,
    notes: 'One-year lease, deposit = one month',
  });

  logger.info(
    {
      agents: agents.length,
      clients: clients.length,
      properties: properties.length,
      viewings: 2,
      contracts: 1,
    },
    'Demo data created',
  );
}

async function run() {
  const config = loadConfig();
  const logger = createLogger(config.log);
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME = 'Administrator' } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD)
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set to run the seed');

  const sequelize = createSequelize(config.postgres, logger);
  const mongoConnection = await connectMongo(config.mongo.uri, logger);
  const container = createContainer({ config, logger, sequelize, mongoConnection });

  try {
    const admin = await ensureUser(container, {
      name: ADMIN_NAME,
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      role: 'admin',
    });
    logger.info({ email: admin.email }, 'Administrator account ready');
    await ensureUser(container, {
      name: 'Demo User',
      email: 'demo.user@realestate.uz',
      password: 'DemoUser123',
      role: 'user',
    });
    logger.info({ email: 'demo.user@realestate.uz' }, 'Demo user account ready');
    await seedDemoData(container, logger);
  } finally {
    await sequelize.close();
    await disconnectMongo();
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
