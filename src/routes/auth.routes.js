'use strict';

const express = require('express');
const { validate } = require('../middlewares/validate');
const schemas = require('../validators/auth.validator');

function createAuthRouter({ authController, auth, authLimiter }) {
  const router = express.Router();
  router.post('/register', authLimiter, validate({ body: schemas.register }), authController.register);
  router.post('/login', authLimiter, validate({ body: schemas.login }), authController.login);
  router.get('/me', auth.authenticate, authController.me);
  return router;
}

module.exports = { createAuthRouter };
