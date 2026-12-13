import { BaseEntity } from "./index";

export type Platform =
  | "youtube"
  | "instagram"
  | "tiktok"
  | "twitter"
  | "pinterest"
  | "amazon"
  | "shopify"
  | "ebay"
  | "udemy"
  | "coursera"
  | "spotify"
  | "apple_music"
  | "web"
  | "other";

export type ContentType =
  | "video"
  | "image"
  | "article"
  | "shopping"
  | "music"
  | "learning"
  | "bookmark";

export type ActionType =
  | "save"
  | "like"
  | "follow"
  | "bookmark"
  | "purchase"
  | "view";

export type CaptureMethod = "automatic" | "manual";

export type IntegrationStatus = "disconnected" | "pending" | "connected" | "error";

export type SyncEventStatus = "pending" | "processed" | "failed";

export interface UserEntity extends BaseEntity {
  name: string;
  email: string;
  passwordHash: string;
  avatar?: string;
}

export interface CollectionEntity extends BaseEntity {
  userId: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  parentId?: string;
  isDefault: boolean;
}

export interface SavedItemEntity extends BaseEntity {
  userId: string;
  title: string;
  description?: string;
  originalUrl: string;
  canonicalUrl?: string;
  platform: Platform;
  contentType: ContentType;
  actionType: ActionType;
  thumbnailUrl?: string;
  metadata: Record<string, unknown>;
  collectionIds: string[];
  tags: string[];
  captureMethod: CaptureMethod;
  capturedAt: Date;
}

export interface IntegrationEntity extends BaseEntity {
  userId: string;
  platform: string;
  status: IntegrationStatus;
  permissions: string[];
  connectedAt?: Date;
  lastSyncedAt?: Date;
}

export interface SyncEventEntity extends BaseEntity {
  userId: string;
  eventId: string;
  eventType: string;
  status: SyncEventStatus;
  attempts: number;
  processedAt?: Date;
}

export interface PaginationInput {
  page: number;
  limit: number;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}