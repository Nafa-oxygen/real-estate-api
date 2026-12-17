'use strict';

const { AuthService } = require('../../../src/services/auth.service');
const { UserService } = require('../../../src/services/user.service');
const { HealthService } = require('../../../src/services/health.service');
const {
  ConflictError,
  UnauthorizedError,
  NotFoundError,
  BusinessRuleError,
} = require('../../../src/utils/errors');

function userEntity(overrides = {}) {
  const user = { id: 1, name: 'Nafisa', email: 'n@x.uz', role: 'user', passwordHash: 'hash', ...overrides };
  user.toJSON = () => {
    const { passwordHash, toJSON, ...rest } = user; // eslint-disable-line no-unused-vars
    return rest;
  };
  return user;
}

function authSetup() {
  const userRepository = {
    findByEmail: jest.fn().mockResolvedValue(null),
    findById: jest.fn().mockResolvedValue(userEntity()),
    create: jest.fn((data) => Promise.resolve(userEntity(data))),
  };
  const passwordHasher = {
    hash: jest.fn().mockResolvedValue('hashed'),
    compare: jest.fn().mockResolvedValue(true),
  };
  const tokenService = { sign: jest.fn().mockReturnValue('jwt-token') };
  return {
    service: new AuthService({ userRepository, passwordHasher, tokenService }),
    userRepository,
    passwordHasher,
  };
}

describe('AuthService', () => {
  test('register hashes the password, forces role "user" and returns a token', async () => {
    const { service, userRepository, passwordHasher } = authSetup();
    const session = await service.register({ name: 'Nafisa', email: 'n@x.uz', password: 'Password1' });
    expect(passwordHasher.hash).toHaveBeenCalledWith('Password1');
    expect(userRepository.create).toHaveBeenCalledWith({
      name: 'Nafisa',
      email: 'n@x.uz',
      passwordHash: 'hashed',
      role: 'user',
    });
    expect(session).toEqual({
      user: expect.not.objectContaining({ passwordHash: expect.anything() }),
      token: 'jwt-token',
      tokenType: 'Bearer',
    });
  });

  test('register rejects an existing email', async () => {
    const { service, userRepository } = authSetup();
    userRepository.findByEmail.mockResolvedValue(userEntity());
    await expect(service.register({ email: 'n@x.uz' })).rejects.toBeInstanceOf(ConflictError);
  });

  test('login succeeds with correct credentials', async () => {
    const { service, userRepository } = authSetup();
    userRepository.findByEmail.mockResolvedValue(userEntity());
    await expect(service.login({ email: 'n@x.uz', password: 'Password1' })).resolves.toMatchObject({
      token: 'jwt-token',
    });
    expect(userRepository.findByEmail).toHaveBeenCalledWith('n@x.uz', { withPassword: true });
  });

  test('login gives the same error for unknown email and wrong password', async () => {
    const { service, userRepository, passwordHasher } = authSetup();
    passwordHasher.compare.mockResolvedValue(false);
    await expect(service.login({ email: 'x@x.uz', password: 'p' })).rejects.toThrow(
      'Invalid email or password',
    );
    expect(passwordHasher.compare).toHaveBeenCalled(); // compared against a dummy hash (timing safety)

    userRepository.findByEmail.mockResolvedValue(userEntity());
    await expect(service.login({ email: 'n@x.uz', password: 'bad' })).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  test('getProfile returns the user or 404', async () => {
    const { service, userRepository } = authSetup();
    await expect(service.getProfile(1)).resolves.toMatchObject({ id: 1 });
    userRepository.findById.mockResolvedValue(null);
    await expect(service.getProfile(2)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('UserService', () => {
  const userRepository = {
    findPage: jest.fn().mockResolvedValue({ items: [{ id: 1 }], total: 1 }),
    findById: jest.fn(),
    update: jest.fn((user, changes) => Promise.resolve({ ...user, ...changes })),
  };
  const service = new UserService({ userRepository });

  test('lists users with page metadata', async () => {
    const result = await service.list({ page: 1, limit: 10, role: 'admin' });
    expect(result.meta.total).toBe(1);
    expect(userRepository.findPage).toHaveBeenCalledWith(
      expect.objectContaining({ filters: { role: 'admin' } }),
    );
  });

  test('changes the role of another user', async () => {
    userRepository.findById.mockResolvedValue({ id: 2, role: 'user' });
    await expect(service.changeRole(2, 'admin', 1)).resolves.toEqual({ id: 2, role: 'admin' });
  });

  test('admins cannot change their own role; unknown users give 404', async () => {
    await expect(service.changeRole(1, 'user', 1)).rejects.toBeInstanceOf(BusinessRuleError);
    userRepository.findById.mockResolvedValue(null);
    await expect(service.changeRole(5, 'admin', 1)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('HealthService', () => {
  const healthyMongo = {
    readyState: 1,
    db: { admin: () => ({ ping: jest.fn().mockResolvedValue({ ok: 1 }) }) },
  };

  test('liveness reports uptime and version', () => {
    const service = new HealthService({ sequelize: {}, mongoConnection: healthyMongo });
    expect(service.liveness()).toMatchObject({ status: 'ok', version: expect.any(String) });
  });

  test('readiness is ok when both databases answer', async () => {
    const service = new HealthService({
      sequelize: { query: jest.fn().mockResolvedValue([]) },
      mongoConnection: healthyMongo,
    });
    const report = await service.readiness();
    expect(report.status).toBe('ok');
    expect(report.checks.postgres.status).toBe('up');
    expect(report.checks.mongodb.status).toBe('up');
  });

  test('readiness fails when a database is down, times out, or the app is shutting down', async () => {
    const down = new HealthService({
      sequelize: { query: jest.fn().mockRejectedValue(new Error('connection refused')) },
      mongoConnection: { readyState: 0 },
    });
    const report = await down.readiness();
    expect(report.status).toBe('error');
    expect(report.checks.postgres).toEqual({ status: 'down', error: 'connection refused' });
    expect(report.checks.mongodb.status).toBe('down');

    const slow = new HealthService({
      sequelize: { query: () => new Promise(() => {}) },
      mongoConnection: healthyMongo,
      timeoutMs: 20,
    });
    expect((await slow.readiness()).checks.postgres.error).toMatch(/Timed out/);

    const stopping = new HealthService({
      sequelize: { query: jest.fn().mockResolvedValue([]) },
      mongoConnection: healthyMongo,
      lifecycle: { shuttingDown: true },
    });
    expect((await stopping.readiness()).status).toBe('error');
  });
});
