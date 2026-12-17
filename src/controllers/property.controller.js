'use strict';

const { CrudController } = require('./crud.controller');

class PropertyController extends CrudController {
  constructor({ propertyService }) {
    super(propertyService, '/api/v1/properties');
  }
}

module.exports = { PropertyController };
