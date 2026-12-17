'use strict';

const pino = require('pino');

/**
 * Structured JSON logger (Twelve-Factor, factor XI: logs are an event stream
 * written to stdout). Sensitive values are redacted before they are written.
 */
function createLogger({ level = 'info', pretty = false } = {}) {
  return pino({
    level,
    base: { service: 'real-estate-api' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'password',
        'passwordHash',
        '*.password',
        '*.passwordHash',
      ],
      censor: '[REDACTED]',
    },
    transport: pretty
      ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:standard' } }
      : undefined,
  });
}

module.exports = { createLogger };
