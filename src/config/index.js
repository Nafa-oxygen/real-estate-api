'use strict';

const Joi = require('joi');

/**
 * Twelve-Factor App, factor III (Config): every setting comes from environment
 * variables. The schema below documents each variable, applies safe defaults and
 * fails fast on start-up when something required is missing or malformed.
 */
const envSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().port().default(3000),
  TRUST_PROXY: Joi.number().integer().min(0).default(0),

  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .required(),
  DATABASE_SSL: Joi.boolean().default(false),
  DB_POOL_MAX: Joi.number().integer().min(1).max(100).default(10),
  DB_LOG_SQL: Joi.boolean().default(false),

  // Not Joi.uri(): a standard MongoDB connection string may list several hosts
  // ("mongodb://h1:27017,h2:27017,h3:27017/db"), which is not a valid RFC 3986 URI.
  MONGODB_URI: Joi.string()
    .pattern(/^mongodb(\+srv)?:\/\/\S+$/)
    .required()
    .messages({ 'string.pattern.base': '"MONGODB_URI" must start with mongodb:// or mongodb+srv://' }),

  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().default('1h'),
  BCRYPT_SALT_ROUNDS: Joi.number().integer().min(4).max(15).default(10),

  CORS_ORIGIN: Joi.string().default('*'),
  RATE_LIMIT_WINDOW_MS: Joi.number()
    .integer()
    .min(1000)
    .default(15 * 60 * 1000),
  RATE_LIMIT_MAX: Joi.number().integer().min(1).default(300),
  AUTH_RATE_LIMIT_MAX: Joi.number().integer().min(1).default(20),

  LOG_LEVEL: Joi.string().valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent').default('info'),
  LOG_PRETTY: Joi.boolean().default(false),

  SHUTDOWN_TIMEOUT_MS: Joi.number().integer().min(1000).default(10000),
}).unknown(true);

function parseCorsOrigin(value) {
  if (value === '*') return '*';
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * Builds an immutable configuration object from environment variables.
 * @param {NodeJS.ProcessEnv} env - defaults to process.env; tests pass their own object.
 */
function loadConfig(env = process.env) {
  const { value, error } = envSchema.validate(env, { abortEarly: false, convert: true });
  if (error) {
    const problems = error.details.map((detail) => detail.message).join('; ');
    throw new Error(`Invalid environment configuration: ${problems}`);
  }

  const isProduction = value.NODE_ENV === 'production';
  const sslInUrl = /sslmode=(require|verify-ca|verify-full)/i.test(value.DATABASE_URL);

  return Object.freeze({
    env: value.NODE_ENV,
    isProduction,
    isTest: value.NODE_ENV === 'test',
    port: value.PORT,
    trustProxy: value.TRUST_PROXY,
    postgres: Object.freeze({
      url: value.DATABASE_URL,
      ssl: value.DATABASE_SSL || sslInUrl,
      poolMax: value.DB_POOL_MAX,
      logSql: value.DB_LOG_SQL,
    }),
    mongo: Object.freeze({ uri: value.MONGODB_URI }),
    auth: Object.freeze({
      jwtSecret: value.JWT_SECRET,
      jwtExpiresIn: value.JWT_EXPIRES_IN,
      jwtIssuer: 'real-estate-api',
      bcryptSaltRounds: value.BCRYPT_SALT_ROUNDS,
    }),
    http: Object.freeze({
      corsOrigin: parseCorsOrigin(value.CORS_ORIGIN),
      rateLimitWindowMs: value.RATE_LIMIT_WINDOW_MS,
      rateLimitMax: value.RATE_LIMIT_MAX,
      authRateLimitMax: value.AUTH_RATE_LIMIT_MAX,
      bodyLimit: '100kb',
    }),
    log: Object.freeze({ level: value.LOG_LEVEL, pretty: value.LOG_PRETTY }),
    shutdownTimeoutMs: value.SHUTDOWN_TIMEOUT_MS,
  });
}

module.exports = { loadConfig };
