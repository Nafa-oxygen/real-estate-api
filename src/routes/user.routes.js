'use strict';

const express = require('express');
const { validate } = require('../middlewares/validate');
const schemas = require('../validators/auth.validator');

/** User administration - administrators only. */
function createUserRouter({ userController, auth }) {
  const router = express.Router();
  router.use(auth.authenticate, auth.authorize('admin'));
  router.get('/', validate({ query: schemas.listUsers }), userController.list);
  router.patch(
    '/:id/role',
    validate({ params: schemas.userIdParam, body: schemas.changeRole }),
    userController.changeRole,
  );
  return router;
}

module.exports = { createUserRouter };
