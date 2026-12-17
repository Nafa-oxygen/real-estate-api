'use strict';

const { escapeRegex } = require('../utils/query');

/** Data access for the MongoDB "properties" collection. */
class PropertyRepository {
  constructor({ Property }) {
    this.model = Property;
  }

  buildFilter(filters = {}) {
    const query = {};
    for (const field of ['status', 'propertyType', 'listingType', 'currency']) {
      if (filters[field]) query[field] = filters[field];
    }
    if (filters.agentId) query.listingAgentId = filters.agentId;
    if (filters.city) query['address.city'] = new RegExp(`^${escapeRegex(filters.city)}$`, 'i');
    if (filters.amenity) query.amenities = filters.amenity.toLowerCase();

    const ranges = [
      ['price', 'minPrice', 'maxPrice'],
      ['rooms', 'minRooms', 'maxRooms'],
      ['area', 'minArea', 'maxArea'],
    ];
    for (const [field, minKey, maxKey] of ranges) {
      if (filters[minKey] !== undefined || filters[maxKey] !== undefined) {
        query[field] = {};
        if (filters[minKey] !== undefined) query[field].$gte = filters[minKey];
        if (filters[maxKey] !== undefined) query[field].$lte = filters[maxKey];
      }
    }
    // Full-text search uses the text index (title, description, city, district).
    if (filters.q) query.$text = { $search: filters.q };
    return query;
  }

  async findPage({ filters, sort, page, limit }) {
    const query = this.buildFilter(filters);
    const [items, total] = await Promise.all([
      this.model
        .find(query)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit),
      this.model.countDocuments(query),
    ]);
    return { items, total };
  }

  findById(id) {
    return this.model.findById(id);
  }

  findByIds(ids) {
    return this.model
      .find({ _id: { $in: ids } })
      .select('title status listingType propertyType price currency address');
  }

  create(data) {
    return this.model.create(data);
  }

  save(document) {
    return document.save();
  }

  async updateStatus(id, status) {
    const updated = await this.model.findByIdAndUpdate(
      id,
      { $set: { status } },
      { returnDocument: 'after', runValidators: true },
    );
    return updated;
  }

  async deleteById(id) {
    const result = await this.model.deleteOne({ _id: id });
    return result.deletedCount > 0;
  }
}

module.exports = { PropertyRepository };
