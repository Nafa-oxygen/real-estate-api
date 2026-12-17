'use strict';

const { NotFoundError, BusinessRuleError } = require('../utils/errors');
const { splitListQuery, buildPageMeta } = require('../utils/query');

class UserService {
  constructor({ userRepository }) {
    this.userRepository = userRepository;
  }

  async list(query) {
    const { page, limit, sort, filters } = splitListQuery(query, '-createdAt');
    const { items, total } = await this.userRepository.findPage({ filters, order: sort, page, limit });
    return { items, meta: buildPageMeta({ page, limit, total }) };
  }

  async changeRole(userId, role, actingUserId) {
    if (userId === actingUserId) {
      throw new BusinessRuleError('Administrators cannot change their own role');
    }
    const user = await this.userRepository.findById(userId);
    if (!user) throw new NotFoundError('User', userId);
    return this.userRepository.update(user, { role });
  }
}

module.exports = { UserService };
