'use strict';

const { Joi, id, money, listQuery } = require('./common');
const {
  PROPERTY_TYPES,
  LISTING_TYPES,
  PROPERTY_STATUSES,
  CURRENCIES,
} = require('../models/mongo/property.model');

const currentYear = new Date().getFullYear();

const address = Joi.object({
  country: Joi.string().trim().max(60),
  city: Joi.string().trim().max(60).required(),
  district: Joi.string().trim().max(60),
  street: Joi.string().trim().max(120).required(),
  zipCode: Joi.string().trim().max(12),
});

const location = Joi.object({
  type: Joi.string().valid('Point').default('Point'),
  coordinates: Joi.array()
    .ordered(Joi.number().min(-180).max(180).required(), Joi.number().min(-90).max(90).required())
    .length(2)
    .required()
    .description('[longitude, latitude]'),
});

const fields = {
  title: Joi.string().trim().min(5).max(120),
  description: Joi.string().trim().max(2000).allow(''),
  propertyType: Joi.string().valid(...PROPERTY_TYPES),
  listingType: Joi.string().valid(...LISTING_TYPES),
  status: Joi.string().valid(...PROPERTY_STATUSES),
  price: money,
  currency: Joi.string().valid(...CURRENCIES),
  area: Joi.number().positive().max(1e6),
  rooms: Joi.number().integer().min(0).max(50),
  floor: Joi.number().integer().min(-5).max(200),
  yearBuilt: Joi.number()
    .integer()
    .min(1800)
    .max(currentYear + 5),
  address,
  location,
  amenities: Joi.array().items(Joi.string().trim().lowercase().max(40)).max(30).unique(),
  attributes: Joi.object().max(30).unknown(true),
  images: Joi.array()
    .items(
      Joi.object({
        url: Joi.string()
          .uri({ scheme: ['http', 'https'] })
          .required(),
        caption: Joi.string().trim().max(120),
      }),
    )
    .max(20),
  listingAgentId: id,
};

const create = Joi.object({
  ...fields,
  title: fields.title.required(),
  propertyType: fields.propertyType.required(),
  listingType: fields.listingType.required(),
  price: fields.price.required(),
  area: fields.area.required(),
  address: fields.address.required(),
  listingAgentId: fields.listingAgentId.required(),
  // Business rule: apartments and houses must state the number of rooms.
  rooms: fields.rooms.when('propertyType', {
    is: Joi.valid('apartment', 'house'),
    then: Joi.required(),
  }),
});

const update = Joi.object(fields).min(1);

const list = listQuery(
  ['price', 'area', 'rooms', 'yearBuilt', 'title', 'createdAt', 'updatedAt'],
  {
    status: Joi.string().valid(...PROPERTY_STATUSES),
    propertyType: Joi.string().valid(...PROPERTY_TYPES),
    listingType: Joi.string().valid(...LISTING_TYPES),
    currency: Joi.string().valid(...CURRENCIES),
    city: Joi.string().trim().max(60),
    amenity: Joi.string().trim().max(40),
    agentId: id,
    minPrice: Joi.number().min(0),
    maxPrice: Joi.number().min(0),
    minRooms: Joi.number().integer().min(0),
    maxRooms: Joi.number().integer().min(0),
    minArea: Joi.number().min(0),
    maxArea: Joi.number().min(0),
  },
  [
    ['minPrice', 'maxPrice'],
    ['minRooms', 'maxRooms'],
    ['minArea', 'maxArea'],
  ],
);

module.exports = { create, update, list };
