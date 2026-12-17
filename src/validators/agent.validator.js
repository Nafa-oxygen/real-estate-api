'use strict';

const { Joi, id, email, phone, personName, listQuery } = require('./common');

const fields = {
  firstName: personName,
  lastName: personName,
  email,
  phone,
  licenseNumber: Joi.string()
    .trim()
    .uppercase()
    .pattern(/^[A-Z0-9-]{5,30}$/)
    .messages({ 'string.pattern.base': 'licenseNumber must be 5-30 characters: letters, digits or "-"' }),
  commissionRate: Joi.number().min(0).max(10).precision(2),
  isActive: Joi.boolean(),
};

const create = Joi.object({
  ...fields,
  firstName: fields.firstName.required(),
  lastName: fields.lastName.required(),
  email: fields.email.required(),
  licenseNumber: fields.licenseNumber.required(),
});

const update = Joi.object(fields).min(1);

const list = listQuery(['firstName', 'lastName', 'commissionRate', 'dealsClosed', 'createdAt'], {
  isActive: Joi.boolean(),
  minDeals: Joi.number().integer().min(0),
});

const clientAssignmentParams = Joi.object({ id: id.required(), clientId: id.required() });

module.exports = { create, update, list, clientAssignmentParams };
