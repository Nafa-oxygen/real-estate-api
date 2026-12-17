'use strict';

const { DataTypes, Sequelize, Op } = require('sequelize');

module.exports = {
  async up(queryInterface) {
    await queryInterface.createTable('contracts', {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      // Reference to a document in MongoDB (properties collection) - ObjectId as a 24-char hex string.
      property_id: { type: DataTypes.STRING(24), allowNull: false },
      agent_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'agents', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      client_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'clients', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      type: { type: DataTypes.ENUM('sale', 'rent'), allowNull: false },
      status: {
        type: DataTypes.ENUM('draft', 'active', 'completed', 'cancelled'),
        allowNull: false,
        defaultValue: 'draft',
      },
      price: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      commission_amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      start_date: { type: DataTypes.DATEONLY, allowNull: false },
      end_date: { type: DataTypes.DATEONLY, allowNull: true },
      signed_at: { type: DataTypes.DATE, allowNull: true },
      notes: { type: DataTypes.TEXT, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.addConstraint('contracts', {
      type: 'check',
      fields: ['price'],
      where: { price: { [Op.gt]: 0 } },
      name: 'chk_contracts_price_positive',
    });
    await queryInterface.sequelize.query(
      'ALTER TABLE contracts ADD CONSTRAINT chk_contracts_dates ' +
        'CHECK (end_date IS NULL OR end_date > start_date);',
    );

    await queryInterface.addIndex('contracts', ['agent_id'], { name: 'idx_contracts_agent' });
    await queryInterface.addIndex('contracts', ['client_id'], { name: 'idx_contracts_client' });
    await queryInterface.addIndex('contracts', ['status', 'start_date'], {
      name: 'idx_contracts_status_start',
    });
    // Partial unique index: a property can have only ONE open (draft/active) contract at a time.
    await queryInterface.addIndex('contracts', ['property_id'], {
      name: 'uq_contracts_open_property',
      unique: true,
      where: { status: ['draft', 'active'] },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('contracts');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_contracts_type";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_contracts_status";');
  },
};
