'use strict';

const { Op } = require('sequelize');
const { SequelizeRepository } = require('./base.repository');

const OPEN_STATUSES = ['draft', 'active'];

class ContractRepository extends SequelizeRepository {
  constructor({ Contract, Agent, Client }) {
    super(Contract);
    this.include = [
      { model: Agent, as: 'agent', attributes: ['id', 'firstName', 'lastName', 'email', 'commissionRate'] },
      { model: Client, as: 'client', attributes: ['id', 'firstName', 'lastName', 'email', 'type'] },
    ];
  }

  findPage({ filters = {}, order, page, limit }) {
    const where = {};
    for (const field of ['status', 'type', 'agentId', 'clientId', 'propertyId']) {
      if (filters[field] !== undefined) where[field] = filters[field];
    }
    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
      where.price = {};
      if (filters.minPrice !== undefined) where.price[Op.gte] = filters.minPrice;
      if (filters.maxPrice !== undefined) where.price[Op.lte] = filters.maxPrice;
    }
    if (filters.startFrom || filters.startTo) {
      where.startDate = {};
      if (filters.startFrom) where.startDate[Op.gte] = filters.startFrom;
      if (filters.startTo) where.startDate[Op.lte] = filters.startTo;
    }
    if (filters.q) where.notes = { [Op.iLike]: `%${filters.q}%` };
    return super.findPage({ where, order, page, limit, include: this.include });
  }

  findById(id, { transaction, lock = false, withRelations = true } = {}) {
    // Row locks (SELECT ... FOR UPDATE) cannot be combined with outer joins in PostgreSQL.
    const include = withRelations && !lock ? this.include : undefined;
    return super.findById(id, { transaction, lock, include });
  }

  findOpenByPropertyId(propertyId, { transaction } = {}) {
    return this.model.findOne({ where: { propertyId, status: { [Op.in]: OPEN_STATUSES } }, transaction });
  }

  countByAgentId(agentId) {
    return this.model.count({ where: { agentId } });
  }

  countByClientId(clientId) {
    return this.model.count({ where: { clientId } });
  }
}

module.exports = { ContractRepository, OPEN_STATUSES };
