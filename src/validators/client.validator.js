'use strict';

const { Joi, email, phone, personName, listQuery } = require('./common');
const { CLIENT_TYPES } = require('../models/postgres');

const budget = Joi.number().min(0).precision(2).max(1e12).allow(null);

const fields = {
  firstName: personName,
  lastName: personName,
  email,
  phone,
  type: Joi.string().valid(...CLIENT_TYPES),
  budgetMin: budget,
  budgetMax: budget,
};

const create = Joi.object({
  ...fields,
  firstName: fields.firstName.required(),
  lastName: fields.lastName.required(),
  email: fields.email.required(),
  type: fields.type.required(),
});

const update = Joi.object(fields).min(1);

const list = listQuery(['firstName', 'lastName', 'budgetMin', 'budgetMax', 'createdAt'], {
  type: Joi.string().valid(...CLIENT_TYPES),
  canAfford: Joi.number().min(0),
});

module.exports = { create, update, list };
