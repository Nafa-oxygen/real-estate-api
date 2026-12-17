'use strict';

const { ContractService } = require('../../../src/services/contract.service');
const { NotFoundError, ConflictError, BusinessRuleError } = require('../../../src/utils/errors');

const PROPERTY_ID = '64b7f0c2a1b2c3d4e5f60718';
const transaction = { id: 'tx' };

function contractEntity(overrides = {}) {
  const entity = {
    id: 1,
    propertyId: PROPERTY_ID,
    agentId: 2,
    clientId: 3,
    type: 'sale',
    status: 'draft',
    price: 100000,
    startDate: '2027-01-01',
    endDate: null,
    ...overrides,
  };
  entity.toJSON = () => ({ ...entity });
  return entity;
}

function setup() {
  const repos = {
    contractRepository: {
      findPage: jest.fn(),
      findById: jest.fn(),
      findOpenByPropertyId: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn().mockResolvedValue(),
      deleteById: jest.fn().mockResolvedValue(true),
    },
    agentRepository: {
      findById: jest.fn().mockResolvedValue({ id: 2, isActive: true, commissionRate: 3 }),
      assignClient: jest.fn().mockResolvedValue(true),
      incrementDealsClosed: jest.fn().mockResolvedValue(),
    },
    clientRepository: { findById: jest.fn().mockResolvedValue({ id: 3 }) },
    propertyRepository: {
      findById: jest.fn().mockResolvedValue({ id: PROPERTY_ID, status: 'available', listingType: 'sale' }),
      findByIds: jest
        .fn()
        .mockResolvedValue([
          { id: PROPERTY_ID, title: 'Flat', status: 'reserved', address: { city: 'Tashkent' } },
        ]),
      updateStatus: jest.fn().mockResolvedValue({}),
    },
  };
  const runInTransaction = jest.fn((work) => work(transaction));
  const logger = { error: jest.fn() };
  const service = new ContractService({ ...repos, runInTransaction, logger });
  return { service, repos, runInTransaction, logger };
}

const saleInput = {
  propertyId: PROPERTY_ID,
  agentId: 2,
  clientId: 3,
  type: 'sale',
  price: 100000,
  startDate: '2027-01-01',
};

describe('ContractService.create', () => {
  test('creates a draft in a transaction, computes commission, links agent and client, reserves the property', async () => {
    const { service, repos, runInTransaction } = setup();
    repos.contractRepository.create.mockResolvedValue(contractEntity());
    repos.contractRepository.findById.mockResolvedValue(contractEntity());

    const result = await service.create(saleInput);

    expect(runInTransaction).toHaveBeenCalledTimes(1);
    expect(repos.agentRepository.findById).toHaveBeenCalledWith(2, { transaction, lock: true });
    expect(repos.contractRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'draft', commissionAmount: 3000 }),
      { transaction },
    );
    expect(repos.agentRepository.assignClient).toHaveBeenCalledWith(2, 3, { transaction });
    expect(repos.propertyRepository.updateStatus).toHaveBeenCalledWith(PROPERTY_ID, 'reserved');
    expect(result.property).toEqual({ id: PROPERTY_ID, title: 'Flat', status: 'reserved', city: 'Tashkent' });
  });

  test.each([
    ['property does not exist', (r) => r.propertyRepository.findById.mockResolvedValue(null), NotFoundError],
    [
      'property is not available',
      (r) => r.propertyRepository.findById.mockResolvedValue({ status: 'sold', listingType: 'sale' }),
      ConflictError,
    ],
    [
      'contract type differs from listing',
      (r) => r.propertyRepository.findById.mockResolvedValue({ status: 'available', listingType: 'rent' }),
      BusinessRuleError,
    ],
    ['client does not exist', (r) => r.clientRepository.findById.mockResolvedValue(null), NotFoundError],
    ['agent does not exist', (r) => r.agentRepository.findById.mockResolvedValue(null), NotFoundError],
    [
      'agent is inactive',
      (r) => r.agentRepository.findById.mockResolvedValue({ id: 2, isActive: false }),
      BusinessRuleError,
    ],
    [
      'property already has an open contract',
      (r) => r.contractRepository.findOpenByPropertyId.mockResolvedValue({ id: 9 }),
      ConflictError,
    ],
  ])('rejects when %s', async (_, arrange, ErrorType) => {
    const { service, repos } = setup();
    arrange(repos);
    await expect(service.create(saleInput)).rejects.toBeInstanceOf(ErrorType);
    expect(repos.propertyRepository.updateStatus).not.toHaveBeenCalled();
  });

  test('validates contract dates', async () => {
    const { service, repos } = setup();
    repos.propertyRepository.findById.mockResolvedValue({
      id: PROPERTY_ID,
      status: 'available',
      listingType: 'rent',
    });
    const rent = { ...saleInput, type: 'rent' };
    await expect(service.create(rent)).rejects.toThrow('Rent contracts require an endDate');
    await expect(service.create({ ...rent, endDate: '2026-12-01' })).rejects.toThrow(
      'endDate must be after startDate',
    );

    repos.propertyRepository.findById.mockResolvedValue({
      id: PROPERTY_ID,
      status: 'available',
      listingType: 'sale',
    });
    await expect(service.create({ ...saleInput, endDate: '2028-01-01' })).rejects.toThrow(
      'must not have an endDate',
    );
  });

  test('a MongoDB failure aborts the SQL transaction (error propagates, nothing to restore)', async () => {
    const { service, repos } = setup();
    repos.contractRepository.create.mockResolvedValue(contractEntity());
    repos.propertyRepository.updateStatus.mockRejectedValueOnce(new Error('mongo down'));
    await expect(service.create(saleInput)).rejects.toThrow('mongo down');
    expect(repos.propertyRepository.updateStatus).toHaveBeenCalledTimes(1);
  });

  test('restores the property status when the SQL commit fails after MongoDB was updated', async () => {
    const { service, repos, runInTransaction, logger } = setup();
    repos.contractRepository.create.mockResolvedValue(contractEntity());
    runInTransaction.mockImplementation(async (work) => {
      await work(transaction);
      throw new Error('commit failed');
    });
    repos.propertyRepository.updateStatus
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('restore failed'));

    await expect(service.create(saleInput)).rejects.toThrow('commit failed');
    expect(repos.propertyRepository.updateStatus).toHaveBeenNthCalledWith(1, PROPERTY_ID, 'reserved');
    expect(repos.propertyRepository.updateStatus).toHaveBeenNthCalledWith(2, PROPERTY_ID, 'available');
    expect(logger.error).toHaveBeenCalled();
  });
});

describe('ContractService status changes', () => {
  test('sign: draft -> active, increments closed deals and marks a sale as sold', async () => {
    const { service, repos } = setup();
    const draft = contractEntity();
    repos.contractRepository.findById.mockResolvedValue(draft);
    repos.propertyRepository.findById.mockResolvedValue({ id: PROPERTY_ID, status: 'reserved' });

    await service.sign(1);

    expect(repos.agentRepository.incrementDealsClosed).toHaveBeenCalledWith(2, { transaction });
    expect(repos.contractRepository.update).toHaveBeenCalledWith(
      draft,
      expect.objectContaining({ status: 'active', signedAt: expect.any(Date) }),
      { transaction },
    );
    expect(repos.propertyRepository.updateStatus).toHaveBeenCalledWith(PROPERTY_ID, 'sold');
  });

  test('sign: a rent contract marks the property as rented', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findById.mockResolvedValue(
      contractEntity({ type: 'rent', endDate: '2028-01-01' }),
    );
    repos.propertyRepository.findById.mockResolvedValue({ id: PROPERTY_ID, status: 'reserved' });
    await service.sign(1);
    expect(repos.propertyRepository.updateStatus).toHaveBeenCalledWith(PROPERTY_ID, 'rented');
  });

  test('rejects invalid transitions', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findById.mockResolvedValue(contractEntity({ status: 'completed' }));
    await expect(service.sign(1)).rejects.toThrow("cannot change from 'completed' to 'active'");
    await expect(service.cancel(1)).rejects.toBeInstanceOf(ConflictError);
  });

  test('cancel of an active contract decrements closed deals and frees the property', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findById.mockResolvedValue(contractEntity({ status: 'active' }));
    repos.propertyRepository.findById.mockResolvedValue({ id: PROPERTY_ID, status: 'sold' });
    await service.cancel(1);
    expect(repos.agentRepository.incrementDealsClosed).toHaveBeenCalledWith(2, { by: -1, transaction });
    expect(repos.propertyRepository.updateStatus).toHaveBeenCalledWith(PROPERTY_ID, 'available');
  });

  test('cancel of a draft does not touch closed deals', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findById.mockResolvedValue(contractEntity());
    repos.propertyRepository.findById.mockResolvedValue({ id: PROPERTY_ID, status: 'reserved' });
    await service.cancel(1);
    expect(repos.agentRepository.incrementDealsClosed).not.toHaveBeenCalled();
  });

  test('complete of a sale keeps the property sold (no MongoDB update needed)', async () => {
    const { service, repos, runInTransaction } = setup();
    repos.contractRepository.findById.mockResolvedValue(contractEntity({ status: 'active' }));
    repos.propertyRepository.findById.mockResolvedValue({ id: PROPERTY_ID, status: 'sold' });
    await service.complete(1);
    expect(runInTransaction).toHaveBeenCalled();
    expect(repos.propertyRepository.updateStatus).not.toHaveBeenCalled();
  });

  test('complete of a lease makes the property available again', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findById.mockResolvedValue(contractEntity({ status: 'active', type: 'rent' }));
    repos.propertyRepository.findById.mockResolvedValue({ id: PROPERTY_ID, status: 'rented' });
    await service.complete(1);
    expect(repos.propertyRepository.updateStatus).toHaveBeenCalledWith(PROPERTY_ID, 'available');
  });

  test('throws 404 for unknown contracts', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findById.mockResolvedValue(null);
    await expect(service.sign(99)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.getById(99)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('ContractService.update and delete', () => {
  test('only draft contracts can be edited', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findById.mockResolvedValue(contractEntity({ status: 'active' }));
    await expect(service.update(1, { price: 5 })).rejects.toBeInstanceOf(ConflictError);
  });

  test('changing the price recalculates the commission', async () => {
    const { service, repos } = setup();
    const draft = contractEntity();
    repos.contractRepository.findById.mockResolvedValue(draft);
    await service.update(1, { price: 200000 });
    expect(repos.contractRepository.update).toHaveBeenCalledWith(draft, {
      price: 200000,
      commissionAmount: 6000,
    });
  });

  test('editing dates re-validates them', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findById.mockResolvedValue(
      contractEntity({ type: 'rent', endDate: '2028-01-01' }),
    );
    await expect(service.update(1, { endDate: '2026-01-01' })).rejects.toBeInstanceOf(BusinessRuleError);
  });

  test('active contracts cannot be deleted', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findById.mockResolvedValue(contractEntity({ status: 'active' }));
    await expect(service.delete(1)).rejects.toBeInstanceOf(ConflictError);
  });

  test('deleting a draft frees the property; deleting a cancelled contract just removes it', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findById.mockResolvedValueOnce(contractEntity());
    repos.propertyRepository.findById.mockResolvedValue({ id: PROPERTY_ID, status: 'reserved' });
    await service.delete(1);
    expect(repos.contractRepository.deleteById).toHaveBeenCalledWith(1, { transaction });
    expect(repos.propertyRepository.updateStatus).toHaveBeenCalledWith(PROPERTY_ID, 'available');

    repos.contractRepository.findById.mockResolvedValueOnce(contractEntity({ status: 'cancelled' }));
    await service.delete(1);
    expect(repos.contractRepository.deleteById).toHaveBeenLastCalledWith(1);
  });
});

describe('ContractService.list', () => {
  test('returns contracts with a property summary from MongoDB and page metadata', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findPage.mockResolvedValue({ items: [contractEntity()], total: 1 });
    const result = await service.list({ page: 1, limit: 10, status: 'draft' });
    expect(repos.contractRepository.findPage).toHaveBeenCalledWith({
      filters: { status: 'draft' },
      order: [['createdAt', 'DESC']],
      page: 1,
      limit: 10,
    });
    expect(result.items[0].property.title).toBe('Flat');
    expect(result.meta).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
  });

  test('handles empty pages and deleted properties', async () => {
    const { service, repos } = setup();
    repos.contractRepository.findPage.mockResolvedValue({ items: [], total: 0 });
    expect((await service.list({})).items).toEqual([]);

    repos.contractRepository.findPage.mockResolvedValue({ items: [contractEntity()], total: 1 });
    repos.propertyRepository.findByIds.mockResolvedValue([]);
    expect((await service.list({})).items[0].property).toBeNull();
  });
});
