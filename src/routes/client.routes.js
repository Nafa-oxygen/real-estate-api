'use strict';

const express = require('express');
const { validate } = require('../middlewares/validate');
const { idParam } = require('../validators/common');
const schemas = require('../validators/client.validator');

/** Clients (PostgreSQL): any signed-in user; deleting requires an administrator. */
function createClientRouter({ clientController, auth }) {
  const router = express.Router();
  router.use(auth.authenticate, auth.authorize('admin', 'user'));

  router.get('/', validate({ query: schemas.list }), clientController.list);
  router.get('/:id', validate({ params: idParam }), clientController.getById);
  router.post('/', validate({ body: schemas.create }), clientController.create);
  router.patch('/:id', validate({ params: idParam, body: schemas.update }), clientController.update);
  router.delete('/:id', auth.authorize('admin'), validate({ params: idParam }), clientController.remove);
  return router;
}

module.exports = { createClientRouter };
