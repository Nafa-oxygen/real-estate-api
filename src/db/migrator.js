'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Umzug, SequelizeStorage } = require('umzug');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

/**
 * Versioned schema migrations (Umzug + Sequelize QueryInterface).
 * Applied migrations are recorded in the "schema_migrations" table, so every
 * environment (local, test, production) gets exactly the same schema.
 */
function createMigrator(sequelize, logger) {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.js'))
    .sort();

  return new Umzug({
    migrations: files.map((file) => {
      const migration = require(path.join(MIGRATIONS_DIR, file));
      return {
        name: file,
        up: ({ context }) => migration.up(context),
        down: ({ context }) => migration.down(context),
      };
    }),
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize, tableName: 'schema_migrations' }),
    logger: logger
      ? {
          info: (message) => logger.info(message, 'migration'),
          warn: (message) => logger.warn(message, 'migration'),
          error: (message) => logger.error(message, 'migration'),
          debug: (message) => logger.debug(message, 'migration'),
        }
      : undefined,
  });
}

module.exports = { createMigrator };
