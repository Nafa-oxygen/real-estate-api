'use strict';

class HealthController {
  constructor({ healthService }) {
    this.healthService = healthService;
  }

  live = (req, res) => {
    res.json(this.healthService.liveness());
  };

  ready = async (req, res) => {
    const report = await this.healthService.readiness();
    res.status(report.status === 'ok' ? 200 : 503).json(report);
  };
}

module.exports = { HealthController };
