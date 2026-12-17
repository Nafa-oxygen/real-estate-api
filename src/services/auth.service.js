'use strict';

const { ConflictError, UnauthorizedError, NotFoundError } = require('../utils/errors');

// Compared against when the e-mail is unknown, so a failed login takes the same
// time whether or not the account exists (prevents user enumeration by timing).
const DUMMY_HASH = '$2b$10$KWrDkj5Y8/nYeIlm3jTRxO1oBo36wtTZGXARMX.UbrmFXLYf99c9y';

class AuthService {
  constructor({ userRepository, passwordHasher, tokenService }) {
    this.userRepository = userRepository;
    this.passwordHasher = passwordHasher;
    this.tokenService = tokenService;
  }

  /** Self-registration always creates a regular user; admins are created by the seed script. */
  async register({ name, email, password }) {
    const existing = await this.userRepository.findByEmail(email);
    if (existing) throw new ConflictError('Email is already registered');

    const passwordHash = await this.passwordHasher.hash(password);
    const user = await this.userRepository.create({ name, email, passwordHash, role: 'user' });
    return this.buildSession(user);
  }

  async login({ email, password }) {
    const user = await this.userRepository.findByEmail(email, { withPassword: true });
    const passwordMatches = await this.passwordHasher.compare(
      password,
      user ? user.passwordHash : DUMMY_HASH,
    );
    if (!user || !passwordMatches) throw new UnauthorizedError('Invalid email or password');
    return this.buildSession(user);
  }

  async getProfile(userId) {
    const user = await this.userRepository.findById(userId);
    if (!user) throw new NotFoundError('User', userId);
    return user;
  }

  buildSession(user) {
    return { user: user.toJSON(), token: this.tokenService.sign(user), tokenType: 'Bearer' };
  }
}

module.exports = { AuthService };
