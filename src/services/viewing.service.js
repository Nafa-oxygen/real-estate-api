'use strict';

const { NotFoundError, ConflictError, BusinessRuleError } = require('../utils/errors');
const { splitListQuery, buildPageMeta, toMongoSort } = require('../utils/query');

const STATUS_TRANSITIONS = {
  scheduled: ['completed', 'cancelled', 'no_show'],
  completed: [],
  cancelled: [],
  no_show: [],
};

class ViewingService {
  constructor({
    viewingRepository,
    propertyRepository,
    agentRepository,
    clientRepository,
    now = () => new Date(),
  }) {
    this.viewingRepository = viewingRepository;
    this.propertyRepository = propertyRepository;
    this.agentRepository = agentRepository;
    this.clientRepository = clientRepository;
    this.now = now;
  }

  async list(query) {
    const { page, limit, sort, filters } = splitListQuery(query, 'scheduledAt');
    const { items, total } = await this.viewingRepository.findPage({
      filters,
      sort: toMongoSort(sort),
      page,
      limit,
    });
    return { items, meta: buildPageMeta({ page, limit, total }) };
  }

  async getById(id) {
    const viewing = await this.viewingRepository.findById(id);
    if (!viewing) throw new NotFoundError('Viewing', id);
    return viewing;
  }

  async create(data, user) {
    const property = await this.propertyRepository.findById(data.propertyId);
    if (!property) throw new NotFoundError('Property', data.propertyId);
    if (property.status !== 'available') {
      throw new ConflictError(
        `Viewings can only be scheduled for available properties (status: '${property.status}')`,
      );
    }

    const client = await this.clientRepository.findById(data.clientId);
    if (!client) throw new NotFoundError('Client', data.clientId);

    const agent = await this.agentRepository.findById(data.agentId);
    if (!agent) throw new NotFoundError('Agent', data.agentId);
    if (!agent.isActive) throw new BusinessRuleError(`Agent #${agent.id} is inactive`);

    const durationMinutes = data.durationMinutes || 60;
    this.assertInFuture(data.scheduledAt);
    await this.assertAgentIsFree(agent.id, data.scheduledAt, durationMinutes);

    const viewing = await this.viewingRepository.create({
      property: property.id,
      clientId: client.id,
      agentId: agent.id,
      scheduledAt: data.scheduledAt,
      durationMinutes,
      notes: data.notes,
      createdBy: user ? user.id : undefined,
    });
    return this.getById(viewing.id);
  }

  /** Reschedule or edit notes - only while the viewing is still scheduled. */
  async update(id, changes) {
    const viewing = await this.getEntity(id);
    if (viewing.status !== 'scheduled') {
      throw new ConflictError(`Only scheduled viewings can be changed (current status: '${viewing.status}')`);
    }
    const scheduledAt = changes.scheduledAt || viewing.scheduledAt;
    const durationMinutes = changes.durationMinutes || viewing.durationMinutes;
    if (changes.scheduledAt || changes.durationMinutes) {
      this.assertInFuture(scheduledAt);
      await this.assertAgentIsFree(viewing.agentId, scheduledAt, durationMinutes, viewing.id);
    }
    viewing.set(changes);
    await this.viewingRepository.save(viewing);
    return this.getById(id);
  }

  async changeStatus(id, status) {
    const viewing = await this.getEntity(id);
    if (!STATUS_TRANSITIONS[viewing.status].includes(status)) {
      throw new ConflictError(`Viewing status cannot change from '${viewing.status}' to '${status}'`);
    }
    if (['completed', 'no_show'].includes(status) && viewing.scheduledAt > this.now()) {
      throw new BusinessRuleError(`A viewing cannot be marked '${status}' before its scheduled time`);
    }
    viewing.status = status;
    await this.viewingRepository.save(viewing);
    return this.getById(id);
  }

  async addFeedback(id, feedback) {
    const viewing = await this.getEntity(id);
    if (viewing.status !== 'completed') {
      throw new BusinessRuleError('Feedback can only be added to completed viewings');
    }
    viewing.feedback = { ...feedback, submittedAt: this.now() };
    await this.viewingRepository.save(viewing);
    return this.getById(id);
  }

  async delete(id) {
    const deleted = await this.viewingRepository.deleteById(id);
    if (!deleted) throw new NotFoundError('Viewing', id);
  }

  // ---------------------------------------------------------------------------

  assertInFuture(date) {
    if (new Date(date) <= this.now()) {
      throw new BusinessRuleError('scheduledAt must be in the future');
    }
  }

  async assertAgentIsFree(agentId, scheduledAt, durationMinutes, excludeId) {
    const start = new Date(scheduledAt);
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    const overlapping = await this.viewingRepository.findOverlapping({ agentId, start, end, excludeId });
    if (overlapping.length > 0) {
      throw new ConflictError(`Agent #${agentId} already has a viewing at this time`, [
        { conflictingViewingId: String(overlapping[0].id) },
      ]);
    }
  }

  async getEntity(id) {
    const viewing = await this.viewingRepository.findById(id, { populate: false });
    if (!viewing) throw new NotFoundError('Viewing', id);
    return viewing;
  }
}

module.exports = { ViewingService, STATUS_TRANSITIONS };
