'use strict';

/**
 * Generic data-access operations shared by all PostgreSQL repositories.
 * Concrete repositories add entity-specific queries (filters, joins).
 */
class SequelizeRepository {
  constructor(model) {
    this.model = model;
  }

  async findPage({ where = {}, order = [], page, limit, include } = {}) {
    const { rows, count } = await this.model.findAndCountAll({
      where,
      order,
      include,
      limit,
      offset: (page - 1) * limit,
      distinct: true,
    });
    return { items: rows, total: count };
  }

  findById(id, { transaction, lock = false, include } = {}) {
    return this.model.findByPk(id, { transaction, lock: lock && transaction ? true : undefined, include });
  }

  create(data, { transaction } = {}) {
    return this.model.create(data, { transaction });
  }

  async update(entity, changes, { transaction } = {}) {
    return entity.update(changes, { transaction });
  }

  async deleteById(id, { transaction } = {}) {
    const deleted = await this.model.destroy({ where: { id }, transaction });
    return deleted > 0;
  }
}

module.exports = { SequelizeRepository };
