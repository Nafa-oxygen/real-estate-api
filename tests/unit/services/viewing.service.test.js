'use strict';

const { ViewingService } = require('../../../src/services/viewing.service');
const { NotFoundError, ConflictError, BusinessRuleError } = require('../../../src/utils/errors');

const NOW = new Date('2027-03-01T10:00:00Z');
const FUTURE = new Date('2027-03-05T10:00:00Z');
const PAST = new Date('2027-02-01T10:00:00Z');
const PROPERTY_ID = '64b7f0c2a1b2c3d4e5f60718';

function viewingEntity(overrides = {}) {
  return {
    id: 'v1',
    agentId: 2,
    status: 'scheduled',
    scheduledAt: FUTURE,
    durationMinutes: 60,
    set: jest.fn(),
    ...overrides,
  };
}

function setup() {
  const repos = {
    viewingRepository: {
      findPage: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      findById: jest.fn(),
      findOverlapping: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'v1' }),
      save: jest.fn().mockResolvedValue(),
      deleteById: jest.fn().mockResolvedValue(true),
    },
    propertyRepository: { findById: jest.fn().mockResolvedValue({ id: PROPERTY_ID, status: 'available' }) },
    agentRepository: { findById: jest.fn().mockResolvedValue({ id: 2, isActive: true }) },
    clientRepository: { findById: jest.fn().mockResolvedValue({ id: 3 }) },
  };
  const service = new ViewingService({ ...repos, now: () => NOW });
  return { service, repos };
}

const input = { propertyId: PROPERTY_ID, clientId: 3, agentId: 2, scheduledAt: FUTURE };

describe('ViewingService.create', () => {
  test('schedules a viewing with a default duration of 60 minutes', async () => {
    const { service, repos } = setup();
    repos.viewingRepository.findById.mockResolvedValue({ id: 'v1' });
    await service.create(input, { id: 10 });
    expect(repos.viewingRepository.findOverlapping).toHaveBeenCalledWith({
      agentId: 2,
      start: FUTURE,
      end: new Date(FUTURE.getTime() + 60 * 60 * 1000),
      excludeId: undefined,
    });
    expect(repos.viewingRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        property: PROPERTY_ID,
        clientId: 3,
        agentId: 2,
        durationMinutes: 60,
        createdBy: 10,
      }),
    );
  });

  test.each([
    ['property does not exist', (r) => r.propertyRepository.findById.mockResolvedValue(null), NotFoundError],
    [
      'property is not available',
      (r) => r.propertyRepository.findById.mockResolvedValue({ status: 'sold' }),
      ConflictError,
    ],
    ['client does not exist', (r) => r.clientRepository.findById.mockResolvedValue(null), NotFoundError],
    ['agent does not exist', (r) => r.agentRepository.findById.mockResolvedValue(null), NotFoundError],
    [
      'agent is inactive',
      (r) => r.agentRepository.findById.mockResolvedValue({ id: 2, isActive: false }),
      BusinessRuleError,
    ],
    [
      'agent is already busy',
      (r) => r.viewingRepository.findOverlapping.mockResolvedValue([{ id: 'other' }]),
      ConflictError,
    ],
  ])('rejects when %s', async (_, arrange, ErrorType) => {
    const { service, repos } = setup();
    arrange(repos);
    await expect(service.create(input)).rejects.toBeInstanceOf(ErrorType);
    expect(repos.viewingRepository.create).not.toHaveBeenCalled();
  });

  test('rejects viewings in the past', async () => {
    const { service } = setup();
    await expect(service.create({ ...input, scheduledAt: PAST })).rejects.toThrow(
      'scheduledAt must be in the future',
    );
  });
});

describe('ViewingService updates', () => {
  test('reschedules a scheduled viewing after checking the agent calendar (excluding itself)', async () => {
    const { service, repos } = setup();
    const viewing = viewingEntity();
    repos.viewingRepository.findById.mockResolvedValue(viewing);
    const newTime = new Date('2027-03-06T12:00:00Z');
    await service.update('v1', { scheduledAt: newTime });
    expect(repos.viewingRepository.findOverlapping).toHaveBeenCalledWith(
      expect.objectContaining({ excludeId: 'v1' }),
    );
    expect(viewing.set).toHaveBeenCalledWith({ scheduledAt: newTime });
    expect(repos.viewingRepository.save).toHaveBeenCalledWith(viewing);
  });

  test('changing only notes does not check the calendar', async () => {
    const { service, repos } = setup();
    repos.viewingRepository.findById.mockResolvedValue(viewingEntity());
    await service.update('v1', { notes: 'Bring keys' });
    expect(repos.viewingRepository.findOverlapping).not.toHaveBeenCalled();
  });

  test('only scheduled viewings can be changed', async () => {
    const { service, repos } = setup();
    repos.viewingRepository.findById.mockResolvedValue(viewingEntity({ status: 'cancelled' }));
    await expect(service.update('v1', { notes: 'x' })).rejects.toBeInstanceOf(ConflictError);
  });

  test('status: scheduled -> cancelled is allowed any time', async () => {
    const { service, repos } = setup();
    const viewing = viewingEntity();
    repos.viewingRepository.findById.mockResolvedValue(viewing);
    await service.changeStatus('v1', 'cancelled');
    expect(viewing.status).toBe('cancelled');
  });

  test('status: cannot complete a viewing before it happened', async () => {
    const { service, repos } = setup();
    repos.viewingRepository.findById.mockResolvedValue(viewingEntity());
    await expect(service.changeStatus('v1', 'completed')).rejects.toBeInstanceOf(BusinessRuleError);
  });

  test('status: past viewing can be completed; terminal statuses cannot change', async () => {
    const { service, repos } = setup();
    const past = viewingEntity({ scheduledAt: PAST });
    repos.viewingRepository.findById.mockResolvedValue(past);
    await service.changeStatus('v1', 'completed');
    expect(past.status).toBe('completed');

    repos.viewingRepository.findById.mockResolvedValue(viewingEntity({ status: 'completed' }));
    await expect(service.changeStatus('v1', 'cancelled')).rejects.toBeInstanceOf(ConflictError);
  });

  test('feedback only for completed viewings', async () => {
    const { service, repos } = setup();
    repos.viewingRepository.findById.mockResolvedValue(viewingEntity());
    await expect(service.addFeedback('v1', { rating: 5 })).rejects.toBeInstanceOf(BusinessRuleError);

    const completed = viewingEntity({ status: 'completed' });
    repos.viewingRepository.findById.mockResolvedValue(completed);
    await service.addFeedback('v1', { rating: 4, interested: true });
    expect(completed.feedback).toEqual({ rating: 4, interested: true, submittedAt: NOW });
  });

  test('getById, delete and list', async () => {
    const { service, repos } = setup();
    repos.viewingRepository.findById.mockResolvedValue(null);
    await expect(service.getById('x')).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.changeStatus('x', 'cancelled')).rejects.toBeInstanceOf(NotFoundError);

    repos.viewingRepository.deleteById.mockResolvedValue(false);
    await expect(service.delete('x')).rejects.toBeInstanceOf(NotFoundError);

    const result = await service.list({ page: 1, limit: 5, sort: '-scheduledAt', agentId: 2 });
    expect(repos.viewingRepository.findPage).toHaveBeenCalledWith({
      filters: { agentId: 2 },
      sort: { scheduledAt: -1 },
      page: 1,
      limit: 5,
    });
    expect(result.meta.total).toBe(0);
  });
});
