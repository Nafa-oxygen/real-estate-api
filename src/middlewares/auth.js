'use strict';

const { UnauthorizedError, ForbiddenError } = require('../utils/errors');

/**
 * authenticate - verifies the "Authorization: Bearer <JWT>" header and sets req.user.
 * authorize(...roles) - role-based access control, must run after authenticate.
 */
function createAuthMiddleware({ tokenService }) {
  function authenticate(req, res, next) {
    const header = req.get('authorization') || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return next(
        new UnauthorizedError('Missing or malformed Authorization header (expected "Bearer <token>")'),
      );
    }
    try {
      const payload = tokenService.verify(token);
      req.user = { id: Number(payload.sub), role: payload.role };
      return next();
    } catch (error) {
      return next(error);
    }
  }

  function authorize(...allowedRoles) {
    return function checkRole(req, res, next) {
      if (!req.user) return next(new UnauthorizedError());
      if (!allowedRoles.includes(req.user.role)) {
        return next(new ForbiddenError(`This action requires role: ${allowedRoles.join(' or ')}`));
      }
      return next();
    };
  }

  return { authenticate, authorize };
}

module.exports = { createAuthMiddleware };
