'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const { pinoHttp } = require('pino-http');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');

const { createSecurityMiddleware } = require('./middlewares/security');
const { createErrorHandler, notFoundHandler } = require('./middlewares/errorHandler');
const { createApiRouter, createHealthRouter } = require('./routes');

const openApiDocument = YAML.parse(fs.readFileSync(path.join(__dirname, 'docs', 'openapi.yaml'), 'utf8'));

/**
 * Builds the Express application (middleware pipeline). It receives all
 * dependencies from the container, so tests can build the same app against
 * test databases.
 *
 * Pipeline: request id + logging -> API docs -> security headers -> CORS ->
 * JSON body parser -> health routes -> rate limit -> /api/v1 routes -> 404 -> error handler
 */
function createApp({ config, logger, controllers, authMiddleware }) {
  const app = express();
  const security = createSecurityMiddleware(config.http);

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  // Structured request logging with a correlation id (X-Request-Id).
  app.use(
    pinoHttp({
      logger,
      genReqId(req, res) {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && incoming.length <= 100 ? incoming : crypto.randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      customLogLevel(req, res, error) {
        if (error || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      autoLogging: { ignore: (req) => req.url.startsWith('/health') },
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  // Swagger UI needs inline scripts, so it gets a relaxed CSP; everything else uses strict helmet defaults.
  app.use(
    '/api-docs',
    helmet({ contentSecurityPolicy: false }),
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument),
  );
  app.get('/api-docs.json', (req, res) => res.json(openApiDocument));

  app.use(security.helmet);
  app.use(security.cors);
  app.use(express.json({ limit: config.http.bodyLimit }));

  app.get('/', (req, res) => {
    res.json({ name: 'Real Estate Management API', docs: '/api-docs', health: '/health', api: '/api/v1' });
  });
  app.use('/health', createHealthRouter(controllers));
  app.use(
    '/api/v1',
    security.apiLimiter,
    createApiRouter({ controllers, auth: authMiddleware, authLimiter: security.authLimiter }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler({ logger }));
  return app;
}

module.exports = { createApp };
