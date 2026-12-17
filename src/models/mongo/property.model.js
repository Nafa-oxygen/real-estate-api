'use strict';

const { mongoose } = require('../../db/mongo');

const PROPERTY_TYPES = ['apartment', 'house', 'commercial', 'land'];
const LISTING_TYPES = ['sale', 'rent'];
const PROPERTY_STATUSES = ['available', 'reserved', 'sold', 'rented'];
const CURRENCIES = ['USD', 'EUR', 'UZS'];

const toJSONOptions = {
  virtuals: true,
  versionKey: false,
  transform(doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
};

// Embedded sub-documents: they only make sense inside their property,
// are always read together with it and never queried on their own.
const addressSchema = new mongoose.Schema(
  {
    country: { type: String, trim: true, default: 'Uzbekistan', maxlength: 60 },
    city: { type: String, trim: true, required: [true, 'City is required'], maxlength: 60 },
    district: { type: String, trim: true, maxlength: 60 },
    street: { type: String, trim: true, required: [true, 'Street is required'], maxlength: 120 },
    zipCode: { type: String, trim: true, maxlength: 12 },
  },
  { _id: false },
);

const locationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: {
      type: [Number], // [longitude, latitude]
      validate: {
        validator: (value) =>
          Array.isArray(value) &&
          value.length === 2 &&
          value[0] >= -180 &&
          value[0] <= 180 &&
          value[1] >= -90 &&
          value[1] <= 90,
        message: 'Coordinates must be [longitude, latitude]',
      },
    },
  },
  { _id: false },
);

const imageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, trim: true, match: [/^https?:\/\/\S+$/i, 'Image URL is invalid'] },
    caption: { type: String, trim: true, maxlength: 120 },
  },
  { _id: false },
);

const priceChangeSchema = new mongoose.Schema(
  {
    price: { type: Number, required: true, min: 0 },
    changedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const propertySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 5, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000 },
    propertyType: { type: String, required: true, enum: PROPERTY_TYPES },
    listingType: { type: String, required: true, enum: LISTING_TYPES },
    status: { type: String, enum: PROPERTY_STATUSES, default: 'available' },
    price: { type: Number, required: true, min: [1, 'Price must be positive'] },
    currency: { type: String, enum: CURRENCIES, default: 'USD' },
    area: { type: Number, required: true, min: [1, 'Area must be positive'] },
    rooms: {
      type: Number,
      min: 0,
      max: 50,
      validate: { validator: Number.isInteger, message: 'Rooms must be an integer' },
    },
    floor: { type: Number, min: -5, max: 200 },
    yearBuilt: { type: Number, min: 1800, max: 2100 },
    address: { type: addressSchema, required: true },
    location: { type: locationSchema, default: undefined },
    amenities: { type: [{ type: String, trim: true, lowercase: true, maxlength: 40 }], default: [] },
    // Flexible, type-specific characteristics (e.g. ceilingHeight for apartments,
    // zoning for land) - the main reason properties live in a document database.
    attributes: { type: mongoose.Schema.Types.Mixed, default: {} },
    images: {
      type: [imageSchema],
      default: [],
      validate: { validator: (list) => list.length <= 20, message: 'A property can have at most 20 images' },
    },
    priceHistory: { type: [priceChangeSchema], default: [] },
    // Reference to agents.id in PostgreSQL (cross-database reference).
    listingAgentId: { type: Number, required: true, min: 1 },
    createdBy: { type: Number },
  },
  { timestamps: true, toJSON: toJSONOptions, toObject: toJSONOptions },
);

// Document-level business rule: sold only for sale listings, rented only for rentals.
propertySchema.pre('validate', function validateStatusMatchesListing() {
  if (this.status === 'sold' && this.listingType !== 'sale') {
    this.invalidate('status', "Status 'sold' is only allowed for sale listings");
  }
  if (this.status === 'rented' && this.listingType !== 'rent') {
    this.invalidate('status', "Status 'rented' is only allowed for rent listings");
  }
});

// Indexes
propertySchema.index(
  { title: 'text', description: 'text', 'address.city': 'text', 'address.district': 'text' },
  {
    name: 'idx_properties_text',
    weights: { title: 10, 'address.city': 5, 'address.district': 3, description: 1 },
  },
);
propertySchema.index(
  { status: 1, listingType: 1, price: 1 },
  { name: 'idx_properties_status_listing_price' },
);
propertySchema.index({ 'address.city': 1, propertyType: 1 }, { name: 'idx_properties_city_type' });
propertySchema.index({ listingAgentId: 1 }, { name: 'idx_properties_agent' });
propertySchema.index({ location: '2dsphere' }, { name: 'idx_properties_location', sparse: true });

const Property = mongoose.models.Property || mongoose.model('Property', propertySchema);

module.exports = { Property, PROPERTY_TYPES, LISTING_TYPES, PROPERTY_STATUSES, CURRENCIES };
