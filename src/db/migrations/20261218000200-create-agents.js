'use strict';

const { DataTypes, Sequelize, Op } = require('sequelize');

module.exports = {
  async up(queryInterface) {
    await queryInterface.createTable('agents', {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      first_name: { type: DataTypes.STRING(100), allowNull: false },
      last_name: { type: DataTypes.STRING(100), allowNull: false },
      email: { type: DataTypes.STRING(255), allowNull: false, unique: true },
      phone: { type: DataTypes.STRING(30), allowNull: true },
      license_number: { type: DataTypes.STRING(30), allowNull: false, unique: true },
      commission_rate: { type: DataTypes.DECIMAL(4, 2), allowNull: false, defaultValue: 3 },
      deals_closed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });
    await queryInterface.addConstraint('agents', {
      type: 'check',
      fields: ['commission_rate'],
      where: { commission_rate: { [Op.between]: [0, 10] } },
      name: 'chk_agents_commission_rate',
    });
    await queryInterface.addConstraint('agents', {
      type: 'check',
      fields: ['deals_closed'],
      where: { deals_closed: { [Op.gte]: 0 } },
      name: 'chk_agents_deals_closed',
    });
    await queryInterface.addIndex('agents', ['last_name', 'first_name'], { name: 'idx_agents_name' });
    await queryInterface.addIndex('agents', ['is_active'], { name: 'idx_agents_is_active' });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('agents');
  },
};
