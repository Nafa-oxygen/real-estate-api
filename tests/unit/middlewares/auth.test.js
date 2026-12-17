'use strict';

const { createAuthMiddleware } = require('../../../src/middlewares/auth');
const { UnauthorizedError, ForbiddenError } = require('../../../src/utils/errors');

const tokenService = {
  verify: jest.fn((token) => {
    if (token === 'good') return { sub: '5', role: 'user' };
    throw new UnauthorizedError('Invalid token');
  }),
};
const { authenticate, authorize } = createAuthMiddleware({ tokenService });
const requestWith = (header) => ({ get: () => header });

describe('authenticate', () => {
  test('sets req.user for a valid bearer token', () => {
    const req = requestWith('Bearer good');
    const next = jest.fn();
    authenticate(req, {}, next);
    expect(req.user).toEqual({ id: 5, role: 'user' });
    expect(next).toHaveBeenCalledWith();
  });

  test.each([undefined, '', 'Basic abc', 'Bearer'])('rejects header %p with 401', (header) => {
    const next = jest.fn();
    authenticate(requestWith(header), {}, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(UnauthorizedError);
  });

  test('passes token verification errors on', () => {
    const next = jest.fn();
    authenticate(requestWith('Bearer bad'), {}, next);
    expect(next.mock.calls[0][0].message).toBe('Invalid token');
  });
});

describe('authorize', () => {
  test('allows listed roles', () => {
    const next = jest.fn();
    authorize('admin', 'user')({ user: { role: 'user' } }, {}, next);
    expect(next).toHaveBeenCalledWith();
  });

  test('returns 403 for other roles and 401 without a user', () => {
    const forbidden = jest.fn();
    authorize('admin')({ user: { role: 'user' } }, {}, forbidden);
    expect(forbidden.mock.calls[0][0]).toBeInstanceOf(ForbiddenError);

    const unauthenticated = jest.fn();
    authorize('admin')({}, {}, unauthenticated);
    expect(unauthenticated.mock.calls[0][0]).toBeInstanceOf(UnauthorizedError);
  });
});
