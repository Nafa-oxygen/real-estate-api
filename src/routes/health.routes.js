'use strict';

const express = require('express');

/** /health/live = liveness (process is up), /health and /health/ready = readiness (databases reachable). */
function createHealthRouter({ healthController }) {
  const router = express.Router();
  router.get('/', healthController.ready);
  router.get('/live', healthController.live);
  router.get('/ready', healthController.ready);
  return router;
}

module.exports = { createHealthRouter };
