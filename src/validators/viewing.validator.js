'use strict';

const { Joi, id, objectId, listQuery } = require('./common');
const { VIEWING_STATUSES } = require('../models/mongo/viewing.model');

const durationMinutes = Joi.number().integer().min(15).max(240);
const notes = Joi.string().trim().max(1000).allow('');

const create = Joi.object({
  propertyId: objectId.required(),
  clientId: id.required(),
  agentId: id.required(),
  scheduledAt: Joi.date().iso().required(),
  durationMinutes,
  notes,
});

const update = Joi.object({
  scheduledAt: Joi.date().iso(),
  durationMinutes,
  notes,
}).min(1);

const changeStatus = Joi.object({
  status: Joi.string().valid('completed', 'cancelled', 'no_show').required(),
});

const feedback = Joi.object({
  rating: Joi.number().integer().min(1).max(5).required(),
  comment: Joi.string().trim().max(1000).allow(''),
  interested: Joi.boolean(),
});

const list = listQuery(
  ['scheduledAt', 'createdAt', 'status'],
  {
    propertyId: objectId,
    agentId: id,
    clientId: id,
    status: Joi.string().valid(...VIEWING_STATUSES),
    from: Joi.date().iso(),
    to: Joi.date().iso(),
  },
  [['from', 'to']],
);

module.exports = { create, update, changeStatus, feedback, list };
