import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type SessionDocument = Document & {
  userId: Types.ObjectId;
  familyId: string;
  refreshTokenHash: string;
  rotatedFrom?: string;
  csrfTokenHash?: string;
  revoked: boolean;
  revokedAt?: Date;
  revokedReason?: "rotation" | "reuse" | "logout" | "logout-all";
  expiresAt: Date;
  purgeAt: Date;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type SessionModel = Model<SessionDocument>;

const sessionSchema = new Schema({
  userId: {
    type: Types.ObjectId,
    ref: "User",
    required: [true, "User ID is required"],
    index: true,
  },
  familyId: {
    type: String,
    required: [true, "Family ID is required"],
    index: true,
  },
  refreshTokenHash: {
    type: String,
    required: [true, "Refresh token hash is required"],
    unique: true,
    index: true,
  },
  rotatedFrom: {
    type: String,
    default: undefined,
  },
  csrfTokenHash: {
    type: String,
    default: undefined,
  },
  revoked: {
    type: Boolean,
    required: [true, "Revoked flag is required"],
    default: false,
  },
  revokedAt: {
    type: Date,
    default: undefined,
  },
  revokedReason: {
    type: String,
    enum: ["rotation", "reuse", "logout", "logout-all"],
    default: undefined,
  },
  expiresAt: {
    type: Date,
    required: [true, "Expiry is required"],
    index: true,
  },
  purgeAt: {
    type: Date,
    required: [true, "Purge timestamp is required"],
    index: { expireAfterSeconds: 0 },
  },
  lastUsedAt: {
    type: Date,
    default: undefined,
  },
}, {
  timestamps: true,
});

// TTL index on purgeAt is background cleanup only. Authentication expiry
// (expiresAt) is always enforced in application logic, never by TTL.
sessionSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const Session = mongoose.model<SessionDocument, SessionModel>("Session", sessionSchema);