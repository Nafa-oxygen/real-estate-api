'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { UnauthorizedError } = require('./errors');

/** Wraps bcrypt so services do not depend on the hashing library directly. */
class PasswordHasher {
  constructor(saltRounds = 10) {
    this.saltRounds = saltRounds;
  }

  hash(plainPassword) {
    return bcrypt.hash(plainPassword, this.saltRounds);
  }

  compare(plainPassword, passwordHash) {
    return bcrypt.compare(plainPassword, passwordHash);
  }
}

/** Issues and verifies JSON Web Tokens (HS256). */
class TokenService {
  constructor({ jwtSecret, jwtExpiresIn, jwtIssuer }) {
    this.secret = jwtSecret;
    this.expiresIn = jwtExpiresIn;
    this.issuer = jwtIssuer;
  }

  sign(user) {
    return jwt.sign({ role: user.role }, this.secret, {
      subject: String(user.id),
      expiresIn: this.expiresIn,
      issuer: this.issuer,
      algorithm: 'HS256',
    });
  }

  verify(token) {
    try {
      return jwt.verify(token, this.secret, { algorithms: ['HS256'], issuer: this.issuer });
    } catch (error) {
      const message = error.name === 'TokenExpiredError' ? 'Token has expired' : 'Invalid token';
      throw new UnauthorizedError(message);
    }
  }
}

module.exports = { PasswordHasher, TokenService };
