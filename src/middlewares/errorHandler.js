'use strict';

const {
  AppError,
  ValidationError,
  ConflictError,
  BusinessRuleError,
  NotFoundError,
} = require('../utils/errors');

/**
 * Maps any thrown error to an AppError. Library errors (Sequelize, Mongoose,
 * body-parser) are recognised by name/code so this file does not depend on them.
 */
function normalizeError(error) {
  if (error instanceof AppError) return error;

  if (error.type === 'entity.parse.failed') return new ValidationError('Malformed JSON in request body');
  if (error.type === 'entity.too.large') {
    return new AppError('Request body is too large', { statusCode: 413, code: 'PAYLOAD_TOO_LARGE' });
  }

  switch (error.name) {
    case 'SequelizeUniqueConstraintError':
      return new ConflictError(
        'Resource already exists',
        (error.errors || []).map((item) => ({ field: item.path })),
      );
    case 'SequelizeForeignKeyConstraintError':
      return new ConflictError('Operation violates a relationship between records');
    case 'SequelizeValidationError':
      return new ValidationError(
        'Validation failed',
        error.errors.map((item) => ({ field: item.path, message: item.message })),
      );
    case 'SequelizeDatabaseError':
      // 23514 = check_violation: a database CHECK constraint (business rule) was broken.
      if (error.parent && error.parent.code === '23514') {
        return new BusinessRuleError('Data violates a database constraint');
      }
      break;
    case 'ValidationError': // Mongoose document validation
      if (error.errors) {
        return new ValidationError(
          'Validation failed',
          Object.values(error.errors).map((item) => ({ field: item.path, message: item.message })),
        );
      }
      break;
    case 'CastError': // Mongoose: value cannot be cast to the schema type
      return new ValidationError(`Invalid value for ${error.path}`);
    case 'DocumentNotFoundError':
      return new NotFoundError('Document');
    default:
      break;
  }

  if (error.code === 11000) return new ConflictError('Resource already exists');

  return new AppError('Internal server error');
}

/** Global error-handling middleware: one consistent JSON error format for the whole API. */
function createErrorHandler({ logger }) {
  // Express recognises error-handling middleware by its four arguments (error, req, res, next).
  return function errorHandler(error, req, res, next) {
    const appError = normalizeError(error);
    const log = req.log || logger;

    if (appError.statusCode >= 500) {
      log.error({ err: error }, 'Unhandled error');
    } else {
      log.warn({ code: appError.code, message: appError.message }, 'Request failed');
    }

    const body = {
      error: {
        code: appError.code,
        // Internal details (stack traces, SQL) are never sent to the client.
        message: appError.message,
        ...(appError.details ? { details: appError.details } : {}),
        requestId: req.id,
      },
    };
    res.status(appError.statusCode).json(body);
  };
}

function notFoundHandler(req, res, next) {
  next(new NotFoundError(`Route ${req.method} ${req.originalUrl}`));
}

module.exports = { createErrorHandler, notFoundHandler, normalizeError };
