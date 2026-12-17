'use strict';

const { mongoose } = require('../../db/mongo');

const VIEWING_STATUSES = ['scheduled', 'completed', 'cancelled', 'no_show'];

const toJSONOptions = {
  virtuals: true,
  versionKey: false,
  transform(doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
};

// Embedded: feedback is written once after the visit and always read with the viewing.
const feedbackSchema = new mongoose.Schema(
  {
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 1000 },
    interested: { type: Boolean, default: false },
    submittedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const viewingSchema = new mongoose.Schema(
  {
    // Document reference inside MongoDB (populated with .populate('property')).
    property: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', required: true },
    // References to rows in PostgreSQL (clients.id, agents.id).
    clientId: { type: Number, required: true, min: 1 },
    agentId: { type: Number, required: true, min: 1 },
    scheduledAt: { type: Date, required: true },
    durationMinutes: { type: Number, default: 60, min: 15, max: 240 },
    status: { type: String, enum: VIEWING_STATUSES, default: 'scheduled' },
    notes: { type: String, trim: true, maxlength: 1000 },
    feedback: { type: feedbackSchema, default: undefined },
    createdBy: { type: Number },
  },
  { timestamps: true, toJSON: toJSONOptions, toObject: toJSONOptions },
);

viewingSchema.index({ agentId: 1, status: 1, scheduledAt: 1 }, { name: 'idx_viewings_agent_schedule' });
viewingSchema.index({ property: 1, scheduledAt: -1 }, { name: 'idx_viewings_property' });
viewingSchema.index({ clientId: 1, scheduledAt: -1 }, { name: 'idx_viewings_client' });

const Viewing = mongoose.models.Viewing || mongoose.model('Viewing', viewingSchema);

module.exports = { Viewing, VIEWING_STATUSES };
