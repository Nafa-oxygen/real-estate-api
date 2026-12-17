'use strict';

/**
 * One-off admin process (Twelve-Factor, factor XII):
 *   node scripts/migrate.js up      - apply pending PostgreSQL migrations + sync MongoDB indexes
 *   node scripts/migrate.js down    - revert the last PostgreSQL migration
 *   node scripts/migrate.js status  - list executed / pending migrations
 */
require('dotenv').config({ quiet: true });

const { loadConfig } = require('../src/config');
const { createLogger } = require('../src/utils/logger');
const { createSequelize } = require('../src/db/postgres');
const { connectMongo, disconnectMongo } = require('../src/db/mongo');
const { createMigrator } = require('../src/db/migrator');
const { Property } = require('../src/models/mongo/property.model');
const { Viewing } = require('../src/models/mongo/viewing.model');

async function run(command = 'up') {
  const config = loadConfig();
  const logger = createLogger(config.log);
  const sequelize = createSequelize(config.postgres, logger);
  const migrator = createMigrator(sequelize, logger);

  try {
    if (command === 'up') {
      const applied = await migrator.up();
      logger.info({ applied: applied.map((m) => m.name) }, 'PostgreSQL migrations applied');
      await connectMongo(config.mongo.uri, logger);
      await Promise.all([Property.syncIndexes(), Viewing.syncIndexes()]);
      logger.info('MongoDB indexes synchronised');
    } else if (command === 'down') {
      const reverted = await migrator.down();
      logger.info({ reverted: reverted.map((m) => m.name) }, 'PostgreSQL migration reverted');
    } else if (command === 'status') {
      const executed = await migrator.executed();
      const pending = await migrator.pending();
      logger.info(
        { executed: executed.map((m) => m.name), pending: pending.map((m) => m.name) },
        'Migration status',
      );
    } else {
      throw new Error(`Unknown command "${command}". Use up, down or status.`);
    }
  } finally {
    await sequelize.close();
    await disconnectMongo();
  }
}

run(process.argv[2]).catch((error) => {
  console.error(error);
  process.exit(1);
});
