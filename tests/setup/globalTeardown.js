'use strict';

module.exports = async function globalTeardown() {
  const handles = globalThis.__TEST_DATABASES__ || {};
  if (handles.mongo) await handles.mongo.stop();
  if (handles.pgServer) await handles.pgServer.stop();
  if (handles.pglite) await handles.pglite.close();
};
