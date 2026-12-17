'use strict';

const { initPostgresModels } = require('./models/postgres');
const { Property } = require('./models/mongo/property.model');
const { Viewing } = require('./models/mongo/viewing.model');

const { UserRepository } = require('./repositories/user.repository');
const { AgentRepository } = require('./repositories/agent.repository');
const { ClientRepository } = require('./repositories/client.repository');
const { ContractRepository } = require('./repositories/contract.repository');
const { PropertyRepository } = require('./repositories/property.repository');
const { ViewingRepository } = require('./repositories/viewing.repository');

const { AuthService } = require('./services/auth.service');
const { UserService } = require('./services/user.service');
const { PropertyService } = require('./services/property.service');
const { AgentService } = require('./services/agent.service');
const { ClientService } = require('./services/client.service');
const { ContractService } = require('./services/contract.service');
const { ViewingService } = require('./services/viewing.service');
const { HealthService } = require('./services/health.service');

const controllersModule = require('./controllers');
const { createAuthMiddleware } = require('./middlewares/auth');
const { PasswordHasher, TokenService } = require('./utils/security');

/**
 * Composition root (dependency injection).
 * The ONLY place where concrete classes are wired together:
 *   models -> repositories -> services -> controllers.
 * Every class receives its dependencies through the constructor, so in unit
 * tests any of them can be replaced with a mock.
 */
function createContainer({
  config,
  logger,
  sequelize,
  mongoConnection,
  lifecycle = { shuttingDown: false },
}) {
  const models = { ...initPostgresModels(sequelize), Property, Viewing };

  const repositories = {
    userRepository: new UserRepository(models),
    agentRepository: new AgentRepository(models),
    clientRepository: new ClientRepository(models),
    contractRepository: new ContractRepository(models),
    propertyRepository: new PropertyRepository(models),
    viewingRepository: new ViewingRepository(models),
  };

  const runInTransaction = (work) => sequelize.transaction(work);
  const passwordHasher = new PasswordHasher(config.auth.bcryptSaltRounds);
  const tokenService = new TokenService(config.auth);

  const services = {
    authService: new AuthService({ ...repositories, passwordHasher, tokenService }),
    userService: new UserService(repositories),
    propertyService: new PropertyService(repositories),
    agentService: new AgentService(repositories),
    clientService: new ClientService(repositories),
    contractService: new ContractService({ ...repositories, runInTransaction, logger }),
    viewingService: new ViewingService(repositories),
    healthService: new HealthService({ sequelize, mongoConnection, lifecycle }),
  };

  const controllers = {
    authController: new controllersModule.AuthController(services),
    userController: new controllersModule.UserController(services),
    propertyController: new controllersModule.PropertyController(services),
    agentController: new controllersModule.AgentController(services),
    clientController: new controllersModule.ClientController(services),
    contractController: new controllersModule.ContractController(services),
    viewingController: new controllersModule.ViewingController(services),
    healthController: new controllersModule.HealthController(services),
  };

  return {
    config,
    logger,
    models,
    repositories,
    services,
    controllers,
    authMiddleware: createAuthMiddleware({ tokenService }),
    tokenService,
    passwordHasher,
  };
}

module.exports = { createContainer };
