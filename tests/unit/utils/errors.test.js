'use strict';

const errors = require('../../../src/utils/errors');

describe('error classes', () => {
  test.each([
    ['ValidationError', 400, 'VALIDATION_ERROR'],
    ['UnauthorizedError', 401, 'UNAUTHORIZED'],
    ['ForbiddenError', 403, 'FORBIDDEN'],
    ['NotFoundError', 404, 'NOT_FOUND'],
    ['ConflictError', 409, 'CONFLICT'],
    ['BusinessRuleError', 422, 'BUSINESS_RULE_VIOLATION'],
  ])('%s has status %d and code %s', (name, statusCode, code) => {
    const error = new errors[name]('message');
    expect(error).toBeInstanceOf(errors.AppError);
    expect(error).toBeInstanceOf(Error);
    expect(error.statusCode).toBe(statusCode);
    expect(error.code).toBe(code);
    expect(error.name).toBe(name);
  });

  test('NotFoundError builds a readable message', () => {
    expect(new errors.NotFoundError('Agent', 7).message).toBe("Agent with id '7' not found");
    expect(new errors.NotFoundError('Route GET /x').message).toBe('Route GET /x not found');
  });

  test('AppError defaults to 500', () => {
    const error = new errors.AppError('boom');
    expect(error.statusCode).toBe(500);
    expect(error.code).toBe('INTERNAL_ERROR');
  });
});
