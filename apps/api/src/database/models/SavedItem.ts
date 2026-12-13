import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { SavedItemEntity } from "@monorepo/shared-types";

export type SavedItemDocument = SavedItemEntity & Document;

export type SavedItemModel = Model<SavedItemDocument>;

const savedItemSchema = new Schema({
  userId: {
    type: Types.ObjectId,
    ref: "User",
    required: [true, "User ID is required"],
    index: true,
  },
  title: {
    type: String,
    required: [true, "Title is required"],
    trim: true,
    maxlength: 200,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: undefined,
  },
  originalUrl: {
    type: String,
    required: [true, "Original URL is required"],
    trim: true,
    match: [/^https?:\/\/.+/, "Original URL must be a valid URL"],
  },
  canonicalUrl: {
    type: String,
    trim: true,
    match: [/^https?:\/\/.+/, "Canonical URL must be a valid URL"],
    default: undefined,
  },
  platform: {
    type: String,
    required: [true, "Platform is required"],
    enum: [
      "youtube",
      "instagram",
      "tiktok",
      "twitter",
      "pinterest",
      "amazon",
      "shopify",
      "ebay",
      "udemy",
      "coursera",
      "spotify",
      "apple_music",
      "web",
      "other",
    ],
  },
  contentType: {
    type: String,
    required: [true, "Content type is required"],
    enum: ["video", "image", "article", "shopping", "music", "learning", "bookmark"],
  },
  actionType: {
    type: String,
    required: [true, "Action type is required"],
    enum: ["save", "like", "follow", "bookmark", "purchase", "view"],
  },
  thumbnailUrl: {
    type: String,
    trim: true,
    match: [/^https?:\/\/.+/, "Thumbnail URL must be a valid URL"],
    default: undefined,
  },
  metadata: {
    type: Schema.Types.Mixed,
    default: {},
    validate: {
      validator: (val: unknown) => {
        if (val === null || typeof val !== "object" || Array.isArray(val)) {
          return false;
        }
        return true;
      },
      message: "Metadata must be a non-null object",
    },
  },
  collectionIds: {
    type: [Types.ObjectId],
    ref: "Collection",
    default: [],
  },
  tags: {
    type: [String],
    default: [],
    validate: {
      validator: (tags: string[]) => tags.every((tag) => tag.length <= 30),
      message: "Each tag must be 30 characters or less",
    },
  },
  captureMethod: {
    type: String,
    required: [true, "Capture method is required"],
    enum: ["automatic", "manual"],
    default: "manual",
  },
  capturedAt: {
    type: Date,
    default: Date.now,
  },
}, {
  timestamps: true,
});

// Index for user-scored saved-item queries
savedItemSchema.index({ userId: 1, capturedAt: -1 });
// Index for platform filtering
savedItemSchema.index({ userId: 1, platform: 1 });
// Index for content-type filtering
savedItemSchema.index({ userId: 1, contentType: 1 });
// Index for tag queries
savedItemSchema.index({ userId: 1, tags: 1 });
// Index for collection queries
savedItemSchema.index({ collectionIds: 1 });

export const SavedItem = mongoose.model<SavedItemDocument, SavedItemModel>("SavedItem", savedItemSchema);