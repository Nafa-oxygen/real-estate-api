'use strict';

const { ValidationError } = require('../utils/errors');

const JOI_OPTIONS = { abortEarly: false, stripUnknown: true, convert: true };

/**
 * Validates and normalises request data before it reaches a controller.
 * Usage: validate({ params: idParam, query: listSchema, body: createSchema })
 * Clean values are stored in req.validated.{params,query,body}; unknown fields are stripped.
 */
function validate(schemas) {
  return function validateRequest(req, res, next) {
    const validated = {};
    const details = [];

    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const { value, error } = schemas[part].validate(req[part] ?? {}, JOI_OPTIONS);
      if (error) {
        for (const detail of error.details) {
          details.push({
            location: part,
            field: detail.path.join('.') || part,
            message: detail.message.replace(/"/g, ''),
          });
        }
      } else {
        validated[part] = value;
      }
    }

    if (details.length > 0) return next(new ValidationError('Request validation failed', details));
    req.validated = { ...req.validated, ...validated };
    return next();
  };
}

module.exports = { validate };
