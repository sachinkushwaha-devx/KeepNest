import mongoose, { Schema, Document, Model } from "mongoose";

export type RefreshTokenRecoveryDocument = Document & {
  sourceTokenHash: string;
  successorTokenEncrypted: string;
  iv: string;
  authTag: string;
  expiresAt: Date;
  used: boolean;
  formatVersion?: number;  // v1 = AES-256-GCM, future versions handled per Issue 3
  createdAt: Date;
  updatedAt: Date;
};

export type RefreshTokenRecoveryModel = Model<RefreshTokenRecoveryDocument>;

const recoverySchema = new Schema({
  sourceTokenHash: {
    type: String,
    required: [true, "Source token hash is required"],
    unique: true,
    index: true,
  },
  successorTokenEncrypted: {
    type: String,
    required: [true, "Encrypted successor token is required"],
  },
  iv: {
    type: String,
    required: [true, "GCM IV is required"],
  },
  authTag: {
    type: String,
    required: [true, "GCM auth tag is required"],
  },
  expiresAt: {
    type: Date,
    required: [true, "Recovery record expiry is required"],
    index: { expireAfterSeconds: 0 },
  },
  used: {
    type: Boolean,
    required: [true, "Used flag is required"],
    default: false,
  },
  formatVersion: {
    type: Number,
    default: 1, // v1 = AES-256-GCM with current envelope structure
  },
}, {
  timestamps: true,
});

// TTL index on expiresAt is background cleanup only. Application logic
// validates expiresAt > now before consuming a recovery record.
export const RefreshTokenRecovery = mongoose.model<RefreshTokenRecoveryDocument, RefreshTokenRecoveryModel>("RefreshTokenRecovery", recoverySchema);