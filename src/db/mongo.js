'use strict';

const os = require('node:os');
const mongoose = require('mongoose');

// Reject query filters on fields that are not declared in a schema.
mongoose.set('strictQuery', true);

async function connectMongo(uri, logger) {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 10,
    // The driver normally loads "os" with a dynamic import(), which is not available in some
    // sandboxes (e.g. Jest's VM). Without it the handshake metadata is empty and the server
    // rejects the connection, so the module is passed explicitly.
    runtimeAdapters: { os },
  });
  if (logger) logger.info('MongoDB connected');
  return mongoose.connection;
}

async function disconnectMongo() {
  await mongoose.disconnect();
}

module.exports = { mongoose, connectMongo, disconnectMongo };
