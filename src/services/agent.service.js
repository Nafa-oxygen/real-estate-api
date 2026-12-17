'use strict';

const { NotFoundError, ConflictError } = require('../utils/errors');
const { splitListQuery, buildPageMeta } = require('../utils/query');

class AgentService {
  constructor({ agentRepository, clientRepository, contractRepository }) {
    this.agentRepository = agentRepository;
    this.clientRepository = clientRepository;
    this.contractRepository = contractRepository;
  }

  async list(query) {
    const { page, limit, sort, filters } = splitListQuery(query, 'lastName,firstName');
    const { items, total } = await this.agentRepository.findPage({ filters, order: sort, page, limit });
    return { items, meta: buildPageMeta({ page, limit, total }) };
  }

  async getById(id) {
    const agent = await this.agentRepository.findById(id);
    if (!agent) throw new NotFoundError('Agent', id);
    return agent;
  }

  async create(data) {
    await this.ensureUnique(data.email, data.licenseNumber);
    return this.agentRepository.create(data);
  }

  async update(id, changes) {
    const agent = await this.getById(id);
    const emailChanged = changes.email && changes.email !== agent.email;
    const licenseChanged = changes.licenseNumber && changes.licenseNumber !== agent.licenseNumber;
    if (emailChanged || licenseChanged) {
      await this.ensureUnique(
        emailChanged ? changes.email : null,
        licenseChanged ? changes.licenseNumber : null,
      );
    }
    return this.agentRepository.update(agent, changes);
  }

  /** Agents with contracts keep their history: they can be deactivated but not deleted. */
  async delete(id) {
    await this.getById(id);
    const contracts = await this.contractRepository.countByAgentId(id);
    if (contracts > 0) {
      throw new ConflictError(
        `Agent has ${contracts} contract(s) and cannot be deleted; set isActive=false instead`,
      );
    }
    await this.agentRepository.deleteById(id);
  }

  async listClients(agentId, query) {
    await this.getById(agentId);
    const { page, limit } = splitListQuery(query);
    const { items, total } = await this.agentRepository.findClientsPage(agentId, { page, limit });
    return { items, meta: buildPageMeta({ page, limit, total }) };
  }

  async assignClient(agentId, clientId) {
    await this.getById(agentId);
    const client = await this.clientRepository.findById(clientId);
    if (!client) throw new NotFoundError('Client', clientId);
    if (await this.agentRepository.isClientAssigned(agentId, clientId)) {
      throw new ConflictError(`Client #${clientId} is already assigned to agent #${agentId}`);
    }
    await this.agentRepository.assignClient(agentId, clientId);
    return client;
  }

  async unassignClient(agentId, clientId) {
    await this.getById(agentId);
    const removed = await this.agentRepository.unassignClient(agentId, clientId);
    if (!removed) throw new NotFoundError(`Assignment of client #${clientId} to agent #${agentId}`);
  }

  async ensureUnique(email, licenseNumber) {
    const existing = await this.agentRepository.findByEmailOrLicense(email || null, licenseNumber || null);
    if (!existing) return;
    const field = email && existing.email === email ? 'email' : 'licenseNumber';
    throw new ConflictError(`Agent with this ${field} already exists`, [{ field }]);
  }
}

module.exports = { AgentService };
