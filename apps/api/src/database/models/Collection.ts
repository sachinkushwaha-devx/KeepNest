import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { CollectionEntity } from "@monorepo/shared-types";

export type CollectionDocument = CollectionEntity & Document;

export type CollectionModel = Model<CollectionDocument>;

const collectionSchema = new Schema({
  userId: {
    type: Types.ObjectId,
    ref: "User",
    required: [true, "User ID is required"],
    index: true,
  },
  name: {
    type: String,
    required: [true, "Name is required"],
    trim: true,
    maxlength: 100,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 500,
    default: undefined,
  },
  icon: {
    type: String,
    trim: true,
    match: [/^https?:\/\/.+/, "Icon must be a valid URL"],
    default: undefined,
  },
  color: {
    type: String,
    trim: true,
    maxlength: 20,
    default: undefined,
  },
  parentId: {
    type: Types.ObjectId,
    ref: "Collection",
    index: true,
    default: undefined,
  },
  isDefault: {
    type: Boolean,
    default: false,
  },
}, {
  timestamps: true,
});

// Index for user-scoped collection queries
collectionSchema.index({ userId: 1, createdAt: -1 });
// Index for nested collection traversal
collectionSchema.index({ parentId: 1 });
// Compound index for user + parent queries
collectionSchema.index({ userId: 1, parentId: 1 });

export const Collection = mongoose.model<CollectionDocument, CollectionModel>("Collection", collectionSchema);