import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { IntegrationEntity } from "@monorepo/shared-types";

export type IntegrationDocument = IntegrationEntity & Document;

export type IntegrationModel = Model<IntegrationDocument>;

const integrationSchema = new Schema({
  userId: {
    type: Types.ObjectId,
    ref: "User",
    required: [true, "User ID is required"],
  },
  platform: {
    type: String,
    required: [true, "Platform is required"],
    trim: true,
    maxlength: 50,
    lowercase: true,
  },
  status: {
    type: String,
    required: [true, "Status is required"],
    enum: ["disconnected", "pending", "connected", "error"],
    default: "disconnected",
  },
  permissions: {
    type: [String],
    default: [],
  },
  connectedAt: {
    type: Date,
    default: undefined,
  },
  lastSyncedAt: {
    type: Date,
    default: undefined,
  },
}, {
  timestamps: true,
});

// Index for user-scoped integration queries
integrationSchema.index({ userId: 1 });
// Unique index for user + platform combination
integrationSchema.index({ userId: 1, platform: 1 }, { unique: true });

export const Integration = mongoose.model<IntegrationDocument, IntegrationModel>("Integration", integrationSchema);