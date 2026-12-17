'use strict';

/**
 * Base class for expected (operational) errors. The global error handler turns
 * these into JSON responses with the matching HTTP status code.
 */
class AppError extends Error {
  constructor(message, { statusCode = 500, code = 'INTERNAL_ERROR', details } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }
}

class ValidationError extends AppError {
  constructor(message = 'Validation failed', details) {
    super(message, { statusCode: 400, code: 'VALIDATION_ERROR', details });
  }
}

class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, { statusCode: 401, code: 'UNAUTHORIZED' });
  }
}

class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action') {
    super(message, { statusCode: 403, code: 'FORBIDDEN' });
  }
}

class NotFoundError extends AppError {
  constructor(resource = 'Resource', id) {
    const message = id === undefined ? `${resource} not found` : `${resource} with id '${id}' not found`;
    super(message, { statusCode: 404, code: 'NOT_FOUND' });
  }
}

class ConflictError extends AppError {
  constructor(message = 'Resource conflict', details) {
    super(message, { statusCode: 409, code: 'CONFLICT', details });
  }
}

/** The request is well-formed but breaks a business rule of the domain. */
class BusinessRuleError extends AppError {
  constructor(message, details) {
    super(message, { statusCode: 422, code: 'BUSINESS_RULE_VIOLATION', details });
  }
}

module.exports = {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  BusinessRuleError,
};
