'use strict';

const express = require('express');
const { createAuthRouter } = require('./auth.routes');
const { createUserRouter } = require('./user.routes');
const { createPropertyRouter } = require('./property.routes');
const { createAgentRouter } = require('./agent.routes');
const { createClientRouter } = require('./client.routes');
const { createContractRouter } = require('./contract.routes');
const { createViewingRouter } = require('./viewing.routes');
const { createHealthRouter } = require('./health.routes');

/**
 * Mounts all resource routers under /api/v1.
 *
 * Access matrix (see docs/architecture.md):
 *   public       : GET /properties, GET /agents, POST /auth/register, POST /auth/login
 *   user + admin : /clients (no delete), /viewings (no delete), GET /contracts, GET /auth/me,
 *                  GET /agents/:id/clients
 *   admin only   : write /properties, /agents, /contracts, delete clients and viewings,
 *                  /users, assign/unassign clients to agents
 */
function createApiRouter({ controllers, auth, authLimiter }) {
  const router = express.Router();
  const deps = { ...controllers, auth, authLimiter };
  router.use('/auth', createAuthRouter(deps));
  router.use('/users', createUserRouter(deps));
  router.use('/properties', createPropertyRouter(deps));
  router.use('/agents', createAgentRouter(deps));
  router.use('/clients', createClientRouter(deps));
  router.use('/contracts', createContractRouter(deps));
  router.use('/viewings', createViewingRouter(deps));
  return router;
}

module.exports = { createApiRouter, createHealthRouter };
