'use strict';

const { Joi, id, objectId, money, dateOnly, listQuery } = require('./common');
const { CONTRACT_TYPES, CONTRACT_STATUSES } = require('../models/postgres');

const create = Joi.object({
  propertyId: objectId.required(),
  agentId: id.required(),
  clientId: id.required(),
  type: Joi.string()
    .valid(...CONTRACT_TYPES)
    .required(),
  price: money.required(),
  startDate: dateOnly.required(),
  endDate: dateOnly,
  notes: Joi.string().trim().max(2000).allow(''),
});

const update = Joi.object({
  price: money,
  startDate: dateOnly,
  endDate: dateOnly.allow(null),
  notes: Joi.string().trim().max(2000).allow(''),
}).min(1);

const list = listQuery(
  ['price', 'startDate', 'status', 'createdAt'],
  {
    status: Joi.string().valid(...CONTRACT_STATUSES),
    type: Joi.string().valid(...CONTRACT_TYPES),
    agentId: id,
    clientId: id,
    propertyId: objectId,
    minPrice: Joi.number().min(0),
    maxPrice: Joi.number().min(0),
    startFrom: dateOnly,
    startTo: dateOnly,
  },
  [
    ['minPrice', 'maxPrice'],
    ['startFrom', 'startTo'],
  ],
);

module.exports = { create, update, list };
