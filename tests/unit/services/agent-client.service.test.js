'use strict';

const { AgentService } = require('../../../src/services/agent.service');
const { ClientService } = require('../../../src/services/client.service');
const { NotFoundError, ConflictError, BusinessRuleError } = require('../../../src/utils/errors');

function agentSetup() {
  const repos = {
    agentRepository: {
      findPage: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      findById: jest.fn().mockResolvedValue({ id: 1, email: 'a@x.uz', licenseNumber: 'RE-1' }),
      findByEmailOrLicense: jest.fn().mockResolvedValue(null),
      create: jest.fn((data) => Promise.resolve({ id: 1, ...data })),
      update: jest.fn((entity, changes) => Promise.resolve({ ...entity, ...changes })),
      deleteById: jest.fn().mockResolvedValue(true),
      findClientsPage: jest.fn().mockResolvedValue({ items: [{ id: 3 }], total: 1 }),
      isClientAssigned: jest.fn().mockResolvedValue(false),
      assignClient: jest.fn().mockResolvedValue(true),
      unassignClient: jest.fn().mockResolvedValue(true),
    },
    clientRepository: { findById: jest.fn().mockResolvedValue({ id: 3 }) },
    contractRepository: { countByAgentId: jest.fn().mockResolvedValue(0) },
  };
  return { service: new AgentService(repos), repos };
}

describe('AgentService', () => {
  test('list uses the default sort by name', async () => {
    const { service, repos } = agentSetup();
    await service.list({ page: 1, limit: 10 });
    expect(repos.agentRepository.findPage).toHaveBeenCalledWith({
      filters: {},
      order: [
        ['lastName', 'ASC'],
        ['firstName', 'ASC'],
      ],
      page: 1,
      limit: 10,
    });
  });

  test('create rejects duplicate email or licence number', async () => {
    const { service, repos } = agentSetup();
    repos.agentRepository.findByEmailOrLicense.mockResolvedValue({ email: 'a@x.uz', licenseNumber: 'RE-2' });
    await expect(service.create({ email: 'a@x.uz', licenseNumber: 'RE-9' })).rejects.toThrow('this email');
    repos.agentRepository.findByEmailOrLicense.mockResolvedValue({
      email: 'other@x.uz',
      licenseNumber: 'RE-9',
    });
    await expect(service.create({ email: 'a@x.uz', licenseNumber: 'RE-9' })).rejects.toThrow(
      'this licenseNumber',
    );
  });

  test('update checks uniqueness only for changed fields', async () => {
    const { service, repos } = agentSetup();
    await service.update(1, { email: 'a@x.uz', phone: '+998901112233' });
    expect(repos.agentRepository.findByEmailOrLicense).not.toHaveBeenCalled();
    await service.update(1, { email: 'new@x.uz' });
    expect(repos.agentRepository.findByEmailOrLicense).toHaveBeenCalledWith('new@x.uz', null);
  });

  test('delete is refused while the agent has contracts', async () => {
    const { service, repos } = agentSetup();
    repos.contractRepository.countByAgentId.mockResolvedValue(2);
    await expect(service.delete(1)).rejects.toThrow('cannot be deleted; set isActive=false instead');
    repos.contractRepository.countByAgentId.mockResolvedValue(0);
    await service.delete(1);
    expect(repos.agentRepository.deleteById).toHaveBeenCalledWith(1);
  });

  test('getById throws 404 for unknown agents', async () => {
    const { service, repos } = agentSetup();
    repos.agentRepository.findById.mockResolvedValue(null);
    await expect(service.getById(5)).rejects.toBeInstanceOf(NotFoundError);
  });

  test('many-to-many: list, assign and unassign clients', async () => {
    const { service, repos } = agentSetup();
    const page = await service.listClients(1, { page: 1, limit: 10 });
    expect(page.meta.total).toBe(1);

    await service.assignClient(1, 3);
    expect(repos.agentRepository.assignClient).toHaveBeenCalledWith(1, 3);

    repos.agentRepository.isClientAssigned.mockResolvedValue(true);
    await expect(service.assignClient(1, 3)).rejects.toBeInstanceOf(ConflictError);

    repos.clientRepository.findById.mockResolvedValue(null);
    await expect(service.assignClient(1, 99)).rejects.toBeInstanceOf(NotFoundError);

    await service.unassignClient(1, 3);
    repos.agentRepository.unassignClient.mockResolvedValue(false);
    await expect(service.unassignClient(1, 3)).rejects.toBeInstanceOf(NotFoundError);
  });
});

function clientSetup() {
  const repos = {
    clientRepository: {
      findPage: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      findByIdWithAgents: jest.fn().mockResolvedValue({ id: 1, agents: [] }),
      findById: jest.fn().mockResolvedValue({ id: 1, email: 'c@x.uz', budgetMin: 100, budgetMax: 200 }),
      findByEmail: jest.fn().mockResolvedValue(null),
      create: jest.fn((data) => Promise.resolve({ id: 1, ...data })),
      update: jest.fn((entity, changes) => Promise.resolve({ ...entity, ...changes })),
      deleteById: jest.fn().mockResolvedValue(true),
    },
    contractRepository: { countByClientId: jest.fn().mockResolvedValue(0) },
  };
  return { service: new ClientService(repos), repos };
}

describe('ClientService', () => {
  test('budget range is validated on create and against existing values on update', async () => {
    const { service } = clientSetup();
    await expect(service.create({ budgetMin: 500, budgetMax: 100 })).rejects.toBeInstanceOf(
      BusinessRuleError,
    );
    await expect(service.update(1, { budgetMax: 50 })).rejects.toBeInstanceOf(BusinessRuleError);
    await expect(service.update(1, { budgetMax: 300 })).resolves.toMatchObject({ budgetMax: 300 });
    await expect(service.update(1, { budgetMin: null })).resolves.toMatchObject({ budgetMin: null });
  });

  test('email must be unique', async () => {
    const { service, repos } = clientSetup();
    repos.clientRepository.findByEmail.mockResolvedValue({ id: 2 });
    await expect(service.create({ email: 'c@x.uz' })).rejects.toBeInstanceOf(ConflictError);
    await expect(service.update(1, { email: 'taken@x.uz' })).rejects.toBeInstanceOf(ConflictError);
  });

  test('getById returns the client with agents and 404s for unknown ids', async () => {
    const { service, repos } = clientSetup();
    await expect(service.getById(1)).resolves.toEqual({ id: 1, agents: [] });
    repos.clientRepository.findByIdWithAgents.mockResolvedValue(null);
    await expect(service.getById(2)).rejects.toBeInstanceOf(NotFoundError);
  });

  test('delete is refused for clients with contracts', async () => {
    const { service, repos } = clientSetup();
    repos.contractRepository.countByClientId.mockResolvedValue(1);
    await expect(service.delete(1)).rejects.toBeInstanceOf(ConflictError);
    repos.contractRepository.countByClientId.mockResolvedValue(0);
    await service.delete(1);
    expect(repos.clientRepository.deleteById).toHaveBeenCalledWith(1);
    repos.clientRepository.findById.mockResolvedValue(null);
    await expect(service.delete(9)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.update(9, { phone: '1' })).rejects.toBeInstanceOf(NotFoundError);
  });

  test('list returns page metadata', async () => {
    const { service } = clientSetup();
    const result = await service.list({ page: 1, limit: 10, type: 'buyer' });
    expect(result).toEqual({ items: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } });
  });
});
