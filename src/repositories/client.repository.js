'use strict';

const { Op } = require('sequelize');
const { SequelizeRepository } = require('./base.repository');

class ClientRepository extends SequelizeRepository {
  constructor({ Client, Agent }) {
    super(Client);
    this.Agent = Agent;
  }

  findPage({ filters = {}, order, page, limit }) {
    const where = {};
    if (filters.type) where.type = filters.type;
    // A client "can afford" a price when it lies inside the client's budget range.
    if (filters.canAfford !== undefined) {
      where[Op.and] = [
        { [Op.or]: [{ budgetMin: null }, { budgetMin: { [Op.lte]: filters.canAfford } }] },
        { [Op.or]: [{ budgetMax: null }, { budgetMax: { [Op.gte]: filters.canAfford } }] },
      ];
    }
    if (filters.q) {
      const pattern = `%${filters.q}%`;
      where[Op.or] = [
        { firstName: { [Op.iLike]: pattern } },
        { lastName: { [Op.iLike]: pattern } },
        { email: { [Op.iLike]: pattern } },
        { phone: { [Op.iLike]: pattern } },
      ];
    }
    return super.findPage({ where, order, page, limit });
  }

  findByEmail(email) {
    return this.model.findOne({ where: { email } });
  }

  /** Client together with the agents who work with them (many-to-many). */
  findByIdWithAgents(id) {
    return this.model.findByPk(id, {
      include: [
        {
          model: this.Agent,
          as: 'agents',
          attributes: ['id', 'firstName', 'lastName', 'email', 'phone'],
          through: { attributes: ['assignedAt'] },
        },
      ],
    });
  }
}

module.exports = { ClientRepository };
