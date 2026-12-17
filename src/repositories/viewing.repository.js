'use strict';

const { escapeRegex } = require('../utils/query');

const PROPERTY_SUMMARY = 'title status listingType propertyType price currency address';

/** Data access for the MongoDB "viewings" collection. */
class ViewingRepository {
  constructor({ Viewing }) {
    this.model = Viewing;
  }

  buildFilter(filters = {}) {
    const query = {};
    if (filters.propertyId) query.property = filters.propertyId;
    for (const field of ['agentId', 'clientId', 'status']) {
      if (filters[field] !== undefined) query[field] = filters[field];
    }
    if (filters.from || filters.to) {
      query.scheduledAt = {};
      if (filters.from) query.scheduledAt.$gte = filters.from;
      if (filters.to) query.scheduledAt.$lte = filters.to;
    }
    if (filters.q) query.notes = { $regex: escapeRegex(filters.q), $options: 'i' };
    return query;
  }

  async findPage({ filters, sort, page, limit }) {
    const query = this.buildFilter(filters);
    const [items, total] = await Promise.all([
      this.model
        .find(query)
        .populate('property', PROPERTY_SUMMARY)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit),
      this.model.countDocuments(query),
    ]);
    return { items, total };
  }

  findById(id, { populate = true } = {}) {
    const query = this.model.findById(id);
    return populate ? query.populate('property', PROPERTY_SUMMARY) : query;
  }

  /**
   * Scheduled viewings of the agent whose time slot overlaps [start, end).
   * Uses $expr to compute each viewing's end time on the server.
   */
  findOverlapping({ agentId, start, end, excludeId }) {
    const query = {
      agentId,
      status: 'scheduled',
      scheduledAt: { $lt: end },
      $expr: {
        $gt: [{ $add: ['$scheduledAt', { $multiply: ['$durationMinutes', 60 * 1000] }] }, start],
      },
    };
    if (excludeId) query._id = { $ne: excludeId };
    return this.model.find(query).limit(1);
  }

  create(data) {
    return this.model.create(data);
  }

  save(document) {
    return document.save();
  }

  async deleteById(id) {
    const result = await this.model.deleteOne({ _id: id });
    return result.deletedCount > 0;
  }

  async deleteByPropertyId(propertyId) {
    const result = await this.model.deleteMany({ property: propertyId });
    return result.deletedCount;
  }
}

module.exports = { ViewingRepository };
