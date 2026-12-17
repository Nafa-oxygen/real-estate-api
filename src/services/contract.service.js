'use strict';

const { NotFoundError, ConflictError, BusinessRuleError } = require('../utils/errors');
const { splitListQuery, buildPageMeta } = require('../utils/query');

/** Allowed status transitions (a small state machine). */
const TRANSITIONS = {
  draft: ['active', 'cancelled'],
  active: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const roundMoney = (value) => Math.round(value * 100) / 100;

class ContractService {
  /**
   * @param {object} deps
   * @param {(work: (transaction) => Promise<any>) => Promise<any>} deps.runInTransaction
   *        runs a unit of work inside a PostgreSQL transaction (commit on success, rollback on error)
   */
  constructor({
    contractRepository,
    agentRepository,
    clientRepository,
    propertyRepository,
    runInTransaction,
    logger,
  }) {
    this.contractRepository = contractRepository;
    this.agentRepository = agentRepository;
    this.clientRepository = clientRepository;
    this.propertyRepository = propertyRepository;
    this.runInTransaction = runInTransaction;
    this.logger = logger;
  }

  async list(query) {
    const { page, limit, sort, filters } = splitListQuery(query, '-createdAt');
    const { items, total } = await this.contractRepository.findPage({ filters, order: sort, page, limit });
    return { items: await this.attachProperties(items), meta: buildPageMeta({ page, limit, total }) };
  }

  async getById(id) {
    const contract = await this.contractRepository.findById(id);
    if (!contract) throw new NotFoundError('Contract', id);
    const [withProperty] = await this.attachProperties([contract]);
    return withProperty;
  }

  /**
   * Creates a draft contract and reserves the property.
   * PostgreSQL work runs in ONE transaction: lock the agent row, check that the
   * property has no open contract, insert the contract, link agent <-> client.
   * The MongoDB update is the last step inside the transaction, so if it fails
   * the SQL part is rolled back too.
   */
  async create(data) {
    const property = await this.propertyRepository.findById(data.propertyId);
    if (!property) throw new NotFoundError('Property', data.propertyId);
    if (property.status !== 'available') {
      throw new ConflictError(`Property is '${property.status}' and is not available for a new contract`);
    }
    if (property.listingType !== data.type) {
      throw new BusinessRuleError(
        `Contract type '${data.type}' does not match the property listing type '${property.listingType}'`,
      );
    }
    this.assertDates(data.type, data.startDate, data.endDate);

    const client = await this.clientRepository.findById(data.clientId);
    if (!client) throw new NotFoundError('Client', data.clientId);

    const contract = await this.withPropertyStatus(property, 'reserved', async (transaction) => {
      const agent = await this.agentRepository.findById(data.agentId, { transaction, lock: true });
      if (!agent) throw new NotFoundError('Agent', data.agentId);
      if (!agent.isActive) throw new BusinessRuleError(`Agent #${agent.id} is inactive`);

      const openContract = await this.contractRepository.findOpenByPropertyId(data.propertyId, {
        transaction,
      });
      if (openContract) {
        throw new ConflictError(`Property already has an open contract #${openContract.id}`);
      }

      const created = await this.contractRepository.create(
        {
          ...data,
          status: 'draft',
          commissionAmount: roundMoney((data.price * agent.commissionRate) / 100),
        },
        { transaction },
      );
      await this.agentRepository.assignClient(agent.id, client.id, { transaction });
      return created;
    });

    return this.getById(contract.id);
  }

  /** Only draft contracts can be edited (price, dates, notes). */
  async update(id, changes) {
    const contract = await this.getEntity(id);
    if (contract.status !== 'draft') {
      throw new ConflictError(`Only draft contracts can be edited (current status: '${contract.status}')`);
    }
    const startDate = changes.startDate !== undefined ? changes.startDate : contract.startDate;
    const endDate = changes.endDate !== undefined ? changes.endDate : contract.endDate;
    this.assertDates(contract.type, startDate, endDate);

    const updates = { ...changes };
    if (changes.price !== undefined) {
      const agent = await this.agentRepository.findById(contract.agentId);
      updates.commissionAmount = roundMoney((changes.price * agent.commissionRate) / 100);
    }
    await this.contractRepository.update(contract, updates);
    return this.getById(id);
  }

  /** draft -> active: property becomes sold/rented, agent's closed deals +1 (one transaction). */
  async sign(id) {
    return this.changeStatus(id, 'active', async (contract, transaction) => {
      await this.agentRepository.incrementDealsClosed(contract.agentId, { transaction });
      return { signedAt: new Date() };
    });
  }

  /** active -> completed: a finished lease frees the property; a sale keeps it sold. */
  async complete(id) {
    return this.changeStatus(id, 'completed');
  }

  /** draft|active -> cancelled: the property becomes available again. */
  async cancel(id) {
    return this.changeStatus(id, 'cancelled', async (contract, transaction) => {
      if (contract.status === 'active') {
        await this.agentRepository.incrementDealsClosed(contract.agentId, { by: -1, transaction });
      }
      return {};
    });
  }

  /** Only draft or cancelled contracts can be deleted; deleting a draft releases the property. */
  async delete(id) {
    const contract = await this.getEntity(id);
    if (!['draft', 'cancelled'].includes(contract.status)) {
      throw new ConflictError(`Contracts in status '${contract.status}' cannot be deleted`);
    }
    if (contract.status === 'draft') {
      const property = await this.propertyRepository.findById(contract.propertyId);
      if (property) {
        await this.withPropertyStatus(property, 'available', (transaction) =>
          this.contractRepository.deleteById(id, { transaction }),
        );
        return;
      }
    }
    await this.contractRepository.deleteById(id);
  }

  // ---------------------------------------------------------------------------

  async changeStatus(id, nextStatus, extraWork) {
    const contract = await this.getEntity(id);
    this.assertTransition(contract.status, nextStatus);

    const property = await this.propertyRepository.findById(contract.propertyId);
    const nextPropertyStatus = this.propertyStatusFor(contract.type, nextStatus);

    const work = async (transaction) => {
      // Re-read with a row lock so two concurrent requests cannot both change the status.
      const locked = await this.contractRepository.findById(id, { transaction, lock: true });
      this.assertTransition(locked.status, nextStatus);
      const extra = extraWork ? await extraWork(locked, transaction) : {};
      await this.contractRepository.update(locked, { status: nextStatus, ...extra }, { transaction });
    };

    if (property && nextPropertyStatus && property.status !== nextPropertyStatus) {
      await this.withPropertyStatus(property, nextPropertyStatus, work);
    } else {
      await this.runInTransaction(work);
    }
    return this.getById(id);
  }

  /**
   * Runs SQL work in a transaction and updates the property status in MongoDB
   * as the last step. If MongoDB fails, the SQL transaction rolls back; if the
   * commit fails after MongoDB was updated, the property status is restored
   * (compensating action - there is no distributed transaction across two databases).
   */
  async withPropertyStatus(property, nextStatus, work) {
    const previousStatus = property.status;
    let propertyUpdated = false;
    try {
      return await this.runInTransaction(async (transaction) => {
        const result = await work(transaction);
        await this.propertyRepository.updateStatus(property.id, nextStatus);
        propertyUpdated = true;
        return result;
      });
    } catch (error) {
      if (propertyUpdated) {
        await this.propertyRepository.updateStatus(property.id, previousStatus).catch((restoreError) => {
          this.logger.error(
            { err: restoreError, propertyId: property.id },
            'Failed to restore property status',
          );
        });
      }
      throw error;
    }
  }

  propertyStatusFor(contractType, contractStatus) {
    if (contractStatus === 'active') return contractType === 'sale' ? 'sold' : 'rented';
    if (contractStatus === 'cancelled') return 'available';
    if (contractStatus === 'completed') return contractType === 'rent' ? 'available' : 'sold';
    return null;
  }

  assertTransition(from, to) {
    if (!TRANSITIONS[from].includes(to)) {
      throw new ConflictError(`Contract status cannot change from '${from}' to '${to}'`);
    }
  }

  assertDates(type, startDate, endDate) {
    if (type === 'rent') {
      if (!endDate) throw new BusinessRuleError('Rent contracts require an endDate');
      if (new Date(endDate) <= new Date(startDate)) {
        throw new BusinessRuleError('endDate must be after startDate');
      }
    }
    if (type === 'sale' && endDate) {
      throw new BusinessRuleError('Sale contracts must not have an endDate');
    }
  }

  async getEntity(id) {
    const contract = await this.contractRepository.findById(id, { withRelations: false });
    if (!contract) throw new NotFoundError('Contract', id);
    return contract;
  }

  /** Application-level "join" across databases: adds a property summary from MongoDB. */
  async attachProperties(contracts) {
    if (contracts.length === 0) return [];
    const ids = [...new Set(contracts.map((contract) => contract.propertyId))];
    const properties = await this.propertyRepository.findByIds(ids);
    const byId = new Map(properties.map((property) => [String(property.id), property]));
    return contracts.map((contract) => {
      const property = byId.get(contract.propertyId);
      return {
        ...contract.toJSON(),
        property: property
          ? {
              id: String(property.id),
              title: property.title,
              status: property.status,
              city: property.address ? property.address.city : undefined,
            }
          : null,
      };
    });
  }
}

module.exports = { ContractService, TRANSITIONS };
