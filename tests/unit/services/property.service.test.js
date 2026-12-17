'use strict';

const { PropertyService } = require('../../../src/services/property.service');
const { NotFoundError, ConflictError, BusinessRuleError } = require('../../../src/utils/errors');

const ID = '64b7f0c2a1b2c3d4e5f60718';

function propertyEntity(overrides = {}) {
  const entity = {
    id: ID,
    status: 'available',
    listingType: 'sale',
    price: 100,
    currency: 'USD',
    listingAgentId: 1,
    priceHistory: [],
    ...overrides,
  };
  entity.set = jest.fn((changes) => Object.assign(entity, changes));
  return entity;
}

function setup() {
  const repos = {
    propertyRepository: {
      findPage: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      findById: jest.fn().mockResolvedValue(propertyEntity()),
      create: jest.fn((data) => Promise.resolve({ id: ID, ...data })),
      save: jest.fn((doc) => Promise.resolve(doc)),
      deleteById: jest.fn().mockResolvedValue(true),
    },
    agentRepository: { findById: jest.fn().mockResolvedValue({ id: 1, isActive: true }) },
    contractRepository: { findOpenByPropertyId: jest.fn().mockResolvedValue(null) },
    viewingRepository: { deleteByPropertyId: jest.fn().mockResolvedValue(0) },
  };
  return { service: new PropertyService(repos), repos };
}

describe('PropertyService', () => {
  test('list translates sort and filters for the repository', async () => {
    const { service, repos } = setup();
    await service.list({ page: 2, limit: 5, sort: '-price', city: 'Tashkent' });
    expect(repos.propertyRepository.findPage).toHaveBeenCalledWith({
      filters: { city: 'Tashkent' },
      sort: { price: -1 },
      page: 2,
      limit: 5,
    });
  });

  test('create starts the price history and records the author', async () => {
    const { service, repos } = setup();
    const created = await service.create({ title: 'Flat', price: 500, listingAgentId: 1 }, { id: 7 });
    expect(created.status).toBe('available');
    expect(created.priceHistory).toEqual([{ price: 500, changedAt: expect.any(Date) }]);
    expect(created.createdBy).toBe(7);
    expect(repos.agentRepository.findById).toHaveBeenCalledWith(1);
  });

  test('create requires an existing, active listing agent', async () => {
    const { service, repos } = setup();
    repos.agentRepository.findById.mockResolvedValueOnce(null);
    await expect(service.create({ listingAgentId: 9 })).rejects.toBeInstanceOf(NotFoundError);
    repos.agentRepository.findById.mockResolvedValueOnce({ id: 9, isActive: false });
    await expect(service.create({ listingAgentId: 9 })).rejects.toBeInstanceOf(BusinessRuleError);
  });

  test('getById throws 404 when missing', async () => {
    const { service, repos } = setup();
    repos.propertyRepository.findById.mockResolvedValue(null);
    await expect(service.getById(ID)).rejects.toBeInstanceOf(NotFoundError);
  });

  test('update appends to price history when the price changes', async () => {
    const { service, repos } = setup();
    const property = propertyEntity();
    repos.propertyRepository.findById.mockResolvedValue(property);
    await service.update(ID, { price: 120, title: 'New title' });
    expect(property.priceHistory).toEqual([{ price: 120, changedAt: expect.any(Date) }]);
    expect(property.set).toHaveBeenCalledWith({ price: 120, title: 'New title' });
    expect(repos.propertyRepository.save).toHaveBeenCalledWith(property);
  });

  test('update without a price change does not touch history or contracts', async () => {
    const { service, repos } = setup();
    const property = propertyEntity();
    repos.propertyRepository.findById.mockResolvedValue(property);
    await service.update(ID, { title: 'Only title', price: 100 });
    expect(property.priceHistory).toHaveLength(0);
    expect(repos.contractRepository.findOpenByPropertyId).not.toHaveBeenCalled();
  });

  test('price and status are locked while a contract is open', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findOpenByPropertyId.mockResolvedValue({ id: 5 });
    await expect(service.update(ID, { price: 999 })).rejects.toThrow(
      'cannot be changed while contract #5 is open',
    );
  });

  test('changing the listing agent validates the new agent', async () => {
    const { service, repos } = setup();
    repos.agentRepository.findById.mockResolvedValue({ id: 2, isActive: false });
    await expect(service.update(ID, { listingAgentId: 2 })).rejects.toBeInstanceOf(BusinessRuleError);
  });

  test('delete removes viewings too, but not while a contract is open', async () => {
    const { service, repos } = setup();
    await service.delete(ID);
    expect(repos.viewingRepository.deleteByPropertyId).toHaveBeenCalledWith(ID);
    expect(repos.propertyRepository.deleteById).toHaveBeenCalledWith(ID);

    repos.contractRepository.findOpenByPropertyId.mockResolvedValue({ id: 3 });
    await expect(service.delete(ID)).rejects.toBeInstanceOf(ConflictError);
  });
});
