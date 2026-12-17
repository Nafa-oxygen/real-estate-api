'use strict';

const { Op } = require('sequelize');
const { SequelizeRepository } = require('./base.repository');

class UserRepository extends SequelizeRepository {
  constructor({ User }) {
    super(User);
  }

  findByEmail(email, { withPassword = false } = {}) {
    const model = withPassword ? this.model.scope('withPassword') : this.model;
    return model.findOne({ where: { email: String(email).trim().toLowerCase() } });
  }

  findPage({ filters = {}, order, page, limit }) {
    const where = {};
    if (filters.role) where.role = filters.role;
    if (filters.q) {
      const pattern = `%${filters.q}%`;
      where[Op.or] = [{ name: { [Op.iLike]: pattern } }, { email: { [Op.iLike]: pattern } }];
    }
    return super.findPage({ where, order, page, limit });
  }
}

module.exports = { UserRepository };
