'use strict';

require('dotenv').config({ quiet: true });

const { loadConfig } = require('./config');
const { createLogger } = require('./utils/logger');
const { createSequelize } = require('./db/postgres');
const { connectMongo, disconnectMongo } = require('./db/mongo');
const { createContainer } = require('./container');
const { createApp } = require('./app');
const { registerGracefulShutdown } = require('./utils/gracefulShutdown');

/** Entry point: load config -> connect backing services -> start HTTP server. */
async function main() {
  const config = loadConfig();
  const logger = createLogger(config.log);
  const lifecycle = { shuttingDown: false };

  const sequelize = createSequelize(config.postgres, logger);
  await sequelize.authenticate();
  logger.info('PostgreSQL connected');

  const mongoConnection = await connectMongo(config.mongo.uri, logger);

  const container = createContainer({ config, logger, sequelize, mongoConnection, lifecycle });
  const app = createApp(container);

  const server = app.listen(config.port, () => {
    logger.info({ port: config.port, env: config.env }, 'HTTP server listening');
  });

  registerGracefulShutdown({
    server,
    logger,
    lifecycle,
    timeoutMs: config.shutdownTimeoutMs,
    cleanup: async () => {
      await sequelize.close();
      logger.info('PostgreSQL connection pool closed');
      await disconnectMongo();
      logger.info('MongoDB connection closed');
    },
  });
}

main().catch((error) => {
  // The logger may not exist yet (e.g. invalid configuration), so fall back to stderr.
  console.error(JSON.stringify({ level: 'fatal', msg: 'Failed to start application', error: error.message }));
  process.exit(1);
});
