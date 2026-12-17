'use strict';

const helmet = require('helmet');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const { AppError } = require('../utils/errors');

function rateLimitHandler(req, res, next) {
  next(
    new AppError('Too many requests, please try again later', { statusCode: 429, code: 'TOO_MANY_REQUESTS' }),
  );
}

/** Security headers, CORS and rate limiting. */
function createSecurityMiddleware(httpConfig) {
  return {
    helmet: helmet(),
    cors: cors({
      origin: httpConfig.corsOrigin,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
    }),
    apiLimiter: rateLimit({
      windowMs: httpConfig.rateLimitWindowMs,
      limit: httpConfig.rateLimitMax,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: rateLimitHandler,
    }),
    // Stricter limit for login/register to slow down brute-force attacks.
    authLimiter: rateLimit({
      windowMs: httpConfig.rateLimitWindowMs,
      limit: httpConfig.authRateLimitMax,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: rateLimitHandler,
    }),
  };
}

module.exports = { createSecurityMiddleware };
