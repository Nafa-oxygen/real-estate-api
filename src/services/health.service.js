'use strict';

const { version } = require('../../package.json');

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Liveness (is the process up?) and readiness (can it serve traffic?) checks. */
class HealthService {
  constructor({ sequelize, mongoConnection, lifecycle = { shuttingDown: false }, timeoutMs = 3000 }) {
    this.sequelize = sequelize;
    this.mongoConnection = mongoConnection;
    this.lifecycle = lifecycle;
    this.timeoutMs = timeoutMs;
  }

  liveness() {
    return {
      status: 'ok',
      version,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async readiness() {
    const [postgres, mongodb] = await Promise.all([
      this.check(() => this.sequelize.query('SELECT 1')),
      this.check(async () => {
        if (this.mongoConnection.readyState !== 1) throw new Error('Not connected');
        await this.mongoConnection.db.admin().ping();
      }),
    ]);
    const healthy = postgres.status === 'up' && mongodb.status === 'up' && !this.lifecycle.shuttingDown;
    return {
      ...this.liveness(),
      status: healthy ? 'ok' : 'error',
      shuttingDown: this.lifecycle.shuttingDown,
      checks: { postgres, mongodb },
    };
  }

  async check(probe) {
    const startedAt = Date.now();
    try {
      await withTimeout(probe(), this.timeoutMs);
      return { status: 'up', latencyMs: Date.now() - startedAt };
    } catch (error) {
      return { status: 'down', error: error.message };
    }
  }
}

module.exports = { HealthService };
