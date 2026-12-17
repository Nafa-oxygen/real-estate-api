'use strict';

const express = require('express');
const { validate } = require('../middlewares/validate');
const { idParam, paginationQuery } = require('../validators/common');
const schemas = require('../validators/agent.validator');

/** Agents (PostgreSQL) and the many-to-many agent <-> client assignments. */
function createAgentRouter({ agentController, auth }) {
  const router = express.Router();
  const adminOnly = [auth.authenticate, auth.authorize('admin')];
  const anyUser = [auth.authenticate, auth.authorize('admin', 'user')];

  router.get('/', validate({ query: schemas.list }), agentController.list);
  router.get('/:id', validate({ params: idParam }), agentController.getById);
  router.post('/', ...adminOnly, validate({ body: schemas.create }), agentController.create);
  router.patch(
    '/:id',
    ...adminOnly,
    validate({ params: idParam, body: schemas.update }),
    agentController.update,
  );
  router.delete('/:id', ...adminOnly, validate({ params: idParam }), agentController.remove);

  router.get(
    '/:id/clients',
    ...anyUser,
    validate({ params: idParam, query: paginationQuery }),
    agentController.listClients,
  );
  router.post(
    '/:id/clients/:clientId',
    ...adminOnly,
    validate({ params: schemas.clientAssignmentParams }),
    agentController.assignClient,
  );
  router.delete(
    '/:id/clients/:clientId',
    ...adminOnly,
    validate({ params: schemas.clientAssignmentParams }),
    agentController.unassignClient,
  );
  return router;
}

module.exports = { createAgentRouter };
