'use strict';

const {
  createErrorHandler,
  normalizeError,
  notFoundHandler,
} = require('../../../src/middlewares/errorHandler');
const { NotFoundError, AppError } = require('../../../src/utils/errors');

function mockResponse() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

describe('normalizeError', () => {
  test.each([
    [{ type: 'entity.parse.failed' }, 400],
    [{ type: 'entity.too.large' }, 413],
    [{ name: 'SequelizeUniqueConstraintError', errors: [{ path: 'email' }] }, 409],
    [{ name: 'SequelizeForeignKeyConstraintError' }, 409],
    [{ name: 'SequelizeValidationError', errors: [{ path: 'email', message: 'bad' }] }, 400],
    [{ name: 'SequelizeDatabaseError', parent: { code: '23514' } }, 422],
    [{ name: 'SequelizeDatabaseError', parent: { code: '42P01' } }, 500],
    [{ name: 'ValidationError', errors: { price: { path: 'price', message: 'too low' } } }, 400],
    [{ name: 'CastError', path: '_id' }, 400],
    [{ name: 'DocumentNotFoundError' }, 404],
    [{ name: 'MongoServerError', code: 11000 }, 409],
    [new Error('unexpected'), 500],
  ])('maps %p to HTTP %d', (error, status) => {
    expect(normalizeError(error).statusCode).toBe(status);
  });

  test('keeps AppError instances as they are', () => {
    const error = new NotFoundError('Agent', 1);
    expect(normalizeError(error)).toBe(error);
  });
});

describe('errorHandler', () => {
  const logger = { error: jest.fn(), warn: jest.fn() };
  const handler = createErrorHandler({ logger });

  test('responds with a consistent JSON error body', () => {
    const res = mockResponse();
    handler(new NotFoundError('Agent', 3), { id: 'req-1' }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      error: { code: 'NOT_FOUND', message: "Agent with id '3' not found", requestId: 'req-1' },
    });
    expect(logger.warn).toHaveBeenCalled();
  });

  test('hides internal details of unexpected errors and logs them', () => {
    const res = mockResponse();
    handler(new Error('SELECT * FROM secret failed'), { id: 'req-2' }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(500);
    const body = res.json.mock.calls[0][0];
    expect(body.error.message).toBe('Internal server error');
    expect(JSON.stringify(body)).not.toContain('secret');
    expect(logger.error).toHaveBeenCalled();
  });

  test('includes validation details when present', () => {
    const res = mockResponse();
    const error = new AppError('Bad', {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'x' }],
    });
    handler(error, { id: 'r' }, res, jest.fn());
    expect(res.json.mock.calls[0][0].error.details).toEqual([{ field: 'x' }]);
  });

  test('notFoundHandler forwards a 404 error for unknown routes', () => {
    const next = jest.fn();
    notFoundHandler({ method: 'GET', originalUrl: '/nope' }, {}, next);
    expect(next.mock.calls[0][0].statusCode).toBe(404);
  });
});
