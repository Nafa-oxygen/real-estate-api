'use strict';

const {
  toPagination,
  buildPageMeta,
  parseSort,
  toMongoSort,
  splitListQuery,
  escapeRegex,
} = require('../../../src/utils/query');

describe('query utils', () => {
  test('toPagination computes offset from page and limit', () => {
    expect(toPagination({ page: 3, limit: 20 })).toEqual({ page: 3, limit: 20, offset: 40 });
    expect(toPagination()).toEqual({ page: 1, limit: 10, offset: 0 });
  });

  test('buildPageMeta returns total pages (0 when empty)', () => {
    expect(buildPageMeta({ page: 1, limit: 10, total: 25 })).toEqual({
      page: 1,
      limit: 10,
      total: 25,
      totalPages: 3,
    });
    expect(buildPageMeta({ page: 1, limit: 10, total: 0 }).totalPages).toBe(0);
  });

  test('parseSort understands "-" as descending and falls back to the default', () => {
    expect(parseSort('-price, createdAt')).toEqual([
      ['price', 'DESC'],
      ['createdAt', 'ASC'],
    ]);
    expect(parseSort(undefined, '-createdAt')).toEqual([['createdAt', 'DESC']]);
    expect(parseSort(undefined, undefined)).toEqual([]);
  });

  test('toMongoSort converts pairs to a Mongo sort object', () => {
    expect(
      toMongoSort([
        ['price', 'DESC'],
        ['area', 'ASC'],
      ]),
    ).toEqual({ price: -1, area: 1 });
  });

  test('splitListQuery separates pagination, sort and filters', () => {
    expect(splitListQuery({ page: 2, limit: 5, sort: '-price', city: 'Tashkent' }, 'title')).toEqual({
      page: 2,
      limit: 5,
      sort: [['price', 'DESC']],
      filters: { city: 'Tashkent' },
    });
    expect(splitListQuery(undefined, 'title')).toEqual({
      page: 1,
      limit: 10,
      sort: [['title', 'ASC']],
      filters: {},
    });
  });

  test('escapeRegex neutralises special characters', () => {
    expect(escapeRegex('a.b*c(d)')).toBe('a\\.b\\*c\\(d\\)');
  });
});
