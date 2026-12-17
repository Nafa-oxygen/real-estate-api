'use strict';

const Joi = require('joi');
const { MAX_LIMIT, DEFAULT_LIMIT, DEFAULT_PAGE } = require('../utils/query');

const id = Joi.number().integer().positive();
const objectId = Joi.string()
  .hex()
  .length(24)
  .messages({ 'string.length': '{{#label}} must be a valid 24-character ObjectId' });

const email = Joi.string().trim().lowercase().email().max(255);
const phone = Joi.string()
  .trim()
  .pattern(/^\+?[0-9\s\-()]{7,20}$/)
  .messages({ 'string.pattern.base': '{{#label}} must be a valid phone number' });
const personName = Joi.string().trim().min(2).max(100);
const money = Joi.number().positive().precision(2).max(1e12);

/** ISO date (YYYY-MM-DD) normalised to a date-only string for DATE columns. */
const dateOnly = Joi.date()
  .iso()
  .custom((value) => value.toISOString().slice(0, 10));

const idParam = Joi.object({ id: id.required() });
const objectIdParam = Joi.object({ id: objectId.required() });

/** `sort=-price,createdAt` where every field must be in the whitelist. */
function sortParam(allowedFields) {
  return Joi.string()
    .trim()
    .custom((value, helpers) => {
      const fields = value.split(',').map((field) => field.trim().replace(/^-/, ''));
      const invalid = fields.filter((field) => !allowedFields.includes(field));
      if (invalid.length > 0) {
        return helpers.message(
          `sort contains unsupported field(s): ${invalid.join(', ')}. Allowed: ${allowedFields.join(', ')}`,
        );
      }
      return value;
    });
}

/** Rejects ranges where the "min" filter is greater than the "max" filter. */
function rangeRule(pairs) {
  return (value, helpers) => {
    for (const [minKey, maxKey] of pairs) {
      if (value[minKey] !== undefined && value[maxKey] !== undefined && value[minKey] > value[maxKey]) {
        return helpers.message(`${minKey} must be less than or equal to ${maxKey}`);
      }
    }
    return value;
  };
}

/** Builds a list-endpoint query schema: pagination + sort + search + filters. */
function listQuery(allowedSortFields, filters = {}, ranges = []) {
  return Joi.object({
    page: Joi.number().integer().min(1).default(DEFAULT_PAGE),
    limit: Joi.number().integer().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
    sort: sortParam(allowedSortFields),
    q: Joi.string().trim().min(1).max(100),
    ...filters,
  }).custom(rangeRule(ranges));
}

const paginationQuery = Joi.object({
  page: Joi.number().integer().min(1).default(DEFAULT_PAGE),
  limit: Joi.number().integer().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
});

module.exports = {
  Joi,
  id,
  objectId,
  email,
  phone,
  personName,
  money,
  dateOnly,
  idParam,
  objectIdParam,
  sortParam,
  listQuery,
  paginationQuery,
};
