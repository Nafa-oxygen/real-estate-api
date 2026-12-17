'use strict';

const { loadConfig } = require('../../../src/config');

const validEnv = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/real_estate',
  MONGODB_URI: 'mongodb://localhost:27017/real_estate',
  JWT_SECRET: 'a-very-long-secret-key-for-jwt-signing-123',
};

describe('loadConfig', () => {
  test('applies defaults', () => {
    const config = loadConfig(validEnv);
    expect(config.env).toBe('development');
    expect(config.port).toBe(3000);
    expect(config.auth.jwtExpiresIn).toBe('1h');
    expect(config.postgres.ssl).toBe(false);
    expect(config.http.corsOrigin).toBe('*');
    expect(Object.isFrozen(config)).toBe(true);
  });

  test('parses values and detects SSL from the connection string', () => {
    const config = loadConfig({
      ...validEnv,
      NODE_ENV: 'production',
      PORT: '8080',
      DATABASE_URL: 'postgresql://u:p@ep-cool.neon.tech/db?sslmode=require',
      CORS_ORIGIN: 'https://a.com, https://b.com',
    });
    expect(config.isProduction).toBe(true);
    expect(config.port).toBe(8080);
    expect(config.postgres.ssl).toBe(true);
    expect(config.http.corsOrigin).toEqual(['https://a.com', 'https://b.com']);
  });

  test('accepts SRV and multi-host MongoDB connection strings', () => {
    const srv = 'mongodb+srv://user:pass@cluster0.abcde.mongodb.net/real_estate?retryWrites=true';
    const multiHost =
      'mongodb://user:pass@h0.mongodb.net:27017,h1.mongodb.net:27017,h2.mongodb.net:27017/real_estate' +
      '?authSource=admin&replicaSet=atlas-x-shard-0&tls=true';
    expect(loadConfig({ ...validEnv, MONGODB_URI: srv }).mongo.uri).toBe(srv);
    expect(loadConfig({ ...validEnv, MONGODB_URI: multiHost }).mongo.uri).toBe(multiHost);
  });

  test('fails fast with a clear message when required variables are missing', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL.*required/);
    expect(() => loadConfig({ ...validEnv, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    expect(() => loadConfig({ ...validEnv, MONGODB_URI: 'http://wrong' })).toThrow(/MONGODB_URI/);
  });
});
