'use strict';

/**
 * Starts throw-away databases ONCE for the integration test run:
 *  - PostgreSQL: PGlite (real PostgreSQL compiled to WebAssembly) exposed over a
 *    local TCP socket, so Sequelize/pg talk to it exactly like to a normal server;
 *  - MongoDB: mongodb-memory-server (a real mongod binary in a temp folder).
 * Nothing has to be installed on the machine. To use your own servers instead,
 * set TEST_DATABASE_URL and/or TEST_MONGODB_URI before running the tests.
 */
const { Sequelize } = require('sequelize');
const { createMigrator } = require('../../src/db/migrator');

module.exports = async function globalSetup() {
  const handles = {};

  if (!process.env.TEST_DATABASE_URL) {
    // pglite-socket uses the global CustomEvent, which Node.js only provides from v19.
    if (typeof globalThis.CustomEvent === 'undefined') {
      globalThis.CustomEvent = class CustomEvent extends Event {
        constructor(type, options = {}) {
          super(type, options);
          this.detail = options.detail ?? null;
        }
      };
    }
    const { PGlite } = require('@electric-sql/pglite');
    const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');
    handles.pglite = await PGlite.create();
    handles.pgServer = new PGLiteSocketServer({
      db: handles.pglite,
      port: 0,
      host: '127.0.0.1',
      maxConnections: 20,
    });
    await handles.pgServer.start();
    process.env.TEST_DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${handles.pgServer.port}/postgres`;
  }

  if (!process.env.TEST_MONGODB_URI) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    handles.mongo = await MongoMemoryServer.create();
    process.env.TEST_MONGODB_URI = handles.mongo.getUri('real_estate_test');
  }

  // Apply the same migrations that production uses.
  const sequelize = new Sequelize(process.env.TEST_DATABASE_URL, { logging: false });
  await createMigrator(sequelize).up();
  await sequelize.close();

  globalThis.__TEST_DATABASES__ = handles;
};
