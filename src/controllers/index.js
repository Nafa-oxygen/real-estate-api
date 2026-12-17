'use strict';

const { AuthController } = require('./auth.controller');
const { UserController } = require('./user.controller');
const { PropertyController } = require('./property.controller');
const { ClientController } = require('./client.controller');
const { AgentController } = require('./agent.controller');
const { ContractController } = require('./contract.controller');
const { ViewingController } = require('./viewing.controller');
const { HealthController } = require('./health.controller');

module.exports = {
  AuthController,
  UserController,
  PropertyController,
  ClientController,
  AgentController,
  ContractController,
  ViewingController,
  HealthController,
};
