import mongoose, { Document, Model, Schema } from "mongoose";

export interface MigrationStateDocument extends Document {
  migrationId: string;
  collectionName: string;
  state: "started" | "in_progress" | "completed" | "failed" | "operator_review";
  fencingToken: number;
  checkpoint?: {
    startedAt: Date;
    completedAt?: Date;
    recordCount: number;
    backfilledCount: number;
    operatorReviewCount: number;
    allConditionsPassed: boolean;
  };
  verificationConditions: {
    condition1: boolean;
    condition2: boolean;
    condition3: boolean;
    notes?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

// Unique compound index on { migrationId: 1, collectionName: 1 }
// This ensures only one migration record per collection, enforced by MongoDB
const migrationStateSchema = new Schema(
  {
    migrationId: {
      type: String,
      required: true,
    },
    collectionName: {
      type: String,
      required: true,
    },
    state: {
      type: String,
      enum: ["started", "in_progress", "completed", "failed", "operator_review"],
      default: "started",
    },
    fencingToken: {
      type: Number,
      required: true,
      default: 0,
    },
    checkpoint: {
      startedAt: {
        type: Date,
        default: Date.now,
      },
      completedAt: {
        type: Date,
      },
      recordCount: {
        type: Number,
        default: 0,
      },
      backfilledCount: {
        type: Number,
        default: 0,
      },
      operatorReviewCount: {
        type: Number,
        default: 0,
      },
      allConditionsPassed: {
        type: Boolean,
        default: false,
      },
    },
    verificationConditions: {
      condition1: {
        type: Boolean,
        default: false,
      },
      condition2: {
        type: Boolean,
        default: false,
      },
      condition3: {
        type: Boolean,
        default: false,
      },
      notes: {
        type: String,
      },
    },
  },
  { timestamps: true }
);

// Create the unique compound index via MongoDB model initialization
// This is done here as the authoritative definition, not via autoIndex
migrationStateSchema.index({ migrationId: 1, collectionName: 1 }, { unique: true });

export const MigrationState: Model<MigrationStateDocument> = mongoose.model<
  MigrationStateDocument,
  Model<MigrationStateDocument>
>("MigrationState", migrationStateSchema);

export default MigrationState;