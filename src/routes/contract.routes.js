'use strict';

const express = require('express');
const { validate } = require('../middlewares/validate');
const { idParam } = require('../validators/common');
const schemas = require('../validators/contract.validator');

/** Contracts (PostgreSQL, transactional): read for signed-in users, write for administrators. */
function createContractRouter({ contractController, auth }) {
  const router = express.Router();
  const adminOnly = auth.authorize('admin');
  router.use(auth.authenticate, auth.authorize('admin', 'user'));

  router.get('/', validate({ query: schemas.list }), contractController.list);
  router.get('/:id', validate({ params: idParam }), contractController.getById);
  router.post('/', adminOnly, validate({ body: schemas.create }), contractController.create);
  router.patch(
    '/:id',
    adminOnly,
    validate({ params: idParam, body: schemas.update }),
    contractController.update,
  );
  router.delete('/:id', adminOnly, validate({ params: idParam }), contractController.remove);

  // State transitions are explicit actions rather than free-form status updates.
  router.post('/:id/sign', adminOnly, validate({ params: idParam }), contractController.sign);
  router.post('/:id/complete', adminOnly, validate({ params: idParam }), contractController.complete);
  router.post('/:id/cancel', adminOnly, validate({ params: idParam }), contractController.cancel);
  return router;
}

module.exports = { createContractRouter };
