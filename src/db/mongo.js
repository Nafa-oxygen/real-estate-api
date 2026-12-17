'use strict';

const mongoose = require('mongoose');

// Reject query filters on fields that are not declared in a schema.
mongoose.set('strictQuery', true);

async function connectMongo(uri, logger) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 10 });
  if (logger) logger.info('MongoDB connected');
  return mongoose.connection;
}

async function disconnectMongo() {
  await mongoose.disconnect();
}

module.exports = { mongoose, connectMongo, disconnectMongo };
