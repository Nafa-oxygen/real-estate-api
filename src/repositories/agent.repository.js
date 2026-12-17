'use strict';

const { Op } = require('sequelize');
const { SequelizeRepository } = require('./base.repository');

class AgentRepository extends SequelizeRepository {
  constructor({ Agent, Client, AgentClient }) {
    super(Agent);
    this.Client = Client;
    this.AgentClient = AgentClient;
  }

  findPage({ filters = {}, order, page, limit }) {
    const where = {};
    if (filters.isActive !== undefined) where.isActive = filters.isActive;
    if (filters.minDeals !== undefined) where.dealsClosed = { [Op.gte]: filters.minDeals };
    if (filters.q) {
      const pattern = `%${filters.q}%`;
      where[Op.or] = [
        { firstName: { [Op.iLike]: pattern } },
        { lastName: { [Op.iLike]: pattern } },
        { email: { [Op.iLike]: pattern } },
        { licenseNumber: { [Op.iLike]: pattern } },
      ];
    }
    return super.findPage({ where, order, page, limit });
  }

  async findByEmailOrLicense(email, licenseNumber) {
    const conditions = [];
    if (email) conditions.push({ email });
    if (licenseNumber) conditions.push({ licenseNumber });
    if (conditions.length === 0) return null;
    return this.model.findOne({ where: { [Op.or]: conditions } });
  }

  incrementDealsClosed(agentId, { by = 1, transaction } = {}) {
    return this.model.increment('dealsClosed', { by, where: { id: agentId }, transaction });
  }

  // ---- Many-to-many: agent <-> clients (agent_clients junction table) ----

  async findClientsPage(agentId, { page, limit }) {
    const { rows, count } = await this.Client.findAndCountAll({
      include: [
        {
          model: this.model,
          as: 'agents',
          where: { id: agentId },
          attributes: [],
          through: { attributes: [] },
        },
      ],
      order: [
        ['lastName', 'ASC'],
        ['firstName', 'ASC'],
      ],
      limit,
      offset: (page - 1) * limit,
      distinct: true,
    });
    return { items: rows, total: count };
  }

  async isClientAssigned(agentId, clientId, { transaction } = {}) {
    const link = await this.AgentClient.findOne({ where: { agentId, clientId }, transaction });
    return Boolean(link);
  }

  /** Idempotent: creates the link only if it does not exist yet. */
  async assignClient(agentId, clientId, { transaction } = {}) {
    const [, created] = await this.AgentClient.findOrCreate({
      where: { agentId, clientId },
      defaults: { agentId, clientId },
      transaction,
    });
    return created;
  }

  async unassignClient(agentId, clientId, { transaction } = {}) {
    const removed = await this.AgentClient.destroy({ where: { agentId, clientId }, transaction });
    return removed > 0;
  }
}

module.exports = { AgentRepository };
