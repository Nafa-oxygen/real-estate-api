'use strict';

const express = require('express');
const { validate } = require('../middlewares/validate');
const { objectIdParam } = require('../validators/common');
const schemas = require('../validators/property.validator');

/** Properties (MongoDB): public catalogue, write access for administrators. */
function createPropertyRouter({ propertyController, auth }) {
  const router = express.Router();
  const adminOnly = [auth.authenticate, auth.authorize('admin')];

  router.get('/', validate({ query: schemas.list }), propertyController.list);
  router.get('/:id', validate({ params: objectIdParam }), propertyController.getById);
  router.post('/', ...adminOnly, validate({ body: schemas.create }), propertyController.create);
  router.patch(
    '/:id',
    ...adminOnly,
    validate({ params: objectIdParam, body: schemas.update }),
    propertyController.update,
  );
  router.delete('/:id', ...adminOnly, validate({ params: objectIdParam }), propertyController.remove);
  return router;
}

module.exports = { createPropertyRouter };
