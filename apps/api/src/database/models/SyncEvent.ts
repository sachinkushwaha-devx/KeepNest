import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { SyncEventEntity } from "@monorepo/shared-types";

export type SyncEventDocument = SyncEventEntity & Document;

export type SyncEventModel = Model<SyncEventDocument>;

const syncEventSchema = new Schema({
  userId: {
    type: Types.ObjectId,
    ref: "User",
    required: [true, "User ID is required"],
    index: true,
  },
  eventId: {
    type: String,
    required: [true, "Event ID is required"],
    unique: true,
    trim: true,
  },
  eventType: {
    type: String,
    required: [true, "Event type is required"],
    trim: true,
  },
  status: {
    type: String,
    required: [true, "Status is required"],
    enum: ["pending", "processed", "failed"],
    default: "pending",
  },
  attempts: {
    type: Number,
    required: [true, "Attempts is required"],
    min: 0,
    default: 0,
  },
  processedAt: {
    type: Date,
    default: undefined,
  },
}, {
  timestamps: true,
});

// Index for user-scoped event lookup
syncEventSchema.index({ userId: 1, createdAt: -1 });
// Unique index for idempotency (prevent duplicate event processing)
syncEventSchema.index({ eventId: 1 }, { unique: true });
// Compound index for user + event lookup
syncEventSchema.index({ userId: 1, eventId: 1 });
// Index for status-based queries
syncEventSchema.index({ status: 1, createdAt: 1 });

export const SyncEvent = mongoose.model<SyncEventDocument, SyncEventModel>("SyncEvent", syncEventSchema);