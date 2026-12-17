'use strict';

/**
 * Helpers shared by every list endpoint: pagination maths and the
 * `sort=-price,createdAt` syntax (minus sign = descending).
 */

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

function toPagination({ page = DEFAULT_PAGE, limit = DEFAULT_LIMIT } = {}) {
  return { page, limit, offset: (page - 1) * limit };
}

function buildPageMeta({ page, limit, total }) {
  return { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) };
}

/**
 * Parses "-price,createdAt" into [['price', 'DESC'], ['createdAt', 'ASC']].
 * Fields are validated against a whitelist by the request validators, so here
 * we only translate the syntax.
 */
function parseSort(sort, fallback) {
  const source = sort || fallback;
  if (!source) return [];
  return source
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => (part.startsWith('-') ? [part.slice(1), 'DESC'] : [part, 'ASC']));
}

/** Converts parsed sort pairs into a MongoDB sort object ({ price: -1 }). */
function toMongoSort(pairs) {
  return Object.fromEntries(pairs.map(([field, direction]) => [field, direction === 'DESC' ? -1 : 1]));
}

/**
 * Splits validated list query parameters into pagination, sorting and filters.
 * Example: { page: 2, limit: 5, sort: '-price', city: 'Tashkent' }
 *   -> { page: 2, limit: 5, sort: [['price', 'DESC']], filters: { city: 'Tashkent' } }
 */
function splitListQuery(query = {}, defaultSort) {
  const { page = DEFAULT_PAGE, limit = DEFAULT_LIMIT, sort, ...filters } = query;
  return { page, limit, sort: parseSort(sort, defaultSort), filters };
}

/** Escapes user input before it is used inside a regular expression. */
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  DEFAULT_PAGE,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  toPagination,
  buildPageMeta,
  parseSort,
  toMongoSort,
  splitListQuery,
  escapeRegex,
};
