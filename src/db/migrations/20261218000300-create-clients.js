'use strict';

const { DataTypes, Sequelize } = require('sequelize');

module.exports = {
  async up(queryInterface) {
    await queryInterface.createTable('clients', {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      first_name: { type: DataTypes.STRING(100), allowNull: false },
      last_name: { type: DataTypes.STRING(100), allowNull: false },
      email: { type: DataTypes.STRING(255), allowNull: false, unique: true },
      phone: { type: DataTypes.STRING(30), allowNull: true },
      type: {
        type: DataTypes.ENUM('buyer', 'seller', 'tenant', 'landlord'),
        allowNull: false,
      },
      budget_min: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
      budget_max: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });
    // Business rule enforced by the database as well: a budget range must be valid.
    await queryInterface.sequelize.query(
      'ALTER TABLE clients ADD CONSTRAINT chk_clients_budget_range ' +
        'CHECK (budget_min IS NULL OR budget_max IS NULL OR budget_max >= budget_min);',
    );
    await queryInterface.addIndex('clients', ['type'], { name: 'idx_clients_type' });
    await queryInterface.addIndex('clients', ['last_name', 'first_name'], { name: 'idx_clients_name' });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('clients');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_clients_type";');
  },
};
