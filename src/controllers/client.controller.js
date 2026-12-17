'use strict';

const { CrudController } = require('./crud.controller');

class ClientController extends CrudController {
  constructor({ clientService }) {
    super(clientService, '/api/v1/clients');
  }
}

module.exports = { ClientController };
