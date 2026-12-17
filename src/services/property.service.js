'use strict';

const { NotFoundError, ConflictError, BusinessRuleError } = require('../utils/errors');
const { splitListQuery, buildPageMeta, toMongoSort } = require('../utils/query');

// Fields that are "locked" while the property has an open (draft/active) contract.
const CONTRACT_LOCKED_FIELDS = ['status', 'listingType', 'price', 'currency'];

class PropertyService {
  constructor({ propertyRepository, agentRepository, contractRepository, viewingRepository }) {
    this.propertyRepository = propertyRepository;
    this.agentRepository = agentRepository;
    this.contractRepository = contractRepository;
    this.viewingRepository = viewingRepository;
  }

  async list(query) {
    const { page, limit, sort, filters } = splitListQuery(query, '-createdAt');
    const { items, total } = await this.propertyRepository.findPage({
      filters,
      sort: toMongoSort(sort),
      page,
      limit,
    });
    return { items, meta: buildPageMeta({ page, limit, total }) };
  }

  async getById(id) {
    const property = await this.propertyRepository.findById(id);
    if (!property) throw new NotFoundError('Property', id);
    return property;
  }

  async create(data, user) {
    await this.ensureActiveAgent(data.listingAgentId);
    return this.propertyRepository.create({
      ...data,
      status: data.status || 'available',
      priceHistory: [{ price: data.price, changedAt: new Date() }],
      createdBy: user ? user.id : undefined,
    });
  }

  async update(id, changes) {
    const property = await this.getById(id);

    const lockedChanges = CONTRACT_LOCKED_FIELDS.filter(
      (field) => changes[field] !== undefined && changes[field] !== property[field],
    );
    if (lockedChanges.length > 0) {
      const openContract = await this.contractRepository.findOpenByPropertyId(id);
      if (openContract) {
        throw new ConflictError(
          `Fields [${lockedChanges.join(', ')}] cannot be changed while contract #${openContract.id} is open`,
        );
      }
    }

    if (changes.listingAgentId !== undefined && changes.listingAgentId !== property.listingAgentId) {
      await this.ensureActiveAgent(changes.listingAgentId);
    }

    // Business rule: every price change is recorded in the embedded price history.
    if (changes.price !== undefined && changes.price !== property.price) {
      property.priceHistory.push({ price: changes.price, changedAt: new Date() });
    }

    property.set(changes);
    return this.propertyRepository.save(property);
  }

  async delete(id) {
    await this.getById(id);
    const openContract = await this.contractRepository.findOpenByPropertyId(id);
    if (openContract) {
      throw new ConflictError(`Property cannot be deleted: contract #${openContract.id} is still open`);
    }
    await this.viewingRepository.deleteByPropertyId(id);
    await this.propertyRepository.deleteById(id);
  }

  async ensureActiveAgent(agentId) {
    const agent = await this.agentRepository.findById(agentId);
    if (!agent) throw new NotFoundError('Agent', agentId);
    if (!agent.isActive)
      throw new BusinessRuleError(`Agent #${agentId} is inactive and cannot list properties`);
    return agent;
  }
}

module.exports = { PropertyService };
