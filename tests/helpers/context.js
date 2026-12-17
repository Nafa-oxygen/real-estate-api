'use strict';

const { loadConfig } = require('../../src/config');
const { createLogger } = require('../../src/utils/logger');
const { createSequelize } = require('../../src/db/postgres');
const { connectMongo, disconnectMongo } = require('../../src/db/mongo');
const { createContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

const TEST_ENV = {
  NODE_ENV: 'test',
  JWT_SECRET: 'integration-test-secret-with-at-least-32-chars',
  BCRYPT_SALT_ROUNDS: '4',
  LOG_LEVEL: 'silent',
  RATE_LIMIT_MAX: '100000',
  AUTH_RATE_LIMIT_MAX: '100000',
  DB_POOL_MAX: '5',
};

function buildTestConfig(overrides = {}) {
  return loadConfig({
    ...TEST_ENV,
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    MONGODB_URI: process.env.TEST_MONGODB_URI,
    ...overrides,
  });
}

/**
 * Builds the real application (all layers, real databases) for integration tests.
 * Call reset() before each test to start from empty tables/collections.
 */
async function createTestContext(overrides) {
  const config = buildTestConfig(overrides);
  const logger = createLogger(config.log);
  const sequelize = createSequelize(config.postgres, logger);
  const mongoConnection = await connectMongo(config.mongo.uri);
  const lifecycle = { shuttingDown: false };
  const container = createContainer({ config, logger, sequelize, mongoConnection, lifecycle });
  await Promise.all([container.models.Property.syncIndexes(), container.models.Viewing.syncIndexes()]);
  const app = createApp(container);

  return {
    app,
    config,
    container,
    sequelize,
    lifecycle,
    async reset() {
      await sequelize.query(
        'TRUNCATE TABLE contracts, agent_clients, agents, clients, users RESTART IDENTITY CASCADE',
      );
      await Promise.all([container.models.Property.deleteMany({}), container.models.Viewing.deleteMany({})]);
    },
    async close() {
      await sequelize.close();
      await disconnectMongo();
    },
  };
}

module.exports = { createTestContext, buildTestConfig, TEST_ENV };
