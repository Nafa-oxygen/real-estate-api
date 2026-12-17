'use strict';

const { DataTypes, Sequelize } = require('sequelize');

/** Junction table for the many-to-many relationship Agents <-> Clients. */
module.exports = {
  async up(queryInterface) {
    await queryInterface.createTable('agent_clients', {
      agent_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        primaryKey: true,
        references: { model: 'agents', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      client_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        primaryKey: true,
        references: { model: 'clients', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      assigned_at: { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });
    // The composite primary key already indexes (agent_id, client_id);
    // this index speeds up the reverse lookup "agents of a client".
    await queryInterface.addIndex('agent_clients', ['client_id'], { name: 'idx_agent_clients_client' });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('agent_clients');
  },
};
