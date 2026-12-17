'use strict';

const express = require('express');
const { validate } = require('../middlewares/validate');
const { objectIdParam } = require('../validators/common');
const schemas = require('../validators/viewing.validator');

/** Viewings (MongoDB): any signed-in user; deleting requires an administrator. */
function createViewingRouter({ viewingController, auth }) {
  const router = express.Router();
  router.use(auth.authenticate, auth.authorize('admin', 'user'));

  router.get('/', validate({ query: schemas.list }), viewingController.list);
  router.get('/:id', validate({ params: objectIdParam }), viewingController.getById);
  router.post('/', validate({ body: schemas.create }), viewingController.create);
  router.patch('/:id', validate({ params: objectIdParam, body: schemas.update }), viewingController.update);
  router.patch(
    '/:id/status',
    validate({ params: objectIdParam, body: schemas.changeStatus }),
    viewingController.changeStatus,
  );
  router.put(
    '/:id/feedback',
    validate({ params: objectIdParam, body: schemas.feedback }),
    viewingController.addFeedback,
  );
  router.delete(
    '/:id',
    auth.authorize('admin'),
    validate({ params: objectIdParam }),
    viewingController.remove,
  );
  return router;
}

module.exports = { createViewingRouter };
