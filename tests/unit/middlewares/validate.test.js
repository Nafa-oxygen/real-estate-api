'use strict';

const Joi = require('joi');
const { validate } = require('../../../src/middlewares/validate');
const { ValidationError } = require('../../../src/utils/errors');

const middleware = validate({
  params: Joi.object({ id: Joi.number().integer().required() }),
  query: Joi.object({ page: Joi.number().default(1) }),
  body: Joi.object({ name: Joi.string().required() }),
});

describe('validate middleware', () => {
  test('stores converted values in req.validated and strips unknown fields', () => {
    const req = { params: { id: '7' }, query: {}, body: { name: 'Nafisa', role: 'admin' } };
    const next = jest.fn();
    middleware(req, {}, next);
    expect(next).toHaveBeenCalledWith();
    expect(req.validated).toEqual({ params: { id: 7 }, query: { page: 1 }, body: { name: 'Nafisa' } });
  });

  test('collects every problem into one ValidationError', () => {
    const next = jest.fn();
    middleware({ params: { id: 'x' }, query: {}, body: {} }, {}, next);
    const error = next.mock.calls[0][0];
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.details).toEqual([
      { location: 'params', field: 'id', message: 'id must be a number' },
      { location: 'body', field: 'name', message: 'name is required' },
    ]);
  });

  test('treats a missing body as an empty object', () => {
    const next = jest.fn();
    validate({ body: Joi.object({ a: Joi.string() }) })({}, {}, next);
    expect(next).toHaveBeenCalledWith();
  });
});
