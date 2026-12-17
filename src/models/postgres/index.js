'use strict';

const { DataTypes } = require('sequelize');

/** DECIMAL columns come back from PostgreSQL as strings; expose them as numbers. */
function decimalGetter(field) {
  return function getDecimal() {
    const raw = this.getDataValue(field);
    return raw === null || raw === undefined ? raw : Number(raw);
  };
}

const USER_ROLES = ['admin', 'user'];
const CLIENT_TYPES = ['buyer', 'seller', 'tenant', 'landlord'];
const CONTRACT_TYPES = ['sale', 'rent'];
const CONTRACT_STATUSES = ['draft', 'active', 'completed', 'cancelled'];

/**
 * Defines the relational models and their associations.
 * The physical schema is created by migrations (src/db/migrations); the models
 * describe the same tables for the ORM.
 */
function initPostgresModels(sequelize) {
  const User = sequelize.define(
    'User',
    {
      name: { type: DataTypes.STRING(100), allowNull: false },
      email: {
        type: DataTypes.STRING(255),
        allowNull: false,
        unique: true,
        set(value) {
          this.setDataValue('email', String(value).trim().toLowerCase());
        },
      },
      passwordHash: { type: DataTypes.STRING(255), allowNull: false },
      role: { type: DataTypes.ENUM(...USER_ROLES), allowNull: false, defaultValue: 'user' },
    },
    {
      tableName: 'users',
      defaultScope: { attributes: { exclude: ['passwordHash'] } },
      scopes: { withPassword: { attributes: { include: ['passwordHash'] } } },
    },
  );
  // Defence in depth: the hash never leaves the API even if it was loaded.
  User.prototype.toJSON = function toJSON() {
    const values = { ...this.get() };
    delete values.passwordHash;
    return values;
  };

  const Agent = sequelize.define(
    'Agent',
    {
      firstName: { type: DataTypes.STRING(100), allowNull: false },
      lastName: { type: DataTypes.STRING(100), allowNull: false },
      email: { type: DataTypes.STRING(255), allowNull: false, unique: true },
      phone: { type: DataTypes.STRING(30) },
      licenseNumber: { type: DataTypes.STRING(30), allowNull: false, unique: true },
      commissionRate: {
        type: DataTypes.DECIMAL(4, 2),
        allowNull: false,
        defaultValue: 3,
        validate: { min: 0, max: 10 },
        get: decimalGetter('commissionRate'),
      },
      dealsClosed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'agents' },
  );

  const Client = sequelize.define(
    'Client',
    {
      firstName: { type: DataTypes.STRING(100), allowNull: false },
      lastName: { type: DataTypes.STRING(100), allowNull: false },
      email: { type: DataTypes.STRING(255), allowNull: false, unique: true },
      phone: { type: DataTypes.STRING(30) },
      type: { type: DataTypes.ENUM(...CLIENT_TYPES), allowNull: false },
      budgetMin: { type: DataTypes.DECIMAL(14, 2), get: decimalGetter('budgetMin') },
      budgetMax: { type: DataTypes.DECIMAL(14, 2), get: decimalGetter('budgetMax') },
    },
    { tableName: 'clients' },
  );

  const AgentClient = sequelize.define(
    'AgentClient',
    {
      agentId: { type: DataTypes.INTEGER, primaryKey: true },
      clientId: { type: DataTypes.INTEGER, primaryKey: true },
      assignedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    },
    { tableName: 'agent_clients', timestamps: false },
  );

  const Contract = sequelize.define(
    'Contract',
    {
      propertyId: { type: DataTypes.STRING(24), allowNull: false },
      agentId: { type: DataTypes.INTEGER, allowNull: false },
      clientId: { type: DataTypes.INTEGER, allowNull: false },
      type: { type: DataTypes.ENUM(...CONTRACT_TYPES), allowNull: false },
      status: { type: DataTypes.ENUM(...CONTRACT_STATUSES), allowNull: false, defaultValue: 'draft' },
      price: { type: DataTypes.DECIMAL(14, 2), allowNull: false, get: decimalGetter('price') },
      commissionAmount: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
        get: decimalGetter('commissionAmount'),
      },
      startDate: { type: DataTypes.DATEONLY, allowNull: false },
      endDate: { type: DataTypes.DATEONLY },
      signedAt: { type: DataTypes.DATE },
      notes: { type: DataTypes.TEXT },
    },
    { tableName: 'contracts' },
  );

  // Many-to-one: every contract belongs to exactly one agent and one client.
  Contract.belongsTo(Agent, { as: 'agent', foreignKey: 'agentId', onDelete: 'RESTRICT' });
  Contract.belongsTo(Client, { as: 'client', foreignKey: 'clientId', onDelete: 'RESTRICT' });
  Agent.hasMany(Contract, { as: 'contracts', foreignKey: 'agentId' });
  Client.hasMany(Contract, { as: 'contracts', foreignKey: 'clientId' });

  // Many-to-many: an agent works with many clients, a client may work with several agents.
  Agent.belongsToMany(Client, {
    through: AgentClient,
    as: 'clients',
    foreignKey: 'agentId',
    otherKey: 'clientId',
  });
  Client.belongsToMany(Agent, {
    through: AgentClient,
    as: 'agents',
    foreignKey: 'clientId',
    otherKey: 'agentId',
  });

  return { User, Agent, Client, AgentClient, Contract };
}

module.exports = {
  initPostgresModels,
  USER_ROLES,
  CLIENT_TYPES,
  CONTRACT_TYPES,
  CONTRACT_STATUSES,
};
