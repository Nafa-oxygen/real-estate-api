'use strict';

const { CrudController } = require('./crud.controller');

class ContractController extends CrudController {
  constructor({ contractService }) {
    super(contractService, '/api/v1/contracts');
  }

  sign = async (req, res) => {
    res.json({ data: await this.service.sign(req.validated.params.id) });
  };

  complete = async (req, res) => {
    res.json({ data: await this.service.complete(req.validated.params.id) });
  };

  cancel = async (req, res) => {
    res.json({ data: await this.service.cancel(req.validated.params.id) });
  };
}

module.exports = { ContractController };
