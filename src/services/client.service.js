'use strict';

const { NotFoundError, ConflictError, BusinessRuleError } = require('../utils/errors');
const { splitListQuery, buildPageMeta } = require('../utils/query');

class ClientService {
  constructor({ clientRepository, contractRepository }) {
    this.clientRepository = clientRepository;
    this.contractRepository = contractRepository;
  }

  async list(query) {
    const { page, limit, sort, filters } = splitListQuery(query, 'lastName,firstName');
    const { items, total } = await this.clientRepository.findPage({ filters, order: sort, page, limit });
    return { items, meta: buildPageMeta({ page, limit, total }) };
  }

  async getById(id) {
    const client = await this.clientRepository.findByIdWithAgents(id);
    if (!client) throw new NotFoundError('Client', id);
    return client;
  }

  async create(data) {
    this.assertBudgetRange(data.budgetMin, data.budgetMax);
    await this.ensureEmailIsFree(data.email);
    return this.clientRepository.create(data);
  }

  async update(id, changes) {
    const client = await this.clientRepository.findById(id);
    if (!client) throw new NotFoundError('Client', id);

    // Validate the budget range against the merged (existing + new) values.
    const budgetMin = changes.budgetMin !== undefined ? changes.budgetMin : client.budgetMin;
    const budgetMax = changes.budgetMax !== undefined ? changes.budgetMax : client.budgetMax;
    this.assertBudgetRange(budgetMin, budgetMax);

    if (changes.email && changes.email !== client.email) await this.ensureEmailIsFree(changes.email);
    return this.clientRepository.update(client, changes);
  }

  async delete(id) {
    const client = await this.clientRepository.findById(id);
    if (!client) throw new NotFoundError('Client', id);
    const contracts = await this.contractRepository.countByClientId(id);
    if (contracts > 0) {
      throw new ConflictError(`Client has ${contracts} contract(s) and cannot be deleted`);
    }
    await this.clientRepository.deleteById(id);
  }

  assertBudgetRange(budgetMin, budgetMax) {
    if (budgetMin !== null && budgetMin !== undefined && budgetMax !== null && budgetMax !== undefined) {
      if (budgetMax < budgetMin) {
        throw new BusinessRuleError('budgetMax must be greater than or equal to budgetMin');
      }
    }
  }

  async ensureEmailIsFree(email) {
    const existing = await this.clientRepository.findByEmail(email);
    if (existing) throw new ConflictError('Client with this email already exists', [{ field: 'email' }]);
  }
}

module.exports = { ClientService };
